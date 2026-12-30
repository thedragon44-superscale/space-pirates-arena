// src/components/spacePiratesArena/practice/PracticeFleetDockerPanel.tsx
// Live editable Fleet Docker embedded inside the Universal Practice / Admin Lab Pause Menu.
// Reuses canonical FleetDockCard + PilotEnlistmentModal and adds 1-click Save + Live Practice Deploy.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Anchor,
  Play,
  RefreshCw,
  Save,
  Users,
} from 'lucide-react';
import {
  type SPAConfigSnapshot,
  type SPAPlayerLoadout,
  type SPASquadComp,
  saveSPALoadout,
} from '../../../services/spaService';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchMyFleetPilots,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
  saveMyFleetPilots,
} from '../../../services/pilotFleetService';
import type { PilotProfile } from '../../../services/pilotAdminService';
import { ALL_SQUAD_IDS } from '../../../utils/groupingColors';
import {
  isFlagshipPilotSlot,
  validateFleetPilots,
} from '../../../utils/pilotFleetValidation';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  type FleetDockStatusToast,
  buildSquadsMap,
} from '../../common/FleetDockCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../../common/PilotEnlistmentModal';
import { cn } from '@/lib/utils';
import {
  ChamferButton,
  TelemetryWell,
} from '@/components/ui/tactical';

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

interface SlotDraft {
  name: string;
  flagshipPilotId: number;
  squadsById: Record<number, SPASquadComp>;
}

function buildSlotDraft(
  slot: number,
  existing?: SPAPlayerLoadout,
  fallbackFleetSlots?: PlayerFleetPilotSlot[]
): SlotDraft {
  const squadsById = buildSquadsMap(existing?.squads);
  let hasEmbedded = Boolean(existing?.flagshipPilotId && existing.flagshipPilotId > 0);
  for (const id of ALL_SQUAD_IDS) {
    const found = existing?.squads.find((s) => s.id === id);
    if (Array.isArray(found?.pilotIds)) {
      squadsById[id] = {
        ...squadsById[id],
        pilotIds: Array.from(
          { length: squadsById[id].units.length },
          (_, idx) => found.pilotIds?.[idx] ?? 0
        ),
      };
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

export interface PracticeFleetDockerPanelProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  initialSlot?: number;
  pilotCatalog?: PlayerPilotCatalogResponse | null;
  pilotInventory?: PlayerPilotInventory | null;
  onLoadoutSaved?: (saved: SPAPlayerLoadout) => void;
  onDeployFullFleet: (slotIndex: number, resumeAfter?: boolean) => void;
  onDeploySquad: (units: string[], pilotIds: number[], resumeAfter?: boolean) => void;
  onInspectPilot?: (pilotId: number) => void;
}

export const PracticeFleetDockerPanel: React.FC<PracticeFleetDockerPanelProps> = ({
  config,
  loadouts,
  initialSlot = 1,
  pilotCatalog: externalCatalog = null,
  pilotInventory: externalInventory = null,
  onLoadoutSaved,
  onDeployFullFleet,
  onDeploySquad,
  onInspectPilot,
}) => {
  const [editSlot, setEditSlot] = useState<number>(
    initialSlot >= 1 && initialSlot <= 5 ? initialSlot : 1
  );
  const [fetchedCatalog, setFetchedCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [fetchedInventory, setFetchedInventory] = useState<PlayerPilotInventory | null>(null);
  const [fallbackFleetSlots, setFallbackFleetSlots] = useState<PlayerFleetPilotSlot[]>([]);
  const pilotCatalog = externalCatalog ?? fetchedCatalog;
  const pilotInventory = externalInventory ?? fetchedInventory;

  const [draftsBySlot, setDraftsBySlot] = useState<Record<number, SlotDraft>>(() => {
    const init: Record<number, SlotDraft> = {};
    for (const s of LOADOUT_SLOTS) {
      init[s] = buildSlotDraft(s, loadouts.find((l) => l.slotIndex === s));
    }
    return init;
  });
  const [dirtySlots, setDirtySlots] = useState<Set<number>>(() => new Set());
  const dirtySlotsRef = useRef(dirtySlots);
  dirtySlotsRef.current = dirtySlots;
  const [saving, setSaving] = useState(false);
  const [statusToast, setStatusToast] = useState<FleetDockStatusToast | null>(null);
  const [pickingTarget, setPickingTarget] = useState<PilotEnlistmentTarget | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      externalCatalog ? Promise.resolve(externalCatalog) : fetchPlayerPilotCatalog(true).catch(() => null),
      externalInventory ? Promise.resolve(externalInventory) : fetchPlayerPilotInventory().catch(() => null),
      fetchMyFleetPilots().catch(() => ({ playerId: 0, slots: [] as PlayerFleetPilotSlot[] })),
    ]).then(([cat, inv, fleet]) => {
      if (!active) return;
      if (cat && !externalCatalog) setFetchedCatalog(cat);
      if (inv && !externalInventory) setFetchedInventory(inv);
      const slots = fleet.slots ?? [];
      setFallbackFleetSlots(slots);
      setDraftsBySlot((prev) => {
        const next = { ...prev };
        for (const s of LOADOUT_SLOTS) {
          if (!dirtySlotsRef.current.has(s)) {
            next[s] = buildSlotDraft(s, loadouts.find((l) => l.slotIndex === s), slots);
          }
        }
        return next;
      });
    });
    return () => {
      active = false;
    };
  }, [externalCatalog, externalInventory]);

  // Sync non-dirty slots when parent loadouts refresh
  useEffect(() => {
    setDraftsBySlot((prev) => {
      const next = { ...prev };
      for (const s of LOADOUT_SLOTS) {
        if (!dirtySlots.has(s)) {
          next[s] = buildSlotDraft(s, loadouts.find((l) => l.slotIndex === s), fallbackFleetSlots);
        }
      }
      return next;
    });
  }, [loadouts, fallbackFleetSlots, dirtySlots]);

  const currentDraft = draftsBySlot[editSlot] ?? buildSlotDraft(editSlot);

  const pilotsById = useMemo(() => {
    const m = new Map<number, PilotProfile>();
    for (const p of pilotCatalog?.pilots ?? []) m.set(p.pilotId, p);
    return m;
  }, [pilotCatalog]);

  const ranksBySlug = useMemo(
    () => new Map((pilotCatalog?.ranks ?? []).map((r) => [r.rankSlug, r])),
    [pilotCatalog]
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

  const validation = useMemo(() => {
    if (!pilotCatalog) {
      return { valid: true, errors: [] as string[], slotErrors: new Map<string, string>() };
    }
    return validateFleetPilots(activePilotSlots, pilotCatalog, config.units);
  }, [activePilotSlots, pilotCatalog, config.units]);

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
        const draft = prev[editSlot] ?? buildSlotDraft(editSlot);
        const sq = draft.squadsById[sqId];
        if (!sq) return prev;
        const nextSq = updater(sq);
        if (nextSq === sq) return prev;
        const nextPilotIds = Array.from({ length: nextSq.units.length }, (_, idx) => {
          const pid = nextSq.pilotIds?.[idx] ?? 0;
          if (!pid || !pilotCatalog) return pid;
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
    [editSlot, pilotCatalog, config.units, pilotsById, ranksBySlug, markDirty]
  );

  const handleAssignPilot = (target: PilotEnlistmentTarget, pilotId: number) => {
    if (isFlagshipPilotSlot(target)) {
      setDraftsBySlot((prev) => ({
        ...prev,
        [editSlot]: {
          ...(prev[editSlot] ?? buildSlotDraft(editSlot)),
          flagshipPilotId: pilotId,
        },
      }));
      markDirty(editSlot);
      setPickingTarget(null);
      return;
    }
    setDraftsBySlot((prev) => {
      const draft = prev[editSlot] ?? buildSlotDraft(editSlot);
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
  };

  const handleClearPilot = useCallback(
    (sqId: number, shipIndex: number) => {
      setDraftsBySlot((prev) => {
        const draft = prev[editSlot] ?? buildSlotDraft(editSlot);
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

  const handleSaveSlot = async (): Promise<boolean> => {
    if (!validation.valid) {
      setStatusToast({ kind: 'err', text: validation.errors[0] || 'Fix pilot roster conflicts first' });
      return false;
    }
    setSaving(true);
    setStatusToast(null);
    try {
      const squadsArr: SPASquadComp[] = ALL_SQUAD_IDS.map((id) => currentDraft.squadsById[id]);
      const res = await saveSPALoadout({
        slotIndex: editSlot,
        name: currentDraft.name.trim() || `Fleet Loadout 0${editSlot}`,
        flagshipPilotId: currentDraft.flagshipPilotId,
        individualUnits: [],
        squads: squadsArr,
        battalions: [],
      });
      await saveMyFleetPilots(activePilotSlots).catch(() => {});
      setDirtySlots((prev) => {
        const next = new Set(prev);
        next.delete(editSlot);
        return next;
      });
      onLoadoutSaved?.(res.loadout);
      setStatusToast({ kind: 'ok', text: `Saved Slot 0${editSlot} (${res.loadout.name}).` });
      return true;
    } catch (err) {
      setStatusToast({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save fleet loadout',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleDeployLive = async () => {
    if (dirtySlots.has(editSlot)) {
      const ok = await handleSaveSlot();
      if (!ok) return;
    }
    onDeployFullFleet(editSlot, true);
  };

  const pilotDock = useMemo<FleetDockPilotContext | undefined>(() => {
    if (!pilotCatalog) return undefined;
    return {
      catalog: pilotCatalog,
      slotErrors: validation.slotErrors,
      flagshipPilotId: currentDraft.flagshipPilotId,
      showFlagshipBay: true,
      onOpenFlagshipEnlistment: () =>
        setPickingTarget({
          squadId: 0,
          battalionIndex: 0,
          squadSlot: 0,
          shipIndex: 0,
          unitClass: 'flagship',
        }),
      onClearFlagshipPilot: () => {
        setDraftsBySlot((prev) => ({
          ...prev,
          [editSlot]: { ...(prev[editSlot] ?? buildSlotDraft(editSlot)), flagshipPilotId: 0 },
        }));
        markDirty(editSlot);
      },
      onOpenPilotEnlistment: (target) => setPickingTarget(target),
      onClearPilot: handleClearPilot,
      onInspectPilot,
    };
  }, [
    pilotCatalog,
    validation.slotErrors,
    currentDraft.flagshipPilotId,
    editSlot,
    markDirty,
    handleClearPilot,
    onInspectPilot,
  ]);

  const currentAssignedPilotId = useMemo(() => {
    if (!pickingTarget) return 0;
    if (isFlagshipPilotSlot(pickingTarget)) return currentDraft.flagshipPilotId;
    return currentDraft.squadsById[pickingTarget.squadId]?.pilotIds?.[pickingTarget.shipIndex] ?? 0;
  }, [pickingTarget, currentDraft]);

  const hasUnitsInSlot = useMemo(
    () => ALL_SQUAD_IDS.some((id) => (currentDraft.squadsById[id]?.units.length ?? 0) > 0),
    [currentDraft]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Fleet Docker Slot & Live Deploy Bar */}
      <div className="shrink-0 px-3 py-2 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.92)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="flex items-center gap-1">
            {LOADOUT_SLOTS.map((slot) => {
              const active = editSlot === slot;
              const isDirty = dirtySlots.has(slot);
              return (
                <button
                  key={slot}
                  type="button"
                  onClick={() => setEditSlot(slot)}
                  className={cn(
                    'h-7 px-2.5 spa-chamfer-sm border font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer',
                    active
                      ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  0{slot}
                  {isDirty ? '*' : ''}
                </button>
              );
            })}
          </div>

          <input
            type="text"
            value={currentDraft.name}
            onChange={(e) => {
              const val = e.target.value;
              setDraftsBySlot((prev) => ({
                ...prev,
                [editSlot]: { ...(prev[editSlot] ?? buildSlotDraft(editSlot)), name: val },
              }));
              markDirty(editSlot);
            }}
            aria-label="Fleet loadout name"
            className="spa-input-deck h-7 w-44 px-2 font-mono text-xs"
          />

          <TelemetryWell compact contentClassName="px-2 py-0.5 text-[10px] font-mono text-[var(--spa-text-secondary)]">
            <Anchor className="size-3 inline mr-1 text-[var(--spa-cyan)]" />
            <span>{activePilotSlots.length} Pilots Slotted</span>
          </TelemetryWell>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            disabled={saving || !dirtySlots.has(editSlot)}
            onClick={() => void handleSaveSlot()}
            className="h-7"
          >
            {saving ? <RefreshCw className="size-3 animate-spin" /> : <Save className="size-3 text-[var(--spa-emerald)]" />}
            <span>{saving ? 'Saving...' : 'Save Slot'}</span>
          </ChamferButton>

          <ChamferButton
            type="button"
            variant="primary"
            size="xs"
            disabled={saving || !hasUnitsInSlot}
            onClick={() => void handleDeployLive()}
            className="h-7"
          >
            <Play className="size-3" />
            <span>Deploy Full Fleet Live</span>
          </ChamferButton>
        </div>
      </div>

      {/* Embedded Live Editable FleetDockCard */}
      <div className="flex-1 min-h-0 p-2.5 flex flex-col overflow-hidden">
        <FleetDockCard
          units={config.units}
          resources={config.resources}
          squadCostMultiplier={config.ruleset.squadCostMultiplier ?? 1}
          squadsById={currentDraft.squadsById}
          onUpdateSquad={handleUpdateSquad}
          pilotDock={pilotDock}
          title={`Slot 0${editSlot} · ${currentDraft.name}`}
          statusToast={statusToast}
          onDismissStatus={() => setStatusToast(null)}
          resetKey={editSlot}
          scrollableSquads
          className="flex-1 min-h-0"
          renderSquadTopRightExtras={({ squadId }) => {
            const sq = currentDraft.squadsById[squadId];
            if (!sq || sq.units.length === 0) return null;
            return (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeploySquad(sq.units.slice(0, 5), (sq.pilotIds ?? []).slice(0, 5), true);
                }}
                className="h-6 px-2 spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] hover:bg-[var(--spa-cyan)] hover:text-[#05070d] text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase inline-flex items-center gap-1 spa-snap cursor-pointer"
                title="Spawn this squad directly in Practice Squad mode"
              >
                <Users className="size-2.5" />
                <span>Test Squad</span>
              </button>
            );
          }}
        />
      </div>

      <PilotEnlistmentModal
        target={pickingTarget}
        currentAssignedPilotId={currentAssignedPilotId}
        catalog={pilotCatalog}
        units={config.units}
        activePilotSlots={activePilotSlots}
        inventory={pilotInventory}
        onAssign={handleAssignPilot}
        onRevertToDrone={(t) => handleAssignPilot(t, 0)}
        onClose={() => setPickingTarget(null)}
      />
    </div>
  );
};
