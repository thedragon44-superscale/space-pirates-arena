// src/components/barracks/BarracksView.tsx
// FLEET Command Hub:
//   Backdrop: /assets/ui/hangar_bay_backdrop.webp + dark legibility scrim (zero backdrop-filter)
//   Sub-Tab 1: Loadouts & Docking (FleetDockCard + PilotEnlistmentModal)
//   Sub-Tab 2: Pilots & Kits (Unified PilotKitLibraryWorkspace: 3-col roster, 3D WebGL2 viewer, 2:3 card, inline kit/cosmetic/evo deck)
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  GitBranch,
  Layers,
  RefreshCw,
  Save,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  ChamferButton,
  SecondaryWorkbenchBar,
  TacticalFrame,
} from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { useNavigationGuard, useSubmodeTag } from '../../config/shellStore';
import { countEnabledUnopenedPacks, useStoreCartStore } from '../../config/storeCartStore';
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
import {
  checkCandidatePilotForSlot,
  isFlagshipPilotSlot,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  buildSquadsMap,
} from '../common/FleetDockCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../common/PilotEnlistmentModal';
import { PilotKitLibraryWorkspace } from './PilotKitLibraryWorkspace';

export interface BarracksViewProps {
  player: PlayerSession;
  onExit: () => void;
  onLoadoutsChanged?: () => void;
  exitLabel?: string;
}

type FleetSubTab = 'loadouts' | 'pilots';

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

interface SlotDraft {
  name: string;
  flagshipPilotId: number;
  squadsById: Record<number, SPASquadComp>;
}

function buildDraft(
  slot: number,
  existing?: SPAPlayerLoadout,
  fallbackFleetSlots?: PlayerFleetPilotSlot[]
): SlotDraft {
  const squadsById = buildSquadsMap(existing?.squads);
  let hasEmbedded = Boolean(existing?.flagshipPilotId && existing.flagshipPilotId > 0);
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
  let flagshipPilotId = existing?.flagshipPilotId ?? 0;
  if (!hasEmbedded && fallbackFleetSlots && fallbackFleetSlots.length > 0 && slot === 1) {
    for (const fs of fallbackFleetSlots) {
      if (isFlagshipPilotSlot(fs)) {
        if (fs.pilotId > 0) flagshipPilotId = fs.pilotId;
        continue;
      }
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
    flagshipPilotId,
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
      : 'Fleet · Pilots & Kits'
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

  // Unsaved-edits guard modal & Copy Slot modal
  const [confirmDiscardAction, setConfirmDiscardAction] = useState<'exit' | 'refresh' | null>(null);
  const [copySlotModalOpen, setCopySlotModalOpen] = useState<boolean>(false);

  // Jump-to-pilot target when inspecting a slotted bay from Loadouts & Docking
  const [initialInspectPilotId, setInitialInspectPilotId] = useState<number | null>(null);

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
        useStoreCartStore.getState().setUnopenedPacksCount(countEnabledUnopenedPacks(inv));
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

  const totalPacksOwned = useMemo(
    () => countEnabledUnopenedPacks(inventory),
    [inventory]
  );

  const activePilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
    const out: PlayerFleetPilotSlot[] = [];
    if (currentDraft.flagshipPilotId > 0) {
      out.push({
        battalionIndex: 0,
        squadSlot: 0,
        shipIndex: 0,
        unitClass: 'flagship',
        pilotId: currentDraft.flagshipPilotId,
      });
    }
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

  const fleetPilotCount = useMemo(
    () => activePilotSlots.filter((s) => !isFlagshipPilotSlot(s)).length,
    [activePilotSlots]
  );

  const slotLabelByPilotId = useMemo(() => {
    const m = new Map<number, string>();
    for (const s of activePilotSlots) {
      m.set(s.pilotId, isFlagshipPilotSlot(s) ? 'FLAGSHIP' : `B${s.battalionIndex}·S${s.squadSlot}`);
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

  const handleSetFlagshipPilot = useCallback(
    (pilotId: number) => {
      setDraftsBySlot((prev) => {
        const draft = prev[editSlot] ?? buildDraft(editSlot);
        return {
          ...prev,
          [editSlot]: {
            ...draft,
            flagshipPilotId: pilotId,
          },
        };
      });
      markDirty(editSlot);
      setBanner(null);
    },
    [editSlot, markDirty]
  );

  const handleAssignPilot = (target: PilotEnlistmentTarget, pilotId: number) => {
    if (isFlagshipPilotSlot(target)) {
      handleSetFlagshipPilot(pilotId);
      setPickingTarget(null);
      return;
    }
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

  const handleRequestExit = useCallback(() => {
    if (dirtySlots.size > 0) {
      setConfirmDiscardAction('exit');
      return;
    }
    onExit();
  }, [dirtySlots.size, onExit]);

  const handleRequestRefresh = useCallback(() => {
    if (dirtySlots.size > 0) {
      setConfirmDiscardAction('refresh');
      return;
    }
    void loadAll();
  }, [dirtySlots.size, loadAll]);

  const handleCopyFromSlot = useCallback(
    (sourceSlot: number) => {
      if (sourceSlot === editSlot) return;
      const srcDraft = draftsBySlot[sourceSlot] ?? buildDraft(sourceSlot);
      const clonedSquads: Record<number, SPASquadComp> = {};
      for (const id of ALL_SQUAD_IDS) {
        const sq = srcDraft.squadsById[id];
        clonedSquads[id] = sq
          ? {
              ...sq,
              units: [...sq.units],
              pilotIds: Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0),
            }
          : {
              id,
              name: `Squad ${id}`,
              formation: 'wedge',
              doctrine: 'nearest_threat',
              units: [],
              pilotIds: [],
              leaderSlot: 0,
            };
      }
      setDraftsBySlot((prev) => ({
        ...prev,
        [editSlot]: {
          ...(prev[editSlot] ?? buildDraft(editSlot)),
          flagshipPilotId: srcDraft.flagshipPilotId,
          squadsById: clonedSquads,
        },
      }));
      markDirty(editSlot);
      setCopySlotModalOpen(false);
      setBanner({
        kind: 'ok',
        text: `Copied fleet composition & pilot assignments from Slot 0${sourceSlot} into Slot 0${editSlot} (unsaved).`,
      });
    },
    [draftsBySlot, editSlot, markDirty]
  );

  const handleAutoEnlistPreferred = useCallback(() => {
    if (!pilotCatalog || !config) return;
    const trialSlots: PlayerFleetPilotSlot[] = [...activePilotSlots];
    const nextSquadsById: Record<number, SPASquadComp> = {};
    for (const id of ALL_SQUAD_IDS) {
      const sq = currentDraft.squadsById[id];
      if (sq) {
        nextSquadsById[id] = {
          ...sq,
          units: [...sq.units],
          pilotIds: Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0),
        };
      }
    }

    const sortedCandidates = [...pilotCatalog.pilots]
      .filter((p) => {
        if (!p.isEnabled || !p.preferredUnitClass) return false;
        if (inventory && (inventory.ownedCounts?.[String(p.pilotId)] ?? 0) < 1) return false;
        return true;
      })
      .sort((a, b) => {
        const ra = ranksBySlug.get(a.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.name.localeCompare(b.name);
      });

    let enlisted = 0;
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = nextSquadsById[sqId];
      if (!sq || sq.units.length === 0) continue;
      const bIdx = sqId <= 4 ? 1 : 2;
      const qSlot = sqId <= 4 ? sqId : sqId - 4;
      for (let sIdx = 0; sIdx < sq.units.length; sIdx++) {
        if ((sq.pilotIds?.[sIdx] ?? 0) > 0) continue;
        const unitClass = sq.units[sIdx];
        const target = {
          battalionIndex: bIdx,
          squadSlot: qSlot,
          shipIndex: sIdx,
          unitClass,
        };
        const match = sortedCandidates.find(
          (p) =>
            p.preferredUnitClass === unitClass &&
            checkCandidatePilotForSlot(p, target, trialSlots, pilotCatalog, config.units) === null
        );
        if (match) {
          sq.pilotIds![sIdx] = match.pilotId;
          trialSlots.push({ ...target, pilotId: match.pilotId });
          enlisted++;
        }
      }
    }

    if (enlisted === 0) {
      setBanner({
        kind: 'ok',
        text: 'No empty bays had an eligible unslotted preferred-hull pilot available.',
      });
      return;
    }

    setDraftsBySlot((prev) => ({
      ...prev,
      [editSlot]: {
        ...(prev[editSlot] ?? buildDraft(editSlot)),
        squadsById: nextSquadsById,
      },
    }));
    markDirty(editSlot);
    setBanner({
      kind: 'ok',
      text: `Auto-enlisted ${enlisted} preferred-hull pilot${enlisted === 1 ? '' : 's'} into open bays (unsaved).`,
    });
  }, [pilotCatalog, config, activePilotSlots, currentDraft, inventory, ranksBySlug, editSlot, markDirty]);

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
    let savedLoadoutRecord: SPAPlayerLoadout | null = null;
    try {
      const savedRes = await saveSPALoadout({
        slotIndex: editSlot,
        name: currentDraft.name.trim() || `Fleet Loadout 0${editSlot}`,
        flagshipPilotId: currentDraft.flagshipPilotId,
        individualUnits: Array.from(indivSet),
        squads: validSquads,
        battalions: [],
      });
      savedLoadoutRecord = savedRes.loadout;
      setSavedLoadouts((prev) => {
        const next = prev.filter((l) => l.slotIndex !== editSlot);
        next.push(savedRes.loadout);
        next.sort((a, b) => a.slotIndex - b.slotIndex);
        return next;
      });
      onLoadoutsChanged?.();
    } catch (err) {
      setBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save Barracks loadout',
      });
      setSaving(false);
      return;
    }

    try {
      await saveMyFleetPilots(activePilotSlots);
      setInventory((prev) =>
        prev ? { ...prev, slottedPilotIds: activePilotSlots.map((s) => s.pilotId) } : prev
      );
      setDirtySlots((prev) => {
        const next = new Set(prev);
        next.delete(editSlot);
        return next;
      });
      setBanner({
        kind: 'ok',
        text: `Saved "${savedLoadoutRecord.name}" (Slot 0${editSlot}) with ${fleetPilotCount}/40 pilots${
          currentDraft.flagshipPilotId > 0 ? ' + Grand Admiral Flagship' : ''
        }.`,
      });
    } catch (pilotErr) {
      const detail = pilotErr instanceof Error ? pilotErr.message : 'Unknown error';
      void fetchSPALoadouts()
        .then((res) => {
          if (res.loadouts) setSavedLoadouts(res.loadouts);
        })
        .catch(() => {
          // Non-fatal: savedLoadoutRecord already merged into state
        });
      setBanner({
        kind: 'err',
        text: `Loadout "${savedLoadoutRecord.name}" (Slot 0${editSlot}) saved, but active fleet pilot sync failed: ${detail}. Click Save Loadout to retry syncing pilots.`,
      });
    } finally {
      setSaving(false);
    }
  };

  const pilotDockContext = useMemo<FleetDockPilotContext | undefined>(() => {
    if (!pilotCatalog || !config) return undefined;
    return {
      catalog: pilotCatalog,
      slotErrors: validation.slotErrors,
      dronePilotSlug: config.ruleset.tuning?.dronePilotSlug,
      flagshipPilotId: currentDraft.flagshipPilotId,
      showFlagshipBay: true,
      onOpenFlagshipEnlistment: () => {
        setPickingTarget({
          squadId: 0,
          battalionIndex: 0,
          squadSlot: 0,
          shipIndex: 0,
          unitClass: 'flagship',
        });
      },
      onClearFlagshipPilot: () => handleSetFlagshipPilot(0),
      onOpenPilotEnlistment: (target) => {
        setPickingTarget(target);
      },
      onClearPilot: handleClearPilot,
      onInspectPilot: (pilotId) => {
        setInitialInspectPilotId(pilotId);
        setFleetTab('pilots');
      },
    };
  }, [
    pilotCatalog,
    config,
    validation.slotErrors,
    currentDraft.flagshipPilotId,
    handleSetFlagshipPilot,
    handleClearPilot,
  ]);

  const showOverlayBackButton = Boolean(exitLabel && exitLabel !== 'Main Menu');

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
                  onClick={handleRequestExit}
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
                      label: 'Pilots & Kits',
                      icon: <GitBranch className="size-3.5" />,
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
                    Pilots {fleetPilotCount}/40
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
                  title="Copy fleet & pilots from another loadout slot"
                  onClick={() => setCopySlotModalOpen(true)}
                >
                  <Copy className="size-3.5" />
                  <span className="hidden md:inline">Copy Slot</span>
                </ChamferButton>

                <ChamferButton
                  type="button"
                  size="xs"
                  variant="telemetry"
                  disabled={loading || saving || !pilotCatalog}
                  title="Auto-enlist owned preferred-hull pilots into empty bays"
                  onClick={handleAutoEnlistPreferred}
                >
                  <Sparkles className="size-3.5" />
                  <span className="hidden sm:inline">Auto-Enlist</span>
                </ChamferButton>

                <ChamferButton
                  type="button"
                  size="xs"
                  variant="ghost"
                  disabled={loading || saving}
                  title="Reload loadouts & pilot library"
                  onClick={handleRequestRefresh}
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
              <div className="flex items-center gap-1.5 font-mono text-[10px] spa-tabular">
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
                <Badge variant="outline" className="h-6 rounded-none border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                  Packs: {totalPacksOwned}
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
                    Pilots {fleetPilotCount}/40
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

              {/* Centered Canonical Fleet Docking Workspace (Dedicated Pilot Library lives in Pilots Sub-Tab) */}
              <div className="flex-1 min-h-0 overflow-y-auto flex items-start justify-center py-1 sm:py-2">
                <FleetDockCard
                  units={config.units}
                  resources={config.resources}
                  squadCostMultiplier={config.ruleset.squadCostMultiplier}
                  squadsById={currentDraft.squadsById}
                  onUpdateSquad={handleUpdateSquad}
                  pilotDock={pilotDockContext}
                  resetKey={editSlot}
                />
              </div>
            </div>
          ) : pilotCatalog ? (
            /* Sub-Tab 2: Unified Pilots & Kits Library Workspace */
            <PilotKitLibraryWorkspace
              catalog={pilotCatalog}
              inventory={inventory}
              units={config.units}
              slotLabelByPilotId={slotLabelByPilotId}
              initialPilotId={initialInspectPilotId}
              onInventoryUpdated={(nextInv) => {
                setInventory(nextInv);
                useStoreCartStore
                  .getState()
                  .setUnopenedPacksCount(countEnabledUnopenedPacks(nextInv));
              }}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center font-mono text-xs uppercase tracking-[0.16em] text-[var(--spa-text-muted)]">
              Pilot catalog unavailable.
            </div>
          )}
        </div>

        {/* Shared Pilot Enlistment Modal for Clicked Pilot Bay */}
        {config && (
          <PilotEnlistmentModal
            target={pickingTarget}
            currentAssignedPilotId={
              pickingTarget
                ? isFlagshipPilotSlot(pickingTarget)
                  ? currentDraft.flagshipPilotId
                  : currentDraft.squadsById[pickingTarget.squadId]?.pilotIds?.[
                      pickingTarget.shipIndex
                    ] ?? 0
                : 0
            }
            catalog={pilotCatalog}
            units={config.units}
            activePilotSlots={activePilotSlots}
            inventory={inventory}
            dronePilotSlug={config.ruleset.tuning?.dronePilotSlug}
            onAssign={handleAssignPilot}
            onRevertToDrone={(t) => {
              if (isFlagshipPilotSlot(t)) {
                handleSetFlagshipPilot(0);
              } else {
                handleClearPilot(t.squadId, t.shipIndex);
              }
            }}
            onClose={() => setPickingTarget(null)}
          />
        )}

        {/* Unsaved Edits Confirmation Dialog (Exit / Refresh Guard) */}
        <Dialog
          open={confirmDiscardAction !== null}
          onOpenChange={(open) => {
            if (!open) setConfirmDiscardAction(null);
          }}
        >
          <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
            <TacticalFrame variant="bulkhead" chamfer="md" accent="amber" contentClassName="p-5 gap-4">
              <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-2.5 pr-6">
                <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                  <AlertTriangle className="size-3.5" />
                  <span>Unsaved Barracks Changes</span>
                </DialogDescription>
                <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                  {confirmDiscardAction === 'exit'
                    ? 'Discard Unsaved Edits & Leave?'
                    : 'Discard Unsaved Edits & Reload?'}
                </DialogTitle>
              </DialogHeader>
              <p className="text-xs font-mono text-[var(--spa-text-secondary)] leading-relaxed">
                You have unsaved fleet or pilot changes in {dirtySlots.size} loadout slot
                {dirtySlots.size === 1 ? '' : 's'}. Continuing will discard those edits.
              </p>
              <div className="flex items-center justify-end gap-2">
                <ChamferButton
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmDiscardAction(null)}
                >
                  Cancel
                </ChamferButton>
                <ChamferButton
                  type="button"
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    const action = confirmDiscardAction;
                    setConfirmDiscardAction(null);
                    if (action === 'exit') {
                      onExit();
                    } else if (action === 'refresh') {
                      void loadAll();
                    }
                  }}
                >
                  {confirmDiscardAction === 'exit' ? 'Discard & Leave' : 'Discard & Reload'}
                </ChamferButton>
              </div>
            </TacticalFrame>
          </DialogContent>
        </Dialog>

        {/* Copy Loadout Slot Dialog */}
        <Dialog open={copySlotModalOpen} onOpenChange={setCopySlotModalOpen}>
          <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
            <TacticalFrame variant="bulkhead" chamfer="md" accent="cyan" contentClassName="p-5 gap-4">
              <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-2.5 pr-6">
                <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                  <Copy className="size-3.5" />
                  <span>Copy Into Slot 0{editSlot}</span>
                </DialogDescription>
                <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                  Select Source Loadout Slot
                </DialogTitle>
              </DialogHeader>
              <div className="flex flex-col gap-1.5">
                {LOADOUT_SLOTS.filter((s) => s !== editSlot).map((slot) => {
                  const src = draftsBySlot[slot] ?? buildDraft(slot);
                  const squadCount = ALL_SQUAD_IDS.filter(
                    (id) => (src.squadsById[id]?.units.length ?? 0) > 0
                  ).length;
                  const shipCount = ALL_SQUAD_IDS.reduce(
                    (sum, id) => sum + (src.squadsById[id]?.units.length ?? 0),
                    0
                  );
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => handleCopyFromSlot(slot)}
                      className="px-3 py-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-cyan)] text-left flex items-center justify-between gap-2 cursor-pointer spa-snap"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-[var(--spa-text-primary)] truncate">
                          0{slot} · {src.name}
                        </div>
                        <div className="font-mono text-[10px] text-[var(--spa-text-muted)] spa-tabular">
                          {squadCount} squad{squadCount === 1 ? '' : 's'} · {shipCount} hull
                          {shipCount === 1 ? '' : 's'}
                          {src.flagshipPilotId > 0 ? ' · Grand Admiral' : ''}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] uppercase text-[var(--spa-cyan)] shrink-0">
                        Copy →
                      </span>
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <ChamferButton
                  type="button"
                  size="xs"
                  variant="ghost"
                  onClick={() => setCopySlotModalOpen(false)}
                >
                  Cancel
                </ChamferButton>
              </div>
            </TacticalFrame>
          </DialogContent>
        </Dialog>
      </div>
    </TooltipProvider>
  );
};
