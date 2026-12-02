// src/components/campaign/FullStageCutsceneOverlay.tsx
// Blocking Dual-Mode Narrative Overlay (Mode 1: Full-Stage Cutscene):
// - Dimmed atmospheric backdrop (or custom image URL)
// - Left & Right character portraits with active-speaker highlight vs listener dim/desaturation
// - Faction frame styling, stage cues (shake/flash), typewriter text, click/Space advance, and Skip
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { narrativeAudio } from '../../audio/narrativeAudio';
import { spAudio } from '../../audio/spacePiratesAudio';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneStageCue,
  NarrativeCharacter,
  SpriteFraming,
} from '../../services/campaignService';
import { isMediaUrlPath, resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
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

  // Typewriter reveal animation per beat (keyed on beatIdx + fullText so live framing slider drags never restart typing)
  useEffect(() => {
    if (!currentBeat) return;
    setRevealedCount(0);
    const total = fullText.length;
    if (total === 0) return;

    const startMs = performance.now();
    let rafId = 0;
    const step = (now: number) => {
      const elapsedSec = (now - startMs) / 1000;
      const chars = Math.min(total, Math.floor(elapsedSec * TYPEWRITER_CHARS_PER_SEC));
      setRevealedCount(chars);
      if (chars < total) {
        rafId = window.requestAnimationFrame(step);
      }
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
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

  // Play cutscene background music track while overlay is mounted
  useEffect(() => {
    const track = (cutscene.musicTrack || '').trim();
    if (track) {
      spAudio.startBGM(track);
    }
    return () => {
      spAudio.stopBGM();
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

  // Keyboard controls: Space / Enter advances, Escape skips
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        handleAdvance();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        narrativeAudio.stop();
        onComplete();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleAdvance, onComplete]);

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
            <span className="px-2.5 py-1 rounded-md bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-mono font-bold uppercase tracking-wider">
              {previewBadge}
            </span>
          )}
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-cyan-300/85">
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
              <button
                type="button"
                disabled={beatIdx <= 0}
                onClick={() => setBeatIdx((b) => Math.max(0, b - 1))}
                className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] disabled:opacity-35 border border-white/15 text-[11px] font-mono uppercase text-slate-200 cursor-pointer"
              >
                ◀ Beat
              </button>
              <button
                type="button"
                disabled={beatIdx >= orderedBeats.length - 1}
                onClick={() => setBeatIdx((b) => Math.min(orderedBeats.length - 1, b + 1))}
                className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] disabled:opacity-35 border border-white/15 text-[11px] font-mono uppercase text-slate-200 cursor-pointer"
              >
                Beat ▶
              </button>
              <button
                type="button"
                onClick={() => setFramingDockOpen((v) => !v)}
                className={`px-3 py-1.5 rounded-lg border text-[11px] font-mono font-bold uppercase cursor-pointer transition ${
                  framingDockOpen
                    ? 'bg-amber-400 border-amber-300 text-slate-950'
                    : 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                }`}
              >
                {framingDockOpen ? 'Hide Framing' : 'Sprite Framing'}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleSkip}
            className="px-4 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.16] border border-white/15 text-xs font-mono font-bold uppercase tracking-wider text-slate-200 transition cursor-pointer"
          >
            Skip [Esc]
          </button>
        </div>
      </header>

      {/* Studio Live Preview Floating Sprite Framing Controls */}
      {onUpdateBeatFraming && framingDockOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="fixed top-20 right-6 z-[90] w-72 rounded-2xl bg-[#070c1a]/94 backdrop-blur-xl border-2 border-amber-400/55 p-3.5 shadow-2xl flex flex-col gap-2.5 cursor-default"
        >
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
              Beat #{beatIdx + 1} Sprite Framing
            </span>
            <div className="inline-flex rounded-lg overflow-hidden border border-white/15 text-[10px] font-mono">
              <button
                type="button"
                onClick={() => setFramingTargetSide('left')}
                className={`px-2 py-0.5 uppercase cursor-pointer ${
                  framingTargetSide === 'left'
                    ? 'bg-emerald-400 text-slate-950 font-bold'
                    : 'bg-white/5 text-slate-400'
                }`}
              >
                Left
              </button>
              <button
                type="button"
                onClick={() => setFramingTargetSide('right')}
                className={`px-2 py-0.5 uppercase cursor-pointer ${
                  framingTargetSide === 'right'
                    ? 'bg-cyan-400 text-slate-950 font-bold'
                    : 'bg-white/5 text-slate-400'
                }`}
              >
                Right
              </button>
            </div>
          </div>

          <label className="flex flex-col gap-1 text-[10px] font-mono text-slate-300">
            <div className="flex justify-between">
              <span>Scale</span>
              <span className="text-cyan-300 font-bold">{activeEditFraming.scale.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={3.0}
              step={0.05}
              value={activeEditFraming.scale}
              onChange={(e) => patchActiveFraming({ scale: Number(e.target.value) })}
              className="w-full accent-amber-400 cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-1 text-[10px] font-mono text-slate-300">
            <div className="flex justify-between">
              <span>X Offset</span>
              <span className="text-cyan-300 font-bold">{Math.round(activeEditFraming.offsetX)}%</span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={1}
              value={activeEditFraming.offsetX}
              onChange={(e) => patchActiveFraming({ offsetX: Number(e.target.value) })}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-1 text-[10px] font-mono text-slate-300">
            <div className="flex justify-between">
              <span>Y Offset</span>
              <span className="text-cyan-300 font-bold">{Math.round(activeEditFraming.offsetY)}%</span>
            </div>
            <input
              type="range"
              min={-100}
              max={100}
              step={1}
              value={activeEditFraming.offsetY}
              onChange={(e) => patchActiveFraming({ offsetY: Number(e.target.value) })}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </label>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => patchActiveFraming({ flipX: !activeEditFraming.flipX })}
              className={`flex-1 py-1.5 rounded-lg border text-[10px] font-mono font-bold uppercase cursor-pointer transition ${
                activeEditFraming.flipX
                  ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                  : 'bg-white/5 border-white/15 text-slate-300'
              }`}
            >
              ⇄ Flip Horizontal: {activeEditFraming.flipX ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1 pt-1 border-t border-white/10 text-[9px] font-mono">
            <button
              type="button"
              onClick={() => patchActiveFraming({ scale: 1.0, offsetX: 0, offsetY: 0 })}
              className="py-1 rounded bg-white/5 hover:bg-white/12 text-slate-200 cursor-pointer"
            >
              Bust
            </button>
            <button
              type="button"
              onClick={() => patchActiveFraming({ scale: 1.25, offsetX: 0, offsetY: 12 })}
              className="py-1 rounded bg-white/5 hover:bg-white/12 text-slate-200 cursor-pointer"
            >
              3/4
            </button>
            <button
              type="button"
              onClick={() => patchActiveFraming({ scale: 1.75, offsetX: 0, offsetY: 28 })}
              className="py-1 rounded bg-white/5 hover:bg-white/12 text-slate-200 cursor-pointer"
            >
              Close
            </button>
            <button
              type="button"
              onClick={() =>
                patchActiveFraming(defaultSpriteFraming(framingTargetSide === 'right'))
              }
              className="py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 cursor-pointer"
            >
              Reset
            </button>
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
                className={`relative w-52 sm:w-68 transition-all duration-300 ${
                  activeSide === 'left'
                    ? 'scale-105 opacity-100 brightness-105 saturate-110 -translate-y-2'
                    : 'scale-95 opacity-55 brightness-50 saturate-50 translate-y-2'
                }`}
              >
                <div
                  className={`relative rounded-2xl overflow-hidden border-2 bg-[#070d1c]/90 ${leftTheme.borderClass}`}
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
                  <div className="px-3 py-2 bg-[#050914]/92 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className={`font-display text-sm font-bold uppercase tracking-wide truncate ${leftTheme.nameClass}`}>
                      {leftChar.name}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono uppercase ${leftTheme.badgeClass}`}>
                      {currentBeat.leftExpression || 'neutral'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT STAGE SLOT */}
          <div className="flex flex-col items-end">
            {rightChar && (
              <div
                className={`relative w-52 sm:w-68 transition-all duration-300 ${
                  activeSide === 'right'
                    ? 'scale-105 opacity-100 brightness-105 saturate-110 -translate-y-2'
                    : 'scale-95 opacity-55 brightness-50 saturate-50 translate-y-2'
                }`}
              >
                <div
                  className={`relative rounded-2xl overflow-hidden border-2 bg-[#070d1c]/90 ${rightTheme.borderClass}`}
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
                  <div className="px-3 py-2 bg-[#050914]/92 border-t border-white/10 flex items-center justify-between gap-2">
                    <span className={`font-display text-sm font-bold uppercase tracking-wide truncate ${rightTheme.nameClass}`}>
                      {rightChar.name}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded border text-[9px] font-mono uppercase ${rightTheme.badgeClass}`}>
                      {currentBeat.rightExpression || 'neutral'}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Bottom Dialogue Box */}
      <footer className="relative z-10 px-6 pb-7 pt-2">
        <div
          className={`max-w-5xl mx-auto rounded-2xl bg-[#070b18]/94 backdrop-blur-xl border-2 ${activeTheme.borderClass} p-5 sm:p-6 shadow-2xl`}
          style={{ boxShadow: activeTheme.glowStyle }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
            <div className="flex items-center gap-2.5">
              <span
                className="w-2.5 h-2.5 rounded-full animate-pulse"
                style={{ backgroundColor: activeTheme.accentHex }}
              />
              <span className={`font-display text-base sm:text-lg font-extrabold uppercase tracking-[0.12em] ${activeTheme.nameClass}`}>
                {activeChar?.name || 'Command Relay'}
              </span>
              <span className={`px-2 py-0.5 rounded border text-[10px] font-mono uppercase ${activeTheme.badgeClass}`}>
                {activeTheme.label}
              </span>
              {stageCue.radioFilter && (
                <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/35 text-cyan-200 text-[10px] font-mono uppercase">
                  Subspace Comms
                </span>
              )}
            </div>

            {/* Beat progress dots */}
            <div className="flex items-center gap-1.5">
              {orderedBeats.map((b, i) => (
                <span
                  key={b.id || i}
                  className={`h-1.5 rounded-full transition-all ${
                    i === beatIdx
                      ? 'w-5 bg-cyan-300'
                      : i < beatIdx
                      ? 'w-2 bg-emerald-400/70'
                      : 'w-2 bg-white/20'
                  }`}
                />
              ))}
            </div>
          </div>

          <p className="min-h-[3.5rem] text-sm sm:text-base text-slate-100 leading-relaxed font-sans tracking-wide">
            {fullText.slice(0, revealedCount)}
            {!isTypingDone && (
              <span className="inline-block w-2 h-4 ml-0.5 align-middle bg-cyan-300 animate-pulse" />
            )}
          </p>

          <div className="mt-3 pt-2.5 border-t border-white/[0.08] flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>
              {currentBeat.audioPath ? '🔊 Voice Active' : '📡 Tactical Text Feed'}
            </span>
            <span className="text-cyan-300 font-bold uppercase tracking-wider">
              {!isTypingDone
                ? 'Click / Space to Complete'
                : beatIdx + 1 < orderedBeats.length
                ? 'Click / Space for Next ▶'
                : 'Click / Space to Continue ▶'}
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
