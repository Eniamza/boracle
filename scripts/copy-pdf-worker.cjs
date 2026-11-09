const fs = require('fs');
const src = 'node_modules/pdfjs-dist/build/pdf.worker.min.mjs';
if (fs.existsSync(src)) fs.copyFileSync(src, 'public/pdf.worker.min.mjs');
