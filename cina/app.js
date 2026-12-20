'use strict';
// App "Viaggio in Cina": tutto resta salvato nel telefono (localStorage).

const KEY = 'cina-viaggio-v1';
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);

// ---------- dati ----------
function seed() {
  const days = {};
  for (const [date, d] of Object.entries(SEED_DAYS)) {
    days[date] = { city: d.city, title: d.title, note: d.note || '', acts: d.acts.map(([time, title, note, place]) => ({ id: uid(), time, title, note, place, done: false })) };
  }
  return {
    v: 1,
    days,
    hotels: SEED_HOTELS.map((h) => ({ ...h })),
    places: SEED_PLACES.map((p) => ({ ...p })),
    bookings: SEED_BOOKINGS.map((b) => ({ id: uid(), code: '', link: '', cost: '', ...b })),
    food: SEED_FOOD.map((f) => ({ id: uid(), pinyin: '', place: '', tried: false, rating: 0, ...f })),
  };
}
let S;
try { S = JSON.parse(localStorage.getItem(KEY)); } catch (e) { S = null; }
if (!S || !S.days) S = seed();
const save = () => localStorage.setItem(KEY, JSON.stringify(S));
save();

const UI = { tab: 'giorni', day: null, bkFilter: 'dafare', city: null, foodCity: 'tutte', focus: null };

// ---------- date ----------
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const toD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const fmtDay = (s) => { const d = toD(s); return `${GIORNI[d.getDay()]} ${d.getDate()} ${MESI[d.getMonth()]}`; };
const fmtShort = (s) => { if (!s) return ''; const d = toD(s); return `${d.getDate()} ${MESI[d.getMonth()].slice(0, 3)}`; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const tripDates = () => Object.keys(S.days).sort();
const todayIso = () => iso(new Date());
const mins = (t) => { const m = String(t || '').match(/(\d{1,2})[.:](\d{2})/); return m ? +m[1] * 60 + +m[2] : (/^\d{1,2}$/.test(t) ? +t * 60 : 9999); };
const normTime = (t) => { const m = String(t || '').trim().match(/^(\d{1,2})[.:,]?(\d{2})?$/); return m ? `${+m[1]}.${m[2] || '00'}` : String(t || '').trim(); };

function hotelForNight(date) { return S.hotels.find((h) => h.from <= date && date < h.to); }
function cityOf(date) { return S.days[date]?.city || 'pechino'; }
function placeById(id) { return S.hotels.find((h) => h.id === id) || S.places.find((p) => p.id === id); }

// ---------- distanze ----------
function km(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
// Stime: percorso stradale ≈ 1,3 volte la linea d'aria.
function estimates(k) {
  const road = k * 1.3;
  const walk = road / 4.5 * 60;
  const car = road < 3 ? road / 15 * 60 + 4 : road < 15 ? road / 22 * 60 + 5 : road < 40 ? road / 35 * 60 + 6 : road / 60 * 60 + 8;
  const pt = road < 10 ? road / 15 * 60 + 12 : road < 40 ? road / 25 * 60 + 15 : road / 70 * 60 + 25;
  return { road, walk: walk <= 100 ? walk : null, car, pt, far: road > 60 };
}
const fmtMin = (m) => { m = Math.round(m / 5) * 5 || 5; if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h} h ${r}` : `${h} h`; };
const fmtKm = (k) => (k < 1 ? `${Math.round(k * 1000 / 50) * 50} m` : `${k.toFixed(k < 10 ? 1 : 0).replace('.', ',')} km`);
function routeLinks(a, b) {
  const apple = (f) => `https://maps.apple.com/?saddr=${a.lat},${a.lng}&daddr=${b.lat},${b.lng}&dirflg=${f}`;
  const amap = (m) => `https://uri.amap.com/navigation?from=${a.lng},${a.lat},${encodeURIComponent(a.name)}&to=${b.lng},${b.lat},${encodeURIComponent(b.name)}&mode=${m}&coordinate=wgs84&callnative=1`;
  return `<div class="routes">
    <a class="btn ghost small" href="${apple('w')}" target="_blank" rel="noopener">🚶 Apple Mappe</a>
    <a class="btn ghost small" href="${apple('r')}" target="_blank" rel="noopener">🚇 Apple Mappe</a>
    <a class="btn ghost small" href="${amap('car')}" target="_blank" rel="noopener">🚕 Amap</a>
  </div>`;
}

// ---------- icone ----------
const BK_TYPES = { volo: ['✈️', 'Volo'], treno: ['🚄', 'Treno'], hotel: ['🏨', 'Hotel'], ingresso: ['🎫', 'Ingresso / visita'], ristorante: ['🍽️', 'Ristorante'], transfer: ['🚕', 'Auto / transfer'], altro: ['📌', 'Altro'] };
const CATS = { vedere: ['🏯', 'Da vedere'], cibo: ['🍜', 'Cibo'], svago: ['🎭', 'Svago'], trasporti: ['🚉', 'Trasporti'] };

// ---------- navigazione ----------
const main = $('#main');
document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
function go(tab) { UI.tab = tab; render(); main.scrollTop = 0; }
let map = null;
function render() {
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === UI.tab));
  if (map) { map.remove(); map = null; }
  ({ giorni: viewDays, prenotazioni: viewBookings, mappa: viewMap, cibo: viewFood, info: viewInfo })[UI.tab]();
}

// ---------- GIORNI ----------
function viewDays() {
  const dates = tripDates();
  const t = todayIso();
  if (!UI.day || !S.days[UI.day]) UI.day = dates.includes(t) ? t : dates[0];
  const first = toD(dates[0]), last = toD(dates[dates.length - 1]);
  const start = addDays(first, -((first.getDay() + 6) % 7));
  const end = addDays(last, 6 - ((last.getDay() + 6) % 7));
  let cells = ['L', 'M', 'M', 'G', 'V', 'S', 'D'].map((w) => `<div class="wd">${w}</div>`).join('');
  for (let d = new Date(start); d <= end; d = addDays(d, 1)) {
    const k = iso(d), day = S.days[k];
    const showMon = d.getDate() === 1 || k === iso(start);
    if (!day) { cells += `<div class="d">${showMon ? `<span class="mon">${MESI[d.getMonth()].slice(0, 3)}</span>` : ''}${d.getDate()}</div>`; continue; }
    const c = CITIES[day.city] || CITIES.pechino;
    cells += `<button class="d trip ${k === UI.day ? 'sel' : ''} ${k === t ? 'today' : ''}" data-day="${k}">${showMon ? `<span class="mon">${MESI[d.getMonth()].slice(0, 3)}</span>` : ''}${d.getDate()}<span class="bar" style="background:${c.color}"></span></button>`;
  }
  const legend = Object.entries(CITIES).filter(([k]) => k !== 'venezia').map(([, c]) => `<span class="row" style="gap:5px"><span class="dot" style="background:${c.color}"></span>${c.name}</span>`).join('');

  const day = S.days[UI.day];
  const c = CITIES[day.city] || CITIES.pechino;
  const hotel = hotelForNight(UI.day);
  const acts = [...day.acts].sort((a, b) => mins(a.time) - mins(b.time));
  const bks = S.bookings.filter((b) => b.date === UI.day);
  const n = dates.indexOf(UI.day) + 1;

  main.innerHTML = `<div class="stack">
    <div class="row between"><div><div class="muted small">24 dicembre – 7 gennaio</div><h1>Viaggio in Cina</h1></div></div>
    <div class="card"><div class="cal">${cells}</div><div class="legend" style="margin-top:10px">${legend}</div></div>
    <div class="dayhead" style="background:${c.color}">
      <div class="small" style="opacity:.85">Giorno ${n} di ${dates.length} · ${esc(c.name)}</div>
      <div class="t">${cap(fmtDay(UI.day))}</div>
      <div style="opacity:.95;margin-top:2px">${esc(day.title)}</div>
      ${hotel ? `<div class="small" style="opacity:.85;margin-top:6px">🏨 Notte: ${esc(hotel.name)}</div>` : ''}
    </div>
    ${day.note ? `<div class="card small">💡 ${esc(day.note)}</div>` : ''}
    <div class="card">
      <div class="row between"><h2>Attività</h2><button class="btn small" id="addAct">+ Aggiungi</button></div>
      ${acts.length ? acts.map((a) => `<div class="act ${a.done ? 'done' : ''}">
        <button class="check ${a.done ? 'on' : ''}" data-done="${a.id}" aria-label="Fatto">${a.done ? '✓' : ''}</button>
        <div class="time">${esc(a.time || '—')}</div>
        <div class="body"><div class="title">${esc(a.title)}</div>${a.note ? `<div class="note">${esc(a.note)}</div>` : ''}</div>
        <div class="tools">${a.place && placeById(a.place) ? `<button class="iconbtn" data-pin="${esc(a.place)}" aria-label="Mappa">📍</button>` : ''}<button class="iconbtn" data-edit="${a.id}" aria-label="Modifica">✏️</button></div>
      </div>`).join('') : '<div class="empty">Nessuna attività. Aggiungine una.</div>'}
    </div>
    ${bks.length ? `<div class="card"><h2 style="margin-bottom:6px">Prenotazioni del giorno</h2>${bks.map((b) => `<div class="row between" style="padding:8px 0" data-bk="${b.id}"><span>${BK_TYPES[b.type]?.[0] || '📌'} ${esc(b.title)}${b.time ? ` · ${esc(b.time)}` : ''}</span><span class="tag ${b.status === 'fatta' ? 'ok' : 'todo'}">${b.status === 'fatta' ? 'Fatta' : 'Da fare'}</span></div>`).join('')}</div>` : ''}
  </div>`;

  main.querySelectorAll('[data-day]').forEach((b) => b.addEventListener('click', () => { UI.day = b.dataset.day; viewDays(); }));
  main.querySelectorAll('[data-done]').forEach((b) => b.addEventListener('click', () => { const a = day.acts.find((x) => x.id === b.dataset.done); a.done = !a.done; save(); viewDays(); }));
  main.querySelectorAll('[data-edit]').forEach((b) => b.addEventListener('click', () => actForm(day.acts.find((x) => x.id === b.dataset.edit))));
  main.querySelectorAll('[data-pin]').forEach((b) => b.addEventListener('click', () => { const p = placeById(b.dataset.pin); UI.city = p.city; UI.focus = p.id; go('mappa'); }));
  main.querySelectorAll('[data-bk]').forEach((b) => b.addEventListener('click', () => bookingForm(S.bookings.find((x) => x.id === b.dataset.bk))));
  $('#addAct').addEventListener('click', () => actForm(null));
}

function placeOptions(city, sel) {
  const list = [...S.hotels.filter((h) => h.city === city).map((h) => [h.id, '🏨 ' + h.name]), ...S.places.filter((p) => p.city === city).map((p) => [p.id, (CATS[p.cat]?.[0] || '📍') + ' ' + p.name])];
  return `<option value="">Nessuno</option>` + list.map(([id, n]) => `<option value="${esc(id)}" ${id === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
}

function actForm(a) {
  const isNew = !a;
  a = a || { id: uid(), time: '', title: '', note: '', place: '', done: false };
  const dates = tripDates();
  openSheet(`<div class="stack">
    <h2>${isNew ? 'Nuova attività' : 'Modifica attività'}</h2>
    <div class="row"><div class="field" style="width:110px"><label>Ora</label><input id="f-time" value="${esc(a.time)}" placeholder="9.30" inputmode="decimal"></div>
    <div class="field" style="flex:1"><label>Giorno</label><select id="f-day">${dates.map((d) => `<option value="${d}" ${d === UI.day ? 'selected' : ''}>${cap(fmtDay(d))}</option>`).join('')}</select></div></div>
    <div class="field"><label>Attività</label><input id="f-title" value="${esc(a.title)}" placeholder="Es. Visita al tempio"></div>
    <div class="field"><label>Note</label><textarea id="f-note" placeholder="Orari, consigli, come arrivare…">${esc(a.note)}</textarea></div>
    <div class="field"><label>Luogo sulla mappa</label><select id="f-place">${placeOptions(cityOf(UI.day), a.place)}</select></div>
    <button class="btn full" id="f-save">Salva</button>
    ${isNew ? '' : '<button class="btn danger full" id="f-del">Elimina attività</button>'}
  </div>`);
  $('#f-save').addEventListener('click', () => {
    const title = $('#f-title').value.trim();
    if (!title) { $('#f-title').focus(); return; }
    Object.assign(a, { time: normTime($('#f-time').value), title, note: $('#f-note').value.trim(), place: $('#f-place').value });
    const target = $('#f-day').value;
    S.days[UI.day].acts = S.days[UI.day].acts.filter((x) => x.id !== a.id);
    S.days[target].acts.push(a);
    UI.day = target; save(); closeSheet(); render();
  });
  if (!isNew) $('#f-del').addEventListener('click', () => { S.days[UI.day].acts = S.days[UI.day].acts.filter((x) => x.id !== a.id); save(); closeSheet(); render(); });
}

// ---------- PRENOTAZIONI ----------
function viewBookings() {
  const todo = S.bookings.filter((b) => b.status !== 'fatta').length;
  const done = S.bookings.length - todo;
  const list = S.bookings.filter((b) => UI.bkFilter === 'tutte' || (UI.bkFilter === 'fatta' ? b.status === 'fatta' : b.status !== 'fatta'))
    .sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || mins(a.time) - mins(b.time));
  const groups = {};
  list.forEach((b) => { (groups[b.date || ''] = groups[b.date || ''] || []).push(b); });
  main.innerHTML = `<div class="stack">
    <h1>Prenotazioni</h1>
    <div class="seg">
      <button data-f="dafare" class="${UI.bkFilter === 'dafare' ? 'on' : ''}">Da fare (${todo})</button>
      <button data-f="fatta" class="${UI.bkFilter === 'fatta' ? 'on' : ''}">Fatte (${done})</button>
      <button data-f="tutte" class="${UI.bkFilter === 'tutte' ? 'on' : ''}">Tutte</button>
    </div>
    ${list.length ? Object.entries(groups).map(([d, bs]) => `<div class="groupt">${d ? fmtDay(d) : 'Senza data'}</div>${bs.map(bkCard).join('')}`).join('') : `<div class="empty">${UI.bkFilter === 'dafare' ? 'Tutto prenotato! 🎉' : 'Nessuna prenotazione.'}</div>`}
    <button class="btn fab" id="addBk">+ Nuova prenotazione</button>
  </div>`;
  main.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => { UI.bkFilter = b.dataset.f; viewBookings(); }));
  main.querySelectorAll('[data-bk]').forEach((b) => b.addEventListener('click', (e) => { if (e.target.closest('a,[data-toggle]')) return; bookingForm(S.bookings.find((x) => x.id === b.dataset.bk)); }));
  main.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => { const x = S.bookings.find((y) => y.id === b.dataset.toggle); x.status = x.status === 'fatta' ? 'dafare' : 'fatta'; save(); viewBookings(); }));
  $('#addBk').addEventListener('click', () => bookingForm(null));
}
function bkCard(b) {
  const c = CITIES[b.city];
  const ok = b.status === 'fatta';
  return `<div class="card bk" data-bk="${b.id}">
    <div class="emo">${BK_TYPES[b.type]?.[0] || '📌'}</div>
    <div class="body">
      <div style="font-weight:600">${esc(b.title)}</div>
      <div class="meta">${[b.time && `ore ${esc(b.time)}`, c && esc(c.name), b.cost && esc(b.cost)].filter(Boolean).join(' · ')}</div>
      ${b.code ? `<div class="meta">Codice: <b>${esc(b.code)}</b></div>` : ''}
      ${b.note ? `<div class="note">${esc(b.note)}</div>` : ''}
      ${/^https?:\/\//i.test(b.link || '') ? `<div class="meta"><a href="${esc(b.link)}" target="_blank" rel="noopener">Apri link</a></div>` : ''}
    </div>
    <button class="tag ${ok ? 'ok' : 'todo'}" style="border:0" data-toggle="${b.id}">${ok ? '✓ Fatta' : 'Da fare'}</button>
  </div>`;
}
function bookingForm(b) {
  const isNew = !b;
  b = b || { id: uid(), type: 'ingresso', title: '', date: UI.day || '', time: '', city: UI.day ? cityOf(UI.day) : 'pechino', status: 'dafare', code: '', link: '', cost: '', note: '' };
  let status = b.status;
  openSheet(`<div class="stack">
    <h2>${isNew ? 'Nuova prenotazione' : 'Modifica prenotazione'}</h2>
    <div class="seg" id="f-status"><button data-s="dafare" class="${status !== 'fatta' ? 'on' : ''}">Da fare</button><button data-s="fatta" class="${status === 'fatta' ? 'on' : ''}">Già fatta</button></div>
    <div class="field"><label>Cosa</label><input id="f-title" value="${esc(b.title)}" placeholder="Es. Biglietti Shanghai Tower"></div>
    <div class="row"><div class="field" style="flex:1"><label>Tipo</label><select id="f-type">${Object.entries(BK_TYPES).map(([k, [e, n]]) => `<option value="${k}" ${k === b.type ? 'selected' : ''}>${e} ${n}</option>`).join('')}</select></div>
    <div class="field" style="flex:1"><label>Città</label><select id="f-city">${Object.entries(CITIES).map(([k, c]) => `<option value="${k}" ${k === b.city ? 'selected' : ''}>${c.name}</option>`).join('')}</select></div></div>
    <div class="row"><div class="field" style="flex:1"><label>Data</label><input id="f-date" type="date" value="${esc(b.date)}"></div>
    <div class="field" style="width:110px"><label>Ora</label><input id="f-time" value="${esc(b.time)}" placeholder="9.30" inputmode="decimal"></div></div>
    <div class="row"><div class="field" style="flex:1"><label>Codice prenotazione</label><input id="f-code" value="${esc(b.code)}"></div>
    <div class="field" style="width:120px"><label>Costo</label><input id="f-cost" value="${esc(b.cost)}" placeholder="Es. 60 ¥"></div></div>
    <div class="field"><label>Link (biglietto, conferma…)</label><input id="f-link" type="url" value="${esc(b.link)}" placeholder="https://"></div>
    <div class="field"><label>Note</label><textarea id="f-note">${esc(b.note)}</textarea></div>
    <button class="btn full" id="f-save">Salva</button>
    ${isNew ? '' : '<button class="btn danger full" id="f-del">Elimina prenotazione</button>'}
  </div>`);
  document.querySelectorAll('#f-status button').forEach((x) => x.addEventListener('click', () => { status = x.dataset.s; document.querySelectorAll('#f-status button').forEach((y) => y.classList.toggle('on', y === x)); }));
  $('#f-save').addEventListener('click', () => {
    const title = $('#f-title').value.trim();
    if (!title) { $('#f-title').focus(); return; }
    Object.assign(b, { status, title, type: $('#f-type').value, city: $('#f-city').value, date: $('#f-date').value, time: normTime($('#f-time').value), code: $('#f-code').value.trim(), cost: $('#f-cost').value.trim(), link: $('#f-link').value.trim(), note: $('#f-note').value.trim() });
    if (isNew) S.bookings.push(b);
    save(); closeSheet(); render();
  });
  if (!isNew) $('#f-del').addEventListener('click', () => { S.bookings = S.bookings.filter((x) => x.id !== b.id); save(); closeSheet(); render(); });
}

// ---------- HOTEL E MAPPA ----------
function pinIcon(color, hotel) {
  return hotel
    ? L.divIcon({ className: '', html: `<div class="pin hotel" style="background:${color};width:30px;height:30px">🏨</div>`, iconSize: [30, 30], iconAnchor: [15, 15] })
    : L.divIcon({ className: '', html: `<div class="pin" style="background:${color};width:16px;height:16px"></div>`, iconSize: [16, 16], iconAnchor: [8, 8] });
}
function viewMap() {
  if (!UI.city || UI.city === 'venezia') UI.city = UI.day && cityOf(UI.day) !== 'venezia' ? cityOf(UI.day) : 'pechino';
  const city = UI.city, c = CITIES[city];
  const hotel = S.hotels.find((h) => h.city === city);
  const places = S.places.filter((p) => p.city === city).map((p) => ({ p, k: hotel ? km(hotel, p) : 0 })).sort((a, b) => a.k - b.k);
  main.innerHTML = `<div class="stack">
    <h1>Hotel e distanze</h1>
    <div class="chips">${Object.entries(CITIES).filter(([k]) => k !== 'venezia').map(([k, cc]) => `<button class="chip ${k === city ? 'on' : ''}" data-city="${k}">${cc.name}</button>`).join('')}</div>
    ${hotel ? `<div class="card"><div class="row between"><div><div class="muted small">${fmtShort(hotel.from)} → ${fmtShort(hotel.to)}</div><h2>🏨 ${esc(hotel.name)}</h2><div class="small muted" style="margin-top:3px">${esc(hotel.address)}</div></div><button class="iconbtn" id="editHotel" aria-label="Modifica hotel">✏️</button></div></div>` : ''}
    <div id="map"></div>
    <div class="card">
      <div class="row between"><h2>Dall’hotel a…</h2><button class="btn small" id="addPlace">+ Luogo</button></div>
      <div class="small muted" style="margin-top:4px">Tempi stimati dalla distanza: 🚶 a piedi · 🚇 mezzi · 🚕 taxi o auto. Per il percorso esatto apri le mappe.</div>
      ${places.length ? places.map(({ p, k }) => { const e = estimates(k); return `<div class="pl" id="pl-${esc(p.id)}">
        <div class="row between"><div style="font-weight:600">${CATS[p.cat]?.[0] || '📍'} ${esc(p.name)}</div><button class="iconbtn" data-editp="${esc(p.id)}" aria-label="Modifica">✏️</button></div>
        ${hotel ? `<div class="times"><span>📏 ${fmtKm(k)}</span>${e.walk ? `<span>🚶 ${fmtMin(e.walk)}</span>` : ''}<span>${e.far ? '🚄 treno/bus' : '🚇'} ${fmtMin(e.pt)}</span><span>🚕 ${fmtMin(e.car)}</span></div>${routeLinks(hotel, p)}` : ''}
      </div>`; }).join('') : '<div class="empty">Nessun luogo per questa città.</div>'}
    </div>
  </div>`;
  main.querySelectorAll('[data-city]').forEach((b) => b.addEventListener('click', () => { UI.city = b.dataset.city; UI.focus = null; viewMap(); }));
  main.querySelectorAll('[data-editp]').forEach((b) => b.addEventListener('click', () => placeForm(S.places.find((x) => x.id === b.dataset.editp))));
  $('#addPlace').addEventListener('click', () => placeForm(null));
  if (hotel) $('#editHotel').addEventListener('click', () => placeForm(hotel, true));

  if (map) { map.remove(); map = null; }
  map = L.map('map', { zoomControl: true, attributionControl: true }).setView(c.center, c.zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(map);
  const pts = [];
  let focusMarker = null;
  if (hotel) { L.marker([hotel.lat, hotel.lng], { icon: pinIcon(c.color, true), zIndexOffset: 1000 }).addTo(map).bindPopup(`<b>${esc(hotel.name)}</b>`); pts.push([hotel.lat, hotel.lng]); }
  places.forEach(({ p, k }) => {
    const m = L.marker([p.lat, p.lng], { icon: pinIcon(p.cat === 'trasporti' ? '#6B7280' : c.color) }).addTo(map)
      .bindPopup(`<b>${esc(p.name)}</b>${hotel ? `<br>${fmtKm(k)} dall’hotel` : ''}`);
    m.on('click', () => { const el = document.getElementById('pl-' + p.id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    if (k < 25 || p.id === UI.focus) pts.push([p.lat, p.lng]);
    if (p.id === UI.focus) focusMarker = m;
  });
  if (UI.focus && hotel && UI.focus === hotel.id) focusMarker = null;
  if (focusMarker) { map.setView(focusMarker.getLatLng(), 15); focusMarker.openPopup(); const el = document.getElementById('pl-' + UI.focus); if (el) setTimeout(() => el.scrollIntoView({ block: 'center' }), 50); }
  else if (pts.length > 1) map.fitBounds(pts, { padding: [24, 24] });
  UI.focus = null;
}

function placeForm(p, isHotel = false) {
  const isNew = !p;
  p = p || { id: 'p-' + uid(), city: UI.city, name: '', cat: 'vedere', lat: null, lng: null };
  let pos = p.lat != null ? { lat: p.lat, lng: p.lng } : null;
  openSheet(`<div class="stack">
    <h2>${isHotel ? 'Modifica hotel' : isNew ? 'Nuovo luogo' : 'Modifica luogo'}</h2>
    <div class="field"><label>Nome</label><input id="f-name" value="${esc(p.name)}" placeholder="Es. Tempio Jing'an"></div>
    ${isHotel ? `<div class="field"><label>Indirizzo</label><input id="f-addr" value="${esc(p.address)}"></div>
      <div class="row"><div class="field" style="flex:1"><label>Dal</label><input id="f-from" type="date" value="${esc(p.from)}"></div><div class="field" style="flex:1"><label>Al</label><input id="f-to" type="date" value="${esc(p.to)}"></div></div>`
    : `<div class="field"><label>Tipo</label><select id="f-cat">${Object.entries(CATS).map(([k, [e, n]]) => `<option value="${k}" ${k === p.cat ? 'selected' : ''}>${e} ${n}</option>`).join('')}</select></div>`}
    <div class="field"><label>Cerca la posizione (in inglese funziona meglio)</label>
      <div class="row"><input id="f-q" placeholder="Es. Jing'an Temple" style="flex:1;border:1px solid #E5D6C6;border-radius:12px;padding:11px 12px;font-size:16px"><button class="btn small" id="f-search">Cerca</button></div>
      <div class="searchres" id="f-res"></div>
    </div>
    <div class="small muted">Oppure tocca la mappa nel punto giusto.</div>
    <div id="pickmap"></div>
    <button class="btn full" id="f-save">Salva</button>
    ${isNew || isHotel ? '' : '<button class="btn danger full" id="f-del">Elimina luogo</button>'}
  </div>`);
  const c = CITIES[p.city] || CITIES.pechino;
  const pm = L.map('pickmap').setView(pos ? [pos.lat, pos.lng] : c.center, pos ? 15 : c.zoom);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(pm);
  let mk = pos ? L.marker([pos.lat, pos.lng], { icon: pinIcon(c.color, isHotel) }).addTo(pm) : null;
  const setPos = (lat, lng, zoom) => { pos = { lat, lng }; if (mk) mk.setLatLng([lat, lng]); else mk = L.marker([lat, lng], { icon: pinIcon(c.color, isHotel) }).addTo(pm); if (zoom) pm.setView([lat, lng], zoom); };
  pm.on('click', (e) => setPos(e.latlng.lat, e.latlng.lng));
  setTimeout(() => pm.invalidateSize(), 200);
  const doSearch = async () => {
    const q = $('#f-q').value.trim(); if (!q) return;
    const res = $('#f-res'); res.innerHTML = '<div class="small muted" style="padding:8px">Cerco…</div>';
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&accept-language=it,en&q=${encodeURIComponent(q + ', ' + c.name)}`);
      const js = await r.json();
      res.innerHTML = js.length ? js.map((x, i) => `<button data-i="${i}">${esc(x.display_name)}</button>`).join('') : '<div class="small muted" style="padding:8px">Nessun risultato: prova un altro nome o tocca la mappa.</div>';
      res.querySelectorAll('[data-i]').forEach((b) => b.addEventListener('click', () => { const x = js[+b.dataset.i]; setPos(+x.lat, +x.lon, 16); res.innerHTML = ''; if (!$('#f-name').value.trim()) $('#f-name').value = x.display_name.split(',')[0]; }));
    } catch (e) { res.innerHTML = '<div class="small muted" style="padding:8px">Ricerca non disponibile ora: tocca la mappa.</div>'; }
  };
  $('#f-search').addEventListener('click', doSearch);
  $('#f-q').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(); });
  $('#f-save').addEventListener('click', () => {
    const name = $('#f-name').value.trim();
    if (!name) { $('#f-name').focus(); return; }
    if (!pos) { alert('Scegli la posizione: cerca il luogo o tocca la mappa.'); return; }
    Object.assign(p, { name, lat: pos.lat, lng: pos.lng });
    if (isHotel) Object.assign(p, { address: $('#f-addr').value.trim(), from: $('#f-from').value, to: $('#f-to').value });
    else p.cat = $('#f-cat').value;
    if (isNew) S.places.push(p);
    save(); closeSheet(); render();
  });
  if (!isNew && !isHotel) $('#f-del').addEventListener('click', () => { S.places = S.places.filter((x) => x.id !== p.id); save(); closeSheet(); render(); });
}

// ---------- CIBO ----------
function viewFood() {
  const fc = UI.foodCity;
  const items = S.food.filter((f) => fc === 'tutte' || f.city === fc);
  const rest = items.filter((f) => f.kind === 'ristorante'), dish = items.filter((f) => f.kind === 'piatto');
  const tried = S.food.filter((f) => f.kind === 'piatto' && f.tried).length, totDish = S.food.filter((f) => f.kind === 'piatto').length;
  const foodRow = (f) => `<div class="food">
    <button class="check ${f.tried ? 'on' : ''}" data-tried="${f.id}" aria-label="${f.kind === 'piatto' ? 'Assaggiato' : 'Ci siamo stati'}">${f.tried ? '✓' : ''}</button>
    <div style="flex:1;min-width:0">
      <div style="font-weight:600">${esc(f.name)}</div>
      ${f.hanzi ? `<button class="hz" data-show="${f.id}" style="background:none;border:0;padding:0">${esc(f.hanzi)}</button>${f.pinyin ? ` <span class="small muted">${esc(f.pinyin)}</span>` : ''}` : ''}
      ${f.note ? `<div class="small muted" style="margin-top:3px">${esc(f.note)}</div>` : ''}
      ${fc === 'tutte' ? `<div class="small" style="margin-top:3px;color:${CITIES[f.city]?.color}">${esc(CITIES[f.city]?.name || '')}</div>` : ''}
      <div class="row" style="margin-top:4px;gap:4px"><div class="stars">${[1, 2, 3, 4, 5].map((n) => `<button data-rate="${f.id}" data-n="${n}" class="${n <= f.rating ? 'on' : ''}">★</button>`).join('')}</div>
      ${f.place && placeById(f.place) ? `<button class="iconbtn" data-pin="${esc(f.place)}">📍</button>` : ''}</div>
    </div>
    <button class="iconbtn" data-editf="${f.id}" aria-label="Modifica">✏️</button>
  </div>`;
  main.innerHTML = `<div class="stack">
    <div class="row between"><h1>Ristoranti e cibo</h1></div>
    <div class="chips"><button class="chip ${fc === 'tutte' ? 'on' : ''}" data-fc="tutte">Tutte</button>${Object.entries(CITIES).filter(([k]) => k !== 'venezia').map(([k, c]) => `<button class="chip ${k === fc ? 'on' : ''}" data-fc="${k}">${c.name}</button>`).join('')}</div>
    <div class="card"><h2>🍽️ Ristoranti</h2>${rest.length ? rest.map(foodRow).join('') : '<div class="empty">Nessun ristorante.</div>'}</div>
    <div class="card"><div class="row between"><h2>🥢 Piatti da provare</h2><span class="small muted">${tried}/${totDish} assaggiati</span></div>
      <div class="small muted" style="margin-top:3px">Tocca i caratteri cinesi per mostrarli in grande al cameriere.</div>
      ${dish.length ? dish.map(foodRow).join('') : '<div class="empty">Nessun piatto.</div>'}</div>
    <div class="card"><h2>🗣️ Frasi utili al ristorante</h2>
      ${PHRASES.map((p, i) => `<button class="phrase" data-ph="${i}"><span><b>${esc(p.it)}</b><br><span class="small muted">${esc(p.pinyin)}</span></span><span class="hz">${esc(p.hanzi)}</span></button>`).join('')}
    </div>
    <button class="btn fab" id="addFood">+ Aggiungi ristorante o piatto</button>
  </div>`;
  main.querySelectorAll('[data-fc]').forEach((b) => b.addEventListener('click', () => { UI.foodCity = b.dataset.fc; viewFood(); }));
  main.querySelectorAll('[data-tried]').forEach((b) => b.addEventListener('click', () => { const f = S.food.find((x) => x.id === b.dataset.tried); f.tried = !f.tried; save(); viewFood(); }));
  main.querySelectorAll('[data-rate]').forEach((b) => b.addEventListener('click', () => { const f = S.food.find((x) => x.id === b.dataset.rate); const n = +b.dataset.n; f.rating = f.rating === n ? 0 : n; if (n) f.tried = true; save(); viewFood(); }));
  main.querySelectorAll('[data-editf]').forEach((b) => b.addEventListener('click', () => foodForm(S.food.find((x) => x.id === b.dataset.editf))));
  main.querySelectorAll('[data-show]').forEach((b) => b.addEventListener('click', () => { const f = S.food.find((x) => x.id === b.dataset.show); showBig(f.hanzi, f.pinyin, f.name); }));
  main.querySelectorAll('[data-ph]').forEach((b) => b.addEventListener('click', () => { const p = PHRASES[+b.dataset.ph]; showBig(p.hanzi, p.pinyin, p.it); }));
  main.querySelectorAll('[data-pin]').forEach((b) => b.addEventListener('click', () => { const p = placeById(b.dataset.pin); UI.city = p.city; UI.focus = p.id; go('mappa'); }));
  $('#addFood').addEventListener('click', () => foodForm(null));
}
function showBig(h, py, it) {
  const d = document.createElement('div');
  d.className = 'big-hz';
  d.innerHTML = `<div class="h">${esc(h)}</div><div style="font-size:22px">${esc(py || '')}</div><div class="muted">${esc(it || '')}</div><div class="small muted" style="margin-top:30px">Tocca per chiudere</div>`;
  d.addEventListener('click', () => d.remove());
  document.body.appendChild(d);
}
function foodForm(f) {
  const isNew = !f;
  f = f || { id: uid(), kind: 'ristorante', city: UI.foodCity !== 'tutte' ? UI.foodCity : (UI.day ? cityOf(UI.day) : 'pechino'), name: '', hanzi: '', pinyin: '', note: '', place: '', tried: false, rating: 0 };
  if (f.city === 'venezia') f.city = 'pechino';
  let kind = f.kind;
  openSheet(`<div class="stack">
    <h2>${isNew ? 'Aggiungi' : 'Modifica'}</h2>
    <div class="seg" id="f-kind"><button data-k="ristorante" class="${kind === 'ristorante' ? 'on' : ''}">🍽️ Ristorante</button><button data-k="piatto" class="${kind === 'piatto' ? 'on' : ''}">🥢 Piatto</button></div>
    <div class="field"><label>Nome</label><input id="f-name" value="${esc(f.name)}"></div>
    <div class="field"><label>Città</label><select id="f-city">${Object.entries(CITIES).filter(([k]) => k !== 'venezia').map(([k, c]) => `<option value="${k}" ${k === f.city ? 'selected' : ''}>${c.name}</option>`).join('')}</select></div>
    <div class="row"><div class="field" style="flex:1"><label>In cinese (facoltativo)</label><input id="f-hz" value="${esc(f.hanzi)}"></div>
    <div class="field" style="flex:1"><label>Pronuncia</label><input id="f-py" value="${esc(f.pinyin)}"></div></div>
    <div class="field"><label>Note</label><textarea id="f-note" placeholder="Indirizzo, cosa ordinare, prezzo…">${esc(f.note)}</textarea></div>
    <div class="field"><label>Luogo sulla mappa</label><select id="f-place">${placeOptions(f.city, f.place)}</select></div>
    <button class="btn full" id="f-save">Salva</button>
    ${isNew ? '' : '<button class="btn danger full" id="f-del">Elimina</button>'}
  </div>`);
  document.querySelectorAll('#f-kind button').forEach((x) => x.addEventListener('click', () => { kind = x.dataset.k; document.querySelectorAll('#f-kind button').forEach((y) => y.classList.toggle('on', y === x)); }));
  $('#f-city').addEventListener('change', () => { $('#f-place').innerHTML = placeOptions($('#f-city').value, ''); });
  $('#f-save').addEventListener('click', () => {
    const name = $('#f-name').value.trim();
    if (!name) { $('#f-name').focus(); return; }
    Object.assign(f, { kind, name, city: $('#f-city').value, hanzi: $('#f-hz').value.trim(), pinyin: $('#f-py').value.trim(), note: $('#f-note').value.trim(), place: $('#f-place').value });
    if (isNew) S.food.push(f);
    save(); closeSheet(); render();
  });
  if (!isNew) $('#f-del').addEventListener('click', () => { S.food = S.food.filter((x) => x.id !== f.id); save(); closeSheet(); render(); });
}

// ---------- INFO ----------
function viewInfo() {
  main.innerHTML = `<div class="stack">
    <h1>Info utili</h1>
    ${TIPS.map(([t, d]) => `<div class="card"><h3>${esc(t)}</h3><div class="small" style="margin-top:4px;line-height:1.45">${esc(d)}</div></div>`).join('')}
    <div class="card stack">
      <h3>Copia di sicurezza</h3>
      <div class="small muted">I dati restano solo su questo telefono. Salva una copia ogni tanto, o per passarla a un altro telefono.</div>
      <button class="btn ghost full" id="exp">⬇️ Salva una copia</button>
      <label class="btn ghost full" style="text-align:center">⬆️ Carica una copia<input type="file" id="imp" accept=".json,application/json" hidden></label>
      <button class="btn danger full" id="reset">Ricomincia dall’itinerario originale</button>
    </div>
  </div>`;
  $('#exp').addEventListener('click', async () => {
    const blob = new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' });
    const file = new File([blob], `viaggio-cina-${todayIso()}.json`, { type: 'application/json' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Viaggio in Cina' }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
  });
  $('#imp').addEventListener('change', async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try { const d = JSON.parse(await file.text()); if (!d.days || !d.bookings) throw new Error(); if (confirm('Sostituire i dati attuali con questa copia?')) { S = d; save(); go('giorni'); } }
    catch (er) { alert('Questo file non è una copia valida dell’app.'); }
  });
  $('#reset').addEventListener('click', () => { if (confirm('Cancellare tutte le modifiche e tornare all’itinerario originale?')) { S = seed(); save(); go('giorni'); } });
}

// ---------- foglio modale ----------
const sheet = $('#sheet');
function openSheet(html) { $('.sheet-box', sheet).innerHTML = html; sheet.classList.remove('hidden'); $('.sheet-box', sheet).scrollTop = 0; }
function closeSheet() { sheet.classList.add('hidden'); $('.sheet-box', sheet).innerHTML = ''; }
$('.sheet-bg', sheet).addEventListener('click', closeSheet);

render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
