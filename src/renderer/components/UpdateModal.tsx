import React from 'react';
import { X } from 'lucide-react';
import type { UpdateInfo, UpdateProgress } from '../../shared/types';

interface Props {
  open: boolean;
  info: UpdateInfo | null;
  progress: UpdateProgress | null;
  downloaded: boolean;
  onClose: () => void;
  onCheck: () => void;
  onDownload: () => void;
  onInstall: () => void;
}

export function UpdateModal({ open, info, progress, downloaded, onClose, onCheck, onDownload, onInstall }: Props): JSX.Element | null {
  if (!open) return null;

  const available = !!info?.available;

  return (
    <div onClick={onClose} style={scrim()}>
      <div onClick={(e) => e.stopPropagation()} style={shell()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>Software update</div>
          <button onClick={onClose} className="icon-btn" style={{ width: 26, height: 26, borderRadius: 8 }}>
            <X size={14} />
          </button>
        </div>

        {!info && (
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
            Click <strong>Check now</strong> to look for a new version.
          </div>
        )}

        {info && !available && (
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)' }}>
            You're on the latest version ({info.currentVersion}).
          </div>
        )}

        {info && available && (
          <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.85)', display: 'grid', gap: 6 }}>
            <div>
              <strong>Current:</strong> {info.currentVersion}
            </div>
            <div>
              <strong>Available:</strong> {info.remoteVersion}
            </div>
            {info.releaseNotes && (
              <div
                style={{
                  background: 'rgba(255,255,255,0.04)',
                  padding: 10,
                  borderRadius: 10,
                  fontSize: 11,
                  whiteSpace: 'pre-wrap',
                  maxHeight: 180,
                  overflow: 'auto'
                }}
              >
                {info.releaseNotes}
              </div>
            )}
          </div>
        )}

        {progress && (
          <div style={{ marginTop: 14 }}>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginBottom: 4 }}>
              {progress.stage} — {progress.progress}%
            </div>
            <div style={{ height: 4, background: 'rgba(255,255,255,0.08)', borderRadius: 99, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${progress.progress}%`, background: '#fff' }} />
            </div>
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 18 }}>
          <button onClick={onCheck} style={ghostBtn()}>
            Check now
          </button>
          {available && !downloaded && (
            <button onClick={onDownload} style={primaryBtn()}>
              Download update
            </button>
          )}
          {available && downloaded && (
            <button onClick={onInstall} style={primaryBtn()}>
              Install & restart
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function scrim(): React.CSSProperties {
  return { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'grid', placeItems: 'center', zIndex: 100 };
}
function shell(): React.CSSProperties {
  return {
    width: 480,
    maxWidth: '90vw',
    background: 'rgba(20,20,30,0.92)',
    backdropFilter: 'blur(40px) saturate(1.6)',
    WebkitBackdropFilter: 'blur(40px) saturate(1.6)',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 18,
    padding: 24,
    boxShadow: '0 30px 60px -20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)'
  };
}
function primaryBtn(): React.CSSProperties {
  return {
    padding: '10px 16px',
    borderRadius: 10,
    background: '#fff',
    color: '#000',
    fontSize: 12,
    fontWeight: 600,
    border: 'none',
    cursor: 'pointer'
  };
}
function ghostBtn(): React.CSSProperties {
  return {
    padding: '10px 16px',
    borderRadius: 10,
    background: 'rgba(255,255,255,0.06)',
    color: 'rgba(255,255,255,0.85)',
    fontSize: 12,
    fontWeight: 500,
    border: 'none',
    cursor: 'pointer'
  };
}
