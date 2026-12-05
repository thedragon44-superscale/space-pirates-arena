// src/components/spacePiratesArena/ArenaDockingCard.tsx
import React, { useEffect, useMemo, useState } from 'react';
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

const FORMATION_SLOTS = [0, 1, 2, 3, 4] as const;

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

function computeUnitDps(unit: SPAUnitConfig): number {
  if (!unit.canFire || unit.maxCooldown <= 0 || unit.damagePerShot <= 0) return 0;
  return Math.round((unit.damagePerShot * 60) / unit.maxCooldown);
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
  const [pickerTarget, setPickerTarget] = useState<{ squadId: number; slotIdx: number } | null>(
    null
  );
  const [name, setName] = useState<string>(`Arena Loadout ${editSlot}`);
  const [squadsById, setSquadsById] = useState<Record<number, SPASquadComp>>({});
  const [dirty, setDirty] = useState<boolean>(false);
  const [pendingSlotSwitch, setPendingSlotSwitch] = useState<number | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useNavigationGuard('arena-docking', () =>
    dirty ? `You have unsaved changes in Fleet Docking Slot 0${editSlot}.` : null
  );

  const deployableUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(config.units)
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [config.units]);

  const defaultHarvester = useMemo(() => {
    const harv = deployableUnits.find((u) => u.isHarvester);
    return harv?.unitClass || 'mining_barge';
  }, [deployableUnits]);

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

  // Hydrate all 8 squad docking bays (Battalion I: 1–4, Battalion II: 5–8) when selected slot changes
  useEffect(() => {
    const existing = loadouts.find((l) => l.slotIndex === editSlot);

    setName(existing ? existing.name : `Arena Loadout ${editSlot}`);

    const nextSquads: Record<number, SPASquadComp> = {};
    for (const sqId of ALL_SQUAD_IDS) {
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
    for (const sqId of ALL_SQUAD_IDS) {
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
    setStatusMsg({ kind: 'ok', text: 'Loaded starter battalions — click Save to persist.' });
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

    // Persist squads with 1..5 ships, preserving exact slot IDs (1..4 = Battalion I, 5..8 = Battalion II)
    const validSquads = ALL_SQUAD_IDS.map((id) => squadsById[id])
      .filter((sq): sq is SPASquadComp => !!sq && sq.units.length >= 1)
      .map((sq) => ({
        ...sq,
        name: sq.name.trim() || `Squad ${sq.id}`,
      }));

    if (validSquads.length === 0) {
      setStatusMsg({ kind: 'err', text: 'Dock at least 1 squad (1–5 ships) before saving.' });
      return;
    }

    const hasHarvester = validSquads.some((sq) =>
      sq.units.some((cls) => Boolean(config.units[cls]?.isHarvester))
    );
    if (!hasHarvester) {
      setStatusMsg({
        kind: 'err',
        text: 'Include at least 1 harvester ship in any squad (Battalion I or II) so you can mine.',
      });
      return;
    }

    // Derive legacy individualUnits metadata for DB compatibility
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
      setStatusMsg({
        kind: 'ok',
        text: `Slot 0${editSlot} saved (${validSquads.length}/8 squads across 2 battalions)`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Save failed',
      });
    } finally {
      setSaving(false);
    }
  };

  const pickerSquadUnits = pickerTarget ? squadsById[pickerTarget.squadId]?.units || [] : [];

  return (
    <div className="bg-[#070c18]/94 border border-amber-500/40 rounded-none p-3.5 flex flex-col gap-2.5 shadow-[0_16px_42px_rgba(0,0,0,0.65)] font-mono select-none">
      {/* Compact Header & Inline Battalion Toggle (I / II) */}
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-white/[0.08] pb-2">
        <div className="flex items-center gap-2">
          <div className="size-6 rounded-none bg-amber-500/12 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
            <Anchor className="size-3.5" />
          </div>
          <h2 className="font-display text-sm font-bold text-white uppercase tracking-wider leading-none whitespace-nowrap">
            Fleet Dock
          </h2>

          {/* Compact Inline Battalion Toggle (I / II) */}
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
                    className="h-6 min-w-6 px-2 text-[10px] font-black uppercase bg-[#040814] border-white/15 text-slate-400 hover:text-white data-pressed:bg-amber-400/20 data-pressed:border-amber-400 data-pressed:text-amber-200 cursor-pointer"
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
                    className="h-6 min-w-6 px-2 text-[10px] font-black uppercase bg-[#040814] border-2 border-black ring-1 ring-slate-700/70 text-slate-400 hover:text-white data-pressed:bg-slate-200/15 data-pressed:border-black data-pressed:ring-white/50 data-pressed:text-white cursor-pointer"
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
              setName(e.target.value);
              setDirty(true);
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
              if (Number.isInteger(slot) && slot >= 1 && slot <= 5) {
                requestSlotSwitch(slot);
              }
            }}
            aria-label="Loadout Slot"
            className="gap-1"
          >
            {[1, 2, 3, 4, 5].map((slot) => {
              const saved = loadouts.find((l) => l.slotIndex === slot);
              return (
                <Tooltip key={slot}>
                  <TooltipTrigger
                    render={
                      <ToggleGroupItem
                        value={String(slot)}
                        variant="outline"
                        size="xs"
                        className="h-6 px-1.5 text-[9px] font-black uppercase bg-[#040814] border-white/12 text-slate-400 hover:text-white data-pressed:bg-cyan-500/20 data-pressed:border-cyan-400 data-pressed:text-cyan-200 cursor-pointer"
                      />
                    }
                  >
                    0{slot}
                    {saved ? '●' : ''}
                  </TooltipTrigger>
                  <TooltipContent side="top" className="font-mono text-[10px]">
                    {saved ? saved.name : `Slot 0${slot} (Empty)`}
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
                    className="size-6 bg-white/[0.05] hover:bg-white/[0.12] border-white/15 text-slate-300 hover:text-white cursor-pointer"
                  />
                }
              >
                <RotateCcw className="size-3" />
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Populate squads from Starter Default preset
              </TooltipContent>
            </Tooltip>
          )}

          <Button
            type="button"
            size="xs"
            disabled={saving}
            onClick={handleSave}
            className={`h-6 px-2.5 font-black text-[10px] uppercase cursor-pointer ${
              dirty
                ? 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-[0_0_14px_rgba(251,191,36,0.35)]'
                : 'bg-amber-400/80 hover:bg-amber-300 text-slate-950'
            }`}
          >
            <Save className="size-3" />
            <span>{saving ? 'Saving...' : dirty ? 'Save*' : 'Save'}</span>
          </Button>
        </div>
      </div>

      {pendingSlotSwitch !== null && (
        <div className="px-3 py-2 rounded-none bg-amber-500/15 border border-amber-400/50 flex flex-wrap items-center justify-between gap-2 text-[10px]">
          <span className="text-amber-200 font-bold">
            Unsaved changes in Slot 0{editSlot}. Discard and switch to Slot 0{pendingSlotSwitch}?
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => setPendingSlotSwitch(null)}
              className="h-5 px-2 bg-white/10 border-white/15 text-[10px] text-slate-200 cursor-pointer"
            >
              Stay
            </Button>
            <Button
              type="button"
              size="xs"
              onClick={() => {
                const target = pendingSlotSwitch;
                setPendingSlotSwitch(null);
                setDirty(false);
                onSelectSlot(target);
              }}
              className="h-5 px-2.5 bg-rose-500 hover:bg-rose-400 text-white text-[10px] font-bold uppercase cursor-pointer"
            >
              Discard &amp; Switch
            </Button>
          </div>
        </div>
      )}

      {statusMsg && (
        <div
          className={`px-2.5 py-1 rounded-none text-[10px] font-bold border ${
            statusMsg.kind === 'ok'
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
          }`}
        >
          {statusMsg.text}
        </div>
      )}

      {/* Squad Docking Bays (Active Battalion: 4 Squads × 5 Units) */}
      <div
        className={`flex flex-col gap-2 p-2.5 bg-[#040814]/90 rounded-none border-2 shadow-[0_0_15px_rgba(0,0,0,0.5)] transition-colors ${
          activeBattalion === 2 ? 'border-black ring-1 ring-white/20' : 'border-white/[0.09]'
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
                className={`group/squad relative bg-[#070c18]/92 pl-3 pr-2 py-2 rounded-none flex flex-col gap-1.5 transition-all ${
                  sqStyle.hasBlackBorder
                    ? 'border-2 border-black ring-1 ring-white/15'
                    : 'border border-white/[0.09]'
                }`}
              >
                {/* Left-Edge Squad Accent Bar */}
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                  style={{ backgroundColor: sqStyle.hex }}
                />

                <div className="flex flex-wrap justify-between items-center gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {/* Merged Solid Hotkey Chip */}
                    <span
                      className={`h-5 min-w-5 px-1 inline-flex items-center justify-center text-[10px] font-black leading-none shrink-0 ${chipTextClass} ${
                        sqStyle.hasBlackBorder ? 'border-2 border-black ring-1 ring-white/35' : ''
                      }`}
                      style={{ backgroundColor: sqStyle.hex }}
                    >
                      {sqId}
                    </span>

                    {/* Ghost Squad Name Input */}
                    <Input
                      type="text"
                      maxLength={32}
                      value={sq?.name ?? `Squad ${sqId}`}
                      onChange={(e) => handleUpdateSquadMeta(sqId, { name: e.target.value })}
                      aria-label={`Squad ${sqId} Label`}
                      className="h-6 px-1.5 py-0.5 bg-transparent border-transparent hover:bg-[#040814]/80 hover:border-white/12 focus-visible:bg-[#040814] focus-visible:border-cyan-400/50 text-[11px] font-bold text-white w-28 sm:w-32 transition-colors"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-bold uppercase">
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
                        className="h-6 w-[88px] px-1.5 text-[9px] font-mono font-bold uppercase bg-[#040814]/95 border-amber-400/35 text-amber-200 hover:border-amber-400/70"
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
                        className="h-6 w-[132px] px-1.5 text-[9px] font-mono font-bold uppercase bg-[#040814]/95 border-cyan-400/35 text-cyan-200 hover:border-cyan-400/70"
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

                    {cost > 0 && (
                      <span className="text-[10px] text-amber-300 tabular-nums px-0.5">
                        ${cost}
                      </span>
                    )}

                    {squadUnits.length > 0 && (
                      <Tooltip>
                        <TooltipTrigger
                          render={
                            <Button
                              type="button"
                              variant="destructive"
                              size="icon-xs"
                              aria-label={`Clear Squad ${sqId}`}
                              onClick={() => handleClearSquad(sqId)}
                              className="size-5 border border-rose-500/35 bg-rose-500/15 hover:bg-rose-500/30 text-rose-300 opacity-0 group-hover/squad:opacity-100 focus-visible:opacity-100 transition-opacity cursor-pointer"
                            />
                          }
                        >
                          <Trash2 className="size-2.5" />
                        </TooltipTrigger>
                        <TooltipContent side="top" className="font-mono text-[10px]">
                          Clear Squad [{sqId}]
                        </TooltipContent>
                      </Tooltip>
                    )}
                  </div>
                </div>

                {/* 5-Ship Locked-Geometry Sprite-Only Docking Strip */}
                <div className="grid grid-cols-5 gap-1.5">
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
                                className="group/slot relative h-14 w-full overflow-hidden bg-[#040814]/95 border rounded-none flex items-center justify-center shadow-sm"
                                style={{ borderColor: sqStyle.hex }}
                              />
                            }
                          >
                            {spriteUrl ? (
                              <img
                                src={spriteUrl}
                                alt={cfg.displayName}
                                className="size-10 object-contain transition-transform duration-150 group-hover/slot:scale-110"
                                draggable={false}
                              />
                            ) : (
                              <span className="font-display text-xs font-extrabold uppercase tracking-wider text-slate-300">
                                {cfg.displayName.slice(0, 3)}
                              </span>
                            )}

                            {/* Top-Left: Squad Leader Toggle (Always visible when leader, hover/focus revealed otherwise) */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSetSquadLeader(sqId, slotIdx);
                              }}
                              aria-label={isLeader ? 'Squad Leader' : 'Set as Squad Leader'}
                              className={`absolute top-0.5 left-0.5 z-10 size-4 rounded-none flex items-center justify-center transition-all cursor-pointer ${
                                isLeader
                                  ? 'opacity-100 bg-amber-400 text-slate-950 shadow-sm'
                                  : 'opacity-0 group-hover/slot:opacity-100 focus-visible:opacity-100 bg-slate-900/90 border border-white/10 text-slate-400 hover:text-amber-300'
                              }`}
                            >
                              <Star className="size-2.5" fill={isLeader ? 'currentColor' : 'none'} />
                            </button>

                            {/* Top-Right: Hover/Focus Revealed Undock Button */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleUndockSquadUnit(sqId, slotIdx);
                              }}
                              aria-label={`Undock ${cfg.displayName}`}
                              className="absolute top-0.5 right-0.5 z-10 size-4 rounded-none flex items-center justify-center bg-slate-900/90 border border-white/10 hover:bg-rose-500/90 hover:border-rose-400 text-slate-400 hover:text-white opacity-0 group-hover/slot:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer"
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
                        onClick={() => setPickerTarget({ squadId: sqId, slotIdx })}
                        className="relative h-14 w-full overflow-hidden bg-[#040814]/55 border border-dashed border-white/12 rounded-none flex items-center justify-center text-slate-600 hover:border-cyan-400/75 hover:text-cyan-300 hover:bg-cyan-500/10 transition-colors cursor-pointer"
                      >
                        <Plus className="size-4" />
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Rapid Dock 2-Column Unit Picker (<Dialog>) */}
      <Dialog
        open={pickerTarget !== null}
        onOpenChange={(open) => {
          if (!open) setPickerTarget(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-lg border-cyan-400/60 bg-[#070c18] p-0 gap-0 overflow-hidden"
        >
          <DialogHeader className="px-4 py-3 bg-[#040814]/95 border-b border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <DialogDescription className="text-[9px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                  Rapid Dock · Click ships to fill squad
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

          <ScrollArea className="max-h-[58vh]">
            <div className="grid grid-cols-2 gap-1.5 p-3">
              {deployableUnits.map((unit) => {
                const spriteUrl = getUnitSpriteUrl(unit.unitClass);
                return (
                  <Tooltip key={unit.unitClass}>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          onClick={() => handleDockUnit(unit.unitClass)}
                          className="w-full bg-[#040814]/90 border border-white/[0.1] hover:border-cyan-400 hover:bg-[#0a1326] rounded-none p-2 flex items-center gap-2.5 text-left transition cursor-pointer"
                        />
                      }
                    >
                      <div className="size-9 rounded-none bg-[#070c18] border border-white/[0.08] flex items-center justify-center shrink-0">
                        {spriteUrl ? (
                          <img
                            src={spriteUrl}
                            alt={unit.displayName}
                            className="size-7 object-contain"
                            draggable={false}
                          />
                        ) : (
                          <span className="text-[9px] font-mono font-bold text-slate-500 uppercase">
                            {unit.displayName.slice(0, 2)}
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="font-display text-xs font-bold uppercase text-white truncate leading-tight">
                          {unit.displayName}
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-1 font-mono text-[9px] tabular-nums">
                          <div className="flex items-center gap-1">
                            <Badge
                              variant="outline"
                              className="h-3.5 px-1 py-0 bg-white/[0.04] border-white/12 text-slate-300 text-[8px]"
                            >
                              {unit.weightClass}W
                            </Badge>
                            {unit.isHarvester && (
                              <Badge
                                variant="outline"
                                className="h-3.5 px-1 py-0 bg-emerald-500/15 border-emerald-400/40 text-emerald-300 text-[8px]"
                              >
                                HARV
                              </Badge>
                            )}
                          </div>
                          <span className="font-bold text-amber-300">${unit.resourceCost}</span>
                        </div>
                      </div>
                    </TooltipTrigger>

                    <TooltipContent side="top" className="w-56 p-2.5">
                      <UnitTelemetryTooltipBody unit={unit} />
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          </ScrollArea>
        </DialogContent>
      </Dialog>
    </div>
  );
};
