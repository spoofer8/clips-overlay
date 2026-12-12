import React from 'react';
import { audioGraph } from '../audio/audioGraph';

interface Props {
  trackIndex: number;
  color: string;
  height?: number;
  barCount?: number;
  active?: boolean; // muted/bypassed tracks idle to a flat baseline
}

// Reactive EQ-style visualizer. Bars are mirrored above/below the centerline
// and driven by the live AnalyserNode of the matching track — so when you
// hear a bass thump in Discord, the left bars jump; vocals jump the mids.
//
// We update DOM attributes imperatively per frame to avoid React reconciling
// 28 children at 60 fps for every track in the mixer.
export function Waveform({ trackIndex, color, height = 22, barCount = 28, active = true }: Props): JSX.Element {
  const rectsRef = React.useRef<(SVGRectElement | null)[]>([]);
  const dataRef = React.useRef<Uint8Array>(new Uint8Array(barCount));
  const smoothedRef = React.useRef<Float32Array>(new Float32Array(barCount));

  // Resize buffers if barCount changes.
  if (dataRef.current.length !== barCount) {
    dataRef.current = new Uint8Array(barCount);
    smoothedRef.current = new Float32Array(barCount);
    rectsRef.current.length = barCount;
  }

  React.useEffect(() => {
    let raf = 0;
    const half = height / 2;
    const usable = half - 1;
    if (!active) {
      smoothedRef.current.fill(0);
      for (const rect of rectsRef.current) {
        rect?.setAttribute('y', String(half - 0.8));
        rect?.setAttribute('height', '1.6');
      }
      return;
    }
    const tick = () => {
      audioGraph.getFrequencyBars(trackIndex, dataRef.current);
      for (let i = 0; i < barCount; i++) {
        // Slight perceptual curve so quiet bands don't look completely flat.
        const target = (dataRef.current[i] / 255) ** 0.7;
        const prev = smoothedRef.current[i];
        // Fast attack, slow decay — looks musical instead of jittery.
        const next = target > prev ? prev * 0.35 + target * 0.65 : prev * 0.82 + target * 0.18;
        smoothedRef.current[i] = next;
        const h = Math.max(1.6, next * usable * 2);
        const rect = rectsRef.current[i];
        if (rect) {
          rect.setAttribute('y', String(half - h / 2));
          rect.setAttribute('height', String(h));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [trackIndex, height, barCount, active]);

  // Internal viewBox width — SVG scales to fill its container regardless.
  const SLOT = 6;
  const W = barCount * SLOT;

  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      preserveAspectRatio="none"
      style={{ width: '100%', height, display: 'block' }}
    >
      {Array.from({ length: barCount }).map((_, i) => (
        <rect
          key={i}
          ref={(el) => {
            rectsRef.current[i] = el;
          }}
          x={i * SLOT + 1}
          y={height / 2 - 0.8}
          width={SLOT - 2}
          height={1.6}
          rx={(SLOT - 2) / 2}
          fill={color}
          opacity={0.85}
        />
      ))}
    </svg>
  );
}
