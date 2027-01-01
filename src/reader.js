import { SystemBars } from '@capacitor/core';
import { pdfjs, openPdf } from './pdf.js';
import * as store from './store.js';
import * as files from './files.js';
import * as actions from './actions.js';
import * as annotate from './annotate.js';
import { paint } from './tools.js';
import { t } from './i18n.js';
import { $, icon, setIcon, sheet, ask, toast } from './ui.js';

// pdf_viewer.mjs lit globalThis.pdfjsLib : on ne le charge qu'après pdf.js.
globalThis.pdfjsLib = pdfjs;
const V = await import('pdfjs-dist/legacy/web/pdf_viewer.mjs');

const box = $('viewerContainer');
const bus = new V.EventBus();
const links = new V.PDFLinkService({ eventBus: bus, externalLinkTarget: 2, externalLinkRel: 'noopener noreferrer' });
const finder = new V.PDFFindController({ linkService: links, eventBus: bus });
const viewer = new V.PDFViewer({
  container: box, viewer: $('viewer'), eventBus: bus, linkService: links, findController: finder,
  removePageBorders: true, textLayerMode: 1, annotationMode: pdfjs.AnnotationMode.ENABLE,
  annotationEditorMode: pdfjs.AnnotationEditorType.DISABLE, maxCanvasPixels: 5242880,
});
links.setViewer(viewer);

let cur = null;      // entrée de la bibliothèque
let task = null;     // chargement PDF.js
let pdf = null;
let ready = false;   // la position a été rétablie : on peut l'enregistrer
let touched = false; // l'utilisateur a déjà bougé
let fit = true;      // zoom ajusté à la largeur
let pending = null;
let saveTimer;
let session = 0;
let onExit;

// Plein écran : les menus se superposent à la page, qui ne bouge donc pas quand ils apparaissent.
const bare = () => $('reader').classList.contains('bare');
function menus(on, system = on) {
  if (!on) closeFind();
  $('reader').classList.toggle('bare', !on);
  SystemBars[system ? 'show' : 'hide']().catch(() => {}); // sans effet dans un navigateur
}
function hint() {
  const n = store.getPrefs().hints ?? 0;
  if (n < 3 && bare()) { toast(t('tapHint')); store.setPrefs({ hints: n + 1 }); }
}

function flush() {
  clearTimeout(saveTimer);
  if (cur && pending) store.update(cur.id, pending);
  pending = null;
}
function syncBar() {
  if (!cur) return;
  const p = viewer.currentPageNumber || 1;
  $('slider').value = p;
  $('slider').setAttribute('aria-valuetext', t('pageOf', { p, t: cur.pages }));
  $('pageBtn').textContent = `${p} / ${cur.pages || '…'}`;
  const on = cur.marks.includes(p);
  setIcon($('markBtn'), 'ribbon', t(on ? 'markDel' : 'markAdd'), on);
  $('ticks').innerHTML = cur.pages > 1 ? cur.marks.map((m) => `<i style="left:${((m - 1) / (cur.pages - 1)) * 100}%"></i>`).join('') : '';
}
function labels() {
  setIcon($('back'), 'back', t('back')); setIcon($('findBtn'), 'search', t('find'));
  setIcon($('favBtn'), 'star', t(cur.fav ? 'favDel' : 'favAdd'), cur.fav);
  setIcon($('marksBtn'), 'marks', t('marks')); setIcon($('moreBtn'), 'more', t('opts')); setIcon($('annotBtn'), 'ink', t('annot'));
  setIcon($('findPrev'), 'up', t('prev')); setIcon($('findNext'), 'down', t('next')); setIcon($('findClose'), 'x', t('close'));
  $('findInput').placeholder = t('findPh'); $('findInput').setAttribute('aria-label', t('findPh'));
  $('slider').setAttribute('aria-label', t('slider'));
  $('pageBtn').setAttribute('aria-label', t('go'));
}
function restore() {
  viewer.currentScaleValue = 'page-width';
  fit = true;
  if (cur.page > 1 || cur.top != null) {
    viewer.scrollPageIntoView({ pageNumber: cur.page, destArray: cur.top == null ? null : [null, { name: 'XYZ' }, null, cur.top, null] });
  }
}
bus.on('pagesinit', () => { restore(); ready = true; $('loading').hidden = true; syncBar(); hint(); });
bus.on('pagesloaded', () => { if (cur && !touched && !viewer.hasEqualPageSizes) restore(); });
bus.on('pagechanging', syncBar);
bus.on('updateviewarea', ({ location }) => {
  if (!ready || !cur) return;
  pending = { page: location.pageNumber, top: location.top };
  // La dernière page d'un document compte comme atteinte dès que le bas est visible.
  if (box.scrollHeight - box.scrollTop - box.clientHeight < 4) pending = { page: cur.pages, top: cur.pages === location.pageNumber ? location.top : null };
  clearTimeout(saveTimer); saveTimer = setTimeout(flush, 500);
});

async function makeThumb(doc, id) {
  try {
    const img = await paint(doc, 1, 440, 640);
    if (store.find(id)) await store.setThumb(id, img);
  } catch { /* sans vignette, la liste reste utilisable */ }
}

export async function open(id) {
  if (cur) await close(false);
  const me = ++session;
  cur = store.find(id);
  ready = touched = false;
  $('home').hidden = true; $('reader').hidden = false; $('loading').hidden = false;
  menus(false);
  annotate.load(id);
  $('docName').textContent = cur.name;
  labels(); syncBar();
  try {
    const data = await files.read(id);
    if (me !== session) return;
    task = openPdf(data);
    const mine = task;
    task.onPassword = async (give, reason) => {
      store.update(id, { locked: true });
      const bad = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
      const pw = await ask({ title: t('pwT'), text: t(bad ? 'pwBad' : 'pwP'), type: 'password', label: t('pw'), ok: t('ok') });
      if (me !== session) return;
      if (pw === null) { close(); mine.destroy(); } else give(pw);
    };
    const doc = await task.promise;
    if (me !== session) { mine.destroy(); return; }
    pdf = doc;
    store.update(id, { pages: pdf.numPages, page: Math.min(cur.page, pdf.numPages), openedAt: Date.now() });
    $('slider').max = pdf.numPages;
    viewer.setDocument(pdf); links.setDocument(pdf, null);
    if (!cur.cover) makeThumb(pdf, id);
  } catch (e) {
    if (me !== session) return;
    const fresh = !cur.pages;
    await close();
    if (fresh) { await store.remove(id); files.remove(id).catch(() => {}); onExit(); }
    toast(t(/GONE|not found|fetch/i.test(e?.message) ? 'errGone' : 'errOpen'));
  }
}

export async function close(leave = true) {
  session++;
  flush();
  clearTimeout(tapTimer);
  annotate.stop(); annotate.load(null);
  menus(false, true);
  cur = null; ready = false; pdf = null;
  const old = task; task = null;
  viewer.setDocument(null); links.setDocument(null, null);
  if (leave) { $('reader').hidden = true; $('home').hidden = false; onExit(); }
  await old?.destroy().catch(() => {});
}

// Surlignage : le texte invisible de PDF.js doit recouvrir exactement le texte dessiné. Sur Android,
// la taille de police du système (et certaines polices de marque) l'élargit : on le recale.
const probe = document.createElement('div');
probe.style.cssText = 'position:absolute;visibility:hidden;font-size:100px;line-height:1';
probe.textContent = 'X';
document.body.append(probe);
document.documentElement.style.setProperty('--text-zoom', probe.getBoundingClientRect().height / 100 || 1);
probe.remove();
const ruler = document.createElement('canvas').getContext('2d');
bus.on('textlayerrendered', ({ source }) => {
  const layer = source.div?.querySelector('.textLayer');
  if (!layer || source.viewport.rotation) return;
  const fixes = [];
  for (const el of layer.querySelectorAll('[style*="--scale-x"]')) {
    const st = el.style, sx = st.getPropertyValue('--scale-x');
    if (el.fixed === sx || st.getPropertyValue('--rotate')) continue;
    const px = parseFloat(st.getPropertyValue('--font-height')) * source.viewport.scale;
    const real = el.getBoundingClientRect().width;
    if (!px || !real) continue;
    const font = `100px ${st.fontFamily}`;
    if (ruler.wanted !== font) { ruler.font = font; ruler.wanted = font; }
    const want = (ruler.measureText(el.textContent).width / 100) * px * sx;
    if (want && Math.abs(want / real - 1) > 0.005) fixes.push([el, (sx * want) / real]);
  }
  for (const [el, v] of fixes) { el.style.setProperty('--scale-x', v); el.fixed = el.style.getPropertyValue('--scale-x'); }
});

// Recherche
let state = null;
const query = (type, prev = false) => bus.dispatch('find', {
  source: window, type, query: $('findInput').value, caseSensitive: false, entireWord: false,
  highlightAll: true, findPrevious: prev, matchDiacritics: false,
});
function closeFind() {
  if ($('findBar').hidden) return false;
  $('findBar').hidden = true; $('findInput').value = ''; $('findCount').textContent = '';
  bus.dispatch('findbarclose', { source: window });
  return true;
}
async function count({ matchesCount: m, state: s }) {
  if (s !== undefined) state = s;
  const q = $('findInput').value;
  if (!q.trim()) { $('findCount').textContent = ''; return; }
  if (m?.total) { $('findCount').textContent = t('count', { c: m.current, t: m.total }); return; }
  if (state !== V.FindState.NOT_FOUND) return;
  $('findCount').textContent = t('none');
  const doc = pdf;
  for (let i = 1; i <= Math.min(doc.numPages, 5); i++) if ((await (await doc.getPage(i)).getTextContent()).items.some((x) => x.str?.trim())) return;
  if (doc === pdf && !$('findBar').hidden) toast(t('noText'));
}
bus.on('updatefindmatchescount', count);
bus.on('updatefindcontrolstate', count);

// Zoom : pincement et double appui
const spread = (e) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
let mid = null;
const middle = (e) => [(e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2];
let pinch = 0, lastTap = 0, tapAt = null, downAt = 0, lastTouch = 0, selecting = false, tapTimer;
// Un toucher simple attend de savoir s'il est suivi d'un second (zoom).
const toggle = () => { if (cur && !annotate.active() && $('findBar').hidden) menus(bare()); };
function zoom(f, x, y) {
  const s = viewer.currentScale;
  const base = box.clientWidth / (viewer.getPageView(viewer.currentPageNumber - 1).viewport.width / s);
  f = Math.min(Math.max(f, (base * 0.5) / s), (base * 6) / s);
  if (Math.abs(f - 1) < 0.01) return;
  viewer.updateScale({ scaleFactor: f, drawingDelay: 300, origin: [x, y] });
  fit = false;
}
function touch(e) {
  touched = true;
  if (annotate.active()) { // un doigt annote (annotate.js), deux doigts déplacent et zooment
    if (e.cancelable) e.preventDefault();
    lastTouch = e.timeStamp; lastTap = 0; tapAt = null;
    if (e.touches.length !== 2) { pinch = 0; return; }
    const m = middle(e), d = spread(e);
    if (e.type === 'touchmove' && pinch) {
      box.scrollBy(mid[0] - m[0], mid[1] - m[1]);
      if (Math.abs(d / pinch - 1) >= 0.02) { zoom(d / pinch, ...m); pinch = d; }
    } else pinch = d;
    mid = m;
    return;
  }
  if (e.type === 'touchstart') { downAt = e.timeStamp; selecting = !getSelection().isCollapsed; clearTimeout(tapTimer); pinch = e.touches.length === 2 ? spread(e) : 0; if (e.touches.length === 1) tapAt = [e.touches[0].clientX, e.touches[0].clientY]; else tapAt = null; return; }
  if (e.type === 'touchmove') {
    if (tapAt && Math.hypot(e.touches[0].clientX - tapAt[0], e.touches[0].clientY - tapAt[1]) > 12) tapAt = null;
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const d = spread(e), f = d / pinch;
    if (Math.abs(f - 1) < 0.02) return;
    zoom(f, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
    pinch = d;
    return;
  }
  lastTouch = e.timeStamp;
  if (e.touches.length) return;
  pinch = 0;
  if (!tapAt || e.target.closest?.('a')) { lastTap = 0; return; }
  if (e.timeStamp - lastTap < 300) {
    e.preventDefault(); lastTap = 0;
    if (fit) zoom(2, ...tapAt); else { viewer.currentScaleValue = 'page-width'; fit = true; }
  } else if (e.timeStamp - downAt < 350 && !selecting) { lastTap = e.timeStamp; tapTimer = setTimeout(toggle, 300); } else lastTap = 0;
}

export function init(exit) {
  onExit = exit;
  $('back').onclick = () => close();
  $('favBtn').onclick = () => { store.update(cur.id, { fav: !cur.fav }); labels(); };
  $('markBtn').onclick = () => {
    if (!pdf) return;
    const p = viewer.currentPageNumber;
    toast(store.toggleMark(cur.id, p) ? t('marked', { p }) : t('unmarked'));
    syncBar();
  };
  $('marksBtn').onclick = async () => {
    if (!pdf) return;
    const v = await sheet(`<h3>${t('marks')}</h3>${cur.marks.length
      ? `<div class="menu fill">${cur.marks.map((p) => `<button data-v="${p}">${icon('ribbon')}${t('page', { p })}</button>`).join('')}</div>`
      : `<p>${t('marksEmpty')}</p>`}`);
    if (v && cur) viewer.currentPageNumber = Number(v);
  };
  $('moreBtn').onclick = async () => {
    if (!pdf) return;
    const d = cur;
    const v = await sheet(`<h3></h3><div class="menu">${actions.items()}</div>`, (el) => { el.querySelector('h3').textContent = d.name; });
    actions.run(v, d);
  };
  annotate.init({ viewer, bus, box, onLeave: () => { if (cur) menus(true); } });
  $('annotBtn').onclick = async () => {
    if (!pdf) return;
    const doc = pdf, { info } = await doc.getMetadata();
    if (doc !== pdf) return;
    if (cur.locked || info.EncryptFilterName) { toast(t('errLocked')); return; }
    menus(false); annotate.start();
  };
  $('slider').oninput = () => { touched = true; if (pdf) viewer.currentPageNumber = Number($('slider').value); };
  $('pageBtn').onclick = async () => {
    if (!pdf) return;
    const v = parseInt(await ask({ title: t('go'), value: viewer.currentPageNumber, type: 'number', ok: t('go'), attrs: `min="1" max="${cur.pages}" inputmode="numeric" required` }), 10);
    if (v && cur) { touched = true; viewer.currentPageNumber = Math.min(Math.max(v, 1), cur.pages); }
  };
  $('findBtn').onclick = () => { if (!pdf || closeFind()) return; $('findBar').hidden = false; $('findInput').focus(); };
  $('findClose').onclick = closeFind;
  $('findInput').oninput = () => { touched = true; state = null; query(''); };
  $('findNext').onclick = () => query('again');
  $('findPrev').onclick = () => query('again', true);
  $('findBar').onsubmit = (e) => { e.preventDefault(); query('again'); $('findInput').blur(); };
  for (const k of ['touchstart', 'touchmove', 'touchend']) box.addEventListener(k, touch, { passive: false });
  box.addEventListener('wheel', () => { touched = true; }, { passive: true });
  // Souris et lecteurs d'écran ; le clic qui suit un toucher est déjà traité.
  box.addEventListener('click', (e) => { if (e.timeStamp - lastTouch > 700 && !e.target.closest('a') && getSelection().isCollapsed) toggle(); });
  let width = 0;
  new ResizeObserver(() => { if (ready && fit && width !== box.clientWidth) viewer.currentScaleValue = 'page-width'; width = box.clientWidth; }).observe(box);
  // Le résultat trouvé doit s'arrêter sous les menus, pas derrière.
  new ResizeObserver(() => { box.style.scrollPaddingTop = `${$('bars').offsetHeight + 12}px`; }).observe($('bars'));
  addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
}
export const isOpen = () => Boolean(cur);
export function back() {
  if (!cur) return false;
  if (!annotate.stop() && !closeFind()) close();
  return true;
}
