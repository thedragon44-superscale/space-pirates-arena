// src/components/admin/campaign/FloatingDialogueWriter.tsx
// Non-blocking, draggable, resizable, collapsible Dialogue Writer wrapping FloatingWindow.
// Edits selected speech bubble or Beat Bottom Deck (Monologue / Datadoc / Hidden) + voice clip.
import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  MessageSquare,
  Plus,
  Volume2,
  X,
} from 'lucide-react';
import type {
  CutsceneBeat,
  CutsceneBottomDeck,
  CutsceneBottomDeckMode,
  CutsceneSpeechBubble,
  CutsceneStageCue,
} from '../../../services/campaignService';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { FloatingWindow } from '../../common/FloatingWindow';
import { DeckButton, TacticalAudioStrip, TacticalSegmentedControl } from '../ui';
import { BOTTOM_DECK_MODE_OPTIONS } from './cutsceneSequencer/sequencerUtils';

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
  height: 360,
  collapsed: false,
};

export interface FloatingDialogueWriterProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex?: number;
  onFocus?: () => void;
  windowState: DialogueWriterWindowState;
  onWindowStateChange: (patch: Partial<DialogueWriterWindowState>) => void;
  beats: CutsceneBeat[];
  selectedBeatIdx: number;
  selectedBubble?: CutsceneSpeechBubble | null;
  onSelectBeat: (idx: number) => void;
  onUpdateBeat: (idx: number, patch: Partial<CutsceneBeat>) => void;
  onUpdateBubble: (
    beatIdx: number,
    bubbleId: string,
    patch: Partial<CutsceneSpeechBubble>
  ) => void;
  onUpdateBottomDeck: (beatIdx: number, deck: CutsceneBottomDeck) => void;
  onAddNextBeat: () => void;
  onPickVoiceClip: (idx: number) => void;
  focusNonce?: number;
}

type WriterMode = 'beat' | 'stream';

export const FloatingDialogueWriter: React.FC<FloatingDialogueWriterProps> = ({
  isOpen,
  onClose,
  boundsRef,
  zIndex = 44,
  onFocus,
  windowState,
  onWindowStateChange,
  beats,
  selectedBeatIdx,
  selectedBubble = null,
  onSelectBeat,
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

  const activeBeat = beats[selectedBeatIdx] ?? null;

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

  const activeCue = (activeBeat?.stageCueJson || {}) as CutsceneStageCue;
  const activeDeck: CutsceneBottomDeck = activeBeat?.bottom_deck ?? {
    mode: 'hidden',
    header: '',
    body: '',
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
        title="Add next blank beat (Ctrl+Enter)"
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
      accentColor={selectedBubble ? '#fbbf24' : '#34d399'}
      isOpen={isOpen}
      onClose={onClose}
      boundsRef={boundsRef}
      defaultAnchor="bottom-right"
      defaultOffset={{ x: 18, y: 18 }}
      zIndex={zIndex}
      onFocus={onFocus}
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
          {selectedBubble ? (
            <>
              <div className="flex items-center justify-between gap-2 px-2 py-1 bg-amber-500/15 border border-amber-400/50 font-mono text-[10px] text-amber-200">
                <span className="inline-flex items-center gap-1 font-bold uppercase truncate">
                  <MessageSquare className="size-3 shrink-0" />
                  <span>Editing Selected Bubble</span>
                </span>
                <span className="uppercase text-[9px] text-amber-300/80 shrink-0">
                  {selectedBubble.style}
                </span>
              </div>

              <input
                type="text"
                value={selectedBubble.speaker_label || ''}
                onChange={(e) =>
                  onUpdateBubble(selectedBeatIdx, selectedBubble.id, {
                    speaker_label: e.target.value,
                  })
                }
                placeholder="Speaker label (optional)"
                aria-label="Bubble Speaker Label"
                className="spa-input-deck h-7 px-2 font-mono text-[11px]"
              />
            </>
          ) : (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[10px] font-bold uppercase text-emerald-300">
                  Bottom Deck
                </span>
                <TacticalSegmentedControl
                  value={activeDeck.mode}
                  onValueChange={(nextMode: CutsceneBottomDeckMode) =>
                    onUpdateBottomDeck(selectedBeatIdx, {
                      mode: nextMode,
                      header:
                        activeDeck.header ||
                        (nextMode === 'datadoc' ? 'INTERCEPT // LOG 01' : ''),
                      body: activeDeck.body ?? '',
                    })
                  }
                  options={BOTTOM_DECK_MODE_OPTIONS}
                  accent={
                    activeDeck.mode === 'datadoc'
                      ? 'emerald'
                      : activeDeck.mode === 'hidden'
                      ? 'amber'
                      : 'cyan'
                  }
                  size="sm"
                  className="w-fit"
                  ariaLabel="Bottom Deck Mode"
                />
              </div>

              {activeDeck.mode !== 'hidden' && (
                <input
                  type="text"
                  value={activeDeck.header || ''}
                  onChange={(e) =>
                    onUpdateBottomDeck(selectedBeatIdx, {
                      ...activeDeck,
                      header: e.target.value,
                    })
                  }
                  placeholder={
                    activeDeck.mode === 'datadoc'
                      ? 'INTERCEPT // LOG 04'
                      : 'Narration header (optional)'
                  }
                  aria-label="Bottom Deck Header"
                  className="spa-input-deck h-7 px-2 font-mono text-[11px]"
                />
              )}
            </div>
          )}

          <Textarea
            ref={beatTextareaRef}
            value={selectedBubble ? selectedBubble.text : activeDeck.body ?? ''}
            onChange={(e) => {
              const nextVal = e.target.value;
              if (selectedBubble) {
                onUpdateBubble(selectedBeatIdx, selectedBubble.id, { text: nextVal });
              } else {
                onUpdateBottomDeck(selectedBeatIdx, {
                  mode: activeDeck.mode === 'hidden' ? 'monologue' : activeDeck.mode,
                  header: activeDeck.header ?? '',
                  body: nextVal,
                });
              }
            }}
            onKeyDown={handleTextareaKeyDown}
            placeholder={
              selectedBubble
                ? 'Write speech bubble text... (Ctrl+Enter for next beat)'
                : activeDeck.mode === 'datadoc'
                ? 'Write datadoc entry... (Ctrl+Enter for next beat)'
                : 'Write monologue / narration text... (typing switches deck from Hidden to Monologue)'
            }
            className="flex-1 min-h-[108px] rounded-none border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] bg-[var(--spa-bg-obsidian)] text-xs sm:text-[13px] leading-relaxed text-[var(--spa-text-primary)] select-text resize-none"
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
            const deck = b.bottom_deck ?? { mode: 'hidden' as const, header: '', body: '' };
            const bubbleCount = b.bubbles?.length ?? 0;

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
                    <span className="px-1 py-0.5 font-mono text-[8px] font-bold uppercase bg-emerald-500/20 text-emerald-200">
                      {deck.mode}
                    </span>
                    {bubbleCount > 0 && (
                      <span className="px-1 py-0.5 font-mono text-[8px] font-bold uppercase bg-amber-500/20 text-amber-200 spa-tabular">
                        {bubbleCount}B
                      </span>
                    )}
                    {deck.header && (
                      <span className="font-mono text-[10px] text-[var(--spa-text-primary)] truncate">
                        {deck.header}
                      </span>
                    )}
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

                <Textarea
                  rows={2}
                  value={deck.body ?? ''}
                  onFocus={() => onSelectBeat(idx)}
                  onChange={(e) => {
                    const nextBody = e.target.value;
                    onUpdateBottomDeck(idx, {
                      mode: deck.mode === 'hidden' && nextBody.trim() ? 'monologue' : deck.mode,
                      header: deck.header ?? '',
                      body: nextBody,
                    });
                  }}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder="Bottom deck monologue / datadoc text..."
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
