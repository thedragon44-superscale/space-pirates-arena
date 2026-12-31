// src/components/admin/ui/TacticalCombobox.tsx
// Broadcast Deck searchable/creatable combobox replacing all native <datalist> leaks.
// Base UI Popover (z-[110]) with grouped sections, clear button, sprite thumbnail or audio audition.
import React, { useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Play, Plus, Search, Square, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { SkinChrome } from '@/components/ui/tactical/SkinChrome';
import { useAdminAudioStore } from '@/stores/useAdminAudioStore';
import { resolveNarrativeMediaUrl } from '@/utils/mediaUrl';
import type { DeckControlSize } from '@/components/shared/deckUi';

export interface TacticalComboboxOption {
  value: string;
  label: string;
  group?: string;
  badge?: string;
  meta?: string;
  dotColor?: string;
  thumbnailPath?: string;
  audioPath?: string;
  searchText?: string;
  disabled?: boolean;
}

export interface TacticalComboboxProps {
  value: string;
  onChange: (next: string) => void;
  options: ReadonlyArray<TacticalComboboxOption>;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  creatable?: boolean;
  createLabelPrefix?: string;
  allowClear?: boolean;
  size?: DeckControlSize;
  dirty?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
}

export const TacticalCombobox: React.FC<TacticalComboboxProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Select or type...',
  searchPlaceholder = 'Filter options...',
  emptyText = 'No matches',
  creatable = false,
  createLabelPrefix = 'CREATE',
  allowClear = true,
  size = 'sm',
  dirty = false,
  disabled = false,
  ariaLabel,
  className,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const activeSrc = useAdminAudioStore((s) => s.activeSrc);
  const isPlaying = useAdminAudioStore((s) => s.isPlaying);
  const togglePlay = useAdminAudioStore((s) => s.togglePlay);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) ?? null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) return options;
    return options.filter((opt) => {
      const hay = `${opt.value} ${opt.label} ${opt.group ?? ''} ${opt.badge ?? ''} ${opt.meta ?? ''} ${opt.searchText ?? ''}`.toLowerCase();
      return hay.includes(trimmed);
    });
  }, [options, query]);

  const grouped = useMemo(() => {
    const map = new Map<string, TacticalComboboxOption[]>();
    for (const opt of filtered) {
      const key = opt.group || '';
      const arr = map.get(key);
      if (arr) arr.push(opt);
      else map.set(key, [opt]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const trimmedQuery = query.trim();
  const canCreate =
    creatable &&
    trimmedQuery.length > 0 &&
    !options.some((opt) => opt.value.toLowerCase() === trimmedQuery.toLowerCase());

  const selectValue = (next: string) => {
    onChange(next);
    setOpen(false);
    setQuery('');
  };

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        if (disabled) return;
        setOpen(nextOpen);
        if (nextOpen) {
          window.setTimeout(() => searchInputRef.current?.focus(), 20);
        } else {
          setQuery('');
        }
      }}
    >
      <div className={cn('relative flex items-stretch w-full', className)}>
        <PopoverTrigger
          disabled={disabled}
          aria-label={ariaLabel}
          className={cn(
            'spa-select-trigger-skin relative isolate flex-1 min-w-0 flex items-center justify-between gap-1.5 px-3 font-mono text-left cursor-pointer border-0 bg-transparent text-[var(--spa-text-primary)] outline-none focus-visible:ring-1 focus-visible:ring-cyan-400/70 disabled:opacity-45 disabled:cursor-not-allowed',
            size === 'sm' ? 'h-7 text-[11px]' : 'h-8 text-xs',
            dirty && 'shadow-[inset_3px_0_0_var(--spa-amber)]'
          )}
        >
          <SkinChrome
            slot="select-trigger"
            size={size}
            tone={dirty ? 'amber' : 'none'}
            underlay
          />
          <span className="relative z-10 flex items-center gap-1.5 min-w-0 flex-1 truncate">
            {selectedOption?.dotColor && (
              <span
                className="size-2 shrink-0 rounded-none"
                style={{ backgroundColor: selectedOption.dotColor }}
              />
            )}
            <span
              className={cn(
                'truncate',
                !value && 'text-[var(--spa-text-muted)]'
              )}
            >
              {selectedOption ? selectedOption.label : value || placeholder}
            </span>
            {selectedOption?.badge && (
              <span className="px-1 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[9px] font-bold uppercase text-[var(--spa-text-secondary)] shrink-0">
                {selectedOption.badge}
              </span>
            )}
          </span>
          <ChevronDown className="relative z-10 size-3.5 text-[var(--spa-text-muted)] shrink-0" />
        </PopoverTrigger>

        {allowClear && value && !disabled && (
          <button
            type="button"
            aria-label={`Clear ${ariaLabel || 'selection'}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            className={cn(
              'inline-flex items-center justify-center shrink-0 rounded-none border-2 border-l-0 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] hover:border-[var(--spa-danger)] spa-snap cursor-pointer',
              size === 'sm' ? 'h-7 w-7' : 'h-8 w-8'
            )}
          >
            <X className="size-3" />
          </button>
        )}
      </div>

      <PopoverContent
        align="start"
        sideOffset={4}
        className="z-[110] w-[320px] max-w-[90vw] gap-0"
      >
        {/* Search Input */}
        <div className="p-2 border-b border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
          <div className="relative flex items-center">
            <Search className="size-3.5 text-[var(--spa-cyan)] absolute left-2.5 z-10 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filtered.length > 0 && !filtered[0].disabled) {
                    selectValue(filtered[0].value);
                  } else if (canCreate) {
                    selectValue(trimmedQuery);
                  }
                }
              }}
              placeholder={searchPlaceholder}
              className="spa-input-skin w-full h-7 pl-7 pr-2 font-mono text-[11px] text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)] outline-none"
            />
          </div>
        </div>

        {/* Options List */}
        <div className="max-h-64 overflow-y-auto p-1 flex flex-col gap-1">
          {filtered.length === 0 ? (
            <div className="px-2.5 py-4 text-center font-mono text-[10px] uppercase text-[var(--spa-text-muted)]">
              {emptyText}
            </div>
          ) : (
            grouped.map(([groupName, groupOpts]) => (
              <div key={groupName || '__ungrouped__'} className="flex flex-col gap-0.5">
                {groupName && (
                  <div className="px-2 pt-1.5 pb-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
                    [{groupName}]
                  </div>
                )}
                {groupOpts.map((opt) => {
                  const isActive = opt.value === value;
                  const thumbUrl = opt.thumbnailPath
                    ? resolveNarrativeMediaUrl(opt.thumbnailPath)
                    : null;
                  const audioPlayingHere = Boolean(
                    opt.audioPath && activeSrc === opt.audioPath && isPlaying
                  );

                  return (
                    <div
                      key={opt.value}
                      className={cn(
                        'flex items-center gap-1 rounded-none',
                        isActive
                          ? 'bg-[var(--spa-cyan)] text-[#06070a]'
                          : 'hover:bg-[var(--spa-bg-deck)] text-[var(--spa-text-primary)]'
                      )}
                    >
                      <button
                        type="button"
                        disabled={opt.disabled}
                        onClick={() => selectValue(opt.value)}
                        className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 font-mono text-[11px] text-left cursor-pointer disabled:opacity-40"
                      >
                        {thumbUrl && (
                          <img
                            src={thumbUrl}
                            alt=""
                            className="size-6 object-contain bg-[var(--spa-bg-obsidian)] border border-[var(--spa-border-dim)] shrink-0"
                          />
                        )}
                        {opt.dotColor && (
                          <span
                            className="size-2 shrink-0 rounded-none"
                            style={{ backgroundColor: opt.dotColor }}
                          />
                        )}
                        <span className={cn('truncate', isActive && 'font-bold')}>
                          {opt.label}
                        </span>
                        {opt.badge && (
                          <span
                            className={cn(
                              'px-1 text-[9px] font-bold uppercase shrink-0',
                              isActive
                                ? 'bg-[#06070a]/20 text-[#06070a]'
                                : 'bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)]'
                            )}
                          >
                            {opt.badge}
                          </span>
                        )}
                        {opt.meta && (
                          <span
                            className={cn(
                              'ml-auto text-[9px] spa-tabular shrink-0',
                              isActive ? 'text-[#06070a]/80' : 'text-[var(--spa-text-muted)]'
                            )}
                          >
                            {opt.meta}
                          </span>
                        )}
                        {isActive && <Check className="size-3.5 shrink-0" />}
                      </button>

                      {opt.audioPath && (
                        <button
                          type="button"
                          aria-label={audioPlayingHere ? 'Stop preview' : 'Preview audio'}
                          onClick={(e) => {
                            e.stopPropagation();
                            togglePlay(opt.audioPath!);
                          }}
                          className={cn(
                            'inline-flex h-6 w-6 mr-1 items-center justify-center rounded-none border shrink-0 cursor-pointer spa-snap',
                            audioPlayingHere
                              ? 'border-[#06070a] bg-[var(--spa-amber)] text-[#06070a]'
                              : isActive
                              ? 'border-[#06070a]/40 bg-[#06070a]/15 text-[#06070a]'
                              : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan)] hover:text-[#06070a]'
                          )}
                        >
                          {audioPlayingHere ? (
                            <Square className="size-2.5" />
                          ) : (
                            <Play className="size-2.5" />
                          )}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            ))
          )}
        </div>

        {/* Creatable Footer */}
        {canCreate && (
          <div className="p-1.5 border-t-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
            <button
              type="button"
              onClick={() => selectValue(trimmedQuery)}
              className="w-full h-7 px-2 flex items-center gap-1.5 rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] hover:bg-[var(--spa-amber)] text-[var(--spa-amber-hot)] hover:text-[#06070a] font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer"
            >
              <Plus className="size-3 shrink-0" />
              <span className="truncate">
                {createLabelPrefix} &quot;{trimmedQuery}&quot;
              </span>
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
};
