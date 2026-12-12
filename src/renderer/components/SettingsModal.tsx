import React from 'react';
import { X } from 'lucide-react';
import type { AppConfig } from '../../shared/types';

interface Props {
  open: boolean;
  initial: AppConfig;
  onClose: () => void;
  onSave: (cfg: Partial<AppConfig>) => Promise<void>;
}

export function SettingsModal({ open, initial, onClose, onSave }: Props): JSX.Element | null {
  const [hotkey, setHotkey] = React.useState(initial.hotkey);
  const [videosFolder, setVideosFolder] = React.useState(initial.videosFolder);
  const [glassIntensity, setGlassIntensity] = React.useState(initial.glassIntensity);
  const [density, setDensity] = React.useState(initial.density);
  const [autoUpdate, setAutoUpdate] = React.useState(initial.autoUpdate);
  const [alwaysOnTop, setAlwaysOnTop] = React.useState(initial.alwaysOnTop);
  const [saving, setSaving] = React.useState(false);
  const [hotkeyCapture, setHotkeyCapture] = React.useState(false);
  const [shareUrl, setShareUrl] = React.useState('');
  const [shareToken, setShareToken] = React.useState('');
  const [hasShareToken, setHasShareToken] = React.useState(false);
  const [shareLoaded, setShareLoaded] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (!open) return;
    setHotkey(initial.hotkey);
    setVideosFolder(initial.videosFolder);
    setGlassIntensity(initial.glassIntensity);
    setDensity(initial.density);
    setAutoUpdate(initial.autoUpdate);
    setAlwaysOnTop(initial.alwaysOnTop);
    setShareToken('');
    setError('');
    setShareLoaded(false);
    void window.electronAPI.fireshareSettingsGet().then((s) => {
      setShareUrl(s.url);
      setHasShareToken(s.hasToken);
      setShareLoaded(true);
    });
  }, [open, initial]);

  React.useEffect(() => {
    if (!hotkeyCapture) return;
    const handler = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const parts: string[] = [];
      if (e.metaKey) parts.push('CommandOrControl');
      else if (e.ctrlKey) parts.push('CommandOrControl');
      if (e.altKey) parts.push('Alt');
      if (e.shiftKey) parts.push('Shift');
      const code = e.code;
      let key: string | null = null;
      if (code.startsWith('Key')) key = code.slice(3);
      else if (code.startsWith('Digit')) key = code.slice(5);
      else if (code === 'Space') key = 'Space';
      else if (code.startsWith('Arrow')) key = code.slice(5);
      else if (code === 'Escape') {
        setHotkeyCapture(false);
        return;
      } else key = e.key;
      if (key) parts.push(key);
      setHotkey(parts.join('+'));
      setHotkeyCapture(false);
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [hotkeyCapture]);

  if (!open) return null;

  const submit = async () => {
    setSaving(true);
    setError('');
    try {
      // The token goes through its own channel to the main process, never through the general settings.
      if (shareLoaded) await window.electronAPI.fireshareSettingsSave(shareUrl, shareToken.length > 0 ? shareToken : null);
      await onSave({ hotkey, videosFolder, glassIntensity, density, autoUpdate, alwaysOnTop });
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0,0,0,0.55)',
        display: 'grid',
        placeItems: 'center',
        zIndex: 100
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 520,
          maxWidth: '90vw',
          background: 'rgba(20, 20, 30, 0.92)',
          backdropFilter: 'blur(40px) saturate(1.6)',
          WebkitBackdropFilter: 'blur(40px) saturate(1.6)',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 18,
          boxShadow: '0 30px 60px -20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)',
          padding: 24,
          color: 'rgba(255,255,255,0.92)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 18 }}>
          <div style={{ fontSize: 16, fontWeight: 600, letterSpacing: '-0.01em' }}>Settings</div>
          <button
            onClick={onClose}
            className="icon-btn"
            style={{ width: 26, height: 26, borderRadius: 8 }}
            title="Close"
          >
            <X size={14} />
          </button>
        </div>

        <Field label="Global hotkey" hint="Press a combination to capture, or type manually.">
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              value={hotkey}
              onChange={(e) => setHotkey(e.target.value)}
              style={inputStyle()}
              placeholder="CommandOrControl+Shift+V"
            />
            <button className={hotkeyCapture ? 'btn btn-primary' : 'btn'} onClick={() => setHotkeyCapture(true)}>
              {hotkeyCapture ? 'Press now…' : 'Capture'}
            </button>
          </div>
        </Field>

        <Field label="Clips folder" hint="Absolute path to the folder ClipsOverlay scans.">
          <input
            value={videosFolder}
            onChange={(e) => setVideosFolder(e.target.value)}
            style={inputStyle()}
            placeholder="/Users/you/Videos/clips"
          />
        </Field>

        <UpdateCheck />

        <FireshareFields
          url={shareUrl}
          token={shareToken}
          hasToken={hasShareToken}
          onUrl={setShareUrl}
          onToken={setShareToken}
        />

        <Field label={`Glass intensity — ${glassIntensity.toFixed(2)}`} hint="Scales blur, saturation, and tint on every glass surface.">
          <input
            type="range"
            min={0.3}
            max={1.6}
            step={0.05}
            value={glassIntensity}
            onChange={(e) => setGlassIntensity(parseFloat(e.target.value))}
            style={{ width: '100%' }}
          />
        </Field>

        <Field label="Density">
          <div style={{ display: 'flex', gap: 8 }}>
            {(['comfy', 'compact'] as const).map((d) => {
              const active = density === d;
              return (
                <button
                  key={d}
                  onClick={() => setDensity(d)}
                  style={{
                    padding: '8px 14px',
                    borderRadius: 8,
                    background: active ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.06)',
                    color: active ? '#000' : 'rgba(255,255,255,0.75)',
                    fontWeight: active ? 600 : 500,
                    fontSize: 12,
                    border: 'none',
                    cursor: 'pointer',
                    textTransform: 'capitalize'
                  }}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </Field>

        <Field label="Behavior">
          <label style={checkboxRow()}>
            <input type="checkbox" checked={alwaysOnTop} onChange={(e) => setAlwaysOnTop(e.target.checked)} />
            <span>Always keep overlay on top of other windows</span>
          </label>
          <label style={checkboxRow()}>
            <input type="checkbox" checked={autoUpdate} onChange={(e) => setAutoUpdate(e.target.checked)} />
            <span>Automatically check for updates</span>
          </label>
        </Field>

        {error && <div style={{ fontSize: 11, color: 'rgba(255,190,190,0.95)', marginBottom: 10 }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 8 }}>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={submit} disabled={saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </div>
  );
}

type UpdatePhase = 'idle' | 'checking' | 'downloading' | 'ready' | 'uptodate' | 'error';

// Checks for a new version on demand and shows each step: checking, up to date, downloading
// with a percentage, restart to install, or the error.
function UpdateCheck(): JSX.Element {
  const [phase, setPhase] = React.useState<UpdatePhase>('idle');
  const [version, setVersion] = React.useState('');
  const [current, setCurrent] = React.useState('');
  const [percent, setPercent] = React.useState(0);
  const [message, setMessage] = React.useState('');
  const phaseRef = React.useRef(phase);
  phaseRef.current = phase;

  React.useEffect(() => {
    void window.electronAPI.appVersion().then(setCurrent);
    const off = window.electronAPI.onUpdateProgress((p) => {
      if (phaseRef.current === 'downloading') setPercent(Math.round(p.progress));
    });
    return () => {
      off();
    };
  }, []);

  const check = async () => {
    setPhase('checking');
    setMessage('');
    try {
      const info = await window.electronAPI.updateCheck();
      setCurrent(info.currentVersion);
      if (info.error) {
        setMessage(info.error);
        setPhase('error');
        return;
      }
      if (!info.available) {
        setPhase('uptodate');
        return;
      }
      setVersion(info.remoteVersion ?? '');
      setPercent(0);
      setPhase('downloading');
      await window.electronAPI.updateDownload();
      setPhase('ready');
    } catch (err) {
      setMessage((err as Error).message);
      setPhase('error');
    }
  };

  const bar = (value: number) => (
    <div className="progress-track" style={{ marginTop: 8 }}>
      <div className="progress-fill" style={{ width: `${value}%` }} />
    </div>
  );

  let body: JSX.Element;
  if (phase === 'checking') body = <div>Checking for updates…</div>;
  else if (phase === 'uptodate') body = <div>You’re up to date (v{current}).</div>;
  else if (phase === 'downloading') body = <div>Downloading update {version}… {percent}%{bar(percent)}</div>;
  else if (phase === 'ready')
    body = (
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span>Update {version} is ready.</span>
        <button className="btn btn-primary" onClick={() => void window.electronAPI.updateInstall()}>
          Restart to install
        </button>
      </div>
    );
  else if (phase === 'error') body = <div style={{ color: 'rgba(255,190,190,0.95)' }}>Update check failed: {message}</div>;
  else body = <div style={{ color: 'rgba(255,255,255,0.5)' }}>Version {current || '—'}</div>;

  return (
    <Field label="Updates" hint="ClipsOverlay checks for new versions when it starts; this checks now.">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, fontSize: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }}>{body}</div>
        {phase !== 'checking' && phase !== 'downloading' && phase !== 'ready' && (
          <button className="btn" onClick={() => void check()}>
            Check for updates
          </button>
        )}
      </div>
    </Field>
  );
}

// Part of the settings form: the main Save stores them, so there is no second save button.
function FireshareFields({
  url,
  token,
  hasToken,
  onUrl,
  onToken
}: {
  url: string;
  token: string;
  hasToken: boolean;
  onUrl: (v: string) => void;
  onToken: (v: string) => void;
}): JSX.Element {
  return (
    <Field
      label="Fireshare"
      hint="Your Fireshare address and an upload token: in Fireshare, open your account and create an upload token. The token is stored encrypted by the OS."
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <input value={url} onChange={(e) => onUrl(e.target.value)} style={inputStyle()} placeholder="https://clips.umair.cloud" />
        <input
          type="password"
          value={token}
          onChange={(e) => onToken(e.target.value)}
          style={inputStyle()}
          placeholder={hasToken ? 'Token saved. Leave blank to keep it.' : 'Upload token'}
        />
      </div>
    </Field>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }): JSX.Element {
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 11, fontWeight: 600, color: 'rgba(255,255,255,0.7)', marginBottom: 6, letterSpacing: '0.04em' }}>
        {label.toUpperCase()}
      </div>
      {children}
      {hint && <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.4)', marginTop: 6 }}>{hint}</div>}
    </div>
  );
}

function inputStyle(): React.CSSProperties {
  return {
    flex: 1,
    width: '100%',
    boxSizing: 'border-box',
    padding: '8px 12px',
    background: 'rgba(255,255,255,0.06)',
    border: '1px solid rgba(255,255,255,0.08)',
    borderRadius: 8,
    fontSize: 12,
    color: '#fff',
    outline: 'none',
    fontFamily: '"JetBrains Mono", monospace'
  };
}

function checkboxRow(): React.CSSProperties {
  return { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, fontSize: 12, cursor: 'pointer' };
}
