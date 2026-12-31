// Version d'essai dans le navigateur uniquement : trois PDF d'exemple.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import * as store from './store.js';
import { importBytes } from './files.js';
const S = [
  ['Guide du potager', 24, 9, 0, true, [0.16, 0.42, 0.22], ['semis', 'arrosage', 'récolte', 'compost']],
  ['Carnet de voyage en Bretagne', 38, 31, 1, false, [0.1, 0.28, 0.5], ['sentier', 'phare', 'marée', 'port']],
  ['Notice du vélo cargo', 12, 12, 6, true, [0.75, 0.3, 0.1], ['frein', 'batterie', 'pneu', 'chaîne']],
];
export async function seed() {
  if (store.all().length) return;
  for (const [name, n, page, ago, fav, c, w] of S) {
    const pdf = await PDFDocument.create();
    const f = await pdf.embedFont(StandardFonts.Helvetica), b = await pdf.embedFont(StandardFonts.HelveticaBold);
    for (let i = 1; i <= n; i++) {
      const p = pdf.addPage([420, 595]);
      if (i === 1) {
        p.drawRectangle({ x: 0, y: 0, width: 420, height: 595, color: rgb(...c) });
        p.drawText(name, { x: 36, y: 470, size: 34, lineHeight: 40, maxWidth: 330, font: b, color: rgb(1, 1, 1) });
        p.drawText('Document d’exemple', { x: 36, y: 48, size: 14, font: f, color: rgb(1, 1, 1) });
        continue;
      }
      const k = w[i % 4];
      p.drawText(`Chapitre ${i - 1} : ${k}`, { x: 36, y: 530, size: 22, font: b, color: rgb(...c) });
      for (let j = 0; j < 5; j++) p.drawText(`Ce paragraphe d’exemple parle de ${k}. Il sert à essayer la lecture, le zoom et la recherche. Revenez ici plus tard : la page ${i} sera retrouvée.`, { x: 36, y: 490 - j * 82, size: 14, lineHeight: 20, maxWidth: 348, font: f });
      p.drawText(String(i), { x: 204, y: 30, size: 11, font: f });
    }
    const bytes = await pdf.save();
    const d = store.add(await importBytes(name, bytes.buffer));
    store.update(d.id, { pages: n, page, fav, marks: fav ? [3, 7] : [], openedAt: Date.now() - ago * 864e5 });
    const cv = Object.assign(document.createElement('canvas'), { width: 280, height: 397 }), g = cv.getContext('2d');
    g.fillStyle = `rgb(${c.map((x) => x * 255)})`; g.fillRect(0, 0, 280, 397);
    g.fillStyle = '#fff'; g.font = 'bold 30px sans-serif';
    let y = 90, line = '';
    for (const word of name.split(' ')) { if (g.measureText(line + word).width > 200) { g.fillText(line, 24, y); y += 36; line = ''; } line += word + ' '; }
    g.fillText(line, 24, y);
    store.setThumb(d.id, cv.toDataURL('image/jpeg', 0.8));
  }
}
