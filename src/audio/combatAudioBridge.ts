// src/audio/combatAudioBridge.ts
// Zero-GC snapshot differ & binary FX/beam/field audio subscriber that routes live Arena &
// Campaign combat telemetry into SpacePiratesAudioEngine with per-category throttle gates,
// a 12-voice concurrency budget, camera-distance attenuation, and 100ms-ramped looping hums.
import {
  ArenaEventKind,
  CombatFxKind,
  FieldKind,
  MatchPhase,
  type SPAServerStateSnapshot,
  type SPAUnitSnapshot,
} from '../parsers/spacePiratesArenaCodec';
import { getUnitSpriteSize } from '../renderer/spriteRegistry';
import { spAudio } from './spacePiratesAudio';

const MAX_CONCURRENT_COMBAT_VOICES = 12;
const ATTENUATION_MAX_DIST = 1850;

// Per-category throttle gates (ms)
const FX_THROTTLE_MS: Readonly<Record<number, number>> = {
  [CombatFxKind.KineticHit]: 50,
  [CombatFxKind.ThermalHit]: 65,
  [CombatFxKind.EmpHit]: 80,
  [CombatFxKind.RailgunPierce]: 95,
  [CombatFxKind.TorpedoDetonate]: 120,
  [CombatFxKind.FlakBurst]: 85,
  [CombatFxKind.ChainArc]: 80,
  [CombatFxKind.FieldDeploy]: 100,
  [CombatFxKind.ShieldBreak]: 90,
};

interface TrackedAudioUnit {
  x: number;
  y: number;
  shieldRatio: number;
  size: number;
  isEnemy: boolean;
  isCapital: boolean;
  lastSeenSeq: number;
}

interface TrackedKinematicProjectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  seatIndex: number;
  projType: string;
  matched: boolean;
}

function computeUnitShieldRatio(u: SPAUnitSnapshot): number {
  const maxS = u.unifiedVitals ? u.shieldBase : u.shieldBase * 4;
  if (maxS <= 0) return -1;
  const curS = u.unifiedVitals
    ? u.unifiedShield
    : u.shields.front + u.shields.rear + u.shields.port + u.shields.starboard;
  return Math.max(0, Math.min(1, curS / maxS));
}

export class CombatAudioBridge {
  private initialized = false;
  private lastRound = -1;
  private lastTick = -1;
  private lastIngestMs = 0;
  private seq = 0;

  private seenProjectileIds = new Set<string>();
  private nextProjectileIds = new Set<string>();
  private prevKinProjectiles: TrackedKinematicProjectile[] = [];
  private prevKinProjCount = 0;
  private nextKinProjectiles: TrackedKinematicProjectile[] = [];
  private nextKinProjCount = 0;
  private seenFieldIds = new Set<number>();
  private nextFieldIds = new Set<number>();
  private seenEventIds = new Set<number>();
  private trackedUnits = new Map<string, TrackedAudioUnit>();
  private vanishedScratch: TrackedAudioUnit[] = [];

  // Per-category throttle stamps & 12-voice concurrency ring (expiry timestamps in ms)
  private lastFxCategoryMs = new Float64Array(16);
  private voiceExpiryMs = new Float64Array(MAX_CONCURRENT_COMBAT_VOICES);

  public reset(): void {
    this.initialized = false;
    this.lastRound = -1;
    this.lastTick = -1;
    this.lastIngestMs = 0;
    this.seenProjectileIds.clear();
    this.nextProjectileIds.clear();
    this.prevKinProjCount = 0;
    this.nextKinProjCount = 0;
    this.seenFieldIds.clear();
    this.nextFieldIds.clear();
    this.seenEventIds.clear();
    this.trackedUnits.clear();
    this.vanishedScratch.length = 0;
    this.lastFxCategoryMs.fill(0);
    this.voiceExpiryMs.fill(0);
    spAudio.stopContinuousHums();
  }

  private tryReserveVoice(nowMs: number, durationMs: number): boolean {
    for (let i = 0; i < MAX_CONCURRENT_COMBAT_VOICES; i++) {
      if (this.voiceExpiryMs[i] <= nowMs) {
        this.voiceExpiryMs[i] = nowMs + durationMs;
        return true;
      }
    }
    return false;
  }

  private canTriggerFx(kind: CombatFxKind, nowMs: number, durationMs: number): boolean {
    const idx = kind & 15;
    const minGap = FX_THROTTLE_MS[kind] ?? 60;
    if (nowMs - this.lastFxCategoryMs[idx] < minGap) {
      return false;
    }
    if (!this.tryReserveVoice(nowMs, durationMs)) {
      return false;
    }
    this.lastFxCategoryMs[idx] = nowMs;
    return true;
  }

  private computeAttenuation(x: number, y: number, listenerX: number, listenerY: number): number {
    const dist = Math.hypot(x - listenerX, y - listenerY);
    return Math.max(0.12, Math.min(1.0, 1.0 - dist / ATTENUATION_MAX_DIST));
  }

  private matchPrevKinematicProjectile(
    seatIndex: number,
    projType: string,
    x: number,
    y: number,
    dtTicks: number
  ): boolean {
    let bestIdx = -1;
    let bestDistSq = Infinity;
    for (let j = 0; j < this.prevKinProjCount; j++) {
      const prev = this.prevKinProjectiles[j];
      if (prev.matched || prev.seatIndex !== seatIndex || prev.projType !== projType) continue;
      const predX = prev.x + prev.vx * dtTicks;
      const predY = prev.y + prev.vy * dtTicks;
      const dx = x - predX;
      const dy = y - predY;
      const distSq = dx * dx + dy * dy;
      const speed = Math.hypot(prev.vx, prev.vy);
      const tol = Math.max(28, speed * dtTicks * 0.45 + 18);
      if (distSq <= tol * tol && distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIdx = j;
      }
    }
    if (bestIdx >= 0) {
      this.prevKinProjectiles[bestIdx].matched = true;
      return true;
    }
    return false;
  }

  private pushNextKinematicProjectile(
    x: number,
    y: number,
    vx: number,
    vy: number,
    seatIndex: number,
    projType: string
  ): void {
    const idx = this.nextKinProjCount++;
    if (idx < this.nextKinProjectiles.length) {
      const slot = this.nextKinProjectiles[idx];
      slot.x = x;
      slot.y = y;
      slot.vx = vx;
      slot.vy = vy;
      slot.seatIndex = seatIndex;
      slot.projType = projType;
      slot.matched = false;
    } else {
      this.nextKinProjectiles.push({
        x,
        y,
        vx,
        vy,
        seatIndex,
        projType,
        matched: false,
      });
    }
  }

  public ingestSnapshot(
    snap: SPAServerStateSnapshot,
    arenaW: number,
    mySeatIndex: number,
    nowMs: number,
    resetHistory: boolean,
    listenerPos?: { x: number; y: number }
  ): void {
    // Only emit combat SFX during live Active matches
    if (snap.phase !== MatchPhase.Active) {
      if (this.initialized) {
        this.reset();
      }
      return;
    }

    const roundChanged = this.lastRound >= 0 && snap.roundNumber !== this.lastRound;
    const staleGap = this.lastIngestMs > 0 && nowMs - this.lastIngestMs > 1200;
    const suppressAudio = !this.initialized || resetHistory || roundChanged || staleGap;

    let dtTicks = 3;
    if (this.lastTick >= 0 && snap.tick > this.lastTick) {
      dtTicks = Math.max(0.3, Math.min(21, snap.tick - this.lastTick));
    } else if (this.lastIngestMs > 0 && nowMs > this.lastIngestMs) {
      dtTicks = Math.max(0.3, Math.min(21, ((nowMs - this.lastIngestMs) / 1000) * 60));
    }

    this.lastRound = snap.roundNumber;
    this.lastTick = snap.tick;
    this.lastIngestMs = nowMs;
    this.seq++;

    // Resolve listener focus (camera pos if passed, else player's flagship/base, else arena center)
    let listenerX = listenerPos ? listenerPos.x : arenaW * 0.5;
    let listenerY = listenerPos ? listenerPos.y : (snap.arenaHeight || 1800) * 0.5;
    if (!listenerPos && mySeatIndex >= 0) {
      for (let i = 0; i < snap.units.length; i++) {
        const u = snap.units[i];
        if (u.seatIndex === mySeatIndex && (u.manualControl || u.isBase)) {
          listenerX = u.pos.x;
          listenerY = u.pos.y;
          if (u.manualControl || u.unitType === 'flagship') break;
        }
      }
    }

    // 1. Projectiles -> weapon launch SFX
    this.nextProjectileIds.clear();
    this.nextKinProjCount = 0;
    for (let i = 0; i < snap.projectiles.length; i++) {
      const p = snap.projectiles[i];
      const hasId = p.id.length > 0;
      if (hasId) {
        this.nextProjectileIds.add(p.id);
      }
      this.pushNextKinematicProjectile(
        p.pos.x,
        p.pos.y,
        p.vel.x,
        p.vel.y,
        p.seatIndex,
        p.projType
      );

      let isNew = false;
      if (!suppressAudio) {
        if (hasId) {
          if (!this.seenProjectileIds.has(p.id)) {
            isNew = !this.matchPrevKinematicProjectile(
              p.seatIndex,
              p.projType,
              p.pos.x,
              p.pos.y,
              dtTicks
            );
          }
        } else {
          isNew = !this.matchPrevKinematicProjectile(
            p.seatIndex,
            p.projType,
            p.pos.x,
            p.pos.y,
            dtTicks
          );
        }
      }

      if (isNew && this.tryReserveVoice(nowMs, 110)) {
        const isEnemy = mySeatIndex >= 0 && p.seatIndex !== mySeatIndex;
        switch (p.projType) {
          case 'torpedo':
            spAudio.playWeaponTorpedo(p.pos.x, arenaW, 1);
            break;
          case 'railgun':
            spAudio.playWeaponRailgun(p.pos.x, arenaW, false);
            break;
          case 'cryo':
          case 'vortex_mine':
          case 'nanite_pod':
            spAudio.playWeaponCryoLaunch(p.pos.x, arenaW);
            break;
          case 'rotary':
          case 'flak':
            spAudio.playWeaponRotary(p.pos.x, arenaW, isEnemy);
            break;
          case 'ion':
          case 'phase_dart':
            spAudio.playWeaponLaser(p.pos.x, arenaW, 2, isEnemy);
            break;
          default:
            spAudio.playWeaponLaser(p.pos.x, arenaW, 1, isEnemy);
            break;
        }
      }
    }
    const tmpProj = this.seenProjectileIds;
    this.seenProjectileIds = this.nextProjectileIds;
    this.nextProjectileIds = tmpProj;

    const tmpKin = this.prevKinProjectiles;
    this.prevKinProjectiles = this.nextKinProjectiles;
    this.nextKinProjectiles = tmpKin;
    this.prevKinProjCount = this.nextKinProjCount;
    this.nextKinProjCount = 0;

    // 2. Direct SPACombatFxEvent subscription with per-category throttle gates & distance attenuation
    if (!suppressAudio && snap.fxEvents && snap.fxEvents.length > 0) {
      for (let i = 0; i < snap.fxEvents.length; i++) {
        const fx = snap.fxEvents[i];
        const att = this.computeAttenuation(fx.pos.x, fx.pos.y, listenerX, listenerY);
        switch (fx.fxKind) {
          case CombatFxKind.KineticHit:
            if (this.canTriggerFx(fx.fxKind, nowMs, 55)) {
              spAudio.playImpactKinetic(fx.pos.x, arenaW, att);
            }
            break;
          case CombatFxKind.ThermalHit:
            if (this.canTriggerFx(fx.fxKind, nowMs, 90)) {
              spAudio.playImpactThermal(fx.pos.x, arenaW, att);
            }
            break;
          case CombatFxKind.EmpHit:
          case CombatFxKind.ChainArc:
            if (this.canTriggerFx(fx.fxKind, nowMs, 150)) {
              spAudio.playImpactEmp(fx.pos.x, arenaW, att);
            }
            break;
          case CombatFxKind.RailgunPierce:
            if (this.canTriggerFx(fx.fxKind, nowMs, 160)) {
              spAudio.playWeaponRailgun(fx.pos.x, arenaW, true);
            }
            break;
          case CombatFxKind.TorpedoDetonate:
            if (this.canTriggerFx(fx.fxKind, nowMs, 300)) {
              spAudio.playImpactTorpedoDetonate(fx.pos.x, arenaW, att);
            }
            break;
          case CombatFxKind.FlakBurst:
            if (this.canTriggerFx(fx.fxKind, nowMs, 140)) {
              spAudio.playImpactFlak(fx.pos.x, arenaW, att);
            }
            break;
          case CombatFxKind.FieldDeploy:
            if (this.canTriggerFx(fx.fxKind, nowMs, 200)) {
              spAudio.playFieldDeploy(fx.pos.x, arenaW, att);
            }
            break;
          case CombatFxKind.ShieldBreak:
            if (this.canTriggerFx(fx.fxKind, nowMs, 220)) {
              spAudio.playShieldBreak(fx.pos.x, arenaW);
            }
            break;
        }
      }
    }

    // 3. Unified Tactical Fields + Active Raycast Beams -> deploy SFX & 100ms-ramped looping hums
    this.nextFieldIds.clear();
    let maxFieldAtt = 0;
    const fields = snap.fields ?? [];
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      this.nextFieldIds.add(f.id);
      const att = this.computeAttenuation(f.pos.x, f.pos.y, listenerX, listenerY);
      if (att > maxFieldAtt) maxFieldAtt = att;
      if (!suppressAudio && !this.seenFieldIds.has(f.id) && this.tryReserveVoice(nowMs, 200)) {
        if (f.fieldKind === FieldKind.Cryo) {
          spAudio.playCryoDetonate(f.pos.x, arenaW);
        } else {
          spAudio.playFieldDeploy(f.pos.x, arenaW, att);
        }
      }
    }
    const tmpFields = this.seenFieldIds;
    this.seenFieldIds = this.nextFieldIds;
    this.nextFieldIds = tmpFields;

    let maxBeamAtt = 0;
    const beams = snap.beams ?? [];
    for (let i = 0; i < beams.length; i++) {
      const bm = beams[i];
      const mx = (bm.start.x + bm.end.x) * 0.5;
      const my = (bm.start.y + bm.end.y) * 0.5;
      const att = this.computeAttenuation(mx, my, listenerX, listenerY) * (0.55 + 0.45 * (bm.intensityQ8 / 255));
      if (att > maxBeamAtt) maxBeamAtt = att;
    }

    if (!suppressAudio) {
      spAudio.syncContinuousHums(beams.length > 0, maxBeamAtt, fields.length > 0, maxFieldAtt);
    } else {
      spAudio.syncContinuousHums(false, 0, false, 0);
    }

    // 4. Units -> shield impact and destruction SFX
    const prevUnitCount = this.trackedUnits.size;
    for (let i = 0; i < snap.units.length; i++) {
      const u = snap.units[i];
      const shieldRatio = computeUnitShieldRatio(u);
      const isEnemy = mySeatIndex >= 0 && u.seatIndex !== mySeatIndex;
      const isCapital = u.isBase || u.isCommandShip || u.unitType === 'flagship';
      const size = u.isBase ? 92 : getUnitSpriteSize(u.unitType);

      const prev = this.trackedUnits.get(u.id);
      if (prev) {
        if (!suppressAudio && shieldRatio >= 0 && prev.shieldRatio >= 0) {
          if (prev.shieldRatio - shieldRatio > 0.025 && this.tryReserveVoice(nowMs, 95)) {
            spAudio.playShieldHit(u.pos.x, arenaW);
          }
        }
        prev.x = u.pos.x;
        prev.y = u.pos.y;
        prev.shieldRatio = shieldRatio;
        prev.size = size;
        prev.isEnemy = isEnemy;
        prev.isCapital = isCapital;
        prev.lastSeenSeq = this.seq;
      } else {
        this.trackedUnits.set(u.id, {
          x: u.pos.x,
          y: u.pos.y,
          shieldRatio,
          size,
          isEnemy,
          isCapital,
          lastSeenSeq: this.seq,
        });
      }
    }

    this.vanishedScratch.length = 0;
    for (const [id, tracked] of this.trackedUnits) {
      if (tracked.lastSeenSeq !== this.seq) {
        this.vanishedScratch.push(tracked);
        this.trackedUnits.delete(id);
      }
    }

    const isBulkReset =
      snap.units.length === 0 ||
      (prevUnitCount >= 4 && this.vanishedScratch.length > Math.max(3, prevUnitCount * 0.4));

    if (!suppressAudio && !isBulkReset) {
      for (let i = 0; i < this.vanishedScratch.length; i++) {
        const dead = this.vanishedScratch[i];
        if (this.tryReserveVoice(nowMs, dead.isCapital ? 420 : 240)) {
          spAudio.playShipExplode(dead.x, arenaW, dead.size, dead.isEnemy, dead.isCapital);
        }
      }
    }

    // 5. Discrete Arena economy / elimination events
    for (let i = 0; i < snap.events.length; i++) {
      const ev = snap.events[i];
      if (this.seenEventIds.has(ev.eventId)) continue;
      this.seenEventIds.add(ev.eventId);
      if (this.seenEventIds.size > 400) {
        const oldest = this.seenEventIds.values().next().value;
        if (oldest !== undefined) this.seenEventIds.delete(oldest);
      }
      if (suppressAudio) continue;

      const isOwnSeat = mySeatIndex >= 0 && ev.seatIndex === mySeatIndex;
      const victimSeatIdx = ev.targetSeatIndex >= 0 ? ev.targetSeatIndex : ev.seatIndex;
      const isOwnVictim = mySeatIndex >= 0 && victimSeatIdx === mySeatIndex;
      if (ev.kind === ArenaEventKind.SeatEliminated) {
        spAudio.playShipExplode(ev.pos.x, arenaW, 96, !isOwnSeat, true);
      } else if (ev.kind === ArenaEventKind.BaseUnderAttack) {
        if (isOwnVictim) {
          spAudio.playBaseUnderAttackAlarm(ev.pos.x, arenaW);
        }
      } else if (ev.kind === ArenaEventKind.CargoStolen) {
        if (isOwnSeat) {
          spAudio.playPayoutWin(Math.max(100, ev.amount || 100), 10, true, ev.pos.x, arenaW);
        } else if (isOwnVictim) {
          spAudio.playCargoStolenWarning(ev.pos.x, arenaW);
        }
      } else if (
        isOwnSeat &&
        (ev.kind === ArenaEventKind.CargoDelivered ||
          ev.kind === ArenaEventKind.ResourceMilestone)
      ) {
        spAudio.playPayoutWin(Math.max(100, ev.amount || 100), 2, true, ev.pos.x, arenaW);
      }
    }

    this.initialized = true;
  }
}
