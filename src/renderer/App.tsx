import React from 'react';
import { Wallpaper } from './components/Wallpaper';
import { WindowChrome } from './components/WindowChrome';
import { LibraryCard } from './components/LibraryCard';
import { PlayerCard } from './components/PlayerCard';
import { MixerCard } from './components/MixerCard';
import { SettingsModal } from './components/SettingsModal';
import { ExportModal } from './components/ExportModal';
import { ShareLinkDialog } from './components/UploadStatus';
import { UpdateModal } from './components/UpdateModal';
import { useAppStore } from './store/appStore';
import { audioGraph } from './audio/audioGraph';
import { inTrackTrim } from './lib/trackTrim';
import { useHotkeys } from './hooks/useHotkeys';
import type { ExportOptions, ExportProgress, UpdateInfo, UpdateProgress, VideoFile } from '../shared/types';
import type { ExportResult } from './components/ExportModal';
import { inferGameFromName } from './lib/format';

const SPEED_PRESETS = [0.1, 0.25, 0.5, 1, 1.5, 2];

export function App(): JSX.Element {
  const videoRef = React.useRef<HTMLVideoElement | null>(null);
  const playerContainerRef = React.useRef<HTMLDivElement | null>(null);
  const [scanning, setScanning] = React.useState(false);
  const store = useAppStore();
  const {
    clips,
    filterQuery,
    filterChip,
    selectedClipId,
    probed,
    thumbnails,
    extracted,
    player,
    tracks,
    mixerView,
    masterDb,
    config,
    settingsOpen,
    exportOpen,
    updateOpen,
    updateInfo
  } = store;

  const [readyClip, setReadyClip] = React.useState<string | null>(null);
  const [loadFailed, setLoadFailed] = React.useState<string | null>(null);
  const [audioProgress, setAudioProgress] = React.useState<number | null>(null);
  const [shareLink, setShareLink] = React.useState<string | null>(null);
  const [exportProgress, setExportProgress] = React.useState<ExportProgress | null>(null);
  const [updateProgress, setUpdateProgress] = React.useState<UpdateProgress | null>(null);
  const [updateDownloaded, setUpdateDownloaded] = React.useState(false);

  // ────────────────────────────────────────────────────────────
  // Boot: load config, library, register listeners
  // ────────────────────────────────────────────────────────────
  React.useEffect(() => {
    let mounted = true;
    void (async () => {
      const cfg = await window.electronAPI.configGet();
      if (!mounted) return;
      store.setConfig(cfg);
      const lib = await window.electronAPI.libraryScan();
      if (!mounted) return;
      store.setClips(lib);
    })();

    const offCfg = window.electronAPI.onConfigChanged((cfg) => store.setConfig(cfg));
    const offUpdate = window.electronAPI.onUpdateAvailable((info) => {
      store.setUpdateInfo({ available: info.available, remoteVersion: info.remoteVersion, downloaded: false });
      store.setUpdateOpen(true);
    });
    const offUpdateProgress = window.electronAPI.onUpdateProgress((p) => {
      setUpdateProgress(p);
      if (p.progress >= 100) setUpdateDownloaded(true);
    });
    const offExport = window.electronAPI.onExportProgress((p) => setExportProgress(p));
    const offAudio = window.electronAPI.onAudioProgress((p) => {
      if (p.clipPath === loadingClipPath.current) setAudioProgress(p.percent);
    });
    const offSettings = window.electronAPI.onOpenSettings(() => store.setSettingsOpen(true));

    return () => {
      mounted = false;
      offCfg();
      offUpdate();
      offUpdateProgress();
      offExport();
      offAudio();
      offSettings();
      audioGraph.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ────────────────────────────────────────────────────────────
  // Selected clip → probe + thumbnails + extract tracks (parallel)
  // ────────────────────────────────────────────────────────────
  const selectedClip = React.useMemo<VideoFile | null>(
    () => clips.find((c) => c.id === selectedClipId) ?? null,
    [clips, selectedClipId]
  );

  const editsReady = selectedClip !== null && readyClip === selectedClip.id;
  // The clip whose audio is loading, so late progress from a clip you've left is ignored.
  const loadingClipPath = React.useRef<string | null>(null);

  React.useEffect(() => {
    setReadyClip(null);
    setLoadFailed(null);
    // Stop the previous clip's audio now, not when this clip's tracks are ready.
    audioGraph.unload();
    loadingClipPath.current = selectedClip?.path ?? null;
    setAudioProgress(selectedClip ? 0 : null);
    if (!selectedClip) return;
    let cancelled = false;

    void window.electronAPI.ffmpegThumbnails(selectedClip.path, 24).then((thumbs) => {
      if (!cancelled) store.setThumbnails(thumbs);
    }).catch(() => {});
    const metadata = window.electronAPI.clipMetaGet(selectedClip.id);
    void (async () => {
      try {
        const [probeRes, extractedRes, persisted] = await Promise.all([
          window.electronAPI.ffmpegProbe(selectedClip.path),
          window.electronAPI.ffmpegExtractTracks(selectedClip.path),
          metadata
        ]);
        if (cancelled) return;
        store.setProbed(probeRes);
        if (probeRes.audioStreams.length !== extractedRes.length) throw new Error('Incomplete audio tracks');
        store.setExtracted(extractedRes);
        store.hydrateTracksFromExtracted(extractedRes, persisted);
        setReadyClip(selectedClip.id);

        if (videoRef.current) audioGraph.attachVideo(videoRef.current);
        await audioGraph.loadTracks(extractedRes);
        if (cancelled) return;
        setAudioProgress(null);

        const v = videoRef.current;
        if (v && persisted?.lastPosition && persisted.lastPosition < probeRes.duration - 0.5) {
          v.currentTime = persisted.lastPosition;
          audioGraph.seek(persisted.lastPosition);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadFailed(selectedClip.id);
          setAudioProgress(null);
        }
        console.error('[clip-load] failed:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedClip?.id]);

  // ────────────────────────────────────────────────────────────
  // Apply mixer state to audio graph whenever it changes
  // ────────────────────────────────────────────────────────────
  React.useEffect(() => {
    for (const t of tracks) {
      audioGraph.setLevel(t.index, t.level);
      audioGraph.setMuted(t.index, t.muted);
      audioGraph.setSolo(t.index, t.solo);
    }
  }, [tracks]);

  React.useEffect(() => {
    audioGraph.setMasterDb(masterDb);
  }, [masterDb]);

  // ────────────────────────────────────────────────────────────
  // Video events drive paused updates; frame work is only needed during playback.
  // ────────────────────────────────────────────────────────────
  React.useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    let raf = 0;
    const syncTime = () => {
      const { player } = useAppStore.getState();
      if (player.currentTime !== v.currentTime) useAppStore.setState({ player: { ...player, currentTime: v.currentTime } });
    };
    const syncTrackTrims = () => {
      for (const tr of useAppStore.getState().tracks) audioGraph.setActive(tr.index, inTrackTrim(tr, v.currentTime));
    };
    const tick = () => {
      raf = 0;
      if (v.paused || v.ended || document.hidden) return;
      const { player, tracks, setTrackPeakDb } = useAppStore.getState();
      const { inPoint, outPoint, looping } = player;
      if (inPoint != null && outPoint != null && outPoint > inPoint && v.currentTime >= outPoint - 0.02) {
        if (!looping) v.pause();
        v.currentTime = looping ? inPoint : outPoint;
        audioGraph.seek(v.currentTime);
      }
      syncTime();
      syncTrackTrims();
      if (v.paused) return;
      audioGraph.correctDrift();
      for (const tr of tracks) {
        const db = audioGraph.peakDb(tr.index);
        if (Number.isFinite(db) && Math.abs(db - tr.peakDb) > 1) setTrackPeakDb(tr.index, db);
      }
      raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      if (document.hidden) {
        v.pause();
        return;
      }
      useAppStore.setState({ player: { ...useAppStore.getState().player, playing: true } });
      syncTrackTrims();
      void audioGraph.play();
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const onPause = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      const { player, tracks } = useAppStore.getState();
      useAppStore.setState({
        player: { ...player, playing: false, currentTime: v.currentTime },
        tracks: tracks.map((tr) => tr.peakDb === -60 ? tr : { ...tr, peakDb: -60 })
      });
      audioGraph.pause();
    };
    const onSeeking = () => {
      syncTime();
      audioGraph.seek(v.currentTime);
      syncTrackTrims();
    };
    const onVisibility = () => {
      if (document.hidden) v.pause();
    };
    const onLoadedMeta = () => {
      useAppStore.setState({ player: { ...useAppStore.getState().player, duration: v.duration || 0 } });
      v.playbackRate = useAppStore.getState().player.speed;
      audioGraph.setRate(v.playbackRate);
    };
    const onRateChange = () => {
      audioGraph.setRate(v.playbackRate);
    };
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('seeking', onSeeking);
    v.addEventListener('timeupdate', syncTime);
    v.addEventListener('ended', onPause);
    document.addEventListener('visibilitychange', onVisibility);
    v.addEventListener('loadedmetadata', onLoadedMeta);
    v.addEventListener('ratechange', onRateChange);
    return () => {
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('seeking', onSeeking);
      v.removeEventListener('timeupdate', syncTime);
      v.removeEventListener('ended', onPause);
      document.removeEventListener('visibilitychange', onVisibility);
      cancelAnimationFrame(raf);
      v.removeEventListener('loadedmetadata', onLoadedMeta);
      v.removeEventListener('ratechange', onRateChange);
    };
  }, [selectedClipId]);

  // ────────────────────────────────────────────────────────────
  // Persist metadata (mix levels, in/out, last position) on changes (debounced)
  // ────────────────────────────────────────────────────────────
  React.useEffect(() => {
    if (!selectedClip || !editsReady) return;
    const id = window.setTimeout(() => {
      void window.electronAPI.clipMetaSave({
        clipId: selectedClip.id,
        tags: selectedClip.tags,
        game: selectedClip.game ?? inferGameFromName(selectedClip.name),
        favorite: false,
        lastPosition: player.currentTime,
        inPoint: player.inPoint ?? undefined,
        outPoint: player.outPoint ?? undefined,
        trackLevels: tracks.map((t) => ({
          index: t.index,
          level: t.level,
          muted: t.muted,
          name: t.name,
          trimIn: t.trimIn ?? undefined,
          trimOut: t.trimOut ?? undefined
        }))
      });
    }, 500);
    return () => window.clearTimeout(id);
  }, [selectedClip, editsReady, player.inPoint, player.outPoint, tracks, player.currentTime]);

  // ────────────────────────────────────────────────────────────
  // Player actions
  // ────────────────────────────────────────────────────────────
  const onPlay = React.useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    // If a trim range is set and the playhead is outside it, snap to the
    // start of the range so play always begins inside the selection.
    const { inPoint, outPoint } = useAppStore.getState().player;
    if (inPoint != null && outPoint != null && outPoint > inPoint) {
      if (v.currentTime < inPoint || v.currentTime >= outPoint - 0.02) {
        v.currentTime = inPoint;
        audioGraph.seek(inPoint);
      }
    }
    void v.play();
  }, []);
  const onPause = React.useCallback(() => {
    videoRef.current?.pause();
  }, []);
  const onSeek = React.useCallback((t: number) => {
    if (!videoRef.current) return;
    videoRef.current.currentTime = Math.max(0, Math.min(videoRef.current.duration || 0, t));
    audioGraph.seek(videoRef.current.currentTime);
  }, []);
  const onSetSpeed = React.useCallback((s: number) => {
    if (!videoRef.current) return;
    videoRef.current.playbackRate = s;
    useAppStore.getState().setSpeed(s);
  }, []);
  const onStepForward = React.useCallback(() => {
    if (!videoRef.current) return;
    const fps = useAppStore.getState().probed?.fps || 60;
    videoRef.current.pause();
    videoRef.current.currentTime = Math.min(videoRef.current.duration || 0, videoRef.current.currentTime + 1 / fps);
    audioGraph.seek(videoRef.current.currentTime);
  }, []);
  const onStepBack = React.useCallback(() => {
    if (!videoRef.current) return;
    const fps = useAppStore.getState().probed?.fps || 60;
    videoRef.current.pause();
    videoRef.current.currentTime = Math.max(0, videoRef.current.currentTime - 1 / fps);
    audioGraph.seek(videoRef.current.currentTime);
  }, []);
  const onToggleLoop = React.useCallback(() => useAppStore.getState().toggleLoop(), []);
  const onSetIn = React.useCallback(() => {
    if (videoRef.current) useAppStore.getState().setInPoint(videoRef.current.currentTime);
  }, []);
  const onSetOut = React.useCallback(() => {
    if (videoRef.current) useAppStore.getState().setOutPoint(videoRef.current.currentTime);
  }, []);
  const onSetInAt = React.useCallback((t: number) => useAppStore.getState().setInPoint(t), []);
  const onSetOutAt = React.useCallback((t: number) => useAppStore.getState().setOutPoint(t), []);
  const onClearMarks = React.useCallback(() => {
    useAppStore.getState().setInPoint(null);
    useAppStore.getState().setOutPoint(null);
  }, []);
  const onAddTag = React.useCallback(() => {
    if (!selectedClip) return;
    void window.electronAPI.tagsOpenSidecar(selectedClip.path);
  }, [selectedClip]);
  const onToggleWindowFullscreen = React.useCallback(() => window.electronAPI.windowToggleFullscreen(), []);
  const onTogglePlayerFullscreen = React.useCallback(() => {
    const el = playerContainerRef.current;
    if (!el) return;
    if (document.fullscreenElement === el) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen().catch((err) => {
        console.error('[fullscreen] requestFullscreen failed:', err);
      });
    }
  }, []);

  const onRescan = React.useCallback(async () => {
    setScanning(true);
    try {
      const lib = await window.electronAPI.libraryScan();
      store.setClips(lib);
    } finally {
      setScanning(false);
    }
  }, [store]);

  // ────────────────────────────────────────────────────────────
  // Hotkeys
  // ────────────────────────────────────────────────────────────
  useHotkeys([
    {
      combo: 'Space',
      handler: () => {
        if (!videoRef.current) return;
        if (videoRef.current.paused) void videoRef.current.play();
        else videoRef.current.pause();
      }
    },
    { combo: 'KeyJ', handler: () => onSetSpeed(Math.max(0.1, useAppStore.getState().player.speed / 2)) },
    { combo: 'KeyK', handler: onPause },
    { combo: 'KeyL', handler: () => onSetSpeed(Math.min(2, useAppStore.getState().player.speed * 2)) },
    { combo: 'Comma', handler: onStepBack },
    { combo: 'Period', handler: onStepForward },
    { combo: 'KeyI', handler: onSetIn },
    { combo: 'KeyO', handler: onSetOut },
    { combo: 'KeyF', handler: onTogglePlayerFullscreen },
    ...SPEED_PRESETS.map((s, i) => ({ combo: `Digit${i + 1}`, handler: () => onSetSpeed(s) })),
    {
      combo: 'KeyK',
      withMeta: true,
      handler: () => document.getElementById('library-search')?.focus()
    },
    {
      combo: 'KeyF',
      withMeta: true,
      handler: () => document.getElementById('library-search')?.focus()
    },
    {
      combo: 'Escape',
      handler: () => window.electronAPI.windowHide()
    }
  ]);

  // ────────────────────────────────────────────────────────────
  // Modals: settings + export + update
  // ────────────────────────────────────────────────────────────
  const onSaveSettings = async (partial: Parameters<typeof window.electronAPI.configSave>[0]) => {
    const next = await window.electronAPI.configSave(partial);
    store.setConfig(next);
    const lib = await window.electronAPI.libraryScan();
    store.setClips(lib);
  };

  const onExport = async (opts: ExportOptions): Promise<ExportResult> => {
    setExportProgress({ stage: 'Starting…', progress: 0 });
    try {
      const result = await window.electronAPI.ffmpegExport(opts);
      if (!result.success) {
        setExportProgress({ stage: `Failed: ${result.error ?? 'unknown'}`, progress: 0 });
        return { success: false, error: result.error };
      }
      setExportProgress({ stage: 'Done', progress: 100 });
      return { success: true, outputPaths: result.outputPaths ?? [] };
    } catch (err) {
      const error = (err as Error).message;
      setExportProgress({ stage: `Failed: ${error}`, progress: 0 });
      return { success: false, error };
    }
  };

  const onCheckUpdate = async () => {
    const info = await window.electronAPI.updateCheck();
    store.setUpdateInfo({ available: info.available, remoteVersion: info.remoteVersion, downloaded: false });
    store.setUpdateOpen(true);
    if (info.available) {
      const proxy: UpdateInfo = info;
      // also reflect in UI immediately
      store.setUpdateInfo({ available: true, remoteVersion: proxy.remoteVersion, downloaded: false });
    }
  };

  // ────────────────────────────────────────────────────────────
  // Render
  // ────────────────────────────────────────────────────────────
  if (!config) {
    return (
      <div style={{ height: '100%', display: 'grid', placeItems: 'center', color: 'rgba(255,255,255,0.4)', fontSize: 12 }}>
        Loading…
      </div>
    );
  }

  const intensity = config.glassIntensity;
  const density = config.density;
  const pad = density === 'compact' ? 14 : 22;
  const gap = density === 'compact' ? 10 : 14;
  const cols = density === 'compact' ? '240px 1fr 280px' : '280px 1fr 320px';
  const chromeHeight = density === 'compact' ? 32 : 38;

  const progressFraction = player.duration > 0 ? player.currentTime / player.duration : 0;

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
        background: '#000',
        fontFamily: '"Inter Tight", Inter, system-ui, -apple-system, sans-serif',
        color: 'rgba(255,255,255,0.92)'
      }}
    >
      <Wallpaper />
      <WindowChrome
        density={density}
        title="ClipsOverlay"
        onClose={() => window.electronAPI.windowHide()}
        onMinimize={() => window.electronAPI.windowMinimize()}
        onFullscreen={onToggleWindowFullscreen}
        onQuit={() => window.electronAPI.windowQuit()}
        onOpenSettings={() => store.setSettingsOpen(true)}
      />

      <div
        style={{
          position: 'absolute',
          top: chromeHeight,
          left: 0,
          right: 0,
          bottom: 0,
          padding: pad,
          display: 'grid',
          gridTemplateColumns: cols,
          gap
        }}
      >
        <LibraryCard
          intensity={intensity}
          clips={clips}
          filterQuery={filterQuery}
          filterChip={filterChip}
          selectedClipId={selectedClipId}
          videosFolder={config.videosFolder}
          scanning={scanning}
          onSelect={(id) => store.selectClip(id)}
          onSetFilterQuery={store.setFilterQuery}
          onSetFilterChip={store.setFilterChip}
          onRevealInFinder={(p) => window.electronAPI.libraryRevealInFinder(p)}
          onRescan={onRescan}
          onShowUploaded={setShareLink}
        />

        <div style={{ display: 'flex', flexDirection: 'column', gap, minHeight: 0 }}>
          <PlayerCard
            intensity={intensity}
            videoRef={videoRef}
            containerRef={playerContainerRef}
            clip={selectedClip}
            uploadedUrl={selectedClip?.fireshareUrl}
            audioProgress={audioProgress}
            onShowUploaded={setShareLink}
            probed={probed}
            thumbnails={thumbnails}
            playing={player.playing}
            currentTime={player.currentTime}
            duration={player.duration}
            speed={player.speed}
            inPoint={player.inPoint}
            outPoint={player.outPoint}
            looping={player.looping}
            onPlay={onPlay}
            onPause={onPause}
            onSeek={onSeek}
            onSetSpeed={onSetSpeed}
            onStepForward={onStepForward}
            onStepBack={onStepBack}
            onToggleLoop={onToggleLoop}
            onSetIn={onSetIn}
            onSetOut={onSetOut}
            onSetInAt={onSetInAt}
            onSetOutAt={onSetOutAt}
            onClearMarks={onClearMarks}
            onAddTag={onAddTag}
            onExport={() => store.setExportOpen(true)}
            onToggleFullscreen={onTogglePlayerFullscreen}
          />
        </div>

        <MixerCard
          intensity={intensity}
          tracks={tracks}
          view={mixerView}
          playing={player.playing}
          masterDb={masterDb}
          progress={progressFraction}
          onSetView={store.setMixerView}
          onSetLevel={store.setTrackLevel}
          onToggleMute={store.toggleTrackMute}
          onToggleSolo={store.toggleTrackSolo}
          onRenameTrack={store.setTrackName}
        />
      </div>

      <SettingsModal
        open={settingsOpen}
        initial={config}
        onClose={() => store.setSettingsOpen(false)}
        onSave={onSaveSettings}
      />

      <ExportModal
        open={exportOpen}
        clipPath={selectedClip?.path ?? ''}
        defaultFilename={selectedClip ? `${selectedClip.name.replace(/\.[^.]+$/, '')}-clip` : 'clip'}
        inSeconds={player.inPoint ?? 0}
        outSeconds={player.outPoint ?? player.duration}
        tracks={tracks}
        editsReady={editsReady}
        loadFailed={loadFailed !== null && loadFailed === selectedClip?.id}
        onClose={() => {
          store.setExportOpen(false);
          setExportProgress(null);
        }}
        onExport={onExport}
        onUpload={async (opts) => {
          if (!selectedClip || !editsReady) return { ok: false, error: 'The clip’s edits have not loaded.' };
          const clipId = selectedClip.id;
          const result = await window.electronAPI.fireshareUpload(clipId, opts);
          if (result.ok) store.setClips(useAppStore.getState().clips.map((c) => (c.id === clipId ? { ...c, fireshareUrl: result.url } : c)));
          return result;
        }}
        onOpenLink={(url) => void window.electronAPI.openExternal(url)}
        onPickDirectory={(defaultPath) => window.electronAPI.dialogPickDirectory(defaultPath)}
        onRevealInFinder={(p) => window.electronAPI.libraryRevealInFinder(p)}
        progress={exportProgress}
      />

      {shareLink && <ShareLinkDialog url={shareLink} onOpen={(url) => void window.electronAPI.openExternal(url)} onClose={() => setShareLink(null)} />}

      <UpdateModal
        open={updateOpen}
        info={
          updateInfo.available
            ? { available: true, currentVersion: '', remoteVersion: updateInfo.remoteVersion }
            : null
        }
        progress={updateProgress}
        downloaded={updateDownloaded}
        onClose={() => {
          store.setUpdateOpen(false);
          setUpdateProgress(null);
        }}
        onCheck={onCheckUpdate}
        onDownload={() => window.electronAPI.updateDownload()}
        onInstall={() => window.electronAPI.updateInstall()}
      />
    </div>
  );
}
