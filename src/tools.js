// Outils : scanner, fusionner, découper. Chaque opération crée un nouveau PDF.
import * as store from './store.js';
import * as files from './files.js';
import { openPdf } from './pdf.js';
import { t, getLang } from './i18n.js';
import { $, esc, icon, sheet, ask, toast } from './ui.js';

let show, refresh;
export const init = (o) => { ({ show, refresh } = o); };

async function busy(job) {
  $('busy').hidden = false; $('busyText').textContent = t('busy');
  try {
    await new Promise((ok) => setTimeout(ok, 30)); // laisse l'écran d'attente s'afficher
    return await job();
  } catch (e) {
    const m = e?.message ?? '';
    toast(t(/LOCKED/.test(m) ? 'errLocked' : /GONE/.test(m) ? 'errGone' : /BAD_IMAGE/.test(m) ? 'errImage' : /NO_SCAN/.test(m) ? 'errScan' : 'errMake'));
    return null;
  } finally { $('busy').hidden = true; }
}
export { busy };
const small = (d) => `<span class="mini">${store.thumb(d.id) ? `<img src="${esc(store.thumb(d.id))}" alt="">` : icon('pdf')}</span>`;
const nameFor = (value) => ask({ title: t('nameT'), value, ok: t('create'), attrs: 'maxlength="160" required' }).then((n) => n?.trim());

export async function menu() {
  const v = await sheet(`<h3>${t('tools')}</h3><div class="menu">
    <button data-v="scan">${icon('scan')}<span>${t('scan')}<small>${t('scanP')}</small></span></button>
    <button data-v="images">${icon('image')}<span>${t('images')}<small>${t('imagesP')}</small></span></button>
    <button data-v="merge">${icon('merge')}<span>${t('merge')}<small>${t('mergeP')}</small></span></button>
    <button data-v="split">${icon('cut')}<span>${t('split')}<small>${t('splitP')}</small></span></button></div>`);
  if (v === 'scan') scan();
  if (v === 'merge') merge();
  if (v === 'images') { const r = await files.pick('image').catch(oops); if (r) take(r); }
  if (v === 'split') { const d = await choose(false); if (d) split(d[0]); }
}

async function scan() {
  if (!files.canScan) { toast(t('appOnly')); return; }
  const f = await busy(files.scan);
  if (!f) return;
  const d = new Date();
  show({ id: f.id, name: t('scanName', { d: d.toLocaleDateString(getLang(), { day: 'numeric', month: 'long', year: 'numeric' }), h: d.toLocaleTimeString(getLang(), { hour: '2-digit', minute: '2-digit' }).replace(':', 'h') }) });
}

const oops = (e) => { toast(t(/NOT_PDF|BAD_IMAGE/.test(e?.message) ? 'errOpen' : 'errStore')); return null; };
/** Prépare les images ; celles qui sont illisibles sont comptées et laissées de côté. */
async function ready(list) {
  const { prepare } = await import('./compose.js');
  const good = []; let bad = 0;
  for (const i of list) try { good.push(await prepare(await files.imageBlob(i), i.name)); } catch { bad++; }
  return { good, bad };
}
const free = (list) => list.forEach((i) => URL.revokeObjectURL(i.url));

/** Fichiers choisis ou reçus : les PDF rejoignent la liste, les images forment ensemble un PDF. */
export async function take({ items, failed = 0 }) {
  const pdfs = items.filter((i) => i.id), pics = items.filter((i) => i.image);
  for (const p of pdfs) store.add(p);
  if (!pics.length) {
    if (pdfs.length === 1) await show(pdfs[0]);
    else if (pdfs.length) { await busy(async () => { for (const p of pdfs) await preview(store.find(p.id)); return 1; }); refresh(); toast(t('added', { n: pdfs.length })); }
    if (failed) toast(t(items.length ? 'someBad' : 'errOpen', { n: failed }));
    return;
  }
  refresh();
  const r = await busy(() => ready(pics));
  if (!r) return;
  const bad = r.bad + failed;
  if (!r.good.length) { toast(t('errImage')); return; }
  if (bad) toast(t('someBad', { n: bad }));
  if (items.length === 1) { await build(r.good, r.good[0].name); return; }
  const list = await arrange(r.good);
  if (!list) { free(r.good); return; }
  const name = await nameFor(t('imgName', { d: new Date().toLocaleDateString(getLang(), { day: 'numeric', month: 'long', year: 'numeric' }) }));
  if (name) await build(list, name); else free(list);
}
async function build(list, name) {
  const d = await busy(async () => keep(name, await (await import('./compose.js')).merge(list)));
  free(list);
  if (d) await show(d);
}

/** Ordre et sens des images. Renvoie la liste finale, ou null. */
async function arrange(list) {
  let add = false, go = false;
  await sheet(`<h3>${t('images')}</h3><p>${t('imgHow')}</p><div class="picks pics"></div>
    <div class="foot"><button data-add>${icon('plus')}${t('addImg')}</button><button class="primary" data-go>${t('imgGo')}</button></div>`, (el) => {
    el.classList.add('tall');
    const box = el.querySelector('.picks');
    const paint = () => {
      box.innerHTML = list.map((i, n) => `<div data-n="${n}"><span class="mini"><img src="${i.url}" alt="" style="transform:rotate(${i.turn}deg)"></span><span>${n + 1}. ${esc(i.name)}</span>
        ${[['up', 'up', 'imgUp', !n], ['down', 'down', 'imgDown', n === list.length - 1], ['turn', 'turn', 'turn'], ['drop', 'x', 'drop', list.length === 1]].map(([a, ic, k, off]) => `<button class="ico" data-a="${a}" aria-label="${t(k)}"${off ? ' disabled' : ''}>${icon(ic)}</button>`).join('')}</div>`).join('');
    };
    paint();
    box.onclick = (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (!a) return;
      const n = Number(e.target.closest('[data-n]').dataset.n), m = a === 'up' ? n - 1 : n + 1;
      if (a === 'turn') list[n].turn = (list[n].turn + 90) % 360;
      else if (a === 'drop') free(list.splice(n, 1));
      else [list[n], list[m]] = [list[m], list[n]];
      paint();
    };
    el.querySelector('[data-add]').onclick = () => { add = true; el.close('ok'); };
    el.querySelector('[data-go]').onclick = () => { go = true; el.close('ok'); };
  });
  if (!add) return go ? list : null;
  const r = await files.pick('image').catch(oops);
  if (r) { const more = await busy(() => ready(r.items)); if (more) { list.push(...more.good); if (more.bad + r.failed) toast(t('someBad', { n: more.bad + r.failed })); } }
  return arrange(list);
}

/** Choix de fichiers. En mode multiple, l'ordre des touchers compte et des images peuvent s'ajouter. */
async function choose(many, picked = [], pics = []) {
  const rows = [...pics.map((p, i) => ({ id: `image-${i}`, name: p.name, url: p.url })), ...store.all()];
  let add = false, out = null;
  await sheet(`<h3>${t(many ? 'merge' : 'split')}</h3><p>${t(many ? 'mergeHow' : 'splitHow')}</p>
    <div class="picks">${rows.map((d) => `<button data-id="${d.id}">${d.url ? `<span class="mini"><img src="${d.url}" alt=""></span>` : small(d)}<span>${esc(d.name)}${d.pages ? `<small>${t('pagesN', { n: d.pages })}</small>` : ''}</span><b></b></button>`).join('')}</div>
    <div class="foot"><button data-add>${icon('plus')}${t('addFile')}</button>${many ? '<button class="primary" data-go></button>' : ''}</div>`, (el) => {
    el.classList.add('tall');
    const paint = () => {
      for (const b of el.querySelectorAll('[data-id]')) { const i = picked.indexOf(b.dataset.id); b.setAttribute('aria-pressed', String(i >= 0)); b.querySelector('b').textContent = i >= 0 ? i + 1 : ''; }
      const go = el.querySelector('[data-go]');
      if (go) { go.textContent = t('mergeGo', { n: picked.length || '' }).trim(); go.disabled = picked.length < 2; }
    };
    paint();
    el.querySelector('.picks').onclick = (e) => {
      const k = e.target.closest('[data-id]')?.dataset.id;
      if (!k) return;
      if (!many) { out = [store.find(k)]; el.close('ok'); return; }
      picked = picked.includes(k) ? picked.filter((x) => x !== k) : [...picked, k];
      paint();
    };
    el.querySelector('[data-add]').onclick = () => { add = true; el.close('ok'); };
    if (many) el.querySelector('[data-go]').onclick = () => { out = picked.map((k) => pics[k.match(/^image-(\d+)$/)?.[1]] ?? store.find(k)); el.close('ok'); };
  });
  if (!add) { if (!out) free(pics); return out; }
  const r = await files.pick().catch(oops);
  if (r) {
    const got = await busy(() => ready(many ? r.items.filter((i) => i.image) : []));
    for (const i of r.items) if (i.id) { await preview(store.add(i)); if (!picked.includes(i.id)) picked = [...picked, i.id]; }
    for (const g of got?.good ?? []) { picked = [...picked, `image-${pics.length}`]; pics = [...pics, g]; }
    refresh();
    const bad = r.failed + (got?.bad ?? 0);
    if (bad) toast(t('someBad', { n: bad }));
  }
  return choose(many, picked, pics);
}

/** Nombre de pages et vignette d'un fichier qui n'a pas encore été ouvert. */
async function preview(d) {
  if (d.cover) return;
  const task = openPdf(await files.read(d.id));
  try {
    await new Promise((ok, ko) => { task.onPassword = () => { store.update(d.id, { locked: true }); ko(new Error('LOCKED')); }; task.promise.then(ok, ko); });
    const doc = await task.promise;
    store.update(d.id, { pages: doc.numPages });
    await store.setThumb(d.id, await paint(doc, 1, 440, 640));
  } catch { /* la liste montre alors une icône */ } finally { task.destroy(); }
}
export async function paint(doc, n, w, maxH) {
  const page = await doc.getPage(n), vp = page.getViewport({ scale: w / page.getViewport({ scale: 1 }).width });
  const c = document.createElement('canvas');
  c.width = w; c.height = Math.min(Math.round(vp.height), maxH);
  await page.render({ canvas: c, viewport: vp, background: '#fff' }).promise;
  return c.toDataURL('image/jpeg', 0.75);
}
async function keep(name, bytes) {
  const d = store.add(await files.create(name, bytes));
  await preview(d);
  refresh();
  return d;
}

async function merge() {
  const list = await choose(true);
  if (!list) return;
  const pics = list.filter((x) => x.url);
  const name = await nameFor(t('mergeName', { n: list[0].name }));
  const d = name && await busy(async () => keep(name, await (await import('./compose.js')).merge(list.map((x) => (x.url ? x : x.id)))));
  free(pics);
  if (d) { await show(d); toast(t('merged', { n: list.length })); }
}

/** « 1-3, 5 » devient [1, 2, 3, 5]. Renvoie null si la saisie est incomplète ou hors limites. */
export function pagesOf(text, max) {
  const out = new Set();
  for (const part of text.split(/[,;\s]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) return null;
    const a = Number(m[1]), b = Number(m[2] ?? a);
    if (a < 1 || b < a || b > max) return null;
    for (let i = a; i <= b; i++) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}
export function rangeText(pages) {
  const out = [];
  for (const p of pages) { const l = out.at(-1); if (l && l[1] === p - 1) l[1] = p; else out.push([p, p]); }
  return out.map(([a, b]) => (a === b ? a : `${a}-${b}`)).join(', ');
}

export async function split(d) {
  if (d.locked) { toast(t('errLocked')); return; }
  const task = openPdf(await files.read(d.id).catch(() => { toast(t('errGone')); return null; }) ?? new ArrayBuffer(0));
  let doc;
  try { doc = await task.promise; } catch { task.destroy(); return; }
  const total = doc.numPages;
  if (total < 2) { toast(t('onePage')); task.destroy(); return; }
  store.update(d.id, { pages: total });
  let sel = [], rest = false, go = false, eye;
  await sheet(`<h3>${t('split')}</h3><p>${t('splitPick')}</p><input id="ranges" aria-label="${t('ranges')}" placeholder="${t('ranges')}" inputmode="text" autocomplete="off">
    <div class="pages">${Array.from({ length: total }, (_, i) => `<button data-n="${i + 1}" aria-pressed="false" aria-label="${t('page', { p: i + 1 })}"><span></span>${i + 1}</button>`).join('')}</div>
    <div class="foot"><label><input type="checkbox" id="rest"> ${t('alsoRest')}</label><button class="primary" data-go disabled></button></div>`, (el) => {
    el.classList.add('tall');
    const field = el.querySelector('#ranges'), btn = el.querySelector('[data-go]');
    const sync = (typing) => {
      const set = new Set(sel);
      for (const b of el.querySelectorAll('[data-n]')) b.setAttribute('aria-pressed', String(set.has(Number(b.dataset.n))));
      if (!typing) field.value = rangeText(sel);
      btn.disabled = !sel.length || sel.length === total; btn.textContent = t('splitGo', { n: sel.length || '' }).replace(/\s+/g, ' ');
    };
    sync();
    field.oninput = () => { const p = pagesOf(field.value, total); field.classList.toggle('bad', !p); if (p) { sel = p; sync(true); } };
    el.querySelector('.pages').onclick = (e) => {
      const n = Number(e.target.closest('[data-n]')?.dataset.n);
      if (!n) return;
      sel = sel.includes(n) ? sel.filter((x) => x !== n) : [...sel, n].sort((a, b) => a - b);
      field.classList.remove('bad'); sync();
    };
    btn.onclick = () => { rest = el.querySelector('#rest').checked; go = true; el.close('ok'); };
    let chain = Promise.resolve(); // une vignette à la fois, seulement pour les pages visibles
    eye = new IntersectionObserver((es) => {
      for (const { isIntersecting, target } of es) if (isIntersecting) {
        eye.unobserve(target);
        chain = chain.then(async () => { if (el.open) target.firstChild.style.backgroundImage = `url(${await paint(doc, Number(target.dataset.n), 200, 290)})`; }).catch(() => {});
      }
    }, { root: el, rootMargin: '200px' });
    el.querySelectorAll('[data-n]').forEach((b) => eye.observe(b));
  });
  eye.disconnect(); task.destroy();
  if (!go) return;
  const name = await nameFor(t('splitName', { n: d.name, p: rangeText(sel) }));
  if (!name) return;
  const made = await busy(async () => {
    const { extract } = await import('./compose.js');
    const a = await keep(name, await extract(d.id, sel));
    if (rest) {
      const others = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !sel.includes(n));
      await keep(t('splitName', { n: d.name, p: rangeText(others) }), await extract(d.id, others));
    }
    return a;
  });
  if (made) { await show(made); toast(t(rest ? 'split2' : 'split1')); }
}
