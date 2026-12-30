// src/components/admin/campaign/cutsceneSequencer/CutsceneRosterRail.tsx
// Collapsible left cutscenes roster rail with New cutscene trigger.
import React from 'react';
import { Plus } from 'lucide-react';
import { Cutscene } from '../../../../services/campaignService';
import { cn } from '@/lib/utils';
import { DeckButton } from '../../ui';

export interface CutsceneRosterRailProps {
  cutscenes: Cutscene[];
  selectedId: number;
  onSelect: (id: number) => void;
  onNew: () => void;
}

export const CutsceneRosterRail: React.FC<CutsceneRosterRailProps> = ({
  cutscenes,
  selectedId,
  onSelect,
  onNew,
}) => {
  return (
    <aside className="w-[190px] shrink-0 min-h-0 bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-2.5 flex flex-col gap-2 overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-1 border-b-2 border-[var(--spa-border-dim)] pb-2">
        <h3 className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] truncate">
          Cutscenes ({cutscenes.length})
        </h3>
        <DeckButton
          type="button"
          size="sm"
          variant="emerald"
          onClick={onNew}
          title="Create new cutscene"
        >
          <Plus className="size-3" />
          <span>New</span>
        </DeckButton>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 flex flex-col gap-1.5 menu-scroll">
        {cutscenes.map((cs) => (
          <button
            key={cs.id}
            type="button"
            onClick={() => onSelect(cs.id)}
            className={cn(
              'p-2 rounded-none border-2 text-left spa-snap cursor-pointer',
              cs.id === selectedId
                ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] border-l-4'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
            )}
          >
            <div className="font-display text-[11px] font-bold uppercase text-[var(--spa-text-primary)] truncate">
              {cs.title}
            </div>
            <div className="text-[9px] font-mono text-[var(--spa-text-secondary)] truncate mt-0.5 spa-tabular">
              {cs.slug} · {cs.beats.length}b
            </div>
          </button>
        ))}
      </div>
    </aside>
  );
};
