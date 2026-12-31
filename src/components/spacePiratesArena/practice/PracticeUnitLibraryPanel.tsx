// src/components/spacePiratesArena/practice/PracticeUnitLibraryPanel.tsx
// Collector-Card Unit Library inside the Universal Practice / Admin Lab Pause Menu.
// Uses the canonical 2:3 UnitCcgCard frame matching Admin UnitsRosterRail, with
// 1-click Pilot Solo, Spawn Hostile Wave, and (in Admin Lab) Edit in Unit Config actions.
import React, { useMemo, useState } from 'react';
import {
  Crosshair,
  FlaskConical,
  Search,
  SlidersHorizontal,
  Swords,
  Users,
  X,
} from 'lucide-react';
import type { SPASeatSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import type { SPAConfigSnapshot, SPAUnitConfig } from '../../../services/spaService';
import { UnitCcgCard } from '../../common/UnitCcgCard';
import { computeUnitDps } from '../../common/FleetDockCard';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';

type UnitLibraryFilter = 'all' | 'combat' | 'harvesters' | 'command' | 'disabled';

export interface PracticeUnitLibraryPanelProps {
  config: SPAConfigSnapshot;
  /** Optional full admin unit map (including disabled units) when inside Admin Practice Lab */
  allUnits?: Record<string, SPAUnitConfig> | null;
  /** Currently piloted/selected unit class (if known) */
  activeUnitClass?: string | null;
  /** Whether current player is room Host */
  isHost?: boolean;
  /** Connected Guest in Seat 2 (if any) */
  guestSeat?: SPASeatSnapshot | null;
  /** Pilot this ship solo immediately in Practice Mode */
  onPilotSoloUnit: (unitClass: string, resumeAfter?: boolean) => void;
  /** Spawn a hostile wave of this ship immediately in Practice Mode (Host only) */
  onSpawnEnemyUnit?: (unitClass: string, count: number) => void;
  /** Host only: assign/force this ship onto Seat 2 (Guest) */
  onSetGuestUnit?: (unitClass: string) => void;
  /** Admin Lab only: open this hull directly inside the Unit Config editor tab */
  onEditUnitConfig?: (unitClass: string) => void;
  /** Active sandbox author label when Practice room is running a sandbox overlay */
  sandboxAuthorUsername?: string | null;
}

export const PracticeUnitLibraryPanel: React.FC<PracticeUnitLibraryPanelProps> = ({
  config,
  allUnits,
  activeUnitClass = null,
  isHost = true,
  guestSeat = null,
  onPilotSoloUnit,
  onSpawnEnemyUnit,
  onSetGuestUnit,
  onEditUnitConfig,
  sandboxAuthorUsername = null,
}) => {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<UnitLibraryFilter>('all');
  const [selectedClass, setSelectedClass] = useState<string>(activeUnitClass ?? '');

  const unitList = useMemo<SPAUnitConfig[]>(() => {
    const source = allUnits ?? config.units ?? {};
    return Object.values(source)
      .filter((u) => {
        if (!allUnits && !u.isEnabled) return false;
        // Exclude stationary non-flagship base structures unless admin explicitly viewing command/all
        if (u.isBase && u.unitClass !== 'flagship' && !allUnits) return false;
        return true;
      })
      .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName));
  }, [allUnits, config.units]);

  const counts = useMemo(() => {
    let combat = 0;
    let harvesters = 0;
    let command = 0;
    let disabled = 0;
    for (const u of unitList) {
      if (!u.isEnabled) disabled++;
      if (u.isBase || u.isCommandShip) command++;
      else if (u.isHarvester) harvesters++;
      else combat++;
    }
    return { all: unitList.length, combat, harvesters, command, disabled };
  }, [unitList]);

  const filteredUnits = useMemo(() => {
    const q = search.trim().toLowerCase();
    return unitList.filter((u) => {
      if (filter === 'combat' && (u.isHarvester || u.isBase || u.isCommandShip)) return false;
      if (filter === 'harvesters' && !u.isHarvester) return false;
      if (filter === 'command' && !u.isBase && !u.isCommandShip) return false;
      if (filter === 'disabled' && u.isEnabled) return false;
      if (!q) return true;
      return (
        u.unitClass.toLowerCase().includes(q) ||
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.projType || '').toLowerCase().includes(q)
      );
    });
  }, [unitList, filter, search]);

  const selectedUnit = useMemo(() => {
    const source = allUnits ?? config.units ?? {};
    if (selectedClass && source[selectedClass]) return source[selectedClass];
    return filteredUnits[0] ?? unitList[0] ?? null;
  }, [allUnits, config.units, selectedClass, filteredUnits, unitList]);

  const selectedDps = selectedUnit ? Math.round(computeUnitDps(selectedUnit)) : 0;
  const selectedPlayable = Boolean(selectedUnit && selectedUnit.isEnabled && !selectedUnit.isBase);

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Top Filter & Selected Unit Action Ribbon */}
      <div className="shrink-0 px-3 py-2.5 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.92)] flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Search Input */}
          <div className="relative flex items-center w-52">
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--spa-text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter hull chassis..."
              aria-label="Filter Unit Library"
              className="spa-input-deck h-8 w-full pl-8 pr-7 font-mono text-xs"
            />
            {search && (
              <button
                type="button"
                aria-label="Clear filter"
                onClick={() => setSearch('')}
                className="absolute right-2 size-4 flex items-center justify-center text-[var(--spa-text-muted)] hover:text-white cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          {/* Role Filter Pills */}
          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: 'All', count: counts.all, tone: 'cyan' },
                { id: 'combat', label: 'Combat', count: counts.combat, tone: 'amber' },
                { id: 'harvesters', label: 'Harv', count: counts.harvesters, tone: 'emerald' },
                { id: 'command', label: 'Cmd', count: counts.command, tone: 'amber' },
                ...(allUnits
                  ? [{ id: 'disabled' as const, label: 'Off', count: counts.disabled, tone: 'danger' as const }]
                  : []),
              ] as const
            ).map((pill) => {
              const active = filter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilter(pill.id)}
                  className={cn(
                    'h-8 px-2.5 spa-chamfer-sm border font-mono text-[10px] font-bold uppercase tracking-wider inline-flex items-center gap-1.5 spa-snap cursor-pointer',
                    active
                      ? pill.tone === 'cyan'
                        ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan)]'
                        : pill.tone === 'emerald'
                        ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]'
                        : pill.tone === 'danger'
                        ? 'bg-[var(--spa-danger-dim)] border-[var(--spa-danger)] text-[var(--spa-danger)]'
                        : 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  <span>{pill.label}</span>
                  <span className="text-[9px] opacity-80 spa-tabular">{pill.count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Hull Quick Actions */}
        {selectedUnit && (
          <div className="flex flex-wrap items-center gap-1.5">
            {sandboxAuthorUsername && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/70 bg-amber-950/75 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-200">
                <FlaskConical className="size-2.5 text-amber-300" />
                <span>SANDBOX: @{sandboxAuthorUsername}</span>
              </span>
            )}
            <TelemetryWell
              compact
              tone="cyan"
              contentClassName="px-2.5 py-1 flex items-center gap-2 font-mono text-[10px]"
            >
              <span className="font-display font-bold uppercase text-white truncate max-w-[140px]">
                {selectedUnit.displayName || selectedUnit.unitClass}
              </span>
              <span className="text-[var(--spa-cyan)]">SHD {Math.round(selectedUnit.shieldBase)}</span>
              <span className="text-[var(--spa-emerald)]">HULL {Math.round(selectedUnit.hullBase)}</span>
              {selectedDps > 0 && (
                <span className="text-[var(--spa-amber-hot)]">{selectedDps} DPS</span>
              )}
            </TelemetryWell>

            <ChamferButton
              type="button"
              variant="primary"
              size="xs"
              disabled={!selectedPlayable}
              onClick={() => onPilotSoloUnit(selectedUnit.unitClass, true)}
              className="h-7 w-fit"
            >
              <Crosshair className="size-3" />
              <span>Pilot Solo &amp; Go</span>
            </ChamferButton>

            {isHost && guestSeat && onSetGuestUnit && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                disabled={!selectedPlayable}
                onClick={() => onSetGuestUnit(selectedUnit.unitClass)}
                className="h-7 w-fit"
                title={`Assign ship to Guest (${guestSeat.username || `Player #${guestSeat.playerId}`})`}
              >
                <Users className="size-3 text-[var(--spa-emerald)]" />
                <span>Set Guest Ship</span>
              </ChamferButton>
            )}

            {onSpawnEnemyUnit && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                disabled={!selectedPlayable}
                onClick={() => onSpawnEnemyUnit(selectedUnit.unitClass, 3)}
                className="h-7 w-fit"
              >
                <Swords className="size-3 text-[var(--spa-amber-hot)]" />
                <span>Spawn 3× Hostile</span>
              </ChamferButton>
            )}

            {onEditUnitConfig && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={() => onEditUnitConfig(selectedUnit.unitClass)}
                className="h-7 w-fit"
              >
                <SlidersHorizontal className="size-3 text-[var(--spa-cyan)]" />
                <span>Configure Unit</span>
              </ChamferButton>
            )}
          </div>
        )}
      </div>

      {/* 2:3 Collector Card Grid */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3">
          {filteredUnits.length === 0 ? (
            <TacticalFrame variant="well" chamfer="sm" contentClassName="py-12 text-center">
              <div className="font-mono text-xs uppercase tracking-wider text-[var(--spa-text-muted)]">
                No hull chassis match the current filter.
              </div>
            </TacticalFrame>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
              {filteredUnits.map((u) => {
                const isSelected = selectedUnit?.unitClass === u.unitClass;
                const isCurrent = activeUnitClass === u.unitClass;
                const canTest = u.isEnabled && !u.isBase;
                return (
                  <UnitCcgCard
                    key={u.unitClass}
                    unit={u}
                    selected={isSelected}
                    isCurrent={isCurrent}
                    muted={!u.isEnabled}
                    compact
                    onClick={() => setSelectedClass(u.unitClass)}
                    footerAction={
                      <div
                        className="flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={!canTest}
                          onClick={() => {
                            setSelectedClass(u.unitClass);
                            onPilotSoloUnit(u.unitClass, false);
                          }}
                          className="flex-1 h-6 px-1.5 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] hover:bg-[var(--spa-amber)] hover:text-[#05070d] text-[var(--spa-amber-hot)] font-mono text-[9px] font-extrabold uppercase tracking-wider disabled:opacity-35 cursor-pointer spa-snap"
                        >
                          Pilot
                        </button>
                        {isHost && guestSeat && onSetGuestUnit && (
                          <button
                            type="button"
                            disabled={!canTest}
                            onClick={() => {
                              setSelectedClass(u.unitClass);
                              onSetGuestUnit(u.unitClass);
                            }}
                            className="h-6 px-1.5 w-fit spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-emerald)]/70 hover:bg-[var(--spa-emerald)] hover:text-[#05070d] text-[var(--spa-emerald)] font-mono text-[9px] font-extrabold uppercase tracking-wider disabled:opacity-35 cursor-pointer spa-snap shrink-0"
                            title={`Set Guest Ship (${guestSeat.username || `Player #${guestSeat.playerId}`})`}
                          >
                            Guest
                          </button>
                        )}
                        {onSpawnEnemyUnit && (
                          <button
                            type="button"
                            disabled={!canTest}
                            onClick={() => {
                              setSelectedClass(u.unitClass);
                              onSpawnEnemyUnit(u.unitClass, 3);
                            }}
                            className="h-6 px-1.5 spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] hover:bg-[var(--spa-cyan)] hover:text-[#05070d] text-[var(--spa-cyan)] font-mono text-[9px] font-extrabold uppercase tracking-wider disabled:opacity-35 cursor-pointer spa-snap"
                            title="Spawn 3 hostile units"
                          >
                            +3 AI
                          </button>
                        )}
                        {onEditUnitConfig && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedClass(u.unitClass);
                              onEditUnitConfig(u.unitClass);
                            }}
                            className="size-6 spa-icon-bezel-btn text-[var(--spa-text-secondary)] hover:text-[var(--spa-amber-hot)] cursor-pointer shrink-0"
                            title="Configure Unit Stats"
                            aria-label={`Configure ${u.displayName || u.unitClass}`}
                          >
                            <SlidersHorizontal className="size-3" />
                          </button>
                        )}
                      </div>
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      </ScrollArea>
    </div>
  );
};
