import { BrowserWindow, screen } from 'electron';
import * as path from 'node:path';

const MIN_WIDTH = 1100;
const MIN_HEIGHT = 600;

export interface WindowOptions {
  alwaysOnTop: boolean;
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
      webSecurity: true
    }
  });

  win.center();

  if (process.env.NODE_ENV === 'development') {
    void win.loadURL('http://localhost:5173');
    win.webContents.openDevTools({ mode: 'detach' });
  } else {
    // __dirname at runtime is dist/main/main; the renderer bundle is at dist/renderer.
    void win.loadFile(path.join(__dirname, '..', '..', 'renderer', 'index.html'));
  }

  // Make sure transparent regions don't capture clicks for areas where the
  // wallpaper is drawn — Electron handles this when transparent: true is set.
  return win;
}

export function toggleWindow(win: BrowserWindow | null): void {
  if (!win) return;
  if (win.isVisible()) {
    win.hide();
  } else {
    win.show();
    win.focus();
  }
}
