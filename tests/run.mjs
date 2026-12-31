// Test de bout en bout de dist/ dans Chrome, au format téléphone. CHROME=/chemin/vers/chrome npm test
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { keys } from '../src/i18n.js';

const [fr, en] = keys(); assert.deepEqual(fr, en, 'traductions incomplètes');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm' };
const srv = http.createServer(async (q, r) => {
  const p = new URL(q.url, 'http://x').pathname;
  try { const b = await readFile('dist' + (p === '/' ? '/index.html' : p)); r.setHeader('content-type', mime[extname(p === '/' ? 'index.html' : p)] ?? 'application/octet-stream'); r.end(b); } catch { r.statusCode = p === '/favicon.ico' ? 204 : 404; r.end(); }
}).listen(0);
const base = `http://localhost:${srv.address().port}/`;
await mkdir('tests/out', { recursive: true });
async function make(file, n, text, sizes) {
  const d = await PDFDocument.create(); const f = await d.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= n; i++) { const p = d.addPage(sizes ? sizes(i) : [420, 595]); if (text) p.drawText(`${text} ${i}`, { x: 40, y: 500, size: 22, font: f }); else p.drawRectangle({ x: 40, y: 200, width: 100, height: 100 }); }
  await writeFile(file, await d.save());
}
await make('tests/out/Rapport annuel.pdf', 20, 'Bonjour page');
await make('tests/out/Formats melanges.pdf', 30, 'Plan', (i) => (i % 2 ? [420, 595] : [842, 400]));
await make('tests/out/Scan.pdf', 2, '');
await writeFile('tests/out/Faux.pdf', 'pas un pdf');
await writeFile('tests/out/Casse.pdf', '%PDF-1.7\nrien');

const br = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', args: ['--no-sandbox', '--lang=fr-FR'] });
const pg = await br.newPage();
const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => m.type() === 'error' && errs.push(m.text() + ' ' + m.location().url));
await pg.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'language', { get: () => 'fr-FR' }));
await pg.setViewport({ width: 390, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await pg.goto(base); await pg.waitForSelector('.empty');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const shot = (n) => pg.screenshot({ path: `tests/out/${n}.png` });
const txt = (s) => pg.$eval(s, (e) => e.textContent);
const loaded = () => pg.waitForFunction(() => document.querySelector('#loading').hidden && document.querySelector('.page canvas'));
const isBare = () => pg.$eval('#reader', (e) => e.classList.contains('bare'));
const page = async () => { await loaded(); assert.ok(await isBare(), 'ouverture en plein écran'); };
const menus = async () => { await page(); await wait(350); await pg.touchscreen.tap(200, 400); await wait(650); assert.ok(!(await isBare()), 'menus affichés'); };
const openFile = async (f) => { const [c] = await Promise.all([pg.waitForFileChooser(), pg.tap('#openBtn')]); await c.accept([`tests/out/${f}`]); };
const ok = (m) => console.log('ok  ' + m);
await shot('0-vide');

await openFile('Rapport annuel.pdf'); await menus();
assert.equal(await txt('#pageBtn'), '1 / 20'); ok('ouvrir un PDF en plein écran, menus au toucher');
const y0 = await pg.$eval('.page', (e) => e.getBoundingClientRect().top); await pg.touchscreen.tap(200, 400); await wait(650); assert.ok(await isBare()); await shot('10-plein');
assert.equal(await pg.$eval('.page', (e) => e.getBoundingClientRect().top), y0); assert.equal(await pg.$eval('#back', (e) => getComputedStyle(e).visibility), 'hidden');
await pg.touchscreen.tap(200, 400); await wait(650); assert.ok(!(await isBare())); ok('second toucher : menus masqués, page immobile');
await pg.tap('#pageBtn'); await pg.$eval('#sheet input', (i) => { i.value = 12; }); await pg.tap('#sheet .primary'); await wait(400);
assert.equal(await txt('#pageBtn'), '12 / 20'); ok('aller à la page 12');
await pg.tap('#markBtn'); await pg.tap('#favBtn'); await wait(800); await shot('1-lecture');
await pg.tap('#back'); await pg.waitForSelector('.hit');
assert.match(await txt('.hit small'), /12 sur 20/); assert.ok(await pg.$('.hit img')); ok('liste : page atteinte et vignette');
await pg.reload(); await pg.waitForSelector('.hit'); await pg.tap('.hit'); await menus(); await wait(400);
assert.equal(await txt('#pageBtn'), '12 / 20'); assert.ok(await pg.$('#markBtn.on')); assert.ok(await pg.$('#favBtn.on')); ok('reprise à la page 12 après redémarrage');

await pg.tap('#slider'); await wait(300); // milieu de la barre
await pg.tap('#marksBtn'); await pg.waitForSelector('#sheet [data-v="12"]'); await wait(250); await pg.tap('#sheet [data-v="12"]'); await wait(300);
assert.equal(await txt('#pageBtn'), '12 / 20'); ok('marque-page');
await pg.tap('#findBtn'); await pg.type('#findInput', 'bonjour'); await pg.waitForFunction(() => /sur 20/.test(document.querySelector('#findCount').textContent));
const c1 = await txt('#findCount'); await pg.tap('#findNext'); await wait(500); assert.notEqual(await txt('#findCount'), c1); assert.ok(await pg.evaluate(() => document.querySelector('.highlight.selected').getBoundingClientRect().top >= document.querySelector('#bars').getBoundingClientRect().bottom), 'résultat caché par les menus'); await shot('2-recherche'); ok('recherche : ' + c1);
await pg.tap('#findClose');
// Taille de police du téléphone agrandie : le surlignage doit rester exactement sur le mot.
const spot = async () => { await pg.tap('#findBtn'); await pg.type('#findInput', 'page'); await pg.waitForSelector('.highlight.selected'); await wait(500); const r = await pg.$eval('.highlight.selected', (e) => { const a = e.getBoundingClientRect(), b = e.closest('.page').getBoundingClientRect(); return [a.x - b.x, a.width]; }); await pg.tap('#findClose'); return r; };
const reopen = async () => { await pg.tap('#back'); await pg.waitForSelector('.hit'); await pg.tap('.hit'); await menus(); await wait(500); };
const a0 = await spot();
const css = await pg.addStyleTag({ content: '.textLayer span{font-size:calc(1.17*var(--text-scale-factor)*var(--font-height))!important}' });
await reopen(); const a1 = await spot(); await css.evaluate((e) => e.remove()); await reopen();
assert.ok(Math.abs(a0[0] - a1[0]) < 2 && Math.abs(a0[1] - a1[1]) < 2, `surlignage décalé ${a0} / ${a1}`); ok(`surlignage calé : ${a0.map(Math.round)} / ${a1.map(Math.round)}`);

const w = () => pg.$eval('.page', (e) => e.clientWidth); const w0 = await w();
assert.ok(Math.abs(w0 - 390) < 3);
const cdp = await pg.createCDPSession(); const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
await T('touchStart', [[170, 400], [220, 400]]); for (let i = 1; i <= 8; i++) await T('touchMove', [[170 - i * 8, 400], [220 + i * 8, 400]]); await T('touchEnd', []); await wait(600);
const w1 = await w(); assert.ok(w1 > w0 * 2, `pincement ${w1}`); await shot('3-zoom'); ok(`pincement : ${w0} -> ${w1}px`);
await pg.touchscreen.tap(200, 400); await pg.touchscreen.tap(200, 400); await wait(500); assert.ok(Math.abs(await w() - 390) < 3);
await pg.touchscreen.tap(200, 400); await pg.touchscreen.tap(200, 400); await wait(500); assert.ok(await w() > 700); ok('double appui');
const left = await txt('#pageBtn'); await pg.tap('#back');

await openFile('Formats melanges.pdf'); await menus(); await pg.tap('#pageBtn'); await pg.$eval('#sheet input', (i) => { i.value = 21; }); await pg.tap('#sheet .primary'); await wait(900); await pg.tap('#back');
await pg.waitForSelector('.hit'); await pg.tap('.hit'); await menus(); await wait(900); assert.equal(await txt('#pageBtn'), '21 / 30'); ok('reprise avec pages de tailles différentes');
await pg.setViewport({ width: 800, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await wait(700); assert.equal(await txt('#pageBtn'), '21 / 30'); await shot('4-paysage');
await pg.setViewport({ width: 390, height: 800, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await wait(500); ok('rotation'); await pg.tap('#back');

await openFile('Scan.pdf'); await menus(); await pg.tap('#findBtn'); await pg.type('#findInput', 'mot'); await pg.waitForFunction(() => /scan/.test(document.querySelector('#toast').textContent)); ok('scan sans texte signalé');
await pg.tap('#pageBtn'); await pg.$eval('#sheet input', (i) => { i.value = 2; }); await pg.tap('#sheet .primary'); await wait(800); await pg.tap('#back');
assert.match(await txt('.hit small'), /jusqu/); ok('dernière page = lu jusqu’au bout');
for (const f of ['Faux.pdf', 'Casse.pdf']) { await pg.$eval('#toast', (e) => { e.textContent = ''; }); await openFile(f); await pg.waitForFunction(() => /endommagé/.test(document.querySelector('#toast').textContent)); assert.equal((await pg.$$('[data-id]')).length, 3); } ok('fichiers invalides refusés');
await openFile('Rapport annuel.pdf'); await menus(); await wait(300); assert.equal(await txt('#pageBtn'), left); await pg.tap('#back'); assert.equal((await pg.$$('[data-id]')).length, 3); ok('pas de doublon');
await pg.tap('#tabFav'); assert.equal((await pg.$$('[data-id]')).length, 1); await shot('5-favoris'); await pg.tap('#tabRecent'); ok('favoris'); await wait(3300); await shot('6-liste');
await pg.tap('.hit'); await menus(); await pg.evaluate(() => { window.got = {}; navigator.canShare = () => true; navigator.share = async ({ files: [f] }) => { got.share = [f.name, f.type, f.size]; }; HTMLAnchorElement.prototype.click = function () { got.save = this.download; }; });
await pg.tap('#moreBtn'); await wait(250); await shot('9-actions'); await pg.tap('#sheet [data-v=share]'); await pg.waitForFunction(() => got.share);
const g = await pg.evaluate(() => got.share); assert.equal(g[0], 'Rapport annuel.pdf'); assert.equal(g[1], 'application/pdf'); assert.ok(g[2] > 1000); ok('partager');
await pg.tap('#moreBtn'); await wait(250); await pg.tap('#sheet [data-v=save]'); await pg.waitForFunction(() => got.save === 'Rapport annuel.pdf' && /enregistr/.test(document.querySelector('#toast').textContent)); ok('enregistrer une copie');
await pg.tap('#moreBtn'); await wait(250); await pg.tap('#sheet [data-v=print]'); await pg.waitForSelector('#printFrame'); ok('imprimer : document transmis'); await pg.tap('#back');
await pg.tap('li:nth-child(2) [data-act=more]'); await wait(250); await shot('7-menu'); await pg.tap('#sheet [data-v=remove]'); await wait(300); await pg.tap('#sheet [data-v=y]'); await wait(400); assert.equal((await pg.$$('[data-id]')).length, 2); ok('retirer de la liste');
await pg.tap('#settingsBtn'); await wait(250); await shot('8-reglages'); await pg.tap('#sheet [data-v=en]'); await wait(300); assert.equal(await txt('#tabRecent'), 'Recent'); ok('anglais');

// Application par défaut, avec un faux module Android
for (const [state, re] of [['none', /Toujours/], ['other', /Autre Lecteur/]]) {
  const p2 = await br.newPage(); await p2.setViewport({ width: 390, height: 800, isMobile: true, hasTouch: true });
  p2.on('pageerror', (e) => errs.push(e.message));
  await p2.evaluateOnNewDocument((st) => {
    Object.defineProperty(navigator, 'language', { get: () => 'fr-FR' }); localStorage.clear();
    const on = {}; window.calls = []; window.fire = (n, d) => on[n]?.(d); let now = st; window.setNow = (v) => { now = v; };
    const mem = {};
    const impl = {
      PdfImport: { defaultStatus: () => ({ state: now, name: 'Autre Lecteur', pkg: 'x.y' }), chooseDefault: (o) => { calls.push(o); } },
      App: {}, Preferences: { get: ({ key }) => ({ value: mem[key] ?? null }), set: ({ key, value }) => { mem[key] = value; }, remove: () => {} } };
    window.CapacitorCustomPlatform = { name: 'android' };
    window.Capacitor = {
      PluginHeaders: Object.entries(impl).map(([name, m]) => ({ name, methods: [...Object.keys(m).map((n) => ({ name: n, rtype: 'promise' })), { name: 'addListener' }, { name: 'removeListener' }] })),
      nativePromise: async (p, m, o) => impl[p][m](o),
      nativeCallback: (p, m, o, cb) => { on[o.eventName] = cb; return '1'; },
    };
  }, state);
  await p2.goto(base); await p2.waitForSelector('#sheet[open]', { timeout: 5000 }); await wait(250);
  assert.match(await p2.$eval('#sheet', (e) => e.textContent), re); await p2.screenshot({ path: `tests/out/d-${state}.png` });
  await p2.tap('#sheet [data-v=go]'); await wait(200);
  assert.deepEqual(await p2.evaluate(() => calls), [state === 'other' ? { pkg: 'x.y' } : {}]);
  if (state === 'other') { await p2.evaluate(() => { setNow('none'); fire('resume'); }); await p2.waitForFunction(() => /Toujours/.test(document.querySelector('#sheet[open]')?.textContent)); }
  await p2.evaluate(() => { setNow('self'); fire('pdfReceived', { sample: true }); }); await p2.waitForFunction(() => /s’ouvriront/.test(document.querySelector('#toast').textContent));
  await p2.close();
}
ok('application par défaut');
assert.deepEqual(errs, []); ok('aucune erreur JavaScript');
await br.close(); srv.close();
