import React, { useState } from 'react';
import { Archive, Download, Loader2, Music, Play, Trash2 } from 'lucide-react';
import { convertAudioViaFFmpeg } from '../engines/ffmpegEngine';
import { formatBytes } from '../types/formats';
import { downloadMultipleAsZip, triggerDownload } from '../utils/download';
import { DropZone } from './DropZone';

interface AudioItem {
  id: string;
  file: File;
  status: 'idle' | 'processing' | 'done' | 'error';
  progress: number;
  resultBlob?: Blob;
  resultUrl?: string;
  resultFilename?: string;
  error?: string;
}

const AUDIO_FORMATS = [
  { ext: 'flac', label: 'FLAC', desc: 'Sem Perda Real' },
  { ext: 'wav', label: 'WAV', desc: 'PCM Estúdio' },
  { ext: 'mp3', label: 'MP3', desc: 'Universal' },
  { ext: 'm4a', label: 'M4A', desc: 'AAC Apple' },
  { ext: 'opus', label: 'OPUS', desc: 'Ultra Eficiente' },
  { ext: 'ogg', label: 'OGG', desc: 'Vorbis' },
  { ext: 'aiff', label: 'AIFF', desc: 'Sem Perda Mac' },
  { ext: 'ac3', label: 'AC3', desc: 'Dolby Digital' },
];

export const AudioStudio: React.FC = () => {
  const [items, setItems] = useState<AudioItem[]>([]);
  const [targetExt, setTargetExt] = useState('mp3');
  const [bitrate, setBitrate] = useState<'320k' | '256k' | '192k' | '128k' | '96k'>('320k');
  const [sampleRate, setSampleRate] = useState(0);
  const [channels, setChannels] = useState(0);
  const [normalize, setNormalize] = useState(false);
  const [busy, setBusy] = useState(false);

  const addFiles = (files: File[]) => {
    setItems((prev) => [
      ...prev,
      ...files.map((file) => ({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        status: 'idle' as const,
        progress: 0,
      })),
    ]);
  };

  const processAll = async () => {
    setBusy(true);
    try {
      for (const item of items) {
        setItems((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, status: 'processing', progress: 0.05, error: undefined } : x))
        );
        try {
          const res = await convertAudioViaFFmpeg(item.file, {
            targetExt,
            bitrate,
            sampleRate,
            channels,
            normalize,
            onProgress: (p) => {
              setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, progress: p.progress } : x)));
            },
          });
          setItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? {
                    ...x,
                    status: 'done',
                    progress: 1,
                    resultBlob: res.blob,
                    resultUrl: URL.createObjectURL(res.blob),
                    resultFilename: res.filename,
                  }
                : x
            )
          );
        } catch (err) {
          setItems((prev) =>
            prev.map((x) =>
              x.id === item.id
                ? { ...x, status: 'error', error: err instanceof Error ? err.message : 'Erro na conversão.' }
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

  return (
    <div className="space-y-6">
      <DropZone
        onFiles={addFiles}
        accept="audio/*,video/*,.mp3,.wav,.flac,.m4a,.aac,.ogg,.opus,.wma,.aiff,.aif,.ac3,.amr,.mp4,.mkv,.mov,.webm"
        multiple
        compact={items.length > 0}
        accentLabel="FLAC • WAV • MP3 320k • OPUS • M4A • OGG • AIFF • Extração de Vídeos"
        title="Arraste áudios ou vídeos para converter / extrair áudio em qualidade de estúdio"
        subtitle="Suporta conversão lossless (FLAC, WAV, AIFF), normalização de volume (-14 LUFS) e extração direta de MP4, MKV e MOV."
      />

      {items.length > 0 && (
        <div className="space-y-4">
          <div className="space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
            <div className="flex flex-wrap gap-2">
              {AUDIO_FORMATS.map((f) => (
                <button
                  key={f.ext}
                  type="button"
                  onClick={() => setTargetExt(f.ext)}
                  className={`rounded-xl border px-3 py-1.5 text-left transition ${
                    targetExt === f.ext
                      ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  <div className="font-mono text-xs font-bold">{f.label}</div>
                  <div className="text-[10px] opacity-75">{f.desc}</div>
                </button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs text-zinc-500">Bitrate</label>
                <select
                  value={bitrate}
                  disabled={['wav', 'flac', 'aiff'].includes(targetExt)}
                  onChange={(e) => setBitrate(e.target.value as '320k' | '256k' | '192k' | '128k' | '96k')}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100 disabled:opacity-50"
                >
                  <option value="320k">320 kbps (Máxima)</option>
                  <option value="256k">256 kbps (Alta)</option>
                  <option value="192k">192 kbps (Estúdio)</option>
                  <option value="128k">128 kbps (Padrão)</option>
                  <option value="96k">96 kbps (Compacto)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-500">Taxa de Amostragem</label>
                <select
                  value={sampleRate}
                  onChange={(e) => setSampleRate(Number(e.target.value))}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                >
                  <option value={0}>Manter Original</option>
                  <option value={44100}>44.1 kHz (CD)</option>
                  <option value={48000}>48 kHz (Estúdio/Vídeo)</option>
                  <option value={96000}>96 kHz (Hi-Res)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-500">Canais</label>
                <select
                  value={channels}
                  onChange={(e) => setChannels(Number(e.target.value))}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                >
                  <option value={0}>Manter Original</option>
                  <option value={2}>Estéreo (2.0)</option>
                  <option value={1}>Mono (1.0)</option>
                </select>
              </div>
              <div className="flex items-end pb-2">
                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={normalize}
                    onChange={(e) => setNormalize(e.target.checked)}
                    className="h-4 w-4 accent-emerald-500"
                  />
                  Normalizar (-14 LUFS)
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
              {doneItems.length >= 2 && (
                <button
                  type="button"
                  onClick={() =>
                    downloadMultipleAsZip(
                      doneItems.map((d) => ({ blob: d.resultBlob!, filename: d.resultFilename! })),
                      `zerolosses-audios-${targetExt}.zip`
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
                Converter Áudios → .{targetExt.toUpperCase()}
              </button>
              <button
                type="button"
                onClick={() => setItems([])}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2 text-zinc-500 hover:text-red-500"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="space-y-2.5">
            {items.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-500">
                      <Music className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        {item.resultFilename || item.file.name}
                      </div>
                      <div className="font-mono text-xs text-zinc-500">
                        {formatBytes(item.file.size)}
                        {item.resultBlob && (
                          <span className="text-emerald-500"> → {formatBytes(item.resultBlob.size)}</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.status === 'processing' && (
                      <span className="inline-flex items-center gap-1 font-mono text-xs text-emerald-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        {Math.round(item.progress * 100)}%
                      </span>
                    )}
                    {item.resultBlob && (
                      <button
                        type="button"
                        onClick={() => triggerDownload(item.resultBlob!, item.resultFilename!)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-zinc-950"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Baixar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setItems((prev) => prev.filter((x) => x.id !== item.id))}
                      className="rounded p-1.5 text-zinc-400 hover:text-red-500"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                {item.resultUrl && <audio controls src={item.resultUrl} className="w-full h-9" />}
                {item.error && <div className="text-xs text-red-500">{item.error}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
