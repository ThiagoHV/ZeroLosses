import React, { useEffect, useRef, useState } from 'react';
import { MoveHorizontal, Pause, Play, RotateCcw } from 'lucide-react';
import { formatBytes } from '../types/formats';

interface BeforeAfterSliderProps {
  type: 'image' | 'video';
  originalUrl: string;
  processedUrl: string;
  originalSize: number;
  processedSize: number;
  originalLabel?: string;
  processedLabel?: string;
}

export const BeforeAfterSlider: React.FC<BeforeAfterSliderProps> = ({
  type,
  originalUrl,
  processedUrl,
  originalSize,
  processedSize,
  originalLabel = 'Original',
  processedLabel = 'ZeroLosses',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const origVideoRef = useRef<HTMLVideoElement | null>(null);
  const procVideoRef = useRef<HTMLVideoElement | null>(null);

  const [position, setPosition] = useState(50);
  const [dragging, setDragging] = useState(false);
  const [playing, setPlaying] = useState(false);

  const updateFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setPosition(Math.max(2, Math.min(98, pct)));
  };

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: MouseEvent) => updateFromClientX(e.clientX);
    const onTouchMove = (e: TouchEvent) => {
      if (e.touches[0]) updateFromClientX(e.touches[0].clientX);
    };
    const onUp = () => setDragging(false);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('touchmove', onTouchMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('touchend', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('touchend', onUp);
    };
  }, [dragging]);

  const togglePlay = async () => {
    const v1 = origVideoRef.current;
    const v2 = procVideoRef.current;
    if (!v1 || !v2) return;
    if (playing) {
      v1.pause();
      v2.pause();
      setPlaying(false);
    } else {
      v2.currentTime = v1.currentTime;
      try {
        await Promise.all([v1.play(), v2.play()]);
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const restartVideos = () => {
    const v1 = origVideoRef.current;
    const v2 = procVideoRef.current;
    if (!v1 || !v2) return;
    v1.currentTime = 0;
    v2.currentTime = 0;
  };

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-zinc-500 dark:text-zinc-400">
          Arraste a divisória para comparar nitidez pixel a pixel
        </span>
        {type === 'video' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 px-3 py-1.5 font-medium text-zinc-900 dark:text-zinc-100 hover:border-emerald-500/50"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? 'Pausar Sincronizado' : 'Reproduzir Sincronizado'}
            </button>
            <button
              type="button"
              onClick={restartVideos}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 px-2.5 py-1.5 text-zinc-600 dark:text-zinc-300 hover:border-emerald-500/50"
              title="Reiniciar"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>

      <div
        ref={containerRef}
        onMouseDown={(e) => {
          setDragging(true);
          updateFromClientX(e.clientX);
        }}
        onTouchStart={(e) => {
          setDragging(true);
          if (e.touches[0]) updateFromClientX(e.touches[0].clientX);
        }}
        className="relative aspect-video w-full select-none overflow-hidden rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-950 cursor-ew-resize"
      >
        {/* Right / Bottom layer: Processed (ZeroLosses) */}
        {type === 'image' ? (
          <img
            src={processedUrl}
            alt="Resultado processado"
            draggable={false}
            className="h-full w-full object-contain"
          />
        ) : (
          <video
            ref={procVideoRef}
            src={processedUrl}
            muted
            loop
            playsInline
            className="h-full w-full object-contain"
          />
        )}

        {/* Left / Top clipped layer: Original */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          {type === 'image' ? (
            <img
              src={originalUrl}
              alt="Arquivo original"
              draggable={false}
              className="h-full w-full object-contain"
            />
          ) : (
            <video
              ref={origVideoRef}
              src={originalUrl}
              muted
              loop
              playsInline
              onEnded={() => setPlaying(false)}
              className="h-full w-full object-contain"
            />
          )}
        </div>

        {/* Badges */}
        <div className="pointer-events-none absolute left-3 top-3 rounded-lg bg-zinc-950/80 px-2.5 py-1 text-xs font-mono text-zinc-100 backdrop-blur-md border border-white/10">
          {originalLabel} • <span className="text-zinc-300">{formatBytes(originalSize)}</span>
        </div>
        <div className="pointer-events-none absolute right-3 top-3 rounded-lg bg-emerald-950/85 px-2.5 py-1 text-xs font-mono text-emerald-200 backdrop-blur-md border border-emerald-500/30">
          {processedLabel} • <span className="font-semibold text-emerald-300">{formatBytes(processedSize)}</span>
        </div>

        {/* Vertical divider handle */}
        <div
          className="pointer-events-none absolute inset-y-0 z-20 w-0.5 bg-emerald-400 shadow-[0_0_12px_rgba(16,185,129,0.9)]"
          style={{ left: `${position}%` }}
        >
          <div className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-emerald-200 bg-emerald-500 text-zinc-950 shadow-lg">
            <MoveHorizontal className="h-4 w-4" />
          </div>
        </div>
      </div>
    </div>
  );
};
