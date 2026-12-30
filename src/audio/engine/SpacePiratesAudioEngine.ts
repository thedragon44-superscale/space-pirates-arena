// src/audio/engine/SpacePiratesAudioEngine.ts
// Core WebAudio routing, gain/ducking graph, unlock lifecycle, and unified public facade
// delegating BGM streaming, UI/table SFX, combat SFX, and match events/impacts to focused modules.
import { useSettingsStore } from '@/config/settingsStore';
import { clamp } from '@/utils/colorUtils';
import { BGM_TRACK_DEFAULT } from '../bgmCatalog';
import { loadSfxBank } from '../sfxBank';
import type { AudioEngineHost, CombatSfxCue, UiSfxCue } from './audioTypes';
import { BgmController } from './bgmController';
import { CombatSfxSynthesizer } from './combatSfx';
import { MatchEventsSfxSynthesizer } from './matchEventsSfx';
import { UiSfxSynthesizer } from './uiSfx';

export type { CombatSfxCue, UiSfxCue };

class SpacePiratesAudioEngine implements AudioEngineHost {
  private _ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private _sfxGain: GainNode | null = null;
  private sfxDuckGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private _musicDuckGain: GainNode | null = null;
  private _noiseBuffer: AudioBuffer | null = null;
  private voiceDuckActive = false;

  private resumePromise: Promise<void> | null = null;
  private lastTriggerMs = new Map<string, number>();

  private unlockListenerBound = false;
  private storeUnsubscribe: (() => void) | null = null;

  private readonly bgm: BgmController;
  private readonly ui: UiSfxSynthesizer;
  private readonly combat: CombatSfxSynthesizer;
  private readonly matchEvents: MatchEventsSfxSynthesizer;

  constructor() {
    this.bgm = new BgmController(this);
    this.ui = new UiSfxSynthesizer(this);
    this.combat = new CombatSfxSynthesizer(this);
    this.matchEvents = new MatchEventsSfxSynthesizer(this);
    this.bindSettingsSubscription();
    this.bindUnlockListeners();
  }

  public get ctx(): AudioContext | null {
    return this._ctx;
  }

  public get noiseBuffer(): AudioBuffer | null {
    return this._noiseBuffer;
  }

  public get sfxGain(): GainNode | null {
    return this._sfxGain;
  }

  public get musicDuckGain(): GainNode | null {
    return this._musicDuckGain;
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

  public ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this._ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      const ctx = new AudioCtx();
      this._ctx = ctx;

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
      this._sfxGain = sfx;
      this.sfxDuckGain = sfxDuck;
      this.musicGain = music;
      this._musicDuckGain = duck;

      this._noiseBuffer = this.createNoiseBuffer(ctx, 1.6);
      this.syncVolumes();
    }
    return this._ctx;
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
            this.bgm.onContextResumed();
          })
          .catch(() => {
            // Ignore if browser still requires another gesture
          })
          .finally(() => {
            this.resumePromise = null;
          });
      }
    } else {
      this.bgm.onContextAlreadyRunning();
    }
  }

  public syncVolumes(): void {
    if (!this._ctx || !this.masterGain || !this._sfxGain || !this.musicGain) return;
    const { audioMuted, sfxVolume, musicVolume } = useSettingsStore.getState();
    const now = this._ctx.currentTime;
    const masterVal = audioMuted ? 0 : 1;
    this.masterGain.gain.setTargetAtTime(masterVal, now, 0.02);
    this._sfxGain.gain.setTargetAtTime(clamp(sfxVolume ?? 0.7, 0, 1), now, 0.02);
    this.musicGain.gain.setTargetAtTime(clamp(musicVolume ?? 0.35, 0, 1) * 0.65, now, 0.03);
  }

  public canPlaySfx(key: string, minGapMs: number): AudioContext | null {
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

  public connectToSfx(ctx: AudioContext, node: AudioNode, x?: number, arenaW?: number): void {
    if (!this._sfxGain) return;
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
      panner.connect(this._sfxGain);
      return;
    }
    node.connect(this._sfxGain);
  }

  public anchorAudioParam(param: AudioParam, now: number, minVal = 0): void {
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

  public duckMusic(depth: number, holdSec: number, releaseSec = 0.8): void {
    if (!this._ctx || !this._musicDuckGain || this.voiceDuckActive) return;
    const now = this._ctx.currentTime;
    const g = this._musicDuckGain.gain;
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
    return { ctx, masterGain: this.masterGain, noiseBuffer: this._noiseBuffer };
  }

  /**
   * Smoothly ducks combat SFX and BGM while narrative voice lines or comms barks are playing.
   */
  public setVoiceDucking(active: boolean, sfxDepth = 0.38, musicDepth = 0.26): void {
    this.voiceDuckActive = active;
    if (!this._ctx || !this._musicDuckGain || !this.sfxDuckGain) return;
    const now = this._ctx.currentTime;
    const mGain = this._musicDuckGain.gain;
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

  // --- BGM Delegation ---
  public getDesiredBGMTrack(): string | null {
    return this.bgm.getDesiredBGMTrack();
  }
  public startBGM(track: string = BGM_TRACK_DEFAULT): number {
    return this.bgm.startBGM(track);
  }
  public setBGMTrack(track: string): void {
    this.bgm.setBGMTrack(track);
  }
  public stopBGM(expectedSessionId?: number): void {
    this.bgm.stopBGM(expectedSessionId);
  }

  // --- UI & Table Action SFX Delegation ---
  public playSeatJoin(): void {
    this.ui.playSeatJoin();
  }
  public playSeatLeave(): void {
    this.ui.playSeatLeave();
  }
  public playBetChange(multiplier: number): void {
    this.ui.playBetChange(multiplier);
  }
  public playDeployUnit(weightClass: number, multiplier: number): void {
    this.ui.playDeployUnit(weightClass, multiplier);
  }
  public playUiCue(cue: UiSfxCue): void {
    this.ui.playUiCue(cue);
  }
  public playUiHover(): void {
    this.ui.playUiHover();
  }
  public playUiClick(): void {
    this.ui.playUiClick();
  }
  public playUiConfirm(): void {
    this.ui.playUiConfirm();
  }
  public playUiCancel(): void {
    this.ui.playUiCancel();
  }
  public playUiTab(): void {
    this.ui.playUiTab();
  }
  public playUiToggle(on: boolean): void {
    this.ui.playUiToggle(on);
  }
  public playUiModalOpen(): void {
    this.ui.playUiModalOpen();
  }
  public playUiModalClose(): void {
    this.ui.playUiModalClose();
  }
  public playUiError(): void {
    this.ui.playUiError();
  }

  // --- Combat & Explosion/Payout SFX Delegation ---
  public playWeaponLaser(
    x: number,
    arenaW: number,
    betMultiplier: number,
    isHouse: boolean
  ): void {
    this.combat.playWeaponLaser(x, arenaW, betMultiplier, isHouse);
  }
  public playWeaponTorpedo(x: number, arenaW: number, betMultiplier: number): void {
    this.combat.playWeaponTorpedo(x, arenaW, betMultiplier);
  }
  public playWeaponRailgun(x: number, arenaW: number, isBoss: boolean): void {
    this.combat.playWeaponRailgun(x, arenaW, isBoss);
  }
  public playWeaponCryoLaunch(x: number, arenaW: number): void {
    this.combat.playWeaponCryoLaunch(x, arenaW);
  }
  public playCryoDetonate(x: number, arenaW: number): void {
    this.combat.playCryoDetonate(x, arenaW);
  }
  public playShieldHit(x: number, arenaW: number): void {
    this.combat.playShieldHit(x, arenaW);
  }
  public playShieldBreak(x: number, arenaW: number): void {
    this.combat.playShieldBreak(x, arenaW);
  }
  public playShipExplode(
    x: number,
    arenaW: number,
    weightClass: number,
    isBase = false,
    isBoss = false
  ): void {
    this.combat.playShipExplode(x, arenaW, weightClass, isBase, isBoss);
  }
  public playPayoutWin(
    payoutCents: number,
    multiplier: number,
    isOwnSeat: boolean,
    x: number,
    arenaW: number
  ): void {
    this.combat.playPayoutWin(payoutCents, multiplier, isOwnSeat, x, arenaW);
  }
  public playWeaponRotary(x: number, arenaW: number, isEnemy = false): void {
    this.matchEvents.playWeaponRotary(x, arenaW, isEnemy);
  }

  // --- Match Events, Impacts & Continuous Hums Delegation ---
  public playBossSpawn(): void {
    this.matchEvents.playBossSpawn();
  }
  public playBossCountdownTick(secondsLeft: number): void {
    this.matchEvents.playBossCountdownTick(secondsLeft);
  }
  public playBossJackpot(isOwnSeat: boolean): void {
    this.matchEvents.playBossJackpot(isOwnSeat);
  }
  public playBossEscaped(): void {
    this.matchEvents.playBossEscaped();
  }
  public playBaseUnderAttackAlarm(x: number, arenaW: number): void {
    this.matchEvents.playBaseUnderAttackAlarm(x, arenaW);
  }
  public playCargoStolenWarning(x: number, arenaW: number): void {
    this.matchEvents.playCargoStolenWarning(x, arenaW);
  }
  public playMatchDefeat(): void {
    this.matchEvents.playMatchDefeat();
  }
  public playImpactKinetic(x: number, arenaW: number, gainScale = 1.0): void {
    this.matchEvents.playImpactKinetic(x, arenaW, gainScale);
  }
  public playImpactThermal(x: number, arenaW: number, gainScale = 1.0): void {
    this.matchEvents.playImpactThermal(x, arenaW, gainScale);
  }
  public playImpactEmp(x: number, arenaW: number, gainScale = 1.0): void {
    this.matchEvents.playImpactEmp(x, arenaW, gainScale);
  }
  public playImpactFlak(x: number, arenaW: number, gainScale = 1.0): void {
    this.matchEvents.playImpactFlak(x, arenaW, gainScale);
  }
  public playImpactTorpedoDetonate(x: number, arenaW: number, gainScale = 1.0): void {
    this.matchEvents.playImpactTorpedoDetonate(x, arenaW, gainScale);
  }
  public playFieldDeploy(x: number, arenaW: number, gainScale = 1.0): void {
    this.matchEvents.playFieldDeploy(x, arenaW, gainScale);
  }
  public syncContinuousHums(
    beamActive: boolean,
    beamGain: number,
    fieldActive: boolean,
    fieldGain: number
  ): void {
    this.matchEvents.syncContinuousHums(beamActive, beamGain, fieldActive, fieldGain);
  }
  public stopContinuousHums(): void {
    this.matchEvents.stopContinuousHums();
  }
}

export const spAudio = new SpacePiratesAudioEngine();
