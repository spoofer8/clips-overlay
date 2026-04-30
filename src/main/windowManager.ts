import { BrowserWindow, screen } from 'electron';
import * as path from 'node:path';

const MIN_WIDTH = 1100;
const MIN_HEIGHT = 600;

export interface WindowOptions {
  alwaysOnTop: boolean;
}

// Track per-window readiness so the first hotkey press doesn't fire show()
// before the renderer has painted (which is what produced the original
// "appears → disappears → fades back in" jarring sequence).
const state = new WeakMap<BrowserWindow, { ready: boolean; pendingShow: boolean }>();

function getState(win: BrowserWindow): { ready: boolean; pendingShow: boolean } {
  let s = state.get(win);
  if (!s) {
    s = { ready: false, pendingShow: false };
    state.set(win, s);
  }
  return s;
}

export function createOverlayWindow(opts: WindowOptions): BrowserWindow {
  const display = screen.getPrimaryDisplay().workAreaSize;
  const width = Math.max(Math.floor(display.width * 0.8), MIN_WIDTH);
  const height = Math.max(Math.floor(display.height * 0.8), MIN_HEIGHT);

  const win = new BrowserWindow({
    width,
    height,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    alwaysOnTop: opts.alwaysOnTop,
    skipTaskbar: false,
    resizable: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false,
      preload: path.join(__dirname, 'preload.js'),
      webSecurity: true,
      backgroundThrottling: false
    }
  });

  win.center();

  if (process.env.NODE_ENV === 'development') {
    void win.loadURL('http://localhost:5173');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    void win.loadFile(path.join(__dirname, '..', '..', 'renderer', 'index.html'));
  }

  // Mark the window ready as soon as the renderer has painted its first frame.
  // We don't auto-show here — that's the hotkey's job — but we do flush any
  // show that arrived while the renderer was still loading.
  win.once('ready-to-show', () => {
    const s = getState(win);
    s.ready = true;
    if (s.pendingShow) {
      s.pendingShow = false;
      doShow(win);
    }
  });

  return win;
}

function doShow(win: BrowserWindow): void {
  win.show();
  win.focus();
}

export function showOverlay(win: BrowserWindow | null): void {
  if (!win) return;
  const s = getState(win);
  if (!s.ready) {
    s.pendingShow = true;
    return;
  }
  doShow(win);
}

export function hideOverlay(win: BrowserWindow | null): void {
  if (!win) return;
  const s = getState(win);
  s.pendingShow = false;
  win.hide();
}

export function toggleWindow(win: BrowserWindow | null): void {
  if (!win) return;
  if (win.isVisible()) hideOverlay(win);
  else showOverlay(win);
}
