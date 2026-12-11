import { getBaseName, getFileExtension } from '../types/formats';

export type StructuredFormat =
  | 'json'
  | 'yaml'
  | 'yml'
  | 'xml'
  | 'toml'
  | 'csv'
  | 'tsv'
  | 'ini'
  | 'env'
  | 'md'
  | 'html'
  | 'sql'
  | 'xlsx'
  | 'txt';

function escapeCsvCell(val: unknown, delimiter = ','): string {
  if (val === null || val === undefined) return '';
  const str = typeof val === 'object' ? JSON.stringify(val) : String(val);
  if (str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseDelimited(text: string, delimiter: string): Record<string, unknown>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  const nonEmpty = rows.filter((r) => r.some((cell) => cell.trim() !== ''));
  if (nonEmpty.length === 0) return [];
  const headers = nonEmpty[0].map((h, idx) => h.trim() || `col_${idx + 1}`);
  return nonEmpty.slice(1).map((cells) => {
    const obj: Record<string, unknown> = {};
    headers.forEach((h, idx) => {
      const raw = cells[idx] ?? '';
      if (raw === 'true') obj[h] = true;
      else if (raw === 'false') obj[h] = false;
      else if (raw !== '' && !Number.isNaN(Number(raw)) && raw.trim() === raw) obj[h] = Number(raw);
      else obj[h] = raw;
    });
    return obj;
  });
}

function parseIni(text: string): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  let currentSection: Record<string, unknown> = result;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';') || line.startsWith('#')) continue;
    const secMatch = line.match(/^\[(.+)\]$/);
    if (secMatch) {
      const name = secMatch[1].trim();
      result[name] = result[name] || {};
      currentSection = result[name] as Record<string, unknown>;
      continue;
    }
    const eq = line.indexOf('=');
    if (eq > 0) {
      const key = line.slice(0, eq).trim();
      let val: string = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      currentSection[key] = val;
    }
  }
  return result;
}

function parseEnv(text: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const cleaned = line.startsWith('export ') ? line.slice(7).trim() : line;
    const eq = cleaned.indexOf('=');
    if (eq > 0) {
      const key = cleaned.slice(0, eq).trim();
      let val = cleaned.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      result[key] = val;
    }
  }
  return result;
}

function flattenObject(obj: Record<string, unknown>, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flattenObject(v as Record<string, unknown>, key));
    } else {
      out[key] = v;
    }
  }
  return out;
}

function toRows(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) {
    return data.map((item) => {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        return flattenObject(item as Record<string, unknown>);
      }
      return { value: item };
    });
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    const keys = Object.keys(obj);
    if (keys.length === 1 && Array.isArray(obj[keys[0]])) {
      return toRows(obj[keys[0]]);
    }
    return [flattenObject(obj)];
  }
  return [{ value: data }];
}

function serializeDelimited(data: unknown, delimiter: string): string {
  const rows = toRows(data);
  if (rows.length === 0) return '';
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const lines = [headers.map((h) => escapeCsvCell(h, delimiter)).join(delimiter)];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(row[h], delimiter)).join(delimiter));
  }
  return lines.join('\n');
}

function serializeIni(data: unknown): string {
  const lines: string[] = [];
  if (!data || typeof data !== 'object') return `value = ${String(data)}\n`;
  const obj = Array.isArray(data)
    ? Object.fromEntries(data.map((item, i) => [`item_${i + 1}`, item]))
    : (data as Record<string, unknown>);

  const topPrimitives: [string, unknown][] = [];
  const sections: [string, Record<string, unknown>][] = [];

  for (const [k, v] of Object.entries(obj)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      sections.push([k, flattenObject(v as Record<string, unknown>)]);
    } else {
      topPrimitives.push([k, v]);
    }
  }

  for (const [k, v] of topPrimitives) {
    lines.push(`${k} = ${typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')}`);
  }
  for (const [sec, vals] of sections) {
    if (lines.length > 0) lines.push('');
    lines.push(`[${sec}]`);
    for (const [k, v] of Object.entries(vals)) {
      lines.push(`${k} = ${typeof v === 'object' ? JSON.stringify(v) : String(v ?? '')}`);
    }
  }
  return lines.join('\n') + '\n';
}

function serializeEnv(data: unknown): string {
  const rows = toRows(data);
  const flat = rows.length === 1 ? rows[0] : flattenObject(Object.fromEntries(rows.map((r, i) => [`ROW_${i + 1}`, r])));
  return (
    Object.entries(flat)
      .map(([k, v]) => {
        const envKey = k.replace(/[^a-zA-Z0-9_]/g, '_').toUpperCase();
        const raw = typeof v === 'object' ? JSON.stringify(v) : String(v ?? '');
        const escaped = /\s|#|=/.test(raw) ? `"${raw.replace(/"/g, '\\"')}"` : raw;
        return `${envKey}=${escaped}`;
      })
      .join('\n') + '\n'
  );
}

function serializeMarkdownTable(data: unknown): string {
  const rows = toRows(data);
  if (rows.length === 0) return '_Sem dados_';
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const esc = (v: unknown) =>
    (v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v))
      .replace(/\|/g, '\\|')
      .replace(/\r?\n/g, ' ');
  const headerLine = `| ${headers.map(esc).join(' | ')} |`;
  const sepLine = `| ${headers.map(() => '---').join(' | ')} |`;
  const body = rows.map((r) => `| ${headers.map((h) => esc(r[h])).join(' | ')} |`);
  return [headerLine, sepLine, ...body].join('\n');
}

function serializeHtmlTable(data: unknown, title = 'Tabela Convertida'): string {
  const rows = toRows(data);
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${esc(title)}</title>
<style>
  body { font-family: system-ui, sans-serif; padding: 24px; background: #0b0b0f; color: #f4f4f5; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { border: 1px solid #27272a; padding: 10px 14px; text-align: left; }
  th { background: #18181b; color: #34d399; font-weight: 600; }
  tr:nth-child(even) { background: #111114; }
</style>
</head>
<body>
  <table>
    <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
    <tbody>
      ${rows.map((r) => `<tr>${headers.map((h) => `<td>${esc(typeof r[h] === 'object' ? JSON.stringify(r[h]) : r[h])}</td>`).join('')}</tr>`).join('\n      ')}
    </tbody>
  </table>
</body>
</html>`;
}

function serializeSql(data: unknown, tableName = 'dados'): string {
  const rows = toRows(data);
  if (rows.length === 0) return '-- Nenhum registro encontrado\n';
  const safeTable = tableName.replace(/[^a-zA-Z0-9_]/g, '_') || 'dados';
  const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
  const colDefs = headers.map((h) => `  "${h.replace(/"/g, '""')}" TEXT`).join(',\n');
  const createStmt = `CREATE TABLE IF NOT EXISTS "${safeTable}" (\n${colDefs}\n);\n\n`;
  const inserts = rows.map((row) => {
    const vals = headers.map((h) => {
      const v = row[h];
      if (v === null || v === undefined) return 'NULL';
      if (typeof v === 'number' || typeof v === 'boolean') return String(v);
      const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
      return `'${s.replace(/'/g, "''")}'`;
    });
    return `INSERT INTO "${safeTable}" (${headers.map((h) => `"${h.replace(/"/g, '""')}"`).join(', ')}) VALUES (${vals.join(', ')});`;
  });
  return createStmt + inserts.join('\n') + '\n';
}

export async function parseStructuredText(text: string, format: string): Promise<unknown> {
  const ext = format.toLowerCase();
  if (ext === 'json') {
    return JSON.parse(text);
  }
  if (ext === 'yaml' || ext === 'yml') {
    const yaml = await import('js-yaml');
    return yaml.load(text);
  }
  if (ext === 'xml') {
    const { XMLParser } = await import('fast-xml-parser');
    const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
    return parser.parse(text);
  }
  if (ext === 'toml') {
    const toml = await import('smol-toml');
    return toml.parse(text);
  }
  if (ext === 'csv') {
    return parseDelimited(text, ',');
  }
  if (ext === 'tsv') {
    return parseDelimited(text, '\t');
  }
  if (ext === 'ini') {
    return parseIni(text);
  }
  if (ext === 'env') {
    return parseEnv(text);
  }
  throw new Error(`Formato de entrada de dados não suportado: .${ext}`);
}

export async function serializeStructuredData(
  data: unknown,
  targetFormat: string,
  baseName = 'dados'
): Promise<{ content: string | Uint8Array; mime: string; ext: string }> {
  const ext = targetFormat.toLowerCase();

  if (ext === 'json') {
    return { content: JSON.stringify(data, null, 2), mime: 'application/json', ext: 'json' };
  }
  if (ext === 'yaml' || ext === 'yml') {
    const yaml = await import('js-yaml');
    return { content: yaml.dump(data, { indent: 2, lineWidth: 120 }), mime: 'application/yaml', ext: 'yaml' };
  }
  if (ext === 'xml') {
    const { XMLBuilder } = await import('fast-xml-parser');
    const builder = new XMLBuilder({ ignoreAttributes: false, format: true, indentBy: '  ' });
    const wrapped = Array.isArray(data) ? { root: { item: data } } : { root: data };
    return {
      content: `<?xml version="1.0" encoding="UTF-8"?>\n${builder.build(wrapped)}`,
      mime: 'application/xml',
      ext: 'xml',
    };
  }
  if (ext === 'toml') {
    const toml = await import('smol-toml');
    const obj =
      data && typeof data === 'object' && !Array.isArray(data)
        ? (data as Record<string, unknown>)
        : { items: data };
    return { content: toml.stringify(obj), mime: 'application/toml', ext: 'toml' };
  }
  if (ext === 'csv') {
    return { content: serializeDelimited(data, ','), mime: 'text/csv', ext: 'csv' };
  }
  if (ext === 'tsv') {
    return { content: serializeDelimited(data, '\t'), mime: 'text/tab-separated-values', ext: 'tsv' };
  }
  if (ext === 'ini') {
    return { content: serializeIni(data), mime: 'text/plain', ext: 'ini' };
  }
  if (ext === 'env') {
    return { content: serializeEnv(data), mime: 'text/plain', ext: 'env' };
  }
  if (ext === 'md') {
    return { content: serializeMarkdownTable(data), mime: 'text/markdown', ext: 'md' };
  }
  if (ext === 'html') {
    return { content: serializeHtmlTable(data, baseName), mime: 'text/html', ext: 'html' };
  }
  if (ext === 'sql') {
    return { content: serializeSql(data, baseName), mime: 'application/sql', ext: 'sql' };
  }
  if (ext === 'xlsx') {
    const XLSX = await import('xlsx');
    const rows = toRows(data);
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Dados');
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    return {
      content: new Uint8Array(out),
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ext: 'xlsx',
    };
  }
  if (ext === 'txt') {
    const str = typeof data === 'string' ? data : JSON.stringify(data, null, 2);
    return { content: str, mime: 'text/plain', ext: 'txt' };
  }

  throw new Error(`Formato destino de dados não suportado: .${ext}`);
}

export async function convertStructuredFile(
  file: File,
  targetExt: string
): Promise<{ blob: Blob; filename: string; mime: string }> {
  const inExt = getFileExtension(file.name);
  const baseName = getBaseName(file.name);
  const text = await file.text();
  const parsed = await parseStructuredText(text, inExt);
  const res = await serializeStructuredData(parsed, targetExt, baseName);
  const blobPart: BlobPart =
    typeof res.content === 'string' ? res.content : (res.content as unknown as BlobPart);
  const blob = new Blob([blobPart], { type: res.mime });
  return { blob, filename: `${baseName}.${res.ext}`, mime: res.mime };
}
