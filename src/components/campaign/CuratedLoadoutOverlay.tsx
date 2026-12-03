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
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { GlassSelect, GlassSelectOption } from '../common/GlassSelect';
import { IconArrowRight, IconShield } from '../common/TacticalIcons';

export interface CuratedLoadoutOverlayProps {
  mission: CampaignMission;
  config: SPAConfigSnapshot;
  launching: boolean;
  launchError: string | null;
  onBack: () => void;
  onLaunch: (loadout: SPAPlayerLoadout) => void;
}

const SLOT_INDICES = [0, 1, 2, 3, 4] as const;

const FORMATION_OPTIONS: GlassSelectOption[] = [
  { value: 'wedge', label: 'Wedge', dotColor: '#fbbf24' },
  { value: 'line', label: 'Line', dotColor: '#38bdf8' },
  { value: 'flank', label: 'Flank', dotColor: '#a855f7' },
  { value: 'guard', label: 'Guard', dotColor: '#34d399' },
];

const DOCTRINE_OPTIONS: GlassSelectOption[] = [
  { value: 'skirmish_seek', label: 'Skirmish Seek', dotColor: '#22d3ee' },
  { value: 'raid_harvesters', label: 'Raid Harvesters', dotColor: '#fb7185' },
  { value: 'escort_harvesters', label: 'Escort Harvesters', dotColor: '#34d399' },
  { value: 'assault_base', label: 'Assault Base', dotColor: '#f97316' },
];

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
    <div className="fixed inset-0 z-50 bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
      {/* Header */}
      <header className="shrink-0 px-6 py-4 bg-[#070b15]/92 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-emerald-300">
            Mission 0{mission.missionOrder} · Curated 4×5 Fleet Loadout
          </div>
          <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-white">
            {mission.title}
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSquadsById(buildDefaultCuratedSquads(allowedUnits))}
            className="px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-mono uppercase text-slate-200 cursor-pointer transition"
          >
            Auto-Fill Recommended
          </button>
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-semibold uppercase text-slate-200 cursor-pointer transition"
          >
            Back
          </button>
          <button
            type="button"
            disabled={launching}
            onClick={handleLaunch}
            className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 hover:brightness-110 disabled:opacity-45 text-slate-950 font-display text-sm font-extrabold uppercase tracking-[0.12em] shadow-[0_8px_28px_rgba(52,211,153,0.3)] cursor-pointer transition"
          >
            <span>{launching ? 'Launching Sector...' : 'Deploy to Sector'}</span>
            <IconArrowRight size={15} />
          </button>
        </div>
      </header>

      {launchError && (
        <div className="mx-6 mt-3 px-4 py-2.5 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
          {launchError}
        </div>
      )}

      {/* Body: Left 4x5 Squad Bays + Right Allowed & Locked Mission Roster */}
      <main className="flex-1 min-h-0 overflow-y-auto p-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left: Active Battalion (4 Squad Bays x 5 Slots) */}
          <div className="lg:col-span-7 flex flex-col gap-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveBattalion(1);
                    setActiveSquadId(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold uppercase tracking-wider border transition cursor-pointer ${
                    activeBattalion === 1
                      ? 'bg-amber-400/20 border-amber-400 text-amber-200'
                      : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-white'
                  }`}
                >
                  Battalion I · Keys 1–4
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveBattalion(2);
                    setActiveSquadId(5);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-display font-bold uppercase tracking-wider border-2 transition cursor-pointer ${
                    activeBattalion === 2
                      ? 'bg-slate-200/15 border-black ring-1 ring-white/45 text-white'
                      : 'bg-white/[0.04] border-black/80 ring-1 ring-white/15 text-slate-400 hover:text-white'
                  }`}
                >
                  Battalion II · Keys 5–8
                </button>
              </div>
              <div className="text-xs font-mono text-slate-400">
                Select a Squad Bay (1–8 in battle), then click ships on the right (1–5 hulls/squad).
              </div>
            </div>

            {visibleSquadIds.map((sqId) => {
              const sq = squadsById[sqId];
              const color = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
              const isSelected = activeSquadId === sqId;
              const cost = computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier);
              const hotkey = String(sqId);

              return (
                <div
                  key={sqId}
                  onClick={() => setActiveSquadId(sqId)}
                  className={`rounded-2xl p-4 border-2 transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#0b1326]/92 border-cyan-400/75 shadow-[0_0_24px_rgba(34,211,238,0.16)]'
                      : color.hasBlackBorder
                      ? 'bg-white/[0.03] border-black ring-1 ring-white/15 hover:ring-white/30'
                      : 'bg-white/[0.03] border-white/[0.08] hover:border-white/20'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-xs font-extrabold text-slate-950 ${
                          color.hasBlackBorder ? 'border-2 border-black ring-1 ring-white/40' : ''
                        }`}
                        style={{ backgroundColor: color.hex }}
                      >
                        {hotkey}
                      </span>
                      <input
                        type="text"
                        value={sq.name}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) =>
                          setSquadsById((prev) => ({
                            ...prev,
                            [sqId]: { ...prev[sqId], name: e.target.value },
                          }))
                        }
                        className="bg-transparent border-b border-white/15 focus:border-cyan-400 focus:outline-none font-display text-sm font-bold uppercase tracking-wider text-white w-40"
                      />
                    </div>

                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <div className="w-28">
                        <GlassSelect
                          value={sq.formation}
                          options={FORMATION_OPTIONS}
                          onChange={(val) =>
                            setSquadsById((prev) => ({
                              ...prev,
                              [sqId]: { ...prev[sqId], formation: val as SPASquadFormation },
                            }))
                          }
                          size="xs"
                        />
                      </div>
                      <div className="w-36">
                        <GlassSelect
                          value={sq.doctrine}
                          options={DOCTRINE_OPTIONS}
                          onChange={(val) =>
                            setSquadsById((prev) => ({
                              ...prev,
                              [sqId]: { ...prev[sqId], doctrine: val as SPASquadDoctrine },
                            }))
                          }
                          size="xs"
                        />
                      </div>
                      <span className="font-mono text-xs font-bold text-amber-300 min-w-[54px] text-right">
                        ${cost}
                      </span>
                    </div>
                  </div>

                  {/* 5 Docking Slots */}
                  <div className="grid grid-cols-5 gap-2">
                    {SLOT_INDICES.map((slotIdx) => {
                      const cls = sq.units[slotIdx];
                      const uCfg = cls ? config.units[cls] : null;
                      const sprite = cls ? getUnitSpriteUrl(cls) : null;
                      return (
                        <div
                          key={slotIdx}
                          className={`relative h-20 rounded-xl border flex flex-col items-center justify-center p-1.5 transition ${
                            cls
                              ? 'bg-[#070d1d]/90 border-white/15'
                              : 'bg-black/25 border-dashed border-white/10'
                          }`}
                        >
                          {cls && uCfg ? (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRemoveUnit(sqId, slotIdx);
                                }}
                                title="Remove ship"
                                className="absolute top-1 right-1 w-4 h-4 rounded-full bg-rose-500/25 hover:bg-rose-500/60 text-rose-200 text-[9px] font-bold flex items-center justify-center cursor-pointer"
                              >
                                ×
                              </button>
                              {sprite ? (
                                <img src={sprite} alt={cls} className="w-8 h-8 object-contain" />
                              ) : (
                                <IconShield size={18} className="text-cyan-300" />
                              )}
                              <span className="text-[9px] font-display font-bold uppercase text-slate-100 truncate w-full text-center mt-1">
                                {uCfg.displayName || formatUnitClassName(cls)}
                              </span>
                              <span className="text-[9px] font-mono text-amber-300">${uCfg.resourceCost}</span>
                            </>
                          ) : (
                            <span className="text-[9px] font-mono uppercase text-slate-600">
                              Bay {slotIdx + 1}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Curated Allowed Fleet Hangar */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            <section className="p-4 rounded-2xl bg-white/[0.03] border border-emerald-400/25 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                  Authorized Mission Hulls ({allowedUnits.length})
                </h3>
                <span className="text-[10px] font-mono text-cyan-300">
                  Docking to Squad {activeSquadId}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {allowedUnits.map((u) => {
                  const sprite = getUnitSpriteUrl(u.unitClass);
                  const squadFull = (squadsById[activeSquadId]?.units.length ?? 0) >= 5;
                  return (
                    <button
                      key={u.unitClass}
                      type="button"
                      disabled={squadFull}
                      onClick={() => handleAddUnit(u.unitClass)}
                      className="p-2.5 rounded-xl bg-[#070c1a]/90 hover:bg-[#0f1930] border border-white/10 hover:border-emerald-400/50 disabled:opacity-40 flex flex-col items-center gap-1.5 text-center transition cursor-pointer"
                    >
                      <div className="w-10 h-10 flex items-center justify-center">
                        {sprite ? (
                          <img src={sprite} alt={u.displayName} className="w-9 h-9 object-contain" />
                        ) : (
                          <IconShield size={20} className="text-emerald-300" />
                        )}
                      </div>
                      <div className="font-display text-[11px] font-bold uppercase text-white leading-tight truncate w-full">
                        {u.displayName || formatUnitClassName(u.unitClass)}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] font-mono">
                        <span className="text-cyan-300">{u.weightClass}W</span>
                        <span className="text-slate-600">·</span>
                        <span className="text-amber-300">${u.resourceCost}</span>
                      </div>
                      <div className="text-[9px] font-mono text-slate-400 truncate w-full">
                        {u.roleTag}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {lockedUnits.length > 0 && (
              <section className="p-4 rounded-2xl bg-white/[0.02] border border-white/[0.07] flex flex-col gap-2.5">
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-slate-400">
                  Restricted / Future Unlocks ({lockedUnits.length})
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {lockedUnits.map((u) => {
                    const isReward = mission.rewardUnitClassIds.includes(u.unitClass);
                    return (
                      <span
                        key={u.unitClass}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-mono ${
                          isReward
                            ? 'bg-amber-500/12 border-amber-400/40 text-amber-200'
                            : 'bg-white/[0.02] border-white/[0.07] text-slate-500'
                        }`}
                      >
                        {isReward ? '★ Reward: ' : '🔒 '}
                        {u.displayName || formatUnitClassName(u.unitClass)}
                      </span>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        </div>
      </main>
    </div>
  );
};
