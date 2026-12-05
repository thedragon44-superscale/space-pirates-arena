// src/components/admin/SpacePiratesArenaLoreAIEditor.tsx
// Sharp AI Naval Commander Studio & Canon Lore Hierarchy orchestrator.
// Powered by Base UI primitives + lucide-react + universal `?` Config Help & Search Highlights.
import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Crown, Plus, Save, Trash2, X } from 'lucide-react';
import {
  AI_FLAGSHIP_NAV_ARCHETYPES,
  AIDeployProfile,
  AIDeployTempo,
  AIFlagshipNavConfig,
  AIFlagshipNavStance,
  AIOpeningDoctrine,
  AISquadRotation,
  LoreAISnapshot,
  SPAAICommander,
  SPASquadComp,
  SPASquadDoctrine,
  SPASquadFormation,
  SPAUnitConfig,
  adminDeleteSPAAICommander,
  adminSaveSPAAICommander,
  computeSPASquadCost,
  defaultAIDeployProfile,
  defaultAIFlagshipNavConfig,
  fetchSPALoreAI,
  normalizeAIDeployProfile,
  normalizeAIFlagshipNavConfig,
} from '../../services/spaService';
import {
  ALL_SQUAD_IDS,
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import { getUnitSpriteUrl } from '../../utils/unitFormatting';
import { cn } from '@/lib/utils';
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
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../common/VariableInfoModal';
import {
  LoreSelectOpt,
  SharpLoreSelect,
  SpacePiratesArenaLoreHierarchyPanel,
} from './SpacePiratesArenaLoreHierarchyPanel';

export interface SpacePiratesArenaLoreAIEditorProps {
  units: Record<string, SPAUnitConfig>;
  squadCostMultiplier: number;
  onChanged?: () => void;
}

type EditorTab = 'commanders' | 'lore';

const FORMATION_SLOTS = [0, 1, 2, 3, 4] as const;

const LORE_HIERARCHY_FIELDS = new Set([
  'lore.planets',
  'lore.nations',
  'lore.navies',
  'lore.ranks',
]);

const FORMATION_OPTIONS: readonly LoreSelectOpt[] = [
  { value: 'wedge', label: 'Wedge', dotColor: '#fbbf24' },
  { value: 'line', label: 'Line', dotColor: '#38bdf8' },
  { value: 'flank', label: 'Flank', dotColor: '#a855f7' },
  { value: 'guard', label: 'Guard', dotColor: '#34d399' },
];

const DOCTRINE_OPTIONS: readonly LoreSelectOpt[] = [
  { value: 'skirmish_seek', label: 'Skirmish Seek', dotColor: '#22d3ee' },
  { value: 'raid_harvesters', label: 'Raid Harvesters', dotColor: '#fb7185' },
  { value: 'escort_harvesters', label: 'Escort Harvesters', dotColor: '#34d399' },
  { value: 'assault_base', label: 'Assault Base', dotColor: '#f97316' },
];

const TEMPO_OPTIONS: readonly LoreSelectOpt[] = [
  { value: 'adaptive', label: 'Adaptive', dotColor: '#38bdf8' },
  { value: 'swarm_stream', label: 'Swarm Stream', dotColor: '#34d399' },
  { value: 'wave_hoarder', label: 'Wave Hoarder', dotColor: '#fbbf24' },
];

const OPENING_OPTIONS: readonly LoreSelectOpt[] = [
  { value: 'balanced', label: 'Balanced', dotColor: '#38bdf8' },
  { value: 'eco_boom', label: 'Eco Boom', dotColor: '#34d399' },
  { value: 'early_raider', label: 'Early Raider', dotColor: '#fb7185' },
];

const ROTATION_OPTIONS: readonly LoreSelectOpt[] = [
  { value: 'situational', label: 'Situational', dotColor: '#38bdf8' },
  { value: 'sequential', label: 'Sequential', dotColor: '#fbbf24' },
  { value: 'weighted_random', label: 'Weighted Random', dotColor: '#a855f7' },
];

const NAV_STANCE_OPTIONS: readonly LoreSelectOpt[] = [
  { value: 'hold', label: 'HOLD', dotColor: '#38bdf8' },
  { value: 'advance', label: 'ADVANCE', dotColor: '#f97316' },
  { value: 'support', label: 'SUPPORT', dotColor: '#34d399' },
  { value: 'evade', label: 'EVADE', dotColor: '#c084fc' },
];

function makeBlankSquads(): Record<number, SPASquadComp> {
  const out: Record<number, SPASquadComp> = {};
  for (const id of ALL_SQUAD_IDS) {
    out[id] = {
      id,
      name: `Squad ${id}`,
      formation: 'wedge',
      doctrine: 'skirmish_seek',
      leaderSlot: 0,
      units: [],
    };
  }
  return out;
}

function computeUnitDps(unit: SPAUnitConfig): number {
  if (!unit.canFire || unit.maxCooldown <= 0 || unit.damagePerShot <= 0) return 0;
  return Math.round((unit.damagePerShot * 60) / unit.maxCooldown);
}

interface LoreFieldBoxProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  className?: string;
  title?: string;
  children: React.ReactNode;
}

const LoreFieldBox: React.FC<LoreFieldBoxProps> = ({
  fieldId,
  label,
  labelClassName = 'text-slate-400',
  className,
  title,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      title={title}
      className={cn('flex flex-col gap-1 p-1 -m-1 transition-all', highlightClass, className)}
    >
      <div className="flex items-center justify-between gap-1">
        <Label className={cn('font-mono text-[9px] uppercase tracking-wide', labelClassName)}>
          {label}
        </Label>
        <ConfigHelpTrigger fieldKey={fieldId} />
      </div>
      {children}
    </div>
  );
};

interface LoreSwitchBoxProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  className?: string;
}

const LoreSwitchBox: React.FC<LoreSwitchBoxProps> = ({
  fieldId,
  label,
  labelClassName = 'text-slate-200',
  checked,
  onCheckedChange,
  className,
}) => {
  const id = useId();
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'inline-flex items-center gap-2 h-7 px-2.5 bg-[#040814]/95 border border-white/12 transition-all',
        highlightClass,
        className
      )}
    >
      <Switch id={id} size="sm" checked={checked} onCheckedChange={onCheckedChange} />
      <Label
        htmlFor={id}
        className={cn('font-mono text-[10px] uppercase tracking-wide cursor-pointer', labelClassName)}
      >
        {label}
      </Label>
      <ConfigHelpTrigger fieldKey={fieldId} />
    </div>
  );
};

const UnitTelemetryTooltipBody: React.FC<{ unit: SPAUnitConfig }> = ({ unit }) => {
  const dps = computeUnitDps(unit);
  return (
    <div className="w-52 p-2 font-mono text-[10px] flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
        <span className="font-display text-xs font-bold uppercase text-white truncate">
          {unit.displayName}
        </span>
        <span className="text-amber-300 font-bold shrink-0">${unit.resourceCost}</span>
      </div>
      <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9px]">
        <span className="text-slate-400">Weight:</span>
        <span className="text-right text-slate-200">{unit.weightClass}W</span>
        <span className="text-slate-400">Shield / Hull:</span>
        <span className="text-right text-cyan-300">
          {unit.shieldBase} / {unit.hullBase}
        </span>
        <span className="text-slate-400">DPS:</span>
        <span className="text-right text-rose-300">{dps > 0 ? dps : '—'}</span>
        <span className="text-slate-400">Speed:</span>
        <span className="text-right text-slate-200">{unit.speed}</span>
        {unit.isHarvester ? (
          <>
            <span className="text-slate-400">Cargo / Rate:</span>
            <span className="text-right text-emerald-300">
              {unit.cargoCapacity} · {unit.harvestRatePerSec}/s
            </span>
          </>
        ) : (
          <>
            <span className="text-slate-400">Range:</span>
            <span className="text-right text-sky-300">{unit.projectileRange}px</span>
          </>
        )}
      </div>
    </div>
  );
};

export const SpacePiratesArenaLoreAIEditor: React.FC<SpacePiratesArenaLoreAIEditorProps> = ({
  units,
  squadCostMultiplier,
  onChanged,
}) => {
  const [tab, setTab] = useState<EditorTab>('commanders');
  const [snapshot, setSnapshot] = useState<LoreAISnapshot>({
    planets: [],
    nations: [],
    navies: [],
    ranks: [],
    commanders: [],
  });
  const [loading, setLoading] = useState<boolean>(true);
  const [busy, setBusy] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Selected Commander Draft State
  const [selectedCmdId, setSelectedCmdId] = useState<number>(0); // 0 = new commander
  const [cmdName, setCmdName] = useState<string>('');
  const [cmdCallsign, setCmdCallsign] = useState<string>('');
  const [cmdBio, setCmdBio] = useState<string>('');
  const [cmdNavyId, setCmdNavyId] = useState<number>(0);
  const [cmdRankId, setCmdRankId] = useState<number>(0);
  const [cmdEnabled, setCmdEnabled] = useState<boolean>(true);
  const [cmdProfile, setCmdProfile] = useState<AIDeployProfile>(defaultAIDeployProfile());
  const [cmdFlagshipNav, setCmdFlagshipNav] = useState<AIFlagshipNavConfig>(
    defaultAIFlagshipNavConfig()
  );
  const [squadsById, setSquadsById] = useState<Record<number, SPASquadComp>>(makeBlankSquads());
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [pickerTarget, setPickerTarget] = useState<{ squadId: number; slotIdx: number } | null>(
    null
  );

  // Search Engine Highlight subscriptions for container & first-squad fields
  const highlightedFieldId = useVariableInfoStore((s) => s.highlightedFieldId);
  const infoModalOpen = useVariableInfoStore((s) => s.open);
  const { highlightClass: openingSeqHighlight } = useConfigFieldHighlight('lore.openingSequence');
  const { highlightClass: sqNameHighlight } = useConfigFieldHighlight('lore.squads.name');
  const { highlightClass: sqFormHighlight } = useConfigFieldHighlight('lore.squads.formation');
  const { highlightClass: sqDocHighlight } = useConfigFieldHighlight('lore.squads.doctrine');
  const { highlightClass: sqWeightHighlight } = useConfigFieldHighlight('lore.squadWeights');
  const { highlightClass: sqCdHighlight } = useConfigFieldHighlight('lore.squadCooldownsSec');
  const { highlightClass: sqUnitsHighlight } = useConfigFieldHighlight('lore.squads.units');
  const { highlightClass: sqLeaderHighlight } = useConfigFieldHighlight('lore.squads.leaderSlot');

  // Auto-switch sub-tabs ('commanders' <-> 'lore') & scroll on Ctrl+K Search Jump
  useEffect(() => {
    if (!highlightedFieldId || infoModalOpen) return;
    if (LORE_HIERARCHY_FIELDS.has(highlightedFieldId)) {
      if (tab !== 'lore') setTab('lore');
    } else if (highlightedFieldId.startsWith('lore.') || highlightedFieldId.startsWith('nav.')) {
      if (tab !== 'commanders') setTab('commanders');
    } else {
      return;
    }

    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-config-field="${CSS.escape(highlightedFieldId)}"]`
        );
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [highlightedFieldId, infoModalOpen, tab]);

  const deployableUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(units)
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [units]);

  const defaultHarvester = useMemo(() => {
    return deployableUnits.find((u) => u.isHarvester)?.unitClass || 'mining_barge';
  }, [deployableUnits]);

  const hydrateCommanderDraft = useCallback(
    (cmd: SPAAICommander | null, snap: LoreAISnapshot) => {
      if (!cmd) {
        setSelectedCmdId(0);
        setCmdName('');
        setCmdCallsign('');
        setCmdBio('');
        setCmdNavyId(snap.navies[0]?.navyId || 0);
        setCmdRankId(snap.ranks[0]?.rankId || 0);
        setCmdEnabled(true);
        setCmdProfile(defaultAIDeployProfile());
        setCmdFlagshipNav(defaultAIFlagshipNavConfig());
        setSquadsById(makeBlankSquads());
        return;
      }

      setSelectedCmdId(cmd.commanderId);
      setCmdName(cmd.name);
      setCmdCallsign(cmd.callsign || '');
      setCmdBio(cmd.bio || '');
      setCmdNavyId(cmd.navyId);
      setCmdRankId(cmd.rankId);
      setCmdEnabled(cmd.isEnabled);
      setCmdProfile(normalizeAIDeployProfile(cmd.deployProfile));
      setCmdFlagshipNav(normalizeAIFlagshipNavConfig(cmd.flagshipNavConfig));

      const nextSquads = makeBlankSquads();
      for (const sqId of ALL_SQUAD_IDS) {
        const found = (cmd.squads || []).find((s) => s.id === sqId);
        if (found) {
          nextSquads[sqId] = { ...found, units: [...found.units] };
        }
      }
      setSquadsById(nextSquads);
    },
    []
  );

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await fetchSPALoreAI(true);
      setSnapshot(data);
      if (data.commanders.length > 0) {
        hydrateCommanderDraft(data.commanders[0], data);
      } else {
        hydrateCommanderDraft(null, data);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Lore & AI Commanders');
    } finally {
      setLoading(false);
    }
  }, [hydrateCommanderDraft]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const commanderOptions = useMemo<LoreSelectOpt[]>(() => {
    const opts: LoreSelectOpt[] = [
      { value: '0', label: '+ New AI Naval Commander', dotColor: '#34d399' },
    ];
    for (const c of snapshot.commanders) {
      const prefix = c.rankAbbr ? `${c.rankAbbr} ` : '';
      opts.push({
        value: String(c.commanderId),
        label: `${prefix}${c.name}${c.isEnabled ? '' : ' (Disabled)'}`,
        badge: c.navyName || undefined,
        dotColor: c.navyAccentColor || '#38bdf8',
      });
    }
    return opts;
  }, [snapshot.commanders]);

  const navyOptions = useMemo<LoreSelectOpt[]>(
    () =>
      snapshot.navies.map((n) => ({
        value: String(n.navyId),
        label: n.name,
        dotColor: n.accentColor || '#fbbf24',
      })),
    [snapshot.navies]
  );

  const rankOptions = useMemo<LoreSelectOpt[]>(
    () =>
      snapshot.ranks.map((r) => ({
        value: String(r.rankId),
        label: `${r.title} (${r.abbreviation})`,
      })),
    [snapshot.ranks]
  );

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

  const roleSquadOptions = useMemo<LoreSelectOpt[]>(() => {
    const opts: LoreSelectOpt[] = [{ value: '0', label: 'Auto (By Role)', dotColor: '#94a3b8' }];
    for (const id of ALL_SQUAD_IDS) {
      const sq = squadsById[id];
      const count = sq?.units.length ?? 0;
      const col = SQUAD_COLORS[id] || SQUAD_COLORS[0];
      opts.push({
        value: String(id),
        label: `[${id}] ${sq?.name || `Squad ${id}`}${count > 0 ? ` (${count})` : ' · Empty'}`,
        dotColor: col.hex,
      });
    }
    return opts;
  }, [squadsById]);

  const handleSetSquadWeight = (sqId: number, weight: number) => {
    const clamped = Math.max(0, Math.min(100, Math.floor(weight)));
    setCmdProfile((p) => {
      const next = [...p.squadWeights];
      next[sqId - 1] = clamped;
      return { ...p, squadWeights: next };
    });
  };

  const handleSetSquadCooldown = (sqId: number, cdSec: number) => {
    const clamped = Math.max(0, Math.min(60, cdSec));
    setCmdProfile((p) => {
      const next = [...p.squadCooldownsSec];
      next[sqId - 1] = clamped;
      return { ...p, squadCooldownsSec: next };
    });
  };

  const handleAppendOpeningSquad = (sqId: number) => {
    setCmdProfile((p) => {
      if (p.openingSequence.length >= 6) return p;
      return { ...p, openingSequence: [...p.openingSequence, sqId] };
    });
  };

  const handleRemoveOpeningStep = (idx: number) => {
    setCmdProfile((p) => ({
      ...p,
      openingSequence: p.openingSequence.filter((_, i) => i !== idx),
    }));
  };

  const handleUpdateSquadMeta = (
    squadId: number,
    patch: Partial<Pick<SPASquadComp, 'name' | 'formation' | 'doctrine'>>
  ) => {
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      return { ...prev, [squadId]: { ...sq, ...patch } };
    });
  };

  const handleDockUnit = (unitClass: string) => {
    if (!pickerTarget) return;
    const { squadId } = pickerTarget;
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq || sq.units.length >= 5) return prev;
      return { ...prev, [squadId]: { ...sq, units: [...sq.units, unitClass] } };
    });
    setPickerTarget(null);
  };

  const handleUndockSquadUnit = (squadId: number, slotIdx: number) => {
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
    setSquadsById((prev) => {
      const sq = prev[squadId];
      if (!sq) return prev;
      return { ...prev, [squadId]: { ...sq, leaderSlot: slotIdx } };
    });
  };

  const handleSaveCommander = async () => {
    if (!cmdName.trim()) {
      setErrorMsg('Commander name is required.');
      return;
    }
    if (cmdNavyId <= 0 || cmdRankId <= 0) {
      setErrorMsg(
        'Select both a Navy and a Naval Rank (create them in the Canon Lore Hierarchy tab first if empty).'
      );
      return;
    }

    const validSquads = ALL_SQUAD_IDS.map((id) => squadsById[id])
      .filter((sq): sq is SPASquadComp => !!sq && sq.units.length >= 1)
      .map((sq) => ({
        ...sq,
        id: sq.id,
        name: sq.name.trim() || `Squad ${sq.id}`,
      }));

    if (validSquads.length === 0) {
      setErrorMsg('Dock at least 1 squad (1–5 ships) for this AI commander.');
      return;
    }

    const indivSet = new Set<string>();
    for (const sq of validSquads) {
      for (const cls of sq.units) {
        indivSet.add(cls);
      }
    }
    if (indivSet.size === 0 && defaultHarvester) {
      indivSet.add(defaultHarvester);
    }

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await adminSaveSPAAICommander({
        commanderId: selectedCmdId > 0 ? selectedCmdId : undefined,
        navyId: cmdNavyId,
        rankId: cmdRankId,
        name: cmdName.trim(),
        callsign: cmdCallsign.trim(),
        bio: cmdBio.trim(),
        individualUnits: Array.from(indivSet),
        squads: validSquads,
        deployProfile: cmdProfile,
        flagshipNavConfig: cmdFlagshipNav,
        isEnabled: cmdEnabled,
      });
      setSnapshot(res.snapshot);
      const saved =
        res.snapshot.commanders.find((c) => c.commanderId === res.commanderId) || null;
      hydrateCommanderDraft(saved, res.snapshot);
      setStatusMsg(`Saved AI Commander "${cmdName.trim()}".`);
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save AI commander');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCommander = async () => {
    if (selectedCmdId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await adminDeleteSPAAICommander(selectedCmdId);
      setSnapshot(res.snapshot);
      hydrateCommanderDraft(res.snapshot.commanders[0] || null, res.snapshot);
      setStatusMsg('Deleted AI Commander.');
      onChanged?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete AI commander');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'h-7 px-2 bg-[#040814]/95 border-white/12 focus-visible:border-cyan-400/70 text-slate-100 font-mono text-[11px] tabular-nums';

  if (loading) {
    return (
      <div className="py-8 text-center text-xs font-mono text-slate-400">
        Loading Lore &amp; AI Naval Commanders...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Sub-Tab Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/[0.08]">
        <Tabs value={tab} onValueChange={(v) => setTab(v as EditorTab)}>
          <TabsList className="h-8 bg-[#040814]/95 border border-white/12 p-0.5 gap-0.5">
            <TabsTrigger
              value="commanders"
              className="px-3 font-display text-[11px] font-bold uppercase tracking-wider text-slate-400 data-active:bg-cyan-500/20 data-active:text-cyan-200 cursor-pointer"
            >
              AI Naval Commanders ({snapshot.commanders.length})
            </TabsTrigger>
            <TabsTrigger
              value="lore"
              className="px-3 font-display text-[11px] font-bold uppercase tracking-wider text-slate-400 data-active:bg-amber-500/20 data-active:text-amber-200 cursor-pointer"
            >
              Canon Lore Hierarchy
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="text-[11px] font-mono">
          {errorMsg && <span className="text-rose-300">{errorMsg}</span>}
          {!errorMsg && statusMsg && <span className="text-emerald-300">{statusMsg}</span>}
        </div>
      </div>

      {/* SUB-TAB 1: AI NAVAL COMMANDER STUDIO */}
      {tab === 'commanders' && (
        <div className="flex flex-col gap-3.5">
          {/* Commander Selector Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-72">
              <SharpLoreSelect
                value={String(selectedCmdId)}
                options={commanderOptions}
                onValueChange={(val) => {
                  const id = Number(val);
                  const found = snapshot.commanders.find((c) => c.commanderId === id) || null;
                  hydrateCommanderDraft(found, snapshot);
                }}
                ariaLabel="Select AI Naval Commander"
                triggerClassName="border-cyan-400/35 text-cyan-100"
              />
            </div>

            <LoreSwitchBox
              fieldId="lore.isEnabled"
              label="Enabled"
              labelClassName={cmdEnabled ? 'text-emerald-300' : 'text-slate-400'}
              checked={cmdEnabled}
              onCheckedChange={setCmdEnabled}
            />

            <div className="ml-auto flex items-center gap-1.5">
              {selectedCmdId > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={handleDeleteCommander}
                  className="h-7 px-2.5 bg-rose-500/15 hover:bg-rose-500/30 border-rose-400/40 text-rose-200 text-[10px] font-display font-bold uppercase cursor-pointer"
                >
                  <Trash2 className="size-3" />
                  <span>Delete</span>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={handleSaveCommander}
                className="h-7 px-3.5 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider cursor-pointer"
              >
                <Save className="size-3.5" />
                <span>{busy ? 'Saving...' : 'Save Commander'}</span>
              </Button>
            </div>
          </div>

          {/* 5.1 Identity & Lore Assignment */}
          <div className="rounded-none bg-[#040814]/88 border border-white/12 p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-3 text-[10px]">
            <LoreFieldBox fieldId="lore.name" label="Commander Name" labelClassName="text-cyan-300">
              <Input
                type="text"
                value={cmdName}
                onChange={(e) => setCmdName(e.target.value)}
                placeholder="e.g. Vexara Solis"
                className={cn(inputCls, 'font-sans text-white font-semibold')}
              />
            </LoreFieldBox>

            <LoreFieldBox fieldId="lore.callsign" label="Callsign">
              <Input
                type="text"
                value={cmdCallsign}
                onChange={(e) => setCmdCallsign(e.target.value)}
                placeholder="e.g. Iron Tide"
                className={cn(inputCls, 'font-sans')}
              />
            </LoreFieldBox>

            <LoreFieldBox fieldId="lore.navyId" label="Navy" labelClassName="text-amber-300">
              <SharpLoreSelect
                value={String(cmdNavyId)}
                options={navyOptions}
                onValueChange={(val) => setCmdNavyId(Number(val))}
                ariaLabel="Commander Navy"
                placeholder="Select navy..."
                triggerClassName="border-amber-400/35 text-amber-100"
              />
            </LoreFieldBox>

            <LoreFieldBox fieldId="lore.rankId" label="Naval Rank" labelClassName="text-sky-300">
              <SharpLoreSelect
                value={String(cmdRankId)}
                options={rankOptions}
                onValueChange={(val) => setCmdRankId(Number(val))}
                ariaLabel="Commander Naval Rank"
                placeholder="Select rank..."
                triggerClassName="border-sky-400/35 text-sky-100"
              />
            </LoreFieldBox>

            <LoreFieldBox
              fieldId="lore.bio"
              label="Lore Bio / Tactical Notes"
              className="sm:col-span-4"
            >
              <Input
                type="text"
                value={cmdBio}
                onChange={(e) => setCmdBio(e.target.value)}
                placeholder="Short lore biography or fleet doctrine summary..."
                className={cn(inputCls, 'font-sans')}
              />
            </LoreFieldBox>
          </div>

          {/* 5.2 AI Strategic Deploy Profile (Squad-Only) */}
          <div className="rounded-none bg-[#040814]/88 border border-white/12 p-3.5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
              <span className="text-[11px] font-display font-bold uppercase tracking-wider text-cyan-300">
                AI Strategic Deploy Profile (Squad-Only Macro Brain)
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                All actions deploy configured squads from Battalions I &amp; II (1–8)
              </span>
            </div>

            {/* Row 1: Core Tempo, Opening, Rotation & Economy Pacing */}
            <div className="flex flex-wrap items-end gap-3 text-[10px]">
              <LoreFieldBox fieldId="lore.deployTempo" label="Deploy Tempo" className="w-36">
                <SharpLoreSelect
                  value={cmdProfile.deployTempo}
                  options={TEMPO_OPTIONS}
                  onValueChange={(val) =>
                    setCmdProfile((p) => ({ ...p, deployTempo: val as AIDeployTempo }))
                  }
                  ariaLabel="AI Deploy Tempo"
                  triggerClassName="border-cyan-400/30"
                />
              </LoreFieldBox>

              <LoreFieldBox fieldId="lore.openingDoctrine" label="Opening Style" className="w-36">
                <SharpLoreSelect
                  value={cmdProfile.openingDoctrine}
                  options={OPENING_OPTIONS}
                  onValueChange={(val) =>
                    setCmdProfile((p) => ({ ...p, openingDoctrine: val as AIOpeningDoctrine }))
                  }
                  ariaLabel="AI Opening Style"
                  triggerClassName="border-amber-400/30"
                />
              </LoreFieldBox>

              <LoreFieldBox fieldId="lore.squadRotation" label="Squad Rotation" className="w-40">
                <SharpLoreSelect
                  value={cmdProfile.squadRotation}
                  options={ROTATION_OPTIONS}
                  onValueChange={(val) =>
                    setCmdProfile((p) => ({ ...p, squadRotation: val as AISquadRotation }))
                  }
                  ariaLabel="AI Squad Rotation"
                  triggerClassName="border-cyan-400/30"
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.decisionIntervalSec"
                label="Cadence (s)"
                title="Seconds between AI macro decisions"
              >
                <Input
                  type="number"
                  min={0.25}
                  max={15}
                  step={0.25}
                  value={cmdProfile.decisionIntervalSec}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      decisionIntervalSec: Number.isFinite(n)
                        ? Math.min(15, Math.max(0.25, n))
                        : 2.0,
                    }));
                  }}
                  className={cn(inputCls, 'w-18')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.openingWindowSec"
                label="Open Win (s)"
                title="Opening phase duration in seconds (0 = ruleset default)"
              >
                <Input
                  type="number"
                  min={0}
                  max={180}
                  step={5}
                  value={cmdProfile.openingWindowSec}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      openingWindowSec: Number.isFinite(n)
                        ? Math.min(180, Math.max(0, Math.floor(n)))
                        : 0,
                    }));
                  }}
                  className={cn(inputCls, 'w-18')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.minHarvesters"
                label="Min Harv"
                labelClassName="text-emerald-300"
              >
                <Input
                  type="number"
                  min={0}
                  max={8}
                  value={cmdProfile.minHarvesters}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    const nextMin = Number.isFinite(n) ? Math.min(8, Math.max(0, Math.floor(n))) : 0;
                    setCmdProfile((p) => ({
                      ...p,
                      minHarvesters: nextMin,
                      maxHarvesters: Math.max(p.maxHarvesters, nextMin),
                    }));
                  }}
                  className={cn(inputCls, 'w-16')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.maxHarvesters"
                label="Max Harv"
                labelClassName="text-emerald-300"
              >
                <Input
                  type="number"
                  min={0}
                  max={12}
                  value={cmdProfile.maxHarvesters}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    const nextMax = Number.isFinite(n) ? Math.min(12, Math.max(0, Math.floor(n))) : 0;
                    setCmdProfile((p) => ({
                      ...p,
                      maxHarvesters: Math.max(p.minHarvesters, nextMax),
                    }));
                  }}
                  className={cn(inputCls, 'w-16')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.emergencyReserveDollars"
                label="Reserve ($)"
                labelClassName="text-amber-300"
                title="Minimum $ held back for economy/harvester recovery"
              >
                <Input
                  type="number"
                  min={0}
                  step={25}
                  value={cmdProfile.emergencyReserveDollars}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      emergencyReserveDollars: Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0,
                    }));
                  }}
                  className={cn(inputCls, 'w-20 text-amber-300')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.waveTargetDollars"
                label="Wave Goal ($)"
                labelClassName="text-amber-300"
                title="For Wave Hoarder tempo: save until this war chest ($) before burst-deploying squads (0 = auto)"
              >
                <Input
                  type="number"
                  min={0}
                  step={50}
                  value={cmdProfile.waveTargetDollars}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      waveTargetDollars: Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0,
                    }));
                  }}
                  className={cn(inputCls, 'w-20 text-amber-300')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.fleetCapTargetPct"
                label="Fleet Cap (%)"
                labelClassName="text-cyan-300"
                title="Target % of Max Fleet Cap before stopping normal recruitment (25–100%)"
              >
                <Input
                  type="number"
                  min={25}
                  max={100}
                  step={5}
                  value={cmdProfile.fleetCapTargetPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      fleetCapTargetPct: Number.isFinite(n)
                        ? Math.min(100, Math.max(25, Math.floor(n)))
                        : 100,
                    }));
                  }}
                  className={cn(inputCls, 'w-18')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.capitalClinchHoldPct"
                label="Clinch Hold (%)"
                labelClassName="text-cyan-300"
                title="Stop spending and race to win at this % of Victory Meter (0 = ruleset default, 100 = never hold)"
              >
                <Input
                  type="number"
                  min={0}
                  max={100}
                  step={5}
                  value={cmdProfile.capitalClinchHoldPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      capitalClinchHoldPct: Number.isFinite(n)
                        ? Math.min(100, Math.max(0, Math.floor(n)))
                        : 0,
                    }));
                  }}
                  className={cn(inputCls, 'w-18')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.baseDefenseTriggerPct"
                label="Base Def (%)"
                title="Base HP % below which Defense Squad overrides queue"
              >
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={cmdProfile.baseDefenseTriggerPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      baseDefenseTriggerPct: Number.isFinite(n)
                        ? Math.min(100, Math.max(0, Math.floor(n)))
                        : 0,
                    }));
                  }}
                  className={cn(inputCls, 'w-18')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.leaderSuppressionPct"
                label="Leader Supp (%)"
                title="Rival win-meter % that triggers Raid/Siege focus"
              >
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={cmdProfile.leaderSuppressionPct}
                  onChange={(e) => {
                    const n = Number(e.target.value);
                    setCmdProfile((p) => ({
                      ...p,
                      leaderSuppressionPct: Number.isFinite(n)
                        ? Math.min(100, Math.max(0, Math.floor(n)))
                        : 0,
                    }));
                  }}
                  className={cn(inputCls, 'w-18')}
                />
              </LoreFieldBox>
            </div>

            {/* Row 2: Role-to-Squad Bindings */}
            <div className="pt-2.5 border-t border-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[10px]">
              <LoreFieldBox
                fieldId="lore.economySquadId"
                label="Economy / Harvester Squad"
                labelClassName="text-emerald-300"
              >
                <SharpLoreSelect
                  value={String(cmdProfile.economySquadId || 0)}
                  options={roleSquadOptions}
                  onValueChange={(val) =>
                    setCmdProfile((p) => ({ ...p, economySquadId: Number(val) || 0 }))
                  }
                  ariaLabel="Economy Squad Binding"
                  triggerClassName="border-emerald-400/30"
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.defenseSquadId"
                label="Emergency Defense Squad"
                labelClassName="text-cyan-300"
              >
                <SharpLoreSelect
                  value={String(cmdProfile.defenseSquadId || 0)}
                  options={roleSquadOptions}
                  onValueChange={(val) =>
                    setCmdProfile((p) => ({ ...p, defenseSquadId: Number(val) || 0 }))
                  }
                  ariaLabel="Defense Squad Binding"
                  triggerClassName="border-cyan-400/30"
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.raidSquadId"
                label="Leader-Raid Squad"
                labelClassName="text-rose-300"
              >
                <SharpLoreSelect
                  value={String(cmdProfile.raidSquadId || 0)}
                  options={roleSquadOptions}
                  onValueChange={(val) =>
                    setCmdProfile((p) => ({ ...p, raidSquadId: Number(val) || 0 }))
                  }
                  ariaLabel="Raid Squad Binding"
                  triggerClassName="border-rose-400/30"
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.siegeSquadId"
                label="Heavy Push / Siege Squad"
                labelClassName="text-amber-300"
              >
                <SharpLoreSelect
                  value={String(cmdProfile.siegeSquadId || 0)}
                  options={roleSquadOptions}
                  onValueChange={(val) =>
                    setCmdProfile((p) => ({ ...p, siegeSquadId: Number(val) || 0 }))
                  }
                  ariaLabel="Siege Squad Binding"
                  triggerClassName="border-amber-400/30"
                />
              </LoreFieldBox>
            </div>

            {/* Row 3: Scripted Opening Build Sequence */}
            <div
              data-config-field="lore.openingSequence"
              className={cn(
                'pt-2.5 border-t border-white/[0.06] flex flex-col gap-1.5 text-[10px] font-mono transition-all',
                openingSeqHighlight && 'p-2 -mx-2',
                openingSeqHighlight
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="uppercase font-bold text-amber-300">
                    Opening Build Sequence (Optional · Max 6 Steps)
                  </span>
                  <ConfigHelpTrigger fieldKey="lore.openingSequence" />
                  <span className="text-slate-400">
                    Exact squad order deployed at match start before reactive mid-game logic begins.
                  </span>
                </div>
                {cmdProfile.openingSequence.length > 0 && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setCmdProfile((p) => ({ ...p, openingSequence: [] }))}
                    className="h-6 px-2 bg-rose-500/15 hover:bg-rose-500/30 border-rose-400/35 text-rose-300 font-mono text-[9px] uppercase cursor-pointer"
                  >
                    Clear Queue
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-slate-500 uppercase">Add:</span>
                {ALL_SQUAD_IDS.map((sqId) => {
                  const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                  const hasUnits = (squadsById[sqId]?.units.length ?? 0) > 0;
                  return (
                    <button
                      key={sqId}
                      type="button"
                      disabled={!hasUnits || cmdProfile.openingSequence.length >= 6}
                      onClick={() => handleAppendOpeningSquad(sqId)}
                      title={
                        hasUnits
                          ? `Append Squad ${sqId} (${squadsById[sqId]?.name}) to opening build`
                          : `Squad ${sqId} is empty`
                      }
                      className={cn(
                        'px-2 py-0.5 rounded-none font-bold text-slate-950 transition cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed',
                        col.hasBlackBorder && 'border-2 border-black ring-1 ring-white/40'
                      )}
                      style={{ backgroundColor: col.hex }}
                    >
                      +S{sqId}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 min-h-[28px] px-2 py-1 rounded-none bg-[#070b15] border border-white/[0.08]">
                {cmdProfile.openingSequence.length === 0 ? (
                  <span className="text-slate-500 italic">
                    No scripted opening — commander starts immediately with reactive mid-game logic.
                  </span>
                ) : (
                  cmdProfile.openingSequence.map((sqId, idx) => {
                    const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                    return (
                      <React.Fragment key={`${sqId}-${idx}`}>
                        {idx > 0 && <span className="text-slate-600">→</span>}
                        <button
                          type="button"
                          onClick={() => handleRemoveOpeningStep(idx)}
                          title="Click to remove this opening step"
                          className={cn(
                            'inline-flex items-center gap-1 px-2 py-0.5 rounded-none text-slate-950 font-extrabold cursor-pointer hover:brightness-110',
                            col.hasBlackBorder && 'border-2 border-black ring-1 ring-white/40'
                          )}
                          style={{ backgroundColor: col.hex }}
                        >
                          <span>
                            #{idx + 1}: S{sqId}
                          </span>
                          <X className="size-2.5 opacity-75" />
                        </button>
                      </React.Fragment>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* 5.3 Flagship Battle · AI Nav Telemetry Triggers */}
          <div className="p-3.5 bg-[#070d1c] rounded-none border border-cyan-500/30 flex flex-col gap-3 text-[10px] font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
              <div>
                <div className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Flagship Battle · Nav Telemetry Triggers (HOLD / ADVANCE / SUPPORT / EVADE)
                </div>
                <div className="text-[9px] text-slate-400 mt-0.5">
                  Priority order: EVADE (immediate survival) → SUPPORT (harvesters/escorts) →
                  ADVANCE (offense) → HOLD Guard → Default Stance.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[9px] text-slate-500 uppercase mr-1">Preset:</span>
                {Object.entries(AI_FLAGSHIP_NAV_ARCHETYPES).map(([key, item]) => (
                  <Button
                    key={key}
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setCmdFlagshipNav({ ...item.config })}
                    className="h-6 px-2 bg-cyan-500/12 hover:bg-cyan-500/25 border-cyan-400/35 text-cyan-200 font-mono text-[9px] font-bold uppercase cursor-pointer"
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Row 1: Default Stance, Nav Eval Cadence, Min Hold Hysteresis, HOLD Guard */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <LoreFieldBox fieldId="nav.defaultStance" label="Default Stance">
                <SharpLoreSelect
                  value={cmdFlagshipNav.defaultStance}
                  options={NAV_STANCE_OPTIONS}
                  onValueChange={(val) =>
                    setCmdFlagshipNav((c) => ({
                      ...c,
                      defaultStance: val as AIFlagshipNavStance,
                    }))
                  }
                  ariaLabel="Flagship Default Stance"
                  triggerClassName="border-cyan-400/35"
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="nav.evalIntervalSec"
                label="Nav Eval Cadence (s)"
                labelClassName="text-cyan-300"
                title="How often (seconds) this AI evaluates Flagship nav telemetry (0.25–10s). Emergency EVADE interrupts immediately."
              >
                <Input
                  type="number"
                  min={0.25}
                  max={10}
                  step={0.05}
                  value={cmdFlagshipNav.evalIntervalSec}
                  onChange={(e) =>
                    setCmdFlagshipNav((c) => ({
                      ...c,
                      evalIntervalSec: Math.max(0.25, Math.min(10, Number(e.target.value) || 0.5)),
                    }))
                  }
                  className={cn(inputCls, 'text-cyan-200')}
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="nav.minHoldSec"
                label="Min Hold Cooldown (s)"
                title="Minimum seconds to hold a stance before switching (prevents flapping; emergency EVADE bypasses)"
              >
                <Input
                  type="number"
                  min={0.5}
                  max={15}
                  step={0.5}
                  value={cmdFlagshipNav.minHoldSec}
                  onChange={(e) =>
                    setCmdFlagshipNav((c) => ({
                      ...c,
                      minHoldSec: Math.max(0.5, Math.min(15, Number(e.target.value) || 2.5)),
                    }))
                  }
                  className={inputCls}
                />
              </LoreFieldBox>

              <LoreSwitchBox
                fieldId="nav.holdWhenEnemyInRange"
                label="HOLD In Range"
                labelClassName="text-sky-300"
                checked={cmdFlagshipNav.holdWhenEnemyInRange}
                onCheckedChange={(checked) =>
                  setCmdFlagshipNav((c) => ({ ...c, holdWhenEnemyInRange: checked }))
                }
                className="w-full justify-between"
              />
            </div>

            {/* Row 2: EVADE (Survival) & SUPPORT (Harvesters / Escorts) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/[0.06]">
              <div className="p-2.5 rounded-none bg-violet-500/[0.06] border border-violet-400/25 flex flex-col gap-2">
                <div className="text-[10px] font-display font-bold uppercase tracking-wider text-violet-300">
                  1. EVADE Triggers (Cover / Shield Regen)
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <LoreFieldBox
                    fieldId="nav.evadeShieldPct"
                    label="Shield ≤ %"
                    title="Enter EVADE when Shield % <= value (0 = off)"
                  >
                    <Input
                      type="number"
                      min={0}
                      max={95}
                      value={cmdFlagshipNav.evadeShieldPct}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          evadeShieldPct: Math.max(0, Math.min(95, Number(e.target.value) || 0)),
                        }))
                      }
                      className={cn(inputCls, 'text-violet-200')}
                    />
                  </LoreFieldBox>

                  <LoreFieldBox
                    fieldId="nav.evadeHullPct"
                    label="Hull ≤ %"
                    title="Enter EVADE when Hull % <= value (0 = off)"
                  >
                    <Input
                      type="number"
                      min={0}
                      max={95}
                      value={cmdFlagshipNav.evadeHullPct}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          evadeHullPct: Math.max(0, Math.min(95, Number(e.target.value) || 0)),
                        }))
                      }
                      className={cn(inputCls, 'text-violet-200')}
                    />
                  </LoreFieldBox>

                  <LoreFieldBox
                    fieldId="nav.reengageShieldPct"
                    label="Re-engage SH ≥ %"
                    title="Stay in EVADE until Shield % >= value"
                  >
                    <Input
                      type="number"
                      min={10}
                      max={100}
                      value={cmdFlagshipNav.reengageShieldPct}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          reengageShieldPct: Math.max(
                            10,
                            Math.min(100, Number(e.target.value) || 65)
                          ),
                        }))
                      }
                      className={cn(inputCls, 'text-emerald-200')}
                    />
                  </LoreFieldBox>
                </div>
              </div>

              <div className="p-2.5 rounded-none bg-emerald-500/[0.06] border border-emerald-400/25 flex flex-col gap-2">
                <div className="text-[10px] font-display font-bold uppercase tracking-wider text-emerald-300">
                  2. SUPPORT Triggers (Harvesters &amp; Escorts)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 items-end">
                  <LoreSwitchBox
                    fieldId="nav.supportHarvesterUnderFire"
                    label="Harvester Under Fire"
                    labelClassName="text-emerald-200"
                    checked={cmdFlagshipNav.supportHarvesterUnderFire}
                    onCheckedChange={(checked) =>
                      setCmdFlagshipNav((c) => ({ ...c, supportHarvesterUnderFire: checked }))
                    }
                    className="w-full justify-between"
                  />

                  <LoreFieldBox
                    fieldId="nav.supportMinFriendlyEscorts"
                    label="Nearby Escorts < N"
                    title="Switch to SUPPORT when nearby friendly combat escorts < N (0 = disabled)"
                  >
                    <Input
                      type="number"
                      min={0}
                      max={10}
                      value={cmdFlagshipNav.supportMinFriendlyEscorts}
                      onChange={(e) =>
                        setCmdFlagshipNav((c) => ({
                          ...c,
                          supportMinFriendlyEscorts: Math.max(
                            0,
                            Math.min(10, Number(e.target.value) || 0)
                          ),
                        }))
                      }
                      className={cn(inputCls, 'text-emerald-200')}
                    />
                  </LoreFieldBox>
                </div>
              </div>
            </div>

            {/* Row 3: ADVANCE (Offense) */}
            <div className="p-2.5 rounded-none bg-amber-500/[0.06] border border-amber-400/25 flex flex-col gap-2">
              <div className="text-[10px] font-display font-bold uppercase tracking-wider text-amber-300">
                3. ADVANCE Triggers (Offensive Push)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <LoreFieldBox
                  fieldId="nav.advanceFleetPowerRatio"
                  label="Fleet Power Ratio ≥ (0=off)"
                  title="Push ADVANCE when friendly/enemy combat fleet weight ratio >= value (0 = off)"
                >
                  <Input
                    type="number"
                    min={0}
                    max={3}
                    step={0.05}
                    value={cmdFlagshipNav.advanceFleetPowerRatio}
                    onChange={(e) =>
                      setCmdFlagshipNav((c) => ({
                        ...c,
                        advanceFleetPowerRatio: Math.max(
                          0,
                          Math.min(3, Number(e.target.value) || 0)
                        ),
                      }))
                    }
                    className={cn(inputCls, 'text-amber-200')}
                  />
                </LoreFieldBox>

                <LoreFieldBox
                  fieldId="nav.advanceEnemyFlagshipHullPct"
                  label="Enemy Flagship Hull ≤ %"
                  title="Push ADVANCE to finish when enemy flagship hull % <= value (0 = off)"
                >
                  <Input
                    type="number"
                    min={0}
                    max={100}
                    value={cmdFlagshipNav.advanceEnemyFlagshipHullPct}
                    onChange={(e) =>
                      setCmdFlagshipNav((c) => ({
                        ...c,
                        advanceEnemyFlagshipHullPct: Math.max(
                          0,
                          Math.min(100, Number(e.target.value) || 0)
                        ),
                      }))
                    }
                    className={cn(inputCls, 'text-amber-200')}
                  />
                </LoreFieldBox>

                <LoreFieldBox
                  fieldId="nav.advanceAfterMatchSec"
                  label="Match Elapsed ≥ Sec (0=off)"
                  title="Push ADVANCE once match elapsed seconds >= value (0 = off)"
                >
                  <Input
                    type="number"
                    min={0}
                    max={600}
                    step={15}
                    value={cmdFlagshipNav.advanceAfterMatchSec}
                    onChange={(e) =>
                      setCmdFlagshipNav((c) => ({
                        ...c,
                        advanceAfterMatchSec: Math.max(
                          0,
                          Math.min(600, Number(e.target.value) || 0)
                        ),
                      }))
                    }
                    className={cn(inputCls, 'text-amber-200')}
                  />
                </LoreFieldBox>
              </div>
            </div>
          </div>

          {/* 5.4 AI Commander Fleet Docking Bays (2 Battalions × 4 Squads × 5 Units) */}
          <div
            className={cn(
              'flex flex-col gap-2.5 p-3.5 bg-[#080d1a] rounded-none border-2 transition-colors',
              activeBattalion === 2
                ? 'border-black ring-1 ring-white/20'
                : 'border-amber-500/40'
            )}
          >
            <div className="flex flex-wrap justify-between items-center gap-2 border-b border-white/[0.08] pb-2">
              <Tabs
                value={String(activeBattalion)}
                onValueChange={(val) => setActiveBattalion(Number(val) === 2 ? 2 : 1)}
              >
                <TabsList className="h-8 bg-[#040814] border border-white/12 p-0.5 gap-0.5">
                  <TabsTrigger
                    value="1"
                    className="px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400 data-active:bg-amber-400/20 data-active:text-amber-200 cursor-pointer gap-1.5"
                  >
                    <span>Battalion I · Squads 1–4</span>
                    <Badge
                      variant="outline"
                      className="h-4 px-1 py-0 text-[9px] bg-black/40 border-white/15 text-inherit"
                    >
                      {battalionCounts.b1}/4
                    </Badge>
                  </TabsTrigger>
                  <TabsTrigger
                    value="2"
                    className="px-2.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-400 data-active:bg-slate-200/15 data-active:text-white cursor-pointer gap-1.5"
                  >
                    <span>Battalion II · Squads 5–8</span>
                    <Badge
                      variant="outline"
                      className="h-4 px-1 py-0 text-[9px] bg-black/50 border-white/20 text-inherit"
                    >
                      {battalionCounts.b2}/4
                    </Badge>
                  </TabsTrigger>
                </TabsList>
              </Tabs>

              <span className="text-[10px] font-mono text-slate-400">
                1–5 ships/squad · Weight (0–100) &amp; Cooldown (s) per squad
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2">
              {visibleSquadIds.map((sqId, sqIdx) => {
                const isFirstSquad = sqIdx === 0;
                const sqStyle = SQUAD_COLORS[sqId];
                const sq = squadsById[sqId];
                const squadUnits = sq?.units || [];
                const cost = sq ? computeSPASquadCost(sq, units, squadCostMultiplier) : 0;
                const sqWeight = cmdProfile.squadWeights[sqId - 1] ?? 25;
                const sqCooldown = cmdProfile.squadCooldownsSec[sqId - 1] ?? 0;

                return (
                  <div
                    key={sqId}
                    className={cn(
                      'p-2.5 rounded-none flex flex-col gap-2',
                      sqStyle.hasBlackBorder
                        ? 'border-2 border-black ring-1 ring-white/20'
                        : 'border border-white/10'
                    )}
                    style={{ backgroundColor: sqStyle.hex + '14' }}
                  >
                    <div className="flex flex-wrap justify-between items-center gap-2">
                      <div
                        data-config-field={isFirstSquad ? 'lore.squads.name' : undefined}
                        className={cn(
                          'flex items-center gap-1.5 min-w-0 p-0.5 transition-all',
                          isFirstSquad && sqNameHighlight
                        )}
                      >
                        <div
                          className={cn(
                            'size-3 rounded-none shrink-0',
                            sqStyle.hasBlackBorder && 'border-2 border-black ring-1 ring-white/40'
                          )}
                          style={{ backgroundColor: sqStyle.hex }}
                        />
                        <span
                          className="text-[10px] font-mono font-black uppercase shrink-0"
                          style={{ color: sqStyle.hex }}
                        >
                          [{sqId}]
                        </span>
                        <Input
                          type="text"
                          maxLength={32}
                          value={sq?.name ?? `Squad ${sqId}`}
                          onChange={(e) => handleUpdateSquadMeta(sqId, { name: e.target.value })}
                          aria-label={`Squad ${sqId} Name`}
                          className="h-6 px-1.5 bg-[#040814]/90 border-white/12 focus-visible:border-cyan-400 text-[10px] font-mono font-bold text-white w-32"
                        />
                        {isFirstSquad && <ConfigHelpTrigger fieldKey="lore.squads.name" />}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[9px] font-mono font-bold uppercase">
                        <div
                          data-config-field={isFirstSquad ? 'lore.squads.formation' : undefined}
                          className={cn(
                            'inline-flex items-center gap-1 p-0.5 transition-all',
                            isFirstSquad && sqFormHighlight
                          )}
                        >
                          <div className="w-26">
                            <SharpLoreSelect
                              value={sq?.formation ?? 'wedge'}
                              options={FORMATION_OPTIONS}
                              onValueChange={(val) =>
                                handleUpdateSquadMeta(sqId, {
                                  formation: val as SPASquadFormation,
                                })
                              }
                              ariaLabel={`Squad ${sqId} Formation`}
                              triggerClassName="h-6 text-[10px] border-amber-400/30"
                            />
                          </div>
                          {isFirstSquad && <ConfigHelpTrigger fieldKey="lore.squads.formation" />}
                        </div>

                        <div
                          data-config-field={isFirstSquad ? 'lore.squads.doctrine' : undefined}
                          className={cn(
                            'inline-flex items-center gap-1 p-0.5 transition-all',
                            isFirstSquad && sqDocHighlight
                          )}
                        >
                          <div className="w-36">
                            <SharpLoreSelect
                              value={sq?.doctrine ?? 'skirmish_seek'}
                              options={DOCTRINE_OPTIONS}
                              onValueChange={(val) =>
                                handleUpdateSquadMeta(sqId, {
                                  doctrine: val as SPASquadDoctrine,
                                })
                              }
                              ariaLabel={`Squad ${sqId} Doctrine`}
                              align="end"
                              triggerClassName="h-6 text-[10px] border-cyan-400/30"
                            />
                          </div>
                          {isFirstSquad && <ConfigHelpTrigger fieldKey="lore.squads.doctrine" />}
                        </div>

                        <div
                          data-config-field={isFirstSquad ? 'lore.squadWeights' : undefined}
                          title="Relative rotation priority weight (0 = only via Opening Sequence or Role Binding)"
                          className={cn(
                            'inline-flex items-center gap-1 px-1.5 h-6 bg-[#040814]/95 border border-white/12 text-slate-300 transition-all',
                            isFirstSquad && sqWeightHighlight
                          )}
                        >
                          <span className="text-slate-500">WT</span>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={5}
                            value={sqWeight}
                            onChange={(e) =>
                              handleSetSquadWeight(sqId, Number(e.target.value) || 0)
                            }
                            aria-label={`Squad ${sqId} Weight`}
                            className="w-10 bg-transparent text-cyan-300 text-right tabular-nums focus:outline-none"
                          />
                          {isFirstSquad && <ConfigHelpTrigger fieldKey="lore.squadWeights" />}
                        </div>

                        <div
                          data-config-field={isFirstSquad ? 'lore.squadCooldownsSec' : undefined}
                          title="Optional per-squad cooldown in seconds (0–60)"
                          className={cn(
                            'inline-flex items-center gap-1 px-1.5 h-6 bg-[#040814]/95 border border-white/12 text-slate-300 transition-all',
                            isFirstSquad && sqCdHighlight
                          )}
                        >
                          <span className="text-slate-500">CD</span>
                          <input
                            type="number"
                            min={0}
                            max={60}
                            step={1}
                            value={sqCooldown}
                            onChange={(e) =>
                              handleSetSquadCooldown(sqId, Number(e.target.value) || 0)
                            }
                            aria-label={`Squad ${sqId} Cooldown`}
                            className="w-9 bg-transparent text-amber-300 text-right tabular-nums focus:outline-none"
                          />
                          <span className="text-slate-500">s</span>
                          {isFirstSquad && <ConfigHelpTrigger fieldKey="lore.squadCooldownsSec" />}
                        </div>

                        {cost > 0 && (
                          <Badge
                            variant="outline"
                            className="h-5 px-1.5 text-[9px] bg-amber-500/12 border-amber-400/35 text-amber-300 tabular-nums"
                          >
                            ${cost}
                          </Badge>
                        )}
                        <span className="text-slate-400 tabular-nums">
                          {squadUnits.length}/{FORMATION_SLOTS.length}
                        </span>
                      </div>
                    </div>

                    {/* 5-Slot Ship Grid */}
                    <div
                      data-config-field={isFirstSquad ? 'lore.squads.units' : undefined}
                      className={cn(
                        'grid grid-cols-2 sm:grid-cols-5 gap-1.5 p-0.5 transition-all',
                        isFirstSquad && sqUnitsHighlight
                      )}
                    >
                      {FORMATION_SLOTS.map((slotIdx) => {
                        const unitClass = squadUnits[slotIdx];
                        const cfg = unitClass ? units[unitClass] : null;
                        const isLeader = (sq?.leaderSlot ?? 0) === slotIdx;
                        const isFirstLeaderBtn = isFirstSquad && slotIdx === 0;
                        const sprite = unitClass ? getUnitSpriteUrl(unitClass) : null;

                        if (unitClass && cfg) {
                          return (
                            <Tooltip key={slotIdx}>
                              <TooltipTrigger
                                render={
                                  <div
                                    className="bg-[#050914] border rounded-none p-1.5 flex flex-col justify-between gap-1"
                                    style={{ borderColor: sqStyle.hex }}
                                  />
                                }
                              >
                                <div className="flex justify-between items-center gap-1">
                                  <div className="flex items-center gap-1 min-w-0">
                                    {sprite && (
                                      <img
                                        src={sprite}
                                        alt={cfg.displayName}
                                        className="size-4 object-contain shrink-0"
                                      />
                                    )}
                                    <span className="text-[9px] font-mono font-bold truncate text-white">
                                      {cfg.displayName}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-0.5 shrink-0">
                                    <button
                                      type="button"
                                      data-config-field={
                                        isFirstLeaderBtn ? 'lore.squads.leaderSlot' : undefined
                                      }
                                      onClick={() => handleSetSquadLeader(sqId, slotIdx)}
                                      className={cn(
                                        'inline-flex items-center gap-0.5 text-[8px] font-mono font-black px-1 py-0.5 rounded-none cursor-pointer transition',
                                        isLeader
                                          ? 'bg-amber-400 text-slate-950'
                                          : 'bg-white/[0.08] text-slate-400 hover:text-white',
                                        isFirstLeaderBtn && sqLeaderHighlight
                                      )}
                                      title="Designate Squad Leader"
                                    >
                                      {isLeader && <Crown className="size-2.5" />}
                                      <span>{isLeader ? 'LDR' : 'SET'}</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUndockSquadUnit(sqId, slotIdx)}
                                      aria-label={`Undock ${cfg.displayName}`}
                                      className="inline-flex items-center justify-center size-4 bg-rose-500/20 hover:bg-rose-500 text-rose-300 hover:text-white rounded-none cursor-pointer transition"
                                    >
                                      <X className="size-2.5" />
                                    </button>
                                  </div>
                                </div>
                                <div className="flex items-center justify-between text-[8px] font-mono">
                                  <span className="text-slate-400">{cfg.weightClass}W</span>
                                  <span className="text-amber-300 font-bold tabular-nums">
                                    ${cfg.resourceCost}
                                  </span>
                                </div>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="p-0">
                                <UnitTelemetryTooltipBody unit={cfg} />
                              </TooltipContent>
                            </Tooltip>
                          );
                        }

                        return (
                          <button
                            key={slotIdx}
                            type="button"
                            data-config-field={
                              isFirstLeaderBtn ? 'lore.squads.leaderSlot' : undefined
                            }
                            onClick={() => setPickerTarget({ squadId: sqId, slotIdx })}
                            className={cn(
                              'bg-[#040814]/65 border border-dashed border-white/15 rounded-none p-1.5 text-[9px] font-mono font-bold text-slate-500 hover:border-cyan-400 hover:text-cyan-300 flex items-center justify-center gap-1 min-h-[42px] cursor-pointer transition-colors',
                              isFirstLeaderBtn && sqLeaderHighlight
                            )}
                          >
                            <Plus className="size-3" />
                            <span>Dock</span>
                          </button>
                        );
                      })}
                    </div>

                    {isFirstSquad && (
                      <div className="flex items-center justify-end gap-3 text-[9px] font-mono text-slate-500">
                        <span className="inline-flex items-center gap-1">
                          <span>Docked Ships</span>
                          <ConfigHelpTrigger fieldKey="lore.squads.units" />
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <span>Leader Slot</span>
                          <ConfigHelpTrigger fieldKey="lore.squads.leaderSlot" />
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: CANON LORE HIERARCHY */}
      {tab === 'lore' && (
        <SpacePiratesArenaLoreHierarchyPanel
          snapshot={snapshot}
          busy={busy}
          setBusy={setBusy}
          onSnapshotUpdated={setSnapshot}
          onEnsureCommanderDefaults={({ navyId, rankId }) => {
            if (navyId && cmdNavyId === 0) setCmdNavyId(navyId);
            if (rankId && cmdRankId === 0) setCmdRankId(rankId);
          }}
          onStatus={setStatusMsg}
          onError={setErrorMsg}
        />
      )}

      {/* Rapid Dock Picker Dialog (2-Column Grid with Ship Sprites & Live Telemetry) */}
      <Dialog
        open={Boolean(pickerTarget)}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPickerTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-lg max-h-[82vh] flex flex-col border-cyan-400/45 bg-[#070c18] p-0 gap-0 overflow-hidden select-none">
          <DialogHeader className="shrink-0 px-4 py-3 bg-[#040814]/95 border-b border-white/[0.08] pr-10">
            <DialogDescription className="text-[9px] font-mono uppercase tracking-[0.16em] text-cyan-300">
              AI Commander Fleet Docking
            </DialogDescription>
            <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-white">
              {pickerTarget
                ? `Dock Ship into Squad [${pickerTarget.squadId}] · ${
                    squadsById[pickerTarget.squadId]?.name || `Squad ${pickerTarget.squadId}`
                  }`
                : 'Dock Ship'}
            </DialogTitle>
          </DialogHeader>

          <ScrollArea className="max-h-[58vh]">
            <div className="p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {deployableUnits.map((unit) => {
                const sprite = getUnitSpriteUrl(unit.unitClass);
                return (
                  <Tooltip key={unit.unitClass}>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          onClick={() => handleDockUnit(unit.unitClass)}
                          className="w-full bg-[#050a16] border border-white/10 hover:border-cyan-400 hover:bg-cyan-500/10 rounded-none px-2.5 py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                        />
                      }
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        {sprite && (
                          <img
                            src={sprite}
                            alt={unit.displayName}
                            className="size-6 object-contain shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-[11px] font-mono font-bold text-white truncate">
                            {unit.displayName}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5">
                            <Badge
                              variant="outline"
                              className="h-4 px-1 py-0 text-[8px] font-mono bg-white/[0.04] border-white/12 text-slate-300"
                            >
                              {unit.weightClass}W
                            </Badge>
                            {unit.isHarvester && (
                              <Badge
                                variant="outline"
                                className="h-4 px-1 py-0 text-[8px] font-mono bg-emerald-500/15 border-emerald-400/40 text-emerald-300"
                              >
                                HARV
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] font-mono font-bold text-amber-300 tabular-nums shrink-0">
                        ${unit.resourceCost}
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="top" className="p-0">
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
