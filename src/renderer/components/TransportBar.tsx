import React from 'react';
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
  onClearMarks: () => void;
  onAddTag: () => void;
  onExport: () => void;
}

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
    onClearMarks,
    onAddTag,
    onExport
  } = props;

  const trackRef = React.useRef<HTMLDivElement | null>(null);
  const [draggingMark, setDraggingMark] = React.useState<null | 'in' | 'out' | 'playhead'>(null);

  const fraction = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;
  const inFrac = duration > 0 && inPoint != null ? inPoint / duration : null;
  const outFrac = duration > 0 && outPoint != null ? outPoint / duration : null;

  const seekFromEvent = React.useCallback(
    (e: React.MouseEvent | MouseEvent) => {
      const el = trackRef.current;
      if (!el || duration <= 0) return null;
      const rect = el.getBoundingClientRect();
      const clamped = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      return clamped * duration;
    },
    [duration]
  );

  React.useEffect(() => {
    if (!draggingMark) return;
    const onMove = (e: MouseEvent) => {
      const t = seekFromEvent(e);
      if (t == null) return;
      if (draggingMark === 'playhead') onSeek(t);
      // Drag-mark adjustment is forwarded via custom events; for simplicity we treat as seek + set marks.
    };
    const onUp = () => setDraggingMark(null);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, [draggingMark, onSeek, seekFromEvent]);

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
        <div
          ref={trackRef}
          onMouseDown={(e) => {
            const t = seekFromEvent(e);
            if (t != null) {
              onSeek(t);
              setDraggingMark('playhead');
            }
          }}
          style={{ flex: 1, position: 'relative', height: 24, display: 'flex', alignItems: 'center', cursor: 'pointer' }}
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
                  opacity: 0.55
                }}
              />
            ))}
          </div>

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
              pointerEvents: 'none'
            }}
          />
          {inFrac != null && (
            <div
              style={{
                position: 'absolute',
                left: `${inFrac * 100}%`,
                top: 0,
                bottom: 0,
                width: 2,
                background: '#fff',
                pointerEvents: 'none'
              }}
            />
          )}
          {outFrac != null && (
            <div
              style={{
                position: 'absolute',
                left: `${outFrac * 100}%`,
                top: 0,
                bottom: 0,
                width: 2,
                background: '#fff',
                pointerEvents: 'none'
              }}
            />
          )}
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
        <div style={{ ...tcStyle(0.55), textAlign: 'right' }}>{timecode(duration, fps || 60)}</div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button className="icon-btn" style={iconBtnStyle(28)} title="Step back 1 frame" onClick={onStepBack}>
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
              title="Play (Space)"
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
          <button className="icon-btn" style={iconBtnStyle(28)} title="Step forward 1 frame" onClick={onStepForward}>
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
            title="Loop in/out range"
            onClick={onToggleLoop}
          >
            <Repeat size={14} />
          </button>
          <button
            className="icon-btn"
            style={iconBtnStyle(28)}
            title="Set in/out at playhead (I/O); right-click clears"
            onClick={(e) => {
              if (e.shiftKey) onSetOut();
              else onSetIn();
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              onClearMarks();
            }}
          >
            <Scissors size={14} />
          </button>
          <button className="icon-btn" style={iconBtnStyle(28)} title="Add tag" onClick={onAddTag}>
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
