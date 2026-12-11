import React, { useMemo, useState } from 'react';
import {
  Archive,
  ArrowRight,
  CheckCircle2,
  Download,
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Film,
  Loader2,
  Play,
  Sliders,
  Trash2,
  XCircle,
} from 'lucide-react';
import { convertAnyFile } from '../engines/universalRouter';
import {
  FORMAT_SPECS,
  detectCategory,
  formatBytes,
  getDefaultTarget,
  getFileExtension,
  getTargetFormats,
  type FormatCategory,
} from '../types/formats';
import { downloadMultipleAsZip, getSavingsInfo, triggerDownload } from '../utils/download';
import { DropZone } from './DropZone';

interface QueueItem {
  id: string;
  file: File;
  inExt: string;
  category: FormatCategory;
  targetExt: string;
  availableTargets: string[];
  status: 'idle' | 'processing' | 'done' | 'error';
  progress: number;
  stage: string;
  resultBlob?: Blob;
  resultFilename?: string;
  extraNote?: string;
  error?: string;
}

interface UniversalConverterStudioProps {
  onBytesSaved: (bytes: number) => void;
}

function CategoryIcon({ cat }: { cat: FormatCategory }) {
  const cls = 'h-4 w-4';
  switch (cat) {
    case 'video':
      return <Film className={cls} />;
    case 'audio':
      return <FileAudio className={cls} />;
    case 'image':
      return <FileImage className={cls} />;
    case 'pdf':
    case 'document':
      return <FileText className={cls} />;
    case 'spreadsheet':
      return <FileSpreadsheet className={cls} />;
    case 'data':
      return <FileCode2 className={cls} />;
    case 'archive':
      return <FileArchive className={cls} />;
  }
}

export const UniversalConverterStudio: React.FC<UniversalConverterStudioProps> = ({ onBytesSaved }) => {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [quality, setQuality] = useState(95);
  const [lossless, setLossless] = useState(true);
  const [pdfDpi, setPdfDpi] = useState(300);
  const [audioBitrate, setAudioBitrate] = useState<'320k' | '256k' | '192k' | '128k'>('320k');
  const [isConvertingBatch, setIsConvertingBatch] = useState(false);

  const addFiles = (files: File[]) => {
    const newItems: QueueItem[] = files.map((file) => {
      const inExt = getFileExtension(file.name) || 'txt';
      const category = detectCategory(inExt, file.type);
      const availableTargets = getTargetFormats(inExt);
      const targetExt = getDefaultTarget(inExt);
      return {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        file,
        inExt,
        category,
        targetExt,
        availableTargets,
        status: 'idle',
        progress: 0,
        stage: 'Pronto',
      };
    });
    setItems((prev) => [...prev, ...newItems]);
  };

  const updateItem = (id: string, patch: Partial<QueueItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const convertOne = async (item: QueueItem) => {
    updateItem(item.id, { status: 'processing', progress: 0.05, stage: 'Iniciando...', error: undefined });
    try {
      const res = await convertAnyFile(item.file, {
        targetExt: item.targetExt,
        quality,
        lossless,
        dpi: pdfDpi,
        audioBitrate,
        onProgress: (p, stage) => {
          updateItem(item.id, { progress: p, stage });
        },
      });
      if (item.file.size > res.blob.size) {
        onBytesSaved(item.file.size - res.blob.size);
      }
      updateItem(item.id, {
        status: 'done',
        progress: 1,
        stage: 'Concluído',
        resultBlob: res.blob,
        resultFilename: res.filename,
        extraNote: res.extraNote,
      });
    } catch (err) {
      updateItem(item.id, {
        status: 'error',
        progress: 0,
        stage: 'Erro',
        error: err instanceof Error ? err.message : 'Falha na conversão.',
      });
    }
  };

  const convertAll = async () => {
    setIsConvertingBatch(true);
    try {
      const pending = items.filter((it) => it.status === 'idle' || it.status === 'error');
      for (const item of pending) {
        await convertOne(item);
      }
    } finally {
      setIsConvertingBatch(false);
    }
  };

  const doneItems = useMemo(() => items.filter((i) => i.status === 'done' && i.resultBlob), [items]);
  const pendingCount = useMemo(
    () => items.filter((i) => i.status === 'idle' || i.status === 'error').length,
    [items]
  );

  // Common target options across currently loaded files for "Aplicar a todos"
  const commonQuickTargets = useMemo(() => {
    const freq = new Map<string, number>();
    for (const it of items) {
      for (const t of it.availableTargets) {
        freq.set(t, (freq.get(t) ?? 0) + 1);
      }
    }
    return Array.from(freq.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([ext]) => ext);
  }, [items]);

  const applyTargetToCompatible = (ext: string) => {
    setItems((prev) =>
      prev.map((it) =>
        it.availableTargets.includes(ext) && it.status !== 'processing'
          ? { ...it, targetExt: ext, status: 'idle', resultBlob: undefined }
          : it
      )
    );
  };

  return (
    <div className="space-y-6">
      <DropZone
        onFiles={addFiles}
        multiple
        compact={items.length > 0}
        accentLabel="350+ Combinações Reais • Lote Ilimitado"
        title={
          items.length > 0
            ? 'Adicionar mais arquivos à fila ilimitada'
            : 'Solte QUALQUER arquivo aqui (PDF, PNG, MP4, DOCX, XLSX, MP3, JSON, ZIP...)'
        }
        subtitle="Misture quantos arquivos e formatos quiser ao mesmo tempo. Detecção automática + conversão em lote com download em .ZIP."
      />

      {items.length > 0 && (
        <>
          {/* Studio Global Settings Bar */}
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-4">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  <Sliders className="h-3.5 w-3.5 text-emerald-500" />
                  Qualidade Global:
                </span>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={lossless}
                    onChange={(e) => setLossless(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500 rounded"
                  />
                  Modo Lossless / Fidelidade Máxima
                </label>

                {!lossless && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-zinc-500">Qualidade:</span>
                    <input
                      type="range"
                      min={60}
                      max={100}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="studio-range w-24"
                    />
                    <span className="font-mono text-xs font-semibold text-emerald-500">{quality}%</span>
                  </div>
                )}

                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-zinc-500">PDF DPI:</span>
                  <select
                    value={pdfDpi}
                    onChange={(e) => setPdfDpi(Number(e.target.value))}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                  >
                    <option value={150}>150 DPI</option>
                    <option value={200}>200 DPI</option>
                    <option value={300}>300 DPI (Gráfica)</option>
                    <option value={600}>600 DPI (Ultra)</option>
                  </select>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-zinc-500">Áudio:</span>
                  <select
                    value={audioBitrate}
                    onChange={(e) => setAudioBitrate(e.target.value as '320k' | '256k' | '192k' | '128k')}
                    className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-1 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="320k">320 kbps</option>
                    <option value="256k">256 kbps</option>
                    <option value="192k">192 kbps</option>
                    <option value="128k">128 kbps</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {doneItems.length >= 2 && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadMultipleAsZip(
                        doneItems.map((d) => ({ blob: d.resultBlob!, filename: d.resultFilename! })),
                        `zerolosses-lote-${doneItems.length}.zip`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                  >
                    <Archive className="h-3.5 w-3.5" />
                    Baixar Tudo ({doneItems.length}) em .ZIP
                  </button>
                )}

                <button
                  type="button"
                  disabled={isConvertingBatch || pendingCount === 0}
                  onClick={convertAll}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 disabled:opacity-50"
                >
                  {isConvertingBatch ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  Converter Todos ({pendingCount})
                </button>

                <button
                  type="button"
                  disabled={isConvertingBatch}
                  onClick={() => setItems([])}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2 text-zinc-500 hover:border-red-500/40 hover:text-red-500 disabled:opacity-40"
                  title="Limpar fila"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Quick apply-to-all chips */}
            {items.length > 1 && commonQuickTargets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-200 dark:border-zinc-800/80 pt-3">
                <span className="mr-1 text-[11px] font-medium text-zinc-500">Aplicar a todos compatíveis:</span>
                {commonQuickTargets.map((ext) => (
                  <button
                    key={ext}
                    type="button"
                    onClick={() => applyTargetToCompatible(ext)}
                    className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2 py-0.5 font-mono text-[11px] uppercase text-zinc-700 dark:text-zinc-300 hover:border-emerald-500 hover:text-emerald-500"
                  >
                    .{ext}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Queue Cards */}
          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-4 transition hover:border-zinc-300 dark:hover:border-zinc-700"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-emerald-600 dark:text-emerald-400">
                      <CategoryIcon cat={item.category} />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.file.name}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-500">
                        <span className="uppercase">{item.inExt}</span>
                        <span>•</span>
                        <span>{formatBytes(item.file.size)}</span>
                        {item.status === 'done' && item.resultBlob && (
                          <>
                            <span>→</span>
                            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                              {formatBytes(item.resultBlob.size)}
                            </span>
                            <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 text-emerald-600 dark:text-emerald-400">
                              {getSavingsInfo(item.file.size, item.resultBlob.size).label}
                            </span>
                            {item.extraNote && <span className="text-zinc-400">({item.extraNote})</span>}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Target selector + actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5">
                      <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                      <select
                        value={item.targetExt}
                        disabled={item.status === 'processing'}
                        onChange={(e) =>
                          updateItem(item.id, {
                            targetExt: e.target.value,
                            status: 'idle',
                            resultBlob: undefined,
                            error: undefined,
                          })
                        }
                        className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5 font-mono text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300 outline-none focus:border-emerald-500"
                      >
                        {item.availableTargets.map((ext) => (
                          <option key={ext} value={ext}>
                            .{ext.toUpperCase()} — {FORMAT_SPECS[ext]?.description || ext}
                          </option>
                        ))}
                      </select>
                    </div>

                    {item.status === 'idle' || item.status === 'error' ? (
                      <button
                        type="button"
                        onClick={() => convertOne(item)}
                        className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500 hover:text-zinc-950 transition"
                      >
                        Converter
                      </button>
                    ) : item.status === 'processing' ? (
                      <span className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 px-3 py-1.5 text-xs font-mono text-zinc-600 dark:text-zinc-300">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-500" />
                        {Math.round(item.progress * 100)}%
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => triggerDownload(item.resultBlob!, item.resultFilename!)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Baixar
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={item.status === 'processing'}
                      onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      className="rounded-lg p-1.5 text-zinc-400 hover:text-red-500 disabled:opacity-30"
                      title="Remover"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {item.status === 'processing' && (
                  <div className="mt-3 space-y-1">
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <div
                        className="h-full rounded-full bg-emerald-500 transition-all duration-200"
                        style={{ width: `${Math.max(5, Math.round(item.progress * 100))}%` }}
                      />
                    </div>
                    <div className="text-[11px] text-zinc-500">{item.stage}</div>
                  </div>
                )}

                {item.status === 'done' && (
                  <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Pronto: <span className="font-mono">{item.resultFilename}</span>
                  </div>
                )}

                {item.status === 'error' && item.error && (
                  <div className="mt-2 flex items-center gap-1.5 text-xs text-red-500">
                    <XCircle className="h-3.5 w-3.5 shrink-0" />
                    <span>{item.error}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
};
