import { t } from './i18n.js';
export const $ = (id) => document.getElementById(id);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const P = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.2"/><circle cx="9" cy="17" r="2.2"/>',
  star: '<path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  more: '<g fill="currentColor" stroke="none"><circle cx="12" cy="5.5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="18.5" r="1.6"/></g>',
  back: '<path d="M19 12H5M11 5.5 4.5 12l6.5 6.5"/>',
  ribbon: '<path d="M7 3.5h10v17l-5-4-5 4z"/>',
  marks: '<path d="M4 6h8M4 12h8M4 18h16M15.5 3.5h5v9l-2.5-2-2.5 2z"/>',
  up: '<path d="m6 14.5 6-6 6 6"/>', down: '<path d="m6 9.5 6 6 6-6"/>', x: '<path d="m6 6 12 12M18 6 6 18"/>',
  share: '<circle cx="6" cy="12" r="2.5"/><circle cx="17.5" cy="5.5" r="2.5"/><circle cx="17.5" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.1-4.1M8.2 13.2l7.1 4.1"/>',
  print: '<path d="M7 8V3.5h10V8M7 17H3.5V8h17v9H17M7 13.5h10v7H7z"/>',
  save: '<path d="M12 3.5v11M7.5 10.5l4.5 4.5 4.5-4.5M4 16v4.5h16V16"/>',
  edit: '<path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19z"/>', bin: '<path d="M4.5 6.5h15M9 6.5v-3h6v3M6.5 6.5l1 14h9l1-14"/>',
  pdf: '<path d="M6 2.8h8.5L19 7.3v13.9H6z"/><path d="M14.3 2.8v4.7H19M9 12h7M9 15h7M9 18h4"/>',
  hl: '<path d="m9 14.5-1-4L16.5 3l4 4L13 15.5z"/><path d="m8.5 13-3 4.5h5l1.5-2M4 21h16"/>',
  ink: '<path d="M4 20l1-4.5L16.5 4 20 7.5 8.5 19z"/><path d="m14 6.5 3.5 3.5"/>', txt: '<path d="M5 7V4.5h14V7M12 4.5v15M9 19.5h6"/>',
  del: '<path d="m8 20-4.500-4.500a1.500 1.500 0 0 1 0-2L13 4l7 7-9 9zM8.500 8.500l7 7M8 20h12"/>', undo: '<path d="M8 5 4 9l4 4M4 9h10a5.500 5.500 0 0 1 0 11H9"/>',
  scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M3 12h18"/>', merge: '<path d="M4 4h7v9H4zM13 4h7v9h-7zM12 16v4.500M9.500 18.500l2.500 2.500 2.500-2.500"/>',
  cut: '<circle cx="6" cy="6.500" r="2.500"/><circle cx="6" cy="17.500" r="2.500"/><path d="m8 8 12 9M8 16l12-9"/>', tools: '<path d="M4 4h6.500v6.500H4zM13.500 4H20v6.500h-6.500zM4 13.500h6.500V20H4zM16.750 13.500v6.500M13.500 16.750H20"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="1.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4 3.500 3 4-4.500 4 4"/>', turn: '<path d="M19 12a7 7 0 1 1-2.500-5.400M17 2.500v4.500h-4.500"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
export const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${P[n]}</svg>`;
export const setIcon = (el, n, label, on) => {
  el.innerHTML = icon(n);
  el.setAttribute('aria-label', label);
  if (on !== undefined) el.classList.toggle('on', on);
};
let timer;
export function toast(msg) {
  const el = $('toast');
  el.textContent = msg; el.hidden = false;
  clearTimeout(timer); timer = setTimeout(() => { el.hidden = true; }, 3200);
}
/** Feuille du bas. Se résout avec la valeur du bouton touché, ou null. */
export function sheet(html, onReady) {
  const d = $('sheet');
  if (d.open) d.close();
  d.className = '';
  d.innerHTML = html;
  d.returnValue = '';
  d.showModal();
  onReady?.(d);
  return new Promise((ok) => {
    d.onclick = (e) => {
      if (e.target === d) return d.close('');
      const b = e.target.closest('[data-v]');
      if (b) d.close(b.dataset.v);
    };
    d.onclose = () => ok(d.returnValue || null);
  });
}
/** Demande une valeur. Renvoie la chaîne saisie, ou null. */
export async function ask({ title, text = '', value = '', type = 'text', label, ok, attrs = '', area = false }) {
  let out = null;
  await sheet(`<form><h3>${esc(title)}</h3>${text && `<p>${esc(text)}</p>`}
    ${area ? `<textarea rows="3" aria-label="${esc(label ?? title)}">${esc(value)}</textarea>` : `<input type="${type}" value="${esc(value)}" aria-label="${esc(label ?? title)}" autocomplete="off" ${attrs}>`}
    <div class="row"><button type="button" data-v="">${t('cancel')}</button><button class="primary">${esc(ok)}</button></div></form>`, (d) => {
    const i = d.querySelector('input,textarea');
    i.focus(); if (type !== 'password' && !area) i.select();
    d.querySelector('form').onsubmit = (e) => { e.preventDefault(); out = i.value; d.close('ok'); };
  });
  return out;
}
