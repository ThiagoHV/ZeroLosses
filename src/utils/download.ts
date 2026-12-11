import { formatBytes } from '../types/formats';

export function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadMultipleAsZip(
  items: { blob: Blob; filename: string }[],
  zipFilename = 'zerolosses-arquivos.zip'
) {
  const JSZip = (await import('jszip')).default;
  const zip = new JSZip();
  const usedNames = new Map<string, number>();

  for (const item of items) {
    let name = item.filename;
    const count = usedNames.get(name) ?? 0;
    if (count > 0) {
      const dot = name.lastIndexOf('.');
      name = dot > 0 ? `${name.slice(0, dot)}_${count}${name.slice(dot)}` : `${name}_${count}`;
    }
    usedNames.set(item.filename, count + 1);
    zip.file(name, item.blob);
  }

  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  triggerDownload(blob, zipFilename);
}

export function getSavingsInfo(originalBytes: number, outputBytes: number) {
  const saved = originalBytes - outputBytes;
  const pct = originalBytes > 0 ? (saved / originalBytes) * 100 : 0;
  return {
    savedBytes: Math.max(0, saved),
    percent: Math.round(pct * 10) / 10,
    isSmaller: outputBytes < originalBytes,
    label:
      outputBytes < originalBytes
        ? `-${Math.round(pct * 10) / 10}% (${formatBytes(saved)} economizados)`
        : `+${Math.abs(Math.round(pct * 10) / 10)}%`,
  };
}
