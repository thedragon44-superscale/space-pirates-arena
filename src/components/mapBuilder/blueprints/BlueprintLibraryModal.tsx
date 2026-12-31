// src/components/mapBuilder/blueprints/BlueprintLibraryModal.tsx
import React, { useMemo, useState } from 'react';
import { Copy, Globe, Layers, Lock, Plus, Rocket, Search, Trash2, X } from 'lucide-react';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  EnvObjectType,
} from '../../../services/envService';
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
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface BlueprintLibraryModalProps {
  isOpen: boolean;
  blueprints: EnvBlueprint[];
  activeBlueprintId: number | null;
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
  onSelect: (bp: EnvBlueprint) => void;
  onDuplicate: (bp: EnvBlueprint) => void;
  onCloneToDraft: (bp: EnvBlueprint) => void;
  onToggleSandbox: (bp: EnvBlueprint, active: boolean) => void;
  onDelete: (bp: EnvBlueprint) => void;
  onToggleUniversal?: (bp: EnvBlueprint, nextUniversal: boolean) => void;
  onOpenNewPicker: () => void;
  onClose: () => void;
}

const ALL_TYPES: EnvObjectType[] = [
  'asteroid_cluster',
  'asteroid_belt',
  'nebula_field',
  'singularity_rift',
  'mineral_planetoid',
  'major_world',
  'gas_giant',
  'moon',
  'comet',
];

export const BlueprintLibraryModal: React.FC<BlueprintLibraryModalProps> = ({
  isOpen,
  blueprints,
  activeBlueprintId,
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
  onSelect,
  onDuplicate,
  onCloneToDraft,
  onToggleSandbox,
  onDelete,
  onToggleUniversal,
  onOpenNewPicker,
  onClose,
}) => {
  const [filterType, setFilterType] = useState<'all' | EnvObjectType>('all');
  const [query, setQuery] = useState<string>('');

  const editableBlueprints = useMemo(
    () => blueprints.filter((b) => b.objectType !== 'command_base'),
    [blueprints]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return editableBlueprints.filter((b) => {
      if (filterType !== 'all' && b.objectType !== filterType) return false;
      if (
        q &&
        !b.name.toLowerCase().includes(q) &&
        !(b.authorUsername || b.ownerUsername || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [editableBlueprints, filterType, query]);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="sm:max-w-4xl h-[78vh] flex flex-col border-[var(--spa-cyan)]/45 bg-[var(--spa-surface-bulkhead)] p-0 gap-0 overflow-hidden select-none">
        {/* Header */}
        <DialogHeader className="shrink-0 px-5 py-3.5 bg-[var(--spa-surface-well)] border-b border-[var(--spa-border-dim)] pr-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-9 rounded-none bg-[var(--spa-cyan)]/15 border border-[var(--spa-cyan)]/45 text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                <Layers className="size-4" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="font-display text-lg font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] leading-none truncate">
                  Saved Object Blueprints
                </DialogTitle>
                <DialogDescription className="text-[11px] font-mono text-[var(--spa-text-secondary)] mt-1">
                  {editableBlueprints.length} blueprint{editableBlueprints.length === 1 ? '' : 's'} in PostgreSQL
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
                  placeholder="Search blueprints..."
                  aria-label="Search saved blueprints"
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
                onClick={onOpenNewPicker}
                className="h-8 rounded-none px-3 bg-[var(--spa-amber)] hover:bg-[var(--spa-amber-hot)] text-slate-950 font-display text-xs font-bold uppercase tracking-[0.1em] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
              >
                <Plus className="size-3.5" />
                <span>New Blueprint</span>
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Editor-Local Lane Scope & Archetype Filter Bar */}
        <div className="shrink-0 px-5 py-2.5 border-b border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)]/70 flex flex-col gap-1.5">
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
          <ToggleGroup
            multiple={false}
            value={[filterType]}
            onValueChange={(next) => {
              if (next.length === 0) return;
              setFilterType(next[0] as 'all' | EnvObjectType);
            }}
            className="flex flex-wrap gap-1"
          >
            <ToggleGroupItem
              value="all"
              className="h-6 rounded-none px-2.5 text-[10px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] data-[pressed]:bg-[var(--spa-cyan)] data-[pressed]:border-[var(--spa-cyan)] data-[pressed]:text-slate-950 transition-colors duration-75 ease-linear cursor-pointer"
            >
              All ({editableBlueprints.length})
            </ToggleGroupItem>
            {ALL_TYPES.map((t) => {
              const meta = ENV_OBJECT_TYPE_META[t];
              const count = editableBlueprints.filter((b) => b.objectType === t).length;
              return (
                <ToggleGroupItem
                  key={t}
                  value={t}
                  className="h-6 rounded-none px-2.5 text-[10px] font-mono font-bold bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] data-[pressed]:bg-[var(--spa-cyan)] data-[pressed]:border-[var(--spa-cyan)] data-[pressed]:text-slate-950 transition-colors duration-75 ease-linear cursor-pointer"
                >
                  {meta.short}
                  {count > 0 ? ` (${count})` : ''}
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </div>

        {/* Blueprint Cards Grid */}
        <ScrollArea className="flex-1 min-h-0">
          <div className="p-5">
            {loading ? (
              <div className="py-16 flex items-center justify-center text-xs font-mono text-[var(--spa-text-muted)]">
                Loading saved blueprints...
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-center text-xs font-mono text-[var(--spa-text-muted)]">
                <span>No saved blueprints match this filter.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onOpenNewPicker}
                  className="rounded-none bg-[var(--spa-amber)]/15 hover:bg-[var(--spa-amber)]/25 border-[var(--spa-amber)]/45 text-[var(--spa-amber)] font-mono text-xs transition-colors duration-75 ease-linear cursor-pointer"
                >
                  <Plus className="size-3.5" />
                  <span>Create New Celestial Blueprint</span>
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {filtered.map((bp) => {
                  const isSelected = activeBlueprintId !== null && bp.blueprintId === activeBlueprintId;
                  const meta = ENV_OBJECT_TYPE_META[bp.objectType];
                  const nodeCount = bp.components.filter((c) => c.is_node).length;
                  const isPub = bp.isPublished !== undefined ? bp.isPublished : bp.isUniversal !== false;
                  const ownerId = bp.authorId ?? bp.ownerPlayerId;
                  const isMine = ownerId != null && ownerId === currentPlayerId;
                  const canDelete = isAdmin || (!isPub && isMine);
                  const authorLabel = bp.authorUsername || bp.ownerUsername || '';

                  return (
                    <div
                      key={bp.blueprintId}
                      onClick={() => onSelect(bp)}
                      className={cn(
                        'p-3.5 rounded-none border cursor-pointer transition-colors duration-75 ease-linear flex flex-col justify-between gap-2.5',
                        isSelected
                          ? 'bg-[var(--spa-cyan)]/14 border-[var(--spa-cyan)]/75 shadow-[0_0_18px_rgba(34,211,238,0.16)]'
                          : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] hover:bg-[var(--spa-surface-smoked-hover)]'
                      )}
                      style={{ borderLeftColor: meta.color, borderLeftWidth: 3 }}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-sm text-[var(--spa-text-primary)] leading-tight truncate">
                            {bp.name}
                          </div>
                          <Badge
                            variant="outline"
                            className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] shrink-0 tabular-nums"
                          >
                            #{bp.blueprintId}
                          </Badge>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          <span
                            className="text-[10px] font-mono font-bold uppercase tracking-wide"
                            style={{ color: meta.color }}
                          >
                            {meta.label}
                          </span>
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
                            <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                              @{authorLabel}
                            </span>
                          )}
                        </div>

                        <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] flex flex-wrap gap-x-2 gap-y-0.5 mt-2 tabular-nums">
                          <span>{bp.components.length} parts</span>
                          {nodeCount > 0 && <span className="text-[var(--spa-cyan)]">· {nodeCount} nodes</span>}
                          {bp.orbitingChildren.length > 0 && (
                            <span className="text-[var(--spa-amber)]">
                              · {bp.orbitingChildren.length} moon
                              {bp.orbitingChildren.length === 1 ? '' : 's'}
                            </span>
                          )}
                          <span>· R:{Math.round(bp.boundingRadius)}</span>
                        </div>
                      </div>

                      <div
                        className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[var(--spa-border-dim)]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => onSelect(bp)}
                          className="flex-1 rounded-none bg-[var(--spa-cyan)]/15 hover:bg-[var(--spa-cyan)]/28 border-[var(--spa-cyan)]/40 text-[10px] font-mono text-[var(--spa-cyan)] font-semibold transition-colors duration-75 ease-linear cursor-pointer"
                        >
                          Open
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => (isPub ? onCloneToDraft(bp) : onDuplicate(bp))}
                          className="flex-1 rounded-none bg-[var(--spa-surface-bulkhead)] hover:bg-[var(--spa-surface-smoked-hover)] border-[var(--spa-border-dim)] text-[10px] font-mono text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] font-semibold transition-colors duration-75 ease-linear cursor-pointer"
                        >
                          <Copy className="size-2.5" />
                          <span>{isPub ? 'Clone Draft' : 'Copy'}</span>
                        </Button>
                        {!isPub && (isAdmin || isMine) && (
                          <label className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-amber-400/40 bg-black/30 font-mono text-[9px] text-amber-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={Boolean(bp.isSandboxActive)}
                              onChange={(e) => onToggleSandbox(bp, e.target.checked)}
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
                                  onClick={() => onToggleUniversal(bp, !isPub)}
                                  aria-label={isPub ? `Deactivate ${bp.name}` : `Publish ${bp.name} Live`}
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
                              {isPub ? 'Deactivate to Drafts' : bp.baseId ? 'Publish & Merge to Live' : 'Publish Live'}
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
                                  onClick={() => onDelete(bp)}
                                  aria-label={`Delete ${bp.name}`}
                                  className="rounded-none bg-[var(--spa-danger)]/12 hover:bg-[var(--spa-danger)]/28 border-[var(--spa-danger)]/35 text-[var(--spa-danger)] transition-colors duration-75 ease-linear cursor-pointer"
                                />
                              }
                            >
                              <Trash2 className="size-3" />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[10px]">
                              Delete Blueprint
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
