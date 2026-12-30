// src/audio/engine/bgmController.ts
// Streaming dual-deck crossfading BGM engine backed by MinIO/server audio assets.
import { resolveNarrativeMediaUrl } from '@/utils/mediaUrl';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  isLegacyRemovedBgmKey,
} from '../bgmCatalog';
import type { AudioEngineHost, StreamingBgmDeck } from './audioTypes';

const BGM_CROSSFADE_SEC = 1.2;
const MAX_CUSTOM_BGM_BUFFER_CACHE = 2;

export class BgmController {
  private customBgmBuffers = new Map<string, AudioBuffer>();
  private customBgmLoading = new Map<string, Promise<AudioBuffer | null>>();
  private streamDecks: [StreamingBgmDeck, StreamingBgmDeck] | null = null;
  private activeStreamDeckIdx: 0 | 1 | null = null;
  private activeTrack: string | null = null;
  private desiredTrack: string | null = null;
  private bgmSessionActive = false;
  private bgmSessionId = 0;
  private bgmTransitionSeq = 0;
  private bgmTransitionInFlightTrack: string | null = null;
  private bgmBlockedTrack: string | null = null;
  private currentBgmSource: AudioBufferSourceNode | null = null;
  private currentBgmGain: GainNode | null = null;

  constructor(private readonly host: AudioEngineHost) {}

  public onContextResumed(): void {
    if (
      this.bgmSessionActive &&
      this.desiredTrack &&
      this.activeTrack !== this.desiredTrack &&
      this.bgmTransitionInFlightTrack !== this.desiredTrack
    ) {
      void this.transitionAnyBGM(this.desiredTrack);
    }
  }

  public onContextAlreadyRunning(): void {
    if (
      this.bgmSessionActive &&
      this.desiredTrack &&
      this.bgmBlockedTrack === this.desiredTrack &&
      !this.hasActiveBgm() &&
      this.bgmTransitionInFlightTrack !== this.desiredTrack
    ) {
      void this.transitionAnyBGM(this.desiredTrack);
    }
  }

  public getDesiredBGMTrack(): string | null {
    return this.bgmSessionActive ? this.desiredTrack : null;
  }

  public startBGM(track: string = BGM_TRACK_DEFAULT): number {
    const target = (track || BGM_TRACK_DEFAULT).trim() || BGM_TRACK_DEFAULT;
    if (target === BGM_TRACK_NONE || isLegacyRemovedBgmKey(target)) {
      this.stopBGM();
      return 0;
    }
    const sessionId = ++this.bgmSessionId;
    this.bgmSessionActive = true;
    this.desiredTrack = target;
    const ctx = this.host.ensureContext();
    if (!ctx) {
      this.bgmBlockedTrack = target;
      return sessionId;
    }

    if (ctx.state === 'running') {
      void this.transitionAnyBGM(target);
    } else {
      this.bgmBlockedTrack = target;
    }
    return sessionId;
  }

  public setBGMTrack(track: string): void {
    const target = (track || BGM_TRACK_DEFAULT).trim() || BGM_TRACK_DEFAULT;
    if (target === BGM_TRACK_NONE || isLegacyRemovedBgmKey(target)) {
      this.stopBGM();
      return;
    }
    if (!this.bgmSessionActive) return;
    this.desiredTrack = target;
    if (this.activeTrack === target && this.hasActiveBgm()) return;
    if (this.host.ctx && this.host.ctx.state === 'running') {
      void this.transitionAnyBGM(target);
    } else {
      this.bgmBlockedTrack = target;
    }
  }

  private hasActiveBgm(): boolean {
    return this.currentBgmSource !== null || this.activeStreamDeckIdx !== null;
  }

  private ensureStreamDecks(ctx: AudioContext): [StreamingBgmDeck, StreamingBgmDeck] | null {
    if (this.streamDecks) return this.streamDecks;
    if (!this.host.musicDuckGain || typeof Audio === 'undefined') return null;

    const createDeck = (): StreamingBgmDeck => {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.loop = true;
      el.preload = 'auto';
      const source = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      source.connect(gain);
      gain.connect(this.host.musicDuckGain!);
      return { el, source, gain, stopTimer: null, ownerSeq: 0 };
    };

    try {
      this.streamDecks = [createDeck(), createDeck()];
      return this.streamDecks;
    } catch {
      return null;
    }
  }

  private resetStreamDeck(deck: StreamingBgmDeck): void {
    if (deck.stopTimer !== null) {
      window.clearTimeout(deck.stopTimer);
      deck.stopTimer = null;
    }
    try {
      deck.el.pause();
      deck.el.removeAttribute('src');
      deck.el.load();
    } catch {
      // Ignore cleanup errors on detached elements
    }
  }

  private fadeOutActiveBgm(fadeSec: number): void {
    const ctx = this.host.ctx;
    const now = ctx ? ctx.currentTime : 0;

    if (this.currentBgmSource && this.currentBgmGain && ctx) {
      const oldSrc = this.currentBgmSource;
      const oldGain = this.currentBgmGain;
      this.host.anchorAudioParam(oldGain.gain, now, 0.0001);
      oldGain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
      try {
        oldSrc.stop(now + fadeSec + 0.05);
      } catch {
        // Already stopped
      }
    }
    this.currentBgmSource = null;
    this.currentBgmGain = null;

    if (this.activeStreamDeckIdx !== null && this.streamDecks) {
      const oldDeck = this.streamDecks[this.activeStreamDeckIdx];
      this.activeStreamDeckIdx = null;
      if (oldDeck.stopTimer !== null) {
        window.clearTimeout(oldDeck.stopTimer);
        oldDeck.stopTimer = null;
      }
      if (ctx) {
        this.host.anchorAudioParam(oldDeck.gain.gain, now, 0.0001);
        oldDeck.gain.gain.linearRampToValueAtTime(0.0001, now + fadeSec);
        oldDeck.stopTimer = window.setTimeout(() => {
          oldDeck.stopTimer = null;
          this.resetStreamDeck(oldDeck);
        }, Math.ceil((fadeSec + 0.08) * 1000));
      } else {
        this.resetStreamDeck(oldDeck);
      }
    }
  }

  private putCustomBgmBuffer(cacheKey: string, decoded: AudioBuffer): void {
    if (this.customBgmBuffers.has(cacheKey)) {
      this.customBgmBuffers.delete(cacheKey);
    } else {
      while (this.customBgmBuffers.size >= MAX_CUSTOM_BGM_BUFFER_CACHE) {
        const oldestKey = this.customBgmBuffers.keys().next().value;
        if (oldestKey === undefined) break;
        this.customBgmBuffers.delete(oldestKey);
      }
    }
    this.customBgmBuffers.set(cacheKey, decoded);
  }

  private async loadCustomBgmBuffer(
    cacheKey: string,
    directUrl?: string
  ): Promise<AudioBuffer | null> {
    const cached = this.customBgmBuffers.get(cacheKey);
    if (cached) {
      // Refresh LRU recency
      this.customBgmBuffers.delete(cacheKey);
      this.customBgmBuffers.set(cacheKey, cached);
      return cached;
    }
    if (this.customBgmLoading.has(cacheKey)) return this.customBgmLoading.get(cacheKey)!;

    const promise = (async () => {
      const ctx = this.host.ensureContext();
      if (!ctx) return null;
      const fetchUrl = directUrl ?? resolveNarrativeMediaUrl(cacheKey);
      if (!fetchUrl) return null;
      try {
        const res = await fetch(fetchUrl);
        if (!res.ok) return null;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        this.putCustomBgmBuffer(cacheKey, decoded);
        return decoded;
      } catch {
        return null;
      }
    })();

    this.customBgmLoading.set(cacheKey, promise);
    const result = await promise;
    this.customBgmLoading.delete(cacheKey);
    return result;
  }

  private async tryStartStreamingBgm(
    track: string,
    url: string,
    seq: number
  ): Promise<'started' | 'blocked' | 'aborted' | 'failed'> {
    if (!this.host.ctx || !this.host.musicDuckGain || this.host.ctx.state !== 'running') return 'blocked';
    const decks = this.ensureStreamDecks(this.host.ctx);
    if (!decks) return 'failed';

    const nextIdx: 0 | 1 = this.activeStreamDeckIdx === 0 ? 1 : 0;
    const deck = decks[nextIdx];
    const now = this.host.ctx.currentTime;

    deck.ownerSeq = seq;
    if (deck.stopTimer !== null) {
      window.clearTimeout(deck.stopTimer);
      deck.stopTimer = null;
    }

    try {
      deck.el.pause();
      deck.gain.gain.cancelScheduledValues(now);
      deck.gain.gain.setValueAtTime(0.0001, now);
      deck.el.src = url;
      deck.el.loop = true;
      deck.el.currentTime = 0;

      await deck.el.play();
    } catch (err) {
      if (seq !== this.bgmTransitionSeq) {
        if (deck.ownerSeq === seq) {
          this.resetStreamDeck(deck);
        }
        return 'aborted';
      }
      if (deck.ownerSeq === seq) {
        this.resetStreamDeck(deck);
      }
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return 'blocked';
      }
      return 'failed';
    }

    if (
      seq !== this.bgmTransitionSeq ||
      !this.bgmSessionActive ||
      this.desiredTrack !== track ||
      !this.host.ctx ||
      this.host.ctx.state !== 'running'
    ) {
      if (deck.ownerSeq === seq) {
        this.resetStreamDeck(deck);
      }
      return 'aborted';
    }

    this.fadeOutActiveBgm(BGM_CROSSFADE_SEC);

    const fadeStart = this.host.ctx.currentTime;
    deck.gain.gain.cancelScheduledValues(fadeStart);
    deck.gain.gain.setValueAtTime(0.0001, fadeStart);
    deck.gain.gain.linearRampToValueAtTime(1.0, fadeStart + BGM_CROSSFADE_SEC);

    this.activeStreamDeckIdx = nextIdx;
    this.activeTrack = track;
    return 'started';
  }

  private async transitionAnyBGM(track: string): Promise<void> {
    if (track === BGM_TRACK_NONE || isLegacyRemovedBgmKey(track)) {
      this.stopBGM();
      return;
    }
    if (this.activeTrack === track && this.hasActiveBgm()) return;
    if (this.bgmTransitionInFlightTrack === track && this.bgmSessionActive) return;

    const seq = ++this.bgmTransitionSeq;
    this.bgmTransitionInFlightTrack = track;
    this.bgmBlockedTrack = null;

    try {
      // Stream MinIO/server-hosted BGM tracks via HTMLAudioElement Range requests
      // to avoid full-file network bursts and ~34 MB/track decoded PCM RAM overhead.
      const streamUrl = resolveNarrativeMediaUrl(track);
      if (!streamUrl) {
        this.stopBGM();
        return;
      }

      const outcome = await this.tryStartStreamingBgm(track, streamUrl, seq);
      if (outcome === 'blocked') {
        if (seq === this.bgmTransitionSeq && this.bgmSessionActive && this.desiredTrack === track) {
          this.bgmBlockedTrack = track;
        }
        return;
      }
      if (outcome === 'started' || outcome === 'aborted') {
        return;
      }

      // Fallback to LRU-capped WebAudio buffer decode if streaming fails
      const buffer = await this.loadCustomBgmBuffer(track, streamUrl);
      if (seq !== this.bgmTransitionSeq || !buffer || !this.bgmSessionActive || this.desiredTrack !== track) {
        return;
      }
      if (!this.host.ctx || !this.host.musicDuckGain || this.host.ctx.state !== 'running') {
        this.bgmBlockedTrack = track;
        return;
      }
      if (this.activeTrack === track && this.hasActiveBgm()) return;

      const ctx = this.host.ctx;
      const now = ctx.currentTime;

      this.fadeOutActiveBgm(BGM_CROSSFADE_SEC);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const trackGain = ctx.createGain();
      trackGain.gain.setValueAtTime(0.0001, now);
      trackGain.gain.linearRampToValueAtTime(1.0, now + BGM_CROSSFADE_SEC);

      src.connect(trackGain);
      trackGain.connect(this.host.musicDuckGain);
      src.start(now);

      this.currentBgmSource = src;
      this.currentBgmGain = trackGain;
      this.activeTrack = track;
    } finally {
      if (this.bgmTransitionSeq === seq) {
        this.bgmTransitionInFlightTrack = null;
      }
    }
  }

  public stopBGM(expectedSessionId?: number): void {
    if (expectedSessionId !== undefined && this.bgmSessionId !== expectedSessionId) {
      return;
    }
    this.bgmTransitionSeq++;
    this.bgmTransitionInFlightTrack = null;
    this.bgmBlockedTrack = null;
    this.bgmSessionActive = false;
    this.desiredTrack = null;
    this.activeTrack = null;
    this.fadeOutActiveBgm(0.35);
  }

  // ============================================================================
  // 1. UI & TABLE ACTION SFX
  // ============================================================================

}
