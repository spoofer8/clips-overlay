import React from 'react';
import { AudioWaveform, Gauge, Info, Volume2, VolumeX } from 'lucide-react';
import { Glass } from './Glass';
import { Waveform } from './Waveform';
import type { UiTrack } from '../store/appStore';

interface Props {
  intensity: number;
  tracks: UiTrack[];
  view: 'wave' | 'meter';
  playing: boolean;
  masterDb: number;
  progress: number; // 0..1
  onSetView: (v: 'wave' | 'meter') => void;
  onSetLevel: (index: number, level: number) => void;
  onToggleMute: (index: number) => void;
  onToggleSolo: (index: number) => void;
  onRenameTrack: (index: number, name: string) => void;
}

export function MixerCard(props: Props): JSX.Element {
  const { intensity, tracks, view, playing, masterDb, progress, onSetView, onSetLevel, onToggleMute, onToggleSolo, onRenameTrack } = props;
  const anySolo = tracks.some((t) => t.solo);

  return (
    <Glass intensity={intensity} style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', minHeight: 0 }}>
      <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div className="text-eyebrow">Audio Mixer</div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.4)', fontFamily: '"JetBrains Mono", monospace' }}>
            {tracks.length} ch
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10 }}>
          <ViewPill icon={<AudioWaveform size={10} />} label="WAVE" active={view === 'wave'} onClick={() => onSetView('wave')} />
          <ViewPill icon={<Gauge size={10} />} label="METER" active={view === 'meter'} onClick={() => onSetView('meter')} />
          <div style={{ flex: 1 }} />
          <div
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              background: 'rgba(255,255,255,0.04)',
              fontSize: 10,
              color: 'rgba(255,255,255,0.65)',
              border: '1px solid rgba(255,255,255,0.08)'
            }}
          >
            Master <span style={{ fontFamily: '"JetBrains Mono", monospace', marginLeft: 6 }}>{formatDb(masterDb)}</span>
          </div>
        </div>
      </div>

      <div className="scroll-soft" style={{ flex: 1, overflow: 'auto', padding: '10px', minHeight: 0 }}>
        {tracks.length === 0 ? (
          <div style={{ padding: '20px 8px', fontSize: 12, color: 'rgba(255,255,255,0.45)', textAlign: 'center' }}>
            No audio tracks loaded.
          </div>
        ) : (
          tracks.map((t) => (
            <TrackStrip
              key={t.index}
              track={t}
              view={view}
              playing={playing}
              progress={progress}
              bypassed={t.muted || (anySolo && !t.solo)}
              onSetLevel={onSetLevel}
              onToggleMute={onToggleMute}
              onToggleSolo={onToggleSolo}
              onRename={onRenameTrack}
            />
          ))
        )}
      </div>

      <div
        style={{
          padding: '10px 14px',
          borderTop: '1px solid rgba(255,255,255,0.06)',
          fontSize: 10,
          color: 'rgba(255,255,255,0.45)',
          display: 'flex',
          gap: 6,
          alignItems: 'flex-start'
        }}
      >
        <Info size={11} style={{ marginTop: 1, flexShrink: 0 }} />
        <span>Multi-track audio enabled. Each stream stays independently controllable; export blends with current gains.</span>
      </div>
    </Glass>
  );
}

interface TrackProps {
  track: UiTrack;
  view: 'wave' | 'meter';
  playing: boolean;
  progress: number;
  bypassed: boolean;
  onSetLevel: (i: number, lvl: number) => void;
  onToggleMute: (i: number) => void;
  onToggleSolo: (i: number) => void;
  onRename: (i: number, name: string) => void;
}

function TrackStrip({ track, view, playing, bypassed, onSetLevel, onToggleMute, onToggleSolo, onRename }: TrackProps): JSX.Element {
  const sliderRef = React.useRef<HTMLDivElement | null>(null);
  const dragging = React.useRef(false);
  const [editingName, setEditingName] = React.useState(false);
  const [draftName, setDraftName] = React.useState(track.name);
  React.useEffect(() => {
    if (!editingName) setDraftName(track.name);
  }, [track.name, editingName]);

  const commitName = () => {
    const next = draftName.trim();
    if (next && next !== track.name) onRename(track.index, next);
    setEditingName(false);
  };

  const setFromEvent = React.useCallback(
    (e: React.MouseEvent | MouseEvent) => {
      const el = sliderRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
      onSetLevel(track.index, x / rect.width);
    },
    [onSetLevel, track.index]
  );

  React.useEffect(() => {
    const move = (e: MouseEvent) => {
      if (dragging.current) setFromEvent(e);
    };
    const up = () => {
      dragging.current = false;
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
  }, [setFromEvent]);

  const levelPct = Math.round(track.level * 100);
  const peakLabel = track.peakDb <= -60 ? '-∞' : track.peakDb.toFixed(1);

  return (
    <div
      style={{
        padding: 12,
        background: 'rgba(255,255,255,0.04)',
        border: '1px solid rgba(255,255,255,0.06)',
        borderRadius: 12,
        marginBottom: 8,
        opacity: bypassed ? 0.42 : 1,
        filter: bypassed ? 'saturate(0.45)' : 'none',
        transition: 'opacity 140ms ease, filter 140ms ease'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          style={{
            width: 8,
            height: 8,
            borderRadius: '50%',
            background: track.color,
            boxShadow: `0 0 8px ${track.color}`,
            flexShrink: 0
          }}
        />
        {editingName ? (
          <input
            autoFocus
            value={draftName}
            onChange={(e) => setDraftName(e.target.value)}
            onBlur={commitName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitName();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setDraftName(track.name);
                setEditingName(false);
              }
            }}
            style={{
              flex: 1,
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: '-0.01em',
              padding: '2px 6px',
              borderRadius: 6,
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.18)',
              color: '#fff',
              outline: 'none',
              minWidth: 0
            }}
          />
        ) : (
          <button
            onClick={() => setEditingName(true)}
            title="Click to rename"
            style={{
              fontSize: 12,
              fontWeight: 600,
              flex: 1,
              minWidth: 0,
              letterSpacing: '-0.01em',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              textAlign: 'left',
              padding: '2px 6px',
              marginLeft: -6,
              borderRadius: 6,
              background: 'transparent',
              border: '1px solid transparent',
              color: 'inherit',
              cursor: 'text'
            }}
            onMouseEnter={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = 'rgba(255,255,255,0.04)';
              (e.currentTarget as HTMLButtonElement).style.borderColor = 'rgba(255,255,255,0.08)';
            }}
            onMouseLeave={(e) => {
              (e.currentTarget as HTMLButtonElement).style.background = 'transparent';
              (e.currentTarget as HTMLButtonElement).style.borderColor = 'transparent';
            }}
          >
            {track.name}
          </button>
        )}
        <button
          className="icon-btn"
          data-active={track.solo || undefined}
          title="Solo"
          style={{ width: 24, height: 24, fontSize: 10, fontWeight: 700 }}
          onClick={() => onToggleSolo(track.index)}
        >
          S
        </button>
        <button
          className="icon-btn"
          data-active={track.muted || undefined}
          title={track.muted ? 'Unmute' : 'Mute'}
          style={{ width: 24, height: 24 }}
          onClick={() => onToggleMute(track.index)}
        >
          {track.muted ? <VolumeX size={11} /> : <Volume2 size={11} />}
        </button>
      </div>

      <div style={{ margin: '8px 0 6px' }}>
        {view === 'wave' ? (
          <Waveform trackIndex={track.index} color={track.color} height={22} active={playing && !bypassed} />
        ) : (
          <PeakMeter peakDb={track.peakDb} color={track.color} />
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div
          ref={sliderRef}
          onMouseDown={(e) => {
            dragging.current = true;
            setFromEvent(e);
          }}
          style={{ flex: 1, position: 'relative', height: 12, cursor: 'pointer' }}
        >
          <div style={{ position: 'absolute', left: 0, right: 0, top: 4, height: 4, background: 'rgba(255,255,255,0.08)', borderRadius: 99 }} />
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 4,
              height: 4,
              width: `${levelPct}%`,
              background: track.color,
              borderRadius: 99,
              opacity: 0.85
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: `calc(${levelPct}% - 6px)`,
              top: 0,
              width: 12,
              height: 12,
              borderRadius: '50%',
              background: '#fff',
              boxShadow: '0 2px 6px rgba(0,0,0,0.4)'
            }}
          />
        </div>
        <div
          style={{
            minWidth: 34,
            textAlign: 'right',
            fontSize: 10,
            fontFamily: '"JetBrains Mono", monospace',
            color: 'rgba(255,255,255,0.7)'
          }}
        >
          {levelPct}%
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          marginTop: 6,
          fontSize: 9,
          color: 'rgba(255,255,255,0.4)',
          fontFamily: '"JetBrains Mono", monospace',
          letterSpacing: '0.05em'
        }}
      >
        <span>
          {track.codec} · {track.channels}CH
        </span>
        <span>PEAK {peakLabel} dB</span>
      </div>
    </div>
  );
}

function ViewPill({
  icon,
  label,
  active,
  onClick
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
}): JSX.Element {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '4px 8px',
        borderRadius: 6,
        background: active ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.04)',
        fontSize: 10,
        color: active ? 'rgba(255,255,255,0.75)' : 'rgba(255,255,255,0.5)',
        fontFamily: '"JetBrains Mono", monospace',
        display: 'flex',
        gap: 4,
        alignItems: 'center',
        border: 'none',
        cursor: 'pointer'
      }}
    >
      {icon} {label}
    </button>
  );
}

function PeakMeter({ peakDb, color }: { peakDb: number; color: string }): JSX.Element {
  // Map -60dB..0dB → 0..1
  const v = Math.max(0, Math.min(1, (peakDb + 60) / 60));
  // Single muted ramp: track color → soft warning tint at the very top.
  return (
    <div style={{ height: 22, position: 'relative', background: 'rgba(255,255,255,0.04)', borderRadius: 4, overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          width: `${v * 100}%`,
          background: `linear-gradient(90deg, ${color} 0%, ${color} 75%, #d77a73 100%)`,
          opacity: 0.8,
          transition: 'width 60ms linear'
        }}
      />
    </div>
  );
}

function formatDb(db: number): string {
  if (db === 0) return '0.0 dB';
  return `${db > 0 ? '+' : ''}${db.toFixed(1)} dB`;
}
