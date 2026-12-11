import React, { useState } from 'react';
import {
  ArrowRightLeft,
  Check,
  Copy,
  Download,
  FileArchive,
  FileCode2,
  FolderOpen,
  Loader2,
  PackagePlus,
  Trash2,
} from 'lucide-react';
import {
  createArchiveFromFiles,
  extractArchive,
  type ArchiveEntry,
} from '../engines/archiveEngine';
import { parseStructuredText, serializeStructuredData } from '../engines/dataEngine';
import { formatBytes, getFileExtension } from '../types/formats';
import { triggerDownload } from '../utils/download';
import { DropZone } from './DropZone';

const SAMPLE_JSON = JSON.stringify(
  [
    { id: 1, projeto: 'ZeroLosses Studio', qualidade: 'Visualmente Sem Perda', limite: 'Ilimitado' },
    { id: 2, projeto: 'Motor GPU WebCodecs', qualidade: 'Hardware Acelerado', limite: '100% Local' },
    { id: 3, projeto: 'FFmpeg Multi-Thread', qualidade: '350+ Formatos', limite: 'Privacidade Total' },
  ],
  null,
  2
);

const INPUT_DATA_FORMATS = ['json', 'yaml', 'xml', 'toml', 'csv', 'tsv', 'ini', 'env'] as const;
const OUTPUT_DATA_FORMATS = ['yaml', 'json', 'xml', 'toml', 'csv', 'tsv', 'ini', 'env', 'sql', 'md', 'html', 'xlsx'] as const;

export const DataArchiveStudio: React.FC = () => {
  const [subMode, setSubMode] = useState<'data' | 'archive'>('data');

  // Structured data live studio
  const [inFormat, setInFormat] = useState<string>('json');
  const [outFormat, setOutFormat] = useState<string>('yaml');
  const [inputText, setInputText] = useState<string>(SAMPLE_JSON);
  const [outputText, setOutputText] = useState<string>('');
  const [outputBlob, setOutputBlob] = useState<{ blob: Blob; filename: string } | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Archive studio
  const [packFiles, setPackFiles] = useState<File[]>([]);
  const [archiveTarget, setArchiveTarget] = useState<'zip' | 'tar' | 'tar.gz' | 'gz'>('zip');
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [extractedEntries, setExtractedEntries] = useState<ArchiveEntry[]>([]);
  const [extractedFromName, setExtractedFromName] = useState<string>('');
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const runDataConvert = async () => {
    setDataError(null);
    setOutputBlob(null);
    try {
      const parsed = await parseStructuredText(inputText, inFormat);
      const res = await serializeStructuredData(parsed, outFormat, 'zerolosses_dados');
      const part: BlobPart = typeof res.content === 'string' ? res.content : (res.content as unknown as BlobPart);
      const blob = new Blob([part], { type: res.mime });
      setOutputBlob({ blob, filename: `zerolosses_dados.${res.ext}` });
      setOutputText(
        typeof res.content === 'string'
          ? res.content
          : `[Arquivo binário .${res.ext.toUpperCase()} gerado — ${formatBytes(blob.size)}. Clique em Baixar!]`
      );
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Erro ao interpretar os dados de entrada.');
    }
  };

  const handleLoadDataFile = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    const ext = getFileExtension(f.name);
    if (INPUT_DATA_FORMATS.includes(ext as (typeof INPUT_DATA_FORMATS)[number])) {
      setInFormat(ext);
    } else if (ext === 'yml') {
      setInFormat('yaml');
    }
    setInputText(await f.text());
  };

  const handleCopy = async () => {
    if (!outputText) return;
    await navigator.clipboard.writeText(outputText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handlePack = async () => {
    if (packFiles.length === 0) return;
    setArchiveBusy(true);
    setArchiveError(null);
    try {
      const entries = await Promise.all(
        packFiles.map(async (f) => ({ name: f.name, data: new Uint8Array(await f.arrayBuffer()) }))
      );
      const res = await createArchiveFromFiles(entries, archiveTarget, 'zerolosses-arquivos');
      triggerDownload(res.blob, res.filename);
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Erro ao compactar.');
    } finally {
      setArchiveBusy(false);
    }
  };

  const handleExtractArchive = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setArchiveBusy(true);
    setArchiveError(null);
    try {
      const entries = await extractArchive(f);
      setExtractedEntries(entries);
      setExtractedFromName(f.name);
    } catch (err) {
      setArchiveError(err instanceof Error ? err.message : 'Não foi possível extrair o arquivo.');
    } finally {
      setArchiveBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSubMode('data')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
            subMode === 'data'
              ? 'border-emerald-500 bg-emerald-500 text-zinc-950'
              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 text-zinc-700 dark:text-zinc-300'
          }`}
        >
          <FileCode2 className="h-4 w-4" />
          Conversor de Dados (JSON / YAML / XML / TOML / CSV / SQL / XLSX)
        </button>
        <button
          type="button"
          onClick={() => setSubMode('archive')}
          className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
            subMode === 'archive'
              ? 'border-emerald-500 bg-emerald-500 text-zinc-950'
              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/50 text-zinc-700 dark:text-zinc-300'
          }`}
        >
          <FileArchive className="h-4 w-4" />
          Compactador & Extrator (ZIP / TAR / TAR.GZ / GZ)
        </button>
      </div>

      {subMode === 'data' ? (
        <div className="space-y-4">
          <DropZone
            onFiles={handleLoadDataFile}
            accept=".json,.yaml,.yml,.xml,.toml,.csv,.tsv,.ini,.env,.txt"
            multiple={false}
            compact
            title="Arraste um arquivo de dados ou edite diretamente abaixo"
            subtitle="JSON ↔ YAML ↔ XML ↔ TOML ↔ CSV ↔ TSV ↔ INI ↔ ENV ↔ SQL INSERT ↔ Tabela Markdown ↔ HTML ↔ Excel XLSX"
          />

          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={inFormat}
                  onChange={(e) => setInFormat(e.target.value)}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs font-bold uppercase text-zinc-900 dark:text-zinc-100"
                >
                  {INPUT_DATA_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      Entrada: .{f.toUpperCase()}
                    </option>
                  ))}
                </select>
                <ArrowRightLeft className="h-4 w-4 text-zinc-400" />
                <select
                  value={outFormat}
                  onChange={(e) => setOutFormat(e.target.value)}
                  className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs font-bold uppercase text-emerald-600 dark:text-emerald-400"
                >
                  {OUTPUT_DATA_FORMATS.map((f) => (
                    <option key={f} value={f}>
                      Saída: .{f.toUpperCase()}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={runDataConvert}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                >
                  Converter Agora
                </button>
                {outputText && (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 px-3 py-2 text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'Copiado!' : 'Copiar'}
                  </button>
                )}
                {outputBlob && (
                  <button
                    type="button"
                    onClick={() => triggerDownload(outputBlob.blob, outputBlob.filename)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Baixar .{outFormat.toUpperCase()}
                  </button>
                )}
              </div>
            </div>

            {dataError && (
              <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-500">
                {dataError}
              </div>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <div className="mb-1.5 text-[11px] font-mono font-semibold uppercase text-zinc-500">
                  Entrada (.{inFormat})
                </div>
                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  rows={14}
                  spellCheck={false}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3.5 font-mono text-xs text-zinc-900 dark:text-zinc-100 outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <div className="mb-1.5 text-[11px] font-mono font-semibold uppercase text-emerald-600 dark:text-emerald-400">
                  Saída (.{outFormat})
                </div>
                <textarea
                  value={outputText}
                  readOnly
                  placeholder="Clique em 'Converter Agora' para ver o resultado instantâneo..."
                  rows={14}
                  spellCheck={false}
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 p-3.5 font-mono text-xs text-emerald-700 dark:text-emerald-300 outline-none"
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Pack files */}
          <div className="space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
              <PackagePlus className="h-4 w-4 text-emerald-500" />
              Compactar Arquivos (ZIP / TAR / TAR.GZ / GZ)
            </h3>
            <DropZone
              onFiles={(fs) => setPackFiles((prev) => [...prev, ...fs])}
              multiple
              compact
              title="Arraste arquivos para empacotar"
              subtitle="Compressão DEFLATE/GZIP nível máximo (9), 100% lossless."
            />
            {packFiles.length > 0 && (
              <div className="space-y-3">
                <div className="max-h-48 overflow-y-auto space-y-1.5">
                  {packFiles.map((f, i) => (
                    <div
                      key={`${f.name}_${i}`}
                      className="flex items-center justify-between rounded-lg bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-zinc-800 dark:text-zinc-200">{f.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-zinc-500">{formatBytes(f.size)}</span>
                        <button
                          type="button"
                          onClick={() => setPackFiles((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-zinc-400 hover:text-red-500"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2">
                  <select
                    value={archiveTarget}
                    onChange={(e) => setArchiveTarget(e.target.value as 'zip' | 'tar' | 'tar.gz' | 'gz')}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 font-mono text-xs font-bold uppercase text-zinc-900 dark:text-zinc-100"
                  >
                    <option value="zip">.ZIP</option>
                    <option value="tar.gz">.TAR.GZ</option>
                    <option value="tar">.TAR</option>
                    <option value="gz">.GZ</option>
                  </select>
                  <button
                    type="button"
                    disabled={archiveBusy}
                    onClick={handlePack}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-emerald-400"
                  >
                    {archiveBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                    Gerar e Baixar .{archiveTarget.toUpperCase()}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Extract / inspect archives */}
          <div className="space-y-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/60 p-5">
            <h3 className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-zinc-100">
              <FolderOpen className="h-4 w-4 text-emerald-500" />
              Extrair & Inspecionar (.ZIP / .TAR / .TAR.GZ / .GZ)
            </h3>
            <DropZone
              onFiles={handleExtractArchive}
              accept=".zip,.tar,.gz,.tgz,.tar.gz"
              multiple={false}
              compact
              title="Arraste um arquivo compactado para abrir"
              subtitle="Veja todos os arquivos dentro e baixe individualmente ou converta de TAR.GZ ↔ ZIP."
            />
            {archiveError && <div className="text-xs text-red-500">{archiveError}</div>}
            {extractedEntries.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>
                    {extractedFromName} — <strong>{extractedEntries.length}</strong> arquivo(s)
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await createArchiveFromFiles(extractedEntries, 'zip', 'extraido');
                      triggerDownload(res.blob, res.filename);
                    }}
                    className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
                  >
                    Converter p/ .ZIP
                  </button>
                </div>
                <div className="max-h-56 overflow-y-auto space-y-1.5">
                  {extractedEntries.map((entry, idx) => (
                    <div
                      key={`${entry.name}_${idx}`}
                      className="flex items-center justify-between rounded-lg bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-mono text-zinc-800 dark:text-zinc-200">{entry.name}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono text-zinc-500">{formatBytes(entry.size)}</span>
                        <button
                          type="button"
                          onClick={() =>
                            triggerDownload(
                              new Blob([entry.data as unknown as BlobPart]),
                              entry.name.split('/').pop() || entry.name
                            )
                          }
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
        </div>
      )}
    </div>
  );
};
