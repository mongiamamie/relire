import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
if (!__DEMO__) pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
export { pdfjs };
const url = (d) => new URL(d, document.baseURI).href;
export const openPdf = (data) => pdfjs.getDocument({
  data,
  ...(!__DEMO__ && {
    cMapUrl: url('pdfjs/cmaps/'), cMapPacked: true,
    standardFontDataUrl: url('pdfjs/standard_fonts/'), wasmUrl: url('pdfjs/wasm/'), iccUrl: url('pdfjs/iccs/'),
  }),
});
