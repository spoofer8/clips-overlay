// Single source of truth for IPC channel names. Imported by both preload and main.

export const IPC = {
  // Window controls
  windowHide: 'window:hide',
  windowMinimize: 'window:minimize',
  windowToggleFullscreen: 'window:toggleFullscreen',
  windowQuit: 'window:quit',

  // Config
  configGet: 'config:get',
  configSave: 'config:save',
  configReload: 'config:reload',

  // Library
  libraryScan: 'library:scan',
  libraryRevealInFinder: 'library:reveal',
  tagsOpenSidecar: 'tags:openSidecar',

  // Dialog
  dialogPickDirectory: 'dialog:pickDirectory',

  // Clip metadata (sqlite)
  clipMetaGet: 'clipMeta:get',
  clipMetaSave: 'clipMeta:save',

  // ffmpeg
  ffmpegProbe: 'ffmpeg:probe',
  ffmpegThumbnails: 'ffmpeg:thumbnails',
  ffmpegExtractTracks: 'ffmpeg:extractTracks',
  ffmpegExport: 'ffmpeg:export',
  ffmpegExportCancel: 'ffmpeg:exportCancel',

  // Fireshare upload
  fireshareSettingsGet: 'fireshare:settingsGet',
  fireshareSettingsSave: 'fireshare:settingsSave',
  fireshareUpload: 'fireshare:upload',
  openExternal: 'shell:openExternal',

  // Updater
  appVersion: 'app:version',
  updateCheck: 'update:check',
  updateDownload: 'update:download',
  updateInstall: 'update:install',

  // Events (main → renderer)
  eventExportProgress: 'event:exportProgress',
  eventUpdateProgress: 'event:updateProgress',
  eventFireshareProgress: 'event:fireshareProgress',
  eventAudioProgress: 'event:audioProgress',
  eventUpdateAvailable: 'event:updateAvailable',
  eventConfigChanged: 'event:configChanged',
  eventOpenSettings: 'event:openSettings'
} as const;

export type IpcChannel = (typeof IPC)[keyof typeof IPC];
