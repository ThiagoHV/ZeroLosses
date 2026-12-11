import React, { useMemo, useState } from 'react';
import { ArrowRight, Search, X } from 'lucide-react';
import {
  CONVERSION_MATRIX,
  FORMAT_SPECS,
  detectCategory,
  getTotalConversionPairs,
  type FormatCategory,
} from '../types/formats';

interface FormatMatrixModalProps {
  open: boolean;
  onClose: () => void;
  onJumpCategory: (cat: FormatCategory) => void;
}

const CATEGORY_LABELS: Record<FormatCategory, string> = {
  video: 'Vídeos',
  audio: 'Áudios',
  image: 'Imagens',
  pdf: 'PDF',
  document: 'Documentos',
  spreadsheet: 'Planilhas',
  data: 'Dados & Código',
  archive: 'Compactados',
};

export const FormatMatrixModal: React.FC<FormatMatrixModalProps> = ({ open, onClose, onJumpCategory }) => {
  const [query, setQuery] = useState('');
  const [catFilter, setCatFilter] = useState<FormatCategory | 'all'>('all');

  const totalPairs = useMemo(() => getTotalConversionPairs(), []);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return Object.entries(CONVERSION_MATRIX)
      .map(([inputExt, targets]) => {
        const cat = detectCategory(inputExt);
        const spec = FORMAT_SPECS[inputExt];
        return { inputExt, cat, label: spec?.label || inputExt.toUpperCase(), desc: spec?.description || '', targets };
      })
      .filter((row) => (catFilter === 'all' ? true : row.cat === catFilter))
      .filter((row) => {
        if (!q) return true;
        return (
          row.inputExt.includes(q) ||
          row.label.toLowerCase().includes(q) ||
          row.desc.toLowerCase().includes(q) ||
          row.targets.some((t) => t.includes(q))
        );
      });
  }, [query, catFilter]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex max-h-[86vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 dark:border-zinc-800 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">
              Catálogo Completo — {totalPairs}+ Conversões Locais Ilimitadas
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Todas as conversões abaixo rodam 100% no seu navegador com motor real, sem fila e sem limite.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-zinc-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-3 border-b border-zinc-200 dark:border-zinc-800 px-6 py-3.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar extensão (ex: pdf, png, mp4, heic, docx, flac, xlsx, yaml, tar.gz)..."
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 py-2.5 pl-10 pr-4 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-500"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'video', 'pdf', 'image', 'audio', 'document', 'spreadsheet', 'data', 'archive'] as const).map(
              (c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCatFilter(c)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    catFilter === c
                      ? 'bg-emerald-500 text-zinc-950'
                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                  }`}
                >
                  {c === 'all' ? 'Todos' : CATEGORY_LABELS[c]}
                </button>
              )
            )}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          <div className="grid gap-3">
            {rows.map((row) => (
              <div
                key={row.inputExt}
                className="flex flex-col gap-2 rounded-xl border border-zinc-200 dark:border-zinc-800/80 bg-zinc-50/60 dark:bg-zinc-900/40 p-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-center gap-3 min-w-[160px]">
                  <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 font-mono text-xs font-bold uppercase text-emerald-700 dark:text-emerald-300 border border-emerald-500/25">
                    .{row.inputExt}
                  </span>
                  <div>
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {CATEGORY_LABELS[row.cat]}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{row.desc}</div>
                  </div>
                </div>

                <ArrowRight className="hidden h-4 w-4 shrink-0 text-zinc-400 sm:block" />

                <div className="flex flex-1 flex-wrap gap-1.5">
                  {row.targets.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        onJumpCategory(row.cat);
                        onClose();
                      }}
                      className="rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2 py-0.5 font-mono text-[11px] uppercase text-zinc-700 dark:text-zinc-300 hover:border-emerald-500 hover:text-emerald-600 dark:hover:text-emerald-300 transition"
                    >
                      .{t}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
