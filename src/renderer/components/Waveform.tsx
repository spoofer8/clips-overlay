import React, { useMemo } from 'react';

interface Props {
  peaks: number[];
  color: string;
  height?: number;
  progress?: number; // 0..1
  opacity?: number;
}

export function Waveform({ peaks, color, height = 22, progress = 0, opacity = 0.9 }: Props): JSX.Element {
  const id = React.useId();
  const path = useMemo(() => buildPath(peaks, 300, height), [peaks, height]);
  const mirror = useMemo(() => buildPath(peaks.slice().reverse(), 300, height, true), [peaks, height]);
  const safeProgress = Math.max(0, Math.min(1, progress));

  return (
    <div style={{ position: 'relative', height, width: '100%' }}>
      <svg viewBox={`0 0 300 ${height}`} preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
        <defs>
          <linearGradient id={`wf-${id}`} x1="0" y1="0" x2="1" y2="0">
            <stop offset={safeProgress} stopColor={color} stopOpacity={opacity} />
            <stop offset={safeProgress} stopColor={color} stopOpacity={opacity * 0.35} />
            <stop offset="1" stopColor={color} stopOpacity={opacity * 0.35} />
          </linearGradient>
        </defs>
        <path d={path} stroke={`url(#wf-${id})`} strokeWidth={1} fill="none" />
        <path d={mirror} stroke={`url(#wf-${id})`} strokeWidth={1} fill="none" opacity={0.55} />
      </svg>
    </div>
  );
}

function buildPath(peaks: number[], width: number, height: number, mirror = false): string {
  if (peaks.length === 0) return `M 0 ${height / 2} L ${width} ${height / 2}`;
  const half = height / 2;
  const usable = half - 2;
  const N = peaks.length;
  let d = `M 0 ${half}`;
  for (let i = 0; i < N; i++) {
    const x = (i / Math.max(1, N - 1)) * width;
    const env = Math.sin((i / N) * Math.PI) * 0.7 + 0.3;
    const a = peaks[i] * env * usable * (mirror ? -1 : 1);
    d += ` L ${x.toFixed(1)} ${(half + a).toFixed(1)}`;
  }
  return d;
}
