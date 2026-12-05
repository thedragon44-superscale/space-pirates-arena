// src/components/mapBuilder/blueprints/BlueprintLibraryModal.tsx
import React, { useMemo, useState } from 'react';
import { Copy, Layers, Plus, Search, Trash2, X } from 'lucide-react';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  EnvObjectType,
} from '../../../services/envService';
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
  loading: boolean;
  onSelect: (bp: EnvBlueprint) => void;
  onDuplicate: (bp: EnvBlueprint) => void;
  onDelete: (bp: EnvBlueprint) => void;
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
  loading,
  onSelect,
  onDuplicate,
  onDelete,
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
      if (q && !b.name.toLowerCase().includes(q)) return false;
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
      <DialogContent className="sm:max-w-4xl h-[78vh] flex flex-col border-sky-400/40 bg-[#070c18] p-0 gap-0 overflow-hidden select-none">
        {/* Header */}
        <DialogHeader className="shrink-0 px-5 py-3.5 bg-[#040814]/95 border-b border-white/[0.08] pr-12">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-9 rounded-none bg-sky-500/15 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
                <Layers className="size-4" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="font-display text-lg font-bold uppercase tracking-[0.08em] text-white leading-none truncate">
                  Saved Object Blueprints
                </DialogTitle>
                <DialogDescription className="text-[11px] font-mono text-slate-400 mt-1">
                  {editableBlueprints.length} blueprint{editableBlueprints.length === 1 ? '' : 's'} in PostgreSQL
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex items-center w-52">
                <Search className="pointer-events-none absolute left-2.5 size-3.5 text-slate-500" />
                <Input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search blueprints..."
                  aria-label="Search saved blueprints"
                  className="h-8 pl-8 pr-7 bg-[#040814] border-white/12 focus-visible:border-sky-400/70 font-mono text-xs text-slate-100"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery('')}
                    className="absolute right-2 size-4 flex items-center justify-center text-slate-500 hover:text-slate-200 cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </div>

              <Button
                type="button"
                size="sm"
                onClick={onOpenNewPicker}
                className="h-8 px-3 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-bold uppercase tracking-[0.09em] cursor-pointer shrink-0"
              >
                <Plus className="size-3.5" />
                <span>New Blueprint</span>
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Archetype Filter Bar */}
        <div className="shrink-0 px-5 py-2.5 border-b border-white/[0.08] bg-[#050914]">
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
              className="h-6 px-2.5 text-[10px] font-mono font-bold uppercase bg-white/[0.04] border border-white/[0.08] text-slate-400 hover:text-slate-100 data-[pressed]:bg-sky-400 data-[pressed]:border-sky-400 data-[pressed]:text-slate-950 cursor-pointer"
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
                  className="h-6 px-2.5 text-[10px] font-mono font-bold bg-white/[0.04] border border-white/[0.08] text-slate-400 hover:text-slate-100 data-[pressed]:bg-sky-400 data-[pressed]:border-sky-400 data-[pressed]:text-slate-950 cursor-pointer"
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
              <div className="py-16 flex items-center justify-center text-xs font-mono text-slate-500">
                Loading saved blueprints...
              </div>
            ) : filtered.length === 0 ? (
              <div className="py-16 flex flex-col items-center justify-center gap-3 text-center text-xs font-mono text-slate-500">
                <span>No saved blueprints match this filter.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onOpenNewPicker}
                  className="bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-amber-300 font-mono text-xs cursor-pointer"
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

                  return (
                    <div
                      key={bp.blueprintId}
                      onClick={() => onSelect(bp)}
                      className={cn(
                        'p-3.5 rounded-none border cursor-pointer transition-colors flex flex-col justify-between gap-2.5',
                        isSelected
                          ? 'bg-sky-500/14 border-sky-400/75 shadow-[0_0_18px_rgba(56,189,248,0.16)]'
                          : 'bg-[#050a16]/90 border-white/[0.1] hover:border-white/25 hover:bg-[#081022]'
                      )}
                      style={{ borderLeftColor: meta.color, borderLeftWidth: 3 }}
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="font-semibold text-sm text-slate-100 leading-tight truncate">
                            {bp.name}
                          </div>
                          <Badge
                            variant="outline"
                            className="h-4 px-1.5 py-0 text-[9px] font-mono bg-white/[0.04] border-white/12 text-slate-400 shrink-0 tabular-nums"
                          >
                            #{bp.blueprintId}
                          </Badge>
                        </div>
                        <span
                          className="inline-block mt-1 text-[10px] font-mono font-bold uppercase tracking-wide"
                          style={{ color: meta.color }}
                        >
                          {meta.label}
                        </span>

                        <div className="text-[10px] font-mono text-slate-400 flex flex-wrap gap-x-2 gap-y-0.5 mt-2 tabular-nums">
                          <span>{bp.components.length} parts</span>
                          {nodeCount > 0 && <span className="text-sky-300">· {nodeCount} nodes</span>}
                          {bp.orbitingChildren.length > 0 && (
                            <span className="text-amber-300">
                              · {bp.orbitingChildren.length} moon
                              {bp.orbitingChildren.length === 1 ? '' : 's'}
                            </span>
                          )}
                          <span>· R:{Math.round(bp.boundingRadius)}</span>
                        </div>
                      </div>

                      <div
                        className="flex items-center gap-1.5 pt-2 border-t border-white/[0.08]"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => onSelect(bp)}
                          className="flex-1 bg-sky-500/15 hover:bg-sky-500/28 border-sky-400/35 text-[10px] font-mono text-sky-200 font-semibold cursor-pointer"
                        >
                          Open
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => onDuplicate(bp)}
                          className="flex-1 bg-white/[0.05] hover:bg-white/[0.12] border-white/12 text-[10px] font-mono text-slate-300 font-semibold cursor-pointer"
                        >
                          <Copy className="size-2.5" />
                          <span>Copy</span>
                        </Button>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="outline"
                                onClick={() => onDelete(bp)}
                                aria-label={`Delete ${bp.name}`}
                                className="bg-rose-500/12 hover:bg-rose-500/28 border-rose-400/30 text-rose-300 cursor-pointer"
                              />
                            }
                          >
                            <Trash2 className="size-3" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Delete Blueprint
                          </TooltipContent>
                        </Tooltip>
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
