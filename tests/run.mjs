// Test de bout en bout de dist/ dans Chrome, au format téléphone. CHROME=/chemin/vers/chrome npm test
import http from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { PDFDocument, StandardFonts, degrees } from 'pdf-lib';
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

// --- Annotations
{ const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica);
  for (const r of [0, 90]) { const p = d.addPage([500, 680]); p.setCropBox(40, 40, 420, 600); p.setRotation(degrees(r)); for (let i = 0; i < 6; i++) p.drawText(`Ligne ${i + 1} du document de test`, { x: 90, y: 560 - i * 60, size: 20, font: f }); }
  await writeFile('tests/out/Annoter.pdf', await d.save());
  const e = await PDFDocument.create(); for (let i = 1; i <= 3; i++) e.addPage([300, 400]).drawText(`Autre ${i}`, { x: 40, y: 300, size: 30 }); await writeFile('tests/out/Autre.pdf', await e.save()); }
const drag = async (pts) => { await T('touchStart', [pts[0]]); for (const q of pts.slice(1)) { await T('touchMove', [q]); await wait(16); } await T('touchEnd', []); await wait(250); };
const line = (a, b, n = 12) => Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
const spans = () => pg.$$eval('.page[data-page-number="1"] .textLayer span', (es) => es.filter((e) => e.textContent.trim() && !e.children.length).map((e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; }));
const notes = () => pg.$$eval('.notes svg > *', (es) => es.map((e) => e.tagName));
await openFile('Annoter.pdf'); await menus(); await pg.tap('#annotBtn'); await wait(500);
const sp = await spans(), cy = (i) => (sp[i][1] + sp[i][3]) / 2;
const sTop = await pg.$eval('#viewerContainer', (e) => e.scrollTop);
await drag(line([sp[0][0] + 20, cy(0)], [sp[1][0] + 110, cy(1)]));
assert.deepEqual(await notes(), ['g']); assert.equal((await pg.$$('.notes rect')).length, 2);
const hr = await pg.$eval('.notes rect', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.right]; });
assert.ok(Math.abs(hr[0] - sp[0][0]) < 2 && Math.abs(hr[1] - sp[0][2]) < 2, `surlignage ${hr} / ${sp[0]}`); ok('surligneur : deux lignes, mots entiers');
await pg.tap('#tool-ink'); await pg.tap('#swatches [data-c="1"]'); await drag(line([60, cy(2)], [330, cy(2) + 20]));
await pg.tap('#tool-hl'); await drag(line([60, cy(3) + 28], [300, cy(3) + 28])); // hors du texte : trait libre
assert.deepEqual(await notes(), ['g', 'path', 'path']);
await pg.tap('#tool-txt'); await pg.touchscreen.tap(80, cy(4) + 22); await pg.waitForSelector('#sheet textarea'); await pg.type('#sheet textarea', 'À vérifier avant lundi'); await wait(250); await pg.tap('#sheet .primary'); await wait(400);
assert.equal((await notes()).length, 4); assert.equal(await pg.$eval('#viewerContainer', (e) => e.scrollTop), sTop, 'la page ne défile pas à un doigt'); await shot('11-annoter'); ok('stylo, trait libre et texte');
await pg.tap('#tool-ink'); await drag(line([60, 300], [200, 300])); assert.equal((await notes()).length, 5); await pg.tap('#toolUndo'); await wait(150); assert.equal((await notes()).length, 4);
await pg.tap('#tool-del'); await pg.touchscreen.tap(195, cy(2) + 10); await wait(200); assert.equal((await notes()).length, 3); await pg.tap('#toolUndo'); await wait(150); assert.equal((await notes()).length, 4); ok('annuler et gomme');
await T('touchStart', [[150, 500], [250, 500]]); for (let i = 1; i <= 10; i++) { await T('touchMove', [[150, 500 - i * 20], [250, 500 - i * 20]]); await wait(16); } await T('touchEnd', []); await wait(400);
assert.ok(await pg.$eval('#viewerContainer', (e) => e.scrollTop) > sTop + 120); assert.equal(await pg.$$eval('.page[data-page-number="1"] .notes svg > *', (e) => e.length), 4); ok('deux doigts : défilement');
// page pivotée
await pg.evaluate(() => { const b = document.querySelector('#viewerContainer'); b.scrollTop = b.scrollHeight; }); await wait(700);
const r2 = await pg.$eval('.page[data-page-number="2"]', (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top]; });
await pg.tap('#tool-ink'); await pg.tap('#swatches [data-c="2"]'); await drag(line([r2[0] + 40, r2[1] + 200], [r2[0] + 300, r2[1] + 230]));
await pg.tap('#tool-txt'); await pg.touchscreen.tap(r2[0] + 60, r2[1] + 90); await pg.waitForSelector('#sheet textarea'); await pg.type('#sheet textarea', 'Texte droit'); await wait(250); await pg.tap('#sheet .primary'); await wait(400);
await shot('12-pivot'); await pg.tap('#toolDone'); await wait(300); assert.ok(!(await isBare())); await pg.$eval('#viewerContainer', (b) => { b.scrollTop = 0; }); await wait(900); await pg.tap('#back');
await pg.tap('.hit'); await menus(); assert.equal(await pg.$$eval('.notes svg > *', (e) => e.length), 6); ok('annotations conservées');
// export, puis comparaison image avec l'affichage d'origine
await pg.evaluate(() => { navigator.canShare = () => true; navigator.share = async ({ files: [f] }) => { window.sent = [...new Uint8Array(await f.arrayBuffer())]; }; });
const view2 = async () => { await pg.$eval('#viewerContainer', (b) => { b.scrollTop = 0; b.scrollLeft = 0; }); await wait(600); await pg.touchscreen.tap(200, 400); await wait(4000); return pg.screenshot(); };
await pg.tap('#moreBtn'); await wait(250); await pg.tap('#sheet [data-v=share]'); await pg.waitForFunction(() => window.sent);
await writeFile('tests/out/Annotations incrustees.pdf', Buffer.from(await pg.evaluate(() => window.sent)));
const before = await view2(); await pg.touchscreen.tap(200, 400); await wait(650); await pg.tap('#back');
await openFile('Annotations incrustees.pdf'); await menus(); assert.equal((await pg.$$('.notes')).length, 0); const after = await view2(); await writeFile('tests/out/13-avant.png', before); await writeFile('tests/out/14-export.png', after);
const { default: sharp } = await import('sharp'); const raw = async (b) => sharp(b).blur(1.5).removeAlpha().raw().toBuffer(); const [A, B] = [await raw(before), await raw(after)]; let diff = 0; for (let i = 0; i < A.length; i++) if (Math.abs(A[i] - B[i]) > 60) diff++;
assert.ok(diff / A.length < 0.002, `export différent : ${diff / A.length}`); ok(`PDF exporté identique à l'écran (écart ${(100 * diff / A.length).toFixed(3)} %)`);
await pg.touchscreen.tap(200, 400); await wait(650); await pg.tap('#back');

// --- Fusion et découpe
await pg.tap('#toolsBtn'); await wait(300); await shot('15-outils'); await pg.tap('#sheet [data-v=merge]'); await wait(300);
const [fc] = await Promise.all([pg.waitForFileChooser(), pg.tap('#sheet [data-add]')]); await fc.accept(['tests/out/Autre.pdf']); await pg.waitForFunction(() => document.querySelectorAll('.picks [aria-pressed=true]').length === 1); await wait(300);
for (const b of await pg.$$('.picks [data-id]')) if (await b.evaluate((e) => /Annoter/.test(e.textContent))) await b.tap();
await shot('16-fusion'); await pg.tap('#sheet [data-go]'); await pg.waitForSelector('#sheet form'); await wait(250); await pg.tap('#sheet .primary'); await wait(600); await loaded(); await wait(700);
assert.equal(await txt('#pageBtn'), '1 / 5'); assert.match(await txt('#docName'), /^Autre \(fusion\)$/); await pg.touchscreen.tap(200, 400); await wait(650); ok('fusion : 3 + 2 pages');
await pg.tap('#moreBtn'); await wait(250); await pg.tap('#sheet [data-v=split]'); await pg.waitForSelector('#sheet .pages'); await wait(900);
await pg.type('#ranges', '1-2, 9'); assert.ok(await pg.$('#ranges.bad')); await pg.$eval('#ranges', (e) => { e.value = ''; }); await pg.type('#ranges', '1-2'); await pg.tap('.pages [data-n="5"]'); assert.equal(await pg.$eval('#ranges', (e) => e.value), '1-2, 5');
await pg.tap('#rest'); await shot('17-decoupe'); await pg.tap('#sheet [data-go]'); await pg.waitForSelector('#sheet form'); await wait(250); await pg.tap('#sheet .primary'); await wait(1200); await loaded(); await wait(700);
assert.equal(await txt('#pageBtn'), '1 / 3'); await pg.touchscreen.tap(200, 400); await wait(650); await pg.tap('#back'); await wait(200);
assert.match(await pg.$eval('#list', (e) => e.textContent), /Autre \(fusion\) \(p\. 3-4\)/); await wait(3200); await shot('18-liste'); ok('découpe : pages choisies et reste');

// --- Images
const S = (await import('sharp')).default;
const two = (w, h, a, b, top) => S({ create: { width: w, height: h, channels: 4, background: a } }).composite([{ input: { create: { width: top ? w : w / 2, height: top ? h / 2 : h, channels: 4, background: b } }, gravity: 'northwest' }]);
await two(4000, 3000, '#0000ff', '#ff0000', false).jpeg().withMetadata({ orientation: 6 }).toFile('tests/out/Photo debout.jpg'); // affichée 3000 x 4000, rouge en haut
await two(1200, 600, '#00a000', '#ff00ff', false).jpeg().toFile('tests/out/Large.jpg');
await two(500, 500, { r: 0, g: 0, b: 0, alpha: 0 }, '#ff8800', true).png().toFile('tests/out/Logo.png');
await writeFile('tests/out/Abimee.jpg', 'pas une image');
const many = async (sel, names) => { const [c] = await Promise.all([pg.waitForFileChooser(), pg.tap(sel)]); await c.accept(names.map((n) => `tests/out/${n}`)); };
const colors = (pts) => pg.evaluate((ps) => { const c = document.querySelector('.page canvas'), g = c.getContext('2d'); return ps.map(([x, y]) => [...g.getImageData(c.width * x, c.height * y, 1, 1).data.slice(0, 3)]); }, pts);
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 25);
const quit = async () => { await pg.touchscreen.tap(200, 700); await wait(650); await pg.tap('#back'); await wait(200); };
const before0 = await pg.$$eval('[data-id]', (e) => e.length);
await openFile('Photo debout.jpg'); await loaded(); await wait(700);
let c3 = await colors([[0.5, 0.25], [0.5, 0.75], [0.005, 0.005]]); assert.ok(near(c3[0], [255, 0, 0]) && near(c3[1], [0, 0, 255]) && near(c3[2], [255, 255, 255]), JSON.stringify(c3));
const ratio = await pg.$eval('.page', (e) => e.clientHeight / e.clientWidth); assert.ok(Math.abs(ratio - 1.414) < 0.01); assert.equal(await txt('#docName'), 'Photo debout'); ok('image ouverte : redressée, page A4'); await quit();
await openFile('Photo debout.jpg'); await loaded(); await wait(700); await quit(); assert.equal(await pg.$$eval('[data-id]', (e) => e.length), before0 + 1); ok('même image : pas de doublon');
await pg.tap('#toolsBtn'); await wait(300); await many('#sheet [data-v=images]', ['Large.jpg', 'Logo.png', 'Abimee.jpg']); await pg.waitForSelector('.pics [data-n="1"]'); await wait(300);
assert.match(await txt('#toast'), /^1 fichier/); await pg.tap('.pics [data-n="0"] [data-a=turn]'); await pg.tap('.pics [data-n="0"] [data-a=down]'); await wait(150); assert.match(await txt('.pics [data-n="0"]'), /Logo/); await wait(200); await shot('19-images');
await pg.tap('#sheet [data-go]'); await pg.waitForSelector('#sheet form'); await wait(250); await pg.tap('#sheet .primary'); await wait(800); await loaded(); await wait(700);
assert.equal(await txt('#pageBtn'), '1 / 2'); c3 = await colors([[0.5, 0.4], [0.5, 0.6]]); assert.ok(near(c3[0], [255, 136, 0]) && near(c3[1], [255, 255, 255]), JSON.stringify(c3)); ok('images en PDF : ordre, rotation, transparence, image abîmée écartée'); await quit();
await pg.tap('#toolsBtn'); await wait(300); await pg.tap('#sheet [data-v=merge]'); await wait(300); await many('#sheet [data-add]', ['Large.jpg', 'Autre.pdf']); await pg.waitForFunction(() => document.querySelectorAll('.picks [aria-pressed=true]').length === 2); await wait(300); await shot('20-mixte');
await pg.tap('#sheet [data-go]'); await pg.waitForSelector('#sheet form'); await wait(250); await pg.tap('#sheet .primary'); await wait(800); await loaded(); await wait(700); assert.equal(await txt('#pageBtn'), '1 / 4'); ok('fusion d’une image et d’un PDF'); await quit();
await openFile('Abimee.jpg'); await pg.waitForFunction(() => /image ne peut pas/.test(document.querySelector('#toast').textContent)); ok('image illisible signalée'); await wait(300);
await pg.tap('#toolsBtn'); await wait(300); await pg.tap('#sheet [data-v=scan]'); await wait(200); assert.match(await txt('#toast'), /Android/); await wait(300);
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
  const px = 'data:image/png;base64,' + (await S({ create: { width: 30, height: 40, channels: 3, background: '#f00' } }).png().toBuffer()).toString('base64');
  await p2.evaluate((u) => fire('pdfReceived', { items: [{ image: u, name: 'IMG_1.jpg' }, { image: u, name: 'IMG_2.jpg' }], failed: 0 }), px);
  await p2.waitForFunction(() => document.querySelectorAll('#sheet[open] .pics [data-n]').length === 2);
  await p2.close();
}
ok('application par défaut');
assert.deepEqual(errs, []); ok('aucune erreur JavaScript');
await br.close(); srv.close();
