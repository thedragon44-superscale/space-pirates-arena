// src/components/admin/campaign/cutsceneSequencer/CutsceneStageZone.tsx
// 16:9 Live Stage zone: CutsceneStageCanvas, direct drag/wheel sprite framing, Flip/Aura overlays, and inline preview header.
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { FlipHorizontal2, Plus, Square, Volume2, VolumeX } from 'lucide-react';
import { narrativeAudio } from '../../../../audio/narrativeAudio';
import { useSettingsStore } from '../../../../config/settingsStore';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneStageCue,
  NarrativeCharacter,
  SpriteFraming,
} from '../../../../services/campaignService';
import { cn } from '@/lib/utils';
import { CutsceneStageCanvas } from '../../../campaign/FullStageCutsceneOverlay';
import { getFactionTheme } from '@/utils/factionStyles';
import { DeckButton } from '../../ui';
import { getAuraStyle } from './sequencerUtils';

export interface CutsceneStageZoneProps {
  draft: Cutscene;
  selectedBeat: CutsceneBeat | null;
  selectedBeatIdx: number;
  characters: NarrativeCharacter[];
  leftChar: NarrativeCharacter | null;
  rightChar: NarrativeCharacter | null;
  isPlayingPreview: boolean;
  revealedCount: number;
  previewTypingDone: boolean;
  previewShaking: boolean;
  onPreviewAdvance: () => void;
  onStopPreview: () => void;
  onOpenDialogueWriter: () => void;
  onAddBeat: () => void;
  onSelectAuraSide: (side: 'left' | 'right') => void;
  getEffectiveFraming: (beat: CutsceneBeat, side: 'left' | 'right') => SpriteFraming;
  onUpdateBeatFraming: (beatIdx: number, side: 'left' | 'right', framing: SpriteFraming) => void;
  onToggleBeatFlip: (beatIdx: number, side: 'left' | 'right') => void;
  onCycleBeatAura: (beatIdx: number, side: 'left' | 'right') => void;
}

export const CutsceneStageZone: React.FC<CutsceneStageZoneProps> = ({
  draft,
  selectedBeat,
  selectedBeatIdx,
  characters,
  leftChar,
  rightChar,
  isPlayingPreview,
  revealedCount,
  previewTypingDone,
  previewShaking,
  onPreviewAdvance,
  onStopPreview,
  onOpenDialogueWriter,
  onAddBeat,
  onSelectAuraSide,
  getEffectiveFraming,
  onUpdateBeatFraming,
  onToggleBeatFlip,
  onCycleBeatAura,
}) => {
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const setSetting = useSettingsStore((s) => s.setSetting);

  // Smooth live drag preview without flooding undo stack
  const [dragFramingPreview, setDragFramingPreview] = useState<{
    beatIdx: number;
    side: 'left' | 'right';
    framing: SpriteFraming;
  } | null>(null);

  // Direct Manipulation: Drag sprite on 16:9 stage to update offsetX / offsetY
  const handleStageSpritePointerDown = useCallback(
    (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !selectedBeat) return;
      e.preventDefault();
      e.stopPropagation();

      onSelectAuraSide(side);
      const startFraming = getEffectiveFraming(selectedBeat, side);
      const startX = e.clientX;
      const startY = e.clientY;
      const slotRect = e.currentTarget.getBoundingClientRect();
      const refW = Math.max(80, slotRect.width);
      const refH = Math.max(80, slotRect.height);

      let latestFraming: SpriteFraming = startFraming;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dxPct = ((ev.clientX - startX) / refW) * 100;
        const dyPct = ((ev.clientY - startY) / refH) * 100;
        if (Math.abs(ev.clientX - startX) > 2 || Math.abs(ev.clientY - startY) > 2) {
          moved = true;
        }
        latestFraming = {
          ...startFraming,
          offsetX: Math.round(Math.max(-100, Math.min(100, startFraming.offsetX + dxPct))),
          offsetY: Math.round(Math.max(-100, Math.min(100, startFraming.offsetY + dyPct))),
        };
        setDragFramingPreview({
          beatIdx: selectedBeatIdx,
          side,
          framing: latestFraming,
        });
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('pointercancel', onUp);
        setDragFramingPreview(null);
        if (moved) {
          onUpdateBeatFraming(selectedBeatIdx, side, latestFraming);
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
    },
    [selectedBeat, selectedBeatIdx, onSelectAuraSide, getEffectiveFraming, onUpdateBeatFraming]
  );

  // Direct Manipulation: Mouse-wheel over sprite adjusts scale (0.5 - 3.0)
  const handleStageSpriteWheel = useCallback(
    (side: 'left' | 'right', e: React.WheelEvent<HTMLDivElement>) => {
      if (!selectedBeat) return;
      e.preventDefault();
      e.stopPropagation();
      const current = getEffectiveFraming(selectedBeat, side);
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      const nextScale = Number(Math.max(0.5, Math.min(3.0, current.scale + delta)).toFixed(2));
      if (nextScale !== current.scale) {
        onUpdateBeatFraming(selectedBeatIdx, side, { ...current, scale: nextScale });
      }
    },
    [selectedBeat, selectedBeatIdx, getEffectiveFraming, onUpdateBeatFraming]
  );

  // Apply live drag preview framing to the rendered stage beat
  const stageBeat = useMemo<CutsceneBeat | null>(() => {
    if (!selectedBeat) return null;
    if (!dragFramingPreview || dragFramingPreview.beatIdx !== selectedBeatIdx) {
      return selectedBeat;
    }
    const cue = (selectedBeat.stageCueJson || {}) as CutsceneStageCue;
    const key = dragFramingPreview.side === 'left' ? 'leftFraming' : 'rightFraming';
    return {
      ...selectedBeat,
      stageCueJson: {
        ...cue,
        [key]: dragFramingPreview.framing,
      },
    };
  }, [selectedBeat, selectedBeatIdx, dragFramingPreview]);

  const selectedCue = (selectedBeat?.stageCueJson || {}) as CutsceneStageCue;

  const renderStageSpriteOverlay = (side: 'left' | 'right') => {
    if (!selectedBeat) return null;
    const ch = side === 'left' ? leftChar : rightChar;
    if (!ch) return null;
    const theme = getFactionTheme(ch.frameStyle);
    const framing = getEffectiveFraming(selectedBeat, side);
    const aura = getAuraStyle(selectedCue, side);
    const auraColor = aura.color || theme.accentHex;
    return (
      <div className="inline-flex items-center gap-1 px-1 py-0.5 bg-[#060912]/88 border border-white/15 backdrop-blur-xs shadow-md">
        <button
          type="button"
          onClick={() => onToggleBeatFlip(selectedBeatIdx, side)}
          title={`Flip ${side} sprite horizontally`}
          className={cn(
            'inline-flex items-center gap-0.5 h-5 px-1.5 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
            framing.flipX
              ? 'bg-[var(--spa-cyan)] text-[#06070a]'
              : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.14]'
          )}
        >
          <FlipHorizontal2 className="size-2.5" />
          <span>Flip</span>
        </button>
        <button
          type="button"
          onClick={() => {
            onSelectAuraSide(side);
            onCycleBeatAura(selectedBeatIdx, side);
          }}
          title="Cycle Silhouette Outline / Aura mode"
          className={cn(
            'inline-flex items-center gap-1 h-5 px-1.5 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
            aura.mode !== 'none'
              ? 'bg-[var(--spa-amber)] text-[#06070a]'
              : 'bg-white/[0.06] text-slate-200 hover:bg-white/[0.14]'
          )}
        >
          <span
            className="size-2 shrink-0 border border-black/40"
            style={{ backgroundColor: auraColor }}
          />
          <span>{aura.mode === 'none' ? 'Aura: Off' : aura.mode}</span>
        </button>
      </div>
    );
  };

  return (
    <section className="flex-1 min-w-0 min-h-0 flex flex-col items-center justify-center p-3 bg-[#04060c] overflow-hidden gap-2">
      <div
        ref={stageBoxRef}
        className={cn(
          'w-full max-w-[880px] aspect-video max-h-[calc(100%-26px)] border-2 shadow-[0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden bg-[#050811]',
          isPlayingPreview
            ? 'border-[var(--spa-emerald)]'
            : 'border-[var(--spa-border-bright)]'
        )}
      >
        {stageBeat ? (
          <CutsceneStageCanvas
            cutscene={draft}
            beat={stageBeat}
            beatIdx={selectedBeatIdx}
            totalBeats={draft.beats.length}
            characters={characters}
            embedded
            previewPlaying={isPlayingPreview}
            revealedCount={isPlayingPreview ? revealedCount : undefined}
            isTypingDone={isPlayingPreview ? previewTypingDone : true}
            shaking={isPlayingPreview ? previewShaking : false}
            audioMuted={audioMuted}
            onStageClick={isPlayingPreview ? onPreviewAdvance : undefined}
            onDialogueClick={isPlayingPreview ? undefined : onOpenDialogueWriter}
            onSpritePointerDown={isPlayingPreview ? undefined : handleStageSpritePointerDown}
            onSpriteWheel={isPlayingPreview ? undefined : handleStageSpriteWheel}
            renderSpriteOverlay={isPlayingPreview ? undefined : renderStageSpriteOverlay}
            headerSlot={
              isPlayingPreview ? (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="relative z-30 px-3 py-1.5 flex items-center justify-between gap-2 bg-gradient-to-b from-[#03060f]/90 to-transparent"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 bg-[var(--spa-emerald)] text-[#06070a] font-mono text-[9px] font-bold uppercase tracking-wider shrink-0">
                      LIVE PREVIEW
                    </span>
                    <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-200/90 spa-tabular truncate">
                      Beat {selectedBeatIdx + 1} / {draft.beats.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const nextMuted = !audioMuted;
                        setSetting('audioMuted', nextMuted);
                        if (nextMuted) narrativeAudio.stop();
                      }}
                      title={audioMuted ? 'Unmute preview audio' : 'Mute preview audio'}
                      aria-label={audioMuted ? 'Unmute preview audio' : 'Mute preview audio'}
                      className={cn(
                        'h-6 w-6 inline-flex items-center justify-center border cursor-pointer spa-snap',
                        audioMuted
                          ? 'bg-rose-500/20 border-rose-400/60 text-rose-200'
                          : 'bg-black/50 border-white/20 text-slate-200 hover:border-cyan-400'
                      )}
                    >
                      {audioMuted ? (
                        <VolumeX className="size-3" />
                      ) : (
                        <Volume2 className="size-3" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={onStopPreview}
                      className="h-6 px-2 inline-flex items-center gap-1 border border-rose-400/60 bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap"
                    >
                      <Square className="size-2.5" />
                      <span>Stop (ESC)</span>
                    </button>
                  </div>
                </div>
              ) : undefined
            }
            className="w-full h-full"
          />
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-xs font-mono text-[var(--spa-text-secondary)]">
            <span>No beat selected.</span>
            <DeckButton type="button" size="sm" variant="emerald" onClick={onAddBeat}>
              <Plus className="size-3" />
              <span>Add First Beat</span>
            </DeckButton>
          </div>
        )}
      </div>

      <div className="shrink-0 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] font-mono text-[var(--spa-text-muted)]">
        {isPlayingPreview ? (
          <>
            <span>Click stage or SPACE: advance</span>
            <span>·</span>
            <span>Click beat in filmstrip: jump</span>
            <span>·</span>
            <span>ESC: stop preview</span>
          </>
        ) : (
          <>
            <span>Drag sprite: offset</span>
            <span>·</span>
            <span>Wheel on sprite: zoom</span>
            <span>·</span>
            <span>Click dialogue: open writer</span>
            <span>·</span>
            <span>Ctrl+Enter: next beat</span>
          </>
        )}
      </div>
    </section>
  );
};
