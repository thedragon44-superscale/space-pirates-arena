// src/components/admin/loreAI/SpacePiratesArenaLoreAIEditor.tsx
// Toonami Broadcast Deck AI Naval Commander Studio & Canon Lore Hierarchy orchestrator.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Anchor,
  Cpu,
  Image as ImageIcon,
  Radio,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
import { useWorkspaceDirty } from '../../../config/shellStore';
import {
  type PilotAdminCatalogResponse,
  fetchAdminPilotCatalog,
} from '../../../services/pilotAdminService';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '../../../services/pilotFleetService';
import {
  type AIDeployProfile,
  type AIFlagshipNavConfig,
  type LoreAISnapshot,
  type SPAAICommander,
  type SPARuleset,
  type SPASquadComp,
  type SPAUnitConfig,
  adminDeleteSPAAICommander,
  adminSaveSPAAICommander,
  fetchSPALoreAI,
} from '../../../services/spaService';
import {
  type CampaignAdminSnapshot,
  type StudioMediaListing,
  adminFetchCampaignMedia,
  adminFetchCampaignSnapshot,
} from '../../../services/campaignAdminService';
import { ALL_SQUAD_IDS, SQUAD_COLORS } from '../../../utils/groupingColors';
import { validateFleetPilots } from '../../../utils/pilotFleetValidation';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  type FleetDockSquadBindings,
} from '../../common/FleetDockCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../../common/PilotEnlistmentModal';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../../common/VariableInfoModal';
import type { LoreAISubTab, PilotCreatorSubTab } from '../AdminNavDrawer';
import { SPAPilotCreatorPanel } from '../SPAPilotCreatorPanel';
import { SpacePiratesArenaLoreHierarchyPanel } from '../SpacePiratesArenaLoreHierarchyPanel';
import { CommanderNarrativeSection } from '../CommanderNarrativeSection';
import {
  AdminConfirmDialog,
  DeckButton,
  InlineConfirmArm,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from '../ui';
import {
  FLEET_DOCK_FIELDS,
  IDENTITY_FIELDS,
  LORE_HIERARCHY_FIELDS,
  type CommanderDossierTab,
  type CommanderDraft,
  type SelectOption,
  buildCommanderDraft,
  computeAutoFillCommanderPilots,
  countCommanderChanges,
} from './loreAIUtils';
import { CommanderIdentityTab } from './CommanderIdentityTab';
import { CommanderDeployProfileSection } from './CommanderDeployProfileSection';
import { CommanderFlagshipNavSection } from './CommanderFlagshipNavSection';

export interface SpacePiratesArenaLoreAIEditorProps {
  units: Record<string, SPAUnitConfig>;
  squadCostMultiplier: number;
  activeSection: LoreAISubTab;
  onSectionChange: (section: LoreAISubTab) => void;
  activePilotSubTab: PilotCreatorSubTab;
  activeRuleset?: SPARuleset;
  onConfigChanged?: () => void | Promise<void>;
  onChanged?: () => void;
}

export const SpacePiratesArenaLoreAIEditor: React.FC<SpacePiratesArenaLoreAIEditorProps> = ({
  units,
  squadCostMultiplier,
  activeSection,
  onSectionChange,
  activePilotSubTab,
  activeRuleset,
  onConfigChanged,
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

  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [pendingSelectCmdId, setPendingSelectCmdId] = useState<number | null>(null);
  const [preservedCosmeticKitId, setPreservedCosmeticKitId] = useState<number | null>(null);
  const [preservedCosmeticKitWireId, setPreservedCosmeticKitWireId] = useState<number>(0);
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
      setPreservedCosmeticKitId(
        cmd?.cosmeticKitId && cmd.cosmeticKitId > 0 ? cmd.cosmeticKitId : null
      );
      setPreservedCosmeticKitWireId(cmd?.cosmeticKitWireId ?? 0);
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

  const commanderOptions = useMemo<SelectOption[]>(() => {
    const opts: SelectOption[] = [
      { value: '0', label: '+ New AI Naval Commander', colorDot: '#00ff88' },
    ];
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

  const navyOptions = useMemo<SelectOption[]>(
    () =>
      snapshot.navies.map((n) => ({
        value: String(n.navyId),
        label: n.name,
        colorDot: n.accentColor || '#ffaa00',
      })),
    [snapshot.navies]
  );

  const rankOptions = useMemo<SelectOption[]>(
    () =>
      snapshot.ranks.map((r) => ({
        value: String(r.rankId),
        label: `${r.title} (${r.abbreviation})`,
      })),
    [snapshot.ranks]
  );

  const roleSquadOptions = useMemo<SelectOption[]>(() => {
    const opts: SelectOption[] = [{ value: '0', label: 'Auto (By Role)', colorDot: '#7b8799' }];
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
    const { nextSquads, filled } = computeAutoFillCommanderPilots({
      pilotCatalog,
      squadsById: draft.squadsById,
      commanderPilotSlots,
      units,
      commanderNationKey,
    });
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
    setStatusMsg(
      'Cleared pilot overrides — unassigned slots will deploy as Drones following Squad Base Loop / officer AI.'
    );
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
      const kitIdToPreserve =
        preservedCosmeticKitId ??
        (selectedCommander?.cosmeticKitId && selectedCommander.cosmeticKitId > 0
          ? selectedCommander.cosmeticKitId
          : null);
      const kitWireIdToPreserve =
        preservedCosmeticKitWireId || selectedCommander?.cosmeticKitWireId || 0;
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
        ...(kitIdToPreserve ? { cosmeticKitId: kitIdToPreserve } : {}),
        ...(kitWireIdToPreserve ? { cosmeticKitWireId: kitWireIdToPreserve } : {}),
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
          activeRuleset={activeRuleset}
          onConfigChanged={onConfigChanged}
          onCatalogChanged={setPilotCatalog}
        />
      </div>
    );
  }

  // SUB-TAB 3: CANON LORE HIERARCHY
  if (tab === 'lore') {
    return (
      <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
        {(errorMsg || statusMsg) && (
          <div className="shrink-0 px-4 py-1.5 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex items-center justify-end font-mono text-[11px]">
            {errorMsg && <span className="text-[var(--spa-danger)]">{errorMsg}</span>}
            {!errorMsg && statusMsg && (
              <span className="text-[var(--spa-emerald)]">{statusMsg}</span>
            )}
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

        {/* 5 Top-Level Dossier Tabs */}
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
            <CommanderIdentityTab
              draft={draft}
              savedBaseline={savedBaseline}
              navyOptions={navyOptions}
              rankOptions={rankOptions}
              portraitUploadTags={portraitUploadTags}
              onUpdateDraft={updateDraft}
              onPortraitUploaded={(filePath, label) => {
                updateDraft((p) => ({ ...p, portraitPath: filePath }));
                setStatusMsg(`Uploaded portrait "${label}" — commit to persist.`);
                setErrorMsg(null);
                refreshStudioMedia();
              }}
              onError={setErrorMsg}
            />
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
              <CommanderDeployProfileSection
                draft={draft}
                savedBaseline={savedBaseline}
                roleSquadOptions={roleSquadOptions}
                openingSeqHighlight={openingSeqHighlight}
                onPatchProfile={patchProfile}
                onAppendOpeningSquad={handleAppendOpeningSquad}
                onRemoveOpeningStep={handleRemoveOpeningStep}
              />

              <CommanderFlagshipNavSection
                draft={draft}
                savedBaseline={savedBaseline}
                onPatchNav={patchNav}
              />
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

      <AdminConfirmDialog
        open={deleteDialogOpen && Boolean(selectedCommander)}
        accent="danger"
        title="Delete AI Naval Commander"
        description="Permanently delete this AI Commander, fleet dock assignments, and nav configuration from PostgreSQL."
        impactItems={
          selectedCommander
            ? [
                { label: 'Commander', value: selectedCommander.name, tone: 'danger' },
                {
                  label: 'Navy',
                  value: selectedCommander.navyName || `#${selectedCommander.navyId}`,
                },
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
