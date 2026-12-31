// Storage. Firestore when config.js has a Firebase config, this device otherwise.
// Both give the same handle: { add(item), update(id, patch), remove(id) }.
import { firebase as cfg } from './config.js';

export const synced = !!cfg;

const CDN = 'https://www.gstatic.com/firebasejs/10.14.1/';
let ready;
function fb() {
  return ready ??= (async () => {
    const [{ initializeApp }, f] = await Promise.all([
      import(CDN + 'firebase-app.js'),
      import(CDN + 'firebase-firestore.js'),
    ]);
    const db = f.initializeFirestore(initializeApp(cfg), {
      localCache: f.persistentLocalCache({ tabManager: f.persistentMultipleTabManager() }),
    });
    return { f, db };
  })();
}

export async function createSpace(code) {
  const { f, db } = await fb();
  await f.setDoc(f.doc(db, 'spaces', code), { at: Date.now() });
}

export async function spaceExists(code) {
  const { f, db } = await fb();
  return (await f.getDoc(f.doc(db, 'spaces', code))).exists();
}

// Calls onItems with the full item array now and after every change.
export async function open(code, onItems) {
  if (!synced) return openLocal(onItems);
  const { f, db } = await fb();
  const items = f.collection(db, 'spaces', code, 'items');
  f.onSnapshot(items, snap => onItems(snap.docs.map(d => ({ id: d.id, ...d.data() }))));
  // Writes are not awaited: offline they resolve only once the server is reached.
  return {
    add: item => { f.addDoc(items, item); },
    update: (id, patch) => { f.updateDoc(f.doc(items, id), patch); },
    remove: id => { f.deleteDoc(f.doc(items, id)); },
  };
}

function openLocal(onItems) {
  const KEY = 'todd.items';
  let items = [];
  try { items = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}
  const save = () => {
    try { localStorage.setItem(KEY, JSON.stringify(items)); } catch {}
    onItems(items.slice());
  };
  onItems(items.slice());
  return {
    add: item => { items.push({ id: crypto.randomUUID(), ...item }); save(); },
    update: (id, patch) => { items = items.map(i => i.id === id ? { ...i, ...patch } : i); save(); },
    remove: id => { items = items.filter(i => i.id !== id); save(); },
  };
}
