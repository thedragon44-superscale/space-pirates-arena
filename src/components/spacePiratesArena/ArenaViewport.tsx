// src/components/spacePiratesArena/ArenaViewport.tsx
import React, { useEffect, useMemo, useRef } from 'react';
import {
  ARENA_SEAT_COLORS,
  CARDINAL_SEATS,
  getDefaultCornerAnchors,
} from '../../config/arenaSeats';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import { CombatAudioBridge } from '../../audio/combatAudioBridge';
import {
  ArenaEventKind,
  FlagshipNavMode,
  MatchPhase,
  ResourceType,
  SPAServerStateSnapshot,
  SPAUnitSnapshot,
  SeatKind,
} from '../../parsers/spacePiratesArenaCodec';
import {
  SPAResource,
  SPAUnitConfig,
  resolveArenaUnitSizePx,
} from '../../services/spaService';
import {
  getLatestWsReceiptMs,
  recordArenaViewportMount,
  recordArenaViewportRender,
  recordInterpolationStats,
} from '../../services/diagnosticsCollector';
import { createViewportRenderer } from '../../renderer/createRenderer';
import { screenToWorld } from '../../renderer/viewportCamera';
import {
  InterpolationSnapshot,
  InterpolationTelemetryOut,
  ServerClockJitterTracker,
  getInterpolatedUnits,
} from '../../renderer/interpolation';
import { getUnitSpriteSize } from '../../renderer/spriteRegistry';
import type { GlowColor } from '../../renderer/vfxSprites';
import { DEFAULT_CARGO_BOX_COLOR, resolveCargoBoxColor } from '../../renderer/cargoBoxVector';
import type {
  RenderBeacon,
  RenderCargoBox,
  RenderCryoCloud,
  RenderFloatingText,
  RenderLegacyRock,
  RenderProjectile,
  RenderUnit,
  RenderUnitLabel,
  ViewportFrameState,
  ViewportRenderer,
} from '../../renderer/viewportRenderer';

export { ARENA_SEAT_COLORS };

const SEAT_PLUME_COLORS: readonly GlowColor[] = CARDINAL_SEATS.map((s) => s.plumeColor);

export interface ArenaViewportProps {
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  consumeLatestSnapshot?: () => SPAServerStateSnapshot | null;
  resources: Record<string, SPAResource>;
  units?: Record<string, SPAUnitConfig>;
  mySeatIndex?: number;
  manualControlEnabled?: boolean;
  onFlagshipAimChange?: (aimX: number, aimY: number, isFiring: boolean, immediate?: boolean) => void;
  onRightClickMenu?: () => void;
}

interface FloatingArenaPopup {
  eventId: number;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  durationMs: number;
  bornMs: number;
}

function getArenaSpriteSize(
  u: SPAUnitSnapshot,
  unitConfigs?: Record<string, SPAUnitConfig>
): number {
  const cfg = unitConfigs?.[u.unitType];
  if (cfg && typeof cfg.unitSizePx === 'number' && cfg.unitSizePx > 0) {
    return resolveArenaUnitSizePx(u.unitType, cfg.unitSizePx, u.isBase, cfg.weightClass);
  }
  if (u.isBase) {
    const baseCfg = unitConfigs?.['corner_base'];
    if (baseCfg && baseCfg.unitSizePx > 0) {
      return resolveArenaUnitSizePx('corner_base', baseCfg.unitSizePx, true, baseCfg.weightClass);
    }
    return 118;
  }
  switch (u.unitType) {
    case 'viper_interceptor':
      return 46;
    case 'assault_gunship':
    case 'lancer_corvette':
      return 56;
    case 'cryo_flak':
    case 'command_escort':
    case 'mining_barge':
    case 'plasma_skimmer':
      return 62;
    case 'grav_extractor':
    case 'torpedo_bomber':
      return 72;
    case 'battalion_command_ship':
    case 'flagship':
      return 90;
    default:
      return getUnitSpriteSize(u.unitType);
  }
}

export const ArenaViewport: React.FC<ArenaViewportProps> = ({
  latestStateRef,
  consumeLatestSnapshot,
  resources,
  units: unitConfigs,
  mySeatIndex = -1,
  manualControlEnabled = false,
  onFlagshipAimChange,
  onRightClickMenu,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isFiringRef = useRef<boolean>(false);
  const lastAimRef = useRef<{ x: number; y: number; valid: boolean }>({ x: 0, y: 0, valid: false });
  const manualControlRef = useRef<boolean>(manualControlEnabled);
  manualControlRef.current = manualControlEnabled;
  const onAimChangeRef = useRef(onFlagshipAimChange);
  onAimChangeRef.current = onFlagshipAimChange;
  const onRightClickRef = useRef(onRightClickMenu);
  onRightClickRef.current = onRightClickMenu;
  const seenEventIdsRef = useRef<Set<number>>(new Set());
  const activePopupsRef = useRef<FloatingArenaPopup[]>([]);
  const unitHistoryRef = useRef<InterpolationSnapshot<SPAUnitSnapshot>[]>([]);
  const clockTrackerRef = useRef<ServerClockJitterTracker>(new ServerClockJitterTracker());
  const combatAudioRef = useRef<CombatAudioBridge>(new CombatAudioBridge());
  const lastSnapTickRef = useRef<number>(-1);
  const lastRoundRef = useRef<number>(-1);
  const lastSnapTimeRef = useRef<number>(0);
  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const resolutionScale = useSettingsStore((s) => s.resolutionScale);

  const colorByResourceEnum = useMemo(() => {
    const map: Record<number, string> = {
      [ResourceType.Metal]: '#94a3b8',
      [ResourceType.Ore]: '#d97706',
      [ResourceType.Isotope]: '#22c55e',
      [ResourceType.PlasmaGas]: '#a855f7',
      [ResourceType.GravitonCore]: '#38bdf8',
    };
    for (const r of Object.values(resources)) {
      map[r.enumCode] = r.colorHex;
    }
    return map;
  }, [resources]);

  const colorMapRef = useRef(colorByResourceEnum);
  useEffect(() => {
    colorMapRef.current = colorByResourceEnum;
  }, [colorByResourceEnum]);

  const unitConfigsRef = useRef(unitConfigs);
  useEffect(() => {
    unitConfigsRef.current = unitConfigs;
  }, [unitConfigs]);

  const mySeatIndexRef = useRef(mySeatIndex);
  useEffect(() => {
    mySeatIndexRef.current = mySeatIndex;
  }, [mySeatIndex]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    let destroyed = false;
    let rafId = 0;
    let lastErrLogMs = 0;
    let lastEnvSyncVersion = -1;
    let lastEnvColorRef: Record<number, string> | null = null;
    const interpTelemetry: InterpolationTelemetryOut = { starved: false, overshootMs: 0 };

    unitHistoryRef.current = [];
    clockTrackerRef.current.reset();
    lastSnapTickRef.current = -1;
    lastSnapTimeRef.current = performance.now();

    const renderer: ViewportRenderer = createViewportRenderer();
    renderer.init(canvas, { backgroundColor: '#050811' });
    recordArenaViewportMount(1);

    const syncSize = () => {
      if (destroyed) return;
      const r = container.getBoundingClientRect();
      renderer.resize(Math.max(320, Math.floor(r.width)), Math.max(240, Math.floor(r.height)));
    };
    syncSize();
    const resizeObserver = new ResizeObserver(syncSize);
    resizeObserver.observe(container);

    const renderLoop = () => {
      if (destroyed) return;
      rafId = requestAnimationFrame(renderLoop);

      try {
        const now = performance.now();
        const snap = consumeLatestSnapshot ? consumeLatestSnapshot() : latestStateRef.current;
        const arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
        const arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
        const resColorMap = colorMapRef.current;

        // Clear transient popups & interpolation history when a new rematch round starts
        if (snap && snap.roundNumber !== lastRoundRef.current) {
          lastRoundRef.current = snap.roundNumber;
          seenEventIdsRef.current.clear();
          activePopupsRef.current = [];
          unitHistoryRef.current = [];
          clockTrackerRef.current.reset();
        } else if (snap && snap.phase === MatchPhase.Countdown && activePopupsRef.current.length > 0) {
          activePopupsRef.current = [];
        }

        // 1. Authoritative Map-Driven Seat Anchor Beacons (active/configured seats only)
        const settingsState = useSettingsStore.getState();
        const seatColors = getSeatPaletteColors(settingsState.seatColorPalette);
        const activeMySeat = mySeatIndexRef.current;
        const resolveSeatFaction = (seatIdx: number): 'player' | 'enemy' | 'neutral' => {
          if (activeMySeat < 0 || seatIdx < 0) return 'neutral';
          return seatIdx === activeMySeat ? 'player' : 'enemy';
        };

        const margin = snap && snap.cornerBaseMargin >= 80 ? snap.cornerBaseMargin : 175;
        const defaultAnchors = getDefaultCornerAnchors(arenaW, arenaH, margin);
        const beacons: RenderBeacon[] = [];
        if (snap) {
          for (let idx = 0; idx < snap.seats.length; idx++) {
            const seat = snap.seats[idx];
            if (!seat || seat.kind === SeatKind.Closed || (!seat.occupied && !seat.eliminated)) {
              continue;
            }
            const seatIdx = seat.seatIndex >= 0 ? seat.seatIndex : idx;
            const fallback = defaultAnchors[seatIdx] ?? defaultAnchors[0];
            const hasAuthoritativeAnchor =
              seat.anchorPos && (seat.anchorPos.x > 0 || seat.anchorPos.y > 0);
            const ax = hasAuthoritativeAnchor ? seat.anchorPos.x : fallback.x;
            const ay = hasAuthoritativeAnchor ? seat.anchorPos.y : fallback.y;
            const seatColor = seatColors[seatIdx] ?? '#38bdf8';
            beacons.push({
              x: ax,
              y: ay,
              radius: 78,
              color: seat.eliminated ? '#475569' : seatColor,
              occupied: seat.occupied && !seat.eliminated,
              label: seat.username || `SEAT ${seatIdx + 1}`,
            });
          }
        }

        const legacyRocks: RenderLegacyRock[] = [];
        const cargoBoxes: RenderCargoBox[] = [];
        const cryoClouds: RenderCryoCloud[] = [];
        const projectiles: RenderProjectile[] = [];
        const units: RenderUnit[] = [];
        const floatingTexts: RenderFloatingText[] = [];

        if (snap) {
          // 2. Universal Environment Objects (only sync into GPU cache when envVersion or resource colors change)
          const envVer = snap.envVersion ?? snap.tick;
          if (envVer !== lastEnvSyncVersion || resColorMap !== lastEnvColorRef) {
            lastEnvSyncVersion = envVer;
            lastEnvColorRef = resColorMap;
            renderer.setEnvObjects(snap.envObjects, resColorMap);
          }

          // 3. Stealable Cargo Drops (rendered as 3D isometric vector cubes + amount label)
          for (let i = 0; i < snap.cargoDrops.length; i++) {
            const drop = snap.cargoDrops[i];
            const color = resolveCargoBoxColor(drop);
            const secLeft = Math.ceil(drop.remainingTicks / 60);
            cargoBoxes.push({
              id: drop.id,
              x: drop.pos.x,
              y: drop.pos.y,
              size: 18,
              color,
            });
            floatingTexts.push({
              text: `CARGO $${drop.amount} (${secLeft}s)`,
              x: drop.pos.x,
              y: drop.pos.y - 30,
              color,
              fontSize: 13,
              alpha: 0.95,
            });
          }

          // 4. Cryo Clouds
          for (let i = 0; i < snap.cryoClouds.length; i++) {
            const cl = snap.cryoClouds[i];
            const ratio =
              cl.maxTicks > 0 ? Math.max(0, Math.min(1, cl.remainingTicks / cl.maxTicks)) : 0.5;
            cryoClouds.push({
              id: cl.id,
              x: cl.pos.x,
              y: cl.pos.y,
              radius: cl.radius,
              ratio,
              faction: resolveSeatFaction(cl.seatIndex),
            });
          }

          // Authoritative server-tick clock & adaptive jitter tracking for smooth unit/projectile motion
          const isNewTick = snap.tick !== lastSnapTickRef.current;
          const clockTracker = clockTrackerRef.current;
          if (isNewTick) {
            const sample = clockTracker.recordSnapshot(
              snap.tick,
              getLatestWsReceiptMs(),
              now,
              snap.phase === MatchPhase.Active
            );
            if (sample.resetHistory) {
              unitHistoryRef.current = [];
            }
            combatAudioRef.current.ingestSnapshot(
              snap,
              arenaW,
              mySeatIndexRef.current,
              now,
              sample.resetHistory
            );
            lastSnapTickRef.current = snap.tick;
            lastSnapTimeRef.current = sample.snapshotTs;
            unitHistoryRef.current.push({ timestamp: sample.snapshotTs, units: snap.units });
            if (unitHistoryRef.current.length > 24) {
              unitHistoryRef.current.shift();
            }
          }
          const baseRenderDelay = settingsState.renderDelay;
          const adaptiveRenderDelay = settingsState.adaptiveRenderDelay ?? true;
          const effectiveRenderDelay = clockTracker.getEffectiveRenderDelayMs(
            baseRenderDelay,
            now,
            adaptiveRenderDelay
          );
          const sinceSnapTicks = Math.min(4.5, Math.max(0, (now - lastSnapTimeRef.current) * 0.06));

          // 5. Projectiles
          for (let i = 0; i < snap.projectiles.length; i++) {
            const p = snap.projectiles[i];
            const color = seatColors[p.seatIndex] ?? '#38bdf8';
            const kind: RenderProjectile['kind'] =
              p.projType === 'cryo'
                ? 'cryo'
                : p.projType === 'torpedo'
                ? 'torpedo'
                : p.projType === 'railgun'
                ? 'railgun'
                : p.projType === 'rotary'
                ? 'rotary'
                : p.projType === 'ion'
                ? 'ion'
                : 'laser';
            projectiles.push({
              x: p.pos.x + p.vel.x * sinceSnapTicks,
              y: p.pos.y + p.vel.y * sinceSnapTicks,
              vx: p.vel.x,
              vy: p.vel.y,
              kind,
              color,
              radius: kind === 'torpedo' ? 4.2 : 3.2,
              faction: resolveSeatFaction(p.seatIndex),
            });
          }

          // 6. Units (Corner Bases + Mobile Ships)
          interpTelemetry.starved = false;
          interpTelemetry.overshootMs = 0;
          const renderUnits =
            unitHistoryRef.current.length > 0
              ? getInterpolatedUnits(
                  unitHistoryRef.current,
                  now,
                  true,
                  effectiveRenderDelay,
                  interpTelemetry
                )
              : snap.units;
          const isActiveCombat = snap.phase === MatchPhase.Active;
          recordInterpolationStats(
            effectiveRenderDelay,
            adaptiveRenderDelay,
            isActiveCombat && interpTelemetry.starved,
            interpTelemetry.overshootMs
          );

          for (let i = 0; i < renderUnits.length; i++) {
            const u = renderUnits[i];
            const seatColor = seatColors[u.seatIndex] ?? '#38bdf8';
            const unitSeat = snap.seats[u.seatIndex];
            const size = getArenaSpriteSize(u, unitConfigsRef.current);
            const halfR = size * 0.48;
            const labels: RenderUnitLabel[] = [];

            const isMobileFlagship = u.isBase && u.unitType === 'flagship';
            if (u.isBase) {
              const hpPct =
                u.hullBase > 0 ? Math.max(0, Math.round((u.unifiedHull / u.hullBase) * 100)) : 0;
              const shPct =
                u.shieldBase > 0
                  ? Math.max(0, Math.round((u.unifiedShield / u.shieldBase) * 100))
                  : 0;
              let baseTitle = 'BASE';
              if (isMobileFlagship) {
                if (unitSeat?.kind === SeatKind.Human) {
                  baseTitle = 'FLAGSHIP [PILOT]';
                } else {
                  const seatNav = unitSeat?.flagshipNavMode;
                  const navTag =
                    seatNav === FlagshipNavMode.Advance
                      ? 'ADV'
                      : seatNav === FlagshipNavMode.Support
                      ? 'SUP'
                      : seatNav === FlagshipNavMode.Evade
                      ? 'EVD'
                      : 'HOLD';
                  baseTitle = `FLAGSHIP [${navTag}]`;
                }
              }
              labels.push({
                text: `${baseTitle} · SH ${shPct}% · HP ${hpPct}%`,
                yOffset: -halfR - 18,
                color: seatColor,
                fontSize: 13,
                bold: true,
              });
            } else if (u.isHarvester && u.cargoHeld > 0) {
              labels.push({
                text: u.carryingStolen ? `★ $${u.cargoHeld}` : `$${u.cargoHeld}`,
                yOffset: -halfR - 12,
                color: u.carryingStolen ? '#fde047' : '#e2e8f0',
                fontSize: 12,
                bold: true,
              });
            } else if (u.isCommandShip) {
              labels.push({
                text: 'CMD',
                yOffset: -halfR - 12,
                color: '#fde047',
                fontSize: 11,
                bold: true,
              });
            }

            const shieldRatio = u.unifiedVitals
              ? u.shieldBase > 0
                ? Math.max(0, Math.min(1, u.unifiedShield / u.shieldBase))
                : -1
              : u.shieldBase > 0
              ? Math.max(
                  0,
                  Math.min(
                    1,
                    ((u.shields.front + u.shields.rear + u.shields.port + u.shields.starboard) *
                      0.25) /
                      u.shieldBase
                  )
                )
              : -1;

            const isCapitalMuzzle =
              u.isBase ||
              u.isCommandShip ||
              u.unitType === 'flagship' ||
              u.unitType === 'torpedo_bomber';
            const unitSpd = Math.hypot(u.vel.x, u.vel.y);
            const cargoRatio =
              u.cargoCapacity > 0 ? Math.max(0, Math.min(1, u.cargoHeld / u.cargoCapacity)) : 0;

            const ringColor = u.carryingStolen ? '#fde047' : seatColor;
            const ringRadius = halfR + (u.isBase ? 12 : u.isSquadLeader ? 7 : 4);
            let ring: RenderUnit['ring'] = undefined;
            let hullOutlineColor: string | undefined = undefined;

            if (u.unifiedVitals) {
              if (u.shieldBase > 0 && u.unifiedShield > 0.01) {
                ring = {
                  radius: ringRadius,
                  strokeColor: ringColor,
                  strokeAlpha: u.isStealthed ? 0.25 : 0.85,
                  lineWidth: 3,
                };
              } else {
                hullOutlineColor = ringColor;
              }
            } else {
              const qFront = u.shieldBase > 0 && u.shields.front > 0.01;
              const qStarboard = u.shieldBase > 0 && u.shields.starboard > 0.01;
              const qRear = u.shieldBase > 0 && u.shields.rear > 0.01;
              const qPort = u.shieldBase > 0 && u.shields.port > 0.01;
              if (qFront || qStarboard || qRear || qPort) {
                ring = {
                  radius: ringRadius,
                  strokeColor: ringColor,
                  strokeAlpha: u.isStealthed ? 0.25 : u.isBase ? 0.85 : 0.65,
                  lineWidth: u.isBase ? 3 : u.isSquadLeader ? 2.2 : 1.6,
                  quadrants: {
                    front: qFront,
                    starboard: qStarboard,
                    rear: qRear,
                    port: qPort,
                  },
                };
              } else {
                hullOutlineColor = ringColor;
              }
            }

            const hpRatio = u.unifiedVitals
              ? u.hullBase > 0
                ? Math.max(0, Math.min(1, u.unifiedHull / u.hullBase))
                : -1
              : u.hullBase > 0
              ? Math.max(
                  0,
                  Math.min(
                    1,
                    ((u.hull.front + u.hull.rear + u.hull.port + u.hull.starboard) * 0.25) /
                      u.hullBase
                  )
                )
              : -1;

            units.push({
              id: u.id,
              unitType: u.isBase ? 'flagship' : u.unitType,
              x: u.pos.x,
              y: u.pos.y,
              vx: u.vel.x,
              vy: u.vel.y,
              faction: resolveSeatFaction(u.seatIndex),
              factionColor: seatColor,
              isFiring: u.isFiring,
              hpRatio,
              shieldRatio,
              angle: u.angle,
              size,
              alpha: u.isStealthed ? 0.45 : 1,
              fallbackColor: seatColor,
              baseVisualPreset:
                u.isBase && !isMobileFlagship ? u.visualPreset || 'dread_sphere' : undefined,
              ring,
              hullOutlineColor,
              stealthRingRadius: u.isStealthed ? halfR + 10 : undefined,
              thrustScale: u.isBase && !isMobileFlagship ? 0 : 2.3,
              plumeColor: SEAT_PLUME_COLORS[u.seatIndex] ?? 'cyan',
              thrustFlames:
                (!u.isBase || isMobileFlagship) &&
                (u.isCommandShip || u.unitType === 'flagship') &&
                unitSpd > 0.25,
              flagshipMuzzleFlash: u.isFiring && isCapitalMuzzle,
              muzzleFlashDot: u.isFiring && !isCapitalMuzzle,
              harvester: u.isHarvester
                ? {
                    ringRadius: halfR + 11,
                    cargoRatio,
                    cargoColor: DEFAULT_CARGO_BOX_COLOR,
                    isHarvesting: u.aiState === 'HARVEST',
                    beamColor: resColorMap[u.resourceType] || '#38bdf8',
                    beamLength: 44,
                  }
                : undefined,
              labels: labels.length > 0 ? labels : undefined,
              cosmeticSkinId: u.cosmeticSkinId || unitSeat?.cosmeticSkinId || 0,
              cosmeticLiveryId: u.cosmeticLiveryId || unitSeat?.cosmeticLiveryId || 0,
              cosmeticTrailId: u.cosmeticTrailId || unitSeat?.cosmeticTrailId || 0,
              cosmeticShieldId: u.cosmeticShieldId || unitSeat?.cosmeticShieldId || 0,
            });
          }

          // 7. Floating Arena Events
          for (let i = 0; i < snap.events.length; i++) {
            const ev = snap.events[i];
            if (!seenEventIdsRef.current.has(ev.eventId)) {
              seenEventIdsRef.current.add(ev.eventId);
              const isBig =
                ev.kind === ArenaEventKind.CargoStolen ||
                ev.kind === ArenaEventKind.SeatEliminated ||
                ev.kind === ArenaEventKind.ResourceMilestone;
              const color =
                ev.kind === ArenaEventKind.CargoStolen
                  ? '#fde047'
                  : ev.kind === ArenaEventKind.SeatEliminated ||
                    ev.kind === ArenaEventKind.BaseUnderAttack
                  ? '#fb7185'
                  : ev.kind === ArenaEventKind.CargoDropped
                  ? '#fb923c'
                  : seatColors[ev.seatIndex] ?? '#4ade80';

              activePopupsRef.current.push({
                eventId: ev.eventId,
                x: ev.pos.x,
                y: ev.pos.y,
                text: ev.label || (ev.amount > 0 ? `+$${ev.amount}` : ''),
                color,
                fontSize: isBig ? 24 : 18,
                durationMs: isBig ? 2000 : 1300,
                bornMs: now,
              });
              if (seenEventIdsRef.current.size > 400) {
                const first = seenEventIdsRef.current.values().next().value;
                if (first !== undefined) seenEventIdsRef.current.delete(first);
              }
            }
          }

          const surviving: FloatingArenaPopup[] = [];
          for (let i = 0; i < activePopupsRef.current.length; i++) {
            const pop = activePopupsRef.current[i];
            const age = now - pop.bornMs;
            if (age >= pop.durationMs) continue;
            surviving.push(pop);
            const t = age / pop.durationMs;
            floatingTexts.push({
              text: pop.text,
              x: pop.x,
              y: pop.y - 18 - t * 70,
              color: pop.color,
              fontSize: pop.fontSize,
              alpha: t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3),
            });
          }
          activePopupsRef.current = surviving;
        } else {
          renderer.setEnvObjects([], resColorMap);
        }

        const frame: ViewportFrameState = {
          now,
          worldWidth: arenaW,
          worldHeight: arenaH,
          backgroundColor: '#050811',
          clipToWorldBounds: false,
          backdrop: {
            kind: 'grid',
            spacing: 250,
            lineColor: 'rgba(0, 243, 255, 0.042)',
            borderWidth: 0,
            infiniteGrid: true,
          },
          beacons,
          legacyRocks,
          cargoBoxes,
          cryoClouds,
          units,
          projectiles,
          floatingTexts,
        };

        renderer.render(frame, {
          mode: 'fit',
          arenaWidth: arenaW,
          arenaHeight: arenaH,
          padding: {
            top: 0,
            right: 0,
            bottom: 0,
            left: 0,
          },
        });
        recordArenaViewportRender(performance.now() - now);
      } catch (err) {
        const errNow = performance.now();
        if (errNow - lastErrLogMs > 2000) {
          lastErrLogMs = errNow;
          console.error('[SPA VIEWPORT] Render tick error:', err);
        }
      }
    };

    rafId = requestAnimationFrame(renderLoop);

    return () => {
      destroyed = true;
      combatAudioRef.current.reset();
      recordArenaViewportMount(-1);
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      renderer.destroy();
    };
  }, [latestStateRef, consumeLatestSnapshot, rendererMode, resolutionScale]);

  useEffect(() => {
    const releaseFire = () => {
      if (!isFiringRef.current) return;
      isFiringRef.current = false;
      if (lastAimRef.current.valid) {
        onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
      }
    };
    const handlePointerUp = (e: PointerEvent) => {
      if (e.button === 0) releaseFire();
    };
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('blur', releaseFire);
    return () => {
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('blur', releaseFire);
    };
  }, []);

  const clientToWorldPoint = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const snap = latestStateRef.current;
    const arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
    const arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;
    return screenToWorld(
      clientX - rect.left,
      clientY - rect.top,
      { mode: 'fit', arenaWidth: arenaW, arenaHeight: arenaH, padding: { top: 0, right: 0, bottom: 0, left: 0 } },
      rect.width,
      rect.height
    );
  };

  useEffect(() => {
    if (!manualControlEnabled) {
      if (isFiringRef.current) {
        isFiringRef.current = false;
        if (lastAimRef.current.valid) {
          onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
        }
      }
      return;
    }

    const handleWindowPointerMove = (e: PointerEvent) => {
      if (!manualControlRef.current) return;
      const pt = clientToWorldPoint(e.clientX, e.clientY);
      if (!pt) return;
      lastAimRef.current = { x: pt.x, y: pt.y, valid: true };
      onAimChangeRef.current?.(pt.x, pt.y, isFiringRef.current, false);
    };

    window.addEventListener('pointermove', handleWindowPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handleWindowPointerMove);
    };
  }, [manualControlEnabled]);

  const handleCanvasContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    if (isFiringRef.current) {
      isFiringRef.current = false;
      if (lastAimRef.current.valid) {
        onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, false, true);
      }
    }
    onRightClickRef.current?.();
  };

  return (
    <div
      ref={containerRef}
      className="relative flex-1 w-full h-full overflow-hidden bg-slate-950 select-none"
      onContextMenu={handleCanvasContextMenu}
    >
      <canvas
        key={rendererMode}
        ref={canvasRef}
        onContextMenu={handleCanvasContextMenu}
        onPointerDown={(e) => {
          if (!manualControlRef.current || e.button !== 0) return;
          const pt = clientToWorldPoint(e.clientX, e.clientY);
          if (pt) {
            lastAimRef.current = { x: pt.x, y: pt.y, valid: true };
          }
          isFiringRef.current = true;
          if (lastAimRef.current.valid) {
            onAimChangeRef.current?.(lastAimRef.current.x, lastAimRef.current.y, true, true);
          }
        }}
        className="block w-full h-full cursor-crosshair"
      />
    </div>
  );
};
