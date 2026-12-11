import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const vendorDir = path.join(root, 'public', 'vendor');

const copies = [
  // Stable single-thread FFmpeg core (zero pthread deadlock + full WORKERFS streaming)
  {
    src: path.join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm', 'ffmpeg-core.js'),
    dest: path.join(vendorDir, 'ffmpeg-st', 'ffmpeg-core.js'),
  },
  {
    src: path.join(root, 'node_modules', '@ffmpeg', 'core', 'dist', 'esm', 'ffmpeg-core.wasm'),
    dest: path.join(vendorDir, 'ffmpeg-st', 'ffmpeg-core.wasm'),
  },
  // PDF.js worker
  {
    src: path.join(root, 'node_modules', 'pdfjs-dist', 'build', 'pdf.worker.min.mjs'),
    dest: path.join(vendorDir, 'pdfjs', 'pdf.worker.min.mjs'),
  },
];

for (const { src, dest } of copies) {
  if (!fs.existsSync(src)) {
    console.warn(`[prepare-vendor] Missing optional asset: ${src}`);
    continue;
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const needCopy =
    !fs.existsSync(dest) ||
    fs.statSync(src).size !== fs.statSync(dest).size;
  if (needCopy) {
    fs.copyFileSync(src, dest);
    console.log(`[prepare-vendor] Copied ${path.relative(root, dest)}`);
  }
}
