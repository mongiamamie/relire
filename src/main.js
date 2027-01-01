import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import 'pdfjs-dist/legacy/web/pdf_viewer.css';
import './style.css';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import * as store from './store.js';
import * as files from './files.js';
import * as home from './home.js';
import * as reader from './reader.js';
import * as standard from './default.js';
import * as tools from './tools.js';
import { setLang, t } from './i18n.js';
import { $, esc, sheet, toast } from './ui.js';

const why = (e) => t(/NOT_PDF/.test(e?.message ?? e) ? 'errOpen' : 'errStore');
const show = (f) => { store.add(f); return reader.open(f.id); };

async function pick() {
  try { const r = await files.pick(); if (r) await tools.take(r); } catch (e) { toast(why(e)); }
}
async function settings() {
  const now = store.getPrefs().lang;
  const def = await standard.status();
  const v = await sheet(`<h3>${t('settings')}</h3>${def ? `<div class="menu"><button data-v="default">${t(def.state === 'self' ? 'defIs' : 'defMake')}</button></div>` : ''}<h4>${t('lang')}</h4><div class="menu">${[['auto', t('auto')], ['fr', 'Français'], ['en', 'English']]
    .map(([k, n]) => `<button data-v="${k}" aria-pressed="${k === now}">${esc(n)}</button>`).join('')}</div><p>${t('privacy')}</p><p>${t('version', { v: __VERSION__ })}</p>`);
  if (v === 'default') standard.propose(true);
  else if (v) { await store.setPrefs({ lang: v }); setLang(v); home.render(); }
}

await store.load();
setLang(store.getPrefs().lang);
if (__DEMO__) await (await import('./demo.js')).seed();
home.init({ onOpen: reader.open, onPick: pick, onSettings: settings, onTools: tools.menu });
tools.init({ show, refresh: () => { if (!reader.isOpen()) home.render(); } });
reader.init(home.render);
home.render();

let received = false;
files.onReceived((f) => {
  received = true;
  if (f.sample) { standard.answered(); return; }
  if ($('sheet').open) $('sheet').close('');
  if (f.error) toast(why(f.error));
  else (reader.isOpen() && f.items.some((i) => i.image) ? reader.close() : Promise.resolve()).then(() => tools.take(f));
});
setTimeout(() => { if (!received && !reader.isOpen() && !$('sheet').open) standard.atStart(); }, 900);
const back = () => {
  if (!$('busy').hidden) return true;
  if ($('sheet').open) { $('sheet').close(''); return true; }
  return reader.back() || home.back();
};
if (Capacitor.isNativePlatform()) App.addListener('resume', standard.resumed);
if (Capacitor.isNativePlatform()) App.addListener('backButton', () => { if (!back()) App.minimizeApp(); });
else addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').open) back(); });
