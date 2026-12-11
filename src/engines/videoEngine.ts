import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  MkvOutputFormat,
  MovOutputFormat,
  Mp4OutputFormat,
  MpegTsOutputFormat,
  Output,
  Quality,
  WebMOutputFormat,
  canEncodeAudio,
  canEncodeVideo,
  type OutputFormat,
  type VideoCodec,
} from 'mediabunny';
import { FORMAT_SPECS, getBaseName, getFileExtension } from '../types/formats';
import { runFFmpegVideo } from './ffmpegEngine';

export interface VideoMetadata {
  duration: number;
  width: number;
  height: number;
  fps: number;
  bitrateBps: number;
  videoCodec: string;
  audioCodec: string;
  hasAudio: boolean;
  fileSize: number;
}

export type VideoPresetId =
  | 'visually-lossless'
  | 'ultra-10x'
  | 'target-mb'
  | 'discord-10'
  | 'whatsapp-64'
  | 'remux-lossless';

export interface VideoCompressionConfig {
  preset: VideoPresetId;
  targetExt: string; // mp4, webm, mkv, mov, avi, ts, ogv, 3gp, flv, gif, apng, webp, mp3, wav, flac...
  engine: 'auto' | 'gpu' | 'ffmpeg';
  codec: 'auto' | 'avc' | 'hevc' | 'vp9' | 'av1';
  targetSizeMB: number;
  qualityPercent: number; // 50..100 for visually-lossless slider
  maxHeight: number; // 0 = original
  fps: number; // 0 = original
  audioMode: 'copy' | '320k' | '256k' | '192k' | '128k' | '96k' | 'mute';
  trimStart: number;
  trimEnd: number; // 0 = full
}

export interface VideoCompressionProgress {
  progress: number; // 0..1
  stage: string;
  engineUsed: 'gpu' | 'ffmpeg';
  elapsedSec: number;
  etaSec: number | null;
  speedX: number | null;
  log?: string;
}

export interface VideoCompressionResult {
  blob: Blob;
  filename: string;
  mime: string;
  engineUsed: 'gpu' | 'ffmpeg';
  codecUsed: string;
  elapsedSec: number;
  originalSize: number;
  outputSize: number;
}

export interface CompressionEstimate {
  estimatedBytes: number;
  reductionPercent: number;
  videoBitrateKbps: number;
  audioBitrateKbps: number;
  visualFidelityScore: number; // 0..100
  fidelityLabel: string;
  warning: string | null;
}

/**
 * Fast, streaming metadata probe for videos of ANY size (even 10 GB+).
 */
export async function probeVideoMetadata(file: File): Promise<VideoMetadata> {
  try {
    const input = new Input({
      formats: ALL_FORMATS,
      source: new BlobSource(file),
    });
    try {
      const duration = await input.computeDuration();
      const videoTrack = await input.getPrimaryVideoTrack();
      const audioTrack = await input.getPrimaryAudioTrack();
      let fps = 30;
      if (videoTrack) {
        try {
          const stats = await videoTrack.computePacketStats(120);
          if (stats.averagePacketRate > 1 && stats.averagePacketRate < 245) {
            fps = Math.round(stats.averagePacketRate * 100) / 100;
          }
        } catch {
          fps = 30;
        }
      }
      const bitrateBps = duration > 0 ? Math.round((file.size * 8) / duration) : 8_000_000;
      return {
        duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
        width: videoTrack?.displayWidth ?? 1920,
        height: videoTrack?.displayHeight ?? 1080,
        fps,
        bitrateBps,
        videoCodec: videoTrack?.codec ?? 'unknown',
        audioCodec: audioTrack?.codec ?? 'none',
        hasAudio: Boolean(audioTrack),
        fileSize: file.size,
      };
    } finally {
      input.dispose();
    }
  } catch {
    // Fallback to HTML5 video element metadata probe
    return probeViaHtmlVideo(file);
  }
}

function probeViaHtmlVideo(file: File): Promise<VideoMetadata> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    const finish = (meta: VideoMetadata) => {
      URL.revokeObjectURL(url);
      resolve(meta);
    };
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) ? video.duration : 0;
      finish({
        duration: dur,
        width: video.videoWidth || 1920,
        height: video.videoHeight || 1080,
        fps: 30,
        bitrateBps: dur > 0 ? Math.round((file.size * 8) / dur) : 8_000_000,
        videoCodec: getFileExtension(file.name).toUpperCase(),
        audioCodec: 'auto',
        hasAudio: true,
        fileSize: file.size,
      });
    };
    video.onerror = () => {
      finish({
        duration: 0,
        width: 1920,
        height: 1080,
        fps: 30,
        bitrateBps: 8_000_000,
        videoCodec: getFileExtension(file.name).toUpperCase(),
        audioCodec: 'auto',
        hasAudio: true,
        fileSize: file.size,
      });
    };
    video.src = url;
  });
}

function getAudioKbps(mode: VideoCompressionConfig['audioMode'], hasAudio: boolean): number {
  if (!hasAudio || mode === 'mute') return 0;
  if (mode === '320k') return 320;
  if (mode === '256k') return 256;
  if (mode === '192k') return 192;
  if (mode === '128k') return 128;
  if (mode === '96k') return 96;
  return 160;
}

function getCodecEfficiency(codec: VideoCompressionConfig['codec'], targetExt: string): number {
  if (targetExt === 'webm' || codec === 'vp9') return 1.55;
  if (codec === 'av1') return 1.85;
  if (codec === 'hevc') return 1.65;
  return 1.0; // H.264 / AVC baseline
}

/**
 * Computes exact target bitrate and visual fidelity estimate BEFORE running compression.
 */
export function estimateCompression(
  meta: VideoMetadata,
  config: VideoCompressionConfig
): CompressionEstimate {
  const effectiveDuration =
    config.trimEnd > 0 && config.trimEnd > config.trimStart
      ? config.trimEnd - config.trimStart
      : Math.max(1, meta.duration - config.trimStart);

  const audioKbps = getAudioKbps(config.audioMode, meta.hasAudio);

  if (config.preset === 'remux-lossless') {
    const ratio = meta.duration > 0 ? effectiveDuration / meta.duration : 1;
    const estBytes = Math.round(meta.fileSize * ratio);
    return {
      estimatedBytes: estBytes,
      reductionPercent: Math.max(0, Math.round((1 - estBytes / Math.max(1, meta.fileSize)) * 100)),
      videoBitrateKbps: Math.round(meta.bitrateBps / 1000),
      audioBitrateKbps: audioKbps,
      visualFidelityScore: 100,
      fidelityLabel: 'Bit-a-Bit Original (0% perda)',
      warning: null,
    };
  }

  const outH = config.maxHeight > 0 ? Math.min(meta.height, config.maxHeight) : meta.height;
  const scaleFactor = meta.height > 0 ? outH / meta.height : 1;
  const outW = Math.max(2, Math.round((meta.width * scaleFactor) / 2) * 2);
  const outFps = config.fps > 0 ? Math.min(meta.fps, config.fps) : meta.fps || 30;
  const efficiency = getCodecEfficiency(config.codec, config.targetExt);

  let videoKbps: number;

  if (config.preset === 'visually-lossless') {
    // Perceptually transparent target using Bits-Per-Pixel tuned by codec efficiency
    const qualityMult = 0.055 + ((config.qualityPercent - 50) / 50) * 0.085; // 0.055 .. 0.14 bpp equivalent
    const idealBps = (outW * outH * outFps * qualityMult) / efficiency;
    const maxCapBps = meta.bitrateBps > 0 ? meta.bitrateBps * 0.72 : idealBps;
    videoKbps = Math.max(450, Math.round(Math.min(idealBps, maxCapBps) / 1000));
  } else {
    let targetMB = config.targetSizeMB;
    if (config.preset === 'ultra-10x') {
      targetMB = Math.max(0.25, Math.round((meta.fileSize / (1024 * 1024)) * 0.1 * 100) / 100);
    } else if (config.preset === 'discord-10') {
      targetMB = 9.4;
    } else if (config.preset === 'whatsapp-64') {
      targetMB = 61;
    }
    const totalBits = targetMB * 1024 * 1024 * 8 * 0.95; // 5% mux overhead safety
    const totalKbps = totalBits / (effectiveDuration * 1000);
    videoKbps = Math.max(180, Math.round(totalKbps - audioKbps));
  }

  const estimatedBytes = Math.round(((videoKbps + audioKbps) * 1000 * effectiveDuration) / 8 / 0.96);
  const reductionPercent = Math.round((1 - estimatedBytes / Math.max(1, meta.fileSize)) * 100);

  // Perceptual quality score based on effective H.264-equivalent BPP
  const effectiveBpp = ((videoKbps * 1000) * efficiency) / Math.max(1, outW * outH * outFps);
  let visualFidelityScore: number;
  if (effectiveBpp >= 0.11) visualFidelityScore = 99;
  else if (effectiveBpp >= 0.075) visualFidelityScore = 96;
  else if (effectiveBpp >= 0.05) visualFidelityScore = 92;
  else if (effectiveBpp >= 0.032) visualFidelityScore = 85;
  else if (effectiveBpp >= 0.02) visualFidelityScore = 76;
  else visualFidelityScore = Math.max(55, Math.round(50 + effectiveBpp * 1200));

  let fidelityLabel = 'Visualmente Indistinguível';
  if (visualFidelityScore >= 95) fidelityLabel = 'Visualmente Sem Perda (Estúdio)';
  else if (visualFidelityScore >= 89) fidelityLabel = 'Altíssima Nitidez (Perceptualmente Transparente)';
  else if (visualFidelityScore >= 80) fidelityLabel = 'Ótima Qualidade (Compactação Intensa)';
  else fidelityLabel = 'Compactação Extrema (Considere H.265/AV1 ou 1080p/720p)';

  let warning: string | null = null;
  if (visualFidelityScore < 80) {
    warning =
      'O tamanho alvo escolhido é muito apertado para a duração e resolução atuais. Para manter a nitidez cristalina, ative codec H.265/AV1 ou reduza a resolução para 1080p/720p.';
  }

  return {
    estimatedBytes,
    reductionPercent,
    videoBitrateKbps: videoKbps,
    audioBitrateKbps: audioKbps,
    visualFidelityScore,
    fidelityLabel,
    warning,
  };
}

function getMediabunnyOutputFormat(ext: string): OutputFormat | null {
  switch (ext) {
    case 'mp4':
      return new Mp4OutputFormat({ fastStart: 'in-memory' });
    case 'mov':
      return new MovOutputFormat({ fastStart: 'in-memory' });
    case 'webm':
      return new WebMOutputFormat();
    case 'mkv':
      return new MkvOutputFormat();
    case 'ts':
      return new MpegTsOutputFormat();
    default:
      return null;
  }
}

async function pickMediabunnyCodec(
  targetExt: string,
  preferred: VideoCompressionConfig['codec'],
  width: number,
  height: number,
  quality?: Quality
): Promise<VideoCodec | null> {
  const candidates: VideoCodec[] =
    targetExt === 'webm'
      ? preferred === 'av1'
        ? ['av1', 'vp9', 'vp8']
        : ['vp9', 'av1', 'vp8']
      : preferred === 'hevc'
        ? ['hevc', 'avc']
        : preferred === 'av1'
          ? ['av1', 'hevc', 'avc']
          : preferred === 'vp9'
            ? ['vp9', 'avc']
            : preferred === 'avc'
              ? ['avc']
              : ['avc', 'hevc', 'vp9', 'av1'];

  for (const c of candidates) {
    try {
      const ok = await canEncodeVideo(c, { width, height, quality });
      if (ok) return c;
    } catch {
      // try next
    }
  }
  return null;
}

/**
 * Main Smart Video Compression & Conversion Pipeline.
 * Automatically picks Hardware GPU WebCodecs (Mediabunny) for ultra-fast streaming on 1GB+ videos,
 * and falls back seamlessly to Multi-Thread FFmpeg.wasm (with WORKERFS) for exotic formats, GIF, audio extraction, or remux.
 */
export async function compressOrConvertVideo(
  file: File,
  meta: VideoMetadata,
  config: VideoCompressionConfig,
  onProgress?: (info: VideoCompressionProgress) => void,
  signal?: AbortSignal
): Promise<VideoCompressionResult> {
  const startedAt = performance.now();
  const targetExt = config.targetExt.toLowerCase();
  const baseName = getBaseName(file.name);
  const estimate = estimateCompression(meta, config);

  const outputFormat = getMediabunnyOutputFormat(targetExt);
  const canTryGpu =
    config.engine !== 'ffmpeg' &&
    typeof VideoEncoder !== 'undefined' &&
    typeof VideoDecoder !== 'undefined' &&
    outputFormat !== null;

  if (canTryGpu) {
    try {
      const outH = config.maxHeight > 0 ? Math.min(meta.height, config.maxHeight) : meta.height;
      const scaleRatio = meta.height > 0 ? outH / meta.height : 1;
      const outW = Math.max(2, Math.floor((meta.width * scaleRatio) / 2) * 2);
      const evenH = Math.max(2, Math.floor(outH / 2) * 2);

      const videoBitrateBps = Math.max(200_000, estimate.videoBitrateKbps * 1000);
      const videoQuality = new Quality({
        bitrate: videoBitrateBps,
        bitrateMode: 'variable',
      });

      const chosenCodec = await pickMediabunnyCodec(targetExt, config.codec, outW, evenH, videoQuality);
      if (chosenCodec) {
        onProgress?.({
          progress: 0.02,
          stage: `Inicializando Motor Turbo WebCodecs (${chosenCodec.toUpperCase()})...`,
          engineUsed: 'gpu',
          elapsedSec: 0,
          etaSec: null,
          speedX: null,
        });

        const input = new Input({
          formats: ALL_FORMATS,
          source: new BlobSource(file),
        });
        const target = new BufferTarget();
        const output = new Output({
          format: outputFormat,
          target,
        });

        try {
          const isRemux = config.preset === 'remux-lossless';
          const trimOpt =
            config.trimStart > 0 || (config.trimEnd > 0 && config.trimEnd < meta.duration)
              ? {
                  start: config.trimStart > 0 ? config.trimStart : undefined,
                  end: config.trimEnd > 0 ? config.trimEnd : undefined,
                }
              : undefined;

          const audioBitrateBps = Math.max(64_000, (estimate.audioBitrateKbps || 128) * 1000);
          const audioTargetCodec: 'aac' | 'opus' | undefined =
            targetExt === 'webm'
              ? (await canEncodeAudio('opus'))
                ? 'opus'
                : undefined
              : (await canEncodeAudio('aac'))
                ? 'aac'
                : (await canEncodeAudio('opus'))
                  ? 'opus'
                  : undefined;

          // Prefer copying compatible audio (lossless & avoids Chrome AudioEncoder failures!)
          const shouldCopyAudio =
            isRemux ||
            (config.audioMode === 'copy' && targetExt !== 'webm') ||
            (!audioTargetCodec && targetExt !== 'webm');

          const buildAudioOpt = () => {
            if (config.audioMode === 'mute') return { discard: true };
            if (shouldCopyAudio) return {};
            if (audioTargetCodec) {
              return {
                codec: audioTargetCodec,
                quality: new Quality({ bitrate: audioBitrateBps }),
                forceTranscode: targetExt === 'webm' || config.audioMode !== 'copy',
              };
            }
            return {};
          };

          const needsResize = config.maxHeight > 0 || meta.width % 2 !== 0 || meta.height % 2 !== 0;

          let conversion = await Conversion.init({
            input,
            output,
            showWarnings: false,
            trim: trimOpt,
            copy: isRemux ? { mode: 'preferred' } : { mode: 'preferred' },
            video: isRemux
              ? {}
              : {
                  codec: chosenCodec,
                  width: needsResize ? outW : undefined,
                  height: needsResize ? evenH : undefined,
                  frameRate: config.fps > 0 ? config.fps : undefined,
                  quality: videoQuality,
                  hardwareAcceleration: 'no-preference',
                  forceTranscode: true,
                },
            audio: buildAudioOpt(),
          });

          // If audio track couldn't be copied/encoded cleanly, retry letting Mediabunny auto-select audio handling
          if (!conversion.isValid) {
            const retryOutput = new Output({ format: outputFormat, target });
            conversion = await Conversion.init({
              input,
              output: retryOutput,
              showWarnings: false,
              trim: trimOpt,
              video: isRemux
                ? {}
                : {
                    codec: chosenCodec,
                    width: needsResize ? outW : undefined,
                    height: needsResize ? evenH : undefined,
                    frameRate: config.fps > 0 ? config.fps : undefined,
                    quality: videoQuality,
                    hardwareAcceleration: 'no-preference',
                    forceTranscode: true,
                  },
              audio: config.audioMode === 'mute' ? { discard: true } : {},
            });
          }

          if (!conversion.isValid) {
            throw new Error('Configuração incompatível com WebCodecs — alternando para FFmpeg Estúdio.');
          }

          const abortHandler = () => {
            conversion.cancel().catch(() => {});
          };
          signal?.addEventListener('abort', abortHandler, { once: true });

          const effectiveDur =
            config.trimEnd > 0 && config.trimEnd > config.trimStart
              ? config.trimEnd - config.trimStart
              : Math.max(1, meta.duration - config.trimStart);

          conversion.onProgress = (progress, processedTime) => {
            const elapsedSec = (performance.now() - startedAt) / 1000;
            const speedX = elapsedSec > 0.3 && processedTime > 0 ? processedTime / elapsedSec : null;
            const etaSec = progress > 0.03 ? (elapsedSec / progress) * (1 - progress) : null;
            onProgress?.({
              progress,
              stage: isRemux
                ? `Remux instantâneo sem perda (${Math.round(progress * 100)}%)...`
                : `Comprimindo via GPU (${chosenCodec.toUpperCase()} • ${Math.round(progress * 100)}%)...`,
              engineUsed: 'gpu',
              elapsedSec,
              etaSec,
              speedX: speedX ?? (elapsedSec > 0.5 ? (effectiveDur * progress) / elapsedSec : null),
            });
          };

          await conversion.execute();
          signal?.removeEventListener('abort', abortHandler);

          const buffer = target.buffer;
          if (!buffer || buffer.byteLength < 100) {
            throw new Error('Saída vazia do WebCodecs.');
          }
          const mime = FORMAT_SPECS[targetExt]?.mime || 'video/mp4';
          const blob = new Blob([buffer], { type: mime });
          const elapsedSec = (performance.now() - startedAt) / 1000;

          onProgress?.({
            progress: 1,
            stage: 'Concluído via Motor Turbo GPU!',
            engineUsed: 'gpu',
            elapsedSec,
            etaSec: 0,
            speedX: null,
          });

          return {
            blob,
            filename: `${baseName}.${targetExt}`,
            mime,
            engineUsed: 'gpu',
            codecUsed: isRemux ? 'STREAM COPY (0% perda)' : chosenCodec.toUpperCase(),
            elapsedSec,
            originalSize: file.size,
            outputSize: blob.size,
          };
        } finally {
          input.dispose();
        }
      }
    } catch (gpuErr) {
      if (signal?.aborted) throw new Error('Compressão cancelada pelo usuário.');
      if (config.engine === 'gpu') {
        throw gpuErr instanceof Error ? gpuErr : new Error(String(gpuErr));
      }
      console.warn('[ZeroLosses] GPU WebCodecs fallback -> FFmpeg.wasm:', gpuErr);
    }
  }

  // Fallback or explicit FFmpeg.wasm Estúdio Engine
  const ffmpegCodec =
    config.preset === 'remux-lossless'
      ? 'copy'
      : config.codec === 'hevc'
        ? 'h265'
        : config.codec === 'vp9'
          ? 'vp9'
          : 'h264';

  const crf = Math.round(28 - ((config.qualityPercent - 50) / 50) * 11);

  const res = await runFFmpegVideo(file, {
    targetExt,
    codec: ffmpegCodec,
    mode:
      config.preset === 'remux-lossless'
        ? 'remux'
        : config.preset === 'visually-lossless'
          ? 'visually-lossless'
          : 'target-size',
    durationSec: meta.duration,
    crf,
    targetBitrateKbps: estimate.videoBitrateKbps,
    maxHeight: config.maxHeight,
    fps: config.fps,
    audioMode: config.audioMode,
    trimStart: config.trimStart,
    trimEnd: config.trimEnd,
    signal,
    onProgress: (p) => {
      const elapsedSec = (performance.now() - startedAt) / 1000;
      const validProg = Math.max(0.03, Math.min(1, p.progress));
      const etaSec = validProg > 0.08 ? (elapsedSec / validProg) * (1 - validProg) : null;
      onProgress?.({
        progress: validProg,
        stage: p.stage,
        engineUsed: 'ffmpeg',
        elapsedSec,
        etaSec,
        speedX: p.speedX ?? null,
        log: p.log,
      });
    },
  });

  const elapsedSec = (performance.now() - startedAt) / 1000;
  const nonVideoTargets = ['mp3', 'wav', 'flac', 'm4a', 'ogg', 'opus', 'aiff', 'ac3', 'gif', 'apng', 'webp', 'png', 'jpg'];
  return {
    blob: res.blob,
    filename: res.filename,
    mime: res.mime,
    engineUsed: 'ffmpeg',
    codecUsed:
      config.preset === 'remux-lossless'
        ? 'STREAM COPY (0% perda)'
        : nonVideoTargets.includes(targetExt)
          ? targetExt.toUpperCase()
          : ffmpegCodec.toUpperCase(),
    elapsedSec,
    originalSize: file.size,
    outputSize: res.blob.size,
  };
}
