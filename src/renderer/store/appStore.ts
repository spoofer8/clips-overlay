import { create } from 'zustand';
import type {
  AppConfig,
  ClipMetaPersistent,
  ExtractedTrack,
  ProbedClip,
  ThumbnailStrip,
  VideoFile
} from '../../shared/types';
import { inferGameFromName } from '../lib/format';

// Muted, low-saturation palette — keeps tracks visually distinguishable without
// adding noise to the otherwise monochrome surface.
const TRACK_PALETTE = ['#8a99c4', '#9bbab1', '#c4ad8a', '#b78fb7', '#9aa6b8', '#b3b3a0', '#a89db5', '#94aaa8'];

export interface UiTrack {
  index: number;
  name: string;
  codec: string;
  channels: number;
  language?: string;
  level: number; // 0..1
  muted: boolean;
  solo: boolean;
  peakDb: number;
  color: string;
  wavPath: string;
  peaks: number[];
  // The part of the clip this track is heard in (seconds); null means the whole clip.
  trimIn: number | null;
  trimOut: number | null;
}

export interface PlayerState {
  playing: boolean;
  currentTime: number;
  duration: number;
  speed: number;
  inPoint: number | null;
  outPoint: number | null;
  looping: boolean;
  fullscreen: boolean;
}

export interface AppState {
  // Library
  clips: VideoFile[];
  filterQuery: string;
  filterChip: string;

  // Selected clip
  selectedClipId: string | null;
  probed: ProbedClip | null;
  thumbnails: ThumbnailStrip | null;
  extracted: ExtractedTrack[];

  // Player
  player: PlayerState;

  // Audio mixer
  tracks: UiTrack[];
  mixerView: 'wave' | 'meter';
  masterDb: number;

  // Config + modals
  config: AppConfig | null;
  settingsOpen: boolean;
  exportOpen: boolean;
  updateOpen: boolean;
  updateInfo: { available: boolean; remoteVersion?: string; downloaded: boolean };

  // Setters
  setClips: (clips: VideoFile[]) => void;
  setFilterQuery: (q: string) => void;
  setFilterChip: (chip: string) => void;
  selectClip: (clipId: string | null) => void;
  setProbed: (p: ProbedClip | null) => void;
  setThumbnails: (t: ThumbnailStrip | null) => void;
  setExtracted: (tracks: ExtractedTrack[]) => void;
  hydrateTracksFromExtracted: (extracted: ExtractedTrack[], persisted?: ClipMetaPersistent | null) => void;

  setPlayerPartial: (partial: Partial<PlayerState>) => void;
  setSpeed: (s: number) => void;
  setInPoint: (n: number | null) => void;
  setOutPoint: (n: number | null) => void;
  toggleLoop: () => void;

  setTrackLevel: (index: number, level: number) => void;
  setTrackTrim: (index: number, trimIn: number | null, trimOut: number | null) => void;
  toggleTrackMute: (index: number) => void;
  toggleTrackSolo: (index: number) => void;
  setTrackPeakDb: (index: number, db: number) => void;
  setTrackName: (index: number, name: string) => void;
  setMixerView: (v: 'wave' | 'meter') => void;
  setMasterDb: (db: number) => void;

  setConfig: (c: AppConfig | null) => void;
  setSettingsOpen: (b: boolean) => void;
  setExportOpen: (b: boolean) => void;
  setUpdateOpen: (b: boolean) => void;
  setUpdateInfo: (i: AppState['updateInfo']) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  clips: [],
  filterQuery: '',
  filterChip: 'All',
  selectedClipId: null,
  probed: null,
  thumbnails: null,
  extracted: [],
  player: {
    playing: false,
    currentTime: 0,
    duration: 0,
    speed: 1,
    inPoint: null,
    outPoint: null,
    looping: false,
    fullscreen: false
  },
  tracks: [],
  mixerView: 'wave',
  masterDb: 0,
  config: null,
  settingsOpen: false,
  exportOpen: false,
  updateOpen: false,
  updateInfo: { available: false, downloaded: false },

  setClips: (clips) =>
    set({
      clips: clips.map((c) => ({
        ...c,
        game: c.game ?? inferGameFromName(c.name)
      }))
    }),
  setFilterQuery: (q) => set({ filterQuery: q }),
  setFilterChip: (chip) => set({ filterChip: chip }),

  selectClip: (clipId) =>
    set({
      selectedClipId: clipId,
      probed: null,
      thumbnails: null,
      extracted: [],
      tracks: [],
      player: {
        ...get().player,
        playing: false,
        currentTime: 0,
        duration: 0,
        inPoint: null,
        outPoint: null
      }
    }),

  setProbed: (p) => set({ probed: p, player: { ...get().player, duration: p?.duration ?? 0 } }),
  setThumbnails: (t) => set({ thumbnails: t }),
  setExtracted: (tracks) => set({ extracted: tracks }),

  hydrateTracksFromExtracted: (extracted, persisted) => {
    const persistedMap = new Map(persisted?.trackLevels?.map((t) => [t.index, t]) ?? []);
    const ui: UiTrack[] = extracted.map((t, i) => {
      const saved = persistedMap.get(t.index);
      return {
        index: t.index,
        name: saved?.name || t.title || guessTrackName(i, t.language),
        codec: t.codec.toUpperCase(),
        channels: t.channels,
        language: t.language,
        level: saved ? saved.level : 1,
        muted: saved ? saved.muted : false,
        solo: false,
        peakDb: -60,
        color: TRACK_PALETTE[i % TRACK_PALETTE.length],
        wavPath: t.wavPath,
        peaks: t.peaks,
        trimIn: saved?.trimIn ?? null,
        trimOut: saved?.trimOut ?? null
      };
    });
    set({
      tracks: ui,
      player: {
        ...get().player,
        inPoint: persisted?.inPoint ?? null,
        outPoint: persisted?.outPoint ?? null,
        currentTime: persisted?.lastPosition ?? 0
      }
    });
  },

  setPlayerPartial: (partial) => set({ player: { ...get().player, ...partial } }),
  setSpeed: (s) => set({ player: { ...get().player, speed: s } }),
  setInPoint: (n) => set({ player: { ...get().player, inPoint: n } }),
  setOutPoint: (n) => set({ player: { ...get().player, outPoint: n } }),
  toggleLoop: () => set({ player: { ...get().player, looping: !get().player.looping } }),

  setTrackLevel: (index, level) =>
    set({
      tracks: get().tracks.map((t) => (t.index === index ? { ...t, level: Math.max(0, Math.min(1, level)) } : t))
    }),
  setTrackTrim: (index, trimIn, trimOut) =>
    set({ tracks: get().tracks.map((t) => (t.index === index ? { ...t, trimIn, trimOut } : t)) }),
  toggleTrackMute: (index) =>
    set({ tracks: get().tracks.map((t) => (t.index === index ? { ...t, muted: !t.muted } : t)) }),
  toggleTrackSolo: (index) =>
    set({ tracks: get().tracks.map((t) => (t.index === index ? { ...t, solo: !t.solo } : t)) }),
  setTrackPeakDb: (index, db) =>
    set({ tracks: get().tracks.map((t) => (t.index === index ? { ...t, peakDb: db } : t)) }),
  setTrackName: (index, name) =>
    set({ tracks: get().tracks.map((t) => (t.index === index ? { ...t, name } : t)) }),
  setMixerView: (v) => set({ mixerView: v }),
  setMasterDb: (db) => set({ masterDb: db }),

  setConfig: (c) => set({ config: c }),
  setSettingsOpen: (b) => set({ settingsOpen: b }),
  setExportOpen: (b) => set({ exportOpen: b }),
  setUpdateOpen: (b) => set({ updateOpen: b }),
  setUpdateInfo: (i) => set({ updateInfo: i })
}));

function guessTrackName(idx: number, lang?: string): string {
  const defaults = ['Desktop', 'Microphone', 'Discord', 'Game'];
  if (idx < defaults.length) return defaults[idx];
  if (lang) return `Track ${idx + 1} (${lang.toUpperCase()})`;
  return `Track ${idx + 1}`;
}
