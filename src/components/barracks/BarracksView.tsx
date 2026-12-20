// src/components/barracks/BarracksView.tsx
// Dedicated Account Barracks Hub:
//   Tab 1: Fleet Loadouts & Squad Builder (Slots 01..05, 2 Battalions × 4 Squads × 5 Ships + 40 Unique Pilots)
//   Tab 2: CCG Pilot Library, Requisition Packs, Dismantle & Linear Evolution
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  Check,
  Crown,
  GitBranch,
  Layers,
  Lock,
  PackageOpen,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { ChamferButton, TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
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
import { formatUnitClassName } from '../../utils/unitFormatting';
import {
  checkCandidatePilotForSlot,
  evaluateSquadSynergy,
  fleetSlotKey,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';
import { FleetDockCard, buildSquadsMap } from '../common/FleetDockCard';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { PilotCcgCard } from '../common/PilotCcgCard';
import { PilotInspectEvoModal } from '../spacePiratesArena/PilotInspectEvoModal';

export interface BarracksViewProps {
  player: PlayerSession;
  onExit: () => void;
  onLoadoutsChanged?: () => void;
  exitLabel?: string;
}

type BarracksTab = 'loadouts' | 'library';

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

interface SlotDraft {
  name: string;
  squadsById: Record<number, SPASquadComp>;
}

interface PickingTarget {
  squadId: number;
  battalionIndex: number;
  squadSlot: number;
  shipIndex: number;
  unitClass: string;
}

function buildDraft(
  slot: number,
  existing?: SPAPlayerLoadout,
  fallbackFleetSlots?: PlayerFleetPilotSlot[]
): SlotDraft {
  const squadsById = buildSquadsMap(existing?.squads);
  // Preserve embedded pilotIds if present; if slot 1 has none, seed from spa_player_fleet_pilots
  let hasEmbedded = false;
  for (const id of ALL_SQUAD_IDS) {
    const found = existing?.squads.find((s) => s.id === id);
    if (found?.pilotIds && found.pilotIds.some((pid) => pid > 0)) {
      squadsById[id] = { ...squadsById[id], pilotIds: [...found.pilotIds] };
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

  const [activeTab, setActiveTab] = useState<BarracksTab>('loadouts');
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

  // Pilot picker modal state (CCG card picker)
  const [pickingTarget, setPickingTarget] = useState<PickingTarget | null>(null);
  const [pickerSearch, setPickerSearch] = useState<string>('');
  const [pickerRank, setPickerRank] = useState<string>('all');
  const [pickerOwnedOnly, setPickerOwnedOnly] = useState<boolean>(false);

  // Library tab filters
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

  const handleAssignPilot = (target: PickingTarget, pilotId: number) => {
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

  const handleClearPilot = (sqId: number, shipIndex: number) => {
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
  };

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

  // Picker candidates (CCG Card Picker)
  const pickerCandidates = useMemo(() => {
    if (!pilotCatalog || !config || !pickingTarget) return [];
    const q = pickerSearch.trim().toLowerCase();
    return pilotCatalog.pilots
      .filter((p) => {
        if (pickerRank !== 'all' && p.rankSlug !== pickerRank) return false;
        const owned = getOwnedCount(p.pilotId);
        if (pickerOwnedOnly && owned !== undefined && owned < 1) return false;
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
      .map((p) => {
        const blockReason = checkCandidatePilotForSlot(
          p,
          {
            battalionIndex: pickingTarget.battalionIndex,
            squadSlot: pickingTarget.squadSlot,
            shipIndex: pickingTarget.shipIndex,
            unitClass: pickingTarget.unitClass,
          },
          activePilotSlots,
          pilotCatalog,
          config.units
        );
        const preferredMatch =
          Boolean(p.preferredUnitClass) && p.preferredUnitClass === pickingTarget.unitClass;
        return { pilot: p, blockReason, preferredMatch };
      })
      .sort((a, b) => {
        if (Boolean(a.blockReason) !== Boolean(b.blockReason)) return a.blockReason ? 1 : -1;
        if (a.preferredMatch !== b.preferredMatch) return a.preferredMatch ? -1 : 1;
        const ra = ranksBySlug.get(a.pilot.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.pilot.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.pilot.name.localeCompare(b.pilot.name);
      });
  }, [
    pilotCatalog,
    config,
    pickingTarget,
    pickerSearch,
    pickerRank,
    pickerOwnedOnly,
    activePilotSlots,
    ranksBySlug,
    getOwnedCount,
  ]);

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

  const renderSquadPilotFooter = useCallback(
    ({ squadId }: { squadId: number; isFirstVisible: boolean }) => {
      const sq = currentDraft.squadsById[squadId];
      if (!sq || sq.units.length === 0 || !pilotCatalog || !config) return null;

      const b = squadId <= 4 ? 1 : 2;
      const q = squadId <= 4 ? squadId : squadId - 4;
      const sqSlots = activePilotSlots.filter((s) => s.battalionIndex === b && s.squadSlot === q);
      const synergy = evaluateSquadSynergy(b, q, sqSlots, pilotCatalog);

      return (
        <div className="pt-2 mt-1 border-t border-white/[0.08] flex flex-col gap-2 font-mono">
          {/* Squad Synergy Summary Row */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
            <div className="flex items-center gap-1.5">
              <span className="text-cyan-300 uppercase font-bold flex items-center gap-1">
                <Users className="size-3" />
                Assigned Pilots ({sqSlots.length}/{sq.units.length})
              </span>
              {synergy.leaderName && (
                <Badge variant="outline" className="text-[9px] border-amber-500/50 text-amber-200">
                  <Crown className="size-2.5 mr-1" />
                  Lead: {synergy.leaderRankLabel} {synergy.leaderName} ({synergy.leaderPlacementPref})
                </Badge>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              <Badge
                variant="outline"
                className={
                  synergy.fullChainOfCommand
                    ? 'text-[9px] border-emerald-400 bg-emerald-500/20 text-emerald-200'
                    : 'text-[9px] border-slate-700 text-slate-400'
                }
              >
                <Sparkles className="size-2.5 mr-1" />
                {synergy.fullChainOfCommand
                  ? 'FULL CHAIN 5/5'
                  : `Chain ${synergy.presentChainTiers.size}/5`}
              </Badge>
              <Badge variant="outline" className="text-[9px] border-cyan-500/40 text-cyan-200">
                <Award className="size-2.5 mr-1" />
                Affinity {synergy.preferredMatches}/{synergy.slottedCount}
              </Badge>
            </div>
          </div>

          {/* 5-Bay Pilot Cards Row */}
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-1.5">
            {sq.units.map((cls, shipIdx) => {
              const pid = sq.pilotIds?.[shipIdx] ?? 0;
              const pilot = pid > 0 ? pilotsById.get(pid) : undefined;
              const rank = pilot ? ranksBySlug.get(pilot.rankSlug) : undefined;
              const unitCfg = config.units[cls];
              const isCmdShip = Boolean(unitCfg?.isCommandShip);
              const prefMatch = Boolean(pilot && pilot.preferredUnitClass === cls);
              const sErr = validation.slotErrors.get(fleetSlotKey(b, q, shipIdx));

              return (
                <div
                  key={`${squadId}-${shipIdx}`}
                  className={`rounded border p-1.5 flex flex-col justify-between gap-1 text-[10px] ${
                    sErr
                      ? 'border-red-500 bg-red-950/40'
                      : pilot
                      ? prefMatch
                        ? 'border-emerald-500/60 bg-emerald-950/20'
                        : 'border-cyan-500/40 bg-slate-950/75'
                      : 'border-slate-800 bg-slate-950/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[9px] text-slate-400 truncate">
                      #{shipIdx + 1} {unitCfg?.displayName || formatUnitClassName(cls)}
                    </span>
                    {isCmdShip && (
                      <span className="text-[8px] text-amber-300 inline-flex items-center shrink-0">
                        <Lock className="size-2.5 mr-0.5" />
                        ADM
                      </span>
                    )}
                  </div>

                  {pilot ? (
                    <div className="min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-slate-100 truncate">{pilot.name}</span>
                        <span className="text-[8px] px-1 rounded border border-amber-500/50 text-amber-300 shrink-0">
                          {rank?.abbreviation ?? pilot.rankSlug}
                        </span>
                      </div>
                      <div className="text-[8px] mt-0.5 truncate">
                        {prefMatch ? (
                          <span className="text-emerald-300 font-semibold">★ Preferred Hull</span>
                        ) : (
                          <span className="text-slate-400">
                            Pref:{' '}
                            {pilot.preferredUnitClass
                              ? formatUnitClassName(pilot.preferredUnitClass)
                              : 'Any'}
                          </span>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="text-[9px] text-slate-500 italic">Ensign Default AI</div>
                  )}

                  {sErr && <div className="text-[8px] text-red-300 leading-tight">{sErr}</div>}

                  <div className="flex items-center gap-1 pt-0.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setPickerSearch('');
                        setPickerRank(isCmdShip ? 'admiral' : 'all');
                        setPickingTarget({
                          squadId,
                          battalionIndex: b,
                          squadSlot: q,
                          shipIndex: shipIdx,
                          unitClass: cls,
                        });
                      }}
                      className="h-5 px-1.5 text-[9px] font-mono border-slate-700 flex-1"
                    >
                      <UserPlus className="size-2.5 mr-1" />
                      {pilot ? 'Swap' : 'Pilot'}
                    </Button>
                    {pilot && inventory && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setInspectPilotId(pilot.pilotId);
                          setInspectOpen(true);
                        }}
                        className="h-5 w-5 p-0 text-amber-300 hover:text-amber-200"
                        title="Inspect & Evolve"
                      >
                        <GitBranch className="size-2.5" />
                      </Button>
                    )}
                    {pilot && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => handleClearPilot(squadId, shipIdx)}
                        className="h-5 w-5 p-0 text-slate-400 hover:text-red-300"
                        title="Clear pilot"
                      >
                        <X className="size-2.5" />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Compact 5-Layer Brain Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1">
            {synergy.layers.map((l) => (
              <div
                key={l.layer}
                className={`px-1.5 py-0.5 rounded border text-[9px] ${
                  l.active
                    ? 'border-cyan-500/40 bg-cyan-950/25 text-cyan-100'
                    : 'border-slate-800/80 bg-slate-950/40 text-slate-500'
                }`}
              >
                <div className="flex justify-between">
                  <span className="font-semibold truncate">{l.label}</span>
                  <span>{l.active ? 'ON' : 'ENS'}</span>
                </div>
                <div className="text-[8px] truncate opacity-80">{l.summary}</div>
              </div>
            ))}
          </div>
        </div>
      );
    },
    [currentDraft, pilotCatalog, config, activePilotSlots, pilotsById, ranksBySlug, validation, inventory]
  );

  const tabs: readonly TacticalTabItem<BarracksTab>[] = [
    {
      id: 'loadouts',
      label: 'Fleet Loadouts & Squads',
      badge: `${activePilotSlots.length}/40`,
      icon: <Layers className="size-3.5" />,
      accent: 'cyan',
    },
    {
      id: 'library',
      label: 'CCG Pilot Library & Packs',
      badge: pilotCatalog?.pilots.length,
      icon: <Shield className="size-3.5" />,
      accent: 'amber',
    },
  ];

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full flex flex-col overflow-hidden text-[var(--spa-text-primary)] select-none">
        <MenuSpaceBackdrop accentTint="cyan" />

        {/* Top Barracks Bulkhead Header */}
        <div className="relative z-10 shrink-0 px-4 sm:px-6 pt-2 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[rgba(0,229,255,0.28)]">
          <div className="max-w-7xl mx-auto flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-end gap-3">
              <div className="pb-1.5">
                <ChamferButton type="button" variant="telemetry" size="xs" onClick={onExit} className="h-7">
                  <ArrowLeft className="size-3.5" />
                  <span>{exitLabel}</span>
                </ChamferButton>
              </div>
              <TacticalTabBar
                items={tabs}
                value={activeTab}
                onChange={setActiveTab}
                size="sm"
                className="border-b-0"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pb-1.5 font-mono text-[10px]">
              {inventory && (
                <div className="hidden md:flex items-center gap-2 px-2.5 h-7 rounded border border-slate-700/80 bg-slate-950/75">
                  <span className="text-slate-300">T1:{inventory.resources.tier1}</span>
                  <span className="text-cyan-300">T2:{inventory.resources.tier2}</span>
                  <span className="text-purple-300">T3:{inventory.resources.tier3}</span>
                </div>
              )}
              {pilotCatalog && inventory && (
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={() => {
                    setInspectPilotId(pilotCatalog.pilots[0]?.pilotId ?? null);
                    setInspectOpen(true);
                  }}
                  className="h-7"
                >
                  <PackageOpen className="size-3.5 text-amber-300" />
                  <span>Packs ({totalPacksOwned})</span>
                </ChamferButton>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loading || saving}
                onClick={() => void loadAll()}
                className="h-7 px-2 border-slate-700"
              >
                <RefreshCw className="size-3.5" />
              </Button>
            </div>
          </div>
        </div>

        {/* Main Content */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="max-w-7xl mx-auto p-4 sm:p-5 flex flex-col gap-4">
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
            ) : activeTab === 'loadouts' ? (
              <div className="flex flex-col gap-3">
                {/* Loadout Slot Selector & Save Strip */}
                <div className="rounded border border-cyan-500/30 bg-slate-950/80 p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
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
                            className={`h-8 px-2.5 rounded border font-mono text-xs font-bold transition ${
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
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="xs"
                      disabled={saving || !validation.valid}
                      onClick={() => void handleSaveActiveLoadout()}
                      className="h-8 px-3"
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

                <FleetDockCard
                  units={config.units}
                  resources={config.resources}
                  squadCostMultiplier={config.ruleset.squadCostMultiplier}
                  squadsById={currentDraft.squadsById}
                  onUpdateSquad={handleUpdateSquad}
                  renderSquadFooter={renderSquadPilotFooter}
                  resetKey={editSlot}
                />
              </div>
            ) : (
              /* TAB 2: CCG PILOT LIBRARY, PACKS & EVOLUTION */
              <div className="flex flex-col gap-3">
                <div className="rounded border border-amber-500/30 bg-slate-950/80 p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2 flex-1">
                    <Input
                      value={libSearch}
                      onChange={(e) => setLibSearch(e.target.value)}
                      placeholder="Search pilots by name, hull, or faction..."
                      className="h-8 w-56 text-xs font-mono bg-slate-900 border-slate-700"
                    />
                    <select
                      value={libFaction}
                      onChange={(e) => setLibFaction(e.target.value)}
                      className="h-8 rounded bg-slate-900 border border-slate-700 px-2 text-xs font-mono text-slate-200"
                    >
                      <option value="all">All Factions</option>
                      {libraryFactions.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                    <label className="flex items-center gap-1.5 text-xs font-mono text-slate-300">
                      <Switch checked={libOwnedOnly} onCheckedChange={setLibOwnedOnly} />
                      Owned Only
                    </label>
                  </div>

                  {/* CCG Rank Filter Chips */}
                  <div className="flex flex-wrap items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setLibRank('all')}
                      className={`px-2 py-1 rounded border text-[10px] font-mono uppercase ${
                        libRank === 'all'
                          ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400'
                      }`}
                    >
                      All ({pilotCatalog?.pilots.length ?? 0})
                    </button>
                    {(pilotCatalog?.ranks ?? []).map((r) => (
                      <button
                        key={r.rankSlug}
                        type="button"
                        onClick={() => setLibRank(r.rankSlug)}
                        className={`px-2 py-1 rounded border text-[10px] font-mono uppercase ${
                          libRank === r.rankSlug
                            ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                            : 'border-slate-800 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {r.abbreviation}
                      </button>
                    ))}
                  </div>
                </div>

                {/* CCG Card Binder Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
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
                      onClick={() => {
                        setInspectPilotId(pilot.pilotId);
                        setInspectOpen(true);
                      }}
                    />
                  ))}
                  {libraryPilots.length === 0 && (
                    <div className="col-span-full py-12 text-center font-mono text-xs text-slate-500">
                      No pilots match your current filter.
                    </div>
                  )}
                </div>
              </div>
            )}
          </main>
        </ScrollArea>

        {/* CCG Card Picker Modal for Slotting a Ship Bay */}
        {pickingTarget && pilotCatalog && config && (
          <div className="fixed inset-0 z-[80] bg-black/80 flex items-center justify-center p-4">
            <div className="w-full max-w-4xl max-h-[85vh] flex flex-col rounded border border-cyan-500/50 bg-slate-950 p-4 gap-3 shadow-2xl">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                <div className="font-mono">
                  <div className="text-xs font-bold uppercase text-cyan-300 flex items-center gap-1.5">
                    <Shield className="size-4" />
                    Select Pilot Card → B{pickingTarget.battalionIndex}·S{pickingTarget.squadSlot}·Ship #
                    {pickingTarget.shipIndex + 1} ({formatUnitClassName(pickingTarget.unitClass)})
                  </div>
                  {config.units[pickingTarget.unitClass]?.isCommandShip && (
                    <div className="text-[10px] text-amber-300 mt-0.5">
                      Command Ship Bay: Exclusively accepts Admiral / Grand Admiral pilots.
                    </div>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setPickingTarget(null)}
                  className="h-7 w-7 p-0 text-slate-400"
                >
                  <X className="size-4" />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search pilot name, faction, or preferred hull..."
                  className="h-8 text-xs font-mono bg-slate-900 border-slate-700 flex-1 min-w-[200px]"
                />
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setPickerRank('all')}
                    className={`px-2 py-1 rounded border text-[10px] font-mono uppercase ${
                      pickerRank === 'all'
                        ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                        : 'border-slate-800 bg-slate-900 text-slate-400'
                    }`}
                  >
                    All
                  </button>
                  {pilotCatalog.ranks.map((r) => (
                    <button
                      key={r.rankSlug}
                      type="button"
                      onClick={() => setPickerRank(r.rankSlug)}
                      className={`px-2 py-1 rounded border text-[10px] font-mono uppercase ${
                        pickerRank === r.rankSlug
                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-800 bg-slate-900 text-slate-400'
                      }`}
                    >
                      {r.abbreviation}
                    </button>
                  ))}
                </div>
                {inventory && (
                  <label className="flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
                    <Switch checked={pickerOwnedOnly} onCheckedChange={setPickerOwnedOnly} />
                    Owned
                  </label>
                )}
              </div>

              <ScrollArea className="flex-1 min-h-0 pr-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pb-1">
                  {pickerCandidates.map(({ pilot, blockReason, preferredMatch }) => (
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
                      preferredMatch={preferredMatch}
                      disabled={Boolean(blockReason)}
                      disabledReason={blockReason}
                      onClick={() => handleAssignPilot(pickingTarget, pilot.pilotId)}
                    />
                  ))}
                  {pickerCandidates.length === 0 && (
                    <div className="col-span-full py-10 text-center font-mono text-xs text-slate-500">
                      No matching pilots found.
                    </div>
                  )}
                </div>
              </ScrollArea>
            </div>
          </div>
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
