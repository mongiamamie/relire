// Recrée toutes les icônes et le PDF d'exemple : node scripts/icones.mjs (police Poppins requise)
import sharp from 'sharp';
import fs from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
const R = 'android/app/src/main/res/', c = '#1558c0', fold = '#a9c5ee';
const art = `<path d="M37 25h24l13 13v42a3 3 0 0 1-3 3H37a3 3 0 0 1-3-3V28a3 3 0 0 1 3-3z" fill="#fff"/><path d="M61 25l13 13H64a3 3 0 0 1-3-3z" fill="${fold}"/><path d="M41 43h15M41 49h26" stroke="#d3d7de" stroke-width="2.6" stroke-linecap="round"/><text x="54" y="73.5" text-anchor="middle" font-family="Poppins" font-weight="700" font-size="17" fill="${c}">PDF</text>`;
const svg = (vb, b) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="1024" height="1024">${b}</svg>`);
const put = (vb, b, size, file) => sharp(svg(vb, b)).resize(size).png().toFile(file);
const circle = `<circle cx="54" cy="54" r="36" fill="${c}"/>${art}`, rect = (r) => `<rect x="18" y="18" width="72" height="72" rx="${r}" fill="${c}"/>${art}`;
for (const [k, s] of Object.entries({ mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 })) {
  const m = `${R}mipmap-${k}/`;
  await put('0 0 108 108', art, 108 * s, m + 'ic_launcher_foreground.png');
  await put('18 18 72 72', rect(14), 48 * s, m + 'ic_launcher.png');
  await put('18 18 72 72', circle, 48 * s, m + 'ic_launcher_round.png');
}
await put('0 0 108 108', circle, 864, R + 'drawable-xxhdpi/splash_icon.png');
await put('18 18 72 72', rect(0), 512, 'store/icone-512.png');
const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.HelveticaBold), p = d.addPage([420, 595]);
p.drawText('PDF Taseur', { x: 40, y: 500, size: 30, font: f, color: rgb(0.082, 0.345, 0.753) });
p.drawText('Exemple / Sample', { x: 40, y: 465, size: 16, font: f });
fs.writeFileSync(R + 'raw/exemple.pdf', await d.save());
