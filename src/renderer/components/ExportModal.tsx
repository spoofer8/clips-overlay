import React from 'react';
import { CheckCircle2, FolderOpen, X } from 'lucide-react';
import type { AudioCodec, ExportOptions, ExportProgress, FireshareProgress, FireshareUploadResult } from '../../shared/types';
import { ShareLinkDialog, UploadProgress } from './UploadStatus';
import type { UiTrack } from '../store/appStore';

export interface ExportResult {
  success: boolean;
  outputPaths?: string[];
  error?: string;
}

interface Props {
  open: boolean;
  clipPath: string;
  defaultFilename: string;
  inSeconds: number;
  outSeconds: number;
  tracks: UiTrack[];
  editsReady: boolean;
  loadFailed: boolean;
  onClose: () => void;
  onExport: (opts: ExportOptions) => Promise<ExportResult>;
  onUpload: (opts: ExportOptions) => Promise<FireshareUploadResult>;
  onOpenLink: (url: string) => void;
  onPickDirectory: (defaultPath: string) => Promise<string | null>;
  onRevealInFinder: (filePath: string) => void;
  progress: ExportProgress | null;
}

type Mode = 'video' | 'audio';

export function ExportModal({
  open,
  clipPath,
  defaultFilename,
  inSeconds,
  outSeconds,
  tracks,
  editsReady,
  loadFailed,
  onClose,
  onExport,
  onUpload,
  onOpenLink,
  onPickDirectory,
  onRevealInFinder,
  progress
}: Props): JSX.Element | null {
  const [filename, setFilename] = React.useState(defaultFilename);
  const [uploading, setUploading] = React.useState(false);
  const [uploadResult, setUploadResult] = React.useState<FireshareUploadResult | null>(null);
  const [shareProgress, setShareProgress] = React.useState<FireshareProgress | null>(null);
  const [linkDialogOpen, setLinkDialogOpen] = React.useState(false);

  React.useEffect(() => {
    if (!open) return;
    const off = window.electronAPI.onFireshareProgress((p) => setShareProgress(p));
    return () => {
      off();
    };
  }, [open]);
  const [exportDir, setExportDir] = React.useState('');
  const [mode, setMode] = React.useState<Mode>('video');
  const [codec, setCodec] = React.useState<'copy' | 'h264' | 'h265'>('copy');
  const [crf, setCrf] = React.useState(18);
  const [audioCodec, setAudioCodec] = React.useState<AudioCodec>('mp3');
  const [audioTracks, setAudioTracks] = React.useState<number[]>([]);
  const [running, setRunning] = React.useState(false);
  const [completedPaths, setCompletedPaths] = React.useState<string[] | null>(null);

  const clipDir = React.useMemo(() => {
    const m = /^(.*)[\\/][^\\/]+$/.exec(clipPath);
    return m ? m[1] : '';
  }, [clipPath]);

  React.useEffect(() => {
    if (open) {
      setFilename(defaultFilename);
      setRunning(false);
      setCompletedPaths(null);
      setExportDir(clipDir);
      setMode('video');
      // Default: every track selected — "export all at once" is the most
      // common reason to enter audio-only mode in the first place.
      setAudioTracks(tracks.map((t) => t.index));
    }
  }, [open, defaultFilename, clipDir, tracks]);

  if (!open) return null;

  const trim = Math.max(0, outSeconds - inSeconds);
  const audioOnly = mode === 'audio';
  const targetExt = audioOnly ? `.${audioCodec}` : '.mp4';

  // Filename without an explicit extension; we always re-append `targetExt`.
  const baseName = filename.replace(/\.[^.]+$/, '').trim() || 'clip-export';
  const finalFilename = `${baseName.replace(/[\\/:*?"<>|]/g, '_')}${targetExt}`;

  const pickDirectory = async () => {
    const dir = await onPickDirectory(exportDir || clipDir);
    if (dir) setExportDir(dir);
  };

  // Muted tracks are silent; trims limit each track to its own part of the range.
  const mixForExport = () =>
    tracks.map((t) => ({
      index: t.index,
      gain: t.muted ? 0 : t.level,
      muted: t.muted,
      trimIn: t.trimIn ?? undefined,
      trimOut: t.trimOut ?? undefined
    }));

  const uploadClip = async () => {
    if (!editsReady || uploading || running) return;
    setUploading(true);
    setUploadResult(null);
    setShareProgress(null);
    setLinkDialogOpen(false);
    const result = await onUpload({
      clipPath,
      outputPath: '', // the main process exports to a temporary file
      inSeconds,
      outSeconds,
      videoCodec: codec,
      crf,
      trackGains: mixForExport()
    }).catch((): FireshareUploadResult => ({ ok: false, error: 'Could not complete the upload.' }));
    if (!result.ok) setShareProgress({ stage: 'error', percent: 0, message: result.error });
    setUploading(false);
    setUploadResult(result);
    setLinkDialogOpen(result.ok);
  };

  const submit = async () => {
    if (!editsReady || uploading || running) return;
    if (!exportDir) {
      await pickDirectory();
      return;
    }
    setRunning(true);
    setCompletedPaths(null);
    const sep = /\\/.test(exportDir) && !/\//.test(exportDir) ? '\\' : '/';
    const outputPath = `${exportDir.replace(/[\\/]+$/, '')}${sep}${finalFilename}`;
    const selectedTracks = audioOnly
      ? tracks
          .filter((t) => audioTracks.includes(t.index))
          .map((t) => ({ index: t.index, label: t.name }))
      : [];
    const result = await onExport({
      clipPath,
      outputPath,
      inSeconds,
      outSeconds,
      videoCodec: codec,
      crf,
      trackGains: mixForExport(),
      audioOnly: audioOnly ? { tracks: selectedTracks, codec: audioCodec } : undefined
    });
    setRunning(false);
    if (result.success && result.outputPaths && result.outputPaths.length > 0) {
      setCompletedPaths(result.outputPaths);
    }
  };

  const toggleAudioTrack = (index: number) =>
    setAudioTracks((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  const allAudioSelected = audioTracks.length === tracks.length && tracks.length > 0;

  const showProgress = progress && !completedPaths;

  return (
    <div
      style={modalScrim()}
      onClick={() => {
        if (!running) onClose();
      }}
    >
      <div onClick={(e) => e.stopPropagation()} style={modalShell()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
          <div style={{ fontSize: 16, fontWeight: 600 }}>
            {completedPaths ? 'Export complete' : 'Export trimmed range'}
          </div>
          <button onClick={onClose} className="icon-btn" style={{ width: 26, height: 26, borderRadius: 8 }} disabled={running}>
            <X size={14} />
          </button>
        </div>

        {completedPaths ? (
          <CompletedPanel paths={completedPaths} onRevealInFinder={onRevealInFinder} onClose={onClose} />
        ) : (
          <>
            <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.6)', marginBottom: 14 }}>
              Trim {trim.toFixed(2)}s from {inSeconds.toFixed(2)}s → {outSeconds.toFixed(2)}s
              {audioOnly ? ' as audio only.' : ' with current mix.'}
            </div>

            <Field label="Format">
              <div style={{ display: 'flex', gap: 8 }}>
                {(
                  [
                    { id: 'video', label: 'Video + audio', desc: 'Mix all tracks per mixer' },
                    { id: 'audio', label: 'Audio only', desc: 'Single track export' }
                  ] as const
                ).map((m) => {
                  const active = mode === m.id;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setMode(m.id)}
                      disabled={running}
                      style={tileBtn(active, running)}
                    >
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{m.label}</div>
                      <div style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>{m.desc}</div>
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label="Filename">
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  value={filename}
                  onChange={(e) => setFilename(e.target.value)}
                  style={inputStyle()}
                  placeholder="clip-export"
                  disabled={running}
                />
                <span style={extBadge()}>{targetExt}</span>
              </div>
            </Field>

            <Field label="Output folder">
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <div
                  style={{
                    ...inputStyle(),
                    padding: '8px 12px',
                    cursor: 'default',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    color: exportDir ? '#fff' : 'rgba(255,255,255,0.4)'
                  }}
                  title={exportDir || 'Choose where to save the export'}
                >
                  {exportDir || 'No folder selected'}
                </div>
                <button onClick={pickDirectory} disabled={running} style={browseBtn(running)}>
                  <FolderOpen size={12} /> Browse
                </button>
              </div>
            </Field>

            {audioOnly ? (
              <>
                <Field label="Audio codec">
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    {(
                      [
                        { id: 'mp3', label: 'MP3', desc: '320 kbps · small + universal' },
                        { id: 'aac', label: 'AAC', desc: '320 kbps · M4A-friendly' },
                        { id: 'wav', label: 'WAV', desc: 'Lossless 16-bit PCM' },
                        { id: 'flac', label: 'FLAC', desc: 'Lossless compressed' }
                      ] as const
                    ).map((c) => {
                      const active = audioCodec === c.id;
                      return (
                        <button
                          key={c.id}
                          onClick={() => setAudioCodec(c.id)}
                          disabled={running}
                          style={{ ...tileBtn(active, running), flex: '1 1 45%' }}
                        >
                          <div style={{ fontSize: 12, fontWeight: 600 }}>{c.label}</div>
                          <div style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>{c.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </Field>

                <Field
                  label={
                    audioTracks.length > 1
                      ? `Tracks · ${audioTracks.length} selected`
                      : audioTracks.length === 1
                      ? 'Track'
                      : 'Tracks · none selected'
                  }
                  hint={
                    audioTracks.length > 1
                      ? 'Selected tracks are mixed into a single audio file using the mixer levels.'
                      : undefined
                  }
                >
                  {tracks.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)' }}>No audio tracks detected.</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', marginBottom: 2 }}>
                        <button
                          onClick={() =>
                            setAudioTracks(allAudioSelected ? [] : tracks.map((t) => t.index))
                          }
                          disabled={running}
                          style={{
                            background: 'transparent',
                            border: 'none',
                            color: 'rgba(255,255,255,0.55)',
                            fontSize: 10,
                            fontWeight: 600,
                            letterSpacing: '0.04em',
                            textTransform: 'uppercase',
                            cursor: running ? 'not-allowed' : 'pointer',
                            padding: '2px 4px'
                          }}
                        >
                          {allAudioSelected ? 'Clear' : 'Select all'}
                        </button>
                      </div>
                      {tracks.map((t) => {
                        const active = audioTracks.includes(t.index);
                        return (
                          <button
                            key={t.index}
                            onClick={() => toggleAudioTrack(t.index)}
                            disabled={running}
                            style={trackRow(active, running)}
                          >
                            <span
                              style={{
                                width: 14,
                                height: 14,
                                borderRadius: 4,
                                border: '1.5px solid ' + (active ? '#fff' : 'rgba(255,255,255,0.35)'),
                                background: active ? '#fff' : 'transparent',
                                flexShrink: 0,
                                display: 'grid',
                                placeItems: 'center',
                                color: '#000',
                                fontSize: 10,
                                fontWeight: 700,
                                lineHeight: 1
                              }}
                            >
                              {active ? '✓' : ''}
                            </span>
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: t.color,
                                flexShrink: 0
                              }}
                            />
                            <span style={{ flex: 1, textAlign: 'left', fontSize: 12, fontWeight: 600 }}>{t.name}</span>
                            <span
                              style={{
                                fontSize: 10,
                                fontFamily: '"JetBrains Mono", monospace',
                                opacity: 0.6
                              }}
                            >
                              {t.codec} · {t.channels}CH
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </Field>
              </>
            ) : (
              <>
                <Field label="Video codec">
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(
                      [
                        { id: 'h264', label: 'H.264 CRF', desc: 'Most compatible' },
                        { id: 'h265', label: 'H.265 CRF', desc: 'Smaller file' },
                        { id: 'copy', label: 'Fast when safe', desc: 'Copy compatible full clips; otherwise use H.264' }
                      ] as const
                    ).map((c) => {
                      const active = codec === c.id;
                      return (
                        <button
                          key={c.id}
                          onClick={() => setCodec(c.id)}
                          disabled={running}
                          style={tileBtn(active, running)}
                        >
                          <div style={{ fontSize: 12, fontWeight: 600 }}>{c.label}</div>
                          <div style={{ fontSize: 10, opacity: 0.7, marginTop: 2 }}>{c.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </Field>

                {codec !== 'copy' && (
                  <Field
                    label={`CRF (quality) — ${crf}`}
                    hint="Lower = better quality + larger file. 18 is visually lossless."
                  >
                    <input
                      type="range"
                      min={14}
                      max={28}
                      value={crf}
                      onChange={(e) => setCrf(parseInt(e.target.value, 10))}
                      style={{ width: '100%' }}
                      disabled={running}
                    />
                  </Field>
                )}
              </>
            )}

            {showProgress && (
              <div style={{ marginTop: 6, marginBottom: 14 }}>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.65)', marginBottom: 4 }}>
                  {progress.stage} — {progress.progress}%
                </div>
                <div style={{ height: 4, background: 'rgba(255,255,255,0.08)', borderRadius: 99, overflow: 'hidden' }}>
                  <div
                    style={{
                      height: '100%',
                      width: `${progress.progress}%`,
                      background: '#fff',
                      transition: 'width 80ms linear'
                    }}
                  />
                </div>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={onClose} disabled={running} style={cancelBtn()}>
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={
                  running || uploading || !editsReady ||
                  trim <= 0 ||
                  (audioOnly && (tracks.length === 0 || audioTracks.length === 0))
                }
                style={primaryBtn(running)}
              >
                {running
                  ? 'Encoding…'
                  : audioOnly && audioTracks.length > 1
                  ? `Export mix of ${audioTracks.length} tracks`
                  : 'Export'}
              </button>
              {!audioOnly && (
                <button
                  onClick={uploadClip}
                  disabled={running || uploading || !editsReady || trim <= 0}
                  title="Muted tracks are left out. Uploads to your Fireshare server."
                  style={primaryBtn(uploading)}
                >
                  {uploading ? 'Uploading…' : 'Upload to Fireshare'}
                </button>
              )}
            </div>
            {!editsReady && <p role="status">{loadFailed ? 'Could not load the clip’s audio edits. Reselect the clip to retry.' : 'Loading clip edits…'}</p>}
            <UploadProgress progress={shareProgress} />
          </>
        )}
      </div>
      {linkDialogOpen && uploadResult?.ok && (
        <ShareLinkDialog
          url={uploadResult.url}
          onOpen={onOpenLink}
          onClose={() => setLinkDialogOpen(false)}
        />
      )}
    </div>
  );
}

function CompletedPanel({
  paths,
  onRevealInFinder,
  onClose
}: {
  paths: string[];
  onRevealInFinder: (p: string) => void;
  onClose: () => void;
}): JSX.Element {
  const first = paths[0];
  const multi = paths.length > 1;
  return (
    <div>
      <div
        style={{
          display: 'flex',
          gap: 12,
          alignItems: 'flex-start',
          padding: '14px 16px',
          background: 'rgba(155, 186, 177, 0.1)',
          border: '1px solid rgba(155, 186, 177, 0.25)',
          borderRadius: 12,
          marginBottom: 16
        }}
      >
        <CheckCircle2 size={22} color="#9bbab1" style={{ marginTop: 2 }} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>
            {multi ? `${paths.length} files saved successfully` : 'Saved successfully'}
          </div>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              marginTop: 6,
              maxHeight: 120,
              overflow: 'auto'
            }}
          >
            {paths.map((p) => (
              <div
                key={p}
                style={{
                  fontSize: 11,
                  fontFamily: '"JetBrains Mono", monospace',
                  color: 'rgba(255,255,255,0.6)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap'
                }}
                title={p}
              >
                {p}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
        <button onClick={() => onRevealInFinder(first)} style={cancelBtn()}>
          {multi ? 'Show folder' : 'Show in Finder'}
        </button>
        <button onClick={onClose} style={primaryBtn(false)}>
          Done
        </button>
      </div>
    </div>
  );
}

function modalScrim(): React.CSSProperties {
  return { position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.55)', display: 'grid', placeItems: 'center', zIndex: 100 };
}

function modalShell(): React.CSSProperties {
  return {
    width: 560,
    maxWidth: '90vw',
    maxHeight: '90vh',
    overflow: 'auto',
    background: 'rgba(20,20,30,0.92)',
    backdropFilter: 'blur(40px) saturate(1.6)',
    WebkitBackdropFilter: 'blur(40px) saturate(1.6)',
    border: '1px solid rgba(255,255,255,0.12)',
    borderRadius: 18,
    boxShadow: '0 30px 60px -20px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.08)',
    padding: 24
  };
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
    minWidth: 0,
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

function extBadge(): React.CSSProperties {
  return {
    padding: '8px 10px',
    borderRadius: 8,
    background: 'rgba(255,255,255,0.04)',
    border: '1px solid rgba(255,255,255,0.06)',
    fontSize: 11,
    fontFamily: '"JetBrains Mono", monospace',
    color: 'rgba(255,255,255,0.6)'
  };
}

function browseBtn(running: boolean): React.CSSProperties {
  return {
    padding: '8px 12px',
    borderRadius: 8,
    background: 'rgba(255,255,255,0.08)',
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: 600,
    border: 'none',
    cursor: running ? 'not-allowed' : 'pointer',
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0
  };
}

function tileBtn(active: boolean, running: boolean): React.CSSProperties {
  return {
    flex: 1,
    textAlign: 'left',
    padding: '10px 12px',
    borderRadius: 10,
    background: active ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.06)',
    color: active ? '#000' : 'rgba(255,255,255,0.85)',
    border: '1px solid ' + (active ? 'transparent' : 'rgba(255,255,255,0.08)'),
    cursor: running ? 'not-allowed' : 'pointer'
  };
}

function trackRow(active: boolean, running: boolean): React.CSSProperties {
  return {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '8px 12px',
    background: active ? 'rgba(255,255,255,0.12)' : 'rgba(255,255,255,0.04)',
    border: '1px solid ' + (active ? 'rgba(255,255,255,0.2)' : 'rgba(255,255,255,0.06)'),
    borderRadius: 10,
    cursor: running ? 'not-allowed' : 'pointer',
    color: 'rgba(255,255,255,0.85)'
  };
}

function cancelBtn(): React.CSSProperties {
  return {
    padding: '10px 16px',
    borderRadius: 10,
    background: 'rgba(255,255,255,0.06)',
    color: 'rgba(255,255,255,0.75)',
    fontSize: 12,
    fontWeight: 500,
    border: 'none',
    cursor: 'pointer'
  };
}

function primaryBtn(running: boolean): React.CSSProperties {
  return {
    padding: '10px 18px',
    borderRadius: 10,
    background: '#fff',
    color: '#000',
    fontSize: 12,
    fontWeight: 600,
    border: 'none',
    cursor: running ? 'not-allowed' : 'pointer',
    opacity: running ? 0.6 : 1
  };
}
