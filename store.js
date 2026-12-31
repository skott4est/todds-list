// Storage. Firebase (accounts + Firestore) when config.js has a config, this
// device otherwise. open() gives { add(item), update(id, patch), remove(id) }.
import { firebase as cfg } from './config.js';

export const synced = !!cfg;

const CDN = 'https://www.gstatic.com/firebasejs/10.14.1/';
let ready;
function fb() {
  return ready ??= (async () => {
    const [{ initializeApp }, a, f] = await Promise.all([
      import(CDN + 'firebase-app.js'),
      import(CDN + 'firebase-auth.js'),
      import(CDN + 'firebase-firestore.js'),
    ]);
    const app = initializeApp(cfg);
    const auth = a.getAuth(app);
    const db = f.initializeFirestore(app, {
      localCache: f.persistentLocalCache({ tabManager: f.persistentMultipleTabManager() }),
    });
    const emu = globalThis.TODD_EMULATOR; // local testing only
    if (emu) {
      a.connectAuthEmulator(auth, `http://127.0.0.1:${emu.auth}`, { disableWarnings: true });
      f.connectFirestoreEmulator(db, '127.0.0.1', emu.firestore);
    }
    return { a, f, auth, db, home: f.doc(db, 'spaces', 'home') };
  })();
}

// Calls onUser(user or null) now and whenever sign-in state changes.
export async function account(onUser) {
  const { a, auth } = await fb();
  a.onAuthStateChanged(auth, onUser);
  return {
    signIn: (email, password) => a.signInWithEmailAndPassword(auth, email, password),
    signUp: (email, password) => a.createUserWithEmailAndPassword(auth, email, password),
    reset: email => a.sendPasswordResetEmail(auth, email),
    signOut: () => a.signOut(auth),
  };
}

// Is this account a member? Uses up an invite if one is given; the very first
// account creates the space. Returns true or false; throws when offline.
export async function enter(uid, invite) {
  const { f, db, home } = await fb();
  if (invite) {
    try {
      const batch = f.writeBatch(db);
      batch.update(home, { members: f.arrayUnion(uid), via: invite });
      batch.delete(f.doc(home, 'invites', invite));
      await batch.commit();
      return true;
    } catch {} // used, unknown, or already a member: fall through and check
  }
  const snap = await f.getDocFromServer(home);
  if (snap.exists()) return snap.data().members.includes(uid);
  try { await f.setDoc(home, { members: [uid], at: Date.now() }); return true; }
  catch { return false; }
}

// Calls onItems with the full item array now and after every change.
export async function open(onItems, onError) {
  if (!synced) return openLocal(onItems);
  const { f, home } = await fb();
  const items = f.collection(home, 'items');
  f.onSnapshot(items, snap => onItems(snap.docs.map(d => ({ id: d.id, ...d.data() }))), onError);
  // Writes are not awaited: offline they resolve only once the server is reached.
  return {
    add: item => { f.addDoc(items, item); },
    update: (id, patch) => { f.updateDoc(f.doc(items, id), patch); },
    remove: id => { f.deleteDoc(f.doc(items, id)); },
    invite: token => { f.setDoc(f.doc(home, 'invites', token), { at: Date.now() }); },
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
