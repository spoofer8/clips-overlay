import React from 'react';
import { CloudUpload, Maximize2, Play } from 'lucide-react';
import { TransportBar } from './TransportBar';
import { glassStyle } from './Glass';
import { clipUrl } from '../lib/clipUrl';
import type { ProbedClip, ThumbnailStrip, VideoFile } from '../../shared/types';

interface Props {
  intensity: number;
  videoRef: React.RefObject<HTMLVideoElement>;
  containerRef?: React.RefObject<HTMLDivElement>;
  clip: VideoFile | null;
  uploadedUrl?: string;
  audioProgress: number | null; // null when no audio is loading
  onShowUploaded: (url: string) => void;
  probed: ProbedClip | null;
  thumbnails: ThumbnailStrip | null;
  playing: boolean;
  currentTime: number;
  duration: number;
  speed: number;
  inPoint: number | null;
  outPoint: number | null;
  looping: boolean;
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
  onToggleFullscreen: () => void;
}

const SPEED_LABEL: Record<number, string> = {
  0.1: '0.1x SLO-MO',
  0.25: '0.25x SLO-MO',
  0.5: '0.5x SLO-MO',
  1: '1x',
  1.5: '1.5x',
  2: '2x'
};

export function PlayerCard(props: Props): JSX.Element {
  const { intensity, videoRef, containerRef, clip, probed, thumbnails, playing, currentTime, duration, speed } = props;

  const fps = probed?.fps && probed.fps > 0 ? probed.fps : 60;

  return (
    <div
      ref={containerRef}
      style={{
        ...glassStyle(intensity, 'video'),
        flex: 1,
        position: 'relative',
        overflow: 'hidden',
        padding: 0,
        minHeight: 0,
        background: '#000'
      }}
    >
      {clip ? (
        <video
          ref={videoRef}
          src={clipUrl(clip.path)}
          style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
          playsInline
          muted
          preload="auto"
        />
      ) : (
        <EmptyState />
      )}

      {!playing && clip && <CenterPlayBadge onClick={props.onPlay} />}
      {clip && props.audioProgress !== null && <AudioLoading percent={props.audioProgress} />}

      {clip && (
        <>
          <div style={{ position: 'absolute', top: 14, left: 14, display: 'flex', gap: 8, alignItems: 'center' }}>
            <PillBadge>
              <span style={{ fontSize: 12, fontWeight: 600, letterSpacing: '-0.01em' }}>
                {clip.name.replace(/\.(mp4|mkv|avi|mov|webm|flv|wmv|m4v)$/i, '')}
              </span>
              <span style={{ marginLeft: 8, fontFamily: '"JetBrains Mono", monospace', fontWeight: 400, color: 'rgba(255,255,255,0.55)' }}>
                · {clip.game ?? 'Unknown'}
              </span>
            </PillBadge>
            {props.uploadedUrl && (
              <PillBadge tight onClick={() => props.uploadedUrl && props.onShowUploaded(props.uploadedUrl)} title="Uploaded to Fireshare. Click for the link.">
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.9)' }}>
                  <CloudUpload size={12} />
                  Uploaded
                </span>
              </PillBadge>
            )}
            {probed && probed.width > 0 && (
              <PillBadge tight>
                <span style={{ fontSize: 10, color: 'rgba(255,255,255,0.75)', fontFamily: '"JetBrains Mono", monospace', letterSpacing: '0.05em' }}>
                  {probed.width}×{probed.height} · {Math.round(probed.fps)}FPS
                </span>
              </PillBadge>
            )}
          </div>

          <div style={{ position: 'absolute', top: 14, right: 14, display: 'flex', gap: 8 }}>
            <PillBadge>
              <span
                style={{
                  fontSize: 11,
                  color: 'rgba(255,255,255,0.85)',
                  fontFamily: '"JetBrains Mono", monospace',
                  display: 'flex',
                  gap: 6,
                  alignItems: 'center'
                }}
              >
                ⏱ {SPEED_LABEL[speed] ?? `${speed}x`}
              </span>
            </PillBadge>
            <button
              onClick={props.onToggleFullscreen}
              title="Fullscreen (F)"
              style={{
                background: 'rgba(0,0,0,0.45)',
                backdropFilter: 'blur(20px)',
                WebkitBackdropFilter: 'blur(20px)',
                padding: '6px 8px',
                borderRadius: 10,
                border: '1px solid rgba(255,255,255,0.12)',
                color: 'rgba(255,255,255,0.85)',
                cursor: 'pointer',
                display: 'grid',
                placeItems: 'center'
              }}
            >
              <Maximize2 size={12} />
            </button>
          </div>
        </>
      )}

      <TransportBar
        playing={playing}
        currentTime={currentTime}
        duration={duration}
        speed={speed}
        inPoint={props.inPoint}
        outPoint={props.outPoint}
        looping={props.looping}
        fps={fps}
        thumbnails={thumbnails}
        onPlay={props.onPlay}
        onPause={props.onPause}
        onSeek={props.onSeek}
        onSetSpeed={props.onSetSpeed}
        onStepForward={props.onStepForward}
        onStepBack={props.onStepBack}
        onToggleLoop={props.onToggleLoop}
        onSetIn={props.onSetIn}
        onSetOut={props.onSetOut}
        onSetInAt={props.onSetInAt}
        onSetOutAt={props.onSetOutAt}
        onClearMarks={props.onClearMarks}
        onAddTag={props.onAddTag}
        onExport={props.onExport}
      />
    </div>
  );
}

function CenterPlayBadge({ onClick }: { onClick: () => void }): JSX.Element {
  return (
    <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', pointerEvents: 'none' }}>
      <button
        onClick={onClick}
        style={{
          width: 84,
          height: 84,
          borderRadius: '50%',
          background: 'rgba(0,0,0,0.45)',
          backdropFilter: 'blur(20px)',
          WebkitBackdropFilter: 'blur(20px)',
          border: '1px solid rgba(255,255,255,0.25)',
          color: 'white',
          cursor: 'pointer',
          pointerEvents: 'auto',
          display: 'grid',
          placeItems: 'center'
        }}
      >
        <Play size={32} fill="currentColor" />
      </button>
    </div>
  );
}

function EmptyState(): JSX.Element {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        display: 'grid',
        placeItems: 'center',
        color: 'rgba(255,255,255,0.45)',
        fontSize: 13
      }}
    >
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 28, marginBottom: 6 }}>🎬</div>
        Select a clip from the library
      </div>
    </div>
  );
}

// Shown over the video while a clip's audio tracks are being prepared.
function AudioLoading({ percent }: { percent: number }): JSX.Element {
  return (
    <div style={{ position: 'absolute', left: 14, right: 14, bottom: 118, display: 'flex', justifyContent: 'center', pointerEvents: 'none' }}>
      <PillBadge>
        <div role="status" style={{ width: 220 }}>
          <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', marginBottom: 6, display: 'flex', justifyContent: 'space-between' }}>
            <span>Loading audio…</span>
            <span style={{ fontFamily: '"JetBrains Mono", monospace' }}>{percent}%</span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" role="progressbar" aria-valuenow={percent} style={{ width: `${percent}%` }} />
          </div>
        </div>
      </PillBadge>
    </div>
  );
}

function PillBadge({
  children,
  tight = false,
  onClick,
  title
}: {
  children: React.ReactNode;
  tight?: boolean;
  onClick?: () => void;
  title?: string;
}): JSX.Element {
  return (
    <div
      onClick={onClick}
      title={title}
      role={onClick ? 'button' : undefined}
      style={{
        cursor: onClick ? 'pointer' : undefined,
        background: 'rgba(0,0,0,0.45)',
        backdropFilter: 'blur(20px)',
        WebkitBackdropFilter: 'blur(20px)',
        padding: tight ? '6px 10px' : '6px 12px',
        borderRadius: 10,
        border: '1px solid rgba(255,255,255,0.12)'
      }}
    >
      {children}
    </div>
  );
}
