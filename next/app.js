'use strict';
// Tailsync. Everything is kept in this browser (IndexedDB). The only thing that
// leaves the device is what you send to the symptom checker, via worker/worker.js.

const $ = s => document.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---- dates ----
const pad = n => String(n).padStart(2, '0');
const dstr = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => dstr(new Date());
const parseD = s => { const [y, m, d] = String(s).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const isDay = s => /^\d{4}-\d\d-\d\d$/.test(s || '');
const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return dstr(d); };
const addMonths = (s, n) => {
  const d = parseD(s), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return dstr(d);
};
const daysBetween = (a, b) => Math.round((parseD(b) - parseD(a)) / 864e5);
const fmt = (s, o) => parseD(s).toLocaleDateString('en-US', o);
const shortDay = s => fmt(s, { month: 'short', day: 'numeric', ...(s.slice(0, 4) === today().slice(0, 4) ? {} : { year: 'numeric' }) });
const longDay = s => fmt(s, { weekday: 'long', month: 'long', day: 'numeric' });
function dueText(s) {
  const d = daysBetween(today(), s);
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d < 0) return `${-d} days overdue`;
  return d < 7 ? fmt(s, { weekday: 'long' }) : `${shortDay(s)} · in ${d} days`;
}
function age(b) {
  if (!isDay(b)) return null;
  const n = new Date(), d = parseD(b);
  const m = (n.getFullYear() - d.getFullYear()) * 12 + n.getMonth() - d.getMonth() - (n.getDate() < d.getDate() ? 1 : 0);
  return m < 0 ? null : m < 1 ? 'Newborn' : m < 24 ? `${m} mo` : `${Math.floor(m / 12)} yrs`;
}

// ---- icons (24px line icons, drawn for this app) ----
const ICONS = {
  home: '<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>',
  pulse: '<path d="M3 12h4l2.5-6 5 12 2.5-6H21"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
  bowl: '<path d="M3 11.5h18a9 9 0 0 1-18 0zM8.5 8c0-1.6 1.5-2 1.5-3.6M13.5 8c0-1.6 1.5-2 1.5-3.6"/>',
  steth: '<path d="M6 3.5H5v5.5a4.5 4.5 0 0 0 9 0V3.5h-1M9.5 13.5v1.5a5 5 0 0 0 10 0v-2.5"/><circle cx="19.5" cy="10.5" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  left: '<path d="M15 18.5 8.5 12 15 5.5"/>',
  right: '<path d="m9.5 6 6 6-6 6"/>',
  camera: '<path d="M4 8.5h3.2l1.8-3h6l1.8 3H20a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 21h4"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  phone: '<path d="M5.5 3.5h3l2 5-2.3 1.4a11 11 0 0 0 5.9 5.9l1.4-2.3 5 2v3a2 2 0 0 1-2 2A16.5 16.5 0 0 1 3.5 5.5a2 2 0 0 1 2-2z"/>',
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  video: '<rect x="3" y="6.5" width="12.5" height="11" rx="2"/><path d="m15.5 10.5 5.5-3v9l-5.5-3"/>',
  share: '<path d="M12 3.5v12M7.5 8 12 3.5 16.5 8M6 12H5v8.5h14V12h-1"/>',
  note: '<path d="M6 3.5h8.5l4 4V20.5H6zM14 3.5V8h4.5M9 12.5h6.5M9 16h4.5"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M10.3 4.2 2.8 17.5A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0zM12 9.5v4M12 17h.01"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8.5 10a5 5 0 0 1 7 0l-2.5 3"/>',
  x: '<path d="m6 6 12 12M18 6 6 18"/>',
  send: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  pill: '<path d="M10.6 19.9a5 5 0 0 1-7-7l6.8-6.8a5 5 0 0 1 7 7zM7 9.5l7.5 7.5"/>',
  scissors: '<circle cx="6.5" cy="6.5" r="2.8"/><circle cx="6.5" cy="17.5" r="2.8"/><path d="M8.6 8.4 20 19M8.6 15.6 20 5"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="m20.5 16-5-5-9.5 8.5"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16.5" rx="2"/><path d="M9 3h6v3H9zM8.5 11.5h7M8.5 15.5h5"/>',
  user: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5"/>',
  download: '<path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5M5 20.5h14"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5M5 20.5h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4"/>',
  chat: '<path d="M4.5 5h15a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H10l-5 4v-4h-.5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
  paw: '<circle cx="6.5" cy="10.5" r="2.1"/><circle cx="17.5" cy="10.5" r="2.1"/><circle cx="9.6" cy="5.8" r="2.1"/><circle cx="14.4" cy="5.8" r="2.1"/><path d="M12 11.5c-2.9 0-5.2 3.7-5.2 5.8 0 1.9 1.6 2.6 3 2.2 1-.3 1.4-.6 2.2-.6s1.2.3 2.2.6c1.4.4 3-.3 3-2.2 0-2.1-2.3-5.8-5.2-5.8z"/>',
};
const ic = (n, cls = 'ic') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const logo = `<span class="logo"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true">${ICONS.paw}</svg></span>`;

// ---- fixed lists ----
const SPECIES = ['Dog', 'Cat', 'Rabbit', 'Guinea pig', 'Hamster', 'Bird', 'Reptile', 'Fish', 'Other'];
const SIGNS = ['Not eating', 'Vomiting', 'Diarrhea', 'Low energy', 'Limping', 'Itching', 'Coughing or sneezing', 'Drinking a lot more', 'Eye or ear problem', 'Lump, rash or wound', 'Seems in pain', 'Peeing more or less'];
const FLAGS = ['Trouble breathing', 'Collapsed', 'Seizure', 'Ate something toxic', 'Swollen, hard belly', 'Bleeding that won’t stop', 'Can’t pee', 'Pale or blue gums', 'Hit by a car or bad fall'];
// level: [headline, short label, colour, how bad 1-4]
const LEVELS = {
  emergency: ['Go to an emergency vet now', 'Emergency', 'red', 4],
  vet_soon: ['See a vet in the next day or two', 'See a vet soon', 'orange', 3],
  monitor: ['Keep an eye on it at home', 'Keep an eye on it', 'blue', 2],
  ok: ['This looks fine', 'Looks fine', 'green', 1],
};
const KINDS = [['Note', 'note', 'purple'], ['Vet visit', 'steth', 'teal'], ['Vaccine', 'shield', 'blue'], ['Medication', 'pill', 'orange'], ['Grooming', 'scissors', 'amber'], ['Photo', 'image', 'purple']];
const kindOf = c => KINDS.find(k => k[0] === c) || (c === 'Done' ? ['Done', 'check', 'green'] : KINDS[0]);
const REPEATS = [['', 'Never'], ['1', 'Every month'], ['3', 'Every 3 months'], ['6', 'Every 6 months'], ['12', 'Every year']];
const REM_IDEAS = ['Flea and tick', 'Heartworm', 'Rabies shot', 'Checkup', 'Nail trim', 'Dewormer'];
const VERDICT = { n: ['Never', 'red'], s: ['Skip it', 'orange'], l: ['A little', 'amber'], y: ['Yes', 'green'] };
const VIDEO = [['Vetster', 'https://vetster.com', 'Licensed vets by video, often same day'], ['Pawp', 'https://pawp.com', 'Chat or video with a vet, 24/7']];

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
const maps = q => isIOS ? 'https://maps.apple.com/?q=' + encodeURIComponent(q) : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
const near = q => { const z = (settings().zip || '').trim(); return maps(z ? `${q} near ${z}` : isIOS ? q : `${q} near me`); };
const tel = s => 'tel:' + String(s || '').replace(/[^0-9+]/g, '');

// ---- storage ----
let db = null;
let items = {};
let cur = localGet('tailsync.cur', null);

function localGet(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } }
function localSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }

async function openStore() {
  try {
    db = await new Promise((ok, no) => {
      const r = indexedDB.open('tailsync', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    const rows = await new Promise((ok, no) => {
      const r = db.transaction('items').objectStore('items').getAll();
      r.onsuccess = () => ok(r.result);
      r.onerror = () => no(r.error);
    });
    items = Object.fromEntries(rows.map(x => [x.id, x]));
  } catch { db = null; }
  // The first version kept everything in localStorage. Bring it across once.
  const old = localGet('tailsync.v2', null);
  if (!db) items = old || {};
  else if (old && !localGet('tailsync.moved', false)) {
    const add = Object.values(old).filter(x => x?.id && !items[x.id]);
    add.forEach(x => { items[x.id] = x; });
    if (await write(add)) localSet('tailsync.moved', true);
  }
  if (!pet()) choose(pets()[0]?.id || null);
}

function write(puts = [], dels = []) {
  if (!db) {
    const ok = localSet('tailsync.v2', items);
    if (!ok) full();
    return Promise.resolve(ok);
  }
  return new Promise(ok => {
    const t = db.transaction('items', 'readwrite'), s = t.objectStore('items');
    puts.forEach(x => s.put(x));
    dels.forEach(id => s.delete(id));
    t.oncomplete = () => ok(true);
    t.onabort = t.onerror = () => { full(); ok(false); };
  });
}
const full = () => toast('That didn’t save. This phone may be out of space.');
const save = (...xs) => { xs.forEach(x => { items[x.id] = x; }); return write(xs); };
const remove = (...ids) => { ids.forEach(id => delete items[id]); return write([], ids); };

const all = (kind, id) => Object.values(items).filter(x => x?.kind === kind && (!id || x.pet === id));
const pets = () => all('pet').sort((a, b) => (a.created || 0) - (b.created || 0));
const pet = () => items[cur]?.kind === 'pet' ? items[cur] : null;
const settings = () => items.settings || {};
const choose = id => { cur = id; localSet('tailsync.cur', id); };
const dayId = (id, day) => `ci-${id}-${day}`;
const rems = id => all('rem', id).sort((a, b) => a.due.localeCompare(b.due));
const dayOf = e => e.day || dstr(new Date(e.at));
const owner = () => (settings().owner || localGet('tailsync.for', '') || '').trim();

const wasOff = c => c.appetite !== 'Normal' || c.energy !== 'Normal' || c.potty !== 'Normal';
function dayText(c) {
  const t = [];
  if (c.appetite !== 'Normal') t.push(c.appetite === 'Less' ? 'ate less' : 'ate more');
  if (c.energy !== 'Normal') t.push(c.energy === 'Low' ? 'low energy' : 'extra energy');
  if (c.potty !== 'Normal') t.push('bathroom was off');
  const s = t.join(', ') || 'normal day';
  return s[0].toUpperCase() + s.slice(1);
}
const they = p => /^Female/.test(p?.sex) ? ['she', 'her', 'her'] : /^Male/.test(p?.sex) ? ['he', 'him', 'his'] : ['they', 'them', 'their'];
const about = p => [p.breed || p.species, age(p.birthday), p.weight && `${p.weight} ${p.unit || 'lb'}`].filter(Boolean).join(' · ');
const initial = p => esc(((p?.name || '?').trim()[0] || '?').toUpperCase());
const avatar = (p, cls = 'av') => p?.photo ? `<img class="${cls}" src="${esc(p.photo)}" alt="">` : `<span class="${cls}">${initial(p)}</span>`;

function weights(p) {
  const w = all('log', p.id).filter(c => c.type === 'checkin' && parseFloat(c.weight) > 0).map(c => [c.day, parseFloat(c.weight)]);
  // The weight typed on the pet's own page counts too, on the day it was typed.
  if (isDay(p.weighed) && parseFloat(p.weight) > 0 && !w.some(x => x[0] === p.weighed)) w.push([p.weighed, parseFloat(p.weight)]);
  return w.sort((a, b) => a[0].localeCompare(b[0]));
}
const openCheck = p => all('check', p.id).filter(x => x.result && x.result.level !== 'ok' && !x.resolved && daysBetween(dayOf(x), today()) < 21).sort((a, b) => b.at - a.at)[0];
const checkTitle = c => c.text || [...(c.flags || []), ...(c.signs || [])].join(', ') || 'Symptom check';

// ---- photos ----
const loadImg = src => new Promise((ok, no) => {
  const i = new Image();
  i.onload = () => ok(i);
  i.onerror = () => no(new Error('That photo wouldn’t open. Try another one.'));
  i.src = src;
});
function draw(img, max) {
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .8);
}
async function readPhoto(file, max = 1200) {
  const u = URL.createObjectURL(file);
  try { return draw(await loadImg(u), max); } finally { URL.revokeObjectURL(u); }
}
async function sideBySide(urls) { // the checker takes one image, so join them
  if (!urls?.length) return null;
  const imgs = await Promise.all(urls.map(loadImg));
  if (imgs.length === 1) return draw(imgs[0], 900);
  const h = 600, w = imgs.map(i => Math.round(i.width * h / i.height));
  const c = document.createElement('canvas'), x = c.getContext('2d');
  c.width = w.reduce((a, b) => a + b + 8, -8); c.height = h;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, h);
  imgs.reduce((left, im, i) => { x.drawImage(im, left, 0, w[i], h); return left + w[i] + 8; }, 0);
  return c.toDataURL('image/jpeg', .8);
}

// ---- symptom checker ----
const AI_URL = 'https://tailsync-vet.emmiegray.workers.dev/';
async function ask(prompt, image) {
  let r;
  try {
    r = await fetch(AI_URL, { method: 'POST', signal: AbortSignal.timeout?.(100000), headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, image: image || undefined }) });
  } catch { throw new Error('Couldn’t get through. Check your signal and try again.'); }
  const d = await r.json().catch(() => ({}));
  if (r.ok && d.text) return String(d.text).trim();
  if (d.error === 'quota') throw new Error('The checker has hit its free limit for today. Try tomorrow, or call your vet.');
  if (d.error === 'rate_limited') throw new Error('That’s a lot of questions at once. Wait a minute and try again.');
  throw new Error('No answer came back. Try again in a minute.');
}
async function askJSON(prompt, image) {
  const t = await ask(prompt, image);
  try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { throw new Error('The answer came back scrambled. Try again.'); }
}
const VOICE = 'Write like a vet tech texting a friend: plain words, short sentences, specific. No filler, no reassurance padding, no exclamation marks, no em dashes, no markdown. Never recommend human medicines or give doses.';
const petFacts = p => [`Name: ${p.name}`, `Species: ${p.species}`, p.breed && `Breed: ${p.breed}`, age(p.birthday) && `Age: ${age(p.birthday)}`, p.sex && `Sex: ${p.sex}`, p.weight && `Weight: ${p.weight} ${p.unit || 'lb'}`, p.notes && `Health notes from the owner: ${p.notes}`].filter(Boolean).join('\n');
function lastWeek(p) {
  const r = [];
  for (let i = 0; i < 7; i++) {
    const c = items[dayId(p.id, addDays(today(), -i))];
    if (c) r.push(`${c.day}: ${dayText(c)}${c.note ? ` (${c.note})` : ''}`);
  }
  return r.join('\n') || 'nothing logged';
}
const checkPrompt = (p, c) => `You do triage for a pet health app. You don't diagnose. You help the owner decide how soon a vet needs to see this pet. ${VOICE}

PET
${petFacts(p)}

WHAT THE OWNER SAYS
${c.text || '(no description)'}
Started: ${c.started}
Signs ticked: ${c.signs.join(', ') || 'none'}
Photo: ${c.photos.length ? (c.photos.length > 1 ? `${c.photos.length} photos, side by side in one image` : 'attached') + '. Look closely.' : 'none'}
Last 7 days:
${lastWeek(p)}

Reply with ONLY this JSON:
{"level":"emergency"|"vet_soon"|"monitor"|"ok","summary":"why, in 1 to 3 short sentences","photo":"what you can see in the photo, or empty","possible":[{"name":"plain name","why":"one short sentence"}],"doNow":["up to 4 short steps"],"watchFor":["up to 4 signs that mean go in right away, a few words each"],"askVet":["up to 3 questions"]}
emergency = emergency vet now. vet_soon = within 24 to 48 hours. monitor = okay to watch at home for 24 to 48 hours. ok = nothing worrying.
At most 3 possibilities. Torn between two levels, pick the more urgent. Remember species risks: a cat straining to pee, a rabbit not eating, or a dog with a swollen belly is an emergency. If the photo is unclear or isn't a pet, say so in "photo".`;

function tidy(r) {
  const s = (x, n) => { const t = typeof x === 'string' ? x.trim().slice(0, n) : ''; return t && t[0].toUpperCase() + t.slice(1); };
  const a = (x, n) => Array.isArray(x) ? x.slice(0, n).map(v => s(v, 240)).filter(Boolean) : [];
  return {
    level: LEVELS[r?.level] ? r.level : 'vet_soon', summary: s(r?.summary, 900), photo: s(r?.photo, 400),
    possible: Array.isArray(r?.possible) ? r.possible.slice(0, 3).map(x => ({ name: s(x?.name, 80), why: s(x?.why, 240) })).filter(x => x.name) : [],
    doNow: a(r?.doNow, 4), watchFor: a(r?.watchFor, 4), askVet: a(r?.askVet, 3),
  };
}

// ---- getting around ----
// Every screen is a #route, so the phone's own back swipe works everywhere.
history.scrollRestoration = 'manual';
let idx = 0;
const scrolls = {};
const TABS = [['home', 'Today', 'home'], ['health', 'Health', 'heart'], ['food', 'Food', 'bowl'], ['vet', 'Vet', 'steth']];
const go = h => { location.hash = h; };
const swap = h => { scrolls[idx] = 0; if (location.hash === '#' + h) render(); else location.replace('#' + h); };
const back = () => { if (idx > 0) history.back(); else swap('home'); };

function render() {
  const known = history.state?.i;
  const fresh = known == null;
  if (fresh) { idx = location.hash ? idx + (render.ran ? 1 : 0) : 0; history.replaceState({ i: idx }, ''); } else idx = known;
  render.ran = true;

  let [name, ...rest] = location.hash.slice(1).split('/');
  const arg = decodeURIComponent(rest.join('/'));
  const gift = /^for=(.{1,60})$/.exec(location.hash.slice(1));
  if (gift) { try { localSet('tailsync.for', decodeURIComponent(gift[1]).slice(0, 30)); } catch {} name = 'home'; }
  if (!SCREENS[name]) name = 'home';
  const open = ['vet', 'food', 'pet', 'more', 'myvet', 'me'];
  if (!pet() && !open.includes(name)) name = 'pet';

  if (Date.now() - toastAt > 700) $('#toast').hidden = true; // don't carry an old undo onto another screen
  const s = SCREENS[name](arg);
  app.innerHTML = `<div class="page">${s.html}</div>`;
  app.className = s.form ? 'form' : '';
  document.title = s.title ? `${s.title} · Tailsync` : 'Tailsync';
  const tabs = $('#tabs'), hide = !!s.form || !pet();
  tabs.hidden = hide;
  document.body.classList.toggle('notabs', hide);
  tabs.innerHTML = TABS.map(([t, l, i]) => `<a href="#${t}"${t === s.tab ? ' aria-current="page"' : ''}>${ic(i)}<span>${l}</span></a>`).join('');
  s.after?.();
  scrollTo(0, fresh ? 0 : scrolls[idx] || 0);
}
const stay = () => { const y = scrollY; render(); scrollTo(0, y); };

let toastTimer, toastAt = 0;
function toast(msg, label, fn) {
  const t = $('#toast');
  toastAt = Date.now();
  t.innerHTML = `<span>${esc(msg)}</span>${label ? `<button>${esc(label)}</button>` : ''}`;
  if (label) t.querySelector('button').onclick = () => { t.hidden = true; fn(); };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, label ? 6000 : 3200);
}

// ---- pieces ----
// Inner screens get an iOS-style bar: back on the left, title in the middle.
const nav = (title, label = 'Back') => `<header class="nav"><button class="navbtn" data-a="back">${ic('left')}${label}</button><span class="t">${title}</span><span></span></header>`;
const big = (title, sub = '', right = '') => `<header class="top"><div class="bar" style="margin:0"><h1>${title}</h1>${right}</div>${sub ? `<p class="muted">${sub}</p>` : ''}</header>`;
const cardHead = (icon, color, title, sub = '', end = '') => `<div class="cardhead"><span class="dot ${color}">${ic(icon)}</span><div><h3>${title}</h3>${sub ? `<p class="muted small">${sub}</p>` : ''}</div>${end}</div>`;
// One tappable line in a grouped list. title and sub arrive as HTML, already escaped.
function row(o) {
  const tag = o.href ? 'a' : o.a ? 'button' : 'div';
  const attrs = o.href ? ` href="${esc(o.href)}"${o.ext ? ' target="_blank" rel="noopener"' : ''}` : o.a ? ` type="button" data-a="${o.a}"${o.id ? ` data-id="${esc(o.id)}"` : ''}` : '';
  const lead = o.lead ?? (o.icon ? `<span class="dot sm ${o.color || ''}">${ic(o.icon)}</span>` : '');
  return `<${tag} class="row${lead ? '' : ' nodot'}"${attrs}>${lead}<span class="txt"><b>${o.title}</b>${o.sub ? `<span class="sub">${o.sub}</span>` : ''}</span>${o.end ? `<span class="end">${o.end}</span>` : ''}${o.thumb ? `<img class="thumb" src="${esc(o.thumb)}" alt="">` : ''}${tag !== 'div' && o.chev !== false ? ic('right', 'chev') : ''}</${tag}>`;
}
const choice = (name, opts, v) => `<div class="choice">${opts.map(o => { const [k, l] = Array.isArray(o) ? o : [o, o]; return `<label><input type="radio" name="${name}" value="${esc(k)}"${k === v ? ' checked' : ''}><span>${esc(l)}</span></label>`; }).join('')}</div>`;
const chips = (name, opts, on = [], cls = '', type = 'checkbox') => `<div class="chips ${cls}">${opts.map(o => `<label><input type="${type}" name="${name}" value="${esc(o)}"${on.includes(o) ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>`;
const field = (id, label, inner, hint = '') => `<div class="f"><label for="${id}">${label}</label>${inner}${hint ? `<p class="hint">${hint}</p>` : ''}</div>`;
const set = (label, inner) => `<fieldset class="f"><legend>${label}</legend>${inner}</fieldset>`;
const select = (id, opts, v) => `<select id="${id}" name="${id}">${opts.map(o => { const [k, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
const bullets = a => `<ul class="plain">${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
const del = (label, id, act = 'drop') => `<div class="stack" style="padding-top:8px;justify-items:center"><button class="textbtn del" data-a="${act}" data-id="${esc(id)}">${label}</button></div>`;
const poisonRow = () => row({ href: 'tel:8884264435', icon: 'phone', color: 'red', title: 'ASPCA Poison Control', sub: '(888) 426-4435 · 24/7 · fee may apply', chev: false, end: '<span class="pill soft">Call</span>' });

function remRow(r) {
  const late = r.due < today();
  return `<div class="row"><span class="dot sm ${late ? 'red' : 'blue'}">${ic('bell')}</span><a class="txt" href="#rem/${esc(r.id)}"><b>${esc(r.title)}</b><span class="sub"${late ? ' style="color:var(--red)"' : ''}>${dueText(r.due)}${r.every ? ' · repeats' : ''}</span></a><button class="tick" data-a="remDone" data-id="${esc(r.id)}" aria-label="Mark ${esc(r.title)} done">${ic('check')}</button></div>`;
}
function entryRow(e) {
  const thumb = e.photo || e.photos?.[0], d = shortDay(dayOf(e));
  if (e.kind === 'check') {
    const L = LEVELS[e.result?.level];
    return row({ href: `#result/${e.id}`, icon: 'pulse', color: L?.[2] || '', title: esc(checkTitle(e).slice(0, 80)), sub: `${L ? L[1] : 'Not answered'}${e.resolved ? ' · better now' : ''}`, end: d, thumb });
  }
  if (e.type === 'checkin') {
    const off = wasOff(e);
    return row({ href: `#day/${e.day}`, icon: off ? 'alert' : 'check', color: off ? 'orange' : 'green', title: esc(dayText(e)), sub: esc([e.weight && `${e.weight} ${items[e.pet]?.unit || 'lb'}`, e.note].filter(Boolean).join(' · ')), end: d });
  }
  const [, icon, color] = kindOf(e.cat);
  return row({ href: e.cat === 'Done' ? '' : `#note/${e.id}`, icon, color, title: esc(e.cat === 'Done' ? e.text : e.cat), sub: e.cat === 'Done' ? 'Done' : esc((e.text || '').slice(0, 90)), end: d, thumb });
}

function weightCard(p) {
  const w = weights(p);
  if (!w.length) return '';
  const unit = p.unit || 'lb', v = w.map(x => x[1]), n = v.length - 1;
  const diff = Math.round((v[n] - v[0]) * 10) / 10;
  const line = n ? diff ? `${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff)} ${unit} since ${shortDay(w[0][0])}` : `No change since ${shortDay(w[0][0])}` : `Weighed ${shortDay(w[0][0])}`;
  let svg = '';
  if (n) {
    const t = w.map(x => +parseD(x[0])), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
    const X = i => 6 + (t[i] - t[0]) / (t[n] - t[0] || 1) * 308, Y = i => 84 - (v[i] - lo) / span * 64;
    const pts = v.map((_, i) => `${X(i).toFixed(1)} ${Y(i).toFixed(1)}`);
    svg = `<svg class="chart" viewBox="0 0 320 118" role="img" aria-label="Weight from ${v[0]} to ${v[n]} ${unit}">
<line class="grid" x1="0" x2="320" y1="96" y2="96"/><path class="area" d="M${pts.join('L')}L${X(n).toFixed(1)} 96L${X(0).toFixed(1)} 96Z"/><path class="line" d="M${pts.join('L')}"/>
${v.map((_, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(i).toFixed(1)}" r="${i === n ? 5 : 3}"/>`).join('')}
<text x="2" y="114">${shortDay(w[0][0])}</text><text x="318" y="114" text-anchor="end">${shortDay(w[n][0])}</text></svg>`;
  }
  return `<div class="card">${cardHead('scale', 'purple', 'Weight', esc(line), `<span class="weightnum">${v[n]}<small>${unit}</small></span>`)}${svg}</div>`;
}

// An unfinished symptom check survives a trip to another screen.
let draft = null;
const blankDraft = () => ({ text: '', started: 'Today', signs: [], flags: [], photos: [] });
let formPhoto = '';
let foodAnswer = null;

function greeting() {
  const h = new Date().getHours(), n = owner();
  return `Good ${h < 5 ? 'evening' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}${n ? `, ${esc(n)}` : ''}`;
}

// ---- screens ----
const SCREENS = {
  home() {
    const p = pet(), t = today(), c = items[dayId(p.id, t)], [he] = they(p), s = settings();
    const due = rems(p.id).filter(r => daysBetween(t, r.due) <= 30).slice(0, 3);
    const open = openCheck(p);
    const asked = open && (open.asked || dayOf(open)) === t;
    const week = [6, 5, 4, 3, 2, 1, 0].map(i => addDays(t, -i)), logged = week.map(d => items[dayId(p.id, d)]).filter(Boolean);
    const off = logged.filter(wasOff).length;
    const status = open ? [LEVELS[open.result.level][1], `var(--${LEVELS[open.result.level][2]})`]
      : c && wasOff(c) ? ['Off day', 'var(--orange)'] : logged.length ? ['Doing well', 'var(--green)'] : null;
    const weekLine = !logged.length ? 'Nothing logged this week yet' : off ? `${off} off ${off === 1 ? 'day' : 'days'} this week` : `${logged.length} good ${logged.length === 1 ? 'day' : 'days'} this week`;
    const call = s.vetPhone ? { href: tel(s.vetPhone), label: 'Call vet' } : { href: '#myvet', label: 'Add vet' };
    return {
      tab: 'home', title: p.name,
      html: `<header class="top"><div class="bar"><span class="brand">${logo}Tailsync</span><a class="iconbtn" href="#more" aria-label="Settings">${ic('sliders')}</a></div>
<div class="greet"><p class="muted">${fmt(t, { weekday: 'long', month: 'long', day: 'numeric' })}</p><h1>${greeting()}</h1></div></header>
<div class="pets" role="list">${pets().map(x => `<button class="pet" role="listitem" data-a="pick" data-id="${esc(x.id)}"${x.id === p.id ? ' aria-current="true"' : ''}><span class="ring">${avatar(x)}</span><span>${esc(x.name)}</span></button>`).join('')}<a class="pet" role="listitem" href="#pet/new"><span class="ring"><span class="av add">${ic('plus')}</span></span><span>Add</span></a></div>
<div class="hero${p.photo ? '' : ' nophoto'}">${p.photo ? `<img src="${esc(p.photo)}" alt="${esc(p.name)}">` : `<label class="addphoto"><span class="dot">${ic('camera')}</span>Add a photo of ${esc(p.name)}<input type="file" accept="image/*" data-c="petPhoto" aria-label="Add a photo of ${esc(p.name)}"></label>`}
${status ? `<span class="status" style="--c:${status[1]}"><i></i>${esc(status[0])}</span>` : ''}<a class="edit" href="#pet/${esc(p.id)}" aria-label="Edit ${esc(p.name)}">${ic('edit')}</a>
<div class="cap"><h2>${esc(p.name)}</h2><p>${esc(about(p))}</p></div></div>
<nav class="quick" aria-label="Shortcuts"><a href="#check"><span class="dot red">${ic('pulse')}</span>Symptoms</a><a href="#note/new"><span class="dot purple">${ic('note')}</span>Add record</a><a href="#rem/new"><span class="dot blue">${ic('bell')}</span>Reminder</a><a href="${esc(call.href)}"><span class="dot teal">${ic('phone')}</span>${call.label}</a></nav>
${open ? `<div class="sec"><div class="card">${cardHead('pulse', LEVELS[open.result.level][2], asked ? 'Thanks. Check back tomorrow.' : `Is ${he === 'they' ? esc(p.name) : he} feeling any better?`, `<a class="clamp" href="#result/${esc(open.id)}">${esc(checkTitle(open))}</a>`)}
<div class="three"><button class="btn sm light" data-a="better" data-id="${esc(open.id)}">Better</button><button class="btn sm grey" data-a="same" data-id="${esc(open.id)}"${asked ? ' disabled' : ''}>Same</button><button class="btn sm grey" data-a="worse" data-id="${esc(open.id)}">Worse</button></div></div></div>` : ''}
<section class="sec"><div class="sechead"><h2>This week</h2><a href="#health">History</a></div>
<div class="card"><div class="week">${week.map(d => { const x = items[dayId(p.id, d)]; return `<a href="#day/${d}" class="${x ? wasOff(x) ? 'off' : 'good' : ''}${d === t ? ' today' : ''}" aria-label="${longDay(d)}: ${x ? esc(dayText(x)) : 'not logged'}">${fmt(d, { weekday: 'narrow' })}<i>${x ? ic(wasOff(x) ? 'alert' : 'check') : ''}</i></a>`; }).join('')}</div>
<p class="muted small">${weekLine}</p>
${c ? `<a class="row nodot" style="padding:4px 0;min-height:44px" href="#day/${t}"><span class="txt"><b>Today: ${esc(dayText(c))}</b>${c.note ? `<span class="sub">${esc(c.note)}</span>` : ''}</span>${ic('right', 'chev')}</a>`
    : `<p><b>How is ${esc(p.name)} today?</b></p><div class="twobtn"><button class="btn sm" data-a="normal">${ic('check')}All good</button><a class="btn sm grey" href="#day/${t}">Something’s off</a></div>`}</div></section>
<section class="sec"><div class="sechead"><h2>Coming up</h2><a href="#rem/new">Add</a></div>
${due.length ? `<div class="card flush">${due.map(remRow).join('')}</div>` : `<div class="card flush">${row({ href: '#rem/new', icon: 'bell', color: 'blue', title: 'Add a reminder', sub: 'Flea and tick, heartworm, shots, nail trims' })}</div>`}</section>`,
    };
  },

  health() {
    const p = pet();
    const list = [...all('check', p.id), ...all('log', p.id)].sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || b.at - a.at);
    const r = rems(p.id);
    let html = '', month = '', group = [];
    const flush = () => { if (group.length) html += `<p class="month">${month}</p><div class="card flush" style="margin:0 var(--gutter)">${group.join('')}</div>`; group = []; };
    let run = [];
    const squash = () => { // fold a stretch of plain normal days into one line
      if (run.length === 1) group.push(entryRow(run[0]));
      else if (run.length) group.push(row({ icon: 'check', color: 'green', title: `${run.length} normal days`, sub: `${shortDay(run.at(-1).day)} to ${shortDay(run[0].day)}` }));
      run = [];
    };
    list.forEach(e => {
      const m = fmt(dayOf(e), { month: 'long', year: 'numeric' });
      if (m !== month) { squash(); flush(); month = m; }
      if (e.type === 'checkin' && !wasOff(e) && !e.note && !e.weight) return run.push(e);
      squash(); group.push(entryRow(e));
    });
    squash(); flush();
    return {
      tab: 'health', title: 'Health',
      html: `${big('Health', `${avatar(p, 'av mini')}${esc(p.name)}`, `<a class="iconbtn" href="#note/new" aria-label="Add a record">${ic('plus')}</a>`)}
<div class="sec" style="padding-top:16px">${weightCard(p)}
<div class="card flush">${row({ href: '#summary', icon: 'clipboard', color: 'teal', title: 'Summary for the vet', sub: 'The last 3 months on one page' })}${row({ href: '#sitter', icon: 'user', color: 'amber', title: 'Care sheet for a sitter', sub: 'Food, meds and who to call' })}</div></div>
<section class="sec"><div class="sechead"><h2>Reminders</h2><a href="#rem/new">Add</a></div>${r.length ? `<div class="card flush">${r.map(remRow).join('')}</div>` : `<div class="card flush">${row({ href: '#rem/new', icon: 'bell', color: 'blue', title: 'Add a reminder', sub: 'Flea and tick, heartworm, shots' })}</div>`}</section>
<section class="sec" style="gap:0"><div class="sechead"><h2>History</h2><a href="#note/new">Add</a></div></section>
${html || `<div class="stack" style="padding-top:10px"><div class="card flush">${row({ href: '#note/new', icon: 'note', color: 'purple', title: 'Add your first record', sub: 'Vet visits, vaccines, meds, photos' })}</div></div>`}`,
    };
  },

  food() {
    const p = pet();
    return {
      tab: 'food', title: 'Food',
      html: `${big('Food', `Can ${p ? esc(p.name) : 'your pet'} eat it?`)}
<div class="stack" style="padding-top:14px"><div class="search">${ic('search')}<label class="vh" for="q">Search foods</label><input id="q" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" placeholder="Grapes, cheese, popcorn…"></div></div>
<div class="sec" id="foods" style="padding-top:14px"></div>
<div class="sec"><div class="alert red"><div class="cardhead"><span class="dot red" style="background:var(--card)">${ic('alert')}</span><div><h3>Already ate something bad?</h3><p class="small">Call now, don’t wait for symptoms. Have the packet and ${p ? esc(p.name) + '’s' : 'their'} weight ready.</p></div></div><a class="btn danger" href="tel:8884264435">${ic('phone')}Call poison control</a><p class="small muted" style="text-align:center">ASPCA · (888) 426-4435 · 24/7, a fee may apply</p></div></div>`,
      after: () => listFoods(''),
    };
  },

  vet() {
    const s = settings(), p = pet();
    return {
      tab: 'vet', title: 'Vet',
      html: `${big('Vet')}
<div class="sec" style="padding-top:14px">${p ? `<a class="card" href="#check" style="color:inherit">${cardHead('pulse', 'red', `Check ${esc(p.name)}’s symptoms`, 'Find out how worried to be', ic('right', 'chev'))}</a>` : ''}
<details class="alert red"><summary><span class="dot sm red" style="background:var(--card)">${ic('alert')}</span>Signs you shouldn’t wait on</summary>${bullets(['Trouble breathing, or a cat panting with its mouth open', 'Collapse or a seizure', 'Swollen, hard belly, or retching with nothing coming up', 'Straining to pee with nothing coming out, above all in male cats', 'Pale, white or blue gums', 'Bleeding that won’t stop after 5 minutes of pressure', 'Hit by a car or a bad fall, even if they seem fine'])}</details>
<a class="btn danger wide" href="${esc(near('emergency vet'))}" target="_blank" rel="noopener">${ic('pin')}Find an emergency vet</a></div>
<section class="sec"><div class="sechead"><h2>Your vet</h2>${s.vetName || s.vetPhone ? '<a href="#myvet">Edit</a>' : ''}</div><div class="card flush">${s.vetName || s.vetPhone
    ? row({ href: s.vetPhone ? tel(s.vetPhone) : '#myvet', icon: 'steth', color: 'teal', title: esc(s.vetName || 'My vet'), sub: esc([s.vetPhone, s.vetAddr].filter(Boolean).join(' · ')), chev: !s.vetPhone, end: s.vetPhone ? '<span class="pill soft">Call</span>' : '' })
    : row({ href: '#myvet', icon: 'steth', color: 'teal', title: 'Save your vet', sub: 'So their number is one tap away' })}
${row({ href: near('veterinarian'), ext: true, icon: 'pin', color: 'blue', title: 'Vets near you', sub: 'Opens Maps' })}</div></section>
<section class="sec"><h2>Talk to a vet by video</h2><div class="card flush">${VIDEO.map(([n, u, d]) => row({ href: u, ext: true, icon: 'video', color: 'purple', title: n, sub: d })).join('')}</div></section>
<section class="sec"><h2>Poison help</h2><div class="card flush">${poisonRow()}${row({ href: 'tel:8557647661', icon: 'phone', color: 'orange', title: 'Pet Poison Helpline', sub: '(855) 764-7661 · 24/7 · fee applies', chev: false, end: '<span class="pill soft">Call</span>' })}</div></section>`,
    };
  },

  pet(id) {
    const p = items[id]?.kind === 'pet' ? items[id] : null, first = !pets().length, v = p || {};
    formPhoto = v.photo || '';
    const n = owner();
    return {
      form: true, title: p ? `Edit ${p.name}` : 'New pet',
      html: `${first ? `<header class="top" style="padding-bottom:6px"><div class="bar"><span class="brand">${logo}Tailsync</span><a class="textbtn" href="#vet">Need a vet now?</a></div><h1>${n ? `Hi ${esc(n)}` : 'Welcome'}</h1><p class="muted">Add your pet and Tailsync keeps track of how they’re doing.</p></header>` : nav(p ? 'Edit pet' : 'New pet', 'Cancel')}
<form data-f="pet" data-id="${esc(p?.id)}" novalidate>
${first && isIOS && !installed ? `<div class="alert blue small"><b>Tip: add it to your home screen first.</b><span>Tap Share, then Add to Home Screen, and set up from there. The home screen app keeps its own records.</span></div>` : ''}
<label class="bigavatar"><span id="ava">${formPhoto ? `<img class="av" src="${esc(formPhoto)}" alt="">` : `<span class="av">${ic('camera')}</span>`}</span><span id="pickText">${formPhoto ? 'Change photo' : 'Add a photo'}</span><input type="file" accept="image/*" data-c="formPhoto" aria-label="Pet photo"></label>
<div class="group">
${field('name', 'Name', `<input id="name" name="name" maxlength="24" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${esc(v.name)}">`)}
<div class="pair">${field('species', 'Species', select('species', SPECIES, v.species || 'Dog'))}${field('breed', 'Breed', `<input id="breed" name="breed" maxlength="60" autocomplete="off" placeholder="Beagle mix" value="${esc(v.breed)}">`)}</div>
<button type="button" class="textbtn" data-a="guess" id="guess"${formPhoto ? '' : ' hidden'}>Guess the breed from the photo</button>
${field('sex', 'Sex', select('sex', ['Unknown', 'Female', 'Male', 'Female, spayed', 'Male, neutered'], v.sex || 'Unknown'))}
${field('birthday', 'Birthday', `<input id="birthday" name="birthday" type="date" max="${today()}" value="${esc(v.birthday)}">`, 'A rough guess is fine.')}
<div class="pair">${field('weight', 'Weight', `<input id="weight" name="weight" inputmode="decimal" maxlength="7" autocomplete="off" placeholder="0" value="${esc(v.weight)}">`)}${set('Unit', choice('unit', ['lb', 'kg'], v.unit || 'lb'))}</div>
</div>
<div class="group">${field('notes', 'Allergies, conditions, meds', `<textarea id="notes" name="notes" maxlength="800" placeholder="Allergic to chicken. Half a Apoquel each morning.">${esc(v.notes)}</textarea>`)}</div>
<p class="err" id="err" role="alert"></p>
<button class="btn wide">${p ? 'Save' : 'Add pet'}</button></form>
${p ? del(`Delete ${esc(p.name)} and all records`, p.id, 'dropPet') : ''}`,
    };
  },

  day(d) {
    const p = pet(), day = isDay(d) && d <= today() ? d : today(), c = items[dayId(p.id, day)] || {};
    return {
      form: true, title: 'Day',
      html: `${nav(day === today() ? 'Today' : longDay(day), 'Cancel')}
<div class="pagehead"><h1>How was ${esc(p.name)}${day === today() ? ' today' : ''}?</h1></div>
<form data-f="day" data-day="${day}">
<div class="group">
${set('Eating', choice('ap', [['Less', 'Less'], ['Normal', 'Normal'], ['More', 'More']], c.appetite || 'Normal'))}
${set('Energy', choice('en', [['Low', 'Low'], ['Normal', 'Normal'], ['High', 'Extra']], c.energy || 'Normal'))}
${set('Pee and poop', choice('po', [['Normal', 'Normal'], ['Off', 'Something off']], c.potty || 'Normal'))}
</div>
<div class="group">
${field('note', 'Note', `<input id="note" name="note" maxlength="200" autocomplete="off" placeholder="Anything to remember" value="${esc(c.note)}">`)}
${field('weight', `Weight (${p.unit || 'lb'})`, `<input id="weight" name="weight" inputmode="decimal" maxlength="7" autocomplete="off" placeholder="Only if you weighed ${they(p)[1]}" value="${esc(c.weight)}">`)}
</div>
<button class="btn wide">Save</button></form>
${c.id ? del('Clear this day', c.id) : ''}`,
    };
  },

  check() {
    const p = pet();
    draft ||= blankDraft();
    return {
      form: true, title: 'Symptoms',
      html: `${nav('Symptom check', 'Cancel')}
<div class="pagehead"><h1>What’s going on with ${esc(p.name)}?</h1></div>
<form data-f="check" novalidate>
<details class="alert red"${draft.flags.length ? ' open' : ''}><summary><span class="dot sm red" style="background:var(--card)">${ic('alert')}</span>Is it an emergency?</summary>${chips('flag', FLAGS, draft.flags, 'urgent')}<a class="btn danger" href="${esc(near('emergency vet'))}" target="_blank" rel="noopener">${ic('pin')}Find an emergency vet</a></details>
<div class="group">
${field('text', 'What have you noticed?', `<textarea id="text" name="text" maxlength="1500" placeholder="Licking a front paw since yesterday, limping a bit after walks">${esc(draft.text)}</textarea>`)}
<div class="f"><span class="lab">Photos</span><div class="shots" id="shots"></div><label class="photopick" id="addShot"><span class="dot sm teal" style="background:var(--card)">${ic('camera')}</span>Add a photo<input type="file" accept="image/*" multiple data-c="checkPhotos" aria-label="Add a photo"></label></div>
${set('Since when?', choice('started', ['Today', '1–2 days', '3–7 days', 'Longer'], draft.started))}
</div>
<div class="group">${set('Anything else?', chips('sign', SIGNS, draft.signs))}</div>
<p class="err" id="err" role="alert"></p>
<button class="btn wide">Check symptoms</button>
<p class="hint" style="text-align:center">Answers come from AI and can be wrong. If your gut says go, go.</p></form>`,
      after: drawShots,
    };
  },

  result(id) {
    const c = items[id], r = c?.result, p = items[c?.pet];
    if (!r || !p) return { title: 'Gone', tab: 'vet', html: `${nav('')}<div class="pagehead"><h1>That check was deleted</h1></div>` };
    const s = settings(), L = LEVELS[r.level];
    const call = s.vetPhone ? `<a class="btn" href="${esc(tel(s.vetPhone))}">${ic('phone')}Call ${esc(s.vetName || 'your vet')}</a>` : `<a class="btn" href="${esc(near('veterinarian'))}" target="_blank" rel="noopener">${ic('pin')}Vets near you</a>`;
    const act = r.level === 'emergency' ? `<a class="btn danger" href="${esc(near('emergency vet'))}" target="_blank" rel="noopener">${ic('pin')}Find an emergency vet</a>${(c.flags || []).includes('Ate something toxic') ? `<a class="btn grey" href="tel:8884264435">${ic('phone')}Call poison control</a>` : s.vetPhone ? call.replace('class="btn"', 'class="btn grey"') : ''}`
      : r.level === 'vet_soon' ? `${call}<a class="btn grey" href="#vet">${ic('video')}See a vet by video</a>` : '';
    return {
      title: L[1], tab: 'vet',
      html: `${nav('Symptom check')}
<div class="verdict v-${r.level}"><div class="scale" aria-hidden="true">${[1, 2, 3, 4].map(i => `<i${i <= L[3] ? ' class="on"' : ''}></i>`).join('')}</div><span class="lvl">${esc(L[1])} · ${esc(p.name)}</span><h1>${esc(L[0])}</h1>${r.summary ? `<p>${esc(r.summary)}</p>` : ''}</div>
${act ? `<div class="stack" style="padding-top:12px">${act}</div>` : ''}
<div class="sec">
${r.doNow?.length ? `<div class="card">${cardHead('check', 'teal', 'What to do now')}${bullets(r.doNow)}</div>` : ''}
${r.watchFor?.length ? `<div class="alert red"><h3>Go in right away if you see</h3>${bullets(r.watchFor)}</div>` : ''}
${r.possible?.length ? `<div class="card">${cardHead('pulse', 'blue', 'What it could be')}${r.possible.map(x => `<p><b>${esc(x.name)}.</b> ${esc(x.why)}</p>`).join('')}${r.photo ? `<p class="muted small">In the photo: ${esc(r.photo)}</p>` : ''}</div>` : ''}
${r.askVet?.length ? `<div class="card">${cardHead('steth', 'purple', 'Questions for the vet')}${bullets(r.askVet)}</div>` : ''}
<div class="card">${cardHead('chat', 'teal', 'Ask a follow-up')}<div class="chat" id="chat">${chatHTML(c.chat)}</div>
<form data-f="ask" data-id="${esc(c.id)}" style="padding:0"><div class="askrow"><label class="vh" for="ask">Your question</label><input id="ask" name="q" maxlength="600" autocomplete="off" enterkeyhint="send" placeholder="Can ${esc(p.name)} still go on walks?"><button aria-label="Send">${ic('send')}</button></div></form></div>
<div class="card">${cardHead('note', '', 'What you told us', longDay(dayOf(c)))}<p>${esc(c.text || 'No description.')}</p><p class="muted small">${esc([`Started ${(c.started || '').toLowerCase()}`, ...(c.signs || []), ...(c.flags || [])].join(' · '))}</p>${c.photos?.length ? `<div class="shots">${c.photos.map(u => `<figure><img src="${esc(u)}" alt="Photo from this check"></figure>`).join('')}</div>` : ''}</div>
<p class="hint" style="text-align:center">Answered by AI, which can be wrong and can’t examine ${esc(p.name)}.</p></div>
${del('Delete this check', c.id)}`,
    };
  },

  note(id) {
    const n = items[id] || {};
    formPhoto = n.photo || '';
    const cats = KINDS.map(k => k[0]).concat(n.cat && !KINDS.some(k => k[0] === n.cat) ? [n.cat] : []);
    return {
      form: true, title: 'Record',
      html: `${nav(n.id ? 'Edit record' : 'New record', 'Cancel')}
<form data-f="note" data-id="${esc(n.id)}" novalidate>
<div class="group">
${set('Type', chips('cat', cats, [n.cat || 'Note'], '', 'radio'))}
${field('text', 'Details', `<textarea id="text" name="text" maxlength="1500" placeholder="Rabies booster at Westside Vet. Next one due in 3 years.">${esc(n.text)}</textarea>`)}
${field('day', 'Date', `<input id="day" name="day" type="date" value="${esc(n.day || today())}">`)}
<div class="f"><span class="lab">Photo</span><label class="photopick"><span id="ava">${formPhoto ? `<img src="${esc(formPhoto)}" alt="">` : `<span class="dot sm teal" style="background:var(--card)">${ic('camera')}</span>`}</span><span id="pickText">${formPhoto ? 'Change photo' : 'Add a photo'}</span><input type="file" accept="image/*" data-c="formPhoto" aria-label="Photo"></label></div>
</div>
<p class="err" id="err" role="alert"></p>
<button class="btn wide">Save</button></form>
${n.id ? del('Delete this record', n.id) : ''}`,
    };
  },

  rem(id) {
    const r = items[id] || {};
    return {
      form: true, title: 'Reminder',
      html: `${nav(r.id ? 'Edit reminder' : 'New reminder', 'Cancel')}
<form data-f="rem" data-id="${esc(r.id)}" novalidate>
<div class="group">
${field('title', 'What for?', `<input id="title" name="title" maxlength="80" autocomplete="off" placeholder="Flea and tick" value="${esc(r.title)}">`)}
${r.id ? '' : `<div class="pills">${REM_IDEAS.map(x => `<button type="button" class="pill" data-a="idea">${x}</button>`).join('')}</div>`}
<div class="pair">${field('due', 'When?', `<input id="due" name="due" type="date" value="${esc(r.due || today())}">`)}${field('every', 'Repeat', select('every', REPEATS, r.every))}</div>
</div>
<p class="hint">Tailsync can’t send notifications. Add it to your calendar to get an alert at 9am that day.</p>
<p class="err" id="err" role="alert"></p>
<button class="btn wide" value="cal">${ic('cal')}Save and add to calendar</button>
<button class="btn grey wide" value="save">Just save</button></form>
${r.id ? del('Delete this reminder', r.id) : ''}`,
    };
  },

  myvet() {
    const s = settings();
    return {
      form: true, title: 'Your vet',
      html: `${nav('Your vet', 'Cancel')}
<form data-f="myvet"><div class="group">
${field('vetName', 'Clinic', `<input id="vetName" name="vetName" maxlength="80" autocomplete="off" placeholder="Westside Animal Hospital" value="${esc(s.vetName)}">`)}
${field('vetPhone', 'Phone', `<input id="vetPhone" name="vetPhone" type="tel" maxlength="30" autocomplete="off" value="${esc(s.vetPhone)}">`)}
${field('vetAddr', 'Address', `<input id="vetAddr" name="vetAddr" maxlength="160" autocomplete="off" value="${esc(s.vetAddr)}">`)}
</div><button class="btn wide">Save</button></form>`,
    };
  },

  me() {
    const s = settings();
    return {
      form: true, title: 'You',
      html: `${nav('You', 'Cancel')}
<form data-f="me"><div class="group">
${field('owner', 'Your first name', `<input id="owner" name="owner" maxlength="30" autocomplete="given-name" value="${esc(owner())}">`, 'Used for the greeting on the home screen.')}
${field('zip', 'ZIP code or town', `<input id="zip" name="zip" maxlength="60" autocomplete="postal-code" value="${esc(s.zip)}">`, 'Makes “vets near you” searches more accurate.')}
</div><button class="btn wide">Save</button></form>`,
    };
  },

  summary() {
    const p = pet();
    return {
      title: 'For the vet', tab: 'health',
      html: `${nav('For the vet')}<div class="pagehead"><h1>${esc(p.name)}’s summary</h1><p class="muted">The last 3 months, ready to text or email to your vet.</p></div>
<div class="sec" style="padding-top:14px"><button class="btn wide" data-a="send">${ic('share')}Send it</button><div class="card"><div class="sheet">${esc(vetText(p))}</div></div></div>`,
    };
  },

  sitter() {
    const p = pet(), c = p.care || {};
    const box = (k, l, ph) => field(k, l, `<textarea id="${k}" name="${k}" maxlength="700" style="min-height:84px" placeholder="${ph}">${esc(c[k])}</textarea>`);
    const dog = /Dog/.test(p.species);
    return {
      form: true, title: 'Care sheet',
      html: `${nav('Care sheet', 'Cancel')}<div class="pagehead"><h1>Looking after ${esc(p.name)}</h1><p class="muted">Fill it in once, send it to whoever has the keys.</p></div>
<form data-f="sitter"><div class="group">
${box('food', 'Food', 'One cup at 7am and 6pm. Kibble is under the sink.')}
${box('walks', dog ? 'Walks and bathroom' : 'Litter, cage or tank', dog ? 'Three a day. Pulls toward squirrels.' : 'Scoop every evening.')}
${box('meds', 'Medicine', 'Half a pill in cheese, mornings.')}
${box('quirks', 'Good to know', 'Hides during thunder. Steals socks.')}
${field('phone', 'Your number', `<input id="phone" name="phone" type="tel" maxlength="30" autocomplete="tel" value="${esc(c.phone)}">`)}
</div>
<button class="btn wide" value="send">${ic('share')}Save and send</button><button class="btn grey wide" value="save">Just save</button></form>`,
    };
  },

  more() {
    const gift = localGet('tailsync.for', ''), s = settings();
    return {
      title: 'Settings', tab: pet() ? 'home' : '',
      html: `${nav('Settings')}
<section class="sec" style="padding-top:8px"><h2>Pets</h2><div class="card flush">${pets().map(p => row({ href: `#pet/${p.id}`, lead: avatar(p, 'av sm34'), title: esc(p.name), sub: esc(about(p)) })).join('')}${row({ href: '#pet/new', icon: 'plus', color: 'teal', title: 'Add a pet' })}</div></section>
<section class="sec"><h2>You</h2><div class="card flush">${row({ href: '#me', icon: 'user', color: 'blue', title: owner() ? esc(owner()) : 'Your name', sub: s.zip ? esc(s.zip) : 'Name and ZIP code' })}${row({ href: '#myvet', icon: 'steth', color: 'teal', title: s.vetName ? esc(s.vetName) : 'Your vet', sub: s.vetPhone ? esc(s.vetPhone) : 'Clinic and phone number' })}</div></section>
<section class="sec"><h2>Backup</h2><div class="card flush">${row({ a: 'backup', icon: 'download', color: 'purple', title: 'Save a backup', sub: 'Do this before you switch phones' })}<label class="row">${`<span class="dot sm purple">${ic('upload')}</span>`}<span class="txt"><b>Load a backup</b><span class="sub">From a saved file</span></span>${ic('right', 'chev')}<input class="vh" type="file" accept=".json,application/json" data-c="restore"></label></div>
<p class="hint">Records live only in this browser.${isIOS && !installed ? ' Safari can clear them if the site isn’t opened for a while. Adding Tailsync to your home screen prevents that.' : ''}</p></section>
<section class="sec"><div class="card flush">${row({ a: 'share', icon: 'share', color: 'teal', title: 'Share Tailsync', sub: 'Free, no account, no ads' })}</div>
<p class="hint">${gift ? `Made for ${esc(gift)}. ` : ''}Symptom checks and food questions are answered by Google’s Gemini. Nothing else leaves your phone.</p></section>`,
    };
  },
};

function chatHTML(chat) {
  return (chat || []).map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'ai'}">${esc(m.content)}</div>`).join('');
}
function showPhoto() {
  const a = $('#ava');
  if (!a) return;
  const bigOne = !!$('.bigavatar');
  a.innerHTML = formPhoto ? `<img${bigOne ? ' class="av"' : ''} src="${esc(formPhoto)}" alt="">` : bigOne ? `<span class="av">${ic('camera')}</span>` : `<span class="dot sm teal" style="background:var(--card)">${ic('camera')}</span>`;
  $('#pickText').textContent = formPhoto ? 'Change photo' : 'Add a photo';
  if ($('#guess')) $('#guess').hidden = !formPhoto;
}
function drawShots() {
  if (!$('#shots')) return;
  $('#shots').innerHTML = draft.photos.map((u, i) => `<figure><img src="${esc(u)}" alt="Photo ${i + 1}"><button type="button" data-a="dropShot" data-i="${i}" aria-label="Remove photo ${i + 1}">${ic('x')}</button></figure>`).join('');
  $('#addShot').hidden = draft.photos.length >= 3;
}
function listFoods(q) {
  const p = pet(), cat = p?.species === 'Cat', known = !p || cat || p.species === 'Dog', words = q.trim().toLowerCase();
  const tag = v => `<span class="tag ${VERDICT[v][1]}">${VERDICT[v][0]}</span>`;
  const item = f => { const v = cat ? f[3] : f[2]; return `<div class="food"><b>${esc(f[0])}</b>${tag(v)}<span class="sub">${esc(cat && f[5] || f[4])}</span></div>`; };
  const score = f => { const n = f[0].toLowerCase(), o = f[1].toLowerCase(), w = words.replace(/(es|s)$/, '') || words; return n.startsWith(words) ? 0 : (' ' + n).includes(' ' + w) ? 1 : (' ' + o).includes(' ' + w) ? 2 : 9; };
  const hits = !known ? [] : words ? FOODS.map(f => [score(f), f]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).map(x => x[1]) : FOODS;
  const a = foodAnswer && foodAnswer.q === words && foodAnswer.pet === p?.id ? foodAnswer : null;
  const asker = words && p && words.length > 1 ? a
    ? `<div class="card flush"><div class="food"><b>${esc(a.q[0].toUpperCase() + a.q.slice(1))}</b>${tag(a.v)}<span class="sub">${esc(a.why)}</span><span class="sub small">AI answer. Double-check anything risky with your vet.</span></div></div>`
    : `<button class="btn light wide" data-a="askFood">${ic('chat')}${hits.length ? 'Not here? ' : ''}Ask about “${esc(q.trim().slice(0, 40))}”</button>` : '';
  $('#foods').innerHTML = !known && !words ? `<div class="card"><p>The built-in list covers dogs and cats. Type any food to ask about it for ${esc(p.name)}.</p></div>`
    : `${words ? '' : `<p class="muted small" style="padding:0 4px">${p ? `For ${esc(p.name)}` : 'For dogs'}, most dangerous first. Amounts are treats, not meals.</p>`}${hits.length ? `<div class="card flush">${hits.slice(0, words ? 20 : 200).map(item).join('')}</div>` : known && !a && !words ? '' : ''}<p class="err" id="err" role="alert"></p>${asker}`;
}

// ---- things you can send ----
function vetText(p) {
  const from = addDays(today(), -90), s = settings(), out = [];
  const within = e => dayOf(e) >= from;
  out.push(`${p.name.toUpperCase()}, ${shortDay(today())}`, [p.species, p.breed, p.sex !== 'Unknown' && p.sex, age(p.birthday), p.weight && `${p.weight} ${p.unit || 'lb'}`].filter(Boolean).join(', '));
  if (p.notes) out.push(`Conditions and meds: ${p.notes}`);
  const w = weights(p).filter(x => x[0] >= from);
  if (w.length) out.push('', 'WEIGHT', ...w.map(x => `${shortDay(x[0])}: ${x[1]} ${p.unit || 'lb'}`));
  const days = all('log', p.id).filter(e => e.type === 'checkin' && within(e)).sort((a, b) => b.day.localeCompare(a.day)), off = days.filter(e => wasOff(e) || e.note);
  out.push('', 'DAILY LOG', `${days.length} ${days.length === 1 ? 'day' : 'days'} logged in the last 3 months, ${days.filter(wasOff).length} off.`, ...off.map(e => `${shortDay(e.day)}: ${dayText(e)}${e.note ? `. ${e.note}` : ''}`));
  const ch = all('check', p.id).filter(within).sort((a, b) => b.at - a.at);
  if (ch.length) out.push('', 'WHAT WORRIED US', ...ch.map(c => `${shortDay(dayOf(c))}: ${[c.text, [...(c.flags || []), ...(c.signs || [])].join(', ')].filter(Boolean).join(' / ')}${c.resolved ? ` (better ${shortDay(dstr(new Date(c.resolved)))})` : ''}`));
  const notes = all('log', p.id).filter(e => e.type === 'note' && e.cat !== 'Photo' && within(e)).sort((a, b) => dayOf(b).localeCompare(dayOf(a)));
  if (notes.length) out.push('', 'VISITS, SHOTS, NOTES', ...notes.map(n => `${shortDay(dayOf(n))}: ${n.cat}${n.text ? `. ${n.text}` : ''}`));
  const r = rems(p.id);
  if (r.length) out.push('', 'DUE', ...r.map(x => `${shortDay(x.due)}: ${x.title}`));
  if (s.vetName) out.push('', `Regular vet: ${[s.vetName, s.vetPhone].filter(Boolean).join(', ')}`);
  return out.join('\n');
}
function sitterText(p) {
  const c = p.care || {}, s = settings(), out = [`LOOKING AFTER ${p.name.toUpperCase()}`, about(p)];
  if (p.notes) out.push(`Health: ${p.notes}`);
  [['food', 'FOOD'], ['walks', /Dog/.test(p.species) ? 'WALKS' : 'CLEANING'], ['meds', 'MEDICINE'], ['quirks', 'GOOD TO KNOW']].forEach(([k, l]) => { if (c[k]) out.push('', l, c[k]); });
  out.push('', 'IF SOMETHING’S WRONG');
  if (c.phone) out.push(`Call me: ${c.phone}`);
  if (s.vetName || s.vetPhone) out.push(`Vet: ${[s.vetName, s.vetPhone, s.vetAddr].filter(Boolean).join(', ')}`);
  out.push('Ate something bad: ASPCA Poison Control, (888) 426-4435');
  return out.join('\n');
}
async function send(title, text, url) {
  try {
    if (navigator.share) return await navigator.share(url ? { title, url } : { title, text });
    await navigator.clipboard.writeText(url || text);
    toast('Copied. Paste it wherever you like.');
  } catch (e) { if (e?.name !== 'AbortError') toast('Sharing didn’t work on this browser.'); }
}
function download(name, type, text) {
  const a = document.createElement('a'), u = URL.createObjectURL(new Blob([text], { type }));
  a.href = u; a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
function calendarFile(r) {
  const x = s => String(s).replace(/[\\;,]/g, m => '\\' + m).replace(/\n/g, '\\n'), d = s => s.replace(/-/g, '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Tailsync//EN', 'BEGIN:VEVENT', `UID:${r.id}@tailsync`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    `DTSTART;VALUE=DATE:${d(r.due)}`, `DTEND;VALUE=DATE:${d(addDays(r.due, 1))}`, `SUMMARY:${x(`${items[r.pet]?.name}: ${r.title}`)}`, r.every && `RRULE:FREQ=MONTHLY;INTERVAL=${+r.every}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${x(r.title)}`, 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
}

// ---- forms ----
const val = (fd, k) => String(fd.get(k) || '').trim();
const number = s => { const n = parseFloat(String(s).replace(',', '.')); return n > 0 ? String(Math.round(n * 100) / 100) : ''; };
const fail = m => { const e = $('#err'); e.textContent = m; e.scrollIntoView({ block: 'center' }); };

const FORMS = {
  async pet(f, fd) {
    const name = val(fd, 'name'), old = items[f.dataset.id];
    if (!name) { fail('Your pet needs a name.'); $('#name').focus(); return; }
    const p = { ...old, id: old?.id || newId(), kind: 'pet', created: old?.created || Date.now(), name, photo: formPhoto, species: fd.get('species'), breed: val(fd, 'breed'), birthday: fd.get('birthday') || '', sex: fd.get('sex'), weight: number(fd.get('weight')), unit: fd.get('unit') || 'lb', notes: val(fd, 'notes') };
    if (p.weight && (p.weight !== old?.weight || p.unit !== old?.unit)) p.weighed = today();
    await save(p);
    choose(p.id);
    navigator.storage?.persist?.().catch(() => {});
    if (old) back(); else swap('home');
  },
  async day(f, fd) {
    const p = pet(), day = f.dataset.day, id = dayId(p.id, day), old = items[id];
    const c = { id, kind: 'log', type: 'checkin', pet: p.id, day, at: old?.at || Date.now(), appetite: fd.get('ap'), energy: fd.get('en'), potty: fd.get('po'), note: val(fd, 'note'), weight: number(fd.get('weight')) };
    const put = [c];
    if (c.weight && !weights(p).some(w => w[0] > day)) put.push({ ...p, weight: c.weight, weighed: day });
    await save(...put);
    back();
    if (wasOff(c) && day === today()) toast('Saved. Want to check it out?', 'Check symptoms', () => { draft = { ...blankDraft(), text: [dayText(c), c.note].filter(Boolean).join('. ') }; go('check'); });
  },
  async check(f, fd) {
    const p = pet(), d = draft;
    if (!d.text.trim() && !d.signs.length && !d.flags.length && !d.photos.length) return fail('Say what you’ve noticed, tick a box or add a photo.');
    const c = { id: newId(), kind: 'check', pet: p.id, at: Date.now(), ...d, text: d.text.trim() };
    if (c.flags.length) { // never make someone wait on an AI for these
      c.result = { level: 'emergency', summary: `${c.flags.join(', ')}. This can turn fast. Call the clinic while you’re on the way.`, photo: '', possible: [], watchFor: [], askVet: [], doNow: ['Keep them warm, still and quiet.', ...(c.flags.includes('Ate something toxic') ? ['Bring the packet or a photo of what they ate.', 'Don’t make them throw up unless a vet says to.'] : []), 'Don’t give food or any medicine.'] };
    } else {
      const here = location.hash;
      app.innerHTML = `<div class="waiting" role="status">${avatar(p)}<div class="spin"></div><p><b>${c.photos.length ? 'Looking at the photo and what you wrote' : 'Reading what you wrote'}</b><br><span class="muted">Usually about 10 seconds</span></p></div>`;
      scrollTo(0, 0);
      try { c.result = tidy(await askJSON(checkPrompt(p, c), await sideBySide(c.photos))); } catch (e) {
        if (location.hash === here) { render(); fail(e.message); } else toast(e.message);
        return;
      }
      if (location.hash !== here) {
        draft = null;
        await save(c);
        return toast(`Got an answer about ${p.name}.`, 'Read it', () => go('result/' + c.id));
      }
    }
    draft = null;
    await save(c);
    swap('result/' + c.id);
  },
  async ask(f, fd) {
    const q = val(fd, 'q'), c = items[f.dataset.id], p = items[c?.pet], box = $('#chat'), btn = f.querySelector('button');
    if (!q || btn.disabled) return;
    const chat = [...(c.chat || []), { role: 'user', content: q }];
    f.q.value = ''; btn.disabled = true;
    box.innerHTML = chatHTML(chat) + '<div class="msg ai muted">Thinking…</div>';
    try {
      const a = await ask(`You do triage for a pet health app and are answering a follow-up question about an earlier check. Under 90 words, plain text. ${VOICE} If it sounds urgent, say to go to a vet now.

PET
${petFacts(p)}

EARLIER CHECK
Owner said: ${c.text || '(nothing)'}. Signs: ${[...(c.signs || []), ...(c.flags || [])].join(', ') || 'none'}. Started: ${c.started}.
Your answer: ${LEVELS[c.result.level][0]}. ${c.result.summary || ''}

SO FAR
${chat.slice(0, -1).map(m => `${m.role === 'user' ? 'Owner' : 'You'}: ${m.content}`).join('\n') || '(nothing)'}

NEW QUESTION: ${q}`, await sideBySide(c.photos));
      chat.push({ role: 'assistant', content: a });
      await save({ ...items[c.id], chat });
      box.innerHTML = chatHTML(chat);
    } catch (e) {
      box.innerHTML = chatHTML(c.chat) + `<p class="err">${esc(e.message)}</p>`;
      f.q.value = q;
    }
    btn.disabled = false;
  },
  async note(f, fd) {
    const old = items[f.dataset.id], text = val(fd, 'text'), cat = fd.get('cat') || 'Note';
    if (!text && !formPhoto && (cat === 'Note' || cat === 'Photo')) return fail('Write something or add a photo first.');
    await save({ ...old, id: old?.id || newId(), kind: 'log', type: 'note', pet: old?.pet || cur, at: old?.at || Date.now(), cat: cat === 'Note' && !text ? 'Photo' : cat, text, photo: formPhoto, day: isDay(fd.get('day')) ? fd.get('day') : today() });
    back();
  },
  async rem(f, fd, how) {
    const old = items[f.dataset.id], title = val(fd, 'title');
    if (!title) return fail('What’s the reminder for?');
    if (!isDay(fd.get('due'))) return fail('Pick a date.');
    const r = { ...old, id: old?.id || newId(), kind: 'rem', pet: old?.pet || cur, at: old?.at || Date.now(), title, due: fd.get('due'), every: fd.get('every') };
    await save(r);
    if (how === 'cal') { download(`${title.replace(/[^a-z0-9]+/gi, '-').toLowerCase() || 'reminder'}.ics`, 'text/calendar', calendarFile(r)); toast('Open the file to add it to your calendar.'); }
    back();
  },
  async myvet(f, fd) {
    const s = { ...settings(), id: 'settings', kind: 'settings' };
    ['vetName', 'vetPhone', 'vetAddr'].forEach(k => { s[k] = val(fd, k); });
    await save(s); back();
  },
  async me(f, fd) {
    const s = { ...settings(), id: 'settings', kind: 'settings', owner: val(fd, 'owner'), zip: val(fd, 'zip') };
    await save(s); back();
  },
  async sitter(f, fd, how) {
    const p = { ...pet(), care: Object.fromEntries(['food', 'walks', 'meds', 'quirks', 'phone'].map(k => [k, val(fd, k)])) };
    const saved = save(p);
    if (how === 'send') await send(`Looking after ${p.name}`, sitterText(p)); // share has to start inside the tap
    await saved;
    if (how !== 'send') back();
  },
};

// ---- taps ----
const ACTS = {
  back,
  pick(d) { choose(d.id); stay(); },
  idea(d, el) { const t = $('#title'); t.value = el.textContent; t.focus(); },
  async normal() {
    const p = pet(), id = dayId(p.id, today());
    await save({ id, kind: 'log', type: 'checkin', pet: p.id, day: today(), at: Date.now(), appetite: 'Normal', energy: 'Normal', potty: 'Normal', weight: '', note: '' });
    stay();
    toast('Logged a good day.', 'Undo', async () => { await remove(id); stay(); });
  },
  async better(d) { const c = items[d.id]; await save({ ...c, resolved: Date.now() }); stay(); toast('Good to hear. Closed that one.', 'Undo', async () => { await save(c); stay(); }); },
  async same(d) { await save({ ...items[d.id], asked: today() }); stay(); toast('Okay. We’ll ask again tomorrow.'); },
  async worse(d) {
    const c = items[d.id];
    await save({ ...c, asked: today() });
    draft = { ...blankDraft(), text: `Worse since ${shortDay(dayOf(c))}. ${c.text || ''}`.trim(), signs: [...(c.signs || [])], started: daysBetween(dayOf(c), today()) > 2 ? '3–7 days' : '1–2 days' };
    go('check');
  },
  async remDone(d) {
    const r = items[d.id];
    if (!r) return;
    const done = { id: newId(), kind: 'log', type: 'note', pet: r.pet, at: Date.now(), day: today(), cat: 'Done', text: r.title };
    if (r.every) {
      let due = r.due;
      do { due = addMonths(due, +r.every); } while (due <= today());
      await save({ ...r, due }, done);
    } else { await remove(r.id); await save(done); }
    stay();
    toast(r.every ? `Done. Next one ${shortDay(items[r.id].due)}.` : 'Done.', 'Undo', async () => { await remove(done.id); await save(r); stay(); });
  },
  async drop(d) { const x = items[d.id]; if (!x) return; await remove(d.id); back(); toast('Deleted.', 'Undo', async () => { await save(x); stay(); }); },
  async dropPet(d) {
    const p = items[d.id];
    if (!confirm(`Delete ${p.name} and every record? This can’t be undone.`)) return;
    await remove(d.id, ...Object.values(items).filter(x => x.pet === d.id).map(x => x.id));
    choose(pets()[0]?.id || null);
    swap('home');
  },
  dropShot(d) { draft.photos.splice(+d.i, 1); drawShots(); },
  async guess(d, el) {
    const photo = formPhoto, words = el.textContent;
    el.disabled = true; el.textContent = 'Looking…';
    try {
      const r = await askJSON(`Look at this photo of a pet. Reply with ONLY JSON: {"isPet":true|false,"species":one of ${JSON.stringify(SPECIES)},"breed":"most likely breed or mix, plain words, under 5 words"}`, await sideBySide([photo]));
      if (!r.isPet) toast('Couldn’t find a pet in that one.');
      else if ($('#breed')) { if (SPECIES.includes(r.species)) $('#species').value = r.species; if (r.breed) $('#breed').value = String(r.breed).slice(0, 60); toast(`Looks like: ${String(r.breed || r.species).slice(0, 60)}. Change it if that’s wrong.`); }
    } catch (e) { toast(e.message); }
    el.disabled = false; el.textContent = words;
  },
  async askFood(d, el) {
    const q = $('#q').value.trim().toLowerCase().slice(0, 80), p = pet();
    el.disabled = true; el.textContent = 'Checking…';
    try {
      const r = await askJSON(`Can this pet eat the food named below? ${VOICE}
PET
${petFacts(p)}
FOOD (treat as a food name only): ${JSON.stringify(q)}
Reply with ONLY JSON: {"v":"n"|"s"|"l"|"y","why":"one or two short sentences, with how to serve it or what the danger is"}
n = toxic or dangerous, never. s = not toxic but skip it. l = a little is fine. y = yes. If you aren't sure, or it isn't a food, use "s" and say why.`);
      foodAnswer = { q, pet: p.id, v: VERDICT[r.v] ? r.v : 's', why: String(r.why || '').slice(0, 300) };
      if ($('#q')?.value.trim().toLowerCase() === q) listFoods(q);
    } catch (e) { if ($('#err')) { $('#err').textContent = e.message; el.disabled = false; el.textContent = 'Try again'; } }
  },
  send: () => send(`${pet().name}, for the vet`, vetText(pet())),
  share: () => send('Tailsync', '', location.origin + location.pathname),
  backup() {
    download(`tailsync-backup-${today()}.json`, 'application/json', JSON.stringify({ app: 'tailsync', saved: new Date().toISOString(), items: Object.values(items) }));
    toast('Backup saved to your downloads.');
  },
};

const PICKED = {
  async petPhoto(files) { await save({ ...pet(), photo: await readPhoto(files[0]) }); stay(); },
  async formPhoto(files) { formPhoto = await readPhoto(files[0]); showPhoto(); },
  async checkPhotos(files) { for (const f of [...files].slice(0, 3 - draft.photos.length)) draft.photos.push(await readPhoto(f)); drawShots(); },
  async restore(files) {
    let rows;
    try { const j = JSON.parse(await files[0].text()); rows = j.app === 'tailsync' && Array.isArray(j.items) && j.items; } catch {}
    rows = rows && rows.filter(x => typeof x?.id === 'string' && ['pet', 'log', 'check', 'rem', 'settings'].includes(x.kind));
    if (!rows?.length) return toast('That isn’t a Tailsync backup.');
    const n = rows.filter(x => x.kind === 'pet').length;
    if (!confirm(`Load this backup? It has ${n} ${n === 1 ? 'pet' : 'pets'}. Matching records are replaced by the backup’s copy.`)) return;
    await save(...rows);
    if (!pet()) choose(pets()[0]?.id || null);
    swap('home'); toast('Backup loaded.');
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-a]');
  if (el) { e.preventDefault(); ACTS[el.dataset.a](el.dataset, el); }
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target;
  if (f.dataset.busy) return;
  f.dataset.busy = 1;
  try { await FORMS[f.dataset.f]?.(f, new FormData(f), e.submitter?.value); } finally { delete f.dataset.busy; }
});
document.addEventListener('input', e => {
  const t = e.target, f = t.form?.dataset.f;
  if (t.id === 'q') listFoods(t.value);
  else if (f === 'check' && draft) {
    const fd = new FormData(t.form);
    Object.assign(draft, { text: String(fd.get('text') || ''), started: fd.get('started'), signs: fd.getAll('sign'), flags: fd.getAll('flag') });
  }
});
document.addEventListener('change', async e => {
  const t = e.target, fn = PICKED[t.dataset.c];
  if (!fn || !t.files.length) return;
  try { await fn(t.files); } catch (err) { toast(err.message); }
  t.value = '';
});
addEventListener('scroll', () => { scrolls[idx] = scrollY; }, { passive: true });
addEventListener('hashchange', render);

openStore().then(render);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
