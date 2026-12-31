const T = {
  fr: {
    app: 'Lecteur PDF Simple', tag: 'Gratuit et sans pub', recent: 'Récents', fav: 'Favoris', open: 'Ouvrir un PDF', resume: 'Reprendre',
    filter: 'Chercher un fichier', settings: 'Réglages', more: 'Plus d’options pour {n}',
    favAdd: 'Ajouter aux favoris', favDel: 'Retirer des favoris',
    emptyT: 'Aucun PDF pour l’instant', emptyP: 'Ouvrez un fichier : il restera ici, à la page où vous l’avez laissé.',
    emptyFavT: 'Aucun favori', emptyFavP: 'Touchez l’étoile à côté d’un fichier pour le retrouver ici.',
    noMatch: 'Aucun fichier ne porte ce nom.',
    pageOf: 'Page {p} sur {t}', done: 'Lu jusqu’au bout', today: 'aujourd’hui', yesterday: 'hier',
    share: 'Partager', print: 'Imprimer', saveAs: 'Enregistrer une copie', saved: 'Copie enregistrée', opts: 'Plus d’options',
    errAct: 'L’opération n’a pas abouti. Réessayez.', noPrint: 'Impression indisponible sur cet appareil.', lockPrint: 'Un PDF protégé par mot de passe ne peut pas être imprimé.', appOnly: 'Cette action fonctionne dans l’application Android, pas dans cette version d’essai.',
    rename: 'Renommer', remove: 'Retirer de la liste', removeQ: 'Retirer « {n} » ?',
    removeP: 'La page atteinte et les marque-pages seront effacés. Le fichier d’origine reste sur votre téléphone.',
    cancel: 'Annuler', save: 'Enregistrer', ok: 'Ouvrir', go: 'Aller à la page', removed: 'Retiré de la liste',
    tapHint: 'Touchez la page pour afficher les menus', back: 'Retour', find: 'Rechercher dans le PDF', findPh: 'Rechercher un mot', prev: 'Résultat précédent', next: 'Résultat suivant', close: 'Fermer',
    none: 'Aucun résultat', noText: 'Ce PDF ne contient pas de texte : c’est sans doute un scan.', count: '{c} sur {t}',
    markAdd: 'Marquer cette page', markDel: 'Retirer le marque-page', marks: 'Marque-pages', page: 'Page {p}',
    marksEmpty: 'Touchez le ruban en haut de l’écran pour marquer la page affichée.', marked: 'Page {p} marquée', unmarked: 'Marque-page retiré',
    pwT: 'PDF protégé', pwP: 'Entrez le mot de passe de ce fichier.', pwBad: 'Mot de passe incorrect. Réessayez.', pw: 'Mot de passe',
    errOpen: 'Ce fichier est endommagé ou n’est pas un PDF.', errGone: 'Le fichier est introuvable. Ouvrez-le à nouveau.', errStore: 'Impossible d’enregistrer ce fichier. Vérifiez l’espace libre du téléphone.',
    defT: 'Ouvrir vos PDF avec Lecteur PDF Simple ?', defP: 'Android va vous demander quelle application utiliser. Choisissez « Lecteur PDF Simple », puis « Toujours ».',
    defOther: 'Vos PDF s’ouvrent aujourd’hui avec {n}. Pour changer : touchez « Ouvrir par défaut », effacez ce choix, puis revenez ici.', defGo: 'Choisir', defSet: 'Ouvrir les réglages de {n}',
    defLater: 'Plus tard', defNever: 'Ne plus demander', defOk: 'Vos PDF s’ouvriront avec Lecteur PDF Simple', defIs: 'Application par défaut pour les PDF', defMake: 'Utiliser par défaut pour les PDF', defOnce: 'Pour ne plus avoir à choisir, prenez « Toujours » la prochaine fois.',
    lang: 'Langue', auto: 'Celle du téléphone', privacy: 'Vos PDF restent sur votre téléphone. L’application n’envoie rien, n’affiche pas de publicité et ne demande pas de compte.', version: 'Version {v}', slider: 'Page affichée',
  },
  en: {
    app: 'Simple PDF Reader', tag: 'Free, with no ads', recent: 'Recent', fav: 'Favourites', open: 'Open a PDF', resume: 'Resume',
    filter: 'Find a file', settings: 'Settings', more: 'More options for {n}',
    favAdd: 'Add to favourites', favDel: 'Remove from favourites',
    emptyT: 'No PDFs yet', emptyP: 'Open a file and it stays here, on the page where you left it.',
    emptyFavT: 'No favourites', emptyFavP: 'Tap the star next to a file to find it here.',
    noMatch: 'No file has this name.',
    pageOf: 'Page {p} of {t}', done: 'Read to the end', today: 'today', yesterday: 'yesterday',
    share: 'Share', print: 'Print', saveAs: 'Save a copy', saved: 'Copy saved', opts: 'More options',
    errAct: 'That did not work. Try again.', noPrint: 'Printing is not available on this device.', lockPrint: 'A password-protected PDF cannot be printed.', appOnly: 'This works in the Android app, not in this trial version.',
    rename: 'Rename', remove: 'Remove from list', removeQ: 'Remove “{n}”?',
    removeP: 'Your page and bookmarks will be erased. The original file stays on your phone.',
    cancel: 'Cancel', save: 'Save', ok: 'Open', go: 'Go to page', removed: 'Removed from list',
    tapHint: 'Tap the page to show the menus', back: 'Back', find: 'Search in the PDF', findPh: 'Search for a word', prev: 'Previous result', next: 'Next result', close: 'Close',
    none: 'No results', noText: 'This PDF has no text. It is probably a scan.', count: '{c} of {t}',
    markAdd: 'Bookmark this page', markDel: 'Remove bookmark', marks: 'Bookmarks', page: 'Page {p}',
    marksEmpty: 'Tap the ribbon at the top of the screen to bookmark the current page.', marked: 'Page {p} bookmarked', unmarked: 'Bookmark removed',
    pwT: 'Protected PDF', pwP: 'Enter the password for this file.', pwBad: 'Wrong password. Try again.', pw: 'Password',
    errOpen: 'This file is damaged or is not a PDF.', errGone: 'The file cannot be found. Open it again.', errStore: 'This file could not be saved. Check the free space on your phone.',
    defT: 'Open your PDFs with Simple PDF Reader?', defP: 'Android will ask which app to use. Choose “Simple PDF Reader”, then “Always”.',
    defOther: 'Your PDFs currently open with {n}. To change this, tap “Open by default”, clear that choice, then come back here.', defGo: 'Choose', defSet: 'Open settings for {n}',
    defLater: 'Later', defNever: 'Do not ask again', defOk: 'Your PDFs will open with Simple PDF Reader', defIs: 'Default app for PDFs', defMake: 'Use by default for PDFs', defOnce: 'To stop choosing each time, pick “Always” next time.',
    lang: 'Language', auto: 'Same as phone', privacy: 'Your PDFs stay on your phone. The app sends nothing, shows no ads and needs no account.', version: 'Version {v}', slider: 'Current page',
  },
};
let lang = 'fr';
export const setLang = (pref) => {
  lang = T[pref] ? pref : (navigator.language || 'en').toLowerCase().startsWith('fr') ? 'fr' : 'en';
  document.documentElement.lang = lang;
};
export const getLang = () => lang;
export const t = (k, v = {}) => T[lang][k].replace(/\{(\w)\}/g, (_, x) => v[x] ?? '');
export const keys = () => [Object.keys(T.fr), Object.keys(T.en)];
export function when(ts) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const d1 = new Date(ts); d1.setHours(0, 0, 0, 0);
  const days = Math.round((d0 - d1) / 864e5);
  if (days <= 0) return t('today');
  if (days === 1) return t('yesterday');
  return new Date(ts).toLocaleDateString(lang, { day: 'numeric', month: 'long', ...(days > 300 && { year: 'numeric' }) });
}
