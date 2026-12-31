// src/components/admin/pilotCreator/usePilotCreatorState.ts
// Catalog/ruleset/cosmetic-kit hydration, draft sync refs, derived lookup maps,
// dirty-state tracking, and pilot draft reset for SPAPilotCreatorPanel.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type LoreNation,
  type SPACosmeticKit,
  type SPARuleset,
  type SPAUnitConfig,
  adminFetchSPAConfig,
  fetchAdminSPACosmeticKits,
} from '../../../services/spaService';
import {
  type LaneScope,
  type LaneSortBy,
  useDevAuthors,
} from '@/components/admin/ui';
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
  fetchAdminPilotCatalog,
} from '../../../services/pilotAdminService';
import { defaultSpriteFraming, mergeSpriteFraming } from '@/utils/factionStyles';
import type { DoctrineCounts } from './catalog/RanksCatalogEditor';
import {
  type DoctrineFilterKey,
  type PendingConfirmDelete,
  type PilotInspectorTab,
  type StatusBanner,
  emptyDoctrine,
  emptyPerk,
  emptyPilot,
  emptySkill,
  isDoctrineDraftDirty,
  isDoctrineEligibleForRank,
  isPerkDraftDirty,
  isPerkEligibleForRank,
  isRankDraftDirty,
  isSkillDraftDirty,
  isSkillEligibleForRank,
  normalizeComparableField,
  validateDoctrineDraft,
  validatePerkDraft,
  validateRankDraft,
  validateSkillDraft,
} from './pilotCreatorUtils';

export type CatalogViewKey = 'ranks' | 'doctrines' | 'skills' | 'perks';

export type PendingCatalogNav =
  | { kind: 'view'; view: CatalogViewKey }
  | { kind: 'jump-doctrines'; filter: DoctrineFilterKey }
  | { kind: 'rank'; rank: PilotRank }
  | { kind: 'doctrine'; doctrine: CatalogDoctrine }
  | { kind: 'skill'; skill: CatalogSkill }
  | { kind: 'perk'; perk: CatalogPerk };

export const DRONE_PILOT_NONE_VALUE = '__none__';

export interface UsePilotCreatorStateParams {
  loreNations: LoreNation[];
  activeRuleset?: SPARuleset;
  isAdmin?: boolean;
  playerId?: number;
  onCatalogChanged?: (catalog: PilotAdminCatalogResponse) => void;
}

export function usePilotCreatorState({
  loreNations,
  activeRuleset,
  isAdmin = true,
  playerId = 0,
  onCatalogChanged,
}: UsePilotCreatorStateParams) {
  const [laneScope, setLaneScope] = useState<LaneScope>(isAdmin ? 'live' : 'drafts');
  const [authorFilter, setAuthorFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<LaneSortBy>('updated_desc');
  const devAuthors = useDevAuthors(isAdmin);

  const scopeQuery = useMemo(
    () => ({
      scope: laneScope,
      authorId: isAdmin ? authorFilter : playerId || null,
      sortBy,
    }),
    [laneScope, isAdmin, authorFilter, playerId, sortBy]
  );
  const [catalog, setCatalog] = useState<PilotAdminCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [savingDronePilot, setSavingDronePilot] = useState(false);
  const [localRuleset, setLocalRuleset] = useState<SPARuleset | null>(activeRuleset ?? null);
  const [statusMsg, setStatusMsg] = useState<StatusBanner | null>(null);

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

  useEffect(() => {
    let active = true;
    const kitQuery =
      laneScope === 'drafts'
        ? { includeSandboxAuthorId: isAdmin ? authorFilter ?? (playerId || null) : playerId || null }
        : { scope: 'live' as const };
    void fetchAdminSPACosmeticKits(kitQuery)
      .then((res) => {
        if (active) setCosmeticKits(res.kits);
      })
      .catch(() => {
        // Non-fatal: cosmetic kit studio can still load or refresh on demand
      });
    return () => {
      active = false;
    };
  }, [laneScope, isAdmin, authorFilter, playerId]);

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
    const kitQuery =
      laneScope === 'drafts'
        ? { includeSandboxAuthorId: isAdmin ? authorFilter ?? (playerId || null) : playerId || null }
        : { scope: 'live' as const };
    try {
      const [data, kitsRes] = await Promise.all([
        fetchAdminPilotCatalog(scopeQuery),
        fetchAdminSPACosmeticKits(kitQuery).catch(() => null),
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
  }, [applyCatalogUpdate, scopeQuery, laneScope, isAdmin, authorFilter, playerId]);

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
    const map: Record<string, SPAUnitConfig> = {};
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

  const activeCatalogValidationError = useMemo(() => {
    if (catalogView === 'ranks') return rankDraft ? validateRankDraft(rankDraft) : null;
    if (catalogView === 'doctrines') return validateDoctrineDraft(doctrineDraft, catalog?.doctrines);
    if (catalogView === 'skills') return validateSkillDraft(skillDraft);
    return validatePerkDraft(perkDraft);
  }, [catalogView, rankDraft, doctrineDraft, skillDraft, perkDraft, catalog?.doctrines]);

  return {
    // Core async / status state
    catalog,
    loading,
    busy,
    setBusy,
    busyRef,
    savingDronePilot,
    setSavingDronePilot,
    effectiveRuleset,
    setLocalRuleset,
    currentDronePilotSlug,
    dronePilotOptions,
    statusMsg,
    setStatusMsg,
    applyCatalogUpdate,
    loadCatalog,

    // Pilot editor & cosmetic kit state
    inspectorTab,
    setInspectorTab,
    cosmeticKits,
    setCosmeticKits,
    cosmeticKitDraft,
    setCosmeticKitDraft,
    cosmeticKitDirty,
    setCosmeticKitDirty,
    lastSyncedKitKeyRef,
    pendingConfirmDelete,
    setPendingConfirmDelete,
    pendingPilotSwitch,
    setPendingPilotSwitch,
    pilotDraft,
    setPilotDraft,
    fleetStudioOpen,
    setFleetStudioOpen,
    savedPilot,
    baselinePilot,
    pilotDirtyCount,
    pilotInvalidReason,
    resetPilotDraftTo,

    // Derived lookup maps & unit modifier registry
    effectiveFactions,
    factionsByKey,
    nationLabelsByKey,
    ranksBySlug,
    unitsByClass,
    pilotsById,
    doctrinesById,
    skillsById,
    perksById,
    unitModifierRegistry,
    usingFallbackUnitRegistry,
    unitModifierRegistryMap,

    // Selected pilot rank/faction & legal kit filters
    selectedRank,
    selectedFaction,
    selectedRankOrder,
    canConfigureAux,
    activePortraitFraming,
    legalDoctrines,
    legalSkills,
    legalPerks,
    legalDoctrineIdSet,
    legalSkillIdSet,
    legalPerkIdSet,
    equippedLegalDoctrineCount,
    equippedLegalSkillCount,
    equippedLegalPerkCount,

    // Catalog sub-tab state & dirty tracking
    catalogView,
    setCatalogView,
    doctrineFilter,
    setDoctrineFilter,
    rankDraft,
    setRankDraft,
    doctrineDraft,
    setDoctrineDraft,
    skillDraft,
    setSkillDraft,
    perkDraft,
    setPerkDraft,
    pendingCatalogNav,
    setPendingCatalogNav,
    doctrineCounts,
    rankDraftDirty,
    doctrineDraftDirty,
    skillDraftDirty,
    perkDraftDirty,
    catalogDirtyByView,
    totalDirtyCount,
    activeCatalogValidationError,

    // Editor-local lane scope state
    isAdmin,
    playerId,
    laneScope,
    setLaneScope,
    authorFilter,
    setAuthorFilter,
    sortBy,
    setSortBy,
    devAuthors,
    scopeQuery,
  };
}

export type PilotCreatorState = ReturnType<typeof usePilotCreatorState>;
