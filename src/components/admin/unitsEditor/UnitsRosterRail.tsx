import React from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import {
  DeckButton,
  DeckIconButton,
  TacticalSelect,
  TacticalSwitch,
} from '@/components/admin/ui';
import type { SPAUnitConfig } from '../../../services/spaService';
import { UnitCcgCard } from '../../common/UnitCcgCard';
import { ConfigHelpTrigger } from '../../common/VariableInfoModal';
import type { RosterFilter, UnitSelectOpt } from './unitsEditorUtils';

export interface UnitsRosterRailProps {
  unitCount: number;
  filteredUnits: SPAUnitConfig[];
  selectedUnitClass: string | null;
  firstNonBaseKey: string | null;
  activeTemplateKey: string;
  templateOptions: readonly UnitSelectOpt[];
  rosterSearch: string;
  rosterFilter: RosterFilter;
  filterCounts: { all: number; combat: number; harvesters: number; disabled: number };
  drafts: Record<string, SPAUnitConfig>;
  busyKey: string | null;
  isEnabledHighlightClass: string;
  onSelectTemplate: (key: string) => void;
  onAddUnit: () => void;
  onRosterSearchChange: (val: string) => void;
  onRosterFilterChange: (filter: RosterFilter) => void;
  onSelectUnit: (unitClass: string) => void;
  onToggleAvailable: (u: SPAUnitConfig, nextEnabled: boolean) => void;
  onRequestDeleteUnit: (u: SPAUnitConfig) => void;
  laneScopeSlot?: React.ReactNode;
  canMutateUnit?: (u: SPAUnitConfig) => boolean;
  addDisabled?: boolean;
  addDisabledReason?: string;
}

export const UnitsRosterRail: React.FC<UnitsRosterRailProps> = ({
  unitCount,
  filteredUnits,
  selectedUnitClass,
  firstNonBaseKey,
  activeTemplateKey,
  templateOptions,
  rosterSearch,
  rosterFilter,
  filterCounts,
  drafts,
  busyKey,
  isEnabledHighlightClass,
  onSelectTemplate,
  onAddUnit,
  onRosterSearchChange,
  onRosterFilterChange,
  onSelectUnit,
  onToggleAvailable,
  onRequestDeleteUnit,
  laneScopeSlot,
  canMutateUnit,
  addDisabled = false,
  addDisabledReason,
}) => {
  return (
    <aside className="w-[300px] xl:w-[360px] shrink-0 border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col min-h-0">
      {/* Pinned Top Controls */}
      <div className="shrink-0 p-2.5 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex flex-col gap-2">
        {laneScopeSlot}
        {/* Add Hull Row */}
        <div className="flex items-center gap-1.5">
          <div className="flex-1 min-w-0">
            <TacticalSelect
              compact
              searchable
              accent="cyan"
              value={activeTemplateKey}
              options={templateOptions}
              onValueChange={onSelectTemplate}
              ariaLabel="Select Hull Template"
              placeholder="Select hull..."
            />
          </div>
          <DeckButton
            size="sm"
            variant="cyan"
            disabled={addDisabled || !activeTemplateKey || busyKey === 'add'}
            title={addDisabled ? addDisabledReason : undefined}
            onClick={onAddUnit}
            className="shrink-0"
          >
            <Plus className="size-3.5" />
            <span>{busyKey === 'add' ? '...' : 'Add'}</span>
          </DeckButton>
        </div>

        {/* Search Input */}
        <div className="relative flex items-center">
          <Search className="pointer-events-none absolute left-2 size-3 text-[var(--spa-text-muted)]" />
          <input
            type="text"
            value={rosterSearch}
            onChange={(e) => onRosterSearchChange(e.target.value)}
            placeholder="Filter roster..."
            aria-label="Filter Arena units roster"
            className="spa-input-deck h-7 w-full pl-7 pr-6 font-mono text-[11px]"
          />
          {rosterSearch && (
            <button
              type="button"
              aria-label="Clear roster filter"
              onClick={() => onRosterSearchChange('')}
              className="absolute right-1.5 size-4 flex items-center justify-center text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
            >
              <X className="size-3" />
            </button>
          )}
        </div>

        {/* Role Filter Pills */}
        <div className="grid grid-cols-4 gap-1">
          {(
            [
              {
                id: 'all',
                label: 'All',
                count: filterCounts.all,
                activeCls: 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#06070a]',
              },
              {
                id: 'combat',
                label: 'Combat',
                count: filterCounts.combat,
                activeCls: 'bg-[var(--spa-amber)] border-[var(--spa-amber)] text-[#06070a]',
              },
              {
                id: 'harvesters',
                label: 'Harv',
                count: filterCounts.harvesters,
                activeCls: 'bg-[var(--spa-emerald)] border-[var(--spa-emerald)] text-[#06070a]',
              },
              {
                id: 'disabled',
                label: 'Off',
                count: filterCounts.disabled,
                activeCls: 'bg-[var(--spa-danger)] border-[var(--spa-danger)] text-[#06070a]',
              },
            ] as const
          ).map((pill) => {
            const active = rosterFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => onRosterFilterChange(pill.id)}
                className={cn(
                  'h-7 px-1 flex items-center justify-center gap-0.5 rounded-none border-2 font-mono text-[9px] font-bold uppercase tracking-tight cursor-pointer spa-snap truncate',
                  active
                    ? pill.activeCls
                    : 'bg-[var(--spa-bg-deck)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                <span className="truncate">{pill.label}</span>
                <span className="text-[8px] opacity-80 spa-tabular">{pill.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable 2-Column Unit Collector Cards */}
      <div className="flex-1 min-h-0 overflow-y-auto p-2.5">
        {filteredUnits.length === 0 ? (
          <div className="py-10 px-3 text-center text-[11px] font-mono text-[var(--spa-text-muted)] bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
            {unitCount === 0
              ? 'No Arena units configured.'
              : 'No Arena units match the current filter.'}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2.5">
            {filteredUnits.map((u) => {
              const isSelected = selectedUnitClass === u.unitClass;
              const isBusy = busyKey === u.unitClass;
              const draft = drafts[u.unitClass] || u;
              const isDirty = Boolean(drafts[u.unitClass]);
              const isFirstNonBase = u.unitClass === firstNonBaseKey;
              const canMutate = canMutateUnit ? canMutateUnit(u) : true;

              return (
                <UnitCcgCard
                  key={u.unitClass}
                  unit={draft}
                  selected={isSelected}
                  muted={!u.isEnabled}
                  isDirty={isDirty}
                  compact
                  onClick={() => onSelectUnit(u.unitClass)}
                  footerAction={
                    !u.isBase ? (
                      <div
                        className="flex items-center justify-between gap-1"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <div
                          data-config-field={isFirstNonBase ? 'units.isEnabled' : undefined}
                          className={cn(
                            'inline-flex items-center gap-1 p-0.5 transition-all',
                            isFirstNonBase && isEnabledHighlightClass
                          )}
                        >
                          {(isFirstNonBase || isSelected) && (
                            <ConfigHelpTrigger fieldKey="units.isEnabled" />
                          )}
                          <Tooltip>
                            <TooltipTrigger render={<span className="inline-flex items-center" />}>
                              <TacticalSwitch
                                size="sm"
                                accent="emerald"
                                checked={u.isEnabled}
                                disabled={isBusy || !canMutate}
                                ariaLabel={`Toggle ${u.displayName || u.unitClass} availability`}
                                onCheckedChange={(checked) => onToggleAvailable(u, checked)}
                              />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="z-[110] font-mono text-[10px]">
                              {!canMutate
                                ? 'Read-only (Clone to My Drafts to edit)'
                                : u.isEnabled
                                  ? 'Available in new rooms'
                                  : 'Disabled in new rooms'}
                            </TooltipContent>
                          </Tooltip>
                        </div>

                        {canMutate && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <DeckIconButton
                                  size="sm"
                                  variant="danger"
                                  disabled={isBusy}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onRequestDeleteUnit(u);
                                  }}
                                  aria-label={`Remove ${u.displayName || u.unitClass}`}
                                />
                              }
                            >
                              <Trash2 className="size-3" />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="z-[110] font-mono text-[10px]">
                              Remove from Arena
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    ) : undefined
                  }
                />
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
