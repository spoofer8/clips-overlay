import { autoUpdater, type UpdateInfo as ElectronUpdateInfo } from 'electron-updater';
import { app, BrowserWindow, dialog } from 'electron';
import { IPC } from '../shared/ipcChannels';
import type { UpdateInfo, UpdateProgress } from '../shared/types';

export class Updater {
  private checking = false;
  private downloaded = false;

  constructor(private readonly windowGetter: () => BrowserWindow | null) {
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = true;

    autoUpdater.on('update-available', (info: ElectronUpdateInfo) => {
      const w = this.windowGetter();
      const payload: UpdateInfo = {
        available: true,
        currentVersion: app.getVersion(),
        remoteVersion: info.version,
        releaseNotes: typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined
      };
      w?.webContents.send(IPC.eventUpdateAvailable, payload);
    });

    autoUpdater.on('download-progress', (p: { percent: number; bytesPerSecond: number }) => {
      const w = this.windowGetter();
      const payload: UpdateProgress = {
        stage: 'Downloading',
        progress: Math.round(p.percent),
        speedBps: p.bytesPerSecond
      };
      w?.webContents.send(IPC.eventUpdateProgress, payload);
    });

    autoUpdater.on('update-downloaded', () => {
      this.downloaded = true;
      const w = this.windowGetter();
      const payload: UpdateProgress = { stage: 'Ready to install', progress: 100 };
      w?.webContents.send(IPC.eventUpdateProgress, payload);
    });

    autoUpdater.on('error', (err: Error) => {
      console.error('[updater] error:', err);
    });
  }

  public async check(silent = false): Promise<UpdateInfo> {
    if (this.checking) {
      return { available: false, currentVersion: app.getVersion() };
    }
    this.checking = true;
    try {
      if (!app.isPackaged) {
        return { available: false, currentVersion: app.getVersion(), error: 'Updates are checked in the installed app only' };
      }
      const result = await autoUpdater.checkForUpdates();
      if (!result || !result.updateInfo) {
        return { available: false, currentVersion: app.getVersion() };
      }
      const remote = result.updateInfo.version;
      const available = remote && remote !== app.getVersion();
      return {
        available: !!available,
        currentVersion: app.getVersion(),
        remoteVersion: remote,
        releaseNotes: typeof result.updateInfo.releaseNotes === 'string' ? result.updateInfo.releaseNotes : undefined
      };
    } catch (err) {
      const message = (err as Error).message;
      if (!silent) {
        const w = this.windowGetter();
        if (w) {
          await dialog.showMessageBox(w, {
            type: 'error',
            title: 'Update check failed',
            message: 'Could not check for updates.',
            detail: (err as Error).message
          });
        }
      }
      return { available: false, currentVersion: app.getVersion(), error: message };
    } finally {
      this.checking = false;
    }
  }

  public async download(): Promise<void> {
    if (!app.isPackaged) return;
    await autoUpdater.downloadUpdate();
  }

  public installAndRestart(): void {
    if (!this.downloaded) return;
    autoUpdater.quitAndInstall(true, true);
  }
}
