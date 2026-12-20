// src/components/admin/SPAPilotCreatorPanel.tsx
// 100% Data-Driven Admin Pilot Creator Workbench:
//   1. Pilot Identity & Slotting (+ Single-TX 5-Rank Squad + Evo Tree builder)
//   2. Tier-Gated Kit Builder (strictly filtered by pilot rank_order)
//   3. Visual Linear Evo Tree Editor (enforces Grand Admiral cap & upward promotion)
//   4. Catalog & Rank Config (DB-driven ranks, doctrines, skills, perks)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  GitBranch,
  Layers,
  Plus,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { LoreNation } from '../../services/spaService';
import { PilotCcgCard } from '../common/PilotCcgCard';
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

type PilotSubTab = 'identity' | 'kit' | 'evo' | 'catalog';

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
  'column',
  'echelon',
  'guard_ring',
  'phalanx',
  'skirmish_spread',
  'diamond',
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

const SKILL_EFFECTS = [
  'speed_boost',
  'damage_boost',
  'fire_rate_boost',
  'shield_burst',
  'hull_repair',
  'shield_regen_aura',
  'evasion_dodge',
  'cryo_pulse',
  'emp_disrupt',
  'taunt_aggro',
  'harvest_overdrive',
  'deploy_auxiliary',
  'focus_mark',
  'damage_reduction',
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

const PERK_STAT_KEYS = [
  'speed_mult',
  'turn_rate_mult',
  'damage_mult',
  'fire_rate_mult',
  'shield_max_mult',
  'hull_max_mult',
  'shield_regen_add',
  'hull_regen_add',
  'range_mult',
  'harvest_rate_mult',
  'cargo_cap_mult',
  'heal_rate_mult',
  'damage_taken_mult',
  'cooldown_reduction_pct',
  'aux_cap_add',
  'aux_hp_mult',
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
    commsPackKey: '',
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
    effectType: 'speed_boost',
    thresholdPct: 0,
    radius: 0,
    magnitude: 0.2,
    durationSec: 4,
    cooldownSec: 18,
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
    statKey: 'damage_mult',
    modifierValue: 0.1,
    isEnabled: true,
  };
}

const selectCls =
  'h-8 w-full rounded bg-slate-950/90 border border-slate-700/80 px-2 text-xs text-slate-100 font-mono focus:outline-none focus:border-amber-400';

export interface SPAPilotCreatorPanelProps {
  loreNations?: LoreNation[];
  onCatalogChanged?: (catalog: PilotAdminCatalogResponse) => void;
}

export const SPAPilotCreatorPanel: React.FC<SPAPilotCreatorPanelProps> = ({
  loreNations = [],
  onCatalogChanged,
}) => {
  const [catalog, setCatalog] = useState<PilotAdminCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [subTab, setSubTab] = useState<PilotSubTab>('identity');
  const [pilotDraft, setPilotDraft] = useState<PilotProfile>(() => emptyPilot('ensign'));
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

  const nationLabelsByKey = useMemo(() => {
    const m = new Map<string, string>();
    m.set('independent', 'Independent / Corsair');
    for (const n of loreNations) {
      m.set(n.nationKey, n.name);
    }
    return m;
  }, [loreNations]);

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchAdminPilotCatalog();
      applyCatalogUpdate(data);
      if (data.ranks.length > 0 && !rankDraft) {
        setRankDraft(data.ranks[0]);
      }
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setLoading(false);
    }
  }, [rankDraft, applyCatalogUpdate]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const ranksBySlug = useMemo(() => {
    const m = new Map<string, PilotRank>();
    for (const r of catalog?.ranks ?? []) m.set(r.rankSlug, r);
    return m;
  }, [catalog]);

  const pilotsById = useMemo(() => {
    const m = new Map<number, PilotProfile>();
    for (const p of catalog?.pilots ?? []) m.set(p.pilotId, p);
    return m;
  }, [catalog]);

  const selectedRank = ranksBySlug.get(pilotDraft.rankSlug);
  const selectedRankOrder = selectedRank?.rankOrder ?? 1;
  const canConfigureAux = Boolean(selectedRank?.canPilotCommandShip);

  // Tier-gated catalog filters (strictly minRankOrder <= selectedPilotRank.rankOrder)
  const legalDoctrines = useMemo(
    () => (catalog?.doctrines ?? []).filter((d) => d.isEnabled && d.minRankOrder <= selectedRankOrder),
    [catalog, selectedRankOrder]
  );
  const legalSkills = useMemo(
    () => (catalog?.skills ?? []).filter((s) => s.isEnabled && s.minRankOrder <= selectedRankOrder),
    [catalog, selectedRankOrder]
  );
  const legalPerks = useMemo(
    () => (catalog?.perks ?? []).filter((p) => p.isEnabled && p.minRankOrder <= selectedRankOrder),
    [catalog, selectedRankOrder]
  );

  // Filtered pilots list (CCG library search + rank pills + faction filter)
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
    const nextOrder = nextRank?.rankOrder ?? 1;
    const allowAux = Boolean(nextRank?.canPilotCommandShip);

    // Prune any equipped kit items whose minRankOrder exceeds the newly selected rank
    const legalDocIds = new Set(
      (catalog?.doctrines ?? []).filter((d) => d.minRankOrder <= nextOrder).map((d) => d.doctrineId)
    );
    const legalSkillIds = new Set(
      (catalog?.skills ?? []).filter((s) => s.minRankOrder <= nextOrder).map((s) => s.skillId)
    );
    const legalPerkIds = new Set(
      (catalog?.perks ?? []).filter((p) => p.minRankOrder <= nextOrder).map((p) => p.perkId)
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

  const handleSavePilot = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await saveAdminPilot(pilotDraft);
      applyCatalogUpdate(res.catalog);
      const saved = res.catalog.pilots.find((p) => p.pilotId === res.pilotId);
      if (saved) setPilotDraft(saved);
      setStatusMsg({ kind: 'ok', text: `Saved pilot #${res.pilotId} (${pilotDraft.name})` });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePilot = async (pilotId: number) => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await deleteAdminPilot(pilotId);
      applyCatalogUpdate(res.catalog);
      if (pilotDraft.pilotId === pilotId) {
        setPilotDraft(emptyPilot(res.catalog.ranks[0]?.rankSlug ?? 'ensign'));
      }
      setStatusMsg({ kind: 'ok', text: `Deleted pilot #${pilotId}` });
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
      const layerDoc = catalog.doctrines.find(
        (d) => d.isEnabled && d.brainLayer === rk.brainLayer && d.minRankOrder <= rk.rankOrder && !d.isEnsignDefault
      ) ?? catalog.doctrines.find((d) => d.isEnabled && d.brainLayer === rk.brainLayer && d.minRankOrder <= rk.rankOrder);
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
      setCatalog(res.catalog);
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
      setCatalog(res.catalog);
      setStatusMsg({ kind: 'ok', text: `Removed evolution edge #${evoId}` });
    } catch (err) {
      setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  if (loading && !catalog) {
    return (
      <div className="p-6 text-xs font-mono text-slate-400">
        Loading Pilot System catalog from PostgreSQL...
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Header + Sub-Tab Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/70 pb-3">
        <div>
          <h2 className="text-sm font-bold tracking-wider uppercase text-amber-300 flex items-center gap-2">
            <Users className="size-4" />
            Pilot System Creator &amp; Tier-Gated Catalog
          </h2>
          <p className="text-[11px] font-mono text-slate-400">
            100% DB-driven ranks, 5-layer AI doctrines, skills, perks, pilots &amp; linear evolution trees
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'identity', label: '1. Identity & Slotting', icon: UserPlus },
              { id: 'kit', label: '2. Tier-Gated Kit', icon: Shield },
              { id: 'evo', label: '3. Evo Trees', icon: GitBranch },
              { id: 'catalog', label: '4. Ranks & Catalogs', icon: Layers },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <Button
                key={t.id}
                type="button"
                size="sm"
                variant={active ? 'default' : 'outline'}
                className={
                  active
                    ? 'h-7 px-2.5 text-[11px] font-mono bg-amber-500 text-slate-950 hover:bg-amber-400'
                    : 'h-7 px-2.5 text-[11px] font-mono border-slate-700 bg-slate-900/70 text-slate-300'
                }
                onClick={() => setSubTab(t.id)}
              >
                <Icon className="size-3.5 mr-1" />
                {t.label}
              </Button>
            );
          })}
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 px-2 text-[11px] font-mono border-slate-700"
            disabled={busy}
            onClick={() => void loadCatalog()}
          >
            <RefreshCw className="size-3.5" />
          </Button>
        </div>
      </div>

      {statusMsg && (
        <div
          className={`px-3 py-2 rounded border text-xs font-mono flex items-center gap-2 ${
            statusMsg.kind === 'ok'
              ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-300'
              : 'bg-red-950/50 border-red-500/50 text-red-300'
          }`}
        >
          {statusMsg.kind === 'ok' ? <Check className="size-3.5" /> : <AlertTriangle className="size-3.5" />}
          <span>{statusMsg.text}</span>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 1 & 2 SHARED ROSTER + EDITOR LAYOUT                          */}
      {/* ==================================================================== */}
      {(subTab === 'identity' || subTab === 'kit') && catalog && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left CCG Pilot Library Column */}
          <div className="lg:col-span-5 flex flex-col gap-2.5 rounded border border-slate-700/70 bg-slate-950/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono uppercase text-amber-300 font-bold">
                CCG Pilot Library ({filteredPilots.length}/{catalog.pilots.length})
              </span>
              <Button
                type="button"
                size="sm"
                className="h-7 px-2 text-[11px] font-mono bg-amber-500 text-slate-950 hover:bg-amber-400"
                onClick={() => setPilotDraft(emptyPilot(catalog.ranks[0]?.rankSlug ?? 'ensign'))}
              >
                <Plus className="size-3 mr-1" />
                New Pilot
              </Button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <Input
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Search name, hull, lore..."
                className="h-7 text-xs font-mono bg-slate-900 border-slate-700"
              />
              <select
                value={libraryFactionFilter}
                onChange={(e) => setLibraryFactionFilter(e.target.value)}
                className="h-7 rounded bg-slate-900 border border-slate-700 px-2 text-[11px] font-mono text-slate-200"
              >
                <option value="all">All Factions</option>
                <option value="independent">Independent / Corsair</option>
                {loreNations.map((n) => (
                  <option key={n.nationKey} value={n.nationKey}>
                    {n.name}
                  </option>
                ))}
              </select>
            </div>

            {/* Rank Filter Chips */}
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setLibraryRankFilter('all')}
                className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${
                  libraryRankFilter === 'all'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                }`}
              >
                All
              </button>
              {catalog.ranks.map((r) => (
                <button
                  key={r.rankSlug}
                  type="button"
                  onClick={() => setLibraryRankFilter(r.rankSlug)}
                  className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${
                    libraryRankFilter === r.rankSlug
                      ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r.abbreviation}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[430px] overflow-y-auto pr-1">
              {filteredPilots.map((p) => (
                <PilotCcgCard
                  key={p.pilotId}
                  pilot={p}
                  rank={ranksBySlug.get(p.rankSlug)}
                  factionLabel={nationLabelsByKey.get(p.factionSlug) ?? p.factionSlug}
                  selected={p.pilotId === pilotDraft.pilotId}
                  compact
                  onClick={() => setPilotDraft({ ...p })}
                />
              ))}
              {filteredPilots.length === 0 && (
                <div className="sm:col-span-2 text-[11px] font-mono text-slate-500 py-6 text-center">
                  No pilots match this filter. Create one or generate a 5-rank squad below.
                </div>
              )}
            </div>

            {/* Single-TX 5-Rank Squad + Evo Tree Quick Builder */}
            <div className="mt-1 pt-2.5 border-t border-slate-800 flex flex-col gap-2">
              <div className="text-[11px] font-mono uppercase text-cyan-300 flex items-center gap-1.5">
                <Sparkles className="size-3.5" />
                Single-TX 5-Rank Squad + Evo Tree
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <Input
                  value={batchBaseSlug}
                  onChange={(e) => setBatchBaseSlug(e.target.value)}
                  placeholder="slug_prefix (e.g. kestrel)"
                  className="h-7 text-[11px] font-mono bg-slate-900 border-slate-700"
                />
                <Input
                  value={batchBaseName}
                  onChange={(e) => setBatchBaseName(e.target.value)}
                  placeholder="Name (e.g. Vance Kestrel)"
                  className="h-7 text-[11px] font-mono bg-slate-900 border-slate-700"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={batchFaction}
                  onChange={(e) => setBatchFaction(e.target.value)}
                  className="h-7 flex-1 rounded bg-slate-900 border border-slate-700 px-2 text-[11px] font-mono text-slate-200"
                >
                  <option value="independent">Independent / Corsair</option>
                  {loreNations.map((n) => (
                    <option key={n.nationKey} value={n.nationKey}>
                      {n.name}
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleCreateFiveRankSquadBatch()}
                  className="h-7 px-2.5 text-[11px] font-mono bg-cyan-500 text-slate-950 hover:bg-cyan-400 shrink-0"
                >
                  Create 5-Rank TX
                </Button>
              </div>
            </div>
          </div>

          {/* Right Editor Column */}
          <div className="lg:col-span-7 flex flex-col gap-4 rounded border border-slate-700/70 bg-slate-950/60 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
              <div className="text-xs font-mono text-amber-300">
                {pilotDraft.pilotId > 0 ? `Editing Pilot #${pilotDraft.pilotId}` : 'Creating New Pilot'}
                {selectedRank && (
                  <span className="ml-2 text-slate-400">
                    [Rank Order {selectedRank.rankOrder} · Layer: {selectedRank.brainLayer}]
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {pilotDraft.pilotId > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={busy}
                    onClick={() => void handleDeletePilot(pilotDraft.pilotId)}
                    className="h-7 px-2.5 text-[11px] font-mono"
                  >
                    <Trash2 className="size-3 mr-1" />
                    Delete
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={busy}
                  onClick={() => void handleSavePilot()}
                  className="h-7 px-3 text-[11px] font-mono bg-emerald-500 text-slate-950 hover:bg-emerald-400"
                >
                  <Save className="size-3 mr-1" />
                  Save Pilot &amp; Kit (TX)
                </Button>
              </div>
            </div>

            {subTab === 'identity' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs font-mono">
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Unique Slug *</Label>
                  <Input
                    value={pilotDraft.slug}
                    onChange={(e) => setPilotDraft({ ...pilotDraft, slug: e.target.value })}
                    placeholder="e.g. vance_kestrel_captain"
                    className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Display Name *</Label>
                  <Input
                    value={pilotDraft.name}
                    onChange={(e) => setPilotDraft({ ...pilotDraft, name: e.target.value })}
                    placeholder="e.g. Capt. Vance Kestrel"
                    className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Rank (DB-Driven) *</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={pilotDraft.rankSlug}
                    onChange={(e) => handleRankChange(e.target.value)}
                  >
                    {catalog.ranks.map((r) => (
                      <option key={r.rankSlug} value={r.rankSlug}>
                        {r.rankOrder}. {r.displayName} ({r.abbreviation}) — {r.brainLayer}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Lore Character Group</Label>
                  <Input
                    value={pilotDraft.loreCharacterGroup}
                    onChange={(e) => setPilotDraft({ ...pilotDraft, loreCharacterGroup: e.target.value })}
                    placeholder="e.g. vance_kestrel"
                    className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Callsign</Label>
                  <Input
                    value={pilotDraft.callsign}
                    onChange={(e) => setPilotDraft({ ...pilotDraft, callsign: e.target.value })}
                    placeholder="e.g. IRON HAWK"
                    className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Faction (Canon Lore Nation)</Label>
                  {loreNations.length > 0 ? (
                    <select
                      className={`${selectCls} mt-1`}
                      value={pilotDraft.factionSlug}
                      onChange={(e) => setPilotDraft({ ...pilotDraft, factionSlug: e.target.value })}
                    >
                      <option value="independent">Independent / Corsair</option>
                      {loreNations.map((n) => (
                        <option key={n.nationKey} value={n.nationKey}>
                          {n.name} ({n.nationKey})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Input
                      value={pilotDraft.factionSlug}
                      onChange={(e) => setPilotDraft({ ...pilotDraft, factionSlug: e.target.value })}
                      placeholder="iun / voss_syndicates / cloud_leagues / vesper_monarchy"
                      className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                    />
                  )}
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Preferred Unit Class (Affinity)</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={pilotDraft.preferredUnitClass}
                    onChange={(e) => setPilotDraft({ ...pilotDraft, preferredUnitClass: e.target.value })}
                  >
                    <option value="">None (Universal)</option>
                    {catalog.unitClasses.map((u) => (
                      <option key={u.unitClass} value={u.unitClass}>
                        {u.displayName} ({u.unitClass})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Formation Placement Pref</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={pilotDraft.formationPlacementPref}
                    onChange={(e) =>
                      setPilotDraft({
                        ...pilotDraft,
                        formationPlacementPref: e.target.value as PilotFormationPlacement,
                      })
                    }
                  >
                    {PLACEMENT_OPTIONS.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Command Ship Aux Config — Strictly Admiral-Tier Only */}
                <div className="md:col-span-2 grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded border border-slate-800 bg-slate-900/50">
                  <div>
                    <Label className="text-[10px] uppercase text-amber-300">
                      Command Ship Aux Cap {!canConfigureAux && '(Admiral-Tier Only)'}
                    </Label>
                    <Input
                      type="number"
                      min={0}
                      max={12}
                      disabled={!canConfigureAux}
                      value={pilotDraft.commandShipAuxCap}
                      onChange={(e) =>
                        setPilotDraft({
                          ...pilotDraft,
                          commandShipAuxCap: Math.max(0, parseInt(e.target.value || '0', 10) || 0),
                        })
                      }
                      className="h-8 text-xs font-mono bg-slate-950 border-slate-700 mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] uppercase text-amber-300">
                      Command Ship Aux Unit Class
                    </Label>
                    <select
                      className={`${selectCls} mt-1`}
                      disabled={!canConfigureAux}
                      value={pilotDraft.commandShipAuxUnitClass}
                      onChange={(e) =>
                        setPilotDraft({ ...pilotDraft, commandShipAuxUnitClass: e.target.value })
                      }
                    >
                      <option value="">None</option>
                      {catalog.unitClasses.map((u) => (
                        <option key={u.unitClass} value={u.unitClass}>
                          {u.displayName} ({u.unitClass})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Portrait Asset Key</Label>
                  <Input
                    value={pilotDraft.portraitAssetKey}
                    onChange={(e) => setPilotDraft({ ...pilotDraft, portraitAssetKey: e.target.value })}
                    placeholder="portraits/pilot_key.png"
                    className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Comms Pack Key</Label>
                  <Input
                    value={pilotDraft.commsPackKey}
                    onChange={(e) => setPilotDraft({ ...pilotDraft, commsPackKey: e.target.value })}
                    placeholder="comms_pack_iun_01"
                    className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                  />
                </div>
                <div className="md:col-span-2">
                  <Label className="text-[10px] uppercase text-slate-400">Bio / Lore</Label>
                  <Input
                    value={pilotDraft.bio}
                    onChange={(e) => setPilotDraft({ ...pilotDraft, bio: e.target.value })}
                    placeholder="Tactical background..."
                    className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                  />
                </div>
                <div className="flex items-center gap-6 md:col-span-2 pt-1">
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <Switch
                      checked={pilotDraft.isStarter}
                      onCheckedChange={(v) => setPilotDraft({ ...pilotDraft, isStarter: v })}
                    />
                    Starter Roster
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-300">
                    <Switch
                      checked={pilotDraft.isEnabled}
                      onCheckedChange={(v) => setPilotDraft({ ...pilotDraft, isEnabled: v })}
                    />
                    Enabled
                  </label>
                </div>
              </div>
            )}

            {subTab === 'kit' && (
              <div className="flex flex-col gap-4 text-xs font-mono">
                <div className="p-2.5 rounded border border-cyan-500/40 bg-cyan-950/20 text-[11px] text-cyan-200">
                  Tier-Gated Filter Active: Showing strictly catalog entries with{' '}
                  <strong>min_rank_order ≤ {selectedRankOrder}</strong> ({selectedRank?.displayName ?? pilotDraft.rankSlug}).
                </div>

                {/* Doctrines grouped by Brain Layer */}
                <div>
                  <h3 className="text-xs uppercase text-amber-300 mb-2">
                    Doctrines ({pilotDraft.doctrineIds.length} equipped)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                    {legalDoctrines.map((d) => {
                      const on = pilotDraft.doctrineIds.includes(d.doctrineId);
                      return (
                        <button
                          key={d.doctrineId}
                          type="button"
                          onClick={() => toggleId('doctrineIds', d.doctrineId)}
                          className={`p-2 rounded border text-left transition ${
                            on
                              ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                              : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold truncate">{d.displayName}</span>
                            <Badge variant="outline" className="text-[9px]">
                              {d.brainLayer} · R{d.minRankOrder}+
                            </Badge>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                            {d.formationShape !== 'none' ? `form:${d.formationShape} ` : ''}
                            tgt:{d.targetPriority} · tact:{d.tacticalManeuver} · macro:{d.macroObjective}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Skills */}
                <div>
                  <h3 className="text-xs uppercase text-amber-300 mb-2">
                    Combat Skills ({pilotDraft.skillIds.length} equipped · max 4 active in 60Hz)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {legalSkills.map((s) => {
                      const on = pilotDraft.skillIds.includes(s.skillId);
                      return (
                        <button
                          key={s.skillId}
                          type="button"
                          onClick={() => toggleId('skillIds', s.skillId)}
                          className={`p-2 rounded border text-left transition ${
                            on
                              ? 'border-cyan-400 bg-cyan-500/15 text-cyan-100'
                              : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold truncate">{s.displayName}</span>
                            <Badge variant="outline" className="text-[9px]">
                              R{s.minRankOrder}+ · {s.cooldownSec}s
                            </Badge>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                            {s.triggerType} → {s.effectType} ({s.scopeType}) · mag {s.magnitude}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Perks */}
                <div>
                  <h3 className="text-xs uppercase text-amber-300 mb-2">
                    Passives &amp; Perks ({pilotDraft.perkIds.length} equipped)
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                    {legalPerks.map((p) => {
                      const on = pilotDraft.perkIds.includes(p.perkId);
                      return (
                        <button
                          key={p.perkId}
                          type="button"
                          onClick={() => toggleId('perkIds', p.perkId)}
                          className={`p-2 rounded border text-left transition ${
                            on
                              ? 'border-purple-400 bg-purple-500/15 text-purple-100'
                              : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-semibold truncate">{p.displayName}</span>
                            <Badge variant="outline" className="text-[9px]">
                              {p.perkCategory} · R{p.minRankOrder}+
                            </Badge>
                          </div>
                          <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                            {p.statKey}: {p.modifierValue >= 0 ? `+${p.modifierValue}` : p.modifierValue} ({p.scopeType})
                            {p.requiresPreferredClass ? ' · PrefHull' : ''}
                            {p.requiresFullChain ? ' · FullCoC' : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 3: VISUAL LINEAR EVO TREE EDITOR                             */}
      {/* ==================================================================== */}
      {subTab === 'evo' && catalog && (
        <div className="flex flex-col gap-4">
          <div className="rounded border border-slate-700/70 bg-slate-950/60 p-4 flex flex-col gap-3">
            <h3 className="text-xs font-mono uppercase text-amber-300">
              Add / Update Linear Promotion Edge (Grand Admiral Evolution Strictly Blocked)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-6 gap-2 text-xs font-mono items-end">
              <div className="md:col-span-2">
                <Label className="text-[10px] uppercase text-slate-400">Source Pilot</Label>
                <select
                  className={`${selectCls} mt-1`}
                  value={evoSourceId}
                  onChange={(e) => setEvoSourceId(parseInt(e.target.value, 10) || 0)}
                >
                  <option value={0}>Select source pilot...</option>
                  {catalog.pilots.map((p) => (
                    <option key={p.pilotId} value={p.pilotId}>
                      #{p.pilotId} {p.name} ({p.rankSlug})
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <Label className="text-[10px] uppercase text-slate-400">Target Pilot (Promoted)</Label>
                <select
                  className={`${selectCls} mt-1`}
                  value={evoTargetId}
                  onChange={(e) => setEvoTargetId(parseInt(e.target.value, 10) || 0)}
                >
                  <option value={0}>Select target pilot...</option>
                  {catalog.pilots.map((p) => {
                    const rk = ranksBySlug.get(p.rankSlug);
                    const blocked = p.rankSlug === 'grand_admiral' || !rk?.canEvolveInto;
                    return (
                      <option key={p.pilotId} value={p.pilotId} disabled={blocked}>
                        #{p.pilotId} {p.name} ({p.rankSlug}){blocked ? ' [NO EVO]' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <Label className="text-[10px] uppercase text-slate-400">Dupe Cost</Label>
                <Input
                  type="number"
                  min={0}
                  value={evoDupeCost}
                  onChange={(e) => setEvoDupeCost(parseInt(e.target.value || '0', 10) || 0)}
                  className="h-8 text-xs font-mono bg-slate-900 border-slate-700 mt-1"
                />
              </div>
              <div>
                <Button
                  type="button"
                  disabled={busy || Boolean(evoValidationError) || !evoSourceId || !evoTargetId}
                  onClick={() => void handleSaveEvoEdge()}
                  className="h-8 w-full text-xs font-mono bg-amber-500 text-slate-950 hover:bg-amber-400"
                >
                  <Save className="size-3.5 mr-1" />
                  Link Edge
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 max-w-md text-xs font-mono">
              <div>
                <Label className="text-[10px] uppercase text-slate-400">Tier 1 Cost</Label>
                <Input
                  type="number"
                  min={0}
                  value={evoTier1}
                  onChange={(e) => setEvoTier1(parseInt(e.target.value || '0', 10) || 0)}
                  className="h-7 text-xs font-mono bg-slate-900 border-slate-700 mt-0.5"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-slate-400">Tier 2 Cost</Label>
                <Input
                  type="number"
                  min={0}
                  value={evoTier2}
                  onChange={(e) => setEvoTier2(parseInt(e.target.value || '0', 10) || 0)}
                  className="h-7 text-xs font-mono bg-slate-900 border-slate-700 mt-0.5"
                />
              </div>
              <div>
                <Label className="text-[10px] uppercase text-slate-400">Tier 3 Cost</Label>
                <Input
                  type="number"
                  min={0}
                  value={evoTier3}
                  onChange={(e) => setEvoTier3(parseInt(e.target.value || '0', 10) || 0)}
                  className="h-7 text-xs font-mono bg-slate-900 border-slate-700 mt-0.5"
                />
              </div>
            </div>

            {evoValidationError && (
              <div className="text-xs font-mono text-red-400 flex items-center gap-1.5">
                <AlertTriangle className="size-3.5" />
                {evoValidationError}
              </div>
            )}
          </div>

          {/* Visual Linear Chains */}
          <div className="rounded border border-slate-700/70 bg-slate-950/60 p-4 flex flex-col gap-3">
            <h3 className="text-xs font-mono uppercase text-cyan-300">
              Active Linear Evolution Chains ({evoChains.length})
            </h3>
            {evoChains.length === 0 && (
              <div className="text-xs font-mono text-slate-500">No evolution chains configured yet.</div>
            )}
            {evoChains.map((ch, idx) => (
              <div
                key={idx}
                className="flex flex-wrap items-center gap-2 p-3 rounded border border-slate-800 bg-slate-900/60"
              >
                {ch.nodes.map((node, ni) => {
                  const edge = ch.edges[ni];
                  return (
                    <React.Fragment key={node.pilotId}>
                      <div className="px-2.5 py-1.5 rounded border border-amber-500/40 bg-slate-950 text-xs font-mono">
                        <div className="font-semibold text-amber-200">{node.name}</div>
                        <div className="text-[10px] text-slate-400">
                          #{node.pilotId} · {node.rankSlug}
                        </div>
                      </div>
                      {edge && (
                        <div className="flex items-center gap-1 text-[10px] font-mono text-cyan-300">
                          <ArrowRight className="size-3.5" />
                          <span>
                            {edge.dupeCost}x dupes
                            {Object.keys(edge.resourceCosts || {}).length > 0
                              ? ` · ${Object.entries(edge.resourceCosts)
                                  .filter(([, v]) => v > 0)
                                  .map(([k, v]) => `${k}:${v}`)
                                  .join(' ')}`
                              : ''}
                          </span>
                          <button
                            type="button"
                            title="Delete evolution edge"
                            disabled={busy}
                            onClick={() => void handleDeleteEvoEdge(edge.evoId)}
                            className="ml-1 text-red-400 hover:text-red-300"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* SUB-TAB 4: 100% DATA-DRIVEN RANKS & MASTER CATALOGS                  */}
      {/* ==================================================================== */}
      {subTab === 'catalog' && catalog && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            {(['ranks', 'doctrines', 'skills', 'perks'] as const).map((v) => (
              <Button
                key={v}
                type="button"
                size="sm"
                variant={catalogView === v ? 'default' : 'outline'}
                onClick={() => setCatalogView(v)}
                className="h-7 px-2.5 text-[11px] font-mono uppercase"
              >
                {v}
              </Button>
            ))}
          </div>

          {catalogView === 'ranks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs font-mono">
              <div className="lg:col-span-5 flex flex-col gap-1.5">
                {catalog.ranks.map((r) => (
                  <button
                    key={r.rankSlug}
                    type="button"
                    onClick={() => setRankDraft({ ...r })}
                    className={`p-2.5 rounded border text-left ${
                      rankDraft?.rankSlug === r.rankSlug
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex justify-between">
                      <span className="font-semibold text-slate-100">
                        {r.rankOrder}. {r.displayName} ({r.abbreviation})
                      </span>
                      <span className="text-amber-300">{r.brainLayer}</span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      Caps: Squad {r.maxPerSquad} · Batt {r.maxPerBattalion ?? '∞'} · Fleet{' '}
                      {r.maxPerFleet ?? '∞'} · CmdShip:{r.canPilotCommandShip ? 'Y' : 'N'} · EvoIn:
                      {r.canEvolveInto ? 'Y' : 'N'}
                    </div>
                  </button>
                ))}
              </div>

              {rankDraft && (
                <div className="lg:col-span-7 rounded border border-slate-700/70 bg-slate-950/60 p-4 grid grid-cols-2 gap-3">
                  <div>
                    <Label className="text-[10px] uppercase text-slate-400">Rank Slug</Label>
                    <Input value={rankDraft.rankSlug} disabled className="h-8 text-xs font-mono bg-slate-900 mt-1" />
                  </div>
                  <div>
                    <Label className="text-[10px] uppercase text-slate-400">Display Name</Label>
                    <Input
                      value={rankDraft.displayName}
                      onChange={(e) => setRankDraft({ ...rankDraft, displayName: e.target.value })}
                      className="h-8 text-xs font-mono bg-slate-900 mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] uppercase text-slate-400">Max / Squad</Label>
                    <Input
                      type="number"
                      min={1}
                      max={5}
                      value={rankDraft.maxPerSquad}
                      onChange={(e) =>
                        setRankDraft({ ...rankDraft, maxPerSquad: parseInt(e.target.value || '1', 10) || 1 })
                      }
                      className="h-8 text-xs font-mono bg-slate-900 mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] uppercase text-slate-400">Max / Battalion (blank = ∞)</Label>
                    <Input
                      type="number"
                      min={1}
                      value={rankDraft.maxPerBattalion ?? ''}
                      onChange={(e) =>
                        setRankDraft({
                          ...rankDraft,
                          maxPerBattalion: e.target.value === '' ? null : parseInt(e.target.value, 10) || 1,
                        })
                      }
                      className="h-8 text-xs font-mono bg-slate-900 mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-[10px] uppercase text-slate-400">Max / Fleet (blank = ∞)</Label>
                    <Input
                      type="number"
                      min={1}
                      value={rankDraft.maxPerFleet ?? ''}
                      onChange={(e) =>
                        setRankDraft({
                          ...rankDraft,
                          maxPerFleet: e.target.value === '' ? null : parseInt(e.target.value, 10) || 1,
                        })
                      }
                      className="h-8 text-xs font-mono bg-slate-900 mt-1"
                    />
                  </div>
                  <div className="flex flex-col gap-2 justify-center">
                    <label className="flex items-center gap-2">
                      <Switch
                        checked={rankDraft.canPilotCommandShip}
                        onCheckedChange={(v) => setRankDraft({ ...rankDraft, canPilotCommandShip: v })}
                      />
                      Can Pilot Command Ship
                    </label>
                    <label className="flex items-center gap-2">
                      <Switch
                        checked={rankDraft.canEvolveInto}
                        disabled={rankDraft.rankSlug === 'grand_admiral'}
                        onCheckedChange={(v) => setRankDraft({ ...rankDraft, canEvolveInto: v })}
                      />
                      Can Evolve Into
                    </label>
                  </div>
                  <div className="col-span-2 flex justify-end">
                    <Button
                      type="button"
                      size="sm"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setStatusMsg(null);
                        try {
                          const res = await saveAdminPilotRank(rankDraft);
                          setCatalog(res.catalog);
                          setStatusMsg({ kind: 'ok', text: `Saved rank ${rankDraft.rankSlug}` });
                        } catch (err) {
                          setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="h-8 px-3 text-xs font-mono bg-emerald-500 text-slate-950"
                    >
                      <Save className="size-3.5 mr-1" />
                      Save Rank Config
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {catalogView === 'doctrines' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs font-mono">
              <div className="lg:col-span-5 flex flex-col gap-1.5 max-h-[420px] overflow-y-auto">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setDoctrineDraft(emptyDoctrine())}
                  className="h-7 text-xs font-mono bg-amber-500 text-slate-950"
                >
                  <Plus className="size-3 mr-1" /> New Doctrine
                </Button>
                {catalog.doctrines.map((d) => (
                  <button
                    key={d.doctrineId}
                    type="button"
                    onClick={() => setDoctrineDraft({ ...d })}
                    className={`p-2 rounded border text-left ${
                      doctrineDraft.doctrineId === d.doctrineId
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex justify-between">
                      <span className="font-semibold">{d.displayName}</span>
                      <span className="text-amber-300">
                        {d.brainLayer} · R{d.minRankOrder}+
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {d.slug} {d.isEnsignDefault ? '· [ENSIGN FALLBACK]' : ''}
                    </div>
                  </button>
                ))}
              </div>
              <div className="lg:col-span-7 rounded border border-slate-700/70 bg-slate-950/60 p-4 grid grid-cols-2 gap-2.5">
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Slug</Label>
                  <Input
                    value={doctrineDraft.slug}
                    onChange={(e) => setDoctrineDraft({ ...doctrineDraft, slug: e.target.value })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Display Name</Label>
                  <Input
                    value={doctrineDraft.displayName}
                    onChange={(e) => setDoctrineDraft({ ...doctrineDraft, displayName: e.target.value })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Brain Layer</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={doctrineDraft.brainLayer}
                    onChange={(e) =>
                      setDoctrineDraft({ ...doctrineDraft, brainLayer: e.target.value as PilotBrainLayer })
                    }
                  >
                    {BRAIN_LAYERS.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Min Rank Order</Label>
                  <Input
                    type="number"
                    min={1}
                    max={6}
                    value={doctrineDraft.minRankOrder}
                    onChange={(e) =>
                      setDoctrineDraft({ ...doctrineDraft, minRankOrder: parseInt(e.target.value || '1', 10) || 1 })
                    }
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Target Priority</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={doctrineDraft.targetPriority}
                    onChange={(e) => setDoctrineDraft({ ...doctrineDraft, targetPriority: e.target.value })}
                  >
                    {TARGET_PRIORITIES.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Tactical Maneuver</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={doctrineDraft.tacticalManeuver}
                    onChange={(e) => setDoctrineDraft({ ...doctrineDraft, tacticalManeuver: e.target.value })}
                  >
                    {TACTICAL_MANEUVERS.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Macro Objective</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={doctrineDraft.macroObjective}
                    onChange={(e) => setDoctrineDraft({ ...doctrineDraft, macroObjective: e.target.value })}
                  >
                    {MACRO_OBJECTIVES.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Formation Shape</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={doctrineDraft.formationShape}
                    onChange={(e) => setDoctrineDraft({ ...doctrineDraft, formationShape: e.target.value })}
                  >
                    {FORMATION_SHAPES.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Spacing (px)</Label>
                  <Input
                    type="number"
                    value={doctrineDraft.spacingPx}
                    onChange={(e) =>
                      setDoctrineDraft({ ...doctrineDraft, spacingPx: parseFloat(e.target.value || '72') || 0 })
                    }
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Disengage HP % (0..1)</Label>
                  <Input
                    type="number"
                    step="0.05"
                    value={doctrineDraft.disengageHpPct}
                    onChange={(e) =>
                      setDoctrineDraft({ ...doctrineDraft, disengageHpPct: parseFloat(e.target.value || '0') || 0 })
                    }
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div className="col-span-2 flex justify-between pt-2">
                  {doctrineDraft.doctrineId > 0 && !doctrineDraft.isEnsignDefault ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await deleteAdminDoctrine(doctrineDraft.doctrineId);
                          setCatalog(res.catalog);
                          setDoctrineDraft(emptyDoctrine());
                          setStatusMsg({ kind: 'ok', text: 'Deleted doctrine' });
                        } catch (err) {
                          setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Trash2 className="size-3.5 mr-1" /> Delete
                    </Button>
                  ) : (
                    <div />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await saveAdminDoctrine(doctrineDraft);
                        setCatalog(res.catalog);
                        setStatusMsg({ kind: 'ok', text: `Saved doctrine #${res.doctrineId}` });
                      } catch (err) {
                        setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="bg-emerald-500 text-slate-950"
                  >
                    <Save className="size-3.5 mr-1" /> Save Doctrine
                  </Button>
                </div>
              </div>
            </div>
          )}

          {catalogView === 'skills' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs font-mono">
              <div className="lg:col-span-5 flex flex-col gap-1.5 max-h-[420px] overflow-y-auto">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setSkillDraft(emptySkill())}
                  className="h-7 text-xs font-mono bg-amber-500 text-slate-950"
                >
                  <Plus className="size-3 mr-1" /> New Skill
                </Button>
                {catalog.skills.map((s) => (
                  <button
                    key={s.skillId}
                    type="button"
                    onClick={() => setSkillDraft({ ...s })}
                    className={`p-2 rounded border text-left ${
                      skillDraft.skillId === s.skillId
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex justify-between">
                      <span className="font-semibold">{s.displayName}</span>
                      <span className="text-cyan-300">R{s.minRankOrder}+</span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {s.triggerType} → {s.effectType} ({s.scopeType})
                    </div>
                  </button>
                ))}
              </div>
              <div className="lg:col-span-7 rounded border border-slate-700/70 bg-slate-950/60 p-4 grid grid-cols-2 gap-2.5">
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Slug</Label>
                  <Input
                    value={skillDraft.slug}
                    onChange={(e) => setSkillDraft({ ...skillDraft, slug: e.target.value })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Display Name</Label>
                  <Input
                    value={skillDraft.displayName}
                    onChange={(e) => setSkillDraft({ ...skillDraft, displayName: e.target.value })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Min Rank Order</Label>
                  <Input
                    type="number"
                    min={1}
                    max={6}
                    value={skillDraft.minRankOrder}
                    onChange={(e) =>
                      setSkillDraft({ ...skillDraft, minRankOrder: parseInt(e.target.value || '1', 10) || 1 })
                    }
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Trigger Type</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={skillDraft.triggerType}
                    onChange={(e) => setSkillDraft({ ...skillDraft, triggerType: e.target.value })}
                  >
                    {SKILL_TRIGGERS.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Scope Type</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={skillDraft.scopeType}
                    onChange={(e) => setSkillDraft({ ...skillDraft, scopeType: e.target.value })}
                  >
                    {SKILL_SCOPES.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Effect Type</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={skillDraft.effectType}
                    onChange={(e) => setSkillDraft({ ...skillDraft, effectType: e.target.value })}
                  >
                    {SKILL_EFFECTS.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Magnitude</Label>
                  <Input
                    type="number"
                    step="0.05"
                    value={skillDraft.magnitude}
                    onChange={(e) => setSkillDraft({ ...skillDraft, magnitude: parseFloat(e.target.value || '0') || 0 })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Cooldown (sec)</Label>
                  <Input
                    type="number"
                    step="0.5"
                    value={skillDraft.cooldownSec}
                    onChange={(e) => setSkillDraft({ ...skillDraft, cooldownSec: parseFloat(e.target.value || '0') || 0 })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Duration (sec)</Label>
                  <Input
                    type="number"
                    step="0.5"
                    value={skillDraft.durationSec}
                    onChange={(e) => setSkillDraft({ ...skillDraft, durationSec: parseFloat(e.target.value || '0') || 0 })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Radius / Threshold %</Label>
                  <div className="grid grid-cols-2 gap-1 mt-1">
                    <Input
                      type="number"
                      value={skillDraft.radius}
                      onChange={(e) => setSkillDraft({ ...skillDraft, radius: parseFloat(e.target.value || '0') || 0 })}
                      className="h-8 text-xs bg-slate-900"
                    />
                    <Input
                      type="number"
                      step="0.05"
                      value={skillDraft.thresholdPct}
                      onChange={(e) => setSkillDraft({ ...skillDraft, thresholdPct: parseFloat(e.target.value || '0') || 0 })}
                      className="h-8 text-xs bg-slate-900"
                    />
                  </div>
                </div>
                <div className="col-span-2 flex justify-between pt-2">
                  {skillDraft.skillId > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await deleteAdminSkill(skillDraft.skillId);
                          setCatalog(res.catalog);
                          setSkillDraft(emptySkill());
                          setStatusMsg({ kind: 'ok', text: 'Deleted skill' });
                        } catch (err) {
                          setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Trash2 className="size-3.5 mr-1" /> Delete
                    </Button>
                  ) : (
                    <div />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await saveAdminSkill(skillDraft);
                        setCatalog(res.catalog);
                        setStatusMsg({ kind: 'ok', text: `Saved skill #${res.skillId}` });
                      } catch (err) {
                        setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="bg-emerald-500 text-slate-950"
                  >
                    <Save className="size-3.5 mr-1" /> Save Skill
                  </Button>
                </div>
              </div>
            </div>
          )}

          {catalogView === 'perks' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs font-mono">
              <div className="lg:col-span-5 flex flex-col gap-1.5 max-h-[420px] overflow-y-auto">
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setPerkDraft(emptyPerk())}
                  className="h-7 text-xs font-mono bg-amber-500 text-slate-950"
                >
                  <Plus className="size-3 mr-1" /> New Perk
                </Button>
                {catalog.perks.map((p) => (
                  <button
                    key={p.perkId}
                    type="button"
                    onClick={() => setPerkDraft({ ...p })}
                    className={`p-2 rounded border text-left ${
                      perkDraft.perkId === p.perkId
                        ? 'border-amber-400 bg-amber-500/15'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    <div className="flex justify-between">
                      <span className="font-semibold">{p.displayName}</span>
                      <span className="text-purple-300">
                        {p.perkCategory} · R{p.minRankOrder}+
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {p.statKey}: {p.modifierValue} ({p.scopeType})
                    </div>
                  </button>
                ))}
              </div>
              <div className="lg:col-span-7 rounded border border-slate-700/70 bg-slate-950/60 p-4 grid grid-cols-2 gap-2.5">
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Slug</Label>
                  <Input
                    value={perkDraft.slug}
                    onChange={(e) => setPerkDraft({ ...perkDraft, slug: e.target.value })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Display Name</Label>
                  <Input
                    value={perkDraft.displayName}
                    onChange={(e) => setPerkDraft({ ...perkDraft, displayName: e.target.value })}
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Category</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={perkDraft.perkCategory}
                    onChange={(e) =>
                      setPerkDraft({ ...perkDraft, perkCategory: e.target.value as CatalogPerk['perkCategory'] })
                    }
                  >
                    {PERK_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Min Rank Order</Label>
                  <Input
                    type="number"
                    min={1}
                    max={6}
                    value={perkDraft.minRankOrder}
                    onChange={(e) =>
                      setPerkDraft({ ...perkDraft, minRankOrder: parseInt(e.target.value || '1', 10) || 1 })
                    }
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Scope Type</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={perkDraft.scopeType}
                    onChange={(e) =>
                      setPerkDraft({ ...perkDraft, scopeType: e.target.value as CatalogPerk['scopeType'] })
                    }
                  >
                    {PERK_SCOPES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Stat Key</Label>
                  <select
                    className={`${selectCls} mt-1`}
                    value={perkDraft.statKey}
                    onChange={(e) => setPerkDraft({ ...perkDraft, statKey: e.target.value })}
                  >
                    {PERK_STAT_KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-[10px] uppercase text-slate-400">Modifier Value</Label>
                  <Input
                    type="number"
                    step="0.01"
                    value={perkDraft.modifierValue}
                    onChange={(e) =>
                      setPerkDraft({ ...perkDraft, modifierValue: parseFloat(e.target.value || '0') || 0 })
                    }
                    className="h-8 text-xs bg-slate-900 mt-1"
                  />
                </div>
                <div className="flex flex-col gap-1.5 justify-center">
                  <label className="flex items-center gap-2">
                    <Switch
                      checked={perkDraft.requiresPreferredClass}
                      onCheckedChange={(v) => setPerkDraft({ ...perkDraft, requiresPreferredClass: v })}
                    />
                    Requires Preferred Hull
                  </label>
                  <label className="flex items-center gap-2">
                    <Switch
                      checked={perkDraft.requiresFullChain}
                      onCheckedChange={(v) => setPerkDraft({ ...perkDraft, requiresFullChain: v })}
                    />
                    Requires Full 5-Rank Chain
                  </label>
                </div>
                <div className="col-span-2 flex justify-between pt-2">
                  {perkDraft.perkId > 0 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        try {
                          const res = await deleteAdminPerk(perkDraft.perkId);
                          setCatalog(res.catalog);
                          setPerkDraft(emptyPerk());
                          setStatusMsg({ kind: 'ok', text: 'Deleted perk' });
                        } catch (err) {
                          setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Trash2 className="size-3.5 mr-1" /> Delete
                    </Button>
                  ) : (
                    <div />
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const res = await saveAdminPerk(perkDraft);
                        setCatalog(res.catalog);
                        setStatusMsg({ kind: 'ok', text: `Saved perk #${res.perkId}` });
                      } catch (err) {
                        setStatusMsg({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="bg-emerald-500 text-slate-950"
                  >
                    <Save className="size-3.5 mr-1" /> Save Perk
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
