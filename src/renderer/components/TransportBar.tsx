import React from 'react';
import { TrackLanes } from './TrackLanes';
import {
  ChevronFirst,
  ChevronLast,
  Pause,
  Play,
  Repeat,
  Scissors,
  Tag,
  Upload
} from 'lucide-react';
import type { ThumbnailStrip } from '../../shared/types';
import { timecode } from '../lib/format';
import { clipUrl } from '../lib/clipUrl';

const SPEEDS = [0.1, 0.25, 0.5, 1, 1.5, 2] as const;

interface Props {
  playing: boolean;
  currentTime: number;
  duration: number;
  speed: number;
  inPoint: number | null;
  outPoint: number | null;
  looping: boolean;
  fps: number;
  thumbnails: ThumbnailStrip | null;
  onPlay: () => void;
  onPause: () => void;
  onSeek: (t: number) => void;
  onSetSpeed: (s: number) => void;
  onStepForward: () => void;
  onStepBack: () => void;
  onToggleLoop: () => void;
  onSetIn: () => void;
  onSetOut: () => void;
  onSetInAt: (t: number) => void;
  onSetOutAt: (t: number) => void;
  onClearMarks: () => void;
  onAddTag: () => void;
  onExport: () => void;
}

// 'press': the mouse is down on the empty timeline. It becomes 'select' once it moves a few
// pixels; a press with no movement is a click, which scrubs.
type DragKind = 'in' | 'out' | 'press' | 'select';
const SELECT_THRESHOLD_PX = 4;

export function TransportBar(props: Props): JSX.Element {
  const {
    playing,
    currentTime,
    duration,
    speed,
    inPoint,
    outPoint,
    looping,
    fps,
    thumbnails,
    onPlay,
    onPause,
    onSeek,
    onSetSpeed,
    onStepForward,
    onStepBack,
    onToggleLoop,
    onSetIn,
    onSetOut,
    onSetInAt,
    onSetOutAt,
    onClearMarks,
    onAddTag,
    onExport
  } = props;

  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const [drag, setDrag] = React.useState<DragKind | null>(null);
  const anchorRef = React.useRef<{ x: number; t: number } | null>(null);

  const fraction = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const inFrac = duration > 0 && inPoint != null ? Math.max(0, Math.min(1, inPoint / duration)) : null;
  const outFrac = duration > 0 && outPoint != null ? Math.max(0, Math.min(1, outPoint / duration)) : null;
  const hasSelection = inFrac != null && outFrac != null && outFrac > inFrac;

  const timeFromEvent = React.useCallback(
    (e: { clientX: number }) => {
      const el = trackRef.current;
      if (!el || duration <= 0) return null;
      const rect = el.getBoundingClientRect();
      const clamped = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      return clamped * duration;
    },
    [duration]
  );

  React.useEffect(() => {
    if (!drag) return;
    const onMove = (e: MouseEvent) => {
      const t = timeFromEvent(e);
      if (t == null) return;
      if (drag === 'press') {
        const anchor = anchorRef.current;
        if (!anchor || Math.abs(e.clientX - anchor.x) < SELECT_THRESHOLD_PX) return;
        setDrag('select');
      } else if (drag === 'select') {
        const anchor = anchorRef.current;
        if (!anchor) return;
        const a = Math.min(anchor.t, t);
        const b = Math.max(anchor.t, t);
        if (b - a >= 0.05) {
          onSetInAt(a);
          onSetOutAt(b);
        }
      } else if (drag === 'in') {
        const max = outPoint != null ? outPoint - 0.05 : duration;
        onSetInAt(Math.max(0, Math.min(t, max)));
      } else {
        const min = inPoint != null ? inPoint + 0.05 : 0;
        onSetOutAt(Math.max(min, Math.min(t, duration)));
      }
    };
    const onUp = () => setDrag(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [drag, duration, inPoint, outPoint, onSeek, onSetInAt, onSetOutAt, timeFromEvent]);

  return (
    <div
      style={{
        position: 'absolute',
        left: 14,
        right: 14,
        bottom: 14,
        background: 'rgba(0,0,0,0.5)',
        backdropFilter: 'blur(28px) saturate(1.6)',
        WebkitBackdropFilter: 'blur(28px) saturate(1.6)',
        border: '1px solid rgba(255,255,255,0.12)',
        borderRadius: 14,
        padding: '10px 14px'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
        <div style={tcStyle(0.85)}>{timecode(currentTime, fps || 60)}</div>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
        <div
          ref={trackRef}
          onContextMenu={(e) => e.preventDefault()}
          onMouseDownCapture={(e) => {
            if (e.button !== 2) return;
            e.preventDefault();
            e.stopPropagation();
            anchorRef.current = null;
            setDrag(null);
            onClearMarks();
          }}
          onMouseDown={(e) => {
            if (e.button !== 0) return;
            // Press on the empty timeline: a click scrubs, a drag selects (see onMove).
            // Drag-handle mousedowns stop propagation, so they don't reach here.
            const t = timeFromEvent(e);
            if (t != null) {
              anchorRef.current = { x: e.clientX, t };
              onSeek(t);
              setDrag('press');
            }
          }}
          style={{ position: 'relative', height: 24, display: 'flex', alignItems: 'center', cursor: 'pointer' }}
        >
          <div
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              top: 4,
              bottom: 4,
              borderRadius: 4,
              overflow: 'hidden',
              display: 'flex',
              gap: 1,
              background: 'rgba(255,255,255,0.05)'
            }}
          >
            {(thumbnails?.paths ?? Array.from({ length: 24 }).map(() => null)).map((src, i) => (
              <div
                key={i}
                style={{
                  flex: 1,
                  background: src
                    ? `url(${clipUrl(src)}) center/cover no-repeat`
                    : 'rgba(255,255,255,0.04)',
                  opacity: hasSelection ? 0.3 : 0.55
                }}
              />
            ))}
          </div>

          {/* Selection highlight between in and out */}
          {hasSelection && (
            <div
              style={{
                position: 'absolute',
                left: `${inFrac * 100}%`,
                width: `${(outFrac - inFrac) * 100}%`,
                top: 4,
                bottom: 4,
                background: 'rgba(255,255,255,0.16)',
                border: '1px solid rgba(255,255,255,0.3)',
                borderLeftWidth: 0,
                borderRightWidth: 0,
                pointerEvents: 'none'
              }}
            />
          )}

          {/* Playhead progress fill (dimmed when a selection is active so it
              doesn't compete with the highlight visually). */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              width: `${fraction * 100}%`,
              top: 6,
              bottom: 6,
              background: 'linear-gradient(90deg, rgba(255,255,255,0.15), rgba(255,255,255,0.35))',
              borderRadius: 3,
              mixBlendMode: 'overlay',
              pointerEvents: 'none',
              opacity: hasSelection ? 0.4 : 1
            }}
          />

          {/* Trim handles — two draggable "freeze frame" markers */}
          {inFrac != null && (
            <TrimHandle
              side="in"
              fraction={inFrac}
              dragging={drag === 'in'}
              onMouseDown={(e) => {
                e.stopPropagation();
                setDrag('in');
              }}
            />
          )}
          {outFrac != null && (
            <TrimHandle
              side="out"
              fraction={outFrac}
              dragging={drag === 'out'}
              onMouseDown={(e) => {
                e.stopPropagation();
                setDrag('out');
              }}
            />
          )}

          {/* Playhead line + knob */}
          <div
            style={{
              position: 'absolute',
              left: `${fraction * 100}%`,
              top: -2,
              bottom: -2,
              width: 2,
              background: '#fff',
              boxShadow: '0 0 12px rgba(255,255,255,0.8)',
              pointerEvents: 'none'
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: `calc(${fraction * 100}% - 5px)`,
              top: -4,
              width: 12,
              height: 12,
              borderRadius: '50%',
              background: '#fff',
              pointerEvents: 'none'
            }}
          />
        </div>
        <TrackLanes duration={duration} />
        </div>
        <div style={{ ...tcStyle(0.55), textAlign: 'right' }}>
          {hasSelection
            ? `${timecode(outPoint! - inPoint!, fps || 60)} sel`
            : timecode(duration, fps || 60)}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="icon-btn" style={iconBtnStyle(28)} title="Step back 1 frame (,)" onClick={onStepBack}>
            <ChevronFirst size={14} />
          </button>
          {playing ? (
            <button
              onClick={onPause}
              title="Pause (Space)"
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                border: 'none',
                background: '#fff',
                color: '#000',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer'
              }}
            >
              <Pause size={14} fill="currentColor" />
            </button>
          ) : (
            <button
              onClick={onPlay}
              title={hasSelection ? 'Play selection (Space)' : 'Play (Space)'}
              style={{
                width: 38,
                height: 38,
                borderRadius: '50%',
                border: 'none',
                background: '#fff',
                color: '#000',
                display: 'grid',
                placeItems: 'center',
                cursor: 'pointer'
              }}
            >
              <Play size={14} fill="currentColor" />
            </button>
          )}
          <button className="icon-btn" style={iconBtnStyle(28)} title="Step forward 1 frame (.)" onClick={onStepForward}>
            <ChevronLast size={14} />
          </button>
        </div>

        <div style={{ width: 1, height: 22, background: 'rgba(255,255,255,0.12)' }} />

        <div style={{ display: 'flex', gap: 4 }}>
          {SPEEDS.map((s) => {
            const active = Math.abs(s - speed) < 0.01;
            return (
              <button
                key={s}
                onClick={() => onSetSpeed(s)}
                style={{
                  fontSize: 10,
                  fontFamily: '"JetBrains Mono", monospace',
                  padding: '4px 8px',
                  borderRadius: 6,
                  background: active ? 'rgba(255,255,255,0.95)' : 'transparent',
                  color: active ? '#000' : 'rgba(255,255,255,0.6)',
                  fontWeight: active ? 600 : 400,
                  border: 'none',
                  cursor: 'pointer'
                }}
              >
                {s}x
              </button>
            );
          })}
        </div>

        <div style={{ flex: 1 }} />

        <div style={{ display: 'flex', gap: 6, color: 'rgba(255,255,255,0.7)' }}>
          <button
            className="icon-btn"
            data-active={looping || undefined}
            style={iconBtnStyle(28)}
            title="Loop selection"
            onClick={onToggleLoop}
          >
            <Repeat size={14} />
          </button>
          <button
            className="icon-btn"
            data-active={inPoint != null || undefined}
            style={iconBtnStyle(28)}
            title="Set in point at playhead (I)"
            onClick={onSetIn}
          >
            <span style={{ fontSize: 10, fontWeight: 700, fontFamily: '"JetBrains Mono", monospace' }}>I</span>
          </button>
          <button
            className="icon-btn"
            data-active={outPoint != null || undefined}
            style={iconBtnStyle(28)}
            title="Set out point at playhead (O)"
            onClick={onSetOut}
          >
            <span style={{ fontSize: 10, fontWeight: 700, fontFamily: '"JetBrains Mono", monospace' }}>O</span>
          </button>
          <button
            className="icon-btn"
            style={iconBtnStyle(28)}
            title="Clear in/out"
            onClick={onClearMarks}
          >
            <Scissors size={14} />
          </button>
          <button className="icon-btn" style={iconBtnStyle(28)} title="Edit tag sidecar" onClick={onAddTag}>
            <Tag size={14} />
          </button>
        </div>

        <button
          onClick={onExport}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 8,
            background: '#fff',
            color: '#000',
            border: 'none',
            fontSize: 11,
            fontWeight: 600,
            cursor: 'pointer'
          }}
        >
          <Upload size={12} /> Export Range
        </button>
      </div>
    </div>
  );
}

interface HandleProps {
  side: 'in' | 'out';
  fraction: number;
  dragging: boolean;
  onMouseDown: (e: React.MouseEvent) => void;
}

function TrimHandle({ side, fraction, dragging, onMouseDown }: HandleProps): JSX.Element {
  const isIn = side === 'in';
  // 12px-wide flag with the line aligned to the in/out edge of the selection.
  const widthPx = 12;
  const leftCalc = isIn ? `calc(${fraction * 100}% - ${widthPx}px)` : `${fraction * 100}%`;
  return (
    <div
      onMouseDown={onMouseDown}
      title={isIn ? 'Drag to set in point' : 'Drag to set out point'}
      style={{
        position: 'absolute',
        left: leftCalc,
        top: -4,
        bottom: -4,
        width: widthPx,
        cursor: 'ew-resize',
        zIndex: 2
      }}
    >
      {/* Vertical line that hugs the selection edge */}
      <div
        style={{
          position: 'absolute',
          [isIn ? 'right' : 'left']: 0,
          top: 4,
          bottom: 4,
          width: 2,
          background: '#fff',
          boxShadow: dragging ? '0 0 10px rgba(255,255,255,0.85)' : '0 0 6px rgba(0,0,0,0.5)'
        }}
      />
      {/* Flag/tab pointing inward into the selection */}
      <div
        style={{
          position: 'absolute',
          [isIn ? 'right' : 'left']: 0,
          top: -1,
          width: 10,
          height: 12,
          background: '#fff',
          color: '#000',
          fontSize: 8,
          fontWeight: 700,
          fontFamily: '"JetBrains Mono", monospace',
          display: 'grid',
          placeItems: 'center',
          borderRadius: isIn ? '3px 0 0 3px' : '0 3px 3px 0',
          boxShadow: dragging ? '0 0 10px rgba(255,255,255,0.7)' : '0 1px 2px rgba(0,0,0,0.5)'
        }}
      >
        {isIn ? 'I' : 'O'}
      </div>
    </div>
  );
}

function iconBtnStyle(size: number): React.CSSProperties {
  return { width: size, height: size, borderRadius: 8 };
}

function tcStyle(opacity: number): React.CSSProperties {
  return {
    fontFamily: '"JetBrains Mono", monospace',
    fontSize: 11,
    color: `rgba(255,255,255,${opacity})`,
    minWidth: 64
  };
}
