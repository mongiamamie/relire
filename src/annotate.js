// Annotations : surligneur, stylo, texte, gomme. Elles sont gardées à part, en coordonnées PDF ;
// le fichier d'origine n'est jamais modifié.
import * as store from './store.js';
import { HL, INK, colorOf, path, textImage } from './compose.js';
import { t } from './i18n.js';
import { $, icon, setIcon, ask, toast } from './ui.js';

const NS = 'http://www.w3.org/2000/svg';
const TOOLS = ['hl', 'ink', 'txt', 'del'];
const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
let viewer, box, onLeave;
let id = null, list = [], undo = [], on = false, tool = 'hl';
const color = { hl: 0, ink: 0, txt: 0 };
let stroke = null;
const fingers = new Set();

export const active = () => on;
const view = (p) => viewer.getPageView(p - 1);
const flat = (pv) => pv.pdfPage.getViewport({ scale: 1 });

function shape(a, vp) {
  const css = colorOf(a), at = (x, y) => vp.convertToViewportPoint(x, y);
  if (a.k === 'hl') {
    const g = el('g', { fill: css });
    for (const [x1, y1, x2, y2] of a.q) { const [p, q] = at(x1, y1), [r, s] = at(x2, y2); g.append(el('rect', { x: Math.min(p, r), y: Math.min(q, s), width: Math.abs(r - p), height: Math.abs(s - q) })); }
    return g;
  }
  if (a.k === 'ink') {
    const pts = []; for (let i = 0; i < a.pts.length; i += 2) pts.push(...at(a.pts[i], a.pts[i + 1]));
    return el('path', { d: path(pts), fill: 'none', stroke: css, 'stroke-width': a.w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
  }
  const [x, y] = at(a.x, a.y); // coin bas gauche, tel qu'affiché
  return el('image', { href: textImage(a.t, css, a.s, a.mw).url, x, y: y - a.h, width: a.w, height: a.h });
}
function draw(p) {
  const pv = view(p);
  if (!pv?.pdfPage || !pv.div) return;
  pv.div.querySelector('.notes')?.remove();
  const mine = list.filter((a) => a.p === p);
  if (stroke?.p === p && stroke.item) mine.push(stroke.item);
  if (!mine.length) return;
  // Un SVG s'isole toujours du fond : c'est donc le calque entier des surligneurs qui se fond dans la page.
  const vp = flat(pv), box2 = document.createElement('div');
  box2.className = 'notes';
  for (const under of [true, false]) {
    const svg = el('svg', { viewBox: `0 0 ${vp.width} ${vp.height}`, preserveAspectRatio: 'none', class: under ? 'under' : '' });
    for (const a of mine) if ((a.k === 'hl' || Boolean(a.hl)) === under) svg.append(shape(a, vp));
    box2.append(svg);
  }
  pv.div.append(box2);
}
function change(next) {
  const pages = new Set([...list, ...next].map((a) => a.p));
  undo.push(list); if (undo.length > 60) undo.shift();
  list = next;
  store.setNotes(id, list);
  pages.forEach(draw); bar();
}

// --- géométrie
function spot(x, y, p) {
  const pv = p ? view(p) : view(Number(document.elementFromPoint(x, y)?.closest('.page')?.dataset.pageNumber));
  if (!pv?.pdfPage) return null;
  const r = pv.div.getBoundingClientRect();
  const px = Math.min(Math.max(x - r.left, 0), r.width), py = Math.min(Math.max(y - r.top, 0), r.height);
  return { p: pv.id, pv, xy: pv.viewport.convertToPdfPoint(px, py) };
}
function caret(x, y, pv) {
  const r = document.caretRangeFromPoint?.(x, y), n = r?.startContainer;
  if (n?.nodeType !== 3 || !n.parentElement.closest('.textLayer') || !pv.div.contains(n)) return null;
  const b = n.parentElement.getBoundingClientRect();
  return y > b.top - 8 && y < b.bottom + 8 && x > b.left - 24 && x < b.right + 24 ? { n, o: r.startOffset } : null;
}
/** Rectangles PDF du texte situé entre deux positions, étendu aux mots entiers. */
function quads(a, b, pv) {
  const r = document.createRange();
  r.setStart(a.n, a.o); r.setEnd(a.n, a.o);
  if (r.comparePoint(b.n, b.o) < 0) [a, b] = [b, a];
  let { o: s } = a, { o: e } = b;
  while (s > 0 && /\S/.test(a.n.data[s - 1])) s--;
  while (e < b.n.length && /\S/.test(b.n.data[e])) e++;
  r.setStart(a.n, s); r.setEnd(b.n, e);
  const out = [], page = pv.div.getBoundingClientRect();
  const walk = document.createTreeWalker(pv.div.querySelector('.textLayer'), NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (!r.intersectsNode(n) || !n.data.trim()) continue;
    const q = document.createRange();
    q.setStart(n, n === a.n ? s : 0); q.setEnd(n, n === b.n ? e : n.length);
    const c = q.getBoundingClientRect();
    if (c.width < 1) continue;
    out.push([...pv.viewport.convertToPdfPoint(c.left - page.left, c.top - page.top), ...pv.viewport.convertToPdfPoint(c.right - page.left, c.bottom - page.top)].map((v) => Math.round(v * 100) / 100));
  }
  return out;
}
function hit(a, [x, y], pad) {
  if (a.k === 'hl') return a.q.some(([p, q, r, s]) => x > Math.min(p, r) - pad && x < Math.max(p, r) + pad && y > Math.min(q, s) - pad && y < Math.max(q, s) + pad);
  if (a.k === 'ink') {
    for (let i = 0; i < a.pts.length; i += 2) {
      const [x1, y1] = [a.pts[i], a.pts[i + 1]], [x2, y2] = [a.pts[i + 2] ?? x1, a.pts[i + 3] ?? y1];
      const l = (x2 - x1) ** 2 + (y2 - y1) ** 2, k = l ? Math.min(1, Math.max(0, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / l)) : 0;
      if (Math.hypot(x - x1 - k * (x2 - x1), y - y1 - k * (y2 - y1)) < a.w / 2 + pad) return true;
    }
    return false;
  }
  const k = (-a.r * Math.PI) / 180, dx = x - a.x, dy = y - a.y; // repère du texte
  const u = dx * Math.cos(k) - dy * Math.sin(k), v = dx * Math.sin(k) + dy * Math.cos(k);
  return u > -pad && u < a.w + pad && v > -pad && v < a.h + pad;
}
const under = (s, kind, pad) => list.findLast((a) => a.p === s.p && (!kind || a.k === kind) && hit(a, s.xy, pad));

// --- gestes
async function write(s, x, y) {
  const old = under(s, 'txt', 4);
  const text = (await ask({ title: t('noteT'), value: old?.t ?? '', label: t('noteT'), ok: t('save'), area: true }))?.trim();
  if (text === undefined || !on) return;
  const rest = list.filter((a) => a !== old);
  if (!text) { if (old) change(rest); return; }
  const size = 14, vp = flat(s.pv), c = old?.c ?? color.txt;
  let left, top;
  if (old) { [left, top] = vp.convertToViewportPoint(old.x, old.y); top -= old.h; } else [left, top] = vp.convertToViewportPoint(...s.xy);
  left = Math.max(4, Math.min(left, vp.width - 90));
  const mw = vp.width - left - 8, { w, h } = textImage(text, INK[c], size, mw);
  top = Math.max(2, Math.min(top, vp.height - h - 2));
  const [px, py] = vp.convertToPdfPoint(left, top + h);
  change([...rest, { p: s.p, k: 'txt', c, t: text, s: size, mw, w, h, x: px, y: py, r: vp.rotation }]);
}
function down(e) {
  if (!on) return;
  fingers.add(e.pointerId);
  if (fingers.size > 1) { cancel(); return; }
  if (e.pointerType === 'mouse' && e.button) return;
  const s = spot(e.clientX, e.clientY);
  if (!s) return;
  stroke = { p: s.p, pv: s.pv, x: e.clientX, y: e.clientY, s, item: null };
  if (tool === 'hl') stroke.from = caret(e.clientX, e.clientY, s.pv);
  if (tool === 'del') erase(s);
}
function move(e) {
  if (!stroke || !e.isPrimary) return;
  const far = Math.hypot(e.clientX - stroke.x, e.clientY - stroke.y) > 5;
  if (!stroke.item && !far) return;
  stroke.moved = true;
  const s = spot(e.clientX, e.clientY, stroke.p);
  if (tool === 'del') { erase(s); return; }
  if (tool === 'txt') return;
  if (tool === 'hl' && stroke.from) {
    const to = caret(e.clientX, e.clientY, stroke.pv);
    if (!to) return;
    const q = quads(stroke.from, to, stroke.pv);
    if (q.length) stroke.item = { p: stroke.p, k: 'hl', c: color.hl, q };
  } else {
    const hl = tool === 'hl';
    stroke.item ??= { p: stroke.p, k: 'ink', c: color[tool], w: hl ? 14 : 2, ...(hl && { hl: 1 }), pts: [...stroke.s.xy] };
    for (const c of e.getCoalescedEvents?.() ?? [e]) stroke.item.pts.push(...spot(c.clientX, c.clientY, stroke.p).xy.map((v) => Math.round(v * 100) / 100));
  }
  draw(stroke.p);
}
function up(e) {
  fingers.delete(e.pointerId);
  const s = stroke;
  if (!s || !e.isPrimary) return;
  stroke = null;
  if (e.type === 'pointercancel') { draw(s.p); return; }
  if (s.item) change([...list, s.item]);
  else if (tool === 'txt' && !s.moved) write(s.s);
  else if (tool === 'hl' && !s.moved && s.from) { const q = quads(s.from, s.from, s.pv); if (q.length) change([...list, { p: s.p, k: 'hl', c: color.hl, q }]); }
}
function erase(s) { const a = s && under(s, null, 6); if (a) change(list.filter((b) => b !== a)); }
function cancel() { const p = stroke?.p; stroke = null; if (p) draw(p); }

// --- barre d'outils
function bar() {
  for (const k of TOOLS) { setIcon($(`tool-${k}`), k, t(`tool_${k}`)); $(`tool-${k}`).setAttribute('aria-pressed', String(k === tool)); }
  setIcon($('toolUndo'), 'undo', t('undo')); $('toolUndo').disabled = !undo.length;
  $('toolDone').textContent = t('done2');
  $('swatches').innerHTML = tool === 'del' ? `<p>${t('delHint')}</p>` : (tool === 'hl' ? HL : INK).map((c, i) => `<button data-c="${i}" aria-label="${t('color', { n: i + 1 })}" aria-pressed="${i === color[tool]}"><i style="background:${c}"></i></button>`).join('');
}
export function start() {
  on = true; undo = []; stroke = null; fingers.clear();
  $('reader').classList.add('tooling');
  bar();
  const n = store.getPrefs().penHints ?? 0;
  if (n < 2) { toast(t('penHint')); store.setPrefs({ penHints: n + 1 }); }
}
export function stop() {
  if (!on) return false;
  cancel(); on = false;
  $('reader').classList.remove('tooling');
  onLeave();
  return true;
}
export async function load(doc) {
  id = doc; list = []; undo = [];
  const saved = doc ? await store.getNotes(doc) : [];
  if (id !== doc) return;
  list = saved;
  new Set(list.map((a) => a.p)).forEach(draw);
}
export function init(o) {
  ({ viewer, box, onLeave } = o);
  o.bus.on('pagerendered', ({ pageNumber }) => draw(pageNumber));
  box.addEventListener('pointerdown', down); box.addEventListener('pointermove', move);
  for (const k of ['pointerup', 'pointercancel']) addEventListener(k, up);
  for (const k of ['mousedown', 'contextmenu']) box.addEventListener(k, (e) => { if (on) e.preventDefault(); });
  box.addEventListener('click', (e) => { if (on) { e.preventDefault(); e.stopPropagation(); } }, true);
  for (const k of TOOLS) $(`tool-${k}`).onclick = () => { tool = k; bar(); };
  $('swatches').onclick = (e) => { const b = e.target.closest('[data-c]'); if (b) { color[tool] = Number(b.dataset.c); bar(); } };
  $('toolUndo').onclick = () => { if (undo.length) { const prev = undo.pop(); change(prev); undo.pop(); bar(); } };
  $('toolDone').onclick = stop;
}
