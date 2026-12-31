// src/components/admin/campaign/FloatingDialogueWriter.tsx
// Non-blocking, draggable, resizable, collapsible Dialogue Writer wrapping FloatingWindow.
// Supports Beat-by-Beat and Script Stream modes with live keystroke sync to the 16:9 stage.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CutsceneBeat,
  CutsceneBottomDeck,
  CutsceneSpeechBubble,
  CutsceneStageCue,
  NarrativeCharacter,
} from '../../../services/campaignService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { getFactionTheme } from '@/utils/factionStyles';
import { FloatingWindow } from '../../common/FloatingWindow';
import { DeckButton, TacticalAudioStrip } from '../ui';

export interface DialogueWriterWindowState {
  x: number | null;
  y: number | null;
  width: number;
  height: number;
  collapsed: boolean;
}

export const DEFAULT_DIALOGUE_WRITER_STATE: DialogueWriterWindowState = {
  x: null,
  y: null,
  width: 440,
  height: 350,
  collapsed: false,
};

export interface FloatingDialogueWriterProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  windowState: DialogueWriterWindowState;
  onWindowStateChange: (patch: Partial<DialogueWriterWindowState>) => void;
  beats: CutsceneBeat[];
  selectedBeatIdx: number;
  selectedBubble?: CutsceneSpeechBubble | null;
  onSelectBeat: (idx: number) => void;
  characters: NarrativeCharacter[];
  onUpdateBeat: (idx: number, patch: Partial<CutsceneBeat>) => void;
  onUpdateBubble?: (
    beatIdx: number,
    bubbleId: string,
    patch: Partial<CutsceneSpeechBubble>
  ) => void;
  onUpdateBottomDeck?: (beatIdx: number, deck: CutsceneBottomDeck | undefined) => void;
  onAddNextBeat: () => void;
  onPickVoiceClip: (idx: number) => void;
  focusNonce?: number;
}

type WriterMode = 'beat' | 'stream';

export const FloatingDialogueWriter: React.FC<FloatingDialogueWriterProps> = ({
  isOpen,
  onClose,
  boundsRef,
  windowState,
  onWindowStateChange,
  beats,
  selectedBeatIdx,
  selectedBubble = null,
  onSelectBeat,
  characters,
  onUpdateBeat,
  onUpdateBubble,
  onUpdateBottomDeck,
  onAddNextBeat,
  onPickVoiceClip,
  focusNonce = 0,
}) => {
  const [mode, setMode] = useState<WriterMode>('beat');
  const beatTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const streamBlockRefs = useRef<Record<number, HTMLDivElement | null>>({});

  const charById = useMemo(() => {
    const map = new Map<number, NarrativeCharacter>();
    for (const c of characters) map.set(c.id, c);
    return map;
  }, [characters]);

  const activeBeat = beats[selectedBeatIdx] ?? null;

  // Focus textarea when user clicks the stage dialogue box or adds a beat
  useEffect(() => {
    if (!isOpen || windowState.collapsed || focusNonce === 0) return;
    if (mode === 'beat') {
      const raf = window.requestAnimationFrame(() => {
        beatTextareaRef.current?.focus();
      });
      return () => window.cancelAnimationFrame(raf);
    }
    const block = streamBlockRefs.current[selectedBeatIdx];
    block?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return undefined;
  }, [isOpen, windowState.collapsed, focusNonce, mode, selectedBeatIdx]);

  const activeSide: 'left' | 'right' = activeBeat?.activeSide === 'right' ? 'right' : 'left';
  const leftChar = activeBeat?.leftCharacterId
    ? charById.get(activeBeat.leftCharacterId) ?? null
    : null;
  const rightChar = activeBeat?.rightCharacterId
    ? charById.get(activeBeat.rightCharacterId) ?? null
    : null;
  const activeSpeaker = activeSide === 'right' ? rightChar || leftChar : leftChar || rightChar;
  const activeTheme = getFactionTheme(activeSpeaker?.frameStyle);
  const activeExpression =
    activeSide === 'right'
      ? activeBeat?.rightExpression || 'neutral'
      : activeBeat?.leftExpression || 'neutral';
  const activeCue = (activeBeat?.stageCueJson || {}) as CutsceneStageCue;

  const setActiveExpression = (beatIdx: number, side: 'left' | 'right', tag: string) => {
    if (side === 'right') {
      onUpdateBeat(beatIdx, { rightExpression: tag });
    } else {
      onUpdateBeat(beatIdx, { leftExpression: tag });
    }
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      onAddNextBeat();
    }
  };

  const positionProp =
    windowState.x !== null && windowState.y !== null
      ? { x: windowState.x, y: windowState.y }
      : null;

  const headerModeToggle = (
    <div
      className="inline-flex items-center border border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] p-0.5 mr-1"
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setMode('beat')}
        className={cn(
          'h-5 px-2 font-mono text-[9px] font-bold uppercase tracking-wider spa-snap cursor-pointer',
          mode === 'beat'
            ? 'bg-[var(--spa-cyan)] text-[#06070a]'
            : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
        )}
      >
        Beat
      </button>
      <button
        type="button"
        onClick={() => setMode('stream')}
        className={cn(
          'h-5 px-2 font-mono text-[9px] font-bold uppercase tracking-wider spa-snap cursor-pointer',
          mode === 'stream'
            ? 'bg-[var(--spa-amber)] text-[#06070a]'
            : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
        )}
      >
        Stream
      </button>
    </div>
  );

  const footerNode = (
    <div className="flex items-center justify-between gap-2">
      {mode === 'beat' ? (
        <div className="inline-flex items-center gap-1">
          <DeckButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={selectedBeatIdx <= 0}
            onClick={() => onSelectBeat(Math.max(0, selectedBeatIdx - 1))}
          >
            <ChevronLeft className="size-3" />
            <span>Prev</span>
          </DeckButton>
          <span className="px-1.5 font-mono text-[10px] font-bold text-[var(--spa-text-secondary)] spa-tabular">
            {beats.length > 0 ? `${selectedBeatIdx + 1} / ${beats.length}` : '0 / 0'}
          </span>
          <DeckButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={selectedBeatIdx >= beats.length - 1}
            onClick={() => onSelectBeat(Math.min(beats.length - 1, selectedBeatIdx + 1))}
          >
            <span>Next</span>
            <ChevronRight className="size-3" />
          </DeckButton>
        </div>
      ) : (
        <span className="font-mono text-[10px] text-[var(--spa-text-secondary)] spa-tabular">
          {beats.length} beat{beats.length === 1 ? '' : 's'} · click block to stage
        </span>
      )}

      <DeckButton
        type="button"
        size="sm"
        variant="emerald"
        onClick={onAddNextBeat}
        title="Add next beat with flipped speaker (Ctrl+Enter)"
      >
        <Plus className="size-3" />
        <span>Next Beat (Ctrl+↵)</span>
      </DeckButton>
    </div>
  );

  return (
    <FloatingWindow
      title="Dialogue Writer"
      badge={
        activeBeat ? (
          <span className="px-1.5 py-0.5 bg-[var(--spa-cyan-dim)] border border-[var(--spa-cyan)] text-[var(--spa-cyan)] font-mono text-[9px] font-bold uppercase spa-tabular">
            #{selectedBeatIdx + 1}
          </span>
        ) : undefined
      }
      headerActions={headerModeToggle}
      accentColor={activeTheme.accentHex}
      isOpen={isOpen}
      onClose={onClose}
      boundsRef={boundsRef}
      defaultAnchor="bottom-right"
      defaultOffset={{ x: 18, y: 18 }}
      zIndex={45}
      collapsible
      collapsed={windowState.collapsed}
      onCollapsedChange={(collapsed) => onWindowStateChange({ collapsed })}
      resizable
      minWidth={360}
      minHeight={260}
      maxWidth={820}
      maxHeight={720}
      position={positionProp}
      onPositionChange={(pos) => onWindowStateChange({ x: pos.x, y: pos.y })}
      size={{ width: windowState.width, height: windowState.height }}
      onSizeChange={(sz) => onWindowStateChange({ width: sz.width, height: sz.height })}
      footer={footerNode}
    >
      {!activeBeat ? (
        <div className="p-4 text-center text-xs font-mono text-[var(--spa-text-secondary)]">
          No beats yet. Click <span className="text-[var(--spa-emerald)] font-bold">+ Next Beat</span> to start writing.
        </div>
      ) : mode === 'beat' ? (
        <div className="p-3 flex flex-col gap-2.5 h-full">
          {/* Slim Inline Toolbar: Speaker/Side Toggle + Active Speaker Name */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] p-0.5 w-fit">
              <button
                type="button"
                onClick={() => onUpdateBeat(selectedBeatIdx, { activeSide: 'left' })}
                className={cn(
                  'h-6 px-2 font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer',
                  activeSide === 'left'
                    ? 'bg-[var(--spa-emerald)] text-[#06070a]'
                    : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                Left Speaks
              </button>
              <button
                type="button"
                onClick={() => onUpdateBeat(selectedBeatIdx, { activeSide: 'right' })}
                className={cn(
                  'h-6 px-2 font-mono text-[10px] font-bold uppercase spa-snap cursor-pointer',
                  activeSide === 'right'
                    ? 'bg-[var(--spa-cyan)] text-[#06070a]'
                    : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                Right Speaks
              </button>
            </div>

            <div className="inline-flex items-center gap-1.5 min-w-0">
              <span
                className="size-2 shrink-0"
                style={{ backgroundColor: activeTheme.accentHex }}
              />
              <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                {activeSpeaker?.name || 'Unassigned Speaker'}
              </span>
            </div>
          </div>

          {/* Mini Expression Strip for Active Speaker */}
          {activeSpeaker && (activeSpeaker.expressions || []).length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(activeSpeaker.expressions || []).map((ex) => {
                const selected =
                  ex.expressionTag.toLowerCase().trim() === activeExpression.toLowerCase().trim();
                const thumbUrl = resolveNarrativeMediaUrl(ex.spritePath);
                return (
                  <button
                    key={ex.id || ex.expressionTag}
                    type="button"
                    onClick={() => setActiveExpression(selectedBeatIdx, activeSide, ex.expressionTag)}
                    title={`Set ${activeSpeaker.name} expression to "${ex.expressionTag}"`}
                    className={cn(
                      'shrink-0 flex items-center gap-1.5 pl-1 pr-2 py-0.5 rounded-none border spa-snap cursor-pointer',
                      selected
                        ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
                    )}
                  >
                    <div className="w-6 h-7 bg-[#06070a] overflow-hidden shrink-0 flex items-end justify-center">
                      {thumbUrl ? (
                        <img
                          src={thumbUrl}
                          alt={ex.expressionTag}
                          className="w-full h-full object-contain object-bottom"
                          draggable={false}
                        />
                      ) : null}
                    </div>
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider">
                      {ex.expressionTag}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Roomy Live-Synced Dialogue / Bubble / Bottom-Deck Input */}
          {selectedBubble && onUpdateBubble ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1 bg-amber-500/15 border border-amber-400/50 font-mono text-[10px] text-amber-200">
              <span className="font-bold uppercase truncate">
                Editing Speech Bubble
                {selectedBubble.speaker_label ? ` · ${selectedBubble.speaker_label}` : ''}
              </span>
              <span className="uppercase text-[9px] text-amber-300/80 shrink-0">
                {selectedBubble.style}
              </span>
            </div>
          ) : activeBeat.bottom_deck &&
            activeBeat.bottom_deck.mode !== 'hidden' &&
            onUpdateBottomDeck ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1 bg-emerald-500/15 border border-emerald-400/50 font-mono text-[10px] text-emerald-200">
              <span className="font-bold uppercase truncate">
                Editing Bottom Deck · {activeBeat.bottom_deck.mode}
              </span>
              {activeBeat.bottom_deck.header && (
                <span className="text-[9px] text-emerald-300/80 truncate">
                  {activeBeat.bottom_deck.header}
                </span>
              )}
            </div>
          ) : null}

          <Textarea
            ref={beatTextareaRef}
            value={
              selectedBubble && onUpdateBubble
                ? selectedBubble.text
                : activeBeat.bottom_deck &&
                  activeBeat.bottom_deck.mode !== 'hidden' &&
                  onUpdateBottomDeck
                ? activeBeat.bottom_deck.body ?? ''
                : activeBeat.dialogueText
            }
            onChange={(e) => {
              const nextVal = e.target.value;
              if (selectedBubble && onUpdateBubble) {
                onUpdateBubble(selectedBeatIdx, selectedBubble.id, { text: nextVal });
              } else if (
                activeBeat.bottom_deck &&
                activeBeat.bottom_deck.mode !== 'hidden' &&
                onUpdateBottomDeck
              ) {
                onUpdateBottomDeck(selectedBeatIdx, {
                  ...activeBeat.bottom_deck,
                  body: nextVal,
                });
              } else {
                onUpdateBeat(selectedBeatIdx, { dialogueText: nextVal });
              }
            }}
            onKeyDown={handleTextareaKeyDown}
            placeholder={
              selectedBubble
                ? 'Write speech bubble text... (Ctrl+Enter for next beat)'
                : 'Write dialogue line... (Ctrl+Enter for next beat)'
            }
            className="flex-1 min-h-[96px] rounded-none border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] bg-[var(--spa-bg-obsidian)] text-xs sm:text-[13px] leading-relaxed text-[var(--spa-text-primary)] select-text resize-none"
          />

          {/* Compact Voice Clip Slot */}
          <div className="flex items-center gap-1.5">
            <DeckButton
              type="button"
              size="sm"
              variant="magenta"
              onClick={() => onPickVoiceClip(selectedBeatIdx)}
              title="Choose voice clip from Media Library"
              className="shrink-0"
            >
              <Volume2 className="size-3" />
              <span>Voice</span>
            </DeckButton>

            {activeBeat.audioPath ? (
              <div className="flex-1 min-w-0 flex items-center gap-1">
                <TacticalAudioStrip
                  src={activeBeat.audioPath}
                  compact
                  showRadioToggle
                  showVolume={false}
                  defaultRadioFilter={Boolean(activeCue.radioFilter)}
                  className="flex-1 min-w-0 p-1"
                />
                <button
                  type="button"
                  onClick={() => onUpdateBeat(selectedBeatIdx, { audioPath: '' })}
                  title="Clear voice clip"
                  aria-label="Clear voice clip"
                  className="size-7 shrink-0 inline-flex items-center justify-center border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-danger)] hover:text-[var(--spa-danger)] cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              </div>
            ) : (
              <span className="text-[10px] font-mono text-[var(--spa-text-muted)] truncate">
                No voice clip assigned
              </span>
            )}
          </div>
        </div>
      ) : (
        /* Script Stream Mode */
        <div className="p-2.5 flex flex-col gap-2">
          {beats.map((b, idx) => {
            const isSelected = idx === selectedBeatIdx;
            const side: 'left' | 'right' = b.activeSide === 'right' ? 'right' : 'left';
            const lChar = b.leftCharacterId ? charById.get(b.leftCharacterId) ?? null : null;
            const rChar = b.rightCharacterId ? charById.get(b.rightCharacterId) ?? null : null;
            const speaker = side === 'right' ? rChar || lChar : lChar || rChar;
            const theme = getFactionTheme(speaker?.frameStyle);
            const exprTag = side === 'right' ? b.rightExpression || 'neutral' : b.leftExpression || 'neutral';

            return (
              <div
                key={b.id > 0 ? `stream-${b.id}` : `stream-new-${idx}`}
                ref={(el) => {
                  streamBlockRefs.current[idx] = el;
                }}
                onClick={() => onSelectBeat(idx)}
                className={cn(
                  'p-2 rounded-none border-2 flex flex-col gap-1.5 spa-snap cursor-pointer',
                  isSelected
                    ? 'border-[var(--spa-cyan)] bg-[var(--spa-surface-bulkhead)]'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={cn(
                        'px-1.5 py-0.5 font-mono text-[9px] font-bold spa-tabular',
                        isSelected
                          ? 'bg-[var(--spa-cyan)] text-[#06070a]'
                          : 'bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-secondary)]'
                      )}
                    >
                      #{idx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectBeat(idx);
                        onUpdateBeat(idx, { activeSide: side === 'left' ? 'right' : 'left' });
                      }}
                      title="Flip active speaker side"
                      className={cn(
                        'px-1 py-0.5 font-mono text-[9px] font-bold uppercase border cursor-pointer',
                        side === 'left'
                          ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                          : 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                      )}
                    >
                      {side === 'left' ? 'L' : 'R'}
                    </button>
                    <span
                      className="size-2 shrink-0"
                      style={{ backgroundColor: theme.accentHex }}
                    />
                    <span className="font-display text-[11px] font-bold uppercase text-[var(--spa-text-primary)] truncate">
                      {speaker?.name || 'Unassigned'}
                    </span>
                    <span className="font-mono text-[9px] text-[var(--spa-text-secondary)] uppercase">
                      [{exprTag}]
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectBeat(idx);
                      onPickVoiceClip(idx);
                    }}
                    title={b.audioPath ? `Voice: ${b.audioPath}` : 'Assign voice clip'}
                    className={cn(
                      'inline-flex items-center gap-1 px-1.5 py-0.5 font-mono text-[9px] border cursor-pointer',
                      b.audioPath
                        ? 'border-[var(--spa-magenta)] bg-[var(--spa-magenta-dim)] text-[var(--spa-magenta)]'
                        : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
                    )}
                  >
                    <Volume2 className="size-2.5" />
                    <span>{b.audioPath ? 'VO' : '+VO'}</span>
                  </button>
                </div>

                {/* Inline Mini Expression Row for Selected Stream Block */}
                {isSelected && speaker && (speaker.expressions || []).length > 0 && (
                  <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                    {(speaker.expressions || []).map((ex) => {
                      const active =
                        ex.expressionTag.toLowerCase().trim() === exprTag.toLowerCase().trim();
                      return (
                        <button
                          key={ex.id || ex.expressionTag}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveExpression(idx, side, ex.expressionTag);
                          }}
                          className={cn(
                            'px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase border cursor-pointer shrink-0',
                            active
                              ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan)] text-[#06070a]'
                              : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                          )}
                        >
                          {ex.expressionTag}
                        </button>
                      );
                    })}
                  </div>
                )}

                <Textarea
                  rows={2}
                  value={b.dialogueText}
                  onFocus={() => onSelectBeat(idx)}
                  onChange={(e) => onUpdateBeat(idx, { dialogueText: e.target.value })}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder="Dialogue text..."
                  className="min-h-[50px] rounded-none border border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] bg-[var(--spa-bg-obsidian)] text-xs leading-snug text-[var(--spa-text-primary)] select-text resize-y"
                />
              </div>
            );
          })}
        </div>
      )}
    </FloatingWindow>
  );
};
