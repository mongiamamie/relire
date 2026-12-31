import { defineConfig } from 'vite';
import { cpSync, mkdirSync, readFileSync } from 'node:fs';
import { viteSingleFile } from 'vite-plugin-singlefile';
const { version } = JSON.parse(readFileSync('package.json'));
// Aucune connexion vers l'extérieur n'est permise dans l'application.
const csp = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data: blob:; connect-src 'self' data: blob:; frame-src blob:";
export default defineConfig(({ mode }) => {
  const demo = mode === 'demo';
  return {
    base: './',
    define: { __DEMO__: demo, __VERSION__: JSON.stringify(version) },
    build: { target: 'chrome118', outDir: demo ? 'dist-demo' : 'dist', emptyOutDir: true, chunkSizeWarningLimit: 3000 },
    plugins: [
      { name: 'relire', transformIndexHtml: (h) => h.replace('<!--csp-->', demo ? '' : `<meta http-equiv="Content-Security-Policy" content="${csp}">`),
        closeBundle() { if (demo) return; mkdirSync('dist/pdfjs', { recursive: true }); for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) cpSync(`node_modules/pdfjs-dist/${d}`, `dist/pdfjs/${d}`, { recursive: true }); } },
      demo && { name: 'demo-worker', enforce: 'pre',
        resolveId: (id) => (id.endsWith('pdf.worker.min.mjs?url') ? '\0w' : null),
        load: (id) => (id === '\0w' ? "import * as w from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'; globalThis.pdfjsWorker = w; export default ''" : null) },
      demo && viteSingleFile(),
    ],
  };
});
