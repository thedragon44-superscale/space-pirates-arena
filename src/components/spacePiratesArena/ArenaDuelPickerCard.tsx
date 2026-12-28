// src/components/spacePiratesArena/ArenaDuelPickerCard.tsx
// Dedicated Arena Lobby unit + pilot picker shown when activeGameMode.rules.playerLoadoutMode === 'lobby_duel_picker'.
import React, { useEffect, useMemo, useState } from 'react';
import { Crosshair, Plus, Shield, Swords, Trash2, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import type { PracticeSlotSpecInput } from '../../parsers/spacePiratesArenaCodec';
import {
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotInventory,
} from '../../services/pilotFleetService';
import type { SPAConfigSnapshot, SPAGameMode, SPAUnitConfig } from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import type { LoadoutConflictSummary } from '../common/FleetDockCard';

export interface ArenaDuelPickerCardProps {
  config: SPAConfigSnapshot;
  activeGameMode: SPAGameMode;
  pilotCatalog: PlayerPilotCatalogResponse | null;
  connected: boolean;
  onChangeDuelSlots: (slots: PracticeSlotSpecInput[]) => void;
  onConflictChange?: (summary: LoadoutConflictSummary) => void;
  externalStatus?: { kind: 'ok' | 'err'; text: string; nonce: number } | null;
}

interface DuelDraftSlot {
  unitClass: string;
  pilotId: number;
}

export const ArenaDuelPickerCard: React.FC<ArenaDuelPickerCardProps> = React.memo(
  ({
    config,
    activeGameMode,
    pilotCatalog,
    connected,
    onChangeDuelSlots,
    onConflictChange,
    externalStatus,
  }) => {
    const isSoloDuel = activeGameMode.rules.matchFormat === 'solo_duel';
    const maxSlots = isSoloDuel
      ? 1
      : Math.max(1, Math.min(5, activeGameMode.rules.duelMaxSquadSize ?? 5));
    const allowPilots = activeGameMode.rules.allowPlayerPilots ?? true;

    const allowedUnits = useMemo<SPAUnitConfig[]>(() => {
      const allowSet =
        activeGameMode.rules.allowedUnitClasses && activeGameMode.rules.allowedUnitClasses.length > 0
          ? new Set(activeGameMode.rules.allowedUnitClasses)
          : null;
      const banSet = new Set(activeGameMode.rules.bannedUnitClasses ?? []);
      const allowHarvesters = activeGameMode.rules.enableHarvesters ?? true;
      return Object.values(config.units)
        .filter((u) => {
          if (!u.isEnabled || u.isBase) return false;
          if (!allowHarvesters && u.isHarvester) return false;
          if (allowSet && !allowSet.has(u.unitClass)) return false;
          if (banSet.has(u.unitClass)) return false;
          return true;
        })
        .sort(
          (a, b) =>
            Number(a.isHarvester) - Number(b.isHarvester) ||
            a.weightClass - b.weightClass ||
            a.displayName.localeCompare(b.displayName)
        );
    }, [
      config.units,
      activeGameMode.rules.allowedUnitClasses,
      activeGameMode.rules.bannedUnitClasses,
      activeGameMode.rules.enableHarvesters,
    ]);

    const [inventory, setInventory] = useState<PlayerPilotInventory | null>(null);
    useEffect(() => {
      if (!allowPilots) {
        setInventory(null);
        return;
      }
      let active = true;
      fetchPlayerPilotInventory()
        .then((inv) => {
          if (active) setInventory(inv);
        })
        .catch(() => {
          if (active) setInventory(null);
        });
      return () => {
        active = false;
      };
    }, [allowPilots]);

    const ownedPilots = useMemo(() => {
      if (!allowPilots || !pilotCatalog) return [];
      const counts = inventory?.ownedCounts ?? {};
      return (pilotCatalog.pilots ?? [])
        .filter((p) => {
          if (!p.isEnabled) return false;
          if (p.isStarter) return true;
          return (counts[String(p.pilotId)] ?? 0) > 0;
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    }, [allowPilots, pilotCatalog, inventory]);

    const [slots, setSlots] = useState<DuelDraftSlot[]>(() => {
      const first = allowedUnits[0]?.unitClass;
      return first ? [{ unitClass: first, pilotId: 0 }] : [];
    });

    // Re-sanitize slots whenever the active mode, allowed unit list, or maxSlots changes
    useEffect(() => {
      const allowedSet = new Set(allowedUnits.map((u) => u.unitClass));
      const fallback = allowedUnits[0]?.unitClass ?? '';
      setSlots((prev) => {
        const filtered = prev
          .filter((s) => allowedSet.has(s.unitClass))
          .slice(0, maxSlots)
          .map((s) => ({
            unitClass: s.unitClass,
            pilotId: allowPilots ? s.pilotId : 0,
          }));
        if (filtered.length > 0) return filtered;
        return fallback ? [{ unitClass: fallback, pilotId: 0 }] : [];
      });
    }, [activeGameMode.modeKey, maxSlots, allowPilots, allowedUnits]);

    // Report conflict when 0 units are selected
    useEffect(() => {
      if (!onConflictChange) return;
      if (slots.length === 0) {
        onConflictChange({
          hasConflict: true,
          reason: 'Select at least 1 ship in the Duel Picker before readying up.',
        });
      } else {
        onConflictChange({ hasConflict: false, reason: null });
      }
    }, [onConflictChange, slots.length]);

    // Sync selected duel slots over the Arena WebSocket whenever connected or slots change
    useEffect(() => {
      if (!connected) return;
      const wireSlots: PracticeSlotSpecInput[] = slots.map((s, idx) => ({
        unitTemplateId: s.unitClass,
        pilotId: allowPilots && s.pilotId > 0 ? String(s.pilotId) : '',
        slotIndex: idx,
      }));
      onChangeDuelSlots(wireSlots);
    }, [connected, slots, allowPilots, activeGameMode.modeKey, onChangeDuelSlots]);

    const handleAddSlot = () => {
      if (slots.length >= maxSlots || allowedUnits.length === 0) return;
      setSlots((prev) => [...prev, { unitClass: allowedUnits[0].unitClass, pilotId: 0 }]);
    };

    const handleUpdateSlot = (index: number, patch: Partial<DuelDraftSlot>) => {
      setSlots((prev) =>
        prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item))
      );
    };

    const handleRemoveSlot = (index: number) => {
      setSlots((prev) => prev.filter((_, idx) => idx !== index));
    };

    const respawnSec = activeGameMode.rules.freeUnitRespawnSec ?? 0;
    const maxLives = activeGameMode.rules.freeRespawnMaxLives ?? 0;
    const granularity = activeGameMode.rules.freeRespawnGranularity || 'individual';

    return (
      <TacticalFrame
        variant="telemetry"
        chamfer="md"
        accent="cyan"
        className="w-full max-w-[760px] mx-auto min-w-0 h-full min-h-0"
        contentClassName="p-3.5 gap-3 flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--spa-border-dim)]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="size-6 spa-surface-well spa-chamfer-sm flex items-center justify-center text-[var(--spa-cyan)] shrink-0">
              {isSoloDuel ? <Crosshair className="size-3.5" /> : <Swords className="size-3.5" />}
            </div>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                {isSoloDuel ? 'Solo Duel Loadout' : 'Squad Duel Loadout'}
              </div>
              <div className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                Slot #1 is directly piloted (WASD + Mouse Aim)
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className="font-mono text-[9px] border-cyan-500/40 text-cyan-200">
              {slots.length}/{maxSlots} {maxSlots === 1 ? 'Ship' : 'Ships'}
            </Badge>
            {respawnSec > 0 && (
              <Badge variant="outline" className="font-mono text-[9px] border-fuchsia-500/40 text-fuchsia-200">
                Respawn {respawnSec}s · {maxLives > 0 ? `${maxLives} Lives` : 'Endless'} (
                {granularity === 'whole_squad' ? 'Squad' : 'Unit'})
              </Badge>
            )}
            <Badge
              variant="outline"
              className={
                allowPilots
                  ? 'font-mono text-[9px] border-emerald-500/40 text-emerald-200'
                  : 'font-mono text-[9px] border-slate-600 text-slate-400'
              }
            >
              {allowPilots ? 'Pilots Enabled' : 'Stock Hulls'}
            </Badge>
          </div>
        </div>

        {externalStatus && (
          <div
            className={`shrink-0 px-2.5 py-1.5 spa-chamfer-sm border text-[11px] font-mono ${
              externalStatus.kind === 'err'
                ? 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[#ffb4c2]'
                : 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
            }`}
          >
            {externalStatus.text}
          </div>
        )}

        {/* Selected Duel Slots */}
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5 pr-0.5">
          {slots.length === 0 ? (
            <div className="py-10 text-center flex flex-col items-center gap-2 font-mono text-xs text-slate-400">
              <Shield className="size-6 text-slate-600" />
              <div>No ships selected for this duel.</div>
              <ChamferButton
                type="button"
                variant="primary"
                size="sm"
                disabled={allowedUnits.length === 0}
                onClick={handleAddSlot}
              >
                <Plus className="size-3.5" />
                <span>Select Ship</span>
              </ChamferButton>
            </div>
          ) : (
            slots.map((slot, idx) => {
              const cfg = config.units[slot.unitClass];
              const spriteUrl = getUnitSpriteUrl(slot.unitClass);
              return (
                <div
                  key={`duel-slot-${idx}`}
                  className="spa-surface-well spa-chamfer-sm border border-[var(--spa-border-dim)] p-2.5 flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-1.5 py-0.5 bg-cyan-500/15 border border-cyan-400/50 font-mono text-[9px] font-bold uppercase text-cyan-200">
                        {idx === 0 ? 'LEAD · PILOT' : `WING #${idx + 1}`}
                      </span>
                      {spriteUrl && (
                        <img
                          src={spriteUrl}
                          alt=""
                          className="size-7 object-contain shrink-0"
                          draggable={false}
                        />
                      )}
                      <div className="min-w-0">
                        <div className="font-display text-xs font-bold uppercase text-slate-100 truncate">
                          {cfg?.displayName || formatUnitClassName(slot.unitClass)}
                        </div>
                        {cfg && (
                          <div className="font-mono text-[9px] text-slate-400">
                            W{cfg.weightClass} · SHD {Math.round(cfg.shieldBase)} · HULL{' '}
                            {Math.round(cfg.hullBase)} · DMG {Math.round(cfg.damagePerShot)}
                          </div>
                        )}
                      </div>
                    </div>
                    {slots.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(idx)}
                        className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                        aria-label={`Remove slot ${idx + 1}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <label className="flex flex-col gap-1">
                      <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
                        Ship Chassis
                      </span>
                      <select
                        value={slot.unitClass}
                        onChange={(e) =>
                          handleUpdateSlot(idx, { unitClass: e.target.value })
                        }
                        className="spa-input-deck h-8 px-2 font-mono text-xs"
                      >
                        {allowedUnits.map((u) => (
                          <option key={u.unitClass} value={u.unitClass}>
                            {u.displayName || formatUnitClassName(u.unitClass)} (W{u.weightClass})
                          </option>
                        ))}
                      </select>
                    </label>

                    {allowPilots && (
                      <label className="flex flex-col gap-1">
                        <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                          <User className="size-2.5 text-cyan-300" />
                          <span>Assigned Pilot (Owned)</span>
                        </span>
                        <select
                          value={String(slot.pilotId)}
                          onChange={(e) =>
                            handleUpdateSlot(idx, {
                              pilotId: Number(e.target.value) || 0,
                            })
                          }
                          className="spa-input-deck h-8 px-2 font-mono text-xs"
                        >
                          <option value="0">No Pilot (Stock Chassis)</option>
                          {ownedPilots.map((p) => (
                            <option key={p.pilotId} value={String(p.pilotId)}>
                              {p.name} [{p.rankSlug}]
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer Add Ship Button */}
        {slots.length < maxSlots && allowedUnits.length > 0 && (
          <div className="shrink-0 pt-2 border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
            <span className="font-mono text-[10px] text-slate-400">
              Add up to {maxSlots} ships for your duel squad.
            </span>
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={handleAddSlot}
            >
              <Plus className="size-3" />
              <span>Add Wingman ({slots.length}/{maxSlots})</span>
            </ChamferButton>
          </div>
        )}
      </TacticalFrame>
    );
  }
);
ArenaDuelPickerCard.displayName = 'ArenaDuelPickerCard';
