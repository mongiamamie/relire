// Bibliothèque : une entrée par PDF déjà ouvert.
// { id, name, pages, page, top, fav, marks: [n], openedAt }
import { Preferences } from '@capacitor/preferences';

let docs = [];
let prefs = { lang: 'auto' };
const thumbs = new Map();
const get = async (key) => { try { return (await Preferences.get({ key })).value; } catch { return null; } };
const set = async (key, value) => { try { await Preferences.set({ key, value }); } catch { /* stockage refusé */ } };

export async function load() {
  try { docs = JSON.parse(await get('docs')) ?? []; } catch { docs = []; }
  try { prefs = { ...prefs, ...JSON.parse(await get('prefs')) }; } catch { /* valeurs par défaut */ }
  await Promise.all(docs.map(async (d) => { const v = (await get('cover.' + d.id)) ?? (await get('thumb.' + d.id)); if (v) thumbs.set(d.id, v); }));
}
const save = () => set('docs', JSON.stringify(docs));

export const getNotes = async (id) => { try { return JSON.parse(await get('notes.' + id)) ?? []; } catch { return []; } };
export const setNotes = (id, list) => set('notes.' + id, JSON.stringify(list));

export const getPrefs = () => prefs;
export const setPrefs = (p) => { prefs = { ...prefs, ...p }; return set('prefs', JSON.stringify(prefs)); };
export const find = (id) => docs.find((d) => d.id === id);
export const all = () => [...docs].sort((a, b) => b.openedAt - a.openedAt);
export const thumb = (id) => thumbs.get(id);
export const setThumb = (id, v) => { thumbs.set(id, v); Preferences.remove({ key: 'thumb.' + id }).catch(() => {}); return update(id, { cover: 1 }), set('cover.' + id, v); };

export function add({ id, name }) {
  let d = find(id);
  if (!d) {
    d = { id, name: name.replace(/\.pdf$/i, ''), pages: 0, page: 1, top: null, fav: false, marks: [], openedAt: Date.now() };
    docs.push(d);
    save();
  }
  return d;
}
export function update(id, patch) {
  const d = find(id);
  if (d) { Object.assign(d, patch); save(); }
  return d;
}
export function toggleMark(id, page) {
  const d = find(id);
  const on = !d.marks.includes(page);
  d.marks = on ? [...d.marks, page].sort((a, b) => a - b) : d.marks.filter((p) => p !== page);
  save();
  return on;
}
export async function remove(id) {
  docs = docs.filter((d) => d.id !== id);
  thumbs.delete(id);
  await save();
  try { for (const k of ['cover.', 'thumb.', 'notes.']) await Preferences.remove({ key: k + id }); } catch { /* déjà absent */ }
}
