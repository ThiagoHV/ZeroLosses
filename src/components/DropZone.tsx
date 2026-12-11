import React, { useRef, useState } from 'react';
import { Upload, ShieldCheck, Infinity as InfinityIcon, Zap } from 'lucide-react';

interface DropZoneProps {
  onFiles: (files: File[]) => void;
  accept?: string;
  multiple?: boolean;
  title: string;
  subtitle: string;
  compact?: boolean;
  accentLabel?: string;
}

export const DropZone: React.FC<DropZoneProps> = ({
  onFiles,
  accept,
  multiple = true,
  title,
  subtitle,
  compact = false,
  accentLabel,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const arr = Array.from(fileList);
    onFiles(multiple ? arr : [arr[0]]);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          inputRef.current?.click();
        }
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        e.preventDefault();
        setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
      className={`group relative cursor-pointer overflow-hidden rounded-2xl border-2 border-dashed transition-all duration-200 ${
        compact ? 'px-6 py-7' : 'px-6 py-12 md:py-16'
      } ${
        dragging
          ? 'border-emerald-400 bg-emerald-500/10 shadow-[0_0_40px_rgba(16,185,129,0.18)] scale-[1.005]'
          : 'border-zinc-300 dark:border-zinc-800 bg-white/70 dark:bg-zinc-900/50 hover:border-emerald-500/60 hover:bg-emerald-500/[0.03]'
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="relative z-10 flex flex-col items-center text-center">
        <div
          className={`mb-4 flex items-center justify-center rounded-2xl border transition-all duration-200 ${
            compact ? 'h-12 w-12' : 'h-16 w-16'
          } ${
            dragging
              ? 'border-emerald-400 bg-emerald-500 text-zinc-950 scale-110'
              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-950 text-emerald-600 dark:text-emerald-400 group-hover:border-emerald-500/50 group-hover:scale-105'
          }`}
        >
          <Upload className={compact ? 'h-5 w-5' : 'h-7 w-7'} />
        </div>

        {accentLabel && (
          <span className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-0.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
            {accentLabel}
          </span>
        )}

        <h3 className={`font-semibold tracking-tight text-zinc-900 dark:text-zinc-100 ${compact ? 'text-base' : 'text-lg md:text-xl'}`}>
          {title}
        </h3>
        <p className="mt-1.5 max-w-xl text-sm text-zinc-500 dark:text-zinc-400">{subtitle}</p>

        {!compact && (
          <div className="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1.5">
              <InfinityIcon className="h-3.5 w-3.5 text-emerald-500" />
              Sem limite de arquivos ou tamanho
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-emerald-500" />
              Processamento 100% local (GPU + WASM)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              Privacidade total — nada vai para servidor
            </span>
          </div>
        )}
      </div>
    </div>
  );
};
