import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import type { ExtractedTrack, ProbedStream } from '../shared/types';
import { clipCacheDir, getFfmpegPath, probe } from './ffmpegService';

const PEAK_BUCKETS = 300;

function peaksFromRaw(rawPath: string, buckets = PEAK_BUCKETS): number[] {
  const pcm = fs.readFileSync(rawPath);
  const samples = Math.floor(pcm.length / 4);
  const peaks = new Array<number>(buckets).fill(0);
  if (samples === 0) return peaks;
  const bucketSize = Math.max(1, Math.floor(samples / buckets));
  for (let i = 0; i < buckets; i++) {
    const end = Math.min((i + 1) * bucketSize, samples);
    let max = 0;
    for (let j = i * bucketSize; j < end; j++) {
      const v = Math.abs(pcm.readFloatLE(j * 4));
      if (v > max) max = v;
    }
    peaks[i] = max;
  }
  return peaks;
}

// Extracts one track: its playback WAV and its waveform samples in a single ffmpeg run, reporting
// 0-99 from ffmpeg's own progress.
function extractOne(
  clipPath: string,
  job: { index: number; wavPath: string; rawPath: string },
  duration: number,
  onProgress: (percent: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = getFfmpegPath();
    if (!ff) return reject(new Error('ffmpeg binary unavailable'));
    const map = ['-map', `0:a:${job.index}`, '-vn'];
    const args = [
      '-nostdin', '-hide_banner', '-loglevel', 'error', '-progress', 'pipe:1', '-y', '-i', clipPath,
      ...map, '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', '-f', 'wav', job.wavPath,
      ...map, '-ac', '1', '-ar', '8000', '-f', 'f32le', job.rawPath
    ];
    const proc = spawn(ff, args, { windowsHide: true });
    let err = '';
    let buf = '';
    proc.stdout.on('data', (c: Buffer) => {
      buf += c.toString();
      const lines = buf.split('\n');
      buf = lines.pop() ?? '';
      for (const line of lines) {
        const m = /^out_time_us=(\d+)/.exec(line);
        if (m && duration > 0) onProgress(Math.min(99, Math.round((Number(m[1]) / 1e6 / duration) * 100)));
      }
    });
    proc.stderr.on('data', (c: Buffer) => (err += c.toString()));
    proc.on('error', reject);
    proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg audio extract exited ${code}: ${err.trim().slice(-300)}`))));
  });
}

export async function extractTracks(clipPath: string, onProgress: (percent: number) => void = () => {}): Promise<ExtractedTrack[]> {
  const meta = await probe(clipPath);
  const cache = clipCacheDir(clipPath);
  const files = meta.audioStreams.map((stream) => ({
    stream,
    wavPath: path.join(cache, `track-${stream.index}.wav`),
    peaksPath: path.join(cache, `track-${stream.index}.peaks.json`),
    rawPath: path.join(cache, `track-${stream.index}.raw`)
  }));

  // A track is cached only when both its WAV and its peaks exist; anything else is rebuilt.
  const missing = files.filter((f) => !fs.existsSync(f.wavPath) || !fs.existsSync(f.peaksPath));
  if (missing.length > 0) {
    // Write to a temp name so an interrupted run never leaves a half-written WAV that looks cached.
    // Tracks extract in parallel (measured faster than one ffmpeg run for all of them); the bar
    // shows the average, so it reaches 100 only when the slowest track is done.
    const done = new Array<number>(missing.length).fill(0);
    try {
      await Promise.all(
        missing.map((f, i) =>
          extractOne(clipPath, { index: f.stream.index, wavPath: `${f.wavPath}.part`, rawPath: f.rawPath }, meta.duration, (percent) => {
            done[i] = percent;
            onProgress(Math.round(done.reduce((a, b) => a + b, 0) / done.length));
          })
        )
      );
      for (const f of missing) {
        fs.renameSync(`${f.wavPath}.part`, f.wavPath);
        fs.writeFileSync(f.peaksPath, JSON.stringify(peaksFromRaw(f.rawPath)), 'utf-8');
      }
    } finally {
      for (const f of missing) {
        fs.rmSync(f.rawPath, { force: true });
        fs.rmSync(`${f.wavPath}.part`, { force: true });
      }
    }
  }
  onProgress(100);

  return files.map(({ stream, wavPath, peaksPath }) => ({
    index: stream.index,
    wavPath,
    peaksPath,
    peaks: JSON.parse(fs.readFileSync(peaksPath, 'utf-8')) as number[],
    channels: stream.channels,
    codec: stream.codec,
    language: stream.language,
    title: stream.title
  }));
}

export function buildTrackName(stream: ProbedStream, index: number): string {
  if (stream.title) return stream.title;
  if (stream.language) return `Track ${index + 1} (${stream.language.toUpperCase()})`;
  return `Track ${index + 1}`;
}
