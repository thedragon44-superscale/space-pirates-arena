// src/hooks/useMatchTelemetryStream.ts
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import {
  ArenaEventKind,
  MatchPhase,
  type SPASeatSnapshot,
  type SPAServerStateSnapshot,
} from '../parsers/spacePiratesArenaCodec';
import type { SPAConfigSnapshot } from '../services/spaService';
import type { SPAHudState } from './useSpacePiratesArenaSocket';

export type MatchTelemetryTone = 'danger' | 'amber' | 'emerald' | 'cyan';

export interface MatchTelemetryEntry {
  id: string;
  timestamp: string;
  tag: string;
  tone: MatchTelemetryTone;
  message: string;
  seatIndex: number | null;
  repeatCount: number;
  createdAtMs: number;
}

export interface UseMatchTelemetryStreamParams {
  hud: SPAHudState;
  mySeatIndex: number;
  latestStateRef: MutableRefObject<SPAServerStateSnapshot | null>;
  subscribeServerEvents?: (listener: (snapshot: SPAServerStateSnapshot) => void) => () => void;
  config: SPAConfigSnapshot | null;
}

export interface UseMatchTelemetryStreamResult {
  events: readonly MatchTelemetryEntry[];
  pushDeployEcho: (squadName: string, cost: number) => void;
}

const MAX_STREAM_ITEMS = 14;
const MAX_SEEN_EVENT_IDS = 512;
const BASE_ATTACK_COALESCE_MS = 5000;
const WIPE_COALESCE_MS = 1200;
const HAUL_COALESCE_MS = 1500;

interface WipeBucket {
  entryId: string;
  updatedAtMs: number;
  totalLost: number;
  countsByType: Map<string, number>;
}

interface HaulBucket {
  entryId: string;
  updatedAtMs: number;
  totalDelta: number;
  hits: number;
}

interface AttackBucket {
  entryId: string;
  updatedAtMs: number;
  hits: number;
}

function formatMatchTimestamp(elapsedTicks: number): string {
  const totalSec = Math.max(0, Math.floor((elapsedTicks || 0) / 60));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDollars(amount: number): string {
  return Math.max(0, Math.round(amount)).toLocaleString('en-US');
}

function resolveUnitLabel(unitType: string, config: SPAConfigSnapshot | null): string {
  const display = config?.units?.[unitType]?.displayName?.trim();
  if (display) return display.toUpperCase();
  return unitType.replace(/_/g, ' ').toUpperCase();
}

function resolveFlagshipLossLocksDeploy(
  config: SPAConfigSnapshot | null,
  gameModeKey: string
): boolean {
  const mode = config?.gameModes?.find((m) => m.modeKey === gameModeKey);
  return Boolean(mode?.rules?.flagshipLossLocksDeploy);
}

function formatWipeMessage(
  totalLost: number,
  countsByType: Map<string, number>,
  config: SPAConfigSnapshot | null
): string {
  const sorted = Array.from(countsByType.entries()).sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 3).map(([unitType, count]) => {
    const label = resolveUnitLabel(unitType, config);
    return count > 1 ? `${label} ×${count}` : label;
  });
  if (sorted.length > 3) {
    top.push(`+${sorted.length - 3}`);
  }
  const unitWord = totalLost === 1 ? 'UNIT' : 'UNITS';
  return `${totalLost} ${unitWord} LOST · ${top.join(', ')}`;
}

function upsertTop(
  list: MatchTelemetryEntry[],
  entry: MatchTelemetryEntry
): MatchTelemetryEntry[] {
  const filtered = list.filter((item) => item.id !== entry.id);
  filtered.unshift(entry);
  if (filtered.length > MAX_STREAM_ITEMS) {
    filtered.length = MAX_STREAM_ITEMS;
  }
  return filtered;
}

export function useMatchTelemetryStream({
  hud,
  mySeatIndex,
  latestStateRef,
  subscribeServerEvents,
  config,
}: UseMatchTelemetryStreamParams): UseMatchTelemetryStreamResult {
  const [events, setEvents] = useState<MatchTelemetryEntry[]>([]);

  const seqRef = useRef<number>(0);
  const seededRef = useRef<boolean>(false);
  const prevResetKeyRef = useRef<string>('');
  const prevSeatsRef = useRef<Map<number, SPASeatSnapshot>>(new Map());
  const prevUnitsRef = useRef<Map<number, Map<string, string>>>(new Map());
  const seenEventIdsRef = useRef<Set<number>>(new Set());
  const wipeBucketsRef = useRef<Map<number, WipeBucket>>(new Map());
  const haulBucketsRef = useRef<Map<number, HaulBucket>>(new Map());
  const attackBucketsRef = useRef<Map<number, AttackBucket>>(new Map());

  const liveContextRef = useRef({
    elapsedTicks: hud.elapsedTicks,
    phase: hud.phase,
    mySeatIndex,
    gameModeKey: hud.gameModeKey,
    config,
  });
  liveContextRef.current = {
    elapsedTicks: hud.elapsedTicks,
    phase: hud.phase,
    mySeatIndex,
    gameModeKey: hud.gameModeKey,
    config,
  };

  const nextId = useCallback((prefix: string): string => {
    seqRef.current += 1;
    return `${prefix}-${seqRef.current}`;
  }, []);

  const ingestAuthoritativeEvents = useCallback(
    (snap: SPAServerStateSnapshot): MatchTelemetryEntry[] => {
      if (snap.phase !== MatchPhase.Active || !Array.isArray(snap.events) || snap.events.length === 0) {
        return [];
      }
      if (!seededRef.current) return [];

      const ctx = liveContextRef.current;
      const seatIdxMine = ctx.mySeatIndex;
      const isObserver = seatIdxMine < 0;
      const now = performance.now();
      const ts = formatMatchTimestamp(snap.elapsedTicks || ctx.elapsedTicks);
      const seatTagFor = (seatIdx: number): number | null =>
        isObserver && seatIdx >= 0 ? seatIdx : null;

      const seatLookup = new Map<number, SPASeatSnapshot>();
      for (const s of snap.seats) {
        seatLookup.set(s.seatIndex, s);
      }

      const updates: MatchTelemetryEntry[] = [];
      for (const ev of snap.events) {
        if (ev.eventId <= 0 || seenEventIdsRef.current.has(ev.eventId)) continue;
        seenEventIdsRef.current.add(ev.eventId);

        switch (ev.kind) {
          case ArenaEventKind.BaseUnderAttack: {
            const victimSeatIdx =
              ev.targetSeatIndex >= 0 ? ev.targetSeatIndex : ev.seatIndex;
            if (!isObserver && victimSeatIdx !== seatIdxMine) break;
            const victimSeat = seatLookup.get(victimSeatIdx);
            const activeMode =
              ctx.config?.gameModes?.find((m) => m.modeKey === (snap.gameModeKey || ctx.gameModeKey)) ??
              null;
            const hasDedicatedBase = Boolean(
              snap.units?.some(
                (u) => u.isBase && u.unitType !== 'flagship' && u.seatIndex === victimSeatIdx
              )
            );
            const baseUsesCapitalAsHealth = Boolean(
              hasDedicatedBase && (activeMode ? activeMode.rules.baseHealthIsResource : true)
            );
            const statusText = baseUsesCapitalAsHealth
              ? `CAP $${formatDollars(victimSeat?.resourceCurrent ?? 0)}`
              : `SHD ${
                  victimSeat && victimSeat.baseShieldMax > 0
                    ? Math.max(
                        0,
                        Math.min(
                          100,
                          Math.round((victimSeat.baseShield / victimSeat.baseShieldMax) * 100)
                        )
                      )
                    : 0
                }%`;
            const existing = attackBucketsRef.current.get(victimSeatIdx);
            if (existing && now - existing.updatedAtMs <= BASE_ATTACK_COALESCE_MS) {
              existing.updatedAtMs = now;
              existing.hits += 1;
              updates.push({
                id: existing.entryId,
                timestamp: ts,
                tag: 'ALERT',
                tone: 'danger',
                message: `BASE UNDER ATTACK · ${statusText}`,
                seatIndex: seatTagFor(victimSeatIdx),
                repeatCount: existing.hits,
                createdAtMs: now,
              });
            } else {
              const entryId = nextId('alert');
              attackBucketsRef.current.set(victimSeatIdx, {
                entryId,
                updatedAtMs: now,
                hits: 1,
              });
              updates.push({
                id: entryId,
                timestamp: ts,
                tag: 'ALERT',
                tone: 'danger',
                message: `BASE UNDER ATTACK · ${statusText}`,
                seatIndex: seatTagFor(victimSeatIdx),
                repeatCount: 1,
                createdAtMs: now,
              });
            }
            break;
          }

          case ArenaEventKind.CargoStolen: {
            const involvesMe =
              isObserver ||
              ev.seatIndex === seatIdxMine ||
              ev.targetSeatIndex === seatIdxMine;
            if (!involvesMe) break;

            const prevMy = !isObserver ? prevSeatsRef.current.get(seatIdxMine) : undefined;
            const currMy = !isObserver ? seatLookup.get(seatIdxMine) : undefined;
            const gainedStolen = Boolean(
              prevMy && currMy && currMy.totalStolen > prevMy.totalStolen
            );
            const isHeist =
              !isObserver &&
              (gainedStolen ||
                (ev.seatIndex === seatIdxMine && ev.targetSeatIndex !== seatIdxMine));

            if (isHeist) {
              updates.push({
                id: nextId('heist'),
                timestamp: ts,
                tag: 'HEIST',
                tone: 'emerald',
                message: `CARGO STOLEN · +$${formatDollars(ev.amount)}`,
                seatIndex: null,
                repeatCount: 1,
                createdAtMs: now,
              });
            } else {
              const attrSeat =
                ev.targetSeatIndex >= 0 ? ev.targetSeatIndex : ev.seatIndex;
              updates.push({
                id: nextId('stolen'),
                timestamp: ts,
                tag: 'STOLEN',
                tone: 'amber',
                message: `CARGO STOLEN · $${formatDollars(ev.amount)}`,
                seatIndex: seatTagFor(attrSeat),
                repeatCount: 1,
                createdAtMs: now,
              });
            }
            break;
          }

          case ArenaEventKind.CargoDropped: {
            const attrSeat = ev.seatIndex >= 0 ? ev.seatIndex : ev.targetSeatIndex;
            if (
              !isObserver &&
              ev.seatIndex !== seatIdxMine &&
              ev.targetSeatIndex !== seatIdxMine
            ) {
              break;
            }
            updates.push({
              id: nextId('cargo'),
              timestamp: ts,
              tag: 'CARGO',
              tone: 'amber',
              message: `CARGO DROPPED · $${formatDollars(ev.amount)}`,
              seatIndex: seatTagFor(attrSeat),
              repeatCount: 1,
              createdAtMs: now,
            });
            break;
          }

          case ArenaEventKind.ResourceMilestone: {
            const attrSeat = ev.seatIndex >= 0 ? ev.seatIndex : ev.targetSeatIndex;
            if (!isObserver && attrSeat !== seatIdxMine) break;
            updates.push({
              id: nextId('goal'),
              timestamp: ts,
              tag: 'GOAL',
              tone: 'emerald',
              message: (ev.label?.trim() || 'CAPITAL MILESTONE').toUpperCase(),
              seatIndex: seatTagFor(attrSeat),
              repeatCount: 1,
              createdAtMs: now,
            });
            break;
          }

          case ArenaEventKind.SeatEliminated: {
            const attrSeat =
              ev.targetSeatIndex >= 0 ? ev.targetSeatIndex : ev.seatIndex;
            if (
              !isObserver &&
              ev.seatIndex !== seatIdxMine &&
              ev.targetSeatIndex !== seatIdxMine
            ) {
              break;
            }
            updates.push({
              id: nextId('elim'),
              timestamp: ts,
              tag: 'ELIM',
              tone: 'danger',
              message: (ev.label?.trim() || 'SEAT ELIMINATED').toUpperCase(),
              seatIndex: seatTagFor(attrSeat),
              repeatCount: 1,
              createdAtMs: now,
            });
            break;
          }

          default:
            break;
        }
      }

      if (seenEventIdsRef.current.size > MAX_SEEN_EVENT_IDS) {
        const activeIds = new Set(snap.events.map((e) => e.eventId));
        for (const id of seenEventIdsRef.current) {
          if (seenEventIdsRef.current.size <= MAX_SEEN_EVENT_IDS) break;
          if (!activeIds.has(id)) {
            seenEventIdsRef.current.delete(id);
          }
        }
      }

      return updates;
    },
    [nextId]
  );

  // Immediately ingest short-lived server ArenaEvents on decode so 250ms TTL events are never missed behind the HUD throttle
  useEffect(() => {
    if (!subscribeServerEvents) return;
    return subscribeServerEvents((snap) => {
      const immediate = ingestAuthoritativeEvents(snap);
      if (immediate.length === 0) return;
      setEvents((prev) => {
        let next = prev;
        for (const item of immediate) {
          next = upsertTop(next, item);
        }
        return next;
      });
    });
  }, [subscribeServerEvents, ingestAuthoritativeEvents]);

  const resetInternalState = useCallback(() => {
    seededRef.current = false;
    prevSeatsRef.current.clear();
    prevUnitsRef.current.clear();
    seenEventIdsRef.current.clear();
    wipeBucketsRef.current.clear();
    haulBucketsRef.current.clear();
    attackBucketsRef.current.clear();
    setEvents((prev) => (prev.length === 0 ? prev : []));
  }, []);

  const pushDeployEcho = useCallback(
    (squadName: string, cost: number) => {
      const ctx = liveContextRef.current;
      if (ctx.phase !== MatchPhase.Active) return;
      const trimmed = squadName.trim();
      if (!trimmed) return;
      const now = performance.now();
      const entry: MatchTelemetryEntry = {
        id: nextId('deploy'),
        timestamp: formatMatchTimestamp(ctx.elapsedTicks),
        tag: 'DEPLOY',
        tone: 'cyan',
        message: `${trimmed.toUpperCase()} · -$${formatDollars(cost)}`,
        seatIndex: null,
        repeatCount: 1,
        createdAtMs: now,
      };
      setEvents((prev) => upsertTop(prev, entry));
    },
    [nextId]
  );

  // Reset cleanly on roomId, roundNumber, or transition into Lobby / Countdown
  useEffect(() => {
    const resetKey = `${hud.roomId}:${hud.roundNumber}`;
    const inPreMatch =
      hud.phase === MatchPhase.Lobby || hud.phase === MatchPhase.Countdown;
    if (prevResetKeyRef.current !== resetKey || inPreMatch) {
      prevResetKeyRef.current = resetKey;
      resetInternalState();
    }
  }, [hud.roomId, hud.roundNumber, hud.phase, resetInternalState]);

  // Reset baselines if player swaps seats or switches observer <-> active
  const prevSeatIndexRef = useRef<number>(mySeatIndex);
  useEffect(() => {
    if (prevSeatIndexRef.current !== mySeatIndex) {
      prevSeatIndexRef.current = mySeatIndex;
      resetInternalState();
    }
  }, [mySeatIndex, resetInternalState]);

  // Evaluate authoritative server events + snapshot diffs strictly on throttled HUD ticks
  useEffect(() => {
    if (hud.phase !== MatchPhase.Active) return;

    const snap = latestStateRef.current;
    const now = performance.now();
    const ts = formatMatchTimestamp(hud.elapsedTicks);
    const isObserver = mySeatIndex < 0;

    // Build current seat map & unit map for tracked seats
    const currSeats = new Map<number, SPASeatSnapshot>();
    for (const seat of hud.seats) {
      if (!seat.occupied) continue;
      if (!isObserver && seat.seatIndex !== mySeatIndex) continue;
      currSeats.set(seat.seatIndex, seat);
    }

    const currUnitsBySeat = new Map<number, Map<string, string>>();
    if (snap && Array.isArray(snap.units)) {
      for (const u of snap.units) {
        if (u.isBase || u.isCommandShip) continue;
        if (!isObserver && u.seatIndex !== mySeatIndex) continue;
        let seatMap = currUnitsBySeat.get(u.seatIndex);
        if (!seatMap) {
          seatMap = new Map<string, string>();
          currUnitsBySeat.set(u.seatIndex, seatMap);
        }
        seatMap.set(u.id, u.unitType);
      }
    }

    // Seed baseline on first Active sample to prevent spurious initial diffs on join/start
    if (!seededRef.current) {
      seededRef.current = true;
      prevSeatsRef.current = currSeats;
      prevUnitsRef.current = currUnitsBySeat;
      if (snap && Array.isArray(snap.events)) {
        for (const ev of snap.events) {
          if (ev.eventId > 0) seenEventIdsRef.current.add(ev.eventId);
        }
      }
      return;
    }

    const updates: MatchTelemetryEntry[] = [];
    const seatTagFor = (seatIdx: number): number | null =>
      isObserver && seatIdx >= 0 ? seatIdx : null;

    // 1. Authoritative server events (deduplicated by eventId; fallback if caller omitted subscribeServerEvents)
    if (snap && Array.isArray(snap.events) && snap.events.length > 0) {
      const authUpdates = ingestAuthoritativeEvents(snap);
      for (const item of authUpdates) {
        updates.push(item);
      }
    }

    // 2. Client-side snapshot diffing per tracked seat
    const flagshipLossLocksDeploy = resolveFlagshipLossLocksDeploy(
      config,
      hud.gameModeKey
    );

    for (const [seatIdx, currSeat] of currSeats.entries()) {
      const prevSeat = prevSeatsRef.current.get(seatIdx);
      if (!prevSeat) continue;

      // 2a. Unit / Squad Wipe (coalesced within 1.2s)
      const prevUnits = prevUnitsRef.current.get(seatIdx);
      const currUnits = currUnitsBySeat.get(seatIdx);
      if (prevUnits && prevUnits.size > 0) {
        const lostTypes: string[] = [];
        for (const [unitId, unitType] of prevUnits.entries()) {
          if (!currUnits || !currUnits.has(unitId)) {
            lostTypes.push(unitType);
          }
        }
        if (lostTypes.length > 0) {
          const existing = wipeBucketsRef.current.get(seatIdx);
          if (existing && now - existing.updatedAtMs <= WIPE_COALESCE_MS) {
            existing.updatedAtMs = now;
            existing.totalLost += lostTypes.length;
            for (const t of lostTypes) {
              existing.countsByType.set(t, (existing.countsByType.get(t) ?? 0) + 1);
            }
            updates.push({
              id: existing.entryId,
              timestamp: ts,
              tag: 'WIPE',
              tone: 'danger',
              message: formatWipeMessage(existing.totalLost, existing.countsByType, config),
              seatIndex: seatTagFor(seatIdx),
              repeatCount: 1,
              createdAtMs: now,
            });
          } else {
            const counts = new Map<string, number>();
            for (const t of lostTypes) {
              counts.set(t, (counts.get(t) ?? 0) + 1);
            }
            const entryId = nextId('wipe');
            wipeBucketsRef.current.set(seatIdx, {
              entryId,
              updatedAtMs: now,
              totalLost: lostTypes.length,
              countsByType: counts,
            });
            updates.push({
              id: entryId,
              timestamp: ts,
              tag: 'WIPE',
              tone: 'danger',
              message: formatWipeMessage(lostTypes.length, counts, config),
              seatIndex: seatTagFor(seatIdx),
              repeatCount: 1,
              createdAtMs: now,
            });
          }
        }
      }

      // 2b. Harvester Loss & Stall
      if (currSeat.activeHarvesterCount < prevSeat.activeHarvesterCount) {
        updates.push({
          id: nextId('harv'),
          timestamp: ts,
          tag: 'HARV',
          tone: 'amber',
          message: `HARVESTER LOST (${currSeat.activeHarvesterCount} LEFT)`,
          seatIndex: seatTagFor(seatIdx),
          repeatCount: 1,
          createdAtMs: now,
        });
        if (currSeat.activeHarvesterCount === 0 && !currSeat.eliminated) {
          updates.push({
            id: nextId('stall'),
            timestamp: ts,
            tag: 'STALL',
            tone: 'amber',
            message: '0 HARVESTERS ACTIVE',
            seatIndex: seatTagFor(seatIdx),
            repeatCount: 1,
            createdAtMs: now,
          });
        }
      }

      // 2c. Shield Depletion & Flagship Loss
      if (
        prevSeat.baseShield > 0 &&
        currSeat.baseShield <= 0 &&
        (currSeat.baseAlive || currSeat.flagshipAlive) &&
        !currSeat.eliminated
      ) {
        updates.push({
          id: nextId('shield'),
          timestamp: ts,
          tag: 'SHIELD',
          tone: 'danger',
          message: 'SHIELD DEPLETED',
          seatIndex: seatTagFor(seatIdx),
          repeatCount: 1,
          createdAtMs: now,
        });
      }

      if (prevSeat.flagshipAlive && !currSeat.flagshipAlive) {
        updates.push({
          id: nextId('lock'),
          timestamp: ts,
          tag: 'LOCK',
          tone: 'danger',
          message: flagshipLossLocksDeploy
            ? 'FLAGSHIP LOST — DEPLOY LOCKED'
            : 'FLAGSHIP DESTROYED',
          seatIndex: seatTagFor(seatIdx),
          repeatCount: 1,
          createdAtMs: now,
        });
      }

      // 2d. Cargo Delivery Confirmation (coalesced within 1.5s)
      if (currSeat.totalHarvested > prevSeat.totalHarvested) {
        const delta = currSeat.totalHarvested - prevSeat.totalHarvested;
        const existing = haulBucketsRef.current.get(seatIdx);
        if (existing && now - existing.updatedAtMs <= HAUL_COALESCE_MS) {
          existing.updatedAtMs = now;
          existing.totalDelta += delta;
          existing.hits += 1;
          updates.push({
            id: existing.entryId,
            timestamp: ts,
            tag: 'HAUL',
            tone: 'emerald',
            message: `DELIVERED +$${formatDollars(existing.totalDelta)}`,
            seatIndex: seatTagFor(seatIdx),
            repeatCount: existing.hits,
            createdAtMs: now,
          });
        } else {
          const entryId = nextId('haul');
          haulBucketsRef.current.set(seatIdx, {
            entryId,
            updatedAtMs: now,
            totalDelta: delta,
            hits: 1,
          });
          updates.push({
            id: entryId,
            timestamp: ts,
            tag: 'HAUL',
            tone: 'emerald',
            message: `DELIVERED +$${formatDollars(delta)}`,
            seatIndex: seatTagFor(seatIdx),
            repeatCount: 1,
            createdAtMs: now,
          });
        }
      }
    }

    prevSeatsRef.current = currSeats;
    prevUnitsRef.current = currUnitsBySeat;

    if (updates.length > 0) {
      setEvents((prev) => {
        let next = prev;
        for (const item of updates) {
          next = upsertTop(next, item);
        }
        return next;
      });
    }
  }, [
    hud.tick,
    hud.elapsedTicks,
    hud.phase,
    hud.seats,
    hud.gameModeKey,
    mySeatIndex,
    latestStateRef,
    config,
    ingestAuthoritativeEvents,
    nextId,
  ]);

  return { events, pushDeployEcho };
}
