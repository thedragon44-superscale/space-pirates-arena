// src/components/campaign/FullStageCutsceneOverlay.tsx
// Blocking Full-Stage Cutscene Overlay: renders CutsceneStageCanvas with
// typewriter playback, screen shake, voice/BGM audio, Space/Enter advance, and Escape skip.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SkipForward, Volume2, VolumeX } from 'lucide-react';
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
} from '../../services/campaignService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ChamferButton, TacticalKeycap } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  CutsceneStageCanvas,
  resolveBeatDeckText,
} from './CutsceneStageCanvas';

export { CutsceneStageCanvas, type CutsceneStageCanvasProps } from './CutsceneStageCanvas';

export interface FullStageCutsceneOverlayProps {
  cutscene: Cutscene;
  characters: NarrativeCharacter[];
  onComplete: () => void;
  previewBadge?: string;
  initialBeatIdx?: number;
}

const TYPEWRITER_CHARS_PER_SEC = 58;

export const FullStageCutsceneOverlay: React.FC<FullStageCutsceneOverlayProps> = ({
  cutscene,
  characters,
  onComplete,
  previewBadge,
  initialBeatIdx = 0,
}) => {
  useHideGlobalNav(true);

  const orderedBeats = useMemo<CutsceneBeat[]>(
    () => [...(cutscene.beats || [])].sort((a, b) => a.beatOrder - b.beatOrder),
    [cutscene.beats]
  );

  const [beatIdx, setBeatIdx] = useState<number>(() =>
    Math.max(0, Math.min(initialBeatIdx, Math.max(0, orderedBeats.length - 1)))
  );
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [shaking, setShaking] = useState<boolean>(false);
  const playbackCancelRef = useRef<(() => void) | null>(null);
  const sfxCancelRef = useRef<(() => void) | null>(null);
  const bgmSessionIdRef = useRef<number>(0);
  const activeBgmTrackRef = useRef<string>('');
  const audioMuted = useSettingsStore((s) => s.audioMuted);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const currentBeat = orderedBeats[beatIdx] || null;
  const fullText = resolveBeatDeckText(currentBeat);
  const isTypingDone = revealedCount >= fullText.length;

  const stageCue = useMemo<CutsceneStageCue>(() => {
    if (!currentBeat?.stageCueJson || typeof currentBeat.stageCueJson !== 'object') return {};
    return currentBeat.stageCueJson as CutsceneStageCue;
  }, [currentBeat]);

  useEffect(() => {
    setBeatIdx(Math.max(0, Math.min(initialBeatIdx, Math.max(0, orderedBeats.length - 1))));
    setRevealedCount(0);
  }, [cutscene.id, initialBeatIdx, orderedBeats.length]);

  useEffect(() => {
    if (orderedBeats.length === 0) {
      onComplete();
    }
  }, [orderedBeats.length, onComplete]);

  const beatAudioPath = (currentBeat?.audioPath || '').trim();
  const beatSfxPath = (stageCue.sfxPath || '').trim();
  const hasScreenShake = Boolean(stageCue.screenShake);
  const hasRadioFilter = Boolean(stageCue.radioFilter);

  const effectiveBgmTrack = useMemo(() => {
    let active = (cutscene.musicTrack || '').trim();
    const limit = Math.min(beatIdx, orderedBeats.length - 1);
    for (let i = 0; i <= limit; i++) {
      const cue = (orderedBeats[i]?.stageCueJson || {}) as CutsceneStageCue;
      const ov = (cue.musicOverride || '').trim();
      if (!ov || ov === 'keep') continue;
      if (ov === 'stop' || ov === BGM_TRACK_NONE) active = '';
      else active = ov;
    }
    if (!active || active === BGM_TRACK_NONE || isLegacyRemovedBgmKey(active)) return '';
    return active;
  }, [cutscene.musicTrack, orderedBeats, beatIdx]);

  const typewriterRafRef = useRef<number>(0);
  const typewriterSkippedRef = useRef<boolean>(false);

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

  useEffect(() => {
    if (hasScreenShake) {
      setShaking(true);
      const t = window.setTimeout(() => setShaking(false), 420);
      return () => window.clearTimeout(t);
    }
    setShaking(false);
    return undefined;
  }, [beatIdx, hasScreenShake]);

  useEffect(() => {
    if (!beatSfxPath) return undefined;
    sfxCancelRef.current?.();
    const cancelSfx = narrativeAudio.playOneShotSfx(beatSfxPath);
    sfxCancelRef.current = cancelSfx;
    return () => {
      cancelSfx();
      if (sfxCancelRef.current === cancelSfx) sfxCancelRef.current = null;
    };
  }, [beatIdx, beatSfxPath]);

  useEffect(() => {
    if (!fullText && !beatAudioPath) return;
    playbackCancelRef.current?.();
    const handle = narrativeAudio.playVoiceLine({
      audioPath: beatAudioPath,
      dialogueText: fullText,
      radioFilter: hasRadioFilter,
      musicDuckDepth: 0.65,
    });
    playbackCancelRef.current = handle.cancel;
    return () => {
      handle.cancel();
    };
  }, [beatIdx, beatAudioPath, fullText, hasRadioFilter]);

  useEffect(() => {
    if (!effectiveBgmTrack) {
      if (bgmSessionIdRef.current > 0) {
        spAudio.stopBGM(bgmSessionIdRef.current);
        bgmSessionIdRef.current = 0;
        activeBgmTrackRef.current = '';
      }
      return;
    }
    if (effectiveBgmTrack !== activeBgmTrackRef.current) {
      spAudio.unlock();
      if (bgmSessionIdRef.current > 0) {
        spAudio.setBGMTrack(effectiveBgmTrack);
      } else {
        bgmSessionIdRef.current = spAudio.startBGM(effectiveBgmTrack);
      }
      activeBgmTrackRef.current = effectiveBgmTrack;
    }
  }, [effectiveBgmTrack]);

  useEffect(() => {
    return () => {
      playbackCancelRef.current?.();
      sfxCancelRef.current?.();
      narrativeAudio.stop();
      if (bgmSessionIdRef.current > 0) {
        spAudio.stopBGM(bgmSessionIdRef.current);
        bgmSessionIdRef.current = 0;
        activeBgmTrackRef.current = '';
      }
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

  return (
    <TooltipProvider delay={150}>
      <div
        onClick={handleAdvance}
        className="fixed inset-0 z-[80] bg-[#02040a] flex items-center justify-center overflow-hidden cursor-pointer select-none"
      >
        <div
          className="relative shadow-[0_0_80px_rgba(0,0,0,0.95)]"
          style={{
            width: 'min(100vw, calc(100vh * 16 / 9))',
            height: 'min(100vh, calc(100vw * 9 / 16))',
          }}
        >
          <CutsceneStageCanvas
            cutscene={cutscene}
            beat={currentBeat}
            beatIdx={beatIdx}
            totalBeats={orderedBeats.length}
            characters={characters}
            interactive={false}
            embedded={false}
            revealedCount={revealedCount}
            isTypingDone={isTypingDone}
            shaking={shaking}
            audioMuted={audioMuted}
            className="w-full h-full"
            headerSlot={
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
            }
          />
        </div>
      </div>
    </TooltipProvider>
  );
};
