import { FFmpeg } from '@ffmpeg/ffmpeg';
import { toBlobURL } from '@ffmpeg/util';
import { FORMAT_SPECS, getBaseName, getFileExtension } from '../types/formats';

let ffmpegInstance: FFmpeg | null = null;
let loadingPromise: Promise<FFmpeg> | null = null;
let loadedMode: 'st' | null = null;

export interface FFmpegProgress {
  progress: number; // 0..1 (monotonic!)
  stage: string;
  speedX?: number | null;
  log?: string;
}

export function getFFmpegMode(): 'st' | null {
  return loadedMode;
}

/**
 * Load rock-solid single-threaded @ffmpeg/core via same-origin Blob URLs.
 * Avoids Emscripten @ffmpeg/core-mt 32-worker pthread pool deadlocks with libx264 + WORKERFS,
 * while retaining full WORKERFS streaming disk access for 1GB+ files.
 */
export async function getFFmpeg(onStatus?: (msg: string) => void): Promise<FFmpeg> {
  if (ffmpegInstance && ffmpegInstance.loaded) return ffmpegInstance;
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    const ffmpeg = new FFmpeg();
    const origin = window.location.origin;

    onStatus?.('Carregando motor FFmpeg Estúdio (WASM)...');
    const [coreURL, wasmURL] = await Promise.all([
      toBlobURL(`${origin}/vendor/ffmpeg-st/ffmpeg-core.js`, 'text/javascript'),
      toBlobURL(`${origin}/vendor/ffmpeg-st/ffmpeg-core.wasm`, 'application/wasm'),
    ]);

    await ffmpeg.load({ coreURL, wasmURL });
    ffmpegInstance = ffmpeg;
    loadedMode = 'st';
    return ffmpeg;
  })();

  try {
    return await loadingPromise;
  } catch (err) {
    loadingPromise = null;
    ffmpegInstance = null;
    loadedMode = null;
    throw new Error(
      `Falha ao inicializar FFmpeg WASM: ${err instanceof Error ? err.message : String(err)}`
    );
  }
}

export function resetFFmpeg() {
  if (ffmpegInstance) {
    try {
      ffmpegInstance.terminate();
    } catch {
      // ignore
    }
  }
  ffmpegInstance = null;
  loadingPromise = null;
  loadedMode = null;
}

/**
 * Mount a File via WORKERFS so huge files (1GB+) are read on demand without duplicating into MEMFS RAM.
 * Verifies mount return value and falls back cleanly to writeFile if WORKERFS returns false or throws.
 */
async function attachInputFile(
  ffmpeg: FFmpeg,
  file: File,
  mountDir: string,
  safeName: string
): Promise<{ inputPath: string; cleanup: () => Promise<void> }> {
  try {
    try {
      await ffmpeg.createDir(mountDir);
    } catch {
      // dir may already exist
    }
    const mounted = await ffmpeg.mount(
      'WORKERFS' as unknown as Parameters<FFmpeg['mount']>[0],
      { blobs: [{ name: safeName, data: file }] },
      mountDir
    );
    if (!mounted) {
      throw new Error('WORKERFS returned false');
    }
    return {
      inputPath: `${mountDir}/${safeName}`,
      cleanup: async () => {
        try {
          await ffmpeg.unmount(mountDir);
        } catch {
          // ignore
        }
        try {
          await ffmpeg.deleteDir(mountDir);
        } catch {
          // ignore
        }
      },
    };
  } catch {
    // Fallback to MEMFS writeFile
    const buf = new Uint8Array(await file.arrayBuffer());
    const path = `/${safeName}`;
    await ffmpeg.writeFile(path, buf);
    return {
      inputPath: path,
      cleanup: async () => {
        try {
          await ffmpeg.deleteFile(path);
        } catch {
          // ignore
        }
      },
    };
  }
}

function parseTimestampSec(h: string, m: string, s: string): number {
  return Number(h) * 3600 + Number(m) * 60 + Number(s);
}

export interface FFmpegVideoJobOptions {
  targetExt: string;
  codec: 'auto' | 'h264' | 'h265' | 'vp9' | 'copy';
  mode: 'visually-lossless' | 'target-size' | 'remux' | 'balanced';
  durationSec?: number;
  crf?: number;
  targetBitrateKbps?: number;
  maxHeight?: number; // 0 = original
  fps?: number; // 0 = original
  audioMode: 'copy' | '320k' | '256k' | '192k' | '128k' | '96k' | 'mute';
  trimStart?: number;
  trimEnd?: number;
  preset?: 'ultrafast' | 'superfast' | 'veryfast' | 'faster' | 'fast';
  onProgress?: (info: FFmpegProgress) => void;
  signal?: AbortSignal;
}

export async function runFFmpegVideo(
  file: File,
  opts: FFmpegVideoJobOptions
): Promise<{ blob: Blob; filename: string; mime: string }> {
  const ffmpeg = await getFFmpeg((stage) => opts.onProgress?.({ progress: 0.03, stage }));
  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inExt = getFileExtension(file.name) || 'mp4';
  const target = opts.targetExt.toLowerCase();
  const baseName = getBaseName(file.name);
  const safeInName = `input.${inExt}`;
  const outPath = `/${jobId}_out.${target === 'm4a' ? 'm4a' : target}`;

  const lastLogs: string[] = [];
  let knownDuration = opts.durationSec && opts.durationSec > 0 ? opts.durationSec : 0;
  if (opts.trimEnd && opts.trimEnd > (opts.trimStart || 0)) {
    knownDuration = opts.trimEnd - (opts.trimStart || 0);
  } else if (opts.trimStart && knownDuration > opts.trimStart) {
    knownDuration = knownDuration - opts.trimStart;
  }

  let bestProgress = 0.05;
  let lastStage = 'Iniciando codificação FFmpeg...';
  let lastSpeedX: number | null = null;

  const logHandler = ({ message }: { message: string }) => {
    if (!message) return;
    lastLogs.push(message);
    if (lastLogs.length > 40) lastLogs.shift();

    // Parse input duration if not yet known
    if (knownDuration <= 0) {
      const durMatch = message.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      if (durMatch) {
        knownDuration = parseTimestampSec(durMatch[1], durMatch[2], durMatch[3]);
      }
    }

    // Parse live encoding timestamp & speed directly from FFmpeg status lines
    const timeMatch = message.match(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/);
    const speedMatch = message.match(/speed=\s*([\d.]+)x/);
    if (speedMatch) {
      const sp = parseFloat(speedMatch[1]);
      if (Number.isFinite(sp) && sp > 0) lastSpeedX = sp;
    }

    if (timeMatch && knownDuration > 0) {
      const curSec = parseTimestampSec(timeMatch[1], timeMatch[2], timeMatch[3]);
      const ratio = Math.max(0.05, Math.min(0.98, curSec / knownDuration));
      if (ratio > bestProgress) {
        bestProgress = ratio;
        lastStage = `Codificando com FFmpeg (${Math.round(bestProgress * 100)}%)...`;
      }
    }

    // Always report monotonic bestProgress (NEVER reset back to 10%!)
    opts.onProgress?.({
      progress: bestProgress,
      stage: lastStage,
      speedX: lastSpeedX,
      log: message,
    });
  };

  const progHandler = ({ progress }: { progress: number }) => {
    if (!Number.isFinite(progress) || progress <= 0 || progress > 1.5) return;
    const clamped = Math.max(bestProgress, Math.min(0.98, progress));
    bestProgress = clamped;
    lastStage = `Codificando com FFmpeg (${Math.round(clamped * 100)}%)...`;
    opts.onProgress?.({
      progress: bestProgress,
      stage: lastStage,
      speedX: lastSpeedX,
    });
  };

  ffmpeg.on('log', logHandler);
  ffmpeg.on('progress', progHandler);

  const abortListener = () => {
    resetFFmpeg();
  };
  opts.signal?.addEventListener('abort', abortListener, { once: true });

  const attached = await attachInputFile(ffmpeg, file, `/${jobId}_in`, safeInName);

  try {
    const args: string[] = [];

    if (opts.trimStart && opts.trimStart > 0) {
      args.push('-ss', String(opts.trimStart));
    }
    args.push('-i', attached.inputPath);
    if (opts.trimEnd && opts.trimEnd > 0 && (!opts.trimStart || opts.trimEnd > opts.trimStart)) {
      const dur = opts.trimEnd - (opts.trimStart || 0);
      args.push('-t', String(dur));
    }

    const audioOnlyTargets = ['mp3', 'wav', 'flac', 'm4a', 'ogg', 'opus', 'aiff', 'ac3'];
    if (audioOnlyTargets.includes(target)) {
      args.push('-vn');
      appendAudioCodecArgs(
        args,
        target,
        opts.audioMode === 'copy' || opts.audioMode === 'mute' ? '192k' : opts.audioMode
      );
      args.push(outPath);
    } else if (target === 'png' || target === 'jpg') {
      args.push('-frames:v', '1', '-q:v', '2', outPath);
    } else if (target === 'gif') {
      const fpsVal = opts.fps && opts.fps > 0 ? Math.min(opts.fps, 24) : 15;
      const scaleFilter =
        opts.maxHeight && opts.maxHeight > 0
          ? `scale=-2:${Math.min(opts.maxHeight, 720)}:flags=lanczos`
          : 'scale=min(720\\,iw):-2:flags=lanczos';
      args.push(
        '-vf',
        `fps=${fpsVal},${scaleFilter},split[s0][s1];[s0]palettegen=max_colors=256:stats_mode=diff[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`,
        '-loop',
        '0',
        outPath
      );
    } else if (target === 'apng') {
      const fpsVal = opts.fps && opts.fps > 0 ? Math.min(opts.fps, 24) : 15;
      const filters = [`fps=${fpsVal}`];
      if (opts.maxHeight && opts.maxHeight > 0) {
        filters.push(`scale=-2:${opts.maxHeight}:flags=lanczos`);
      }
      args.push('-vf', filters.join(','), '-plays', '0', '-f', 'apng', outPath);
    } else if (target === 'webp') {
      const fpsVal = opts.fps && opts.fps > 0 ? Math.min(opts.fps, 30) : 20;
      const filters = [`fps=${fpsVal}`];
      if (opts.maxHeight && opts.maxHeight > 0) {
        filters.push(`scale=-2:${opts.maxHeight}:flags=lanczos`);
      }
      args.push(
        '-vf',
        filters.join(','),
        '-vcodec',
        'libwebp',
        '-lossless',
        '0',
        '-q:v',
        '82',
        '-loop',
        '0',
        '-an',
        outPath
      );
    } else if (opts.mode === 'remux' || opts.codec === 'copy') {
      args.push('-c', 'copy');
      if (target === 'mp4' || target === 'mov') {
        args.push('-movflags', '+faststart');
      }
      args.push(outPath);
    } else {
      const vfParts: string[] = [];
      if (opts.maxHeight && opts.maxHeight > 0) {
        vfParts.push(`scale=-2:'min(ih,${opts.maxHeight})':flags=lanczos`);
      } else {
        vfParts.push(`scale=trunc(iw/2)*2:trunc(ih/2)*2`);
      }
      if (opts.fps && opts.fps > 0) {
        vfParts.push(`fps=${opts.fps}`);
      }
      if (vfParts.length > 0) {
        args.push('-vf', vfParts.join(','));
      }

      const resolvedCodec = resolveFFmpegVideoCodec(target, opts.codec);
      const preset = opts.preset ?? 'ultrafast';

      if (resolvedCodec === 'libx264') {
        args.push('-c:v', 'libx264', '-preset', preset, '-pix_fmt', 'yuv420p');
        if (opts.mode === 'target-size' && opts.targetBitrateKbps) {
          const vKbps = Math.max(150, Math.round(opts.targetBitrateKbps));
          args.push(
            '-b:v',
            `${vKbps}k`,
            '-maxrate',
            `${Math.round(vKbps * 1.35)}k`,
            '-bufsize',
            `${Math.round(vKbps * 2.5)}k`
          );
        } else {
          const crf = opts.crf ?? (opts.mode === 'visually-lossless' ? 20 : 23);
          args.push('-crf', String(crf));
        }
      } else if (resolvedCodec === 'libx265') {
        args.push('-c:v', 'libx265', '-preset', preset, '-pix_fmt', 'yuv420p', '-tag:v', 'hvc1');
        if (opts.mode === 'target-size' && opts.targetBitrateKbps) {
          const vKbps = Math.max(120, Math.round(opts.targetBitrateKbps));
          args.push(
            '-b:v',
            `${vKbps}k`,
            '-maxrate',
            `${Math.round(vKbps * 1.35)}k`,
            '-bufsize',
            `${Math.round(vKbps * 2.5)}k`
          );
        } else {
          const crf = opts.crf ?? (opts.mode === 'visually-lossless' ? 23 : 27);
          args.push('-crf', String(crf));
        }
      } else if (resolvedCodec === 'libvpx-vp9') {
        args.push(
          '-c:v',
          'libvpx-vp9',
          '-deadline',
          'realtime',
          '-cpu-used',
          '6',
          '-pix_fmt',
          'yuv420p'
        );
        if (opts.mode === 'target-size' && opts.targetBitrateKbps) {
          const vKbps = Math.max(120, Math.round(opts.targetBitrateKbps));
          args.push('-b:v', `${vKbps}k`);
        } else {
          const crf = opts.crf ?? (opts.mode === 'visually-lossless' ? 26 : 31);
          args.push('-crf', String(crf), '-b:v', '0');
        }
      } else if (resolvedCodec === 'libtheora') {
        args.push('-c:v', 'libtheora', '-q:v', '8');
      } else if (resolvedCodec === 'mpeg4') {
        args.push('-c:v', 'mpeg4', '-q:v', '4');
      } else if (resolvedCodec === 'flv') {
        args.push('-c:v', 'flv', '-q:v', '4');
      } else {
        args.push('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p');
      }

      // Audio track handling
      if (opts.audioMode === 'mute') {
        args.push('-an');
      } else if (target === 'webm') {
        const ab = opts.audioMode === 'copy' ? '128k' : opts.audioMode;
        args.push('-c:a', 'libopus', '-b:a', ab);
      } else if (target === 'ogv') {
        args.push('-c:a', 'libvorbis', '-q:a', '5');
      } else if (target === '3gp') {
        args.push('-c:a', 'aac', '-b:a', '96k', '-ar', '44100');
      } else if (opts.audioMode === 'copy' && ['mp4', 'mov', 'mkv', 'ts'].includes(target)) {
        args.push('-c:a', 'copy');
      } else {
        const ab = opts.audioMode === 'copy' ? '160k' : opts.audioMode;
        args.push('-c:a', 'aac', '-b:a', ab);
      }

      if (target === 'mp4' || target === 'mov') {
        args.push('-movflags', '+faststart');
      }
      args.push(outPath);
    }

    opts.onProgress?.({ progress: bestProgress, stage: 'Iniciando processamento FFmpeg...' });
    let exitCode = await ffmpeg.exec(args);

    // If copy audio or remux failed due to incompatible codec in container, retry gracefully with safe transcode
    if (
      exitCode !== 0 &&
      (opts.mode === 'remux' || opts.audioMode === 'copy') &&
      !audioOnlyTargets.includes(target)
    ) {
      lastStage = 'Codec incompatível para cópia direta — recodificando com alta fidelidade...';
      opts.onProgress?.({ progress: bestProgress, stage: lastStage });
      const fallbackArgs = [
        '-i',
        attached.inputPath,
        '-vf',
        'scale=trunc(iw/2)*2:trunc(ih/2)*2',
        '-c:v',
        target === 'webm' ? 'libvpx-vp9' : 'libx264',
        ...(target === 'webm'
          ? ['-crf', '28', '-b:v', '0', '-deadline', 'realtime', '-cpu-used', '6']
          : ['-preset', 'ultrafast', '-crf', '21']),
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        target === 'webm' ? 'libopus' : 'aac',
        '-b:a',
        '160k',
        ...(target === 'mp4' || target === 'mov' ? ['-movflags', '+faststart'] : []),
        outPath,
      ];
      exitCode = await ffmpeg.exec(fallbackArgs);
    }

    if (exitCode !== 0) {
      const tail = lastLogs.slice(-5).join(' | ');
      throw new Error(
        `FFmpeg falhou (código ${exitCode}). ${tail || 'Verifique se o formato é suportado.'}`
      );
    }

    const data = await ffmpeg.readFile(outPath);
    const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    const mime = FORMAT_SPECS[target]?.mime || 'application/octet-stream';
    const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
    opts.onProgress?.({ progress: 1, stage: 'Concluído!' });
    return { blob, filename: `${baseName}.${target}`, mime };
  } finally {
    opts.signal?.removeEventListener('abort', abortListener);
    ffmpeg.off('log', logHandler);
    ffmpeg.off('progress', progHandler);
    await attached.cleanup();
    try {
      await ffmpeg.deleteFile(outPath);
    } catch {
      // ignore
    }
  }
}

function resolveFFmpegVideoCodec(targetExt: string, codec: FFmpegVideoJobOptions['codec']): string {
  if (targetExt === 'webm') return 'libvpx-vp9';
  if (targetExt === 'ogv') return 'libtheora';
  if (targetExt === 'flv') return 'flv';
  if (targetExt === 'avi') return 'mpeg4';
  if (targetExt === '3gp') return 'libx264';
  if (codec === 'h265') return 'libx265';
  if (codec === 'vp9') return 'libvpx-vp9';
  return 'libx264';
}

function appendAudioCodecArgs(
  args: string[],
  targetExt: string,
  bitrate: string,
  sampleRate?: number,
  channels?: number
) {
  if (sampleRate && sampleRate > 0) args.push('-ar', String(sampleRate));
  if (channels && channels > 0) args.push('-ac', String(channels));

  switch (targetExt) {
    case 'mp3':
      args.push('-c:a', 'libmp3lame', '-b:a', bitrate);
      break;
    case 'wav':
      args.push('-c:a', 'pcm_s16le');
      break;
    case 'flac':
      args.push('-c:a', 'flac', '-compression_level', '8');
      break;
    case 'm4a':
    case 'aac':
      args.push('-c:a', 'aac', '-b:a', bitrate);
      break;
    case 'ogg':
      args.push('-c:a', 'libvorbis', '-b:a', bitrate);
      break;
    case 'opus':
      args.push('-c:a', 'libopus', '-b:a', bitrate);
      break;
    case 'aiff':
      args.push('-c:a', 'pcm_s16be');
      break;
    case 'ac3':
      args.push('-c:a', 'ac3', '-b:a', bitrate);
      break;
    default:
      args.push('-c:a', 'libmp3lame', '-b:a', bitrate);
  }
}

export interface AudioConvertOptions {
  targetExt: string;
  bitrate?: '320k' | '256k' | '192k' | '128k' | '96k';
  sampleRate?: number;
  channels?: number;
  normalize?: boolean;
  onProgress?: (info: FFmpegProgress) => void;
}

export async function convertAudioViaFFmpeg(
  file: File,
  opts: AudioConvertOptions
): Promise<{ blob: Blob; filename: string; mime: string }> {
  const ffmpeg = await getFFmpeg((stage) => opts.onProgress?.({ progress: 0.05, stage }));
  const jobId = `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inExt = getFileExtension(file.name) || 'mp3';
  const target = opts.targetExt.toLowerCase();
  const baseName = getBaseName(file.name);
  const safeInName = `audio_in.${inExt}`;
  const outPath = `/${jobId}_out.${target}`;

  let bestProg = 0.08;
  const progHandler = ({ progress }: { progress: number }) => {
    if (!Number.isFinite(progress) || progress <= 0 || progress > 1.5) return;
    bestProg = Math.max(bestProg, Math.min(0.98, progress));
    opts.onProgress?.({ progress: bestProg, stage: `Convertendo áudio (${Math.round(bestProg * 100)}%)...` });
  };
  ffmpeg.on('progress', progHandler);

  const attached = await attachInputFile(ffmpeg, file, `/${jobId}_in`, safeInName);
  try {
    const args: string[] = ['-i', attached.inputPath, '-vn'];
    if (opts.normalize) {
      args.push('-af', 'loudnorm=I=-14:TP=-1.5:LRA=11');
    }
    appendAudioCodecArgs(args, target, opts.bitrate ?? '320k', opts.sampleRate, opts.channels);
    args.push(outPath);

    const exitCode = await ffmpeg.exec(args);
    if (exitCode !== 0) {
      throw new Error(`Erro ao converter áudio para .${target} (código ${exitCode}).`);
    }
    const data = await ffmpeg.readFile(outPath);
    const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    const mime = FORMAT_SPECS[target]?.mime || 'audio/mpeg';
    const blob = new Blob([bytes as unknown as BlobPart], { type: mime });
    opts.onProgress?.({ progress: 1, stage: 'Áudio pronto!' });
    return { blob, filename: `${baseName}.${target}`, mime };
  } finally {
    ffmpeg.off('progress', progHandler);
    await attached.cleanup();
    try {
      await ffmpeg.deleteFile(outPath);
    } catch {
      // ignore
    }
  }
}

export async function convertImageViaFFmpeg(file: File, targetExt: 'gif' | 'avif', quality = 90): Promise<Blob> {
  const ffmpeg = await getFFmpeg();
  const jobId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const inPath = `/${jobId}_in.png`;
  const outPath = `/${jobId}_out.${targetExt}`;
  await ffmpeg.writeFile(inPath, new Uint8Array(await file.arrayBuffer()));
  try {
    const args =
      targetExt === 'gif'
        ? [
            '-i',
            inPath,
            '-vf',
            'split[s0][s1];[s0]palettegen=max_colors=256[p];[s1][p]paletteuse=dither=sierra2_4a',
            outPath,
          ]
        : [
            '-i',
            inPath,
            '-c:v',
            'libaom-av1',
            '-still-picture',
            '1',
            '-crf',
            String(Math.max(10, Math.round((100 - quality) * 0.5))),
            outPath,
          ];
    const code = await ffmpeg.exec(args);
    if (code !== 0) throw new Error(`FFmpeg não conseguiu codificar .${targetExt}.`);
    const data = await ffmpeg.readFile(outPath);
    const bytes = data instanceof Uint8Array ? data : new TextEncoder().encode(String(data));
    return new Blob([bytes as unknown as BlobPart], {
      type: targetExt === 'gif' ? 'image/gif' : 'image/avif',
    });
  } finally {
    try {
      await ffmpeg.deleteFile(inPath);
    } catch {
      // ignore
    }
    try {
      await ffmpeg.deleteFile(outPath);
    } catch {
      // ignore
    }
  }
}
