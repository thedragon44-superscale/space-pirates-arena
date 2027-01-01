// src/components/admin/campaign/cutsceneSequencer/useInlineCutscenePreview.ts
// Inline in-canvas cutscene playback hook: typewriter RAF, screen shake timer,
// voice + beat SFX layering, BGM override/ducking, and hands-free Auto-Play advance.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BGM_TRACK_NONE, isLegacyRemovedBgmKey } from '../../../../audio/bgmCatalog';
import { narrativeAudio } from '../../../../audio/narrativeAudio';
import { spAudio } from '../../../../audio/spacePiratesAudio';
import { Cutscene, CutsceneBeat, CutsceneStageCue } from '../../../../services/campaignService';
import { resolveBeatDeckText } from '../../../campaign/CutsceneStageCanvas';
import { PREVIEW_TYPEWRITER_CHARS_PER_SEC } from './sequencerUtils';

const AUTO_ADVANCE_UNVOICED_HOLD_MS = 1200;

export function resolveEffectiveCutsceneBgm(
  defaultTrack: string | undefined,
  beats: CutsceneBeat[],
  beatIdx: number
): string {
  let active = (defaultTrack || '').trim();
  const limit = Math.min(beatIdx, beats.length - 1);
  for (let i = 0; i <= limit; i++) {
    const cue = (beats[i]?.stageCueJson || {}) as CutsceneStageCue;
    const ov = (cue.musicOverride || '').trim();
    if (!ov || ov === 'keep') continue;
    if (ov === 'stop' || ov === BGM_TRACK_NONE) {
      active = '';
    } else {
      active = ov;
    }
  }
  if (!active || active === BGM_TRACK_NONE || isLegacyRemovedBgmKey(active)) {
    return '';
  }
  return active;
}

export interface UseInlineCutscenePreviewOptions {
  draft: Cutscene | null;
  selectedBeatIdx: number;
  setSelectedBeatIdx: React.Dispatch<React.SetStateAction<number>>;
}

export function useInlineCutscenePreview({
  draft,
  selectedBeatIdx,
  setSelectedBeatIdx,
}: UseInlineCutscenePreviewOptions) {
  const [isPlayingPreview, setIsPlayingPreview] = useState<boolean>(false);
  const [autoPlay, setAutoPlay] = useState<boolean>(false);
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [previewShaking, setPreviewShaking] = useState<boolean>(false);
  const [voiceDoneBeatIdx, setVoiceDoneBeatIdx] = useState<number | null>(null);

  const playbackCancelRef = useRef<(() => void) | null>(null);
  const sfxCancelRef = useRef<(() => void) | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);
  const bgmSessionIdRef = useRef<number>(0);
  const activeBgmTrackRef = useRef<string>('');
  const typewriterRafRef = useRef<number>(0);
  const typewriterSkippedRef = useRef<boolean>(false);

  const previewBeat = draft?.beats[selectedBeatIdx] ?? null;
  const previewFullText = resolveBeatDeckText(previewBeat);
  const previewCue = (previewBeat?.stageCueJson || {}) as CutsceneStageCue;
  const previewBeatAudioPath = (previewBeat?.audioPath || '').trim();
  const previewBeatSfxPath = (previewCue.sfxPath || '').trim();
  const previewHasShake = Boolean(previewCue.screenShake);
  const previewHasRadio = Boolean(previewCue.radioFilter);
  const previewTypingDone = revealedCount >= previewFullText.length;

  const effectiveBgmTrack = useMemo(
    () =>
      draft ? resolveEffectiveCutsceneBgm(draft.musicTrack, draft.beats, selectedBeatIdx) : '',
    [draft, selectedBeatIdx]
  );

  const clearAutoAdvanceTimer = useCallback(() => {
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
      autoAdvanceTimerRef.current = null;
    }
  }, []);

  const stopInlinePreview = useCallback(() => {
    setIsPlayingPreview(false);
    setPreviewShaking(false);
    setVoiceDoneBeatIdx(null);
    clearAutoAdvanceTimer();
    if (typewriterRafRef.current) {
      window.cancelAnimationFrame(typewriterRafRef.current);
      typewriterRafRef.current = 0;
    }
    playbackCancelRef.current?.();
    playbackCancelRef.current = null;
    sfxCancelRef.current?.();
    sfxCancelRef.current = null;
    narrativeAudio.stop();
    if (bgmSessionIdRef.current > 0) {
      spAudio.stopBGM(bgmSessionIdRef.current);
      bgmSessionIdRef.current = 0;
      activeBgmTrackRef.current = '';
    }
  }, [clearAutoAdvanceTimer]);

  const startInlinePreview = useCallback(() => {
    if (!draft || draft.beats.length === 0) return;
    setVoiceDoneBeatIdx(null);
    setIsPlayingPreview(true);
  }, [draft]);

  const advanceToNextBeatOrStop = useCallback(() => {
    if (!draft) {
      stopInlinePreview();
      return;
    }
    if (selectedBeatIdx + 1 < draft.beats.length) {
      setSelectedBeatIdx((prev) => prev + 1);
    } else {
      stopInlinePreview();
    }
  }, [draft, selectedBeatIdx, setSelectedBeatIdx, stopInlinePreview]);

  const handlePreviewAdvance = useCallback(() => {
    if (!isPlayingPreview || !draft) return;
    clearAutoAdvanceTimer();
    if (!previewBeat) {
      stopInlinePreview();
      return;
    }
    if (!previewTypingDone) {
      typewriterSkippedRef.current = true;
      if (typewriterRafRef.current) {
        window.cancelAnimationFrame(typewriterRafRef.current);
        typewriterRafRef.current = 0;
      }
      setRevealedCount(previewFullText.length);
      return;
    }
    advanceToNextBeatOrStop();
  }, [
    isPlayingPreview,
    draft,
    clearAutoAdvanceTimer,
    previewBeat,
    previewTypingDone,
    previewFullText.length,
    advanceToNextBeatOrStop,
    stopInlinePreview,
  ]);

  // Typewriter reveal during inline preview
  useEffect(() => {
    if (!isPlayingPreview || !previewBeat) return;
    typewriterSkippedRef.current = false;
    setRevealedCount(0);
    const total = previewFullText.length;
    if (total === 0) return;

    const startMs = performance.now();
    const step = (now: number) => {
      if (typewriterSkippedRef.current) return;
      const elapsedSec = (now - startMs) / 1000;
      const chars = Math.min(total, Math.floor(elapsedSec * PREVIEW_TYPEWRITER_CHARS_PER_SEC));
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
  }, [isPlayingPreview, selectedBeatIdx, previewFullText, previewBeat]);

  // Screen shake cue during inline preview
  useEffect(() => {
    if (!isPlayingPreview) {
      setPreviewShaking(false);
      return undefined;
    }
    if (previewHasShake) {
      setPreviewShaking(true);
      const t = window.setTimeout(() => setPreviewShaking(false), 420);
      return () => window.clearTimeout(t);
    }
    setPreviewShaking(false);
    return undefined;
  }, [isPlayingPreview, selectedBeatIdx, previewHasShake]);

  // One-shot beat SFX layered alongside voice on beat entry
  useEffect(() => {
    if (!isPlayingPreview || !previewBeatSfxPath) return undefined;
    sfxCancelRef.current?.();
    const cancelSfx = narrativeAudio.playOneShotSfx(previewBeatSfxPath);
    sfxCancelRef.current = cancelSfx;
    return () => {
      cancelSfx();
      if (sfxCancelRef.current === cancelSfx) sfxCancelRef.current = null;
    };
  }, [isPlayingPreview, selectedBeatIdx, previewBeatSfxPath]);

  // Voice line playback during inline preview (ducks active BGM by ~35% while speaking)
  useEffect(() => {
    setVoiceDoneBeatIdx(null);
    if (!isPlayingPreview || (!previewFullText && !previewBeatAudioPath)) return undefined;
    playbackCancelRef.current?.();
    const beatAtStart = selectedBeatIdx;
    const handle = narrativeAudio.playVoiceLine({
      audioPath: previewBeatAudioPath,
      dialogueText: previewFullText,
      radioFilter: previewHasRadio,
      musicDuckDepth: 0.65,
      onComplete: () => {
        if (previewBeatAudioPath) {
          setVoiceDoneBeatIdx(beatAtStart);
        }
      },
    });
    playbackCancelRef.current = handle.cancel;
    return () => {
      handle.cancel();
    };
  }, [isPlayingPreview, selectedBeatIdx, previewBeatAudioPath, previewFullText, previewHasRadio]);

  // Auto-Play advancement: voice completion for voiced beats; typewriter finish + 1200ms hold if unvoiced
  useEffect(() => {
    clearAutoAdvanceTimer();
    if (!isPlayingPreview || !autoPlay || !previewBeat) return undefined;

    if (previewBeatAudioPath) {
      if (voiceDoneBeatIdx === selectedBeatIdx) {
        advanceToNextBeatOrStop();
      }
      return undefined;
    }

    if (!previewTypingDone) return undefined;
    autoAdvanceTimerRef.current = window.setTimeout(() => {
      autoAdvanceTimerRef.current = null;
      advanceToNextBeatOrStop();
    }, AUTO_ADVANCE_UNVOICED_HOLD_MS);

    return () => {
      clearAutoAdvanceTimer();
    };
  }, [
    isPlayingPreview,
    autoPlay,
    previewBeat,
    previewBeatAudioPath,
    previewTypingDone,
    voiceDoneBeatIdx,
    selectedBeatIdx,
    advanceToNextBeatOrStop,
    clearAutoAdvanceTimer,
  ]);

  // Cutscene BGM with per-beat musicOverride ('keep' | 'stop' | <track>)
  useEffect(() => {
    if (!isPlayingPreview) {
      if (bgmSessionIdRef.current > 0) {
        spAudio.stopBGM(bgmSessionIdRef.current);
        bgmSessionIdRef.current = 0;
        activeBgmTrackRef.current = '';
      }
      return;
    }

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
  }, [isPlayingPreview, effectiveBgmTrack]);

  // Cleanup audio & timers on unmount
  useEffect(() => {
    return () => {
      clearAutoAdvanceTimer();
      playbackCancelRef.current?.();
      sfxCancelRef.current?.();
      narrativeAudio.stop();
      if (bgmSessionIdRef.current > 0) {
        spAudio.stopBGM(bgmSessionIdRef.current);
        bgmSessionIdRef.current = 0;
        activeBgmTrackRef.current = '';
      }
    };
  }, [clearAutoAdvanceTimer]);

  return {
    isPlayingPreview,
    autoPlay,
    setAutoPlay,
    revealedCount,
    previewShaking,
    previewTypingDone,
    startInlinePreview,
    stopInlinePreview,
    handlePreviewAdvance,
  };
}
