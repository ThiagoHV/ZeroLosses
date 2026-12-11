import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Download,
  Eye,
  Image as ImageIcon,
  Loader2,
  Play,
  Trash2,
} from 'lucide-react';
import { convertImage } from '../engines/imageEngine';
import { formatBytes } from '../types/formats';
import { downloadMultipleAsZip, getSavingsInfo, triggerDownload } from '../utils/download';
import { BeforeAfterSlider } from './BeforeAfterSlider';
import { DropZone } from './DropZone';

interface ImgQueueItem {
  id: string;
  file: File;
  origUrl: string;
  status: 'idle' | 'processing' | 'done' | 'error';
  resultBlob?: Blob;
  resultUrl?: string;
  resultFilename?: string;
  dims?: string;
  error?: string;
}

interface ImageStudioProps {
  onBytesSaved: (bytes: number) => void;
}

const IMAGE_TARGETS = [
  { ext: 'webp', label: 'WebP', hint: 'Ultra-leve' },
  { ext: 'png', label: 'PNG', hint: 'Lossless' },
  { ext: 'jpg', label: 'JPG', hint: 'Universal' },
  { ext: 'avif', label: 'AVIF', hint: 'AV1 Next-Gen' },
  { ext: 'pdf', label: 'PDF', hint: 'Documento' },
  { ext: 'ico', label: 'ICO', hint: 'Favicon 6×' },
  { ext: 'tiff', label: 'TIFF', hint: 'Gráfica' },
  { ext: 'bmp', label: 'BMP', hint: 'Bitmap' },
  { ext: 'gif', label: 'GIF', hint: 'Paleta 256' },
  { ext: 'svg', label: 'SVG', hint: 'Wrapper Vetor' },
  { ext: 'base64', label: 'Base64', hint: 'Data URI' },
];

export const ImageStudio: React.FC<ImageStudioProps> = ({ onBytesSaved }) => {
  const [items, setItems] = useState<ImgQueueItem[]>([]);
  const [targetExt, setTargetExt] = useState('webp');
  const [lossless, setLossless] = useState(false);
  const [quality, setQuality] = useState(92);
  const [maxWidth, setMaxWidth] = useState(0);
  const [bgColor, setBgColor] = useState('#ffffff');
  const [svgScale, setSvgScale] = useState(2);
  const [busy, setBusy] = useState(false);
  const [compareItemId, setCompareItemId] = useState<string | null>(null);

  const addFiles = (files: File[]) => {
    const mapped: ImgQueueItem[] = files.map((file) => ({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file,
      origUrl: URL.createObjectURL(file),
      status: 'idle',
    }));
    setItems((prev) => [...prev, ...mapped]);
  };

  const processAll = async () => {
    setBusy(true);
    try {
      for (const item of items) {
        setItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', error: undefined } : x))
        );
        try {
          const res = await convertImage(item.file, {
            targetExt,
            quality,
            lossless,
            maxWidth: maxWidth > 0 ? maxWidth : undefined,
            backgroundColor: bgColor,
            svgScale,
          });
          if (item.file.size > res.blob.size) {
            onBytesSaved(item.file.size - res.blob.size);
          }
          const resultUrl = res.mime.startsWith('image/') ? URL.createObjectURL(res.blob) : undefined;
          setItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? {
                    ...x,
                    status: 'done',
                    resultBlob: res.blob,
                    resultUrl,
                    resultFilename: res.filename,
                    dims: `${res.width}×${res.height}`,
                  }
                : x
            )
          );
          if (resultUrl && !compareItemId) {
            setCompareItemId(item.id);
          }
        } catch (err) {
          setItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? { ...x, status: 'error', error: err instanceof Error ? err.message : 'Erro' }
                : x
            )
          );
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const doneItems = items.filter((i) => i.status === 'done' && i.resultBlob);
  const comparedItem = items.find((i) => i.id === compareItemId && i.resultUrl);

  return (
    <div className="space-y-6">
      <DropZone
        onFiles={addFiles}
        accept="image/*,.heic,.heif,.tiff,.tif,.svg,.bmp,.ico,.avif,.webp,.jfif"
        multiple
        compact={items.length > 0}
        accentLabel="PNG • JPG • WebP • AVIF • HEIC • TIFF • SVG • ICO • BMP • PDF"
        title="Arraste imagens ilimitadas para comprimir ou converter sem perder nitidez"
        subtitle="Suporta fotos HEIC do iPhone, TIFF de gráfica, SVG em até 4× de escala e geração de Favicon .ICO multi-resolução."
      />

      {items.length > 0 && (
        <>
          <div className="space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
            <div>
              <label className="mb-2 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Formato de Saída
              </label>
              <div className="flex flex-wrap gap-2">
                {IMAGE_TARGETS.map((t) => (
                  <button
                    key={t.ext}
                    type="button"
                    onClick={() => setTargetExt(t.ext)}
                    className={`rounded-xl border px-3 py-1.5 text-left transition ${
                      targetExt === t.ext
                        ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold">{t.label}</div>
                    <div className="text-[10px] opacity-75">{t.hint}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-4 pt-1">
              <div className="space-y-1.5">
                <label className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={lossless}
                    onChange={(e) => setLossless(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  Qualidade Máxima (100%)
                </label>
                {!lossless && (
                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={40}
                      max={100}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="studio-range flex-1"
                    />
                    <span className="font-mono text-xs font-bold text-emerald-500">{quality}%</span>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs text-zinc-500">Largura Máx. (0 = original)</label>
                <input
                  type="number"
                  min={0}
                  step={100}
                  value={maxWidth}
                  onChange={(e) => setMaxWidth(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs text-zinc-500">Escala SVG (Raster)</label>
                <select
                  value={svgScale}
                  onChange={(e) => setSvgScale(Number(e.target.value))}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                >
                  <option value={1}>1× (Nativo)</option>
                  <option value={2}>2× (Retina HD)</option>
                  <option value={4}>4× (Ultra 4K)</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs text-zinc-500">Fundo p/ JPG (Transparência)</label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                    className="h-9 w-12 cursor-pointer rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent"
                  />
                  <span className="font-mono text-xs text-zinc-500">{bgColor}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <span className="text-xs text-zinc-500">{items.length} imagem(ns) na fila</span>
              <div className="flex items-center gap-2">
                {doneItems.length >= 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadMultipleAsZip(
                        doneItems.map((d) => ({ blob: d.resultBlob!, filename: d.resultFilename! })),
                        `zerolosses-imagens-${targetExt}.zip`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Baixar Tudo (.ZIP)
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={processAll}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Play className="h-3.5 w-3.5" />}
                  Converter Todas → .{targetExt.toUpperCase()}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setItems([]);
                    setCompareItemId(null);
                  }}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2 text-zinc-500 hover:text-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Interactive Before / After Visual Comparator */}
          {comparedItem && comparedItem.resultUrl && comparedItem.resultBlob && (
            <div className="rounded-2xl border border-emerald-500/35 bg-white dark:bg-zinc-900/60 p-5">
              <BeforeAfterSlider
                type="image"
                originalUrl={comparedItem.origUrl}
                processedUrl={comparedItem.resultUrl}
                originalSize={comparedItem.file.size}
                processedSize={comparedItem.resultBlob.size}
                originalLabel="Original"
                processedLabel={`Convertido (.${targetExt.toUpperCase()})`}
              />
            </div>
          )}

          {/* Image List */}
          <div className="grid gap-3 sm:grid-cols-2">
            {items.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-3.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-950 flex items-center justify-center">
                    <ImageIcon className="h-5 w-5 text-zinc-600 hidden" />
                    <img src={item.resultUrl || item.origUrl} alt={item.file.name} className="h-full w-full object-cover" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {item.resultFilename || item.file.name}
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-zinc-500">
                      {formatBytes(item.file.size)}
                      {item.resultBlob && (
                        <>
                          {' → '}
                          <span className="font-bold text-emerald-500">{formatBytes(item.resultBlob.size)}</span>
                          <span className="ml-1.5 text-[10px] text-emerald-600 dark:text-emerald-400">
                            ({getSavingsInfo(item.file.size, item.resultBlob.size).label})
                          </span>
                        </>
                      )}
                    </div>
                    {item.error && <div className="text-[11px] text-red-500">{item.error}</div>}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {item.status === 'processing' && <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />}
                  {item.status === 'done' && item.resultBlob && (
                    <>
                      {item.resultUrl && (
                        <button
                          type="button"
                          onClick={() => setCompareItemId(item.id)}
                          className="rounded-lg border border-zinc-200 dark:border-zinc-800 p-1.5 text-zinc-600 dark:text-zinc-300 hover:border-emerald-500 hover:text-emerald-500"
                          title="Comparar Antes vs Depois"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => triggerDownload(item.resultBlob!, item.resultFilename!)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                  {item.status === 'done' && <CheckCircle2 className="h-4 w-4 text-emerald-500 hidden sm:block" />}
                  <button
                    type="button"
                    onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                    className="rounded-lg p-1.5 text-zinc-400 hover:text-red-500"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
