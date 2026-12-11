import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getBaseName, getFileExtension } from '../types/formats';
import { serializeStructuredData } from './dataEngine';
import { canvasToBlob } from './imageEngine';

/**
 * Decode RTF text cleanly including Portuguese Latin-1 hex escapes (\'e3 -> ã) and \uNNNN escapes.
 */
function parseRtfToText(rtf: string): string {
  let out = '';
  let i = 0;
  let groupDepth = 0;
  let skipGroupDepth = -1;
  const skipDestinations = new Set([
    'fonttbl',
    'colortbl',
    'stylesheet',
    'info',
    'pict',
    'header',
    'footer',
    'listtable',
    'listoverridetable',
  ]);

  while (i < rtf.length) {
    const ch = rtf[i];
    if (ch === '{') {
      groupDepth++;
      i++;
      continue;
    }
    if (ch === '}') {
      if (skipGroupDepth === groupDepth) skipGroupDepth = -1;
      groupDepth = Math.max(0, groupDepth - 1);
      i++;
      continue;
    }
    if (skipGroupDepth !== -1) {
      i++;
      continue;
    }
    if (ch === '\\') {
      const next = rtf[i + 1];
      if (next === '\\' || next === '{' || next === '}') {
        out += next;
        i += 2;
        continue;
      }
      if (next === "'") {
        const hex = rtf.slice(i + 2, i + 4);
        const code = parseInt(hex, 16);
        if (!Number.isNaN(code)) {
          out += String.fromCharCode(code);
        }
        i += 4;
        continue;
      }
      if (next === '~') {
        out += ' ';
        i += 2;
        continue;
      }
      if (next === '\n' || next === '\r') {
        out += '\n';
        i += 2;
        continue;
      }
      if (next === '*') {
        skipGroupDepth = groupDepth;
        i += 2;
        continue;
      }

      const match = rtf.slice(i + 1).match(/^([a-zA-Z]+)(-?\d+)? ?/);
      if (match) {
        const word = match[1];
        const param = match[2];
        i += 1 + match[0].length;
        if (skipDestinations.has(word)) {
          skipGroupDepth = groupDepth;
        } else if (word === 'par' || word === 'line') {
          out += '\n';
        } else if (word === 'tab') {
          out += '\t';
        } else if (word === 'u' && param) {
          let code = parseInt(param, 10);
          if (code < 0) code += 65536;
          out += String.fromCharCode(code);
          // Skip fallback character
          if (rtf[i] === '?') i++;
        }
        continue;
      }
      i++;
      continue;
    }
    if (ch !== '\r' && ch !== '\n') {
      out += ch;
    }
    i++;
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Extract readable HTML & text from an EPUB archive using JSZip.
 */
async function extractEpub(file: File): Promise<{ html: string; text: string }> {
  const JSZip = (await import('jszip')).default;
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const htmlFiles = Object.keys(zip.files)
    .filter((name) => /\.(xhtml|html|htm)$/i.test(name) && !zip.files[name].dir)
    .sort();

  const htmlParts: string[] = [];
  const textParts: string[] = [];
  const parser = new DOMParser();

  for (const name of htmlFiles) {
    const raw = await zip.files[name].async('string');
    const doc = parser.parseFromString(raw, 'text/html');
    const bodyHtml = doc.body?.innerHTML?.trim();
    const bodyText = doc.body?.textContent?.replace(/\s+\n/g, '\n').trim();
    if (bodyHtml) htmlParts.push(`<section>${bodyHtml}</section>`);
    if (bodyText) textParts.push(bodyText);
  }

  return {
    html: htmlParts.join('\n<hr />\n') || '<p>(EPUB sem conteúdo textual legível)</p>',
    text: textParts.join('\n\n') || '',
  };
}

/**
 * Render clean multi-page PDF from formatted text (UTF-8 Portuguese safe via Canvas crisp A4 pages at 150 DPI
 * OR direct vector text via pdf-lib when pure WinAnsi).
 */
export async function textToCleanPdf(text: string, title = 'Documento'): Promise<Blob> {
  // Check if text has characters outside WinAnsi (emojis, symbols, CJK, etc.)
  const isWinAnsiSafe = /^[\x09\x0A\x0D\x20-\x7E\xA0-\xFF]*$/.test(text);

  if (isWinAnsiSafe) {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pageW = 595.28;
    const pageH = 841.89;
    const margin = 52;
    const fontSize = 10.5;
    const lineH = 15.5;
    const maxW = pageW - margin * 2;

    let page = pdfDoc.addPage([pageW, pageH]);
    let y = pageH - margin;

    // Header
    page.drawText(title.slice(0, 80), {
      x: margin,
      y,
      size: 14,
      font: boldFont,
      color: rgb(0.08, 0.1, 0.14),
    });
    y -= 26;

    const paragraphs = text.replace(/\r\n/g, '\n').split('\n');

    for (const para of paragraphs) {
      if (!para.trim()) {
        y -= lineH * 0.7;
        if (y < margin) {
          page = pdfDoc.addPage([pageW, pageH]);
          y = pageH - margin;
        }
        continue;
      }

      const words = para.split(/\s+/);
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, fontSize) <= maxW) {
          line = candidate;
        } else {
          if (line) {
            page.drawText(line, { x: margin, y, size: fontSize, font, color: rgb(0.14, 0.14, 0.17) });
            y -= lineH;
            if (y < margin) {
              page = pdfDoc.addPage([pageW, pageH]);
              y = pageH - margin;
            }
          }
          line = word;
        }
      }
      if (line) {
        page.drawText(line, { x: margin, y, size: fontSize, font, color: rgb(0.14, 0.14, 0.17) });
        y -= lineH;
        if (y < margin) {
          page = pdfDoc.addPage([pageW, pageH]);
          y = pageH - margin;
        }
      }
    }

    const bytes = await pdfDoc.save({ useObjectStreams: true });
    return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
  }

  // Full Unicode / Emoji / Rich text crisp 200-DPI Canvas -> PDF renderer
  return renderUnicodeTextToPdf(text, title);
}

async function renderUnicodeTextToPdf(text: string, title: string): Promise<Blob> {
  const pageW = 1240; // ~150 DPI A4
  const pageH = 1754;
  const margin = 96;
  const lineH = 34;
  const maxW = pageW - margin * 2;
  const pdfDoc = await PDFDocument.create();

  const makePageCanvas = () => {
    const c = document.createElement('canvas');
    c.width = pageW;
    c.height = pageH;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, pageW, pageH);
    ctx.fillStyle = '#18181b';
    ctx.font = '24px "Inter", system-ui, sans-serif';
    return { c, ctx };
  };

  const canvases: HTMLCanvasElement[] = [];
  let { c, ctx } = makePageCanvas();
  canvases.push(c);

  let y = margin + 12;
  ctx.font = 'bold 34px "Inter", system-ui, sans-serif';
  ctx.fillText(title.slice(0, 70), margin, y);
  y += 56;
  ctx.font = '24px "Inter", system-ui, sans-serif';

  for (const para of text.replace(/\r\n/g, '\n').split('\n')) {
    if (!para.trim()) {
      y += lineH * 0.7;
      if (y > pageH - margin) {
        ({ c, ctx } = makePageCanvas());
        canvases.push(c);
        y = margin + 24;
      }
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const w of words) {
      const cand = line ? `${line} ${w}` : w;
      if (ctx.measureText(cand).width <= maxW) {
        line = cand;
      } else {
        if (line) {
          ctx.fillText(line, margin, y);
          y += lineH;
          if (y > pageH - margin) {
            ({ c, ctx } = makePageCanvas());
            canvases.push(c);
            y = margin + 24;
          }
        }
        line = w;
      }
    }
    if (line) {
      ctx.fillText(line, margin, y);
      y += lineH;
      if (y > pageH - margin) {
        ({ c, ctx } = makePageCanvas());
        canvases.push(c);
        y = margin + 24;
      }
    }
  }

  for (const canvas of canvases) {
    const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
    const img = await pdfDoc.embedPng(await pngBlob.arrayBuffer());
    const p = pdfDoc.addPage([595.28, 841.89]);
    p.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
  }

  const bytes = await pdfDoc.save({ useObjectStreams: true });
  return new Blob([bytes as unknown as BlobPart], { type: 'application/pdf' });
}

async function renderTextToImage(text: string, title: string, ext: 'png' | 'jpg'): Promise<Blob> {
  const c = document.createElement('canvas');
  const width = 1240;
  const margin = 80;
  const lineH = 34;
  const lines: string[] = [];

  const measureCtx = c.getContext('2d')!;
  measureCtx.font = '24px "Inter", system-ui, sans-serif';
  const maxW = width - margin * 2;

  for (const para of text.replace(/\r\n/g, '\n').split('\n').slice(0, 120)) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let line = '';
    for (const w of words) {
      const cand = line ? `${line} ${w}` : w;
      if (measureCtx.measureText(cand).width <= maxW) {
        line = cand;
      } else {
        if (line) lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
  }

  c.width = width;
  c.height = Math.min(4096, Math.max(900, margin * 2 + 80 + lines.length * lineH));
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#18181b';
  ctx.font = 'bold 34px "Inter", system-ui, sans-serif';
  ctx.fillText(title, margin, margin + 20);
  ctx.font = '24px "Inter", system-ui, sans-serif';

  let y = margin + 80;
  for (const line of lines) {
    if (y > c.height - margin) break;
    ctx.fillText(line, margin, y);
    y += lineH;
  }

  return canvasToBlob(c, ext === 'jpg' ? 'image/jpeg' : 'image/png', 0.95);
}

async function textToDocx(text: string, title: string): Promise<Blob> {
  const { Document, Packer, Paragraph, HeadingLevel, TextRun } = await import('docx');
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const children = [
    new Paragraph({
      text: title,
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 200 },
    }),
    ...lines.map((line) => {
      const h1 = line.match(/^#\s+(.+)/);
      const h2 = line.match(/^##\s+(.+)/);
      const h3 = line.match(/^###\s+(.+)/);
      if (h1) return new Paragraph({ text: h1[1], heading: HeadingLevel.HEADING_1, spacing: { before: 200, after: 100 } });
      if (h2) return new Paragraph({ text: h2[1], heading: HeadingLevel.HEADING_2, spacing: { before: 160, after: 80 } });
      if (h3) return new Paragraph({ text: h3[1], heading: HeadingLevel.HEADING_3, spacing: { before: 120, after: 60 } });
      return new Paragraph({ children: [new TextRun({ text: line })], spacing: { after: 80 } });
    }),
  ];
  const doc = new Document({ sections: [{ children }] });
  return Packer.toBlob(doc);
}

function wrapHtmlDoc(bodyHtml: string, title: string): string {
  const escTitle = title.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escTitle}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; max-width: 840px; margin: 40px auto; padding: 0 24px; line-height: 1.65; color: #18181b; }
    pre, code { font-family: ui-monospace, monospace; background: #f4f4f5; border-radius: 6px; padding: 2px 6px; }
    pre { padding: 14px; overflow-x: auto; }
    table { border-collapse: collapse; width: 100%; margin: 16px 0; }
    th, td { border: 1px solid #d4d4d8; padding: 8px 12px; text-align: left; }
    th { background: #f4f4f5; }
  </style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
}

/**
 * Convert DOCX, Markdown, HTML, TXT, RTF, EPUB to any target document format.
 */
export async function convertDocumentFile(
  file: File,
  targetExt: string
): Promise<{ blob: Blob; filename: string; mime: string }> {
  const inExt = getFileExtension(file.name);
  const target = targetExt.toLowerCase();
  const baseName = getBaseName(file.name);

  let htmlContent = '';
  let plainText = '';
  let mdContent = '';

  if (inExt === 'docx') {
    const mammoth = await import('mammoth');
    const buf = await file.arrayBuffer();
    const [htmlRes, rawRes] = await Promise.all([
      mammoth.convertToHtml({ arrayBuffer: buf }),
      mammoth.extractRawText({ arrayBuffer: buf }),
    ]);
    htmlContent = htmlRes.value;
    plainText = rawRes.value.trim();
  } else if (inExt === 'md' || inExt === 'markdown') {
    mdContent = await file.text();
    const { marked } = await import('marked');
    htmlContent = await marked.parse(mdContent);
    plainText = mdContent.replace(/[#*_`>[\]()]/g, '').trim();
  } else if (inExt === 'html' || inExt === 'htm') {
    const raw = await file.text();
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    htmlContent = doc.body?.innerHTML || raw;
    plainText = doc.body?.textContent?.trim() || '';
  } else if (inExt === 'rtf') {
    plainText = parseRtfToText(await file.text());
    htmlContent = plainText
      .split('\n')
      .map((l) => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</p>`)
      .join('\n');
  } else if (inExt === 'epub') {
    const epub = await extractEpub(file);
    htmlContent = epub.html;
    plainText = epub.text;
  } else {
    // TXT or generic text
    plainText = await file.text();
    htmlContent = `<pre>${plainText.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
  }

  if (target === 'txt') {
    return {
      blob: new Blob([plainText], { type: 'text/plain;charset=utf-8' }),
      filename: `${baseName}.txt`,
      mime: 'text/plain',
    };
  }

  if (target === 'html') {
    const full = wrapHtmlDoc(htmlContent, baseName);
    return {
      blob: new Blob([full], { type: 'text/html;charset=utf-8' }),
      filename: `${baseName}.html`,
      mime: 'text/html',
    };
  }

  if (target === 'md') {
    if (!mdContent) {
      const TurndownService = (await import('turndown')).default;
      const td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
      mdContent = td.turndown(htmlContent || plainText);
    }
    return {
      blob: new Blob([mdContent], { type: 'text/markdown;charset=utf-8' }),
      filename: `${baseName}.md`,
      mime: 'text/markdown',
    };
  }

  if (target === 'json') {
    const payload = JSON.stringify(
      { filename: file.name, lines: plainText.split(/\r?\n/), text: plainText },
      null,
      2
    );
    return {
      blob: new Blob([payload], { type: 'application/json;charset=utf-8' }),
      filename: `${baseName}.json`,
      mime: 'application/json',
    };
  }

  if (target === 'docx') {
    const blob = await textToDocx(mdContent || plainText, baseName);
    return {
      blob,
      filename: `${baseName}.docx`,
      mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    };
  }

  if (target === 'pdf') {
    const blob = await textToCleanPdf(plainText, baseName);
    return { blob, filename: `${baseName}.pdf`, mime: 'application/pdf' };
  }

  if (target === 'png' || target === 'jpg') {
    const blob = await renderTextToImage(plainText, baseName, target);
    return {
      blob,
      filename: `${baseName}.${target}`,
      mime: target === 'jpg' ? 'image/jpeg' : 'image/png',
    };
  }

  if (target === 'base64') {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = btoa(bin);
    return {
      blob: new Blob([b64], { type: 'text/plain;charset=utf-8' }),
      filename: `${baseName}.base64.txt`,
      mime: 'text/plain',
    };
  }

  throw new Error(`Conversão de documento não suportada: .${inExt} → .${target}`);
}

/**
 * Convert Spreadsheets (XLSX, XLS, ODS, CSV, TSV) to ANY tabular / document / data format.
 */
export async function convertSpreadsheetFile(
  file: File,
  targetExt: string
): Promise<{ blob: Blob; filename: string; mime: string }> {
  const XLSX = await import('xlsx');
  const baseName = getBaseName(file.name);
  const target = targetExt.toLowerCase();
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: 'array' });
  const firstSheetName = wb.SheetNames[0];
  const sheet = wb.Sheets[firstSheetName];

  if (target === 'xlsx') {
    const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
    return {
      blob: new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      filename: `${baseName}.xlsx`,
      mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  if (target === 'ods') {
    const out = XLSX.write(wb, { bookType: 'ods', type: 'array' }) as ArrayBuffer;
    return {
      blob: new Blob([out], { type: 'application/vnd.oasis.opendocument.spreadsheet' }),
      filename: `${baseName}.ods`,
      mime: 'application/vnd.oasis.opendocument.spreadsheet',
    };
  }

  if (target === 'csv') {
    const csv = XLSX.utils.sheet_to_csv(sheet);
    return { blob: new Blob([csv], { type: 'text/csv;charset=utf-8' }), filename: `${baseName}.csv`, mime: 'text/csv' };
  }

  if (target === 'tsv') {
    const tsv = XLSX.utils.sheet_to_csv(sheet, { FS: '\t' });
    return {
      blob: new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' }),
      filename: `${baseName}.tsv`,
      mime: 'text/tab-separated-values',
    };
  }

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });

  if (target === 'pdf') {
    const txt = XLSX.utils.sheet_to_csv(sheet, { FS: '  |  ' });
    const blob = await textToCleanPdf(txt, `${baseName} (${firstSheetName})`);
    return { blob, filename: `${baseName}.pdf`, mime: 'application/pdf' };
  }

  // JSON, YAML, XML, HTML, MD, SQL, TXT reuse dataEngine cleanly
  const res = await serializeStructuredData(rows, target, baseName);
  const part: BlobPart = typeof res.content === 'string' ? res.content : (res.content as unknown as BlobPart);
  return {
    blob: new Blob([part], { type: res.mime }),
    filename: `${baseName}.${res.ext}`,
    mime: res.mime,
  };
}
