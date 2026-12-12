import * as fs from 'node:fs';
import * as path from 'node:path';
import { app } from 'electron';
import type { ClipMetaPersistent } from '../shared/types';

// Lightweight JSON-on-disk metadata store. Keyed by clip id; rewritten atomically.
// Plenty fast for thousands of clips and avoids native sqlite build on every platform.

interface FileShape {
  version: 1;
  clips: Record<string, ClipMetaPersistent>;
}

const EMPTY: FileShape = { version: 1, clips: {} };

export class ClipDb {
  private readonly path: string;
  private cache: FileShape;
  private writeTimer: NodeJS.Timeout | null = null;

  constructor() {
    const dir = app.getPath('userData');
    fs.mkdirSync(dir, { recursive: true });
    this.path = path.join(dir, 'clip-meta.json');
    this.cache = this.read();
  }

  private read(): FileShape {
    try {
      if (!fs.existsSync(this.path)) return { ...EMPTY, clips: {} };
      const raw = fs.readFileSync(this.path, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<FileShape>;
      if (!parsed || typeof parsed !== 'object' || !parsed.clips) {
        return { ...EMPTY, clips: {} };
      }
      return { version: 1, clips: parsed.clips as Record<string, ClipMetaPersistent> };
    } catch (err) {
      console.error('[clipDb] read failed, starting fresh:', err);
      return { ...EMPTY, clips: {} };
    }
  }

  private flushImmediate(): void {
    try {
      const tmp = `${this.path}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.cache, null, 2), 'utf-8');
      fs.renameSync(tmp, this.path);
    } catch (err) {
      console.error('[clipDb] write failed:', err);
    }
  }

  private scheduleFlush(): void {
    if (this.writeTimer) clearTimeout(this.writeTimer);
    this.writeTimer = setTimeout(() => {
      this.flushImmediate();
      this.writeTimer = null;
    }, 200);
  }

  public get(clipId: string): ClipMetaPersistent | null {
    return this.cache.clips[clipId] ?? null;
  }

  public save(meta: ClipMetaPersistent): void {
    const { fireshareUrl } = this.get(meta.clipId) ?? {};
    this.cache.clips[meta.clipId] = { ...meta, fireshareUrl };
    this.scheduleFlush();
  }

  public saveFireshareLink(clipId: string, fireshareUrl: string): void {
    const meta = this.get(clipId) ?? { clipId, tags: [], favorite: false, lastPosition: 0, trackLevels: [] };
    this.cache.clips[clipId] = { ...meta, fireshareUrl };
    this.close();
  }

  public close(): void {
    if (this.writeTimer) {
      clearTimeout(this.writeTimer);
      this.writeTimer = null;
    }
    this.flushImmediate();
  }
}
