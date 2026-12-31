import * as store from './store.js';
import * as files from './files.js';
import * as actions from './actions.js';
import { t, when } from './i18n.js';
import { $, esc, icon, setIcon, sheet, ask, toast } from './ui.js';

let tab = 'recent';
let openDoc;

const progress = (d) => (d.pages > 1 ? (d.page - 1) / (d.pages - 1) : d.pages ? 1 : 0);
const place = (d) => (!d.pages ? '' : d.pages > 1 && d.page >= d.pages ? t('done') : t('pageOf', { p: d.page, t: d.pages }));
// Le ruban descend sur la couverture à mesure que la lecture avance.
const cover = (d) => `<span class="cover">${store.thumb(d.id) ? `<img src="${esc(store.thumb(d.id))}" alt="">` : ''}<i style="height:${Math.round(18 + progress(d) * 82)}%"></i></span>`;
const buttons = (d) => `<button class="ico star${d.fav ? ' on' : ''}" data-act="fav" aria-pressed="${d.fav}" aria-label="${t(d.fav ? 'favDel' : 'favAdd')}">${icon('star')}</button>
  <button class="ico" data-act="more" aria-label="${esc(t('more', { n: d.name }))}">${icon('more')}</button>`;

export function render() {
  const q = $('filterBar').hidden ? '' : $('filter').value.trim().toLocaleLowerCase();
  setIcon($('filterBtn'), 'search', t('filter'));
  setIcon($('settingsBtn'), 'gear', t('settings'));
  $('filter').placeholder = t('filter'); $('filter').setAttribute('aria-label', t('filter'));
  $('openBtn').innerHTML = icon('plus') + t('open');
  for (const [id, k] of [['tabRecent', 'recent'], ['tabFav', 'fav']]) {
    $(id).textContent = t(k); $(id).setAttribute('aria-selected', String(tab === k));
  }
  const docs = store.all().filter((d) => (tab === 'recent' || d.fav) && d.name.toLocaleLowerCase().includes(q));
  if (!docs.length) {
    const k = tab === 'fav' ? 'emptyFav' : 'empty';
    $('list').innerHTML = q ? `<p class="empty">${t('noMatch')}</p>`
      : `<div class="empty"><span class="cover blank"><i style="height:55%"></i></span><h2>${t(k + 'T')}</h2><p>${t(k + 'P')}</p></div>`;
    return;
  }
  const lead = tab === 'recent' && !q ? docs.shift() : null;
  $('list').innerHTML = (lead ? `<article class="lead" data-id="${lead.id}">
      <button class="hit" data-act="open" aria-label="${esc(lead.name)}">${cover(lead)}</button>
      <div><h2>${esc(lead.name)}</h2><p>${place(lead)}</p><button class="primary" data-act="open">${t('resume')}</button>
      <div class="acts">${buttons(lead)}</div></div></article>` : '')
    + (docs.length ? `<ul>${docs.map((d) => `<li data-id="${d.id}"><button class="hit" data-act="open">${cover(d)}<span><b>${esc(d.name)}</b><small>${place(d)}<br>${when(d.openedAt)}</small></span></button>${buttons(d)}</li>`).join('')}</ul>` : '');
}

async function more(d) {
  const v = await sheet(`<h3>${esc(d.name)}</h3><div class="menu">${actions.items()}<button data-v="rename">${icon('edit')}${t('rename')}</button><button data-v="remove" class="danger">${icon('bin')}${t('remove')}</button></div>`);
  if (await actions.run(v, d)) return;
  if (v === 'rename') {
    const n = (await ask({ title: t('rename'), value: d.name, ok: t('save'), attrs: 'maxlength="160"' }))?.trim();
    if (n) { store.update(d.id, { name: n }); render(); }
  } else if (v === 'remove') {
    const y = await sheet(`<h3>${esc(t('removeQ', { n: d.name }))}</h3><p>${t('removeP')}</p><div class="row"><button data-v="">${t('cancel')}</button><button class="primary danger" data-v="y">${t('remove')}</button></div>`);
    if (y) {
      await store.remove(d.id);
      files.remove(d.id).catch(() => {});
      render(); toast(t('removed'));
    }
  }
}

export function init({ onOpen, onPick, onSettings }) {
  openDoc = onOpen;
  $('openBtn').onclick = onPick;
  $('settingsBtn').onclick = onSettings;
  $('tabRecent').onclick = () => { tab = 'recent'; render(); };
  $('tabFav').onclick = () => { tab = 'fav'; render(); };
  $('filterBtn').onclick = () => {
    $('filterBar').hidden = !$('filterBar').hidden;
    if (!$('filterBar').hidden) $('filter').focus(); else $('filter').value = '';
    render();
  };
  $('filter').oninput = render;
  $('list').onclick = (e) => {
    const b = e.target.closest('[data-act]');
    const d = b && store.find(b.closest('[data-id]').dataset.id);
    if (!d) return;
    if (b.dataset.act === 'open') openDoc(d.id);
    if (b.dataset.act === 'fav') { store.update(d.id, { fav: !d.fav }); render(); }
    if (b.dataset.act === 'more') more(d);
  };
}
/** Ferme la recherche si elle est ouverte. Renvoie true si quelque chose a été fermé. */
export function back() {
  if (!$('filterBar').hidden) { $('filterBtn').click(); return true; }
  if (tab === 'fav') { $('tabRecent').click(); return true; }
  return false;
}
