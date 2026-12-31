// src/components/admin/campaign/cutsceneSequencer/useInlineCutscenePreview.ts
// Inline in-canvas cutscene playback hook: typewriter RAF, screen shake timer, voice & BGM audio.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BGM_TRACK_NONE, isLegacyRemovedBgmKey } from '../../../../audio/bgmCatalog';
import { narrativeAudio } from '../../../../audio/narrativeAudio';
import { spAudio } from '../../../../audio/spacePiratesAudio';
import { Cutscene, CutsceneStageCue } from '../../../../services/campaignService';
import { resolveBeatDeckText } from '../../../campaign/CutsceneStageCanvas';
import { PREVIEW_TYPEWRITER_CHARS_PER_SEC } from './sequencerUtils';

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
  const [revealedCount, setRevealedCount] = useState<number>(0);
  const [previewShaking, setPreviewShaking] = useState<boolean>(false);
  const playbackCancelRef = useRef<(() => void) | null>(null);
  const typewriterRafRef = useRef<number>(0);
  const typewriterSkippedRef = useRef<boolean>(false);

  const previewBeat = draft?.beats[selectedBeatIdx] ?? null;
  const previewFullText = resolveBeatDeckText(previewBeat);
  const previewCue = (previewBeat?.stageCueJson || {}) as CutsceneStageCue;
  const previewBeatAudioPath = previewBeat?.audioPath || '';
  const previewHasShake = Boolean(previewCue.screenShake);
  const previewHasRadio = Boolean(previewCue.radioFilter);
  const previewTypingDone = revealedCount >= previewFullText.length;

  const stopInlinePreview = useCallback(() => {
    setIsPlayingPreview(false);
    setPreviewShaking(false);
    if (typewriterRafRef.current) {
      window.cancelAnimationFrame(typewriterRafRef.current);
      typewriterRafRef.current = 0;
    }
    playbackCancelRef.current?.();
    playbackCancelRef.current = null;
    narrativeAudio.stop();
  }, []);

  const startInlinePreview = useCallback(() => {
    if (!draft || draft.beats.length === 0) return;
    setIsPlayingPreview(true);
  }, [draft]);

  const handlePreviewAdvance = useCallback(() => {
    if (!isPlayingPreview || !draft) return;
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
    if (selectedBeatIdx + 1 < draft.beats.length) {
      setSelectedBeatIdx((prev) => prev + 1);
    } else {
      stopInlinePreview();
    }
  }, [
    isPlayingPreview,
    draft,
    previewBeat,
    previewTypingDone,
    previewFullText.length,
    selectedBeatIdx,
    setSelectedBeatIdx,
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

  // Voice line playback during inline preview
  useEffect(() => {
    if (!isPlayingPreview || (!previewFullText && !previewBeatAudioPath)) return undefined;
    playbackCancelRef.current?.();
    const handle = narrativeAudio.playVoiceLine({
      audioPath: previewBeatAudioPath,
      dialogueText: previewFullText,
      radioFilter: previewHasRadio,
    });
    playbackCancelRef.current = handle.cancel;
    return () => {
      handle.cancel();
    };
  }, [isPlayingPreview, selectedBeatIdx, previewBeatAudioPath, previewFullText, previewHasRadio]);

  // Cutscene BGM during inline preview
  useEffect(() => {
    if (!isPlayingPreview) return undefined;
    const track = (draft?.musicTrack || '').trim();
    if (!track || track === BGM_TRACK_NONE || isLegacyRemovedBgmKey(track)) return undefined;
    spAudio.unlock();
    const sessionId = spAudio.startBGM(track);
    return () => {
      if (sessionId) spAudio.stopBGM(sessionId);
    };
  }, [isPlayingPreview, draft?.musicTrack]);

  // Cleanup audio on unmount
  useEffect(() => {
    return () => {
      playbackCancelRef.current?.();
      narrativeAudio.stop();
    };
  }, []);

  return {
    isPlayingPreview,
    revealedCount,
    previewShaking,
    previewTypingDone,
    startInlinePreview,
    stopInlinePreview,
    handlePreviewAdvance,
  };
}
