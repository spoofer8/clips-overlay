import ffmpeg from 'fluent-ffmpeg';
import * as fs from 'node:fs';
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

export function exportRange(opts: ExportOptions, onProgress?: ProgressCallback): Promise<string> {
  return new Promise((resolve, reject) => {
    if (fs.existsSync(opts.outputPath)) {
      try {
        fs.unlinkSync(opts.outputPath);
      } catch {
        /* leave it; ffmpeg -y will overwrite */
      }
    }

    const trim = Math.max(0, opts.outSeconds - opts.inSeconds);
    if (trim <= 0) return reject(new Error('Out point must be after in point'));

    const command = ffmpeg(opts.clipPath).inputOptions(['-ss', String(opts.inSeconds)]).outputOptions(['-t', String(trim)]);

    if (opts.audioOnly) {
      // Audio-only export: drop video, pick a single track, encode in chosen format.
      const { trackIndex, codec } = opts.audioOnly;
      command.outputOptions(['-vn', '-map', `0:a:${trackIndex}`]);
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
    } else {
      // Audio: build amix filter with per-track gains.
      const enabled = opts.trackGains.filter((t) => !t.muted && t.gain > 0.0001);
      if (enabled.length === 0) {
        command.outputOptions(['-an']);
      } else if (enabled.length === 1) {
        const t = enabled[0];
        command.outputOptions(['-map', `0:a:${t.index}`, '-filter:a', `volume=${t.gain.toFixed(4)}`]);
      } else {
        const filterParts: string[] = [];
        const labels: string[] = [];
        enabled.forEach((t, i) => {
          const lbl = `a${i}`;
          filterParts.push(`[0:a:${t.index}]volume=${t.gain.toFixed(4)}[${lbl}]`);
          labels.push(`[${lbl}]`);
        });
        filterParts.push(`${labels.join('')}amix=inputs=${enabled.length}:duration=longest:dropout_transition=0[aout]`);
        command.complexFilter(filterParts.join(';'));
        command.outputOptions(['-map', '0:v:0', '-map', '[aout]']);
      }

      // Video codec selection
      if (opts.videoCodec === 'copy') {
        command.outputOptions(['-c:v', 'copy']);
      } else if (opts.videoCodec === 'h265') {
        command.outputOptions(['-c:v', 'libx265', '-crf', String(opts.crf), '-preset', 'medium']);
      } else {
        command.outputOptions(['-c:v', 'libx264', '-crf', String(opts.crf), '-preset', 'medium', '-pix_fmt', 'yuv420p']);
      }
      command.outputOptions(['-c:a', 'aac', '-b:a', '192k', '-y']);
    }

    command.output(opts.outputPath);

    let lastTime = 0;
    command.on('start', (cmd: string) => {
      console.log('[export] ffmpeg start:', cmd);
      onProgress?.({ stage: 'Encoding', progress: 0 });
    });
    command.on('progress', (p: { timemark?: string; percent?: number }) => {
      let pct = 0;
      if (typeof p.percent === 'number' && !isNaN(p.percent)) {
        pct = Math.max(0, Math.min(99, p.percent));
      } else if (p.timemark) {
        const [h, m, s] = p.timemark.split(':').map(Number);
        const t = (h * 3600 + m * 60 + (s || 0));
        if (t > lastTime) lastTime = t;
        pct = Math.max(0, Math.min(99, (t / trim) * 100));
      }
      onProgress?.({ stage: 'Encoding', progress: Math.round(pct) });
    });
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
