// src/components/admin/pilotCreator/SPAPilotCreatorPanel.tsx
// 100% Data-Driven Admin Pilot Creator Workbench Orchestrator:
//   1. Pilot Identity, MinIO Artwork Uploads, Color Creator & Live 2:3 Card Preview
//   2. Tier-Gated Kit Builder (strictly filtered by pilot rank_order)
//   3. Visual Linear Evo Tree Editor (enforces Grand Admiral cap & upward promotion)
//   4. Catalog & Rank Config (DB-driven ranks, symbols, Color Creator palettes, doctrines, skills, perks)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, RefreshCw, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  AdminConfirmDialog,
  DeckButton,
  TacticalSelect,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
} from '@/components/admin/ui';
import { useNavigationGuard, useWorkspaceDirty } from '../../../config/shellStore';
import {
  type LoreNation,
  type SPACosmeticKit,
  type SPARuleset,
  adminFetchSPAConfig,
  adminUpdateSPARuleset,
  fetchSPACosmeticKits,
} from '../../../services/spaService';
import { normalizeSPACosmeticKitExtendedFX } from '../../../renderer/webgl2/cosmeticKitLut';
import { invalidateSkinnedThumbnailCache } from '../../../renderer/webgl2/shipThumbnailBaker';
import {
  buildUnitModifierRegistryMap,
  resolveUnitModifierRegistry,
} from '../../../utils/unitStatModifiers';
import {
  type CatalogDoctrine,
  type CatalogPerk,
  type CatalogSkill,
  type PilotAdminCatalogResponse,
  type PilotBrainLayer,
  type PilotProfile,
  type PilotRank,
  adminGrantPlayerPilotInventory,
  deleteAdminDoctrine,
  deleteAdminPerk,
  deleteAdminPilot,
  deleteAdminSkill,
  fetchAdminPilotCatalog,
  saveAdminDoctrine,
  saveAdminPerk,
  saveAdminPilot,
  saveAdminPilotRank,
  saveAdminSkill,
} from '../../../services/pilotAdminService';
import { defaultSpriteFraming, mergeSpriteFraming } from '../../campaign/factionStyles';
import type { PilotCreatorSubTab } from '../AdminNavDrawer';
import { SPAPilotPacksEditor } from '../SPAPilotPacksEditor';
import {
  MAX_ACTIVE_PILOT_SKILLS,
  MAX_GRAND_ADMIRAL_PERKS,
  type DoctrineFilterKey,
  type PendingConfirmDelete,
  type PilotInspectorTab,
  type StatusBanner,
  emptyDoctrine,
  emptyPerk,
  emptyPilot,
  emptySkill,
  isDoctrineCompatibleWithMacro,
  isDoctrineDraftDirty,
  isDoctrineEligibleForRank,
  isPerkDraftDirty,
  isPerkEligibleForRank,
  isRankDraftDirty,
  isSkillDraftDirty,
  isSkillEligibleForRank,
  normalizeComparableField,
  sanitizeDoctrineForBrainLayer,
  validateDoctrineDraft,
  validatePerkDraft,
  validateRankDraft,
  validateSkillDraft,
} from './pilotCreatorUtils';
import { PilotLibraryRail } from './studio/PilotLibraryRail';
import { PilotPreviewColumn } from './studio/PilotPreviewColumn';
import { PilotInspectorPane } from './studio/PilotInspectorPane';
import { FleetCommanderStudioWindow } from './studio/FleetCommanderStudioWindow';
import { PilotEvoTreeTab } from './PilotEvoTreeTab';
import { type DoctrineCounts, RanksCatalogEditor } from './catalog/RanksCatalogEditor';
import { DoctrinesCatalogEditor } from './catalog/DoctrinesCatalogEditor';
import { SkillsCatalogEditor } from './catalog/SkillsCatalogEditor';
import { PerksCatalogEditor } from './catalog/PerksCatalogEditor';

type CatalogViewKey = 'ranks' | 'doctrines' | 'skills' | 'perks';

type PendingCatalogNav =
  | { kind: 'view'; view: CatalogViewKey }
  | { kind: 'jump-doctrines'; filter: DoctrineFilterKey }
  | { kind: 'rank'; rank: PilotRank }
  | { kind: 'doctrine'; doctrine: CatalogDoctrine }
  | { kind: 'skill'; skill: CatalogSkill }
  | { kind: 'perk'; perk: CatalogPerk };

export interface SPAPilotCreatorPanelProps {
  activeSubTab: PilotCreatorSubTab;
  loreNations?: LoreNation[];
  activeRuleset?: SPARuleset;
  onConfigChanged?: () => void | Promise<void>;
  onCatalogChanged?: (catalog: PilotAdminCatalogResponse) => void;
}

const DRONE_PILOT_NONE_VALUE = '__none__';

export const SPAPilotCreatorPanel: React.FC<SPAPilotCreatorPanelProps> = ({
  activeSubTab,
  loreNations = [],
  activeRuleset,
  onConfigChanged,
  onCatalogChanged,
}) => {
  const [catalog, setCatalog] = useState<PilotAdminCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingDronePilot, setSavingDronePilot] = useState(false);
  const [localRuleset, setLocalRuleset] = useState<SPARuleset | null>(activeRuleset ?? null);
  const [statusMsg, setStatusMsg] = useState<StatusBanner | null>(null);

  const subTab = activeSubTab;
  const [inspectorTab, setInspectorTab] = useState<PilotInspectorTab>('identity');
  const [cosmeticKits, setCosmeticKits] = useState<SPACosmeticKit[]>([]);
  const [cosmeticKitDraft, setCosmeticKitDraft] = useState<SPACosmeticKit | null>(null);
  const [cosmeticKitDirty, setCosmeticKitDirty] = useState(false);
  const lastSyncedKitKeyRef = useRef<string>('');
  const [pendingConfirmDelete, setPendingConfirmDelete] = useState<PendingConfirmDelete | null>(
    null
  );
  const [pendingPilotSwitch, setPendingPilotSwitch] = useState<PilotProfile | null>(null);
  const [pilotDraft, setPilotDraft] = useState<PilotProfile>(() => emptyPilot('ensign'));
  const [fleetStudioOpen, setFleetStudioOpen] = useState<boolean>(false);
  const studioBoundsRef = useRef<HTMLDivElement | null>(null);

  // Catalog sub-tab state & unsaved-change protection (Ranks, Doctrines, Skills, Perks)
  const [catalogView, setCatalogView] = useState<CatalogViewKey>('ranks');
  const [doctrineFilter, setDoctrineFilter] = useState<DoctrineFilterKey>('all');
  const [rankDraft, setRankDraft] = useState<PilotRank | null>(null);
  const [doctrineDraft, setDoctrineDraft] = useState<CatalogDoctrine>(() => emptyDoctrine());
  const [skillDraft, setSkillDraft] = useState<CatalogSkill>(() => emptySkill());
  const [perkDraft, setPerkDraft] = useState<CatalogPerk>(() => emptyPerk());
  const [pendingCatalogNav, setPendingCatalogNav] = useState<PendingCatalogNav | null>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    if (activeRuleset) {
      setLocalRuleset(activeRuleset);
    }
  }, [activeRuleset]);

  useEffect(() => {
    if (activeRuleset) return;
    let active = true;
    void adminFetchSPAConfig()
      .then((cfg) => {
        if (active) setLocalRuleset(cfg.ruleset);
      })
      .catch(() => {
        // Non-fatal: selector stays disabled until ruleset is loaded
      });
    return () => {
      active = false;
    };
  }, [activeRuleset]);

  const effectiveRuleset = activeRuleset ?? localRuleset;
  const currentDronePilotSlug = (effectiveRuleset?.tuning?.dronePilotSlug ?? '').trim();

  const dronePilotOptions = useMemo(() => {
    const pilots = [...(catalog?.pilots ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    const opts = [
      { value: DRONE_PILOT_NONE_VALUE, label: '(None — Blueprint Fallback)' },
      ...pilots.map((p) => ({
        value: p.slug,
        label: `${p.name} (${p.slug})`,
      })),
    ];
    if (currentDronePilotSlug && !pilots.some((p) => p.slug === currentDronePilotSlug)) {
      opts.push({
        value: currentDronePilotSlug,
        label: `(Missing: ${currentDronePilotSlug})`,
      });
    }
    return opts;
  }, [catalog?.pilots, currentDronePilotSlug]);

  const handleDronePilotSlugChange = useCallback(
    async (rawVal: string) => {
      const nextSlug = rawVal === DRONE_PILOT_NONE_VALUE ? '' : rawVal.trim();
      if (nextSlug === currentDronePilotSlug) return;
      let targetRuleset = effectiveRuleset;
      setSavingDronePilot(true);
      setStatusMsg(null);
      try {
        if (!targetRuleset) {
          const cfg = await adminFetchSPAConfig();
          targetRuleset = cfg.ruleset;
        }
        const updatedRuleset: SPARuleset = {
          ...targetRuleset,
          tuning: {
            ...targetRuleset.tuning,
            dronePilotSlug: nextSlug,
          },
        };
        const res = await adminUpdateSPARuleset(updatedRuleset, false);
        setLocalRuleset(res.ruleset ?? updatedRuleset);
        await onConfigChanged?.();
        window.dispatchEvent(new CustomEvent('spa:config-updated'));
        setStatusMsg({
          kind: 'ok',
          text: nextSlug
            ? `Generic Drone Pilot card set to "${nextSlug}".`
            : 'Generic Drone Pilot card cleared (Blueprint fallback).',
        });
      } catch (err) {
        setStatusMsg({
          kind: 'err',
          text: err instanceof Error ? err.message : 'Failed to update Generic Drone Pilot',
        });
      } finally {
        setSavingDronePilot(false);
      }
    },
    [currentDronePilotSlug, effectiveRuleset, onConfigChanged]
  );

  useEffect(() => {
    let active = true;
    void fetchSPACosmeticKits(true)
      .then((res) => {
        if (active) setCosmeticKits(res.kits);
      })
      .catch(() => {
        // Non-fatal: cosmetic kit studio can still load or refresh on demand
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const syncKey = `${pilotDraft.pilotId}:${pilotDraft.cosmeticKitId ?? 0}`;
    const keyChanged = lastSyncedKitKeyRef.current !== syncKey;
    if (keyChanged) {
      lastSyncedKitKeyRef.current = syncKey;
      if (!pilotDraft.cosmeticKitId) {
        setCosmeticKitDraft(null);
        setCosmeticKitDirty(false);
        return;
      }
      const found = cosmeticKits.find((k) => k.id === pilotDraft.cosmeticKitId) ?? null;
      setCosmeticKitDraft(found ? { ...found } : null);
      setCosmeticKitDirty(false);
      return;
    }
    // Same pilot & kit binding: keep non-dirty draft synced when cosmeticKits reloads
    if (!cosmeticKitDirty && pilotDraft.cosmeticKitId) {
      const found = cosmeticKits.find((k) => k.id === pilotDraft.cosmeticKitId) ?? null;
      if (found) {
        setCosmeticKitDraft((prev) =>
          prev && prev.id === found.id && JSON.stringify(prev) === JSON.stringify(found)
            ? prev
            : { ...found }
        );
      }
    }
  }, [pilotDraft.pilotId, pilotDraft.cosmeticKitId, cosmeticKits, cosmeticKitDirty]);

  const applyCatalogUpdate = useCallback(
    (next: PilotAdminCatalogResponse) => {
      setCatalog(next);
      onCatalogChanged?.(next);
    },
    [onCatalogChanged]
  );

  // Merge prop loreNations with catalog.factions so symbolAssetKey & accentColor stay fresh
  const effectiveFactions = useMemo<LoreNation[]>(() => {
    const byKey = new Map<string, LoreNation>();
    for (const n of catalog?.factions ?? []) byKey.set(n.nationKey, n);
    for (const n of loreNations) byKey.set(n.nationKey, n);
    return Array.from(byKey.values());
  }, [catalog?.factions, loreNations]);

  const factionsByKey = useMemo(() => {
    const m = new Map<string, LoreNation>();
    for (const n of effectiveFactions) m.set(n.nationKey, n);
    return m;
  }, [effectiveFactions]);

  const nationLabelsByKey = useMemo(() => {
    const m = new Map<string, string>();
    m.set('independent', 'Independent / Corsair');
    for (const n of effectiveFactions) {
      m.set(n.nationKey, n.name);
    }
    return m;
  }, [effectiveFactions]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const [data, kitsRes] = await Promise.all([
        fetchAdminPilotCatalog(),
        fetchSPACosmeticKits(true).catch(() => null),
      ]);
      applyCatalogUpdate(data);
      if (kitsRes) {
        setCosmeticKits(kitsRes.kits);
      }
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setLoading(false);
    }
  }, [applyCatalogUpdate]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const ranksBySlug = useMemo(() => {
    const m = new Map<string, PilotRank>();
    for (const r of catalog?.ranks ?? []) m.set(r.rankSlug, r);
    return m;
  }, [catalog]);

  const savedPilot = useMemo(() => {
    if (!catalog || pilotDraft.pilotId <= 0) return null;
    return catalog.pilots.find((p) => p.pilotId === pilotDraft.pilotId) ?? null;
  }, [catalog, pilotDraft.pilotId]);

  const baselinePilot = useMemo<PilotProfile>(() => {
    if (savedPilot) return savedPilot;
    return emptyPilot(catalog?.ranks[0]?.rankSlug ?? 'ensign');
  }, [savedPilot, catalog]);

  const pilotDirtyCount = useMemo(() => {
    const keys: Array<keyof PilotProfile> = [
      'name',
      'callsign',
      'rankSlug',
      'factionSlug',
      'slug',
      'loreCharacterGroup',
      'bio',
      'portraitAssetKey',
      'portraitFraming',
      'backgroundAssetKey',
      'cardFrameColor',
      'cardRailColor',
      'cosmeticKitId',
      'formationPlacementPref',
      'preferredUnitClass',
      'commandShipAuxCap',
      'commandShipAuxUnitClass',
      'commsPackKey',
      'isStarter',
      'isEnabled',
      'isFleetCommander',
      'fleetCommanderConfig',
      'doctrineIds',
      'skillIds',
      'perkIds',
    ];
    const baseDiff = keys.filter(
      (k) =>
        JSON.stringify(normalizeComparableField(pilotDraft, k)) !==
        JSON.stringify(normalizeComparableField(baselinePilot, k))
    ).length;
    return baseDiff + (cosmeticKitDirty ? 1 : 0);
  }, [baselinePilot, pilotDraft, cosmeticKitDirty]);

  const pilotInvalidReason = useMemo(() => {
    if (pilotDirtyCount === 0) return null;
    if (!pilotDraft.name.trim()) return 'DISPLAY NAME REQUIRED';
    if (!pilotDraft.slug.trim()) return 'UNIQUE SLUG REQUIRED';
    return null;
  }, [pilotDirtyCount, pilotDraft.name, pilotDraft.slug]);

  const resetPilotDraftTo = useCallback(
    (next: PilotProfile, kitsOverride?: SPACosmeticKit[]) => {
      const kitId = next.cosmeticKitId ?? 0;
      const sourceKits = kitsOverride ?? cosmeticKits;
      lastSyncedKitKeyRef.current = `${next.pilotId}:${kitId}`;
      // Auto-close floating Fleet Command Studio whenever switching/resetting pilots
      setFleetStudioOpen(false);
      if (next.isFleetCommander) {
        setInspectorTab((cur) => (cur === 'perks' ? 'identity' : cur));
      }
      setPilotDraft({ ...next });
      if (kitId > 0) {
        const found = sourceKits.find((k) => k.id === kitId) ?? null;
        setCosmeticKitDraft(found ? { ...found } : null);
      } else {
        setCosmeticKitDraft(null);
      }
      setCosmeticKitDirty(false);
    },
    [cosmeticKits]
  );

  const unitsByClass = useMemo(() => {
    const map: Record<string, (typeof catalog extends null ? never : NonNullable<typeof catalog>['unitClasses'][number])> = {};
    for (const u of catalog?.unitClasses ?? []) {
      map[u.unitClass] = u;
    }
    return map;
  }, [catalog?.unitClasses]);

  // If the currently open pilot was deleted externally (e.g., detected on Reload Catalog), reset cleanly
  useEffect(() => {
    if (!catalog || pilotDraft.pilotId <= 0) return;
    if (!catalog.pilots.some((p) => p.pilotId === pilotDraft.pilotId)) {
      resetPilotDraftTo(emptyPilot(catalog.ranks[0]?.rankSlug ?? 'ensign'));
    }
  }, [catalog, pilotDraft.pilotId, resetPilotDraftTo]);

  const pilotsById = useMemo(() => {
    const m = new Map<number, PilotProfile>();
    for (const p of catalog?.pilots ?? []) m.set(p.pilotId, p);
    return m;
  }, [catalog]);

  const doctrinesById = useMemo(() => {
    const m = new Map<number, CatalogDoctrine>();
    for (const d of catalog?.doctrines ?? []) m.set(d.doctrineId, d);
    return m;
  }, [catalog]);

  const skillsById = useMemo(() => {
    const m = new Map<number, CatalogSkill>();
    for (const s of catalog?.skills ?? []) m.set(s.skillId, s);
    return m;
  }, [catalog]);

  const perksById = useMemo(() => {
    const m = new Map<number, CatalogPerk>();
    for (const p of catalog?.perks ?? []) m.set(p.perkId, p);
    return m;
  }, [catalog]);

  const { registry: unitModifierRegistry, usingFallback: usingFallbackUnitRegistry } = useMemo(
    () => resolveUnitModifierRegistry(catalog?.unitModifierRegistry),
    [catalog?.unitModifierRegistry]
  );
  const unitModifierRegistryMap = useMemo(
    () => buildUnitModifierRegistryMap(unitModifierRegistry),
    [unitModifierRegistry]
  );

  const selectedRank = ranksBySlug.get(pilotDraft.rankSlug);
  const selectedFaction = factionsByKey.get(pilotDraft.factionSlug);
  const selectedRankOrder = selectedRank?.rankOrder ?? 1;
  const canConfigureAux = Boolean(selectedRank?.canPilotCommandShip);
  const activePortraitFraming = useMemo(
    () => mergeSpriteFraming(defaultSpriteFraming(false), pilotDraft.portraitFraming),
    [pilotDraft.portraitFraming]
  );

  // Rank-scoped catalog filters
  const legalDoctrines = useMemo(
    () => (catalog?.doctrines ?? []).filter((d) => isDoctrineEligibleForRank(d, selectedRank)),
    [catalog, selectedRank]
  );
  const legalSkills = useMemo(
    () => (catalog?.skills ?? []).filter((s) => isSkillEligibleForRank(s, selectedRank)),
    [catalog, selectedRank]
  );
  const legalPerks = useMemo(
    () => (catalog?.perks ?? []).filter((p) => isPerkEligibleForRank(p, selectedRank)),
    [catalog, selectedRank]
  );

  const legalDoctrineIdSet = useMemo(
    () => new Set(legalDoctrines.map((d) => d.doctrineId)),
    [legalDoctrines]
  );
  const legalSkillIdSet = useMemo(
    () => new Set(legalSkills.map((s) => s.skillId)),
    [legalSkills]
  );
  const legalPerkIdSet = useMemo(() => new Set(legalPerks.map((p) => p.perkId)), [legalPerks]);

  const equippedLegalDoctrineCount = useMemo(
    () => pilotDraft.doctrineIds.filter((id) => legalDoctrineIdSet.has(id)).length,
    [pilotDraft.doctrineIds, legalDoctrineIdSet]
  );
  const equippedLegalSkillCount = useMemo(
    () => pilotDraft.skillIds.filter((id) => legalSkillIdSet.has(id)).length,
    [pilotDraft.skillIds, legalSkillIdSet]
  );
  const equippedLegalPerkCount = useMemo(
    () => pilotDraft.perkIds.filter((id) => legalPerkIdSet.has(id)).length,
    [pilotDraft.perkIds, legalPerkIdSet]
  );

  const handleRankChange = (nextRankSlug: string) => {
    const nextRank = ranksBySlug.get(nextRankSlug);
    const allowAux = Boolean(nextRank?.canPilotCommandShip);

    // Prune any equipped kit items ineligible for the newly selected rank
    const legalDocIds = new Set(
      (catalog?.doctrines ?? [])
        .filter((d) => isDoctrineEligibleForRank(d, nextRank))
        .map((d) => d.doctrineId)
    );
    const legalSkillIds = new Set(
      (catalog?.skills ?? [])
        .filter((s) => isSkillEligibleForRank(s, nextRank))
        .map((s) => s.skillId)
    );
    const legalPerkIds = new Set(
      (catalog?.perks ?? [])
        .filter((p) => isPerkEligibleForRank(p, nextRank))
        .map((p) => p.perkId)
    );

    const isNextFlagshipOnly = Boolean(
      nextRank?.isFlagshipOnly ||
        nextRank?.commandScope === 'flagship' ||
        nextRank?.rankSlug === 'grand_admiral'
    );
    if (isNextFlagshipOnly && (inspectorTab === 'doctrines' || inspectorTab === 'skills')) {
      setInspectorTab('perks');
    }

    setPilotDraft((prev) => {
      const nextPerks = prev.perkIds.filter((id) => legalPerkIds.has(id));
      return {
        ...prev,
        rankSlug: nextRankSlug,
        commandShipAuxCap: allowAux ? prev.commandShipAuxCap : 0,
        commandShipAuxUnitClass: allowAux ? prev.commandShipAuxUnitClass : '',
        doctrineIds: prev.doctrineIds.filter((id) => legalDocIds.has(id)),
        skillIds: prev.skillIds.filter((id) => legalSkillIds.has(id)),
        perkIds: isNextFlagshipOnly ? nextPerks.slice(0, MAX_GRAND_ADMIRAL_PERKS) : nextPerks,
      };
    });
  };

  const handleUndoRankChange = () => {
    if (!savedPilot) return;
    const savedRank = ranksBySlug.get(savedPilot.rankSlug);
    const allowAux = Boolean(savedRank?.canPilotCommandShip);
    const legalDocIds = new Set(
      (catalog?.doctrines ?? [])
        .filter((d) => isDoctrineEligibleForRank(d, savedRank))
        .map((d) => d.doctrineId)
    );
    const legalSkillIds = new Set(
      (catalog?.skills ?? [])
        .filter((s) => isSkillEligibleForRank(s, savedRank))
        .map((s) => s.skillId)
    );
    const legalPerkIds = new Set(
      (catalog?.perks ?? [])
        .filter((p) => isPerkEligibleForRank(p, savedRank))
        .map((p) => p.perkId)
    );

    setPilotDraft((prev) => ({
      ...prev,
      rankSlug: savedPilot.rankSlug,
      commandShipAuxCap: allowAux ? savedPilot.commandShipAuxCap : 0,
      commandShipAuxUnitClass: allowAux ? savedPilot.commandShipAuxUnitClass : '',
      doctrineIds: savedPilot.doctrineIds.filter((id) => legalDocIds.has(id)),
      skillIds: savedPilot.skillIds.filter((id) => legalSkillIds.has(id)),
      perkIds: savedPilot.perkIds.filter((id) => legalPerkIds.has(id)),
    }));
  };

  const toggleId = (field: 'doctrineIds' | 'skillIds' | 'perkIds', id: number) => {
    const isFlagshipOnly = Boolean(
      selectedRank?.isFlagshipOnly ||
        selectedRank?.commandScope === 'flagship' ||
        selectedRank?.rankSlug === 'grand_admiral'
    );
    setPilotDraft((prev) => {
      const exists = prev[field].includes(id);
      if (field === 'doctrineIds') {
        if (exists) {
          return { ...prev, doctrineIds: prev.doctrineIds.filter((x) => x !== id) };
        }
        const clicked = doctrinesById.get(id);
        const targetCategory = clicked?.brainLayer;
        const currentMacro = prev.doctrineIds
          .map((existingId) => doctrinesById.get(existingId))
          .find((d) => d?.brainLayer === 'macro');
        if (
          clicked &&
          (targetCategory === 'targeting' || targetCategory === 'tactical') &&
          currentMacro &&
          !isDoctrineCompatibleWithMacro(clicked, currentMacro)
        ) {
          return prev;
        }
        const withoutSameCategory = targetCategory
          ? prev.doctrineIds.filter((existingId) => {
              const existingDoc = doctrinesById.get(existingId);
              if (!existingDoc) return true;
              if (existingDoc.brainLayer === targetCategory) return false;
              if (
                targetCategory === 'macro' &&
                clicked &&
                (existingDoc.brainLayer === 'targeting' ||
                  existingDoc.brainLayer === 'tactical') &&
                !isDoctrineCompatibleWithMacro(existingDoc, clicked)
              ) {
                return false;
              }
              return true;
            })
          : prev.doctrineIds;
        return {
          ...prev,
          doctrineIds: [...withoutSameCategory, id],
        };
      }
      if (!exists && field === 'skillIds') {
        const activeLegalSkills = prev.skillIds.filter((sid) => legalSkillIdSet.has(sid)).length;
        if (activeLegalSkills >= MAX_ACTIVE_PILOT_SKILLS) {
          return prev;
        }
      }
      if (!exists && field === 'perkIds' && isFlagshipOnly) {
        const activeLegalPerks = prev.perkIds.filter((pid) => legalPerkIdSet.has(pid)).length;
        if (activeLegalPerks >= MAX_GRAND_ADMIRAL_PERKS) {
          return prev;
        }
      }
      return {
        ...prev,
        [field]: exists ? prev[field].filter((x) => x !== id) : [...prev[field], id],
      };
    });
  };

  const handleSavePilot = async (): Promise<{ ok: boolean; kits?: SPACosmeticKit[] }> => {
    if (!pilotDraft.name.trim() || !pilotDraft.slug.trim()) {
      setStatusMsg({
        kind: 'err',
        text: 'Display Name and Unique Slug are required before saving.',
      });
      setInspectorTab('identity');
      return { ok: false };
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const framing = mergeSpriteFraming(defaultSpriteFraming(false), pilotDraft.portraitFraming);
      const normalizedKitPayload =
        cosmeticKitDirty && cosmeticKitDraft
          ? {
              ...cosmeticKitDraft,
              extendedFx: normalizeSPACosmeticKitExtendedFX(cosmeticKitDraft.extendedFx),
            }
          : null;
      const isNewDraftKit = Boolean(normalizedKitPayload && normalizedKitPayload.id === 0);
      const payload: PilotProfile = {
        ...pilotDraft,
        cosmeticKitId: isNewDraftKit ? 0 : pilotDraft.cosmeticKitId,
        cosmeticKitWireId: isNewDraftKit ? 0 : pilotDraft.cosmeticKitWireId,
        doctrineIds: pilotDraft.doctrineIds.filter((id) => legalDoctrineIdSet.has(id)),
        skillIds: pilotDraft.skillIds.filter((id) => legalSkillIdSet.has(id)),
        perkIds: pilotDraft.isFleetCommander
          ? []
          : pilotDraft.perkIds.filter((id) => legalPerkIdSet.has(id)),
        portraitFraming: {
          scale: Number(framing.scale.toFixed(2)),
          offsetX: Math.round(framing.offsetX),
          offsetY: Math.round(framing.offsetY),
          flipX: Boolean(framing.flipX),
        },
      };
      const res = await saveAdminPilot(payload, normalizedKitPayload);
      applyCatalogUpdate(res.catalog);

      let latestKits = cosmeticKits;
      if (res.cosmeticKit) {
        const exists = latestKits.some((k) => k.id === res.cosmeticKit!.id);
        latestKits = exists
          ? latestKits.map((k) => (k.id === res.cosmeticKit!.id ? res.cosmeticKit! : k))
          : [...latestKits, res.cosmeticKit];
        setCosmeticKits(latestKits);
      }

      const saved = res.catalog.pilots.find((p) => p.pilotId === res.pilotId);
      if (saved) {
        const savedKitId = saved.cosmeticKitId ?? 0;
        lastSyncedKitKeyRef.current = `${saved.pilotId}:${savedKitId}`;
        setPilotDraft(saved);
        const bound =
          res.cosmeticKit ??
          (savedKitId > 0 ? latestKits.find((k) => k.id === savedKitId) ?? null : null);
        setCosmeticKitDraft(bound ? { ...bound } : null);
        setCosmeticKitDirty(false);
      }

      if (normalizedKitPayload || res.cosmeticKit) {
        try {
          const refreshed = await fetchSPACosmeticKits(true);
          latestKits = refreshed.kits;
          setCosmeticKits(refreshed.kits);
          invalidateSkinnedThumbnailCache();
        } catch {
          // Pilot and kit already committed; local state already hydrated from res.cosmeticKit
        }
      }

      setStatusMsg({ kind: 'ok', text: `Saved pilot #${res.pilotId} (${pilotDraft.name})` });
      return { ok: true, kits: latestKits };
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      return { ok: false };
    } finally {
      setBusy(false);
    }
  };

  const executeConfirmedDelete = async () => {
    if (!pendingConfirmDelete) return;
    const target = pendingConfirmDelete;
    setBusy(true);
    setStatusMsg(null);
    try {
      if (target.kind === 'pilot') {
        const res = await deleteAdminPilot(target.id);
        applyCatalogUpdate(res.catalog);
        if (pilotDraft.pilotId === target.id) {
          resetPilotDraftTo(emptyPilot(res.catalog.ranks[0]?.rankSlug ?? 'ensign'));
        }
        setStatusMsg({ kind: 'ok', text: `Deleted pilot "${target.name}" (#${target.id})` });
      } else if (target.kind === 'doctrine') {
        const res = await deleteAdminDoctrine(target.id);
        applyCatalogUpdate(res.catalog);
        setPilotDraft((prev) =>
          prev.doctrineIds.includes(target.id)
            ? { ...prev, doctrineIds: prev.doctrineIds.filter((id) => id !== target.id) }
            : prev
        );
        setStatusMsg({ kind: 'ok', text: `Deleted doctrine "${target.name}"` });
      } else if (target.kind === 'skill') {
        const res = await deleteAdminSkill(target.id);
        applyCatalogUpdate(res.catalog);
        setPilotDraft((prev) =>
          prev.skillIds.includes(target.id)
            ? { ...prev, skillIds: prev.skillIds.filter((id) => id !== target.id) }
            : prev
        );
        setStatusMsg({ kind: 'ok', text: `Deleted skill "${target.name}"` });
      } else if (target.kind === 'perk') {
        const res = await deleteAdminPerk(target.id);
        applyCatalogUpdate(res.catalog);
        setPilotDraft((prev) =>
          prev.perkIds.includes(target.id)
            ? { ...prev, perkIds: prev.perkIds.filter((id) => id !== target.id) }
            : prev
        );
        setStatusMsg({ kind: 'ok', text: `Deleted perk "${target.name}"` });
      }
      setPendingConfirmDelete(null);
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const requestSelectPilot = (nextPilot: PilotProfile) => {
    if (busy) return;
    if (nextPilot.pilotId > 0 && nextPilot.pilotId === pilotDraft.pilotId) return;
    setFleetStudioOpen(false);
    if (pilotDirtyCount > 0) {
      setPendingPilotSwitch(nextPilot);
      return;
    }
    resetPilotDraftTo(nextPilot);
  };

  const handleGrantPilotToSelf = async (pilot: PilotProfile) => {
    if (pilot.pilotId <= 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await adminGrantPlayerPilotInventory({
        pilotGrants: [{ pilotId: pilot.pilotId, delta: 1 }],
      });
      const nowOwned = res.inventory.ownedCounts?.[String(pilot.pilotId)] ?? 0;
      setStatusMsg({
        kind: 'ok',
        text: `Granted +1 "${pilot.name}" to your account (you now own x${nowOwned} — ready to enlist in Barracks).`,
      });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!catalog) return;
    setRankDraft((prev) => {
      if (!prev) return catalog.ranks[0] ? { ...catalog.ranks[0] } : null;
      if (!catalog.ranks.some((r) => r.rankSlug === prev.rankSlug)) {
        return catalog.ranks[0] ? { ...catalog.ranks[0] } : null;
      }
      return prev;
    });
  }, [catalog]);

  useEffect(() => {
    if (!catalog) return;
    setDoctrineDraft((prev) => {
      if (prev.doctrineId > 0 && !catalog.doctrines.some((d) => d.doctrineId === prev.doctrineId)) {
        return emptyDoctrine();
      }
      return prev;
    });
  }, [catalog]);

  useEffect(() => {
    if (!catalog) return;
    setSkillDraft((prev) => {
      if (prev.skillId > 0 && !catalog.skills.some((s) => s.skillId === prev.skillId)) {
        return emptySkill();
      }
      return prev;
    });
  }, [catalog]);

  useEffect(() => {
    if (!catalog) return;
    setPerkDraft((prev) => {
      if (prev.perkId > 0 && !catalog.perks.some((p) => p.perkId === prev.perkId)) {
        return emptyPerk();
      }
      return prev;
    });
  }, [catalog]);

  const doctrineCounts = useMemo<DoctrineCounts>(() => {
    const byLayer: Record<PilotBrainLayer, number> = {
      macro: 0,
      formation: 0,
      targeting: 0,
      tactical: 0,
      base_loop: 0,
    };
    const list = (catalog?.doctrines ?? []).filter(
      (d) => !d.isDroneFallback && !d.isEnsignDefault
    );
    for (const d of list) {
      if (d.brainLayer in byLayer) {
        byLayer[d.brainLayer] = (byLayer[d.brainLayer] ?? 0) + 1;
      }
    }
    return { total: list.length, byLayer };
  }, [catalog?.doctrines]);

  const rankDraftDirty = useMemo(
    () => isRankDraftDirty(rankDraft, catalog?.ranks ?? []),
    [rankDraft, catalog?.ranks]
  );
  const doctrineDraftDirty = useMemo(
    () => isDoctrineDraftDirty(doctrineDraft, catalog?.doctrines ?? []),
    [doctrineDraft, catalog?.doctrines]
  );
  const skillDraftDirty = useMemo(
    () => isSkillDraftDirty(skillDraft, catalog?.skills ?? []),
    [skillDraft, catalog?.skills]
  );
  const perkDraftDirty = useMemo(
    () => isPerkDraftDirty(perkDraft, catalog?.perks ?? []),
    [perkDraft, catalog?.perks]
  );

  const catalogDirtyByView: Record<CatalogViewKey, boolean> = {
    ranks: rankDraftDirty,
    doctrines: doctrineDraftDirty,
    skills: skillDraftDirty,
    perks: perkDraftDirty,
  };

  const catalogDirtyCount =
    (rankDraftDirty ? 1 : 0) +
    (doctrineDraftDirty ? 1 : 0) +
    (skillDraftDirty ? 1 : 0) +
    (perkDraftDirty ? 1 : 0);

  const totalDirtyCount = pilotDirtyCount + catalogDirtyCount;

  const resetCatalogViewDraft = useCallback(
    (view: CatalogViewKey) => {
      if (view === 'ranks') {
        const saved = rankDraft
          ? catalog?.ranks.find((r) => r.rankSlug === rankDraft.rankSlug) ?? catalog?.ranks[0] ?? null
          : catalog?.ranks[0] ?? null;
        setRankDraft(saved ? { ...saved } : null);
      } else if (view === 'doctrines') {
        const saved =
          doctrineDraft.doctrineId > 0
            ? catalog?.doctrines.find((d) => d.doctrineId === doctrineDraft.doctrineId) ?? null
            : null;
        setDoctrineDraft(saved ? { ...saved } : emptyDoctrine(doctrineDraft.brainLayer));
      } else if (view === 'skills') {
        const saved =
          skillDraft.skillId > 0
            ? catalog?.skills.find((s) => s.skillId === skillDraft.skillId) ?? null
            : null;
        setSkillDraft(
          saved
            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
            : emptySkill()
        );
      } else if (view === 'perks') {
        const saved =
          perkDraft.perkId > 0
            ? catalog?.perks.find((p) => p.perkId === perkDraft.perkId) ?? null
            : null;
        setPerkDraft(
          saved
            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
            : emptyPerk()
        );
      }
    },
    [catalog, rankDraft, doctrineDraft, skillDraft, perkDraft]
  );

  const executeCatalogNav = useCallback((action: PendingCatalogNav) => {
    if (action.kind === 'view') {
      setCatalogView(action.view);
    } else if (action.kind === 'jump-doctrines') {
      setDoctrineFilter(action.filter);
      setCatalogView('doctrines');
    } else if (action.kind === 'rank') {
      setRankDraft({ ...action.rank });
    } else if (action.kind === 'doctrine') {
      setDoctrineDraft({ ...action.doctrine });
    } else if (action.kind === 'skill') {
      setSkillDraft({
        ...action.skill,
        modifiers: (action.skill.modifiers ?? []).map((m) => ({ ...m })),
      });
    } else if (action.kind === 'perk') {
      setPerkDraft({
        ...action.perk,
        modifiers: (action.perk.modifiers ?? []).map((m) => ({ ...m })),
      });
    }
  }, []);

  const requestCatalogViewChange = (nextView: CatalogViewKey) => {
    if (nextView === catalogView || busy) return;
    if (catalogDirtyByView[catalogView]) {
      setPendingCatalogNav({ kind: 'view', view: nextView });
      return;
    }
    setCatalogView(nextView);
  };

  const requestJumpToDoctrines = (filter: DoctrineFilterKey) => {
    if (busy) return;
    if (rankDraftDirty) {
      setPendingCatalogNav({ kind: 'jump-doctrines', filter });
      return;
    }
    setDoctrineFilter(filter);
    setCatalogView('doctrines');
  };

  const requestSelectRank = (nextRank: PilotRank) => {
    if (busy) return;
    if (rankDraft && nextRank.rankSlug === rankDraft.rankSlug) return;
    if (rankDraftDirty) {
      setPendingCatalogNav({ kind: 'rank', rank: nextRank });
      return;
    }
    setRankDraft({ ...nextRank });
  };

  const handleDoctrineDraftChange = (next: CatalogDoctrine) => {
    if (busyRef.current) {
      setDoctrineDraft(next);
      return;
    }
    const switchingRecord =
      next.doctrineId !== doctrineDraft.doctrineId ||
      (doctrineDraft.doctrineId === 0 &&
        next.doctrineId === 0 &&
        doctrineDraftDirty &&
        !isDoctrineDraftDirty(next, catalog?.doctrines ?? []));
    if (switchingRecord && doctrineDraftDirty) {
      setPendingCatalogNav({ kind: 'doctrine', doctrine: next });
      return;
    }
    setDoctrineDraft(next);
  };

  const requestSelectSkill = (next: CatalogSkill) => {
    if (busy) return;
    if (next.skillId > 0 && next.skillId === skillDraft.skillId) return;
    if (skillDraftDirty) {
      setPendingCatalogNav({ kind: 'skill', skill: next });
      return;
    }
    setSkillDraft({
      ...next,
      modifiers: (next.modifiers ?? []).map((m) => ({ ...m })),
    });
  };

  const requestSelectPerk = (next: CatalogPerk) => {
    if (busy) return;
    if (next.perkId > 0 && next.perkId === perkDraft.perkId) return;
    if (perkDraftDirty) {
      setPendingCatalogNav({ kind: 'perk', perk: next });
      return;
    }
    setPerkDraft({
      ...next,
      modifiers: (next.modifiers ?? []).map((m) => ({ ...m })),
    });
  };

  const activeCatalogValidationError = useMemo(() => {
    if (catalogView === 'ranks') return rankDraft ? validateRankDraft(rankDraft) : null;
    if (catalogView === 'doctrines') return validateDoctrineDraft(doctrineDraft, catalog?.doctrines);
    if (catalogView === 'skills') return validateSkillDraft(skillDraft);
    return validatePerkDraft(perkDraft);
  }, [catalogView, rankDraft, doctrineDraft, skillDraft, perkDraft, catalog?.doctrines]);

  const handleSaveActiveCatalogDraft = async (): Promise<boolean> => {
    if (activeCatalogValidationError) {
      setStatusMsg({ kind: 'err', text: activeCatalogValidationError });
      return false;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      if (catalogView === 'ranks' && rankDraft) {
        const res = await saveAdminPilotRank(rankDraft);
        applyCatalogUpdate(res.catalog);
        const updated = res.catalog.ranks.find((r) => r.rankSlug === rankDraft.rankSlug);
        if (updated) setRankDraft({ ...updated });
        setStatusMsg({ kind: 'ok', text: `Saved rank ${rankDraft.displayName}` });
        return true;
      }
      if (catalogView === 'doctrines') {
        const payload = sanitizeDoctrineForBrainLayer(doctrineDraft);
        const res = await saveAdminDoctrine(payload);
        applyCatalogUpdate(res.catalog);
        const saved = res.catalog.doctrines.find((d) => d.doctrineId === res.doctrineId);
        setDoctrineDraft(saved ? { ...saved } : { ...payload, doctrineId: res.doctrineId });
        setStatusMsg({ kind: 'ok', text: `Saved doctrine #${res.doctrineId}` });
        return true;
      }
      if (catalogView === 'skills') {
        const res = await saveAdminSkill(skillDraft);
        applyCatalogUpdate(res.catalog);
        const saved = res.catalog.skills.find((s) => s.skillId === res.skillId);
        setSkillDraft(
          saved
            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
            : { ...skillDraft, skillId: res.skillId }
        );
        setStatusMsg({ kind: 'ok', text: `Saved skill #${res.skillId}` });
        return true;
      }
      if (catalogView === 'perks') {
        const res = await saveAdminPerk({ ...perkDraft, requiresPreferredClass: true });
        applyCatalogUpdate(res.catalog);
        const saved = res.catalog.perks.find((p) => p.perkId === res.perkId);
        setPerkDraft(
          saved
            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
            : { ...perkDraft, perkId: res.perkId }
        );
        setStatusMsg({ kind: 'ok', text: `Saved perk #${res.perkId}` });
        return true;
      }
      return true;
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };

  useWorkspaceDirty('pilot-editor', totalDirtyCount);
  useNavigationGuard('pilot-editor', () => {
    const parts: string[] = [];
    if (pilotDirtyCount > 0) {
      parts.push(
        `${pilotDirtyCount} unsaved edit(s) on pilot "${pilotDraft.name || 'New Pilot'}"`
      );
    }
    const dirtyCatalogNames: string[] = [];
    if (rankDraftDirty) dirtyCatalogNames.push('Ranks');
    if (doctrineDraftDirty) dirtyCatalogNames.push('Doctrines');
    if (skillDraftDirty) dirtyCatalogNames.push('Skills');
    if (perkDraftDirty) dirtyCatalogNames.push('Perks');
    if (dirtyCatalogNames.length > 0) {
      parts.push(`unsaved Catalog edits (${dirtyCatalogNames.join(', ')})`);
    }
    return parts.length > 0 ? `You have ${parts.join(' and ')}.` : null;
  });

  if (loading && !catalog) {
    return (
      <div className="p-8 font-mono text-xs text-[var(--spa-text-secondary)]">
        Loading Pilot System catalog from PostgreSQL...
      </div>
    );
  }

  return (
    <div
      ref={studioBoundsRef}
      className="flex flex-col flex-1 h-full min-h-0 overflow-hidden gap-3 font-sans text-[var(--spa-text-primary)]"
    >
      {/* Header + Reload Action */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2.5">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] flex items-center gap-2">
            <Users className="size-4" />
            <span>Pilot Creator &amp; Card Studio</span>
          </h2>
          <p className="font-mono text-[10px] text-[var(--spa-text-secondary)] mt-0.5">
            Upload pilot sprites &amp; card backdrops to MinIO, customize colors, configure
            tier-gated kits, and manage ranks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 w-fit max-w-[360px]">
            <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-text-secondary)] whitespace-nowrap">
              Generic Drone Pilot
            </span>
            <div className="w-fit min-w-[180px] max-w-[260px]">
              <TacticalSelect
                compact
                accent="amber"
                ariaLabel="Generic Drone Pilot"
                disabled={busy || savingDronePilot || !catalog}
                value={currentDronePilotSlug || DRONE_PILOT_NONE_VALUE}
                onValueChange={(val) => void handleDronePilotSlugChange(val)}
                options={dronePilotOptions}
                triggerClassName="w-fit max-w-[260px]"
              />
            </div>
          </div>

          <DeckButton
            size="sm"
            variant="outline"
            disabled={busy || savingDronePilot}
            title="Reload catalog from server"
            onClick={() => void loadCatalog()}
          >
            <RefreshCw className="size-3.5" />
            <span>Reload Catalog</span>
          </DeckButton>
        </div>
      </div>

      {statusMsg && (subTab !== 'editor' || !catalog) && (
        <div
          className={cn(
            'shrink-0 px-3 py-2 rounded-none border-2 font-mono text-xs flex items-center gap-2',
            statusMsg.kind === 'ok'
              ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]'
              : 'bg-[var(--spa-danger-dim)] border-[var(--spa-danger)] text-[var(--spa-danger)]'
          )}
        >
          {statusMsg.kind === 'ok' ? (
            <Check className="size-4 shrink-0" />
          ) : (
            <AlertTriangle className="size-4 shrink-0" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* SUB-TAB 1: 3-COLUMN PILOT STUDIO */}
      {subTab === 'editor' && catalog && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 items-stretch overflow-hidden">
            <PilotLibraryRail
              catalog={catalog}
              selectedPilotId={pilotDraft.pilotId}
              effectiveFactions={effectiveFactions}
              factionsByKey={factionsByKey}
              nationLabelsByKey={nationLabelsByKey}
              ranksBySlug={ranksBySlug}
              doctrinesById={doctrinesById}
              skillsById={skillsById}
              perksById={perksById}
              unitModifierRegistryMap={unitModifierRegistryMap}
              busy={busy}
              onBusyChange={setBusy}
              onSelectPilot={requestSelectPilot}
              onCatalogUpdated={applyCatalogUpdate}
              onStatus={setStatusMsg}
            />

            <PilotPreviewColumn
              pilotDraft={pilotDraft}
              selectedRank={selectedRank}
              selectedFaction={selectedFaction}
              nationLabelsByKey={nationLabelsByKey}
              doctrinesById={doctrinesById}
              skillsById={skillsById}
              perksById={perksById}
              unitModifierRegistryMap={unitModifierRegistryMap}
              cosmeticKitDraft={cosmeticKitDraft}
              stockFlagship={unitsByClass['flagship'] ?? null}
              activePortraitFraming={activePortraitFraming}
              busy={busy}
              onUpdateDraft={setPilotDraft}
              onError={(msg) => setStatusMsg({ kind: 'err', text: msg })}
            />

            <PilotInspectorPane
              catalog={catalog}
              pilotDraft={pilotDraft}
              savedPilot={savedPilot}
              inspectorTab={inspectorTab}
              onInspectorTabChange={setInspectorTab}
              selectedRank={selectedRank}
              selectedFaction={selectedFaction}
              selectedRankOrder={selectedRankOrder}
              canConfigureAux={canConfigureAux}
              effectiveFactions={effectiveFactions}
              activePortraitFraming={activePortraitFraming}
              cosmeticKits={cosmeticKits}
              cosmeticKitDraft={cosmeticKitDraft}
              legalDoctrines={legalDoctrines}
              legalSkills={legalSkills}
              legalPerks={legalPerks}
              equippedLegalDoctrineCount={equippedLegalDoctrineCount}
              equippedLegalSkillCount={equippedLegalSkillCount}
              equippedLegalPerkCount={equippedLegalPerkCount}
              unitModifierRegistryMap={unitModifierRegistryMap}
              busy={busy}
              fleetStudioOpen={fleetStudioOpen}
              stockFlagship={unitsByClass['flagship'] ?? null}
              onToggleFleetStudio={() => setFleetStudioOpen((v) => !v)}
              onCloseFleetStudio={() => setFleetStudioOpen(false)}
              onUpdateDraft={setPilotDraft}
              onRankChange={handleRankChange}
              onUndoRankChange={handleUndoRankChange}
              onToggleKitId={toggleId}
              onGrantPilotToSelf={(p) => void handleGrantPilotToSelf(p)}
              onRequestDelete={setPendingConfirmDelete}
              onChangeCosmeticDraft={(next) => {
                if (next && next.id === 0) {
                  lastSyncedKitKeyRef.current = `${pilotDraft.pilotId}:0`;
                  setPilotDraft((prev) =>
                    prev.cosmeticKitId || prev.cosmeticKitWireId
                      ? { ...prev, cosmeticKitId: 0, cosmeticKitWireId: 0 }
                      : prev
                  );
                }
                setCosmeticKitDraft(next);
                setCosmeticKitDirty(Boolean(next));
              }}
              onBindExistingCosmeticKit={(kit) => {
                const nextKitId = kit?.id ?? 0;
                lastSyncedKitKeyRef.current = `${pilotDraft.pilotId}:${nextKitId}`;
                setCosmeticKitDraft(kit);
                setCosmeticKitDirty(false);
                setPilotDraft((prev) => ({
                  ...prev,
                  cosmeticKitId: nextKitId,
                  cosmeticKitWireId: kit?.wireId ?? 0,
                }));
              }}
              onCosmeticCatalogUpdated={(kits, boundKit) => {
                const nextKitId = boundKit?.id ?? 0;
                lastSyncedKitKeyRef.current = `${pilotDraft.pilotId}:${nextKitId}`;
                setCosmeticKits(kits);
                setCosmeticKitDraft(boundKit ? { ...boundKit } : null);
                setCosmeticKitDirty(false);
                setPilotDraft((prev) => ({
                  ...prev,
                  cosmeticKitId: nextKitId,
                  cosmeticKitWireId: boundKit?.wireId ?? 0,
                }));
              }}
              onStatus={setStatusMsg}
            />
          </div>

          <WorkbenchCommitBar
            dirtyCount={pilotDirtyCount}
            invalidReason={pilotInvalidReason}
            saving={busy}
            statusMessage={statusMsg?.kind === 'ok' ? statusMsg.text : null}
            errorMessage={statusMsg?.kind === 'err' ? statusMsg.text : null}
            onDismissToast={() => setStatusMsg(null)}
            onDiscard={pilotDirtyCount > 0 ? () => resetPilotDraftTo(baselinePilot) : undefined}
            onCommit={() => void handleSavePilot()}
            commitLabel="SAVE PILOT"
            alwaysVisible
            hotkeysDisabled={pendingConfirmDelete !== null || pendingPilotSwitch !== null}
          />

          <FleetCommanderStudioWindow
            isOpen={fleetStudioOpen && Boolean(pilotDraft.isFleetCommander)}
            onClose={() => setFleetStudioOpen(false)}
            boundsRef={studioBoundsRef}
            pilotDraft={pilotDraft}
            savedBaseline={savedPilot}
            onUpdateDraft={setPilotDraft}
            catalog={catalog}
            unitsByClass={unitsByClass}
          />
        </div>
      )}

      {/* SUB-TAB 2: VISUAL LINEAR EVO TREE EDITOR */}
      {subTab === 'evo' && catalog && (
        <PilotEvoTreeTab
          catalog={catalog}
          pilotsById={pilotsById}
          ranksBySlug={ranksBySlug}
          busy={busy}
          onBusyChange={setBusy}
          onCatalogUpdated={applyCatalogUpdate}
          onStatus={setStatusMsg}
        />
      )}

      {/* SUB-TAB 3: REQUISITION PACK STUDIO & DISMANTLE YIELDS */}
      {subTab === 'packs' && catalog && (
        <SPAPilotPacksEditor
          catalog={catalog}
          onCatalogUpdated={applyCatalogUpdate}
          onNotify={setStatusMsg}
        />
      )}

      {/* SUB-TAB 4: 100% DATA-DRIVEN RANKS & MASTER CATALOGS */}
      {subTab === 'catalog' && catalog && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
          <div className="shrink-0 flex flex-wrap items-center gap-2">
            {(['ranks', 'doctrines', 'skills', 'perks'] as const).map((v) => {
              const isDirty = catalogDirtyByView[v];
              return (
                <Button
                  key={v}
                  type="button"
                  size="sm"
                  variant={catalogView === v ? 'default' : 'outline'}
                  onClick={() => requestCatalogViewChange(v)}
                  className={
                    catalogView === v
                      ? 'h-8 px-3.5 text-xs font-semibold capitalize bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer'
                      : 'h-8 px-3.5 text-xs font-medium capitalize border-slate-700 bg-slate-900/80 text-slate-200 cursor-pointer'
                  }
                >
                  <span>{v}</span>
                  {isDirty && (
                    <span
                      className={cn(
                        'ml-1.5 inline-block size-1.5 rounded-full',
                        catalogView === v ? 'bg-slate-950' : 'bg-amber-400'
                      )}
                      aria-label="Unsaved changes"
                    />
                  )}
                </Button>
              );
            })}
          </div>

          {catalogView === 'ranks' && (
            <RanksCatalogEditor
              ranks={catalog.ranks}
              rankDraft={rankDraft}
              doctrineCounts={doctrineCounts}
              busy={busy}
              onSelectRank={requestSelectRank}
              onChangeRankDraft={setRankDraft}
              onJumpToDoctrines={requestJumpToDoctrines}
              onBusyChange={setBusy}
              onCatalogUpdated={applyCatalogUpdate}
              onStatus={setStatusMsg}
            />
          )}

          {catalogView === 'doctrines' && (
            <DoctrinesCatalogEditor
              ranks={catalog.ranks}
              doctrines={catalog.doctrines}
              doctrineFilter={doctrineFilter}
              doctrineCounts={doctrineCounts}
              doctrineDraft={doctrineDraft}
              busy={busy}
              onChangeFilter={setDoctrineFilter}
              onChangeDraft={handleDoctrineDraftChange}
              onRequestDelete={setPendingConfirmDelete}
              onBusyChange={setBusy}
              onCatalogUpdated={applyCatalogUpdate}
              onStatus={setStatusMsg}
            />
          )}

          {catalogView === 'skills' && (
            <SkillsCatalogEditor
              skills={catalog.skills}
              skillDraft={skillDraft}
              unitClasses={catalog.unitClasses}
              unitModifierRegistry={unitModifierRegistry}
              usingFallbackUnitRegistry={usingFallbackUnitRegistry}
              unitModifierRegistryMap={unitModifierRegistryMap}
              busy={busy}
              onChangeDraft={setSkillDraft}
              onSelectSkill={requestSelectSkill}
              onRequestDelete={setPendingConfirmDelete}
              onBusyChange={setBusy}
              onCatalogUpdated={applyCatalogUpdate}
              onStatus={setStatusMsg}
            />
          )}

          {catalogView === 'perks' && (
            <PerksCatalogEditor
              perks={catalog.perks}
              perkDraft={perkDraft}
              unitClasses={catalog.unitClasses}
              unitModifierRegistry={unitModifierRegistry}
              usingFallbackUnitRegistry={usingFallbackUnitRegistry}
              unitModifierRegistryMap={unitModifierRegistryMap}
              busy={busy}
              onChangeDraft={setPerkDraft}
              onSelectPerk={requestSelectPerk}
              onRequestDelete={setPendingConfirmDelete}
              onBusyChange={setBusy}
              onCatalogUpdated={applyCatalogUpdate}
              onStatus={setStatusMsg}
            />
          )}
        </div>
      )}

      {/* Tier 2 Destructive Confirmation Dialog (Pilot / Doctrine / Skill / Perk) */}
      <AdminConfirmDialog
        open={pendingConfirmDelete !== null}
        title={
          pendingConfirmDelete
            ? `Delete ${pendingConfirmDelete.kind.toUpperCase()}`
            : 'Confirm Delete'
        }
        description={
          pendingConfirmDelete
            ? `Permanently delete ${pendingConfirmDelete.kind} "${pendingConfirmDelete.name}" from PostgreSQL?`
            : ''
        }
        accent="danger"
        confirmLabel={
          pendingConfirmDelete ? `Delete ${pendingConfirmDelete.kind}` : 'Delete'
        }
        busy={busy}
        impactItems={
          pendingConfirmDelete
            ? [
                { label: 'Record Type', value: pendingConfirmDelete.kind.toUpperCase() },
                { label: 'Name', value: pendingConfirmDelete.name, tone: 'danger' },
                {
                  label: 'Slug / ID',
                  value: `${pendingConfirmDelete.slug} (#${pendingConfirmDelete.id})`,
                },
              ]
            : undefined
        }
        onCancel={() => setPendingConfirmDelete(null)}
        onConfirm={() => void executeConfirmedDelete()}
      />

      {/* Unsaved Pilot Switch Guard */}
      <UnsavedChangesGuardDialog
        open={pendingPilotSwitch !== null}
        title="Unsaved Pilot Changes"
        description={`You have ${pilotDirtyCount} unsaved edit(s) on "${pilotDraft.name || 'New Pilot'}". Save before switching pilots?`}
        saving={busy}
        onCancel={() => setPendingPilotSwitch(null)}
        onDiscardAndContinue={() => {
          const next = pendingPilotSwitch;
          setPendingPilotSwitch(null);
          if (next) resetPilotDraftTo(next);
        }}
        onSaveAndContinue={async () => {
          const next = pendingPilotSwitch;
          const res = await handleSavePilot();
          if (res.ok && next) {
            setPendingPilotSwitch(null);
            resetPilotDraftTo(next, res.kits);
          }
        }}
      />
      {/* Unsaved Catalog Switch Guard (Ranks / Doctrines / Skills / Perks) */}
      <UnsavedChangesGuardDialog
        open={pendingCatalogNav !== null}
        title="Unsaved Catalog Changes"
        description={`You have unsaved edits in ${catalogView.toUpperCase()}. Save or discard before switching?`}
        saving={busy}
        canSave={!activeCatalogValidationError}
        onCancel={() => setPendingCatalogNav(null)}
        onDiscardAndContinue={() => {
          const next = pendingCatalogNav;
          setPendingCatalogNav(null);
          resetCatalogViewDraft(catalogView);
          if (next) executeCatalogNav(next);
        }}
        onSaveAndContinue={async () => {
          const next = pendingCatalogNav;
          const ok = await handleSaveActiveCatalogDraft();
          if (ok && next) {
            setPendingCatalogNav(null);
            executeCatalogNav(next);
          }
        }}
      />
    </div>
  );
};
