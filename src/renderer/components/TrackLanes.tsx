import React from 'react';
import { useAppStore, type UiTrack } from '../store/appStore';

const LANE_HEIGHT = 22;
const MIN_LEN = 0.05; // seconds; the smallest trimmed part a track can have

// One lane per audio track under the timeline: its waveform, with the parts outside
// its trim shaded and two handles to set the trim. Trims are clip seconds, limited to the
// selection at export time.
export function TrackLanes({ duration }: { duration: number }): JSX.Element | null {
  const tracks = useAppStore((s) => s.tracks);
  const setTrackTrim = useAppStore((s) => s.setTrackTrim);
  if (tracks.length === 0 || duration <= 0) return null;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
      {tracks.map((t) => (
        <Lane key={t.index} track={t} duration={duration} onTrim={(i, o) => setTrackTrim(t.index, i, o)} />
      ))}
    </div>
  );
}

function Lane({
  track,
  duration,
  onTrim
}: {
  track: UiTrack;
  duration: number;
  onTrim: (trimIn: number | null, trimOut: number | null) => void;
}): JSX.Element {
  const laneRef = React.useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = React.useState<'in' | 'out' | null>(null);

  const inSec = track.trimIn ?? 0;
  const outSec = track.trimOut ?? duration;
  const inFrac = Math.max(0, Math.min(1, inSec / duration));
  const outFrac = Math.max(0, Math.min(1, outSec / duration));

  React.useEffect(() => {
    if (!drag) return;
    const onMove = (e: MouseEvent) => {
      const el = laneRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const t = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)) * duration;
      if (drag === 'in') {
        const v = Math.max(0, Math.min(t, outSec - MIN_LEN));
        onTrim(v <= 0 ? null : v, track.trimOut);
      } else {
        const v = Math.max(inSec + MIN_LEN, Math.min(t, duration));
        onTrim(track.trimIn, v >= duration ? null : v);
      }
    };
    const onUp = () => setDrag(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    // onTrim is a fresh closure each render; the drag reads the latest values from the props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag, duration, inSec, outSec, track.trimIn, track.trimOut]);

  const muted = track.muted;
  return (
    <div
      ref={laneRef}
      style={{
        position: 'relative',
        height: LANE_HEIGHT,
        borderRadius: 4,
        overflow: 'hidden',
        background: 'rgba(255,255,255,0.04)',
        opacity: muted ? 0.45 : 1
      }}
    >
      <svg
        viewBox={`0 0 ${track.peaks.length} ${LANE_HEIGHT}`}
        preserveAspectRatio="none"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        {track.peaks.map((p, i) => {
          const h = Math.max(0.6, p * (LANE_HEIGHT - 4));
          return <rect key={i} x={i + 0.15} y={(LANE_HEIGHT - h) / 2} width={0.7} height={h} fill={track.color} opacity={0.9} />;
        })}
      </svg>
      {/* Shade the parts of the clip this track is not heard in. */}
      {inFrac > 0 && <Shade left={0} width={inFrac * 100} />}
      {outFrac < 1 && <Shade left={outFrac * 100} width={(1 - outFrac) * 100} />}
      <span style={{ position: 'absolute', left: 6, top: 3, fontSize: 10, color: 'rgba(255,255,255,0.75)', pointerEvents: 'none' }}>
        {track.name}
      </span>
      <Handle side="in" fraction={inFrac} active={drag === 'in'} onDown={() => setDrag('in')} />
      <Handle side="out" fraction={outFrac} active={drag === 'out'} onDown={() => setDrag('out')} />
    </div>
  );
}

function Shade({ left, width }: { left: number; width: number }): JSX.Element {
  return (
    <div
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: `${left}%`,
        width: `${width}%`,
        background: 'rgba(0,0,0,0.55)',
        pointerEvents: 'none'
      }}
    />
  );
}

function Handle({
  side,
  fraction,
  active,
  onDown
}: {
  side: 'in' | 'out';
  fraction: number;
  active: boolean;
  onDown: () => void;
}): JSX.Element {
  return (
    <div
      role="separator"
      aria-label={side === 'in' ? 'Track start' : 'Track end'}
      onMouseDown={(e) => {
        e.stopPropagation();
        e.preventDefault();
        onDown();
      }}
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: `calc(${fraction * 100}% - 3px)`,
        width: 6,
        cursor: 'ew-resize',
        background: active ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.55)',
        borderRadius: 2
      }}
    />
  );
}
