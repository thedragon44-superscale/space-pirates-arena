// src/components/common/fleetDock/FleetDockCard.tsx
// Global canonical Pilot-First Fleet Docking Card (2 Battalions × 4 Squads × 5 Pilot/Hull Bays)
// shared across Arena Lobby, Barracks, Admin AI Naval Commander Studio, and Campaign Curated Loadout.
import React, { useEffect, useMemo, useState } from 'react';
import { Anchor, X } from 'lucide-react';
import {
  ALL_SQUAD_IDS,
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
} from '../../../utils/groupingColors';
import type { PlayerFleetPilotSlot } from '../../../services/pilotFleetService';
import {
  type SPASquadComp,
  type SPAUnitConfig,
  fetchSPACosmeticKits,
} from '../../../services/spaService';
import { cn } from '@/lib/utils';
import { SkinChrome, TacticalFrame } from '@/components/ui/tactical';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type {
  FleetDockCardProps,
  PickerTarget,
  PilotLookups,
  SquadDragSlot,
  SquadDragState,
  UnitStatMax,
} from './fleetDockTypes';
import { HANGAR_SCRIM_STYLE, computeUnitDps, resolveDronePilotProfile } from './fleetDockUtils';
import { FlagshipPilotBay } from './FlagshipPilotBay';
import { RapidDockPickerModal } from './RapidDockPickerModal';
import { SquadDockRow } from './SquadDockRow';

export const FleetDockCard: React.FC<FleetDockCardProps> = React.memo(
  ({
    units,
    resources: _resources,
    activeMapManifest,
    squadCostMultiplier,
    squadsById,
    onUpdateSquad,
    deployableUnits: deployableUnitsProp,
    pilotDock,
    readOnly = false,
    title = 'Fleet Dock',
    headerRight,
    statusToast,
    onDismissStatus,
    resetKey,
    renderSquadTopRightExtras,
    renderSquadFooter,
    getSquadFieldBindings,
    scrollableSquads = false,
    className,
  }) => {
    const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
    const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);
    const [dragState, setDragState] = useState<SquadDragState | null>(null);
    const [dragOverSlot, setDragOverSlot] = useState<SquadDragSlot | null>(null);

    useEffect(() => {
      void fetchSPACosmeticKits();
    }, []);

    useEffect(() => {
      setPickerTarget(null);
      setDragState(null);
      setDragOverSlot(null);
    }, [resetKey]);

    const deployableUnits = useMemo<SPAUnitConfig[]>(() => {
      if (deployableUnitsProp) return deployableUnitsProp;
      return Object.values(units)
        .filter((u) => u.isEnabled && !u.isBase)
        .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
    }, [deployableUnitsProp, units]);

    const unitStatMax = useMemo<UnitStatMax>(() => {
      let maxShield = 1;
      let maxHull = 1;
      let maxDps = 1;
      let maxCargo = 1;
      for (const u of deployableUnits) {
        if (u.shieldBase > maxShield) maxShield = u.shieldBase;
        if (u.hullBase > maxHull) maxHull = u.hullBase;
        const d = computeUnitDps(u);
        if (d > maxDps) maxDps = d;
        if (u.cargoCapacity > maxCargo) maxCargo = u.cargoCapacity;
      }
      return { maxShield, maxHull, maxDps, maxCargo };
    }, [deployableUnits]);

    const compatiblePickerUnits = deployableUnits;

    const visibleSquadIds =
      activeBattalion === 1 ? BATTALION_1_SQUAD_IDS : BATTALION_2_SQUAD_IDS;

    const battalionCounts = useMemo(() => {
      let b1 = 0;
      let b2 = 0;
      for (const id of BATTALION_1_SQUAD_IDS) {
        if ((squadsById[id]?.units.length ?? 0) > 0) b1++;
      }
      for (const id of BATTALION_2_SQUAD_IDS) {
        if ((squadsById[id]?.units.length ?? 0) > 0) b2++;
      }
      return { b1, b2 };
    }, [squadsById]);

    const battalionTelemetry = useMemo(() => {
      const bySquad: Record<number, { ehp: number; dps: number }> = {};
      let maxEhp = 1;
      let maxDps = 1;
      for (const sqId of visibleSquadIds) {
        const sqUnits = squadsById[sqId]?.units || [];
        let ehp = 0;
        let dps = 0;
        for (const cls of sqUnits) {
          const cfg = units[cls];
          if (!cfg) continue;
          ehp += Math.max(0, cfg.shieldBase) + Math.max(0, cfg.hullBase);
          dps += computeUnitDps(cfg);
        }
        bySquad[sqId] = { ehp: Math.round(ehp), dps: Math.round(dps) };
        if (ehp > maxEhp) maxEhp = ehp;
        if (dps > maxDps) maxDps = dps;
      }
      return { bySquad, maxEhp, maxDps };
    }, [visibleSquadIds, squadsById, units]);

    const handleUpdateSquadMeta = (
      squadId: number,
      patch: Partial<Pick<SPASquadComp, 'name' | 'formation' | 'doctrine' | 'doctrineTargetRef'>>
    ) => {
      if (readOnly || !onUpdateSquad) return;
      onUpdateSquad(squadId, (sq) => ({ ...sq, ...patch }));
    };

    const handleDockUnit = (unitClass: string) => {
      if (readOnly || !onUpdateSquad || !pickerTarget) return;
      const { squadId, replaceSlotIdx } = pickerTarget;
      const currentUnits = squadsById[squadId]?.units || [];

      if (replaceSlotIdx !== null && replaceSlotIdx >= 0 && replaceSlotIdx < currentUnits.length) {
        onUpdateSquad(squadId, (sq) => {
          if (replaceSlotIdx >= sq.units.length) return sq;
          const nextUnits = [...sq.units];
          nextUnits[replaceSlotIdx] = unitClass;
          return { ...sq, units: nextUnits };
        });

        // Auto-close only if all 5 slots are full; otherwise switch to rapid-fill mode for remaining empty slots
        if (currentUnits.length >= 5) {
          setPickerTarget(null);
        } else {
          setPickerTarget({ squadId, replaceSlotIdx: null });
        }
        return;
      }

      if (currentUnits.length >= 5) {
        setPickerTarget(null);
        return;
      }

      onUpdateSquad(squadId, (sq) => {
        if (sq.units.length >= 5) return sq;
        return { ...sq, units: [...sq.units, unitClass] };
      });

      if (currentUnits.length + 1 >= 5) {
        setPickerTarget(null);
      }
    };

    const pilotLookups = useMemo<PilotLookups | null>(() => {
      if (!pilotDock) return null;
      return {
        pilotsById: new Map(pilotDock.catalog.pilots.map((p) => [p.pilotId, p])),
        ranksBySlug: new Map(pilotDock.catalog.ranks.map((r) => [r.rankSlug, r])),
        factionsByKey: new Map((pilotDock.catalog.factions ?? []).map((f) => [f.nationKey, f])),
        doctrinesById: new Map(pilotDock.catalog.doctrines.map((d) => [d.doctrineId, d])),
        skillsById: new Map(pilotDock.catalog.skills.map((s) => [s.skillId, s])),
        perksById: new Map(pilotDock.catalog.perks.map((p) => [p.perkId, p])),
      };
    }, [pilotDock]);

    const dronePilot = useMemo(
      () => resolveDronePilotProfile(pilotDock?.catalog, pilotDock?.dronePilotSlug),
      [pilotDock?.catalog, pilotDock?.dronePilotSlug]
    );

    const flagshipCosmeticOverrideWireId = useMemo(() => {
      if (!pilotDock || !pilotLookups) return 0;
      const pid = pilotDock.flagshipPilotId ?? 0;
      if (pid <= 0) return 0;
      const pilot = pilotLookups.pilotsById.get(pid);
      if (!pilot || !pilot.isFleetCommander) return 0;
      return pilot.cosmeticKitWireId && pilot.cosmeticKitWireId > 0
        ? pilot.cosmeticKitWireId
        : 0;
    }, [pilotDock, pilotLookups]);

    const allFleetSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
      const out: PlayerFleetPilotSlot[] = [];
      if (pilotDock?.flagshipPilotId && pilotDock.flagshipPilotId > 0) {
        out.push({
          battalionIndex: 0,
          squadSlot: 0,
          shipIndex: 0,
          unitClass: 'flagship',
          pilotId: pilotDock.flagshipPilotId,
        });
      }
      for (const id of ALL_SQUAD_IDS) {
        const sq = squadsById[id];
        if (!sq) continue;
        const bIdx = id <= 4 ? 1 : 2;
        const qSlot = id <= 4 ? id : id - 4;
        sq.units.forEach((cls, sIdx) => {
          const pid = sq.pilotIds?.[sIdx] ?? 0;
          if (pid > 0) {
            out.push({
              battalionIndex: bIdx,
              squadSlot: qSlot,
              shipIndex: sIdx,
              unitClass: cls,
              pilotId: pid,
            });
          }
        });
      }
      return out;
    }, [squadsById, pilotDock?.flagshipPilotId]);

    const handleUndockSquadUnit = (squadId: number, slotIdx: number) => {
      if (readOnly || !onUpdateSquad) return;
      onUpdateSquad(squadId, (sq) => {
        const nextUnits = sq.units.filter((_, i) => i !== slotIdx);
        const nextPilotIds = sq.pilotIds
          ? sq.pilotIds.filter((_, i) => i !== slotIdx)
          : undefined;
        const nextLeader =
          sq.leaderSlot === slotIdx
            ? 0
            : sq.leaderSlot > slotIdx
            ? sq.leaderSlot - 1
            : sq.leaderSlot;
        return {
          ...sq,
          units: nextUnits,
          ...(nextPilotIds ? { pilotIds: nextPilotIds } : {}),
          leaderSlot: Math.max(0, nextLeader),
        };
      });
    };

    const handleClearSquad = (squadId: number) => {
      if (readOnly || !onUpdateSquad) return;
      onUpdateSquad(squadId, (sq) => ({
        ...sq,
        units: [],
        ...(sq.pilotIds ? { pilotIds: [] } : {}),
        leaderSlot: 0,
      }));
    };

    const handleDropSwapSlot = (squadId: number, fromIdx: number, toIdx: number) => {
      if (readOnly || !onUpdateSquad || fromIdx === toIdx) return;
      onUpdateSquad(squadId, (sq) => {
        const len = sq.units.length;
        if (fromIdx < 0 || fromIdx >= len) return sq;
        const clampedTo = Math.max(0, Math.min(toIdx, len - 1));
        if (fromIdx === clampedTo) return sq;

        const nextUnits = [...sq.units];
        const normPilots = Array.from({ length: len }, (_, i) => sq.pilotIds?.[i] ?? 0);

        if (toIdx >= len) {
          const [movedUnit] = nextUnits.splice(fromIdx, 1);
          const [movedPilot] = normPilots.splice(fromIdx, 1);
          nextUnits.push(movedUnit);
          normPilots.push(movedPilot);
          let nextLeader = sq.leaderSlot;
          if (sq.leaderSlot === fromIdx) {
            nextLeader = len - 1;
          } else if (sq.leaderSlot > fromIdx) {
            nextLeader = sq.leaderSlot - 1;
          }
          return {
            ...sq,
            units: nextUnits,
            pilotIds: normPilots,
            leaderSlot: Math.max(0, Math.min(nextLeader, len - 1)),
          };
        }

        [nextUnits[fromIdx], nextUnits[clampedTo]] = [nextUnits[clampedTo], nextUnits[fromIdx]];
        [normPilots[fromIdx], normPilots[clampedTo]] = [
          normPilots[clampedTo],
          normPilots[fromIdx],
        ];
        let nextLeader = sq.leaderSlot;
        if (sq.leaderSlot === fromIdx) {
          nextLeader = clampedTo;
        } else if (sq.leaderSlot === clampedTo) {
          nextLeader = fromIdx;
        }

        return {
          ...sq,
          units: nextUnits,
          pilotIds: normPilots,
          leaderSlot: Math.max(0, Math.min(nextLeader, len - 1)),
        };
      });
    };

    const handleDropCrossSquadSlot = (
      fromSquadId: number,
      fromIdx: number,
      toSquadId: number,
      toIdx: number
    ) => {
      if (readOnly || !onUpdateSquad || fromSquadId === toSquadId) return;
      const srcSq = squadsById[fromSquadId];
      const dstSq = squadsById[toSquadId];
      if (!srcSq || !dstSq) return;
      if (fromIdx < 0 || fromIdx >= srcSq.units.length) return;

      const srcUnit = srcSq.units[fromIdx];
      const srcPilot = srcSq.pilotIds?.[fromIdx] ?? 0;

      if (toIdx >= 0 && toIdx < dstSq.units.length) {
        // Swap occupied bays (ship + pilot) cleanly between the two squads
        const dstUnit = dstSq.units[toIdx];
        const dstPilot = dstSq.pilotIds?.[toIdx] ?? 0;

        onUpdateSquad(fromSquadId, (sq) => {
          if (fromIdx < 0 || fromIdx >= sq.units.length) return sq;
          const nextUnits = [...sq.units];
          const normPilots = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
          nextUnits[fromIdx] = dstUnit;
          normPilots[fromIdx] = dstPilot;
          return { ...sq, units: nextUnits, pilotIds: normPilots };
        });

        onUpdateSquad(toSquadId, (sq) => {
          if (toIdx < 0 || toIdx >= sq.units.length) return sq;
          const nextUnits = [...sq.units];
          const normPilots = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
          nextUnits[toIdx] = srcUnit;
          normPilots[toIdx] = srcPilot;
          return { ...sq, units: nextUnits, pilotIds: normPilots };
        });
        return;
      }

      // Move bay (ship + pilot) into an empty slot in destination squad
      if (dstSq.units.length >= 5) return;

      onUpdateSquad(fromSquadId, (sq) => {
        if (fromIdx < 0 || fromIdx >= sq.units.length) return sq;
        const nextUnits = sq.units.filter((_, i) => i !== fromIdx);
        const normPilots = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
        const nextPilots = normPilots.filter((_, i) => i !== fromIdx);
        const nextLeader =
          sq.leaderSlot === fromIdx
            ? 0
            : sq.leaderSlot > fromIdx
            ? sq.leaderSlot - 1
            : sq.leaderSlot;
        return {
          ...sq,
          units: nextUnits,
          pilotIds: nextPilots,
          leaderSlot: Math.max(0, Math.min(nextLeader, Math.max(0, nextUnits.length - 1))),
        };
      });

      onUpdateSquad(toSquadId, (sq) => {
        if (sq.units.length >= 5) return sq;
        const normPilots = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
        return {
          ...sq,
          units: [...sq.units, srcUnit],
          pilotIds: [...normPilots, srcPilot],
        };
      });
    };

    const pickerSquadUnits = pickerTarget ? squadsById[pickerTarget.squadId]?.units || [] : [];
    const replacingUnitClass =
      pickerTarget && pickerTarget.replaceSlotIdx !== null
        ? pickerSquadUnits[pickerTarget.replaceSlotIdx] ?? null
        : null;

    return (
      <TacticalFrame
        variant="telemetry"
        chamfer="md"
        accent="amber"
        className={cn(
          'font-mono select-none w-full max-w-[var(--spa-layout-fleet-dock-max-w,760px)] mx-auto',
          scrollableSquads && 'h-full min-h-0',
          className
        )}
        contentClassName="relative overflow-hidden p-2.5 gap-1.5"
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

        {/* Single-Row Compact Header & Standalone I / II Battalion Toggles */}
        <div className="relative z-10 shrink-0 flex items-center justify-between gap-2 min-w-0 flex-nowrap h-7 border-b border-white/[0.08] pb-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <div className="size-5 bg-black/45 flex items-center justify-center text-[var(--spa-amber-hot)] shrink-0">
              <Anchor className="size-3" />
            </div>
            <h2 className="font-display text-[13px] font-bold text-[var(--spa-text-primary)] uppercase tracking-wider leading-none truncate">
              {title}
            </h2>

            {/* Standalone Un-Framed I / II Battalion Toggles */}
            <div
              role="group"
              aria-label="Active Battalion"
              className="flex items-center gap-0.5 shrink-0 ml-0.5"
            >
              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-pressed={activeBattalion === 1}
                      onClick={() => {
                        if (activeBattalion !== 1) {
                          setActiveBattalion(1);
                          setDragState(null);
                          setDragOverSlot(null);
                        }
                      }}
                      className={cn(
                        'relative isolate h-6 min-w-[24px] px-1.5 inline-flex items-center justify-center rounded-none border-0 bg-transparent font-mono text-[10px] font-extrabold uppercase leading-none outline-none select-none spa-snap cursor-pointer focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
                        activeBattalion === 1
                          ? 'text-[var(--spa-ink-dark)] [text-shadow:none]'
                          : 'text-[var(--spa-text-secondary)] hover:text-[#f4f5f0] hover:bg-white/[0.06]'
                      )}
                    />
                  }
                >
                  {activeBattalion === 1 && (
                    <SkinChrome
                      slot="segment-active"
                      tone="amber"
                      size="xs"
                      underlay
                      className="spa-segment-active-compact"
                    />
                  )}
                  <span className="relative z-10 leading-none">I</span>
                </TooltipTrigger>
                <TooltipContent side="top" className="font-mono text-[10px]">
                  Battalion I · Keys 1–4 ({battalionCounts.b1}/4)
                </TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-pressed={activeBattalion === 2}
                      onClick={() => {
                        if (activeBattalion !== 2) {
                          setActiveBattalion(2);
                          setDragState(null);
                          setDragOverSlot(null);
                        }
                      }}
                      className={cn(
                        'relative isolate h-6 min-w-[24px] px-1.5 inline-flex items-center justify-center rounded-none border-0 bg-transparent font-mono text-[10px] font-extrabold uppercase leading-none outline-none select-none spa-snap cursor-pointer focus-visible:drop-shadow-[0_0_5px_var(--spa-cyan)]',
                        activeBattalion === 2
                          ? 'text-[var(--spa-ink-dark)] [text-shadow:none]'
                          : 'text-[var(--spa-text-secondary)] hover:text-[#f4f5f0] hover:bg-white/[0.06]'
                      )}
                    />
                  }
                >
                  {activeBattalion === 2 && (
                    <SkinChrome
                      slot="segment-active"
                      tone="cyan"
                      size="xs"
                      underlay
                      className="spa-segment-active-compact"
                    />
                  )}
                  <span className="relative z-10 leading-none">II</span>
                </TooltipTrigger>
                <TooltipContent side="top" className="font-mono text-[10px]">
                  Battalion II · Shift → Keys 1–4 ({battalionCounts.b2}/4) · Black-Bordered
                </TooltipContent>
              </Tooltip>
            </div>
          </div>

          {headerRight && (
            <div className="flex items-center gap-1.5 shrink-0 flex-nowrap">{headerRight}</div>
          )}
        </div>

        {/* Slim Non-Wrapping Status Overlay Strip (Zero Vertical Layout Shift) */}
        {statusToast && (
          <div
            role="status"
            className={cn(
              'pointer-events-auto absolute top-9 right-2.5 z-30 h-5 px-2 max-w-[calc(100%-1.5rem)] flex items-center gap-1.5 text-[10px] font-mono font-bold shadow-[0_4px_14px_rgba(0,0,0,0.85)]',
              statusToast.kind === 'ok'
                ? 'bg-[#071a16]/95 text-[var(--spa-emerald)]'
                : 'bg-[#1f0910]/95 text-[#ffb4c2]'
            )}
          >
            <span className="min-w-0 truncate">{statusToast.text}</span>
            {onDismissStatus && (
              <button
                type="button"
                aria-label="Dismiss status"
                onClick={onDismissStatus}
                className="text-current opacity-70 hover:opacity-100 spa-snap cursor-pointer shrink-0"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        )}

        {/* Dedicated Fleet Commander (Player-Controlled Flagship Pilot) Bay — pinned above squads */}
        {pilotDock?.showFlagshipBay && pilotLookups && (
          <div className="relative z-10 shrink-0">
            <FlagshipPilotBay
              units={units}
              pilotDock={pilotDock}
              pilotLookups={pilotLookups}
              overrideCosmeticKitWireId={flagshipCosmeticOverrideWireId}
              readOnly={readOnly}
            />
          </div>
        )}

        {/* Squad Docking Bays (Canonical Vertical 4-Squad Stack + Emergence Data Panel) */}
        <div
          className={cn(
            'relative z-10 flex flex-col gap-1.5 p-1 bg-[rgba(6,10,18,0.48)] spa-snap',
            scrollableSquads && 'flex-1 min-h-0 overflow-y-auto overscroll-contain',
            activeBattalion === 2 && 'shadow-[inset_0_2px_0_rgba(0,229,255,0.42)]'
          )}
        >
          <div className="grid grid-cols-1 gap-1.5">
            {visibleSquadIds.map((sqId, sqIdx) => {
              const isFirstVisible = sqIdx === 0;
              return (
                <SquadDockRow
                  key={sqId}
                  sqId={sqId}
                  sq={squadsById[sqId]}
                  units={units}
                  activeMapManifest={activeMapManifest}
                  squadCostMultiplier={squadCostMultiplier}
                  unitStatMax={unitStatMax}
                  sqTelemetry={battalionTelemetry.bySquad[sqId] ?? { ehp: 0, dps: 0 }}
                  maxEhp={battalionTelemetry.maxEhp}
                  maxDps={battalionTelemetry.maxDps}
                  pilotDock={pilotDock}
                  pilotLookups={pilotLookups}
                  dronePilot={dronePilot}
                  allFleetSlots={allFleetSlots}
                  overrideCosmeticKitWireId={flagshipCosmeticOverrideWireId}
                  readOnly={readOnly}
                  bindings={getSquadFieldBindings?.({ squadId: sqId, isFirstVisible })}
                  topRightExtras={renderSquadTopRightExtras?.({ squadId: sqId, isFirstVisible })}
                  footerExtras={renderSquadFooter?.({ squadId: sqId, isFirstVisible })}
                  dragState={dragState}
                  dragOverSlot={dragOverSlot}
                  onSetDragState={setDragState}
                  onSetDragOverSlot={setDragOverSlot}
                  onOpenPicker={setPickerTarget}
                  onUpdateSquadName={(id, name) => handleUpdateSquadMeta(id, { name })}
                  onClearSquad={handleClearSquad}
                  onUndockUnit={handleUndockSquadUnit}
                  onDropSwapSlot={handleDropSwapSlot}
                  onDropCrossSquadSlot={handleDropCrossSquadSlot}
                />
              );
            })}
          </div>
        </div>

        {/* Rapid Dock / Replace Unit Picker (<Dialog>) — 2:3 Unit Collector Cards */}
        <RapidDockPickerModal
          pickerTarget={pickerTarget}
          pickerSquadUnits={pickerSquadUnits}
          replacingUnitClass={replacingUnitClass}
          compatiblePickerUnits={compatiblePickerUnits}
          onClose={() => setPickerTarget(null)}
          onDockUnit={handleDockUnit}
        />
      </TacticalFrame>
    );
  }
);
FleetDockCard.displayName = 'FleetDockCard';
