// src/components/campaign/CuratedLoadoutOverlay.tsx
// Curated 4x5 Mission Loadout Builder filtered strictly to mission.allowedUnitClassIds.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { CampaignMission } from '../../services/campaignService';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
} from '../../services/pilotFleetService';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPASquadComp,
  SPAUnitConfig,
} from '../../services/spaService';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
import { validateFleetPilots } from '../../utils/pilotFleetValidation';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  RotateCcw,
  Shield,
  Star,
} from 'lucide-react';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  UnitTelemetryTooltipBody,
} from '../common/FleetDockCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../common/PilotEnlistmentModal';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface CuratedLoadoutOverlayProps {
  mission: CampaignMission;
  config: SPAConfigSnapshot;
  launching: boolean;
  launchError: string | null;
  onBack: () => void;
  onLaunch: (loadout: SPAPlayerLoadout) => void;
}

function buildDefaultCuratedSquads(allowedUnits: SPAUnitConfig[]): Record<number, SPASquadComp> {
  const harvesters = allowedUnits.filter((u) => u.isHarvester);
  const fighters = allowedUnits.filter((u) => !u.isHarvester && u.weightClass <= 3);
  const heavies = allowedUnits.filter((u) => !u.isHarvester && u.weightClass >= 4);
  const allCombat = allowedUnits.filter((u) => !u.isHarvester);

  const pick = (pool: SPAUnitConfig[], idx: number): string | null => {
    if (pool.length > 0) return pool[idx % pool.length].unitClass;
    if (allCombat.length > 0) return allCombat[idx % allCombat.length].unitClass;
    if (allowedUnits.length > 0) return allowedUnits[idx % allowedUnits.length].unitClass;
    return null;
  };

  const makeUnits = (list: Array<string | null>): string[] =>
    list.filter((x): x is string => Boolean(x)).slice(0, 5);

  const s1 = makeUnits([
    pick(harvesters, 0),
    pick(fighters, 0),
    pick(fighters, 1),
    pick(fighters, 0),
  ]);
  const s2 = makeUnits([
    pick(fighters, 0),
    pick(fighters, 1),
    pick(fighters, 2),
    pick(fighters, 0),
  ]);
  const s3 = makeUnits([
    pick(heavies.length > 0 ? heavies : fighters, 0),
    pick(fighters, 1),
    pick(fighters, 2),
    pick(fighters, 0),
  ]);
  const s4 = makeUnits([
    pick(heavies.length > 0 ? heavies : allCombat, 1),
    pick(heavies.length > 0 ? heavies : allCombat, 0),
    pick(fighters, 0),
    pick(fighters, 1),
  ]);

  return {
    1: {
      id: 1,
      name: 'Convoy Escort',
      formation: 'guard',
      doctrine: 'harvester_escort',
      leaderSlot: 0,
      units: s1,
    },
    2: {
      id: 2,
      name: 'Raider Wing',
      formation: 'flank',
      doctrine: 'cargo_hunter',
      leaderSlot: 0,
      units: s2,
    },
    3: {
      id: 3,
      name: 'Skirmish Line',
      formation: 'line',
      doctrine: 'nearest_threat',
      leaderSlot: 0,
      units: s3,
    },
    4: {
      id: 4,
      name: 'Siege Lance',
      formation: 'wedge',
      doctrine: 'flagship',
      doctrineTargetRef: 'enemy',
      leaderSlot: 0,
      units: s4,
    },
    5: {
      id: 5,
      name: 'Reserve Convoy',
      formation: 'guard',
      doctrine: 'harvester_escort',
      leaderSlot: 0,
      units: [],
    },
    6: {
      id: 6,
      name: 'Flank Interceptors',
      formation: 'flank',
      doctrine: 'cargo_hunter',
      leaderSlot: 0,
      units: [],
    },
    7: {
      id: 7,
      name: 'Support Wing',
      formation: 'line',
      doctrine: 'nearest_threat',
      leaderSlot: 0,
      units: [],
    },
    8: {
      id: 8,
      name: 'Heavy Strike',
      formation: 'wedge',
      doctrine: 'flagship',
      doctrineTargetRef: 'enemy',
      leaderSlot: 0,
      units: [],
    },
  };
}

export const CuratedLoadoutOverlay: React.FC<CuratedLoadoutOverlayProps> = ({
  mission,
  config,
  launching,
  launchError,
  onBack,
  onLaunch,
}) => {
  const allowedSet = useMemo(
    () => new Set(mission.allowedUnitClassIds || []),
    [mission.allowedUnitClassIds]
  );

  const allowedUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(config.units)
      .filter((u) => u.isEnabled && !u.isBase && (allowedSet.size === 0 || allowedSet.has(u.unitClass)))
      .sort((a, b) => {
        if (a.isHarvester !== b.isHarvester) return a.isHarvester ? -1 : 1;
        return a.weightClass - b.weightClass || a.resourceCost - b.resourceCost;
      });
  }, [config.units, allowedSet]);

  const lockedUnits = useMemo<SPAUnitConfig[]>(() => {
    if (allowedSet.size === 0) return [];
    return Object.values(config.units)
      .filter((u) => u.isEnabled && !u.isBase && !allowedSet.has(u.unitClass))
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [config.units, allowedSet]);

  const [squadsById, setSquadsById] = useState<Record<number, SPASquadComp>>(() =>
    buildDefaultCuratedSquads(allowedUnits)
  );
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [inventory, setInventory] = useState<PlayerPilotInventory | null>(null);
  const [enlistTarget, setEnlistTarget] = useState<PilotEnlistmentTarget | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchPlayerPilotCatalog().catch(() => null),
      fetchPlayerPilotInventory().catch(() => null),
    ]).then(([cat, inv]) => {
      if (!active) return;
      if (cat) setPilotCatalog(cat);
      if (inv) setInventory(inv);
    });
    return () => {
      active = false;
    };
  }, []);

  const pilotsById = useMemo(
    () => new Map((pilotCatalog?.pilots ?? []).map((p) => [p.pilotId, p])),
    [pilotCatalog]
  );
  const ranksBySlug = useMemo(
    () => new Map((pilotCatalog?.ranks ?? []).map((r) => [r.rankSlug, r])),
    [pilotCatalog]
  );

  const handleUpdateSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      setSquadsById((prev) => {
        const sq = prev[squadId];
        if (!sq) return prev;
        const nextSq = updater(sq);
        if (nextSq === sq) return prev;
        const nextPilotIds = Array.from({ length: nextSq.units.length }, (_, idx) => {
          const pid = nextSq.pilotIds?.[idx] ?? 0;
          if (!pid || !pilotCatalog) return pid;
          const unitCfg = config.units[nextSq.units[idx]];
          const pilot = pilotsById.get(pid);
          const rank = pilot ? ranksBySlug.get(pilot.rankSlug) : undefined;
          if (unitCfg?.isCommandShip && rank && !rank.canPilotCommandShip) {
            return 0;
          }
          return pid;
        });
        return { ...prev, [squadId]: { ...nextSq, pilotIds: nextPilotIds } };
      });
    },
    [pilotCatalog, config.units, pilotsById, ranksBySlug]
  );

  const activePilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
    const out: PlayerFleetPilotSlot[] = [];
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = squadsById[sqId];
      if (!sq) continue;
      const b = sqId <= 4 ? 1 : 2;
      const q = sqId <= 4 ? sqId : sqId - 4;
      sq.units.forEach((cls, sIdx) => {
        const pid = sq.pilotIds?.[sIdx] ?? 0;
        if (pid > 0) {
          out.push({
            battalionIndex: b,
            squadSlot: q,
            shipIndex: sIdx,
            unitClass: cls,
            pilotId: pid,
          });
        }
      });
    }
    return out;
  }, [squadsById]);

  const pilotValidation = useMemo(() => {
    if (!pilotCatalog) {
      return {
        valid: true,
        errors: [] as string[],
        slotErrors: new Map<string, string>(),
        admiralCountByBattalion: { 1: 0, 2: 0 } as Record<number, number>,
        grandAdmiralCount: 0,
        assignedPilotIds: new Set<number>(),
      };
    }
    return validateFleetPilots(activePilotSlots, pilotCatalog, config.units);
  }, [activePilotSlots, pilotCatalog, config.units]);

  const handleSetPilot = useCallback((sqId: number, shipIndex: number, pilotId: number) => {
    setSquadsById((prev) => {
      const sq = prev[sqId];
      if (!sq || shipIndex < 0 || shipIndex >= sq.units.length) return prev;
      const nextPids = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
      nextPids[shipIndex] = pilotId;
      return { ...prev, [sqId]: { ...sq, pilotIds: nextPids } };
    });
  }, []);

  const pilotDockContext = useMemo<FleetDockPilotContext | undefined>(() => {
    if (!pilotCatalog) return undefined;
    return {
      catalog: pilotCatalog,
      slotErrors: pilotValidation.slotErrors,
      onOpenPilotEnlistment: (target) => setEnlistTarget(target),
      onClearPilot: (sqId, shipIndex) => handleSetPilot(sqId, shipIndex, 0),
    };
  }, [pilotCatalog, pilotValidation.slotErrors, handleSetPilot]);

  const dockedSquadCount = useMemo(
    () => ALL_SQUAD_IDS.filter((id) => (squadsById[id]?.units.length ?? 0) > 0).length,
    [squadsById]
  );

  const handleLaunch = () => {
    const validSquads = ALL_SQUAD_IDS.map((id) => squadsById[id])
      .filter((sq): sq is SPASquadComp => Boolean(sq && sq.units.length >= 1))
      .map((sq) => ({
        ...sq,
        name: sq.name.trim() || `Squad ${sq.id}`,
      }));

    const individualUnits = allowedUnits.slice(0, 8).map((u) => u.unitClass);
    const loadout: SPAPlayerLoadout = {
      loadoutId: 0,
      playerId: 0,
      slotIndex: 1,
      name: `Mission ${mission.missionOrder} Strike Fleet`,
      individualUnits,
      squads: validSquads,
      battalions: [],
      updatedAt: new Date().toISOString(),
    };
    onLaunch(loadout);
  };

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full bg-transparent text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        {/* Bulkhead Header */}
        <header className="shrink-0 px-6 py-3 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[rgba(0,229,255,0.24)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-emerald)]">
              OP-0{mission.missionOrder} · Curated 4×5 Fleet Loadout
            </div>
            <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              {mission.title}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <ChamferButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setSquadsById(buildDefaultCuratedSquads(allowedUnits))}
              className="bg-[var(--spa-border-dim)]"
            >
              <RotateCcw className="size-3.5" />
              <span>Auto-Fill Recommended</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="bg-[var(--spa-border-dim)]"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="primary"
              size="md"
              disabled={launching || dockedSquadCount === 0 || !pilotValidation.valid}
              onClick={handleLaunch}
            >
              <span>{launching ? 'Launching Sector...' : 'Deploy to Sector'}</span>
              <ArrowRight className="size-4" />
            </ChamferButton>
          </div>
        </header>

        {launchError && (
          <div className="mx-6 mt-3">
            <TelemetryWell tone="danger" contentClassName="px-4 py-2 text-[#ffb4c2] text-xs">
              {launchError}
            </TelemetryWell>
          </div>
        )}

        {/* Body: Left 4x5 Squad Bays + Right Allowed & Locked Mission Roster */}
        <ScrollArea className="flex-1 min-h-0">
          <main className="p-6">
            <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Global FleetDockCard filtered to Authorized Mission Hulls */}
              <div className="lg:col-span-7">
                <FleetDockCard
                  units={config.units}
                  squadCostMultiplier={config.ruleset.squadCostMultiplier}
                  squadsById={squadsById}
                  onUpdateSquad={handleUpdateSquad}
                  deployableUnits={allowedUnits}
                  pilotDock={pilotDockContext}
                  statusToast={
                    !pilotValidation.valid
                      ? { kind: 'err', text: pilotValidation.errors[0] || 'Invalid pilot roster' }
                      : null
                  }
                  resetKey={mission.missionOrder}
                  headerRight={
                    <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] text-[9px] font-mono font-bold uppercase">
                      {allowedUnits.length} Authorized Hull{allowedUnits.length === 1 ? '' : 's'}
                    </span>
                  }
                />
              </div>

              {/* Right: Mission Hull Authorization & Unlock Reference */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="emerald"
                  contentClassName="p-4 gap-3"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                      Authorized Mission Hulls ({allowedUnits.length})
                    </h3>
                    <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                      Click any bay slot to dock or swap
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {allowedUnits.map((u) => {
                      const sprite = getUnitSpriteUrl(u.unitClass);
                      return (
                        <Tooltip key={u.unitClass}>
                          <TooltipTrigger
                            render={
                              <div className="w-full spa-surface-well spa-chamfer-sm border border-[var(--spa-border-dim)] hover:border-[var(--spa-emerald)] p-2 flex items-center gap-2.5 text-left spa-snap cursor-default" />
                            }
                          >
                            <div className="size-9 spa-chamfer-sm bg-[#080d18] border border-[var(--spa-border-dim)] flex items-center justify-center shrink-0">
                              {sprite ? (
                                <img
                                  src={sprite}
                                  alt={u.displayName}
                                  className="size-7 object-contain"
                                  draggable={false}
                                />
                              ) : (
                                <Shield className="size-4 text-[var(--spa-emerald)]" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate leading-tight">
                                {u.displayName || formatUnitClassName(u.unitClass)}
                              </div>
                              <div className="flex items-center justify-between gap-1 mt-1 font-mono text-[9px] spa-tabular">
                                <div className="flex items-center gap-1">
                                  <span className="h-3.5 px-1 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.9)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] text-[8px]">
                                    {u.weightClass}W
                                  </span>
                                  {u.isHarvester && (
                                    <span className="h-3.5 px-1 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] text-[8px] font-bold">
                                      HARV
                                    </span>
                                  )}
                                </div>
                                <span className="font-bold text-[var(--spa-amber-hot)]">
                                  ${u.resourceCost}
                                </span>
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="w-56 p-2.5">
                            <UnitTelemetryTooltipBody unit={u} />
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                </TacticalFrame>

                {lockedUnits.length > 0 && (
                  <TacticalFrame
                    variant="telemetry"
                    chamfer="md"
                    accent="none"
                    contentClassName="p-4 gap-2.5"
                  >
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-secondary)]">
                      Restricted / Future Unlocks ({lockedUnits.length})
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {lockedUnits.map((u) => {
                        const isReward = mission.rewardUnitClassIds.includes(u.unitClass);
                        return (
                          <Tooltip key={u.unitClass}>
                            <TooltipTrigger
                              render={
                                <span
                                  className={`h-6 px-2 inline-flex items-center gap-1 spa-chamfer-sm border font-mono text-[10px] cursor-default ${
                                    isReward
                                      ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                                      : 'spa-surface-well border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                                  }`}
                                />
                              }
                            >
                              {isReward ? (
                                <Star className="size-2.5" />
                              ) : (
                                <Lock className="size-2.5" />
                              )}
                              <span>
                                {isReward ? 'Reward: ' : ''}
                                {u.displayName || formatUnitClassName(u.unitClass)}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="w-56 p-2.5">
                              <UnitTelemetryTooltipBody unit={u} />
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </TacticalFrame>
                )}
              </div>
            </div>
          </main>
        </ScrollArea>
        <PilotEnlistmentModal
          target={enlistTarget}
          currentAssignedPilotId={
            enlistTarget
              ? squadsById[enlistTarget.squadId]?.pilotIds?.[enlistTarget.shipIndex] ?? 0
              : 0
          }
          catalog={pilotCatalog}
          units={config.units}
          activePilotSlots={activePilotSlots}
          inventory={inventory}
          onAssign={(t, pilotId) => {
            handleSetPilot(t.squadId, t.shipIndex, pilotId);
            setEnlistTarget(null);
          }}
          onRevertToDrone={(t) => handleSetPilot(t.squadId, t.shipIndex, 0)}
          onClose={() => setEnlistTarget(null)}
        />
      </div>
    </TooltipProvider>
  );
};
