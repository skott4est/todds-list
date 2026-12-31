# Todd's List

Shared lists for two. Plain HTML/CSS/JS, no build step.

## Files

- `lists.js` — the lists. Add an entry to add a list (`map: true` makes its items places).
- `app.js` — UI. `store.js` — storage (Firestore, or this device when `config.js` is empty).
- `lookups.js` — lookups a list can use before adding (movies via TMDB).
- `config.js` — Firebase config and TMDB key. `firestore.rules` — database rules.
- `sw.js`, `manifest.webmanifest`, `icons/` — install and offline.

## Turn on syncing (once)

1. [console.firebase.google.com](https://console.firebase.google.com) → Add project (free Spark plan).
2. Build → Firestore Database → Create database. Then Rules tab → paste `firestore.rules` → Publish.
3. Project settings → Your apps → Web (`</>`) → register → copy the `firebaseConfig` values into `config.js`.

## Turn on movie lookup (once)

1. Make a free account at [themoviedb.org](https://www.themoviedb.org) → Settings → API → request a key (personal use).
2. Paste the API Key into `tmdbKey` in `config.js`.

Movie data and posters come from TMDB. This app uses the TMDB API but is not endorsed or certified by TMDB.

## Host

Any static HTTPS host works (GitHub Pages, Firebase Hosting, Netlify). Upload this folder as is.

## Install

- iPhone: open the site in Safari → Share → Add to Home Screen. Open it and tap **New**.
- Android: open the invite link (people icon → Invite) in Chrome → menu → Install app.

Anyone with the 12-character code can see and edit the lists, so only share it with each other.

## Run locally

`python3 -m http.server` in this folder, then open http://localhost:8000.
