import { app, safeStorage } from 'electron';
import * as crypto from 'node:crypto';
import * as fs from 'node:fs';
import * as https from 'node:https';
import * as os from 'node:os';
import * as path from 'node:path';
import { xxhash128 } from 'hash-wasm';
import type { ExportOptions, FireshareProgress, FireshareSettings, FireshareUploadResult } from '../shared/types';
import { exportRange } from './exportService';

export const DEFAULT_FIRESHARE_URL = 'https://clips.umair.cloud';
// The address earlier builds shipped with. Saved copies of it move to the default on read.
const OLD_FIRESHARE_URL = 'https://fireshare.lab.umair.cloud';

// Settings live in userData. The upload token is stored encrypted by the OS (safeStorage)
// and is never returned to the renderer or written to a log.
interface Stored {
  url: string;
  token?: string; // base64 of safeStorage-encrypted bytes
}

export type ProgressReporter = (p: FireshareProgress) => void;

const settingsFile = () => path.join(app.getPath('userData'), 'fireshare.json');

function readStored(): Stored {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf-8')) as Stored;
  } catch {
    return { url: '' };
  }
}

function effectiveUrl(s: Stored): string {
  return s.url || DEFAULT_FIRESHARE_URL;
}

export function getSettings(): FireshareSettings {
  const s = readStored();
  if (s.url === OLD_FIRESHARE_URL) {
    s.url = DEFAULT_FIRESHARE_URL;
    fs.writeFileSync(settingsFile(), JSON.stringify(s), { mode: 0o600 });
  }
  return { url: effectiveUrl(s), hasToken: !!s.token };
}

// token: null keeps the stored token; an empty string clears it.
export function saveSettings(url: string, token: string | null): FireshareSettings {
  const clean = url.trim().replace(/\/+$/, '');
  if (clean && !/^https:\/\/[^\s/]+/.test(clean)) {
    throw new Error('The Fireshare address must start with https://');
  }
  const s = readStored();
  s.url = clean === DEFAULT_FIRESHARE_URL ? '' : clean;
  if (token !== null) {
    const t = token.trim();
    if (t) {
      if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage is not available on this system');
      s.token = safeStorage.encryptString(t).toString('base64');
    } else {
      delete s.token;
    }
  }
  fs.writeFileSync(settingsFile(), JSON.stringify(s), { mode: 0o600 });
  return getSettings();
}

function readToken(): string {
  const s = readStored();
  if (!s.token) throw new Error('Add your Fireshare upload token in Settings first');
  return safeStorage.decryptString(Buffer.from(s.token, 'base64'));
}

// Fireshare's video id: xxh3-128 of the first 16 MB, as its own util.video_id computes it.
async function fireshareVideoId(file: string): Promise<string> {
  const fd = fs.openSync(file, 'r');
  try {
    const head = Buffer.alloc(16 * 1024 * 1024);
    const n = fs.readSync(fd, head, 0, head.length, 0);
    return await xxhash128(head.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
}

async function indexedLink(base: string, token: string, id: string): Promise<string | null> {
  const resp = await fetch(`${base}/api/upload/token/exists?video_id=${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: 'error',
    signal: AbortSignal.timeout(15_000)
  });
  if (resp.status === 401) throw new Error('Fireshare rejected your upload token. Check it in Settings.');
  if (!resp.ok) throw new Error(`Fireshare answered ${resp.status} when checking for the clip`);
  const body = (await resp.json()) as { exists?: boolean; url?: string };
  if (body.exists !== true) return null;
  const link = body.url === `/w/${id}` ? body.url : `/watch/${id}`;
  return new URL(link, base).href;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Streams a multipart upload, so the bytes sent are known as they go. Resolves with the status.
function postFile(
  base: string,
  token: string,
  file: string,
  title: string,
  onBytes: (sent: number, total: number) => void
): Promise<number> {
  const boundary = `----clipsoverlay${crypto.randomBytes(12).toString('hex')}`;
  const safeTitle = title.replace(/["\r\n]/g, '');
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="title"\r\n\r\n${safeTitle}\r\n` +
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${safeTitle}.mp4"\r\n` +
      'Content-Type: video/mp4\r\n\r\n'
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`);
  const size = fs.statSync(file).size;
  const total = head.length + size + tail.length;

  return new Promise((resolve, reject) => {
    const req = https.request(
      `${base}/api/upload/token`,
      {
        method: 'POST',
        signal: AbortSignal.timeout(60 * 60 * 1000),
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': `multipart/form-data; boundary=${boundary}`,
          'Content-Length': total
        }
      },
      (res) => {
        res.resume();
        res.on('error', reject);
        res.on('end', () => resolve(res.statusCode ?? 0));
      }
    );
    req.setTimeout(30_000, () => req.destroy(new Error('The upload connection timed out')));
    req.on('error', reject);

    const stream = fs.createReadStream(file);
    req.once('close', () => stream.destroy());
    let sent = head.length;
    req.write(head);
    onBytes(sent, total);
    stream.on('data', (chunk) => {
      sent += chunk.length;
      onBytes(sent, total);
      if (!req.write(chunk)) {
        stream.pause();
        req.once('drain', () => stream.resume());
      }
    });
    stream.on('error', (err) => req.destroy(err));
    stream.on('end', () => {
      sent += tail.length;
      req.end(tail);
      onBytes(sent, total);
    });
  });
}

// Exports the clip with the mixer's mutes and trims, uploads it with the user's token, and
// returns the link once Fireshare has scanned it in. Progress goes to `report`.
export async function uploadClip(opts: ExportOptions, report: ProgressReporter): Promise<FireshareUploadResult> {
  const s = readStored();
  const url = effectiveUrl(s);
  let token: string;
  try {
    token = readToken();
  } catch (err) {
    return fail(report, (err as Error).message);
  }

  const tmp = path.join(os.tmpdir(), `clips-overlay-${crypto.randomUUID()}.mp4`);
  let lastReport = 0;
  const throttled = (p: FireshareProgress, force = false) => {
    const now = Date.now();
    if (!force && now - lastReport < 150) return;
    lastReport = now;
    report(p);
  };
  try {
    report({ stage: 'exporting', percent: 0 });
    await exportRange({ ...opts, outputPath: tmp }, (p) => throttled({ stage: 'exporting', percent: Math.round(p.progress) }, p.progress >= 100));
    const id = await fireshareVideoId(tmp);
    const existing = await indexedLink(url, token, id);
    if (existing) return done(report, existing);

    const title = path.parse(opts.clipPath).name;
    const size = fs.statSync(tmp).size;
    report({ stage: 'uploading', percent: 0, sentBytes: 0, totalBytes: size });
    const status = await postFile(url, token, tmp, title, (sent, total) => {
      const bodyTotal = total;
      throttled({
        stage: 'uploading',
        percent: Math.min(100, Math.round((sent / bodyTotal) * 100)),
        sentBytes: sent,
        totalBytes: bodyTotal
      }, sent === total);
    });
    if (status !== 201 && status !== 409) return fail(report, `Upload failed (Fireshare answered ${status})`);

    // The scan runs in the background; wait for the video to appear before showing the link.
    report({ stage: 'processing', percent: 100 });
    const deadline = Date.now() + 120_000;
    for (let delay = 250; Date.now() < deadline; delay = Math.min(delay * 2, 2000)) {
      const link = await indexedLink(url, token, id);
      if (link) return done(report, link);
      await sleep(delay);
    }
    return fail(report, 'Uploaded, but Fireshare has not indexed the clip yet. Try the link again in a minute.');
  } catch (err) {
    return fail(report, (err as Error).message);
  } finally {
    await fs.promises.rm(tmp, { force: true }).catch(() => {});
  }
}

function done(report: ProgressReporter, url: string): FireshareUploadResult {
  report({ stage: 'done', percent: 100 });
  return { ok: true, url };
}

function fail(report: ProgressReporter, error: string): FireshareUploadResult {
  report({ stage: 'error', percent: 0, message: error });
  return { ok: false, error };
}
