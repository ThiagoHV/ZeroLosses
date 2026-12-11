import { detectCategory, getBaseName, getFileExtension } from '../types/formats';
import { convertArchive, createArchiveFromFiles } from './archiveEngine';
import { convertStructuredFile } from './dataEngine';
import { convertDocumentFile, convertSpreadsheetFile } from './documentEngine';
import { convertAudioViaFFmpeg } from './ffmpegEngine';
import { blobToDataUrl, convertImage } from './imageEngine';
import { pdfToDocument, pdfToImages } from './pdfEngine';
import { compressOrConvertVideo, probeVideoMetadata } from './videoEngine';

export interface UniversalConvertOptions {
  targetExt: string;
  quality?: number; // 1..100
  lossless?: boolean;
  dpi?: number; // for PDF -> Image
  audioBitrate?: '320k' | '256k' | '192k' | '128k' | '96k';
  backgroundColor?: string;
  onProgress?: (progress: number, stage: string) => void;
  signal?: AbortSignal;
}

export interface UniversalConvertResult {
  blob: Blob;
  filename: string;
  mime: string;
  extraNote?: string;
}

/**
 * Single universal router that converts ANY supported file to ANY valid target extension.
 */
export async function convertAnyFile(
  file: File,
  options: UniversalConvertOptions
): Promise<UniversalConvertResult> {
  const inExt = getFileExtension(file.name);
  const target = options.targetExt.toLowerCase();
  const category = detectCategory(inExt, file.type);

  options.onProgress?.(0.05, `Preparando .${inExt.toUpperCase()} → .${target.toUpperCase()}...`);

  // Universal Base64 / ZIP fallback for any file
  if (target === 'base64' && category !== 'image') {
    const dataUrl = await blobToDataUrl(file);
    return {
      blob: new Blob([dataUrl], { type: 'text/plain;charset=utf-8' }),
      filename: `${getBaseName(file.name)}.base64.txt`,
      mime: 'text/plain',
    };
  }
  if (target === 'zip' && category !== 'archive') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const res = await createArchiveFromFiles([{ name: file.name, data: bytes }], 'zip', getBaseName(file.name));
    options.onProgress?.(1, 'Compactado em ZIP!');
    return res;
  }

  // 1. PDF Input
  if (category === 'pdf' || inExt === 'pdf') {
    if (['png', 'jpg', 'webp', 'avif', 'bmp', 'tiff', 'ico'].includes(target)) {
      const res = await pdfToImages(file, {
        targetExt: target as 'png' | 'jpg' | 'webp' | 'avif' | 'bmp' | 'tiff' | 'ico',
        dpi: options.dpi ?? 200,
        quality: options.quality ?? 95,
        onProgress: (cur, tot) => {
          options.onProgress?.(cur / tot, `Renderizando página ${cur}/${tot} (${options.dpi ?? 200} DPI)...`);
        },
      });
      return {
        blob: res.bundleBlob,
        filename: res.bundleFilename,
        mime: res.bundleMime,
        extraNote: res.pages.length > 1 ? `${res.pages.length} páginas em ZIP` : `${res.pages[0].width}×${res.pages[0].height}px`,
      };
    }
    if (['txt', 'md', 'html', 'json', 'docx'].includes(target)) {
      options.onProgress?.(0.35, 'Extraindo texto estruturado do PDF...');
      const res = await pdfToDocument(file, target as 'txt' | 'md' | 'html' | 'json' | 'docx');
      options.onProgress?.(1, 'Concluído!');
      return res;
    }
  }

  // 2. Image Input (including GIF -> MP4/WebM!)
  if (category === 'image') {
    if (inExt === 'gif' && (target === 'mp4' || target === 'webm')) {
      const meta = await probeVideoMetadata(file);
      const res = await compressOrConvertVideo(
        file,
        meta,
        {
          preset: 'visually-lossless',
          targetExt: target,
          engine: 'ffmpeg',
          codec: 'auto',
          targetSizeMB: 10,
          qualityPercent: options.quality ?? 92,
          maxHeight: 0,
          fps: 0,
          audioMode: 'mute',
          trimStart: 0,
          trimEnd: 0,
        },
        (p) => options.onProgress?.(p.progress, p.stage),
        options.signal
      );
      return { blob: res.blob, filename: res.filename, mime: res.mime };
    }

    options.onProgress?.(0.3, `Processando imagem (${options.lossless ? 'Lossless' : `Qualidade ${options.quality ?? 95}%`})...`);
    const res = await convertImage(file, {
      targetExt: target,
      quality: options.quality ?? 95,
      lossless: options.lossless,
      backgroundColor: options.backgroundColor,
    });
    options.onProgress?.(1, 'Imagem convertida!');
    return {
      blob: res.blob,
      filename: res.filename,
      mime: res.mime,
      extraNote: `${res.width}×${res.height}px`,
    };
  }

  // 3. Video Input
  if (category === 'video') {
    const meta = await probeVideoMetadata(file);
    const res = await compressOrConvertVideo(
      file,
      meta,
      {
        preset: 'visually-lossless',
        targetExt: target,
        engine: 'auto',
        codec: 'auto',
        targetSizeMB: Math.max(10, Math.round((file.size / (1024 * 1024)) * 0.2)),
        qualityPercent: options.quality ?? 92,
        maxHeight: 0,
        fps: 0,
        audioMode: options.audioBitrate ?? '192k',
        trimStart: 0,
        trimEnd: 0,
      },
      (p) => options.onProgress?.(p.progress, p.stage),
      options.signal
    );
    return {
      blob: res.blob,
      filename: res.filename,
      mime: res.mime,
      extraNote: `${res.engineUsed === 'gpu' ? 'GPU Turbo' : 'FFmpeg'} • ${res.codecUsed}`,
    };
  }

  // 4. Audio Input
  if (category === 'audio') {
    const res = await convertAudioViaFFmpeg(file, {
      targetExt: target,
      bitrate: options.audioBitrate ?? '320k',
      onProgress: (p) => options.onProgress?.(Math.max(0.05, p.progress), p.stage),
    });
    return res;
  }

  // 5. Spreadsheet Input
  if (category === 'spreadsheet') {
    options.onProgress?.(0.4, 'Convertendo planilha...');
    const res = await convertSpreadsheetFile(file, target);
    options.onProgress?.(1, 'Planilha convertida!');
    return res;
  }

  // 6. Structured Data Input
  if (category === 'data') {
    options.onProgress?.(0.4, 'Convertendo dados estruturados...');
    const res = await convertStructuredFile(file, target);
    options.onProgress?.(1, 'Dados convertidos!');
    return res;
  }

  // 7. Archive Input
  if (category === 'archive') {
    options.onProgress?.(0.4, 'Convertendo arquivo compactado...');
    const res = await convertArchive(file, target as 'zip' | 'tar' | 'tar.gz' | 'gz');
    options.onProgress?.(1, 'Arquivo pronto!');
    return res;
  }

  // 8. Document Input (DOCX, MD, HTML, TXT, RTF, EPUB)
  options.onProgress?.(0.4, 'Convertendo documento...');
  const res = await convertDocumentFile(file, target);
  options.onProgress?.(1, 'Documento convertido!');
  return res;
}
