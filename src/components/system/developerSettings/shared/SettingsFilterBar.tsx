// src/components/system/developerSettings/shared/SettingsFilterBar.tsx
import React from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { DeckButton } from '@/components/shared/deckUi';

export interface SettingsFilterBarProps {
  filterQuery: string;
  onFilterChange: (next: string) => void;
  visibleCardCount: number;
  totalCardCount?: number;
}

export const SettingsFilterBar: React.FC<SettingsFilterBarProps> = ({
  filterQuery,
  onFilterChange,
  visibleCardCount,
  totalCardCount = 6,
}) => {
  const normalizedFilter = filterQuery.trim().toLowerCase();

  return (
    <div className="relative z-10 shrink-0 px-6 py-2.5 bg-[var(--spa-surface-bulkhead)] border-b-2 border-[var(--spa-border-dim)] flex flex-wrap items-center justify-between gap-3">
      <div className="relative flex-1 max-w-md min-w-[220px]">
        <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <Input
          type="text"
          value={filterQuery}
          onChange={(e) => onFilterChange(e.target.value)}
          placeholder="Filter settings (bloom, uplink, palette, delay, radar, particles...)"
          aria-label="Filter developer settings"
          className="h-8 pl-8 pr-7 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs font-mono text-[var(--spa-text-primary)]"
        />
        {filterQuery && (
          <button
            type="button"
            onClick={() => onFilterChange('')}
            aria-label="Clear settings filter"
            className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 font-mono text-[10px] uppercase">
        <span className="px-2 py-0.5 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] tabular-nums">
          {visibleCardCount} / {totalCardCount} SECTIONS
        </span>
        {normalizedFilter && (
          <DeckButton
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onFilterChange('')}
          >
            <X className="size-3" />
            <span>CLEAR</span>
          </DeckButton>
        )}
      </div>
    </div>
  );
};
