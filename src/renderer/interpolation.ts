// src/renderer/interpolation.ts
import {
  NET_SMOOTHING_DELAY_MS,
  type NetSmoothingMode,
} from '../config/graphicsConfig';
import { useSettingsStore } from '../config/settingsStore';

export interface InterpolatableUnit {
  id: string;
  pos: { x: number; y: number };
  angle: number;
  vel?: { x: number; y: number };
}

export interface InterpolationSnapshot<T extends InterpolatableUnit = InterpolatableUnit> {
  timestamp: number;
  units: T[];
}

const MAX_EXTRAPOLATION_MS = 40; // ~2.4-tick dead-reckoning cap to absorb jitter cleanly at 15-30Hz broadcasts without overshoot snapback
const SERVER_TICK_MS = 1000 / 60;
const MAX_ADAPTIVE_RENDER_DELAY_MS = 250;
const _olderById = new Map<string, InterpolatableUnit>();

interface InterpScratchSlot {
  unit: Record<string, unknown>;
  pos: { x: number; y: number };
  vel: { x: number; y: number };
}
const _interpOut: InterpolatableUnit[] = [];
const _interpSlots: InterpScratchSlot[] = [];

function borrowInterpSlot(index: number): InterpScratchSlot {
  let slot = _interpSlots[index];
  if (!slot) {
    slot = { unit: {}, pos: { x: 0, y: 0 }, vel: { x: 0, y: 0 } };
    _interpSlots[index] = slot;
  }
  return slot;
}

export interface InterpolationTelemetryOut {
  starved: boolean;
  overshootMs: number;
}

export interface ServerClockSampleResult {
  snapshotTs: number;
  resetHistory: boolean;
}

/**
 * Anchors incoming WebSocket snapshots to the authoritative 60Hz server tick clock
 * instead of noisy rAF render times, and smoothly adapts the interpolation delay
 * upward during WAN/tunnel jitter spikes (decaying cleanly back to baseDelayMs on calm links).
 */
export class ServerClockJitterTracker {
  private initialized = false;
  private lastTick = -1;
  private lastReceiptMs = 0;
  private lastSnapshotTs = 0;
  private clockOffsetMs = 0;
  private ewmaGapMs = 50;
  private ewmaJitterMs = 0;
  private recentPeakGapMs = 50;
  private smoothedDelayMs = -1;
  private lastSlewNowMs = 0;
  private readonly arrivalGaps = new Float32Array(60);
  private readonly arrivalGapScratch = new Float32Array(60);
  private arrivalGapHead = 0;
  private arrivalGapCount = 0;
  private cachedP95GapMs = 50;

  public reset(): void {
    this.initialized = false;
    this.lastTick = -1;
    this.lastReceiptMs = 0;
    this.lastSnapshotTs = 0;
    this.clockOffsetMs = 0;
    this.ewmaGapMs = 50;
    this.ewmaJitterMs = 0;
    this.recentPeakGapMs = 50;
    this.smoothedDelayMs = -1;
    this.lastSlewNowMs = 0;
    this.arrivalGaps.fill(0);
    this.arrivalGapHead = 0;
    this.arrivalGapCount = 0;
    this.cachedP95GapMs = 50;
  }

  private pushArrivalGap(gapMs: number): void {
    if (!(gapMs > 0 && gapMs <= 1000)) return;
    this.arrivalGaps[this.arrivalGapHead] = gapMs;
    this.arrivalGapHead = (this.arrivalGapHead + 1) % 60;
    if (this.arrivalGapCount < 60) this.arrivalGapCount++;

    // Zero-allocation insertion sort into pre-allocated scratch buffer for rolling p95
    const n = this.arrivalGapCount;
    const scratch = this.arrivalGapScratch;
    for (let i = 0; i < n; i++) {
      const val = this.arrivalGaps[i];
      let j = i - 1;
      while (j >= 0 && scratch[j] > val) {
        scratch[j + 1] = scratch[j];
        j--;
      }
      scratch[j + 1] = val;
    }
    const p95Idx = Math.min(n - 1, Math.max(0, Math.ceil(n * 0.95) - 1));
    this.cachedP95GapMs = scratch[p95Idx];
  }

  public recordSnapshot(
    tick: number,
    wsReceiptMs: number,
    renderNowMs: number,
    trackJitter: boolean
  ): ServerClockSampleResult {
    // Allow small positive skew (<=20ms) because rAF VSync timestamps can trail performance.now()
    // when a WebSocket packet lands between VSync start and callback execution.
    const receiptMs =
      wsReceiptMs > 0 && wsReceiptMs <= renderNowMs + 20 && renderNowMs - wsReceiptMs < 500
        ? wsReceiptMs
        : renderNowMs;
    const serverMs = tick * SERVER_TICK_MS;
    const rawOffset = receiptMs - serverMs;

    const deltaTick = tick - this.lastTick;
    const deltaReceipt = receiptMs - this.lastReceiptMs;

    if (
      !this.initialized ||
      tick <= this.lastTick ||
      deltaTick > 90 ||
      deltaReceipt < 0 ||
      deltaReceipt > 1000
    ) {
      if (this.initialized && trackJitter && deltaReceipt > 1000 && tick > this.lastTick) {
        // Feed severe TCP stall gaps into jitter estimators before resetting history
        // so adaptive delay expands rather than staying blind across stalls.
        const cappedStall = Math.min(deltaReceipt, MAX_ADAPTIVE_RENDER_DELAY_MS);
        this.ewmaJitterMs += (cappedStall - this.ewmaJitterMs) * 0.25;
        this.recentPeakGapMs = Math.max(this.recentPeakGapMs, cappedStall);
      }
      this.initialized = true;
      this.lastTick = tick;
      this.lastReceiptMs = receiptMs;
      this.clockOffsetMs = rawOffset;
      this.lastSnapshotTs = receiptMs;
      return { snapshotTs: receiptMs, resetHistory: true };
    }

    const expectedGapMs = deltaTick * SERVER_TICK_MS;
    const err = rawOffset - this.clockOffsetMs;
    if (err < 0) {
      // Lower-latency arrival reveals closer-to-true baseline transit delay; pull offset down without stalling monotonic time.
      const maxPull = Math.max(2, expectedGapMs * 0.45);
      this.clockOffsetMs -= Math.min(-err * 0.35, maxPull);
    } else {
      // Gently follow persistent clock drift while ignoring transient positive WAN jitter spikes.
      this.clockOffsetMs += Math.min(err, 40) * 0.025;
    }

    if (trackJitter && deltaReceipt > 0 && deltaReceipt <= 1000) {
      this.pushArrivalGap(deltaReceipt);
      const cappedExpected = Math.min(expectedGapMs, MAX_ADAPTIVE_RENDER_DELAY_MS);
      const cappedReceipt = Math.min(deltaReceipt, MAX_ADAPTIVE_RENDER_DELAY_MS);
      const transitJitter = Math.min(
        MAX_ADAPTIVE_RENDER_DELAY_MS,
        Math.abs(deltaReceipt - expectedGapMs)
      );
      this.ewmaGapMs += (cappedExpected - this.ewmaGapMs) * 0.1;
      const jitterAlpha = transitJitter > this.ewmaJitterMs ? 0.22 : 0.04;
      this.ewmaJitterMs += (transitJitter - this.ewmaJitterMs) * jitterAlpha;

      if (cappedReceipt > this.recentPeakGapMs) {
        // Smooth upward peak adoption so a single isolated WAN blip doesn't instantly peg delay at 250ms.
        this.recentPeakGapMs += (cappedReceipt - this.recentPeakGapMs) * 0.35;
      } else {
        this.recentPeakGapMs += (cappedExpected - this.recentPeakGapMs) * 0.06;
      }
    }

    const prevLastSnapshotTs = this.lastSnapshotTs;
    let snapshotTs = serverMs + this.clockOffsetMs;
    if (snapshotTs <= prevLastSnapshotTs) {
      snapshotTs = prevLastSnapshotTs + Math.max(1, expectedGapMs * 0.25);
    }
    let resetHistory = false;
    if (snapshotTs > renderNowMs + 60) {
      snapshotTs = renderNowMs;
      this.clockOffsetMs = renderNowMs - serverMs;
      if (snapshotTs <= prevLastSnapshotTs) {
        resetHistory = true;
      }
    }

    this.lastTick = tick;
    this.lastReceiptMs = receiptMs;
    this.lastSnapshotTs = snapshotTs;
    return { snapshotTs, resetHistory };
  }

  public getLastSnapshotTs(): number {
    return this.lastSnapshotTs;
  }

  public getObservedBroadcastGapMs(): number {
    return this.ewmaGapMs;
  }

  public getArrivalGapP95Ms(): number {
    return this.cachedP95GapMs;
  }

  /**
   * Computes a starvation-free low-latency delay for the player's own piloted flagship.
   * Tracks both observed broadcast interval and rolling p95 arrival gap so LAN stays tight
   * (~36-55ms) while WAN/tunnel jitter spikes expand cleanly up to 140ms without snapback.
   */
  public getAdaptiveFlagshipDelayMs(effectiveRenderDelayMs: number): number {
    const ewmaFloor =
      this.ewmaGapMs + Math.min(24, this.ewmaJitterMs * 0.75) + 8;
    const p95Floor = this.cachedP95GapMs * 0.92 + 6;
    const safeFloor = Math.ceil(Math.max(ewmaFloor, p95Floor));
    const bounded = Math.max(36, Math.min(140, safeFloor));
    return Math.min(effectiveRenderDelayMs, bounded);
  }

  /**
   * Computes client renderDelayMs for the selected NetSmoothingMode, always clamped
   * to the authoritative PostgreSQL Dev Tuning safety bounds [minDelayMs, maxDelayMs].
   * - Fixed modes ('tight' | 'balanced' | 'high_jitter') lock immediately to their preset ms.
   * - 'adaptive' tracks rolling 60-snapshot p95 arrivalGapMs (target = clamp(round(p95 * 1.25), 85, 200))
   *   and slews smoothly by at most +/-2ms per second to avoid entity snapping.
   */
  public getClientSmoothedRenderDelayMs(
    netSmoothing: NetSmoothingMode,
    renderNowMs: number,
    minDelayMs: number,
    maxDelayMs: number
  ): number {
    const lo = Math.max(30, Math.min(250, minDelayMs));
    const hi = Math.max(lo, Math.min(400, maxDelayMs));

    if (netSmoothing !== 'adaptive') {
      const fixed = Math.min(hi, Math.max(lo, NET_SMOOTHING_DELAY_MS[netSmoothing]));
      this.smoothedDelayMs = fixed;
      this.lastSlewNowMs = renderNowMs;
      return fixed;
    }

    const rawTarget = Math.min(200, Math.max(85, Math.round(this.cachedP95GapMs * 1.25)));
    const targetDelay = Math.min(hi, Math.max(lo, rawTarget));

    if (this.smoothedDelayMs < 0 || this.lastSlewNowMs <= 0) {
      this.smoothedDelayMs = targetDelay;
      this.lastSlewNowMs = renderNowMs;
      return this.smoothedDelayMs;
    }

    const dtSec = Math.min(0.25, Math.max(0, (renderNowMs - this.lastSlewNowMs) / 1000));
    this.lastSlewNowMs = renderNowMs;

    const maxStep = 2.0 * dtSec; // +-2ms per second max slew rate
    const diff = targetDelay - this.smoothedDelayMs;
    if (diff > 0) {
      this.smoothedDelayMs += Math.min(diff, maxStep);
    } else if (diff < 0) {
      this.smoothedDelayMs += Math.max(diff, -maxStep);
    }
    this.smoothedDelayMs = Math.min(hi, Math.max(lo, this.smoothedDelayMs));
    return this.smoothedDelayMs;
  }

  /**
   * Computes client renderDelayMs from effectiveConfig.netcode (renderDelayMs, adaptiveRenderDelay,
   * minRenderDelayMs, maxRenderDelayMs) so interpolation and telemetry always match.
   */
  public getResolvedRenderDelayMs(
    baseDelayMs: number,
    adaptive: boolean,
    renderNowMs: number,
    minDelayMs: number,
    maxDelayMs: number
  ): number {
    const lo = Math.max(40, Math.min(400, minDelayMs));
    const hi = Math.max(lo, Math.min(400, maxDelayMs));

    if (!adaptive) {
      const fixed = Math.min(hi, Math.max(lo, Math.round(baseDelayMs)));
      this.smoothedDelayMs = fixed;
      this.lastSlewNowMs = renderNowMs;
      return fixed;
    }

    const jitterTarget = Math.max(
      Math.round(baseDelayMs),
      Math.round(this.cachedP95GapMs * 1.2 + this.ewmaJitterMs * 0.5)
    );
    const targetDelay = Math.min(hi, Math.max(lo, jitterTarget));

    if (this.smoothedDelayMs < 0 || this.lastSlewNowMs <= 0) {
      this.smoothedDelayMs = targetDelay;
      this.lastSlewNowMs = renderNowMs;
      return this.smoothedDelayMs;
    }

    const dtSec = Math.min(0.25, Math.max(0, (renderNowMs - this.lastSlewNowMs) / 1000));
    this.lastSlewNowMs = renderNowMs;

    // Asymmetric slew: ramp UP quickly (55ms/s, capped at 3ms/frame) so WAN jitter spikes
    // stop causing starvation within ~1-2s, and decay DOWN gently (8ms/s) to avoid forward snaps.
    const diff = targetDelay - this.smoothedDelayMs;
    if (diff > 0) {
      const maxUpStep = Math.min(3.0, 55.0 * dtSec);
      this.smoothedDelayMs += Math.min(diff, maxUpStep);
    } else if (diff < 0) {
      const maxDownStep = Math.min(1.0, 8.0 * dtSec);
      this.smoothedDelayMs += Math.max(diff, -maxDownStep);
    }
    this.smoothedDelayMs = Math.min(hi, Math.max(lo, this.smoothedDelayMs));
    return this.smoothedDelayMs;
  }

  public getEffectiveRenderDelayMs(
    baseDelayMs: number,
    renderNowMs: number,
    adaptive = true
  ): number {
    // Respect manual/fixed mode or explicit 0ms override for developer testing.
    if (!adaptive || baseDelayMs <= 0) {
      const fixed = Math.max(0, baseDelayMs);
      this.smoothedDelayMs = fixed;
      this.lastSlewNowMs = renderNowMs;
      return fixed;
    }

    const jitterTarget = this.ewmaGapMs + this.ewmaJitterMs * 1.25 + 10;
    const peakTarget = this.recentPeakGapMs + 8;
    const desired = Math.max(
      baseDelayMs,
      Math.min(MAX_ADAPTIVE_RENDER_DELAY_MS, Math.max(jitterTarget, peakTarget))
    );

    if (this.smoothedDelayMs < 0 || this.lastSlewNowMs <= 0) {
      this.smoothedDelayMs = baseDelayMs;
      this.lastSlewNowMs = renderNowMs;
      return this.smoothedDelayMs;
    }

    const dtSec = Math.min(0.25, Math.max(0, (renderNowMs - this.lastSlewNowMs) / 1000));
    this.lastSlewNowMs = renderNowMs;

    const diff = desired - this.smoothedDelayMs;
    if (diff > 0) {
      this.smoothedDelayMs += Math.min(diff, Math.min(2.0, 50 * dtSec));
    } else if (diff < 0) {
      this.smoothedDelayMs += Math.max(diff, -Math.min(1.5, 25 * dtSec));
    }
    return this.smoothedDelayMs;
  }
}

export function getInterpolatedUnits<T extends InterpolatableUnit>(
  serverHistory: InterpolationSnapshot<T>[],
  renderTime: number,
  allowExtrapolation = true,
  delayOverrideMs?: number,
  telemetryOut?: InterpolationTelemetryOut,
  maxExtrapolationOverrideMs?: number
): T[] {
  if (telemetryOut) {
    telemetryOut.starved = false;
    telemetryOut.overshootMs = 0;
  }
  if (!serverHistory || serverHistory.length === 0) return [];
  if (serverHistory.length === 1) return serverHistory[0].units;

  const renderDelay =
    delayOverrideMs !== undefined ? delayOverrideMs : useSettingsStore.getState().renderDelay;
  const targetTime = renderTime - renderDelay;

  const first = serverHistory[0];
  const last = serverHistory[serverHistory.length - 1];

  // Clamp cleanly when targetTime precedes the oldest snapshot
  if (targetTime <= first.timestamp) return first.units;

  // Bounded velocity dead-reckoning when network jitter briefly exceeds renderDelay
  if (targetTime >= last.timestamp) {
    const overshootMs = targetTime - last.timestamp;
    if (telemetryOut && overshootMs > 0) {
      telemetryOut.starved = true;
      telemetryOut.overshootMs = overshootMs;
    }
    if (!allowExtrapolation) return last.units;
    const maxExtrapCap =
      maxExtrapolationOverrideMs !== undefined
        ? Math.max(0, Math.min(150, maxExtrapolationOverrideMs))
        : MAX_EXTRAPOLATION_MS;
    const extrapMs = Math.min(maxExtrapCap, overshootMs);
    const extrapTicks = extrapMs * 0.06; // server vel is px per 60Hz tick
    if (extrapTicks <= 0.01) return last.units;

    const lastUnits = last.units;
    const count = lastUnits.length;
    _interpOut.length = count;
    for (let i = 0; i < count; i++) {
      const u = lastUnits[i];
      const vx = u.vel?.x || 0;
      const vy = u.vel?.y || 0;
      if (vx === 0 && vy === 0) {
        _interpOut[i] = u;
        continue;
      }
      const slot = borrowInterpSlot(i);
      Object.assign(slot.unit, u);
      slot.pos.x = u.pos.x + vx * extrapTicks;
      slot.pos.y = u.pos.y + vy * extrapTicks;
      slot.unit.pos = slot.pos;
      _interpOut[i] = slot.unit as unknown as InterpolatableUnit;
    }
    return _interpOut as T[];
  }

  // Locate the two snapshots bracketing targetTime
  let older: InterpolationSnapshot<T> | null = null;
  let newer: InterpolationSnapshot<T> | null = null;

  for (let i = 0; i < serverHistory.length - 1; i++) {
    if (serverHistory[i].timestamp <= targetTime && serverHistory[i + 1].timestamp >= targetTime) {
      older = serverHistory[i];
      newer = serverHistory[i + 1];
      break;
    }
  }

  if (!older || !newer) return last.units;

  const denom = newer.timestamp - older.timestamp;
  if (denom <= 0) return newer.units;

  const alpha = Math.max(0, Math.min(1, (targetTime - older.timestamp) / denom));

  _olderById.clear();
  for (let i = 0; i < older.units.length; i++) {
    const u = older.units[i];
    _olderById.set(u.id, u);
  }

  const newerUnits = newer.units;
  const count = newerUnits.length;
  _interpOut.length = count;
  for (let i = 0; i < count; i++) {
    const newUnit = newerUnits[i];
    const oldUnit = _olderById.get(newUnit.id) as T | undefined;
    if (!oldUnit) {
      _interpOut[i] = newUnit;
      continue;
    }

    const slot = borrowInterpSlot(i);
    // Clear stale keys on pooled objects before copying newUnit so omitted optional properties never bleed across frames
    const pooled = slot.unit as Record<string, unknown>;
    for (const k in pooled) {
      if (!(k in newUnit)) {
        delete pooled[k];
      }
    }
    Object.assign(slot.unit, newUnit);
    slot.pos.x = oldUnit.pos.x + (newUnit.pos.x - oldUnit.pos.x) * alpha;
    slot.pos.y = oldUnit.pos.y + (newUnit.pos.y - oldUnit.pos.y) * alpha;
    slot.unit.pos = slot.pos;
    slot.unit.angle = lerpAngle(oldUnit.angle, newUnit.angle, alpha);

    if (oldUnit.vel && newUnit.vel) {
      slot.vel.x = oldUnit.vel.x + (newUnit.vel.x - oldUnit.vel.x) * alpha;
      slot.vel.y = oldUnit.vel.y + (newUnit.vel.y - oldUnit.vel.y) * alpha;
      slot.unit.vel = slot.vel;
    }

    _interpOut[i] = slot.unit as unknown as InterpolatableUnit;
  }

  return _interpOut as T[];
}

function lerpAngle(a: number, b: number, t: number): number {
  const twoPi = Math.PI * 2;
  let diff = (b - a) % twoPi;
  if (diff > Math.PI) diff -= twoPi;
  if (diff < -Math.PI) diff += twoPi;
  return a + diff * t;
}

/**
 * Low-latency jitter-buffered interpolation for a single unit (typically the piloted ship).
 * Matches the observed broadcast interval so 20-30Hz snapshots bracket cleanly without freezing,
 * and applies tight bounded velocity/angular dead-reckoning (<=28ms) if a packet arrives slightly late.
 */
export function getInterpolatedUnitById<T extends InterpolatableUnit>(
  serverHistory: InterpolationSnapshot<T>[],
  unitId: string,
  renderTime: number,
  delayMs = 38,
  maxExtrapMs = 28
): { x: number; y: number; angle: number } | null {
  const len = serverHistory.length;
  if (len === 0) return null;

  const findUnit = (snap: InterpolationSnapshot<T>): T | undefined => {
    const units = snap.units;
    for (let i = 0; i < units.length; i++) {
      if (units[i].id === unitId) return units[i];
    }
    return undefined;
  };

  if (len === 1) {
    const u = findUnit(serverHistory[0]);
    return u ? { x: u.pos.x, y: u.pos.y, angle: u.angle } : null;
  }

  const targetTime = renderTime - delayMs;
  const last = serverHistory[len - 1];
  if (targetTime >= last.timestamp) {
    const u = findUnit(last);
    if (!u) return null;
    const overshootMs = Math.min(maxExtrapMs, targetTime - last.timestamp);
    if (overshootMs <= 0.5) {
      return { x: u.pos.x, y: u.pos.y, angle: u.angle };
    }
    const extrapTicks = overshootMs * 0.06;
    const vx = u.vel?.x || 0;
    const vy = u.vel?.y || 0;
    let angle = u.angle;
    const prevSnap = serverHistory[len - 2];
    const dtMs = last.timestamp - prevSnap.timestamp;
    if (dtMs > 4 && dtMs < 150) {
      const uPrev = findUnit(prevSnap);
      if (uPrev) {
        const twoPi = Math.PI * 2;
        let angDiff = (u.angle - uPrev.angle) % twoPi;
        if (angDiff > Math.PI) angDiff -= twoPi;
        if (angDiff < -Math.PI) angDiff += twoPi;
        const angStep = Math.max(-0.12, Math.min(0.12, (angDiff / dtMs) * overshootMs));
        angle = u.angle + angStep;
      }
    }
    return {
      x: u.pos.x + vx * extrapTicks,
      y: u.pos.y + vy * extrapTicks,
      angle,
    };
  }

  const first = serverHistory[0];
  if (targetTime <= first.timestamp) {
    const u = findUnit(first);
    return u ? { x: u.pos.x, y: u.pos.y, angle: u.angle } : null;
  }

  // Scan backward from newest snapshots (almost always hits within 1-2 steps)
  for (let i = len - 2; i >= 0; i--) {
    const older = serverHistory[i];
    const newer = serverHistory[i + 1];
    if (older.timestamp <= targetTime && newer.timestamp >= targetTime) {
      const uNew = findUnit(newer);
      if (!uNew) return null;
      const uOld = findUnit(older);
      if (!uOld) return { x: uNew.pos.x, y: uNew.pos.y, angle: uNew.angle };

      const denom = newer.timestamp - older.timestamp;
      if (denom <= 0) return { x: uNew.pos.x, y: uNew.pos.y, angle: uNew.angle };
      const alpha = Math.max(0, Math.min(1, (targetTime - older.timestamp) / denom));
      return {
        x: uOld.pos.x + (uNew.pos.x - uOld.pos.x) * alpha,
        y: uOld.pos.y + (uNew.pos.y - uOld.pos.y) * alpha,
        angle: lerpAngle(uOld.angle, uNew.angle, alpha),
      };
    }
  }

  const fallback = findUnit(last);
  return fallback ? { x: fallback.pos.x, y: fallback.pos.y, angle: fallback.angle } : null;
}
