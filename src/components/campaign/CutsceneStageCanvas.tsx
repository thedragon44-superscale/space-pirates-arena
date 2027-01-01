// src/components/campaign/CutsceneStageCanvas.tsx
// Shared 16:9 Stage Renderer for Cutscene Studio and live FullStageCutsceneOverlay.
// Renders normalized 0-100% layers (characters, props, VFX), freeform speech bubbles with
// isotropic SVG tails, and tri-mode bottom deck (monologue | datadoc | hidden).
import React, { useEffect, useMemo, useRef } from 'react';
import { ChevronRight, FileText, Radio, Volume2, VolumeX } from 'lucide-react';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneBottomDeck,
  CutsceneBottomDeckRect,
  CutsceneBubbleStyle,
  CutsceneLayerEnterPreset,
  CutsceneLayerIdlePreset,
  CutsceneSpeechBubble,
  CutsceneStageCue,
  CutsceneStageLayer,
  NarrativeCharacter,
} from '../../services/campaignService';
import { isMediaUrlPath, resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { TacticalKeycap } from '@/components/ui/tactical';
import {
  buildSpriteAuraFilter,
  getFactionTheme,
  resolveBackdropStyle,
  resolvePortraitPath,
} from '@/utils/factionStyles';

export const DEFAULT_FREEFORM_DECK_RECT: CutsceneBottomDeckRect = {
  x: 4,
  y: 74,
  width: 92,
  height: 22,
};

export interface CutsceneStageCanvasProps {
  cutscene: Cutscene;
  beat: CutsceneBeat | null;
  beatIdx: number;
  totalBeats: number;
  characters: NarrativeCharacter[];
  interactive?: boolean;
  embedded?: boolean;
  previewPlaying?: boolean;
  revealedCount?: number;
  isTypingDone?: boolean;
  shaking?: boolean;
  audioMuted?: boolean;
  selectedLayerId?: string | null;
  selectedLayerIds?: string[];
  selectedBubbleId?: string | null;
  selectedBubbleIds?: string[];
  selectedDeck?: boolean;
  editingBubbleId?: string | null;
  editingDeck?: boolean;
  onStageClick?: () => void;
  onDialogueClick?: (e: React.MouseEvent) => void;
  onLayerPointerDown?: (layer: CutsceneStageLayer, e: React.PointerEvent<HTMLDivElement>) => void;
  onLayerWheel?: (layer: CutsceneStageLayer, e: React.WheelEvent<HTMLDivElement>) => void;
  onBubblePointerDown?: (
    bubble: CutsceneSpeechBubble,
    e: React.PointerEvent<HTMLDivElement>
  ) => void;
  onBubbleDoubleClick?: (
    bubble: CutsceneSpeechBubble,
    e: React.MouseEvent<HTMLDivElement>
  ) => void;
  onDeckPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDeckDoubleClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  headerSlot?: React.ReactNode;
  overlaySlot?: React.ReactNode;
  className?: string;
}

/** Resolves the typewriter-eligible text for a beat's bottom deck. */
export function resolveBeatDeckText(beat: CutsceneBeat | null | undefined): string {
  if (!beat?.bottom_deck || beat.bottom_deck.mode === 'hidden') return '';
  return beat.bottom_deck.body ?? '';
}

function getBubbleTailColors(style: CutsceneBubbleStyle): { fill: string; stroke: string } {
  switch (style) {
    case 'shout':
      return { fill: '#1c0b10', stroke: '#fbbf24' };
    case 'comms':
      return { fill: '#041a28', stroke: '#22d3ee' };
    case 'thought':
      return { fill: '#12192e', stroke: '#a5b4fc' };
    case 'narration_tag':
      return { fill: '#090d18', stroke: '#f59e0b' };
    default:
      return { fill: '#0b1222', stroke: '#67e8f9' };
  }
}

function getBubbleBgRgb(style: CutsceneBubbleStyle): [number, number, number] {
  switch (style) {
    case 'shout':
      return [28, 11, 16];
    case 'comms':
      return [4, 26, 40];
    case 'thought':
      return [18, 25, 46];
    case 'narration_tag':
      return [9, 13, 24];
    default:
      return [11, 18, 34];
  }
}

function getBubbleBoxClass(style: CutsceneBubbleStyle): string {
  switch (style) {
    case 'shout':
      return 'bg-[#1c0b10]/96 border-2 border-amber-400 text-amber-50 font-display font-bold uppercase tracking-wide shadow-[0_0_24px_rgba(251,191,36,0.32)]';
    case 'comms':
      return 'bg-[#041a28]/92 border border-cyan-400/90 text-cyan-100 font-mono shadow-[0_0_20px_rgba(34,211,238,0.22)]';
    case 'thought':
      return 'rounded-2xl bg-[#12192e]/94 border-2 border-indigo-300/80 text-indigo-50 italic shadow-[0_8px_22px_rgba(0,0,0,0.65)]';
    case 'narration_tag':
      return 'bg-[#090d18]/94 border border-amber-400/60 border-l-4 border-l-amber-400 text-slate-100 shadow-[0_10px_24px_rgba(0,0,0,0.72)]';
    default:
      return 'bg-[#0b1222]/95 border-2 border-cyan-300/85 text-slate-100 shadow-[0_10px_26px_rgba(0,0,0,0.72)]';
  }
}

function mapBlendMode(
  mode: CutsceneStageLayer['blend_mode'] | undefined
): React.CSSProperties['mixBlendMode'] {
  if (mode === 'screen') return 'screen';
  if (mode === 'add') return 'plus-lighter';
  return 'normal';
}

function getEnterAnimClass(enter: CutsceneLayerEnterPreset | undefined): string {
  switch (enter) {
    case 'fade':
      return 'cutscene-enter-fade';
    case 'slide_left':
      return 'cutscene-enter-slide-left';
    case 'slide_right':
      return 'cutscene-enter-slide-right';
    case 'zoom_punch':
      return 'cutscene-enter-zoom-punch';
    default:
      return '';
  }
}

function getIdleAnimClass(idle: CutsceneLayerIdlePreset | undefined): string {
  switch (idle) {
    case 'hover_float':
      return 'cutscene-idle-hover-float';
    case 'hologram_flicker':
      return 'cutscene-idle-hologram-flicker';
    case 'pulse':
      return 'cutscene-idle-pulse';
    default:
      return '';
  }
}

function buildCompositeLayerFilter(
  auraFilter: string | undefined,
  layerFilter: CutsceneStageLayer['filter'],
  speakerRole: 'none' | 'speaking' | 'dimmed'
): string | undefined {
  const parts: string[] = [];
  if (layerFilter?.brightness !== undefined && Number.isFinite(layerFilter.brightness)) {
    parts.push(`brightness(${Math.max(0, Math.min(2.5, layerFilter.brightness))})`);
  } else if (speakerRole === 'speaking') {
    parts.push('brightness(1.06)');
  } else if (speakerRole === 'dimmed') {
    parts.push('brightness(0.58) saturate(0.8)');
  }
  if (layerFilter?.blur !== undefined && layerFilter.blur > 0) {
    parts.push(`blur(${Math.min(24, layerFilter.blur)}px)`);
  }
  if (layerFilter?.tint && layerFilter.tint.trim()) {
    parts.push(`drop-shadow(0 0 12px ${layerFilter.tint.trim()})`);
  }
  if (auraFilter && auraFilter !== 'none') {
    parts.push(auraFilter);
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

export const CutsceneStageCanvas: React.FC<CutsceneStageCanvasProps> = ({
  cutscene,
  beat,
  beatIdx,
  totalBeats,
  characters,
  interactive = false,
  embedded = false,
  previewPlaying = false,
  revealedCount,
  isTypingDone = true,
  shaking = false,
  audioMuted = false,
  selectedLayerId = null,
  selectedLayerIds,
  selectedBubbleId = null,
  selectedBubbleIds,
  selectedDeck = false,
  editingBubbleId = null,
  editingDeck = false,
  onStageClick,
  onDialogueClick,
  onLayerPointerDown,
  onLayerWheel,
  onBubblePointerDown,
  onBubbleDoubleClick,
  onDeckPointerDown,
  onDeckDoubleClick,
  headerSlot,
  overlaySlot,
  className = '',
}) => {
  const charByKey = useMemo(() => {
    const map = new Map<string, NarrativeCharacter>();
    for (const c of characters) {
      map.set(String(c.id), c);
      if (c.slug) map.set(c.slug.toLowerCase(), c);
    }
    return map;
  }, [characters]);

  const stageCue = useMemo<CutsceneStageCue>(() => {
    if (!beat?.stageCueJson || typeof beat.stageCueJson !== 'object') return {};
    return beat.stageCueJson as CutsceneStageCue;
  }, [beat]);

  const sortedLayers = useMemo<CutsceneStageLayer[]>(() => {
    if (!beat?.layers || beat.layers.length === 0) return [];
    return beat.layers
      .map((layer, index) => ({ layer, index }))
      .filter(({ layer }) => !layer.hidden)
      .sort((a, b) => (a.layer.z_index ?? 0) - (b.layer.z_index ?? 0) || a.index - b.index)
      .map(({ layer }) => layer);
  }, [beat?.layers]);

  const sortedBubbles = useMemo<CutsceneSpeechBubble[]>(() => {
    if (!beat?.bubbles || beat.bubbles.length === 0) return [];
    return beat.bubbles
      .map((bubble, index) => ({ bubble, index }))
      .sort((a, b) => (a.bubble.z_index ?? 0) - (b.bubble.z_index ?? 0) || a.index - b.index)
      .map(({ bubble }) => bubble);
  }, [beat?.bubbles]);

  const selectedLayerSet = useMemo(() => {
    const s = new Set<string>(selectedLayerIds ?? []);
    if (selectedLayerId) s.add(selectedLayerId);
    return s;
  }, [selectedLayerId, selectedLayerIds]);

  const selectedBubbleSet = useMemo(() => {
    const s = new Set<string>(selectedBubbleIds ?? []);
    if (selectedBubbleId) s.add(selectedBubbleId);
    return s;
  }, [selectedBubbleId, selectedBubbleIds]);

  const backdropVal = (stageCue.backdropOverride ?? cutscene.defaultBackdropPath ?? '').trim();
  const isBlankBackdrop = !backdropVal || backdropVal === 'blank';
  const isImageBackdrop = !isBlankBackdrop && isMediaUrlPath(backdropVal);
  const resolvedBackdropImg = isImageBackdrop ? resolveNarrativeMediaUrl(backdropVal) : '';

  const bottomDeck: CutsceneBottomDeck | null = beat?.bottom_deck ?? null;
  const resolvedDeckMode: 'monologue' | 'datadoc' | 'hidden' = bottomDeck?.mode ?? 'hidden';
  const isFreeformDeck = Boolean(bottomDeck?.freeform) && resolvedDeckMode !== 'hidden';
  const deckRect: CutsceneBottomDeckRect = bottomDeck?.rect ?? DEFAULT_FREEFORM_DECK_RECT;
  const deckFontScale = Math.max(0.6, Math.min(2.5, bottomDeck?.font_scale ?? 1));

  const fullText = resolveBeatDeckText(beat);
  const isPlaybackMode = !embedded || previewPlaying;
  const useTypewriter = isPlaybackMode && revealedCount !== undefined;
  const shownText = useTypewriter ? fullText.slice(0, revealedCount) : fullText;
  const typingDone = useTypewriter ? isTypingDone : true;
  const showPlaybackFooter = isPlaybackMode;

  // Track previous beat's track_ids so Magic Move tweens carried layers smoothly without re-running enter animations
  const currentTrackIds = useMemo(() => {
    const set = new Set<string>();
    for (const l of sortedLayers) {
      if (l.track_id) set.add(l.track_id);
    }
    return set;
  }, [sortedLayers]);

  const magicRef = useRef<{
    activeBeatIdx: number;
    prevTrackIds: Set<string>;
    currTrackIds: Set<string>;
  }>({
    activeBeatIdx: -1,
    prevTrackIds: new Set(),
    currTrackIds: new Set(),
  });

  const carriedTrackIds =
    !isPlaybackMode
      ? null
      : magicRef.current.activeBeatIdx !== beatIdx
      ? magicRef.current.currTrackIds
      : magicRef.current.prevTrackIds;

  useEffect(() => {
    if (!isPlaybackMode) {
      magicRef.current = {
        activeBeatIdx: -1,
        prevTrackIds: new Set(),
        currTrackIds: new Set(),
      };
      return;
    }
    if (magicRef.current.activeBeatIdx !== beatIdx) {
      magicRef.current = {
        activeBeatIdx: beatIdx,
        prevTrackIds: magicRef.current.currTrackIds,
        currTrackIds: currentTrackIds,
      };
    } else {
      magicRef.current.currTrackIds = currentTrackIds;
    }
  }, [isPlaybackMode, beatIdx, currentTrackIds]);

  // Speaker binding & auto-dim set (matches layer.id or layer.track_id)
  const boundSpeakerIds = useMemo(() => {
    const set = new Set<string>();
    for (const b of sortedBubbles) {
      if (b.speaker_layer_id) set.add(b.speaker_layer_id);
    }
    return set;
  }, [sortedBubbles]);
  const hasSpeakerBinding = boundSpeakerIds.size > 0;

  // Virtual camera & atmosphere cues (applied strictly to World Plane)
  const cam = stageCue.camera;
  const hasCameraMove =
    Boolean(cam) &&
    (Math.abs((cam?.zoom ?? 1) - 1) > 0.001 ||
      Math.abs(cam?.panX ?? 0) > 0.01 ||
      Math.abs(cam?.panY ?? 0) > 0.01);
  const cameraStyle: React.CSSProperties = {
    transform: hasCameraMove
      ? `scale(${Math.max(0.5, Math.min(3, cam?.zoom ?? 1))}) translate(${cam?.panX ?? 0}%, ${
          cam?.panY ?? 0
        }%)`
      : 'scale(1) translate(0%, 0%)',
    transformOrigin: 'center center',
    transition: isPlaybackMode
      ? `transform ${Math.max(0, cam?.durationMs ?? 500)}ms ${cam?.easing ?? 'ease-out'}`
      : 'transform 180ms ease-out',
  };

  const atmosphere = stageCue.atmosphere;
  const backdropDim = Math.max(0, Math.min(0.85, atmosphere?.backdropDim ?? 0));
  const backdropBlur = Math.max(0, Math.min(24, atmosphere?.backdropBlur ?? 0));
  const showVignette =
    atmosphere?.vignette !== undefined ? Boolean(atmosphere.vignette) : !isBlankBackdrop;
  const showScanlines =
    atmosphere?.scanlines !== undefined ? Boolean(atmosphere.scanlines) : !isBlankBackdrop;
  const showAlertPulse = Boolean(atmosphere?.alertPulse);
  const beatTransition = stageCue.transition && stageCue.transition !== 'cut' ? stageCue.transition : null;
  const showLetterbox = Boolean(stageCue.letterbox);

  const renderProgressBars = () => (
    <div className="flex items-center gap-[0.45cqh]">
      {Array.from({ length: totalBeats }).map((_, i) => (
        <span
          key={i}
          className={`h-[0.7cqh] ${
            i === beatIdx
              ? 'w-[2.4cqh] bg-[var(--spa-cyan)]'
              : i < beatIdx
              ? 'w-[1.0cqh] bg-[var(--spa-emerald)]'
              : 'w-[1.0cqh] bg-[var(--spa-border-dim)]'
          }`}
        />
      ))}
    </div>
  );

  const renderDeckContent = (mode: 'monologue' | 'datadoc', freeform: boolean) => {
    const canDragDeck = interactive && freeform && Boolean(onDeckPointerDown);
    const canDblClickDeck = interactive && Boolean(onDeckDoubleClick);
    const interactiveDeckClass = canDragDeck
      ? 'cursor-grab active:cursor-grabbing touch-none'
      : onDialogueClick
      ? 'cursor-pointer hover:brightness-110 transition'
      : '';
    const selectedRingClass =
      interactive && selectedDeck
        ? 'ring-2 ring-cyan-400 ring-offset-1 ring-offset-black/70'
        : '';

    const handleDeckClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (canDragDeck) {
        e.stopPropagation();
      }
      if (onDialogueClick) {
        e.stopPropagation();
        onDialogueClick(e);
      }
    };

    if (mode === 'monologue') {
      return (
        <div
          onPointerDown={canDragDeck ? onDeckPointerDown : undefined}
          onDoubleClick={
            canDblClickDeck
              ? (e) => {
                  e.stopPropagation();
                  onDeckDoubleClick?.(e);
                }
              : undefined
          }
          onClick={handleDeckClick}
          className={`w-full ${
            freeform ? 'h-full flex flex-col border border-cyan-400/55' : ''
          } bg-gradient-to-t from-[#040710]/96 via-[#070d1c]/92 to-[#070d1c]/82 border-t-2 border-cyan-400/65 px-[2.6cqh] py-[1.8cqh] shadow-[0_18px_48px_rgba(0,0,0,0.85)] ${interactiveDeckClass} ${selectedRingClass}`}
        >
          <div className="flex items-center justify-between gap-2 mb-[0.7cqh] shrink-0">
            <div className="flex items-center gap-[1cqh]">
              <span className="h-[1.3cqh] w-[0.45cqh] bg-cyan-400 shrink-0" />
              <span
                style={{ fontSize: `calc(1.6cqh * ${deckFontScale})` }}
                className="font-mono font-bold uppercase tracking-[0.16em] text-cyan-200 leading-none"
              >
                {bottomDeck?.header?.trim() || 'Narration'}
              </span>
            </div>
            {renderProgressBars()}
          </div>

          <p
            style={{ fontSize: `calc(2.25cqh * ${deckFontScale})` }}
            className={`${
              freeform ? 'flex-1 min-h-0 overflow-y-auto' : 'min-h-[4.2cqh] max-h-[11cqh] overflow-y-auto'
            } leading-[1.38] text-slate-100 font-sans tracking-wide whitespace-pre-wrap ${
              editingDeck ? 'opacity-0' : ''
            }`}
          >
            {shownText || (
              <span className="text-[var(--spa-text-muted)] italic">
                {embedded && !previewPlaying ? 'Double-click to write monologue text...' : ''}
              </span>
            )}
            {!typingDone && (
              <span className="inline-block w-[0.9cqh] h-[2.2cqh] ml-0.5 align-middle bg-[var(--spa-cyan)]" />
            )}
          </p>

          {showPlaybackFooter && (
            <div className="mt-[1.1cqh] pt-[0.9cqh] border-t border-white/10 flex items-center justify-between font-mono text-[1.5cqh] text-[var(--spa-text-secondary)] shrink-0">
              <span className="inline-flex items-center gap-1.5">
                {beat?.audioPath ? (
                  <>
                    {audioMuted ? (
                      <VolumeX className="size-[1.8cqh] text-[#ff8aa0]" />
                    ) : (
                      <Volume2 className="size-[1.8cqh] text-[var(--spa-emerald)]" />
                    )}
                    <span>{audioMuted ? 'Voice Muted' : 'Voice Active'}</span>
                  </>
                ) : (
                  <>
                    <Radio className="size-[1.8cqh] text-[var(--spa-cyan)]" />
                    <span>Narrative Feed</span>
                  </>
                )}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--spa-cyan)] font-bold uppercase tracking-wider">
                <TacticalKeycap hotkey="SPACE" size="xs" />
                <span>
                  {!typingDone
                    ? 'Complete'
                    : beatIdx + 1 < totalBeats
                    ? 'Next Beat'
                    : 'Finish'}
                </span>
                {typingDone && <ChevronRight className="size-[1.8cqh]" />}
              </span>
            </div>
          )}
        </div>
      );
    }

    return (
      <div
        onPointerDown={canDragDeck ? onDeckPointerDown : undefined}
        onDoubleClick={
          canDblClickDeck
            ? (e) => {
                e.stopPropagation();
                onDeckDoubleClick?.(e);
              }
            : undefined
        }
        onClick={handleDeckClick}
        className={`w-full ${
          freeform ? 'h-full flex flex-col' : ''
        } bg-[#040c14]/96 border-2 border-emerald-400/70 shadow-[0_18px_48px_rgba(0,0,0,0.88)] overflow-hidden ${interactiveDeckClass} ${selectedRingClass}`}
      >
        {/* Datadoc Terminal Header Strip */}
        <div className="px-[2.2cqh] py-[0.9cqh] bg-emerald-500/15 border-b border-emerald-400/45 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-[1cqh] min-w-0">
            <FileText className="size-[1.9cqh] text-emerald-300 shrink-0" />
            <span
              style={{ fontSize: `calc(1.6cqh * ${deckFontScale})` }}
              className="font-mono font-bold uppercase tracking-[0.18em] text-emerald-200 truncate leading-none"
            >
              {bottomDeck?.header?.trim() || 'INTERCEPT // TACTICAL DATADOC'}
            </span>
            <span className="px-[0.9cqh] py-[0.2cqh] bg-emerald-400/20 border border-emerald-400/50 font-mono text-[1.25cqh] font-bold uppercase text-emerald-200 shrink-0">
              DECRYPTED
            </span>
          </div>
          {renderProgressBars()}
        </div>

        <div
          className={`relative px-[2.4cqh] py-[1.6cqh] ${
            freeform ? 'flex-1 min-h-0 flex flex-col' : ''
          }`}
        >
          <div
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                'repeating-linear-gradient(0deg, rgba(52,211,153,0.6) 0px, rgba(52,211,153,0.6) 1px, transparent 1px, transparent 4px)',
            }}
          />
          <p
            style={{ fontSize: `calc(2.0cqh * ${deckFontScale})` }}
            className={`relative ${
              freeform ? 'flex-1 min-h-0 overflow-y-auto' : 'min-h-[4.4cqh] max-h-[12cqh] overflow-y-auto'
            } font-mono leading-[1.42] text-emerald-100 whitespace-pre-wrap ${
              editingDeck ? 'opacity-0' : ''
            }`}
          >
            {shownText || (
              <span className="text-emerald-300/45 italic">
                {embedded && !previewPlaying ? 'Double-click to write datadoc log entry...' : ''}
              </span>
            )}
            {!typingDone && (
              <span className="inline-block w-[0.9cqh] h-[2.0cqh] ml-0.5 align-middle bg-emerald-300" />
            )}
          </p>

          {showPlaybackFooter && (
            <div className="relative mt-[1.1cqh] pt-[0.9cqh] border-t border-emerald-400/25 flex items-center justify-between font-mono text-[1.45cqh] text-emerald-300/80 shrink-0">
              <span>SECTOR ARCHIVE FEED</span>
              <span className="inline-flex items-center gap-1.5 text-emerald-200 font-bold uppercase tracking-wider">
                <TacticalKeycap hotkey="SPACE" size="xs" />
                <span>
                  {!typingDone
                    ? 'Complete'
                    : beatIdx + 1 < totalBeats
                    ? 'Next Beat'
                    : 'Finish'}
                </span>
                {typingDone && <ChevronRight className="size-[1.8cqh]" />}
              </span>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div
      onClick={onStageClick}
      className={`relative w-full h-full aspect-video overflow-hidden select-none ${
        onStageClick ? 'cursor-pointer' : ''
      } ${className}`}
      style={{
        containerType: 'size',
        background: isImageBackdrop ? '#050811' : resolveBackdropStyle(backdropVal),
      }}
    >
      {/* =====================================================================
          PLANE 1: WORLD PLANE (Backdrop + Atmosphere + Characters/Props/VFX)
          Receives virtual camera zoom/pan and screen shake without distorting HUD/text.
          ===================================================================== */}
      <div
        data-stage-plane="world"
        className={`absolute inset-0 z-[10] overflow-hidden transition-transform duration-150 ${
          shaking ? 'translate-x-1 -translate-y-0.5' : ''
        }`}
      >
        <div
          data-stage-camera="world"
          style={cameraStyle}
          className="absolute inset-0 overflow-hidden"
        >
          {/* 1. Backdrop Layer */}
          {isImageBackdrop && resolvedBackdropImg && (
            <img
              src={resolvedBackdropImg}
              alt=""
              style={
                backdropBlur > 0
                  ? { filter: `blur(${backdropBlur}px)`, transform: 'scale(1.06)' }
                  : undefined
              }
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-80"
              draggable={false}
            />
          )}

          {/* Optional Backdrop Dimmer (sits behind characters/props so cast pops) */}
          {backdropDim > 0 && (
            <div
              style={{ backgroundColor: `rgba(2, 4, 12, ${backdropDim})` }}
              className="pointer-events-none absolute inset-0"
            />
          )}

          {/* Atmospheric vignette & subtle scanlines */}
          {showVignette && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  atmosphere?.vignette === true
                    ? 'radial-gradient(ellipse at center, transparent 42%, rgba(2, 4, 12, 0.88) 100%)'
                    : 'linear-gradient(to top, rgba(3, 6, 15, 0.9), rgba(4, 8, 20, 0.25) 55%, rgba(3, 6, 15, 0.6))',
              }}
            />
          )}
          {showScanlines && (
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                opacity: atmosphere?.scanlines ? 0.12 : 0.05,
                backgroundImage:
                  'repeating-linear-gradient(0deg, rgba(255,255,255,0.45) 0px, rgba(255,255,255,0.45) 1px, transparent 1px, transparent 4px)',
              }}
            />
          )}

          {/* 2. Freeform Positioned Stage Layers (characters, props, VFX) */}
          {sortedLayers.length > 0 && (
            <div className="absolute inset-0 overflow-hidden">
              {sortedLayers.map((layer) => {
                const matchedChar =
                  layer.kind === 'character' && layer.pilot_id
                    ? charByKey.get(layer.pilot_id) ||
                      charByKey.get(layer.pilot_id.toLowerCase()) ||
                      null
                    : null;
                const resolvedSrc =
                  (matchedChar && resolvePortraitPath(matchedChar, layer.emote)) ||
                  resolveNarrativeMediaUrl(layer.asset_url);
                const accentHex = matchedChar
                  ? getFactionTheme(matchedChar.frameStyle).accentHex
                  : '#38bdf8';
                const auraFilter = buildSpriteAuraFilter(
                  layer.aura || layer.outline,
                  accentHex,
                  false
                );

                // Speaker binding highlight / auto-dim (character layers only)
                let speakerRole: 'none' | 'speaking' | 'dimmed' = 'none';
                if (hasSpeakerBinding && layer.kind === 'character') {
                  const isBound =
                    boundSpeakerIds.has(layer.id) ||
                    (Boolean(layer.track_id) && boundSpeakerIds.has(layer.track_id!));
                  speakerRole = isBound ? 'speaking' : 'dimmed';
                }

                const compositeFilter = buildCompositeLayerFilter(
                  auraFilter,
                  layer.filter,
                  speakerRole
                );
                const isSelected = interactive && selectedLayerSet.has(layer.id);
                const canInteract = interactive && !layer.locked && Boolean(onLayerPointerDown);

                // Magic Move key & motion wrappers
                const stableKey =
                  isPlaybackMode && layer.track_id ? `track:${layer.track_id}` : layer.id;
                const isMagicMoved =
                  isPlaybackMode &&
                  Boolean(layer.track_id) &&
                  Boolean(carriedTrackIds?.has(layer.track_id!));
                const enterClass =
                  isPlaybackMode && !isMagicMoved ? getEnterAnimClass(layer.enter) : '';
                const idleClass = isPlaybackMode ? getIdleAnimClass(layer.idle) : '';
                const baseOpacity = layer.opacity ?? 1;
                const effectiveOpacity =
                  speakerRole === 'dimmed' ? Number((baseOpacity * 0.88).toFixed(3)) : baseOpacity;

                return (
                  <div
                    key={stableKey}
                    onPointerDown={
                      canInteract ? (e) => onLayerPointerDown?.(layer, e) : undefined
                    }
                    onClick={canInteract ? (e) => e.stopPropagation() : undefined}
                    onWheel={
                      interactive && !layer.locked && onLayerWheel
                        ? (e) => onLayerWheel(layer, e)
                        : undefined
                    }
                    style={{
                      position: 'absolute',
                      left: `${layer.x}%`,
                      top: `${layer.y}%`,
                      zIndex: 10 + (layer.z_index ?? 0),
                      height: layer.kind === 'character' ? '52%' : '30%',
                      opacity: effectiveOpacity,
                      mixBlendMode: mapBlendMode(layer.blend_mode),
                      transform: `translate(-50%, -50%) scale(${layer.scale ?? 1}) rotate(${
                        layer.rotation ?? 0
                      }deg) scaleX(${layer.flip_x ? -1 : 1})`,
                      transformOrigin: 'center center',
                      transition: isPlaybackMode
                        ? 'left 380ms ease-out, top 380ms ease-out, transform 380ms ease-out, opacity 380ms ease-out'
                        : undefined,
                    }}
                    className={`flex items-center justify-center ${
                      canInteract
                        ? 'cursor-grab active:cursor-grabbing touch-none'
                        : 'pointer-events-none'
                    } ${
                      isSelected ? 'ring-2 ring-cyan-400 shadow-[0_0_0_1px_rgba(4,8,18,0.9)]' : ''
                    }`}
                  >
                    <div
                      key={isMagicMoved ? 'magic-hold' : `enter-${beatIdx}`}
                      style={
                        enterClass && layer.enter_delay_ms
                          ? { animationDelay: `${Math.max(0, layer.enter_delay_ms)}ms` }
                          : undefined
                      }
                      className={`h-full flex items-center justify-center ${enterClass}`}
                    >
                      <div className={`h-full flex items-center justify-center ${idleClass}`}>
                        {resolvedSrc ? (
                          <img
                            src={resolvedSrc}
                            alt={matchedChar?.name || layer.kind}
                            className="h-full w-auto max-w-none object-contain block select-none transition-[filter] duration-300"
                            style={{ filter: compositeFilter }}
                            draggable={false}
                          />
                        ) : (
                          <div className="h-full aspect-square flex items-center justify-center px-2 border border-dashed border-white/25 bg-black/40 text-slate-300 font-mono text-[1.6cqh] uppercase">
                            {matchedChar?.name || layer.kind}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Red Alert Pulse Edge Overlay (stays pinned to World Plane frame) */}
        {showAlertPulse && (
          <div
            className="pointer-events-none absolute inset-0 z-[55] cutscene-alert-pulse"
            style={{
              boxShadow: 'inset 0 0 85px 18px rgba(244, 63, 94, 0.72)',
              border: '2px solid rgba(251, 113, 133, 0.5)',
            }}
          />
        )}

        {/* Optional 2.35:1 Cinemascope Letterbox Bars (below HUD bubbles/deck so text stays legible) */}
        {showLetterbox && (
          <>
            <div className="pointer-events-none absolute inset-x-0 top-0 h-[11.5%] bg-black z-[60] transition-all duration-300" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[11.5%] bg-black z-[60] transition-all duration-300" />
          </>
        )}
      </div>

      {/* Beat Entry Transition Overlay (playback / live preview only) */}
      {isPlaybackMode && beatTransition && (
        <div
          key={`trans-${beatIdx}-${beatTransition}`}
          className="pointer-events-none absolute inset-0 z-[240] overflow-hidden"
        >
          {beatTransition === 'fade_black' && (
            <div className="w-full h-full bg-black cutscene-trans-fade-black" />
          )}
          {beatTransition === 'flash_white' && (
            <div className="w-full h-full bg-white cutscene-trans-flash-white" />
          )}
          {beatTransition === 'scanline_wipe' && (
            <div
              className="w-full h-full cutscene-trans-scanline-wipe"
              style={{
                background:
                  'linear-gradient(180deg, transparent 0%, rgba(34,211,238,0.22) 30%, rgba(34,211,238,0.82) 50%, rgba(34,211,238,0.22) 70%, transparent 100%)',
              }}
            />
          )}
        </div>
      )}

      {/* =====================================================================
          PLANE 2: HUD / NARRATIVE PLANE (Bubbles + Header + Bottom Deck)
          Decoupled from World Plane camera moves and screen shake so text stays sharp.
          ===================================================================== */}
      <div
        data-stage-plane="hud"
        className="pointer-events-none absolute inset-0 z-[100] flex flex-col justify-between overflow-hidden"
      >
        {/* 3. Freeform Speech Bubbles + Isotropic 1600x900 SVG Tails */}
        {sortedBubbles.length > 0 && (
          <div className="absolute inset-0 overflow-hidden pointer-events-none">
            {sortedBubbles.map((bubble) => {
              const baseZ = 100 + (bubble.z_index ?? 0) * 2;
              const style = bubble.style || 'standard';
              const showTail = Boolean(bubble.tail?.enabled) && style !== 'narration_tag';
              const colors = getBubbleTailColors(style);
              const isSelected = interactive && selectedBubbleSet.has(bubble.id);
              const isEditingThis = interactive && editingBubbleId === bubble.id;
              const canInteract = interactive && Boolean(onBubblePointerDown);
              const fontScale = Math.max(0.6, Math.min(2.5, bubble.font_scale ?? 1));
              const bubbleRot = bubble.rotation ?? 0;
              const bgOverride =
                bubble.bg_opacity !== undefined
                  ? (() => {
                      const [r, g, b] = getBubbleBgRgb(style);
                      const a = Math.max(0.1, Math.min(1, bubble.bg_opacity));
                      return `rgba(${r}, ${g}, ${b}, ${a})`;
                    })()
                  : undefined;

              const bx = bubble.x * 16;
              const by = bubble.y * 9;
              const tx = (bubble.tail?.tip_x ?? bubble.x) * 16;
              const ty = (bubble.tail?.tip_y ?? Math.min(95, bubble.y + 16)) * 9;
              const dx = tx - bx;
              const dy = ty - by;
              const dist = Math.hypot(dx, dy);

              let tailSvgContent: React.ReactNode = null;
              if (showTail && dist > 6) {
                if (style === 'thought') {
                  const dots = [
                    { t: 0.36, r: 12 },
                    { t: 0.62, r: 8.5 },
                    { t: 0.86, r: 5.5 },
                  ];
                  tailSvgContent = dots.map((d, di) => (
                    <circle
                      key={di}
                      cx={bx + dx * d.t}
                      cy={by + dy * d.t}
                      r={d.r}
                      fill={bgOverride ?? colors.fill}
                      stroke={colors.stroke}
                      strokeWidth={3}
                    />
                  ));
                } else {
                  const ux = dx / dist;
                  const uy = dy / dist;
                  const px = -uy;
                  const py = ux;
                  const halfW = style === 'shout' ? 28 : 22;
                  const baseShift = Math.min(20, dist * 0.14);
                  const p1x = bx + ux * baseShift + px * halfW;
                  const p1y = by + uy * baseShift + py * halfW;
                  const p2x = bx + ux * baseShift - px * halfW;
                  const p2y = by + uy * baseShift - py * halfW;
                  tailSvgContent = (
                    <>
                      <polygon
                        points={`${p1x},${p1y} ${tx},${ty} ${p2x},${p2y}`}
                        fill={bgOverride ?? colors.fill}
                      />
                      <polyline
                        points={`${p1x},${p1y} ${tx},${ty} ${p2x},${p2y}`}
                        fill="none"
                        stroke={colors.stroke}
                        strokeWidth={style === 'shout' ? 4 : 3}
                        strokeLinejoin="miter"
                      />
                    </>
                  );
                }
              }

              return (
                <React.Fragment key={bubble.id}>
                  {showTail && tailSvgContent && (
                    <svg
                      viewBox="0 0 1600 900"
                      preserveAspectRatio="none"
                      style={{ zIndex: baseZ }}
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      {tailSvgContent}
                    </svg>
                  )}

                  <div
                    data-bubble-id={bubble.id}
                    onPointerDown={
                      canInteract ? (e) => onBubblePointerDown?.(bubble, e) : undefined
                    }
                    onDoubleClick={
                      interactive && onBubbleDoubleClick
                        ? (e) => {
                            e.stopPropagation();
                            onBubbleDoubleClick(bubble, e);
                          }
                        : undefined
                    }
                    onClick={canInteract ? (e) => e.stopPropagation() : undefined}
                    style={{
                      position: 'absolute',
                      left: `${bubble.x}%`,
                      top: `${bubble.y}%`,
                      maxWidth: `${bubble.max_width || 28}%`,
                      minWidth: '10%',
                      minHeight:
                        bubble.min_height && bubble.min_height > 0
                          ? `${bubble.min_height}%`
                          : undefined,
                      zIndex: baseZ + 1,
                      transform: `translate(-50%, -50%)${
                        bubbleRot !== 0 ? ` rotate(${bubbleRot}deg)` : ''
                      }`,
                      backgroundColor: bgOverride,
                    }}
                    className={`px-[1.8cqh] py-[1.25cqh] ${getBubbleBoxClass(style)} ${
                      canInteract
                        ? 'pointer-events-auto cursor-grab active:cursor-grabbing touch-none'
                        : 'pointer-events-none'
                    } ${isSelected ? 'ring-2 ring-amber-400 ring-offset-1 ring-offset-black/70' : ''}`}
                  >
                    {style === 'comms' && (
                      <div
                        className="pointer-events-none absolute inset-0 opacity-15"
                        style={{
                          backgroundImage:
                            'repeating-linear-gradient(0deg, rgba(34,211,238,0.6) 0px, rgba(34,211,238,0.6) 1px, transparent 1px, transparent 3px)',
                        }}
                      />
                    )}

                    {bubble.speaker_label && (
                      <div className="relative flex items-center gap-[0.6cqh] mb-[0.45cqh]">
                        {style === 'comms' && (
                          <Radio className="size-[1.7cqh] text-cyan-300 shrink-0" />
                        )}
                        <span
                          style={{ fontSize: `calc(1.45cqh * ${fontScale})` }}
                          className={`font-mono font-bold uppercase tracking-[0.1em] leading-none ${
                            style === 'shout'
                              ? 'text-amber-300'
                              : style === 'comms'
                              ? 'text-cyan-300'
                              : style === 'thought'
                              ? 'text-indigo-200 not-italic'
                              : 'text-amber-300'
                          }`}
                        >
                          {bubble.speaker_label}
                        </span>
                      </div>
                    )}

                    <div
                      style={{ fontSize: `calc(2.1cqh * ${fontScale})` }}
                      className={`relative whitespace-pre-wrap break-words leading-[1.32] ${
                        isEditingThis ? 'opacity-0' : ''
                      }`}
                    >
                      {bubble.text || (
                        <span className="opacity-45 italic">Empty bubble...</span>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        )}

        {/* Optional Header Slot (top chrome / playback controls) */}
        {headerSlot ? (
          <div className="relative z-[220] shrink-0 pointer-events-auto">{headerSlot}</div>
        ) : (
          <div className="shrink-0" />
        )}

        {/* Spacer between header & docked bottom deck */}
        <div className="flex-1 min-h-0 pointer-events-none" />

        {/* 4. Bottom Deck Overlay — Docked Mode (hidden | monologue | datadoc) */}
        {resolvedDeckMode === 'hidden' && showPlaybackFooter && (
          <div className="relative z-[210] shrink-0 px-[3%] pb-[2.2%] flex items-center justify-end pointer-events-none">
            <div className="inline-flex items-center gap-[1cqh] px-[1.6cqh] py-[0.7cqh] bg-[#060a14]/82 border border-cyan-400/45 font-mono text-[1.6cqh] text-[var(--spa-cyan)] font-bold uppercase tracking-wider">
              {renderProgressBars()}
              <TacticalKeycap hotkey="SPACE" size="xs" />
              <span>
                {!typingDone
                  ? 'Complete'
                  : beatIdx + 1 < totalBeats
                  ? 'Next Beat'
                  : 'Finish'}
              </span>
              {typingDone && <ChevronRight className="size-[1.8cqh]" />}
            </div>
          </div>
        )}

        {!isFreeformDeck && (resolvedDeckMode === 'monologue' || resolvedDeckMode === 'datadoc') && (
          <footer
            data-deck-docked="true"
            className="relative z-[210] shrink-0 px-[4%] pb-[2.6%] pt-[1.2%] pointer-events-auto"
          >
            {renderDeckContent(resolvedDeckMode, false)}
          </footer>
        )}

        {/* 4b. Bottom Deck Overlay — Freeform Positioned Rect inside HUD Plane */}
        {isFreeformDeck && (resolvedDeckMode === 'monologue' || resolvedDeckMode === 'datadoc') && (
          <div
            data-deck-freeform="true"
            style={{
              position: 'absolute',
              left: `${deckRect.x}%`,
              top: `${deckRect.y}%`,
              width: `${deckRect.width}%`,
              height: `${deckRect.height}%`,
              zIndex: 210,
            }}
            className="pointer-events-auto"
          >
            {renderDeckContent(resolvedDeckMode, true)}
          </div>
        )}
      </div>

      {/* Optional Interactive Authoring Overlay Slot */}
      {overlaySlot}
    </div>
  );
};
