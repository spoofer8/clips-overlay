import { app, BrowserWindow, dialog, ipcMain, shell } from 'electron';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { IPC } from '../shared/ipcChannels';
import type { ConfigManager } from './config';
import type { VideoScanner } from './videoScanner';
import type { ClipDb } from './clipDb';
import type { Updater } from './updater';
import { probe, generateThumbnails } from './ffmpegService';
import { extractTracks } from './audioService';
import { exportRange, cancelExport } from './exportService';
import { getSettings, saveSettings, uploadClip } from './fireshareService';
import { hideOverlay } from './windowManager';
import type { AppConfig, ClipMetaPersistent, ExportOptions, ExportProgress } from '../shared/types';

interface Deps {
  config: ConfigManager;
  scanner: VideoScanner;
  db: ClipDb;
  updater: Updater;
  windowGetter: () => BrowserWindow | null;
  onConfigChanged: (cfg: AppConfig) => void;
  setQuitting: () => void;
}

export function registerIpc(deps: Deps): void {
  const { config, scanner, db, updater, windowGetter, onConfigChanged, setQuitting } = deps;

  // Window controls
  ipcMain.on(IPC.windowHide, () => hideOverlay(windowGetter()));
  ipcMain.on(IPC.windowMinimize, () => windowGetter()?.minimize());
  ipcMain.on(IPC.windowToggleFullscreen, () => {
    const w = windowGetter();
    if (!w) return;
    w.setFullScreen(!w.isFullScreen());
  });
  ipcMain.on(IPC.windowQuit, () => {
    setQuitting();
    app.quit();
  });

  // Config
  ipcMain.handle(IPC.configGet, () => config.get());
  ipcMain.handle(IPC.configSave, (_e, partial: Partial<AppConfig>) => {
    const next = config.save(partial);
    onConfigChanged(next);
    return next;
  });
  ipcMain.handle(IPC.configReload, () => {
    const next = config.reload();
    onConfigChanged(next);
    return next;
  });

  // Library
  // Each clip carries its Fireshare link, so the library can show what is already uploaded.
  const scanWithLinks = () => scanner.scan().map((clip) => ({ ...clip, fireshareUrl: db.get(clip.id)?.fireshareUrl }));
  ipcMain.handle(IPC.libraryScan, () => scanWithLinks());
  ipcMain.handle(IPC.libraryRevealInFinder, async (_e, filePath: string) => {
    if (typeof filePath === 'string') shell.showItemInFolder(filePath);
  });
  ipcMain.handle(IPC.tagsOpenSidecar, async (_e, clipPath: string) => {
    const dir = path.dirname(clipPath);
    const base = path.basename(clipPath, path.extname(clipPath));
    const txtPath = path.join(dir, `${base}.txt`);
    let created = false;
    if (!fs.existsSync(txtPath)) {
      try {
        fs.writeFileSync(txtPath, '# One tag per line. Save and click Rescan to refresh.\n', 'utf8');
        created = true;
      } catch (err) {
        console.error('[tags] write sidecar failed:', err);
      }
    }
    const errMsg = await shell.openPath(txtPath);
    if (errMsg) console.warn('[tags] openPath:', errMsg);
    return { created, path: txtPath };
  });

  // Dialogs
  ipcMain.handle(IPC.dialogPickDirectory, async (_e, defaultPath?: string) => {
    const w = windowGetter();
    const opts = { properties: ['openDirectory', 'createDirectory'] as Array<'openDirectory' | 'createDirectory'>, defaultPath };
    const result = w ? await dialog.showOpenDialog(w, opts) : await dialog.showOpenDialog(opts);
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  // Metadata
  ipcMain.handle(IPC.clipMetaGet, (_e, clipId: string) => db.get(clipId));
  ipcMain.handle(IPC.clipMetaSave, (_e, meta: ClipMetaPersistent) => db.save(meta));

  // ffmpeg
  ipcMain.handle(IPC.ffmpegProbe, (_e, clipPath: string) => probe(clipPath));
  ipcMain.handle(IPC.ffmpegThumbnails, (_e, clipPath: string, count?: number) =>
    generateThumbnails(clipPath, typeof count === 'number' && count > 0 ? count : 24)
  );
  ipcMain.handle(IPC.ffmpegExtractTracks, (e, clipPath: string) =>
    extractTracks(clipPath, (percent) => {
      if (!e.sender.isDestroyed()) e.sender.send(IPC.eventAudioProgress, { clipPath, percent });
    })
  );
  ipcMain.handle(IPC.ffmpegExport, async (_e, opts: ExportOptions) => {
    try {
      const outputs = await exportRange(opts, (p: ExportProgress) => {
        windowGetter()?.webContents.send(IPC.eventExportProgress, p);
      });
      return { success: true, outputPaths: outputs };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  });
  ipcMain.handle(IPC.ffmpegExportCancel, () => cancelExport());

  // Fireshare upload. The token never leaves the main process.
  ipcMain.handle(IPC.fireshareSettingsGet, () => getSettings());
  ipcMain.handle(IPC.fireshareSettingsSave, (_e, url: string, token: string | null) =>
    saveSettings(String(url), token === null ? null : String(token))
  );
  ipcMain.handle(IPC.fireshareUpload, async (e, clipId: string, opts: ExportOptions) => {
    if (!scanner.scan().some((clip) => clip.id === clipId && clip.path === opts?.clipPath)) {
      return { ok: false, error: 'Select a clip from the library before uploading.' };
    }
    const result = await uploadClip(opts, (p) => {
      if (!e.sender.isDestroyed()) e.sender.send(IPC.eventFireshareProgress, p);
    });
    if (result.ok) db.saveFireshareLink(clipId, result.url);
    return result;
  });
  ipcMain.handle(IPC.openExternal, (_e, url: string) => {
    if (typeof url === 'string' && /^https:\/\//.test(url)) void shell.openExternal(url);
  });

  // Updater
  ipcMain.handle(IPC.appVersion, () => app.getVersion());
  ipcMain.handle(IPC.updateCheck, () => updater.check(true));
  ipcMain.handle(IPC.updateDownload, () => updater.download());
  ipcMain.handle(IPC.updateInstall, () => updater.installAndRestart());
}
