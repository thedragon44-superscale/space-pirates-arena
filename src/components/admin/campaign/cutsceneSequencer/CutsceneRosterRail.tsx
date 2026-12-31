// src/components/admin/campaign/cutsceneSequencer/CutsceneRosterRail.tsx
// Collapsible left cutscenes roster rail with New cutscene trigger and draggable Cast palette for 16:9 stage spawning.
import React, { useState } from 'react';
import { GripVertical, Plus, Users } from 'lucide-react';
import { Cutscene, NarrativeCharacter } from '../../../../services/campaignService';
import { cn } from '@/lib/utils';
import { getFactionTheme, resolvePortraitPath } from '@/utils/factionStyles';
import { DeckButton } from '../../ui';
import { CUTSCENE_ASSET_DND_MIME, CutsceneAssetDragPayload } from './sequencerUtils';

export interface CutsceneRosterRailProps {
  cutscenes: Cutscene[];
  characters?: NarrativeCharacter[];
  selectedId: number;
  onSelect: (id: number) => void;
  onNew: () => void;
  onSpawnCharacterLayer?: (character: NarrativeCharacter) => void;
  headerExtra?: React.ReactNode;
}

export const CutsceneRosterRail: React.FC<CutsceneRosterRailProps> = ({
  cutscenes,
  characters = [],
  selectedId,
  onSelect,
  onNew,
  onSpawnCharacterLayer,
  headerExtra,
}) => {
  const [tab, setTab] = useState<'cutscenes' | 'cast'>('cutscenes');

  const handleCastDragStart = (
    e: React.DragEvent<HTMLDivElement>,
    ch: NarrativeCharacter
  ) => {
    const defaultEmote = ch.expressions?.[0]?.expressionTag || 'neutral';
    const rawSprite =
      ch.expressions?.[0]?.spritePath || ch.portraitBasePath || '';
    const payload: CutsceneAssetDragPayload = {
      kind: 'character',
      pilot_id: String(ch.id),
      emote: defaultEmote,
      asset_url: rawSprite,
      label: ch.name,
    };
    e.dataTransfer.setData(CUTSCENE_ASSET_DND_MIME, JSON.stringify(payload));
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside className="w-[220px] shrink-0 min-h-0 bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-2.5 flex flex-col gap-2 overflow-hidden">
      <div className="shrink-0 flex items-center justify-between gap-1 border-b-2 border-[var(--spa-border-dim)] pb-2">
        <h3 className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] truncate">
          {tab === 'cutscenes' ? `Cutscenes (${cutscenes.length})` : `Cast (${characters.length})`}
        </h3>
        {tab === 'cutscenes' ? (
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
        ) : (
          <span className="font-mono text-[9px] uppercase text-[var(--spa-cyan)]">
            Drag → Stage
          </span>
        )}
      </div>

      {characters.length > 0 && (
        <div
          role="tablist"
          aria-label="Roster Rail Mode"
          className="shrink-0 grid grid-cols-2 gap-1 bg-[#050810] p-0.5 border border-[var(--spa-border-dim)]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cutscenes'}
            onClick={() => setTab('cutscenes')}
            className={cn(
              'py-1 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors',
              tab === 'cutscenes'
                ? 'bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)] border border-[var(--spa-cyan)]/60'
                : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white'
            )}
          >
            Scenes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'cast'}
            onClick={() => setTab('cast')}
            className={cn(
              'py-1 inline-flex items-center justify-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider cursor-pointer transition-colors',
              tab === 'cast'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/60'
                : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-white'
            )}
          >
            <Users className="size-3 shrink-0" />
            <span>Cast</span>
          </button>
        </div>
      )}

      {tab === 'cutscenes' && headerExtra && <div className="shrink-0">{headerExtra}</div>}

      {tab === 'cutscenes' ? (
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
              <div className="flex items-center justify-between gap-1">
                <div className="font-display text-[11px] font-bold uppercase text-[var(--spa-text-primary)] truncate">
                  {cs.title}
                </div>
                {cs.isPublished === false && (
                  <span className="px-1 py-0 text-[8px] font-mono font-bold uppercase bg-amber-500/20 text-amber-200 border border-amber-400/50 shrink-0">
                    {cs.isSandboxActive ? 'SBX' : 'DRF'}
                  </span>
                )}
              </div>
              <div className="text-[9px] font-mono text-[var(--spa-text-secondary)] truncate mt-0.5 spa-tabular">
                {cs.slug} · {cs.beats.length}b{cs.authorUsername ? ` · @${cs.authorUsername}` : ''}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 flex flex-col gap-1.5 menu-scroll">
          {characters.map((ch) => {
            const theme = getFactionTheme(ch.frameStyle);
            const portrait = resolvePortraitPath(ch, ch.expressions?.[0]?.expressionTag);
            return (
              <div
                key={ch.id}
                draggable
                onDragStart={(e) => handleCastDragStart(e, ch)}
                title={`Drag ${ch.name} onto the 16:9 stage to spawn a character layer`}
                className="p-1.5 border-2 border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)] bg-[var(--spa-surface-well)] flex items-center gap-2 cursor-grab active:cursor-grabbing spa-snap"
              >
                <GripVertical className="size-3 text-[var(--spa-text-muted)] shrink-0" />
                <div
                  className="w-8 h-9 shrink-0 bg-[#050811] border overflow-hidden flex items-end justify-center"
                  style={{ borderColor: theme.accentHex }}
                >
                  {portrait ? (
                    <img
                      src={portrait}
                      alt={ch.name}
                      className="w-full h-full object-contain object-bottom pointer-events-none"
                      draggable={false}
                    />
                  ) : (
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] self-center">
                      {ch.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[11px] font-bold uppercase text-[var(--spa-text-primary)] truncate">
                    {ch.name}
                  </div>
                  <div className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                    {ch.expressions?.length || 0} emote{(ch.expressions?.length || 0) === 1 ? '' : 's'}
                  </div>
                </div>
                {onSpawnCharacterLayer && (
                  <button
                    type="button"
                    onClick={() => onSpawnCharacterLayer(ch)}
                    title={`Add ${ch.name} to stage`}
                    className="h-6 w-6 shrink-0 inline-flex items-center justify-center border border-emerald-400/50 bg-emerald-500/15 hover:bg-emerald-500/30 text-emerald-200 cursor-pointer"
                  >
                    <Plus className="size-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
};
