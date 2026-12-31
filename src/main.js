import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import 'pdfjs-dist/legacy/web/pdf_viewer.css';
import './style.css';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import * as store from './store.js';
import * as files from './files.js';
import * as home from './home.js';
import * as reader from './reader.js';
import { setLang, t } from './i18n.js';
import { $, esc, sheet, toast } from './ui.js';

const why = (e) => t(/NOT_PDF/.test(e?.message ?? e) ? 'errOpen' : 'errStore');
const show = (f) => { store.add(f); return reader.open(f.id); };

async function pick() {
  try { const f = await files.pick(); if (f) await show(f); } catch (e) { toast(why(e)); }
}
async function settings() {
  const now = store.getPrefs().lang;
  const v = await sheet(`<h3>${t('settings')}</h3><h4>${t('lang')}</h4><div class="menu">${[['auto', t('auto')], ['fr', 'Français'], ['en', 'English']]
    .map(([k, n]) => `<button data-v="${k}" aria-pressed="${k === now}">${esc(n)}</button>`).join('')}</div><p>${t('privacy')}</p><p>${t('version', { v: __VERSION__ })}</p>`);
  if (v) { await store.setPrefs({ lang: v }); setLang(v); home.render(); }
}

await store.load();
setLang(store.getPrefs().lang);
if (__DEMO__) await (await import('./demo.js')).seed();
home.init({ onOpen: reader.open, onPick: pick, onSettings: settings });
reader.init(home.render);
home.render();

files.onReceived((f) => { if (f.error) toast(why(f.error)); else show(f); });
const back = () => {
  if ($('sheet').open) { $('sheet').close(''); return true; }
  return reader.back() || home.back();
};
if (Capacitor.isNativePlatform()) App.addListener('backButton', () => { if (!back()) App.minimizeApp(); });
else addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').open) back(); });
