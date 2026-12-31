// src/components/mapBuilder/composer/MapLibraryModal.tsx
import React, { useMemo, useState } from 'react';
import { Copy, Globe, Lock, Map as MapIcon, Plus, Rocket, Search, Trash2, X } from 'lucide-react';
import { MapDefinition } from '../../../services/mapService';
import {
  type DevAuthorOption,
  type LaneScope,
  LaneScopeBar,
  type LaneSortBy,
} from '../../shared/deckUi';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { MAP_TYPE_META } from './composerTypes';

export interface MapLibraryModalProps {
  isOpen: boolean;
  maps: MapDefinition[];
  activeMapId: number | null;
  currentPlayerId: number;
  isAdmin: boolean;
  loading: boolean;
  laneScope: LaneScope;
  onLaneScopeChange: (next: LaneScope) => void;
  authorFilter: number | null;
  onAuthorFilterChange: (next: number | null) => void;
  sortBy: LaneSortBy;
  onSortChange: (next: LaneSortBy) => void;
  devAuthors: DevAuthorOption[];
  onSelectMap: (mapId: number) => void;
  onCloneToDraft: (mapId: number) => void;
  onToggleSandbox: (mapId: number, active: boolean) => void;
  onDeleteMap: (mapId: number) => void;
  onToggleUniversal?: (mapId: number, nextUniversal: boolean) => void;
  onOpenNewModal: () => void;
  onClose: () => void;
}

export const MapLibraryModal: React.FC<MapLibraryModalProps> = ({
  isOpen,
  maps,
  activeMapId,
  currentPlayerId,
  isAdmin,
  loading,
  laneScope,
  onLaneScopeChange,
  authorFilter,
  onAuthorFilterChange,
  sortBy,
  onSortChange,
  devAuthors,
  onSelectMap,
  onCloneToDraft,
  onToggleSandbox,
  onDeleteMap,
  onToggleUniversal,
  onOpenNewModal,
  onClose,
}) => {
  const [query, setQuery] = useState<string>('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return maps.filter((m) => {
      if (
        q &&
        !m.name.toLowerCase().includes(q) &&
        !(m.description || '').toLowerCase().includes(q) &&
        !(m.authorUsername || m.ownerUsername || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [maps, query]);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="sm:max-w-4xl h-[76vh] flex flex-col border-[var(--spa-cyan)]/45 bg-[var(--spa-surface-bulkhead)] p-0 gap-0 overflow-hidden select-none">
        {/* Header */}
        <DialogHeader className="shrink-0 px-5 py-3.5 bg-[var(--spa-surface-well)] border-b border-[var(--spa-border-dim)] pr-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-9 rounded-none bg-[var(--spa-cyan)]/15 border border-[var(--spa-cyan)]/45 text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                <MapIcon className="size-4" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="font-display text-lg font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] leading-none truncate">
                  Saved Arena Maps
                </DialogTitle>
                <DialogDescription className="text-[11px] font-mono text-[var(--spa-text-secondary)] mt-1">
                  {maps.length} arena map{maps.length === 1 ? '' : 's'} in PostgreSQL
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex items-center w-52">
                <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--spa-text-muted)]" />
                <Input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search maps..."
                  aria-label="Search saved Arena maps"
                  className="h-8 rounded-none pl-8 pr-7 bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] font-mono text-xs text-[var(--spa-text-primary)]"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery('')}
                    className="absolute right-2 size-4 flex items-center justify-center text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>

              <Button
                type="button"
                size="sm"
                onClick={onOpenNewModal}
                className="h-8 rounded-none px-3 bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hot)] text-slate-950 font-display text-xs font-bold uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
              >
                <Plus className="size-3.5" />
                <span>New Map</span>
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Editor-Local Lane Scope Bar */}
        <div className="shrink-0 px-5 py-2 border-b border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)]/70">
          <LaneScopeBar
            compact
            scope={laneScope}
            onScopeChange={onLaneScopeChange}
            authorFilter={authorFilter}
            onAuthorFilterChange={onAuthorFilterChange}
            sortBy={sortBy}
            onSortChange={onSortChange}
            devAuthors={devAuthors}
            isAdmin={isAdmin}
          />
        </div>

        {/* Map Cards Grid */}
        <ScrollArea className="flex-1 min-h-0">
          <div className="p-5">
            {loading ? (
              <div className="py-16 flex items-center justify-center text-xs font-mono text-[var(--spa-text-muted)]">
                Loading saved maps...
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-center text-xs font-mono text-[var(--spa-text-muted)]">
                <span>No saved maps match this filter.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onOpenNewModal}
                  className="rounded-none bg-[var(--spa-cyan)]/15 hover:bg-[var(--spa-cyan)]/25 border-[var(--spa-cyan)]/45 text-[var(--spa-cyan)] font-mono text-xs transition-colors duration-75 ease-linear cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Create New Map</span>
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filtered.map((m) => {
                  const isSelected = activeMapId !== null && m.id === activeMapId;
                  const meta = MAP_TYPE_META.arena;
                  const isPub = m.isPublished !== undefined ? m.isPublished : m.isUniversal !== false;
                  const ownerId = m.authorId ?? m.ownerPlayerId;
                  const isMine = ownerId != null && ownerId === currentPlayerId;
                  const canDelete = isAdmin || (!isPub && isMine);
                  const authorLabel = m.authorUsername || m.ownerUsername || '';

                  return (
                    <div
                      key={m.id}
                      onClick={() => onSelectMap(m.id)}
                      className={cn(
                        'p-3.5 rounded-none border cursor-pointer transition-colors duration-75 ease-linear flex flex-col justify-between gap-2.5',
                        isSelected
                          ? 'bg-[var(--spa-amber)]/14 border-[var(--spa-amber)]/75 shadow-[0_0_18px_rgba(245,158,11,0.16)]'
                          : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] hover:bg-[var(--spa-surface-smoked-hover)]'
                      )}
                      style={{ borderLeftColor: meta.accent, borderLeftWidth: 3 }}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-sm text-[var(--spa-text-primary)] leading-tight truncate">
                            {m.name}
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Badge
                              variant="outline"
                              className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)]"
                              style={{ color: meta.accent }}
                            >
                              {m.baseCount && m.baseCount > 0 ? `${m.baseCount} BASES` : meta.short}
                            </Badge>
                            <span className="text-[10px] font-mono text-[var(--spa-text-muted)] tabular-nums">
                              #{m.id}
                            </span>
                          </div>
                        </div>
                        <div
                          className="text-[10px] font-mono mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums"
                          style={{ color: meta.accent }}
                        >
                          <Badge
                            variant="outline"
                            className={cn(
                              'h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase gap-1',
                              isPub
                                ? 'bg-[var(--spa-cyan)]/10 border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)]'
                                : 'bg-[var(--spa-amber)]/10 border-[var(--spa-amber)]/40 text-[var(--spa-amber)]'
                            )}
                          >
                            {isPub ? <Globe className="size-2.5" /> : <Lock className="size-2.5" />}
                            <span>{isPub ? 'Live' : isMine ? 'My Draft' : 'Draft'}</span>
                          </Badge>
                          {authorLabel && !isPub && (
                            <span className="text-[var(--spa-text-muted)]">@{authorLabel}</span>
                          )}
                          <span>
                            {Math.round(m.width)}×{Math.round(m.height)}
                          </span>
                          <span className="text-[var(--spa-text-secondary)]">
                            · {m.placementCount ?? 0} object{(m.placementCount ?? 0) === 1 ? '' : 's'}
                          </span>
                        </div>
                        {m.description && (
                          <p className="text-[11px] text-[var(--spa-text-secondary)] mt-1.5 line-clamp-2 leading-snug">
                            {m.description}
                          </p>
                        )}
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--spa-border-dim)]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => onSelectMap(m.id)}
                          className="flex-1 rounded-none bg-[var(--spa-amber)]/15 hover:bg-[var(--spa-amber)]/28 border-[var(--spa-amber)]/40 text-[var(--spa-amber)] font-mono text-[10px] font-semibold transition-colors duration-75 ease-linear cursor-pointer"
                        >
                          Open
                        </Button>
                        {isPub && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  size="xs"
                                  variant="outline"
                                  onClick={() => onCloneToDraft(m.id)}
                                  className="rounded-none bg-[var(--spa-cyan)]/12 hover:bg-[var(--spa-cyan)]/25 border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)] font-mono text-[10px] cursor-pointer"
                                />
                              }
                            >
                              <Copy className="size-3" />
                              <span>Clone</span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[10px]">
                              Clone to My Drafts
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {!isPub && (isAdmin || isMine) && (
                          <label className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-amber-400/40 bg-black/30 font-mono text-[9px] text-amber-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(m.isSandboxActive)}
                              onChange={(e) => onToggleSandbox(m.id, e.target.checked)}
                              className="accent-amber-400 cursor-pointer"
                            />
                            <span>SANDBOX</span>
                          </label>
                        )}
                        {isAdmin && onToggleUniversal && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  size="icon-xs"
                                  variant="outline"
                                  onClick={() => onToggleUniversal(m.id, !isPub)}
                                  aria-label={isPub ? `Deactivate ${m.name}` : `Publish ${m.name} Live`}
                                  className={cn(
                                    'rounded-none transition-colors duration-75 ease-linear cursor-pointer',
                                    isPub
                                      ? 'bg-[var(--spa-surface-bulkhead)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]'
                                      : 'bg-emerald-500/20 hover:bg-emerald-500/35 border-emerald-400/60 text-emerald-200'
                                  )}
                                />
                              }
                            >
                              {isPub ? <Lock className="size-3" /> : <Rocket className="size-3" />}
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[10px]">
                              {isPub ? 'Deactivate to Drafts' : m.baseId ? 'Publish & Merge to Live' : 'Publish Live'}
                            </TooltipContent>
                          </Tooltip>
                        )}
                        {canDelete && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  size="icon-xs"
                                  variant="outline"
                                  onClick={() => onDeleteMap(m.id)}
                                  aria-label={`Delete ${m.name}`}
                                  className="rounded-none bg-[var(--spa-danger)]/12 hover:bg-[var(--spa-danger)]/28 border-[var(--spa-danger)]/35 text-[var(--spa-danger)] transition-colors duration-75 ease-linear cursor-pointer"
                                />
                              }
                            >
                              <Trash2 className="size-3" />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[10px]">
                              Delete Map
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};
