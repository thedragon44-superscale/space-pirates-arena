// src/components/admin/SpacePiratesArenaLoreAIEditor.tsx
// Toonami Broadcast Deck AI Naval Commander Studio & Canon Lore Hierarchy orchestrator.
// 5 top-level TacticalTabBar dossier tabs (Identity & Portrait | Expressions & Framing |
// Telemetry Barks | AI Deploy & Nav | Fleet Dock), full dirty/undo across all 30+ fields,
// TacticalNumberInput WT/CD, WorkbenchCommitBar & Tier 1/2 confirmations.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  Cpu,
  FolderOpen,
  Image as ImageIcon,
  Radio,
  Sparkles,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { useWorkspaceDirty } from '../../config/shellStore';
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
import { TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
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
import {
  AdminConfirmDialog,
  DeckButton,
  InlineConfirmArm,
  SpriteFramingDeck,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from './ui';

export interface SpacePiratesArenaLoreAIEditorProps {
  units: Record<string, SPAUnitConfig>;
  squadCostMultiplier: number;
  activeSection: LoreAISubTab;
  onSectionChange: (section: LoreAISubTab) => void;
  activePilotSubTab: PilotCreatorSubTab;
  onChanged?: () => void;
}

type CommanderDossierTab = 'identity' | 'expressions' | 'barks' | 'ai-brain' | 'fleet-dock';

interface CommanderDraft {
  commanderId: number;
  name: string;
  callsign: string;
  bio: string;
  portraitPath: string;
  portraitFraming: SpriteFraming;
  navyId: number;
  rankId: number;
  isEnabled: boolean;
  deployProfile: AIDeployProfile;
  flagshipNavConfig: AIFlagshipNavConfig;
  squadsById: Record<number, SPASquadComp>;
}

const LORE_HIERARCHY_FIELDS = new Set([
  'lore.planets',
  'lore.nations',
  'lore.navies',
  'lore.ranks',
]);

const FLEET_DOCK_FIELDS = new Set([
  'lore.squads.name',
  'lore.squads.formation',
  'lore.squads.doctrine',
  'lore.squads.units',
  'lore.squads.leaderSlot',
  'lore.squadWeights',
  'lore.squadCooldownsSec',
]);

const IDENTITY_FIELDS = new Set([
  'lore.isEnabled',
  'lore.name',
  'lore.callsign',
  'lore.navyId',
  'lore.rankId',
  'lore.bio',
  'lore.portraitPath',
]);

const TEMPO_OPTIONS = [
  { value: 'adaptive', label: 'Adaptive', colorDot: '#00e5ff' },
  { value: 'swarm_stream', label: 'Swarm Stream', colorDot: '#00ff88' },
  { value: 'wave_hoarder', label: 'Wave Hoarder', colorDot: '#ffaa00' },
];

const OPENING_OPTIONS = [
  { value: 'balanced', label: 'Balanced', colorDot: '#00e5ff' },
  { value: 'eco_boom', label: 'Eco Boom', colorDot: '#00ff88' },
  { value: 'early_raider', label: 'Early Raider', colorDot: '#ff3355' },
];

const ROTATION_OPTIONS = [
  { value: 'situational', label: 'Situational', colorDot: '#00e5ff' },
  { value: 'sequential', label: 'Sequential', colorDot: '#ffaa00' },
  { value: 'weighted_random', label: 'Weighted Random', colorDot: '#ff2e97' },
];

const NAV_STANCE_SEGMENTS: ReadonlyArray<{
  value: AIFlagshipNavStance;
  label: string;
}> = [
  { value: 'hold', label: 'HOLD' },
  { value: 'advance', label: 'ADVANCE' },
  { value: 'support', label: 'SUPPORT' },
  { value: 'evade', label: 'EVADE' },
];

function buildCommanderDraft(cmd: SPAAICommander | null, snap: LoreAISnapshot): CommanderDraft {
  if (!cmd) {
    return {
      commanderId: 0,
      name: '',
      callsign: '',
      bio: '',
      portraitPath: '',
      portraitFraming: defaultSpriteFraming(false),
      navyId: snap.navies[0]?.navyId || 0,
      rankId: snap.ranks[0]?.rankId || 0,
      isEnabled: true,
      deployProfile: defaultAIDeployProfile(),
      flagshipNavConfig: defaultAIFlagshipNavConfig(),
      squadsById: buildSquadsMap(),
    };
  }
  return {
    commanderId: cmd.commanderId,
    name: cmd.name,
    callsign: cmd.callsign || '',
    bio: cmd.bio || '',
    portraitPath: cmd.portraitPath || '',
    portraitFraming: mergeSpriteFraming(defaultSpriteFraming(false), cmd.portraitFraming),
    navyId: cmd.navyId,
    rankId: cmd.rankId,
    isEnabled: cmd.isEnabled,
    deployProfile: normalizeAIDeployProfile(cmd.deployProfile),
    flagshipNavConfig: normalizeAIFlagshipNavConfig(cmd.flagshipNavConfig),
    squadsById: buildSquadsMap(cmd.squads),
  };
}

function countCommanderChanges(draft: CommanderDraft, baseline: CommanderDraft | null): number {
  if (!baseline) {
    return draft.name.trim() || draft.callsign.trim() || draft.bio.trim() ? 1 : 0;
  }
  let count = 0;
  if (draft.name !== baseline.name) count++;
  if (draft.callsign !== baseline.callsign) count++;
  if (draft.bio !== baseline.bio) count++;
  if (draft.portraitPath !== baseline.portraitPath) count++;
  if (JSON.stringify(draft.portraitFraming) !== JSON.stringify(baseline.portraitFraming)) count++;
  if (draft.navyId !== baseline.navyId) count++;
  if (draft.rankId !== baseline.rankId) count++;
  if (draft.isEnabled !== baseline.isEnabled) count++;
  for (const k of Object.keys(draft.deployProfile) as Array<keyof AIDeployProfile>) {
    if (JSON.stringify(draft.deployProfile[k]) !== JSON.stringify(baseline.deployProfile[k])) {
      count++;
    }
  }
  for (const k of Object.keys(draft.flagshipNavConfig) as Array<keyof AIFlagshipNavConfig>) {
    if (draft.flagshipNavConfig[k] !== baseline.flagshipNavConfig[k]) {
      count++;
    }
  }
  if (JSON.stringify(draft.squadsById) !== JSON.stringify(baseline.squadsById)) count++;
  return count;
}

export const SpacePiratesArenaLoreAIEditor: React.FC<SpacePiratesArenaLoreAIEditorProps> = ({
  units,
  squadCostMultiplier,
  activeSection,
  onSectionChange,
  activePilotSubTab,
  onChanged,
}) => {
  const tab = activeSection;
  const [dossierTab, setDossierTab] = useState<CommanderDossierTab>('identity');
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

  const draftStack = useUndoStack<CommanderDraft>(
    buildCommanderDraft(null, { planets: [], nations: [], navies: [], ranks: [], commanders: [] })
  );
  const draft = draftStack.state;

  const [portraitPickerOpen, setPortraitPickerOpen] = useState<boolean>(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [pendingSelectCmdId, setPendingSelectCmdId] = useState<number | null>(null);
  const [pilotCatalog, setPilotCatalog] = useState<PilotAdminCatalogResponse | null>(null);
  const [pilotEnlistTarget, setPilotEnlistTarget] = useState<PilotEnlistmentTarget | null>(null);

  useEffect(() => {
    fetchAdminPilotCatalog()
      .then((cat) => setPilotCatalog(cat))
      .catch(() => {});
  }, []);

  // Search Engine Highlight subscriptions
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

  // Auto-switch section + dossier tab & scroll on Ctrl+K Search Jump
  useEffect(() => {
    if (!highlightedFieldId || infoModalOpen) return;
    if (LORE_HIERARCHY_FIELDS.has(highlightedFieldId)) {
      if (tab !== 'lore') onSectionChange('lore');
    } else if (highlightedFieldId.startsWith('lore.') || highlightedFieldId.startsWith('nav.')) {
      if (tab !== 'commanders') onSectionChange('commanders');
      if (FLEET_DOCK_FIELDS.has(highlightedFieldId)) {
        setDossierTab('fleet-dock');
      } else if (IDENTITY_FIELDS.has(highlightedFieldId)) {
        setDossierTab('identity');
      } else {
        setDossierTab('ai-brain');
      }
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
      draftStack.reset(buildCommanderDraft(cmd, snap));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  useEffect(() => {
    loadSnapshot();
  }, [loadSnapshot]);

  const selectedCommander = useMemo<SPAAICommander | null>(() => {
    if (draft.commanderId <= 0) return null;
    return snapshot.commanders.find((c) => c.commanderId === draft.commanderId) || null;
  }, [snapshot.commanders, draft.commanderId]);

  const savedBaseline = useMemo<CommanderDraft | null>(
    () => (selectedCommander ? buildCommanderDraft(selectedCommander, snapshot) : null),
    [selectedCommander, snapshot]
  );

  const dirtyFieldCount = useMemo(
    () => countCommanderChanges(draft, savedBaseline),
    [draft, savedBaseline]
  );

  useWorkspaceDirty('lore-ai', tab === 'commanders' ? dirtyFieldCount : 0);

  const updateDraft = useCallback(
    (updater: (prev: CommanderDraft) => CommanderDraft) => {
      draftStack.push(updater);
      setStatusMsg(null);
    },
    [draftStack]
  );

  const patchProfile = useCallback(
    (patch: Partial<AIDeployProfile>) => {
      updateDraft((prev) => ({ ...prev, deployProfile: { ...prev.deployProfile, ...patch } }));
    },
    [updateDraft]
  );

  const patchNav = useCallback(
    (patch: Partial<AIFlagshipNavConfig>) => {
      updateDraft((prev) => ({
        ...prev,
        flagshipNavConfig: { ...prev.flagshipNavConfig, ...patch },
      }));
    },
    [updateDraft]
  );

  const pDirty = <K extends keyof AIDeployProfile>(key: K): boolean =>
    Boolean(
      savedBaseline &&
        JSON.stringify(draft.deployProfile[key]) !== JSON.stringify(savedBaseline.deployProfile[key])
    );

  const nDirty = <K extends keyof AIFlagshipNavConfig>(key: K): boolean =>
    Boolean(
      savedBaseline && draft.flagshipNavConfig[key] !== savedBaseline.flagshipNavConfig[key]
    );

  const fmtDelta = (a: number | undefined, b: number | undefined): string => `${a ?? 0}→${b ?? 0}`;

  // Counts for dossier tab badges
  const linkedExprCount = useMemo(() => {
    if (!selectedCommander || !campaignSnapshot) return 0;
    const norm = selectedCommander.name.trim().toLowerCase();
    const slug = norm.replace(/\s+/g, '_');
    const ch =
      campaignSnapshot.characters.find((c) => c.slug.trim().toLowerCase() === slug) ||
      campaignSnapshot.characters.find((c) => c.name.toLowerCase().includes(norm));
    return Array.isArray(ch?.expressions) ? ch.expressions.length : 0;
  }, [selectedCommander, campaignSnapshot]);

  const linkedBarkCount = useMemo(() => {
    if (!selectedCommander || !campaignSnapshot) return 0;
    return campaignSnapshot.barks.filter((b) => b.commanderId === selectedCommander.commanderId)
      .length;
  }, [selectedCommander, campaignSnapshot]);

  const dockedSquadCount = useMemo(
    () => ALL_SQUAD_IDS.filter((id) => (draft.squadsById[id]?.units.length ?? 0) > 0).length,
    [draft.squadsById]
  );

  const dossierTabItems = useMemo<TacticalTabItem<CommanderDossierTab>[]>(
    () => [
      {
        id: 'identity',
        label: 'Identity & Portrait',
        icon: <UserCheck className="size-3.5" />,
        accent: 'cyan',
      },
      {
        id: 'expressions',
        label: 'Expressions & Framing',
        icon: <ImageIcon className="size-3.5" />,
        badge: linkedExprCount,
        accent: 'emerald',
      },
      {
        id: 'barks',
        label: 'Telemetry Barks',
        icon: <Radio className="size-3.5" />,
        badge: linkedBarkCount,
        accent: 'amber',
      },
      {
        id: 'ai-brain',
        label: 'AI Deploy & Nav',
        icon: <Cpu className="size-3.5" />,
        accent: 'cyan',
      },
      {
        id: 'fleet-dock',
        label: 'Fleet Dock',
        icon: <Anchor className="size-3.5" />,
        badge: `${dockedSquadCount}/8`,
        accent: 'magenta',
      },
    ],
    [linkedExprCount, linkedBarkCount, dockedSquadCount]
  );

  const portraitUploadTags = useMemo(() => {
    const tags: string[] = ['commander'];
    const slug = draft.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '');
    if (slug) tags.push(slug);
    return tags;
  }, [draft.name]);

  const commanderOptions = useMemo(() => {
    const opts = [{ value: '0', label: '+ New AI Naval Commander', colorDot: '#00ff88' }];
    for (const c of snapshot.commanders) {
      const prefix = c.rankAbbr ? `${c.rankAbbr} ` : '';
      opts.push({
        value: String(c.commanderId),
        label: `${prefix}${c.name}${c.isEnabled ? '' : ' (Disabled)'}`,
        colorDot: c.navyAccentColor || '#00e5ff',
      });
    }
    return opts;
  }, [snapshot.commanders]);

  const navyOptions = useMemo(
    () =>
      snapshot.navies.map((n) => ({
        value: String(n.navyId),
        label: n.name,
        colorDot: n.accentColor || '#ffaa00',
      })),
    [snapshot.navies]
  );

  const rankOptions = useMemo(
    () =>
      snapshot.ranks.map((r) => ({
        value: String(r.rankId),
        label: `${r.title} (${r.abbreviation})`,
      })),
    [snapshot.ranks]
  );

  const roleSquadOptions = useMemo(() => {
    const opts = [{ value: '0', label: 'Auto (By Role)', colorDot: '#7b8799' }];
    for (const id of ALL_SQUAD_IDS) {
      const sq = draft.squadsById[id];
      const count = sq?.units.length ?? 0;
      const col = SQUAD_COLORS[id] || SQUAD_COLORS[0];
      opts.push({
        value: String(id),
        label: `[${id}] ${sq?.name || `Squad ${id}`}${count > 0 ? ` (${count})` : ' · Empty'}`,
        colorDot: col.hex,
      });
    }
    return opts;
  }, [draft.squadsById]);

  const handleSetSquadWeight = useCallback(
    (sqId: number, weight: number) => {
      const clamped = Math.max(0, Math.min(100, Math.floor(weight)));
      updateDraft((prev) => {
        const next = [...prev.deployProfile.squadWeights];
        next[sqId - 1] = clamped;
        return { ...prev, deployProfile: { ...prev.deployProfile, squadWeights: next } };
      });
    },
    [updateDraft]
  );

  const handleSetSquadCooldown = useCallback(
    (sqId: number, cdSec: number) => {
      const clamped = Math.max(0, Math.min(60, cdSec));
      updateDraft((prev) => {
        const next = [...prev.deployProfile.squadCooldownsSec];
        next[sqId - 1] = clamped;
        return { ...prev, deployProfile: { ...prev.deployProfile, squadCooldownsSec: next } };
      });
    },
    [updateDraft]
  );

  const handleAppendOpeningSquad = (sqId: number) => {
    updateDraft((prev) => {
      if (prev.deployProfile.openingSequence.length >= 6) return prev;
      return {
        ...prev,
        deployProfile: {
          ...prev.deployProfile,
          openingSequence: [...prev.deployProfile.openingSequence, sqId],
        },
      };
    });
  };

  const handleRemoveOpeningStep = (idx: number) => {
    updateDraft((prev) => ({
      ...prev,
      deployProfile: {
        ...prev.deployProfile,
        openingSequence: prev.deployProfile.openingSequence.filter((_, i) => i !== idx),
      },
    }));
  };

  const handleUpdateSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      updateDraft((prev) => {
        const sq = prev.squadsById[squadId];
        if (!sq) return prev;
        const nextSq = updater(sq);
        if (nextSq === sq) return prev;
        const nextPilotIds = Array.from({ length: nextSq.units.length }, (_, idx) => {
          const pid = nextSq.pilotIds?.[idx] ?? 0;
          if (!pid || !pilotCatalog) return pid;
          const unitCfg = units[nextSq.units[idx]];
          const pilot = pilotCatalog.pilots.find((p) => p.pilotId === pid);
          const rank = pilot
            ? pilotCatalog.ranks.find((r) => r.rankSlug === pilot.rankSlug)
            : undefined;
          if (unitCfg?.isCommandShip && rank && !rank.canPilotCommandShip) {
            return 0;
          }
          return pid;
        });
        return {
          ...prev,
          squadsById: {
            ...prev.squadsById,
            [squadId]: { ...nextSq, pilotIds: nextPilotIds },
          },
        };
      });
    },
    [pilotCatalog, units, updateDraft]
  );

  const commanderPilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
    const out: PlayerFleetPilotSlot[] = [];
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = draft.squadsById[sqId];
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
  }, [draft.squadsById]);

  const commanderNationKey = useMemo(() => {
    const navy = snapshot.navies.find((n) => n.navyId === draft.navyId);
    const nation = navy ? snapshot.nations.find((nt) => nt.nationId === navy.nationId) : undefined;
    return nation?.nationKey ?? '';
  }, [snapshot.navies, snapshot.nations, draft.navyId]);

  const handleSetSquadShipPilot = useCallback(
    (sqId: number, shipIdx: number, pilotId: number) => {
      updateDraft((prev) => {
        const sq = prev.squadsById[sqId];
        if (!sq || shipIdx < 0 || shipIdx >= sq.units.length) return prev;
        const nextPids = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
        nextPids[shipIdx] = pilotId;
        return {
          ...prev,
          squadsById: { ...prev.squadsById, [sqId]: { ...sq, pilotIds: nextPids } },
        };
      });
    },
    [updateDraft]
  );

  const handleAutoFillCommanderPilots = useCallback(() => {
    if (!pilotCatalog || pilotCatalog.pilots.length === 0) {
      setErrorMsg(
        'No pilots found in Pilot Library yet — create pilots in the Pilot Library & Creator tab first.'
      );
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
      const sq = draft.squadsById[id];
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

    const targets: Array<{
      sqId: number;
      b: number;
      q: number;
      sIdx: number;
      unitClass: string;
      isCmd: boolean;
    }> = [];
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
        .filter(
          (x): x is { pilot: typeof pilotCatalog.pilots[number]; score: number } => x !== null
        )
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

    updateDraft((prev) => ({ ...prev, squadsById: nextSquads }));
    setErrorMsg(null);
    setStatusMsg(
      filled > 0
        ? `Auto-filled ${filled} pilot slot(s) (${commanderNationKey || 'roster'} priority). Commit to persist.`
        : 'All docked ship slots are already assigned or no eligible unique pilots remain.'
    );
  }, [pilotCatalog, draft.squadsById, commanderPilotSlots, units, commanderNationKey, updateDraft]);

  const handleClearCommanderPilots = useCallback(() => {
    updateDraft((prev) => {
      const next: Record<number, SPASquadComp> = {};
      for (const id of ALL_SQUAD_IDS) {
        const sq = prev.squadsById[id];
        if (sq) next[id] = { ...sq, pilotIds: [] };
      }
      return { ...prev, squadsById: next };
    });
    setStatusMsg('Cleared pilot overrides — unassigned slots will hydrate from DB Ensign defaults.');
  }, [updateDraft]);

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

  const handleSaveCommander = async (): Promise<boolean> => {
    if (!draft.name.trim()) {
      setErrorMsg('Commander name is required.');
      return false;
    }
    if (draft.navyId <= 0 || draft.rankId <= 0) {
      setErrorMsg(
        'Select both a Navy and a Naval Rank (create them in the Canon Lore Hierarchy tab first if empty).'
      );
      return false;
    }

    const validSquads = ALL_SQUAD_IDS.map((id) => draft.squadsById[id])
      .filter((sq): sq is SPASquadComp => !!sq && sq.units.length >= 1)
      .map((sq) => ({
        ...sq,
        id: sq.id,
        name: sq.name.trim() || `Squad ${sq.id}`,
      }));

    if (validSquads.length === 0) {
      setErrorMsg('Dock at least 1 squad (1–5 ships) in the Fleet Dock tab for this AI commander.');
      return false;
    }

    if (!commanderPilotValidation.valid) {
      setErrorMsg(
        commanderPilotValidation.errors[0] ||
          'Fix invalid pilot assignments before saving this AI commander.'
      );
      return false;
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
        commanderId: draft.commanderId > 0 ? draft.commanderId : undefined,
        navyId: draft.navyId,
        rankId: draft.rankId,
        name: draft.name.trim(),
        callsign: draft.callsign.trim(),
        bio: draft.bio.trim(),
        portraitPath: draft.portraitPath.trim(),
        portraitFraming: {
          scale: Number(draft.portraitFraming.scale.toFixed(2)),
          offsetX: Math.round(draft.portraitFraming.offsetX),
          offsetY: Math.round(draft.portraitFraming.offsetY),
          flipX: Boolean(draft.portraitFraming.flipX),
        },
        individualUnits: Array.from(indivSet),
        squads: validSquads,
        deployProfile: draft.deployProfile,
        flagshipNavConfig: draft.flagshipNavConfig,
        isEnabled: draft.isEnabled,
      });
      setSnapshot(res.snapshot);
      const saved =
        res.snapshot.commanders.find((c) => c.commanderId === res.commanderId) || null;
      hydrateCommanderDraft(saved, res.snapshot);
      setStatusMsg(`Saved AI Commander "${draft.name.trim()}".`);
      onChanged?.();
      return true;
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save AI commander');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCommander = async () => {
    if (draft.commanderId <= 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const res = await adminDeleteSPAAICommander(draft.commanderId);
      setDeleteDialogOpen(false);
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

  const handleSelectCommanderId = (nextId: number) => {
    if (nextId === draft.commanderId) return;
    if (dirtyFieldCount > 0) {
      setPendingSelectCmdId(nextId);
      return;
    }
    const found = snapshot.commanders.find((c) => c.commanderId === nextId) || null;
    hydrateCommanderDraft(found, snapshot);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const handleDiscardCommander = () => {
    hydrateCommanderDraft(selectedCommander, snapshot);
    setStatusMsg(null);
    setErrorMsg(null);
  };

  const getSquadFieldBindings = useCallback(
    ({
      isFirstVisible,
    }: {
      squadId: number;
      isFirstVisible: boolean;
    }): FleetDockSquadBindings | undefined =>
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

  // Replaced raw <input type="number"> WT/CD with Broadcast Deck TacticalNumberInput
  const renderSquadTopRightExtras = useCallback(
    ({ squadId, isFirstVisible }: { squadId: number; isFirstVisible: boolean }) => {
      const sqWeight = draft.deployProfile.squadWeights[squadId - 1] ?? 25;
      const sqCooldown = draft.deployProfile.squadCooldownsSec[squadId - 1] ?? 0;
      return (
        <div className="flex items-center gap-1.5">
          <div
            data-config-field={isFirstVisible ? 'lore.squadWeights' : undefined}
            title="Relative rotation priority weight (0 = only via Opening Sequence or Role Binding)"
            className={cn('inline-flex items-center gap-1', isFirstVisible && sqWeightHighlight)}
          >
            <TacticalNumberInput
              min={0}
              max={100}
              step={5}
              integer
              unit="wt"
              size="sm"
              ariaLabel={`Squad ${squadId} Weight`}
              value={sqWeight}
              onCommit={(v) => handleSetSquadWeight(squadId, v)}
              className="w-[82px]"
            />
            {isFirstVisible && <ConfigHelpTrigger fieldKey="lore.squadWeights" />}
          </div>

          <div
            data-config-field={isFirstVisible ? 'lore.squadCooldownsSec' : undefined}
            title="Optional per-squad cooldown in seconds (0–60)"
            className={cn('inline-flex items-center gap-1', isFirstVisible && sqCdHighlight)}
          >
            <TacticalNumberInput
              min={0}
              max={60}
              step={1}
              integer
              unit="s"
              size="sm"
              ariaLabel={`Squad ${squadId} Cooldown`}
              value={sqCooldown}
              onCommit={(v) => handleSetSquadCooldown(squadId, v)}
              className="w-[74px]"
            />
            {isFirstVisible && <ConfigHelpTrigger fieldKey="lore.squadCooldownsSec" />}
          </div>
        </div>
      );
    },
    [
      draft.deployProfile.squadWeights,
      draft.deployProfile.squadCooldownsSec,
      sqWeightHighlight,
      sqCdHighlight,
      handleSetSquadWeight,
      handleSetSquadCooldown,
    ]
  );

  if (loading) {
    return (
      <div className="flex-1 flex items-center justify-center text-xs font-mono text-[var(--spa-text-secondary)]">
        Loading Lore &amp; AI Naval Commanders...
      </div>
    );
  }

  // SUB-TAB 2: CONVERGED CCG PILOT LIBRARY, KIT BUILDER, EVO TREES & CATALOGS
  if (tab === 'pilots') {
    return (
      <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden p-4">
        <SPAPilotCreatorPanel
          activeSubTab={activePilotSubTab}
          loreNations={snapshot.nations}
          onCatalogChanged={setPilotCatalog}
        />
      </div>
    );
  }

  // SUB-TAB 3: CANON LORE HIERARCHY (Miller-column browser in Group 5)
  if (tab === 'lore') {
    return (
      <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
        {(errorMsg || statusMsg) && (
          <div className="shrink-0 px-4 py-1.5 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex items-center justify-end font-mono text-[11px]">
            {errorMsg && <span className="text-[var(--spa-danger)]">{errorMsg}</span>}
            {!errorMsg && statusMsg && <span className="text-[var(--spa-emerald)]">{statusMsg}</span>}
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-hidden p-4 flex flex-col">
          <SpacePiratesArenaLoreHierarchyPanel
            snapshot={snapshot}
            busy={busy}
            setBusy={setBusy}
            onSnapshotUpdated={setSnapshot}
            onEnsureCommanderDefaults={({ navyId, rankId }) => {
              if (navyId && draft.navyId === 0) updateDraft((p) => ({ ...p, navyId }));
              if (rankId && draft.rankId === 0) updateDraft((p) => ({ ...p, rankId }));
            }}
            onStatus={setStatusMsg}
            onError={setErrorMsg}
          />
        </div>
      </div>
    );
  }

  // SUB-TAB 1: AI NAVAL COMMANDER STUDIO (Viewport-locked 5-tab dossier)
  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      {/* Top Sticky Commander Selector + Enabled + Delete Bar */}
      <div className="shrink-0 z-20 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-4 pt-2 flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2.5">
          <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)] shrink-0">
            [COMMANDER]
          </span>
          <div className="w-72">
            <TacticalSelect
              size="md"
              searchable
              accent="cyan"
              value={String(draft.commanderId)}
              options={commanderOptions}
              onValueChange={(val) => handleSelectCommanderId(Number(val))}
              ariaLabel="Select AI Naval Commander"
            />
          </div>

          <TacticalSwitchRow
            fieldId="lore.isEnabled"
            helpKey="lore.isEnabled"
            label="Enabled"
            size="sm"
            accent="emerald"
            checked={draft.isEnabled}
            dirty={Boolean(savedBaseline && draft.isEnabled !== savedBaseline.isEnabled)}
            baselineChecked={savedBaseline?.isEnabled}
            onCheckedChange={(checked) => updateDraft((p) => ({ ...p, isEnabled: checked }))}
            onUndo={
              savedBaseline
                ? () => updateDraft((p) => ({ ...p, isEnabled: savedBaseline.isEnabled }))
                : undefined
            }
          />

          <div className="ml-auto flex items-center gap-2">
            {draft.commanderId > 0 && (
              <DeckButton
                type="button"
                size="md"
                variant="danger"
                disabled={busy}
                onClick={() => setDeleteDialogOpen(true)}
              >
                <Trash2 className="size-3.5" />
                <span>Delete</span>
              </DeckButton>
            )}
          </div>
        </div>

        {/* 5 Top-Level Dossier Tabs (Eliminates nested tabs & massive vertical scroll) */}
        <TacticalTabBar
          items={dossierTabItems}
          value={dossierTab}
          onChange={setDossierTab}
          size="sm"
          className="-mx-4 px-4"
        />
      </div>

      {/* Scrollable Active Dossier Tab Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
        <div className="max-w-7xl mx-auto w-full flex flex-col gap-4 pb-2">
          {/* DOSSIER TAB 1: IDENTITY & PORTRAIT */}
          {dossierTab === 'identity' && (
            <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <TacticalField
                  fieldId="lore.name"
                  helpKey="lore.name"
                  label="Commander Name"
                  dirty={Boolean(savedBaseline && draft.name !== savedBaseline.name)}
                  delta="MOD"
                  onUndo={
                    savedBaseline
                      ? () => updateDraft((p) => ({ ...p, name: savedBaseline.name }))
                      : undefined
                  }
                >
                  <input
                    type="text"
                    value={draft.name}
                    onChange={(e) => updateDraft((p) => ({ ...p, name: e.target.value }))}
                    placeholder="e.g. Vexara Solis"
                    className={cn(
                      'spa-input-deck h-8 w-full px-2.5 text-xs font-semibold',
                      savedBaseline &&
                        draft.name !== savedBaseline.name &&
                        'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                    )}
                  />
                </TacticalField>

                <TacticalField
                  fieldId="lore.callsign"
                  helpKey="lore.callsign"
                  label="Callsign"
                  dirty={Boolean(savedBaseline && draft.callsign !== savedBaseline.callsign)}
                  delta="MOD"
                  onUndo={
                    savedBaseline
                      ? () => updateDraft((p) => ({ ...p, callsign: savedBaseline.callsign }))
                      : undefined
                  }
                >
                  <input
                    type="text"
                    value={draft.callsign}
                    onChange={(e) => updateDraft((p) => ({ ...p, callsign: e.target.value }))}
                    placeholder="e.g. Iron Tide"
                    className={cn(
                      'spa-input-deck h-8 w-full px-2.5 text-xs',
                      savedBaseline &&
                        draft.callsign !== savedBaseline.callsign &&
                        'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                    )}
                  />
                </TacticalField>

                <TacticalField
                  fieldId="lore.navyId"
                  helpKey="lore.navyId"
                  label="Navy"
                  dirty={Boolean(savedBaseline && draft.navyId !== savedBaseline.navyId)}
                  delta="MOD"
                  onUndo={
                    savedBaseline
                      ? () => updateDraft((p) => ({ ...p, navyId: savedBaseline.navyId }))
                      : undefined
                  }
                >
                  <TacticalSelect
                    size="md"
                    accent="amber"
                    dirty={Boolean(savedBaseline && draft.navyId !== savedBaseline.navyId)}
                    value={String(draft.navyId)}
                    options={navyOptions}
                    onValueChange={(val) => updateDraft((p) => ({ ...p, navyId: Number(val) }))}
                    ariaLabel="Commander Navy"
                    placeholder="Select navy..."
                  />
                </TacticalField>

                <TacticalField
                  fieldId="lore.rankId"
                  helpKey="lore.rankId"
                  label="Naval Rank"
                  dirty={Boolean(savedBaseline && draft.rankId !== savedBaseline.rankId)}
                  delta="MOD"
                  onUndo={
                    savedBaseline
                      ? () => updateDraft((p) => ({ ...p, rankId: savedBaseline.rankId }))
                      : undefined
                  }
                >
                  <TacticalSelect
                    size="md"
                    accent="cyan"
                    dirty={Boolean(savedBaseline && draft.rankId !== savedBaseline.rankId)}
                    value={String(draft.rankId)}
                    options={rankOptions}
                    onValueChange={(val) => updateDraft((p) => ({ ...p, rankId: Number(val) }))}
                    ariaLabel="Commander Naval Rank"
                    placeholder="Select rank..."
                  />
                </TacticalField>

                <TacticalField
                  fieldId="lore.bio"
                  helpKey="lore.bio"
                  label="Lore Bio / Tactical Notes"
                  className="sm:col-span-2 lg:col-span-4"
                  dirty={Boolean(savedBaseline && draft.bio !== savedBaseline.bio)}
                  delta="MOD"
                  onUndo={
                    savedBaseline
                      ? () => updateDraft((p) => ({ ...p, bio: savedBaseline.bio }))
                      : undefined
                  }
                >
                  <input
                    type="text"
                    value={draft.bio}
                    onChange={(e) => updateDraft((p) => ({ ...p, bio: e.target.value }))}
                    placeholder="Short lore biography or fleet doctrine summary..."
                    className={cn(
                      'spa-input-deck h-8 w-full px-2.5 text-xs',
                      savedBaseline &&
                        draft.bio !== savedBaseline.bio &&
                        'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                    )}
                  />
                </TacticalField>
              </div>

              {/* Portrait Upload + Unified SpriteFramingDeck */}
              <TacticalField
                fieldId="lore.portraitPath"
                helpKey="lore.portraitPath"
                label="Commander Portrait & Framing (Lore / Arena Roster)"
                dirty={Boolean(
                  savedBaseline &&
                    (draft.portraitPath !== savedBaseline.portraitPath ||
                      JSON.stringify(draft.portraitFraming) !==
                        JSON.stringify(savedBaseline.portraitFraming))
                )}
                delta="MOD"
                onUndo={
                  savedBaseline
                    ? () =>
                        updateDraft((p) => ({
                          ...p,
                          portraitPath: savedBaseline.portraitPath,
                          portraitFraming: { ...savedBaseline.portraitFraming },
                        }))
                    : undefined
                }
              >
                <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3.5 flex flex-col gap-3">
                  <div className="flex flex-col sm:flex-row items-start gap-4">
                    <div className="flex flex-col items-center gap-1 shrink-0">
                      <PortraitUploadFrame
                        imagePath={draft.portraitPath}
                        framing={draft.portraitFraming}
                        alt={draft.name || 'Commander portrait'}
                        tags={portraitUploadTags}
                        emptyLabel="Upload Portrait"
                        emptySublabel="Click or Drop"
                        defaultCutoutMode="solid_key"
                        defaultCutoutAspect="portrait_3_4"
                        maxCutoutDim={1024}
                        className="w-28 h-36"
                        onUploaded={(asset) => {
                          updateDraft((p) => ({ ...p, portraitPath: asset.filePath }));
                          setStatusMsg(
                            `Uploaded portrait "${asset.label}" — commit to persist.`
                          );
                          setErrorMsg(null);
                          refreshStudioMedia();
                        }}
                        onError={(msg) => setErrorMsg(msg)}
                      />
                      <span className="font-mono text-[9px] uppercase text-[var(--spa-text-muted)]">
                        Click / Drop Frame
                      </span>
                    </div>

                    <div className="flex-1 min-w-0 w-full flex flex-col gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={draft.portraitPath}
                          onChange={(e) =>
                            updateDraft((p) => ({ ...p, portraitPath: e.target.value }))
                          }
                          placeholder="/assets/narrative/portraits/..."
                          className="spa-input-deck h-8 flex-1 min-w-[200px] px-2.5 font-mono text-xs"
                        />
                        <DeckButton
                          type="button"
                          size="md"
                          variant="secondary"
                          onClick={() => setPortraitPickerOpen(true)}
                        >
                          <FolderOpen className="size-3.5" />
                          <span>Library</span>
                        </DeckButton>
                        {draft.portraitPath && (
                          <DeckButton
                            type="button"
                            size="md"
                            variant="danger"
                            onClick={() => updateDraft((p) => ({ ...p, portraitPath: '' }))}
                          >
                            <X className="size-3.5" />
                            <span>Clear</span>
                          </DeckButton>
                        )}
                      </div>

                      <SpriteFramingDeck
                        imagePath={draft.portraitPath}
                        framing={draft.portraitFraming}
                        alt={draft.name || 'Commander portrait'}
                        defaultViewport="comms"
                        onChange={(nextFraming) =>
                          updateDraft((p) => ({ ...p, portraitFraming: nextFraming }))
                        }
                      />
                    </div>
                  </div>
                </div>
              </TacticalField>
            </section>
          )}

          {/* DOSSIER TAB 2: EXPRESSIONS & FRAMING */}
          {dossierTab === 'expressions' && (
            <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4">
              <CommanderNarrativeSection
                commander={selectedCommander}
                campaignSnapshot={campaignSnapshot}
                campaignLoading={campaignLoading}
                campaignError={campaignError}
                media={studioMedia}
                nations={snapshot.nations}
                activeMode="expressions"
                onCampaignSnapshotUpdated={setCampaignSnapshot}
                onMediaRefresh={refreshStudioMedia}
              />
            </section>
          )}

          {/* DOSSIER TAB 3: TELEMETRY BARKS */}
          {dossierTab === 'barks' && (
            <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4">
              <CommanderNarrativeSection
                commander={selectedCommander}
                campaignSnapshot={campaignSnapshot}
                campaignLoading={campaignLoading}
                campaignError={campaignError}
                media={studioMedia}
                nations={snapshot.nations}
                activeMode="barks"
                onCampaignSnapshotUpdated={setCampaignSnapshot}
                onMediaRefresh={refreshStudioMedia}
              />
            </section>
          )}

          {/* DOSSIER TAB 4: AI DEPLOY & FLAGSHIP NAV */}
          {dossierTab === 'ai-brain' && (
            <div className="flex flex-col gap-4">
              {/* Strategic Deploy Profile */}
              <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                    AI Strategic Deploy Profile (Squad-Only Macro Brain)
                  </span>
                  <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                    All actions deploy configured squads from Battalions I &amp; II (1–8)
                  </span>
                </div>

                {/* Aligned Grid for Macro Parameters */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  <TacticalField
                    fieldId="lore.deployTempo"
                    helpKey="lore.deployTempo"
                    label="Deploy Tempo"
                    dirty={pDirty('deployTempo')}
                    delta="MOD"
                    onUndo={
                      savedBaseline
                        ? () => patchProfile({ deployTempo: savedBaseline.deployProfile.deployTempo })
                        : undefined
                    }
                  >
                    <TacticalSelect
                      size="sm"
                      accent="cyan"
                      dirty={pDirty('deployTempo')}
                      value={draft.deployProfile.deployTempo}
                      options={TEMPO_OPTIONS}
                      onValueChange={(val) => patchProfile({ deployTempo: val as AIDeployTempo })}
                      ariaLabel="AI Deploy Tempo"
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.openingDoctrine"
                    helpKey="lore.openingDoctrine"
                    label="Opening Style"
                    dirty={pDirty('openingDoctrine')}
                    delta="MOD"
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              openingDoctrine: savedBaseline.deployProfile.openingDoctrine,
                            })
                        : undefined
                    }
                  >
                    <TacticalSelect
                      size="sm"
                      accent="amber"
                      dirty={pDirty('openingDoctrine')}
                      value={draft.deployProfile.openingDoctrine}
                      options={OPENING_OPTIONS}
                      onValueChange={(val) =>
                        patchProfile({ openingDoctrine: val as AIOpeningDoctrine })
                      }
                      ariaLabel="AI Opening Style"
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.squadRotation"
                    helpKey="lore.squadRotation"
                    label="Squad Rotation"
                    dirty={pDirty('squadRotation')}
                    delta="MOD"
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              squadRotation: savedBaseline.deployProfile.squadRotation,
                            })
                        : undefined
                    }
                  >
                    <TacticalSelect
                      size="sm"
                      accent="cyan"
                      dirty={pDirty('squadRotation')}
                      value={draft.deployProfile.squadRotation}
                      options={ROTATION_OPTIONS}
                      onValueChange={(val) =>
                        patchProfile({ squadRotation: val as AISquadRotation })
                      }
                      ariaLabel="AI Squad Rotation"
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.decisionIntervalSec"
                    helpKey="lore.decisionIntervalSec"
                    label="Decision Cadence"
                    dirty={pDirty('decisionIntervalSec')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.decisionIntervalSec,
                      draft.deployProfile.decisionIntervalSec
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              decisionIntervalSec: savedBaseline.deployProfile.decisionIntervalSec,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.25}
                      max={15}
                      step={0.25}
                      unit="s"
                      scrubbable
                      dirty={pDirty('decisionIntervalSec')}
                      value={draft.deployProfile.decisionIntervalSec}
                      onCommit={(v) => patchProfile({ decisionIntervalSec: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.openingWindowSec"
                    helpKey="lore.openingWindowSec"
                    label="Opening Window"
                    dirty={pDirty('openingWindowSec')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.openingWindowSec,
                      draft.deployProfile.openingWindowSec
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              openingWindowSec: savedBaseline.deployProfile.openingWindowSec,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={180}
                      step={5}
                      integer
                      unit="s"
                      scrubbable
                      dirty={pDirty('openingWindowSec')}
                      value={draft.deployProfile.openingWindowSec}
                      onCommit={(v) => patchProfile({ openingWindowSec: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.minHarvesters"
                    helpKey="lore.minHarvesters"
                    label="Min Harvesters"
                    dirty={pDirty('minHarvesters')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.minHarvesters,
                      draft.deployProfile.minHarvesters
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({ minHarvesters: savedBaseline.deployProfile.minHarvesters })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={8}
                      step={1}
                      integer
                      unit="min"
                      scrubbable
                      dirty={pDirty('minHarvesters')}
                      value={draft.deployProfile.minHarvesters}
                      onCommit={(v) =>
                        patchProfile({
                          minHarvesters: v,
                          maxHarvesters: Math.max(draft.deployProfile.maxHarvesters, v),
                        })
                      }
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.maxHarvesters"
                    helpKey="lore.maxHarvesters"
                    label="Max Harvesters"
                    dirty={pDirty('maxHarvesters')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.maxHarvesters,
                      draft.deployProfile.maxHarvesters
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({ maxHarvesters: savedBaseline.deployProfile.maxHarvesters })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={draft.deployProfile.minHarvesters}
                      max={12}
                      step={1}
                      integer
                      unit="max"
                      scrubbable
                      dirty={pDirty('maxHarvesters')}
                      value={draft.deployProfile.maxHarvesters}
                      onCommit={(v) => patchProfile({ maxHarvesters: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.emergencyReserveDollars"
                    helpKey="lore.emergencyReserveDollars"
                    label="Emergency Reserve"
                    dirty={pDirty('emergencyReserveDollars')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.emergencyReserveDollars,
                      draft.deployProfile.emergencyReserveDollars
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              emergencyReserveDollars:
                                savedBaseline.deployProfile.emergencyReserveDollars,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={25}
                      integer
                      unit="$"
                      scrubbable
                      dirty={pDirty('emergencyReserveDollars')}
                      value={draft.deployProfile.emergencyReserveDollars}
                      onCommit={(v) => patchProfile({ emergencyReserveDollars: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.waveTargetDollars"
                    helpKey="lore.waveTargetDollars"
                    label="Wave War Chest"
                    dirty={pDirty('waveTargetDollars')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.waveTargetDollars,
                      draft.deployProfile.waveTargetDollars
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              waveTargetDollars: savedBaseline.deployProfile.waveTargetDollars,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      step={50}
                      integer
                      unit="$"
                      scrubbable
                      dirty={pDirty('waveTargetDollars')}
                      value={draft.deployProfile.waveTargetDollars}
                      onCommit={(v) => patchProfile({ waveTargetDollars: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.fleetCapTargetPct"
                    helpKey="lore.fleetCapTargetPct"
                    label="Fleet Cap Target"
                    dirty={pDirty('fleetCapTargetPct')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.fleetCapTargetPct,
                      draft.deployProfile.fleetCapTargetPct
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              fleetCapTargetPct: savedBaseline.deployProfile.fleetCapTargetPct,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={25}
                      max={100}
                      step={5}
                      integer
                      unit="%"
                      scrubbable
                      dirty={pDirty('fleetCapTargetPct')}
                      value={draft.deployProfile.fleetCapTargetPct}
                      onCommit={(v) => patchProfile({ fleetCapTargetPct: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.capitalClinchHoldPct"
                    helpKey="lore.capitalClinchHoldPct"
                    label="Clinch Hold"
                    dirty={pDirty('capitalClinchHoldPct')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.capitalClinchHoldPct,
                      draft.deployProfile.capitalClinchHoldPct
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              capitalClinchHoldPct:
                                savedBaseline.deployProfile.capitalClinchHoldPct,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={100}
                      step={5}
                      integer
                      unit="%"
                      scrubbable
                      dirty={pDirty('capitalClinchHoldPct')}
                      value={draft.deployProfile.capitalClinchHoldPct}
                      onCommit={(v) => patchProfile({ capitalClinchHoldPct: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.baseDefenseTriggerPct"
                    helpKey="lore.baseDefenseTriggerPct"
                    label="Base Def Trigger"
                    dirty={pDirty('baseDefenseTriggerPct')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.baseDefenseTriggerPct,
                      draft.deployProfile.baseDefenseTriggerPct
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              baseDefenseTriggerPct:
                                savedBaseline.deployProfile.baseDefenseTriggerPct,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={100}
                      step={5}
                      integer
                      unit="%"
                      scrubbable
                      dirty={pDirty('baseDefenseTriggerPct')}
                      value={draft.deployProfile.baseDefenseTriggerPct}
                      onCommit={(v) => patchProfile({ baseDefenseTriggerPct: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.leaderSuppressionPct"
                    helpKey="lore.leaderSuppressionPct"
                    label="Leader Suppression"
                    dirty={pDirty('leaderSuppressionPct')}
                    delta={fmtDelta(
                      savedBaseline?.deployProfile.leaderSuppressionPct,
                      draft.deployProfile.leaderSuppressionPct
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              leaderSuppressionPct:
                                savedBaseline.deployProfile.leaderSuppressionPct,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0}
                      max={100}
                      step={5}
                      integer
                      unit="%"
                      scrubbable
                      dirty={pDirty('leaderSuppressionPct')}
                      value={draft.deployProfile.leaderSuppressionPct}
                      onCommit={(v) => patchProfile({ leaderSuppressionPct: v })}
                    />
                  </TacticalField>
                </div>

                {/* Role-to-Squad Bindings */}
                <div className="pt-3 border-t-2 border-[var(--spa-border-dim)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <TacticalField
                    fieldId="lore.economySquadId"
                    helpKey="lore.economySquadId"
                    label="Economy / Harvester Squad"
                    dirty={pDirty('economySquadId')}
                    delta="MOD"
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              economySquadId: savedBaseline.deployProfile.economySquadId,
                            })
                        : undefined
                    }
                  >
                    <TacticalSelect
                      size="sm"
                      accent="emerald"
                      dirty={pDirty('economySquadId')}
                      value={String(draft.deployProfile.economySquadId || 0)}
                      options={roleSquadOptions}
                      onValueChange={(val) => patchProfile({ economySquadId: Number(val) || 0 })}
                      ariaLabel="Economy Squad Binding"
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.defenseSquadId"
                    helpKey="lore.defenseSquadId"
                    label="Emergency Defense Squad"
                    dirty={pDirty('defenseSquadId')}
                    delta="MOD"
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({
                              defenseSquadId: savedBaseline.deployProfile.defenseSquadId,
                            })
                        : undefined
                    }
                  >
                    <TacticalSelect
                      size="sm"
                      accent="cyan"
                      dirty={pDirty('defenseSquadId')}
                      value={String(draft.deployProfile.defenseSquadId || 0)}
                      options={roleSquadOptions}
                      onValueChange={(val) => patchProfile({ defenseSquadId: Number(val) || 0 })}
                      ariaLabel="Defense Squad Binding"
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.raidSquadId"
                    helpKey="lore.raidSquadId"
                    label="Leader-Raid Squad"
                    dirty={pDirty('raidSquadId')}
                    delta="MOD"
                    onUndo={
                      savedBaseline
                        ? () => patchProfile({ raidSquadId: savedBaseline.deployProfile.raidSquadId })
                        : undefined
                    }
                  >
                    <TacticalSelect
                      size="sm"
                      accent="magenta"
                      dirty={pDirty('raidSquadId')}
                      value={String(draft.deployProfile.raidSquadId || 0)}
                      options={roleSquadOptions}
                      onValueChange={(val) => patchProfile({ raidSquadId: Number(val) || 0 })}
                      ariaLabel="Raid Squad Binding"
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="lore.siegeSquadId"
                    helpKey="lore.siegeSquadId"
                    label="Heavy Push / Siege Squad"
                    dirty={pDirty('siegeSquadId')}
                    delta="MOD"
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchProfile({ siegeSquadId: savedBaseline.deployProfile.siegeSquadId })
                        : undefined
                    }
                  >
                    <TacticalSelect
                      size="sm"
                      accent="amber"
                      dirty={pDirty('siegeSquadId')}
                      value={String(draft.deployProfile.siegeSquadId || 0)}
                      options={roleSquadOptions}
                      onValueChange={(val) => patchProfile({ siegeSquadId: Number(val) || 0 })}
                      ariaLabel="Siege Squad Binding"
                    />
                  </TacticalField>
                </div>

                {/* Scripted Opening Build Sequence */}
                <div
                  data-config-field="lore.openingSequence"
                  className={cn(
                    'pt-3 border-t-2 border-[var(--spa-border-dim)] flex flex-col gap-2 font-mono text-[10px]',
                    pDirty('openingSequence') && 'spa-field-dirty p-2',
                    openingSeqHighlight
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="uppercase font-bold text-[var(--spa-amber-hot)]">
                        Opening Build Sequence (Optional · Max 6 Steps)
                      </span>
                      <ConfigHelpTrigger fieldKey="lore.openingSequence" />
                      <span className="text-[var(--spa-text-secondary)]">
                        Exact squad order deployed at match start before reactive mid-game logic.
                      </span>
                    </div>
                    {draft.deployProfile.openingSequence.length > 0 && (
                      <InlineConfirmArm
                        iconOnly={false}
                        label="Clear Queue"
                        confirmPrompt="CLEAR?"
                        ariaLabel="Clear opening build sequence"
                        onConfirm={() => patchProfile({ openingSequence: [] })}
                      />
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[var(--spa-text-muted)] uppercase">ADD:</span>
                    {ALL_SQUAD_IDS.map((sqId) => {
                      const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                      const hasUnits = (draft.squadsById[sqId]?.units.length ?? 0) > 0;
                      return (
                        <button
                          key={sqId}
                          type="button"
                          disabled={!hasUnits || draft.deployProfile.openingSequence.length >= 6}
                          onClick={() => handleAppendOpeningSquad(sqId)}
                          title={
                            hasUnits
                              ? `Append Squad ${sqId} (${draft.squadsById[sqId]?.name}) to opening build`
                              : `Squad ${sqId} is empty`
                          }
                          className={cn(
                            'px-2 py-0.5 rounded-none font-bold text-[#06070a] spa-snap cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed',
                            col.hasBlackBorder && 'border-2 border-black ring-1 ring-white/40'
                          )}
                          style={{ backgroundColor: col.hex }}
                        >
                          +S{sqId}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 min-h-[30px] px-2 py-1 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]">
                    {draft.deployProfile.openingSequence.length === 0 ? (
                      <span className="text-[var(--spa-text-muted)] italic">
                        No scripted opening — commander starts immediately with reactive mid-game
                        logic.
                      </span>
                    ) : (
                      draft.deployProfile.openingSequence.map((sqId, idx) => {
                        const col = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                        return (
                          <React.Fragment key={`${sqId}-${idx}`}>
                            {idx > 0 && <span className="text-[var(--spa-text-muted)]">→</span>}
                            <button
                              type="button"
                              onClick={() => handleRemoveOpeningStep(idx)}
                              title="Click to remove this opening step"
                              className={cn(
                                'inline-flex items-center gap-1 px-2 py-0.5 rounded-none text-[#06070a] font-extrabold cursor-pointer hover:brightness-110',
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
              </section>

              {/* Flagship Battle · Nav Telemetry Triggers */}
              <section className="rounded-none border-2 border-[var(--spa-cyan)]/45 bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <div>
                    <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                      Flagship Battle · Nav Telemetry Triggers (HOLD / ADVANCE / SUPPORT / EVADE)
                    </div>
                    <div className="font-mono text-[10px] text-[var(--spa-text-secondary)] mt-0.5">
                      Priority: EVADE (survival) → SUPPORT (harvesters/escorts) → ADVANCE (offense) →
                      HOLD Guard → Default Stance.
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] uppercase">
                      PRESET:
                    </span>
                    {Object.entries(AI_FLAGSHIP_NAV_ARCHETYPES).map(([key, item]) => (
                      <DeckButton
                        key={key}
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => patchNav({ ...item.config })}
                      >
                        {item.label}
                      </DeckButton>
                    ))}
                  </div>
                </div>

                {/* Row 1: Default Stance, Cadence, Min Hold, HOLD Guard */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
                  <TacticalField
                    fieldId="nav.defaultStance"
                    helpKey="nav.defaultStance"
                    label="Default Stance"
                    dirty={nDirty('defaultStance')}
                    delta="MOD"
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchNav({ defaultStance: savedBaseline.flagshipNavConfig.defaultStance })
                        : undefined
                    }
                  >
                    <TacticalSegmentedControl
                      value={draft.flagshipNavConfig.defaultStance}
                      onValueChange={(next) => patchNav({ defaultStance: next })}
                      options={NAV_STANCE_SEGMENTS}
                      accent="cyan"
                      size="sm"
                      fullWidth
                      ariaLabel="Flagship Default Stance"
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="nav.evalIntervalSec"
                    helpKey="nav.evalIntervalSec"
                    label="Nav Eval Cadence"
                    dirty={nDirty('evalIntervalSec')}
                    delta={fmtDelta(
                      savedBaseline?.flagshipNavConfig.evalIntervalSec,
                      draft.flagshipNavConfig.evalIntervalSec
                    )}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchNav({
                              evalIntervalSec: savedBaseline.flagshipNavConfig.evalIntervalSec,
                            })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.25}
                      max={10}
                      step={0.05}
                      unit="s"
                      scrubbable
                      dirty={nDirty('evalIntervalSec')}
                      value={draft.flagshipNavConfig.evalIntervalSec}
                      onCommit={(v) => patchNav({ evalIntervalSec: v })}
                    />
                  </TacticalField>

                  <TacticalField
                    fieldId="nav.minHoldSec"
                    helpKey="nav.minHoldSec"
                    label="Min Hold Cooldown"
                    dirty={nDirty('minHoldSec')}
                    delta={fmtDelta(
                      savedBaseline?.flagshipNavConfig.minHoldSec,
                      draft.flagshipNavConfig.minHoldSec
                    )}
                    onUndo={
                      savedBaseline
                        ? () => patchNav({ minHoldSec: savedBaseline.flagshipNavConfig.minHoldSec })
                        : undefined
                    }
                  >
                    <TacticalNumberInput
                      min={0.5}
                      max={15}
                      step={0.5}
                      unit="s"
                      scrubbable
                      dirty={nDirty('minHoldSec')}
                      value={draft.flagshipNavConfig.minHoldSec}
                      onCommit={(v) => patchNav({ minHoldSec: v })}
                    />
                  </TacticalField>

                  <TacticalSwitchRow
                    fieldId="nav.holdWhenEnemyInRange"
                    helpKey="nav.holdWhenEnemyInRange"
                    label="HOLD In Range"
                    size="sm"
                    accent="cyan"
                    checked={draft.flagshipNavConfig.holdWhenEnemyInRange}
                    dirty={nDirty('holdWhenEnemyInRange')}
                    baselineChecked={savedBaseline?.flagshipNavConfig.holdWhenEnemyInRange}
                    onCheckedChange={(checked) => patchNav({ holdWhenEnemyInRange: checked })}
                    onUndo={
                      savedBaseline
                        ? () =>
                            patchNav({
                              holdWhenEnemyInRange:
                                savedBaseline.flagshipNavConfig.holdWhenEnemyInRange,
                            })
                        : undefined
                    }
                  />
                </div>

                {/* Row 2: EVADE & SUPPORT */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t-2 border-[var(--spa-border-dim)]">
                  <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-magenta)]/40 flex flex-col gap-2.5">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-magenta)]">
                      [1 // EVADE TRIGGERS — COVER &amp; SHIELD REGEN]
                    </div>
                    <div className="grid grid-cols-3 gap-2.5">
                      <TacticalField
                        fieldId="nav.evadeShieldPct"
                        helpKey="nav.evadeShieldPct"
                        label="Shield ≤"
                        dirty={nDirty('evadeShieldPct')}
                        delta={fmtDelta(
                          savedBaseline?.flagshipNavConfig.evadeShieldPct,
                          draft.flagshipNavConfig.evadeShieldPct
                        )}
                        onUndo={
                          savedBaseline
                            ? () =>
                                patchNav({
                                  evadeShieldPct: savedBaseline.flagshipNavConfig.evadeShieldPct,
                                })
                            : undefined
                        }
                      >
                        <TacticalNumberInput
                          min={0}
                          max={95}
                          step={5}
                          integer
                          unit="%"
                          scrubbable
                          dirty={nDirty('evadeShieldPct')}
                          value={draft.flagshipNavConfig.evadeShieldPct}
                          onCommit={(v) => patchNav({ evadeShieldPct: v })}
                        />
                      </TacticalField>

                      <TacticalField
                        fieldId="nav.evadeHullPct"
                        helpKey="nav.evadeHullPct"
                        label="Hull ≤"
                        dirty={nDirty('evadeHullPct')}
                        delta={fmtDelta(
                          savedBaseline?.flagshipNavConfig.evadeHullPct,
                          draft.flagshipNavConfig.evadeHullPct
                        )}
                        onUndo={
                          savedBaseline
                            ? () =>
                                patchNav({
                                  evadeHullPct: savedBaseline.flagshipNavConfig.evadeHullPct,
                                })
                            : undefined
                        }
                      >
                        <TacticalNumberInput
                          min={0}
                          max={95}
                          step={5}
                          integer
                          unit="%"
                          scrubbable
                          dirty={nDirty('evadeHullPct')}
                          value={draft.flagshipNavConfig.evadeHullPct}
                          onCommit={(v) => patchNav({ evadeHullPct: v })}
                        />
                      </TacticalField>

                      <TacticalField
                        fieldId="nav.reengageShieldPct"
                        helpKey="nav.reengageShieldPct"
                        label="Re-engage ≥"
                        dirty={nDirty('reengageShieldPct')}
                        delta={fmtDelta(
                          savedBaseline?.flagshipNavConfig.reengageShieldPct,
                          draft.flagshipNavConfig.reengageShieldPct
                        )}
                        onUndo={
                          savedBaseline
                            ? () =>
                                patchNav({
                                  reengageShieldPct:
                                    savedBaseline.flagshipNavConfig.reengageShieldPct,
                                })
                            : undefined
                        }
                      >
                        <TacticalNumberInput
                          min={10}
                          max={100}
                          step={5}
                          integer
                          unit="%"
                          scrubbable
                          dirty={nDirty('reengageShieldPct')}
                          value={draft.flagshipNavConfig.reengageShieldPct}
                          onCommit={(v) => patchNav({ reengageShieldPct: v })}
                        />
                      </TacticalField>
                    </div>
                  </div>

                  <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-emerald)]/40 flex flex-col gap-2.5">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
                      [2 // SUPPORT TRIGGERS — HARVESTERS &amp; ESCORTS]
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-end">
                      <TacticalSwitchRow
                        fieldId="nav.supportHarvesterUnderFire"
                        helpKey="nav.supportHarvesterUnderFire"
                        label="Harvester Under Fire"
                        size="sm"
                        accent="emerald"
                        checked={draft.flagshipNavConfig.supportHarvesterUnderFire}
                        dirty={nDirty('supportHarvesterUnderFire')}
                        baselineChecked={savedBaseline?.flagshipNavConfig.supportHarvesterUnderFire}
                        onCheckedChange={(checked) =>
                          patchNav({ supportHarvesterUnderFire: checked })
                        }
                        onUndo={
                          savedBaseline
                            ? () =>
                                patchNav({
                                  supportHarvesterUnderFire:
                                    savedBaseline.flagshipNavConfig.supportHarvesterUnderFire,
                                })
                            : undefined
                        }
                      />

                      <TacticalField
                        fieldId="nav.supportMinFriendlyEscorts"
                        helpKey="nav.supportMinFriendlyEscorts"
                        label="Nearby Escorts < N"
                        dirty={nDirty('supportMinFriendlyEscorts')}
                        delta={fmtDelta(
                          savedBaseline?.flagshipNavConfig.supportMinFriendlyEscorts,
                          draft.flagshipNavConfig.supportMinFriendlyEscorts
                        )}
                        onUndo={
                          savedBaseline
                            ? () =>
                                patchNav({
                                  supportMinFriendlyEscorts:
                                    savedBaseline.flagshipNavConfig.supportMinFriendlyEscorts,
                                })
                            : undefined
                        }
                      >
                        <TacticalNumberInput
                          min={0}
                          max={10}
                          step={1}
                          integer
                          unit="ships"
                          scrubbable
                          dirty={nDirty('supportMinFriendlyEscorts')}
                          value={draft.flagshipNavConfig.supportMinFriendlyEscorts}
                          onCommit={(v) => patchNav({ supportMinFriendlyEscorts: v })}
                        />
                      </TacticalField>
                    </div>
                  </div>
                </div>

                {/* Row 3: ADVANCE */}
                <div className="p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-amber)]/40 flex flex-col gap-2.5">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                    [3 // ADVANCE TRIGGERS — OFFENSIVE PUSH]
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <TacticalField
                      fieldId="nav.advanceFleetPowerRatio"
                      helpKey="nav.advanceFleetPowerRatio"
                      label="Fleet Power Ratio ≥ (0=off)"
                      dirty={nDirty('advanceFleetPowerRatio')}
                      delta={fmtDelta(
                        savedBaseline?.flagshipNavConfig.advanceFleetPowerRatio,
                        draft.flagshipNavConfig.advanceFleetPowerRatio
                      )}
                      onUndo={
                        savedBaseline
                          ? () =>
                              patchNav({
                                advanceFleetPowerRatio:
                                  savedBaseline.flagshipNavConfig.advanceFleetPowerRatio,
                              })
                          : undefined
                      }
                    >
                      <TacticalNumberInput
                        min={0}
                        max={3}
                        step={0.05}
                        unit="×"
                        scrubbable
                        dirty={nDirty('advanceFleetPowerRatio')}
                        value={draft.flagshipNavConfig.advanceFleetPowerRatio}
                        onCommit={(v) => patchNav({ advanceFleetPowerRatio: v })}
                      />
                    </TacticalField>

                    <TacticalField
                      fieldId="nav.advanceEnemyFlagshipHullPct"
                      helpKey="nav.advanceEnemyFlagshipHullPct"
                      label="Enemy Flagship Hull ≤"
                      dirty={nDirty('advanceEnemyFlagshipHullPct')}
                      delta={fmtDelta(
                        savedBaseline?.flagshipNavConfig.advanceEnemyFlagshipHullPct,
                        draft.flagshipNavConfig.advanceEnemyFlagshipHullPct
                      )}
                      onUndo={
                        savedBaseline
                          ? () =>
                              patchNav({
                                advanceEnemyFlagshipHullPct:
                                  savedBaseline.flagshipNavConfig.advanceEnemyFlagshipHullPct,
                              })
                          : undefined
                      }
                    >
                      <TacticalNumberInput
                        min={0}
                        max={100}
                        step={5}
                        integer
                        unit="%"
                        scrubbable
                        dirty={nDirty('advanceEnemyFlagshipHullPct')}
                        value={draft.flagshipNavConfig.advanceEnemyFlagshipHullPct}
                        onCommit={(v) => patchNav({ advanceEnemyFlagshipHullPct: v })}
                      />
                    </TacticalField>

                    <TacticalField
                      fieldId="nav.advanceAfterMatchSec"
                      helpKey="nav.advanceAfterMatchSec"
                      label="Match Elapsed ≥ (0=off)"
                      dirty={nDirty('advanceAfterMatchSec')}
                      delta={fmtDelta(
                        savedBaseline?.flagshipNavConfig.advanceAfterMatchSec,
                        draft.flagshipNavConfig.advanceAfterMatchSec
                      )}
                      onUndo={
                        savedBaseline
                          ? () =>
                              patchNav({
                                advanceAfterMatchSec:
                                  savedBaseline.flagshipNavConfig.advanceAfterMatchSec,
                              })
                          : undefined
                      }
                    >
                      <TacticalNumberInput
                        min={0}
                        max={600}
                        step={15}
                        integer
                        unit="s"
                        scrubbable
                        dirty={nDirty('advanceAfterMatchSec')}
                        value={draft.flagshipNavConfig.advanceAfterMatchSec}
                        onCommit={(v) => patchNav({ advanceAfterMatchSec: v })}
                      />
                    </TacticalField>
                  </div>
                </div>
              </section>
            </div>
          )}

          {/* DOSSIER TAB 5: FLEET DOCK */}
          {dossierTab === 'fleet-dock' && (
            <FleetDockCard
              units={units}
              squadCostMultiplier={squadCostMultiplier}
              squadsById={draft.squadsById}
              onUpdateSquad={handleUpdateSquad}
              deployableUnits={deployableUnits}
              resetKey={draft.commanderId}
              headerRight={
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[10px] text-[var(--spa-text-secondary)] spa-tabular">
                    PILOTS: {commanderPilotSlots.length} ASSIGNED
                  </span>
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleAutoFillCommanderPilots}
                  >
                    <Sparkles className="size-3" />
                    <span>Auto-Fill ({commanderNationKey || 'Roster'})</span>
                  </DeckButton>
                  {commanderPilotSlots.length > 0 && (
                    <InlineConfirmArm
                      iconOnly={false}
                      label="Clear Pilots"
                      confirmPrompt="CLEAR ALL?"
                      ariaLabel="Clear all pilot assignments"
                      onConfirm={handleClearCommanderPilots}
                    />
                  )}
                </div>
              }
              getSquadFieldBindings={getSquadFieldBindings}
              renderSquadTopRightExtras={renderSquadTopRightExtras}
              pilotDock={commanderPilotDock}
            />
          )}
        </div>
      </div>

      {/* Docked Commit Bar */}
      <WorkbenchCommitBar
        alwaysVisible
        dirtyCount={dirtyFieldCount}
        saving={busy}
        invalidReason={
          !commanderPilotValidation.valid
            ? commanderPilotValidation.errors[0] || 'INVALID PILOT ASSIGNMENTS'
            : null
        }
        statusMessage={statusMsg}
        errorMessage={errorMsg}
        onDismissToast={() => {
          setStatusMsg(null);
          setErrorMsg(null);
        }}
        canUndo={draftStack.canUndo}
        onUndo={() => draftStack.undo()}
        onDiscard={handleDiscardCommander}
        onCommit={() => void handleSaveCommander()}
        commitLabel={draft.commanderId > 0 ? 'COMMIT COMMANDER' : 'CREATE COMMANDER'}
        hotkeysDisabled={
          portraitPickerOpen ||
          deleteDialogOpen ||
          pendingSelectCmdId !== null ||
          pilotEnlistTarget !== null
        }
      />

      <PilotEnlistmentModal
        target={pilotEnlistTarget}
        currentAssignedPilotId={
          pilotEnlistTarget
            ? draft.squadsById[pilotEnlistTarget.squadId]?.pilotIds?.[
                pilotEnlistTarget.shipIndex
              ] ?? 0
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

      <MediaPickerModal
        open={portraitPickerOpen}
        initialCategory="portrait"
        title="Select or Upload Commander Portrait"
        currentValue={draft.portraitPath}
        onSelect={(asset) => {
          updateDraft((p) => ({ ...p, portraitPath: asset.filePath }));
          setStatusMsg(`Assigned portrait "${asset.label}" — commit to persist.`);
          setErrorMsg(null);
        }}
        onClose={() => setPortraitPickerOpen(false)}
      />

      <AdminConfirmDialog
        open={deleteDialogOpen && Boolean(selectedCommander)}
        accent="danger"
        title="Delete AI Naval Commander"
        description="Permanently delete this AI Commander, fleet dock assignments, and nav configuration from PostgreSQL."
        impactItems={
          selectedCommander
            ? [
                { label: 'Commander', value: selectedCommander.name, tone: 'danger' },
                { label: 'Navy', value: selectedCommander.navyName || `#${selectedCommander.navyId}` },
                { label: 'Docked Squads', value: String(dockedSquadCount) },
              ]
            : undefined
        }
        confirmLabel="Delete Commander"
        busy={busy}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleDeleteCommander()}
      />

      <UnsavedChangesGuardDialog
        open={pendingSelectCmdId !== null}
        title="Unsaved Commander Changes"
        description={`AI Commander "${draft.name || 'New Commander'}" has ${dirtyFieldCount} uncommitted ${dirtyFieldCount === 1 ? 'change' : 'changes'}. Save or discard before switching?`}
        saving={busy}
        onCancel={() => setPendingSelectCmdId(null)}
        onDiscardAndContinue={() => {
          const targetId = pendingSelectCmdId;
          setPendingSelectCmdId(null);
          if (targetId !== null) {
            const found = snapshot.commanders.find((c) => c.commanderId === targetId) || null;
            hydrateCommanderDraft(found, snapshot);
            setStatusMsg(null);
            setErrorMsg(null);
          }
        }}
        onSaveAndContinue={async () => {
          const targetId = pendingSelectCmdId;
          const ok = await handleSaveCommander();
          if (ok && targetId !== null) {
            setPendingSelectCmdId(null);
            const found = snapshot.commanders.find((c) => c.commanderId === targetId) || null;
            hydrateCommanderDraft(found, snapshot);
          }
        }}
      />
    </div>
  );
};
