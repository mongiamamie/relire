// Accès aux PDF. Android : module natif PdfImport (copie dans l'espace privé de l'app).
// Navigateur, et iPhone plus tard : sélecteur de fichier + IndexedDB.
import { Capacitor, registerPlugin } from '@capacitor/core';

const native = Capacitor.getPlatform() === 'android';
const PdfImport = native ? registerPlugin('PdfImport') : null;

const mem = new Map();
let dbp;
const db = () => dbp ??= new Promise((ok, ko) => {
  const r = indexedDB.open('relire-files', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('pdf');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => ko(r.error);
});
async function idb(mode, fn) {
  const s = (await db()).transaction('pdf', mode).objectStore('pdf');
  return new Promise((ok, ko) => { const r = fn(s); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
}

export async function importBytes(name, buf) {
  const head = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(1024, buf.byteLength)));
  if (!head.includes('%PDF')) throw new Error('NOT_PDF');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  const id = [...h].map((b) => b.toString(16).padStart(2, '0')).join('');
  try { await idb('readwrite', (s) => s.put(buf, id)); } catch { mem.set(id, buf); }
  return { id, name };
}

const isImage = (f) => f.type.startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|hei[cf]|avif)$/i.test(f.name);

/**
 * Ouvre le sélecteur. Renvoie null si l'utilisateur annule, sinon { items, failed } ; un élément est
 * un PDF déjà importé { id, name } ou une image à convertir { image, name }.
 */
export async function pick(only = 'all') {
  if (native) {
    const r = await PdfImport.pick({ only });
    return r.cancelled ? null : r;
  }
  const input = document.getElementById('fileInput');
  input.value = '';
  input.accept = only === 'image' ? 'image/*' : 'application/pdf,.pdf,image/*';
  const list = await new Promise((ok) => {
    input.onchange = () => ok([...input.files]);
    input.oncancel = () => ok([]);
    input.click();
  });
  if (!list.length) return null;
  const items = []; let failed = 0;
  for (const f of list) {
    try { items.push(isImage(f) ? { image: f, name: f.name } : await importBytes(f.name, await f.arrayBuffer())); } catch { failed++; }
  }
  return { items, failed };
}
/** Contenu d'une image choisie ou reçue. */
export const imageBlob = async ({ image }) => (image instanceof Blob ? image : (await fetch(Capacitor.convertFileSrc(image))).blob());

/** Fichiers reçus d'une autre application (« Ouvrir avec », « Partager »). */
export function onReceived(cb) {
  PdfImport?.addListener('pdfReceived', cb);
}

export async function read(id) {
  if (native) {
    const { path } = await PdfImport.locate({ id });
    const r = await fetch(Capacitor.convertFileSrc(path));
    if (!r.ok) throw new Error('GONE');
    return r.arrayBuffer();
  }
  let b = mem.get(id);
  if (!b) try { b = await idb('readonly', (s) => s.get(id)); } catch { /* stockage refusé */ }
  if (!b) throw new Error('GONE');
  return b.slice(0); // PDF.js prend possession du tampon
}

export async function remove(id) {
  if (native) return PdfImport.remove({ id });
  mem.delete(id);
  try { await idb('readwrite', (s) => s.delete(id)); } catch { /* rien à effacer */ }
}

async function send(bytes) {
  const STEP = 786432; // multiple de 3 : les morceaux base64 se recollent sans perte
  await PdfImport.writeStart();
  for (let i = 0; i < bytes.length; i += STEP) {
    let bin = '';
    const end = Math.min(i + STEP, bytes.length);
    for (let j = i; j < end; j += 32768) bin += String.fromCharCode(...bytes.subarray(j, Math.min(j + 32768, end)));
    await PdfImport.writeChunk({ data: btoa(bin) });
  }
}
/** Ajoute à la bibliothèque un PDF fabriqué par l'application (Uint8Array). */
export async function create(name, bytes) {
  if (!native) return importBytes(name, bytes.slice().buffer);
  await send(bytes);
  return { ...(await PdfImport.writeEnd({})), name };
}
/** Le fichier à transmettre : l'original, ou `bytes` s'il porte des annotations. */
async function outgoing(id, bytes) {
  if (!bytes) return id;
  await send(bytes);
  return (await PdfImport.writeEnd({ outgoing: true })).id;
}
const asFile = async (id, name, bytes) => new File([bytes ?? await read(id)], name, { type: 'application/pdf' });

export const canScan = native;
export async function scan() { const r = await PdfImport.scan(); return r.cancelled ? null : r; }

export async function share(id, name, bytes) {
  if (native) return PdfImport.share({ id: await outgoing(id, bytes), name });
  const file = await asFile(id, name, bytes);
  if (!navigator.canShare?.({ files: [file] })) throw new Error('NO_SHARE');
  try { await navigator.share({ files: [file], title: name }); } catch (e) { if (e.name !== 'AbortError') throw e; }
}

export async function print(id, name, bytes) {
  if (native) return PdfImport.print({ id: await outgoing(id, bytes), name });
  const url = URL.createObjectURL(await asFile(id, name, bytes));
  document.getElementById('printFrame')?.remove();
  const f = Object.assign(document.createElement('iframe'), { id: 'printFrame', src: url });
  f.style.cssText = 'position:fixed;width:1px;height:1px;border:0;opacity:0';
  f.onload = () => { f.contentWindow.print(); URL.revokeObjectURL(url); };
  document.body.append(f);
}

/** Enregistre une copie à l'endroit choisi. Renvoie false si l'utilisateur annule. */
export async function save(id, name, bytes) {
  if (native) return !(await PdfImport.save({ id: await outgoing(id, bytes), name })).cancelled;
  const url = URL.createObjectURL(await asFile(id, name, bytes));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

/** { state: 'self' | 'none' | 'other', name, pkg }, ou null hors Android. */
export const defaultStatus = async () => { try { return native ? await PdfImport.defaultStatus() : null; } catch { return null; } };
export const chooseDefault = ({ state, pkg }) => PdfImport.chooseDefault(state === 'other' ? { pkg } : {});
