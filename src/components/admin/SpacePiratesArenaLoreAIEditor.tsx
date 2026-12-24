import { TacticalSelect } from '@/components/ui/tactical';
// src/components/admin/SpacePiratesArenaLoreAIEditor.tsx
// Sharp AI Naval Commander Studio & Canon Lore Hierarchy orchestrator.
// Powered by Base UI primitives + lucide-react + universal `?` Config Help & Search Highlights.
import React, { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { FlipHorizontal2, FolderOpen, RotateCcw, Save, Sparkles, Trash2, X } from 'lucide-react';
import {
  type PilotAdminCatalogResponse,
  fetchAdminPilotCatalog,
} from '../../services/pilotAdminService';
import {
  checkCandidatePilotForSlot,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '../../services/pilotFleetService';
import { SPAPilotCreatorPanel } from './SPAPilotCreatorPanel';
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
  SPAUnitConfig,
  adminDeleteSPAAICommander,
  adminSaveSPAAICommander,
  defaultAIDeployProfile,
  defaultAIFlagshipNavConfig,
  fetchSPALoreAI,
  normalizeAIDeployProfile,
  normalizeAIFlagshipNavConfig,
} from '../../services/spaService';
import { ALL_SQUAD_IDS, SQUAD_COLORS } from '../../utils/groupingColors';
import { SpriteFraming } from '../../services/campaignService';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import type { LoreAISubTab, PilotCreatorSubTab } from './AdminNavDrawer';
import {
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../campaign/factionStyles';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  FleetDockSquadBindings,
  buildSquadsMap,
} from '../common/FleetDockCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../common/PilotEnlistmentModal';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../common/VariableInfoModal';
import {
  LoreSelectOpt,
  SpacePiratesArenaLoreHierarchyPanel,
} from './SpacePiratesArenaLoreHierarchyPanel';
import { MediaPickerModal } from './campaign/MediaPickerModal';
import {
  CampaignAdminSnapshot,
  StudioMediaListing,
  adminFetchCampaignMedia,
  adminFetchCampaignSnapshot,
} from '../../services/campaignAdminService';
import { CommanderNarrativeSection } from './CommanderNarrativeSection';
import { PortraitUploadFrame } from './PortraitUploadFrame';

export interface SpacePiratesArenaLoreAIEditorProps {
  units: Record<string, SPAUnitConfig>;
  squadCostMultiplier: number;
  activeSection: LoreAISubTab;
  onSectionChange: (section: LoreAISubTab) => void;
  activePilotSubTab: PilotCreatorSubTab;
  onChanged?: () => void;
}

const LORE_HIERARCHY_FIELDS = new Set([
  'lore.planets',
  'lore.nations',
  'lore.navies',
  'lore.ranks',
]);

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

interface LoreFieldBoxProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  className?: string;
  title?: string;
  dirty?: boolean;
  deltaLabel?: string;
  onUndo?: () => void;
  children: React.ReactNode;
}

const LoreFieldBox: React.FC<LoreFieldBoxProps> = ({
  fieldId,
  label,
  labelClassName = 'text-slate-400',
  className,
  title,
  dirty,
  deltaLabel,
  onUndo,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      title={title}
      className={cn(
        'flex flex-col gap-1 p-1 -m-1 transition-all',
        dirty && 'ring-1 ring-amber-400/75 bg-amber-500/[0.06] spa-chamfer-sm',
        highlightClass,
        className
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <Label className={cn('font-mono text-[9px] uppercase tracking-wide', labelClassName)}>
          {label}
        </Label>
        <div className="flex items-center gap-1 shrink-0">
          {dirty && onUndo && (
            <button
              type="button"
              title={deltaLabel ? `Undo (${deltaLabel})` : 'Undo change'}
              onClick={onUndo}
              className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[8px] font-mono text-amber-200 cursor-pointer spa-tabular"
            >
              {deltaLabel && <span className="max-w-[78px] truncate">{deltaLabel}</span>}
              <RotateCcw className="size-2.5 shrink-0" />
            </button>
          )}
          <ConfigHelpTrigger fieldKey={fieldId} />
        </div>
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
        'inline-flex items-center gap-2 h-7 px-2.5 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] transition-all',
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

export const SpacePiratesArenaLoreAIEditor: React.FC<SpacePiratesArenaLoreAIEditorProps> = ({
  units,
  squadCostMultiplier,
  activeSection,
  onSectionChange,
  activePilotSubTab,
  onChanged,
}) => {
  const tab = activeSection;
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
  const [campaignSnapshot, setCampaignSnapshot] = useState<CampaignAdminSnapshot | null>(null);
  const [campaignLoading, setCampaignLoading] = useState<boolean>(true);
  const [campaignError, setCampaignError] = useState<string | null>(null);
  const [studioMedia, setStudioMedia] = useState<StudioMediaListing>({
    portraits: [],
    audioFiles: [],
  });

  // Selected Commander Draft State
  const [selectedCmdId, setSelectedCmdId] = useState<number>(0); // 0 = new commander
  const [cmdName, setCmdName] = useState<string>('');
  const [cmdCallsign, setCmdCallsign] = useState<string>('');
  const [cmdBio, setCmdBio] = useState<string>('');
  const [cmdPortraitPath, setCmdPortraitPath] = useState<string>('');
  const [cmdPortraitFraming, setCmdPortraitFraming] = useState<SpriteFraming>(() =>
    defaultSpriteFraming(false)
  );
  const [cmdNavyId, setCmdNavyId] = useState<number>(0);
  const [cmdRankId, setCmdRankId] = useState<number>(0);
  const [cmdEnabled, setCmdEnabled] = useState<boolean>(true);
  const [portraitPickerOpen, setPortraitPickerOpen] = useState<boolean>(false);
  const [cmdProfile, setCmdProfile] = useState<AIDeployProfile>(defaultAIDeployProfile());
  const [cmdFlagshipNav, setCmdFlagshipNav] = useState<AIFlagshipNavConfig>(
    defaultAIFlagshipNavConfig()
  );
  const [squadsById, setSquadsById] = useState<Record<number, SPASquadComp>>(() =>
    buildSquadsMap()
  );
  const [pilotCatalog, setPilotCatalog] = useState<PilotAdminCatalogResponse | null>(null);

  useEffect(() => {
    fetchAdminPilotCatalog()
      .then((cat) => setPilotCatalog(cat))
      .catch(() => {});
  }, []);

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

  // Auto-switch section ('commanders' <-> 'lore') & scroll on Ctrl+K Search Jump
  useEffect(() => {
    if (!highlightedFieldId || infoModalOpen) return;
    if (LORE_HIERARCHY_FIELDS.has(highlightedFieldId)) {
      if (tab !== 'lore') onSectionChange('lore');
    } else if (highlightedFieldId.startsWith('lore.') || highlightedFieldId.startsWith('nav.')) {
      if (tab !== 'commanders') onSectionChange('commanders');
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
  }, [highlightedFieldId, infoModalOpen, tab, onSectionChange]);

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
        setCmdPortraitPath('');
        setCmdPortraitFraming(defaultSpriteFraming(false));
        setCmdNavyId(snap.navies[0]?.navyId || 0);
        setCmdRankId(snap.ranks[0]?.rankId || 0);
        setCmdEnabled(true);
        setCmdProfile(defaultAIDeployProfile());
        setCmdFlagshipNav(defaultAIFlagshipNavConfig());
        setSquadsById(buildSquadsMap());
        return;
      }

      setSelectedCmdId(cmd.commanderId);
      setCmdName(cmd.name);
      setCmdCallsign(cmd.callsign || '');
      setCmdBio(cmd.bio || '');
      setCmdPortraitPath(cmd.portraitPath || '');
      setCmdPortraitFraming(mergeSpriteFraming(defaultSpriteFraming(false), cmd.portraitFraming));
      setCmdNavyId(cmd.navyId);
      setCmdRankId(cmd.rankId);
      setCmdEnabled(cmd.isEnabled);
      setCmdProfile(normalizeAIDeployProfile(cmd.deployProfile));
      setCmdFlagshipNav(normalizeAIFlagshipNavConfig(cmd.flagshipNavConfig));
      setSquadsById(buildSquadsMap(cmd.squads));
    },
    []
  );

  const loadSnapshot = useCallback(async () => {
    setLoading(true);
    setCampaignLoading(true);
    setErrorMsg(null);
    setCampaignError(null);
    try {
      const [data, campSnap, mediaListing] = await Promise.all([
        fetchSPALoreAI(true),
        adminFetchCampaignSnapshot().catch((err) => {
          setCampaignError(
            err instanceof Error ? err.message : 'Failed to load campaign narrative snapshot'
          );
          return null;
        }),
        adminFetchCampaignMedia().catch(() => ({ portraits: [], audioFiles: [] })),
      ]);
      setSnapshot(data);
      setCampaignSnapshot(campSnap);
      setStudioMedia(mediaListing);
      if (data.commanders.length > 0) {
        hydrateCommanderDraft(data.commanders[0], data);
      } else {
        hydrateCommanderDraft(null, data);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Lore & AI Commanders');
    } finally {
      setLoading(false);
      setCampaignLoading(false);
    }
  }, [hydrateCommanderDraft]);

  const refreshStudioMedia = useCallback(() => {
    void adminFetchCampaignMedia().then(setStudioMedia).catch(() => {});
  }, []);

  const selectedCommander = useMemo<SPAAICommander | null>(() => {
    if (selectedCmdId <= 0) return null;
    return snapshot.commanders.find((c) => c.commanderId === selectedCmdId) || null;
  }, [snapshot.commanders, selectedCmdId]);

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const portraitUploadTags = useMemo(() => {
    const tags: string[] = ['commander'];
    const slug = cmdName
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (slug) tags.push(slug);
    return tags;
  }, [cmdName]);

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

  const handleSetSquadWeight = useCallback((sqId: number, weight: number) => {
    const clamped = Math.max(0, Math.min(100, Math.floor(weight)));
    setCmdProfile((p) => {
      const next = [...p.squadWeights];
      next[sqId - 1] = clamped;
      return { ...p, squadWeights: next };
    });
  }, []);

  const handleSetSquadCooldown = useCallback((sqId: number, cdSec: number) => {
    const clamped = Math.max(0, Math.min(60, cdSec));
    setCmdProfile((p) => {
      const next = [...p.squadCooldownsSec];
      next[sqId - 1] = clamped;
      return { ...p, squadCooldownsSec: next };
    });
  }, []);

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

  const handleUpdateSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      setSquadsById((prev) => {
        const sq = prev[squadId];
        if (!sq) return prev;
        const nextSq = updater(sq);
        if (nextSq === sq) return prev;
        // Keep pilotIds aligned with docked ship slots
        const nextPilotIds = Array.from({ length: nextSq.units.length }, (_, idx) => {
          const pid = nextSq.pilotIds?.[idx] ?? 0;
          if (!pid || !pilotCatalog) return pid;
          const unitCfg = units[nextSq.units[idx]];
          const pilot = pilotCatalog.pilots.find((p) => p.pilotId === pid);
          const rank = pilot ? pilotCatalog.ranks.find((r) => r.rankSlug === pilot.rankSlug) : undefined;
          if (unitCfg?.isCommandShip && rank && !rank.canPilotCommandShip) {
            return 0;
          }
          return pid;
        });
        return {
          ...prev,
          [squadId]: { ...nextSq, pilotIds: nextPilotIds },
        };
      });
    },
    [pilotCatalog, units]
  );

  // Project current AI Commander squads into PlayerFleetPilotSlot[] for DB-driven validation/synergy
  const commanderPilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
    const out: PlayerFleetPilotSlot[] = [];
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = squadsById[sqId];
      if (!sq) continue;
      const b = sqId <= 4 ? 1 : 2;
      const q = sqId <= 4 ? sqId : sqId - 4;
      sq.units.forEach((cls, sIdx) => {
        const pid = sq.pilotIds?.[sIdx] ?? 0;
        if (pid > 0) {
          out.push({ battalionIndex: b, squadSlot: q, shipIndex: sIdx, unitClass: cls, pilotId: pid });
        }
      });
    }
    return out;
  }, [squadsById]);

  const commanderNationKey = useMemo(() => {
    const navy = snapshot.navies.find((n) => n.navyId === cmdNavyId);
    const nation = navy ? snapshot.nations.find((nt) => nt.nationId === navy.nationId) : undefined;
    return nation?.nationKey ?? '';
  }, [snapshot.navies, snapshot.nations, cmdNavyId]);

  const handleSetSquadShipPilot = useCallback((sqId: number, shipIdx: number, pilotId: number) => {
    setSquadsById((prev) => {
      const sq = prev[sqId];
      if (!sq || shipIdx < 0 || shipIdx >= sq.units.length) return prev;
      const nextPids = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
      nextPids[shipIdx] = pilotId;
      return { ...prev, [sqId]: { ...sq, pilotIds: nextPids } };
    });
  }, []);

  // 1-Click Hybrid Auto-Fill: fills unassigned ship slots with unique pilots from the commander's Nation first,
  // strictly obeying DB spa_pilot_ranks caps, Command Ship exclusivity, and preferred-hull affinity.
  const handleAutoFillCommanderPilots = useCallback(() => {
    if (!pilotCatalog || pilotCatalog.pilots.length === 0) {
      setErrorMsg('No pilots found in Pilot Library yet — create pilots in the Pilot Library & Creator tab first.');
      return;
    }
    const validationCatalog = {
      ...pilotCatalog,
      ensignDefaultsByLayer: Object.fromEntries(
        pilotCatalog.doctrines.filter((d) => d.isEnsignDefault).map((d) => [d.brainLayer, d])
      ),
    };
    const nextSquads: Record<number, SPASquadComp> = {};
    for (const id of ALL_SQUAD_IDS) {
      const sq = squadsById[id];
      if (sq) {
        nextSquads[id] = {
          ...sq,
          units: [...sq.units],
          pilotIds: Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0),
        };
      }
    }

    const workingSlots: PlayerFleetPilotSlot[] = [...commanderPilotSlots];
    const ranksBySlug = new Map(pilotCatalog.ranks.map((r) => [r.rankSlug, r]));
    let filled = 0;

    // Pass 1: Fill Command Ships first (so Admiral-tier slots lock in cleanly), then standard hulls
    const targets: Array<{ sqId: number; b: number; q: number; sIdx: number; unitClass: string; isCmd: boolean }> = [];
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = nextSquads[sqId];
      if (!sq) continue;
      const b = sqId <= 4 ? 1 : 2;
      const q = sqId <= 4 ? sqId : sqId - 4;
      sq.units.forEach((cls, sIdx) => {
        if ((sq.pilotIds?.[sIdx] ?? 0) > 0) return;
        targets.push({ sqId, b, q, sIdx, unitClass: cls, isCmd: Boolean(units[cls]?.isCommandShip) });
      });
    }
    targets.sort((a, b) => Number(b.isCmd) - Number(a.isCmd));

    for (const t of targets) {
      const candidates = pilotCatalog.pilots
        .filter((p) => p.isEnabled)
        .map((p) => {
          const block = checkCandidatePilotForSlot(
            p,
            { battalionIndex: t.b, squadSlot: t.q, shipIndex: t.sIdx, unitClass: t.unitClass },
            workingSlots,
            validationCatalog,
            units
          );
          if (block) return null;
          let score = 0;
          if (commanderNationKey && p.factionSlug === commanderNationKey) score += 100;
          if (p.preferredUnitClass === t.unitClass) score += 40;
          score += (ranksBySlug.get(p.rankSlug)?.rankOrder ?? 0) * 5;
          return { pilot: p, score };
        })
        .filter((x): x is { pilot: typeof pilotCatalog.pilots[number]; score: number } => x !== null)
        .sort((a, b) => b.score - a.score);

      if (candidates.length > 0) {
        const chosen = candidates[0].pilot;
        nextSquads[t.sqId].pilotIds![t.sIdx] = chosen.pilotId;
        workingSlots.push({
          battalionIndex: t.b,
          squadSlot: t.q,
          shipIndex: t.sIdx,
          unitClass: t.unitClass,
          pilotId: chosen.pilotId,
        });
        filled++;
      }
    }

    setSquadsById(nextSquads);
    setErrorMsg(null);
    setStatusMsg(
      filled > 0
        ? `Auto-filled ${filled} pilot slot(s) (${commanderNationKey || 'roster'} priority). Click Save Commander to persist.`
        : 'All docked ship slots are already assigned or no eligible unique pilots remain (unassigned slots use DB Ensign defaults).'
    );
  }, [pilotCatalog, squadsById, commanderPilotSlots, units, commanderNationKey]);

  const handleClearCommanderPilots = useCallback(() => {
    setSquadsById((prev) => {
      const next: Record<number, SPASquadComp> = {};
      for (const id of ALL_SQUAD_IDS) {
        const sq = prev[id];
        if (sq) next[id] = { ...sq, pilotIds: [] };
      }
      return next;
    });
    setStatusMsg('Cleared pilot overrides — unassigned slots will hydrate from DB Ensign defaults.');
  }, []);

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

    if (!commanderPilotValidation.valid) {
      setErrorMsg(
        commanderPilotValidation.errors[0] ||
          'Fix invalid pilot assignments before saving this AI commander.'
      );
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
        portraitPath: cmdPortraitPath.trim(),
        portraitFraming: {
          scale: Number(cmdPortraitFraming.scale.toFixed(2)),
          offsetX: Math.round(cmdPortraitFraming.offsetX),
          offsetY: Math.round(cmdPortraitFraming.offsetY),
          flipX: Boolean(cmdPortraitFraming.flipX),
        },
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

  const getSquadFieldBindings = useCallback(
    ({ isFirstVisible }: { squadId: number; isFirstVisible: boolean }): FleetDockSquadBindings | undefined =>
      isFirstVisible
        ? {
            name: {
              fieldId: 'lore.squads.name',
              highlightClass: sqNameHighlight,
              helpTrigger: <ConfigHelpTrigger fieldKey="lore.squads.name" />,
            },
            formation: {
              fieldId: 'lore.squads.formation',
              highlightClass: sqFormHighlight,
              helpTrigger: <ConfigHelpTrigger fieldKey="lore.squads.formation" />,
            },
            doctrine: {
              fieldId: 'lore.squads.doctrine',
              highlightClass: sqDocHighlight,
              helpTrigger: <ConfigHelpTrigger fieldKey="lore.squads.doctrine" />,
            },
            units: {
              fieldId: 'lore.squads.units',
              highlightClass: sqUnitsHighlight,
            },
            leaderSlot: {
              fieldId: 'lore.squads.leaderSlot',
              highlightClass: sqLeaderHighlight,
            },
          }
        : undefined,
    [sqNameHighlight, sqFormHighlight, sqDocHighlight, sqUnitsHighlight, sqLeaderHighlight]
  );

  const renderSquadTopRightExtras = useCallback(
    ({ squadId, isFirstVisible }: { squadId: number; isFirstVisible: boolean }) => {
      const sqWeight = cmdProfile.squadWeights[squadId - 1] ?? 25;
      const sqCooldown = cmdProfile.squadCooldownsSec[squadId - 1] ?? 0;
      return (
        <>
          <div
            data-config-field={isFirstVisible ? 'lore.squadWeights' : undefined}
            title="Relative rotation priority weight (0 = only via Opening Sequence or Role Binding)"
            className={cn(
              'inline-flex items-center gap-1 px-1.5 h-6 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[9px] font-mono font-bold uppercase text-[var(--spa-text-secondary)] transition-all',
              isFirstVisible && sqWeightHighlight
            )}
          >
            <span className="text-[var(--spa-text-muted)]">WT</span>
            <input
              type="number"
              min={0}
              max={100}
              step={5}
              value={sqWeight}
              onChange={(e) => handleSetSquadWeight(squadId, Number(e.target.value) || 0)}
              aria-label={`Squad ${squadId} Weight`}
              className="w-9 bg-transparent text-[var(--spa-cyan)] text-right tabular-nums focus:outline-none"
            />
            {isFirstVisible && <ConfigHelpTrigger fieldKey="lore.squadWeights" />}
          </div>

          <div
            data-config-field={isFirstVisible ? 'lore.squadCooldownsSec' : undefined}
            title="Optional per-squad cooldown in seconds (0–60)"
            className={cn(
              'inline-flex items-center gap-1 px-1.5 h-6 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[9px] font-mono font-bold uppercase text-[var(--spa-text-secondary)] transition-all',
              isFirstVisible && sqCdHighlight
            )}
          >
            <span className="text-[var(--spa-text-muted)]">CD</span>
            <input
              type="number"
              min={0}
              max={60}
              step={1}
              value={sqCooldown}
              onChange={(e) => handleSetSquadCooldown(squadId, Number(e.target.value) || 0)}
              aria-label={`Squad ${squadId} Cooldown`}
              className="w-8 bg-transparent text-[var(--spa-amber)] text-right tabular-nums focus:outline-none"
            />
            <span className="text-[var(--spa-text-muted)]">s</span>
            {isFirstVisible && <ConfigHelpTrigger fieldKey="lore.squadCooldownsSec" />}
          </div>
        </>
      );
    },
    [
      cmdProfile.squadWeights,
      cmdProfile.squadCooldownsSec,
      sqWeightHighlight,
      sqCdHighlight,
      handleSetSquadWeight,
      handleSetSquadCooldown,
    ]
  );

  const [pilotEnlistTarget, setPilotEnlistTarget] = useState<PilotEnlistmentTarget | null>(null);

  const commanderPilotCatalog = useMemo<PlayerPilotCatalogResponse | null>(() => {
    if (!pilotCatalog) return null;
    return {
      ranks: pilotCatalog.ranks,
      doctrines: pilotCatalog.doctrines,
      ensignDefaultsByLayer: Object.fromEntries(
        pilotCatalog.doctrines.filter((d) => d.isEnsignDefault).map((d) => [d.brainLayer, d])
      ),
      skills: pilotCatalog.skills,
      perks: pilotCatalog.perks,
      pilots: pilotCatalog.pilots,
      evoEdges: pilotCatalog.evoEdges,
      factions: pilotCatalog.factions ?? snapshot.nations,
    };
  }, [pilotCatalog, snapshot.nations]);

  const commanderPilotValidation = useMemo(() => {
    if (!commanderPilotCatalog) {
      return {
        valid: true,
        errors: [] as string[],
        slotErrors: new Map<string, string>(),
        admiralCountByBattalion: { 1: 0, 2: 0 } as Record<number, number>,
        grandAdmiralCount: 0,
        assignedPilotIds: new Set<number>(),
      };
    }
    return validateFleetPilots(commanderPilotSlots, commanderPilotCatalog, units);
  }, [commanderPilotSlots, commanderPilotCatalog, units]);

  const commanderPilotDock = useMemo<FleetDockPilotContext | undefined>(() => {
    if (!commanderPilotCatalog) return undefined;
    return {
      catalog: commanderPilotCatalog,
      slotErrors: commanderPilotValidation.slotErrors,
      onOpenPilotEnlistment: (target) => setPilotEnlistTarget(target),
      onClearPilot: (sqId, shipIdx) => handleSetSquadShipPilot(sqId, shipIdx, 0),
    };
  }, [commanderPilotCatalog, commanderPilotValidation.slotErrors, handleSetSquadShipPilot]);

  const inputCls =
    'h-7 rounded-none px-2 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-mono text-[11px] tabular-nums';

  if (loading) {
    return (
      <div className="py-8 text-center text-xs font-mono text-[var(--spa-text-secondary)]">
        Loading Lore &amp; AI Naval Commanders...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {(errorMsg || statusMsg) && (
        <div className="flex items-center justify-end pb-2 border-b border-[var(--spa-border-dim)] text-[11px] font-mono break-words">
          {errorMsg && <span className="text-[var(--spa-danger)]">{errorMsg}</span>}
          {!errorMsg && statusMsg && <span className="text-[var(--spa-emerald)]">{statusMsg}</span>}
        </div>
      )}

      {/* SUB-TAB 1: AI NAVAL COMMANDER STUDIO */}
      {tab === 'commanders' && (
        <div className="flex flex-col gap-3.5">
          {/* Commander Selector Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="w-72">
              <TacticalSelect compact
                value={String(selectedCmdId)}
                options={commanderOptions}
                onValueChange={(val) => {
                  const id = Number(val);
                  const found = snapshot.commanders.find((c) => c.commanderId === id) || null;
                  hydrateCommanderDraft(found, snapshot);
                }}
                ariaLabel="Select AI Naval Commander"
                triggerClassName="border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)]"
              />
            </div>

            <LoreSwitchBox
              fieldId="lore.isEnabled"
              label="Enabled"
              labelClassName={cmdEnabled ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-text-muted)]'}
              checked={cmdEnabled}
              onCheckedChange={setCmdEnabled}
            />

            <div className="ml-auto flex items-center gap-1.5">
              {selectedCommander &&
                (cmdName !== selectedCommander.name ||
                  cmdCallsign !== selectedCommander.callsign ||
                  cmdBio !== selectedCommander.bio ||
                  cmdNavyId !== selectedCommander.navyId ||
                  cmdRankId !== selectedCommander.rankId ||
                  cmdEnabled !== selectedCommander.isEnabled ||
                  cmdProfile.deployTempo !== selectedCommander.deployProfile.deployTempo ||
                  cmdProfile.openingDoctrine !== selectedCommander.deployProfile.openingDoctrine ||
                  cmdProfile.squadRotation !== selectedCommander.deployProfile.squadRotation) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => hydrateCommanderDraft(selectedCommander, snapshot)}
                    className="h-7 rounded-none px-2.5 bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/55 text-amber-200 text-[10px] font-mono uppercase cursor-pointer"
                  >
                    <RotateCcw className="size-3" />
                    <span>Revert</span>
                  </Button>
                )}
              {selectedCmdId > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={handleDeleteCommander}
                  className="h-7 rounded-none px-2.5 bg-[var(--spa-danger)]/14 hover:bg-[var(--spa-danger)]/28 border-[var(--spa-danger)]/45 text-[var(--spa-danger)] text-[10px] font-display font-bold uppercase transition-colors duration-75 ease-linear cursor-pointer"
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
                className="h-7 rounded-none px-3.5 bg-[var(--spa-amber)] hover:bg-[var(--spa-amber-hot)] text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer"
              >
                <Save className="size-3.5" />
                <span>{busy ? 'Saving...' : 'Save Commander'}</span>
              </Button>
            </div>
          </div>

          {/* 5.1 Identity & Lore Assignment */}
          <div className="rounded-none bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-3 text-[10px]">
            <LoreFieldBox
              fieldId="lore.name"
              label="Commander Name"
              labelClassName="text-cyan-300"
              dirty={Boolean(selectedCommander && cmdName !== selectedCommander.name)}
              deltaLabel="MOD"
              onUndo={selectedCommander ? () => setCmdName(selectedCommander.name) : undefined}
            >
              <Input
                type="text"
                value={cmdName}
                onChange={(e) => setCmdName(e.target.value)}
                placeholder="e.g. Vexara Solis"
                className={cn(
                  inputCls,
                  'font-sans text-white font-semibold',
                  selectedCommander && cmdName !== selectedCommander.name && 'border-amber-400/80 text-amber-200'
                )}
              />
            </LoreFieldBox>

            <LoreFieldBox
              fieldId="lore.callsign"
              label="Callsign"
              dirty={Boolean(selectedCommander && cmdCallsign !== selectedCommander.callsign)}
              deltaLabel="MOD"
              onUndo={selectedCommander ? () => setCmdCallsign(selectedCommander.callsign) : undefined}
            >
              <Input
                type="text"
                value={cmdCallsign}
                onChange={(e) => setCmdCallsign(e.target.value)}
                placeholder="e.g. Iron Tide"
                className={cn(
                  inputCls,
                  'font-sans',
                  selectedCommander && cmdCallsign !== selectedCommander.callsign && 'border-amber-400/80 text-amber-200'
                )}
              />
            </LoreFieldBox>

            <LoreFieldBox
              fieldId="lore.navyId"
              label="Navy"
              labelClassName="text-amber-300"
              dirty={Boolean(selectedCommander && cmdNavyId !== selectedCommander.navyId)}
              deltaLabel="MOD"
              onUndo={selectedCommander ? () => setCmdNavyId(selectedCommander.navyId) : undefined}
            >
              <TacticalSelect compact
                dirty={Boolean(selectedCommander && cmdNavyId !== selectedCommander.navyId)}
                value={String(cmdNavyId)}
                options={navyOptions}
                onValueChange={(val) => setCmdNavyId(Number(val))}
                ariaLabel="Commander Navy"
                placeholder="Select navy..."
                triggerClassName="border-amber-400/35 text-amber-100"
              />
            </LoreFieldBox>

            <LoreFieldBox
              fieldId="lore.rankId"
              label="Naval Rank"
              labelClassName="text-sky-300"
              dirty={Boolean(selectedCommander && cmdRankId !== selectedCommander.rankId)}
              deltaLabel="MOD"
              onUndo={selectedCommander ? () => setCmdRankId(selectedCommander.rankId) : undefined}
            >
              <TacticalSelect compact
                dirty={Boolean(selectedCommander && cmdRankId !== selectedCommander.rankId)}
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

            <LoreFieldBox
              fieldId="lore.portraitPath"
              label="Commander Portrait & Framing (Lore / Arena Roster)"
              labelClassName="text-emerald-300"
              className="sm:col-span-4 pt-2 border-t border-white/[0.08]"
            >
              <div className="rounded-none border border-[var(--spa-emerald)]/30 bg-[var(--spa-surface-well)] p-3 flex flex-col sm:flex-row items-start gap-4">
                {/* Interactive Main Portrait Frame (Click or Drop directly to upload / replace) */}
                <div className="flex flex-col items-center gap-1 shrink-0">
                  <PortraitUploadFrame
                    imagePath={cmdPortraitPath}
                    framing={cmdPortraitFraming}
                    alt={cmdName || 'Commander portrait'}
                    tags={portraitUploadTags}
                    emptyLabel="Upload Portrait"
                    emptySublabel="Click or Drop"
                    className="w-28 h-36"
                    onUploaded={(asset) => {
                      setCmdPortraitPath(asset.filePath);
                      setStatusMsg(
                        `Uploaded portrait "${asset.label}" — click Save Commander to persist.`
                      );
                      setErrorMsg(null);
                      refreshStudioMedia();
                    }}
                    onError={(msg) => setErrorMsg(msg)}
                  />
                  <span className="font-mono text-[9px] uppercase text-slate-400">
                    Click / Drop Frame
                  </span>
                </div>

                {/* Path Actions + Live Main Portrait Framing Controls */}
                <div className="flex-1 min-w-0 w-full flex flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Input
                      type="text"
                      value={cmdPortraitPath}
                      onChange={(e) => setCmdPortraitPath(e.target.value)}
                      placeholder="/assets/narrative/portraits/... (click or drop on frame to upload)"
                      className={cn(inputCls, 'flex-1 min-w-[200px]')}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPortraitPickerOpen(true)}
                      className="h-7 rounded-none px-2.5 bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-200 font-display text-[10px] font-bold uppercase tracking-wider cursor-pointer shrink-0"
                    >
                      <FolderOpen className="size-3" />
                      <span>Library</span>
                    </Button>
                    {cmdPortraitPath && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => setCmdPortraitPath('')}
                        aria-label="Clear commander portrait"
                        className="h-7 rounded-none px-2 bg-white/5 hover:bg-rose-500/20 border-white/15 hover:border-rose-400/45 text-slate-300 hover:text-rose-200 font-mono text-[10px] uppercase cursor-pointer shrink-0"
                      >
                        <X className="size-3" />
                        <span>Clear</span>
                      </Button>
                    )}
                  </div>

                  {/* Main Portrait Framing Sliders */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[10px] font-mono text-slate-300">
                        <span>Scale (Zoom)</span>
                        <span className="text-emerald-300 tabular-nums">
                          {cmdPortraitFraming.scale.toFixed(2)}x
                        </span>
                      </div>
                      <Slider
                        min={50}
                        max={300}
                        step={5}
                        value={[Math.round(cmdPortraitFraming.scale * 100)]}
                        onValueChange={(val) => {
                          const n = Array.isArray(val) ? val[0] : val;
                          setCmdPortraitFraming((prev) => ({ ...prev, scale: n / 100 }));
                        }}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[10px] font-mono text-slate-300">
                        <span>X Offset</span>
                        <span className="text-emerald-300 tabular-nums">
                          {Math.round(cmdPortraitFraming.offsetX)}%
                        </span>
                      </div>
                      <Slider
                        min={-100}
                        max={100}
                        step={1}
                        value={[Math.round(cmdPortraitFraming.offsetX)]}
                        onValueChange={(val) => {
                          const n = Array.isArray(val) ? val[0] : val;
                          setCmdPortraitFraming((prev) => ({ ...prev, offsetX: n }));
                        }}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[10px] font-mono text-slate-300">
                        <span>Y Offset</span>
                        <span className="text-emerald-300 tabular-nums">
                          {Math.round(cmdPortraitFraming.offsetY)}%
                        </span>
                      </div>
                      <Slider
                        min={-100}
                        max={100}
                        step={1}
                        value={[Math.round(cmdPortraitFraming.offsetY)]}
                        onValueChange={(val) => {
                          const n = Array.isArray(val) ? val[0] : val;
                          setCmdPortraitFraming((prev) => ({ ...prev, offsetY: n }));
                        }}
                      />
                    </div>
                  </div>

                  {/* Framing Quick Actions & Presets */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        setCmdPortraitFraming((prev) => ({ ...prev, flipX: !prev.flipX }))
                      }
                      className={cn(
                        'rounded-none font-mono text-[10px] font-bold uppercase cursor-pointer',
                        cmdPortraitFraming.flipX
                          ? 'bg-amber-400/20 border-amber-400/65 text-amber-200 hover:bg-amber-400/30'
                          : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                      )}
                    >
                      <FlipHorizontal2 className="size-3" />
                      <span>Flip {cmdPortraitFraming.flipX ? 'ON' : 'OFF'}</span>
                    </Button>

                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        setCmdPortraitFraming((prev) => ({
                          ...prev,
                          scale: 1.9,
                          offsetX: 0,
                          offsetY: 34,
                        }))
                      }
                      className="rounded-none bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200 font-mono text-[10px] cursor-pointer"
                    >
                      Headshot
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        setCmdPortraitFraming((prev) => ({
                          ...prev,
                          scale: 1.35,
                          offsetX: 0,
                          offsetY: 16,
                        }))
                      }
                      className="rounded-none bg-white/5 hover:bg-white/10 border-white/15 text-slate-200 font-mono text-[10px] cursor-pointer"
                    >
                      Chest Bust
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        setCmdPortraitFraming((prev) => ({
                          ...prev,
                          scale: 1.15,
                          offsetX: 0,
                          offsetY: 8,
                        }))
                      }
                      className="rounded-none bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200 font-mono text-[10px] cursor-pointer"
                    >
                      3/4 Standing
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setCmdPortraitFraming(defaultSpriteFraming(false))}
                      className="rounded-none bg-white/5 hover:bg-white/10 border-white/15 text-slate-400 font-mono text-[10px] cursor-pointer"
                    >
                      <RotateCcw className="size-3" />
                      <span>Reset</span>
                    </Button>
                    <span className="ml-auto text-[10px] font-mono text-slate-400">
                      Click <span className="text-amber-300 font-bold">Save Commander</span> to
                      persist portrait &amp; framing.
                    </span>
                  </div>
                </div>
              </div>
            </LoreFieldBox>

            <CommanderNarrativeSection
              commander={selectedCommander}
              campaignSnapshot={campaignSnapshot}
              campaignLoading={campaignLoading}
              campaignError={campaignError}
              media={studioMedia}
              nations={snapshot.nations}
              onCampaignSnapshotUpdated={setCampaignSnapshot}
              onMediaRefresh={refreshStudioMedia}
            />
          </div>

          {/* 5.2 AI Strategic Deploy Profile (Squad-Only) */}
          <div className="rounded-none bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] p-3.5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
              <span className="text-[11px] font-display font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                AI Strategic Deploy Profile (Squad-Only Macro Brain)
              </span>
              <span className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                All actions deploy configured squads from Battalions I &amp; II (1–8)
              </span>
            </div>

            {/* Row 1: Core Tempo, Opening, Rotation & Economy Pacing */}
            <div className="flex flex-wrap items-end gap-3 text-[10px]">
              <LoreFieldBox
                fieldId="lore.deployTempo"
                label="Deploy Tempo"
                className="w-36"
                dirty={Boolean(selectedCommander && cmdProfile.deployTempo !== selectedCommander.deployProfile.deployTempo)}
                deltaLabel="MOD"
                onUndo={selectedCommander ? () => setCmdProfile((p) => ({ ...p, deployTempo: selectedCommander.deployProfile.deployTempo })) : undefined}
              >
                <TacticalSelect compact
                  dirty={Boolean(selectedCommander && cmdProfile.deployTempo !== selectedCommander.deployProfile.deployTempo)}
                  value={cmdProfile.deployTempo}
                  options={TEMPO_OPTIONS}
                  onValueChange={(val) =>
                    setCmdProfile((p) => ({ ...p, deployTempo: val as AIDeployTempo }))
                  }
                  ariaLabel="AI Deploy Tempo"
                  triggerClassName="border-cyan-400/30"
                />
              </LoreFieldBox>

              <LoreFieldBox
                fieldId="lore.openingDoctrine"
                label="Opening Style"
                className="w-36"
                dirty={Boolean(selectedCommander && cmdProfile.openingDoctrine !== selectedCommander.deployProfile.openingDoctrine)}
                deltaLabel="MOD"
                onUndo={selectedCommander ? () => setCmdProfile((p) => ({ ...p, openingDoctrine: selectedCommander.deployProfile.openingDoctrine })) : undefined}
              >
                <TacticalSelect compact
                  dirty={Boolean(selectedCommander && cmdProfile.openingDoctrine !== selectedCommander.deployProfile.openingDoctrine)}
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
                <TacticalSelect compact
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
                <TacticalSelect compact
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
                <TacticalSelect compact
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
                <TacticalSelect compact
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
                <TacticalSelect compact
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

              <div className="flex flex-wrap items-center gap-1.5 min-h-[28px] px-2 py-1 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
                {cmdProfile.openingSequence.length === 0 ? (
                  <span className="text-[var(--spa-text-muted)] italic">
                    No scripted opening — commander starts immediately with reactive mid-game logic.
                  </span>
                ) : (
                  cmdProfile.openingSequence.map((sqId, idx) => {
                    const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                    return (
                      <React.Fragment key={`${sqId}-${idx}`}>
                        {idx > 0 && <span className="text-[var(--spa-text-muted)]">→</span>}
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
          <div className="p-3.5 bg-[var(--spa-surface-bulkhead)] rounded-none border border-[var(--spa-cyan)]/35 flex flex-col gap-3 text-[10px] font-mono">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
              <div>
                <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                  Flagship Battle · Nav Telemetry Triggers (HOLD / ADVANCE / SUPPORT / EVADE)
                </div>
                <div className="text-[9px] text-[var(--spa-text-secondary)] mt-0.5">
                  Priority order: EVADE (immediate survival) → SUPPORT (harvesters/escorts) →
                  ADVANCE (offense) → HOLD Guard → Default Stance.
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[9px] text-[var(--spa-text-muted)] uppercase mr-1">Preset:</span>
                {Object.entries(AI_FLAGSHIP_NAV_ARCHETYPES).map(([key, item]) => (
                  <Button
                    key={key}
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => setCmdFlagshipNav({ ...item.config })}
                    className="h-6 rounded-none px-2 bg-[var(--spa-cyan)]/12 hover:bg-[var(--spa-cyan)]/25 border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase transition-colors duration-75 ease-linear cursor-pointer"
                  >
                    {item.label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Row 1: Default Stance, Nav Eval Cadence, Min Hold Hysteresis, HOLD Guard */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
              <LoreFieldBox fieldId="nav.defaultStance" label="Default Stance">
                <TacticalSelect compact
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

          {/* 5.4 AI Commander Fleet Docking Bays (Global FleetDockCard + Hybrid Pilot Auto-Fill) */}
          <FleetDockCard
            units={units}
            squadCostMultiplier={squadCostMultiplier}
            squadsById={squadsById}
            onUpdateSquad={handleUpdateSquad}
            deployableUnits={deployableUnits}
            resetKey={selectedCmdId}
            headerRight={
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-mono text-slate-400">
                  Pilots: {commanderPilotSlots.length} assigned
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAutoFillCommanderPilots}
                  className="h-6 px-2 text-[10px] font-mono border-cyan-500/50 text-cyan-200 hover:bg-cyan-950/40"
                >
                  <Sparkles className="size-3 mr-1" />
                  Auto-Fill Pilots ({commanderNationKey || 'Roster'})
                </Button>
                {commanderPilotSlots.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleClearCommanderPilots}
                    className="h-6 px-2 text-[10px] font-mono text-slate-400 hover:text-red-300"
                  >
                    Clear Pilots
                  </Button>
                )}
              </div>
            }
            getSquadFieldBindings={getSquadFieldBindings}
            renderSquadTopRightExtras={renderSquadTopRightExtras}
            pilotDock={commanderPilotDock}
          />

          <PilotEnlistmentModal
            target={pilotEnlistTarget}
            currentAssignedPilotId={
              pilotEnlistTarget
                ? squadsById[pilotEnlistTarget.squadId]?.pilotIds?.[pilotEnlistTarget.shipIndex] ?? 0
                : 0
            }
            catalog={commanderPilotCatalog}
            units={units}
            activePilotSlots={commanderPilotSlots}
            onAssign={(t, pilotId) => {
              handleSetSquadShipPilot(t.squadId, t.shipIndex, pilotId);
              setPilotEnlistTarget(null);
            }}
            onRevertToDrone={(t) => handleSetSquadShipPilot(t.squadId, t.shipIndex, 0)}
            onClose={() => setPilotEnlistTarget(null)}
          />
        </div>
      )}

      {/* SUB-TAB 2: CONVERGED CCG PILOT LIBRARY, KIT BUILDER, EVO TREES & CATALOGS */}
      {tab === 'pilots' && (
        <SPAPilotCreatorPanel
          activeSubTab={activePilotSubTab}
          loreNations={snapshot.nations}
          onCatalogChanged={setPilotCatalog}
        />
      )}

      {/* SUB-TAB 3: CANON LORE HIERARCHY */}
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
      <MediaPickerModal
        open={portraitPickerOpen}
        initialCategory="portrait"
        title="Select or Upload Commander Portrait"
        currentValue={cmdPortraitPath}
        onSelect={(asset) => {
          setCmdPortraitPath(asset.filePath);
          setStatusMsg(`Assigned portrait "${asset.label}" — click Save Commander to persist.`);
          setErrorMsg(null);
        }}
        onClose={() => setPortraitPickerOpen(false)}
      />
    </div>
  );
};
