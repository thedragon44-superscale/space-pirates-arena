// src/components/admin/SPAPilotCreatorPanel.tsx
// 100% Data-Driven Admin Pilot Creator Workbench:
//   1. Pilot Identity, MinIO Artwork Uploads, Color Creator & Live 2:3 Card Preview
//   2. Tier-Gated Kit Builder (strictly filtered by pilot rank_order)
//   3. Visual Linear Evo Tree Editor (enforces Grand Admiral cap & upward promotion)
//   4. Catalog & Rank Config (DB-driven ranks, symbols, Color Creator palettes, doctrines, skills, perks)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Gift,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { useNavigationGuard, useWorkspaceDirty } from '../../config/shellStore';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  SpriteFramingDeck,
  TacticalMediaSlot,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSliderField,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
} from '@/components/admin/ui';
import type { LoreNation } from '../../services/spaService';
import {
  defaultSpriteFraming,
  mergeSpriteFraming,
} from '../campaign/factionStyles';
import { PilotCollectorCard } from '../barracks/PilotCollectorCard';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import { PilotCcgCard } from '../common/PilotCcgCard';
import { RANK_SYMBOL_OPTIONS, RankSymbolIcon } from '../common/RankSymbolIcon';
import { SPAPilotPacksEditor } from './SPAPilotPacksEditor';
import { UnitStatModifiersEditor } from './UnitStatModifiersEditor';
import { PilotCosmeticKitStudio } from './PilotCosmeticKitStudio';
import { type SPACosmeticKit, fetchSPACosmeticKits } from '../../services/spaService';
import { normalizeSPACosmeticKitExtendedFX } from '../../renderer/webgl2/cosmeticKitLut';
import { invalidateSkinnedThumbnailCache } from '../../renderer/webgl2/shipThumbnailBaker';
import {
  buildUnitModifierRegistryMap,
  formatPerkModifierSummary,
  formatSkillModifierSummary,
  resolveUnitModifierRegistry,
} from '../../utils/unitStatModifiers';
import {
  type CatalogDoctrine,
  type CatalogPerk,
  type CatalogSkill,
  type PilotAdminCatalogResponse,
  type PilotBatchEvoInput,
  type PilotBrainLayer,
  type PilotEvoEdge,
  type PilotFormationPlacement,
  type PilotProfile,
  type PilotRank,
  adminGrantPlayerPilotInventory,
  deleteAdminDoctrine,
  deleteAdminEvoEdge,
  deleteAdminPerk,
  deleteAdminPilot,
  deleteAdminSkill,
  fetchAdminPilotCatalog,
  saveAdminDoctrine,
  saveAdminEvoEdge,
  saveAdminPerk,
  saveAdminPilot,
  saveAdminPilotBatch,
  saveAdminPilotRank,
  saveAdminSkill,
} from '../../services/pilotAdminService';

import type { PilotCreatorSubTab } from './AdminNavDrawer';

type PilotInspectorTab =
  | 'identity'
  | 'framing'
  | 'cosmetics'
  | 'combat'
  | 'comms'
  | 'doctrines'
  | 'skills'
  | 'perks';

type PendingConfirmDelete =
  | { kind: 'pilot'; id: number; name: string; slug: string }
  | { kind: 'doctrine'; id: number; name: string; slug: string }
  | { kind: 'skill'; id: number; name: string; slug: string }
  | { kind: 'perk'; id: number; name: string; slug: string };

const PLACEMENT_OPTIONS: PilotFormationPlacement[] = [
  'vanguard',
  'center',
  'rear',
  'flank_left',
  'flank_right',
  'anchor',
];

const BRAIN_LAYERS: PilotBrainLayer[] = [
  'base_loop',
  'formation',
  'targeting',
  'tactical',
  'macro',
];

const TARGET_PRIORITIES = [
  'nearest_threat',
  'lowest_hp',
  'highest_dps',
  'harvesters',
  'cargo_carriers',
  'flagship',
  'enemy_base',
  'ally_base_defense',
  'ally_harvester_escort',
  'healers',
  'focus_leader_target',
];

const TACTICAL_MANEUVERS = [
  'hold_engage',
  'flank_left',
  'flank_right',
  'pincer_flank',
  'kite_standoff',
  'brawl_dive',
  'disengage_regroup',
  'screen_intercept',
];

const MACRO_OBJECTIVES = [
  'balanced_skirmish',
  'economic_harvest',
  'cargo_raid',
  'base_siege',
  'home_defense',
  'escort_convoy',
  'flagship_spearhead',
  'map_control',
];

const FORMATION_SHAPES = [
  'none',
  'wedge',
  'line',
  'flank',
  'guard_ring',
  'column',
  'diamond',
  'echelon_left',
  'echelon_right',
  'phalanx',
  'crescent',
  'skirmish_spread',
];

const SKILL_TRIGGERS = [
  'on_cooldown',
  'on_low_shield',
  'on_low_hull',
  'on_enemy_in_range',
  'on_ally_low_hp',
  'on_kill',
  'on_cargo_full',
  'on_squad_engaged',
  'on_spawn',
  'on_flagship_threatened',
];

const SKILL_SCOPES = [
  'self',
  'squad',
  'radius_allies',
  'radius_enemies',
  'single_target',
  'command_auxiliaries',
  'battalion',
];

const PERK_CATEGORIES: CatalogPerk['perkCategory'][] = [
  'class_affinity',
  'personal_passive',
  'squad_aura',
  'chain_of_command',
  'fleet_perk',
];

const PERK_SCOPES: CatalogPerk['scopeType'][] = [
  'self',
  'squad',
  'battalion',
  'fleet',
  'command_auxiliaries',
];

function emptyPilot(defaultRankSlug = 'ensign'): PilotProfile {
  return {
    pilotId: 0,
    slug: '',
    loreCharacterGroup: '',
    name: '',
    callsign: '',
    bio: '',
    factionSlug: 'independent',
    rankSlug: defaultRankSlug,
    preferredUnitClass: '',
    formationPlacementPref: 'center',
    commandShipAuxCap: 0,
    commandShipAuxUnitClass: '',
    portraitAssetKey: '',
    portraitFraming: defaultSpriteFraming(false),
    backgroundAssetKey: '',
    cardFrameColor: '',
    cardRailColor: '',
    commsPackKey: '',
    cosmeticKitId: 0,
    cosmeticKitWireId: 0,
    isStarter: false,
    isEnabled: true,
    doctrineIds: [],
    skillIds: [],
    perkIds: [],
  };
}

function emptyDoctrine(): CatalogDoctrine {
  return {
    doctrineId: 0,
    slug: '',
    displayName: '',
    description: '',
    brainLayer: 'base_loop',
    minRankOrder: 1,
    isEnsignDefault: false,
    isDroneFallback: false,
    aggression: 0.5,
    caution: 0.5,
    cohesionWeight: 0.5,
    disengageHpPct: 0.15,
    engagementRangeMult: 1.0,
    flankAngleDeg: 0,
    spacingPx: 72,
    targetPriority: 'nearest_threat',
    tacticalManeuver: 'hold_engage',
    macroObjective: 'balanced_skirmish',
    formationShape: 'none',
    formationPlacement: 'center',
    isEnabled: true,
  };
}

function emptySkill(): CatalogSkill {
  return {
    skillId: 0,
    slug: '',
    displayName: '',
    description: '',
    minRankOrder: 1,
    triggerType: 'on_cooldown',
    scopeType: 'self',
    effectType: 'unit_modifiers',
    thresholdPct: 0,
    radius: 0,
    magnitude: 0,
    durationSec: 4,
    cooldownSec: 18,
    modifiers: [{ varKey: 'speed', op: 'percent', value: 0.2 }],
    isEnabled: true,
  };
}

function emptyPerk(): CatalogPerk {
  return {
    perkId: 0,
    slug: '',
    displayName: '',
    description: '',
    minRankOrder: 1,
    perkCategory: 'class_affinity',
    requiresPreferredClass: true,
    requiresFullChain: false,
    scopeType: 'self',
    statKey: 'unit_modifiers',
    modifierValue: 0,
    modifiers: [{ varKey: 'damagePerShot', op: 'percent', value: 0.1 }],
    isEnabled: true,
  };
}

function formatEnumLabel(val: string): string {
  return val
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function isDegradedOfficerDefault(d: CatalogDoctrine): boolean {
  return Boolean(d.isEnsignDefault) && d.brainLayer !== 'base_loop';
}

function isPersonalOrOfficerDoctrine(d: CatalogDoctrine): boolean {
  return !d.isDroneFallback && !isDegradedOfficerDefault(d);
}

function validateDoctrineDraft(d: CatalogDoctrine, allDoctrines: CatalogDoctrine[]): string | null {
  if (!d.slug.trim()) return 'Slug is required.';
  if (!d.displayName.trim()) return 'Display Name is required.';
  if (d.minRankOrder < 1 || d.minRankOrder > 6) return 'Min Rank Order must be between 1 and 6.';
  const unitRanges: Array<[string, number]> = [
    ['Aggression', d.aggression],
    ['Caution', d.caution],
    ['Cohesion Weight', d.cohesionWeight],
    ['Disengage HP %', d.disengageHpPct],
  ];
  for (const [label, val] of unitRanges) {
    if (!Number.isFinite(val) || val < 0 || val > 1) {
      return `${label} must be between 0.0 and 1.0.`;
    }
  }
  if (!Number.isFinite(d.engagementRangeMult) || d.engagementRangeMult <= 0 || d.engagementRangeMult > 3) {
    return 'Engagement Range Mult must be > 0.0 and ≤ 3.0.';
  }
  if (!Number.isFinite(d.flankAngleDeg) || d.flankAngleDeg < 0 || d.flankAngleDeg > 180) {
    return 'Flank Angle must be between 0° and 180°.';
  }
  if (!Number.isFinite(d.spacingPx) || d.spacingPx < 0 || d.spacingPx > 500) {
    return 'Spacing (px) must be between 0 and 500.';
  }
  if (d.isEnsignDefault && d.isDroneFallback) {
    return 'A doctrine cannot be both an Ensign Default and a Drone Fallback.';
  }
  if (d.isEnsignDefault && d.minRankOrder !== 1) {
    return 'Ensign Default doctrines must use Min Rank Order = 1.';
  }
  if (d.isEnsignDefault) {
    const conflict = allDoctrines.find(
      (other) =>
        other.isEnsignDefault &&
        other.brainLayer === d.brainLayer &&
        other.doctrineId !== d.doctrineId
    );
    if (conflict) {
      return `Brain layer "${d.brainLayer}" already has an Ensign Default (${conflict.slug}).`;
    }
  }
  return null;
}

type DoctrineFilterKey = 'all' | 'degraded' | 'drone' | `rank:${number}`;

function isDoctrineEligibleForRank(d: CatalogDoctrine, rank?: PilotRank): boolean {
  if (!d.isEnabled || !rank) return false;
  // Exclude class-locked drone fallback doctrines from pilot loadout pickers
  if (d.isDroneFallback) return false;
  // Exclude degraded non-base_loop officer fallbacks (internal runtime fallbacks when an officer dies)
  if (d.isEnsignDefault && d.brainLayer !== 'base_loop') return false;
  if (d.minRankOrder > rank.rankOrder) return false;
  return d.brainLayer === 'base_loop' || d.brainLayer === rank.brainLayer;
}

function isSkillEligibleForRank(s: CatalogSkill, rank?: PilotRank): boolean {
  if (!s.isEnabled || !rank) return false;
  if (s.minRankOrder === rank.rankOrder) return true;
  // Allow Admiral-tier command ship ranks (e.g. Grand Admiral) to equip Admiral auxiliary deployment skills
  if (rank.canPilotCommandShip && s.scopeType === 'command_auxiliaries' && s.minRankOrder <= rank.rankOrder) {
    return true;
  }
  return false;
}

function isPerkEligibleForRank(p: CatalogPerk, rank?: PilotRank): boolean {
  if (!p.isEnabled || !rank) return false;
  if (p.minRankOrder > rank.rankOrder) return false;
  if (p.scopeType === 'command_auxiliaries' && !rank.canPilotCommandShip) return false;
  if (p.perkCategory === 'class_affinity') {
    return true;
  }
  if (p.perkCategory === 'chain_of_command') {
    return rank.isAdmiralTier;
  }
  // squad_aura, personal_passive, fleet_perk: exact rank tier match
  return p.minRankOrder === rank.rankOrder;
}

const fieldLabelCls =
  'block font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--spa-text-secondary)] mb-1';
const inputCls =
  'spa-input-deck h-8 w-full px-2.5 text-xs placeholder:text-[var(--spa-text-muted)]';
const monoInputCls =
  'spa-input-deck h-8 w-full px-2.5 text-xs font-mono spa-tabular placeholder:text-[var(--spa-text-muted)]';

export interface SPAPilotCreatorPanelProps {
  activeSubTab: PilotCreatorSubTab;
  loreNations?: LoreNation[];
  onCatalogChanged?: (catalog: PilotAdminCatalogResponse) => void;
}

export const SPAPilotCreatorPanel: React.FC<SPAPilotCreatorPanelProps> = ({
  activeSubTab,
  loreNations = [],
  onCatalogChanged,
}) => {
  const [catalog, setCatalog] = useState<PilotAdminCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const subTab = activeSubTab;
  const [inspectorTab, setInspectorTab] = useState<PilotInspectorTab>('identity');
  const [previewCardMode, setPreviewCardMode] = useState<'ccg' | 'collector'>('ccg');
  const [cosmeticKits, setCosmeticKits] = useState<SPACosmeticKit[]>([]);
  const [cosmeticKitDraft, setCosmeticKitDraft] = useState<SPACosmeticKit | null>(null);
  const [cosmeticKitDirty, setCosmeticKitDirty] = useState(false);
  const lastSyncedKitKeyRef = useRef<string>('');
  const [pendingConfirmDelete, setPendingConfirmDelete] = useState<PendingConfirmDelete | null>(
    null
  );
  const [pendingPilotSwitch, setPendingPilotSwitch] = useState<PilotProfile | null>(null);
  const [pilotDraft, setPilotDraft] = useState<PilotProfile>(() => emptyPilot('ensign'));

  useEffect(() => {
    void fetchSPACosmeticKits(true).then((res) => {
      setCosmeticKits(res.kits);
    });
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
    // Same pilot & kit binding: only hydrate initial async catalog load without clobbering unsaved edits
    if (!cosmeticKitDirty && pilotDraft.cosmeticKitId && !cosmeticKitDraft) {
      const found = cosmeticKits.find((k) => k.id === pilotDraft.cosmeticKitId) ?? null;
      if (found) setCosmeticKitDraft({ ...found });
    }
  }, [pilotDraft.pilotId, pilotDraft.cosmeticKitId, cosmeticKits, cosmeticKitDirty, cosmeticKitDraft]);
  const [searchFilter, setSearchFilter] = useState('');
  const [libraryRankFilter, setLibraryRankFilter] = useState<string>('all');
  const [libraryFactionFilter, setLibraryFactionFilter] = useState<string>('all');

  // Evo editor draft
  const [evoSourceId, setEvoSourceId] = useState<number>(0);
  const [evoTargetId, setEvoTargetId] = useState<number>(0);
  const [evoDupeCost, setEvoDupeCost] = useState<number>(2);
  const [evoTier1, setEvoTier1] = useState<number>(50);
  const [evoTier2, setEvoTier2] = useState<number>(15);
  const [evoTier3, setEvoTier3] = useState<number>(0);

  // Batch 5-rank squad + evo tree generator draft
  const [batchBaseSlug, setBatchBaseSlug] = useState('');
  const [batchBaseName, setBatchBaseName] = useState('');
  const [batchFaction, setBatchFaction] = useState('iun');

  // Catalog sub-editor state
  const [catalogView, setCatalogView] = useState<'ranks' | 'doctrines' | 'skills' | 'perks'>('ranks');
  const [doctrineFilter, setDoctrineFilter] = useState<DoctrineFilterKey>('all');
  const [rankDraft, setRankDraft] = useState<PilotRank | null>(null);
  const [doctrineDraft, setDoctrineDraft] = useState<CatalogDoctrine>(() => emptyDoctrine());
  const [skillDraft, setSkillDraft] = useState<CatalogSkill>(() => emptySkill());
  const [perkDraft, setPerkDraft] = useState<CatalogPerk>(() => emptyPerk());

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
      const data = await fetchAdminPilotCatalog();
      applyCatalogUpdate(data);
      setRankDraft((prev) => {
        if (!prev) return data.ranks[0] ?? null;
        return data.ranks.find((r) => r.rankSlug === prev.rankSlug) ?? data.ranks[0] ?? null;
      });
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

  const normalizeComparableField = <K extends keyof PilotProfile>(
    p: PilotProfile,
    key: K
  ): unknown => {
    if (key === 'portraitFraming') {
      const f = mergeSpriteFraming(defaultSpriteFraming(false), p.portraitFraming);
      return {
        scale: Number(f.scale.toFixed(2)),
        offsetX: Math.round(f.offsetX),
        offsetY: Math.round(f.offsetY),
        flipX: Boolean(f.flipX),
      };
    }
    if (key === 'cosmeticKitId' || key === 'cosmeticKitWireId') {
      return p[key] ?? 0;
    }
    if (key === 'backgroundAssetKey' || key === 'cardFrameColor' || key === 'cardRailColor') {
      return p[key] ?? '';
    }
    return p[key];
  };

  const isPilotFieldDirty = <K extends keyof PilotProfile>(key: K): boolean => {
    if (!savedPilot) return false;
    return (
      JSON.stringify(normalizeComparableField(pilotDraft, key)) !==
      JSON.stringify(normalizeComparableField(savedPilot, key))
    );
  };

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
    (next: PilotProfile) => {
      const kitId = next.cosmeticKitId ?? 0;
      lastSyncedKitKeyRef.current = `${next.pilotId}:${kitId}`;
      setPilotDraft({ ...next });
      if (kitId > 0) {
        const found = cosmeticKits.find((k) => k.id === kitId) ?? null;
        setCosmeticKitDraft(found ? { ...found } : null);
      } else {
        setCosmeticKitDraft(null);
      }
      setCosmeticKitDirty(false);
    },
    [cosmeticKits]
  );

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

  // Dynamic per-rank & category doctrine counts (zero hardcoded numbers)
  const doctrineCounts = useMemo(() => {
    const byRankOrder = new Map<number, number>();
    let degraded = 0;
    let drone = 0;
    const list = catalog?.doctrines ?? [];
    for (const d of list) {
      if (d.isDroneFallback) {
        drone++;
      } else if (isDegradedOfficerDefault(d)) {
        degraded++;
      } else {
        byRankOrder.set(d.minRankOrder, (byRankOrder.get(d.minRankOrder) ?? 0) + 1);
      }
    }
    return {
      total: list.length,
      byRankOrder,
      degraded,
      drone,
    };
  }, [catalog?.doctrines]);

  const filteredCatalogDoctrines = useMemo(() => {
    const list = catalog?.doctrines ?? [];
    if (doctrineFilter === 'all') return list;
    if (doctrineFilter === 'degraded') return list.filter(isDegradedOfficerDefault);
    if (doctrineFilter === 'drone') return list.filter((d) => Boolean(d.isDroneFallback));
    if (doctrineFilter.startsWith('rank:')) {
      const rankOrd = parseInt(doctrineFilter.slice(5), 10);
      return list.filter((d) => isPersonalOrOfficerDoctrine(d) && d.minRankOrder === rankOrd);
    }
    return list;
  }, [catalog?.doctrines, doctrineFilter]);

  const doctrineValidationError = useMemo(
    () => validateDoctrineDraft(doctrineDraft, catalog?.doctrines ?? []),
    [doctrineDraft, catalog?.doctrines]
  );

  const layerHasOtherEnsignDefault = useMemo(
    () =>
      (catalog?.doctrines ?? []).some(
        (d) =>
          d.isEnsignDefault &&
          d.brainLayer === doctrineDraft.brainLayer &&
          d.doctrineId !== doctrineDraft.doctrineId
      ),
    [catalog?.doctrines, doctrineDraft.brainLayer, doctrineDraft.doctrineId]
  );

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

  // Rank-scoped catalog filters:
  //   - Doctrines: pilot's active brain layer + base_loop (excluding degraded officer fallbacks)
  //   - Skills: exact rank tier (+ Admiral-tier command_auxiliaries skills)
  //   - Perks: universal class affinities + exact rank tier officer auras/passives (+ Admiral-tier CoC)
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
  const legalPerkIdSet = useMemo(
    () => new Set(legalPerks.map((p) => p.perkId)),
    [legalPerks]
  );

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

  // Filtered pilots list
  const filteredPilots = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const list = catalog?.pilots ?? [];
    return list
      .filter((p) => {
        if (libraryRankFilter !== 'all' && p.rankSlug !== libraryRankFilter) return false;
        if (libraryFactionFilter !== 'all' && p.factionSlug !== libraryFactionFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.callsign.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.rankSlug.toLowerCase().includes(q) ||
          p.loreCharacterGroup.toLowerCase().includes(q) ||
          (p.preferredUnitClass || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ra = ranksBySlug.get(a.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.name.localeCompare(b.name);
      });
  }, [catalog, searchFilter, libraryRankFilter, libraryFactionFilter, ranksBySlug]);

  // Linear evo chains computed from evoEdges
  const evoChains = useMemo(() => {
    const edges = catalog?.evoEdges ?? [];
    const bySource = new Map<number, PilotEvoEdge>();
    const hasIncoming = new Set<number>();
    for (const e of edges) {
      bySource.set(e.sourcePilotId, e);
      hasIncoming.add(e.targetPilotId);
    }
    const chains: Array<{ nodes: PilotProfile[]; edges: PilotEvoEdge[] }> = [];
    for (const e of edges) {
      if (hasIncoming.has(e.sourcePilotId)) continue;
      const start = pilotsById.get(e.sourcePilotId);
      if (!start) continue;
      const nodes: PilotProfile[] = [start];
      const chainEdges: PilotEvoEdge[] = [];
      let curId = e.sourcePilotId;
      const guard = new Set<number>([curId]);
      while (bySource.has(curId)) {
        const edge = bySource.get(curId)!;
        const next = pilotsById.get(edge.targetPilotId);
        if (!next || guard.has(next.pilotId)) break;
        guard.add(next.pilotId);
        chainEdges.push(edge);
        nodes.push(next);
        curId = next.pilotId;
      }
      chains.push({ nodes, edges: chainEdges });
    }
    return chains;
  }, [catalog, pilotsById]);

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

    setPilotDraft((prev) => ({
      ...prev,
      rankSlug: nextRankSlug,
      commandShipAuxCap: allowAux ? prev.commandShipAuxCap : 0,
      commandShipAuxUnitClass: allowAux ? prev.commandShipAuxUnitClass : '',
      doctrineIds: prev.doctrineIds.filter((id) => legalDocIds.has(id)),
      skillIds: prev.skillIds.filter((id) => legalSkillIds.has(id)),
      perkIds: prev.perkIds.filter((id) => legalPerkIds.has(id)),
    }));
  };

  const toggleId = (field: 'doctrineIds' | 'skillIds' | 'perkIds', id: number) => {
    setPilotDraft((prev) => {
      const exists = prev[field].includes(id);
      return {
        ...prev,
        [field]: exists ? prev[field].filter((x) => x !== id) : [...prev[field], id],
      };
    });
  };

  const handleSavePilot = async (): Promise<boolean> => {
    if (!pilotDraft.name.trim() || !pilotDraft.slug.trim()) {
      setStatusMsg({
        kind: 'err',
        text: 'Display Name and Unique Slug are required before saving.',
      });
      setInspectorTab('identity');
      return false;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const framing = mergeSpriteFraming(defaultSpriteFraming(false), pilotDraft.portraitFraming);
      const payload: PilotProfile = {
        ...pilotDraft,
        doctrineIds: pilotDraft.doctrineIds.filter((id) => legalDoctrineIdSet.has(id)),
        skillIds: pilotDraft.skillIds.filter((id) => legalSkillIdSet.has(id)),
        perkIds: pilotDraft.perkIds.filter((id) => legalPerkIdSet.has(id)),
        portraitFraming: {
          scale: Number(framing.scale.toFixed(2)),
          offsetX: Math.round(framing.offsetX),
          offsetY: Math.round(framing.offsetY),
          flipX: Boolean(framing.flipX),
        },
      };
      const normalizedKitPayload =
        cosmeticKitDirty && cosmeticKitDraft
          ? {
              ...cosmeticKitDraft,
              extendedFx: normalizeSPACosmeticKitExtendedFX(cosmeticKitDraft.extendedFx),
            }
          : null;
      const res = await saveAdminPilot(payload, normalizedKitPayload);
      applyCatalogUpdate(res.catalog);
      let latestKits = cosmeticKits;
      if (normalizedKitPayload || res.cosmeticKit) {
        const refreshed = await fetchSPACosmeticKits(true);
        latestKits = refreshed.kits;
        setCosmeticKits(refreshed.kits);
        invalidateSkinnedThumbnailCache();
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
      setStatusMsg({ kind: 'ok', text: `Saved pilot #${res.pilotId} (${pilotDraft.name})` });
      return true;
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      return false;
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
        setDoctrineDraft(emptyDoctrine());
        setStatusMsg({ kind: 'ok', text: `Deleted doctrine "${target.name}"` });
      } else if (target.kind === 'skill') {
        const res = await deleteAdminSkill(target.id);
        applyCatalogUpdate(res.catalog);
        setSkillDraft(emptySkill());
        setStatusMsg({ kind: 'ok', text: `Deleted skill "${target.name}"` });
      } else if (target.kind === 'perk') {
        const res = await deleteAdminPerk(target.id);
        applyCatalogUpdate(res.catalog);
        setPerkDraft(emptyPerk());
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
    if (nextPilot.pilotId > 0 && nextPilot.pilotId === pilotDraft.pilotId) return;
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

  // Single-TX creator for a full 5-rank squad + linear evo tree (Ensign -> LT -> CDR -> CAPT -> ADM)
  const handleCreateFiveRankSquadBatch = async () => {
    const slugBase = batchBaseSlug.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    const nameBase = batchBaseName.trim();
    if (!slugBase || !nameBase || !catalog) {
      setStatusMsg({ kind: 'err', text: 'Provide a base slug and character/squad name for batch creation.' });
      return;
    }

    const evolvableRanks = catalog.ranks
      .filter((r) => r.rankSlug !== 'grand_admiral' && (r.rankOrder === 1 || r.canEvolveInto))
      .sort((a, b) => a.rankOrder - b.rankOrder)
      .slice(0, 5);

    if (evolvableRanks.length < 5) {
      setStatusMsg({ kind: 'err', text: 'Need 5 evolvable ranks (Ensign..Admiral) configured in spa_pilot_ranks.' });
      return;
    }

    const defaultAuxUnit =
      catalog.unitClasses.find((u) => !u.isCommandShip && !u.isHarvester && u.isEnabled)?.unitClass ?? '';
    const defaultCmdUnit =
      catalog.unitClasses.find((u) => u.isCommandShip && u.isEnabled)?.unitClass ?? '';

    const pilotsToCreate: PilotProfile[] = evolvableRanks.map((rk) => {
      const layerDoc =
        catalog.doctrines.find(
          (d) =>
            d.isEnabled &&
            !d.isDroneFallback &&
            d.brainLayer === rk.brainLayer &&
            d.minRankOrder <= rk.rankOrder &&
            !d.isEnsignDefault
        ) ??
        catalog.doctrines.find(
          (d) =>
            d.isEnabled &&
            !d.isDroneFallback &&
            d.brainLayer === rk.brainLayer &&
            d.minRankOrder <= rk.rankOrder
        );
      const tierSkill = catalog.skills.find((s) => s.isEnabled && s.minRankOrder === rk.rankOrder);
      const tierPerk = catalog.perks.find(
        (p) => p.isEnabled && p.minRankOrder === rk.rankOrder && p.perkCategory !== 'fleet_perk'
      );

      return {
        pilotId: 0,
        slug: `${slugBase}_${rk.rankSlug}`,
        loreCharacterGroup: slugBase,
        name: `${rk.abbreviation} ${nameBase}`,
        callsign: `${nameBase} (${rk.displayName})`,
        bio: `Promoted ${rk.displayName} tier of ${nameBase}.`,
        factionSlug: batchFaction.trim() || 'independent',
        rankSlug: rk.rankSlug,
        preferredUnitClass: rk.canPilotCommandShip ? defaultCmdUnit : defaultAuxUnit,
        formationPlacementPref: rk.canPilotCommandShip ? 'anchor' : 'center',
        commandShipAuxCap: rk.canPilotCommandShip && defaultAuxUnit ? 2 : 0,
        commandShipAuxUnitClass: rk.canPilotCommandShip ? defaultAuxUnit : '',
        portraitAssetKey: '',
        backgroundAssetKey: '',
        cardFrameColor: '',
        cardRailColor: '',
        commsPackKey: '',
        isStarter: rk.rankOrder === 1,
        isEnabled: true,
        doctrineIds: layerDoc ? [layerDoc.doctrineId] : [],
        skillIds: tierSkill ? [tierSkill.skillId] : [],
        perkIds: tierPerk ? [tierPerk.perkId] : [],
      };
    });

    const edges: PilotBatchEvoInput[] = [];
    for (let i = 0; i < pilotsToCreate.length - 1; i++) {
      edges.push({
        sourceSlug: pilotsToCreate[i].slug,
        targetSlug: pilotsToCreate[i + 1].slug,
        dupeCost: i + 2,
        resourceCosts: { tier1: (i + 1) * 50, tier2: i * 20, tier3: i >= 3 ? 10 : 0 },
      });
    }

    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await saveAdminPilotBatch(pilotsToCreate, edges);
      applyCatalogUpdate(res.catalog);
      setBatchBaseSlug('');
      setBatchBaseName('');
      setStatusMsg({
        kind: 'ok',
        text: `Created ${res.pilotIds.length} pilots + ${res.evoIds.length} evo links in one transaction.`,
      });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  // Evo validation
  const evoValidationError = useMemo(() => {
    if (!evoSourceId || !evoTargetId) return null;
    if (evoSourceId === evoTargetId) return 'Source and target pilot cannot be the same.';
    const src = pilotsById.get(evoSourceId);
    const tgt = pilotsById.get(evoTargetId);
    if (!src || !tgt) return 'Select valid source and target pilots.';
    const srcRank = ranksBySlug.get(src.rankSlug);
    const tgtRank = ranksBySlug.get(tgt.rankSlug);
    if (!srcRank || !tgtRank) return 'Missing rank metadata.';
    if (tgt.rankSlug === 'grand_admiral' || !tgtRank.canEvolveInto) {
      return `Blocked: Evolution into ${tgtRank.displayName} (${tgt.rankSlug}) is strictly prohibited.`;
    }
    if (tgtRank.rankOrder <= srcRank.rankOrder) {
      return `Blocked: Target (${tgtRank.displayName}) must outrank source (${srcRank.displayName}).`;
    }
    return null;
  }, [evoSourceId, evoTargetId, pilotsById, ranksBySlug]);

  const handleSaveEvoEdge = async () => {
    if (evoValidationError || !evoSourceId || !evoTargetId) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await saveAdminEvoEdge({
        evoId: 0,
        sourcePilotId: evoSourceId,
        targetPilotId: evoTargetId,
        dupeCost: Math.max(0, evoDupeCost),
        resourceCosts: {
          tier1: Math.max(0, evoTier1),
          tier2: Math.max(0, evoTier2),
          tier3: Math.max(0, evoTier3),
        },
      });
      applyCatalogUpdate(res.catalog);
      setStatusMsg({ kind: 'ok', text: `Saved linear evolution edge #${res.evoId}` });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteEvoEdge = async (evoId: number) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await deleteAdminEvoEdge(evoId);
      applyCatalogUpdate(res.catalog);
      setStatusMsg({ kind: 'ok', text: `Removed evolution edge #${evoId}` });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  useWorkspaceDirty('pilot-editor', subTab === 'editor' ? pilotDirtyCount : 0);
  useNavigationGuard('pilot-editor', () =>
    subTab === 'editor' && pilotDirtyCount > 0
      ? `You have ${pilotDirtyCount} unsaved edit(s) on pilot "${pilotDraft.name || 'New Pilot'}".`
      : null
  );

  const inspectorTabItems = useMemo<readonly TacticalTabItem<PilotInspectorTab>[]>(
    () => [
      { id: 'identity', label: 'Identity', accent: 'amber' },
      { id: 'framing', label: 'Framing', accent: 'cyan' },
      {
        id: 'cosmetics',
        label: 'Cosmetics & Card',
        badge: cosmeticKitDraft ? 1 : undefined,
        accent: 'magenta',
      },
      { id: 'combat', label: 'Combat Role', accent: 'emerald' },
      { id: 'comms', label: 'Comms', accent: 'cyan' },
      {
        id: 'doctrines',
        label: 'Doctrines',
        badge: equippedLegalDoctrineCount,
        accent: 'amber',
      },
      {
        id: 'skills',
        label: 'Skills',
        badge: equippedLegalSkillCount,
        accent: 'cyan',
      },
      {
        id: 'perks',
        label: 'Perks',
        badge: equippedLegalPerkCount,
        accent: 'magenta',
      },
    ],
    [equippedLegalDoctrineCount, equippedLegalSkillCount, equippedLegalPerkCount, cosmeticKitDraft]
  );

  if (loading && !catalog) {
    return (
      <div className="p-8 font-mono text-xs text-[var(--spa-text-secondary)]">
        Loading Pilot System catalog from PostgreSQL...
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 h-full min-h-0 overflow-hidden gap-3 font-sans text-[var(--spa-text-primary)]">
      {/* Header + Reload Action */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2.5">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] flex items-center gap-2">
            <Users className="size-4" />
            <span>Pilot Creator &amp; Card Studio</span>
          </h2>
          <p className="font-mono text-[10px] text-[var(--spa-text-secondary)] mt-0.5">
            Upload pilot sprites &amp; card backdrops to MinIO, customize colors, configure tier-gated kits, and manage ranks.
          </p>
        </div>

        <DeckButton
          size="sm"
          variant="outline"
          disabled={busy}
          title="Reload catalog from server"
          onClick={() => void loadCatalog()}
        >
          <RefreshCw className="size-3.5" />
          <span>Reload Catalog</span>
        </DeckButton>
      </div>

      {statusMsg && subTab !== 'editor' && (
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

      {/* ==================================================================== */}
      {/* SUB-TAB 1: 3-COLUMN PILOT STUDIO (280px LIB | 260px CARD | TABS)     */}
      {/* ==================================================================== */}
      {subTab === 'editor' && catalog && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 items-stretch overflow-hidden">
            {/* COL 1 (248px-280px): Pilot Library */}
            <aside className="lg:w-[248px] xl:w-[280px] shrink-0 flex flex-col gap-2.5 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 min-h-0 overflow-hidden">
              <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-[var(--spa-border-dim)]">
                <div className="min-w-0">
                  <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                    [PILOT LIBRARY]
                  </h3>
                  <p className="font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular">
                    {filteredPilots.length} / {catalog.pilots.length} PILOTS
                  </p>
                </div>
                <DeckButton
                  size="sm"
                  variant="primary"
                  onClick={() =>
                    requestSelectPilot(emptyPilot(catalog.ranks[0]?.rankSlug ?? 'ensign'))
                  }
                >
                  <Plus className="size-3" />
                  <span>New</span>
                </DeckButton>
              </div>

              <div className="flex flex-col gap-1.5">
                <input
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Search name, callsign, hull..."
                  className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
                />
                <TacticalSelect
                  compact
                  ariaLabel="Filter by faction"
                  value={libraryFactionFilter}
                  onValueChange={setLibraryFactionFilter}
                  options={[
                    { value: 'all', label: 'All Factions' },
                    { value: 'independent', label: 'Independent / Corsair' },
                    ...effectiveFactions.map((n) => ({
                      value: n.nationKey,
                      label: n.name,
                      colorDot: n.accentColor || undefined,
                    })),
                  ]}
                />
              </div>

              {/* Rank Filter Chips */}
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setLibraryRankFilter('all')}
                  className={cn(
                    'h-6 px-2 rounded-none border-2 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
                    libraryRankFilter === 'all'
                      ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a]'
                      : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  ALL
                </button>
                {catalog.ranks.map((r) => (
                  <button
                    key={r.rankSlug}
                    type="button"
                    onClick={() => setLibraryRankFilter(r.rankSlug)}
                    title={r.displayName}
                    className={cn(
                      'h-6 px-1.5 inline-flex items-center gap-1 rounded-none border-2 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
                      libraryRankFilter === r.rankSlug
                        ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan)] text-[#06070a]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <RankSymbolIcon
                      symbolKey={r.symbolKey}
                      rankSlug={r.rankSlug}
                      primaryColor={
                        libraryRankFilter === r.rankSlug ? '#06070a' : r.accentColor || undefined
                      }
                      secondaryColor={r.accentColorSecondary || undefined}
                      size={11}
                    />
                    <span>{r.abbreviation}</span>
                  </button>
                ))}
              </div>

              {/* 2:3 Pilot CCG Card Grid */}
              <div className="grid grid-cols-2 gap-2 flex-1 min-h-0 overflow-y-auto pr-1 py-0.5">
                {filteredPilots.map((p) => (
                  <PilotCcgCard
                    key={p.pilotId}
                    pilot={p}
                    rank={ranksBySlug.get(p.rankSlug)}
                    faction={factionsByKey.get(p.factionSlug)}
                    factionLabel={nationLabelsByKey.get(p.factionSlug) ?? p.factionSlug}
                    doctrinesById={doctrinesById}
                    skillsById={skillsById}
                    perksById={perksById}
                    unitModifierRegistryMap={unitModifierRegistryMap}
                    selected={p.pilotId === pilotDraft.pilotId}
                    compact
                    onClick={() => requestSelectPilot(p)}
                  />
                ))}
                {filteredPilots.length === 0 && (
                  <div className="col-span-2 font-mono text-[11px] text-[var(--spa-text-muted)] py-8 text-center">
                    No pilots match this filter.
                  </div>
                )}
              </div>

              {/* Single-TX 5-Rank Squad + Evo Tree Quick Builder */}
              <div className="pt-2.5 border-t-2 border-[var(--spa-border-dim)] flex flex-col gap-1.5 shrink-0">
                <div className="font-mono text-[10px] font-bold uppercase text-[var(--spa-cyan)] flex items-center gap-1.5">
                  <Sparkles className="size-3.5" />
                  <span>[5-RANK SQUAD TX]</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={batchBaseSlug}
                    onChange={(e) => setBatchBaseSlug(e.target.value)}
                    placeholder="slug_prefix"
                    className="spa-input-deck h-7 px-2 font-mono text-[10px]"
                  />
                  <input
                    type="text"
                    value={batchBaseName}
                    onChange={(e) => setBatchBaseName(e.target.value)}
                    placeholder="Squad Name"
                    className="spa-input-deck h-7 px-2 text-[11px]"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="flex-1 min-w-0">
                    <TacticalSelect
                      compact
                      ariaLabel="Batch faction"
                      value={batchFaction}
                      onValueChange={setBatchFaction}
                      options={[
                        { value: 'independent', label: 'Independent' },
                        ...effectiveFactions.map((n) => ({
                          value: n.nationKey,
                          label: n.name,
                          colorDot: n.accentColor || undefined,
                        })),
                      ]}
                    />
                  </div>
                  <DeckButton
                    size="sm"
                    variant="cyan"
                    disabled={busy}
                    onClick={() => void handleCreateFiveRankSquadBatch()}
                  >
                    TX
                  </DeckButton>
                </div>
              </div>
            </aside>

            {/* COL 2 (232px-260px): Live CCG/Collector Card Preview + TacticalMediaSlots + Card Colors */}
            <div className="lg:w-[232px] xl:w-[260px] shrink-0 flex flex-col rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] min-h-0 overflow-hidden">
              <div className="shrink-0 px-3 pt-2.5 pb-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex items-center justify-between gap-2">
                <span className="font-mono text-[9px] font-bold uppercase text-[var(--spa-text-muted)]">
                  [LIVE 2:3 PREVIEW]
                </span>
                <ToggleGroup
                  value={[previewCardMode]}
                  onValueChange={(vals) => {
                    const next = vals[0] as 'ccg' | 'collector' | undefined;
                    if (next === 'ccg' || next === 'collector') setPreviewCardMode(next);
                  }}
                  variant="outline"
                  size="xs"
                  aria-label="Live card preview mode"
                >
                  <ToggleGroupItem
                    value="ccg"
                    className="h-5 px-2 font-display text-[9px] font-bold uppercase tracking-wider data-pressed:border-[var(--spa-amber)] data-pressed:bg-[var(--spa-amber-dim)] data-pressed:text-[var(--spa-amber-hot)]"
                  >
                    CCG
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="collector"
                    className="h-5 px-2 font-display text-[9px] font-bold uppercase tracking-wider data-pressed:border-[var(--spa-cyan)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:text-[var(--spa-cyan)]"
                  >
                    ART
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3">
                <div className="flex flex-col items-center">
                  <div className="w-full max-w-[232px]">
                    {previewCardMode === 'ccg' ? (
                      <PilotCcgCard
                        pilot={pilotDraft}
                        rank={selectedRank}
                        faction={selectedFaction}
                        factionLabel={
                          nationLabelsByKey.get(pilotDraft.factionSlug) ?? pilotDraft.factionSlug
                        }
                        doctrinesById={doctrinesById}
                        skillsById={skillsById}
                        perksById={perksById}
                        unitModifierRegistryMap={unitModifierRegistryMap}
                        cosmeticKit={cosmeticKitDraft}
                      />
                    ) : (
                      <PilotCollectorCard
                        pilot={pilotDraft}
                        rank={selectedRank}
                        faction={selectedFaction}
                        cosmeticKit={cosmeticKitDraft}
                      />
                    )}
                  </div>
                </div>

              <TacticalMediaSlot
                variant="portrait"
                category="portrait"
                label="Pilot Sprite"
                helperText="PNG/JPG/WebP • AI cutout → RGBA WebP"
                value={pilotDraft.portraitAssetKey}
                framing={activePortraitFraming}
                tags={[
                  'pilot',
                  pilotDraft.slug || 'draft',
                  pilotDraft.factionSlug || 'independent',
                ]}
                fit="contain"
                compact
                disabled={busy}
                pickerTitle="Select Pilot Sprite Asset"
                alphaCutout={{ defaultMode: 'ai', defaultAspect: 'portrait_3_4', maxDim: 1024 }}
                onChange={(path) =>
                  setPilotDraft((prev) => ({ ...prev, portraitAssetKey: path }))
                }
                onError={(msg) => setStatusMsg({ kind: 'err', text: msg })}
              />

              <TacticalMediaSlot
                variant="backdrop"
                category="backdrop"
                label="Card Backdrop"
                helperText="Bridge / deep-space bg"
                value={pilotDraft.backgroundAssetKey || ''}
                tags={[
                  'pilot_bg',
                  pilotDraft.slug || 'draft',
                  pilotDraft.factionSlug || 'independent',
                ]}
                fit="cover"
                compact
                disabled={busy}
                pickerTitle="Select Pilot Card Background"
                onChange={(path) =>
                  setPilotDraft((prev) => ({ ...prev, backgroundAssetKey: path }))
                }
                onError={(msg) => setStatusMsg({ kind: 'err', text: msg })}
              />

              {/* Compact Card Color Overrides */}
              <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2 flex flex-col gap-2">
                <div className="flex items-center gap-1.5 font-mono text-[9px] font-bold uppercase text-[var(--spa-amber-hot)]">
                  <Palette className="size-3" />
                  <span>[CARD COLOR OVERRIDES]</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                    FRAME
                  </span>
                  <div className="flex items-center gap-1">
                    <ColorSwatchPicker
                      value={
                        pilotDraft.cardFrameColor || selectedRank?.accentColor || '#9aa3b5'
                      }
                      onChange={(hex) =>
                        setPilotDraft((prev) => ({ ...prev, cardFrameColor: hex }))
                      }
                      title="Pilot Card Frame Color"
                      showHexLabel
                    />
                    {pilotDraft.cardFrameColor && (
                      <DeckIconButton
                        size="sm"
                        variant="outline"
                        title="Inherit Rank color"
                        onClick={() =>
                          setPilotDraft((prev) => ({ ...prev, cardFrameColor: '' }))
                        }
                      >
                        <RotateCcw className="size-3" />
                      </DeckIconButton>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                    RAIL
                  </span>
                  <div className="flex items-center gap-1">
                    <ColorSwatchPicker
                      value={
                        pilotDraft.cardRailColor || selectedFaction?.accentColor || '#00e5ff'
                      }
                      onChange={(hex) =>
                        setPilotDraft((prev) => ({ ...prev, cardRailColor: hex }))
                      }
                      title="Pilot Card Side-Rail Color"
                      showHexLabel
                    />
                    {pilotDraft.cardRailColor && (
                      <DeckIconButton
                        size="sm"
                        variant="outline"
                        title="Inherit Faction color"
                        onClick={() =>
                          setPilotDraft((prev) => ({ ...prev, cardRailColor: '' }))
                        }
                      >
                        <RotateCcw className="size-3" />
                      </DeckIconButton>
                    )}
                  </div>
                </div>
              </div>
              </div>
            </div>

            {/* COL 3 (Right Fluid Pane): Tabbed Inspector (Replaces 6 Default-Closed Accordions) */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] overflow-hidden">
              {/* Pilot Header & Quick Actions */}
              <div className="shrink-0 px-4 py-2.5 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <RankSymbolIcon
                    symbolKey={selectedRank?.symbolKey}
                    rankSlug={pilotDraft.rankSlug}
                    primaryColor={
                      pilotDraft.cardFrameColor || selectedRank?.accentColor || undefined
                    }
                    secondaryColor={selectedRank?.accentColorSecondary || undefined}
                    size={22}
                  />
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                      {pilotDraft.pilotId > 0
                        ? pilotDraft.name || `Pilot #${pilotDraft.pilotId}`
                        : 'Creating New Pilot'}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--spa-text-secondary)] truncate">
                      {pilotDraft.pilotId > 0 ? `#${pilotDraft.pilotId} · ` : ''}
                      {selectedRank
                        ? `${selectedRank.displayName} (R${selectedRank.rankOrder} · ${formatEnumLabel(
                            selectedRank.brainLayer
                          )})`
                        : pilotDraft.rankSlug}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {pilotDraft.pilotId > 0 && (
                    <>
                      <DeckButton
                        size="sm"
                        variant="emerald"
                        disabled={busy}
                        onClick={() => void handleGrantPilotToSelf(pilotDraft)}
                      >
                        <Gift className="size-3" />
                        <span>Grant +1</span>
                      </DeckButton>
                      <DeckButton
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() =>
                          setPendingConfirmDelete({
                            kind: 'pilot',
                            id: pilotDraft.pilotId,
                            name: pilotDraft.name || `Pilot #${pilotDraft.pilotId}`,
                            slug: pilotDraft.slug,
                          })
                        }
                      >
                        <Trash2 className="size-3" />
                        <span>Delete</span>
                      </DeckButton>
                    </>
                  )}
                </div>
              </div>

              {/* TacticalTabBar replacing 6 accordions */}
              <div className="shrink-0 px-3 pt-2 bg-[var(--spa-surface-well)] border-b-2 border-[var(--spa-border-dim)]">
                <TacticalTabBar
                  items={inspectorTabItems}
                  value={inspectorTab}
                  onChange={setInspectorTab}
                  size="sm"
                  className="border-b-0"
                />
              </div>

              {/* Active Inspector Tab Body */}
              <div
                className={
                  inspectorTab === 'cosmetics'
                    ? 'flex-1 min-h-0 overflow-hidden p-2.5 flex flex-col'
                    : 'flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4'
                }
              >
                {/* TAB: FRAMING (SpriteFramingDeck with Flip X) */}
                {inspectorTab === 'framing' && (
                  <SpriteFramingDeck
                    imagePath={pilotDraft.portraitAssetKey}
                    framing={activePortraitFraming}
                    defaultViewport="ccg"
                    disabled={busy}
                    alt={pilotDraft.name || 'Pilot sprite'}
                    onChange={(nextFraming) =>
                      setPilotDraft((prev) => ({
                        ...prev,
                        portraitFraming: nextFraming,
                      }))
                    }
                  />
                )}

                {/* TAB: SIGNATURE COSMETICS & COLLECTOR CARD STUDIO */}
                {inspectorTab === 'cosmetics' && (
                  <PilotCosmeticKitStudio
                    pilot={pilotDraft}
                    rank={selectedRank}
                    faction={selectedFaction}
                    allKits={cosmeticKits}
                    draftKit={cosmeticKitDraft}
                    busy={busy}
                    onChangeDraft={(next) => {
                      setCosmeticKitDraft(next);
                      setCosmeticKitDirty(Boolean(next));
                    }}
                    onBindExistingKit={(kit) => {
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
                    onCatalogUpdated={(kits, boundKit) => {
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
                )}

                {/* TAB: IDENTITY & LORE */}
                {inspectorTab === 'identity' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className={isPilotFieldDirty('name') ? 'spa-field-dirty p-1.5 -m-1.5' : undefined}>
                      <div className="flex items-center justify-between gap-1">
                        <Label className={fieldLabelCls}>Display Name *</Label>
                        {isPilotFieldDirty('name') && savedPilot && (
                          <button
                            type="button"
                            title="Undo name change"
                            onClick={() => setPilotDraft({ ...pilotDraft, name: savedPilot.name })}
                            className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                          >
                            <span>MOD</span>
                            <RotateCcw className="size-2.5" />
                          </button>
                        )}
                      </div>
                      <Input
                        value={pilotDraft.name}
                        onChange={(e) => setPilotDraft({ ...pilotDraft, name: e.target.value })}
                        placeholder="e.g. Vance Kestrel"
                        className={`${inputCls} ${isPilotFieldDirty('name') ? 'border-amber-400/80 text-amber-200' : ''}`}
                      />
                    </div>
                    <div className={isPilotFieldDirty('callsign') ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5' : undefined}>
                      <div className="flex items-center justify-between gap-1">
                        <Label className={fieldLabelCls}>Callsign</Label>
                        {isPilotFieldDirty('callsign') && savedPilot && (
                          <button
                            type="button"
                            title="Undo callsign change"
                            onClick={() => setPilotDraft({ ...pilotDraft, callsign: savedPilot.callsign })}
                            className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                          >
                            <span>MOD</span>
                            <RotateCcw className="size-2.5" />
                          </button>
                        )}
                      </div>
                      <Input
                        value={pilotDraft.callsign}
                        onChange={(e) => setPilotDraft({ ...pilotDraft, callsign: e.target.value })}
                        placeholder="e.g. IRON HAWK"
                        className={`${inputCls} ${isPilotFieldDirty('callsign') ? 'border-amber-400/80 text-amber-200' : ''}`}
                      />
                    </div>
                    <div className={isPilotFieldDirty('rankSlug') ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5' : undefined}>
                      <div className="flex items-center justify-between gap-1">
                        <Label className={fieldLabelCls}>Rank (DB-Driven) *</Label>
                        {isPilotFieldDirty('rankSlug') && savedPilot && (
                          <button
                            type="button"
                            title="Undo rank change"
                            onClick={() => handleRankChange(savedPilot.rankSlug)}
                            className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                          >
                            <span>{savedPilot.rankSlug}→{pilotDraft.rankSlug}</span>
                            <RotateCcw className="size-2.5" />
                          </button>
                        )}
                      </div>
                      <TacticalSelect
                        accent="amber"
                        dirty={isPilotFieldDirty('rankSlug')}
                        ariaLabel="Pilot rank"
                        value={pilotDraft.rankSlug}
                        onValueChange={handleRankChange}
                        options={catalog.ranks.map((r) => ({
                          value: r.rankSlug,
                          label: `${r.rankOrder}. ${r.displayName}`,
                          metaRight: formatEnumLabel(r.brainLayer),
                          colorDot: r.accentColor || undefined,
                        }))}
                      />
                    </div>
                    <div className={isPilotFieldDirty('factionSlug') ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5' : undefined}>
                      <div className="flex items-center justify-between gap-1">
                        <Label className={fieldLabelCls}>Faction (Canon Lore Nation)</Label>
                        {isPilotFieldDirty('factionSlug') && savedPilot && (
                          <button
                            type="button"
                            title="Undo faction change"
                            onClick={() => setPilotDraft({ ...pilotDraft, factionSlug: savedPilot.factionSlug })}
                            className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                          >
                            <span>MOD</span>
                            <RotateCcw className="size-2.5" />
                          </button>
                        )}
                      </div>
                      {effectiveFactions.length > 0 ? (
                        <TacticalSelect
                          accent="amber"
                          dirty={isPilotFieldDirty('factionSlug')}
                          ariaLabel="Pilot faction"
                          value={pilotDraft.factionSlug}
                          onValueChange={(val) =>
                            setPilotDraft({ ...pilotDraft, factionSlug: val })
                          }
                          options={[
                            { value: 'independent', label: 'Independent / Corsair' },
                            ...effectiveFactions.map((n) => ({
                              value: n.nationKey,
                              label: n.name,
                              colorDot: n.accentColor || undefined,
                            })),
                          ]}
                        />
                      ) : (
                        <Input
                          value={pilotDraft.factionSlug}
                          onChange={(e) =>
                            setPilotDraft({ ...pilotDraft, factionSlug: e.target.value })
                          }
                          placeholder="iun / voss_syndicates / cloud_leagues / vesper_monarchy"
                          className={monoInputCls}
                        />
                      )}
                    </div>
                    <div className={isPilotFieldDirty('slug') ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5' : undefined}>
                      <div className="flex items-center justify-between gap-1">
                        <Label className={fieldLabelCls}>Unique Slug *</Label>
                        {isPilotFieldDirty('slug') && savedPilot && (
                          <button
                            type="button"
                            title="Undo slug change"
                            onClick={() => setPilotDraft({ ...pilotDraft, slug: savedPilot.slug })}
                            className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                          >
                            <span>MOD</span>
                            <RotateCcw className="size-2.5" />
                          </button>
                        )}
                      </div>
                      <Input
                        value={pilotDraft.slug}
                        onChange={(e) => setPilotDraft({ ...pilotDraft, slug: e.target.value })}
                        placeholder="e.g. vance_kestrel_captain"
                        className={`${monoInputCls} ${isPilotFieldDirty('slug') ? 'border-amber-400/80 text-amber-200' : ''}`}
                      />
                    </div>
                    <div className={isPilotFieldDirty('loreCharacterGroup') ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5' : undefined}>
                      <div className="flex items-center justify-between gap-1">
                        <Label className={fieldLabelCls}>Lore Character Group</Label>
                        {isPilotFieldDirty('loreCharacterGroup') && savedPilot && (
                          <button
                            type="button"
                            title="Undo lore group change"
                            onClick={() => setPilotDraft({ ...pilotDraft, loreCharacterGroup: savedPilot.loreCharacterGroup })}
                            className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                          >
                            <span>MOD</span>
                            <RotateCcw className="size-2.5" />
                          </button>
                        )}
                      </div>
                      <Input
                        value={pilotDraft.loreCharacterGroup}
                        onChange={(e) =>
                          setPilotDraft({ ...pilotDraft, loreCharacterGroup: e.target.value })
                        }
                        placeholder="e.g. vance_kestrel (links promotions)"
                        className={`${monoInputCls} ${isPilotFieldDirty('loreCharacterGroup') ? 'border-amber-400/80 text-amber-200' : ''}`}
                      />
                    </div>
                    <div className={`md:col-span-2 ${isPilotFieldDirty('bio') ? 'ring-1 ring-amber-400/70 bg-amber-500/[0.06] spa-chamfer-sm p-1.5 -m-1.5' : ''}`}>
                      <div className="flex items-center justify-between gap-1">
                        <Label className={fieldLabelCls}>Bio / Tactical Lore</Label>
                        {isPilotFieldDirty('bio') && savedPilot && (
                          <button
                            type="button"
                            title="Undo bio change"
                            onClick={() => setPilotDraft({ ...pilotDraft, bio: savedPilot.bio })}
                            className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[9px] font-mono text-amber-200 cursor-pointer"
                          >
                            <span>MOD</span>
                            <RotateCcw className="size-2.5" />
                          </button>
                        )}
                      </div>
                      <Textarea
                        value={pilotDraft.bio}
                        onChange={(e) => setPilotDraft({ ...pilotDraft, bio: e.target.value })}
                        placeholder="Background dossier shown in inspection modals..."
                        rows={3}
                        className={cn(
                          'spa-input-deck w-full p-2 text-xs',
                          isPilotFieldDirty('bio') && 'spa-field-dirty'
                        )}
                      />
                    </div>
                  </div>
                )}

                {/* TAB: COMBAT ROLE & COMMAND SHIP AUXILIARIES */}
                {inspectorTab === 'combat' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <Label className={fieldLabelCls}>Preferred Unit Class (Affinity)</Label>
                      <TacticalSelect
                        compact
                        searchable
                        accent="amber"
                        ariaLabel="Preferred unit class"
                        value={pilotDraft.preferredUnitClass || '__none__'}
                        onValueChange={(val) =>
                          setPilotDraft({
                            ...pilotDraft,
                            preferredUnitClass: val === '__none__' ? '' : val,
                          })
                        }
                        options={[
                          { value: '__none__', label: 'None (Universal)' },
                          ...catalog.unitClasses.map((u) => ({
                            value: u.unitClass,
                            label: u.displayName,
                            metaRight: u.unitClass,
                          })),
                        ]}
                      />
                    </div>
                    <div>
                      <Label className={fieldLabelCls}>Formation Placement Preference</Label>
                      <TacticalSelect
                        compact
                        accent="amber"
                        ariaLabel="Formation placement"
                        value={pilotDraft.formationPlacementPref}
                        onValueChange={(val) =>
                          setPilotDraft({
                            ...pilotDraft,
                            formationPlacementPref: val as PilotFormationPlacement,
                          })
                        }
                        options={PLACEMENT_OPTIONS.map((p) => ({
                          value: p,
                          label: formatEnumLabel(p),
                        }))}
                      />
                    </div>

                    {/* Admiral-Tier Command Ship Auxiliaries */}
                    <div
                      className={cn(
                        'md:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-none border-2 border-[var(--spa-amber)]/50 bg-[var(--spa-surface-well)]',
                        !canConfigureAux && 'spa-hazard-hatch opacity-75'
                      )}
                    >
                      <div>
                        <Label className={fieldLabelCls}>
                          Command Ship Aux Cap {!canConfigureAux && '(ADMIRAL-TIER ONLY)'}
                        </Label>
                        <TacticalNumberInput
                          value={pilotDraft.commandShipAuxCap}
                          min={0}
                          max={12}
                          integer
                          unit="AUX"
                          size="sm"
                          disabled={!canConfigureAux}
                          ariaLabel="Command Ship Aux Cap"
                          onCommit={(commandShipAuxCap) =>
                            setPilotDraft({ ...pilotDraft, commandShipAuxCap })
                          }
                        />
                      </div>
                      <div>
                        <Label className={fieldLabelCls}>Command Ship Aux Unit Class</Label>
                        <TacticalSelect
                          compact
                          searchable
                          accent="amber"
                          ariaLabel="Command ship aux unit class"
                          disabled={!canConfigureAux}
                          value={pilotDraft.commandShipAuxUnitClass || '__none__'}
                          onValueChange={(val) =>
                            setPilotDraft({
                              ...pilotDraft,
                              commandShipAuxUnitClass: val === '__none__' ? '' : val,
                            })
                          }
                          options={[
                            { value: '__none__', label: 'None' },
                            ...catalog.unitClasses.map((u) => ({
                              value: u.unitClass,
                              label: u.displayName,
                              metaRight: u.unitClass,
                            })),
                          ]}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB: COMMS & AVAILABILITY */}
                {inspectorTab === 'comms' && (
                  <div className="flex flex-col gap-3">
                    <div>
                      <Label className={fieldLabelCls}>Comms Pack Key</Label>
                      <input
                        type="text"
                        value={pilotDraft.commsPackKey}
                        onChange={(e) =>
                          setPilotDraft({ ...pilotDraft, commsPackKey: e.target.value })
                        }
                        placeholder="e.g. comms_pack_iun_01"
                        className={monoInputCls}
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <TacticalSwitchRow
                        label="Starter Roster"
                        description="Included in new player starter grants"
                        checked={pilotDraft.isStarter}
                        onCheckedChange={(v) => setPilotDraft({ ...pilotDraft, isStarter: v })}
                        size="sm"
                        accent="cyan"
                      />
                      <TacticalSwitchRow
                        label="Enabled In Game"
                        description="Available for Barracks, Packs & Missions"
                        checked={pilotDraft.isEnabled}
                        onCheckedChange={(v) => setPilotDraft({ ...pilotDraft, isEnabled: v })}
                        size="sm"
                        accent="emerald"
                      />
                    </div>
                  </div>
                )}

                {/* TAB: RANK-ELIGIBLE AI DOCTRINES */}
                {inspectorTab === 'doctrines' && (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--spa-text-secondary)]">
                      <span>
                        [{selectedRank?.displayName ?? 'RANK'} · {legalDoctrines.length} ELIGIBLE]
                      </span>
                      <span className="px-1.5 py-0.5 bg-[var(--spa-emerald)] text-[#06070a] font-bold">
                        [{equippedLegalDoctrineCount} EQUIPPED]
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {legalDoctrines.map((d) => {
                        const on = pilotDraft.doctrineIds.includes(d.doctrineId);
                        return (
                          <button
                            key={d.doctrineId}
                            type="button"
                            onClick={() => toggleId('doctrineIds', d.doctrineId)}
                            className={cn(
                              'p-2.5 rounded-none border-2 text-left spa-snap cursor-pointer',
                              on
                                ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-text-primary)]'
                                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-bold truncate flex items-center gap-1.5">
                                {on && <Check className="size-3.5 text-[var(--spa-emerald)] shrink-0" />}
                                {d.displayName}
                              </span>
                              <span className="px-1 py-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[9px] uppercase shrink-0">
                                {formatEnumLabel(d.brainLayer)} · R{d.minRankOrder}+
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-[var(--spa-text-muted)] mt-1 truncate">
                              {d.formationShape !== 'none'
                                ? `${formatEnumLabel(d.formationShape)} · `
                                : ''}
                              {formatEnumLabel(d.targetPriority)} · {formatEnumLabel(d.tacticalManeuver)}
                            </div>
                          </button>
                        );
                      })}
                      {legalDoctrines.length === 0 && (
                        <div className="col-span-full font-mono text-xs text-[var(--spa-text-muted)] py-4">
                          No enabled doctrines configured for {selectedRank?.displayName ?? 'this rank'}.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB: RANK-ELIGIBLE COMBAT SKILLS */}
                {inspectorTab === 'skills' && (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--spa-text-secondary)]">
                      <span>
                        [{selectedRank?.displayName ?? `R${selectedRankOrder}`} · MAX 4 ACTIVE IN 60HZ]
                      </span>
                      <span className="px-1.5 py-0.5 bg-[var(--spa-cyan)] text-[#06070a] font-bold">
                        [{equippedLegalSkillCount} EQUIPPED]
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {legalSkills.map((s) => {
                        const on = pilotDraft.skillIds.includes(s.skillId);
                        return (
                          <button
                            key={s.skillId}
                            type="button"
                            onClick={() => toggleId('skillIds', s.skillId)}
                            className={cn(
                              'p-2.5 rounded-none border-2 text-left spa-snap cursor-pointer',
                              on
                                ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-text-primary)]'
                                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-bold truncate flex items-center gap-1.5">
                                {on && <Check className="size-3.5 text-[var(--spa-cyan)] shrink-0" />}
                                {s.displayName}
                              </span>
                              <span className="px-1 py-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[9px] shrink-0">
                                R{s.minRankOrder}+ · {s.cooldownSec}s CD
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-[var(--spa-text-muted)] mt-1 truncate">
                              {formatEnumLabel(s.triggerType)} ({formatEnumLabel(s.scopeType)}) →{' '}
                              <span className="text-[var(--spa-cyan)]">
                                {formatSkillModifierSummary(s, unitModifierRegistryMap, 3)}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                      {legalSkills.length === 0 && (
                        <div className="col-span-full font-mono text-xs text-[var(--spa-text-muted)] py-4">
                          No enabled combat skills configured for {selectedRank?.displayName ?? 'this rank'}.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB: RANK-ELIGIBLE PASSIVES, AURAS & CHAIN PERKS */}
                {inspectorTab === 'perks' && (
                  <div className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-[var(--spa-text-secondary)]">
                      <span>
                        [{selectedRank?.displayName ?? `R${selectedRankOrder}`} · PASSIVES &amp; CHAIN PERKS]
                      </span>
                      <span className="px-1.5 py-0.5 bg-[var(--spa-magenta)] text-[#06070a] font-bold">
                        [{equippedLegalPerkCount} EQUIPPED]
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                      {legalPerks.map((p) => {
                        const on = pilotDraft.perkIds.includes(p.perkId);
                        return (
                          <button
                            key={p.perkId}
                            type="button"
                            onClick={() => toggleId('perkIds', p.perkId)}
                            className={cn(
                              'p-2.5 rounded-none border-2 text-left spa-snap cursor-pointer',
                              on
                                ? 'border-[var(--spa-magenta)] bg-[var(--spa-magenta-dim)] text-[var(--spa-text-primary)]'
                                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
                            )}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-bold truncate flex items-center gap-1.5">
                                {on && <Check className="size-3.5 text-[var(--spa-magenta)] shrink-0" />}
                                {p.displayName}
                              </span>
                              <span className="px-1 py-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] font-mono text-[9px] shrink-0">
                                {formatEnumLabel(p.perkCategory)} · R{p.minRankOrder}+
                              </span>
                            </div>
                            <div className="font-mono text-[10px] text-[var(--spa-text-muted)] mt-1 truncate">
                              {formatPerkModifierSummary(p, unitModifierRegistryMap, 3)} (
                              {formatEnumLabel(p.scopeType)})
                              {p.requiresPreferredClass ? ' · PrefHull' : ''}
                              {p.requiresFullChain ? ' · 5/5 Chain' : ''}
                            </div>
                          </button>
                        );
                      })}
                      {legalPerks.length === 0 && (
                        <div className="col-span-full font-mono text-xs text-[var(--spa-text-muted)] py-4">
                          No enabled perks configured for {selectedRank?.displayName ?? 'this rank'}.
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bottom Chyron Commit Bar for Pilot Studio */}
          <WorkbenchCommitBar
            dirtyCount={pilotDirtyCount}
            invalidReason={pilotInvalidReason}
            saving={busy}
            statusMessage={statusMsg?.kind === 'ok' ? statusMsg.text : null}
            errorMessage={statusMsg?.kind === 'err' ? statusMsg.text : null}
            onDismissToast={() => setStatusMsg(null)}
            onDiscard={
              pilotDirtyCount > 0 ? () => resetPilotDraftTo(baselinePilot) : undefined
            }
            onCommit={() => void handleSavePilot()}
            commitLabel="SAVE PILOT"
            alwaysVisible
            hotkeysDisabled={pendingConfirmDelete !== null || pendingPilotSwitch !== null}
          />
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 3: VISUAL LINEAR EVO TREE EDITOR                             */}
      {/* ==================================================================== */}
      {subTab === 'evo' && catalog && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-4">
          <div className="shrink-0 max-h-[46%] rounded-lg border border-slate-800 bg-slate-950/75 p-5 flex flex-col gap-4 overflow-y-auto">
            <div>
              <h3 className="text-sm font-semibold text-amber-300">
                Add or Update Linear Promotion Edge
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Promotion strictly requires an upward rank jump; Grand Admiral evolution is blocked at both UI and database levels.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
              <div className="md:col-span-2">
                <Label className={fieldLabelCls}>Source Pilot</Label>
                <TacticalSelect
                  searchable
                  accent="amber"
                  ariaLabel="Source pilot"
                  value={String(evoSourceId)}
                  onValueChange={(val) => setEvoSourceId(parseInt(val, 10) || 0)}
                  options={[
                    { value: '0', label: 'Select source pilot...' },
                    ...catalog.pilots.map((p) => ({
                      value: String(p.pilotId),
                      label: `#${p.pilotId} ${p.name}`,
                      badge: p.rankSlug,
                    })),
                  ]}
                />
              </div>
              <div className="md:col-span-2">
                <Label className={fieldLabelCls}>Target Pilot (Promoted)</Label>
                <TacticalSelect
                  searchable
                  accent="amber"
                  ariaLabel="Target pilot"
                  value={String(evoTargetId)}
                  onValueChange={(val) => setEvoTargetId(parseInt(val, 10) || 0)}
                  options={[
                    { value: '0', label: 'Select target pilot...' },
                    ...catalog.pilots.map((p) => {
                      const rk = ranksBySlug.get(p.rankSlug);
                      const blocked = p.rankSlug === 'grand_admiral' || !rk?.canEvolveInto;
                      return {
                        value: String(p.pilotId),
                        label: `#${p.pilotId} ${p.name}${blocked ? ' [NO EVO]' : ''}`,
                        badge: p.rankSlug,
                        disabled: blocked,
                      };
                    }),
                  ]}
                />
              </div>
              <div>
                <Label className={fieldLabelCls}>Duplicate Cost</Label>
                <Input
                  type="number"
                  min={0}
                  value={evoDupeCost}
                  onChange={(e) => setEvoDupeCost(parseInt(e.target.value || '0', 10) || 0)}
                  className={monoInputCls}
                />
              </div>
              <div>
                <Button
                  type="button"
                  disabled={busy || Boolean(evoValidationError) || !evoSourceId || !evoTargetId}
                  onClick={() => void handleSaveEvoEdge()}
                  className="h-9 w-full text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
                >
                  <Save className="size-3.5 mr-1.5" />
                  Link Edge
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 max-w-md">
              <div>
                <Label className={fieldLabelCls}>Tier 1 Resource</Label>
                <Input
                  type="number"
                  min={0}
                  value={evoTier1}
                  onChange={(e) => setEvoTier1(parseInt(e.target.value || '0', 10) || 0)}
                  className={monoInputCls}
                />
              </div>
              <div>
                <Label className={fieldLabelCls}>Tier 2 Resource</Label>
                <Input
                  type="number"
                  min={0}
                  value={evoTier2}
                  onChange={(e) => setEvoTier2(parseInt(e.target.value || '0', 10) || 0)}
                  className={monoInputCls}
                />
              </div>
              <div>
                <Label className={fieldLabelCls}>Tier 3 Resource</Label>
                <Input
                  type="number"
                  min={0}
                  value={evoTier3}
                  onChange={(e) => setEvoTier3(parseInt(e.target.value || '0', 10) || 0)}
                  className={monoInputCls}
                />
              </div>
            </div>

            {evoValidationError && (
              <div className="text-xs text-rose-300 flex items-center gap-1.5">
                <AlertTriangle className="size-4" />
                {evoValidationError}
              </div>
            )}
          </div>

          {/* Visual Linear Chains */}
          <div className="flex-1 min-h-0 rounded-lg border border-slate-800 bg-slate-950/75 p-5 flex flex-col gap-3 overflow-hidden">
            <h3 className="shrink-0 text-sm font-semibold text-cyan-300">
              Active Linear Evolution Chains ({evoChains.length})
            </h3>
            <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-3">
            {evoChains.length === 0 && (
              <div className="text-xs text-slate-400">No evolution chains configured yet.</div>
            )}
            {evoChains.map((ch, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center gap-2.5 p-3.5 rounded-md border border-slate-800 bg-slate-900/60"
              >
                {ch.nodes.map((node, ni) => {
                  const edge = ch.edges[ni];
                  const rk = ranksBySlug.get(node.rankSlug);
                  return (
                    <React.Fragment key={node.pilotId}>
                      <div className="px-3 py-2 rounded-md border border-amber-500/35 bg-slate-950 flex items-center gap-2">
                        <RankSymbolIcon
                          symbolKey={rk?.symbolKey}
                          rankSlug={node.rankSlug}
                          primaryColor={rk?.accentColor || undefined}
                          secondaryColor={rk?.accentColorSecondary || undefined}
                          size={18}
                        />
                        <div>
                          <div className="text-xs font-semibold text-slate-100">{node.name}</div>
                          <div className="text-[11px] font-mono text-slate-400">
                            #{node.pilotId} · {rk?.displayName ?? node.rankSlug}
                          </div>
                        </div>
                      </div>
                      {edge && (
                        <div className="flex items-center gap-1.5 text-xs font-mono text-cyan-300">
                          <ArrowRight className="size-4" />
                          <span>
                            {edge.dupeCost}x dupes
                            {Object.keys(edge.resourceCosts || {}).length > 0
                              ? ` · ${Object.entries(edge.resourceCosts)
                                  .filter(([, v]) => v > 0)
                                  .map(([k, v]) => `${k}:${v}`)
                                  .join(' ')}`
                              : ''}
                          </span>
                          <InlineConfirmArm
                            disabled={busy}
                            onConfirm={() => void handleDeleteEvoEdge(edge.evoId)}
                            ariaLabel={`Delete evolution edge #${edge.evoId}`}
                            className="ml-1"
                          />
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            ))}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 3: REQUISITION PACK STUDIO & DISMANTLE YIELDS                */}
      {/* ==================================================================== */}
      {subTab === 'packs' && catalog && (
        <SPAPilotPacksEditor
          catalog={catalog}
          onCatalogUpdated={applyCatalogUpdate}
          onNotify={setStatusMsg}
        />
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 4: 100% DATA-DRIVEN RANKS & MASTER CATALOGS                  */}
      {/* ==================================================================== */}
      {subTab === 'catalog' && catalog && (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
          <div className="shrink-0 flex flex-wrap items-center gap-2">
            {(['ranks', 'doctrines', 'skills', 'perks'] as const).map((v) => (
              <Button
                key={v}
                type="button"
                size="sm"
                variant={catalogView === v ? 'default' : 'outline'}
                onClick={() => setCatalogView(v)}
                className={
                  catalogView === v
                    ? 'h-8 px-3.5 text-xs font-semibold capitalize bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer'
                    : 'h-8 px-3.5 text-xs font-medium capitalize border-slate-700 bg-slate-900/80 text-slate-200 cursor-pointer'
                }
              >
                {v}
              </Button>
            ))}
          </div>

          {catalogView === 'ranks' && (
            <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 h-full min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
                {catalog.ranks.map((r) => {
                  const personalCount = doctrineCounts.byRankOrder.get(r.rankOrder) ?? 0;
                  return (
                    <div
                      key={r.rankSlug}
                      role="button"
                      tabIndex={0}
                      onClick={() => setRankDraft({ ...r })}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setRankDraft({ ...r });
                        }
                      }}
                      className={`p-3 rounded-lg border text-left transition cursor-pointer flex items-center gap-3 ${
                        rankDraft?.rankSlug === r.rankSlug
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                      }`}
                    >
                      <div
                        className="size-10 rounded-full border-2 flex items-center justify-center shrink-0 bg-slate-950"
                        style={{ borderColor: r.accentColor || '#64748b' }}
                      >
                        <RankSymbolIcon
                          symbolKey={r.symbolKey}
                          rankSlug={r.rankSlug}
                          primaryColor={r.accentColor || undefined}
                          secondaryColor={r.accentColorSecondary || undefined}
                          size={24}
                          variant="medallion"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-slate-100 truncate">
                            {r.rankOrder}. {r.displayName} ({r.abbreviation})
                          </span>
                          <span className="text-xs font-mono text-amber-300 shrink-0">
                            {formatEnumLabel(r.brainLayer)}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 font-mono">
                          Squad {r.maxPerSquad} · Batt {r.maxPerBattalion ?? '∞'} · Fleet{' '}
                          {r.maxPerFleet ?? '∞'} · CmdShip:{r.canPilotCommandShip ? 'Y' : 'N'}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDoctrineFilter(`rank:${r.rankOrder}`);
                              setCatalogView('doctrines');
                            }}
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-mono font-medium bg-amber-500/15 text-amber-200 border border-amber-500/35 hover:bg-amber-500/25 transition cursor-pointer"
                            title={`Filter Doctrine Catalog to ${r.displayName} (${r.brainLayer})`}
                          >
                            {personalCount} {r.rankOrder === 1 ? 'personal' : 'officer'}
                          </button>
                          {r.rankOrder === 1 && doctrineCounts.degraded > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDoctrineFilter('degraded');
                                setCatalogView('doctrines');
                              }}
                              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-mono font-medium bg-orange-500/15 text-orange-200 border border-orange-500/35 hover:bg-orange-500/25 transition cursor-pointer"
                              title="Filter Doctrine Catalog to Degraded Officer Defaults"
                            >
                              +{doctrineCounts.degraded} degraded
                            </button>
                          )}
                          {r.rankOrder === 1 && doctrineCounts.drone > 0 && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDoctrineFilter('drone');
                                setCatalogView('doctrines');
                              }}
                              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-mono font-medium bg-cyan-500/15 text-cyan-200 border border-cyan-500/35 hover:bg-cyan-500/25 transition cursor-pointer"
                              title="Filter Doctrine Catalog to Class-Locked Drone Fallbacks"
                            >
                              +{doctrineCounts.drone} drone
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div className="text-[11px] font-mono text-slate-400 px-1 pt-1 flex items-center justify-between">
                  <span>Total catalog doctrines: {doctrineCounts.total}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setDoctrineFilter('all');
                      setCatalogView('doctrines');
                    }}
                    className="text-amber-300 hover:text-amber-200 underline cursor-pointer"
                  >
                    View all →
                  </button>
                </div>
              </div>

              {rankDraft && (
                <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 flex flex-col gap-4">
                  <div className="flex items-center gap-3 border-b border-slate-800 pb-3">
                    <div
                      className="size-12 rounded-full border-2 flex items-center justify-center shrink-0 bg-slate-950"
                      style={{ borderColor: rankDraft.accentColor || '#64748b' }}
                    >
                      <RankSymbolIcon
                        symbolKey={rankDraft.symbolKey}
                        rankSlug={rankDraft.rankSlug}
                        primaryColor={rankDraft.accentColor || undefined}
                        secondaryColor={rankDraft.accentColorSecondary || undefined}
                        size={30}
                        variant="medallion"
                      />
                    </div>
                    <div>
                      <div className="text-sm font-bold text-slate-100">
                        {rankDraft.displayName} ({rankDraft.rankSlug})
                      </div>
                      <div className="text-xs text-slate-400">
                        Configure global SVG rank insignia, metallic card colors, and roster caps
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <Label className={fieldLabelCls}>Display Name</Label>
                      <Input
                        value={rankDraft.displayName}
                        onChange={(e) => setRankDraft({ ...rankDraft, displayName: e.target.value })}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <Label className={fieldLabelCls}>Rank Symbol SVG</Label>
                      <TacticalSelect
                        accent="amber"
                        ariaLabel="Rank symbol SVG"
                        value={rankDraft.symbolKey || '__default__'}
                        onValueChange={(val) =>
                          setRankDraft({
                            ...rankDraft,
                            symbolKey: val === '__default__' ? '' : val,
                          })
                        }
                        options={[
                          { value: '__default__', label: 'Default / Fallback' },
                          ...RANK_SYMBOL_OPTIONS.map((opt) => ({
                            value: opt.key,
                            label: opt.label,
                            metaRight: opt.key,
                          })),
                        ]}
                      />
                    </div>

                    {/* Metallic Rank Colors via Color Creator */}
                    <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-md border border-slate-800 bg-slate-900/60 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-medium text-slate-200">
                            Primary Metallic Color
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Card frame highlight &amp; rank SVG top
                          </div>
                        </div>
                        <ColorSwatchPicker
                          value={rankDraft.accentColor || '#94a3b8'}
                          onChange={(hex) => setRankDraft({ ...rankDraft, accentColor: hex })}
                          title={`${rankDraft.displayName} Primary Color`}
                          showHexLabel
                        />
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-medium text-slate-200">
                            Secondary Metallic Color
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Gradient shadow / dual-tone trim
                          </div>
                        </div>
                        <ColorSwatchPicker
                          value={rankDraft.accentColorSecondary || '#64748b'}
                          onChange={(hex) =>
                            setRankDraft({ ...rankDraft, accentColorSecondary: hex })
                          }
                          title={`${rankDraft.displayName} Secondary Color`}
                          showHexLabel
                        />
                      </div>
                    </div>

                    <div>
                      <Label className={fieldLabelCls}>Max / Squad</Label>
                      <Input
                        type="number"
                        min={1}
                        max={5}
                        value={rankDraft.maxPerSquad}
                        onChange={(e) =>
                          setRankDraft({
                            ...rankDraft,
                            maxPerSquad: parseInt(e.target.value || '1', 10) || 1,
                          })
                        }
                        className={monoInputCls}
                      />
                    </div>
                    <div>
                      <Label className={fieldLabelCls}>Max / Battalion (blank = ∞)</Label>
                      <Input
                        type="number"
                        min={1}
                        value={rankDraft.maxPerBattalion ?? ''}
                        onChange={(e) =>
                          setRankDraft({
                            ...rankDraft,
                            maxPerBattalion:
                              e.target.value === '' ? null : parseInt(e.target.value, 10) || 1,
                          })
                        }
                        className={monoInputCls}
                      />
                    </div>
                    <div>
                      <Label className={fieldLabelCls}>Max / Fleet (blank = ∞)</Label>
                      <Input
                        type="number"
                        min={1}
                        value={rankDraft.maxPerFleet ?? ''}
                        onChange={(e) =>
                          setRankDraft({
                            ...rankDraft,
                            maxPerFleet:
                              e.target.value === '' ? null : parseInt(e.target.value, 10) || 1,
                          })
                        }
                        className={monoInputCls}
                      />
                    </div>
                    <div className="flex flex-col gap-2.5 justify-center">
                      <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                        <Switch
                          checked={rankDraft.canPilotCommandShip}
                          onCheckedChange={(v) =>
                            setRankDraft({ ...rankDraft, canPilotCommandShip: v })
                          }
                        />
                        Can Pilot Command Ship
                      </label>
                      <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                        <Switch
                          checked={rankDraft.canEvolveInto}
                          disabled={rankDraft.rankSlug === 'grand_admiral'}
                          onCheckedChange={(v) =>
                            setRankDraft({ ...rankDraft, canEvolveInto: v })
                          }
                        />
                        Can Evolve Into
                      </label>
                    </div>
                  </div>

                  <div className="flex justify-end pt-2 border-t border-slate-800">
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setStatusMsg(null);
                        try {
                          const res = await saveAdminPilotRank(rankDraft);
                          applyCatalogUpdate(res.catalog);
                          const updated = res.catalog.ranks.find(
                            (r) => r.rankSlug === rankDraft.rankSlug
                          );
                          if (updated) setRankDraft(updated);
                          setStatusMsg({ kind: 'ok', text: `Saved rank ${rankDraft.displayName}` });
                        } catch (err) {
                          setStatusMsg({
                            kind: 'err',
                            text: err instanceof Error ? err.message : String(err),
                          });
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="h-9 px-4 text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      <Save className="size-3.5 mr-1.5" />
                      Save Rank Config
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {catalogView === 'doctrines' && (
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
              {/* Quick Filter Pills (100% DB-driven from spa_pilot_ranks + spa_catalog_doctrines) */}
              <div className="shrink-0 flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDoctrineFilter('all')}
                  className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
                    doctrineFilter === 'all'
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                      : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-slate-500'
                  }`}
                >
                  All ({doctrineCounts.total})
                </button>
                {catalog.ranks.map((r) => {
                  const key: DoctrineFilterKey = `rank:${r.rankOrder}`;
                  const cnt = doctrineCounts.byRankOrder.get(r.rankOrder) ?? 0;
                  return (
                    <button
                      key={r.rankSlug}
                      type="button"
                      onClick={() => setDoctrineFilter(key)}
                      className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
                        doctrineFilter === key
                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                          : 'bg-slate-900/80 text-slate-300 border-slate-700 hover:border-slate-500'
                      }`}
                    >
                      {r.abbreviation} ({r.brainLayer}) · {cnt}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setDoctrineFilter('degraded')}
                  className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
                    doctrineFilter === 'degraded'
                      ? 'bg-orange-500 text-slate-950 border-orange-400 font-semibold'
                      : 'bg-slate-900/80 text-orange-200 border-orange-500/40 hover:border-orange-400'
                  }`}
                >
                  Degraded Defaults ({doctrineCounts.degraded})
                </button>
                <button
                  type="button"
                  onClick={() => setDoctrineFilter('drone')}
                  className={`h-7 px-2.5 rounded-md text-xs font-mono border transition cursor-pointer ${
                    doctrineFilter === 'drone'
                      ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-semibold'
                      : 'bg-slate-900/80 text-cyan-200 border-cyan-500/40 hover:border-cyan-400'
                  }`}
                >
                  Drone Fallbacks ({doctrineCounts.drone})
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-5 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setDoctrineDraft(emptyDoctrine())}
                    className="h-8 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
                  >
                    <Plus className="size-3.5 mr-1" /> New Doctrine
                  </Button>
                  <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
                  {filteredCatalogDoctrines.map((d) => (
                    <button
                      key={d.doctrineId}
                      type="button"
                      onClick={() => setDoctrineDraft({ ...d })}
                      className={`p-3 rounded-md border text-left cursor-pointer transition ${
                        doctrineDraft.doctrineId === d.doctrineId
                          ? 'border-amber-400 bg-amber-500/15'
                          : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex justify-between gap-2 items-start">
                        <span className="text-sm font-semibold text-slate-100">{d.displayName}</span>
                        <span className="text-xs font-mono text-amber-300 shrink-0">
                          {formatEnumLabel(d.brainLayer)} · R{d.minRankOrder}+
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <span className="text-xs font-mono text-slate-400">{d.slug}</span>
                        {isDegradedOfficerDefault(d) && (
                          <Badge className="h-4 px-1.5 text-[10px] bg-orange-500/20 text-orange-200 border border-orange-500/40">
                            Degraded Default
                          </Badge>
                        )}
                        {d.isEnsignDefault && d.brainLayer === 'base_loop' && (
                          <Badge className="h-4 px-1.5 text-[10px] bg-sky-500/20 text-sky-200 border border-sky-500/40">
                            Default Base Loop
                          </Badge>
                        )}
                        {d.isDroneFallback && (
                          <Badge className="h-4 px-1.5 text-[10px] bg-cyan-500/20 text-cyan-200 border border-cyan-500/40">
                            Drone Fallback
                          </Badge>
                        )}
                        {!d.isEnabled && (
                          <Badge className="h-4 px-1.5 text-[10px] bg-slate-700/60 text-slate-300 border border-slate-600">
                            Disabled
                          </Badge>
                        )}
                      </div>
                    </button>
                  ))}
                  {filteredCatalogDoctrines.length === 0 && (
                    <div className="p-4 rounded-md border border-dashed border-slate-800 text-xs text-slate-400 text-center">
                      No doctrines match this filter.
                    </div>
                  )}
                  </div>
                </div>

                <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
                  <div>
                    <Label className={fieldLabelCls}>Slug</Label>
                    <Input
                      value={doctrineDraft.slug}
                      onChange={(e) => setDoctrineDraft({ ...doctrineDraft, slug: e.target.value })}
                      className={monoInputCls}
                    />
                  </div>
                  <div>
                    <Label className={fieldLabelCls}>Display Name</Label>
                    <Input
                      value={doctrineDraft.displayName}
                      onChange={(e) =>
                        setDoctrineDraft({ ...doctrineDraft, displayName: e.target.value })
                      }
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label className={fieldLabelCls}>Description</Label>
                    <Textarea
                      rows={2}
                      value={doctrineDraft.description}
                      onChange={(e) =>
                        setDoctrineDraft({ ...doctrineDraft, description: e.target.value })
                      }
                      placeholder="Concise operational summary of this AI doctrine..."
                      className="w-full rounded-md bg-slate-950/90 border border-slate-700/90 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400 focus:ring-1 focus:ring-amber-400/40"
                    />
                  </div>
                  <div>
                    <Label className={fieldLabelCls}>Brain Layer</Label>
                    <TacticalSelect
                      accent="amber"
                      ariaLabel="Doctrine brain layer"
                      value={doctrineDraft.brainLayer}
                      onValueChange={(val) =>
                        setDoctrineDraft({
                          ...doctrineDraft,
                          brainLayer: val as PilotBrainLayer,
                        })
                      }
                      options={BRAIN_LAYERS.map((l) => ({
                        value: l,
                        label: formatEnumLabel(l),
                      }))}
                    />
                  </div>
                  <div>
                    <Label className={fieldLabelCls}>Min Rank Order (1..6)</Label>
                    <Input
                      type="number"
                      min={1}
                      max={6}
                      disabled={doctrineDraft.isEnsignDefault}
                      value={doctrineDraft.minRankOrder}
                      onChange={(e) =>
                        setDoctrineDraft({
                          ...doctrineDraft,
                          minRankOrder: parseInt(e.target.value || '1', 10) || 1,
                        })
                      }
                      className={monoInputCls}
                    />
                  </div>
                  <div>
                    <Label className={fieldLabelCls}>Target Priority</Label>
                    <TacticalSelect
                      accent="amber"
                      ariaLabel="Target priority"
                      value={doctrineDraft.targetPriority}
                      onValueChange={(val) =>
                        setDoctrineDraft({ ...doctrineDraft, targetPriority: val })
                      }
                      options={TARGET_PRIORITIES.map((x) => ({
                        value: x,
                        label: formatEnumLabel(x),
                      }))}
                    />
                  </div>
                  <div>
                    <Label className={fieldLabelCls}>Tactical Maneuver</Label>
                    <TacticalSelect
                      accent="amber"
                      ariaLabel="Tactical maneuver"
                      value={doctrineDraft.tacticalManeuver}
                      onValueChange={(val) =>
                        setDoctrineDraft({ ...doctrineDraft, tacticalManeuver: val })
                      }
                      options={TACTICAL_MANEUVERS.map((x) => ({
                        value: x,
                        label: formatEnumLabel(x),
                      }))}
                    />
                  </div>
                  <div>
                    <Label className={fieldLabelCls}>Macro Objective</Label>
                    <TacticalSelect
                      accent="amber"
                      ariaLabel="Macro objective"
                      value={doctrineDraft.macroObjective}
                      onValueChange={(val) =>
                        setDoctrineDraft({ ...doctrineDraft, macroObjective: val })
                      }
                      options={MACRO_OBJECTIVES.map((x) => ({
                        value: x,
                        label: formatEnumLabel(x),
                      }))}
                    />
                  </div>
                  <div>
                    <Label className={fieldLabelCls}>Formation Shape</Label>
                    <TacticalSelect
                      accent="amber"
                      ariaLabel="Formation shape"
                      value={doctrineDraft.formationShape}
                      onValueChange={(val) =>
                        setDoctrineDraft({ ...doctrineDraft, formationShape: val })
                      }
                      options={FORMATION_SHAPES.map((x) => ({
                        value: x,
                        label: formatEnumLabel(x),
                      }))}
                    />
                  </div>
                  <div>
                    <Label className={fieldLabelCls}>Formation Placement</Label>
                    <TacticalSelect
                      accent="amber"
                      ariaLabel="Formation placement"
                      value={doctrineDraft.formationPlacement}
                      onValueChange={(val) =>
                        setDoctrineDraft({
                          ...doctrineDraft,
                          formationPlacement: val as PilotFormationPlacement,
                        })
                      }
                      options={PLACEMENT_OPTIONS.map((x) => ({
                        value: x,
                        label: formatEnumLabel(x),
                      }))}
                    />
                  </div>
                  <TacticalSliderField
                    label="Spacing"
                    value={doctrineDraft.spacingPx}
                    onChange={(spacingPx) => setDoctrineDraft({ ...doctrineDraft, spacingPx })}
                    min={0}
                    max={500}
                    step={2}
                    integer
                    unit="PX"
                    accent="cyan"
                  />
                  <TacticalSliderField
                    label="Aggression"
                    value={doctrineDraft.aggression}
                    onChange={(aggression) => setDoctrineDraft({ ...doctrineDraft, aggression })}
                    min={0}
                    max={1}
                    step={0.05}
                    accent="amber"
                  />
                  <TacticalSliderField
                    label="Caution"
                    value={doctrineDraft.caution}
                    onChange={(caution) => setDoctrineDraft({ ...doctrineDraft, caution })}
                    min={0}
                    max={1}
                    step={0.05}
                    accent="cyan"
                  />
                  <TacticalSliderField
                    label="Cohesion Weight"
                    value={doctrineDraft.cohesionWeight}
                    onChange={(cohesionWeight) =>
                      setDoctrineDraft({ ...doctrineDraft, cohesionWeight })
                    }
                    min={0}
                    max={1}
                    step={0.05}
                    accent="emerald"
                  />
                  <TacticalSliderField
                    label="Disengage HP %"
                    value={doctrineDraft.disengageHpPct}
                    onChange={(disengageHpPct) =>
                      setDoctrineDraft({ ...doctrineDraft, disengageHpPct })
                    }
                    min={0}
                    max={1}
                    step={0.05}
                    accent="magenta"
                  />
                  <TacticalSliderField
                    label="Engagement Range Mult"
                    value={doctrineDraft.engagementRangeMult}
                    onChange={(engagementRangeMult) =>
                      setDoctrineDraft({ ...doctrineDraft, engagementRangeMult })
                    }
                    min={0.05}
                    max={3}
                    step={0.05}
                    unit="×"
                    accent="cyan"
                  />
                  <TacticalSliderField
                    label="Flank Angle"
                    value={doctrineDraft.flankAngleDeg}
                    onChange={(flankAngleDeg) =>
                      setDoctrineDraft({ ...doctrineDraft, flankAngleDeg })
                    }
                    min={0}
                    max={180}
                    step={5}
                    integer
                    unit="DEG"
                    accent="amber"
                  />

                  {/* Guarded System Flags */}
                  <div className="sm:col-span-2 rounded-md border border-slate-800 bg-slate-900/55 p-3 flex flex-wrap items-center gap-5">
                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <Switch
                        checked={doctrineDraft.isEnabled}
                        onCheckedChange={(v) =>
                          setDoctrineDraft({ ...doctrineDraft, isEnabled: v })
                        }
                      />
                      Enabled
                    </label>
                    <label
                      className={`flex items-center gap-2 text-xs ${
                        Boolean(doctrineDraft.isDroneFallback) ||
                        (!doctrineDraft.isEnsignDefault && layerHasOtherEnsignDefault)
                          ? 'text-slate-500 cursor-not-allowed'
                          : 'text-orange-200 cursor-pointer'
                      }`}
                      title={
                        !doctrineDraft.isEnsignDefault && layerHasOtherEnsignDefault
                          ? `Brain layer "${doctrineDraft.brainLayer}" already has an Ensign Default`
                          : 'System fallback doctrine (unique per brain layer, minRankOrder=1)'
                      }
                    >
                      <Switch
                        checked={doctrineDraft.isEnsignDefault}
                        disabled={
                          Boolean(doctrineDraft.isDroneFallback) ||
                          (!doctrineDraft.isEnsignDefault && layerHasOtherEnsignDefault)
                        }
                        onCheckedChange={(v) =>
                          setDoctrineDraft({
                            ...doctrineDraft,
                            isEnsignDefault: v,
                            minRankOrder: v ? 1 : doctrineDraft.minRankOrder,
                          })
                        }
                      />
                      Ensign Default
                    </label>
                    <label
                      className={`flex items-center gap-2 text-xs ${
                        doctrineDraft.isEnsignDefault
                          ? 'text-slate-500 cursor-not-allowed'
                          : 'text-cyan-200 cursor-pointer'
                      }`}
                      title="Class-locked fallback hidden from pilot loadout pickers"
                    >
                      <Switch
                        checked={Boolean(doctrineDraft.isDroneFallback)}
                        disabled={doctrineDraft.isEnsignDefault}
                        onCheckedChange={(v) =>
                          setDoctrineDraft({
                            ...doctrineDraft,
                            isDroneFallback: v,
                            minRankOrder: v ? 1 : doctrineDraft.minRankOrder,
                          })
                        }
                      />
                      Drone Fallback
                    </label>
                  </div>

                  {doctrineValidationError && (
                    <div className="sm:col-span-2 rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex items-center gap-2">
                      <AlertTriangle className="size-3.5 shrink-0" />
                      <span>{doctrineValidationError}</span>
                    </div>
                  )}

                  <div className="sm:col-span-2 flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                    {doctrineDraft.doctrineId > 0 &&
                    !doctrineDraft.isEnsignDefault &&
                    !doctrineDraft.isDroneFallback ? (
                      <DeckButton
                        size="sm"
                        variant="danger"
                        disabled={busy}
                        onClick={() =>
                          setPendingConfirmDelete({
                            kind: 'doctrine',
                            id: doctrineDraft.doctrineId,
                            name: doctrineDraft.displayName || doctrineDraft.slug,
                            slug: doctrineDraft.slug,
                          })
                        }
                      >
                        <Trash2 className="size-3.5" />
                        <span>Delete</span>
                      </DeckButton>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        {doctrineDraft.doctrineId > 0 &&
                          (doctrineDraft.isEnsignDefault
                            ? 'Protected: Ensign Default fallback cannot be deleted.'
                            : doctrineDraft.isDroneFallback
                            ? 'Protected: Class-locked Drone Fallback cannot be deleted.'
                            : '')}
                      </div>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy || Boolean(doctrineValidationError)}
                      onClick={async () => {
                        if (doctrineValidationError) {
                          setStatusMsg({ kind: 'err', text: doctrineValidationError });
                          return;
                        }
                        setBusy(true);
                        try {
                          const res = await saveAdminDoctrine(doctrineDraft);
                          applyCatalogUpdate(res.catalog);
                          const saved = res.catalog.doctrines.find(
                            (d) => d.doctrineId === res.doctrineId
                          );
                          setDoctrineDraft(
                            saved
                              ? { ...saved }
                              : { ...doctrineDraft, doctrineId: res.doctrineId }
                          );
                          setStatusMsg({ kind: 'ok', text: `Saved doctrine #${res.doctrineId}` });
                        } catch (err) {
                          setStatusMsg({
                            kind: 'err',
                            text: err instanceof Error ? err.message : String(err),
                          });
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="h-9 px-4 text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                    >
                      <Save className="size-3.5 mr-1.5" /> Save Doctrine
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {catalogView === 'skills' && (
            <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setSkillDraft(emptySkill())}
                  className="h-8 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
                >
                  <Plus className="size-3.5 mr-1" /> New Skill
                </Button>
                <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
                {catalog.skills.map((s) => (
                  <button
                    key={s.skillId}
                    type="button"
                    onClick={() =>
                      setSkillDraft({
                        ...s,
                        modifiers: s.modifiers ? s.modifiers.map((m) => ({ ...m })) : [],
                      })
                    }
                    className={`p-3 rounded-md border text-left cursor-pointer transition ${
                      skillDraft.skillId === s.skillId
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">{s.displayName}</span>
                      <span className="text-xs font-mono text-cyan-300 shrink-0">
                        R{s.minRankOrder}+ · {s.cooldownSec}s
                      </span>
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5 truncate">
                      {formatEnumLabel(s.triggerType)} ({formatEnumLabel(s.scopeType)}) →{' '}
                      <span className="font-mono text-cyan-200/90">
                        {formatSkillModifierSummary(s, unitModifierRegistryMap, 3)}
                      </span>
                    </div>
                  </button>
                ))}
                </div>
              </div>
              <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
                <div>
                  <Label className={fieldLabelCls}>Slug</Label>
                  <Input
                    value={skillDraft.slug}
                    onChange={(e) => setSkillDraft({ ...skillDraft, slug: e.target.value })}
                    className={monoInputCls}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Display Name</Label>
                  <Input
                    value={skillDraft.displayName}
                    onChange={(e) => setSkillDraft({ ...skillDraft, displayName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className={fieldLabelCls}>Description</Label>
                  <Input
                    value={skillDraft.description}
                    onChange={(e) => setSkillDraft({ ...skillDraft, description: e.target.value })}
                    placeholder="Short tactical summary shown on pilot cards..."
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Min Rank Order</Label>
                  <Input
                    type="number"
                    min={1}
                    max={6}
                    value={skillDraft.minRankOrder}
                    onChange={(e) =>
                      setSkillDraft({
                        ...skillDraft,
                        minRankOrder: parseInt(e.target.value || '1', 10) || 1,
                      })
                    }
                    className={monoInputCls}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Trigger Type</Label>
                  <TacticalSelect
                    accent="amber"
                    ariaLabel="Skill trigger type"
                    value={skillDraft.triggerType}
                    onValueChange={(val) => setSkillDraft({ ...skillDraft, triggerType: val })}
                    options={SKILL_TRIGGERS.map((x) => ({
                      value: x,
                      label: formatEnumLabel(x),
                    }))}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Scope Type</Label>
                  <TacticalSelect
                    accent="amber"
                    ariaLabel="Skill scope type"
                    value={skillDraft.scopeType}
                    onValueChange={(val) => setSkillDraft({ ...skillDraft, scopeType: val })}
                    options={SKILL_SCOPES.map((x) => ({
                      value: x,
                      label: formatEnumLabel(x),
                    }))}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Cooldown (sec)</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.5"
                    value={skillDraft.cooldownSec}
                    onChange={(e) =>
                      setSkillDraft({
                        ...skillDraft,
                        cooldownSec: Math.max(0, parseFloat(e.target.value || '0') || 0),
                      })
                    }
                    className={monoInputCls}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Duration (sec)</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.5"
                    value={skillDraft.durationSec}
                    onChange={(e) =>
                      setSkillDraft({
                        ...skillDraft,
                        durationSec: Math.max(0, parseFloat(e.target.value || '0') || 0),
                      })
                    }
                    className={monoInputCls}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Radius (px) / Threshold %</Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      type="number"
                      min={0}
                      value={skillDraft.radius}
                      onChange={(e) =>
                        setSkillDraft({
                          ...skillDraft,
                          radius: Math.max(0, parseFloat(e.target.value || '0') || 0),
                        })
                      }
                      className={monoInputCls}
                    />
                    <Input
                      type="number"
                      min={0}
                      max={1}
                      step="0.05"
                      value={skillDraft.thresholdPct}
                      onChange={(e) =>
                        setSkillDraft({
                          ...skillDraft,
                          thresholdPct: Math.max(0, Math.min(1, parseFloat(e.target.value || '0') || 0)),
                        })
                      }
                      className={monoInputCls}
                    />
                  </div>
                </div>
                <div className="sm:col-span-2 flex items-center gap-4">
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <Switch
                      checked={skillDraft.isEnabled}
                      onCheckedChange={(v) => setSkillDraft({ ...skillDraft, isEnabled: v })}
                    />
                    Enabled In Game
                  </label>
                </div>
                <UnitStatModifiersEditor
                  context="skill"
                  modifiers={skillDraft.modifiers ?? []}
                  registry={unitModifierRegistry}
                  usingFallbackRegistry={usingFallbackUnitRegistry}
                  durationSec={skillDraft.durationSec}
                  onChange={(nextMods) =>
                    setSkillDraft({
                      ...skillDraft,
                      effectType: 'unit_modifiers',
                      modifiers: nextMods,
                    })
                  }
                />
                <div className="sm:col-span-2 flex justify-between pt-2 border-t border-slate-800">
                  {skillDraft.skillId > 0 ? (
                    <DeckButton
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() =>
                        setPendingConfirmDelete({
                          kind: 'skill',
                          id: skillDraft.skillId,
                          name: skillDraft.displayName || skillDraft.slug,
                          slug: skillDraft.slug,
                        })
                      }
                    >
                      <Trash2 className="size-3.5" />
                      <span>Delete</span>
                    </DeckButton>
                  ) : (
                    <div />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !skillDraft.slug.trim() || !skillDraft.displayName.trim()}
                    onClick={async () => {
                      if (!skillDraft.slug.trim() || !skillDraft.displayName.trim()) {
                        setStatusMsg({ kind: 'err', text: 'Skill Slug and Display Name are required.' });
                        return;
                      }
                      setBusy(true);
                      try {
                        const res = await saveAdminSkill(skillDraft);
                        applyCatalogUpdate(res.catalog);
                        const saved = res.catalog.skills.find((s) => s.skillId === res.skillId);
                        setSkillDraft(
                          saved
                            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
                            : { ...skillDraft, skillId: res.skillId }
                        );
                        setStatusMsg({ kind: 'ok', text: `Saved skill #${res.skillId}` });
                      } catch (err) {
                        setStatusMsg({
                          kind: 'err',
                          text: err instanceof Error ? err.message : String(err),
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="h-9 px-4 text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 cursor-pointer"
                  >
                    <Save className="size-3.5 mr-1.5" /> Save Skill
                  </Button>
                </div>
              </div>
            </div>
          )}

          {catalogView === 'perks' && (
            <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-5 h-full min-h-0 flex flex-col gap-2 overflow-hidden">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setPerkDraft(emptyPerk())}
                  className="h-8 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer shrink-0"
                >
                  <Plus className="size-3.5 mr-1" /> New Perk
                </Button>
                <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
                {catalog.perks.map((p) => (
                  <button
                    key={p.perkId}
                    type="button"
                    onClick={() =>
                      setPerkDraft({
                        ...p,
                        modifiers: p.modifiers ? p.modifiers.map((m) => ({ ...m })) : [],
                      })
                    }
                    className={`p-3 rounded-md border text-left cursor-pointer transition ${
                      perkDraft.perkId === p.perkId
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-slate-800 bg-slate-900/60 hover:border-slate-600'
                    }`}
                  >
                    <div className="flex justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-100">{p.displayName}</span>
                      <span className="text-xs font-mono text-purple-300 shrink-0">
                        {formatEnumLabel(p.perkCategory)} · R{p.minRankOrder}+
                      </span>
                    </div>
                    <div className="text-xs font-mono text-slate-400 mt-0.5 truncate">
                      {formatPerkModifierSummary(p, unitModifierRegistryMap, 3)} ({formatEnumLabel(p.scopeType)})
                    </div>
                  </button>
                ))}
                </div>
              </div>
              <div className="lg:col-span-7 h-full min-h-0 overflow-y-auto rounded-lg border border-slate-800 bg-slate-950/75 p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
                <div>
                  <Label className={fieldLabelCls}>Slug</Label>
                  <Input
                    value={perkDraft.slug}
                    onChange={(e) => setPerkDraft({ ...perkDraft, slug: e.target.value })}
                    className={monoInputCls}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Display Name</Label>
                  <Input
                    value={perkDraft.displayName}
                    onChange={(e) => setPerkDraft({ ...perkDraft, displayName: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Label className={fieldLabelCls}>Description</Label>
                  <Input
                    value={perkDraft.description}
                    onChange={(e) => setPerkDraft({ ...perkDraft, description: e.target.value })}
                    placeholder="Short passive description shown on pilot cards..."
                    className={inputCls}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Category</Label>
                  <TacticalSelect
                    accent="amber"
                    ariaLabel="Perk category"
                    value={perkDraft.perkCategory}
                    onValueChange={(val) =>
                      setPerkDraft({
                        ...perkDraft,
                        perkCategory: val as CatalogPerk['perkCategory'],
                      })
                    }
                    options={PERK_CATEGORIES.map((c) => ({
                      value: c,
                      label: formatEnumLabel(c),
                    }))}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Min Rank Order</Label>
                  <Input
                    type="number"
                    min={1}
                    max={6}
                    value={perkDraft.minRankOrder}
                    onChange={(e) =>
                      setPerkDraft({
                        ...perkDraft,
                        minRankOrder: parseInt(e.target.value || '1', 10) || 1,
                      })
                    }
                    className={monoInputCls}
                  />
                </div>
                <div>
                  <Label className={fieldLabelCls}>Scope Type</Label>
                  <TacticalSelect
                    accent="amber"
                    ariaLabel="Perk scope"
                    value={perkDraft.scopeType}
                    onValueChange={(val) =>
                      setPerkDraft({
                        ...perkDraft,
                        scopeType: val as CatalogPerk['scopeType'],
                      })
                    }
                    options={PERK_SCOPES.map((s) => ({
                      value: s,
                      label: formatEnumLabel(s),
                    }))}
                  />
                </div>
                <div className="flex flex-col gap-2.5 justify-center">
                  <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                    <Switch
                      checked={perkDraft.requiresPreferredClass}
                      onCheckedChange={(v) =>
                        setPerkDraft({ ...perkDraft, requiresPreferredClass: v })
                      }
                    />
                    Requires Preferred Hull
                  </label>
                  <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                    <Switch
                      checked={perkDraft.requiresFullChain}
                      onCheckedChange={(v) =>
                        setPerkDraft({ ...perkDraft, requiresFullChain: v })
                      }
                    />
                    Requires Full 5-Rank Chain
                  </label>
                  <label className="flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer">
                    <Switch
                      checked={perkDraft.isEnabled}
                      onCheckedChange={(v) => setPerkDraft({ ...perkDraft, isEnabled: v })}
                    />
                    Enabled In Game
                  </label>
                </div>
                <UnitStatModifiersEditor
                  context="perk"
                  modifiers={perkDraft.modifiers ?? []}
                  registry={unitModifierRegistry}
                  usingFallbackRegistry={usingFallbackUnitRegistry}
                  onChange={(nextMods) =>
                    setPerkDraft({
                      ...perkDraft,
                      statKey: 'unit_modifiers',
                      modifiers: nextMods,
                    })
                  }
                />
                <div className="sm:col-span-2 flex justify-between pt-2 border-t border-slate-800">
                  {perkDraft.perkId > 0 ? (
                    <DeckButton
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      onClick={() =>
                        setPendingConfirmDelete({
                          kind: 'perk',
                          id: perkDraft.perkId,
                          name: perkDraft.displayName || perkDraft.slug,
                          slug: perkDraft.slug,
                        })
                      }
                    >
                      <Trash2 className="size-3.5" />
                      <span>Delete</span>
                    </DeckButton>
                  ) : (
                    <div />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy || !perkDraft.slug.trim() || !perkDraft.displayName.trim()}
                    onClick={async () => {
                      if (!perkDraft.slug.trim() || !perkDraft.displayName.trim()) {
                        setStatusMsg({ kind: 'err', text: 'Perk Slug and Display Name are required.' });
                        return;
                      }
                      setBusy(true);
                      try {
                        const res = await saveAdminPerk(perkDraft);
                        applyCatalogUpdate(res.catalog);
                        const saved = res.catalog.perks.find((p) => p.perkId === res.perkId);
                        setPerkDraft(
                          saved
                            ? { ...saved, modifiers: (saved.modifiers ?? []).map((m) => ({ ...m })) }
                            : { ...perkDraft, perkId: res.perkId }
                        );
                        setStatusMsg({ kind: 'ok', text: `Saved perk #${res.perkId}` });
                      } catch (err) {
                        setStatusMsg({
                          kind: 'err',
                          text: err instanceof Error ? err.message : String(err),
                        });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="h-8 px-4 rounded-none text-xs font-mono font-bold uppercase bg-[var(--spa-emerald)] text-[#06070a] hover:brightness-110 cursor-pointer"
                  >
                    <Save className="size-3.5 mr-1.5" /> Save Perk
                  </Button>
                </div>
              </div>
            </div>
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
          const ok = await handleSavePilot();
          if (ok && next) {
            setPendingPilotSwitch(null);
            resetPilotDraftTo(next);
          }
        }}
      />
    </div>
  );
};
