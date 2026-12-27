// src/components/campaign/CuratedLoadoutOverlay.tsx
// Curated 4x5 Mission Loadout Builder filtered strictly to mission.allowedUnitClassIds.
import React, { useEffect, useMemo, useState } from 'react';
import { CampaignMission, PlayerCampaignLoadout } from '../../services/campaignService';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  fetchPlayerPilotCatalog,
} from '../../services/pilotFleetService';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPASquadComp,
  SPAUnitConfig,
} from '../../services/spaService';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
import {
  isFlagshipPilotSlot,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Lock,
  Shield,
  Star,
  Users,
} from 'lucide-react';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  UnitTelemetryTooltipBody,
  buildSquadsMap,
} from '../common/FleetDockCard';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

export interface CuratedLoadoutOverlayProps {
  mission: CampaignMission;
  config: SPAConfigSnapshot;
  campaignLoadouts: PlayerCampaignLoadout[];
  selectedSlot: number;
  onSelectSlot: (slot: number) => void;
  onOpenFleetDocker: () => void;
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
  campaignLoadouts,
  selectedSlot,
  onSelectSlot,
  onOpenFleetDocker,
  launching,
  launchError,
  onBack,
  onLaunch,
}) => {
  const activeSlot = selectedSlot >= 1 && selectedSlot <= 5 ? selectedSlot : 1;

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

  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetchPlayerPilotCatalog()
      .then((cat) => {
        if (active) setPilotCatalog(cat);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const selectedLoadout = useMemo(
    () => campaignLoadouts.find((l) => l.slotIndex === activeSlot) ?? null,
    [campaignLoadouts, activeSlot]
  );

  const hasConfiguredFleet = useMemo(
    () => Boolean(selectedLoadout?.squads?.some((sq) => sq.units && sq.units.length > 0)),
    [selectedLoadout]
  );

  const squadsById = useMemo<Record<number, SPASquadComp>>(
    () => (hasConfiguredFleet ? buildSquadsMap(selectedLoadout?.squads) : buildDefaultCuratedSquads(allowedUnits)),
    [hasConfiguredFleet, selectedLoadout, allowedUnits]
  );

  const restrictedHullsInSlot = useMemo<string[]>(() => {
    if (!hasConfiguredFleet || allowedSet.size === 0) return [];
    const bad = new Set<string>();
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = squadsById[sqId];
      for (const cls of sq?.units ?? []) {
        if (!allowedSet.has(cls)) bad.add(cls);
      }
    }
    return Array.from(bad);
  }, [hasConfiguredFleet, allowedSet, squadsById]);

  const flagshipPilotId = hasConfiguredFleet ? selectedLoadout?.flagshipPilotId ?? 0 : 0;

  const activePilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
    const out: PlayerFleetPilotSlot[] = [];
    if (flagshipPilotId > 0) {
      out.push({
        battalionIndex: 0,
        squadSlot: 0,
        shipIndex: 0,
        unitClass: 'flagship',
        pilotId: flagshipPilotId,
      });
    }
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
  }, [squadsById, flagshipPilotId]);

  const fleetPilotCount = useMemo(
    () => activePilotSlots.filter((s) => !isFlagshipPilotSlot(s)).length,
    [activePilotSlots]
  );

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

  const pilotDockContext = useMemo<FleetDockPilotContext | undefined>(() => {
    if (!pilotCatalog) return undefined;
    return {
      catalog: pilotCatalog,
      slotErrors: pilotValidation.slotErrors,
      flagshipPilotId,
      showFlagshipBay: true,
    };
  }, [pilotCatalog, pilotValidation.slotErrors, flagshipPilotId]);

  const dockedSquadCount = useMemo(
    () => ALL_SQUAD_IDS.filter((id) => (squadsById[id]?.units.length ?? 0) > 0).length,
    [squadsById]
  );

  const canLaunch =
    !launching &&
    dockedSquadCount > 0 &&
    pilotValidation.valid &&
    restrictedHullsInSlot.length === 0;

  const handleLaunch = () => {
    const validSquads = ALL_SQUAD_IDS.map((id) => squadsById[id])
      .filter((sq): sq is SPASquadComp => Boolean(sq && sq.units.length >= 1))
      .map((sq) => ({
        ...sq,
        name: sq.name.trim() || `Squad ${sq.id}`,
      }));

    const individualUnits = allowedUnits.slice(0, 8).map((u) => u.unitClass);
    const loadout: SPAPlayerLoadout = {
      loadoutId: selectedLoadout?.loadoutId ?? 0,
      playerId: selectedLoadout?.playerId ?? 0,
      slotIndex: activeSlot,
      name: selectedLoadout?.name || `Mission ${mission.missionOrder} Strike Fleet`,
      flagshipPilotId,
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
              variant="telemetry"
              size="sm"
              onClick={onOpenFleetDocker}
            >
              <Users className="size-3.5" />
              <span>Campaign Fleet Docker</span>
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
              disabled={!canLaunch}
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
            <div className="max-w-[1360px] mx-auto grid grid-cols-1 lg:grid-cols-[760px_minmax(0,1fr)] gap-6 items-start">
              {/* Left: Canonical 760px Campaign Loadout Selector (Slots 01-05) */}
              <div className="min-w-0 flex flex-col gap-3">
                {restrictedHullsInSlot.length > 0 && (
                  <TelemetryWell
                    tone="danger"
                    contentClassName="px-3.5 py-2.5 flex items-center gap-2 text-xs text-[#ffb4c2]"
                  >
                    <AlertTriangle className="size-4 shrink-0 text-[var(--spa-danger)]" />
                    <span>
                      Slot 0{activeSlot} contains hulls restricted in OP-0{mission.missionOrder}:{' '}
                      <strong>
                        {restrictedHullsInSlot.map((c) => formatUnitClassName(c)).join(', ')}
                      </strong>
                      . Switch slots or edit in Campaign Fleet Docker.
                    </span>
                  </TelemetryWell>
                )}

                <FleetDockCard
                  units={config.units}
                  resources={config.resources}
                  squadCostMultiplier={config.ruleset.squadCostMultiplier}
                  squadsById={squadsById}
                  pilotDock={pilotDockContext}
                  readOnly
                  title={
                    hasConfiguredFleet && selectedLoadout
                      ? selectedLoadout.name
                      : `Slot 0${activeSlot} (Default Recommended)`
                  }
                  statusToast={
                    !pilotValidation.valid
                      ? { kind: 'err', text: pilotValidation.errors[0] || 'Invalid pilot roster' }
                      : null
                  }
                  resetKey={activeSlot}
                  headerRight={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className="font-mono text-[9px] border-cyan-500/40 text-cyan-200"
                      >
                        {fleetPilotCount}/40 Pilots
                      </Badge>
                      <Badge
                        variant="outline"
                        className="font-mono text-[9px] border-amber-500/40 text-amber-200"
                      >
                        GADM {pilotValidation.grandAdmiralCount}/1
                      </Badge>
                      <ToggleGroup
                        multiple={false}
                        spacing={1}
                        value={[String(activeSlot)]}
                        onValueChange={(nextValues) => {
                          if (nextValues.length === 0) return;
                          const slot = Number(nextValues[0]);
                          if (Number.isInteger(slot) && slot >= 1 && slot <= 5 && slot !== activeSlot) {
                            onSelectSlot(slot);
                          }
                        }}
                        aria-label="Select Campaign Loadout Slot"
                        className="gap-1"
                      >
                        {LOADOUT_SLOTS.map((slot) => {
                          const saved = campaignLoadouts.find((l) => l.slotIndex === slot);
                          return (
                            <Tooltip key={slot}>
                              <TooltipTrigger
                                render={
                                  <ToggleGroupItem
                                    value={String(slot)}
                                    variant="outline"
                                    size="xs"
                                    className="relative h-6 w-7 px-0 spa-chamfer-sm text-[9px] font-black uppercase bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                                  />
                                }
                              >
                                <span>0{slot}</span>
                                {saved && (
                                  <span className="absolute top-0.5 right-0.5 size-1 bg-[var(--spa-cyan)]" />
                                )}
                              </TooltipTrigger>
                              <TooltipContent side="top" className="font-mono text-[10px]">
                                {saved ? saved.name : `Slot 0${slot} (Empty — uses recommended fleet)`}
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </ToggleGroup>
                    </div>
                  }
                />
              </div>

              {/* Right: Mission Hull Authorization & Unlock Reference */}
              <div className="min-w-0 flex flex-col gap-4">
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
        </div>
    </TooltipProvider>
  );
};
