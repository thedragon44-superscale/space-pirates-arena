// src/audio/combatAudioBridge.ts
// Zero-GC snapshot differ that routes live Arena & Campaign combat telemetry
// (weapon fire, cryo detonations, shield hits/breaks, ship explosions, cargo payouts)
// into SpacePiratesAudioEngine with stereo panning and warmup/reset suppression.
import {
  ArenaEventKind,
  MatchPhase,
  type SPAServerStateSnapshot,
  type SPAUnitSnapshot,
} from '../parsers/spacePiratesArenaCodec';
import { getUnitSpriteSize } from '../renderer/spriteRegistry';
import { spAudio } from './spacePiratesAudio';

interface TrackedAudioUnit {
  x: number;
  shieldRatio: number;
  size: number;
  isEnemy: boolean;
  isCapital: boolean;
  lastSeenSeq: number;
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
  private lastIngestMs = 0;
  private seq = 0;

  private seenProjectileIds = new Set<string>();
  private nextProjectileIds = new Set<string>();
  private seenCryoIds = new Set<number>();
  private nextCryoIds = new Set<number>();
  private seenEventIds = new Set<number>();
  private trackedUnits = new Map<string, TrackedAudioUnit>();
  private vanishedScratch: TrackedAudioUnit[] = [];

  public reset(): void {
    this.initialized = false;
    this.lastRound = -1;
    this.lastIngestMs = 0;
    this.seenProjectileIds.clear();
    this.nextProjectileIds.clear();
    this.seenCryoIds.clear();
    this.nextCryoIds.clear();
    this.seenEventIds.clear();
    this.trackedUnits.clear();
    this.vanishedScratch.length = 0;
  }

  public ingestSnapshot(
    snap: SPAServerStateSnapshot,
    arenaW: number,
    mySeatIndex: number,
    nowMs: number,
    resetHistory: boolean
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

    this.lastRound = snap.roundNumber;
    this.lastIngestMs = nowMs;
    this.seq++;

    // 1. Projectiles -> weapon launch SFX
    this.nextProjectileIds.clear();
    for (let i = 0; i < snap.projectiles.length; i++) {
      const p = snap.projectiles[i];
      this.nextProjectileIds.add(p.id);
      if (!suppressAudio && !this.seenProjectileIds.has(p.id)) {
        const isEnemy = mySeatIndex >= 0 && p.seatIndex !== mySeatIndex;
        switch (p.projType) {
          case 'torpedo':
            spAudio.playWeaponTorpedo(p.pos.x, arenaW, 1);
            break;
          case 'railgun':
            spAudio.playWeaponRailgun(p.pos.x, arenaW, false);
            break;
          case 'cryo':
            spAudio.playWeaponCryoLaunch(p.pos.x, arenaW);
            break;
          case 'ion':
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

    // 2. Cryo AoE clouds -> cryo detonation SFX
    this.nextCryoIds.clear();
    for (let i = 0; i < snap.cryoClouds.length; i++) {
      const c = snap.cryoClouds[i];
      this.nextCryoIds.add(c.id);
      if (!suppressAudio && !this.seenCryoIds.has(c.id)) {
        spAudio.playCryoDetonate(c.pos.x, arenaW);
      }
    }
    const tmpCryo = this.seenCryoIds;
    this.seenCryoIds = this.nextCryoIds;
    this.nextCryoIds = tmpCryo;

    // 3. Units -> shield impact, shield break, and destruction SFX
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
          if (prev.shieldRatio > 0.01 && shieldRatio <= 0.001) {
            spAudio.playShieldBreak(u.pos.x, arenaW);
          } else if (prev.shieldRatio - shieldRatio > 0.02) {
            spAudio.playShieldHit(u.pos.x, arenaW);
          }
        }
        prev.x = u.pos.x;
        prev.shieldRatio = shieldRatio;
        prev.size = size;
        prev.isEnemy = isEnemy;
        prev.isCapital = isCapital;
        prev.lastSeenSeq = this.seq;
      } else {
        this.trackedUnits.set(u.id, {
          x: u.pos.x,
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
        spAudio.playShipExplode(dead.x, arenaW, dead.size, dead.isEnemy, dead.isCapital);
      }
    }

    // 4. Discrete Arena economy / elimination events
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
      if (ev.kind === ArenaEventKind.SeatEliminated) {
        spAudio.playShipExplode(ev.pos.x, arenaW, 96, !isOwnSeat, true);
      } else if (
        ev.kind === ArenaEventKind.CargoStolen ||
        (isOwnSeat &&
          (ev.kind === ArenaEventKind.CargoDelivered ||
            ev.kind === ArenaEventKind.ResourceMilestone))
      ) {
        const mult = ev.kind === ArenaEventKind.CargoStolen ? 10 : 2;
        spAudio.playPayoutWin(Math.max(100, ev.amount || 100), mult, isOwnSeat, ev.pos.x, arenaW);
      }
    }

    this.initialized = true;
  }
}
