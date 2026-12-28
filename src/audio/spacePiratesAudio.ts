// src/audio/spacePiratesAudio.ts
// Real-time WebAudio SFX synthesizer + streaming dual-deck crossfading BGM engine
// backed by MinIO/server-hosted audio assets. Respects persisted settingsStore volumes.
import { useSettingsStore } from '../config/settingsStore';
import { resolveNarrativeMediaUrl } from '../utils/mediaUrl';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  isLegacyRemovedBgmKey,
} from './bgmCatalog';
import { loadSfxBank, tryPlaySampledSfx } from './sfxBank';

export type UiSfxCue =
  | 'ui.hover'
  | 'ui.click'
  | 'ui.confirm'
  | 'ui.cancel'
  | 'ui.tab'
  | 'ui.toggle.on'
  | 'ui.toggle.off'
  | 'ui.modal.open'
  | 'ui.modal.close'
  | 'ui.error';

export type CombatSfxCue =
  | 'combat.laser'
  | 'combat.torpedo'
  | 'combat.railgun'
  | 'combat.cryo.launch'
  | 'combat.cryo.detonate'
  | 'combat.shield.hit'
  | 'combat.shield.break'
  | 'combat.explode'
  | 'combat.explode.capital'
  | 'combat.payout';

const BGM_CROSSFADE_SEC = 1.2;
const MAX_CUSTOM_BGM_BUFFER_CACHE = 2;

interface StreamingBgmDeck {
  el: HTMLAudioElement;
  source: MediaElementAudioSourceNode;
  gain: GainNode;
  stopTimer: number | null;
  ownerSeq: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

class SpacePiratesAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private sfxDuckGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private voiceDuckActive = false;

  // BGM streaming decks, LRU decode fallback cache & active looping nodes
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
  private resumePromise: Promise<void> | null = null;
  private currentBgmSource: AudioBufferSourceNode | null = null;
  private currentBgmGain: GainNode | null = null;

  // Per-event rate-limiting timestamps (ms) to keep hectic 4-player fights crisp & never muddy
  private lastTriggerMs = new Map<string, number>();

  // Continuous looping hum nodes for active raycast beams & persistent tactical fields (100ms gain ramps)
  private beamHumOsc: OscillatorNode | null = null;
  private beamHumGain: GainNode | null = null;
  private fieldHumOsc: OscillatorNode | null = null;
  private fieldHumGain: GainNode | null = null;

  private unlockListenerBound = false;
  private storeUnsubscribe: (() => void) | null = null;

  constructor() {
    this.bindSettingsSubscription();
    this.bindUnlockListeners();
  }

  private bindSettingsSubscription(): void {
    if (this.storeUnsubscribe || typeof window === 'undefined') return;
    this.storeUnsubscribe = useSettingsStore.subscribe(() => {
      this.syncVolumes();
    });
  }

  private bindUnlockListeners(): void {
    if (this.unlockListenerBound || typeof window === 'undefined') return;
    this.unlockListenerBound = true;

    const handleUserGesture = () => {
      this.unlock();
    };
    window.addEventListener('pointerdown', handleUserGesture, { passive: true });
    window.addEventListener('keydown', handleUserGesture, { passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -14;
      compressor.knee.value = 18;
      compressor.ratio.value = 6;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.15;

      const sfx = ctx.createGain();
      const sfxDuck = ctx.createGain();
      sfxDuck.gain.value = 1.0;
      const music = ctx.createGain();
      const duck = ctx.createGain();
      duck.gain.value = 1.0;

      sfx.connect(sfxDuck);
      sfxDuck.connect(compressor);
      compressor.connect(master);

      duck.connect(music);
      music.connect(master);

      master.connect(ctx.destination);

      this.masterGain = master;
      this.sfxGain = sfx;
      this.sfxDuckGain = sfxDuck;
      this.musicGain = music;
      this.musicDuckGain = duck;

      this.noiseBuffer = this.createNoiseBuffer(ctx, 1.6);
      this.syncVolumes();
    }
    return this.ctx;
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  public unlock(): void {
    void loadSfxBank(false);
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      if (!this.resumePromise) {
        this.resumePromise = ctx
          .resume()
          .then(() => {
            this.syncVolumes();
            if (
              this.bgmSessionActive &&
              this.desiredTrack &&
              this.activeTrack !== this.desiredTrack &&
              this.bgmTransitionInFlightTrack !== this.desiredTrack
            ) {
              void this.transitionAnyBGM(this.desiredTrack);
            }
          })
          .catch(() => {
            // Ignore if browser still requires another gesture
          })
          .finally(() => {
            this.resumePromise = null;
          });
      }
    } else if (
      this.bgmSessionActive &&
      this.desiredTrack &&
      this.bgmBlockedTrack === this.desiredTrack &&
      !this.hasActiveBgm() &&
      this.bgmTransitionInFlightTrack !== this.desiredTrack
    ) {
      void this.transitionAnyBGM(this.desiredTrack);
    }
  }

  public syncVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.musicGain) return;
    const { audioMuted, sfxVolume, musicVolume } = useSettingsStore.getState();
    const now = this.ctx.currentTime;
    const masterVal = audioMuted ? 0 : 1;
    this.masterGain.gain.setTargetAtTime(masterVal, now, 0.02);
    this.sfxGain.gain.setTargetAtTime(clamp(sfxVolume ?? 0.7, 0, 1), now, 0.02);
    this.musicGain.gain.setTargetAtTime(clamp(musicVolume ?? 0.35, 0, 1) * 0.65, now, 0.03);
  }

  private canPlaySfx(key: string, minGapMs: number): AudioContext | null {
    const { audioMuted, sfxVolume } = useSettingsStore.getState();
    if (audioMuted || (sfxVolume ?? 0.7) <= 0.001) return null;

    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return null;

    if (minGapMs > 0) {
      const nowMs = performance.now();
      const prev = this.lastTriggerMs.get(key) ?? 0;
      if (nowMs - prev < minGapMs) return null;
      this.lastTriggerMs.set(key, nowMs);
    }
    return ctx;
  }

  private connectToSfx(ctx: AudioContext, node: AudioNode, x?: number, arenaW?: number): void {
    if (!this.sfxGain) return;
    if (
      x !== undefined &&
      arenaW !== undefined &&
      arenaW > 0 &&
      typeof ctx.createStereoPanner === 'function'
    ) {
      const pan = clamp(((x / arenaW) * 2 - 1) * 0.65, -0.7, 0.7);
      const panner = ctx.createStereoPanner();
      panner.pan.value = pan;
      node.connect(panner);
      panner.connect(this.sfxGain);
      return;
    }
    node.connect(this.sfxGain);
  }

  private anchorAudioParam(param: AudioParam, now: number, minVal = 0): void {
    const current = Math.max(minVal, param.value);
    if (typeof param.cancelAndHoldAtTime === 'function') {
      param.cancelAndHoldAtTime(now);
      if (minVal > 0 && param.value < minVal) {
        param.setValueAtTime(minVal, now);
      }
      return;
    }
    param.cancelScheduledValues(now);
    param.setValueAtTime(current, now);
  }

  private duckMusic(depth: number, holdSec: number, releaseSec = 0.8): void {
    if (!this.ctx || !this.musicDuckGain || this.voiceDuckActive) return;
    const now = this.ctx.currentTime;
    const g = this.musicDuckGain.gain;
    this.anchorAudioParam(g, now);
    g.linearRampToValueAtTime(clamp(depth, 0.2, 1), now + 0.08);
    g.setValueAtTime(clamp(depth, 0.2, 1), now + 0.08 + holdSec);
    g.linearRampToValueAtTime(1.0, now + 0.08 + holdSec + releaseSec);
  }

  /**
   * Returns the shared WebAudio context & master gain for narrative voice routing.
   */
  public getAudioRouting(): { ctx: AudioContext; masterGain: GainNode; noiseBuffer: AudioBuffer | null } | null {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return null;
    return { ctx, masterGain: this.masterGain, noiseBuffer: this.noiseBuffer };
  }

  /**
   * Smoothly ducks combat SFX and BGM while narrative voice lines or comms barks are playing.
   */
  public setVoiceDucking(active: boolean, sfxDepth = 0.38, musicDepth = 0.26): void {
    this.voiceDuckActive = active;
    if (!this.ctx || !this.musicDuckGain || !this.sfxDuckGain) return;
    const now = this.ctx.currentTime;
    const mGain = this.musicDuckGain.gain;
    const sGain = this.sfxDuckGain.gain;
    this.anchorAudioParam(mGain, now);
    this.anchorAudioParam(sGain, now);
    if (active) {
      mGain.linearRampToValueAtTime(clamp(musicDepth, 0.1, 1), now + 0.08);
      sGain.linearRampToValueAtTime(clamp(sfxDepth, 0.15, 1), now + 0.08);
    } else {
      mGain.linearRampToValueAtTime(1.0, now + 0.35);
      sGain.linearRampToValueAtTime(1.0, now + 0.35);
    }
  }

  // ============================================================================
  // STREAMING DUAL-DECK CROSSFADING BGM ENGINE (MINIO / SERVER MEDIA)
  // ============================================================================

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
    const ctx = this.ensureContext();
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
    if (this.ctx && this.ctx.state === 'running') {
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
    if (!this.musicDuckGain || typeof Audio === 'undefined') return null;

    const createDeck = (): StreamingBgmDeck => {
      const el = new Audio();
      el.crossOrigin = 'anonymous';
      el.loop = true;
      el.preload = 'auto';
      const source = ctx.createMediaElementSource(el);
      const gain = ctx.createGain();
      gain.gain.value = 0.0001;
      source.connect(gain);
      gain.connect(this.musicDuckGain!);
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
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;

    if (this.currentBgmSource && this.currentBgmGain && ctx) {
      const oldSrc = this.currentBgmSource;
      const oldGain = this.currentBgmGain;
      this.anchorAudioParam(oldGain.gain, now, 0.0001);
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
        this.anchorAudioParam(oldDeck.gain.gain, now, 0.0001);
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
      const ctx = this.ensureContext();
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
    if (!this.ctx || !this.musicDuckGain || this.ctx.state !== 'running') return 'blocked';
    const decks = this.ensureStreamDecks(this.ctx);
    if (!decks) return 'failed';

    const nextIdx: 0 | 1 = this.activeStreamDeckIdx === 0 ? 1 : 0;
    const deck = decks[nextIdx];
    const now = this.ctx.currentTime;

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
      !this.ctx ||
      this.ctx.state !== 'running'
    ) {
      if (deck.ownerSeq === seq) {
        this.resetStreamDeck(deck);
      }
      return 'aborted';
    }

    this.fadeOutActiveBgm(BGM_CROSSFADE_SEC);

    const fadeStart = this.ctx.currentTime;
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
      if (!this.ctx || !this.musicDuckGain || this.ctx.state !== 'running') {
        this.bgmBlockedTrack = track;
        return;
      }
      if (this.activeTrack === track && this.hasActiveBgm()) return;

      const ctx = this.ctx;
      const now = ctx.currentTime;

      this.fadeOutActiveBgm(BGM_CROSSFADE_SEC);

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;

      const trackGain = ctx.createGain();
      trackGain.gain.setValueAtTime(0.0001, now);
      trackGain.gain.linearRampToValueAtTime(1.0, now + BGM_CROSSFADE_SEC);

      src.connect(trackGain);
      trackGain.connect(this.musicDuckGain);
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

  public playSeatJoin(): void {
    const ctx = this.canPlaySfx('seat_join', 120);
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const t = now + i * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === notes.length - 1 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
      osc.connect(gain);
      this.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playSeatLeave(): void {
    const ctx = this.canPlaySfx('seat_leave', 120);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.28);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.28);

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

    osc.connect(filter);
    filter.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playBetChange(multiplier: number): void {
    const ctx = this.canPlaySfx('bet_change', 40);
    if (!ctx) return;
    const now = ctx.currentTime;
    const tier = clamp(Math.log2(Math.max(1, multiplier)), 0, 5);
    const baseFreq = 480 + tier * 115;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.42, now + 0.065);

    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);

    osc.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playDeployUnit(weightClass: number, multiplier: number): void {
    const ctx = this.canPlaySfx('deploy_unit', 55);
    if (!ctx) return;
    const now = ctx.currentTime;
    const w = clamp(weightClass, 1, 5);

    // 1. Sub-bass warp impulse scaled by hull weight (1W crisp -> 5W heavy capital thump)
    const sub = ctx.createOscillator();
    const subGain = ctx.createGain();
    sub.type = 'sine';
    const startHz = 210 - w * 24;
    const endHz = Math.max(36, 92 - w * 11);
    const dur = 0.14 + w * 0.035;
    sub.frequency.setValueAtTime(startHz, now);
    sub.frequency.exponentialRampToValueAtTime(endHz, now + dur);

    subGain.gain.setValueAtTime(0.16 + w * 0.025, now);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    sub.connect(subGain);
    this.connectToSfx(ctx, subGain);
    sub.start(now);
    sub.stop(now + dur + 0.02);

    // 2. Bay launch thruster whoosh
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.8;
      bp.frequency.setValueAtTime(260, now);
      bp.frequency.exponentialRampToValueAtTime(1100 - w * 90, now + dur * 0.85);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.001, now);
      nGain.gain.linearRampToValueAtTime(0.1, now + 0.025);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      noise.connect(bp);
      bp.connect(nGain);
      this.connectToSfx(ctx, nGain);
      noise.start(now);
      noise.stop(now + dur + 0.02);
    }

    // 3. High-roller harmonic shimmer for 5x+ wagers
    if (multiplier >= 5) {
      const chim = ctx.createOscillator();
      const cGain = ctx.createGain();
      chim.type = 'triangle';
      const pitch = multiplier >= 25 ? 1174.66 : multiplier >= 10 ? 987.77 : 880;
      chim.frequency.setValueAtTime(pitch, now + 0.02);
      chim.frequency.exponentialRampToValueAtTime(pitch * 1.25, now + 0.17);
      cGain.gain.setValueAtTime(0.075, now + 0.02);
      cGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      chim.connect(cGain);
      this.connectToSfx(ctx, cGain);
      chim.start(now + 0.02);
      chim.stop(now + 0.21);
    }
  }

  // ============================================================================
  // 2. WEAPON & COMBAT SFX
  // ============================================================================

  public playWeaponLaser(
    x: number,
    arenaW: number,
    betMultiplier: number,
    isHouse: boolean
  ): void {
    const ctx = this.canPlaySfx(isHouse ? 'weapon_laser_house' : 'weapon_laser', isHouse ? 65 : 38);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(
        ctx,
        'combat.laser',
        (n) => this.connectToSfx(ctx, n, x, arenaW),
        isHouse ? 0.72 : 0.95
      )
    ) {
      return;
    }
    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;
    const multScale = isHouse ? 0.72 : 1 + Math.min(0.28, Math.log2(Math.max(1, betMultiplier)) * 0.06);

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = isHouse ? 'sawtooth' : 'triangle';
    const startHz = (isHouse ? 640 : 980) * jitter * (betMultiplier >= 10 ? 0.88 : 1);
    const endHz = (isHouse ? 190 : 270) * jitter;
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.085);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isHouse ? 1500 : 2800, now);

    gain.gain.setValueAtTime(0.085 * multScale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

    osc.connect(filter);
    filter.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.105);
  }

  public playWeaponTorpedo(x: number, arenaW: number, betMultiplier: number): void {
    const ctx = this.canPlaySfx('weapon_torpedo', 70);
    if (!ctx) return;
    if (tryPlaySampledSfx(ctx, 'combat.torpedo', (n) => this.connectToSfx(ctx, n, x, arenaW))) {
      return;
    }
    const now = ctx.currentTime;
    const boost = 1 + Math.min(0.25, Math.log2(Math.max(1, betMultiplier)) * 0.05);

    // Launch tube thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.18);
    gain.gain.setValueAtTime(0.15 * boost, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    osc.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.21);

    // Thruster hiss
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.16);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.075 * boost, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      noise.connect(bp);
      bp.connect(nGain);
      this.connectToSfx(ctx, nGain, x, arenaW);
      noise.start(now);
      noise.stop(now + 0.19);
    }
  }

  public playWeaponRailgun(x: number, arenaW: number, isBoss: boolean): void {
    const ctx = this.canPlaySfx('weapon_railgun', 85);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(
        ctx,
        'combat.railgun',
        (n) => this.connectToSfx(ctx, n, x, arenaW),
        isBoss ? 1.2 : 1.0
      )
    ) {
      return;
    }
    const now = ctx.currentTime;
    const scale = isBoss ? 1.25 : 1.0;

    // High-energy magnetic crack
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(isBoss ? 1150 : 1550, now);
    osc.frequency.exponentialRampToValueAtTime(isBoss ? 72 : 115, now + 0.22);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3400, now);
    lp.frequency.exponentialRampToValueAtTime(420, now + 0.22);

    gain.gain.setValueAtTime(0.14 * scale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    osc.connect(lp);
    lp.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.26);

    // Sub punch
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(125, now);
    sub.frequency.exponentialRampToValueAtTime(38, now + 0.2);
    sGain.gain.setValueAtTime(0.16 * scale, now);
    sGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.21);
    sub.connect(sGain);
    this.connectToSfx(ctx, sGain, x, arenaW);
    sub.start(now);
    sub.stop(now + 0.23);
  }

  public playWeaponCryoLaunch(x: number, arenaW: number): void {
    const ctx = this.canPlaySfx('weapon_cryo', 80);
    if (!ctx) return;
    if (tryPlaySampledSfx(ctx, 'combat.cryo.launch', (n) => this.connectToSfx(ctx, n, x, arenaW))) {
      return;
    }
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(490, now);
    osc.frequency.exponentialRampToValueAtTime(185, now + 0.14);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.16);

    const glint = ctx.createOscillator();
    const gGain = ctx.createGain();
    glint.type = 'triangle';
    glint.frequency.setValueAtTime(1760, now);
    glint.frequency.exponentialRampToValueAtTime(2200, now + 0.08);
    gGain.gain.setValueAtTime(0.045, now);
    gGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    glint.connect(gGain);
    this.connectToSfx(ctx, gGain, x, arenaW);
    glint.start(now);
    glint.stop(now + 0.1);
  }

  public playCryoDetonate(x: number, arenaW: number): void {
    const ctx = this.canPlaySfx('cryo_detonate', 75);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(ctx, 'combat.cryo.detonate', (n) => this.connectToSfx(ctx, n, x, arenaW))
    ) {
      return;
    }
    const now = ctx.currentTime;

    // Frosted burst noise
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.Q.value = 2.4;
      hp.frequency.setValueAtTime(3600, now);
      hp.frequency.exponentialRampToValueAtTime(900, now + 0.36);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.14, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

      noise.connect(hp);
      hp.connect(nGain);
      this.connectToSfx(ctx, nGain, x, arenaW);
      noise.start(now);
      noise.stop(now + 0.4);
    }

    // Crystalline frost shimmer chord
    [1318.5, 1975.5, 2637.0].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.015);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.88, now + 0.42);
      gain.gain.setValueAtTime(0.055, now + idx * 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
      osc.connect(gain);
      this.connectToSfx(ctx, gain, x, arenaW);
      osc.start(now + idx * 0.015);
      osc.stop(now + 0.46);
    });
  }

  public playShieldHit(x: number, arenaW: number): void {
    const ctx = this.canPlaySfx('shield_hit', 110);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(ctx, 'combat.shield.hit', (n) => this.connectToSfx(ctx, n, x, arenaW), 0.7)
    ) {
      return;
    }
    const now = ctx.currentTime;
    const jitter = 0.9 + Math.random() * 0.25;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1480 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(840 * jitter, now + 0.065);

    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

    osc.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playShieldBreak(x: number, arenaW: number): void {
    const ctx = this.canPlaySfx('shield_break', 120);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(ctx, 'combat.shield.break', (n) => this.connectToSfx(ctx, n, x, arenaW))
    ) {
      return;
    }
    const now = ctx.currentTime;

    // Electric power-down sweep
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1260, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.22);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.22);
    bp.Q.value = 1.8;

    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    osc.connect(bp);
    bp.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.26);

    // Crystalline shatter burst
    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2800;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.09, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      n.connect(hp);
      hp.connect(ng);
      this.connectToSfx(ctx, ng, x, arenaW);
      n.start(now);
      n.stop(now + 0.18);
    }
  }

  // ============================================================================
  // 3. EXPLOSIONS & CASINO PAYOUT SFX
  // ============================================================================

  public playShipExplode(
    x: number,
    arenaW: number,
    size: number,
    isHouse: boolean,
    isBoss: boolean
  ): void {
    const ctx = this.canPlaySfx('ship_explode', isBoss ? 0 : 60);
    if (!ctx) return;
    const cueKey = isBoss ? 'combat.explode.capital' : 'combat.explode';
    if (
      tryPlaySampledSfx(
        ctx,
        cueKey,
        (n) => this.connectToSfx(ctx, n, x, arenaW),
        isBoss ? 1.35 : isHouse ? 0.95 : 0.75
      )
    ) {
      return;
    }
    const now = ctx.currentTime;
    const scale = isBoss ? 1.85 : clamp(size / 58, 0.7, 1.45);
    const dur = 0.26 * scale;
    const vol = isBoss ? 0.3 : isHouse ? 0.16 * Math.min(1.3, scale) : 0.095;

    // Low-pass filtered explosion roar
    if (this.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBoss ? 1400 : 1100, now);
      lp.frequency.exponentialRampToValueAtTime(110, now + dur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      noise.connect(lp);
      lp.connect(nGain);
      this.connectToSfx(ctx, nGain, x, arenaW);
      noise.start(now);
      noise.stop(now + dur + 0.03);
    }

    // Sub-bass shockwave boom
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(isBoss ? 115 : 135, now);
    sub.frequency.exponentialRampToValueAtTime(isBoss ? 26 : 36, now + dur * 0.9);
    sGain.gain.setValueAtTime(vol * 1.15, now);
    sGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    sub.connect(sGain);
    this.connectToSfx(ctx, sGain, x, arenaW);
    sub.start(now);
    sub.stop(now + dur + 0.03);
  }

  public playPayoutWin(
    payoutCents: number,
    multiplier: number,
    isOwnSeat: boolean,
    x: number,
    arenaW: number
  ): void {
    const ctx = this.canPlaySfx(isOwnSeat ? 'payout_own' : 'payout_other', isOwnSeat ? 0 : 95);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(
        ctx,
        'combat.payout',
        (n) => this.connectToSfx(ctx, n, x, arenaW),
        isOwnSeat ? 1.0 : 0.55
      )
    ) {
      return;
    }
    const now = ctx.currentTime;

    if (!isOwnSeat) {
      // Subtle ambient coin ping for table-mates' kills
      const notes = [880, 1174.66];
      notes.forEach((f, i) => {
        const t = now + i * 0.045;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t);
        g.gain.setValueAtTime(0.042, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
        osc.connect(g);
        this.connectToSfx(ctx, g, x, arenaW);
        osc.start(t);
        osc.stop(t + 0.16);
      });
      return;
    }

    const isBigWin = payoutCents >= 250 || multiplier >= 10;
    const notes = isBigWin
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0]
      : [659.25, 830.61, 987.77, 1318.5];
    const spacing = isBigWin ? 0.05 : 0.048;

    notes.forEach((freq, i) => {
      const t = now + i * spacing;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const peak = isBigWin ? 0.16 : 0.13;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (isBigWin ? 0.34 : 0.22));

      osc.connect(gain);
      this.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + (isBigWin ? 0.36 : 0.24));
    });
  }

  // ============================================================================
  // 4. BOSS EVENT LIFECYCLE SFX
  // ============================================================================

  public playBossSpawn(): void {
    const ctx = this.canPlaySfx('boss_spawn', 800);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.duckMusic(0.45, 1.3, 0.9);

    // Deep sci-fi warning klaxon (2 ominous horn blasts)
    [0, 0.42].forEach((offset) => {
      const t = now + offset;
      [110, 164.81].forEach((freq) => {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.linearRampToValueAtTime(freq * 0.94, t + 0.32);

        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(720, t);
        lp.frequency.exponentialRampToValueAtTime(260, t + 0.32);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.14, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);

        osc.connect(lp);
        lp.connect(gain);
        this.connectToSfx(ctx, gain);
        osc.start(t);
        osc.stop(t + 0.38);
      });
    });

    // Cinematic sub-bass warp-in drop
    const sub = ctx.createOscillator();
    const sGain = ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(98, now + 0.15);
    sub.frequency.exponentialRampToValueAtTime(28, now + 1.05);
    sGain.gain.setValueAtTime(0.24, now + 0.15);
    sGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
    sub.connect(sGain);
    this.connectToSfx(ctx, sGain);
    sub.start(now + 0.15);
    sub.stop(now + 1.15);
  }

  public playBossCountdownTick(secondsLeft: number): void {
    const ctx = this.canPlaySfx('boss_tick', 750);
    if (!ctx) return;
    const now = ctx.currentTime;
    const urgent = secondsLeft <= 5;
    const freq = urgent ? 1174.66 : 880;
    const pulses = urgent ? [0, 0.11] : [0];

    pulses.forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(urgent ? 0.09 : 0.055, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      osc.connect(gain);
      this.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + 0.09);
    });
  }

  public playBossJackpot(isOwnSeat: boolean): void {
    const ctx = this.canPlaySfx('boss_jackpot', 500);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.duckMusic(0.38, 1.8, 1.0);

    // Triumphant arcade jackpot fanfare (C5 - E5 - G5 - C6 - E6 - G6 + shimmering chord)
    const melody = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0];
    const peak = isOwnSeat ? 0.18 : 0.12;
    melody.forEach((freq, i) => {
      const t = now + 0.08 + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i >= melody.length - 2 ? 'sawtooth' : 'triangle';

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(3200, t);

      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (i === melody.length - 1 ? 0.95 : 0.35));

      osc.connect(lp);
      lp.connect(gain);
      this.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + (i === melody.length - 1 ? 1.0 : 0.38));
    });
  }

  public playBossEscaped(): void {
    const ctx = this.canPlaySfx('boss_escaped', 500);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.duckMusic(0.6, 0.7, 0.6);

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.75);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.75);

    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.78);

    osc.connect(lp);
    lp.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.82);
  }

  public playWeaponRotary(x: number, arenaW: number, isEnemy = false): void {
    const ctx = this.canPlaySfx(isEnemy ? 'rotary_enemy' : 'rotary_ally', 55);
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = 0.92 + Math.random() * 0.16;
    const baseFreq = (isEnemy ? 210 : 265) * jitter;

    // Punchy ballistic autocannon thump + crisp metallic transient
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.048);

    gain.gain.setValueAtTime(isEnemy ? 0.055 : 0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.052);
    osc.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.058);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650 * jitter, now);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(isEnemy ? 0.032 : 0.048, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
      n.connect(bp);
      bp.connect(ng);
      this.connectToSfx(ctx, ng, x, arenaW);
      n.start(now);
      n.stop(now + 0.042);
    }
  }

  public playBaseUnderAttackAlarm(x: number, arenaW: number): void {
    const ctx = this.canPlaySfx('base_under_attack', 2400);
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.15].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(620, t);
      osc.frequency.linearRampToValueAtTime(460, t + 0.11);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1500, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.085, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.125);
      osc.connect(lp);
      lp.connect(gain);
      this.connectToSfx(ctx, gain, x, arenaW);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  public playCargoStolenWarning(x: number, arenaW: number): void {
    const ctx = this.canPlaySfx('cargo_stolen_warn', 700);
    if (!ctx) return;
    const now = ctx.currentTime;
    [520, 390, 290].forEach((freq, i) => {
      const t = now + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      osc.connect(gain);
      this.connectToSfx(ctx, gain, x, arenaW);
      osc.start(t);
      osc.stop(t + 0.11);
    });
  }

  public playMatchDefeat(): void {
    const ctx = this.canPlaySfx('match_defeat', 500);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.duckMusic(0.45, 1.4, 0.8);
    // Somber descending minor cadence (D4 -> C4 -> Bb3 -> A3)
    const notes = [293.66, 261.63, 233.08, 220.0];
    notes.forEach((freq, i) => {
      const t = now + 0.05 + i * 0.16;
      const isLast = i === notes.length - 1;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = isLast ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      if (isLast) {
        osc.frequency.linearRampToValueAtTime(freq * 0.96, t + 0.7);
      }
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1100, t);
      lp.frequency.exponentialRampToValueAtTime(320, t + (isLast ? 0.72 : 0.24));
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(isLast ? 0.13 : 0.1, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + (isLast ? 0.78 : 0.26));
      osc.connect(lp);
      lp.connect(gain);
      this.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + (isLast ? 0.82 : 0.28));
    });
  }

  // ============================================================================
  // 4. GLOBAL TACTICAL UI SFX SUITE (DELEGATED DOM + SEMANTIC CUE DISPATCHER)
  // ============================================================================

  public playUiCue(cue: UiSfxCue): void {
    const minGap = cue === 'ui.hover' ? 50 : cue.startsWith('ui.modal') ? 120 : 40;
    const ctx = this.canPlaySfx(`ui_cue_${cue}`, minGap);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(
        ctx,
        cue,
        (n) => this.connectToSfx(ctx, n),
        cue === 'ui.hover' ? 0.35 : 0.75
      )
    ) {
      return;
    }
    switch (cue) {
      case 'ui.hover':
        this.playUiHover();
        break;
      case 'ui.click':
        this.playUiClick();
        break;
      case 'ui.confirm':
        this.playUiConfirm();
        break;
      case 'ui.cancel':
        this.playUiCancel();
        break;
      case 'ui.tab':
        this.playUiTab();
        break;
      case 'ui.toggle.on':
        this.playUiToggle(true);
        break;
      case 'ui.toggle.off':
        this.playUiToggle(false);
        break;
      case 'ui.modal.open':
        this.playUiModalOpen();
        break;
      case 'ui.modal.close':
        this.playUiModalClose();
        break;
      case 'ui.error':
        this.playUiError();
        break;
    }
  }

  public playUiHover(): void {
    const ctx = this.canPlaySfx('ui_hover', 50);
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = 0.97 + Math.random() * 0.06;

    const osc = ctx.createOscillator();
    const hp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1680 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(2120 * jitter, now + 0.018);

    hp.type = 'highpass';
    hp.frequency.value = 1100;

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.022, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);

    osc.connect(hp);
    hp.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.024);
  }

  public playUiClick(): void {
    const ctx = this.canPlaySfx('ui_click', 35);
    if (!ctx) return;
    const now = ctx.currentTime;
    const jitter = 0.96 + Math.random() * 0.08;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640 * jitter, now);
    osc.frequency.exponentialRampToValueAtTime(250 * jitter, now + 0.036);

    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);

    osc.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.045);

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2600;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.028, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
      n.connect(hp);
      hp.connect(ng);
      this.connectToSfx(ctx, ng);
      n.start(now);
      n.stop(now + 0.018);
    }
  }

  public playUiConfirm(): void {
    const ctx = this.canPlaySfx('ui_confirm', 70);
    if (!ctx) return;
    const now = ctx.currentTime;
    [659.25, 987.77].forEach((freq, i) => {
      const t = now + i * 0.048;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.11);
      osc.connect(gain);
      this.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  public playUiCancel(): void {
    const ctx = this.canPlaySfx('ui_cancel', 70);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(510, now);
    osc.frequency.exponentialRampToValueAtTime(260, now + 0.085);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playUiTab(): void {
    const ctx = this.canPlaySfx('ui_tab', 55);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.046);
    bp.type = 'bandpass';
    bp.frequency.value = 1200;
    bp.Q.value = 1.4;
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    osc.connect(bp);
    bp.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playUiToggle(on: boolean): void {
    const ctx = this.canPlaySfx('ui_toggle', 55);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(on ? 500 : 760, now);
    osc.frequency.exponentialRampToValueAtTime(on ? 860 : 410, now + 0.055);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playUiModalOpen(): void {
    const ctx = this.canPlaySfx('ui_modal_open', 120);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.095);
    lp.type = 'lowpass';
    lp.frequency.value = 1800;
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.052, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    osc.connect(lp);
    lp.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playUiModalClose(): void {
    const ctx = this.canPlaySfx('ui_modal_close', 120);
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.09);
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    gain.gain.setValueAtTime(0.048, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(lp);
    lp.connect(gain);
    this.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  // --- EVENT-DRIVEN COMBAT IMPACT SFX & CONTINUOUS BEAM/FIELD HUMS (100ms RAMPS) ---

  public playImpactKinetic(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.canPlaySfx('fx_kinetic', 40);
    if (!ctx) return;
    const now = ctx.currentTime;
    const gScale = clamp(gainScale, 0.08, 1.0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1150 + Math.random() * 450, now);
    osc.frequency.exponentialRampToValueAtTime(280, now + 0.045);
    gain.gain.setValueAtTime(0.055 * gScale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    osc.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playImpactThermal(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.canPlaySfx('fx_thermal', 55);
    if (!ctx) return;
    const now = ctx.currentTime;
    const gScale = clamp(gainScale, 0.08, 1.0);
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.085);
    lp.type = 'lowpass';
    lp.frequency.value = 1200;
    gain.gain.setValueAtTime(0.055 * gScale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    osc.connect(lp);
    lp.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playImpactEmp(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.canPlaySfx('fx_emp', 70);
    if (!ctx) return;
    const now = ctx.currentTime;
    const gScale = clamp(gainScale, 0.08, 1.0);
    const osc = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1400, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.14);
    bp.type = 'bandpass';
    bp.frequency.value = 950;
    bp.Q.value = 3.2;
    gain.gain.setValueAtTime(0.08 * gScale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    osc.connect(bp);
    bp.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playImpactFlak(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.canPlaySfx('fx_flak', 70);
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const gScale = clamp(gainScale, 0.08, 1.0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 1.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11 * gScale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    src.connect(bp);
    bp.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    src.start(now);
    src.stop(now + 0.15);
  }

  public playImpactTorpedoDetonate(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.canPlaySfx('fx_torp_det', 100);
    if (!ctx) return;
    const now = ctx.currentTime;
    const gScale = clamp(gainScale, 0.1, 1.0);
    // Sub punch + lowpass blast noise
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.28);
    oscGain.gain.setValueAtTime(0.18 * gScale, now);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
    osc.connect(oscGain);
    this.connectToSfx(ctx, oscGain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.32);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 0.28);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.15 * gScale, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      src.connect(lp);
      lp.connect(nGain);
      this.connectToSfx(ctx, nGain, x, arenaW);
      src.start(now);
      src.stop(now + 0.32);
    }
  }

  public playFieldDeploy(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.canPlaySfx('fx_field_deploy', 90);
    if (!ctx) return;
    const now = ctx.currentTime;
    const gScale = clamp(gainScale, 0.1, 1.0);
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.18);
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    gain.gain.setValueAtTime(0.08 * gScale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    osc.connect(lp);
    lp.connect(gain);
    this.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  /**
   * Starts/stops continuous looping hums for active raycast beams and persistent tactical fields
   * with smooth 100ms gain ramps so audio never clicks or lingers after match reset.
   */
  public syncContinuousHums(
    beamActive: boolean,
    beamGain: number,
    fieldActive: boolean,
    fieldGain: number
  ): void {
    const { audioMuted, sfxVolume } = useSettingsStore.getState();
    const muted = audioMuted || (sfxVolume ?? 0.7) <= 0.001;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || !this.sfxGain) {
      return;
    }
    const now = ctx.currentTime;
    const rampSec = 0.1;

    // 1. Active Raycast Beam hum (filtered 165Hz sawtooth)
    const wantBeam = !muted && beamActive && beamGain > 0.01;
    if (wantBeam) {
      if (!this.beamHumOsc || !this.beamHumGain) {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.value = 165;
        lp.type = 'lowpass';
        lp.frequency.value = 520;
        gain.gain.setValueAtTime(0.0001, now);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        this.beamHumOsc = osc;
        this.beamHumGain = gain;
      }
      this.anchorAudioParam(this.beamHumGain.gain, now, 0.0001);
      this.beamHumGain.gain.linearRampToValueAtTime(clamp(beamGain, 0.01, 1.0) * 0.055, now + rampSec);
    } else if (this.beamHumGain) {
      this.anchorAudioParam(this.beamHumGain.gain, now, 0.0001);
      this.beamHumGain.gain.linearRampToValueAtTime(0.0001, now + rampSec);
    }

    // 2. Active Tactical Field ambient hum (filtered 92Hz triangle)
    const wantField = !muted && fieldActive && fieldGain > 0.01;
    if (wantField) {
      if (!this.fieldHumOsc || !this.fieldHumGain) {
        const osc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = 92;
        lp.type = 'lowpass';
        lp.frequency.value = 340;
        gain.gain.setValueAtTime(0.0001, now);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(this.sfxGain);
        osc.start(now);
        this.fieldHumOsc = osc;
        this.fieldHumGain = gain;
      }
      this.anchorAudioParam(this.fieldHumGain.gain, now, 0.0001);
      this.fieldHumGain.gain.linearRampToValueAtTime(clamp(fieldGain, 0.01, 1.0) * 0.042, now + rampSec);
    } else if (this.fieldHumGain) {
      this.anchorAudioParam(this.fieldHumGain.gain, now, 0.0001);
      this.fieldHumGain.gain.linearRampToValueAtTime(0.0001, now + rampSec);
    }
  }

  public stopContinuousHums(): void {
    const ctx = this.ctx;
    const now = ctx ? ctx.currentTime : 0;
    if (this.beamHumOsc) {
      try {
        if (this.beamHumGain && ctx) {
          this.anchorAudioParam(this.beamHumGain.gain, now, 0.0001);
          this.beamHumGain.gain.linearRampToValueAtTime(0.0001, now + 0.1);
        }
        this.beamHumOsc.stop(now + 0.12);
      } catch {
        // already stopped
      }
      this.beamHumOsc = null;
      this.beamHumGain = null;
    }
    if (this.fieldHumOsc) {
      try {
        if (this.fieldHumGain && ctx) {
          this.anchorAudioParam(this.fieldHumGain.gain, now, 0.0001);
          this.fieldHumGain.gain.linearRampToValueAtTime(0.0001, now + 0.1);
        }
        this.fieldHumOsc.stop(now + 0.12);
      } catch {
        // already stopped
      }
      this.fieldHumOsc = null;
      this.fieldHumGain = null;
    }
  }

  public playUiError(): void {
    const ctx = this.canPlaySfx('ui_error', 130);
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.065].forEach((offset) => {
      const t = now + offset;
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(185, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.045);
      lp.type = 'lowpass';
      lp.frequency.value = 460;
      gain.gain.setValueAtTime(0.065, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      osc.connect(lp);
      lp.connect(gain);
      this.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + 0.055);
    });
  }
}

export const spAudio = new SpacePiratesAudioEngine();
