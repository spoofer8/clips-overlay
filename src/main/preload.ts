import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';
import { IPC } from '../shared/ipcChannels';
import type {
  AppConfig,
  ClipMetaPersistent,
  ExportOptions,
  ExportProgress,
  AudioProgress,
  ExtractedTrack,
  FireshareProgress,
  FireshareSettings,
  FireshareUploadResult,
  ProbedClip,
  ThumbnailStrip,
  UpdateInfo,
  UpdateProgress,
  VideoFile
} from '../shared/types';

const api = {
  windowHide: () => ipcRenderer.send(IPC.windowHide),
  windowMinimize: () => ipcRenderer.send(IPC.windowMinimize),
  windowToggleFullscreen: () => ipcRenderer.send(IPC.windowToggleFullscreen),
  windowQuit: () => ipcRenderer.send(IPC.windowQuit),

  configGet: (): Promise<AppConfig> => ipcRenderer.invoke(IPC.configGet),
  configSave: (cfg: Partial<AppConfig>): Promise<AppConfig> => ipcRenderer.invoke(IPC.configSave, cfg),
  configReload: (): Promise<AppConfig> => ipcRenderer.invoke(IPC.configReload),

  libraryScan: (): Promise<VideoFile[]> => ipcRenderer.invoke(IPC.libraryScan),
  libraryRevealInFinder: (filePath: string): Promise<void> =>
    ipcRenderer.invoke(IPC.libraryRevealInFinder, filePath),
  tagsOpenSidecar: (clipPath: string): Promise<{ created: boolean; path: string }> =>
    ipcRenderer.invoke(IPC.tagsOpenSidecar, clipPath),

  dialogPickDirectory: (defaultPath?: string): Promise<string | null> =>
    ipcRenderer.invoke(IPC.dialogPickDirectory, defaultPath),

  clipMetaGet: (clipId: string): Promise<ClipMetaPersistent | null> =>
    ipcRenderer.invoke(IPC.clipMetaGet, clipId),
  clipMetaSave: (meta: ClipMetaPersistent): Promise<void> =>
    ipcRenderer.invoke(IPC.clipMetaSave, meta),

  ffmpegProbe: (clipPath: string): Promise<ProbedClip> => ipcRenderer.invoke(IPC.ffmpegProbe, clipPath),
  ffmpegThumbnails: (clipPath: string, count?: number): Promise<ThumbnailStrip> =>
    ipcRenderer.invoke(IPC.ffmpegThumbnails, clipPath, count),
  ffmpegExtractTracks: (clipPath: string): Promise<ExtractedTrack[]> =>
    ipcRenderer.invoke(IPC.ffmpegExtractTracks, clipPath),
  ffmpegExport: (opts: ExportOptions): Promise<{ success: boolean; outputPaths?: string[]; error?: string }> =>
    ipcRenderer.invoke(IPC.ffmpegExport, opts),
  ffmpegExportCancel: (): Promise<void> => ipcRenderer.invoke(IPC.ffmpegExportCancel),

  fireshareSettingsGet: (): Promise<FireshareSettings> => ipcRenderer.invoke(IPC.fireshareSettingsGet),
  fireshareSettingsSave: (url: string, token: string | null): Promise<FireshareSettings> =>
    ipcRenderer.invoke(IPC.fireshareSettingsSave, url, token),
  fireshareUpload: (clipId: string, opts: ExportOptions): Promise<FireshareUploadResult> =>
    ipcRenderer.invoke(IPC.fireshareUpload, clipId, opts),
  openExternal: (url: string): Promise<void> => ipcRenderer.invoke(IPC.openExternal, url),

  appVersion: (): Promise<string> => ipcRenderer.invoke(IPC.appVersion),
  updateCheck: (): Promise<UpdateInfo> => ipcRenderer.invoke(IPC.updateCheck),
  updateDownload: (): Promise<void> => ipcRenderer.invoke(IPC.updateDownload),
  updateInstall: (): Promise<void> => ipcRenderer.invoke(IPC.updateInstall),

  onExportProgress: (cb: (p: ExportProgress) => void) => {
    const handler = (_e: IpcRendererEvent, payload: ExportProgress) => cb(payload);
    ipcRenderer.on(IPC.eventExportProgress, handler);
    return () => ipcRenderer.removeListener(IPC.eventExportProgress, handler);
  },
  onUpdateProgress: (cb: (p: UpdateProgress) => void) => {
    const handler = (_e: IpcRendererEvent, payload: UpdateProgress) => cb(payload);
    ipcRenderer.on(IPC.eventUpdateProgress, handler);
    return () => ipcRenderer.removeListener(IPC.eventUpdateProgress, handler);
  },
  onAudioProgress: (cb: (p: AudioProgress) => void) => {
    const handler = (_e: IpcRendererEvent, payload: AudioProgress) => cb(payload);
    ipcRenderer.on(IPC.eventAudioProgress, handler);
    return () => ipcRenderer.removeListener(IPC.eventAudioProgress, handler);
  },
  onFireshareProgress: (cb: (p: FireshareProgress) => void) => {
    const handler = (_e: IpcRendererEvent, payload: FireshareProgress) => cb(payload);
    ipcRenderer.on(IPC.eventFireshareProgress, handler);
    return () => ipcRenderer.removeListener(IPC.eventFireshareProgress, handler);
  },
  onUpdateAvailable: (cb: (info: UpdateInfo) => void) => {
    const handler = (_e: IpcRendererEvent, payload: UpdateInfo) => cb(payload);
    ipcRenderer.on(IPC.eventUpdateAvailable, handler);
    return () => ipcRenderer.removeListener(IPC.eventUpdateAvailable, handler);
  },
  onConfigChanged: (cb: (cfg: AppConfig) => void) => {
    const handler = (_e: IpcRendererEvent, payload: AppConfig) => cb(payload);
    ipcRenderer.on(IPC.eventConfigChanged, handler);
    return () => ipcRenderer.removeListener(IPC.eventConfigChanged, handler);
  },
  onOpenSettings: (cb: () => void) => {
    const handler = () => cb();
    ipcRenderer.on(IPC.eventOpenSettings, handler);
    return () => ipcRenderer.removeListener(IPC.eventOpenSettings, handler);
  }
};

export type ElectronAPI = typeof api;

contextBridge.exposeInMainWorld('electronAPI', api);
