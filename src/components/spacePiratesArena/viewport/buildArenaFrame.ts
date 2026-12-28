// src/components/spacePiratesArena/viewport/buildArenaFrame.ts
import { CARDINAL_SEATS, getDefaultCornerAnchors } from '../../../config/arenaSeats';
import {
  type AdminDevNetcodeConfig,
  useDisplayConfigStore,
} from '../../../config/displayConfigResolver';
import { liveGraphicsRuntime } from '../../../config/graphicsConfig';
import { getSeatPaletteColors, useSettingsStore } from '../../../config/settingsStore';
import { CombatAudioBridge } from '../../../audio/combatAudioBridge';
import type { SPAQueuedSnapshot } from '../../../hooks/useSpacePiratesArenaSocket';
import {
  ArenaEventKind,
  FlagshipNavMode,
  MatchPhase,
  SPAProjectileSnapshot,
  SPAServerStateSnapshot,
  SPAUnitSnapshot,
  SeatKind,
} from '../../../parsers/spacePiratesArenaCodec';
import { SPAUnitConfig, resolveArenaUnitSizePx } from '../../../services/spaService';
import {
  getLatestWsReceiptMs,
  recordInterpolationStats,
} from '../../../services/diagnosticsCollector';
import {
  InterpolationSnapshot,
  InterpolationTelemetryOut,
  ServerClockJitterTracker,
  getInterpolatedUnitById,
  getInterpolatedUnits,
} from '../../../renderer/interpolation';
import { getUnitSpriteSize } from '../../../renderer/spriteRegistry';
import type { GlowColor } from '../../../renderer/vfxSprites';
import { DEFAULT_CARGO_BOX_COLOR, resolveCargoBoxColor } from '../../../renderer/cargoBoxVector';
import type {
  RenderBeacon,
  RenderBeam,
  RenderCargoBox,
  RenderCombatFxEvent,
  RenderCryoCloud,
  RenderFloatingText,
  RenderLegacyRock,
  RenderProjectile,
  RenderTacticalField,
  RenderUnit,
  RenderUnitLabel,
  ViewportFrameState,
  ViewportRenderer,
} from '../../../renderer/viewportRenderer';

export const SEAT_PLUME_COLORS: readonly GlowColor[] = CARDINAL_SEATS.map((s) => s.plumeColor);

export interface FloatingArenaPopup {
  eventId: number;
  x: number;
  y: number;
  text: string;
  color: string;
  fontSize: number;
  durationMs: number;
  bornMs: number;
}

export function getArenaSpriteSize(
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

export interface FlagshipWorldPose {
  x: number;
  y: number;
  arenaWidth: number;
  arenaHeight: number;
  valid: boolean;
  unitId?: string;
}

export interface BuildArenaFrameParams {
  now: number;
  renderer: ViewportRenderer;
  latestSnapshot: SPAServerStateSnapshot | null;
  consumeLatestSnapshot?: () => SPAServerStateSnapshot | null;
  consumeQueuedSnapshots?: () => readonly SPAQueuedSnapshot[];
  resColorMap: Record<number, string>;
  unitConfigs?: Record<string, SPAUnitConfig>;
  mySeatIndex: number;
  manualControlEnabled: boolean;
  flagshipPoseOut?: FlagshipWorldPose;
  netcodeConfig?: AdminDevNetcodeConfig;
}

export interface BuildArenaFrameResult {
  frame: ViewportFrameState;
  arenaWidth: number;
  arenaHeight: number;
}

export interface ArenaFrameBuilder {
  onRendererMount(): void;
  onRendererUnmount(): void;
  buildFrame(params: BuildArenaFrameParams): BuildArenaFrameResult;
}

interface ProjectileHistoryEntry {
  timestamp: number;
  projectiles: SPAProjectileSnapshot[];
}

function sampleProjectilesAtTime(
  history: ProjectileHistoryEntry[],
  targetTime: number,
  maxExtrapMs: number
): { list: SPAProjectileSnapshot[]; leadTicks: number } | null {
  const len = history.length;
  if (len === 0) return null;
  if (targetTime <= history[0].timestamp) {
    return { list: history[0].projectiles, leadTicks: 0 };
  }
  const last = history[len - 1];
  if (targetTime >= last.timestamp) {
    const extrapMs = Math.min(maxExtrapMs, targetTime - last.timestamp);
    return { list: last.projectiles, leadTicks: Math.max(0, extrapMs * 0.06) };
  }
  // Scan backward from newest snapshots to locate the bracket [older, newer] containing targetTime
  for (let i = len - 2; i >= 0; i--) {
    const older = history[i];
    if (older.timestamp <= targetTime) {
      const dtMs = Math.min(120, targetTime - older.timestamp);
      return { list: older.projectiles, leadTicks: Math.max(0, dtMs * 0.06) };
    }
  }
  return { list: last.projectiles, leadTicks: 0 };
}

export function createArenaFrameBuilder(): ArenaFrameBuilder {
  const seenEventIds = new Set<number>();
  let activePopups: FloatingArenaPopup[] = [];
  let unitHistory: InterpolationSnapshot<SPAUnitSnapshot>[] = [];
  let projHistory: ProjectileHistoryEntry[] = [];
  const clockTracker = new ServerClockJitterTracker();
  const combatAudio = new CombatAudioBridge();
  let lastSnapTick = -1;
  let lastRound = -1;
  let lastEnvSyncVersion = -1;
  let lastEnvColorRef: Record<number, string> | null = null;
  const interpTelemetry: InterpolationTelemetryOut = { starved: false, overshootMs: 0 };

  return {
    onRendererMount(): void {
      unitHistory = [];
      projHistory = [];
      clockTracker.reset();
      lastSnapTick = -1;
      lastEnvSyncVersion = -1;
      lastEnvColorRef = null;
    },

    onRendererUnmount(): void {
      combatAudio.reset();
    },

    buildFrame({
      now,
      renderer,
      latestSnapshot,
      consumeLatestSnapshot,
      consumeQueuedSnapshots,
      resColorMap,
      unitConfigs,
      mySeatIndex,
      manualControlEnabled,
      flagshipPoseOut,
      netcodeConfig,
    }: BuildArenaFrameParams): BuildArenaFrameResult {
      if (flagshipPoseOut) {
        flagshipPoseOut.valid = false;
        flagshipPoseOut.unitId = undefined;
      }
      const queued = consumeQueuedSnapshots ? consumeQueuedSnapshots() : null;
      const snap =
        queued && queued.length > 0
          ? queued[queued.length - 1].snapshot
          : consumeQueuedSnapshots
          ? latestSnapshot
          : consumeLatestSnapshot
          ? consumeLatestSnapshot()
          : latestSnapshot;
      const arenaW = snap && snap.arenaWidth > 0 ? snap.arenaWidth : 3200;
      const arenaH = snap && snap.arenaHeight > 0 ? snap.arenaHeight : 1800;

      // Clear transient popups & interpolation history when a new rematch round starts
      if (snap && snap.roundNumber !== lastRound) {
        lastRound = snap.roundNumber;
        lastSnapTick = -1;
        seenEventIds.clear();
        activePopups = [];
        unitHistory = [];
        projHistory = [];
        clockTracker.reset();
      } else if (snap && snap.phase === MatchPhase.Countdown && activePopups.length > 0) {
        activePopups = [];
      }

      // 1. Authoritative Map-Driven Seat Anchor Beacons (active/configured seats only)
      const settingsState = useSettingsStore.getState();
      const seatColors = getSeatPaletteColors(settingsState.seatColorPalette);
      const resolveSeatFaction = (seatIdx: number): 'player' | 'enemy' | 'neutral' => {
        if (mySeatIndex < 0 || seatIdx < 0) return 'neutral';
        return seatIdx === mySeatIndex ? 'player' : 'enemy';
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
      const tacticalFields: RenderTacticalField[] = [];
      const beams: RenderBeam[] = [];
      const combatFxEvents: RenderCombatFxEvent[] = [];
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

        // 4. Unified Tactical Fields (+ legacy Cryo Clouds fallback)
        if (snap.fields && snap.fields.length > 0) {
          for (let i = 0; i < snap.fields.length; i++) {
            const f = snap.fields[i];
            tacticalFields.push({
              id: f.id,
              x: f.pos.x,
              y: f.pos.y,
              radius: f.radius,
              ratio: Math.max(0, Math.min(1, f.lifeRatio)),
              fieldKind: f.fieldKind,
              armed: (f.flags & 1) !== 0,
              faction: resolveSeatFaction(f.seatIndex),
              color: seatColors[f.seatIndex] ?? '#38bdf8',
            });
          }
        } else {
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
        }

        // 4b. Active Raycast Beams
        if (snap.beams && snap.beams.length > 0) {
          for (let i = 0; i < snap.beams.length; i++) {
            const bm = snap.beams[i];
            const intensity = 0.5 + 0.5 * (bm.intensityQ8 / 255);
            const color = seatColors[bm.seatIndex] ?? '#38bdf8';
            beams.push({
              id: `b-${bm.seatIndex}-${i}`,
              ox: bm.start.x,
              oy: bm.start.y,
              ex: bm.end.x,
              ey: bm.end.y,
              width: 5 + intensity * 6,
              color,
              piercing: bm.intensityQ8 > 210,
              faction: resolveSeatFaction(bm.seatIndex),
            });
          }
        }

        const collectSnapFx = (s: SPAServerStateSnapshot) => {
          if (!s.fxEvents || s.fxEvents.length === 0) return;
          for (let i = 0; i < s.fxEvents.length; i++) {
            const fx = s.fxEvents[i];
            combatFxEvents.push({
              fxKind: fx.fxKind,
              x: fx.pos.x,
              y: fx.pos.y,
              auxX: fx.aux.x,
              auxY: fx.aux.y,
              seatIndex: fx.seatIndex,
              faction: resolveSeatFaction(fx.seatIndex),
              cosmeticKitId: fx.cosmeticKitId || 0,
            });
          }
        };

        // Authoritative server-tick clock & adaptive jitter tracking for smooth unit/projectile motion
        if (queued && queued.length > 0) {
          for (let qi = 0; qi < queued.length; qi++) {
            const qSnap = queued[qi].snapshot;
            if (qSnap.roundNumber !== snap.roundNumber || qSnap.tick === lastSnapTick) {
              continue;
            }
            const qArenaW = qSnap.arenaWidth > 0 ? qSnap.arenaWidth : arenaW;
            const sample = clockTracker.recordSnapshot(
              qSnap.tick,
              queued[qi].receivedAtMs,
              now,
              qSnap.phase === MatchPhase.Active
            );
            if (sample.resetHistory) {
              unitHistory = [];
              projHistory = [];
            }
            combatAudio.ingestSnapshot(qSnap, qArenaW, mySeatIndex, now, sample.resetHistory);
            collectSnapFx(qSnap);
            lastSnapTick = qSnap.tick;
            unitHistory.push({ timestamp: sample.snapshotTs, units: qSnap.units });
            projHistory.push({ timestamp: sample.snapshotTs, projectiles: qSnap.projectiles });
            if (unitHistory.length > 24) {
              unitHistory.shift();
              projHistory.shift();
            }
          }
        } else if (snap.tick !== lastSnapTick) {
          const sample = clockTracker.recordSnapshot(
            snap.tick,
            getLatestWsReceiptMs(),
            now,
            snap.phase === MatchPhase.Active
          );
          if (sample.resetHistory) {
            unitHistory = [];
            projHistory = [];
          }
          combatAudio.ingestSnapshot(snap, arenaW, mySeatIndex, now, sample.resetHistory);
          collectSnapFx(snap);
          lastSnapTick = snap.tick;
          unitHistory.push({ timestamp: sample.snapshotTs, units: snap.units });
          projHistory.push({ timestamp: sample.snapshotTs, projectiles: snap.projectiles });
          if (unitHistory.length > 24) {
            unitHistory.shift();
            projHistory.shift();
          }
        }
        const effectiveNetcode =
          netcodeConfig ?? useDisplayConfigStore.getState().getEffectiveConfig().values.netcode;
        const adaptiveRenderDelay = effectiveNetcode.adaptiveRenderDelay;
        const effectiveRenderDelay = clockTracker.getResolvedRenderDelayMs(
          effectiveNetcode.renderDelayMs,
          adaptiveRenderDelay,
          now,
          effectiveNetcode.minRenderDelayMs,
          effectiveNetcode.maxRenderDelayMs
        );
        liveGraphicsRuntime.arrivalGapP95Ms = clockTracker.getArrivalGapP95Ms();
        liveGraphicsRuntime.effectiveRenderDelayMs = effectiveRenderDelay;

        const flagshipDelayMs = clockTracker.getAdaptiveFlagshipDelayMs(effectiveRenderDelay);
        const flagshipExtrapMs = Math.max(
          20,
          Math.min(40, Math.round(effectiveNetcode.maxExtrapolationMs * 0.65))
        );
        const maxProjExtrapMs = Math.max(0, Math.min(120, effectiveNetcode.maxExtrapolationMs));

        // 5. Projectiles — temporally synchronized with interpolated units.
        // Only split own-seat projectiles onto the low-latency flagshipDelayMs timeline when the
        // player has no other non-harvester allied ships on that seat; otherwise keep all fleet
        // projectiles on unified effectiveRenderDelay so AI squad shots never spawn ahead of ships.
        let hasOtherAlliedShooters = false;
        if (manualControlEnabled && mySeatIndex >= 0) {
          for (let i = 0; i < snap.units.length; i++) {
            const u = snap.units[i];
            if (u.seatIndex !== mySeatIndex || u.isHarvester) continue;
            const isPilotedShip = Boolean(u.manualControl) || (u.isBase && u.unitType === 'flagship');
            if (!isPilotedShip) {
              hasOtherAlliedShooters = true;
              break;
            }
          }
        }
        const pushRenderProjectile = (p: SPAProjectileSnapshot, leadTicks: number) => {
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
              : p.projType === 'plasma'
              ? 'plasma'
              : p.projType === 'flak'
              ? 'flak'
              : p.projType === 'vortex_mine'
              ? 'vortex_mine'
              : p.projType === 'phase_dart'
              ? 'phase_dart'
              : p.projType === 'nanite_pod'
              ? 'nanite_pod'
              : 'laser';
          projectiles.push({
            x: p.pos.x + p.vel.x * leadTicks,
            y: p.pos.y + p.vel.y * leadTicks,
            vx: p.vel.x,
            vy: p.vel.y,
            kind,
            color,
            radius: kind === 'torpedo' ? 4.2 : 3.2,
            faction: resolveSeatFaction(p.seatIndex),
            cosmeticKitId: p.cosmeticKitId || 0,
          });
        };

        const fleetProjSample = sampleProjectilesAtTime(
          projHistory,
          now - effectiveRenderDelay,
          maxProjExtrapMs
        );
        const useSplitOwnProj =
          manualControlEnabled &&
          mySeatIndex >= 0 &&
          !hasOtherAlliedShooters &&
          flagshipDelayMs < effectiveRenderDelay - 4;
        if (fleetProjSample) {
          const list = fleetProjSample.list;
          for (let i = 0; i < list.length; i++) {
            const p = list[i];
            if (useSplitOwnProj && p.seatIndex === mySeatIndex) continue;
            pushRenderProjectile(p, fleetProjSample.leadTicks);
          }
        }
        if (useSplitOwnProj) {
          const ownProjSample = sampleProjectilesAtTime(
            projHistory,
            now - flagshipDelayMs,
            Math.min(40, maxProjExtrapMs)
          );
          if (ownProjSample) {
            const list = ownProjSample.list;
            for (let i = 0; i < list.length; i++) {
              const p = list[i];
              if (p.seatIndex !== mySeatIndex) continue;
              pushRenderProjectile(p, ownProjSample.leadTicks);
            }
          }
        }

        // 6. Units (Corner Bases + Mobile Ships)
        interpTelemetry.starved = false;
        interpTelemetry.overshootMs = 0;
        const renderUnits =
          unitHistory.length > 0
            ? getInterpolatedUnits(
                unitHistory,
                now,
                true,
                effectiveRenderDelay,
                interpTelemetry,
                effectiveNetcode.maxExtrapolationMs
              )
            : snap.units;
        const isActiveCombat = snap.phase === MatchPhase.Active;
        recordInterpolationStats(
          effectiveRenderDelay,
          adaptiveRenderDelay,
          isActiveCombat && interpTelemetry.starved,
          interpTelemetry.overshootMs
        );

        let trackedFlagshipFound = false;
        let trackedManualFound = false;
        for (let i = 0; i < renderUnits.length; i++) {
          const u = renderUnits[i];
          const seatColor = seatColors[u.seatIndex] ?? '#38bdf8';
          const unitSeat = snap.seats[u.seatIndex];
          const size = getArenaSpriteSize(u, unitConfigs);
          const halfR = size * 0.48;
          const labels: RenderUnitLabel[] = [];

          const isMobileFlagship = u.isBase && u.unitType === 'flagship';
          const isManualUnit = Boolean(u.manualControl);
          let ux = u.pos.x;
          let uy = u.pos.y;
          let uAngle = u.angle;
          // Use starvation-free low-latency broadcast-matched interpolation for the human player's
          // own piloted flagship (or Practice Mode manually controlled ship) so WASD/mouse steering is responsive.
          if (
            (isMobileFlagship || isManualUnit) &&
            manualControlEnabled &&
            mySeatIndex >= 0 &&
            u.seatIndex === mySeatIndex &&
            unitHistory.length > 0
          ) {
            const fastPose = getInterpolatedUnitById(
              unitHistory,
              u.id,
              now,
              flagshipDelayMs,
              flagshipExtrapMs
            );
            if (fastPose) {
              ux = fastPose.x;
              uy = fastPose.y;
              uAngle = fastPose.angle;
            }
          }
          if (flagshipPoseOut && mySeatIndex >= 0 && u.seatIndex === mySeatIndex) {
            if (isManualUnit) {
              flagshipPoseOut.x = ux;
              flagshipPoseOut.y = uy;
              flagshipPoseOut.arenaWidth = arenaW;
              flagshipPoseOut.arenaHeight = arenaH;
              flagshipPoseOut.valid = true;
              flagshipPoseOut.unitId = u.id;
              trackedManualFound = true;
              trackedFlagshipFound = true;
            } else if (!trackedManualFound) {
              const isOwnFlagship =
                u.unitType === 'flagship' ||
                u.unitType === 'battalion_command_ship' ||
                u.isCommandShip;
              if (isOwnFlagship || (!trackedFlagshipFound && u.isBase)) {
                flagshipPoseOut.x = ux;
                flagshipPoseOut.y = uy;
                flagshipPoseOut.arenaWidth = arenaW;
                flagshipPoseOut.arenaHeight = arenaH;
                flagshipPoseOut.valid = true;
                flagshipPoseOut.unitId = u.id;
                if (isOwnFlagship) {
                  trackedFlagshipFound = true;
                }
              }
            }
          }
          if (u.isBase) {
            const hpPct =
              u.hullBase > 0 ? Math.max(0, Math.round((u.unifiedHull / u.hullBase) * 100)) : 0;
            const shPct =
              u.shieldBase > 0
                ? Math.max(0, Math.round((u.unifiedShield / u.shieldBase) * 100))
                : 0;
            let baseTitle = 'BASE';
            if (isMobileFlagship) {
              const flagshipIsManual =
                snap.matchMode === 'practice' ? isManualUnit : unitSeat?.kind === SeatKind.Human;
              if (flagshipIsManual) {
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
          } else if (isManualUnit) {
            labels.push({
              text: 'PILOT',
              yOffset: -halfR - 12,
              color: '#ffb000',
              fontSize: 11,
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
            x: ux,
            y: uy,
            vx: u.vel.x,
            vy: u.vel.y,
            faction: resolveSeatFaction(u.seatIndex),
            factionColor: seatColor,
            isFiring: u.isFiring,
            hpRatio,
            shieldRatio,
            angle: uAngle,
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
            cosmeticKitId: u.cosmeticKitId || unitSeat?.cosmeticKitId || 0,
          });
        }

        // 7. Floating Arena Events
        for (let i = 0; i < snap.events.length; i++) {
          const ev = snap.events[i];
          if (!seenEventIds.has(ev.eventId)) {
            seenEventIds.add(ev.eventId);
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

            activePopups.push({
              eventId: ev.eventId,
              x: ev.pos.x,
              y: ev.pos.y,
              text: ev.label || (ev.amount > 0 ? `+$${ev.amount}` : ''),
              color,
              fontSize: isBig ? 24 : 18,
              durationMs: isBig ? 2000 : 1300,
              bornMs: now,
            });
            if (seenEventIds.size > 400) {
              const first = seenEventIds.values().next().value;
              if (first !== undefined) seenEventIds.delete(first);
            }
          }
        }

        const surviving: FloatingArenaPopup[] = [];
        for (let i = 0; i < activePopups.length; i++) {
          const pop = activePopups[i];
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
        activePopups = surviving;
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
        tacticalFields,
        beams,
        combatFxEvents,
        units,
        projectiles,
        floatingTexts,
      };

      return { frame, arenaWidth: arenaW, arenaHeight: arenaH };
    },
  };
}
