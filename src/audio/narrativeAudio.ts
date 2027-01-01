// src/audio/narrativeAudio.ts
// Dual-Mode Narrative Audio & Ducking Controller:
// - Plays .ogg / .opus (plus .mp3/.wav) voice lines via WebAudio
// - Optional tactical radio bandpass + squelch open/close filter for Comms-HUD
// - Auto-ducks combat SFX & BGM via spAudio.setVoiceDucking while speaking
// - Drives Comms-HUD dismissal from actual clip duration, or radio-chirp + reading-timer fallback
import { useSettingsStore } from '../config/settingsStore';
import { resolveNarrativeMediaUrl } from '../utils/mediaUrl';
import { spAudio } from './spacePiratesAudio';

export interface PlayVoiceOptions {
  audioPath?: string;
  dialogueText: string;
  fallbackDurationMs?: number;
  radioFilter?: boolean;
  /** Target BGM gain multiplier while speaking (default 0.65 = ~35% duck). */
  musicDuckDepth?: number;
  /** True for live in-match comms HUD dialogue suppressed when matchDialogueEnabled is false */
  isMatchDialogue?: boolean;
  onComplete?: () => void;
}

export interface VoicePlaybackHandle {
  cancel: () => void;
  estimatedDurationMs: number;
}

function estimateReadingDurationMs(text: string, fallbackMs?: number): number {
  if (fallbackMs && fallbackMs >= 1500) return fallbackMs;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(2600, Math.min(7500, 1800 + words * 270));
}

const MAX_VOICE_BUFFER_CACHE = 16;
const MAX_VOICE_MISS_CACHE = 64;

class NarrativeAudioController {
  private bufferCache = new Map<string, AudioBuffer>();
  private failedUrls = new Set<string>();
  private loadingBuffers = new Map<string, Promise<AudioBuffer | null>>();
  private activeSource: AudioBufferSourceNode | null = null;
  private activeTimerId: number | null = null;
  private activeSfxSources = new Set<AudioBufferSourceNode>();
  private sfxSeq = 0;
  private playbackSeq = 0;

  private clearActive(releaseDuck = true): void {
    if (this.activeTimerId !== null) {
      window.clearTimeout(this.activeTimerId);
      this.activeTimerId = null;
    }
    if (this.activeSource) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
      } catch {
        // already stopped
      }
      this.activeSource = null;
    }
    if (releaseDuck) {
      spAudio.setVoiceDucking(false);
    }
  }

  public stopOneShotSfx(): void {
    this.sfxSeq++;
    for (const src of this.activeSfxSources) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSfxSources.clear();
  }

  /**
   * Plays a one-shot narrative SFX clip alongside voice without cancelling active dialogue.
   * Returns a cancel callback so rapid beat skips never overlap stale SFX.
   */
  public playOneShotSfx(audioPath?: string): () => void {
    const { audioMuted, sfxVolume } = useSettingsStore.getState();
    const resolvedUrl = resolveNarrativeMediaUrl(audioPath);
    if (!resolvedUrl || audioMuted || (sfxVolume ?? 0.7) <= 0.01) {
      return () => {};
    }

    spAudio.unlock();
    const routing = spAudio.getAudioRouting();
    if (!routing) return () => {};

    const mySeq = ++this.sfxSeq;
    let cancelled = false;
    let startedSrc: AudioBufferSourceNode | null = null;

    void (async () => {
      const { ctx, masterGain } = routing;
      const buf = await this.loadVoiceBuffer(ctx, resolvedUrl);
      if (cancelled || this.sfxSeq !== mySeq || !buf || ctx.state !== 'running') return;

      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0.05, Math.min(1.2, sfxVolume ?? 0.7));
      src.connect(gain);
      gain.connect(masterGain);

      startedSrc = src;
      this.activeSfxSources.add(src);
      src.onended = () => {
        this.activeSfxSources.delete(src);
        if (startedSrc === src) startedSrc = null;
      };
      src.start(ctx.currentTime);
    })();

    return () => {
      cancelled = true;
      if (startedSrc) {
        try {
          startedSrc.onended = null;
          startedSrc.stop();
        } catch {
          // already stopped
        }
        this.activeSfxSources.delete(startedSrc);
        startedSrc = null;
      }
    };
  }

  public stop(): void {
    this.playbackSeq++;
    this.clearActive(true);
    this.stopOneShotSfx();
  }

  private playSquelchChirp(
    ctx: AudioContext,
    dest: AudioNode,
    noiseBuffer: AudioBuffer | null,
    kind: 'open' | 'close'
  ): void {
    const { audioMuted, sfxVolume } = useSettingsStore.getState();
    if (audioMuted || (sfxVolume ?? 0.7) <= 0.01) return;
    if (ctx.state !== 'running') return;

    const now = ctx.currentTime;
    const vol = Math.min(1, sfxVolume ?? 0.7);

    // Crisp dual-tone tactical comms chirp
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    if (kind === 'open') {
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.setValueAtTime(1320, now + 0.045);
    } else {
      osc.frequency.setValueAtTime(1080, now);
      osc.frequency.setValueAtTime(680, now + 0.04);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.08 * vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(g);
    g.connect(dest);
    osc.start(now);
    osc.stop(now + 0.12);

    // Subtle filtered radio static burst
    if (noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1800;
      bp.Q.value = 2.2;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.035 * vol, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      noise.connect(bp);
      bp.connect(ng);
      ng.connect(dest);
      noise.start(now);
      noise.stop(now + 0.085);
    }
  }

  private putVoiceBuffer(url: string, decoded: AudioBuffer): void {
    if (this.bufferCache.has(url)) {
      this.bufferCache.delete(url);
    } else {
      while (this.bufferCache.size >= MAX_VOICE_BUFFER_CACHE) {
        const oldestKey = this.bufferCache.keys().next().value;
        if (oldestKey === undefined) break;
        this.bufferCache.delete(oldestKey);
      }
    }
    this.bufferCache.set(url, decoded);
  }

  private markFailedUrl(url: string): void {
    if (this.failedUrls.size >= MAX_VOICE_MISS_CACHE) {
      const oldest = this.failedUrls.values().next().value;
      if (oldest !== undefined) this.failedUrls.delete(oldest);
    }
    this.failedUrls.add(url);
  }

  private async loadVoiceBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer | null> {
    const cached = this.bufferCache.get(url);
    if (cached) {
      this.bufferCache.delete(url);
      this.bufferCache.set(url, cached);
      return cached;
    }
    if (this.failedUrls.has(url)) {
      return null;
    }
    const inflight = this.loadingBuffers.get(url);
    if (inflight) {
      return inflight;
    }

    const promise = (async () => {
      try {
        const res = await fetch(url);
        if (!res.ok) {
          this.markFailedUrl(url);
          return null;
        }
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        this.putVoiceBuffer(url, decoded);
        return decoded;
      } catch {
        this.markFailedUrl(url);
        return null;
      }
    })();

    this.loadingBuffers.set(url, promise);
    const result = await promise;
    this.loadingBuffers.delete(url);
    return result;
  }

  /**
   * Plays a voice clip (if available) with automatic SFX/BGM ducking and optional radio bandpass filter.
   * Falls back seamlessly to a radio-chirp + reading timer when audioPath is empty or missing.
   */
  public playVoiceLine(opts: PlayVoiceOptions): VoicePlaybackHandle {
    const { audioMuted, matchDialogueEnabled } = useSettingsStore.getState();
    // When match dialogue is disabled, suppress live in-match comms playback, chirps, and ducking immediately.
    if (opts.isMatchDialogue && !matchDialogueEnabled) {
      this.stop();
      let cancelled = false;
      if (opts.onComplete) {
        queueMicrotask(() => {
          if (!cancelled) opts.onComplete?.();
        });
      }
      return {
        estimatedDurationMs: 0,
        cancel: () => {
          cancelled = true;
        },
      };
    }

    const seq = ++this.playbackSeq;
    this.clearActive(false);

    const fallbackMs = estimateReadingDurationMs(opts.dialogueText, opts.fallbackDurationMs);
    const trimmedPath = resolveNarrativeMediaUrl(opts.audioPath);
    const duckDepth = opts.musicDuckDepth ?? (opts.isMatchDialogue ? 0.26 : 0.65);

    spAudio.unlock();
    const routing = spAudio.getAudioRouting();
    const shouldDuck = Boolean((trimmedPath && !audioMuted) || opts.isMatchDialogue);
    if (shouldDuck) {
      spAudio.setVoiceDucking(true, 0.38, duckDepth);
    } else {
      spAudio.setVoiceDucking(false);
    }

    const finish = () => {
      if (this.playbackSeq !== seq) return;
      if (routing && opts.radioFilter) {
        this.playSquelchChirp(routing.ctx, routing.masterGain, routing.noiseBuffer, 'close');
      }
      this.clearActive(true);
      opts.onComplete?.();
    };

    const startFallbackTimer = (ms: number) => {
      if (this.playbackSeq !== seq) return;
      if (routing && opts.radioFilter) {
        this.playSquelchChirp(routing.ctx, routing.masterGain, routing.noiseBuffer, 'open');
      }
      this.activeTimerId = window.setTimeout(finish, ms);
    };

    if (!trimmedPath || !routing || audioMuted) {
      startFallbackTimer(fallbackMs);
      return {
        estimatedDurationMs: fallbackMs,
        cancel: () => {
          if (this.playbackSeq === seq) {
            this.playbackSeq++;
            this.clearActive(true);
          }
        },
      };
    }

    // Attempt to fetch and decode .ogg / .opus voice clip
    void (async () => {
      const { ctx, masterGain, noiseBuffer } = routing;
      const buf = await this.loadVoiceBuffer(ctx, trimmedPath);
      if (this.playbackSeq !== seq) return;

      if (!buf || ctx.state !== 'running') {
        startFallbackTimer(fallbackMs);
        return;
      }

      if (opts.radioFilter) {
        this.playSquelchChirp(ctx, masterGain, noiseBuffer, 'open');
      }

      const src = ctx.createBufferSource();
      src.buffer = buf;

      const voiceGain = ctx.createGain();
      voiceGain.gain.value = 1.05;

      if (opts.radioFilter) {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 320;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3300;
        const midBoost = ctx.createBiquadFilter();
        midBoost.type = 'peaking';
        midBoost.frequency.value = 1550;
        midBoost.gain.value = 3.5;

        src.connect(hp);
        hp.connect(lp);
        lp.connect(midBoost);
        midBoost.connect(voiceGain);
      } else {
        src.connect(voiceGain);
      }
      voiceGain.connect(masterGain);

      this.activeSource = src;
      src.onended = () => {
        if (this.playbackSeq !== seq) return;
        // Brief 450ms visual tail after clip ends before dismissing HUD
        this.activeTimerId = window.setTimeout(finish, 450);
      };
      src.start(ctx.currentTime + (opts.radioFilter ? 0.05 : 0));
    })();

    return {
      estimatedDurationMs: fallbackMs,
      cancel: () => {
        if (this.playbackSeq === seq) {
          this.playbackSeq++;
          this.clearActive(true);
        }
      },
    };
  }
}

export const narrativeAudio = new NarrativeAudioController();
