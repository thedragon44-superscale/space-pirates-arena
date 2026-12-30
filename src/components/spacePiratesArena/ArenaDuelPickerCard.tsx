// src/components/spacePiratesArena/ArenaDuelPickerCard.tsx
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Bot, Crosshair, Plus, RotateCcw, Swords, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import type { PracticeSlotSpecInput } from '../../parsers/spacePiratesArenaCodec';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotInventory,
} from '../../services/pilotFleetService';
import {
  type SPAConfigSnapshot,
  type SPAGameMode,
  type SPASquadComp,
  type SPAUnitConfig,
  fetchSPACosmeticKits,
} from '../../services/spaService';
import {
  evaluateSquadSynergy,
  resolveDroneFallbackLabel,
} from '../../utils/pilotFleetValidation';
import { buildUnitModifierRegistryMap } from '../../utils/unitStatModifiers';
import type { LoadoutConflictSummary } from '../common/FleetDockCard';
import { PilotCcgCard } from '../common/PilotCcgCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../common/PilotEnlistmentModal';
import { UnitCcgCard } from '../common/UnitCcgCard';
import { PilotBayCard } from '../common/fleetDock/PilotBayCard';
import { RapidDockPickerModal } from '../common/fleetDock/RapidDockPickerModal';
import { SquadEmergencePanel } from '../common/fleetDock/SquadEmergencePanel';
import type { PickerTarget, PilotLookups, SquadDragSlot, SquadDragState } from '../common/fleetDock/fleetDockTypes';
import {
  BAY_CARD_CLIP,
  BAY_GRID_CLASS,
  BLUEPRINT_GRID_STYLE,
  HANGAR_SCRIM_STYLE,
  computeUnitDps,
  resolveDronePilotProfile,
} from '../common/fleetDock/fleetDockUtils';

export interface DuelDraftSlot {
  unitClass: string;
  pilotId: number;
}

export interface ArenaDuelPickerCardProps {
  config: SPAConfigSnapshot;
  activeGameMode: SPAGameMode;
  pilotCatalog: PlayerPilotCatalogResponse | null;
  connected: boolean;
  /** -1 = player's own seat; >=0 = host editing an AI opponent seat */
  targetSeatIndex?: number;
  targetSeatLabel?: string;
  initialSlots?: DuelDraftSlot[];
  onReturnToMyLoadout?: () => void;
  onChangeDuelSlots: (slots: PracticeSlotSpecInput[], seatIndex?: number) => void;
  onLocalSlotsChange?: (seatIndex: number, slots: DuelDraftSlot[]) => void;
  onConflictChange?: (summary: LoadoutConflictSummary) => void;
  externalStatus?: { kind: 'ok' | 'err'; text: string; nonce: number } | null;
}

export const ArenaDuelPickerCard: React.FC<ArenaDuelPickerCardProps> = React.memo(
  ({
    config,
    activeGameMode,
    pilotCatalog,
    connected,
    targetSeatIndex = -1,
    targetSeatLabel,
    initialSlots,
    onReturnToMyLoadout,
    onChangeDuelSlots,
    onLocalSlotsChange,
    onConflictChange,
    externalStatus,
  }) => {
    const isAiTarget = targetSeatIndex >= 0;
    const isSoloDuel = activeGameMode.rules.matchFormat === 'solo_duel';
    const maxSlots = isSoloDuel
      ? 1
      : Math.max(1, Math.min(5, activeGameMode.rules.duelMaxSquadSize ?? 5));
    const allowPilots = isAiTarget ? true : (activeGameMode.rules.allowPlayerPilots ?? true);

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
      void fetchSPACosmeticKits();
    }, []);
    useEffect(() => {
      if (!allowPilots || isAiTarget) {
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
    }, [allowPilots, isAiTarget]);

    const [slots, setSlots] = useState<DuelDraftSlot[]>(() => {
      if (initialSlots && initialSlots.length > 0) return initialSlots.slice(0, maxSlots);
      const first = allowedUnits[0]?.unitClass;
      return first ? [{ unitClass: first, pilotId: 0 }] : [];
    });

    // Hydrate when switching between My Loadout and an AI Opponent seat
    useEffect(() => {
      const allowedSet = new Set(allowedUnits.map((u) => u.unitClass));
      const fallback = allowedUnits[0]?.unitClass ?? '';
      const source = initialSlots && initialSlots.length > 0 ? initialSlots : slots;
      const sanitized = source
        .filter((s) => allowedSet.has(s.unitClass))
        .slice(0, maxSlots)
        .map((s) => ({ unitClass: s.unitClass, pilotId: allowPilots ? s.pilotId : 0 }));
      setSlots(sanitized.length > 0 ? sanitized : fallback ? [{ unitClass: fallback, pilotId: 0 }] : []);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [targetSeatIndex, activeGameMode.modeKey, maxSlots, allowPilots]);

    const onLocalSlotsChangeRef = useRef(onLocalSlotsChange);
    onLocalSlotsChangeRef.current = onLocalSlotsChange;

    useEffect(() => {
      onLocalSlotsChangeRef.current?.(targetSeatIndex, slots);
    }, [targetSeatIndex, slots]);

    useEffect(() => {
      if (!onConflictChange || isAiTarget) return;
      if (slots.length === 0) {
        onConflictChange({
          hasConflict: true,
          reason: 'Dock at least 1 ship in the Duel Docker before readying up.',
        });
      } else {
        onConflictChange({ hasConflict: false, reason: null });
      }
    }, [onConflictChange, isAiTarget, slots.length]);

    useEffect(() => {
      if (!connected) return;
      const wireSlots: PracticeSlotSpecInput[] = slots.map((s, idx) => ({
        unitTemplateId: s.unitClass,
        pilotId: allowPilots && s.pilotId > 0 ? String(s.pilotId) : '',
        slotIndex: idx,
      }));
      onChangeDuelSlots(wireSlots, targetSeatIndex);
    }, [connected, slots, allowPilots, activeGameMode.modeKey, targetSeatIndex, onChangeDuelSlots]);

    const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
    const [enlistTarget, setEnlistTarget] = useState<PilotEnlistmentTarget | null>(null);
    const [dragState, setDragState] = useState<SquadDragState | null>(null);
    const [dragOverSlot, setDragOverSlot] = useState<SquadDragSlot | null>(null);

    const pilotLookups = useMemo<PilotLookups | null>(() => {
      if (!pilotCatalog) return null;
      return {
        pilotsById: new Map((pilotCatalog.pilots ?? []).map((p) => [p.pilotId, p])),
        ranksBySlug: new Map((pilotCatalog.ranks ?? []).map((r) => [r.rankSlug, r])),
        factionsByKey: new Map((pilotCatalog.factions ?? []).map((f) => [f.nationKey, f])),
        doctrinesById: new Map((pilotCatalog.doctrines ?? []).map((d) => [d.doctrineId, d])),
        skillsById: new Map((pilotCatalog.skills ?? []).map((s) => [s.skillId, s])),
        perksById: new Map((pilotCatalog.perks ?? []).map((p) => [p.perkId, p])),
      };
    }, [pilotCatalog]);

    const dronePilotSlug = config.ruleset.tuning?.dronePilotSlug;
    const dronePilot = useMemo(
      () => resolveDronePilotProfile(pilotCatalog, dronePilotSlug),
      [pilotCatalog, dronePilotSlug]
    );
    const unitModifierRegistryMap = useMemo(
      () => buildUnitModifierRegistryMap(pilotCatalog?.unitModifierRegistry),
      [pilotCatalog?.unitModifierRegistry]
    );

    const unitStatMax = useMemo(() => {
      let maxShield = 1;
      let maxHull = 1;
      let maxDps = 1;
      let maxCargo = 1;
      for (const u of Object.values(config.units)) {
        if (!u.isEnabled || u.isBase) continue;
        maxShield = Math.max(maxShield, u.shieldBase || 1);
        maxHull = Math.max(maxHull, u.hullBase || 1);
        maxDps = Math.max(maxDps, computeUnitDps(u) || 1);
        maxCargo = Math.max(maxCargo, u.cargoCapacity || 1);
      }
      return { maxShield, maxHull, maxDps, maxCargo };
    }, [config.units]);

    const activePilotSlots = useMemo<PlayerFleetPilotSlot[]>(
      () =>
        slots
          .map((s, idx) => ({
            battalionIndex: 1,
            squadSlot: 1,
            shipIndex: idx,
            unitClass: s.unitClass,
            pilotId: s.pilotId,
          }))
          .filter((s) => s.pilotId > 0),
      [slots]
    );

    const syntheticSquad = useMemo<SPASquadComp>(
      () => ({
        id: 1,
        name: isAiTarget ? targetSeatLabel || `AI S${targetSeatIndex + 1}` : 'Duel Squad',
        formation: 'wedge',
        doctrine: 'nearest_threat',
        leaderSlot: 0,
        units: slots.map((s) => s.unitClass),
        pilotIds: slots.map((s) => s.pilotId),
      }),
      [slots, isAiTarget, targetSeatLabel, targetSeatIndex]
    );

    const sqTelemetry = useMemo(() => {
      let ehp = 0;
      let dps = 0;
      for (const s of slots) {
        const u = config.units[s.unitClass];
        if (!u) continue;
        ehp += (u.shieldBase || 0) + (u.hullBase || 0);
        dps += computeUnitDps(u);
      }
      return { ehp: Math.round(ehp), dps: Math.round(dps) };
    }, [slots, config.units]);

    const synergy = useMemo(() => {
      if (!pilotCatalog) return null;
      return evaluateSquadSynergy(1, 1, activePilotSlots, pilotCatalog, slots.length, config.units);
    }, [activePilotSlots, pilotCatalog, slots.length, config.units]);

    const handleDockUnit = (unitClass: string) => {
      if (!pickerTarget) return;
      if (pickerTarget.replaceSlotIdx !== null && pickerTarget.replaceSlotIdx !== undefined) {
        const idx = pickerTarget.replaceSlotIdx;
        setSlots((prev) =>
          prev.map((s, i) => (i === idx ? { ...s, unitClass } : s))
        );
        setPickerTarget(null);
        return;
      }
      setSlots((prev) => {
        if (prev.length >= maxSlots) return prev;
        const next = [...prev, { unitClass, pilotId: 0 }];
        if (next.length >= maxSlots) setPickerTarget(null);
        return next;
      });
    };

    const handleUndockUnit = (slotIdx: number) => {
      setSlots((prev) => prev.filter((_, i) => i !== slotIdx));
    };

    const handleDropSwap = (fromIdx: number, toIdx: number) => {
      setSlots((prev) => {
        if (fromIdx < 0 || fromIdx >= prev.length || toIdx < 0 || toIdx >= prev.length) return prev;
        const copy = [...prev];
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(toIdx, 0, moved);
        return copy;
      });
    };

    const handleAssignPilot = (target: PilotEnlistmentTarget, pilotId: number) => {
      setSlots((prev) =>
        prev.map((s, i) => (i === target.shipIndex ? { ...s, pilotId } : s))
      );
      setEnlistTarget(null);
    };

    const bayIndices = useMemo(
      () => Array.from({ length: maxSlots }, (_, i) => i),
      [maxSlots]
    );
    const respawnSec = activeGameMode.rules.freeUnitRespawnSec ?? 0;
    const maxLives = activeGameMode.rules.freeRespawnMaxLives ?? 0;
    const resolvedSeatLabel = targetSeatLabel || `S${targetSeatIndex + 1}`;
    const isHeroSoloLayout = maxSlots === 1;

    const soloSlot = slots[0];
    const soloUnitCfg = soloSlot ? config.units[soloSlot.unitClass] ?? null : null;
    const soloPilot =
      soloSlot && soloSlot.pilotId > 0 ? pilotLookups?.pilotsById.get(soloSlot.pilotId) : undefined;
    const soloDisplayPilot = soloPilot ?? dronePilot;
    const soloDisplayRank = soloDisplayPilot
      ? pilotLookups?.ranksBySlug.get(soloDisplayPilot.rankSlug)
      : undefined;
    const soloDisplayFaction = soloDisplayPilot
      ? pilotLookups?.factionsByKey.get(soloDisplayPilot.factionSlug)
      : undefined;
    const soloPrefMatched = Boolean(
      soloPilot && soloSlot && soloPilot.preferredUnitClass === soloSlot.unitClass
    );
    const soloDroneFallbackLabel =
      !soloPilot && soloSlot && soloUnitCfg && !soloUnitCfg.isCommandShip && pilotCatalog
        ? resolveDroneFallbackLabel(soloSlot.unitClass, config.units, pilotCatalog)
        : null;

    const rapidDockerTitle = isHeroSoloLayout
      ? isAiTarget
        ? `AI Opponent Ship (${resolvedSeatLabel})`
        : 'Solo Duel Ship'
      : isAiTarget
      ? `AI Opponent (${resolvedSeatLabel})`
      : 'Squad Duel Docker';

    const enlistmentTitle = isHeroSoloLayout
      ? isAiTarget
        ? 'AI Opponent Pilot'
        : 'Solo Duel Pilot'
      : isAiTarget
      ? `AI Opponent Pilot (${resolvedSeatLabel})`
      : 'Squad Duel Pilot';

    return (
      <>
        <TacticalFrame
          variant="telemetry"
          chamfer="md"
          accent={isAiTarget ? 'amber' : 'cyan'}
          className="w-full max-w-[760px] mx-auto min-w-0 h-full min-h-0"
          contentClassName="relative p-3.5 gap-3 flex flex-col overflow-hidden"
        >
          {/* z-0: Static Hangar Bay Backdrop */}
          <img
            src="/assets/ui/hangar_bay_backdrop.webp"
            alt=""
            aria-hidden="true"
            draggable={false}
            className="pointer-events-none absolute inset-0 z-0 w-full h-full object-cover object-center opacity-35"
          />

          {/* z-[1]: Smoked Dark Tactical Scrim + 3px Horizontal Scanlines */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1]"
            style={HANGAR_SCRIM_STYLE}
          />

          {/* Header */}
          <div className="relative z-10 shrink-0 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center gap-2 min-w-0">
              <div className="size-6 spa-surface-well spa-chamfer-sm flex items-center justify-center text-[var(--spa-cyan)] shrink-0">
                {isAiTarget ? (
                  <Bot className="size-3.5 text-[var(--spa-amber-hot)]" />
                ) : isHeroSoloLayout ? (
                  <Crosshair className="size-3.5" />
                ) : (
                  <Swords className="size-3.5" />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                  {isAiTarget
                    ? `AI Opponent Docker · ${resolvedSeatLabel}`
                    : isHeroSoloLayout
                    ? 'Solo Duel Docker'
                    : 'Squad Duel Docker'}
                </div>
                <div className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                  {isHeroSoloLayout
                    ? 'Click ship card to swap hull · Click pilot card to enlist or revert to Drone'
                    : 'Click ship sticker for Rapid Docker · Click bay for Pilot Enlistment · Drag to reorder'}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {isAiTarget && onReturnToMyLoadout && (
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  onClick={onReturnToMyLoadout}
                >
                  <RotateCcw className="size-3" />
                  <span>My Loadout</span>
                </ChamferButton>
              )}
              <Badge variant="outline" className="font-mono text-[9px] border-cyan-500/40 text-cyan-200">
                {slots.length}/{maxSlots} {maxSlots === 1 ? 'Ship' : 'Ships'}
              </Badge>
              {respawnSec > 0 && (
                <Badge variant="outline" className="font-mono text-[9px] border-fuchsia-500/40 text-fuchsia-200">
                  {respawnSec}s · {maxLives > 0 ? `${maxLives} Lives` : 'Endless'}
                </Badge>
              )}
              {slots.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSlots([])}
                  aria-label="Clear Duel Docker"
                  className="size-6 inline-flex items-center justify-center spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[#ff9bb0] hover:bg-[rgba(255,59,92,0.3)] cursor-pointer"
                >
                  <Trash2 className="size-3" />
                </button>
              )}
            </div>
          </div>

          {externalStatus && (
            <div
              className={`relative z-10 shrink-0 px-2.5 py-1.5 spa-chamfer-sm border text-[11px] font-mono ${
                externalStatus.kind === 'err'
                  ? 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[#ffb4c2]'
                  : 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
              }`}
            >
              {externalStatus.text}
            </div>
          )}

          {/* Main Workspace */}
          <div className="relative z-10 flex-1 min-h-0 overflow-y-auto flex flex-col justify-center">
            {isHeroSoloLayout ? (
              /* =========================================================
                 SOLO DUEL HERO SHOWCASE (Full-size 2:3 Unit + Pilot Cards)
                 ========================================================= */
              <div className="relative bg-[rgba(9,14,26,0.72)] pl-3.5 pr-3 py-3.5 border border-[var(--spa-border-dim)] flex flex-col lg:flex-row items-center lg:items-stretch justify-center gap-3.5">
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                  style={{ backgroundColor: isAiTarget ? '#ffb000' : '#00e5ff' }}
                />

                {/* Side-by-side 2:3 Ship Card + Pilot/Drone Card */}
                <div className="flex-1 min-w-0 flex items-center justify-center">
                  <div className="grid grid-cols-2 gap-3 w-full max-w-[448px]">
                    {/* Left: 2:3 UnitCcgCard (Ship Picker) */}
                    <div className="flex flex-col gap-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-1 px-0.5">
                        <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                          Duel Ship
                        </span>
                        <span className="font-mono text-[8.5px] uppercase text-[var(--spa-text-muted)]">
                          Click to Swap
                        </span>
                      </div>
                      {soloUnitCfg && soloSlot ? (
                        <UnitCcgCard
                          unit={soloUnitCfg}
                          cosmeticKitWireId={soloPilot?.cosmeticKitWireId}
                          selected
                          onClick={() =>
                            setPickerTarget({ squadId: 1, replaceSlotIdx: 0 })
                          }
                          className="w-full"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            setPickerTarget({ squadId: 1, replaceSlotIdx: null })
                          }
                          style={{ clipPath: BAY_CARD_CLIP }}
                          className="w-full aspect-[2/3] border border-dashed border-cyan-500/60 bg-[rgba(5,9,17,0.72)] flex flex-col items-center justify-center gap-2 text-cyan-300/80 hover:border-cyan-400 hover:bg-cyan-950/25 hover:text-cyan-200 cursor-pointer transition"
                        >
                          <Plus className="size-7" />
                          <span className="font-mono text-[10px] font-bold uppercase tracking-wider">
                            Select Duel Ship
                          </span>
                        </button>
                      )}
                    </div>

                    {/* Right: 2:3 PilotCcgCard (Enlisted Pilot or Configured Drone Pilot) */}
                    <div className="flex flex-col gap-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-1 px-0.5">
                        <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)]">
                          {soloPilot ? 'Enlisted Pilot' : 'Drone Pilot'}
                        </span>
                        {allowPilots && soloPilot ? (
                          <button
                            type="button"
                            onClick={() =>
                              setSlots((prev) =>
                                prev.map((s, i) => (i === 0 ? { ...s, pilotId: 0 } : s))
                              )
                            }
                            className="inline-flex items-center gap-0.5 font-mono text-[8.5px] uppercase text-rose-300 hover:text-rose-200 cursor-pointer"
                          >
                            <X className="size-2.5" />
                            <span>Drone</span>
                          </button>
                        ) : (
                          <span className="font-mono text-[8.5px] uppercase text-[var(--spa-text-muted)]">
                            {allowPilots ? 'Click to Enlist' : 'Locked Drone'}
                          </span>
                        )}
                      </div>
                      {soloDisplayPilot ? (
                        <div className="relative w-full">
                          <PilotCcgCard
                            pilot={soloDisplayPilot}
                            rank={soloDisplayRank}
                            faction={soloDisplayFaction}
                            doctrinesById={pilotLookups?.doctrinesById}
                            skillsById={pilotLookups?.skillsById}
                            perksById={pilotLookups?.perksById}
                            unitModifierRegistryMap={unitModifierRegistryMap}
                            selected={Boolean(soloPilot)}
                            preferredMatch={soloPrefMatched}
                            disabled={!allowPilots || !soloSlot}
                            onClick={
                              allowPilots && soloSlot
                                ? () =>
                                    setEnlistTarget({
                                      squadId: 1,
                                      battalionIndex: 1,
                                      squadSlot: 1,
                                      shipIndex: 0,
                                      unitClass: soloSlot.unitClass,
                                    })
                                : undefined
                            }
                            className="w-full"
                          />
                          {!soloPilot && (
                            <span className="pointer-events-none absolute top-[34px] left-2 z-20 px-1.5 py-0.5 rounded-sm bg-slate-950/90 border border-cyan-400/80 inline-flex items-center gap-1 font-mono text-[8px] font-bold uppercase text-cyan-200 shadow">
                              <Bot className="size-2.5 shrink-0" />
                              <span>DRONE</span>
                            </span>
                          )}
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!allowPilots || !soloSlot}
                          onClick={() => {
                            if (!allowPilots || !soloSlot) return;
                            setEnlistTarget({
                              squadId: 1,
                              battalionIndex: 1,
                              squadSlot: 1,
                              shipIndex: 0,
                              unitClass: soloSlot.unitClass,
                            });
                          }}
                          style={{ ...BLUEPRINT_GRID_STYLE, clipPath: BAY_CARD_CLIP }}
                          className="w-full aspect-[2/3] border border-cyan-500/45 flex flex-col items-center justify-center gap-2 px-3 text-center text-cyan-200 hover:border-cyan-300 hover:brightness-110 disabled:opacity-55 disabled:cursor-not-allowed cursor-pointer transition"
                        >
                          <div className="size-11 rounded-full border border-cyan-400/60 bg-slate-950/85 flex items-center justify-center text-cyan-300">
                            <Bot className="size-6" />
                          </div>
                          <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
                            Autonomous Drone
                          </span>
                          {soloDroneFallbackLabel && (
                            <span className="font-mono text-[9px] text-cyan-300/90 leading-snug">
                              {soloDroneFallbackLabel}
                            </span>
                          )}
                          <span className="font-mono text-[9px] text-slate-400">
                            {allowPilots
                              ? 'Click to enlist a ranked pilot'
                              : 'Pilots disabled in this mode'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Docked Right-Hand Telemetry Spine */}
                {pilotCatalog && synergy && (
                  <SquadEmergencePanel
                    sq={syntheticSquad}
                    squadUnits={syntheticSquad.units}
                    units={config.units}
                    catalog={pilotCatalog}
                    synergy={synergy}
                    sqTelemetry={sqTelemetry}
                    maxEhp={Math.max(1, sqTelemetry.ehp)}
                    maxDps={Math.max(1, sqTelemetry.dps)}
                  />
                )}
              </div>
            ) : (
              /* =========================================================
                 SQUAD DUEL ROW (Canonical PilotBayCard Row + Emergence)
                 ========================================================= */
              <div className="relative bg-[rgba(9,14,26,0.78)] pl-3 pr-2.5 py-3 border border-[var(--spa-border-dim)] flex flex-col sm:flex-row items-stretch gap-3">
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                  style={{ backgroundColor: isAiTarget ? '#ffb000' : '#00e5ff' }}
                />

                <div className={`flex-1 min-w-0 items-center ${BAY_GRID_CLASS}`}>
                  {bayIndices.map((slotIdx) => {
                    const slot = slots[slotIdx];
                    const unitClass = slot?.unitClass;
                    const cfg = unitClass ? config.units[unitClass] ?? null : null;
                    const pid = slot?.pilotId ?? 0;
                    const pilot = pid > 0 ? pilotLookups?.pilotsById.get(pid) : undefined;
                    const visualPilot = pilot ?? dronePilot;
                    const rank = visualPilot ? pilotLookups?.ranksBySlug.get(visualPilot.rankSlug) : undefined;
                    const faction = visualPilot ? pilotLookups?.factionsByKey.get(visualPilot.factionSlug) : undefined;
                    const prefMatched = Boolean(pilot && unitClass && pilot.preferredUnitClass === unitClass);

                    const pilotDoctrines =
                      pilot && pilotLookups
                        ? (pilot.doctrineIds ?? [])
                            .map((id) => pilotLookups.doctrinesById.get(id))
                            .filter((d): d is NonNullable<typeof d> => Boolean(d))
                        : [];
                    const pilotSkills =
                      pilot && pilotLookups
                        ? (pilot.skillIds ?? [])
                            .map((id) => pilotLookups.skillsById.get(id))
                            .filter((s): s is NonNullable<typeof s> => Boolean(s))
                        : [];
                    const pilotPerks =
                      pilot && pilotLookups
                        ? (pilot.perkIds ?? [])
                            .map((id) => pilotLookups.perksById.get(id))
                            .filter((p): p is NonNullable<typeof p> => Boolean(p))
                        : [];

                    const droneFallbackLabel =
                      !pilot && unitClass && cfg && !cfg.isCommandShip && pilotCatalog
                        ? resolveDroneFallbackLabel(unitClass, config.units, pilotCatalog)
                        : null;

                    const unitDps = cfg ? computeUnitDps(cfg) : 0;
                    const useCargoBar = Boolean(cfg && (cfg.isHarvester || (unitDps === 0 && cfg.cargoCapacity > 0)));
                    const shieldBarPct = cfg ? Math.min(100, Math.round((cfg.shieldBase / unitStatMax.maxShield) * 100)) : 0;
                    const hullBarPct = cfg ? Math.min(100, Math.round((cfg.hullBase / unitStatMax.maxHull) * 100)) : 0;
                    const thirdBarPct = cfg
                      ? useCargoBar
                        ? Math.min(100, Math.round((cfg.cargoCapacity / unitStatMax.maxCargo) * 100))
                        : Math.min(100, Math.round((unitDps / unitStatMax.maxDps) * 100))
                      : 0;

                    return (
                      <PilotBayCard
                        key={slotIdx}
                        sqId={1}
                        slotIdx={slotIdx}
                        unitClass={unitClass}
                        cfg={cfg}
                        pilot={pilot}
                        dronePilot={dronePilot}
                        rank={rank}
                        faction={faction}
                        pilotDoctrines={pilotDoctrines}
                        pilotSkills={pilotSkills}
                        pilotPerks={pilotPerks}
                        droneFallbackLabel={droneFallbackLabel}
                        isSlotConflict={false}
                        prefMatched={prefMatched}
                        isLeaderSlot={slotIdx === 0 && Boolean(unitClass)}
                        readOnly={false}
                        shieldBarPct={shieldBarPct}
                        hullBarPct={hullBarPct}
                        thirdBarPct={thirdBarPct}
                        useCargoBar={useCargoBar}
                        isDraggable={Boolean(unitClass) && slots.length > 1}
                        isDraggingSelf={dragState?.fromIdx === slotIdx}
                        isDropTarget={dragOverSlot?.slotIdx === slotIdx}
                        onDragStart={(e) => {
                          setDragState({ squadId: 1, fromIdx: slotIdx });
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        onDragOver={(e) => {
                          if (!dragState || dragState.fromIdx === slotIdx || slotIdx >= slots.length) return;
                          e.preventDefault();
                          setDragOverSlot({ squadId: 1, slotIdx });
                        }}
                        onDragLeave={() => setDragOverSlot(null)}
                        onDrop={(e) => {
                          if (!dragState) return;
                          e.preventDefault();
                          handleDropSwap(dragState.fromIdx, slotIdx);
                          setDragState(null);
                          setDragOverSlot(null);
                        }}
                        onDragEnd={() => {
                          setDragState(null);
                          setDragOverSlot(null);
                        }}
                        onOpenEnlist={() => {
                          if (!unitClass) {
                            setPickerTarget({ squadId: 1, replaceSlotIdx: null });
                            return;
                          }
                          if (!allowPilots) {
                            setPickerTarget({ squadId: 1, replaceSlotIdx: slotIdx });
                            return;
                          }
                          setEnlistTarget({
                            squadId: 1,
                            battalionIndex: 1,
                            squadSlot: 1,
                            shipIndex: slotIdx,
                            unitClass,
                          });
                        }}
                        onOpenHullDocker={() =>
                          setPickerTarget({ squadId: 1, replaceSlotIdx: unitClass ? slotIdx : null })
                        }
                        onUndockUnit={() => handleUndockUnit(slotIdx)}
                        onClearPilot={
                          allowPilots && pid > 0
                            ? () =>
                                setSlots((prev) =>
                                  prev.map((s, i) => (i === slotIdx ? { ...s, pilotId: 0 } : s))
                                )
                            : undefined
                        }
                      />
                    );
                  })}
                </div>

                {pilotCatalog && synergy && (
                  <SquadEmergencePanel
                    sq={syntheticSquad}
                    squadUnits={syntheticSquad.units}
                    units={config.units}
                    catalog={pilotCatalog}
                    synergy={synergy}
                    sqTelemetry={sqTelemetry}
                    maxEhp={Math.max(1, sqTelemetry.ehp)}
                    maxDps={Math.max(1, sqTelemetry.dps)}
                  />
                )}
              </div>
            )}
          </div>
        </TacticalFrame>

        <RapidDockPickerModal
          pickerTarget={pickerTarget}
          pickerSquadUnits={slots.map((s) => s.unitClass)}
          replacingUnitClass={
            pickerTarget?.replaceSlotIdx !== null && pickerTarget?.replaceSlotIdx !== undefined
              ? slots[pickerTarget.replaceSlotIdx]?.unitClass ?? null
              : null
          }
          compatiblePickerUnits={allowedUnits}
          titleOverride={rapidDockerTitle}
          maxSlots={maxSlots}
          onClose={() => setPickerTarget(null)}
          onDockUnit={handleDockUnit}
        />

        {allowPilots && (
          <PilotEnlistmentModal
            target={enlistTarget}
            currentAssignedPilotId={
              enlistTarget ? slots[enlistTarget.shipIndex]?.pilotId ?? 0 : 0
            }
            catalog={pilotCatalog}
            units={config.units}
            activePilotSlots={activePilotSlots}
            inventory={isAiTarget ? null : inventory}
            dronePilotSlug={dronePilotSlug}
            titleOverride={enlistmentTitle}
            onAssign={handleAssignPilot}
            onRevertToDrone={(t) => handleAssignPilot(t, 0)}
            onClose={() => setEnlistTarget(null)}
          />
        )}
      </>
    );
  }
);
ArenaDuelPickerCard.displayName = 'ArenaDuelPickerCard';
