import * as fs from 'node:fs';
import * as path from 'node:path';
import * as crypto from 'node:crypto';
import type { VideoFile } from '../shared/types';

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mkv', '.avi', '.mov', '.webm', '.flv', '.wmv', '.m4v']);

export class VideoScanner {
  private folder: string;

  constructor(folder: string) {
    this.folder = folder;
  }

  public setFolder(folder: string): void {
    this.folder = folder;
  }

  public getFolder(): string {
    return this.folder;
  }

  public scan(): VideoFile[] {
    try {
      if (!this.folder) return [];
      if (!fs.existsSync(this.folder)) {
        fs.mkdirSync(this.folder, { recursive: true });
        return [];
      }
      const entries = fs.readdirSync(this.folder, { withFileTypes: true });
      const videos: VideoFile[] = [];
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const ext = path.extname(entry.name).toLowerCase();
        if (!VIDEO_EXTENSIONS.has(ext)) continue;
        const full = path.join(this.folder, entry.name);
        const stats = fs.statSync(full);
        videos.push({
          id: crypto.createHash('sha1').update(full).digest('hex').slice(0, 16),
          name: entry.name,
          path: full,
          size: stats.size,
          modified: stats.mtime.toISOString(),
          tags: this.readSidecarTags(full)
        });
      }
      videos.sort((a, b) => (a.modified < b.modified ? 1 : -1));
      return videos;
    } catch (err) {
      console.error('[scanner] scan failed:', err);
      return [];
    }
  }

  // Read tags from a sidecar `<basename>.txt` next to the video. One tag per
  // line; lines starting with `#` are treated as comments. Comma-separated
  // values on a single line are also accepted.
  private readSidecarTags(videoPath: string): string[] {
    try {
      const dir = path.dirname(videoPath);
      const base = path.basename(videoPath, path.extname(videoPath));
      const txt = path.join(dir, `${base}.txt`);
      if (!fs.existsSync(txt)) return [];
      const raw = fs.readFileSync(txt, 'utf8');
      const seen = new Set<string>();
      const out: string[] = [];
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        for (const piece of trimmed.split(',')) {
          const tag = piece.trim().toLowerCase();
          if (!tag || seen.has(tag)) continue;
          seen.add(tag);
          out.push(tag);
        }
      }
      return out;
    } catch {
      return [];
    }
  }
}
