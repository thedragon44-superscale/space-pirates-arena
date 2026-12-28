// src/components/campaign/FullStageCutsceneOverlay.tsx
// Blocking Dual-Mode Narrative Overlay (Mode 1: Full-Stage Cutscene):
// - Dimmed atmospheric backdrop (or custom image URL)
// - Left & Right character portraits with active-speaker highlight vs listener dim/desaturation
// - Faction frame styling, stage cues (shake/flash), typewriter text, click/Space advance, and Skip
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  FlipHorizontal2,
  Radio,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import { BGM_TRACK_NONE, isLegacyRemovedBgmKey } from '../../audio/bgmCatalog';
import { narrativeAudio } from '../../audio/narrativeAudio';
import { spAudio } from '../../audio/spacePiratesAudio';
import { useSettingsStore } from '../../config/settingsStore';
import { useHideGlobalNav } from '../../config/shellStore';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneStageCue,
  NarrativeCharacter,
  SpriteFraming,
} from '../../services/campaignService';
import { isMediaUrlPath, resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  TacticalFrame,
  TacticalKeycap,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  getFactionTheme,
  mergeSpriteFraming,
  resolveBackdropStyle,
  resolveExpressionFraming,
  resolvePortraitPath,
} from './factionStyles';

export interface FullStageCutsceneOverlayProps {
  cutscene: Cutscene;
  characters: NarrativeCharacter[];
  onComplete: () => void;
  previewBadge?: string;
  initialBeatIdx?: number;
  onUpdateBeatFraming?: (beatIdx: number, side: 'left' | 'right', framing: SpriteFraming) => void;
}

const TYPEWRITER_CHARS_PER_SEC = 58;

export const FullStageCutsceneOverlay: React.FC<FullStageCutsceneOverlayProps> = ({
  cutscene,
  characters,
  onComplete,
  previewBadge,
  initialBeatIdx = 0,
  onUpdateBeatFraming,
}) => {
  useHideGlobalNav(true);

  const orderedBeats = useMemo<CutsceneBeat[]>(
    () => [...(cutscene.beats || [])].sort((a, b) => a.beatOrder - b.beatOrder),
    [cutscene.beats]
  );

  const charById = useMemo(() => {
    const map = new Map<number, NarrativeCharacter>();
    for (const c of characters) map.set(c.id, c);
    return map;
  }, [characters]);

  const [beatIdx, setBeatIdx] = useState<number>(() =>
    Math.max(0, Math.min(initialBeatIdx, Math.max(0, orderedBeats.length - 1)))
  );
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [shaking, setShaking] = useState<boolean>(false);
  const [framingDockOpen, setFramingDockOpen] = useState<boolean>(Boolean(onUpdateBeatFraming));
  const [framingTargetSide, setFramingTargetSide] = useState<'left' | 'right'>('left');
  const playbackCancelRef = useRef<(() => void) | null>(null);
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const currentBeat = orderedBeats[beatIdx] || null;
  const fullText = currentBeat?.dialogueText || '';
  const isTypingDone = revealedCount >= fullText.length;

  const stageCue = useMemo<CutsceneStageCue>(() => {
    if (!currentBeat?.stageCueJson || typeof currentBeat.stageCueJson !== 'object') return {};
    return currentBeat.stageCueJson as CutsceneStageCue;
  }, [currentBeat]);

  // Reset if cutscene changes
  useEffect(() => {
    setBeatIdx(Math.max(0, Math.min(initialBeatIdx, Math.max(0, orderedBeats.length - 1))));
    setRevealedCount(0);
  }, [cutscene.id, initialBeatIdx, orderedBeats.length]);

  // If cutscene has zero beats, auto-complete cleanly
  useEffect(() => {
    if (orderedBeats.length === 0) {
      onComplete();
    }
  }, [orderedBeats.length, onComplete]);

  const beatAudioPath = currentBeat?.audioPath || '';
  const hasScreenShake = Boolean(stageCue.screenShake);
  const hasRadioFilter = Boolean(stageCue.radioFilter);

  const typewriterRafRef = useRef<number>(0);
  const typewriterSkippedRef = useRef<boolean>(false);

  // Typewriter reveal animation per beat (keyed on beatIdx + fullText so live framing slider drags never restart typing)
  useEffect(() => {
    if (!currentBeat) return;
    typewriterSkippedRef.current = false;
    setRevealedCount(0);
    const total = fullText.length;
    if (total === 0) return;

    const startMs = performance.now();
    const step = (now: number) => {
      if (typewriterSkippedRef.current) return;
      const elapsedSec = (now - startMs) / 1000;
      const chars = Math.min(total, Math.floor(elapsedSec * TYPEWRITER_CHARS_PER_SEC));
      setRevealedCount(chars);
      if (chars < total) {
        typewriterRafRef.current = window.requestAnimationFrame(step);
      } else {
        typewriterRafRef.current = 0;
      }
    };
    typewriterRafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (typewriterRafRef.current) {
        window.cancelAnimationFrame(typewriterRafRef.current);
        typewriterRafRef.current = 0;
      }
    };
  }, [beatIdx, fullText]);

  // Trigger screen shake stage cue on beat entry
  useEffect(() => {
    if (hasScreenShake) {
      setShaking(true);
      const t = window.setTimeout(() => setShaking(false), 420);
      return () => window.clearTimeout(t);
    }
    setShaking(false);
    return undefined;
  }, [beatIdx, hasScreenShake]);

  // Trigger audio voice line on beat entry (does not restart when dragging framing sliders)
  useEffect(() => {
    if (!fullText && !beatAudioPath) return;
    playbackCancelRef.current?.();
    const handle = narrativeAudio.playVoiceLine({
      audioPath: beatAudioPath,
      dialogueText: fullText,
      radioFilter: hasRadioFilter,
    });
    playbackCancelRef.current = handle.cancel;
    return () => {
      handle.cancel();
    };
  }, [beatIdx, beatAudioPath, fullText, hasRadioFilter]);

  // Play cutscene background music track while overlay is mounted (only stop if started)
  useEffect(() => {
    const track = (cutscene.musicTrack || '').trim();
    if (!track || track === BGM_TRACK_NONE || isLegacyRemovedBgmKey(track)) return;
    spAudio.unlock();
    const sessionId = spAudio.startBGM(track);
    return () => {
      if (sessionId) spAudio.stopBGM(sessionId);
    };
  }, [cutscene.musicTrack]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      playbackCancelRef.current?.();
      narrativeAudio.stop();
    };
  }, []);

  const handleAdvance = useCallback(() => {
    if (!currentBeat) {
      narrativeAudio.stop();
      onComplete();
      return;
    }
    if (!isTypingDone) {
      typewriterSkippedRef.current = true;
      if (typewriterRafRef.current) {
        window.cancelAnimationFrame(typewriterRafRef.current);
        typewriterRafRef.current = 0;
      }
      setRevealedCount(fullText.length);
      return;
    }
    if (beatIdx + 1 < orderedBeats.length) {
      setBeatIdx((prev) => prev + 1);
    } else {
      narrativeAudio.stop();
      onComplete();
    }
  }, [currentBeat, isTypingDone, fullText.length, beatIdx, orderedBeats.length, onComplete]);

  const handleSkip = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      narrativeAudio.stop();
      onComplete();
    },
    [onComplete]
  );

  // Keyboard controls: Space / Enter advances, Escape skips (capture phase prevents underlying listeners)
  useHotkeys(
    'space, enter',
    (e) => {
      e.stopPropagation();
      handleAdvance();
    },
    {
      preventDefault: true,
      eventListenerOptions: { capture: true },
      ignoreEventWhen: (e) =>
        e.repeat ||
        (e.target instanceof HTMLElement &&
          e.target.closest(
            'button, a, input, textarea, select, [role="button"], [role="switch"], [role="slider"], [role="radio"]'
          ) !== null),
    }
  );

  useHotkeys(
    'escape',
    (e) => {
      e.stopPropagation();
      narrativeAudio.stop();
      onComplete();
    },
    {
      preventDefault: true,
      enableOnFormTags: true,
      eventListenerOptions: { capture: true },
      ignoreEventWhen: (e) => e.repeat,
    }
  );

  if (!currentBeat) return null;

  const leftChar = currentBeat.leftCharacterId ? charById.get(currentBeat.leftCharacterId) || null : null;
  const rightChar = currentBeat.rightCharacterId ? charById.get(currentBeat.rightCharacterId) || null : null;
  const activeSide = currentBeat.activeSide === 'right' ? 'right' : 'left';
  const activeChar = activeSide === 'right' ? rightChar || leftChar : leftChar || rightChar;
  const activeTheme = getFactionTheme(activeChar?.frameStyle);

  const leftPortrait = resolvePortraitPath(leftChar, currentBeat.leftExpression);
  const rightPortrait = resolvePortraitPath(rightChar, currentBeat.rightExpression);
  const leftTheme = getFactionTheme(leftChar?.frameStyle);
  const rightTheme = getFactionTheme(rightChar?.frameStyle);

  const leftFraming = mergeSpriteFraming(
    resolveExpressionFraming(leftChar, currentBeat.leftExpression, 'stage', false),
    stageCue.leftFraming
  );
  const rightFraming = mergeSpriteFraming(
    resolveExpressionFraming(rightChar, currentBeat.rightExpression, 'stage', true),
    stageCue.rightFraming
  );
  const activeEditFraming = framingTargetSide === 'right' ? rightFraming : leftFraming;

  const patchActiveFraming = (patch: Partial<SpriteFraming>) => {
    if (!onUpdateBeatFraming) return;
    onUpdateBeatFraming(beatIdx, framingTargetSide, {
      ...activeEditFraming,
      ...patch,
    });
  };

  const backdropVal = stageCue.backdropOverride || cutscene.defaultBackdropPath;
  const isImageBackdrop = isMediaUrlPath(backdropVal);
  const resolvedBackdropImg = isImageBackdrop ? resolveNarrativeMediaUrl(backdropVal) : '';

  return (
    <TooltipProvider delay={150}>
      <div
        onClick={handleAdvance}
        className="fixed inset-0 z-[80] flex flex-col justify-between overflow-hidden select-none cursor-pointer"
        style={{
          background: isImageBackdrop ? '#050811' : resolveBackdropStyle(backdropVal),
        }}
      >
        {/* Optional custom image backdrop */}
        {isImageBackdrop && resolvedBackdropImg && (
          <img
            src={resolvedBackdropImg}
            alt=""
            className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-55"
          />
        )}

        {/* Dimmed vignette & subtle tactical scanlines */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#03060f] via-[#040814]/55 to-[#03060f]/80" />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'repeating-linear-gradient(0deg, rgba(255,255,255,0.4) 0px, rgba(255,255,255,0.4) 1px, transparent 1px, transparent 4px)',
          }}
        />

        {/* Top Cutscene Header Bar */}
        <header className="relative z-10 px-6 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {previewBadge && (
              <Badge
                variant="outline"
                className="h-6 px-2.5 bg-amber-500/20 border-amber-400/50 text-amber-200 text-[10px] font-bold"
              >
                {previewBadge}
              </Badge>
            )}
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-cyan-300/85 tabular-nums">
                Tactical Transmission · Beat {beatIdx + 1} / {orderedBeats.length}
              </div>
              <h2 className="font-display text-lg sm:text-xl font-bold uppercase tracking-wider text-white">
                {cutscene.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
            {onUpdateBeatFraming && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={beatIdx <= 0}
                  onClick={() => setBeatIdx((b) => Math.max(0, b - 1))}
                  className="bg-white/[0.08] hover:bg-white/[0.16] border-white/15 text-[11px] font-mono uppercase text-slate-200 cursor-pointer"
                >
                  <ChevronLeft className="size-3.5" />
                  <span>Beat</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={beatIdx >= orderedBeats.length - 1}
                  onClick={() => setBeatIdx((b) => Math.min(orderedBeats.length - 1, b + 1))}
                  className="bg-white/[0.08] hover:bg-white/[0.16] border-white/15 text-[11px] font-mono uppercase text-slate-200 cursor-pointer"
                >
                  <span>Beat</span>
                  <ChevronRight className="size-3.5" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFramingDockOpen((v) => !v)}
                  className={`text-[11px] font-mono font-bold uppercase cursor-pointer ${
                    framingDockOpen
                      ? 'bg-amber-400 hover:bg-amber-300 border-amber-300 text-slate-950 hover:text-slate-950'
                      : 'bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200 hover:text-amber-100'
                  }`}
                >
                  <SlidersHorizontal className="size-3.5" />
                  <span>{framingDockOpen ? 'Hide Framing' : 'Sprite Framing'}</span>
                </Button>
              </>
            )}

            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon-sm"
                    aria-label={audioMuted ? 'Unmute Cutscene Audio' : 'Mute Cutscene Audio'}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      const nextMuted = !audioMuted;
                      setSetting('audioMuted', nextMuted);
                      if (nextMuted) {
                        narrativeAudio.stop();
                      }
                    }}
                    className={
                      audioMuted
                        ? 'bg-rose-500/18 hover:bg-rose-500/28 border-rose-400/50 text-rose-200 hover:text-rose-100 cursor-pointer'
                        : 'bg-white/[0.08] hover:bg-white/[0.16] border-white/15 text-slate-200 hover:text-white cursor-pointer'
                    }
                  />
                }
              >
                {audioMuted ? (
                  <VolumeX className="size-3.5" />
                ) : (
                  <Volume2 className="size-3.5" />
                )}
              </TooltipTrigger>
              <TooltipContent side="bottom" className="font-mono text-[10px]">
                {audioMuted ? 'Audio: MUTED — Click to unmute' : 'Audio: ON — Click to mute'}
              </TooltipContent>
            </Tooltip>

            <ChamferButton
              type="button"
              variant="telemetry"
              size="sm"
              onClick={handleSkip}
            >
              <SkipForward className="size-3.5 text-[var(--spa-cyan)]" />
              <span>Skip</span>
              <TacticalKeycap hotkey="ESC" size="xs" />
            </ChamferButton>
          </div>
        </header>

        {/* Studio Live Preview Floating Sprite Framing Controls */}
        {onUpdateBeatFraming && framingDockOpen && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed top-20 right-6 z-[90] w-72 rounded-none bg-[#070c1a]/96 border border-amber-400/55 p-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex flex-col gap-3 cursor-default"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
                Beat #{beatIdx + 1} Sprite Framing
              </span>
              <ToggleGroup
                multiple={false}
                value={[framingTargetSide]}
                onValueChange={(nextValues) => {
                  if (nextValues.length === 0) return;
                  const side = nextValues[0];
                  if (side === 'left' || side === 'right') {
                    setFramingTargetSide(side);
                  }
                }}
                aria-label="Sprite Framing Side"
                className="border border-white/15 bg-black/40 p-0.5"
              >
                <ToggleGroupItem
                  value="left"
                  size="xs"
                  className="h-5 px-2 text-[9px] font-mono uppercase text-slate-400 hover:text-white data-pressed:bg-emerald-400 data-pressed:text-slate-950 data-pressed:font-bold"
                >
                  Left
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="right"
                  size="xs"
                  className="h-5 px-2 text-[9px] font-mono uppercase text-slate-400 hover:text-white data-pressed:bg-cyan-400 data-pressed:text-slate-950 data-pressed:font-bold"
                >
                  Right
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="flex flex-col gap-1.5 text-[10px] font-mono text-slate-300">
              <div className="flex justify-between">
                <Label className="text-[10px] font-mono text-slate-300">Scale</Label>
                <span className="text-cyan-300 font-bold tabular-nums">
                  {activeEditFraming.scale.toFixed(2)}×
                </span>
              </div>
              <Slider
                aria-label="Sprite Scale"
                min={50}
                max={300}
                step={5}
                value={Math.round(activeEditFraming.scale * 100)}
                onValueChange={(val) => {
                  const pct = Array.isArray(val) ? val[0] : val;
                  patchActiveFraming({ scale: Number((pct / 100).toFixed(2)) });
                }}
              />
            </div>

            <div className="flex flex-col gap-1.5 text-[10px] font-mono text-slate-300">
              <div className="flex justify-between">
                <Label className="text-[10px] font-mono text-slate-300">X Offset</Label>
                <span className="text-cyan-300 font-bold tabular-nums">
                  {Math.round(activeEditFraming.offsetX)}%
                </span>
              </div>
              <Slider
                aria-label="Sprite X Offset"
                min={-100}
                max={100}
                step={1}
                value={Math.round(activeEditFraming.offsetX)}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : val;
                  patchActiveFraming({ offsetX: next });
                }}
              />
            </div>

            <div className="flex flex-col gap-1.5 text-[10px] font-mono text-slate-300">
              <div className="flex justify-between">
                <Label className="text-[10px] font-mono text-slate-300">Y Offset</Label>
                <span className="text-cyan-300 font-bold tabular-nums">
                  {Math.round(activeEditFraming.offsetY)}%
                </span>
              </div>
              <Slider
                aria-label="Sprite Y Offset"
                min={-100}
                max={100}
                step={1}
                value={Math.round(activeEditFraming.offsetY)}
                onValueChange={(val) => {
                  const next = Array.isArray(val) ? val[0] : val;
                  patchActiveFraming({ offsetY: next });
                }}
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/10">
              <Label
                htmlFor="cutscene-framing-flipx"
                className="text-[10px] font-mono uppercase text-slate-300 cursor-pointer"
              >
                <FlipHorizontal2 className="size-3 text-cyan-300" />
                <span>Flip Horizontal</span>
              </Label>
              <Switch
                id="cutscene-framing-flipx"
                size="sm"
                checked={activeEditFraming.flipX}
                onCheckedChange={(checked) => patchActiveFraming({ flipX: checked })}
              />
            </div>

            <div className="grid grid-cols-4 gap-1 pt-1 border-t border-white/10">
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => patchActiveFraming({ scale: 1.0, offsetX: 0, offsetY: 0 })}
                className="h-6 px-1 bg-white/5 hover:bg-white/12 border-white/12 text-[9px] font-mono text-slate-200 cursor-pointer"
              >
                Bust
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => patchActiveFraming({ scale: 1.25, offsetX: 0, offsetY: 12 })}
                className="h-6 px-1 bg-white/5 hover:bg-white/12 border-white/12 text-[9px] font-mono text-slate-200 cursor-pointer"
              >
                3/4
              </Button>
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => patchActiveFraming({ scale: 1.75, offsetX: 0, offsetY: 28 })}
                className="h-6 px-1 bg-white/5 hover:bg-white/12 border-white/12 text-[9px] font-mono text-slate-200 cursor-pointer"
              >
                Close
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="xs"
                onClick={() =>
                  patchActiveFraming(defaultSpriteFraming(framingTargetSide === 'right'))
                }
                className="h-6 px-1 border border-rose-500/35 bg-rose-500/15 hover:bg-rose-500/25 text-[9px] font-mono text-rose-200 cursor-pointer"
              >
                Reset
              </Button>
            </div>
          </div>
        )}

        {/* Center Dual-Portrait Stage */}
        <div
          className={`relative z-10 flex-1 flex items-end justify-center px-6 sm:px-14 pb-4 transition-transform duration-150 ${
            shaking ? 'translate-x-1 -translate-y-0.5' : ''
          }`}
        >
          <div className="w-full max-w-5xl grid grid-cols-2 gap-8 sm:gap-16 items-end">
            {/* LEFT STAGE SLOT */}
            <div className="flex flex-col items-start">
              {leftChar && (
                <div
                  className={`relative w-52 sm:w-68 transition-[transform,opacity,filter] duration-300 ${
                    activeSide === 'left'
                      ? 'scale-105 opacity-100 brightness-105 saturate-110 -translate-y-2'
                      : 'scale-95 opacity-55 brightness-50 saturate-50 translate-y-2'
                  }`}
                >
                  <div
                    className={`relative rounded-none overflow-hidden border-2 bg-[#070d1c]/94 ${leftTheme.borderClass}`}
                    style={{
                      boxShadow: activeSide === 'left' ? leftTheme.glowStyle : 'none',
                    }}
                  >
                    <div className={`h-1 w-full bg-gradient-to-r ${leftTheme.barGradient}`} />
                    <div className="w-full aspect-[5/6] overflow-hidden bg-[#040814]">
                      {leftPortrait ? (
                        <img
                          src={leftPortrait}
                          alt={leftChar.name}
                          className="w-full h-full object-cover object-top block"
                          style={buildSpriteTransformStyle(leftFraming)}
                          draggable={false}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-500 font-mono text-xs">
                          {leftChar.name}
                        </div>
                      )}
                    </div>
                    <div className="px-3 py-2 bg-[#050914]/95 border-t border-white/10 flex items-center justify-between gap-2">
                      <span
                        className={`font-display text-sm font-bold uppercase tracking-wide truncate ${leftTheme.nameClass}`}
                      >
                        {leftChar.name}
                      </span>
                      <Badge
                        variant="outline"
                        className={`h-4 px-1.5 py-0 text-[9px] ${leftTheme.badgeClass}`}
                      >
                        {currentBeat.leftExpression || 'neutral'}
                      </Badge>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* RIGHT STAGE SLOT */}
            <div className="flex flex-col items-end">
              {rightChar && (
                <div
                  className={`relative w-52 sm:w-68 transition-[transform,opacity,filter] duration-300 ${
                    activeSide === 'right'
                      ? 'scale-105 opacity-100 brightness-105 saturate-110 -translate-y-2'
                      : 'scale-95 opacity-55 brightness-50 saturate-50 translate-y-2'
                  }`}
                >
                  <div
                    className={`relative rounded-none overflow-hidden border-2 bg-[#070d1c]/94 ${rightTheme.borderClass}`}
                    style={{
                      boxShadow: activeSide === 'right' ? rightTheme.glowStyle : 'none',
                    }}
                  >
                    <div className={`h-1 w-full bg-gradient-to-l ${rightTheme.barGradient}`} />
                    <div className="w-full aspect-[5/6] overflow-hidden bg-[#040814]">
                      {rightPortrait ? (
                        <img
                          src={rightPortrait}
                          alt={rightChar.name}
                          className="w-full h-full object-cover object-top block"
                          style={buildSpriteTransformStyle(rightFraming)}
                          draggable={false}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-500 font-mono text-xs">
                          {rightChar.name}
                        </div>
                      )}
                    </div>
                    <div className="px-3 py-2 bg-[#050914]/95 border-t border-white/10 flex items-center justify-between gap-2">
                      <span
                        className={`font-display text-sm font-bold uppercase tracking-wide truncate ${rightTheme.nameClass}`}
                      >
                        {rightChar.name}
                      </span>
                      <Badge
                        variant="outline"
                        className={`h-4 px-1.5 py-0 text-[9px] ${rightTheme.badgeClass}`}
                      >
                        {currentBeat.rightExpression || 'neutral'}
                      </Badge>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Bulkhead Dialogue Box */}
        <footer className="relative z-10 px-6 pb-7 pt-2">
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="cyan"
            factionColor={activeTheme.accentHex}
            className="max-w-5xl mx-auto shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
            contentClassName="p-5 sm:p-6 pl-6 sm:pl-7 bg-[rgba(10,14,24,0.96)]"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2.5">
                <span
                  className="size-2.5 shrink-0"
                  style={{ backgroundColor: activeTheme.accentHex }}
                />
                <span
                  className={`font-display text-base sm:text-lg font-extrabold uppercase tracking-[0.12em] ${activeTheme.nameClass}`}
                >
                  {activeChar?.name || 'Command Relay'}
                </span>
                <Badge
                  variant="outline"
                  className={`h-5 px-2 text-[10px] ${activeTheme.badgeClass}`}
                >
                  {activeTheme.label}
                </Badge>
                {stageCue.radioFilter && (
                  <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-mono text-[10px]">
                    Subspace Comms
                  </span>
                )}
              </div>

              {/* Beat progress bars */}
              <div className="flex items-center gap-1.5">
                {orderedBeats.map((b, i) => (
                  <span
                    key={b.id || i}
                    className={`h-1.5 ${
                      i === beatIdx
                        ? 'w-5 bg-[var(--spa-cyan)]'
                        : i < beatIdx
                        ? 'w-2 bg-[var(--spa-emerald)]'
                        : 'w-2 bg-[var(--spa-border-dim)]'
                    }`}
                  />
                ))}
              </div>
            </div>

            <p className="min-h-[3.5rem] text-sm sm:text-base text-[var(--spa-text-primary)] leading-relaxed font-sans tracking-wide">
              {fullText.slice(0, revealedCount)}
              {!isTypingDone && (
                <span className="inline-block w-2 h-4 ml-0.5 align-middle bg-[var(--spa-cyan)]" />
              )}
            </p>

            <div className="mt-3 pt-2.5 border-t border-[var(--spa-border-dim)] flex items-center justify-between text-[11px] font-mono text-[var(--spa-text-secondary)]">
              <span className="inline-flex items-center gap-1.5">
                {currentBeat.audioPath ? (
                  <>
                    {audioMuted ? (
                      <VolumeX className="size-3.5 text-[#ff8aa0]" />
                    ) : (
                      <Volume2 className="size-3.5 text-[var(--spa-emerald)]" />
                    )}
                    <span>{audioMuted ? 'Voice Muted' : 'Voice Active'}</span>
                  </>
                ) : (
                  <>
                    <Radio className="size-3.5 text-[var(--spa-cyan)]" />
                    <span>Tactical Text Feed</span>
                  </>
                )}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[var(--spa-cyan)] font-bold uppercase tracking-wider">
                <TacticalKeycap hotkey="SPACE" size="xs" />
                <span>
                  {!isTypingDone
                    ? 'Complete'
                    : beatIdx + 1 < orderedBeats.length
                    ? 'Next Beat'
                    : 'Continue'}
                </span>
                {isTypingDone && <ChevronRight className="size-3.5" />}
              </span>
            </div>
          </TacticalFrame>
        </footer>
      </div>
    </TooltipProvider>
  );
};
