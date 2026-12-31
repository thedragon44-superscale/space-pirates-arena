// src/components/campaign/CutsceneStageCanvas.tsx
// Shared 16:9 Stage Renderer for both Cutscene Studio preview and live FullStageCutsceneOverlay.
// Renders normalized 0-100% layers (characters, props, VFX), freeform speech bubbles with
// isotropic SVG tails, tri-mode bottom deck (monologue | datadoc | hidden), and seamless
// backward-compatible legacy dual-portrait fallback.
import React, { useMemo } from 'react';
import { ChevronRight, FileText, Radio, Volume2, VolumeX } from 'lucide-react';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneBottomDeck,
  CutsceneBubbleStyle,
  CutsceneSpeechBubble,
  CutsceneStageCue,
  CutsceneStageLayer,
  NarrativeCharacter,
} from '../../services/campaignService';
import { isMediaUrlPath, resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { Badge } from '@/components/ui/badge';
import { TacticalFrame, TacticalKeycap } from '@/components/ui/tactical';
import {
  buildSpriteAuraFilter,
  buildSpriteTransformStyle,
  getFactionTheme,
  mergeSpriteFraming,
  resolveBackdropStyle,
  resolveExpressionFraming,
  resolvePortraitPath,
} from '@/utils/factionStyles';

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
  selectedBubbleId?: string | null;
  onStageClick?: () => void;
  onDialogueClick?: (e: React.MouseEvent) => void;
  onSpritePointerDown?: (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => void;
  onSpriteWheel?: (side: 'left' | 'right', e: React.WheelEvent<HTMLDivElement>) => void;
  renderSpriteOverlay?: (side: 'left' | 'right') => React.ReactNode;
  onLayerPointerDown?: (layer: CutsceneStageLayer, e: React.PointerEvent<HTMLDivElement>) => void;
  onLayerWheel?: (layer: CutsceneStageLayer, e: React.WheelEvent<HTMLDivElement>) => void;
  onBubblePointerDown?: (
    bubble: CutsceneSpeechBubble,
    e: React.PointerEvent<HTMLDivElement>
  ) => void;
  headerSlot?: React.ReactNode;
  overlaySlot?: React.ReactNode;
  className?: string;
}

/** Resolves the typewriter-eligible text for a beat across studio bottom_deck and legacy dialogueText. */
export function resolveBeatDeckText(beat: CutsceneBeat | null | undefined): string {
  if (!beat) return '';
  if (beat.bottom_deck) {
    if (beat.bottom_deck.mode === 'hidden') return '';
    return beat.bottom_deck.body ?? beat.dialogueText ?? '';
  }
  return beat.dialogueText || '';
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
  selectedBubbleId = null,
  onStageClick,
  onDialogueClick,
  onSpritePointerDown,
  onSpriteWheel,
  renderSpriteOverlay,
  onLayerPointerDown,
  onLayerWheel,
  onBubblePointerDown,
  headerSlot,
  overlaySlot,
  className = '',
}) => {
  const charById = useMemo(() => {
    const map = new Map<number, NarrativeCharacter>();
    for (const c of characters) map.set(c.id, c);
    return map;
  }, [characters]);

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

  const hasStudioLayers = Boolean(beat?.layers && beat.layers.length > 0);

  const backdropVal = stageCue.backdropOverride || cutscene.defaultBackdropPath;
  const isImageBackdrop = isMediaUrlPath(backdropVal);
  const resolvedBackdropImg = isImageBackdrop ? resolveNarrativeMediaUrl(backdropVal) : '';

  const leftChar = beat?.leftCharacterId ? charById.get(beat.leftCharacterId) || null : null;
  const rightChar = beat?.rightCharacterId ? charById.get(beat.rightCharacterId) || null : null;
  const activeSide: 'left' | 'right' = beat?.activeSide === 'right' ? 'right' : 'left';
  const activeChar = activeSide === 'right' ? rightChar || leftChar : leftChar || rightChar;
  const activeTheme = getFactionTheme(activeChar?.frameStyle);

  const leftPortrait = resolvePortraitPath(leftChar, beat?.leftExpression);
  const rightPortrait = resolvePortraitPath(rightChar, beat?.rightExpression);
  const leftTheme = getFactionTheme(leftChar?.frameStyle);
  const rightTheme = getFactionTheme(rightChar?.frameStyle);

  const leftFraming = mergeSpriteFraming(
    resolveExpressionFraming(leftChar, beat?.leftExpression, 'stage', false),
    stageCue.leftFraming
  );
  const rightFraming = mergeSpriteFraming(
    resolveExpressionFraming(rightChar, beat?.rightExpression, 'stage', true),
    stageCue.rightFraming
  );

  const leftFilter = buildSpriteAuraFilter(
    stageCue.leftAura,
    leftTheme.accentHex,
    activeSide !== 'left'
  );
  const rightFilter = buildSpriteAuraFilter(
    stageCue.rightAura,
    rightTheme.accentHex,
    activeSide !== 'right'
  );

  // Determine Bottom Deck rendering mode with backward-compatible fallback
  const bottomDeck: CutsceneBottomDeck | null = beat?.bottom_deck ?? null;
  const resolvedDeckMode: 'legacy' | 'monologue' | 'datadoc' | 'hidden' = bottomDeck
    ? bottomDeck.mode
    : sortedBubbles.length > 0 && !(beat?.dialogueText || '').trim()
    ? 'hidden'
    : 'legacy';

  const fullText = resolveBeatDeckText(beat);
  const useTypewriter = (!embedded || previewPlaying) && revealedCount !== undefined;
  const shownText = useTypewriter ? fullText.slice(0, revealedCount) : fullText;
  const typingDone = useTypewriter ? isTypingDone : true;
  const interactiveSprites = interactive && Boolean(onSpritePointerDown || onSpriteWheel);
  const showPlaybackFooter = !embedded || previewPlaying;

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

  return (
    <div
      onClick={onStageClick}
      className={`relative w-full h-full aspect-video flex flex-col justify-between overflow-hidden select-none ${
        onStageClick ? 'cursor-pointer' : ''
      } ${className}`}
      style={{
        containerType: 'size',
        background: isImageBackdrop ? '#050811' : resolveBackdropStyle(backdropVal),
      }}
    >
      {/* 1. Backdrop Layer */}
      {isImageBackdrop && resolvedBackdropImg && (
        <img
          src={resolvedBackdropImg}
          alt=""
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-75"
          draggable={false}
        />
      )}

      {/* Atmospheric vignette & subtle tactical scanlines */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#03060f]/90 via-[#040814]/25 to-[#03060f]/60" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.05]"
        style={{
          backgroundImage:
            'repeating-linear-gradient(0deg, rgba(255,255,255,0.4) 0px, rgba(255,255,255,0.4) 1px, transparent 1px, transparent 4px)',
        }}
      />

      {/* 2. Freeform Positioned Stage Layers (characters, props, VFX) */}
      {hasStudioLayers && (
        <div
          className={`absolute inset-0 overflow-hidden transition-transform duration-150 ${
            shaking ? 'translate-x-1 -translate-y-0.5' : ''
          }`}
        >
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
            const isSelected = interactive && selectedLayerId === layer.id;
            const canInteract = interactive && !layer.locked && Boolean(onLayerPointerDown);

            return (
              <div
                key={layer.id}
                onPointerDown={
                  canInteract ? (e) => onLayerPointerDown?.(layer, e) : undefined
                }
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
                  opacity: layer.opacity ?? 1,
                  mixBlendMode: mapBlendMode(layer.blend_mode),
                  transform: `translate(-50%, -50%) scale(${layer.scale ?? 1}) rotate(${
                    layer.rotation ?? 0
                  }deg) scaleX(${layer.flip_x ? -1 : 1})`,
                  transformOrigin: 'center center',
                }}
                className={`flex items-center justify-center ${
                  canInteract ? 'cursor-grab active:cursor-grabbing touch-none' : 'pointer-events-none'
                } ${isSelected ? 'ring-1 ring-cyan-400/90 ring-offset-0' : ''}`}
              >
                {resolvedSrc ? (
                  <img
                    src={resolvedSrc}
                    alt={matchedChar?.name || layer.kind}
                    className="h-full w-auto max-w-none object-contain block select-none"
                    style={{ filter: auraFilter }}
                    draggable={false}
                  />
                ) : (
                  <div className="h-full aspect-square flex items-center justify-center px-2 border border-dashed border-white/25 bg-black/40 text-slate-300 font-mono text-[1.6cqh] uppercase">
                    {matchedChar?.name || layer.kind}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* 3. Freeform Speech Bubbles + Isotropic 1600x900 SVG Tails */}
      {sortedBubbles.length > 0 && (
        <div
          className={`absolute inset-0 overflow-hidden pointer-events-none transition-transform duration-150 ${
            shaking ? 'translate-x-1 -translate-y-0.5' : ''
          }`}
        >
          {sortedBubbles.map((bubble) => {
            const baseZ = 100 + (bubble.z_index ?? 0) * 2;
            const style = bubble.style || 'standard';
            const showTail = Boolean(bubble.tail?.enabled) && style !== 'narration_tag';
            const colors = getBubbleTailColors(style);
            const isSelected = interactive && selectedBubbleId === bubble.id;
            const canInteract = interactive && Boolean(onBubblePointerDown);

            // Compute isotropic 1600x900 coordinates for tail geometry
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
                    fill={colors.fill}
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
                      fill={colors.fill}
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
                  onPointerDown={
                    canInteract ? (e) => onBubblePointerDown?.(bubble, e) : undefined
                  }
                  style={{
                    position: 'absolute',
                    left: `${bubble.x}%`,
                    top: `${bubble.y}%`,
                    maxWidth: `${bubble.max_width || 28}%`,
                    minWidth: '10%',
                    zIndex: baseZ + 1,
                    transform: 'translate(-50%, -50%)',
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
                        className={`font-mono font-bold uppercase tracking-[0.1em] text-[1.45cqh] leading-none ${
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

                  <div className="relative whitespace-pre-wrap break-words text-[2.1cqh] leading-[1.32]">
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
      <div className="relative z-[220] shrink-0">{headerSlot}</div>

      {/* Legacy Dual-Portrait Frameless Stage (rendered only when no studio layers[] exist) */}
      {!hasStudioLayers ? (
        <div
          className={`relative z-10 flex-1 min-h-0 flex items-end justify-center overflow-visible transition-transform duration-150 ${
            embedded ? 'px-[3%] pt-[2%] pb-0' : 'px-[5%] pb-0'
          } ${shaking ? 'translate-x-1 -translate-y-0.5' : ''}`}
        >
          <div
            className={`w-full h-full flex items-end justify-between overflow-visible ${
              embedded ? 'gap-[3%]' : 'max-w-[88%] gap-[6%]'
            }`}
          >
            {/* LEFT FRAMELESS SPRITE SLOT */}
            <div className="relative flex-1 h-full flex flex-col items-start justify-end overflow-visible">
              {leftChar && (
                <div
                  onPointerDown={
                    interactive && onSpritePointerDown
                      ? (e) => onSpritePointerDown('left', e)
                      : undefined
                  }
                  onWheel={
                    interactive && onSpriteWheel ? (e) => onSpriteWheel('left', e) : undefined
                  }
                  className={`relative overflow-visible bg-transparent border-0 transition-[transform,opacity] duration-200 w-[76%] max-w-[36cqh] h-[94%] ${
                    activeSide === 'left'
                      ? 'z-20 scale-[1.03] opacity-100 -translate-y-1'
                      : 'z-10 scale-[0.96] opacity-85 translate-y-1'
                  } ${interactiveSprites ? 'cursor-grab active:cursor-grabbing touch-none' : ''}`}
                >
                  {interactive && renderSpriteOverlay && (
                    <div
                      className="absolute top-1 left-1/2 -translate-x-1/2 z-30"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {renderSpriteOverlay('left')}
                    </div>
                  )}
                  {leftPortrait ? (
                    <img
                      src={leftPortrait}
                      alt={leftChar.name}
                      className="w-full h-full object-contain object-bottom block bg-transparent border-0 select-none"
                      style={{
                        ...buildSpriteTransformStyle(leftFraming),
                        filter: leftFilter,
                      }}
                      draggable={false}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400 font-mono text-[1.8cqh] bg-white/[0.03] border border-dashed border-white/15">
                      {leftChar.name}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT FRAMELESS SPRITE SLOT */}
            <div className="relative flex-1 h-full flex flex-col items-end justify-end overflow-visible">
              {rightChar && (
                <div
                  onPointerDown={
                    interactive && onSpritePointerDown
                      ? (e) => onSpritePointerDown('right', e)
                      : undefined
                  }
                  onWheel={
                    interactive && onSpriteWheel ? (e) => onSpriteWheel('right', e) : undefined
                  }
                  className={`relative overflow-visible bg-transparent border-0 transition-[transform,opacity] duration-200 w-[76%] max-w-[36cqh] h-[94%] ${
                    activeSide === 'right'
                      ? 'z-20 scale-[1.03] opacity-100 -translate-y-1'
                      : 'z-10 scale-[0.96] opacity-85 translate-y-1'
                  } ${interactiveSprites ? 'cursor-grab active:cursor-grabbing touch-none' : ''}`}
                >
                  {interactive && renderSpriteOverlay && (
                    <div
                      className="absolute top-1 left-1/2 -translate-x-1/2 z-30"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {renderSpriteOverlay('right')}
                    </div>
                  )}
                  {rightPortrait ? (
                    <img
                      src={rightPortrait}
                      alt={rightChar.name}
                      className="w-full h-full object-contain object-bottom block bg-transparent border-0 select-none"
                      style={{
                        ...buildSpriteTransformStyle(rightFraming),
                        filter: rightFilter,
                      }}
                      draggable={false}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400 font-mono text-[1.8cqh] bg-white/[0.03] border border-dashed border-white/15">
                      {rightChar.name}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 pointer-events-none" />
      )}

      {/* 4. Bottom Deck Overlay (monologue | datadoc | hidden | legacy fallback) */}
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

      {resolvedDeckMode === 'monologue' && (
        <footer className="relative z-[210] shrink-0 px-[4%] pb-[2.6%] pt-[1.2%]">
          <div
            onClick={onDialogueClick}
            className={`w-full bg-gradient-to-t from-[#040710]/96 via-[#070d1c]/92 to-[#070d1c]/82 border-t-2 border-cyan-400/65 px-[2.6cqh] py-[1.8cqh] shadow-[0_18px_48px_rgba(0,0,0,0.85)] ${
              onDialogueClick ? 'cursor-pointer hover:brightness-110 transition' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2 mb-[0.7cqh]">
              <div className="flex items-center gap-[1cqh]">
                <span className="h-[1.3cqh] w-[0.45cqh] bg-cyan-400 shrink-0" />
                <span className="font-mono font-bold uppercase tracking-[0.16em] text-[1.6cqh] text-cyan-200">
                  {bottomDeck?.header?.trim() || activeChar?.name || 'Narration'}
                </span>
              </div>
              {renderProgressBars()}
            </div>

            <p className="min-h-[4.2cqh] max-h-[11cqh] overflow-y-auto text-[2.25cqh] leading-[1.38] text-slate-100 font-sans tracking-wide whitespace-pre-wrap">
              {shownText || (
                <span className="text-[var(--spa-text-muted)] italic">
                  {embedded && !previewPlaying ? 'Click to write monologue text...' : ''}
                </span>
              )}
              {!typingDone && (
                <span className="inline-block w-[0.9cqh] h-[2.2cqh] ml-0.5 align-middle bg-[var(--spa-cyan)]" />
              )}
            </p>

            {showPlaybackFooter && (
              <div className="mt-[1.1cqh] pt-[0.9cqh] border-t border-white/10 flex items-center justify-between font-mono text-[1.5cqh] text-[var(--spa-text-secondary)]">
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
        </footer>
      )}

      {resolvedDeckMode === 'datadoc' && (
        <footer className="relative z-[210] shrink-0 px-[4%] pb-[2.6%] pt-[1.2%]">
          <div
            onClick={onDialogueClick}
            className={`w-full bg-[#040c14]/96 border-2 border-emerald-400/70 shadow-[0_18px_48px_rgba(0,0,0,0.88)] overflow-hidden ${
              onDialogueClick ? 'cursor-pointer hover:brightness-110 transition' : ''
            }`}
          >
            {/* Datadoc Terminal Header Strip */}
            <div className="px-[2.2cqh] py-[0.9cqh] bg-emerald-500/15 border-b border-emerald-400/45 flex items-center justify-between gap-2">
              <div className="flex items-center gap-[1cqh] min-w-0">
                <FileText className="size-[1.9cqh] text-emerald-300 shrink-0" />
                <span className="font-mono font-bold uppercase tracking-[0.18em] text-[1.6cqh] text-emerald-200 truncate">
                  {bottomDeck?.header?.trim() || 'INTERCEPT // TACTICAL DATADOC'}
                </span>
                <span className="px-[0.9cqh] py-[0.2cqh] bg-emerald-400/20 border border-emerald-400/50 font-mono text-[1.25cqh] font-bold uppercase text-emerald-200 shrink-0">
                  DECRYPTED
                </span>
              </div>
              {renderProgressBars()}
            </div>

            <div className="relative px-[2.4cqh] py-[1.6cqh]">
              <div
                className="pointer-events-none absolute inset-0 opacity-[0.07]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(0deg, rgba(52,211,153,0.6) 0px, rgba(52,211,153,0.6) 1px, transparent 1px, transparent 4px)',
                }}
              />
              <p className="relative min-h-[4.4cqh] max-h-[12cqh] overflow-y-auto font-mono text-[2.0cqh] leading-[1.42] text-emerald-100 whitespace-pre-wrap">
                {shownText || (
                  <span className="text-emerald-300/45 italic">
                    {embedded && !previewPlaying ? 'Click to write datadoc log entry...' : ''}
                  </span>
                )}
                {!typingDone && (
                  <span className="inline-block w-[0.9cqh] h-[2.0cqh] ml-0.5 align-middle bg-emerald-300" />
                )}
              </p>

              {showPlaybackFooter && (
                <div className="relative mt-[1.1cqh] pt-[0.9cqh] border-t border-emerald-400/25 flex items-center justify-between font-mono text-[1.45cqh] text-emerald-300/80">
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
        </footer>
      )}

      {resolvedDeckMode === 'legacy' && (
        <footer className="relative z-[210] shrink-0 px-[3.2%] pb-[2.4%] pt-[0.8%]">
          <div
            onClick={onDialogueClick}
            className={onDialogueClick ? 'cursor-pointer group' : undefined}
            title={onDialogueClick ? 'Click to edit in Dialogue Writer' : undefined}
          >
            <TacticalFrame
              variant="bulkhead"
              chamfer={embedded ? 'sm' : 'lg'}
              accent="cyan"
              factionColor={activeTheme.accentHex}
              className={`w-full shadow-[0_24px_64px_rgba(0,0,0,0.88)] ${
                onDialogueClick ? 'group-hover:brightness-110 transition' : ''
              }`}
              contentClassName="p-[2.2cqh] pl-[2.8cqh] bg-[rgba(10,14,24,0.95)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-[0.9cqh]">
                <div className="flex items-center gap-[1cqh]">
                  <span
                    className="size-[1.35cqh] shrink-0"
                    style={{ backgroundColor: activeTheme.accentHex }}
                  />
                  <span
                    className={`font-display font-extrabold uppercase tracking-[0.12em] text-[2.25cqh] ${activeTheme.nameClass}`}
                  >
                    {activeChar?.name || 'Command Relay'}
                  </span>
                  {!embedded && (
                    <Badge
                      variant="outline"
                      className={`h-[2.4cqh] px-[1cqh] text-[1.35cqh] ${activeTheme.badgeClass}`}
                    >
                      {activeTheme.label}
                    </Badge>
                  )}
                  {stageCue.radioFilter && (
                    <span className="h-[2.3cqh] px-[1cqh] text-[1.3cqh] inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono">
                      Subspace Comms
                    </span>
                  )}
                </div>

                {renderProgressBars()}
              </div>

              <p className="min-h-[4.4cqh] max-h-[11cqh] overflow-y-auto text-[2.15cqh] leading-[1.38] text-[var(--spa-text-primary)] font-sans tracking-wide whitespace-pre-wrap">
                {shownText || (
                  <span className="text-[var(--spa-text-muted)] italic">
                    {embedded && !previewPlaying ? 'Click here to write dialogue...' : ''}
                  </span>
                )}
                {!typingDone && (
                  <span className="inline-block w-[0.9cqh] h-[2.1cqh] ml-0.5 align-middle bg-[var(--spa-cyan)]" />
                )}
              </p>

              {showPlaybackFooter && (
                <div className="mt-[1.2cqh] pt-[0.9cqh] border-t border-[var(--spa-border-dim)] flex items-center justify-between font-mono text-[1.45cqh] text-[var(--spa-text-secondary)]">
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
                        <span>Tactical Text Feed</span>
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
            </TacticalFrame>
          </div>
        </footer>
      )}

      {/* Optional Interactive Authoring Overlay Slot (Step 3 handles/gizmos) */}
      {overlaySlot}
    </div>
  );
};
