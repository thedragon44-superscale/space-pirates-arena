// src/components/spacePiratesArena/ArenaDockingCard.tsx
// Arena Lobby 5-Slot Loadout wrapper around the global FleetDockCard.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { useNavigationGuard } from '../../config/shellStore';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPASquadComp,
  saveSPALoadout,
} from '../../services/spaService';
import {
  FleetDockCard,
  FleetDockStatusToast,
  buildSquadsMap,
} from '../common/FleetDockCard';
import { Input } from '@/components/ui/input';
import { ChamferButton } from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface ArenaDockingCardProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  starterDefault?: SPAPlayerLoadout | null;
  selectedSlot: number;
  onSelectSlot: (slot: number) => void;
  onSaved: (saved: SPAPlayerLoadout) => void;
}

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

interface SlotDraft {
  name: string;
  squadsById: Record<number, SPASquadComp>;
}

function buildDraftFromLoadout(slot: number, existing?: SPAPlayerLoadout): SlotDraft {
  return {
    name: existing ? existing.name : `Arena Loadout ${slot}`,
    squadsById: buildSquadsMap(existing?.squads),
  };
}

function buildAllSlotDrafts(loadouts: SPAPlayerLoadout[]): Record<number, SlotDraft> {
  const out: Record<number, SlotDraft> = {};
  for (const slot of LOADOUT_SLOTS) {
    const existing = loadouts.find((l) => l.slotIndex === slot);
    out[slot] = buildDraftFromLoadout(slot, existing);
  }
  return out;
}

export const ArenaDockingCard: React.FC<ArenaDockingCardProps> = React.memo(({
  config,
  loadouts,
  starterDefault,
  selectedSlot,
  onSelectSlot,
  onSaved,
}) => {
  const editSlot = selectedSlot >= 1 && selectedSlot <= 5 ? selectedSlot : 1;

  const [draftsBySlot, setDraftsBySlot] = useState<Record<number, SlotDraft>>(() =>
    buildAllSlotDrafts(loadouts)
  );
  const [dirtySlots, setDirtySlots] = useState<Set<number>>(() => new Set());
  const [saving, setSaving] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<FleetDockStatusToast | null>(null);

  const dirtySlotsRef = useRef<Set<number>>(new Set());
  const statusTimerRef = useRef<number | null>(null);

  const showStatus = useCallback((next: FleetDockStatusToast | null, autoDismissMs = 3600) => {
    if (statusTimerRef.current !== null) {
      window.clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
    setStatusMsg(next);
    if (next && autoDismissMs > 0) {
      statusTimerRef.current = window.setTimeout(() => {
        setStatusMsg(null);
        statusTimerRef.current = null;
      }, autoDismissMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (statusTimerRef.current !== null) {
        window.clearTimeout(statusTimerRef.current);
      }
    };
  }, []);

  const markSlotDirty = useCallback((slot: number) => {
    if (dirtySlotsRef.current.has(slot)) return;
    const next = new Set(dirtySlotsRef.current);
    next.add(slot);
    dirtySlotsRef.current = next;
    setDirtySlots(next);
  }, []);

  const clearDirtySlots = useCallback((slots: number[]) => {
    const next = new Set(dirtySlotsRef.current);
    for (const s of slots) next.delete(s);
    dirtySlotsRef.current = next;
    setDirtySlots(next);
  }, []);

  const hasAnyDirty = dirtySlots.size > 0;

  useNavigationGuard('arena-docking', () => {
    if (dirtySlots.size === 0) return null;
    const labels = Array.from(dirtySlots)
      .sort((a, b) => a - b)
      .map((s) => `0${s}`)
      .join(', ');
    return `You have unsaved changes in Fleet Docking Slot${dirtySlots.size > 1 ? 's' : ''} ${labels}.`;
  });

  // Hydrate clean slots whenever `loadouts` updates without overwriting any dirty draft
  useEffect(() => {
    setDraftsBySlot((prev) => {
      const next: Record<number, SlotDraft> = { ...prev };
      for (const slot of LOADOUT_SLOTS) {
        if (dirtySlotsRef.current.has(slot)) continue;
        const existing = loadouts.find((l) => l.slotIndex === slot);
        next[slot] = buildDraftFromLoadout(slot, existing);
      }
      return next;
    });
  }, [loadouts]);

  const activeDraft = draftsBySlot[editSlot] ?? buildDraftFromLoadout(editSlot);
  const { name, squadsById } = activeDraft;

  const updateActiveDraft = useCallback(
    (updater: (prev: SlotDraft) => SlotDraft) => {
      markSlotDirty(editSlot);
      setDraftsBySlot((prev) => {
        const current = prev[editSlot] ?? buildDraftFromLoadout(editSlot);
        return {
          ...prev,
          [editSlot]: updater(current),
        };
      });
    },
    [editSlot, markSlotDirty]
  );

  const handleUpdateSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      updateActiveDraft((draft) => {
        const sq = draft.squadsById[squadId];
        if (!sq) return draft;
        const nextSq = updater(sq);
        if (nextSq === sq) return draft;
        return {
          ...draft,
          squadsById: {
            ...draft.squadsById,
            [squadId]: nextSq,
          },
        };
      });
    },
    [updateActiveDraft]
  );

  const handleLoadStarter = () => {
    const starter =
      starterDefault ||
      config.aiPresets.find((p) => p.isStarterDefault) ||
      config.aiPresets[0];
    if (!starter) return;
    updateActiveDraft((draft) => ({
      ...draft,
      squadsById: buildSquadsMap(starter.squads),
    }));
    showStatus({
      kind: 'ok',
      text: `Loaded starter into Slot 0${editSlot} — click Save to persist.`,
    });
  };

  const handleSave = async () => {
    showStatus(null);

    // Save all dirty slots as one batch (or the current slot if none are dirty).
    // Order `editSlot` last so parent `onSaved` finishes on the currently viewed slot.
    const rawTargets =
      dirtySlotsRef.current.size > 0
        ? Array.from(dirtySlotsRef.current).sort((a, b) => a - b)
        : [editSlot];
    const targetSlots = [
      ...rawTargets.filter((s) => s !== editSlot),
      ...(rawTargets.includes(editSlot) ? [editSlot] : []),
    ];

    // Pre-flight validation across the entire batch before sending any requests
    const payloads: Array<{
      slot: number;
      name: string;
      individualUnits: string[];
      squads: SPASquadComp[];
    }> = [];

    for (const slot of targetSlots) {
      const draft = draftsBySlot[slot] ?? buildDraftFromLoadout(slot);
      const validSquads = ALL_SQUAD_IDS.map((id) => draft.squadsById[id])
        .filter((sq): sq is SPASquadComp => !!sq && sq.units.length >= 1)
        .map((sq) => ({
          ...sq,
          name: sq.name.trim() || `Squad ${sq.id}`,
        }));

      if (validSquads.length === 0) {
        if (slot !== editSlot) onSelectSlot(slot);
        showStatus(
          {
            kind: 'err',
            text: `Slot 0${slot}: Dock at least 1 squad (1–5 ships) before saving.`,
          },
          5000
        );
        return;
      }

      const indivSet = new Set<string>();
      for (const sq of validSquads) {
        for (const cls of sq.units) {
          if (indivSet.size < 8) indivSet.add(cls);
        }
      }

      payloads.push({
        slot,
        name: draft.name.trim() || `Arena Loadout ${slot}`,
        individualUnits: Array.from(indivSet),
        squads: validSquads,
      });
    }

    setSaving(true);
    const savedSlots: number[] = [];
    try {
      const savedResults: SPAPlayerLoadout[] = [];
      for (const p of payloads) {
        const res = await saveSPALoadout({
          slotIndex: p.slot,
          name: p.name,
          individualUnits: p.individualUnits,
          squads: p.squads,
          battalions: [],
        });
        savedSlots.push(p.slot);
        savedResults.push(res.loadout);
      }

      // Clear dirty flags before notifying parent so re-hydration stays in sync
      clearDirtySlots(savedSlots);
      for (const saved of savedResults) {
        onSaved(saved);
      }

      const label =
        savedSlots.length === 1
          ? `Slot 0${savedSlots[0]} saved`
          : `Saved ${savedSlots.length} loadouts (Slots ${savedSlots
              .sort((a, b) => a - b)
              .map((s) => `0${s}`)
              .join(', ')})`;
      showStatus({ kind: 'ok', text: label });
    } catch (err) {
      if (savedSlots.length > 0) {
        clearDirtySlots(savedSlots);
      }
      showStatus(
        {
          kind: 'err',
          text: err instanceof Error ? err.message : 'Save failed',
        },
        5000
      );
    } finally {
      setSaving(false);
    }
  };

  const headerRight = (
    <>
      <Input
        type="text"
        maxLength={60}
        value={name}
        onChange={(e) => {
          const nextName = e.target.value;
          updateActiveDraft((draft) => ({ ...draft, name: nextName }));
        }}
        placeholder={`Arena Loadout ${editSlot}`}
        aria-label="Loadout Name"
        className="h-6 px-2 py-0.5 spa-surface-well border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[10px] font-bold text-[var(--spa-text-primary)] w-32 sm:w-36"
      />

      <ToggleGroup
        multiple={false}
        spacing={1}
        value={[String(editSlot)]}
        onValueChange={(nextValues) => {
          if (nextValues.length === 0) return;
          const slot = Number(nextValues[0]);
          if (Number.isInteger(slot) && slot >= 1 && slot <= 5 && slot !== editSlot) {
            onSelectSlot(slot);
          }
        }}
        aria-label="Loadout Slot"
        className="gap-1"
      >
        {LOADOUT_SLOTS.map((slot) => {
          const saved = loadouts.find((l) => l.slotIndex === slot);
          const isSlotDirty = dirtySlots.has(slot);
          return (
            <Tooltip key={slot}>
              <TooltipTrigger
                render={
                  <ToggleGroupItem
                    value={String(slot)}
                    variant="outline"
                    size="xs"
                    className={`relative h-6 w-8 px-0 spa-chamfer-sm text-[9px] font-black uppercase bg-[var(--spa-surface-well)] border text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer ${
                      isSlotDirty
                        ? 'border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                        : 'border-[var(--spa-border-dim)]'
                    }`}
                  />
                }
              >
                <span>0{slot}</span>
                {(isSlotDirty || saved) && (
                  <span
                    className={`absolute top-0.5 right-0.5 size-1 ${
                      isSlotDirty ? 'bg-[var(--spa-amber)]' : 'bg-[var(--spa-cyan)]'
                    }`}
                  />
                )}
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                {draftsBySlot[slot]?.name || saved?.name || `Slot 0${slot} (Empty)`}
                {isSlotDirty ? ' · Unsaved' : ''}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </ToggleGroup>

      {(starterDefault || config.aiPresets.length > 0) && (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                aria-label="Load Starter Preset"
                onClick={handleLoadStarter}
                className="size-6 inline-flex items-center justify-center spa-chamfer-sm bg-[rgba(8,12,22,0.86)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:text-[var(--spa-cyan)] spa-snap cursor-pointer shrink-0"
              />
            }
          >
            <RotateCcw className="size-3" />
          </TooltipTrigger>
          <TooltipContent side="top" className="font-mono text-[10px]">
            Populate current slot from Starter Default preset
          </TooltipContent>
        </Tooltip>
      )}

      {/* Fixed-width Save button — saves all dirty loadouts in one batch */}
      <Tooltip>
        <TooltipTrigger
          render={
            <ChamferButton
              type="button"
              variant="primary"
              size="xs"
              disabled={saving}
              onClick={handleSave}
              className="h-6 w-[74px] shrink-0"
            />
          }
        >
          <Save className="size-3 shrink-0" />
          <span>{saving ? 'Saving' : hasAnyDirty ? 'Save*' : 'Save'}</span>
        </TooltipTrigger>
        <TooltipContent side="top" className="font-mono text-[10px]">
          {hasAnyDirty
            ? `Save all modified loadouts (${dirtySlots.size} slot${dirtySlots.size > 1 ? 's' : ''})`
            : `Save Slot 0${editSlot}`}
        </TooltipContent>
      </Tooltip>
    </>
  );

  return (
    <FleetDockCard
      units={config.units}
      squadCostMultiplier={config.ruleset.squadCostMultiplier}
      squadsById={squadsById}
      onUpdateSquad={handleUpdateSquad}
      headerRight={headerRight}
      statusToast={statusMsg}
      onDismissStatus={() => showStatus(null)}
      resetKey={editSlot}
    />
  );
});
ArenaDockingCard.displayName = 'ArenaDockingCard';
