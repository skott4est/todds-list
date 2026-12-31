// Lookups find the real thing behind what was typed, so it can be confirmed
// before it is added. A list opts in with `lookup: '<name>'` in lists.js.
//   ready       false = not set up; the list then adds plain text
//   search(q)   -> [{ ref, text, year, poster }]  best match first
//   details(m)  -> extra fields to store, fetched for the one being shown
import { tmdbKey } from './config.js';

const API = 'https://api.themoviedb.org/3/';
const IMG = 'https://image.tmdb.org/t/p/w342';

async function tmdb(path, params = {}) {
  const url = new URL(API + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const bearer = tmdbKey.length > 40; // long = "API Read Access Token", short = "API Key"
  if (!bearer) url.searchParams.set('api_key', tmdbKey);
  const res = await fetch(url, bearer ? { headers: { Authorization: 'Bearer ' + tmdbKey } } : undefined);
  if (!res.ok) throw new Error('TMDB ' + res.status);
  return res.json();
}

export const lookups = {
  movie: {
    ready: !!tmdbKey,
    async search(q) {
      const { results = [] } = await tmdb('search/movie', { query: q, include_adult: 'false' });
      return results.slice(0, 8).map(m => ({
        ref: m.id,
        text: m.title,
        year: m.release_date ? Number(m.release_date.slice(0, 4)) : null,
        poster: m.poster_path ? IMG + m.poster_path : null,
      }));
    },
    async details(m) {
      const { runtime } = await tmdb('movie/' + m.ref);
      return { runtime: runtime || null }; // minutes
    },
  },
};
