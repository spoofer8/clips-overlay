import type { ExtractedTrack } from '../../shared/types';
import { clipUrl } from '../lib/clipUrl';

interface TrackNode {
  index: number;
  audio: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  analyser: AnalyserNode;
  level: number;
  muted: boolean;
  solo: boolean;
  active: boolean; // false outside the track's own trim
  buffer: Uint8Array<ArrayBuffer>;
  fftBuffer: Uint8Array<ArrayBuffer>;
}

const DRIFT_THRESHOLD = 0.08; // seconds
const LOAD_TIMEOUT_MS = 10_000;

// Resolves once the element has data to play, or has failed or been emptied (so a wait never outlives it).
function canPlay(audio: HTMLAudioElement): Promise<void> {
  if (audio.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve();
  return new Promise((resolve) => {
    const events = ['loadeddata', 'error', 'emptied'] as const;
    const done = () => {
      events.forEach((e) => audio.removeEventListener(e, done));
      resolve();
    };
    events.forEach((e) => audio.addEventListener(e, done));
  });
}

export class AudioGraph {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private tracks = new Map<number, TrackNode>();
  private videoEl: HTMLVideoElement | null = null;
  private generation = 0; // bumped on every unload, so a slow load can tell it was replaced

  public attachVideo(el: HTMLVideoElement | null): void {
    this.videoEl = el;
    if (el) {
      // We play audio through Web Audio nodes from extracted tracks.
      el.muted = true;
      el.volume = 0;
    }
  }

  public async loadTracks(extracted: ExtractedTrack[]): Promise<void> {
    this.unload();
    const generation = this.generation;
    if (extracted.length === 0) return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.masterGain = this.ctx.createGain();
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') await this.ctx.resume();

    for (const t of extracted) {
      const audio = new Audio();
      audio.src = clipUrl(t.wavPath);
      audio.preload = 'auto';
      audio.crossOrigin = 'anonymous';
      audio.muted = false;
      audio.volume = 1;
      const source = this.ctx.createMediaElementSource(audio);
      const gain = this.ctx.createGain();
      const analyser = this.ctx.createAnalyser();
      analyser.fftSize = 1024;
      source.connect(gain);
      gain.connect(analyser);
      analyser.connect(this.masterGain!);
      this.tracks.set(t.index, {
        index: t.index,
        audio,
        source,
        gain,
        analyser,
        level: 1,
        muted: false,
        solo: false,
        active: true,
        buffer: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
        fftBuffer: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount))
      });
    }
    this.recomputeGains();
    // Wait until every track can actually play, so "loaded" means audible. Capped, so one bad file never hangs the load.
    await Promise.race([
      Promise.all([...this.tracks.values()].map((t) => canPlay(t.audio))),
      new Promise<void>((resolve) => setTimeout(resolve, LOAD_TIMEOUT_MS))
    ]);
    if (generation !== this.generation) return; // another clip was selected while these loaded
    // The video's play event may have fired while these were still loading, so start them now.
    if (this.videoEl && !this.videoEl.paused) void this.play();
  }

  public unload(): void {
    this.generation++;
    for (const t of this.tracks.values()) {
      try {
        t.audio.pause();
        t.audio.removeAttribute('src');
        t.audio.load();
        t.source.disconnect();
        t.gain.disconnect();
        t.analyser.disconnect();
      } catch {
        /* ignore */
      }
    }
    this.tracks.clear();
  }

  public dispose(): void {
    this.unload();
    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        /* ignore */
      }
      this.ctx = null;
      this.masterGain = null;
    }
  }

  public setLevel(index: number, level: number): void {
    const t = this.tracks.get(index);
    if (!t) return;
    t.level = Math.max(0, Math.min(1, level));
    this.recomputeGains();
  }

  public setMuted(index: number, muted: boolean): void {
    const t = this.tracks.get(index);
    if (!t) return;
    t.muted = muted;
    this.recomputeGains();
  }

  // Called every frame; only recomputes the gain when the track crosses its trim edge.
  public setActive(index: number, active: boolean): void {
    const t = this.tracks.get(index);
    if (!t || t.active === active) return;
    t.active = active;
    this.recomputeGains();
  }

  public setSolo(index: number, solo: boolean): void {
    const t = this.tracks.get(index);
    if (!t) return;
    t.solo = solo;
    this.recomputeGains();
  }

  public setMasterDb(db: number): void {
    if (!this.masterGain) return;
    const linear = Math.pow(10, db / 20);
    this.masterGain.gain.value = Math.max(0, Math.min(2, linear));
  }

  private recomputeGains(): void {
    const anySolo = Array.from(this.tracks.values()).some((t) => t.solo);
    for (const t of this.tracks.values()) {
      const audible = !t.muted && t.active && (!anySolo || t.solo);
      const target = audible ? t.level : 0;
      if (this.ctx) {
        t.gain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.01);
      } else {
        t.gain.gain.value = target;
      }
    }
  }

  public async play(): Promise<void> {
    if (!this.videoEl) return;
    if (this.ctx?.state === 'suspended') await this.ctx.resume();
    const promises: Promise<void>[] = [];
    for (const t of this.tracks.values()) {
      t.audio.currentTime = this.videoEl.currentTime;
      const p = t.audio.play();
      if (p) promises.push(p.catch(() => undefined));
    }
    await Promise.all(promises);
  }

  public pause(): void {
    for (const t of this.tracks.values()) t.audio.pause();
  }

  public seek(time: number): void {
    for (const t of this.tracks.values()) t.audio.currentTime = time;
  }

  public setRate(rate: number): void {
    for (const t of this.tracks.values()) t.audio.playbackRate = rate;
  }

  public correctDrift(): void {
    if (!this.videoEl) return;
    const target = this.videoEl.currentTime;
    for (const t of this.tracks.values()) {
      if (Math.abs(t.audio.currentTime - target) > DRIFT_THRESHOLD) {
        t.audio.currentTime = target;
      }
    }
  }

  public peakDb(index: number): number {
    const t = this.tracks.get(index);
    if (!t) return -Infinity;
    t.analyser.getByteTimeDomainData(t.buffer);
    let peak = 0;
    for (let i = 0; i < t.buffer.length; i++) {
      const v = (t.buffer[i] - 128) / 128;
      const a = Math.abs(v);
      if (a > peak) peak = a;
    }
    if (peak <= 0.0001) return -60;
    return 20 * Math.log10(peak);
  }

  // Fills `out` with `out.length` band amplitudes (0..255) derived from the
  // track's analyser. Bands are quadratically-spaced across the FFT so low
  // frequencies are emphasized — that's what gives the EQ-style visualizer
  // its "voice call" look (mids+highs sit on the right, bass thumps left).
  public getFrequencyBars(index: number, out: Uint8Array): void {
    const t = this.tracks.get(index);
    if (!t) {
      out.fill(0);
      return;
    }
    t.analyser.getByteFrequencyData(t.fftBuffer);
    const fft = t.fftBuffer.length;
    const N = out.length;
    // Skip the very lowest bin (DC + sub-rumble) — looks cleaner.
    const minBin = 1;
    const maxBin = Math.floor(fft * 0.85); // top 15% is mostly noise
    for (let b = 0; b < N; b++) {
      const t0 = b / N;
      const t1 = (b + 1) / N;
      const start = Math.max(minBin, Math.floor(minBin + (maxBin - minBin) * t0 * t0));
      const end = Math.max(start + 1, Math.floor(minBin + (maxBin - minBin) * t1 * t1));
      let sum = 0;
      let count = 0;
      for (let i = start; i < end && i < fft; i++) {
        sum += t.fftBuffer[i];
        count++;
      }
      out[b] = count > 0 ? Math.min(255, Math.round(sum / count)) : 0;
    }
  }
}

export const audioGraph = new AudioGraph();
