import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawn } from 'node:child_process';
import ffmpeg from 'fluent-ffmpeg';
import type { ExtractedTrack, ProbedStream } from '../shared/types';
import { clipCacheDir, getFfmpegPath, probe } from './ffmpegService';

const PEAK_BUCKETS = 300;

function extractWav(clipPath: string, streamIndex: number, outPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    ffmpeg(clipPath)
      .outputOptions(['-map', `0:a:${streamIndex}`, '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', '-vn', '-y'])
      .output(outPath)
      .on('error', reject)
      .on('end', () => resolve())
      .run();
  });
}

function generatePeaks(wavPath: string, buckets = PEAK_BUCKETS): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const ff = getFfmpegPath();
    if (!ff) return reject(new Error('ffmpeg binary unavailable'));

    // Decode mono float32 PCM at low rate, then chunk-average to `buckets` buckets.
    const args = ['-hide_banner', '-loglevel', 'error', '-i', wavPath, '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'];
    const proc = spawn(ff, args);
    const chunks: Buffer[] = [];
    proc.stdout.on('data', (c: Buffer) => chunks.push(c));
    proc.stderr.on('data', () => {
      /* swallow; errors come via close code */
    });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg peaks exited ${code}`));
      const pcm = Buffer.concat(chunks);
      const samples = pcm.length / 4;
      if (samples === 0) return resolve(new Array(buckets).fill(0));
      const bucketSize = Math.max(1, Math.floor(samples / buckets));
      const peaks = new Array<number>(buckets).fill(0);
      for (let i = 0; i < buckets; i++) {
        const start = i * bucketSize;
        const end = Math.min(start + bucketSize, samples);
        let max = 0;
        for (let j = start; j < end; j++) {
          const v = Math.abs(pcm.readFloatLE(j * 4));
          if (v > max) max = v;
        }
        peaks[i] = max;
      }
      resolve(peaks);
    });
  });
}

export async function extractTracks(clipPath: string): Promise<ExtractedTrack[]> {
  const meta = await probe(clipPath);
  const cache = clipCacheDir(clipPath);
  const out: ExtractedTrack[] = [];
  for (const stream of meta.audioStreams) {
    const wavPath = path.join(cache, `track-${stream.index}.wav`);
    const peaksPath = path.join(cache, `track-${stream.index}.peaks.json`);

    if (!fs.existsSync(wavPath)) {
      await extractWav(clipPath, stream.index, wavPath);
    }

    let peaks: number[];
    if (fs.existsSync(peaksPath)) {
      try {
        peaks = JSON.parse(fs.readFileSync(peaksPath, 'utf-8')) as number[];
      } catch {
        peaks = await generatePeaks(wavPath);
        fs.writeFileSync(peaksPath, JSON.stringify(peaks), 'utf-8');
      }
    } else {
      peaks = await generatePeaks(wavPath);
      fs.writeFileSync(peaksPath, JSON.stringify(peaks), 'utf-8');
    }

    out.push({
      index: stream.index,
      wavPath,
      peaksPath,
      peaks,
      channels: stream.channels,
      codec: stream.codec,
      language: stream.language,
      title: stream.title
    });
  }
  return out;
}

export function buildTrackName(stream: ProbedStream, index: number): string {
  if (stream.title) return stream.title;
  if (stream.language) return `Track ${index + 1} (${stream.language.toUpperCase()})`;
  return `Track ${index + 1}`;
}
