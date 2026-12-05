// src/components/campaign/CuratedLoadoutOverlay.tsx
// Curated 4x5 Mission Loadout Builder filtered strictly to mission.allowedUnitClassIds.
import React, { useMemo, useState } from 'react';
import { CampaignMission } from '../../services/campaignService';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPASquadComp,
  SPASquadDoctrine,
  SPASquadFormation,
  SPAUnitConfig,
  computeSPASquadCost,
} from '../../services/spaService';
import {
  ALL_SQUAD_IDS,
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import {
  ArrowLeft,
  ArrowRight,
  Lock,
  RotateCcw,
  Shield,
  Star,
  X,
} from 'lucide-react';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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

const SLOT_INDICES = [0, 1, 2, 3, 4] as const;

interface TacticalOption<T extends string> {
  value: T;
  label: string;
  dotColor: string;
}

const FORMATION_OPTIONS: readonly TacticalOption<SPASquadFormation>[] = [
  { value: 'wedge', label: 'Wedge', dotColor: '#fbbf24' },
  { value: 'line', label: 'Line', dotColor: '#38bdf8' },
  { value: 'flank', label: 'Flank', dotColor: '#a855f7' },
  { value: 'guard', label: 'Guard', dotColor: '#34d399' },
];

const DOCTRINE_OPTIONS: readonly TacticalOption<SPASquadDoctrine>[] = [
  { value: 'skirmish_seek', label: 'Skirmish Seek', dotColor: '#22d3ee' },
  { value: 'raid_harvesters', label: 'Raid Harvesters', dotColor: '#fb7185' },
  { value: 'escort_harvesters', label: 'Escort Harvesters', dotColor: '#34d399' },
  { value: 'assault_base', label: 'Assault Base', dotColor: '#f97316' },
];

const UnitTelemetryTooltipBody: React.FC<{ unit: SPAUnitConfig }> = ({ unit }) => {
  const spriteUrl = getUnitSpriteUrl(unit.unitClass);
  const dps =
    unit.canFire && unit.maxCooldown > 0 && unit.damagePerShot > 0
      ? Math.round((unit.damagePerShot * 60) / unit.maxCooldown)
      : 0;

  return (
    <div className="flex flex-col gap-1.5 font-mono text-[10px]">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
        <div className="flex items-center gap-1.5 min-w-0">
          {spriteUrl && (
            <img
              src={spriteUrl}
              alt={unit.displayName}
              className="size-5 object-contain shrink-0"
              draggable={false}
            />
          )}
          <div className="min-w-0">
            <div className="font-display text-xs font-bold uppercase text-white truncate leading-tight">
              {unit.displayName || formatUnitClassName(unit.unitClass)}
            </div>
            <div className="text-[8px] uppercase text-slate-400 truncate">
              {unit.roleTag || 'Combat Craft'} · {unit.weightClass}W
              {unit.isHarvester ? ' · Harvester' : ''}
            </div>
          </div>
        </div>
        <span className="font-bold text-amber-300 tabular-nums shrink-0">
          ${unit.resourceCost}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-[9px] tabular-nums">
        <div>
          <div className="text-slate-500 uppercase text-[8px]">Shield</div>
          <div className="text-sky-300 font-bold">{Math.round(unit.shieldBase)}</div>
        </div>
        <div>
          <div className="text-slate-500 uppercase text-[8px]">Hull</div>
          <div className="text-emerald-300 font-bold">{Math.round(unit.hullBase)}</div>
        </div>
        <div>
          <div className="text-slate-500 uppercase text-[8px]">DPS</div>
          <div className="text-orange-300 font-bold">{dps > 0 ? `${dps}/s` : '—'}</div>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-1 text-[9px] text-slate-400 tabular-nums">
        <span>
          Spd: <strong className="text-slate-200">{Math.round(unit.speed)}</strong>
        </span>
        {unit.isHarvester ? (
          <span>
            Cargo: <strong className="text-amber-300">${unit.cargoCapacity}</strong> ·{' '}
            <strong className="text-emerald-300">{unit.harvestRatePerSec}/s</strong>
          </span>
        ) : (
          <span>
            Rng: <strong className="text-cyan-300">{Math.round(unit.projectileRange)}px</strong>
          </span>
        )}
      </div>
    </div>
  );
};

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
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [activeSquadId, setActiveSquadId] = useState<number>(1);
  const visibleSquadIds =
    activeBattalion === 1 ? BATTALION_1_SQUAD_IDS : BATTALION_2_SQUAD_IDS;

  const handleAddUnit = (unitClass: string) => {
    setSquadsById((prev) => {
      const sq = prev[activeSquadId];
      if (!sq || sq.units.length >= 5) return prev;
      return {
        ...prev,
        [activeSquadId]: { ...sq, units: [...sq.units, unitClass] },
      };
    });
  };

  const handleRemoveUnit = (squadId: number, slotIdx: number) => {
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      const next = sq.units.filter((_, i) => i !== slotIdx);
      const nextLeader =
        sq.leaderSlot === slotIdx ? 0 : sq.leaderSlot > slotIdx ? sq.leaderSlot - 1 : sq.leaderSlot;
      return {
        ...prev,
        [squadId]: { ...sq, units: next, leaderSlot: Math.max(0, nextLeader) },
      };
    });
  };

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
              disabled={launching}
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
              {/* Left: Active Battalion (4 Squad Bays x 5 Slots) */}
              <div className="lg:col-span-7 flex flex-col gap-3">
                <Tabs
                  value={String(activeBattalion)}
                  onValueChange={(val) => {
                    if (val === '1') {
                      setActiveBattalion(1);
                      setActiveSquadId(1);
                    } else if (val === '2') {
                      setActiveBattalion(2);
                      setActiveSquadId(5);
                    }
                  }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <TabsList className="h-auto bg-transparent border-0 p-0 gap-1.5">
                      <TabsTrigger
                        value="1"
                        className="h-8 px-3 font-display text-xs font-bold uppercase tracking-wider border border-white/12 bg-[#070c18] text-slate-400 hover:text-white data-active:bg-amber-400/20 data-active:border-amber-400 data-active:text-amber-200"
                      >
                        Battalion I · Keys 1–4
                      </TabsTrigger>
                      <TabsTrigger
                        value="2"
                        className="h-8 px-3 font-display text-xs font-bold uppercase tracking-wider border-2 border-black ring-1 ring-white/15 bg-[#070c18] text-slate-400 hover:text-white data-active:bg-slate-200/15 data-active:border-black data-active:ring-white/45 data-active:text-white"
                      >
                        Battalion II · Keys 5–8
                      </TabsTrigger>
                    </TabsList>
                    <div className="text-[11px] font-mono text-slate-400">
                      Select a Squad Bay (1–8), then click hulls on the right (1–5/squad).
                    </div>
                  </div>
                </Tabs>

                {visibleSquadIds.map((sqId) => {
                  const sq = squadsById[sqId];
                  const color = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                  const isSelected = activeSquadId === sqId;
                  const cost = computeSPASquadCost(
                    sq,
                    config.units,
                    config.ruleset.squadCostMultiplier
                  );
                  const hotkey = String(sqId);
                  const currentFormation =
                    FORMATION_OPTIONS.find((o) => o.value === sq.formation) || FORMATION_OPTIONS[0];
                  const currentDoctrine =
                    DOCTRINE_OPTIONS.find((o) => o.value === sq.doctrine) || DOCTRINE_OPTIONS[0];

                  return (
                    <div
                      key={sqId}
                      onClick={() => setActiveSquadId(sqId)}
                      className={`rounded-none p-3.5 border-2 transition cursor-pointer ${
                        isSelected
                          ? 'bg-[#091224]/95 border-cyan-400/80 shadow-[0_0_24px_rgba(34,211,238,0.16)]'
                          : color.hasBlackBorder
                          ? 'bg-[#070c18]/90 border-black ring-1 ring-white/15 hover:ring-white/30'
                          : 'bg-[#070c18]/90 border-white/[0.1] hover:border-white/25'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="default"
                            className={`h-5 px-2 py-0 font-mono text-xs font-extrabold text-slate-950 border-0 ${
                              color.hasBlackBorder ? 'border-2 border-black ring-1 ring-white/40' : ''
                            }`}
                            style={{ backgroundColor: color.hex }}
                          >
                            {hotkey}
                          </Badge>
                          <Input
                            type="text"
                            value={sq.name}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              setSquadsById((prev) => ({
                                ...prev,
                                [sqId]: { ...prev[sqId], name: e.target.value },
                              }))
                            }
                            aria-label={`Squad ${sqId} Name`}
                            className="h-6 px-2 py-0.5 bg-[#040814]/90 border-white/12 font-display text-xs font-bold uppercase tracking-wider text-white w-40"
                          />
                        </div>

                        <div
                          className="flex items-center gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Select
                            value={currentFormation.value}
                            onValueChange={(val) => {
                              if (val) {
                                setSquadsById((prev) => ({
                                  ...prev,
                                  [sqId]: {
                                    ...prev[sqId],
                                    formation: val as SPASquadFormation,
                                  },
                                }));
                              }
                            }}
                          >
                            <SelectTrigger
                              size="sm"
                              aria-label={`Squad ${sqId} Formation`}
                              className="h-6 w-24 px-1.5 text-[9px] font-mono font-bold uppercase bg-[#040814]/95 border-amber-400/35 text-amber-200 hover:border-amber-400/70"
                            >
                              <span className="flex items-center gap-1.5 min-w-0 truncate">
                                <span
                                  className="size-1.5 rounded-none shrink-0"
                                  style={{ backgroundColor: currentFormation.dotColor }}
                                />
                                <span className="truncate">{currentFormation.label}</span>
                              </span>
                            </SelectTrigger>
                            <SelectContent align="start">
                              {FORMATION_OPTIONS.map((opt) => (
                                <SelectItem
                                  key={opt.value}
                                  value={opt.value}
                                  className="font-mono text-[10px] uppercase"
                                >
                                  <span
                                    className="size-1.5 rounded-none shrink-0"
                                    style={{ backgroundColor: opt.dotColor }}
                                  />
                                  <span>{opt.label}</span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          <Select
                            value={currentDoctrine.value}
                            onValueChange={(val) => {
                              if (val) {
                                setSquadsById((prev) => ({
                                  ...prev,
                                  [sqId]: {
                                    ...prev[sqId],
                                    doctrine: val as SPASquadDoctrine,
                                  },
                                }));
                              }
                            }}
                          >
                            <SelectTrigger
                              size="sm"
                              aria-label={`Squad ${sqId} Doctrine`}
                              className="h-6 w-36 px-1.5 text-[9px] font-mono font-bold uppercase bg-[#040814]/95 border-cyan-400/35 text-cyan-200 hover:border-cyan-400/70"
                            >
                              <span className="flex items-center gap-1.5 min-w-0 truncate">
                                <span
                                  className="size-1.5 rounded-none shrink-0"
                                  style={{ backgroundColor: currentDoctrine.dotColor }}
                                />
                                <span className="truncate">{currentDoctrine.label}</span>
                              </span>
                            </SelectTrigger>
                            <SelectContent align="end">
                              {DOCTRINE_OPTIONS.map((opt) => (
                                <SelectItem
                                  key={opt.value}
                                  value={opt.value}
                                  className="font-mono text-[10px] uppercase"
                                >
                                  <span
                                    className="size-1.5 rounded-none shrink-0"
                                    style={{ backgroundColor: opt.dotColor }}
                                  />
                                  <span>{opt.label}</span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>

                          <span className="font-mono text-xs font-bold text-amber-300 min-w-[52px] text-right tabular-nums">
                            ${cost}
                          </span>
                        </div>
                      </div>

                      {/* 5 Docking Slots */}
                      <div className="grid grid-cols-5 gap-1.5">
                        {SLOT_INDICES.map((slotIdx) => {
                          const cls = sq.units[slotIdx];
                          const uCfg = cls ? config.units[cls] : null;
                          const sprite = cls ? getUnitSpriteUrl(cls) : null;

                          if (cls && uCfg) {
                            return (
                              <Tooltip key={slotIdx}>
                                <TooltipTrigger
                                  render={
                                    <div className="relative h-18 rounded-none border bg-[#040814]/95 border-white/15 flex flex-col items-center justify-center p-1.5 transition" />
                                  }
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleRemoveUnit(sqId, slotIdx);
                                    }}
                                    aria-label={`Remove ${uCfg.displayName || cls}`}
                                    className="absolute top-1 right-1 size-4 rounded-none bg-rose-500/25 hover:bg-rose-500 text-rose-200 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                                  >
                                    <X className="size-2.5" />
                                  </button>
                                  {sprite ? (
                                    <img
                                      src={sprite}
                                      alt={cls}
                                      className="size-7 object-contain"
                                      draggable={false}
                                    />
                                  ) : (
                                    <Shield className="size-4 text-cyan-300" />
                                  )}
                                  <span className="text-[9px] font-display font-bold uppercase text-slate-100 truncate w-full text-center mt-0.5 leading-tight">
                                    {uCfg.displayName || formatUnitClassName(cls)}
                                  </span>
                                  <span className="text-[9px] font-mono text-amber-300 tabular-nums leading-tight">
                                    ${uCfg.resourceCost}
                                  </span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="w-56 p-2.5">
                                  <UnitTelemetryTooltipBody unit={uCfg} />
                                </TooltipContent>
                              </Tooltip>
                            );
                          }

                          return (
                            <div
                              key={slotIdx}
                              className="h-18 rounded-none border border-dashed border-white/12 bg-black/25 flex items-center justify-center p-1.5"
                            >
                              <span className="text-[9px] font-mono uppercase text-slate-600">
                                Bay {slotIdx + 1}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right: Curated Allowed Fleet Hangar (Matches Arena Rapid Dock 2-Column Layout) */}
              <div className="lg:col-span-5 flex flex-col gap-4">
                <section className="p-4 rounded-none bg-[#070c18]/94 border border-emerald-400/30 flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                      Authorized Mission Hulls ({allowedUnits.length})
                    </h3>
                    <Badge
                      variant="outline"
                      className="h-5 px-2 bg-cyan-500/15 border-cyan-400/40 text-cyan-200 text-[9px]"
                    >
                      Docking &rarr; Squad {activeSquadId}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {allowedUnits.map((u) => {
                      const sprite = getUnitSpriteUrl(u.unitClass);
                      const squadFull = (squadsById[activeSquadId]?.units.length ?? 0) >= 5;
                      return (
                        <Tooltip key={u.unitClass}>
                          <TooltipTrigger render={<span className="block" />}>
                            <button
                              type="button"
                              disabled={squadFull}
                              onClick={() => handleAddUnit(u.unitClass)}
                              className="w-full bg-[#040814]/92 border border-white/[0.1] hover:border-emerald-400 hover:bg-[#0a1628] disabled:opacity-40 disabled:cursor-not-allowed rounded-none p-2 flex items-center gap-2.5 text-left transition cursor-pointer"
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
                            </button>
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
