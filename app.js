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
  if (d < 0) return `${-d} days late`;
  return d < 7 ? fmt(s, { weekday: 'long' }) : `In ${d} days`;
}
function age(b) {
  if (!isDay(b)) return null;
  const n = new Date(), d = parseD(b);
  const m = (n.getFullYear() - d.getFullYear()) * 12 + n.getMonth() - d.getMonth() - (n.getDate() < d.getDate() ? 1 : 0);
  return m < 0 ? null : m < 1 ? 'new' : m < 24 ? `${m} mo${m === 1 ? '' : 's'}` : `${Math.floor(m / 12)} yrs`;
}

// ---- fixed lists ----
const COLLARS = {
  marigold: ['Marigold', '#f5b81c', 0], red: ['Red', '#b8232f', 1], hunter: ['Hunter', '#1f6143', 1], royal: ['Royal', '#234fa3', 1],
  pink: ['Pink', '#f2a0bd', 0], sky: ['Sky', '#8fcbe8', 0], leather: ['Leather', '#7b4a2b', 1], black: ['Black', '#2a2c30', 1],
};
const SPECIES = ['Dog', 'Cat', 'Rabbit', 'Guinea pig', 'Hamster', 'Bird', 'Reptile', 'Fish', 'Other'];
const SIGNS = ['Not eating', 'Vomiting', 'Diarrhea', 'Low energy', 'Limping', 'Itching', 'Coughing or sneezing', 'Drinking a lot more', 'Eye or ear problem', 'Lump, rash or wound', 'Seems in pain', 'Peeing more or less'];
const FLAGS = ['Trouble breathing', 'Collapsed', 'Seizure', 'Ate something toxic', 'Swollen, hard belly', 'Bleeding that won’t stop', 'Can’t pee', 'Pale or blue gums', 'Hit by a car or bad fall'];
const LEVELS = {
  emergency: ['Go to an emergency vet now', 'Emergency'],
  vet_soon: ['See a vet in the next day or two', 'See a vet soon'],
  monitor: ['Keep an eye on it at home', 'Watching at home'],
  ok: ['This looks fine', 'Looked fine'],
};
const KINDS = ['Note', 'Photo', 'Vet visit', 'Vaccine', 'Medication', 'Grooming'];
const REPEATS = [['', 'Never'], ['1', 'Every month'], ['3', 'Every 3 months'], ['6', 'Every 6 months'], ['12', 'Every year']];
const VERDICT = { n: 'Never', s: 'Skip it', l: 'A little', y: 'Yes' };
const VIDEO = [['Vetster', 'https://vetster.com', 'Book a licensed vet by video, often the same day'], ['Pawp', 'https://pawp.com', 'Membership, chat or video around the clock']];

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

const wasOff = c => c.appetite !== 'Normal' || c.energy !== 'Normal' || c.potty !== 'Normal';
function dayText(c) {
  const t = [];
  if (c.appetite !== 'Normal') t.push(c.appetite === 'Less' ? 'ate less' : 'ate more');
  if (c.energy !== 'Normal') t.push(c.energy === 'Low' ? 'low energy' : 'wired');
  if (c.potty !== 'Normal') t.push('bathroom was off');
  const s = t.join(', ') || 'normal day';
  return s[0].toUpperCase() + s.slice(1);
}
const they = p => /^Female/.test(p?.sex) ? ['she', 'her', 'her', 'she’s'] : /^Male/.test(p?.sex) ? ['he', 'him', 'his', 'he’s'] : ['they', 'them', 'their', 'they’re'];
const about = p => [p.breed || p.species, p.weight && `${p.weight} ${p.unit || 'lb'}`].filter(Boolean).join(', ');

function weights(p) {
  const w = all('log', p.id).filter(c => c.type === 'checkin' && parseFloat(c.weight) > 0).map(c => [c.day, parseFloat(c.weight)]);
  // The weight typed on the pet's own page counts too, on the day it was typed.
  if (isDay(p.weighed) && parseFloat(p.weight) > 0 && !w.some(x => x[0] === p.weighed)) w.push([p.weighed, parseFloat(p.weight)]);
  return w.sort((a, b) => a[0].localeCompare(b[0]));
}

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
const TABS = ['home', 'records', 'food', 'vet'];
const go = h => { location.hash = h; };
const swap = h => { if (location.hash === '#' + h) render(); else location.replace('#' + h); };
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
  const open = ['vet', 'food', 'pet', 'pets', 'myvet'];
  if (!pet() && !open.includes(name)) name = 'pet';

  if (Date.now() - toastAt > 700) $('#toast').hidden = true; // don't carry an old undo onto another screen
  paint(pet()?.collar);
  const s = SCREENS[name](arg);
  app.innerHTML = s.html;
  app.className = s.form ? 'form' : '';
  document.title = s.title ? `${s.title} · Tailsync` : 'Tailsync';
  const tabs = $('#tabs');
  tabs.hidden = !!s.form || !pet();
  tabs.innerHTML = TABS.map(t => `<a href="#${t}"${t === s.tab ? ' aria-current="page"' : ''}><span>${t === 'home' ? esc(pet()?.name) : t[0].toUpperCase() + t.slice(1)}</span></a>`).join('');
  s.after?.();
  scrollTo(0, fresh ? 0 : scrolls[idx] || 0);
}
const stay = () => { const y = scrollY; render(); scrollTo(0, y); };

function paint(key) {
  const [, c, light] = COLLARS[key] || COLLARS.marigold, st = document.documentElement.style;
  st.setProperty('--collar', c);
  st.setProperty('--on-collar', light ? '#fff' : '#17181a');
  st.setProperty('--stitch', light ? 'rgb(255 255 255 / .6)' : 'rgb(23 24 26 / .45)');
  $('meta[name=theme-color]').content = c;
}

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
const blockHead = (title, { back: b, cls = '', body = '' } = {}) => `<header class="block ${cls}">${b ? '<button class="back" data-a="back">Back</button>' : ''}<h1>${title}</h1>${body}</header>${cls ? '' : '<div class="hem"></div>'}`;
function tagHTML(name, small, attr = '') {
  const n = (name || '').trim() || '?', longest = Math.max(...n.split(/\s+/).map(w => w.length));
  const size = longest <= 5 ? 25 : longest === 6 ? 22 : longest === 7 ? 19 : longest === 8 ? 17 : 14;
  return `<span${attr}><b style="font-size:${size}px">${esc(n)}</b>${small ? `<small>${esc(small)}</small>` : ''}</span>`;
}
const radios = (name, opts, v) => `<div class="seg">${opts.map(o => { const [k, l] = Array.isArray(o) ? o : [o, o]; return `<label><input type="radio" name="${name}" value="${esc(k)}"${k === v ? ' checked' : ''}><span>${esc(l)}</span></label>`; }).join('')}</div>`;
const ticks = (name, opts, on = [], cls = '') => `<div class="opts ${cls}">${opts.map(o => `<label><input type="checkbox" name="${name}" value="${esc(o)}"${on.includes(o) ? ' checked' : ''}><span>${esc(o)}</span></label>`).join('')}</div>`;
const field = (id, label, inner) => `<div class="f"><label for="${id}">${label}</label>${inner}</div>`;
const set = (label, inner) => `<fieldset class="f"><legend>${label}</legend>${inner}</fieldset>`;
const select = (id, opts, v) => `<select id="${id}" name="${id}">${opts.map(o => { const [k, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(k)}"${String(k) === String(v ?? '') ? ' selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
const bullets = a => `<ul class="plain">${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`;
const dateCol = s => `<span class="date"><b>${parseD(s).getDate()}</b>${fmt(s, { month: 'short' })}</span>`;
const poison = `<a class="item" href="tel:8884264435"><span><b>ASPCA Poison Control</b><span class="sub">(888) 426-4435, day or night. They may charge a fee.</span></span><span class="act">Call</span></a>`;

function remItem(r) {
  return `<li><div class="item">${dateCol(r.due)}<a class="item" style="padding:0" href="#rem/${esc(r.id)}"><span><b>${esc(r.title)}</b><span class="sub">${dueText(r.due)}${r.every ? ', repeats' : ''}</span></span></a><button class="tick" data-a="remDone" data-id="${esc(r.id)}" aria-label="Mark ${esc(r.title)} done">Done</button></div></li>`;
}
function entryItem(e) {
  const thumb = e.photo || e.photos?.[0];
  const img = thumb ? `<img class="thumb" src="${esc(thumb)}" alt="">` : '';
  if (e.kind === 'check') {
    return `<li><a class="item" href="#result/${esc(e.id)}">${dateCol(dayOf(e))}<span style="flex:1"><b>${esc(e.text || [...(e.flags || []), ...(e.signs || [])].join(', ') || 'Symptom check')}</b><span class="sub">${LEVELS[e.result?.level]?.[1] || 'Not answered'}${e.resolved ? ', better now' : ''}</span></span>${img}</a></li>`;
  }
  if (e.type === 'checkin') {
    return `<li><a class="item" href="#day/${esc(e.day)}">${dateCol(e.day)}<span style="flex:1"><b>${esc(dayText(e))}</b>${e.note || e.weight ? `<span class="sub">${esc([e.weight && `${e.weight} ${items[e.pet]?.unit || 'lb'}`, e.note].filter(Boolean).join('. '))}</span>` : ''}</span></a></li>`;
  }
  return `<li><a class="item" href="#note/${esc(e.id)}">${dateCol(dayOf(e))}<span style="flex:1"><b>${esc(e.cat)}</b>${e.text ? `<span class="sub">${esc(e.text)}</span>` : ''}</span>${img}</a></li>`;
}

function chart(p) {
  const w = weights(p);
  if (w.length < 2) return '';
  const unit = p.unit || 'lb', t = w.map(x => +parseD(x[0])), v = w.map(x => x[1]);
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const X = i => 8 + (t[i] - t[0]) / (t.at(-1) - t[0]) * 318, Y = i => 96 - (v[i] - lo) / span * 62;
  const diff = Math.round((v.at(-1) - v[0]) * 10) / 10, n = v.length - 1;
  const line = diff ? `${diff > 0 ? 'Up' : 'Down'} ${Math.abs(diff)} ${unit} since ${shortDay(w[0][0])}.` : `Same as ${shortDay(w[0][0])}.`;
  return `<section class="in"><h2>Weight</h2><p class="soft">${line}</p>
<svg class="chart" viewBox="0 0 340 130" role="img" aria-label="Weight from ${v[0]} to ${v[n]} ${unit}. ${line}">
<line x1="8" x2="332" y1="106" y2="106"/><path d="M${v.map((_, i) => `${X(i).toFixed(1)} ${Y(i).toFixed(1)}`).join('L')}"/>
${v.map((_, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(i).toFixed(1)}" r="${i === n ? 6 : 3.5}"/>`).join('')}
<text x="2" y="${Y(0) - 14}">${v[0]}</text><text class="now" x="336" y="${Y(n) - 14}" text-anchor="end">${v[n]} ${unit}</text>
<text x="2" y="126">${shortDay(w[0][0])}</text><text x="336" y="126" text-anchor="end">${shortDay(w[n][0])}</text></svg></section>`;
}

// An unfinished symptom check survives a trip to another screen.
let draft = null;
const blankDraft = () => ({ text: '', started: 'Today', signs: [], flags: [], photos: [] });
let formPhoto = '';
let foodAnswer = null;

// ---- screens ----
const SCREENS = {
  home() {
    const p = pet(), t = today(), c = items[dayId(p.id, t)], [he, him] = they(p);
    const due = rems(p.id).filter(r => daysBetween(t, r.due) <= 14).slice(0, 4);
    const open = all('check', p.id).filter(x => x.result && x.result.level !== 'ok' && !x.resolved && daysBetween(dayOf(x), t) < 21).sort((a, b) => b.at - a.at)[0];
    const asked = open && (open.asked || dayOf(open)) === t;
    const week = [6, 5, 4, 3, 2, 1, 0].map(i => addDays(t, -i)), logged = week.map(d => items[dayId(p.id, d)]).filter(Boolean);
    const off = logged.filter(wasOff).length;
    const line = !logged.length ? 'Tap a day to fill it in.' : off ? `${off} off ${off === 1 ? 'day' : 'days'} out of ${logged.length} logged this week.` : `${logged.length === 1 ? 'One normal day' : `${logged.length} normal days`} logged this week.`;
    const daily = c
      ? `<div class="row"><p><b>${esc(dayText(c))}.</b>${c.note ? ` ${esc(c.note)}` : ''}</p><a class="link" href="#day/${t}">Change</a></div>`
      : `<div class="pair"><button class="btn col" data-a="normal">Normal day</button><a class="btn" href="#day/${t}">Something’s off</a></div>`;
    return {
      tab: 'home', title: p.name,
      html: `${p.photo ? `<img class="photo" src="${esc(p.photo)}" alt="${esc(p.name)}">` : `<div class="nophoto"><label class="link" style="position:relative">Add a photo of ${esc(p.name)}<input class="vh" type="file" accept="image/*" data-c="petPhoto"></label></div>`}
<div class="strap"></div>
<div class="who"><button class="tag swing" data-a="tag" aria-label="${esc(p.name)}. Switch pets and settings">${tagHTML(p.name, age(p.birthday))}</button>
<div><h1 class="vh">${esc(p.name)}</h1><p><b>${esc(about(p))}</b></p>${p.notes ? `<p class="soft">${esc(p.notes.length > 70 ? p.notes.slice(0, 68).trim() + '…' : p.notes)}</p>` : ''}<a class="link" href="#pet/${esc(p.id)}">Edit</a></div></div>
${open ? `<section class="ask"><div><p><b>${asked ? LEVELS[open.result.level][0] : `Is ${he === 'they' ? esc(p.name) : he} any better?`}</b></p><a class="link" href="#result/${esc(open.id)}">${esc((open.text || [...open.flags, ...open.signs].join(', ') || 'Your last symptom check').slice(0, 90))}</a></div>
<div class="trio"><button class="btn" data-a="better" data-id="${esc(open.id)}">Better</button>${asked ? '' : `<button class="btn" data-a="same" data-id="${esc(open.id)}">Same</button>`}<button class="btn" data-a="worse" data-id="${esc(open.id)}">Worse</button></div></section>` : ''}
<section class="in"><h2>How was today?</h2>${daily}</section>
<section style="padding-top:20px"><div class="days">${week.map(d => { const x = items[dayId(p.id, d)]; return `<a href="#day/${d}" class="${x ? wasOff(x) ? 'off' : 'good' : ''}" aria-label="${longDay(d)}: ${x ? esc(dayText(x)) : 'not logged'}"><i></i></a>`; }).join('')}</div>
<div class="daynames" aria-hidden="true">${week.map(d => `<span>${d === t ? 'Today' : fmt(d, { weekday: 'short' })}</span>`).join('')}</div>
<p class="soft" style="padding:8px var(--gutter) 0">${line}</p></section>
<div class="in"><a class="btn main" href="#check">Worried? Check ${him === 'them' ? 'the' : they(p)[2]} symptoms</a></div>
<section class="in"><div class="row"><h2>Coming up</h2><a class="link" href="#rem/new">Add</a></div>${due.length ? `<ul class="list">${due.map(remItem).join('')}</ul>` : `<p class="soft">Nothing due in the next two weeks.</p>`}</section>`,
    };
  },

  records() {
    const p = pet();
    const list = [...all('check', p.id), ...all('log', p.id)].sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || b.at - a.at);
    const r = rems(p.id);
    let html = '', run = [];
    const flush = () => { // squash plain normal days into one line
      if (run.length === 1) html += entryItem(run[0]);
      else if (run.length) html += `<li><div class="item">${dateCol(run[0].day)}<span><b>${run.length} normal days</b><span class="sub">${shortDay(run.at(-1).day)} to ${shortDay(run[0].day)}</span></span></div></li>`;
      run = [];
    };
    list.forEach(e => {
      if (e.type === 'checkin' && !wasOff(e) && !e.note && !e.weight) return run.push(e);
      flush(); html += entryItem(e);
    });
    flush();
    return {
      tab: 'records', title: 'Records',
      html: `${blockHead('Records')}
<div class="in"><ul class="list" style="border-top:0"><li style="border:0"><a class="item" href="#summary"><span><b>Summary for the vet</b><span class="sub">Everything from the last 3 months on one page</span></span><span class="act">Open</span></a></li><li><a class="item" href="#sitter"><span><b>Care sheet for a sitter</b><span class="sub">Food, walks, meds and who to call</span></span><span class="act">Open</span></a></li></ul></div>
${chart(p)}
<section class="in"><div class="row"><h2>Reminders</h2><a class="link" href="#rem/new">Add</a></div>${r.length ? `<ul class="list">${r.map(remItem).join('')}</ul>` : '<p class="soft">Flea and tick, heartworm, shots, nail trims.</p>'}</section>
<section class="in"><div class="row"><h2>Diary</h2><a class="link" href="#note/new">Add</a></div>${html ? `<ul class="list">${html}</ul>` : `<p class="soft">Vet visits, shots, photos, anything you’d want to look back on.</p>`}</section>`,
    };
  },

  food() {
    const p = pet();
    return {
      tab: 'food', title: 'Food',
      html: `${blockHead(`Can ${p ? esc(p.name) : 'they'} eat that?`, { body: '<div><label class="vh" for="q">Food</label><input id="q" type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" placeholder="grapes, cheese, popcorn"></div>' })}
<div class="in" id="foods"></div>
<div class="in"><div class="warn"><h2>Already ate it?</h2><p>Don’t wait for symptoms. Have the packet, the amount and ${p ? esc(p.name) + '’s' : 'their'} weight ready.</p><a class="btn danger" href="tel:8884264435">Call poison control</a><p class="soft">ASPCA, (888) 426-4435, day or night. They may charge a fee.</p></div></div>`,
      after: () => listFoods(''),
    };
  },

  vet() {
    const s = settings(), p = pet();
    return {
      tab: 'vet', title: 'Vet',
      html: `${blockHead('Vet', { back: !p, body: p ? `<a class="btn main" href="#check">Check ${esc(p.name)}’s symptoms</a>` : '' })}
<div class="in"><div class="warn"><h2>Don’t wait on these</h2><ul><li>Trouble breathing, or a cat panting with its mouth open</li><li>Collapse or a seizure</li><li>Swollen, hard belly, or retching with nothing coming up</li><li>Straining to pee with nothing coming out, above all in male cats</li><li>Pale, white or blue gums</li><li>Bleeding that won’t stop after 5 minutes of pressure</li><li>Hit by a car or a bad fall, even if they seem fine</li></ul><a class="btn danger" href="${esc(near('emergency vet'))}" target="_blank" rel="noopener">Find an emergency vet</a></div></div>
<section class="in"><div class="row"><h2>Your vet</h2>${s.vetName || s.vetPhone ? '<a class="link" href="#myvet">Edit</a>' : ''}</div><ul class="list">${s.vetName || s.vetPhone
    ? `<li><${s.vetPhone ? `a href="${esc(tel(s.vetPhone))}"` : 'div'} class="item"><span><b>${esc(s.vetName || 'My vet')}</b><span class="sub">${esc([s.vetPhone, s.vetAddr].filter(Boolean).join(', '))}</span></span>${s.vetPhone ? '<span class="act">Call</span>' : ''}</${s.vetPhone ? 'a' : 'div'}></li>`
    : '<li><a class="item" href="#myvet"><span><b>Save your vet’s number</b><span class="sub">So it’s one tap when you need it</span></span><span class="act">Add</span></a></li>'}
<li><a class="item" href="${esc(near('veterinarian'))}" target="_blank" rel="noopener"><span><b>Vets near you</b></span><span class="act">Map</span></a></li></ul></section>
<section class="in"><h2>See a vet by video</h2><ul class="list">${VIDEO.map(([n, u, d]) => `<li><a class="item" href="${u}" target="_blank" rel="noopener"><span><b>${n}</b><span class="sub">${d}</span></span><span class="act">Visit</span></a></li>`).join('')}</ul></section>
<section class="in"><h2>Poison helplines</h2><ul class="list"><li>${poison}</li><li><a class="item" href="tel:8557647661"><span><b>Pet Poison Helpline</b><span class="sub">(855) 764-7661, day or night. They charge a fee.</span></span><span class="act">Call</span></a></li></ul></section>`,
    };
  },

  pet(id) {
    const p = items[id]?.kind === 'pet' ? items[id] : null, first = !pets().length, v = p || {};
    formPhoto = v.photo || '';
    const key = v.collar || (p ? 'marigold' : Object.keys(COLLARS)[pets().length % 8]);
    const gift = localGet('tailsync.for', '');
    return {
      form: true, title: p ? `Edit ${p.name}` : 'New pet',
      html: `${blockHead(p ? `${esc(p.name)}’s details` : first && gift ? `${esc(gift)}, who’s getting the collar?` : 'Who’s getting the collar?', { back: !first, body: first ? '<p>Tailsync keeps track of how your pet is doing, and helps you decide how worried to be when something’s off.</p>' : '' })}
<div style="display:flex;justify-content:center"><div class="tag" id="tag">${tagHTML(v.name, age(v.birthday))}</div></div>
<form data-f="pet" data-id="${esc(p?.id)}" novalidate>
${first && isIOS && !installed ? '<p class="soft"><b>On an iPhone?</b> Tap Share, then Add to Home Screen, and set up your pet from there. The home screen app keeps its own records, separate from Safari.</p>' : ''}
${field('name', 'Name', `<input id="name" name="name" maxlength="24" autocomplete="off" autocapitalize="words" enterkeyhint="done" value="${esc(v.name)}">`)}
${set('Collar', `<div class="collars">${Object.entries(COLLARS).map(([k, [l, c, light]]) => `<label><input type="radio" name="collar" value="${k}"${k === key ? ' checked' : ''}><span style="background:${c};color:${light ? '#fff' : '#17181a'}">${l}</span></label>`).join('')}</div>`)}
<div class="f"><span class="lab">Photo</span><div class="shots one" id="shot"></div><label class="pick"><span id="pickText">Choose a photo</span><input type="file" accept="image/*" data-c="formPhoto"></label><button type="button" class="link" data-a="guess" id="guess" hidden>Guess the breed from this photo</button></div>
<div class="pair">${field('species', 'Species', select('species', SPECIES, v.species || 'Dog'))}${field('breed', 'Breed', `<input id="breed" name="breed" maxlength="60" autocomplete="off" value="${esc(v.breed)}">`)}</div>
${field('sex', 'Sex', select('sex', ['Unknown', 'Female', 'Male', 'Female, spayed', 'Male, neutered'], v.sex || 'Unknown'))}
${field('birthday', 'Birthday, or your best guess', `<input id="birthday" name="birthday" type="date" max="${today()}" value="${esc(v.birthday)}">`)}
<div class="pair">${field('weight', 'Weight', `<input id="weight" name="weight" inputmode="decimal" maxlength="7" autocomplete="off" value="${esc(v.weight)}">`)}${set('Unit', radios('unit', ['lb', 'kg'], v.unit || 'lb'))}</div>
${field('notes', 'Allergies, conditions, meds', `<textarea id="notes" name="notes" maxlength="800">${esc(v.notes)}</textarea>`)}
<p class="err" id="err" role="alert"></p>
<div class="send"><button class="btn col wide">${p ? 'Save' : 'Add this pet'}</button></div></form>
<div class="under">${p ? `<button class="link del" data-a="dropPet" data-id="${esc(p.id)}">Delete ${esc(p.name)} and all records</button>` : first ? '<a class="link" href="#vet">Need a vet right now?</a>' : ''}</div>`,
      after() { paint(key); showShot(); },
    };
  },

  day(d) {
    const p = pet(), day = isDay(d) && d <= today() ? d : today(), c = items[dayId(p.id, day)] || {};
    return {
      form: true, title: 'Day',
      html: `${blockHead(day === today() ? 'Today' : longDay(day), { back: true })}
<form data-f="day" data-day="${day}">
${set('Eating', radios('ap', [['Less', 'Less'], ['Normal', 'Normal'], ['More', 'More']], c.appetite || 'Normal'))}
${set('Energy', radios('en', [['Low', 'Low'], ['Normal', 'Normal'], ['High', 'Wired']], c.energy || 'Normal'))}
${set('Pee and poop', radios('po', [['Normal', 'Normal'], ['Off', 'Something off']], c.potty || 'Normal'))}
${field('note', 'Anything to remember', `<input id="note" name="note" maxlength="200" autocomplete="off" value="${esc(c.note)}">`)}
${field('weight', `Weight in ${p.unit || 'lb'}, if you weighed ${they(p)[1]}`, `<input id="weight" name="weight" inputmode="decimal" maxlength="7" autocomplete="off" value="${esc(c.weight)}">`)}
<div class="send"><button class="btn col wide">Save</button></div></form>
<div class="under">${c.id ? `<button class="link del" data-a="drop" data-id="${esc(c.id)}">Clear this day</button>` : ''}</div>`,
    };
  },

  check() {
    const p = pet();
    draft ||= blankDraft();
    return {
      form: true, title: 'Symptoms',
      html: `${blockHead(`What’s wrong with ${esc(p.name)}?`, { back: true })}
<form data-f="check" novalidate>
<details class="warn"${draft.flags.length ? ' open' : ''}><summary>Is it one of the serious ones?</summary><div style="display:grid;gap:12px">${ticks('flag', FLAGS, draft.flags, 'urgent')}<a class="btn danger" href="${esc(near('emergency vet'))}" target="_blank" rel="noopener">Find an emergency vet</a></div></details>
${field('text', 'What have you noticed?', `<textarea id="text" name="text" maxlength="1500" placeholder="Licking a front paw since yesterday, limping a bit after walks">${esc(draft.text)}</textarea>`)}
<div class="f"><span class="lab">Photos, if it shows</span><div class="shots" id="shots"></div><label class="pick" id="addShot"><span>Add a photo</span><input type="file" accept="image/*" multiple data-c="checkPhotos"></label></div>
${set('Since when?', radios('started', ['Today', '1–2 days', '3–7 days', 'Longer'], draft.started))}
${set('Anything else?', ticks('sign', SIGNS, draft.signs))}
<p class="err" id="err" role="alert"></p>
<div class="send"><button class="btn main wide">How worried should I be?</button></div></form>
<div class="under soft">Answers come from an AI and can be wrong. If your gut says go, go.</div>`,
      after: drawShots,
    };
  },

  result(id) {
    const c = items[id], r = c?.result, p = items[c?.pet];
    if (!r || !p) return { title: 'Gone', html: `${blockHead('That check is gone', { back: true })}` };
    const s = settings(), call = s.vetPhone ? `<a class="btn" href="${esc(tel(s.vetPhone))}">Call ${esc(s.vetName || 'your vet')}</a>` : `<a class="btn" href="${esc(near('veterinarian'))}" target="_blank" rel="noopener">Vets near you</a>`;
    const act = r.level === 'emergency' ? `<a class="btn danger" href="${esc(near('emergency vet'))}" target="_blank" rel="noopener">Find an emergency vet</a>${(c.flags || []).includes('Ate something toxic') ? '<a class="btn" href="tel:8884264435">Call poison control</a>' : s.vetPhone ? call : ''}`
      : r.level === 'vet_soon' ? `<div class="pair">${call}<a class="btn" href="#vet">See one by video</a></div>` : '';
    const why = r.summary || r.headline || '';
    return {
      title: LEVELS[r.level][1],
      html: `${blockHead(LEVELS[r.level][0], { back: true, cls: r.level, body: why ? `<p>${esc(why)}</p>` : '' })}
${act ? `<div class="in">${act}</div>` : ''}
${r.doNow?.length ? `<section class="in"><h2>Right now</h2>${bullets(r.doNow)}</section>` : ''}
${r.watchFor?.length ? `<div class="in"><div class="warn"><h2>Go straight in if you see</h2>${bullets(r.watchFor)}</div></div>` : ''}
${r.possible?.length ? `<section class="in"><h2>What it could be</h2>${r.possible.map(x => `<p><b>${esc(x.name)}.</b> ${esc(x.why)}</p>`).join('')}${r.photo ? `<p class="soft">In the photo: ${esc(r.photo)}</p>` : ''}</section>` : ''}
${r.askVet?.length ? `<section class="in"><h2>Ask the vet</h2>${bullets(r.askVet)}</section>` : ''}
<section class="in"><h2>Still wondering?</h2><div id="chat">${chatHTML(c.chat)}</div></section>
<form data-f="ask" data-id="${esc(c.id)}" style="padding-top:12px;gap:10px"><label class="vh" for="ask">Your question</label><input id="ask" name="q" maxlength="600" autocomplete="off" enterkeyhint="send" placeholder="Can ${esc(p.name)} still go on walks?"><button class="btn">Ask</button></form>
<section class="in"><h2>What you said</h2><p>${esc(c.text || 'No description.')}</p><p class="soft">${esc([`Started: ${(c.started || '').toLowerCase()}`, ...(c.signs || []), ...(c.flags || [])].join(', '))}</p>${c.photos?.length ? `<div class="shots">${c.photos.map(u => `<img src="${esc(u)}" alt="Photo from this check">`).join('')}</div>` : ''}<p class="soft">${longDay(dayOf(c))}. Answered by an AI, which can be wrong and can’t examine ${esc(p.name)}.</p>
<button class="link del" data-a="drop" data-id="${esc(c.id)}">Delete this check</button></section>`,
      tab: 'vet',
    };
  },

  note(id) {
    const n = items[id] || {};
    formPhoto = n.photo || '';
    return {
      form: true, title: 'Diary',
      html: `${blockHead(n.id ? 'Edit entry' : 'New entry', { back: true })}
<form data-f="note" data-id="${esc(n.id)}" novalidate>
${set('What is it?', `<div class="opts">${KINDS.concat(n.cat && !KINDS.includes(n.cat) ? [n.cat] : []).map(k => `<label><input type="radio" name="cat" value="${esc(k)}"${k === (n.cat || 'Note') ? ' checked' : ''}><span>${esc(k)}</span></label>`).join('')}</div>`)}
${field('text', 'Details', `<textarea id="text" name="text" maxlength="1500">${esc(n.text)}</textarea>`)}
<div class="f"><span class="lab">Photo</span><div class="shots one" id="shot"></div><label class="pick"><span id="pickText">Choose a photo</span><input type="file" accept="image/*" data-c="formPhoto"></label></div>
${field('day', 'Date', `<input id="day" name="day" type="date" value="${esc(n.day || today())}">`)}
<p class="err" id="err" role="alert"></p>
<div class="send"><button class="btn col wide">Save</button></div></form>
<div class="under">${n.id ? `<button class="link del" data-a="drop" data-id="${esc(n.id)}">Delete this entry</button>` : ''}</div>`,
      after: showShot,
    };
  },

  rem(id) {
    const r = items[id] || {};
    return {
      form: true, title: 'Reminder',
      html: `${blockHead(r.id ? 'Edit reminder' : 'New reminder', { back: true })}
<form data-f="rem" data-id="${esc(r.id)}" novalidate>
${field('title', 'What for?', `<input id="title" name="title" maxlength="80" autocomplete="off" value="${esc(r.title)}" list="ideas"><datalist id="ideas">${['Flea and tick', 'Heartworm pill', 'Rabies shot', 'Checkup', 'Dewormer', 'Nail trim', 'Teeth cleaning'].map(x => `<option value="${x}">`).join('')}</datalist>`)}
${field('due', 'When?', `<input id="due" name="due" type="date" value="${esc(r.due || today())}">`)}
${field('every', 'Repeat', select('every', REPEATS, r.every))}
<p class="soft">Tailsync can’t buzz your phone by itself. Put it in your calendar and you’ll get an alert at 9am that day.</p>
<p class="err" id="err" role="alert"></p>
<div class="send pair"><button class="btn" value="save">Just save</button><button class="btn col" value="cal">Save to calendar</button></div></form>
<div class="under">${r.id ? `<button class="link del" data-a="drop" data-id="${esc(r.id)}">Delete this reminder</button>` : ''}</div>`,
    };
  },

  myvet() {
    const s = settings();
    return {
      form: true, title: 'Your vet',
      html: `${blockHead('Your vet', { back: true })}
<form data-f="myvet">
${field('vetName', 'Name of the clinic', `<input id="vetName" name="vetName" maxlength="80" autocomplete="off" value="${esc(s.vetName)}">`)}
${field('vetPhone', 'Phone', `<input id="vetPhone" name="vetPhone" type="tel" maxlength="30" autocomplete="off" value="${esc(s.vetPhone)}">`)}
${field('vetAddr', 'Address', `<input id="vetAddr" name="vetAddr" maxlength="160" autocomplete="off" value="${esc(s.vetAddr)}">`)}
${field('zip', 'Your ZIP or town, for map searches', `<input id="zip" name="zip" maxlength="60" autocomplete="off" value="${esc(s.zip)}">`)}
<div class="send"><button class="btn col wide">Save</button></div></form><div class="under"></div>`,
    };
  },

  summary() {
    const p = pet();
    return {
      title: 'Summary for the vet', tab: 'records',
      html: `${blockHead('For the vet', { back: true })}<div class="in"><button class="btn main" data-a="send" data-what="summary">Send it</button><div class="sheet">${esc(vetText(p))}</div></div>`,
    };
  },

  sitter() {
    const p = pet(), c = p.care || {};
    const box = (k, l, ph) => field(k, l, `<textarea id="${k}" name="${k}" maxlength="700" style="min-height:92px" placeholder="${ph}">${esc(c[k])}</textarea>`);
    return {
      form: true, title: 'Care sheet',
      html: `${blockHead(`Looking after ${esc(p.name)}`, { back: true, body: '<p>Fill it in once and send it to whoever’s got the keys.</p>' })}
<form data-f="sitter">
${box('food', 'Food', 'One cup at 7 and 6. Kibble is under the sink.')}
${box('walks', /Dog/.test(p.species) ? 'Walks and bathroom' : 'Litter, cage or tank', /Dog/.test(p.species) ? 'Three a day. Pulls toward squirrels.' : 'Scoop every evening.')}
${box('meds', 'Medicine', 'Half a pill in cheese, mornings.')}
${box('quirks', 'Good to know', 'Hides during thunder. Steals socks.')}
${field('phone', 'Your number', `<input id="phone" name="phone" type="tel" maxlength="30" autocomplete="off" value="${esc(c.phone)}">`)}
<div class="send pair"><button class="btn" value="save">Just save</button><button class="btn col" value="send">Save and send</button></div></form><div class="under"></div>`,
    };
  },

  pets() {
    const gift = localGet('tailsync.for', '');
    return {
      title: 'Pets', tab: 'home',
      html: `${blockHead('Pets', { back: true })}
<div class="in"><ul class="list" style="border-top:0">${pets().map((p, i) => `<li${i ? '' : ' style="border:0"'}><button class="item" data-a="pick" data-id="${esc(p.id)}"><span style="flex:none;width:14px;height:40px;border-radius:4px;background:${(COLLARS[p.collar] || COLLARS.marigold)[1]}"></span><span style="flex:1"><b>${esc(p.name)}</b><span class="sub">${esc(about(p))}</span></span><span class="act">${p.id === cur ? 'Showing' : 'Switch'}</span></button></li>`).join('')}<li><a class="item" href="#pet/new"><span><b>Add another pet</b></span><span class="act">Add</span></a></li></ul></div>
<section class="in"><h2>Keep your records safe</h2><p>Everything lives in this browser and nowhere else. Save a backup now and then, and before you switch phones.</p><div class="pair"><button class="btn" data-a="backup">Save a backup</button><label class="btn" style="position:relative">Load a backup<input class="vh" type="file" accept=".json,application/json" data-c="restore"></label></div>${isIOS && !installed ? '<p class="soft">Safari can clear a site’s data if you don’t open it for a week. Adding Tailsync to your home screen stops that. It starts empty there, so save a backup first and load it in the new one.</p>' : ''}</section>
<section class="in"><h2>Share Tailsync</h2><p>It’s free, with no account and no ads. Your records don’t go with the link.</p><button class="btn" data-a="share">Send the link</button></section>
<p class="in soft">${gift ? `This one’s for ${esc(gift)}. ` : ''}Symptom checks and food questions are sent to Google’s Gemini to be answered. Nothing else leaves your phone.</p>`,
    };
  },
};

function chatHTML(chat) {
  return (chat || []).map(m => `<div class="msg"><b>${m.role === 'user' ? 'You' : 'Answer'}</b>${esc(m.content)}</div>`).join('');
}
function showShot() {
  const box = $('#shot');
  if (!box) return;
  box.innerHTML = formPhoto ? `<img src="${esc(formPhoto)}" alt="Chosen photo">` : '';
  $('#pickText').textContent = formPhoto ? 'Change the photo' : 'Choose a photo';
  if ($('#guess')) $('#guess').hidden = !formPhoto;
}
function drawShots() {
  if (!$('#shots')) return;
  $('#shots').innerHTML = draft.photos.map((u, i) => `<figure><img src="${esc(u)}" alt="Photo ${i + 1}"><button type="button" class="link" data-a="dropShot" data-i="${i}" aria-label="Remove photo ${i + 1}">Remove</button></figure>`).join('');
  $('#addShot').hidden = draft.photos.length >= 3;
}
function listFoods(q) {
  const p = pet(), cat = p?.species === 'Cat', known = !p || cat || p.species === 'Dog', words = q.trim().toLowerCase();
  const row = f => { const v = cat ? f[3] : f[2]; return `<li class="food"><b>${esc(f[0])}</b><span class="v ${v}">${VERDICT[v]}</span><span class="sub">${esc(cat && f[5] || f[4])}</span></li>`; };
  const score = f => { const n = f[0].toLowerCase(), o = f[1].toLowerCase(), w = words.replace(/(es|s)$/, '') || words; return n.startsWith(words) ? 0 : (' ' + n).includes(' ' + w) ? 1 : (' ' + o).includes(' ' + w) ? 2 : 9; };
  const hits = !known ? [] : words ? FOODS.map(f => [score(f), f]).filter(x => x[0] < 9).sort((a, b) => a[0] - b[0]).map(x => x[1]) : FOODS;
  const a = foodAnswer && foodAnswer.q === words && foodAnswer.pet === p?.id ? foodAnswer : null;
  const asker = words && p && words.length > 1 ? a
    ? `<ul class="list"><li class="food"><b>${esc(a.q[0].toUpperCase() + a.q.slice(1))}</b><span class="v ${a.v}">${VERDICT[a.v]}</span><span class="sub">${esc(a.why)} (AI answer, so double-check anything risky.)</span></li></ul>`
    : `<button class="btn wide" data-a="askFood">${hits.length ? 'Not it? ' : ''}Ask about “${esc(q.trim().slice(0, 40))}”</button>` : '';
  $('#foods').innerHTML = !known && !words ? `<p>The built-in list covers dogs and cats. Type a food and ask about it for ${esc(p.name)}.</p>`
    : `${words ? '' : `<p class="soft">For ${p ? esc(p.name) : 'dogs'}, worst first. Amounts are treats, not meals.</p>`}${hits.length ? `<ul class="list">${hits.map(row).join('')}</ul>` : known && !a ? '<p>That one isn’t on the list.</p>' : ''}<p class="err" id="err" role="alert"></p>${asker}`;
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
    if (!name) { fail('The tag needs a name.'); $('#name').focus(); return; }
    const p = { ...old, id: old?.id || newId(), kind: 'pet', created: old?.created || Date.now(), name, photo: formPhoto, collar: fd.get('collar') || 'marigold', species: fd.get('species'), breed: val(fd, 'breed'), birthday: fd.get('birthday') || '', sex: fd.get('sex'), weight: number(fd.get('weight')), unit: fd.get('unit') || 'lb', notes: val(fd, 'notes') };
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
      app.innerHTML = `<div class="waiting" role="status"><div class="strap"></div><div class="tag wait">${tagHTML(p.name)}</div><p><b>${c.photos.length ? 'Looking at the photo and what you wrote' : 'Reading what you wrote'}</b><br><span class="soft">Usually about 10 seconds.</span></p></div>`;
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
    box.innerHTML = chatHTML(chat) + '<div class="msg soft">Thinking…</div>';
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
    const old = items[f.dataset.id], text = val(fd, 'text'), cat = fd.get('cat');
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
    ['vetName', 'vetPhone', 'vetAddr', 'zip'].forEach(k => { s[k] = val(fd, k); });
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
  tag: () => go('pets'),
  pick(d) { choose(d.id); swap('home'); },
  async normal() {
    const p = pet(), id = dayId(p.id, today());
    await save({ id, kind: 'log', type: 'checkin', pet: p.id, day: today(), at: Date.now(), appetite: 'Normal', energy: 'Normal', potty: 'Normal', weight: '', note: '' });
    stay();
    toast('Logged.', 'Undo', async () => { await remove(id); stay(); });
  },
  async better(d) { const c = items[d.id]; await save({ ...c, resolved: Date.now() }); stay(); toast('Good. Closed that one.', 'Undo', async () => { await save(c); stay(); }); },
  async same(d) { await save({ ...items[d.id], asked: today() }); stay(); toast('Okay. Asking again tomorrow.'); },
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
  async formPhoto(files) { formPhoto = await readPhoto(files[0]); showShot(); },
  async checkPhotos(files) { for (const f of [...files].slice(0, 3 - draft.photos.length)) draft.photos.push(await readPhoto(f)); drawShots(); },
  async restore(files) {
    let rows;
    try { const j = JSON.parse(await files[0].text()); rows = j.app === 'tailsync' && Array.isArray(j.items) && j.items; } catch {}
    rows = rows && rows.filter(x => typeof x?.id === 'string' && ['pet', 'log', 'check', 'rem', 'settings'].includes(x.kind));
    if (!rows?.length) return toast('That isn’t a Tailsync backup.');
    const n = rows.filter(x => x.kind === 'pet').length;
    if (!confirm(`Load this backup? It has ${n} ${n === 1 ? 'pet' : 'pets'}. Records with the same date or entry are replaced by the backup’s copy.`)) return;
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
  else if (f === 'pet' && ['name', 'birthday', 'collar'].includes(t.name)) {
    if (t.name === 'collar') paint(t.value);
    $('#tag').innerHTML = tagHTML(t.form.name.value, age(t.form.birthday.value));
    if (t.name === 'collar') { const g = $('#tag'); g.classList.remove('swing'); void g.offsetWidth; g.classList.add('swing'); }
  } else if (f === 'check' && draft) {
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
