// src/components/spacePiratesArena/ArenaDockingCard.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Anchor, Plus, RotateCcw, Save, Star, Trash2, X } from 'lucide-react';
import { useNavigationGuard } from '../../config/shellStore';
import {
  ALL_SQUAD_IDS,
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import { getUnitSpriteUrl } from '../../utils/unitFormatting';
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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface ArenaDockingCardProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  starterDefault?: SPAPlayerLoadout | null;
  selectedSlot: number;
  onSelectSlot: (slot: number) => void;
  onSaved: (saved: SPAPlayerLoadout) => void;
}

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;
const FORMATION_SLOTS = [0, 1, 2, 3, 4] as const;

interface TacticalOption<T extends string> {
  value: T;
  label: string;
  dotColor: string;
}

interface SlotDraft {
  name: string;
  squadsById: Record<number, SPASquadComp>;
}

interface PickerTarget {
  squadId: number;
  replaceSlotIdx: number | null;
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

function computeUnitDps(unit: SPAUnitConfig): number {
  if (!unit.canFire || unit.maxCooldown <= 0 || unit.damagePerShot <= 0) return 0;
  return Math.round((unit.damagePerShot * 60) / unit.maxCooldown);
}

function buildSquadsMap(squads?: SPASquadComp[]): Record<number, SPASquadComp> {
  const nextSquads: Record<number, SPASquadComp> = {};
  for (const sqId of ALL_SQUAD_IDS) {
    const found = (squads || []).find((s) => s.id === sqId);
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
  return nextSquads;
}

function buildDraftFromLoadout(slot: number, existing?: SPAPlayerLoadout): SlotDraft {
  return {
    name: existing ? existing.name : `Arena Loadout ${slot}`,
    squadsById: buildSquadsMap(existing?.squads),
  };
}

function buildAllSlotDrafts(loadouts: SPAPlayerLoadout[]): Record<number, SlotDraft> {
  const out: Record<number, SlotDraft> = {};
  for (const slot of LOADOUT_SLOTS) {
    const existing = loadouts.find((l) => l.slotIndex === slot);
    out[slot] = buildDraftFromLoadout(slot, existing);
  }
  return out;
}

const UnitTelemetryTooltipBody: React.FC<{ unit: SPAUnitConfig }> = ({ unit }) => {
  const spriteUrl = getUnitSpriteUrl(unit.unitClass);
  const dps = computeUnitDps(unit);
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
              {unit.displayName}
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

export const ArenaDockingCard: React.FC<ArenaDockingCardProps> = ({
  config,
  loadouts,
  starterDefault,
  selectedSlot,
  onSelectSlot,
  onSaved,
}) => {
  const editSlot = selectedSlot >= 1 && selectedSlot <= 5 ? selectedSlot : 1;

  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
  const [draftsBySlot, setDraftsBySlot] = useState<Record<number, SlotDraft>>(() =>
    buildAllSlotDrafts(loadouts)
  );
  const [dirtySlots, setDirtySlots] = useState<Set<number>>(() => new Set());
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const dirtySlotsRef = useRef<Set<number>>(new Set());
  const statusTimerRef = useRef<number | null>(null);

  const showStatus = (next: { kind: 'ok' | 'err'; text: string } | null, autoDismissMs = 3600) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    setStatusMsg(next);
    if (next && autoDismissMs > 0) {
      statusTimerRef.current = window.setTimeout(() => {
        setStatusMsg(null);
        statusTimerRef.current = null;
      }, autoDismissMs);
    }
  };

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const markSlotDirty = (slot: number) => {
    if (dirtySlotsRef.current.has(slot)) return;
    const next = new Set(dirtySlotsRef.current);
    next.add(slot);
    dirtySlotsRef.current = next;
    setDirtySlots(next);
  };

  const clearDirtySlots = (slots: number[]) => {
    const next = new Set(dirtySlotsRef.current);
    for (const s of slots) next.delete(s);
    dirtySlotsRef.current = next;
    setDirtySlots(next);
  };

  const hasAnyDirty = dirtySlots.size > 0;

  useNavigationGuard('arena-docking', () => {
    if (dirtySlots.size === 0) return null;
    const labels = Array.from(dirtySlots)
      .sort((a, b) => a - b)
      .map((s) => `0${s}`)
      .join(', ');
    return `You have unsaved changes in Fleet Docking Slot${dirtySlots.size > 1 ? 's' : ''} ${labels}.`;
  });

  // Hydrate clean slots whenever `loadouts` updates without overwriting any dirty draft
  useEffect(() => {
    setDraftsBySlot((prev) => {
      const next: Record<number, SlotDraft> = { ...prev };
      for (const slot of LOADOUT_SLOTS) {
        if (dirtySlotsRef.current.has(slot)) continue;
        const existing = loadouts.find((l) => l.slotIndex === slot);
        next[slot] = buildDraftFromLoadout(slot, existing);
      }
      return next;
    });
  }, [loadouts]);

  const activeDraft = draftsBySlot[editSlot] ?? buildDraftFromLoadout(editSlot);
  const { name, squadsById } = activeDraft;

  const updateActiveDraft = (updater: (prev: SlotDraft) => SlotDraft) => {
    markSlotDirty(editSlot);
    setDraftsBySlot((prev) => {
      const current = prev[editSlot] ?? buildDraftFromLoadout(editSlot);
      return {
        ...prev,
        [editSlot]: updater(current),
      };
    });
  };

  const deployableUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(config.units)
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [config.units]);

  const visibleSquadIds =
    activeBattalion === 1 ? BATTALION_1_SQUAD_IDS : BATTALION_2_SQUAD_IDS;

  const battalionCounts = useMemo(() => {
    let b1 = 0;
    let b2 = 0;
    for (const id of BATTALION_1_SQUAD_IDS) {
      if ((squadsById[id]?.units.length ?? 0) > 0) b1++;
    }
    for (const id of BATTALION_2_SQUAD_IDS) {
      if ((squadsById[id]?.units.length ?? 0) > 0) b2++;
    }
    return { b1, b2 };
  }, [squadsById]);

  const handleUpdateSquadMeta = (
    squadId: number,
    patch: Partial<Pick<SPASquadComp, 'name' | 'formation' | 'doctrine'>>
  ) => {
    updateActiveDraft((draft) => {
      const sq = draft.squadsById[squadId];
      if (!sq) return draft;
      return {
        ...draft,
        squadsById: {
          ...draft.squadsById,
          [squadId]: { ...sq, ...patch },
        },
      };
    });
  };

  const handleDockUnit = (unitClass: string) => {
    if (!pickerTarget) return;
    const { squadId, replaceSlotIdx } = pickerTarget;
    const currentUnits = squadsById[squadId]?.units || [];

    if (replaceSlotIdx !== null && replaceSlotIdx >= 0 && replaceSlotIdx < currentUnits.length) {
      updateActiveDraft((draft) => {
        const sq = draft.squadsById[squadId];
        if (!sq || replaceSlotIdx >= sq.units.length) return draft;
        const nextUnits = [...sq.units];
        nextUnits[replaceSlotIdx] = unitClass;
        return {
          ...draft,
          squadsById: {
            ...draft.squadsById,
            [squadId]: { ...sq, units: nextUnits },
          },
        };
      });

      // Auto-close only if all 5 slots are full; otherwise switch to rapid-fill mode for remaining empty slots
      if (currentUnits.length >= 5) {
        setPickerTarget(null);
      } else {
        setPickerTarget({ squadId, replaceSlotIdx: null });
      }
      return;
    }

    if (currentUnits.length >= 5) {
      setPickerTarget(null);
      return;
    }

    updateActiveDraft((draft) => {
      const sq = draft.squadsById[squadId];
      if (!sq || sq.units.length >= 5) return draft;
      return {
        ...draft,
        squadsById: {
          ...draft.squadsById,
          [squadId]: { ...sq, units: [...sq.units, unitClass] },
        },
      };
    });

    if (currentUnits.length + 1 >= 5) {
      setPickerTarget(null);
    }
  };

  const handleUndockSquadUnit = (squadId: number, slotIdx: number) => {
    updateActiveDraft((draft) => {
      const sq = draft.squadsById[squadId];
      if (!sq) return draft;
      const nextUnits = sq.units.filter((_, i) => i !== slotIdx);
      const nextLeader =
        sq.leaderSlot === slotIdx
          ? 0
          : sq.leaderSlot > slotIdx
          ? sq.leaderSlot - 1
          : sq.leaderSlot;
      return {
        ...draft,
        squadsById: {
          ...draft.squadsById,
          [squadId]: { ...sq, units: nextUnits, leaderSlot: Math.max(0, nextLeader) },
        },
      };
    });
  };

  const handleSetSquadLeader = (squadId: number, slotIdx: number) => {
    updateActiveDraft((draft) => {
      const sq = draft.squadsById[squadId];
      if (!sq) return draft;
      return {
        ...draft,
        squadsById: {
          ...draft.squadsById,
          [squadId]: { ...sq, leaderSlot: slotIdx },
        },
      };
    });
  };

  const handleClearSquad = (squadId: number) => {
    updateActiveDraft((draft) => {
      const sq = draft.squadsById[squadId];
      if (!sq) return draft;
      return {
        ...draft,
        squadsById: {
          ...draft.squadsById,
          [squadId]: { ...sq, units: [], leaderSlot: 0 },
        },
      };
    });
  };

  const handleLoadStarter = () => {
    const starter =
      starterDefault ||
      config.aiPresets.find((p) => p.isStarterDefault) ||
      config.aiPresets[0];
    if (!starter) return;
    updateActiveDraft((draft) => ({
      ...draft,
      squadsById: buildSquadsMap(starter.squads),
    }));
    showStatus({ kind: 'ok', text: `Loaded starter into Slot 0${editSlot} — click Save to persist.` });
  };

  const handleSave = async () => {
    showStatus(null);

    // Save all dirty slots as one batch (or the current slot if none are dirty).
    // Order `editSlot` last so parent `onSaved` finishes on the currently viewed slot.
    const rawTargets =
      dirtySlotsRef.current.size > 0
        ? Array.from(dirtySlotsRef.current).sort((a, b) => a - b)
        : [editSlot];
    const targetSlots = [
      ...rawTargets.filter((s) => s !== editSlot),
      ...(rawTargets.includes(editSlot) ? [editSlot] : []),
    ];

    // Pre-flight validation across the entire batch before sending any requests
    const payloads: Array<{
      slot: number;
      name: string;
      individualUnits: string[];
      squads: SPASquadComp[];
    }> = [];

    for (const slot of targetSlots) {
      const draft = draftsBySlot[slot] ?? buildDraftFromLoadout(slot);
      const validSquads = ALL_SQUAD_IDS.map((id) => draft.squadsById[id])
        .filter((sq): sq is SPASquadComp => !!sq && sq.units.length >= 1)
        .map((sq) => ({
          ...sq,
          name: sq.name.trim() || `Squad ${sq.id}`,
        }));

      if (validSquads.length === 0) {
        if (slot !== editSlot) onSelectSlot(slot);
        showStatus(
          {
            kind: 'err',
            text: `Slot 0${slot}: Dock at least 1 squad (1–5 ships) before saving.`,
          },
          5000
        );
        return;
      }

      const indivSet = new Set<string>();
      for (const sq of validSquads) {
        for (const cls of sq.units) {
          if (indivSet.size < 8) indivSet.add(cls);
        }
      }

      payloads.push({
        slot,
        name: draft.name.trim() || `Arena Loadout ${slot}`,
        individualUnits: Array.from(indivSet),
        squads: validSquads,
      });
    }

    setSaving(true);
    const savedSlots: number[] = [];
    try {
      const savedResults: SPAPlayerLoadout[] = [];
      for (const p of payloads) {
        const res = await saveSPALoadout({
          slotIndex: p.slot,
          name: p.name,
          individualUnits: p.individualUnits,
          squads: p.squads,
          battalions: [],
        });
        savedSlots.push(p.slot);
        savedResults.push(res.loadout);
      }

      // Clear dirty flags before notifying parent so re-hydration stays in sync
      clearDirtySlots(savedSlots);
      for (const saved of savedResults) {
        onSaved(saved);
      }

      const label =
        savedSlots.length === 1
          ? `Slot 0${savedSlots[0]} saved`
          : `Saved ${savedSlots.length} loadouts (Slots ${savedSlots
              .sort((a, b) => a - b)
              .map((s) => `0${s}`)
              .join(', ')})`;
      showStatus({ kind: 'ok', text: label });
    } catch (err) {
      if (savedSlots.length > 0) {
        clearDirtySlots(savedSlots);
      }
      showStatus(
        {
          kind: 'err',
          text: err instanceof Error ? err.message : 'Save failed',
        },
        5000
      );
    } finally {
      setSaving(false);
    }
  };

  const pickerSquadUnits = pickerTarget ? squadsById[pickerTarget.squadId]?.units || [] : [];
  const replacingUnitClass =
    pickerTarget && pickerTarget.replaceSlotIdx !== null
      ? pickerSquadUnits[pickerTarget.replaceSlotIdx] ?? null
      : null;

  return (
    <div className="relative bg-[#070c18]/94 border border-amber-500/40 rounded-none p-3.5 flex flex-col gap-2.5 shadow-[0_16px_42px_rgba(0,0,0,0.65)] font-mono select-none">
      {/* Compact Header & Inline Battalion Toggle (I / II) */}
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-white/[0.08] pb-2">
        <div className="flex items-center gap-2">
          <div className="size-6 rounded-none bg-amber-500/12 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
            <Anchor className="size-3.5" />
          </div>
          <h2 className="font-display text-sm font-bold text-white uppercase tracking-wider leading-none whitespace-nowrap">
            Fleet Dock
          </h2>

          {/* Compact Inline Battalion Toggle (I / II) — uniform 1px border, ring cue for II */}
          <ToggleGroup
            multiple={false}
            spacing={1}
            value={[String(activeBattalion)]}
            onValueChange={(nextValues) => {
              if (nextValues.length === 0) return;
              const val = nextValues[0];
              if (val === '1' || val === '2') {
                setActiveBattalion(Number(val) as 1 | 2);
              }
            }}
            aria-label="Active Battalion"
            className="gap-1 ml-0.5"
          >
            <Tooltip>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value="1"
                    variant="outline"
                    size="xs"
                    className="h-6 w-7 px-0 text-[10px] font-black uppercase bg-[#040814] border border-white/15 text-slate-400 hover:text-white data-pressed:bg-amber-400/20 data-pressed:border-amber-400 data-pressed:text-amber-200 cursor-pointer"
                  />
                }
              >
                I
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Battalion I · Keys 1–4 ({battalionCounts.b1}/4)
              </TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value="2"
                    variant="outline"
                    size="xs"
                    className="h-6 w-7 px-0 text-[10px] font-black uppercase bg-[#040814] border border-black ring-1 ring-slate-700/70 text-slate-400 hover:text-white data-pressed:bg-slate-200/15 data-pressed:border-black data-pressed:ring-white/50 data-pressed:text-white cursor-pointer"
                  />
                }
              >
                II
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Battalion II · Keys 5–8 ({battalionCounts.b2}/4) · Black-Bordered
              </TooltipContent>
            </Tooltip>
          </ToggleGroup>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Input
            type="text"
            maxLength={60}
            value={name}
            onChange={(e) => {
              const nextName = e.target.value;
              updateActiveDraft((draft) => ({ ...draft, name: nextName }));
            }}
            placeholder={`Arena Loadout ${editSlot}`}
            aria-label="Loadout Name"
            className="h-6 px-2 py-0.5 bg-[#040814] border-white/15 text-[10px] font-bold text-white w-32 sm:w-36"
          />

          <ToggleGroup
            multiple={false}
            spacing={1}
            value={[String(editSlot)]}
            onValueChange={(nextValues) => {
              if (nextValues.length === 0) return;
              const slot = Number(nextValues[0]);
              if (Number.isInteger(slot) && slot >= 1 && slot <= 5 && slot !== editSlot) {
                setPickerTarget(null);
                onSelectSlot(slot);
              }
            }}
            aria-label="Loadout Slot"
            className="gap-1"
          >
            {LOADOUT_SLOTS.map((slot) => {
              const saved = loadouts.find((l) => l.slotIndex === slot);
              const isSlotDirty = dirtySlots.has(slot);
              return (
                <Tooltip key={slot}>
                  <TooltipTrigger
                    render={
                      <ToggleGroupItem
                        value={String(slot)}
                        variant="outline"
                        size="xs"
                        className={`relative h-6 w-8 px-0 text-[9px] font-black uppercase bg-[#040814] border text-slate-400 hover:text-white data-pressed:bg-cyan-500/20 data-pressed:border-cyan-400 data-pressed:text-cyan-200 cursor-pointer ${
                          isSlotDirty ? 'border-amber-400/70 text-amber-200' : 'border-white/12'
                        }`}
                      />
                    }
                  >
                    <span>0{slot}</span>
                    {(isSlotDirty || saved) && (
                      <span
                        className={`absolute top-0.5 right-0.5 size-1 rounded-none ${
                          isSlotDirty ? 'bg-amber-400' : 'bg-cyan-400/75'
                        }`}
                      />
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    {draftsBySlot[slot]?.name || saved?.name || `Slot 0${slot} (Empty)`}
                    {isSlotDirty ? ' · Unsaved' : ''}
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </ToggleGroup>

          {(starterDefault || config.aiPresets.length > 0) && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-xs"
                    aria-label="Load Starter Preset"
                    onClick={handleLoadStarter}
                    className="size-6 bg-white/[0.05] hover:bg-white/[0.12] border-white/15 text-slate-300 hover:text-white cursor-pointer shrink-0"
                  />
                }
              >
                <RotateCcw className="size-3" />
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Populate current slot from Starter Default preset
              </TooltipContent>
            </Tooltip>
          )}

          {/* Fixed-width Save button — saves all dirty loadouts in one batch */}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="xs"
                  disabled={saving}
                  onClick={handleSave}
                  className={`h-6 w-[74px] px-0 justify-center font-black text-[10px] uppercase cursor-pointer shrink-0 ${
                    hasAnyDirty
                      ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                      : 'bg-amber-400/80 hover:bg-amber-300 text-slate-950'
                  }`}
                />
              }
            >
              <Save className="size-3 shrink-0" />
              <span>{saving ? 'Saving' : hasAnyDirty ? 'Save*' : 'Save'}</span>
            </TooltipTrigger>
            <TooltipContent side="top" className="font-mono text-[10px]">
              {hasAnyDirty
                ? `Save all modified loadouts (${dirtySlots.size} slot${dirtySlots.size > 1 ? 's' : ''})`
                : `Save Slot 0${editSlot}`}
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {/* Zero-Shift Status Overlay Toast */}
      {statusMsg && (
        <div
          role="status"
          className={`pointer-events-auto absolute top-11 right-3.5 z-30 max-w-[calc(100%-1.75rem)] px-2.5 py-1 rounded-none text-[10px] font-bold border shadow-[0_8px_24px_rgba(0,0,0,0.85)] backdrop-blur-sm flex items-center gap-2 ${
            statusMsg.kind === 'ok'
              ? 'bg-[#061812]/95 border-emerald-400/50 text-emerald-300'
              : 'bg-[#1d080c]/95 border-rose-400/50 text-rose-300'
          }`}
        >
          <span className="truncate">{statusMsg.text}</span>
          <button
            type="button"
            aria-label="Dismiss status"
            onClick={() => showStatus(null)}
            className="text-current opacity-70 hover:opacity-100 cursor-pointer shrink-0"
          >
            <X className="size-3" />
          </button>
        </div>
      )}

      {/* Squad Docking Bays (Active Battalion: 4 Squads × 5 True-Square Units) */}
      {/* Uniform 1px border across both battalions; Battalion II uses ring so dimensions stay locked */}
      <div
        className={`flex flex-col gap-2 p-2.5 bg-[#040814]/90 rounded-none border shadow-[0_0_15px_rgba(0,0,0,0.5)] transition-colors ${
          activeBattalion === 2
            ? 'border-black ring-2 ring-black/90 outline outline-1 outline-white/20'
            : 'border-white/[0.09]'
        }`}
      >
        <div className="grid grid-cols-1 gap-2">
          {visibleSquadIds.map((sqId) => {
            const sqStyle = SQUAD_COLORS[sqId];
            const sq = squadsById[sqId];
            const squadUnits = sq?.units || [];
            const cost = sq
              ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
              : 0;
            const currentFormation =
              FORMATION_OPTIONS.find((o) => o.value === (sq?.formation ?? 'wedge')) ||
              FORMATION_OPTIONS[0];
            const currentDoctrine =
              DOCTRINE_OPTIONS.find((o) => o.value === (sq?.doctrine ?? 'skirmish_seek')) ||
              DOCTRINE_OPTIONS[0];
            const chipTextClass =
              sqStyle.hex === '#22c55e' ? 'text-slate-950' : 'text-white';

            return (
              <div
                key={sqId}
                className={`group/squad relative bg-[#070c18]/92 pl-3 pr-2.5 py-2 rounded-none border flex items-stretch justify-between gap-3 transition-colors ${
                  sqStyle.hasBlackBorder
                    ? 'border-black ring-1 ring-white/15'
                    : 'border-white/[0.09]'
                }`}
              >
                {/* Left-Edge Squad Accent Bar */}
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                  style={{ backgroundColor: sqStyle.hex }}
                />

                {/* Left Column: Hotkey + Ghost Name over 5 True-Square Sprite Docks */}
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center gap-1.5 h-6">
                    <span
                      className={`size-5 inline-flex items-center justify-center text-[10px] font-black leading-none shrink-0 border ${chipTextClass} ${
                        sqStyle.hasBlackBorder
                          ? 'border-black ring-1 ring-white/35'
                          : 'border-transparent'
                      }`}
                      style={{ backgroundColor: sqStyle.hex }}
                    >
                      {sqId}
                    </span>

                    <Input
                      type="text"
                      maxLength={32}
                      value={sq?.name ?? `Squad ${sqId}`}
                      onChange={(e) => handleUpdateSquadMeta(sqId, { name: e.target.value })}
                      aria-label={`Squad ${sqId} Label`}
                      className="h-6 px-1.5 py-0.5 bg-transparent border-transparent hover:bg-[#040814]/80 hover:border-white/12 focus-visible:bg-[#040814] focus-visible:border-cyan-400/50 text-[11px] font-bold text-white w-36 transition-colors"
                    />
                  </div>

                  {/* 5-Ship True-Square Sprite-Only Docking Strip (52×52px) */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {FORMATION_SLOTS.map((slotIdx) => {
                      const unitClass = squadUnits[slotIdx];
                      const cfg = unitClass ? config.units[unitClass] : null;
                      const isLeader = (sq?.leaderSlot ?? 0) === slotIdx;

                      if (unitClass && cfg) {
                        const spriteUrl = getUnitSpriteUrl(unitClass);
                        return (
                          <Tooltip key={slotIdx}>
                            <TooltipTrigger
                              render={
                                <div
                                  role="button"
                                  tabIndex={0}
                                  aria-label={`Replace ${cfg.displayName} in Squad ${sqId} slot ${slotIdx + 1}`}
                                  onClick={() =>
                                    setPickerTarget({ squadId: sqId, replaceSlotIdx: slotIdx })
                                  }
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault();
                                      setPickerTarget({ squadId: sqId, replaceSlotIdx: slotIdx });
                                    }
                                  }}
                                  className="group/slot relative size-[52px] shrink-0 overflow-hidden bg-[#040814]/95 border rounded-none flex items-center justify-center shadow-sm cursor-pointer transition-colors hover:bg-[#0a1326]"
                                  style={{ borderColor: sqStyle.hex }}
                                />
                              }
                            >
                              {/* Subtle squad-tinted radial floor glow */}
                              <div
                                className="pointer-events-none absolute inset-0 opacity-20 group-hover/slot:opacity-35 transition-opacity"
                                style={{
                                  background: `radial-gradient(circle at center, ${sqStyle.hex} 0%, transparent 72%)`,
                                }}
                              />

                              {spriteUrl ? (
                                <img
                                  src={spriteUrl}
                                  alt={cfg.displayName}
                                  className="relative z-[1] w-[88%] h-[88%] object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] transition-transform duration-150 group-hover/slot:scale-110"
                                  draggable={false}
                                />
                              ) : (
                                <span className="relative z-[1] font-display text-xs font-extrabold uppercase tracking-wider text-slate-300">
                                  {cfg.displayName.slice(0, 3)}
                                </span>
                              )}

                              {/* Top-Left: Squad Leader Toggle */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSetSquadLeader(sqId, slotIdx);
                                }}
                                aria-label={isLeader ? 'Squad Leader' : 'Set as Squad Leader'}
                                className={`absolute top-0.5 left-0.5 z-10 size-3.5 rounded-none flex items-center justify-center transition-all cursor-pointer ${
                                  isLeader
                                    ? 'opacity-100 bg-amber-400 text-slate-950 shadow-sm'
                                    : 'opacity-0 group-hover/slot:opacity-100 focus-visible:opacity-100 bg-slate-900/90 border border-white/10 text-slate-400 hover:text-amber-300'
                                }`}
                              >
                                <Star
                                  className="size-2.5"
                                  fill={isLeader ? 'currentColor' : 'none'}
                                />
                              </button>

                              {/* Top-Right: Hover/Focus Revealed Undock Button */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleUndockSquadUnit(sqId, slotIdx);
                                }}
                                aria-label={`Undock ${cfg.displayName}`}
                                className="absolute top-0.5 right-0.5 z-10 size-3.5 rounded-none flex items-center justify-center bg-slate-900/90 border border-white/10 hover:bg-rose-500/90 hover:border-rose-400 text-slate-400 hover:text-white opacity-0 group-hover/slot:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer"
                              >
                                <X className="size-2.5" />
                              </button>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="w-56 p-2.5">
                              <UnitTelemetryTooltipBody unit={cfg} />
                            </TooltipContent>
                          </Tooltip>
                        );
                      }

                      return (
                        <button
                          key={slotIdx}
                          type="button"
                          aria-label={`Dock unit into Squad ${sqId} slot ${slotIdx + 1}`}
                          onClick={() =>
                            setPickerTarget({ squadId: sqId, replaceSlotIdx: null })
                          }
                          className="relative size-[52px] shrink-0 overflow-hidden bg-[#040814]/55 border border-dashed border-white/12 rounded-none flex items-center justify-center text-slate-600 hover:border-cyan-400/75 hover:text-cyan-300 hover:bg-cyan-500/10 transition-colors cursor-pointer"
                        >
                          <Plus className="size-4" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Column: Fixed-Track Cost + Trash over Formation + Doctrine */}
                <div className="flex flex-col justify-between items-end shrink-0">
                  {/* Top Row: Fixed-Width Cost ($0 muted when empty) + Reserved Trash Slot */}
                  <div className="flex items-center gap-1.5 h-6">
                    <span
                      className={`w-14 text-right text-[11px] font-bold tabular-nums shrink-0 ${
                        cost > 0 ? 'text-amber-300' : 'text-slate-600'
                      }`}
                    >
                      ${cost.toLocaleString()}
                    </span>

                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            variant="destructive"
                            size="icon-xs"
                            disabled={squadUnits.length === 0}
                            tabIndex={squadUnits.length > 0 ? 0 : -1}
                            aria-label={`Clear Squad ${sqId}`}
                            onClick={() => handleClearSquad(sqId)}
                            className={`size-5 shrink-0 border border-rose-500/35 bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 transition-opacity ${
                              squadUnits.length > 0
                                ? 'opacity-0 group-hover/squad:opacity-100 focus-visible:opacity-100 cursor-pointer'
                                : 'invisible pointer-events-none'
                            }`}
                          />
                        }
                      >
                        <Trash2 className="size-2.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Clear Squad [{sqId}]
                      </TooltipContent>
                    </Tooltip>
                  </div>

                  {/* Bottom Row: Formation & Doctrine Fixed-Width Selects */}
                  <div className="flex items-center gap-1.5 h-[52px]">
                    <Select
                      value={currentFormation.value}
                      onValueChange={(val) => {
                        if (val) {
                          handleUpdateSquadMeta(sqId, {
                            formation: val as SPASquadFormation,
                          });
                        }
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label={`Squad ${sqId} Formation`}
                        className="h-7 w-[88px] px-1.5 text-[9px] font-mono font-bold uppercase bg-[#040814]/95 border-amber-400/35 text-amber-200 hover:border-amber-400/70 shrink-0"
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
                          handleUpdateSquadMeta(sqId, {
                            doctrine: val as SPASquadDoctrine,
                          });
                        }
                      }}
                    >
                      <SelectTrigger
                        size="sm"
                        aria-label={`Squad ${sqId} Doctrine`}
                        className="h-7 w-[132px] px-1.5 text-[9px] font-mono font-bold uppercase bg-[#040814]/95 border-cyan-400/35 text-cyan-200 hover:border-cyan-400/70 shrink-0"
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
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rapid Dock / Replace Unit Picker (<Dialog>) — Inline Telemetry Cards (No Tooltips) */}
      <Dialog
        open={pickerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPickerTarget(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-2xl border-cyan-400/60 bg-[#070c18] p-0 gap-0 overflow-hidden"
        >
          <DialogHeader className="px-4 py-3 bg-[#040814]/95 border-b border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <DialogDescription className="text-[9px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                  {pickerTarget?.replaceSlotIdx !== null && pickerTarget?.replaceSlotIdx !== undefined
                    ? `Replace Slot #${pickerTarget.replaceSlotIdx + 1} · Click a ship to swap`
                    : 'Rapid Dock · Click ships to fill squad'}
                </DialogDescription>
                <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-white">
                  Squad [{pickerTarget?.squadId ?? 1}] ({pickerSquadUnits.length}/5)
                </DialogTitle>
              </div>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setPickerTarget(null)}
                className="bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
              >
                Done
              </Button>
            </div>
          </DialogHeader>

          <ScrollArea className="max-h-[62vh]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3">
              {deployableUnits.map((unit) => {
                const spriteUrl = getUnitSpriteUrl(unit.unitClass);
                const dps = computeUnitDps(unit);
                const isCurrentReplacement = replacingUnitClass === unit.unitClass;

                return (
                  <button
                    key={unit.unitClass}
                    type="button"
                    onClick={() => handleDockUnit(unit.unitClass)}
                    className={`w-full bg-[#040814]/92 border rounded-none p-2.5 flex flex-col gap-2 text-left font-mono transition cursor-pointer ${
                      isCurrentReplacement
                        ? 'border-amber-400/75 bg-amber-500/[0.07] hover:border-amber-300'
                        : 'border-white/[0.1] hover:border-cyan-400 hover:bg-[#0a1326]'
                    }`}
                  >
                    {/* Top Row: Sprite, Name, Role/Weight, Cost */}
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="size-9 rounded-none bg-[#070c18] border border-white/[0.08] flex items-center justify-center shrink-0">
                          {spriteUrl ? (
                            <img
                              src={spriteUrl}
                              alt={unit.displayName}
                              className="size-7 object-contain"
                              draggable={false}
                            />
                          ) : (
                            <span className="text-[9px] font-bold text-slate-500 uppercase">
                              {unit.displayName.slice(0, 2)}
                            </span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-display text-xs font-bold uppercase text-white truncate leading-tight">
                              {unit.displayName}
                            </span>
                            {isCurrentReplacement && (
                              <Badge
                                variant="outline"
                                className="h-3.5 px-1 py-0 bg-amber-500/15 border-amber-400/45 text-amber-300 text-[7px] shrink-0"
                              >
                                CURRENT
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5 text-[9px] uppercase text-slate-400 truncate">
                            <span className="truncate">
                              {unit.roleTag || 'Combat Craft'} · {unit.weightClass}W
                            </span>
                            {unit.isHarvester && (
                              <Badge
                                variant="outline"
                                className="h-3.5 px-1 py-0 bg-emerald-500/15 border-emerald-400/40 text-emerald-300 text-[8px] shrink-0"
                              >
                                HARV
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-bold text-amber-300 tabular-nums shrink-0">
                        ${unit.resourceCost}
                      </span>
                    </div>

                    {/* Middle Row: Shield / Hull / DPS */}
                    <div className="grid grid-cols-3 gap-1.5 border-t border-white/[0.07] pt-1.5 text-[10px] tabular-nums">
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
                        <div className="text-orange-300 font-bold">
                          {dps > 0 ? `${dps}/s` : '—'}
                        </div>
                      </div>
                    </div>

                    {/* Bottom Row: Speed & Cargo/Range */}
                    <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] pt-1 text-[9px] text-slate-400 tabular-nums">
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
                          Rng:{' '}
                          <strong className="text-cyan-300">
                            {Math.round(unit.projectileRange)}px
                          </strong>
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
};
