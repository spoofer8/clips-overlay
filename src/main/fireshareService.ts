import { app, safeStorage } from 'electron';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { xxhash128 } from 'hash-wasm';
import type { ExportOptions, FireshareSettings, FireshareUploadResult } from '../shared/types';
import { exportRange } from './exportService';

// Settings live in userData. The upload token is stored encrypted by the OS (safeStorage)
// and is never returned to the renderer or written to a log.
interface Stored {
  url: string;
  token?: string; // base64 of safeStorage-encrypted bytes
}

const settingsFile = () => path.join(app.getPath('userData'), 'fireshare.json');

function readStored(): Stored {
  try {
    return JSON.parse(fs.readFileSync(settingsFile(), 'utf-8')) as Stored;
  } catch {
    return { url: '' };
  }
}

export function getSettings(): FireshareSettings {
  const s = readStored();
  return { url: s.url, hasToken: !!s.token };
}

// token: null keeps the stored token; an empty string clears it.
export function saveSettings(url: string, token: string | null): FireshareSettings {
  const clean = url.trim().replace(/\/+$/, '');
  if (clean && !/^https:\/\/[^\s/]+/.test(clean)) {
    throw new Error('The Fireshare address must start with https://');
  }
  const s = readStored();
  s.url = clean;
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

async function existsOnServer(base: string, token: string, id: string): Promise<boolean> {
  const resp = await fetch(`${base}/api/upload/token/exists?video_id=${id}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15_000)
  });
  if (!resp.ok) throw new Error(`Fireshare answered ${resp.status} when checking for the clip`);
  const body = (await resp.json()) as { exists?: boolean };
  return body.exists === true;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Exports the clip with the mixer's mutes and trims, uploads it with the user's token, and
// returns the link once Fireshare has scanned it in.
export async function uploadClip(opts: ExportOptions): Promise<FireshareUploadResult> {
  const { url } = readStored();
  if (!url) return { ok: false, error: 'Set your Fireshare address in Settings first' };
  let token: string;
  try {
    token = readToken();
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }

  const tmp = path.join(os.tmpdir(), `clips-overlay-${Date.now()}.mp4`);
  try {
    await exportRange({ ...opts, outputPath: tmp });
    const id = await fireshareVideoId(tmp);
    const link = `${url}/watch/${id}`;
    if (await existsOnServer(url, token, id)) return { ok: true, url: link };

    const title = path.parse(opts.clipPath).name;
    const form = new FormData();
    form.append('file', await fs.openAsBlob(tmp), `${title}.mp4`);
    form.append('title', title);
    const resp = await fetch(`${url}/api/upload/token`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(60 * 60 * 1000)
    });
    if (resp.status !== 201 && resp.status !== 409) {
      return { ok: false, error: `Upload failed (Fireshare answered ${resp.status})` };
    }
    // The scan runs in the background; wait for the video to appear before showing the link.
    for (let i = 0; i < 30; i++) {
      if (await existsOnServer(url, token, id)) return { ok: true, url: link };
      await sleep(2000);
    }
    return { ok: false, error: 'Uploaded, but Fireshare has not indexed the clip yet. Try the link again in a minute.' };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
