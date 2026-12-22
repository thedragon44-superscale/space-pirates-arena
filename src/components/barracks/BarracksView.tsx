// src/components/barracks/BarracksView.tsx
// Dedicated Account Barracks Hub:
//   Tab 1: Fleet Loadouts & Squad Builder (Slots 01..05, 2 Battalions × 4 Squads × 5 Ships + 40 Unique Pilots)
//   Tab 2: CCG Pilot Library, Requisition Packs, Dismantle & Linear Evolution
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  PackageOpen,
  RefreshCw,
  Save,
  Sparkles,
  Store,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useNavigationGuard, useSubmodeTag } from '../../config/shellStore';
import {
  type SPAConfigSnapshot,
  type SPAPlayerLoadout,
  type SPASquadComp,
  fetchSPAConfig,
  fetchSPALoadouts,
  saveSPALoadout,
} from '../../services/spaService';
import {
  type PilotPackConfig,
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchMyFleetPilots,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
  openPilotPack,
  saveMyFleetPilots,
} from '../../services/pilotFleetService';
import type { PilotProfile } from '../../services/pilotAdminService';
import type { PlayerSession } from '../../services/walletService';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
import { validateFleetPilots } from '../../utils/pilotFleetValidation';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  buildSquadsMap,
} from '../common/FleetDockCard';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { PilotCcgCard } from '../common/PilotCcgCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../common/PilotEnlistmentModal';
import { RankSymbolIcon } from '../common/RankSymbolIcon';
import { PilotInspectEvoModal } from '../spacePiratesArena/PilotInspectEvoModal';

export interface BarracksViewProps {
  player: PlayerSession;
  onExit: () => void;
  onLoadoutsChanged?: () => void;
  exitLabel?: string;
}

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
  // Preserve embedded pilotIds if the loadout has been saved with pilotIds (including all-drone [0, 0, ...]);
  // only fall back to legacy spa_player_fleet_pilots for Slot 1 when no squad has a pilotIds array yet.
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
  useSubmodeTag('Barracks · Fleet & Pilot Command');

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

  // Side-card & Library tab filters
  const [sideCardTab, setSideCardTab] = useState<'library' | 'packs' | 'shop'>('library');
  const [openingPackSlug, setOpeningPackSlug] = useState<string | null>(null);
  const [lastPulledIds, setLastPulledIds] = useState<number[]>([]);
  const [libSearch, setLibSearch] = useState<string>('');
  const [libRank, setLibRank] = useState<string>('all');
  const [libFaction, setLibFaction] = useState<string>('all');
  const [libOwnedOnly, setLibOwnedOnly] = useState<boolean>(false);

  // Inspection / Evo / Packs modal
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
      if (inv) setInventory(inv);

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

  // Project active slot's squads into 40-slot PlayerFleetPilotSlot[] for real-time validation & synergy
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
        // Keep pilotIds aligned with ship slots & clear non-Admiral if slot changed to Command Ship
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
      setBanner({ kind: 'err', text: validation.errors[0] || 'Resolve fleet validation errors first.' });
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
      setBanner({ kind: 'err', text: `Slot 0${editSlot}: Dock at least 1 squad (1–5 ships) before saving.` });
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

  // Library cards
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

  const totalPacksOwned = Object.values(inventory?.packs ?? {}).reduce((a, b) => a + b, 0);

  const shopPacks = useMemo(() => {
    const all = inventory?.packConfigs ?? [];
    const listed = all.filter((pc) => pc.isShopListed);
    return listed.length > 0 ? listed : all;
  }, [inventory]);

  const formatPackSummary = (pc: PilotPackConfig): string => {
    const fixedCount = pc.guaranteedPilotIds?.length ?? 0;
    const randCount = pc.cardsPerPack ?? 0;
    if (pc.packMode === 'curated') {
      return `${fixedCount} guaranteed pilot${fixedCount === 1 ? '' : 's'}`;
    }
    if (pc.packMode === 'hybrid') {
      return `${fixedCount} guaranteed + ${randCount} random`;
    }
    return `${randCount} random pilot${randCount === 1 ? '' : 's'}`;
  };

  const formatPackCents = (cents: number): string => {
    const safe = Math.max(0, Math.round(cents || 0));
    return `$${(safe / 100).toFixed(2)}`;
  };

  const handleOpenPackInline = async (packSlug: string) => {
    setOpeningPackSlug(packSlug);
    setBanner(null);
    setLastPulledIds([]);
    try {
      const res = await openPilotPack(packSlug);
      setInventory(res.inventory);
      setLastPulledIds(res.pulledPilotIds);
      const pulledNames = res.pulledPilotIds
        .map((id) => pilotsById.get(id)?.name ?? `#${id}`)
        .join(', ');
      setBanner({
        kind: 'ok',
        text: `Opened ${packSlug}: Pulled ${pulledNames} (+T1:${res.bonusResources.tier1} T2:${res.bonusResources.tier2} T3:${res.bonusResources.tier3})`,
      });
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to open pilot pack',
      });
    } finally {
      setOpeningPackSlug(null);
    }
  };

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

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full flex flex-col overflow-hidden text-[var(--spa-text-primary)] select-none">
        <MenuSpaceBackdrop accentTint="cyan" />

        {/* Main Content */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="max-w-[1440px] mx-auto p-3.5 sm:p-4 flex flex-col gap-3.5">
            {banner && (
              <div
                className={`px-3 py-2 rounded border text-xs font-mono flex items-center gap-2 ${
                  banner.kind === 'ok'
                    ? 'border-emerald-500/50 bg-emerald-950/60 text-emerald-200'
                    : 'border-red-500/50 bg-red-950/60 text-red-200'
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
              <div className="p-10 text-center font-mono text-xs text-slate-400">
                Loading Barracks Fleet Loadouts &amp; CCG Pilot Library...
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {/* Loadout Slot Selector & Save Strip */}
                <div className="rounded border border-cyan-500/30 bg-slate-950/80 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {showOverlayBackButton && (
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="sm"
                        onClick={onExit}
                      >
                        <ArrowLeft className="size-3.5" />
                        <span>{exitLabel}</span>
                      </ChamferButton>
                    )}
                    <div className="flex items-center gap-1">
                      {LOADOUT_SLOTS.map((slot) => {
                        const isSaved = savedLoadouts.some((l) => l.slotIndex === slot);
                        const isDirty = dirtySlots.has(slot);
                        const active = slot === editSlot;
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setEditSlot(slot)}
                            className={`h-8 px-2.5 rounded border font-mono text-xs font-bold transition cursor-pointer ${
                              active
                                ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                : isDirty
                                ? 'border-amber-400/70 bg-amber-950/40 text-amber-200'
                                : 'border-slate-700 bg-slate-900/70 text-slate-400 hover:text-slate-200'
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
                      className="h-8 w-48 sm:w-60 text-xs font-mono bg-slate-900 border-slate-700"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                    <Badge variant="outline" className="border-cyan-500/50 text-cyan-200">
                      Pilots {activePilotSlots.length}/40
                    </Badge>
                    <Badge variant="outline" className="border-rose-500/50 text-rose-200">
                      GADM {validation.grandAdmiralCount}/1
                    </Badge>
                    <Badge variant="outline" className="border-amber-500/50 text-amber-200">
                      B1 ADM {validation.admiralCountByBattalion[1] ?? 0}/1 · B2 ADM{' '}
                      {validation.admiralCountByBattalion[2] ?? 0}/1
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={loading || saving}
                      title="Reload loadouts & pilot library"
                      onClick={() => void loadAll()}
                      className="h-8 w-8 p-0 border-slate-700 bg-slate-900/80 text-slate-300 hover:text-white cursor-pointer"
                    >
                      <RefreshCw className="size-3.5" />
                    </Button>
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={saving || !validation.valid}
                      onClick={() => void handleSaveActiveLoadout()}
                    >
                      <Save className="size-3.5" />
                      <span>
                        {saving ? 'Saving...' : dirtySlots.has(editSlot) ? 'Save Loadout*' : 'Save Loadout'}
                      </span>
                    </ChamferButton>
                  </div>
                </div>

                {!validation.valid && (
                  <div className="px-3 py-2 rounded border border-red-500/60 bg-red-950/60 text-xs font-mono text-red-200 flex items-center gap-2">
                    <AlertTriangle className="size-4 shrink-0" />
                    <span>{validation.errors[0]}</span>
                  </div>
                )}

                {/* Side-by-Side Workspace: Left Vertical 4-Squad Fleet Docker + Right Tabbed Pilot Library & Packs Card */}
                <div className="grid grid-cols-1 xl:grid-cols-[615px_minmax(0,1fr)] gap-3.5 items-start">
                  <FleetDockCard
                    units={config.units}
                    resources={config.resources}
                    squadCostMultiplier={config.ruleset.squadCostMultiplier}
                    squadsById={currentDraft.squadsById}
                    onUpdateSquad={handleUpdateSquad}
                    pilotDock={pilotDockContext}
                    resetKey={editSlot}
                  />

                  {/* Right Card: Pilot Library & Unopened Packs (2 Tabs) */}
                  <TacticalFrame
                    variant="telemetry"
                    chamfer="md"
                    accent="cyan"
                    className="font-sans select-none"
                    contentClassName="p-2.5 gap-2.5 flex flex-col"
                  >
                    {/* Card Header with 3 Tabs: Library | Unopened Packs | Shop */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setSideCardTab('library')}
                          className={`inline-flex items-center gap-1.5 h-7 px-2.5 spa-chamfer-sm border text-xs font-semibold transition cursor-pointer ${
                            sideCardTab === 'library'
                              ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                              : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-slate-300 hover:text-white'
                          }`}
                        >
                          <BookOpen className="size-3.5" />
                          <span>Library</span>
                          <span className="font-mono text-[10px] opacity-80">
                            ({libraryPilots.length})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSideCardTab('packs')}
                          className={`inline-flex items-center gap-1.5 h-7 px-2.5 spa-chamfer-sm border text-xs font-semibold transition cursor-pointer ${
                            sideCardTab === 'packs'
                              ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                              : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-slate-300 hover:text-white'
                          }`}
                        >
                          <PackageOpen className="size-3.5" />
                          <span>Unopened Packs</span>
                          <span
                            className={`font-mono text-[10px] px-1 rounded ${
                              totalPacksOwned > 0
                                ? 'bg-amber-500/25 text-amber-200'
                                : 'opacity-70'
                            }`}
                          >
                            {totalPacksOwned}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSideCardTab('shop')}
                          className={`inline-flex items-center gap-1.5 h-7 px-2.5 spa-chamfer-sm border text-xs font-semibold transition cursor-pointer ${
                            sideCardTab === 'shop'
                              ? 'border-emerald-400 bg-emerald-500/18 text-emerald-200'
                              : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-slate-300 hover:text-white'
                          }`}
                        >
                          <Store className="size-3.5" />
                          <span>Shop</span>
                          <span className="font-mono text-[10px] opacity-80">
                            ({shopPacks.length})
                          </span>
                        </button>
                      </div>

                      {sideCardTab === 'library' && (
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer">
                          <Switch checked={libOwnedOnly} onCheckedChange={setLibOwnedOnly} />
                          Owned
                        </label>
                      )}
                    </div>

                    {sideCardTab === 'library' ? (
                      <div className="flex flex-col gap-2">
                        {/* Compact Search + Faction + Rank SVG Filters */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                          <Input
                            value={libSearch}
                            onChange={(e) => setLibSearch(e.target.value)}
                            placeholder="Search pilot, hull, faction..."
                            className="h-7 text-xs bg-slate-950/90 border-slate-700"
                          />
                          <select
                            aria-label="Filter library by faction"
                            value={libFaction}
                            onChange={(e) => setLibFaction(e.target.value)}
                            className="h-7 rounded bg-slate-950/90 border border-slate-700 px-2 text-xs text-slate-200"
                          >
                            <option value="all">All Factions</option>
                            {libraryFactions.map((f) => (
                              <option key={f} value={f}>
                                {factionsByKey.get(f)?.name ?? f}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setLibRank('all')}
                            className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase cursor-pointer ${
                              libRank === 'all'
                                ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            All
                          </button>
                          {(pilotCatalog?.ranks ?? []).map((r) => (
                            <button
                              key={r.rankSlug}
                              type="button"
                              onClick={() => setLibRank(r.rankSlug)}
                              title={r.displayName}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-mono uppercase cursor-pointer ${
                                libRank === r.rankSlug
                                  ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                                  : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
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

                        {/* Scrollable 2:3 Pilot CCG Card Grid */}
                        <ScrollArea className="h-[545px] pr-1.5">
                          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5 pb-1">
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
                              <div className="col-span-full py-12 text-center text-xs text-slate-500">
                                No pilots match this filter.
                              </div>
                            )}
                          </div>
                        </ScrollArea>
                      </div>
                    ) : sideCardTab === 'packs' ? (
                      /* TAB 2: UNOPENED PACKS */
                      <div className="flex flex-col gap-3">
                        {inventory ? (
                          <>
                            {/* Crafting Resource Summary */}
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950/75 px-3 py-2 text-xs font-mono">
                              <span className="text-slate-400 uppercase text-[10px]">
                                Crafting Materials
                              </span>
                              <div className="flex items-center gap-3">
                                <span className="text-slate-200">
                                  T1: <strong>{inventory.resources.tier1}</strong>
                                </span>
                                <span className="text-cyan-300">
                                  T2: <strong>{inventory.resources.tier2}</strong>
                                </span>
                                <span className="text-purple-300">
                                  T3: <strong>{inventory.resources.tier3}</strong>
                                </span>
                              </div>
                            </div>

                            {/* Unopened Packs List */}
                            <ScrollArea className="h-[530px] pr-1.5">
                              <div className="flex flex-col gap-2.5 pb-1">
                                {inventory.packConfigs.length === 0 && (
                                  <div className="py-10 text-center text-xs text-slate-500">
                                    No requisition pack types configured.
                                  </div>
                                )}
                                {inventory.packConfigs.map((pc) => {
                                  const qty = inventory.packs?.[pc.packSlug] ?? 0;
                                  const isOpening = openingPackSlug === pc.packSlug;
                                  const guaranteedIds = pc.guaranteedPilotIds ?? [];
                                  const guaranteedRank = pc.guaranteedRankSlug
                                    ? ranksBySlug.get(pc.guaranteedRankSlug)
                                    : undefined;
                                  return (
                                    <div
                                      key={pc.packSlug}
                                      className={`rounded border p-3 flex flex-col gap-2 transition ${
                                        qty > 0
                                          ? 'border-amber-500/45 bg-amber-950/15'
                                          : 'border-slate-800 bg-slate-950/60 opacity-75'
                                      }`}
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0">
                                          <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="text-sm font-semibold text-amber-200 truncate">
                                              {pc.displayName}
                                            </span>
                                            <Badge
                                              variant="outline"
                                              className={
                                                pc.packMode === 'curated'
                                                  ? 'text-[9px] px-1.5 py-0 border-emerald-500/50 text-emerald-300 uppercase'
                                                  : pc.packMode === 'hybrid'
                                                  ? 'text-[9px] px-1.5 py-0 border-purple-500/50 text-purple-300 uppercase'
                                                  : 'text-[9px] px-1.5 py-0 border-cyan-500/50 text-cyan-300 uppercase'
                                              }
                                            >
                                              {pc.packMode === 'curated'
                                                ? 'Curated'
                                                : pc.packMode === 'hybrid'
                                                ? 'Hybrid'
                                                : 'Random'}
                                            </Badge>
                                          </div>
                                          {pc.description && (
                                            <div className="text-xs text-slate-400 mt-0.5 leading-snug">
                                              {pc.description}
                                            </div>
                                          )}
                                        </div>
                                        <Badge
                                          variant="outline"
                                          className={
                                            qty > 0
                                              ? 'font-mono text-xs border-amber-400 text-amber-200 shrink-0'
                                              : 'font-mono text-xs border-slate-700 text-slate-500 shrink-0'
                                          }
                                        >
                                          x{qty}
                                        </Badge>
                                      </div>

                                      {/* Curated Guaranteed Pilots Preview */}
                                      {guaranteedIds.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-1">
                                          <span className="text-[10px] font-mono text-emerald-300 mr-0.5">
                                            Includes:
                                          </span>
                                          {guaranteedIds.map((pid, idx) => {
                                            const gp = pilotsById.get(pid);
                                            const grk = gp ? ranksBySlug.get(gp.rankSlug) : undefined;
                                            return (
                                              <button
                                                key={`${pid}-${idx}`}
                                                type="button"
                                                onClick={() => {
                                                  setInspectPilotId(pid);
                                                  setInspectOpen(true);
                                                }}
                                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/35 bg-emerald-950/35 text-[10px] text-emerald-100 hover:border-emerald-300 cursor-pointer"
                                              >
                                                <RankSymbolIcon
                                                  symbolKey={grk?.symbolKey}
                                                  rankSlug={gp?.rankSlug ?? 'ensign'}
                                                  primaryColor={grk?.accentColor || undefined}
                                                  secondaryColor={grk?.accentColorSecondary || undefined}
                                                  size={10}
                                                />
                                                <span>{gp ? gp.name : `#${pid}`}</span>
                                              </button>
                                            );
                                          })}
                                        </div>
                                      )}

                                      {/* Guaranteed Rank Floor Badge */}
                                      {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                                        <div className="inline-flex items-center gap-1.5 text-[10px] font-mono text-amber-200">
                                          <Sparkles className="size-3 text-amber-400 shrink-0" />
                                          <span>
                                            Guaranteed {pc.guaranteedRankCount}x{' '}
                                            {pc.guaranteedRankExact ? 'Exact ' : 'At Least '}
                                            {guaranteedRank?.displayName ?? pc.guaranteedRankSlug}
                                            {pc.guaranteedRankExact ? '' : '+'}
                                          </span>
                                        </div>
                                      )}

                                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-white/5">
                                        <span className="text-[11px] font-mono text-slate-400">
                                          {formatPackSummary(pc)} · +T1:{pc.tier1Grant} T2:
                                          {pc.tier2Grant} T3:{pc.tier3Grant}
                                        </span>
                                        <Button
                                          type="button"
                                          size="sm"
                                          disabled={openingPackSlug !== null || qty < 1}
                                          onClick={() => void handleOpenPackInline(pc.packSlug)}
                                          className="h-7 px-3 text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
                                        >
                                          <Sparkles className="size-3.5 mr-1" />
                                          {isOpening ? 'Opening...' : 'Open Pack'}
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })}

                                {/* Recently Pulled Cards Showcase */}
                                {lastPulledIds.length > 0 && (
                                  <div className="mt-2 pt-3 border-t border-slate-800 flex flex-col gap-2">
                                    <div className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                                      <Sparkles className="size-3.5" />
                                      Recently Pulled Pilots (Click to Inspect / Evolve)
                                    </div>
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                                      {lastPulledIds.map((pid, idx) => {
                                        const pulled = pilotsById.get(pid);
                                        if (!pulled) return null;
                                        return (
                                          <PilotCcgCard
                                            key={`${pid}-${idx}`}
                                            pilot={pulled}
                                            rank={ranksBySlug.get(pulled.rankSlug)}
                                            faction={factionsByKey.get(pulled.factionSlug)}
                                            doctrinesById={doctrinesById}
                                            skillsById={skillsById}
                                            perksById={perksById}
                                            ownedCount={getOwnedCount(pulled.pilotId)}
                                            compact
                                            onClick={() => {
                                              setInspectPilotId(pulled.pilotId);
                                              setInspectOpen(true);
                                            }}
                                          />
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            </ScrollArea>
                          </>
                        ) : (
                          <div className="py-12 text-center text-xs text-slate-500">
                            Pack inventory unavailable.
                          </div>
                        )}
                      </div>
                    ) : (
                      /* TAB 3: BARRACKS PACK SHOP (Read-Only Catalog — Admin Grant & Campaign Distro) */
                      <div className="flex flex-col gap-3">
                        <div className="rounded border border-emerald-500/35 bg-emerald-950/20 px-3 py-2 text-[11px] font-mono text-emerald-200 flex items-start gap-2">
                          <Store className="size-3.5 shrink-0 mt-0.5 text-emerald-400" />
                          <span>
                            Requisition packs are currently distributed via{' '}
                            <strong>Campaign Rewards</strong> and{' '}
                            <strong>Command Grants</strong>. Inspect pack rosters and drop rates
                            below; direct shop purchases will open soon.
                          </span>
                        </div>

                        <ScrollArea className="h-[520px] pr-1.5">
                          <div className="flex flex-col gap-2.5 pb-1">
                            {shopPacks.length === 0 && (
                              <div className="py-12 text-center text-xs text-slate-500">
                                No packs available in the catalog yet.
                              </div>
                            )}
                            {shopPacks.map((pc) => {
                              const ownedQty = inventory?.packs?.[pc.packSlug] ?? 0;
                              const guaranteedIds = pc.guaranteedPilotIds ?? [];
                              const guaranteedRank = pc.guaranteedRankSlug
                                ? ranksBySlug.get(pc.guaranteedRankSlug)
                                : undefined;
                              const weightEntries = Object.entries(pc.rankWeights ?? {}).filter(
                                ([, w]) => w > 0
                              );
                              const totalW = weightEntries.reduce((s, [, w]) => s + w, 0);

                              return (
                                <div
                                  key={pc.packSlug}
                                  className="rounded border border-slate-800 bg-slate-950/75 p-3 flex flex-col gap-2"
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="text-sm font-semibold text-slate-100 truncate">
                                          {pc.displayName}
                                        </span>
                                        <Badge
                                          variant="outline"
                                          className={
                                            pc.packMode === 'curated'
                                              ? 'text-[9px] px-1.5 py-0 border-emerald-500/50 text-emerald-300 uppercase'
                                              : pc.packMode === 'hybrid'
                                              ? 'text-[9px] px-1.5 py-0 border-purple-500/50 text-purple-300 uppercase'
                                              : 'text-[9px] px-1.5 py-0 border-cyan-500/50 text-cyan-300 uppercase'
                                          }
                                        >
                                          {pc.packMode === 'curated'
                                            ? 'Curated'
                                            : pc.packMode === 'hybrid'
                                            ? 'Hybrid'
                                            : 'Random'}
                                        </Badge>
                                      </div>
                                      {pc.description && (
                                        <div className="text-xs text-slate-400 mt-0.5 leading-snug">
                                          {pc.description}
                                        </div>
                                      )}
                                    </div>
                                    <Badge
                                      variant="outline"
                                      className="font-mono text-xs border-emerald-500/45 text-emerald-200 shrink-0"
                                    >
                                      {pc.priceCents > 0
                                        ? formatPackCents(pc.priceCents)
                                        : 'Reward Only'}
                                    </Badge>
                                  </div>

                                  {guaranteedIds.length > 0 && (
                                    <div className="flex flex-wrap items-center gap-1">
                                      <span className="text-[10px] font-mono text-emerald-300 mr-0.5">
                                        Guaranteed Pilots:
                                      </span>
                                      {guaranteedIds.map((pid, idx) => {
                                        const gp = pilotsById.get(pid);
                                        const grk = gp ? ranksBySlug.get(gp.rankSlug) : undefined;
                                        return (
                                          <button
                                            key={`${pid}-${idx}`}
                                            type="button"
                                            onClick={() => {
                                              setInspectPilotId(pid);
                                              setInspectOpen(true);
                                            }}
                                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-emerald-500/35 bg-emerald-950/35 text-[10px] text-emerald-100 hover:border-emerald-300 cursor-pointer"
                                          >
                                            <RankSymbolIcon
                                              symbolKey={grk?.symbolKey}
                                              rankSlug={gp?.rankSlug ?? 'ensign'}
                                              primaryColor={grk?.accentColor || undefined}
                                              secondaryColor={grk?.accentColorSecondary || undefined}
                                              size={10}
                                            />
                                            <span>{gp ? gp.name : `#${pid}`}</span>
                                          </button>
                                        );
                                      })}
                                    </div>
                                  )}

                                  {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                                    <div className="inline-flex items-center gap-1.5 text-[10px] font-mono text-amber-200">
                                      <Sparkles className="size-3 text-amber-400 shrink-0" />
                                      <span>
                                        Guaranteed {pc.guaranteedRankCount}x{' '}
                                        {pc.guaranteedRankExact ? 'Exact ' : 'At Least '}
                                        {guaranteedRank?.displayName ?? pc.guaranteedRankSlug}
                                        {pc.guaranteedRankExact ? '' : '+'}
                                      </span>
                                    </div>
                                  )}

                                  {pc.packMode !== 'curated' && totalW > 0 && (
                                    <div className="flex flex-wrap gap-1.5 text-[10px] font-mono text-slate-400">
                                      {weightEntries.map(([rkSlug, w]) => {
                                        const rk = ranksBySlug.get(rkSlug);
                                        return (
                                          <span
                                            key={rkSlug}
                                            className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800"
                                          >
                                            {rk?.abbreviation ?? rkSlug}:{' '}
                                            <strong className="text-slate-200">
                                              {((w / totalW) * 100).toFixed(0)}%
                                            </strong>
                                          </span>
                                        );
                                      })}
                                    </div>
                                  )}

                                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-white/5">
                                    <span className="text-[11px] font-mono text-slate-400">
                                      {formatPackSummary(pc)} · +T1:{pc.tier1Grant} T2:
                                      {pc.tier2Grant} T3:{pc.tier3Grant}
                                    </span>
                                    {ownedQty > 0 ? (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => setSideCardTab('packs')}
                                        className="h-7 px-2.5 text-xs font-mono border-amber-500/50 text-amber-200 hover:bg-amber-950/40 cursor-pointer"
                                      >
                                        Open Owned (x{ownedQty})
                                      </Button>
                                    ) : (
                                      <Badge
                                        variant="outline"
                                        className="font-mono text-[10px] border-slate-700 text-slate-400"
                                      >
                                        Campaign / Grant
                                      </Badge>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </ScrollArea>
                      </div>
                    )}
                  </TacticalFrame>
                </div>
              </div>
            )}
          </main>
        </ScrollArea>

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

        {/* Pilot Inspection, Full Linear Evo Tree, Packs & Dismantle Modal */}
        {pilotCatalog && inventory && (
          <PilotInspectEvoModal
            open={inspectOpen}
            initialPilotId={inspectPilotId}
            catalog={pilotCatalog}
            inventory={inventory}
            onInventoryUpdated={setInventory}
            onClose={() => setInspectOpen(false)}
          />
        )}
      </div>
    </TooltipProvider>
  );
};
