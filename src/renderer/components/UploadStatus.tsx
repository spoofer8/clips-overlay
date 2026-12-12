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

  const indeterminate = stage === 'processing';
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontSize: 11, color: stage === 'error' ? 'rgba(255,190,190,0.95)' : 'rgba(255,255,255,0.65)', marginBottom: 4 }}>{label}</div>
      {stage !== 'done' && stage !== 'error' && (
        <div className="progress-track">
          <div
            role="progressbar"
            aria-valuenow={indeterminate ? undefined : percent}
            className="progress-fill"
            style={{
              width: indeterminate ? '35%' : `${percent}%`,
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
      style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(0,0,0,0.55)', display: 'grid', placeItems: 'center' }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Uploaded to Fireshare"
        style={{
          width: 480,
          maxWidth: '90vw',
          background: 'rgba(20, 20, 30, 0.92)',
          backdropFilter: 'blur(40px) saturate(1.6)',
          WebkitBackdropFilter: 'blur(40px) saturate(1.6)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 18,
          boxShadow: '0 30px 60px -20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)',
          padding: 24,
          color: 'rgba(255,255,255,0.92)',
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em', marginBottom: 14 }}>Uploaded to Fireshare</div>
        <div
          style={{
            fontFamily: '"JetBrains Mono", monospace',
            fontSize: 12,
            wordBreak: 'break-all',
            background: 'rgba(255,255,255,0.06)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: 8,
            padding: '8px 12px',
            userSelect: 'text',
          }}
        >
          {url}
        </div>
        <div style={{ display: 'flex', gap: 10, marginTop: 18, justifyContent: 'flex-end', alignItems: 'center' }}>
          {copied && <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)', marginRight: 'auto' }}>Copied</span>}
          <button className="btn" onClick={onClose}>
            Close
          </button>
          <button className="btn" onClick={() => { void navigator.clipboard.writeText(url); setCopied(true); }}>
            Copy link
          </button>
          <button className="btn btn-primary" onClick={() => onOpen(url)}>
            Open in Fireshare
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
