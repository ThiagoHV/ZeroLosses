import { getBaseName, getFileExtension } from '../types/formats';

export interface ArchiveEntry {
  name: string;
  data: Uint8Array;
  size: number;
}

/**
 * Pure POSIX USTAR TAR writer (zero external dependency, 100% lossless).
 */
export function createTar(entries: ArchiveEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const blocks: Uint8Array[] = [];

  for (const entry of entries) {
    const header = new Uint8Array(512);
    const nameBytes = encoder.encode(entry.name.slice(0, 99));
    header.set(nameBytes, 0);

    // Mode: 0000644\0
    header.set(encoder.encode('0000644\0'), 100);
    // UID & GID
    header.set(encoder.encode('0000000\0'), 108);
    header.set(encoder.encode('0000000\0'), 116);
    // Size in octal (11 chars + \0)
    const sizeOctal = entry.data.length.toString(8).padStart(11, '0') + '\0';
    header.set(encoder.encode(sizeOctal), 124);
    // Mtime in octal
    const mtimeOctal = Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0';
    header.set(encoder.encode(mtimeOctal), 136);
    // Checksum placeholder: 8 spaces
    header.fill(0x20, 148, 156);
    // Typeflag '0' (regular file)
    header[156] = 0x30;
    // USTAR magic & version
    header.set(encoder.encode('ustar\0'), 257);
    header.set(encoder.encode('00'), 263);

    // Compute unsigned checksum
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += header[i];
    const chksum = sum.toString(8).padStart(6, '0') + '\0 ';
    header.set(encoder.encode(chksum), 148);

    blocks.push(header);
    blocks.push(entry.data);
    const pad = (512 - (entry.data.length % 512)) % 512;
    if (pad > 0) blocks.push(new Uint8Array(pad));
  }

  // Two 512-byte zero blocks mark end-of-archive
  blocks.push(new Uint8Array(1024));

  const totalLen = blocks.reduce((acc, b) => acc + b.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const b of blocks) {
    out.set(b, offset);
    offset += b.length;
  }
  return out;
}

/**
 * Pure POSIX USTAR TAR reader.
 */
export function parseTar(bytes: Uint8Array): ArchiveEntry[] {
  const decoder = new TextDecoder();
  const entries: ArchiveEntry[] = [];
  let offset = 0;

  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512);
    // Check for empty block
    let isZero = true;
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        isZero = false;
        break;
      }
    }
    if (isZero) break;

    const rawName = decoder.decode(header.subarray(0, 100)).replace(/\0.*$/, '').trim();
    const rawPrefix = decoder.decode(header.subarray(345, 500)).replace(/\0.*$/, '').trim();
    const fullName = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;
    const rawSize = decoder.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim();
    const size = parseInt(rawSize, 8) || 0;
    const typeFlag = header[156];

    offset += 512;
    if (typeFlag === 0x30 || typeFlag === 0) {
      const data = bytes.slice(offset, offset + size);
      if (fullName) entries.push({ name: fullName, data, size });
    }
    const padded = Math.ceil(size / 512) * 512;
    offset += padded;
  }

  return entries;
}

export async function extractArchive(file: File): Promise<ArchiveEntry[]> {
  const ext = getFileExtension(file.name);
  const buf = new Uint8Array(await file.arrayBuffer());

  if (ext === 'zip') {
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(buf);
    const entries: ArchiveEntry[] = [];
    for (const [name, obj] of Object.entries(zip.files)) {
      if (obj.dir) continue;
      const data = await obj.async('uint8array');
      entries.push({ name, data, size: data.length });
    }
    return entries;
  }

  if (ext === 'tar') {
    return parseTar(buf);
  }

  if (ext === 'tar.gz' || ext === 'tgz') {
    const { gunzipSync } = await import('fflate');
    const tarBytes = gunzipSync(buf);
    return parseTar(tarBytes);
  }

  if (ext === 'gz') {
    const { gunzipSync } = await import('fflate');
    const inner = gunzipSync(buf);
    // Check if inner is a tar archive
    const tarAttempt = parseTar(inner);
    if (tarAttempt.length > 0 && inner.length >= 512 && inner[257] === 0x75 && inner[258] === 0x73) {
      return tarAttempt;
    }
    const outName = getBaseName(file.name) || 'arquivo_extraido';
    return [{ name: outName, data: inner, size: inner.length }];
  }

  throw new Error(`Formato compactado não suportado para extração: .${ext}`);
}

export async function createArchiveFromFiles(
  files: { name: string; data: Uint8Array }[],
  targetExt: 'zip' | 'tar' | 'tar.gz' | 'gz',
  baseName = 'zerolosses-pack'
): Promise<{ blob: Blob; filename: string; mime: string }> {
  if (targetExt === 'zip') {
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    for (const f of files) {
      zip.file(f.name, f.data);
    }
    const blob = await zip.generateAsync({
      type: 'blob',
      compression: 'DEFLATE',
      compressionOptions: { level: 9 },
    });
    return { blob, filename: `${baseName}.zip`, mime: 'application/zip' };
  }

  if (targetExt === 'tar') {
    const tarBytes = createTar(files.map((f) => ({ ...f, size: f.data.length })));
    return {
      blob: new Blob([tarBytes as unknown as BlobPart], { type: 'application/x-tar' }),
      filename: `${baseName}.tar`,
      mime: 'application/x-tar',
    };
  }

  const { gzipSync } = await import('fflate');
  if (targetExt === 'tar.gz') {
    const tarBytes = createTar(files.map((f) => ({ ...f, size: f.data.length })));
    const gzBytes = gzipSync(tarBytes, { level: 9 });
    return {
      blob: new Blob([gzBytes as unknown as BlobPart], { type: 'application/gzip' }),
      filename: `${baseName}.tar.gz`,
      mime: 'application/gzip',
    };
  }

  // .gz (single file or tar-wrapped if multiple)
  const payload =
    files.length === 1 ? files[0].data : createTar(files.map((f) => ({ ...f, size: f.data.length })));
  const gzBytes = gzipSync(payload, { level: 9 });
  return {
    blob: new Blob([gzBytes as unknown as BlobPart], { type: 'application/gzip' }),
    filename: files.length === 1 ? `${files[0].name}.gz` : `${baseName}.tar.gz`,
    mime: 'application/gzip',
  };
}

export async function convertArchive(
  file: File,
  targetExt: 'zip' | 'tar' | 'tar.gz' | 'gz'
): Promise<{ blob: Blob; filename: string; mime: string }> {
  const entries = await extractArchive(file);
  const baseName = getBaseName(file.name);
  return createArchiveFromFiles(entries, targetExt, baseName);
}
