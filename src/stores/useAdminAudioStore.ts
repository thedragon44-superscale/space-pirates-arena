// src/stores/useAdminAudioStore.ts
// Singleton HTMLAudio + optional WebAudio radio-bandpass controller for all SPA Admin audio strips.
// Ensures starting any clip cleanly pauses other active previews and preserves position on Pause.
import { create } from 'zustand';
import { resolveNarrativeMediaUrl } from '../utils/mediaUrl';

export interface AdminAudioState {
  activeSrc: string | null;
  resolvedUrl: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  radioFilter: boolean;
  volume: number;
  muted: boolean;
  error: string | null;

  play: (src: string, opts?: { radioFilter?: boolean }) => void;
  pause: () => void;
  togglePlay: (src: string, opts?: { radioFilter?: boolean }) => void;
  stop: () => void;
  seek: (seconds: number) => void;
  setRadioFilter: (enabled: boolean) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
}

class AdminAudioEngine {
  private audio: HTMLAudioElement | null = null;
  private rafTimer: number | null = null;
  private ctx: AudioContext | null = null;
  private cleanGain: GainNode | null = null;
  private radioGain: GainNode | null = null;
  private webAudioFailed = false;

  private ensureAudio(): HTMLAudioElement {
    if (this.audio) return this.audio;
    const el = new Audio();
    el.preload = 'metadata';
    el.crossOrigin = 'anonymous';

    el.addEventListener('loadedmetadata', () => {
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      useAdminAudioStore.setState({ duration: dur, error: null });
    });

    el.addEventListener('ended', () => {
      this.stopTick();
      useAdminAudioStore.setState({
        isPlaying: false,
        currentTime: 0,
      });
      el.currentTime = 0;
    });

    el.addEventListener('error', () => {
      this.stopTick();
      useAdminAudioStore.setState({
        isPlaying: false,
        error: 'Unable to load audio clip',
      });
    });

    this.audio = el;
    return el;
  }

  private ensureFilterGraph(el: HTMLAudioElement, radioEnabled: boolean): void {
    if (this.webAudioFailed) return;
    if (!radioEnabled && !this.ctx) return;

    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) {
          this.webAudioFailed = true;
          return;
        }
        const ctx = new AudioCtx();
        const src = ctx.createMediaElementSource(el);
        const cleanGain = ctx.createGain();
        const radioGain = ctx.createGain();

        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 420;

        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2800;

        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1450;
        bp.Q.value = 1.4;

        src.connect(cleanGain);
        cleanGain.connect(ctx.destination);

        src.connect(hp);
        hp.connect(lp);
        lp.connect(bp);
        bp.connect(radioGain);
        radioGain.connect(ctx.destination);

        this.ctx = ctx;
        this.cleanGain = cleanGain;
        this.radioGain = radioGain;
      }

      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => undefined);
      }
      if (this.cleanGain && this.radioGain) {
        this.cleanGain.gain.value = radioEnabled ? 0 : 1;
        this.radioGain.gain.value = radioEnabled ? 1.25 : 0;
      }
    } catch {
      this.webAudioFailed = true;
    }
  }

  private startTick(): void {
    this.stopTick();
    this.rafTimer = window.setInterval(() => {
      const el = this.audio;
      if (!el) return;
      const cur = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      const dur = Number.isFinite(el.duration) ? el.duration : useAdminAudioStore.getState().duration;
      useAdminAudioStore.setState({ currentTime: cur, duration: dur });
    }, 50); // 20Hz smooth readout
  }

  private stopTick(): void {
    if (this.rafTimer !== null) {
      window.clearInterval(this.rafTimer);
      this.rafTimer = null;
    }
  }

  public play(src: string, radioFilter: boolean, volume: number, muted: boolean): void {
    const resolved = resolveNarrativeMediaUrl(src) || src;
    if (!resolved) return;

    const el = this.ensureAudio();
    const state = useAdminAudioStore.getState();
    const sameTrack = state.activeSrc === src && el.src && state.resolvedUrl === resolved;

    if (!sameTrack) {
      el.pause();
      el.src = resolved;
      el.currentTime = 0;
      useAdminAudioStore.setState({
        activeSrc: src,
        resolvedUrl: resolved,
        currentTime: 0,
        duration: 0,
        error: null,
      });
    }

    el.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
    this.ensureFilterGraph(el, radioFilter);

    useAdminAudioStore.setState({ isPlaying: true, error: null });
    this.startTick();
    void el.play().catch((err) => {
      this.stopTick();
      useAdminAudioStore.setState({
        isPlaying: false,
        error: err instanceof Error ? err.message : 'Playback blocked',
      });
    });
  }

  public pause(): void {
    if (this.audio) {
      this.audio.pause();
    }
    this.stopTick();
    useAdminAudioStore.setState({ isPlaying: false });
  }

  public stop(): void {
    if (this.audio) {
      this.audio.pause();
      try {
        this.audio.currentTime = 0;
      } catch {
        // ignore if media not yet seekable
      }
    }
    this.stopTick();
    useAdminAudioStore.setState({ isPlaying: false, currentTime: 0 });
  }

  public seek(seconds: number): void {
    if (!this.audio) return;
    const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
    const clamped = Math.max(0, Math.min(dur || seconds, seconds));
    try {
      this.audio.currentTime = clamped;
      useAdminAudioStore.setState({ currentTime: clamped });
    } catch {
      // ignore if not seekable yet
    }
  }

  public applyRadioFilter(enabled: boolean): void {
    if (this.audio) {
      this.ensureFilterGraph(this.audio, enabled);
    }
  }

  public applyVolume(volume: number, muted: boolean): void {
    if (this.audio) {
      this.audio.volume = muted ? 0 : Math.max(0, Math.min(1, volume));
    }
  }
}

const engine = new AdminAudioEngine();

export const useAdminAudioStore = create<AdminAudioState>((set, get) => ({
  activeSrc: null,
  resolvedUrl: null,
  isPlaying: false,
  currentTime: 0,
  duration: 0,
  radioFilter: false,
  volume: 0.85,
  muted: false,
  error: null,

  play: (src, opts) => {
    const nextRadio = opts?.radioFilter !== undefined ? opts.radioFilter : get().radioFilter;
    set({ radioFilter: nextRadio });
    engine.play(src, nextRadio, get().volume, get().muted);
  },

  pause: () => {
    engine.pause();
  },

  togglePlay: (src, opts) => {
    const state = get();
    if (state.activeSrc === src && state.isPlaying) {
      engine.pause();
    } else {
      const nextRadio = opts?.radioFilter !== undefined ? opts.radioFilter : state.radioFilter;
      set({ radioFilter: nextRadio });
      engine.play(src, nextRadio, state.volume, state.muted);
    }
  },

  stop: () => {
    engine.stop();
  },

  seek: (seconds) => {
    engine.seek(seconds);
  },

  setRadioFilter: (enabled) => {
    set({ radioFilter: enabled });
    engine.applyRadioFilter(enabled);
  },

  setVolume: (volume) => {
    const clamped = Math.max(0, Math.min(1, volume));
    set({ volume: clamped, muted: clamped === 0 ? true : get().muted });
    engine.applyVolume(clamped, clamped === 0 ? true : get().muted);
  },

  toggleMute: () => {
    const nextMuted = !get().muted;
    set({ muted: nextMuted });
    engine.applyVolume(get().volume, nextMuted);
  },
}));
