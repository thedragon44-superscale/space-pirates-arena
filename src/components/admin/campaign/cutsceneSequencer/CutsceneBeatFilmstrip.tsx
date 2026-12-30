// src/components/admin/campaign/cutsceneSequencer/CutsceneBeatFilmstrip.tsx
// 220px left sub-rail beat filmstrip with speaker avatars, L/R badges, audio indicator, and reorder/duplicate/delete footer.
import React from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Volume2 } from 'lucide-react';
import { CutsceneBeat, NarrativeCharacter } from '../../../../services/campaignService';
import { cn } from '@/lib/utils';
import { getFactionTheme, resolvePortraitPath } from '@/utils/factionStyles';
import { DeckButton, DeckIconButton, InlineConfirmArm } from '../../ui';

export interface CutsceneBeatFilmstripProps {
  beats: CutsceneBeat[];
  selectedBeatIdx: number;
  charById: Map<number, NarrativeCharacter>;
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
  onSelectBeat,
  onAddBeat,
  onMoveBeat,
  onDuplicateBeat,
  onRemoveBeat,
}) => {
  const selectedBeat = beats[selectedBeatIdx] ?? null;

  return (
    <section className="w-[220px] shrink-0 min-h-0 border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col overflow-hidden">
      <div className="shrink-0 px-2.5 py-2 border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-1">
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)] spa-tabular">
          Beats ({beats.length})
        </span>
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

            return (
              <button
                key={b.id > 0 ? `film-${b.id}` : `film-new-${idx}`}
                type="button"
                onClick={() => onSelectBeat(idx, side)}
                className={cn(
                  'w-full p-1.5 rounded-none border-2 text-left flex items-center gap-2 spa-snap cursor-pointer',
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
                      <span className="font-mono text-[9px] text-[var(--spa-text-primary)] truncate">
                        {speaker?.name || 'None'}
                      </span>
                    </div>
                    {b.audioPath && (
                      <Volume2 className="size-2.5 shrink-0 text-[var(--spa-magenta)]" />
                    )}
                  </div>
                  <div className="text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                    {b.dialogueText.trim() || (
                      <span className="italic text-[var(--spa-text-muted)]">(empty)</span>
                    )}
                  </div>
                </div>
              </button>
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
