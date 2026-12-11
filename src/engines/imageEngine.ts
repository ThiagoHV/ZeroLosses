import { getBaseName, getFileExtension } from '../types/formats';

export interface ImageConvertOptions {
  targetExt: string;
  quality?: number; // 1..100
  lossless?: boolean;
  maxWidth?: number;
  maxHeight?: number;
  backgroundColor?: string; // for transparent -> opaque (JPG, BMP)
  svgScale?: number; // scale multiplier when rasterizing SVG
  icoSizes?: number[];
}

export interface ImageConvertResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  mime: string;
}

/**
 * Lossless 32-bit BGRA BMP encoder (universal across all browsers).
 */
function encodeBmp(imageData: ImageData): Blob {
  const { width, height, data } = imageData;
  const rowSize = width * 4;
  const pixelArraySize = rowSize * height;
  const fileSize = 54 + pixelArraySize;
  const buffer = new ArrayBuffer(fileSize);
  const view = new DataView(buffer);

  // BITMAPFILEHEADER (14 bytes)
  view.setUint8(0, 0x42); // 'B'
  view.setUint8(1, 0x4d); // 'M'
  view.setUint32(2, fileSize, true);
  view.setUint32(6, 0, true);
  view.setUint32(10, 54, true);

  // BITMAPINFOHEADER (40 bytes)
  view.setUint32(14, 40, true);
  view.setInt32(18, width, true);
  view.setInt32(22, -height, true); // top-down
  view.setUint16(26, 1, true);
  view.setUint16(28, 32, true); // 32bpp BGRA
  view.setUint32(30, 0, true); // BI_RGB
  view.setUint32(34, pixelArraySize, true);
  view.setInt32(38, 2835, true); // 72 DPI
  view.setInt32(42, 2835, true);
  view.setUint32(46, 0, true);
  view.setUint32(50, 0, true);

  const out = new Uint8Array(buffer, 54);
  for (let i = 0; i < data.length; i += 4) {
    out[i] = data[i + 2]; // B
    out[i + 1] = data[i + 1]; // G
    out[i + 2] = data[i]; // R
    out[i + 3] = data[i + 3]; // A
  }

  return new Blob([buffer], { type: 'image/bmp' });
}

/**
 * Lossless Multi-Resolution Favicon ICO encoder (PNG-in-ICO, Windows Vista+ / modern standard).
 */
async function encodeIco(sourceCanvas: HTMLCanvasElement, sizes = [16, 32, 48, 64, 128, 256]): Promise<Blob> {
  const pngBuffers: { size: number; bytes: Uint8Array }[] = [];

  for (const size of sizes) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Fit preserving aspect ratio centered inside square icon
    const ratio = Math.min(size / sourceCanvas.width, size / sourceCanvas.height);
    const drawW = Math.max(1, Math.round(sourceCanvas.width * ratio));
    const drawH = Math.max(1, Math.round(sourceCanvas.height * ratio));
    const dx = Math.floor((size - drawW) / 2);
    const dy = Math.floor((size - drawH) / 2);
    ctx.drawImage(sourceCanvas, dx, dy, drawW, drawH);

    const blob = await canvasToBlob(c, 'image/png', 1);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    pngBuffers.push({ size, bytes });
  }

  const headerSize = 6 + pngBuffers.length * 16;
  const totalSize = headerSize + pngBuffers.reduce((sum, p) => sum + p.bytes.length, 0);
  const buffer = new ArrayBuffer(totalSize);
  const view = new DataView(buffer);
  const out = new Uint8Array(buffer);

  // ICONDIR header
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type = 1 (ICO)
  view.setUint16(4, pngBuffers.length, true);

  let offset = headerSize;
  pngBuffers.forEach((entry, idx) => {
    const dirPos = 6 + idx * 16;
    view.setUint8(dirPos, entry.size >= 256 ? 0 : entry.size);
    view.setUint8(dirPos + 1, entry.size >= 256 ? 0 : entry.size);
    view.setUint8(dirPos + 2, 0); // palette
    view.setUint8(dirPos + 3, 0); // reserved
    view.setUint16(dirPos + 4, 1, true); // color planes
    view.setUint16(dirPos + 6, 32, true); // bpp
    view.setUint32(dirPos + 8, entry.bytes.length, true);
    view.setUint32(dirPos + 12, offset, true);
    out.set(entry.bytes, offset);
    offset += entry.bytes.length;
  });

  return new Blob([buffer], { type: 'image/x-icon' });
}

export function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) reject(new Error(`Falha ao codificar imagem como ${mime}.`));
        else resolve(blob);
      },
      mime,
      quality
    );
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Não foi possível decodificar a imagem.'));
    img.src = src;
  });
}

/**
 * Decode ANY supported image format (including HEIC, TIFF, SVG, ICO, PNG, JPG, WebP, AVIF, BMP, GIF)
 * into a lossless HTMLCanvasElement.
 */
export async function decodeImageToCanvas(
  file: File,
  options?: { maxWidth?: number; maxHeight?: number; backgroundColor?: string; svgScale?: number }
): Promise<HTMLCanvasElement> {
  const ext = getFileExtension(file.name);

  // 1. HEIC / HEIF decoding via heic2any
  if (ext === 'heic' || ext === 'heif') {
    const heic2anyMod = await import('heic2any');
    const heic2any = heic2anyMod.default || heic2anyMod;
    const converted = await heic2any({ blob: file, toType: 'image/png', quality: 1 });
    const pngBlob = Array.isArray(converted) ? converted[0] : converted;
    const tempFile = new File([pngBlob], `${getBaseName(file.name)}.png`, { type: 'image/png' });
    return decodeImageToCanvas(tempFile, options);
  }

  // 2. TIFF / TIF decoding via utif2
  if (ext === 'tiff' || ext === 'tif') {
    const UTIF = await import('utif2');
    const buf = await file.arrayBuffer();
    const ifds = UTIF.decode(buf);
    if (!ifds.length) throw new Error('Arquivo TIFF vazio ou inválido.');
    UTIF.decodeImage(buf, ifds[0]);
    const rgba = UTIF.toRGBA8(ifds[0]);
    const w = ifds[0].width;
    const h = ifds[0].height;
    const srcCanvas = document.createElement('canvas');
    srcCanvas.width = w;
    srcCanvas.height = h;
    const sctx = srcCanvas.getContext('2d')!;
    const imgData = sctx.createImageData(w, h);
    imgData.data.set(rgba);
    sctx.putImageData(imgData, 0, 0);
    return finalizeCanvas(srcCanvas, options);
  }

  // 3. SVG crisp high-DPI rasterization
  if (ext === 'svg') {
    const svgText = await file.text();
    const scale = options?.svgScale ?? 2;
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    try {
      const img = await loadImageElement(url);
      const natW = img.naturalWidth || 1024;
      const natH = img.naturalHeight || 1024;
      const targetW = Math.round(natW * scale);
      const targetH = Math.round(natH * scale);
      const c = document.createElement('canvas');
      c.width = targetW;
      c.height = targetH;
      const ctx = c.getContext('2d')!;
      if (options?.backgroundColor) {
        ctx.fillStyle = options.backgroundColor;
        ctx.fillRect(0, 0, targetW, targetH);
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      return finalizeCanvas(c, options);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // 4. Native browser decode (PNG, JPG, WebP, AVIF, GIF, BMP, ICO)
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(url);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d')!;
    if (options?.backgroundColor) {
      ctx.fillStyle = options.backgroundColor;
      ctx.fillRect(0, 0, c.width, c.height);
    }
    ctx.drawImage(img, 0, 0);
    return finalizeCanvas(c, options);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function finalizeCanvas(
  source: HTMLCanvasElement,
  options?: { maxWidth?: number; maxHeight?: number; backgroundColor?: string }
): HTMLCanvasElement {
  let targetW = source.width;
  let targetH = source.height;

  if (options?.maxWidth && options.maxWidth > 0 && targetW > options.maxWidth) {
    const ratio = options.maxWidth / targetW;
    targetW = Math.round(targetW * ratio);
    targetH = Math.round(targetH * ratio);
  }
  if (options?.maxHeight && options.maxHeight > 0 && targetH > options.maxHeight) {
    const ratio = options.maxHeight / targetH;
    targetW = Math.round(targetW * ratio);
    targetH = Math.round(targetH * ratio);
  }

  if (targetW === source.width && targetH === source.height && !options?.backgroundColor) {
    return source;
  }

  const out = document.createElement('canvas');
  out.width = Math.max(1, targetW);
  out.height = Math.max(1, targetH);
  const ctx = out.getContext('2d')!;
  if (options?.backgroundColor) {
    ctx.fillStyle = options.backgroundColor;
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, out.width, out.height);
  return out;
}

export async function convertImage(file: File, options: ImageConvertOptions): Promise<ImageConvertResult> {
  const baseName = getBaseName(file.name);
  const target = options.targetExt.toLowerCase();
  const qualityFloat = options.lossless ? 1 : Math.min(1, Math.max(0.05, (options.quality ?? 95) / 100));
  const needsOpaqueBg = target === 'jpg' || target === 'jpeg';
  const bg = needsOpaqueBg ? options.backgroundColor || '#ffffff' : undefined;

  // Special lossless fast-path: image -> PDF directly without re-encoding original PNG/JPG if no resize requested
  if (target === 'pdf') {
    const { imagesToPdf } = await import('./pdfEngine');
    const pdfBlob = await imagesToPdf([file], { pageSize: 'original', margin: 0 });
    const canvas = await decodeImageToCanvas(file);
    return {
      blob: pdfBlob,
      filename: `${baseName}.pdf`,
      width: canvas.width,
      height: canvas.height,
      mime: 'application/pdf',
    };
  }

  const canvas = await decodeImageToCanvas(file, {
    maxWidth: options.maxWidth,
    maxHeight: options.maxHeight,
    backgroundColor: bg,
    svgScale: options.svgScale ?? 2,
  });

  if (target === 'png') {
    const blob = await canvasToBlob(canvas, 'image/png', 1);
    return { blob, filename: `${baseName}.png`, width: canvas.width, height: canvas.height, mime: 'image/png' };
  }

  if (target === 'jpg' || target === 'jpeg') {
    const blob = await canvasToBlob(canvas, 'image/jpeg', qualityFloat);
    return { blob, filename: `${baseName}.jpg`, width: canvas.width, height: canvas.height, mime: 'image/jpeg' };
  }

  if (target === 'webp') {
    const blob = await canvasToBlob(canvas, 'image/webp', qualityFloat);
    return { blob, filename: `${baseName}.webp`, width: canvas.width, height: canvas.height, mime: 'image/webp' };
  }

  if (target === 'avif') {
    const blob = await canvasToBlob(canvas, 'image/avif', qualityFloat);
    if (blob.type !== 'image/avif') {
      // Browser does not natively support canvas AVIF encoding -> use FFmpeg.wasm fallback
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      const { convertImageViaFFmpeg } = await import('./ffmpegEngine');
      const avifBlob = await convertImageViaFFmpeg(
        new File([pngBlob], `${baseName}.png`, { type: 'image/png' }),
        'avif',
        options.quality ?? 90
      );
      return {
        blob: avifBlob,
        filename: `${baseName}.avif`,
        width: canvas.width,
        height: canvas.height,
        mime: 'image/avif',
      };
    }
    return { blob, filename: `${baseName}.avif`, width: canvas.width, height: canvas.height, mime: 'image/avif' };
  }

  if (target === 'bmp') {
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const blob = encodeBmp(imgData);
    return { blob, filename: `${baseName}.bmp`, width: canvas.width, height: canvas.height, mime: 'image/bmp' };
  }

  if (target === 'ico') {
    const blob = await encodeIco(canvas, options.icoSizes ?? [16, 32, 48, 64, 128, 256]);
    return { blob, filename: `${baseName}.ico`, width: 256, height: 256, mime: 'image/x-icon' };
  }

  if (target === 'tiff' || target === 'tif') {
    const UTIF = await import('utif2');
    const ctx = canvas.getContext('2d')!;
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const rgbaBytes = new Uint8Array(imgData.data.buffer, imgData.data.byteOffset, imgData.data.byteLength);
    const tiffBuf = UTIF.encodeImage(rgbaBytes, canvas.width, canvas.height);
    const blob = new Blob([tiffBuf], { type: 'image/tiff' });
    return { blob, filename: `${baseName}.tiff`, width: canvas.width, height: canvas.height, mime: 'image/tiff' };
  }

  if (target === 'gif') {
    const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
    const { convertImageViaFFmpeg } = await import('./ffmpegEngine');
    const gifBlob = await convertImageViaFFmpeg(
      new File([pngBlob], `${baseName}.png`, { type: 'image/png' }),
      'gif',
      options.quality ?? 95
    );
    return { blob: gifBlob, filename: `${baseName}.gif`, width: canvas.width, height: canvas.height, mime: 'image/gif' };
  }

  if (target === 'svg') {
    const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
    const dataUrl = await blobToDataUrl(pngBlob);
    const svg = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${canvas.width} ${canvas.height}">\n  <image width="${canvas.width}" height="${canvas.height}" href="${dataUrl}" />\n</svg>\n`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    return { blob, filename: `${baseName}.svg`, width: canvas.width, height: canvas.height, mime: 'image/svg+xml' };
  }

  if (target === 'base64') {
    const outBlob = await canvasToBlob(canvas, 'image/png', 1);
    const dataUrl = await blobToDataUrl(outBlob);
    const blob = new Blob([dataUrl], { type: 'text/plain;charset=utf-8' });
    return { blob, filename: `${baseName}.base64.txt`, width: canvas.width, height: canvas.height, mime: 'text/plain' };
  }

  throw new Error(`Formato de imagem destino não suportado: .${target}`);
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Erro ao ler dados Base64.'));
    reader.readAsDataURL(blob);
  });
}
