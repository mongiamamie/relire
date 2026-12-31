// Partager, imprimer, enregistrer : communs à la liste et à l'écran de lecture.
import * as files from './files.js';
import { t } from './i18n.js';
import { icon, toast } from './ui.js';

const LIST = [['share', 'share', 'share'], ['print', 'print', 'print'], ['save', 'save', 'saveAs']];
export const items = () => LIST.map(([v, i, k]) => `<button data-v="${v}">${icon(i)}${t(k)}</button>`).join('');

/** Exécute l'action choisie. Renvoie false si `v` n'en est pas une. */
export async function run(v, d) {
  if (!LIST.some(([k]) => k === v)) return false;
  if (__DEMO__) { toast(t('appOnly')); return true; }
  if (v === 'print' && d.locked) { toast(t('lockPrint')); return true; }
  const name = d.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim() || 'document';
  try {
    const done = await files[v](d.id, `${name}.pdf`);
    if (v === 'save' && done) toast(t('saved'));
  } catch (e) {
    const m = e?.message ?? '';
    toast(t(/GONE/.test(m) ? 'errGone' : /NO_PRINT/.test(m) ? 'noPrint' : 'errAct'));
  }
  return true;
}
