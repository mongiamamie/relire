// Partager, imprimer, enregistrer : communs à la liste et à l'écran de lecture.
import * as store from './store.js';
import * as files from './files.js';
import * as tools from './tools.js';
import { annotated } from './compose.js';
import { t } from './i18n.js';
import { icon, toast } from './ui.js';

const LIST = [['share', 'share', 'share'], ['print', 'print', 'print'], ['save', 'save', 'saveAs']];
export const items = () => LIST.map(([v, i, k]) => `<button data-v="${v}">${icon(i)}${t(k)}</button>`).join('') + `<button data-v="split">${icon('cut')}${t('split')}</button>`;

/** Exécute l'action choisie. Renvoie false si `v` n'en est pas une. */
export async function run(v, d) {
  if (v === 'split') { tools.split(d); return true; }
  if (!LIST.some(([k]) => k === v)) return false;
  if (__DEMO__) { toast(t('appOnly')); return true; }
  if (v === 'print' && d.locked) { toast(t('lockPrint')); return true; }
  const name = d.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'document';
  try {
    const has = (await store.getNotes(d.id)).length;
    const bytes = has ? await tools.busy(() => annotated(d.id)) : null;
    if (has && !bytes) return true;
    const done = await files[v](d.id, `${name}.pdf`, bytes);
    if (v === 'save' && done) toast(t('saved'));
  } catch (e) {
    const m = e?.message ?? '';
    toast(t(/GONE/.test(m) ? 'errGone' : /NO_PRINT/.test(m) ? 'noPrint' : 'errAct'));
  }
  return true;
}
