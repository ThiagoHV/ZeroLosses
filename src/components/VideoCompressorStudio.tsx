import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  Film,
  Gauge,
  Loader2,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  StopCircle,
  Terminal,
  Trash2,
  Zap,
} from 'lucide-react';
import type { EngineCapabilities } from '../engines/capabilities';
import {
  compressOrConvertVideo,
  estimateCompression,
  probeVideoMetadata,
  type VideoCompressionConfig,
  type VideoCompressionProgress,
  type VideoCompressionResult,
  type VideoMetadata,
  type VideoPresetId,
} from '../engines/videoEngine';
import { formatBytes, formatDuration } from '../types/formats';
import { getSavingsInfo, triggerDownload } from '../utils/download';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { DropZone } from './DropZone';

interface VideoCompressorStudioProps {
  capabilities: EngineCapabilities | null;
  onBytesSaved: (savedBytes: number) => void;
}

const PRESETS: {
  id: VideoPresetId;
  name: string;
  tag: string;
  desc: string;
  highlight?: boolean;
}[] = [
  {
    id: 'ultra-10x',
    name: '10× Menor (ex: 1GB → 100MB)',
    tag: 'Máxima Compressão',
    desc: 'Reduz em até 90% preservando nitidez com bitrate adaptativo VBR.',
    highlight: true,
  },
  {
    id: 'visually-lossless',
    name: 'Visualmente Sem Perda',
    tag: 'Fidelidade 98%',
    desc: 'Qualidade de estúdio indistinguível a olho nu (CRF / Quantizer).',
  },
  {
    id: 'target-mb',
    name: 'Tamanho Alvo Exato (MB)',
    tag: 'Customizado',
    desc: 'Escolha exatamente quantos MB o vídeo final deve ter.',
  },
  {
    id: 'discord-10',
    name: 'Discord (10 MB)',
    tag: 'Pronto p/ Envio',
    desc: 'Ajuste automático para caber no limite gratuito do Discord.',
  },
  {
    id: 'whatsapp-64',
    name: 'WhatsApp / Telegram (64 MB)',
    tag: 'Compartilhar',
    desc: 'Nitidez máxima para envio rápido em mensageiros.',
  },
  {
    id: 'remux-lossless',
    name: 'Remux Sem Perda Real (0%)',
    tag: 'Stream Copy',
    desc: 'Troca extensão (MKV/MOV → MP4) sem recodificar 1 único pixel!',
  },
];

const VIDEO_OUTPUT_GROUPS = [
  {
    label: 'Containers de Vídeo',
    items: ['mp4', 'webm', 'mkv', 'mov', 'avi', 'ts', 'ogv', '3gp', 'flv'],
  },
  {
    label: 'Animação de Alta Qualidade',
    items: ['gif', 'apng', 'webp'],
  },
  {
    label: 'Extrair Áudio do Vídeo',
    items: ['mp3', 'wav', 'flac', 'm4a', 'ogg', 'opus', 'aiff'],
  },
  {
    label: 'Capturar Frame (Imagem)',
    items: ['png', 'jpg'],
  },
];

export const VideoCompressorStudio: React.FC<VideoCompressorStudioProps> = ({
  capabilities,
  onBytesSaved,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<VideoMetadata | null>(null);
  const [probing, setProbing] = useState(false);

  const [config, setConfig] = useState<VideoCompressionConfig>({
    preset: 'ultra-10x',
    targetExt: 'mp4',
    engine: 'auto',
    codec: 'auto',
    targetSizeMB: 100,
    qualityPercent: 92,
    maxHeight: 0,
    fps: 0,
    audioMode: 'copy',
    trimStart: 0,
    trimEnd: 0,
  });

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [running, setRunning] = useState(false);
  const [liveElapsedSec, setLiveElapsedSec] = useState(0);
  const [progress, setProgress] = useState<VideoCompressionProgress | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [result, setResult] = useState<VideoCompressionResult | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!running) return;
    const startMs = Date.now();
    setLiveElapsedSec(0);
    const id = window.setInterval(() => {
      setLiveElapsedSec((Date.now() - startMs) / 1000);
    }, 500);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    return () => {
      if (originalUrl) URL.revokeObjectURL(originalUrl);
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [originalUrl, resultUrl]);

  const handleSelectFile = async (files: File[]) => {
    const picked = files[0];
    if (!picked) return;
    if (originalUrl) URL.revokeObjectURL(originalUrl);
    if (resultUrl) URL.revokeObjectURL(resultUrl);

    setFile(picked);
    setOriginalUrl(URL.createObjectURL(picked));
    setResult(null);
    setResultUrl(null);
    setError(null);
    setLogs([]);
    setProbing(true);

    try {
      const m = await probeVideoMetadata(picked);
      setMeta(m);
      const suggestedTarget = Math.max(2, Math.round((picked.size / (1024 * 1024)) * 0.1 * 10) / 10);
      setConfig((prev) => ({
        ...prev,
        targetSizeMB: suggestedTarget,
        trimStart: 0,
        trimEnd: 0,
      }));
    } catch {
      setMeta({
        duration: 0,
        width: 1920,
        height: 1080,
        fps: 30,
        bitrateBps: 8_000_000,
        videoCodec: 'VIDEO',
        audioCodec: 'AUTO',
        hasAudio: true,
        fileSize: picked.size,
      });
    } finally {
      setProbing(false);
    }
  };

  const estimate = useMemo(() => {
    if (!meta) return null;
    return estimateCompression(meta, config);
  }, [meta, config]);

  const isVideoOutput = ['mp4', 'webm', 'mkv', 'mov', 'avi', 'ts', 'ogv', '3gp', 'flv'].includes(
    config.targetExt
  );

  const handleStart = async () => {
    if (!file || !meta) return;
    setRunning(true);
    setError(null);
    setLogs([]);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setResult(null);
    setResultUrl(null);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const res = await compressOrConvertVideo(
        file,
        meta,
        config,
        (p) => {
          setProgress(p);
          if (p.log) {
            setLogs((prev) => [...prev.slice(-40), p.log!]);
          }
        },
        controller.signal
      );

      setResult(res);
      setResultUrl(URL.createObjectURL(res.blob));
      if (res.originalSize > res.outputSize) {
        onBytesSaved(res.originalSize - res.outputSize);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err || 'Erro inesperado ao processar o vídeo.'));
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
    setRunning(false);
    setError('Processamento cancelado.');
  };

  const resetAll = () => {
    abortRef.current?.abort();
    if (originalUrl) URL.revokeObjectURL(originalUrl);
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    setFile(null);
    setOriginalUrl(null);
    setMeta(null);
    setResult(null);
    setResultUrl(null);
    setProgress(null);
    setError(null);
    setLogs([]);
  };

  return (
    <div className="space-y-6">
      {!file ? (
        <div className="space-y-5">
          <DropZone
            onFiles={handleSelectFile}
            accept="video/*,.mkv,.mov,.avi,.wmv,.flv,.webm,.ts,.m2ts,.3gp,.ogv,.m4v,.mpg,.mpeg,.vob,.mxf,.gif"
            multiple={false}
            accentLabel="Motor Híbrido GPU WebCodecs + FFmpeg Multi-Thread"
            title="Arraste seu vídeo aqui para comprimir ou converter"
            subtitle="Suporta vídeos gigantes (1 GB, 2 GB, 5 GB+) com leitura streaming direto do disco — MP4, MOV, MKV, WebM, AVI, WMV, FLV, TS, 3GP, OGV e mais."
          />

          {/* Quick highlights strip */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white/70 dark:bg-zinc-900/40 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <Zap className="h-4 w-4" />
                Aceleração GPU Hardware
              </div>
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Usa WebCodecs direto na sua placa de vídeo para compactar vídeos de 1 GB em segundos sem travar a RAM.
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white/70 dark:bg-zinc-900/40 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <Sparkles className="h-4 w-4" />
                Fidelidade Visual de Estúdio
              </div>
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Cálculo inteligente de bitrate VBR + codecs modernos (H.265/HEVC, VP9, AV1, H.264) mantendo nitidez cristalina.
              </p>
            </div>
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800/90 bg-white/70 dark:bg-zinc-900/40 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                <Film className="h-4 w-4" />
                Remux 0% de Perda & +20 Saídas
              </div>
              <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                Troque MKV/MOV para MP4 instantaneamente sem recodificar, ou gere GIF HD 2-pass, WebM, MP3, WAV e FLAC.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* File Metadata Header Card */}
          <div className="flex flex-col gap-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4 min-w-0">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/25">
                <Film className="h-6 w-6" />
              </div>
              <div className="min-w-0">
                <h3 className="truncate font-semibold text-zinc-900 dark:text-zinc-100">{file.name}</h3>
                {probing ? (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-zinc-500">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Analisando streams de vídeo e áudio...
                  </p>
                ) : meta ? (
                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                    <span className="font-semibold text-zinc-800 dark:text-zinc-200">{formatBytes(meta.fileSize)}</span>
                    <span>•</span>
                    <span>
                      {meta.width}×{meta.height}
                    </span>
                    <span>•</span>
                    <span>{Math.round(meta.fps)} FPS</span>
                    {meta.duration > 0 && (
                      <>
                        <span>•</span>
                        <span>{formatDuration(meta.duration)}</span>
                      </>
                    )}
                    <span>•</span>
                    <span>{(meta.bitrateBps / 1_000_000).toFixed(1)} Mbps</span>
                    <span>•</span>
                    <span className="uppercase text-emerald-600 dark:text-emerald-400">{meta.videoCodec}</span>
                  </div>
                ) : null}
              </div>
            </div>

            <button
              type="button"
              disabled={running}
              onClick={resetAll}
              className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-xl border border-zinc-200 dark:border-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-red-500/40 hover:text-red-500 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Trocar Vídeo
            </button>
          </div>

          {/* Preset Selection Grid */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                1. Escolha o Perfil de Compressão / Qualidade
              </h4>
              <span className="text-xs text-zinc-500 dark:text-zinc-400">
                {capabilities?.webCodecsSupported ? 'GPU WebCodecs Disponível' : 'FFmpeg WASM Ativo'}
              </span>
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {PRESETS.map((p) => {
                const active = config.preset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    disabled={running}
                    onClick={() =>
                      setConfig((prev) => ({
                        ...prev,
                        preset: p.id,
                        audioMode: p.id === 'remux-lossless' ? 'copy' : prev.audioMode,
                      }))
                    }
                    className={`group relative rounded-xl border p-3.5 text-left transition-all ${
                      active
                        ? 'border-emerald-500 bg-emerald-500/10 shadow-[0_0_24px_rgba(16,185,129,0.12)]'
                        : 'border-zinc-200 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/40 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{p.name}</span>
                      <span
                        className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          active
                            ? 'bg-emerald-500 text-zinc-950'
                            : p.highlight
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {p.tag}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">{p.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preset-specific fine controls + Output Format */}
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Left controls */}
            <div className="space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 lg:col-span-7">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Formato de Saída
                  </label>
                  <select
                    value={config.targetExt}
                    disabled={running}
                    onChange={(e) => setConfig((prev) => ({ ...prev, targetExt: e.target.value }))}
                    className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2.5 text-sm font-mono font-medium text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-500"
                  >
                    {VIDEO_OUTPUT_GROUPS.map((g) => (
                      <optgroup key={g.label} label={g.label}>
                        {g.items.map((ext) => (
                          <option key={ext} value={ext}>
                            .{ext.toUpperCase()}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Codec de Vídeo (Eficiência)
                  </label>
                  <select
                    value={config.codec}
                    disabled={running || !isVideoOutput || config.preset === 'remux-lossless'}
                    onChange={(e) =>
                      setConfig((prev) => ({
                        ...prev,
                        codec: e.target.value as VideoCompressionConfig['codec'],
                      }))
                    }
                    className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-500 disabled:opacity-50"
                  >
                    <option value="auto">Automático (Melhor compatibilidade + GPU)</option>
                    <option value="avc">H.264 / AVC (Universal em tudo)</option>
                    <option value="hevc">H.265 / HEVC (Até 45% menor mesma nitidez)</option>
                    <option value="vp9">VP9 (Ótimo para WebM)</option>
                    <option value="av1">AV1 (Máxima eficiência — Nova Geração)</option>
                  </select>
                </div>
              </div>

              {/* Target size slider when target-mb */}
              {config.preset === 'target-mb' && isVideoOutput && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <label className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Tamanho Alvo Desejado (MB)
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="number"
                        min={1}
                        max={Math.max(5000, Math.round((file.size / (1024 * 1024)) * 1.2))}
                        step={1}
                        value={config.targetSizeMB}
                        disabled={running}
                        onChange={(e) =>
                          setConfig((prev) => ({
                            ...prev,
                            targetSizeMB: Math.max(1, Number(e.target.value) || 1),
                          }))
                        }
                        className="w-24 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-2.5 py-1 text-right font-mono text-sm font-bold text-emerald-600 dark:text-emerald-400 outline-none focus:border-emerald-500"
                      />
                      <span className="font-mono text-xs text-zinc-500">MB</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    className="studio-range mt-3 w-full"
                    min={1}
                    max={Math.max(20, Math.round(file.size / (1024 * 1024)))}
                    value={Math.min(Math.max(1, config.targetSizeMB), Math.max(20, Math.round(file.size / (1024 * 1024))))}
                    disabled={running}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, targetSizeMB: Number(e.target.value) }))
                    }
                  />
                </div>
              )}

              {/* Visually lossless slider */}
              {config.preset === 'visually-lossless' && isVideoOutput && (
                <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/60 p-4">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                      Nível de Fidelidade Perceptual
                    </label>
                    <span className="font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {config.qualityPercent}% (
                      {config.qualityPercent >= 90
                        ? 'Visualmente Sem Perda'
                        : config.qualityPercent >= 78
                          ? 'Alta Nitidez'
                          : 'Compactação Forte'}
                      )
                    </span>
                  </div>
                  <input
                    type="range"
                    className="studio-range mt-3 w-full"
                    min={50}
                    max={100}
                    value={config.qualityPercent}
                    disabled={running}
                    onChange={(e) =>
                      setConfig((prev) => ({ ...prev, qualityPercent: Number(e.target.value) }))
                    }
                  />
                </div>
              )}

              {/* Toggle Advanced Options */}
              <button
                type="button"
                onClick={() => setShowAdvanced((s) => !s)}
                className="flex w-full items-center justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-emerald-500/40"
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-500" />
                  Controles Avançados (Resolução, FPS, Áudio, Motor GPU/FFmpeg, Corte)
                </span>
                <span>{showAdvanced ? 'Ocultar' : 'Expandir'}</span>
              </button>

              {showAdvanced && (
                <div className="grid gap-3 pt-1 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-500">Motor de Processamento</label>
                    <select
                      value={config.engine}
                      disabled={running}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          engine: e.target.value as VideoCompressionConfig['engine'],
                        }))
                      }
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="auto">Automático (GPU Turbo → FFmpeg Fallback)</option>
                      <option value="gpu">Forçar GPU WebCodecs (Ultrarrápido)</option>
                      <option value="ffmpeg">Forçar FFmpeg.wasm Estúdio (CRF Preciso)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-500">Resolução Máxima</label>
                    <select
                      value={config.maxHeight}
                      disabled={running}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, maxHeight: Number(e.target.value) }))
                      }
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      <option value={0}>Manter Original ({meta ? `${meta.width}×${meta.height}` : 'Native'})</option>
                      <option value={2160}>4K Ultra HD (2160p)</option>
                      <option value={1440}>2K QHD (1440p)</option>
                      <option value={1080}>Full HD (1080p)</option>
                      <option value={720}>HD (720p)</option>
                      <option value={480}>SD (480p)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-500">Taxa de Quadros (FPS)</label>
                    <select
                      value={config.fps}
                      disabled={running}
                      onChange={(e) => setConfig((prev) => ({ ...prev, fps: Number(e.target.value) }))}
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      <option value={0}>Manter Original ({meta ? `${Math.round(meta.fps)} FPS` : 'Auto'})</option>
                      <option value={60}>60 FPS</option>
                      <option value={30}>30 FPS</option>
                      <option value={24}>24 FPS (Cinema)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-500">Faixa de Áudio</label>
                    <select
                      value={config.audioMode}
                      disabled={running}
                      onChange={(e) =>
                        setConfig((prev) => ({
                          ...prev,
                          audioMode: e.target.value as VideoCompressionConfig['audioMode'],
                        }))
                      }
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      <option value="copy">Manter Original (Sem Perda / Copy)</option>
                      <option value="320k">320 kbps (Máxima Fidelidade)</option>
                      <option value="192k">192 kbps (Estúdio)</option>
                      <option value="128k">128 kbps (Transparente — Recomendado)</option>
                      <option value="96k">96 kbps (Econômico)</option>
                      <option value="mute">Remover Áudio (Mudo)</option>
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                      Cortar Início (segundos)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={config.trimStart}
                      disabled={running}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, trimStart: Math.max(0, Number(e.target.value) || 0) }))
                      }
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-500">
                      Cortar Fim (0 = vídeo inteiro)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={0.5}
                      value={config.trimEnd}
                      disabled={running}
                      onChange={(e) =>
                        setConfig((prev) => ({ ...prev, trimEnd: Math.max(0, Number(e.target.value) || 0) }))
                      }
                      className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Right: Live Telemetry & Action Panel */}
            <div className="flex flex-col justify-between space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 lg:col-span-5">
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    <Gauge className="h-3.5 w-3.5 text-emerald-500" />
                    Previsão em Tempo Real
                  </span>
                  <span className="rounded-md bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 font-mono text-[11px] font-semibold uppercase text-zinc-700 dark:text-zinc-300">
                    .{config.targetExt}
                  </span>
                </div>

                {estimate && isVideoOutput ? (
                  <>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3">
                        <div className="text-[11px] text-zinc-500">Tamanho Estimado</div>
                        <div className="mt-1 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                          {formatBytes(estimate.estimatedBytes)}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500">
                          {estimate.reductionPercent > 0 ? `-${estimate.reductionPercent}% menor` : 'Tamanho similar'}
                        </div>
                      </div>

                      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3">
                        <div className="text-[11px] text-zinc-500">Bitrate Calculado</div>
                        <div className="mt-1 font-mono text-lg font-bold text-zinc-900 dark:text-zinc-100">
                          {estimate.videoBitrateKbps >= 1000
                            ? `${(estimate.videoBitrateKbps / 1000).toFixed(1)} Mbps`
                            : `${estimate.videoBitrateKbps} kbps`}
                        </div>
                        <div className="text-[11px] font-mono text-zinc-500">
                          Áudio: {estimate.audioBitrateKbps > 0 ? `${estimate.audioBitrateKbps} kbps` : 'Mudo'}
                        </div>
                      </div>
                    </div>

                    {/* Visual Fidelity Meter */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-zinc-500 dark:text-zinc-400">Índice de Fidelidade Visual</span>
                        <span
                          className={`font-mono font-bold ${
                            estimate.visualFidelityScore >= 90
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : estimate.visualFidelityScore >= 80
                                ? 'text-amber-500'
                                : 'text-orange-500'
                          }`}
                        >
                          {estimate.visualFidelityScore}%
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${
                            estimate.visualFidelityScore >= 90
                              ? 'bg-emerald-500'
                              : estimate.visualFidelityScore >= 80
                                ? 'bg-amber-400'
                                : 'bg-orange-500'
                          }`}
                          style={{ width: `${estimate.visualFidelityScore}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{estimate.fidelityLabel}</p>
                    </div>

                    {estimate.warning && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
                        <span>{estimate.warning}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-4 text-xs text-zinc-600 dark:text-zinc-400">
                    Modo de exportação <strong className="uppercase text-emerald-500">.{config.targetExt}</strong> selecionado.
                    Processamento de alta precisão via motor FFmpeg Multi-Thread.
                  </div>
                )}
              </div>

              {/* Action CTA */}
              <div className="space-y-2.5 pt-2">
                {!running ? (
                  <button
                    type="button"
                    onClick={handleStart}
                    disabled={probing}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-5 py-3.5 text-sm font-bold text-zinc-950 shadow-[0_0_28px_rgba(16,185,129,0.3)] transition hover:bg-emerald-400 active:scale-[0.99] disabled:opacity-50"
                  >
                    <Zap className="h-4 w-4" />
                    {config.preset === 'remux-lossless'
                      ? `Remux Instantâneo → .${config.targetExt.toUpperCase()}`
                      : `Comprimir & Converter → .${config.targetExt.toUpperCase()}`}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleCancel}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-5 py-3.5 text-sm font-bold text-red-500 transition hover:bg-red-500/20"
                  >
                    <StopCircle className="h-4 w-4" />
                    Cancelar Processamento
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Live Progress Bar HUD */}
          {running && progress && (
            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{progress.stage}</span>
                </div>
                <div className="flex items-center gap-2 font-mono text-xs">
                  <span className="inline-flex items-center gap-1 rounded-md bg-zinc-900/10 dark:bg-zinc-900 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
                    <Cpu className="h-3 w-3" />
                    {progress.engineUsed === 'gpu' ? 'GPU WebCodecs' : 'FFmpeg WASM'}
                  </span>
                  {progress.speedX && progress.speedX > 0.1 && (
                    <span className="text-zinc-600 dark:text-zinc-300">{progress.speedX.toFixed(1)}×</span>
                  )}
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">
                    {Math.round(progress.progress * 100)}%
                  </span>
                </div>
              </div>

              <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-300 transition-all duration-200"
                  style={{ width: `${Math.max(3, Math.round(progress.progress * 100))}%` }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between text-xs font-mono text-zinc-500">
                <span>Decorrido: {formatDuration(Math.max(liveElapsedSec, progress.elapsedSec))}</span>
                {progress.etaSec !== null && <span>Restante aprox.: {formatDuration(progress.etaSec)}</span>}
                {logs.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowLogs((v) => !v)}
                    className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline"
                  >
                    <Terminal className="h-3 w-3" />
                    {showLogs ? 'Ocultar Log' : 'Ver Console'}
                  </button>
                )}
              </div>

              {showLogs && logs.length > 0 && (
                <pre className="max-h-36 overflow-y-auto rounded-xl bg-zinc-950 p-3 font-mono text-[11px] text-emerald-300/90 border border-zinc-800">
                  {logs.slice(-15).join('\n')}
                </pre>
              )}
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="flex items-start gap-3 rounded-2xl border border-red-500/35 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-500" />
              <div>
                <div className="font-semibold">Não foi possível concluir a operação</div>
                <p className="mt-0.5 text-xs opacity-90">{error}</p>
              </div>
            </div>
          )}

          {/* Completed Result Showcase + Before/After Comparator */}
          {result && resultUrl && (
            <div className="space-y-5 rounded-2xl border border-emerald-500/40 bg-white dark:bg-zinc-900/70 p-6 shadow-[0_0_40px_rgba(16,185,129,0.08)]">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-500" />
                  <div>
                    <h4 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
                      Processamento Concluído — {result.filename}
                    </h4>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-xs">
                      <span className="text-zinc-500">{formatBytes(result.originalSize)}</span>
                      <span className="text-zinc-400">→</span>
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {formatBytes(result.outputSize)}
                      </span>
                      <span
                        className={`rounded-md px-2 py-0.5 font-semibold ${
                          getSavingsInfo(result.originalSize, result.outputSize).isSmaller
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {getSavingsInfo(result.originalSize, result.outputSize).label}
                      </span>
                      <span className="text-zinc-500">
                        • {result.engineUsed === 'gpu' ? 'GPU Turbo' : 'FFmpeg'} ({result.codecUsed}) •{' '}
                        {result.elapsedSec.toFixed(1)}s
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => triggerDownload(result.blob, result.filename)}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400 shadow-lg shadow-emerald-500/20"
                  >
                    <Download className="h-4 w-4" />
                    Baixar Arquivo
                  </button>
                  <button
                    type="button"
                    onClick={handleStart}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:border-emerald-500/50"
                    title="Reprocessar com novos ajustes"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Preview / Comparator */}
              {result.mime.startsWith('video/') && originalUrl && (
                <BeforeAfterSlider
                  type="video"
                  originalUrl={originalUrl}
                  processedUrl={resultUrl}
                  originalSize={result.originalSize}
                  processedSize={result.outputSize}
                  originalLabel="Vídeo Original"
                  processedLabel={`ZeroLosses (${result.codecUsed})`}
                />
              )}
              {result.mime.startsWith('audio/') && (
                <audio controls src={resultUrl} className="w-full" />
              )}
              {result.mime.startsWith('image/') && (
                <div className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 p-2">
                  <img src={resultUrl} alt={result.filename} className="mx-auto max-h-96 rounded-lg object-contain" />
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
