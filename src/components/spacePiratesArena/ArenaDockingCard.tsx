// src/components/spacePiratesArena/ArenaDockingCard.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { SQUAD_COLORS } from '../../utils/groupingColors';
import { GlassSelect, GlassSelectOption } from '../common/GlassSelect';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPASquadComp,
  SPASquadDoctrine,
  SPASquadFormation,
  SPAUnitConfig,
  computeSPASquadCost,
  saveSPALoadout,
} from '../../services/spaService';

export interface ArenaDockingCardProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  starterDefault?: SPAPlayerLoadout | null;
  selectedSlot: number;
  onSelectSlot: (slot: number) => void;
  onSaved: (saved: SPAPlayerLoadout) => void;
}

const FORMATION_SQUAD_IDS = [1, 2, 3, 4] as const;
const FORMATION_SLOTS = [0, 1, 2, 3, 4] as const;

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

export const ArenaDockingCard: React.FC<ArenaDockingCardProps> = ({
  config,
  loadouts,
  starterDefault,
  selectedSlot,
  onSelectSlot,
  onSaved,
}) => {
  const editSlot = selectedSlot >= 1 && selectedSlot <= 5 ? selectedSlot : 1;

  const [pickerTarget, setPickerTarget] = useState<{ squadId: number; slotIdx: number } | null>(
    null
  );
  const [name, setName] = useState<string>(`Arena Loadout ${editSlot}`);
  const [squadsById, setSquadsById] = useState<Record<number, SPASquadComp>>({});
  const [dirty, setDirty] = useState<boolean>(false);
  const [pendingSlotSwitch, setPendingSlotSwitch] = useState<number | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!pickerTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pickerTarget]);

  const deployableUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(config.units)
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [config.units]);

  const defaultHarvester = useMemo(() => {
    const harv = deployableUnits.find((u) => u.isHarvester);
    return harv?.unitClass || 'mining_barge';
  }, [deployableUnits]);

  // Hydrate 4 squad docking bays when selected slot changes (blank if unsaved)
  useEffect(() => {
    const existing = loadouts.find((l) => l.slotIndex === editSlot);

    setName(existing ? existing.name : `Arena Loadout ${editSlot}`);

    const nextSquads: Record<number, SPASquadComp> = {};
    for (const sqId of FORMATION_SQUAD_IDS) {
      const found = (existing?.squads || []).find((s) => s.id === sqId);
      nextSquads[sqId] = found
        ? { ...found, units: [...found.units] }
        : {
            id: sqId,
            name: `Squad ${sqId}`,
            formation: 'wedge',
            doctrine: 'skirmish_seek',
            leaderSlot: 0,
            units: [],
          };
    }
    setSquadsById(nextSquads);
    setDirty(false);
    setPendingSlotSwitch(null);
    setStatusMsg(null);
  }, [editSlot, loadouts]);

  const handleUpdateSquadMeta = (
    squadId: number,
    patch: Partial<Pick<SPASquadComp, 'name' | 'formation' | 'doctrine'>>
  ) => {
    setDirty(true);
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      return {
        ...prev,
        [squadId]: { ...sq, ...patch },
      };
    });
  };

  const handleDockUnit = (unitClass: string) => {
    if (!pickerTarget) return;
    const { squadId } = pickerTarget;
    setDirty(true);
    let becameFull = false;
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq || sq.units.length >= 5) return prev;
      const nextUnits = [...sq.units, unitClass];
      if (nextUnits.length >= 5) becameFull = true;
      return {
        ...prev,
        [squadId]: { ...sq, units: nextUnits },
      };
    });
    // Stay open for rapid multi-ship docking until squad is full
    if (becameFull) {
      setPickerTarget(null);
    }
  };

  const handleUndockSquadUnit = (squadId: number, slotIdx: number) => {
    setDirty(true);
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      const nextUnits = sq.units.filter((_, i) => i !== slotIdx);
      const nextLeader =
        sq.leaderSlot === slotIdx
          ? 0
          : sq.leaderSlot > slotIdx
          ? sq.leaderSlot - 1
          : sq.leaderSlot;
      return {
        ...prev,
        [squadId]: { ...sq, units: nextUnits, leaderSlot: Math.max(0, nextLeader) },
      };
    });
  };

  const handleSetSquadLeader = (squadId: number, slotIdx: number) => {
    setDirty(true);
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      return { ...prev, [squadId]: { ...sq, leaderSlot: slotIdx } };
    });
  };

  const handleClearSquad = (squadId: number) => {
    setDirty(true);
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      return { ...prev, [squadId]: { ...sq, units: [], leaderSlot: 0 } };
    });
  };

  const handleLoadStarter = () => {
    const starter =
      starterDefault ||
      config.aiPresets.find((p) => p.isStarterDefault) ||
      config.aiPresets[0];
    if (!starter) return;
    const nextSquads: Record<number, SPASquadComp> = {};
    for (const sqId of FORMATION_SQUAD_IDS) {
      const found = (starter.squads || []).find((s) => s.id === sqId);
      nextSquads[sqId] = found
        ? { ...found, units: [...found.units] }
        : {
            id: sqId,
            name: `Squad ${sqId}`,
            formation: 'wedge',
            doctrine: 'skirmish_seek',
            leaderSlot: 0,
            units: [],
          };
    }
    setSquadsById(nextSquads);
    setDirty(true);
    setStatusMsg({ kind: 'ok', text: 'Loaded starter squads — click Save to persist.' });
  };

  const requestSlotSwitch = (slot: number) => {
    if (slot === editSlot) return;
    if (dirty) {
      setPendingSlotSwitch(slot);
      return;
    }
    onSelectSlot(slot);
  };

  const handleSave = async () => {
    setStatusMsg(null);

    // Only persist squads with 2..5 ships (matching backend validation)
    const validSquads = FORMATION_SQUAD_IDS.map((id) => squadsById[id])
      .filter((sq): sq is SPASquadComp => !!sq && sq.units.length >= 2)
      .map((sq, idx) => ({
        ...sq,
        id: idx + 1,
        name: sq.name.trim() || `Squad ${idx + 1}`,
      }));

    // Auto-build 1..8 individualUnits from docked squads (always keeping at least 1 harvester)
    const indivSet = new Set<string>([defaultHarvester]);
    for (const sq of validSquads) {
      for (const cls of sq.units) {
        if (indivSet.size < 8) indivSet.add(cls);
      }
    }

    setSaving(true);
    try {
      const res = await saveSPALoadout({
        slotIndex: editSlot,
        name: name.trim() || `Arena Loadout ${editSlot}`,
        individualUnits: Array.from(indivSet),
        squads: validSquads,
        battalions: [],
      });
      onSaved(res.loadout);
      setDirty(false);
      setPendingSlotSwitch(null);
      setStatusMsg({ kind: 'ok', text: `Slot 0${editSlot} saved as active match loadout` });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Save failed',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="bg-[#0f1115]/95 border border-amber-500/40 rounded-xl p-4 flex flex-col gap-3 shadow-2xl font-mono select-none">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-800 pb-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 font-black text-xs">
            ⚓
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-black text-white uppercase tracking-wider">
                Fleet Docking &amp; Grouping Studio
              </h2>
              <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-200 text-[8px] font-black uppercase">
                Active: Slot 0{editSlot}
              </span>
            </div>
            <p className="text-[9px] font-bold text-amber-400 tracking-wider uppercase">
              Arena Loadout · 4 Squads × 5 Units
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="text"
            maxLength={60}
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              setDirty(true);
            }}
            placeholder={`Arena Loadout ${editSlot}`}
            aria-label="Loadout Name"
            className="px-2 py-1 rounded bg-[#161922] border border-slate-700 focus:border-cyan-400 focus:outline-none text-[10px] font-bold text-white w-36"
          />

          {[1, 2, 3, 4, 5].map((slot) => {
            const hasSaved = loadouts.some((l) => l.slotIndex === slot);
            const active = editSlot === slot;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => requestSlotSwitch(slot)}
                className={`px-2 py-1 rounded text-[9px] font-black uppercase border transition cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                    : 'bg-[#161922] border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                0{slot}
                {hasSaved ? '●' : ''}
              </button>
            );
          })}

          {(starterDefault || config.aiPresets.length > 0) && (
            <button
              type="button"
              onClick={handleLoadStarter}
              title="Populate squads from Starter Default preset"
              className="px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-slate-300 text-[9px] font-bold uppercase cursor-pointer transition"
            >
              Starter
            </button>
          )}

          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className={`ml-1 px-3 py-1 rounded-lg font-black text-[10px] uppercase cursor-pointer transition ${
              dirty
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                : 'bg-amber-400/80 hover:bg-amber-300 text-slate-950'
            } disabled:opacity-40`}
          >
            {saving ? 'Saving...' : dirty ? 'Save*' : 'Save'}
          </button>
        </div>
      </div>

      {pendingSlotSwitch !== null && (
        <div className="px-3 py-2 rounded-lg bg-amber-500/15 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <span className="text-amber-200 font-bold">
            Unsaved changes in Slot 0{editSlot}. Discard and switch to Slot 0{pendingSlotSwitch}?
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPendingSlotSwitch(null)}
              className="px-2 py-0.5 rounded bg-white/10 text-slate-200 cursor-pointer"
            >
              Stay
            </button>
            <button
              type="button"
              onClick={() => {
                const target = pendingSlotSwitch;
                setPendingSlotSwitch(null);
                setDirty(false);
                onSelectSlot(target);
              }}
              className="px-2.5 py-0.5 rounded bg-rose-500 text-white font-bold uppercase cursor-pointer"
            >
              Discard &amp; Switch
            </button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div
          className={`px-2.5 py-1 rounded text-[10px] font-bold border ${
            statusMsg.kind === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Squad Docking Bays (4 Squads × 5 Units) */}
      <div className="flex flex-col gap-2 p-3 bg-[#161922] rounded-xl border-2 border-slate-800 shadow-[0_0_15px_rgba(0,0,0,0.5)]">
        <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
          <span className="text-[10px] font-black uppercase tracking-wider text-white">
            Squad Docking Bays
          </span>
          <span className="text-[8px] font-bold text-slate-400">
            Click empty slots to dock units
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2">
          {FORMATION_SQUAD_IDS.map((sqId) => {
            const sqStyle = SQUAD_COLORS[sqId];
            const sq = squadsById[sqId];
            const squadUnits = sq?.units || [];
            const cost = sq
              ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
              : 0;

            return (
              <div
                key={sqId}
                className="p-2 rounded-lg border border-slate-800/80 flex flex-col gap-1.5 transition-all"
                style={{ backgroundColor: sqStyle.hex + '10' }}
              >
                <div className="flex flex-wrap justify-between items-center gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: sqStyle.hex }}
                    />
                    <span
                      className="text-[9px] font-black uppercase shrink-0"
                      style={{ color: sqStyle.hex }}
                    >
                      [{sqId}]
                    </span>
                    <input
                      type="text"
                      maxLength={32}
                      value={sq?.name ?? `Squad ${sqId}`}
                      onChange={(e) => handleUpdateSquadMeta(sqId, { name: e.target.value })}
                      aria-label={`Squad ${sqId} Label`}
                      className="px-1.5 py-0.5 rounded bg-[#0f1115]/80 border border-slate-800 focus:border-cyan-400 focus:outline-none text-[9px] font-black text-white w-28"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[8px] font-bold uppercase">
                    <GlassSelect
                      value={sq?.formation ?? 'wedge'}
                      options={FORMATION_OPTIONS}
                      onChange={(val) =>
                        handleUpdateSquadMeta(sqId, {
                          formation: val as SPASquadFormation,
                        })
                      }
                      accent="amber"
                      size="xs"
                      title={`Squad ${sqId} Formation`}
                      className="w-24"
                    />

                    <GlassSelect
                      value={sq?.doctrine ?? 'skirmish_seek'}
                      options={DOCTRINE_OPTIONS}
                      onChange={(val) =>
                        handleUpdateSquadMeta(sqId, {
                          doctrine: val as SPASquadDoctrine,
                        })
                      }
                      accent="cyan"
                      size="xs"
                      align="right"
                      title={`Squad ${sqId} Doctrine`}
                      className="w-36"
                    />

                    {cost > 0 && <span className="text-amber-300">${cost}</span>}
                    <span className="text-slate-400">
                      {squadUnits.length}/{FORMATION_SLOTS.length}
                    </span>
                    {squadUnits.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleClearSquad(sqId)}
                        title={`Clear Squad ${sqId}`}
                        className="px-1.5 py-0.5 rounded bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 text-[8px] cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {FORMATION_SLOTS.map((slotIdx) => {
                    const unitClass = squadUnits[slotIdx];
                    const cfg = unitClass ? config.units[unitClass] : null;
                    const isLeader = (sq?.leaderSlot ?? 0) === slotIdx;

                    if (unitClass && cfg) {
                      return (
                        <div
                          key={slotIdx}
                          className="bg-[#0f1115] border rounded p-1 flex flex-col justify-between shadow-sm"
                          style={{ borderColor: sqStyle.hex }}
                        >
                          <div className="flex justify-between items-center gap-0.5">
                            <span className="text-[8px] font-black truncate text-white">
                              {cfg.displayName}
                            </span>
                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleSetSquadLeader(sqId, slotIdx)}
                                className={`text-[7px] font-black px-1 rounded transition-all cursor-pointer ${
                                  isLeader
                                    ? 'bg-amber-400 text-slate-950'
                                    : 'bg-slate-800 text-slate-400 hover:text-white'
                                }`}
                                title="Set Squad Leader"
                              >
                                {isLeader ? 'LDR' : 'SET'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleUndockSquadUnit(sqId, slotIdx)}
                                className="text-[7px] bg-red-500/20 hover:bg-red-500 text-red-400 hover:text-white font-black px-1 rounded transition-all cursor-pointer"
                                title="Undock unit"
                              >
                                ✕
                              </button>
                            </div>
                          </div>
                          <span className="text-[7px] text-amber-300 font-bold uppercase truncate">
                            ${cfg.resourceCost}
                          </span>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={slotIdx}
                        type="button"
                        onClick={() => setPickerTarget({ squadId: sqId, slotIdx })}
                        className="bg-[#0f1115]/50 border border-dashed border-slate-800/80 rounded p-1 text-[8px] font-bold text-slate-500 hover:border-cyan-400 hover:text-cyan-400 transition-all flex items-center justify-center min-h-[32px] cursor-pointer"
                      >
                        + Dock
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Dock Picker Modal */}
      {pickerTarget && (
        <div
          onClick={() => setPickerTarget(null)}
          className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm z-50 flex justify-center items-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[#0f1115] border border-cyan-400 rounded-xl p-3 flex flex-col gap-2 shadow-2xl"
          >
            <div className="flex justify-between items-center border-b border-slate-800 pb-1.5">
              <span className="text-[10px] font-black text-cyan-400 uppercase tracking-wider">
                Rapid Dock into Squad [{pickerTarget.squadId}] (
                {(squadsById[pickerTarget.squadId]?.units || []).length}/5)
              </span>
              <button
                type="button"
                onClick={() => setPickerTarget(null)}
                className="px-2 py-0.5 rounded bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 text-[10px] font-bold uppercase cursor-pointer"
              >
                Done
              </button>
            </div>

            <div className="max-h-56 overflow-y-auto space-y-1 pr-1">
              {deployableUnits.map((unit) => (
                <button
                  key={unit.unitClass}
                  type="button"
                  onClick={() => handleDockUnit(unit.unitClass)}
                  className="w-full bg-[#161922] border border-slate-800 hover:border-cyan-400 rounded p-1.5 flex justify-between items-center text-left transition-all cursor-pointer"
                >
                  <div>
                    <span className="text-[10px] font-bold text-white">{unit.displayName}</span>
                    <span className="ml-2 text-[8px] text-slate-400 uppercase">
                      {unit.weightClass}W{unit.isHarvester ? ' · HARV' : ''}
                    </span>
                  </div>
                  <span className="text-[9px] font-bold text-amber-300">
                    ${unit.resourceCost}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
