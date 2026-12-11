import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FileImage,
  FilePlus2,
  FileText,
  Layers,
  Loader2,
  Minimize2,
  RotateCw,
  Scissors,
  Trash2,
} from 'lucide-react';
import {
  compressPdf,
  imagesToPdf,
  inspectPdf,
  mergePdfs,
  organizePdfPages,
  pdfToDocument,
  pdfToImages,
  splitPdf,
  type PdfPageRender,
} from '../engines/pdfEngine';
import { formatBytes, getBaseName } from '../types/formats';
import { getSavingsInfo, triggerDownload } from '../utils/download';
import { DropZone } from './DropZone';

type PdfSubTool = 'pdf-to-any' | 'img-to-pdf' | 'merge' | 'organize' | 'compress';

interface PdfStudioProps {
  onBytesSaved: (bytes: number) => void;
}

export const PdfStudio: React.FC<PdfStudioProps> = ({ onBytesSaved }) => {
  const [subTool, setSubTool] = useState<PdfSubTool>('pdf-to-any');

  // 1. PDF -> Images / Docs
  const [srcPdf, setSrcPdf] = useState<File | null>(null);
  const [pdfTarget, setPdfTarget] = useState<string>('png');
  const [dpi, setDpi] = useState(300);
  const [quality, setQuality] = useState(95);
  const [pageRange, setPageRange] = useState('todas');
  const [busy, setBusy] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [renderedPages, setRenderedPages] = useState<PdfPageRender[]>([]);
  const [bundleOut, setBundleOut] = useState<{ blob: Blob; filename: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  // 2. Images -> PDF
  const [imgFiles, setImgFiles] = useState<{ id: string; file: File; preview: string }[]>([]);
  const [pdfPageSize, setPdfPageSize] = useState<'original' | 'a4' | 'letter'>('original');
  const [pdfMargin, setPdfMargin] = useState(0);

  // 3. Merge PDFs
  const [mergeFiles, setMergeFiles] = useState<{ id: string; file: File }[]>([]);

  // 4. Organize / Split PDF
  const [orgFile, setOrgFile] = useState<File | null>(null);
  const [orgPages, setOrgPages] = useState<
    { pageNumber: number; dataUrl: string; rotationDeg: number }[]
  >([]);
  const [splitRange, setSplitRange] = useState('1-2');

  // 5. Compress PDF
  const [compFile, setCompFile] = useState<File | null>(null);
  const [compMode, setCompMode] = useState<'lossless' | 'smart-visual'>('smart-visual');
  const [compDpi, setCompDpi] = useState(150);
  const [compQuality, setCompQuality] = useState(82);
  const [compResult, setCompResult] = useState<{ blob: Blob; filename: string } | null>(null);

  const resetFeedback = () => {
    setError(null);
    setProgressText('');
  };

  // Handlers
  const runPdfToAny = async () => {
    if (!srcPdf) return;
    resetFeedback();
    setBusy(true);
    setRenderedPages([]);
    setBundleOut(null);
    try {
      if (['png', 'jpg', 'webp', 'avif', 'bmp', 'tiff', 'ico'].includes(pdfTarget)) {
        const res = await pdfToImages(srcPdf, {
          targetExt: pdfTarget as 'png' | 'jpg' | 'webp' | 'avif' | 'bmp' | 'tiff' | 'ico',
          dpi,
          quality,
          pageRange,
          onProgress: (cur, tot) => setProgressText(`Renderizando página ${cur} de ${tot} (${dpi} DPI)...`),
        });
        setRenderedPages(res.pages);
        setBundleOut({ blob: res.bundleBlob, filename: res.bundleFilename });
      } else {
        setProgressText(`Extraindo conteúdo para .${pdfTarget.toUpperCase()}...`);
        const res = await pdfToDocument(srcPdf, pdfTarget as 'txt' | 'md' | 'html' | 'json' | 'docx');
        setBundleOut({ blob: res.blob, filename: res.filename });
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao converter PDF.');
    } finally {
      setBusy(false);
    }
  };

  const addImagesForPdf = (files: File[]) => {
    const mapped = files.map((f) => ({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      file: f,
      preview: URL.createObjectURL(f),
    }));
    setImgFiles((prev) => [...prev, ...mapped]);
    setBundleOut(null);
  };

  const moveItem = <T,>(arr: T[], idx: number, dir: -1 | 1): T[] => {
    const next = idx + dir;
    if (next < 0 || next >= arr.length) return arr;
    const copy = [...arr];
    [copy[idx], copy[next]] = [copy[next], copy[idx]];
    return copy;
  };

  const runImagesToPdf = async () => {
    if (imgFiles.length === 0) return;
    resetFeedback();
    setBusy(true);
    try {
      setProgressText(`Embutindo ${imgFiles.length} imagem(ns) sem perda em PDF...`);
      const blob = await imagesToPdf(
        imgFiles.map((i) => i.file),
        { pageSize: pdfPageSize, margin: pdfMargin }
      );
      const name =
        imgFiles.length === 1 ? `${getBaseName(imgFiles[0].file.name)}.pdf` : `zerolosses-imagens-${imgFiles.length}.pdf`;
      setBundleOut({ blob, filename: name });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao criar PDF.');
    } finally {
      setBusy(false);
    }
  };

  const runMergePdfs = async () => {
    if (mergeFiles.length < 2) return;
    resetFeedback();
    setBusy(true);
    try {
      setProgressText(`Unindo ${mergeFiles.length} PDFs sem perda de qualidade...`);
      const blob = await mergePdfs(mergeFiles.map((m) => m.file));
      setBundleOut({ blob, filename: `zerolosses-unido-${mergeFiles.length}pdfs.pdf` });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao juntar PDFs.');
    } finally {
      setBusy(false);
    }
  };

  const loadPdfToOrganize = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    resetFeedback();
    setOrgFile(f);
    setOrgPages([]);
    setBundleOut(null);
    setBusy(true);
    try {
      setProgressText('Gerando miniaturas das páginas...');
      const info = await inspectPdf(f, 60);
      setOrgPages(info.thumbnails.map((t) => ({ ...t, rotationDeg: 0 })));
      setSplitRange(`1-${Math.min(2, info.pageCount)}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Não foi possível ler o PDF.');
    } finally {
      setBusy(false);
    }
  };

  const runSaveOrganized = async () => {
    if (!orgFile || orgPages.length === 0) return;
    resetFeedback();
    setBusy(true);
    try {
      setProgressText('Salvando PDF reorganizado (0% perda)...');
      const blob = await organizePdfPages(
        orgFile,
        orgPages.map((p) => ({ pageNumber: p.pageNumber, rotationDeg: p.rotationDeg }))
      );
      setBundleOut({ blob, filename: `${getBaseName(orgFile.name)}_organizado.pdf` });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao organizar PDF.');
    } finally {
      setBusy(false);
    }
  };

  const runSplit = async (mode: 'extract-range' | 'split-each') => {
    if (!orgFile) return;
    resetFeedback();
    setBusy(true);
    try {
      setProgressText(mode === 'split-each' ? 'Dividindo todas as páginas em ZIP...' : 'Extraindo intervalo...');
      const res = await splitPdf(orgFile, mode, mode === 'split-each' ? 'all' : splitRange);
      setBundleOut({ blob: res.blob, filename: res.filename });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao dividir PDF.');
    } finally {
      setBusy(false);
    }
  };

  const runCompressPdf = async () => {
    if (!compFile) return;
    resetFeedback();
    setBusy(true);
    setCompResult(null);
    try {
      const blob = await compressPdf(compFile, compMode, {
        dpi: compDpi,
        quality: compQuality,
        onProgress: (p) => setProgressText(`Otimizando PDF (${Math.round(p * 100)}%)...`),
      });
      if (compFile.size > blob.size) onBytesSaved(compFile.size - blob.size);
      setCompResult({ blob, filename: `${getBaseName(compFile.name)}_otimizado.pdf` });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao comprimir PDF.');
    } finally {
      setBusy(false);
    }
  };

  const SUB_TABS: { id: PdfSubTool; label: string; icon: React.ReactNode }[] = [
    { id: 'pdf-to-any', label: 'PDF → PNG / Imagens / Docs', icon: <FileImage className="h-4 w-4" /> },
    { id: 'img-to-pdf', label: 'PNG / Imagens → PDF', icon: <FilePlus2 className="h-4 w-4" /> },
    { id: 'merge', label: 'Juntar PDFs', icon: <Layers className="h-4 w-4" /> },
    { id: 'organize', label: 'Dividir & Girar Páginas', icon: <Scissors className="h-4 w-4" /> },
    { id: 'compress', label: 'Comprimir PDF', icon: <Minimize2 className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-6">
      {/* Sub-tool switcher */}
      <div className="flex flex-wrap gap-2">
        {SUB_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setSubTool(t.id);
              setError(null);
              setBundleOut(null);
            }}
            className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              subTool === t.id
                ? 'border-emerald-500 bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/20'
                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 text-zinc-700 dark:text-zinc-300 hover:border-emerald-500/50'
            }`}
          >
            {t.icon}
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. PDF -> PNG / JPG / WEBP / AVIF / BMP / TIFF / ICO / DOCX / TXT / MD / HTML / JSON */}
      {subTool === 'pdf-to-any' && (
        <div className="space-y-5">
          <DropZone
            onFiles={(fs) => {
              setSrcPdf(fs[0]);
              setRenderedPages([]);
              setBundleOut(null);
              setError(null);
            }}
            accept="application/pdf,.pdf"
            multiple={false}
            compact={Boolean(srcPdf)}
            accentLabel="Até 600 DPI (Qualidade Gráfica)"
            title={srcPdf ? `Selecionado: ${srcPdf.name} (${formatBytes(srcPdf.size)})` : 'Arraste um PDF para converter em PNG, JPG, WebP, TIFF, DOCX, TXT...'}
            subtitle="Renderização vetorial local nítida página por página + download automático em .ZIP."
          />

          {srcPdf && (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4">
              <div>
                <label className="mb-2 block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Converter PDF para:
                </label>
                <div className="flex flex-wrap gap-2">
                  {[
                    { ext: 'png', label: 'PNG (Lossless)' },
                    { ext: 'jpg', label: 'JPG' },
                    { ext: 'webp', label: 'WebP' },
                    { ext: 'avif', label: 'AVIF' },
                    { ext: 'tiff', label: 'TIFF (Gráfica)' },
                    { ext: 'bmp', label: 'BMP' },
                    { ext: 'ico', label: 'ICO' },
                    { ext: 'docx', label: 'DOCX (Word)' },
                    { ext: 'txt', label: 'TXT' },
                    { ext: 'md', label: 'Markdown' },
                    { ext: 'html', label: 'HTML' },
                    { ext: 'json', label: 'JSON' },
                  ].map((opt) => (
                    <button
                      key={opt.ext}
                      type="button"
                      onClick={() => setPdfTarget(opt.ext)}
                      className={`rounded-lg border px-3 py-1.5 font-mono text-xs font-semibold transition ${
                        pdfTarget === opt.ext
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {['png', 'jpg', 'webp', 'avif', 'bmp', 'tiff', 'ico'].includes(pdfTarget) && (
                <div className="grid gap-4 sm:grid-cols-3 pt-1">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">Resolução (DPI)</label>
                    <select
                      value={dpi}
                      onChange={(e) => setDpi(Number(e.target.value))}
                      className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                    >
                      <option value={72}>72 DPI (Web Leve)</option>
                      <option value={150}>150 DPI (Leitura Nítida)</option>
                      <option value={300}>300 DPI (Alta Definição / Impressão)</option>
                      <option value={600}>600 DPI (Ultra HD Gráfica)</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">
                      Páginas (ex: todas, 1-3, 5)
                    </label>
                    <input
                      type="text"
                      value={pageRange}
                      onChange={(e) => setPageRange(e.target.value)}
                      className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-500">
                      Qualidade ({quality}%)
                    </label>
                    <input
                      type="range"
                      min={60}
                      max={100}
                      value={quality}
                      onChange={(e) => setQuality(Number(e.target.value))}
                      className="studio-range mt-2.5 w-full"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={runPdfToAny}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
                {busy ? progressText || 'Processando...' : `Converter PDF → .${pdfTarget.toUpperCase()}`}
              </button>
            </div>
          )}

          {renderedPages.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {renderedPages.length} página(s) renderizada(s) em alta nitidez
                </h4>
                {bundleOut && (
                  <button
                    type="button"
                    onClick={() => triggerDownload(bundleOut.blob, bundleOut.filename)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar {renderedPages.length > 1 ? 'Tudo (.ZIP)' : bundleOut.filename}
                  </button>
                )}
              </div>
              <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-4">
                {renderedPages.map((p) => (
                  <div
                    key={p.pageNumber}
                    className="group overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50"
                  >
                    <div className="aspect-[3/4] overflow-hidden bg-zinc-100 dark:bg-zinc-950 p-2">
                      <img src={p.url} alt={`Página ${p.pageNumber}`} className="h-full w-full object-contain" />
                    </div>
                    <div className="flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs">
                      <span className="font-mono text-zinc-600 dark:text-zinc-300">
                        Pág. {p.pageNumber} • {formatBytes(p.blob.size, 0)}
                      </span>
                      <button
                        type="button"
                        onClick={() => triggerDownload(p.blob, p.filename)}
                        className="rounded-md bg-emerald-500/15 p-1 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500 hover:text-zinc-950"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. Images -> PDF */}
      {subTool === 'img-to-pdf' && (
        <div className="space-y-5">
          <DropZone
            onFiles={addImagesForPdf}
            accept="image/*,.heic,.heif,.tiff,.tif,.svg,.bmp,.ico"
            multiple
            compact={imgFiles.length > 0}
            accentLabel="PNG / JPG Embutidos Sem Recodificação (Lossless)"
            title="Arraste 1 ou mais imagens (PNG, JPG, WebP, HEIC, TIFF, SVG...) para gerar PDF"
            subtitle="Reordene as páginas antes de gerar. PNGs e JPEGs originais são embutidos mantendo 100% da resolução nativa."
          />

          {imgFiles.length > 0 && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <select
                    value={pdfPageSize}
                    onChange={(e) => setPdfPageSize(e.target.value as 'original' | 'a4' | 'letter')}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="original">Tamanho Original da Imagem (Recomendado)</option>
                    <option value="a4">A4 (Auto Retrato/Paisagem)</option>
                    <option value="letter">Carta / Letter</option>
                  </select>
                  <select
                    value={pdfMargin}
                    onChange={(e) => setPdfMargin(Number(e.target.value))}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100"
                  >
                    <option value={0}>Sem Margem (0 pt)</option>
                    <option value={20}>Margem Fina (20 pt)</option>
                    <option value={40}>Margem Padrão (40 pt)</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={runImagesToPdf}
                    className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FilePlus2 className="h-3.5 w-3.5" />}
                    Gerar PDF ({imgFiles.length} pág.)
                  </button>
                  <button
                    type="button"
                    onClick={() => setImgFiles([])}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-2 text-zinc-500 hover:text-red-500"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-5">
                {imgFiles.map((item, idx) => (
                  <div
                    key={item.id}
                    className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950"
                  >
                    <div className="relative aspect-square p-2">
                      <img src={item.preview} alt={item.file.name} className="h-full w-full object-contain" />
                      <span className="absolute left-2 top-2 rounded bg-zinc-950/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                        #{idx + 1}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 px-2 py-1.5">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => setImgFiles((arr) => moveItem(arr, idx, -1))}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3 -rotate-90" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === imgFiles.length - 1}
                          onClick={() => setImgFiles((arr) => moveItem(arr, idx, 1))}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3 -rotate-90" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setImgFiles((arr) => arr.filter((x) => x.id !== item.id))}
                        className="rounded p-1 text-zinc-400 hover:text-red-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. Merge PDFs */}
      {subTool === 'merge' && (
        <div className="space-y-5">
          <DropZone
            onFiles={(fs) => {
              setMergeFiles((prev) => [
                ...prev,
                ...fs.map((f) => ({ id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, file: f })),
              ]);
              setBundleOut(null);
            }}
            accept="application/pdf,.pdf"
            multiple
            compact={mergeFiles.length > 0}
            accentLabel="0% Perda — Cópia Vetorial Direta"
            title="Arraste 2 ou mais PDFs para juntar em um único arquivo"
            subtitle="Reordene a sequência exata e combine instantaneamente sem recomprimir nenhuma imagem ou fonte."
          />

          {mergeFiles.length > 0 && (
            <div className="space-y-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
              {mergeFiles.map((m, idx) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3.5 py-2.5"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-xs font-bold text-emerald-500">#{idx + 1}</span>
                    <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">{m.file.name}</span>
                    <span className="font-mono text-xs text-zinc-500">{formatBytes(m.file.size)}</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => setMergeFiles((arr) => moveItem(arr, idx, -1))}
                      className="rounded p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === mergeFiles.length - 1}
                      onClick={() => setMergeFiles((arr) => moveItem(arr, idx, 1))}
                      className="rounded p-1.5 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setMergeFiles((arr) => arr.filter((x) => x.id !== m.id))}
                      className="rounded p-1.5 text-zinc-400 hover:text-red-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                disabled={busy || mergeFiles.length < 2}
                onClick={runMergePdfs}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-bold text-zinc-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Layers className="h-4 w-4" />}
                Juntar {mergeFiles.length} PDFs (Sem Perda)
              </button>
            </div>
          )}
        </div>
      )}

      {/* 4. Organize / Rotate / Delete / Split */}
      {subTool === 'organize' && (
        <div className="space-y-5">
          <DropZone
            onFiles={loadPdfToOrganize}
            accept="application/pdf,.pdf"
            multiple={false}
            compact={Boolean(orgFile)}
            title={orgFile ? `Organizando: ${orgFile.name}` : 'Arraste um PDF para girar, reordenar, excluir ou dividir páginas'}
            subtitle="Visualize cada página em miniatura, gire 90°, remova páginas indesejadas ou separe cada página em PDFs individuais."
          />

          {orgPages.length > 0 && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={splitRange}
                    onChange={(e) => setSplitRange(e.target.value)}
                    placeholder="Ex: 1-3, 5"
                    className="w-32 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-900 dark:text-zinc-100"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runSplit('extract-range')}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-emerald-500"
                  >
                    Extrair Intervalo
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runSplit('split-each')}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 px-3.5 py-2 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-emerald-500"
                  >
                    Dividir Todas (.ZIP)
                  </button>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={runSaveOrganized}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  Salvar PDF Organizado ({orgPages.length} pág.)
                </button>
              </div>

              <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 md:grid-cols-5">
                {orgPages.map((p, idx) => (
                  <div
                    key={`${p.pageNumber}_${idx}`}
                    className="overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950"
                  >
                    <div className="relative aspect-[3/4] flex items-center justify-center overflow-hidden p-2">
                      <img
                        src={p.dataUrl}
                        alt={`Pág ${p.pageNumber}`}
                        className="max-h-full max-w-full object-contain transition-transform duration-200"
                        style={{ transform: `rotate(${p.rotationDeg}deg)` }}
                      />
                      <span className="absolute left-2 top-2 rounded bg-zinc-950/80 px-1.5 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                        Pág {p.pageNumber}
                      </span>
                    </div>
                    <div className="flex items-center justify-between border-t border-zinc-200 dark:border-zinc-800 px-2 py-1.5">
                      <div className="flex gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setOrgPages((arr) =>
                              arr.map((item, i) =>
                                i === idx ? { ...item, rotationDeg: (item.rotationDeg + 90) % 360 } : item
                              )
                            )
                          }
                          className="rounded p-1 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/15"
                          title="Girar 90°"
                        >
                          <RotateCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => setOrgPages((arr) => moveItem(arr, idx, -1))}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30"
                        >
                          <ArrowUp className="h-3 w-3 -rotate-90" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === orgPages.length - 1}
                          onClick={() => setOrgPages((arr) => moveItem(arr, idx, 1))}
                          className="rounded p-1 text-zinc-500 hover:bg-zinc-200 dark:hover:bg-zinc-800 disabled:opacity-30"
                        >
                          <ArrowDown className="h-3 w-3 -rotate-90" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => setOrgPages((arr) => arr.filter((_, i) => i !== idx))}
                        className="rounded p-1 text-zinc-400 hover:text-red-500"
                        title="Remover página"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. Compress PDF */}
      {subTool === 'compress' && (
        <div className="space-y-5">
          <DropZone
            onFiles={(fs) => {
              setCompFile(fs[0]);
              setCompResult(null);
              setError(null);
            }}
            accept="application/pdf,.pdf"
            multiple={false}
            compact={Boolean(compFile)}
            title={compFile ? `PDF: ${compFile.name} (${formatBytes(compFile.size)})` : 'Arraste um PDF pesado para comprimir mantendo nitidez'}
            subtitle="Escolha Otimização Lossless (0% perda de estrutura) ou Compactação Visual Inteligente para PDFs escaneados gigantes."
          />

          {compFile && (
            <div className="space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
              <div className="grid gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setCompMode('lossless')}
                  className={`rounded-xl border p-3.5 text-left ${
                    compMode === 'lossless'
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Otimização Lossless (0% Perda)
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Reempacota object streams e remove lixo interno mantendo textos selecionáveis e vetores 100% intactos.
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setCompMode('smart-visual')}
                  className={`rounded-xl border p-3.5 text-left ${
                    compMode === 'smart-visual'
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <div className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                    Compactação Visual Inteligente (PDFs Escaneados)
                  </div>
                  <p className="mt-1 text-xs text-zinc-500">
                    Reduz drasticamente PDFs com imagens pesadas mantendo alta leitura (150–220 DPI).
                  </p>
                </button>
              </div>

              {compMode === 'smart-visual' && (
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs text-zinc-500">Nitidez (DPI): {compDpi} DPI</label>
                    <input
                      type="range"
                      min={96}
                      max={300}
                      step={12}
                      value={compDpi}
                      onChange={(e) => setCompDpi(Number(e.target.value))}
                      className="studio-range w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-zinc-500">Qualidade visual: {compQuality}%</label>
                    <input
                      type="range"
                      min={55}
                      max={95}
                      value={compQuality}
                      onChange={(e) => setCompQuality(Number(e.target.value))}
                      className="studio-range w-full"
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={runCompressPdf}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-bold text-zinc-950 hover:bg-emerald-400"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Minimize2 className="h-4 w-4" />}
                {busy ? progressText || 'Otimizando...' : 'Comprimir PDF Agora'}
              </button>

              {compResult && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4">
                  <div className="text-xs font-mono">
                    <span className="text-zinc-500">{formatBytes(compFile.size)}</span>
                    <span className="mx-2 text-zinc-400">→</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      {formatBytes(compResult.blob.size)}
                    </span>
                    <span className="ml-2 rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-700 dark:text-emerald-300">
                      {getSavingsInfo(compFile.size, compResult.blob.size).label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => triggerDownload(compResult.blob, compResult.filename)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar PDF Otimizado
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Shared Output Banner for non-gallery operations */}
      {bundleOut && renderedPages.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 p-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            <CheckCircle2 className="h-5 w-5 text-emerald-500" />
            <span>
              Pronto: <span className="font-mono text-emerald-700 dark:text-emerald-300">{bundleOut.filename}</span> (
              {formatBytes(bundleOut.blob.size)})
            </span>
          </div>
          <button
            type="button"
            onClick={() => triggerDownload(bundleOut.blob, bundleOut.filename)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
          >
            <Download className="h-4 w-4" />
            Baixar Arquivo
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3.5 text-xs text-red-600 dark:text-red-300">
          {error}
        </div>
      )}
    </div>
  );
};
