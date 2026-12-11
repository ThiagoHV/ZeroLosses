import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import {
  Cpu,
  Database,
  FileText,
  Film,
  Grid,
  Image as ImageIcon,
  Infinity as InfinityIcon,
  Loader2,
  Moon,
  Music,
  Repeat,
  ShieldCheck,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';
import { FormatMatrixModal } from './components/FormatMatrixModal';
import { VideoCompressorStudio } from './components/VideoCompressorStudio';
import { detectCapabilities, type EngineCapabilities } from './engines/capabilities';
import { formatBytes, getTotalConversionPairs, type FormatCategory } from './types/formats';

const UniversalConverterStudio = lazy(() =>
  import('./components/UniversalConverterStudio').then((m) => ({ default: m.UniversalConverterStudio }))
);
const PdfStudio = lazy(() => import('./components/PdfStudio').then((m) => ({ default: m.PdfStudio })));
const ImageStudio = lazy(() => import('./components/ImageStudio').then((m) => ({ default: m.ImageStudio })));
const AudioStudio = lazy(() => import('./components/AudioStudio').then((m) => ({ default: m.AudioStudio })));
const DataArchiveStudio = lazy(() =>
  import('./components/DataArchiveStudio').then((m) => ({ default: m.DataArchiveStudio }))
);

type StudioTab = 'video' | 'universal' | 'pdf' | 'image' | 'audio' | 'data';

const TABS: {
  id: StudioTab;
  label: string;
  shortHint: string;
  icon: React.ReactNode;
}[] = [
  { id: 'video', label: 'Compressor de Vídeo', shortHint: '1GB → 100MB', icon: <Film className="h-4 w-4" /> },
  { id: 'universal', label: 'Conversor Universal', shortHint: 'Lote Ilimitado', icon: <Repeat className="h-4 w-4" /> },
  { id: 'pdf', label: 'Estúdio PDF', shortHint: 'PDF ↔ PNG/DOCX', icon: <FileText className="h-4 w-4" /> },
  { id: 'image', label: 'Imagens Lossless', shortHint: 'HEIC/ICO/WebP', icon: <ImageIcon className="h-4 w-4" /> },
  { id: 'audio', label: 'Áudio Studio', shortHint: 'FLAC/WAV/MP3', icon: <Music className="h-4 w-4" /> },
  { id: 'data', label: 'Dados & Arquivos', shortHint: 'JSON/SQL/ZIP', icon: <Database className="h-4 w-4" /> },
];

export function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('video');
  const [capabilities, setCapabilities] = useState<EngineCapabilities | null>(null);
  const [darkMode, setDarkMode] = useState(true);
  const [matrixOpen, setMatrixOpen] = useState(false);
  const [totalSavedBytes, setTotalSavedBytes] = useState(0);

  const totalPairs = useMemo(() => getTotalConversionPairs(), []);

  useEffect(() => {
    detectCapabilities().then(setCapabilities).catch(() => {});
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const handleBytesSaved = (saved: number) => {
    if (saved > 0) setTotalSavedBytes((prev) => prev + saved);
  };

  const handleJumpCategory = (cat: FormatCategory) => {
    switch (cat) {
      case 'video':
        setActiveTab('video');
        break;
      case 'pdf':
        setActiveTab('pdf');
        break;
      case 'image':
        setActiveTab('image');
        break;
      case 'audio':
        setActiveTab('audio');
        break;
      case 'data':
      case 'archive':
        setActiveTab('data');
        break;
      default:
        setActiveTab('universal');
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 studio-grid transition-colors duration-200 flex flex-col">
      {/* Sticky Studio Top Bar */}
      <header className="sticky top-0 z-40 border-b border-zinc-200/80 dark:border-zinc-800/80 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-950 dark:bg-emerald-500/15 border border-emerald-500/40 shadow-[0_0_20px_rgba(16,185,129,0.2)]">
              <svg viewBox="0 0 64 64" className="h-6 w-6" fill="none">
                <path
                  d="M16 20H48L20 44H48"
                  stroke="#10B981"
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <circle cx="48" cy="20" r="4.5" fill="#34D399" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-extrabold tracking-tight text-zinc-900 dark:text-white">
                  ZeroLosses
                </span>
                <span className="rounded-md bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
                  Studio
                </span>
              </div>
              <p className="hidden text-[11px] text-zinc-500 dark:text-zinc-400 sm:block">
                Compressão extrema & conversão universal 100% local
              </p>
            </div>
          </div>

          {/* Live Engine Telemetry & Actions */}
          <div className="flex items-center gap-2">
            {totalSavedBytes > 0 && (
              <div className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Economizou {formatBytes(totalSavedBytes)}
              </div>
            )}

            {capabilities && (
              <div className="hidden lg:flex items-center gap-1.5 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900/80 px-3 py-1 font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{capabilities.webCodecsSupported ? 'GPU WebCodecs' : 'WASM'}</span>
                <span className="text-zinc-400">•</span>
                <span>
                  {capabilities.crossOriginIsolated
                    ? `MT ${Math.min(capabilities.hardwareConcurrency, 8)}×`
                    : 'ST'}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => setMatrixOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-emerald-500/60 hover:text-emerald-600 dark:hover:text-emerald-300 transition"
            >
              <Grid className="h-3.5 w-3.5 text-emerald-500" />
              <span className="hidden sm:inline">{totalPairs}+ Formatos</span>
              <span className="sm:hidden">Formatos</span>
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 text-zinc-600 dark:text-zinc-300 hover:border-emerald-500/50 transition"
              title={darkMode ? 'Alternar para modo claro' : 'Alternar para modo escuro'}
              aria-label="Alternar tema"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Shell */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8 space-y-6">
        {/* Compact Studio Hero */}
        <section className="relative overflow-hidden rounded-3xl border border-zinc-200/90 dark:border-zinc-800/90 bg-white/80 dark:bg-zinc-900/50 px-6 py-6 sm:px-8 sm:py-7 backdrop-blur-md">
          <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/12 blur-3xl" />
          <div className="relative z-10 flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-3xl space-y-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                <InfinityIcon className="h-3.5 w-3.5" />
                Ilimitado • Sem Upload • Sem Marca d'água • 100% Grátis
              </div>
              <h1 className="text-2xl font-extrabold tracking-tight text-zinc-900 dark:text-white sm:text-3xl lg:text-4xl">
                Comprima vídeos sem perder nitidez e converta{' '}
                <span className="bg-gradient-to-r from-emerald-500 to-teal-400 bg-clip-text text-transparent">
                  qualquer extensão
                </span>
                .
              </h1>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Compacte vídeos gigantes (ex.: 1 GB → 100 MB) usando aceleração GPU WebCodecs &amp; FFmpeg Multi-Thread,
                e transforme PDF ↔ PNG, imagens, áudios, Word, Excel, JSON, YAML e ZIP direto no seu computador.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 text-xs font-mono">
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/80 px-3.5 py-2">
                <div className="text-[10px] uppercase text-zinc-500">Conversões</div>
                <div className="font-bold text-emerald-600 dark:text-emerald-400">{totalPairs}+ pares reais</div>
              </div>
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950/80 px-3.5 py-2">
                <div className="text-[10px] uppercase text-zinc-500">Limite de Arquivo</div>
                <div className="font-bold text-zinc-900 dark:text-zinc-100">∞ Ilimitado</div>
              </div>
            </div>
          </div>
        </section>

        {/* Workspace Navigation Dock */}
        <nav
          aria-label="Ferramentas do estúdio"
          className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`group flex flex-col items-start gap-1 rounded-2xl border p-3.5 text-left transition-all ${
                  active
                    ? 'border-emerald-500 bg-emerald-500/12 shadow-[0_0_24px_rgba(16,185,129,0.14)]'
                    : 'border-zinc-200 dark:border-zinc-800 bg-white/75 dark:bg-zinc-900/45 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
                      active
                        ? 'bg-emerald-500 text-zinc-950'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 group-hover:text-emerald-500'
                    }`}
                  >
                    {tab.icon}
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  >
                    {tab.shortHint}
                  </span>
                </div>
                <span
                  className={`mt-1 text-xs font-bold tracking-tight ${
                    active ? 'text-zinc-900 dark:text-white' : 'text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            );
          })}
        </nav>

        {/* Active Studio Workspace */}
        <section className="min-h-[420px]">
          <Suspense
            fallback={
              <div className="flex h-64 items-center justify-center rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/50 dark:bg-zinc-900/40">
                <div className="flex items-center gap-2 text-sm text-zinc-500">
                  <Loader2 className="h-4 w-4 animate-spin text-emerald-500" />
                  Carregando módulo do estúdio...
                </div>
              </div>
            }
          >
            {activeTab === 'video' && (
              <VideoCompressorStudio capabilities={capabilities} onBytesSaved={handleBytesSaved} />
            )}
            {activeTab === 'universal' && <UniversalConverterStudio onBytesSaved={handleBytesSaved} />}
            {activeTab === 'pdf' && <PdfStudio onBytesSaved={handleBytesSaved} />}
            {activeTab === 'image' && <ImageStudio onBytesSaved={handleBytesSaved} />}
            {activeTab === 'audio' && <AudioStudio />}
            {activeTab === 'data' && <DataArchiveStudio />}
          </Suspense>
        </section>
      </main>

      {/* Transparent Studio Engineering Footer */}
      <footer className="mt-10 border-t border-zinc-200/80 dark:border-zinc-800/80 bg-white/60 dark:bg-zinc-950/80 py-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 sm:px-6 md:flex-row md:items-center md:justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-emerald-500" />
              GPU WebCodecs + FFmpeg.wasm WORKERFS
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Cpu className="h-3.5 w-3.5 text-emerald-500" />
              Zero servidores • Zero limites de upload
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
              Seus arquivos nunca saem do seu dispositivo
            </span>
          </div>
          <div className="font-mono text-[11px] text-zinc-400">
            ZeroLosses Studio • Local Web Compute Engine
          </div>
        </div>
      </footer>

      <FormatMatrixModal
        open={matrixOpen}
        onClose={() => setMatrixOpen(false)}
        onJumpCategory={handleJumpCategory}
      />
    </div>
  );
}

export default App;
