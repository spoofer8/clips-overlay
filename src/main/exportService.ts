import ffmpeg from 'fluent-ffmpeg';
import * as fs from 'node:fs';
import { execFile } from 'node:child_process';
import ffprobeStatic from 'ffprobe-static';
import type { ExportOptions, ExportProgress } from '../shared/types';

export type ProgressCallback = (p: ExportProgress) => void;

let activeCommand: ReturnType<typeof ffmpeg> | null = null;

export function cancelExport(): void {
  if (activeCommand) {
    try {
      // fluent-ffmpeg attaches kill() that sends SIGKILL to the underlying process.
      (activeCommand as unknown as { kill: (s?: string) => void }).kill('SIGKILL');
    } catch (err) {
      console.error('[export] cancel failed:', err);
    }
    activeCommand = null;
  }
}

export async function exportRange(opts: ExportOptions, onProgress?: ProgressCallback): Promise<string[]> {
  const trim = Math.max(0, opts.outSeconds - opts.inSeconds);
  if (trim <= 0) throw new Error('Out point must be after in point');

  if (opts.audioOnly) {
    return exportAudioTracks(opts, trim, onProgress);
  }
  const copy = opts.videoCodec === 'copy' && await canCopyVideo(opts);
  return [await exportVideo(opts, trim, copy, onProgress)];
}

// shortcut: only copy whole, zero-based browser-compatible MP4s; trimmed copy needs packet-level boundary checks.
function canCopyVideo(opts: ExportOptions): Promise<boolean> {
  if (opts.inSeconds !== 0 || !/\.mp4$/i.test(opts.clipPath)) return Promise.resolve(false);
  return new Promise((resolve) => {
    ffmpeg.ffprobe(opts.clipPath, (err, data) => {
      if (err) return resolve(false);
      const video = data.streams.find((stream) => stream.codec_type === 'video');
      const duration = Number(data.format.duration);
      if (!video || !data.format.format_name?.split(',').includes('mp4') ||
        video.codec_name !== 'h264' || video.codec_tag_string !== 'avc1' || video.pix_fmt !== 'yuv420p' ||
        !['Constrained Baseline', 'Baseline', 'Main', 'High'].includes(String(video.profile)) ||
        !(Number(video.level) > 0 && Number(video.level) <= 52) ||
        !(duration > 0 && Math.abs(duration - opts.outSeconds) < 0.000001) ||
        !data.streams.filter((stream) => stream.codec_type === 'video' || stream.codec_type === 'audio')
          .every((stream) => stream.start_time != null && Number(stream.start_time) === 0)) return resolve(false);
      if (video.field_order === 'progressive') return resolve(true);
      if (video.field_order !== 'unknown') return resolve(false);
      // shortcut: bundled ffprobe often reports unknown for AVC; sample initial frames, not the entire clip.
      const bin = (process.env.FFPROBE_PATH || ffprobeStatic.path).replace('app.asar/', 'app.asar.unpacked/').replace('app.asar\\', 'app.asar.unpacked\\');
      execFile(bin, ['-v', 'error', '-select_streams', 'v:0', '-read_intervals', '%+#24',
        '-show_frames', '-show_entries', 'frame=interlaced_frame', '-of', 'json', opts.clipPath],
      { timeout: 5000, windowsHide: true }, (error, stdout) => {
        if (error) return resolve(false);
        try {
          const { frames } = JSON.parse(stdout);
          resolve(Array.isArray(frames) && frames.length > 0 && frames.every((frame) => frame.interlaced_frame === 0));
        } catch {
          resolve(false);
        }
      });
    });
  });
}

type TrackGain = ExportOptions['trackGains'][number];

// Where a track is heard in the export, in export seconds, or null when it is silent there.
// The input is seeked to inSeconds, so the track's samples start at zero there.
function audibleRegion(t: TrackGain, inSeconds: number, outSeconds: number): { from: number; to: number } | null {
  const from = Math.max(inSeconds, t.trimIn ?? inSeconds);
  const to = Math.min(outSeconds, t.trimOut ?? outSeconds);
  return to > from ? { from: from - inSeconds, to: to - inSeconds } : null;
}

// One track's filter: the whole track when untrimmed, else its trimmed part placed at its own time.
function trackFilter(t: TrackGain, r: { from: number; to: number }, label: string, outLen: number): string {
  const gain = `volume=${t.gain.toFixed(4)}`;
  if (r.from === 0 && r.to >= outLen) return `[0:a:${t.index}]${gain}[${label}]`;
  // apad keeps the track as long as the export, so the mix never ends before the video.
  return (
    `[0:a:${t.index}]atrim=start=${r.from.toFixed(3)}:end=${r.to.toFixed(3)},asetpts=PTS-STARTPTS,` +
    `adelay=${Math.round(r.from * 1000)}:all=1,${gain},apad=whole_dur=${outLen.toFixed(3)}[${label}]`
  );
}

// Mixes the audible tracks into [aout]. Returns false when no track is audible in the range.
function mixTracks(
  command: ReturnType<typeof ffmpeg>,
  tracks: TrackGain[],
  inSeconds: number,
  outSeconds: number,
  normalize: boolean
): boolean {
  const live = tracks.flatMap((t) => {
    const r = audibleRegion(t, inSeconds, outSeconds);
    return r ? [{ t, r }] : [];
  });
  if (live.length === 0) return false;
  const outLen = outSeconds - inSeconds;
  if (live.length === 1) {
    command.complexFilter(trackFilter(live[0].t, live[0].r, 'aout', outLen));
  } else {
    const parts = live.map((x, i) => trackFilter(x.t, x.r, `a${i}`, outLen));
    const norm = normalize ? '' : ':normalize=0';
    parts.push(
      `${live.map((_, i) => `[a${i}]`).join('')}amix=inputs=${live.length}:duration=longest:dropout_transition=0${norm}[aout]`
    );
    command.complexFilter(parts.join(';'));
  }
  command.outputOptions(['-map', '[aout]']);
  return true;
}

// ─── Video + amix audio (single output) ───────────────────────────────────
function exportVideo(opts: ExportOptions, trim: number, copy: boolean, onProgress?: ProgressCallback): Promise<string> {
  return new Promise((resolve, reject) => {
    safeUnlink(opts.outputPath);
    const command = ffmpeg(opts.clipPath).outputOptions(['-t', String(trim)]);
    if (!copy) command.inputOptions(['-ss', String(opts.inSeconds)]);

    const enabled = opts.trackGains.filter((t) => !t.muted && t.gain > 0.0001);
    if (mixTracks(command, enabled, opts.inSeconds, opts.outSeconds, false)) {
      command.outputOptions(['-map', '0:v:0']);
    } else {
      command.outputOptions(['-an']);
    }

    if (copy) {
      command.outputOptions(['-c:v', 'copy']);
    } else if (opts.videoCodec === 'h265') {
      command.outputOptions(['-c:v', 'libx265', '-crf', String(opts.crf), '-preset', 'medium']);
    } else {
      command.outputOptions(['-c:v', 'libx264', '-crf', String(opts.crf), '-preset', 'medium', '-pix_fmt', 'yuv420p']);
    }
    command.outputOptions(['-c:a', 'aac', '-b:a', '192k', '-y']);
    command.output(opts.outputPath);

    wireProgress(command, trim, 'Encoding', onProgress);
    command.on('end', () => {
      activeCommand = null;
      onProgress?.({ stage: 'Done', progress: 100 });
      resolve(opts.outputPath);
    });
    command.on('error', (err: Error) => {
      activeCommand = null;
      reject(err);
    });
    activeCommand = command;
    command.run();
  });
}

// ─── Audio-only: every selected track is amix'd into ONE output file ─────
function exportAudioTracks(opts: ExportOptions, trim: number, onProgress?: ProgressCallback): Promise<string[]> {
  return new Promise((resolve, reject) => {
    if (!opts.audioOnly) return resolve([]);
    const { tracks, codec } = opts.audioOnly;
    if (tracks.length === 0) return reject(new Error('Select at least one audio track'));

    safeUnlink(opts.outputPath);

    // Selection in the modal is the inclusion decision; the gain we apply per
    // track comes from the mixer's level slider (mute is ignored — if it's
    // checked, it's in). This way the mixed audio file matches what the user
    // would hear if they un-muted each chosen track.
    const byIndex = new Map(opts.trackGains.map((g) => [g.index, g]));
    const enabled: TrackGain[] = tracks.map((t) => {
      const g = byIndex.get(t.index);
      return { index: t.index, gain: Math.max(0, g?.gain ?? 1), muted: false, trimIn: g?.trimIn, trimOut: g?.trimOut };
    });

    const command = ffmpeg(opts.clipPath)
      .inputOptions(['-ss', String(opts.inSeconds)])
      .outputOptions(['-t', String(trim), '-vn']);

    if (!mixTracks(command, enabled, opts.inSeconds, opts.outSeconds, true)) {
      return reject(new Error('None of the selected tracks is audible in this range'));
    }

    switch (codec) {
      case 'mp3':
        command.outputOptions(['-c:a', 'libmp3lame', '-b:a', '320k']);
        break;
      case 'wav':
        command.outputOptions(['-c:a', 'pcm_s16le']);
        break;
      case 'flac':
        command.outputOptions(['-c:a', 'flac']);
        break;
      case 'aac':
      default:
        command.outputOptions(['-c:a', 'aac', '-b:a', '320k']);
        break;
    }
    command.outputOptions(['-y']);
    command.output(opts.outputPath);

    const stage = enabled.length > 1 ? `Mixing ${enabled.length} tracks` : 'Encoding';
    wireProgress(command, trim, stage, onProgress);
    command.on('end', () => {
      activeCommand = null;
      onProgress?.({ stage: 'Done', progress: 100 });
      resolve([opts.outputPath]);
    });
    command.on('error', (err: Error) => {
      activeCommand = null;
      reject(err);
    });
    activeCommand = command;
    command.run();
  });
}

function wireProgress(
  command: ReturnType<typeof ffmpeg>,
  trim: number,
  stage: string,
  onProgress?: ProgressCallback
): void {
  let lastTime = 0;
  command.on('start', (cmd: string) => {
    console.log('[export] ffmpeg start:', cmd);
    onProgress?.({ stage, progress: 0 });
  });
  command.on('progress', (p: { timemark?: string; percent?: number }) => {
    let pct = 0;
    if (typeof p.percent === 'number' && !isNaN(p.percent)) {
      pct = Math.max(0, Math.min(99, p.percent));
    } else if (p.timemark) {
      const [h, m, s] = p.timemark.split(':').map(Number);
      const t = h * 3600 + m * 60 + (s || 0);
      if (t > lastTime) lastTime = t;
      pct = Math.max(0, Math.min(99, (t / trim) * 100));
    }
    onProgress?.({ stage, progress: Math.round(pct) });
  });
}

function safeUnlink(p: string): void {
  if (fs.existsSync(p)) {
    try {
      fs.unlinkSync(p);
    } catch {
      /* ffmpeg -y will overwrite */
    }
  }
}

