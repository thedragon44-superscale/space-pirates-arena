// src/audio/engine/combatSfx.ts
// Weapon fire, shield hits/breaks, ship explosions & payout WebAudio SFX synthesizer.
import { clamp } from '@/utils/colorUtils';
import { tryPlaySampledSfx } from '../sfxBank';
import type { AudioEngineHost } from './audioTypes';

export class CombatSfxSynthesizer {
  constructor(private readonly host: AudioEngineHost) {}

  public playWeaponLaser(
    x: number,
    arenaW: number,
    betMultiplier: number,
    isHouse: boolean
  ): void {
    const ctx = this.host.canPlaySfx(isHouse ? 'weapon_laser_house' : 'weapon_laser', isHouse ? 65 : 38);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(
        ctx,
        'combat.laser',
        (n) => this.host.connectToSfx(ctx, n, x, arenaW),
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.105);
  }

  public playWeaponTorpedo(x: number, arenaW: number, betMultiplier: number): void {
    const ctx = this.host.canPlaySfx('weapon_torpedo', 70);
    if (!ctx) return;
    if (tryPlaySampledSfx(ctx, 'combat.torpedo', (n) => this.host.connectToSfx(ctx, n, x, arenaW))) {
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.21);

    // Thruster hiss
    if (this.host.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.host.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.16);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.075 * boost, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.17);
      noise.connect(bp);
      bp.connect(nGain);
      this.host.connectToSfx(ctx, nGain, x, arenaW);
      noise.start(now);
      noise.stop(now + 0.19);
    }
  }

  public playWeaponRailgun(x: number, arenaW: number, isBoss: boolean): void {
    const ctx = this.host.canPlaySfx('weapon_railgun', 85);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(
        ctx,
        'combat.railgun',
        (n) => this.host.connectToSfx(ctx, n, x, arenaW),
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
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
    this.host.connectToSfx(ctx, sGain, x, arenaW);
    sub.start(now);
    sub.stop(now + 0.23);
  }

  public playWeaponCryoLaunch(x: number, arenaW: number): void {
    const ctx = this.host.canPlaySfx('weapon_cryo', 80);
    if (!ctx) return;
    if (tryPlaySampledSfx(ctx, 'combat.cryo.launch', (n) => this.host.connectToSfx(ctx, n, x, arenaW))) {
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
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
    this.host.connectToSfx(ctx, gGain, x, arenaW);
    glint.start(now);
    glint.stop(now + 0.1);
  }

  public playCryoDetonate(x: number, arenaW: number): void {
    const ctx = this.host.canPlaySfx('cryo_detonate', 75);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(ctx, 'combat.cryo.detonate', (n) => this.host.connectToSfx(ctx, n, x, arenaW))
    ) {
      return;
    }
    const now = ctx.currentTime;

    // Frosted burst noise
    if (this.host.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.host.noiseBuffer;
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
      this.host.connectToSfx(ctx, nGain, x, arenaW);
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
      this.host.connectToSfx(ctx, gain, x, arenaW);
      osc.start(now + idx * 0.015);
      osc.stop(now + 0.46);
    });
  }

  public playShieldHit(x: number, arenaW: number): void {
    const ctx = this.host.canPlaySfx('shield_hit', 110);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(ctx, 'combat.shield.hit', (n) => this.host.connectToSfx(ctx, n, x, arenaW), 0.7)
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playShieldBreak(x: number, arenaW: number): void {
    const ctx = this.host.canPlaySfx('shield_break', 120);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(ctx, 'combat.shield.break', (n) => this.host.connectToSfx(ctx, n, x, arenaW))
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
    this.host.connectToSfx(ctx, gain, x, arenaW);
    osc.start(now);
    osc.stop(now + 0.26);

    // Crystalline shatter burst
    if (this.host.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.host.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2800;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.09, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      n.connect(hp);
      hp.connect(ng);
      this.host.connectToSfx(ctx, ng, x, arenaW);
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
    const ctx = this.host.canPlaySfx('ship_explode', isBoss ? 0 : 60);
    if (!ctx) return;
    const cueKey = isBoss ? 'combat.explode.capital' : 'combat.explode';
    if (
      tryPlaySampledSfx(
        ctx,
        cueKey,
        (n) => this.host.connectToSfx(ctx, n, x, arenaW),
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
    if (this.host.noiseBuffer) {
      const noise = ctx.createBufferSource();
      noise.buffer = this.host.noiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(isBoss ? 1400 : 1100, now);
      lp.frequency.exponentialRampToValueAtTime(110, now + dur);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      noise.connect(lp);
      lp.connect(nGain);
      this.host.connectToSfx(ctx, nGain, x, arenaW);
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
    this.host.connectToSfx(ctx, sGain, x, arenaW);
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
    const ctx = this.host.canPlaySfx(isOwnSeat ? 'payout_own' : 'payout_other', isOwnSeat ? 0 : 95);
    if (!ctx) return;
    if (
      tryPlaySampledSfx(
        ctx,
        'combat.payout',
        (n) => this.host.connectToSfx(ctx, n, x, arenaW),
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
        this.host.connectToSfx(ctx, g, x, arenaW);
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
      this.host.connectToSfx(ctx, gain);
      osc.start(t);
      osc.stop(t + (isBigWin ? 0.36 : 0.24));
    });
  }

  // ============================================================================
  // 4. BOSS EVENT LIFECYCLE SFX
  // ============================================================================

}
