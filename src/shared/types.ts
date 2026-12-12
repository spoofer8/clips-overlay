// Shared types used by both main and renderer processes.

export type Density = 'comfy' | 'compact';

export interface AppConfig {
  hotkey: string;
  videosFolder: string;
  glassIntensity: number; // 0.3 – 1.6
  density: Density;
  autoUpdate: boolean;
  alwaysOnTop: boolean;
}

export interface VideoFile {
  id: string; // stable hash of path
  name: string;
  path: string;
  size: number;
  modified: string; // ISO date
  duration?: number; // seconds, populated after probe
  width?: number;
  height?: number;
  fps?: number;
  game?: string;
  tags: string[];
  fireshareUrl?: string; // set once the clip has been uploaded to Fireshare
}

export interface ProbedStream {
  index: number;
  codec: string;
  channels: number;
  sampleRate?: number;
  language?: string;
  title?: string;
}

export interface ProbedClip {
  duration: number;
  width: number;
  height: number;
  fps: number;
  videoCodec: string;
  audioStreams: ProbedStream[];
}

export interface ExtractedTrack {
  index: number;
  wavPath: string;
  peaksPath: string;
  peaks: number[];
  channels: number;
  codec: string;
  language?: string;
  title?: string;
}

export interface ThumbnailStrip {
  count: number;
  paths: string[]; // file:// paths
}

export type AudioCodec = 'mp3' | 'wav' | 'flac' | 'aac';

export interface ExportOptions {
  clipPath: string;
  outputPath: string; // single-file output path; for multi-track audio it is treated as a template (label suffix is inserted before the extension)
  inSeconds: number;
  outSeconds: number;
  // trimIn/trimOut: the part of the clip this track is heard in, in clip seconds (absent = whole clip)
  trackGains: { index: number; gain: number; muted: boolean; trimIn?: number; trimOut?: number }[];
  videoCodec: 'copy' | 'h264' | 'h265';
  crf: number;
  audioOnly?: {
    tracks: { index: number; label: string }[];
    codec: AudioCodec;
  };
}

export interface ExportProgress {
  stage: string;
  progress: number; // 0..100
}

export interface UpdateInfo {
  available: boolean;
  currentVersion: string;
  remoteVersion?: string;
  releaseNotes?: string;
  error?: string;
}

export interface UpdateProgress {
  stage: string;
  progress: number; // 0..100
  speedBps?: number;
}

export interface ClipMetaPersistent {
  clipId: string;
  fireshareUrl?: string;
  tags: string[];
  game?: string;
  favorite: boolean;
  lastPosition: number;
  inPoint?: number;
  outPoint?: number;
  trackLevels: { index: number; level: number; muted: boolean; name?: string; trimIn?: number; trimOut?: number }[];
}

export interface FireshareSettings {
  url: string;
  hasToken: boolean;
}

// Progress of extracting a clip's audio tracks, for the clip at clipPath.
export interface AudioProgress {
  clipPath: string;
  percent: number;
}

// Progress of an upload to Fireshare, from the export through to the link being ready.
export interface FireshareProgress {
  stage: 'exporting' | 'uploading' | 'processing' | 'done' | 'error';
  percent: number;
  sentBytes?: number;
  totalBytes?: number;
  message?: string;
}

export type FireshareUploadResult = { ok: true; url: string } | { ok: false; error: string };
