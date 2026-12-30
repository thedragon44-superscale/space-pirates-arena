// src/audio/engine/matchEventsSfx.ts
// Boss wave, hazard/alarm, rotary cannon, combat impact & continuous beam/field hum synthesizer.
import { useSettingsStore } from '@/config/settingsStore';
import { clamp } from '@/utils/colorUtils';
import type { AudioEngineHost } from './audioTypes';

export class MatchEventsSfxSynthesizer {
  private beamHumOsc: OscillatorNode | null = null;
  private beamHumGain: GainNode | null = null;
  private fieldHumOsc: OscillatorNode | null = null;
  private fieldHumGain: GainNode | null = null;

  constructor(private readonly host: AudioEngineHost) {}

  public playBossSpawn(): void {
    const ctx = this.host.canPlaySfx('boss_spawn', 800);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.host.duckMusic(0.45, 1.3, 0.9);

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
        this.host.connectToSfx(ctx, gain);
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
    this.host.connectToSfx(ctx, sGain);
    sub.start(now + 0.15);
    sub.stop(now + 1.15);
  }

  public playBossCountdownTick(secondsLeft: number): void {
    const ctx = this.host.canPlaySfx('boss_tick', 750);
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
      this.host.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + 0.09);
    });
  }

  public playBossJackpot(isOwnSeat: boolean): void {
    const ctx = this.host.canPlaySfx('boss_jackpot', 500);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.host.duckMusic(0.38, 1.8, 1.0);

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
      this.host.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + (i === melody.length - 1 ? 1.0 : 0.38));
    });
  }

  public playBossEscaped(): void {
    const ctx = this.host.canPlaySfx('boss_escaped', 500);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.host.duckMusic(0.6, 0.7, 0.6);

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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.82);
  }

  public playWeaponRotary(x: number, arenaW: number, isEnemy = false): void {
    const ctx = this.host.canPlaySfx(isEnemy ? 'rotary_enemy' : 'rotary_ally', 55);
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.058);

    if (this.host.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.host.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1650 * jitter, now);
      bp.Q.value = 1.4;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(isEnemy ? 0.032 : 0.048, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
      n.connect(bp);
      bp.connect(ng);
      this.host.connectToSfx(ctx, ng, x, arenaW);
      n.start(now);
      n.stop(now + 0.042);
    }
  }

  public playBaseUnderAttackAlarm(x: number, arenaW: number): void {
    const ctx = this.host.canPlaySfx('base_under_attack', 2400);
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
      this.host.connectToSfx(ctx, gain, x, arenaW);
      osc.start(t);
      osc.stop(t + 0.14);
    });
  }

  public playCargoStolenWarning(x: number, arenaW: number): void {
    const ctx = this.host.canPlaySfx('cargo_stolen_warn', 700);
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
      this.host.connectToSfx(ctx, gain, x, arenaW);
      osc.start(t);
      osc.stop(t + 0.11);
    });
  }

  public playMatchDefeat(): void {
    const ctx = this.host.canPlaySfx('match_defeat', 500);
    if (!ctx) return;
    const now = ctx.currentTime;
    this.host.duckMusic(0.45, 1.4, 0.8);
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
      this.host.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + (isLast ? 0.82 : 0.28));
    });
  }

  // ============================================================================
  // 4. GLOBAL TACTICAL UI SFX SUITE (DELEGATED DOM + SEMANTIC CUE DISPATCHER)
  // ============================================================================


  public playImpactKinetic(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.host.canPlaySfx('fx_kinetic', 40);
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playImpactThermal(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.host.canPlaySfx('fx_thermal', 55);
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playImpactEmp(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.host.canPlaySfx('fx_emp', 70);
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playImpactFlak(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.host.canPlaySfx('fx_flak', 70);
    if (!ctx || !this.host.noiseBuffer) return;
    const now = ctx.currentTime;
    const gScale = clamp(gainScale, 0.08, 1.0);
    const src = ctx.createBufferSource();
    src.buffer = this.host.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 1100;
    bp.Q.value = 1.1;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.11 * gScale, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    src.connect(bp);
    bp.connect(gain);
    this.host.connectToSfx(ctx, gain, x, arenaW);
    src.start(now);
    src.stop(now + 0.15);
  }

  public playImpactTorpedoDetonate(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.host.canPlaySfx('fx_torp_det', 100);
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
    this.host.connectToSfx(ctx, oscGain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.32);

    if (this.host.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.host.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(900, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 0.28);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.15 * gScale, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);
      src.connect(lp);
      lp.connect(nGain);
      this.host.connectToSfx(ctx, nGain, x, arenaW);
      src.start(now);
      src.stop(now + 0.32);
    }
  }

  public playFieldDeploy(x: number, arenaW: number, gainScale = 1.0): void {
    const ctx = this.host.canPlaySfx('fx_field_deploy', 90);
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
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
    const ctx = this.host.ctx;
    if (!ctx || ctx.state !== 'running' || !this.host.sfxGain) {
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
        gain.connect(this.host.sfxGain);
        osc.start(now);
        this.beamHumOsc = osc;
        this.beamHumGain = gain;
      }
      this.host.anchorAudioParam(this.beamHumGain.gain, now, 0.0001);
      this.beamHumGain.gain.linearRampToValueAtTime(clamp(beamGain, 0.01, 1.0) * 0.055, now + rampSec);
    } else if (this.beamHumGain) {
      this.host.anchorAudioParam(this.beamHumGain.gain, now, 0.0001);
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
        gain.connect(this.host.sfxGain);
        osc.start(now);
        this.fieldHumOsc = osc;
        this.fieldHumGain = gain;
      }
      this.host.anchorAudioParam(this.fieldHumGain.gain, now, 0.0001);
      this.fieldHumGain.gain.linearRampToValueAtTime(clamp(fieldGain, 0.01, 1.0) * 0.042, now + rampSec);
    } else if (this.fieldHumGain) {
      this.host.anchorAudioParam(this.fieldHumGain.gain, now, 0.0001);
      this.fieldHumGain.gain.linearRampToValueAtTime(0.0001, now + rampSec);
    }
  }

  public stopContinuousHums(): void {
    const ctx = this.host.ctx;
    const now = ctx ? ctx.currentTime : 0;
    if (this.beamHumOsc) {
      try {
        if (this.beamHumGain && ctx) {
          this.host.anchorAudioParam(this.beamHumGain.gain, now, 0.0001);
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
          this.host.anchorAudioParam(this.fieldHumGain.gain, now, 0.0001);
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

}
