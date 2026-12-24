// src/components/barracks/BarracksView.tsx
// FLEET Command Hub (Phase 2.3):
//   Backdrop: /assets/ui/hangar_bay_backdrop.webp + dark legibility scrim (zero backdrop-filter)
//   Sub-Tab 1: Loadouts & Docking (615px FleetDockCard + Pilot Quick-Assign Rail)
//   Sub-Tab 2: Pilots & Evolution (Full-width searchable CCG library + PilotInspectEvoModal)
//   Sub-Tab 3: Hangar 3D Cosmetics (Embedded WebGL2 UnitWebGLInspect turntable workspace)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  GitBranch,
  Layers,
  RefreshCw,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  SecondaryWorkbenchBar,
  TacticalFrame,
} from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useNavigationGuard, useSubmodeTag } from '../../config/shellStore';
import { useStoreCartStore } from '../../config/storeCartStore';
import {
  type SPAConfigSnapshot,
  type SPAPlayerLoadout,
  type SPASquadComp,
  fetchSPAConfig,
  fetchSPALoadouts,
  saveSPALoadout,
} from '../../services/spaService';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchMyFleetPilots,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
  saveMyFleetPilots,
} from '../../services/pilotFleetService';
import type { PilotProfile } from '../../services/pilotAdminService';
import type { PlayerSession } from '../../services/walletService';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { validateFleetPilots } from '../../utils/pilotFleetValidation';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  buildSquadsMap,
} from '../common/FleetDockCard';
import { PilotCcgCard } from '../common/PilotCcgCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../common/PilotEnlistmentModal';
import { RankSymbolIcon } from '../common/RankSymbolIcon';
import { ArenaHangarWorkspace } from '../spacePiratesArena/ArenaHangarModal';
import { PilotInspectEvoModal } from '../spacePiratesArena/PilotInspectEvoModal';

export interface BarracksViewProps {
  player: PlayerSession;
  onExit: () => void;
  onLoadoutsChanged?: () => void;
  exitLabel?: string;
}

type FleetSubTab = 'loadouts' | 'pilots' | 'hangar';

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

interface SlotDraft {
  name: string;
  squadsById: Record<number, SPASquadComp>;
}

function buildDraft(
  slot: number,
  existing?: SPAPlayerLoadout,
  fallbackFleetSlots?: PlayerFleetPilotSlot[]
): SlotDraft {
  const squadsById = buildSquadsMap(existing?.squads);
  let hasEmbedded = false;
  for (const id of ALL_SQUAD_IDS) {
    const found = existing?.squads.find((s) => s.id === id);
    if (Array.isArray(found?.pilotIds)) {
      const normalized = Array.from(
        { length: squadsById[id].units.length },
        (_, idx) => found.pilotIds?.[idx] ?? 0
      );
      squadsById[id] = { ...squadsById[id], pilotIds: normalized };
      hasEmbedded = true;
    } else {
      squadsById[id] = {
        ...squadsById[id],
        pilotIds: Array.from({ length: squadsById[id].units.length }, () => 0),
      };
    }
  }
  if (!hasEmbedded && fallbackFleetSlots && fallbackFleetSlots.length > 0 && slot === 1) {
    for (const fs of fallbackFleetSlots) {
      const sqId = (fs.battalionIndex - 1) * 4 + fs.squadSlot;
      const sq = squadsById[sqId];
      if (!sq || fs.shipIndex < 0 || fs.shipIndex >= sq.units.length) continue;
      if (fs.unitClass && fs.unitClass !== sq.units[fs.shipIndex]) continue;
      const pids = [...(sq.pilotIds ?? Array.from({ length: sq.units.length }, () => 0))];
      pids[fs.shipIndex] = fs.pilotId;
      squadsById[sqId] = { ...sq, pilotIds: pids };
    }
  }
  return {
    name: existing?.name || `Fleet Loadout 0${slot}`,
    squadsById,
  };
}

export const BarracksView: React.FC<BarracksViewProps> = ({
  onExit,
  onLoadoutsChanged,
  exitLabel = 'Back',
}) => {
  const [fleetTab, setFleetTab] = useState<FleetSubTab>('loadouts');

  useSubmodeTag(
    fleetTab === 'loadouts'
      ? 'Fleet · Loadouts & Docking'
      : fleetTab === 'pilots'
      ? 'Fleet · Pilots & Evolution'
      : 'Fleet · Hangar 3D Cosmetics'
  );

  const [config, setConfig] = useState<SPAConfigSnapshot | null>(null);
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [inventory, setInventory] = useState<PlayerPilotInventory | null>(null);
  const [savedLoadouts, setSavedLoadouts] = useState<SPAPlayerLoadout[]>([]);
  const [draftsBySlot, setDraftsBySlot] = useState<Record<number, SlotDraft>>({});
  const [editSlot, setEditSlot] = useState<number>(1);
  const [dirtySlots, setDirtySlots] = useState<Set<number>>(() => new Set());

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Pilot enlistment modal target
  const [pickingTarget, setPickingTarget] = useState<PilotEnlistmentTarget | null>(null);

  // Library filters (visual Faction Crest chips + RankSymbolIcon chips)
  const [libSearch, setLibSearch] = useState<string>('');
  const [libRank, setLibRank] = useState<string>('all');
  const [libFaction, setLibFaction] = useState<string>('all');
  const [libOwnedOnly, setLibOwnedOnly] = useState<boolean>(false);
  const [brokenCrests, setBrokenCrests] = useState<Record<string, boolean>>({});

  // Inspection / Evo / Dismantle modal
  const [inspectPilotId, setInspectPilotId] = useState<number | null>(null);
  const [inspectOpen, setInspectOpen] = useState<boolean>(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setBanner(null);
    try {
      const [cfg, loadoutsRes, cat, fleetRes, inv] = await Promise.all([
        fetchSPAConfig(),
        fetchSPALoadouts(),
        fetchPlayerPilotCatalog(),
        fetchMyFleetPilots().catch(() => ({ playerId: 0, slots: [] as PlayerFleetPilotSlot[] })),
        fetchPlayerPilotInventory().catch(() => null),
      ]);
      setConfig(cfg);
      const list = loadoutsRes.loadouts ?? [];
      setSavedLoadouts(list);
      setPilotCatalog(cat);
      if (inv) {
        setInventory(inv);
        const totalPacks = Object.values(inv.packs ?? {}).reduce((a, b) => a + (b > 0 ? b : 0), 0);
        useStoreCartStore.getState().setUnopenedPacksCount(totalPacks);
      }

      const nextDrafts: Record<number, SlotDraft> = {};
      for (const s of LOADOUT_SLOTS) {
        const found = list.find((l) => l.slotIndex === s);
        nextDrafts[s] = buildDraft(s, found, fleetRes.slots);
      }
      setDraftsBySlot(nextDrafts);
      setDirtySlots(new Set());
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load Barracks data',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useNavigationGuard('barracks', () =>
    dirtySlots.size > 0
      ? `You have unsaved fleet/pilot edits in ${dirtySlots.size} Barracks loadout slot(s).`
      : null
  );

  const currentDraft: SlotDraft = draftsBySlot[editSlot] ?? buildDraft(editSlot);

  const pilotsById = useMemo(() => {
    const m = new Map<number, PilotProfile>();
    for (const p of pilotCatalog?.pilots ?? []) m.set(p.pilotId, p);
    return m;
  }, [pilotCatalog]);

  const ranksBySlug = useMemo(() => {
    const m = new Map(pilotCatalog?.ranks.map((r) => [r.rankSlug, r]) ?? []);
    return m;
  }, [pilotCatalog]);

  const factionsByKey = useMemo(() => {
    const m = new Map(pilotCatalog?.factions?.map((f) => [f.nationKey, f]) ?? []);
    return m;
  }, [pilotCatalog]);

  const doctrinesById = useMemo(() => {
    const m = new Map(pilotCatalog?.doctrines.map((d) => [d.doctrineId, d]) ?? []);
    return m;
  }, [pilotCatalog]);

  const skillsById = useMemo(() => {
    const m = new Map(pilotCatalog?.skills.map((s) => [s.skillId, s]) ?? []);
    return m;
  }, [pilotCatalog]);

  const perksById = useMemo(() => {
    const m = new Map(pilotCatalog?.perks.map((p) => [p.perkId, p]) ?? []);
    return m;
  }, [pilotCatalog]);

  const getOwnedCount = useCallback(
    (pilotId: number): number | undefined =>
      inventory ? inventory.ownedCounts?.[String(pilotId)] ?? 0 : undefined,
    [inventory]
  );

  const activePilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
    const out: PlayerFleetPilotSlot[] = [];
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = currentDraft.squadsById[sqId];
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
  }, [currentDraft]);

  const slotLabelByPilotId = useMemo(() => {
    const m = new Map<number, string>();
    for (const s of activePilotSlots) {
      m.set(s.pilotId, `B${s.battalionIndex}·S${s.squadSlot}`);
    }
    return m;
  }, [activePilotSlots]);

  const validation = useMemo(() => {
    if (!pilotCatalog || !config) {
      return {
        valid: true,
        errors: [] as string[],
        slotErrors: new Map<string, string>(),
        admiralCountByBattalion: { 1: 0, 2: 0 } as Record<number, number>,
        grandAdmiralCount: 0,
        assignedPilotIds: new Set<number>(),
      };
    }
    return validateFleetPilots(activePilotSlots, pilotCatalog, config.units);
  }, [activePilotSlots, pilotCatalog, config]);

  const markDirty = useCallback((slot: number) => {
    setDirtySlots((prev) => {
      if (prev.has(slot)) return prev;
      const next = new Set(prev);
      next.add(slot);
      return next;
    });
  }, []);

  const handleUpdateSquad = useCallback(
    (sqId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      setDraftsBySlot((prev) => {
        const draft = prev[editSlot] ?? buildDraft(editSlot);
        const sq = draft.squadsById[sqId];
        if (!sq) return prev;
        const nextSq = updater(sq);
        if (nextSq === sq) return prev;
        const nextPilotIds = Array.from({ length: nextSq.units.length }, (_, idx) => {
          const pid = nextSq.pilotIds?.[idx] ?? 0;
          if (!pid || !pilotCatalog || !config) return pid;
          const unitCfg = config.units[nextSq.units[idx]];
          const pilot = pilotsById.get(pid);
          const rank = pilot ? ranksBySlug.get(pilot.rankSlug) : undefined;
          if (unitCfg?.isCommandShip && rank && !rank.canPilotCommandShip) {
            return 0;
          }
          return pid;
        });
        return {
          ...prev,
          [editSlot]: {
            ...draft,
            squadsById: {
              ...draft.squadsById,
              [sqId]: { ...nextSq, pilotIds: nextPilotIds },
            },
          },
        };
      });
      markDirty(editSlot);
    },
    [editSlot, pilotCatalog, config, pilotsById, ranksBySlug, markDirty]
  );

  const handleAssignPilot = (target: PilotEnlistmentTarget, pilotId: number) => {
    setDraftsBySlot((prev) => {
      const draft = prev[editSlot] ?? buildDraft(editSlot);
      const sq = draft.squadsById[target.squadId];
      if (!sq) return prev;
      const nextPids = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
      nextPids[target.shipIndex] = pilotId;
      return {
        ...prev,
        [editSlot]: {
          ...draft,
          squadsById: {
            ...draft.squadsById,
            [target.squadId]: { ...sq, pilotIds: nextPids },
          },
        },
      };
    });
    markDirty(editSlot);
    setPickingTarget(null);
    setBanner(null);
  };

  const handleClearPilot = useCallback(
    (sqId: number, shipIndex: number) => {
      setDraftsBySlot((prev) => {
        const draft = prev[editSlot] ?? buildDraft(editSlot);
        const sq = draft.squadsById[sqId];
        if (!sq) return prev;
        const nextPids = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
        nextPids[shipIndex] = 0;
        return {
          ...prev,
          [editSlot]: {
            ...draft,
            squadsById: {
              ...draft.squadsById,
              [sqId]: { ...sq, pilotIds: nextPids },
            },
          },
        };
      });
      markDirty(editSlot);
    },
    [editSlot, markDirty]
  );

  const handleSaveActiveLoadout = async () => {
    if (!config) return;
    if (!validation.valid) {
      setBanner({
        kind: 'err',
        text: validation.errors[0] || 'Resolve fleet validation errors first.',
      });
      return;
    }
    const validSquads = ALL_SQUAD_IDS.map((id) => currentDraft.squadsById[id])
      .filter((sq): sq is SPASquadComp => Boolean(sq && sq.units.length > 0))
      .map((sq) => ({
        ...sq,
        name: sq.name.trim() || `Squad ${sq.id}`,
        pilotIds: Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0),
      }));

    if (validSquads.length === 0) {
      setBanner({
        kind: 'err',
        text: `Slot 0${editSlot}: Dock at least 1 squad (1–5 ships) before saving.`,
      });
      return;
    }

    const indivSet = new Set<string>();
    for (const sq of validSquads) {
      for (const cls of sq.units) {
        if (indivSet.size < 8) indivSet.add(cls);
      }
    }

    setSaving(true);
    setBanner(null);
    try {
      const savedRes = await saveSPALoadout({
        slotIndex: editSlot,
        name: currentDraft.name.trim() || `Fleet Loadout 0${editSlot}`,
        individualUnits: Array.from(indivSet),
        squads: validSquads,
        battalions: [],
      });
      await saveMyFleetPilots(activePilotSlots);
      setInventory((prev) =>
        prev ? { ...prev, slottedPilotIds: activePilotSlots.map((s) => s.pilotId) } : prev
      );

      setSavedLoadouts((prev) => {
        const next = prev.filter((l) => l.slotIndex !== editSlot);
        next.push(savedRes.loadout);
        next.sort((a, b) => a.slotIndex - b.slotIndex);
        return next;
      });
      setDirtySlots((prev) => {
        const next = new Set(prev);
        next.delete(editSlot);
        return next;
      });
      onLoadoutsChanged?.();
      setBanner({
        kind: 'ok',
        text: `Saved "${savedRes.loadout.name}" (Slot 0${editSlot}) with ${activePilotSlots.length}/40 unique pilots.`,
      });
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save Barracks loadout',
      });
    } finally {
      setSaving(false);
    }
  };

  const libraryFactions = useMemo(() => {
    const s = new Set<string>();
    for (const p of pilotCatalog?.pilots ?? []) {
      if (p.factionSlug) s.add(p.factionSlug);
    }
    return Array.from(s).sort();
  }, [pilotCatalog]);

  const libraryPilots = useMemo(() => {
    if (!pilotCatalog) return [];
    const q = libSearch.trim().toLowerCase();
    return pilotCatalog.pilots
      .filter((p) => {
        if (libRank !== 'all' && p.rankSlug !== libRank) return false;
        if (libFaction !== 'all' && p.factionSlug !== libFaction) return false;
        const owned = getOwnedCount(p.pilotId);
        if (libOwnedOnly && owned !== undefined && owned < 1) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.slug.toLowerCase().includes(q) &&
          !p.factionSlug.toLowerCase().includes(q) &&
          !(p.preferredUnitClass || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const ra = ranksBySlug.get(a.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.name.localeCompare(b.name);
      });
  }, [pilotCatalog, libSearch, libRank, libFaction, libOwnedOnly, ranksBySlug, getOwnedCount]);

  const pilotDockContext = useMemo<FleetDockPilotContext | undefined>(() => {
    if (!pilotCatalog || !config) return undefined;
    return {
      catalog: pilotCatalog,
      slotErrors: validation.slotErrors,
      onOpenPilotEnlistment: (target) => {
        setPickingTarget(target);
      },
      onClearPilot: handleClearPilot,
      onInspectPilot: inventory
        ? (pilotId) => {
            setInspectPilotId(pilotId);
            setInspectOpen(true);
          }
        : undefined,
    };
  }, [pilotCatalog, config, validation.slotErrors, handleClearPilot, inventory]);

  const showOverlayBackButton = Boolean(exitLabel && exitLabel !== 'Main Menu');

  const renderVisualPilotFilters = (compact = false) => (
    <div className="flex flex-col gap-2 shrink-0">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={libSearch}
            onChange={(e) => setLibSearch(e.target.value)}
            placeholder="Search pilot, hull, faction..."
            className={`rounded-none pl-8 text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] ${
              compact ? 'h-7' : 'h-8'
            }`}
          />
        </div>
        <label className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[var(--spa-text-secondary)] cursor-pointer shrink-0">
          <Switch checked={libOwnedOnly} onCheckedChange={setLibOwnedOnly} />
          <span>Owned</span>
        </label>
        <span className="font-mono text-[10px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
          {libraryPilots.length} pilots
        </span>
      </div>

      {/* Visual Faction Crest Filter Chips (replaces native <select>) */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setLibFaction('all')}
          className={`px-2 py-0.5 spa-chamfer-sm border text-[10px] font-mono uppercase spa-snap cursor-pointer ${
            libFaction === 'all'
              ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
              : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
          }`}
        >
          All Factions
        </button>
        {libraryFactions.map((fKey) => {
          const faction = factionsByKey.get(fKey);
          const name = faction?.name ?? fKey;
          const crestUrl = resolveNarrativeMediaUrl(faction?.symbolAssetKey);
          const accent = faction?.accentColor || '#00e5ff';
          const active = libFaction === fKey;
          return (
            <button
              key={fKey}
              type="button"
              onClick={() => setLibFaction(fKey)}
              className={`inline-flex items-center gap-1.5 px-2 py-0.5 spa-chamfer-sm border text-[10px] font-mono spa-snap cursor-pointer ${
                active
                  ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-white'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              }`}
            >
              {crestUrl && !brokenCrests[fKey] ? (
                <img
                  src={crestUrl}
                  alt=""
                  onError={() => setBrokenCrests((prev) => ({ ...prev, [fKey]: true }))}
                  className="size-3.5 object-contain shrink-0"
                  draggable={false}
                />
              ) : (
                <span
                  className="size-2 shrink-0"
                  style={{ backgroundColor: accent }}
                />
              )}
              <span className="truncate max-w-[110px]">{name}</span>
            </button>
          );
        })}
      </div>

      {/* Visual RankSymbolIcon Filter Chips */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setLibRank('all')}
          className={`px-2 py-0.5 spa-chamfer-sm border text-[10px] font-mono uppercase spa-snap cursor-pointer ${
            libRank === 'all'
              ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
              : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
          }`}
        >
          All Ranks
        </button>
        {(pilotCatalog?.ranks ?? []).map((r) => (
          <button
            key={r.rankSlug}
            type="button"
            onClick={() => setLibRank(r.rankSlug)}
            title={r.displayName}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border text-[10px] font-mono uppercase spa-snap cursor-pointer ${
              libRank === r.rankSlug
                ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
            }`}
          >
            <RankSymbolIcon
              symbolKey={r.symbolKey}
              rankSlug={r.rankSlug}
              primaryColor={r.accentColor || undefined}
              secondaryColor={r.accentColorSecondary || undefined}
              size={11}
            />
            <span>{r.abbreviation}</span>
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full flex flex-col overflow-hidden text-[var(--spa-text-primary)] select-none bg-[#05070d]">
        {/* Baked Drydock Gantry Backdrop + Dark Scrim (Zero backdrop-filter) */}
        <img
          src="/assets/ui/hangar_bay_backdrop.webp"
          alt=""
          aria-hidden="true"
          draggable={false}
          className="fixed inset-0 z-0 w-full h-full object-cover opacity-55 pointer-events-none select-none"
        />
        <div
          aria-hidden="true"
          className="fixed inset-0 z-0 pointer-events-none bg-[linear-gradient(180deg,rgba(5,7,13,0.78)_0%,rgba(6,10,18,0.68)_42%,rgba(5,7,13,0.92)_100%)]"
        />

        {/* Standardized h-10 SecondaryWorkbenchBar */}
        <SecondaryWorkbenchBar
          accent="amber"
          left={
            <>
              {showOverlayBackButton && (
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={onExit}
                >
                  <ArrowLeft className="size-3.5" />
                  <span>{exitLabel}</span>
                </ChamferButton>
              )}

              <div className="flex items-center gap-1">
                {(
                  [
                    {
                      id: 'loadouts' as const,
                      label: 'Loadouts & Docking',
                      icon: <Layers className="size-3.5" />,
                    },
                    {
                      id: 'pilots' as const,
                      label: 'Pilots & Evolution',
                      icon: <GitBranch className="size-3.5" />,
                    },
                    {
                      id: 'hangar' as const,
                      label: 'Hangar 3D Cosmetics',
                      icon: <Sparkles className="size-3.5" />,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFleetTab(t.id)}
                    className={`inline-flex items-center gap-1.5 h-7 px-2.5 spa-chamfer-sm border font-display text-[10px] font-bold uppercase tracking-[0.1em] spa-snap cursor-pointer whitespace-nowrap ${
                      fleetTab === t.id
                        ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                    }`}
                  >
                    {t.icon}
                    <span>{t.label}</span>
                  </button>
                ))}
              </div>
            </>
          }
          right={
            fleetTab === 'loadouts' ? (
              <div className="flex items-center gap-1.5">
                <div className="hidden lg:flex items-center gap-1">
                  {LOADOUT_SLOTS.map((slot) => {
                    const isSaved = savedLoadouts.some((l) => l.slotIndex === slot);
                    const isDirty = dirtySlots.has(slot);
                    const active = slot === editSlot;
                    return (
                      <button
                        key={slot}
                        type="button"
                        onClick={() => setEditSlot(slot)}
                        className={`h-7 px-2 spa-chamfer-sm border font-mono text-[11px] font-bold spa-tabular spa-snap cursor-pointer ${
                          active
                            ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                            : isDirty
                            ? 'border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                            : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                        }`}
                      >
                        0{slot}
                        {isDirty ? '*' : isSaved ? '·' : ''}
                      </button>
                    );
                  })}
                </div>

                <Input
                  value={currentDraft.name}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraftsBySlot((prev) => ({
                      ...prev,
                      [editSlot]: {
                        ...(prev[editSlot] ?? buildDraft(editSlot)),
                        name: val,
                      },
                    }));
                    markDirty(editSlot);
                  }}
                  placeholder={`Fleet Loadout 0${editSlot}`}
                  className="hidden xl:block h-7 w-40 rounded-none text-[11px] font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                />

                <div className="hidden 2xl:flex items-center gap-1 font-mono text-[10px] spa-tabular">
                  <Badge variant="outline" className="h-6 rounded-none border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                    Pilots {activePilotSlots.length}/40
                  </Badge>
                  <Badge variant="outline" className="h-6 rounded-none border-[var(--spa-border-danger)] text-[var(--spa-danger)]">
                    GADM {validation.grandAdmiralCount}/1
                  </Badge>
                  <Badge variant="outline" className="h-6 rounded-none border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                    B1:{validation.admiralCountByBattalion[1] ?? 0}/1 · B2:{validation.admiralCountByBattalion[2] ?? 0}/1
                  </Badge>
                </div>

                <ChamferButton
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={loading || saving}
                  title="Reload loadouts & pilot library"
                  onClick={() => void loadAll()}
                  className="w-7"
                >
                  <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
                </ChamferButton>

                <ChamferButton
                  type="button"
                  variant="primary"
                  size="xs"
                  disabled={saving || !validation.valid}
                  onClick={() => void handleSaveActiveLoadout()}
                >
                  <Save className="size-3.5" />
                  <span>
                    {saving ? 'Saving...' : dirtySlots.has(editSlot) ? 'Save Loadout*' : 'Save Loadout'}
                  </span>
                </ChamferButton>
              </div>
            ) : fleetTab === 'pilots' && inventory ? (
              <div className="flex items-center gap-2 font-mono text-[10px] spa-tabular">
                <span className="text-[var(--spa-text-muted)] uppercase hidden sm:inline">
                  Materials:
                </span>
                <Badge variant="outline" className="h-6 rounded-none border-[var(--spa-border-dim)] text-[var(--spa-text-primary)]">
                  T1: {inventory.resources.tier1}
                </Badge>
                <Badge variant="outline" className="h-6 rounded-none border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                  T2: {inventory.resources.tier2}
                </Badge>
                <Badge variant="outline" className="h-6 rounded-none border-purple-500/50 text-purple-300">
                  T3: {inventory.resources.tier3}
                </Badge>
              </div>
            ) : null
          }
        />

        {/* Viewport-Locked Master-Detail Workspace (calc(100vh - 88px)) */}
        <div className="relative z-10 flex-1 min-h-0 overflow-hidden flex flex-col px-3.5 sm:px-4 py-3 gap-2.5 max-w-[1520px] w-full mx-auto">
          {banner && (
            <div
              className={`shrink-0 px-3 py-1.5 spa-chamfer-sm border text-xs font-mono flex items-center gap-2 ${
                banner.kind === 'ok'
                  ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                  : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
              }`}
            >
              {banner.kind === 'ok' ? (
                <Check className="size-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="size-3.5 shrink-0" />
              )}
              <span>{banner.text}</span>
            </div>
          )}

          {loading || !config ? (
            <div className="flex-1 flex items-center justify-center font-mono text-xs uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
              Loading Fleet Hangar, Loadouts &amp; CCG Pilot Library...
            </div>
          ) : fleetTab === 'loadouts' ? (
            <div className="flex-1 min-h-0 flex flex-col gap-2.5 overflow-hidden">
              {/* Compact responsive slot/legality strip on smaller viewports (< 2xl) */}
              <div className="2xl:hidden shrink-0 flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 spa-surface-bulkhead spa-chamfer-sm border border-[var(--spa-border-dim)]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="flex lg:hidden items-center gap-1">
                    {LOADOUT_SLOTS.map((slot) => {
                      const isSaved = savedLoadouts.some((l) => l.slotIndex === slot);
                      const isDirty = dirtySlots.has(slot);
                      const active = slot === editSlot;
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setEditSlot(slot)}
                          className={`h-7 px-2 spa-chamfer-sm border font-mono text-[11px] font-bold spa-tabular cursor-pointer ${
                            active
                              ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                              : isDirty
                              ? 'border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                              : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)]'
                          }`}
                        >
                          0{slot}
                          {isDirty ? '*' : isSaved ? '·' : ''}
                        </button>
                      );
                    })}
                  </div>
                  <Input
                    value={currentDraft.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDraftsBySlot((prev) => ({
                        ...prev,
                        [editSlot]: {
                          ...(prev[editSlot] ?? buildDraft(editSlot)),
                          name: val,
                        },
                      }));
                      markDirty(editSlot);
                    }}
                    placeholder={`Fleet Loadout 0${editSlot}`}
                    className="xl:hidden h-7 w-44 rounded-none text-[11px] font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] spa-tabular">
                  <Badge variant="outline" className="rounded-none border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                    Pilots {activePilotSlots.length}/40
                  </Badge>
                  <Badge variant="outline" className="rounded-none border-[var(--spa-border-danger)] text-[var(--spa-danger)]">
                    GADM {validation.grandAdmiralCount}/1
                  </Badge>
                  <Badge variant="outline" className="rounded-none border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                    B1 ADM {validation.admiralCountByBattalion[1] ?? 0}/1 · B2 ADM {validation.admiralCountByBattalion[2] ?? 0}/1
                  </Badge>
                </div>
              </div>

              {!validation.valid && (
                <div className="shrink-0 px-3 py-1.5 spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-xs font-mono text-[var(--spa-danger)] flex items-center gap-2">
                  <AlertTriangle className="size-4 shrink-0" />
                  <span>{validation.errors[0]}</span>
                </div>
              )}

              {/* Locked Master-Detail Split: Left 615px FleetDockCard | Right Independent-Scroll Pilot Quick-Assign Rail */}
              <div className="flex-1 min-h-0 grid grid-cols-1 xl:grid-cols-[615px_minmax(0,1fr)] gap-3.5 overflow-hidden">
                <ScrollArea className="h-full min-h-0 pr-1">
                  <FleetDockCard
                    units={config.units}
                    resources={config.resources}
                    squadCostMultiplier={config.ruleset.squadCostMultiplier}
                    squadsById={currentDraft.squadsById}
                    onUpdateSquad={handleUpdateSquad}
                    pilotDock={pilotDockContext}
                    resetKey={editSlot}
                  />
                </ScrollArea>

                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="cyan"
                  className="h-full min-h-0 font-sans select-none"
                  headerLeft={<span>Pilot Quick-Assign &amp; Inspection Rail</span>}
                  headerRight={
                    <span className="spa-tabular">{libraryPilots.length} Matching</span>
                  }
                  contentClassName="p-3 gap-2.5 flex flex-col min-h-0 overflow-hidden"
                >
                  {renderVisualPilotFilters(true)}

                  <ScrollArea className="flex-1 min-h-0 pr-1.5">
                    <div className="grid grid-cols-2 sm:grid-cols-3 2xl:grid-cols-4 gap-2.5 pb-2">
                      {libraryPilots.map((pilot) => (
                        <PilotCcgCard
                          key={pilot.pilotId}
                          pilot={pilot}
                          rank={ranksBySlug.get(pilot.rankSlug)}
                          faction={factionsByKey.get(pilot.factionSlug)}
                          doctrinesById={doctrinesById}
                          skillsById={skillsById}
                          perksById={perksById}
                          ownedCount={getOwnedCount(pilot.pilotId)}
                          slottedLabel={slotLabelByPilotId.get(pilot.pilotId) ?? null}
                          compact
                          onClick={() => {
                            setInspectPilotId(pilot.pilotId);
                            setInspectOpen(true);
                          }}
                        />
                      ))}
                      {libraryPilots.length === 0 && (
                        <div className="col-span-full py-12 text-center text-xs font-mono text-[var(--spa-text-muted)]">
                          No pilots match this filter.
                        </div>
                      )}
                    </div>
                  </ScrollArea>
                </TacticalFrame>
              </div>
            </div>
          ) : fleetTab === 'pilots' ? (
            /* Sub-Tab 2: Full-Width Searchable Pilots & Evolution Library */
            <TacticalFrame
              variant="telemetry"
              chamfer="md"
              accent="amber"
              className="flex-1 min-h-0 font-sans"
              headerLeft={<span>Command Pilot Library · Click Any Card to Inspect &amp; Evolve</span>}
              headerRight={
                <span className="spa-tabular">{libraryPilots.length} Profiles</span>
              }
              contentClassName="p-3.5 gap-3 flex flex-col min-h-0 overflow-hidden"
            >
              {renderVisualPilotFilters(false)}

              <ScrollArea className="flex-1 min-h-0 pr-2">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3 pb-2">
                  {libraryPilots.map((pilot) => (
                    <PilotCcgCard
                      key={pilot.pilotId}
                      pilot={pilot}
                      rank={ranksBySlug.get(pilot.rankSlug)}
                      faction={factionsByKey.get(pilot.factionSlug)}
                      doctrinesById={doctrinesById}
                      skillsById={skillsById}
                      perksById={perksById}
                      ownedCount={getOwnedCount(pilot.pilotId)}
                      slottedLabel={slotLabelByPilotId.get(pilot.pilotId) ?? null}
                      compact
                      onClick={() => {
                        setInspectPilotId(pilot.pilotId);
                        setInspectOpen(true);
                      }}
                    />
                  ))}
                  {libraryPilots.length === 0 && (
                    <div className="col-span-full py-14 text-center text-xs font-mono text-[var(--spa-text-muted)]">
                      No pilots match this filter.
                    </div>
                  )}
                </div>
              </ScrollArea>
            </TacticalFrame>
          ) : (
            /* Sub-Tab 3: First-Class Embedded Hangar 3D Cosmetics Workspace */
            <TacticalFrame
              variant="telemetry"
              chamfer="md"
              accent="cyan"
              className="flex-1 min-h-0"
              headerLeft={<span>Hangar 3D Cosmetics Bay · Live WebGL2 Turntable</span>}
              headerRight={<span>GGX Livery · Trail · Shield</span>}
              contentClassName="p-3.5 flex flex-col min-h-0 overflow-hidden"
            >
              <ArenaHangarWorkspace units={config.units} active={fleetTab === 'hangar'} embedded />
            </TacticalFrame>
          )}
        </div>

        {/* Shared Pilot Enlistment Modal for Clicked Pilot Bay */}
        {config && (
          <PilotEnlistmentModal
            target={pickingTarget}
            currentAssignedPilotId={
              pickingTarget
                ? currentDraft.squadsById[pickingTarget.squadId]?.pilotIds?.[
                    pickingTarget.shipIndex
                  ] ?? 0
                : 0
            }
            catalog={pilotCatalog}
            units={config.units}
            activePilotSlots={activePilotSlots}
            inventory={inventory}
            onAssign={handleAssignPilot}
            onRevertToDrone={(t) => handleClearPilot(t.squadId, t.shipIndex)}
            onClose={() => setPickingTarget(null)}
          />
        )}

        {/* Pilot Inspection, Full Linear Evo Tree & Dismantle Modal */}
        {pilotCatalog && inventory && (
          <PilotInspectEvoModal
            open={inspectOpen}
            initialPilotId={inspectPilotId}
            catalog={pilotCatalog}
            inventory={inventory}
            onInventoryUpdated={(nextInv) => {
              setInventory(nextInv);
              const totalPacks = Object.values(nextInv.packs ?? {}).reduce(
                (a, b) => a + (b > 0 ? b : 0),
                0
              );
              useStoreCartStore.getState().setUnopenedPacksCount(totalPacks);
            }}
            onClose={() => setInspectOpen(false)}
          />
        )}
      </div>
    </TooltipProvider>
  );
};
