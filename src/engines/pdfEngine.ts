import { PDFDocument, degrees } from 'pdf-lib';
import { getBaseName, getFileExtension } from '../types/formats';
import { canvasToBlob, convertImage, decodeImageToCanvas } from './imageEngine';

let pdfjsReady = false;

async function getPdfJs() {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjsReady) {
    pdfjs.GlobalWorkerOptions.workerSrc = `${window.location.origin}/vendor/pdfjs/pdf.worker.min.mjs`;
    pdfjsReady = true;
  }
  return pdfjs;
}

export interface PdfPageRender {
  pageNumber: number;
  blob: Blob;
  url: string;
  filename: string;
  width: number;
  height: number;
}

export interface PdfInfo {
  pageCount: number;
  thumbnails: { pageNumber: number; dataUrl: string; width: number; height: number }[];
}

export function parsePageRange(rangeStr: string, totalPages: number): number[] {
  const cleaned = rangeStr.trim().toLowerCase();
  if (!cleaned || cleaned === 'all' || cleaned === 'todas' || cleaned === '*') {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages = new Set<number>();
  for (const part of cleaned.split(',')) {
    const seg = part.trim();
    if (!seg) continue;
    if (seg.includes('-')) {
      const [aRaw, bRaw] = seg.split('-');
      const a = Math.max(1, Math.min(totalPages, parseInt(aRaw, 10) || 1));
      const b = Math.max(1, Math.min(totalPages, parseInt(bRaw, 10) || totalPages));
      const start = Math.min(a, b);
      const end = Math.max(a, b);
      for (let p = start; p <= end; p++) pages.add(p);
    } else {
      const p = parseInt(seg, 10);
      if (p >= 1 && p <= totalPages) pages.add(p);
    }
  }
  return Array.from(pages).sort((a, b) => a - b);
}

/**
 * Inspect a PDF and generate crisp lightweight page thumbnails for the PDF Studio organizer.
 */
export async function inspectPdf(file: File, maxThumbnails = 40): Promise<PdfInfo> {
  const pdfjs = await getPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const thumbnails: PdfInfo['thumbnails'] = [];
  const count = Math.min(doc.numPages, maxThumbnails);

  for (let i = 1; i <= count; i++) {
    const page = await doc.getPage(i);
    const vp = page.getViewport({ scale: 0.35 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
    thumbnails.push({
      pageNumber: i,
      dataUrl: canvas.toDataURL('image/jpeg', 0.78),
      width: canvas.width,
      height: canvas.height,
    });
  }

  const pageCount = doc.numPages;
  await task.destroy();
  return { pageCount, thumbnails };
}

/**
 * Convert PDF pages to high-DPI PNG, JPG, WebP, AVIF, BMP, TIFF, or ICO!
 * Supports custom DPI (72 / 150 / 300 / 600) and page ranges.
 */
export async function pdfToImages(
  file: File,
  options: {
    targetExt: 'png' | 'jpg' | 'webp' | 'avif' | 'bmp' | 'tiff' | 'ico';
    dpi?: number;
    quality?: number;
    pageRange?: string;
    onProgress?: (current: number, total: number) => void;
  }
): Promise<{ pages: PdfPageRender[]; bundleBlob: Blob; bundleFilename: string; bundleMime: string }> {
  const pdfjs = await getPdfJs();
  const baseName = getBaseName(file.name);
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const dpi = options.dpi ?? 200;
  const scale = dpi / 72;
  const pagesToRender = parsePageRange(options.pageRange || 'all', doc.numPages);
  const results: PdfPageRender[] = [];

  try {
    for (let idx = 0; idx < pagesToRender.length; idx++) {
      const pageNum = pagesToRender[idx];
      options.onProgress?.(idx + 1, pagesToRender.length);
      const page = await doc.getPage(pageNum);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

      let blob: Blob;
      const target = options.targetExt;
      const q = Math.min(1, Math.max(0.1, (options.quality ?? 95) / 100));

      if (target === 'png') {
        blob = await canvasToBlob(canvas, 'image/png', 1);
      } else if (target === 'jpg') {
        blob = await canvasToBlob(canvas, 'image/jpeg', q);
      } else if (target === 'webp') {
        blob = await canvasToBlob(canvas, 'image/webp', q);
      } else {
        // AVIF, BMP, TIFF, ICO reuse lossless imageEngine encoder
        const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
        const pngFile = new File([pngBlob], `${baseName}_p${pageNum}.png`, { type: 'image/png' });
        const converted = await convertImage(pngFile, { targetExt: target, quality: options.quality ?? 95 });
        blob = converted.blob;
      }

      const padded = String(pageNum).padStart(String(doc.numPages).length, '0');
      const filename =
        pagesToRender.length === 1 ? `${baseName}.${target}` : `${baseName}_pag_${padded}.${target}`;
      results.push({
        pageNumber: pageNum,
        blob,
        url: URL.createObjectURL(blob),
        filename,
        width: canvas.width,
        height: canvas.height,
      });
    }
  } finally {
    await task.destroy();
  }

  if (results.length === 1) {
    return {
      pages: results,
      bundleBlob: results[0].blob,
      bundleFilename: results[0].filename,
      bundleMime: results[0].blob.type,
    };
  }

  // Pack all pages into a crisp ZIP archive automatically
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const r of results) {
    zip.file(r.filename, r.blob);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return {
    pages: results,
    bundleBlob: zipBlob,
    bundleFilename: `${baseName}_${options.targetExt}_${results.length}pags.zip`,
    bundleMime: 'application/zip',
  };
}

/**
 * Extract structured text from a PDF page-by-page (reconstructing reading lines).
 */
export async function extractPdfText(file: File): Promise<{ pageNumber: number; text: string }[]> {
  const pdfjs = await getPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const pages: { pageNumber: number; text: string }[] = [];

  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const rawItem of content.items) {
        if (!('str' in rawItem)) continue;
        const item = rawItem as { str: string; transform?: number[]; hasEOL?: boolean };
        const y: number | null = item.transform ? Math.round(item.transform[5]) : lastY;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = item.str;
        } else {
          currentLine += (currentLine && !currentLine.endsWith(' ') && !item.str.startsWith(' ') ? ' ' : '') + item.str;
        }
        lastY = y;
        if (item.hasEOL) {
          if (currentLine.trim()) lines.push(currentLine.trim());
          currentLine = '';
        }
      }
      if (currentLine.trim()) lines.push(currentLine.trim());
      pages.push({ pageNumber: i, text: lines.join('\n') });
    }
  } finally {
    await task.destroy();
  }
  return pages;
}

/**
 * Convert PDF -> TXT / MD / HTML / JSON / DOCX.
 */
export async function pdfToDocument(
  file: File,
  targetExt: 'txt' | 'md' | 'html' | 'json' | 'docx'
): Promise<{ blob: Blob; filename: string; mime: string }> {
  const baseName = getBaseName(file.name);
  const pages = await extractPdfText(file);

  if (targetExt === 'txt') {
    const out = pages.map((p) => `--- Página ${p.pageNumber} ---\n${p.text}`).join('\n\n');
    return {
      blob: new Blob([out], { type: 'text/plain;charset=utf-8' }),
      filename: `${baseName}.txt`,
      mime: 'text/plain',
    };
  }

  if (targetExt === 'md') {
    const out = pages.map((p) => `## Página ${p.pageNumber}\n\n${p.text}`).join('\n\n---\n\n');
    return {
      blob: new Blob([out], { type: 'text/markdown;charset=utf-8' }),
      filename: `${baseName}.md`,
      mime: 'text/markdown',
    };
  }

  if (targetExt === 'json') {
    const out = JSON.stringify({ file: file.name, totalPages: pages.length, pages }, null, 2);
    return {
      blob: new Blob([out], { type: 'application/json;charset=utf-8' }),
      filename: `${baseName}.json`,
      mime: 'application/json',
    };
  }

  if (targetExt === 'html') {
    const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const body = pages
      .map(
        (p) =>
          `<section class="page"><h2>Página ${p.pageNumber}</h2>${p.text
            .split('\n')
            .map((l) => `<p>${esc(l)}</p>`)
            .join('')}</section>`
      )
      .join('\n');
    const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(baseName)}</title><style>body{font-family:system-ui,sans-serif;max-width:820px;margin:40px auto;padding:0 24px;line-height:1.6;color:#18181b}section{margin-bottom:32px;padding-bottom:24px;border-bottom:1px solid #e4e4e7}</style></head><body>${body}</body></html>`;
    return {
      blob: new Blob([html], { type: 'text/html;charset=utf-8' }),
      filename: `${baseName}.html`,
      mime: 'text/html',
    };
  }

  // Genuine .docx via docx library
  const { Document, Packer, Paragraph, HeadingLevel, TextRun } = await import('docx');
  const children = pages.flatMap((p) => [
    new Paragraph({
      text: `Página ${p.pageNumber}`,
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 240, after: 120 },
    }),
    ...p.text.split('\n').map(
      (line) =>
        new Paragraph({
          children: [new TextRun({ text: line })],
          spacing: { after: 100 },
        })
    ),
  ]);
  const doc = new Document({ sections: [{ children }] });
  const blob = await Packer.toBlob(doc);
  return {
    blob,
    filename: `${baseName}.docx`,
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  };
}

/**
 * Losslessly embed 1 or N images (PNG, JPG, WebP, AVIF, SVG, TIFF, HEIC, BMP, ICO, GIF) into a single crisp PDF.
 * Native PNG & JPG bytes are embedded directly with ZERO re-compression!
 */
export async function imagesToPdf(
  files: File[],
  options?: {
    pageSize?: 'original' | 'a4' | 'letter';
    margin?: number;
  }
): Promise<Blob> {
  const pdfDoc = await PDFDocument.create();
  const pageSize = options?.pageSize ?? 'original';
  const margin = options?.margin ?? 0;

  for (const file of files) {
    const ext = getFileExtension(file.name);
    let embedded;

    if (ext === 'png') {
      try {
        embedded = await pdfDoc.embedPng(await file.arrayBuffer());
      } catch {
        const canvas = await decodeImageToCanvas(file);
        const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
        embedded = await pdfDoc.embedPng(await pngBlob.arrayBuffer());
      }
    } else if (ext === 'jpg' || ext === 'jpeg' || ext === 'jfif') {
      try {
        embedded = await pdfDoc.embedJpg(await file.arrayBuffer());
      } catch {
        const canvas = await decodeImageToCanvas(file, { backgroundColor: '#ffffff' });
        const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
        embedded = await pdfDoc.embedPng(await pngBlob.arrayBuffer());
      }
    } else {
      // Lossless rasterization of WebP / AVIF / HEIC / TIFF / SVG / BMP / ICO / GIF -> PNG -> PDF
      const canvas = await decodeImageToCanvas(file, { svgScale: 2 });
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      embedded = await pdfDoc.embedPng(await pngBlob.arrayBuffer());
    }

    const imgW = embedded.width;
    const imgH = embedded.height;

    let pageW = imgW + margin * 2;
    let pageH = imgH + margin * 2;

    if (pageSize === 'a4') {
      const isLandscape = imgW > imgH;
      pageW = isLandscape ? 841.89 : 595.28;
      pageH = isLandscape ? 595.28 : 841.89;
    } else if (pageSize === 'letter') {
      const isLandscape = imgW > imgH;
      pageW = isLandscape ? 792 : 612;
      pageH = isLandscape ? 612 : 792;
    }

    const page = pdfDoc.addPage([pageW, pageH]);
    const availW = Math.max(10, pageW - margin * 2);
    const availH = Math.max(10, pageH - margin * 2);
    const scale = Math.min(availW / imgW, availH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;

    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
  }

  const bytes = await pdfDoc.save({ useObjectStreams: true });
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

/**
 * Losslessly merge multiple PDFs in order (0% quality loss).
 */
export async function mergePdfs(files: File[]): Promise<Blob> {
  const merged = await PDFDocument.create();
  for (const f of files) {
    const src = await PDFDocument.load(await f.arrayBuffer(), { ignoreEncryption: true });
    const indices = src.getPageIndices();
    const copied = await merged.copyPages(src, indices);
    copied.forEach((p) => merged.addPage(p));
  }
  const bytes = await merged.save({ useObjectStreams: true });
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

/**
 * Losslessly extract a page range OR split every page into separate PDFs inside a ZIP.
 */
export async function splitPdf(
  file: File,
  mode: 'extract-range' | 'split-each',
  pageRange = 'all'
): Promise<{ blob: Blob; filename: string; mime: string }> {
  const baseName = getBaseName(file.name);
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const total = src.getPageCount();
  const pages = parsePageRange(pageRange, total);
  if (pages.length === 0) throw new Error('Nenhuma página válida selecionada.');

  if (mode === 'extract-range') {
    const outDoc = await PDFDocument.create();
    const copied = await outDoc.copyPages(
      src,
      pages.map((p) => p - 1)
    );
    copied.forEach((p) => outDoc.addPage(p));
    const bytes = await outDoc.save({ useObjectStreams: true });
    return {
      blob: new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' }),
      filename: `${baseName}_extraido.pdf`,
      mime: 'application/pdf',
    };
  }

  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  for (const p of pages) {
    const single = await PDFDocument.create();
    const [copied] = await single.copyPages(src, [p - 1]);
    single.addPage(copied);
    const bytes = await single.save({ useObjectStreams: true });
    const padded = String(p).padStart(String(total).length, '0');
    zip.file(`${baseName}_pag_${padded}.pdf`, bytes);
  }
  const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
  return {
    blob: zipBlob,
    filename: `${baseName}_dividido_${pages.length}pags.zip`,
    mime: 'application/zip',
  };
}

/**
 * Losslessly reorder, rotate, and remove pages in a PDF.
 */
export async function organizePdfPages(
  file: File,
  plan: { pageNumber: number; rotationDeg: number }[]
): Promise<Blob> {
  if (plan.length === 0) throw new Error('Mantenha pelo menos 1 página no PDF.');
  const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
  const outDoc = await PDFDocument.create();

  for (const item of plan) {
    const [copied] = await outDoc.copyPages(src, [item.pageNumber - 1]);
    if (item.rotationDeg % 360 !== 0) {
      const current = copied.getRotation().angle;
      copied.setRotation(degrees((current + item.rotationDeg) % 360));
    }
    outDoc.addPage(copied);
  }

  const bytes = await outDoc.save({ useObjectStreams: true });
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

/**
 * Compress / optimize a PDF:
 * - 'lossless': repackages object streams & removes unused metadata/objects (0% visual change)
 * - 'smart-visual': re-renders heavy scanned PDFs at crisp high DPI (150-220 DPI) with high-quality JPEG streams
 */
export async function compressPdf(
  file: File,
  mode: 'lossless' | 'smart-visual',
  options?: { dpi?: number; quality?: number; onProgress?: (p: number) => void }
): Promise<Blob> {
  if (mode === 'lossless') {
    options?.onProgress?.(0.3);
    const src = await PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: true });
    src.setTitle('');
    src.setAuthor('');
    src.setProducer('ZeroLosses Studio');
    const bytes = await src.save({ useObjectStreams: true, addDefaultPage: false });
    options?.onProgress?.(1);
    return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  }

  const pdfjs = await getPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const doc = await task.promise;
  const outDoc = await PDFDocument.create();
  const dpi = options?.dpi ?? 150;
  const scale = dpi / 72;
  const quality = Math.min(0.95, Math.max(0.45, (options?.quality ?? 82) / 100));

  try {
    for (let i = 1; i <= doc.numPages; i++) {
      options?.onProgress?.(i / doc.numPages);
      const page = await doc.getPage(i);
      const baseVp = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(vp.width));
      canvas.height = Math.max(1, Math.round(vp.height));
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;

      const jpgBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
      const embedded = await outDoc.embedJpg(await jpgBlob.arrayBuffer());
      const outPage = outDoc.addPage([baseVp.width, baseVp.height]);
      outPage.drawImage(embedded, { x: 0, y: 0, width: baseVp.width, height: baseVp.height });
    }
  } finally {
    await task.destroy();
  }

  const bytes = await outDoc.save({ useObjectStreams: true });
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}
