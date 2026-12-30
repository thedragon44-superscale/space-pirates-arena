// src/audio/engine/uiSfx.ts
// UI interaction & table/lobby action WebAudio SFX synthesizer.
import { clamp } from '@/utils/colorUtils';
import { tryPlaySampledSfx } from '../sfxBank';
import type { AudioEngineHost, UiSfxCue } from './audioTypes';

export class UiSfxSynthesizer {
  constructor(private readonly host: AudioEngineHost) {}

  public playSeatJoin(): void {
    const ctx = this.host.canPlaySfx('seat_join', 120);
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
      this.host.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  public playSeatLeave(): void {
    const ctx = this.host.canPlaySfx('seat_leave', 120);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.32);
  }

  public playBetChange(multiplier: number): void {
    const ctx = this.host.canPlaySfx('bet_change', 40);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.095);
  }

  public playDeployUnit(weightClass: number, multiplier: number): void {
    const ctx = this.host.canPlaySfx('deploy_unit', 55);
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
    this.host.connectToSfx(ctx, subGain);
    sub.start(now);
    sub.stop(now + dur + 0.02);

    // 2. Bay launch thruster whoosh
    if (this.host.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.host.noiseBuffer;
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
      this.host.connectToSfx(ctx, nGain);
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
      this.host.connectToSfx(ctx, cGain);
      chim.start(now + 0.02);
      chim.stop(now + 0.21);
    }
  }

  // ============================================================================
  // 2. WEAPON & COMBAT SFX
  // ============================================================================


  public playUiCue(cue: UiSfxCue): void {
    const minGap = cue === 'ui.hover' ? 50 : cue.startsWith('ui.modal') ? 120 : 40;
    const ctx = this.host.canPlaySfx(`ui_cue_${cue}`, minGap);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(
        ctx,
        cue,
        (n) => this.host.connectToSfx(ctx, n),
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
    const ctx = this.host.canPlaySfx('ui_hover', 50);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.024);
  }

  public playUiClick(): void {
    const ctx = this.host.canPlaySfx('ui_click', 35);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.045);

    if (this.host.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.host.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2600;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.028, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.014);
      n.connect(hp);
      hp.connect(ng);
      this.host.connectToSfx(ctx, ng);
      n.start(now);
      n.stop(now + 0.018);
    }
  }

  public playUiConfirm(): void {
    const ctx = this.host.canPlaySfx('ui_confirm', 70);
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
      this.host.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  public playUiCancel(): void {
    const ctx = this.host.canPlaySfx('ui_cancel', 70);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playUiTab(): void {
    const ctx = this.host.canPlaySfx('ui_tab', 55);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playUiToggle(on: boolean): void {
    const ctx = this.host.canPlaySfx('ui_toggle', 55);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playUiModalOpen(): void {
    const ctx = this.host.canPlaySfx('ui_modal_open', 120);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playUiModalClose(): void {
    const ctx = this.host.canPlaySfx('ui_modal_close', 120);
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
    this.host.connectToSfx(ctx, gain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  // --- EVENT-DRIVEN COMBAT IMPACT SFX & CONTINUOUS BEAM/FIELD HUMS (100ms RAMPS) ---


  public playUiError(): void {
    const ctx = this.host.canPlaySfx('ui_error', 130);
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
      this.host.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + 0.055);
    });
  }
}
