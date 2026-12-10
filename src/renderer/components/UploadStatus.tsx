import React from 'react';
import { createPortal } from 'react-dom';
import type { FireshareProgress } from '../../shared/types';

const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1);

// The state of an upload to Fireshare, with a bar wherever the amount is known.
export function UploadProgress({ progress }: { progress: FireshareProgress | null }): JSX.Element | null {
  if (!progress) return null;
  const { stage, percent, sentBytes, totalBytes, message } = progress;
  let label = '';
  if (stage === 'exporting') label = `Exporting… ${percent}%`;
  else if (stage === 'uploading') {
    label = `Uploading… ${percent}%` + (totalBytes ? ` (${mb(sentBytes ?? 0)} of ${mb(totalBytes)} MB)` : '');
  } else if (stage === 'processing') label = 'Processing in Fireshare…';
  else if (stage === 'done') label = 'Done';
  else label = message ? `Upload failed: ${message}` : 'Upload failed';

  const barColor = stage === 'error' ? 'rgba(255,140,140,0.85)' : 'rgba(255,255,255,0.7)';
  const indeterminate = stage === 'processing';
  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 12, color: stage === 'error' ? 'rgba(255,190,190,0.95)' : 'rgba(255,255,255,0.75)' }}>{label}</div>
      {stage !== 'done' && stage !== 'error' && (
        <div style={{ height: 6, borderRadius: 3, background: 'rgba(255,255,255,0.12)', marginTop: 6, overflow: 'hidden' }}>
          <div
            role="progressbar"
            aria-valuenow={indeterminate ? undefined : percent}
            style={{
              height: '100%',
              width: indeterminate ? '35%' : `${percent}%`,
              background: barColor,
              transition: 'width 150ms linear',
              animation: indeterminate ? 'upload-indeterminate 1.2s ease-in-out infinite' : undefined,
            }}
          />
        </div>
      )}
      {indeterminate && (
        <style>{'@keyframes upload-indeterminate { 0% { margin-left: -35%; } 100% { margin-left: 100%; } }'}</style>
      )}
    </div>
  );
}

// The link once an upload is ready. A popup over the whole screen; Escape or the backdrop closes it.
export function ShareLinkDialog({
  url,
  onOpen,
  onClose,
}: {
  url: string;
  onOpen: (url: string) => void;
  onClose: () => void;
}): JSX.Element {
  const [copied, setCopied] = React.useState(false);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return createPortal(
    <div
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        background: 'rgba(0,0,0,0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Uploaded to Fireshare"
        style={{
          width: 'min(520px, 100%)',
          background: '#0b1d33',
          border: '1px solid rgba(255,255,255,0.14)',
          borderRadius: 14,
          padding: 20,
          color: '#fff',
          boxShadow: '0 20px 60px rgba(0,0,0,0.5)',
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>Uploaded to Fireshare</div>
        <div
          style={{
            fontFamily: 'monospace',
            fontSize: 12,
            wordBreak: 'break-all',
            background: 'rgba(255,255,255,0.06)',
            borderRadius: 8,
            padding: '8px 10px',
            userSelect: 'text',
          }}
        >
          {url}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 16, justifyContent: 'flex-end', alignItems: 'center' }}>
          {copied && <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginRight: 'auto' }}>Copied</span>}
          <button onClick={() => { void navigator.clipboard.writeText(url); setCopied(true); }} style={btn()}>
            Copy link
          </button>
          <button onClick={() => onOpen(url)} style={btn(true)}>
            Open in Fireshare
          </button>
          <button onClick={onClose} style={btn()}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function btn(primary = false): React.CSSProperties {
  return {
    padding: '7px 14px',
    borderRadius: 8,
    border: '1px solid rgba(255,255,255,0.16)',
    background: primary ? 'rgba(38,132,255,0.85)' : 'rgba(255,255,255,0.06)',
    color: '#fff',
    fontSize: 13,
    cursor: 'pointer',
  };
}
