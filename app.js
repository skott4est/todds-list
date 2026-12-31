import { lists } from './lists.js';
import { lookups } from './lookups.js';
import { synced, open, createSpace, spaceExists } from './store.js';

const $ = id => document.getElementById(id);
const main = $('main'), back = $('back'), sheet = $('sheet'), title = $('title');

const mem = {
  get: k => { try { return localStorage.getItem('todd.' + k); } catch { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem('todd.' + k) : localStorage.setItem('todd.' + k, v); } catch {} },
};

// Tiny DOM builder: h('button', { class: 'btn', onclick }, 'Join')
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.filter(k => k != null));
  return el;
}
function svg(d, extra = '') {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/>${extra}</svg>`;
  return t.content.firstChild;
}
const CHECK = 'M5 12.5l4.5 4.5L19 7.5';
const PIN = 'M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z';

const URL_RE = /https?:\/\/\S+/;
const cleanCode = s => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
const prettyCode = c => c.match(/.{1,4}/g).join('-');
function newCode() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  return [...crypto.getRandomValues(new Uint8Array(12))].map(n => abc[n % abc.length]).join('');
}

// ---- light / dark: follows the phone until the toggle is used ----
const SUN = 'M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4L7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z';
const MOON = 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z';
const systemDark = matchMedia('(prefers-color-scheme: dark)');
function paintTheme() {
  const dark = (document.documentElement.dataset.theme || (systemDark.matches ? 'dark' : 'light')) === 'dark';
  $('theme').replaceChildren(svg(dark ? SUN : MOON));
  document.querySelector('meta[name=theme-color]').content = dark ? '#1f1e1d' : '#ffffff';
  return dark;
}
$('theme').addEventListener('click', () => {
  const next = paintTheme() ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  mem.set('theme', next);
  paintTheme();
});
systemDark.addEventListener('change', paintTheme);
paintTheme();

// ---- state ----
let items = [];
let ul = null;
let store = null;
let current = null; // open list, null on the home screen
let openId = null; // item shown in the sheet
let pending = null; // lookup being confirmed in the sheet

// ---- launch parameters: invite link (?c=) and Android share (?title=&text=&url=) ----
const params = new URLSearchParams(location.search);
const invite = cleanCode(params.get('c') || '');
let shared = null;
{
  const text = [params.get('title'), params.get('text'), params.get('url')].filter(Boolean).join('\n');
  if (text.trim()) shared = parsePlace(text);
  if (location.search) history.replaceState(null, '', location.pathname);
}

// "Name\nhttps://maps.app.goo.gl/..." -> { text: 'Name', url: 'https://...' }
function parsePlace(raw) {
  const url = raw.match(URL_RE)?.[0];
  const text = raw.replace(new RegExp(URL_RE, 'g'), '').split('\n').map(s => s.trim()).find(Boolean);
  return url ? { text: text || url, url } : { text: raw.trim() };
}

// ---- start ----
async function start(code) {
  $('people').hidden = !synced;
  route();
  try {
    store = await open(code, next => { items = next; renderItems(); });
  } catch (e) {
    console.error(e);
    return;
  }
  if (shared) {
    const target = lists.find(l => l.map) || lists[0];
    store.add({ list: target.id, done: false, at: Date.now(), ...shared });
    shared = null;
    location.hash = target.id;
  }
}

async function join(code, onError) {
  try {
    if (!(await spaceExists(code))) throw new Error('Code not found');
  } catch (e) {
    if (onError) return onError(navigator.onLine ? e.message : 'No connection');
    return showJoin(e.message);
  }
  mem.set('code', code);
  start(code);
}

function showJoin(message = '') {
  title.textContent = "Todd's List";
  back.hidden = true;
  $('people').hidden = true;
  const err = h('p', { class: 'err', role: 'alert' }, message);
  const input = h('input', { type: 'text', id: 'code', placeholder: 'Code', 'aria-label': 'Code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' });
  const fail = m => { err.textContent = m; };
  main.replaceChildren(h('div', { class: 'join' },
    h('button', { class: 'btn', onclick: async () => {
      const code = newCode();
      try { await createSpace(code); } catch { return fail('No connection'); }
      mem.set('code', code);
      start(code);
    } }, 'New'),
    h('div', { class: 'or' }),
    h('form', { class: 'join', style: 'padding:0', onsubmit: e => {
      e.preventDefault();
      const code = cleanCode(input.value);
      if (code) join(code, fail);
    } }, input, h('button', { class: 'btn quiet' }, 'Join')),
    err,
  ));
}

// ---- home: one tile per list. The open list lives in the URL hash, so the
// phone's back gesture returns here. ----
let started = false;
function route() {
  started = true;
  current = lists.find(l => l.id === location.hash.slice(1)) || null;
  back.hidden = !current;
  current ? renderList() : renderHome();
}
addEventListener('hashchange', () => { if (started) route(); });
back.addEventListener('click', () => { location.hash = ''; route(); });

function renderHome() {
  ul = null;
  title.textContent = "Todd's List";
  main.replaceChildren(h('div', { class: 'home' }, ...lists.map(l => {
    const left = items.filter(i => i.list === l.id && !i.done).length;
    return h('a', { class: 'tile', href: '#' + l.id },
      h('span', { class: 'chip' }, svg(l.icon)), h('span', { class: 'grow' }, l.name), h('small', {}, left ? String(left) : ''));
  })));
}

// ---- list ----
function renderList() {
  title.textContent = current.name;
  const input = h('input', { type: 'text', id: 'new', placeholder: current.placeholder, 'aria-label': current.placeholder, autocomplete: 'off', enterkeyhint: 'done' });
  ul = h('ul', { class: 'items' });
  main.replaceChildren(
    h('form', { class: 'add', onsubmit: e => {
      e.preventDefault();
      const raw = input.value.trim();
      if (!raw || !store) return;
      if (lookups[current.lookup]?.ready) return confirmAdd(current, raw, input);
      store.add({ list: current.id, done: false, at: Date.now(), ...(current.map ? parsePlace(raw) : { text: raw }) });
      input.value = '';
    } }, input, h('button', { class: 'round', 'aria-label': 'Add' }, svg('M12 5v14M5 12h14'))),
    ul,
  );
  renderItems();
}

function renderItems() {
  if (!current) return renderHome();
  if (!ul) return;
  const mine = items.filter(i => i.list === current.id)
    .sort((a, b) => (a.done - b.done) || (b.at - a.at));
  ul.replaceChildren(...mine.map(i =>
    h('li', { class: 'item' + (i.done ? ' done' : '') },
      h('button', { class: 'check', role: 'checkbox', 'aria-checked': String(!!i.done), 'aria-label': i.text,
        onclick: () => store.update(i.id, { done: !i.done }) }, h('i', {}, svg(CHECK))),
      i.poster ? h('img', { class: 'thumb', src: i.poster, alt: '', loading: 'lazy' }) : null,
      h('button', { class: 'name', onclick: () => showItem(i.id) }, i.text,
        meta(i) ? h('small', {}, meta(i)) : null),
      current.map ? h('span', { class: 'pin' }, svg(PIN, '<circle cx="12" cy="10" r="2.2"/>')) : null,
    )));
  if (openId && !items.some(i => i.id === openId)) closeSheet();
}

// ---- sheets ----
function openSheet(...kids) {
  sheet.replaceChildren(h('div', { class: 'sheet' }, ...kids));
  if (!sheet.open) sheet.showModal();
}
function closeSheet() { openId = pending = null; if (sheet.open) sheet.close(); }
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
sheet.addEventListener('close', () => { openId = pending = null; sheet.replaceChildren(); });

function showItem(id) {
  const item = items.find(i => i.id === id);
  if (!item) return;
  openId = id;
  const list = lists.find(l => l.id === item.list);
  const q = encodeURIComponent(item.text);
  const named = !URL_RE.test(item.text);
  const name = h('input', { type: 'text', id: 'name', value: item.text, 'aria-label': 'Name', autocomplete: 'off',
    onchange: () => {
      const text = name.value.trim();
      if (text && text !== item.text) { store.update(id, { text }); closeSheet(); }
    } });
  openSheet(
    item.poster ? h('img', { class: 'poster', src: item.poster, alt: '' }) : null,
    meta(item) ? h('p', { class: 'meta' }, meta(item)) : null,
    list?.map && named ? h('iframe', { src: `https://www.google.com/maps?q=${q}&output=embed`, title: 'Map', loading: 'lazy', referrerpolicy: 'no-referrer-when-downgrade' }) : null,
    name,
    h('div', { class: 'row' },
      list?.map ? h('a', { class: 'btn grow', target: '_blank', rel: 'noopener',
        href: item.url || `https://www.google.com/maps/search/?api=1&query=${q}` }, 'Google Maps') : h('span', { class: 'grow' }),
      h('button', { class: 'btn danger', onclick: () => { store.remove(id); closeSheet(); } }, 'Delete'),
    ),
  );
}

// "2021 · 2h 35m" from whatever of year / runtime (minutes) an item has
function meta(i) {
  const m = i.runtime;
  const time = m ? [m >= 60 ? Math.floor(m / 60) + 'h' : '', m % 60 ? (m % 60) + 'm' : ''].filter(Boolean).join(' ') : '';
  return [i.year, time].filter(Boolean).join(' · ');
}

// Look up what was typed, show the best match, and add only when confirmed.
// Other matches sit in a strip underneath; tapping one swaps it in.
async function confirmAdd(list, raw, input) {
  const lk = lookups[list.lookup];
  const token = pending = {};
  const live = () => pending === token;
  const add = fields => {
    const item = { list: list.id, done: false, at: Date.now(), ...fields };
    for (const k in item) if (item[k] == null) delete item[k];
    store.add(item);
    input.value = '';
    closeSheet();
  };
  openSheet(h('div', { class: 'poster' }), h('p', { class: 'meta' }, '\u00a0'));
  pending = token; // openSheet may have closed a previous sheet

  let results;
  try { results = await lk.search(raw); }
  catch (e) { console.error(e); if (live()) add({ text: raw }); return; }
  if (!live()) return;
  if (!results.length) {
    return openSheet(h('p', { class: 'pick' }, raw), h('p', { class: 'meta' }, 'No match'),
      h('button', { class: 'btn', onclick: () => add({ text: raw }) }, 'Add anyway'));
  }

  const show = pick => {
    const info = h('p', { class: 'meta' }, meta(pick) || '\u00a0');
    openSheet(
      pick.poster ? h('img', { class: 'poster', src: pick.poster, alt: '' }) : h('div', { class: 'poster' }),
      h('p', { class: 'pick' }, pick.text), info,
      h('button', { class: 'btn', onclick: () => add(pick) }, 'Add'),
      results.length > 1 ? h('div', { class: 'alts' }, ...results.map(r =>
        h('button', { 'aria-label': [r.text, r.year].filter(Boolean).join(' '), 'aria-pressed': String(r === pick), onclick: () => show(r) },
          r.poster ? h('img', { src: r.poster, alt: '', loading: 'lazy' }) : h('span', {}, r.text)))) : null,
    );
    if (!pick.detailed) lk.details(pick).then(d => {
      Object.assign(pick, d, { detailed: true });
      info.textContent = meta(pick) || '\u00a0';
    }).catch(() => {});
  };
  show(results[0]);
}

$('people').addEventListener('click', () => {
  const code = mem.get('code');
  const link = `${location.origin}${location.pathname}?c=${code}`;
  const invite = h('button', { class: 'btn grow', onclick: async () => {
    try {
      if (navigator.share) await navigator.share({ title: "Todd's List", url: link });
      else { await navigator.clipboard.writeText(link); invite.textContent = 'Copied'; }
    } catch {}
  } }, 'Invite');
  openSheet(
    h('p', { class: 'code' }, prettyCode(code)),
    h('div', { class: 'row' }, invite,
      h('button', { class: 'btn danger', onclick: () => { mem.set('code', null); location.reload(); } }, 'Leave')),
  );
});

if (!synced) start('local');
else if (invite) join(invite);
else if (mem.get('code')) start(mem.get('code'));
else showJoin();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
