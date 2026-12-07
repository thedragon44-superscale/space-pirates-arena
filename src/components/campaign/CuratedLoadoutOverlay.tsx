// src/components/campaign/CuratedLoadoutOverlay.tsx
// Curated 4x5 Mission Loadout Builder filtered strictly to mission.allowedUnitClassIds.
import React, { useCallback, useMemo, useState } from 'react';
import { CampaignMission } from '../../services/campaignService';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPASquadComp,
  SPAUnitConfig,
} from '../../services/spaService';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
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
  UnitTelemetryTooltipBody,
} from '../common/FleetDockCard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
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
      doctrine: 'escort_harvesters',
      leaderSlot: 0,
      units: s1,
    },
    2: {
      id: 2,
      name: 'Raider Wing',
      formation: 'flank',
      doctrine: 'raid_harvesters',
      leaderSlot: 0,
      units: s2,
    },
    3: {
      id: 3,
      name: 'Skirmish Line',
      formation: 'line',
      doctrine: 'skirmish_seek',
      leaderSlot: 0,
      units: s3,
    },
    4: {
      id: 4,
      name: 'Siege Lance',
      formation: 'wedge',
      doctrine: 'assault_base',
      leaderSlot: 0,
      units: s4,
    },
    5: {
      id: 5,
      name: 'Reserve Convoy',
      formation: 'guard',
      doctrine: 'escort_harvesters',
      leaderSlot: 0,
      units: [],
    },
    6: {
      id: 6,
      name: 'Flank Interceptors',
      formation: 'flank',
      doctrine: 'raid_harvesters',
      leaderSlot: 0,
      units: [],
    },
    7: {
      id: 7,
      name: 'Support Wing',
      formation: 'line',
      doctrine: 'skirmish_seek',
      leaderSlot: 0,
      units: [],
    },
    8: {
      id: 8,
      name: 'Heavy Strike',
      formation: 'wedge',
      doctrine: 'assault_base',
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

  const handleUpdateSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      setSquadsById((prev) => {
        const sq = prev[squadId];
        if (!sq) return prev;
        const nextSq = updater(sq);
        if (nextSq === sq) return prev;
        return { ...prev, [squadId]: nextSq };
      });
    },
    []
  );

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
      <div className="relative h-full w-full bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
        {/* Header */}
        <header className="shrink-0 px-6 py-3.5 bg-[#070b15]/96 border-b border-white/[0.1] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-300">
              Mission 0{mission.missionOrder} · Curated 4×5 Fleet Loadout
            </div>
            <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-white">
              {mission.title}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSquadsById(buildDefaultCuratedSquads(allowedUnits))}
              className="bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-xs font-mono uppercase text-slate-200 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              <span>Auto-Fill Recommended</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onBack}
              className="bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-xs font-semibold uppercase text-slate-200 cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back</span>
            </Button>
            <Button
              type="button"
              size="lg"
              disabled={launching || dockedSquadCount === 0}
              onClick={handleLaunch}
              className="h-9 px-6 bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 disabled:opacity-45 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.12em] shadow-[0_8px_28px_rgba(52,211,153,0.3)] cursor-pointer"
            >
              <span>{launching ? 'Launching Sector...' : 'Deploy to Sector'}</span>
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </header>

        {launchError && (
          <div className="mx-6 mt-3 px-4 py-2.5 rounded-none bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
            {launchError}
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
                  resetKey={mission.missionOrder}
                  headerRight={
                    <Badge
                      variant="outline"
                      className="h-5 px-2 bg-emerald-500/12 border-emerald-400/35 text-emerald-300 text-[9px] font-mono uppercase"
                    >
                      {allowedUnits.length} Authorized Hull{allowedUnits.length === 1 ? '' : 's'}
                    </Badge>
                  }
                />
              </div>

              {/* Right: Mission Hull Authorization & Unlock Reference */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                <section className="p-4 rounded-none bg-[#070c18]/94 border border-emerald-400/30 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                      Authorized Mission Hulls ({allowedUnits.length})
                    </h3>
                    <span className="text-[10px] font-mono text-slate-400">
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
                              <div className="w-full bg-[#040814]/92 border border-white/[0.1] hover:border-emerald-400/50 rounded-none p-2 flex items-center gap-2.5 text-left transition cursor-default" />
                            }
                          >
                            <div className="size-9 rounded-none bg-[#070c18] border border-white/[0.08] flex items-center justify-center shrink-0">
                              {sprite ? (
                                <img
                                  src={sprite}
                                  alt={u.displayName}
                                  className="size-7 object-contain"
                                  draggable={false}
                                />
                              ) : (
                                <Shield className="size-4 text-emerald-300" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="font-display text-xs font-bold uppercase text-white truncate leading-tight">
                                {u.displayName || formatUnitClassName(u.unitClass)}
                              </div>
                              <div className="flex items-center justify-between gap-1 mt-1 font-mono text-[9px] tabular-nums">
                                <div className="flex items-center gap-1">
                                  <Badge
                                    variant="outline"
                                    className="h-3.5 px-1 py-0 bg-white/[0.04] border-white/12 text-slate-300 text-[8px]"
                                  >
                                    {u.weightClass}W
                                  </Badge>
                                  {u.isHarvester && (
                                    <Badge
                                      variant="outline"
                                      className="h-3.5 px-1 py-0 bg-emerald-500/15 border-emerald-400/40 text-emerald-300 text-[8px]"
                                    >
                                      HARV
                                    </Badge>
                                  )}
                                </div>
                                <span className="font-bold text-amber-300">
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
                </section>

                {lockedUnits.length > 0 && (
                  <section className="p-4 rounded-none bg-[#070c18]/80 border border-white/[0.08] flex flex-col gap-2.5">
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-400">
                      Restricted / Future Unlocks ({lockedUnits.length})
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {lockedUnits.map((u) => {
                        const isReward = mission.rewardUnitClassIds.includes(u.unitClass);
                        return (
                          <Tooltip key={u.unitClass}>
                            <TooltipTrigger
                              render={
                                <Badge
                                  variant="outline"
                                  className={`h-6 px-2 text-[10px] normal-case cursor-default ${
                                    isReward
                                      ? 'bg-amber-500/12 border-amber-400/40 text-amber-200'
                                      : 'bg-white/[0.02] border-white/[0.08] text-slate-500'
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
                  </section>
                )}
              </div>
            </div>
          </main>
        </ScrollArea>
      </div>
    </TooltipProvider>
  );
};
