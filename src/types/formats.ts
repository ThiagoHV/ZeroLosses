export type FormatCategory =
  | 'video'
  | 'audio'
  | 'image'
  | 'pdf'
  | 'document'
  | 'spreadsheet'
  | 'data'
  | 'archive';

export interface FormatSpec {
  ext: string;
  label: string;
  category: FormatCategory;
  mime: string;
  lossless?: boolean;
  description: string;
}

export const FORMAT_SPECS: Record<string, FormatSpec> = {
  // Video
  mp4: { ext: 'mp4', label: 'MP4', category: 'video', mime: 'video/mp4', description: 'Universal (H.264 / H.265 / AV1)' },
  mov: { ext: 'mov', label: 'MOV', category: 'video', mime: 'video/quicktime', description: 'Apple QuickTime' },
  mkv: { ext: 'mkv', label: 'MKV', category: 'video', mime: 'video/x-matroska', description: 'Matroska (Remux & Multi-codec)' },
  webm: { ext: 'webm', label: 'WebM', category: 'video', mime: 'video/webm', description: 'Web VP9 / AV1 Alta Eficiência' },
  avi: { ext: 'avi', label: 'AVI', category: 'video', mime: 'video/x-msvideo', description: 'Audio Video Interleave' },
  wmv: { ext: 'wmv', label: 'WMV', category: 'video', mime: 'video/x-ms-wmv', description: 'Windows Media Video' },
  flv: { ext: 'flv', label: 'FLV', category: 'video', mime: 'video/x-flv', description: 'Flash Video' },
  m4v: { ext: 'm4v', label: 'M4V', category: 'video', mime: 'video/x-m4v', description: 'Apple MPEG-4 Video' },
  mpg: { ext: 'mpg', label: 'MPG', category: 'video', mime: 'video/mpeg', description: 'MPEG-1/2 Video' },
  mpeg: { ext: 'mpeg', label: 'MPEG', category: 'video', mime: 'video/mpeg', description: 'MPEG Video' },
  ts: { ext: 'ts', label: 'TS', category: 'video', mime: 'video/mp2t', description: 'MPEG Transport Stream' },
  m2ts: { ext: 'm2ts', label: 'M2TS', category: 'video', mime: 'video/mp2t', description: 'Blu-ray Transport Stream' },
  '3gp': { ext: '3gp', label: '3GP', category: 'video', mime: 'video/3gpp', description: 'Mobile 3GPP' },
  ogv: { ext: 'ogv', label: 'OGV', category: 'video', mime: 'video/ogg', description: 'Ogg Theora Video' },
  vob: { ext: 'vob', label: 'VOB', category: 'video', mime: 'video/x-ms-vob', description: 'DVD Video Object' },
  mxf: { ext: 'mxf', label: 'MXF', category: 'video', mime: 'application/mxf', description: 'Broadcast MXF' },
  apng: { ext: 'apng', label: 'APNG', category: 'image', mime: 'image/apng', lossless: true, description: 'PNG Animado Sem Perda' },

  // Audio
  mp3: { ext: 'mp3', label: 'MP3', category: 'audio', mime: 'audio/mpeg', description: 'Áudio Universal até 320 kbps' },
  wav: { ext: 'wav', label: 'WAV', category: 'audio', mime: 'audio/wav', lossless: true, description: 'PCM Sem Perda (Estúdio)' },
  flac: { ext: 'flac', label: 'FLAC', category: 'audio', mime: 'audio/flac', lossless: true, description: 'Compressão Sem Perda Real' },
  m4a: { ext: 'm4a', label: 'M4A', category: 'audio', mime: 'audio/mp4', description: 'AAC Alta Qualidade' },
  aac: { ext: 'aac', label: 'AAC', category: 'audio', mime: 'audio/aac', description: 'Advanced Audio Coding' },
  ogg: { ext: 'ogg', label: 'OGG', category: 'audio', mime: 'audio/ogg', description: 'Ogg Vorbis' },
  opus: { ext: 'opus', label: 'OPUS', category: 'audio', mime: 'audio/opus', description: 'Máxima Eficiência Moderna' },
  wma: { ext: 'wma', label: 'WMA', category: 'audio', mime: 'audio/x-ms-wma', description: 'Windows Media Audio' },
  aiff: { ext: 'aiff', label: 'AIFF', category: 'audio', mime: 'audio/aiff', lossless: true, description: 'Apple Sem Perda' },
  aif: { ext: 'aif', label: 'AIF', category: 'audio', mime: 'audio/aiff', lossless: true, description: 'Apple Sem Perda' },
  ac3: { ext: 'ac3', label: 'AC3', category: 'audio', mime: 'audio/ac3', description: 'Dolby Digital Audio' },
  amr: { ext: 'amr', label: 'AMR', category: 'audio', mime: 'audio/amr', description: 'Voz Mobile AMR' },
  weba: { ext: 'weba', label: 'WEBA', category: 'audio', mime: 'audio/webm', description: 'WebM Audio' },

  // Image
  png: { ext: 'png', label: 'PNG', category: 'image', mime: 'image/png', lossless: true, description: 'Sem Perda + Transparência' },
  jpg: { ext: 'jpg', label: 'JPG', category: 'image', mime: 'image/jpeg', description: 'JPEG Fotográfico' },
  jpeg: { ext: 'jpeg', label: 'JPEG', category: 'image', mime: 'image/jpeg', description: 'JPEG Fotográfico' },
  jfif: { ext: 'jfif', label: 'JFIF', category: 'image', mime: 'image/jpeg', description: 'JPEG JFIF' },
  webp: { ext: 'webp', label: 'WebP', category: 'image', mime: 'image/webp', lossless: true, description: 'Web Ultra-leve (Lossless/Lossy)' },
  avif: { ext: 'avif', label: 'AVIF', category: 'image', mime: 'image/avif', description: 'Nova Geração AV1 Image' },
  gif: { ext: 'gif', label: 'GIF', category: 'image', mime: 'image/gif', description: 'Imagem / Animação Paleta 2-Pass' },
  bmp: { ext: 'bmp', label: 'BMP', category: 'image', mime: 'image/bmp', lossless: true, description: 'Bitmap Sem Perda' },
  ico: { ext: 'ico', label: 'ICO', category: 'image', mime: 'image/x-icon', lossless: true, description: 'Favicon Multi-Resolução' },
  tiff: { ext: 'tiff', label: 'TIFF', category: 'image', mime: 'image/tiff', lossless: true, description: 'Gráfica & Impressão Sem Perda' },
  tif: { ext: 'tif', label: 'TIF', category: 'image', mime: 'image/tiff', lossless: true, description: 'Gráfica & Impressão Sem Perda' },
  svg: { ext: 'svg', label: 'SVG', category: 'image', mime: 'image/svg+xml', lossless: true, description: 'Vetorial Escalável' },
  heic: { ext: 'heic', label: 'HEIC', category: 'image', mime: 'image/heic', description: 'Foto Apple iPhone HEIF' },
  heif: { ext: 'heif', label: 'HEIF', category: 'image', mime: 'image/heif', description: 'High Efficiency Image' },

  // PDF
  pdf: { ext: 'pdf', label: 'PDF', category: 'pdf', mime: 'application/pdf', lossless: true, description: 'Documento Portátil Universal' },

  // Documents
  docx: { ext: 'docx', label: 'DOCX', category: 'document', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', description: 'Microsoft Word' },
  md: { ext: 'md', label: 'Markdown', category: 'document', mime: 'text/markdown', lossless: true, description: 'Markdown (.md)' },
  markdown: { ext: 'markdown', label: 'Markdown', category: 'document', mime: 'text/markdown', lossless: true, description: 'Markdown' },
  html: { ext: 'html', label: 'HTML', category: 'document', mime: 'text/html', lossless: true, description: 'Página Web HTML5' },
  htm: { ext: 'htm', label: 'HTM', category: 'document', mime: 'text/html', lossless: true, description: 'Página Web HTML' },
  txt: { ext: 'txt', label: 'TXT', category: 'document', mime: 'text/plain', lossless: true, description: 'Texto Puro UTF-8' },
  rtf: { ext: 'rtf', label: 'RTF', category: 'document', mime: 'application/rtf', description: 'Rich Text Format' },
  epub: { ext: 'epub', label: 'EPUB', category: 'document', mime: 'application/epub+zip', description: 'E-book EPUB' },

  // Spreadsheets
  xlsx: { ext: 'xlsx', label: 'XLSX', category: 'spreadsheet', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', lossless: true, description: 'Microsoft Excel' },
  xls: { ext: 'xls', label: 'XLS', category: 'spreadsheet', mime: 'application/vnd.ms-excel', description: 'Excel Legado' },
  ods: { ext: 'ods', label: 'ODS', category: 'spreadsheet', mime: 'application/vnd.oasis.opendocument.spreadsheet', lossless: true, description: 'LibreOffice Planilha' },
  csv: { ext: 'csv', label: 'CSV', category: 'spreadsheet', mime: 'text/csv', lossless: true, description: 'Valores Separados por Vírgula' },
  tsv: { ext: 'tsv', label: 'TSV', category: 'spreadsheet', mime: 'text/tab-separated-values', lossless: true, description: 'Valores Separados por TAB' },

  // Structured Data
  json: { ext: 'json', label: 'JSON', category: 'data', mime: 'application/json', lossless: true, description: 'JavaScript Object Notation' },
  yaml: { ext: 'yaml', label: 'YAML', category: 'data', mime: 'application/yaml', lossless: true, description: 'YAML Config & Dados' },
  yml: { ext: 'yml', label: 'YML', category: 'data', mime: 'application/yaml', lossless: true, description: 'YAML Config' },
  xml: { ext: 'xml', label: 'XML', category: 'data', mime: 'application/xml', lossless: true, description: 'Extensible Markup' },
  toml: { ext: 'toml', label: 'TOML', category: 'data', mime: 'application/toml', lossless: true, description: 'Config TOML' },
  ini: { ext: 'ini', label: 'INI', category: 'data', mime: 'text/plain', lossless: true, description: 'Arquivo INI' },
  env: { ext: 'env', label: 'ENV', category: 'data', mime: 'text/plain', lossless: true, description: 'Variáveis de Ambiente' },
  sql: { ext: 'sql', label: 'SQL', category: 'data', mime: 'application/sql', lossless: true, description: 'Script SQL INSERT' },
  base64: { ext: 'base64', label: 'Base64', category: 'data', mime: 'text/plain', lossless: true, description: 'Data URI / Base64 (.txt)' },

  // Archives
  zip: { ext: 'zip', label: 'ZIP', category: 'archive', mime: 'application/zip', lossless: true, description: 'Arquivo Compactado ZIP' },
  tar: { ext: 'tar', label: 'TAR', category: 'archive', mime: 'application/x-tar', lossless: true, description: 'Tape Archive Sem Perda' },
  gz: { ext: 'gz', label: 'GZIP', category: 'archive', mime: 'application/gzip', lossless: true, description: 'Compressão GZIP' },
  tgz: { ext: 'tgz', label: 'TAR.GZ', category: 'archive', mime: 'application/gzip', lossless: true, description: 'Tarball Comprimido (.tar.gz)' },
  'tar.gz': { ext: 'tar.gz', label: 'TAR.GZ', category: 'archive', mime: 'application/gzip', lossless: true, description: 'Tarball Comprimido' },
};

const VIDEO_TARGETS = [
  'mp4',
  'webm',
  'mkv',
  'mov',
  'avi',
  'ts',
  'ogv',
  '3gp',
  'flv',
  'gif',
  'apng',
  'webp',
  'mp3',
  'wav',
  'flac',
  'm4a',
  'ogg',
  'opus',
  'aiff',
  'png',
  'jpg',
];

const AUDIO_TARGETS = ['mp3', 'wav', 'flac', 'm4a', 'ogg', 'opus', 'aiff', 'ac3'];

const IMAGE_TARGETS = ['png', 'jpg', 'webp', 'avif', 'pdf', 'bmp', 'ico', 'tiff', 'gif', 'svg', 'base64'];

const PDF_TARGETS = ['png', 'jpg', 'webp', 'avif', 'bmp', 'tiff', 'ico', 'docx', 'txt', 'md', 'html', 'json'];

const SPREADSHEET_TARGETS = ['xlsx', 'ods', 'csv', 'tsv', 'json', 'yaml', 'xml', 'html', 'md', 'sql', 'pdf', 'txt'];

const DATA_TARGETS = ['json', 'yaml', 'xml', 'toml', 'csv', 'tsv', 'ini', 'env', 'md', 'html', 'sql', 'xlsx', 'txt'];

export const CONVERSION_MATRIX: Record<string, string[]> = {
  // Video inputs
  mp4: VIDEO_TARGETS,
  mov: VIDEO_TARGETS,
  mkv: VIDEO_TARGETS,
  webm: VIDEO_TARGETS,
  avi: VIDEO_TARGETS,
  wmv: VIDEO_TARGETS,
  flv: VIDEO_TARGETS,
  m4v: VIDEO_TARGETS,
  mpg: VIDEO_TARGETS,
  mpeg: VIDEO_TARGETS,
  ts: VIDEO_TARGETS,
  m2ts: VIDEO_TARGETS,
  '3gp': VIDEO_TARGETS,
  ogv: VIDEO_TARGETS,
  vob: VIDEO_TARGETS,
  mxf: VIDEO_TARGETS,

  // Audio inputs
  mp3: AUDIO_TARGETS,
  wav: AUDIO_TARGETS,
  flac: AUDIO_TARGETS,
  m4a: AUDIO_TARGETS,
  aac: AUDIO_TARGETS,
  ogg: AUDIO_TARGETS,
  opus: AUDIO_TARGETS,
  wma: AUDIO_TARGETS,
  aiff: AUDIO_TARGETS,
  aif: AUDIO_TARGETS,
  ac3: AUDIO_TARGETS,
  amr: AUDIO_TARGETS,
  weba: AUDIO_TARGETS,

  // Image inputs
  png: IMAGE_TARGETS,
  jpg: IMAGE_TARGETS,
  jpeg: IMAGE_TARGETS,
  jfif: IMAGE_TARGETS,
  webp: IMAGE_TARGETS,
  avif: IMAGE_TARGETS,
  gif: [...IMAGE_TARGETS, 'mp4', 'webm'],
  bmp: IMAGE_TARGETS,
  ico: IMAGE_TARGETS,
  tiff: IMAGE_TARGETS,
  tif: IMAGE_TARGETS,
  svg: IMAGE_TARGETS,
  heic: IMAGE_TARGETS,
  heif: IMAGE_TARGETS,

  // PDF input
  pdf: PDF_TARGETS,

  // Documents
  docx: ['pdf', 'html', 'md', 'txt', 'png', 'jpg', 'base64'],
  md: ['pdf', 'docx', 'html', 'txt', 'json'],
  markdown: ['pdf', 'docx', 'html', 'txt', 'json'],
  html: ['pdf', 'docx', 'md', 'txt', 'png'],
  htm: ['pdf', 'docx', 'md', 'txt', 'png'],
  txt: ['pdf', 'docx', 'html', 'md', 'json', 'base64'],
  rtf: ['pdf', 'docx', 'html', 'md', 'txt'],
  epub: ['pdf', 'docx', 'html', 'md', 'txt'],

  // Spreadsheets
  xlsx: SPREADSHEET_TARGETS,
  xls: SPREADSHEET_TARGETS,
  ods: SPREADSHEET_TARGETS,
  csv: SPREADSHEET_TARGETS,
  tsv: SPREADSHEET_TARGETS,

  // Structured data
  json: DATA_TARGETS,
  yaml: DATA_TARGETS,
  yml: DATA_TARGETS,
  xml: DATA_TARGETS,
  toml: DATA_TARGETS,
  ini: DATA_TARGETS,
  env: DATA_TARGETS,

  // Archives
  zip: ['tar', 'tar.gz', 'gz'],
  tar: ['zip', 'tar.gz', 'gz'],
  gz: ['zip', 'tar'],
  tgz: ['zip', 'tar'],
  'tar.gz': ['zip', 'tar'],
};

export function getFileExtension(filename: string): string {
  const lower = filename.toLowerCase().trim();
  if (lower.endsWith('.tar.gz')) return 'tar.gz';
  const dot = lower.lastIndexOf('.');
  if (dot === -1 || dot === lower.length - 1) return '';
  return lower.slice(dot + 1);
}

export function getBaseName(filename: string): string {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.tar.gz')) return filename.slice(0, -7);
  const dot = filename.lastIndexOf('.');
  return dot > 0 ? filename.slice(0, dot) : filename;
}

export function detectCategory(ext: string, mime?: string): FormatCategory {
  const spec = FORMAT_SPECS[ext];
  if (spec) return spec.category;
  if (mime) {
    if (mime.startsWith('video/')) return 'video';
    if (mime.startsWith('audio/')) return 'audio';
    if (mime.startsWith('image/')) return 'image';
    if (mime === 'application/pdf') return 'pdf';
    if (mime.startsWith('text/')) return 'document';
  }
  return 'document';
}

export function getTargetFormats(inputExt: string): string[] {
  const targets = CONVERSION_MATRIX[inputExt];
  if (!targets) return ['zip', 'base64', 'txt'];
  return targets;
}

export function getDefaultTarget(inputExt: string): string {
  switch (inputExt) {
    case 'pdf':
      return 'png';
    case 'png':
      return 'pdf';
    case 'jpg':
    case 'jpeg':
    case 'jfif':
      return 'webp';
    case 'webp':
    case 'avif':
    case 'heic':
    case 'heif':
    case 'svg':
    case 'bmp':
    case 'tiff':
    case 'tif':
    case 'ico':
      return 'png';
    case 'mp4':
      return 'mp4';
    case 'mov':
    case 'mkv':
    case 'avi':
    case 'wmv':
    case 'flv':
    case 'webm':
    case 'ts':
    case 'm2ts':
    case '3gp':
    case 'ogv':
      return 'mp4';
    case 'wav':
    case 'aiff':
    case 'aif':
      return 'flac';
    case 'mp3':
    case 'm4a':
    case 'aac':
    case 'ogg':
    case 'opus':
    case 'wma':
    case 'flac':
      return 'mp3';
    case 'docx':
    case 'md':
    case 'markdown':
    case 'html':
    case 'htm':
    case 'txt':
    case 'rtf':
    case 'epub':
      return 'pdf';
    case 'xlsx':
    case 'xls':
    case 'ods':
      return 'csv';
    case 'csv':
    case 'tsv':
      return 'xlsx';
    case 'json':
      return 'yaml';
    case 'yaml':
    case 'yml':
    case 'xml':
    case 'toml':
    case 'ini':
    case 'env':
      return 'json';
    case 'zip':
      return 'tar.gz';
    case 'tar':
    case 'gz':
    case 'tgz':
    case 'tar.gz':
      return 'zip';
    default:
      return getTargetFormats(inputExt)[0] ?? 'zip';
  }
}

export function getTotalConversionPairs(): number {
  let count = 0;
  for (const [input, outputs] of Object.entries(CONVERSION_MATRIX)) {
    for (const out of outputs) {
      if (out !== input || detectCategory(input) === 'video' || detectCategory(input) === 'image' || detectCategory(input) === 'audio') {
        count++;
      }
    }
  }
  return count;
}

export function formatBytes(bytes: number, decimals = 2): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(k)), sizes.length - 1);
  return `${(bytes / Math.pow(k, i)).toFixed(i === 0 ? 0 : decimals)} ${sizes[i]}`;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}
