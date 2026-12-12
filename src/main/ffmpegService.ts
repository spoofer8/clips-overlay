import * as path from 'node:path';
import * as fs from 'node:fs';
import * as crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { app } from 'electron';
import ffmpegPath from 'ffmpeg-static';
import ffprobeStatic from 'ffprobe-static';
import ffmpeg from 'fluent-ffmpeg';
import type { ProbedClip, ProbedStream, ThumbnailStrip } from '../shared/types';

// In packaged builds, ffmpeg-static and ffprobe-static live inside asar.unpacked.
function unpacked(p: string): string {
  return p.replace('app.asar', 'app.asar.unpacked');
}

const THUMB_CONCURRENCY = 4;
const ffmpegBin = ffmpegPath ? unpacked(ffmpegPath) : null;
const ffprobeBin = ffprobeStatic?.path ? unpacked(ffprobeStatic.path) : null;
if (ffmpegBin) ffmpeg.setFfmpegPath(ffmpegBin);
if (ffprobeBin) ffmpeg.setFfprobePath(ffprobeBin);

export function getFfmpegPath(): string | null {
  return ffmpegBin;
}

export function getFfprobePath(): string | null {
  return ffprobeBin;
}

export function clipCacheDir(clipPath: string): string {
  const stat = fs.statSync(clipPath);
  const key = crypto
    .createHash('sha1')
    .update(`${clipPath}:${stat.size}:${stat.mtimeMs}`)
    .digest('hex')
    .slice(0, 20);
  const root = path.join(app.getPath('userData'), 'clip-cache', key);
  fs.mkdirSync(root, { recursive: true });
  return root;
}

export function probe(clipPath: string): Promise<ProbedClip> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(clipPath, (err, data) => {
      if (err) return reject(err);
      const streams = data.streams ?? [];
      const v = streams.find((s) => s.codec_type === 'video');
      const audioStreams: ProbedStream[] = [];
      let i = 0;
      for (const s of streams) {
        if (s.codec_type !== 'audio') continue;
        const sr = typeof s.sample_rate === 'string' ? parseInt(s.sample_rate, 10) : s.sample_rate;
        audioStreams.push({
          index: i++,
          codec: s.codec_name ?? 'unknown',
          channels: s.channels ?? 2,
          sampleRate: typeof sr === 'number' && !isNaN(sr) ? sr : undefined,
          language: s.tags?.language,
          title: s.tags?.title
        });
      }

      let fps = 0;
      const fr = (v?.r_frame_rate ?? '').toString();
      const m = fr.match(/^(\d+)\/(\d+)$/);
      if (m) {
        const num = parseInt(m[1], 10);
        const den = parseInt(m[2], 10);
        fps = den > 0 ? num / den : 0;
      } else if (!isNaN(parseFloat(fr))) {
        fps = parseFloat(fr);
      }

      resolve({
        duration: typeof data.format?.duration === 'number' ? data.format.duration : parseFloat(String(data.format?.duration ?? 0)) || 0,
        width: v?.width ?? 0,
        height: v?.height ?? 0,
        fps: Math.round(fps * 1000) / 1000,
        videoCodec: v?.codec_name ?? 'unknown',
        audioStreams
      });
    });
  });
}

export async function generateThumbnails(clipPath: string, count = 24): Promise<ThumbnailStrip> {
  const cache = clipCacheDir(clipPath);
  const dir = path.join(cache, 'thumbs');
  fs.mkdirSync(dir, { recursive: true });
  const expected = Array.from({ length: count }, (_, i) =>
    path.join(dir, `thumb-${String(i + 1).padStart(3, '0')}.jpg`)
  );

  const allCached = expected.every((p) => fs.existsSync(p));
  if (allCached) {
    return { count, paths: expected.map((p) => p) };
  }

  const meta = await probe(clipPath);
  const duration = Math.max(0.5, meta.duration);
  const ff = ffmpegBin;
  if (!ff) throw new Error('ffmpeg binary unavailable');

  // Seek to each timestamp and grab one frame: far cheaper than decoding the whole video to pick
  // frames out of it (about 5x faster on a 10 minute clip, and it leaves the CPU free for audio).
  // A few run at a time. A frame that fails is padded below with the last good one.
  const interval = duration / count;
  const grab = (i: number) =>
    new Promise<void>((resolve) => {
      const proc = spawn(
        ff,
        ['-nostdin', '-v', 'error', '-y', '-ss', String(Math.max(0, i * interval)), '-i', clipPath, '-frames:v', '1', '-vf', 'scale=160:-1', '-q:v', '4', expected[i]],
        { windowsHide: true, stdio: 'ignore' }
      );
      proc.on('error', () => resolve());
      proc.on('close', () => resolve());
    });
  let next = 0;
  const worker = async () => {
    while (next < count) await grab(next++);
  };
  await Promise.all(Array.from({ length: Math.min(THUMB_CONCURRENCY, count) }, worker));

  const found = expected.filter((p) => fs.existsSync(p));
  if (found.length === 0) throw new Error('no thumbnails could be generated');
  const last = found[found.length - 1];
  return { count, paths: expected.map((p) => (fs.existsSync(p) ? p : last)) };
}
