// src/components/common/fleetDock/SquadDockRow.tsx
import React from 'react';
import { Trash2 } from 'lucide-react';
import { SQUAD_COLORS } from '../../../utils/groupingColors';
import {
  evaluateSquadSynergy,
  fleetSlotKey,
  resolveDroneFallbackLabel,
} from '../../../utils/pilotFleetValidation';
import type { PilotProfile } from '../../../services/pilotAdminService';
import type { PlayerFleetPilotSlot } from '../../../services/pilotFleetService';
import {
  type SPASquadComp,
  type SPAUnitConfig,
  computeSPASquadCost,
} from '../../../services/spaService';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type {
  ActiveMapManifest,
  FleetDockPilotContext,
  FleetDockSquadBindings,
  PickerTarget,
  PilotLookups,
  SquadDragSlot,
  SquadDragState,
  UnitStatMax,
} from './fleetDockTypes';
import {
  BAY_CARD_CLIP,
  BAY_GRID_CLASS,
  FORMATION_SLOTS,
  computeUnitDps,
  evaluateSquadConflicts,
} from './fleetDockUtils';
import { PilotBayCard } from './PilotBayCard';
import { SquadEmergencePanel } from './SquadEmergencePanel';

export interface SquadDockRowProps {
  sqId: number;
  sq: SPASquadComp | undefined;
  units: Record<string, SPAUnitConfig>;
  activeMapManifest?: ActiveMapManifest | null;
  squadCostMultiplier: number;
  unitStatMax: UnitStatMax;
  sqTelemetry: { ehp: number; dps: number };
  maxEhp: number;
  maxDps: number;
  pilotDock?: FleetDockPilotContext;
  pilotLookups: PilotLookups | null;
  dronePilot?: PilotProfile;
  allFleetSlots?: PlayerFleetPilotSlot[];
  overrideCosmeticKitWireId?: number;
  readOnly: boolean;
  bindings?: FleetDockSquadBindings;
  topRightExtras?: React.ReactNode;
  footerExtras?: React.ReactNode;
  dragState: SquadDragState | null;
  dragOverSlot: SquadDragSlot | null;
  onSetDragState: (next: SquadDragState | null) => void;
  onSetDragOverSlot: (next: SquadDragSlot | null) => void;
  onOpenPicker: (target: PickerTarget) => void;
  onUpdateSquadName: (squadId: number, name: string) => void;
  onClearSquad: (squadId: number) => void;
  onUndockUnit: (squadId: number, slotIdx: number) => void;
  onDropSwapSlot: (squadId: number, fromIdx: number, toIdx: number) => void;
  onDropCrossSquadSlot?: (
    fromSquadId: number,
    fromIdx: number,
    toSquadId: number,
    toIdx: number
  ) => void;
}

export const SquadDockRow: React.FC<SquadDockRowProps> = ({
  sqId,
  sq,
  units,
  activeMapManifest,
  squadCostMultiplier,
  unitStatMax,
  sqTelemetry,
  maxEhp,
  maxDps,
  pilotDock,
  pilotLookups,
  dronePilot,
  allFleetSlots,
  overrideCosmeticKitWireId,
  readOnly,
  bindings,
  topRightExtras,
  footerExtras,
  dragState,
  dragOverSlot,
  onSetDragState,
  onSetDragOverSlot,
  onOpenPicker,
  onUpdateSquadName,
  onClearSquad,
  onUndockUnit,
  onDropSwapSlot,
  onDropCrossSquadSlot,
}) => {
  const sqStyle = SQUAD_COLORS[sqId];
  const squadUnits = sq?.units || [];
  const cost = sq ? computeSPASquadCost(sq, units, squadCostMultiplier) : 0;
  const conflict = evaluateSquadConflicts(sq, units, activeMapManifest);
  const chipTextClass = sqStyle.hex === '#22c55e' ? 'text-[#05070d]' : 'text-white';

  // Loading skeleton matching exact Sync-Pair + Telemetry Spine geometry
  if (!pilotDock || !pilotLookups) {
    return (
      <div
        className={cn(
          'relative bg-[rgba(9,14,26,0.78)] pl-2.5 pr-2 py-1.5 border flex flex-col gap-1.5',
          sqStyle.hasBlackBorder
            ? 'border-black ring-1 ring-white/15'
            : 'border-[var(--spa-border-dim)]'
        )}
      >
        <div
          className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
          style={{ backgroundColor: sqStyle.hex }}
        />

        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`size-4 inline-flex items-center justify-center spa-tabular text-[9px] font-black leading-none shrink-0 border ${chipTextClass} ${
                sqStyle.hasBlackBorder
                  ? 'border-black ring-1 ring-white/35'
                  : 'border-transparent'
              }`}
              style={{ backgroundColor: sqStyle.hex }}
            >
              {sqId}
            </span>
            <span className="h-5 px-1 inline-flex items-center text-[11px] font-sans font-semibold text-[var(--spa-text-primary)] truncate">
              {sq?.name ?? `Squad ${sqId}`}
            </span>
          </div>
          <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
            Syncing pilots...
          </span>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch gap-2">
          <div className={cn('flex-1 min-w-0', BAY_GRID_CLASS)}>
            {FORMATION_SLOTS.map((slotIdx) => (
              <div
                key={slotIdx}
                style={{ clipPath: BAY_CARD_CLIP }}
                className="w-full max-w-[var(--spa-layout-pilot-bay-max-w,92px)] aspect-[2/3] border border-slate-800/80 bg-slate-950/65"
              />
            ))}
          </div>
          <div className="w-full sm:w-[var(--spa-layout-fleet-dock-side-w,220px)] shrink-0 flex flex-col justify-between gap-1.5 border-t sm:border-t-0 sm:border-l border-white/10 pt-1.5 sm:pt-0 sm:pl-2.5 py-0.5">
            <div className="h-5 w-full rounded bg-slate-900/75" />
            <div className="h-6 w-full rounded bg-slate-900/65" />
            <div className="h-6 w-full rounded bg-slate-900/60" />
            <div className="h-11 w-full rounded bg-slate-900/55" />
          </div>
        </div>
      </div>
    );
  }

  // =================================================================
  // CANONICAL CCG SYNC-PAIR SQUAD CARD
  // =================================================================
  const bIdx = sqId <= 4 ? 1 : 2;
  const qSlot = sqId <= 4 ? sqId : sqId - 4;
  const sqPilotSlots: PlayerFleetPilotSlot[] = [];
  let activeLeaderShipIndex: number | null = null;
  let activeLeaderRankOrder = -Infinity;

  squadUnits.forEach((cls, sIdx) => {
    const pid = sq?.pilotIds?.[sIdx] ?? 0;
    if (pid > 0) {
      sqPilotSlots.push({
        battalionIndex: bIdx,
        squadSlot: qSlot,
        shipIndex: sIdx,
        unitClass: cls,
        pilotId: pid,
      });
      const p = pilotLookups.pilotsById.get(pid);
      const r = p ? pilotLookups.ranksBySlug.get(p.rankSlug) : undefined;
      if (r && r.rankOrder > activeLeaderRankOrder) {
        activeLeaderRankOrder = r.rankOrder;
        activeLeaderShipIndex = sIdx;
      }
    }
  });

  const synergy = evaluateSquadSynergy(
    bIdx,
    qSlot,
    sqPilotSlots,
    pilotDock.catalog,
    squadUnits.length,
    units,
    allFleetSlots
  );

  return (
    <div
      className={`group/squad relative bg-[rgba(9,14,26,0.78)] pl-2.5 pr-2 py-1.5 border flex flex-col gap-1.5 spa-snap ${
        sqStyle.hasBlackBorder
          ? 'border-black ring-1 ring-white/15'
          : 'border-[var(--spa-border-dim)]'
      }`}
    >
      {/* Left-Edge Squad Accent Bar */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
        style={{ backgroundColor: sqStyle.hex }}
      />

      {/* Minimal Single-Line Squad Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 min-h-5">
        <div
          data-config-field={bindings?.name?.fieldId}
          className={cn('flex items-center gap-1.5 min-w-0 spa-snap', bindings?.name?.highlightClass)}
        >
          <span
            className={`size-4 inline-flex items-center justify-center spa-tabular text-[9px] font-black leading-none shrink-0 border ${chipTextClass} ${
              sqStyle.hasBlackBorder
                ? 'border-black ring-1 ring-white/35'
                : 'border-transparent'
            }`}
            style={{ backgroundColor: sqStyle.hex }}
          >
            {sqId}
          </span>

          {readOnly ? (
            <span className="h-5 px-1 inline-flex items-center text-[11px] font-sans font-semibold text-[var(--spa-text-primary)] truncate max-w-[160px]">
              {sq?.name || `Squad ${sqId}`}
            </span>
          ) : (
            <Input
              type="text"
              maxLength={32}
              value={sq?.name ?? `Squad ${sqId}`}
              onChange={(e) => onUpdateSquadName(sqId, e.target.value)}
              aria-label={`Squad ${sqId} Label`}
              className="h-5 px-1 py-0 bg-transparent border-transparent hover:bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-dim)] focus-visible:bg-[var(--spa-surface-well)] focus-visible:border-[var(--spa-cyan)] text-[11px] font-sans font-semibold text-[var(--spa-text-primary)] w-32 sm:w-40 spa-snap"
            />
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {topRightExtras}
          <span
            className={`text-[11px] font-bold spa-tabular ${
              cost > 0 ? 'text-[var(--spa-amber-hot)]' : 'text-[var(--spa-text-muted)]'
            }`}
          >
            ${cost.toLocaleString()}
          </span>
          {!readOnly && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    disabled={squadUnits.length === 0}
                    tabIndex={squadUnits.length > 0 ? 0 : -1}
                    aria-label={`Clear Squad ${sqId}`}
                    onClick={() => onClearSquad(sqId)}
                    className={`size-4 shrink-0 inline-flex items-center justify-center spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] hover:bg-[rgba(255,59,92,0.3)] text-[#ff9bb0] spa-snap ${
                      squadUnits.length > 0
                        ? 'opacity-0 group-hover/squad:opacity-100 focus-visible:opacity-100 cursor-pointer'
                        : 'invisible pointer-events-none'
                    }`}
                  />
                }
              >
                <Trash2 className="size-2.5" />
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Clear Squad [{sqId}]
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Row Body: Responsive Wrapping 2:3 Pilot Bay Grid + 220px Right-Hand Emergence Panel */}
      <div className="flex flex-col sm:flex-row items-stretch gap-2.5">
        {/* Left: Responsive 2:3 PilotBayCard Grid */}
        <div
          data-config-field={bindings?.units?.fieldId}
          className={cn('flex-1 min-w-0', BAY_GRID_CLASS, bindings?.units?.highlightClass)}
        >
          {FORMATION_SLOTS.map((slotIdx) => {
            const unitClass = squadUnits[slotIdx];
            const cfg = unitClass ? units[unitClass] : null;
            const pid = sq?.pilotIds?.[slotIdx] ?? 0;
            const pilot = pid > 0 ? pilotLookups.pilotsById.get(pid) : undefined;
            const visualPilot = pilot ?? dronePilot;
            const rank = visualPilot ? pilotLookups.ranksBySlug.get(visualPilot.rankSlug) : undefined;
            const faction = visualPilot ? pilotLookups.factionsByKey.get(visualPilot.factionSlug) : undefined;
            const slotKey = fleetSlotKey(bIdx, qSlot, slotIdx);
            const slotErr = pilotDock.slotErrors.get(slotKey);
            const isSlotConflict =
              conflict.squadMapConflict || conflict.incompatibleSlots.has(slotIdx);
            const prefMatched = Boolean(
              pilot && unitClass && pilot.preferredUnitClass === unitClass
            );
            const isLeaderSlot = pilot !== undefined && activeLeaderShipIndex === slotIdx;

            const pilotDoctrines =
              pilot && Array.isArray(pilot.doctrineIds)
                ? pilot.doctrineIds
                    .map((id) => pilotLookups.doctrinesById.get(id))
                    .filter((d): d is NonNullable<typeof d> => Boolean(d))
                : [];
            const pilotSkills =
              pilot && Array.isArray(pilot.skillIds)
                ? pilot.skillIds
                    .map((id) => pilotLookups.skillsById.get(id))
                    .filter((s): s is NonNullable<typeof s> => Boolean(s))
                : [];
            const pilotPerks =
              pilot && Array.isArray(pilot.perkIds)
                ? pilot.perkIds
                    .map((id) => pilotLookups.perksById.get(id))
                    .filter((p): p is NonNullable<typeof p> => Boolean(p))
                : [];

            const droneFallbackLabel =
              !pilot && unitClass && cfg && !cfg.isCommandShip
                ? resolveDroneFallbackLabel(unitClass, units, pilotDock.catalog)
                : null;

            const unitDps = cfg ? computeUnitDps(cfg) : 0;
            const useCargoBar = Boolean(
              cfg && (cfg.isHarvester || (unitDps === 0 && cfg.cargoCapacity > 0))
            );
            const shieldBarPct = cfg
              ? Math.min(100, Math.round((cfg.shieldBase / unitStatMax.maxShield) * 100))
              : 0;
            const hullBarPct = cfg
              ? Math.min(100, Math.round((cfg.hullBase / unitStatMax.maxHull) * 100))
              : 0;
            const thirdBarPct = cfg
              ? useCargoBar
                ? Math.min(100, Math.round((cfg.cargoCapacity / unitStatMax.maxCargo) * 100))
                : Math.min(100, Math.round((unitDps / unitStatMax.maxDps) * 100))
              : 0;

            const isDraggable = !readOnly && Boolean(unitClass);
            const isDraggingSelf =
              dragState?.squadId === sqId && dragState?.fromIdx === slotIdx;
            const canAcceptDrop =
              dragState !== null &&
              !(dragState.squadId === sqId && dragState.fromIdx === slotIdx) &&
              (dragState.squadId === sqId || Boolean(onDropCrossSquadSlot));
            const isDropTarget =
              canAcceptDrop &&
              dragOverSlot?.squadId === sqId &&
              dragOverSlot?.slotIdx === slotIdx;

            const openEnlist = () => {
              if (readOnly) return;
              if (!unitClass) {
                onOpenPicker({ squadId: sqId, replaceSlotIdx: null });
                return;
              }
              pilotDock.onOpenPilotEnlistment?.({
                squadId: sqId,
                battalionIndex: bIdx,
                squadSlot: qSlot,
                shipIndex: slotIdx,
                unitClass,
              });
            };

            const openHullDocker = () => {
              if (readOnly) return;
              onOpenPicker({
                squadId: sqId,
                replaceSlotIdx: unitClass ? slotIdx : null,
              });
            };

            return (
              <PilotBayCard
                key={slotIdx}
                sqId={sqId}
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
                slotErr={slotErr}
                isSlotConflict={isSlotConflict}
                conflictReason={conflict.reason}
                prefMatched={prefMatched}
                isLeaderSlot={isLeaderSlot}
                readOnly={readOnly}
                overrideCosmeticKitWireId={overrideCosmeticKitWireId}
                shieldBarPct={shieldBarPct}
                hullBarPct={hullBarPct}
                thirdBarPct={thirdBarPct}
                useCargoBar={useCargoBar}
                isDraggable={isDraggable}
                isDraggingSelf={isDraggingSelf}
                isDropTarget={isDropTarget}
                onDragStart={(e) => {
                  if (!isDraggable) return;
                  onSetDragState({ squadId: sqId, fromIdx: slotIdx });
                  e.dataTransfer.effectAllowed = 'move';
                  try {
                    e.dataTransfer.setData('text/plain', `${sqId}:${slotIdx}`);
                  } catch {
                    // Ignore dataTransfer errors in restricted environments
                  }
                }}
                onDragOver={(e) => {
                  if (!canAcceptDrop) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverSlot?.squadId !== sqId || dragOverSlot?.slotIdx !== slotIdx) {
                    onSetDragOverSlot({ squadId: sqId, slotIdx });
                  }
                }}
                onDragLeave={() => {
                  if (dragOverSlot?.squadId === sqId && dragOverSlot?.slotIdx === slotIdx) {
                    onSetDragOverSlot(null);
                  }
                }}
                onDrop={(e) => {
                  if (!dragState || !canAcceptDrop) return;
                  e.preventDefault();
                  const { squadId: fromSquadId, fromIdx } = dragState;
                  onSetDragState(null);
                  onSetDragOverSlot(null);
                  if (fromSquadId === sqId) {
                    onDropSwapSlot(sqId, fromIdx, slotIdx);
                  } else {
                    onDropCrossSquadSlot?.(fromSquadId, fromIdx, sqId, slotIdx);
                  }
                }}
                onDragEnd={() => {
                  onSetDragState(null);
                  onSetDragOverSlot(null);
                }}
                onOpenEnlist={openEnlist}
                onOpenHullDocker={openHullDocker}
                onUndockUnit={() => onUndockUnit(sqId, slotIdx)}
                onInspectPilot={pilotDock.onInspectPilot}
                onClearPilot={
                  pilotDock.onClearPilot
                    ? () => pilotDock.onClearPilot?.(sqId, slotIdx)
                    : undefined
                }
              />
            );
          })}
        </div>

        {/* Right-Hand Emergence Data Panel (220px default) */}
        <SquadEmergencePanel
          sq={sq}
          squadUnits={squadUnits}
          units={units}
          catalog={pilotDock.catalog}
          synergy={synergy}
          sqTelemetry={sqTelemetry}
          maxEhp={maxEhp}
          maxDps={maxDps}
        />
      </div>

      {footerExtras}
    </div>
  );
};
