import { lists } from './lists.js';
import { lookups } from './lookups.js';
import { synced, open, account, enter } from './store.js';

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
function newToken() {
  const abc = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  return [...crypto.getRandomValues(new Uint8Array(20))].map(n => abc[n % abc.length]).join('');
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

// ---- launch parameters: invite link (?i=) and Android share (?title=&text=&url=) ----
const params = new URLSearchParams(location.search);
if (params.get('i')) mem.set('invite', params.get('i').replace(/[^A-Za-z0-9]/g, ''));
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

// ---- accounts: sign in, then get in as a member (by invite, or as the first account) ----
let acct = null, user = null;

const AUTH_ERRORS = {
  'auth/invalid-credential': 'Wrong email or password',
  'auth/wrong-password': 'Wrong email or password',
  'auth/user-not-found': 'Wrong email or password',
  'auth/email-already-in-use': 'That email has an account. Sign in.',
  'auth/weak-password': 'Password needs 6 or more characters',
  'auth/invalid-email': 'Check the email address',
  'auth/missing-password': 'Enter a password',
  'auth/missing-email': 'Enter your email',
  'auth/too-many-requests': 'Too many tries. Wait a minute.',
  'auth/network-request-failed': 'No connection',
  'auth/operation-not-allowed': 'Email sign-in is off in Firebase',
};
const authError = e => AUTH_ERRORS[e?.code] || e?.code || 'Something went wrong';

async function boot() {
  if (!synced) return start();
  try { acct = await account(onUser); }
  catch (e) { console.error(e); gate(h('p', { class: 'err' }, 'No connection'), h('button', { class: 'btn quiet', onclick: () => location.reload() }, 'Retry')); }
}

async function onUser(u) {
  user = u;
  if (!u) return showSignIn();
  const invite = mem.get('invite');
  if (mem.get('member') === u.uid && !invite) return start(); // known member: open at once, even offline
  gate();
  let ok;
  try { ok = await enter(u.uid, invite); }
  catch (e) { console.error(e); return showLocked('No connection'); }
  mem.set('invite', null);
  if (!ok) return showLocked('Invite needed');
  mem.set('member', u.uid);
  start();
}

function gate(...kids) {
  title.textContent = "Todd's List";
  back.hidden = true;
  $('people').hidden = true;
  main.replaceChildren(h('div', { class: 'join' }, ...kids));
}

function showSignIn() {
  mem.set('member', null);
  const invited = !!mem.get('invite');
  const err = h('p', { class: 'err', role: 'alert' });
  const email = h('input', { type: 'email', id: 'email', placeholder: 'Email', 'aria-label': 'Email', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
  const password = h('input', { type: 'password', id: 'password', placeholder: 'Password', 'aria-label': 'Password', autocomplete: invited ? 'new-password' : 'current-password' });
  const run = action => async e => {
    e.preventDefault();
    err.textContent = '';
    try { await action(); } catch (x) { err.textContent = authError(x); }
  };
  const signIn = run(() => acct.signIn(email.value.trim(), password.value));
  const signUp = run(() => acct.signUp(email.value.trim(), password.value));
  const reset = run(async () => { await acct.reset(email.value.trim()); err.textContent = 'Check your email'; });
  // Enter submits the first button: "Create account" when arriving by invite.
  const a = h('button', { class: 'btn', type: 'submit' }, invited ? 'Create account' : 'Sign in');
  const b = h('button', { class: 'btn quiet', type: 'button', onclick: invited ? signIn : signUp }, invited ? 'Sign in' : 'Create account');
  gate(h('form', { class: 'join', style: 'padding:0', onsubmit: invited ? signUp : signIn }, email, password, a, b),
    err, h('button', { class: 'link', type: 'button', onclick: reset }, 'Reset password'));
}

function showLocked(message) {
  gate(h('p', { class: 'meta', style: 'margin:0' }, user.email), h('p', { class: 'err' }, message),
    h('button', { class: 'btn quiet', onclick: () => location.reload() }, 'Retry'),
    h('button', { class: 'link', onclick: signOut }, 'Sign out'));
}

async function signOut() {
  mem.set('member', null);
  try { await acct.signOut(); } catch {}
  location.reload();
}

// ---- start ----
async function start() {
  $('people').hidden = !synced;
  route();
  try {
    store = await open(next => { items = next; renderItems(); }, e => {
      console.error(e); // no longer a member, or rules changed
      mem.set('member', null);
      started = false;
      showLocked('Invite needed');
    });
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
  // Each tap makes a fresh single-use invite link.
  const invite = h('button', { class: 'btn grow', onclick: async () => {
    const token = newToken();
    store.invite(token);
    const link = `${location.origin}${location.pathname}?i=${token}`;
    try {
      if (navigator.share) await navigator.share({ title: "Todd's List", url: link });
      else { await navigator.clipboard.writeText(link); invite.textContent = 'Link copied'; }
    } catch {}
  } }, 'Invite');
  openSheet(
    h('p', { class: 'meta', style: 'margin:6px 0' }, user?.email || ''),
    h('div', { class: 'row' }, invite, h('button', { class: 'btn danger', onclick: signOut }, 'Sign out')),
  );
});

boot();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
