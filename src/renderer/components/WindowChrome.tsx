import React from 'react';
import { Maximize2, Minus, Power, Settings, X } from 'lucide-react';
import type { Density } from '../../shared/types';

interface Props {
  density: Density;
  title?: string;
  onClose: () => void;
  onMinimize: () => void;
  onFullscreen: () => void;
  onQuit: () => void;
  onOpenSettings: () => void;
}

export function WindowChrome({
  density,
  title = 'ClipsOverlay',
  onClose,
  onMinimize,
  onFullscreen,
  onQuit,
  onOpenSettings
}: Props): JSX.Element {
  const height = density === 'compact' ? 32 : 38;
  return (
    <div
      className="drag-region"
      style={{
        height,
        display: 'flex',
        alignItems: 'center',
        padding: '0 14px',
        gap: 10,
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        position: 'relative'
      }}
    >
      <div className="no-drag" style={{ display: 'flex', gap: 8 }}>
        <TrafficLight color="#ff5f57" title="Hide overlay" onClick={onClose} icon={<X size={7} strokeWidth={2.5} />} />
        <TrafficLight
          color="#febc2e"
          title="Minimize"
          onClick={onMinimize}
          icon={<Minus size={7} strokeWidth={2.5} />}
        />
        <TrafficLight
          color="#28c840"
          title="Fullscreen"
          onClick={onFullscreen}
          icon={<Maximize2 size={6} strokeWidth={2.5} />}
        />
      </div>
      <div
        style={{
          flex: 1,
          textAlign: 'center',
          fontSize: 12,
          color: 'rgba(255,255,255,0.65)',
          letterSpacing: '0.02em'
        }}
      >
        {title}
      </div>
      <div className="no-drag" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        <button
          onClick={onOpenSettings}
          title="Settings"
          className="icon-btn"
          style={{ width: 22, height: 22, borderRadius: 6 }}
        >
          <Settings size={12} />
        </button>
        <button
          onClick={onQuit}
          title="Quit ClipsOverlay"
          className="icon-btn"
          style={{ width: 22, height: 22, borderRadius: 6 }}
        >
          <Power size={12} />
        </button>
      </div>
    </div>
  );
}

interface TLProps {
  color: string;
  title: string;
  onClick: () => void;
  icon: React.ReactNode;
}

function TrafficLight({ color, title, onClick, icon }: TLProps): JSX.Element {
  const [hover, setHover] = React.useState(false);
  return (
    <button
      onClick={onClick}
      title={title}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        width: 12,
        height: 12,
        borderRadius: '50%',
        background: color,
        border: 'none',
        boxShadow: 'inset 0 0 0 0.5px rgba(0,0,0,0.2)',
        cursor: 'pointer',
        display: 'grid',
        placeItems: 'center',
        color: 'rgba(0,0,0,0.65)',
        padding: 0
      }}
    >
      <span style={{ opacity: hover ? 1 : 0, transition: 'opacity 80ms' }}>{icon}</span>
    </button>
  );
}
