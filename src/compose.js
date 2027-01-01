// Création de PDF : annotations incrustées, fusion, extraction de pages. Tout se fait sur le téléphone.
import * as store from './store.js';
import * as files from './files.js';

export const HL = ['#ffe14d', '#a6e88a', '#9ccbff', '#ffb0cd'];
export const INK = ['#1558c0', '#d3212c', '#1b1b1d', '#1c8a3c'];
export const colorOf = (a) => (a.k === 'hl' || a.hl ? HL : INK)[a.c];
const n2 = (v) => Math.round(v * 100) / 100;

/** Trait adouci passant par les points [x, y, x, y…]. */
export function path(p) {
  let d = `M${n2(p[0])} ${n2(p[1])}`;
  if (p.length < 6) return `${d}L${n2(p[2] ?? p[0] + 0.01)} ${n2(p[3] ?? p[1])}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${n2(p[i])} ${n2(p[i + 1])} ${n2((p[i] + p[i + 2]) / 2)} ${n2((p[i + 1] + p[i + 3]) / 2)}`;
  return `${d}L${n2(p[p.length - 2])} ${n2(p[p.length - 1])}`;
}

/** Texte dessiné en image : toutes les écritures sont ainsi possibles, y compris de droite à gauche. */
export function textImage(text, color, size, maxW) {
  const K = 4, c = document.createElement('canvas'), g = c.getContext('2d');
  const font = `500 ${size * K}px "Atkinson Hyperlegible Next Variable", system-ui, sans-serif`;
  g.font = font;
  const lines = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > maxW * K) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  const w = Math.min(Math.max(...lines.map((l) => g.measureText(l).width)) + 2 * K, maxW * K);
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.ceil(lines.length * size * 1.3 * K);
  const rtl = /^[^A-Za-zÀ-ɏ]*[\u0590-\u08ff]/.test(text);
  g.font = font; g.fillStyle = color; g.textBaseline = 'middle'; g.direction = rtl ? 'rtl' : 'ltr'; g.textAlign = rtl ? 'right' : 'left';
  lines.forEach((l, i) => g.fillText(l, rtl ? c.width - K : K, (i + 0.5) * size * 1.3 * K, c.width - 2 * K));
  return { url: c.toDataURL('image/png'), w: c.width / K, h: c.height / K };
}

const lib = () => import('pdf-lib');
async function parse(bytes) {
  const { PDFDocument } = await lib();
  try { return await PDFDocument.load(bytes, { updateMetadata: false }); } catch (e) {
    throw new Error(/encrypt/i.test(e?.message) ? 'LOCKED' : 'BAD_PDF');
  }
}

async function burn(bytes, list) {
  const { rgb, degrees, BlendMode, LineCapStyle } = await lib();
  const hex = (h) => rgb(...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255));
  const pdf = await parse(bytes);
  for (const a of list) {
    const page = pdf.getPage(a.p - 1), css = colorOf(a), color = hex(css);
    if (a.k === 'hl') {
      for (const [x1, y1, x2, y2] of a.q) page.drawRectangle({ x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1), color, blendMode: BlendMode.Multiply });
    } else if (a.k === 'ink') {
      page.drawSvgPath(path(a.pts.map((v, i) => (i % 2 ? -v : v))), { x: 0, y: 0, borderColor: color, borderWidth: a.w, borderLineCap: LineCapStyle.Round, ...(a.hl && { blendMode: BlendMode.Multiply }) });
    } else {
      const img = await pdf.embedPng(textImage(a.t, css, a.s, a.mw).url);
      page.drawImage(img, { x: a.x, y: a.y, width: a.w, height: a.h, rotate: degrees(a.r) });
    }
  }
  return pdf.save();
}

/** Le PDF avec ses annotations, ou null s'il n'en a pas (le fichier d'origine suffit alors). */
export async function annotated(id) {
  const list = await store.getNotes(id);
  return list.length ? burn(await files.read(id), list) : null;
}
const full = async (id) => (await annotated(id)) ?? files.read(id);

const LONG = 2200; // côté long maximal : environ 190 points par pouce sur une page A4
async function toJpeg(source, w, h, turn = 0) {
  const c = document.createElement('canvas'), side = turn % 180 !== 0, g = c.getContext('2d');
  c.width = side ? h : w; c.height = side ? w : h;
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); // les zones transparentes deviennent blanches
  g.translate(c.width / 2, c.height / 2); g.rotate((turn * Math.PI) / 180);
  g.drawImage(source, -w / 2, -h / 2, w, h);
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
  if (!blob) throw new Error('BAD_IMAGE');
  return { blob, w: c.width, h: c.height };
}
/** Redresse (orientation de l'appareil photo), réduit et convertit une image en JPEG. */
export async function prepare(blob, name) {
  let bmp;
  try { bmp = await createImageBitmap(blob); } catch { throw new Error('BAD_IMAGE'); }
  const k = Math.min(1, LONG / Math.max(bmp.width, bmp.height));
  const img = await toJpeg(bmp, Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k)));
  bmp.close();
  return { ...img, name: name.replace(/\.[a-z0-9]{2,5}$/i, ''), turn: 0, url: URL.createObjectURL(img.blob) };
}
async function addImage(out, img) {
  let { blob, w, h } = img;
  if (img.turn) { const bmp = await createImageBitmap(blob); ({ blob, w, h } = await toJpeg(bmp, w, h, img.turn)); bmp.close(); }
  const A4 = [595.28, 841.89], [pw, ph] = w > h ? [A4[1], A4[0]] : A4, edge = 20;
  const k = Math.min((pw - 2 * edge) / w, (ph - 2 * edge) / h);
  out.addPage([pw, ph]).drawImage(await out.embedJpg(await blob.arrayBuffer()), { x: (pw - w * k) / 2, y: (ph - h * k) / 2, width: w * k, height: h * k });
}

/** sources : identifiants de PDF et images préparées, dans l'ordre. */
export async function merge(sources) {
  const { PDFDocument } = await lib();
  // Sans date : la même image rouverte donne le même fichier, donc pas de doublon dans la liste.
  const out = await PDFDocument.create({ updateMetadata: false });
  for (const source of sources) {
    if (typeof source !== 'string') { await addImage(out, source); continue; }
    const src = await parse(await full(source));
    for (const p of await out.copyPages(src, src.getPageIndices())) out.addPage(p);
  }
  return out.save();
}
/** pages : numéros à partir de 1. */
export async function extract(id, pages) {
  const { PDFDocument } = await lib();
  const src = await parse(await full(id)), out = await PDFDocument.create();
  for (const p of await out.copyPages(src, pages.map((n) => n - 1))) out.addPage(p);
  return out.save();
}
