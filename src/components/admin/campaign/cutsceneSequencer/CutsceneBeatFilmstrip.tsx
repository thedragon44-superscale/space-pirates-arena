// src/components/admin/campaign/cutsceneSequencer/CutsceneBeatFilmstrip.tsx
// Collapsible left sub-rail beat filmstrip (188px expanded / 44px tucked) with speaker avatars, L/R badges, audio indicator, and reorder/duplicate/delete footer.
import React from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Plus,
  Volume2,
} from 'lucide-react';
import { CutsceneBeat, NarrativeCharacter } from '../../../../services/campaignService';
import { cn } from '@/lib/utils';
import { getFactionTheme, resolvePortraitPath } from '@/utils/factionStyles';
import { DeckButton, DeckIconButton, InlineConfirmArm } from '../../ui';

export interface CutsceneBeatFilmstripProps {
  beats: CutsceneBeat[];
  selectedBeatIdx: number;
  charById: Map<number, NarrativeCharacter>;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
  onSelectBeat: (idx: number, activeSide: 'left' | 'right') => void;
  onAddBeat: () => void;
  onMoveBeat: (idx: number, dir: -1 | 1) => void;
  onDuplicateBeat: (idx: number) => void;
  onRemoveBeat: (idx: number) => void;
}

export const CutsceneBeatFilmstrip: React.FC<CutsceneBeatFilmstripProps> = ({
  beats,
  selectedBeatIdx,
  charById,
  collapsed = false,
  onToggleCollapsed,
  onSelectBeat,
  onAddBeat,
  onMoveBeat,
  onDuplicateBeat,
  onRemoveBeat,
}) => {
  const selectedBeat = beats[selectedBeatIdx] ?? null;

  if (collapsed) {
    return (
      <section className="w-[44px] shrink-0 min-h-0 border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col items-center overflow-hidden">
        <div className="shrink-0 w-full py-1.5 border-b border-[var(--spa-border-dim)] flex flex-col items-center gap-1">
          {onToggleCollapsed && (
            <DeckIconButton
              type="button"
              size="sm"
              variant="secondary"
              ariaLabel="Expand beat filmstrip"
              title={`Expand Beats (${beats.length})`}
              onClick={onToggleCollapsed}
            >
              <ChevronRight className="size-3.5" />
            </DeckIconButton>
          )}
          <DeckIconButton
            type="button"
            size="sm"
            variant="emerald"
            ariaLabel="Add beat"
            title="Add beat after selected (Ctrl+Enter)"
            onClick={onAddBeat}
          >
            <Plus className="size-3" />
          </DeckIconButton>
        </div>

        <div className="flex-1 min-h-0 w-full overflow-y-auto py-1.5 px-1 flex flex-col items-center gap-1 menu-scroll">
          {beats.map((b, idx) => {
            const active = idx === selectedBeatIdx;
            const side: 'left' | 'right' = b.activeSide === 'right' ? 'right' : 'left';
            return (
              <button
                key={b.id > 0 ? `film-mini-${b.id}` : `film-mini-new-${idx}`}
                type="button"
                onClick={() => onSelectBeat(idx, side)}
                title={`Beat #${idx + 1}: ${b.dialogueText.trim() || '(empty)'}`}
                className={cn(
                  'w-full py-1.5 border font-mono text-[10px] font-bold spa-tabular spa-snap cursor-pointer flex flex-col items-center justify-center',
                  active
                    ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-amber-hot)]'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white'
                )}
              >
                <span>{idx + 1}</span>
              </button>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <section className="w-[188px] shrink-0 min-h-0 border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col overflow-hidden">
      <div className="shrink-0 px-2 py-1.5 border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-1">
        <div className="flex items-center gap-1 min-w-0">
          {onToggleCollapsed && (
            <DeckIconButton
              type="button"
              size="sm"
              variant="secondary"
              ariaLabel="Collapse beat filmstrip"
              title="Tuck beat filmstrip to widen stage"
              onClick={onToggleCollapsed}
            >
              <ChevronLeft className="size-3.5" />
            </DeckIconButton>
          )}
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)] spa-tabular truncate">
            Beats ({beats.length})
          </span>
        </div>
        <DeckButton
          type="button"
          size="sm"
          variant="emerald"
          onClick={onAddBeat}
          title="Add beat after selected (Ctrl+Enter)"
        >
          <Plus className="size-3" />
          <span>Beat</span>
        </DeckButton>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5 menu-scroll">
        {beats.length === 0 ? (
          <div className="p-3 border border-dashed border-[var(--spa-border-dim)] text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
            No beats yet. Click + Beat or Paste Script.
          </div>
        ) : (
          beats.map((b, idx) => {
            const active = idx === selectedBeatIdx;
            const side: 'left' | 'right' = b.activeSide === 'right' ? 'right' : 'left';
            const lChar = b.leftCharacterId ? charById.get(b.leftCharacterId) ?? null : null;
            const rChar = b.rightCharacterId ? charById.get(b.rightCharacterId) ?? null : null;
            const speaker = side === 'right' ? rChar || lChar : lChar || rChar;
            const speakerExpr = side === 'right' ? b.rightExpression : b.leftExpression;
            const avatar = resolvePortraitPath(speaker, speakerExpr);
            const theme = getFactionTheme(speaker?.frameStyle);

            const layerCount = b.layers?.length ?? 0;
            const bubbleCount = b.bubbles?.length ?? 0;
            const deckBadge =
              b.bottom_deck?.mode === 'datadoc'
                ? 'DOC'
                : b.bottom_deck?.mode === 'hidden'
                ? 'HIDE'
                : b.bottom_deck?.mode === 'monologue'
                ? 'MONO'
                : null;
            const previewSnippet =
              (b.bottom_deck && b.bottom_deck.mode !== 'hidden'
                ? b.bottom_deck.body?.trim()
                : '') ||
              b.bubbles?.[0]?.text?.trim() ||
              b.dialogueText.trim();

            return (
              <div
                key={b.id > 0 ? `film-${b.id}` : `film-new-${idx}`}
                role="button"
                tabIndex={0}
                onClick={() => onSelectBeat(idx, side)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectBeat(idx, side);
                  }
                }}
                className={cn(
                  'w-full p-1.5 rounded-none border-2 text-left flex items-center gap-1.5 spa-snap cursor-pointer group',
                  active
                    ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] border-l-4'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                <div
                  className="w-7 h-8 shrink-0 bg-[#06070a] border overflow-hidden flex items-end justify-center"
                  style={{ borderColor: theme.accentHex }}
                >
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={speaker?.name || ''}
                      className="w-full h-full object-contain object-bottom"
                      draggable={false}
                    />
                  ) : (
                    <span className="font-mono text-[9px] text-[var(--spa-text-muted)] self-center">
                      {(speaker?.name || '?').slice(0, 2).toUpperCase()}
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="font-mono text-[9px] font-bold text-[var(--spa-amber-hot)] spa-tabular">
                        #{idx + 1}
                      </span>
                      {layerCount > 0 || bubbleCount > 0 ? (
                        <span className="px-1 py-0 font-mono text-[8px] font-bold uppercase bg-cyan-500/25 text-cyan-200 border border-cyan-400/40 spa-tabular">
                          {layerCount}L·{bubbleCount}B
                        </span>
                      ) : (
                        <span
                          className={cn(
                            'px-1 py-0 font-mono text-[8px] font-bold uppercase',
                            side === 'left'
                              ? 'bg-[var(--spa-emerald)] text-[#06070a]'
                              : 'bg-[var(--spa-cyan)] text-[#06070a]'
                          )}
                        >
                          {side === 'left' ? 'L' : 'R'}
                        </span>
                      )}
                      {deckBadge && (
                        <span className="px-1 py-0 font-mono text-[7px] font-bold uppercase bg-emerald-500/20 text-emerald-200">
                          {deckBadge}
                        </span>
                      )}
                    </div>
                    <div className="inline-flex items-center gap-0.5 shrink-0">
                      {b.audioPath && (
                        <Volume2 className="size-2.5 shrink-0 text-[var(--spa-magenta)]" />
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDuplicateBeat(idx);
                        }}
                        title="Clone Beat (deep-copies layers, bubbles & deck with fresh IDs)"
                        aria-label={`Clone beat ${idx + 1}`}
                        className="p-0.5 text-[var(--spa-text-muted)] hover:text-[var(--spa-cyan)] opacity-75 group-hover:opacity-100 cursor-pointer"
                      >
                        <Copy className="size-2.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                    {previewSnippet || (
                      <span className="italic text-[var(--spa-text-muted)]">(empty)</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Selected Beat Quick Actions Footer */}
      {selectedBeat && (
        <div className="shrink-0 p-2 border-t border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex items-center justify-between gap-1">
          <div className="inline-flex items-center gap-1">
            <DeckIconButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={selectedBeatIdx === 0}
              ariaLabel="Move beat up"
              title="Move Beat Up (Alt+Up)"
              onClick={() => onMoveBeat(selectedBeatIdx, -1)}
            >
              <ArrowUp className="size-3" />
            </DeckIconButton>
            <DeckIconButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={selectedBeatIdx >= beats.length - 1}
              ariaLabel="Move beat down"
              title="Move Beat Down (Alt+Down)"
              onClick={() => onMoveBeat(selectedBeatIdx, 1)}
            >
              <ArrowDown className="size-3" />
            </DeckIconButton>
            <DeckIconButton
              type="button"
              size="sm"
              variant="secondary"
              ariaLabel="Duplicate beat"
              title="Duplicate Beat (Ctrl+D)"
              onClick={() => onDuplicateBeat(selectedBeatIdx)}
            >
              <Copy className="size-3" />
            </DeckIconButton>
          </div>
          <InlineConfirmArm
            iconOnly
            confirmPrompt="DEL?"
            ariaLabel={`Delete beat ${selectedBeatIdx + 1}`}
            onConfirm={() => onRemoveBeat(selectedBeatIdx)}
          />
        </div>
      )}
    </section>
  );
};
