import { app, BrowserWindow, globalShortcut, Menu, Tray, protocol } from 'electron';
import * as path from 'node:path';
import * as fs from 'node:fs';
import { Readable } from 'node:stream';
import { ConfigManager } from './config';
import { VideoScanner } from './videoScanner';
import { ClipDb } from './clipDb';
import { Updater } from './updater';
import { createOverlayWindow, hideOverlay, toggleWindow } from './windowManager';
import { registerIpc } from './ipcHandlers';
import { IPC } from '../shared/ipcChannels';
import type { AppConfig } from '../shared/types';

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let configManager: ConfigManager;
let scanner: VideoScanner;
let db: ClipDb;
let updater: Updater;
let isQuitting = false;
let registeredHotkey: string | null = null;

// Register the custom clip:// scheme as privileged BEFORE app is ready so that
// HTMLVideoElement / HTMLAudioElement can load file paths from the dev server's
// http://localhost origin. Without this, Chromium blocks file:// for security.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'clip',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: false,
      corsEnabled: false
    }
  }
]);

const CONTENT_TYPES: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.avi': 'video/x-msvideo',
  '.flv': 'video/x-flv',
  '.wmv': 'video/x-ms-wmv',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml'
};

function contentTypeFor(filePath: string): string {
  return CONTENT_TYPES[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
}

// Stream a local file with full HTTP-Range support. Required so HTMLVideoElement
// can scrub: Chromium issues `Range: bytes=N-` requests and bails to frame 0
// if the response isn't a 206 Partial Content.
async function serveFileWithRanges(filePath: string, request: Request): Promise<Response> {
  let stat: fs.Stats;
  try {
    stat = fs.statSync(filePath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      return new Response(null, { status: 404 });
    }
    throw err;
  }
  if (!stat.isFile()) {
    return new Response(null, { status: 404 });
  }

  const total = stat.size;
  const contentType = contentTypeFor(filePath);
  const rangeHeader = request.headers.get('range');

  const baseHeaders = new Headers({
    'content-type': contentType,
    'accept-ranges': 'bytes',
    'cache-control': 'no-store'
  });

  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (m) {
      const startStr = m[1];
      const endStr = m[2];
      let start = startStr === '' ? 0 : parseInt(startStr, 10);
      let end = endStr === '' ? total - 1 : parseInt(endStr, 10);
      // suffix range: bytes=-N → last N bytes
      if (startStr === '' && endStr !== '') {
        const suffixLen = parseInt(endStr, 10);
        start = Math.max(0, total - suffixLen);
        end = total - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
        const headers = new Headers({ 'content-range': `bytes */${total}` });
        return new Response(null, { status: 416, headers });
      }
      end = Math.min(end, total - 1);
      const length = end - start + 1;
      const headers = new Headers(baseHeaders);
      headers.set('content-length', String(length));
      headers.set('content-range', `bytes ${start}-${end}/${total}`);
      const stream = fs.createReadStream(filePath, { start, end });
      const body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
      return new Response(body, { status: 206, headers });
    }
    // Malformed range — fall through to full-body response.
  }

  const headers = new Headers(baseHeaders);
  headers.set('content-length', String(total));
  // For HEAD-style requests just send headers.
  if (request.method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }
  const stream = fs.createReadStream(filePath);
  const body = Readable.toWeb(stream) as unknown as ReadableStream<Uint8Array>;
  return new Response(body, { status: 200, headers });
}

function registerClipProtocol(): void {
  protocol.handle('clip', async (request) => {
    try {
      const u = new URL(request.url);
      let p = decodeURIComponent(u.pathname);
      // Windows: pathname arrives as '/C:/Users/...' — strip the leading slash.
      if (process.platform === 'win32' && /^\/[A-Za-z]:/.test(p)) {
        p = p.slice(1);
      }
      return await serveFileWithRanges(p, request);
    } catch (err) {
      console.error('[protocol clip] handler failed:', err);
      return new Response(null, { status: 500 });
    }
  });
}

function getWindow(): BrowserWindow | null {
  return win;
}

function applyHotkey(hotkey: string): boolean {
  if (registeredHotkey) globalShortcut.unregister(registeredHotkey);
  try {
    const ok = globalShortcut.register(hotkey, () => toggleWindow(win));
    if (ok) {
      registeredHotkey = hotkey;
      console.log('[hotkey] registered:', hotkey);
    } else {
      console.warn('[hotkey] failed to register:', hotkey);
    }
    return ok;
  } catch (err) {
    console.error('[hotkey] error:', err);
    return false;
  }
}

function applyAlwaysOnTop(value: boolean): void {
  win?.setAlwaysOnTop(value, 'screen-saver');
}

function onConfigChanged(cfg: AppConfig): void {
  scanner.setFolder(cfg.videosFolder);
  if (cfg.hotkey !== registeredHotkey) applyHotkey(cfg.hotkey);
  applyAlwaysOnTop(cfg.alwaysOnTop);
  win?.webContents.send(IPC.eventConfigChanged, cfg);
}

function buildTrayIconPath(): string | null {
  // macOS: filename ending in `Template.png` makes Electron auto-invert the
  // alpha-only image based on menubar theme. Win/Linux uses a plain white icon.
  const filename = process.platform === 'darwin' ? 'tray-iconTemplate.png' : 'tray-icon.png';
  const candidates = [
    path.join(process.resourcesPath ?? '', filename),
    path.join(app.getAppPath(), 'build', filename)
  ];
  for (const p of candidates) if (p && fs.existsSync(p)) return p;
  return null;
}

function buildTray(): void {
  const iconPath = buildTrayIconPath();
  if (!iconPath) {
    // No tray icon available — skip to avoid runtime error on macOS.
    console.warn('[tray] no icon found, skipping tray');
    return;
  }
  try {
    tray = new Tray(iconPath);
    tray.setToolTip('ClipsOverlay');
    const menu = Menu.buildFromTemplate([
      { label: 'Show / Hide', click: () => toggleWindow(win) },
      { label: 'Settings…', click: () => win?.webContents.send(IPC.eventOpenSettings) },
      { type: 'separator' },
      {
        label: 'Quit',
        click: () => {
          isQuitting = true;
          app.quit();
        }
      }
    ]);
    tray.setContextMenu(menu);
    tray.on('click', () => toggleWindow(win));
  } catch (err) {
    console.error('[tray] failed:', err);
  }
}

app.on('ready', () => {
  registerClipProtocol();

  configManager = new ConfigManager();
  const cfg = configManager.get();

  scanner = new VideoScanner(cfg.videosFolder);
  db = new ClipDb();

  win = createOverlayWindow({ alwaysOnTop: cfg.alwaysOnTop });
  win.on('closed', () => {
    win = null;
  });
  win.on('close', (e) => {
    if (!isQuitting) {
      e.preventDefault();
      hideOverlay(win);
    }
  });

  updater = new Updater(getWindow);
  registerIpc({
    config: configManager,
    scanner,
    db,
    updater,
    windowGetter: getWindow,
    onConfigChanged,
    setQuitting: () => {
      isQuitting = true;
    }
  });

  applyHotkey(cfg.hotkey);
  buildTray();

  if (cfg.autoUpdate && app.isPackaged) {
    void updater.check(true);
  }
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  tray?.destroy();
  tray = null;
  db?.close();
});

app.on('window-all-closed', () => {
  // Keep app alive in the background — overlay just hides instead of closing.
  // (We rely on tray + global hotkey to bring the window back.)
});
