export interface EngineCapabilities {
  crossOriginIsolated: boolean;
  hardwareConcurrency: number;
  webCodecsSupported: boolean;
  supportedVideoEncoders: {
    avc: boolean;
    hevc: boolean;
    vp9: boolean;
    av1: boolean;
  };
  avifEncodeSupported: boolean;
  webpEncodeSupported: boolean;
  fileSystemAccessSupported: boolean;
}

let cachedCapabilities: EngineCapabilities | null = null;

async function canEncodeCodec(codec: string): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return false;
  }
  try {
    const res = await VideoEncoder.isConfigSupported({
      codec,
      width: 1280,
      height: 720,
      bitrate: 2_500_000,
      framerate: 30,
    });
    return Boolean(res.supported);
  } catch {
    return false;
  }
}

async function canCanvasEncode(mime: string): Promise<boolean> {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.8));
    return Boolean(blob && blob.type === mime);
  } catch {
    return false;
  }
}

export async function detectCapabilities(): Promise<EngineCapabilities> {
  if (cachedCapabilities) return cachedCapabilities;

  const crossOriginIsolated =
    typeof globalThis !== 'undefined' &&
    Boolean((globalThis as unknown as { crossOriginIsolated?: boolean }).crossOriginIsolated) &&
    typeof SharedArrayBuffer !== 'undefined';

  const hardwareConcurrency =
    typeof navigator !== 'undefined' && navigator.hardwareConcurrency
      ? navigator.hardwareConcurrency
      : 4;

  const webCodecsSupported =
    typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';

  const [avc, hevc, vp9, av1, avifEncodeSupported, webpEncodeSupported] = await Promise.all([
    canEncodeCodec('avc1.640028'),
    canEncodeCodec('hvc1.1.6.L120.90'),
    canEncodeCodec('vp09.00.41.08'),
    canEncodeCodec('av01.0.08M.08'),
    canCanvasEncode('image/avif'),
    canCanvasEncode('image/webp'),
  ]);

  cachedCapabilities = {
    crossOriginIsolated,
    hardwareConcurrency,
    webCodecsSupported,
    supportedVideoEncoders: { avc, hevc, vp9, av1 },
    avifEncodeSupported,
    webpEncodeSupported,
    fileSystemAccessSupported: typeof window !== 'undefined' && 'showSaveFilePicker' in window,
  };

  return cachedCapabilities;
}
