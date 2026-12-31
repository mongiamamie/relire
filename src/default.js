// Proposer d'ouvrir les PDF avec cette application. Android ne permet pas à une application de se
// choisir elle-même : on ouvre un PDF d'exemple, et le système demande laquelle utiliser.
import * as files from './files.js';
import * as store from './store.js';
import { t } from './i18n.js';
import { esc, sheet, toast } from './ui.js';

export const status = files.defaultStatus;
let waiting = false;

export async function propose(asked = false) {
  const s = await status();
  if (!s) return;
  if (s.state === 'self') { if (asked) toast(t('defIs')); return; }
  const other = s.state === 'other';
  const v = await sheet(`<h3>${t('defT')}</h3><p>${other ? esc(t('defOther', { n: s.name })) : t('defP')}</p>
    <div class="stack"><button class="primary" data-v="go">${other ? esc(t('defSet', { n: s.name })) : t('defGo')}</button>
    <button data-v="">${t('defLater')}</button>${asked ? '' : `<button data-v="never">${t('defNever')}</button>`}</div>`);
  if (v === 'never') store.setPrefs({ noDefault: true });
  if (v !== 'go') return;
  waiting = other;
  try { await files.chooseDefault(s); } catch { waiting = false; toast(t('errAct')); }
}
/** Au démarrage, sauf refus définitif. */
export const atStart = () => { if (!store.getPrefs().noDefault) return propose(); };
/** Retour des réglages d'une autre application : on enchaîne si son choix a été effacé. */
export async function resumed() {
  if (!waiting) return;
  waiting = false;
  if ((await status())?.state !== 'other') propose(true);
}
/** Le PDF d'exemple nous est revenu. */
export async function answered() {
  toast(t((await status())?.state === 'self' ? 'defOk' : 'defOnce'));
}
