// src/components/spacePiratesArena/match/useArenaAudioAndPhase.ts
import type React from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { BGM_TRACK_DEFAULT, BGM_TRACK_NONE } from '../../../audio/bgmCatalog';
import { spAudio } from '../../../audio/spacePiratesAudio';
import { useHideGlobalNav } from '../../../config/shellStore';
import type { SPAHudState } from '../../../hooks/useSpacePiratesArenaSocket';
import { MatchPhase, type SPASeatSnapshot } from '../../../parsers/spacePiratesArenaCodec';
import type { SPAConfigSnapshot } from '../../../services/spaService';

export interface UseArenaAudioAndPhaseParams {
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  config: SPAConfigSnapshot | null;
  roomClosedReason: string | null;
  bgmPickerOpen: boolean;
  setBgmPickerOpen: React.Dispatch<React.SetStateAction<boolean>>;
  setMatchMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onAutoOpenLabMenu: () => void;
}

export function useArenaAudioAndPhase({
  hud,
  mySeat,
  config,
  roomClosedReason,
  bgmPickerOpen,
  setBgmPickerOpen,
  setMatchMenuOpen,
  onAutoOpenLabMenu,
}: UseArenaAudioAndPhaseParams) {
  const prevPhaseRef = useRef<MatchPhase>(MatchPhase.Lobby);
  const prevCountdownSecRef = useRef<number>(0);

  // Auto-hide GlobalNavHeader whenever an active match canvas (Countdown / Active / Finished) is running
  useHideGlobalNav(hud.phase !== MatchPhase.Lobby && !roomClosedReason);

  const activeMatchBgm = hud.bgmTrack || config?.ruleset?.bgmTrack || BGM_TRACK_DEFAULT;
  const activeMatchBgmRef = useRef<string>(activeMatchBgm);
  activeMatchBgmRef.current = activeMatchBgm;
  const matchBgmOwnedRef = useRef<boolean>(false);

  const stopOwnedMatchBgm = useCallback(() => {
    if (matchBgmOwnedRef.current) {
      matchBgmOwnedRef.current = false;
      spAudio.stopBGM();
    }
  }, []);

  // Wire spAudio BGM + phase/countdown/victory SFX (only stops BGM when this match actually started it)
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = hud.phase;

    if (hud.phase === MatchPhase.Active && prev !== MatchPhase.Active) {
      const track = activeMatchBgmRef.current;
      matchBgmOwnedRef.current = track !== BGM_TRACK_NONE;
      spAudio.startBGM(track);
      onAutoOpenLabMenu();
    } else if (hud.phase === MatchPhase.Countdown && prev !== MatchPhase.Countdown) {
      setMatchMenuOpen(false);
    } else if (hud.phase === MatchPhase.Finished && prev !== MatchPhase.Finished) {
      stopOwnedMatchBgm();
      setMatchMenuOpen(false);
      const iWon = !!(
        mySeat &&
        (hud.winnerSeatIndex === mySeat.seatIndex ||
          (hud.winnerTeamId > 0 && (mySeat.teamId ?? 0) === hud.winnerTeamId))
      );
      if (iWon) {
        spAudio.playBossJackpot(true);
      } else {
        spAudio.playMatchDefeat();
      }
    } else if (hud.phase === MatchPhase.Lobby && prev !== MatchPhase.Lobby) {
      stopOwnedMatchBgm();
      setMatchMenuOpen(false);
    }
  }, [
    hud.phase,
    hud.winnerSeatIndex,
    hud.winnerTeamId,
    mySeat,
    stopOwnedMatchBgm,
    onAutoOpenLabMenu,
    setMatchMenuOpen,
  ]);

  // Keep active match BGM synced if config/room snapshot arrives after entering Active phase
  useEffect(() => {
    if (hud.phase !== MatchPhase.Active) return;
    if (spAudio.getDesiredBGMTrack() !== activeMatchBgm) {
      matchBgmOwnedRef.current = activeMatchBgm !== BGM_TRACK_NONE;
      spAudio.startBGM(activeMatchBgm);
    }
  }, [hud.phase, activeMatchBgm]);

  useEffect(() => {
    if (roomClosedReason) {
      stopOwnedMatchBgm();
      setMatchMenuOpen(false);
    }
  }, [roomClosedReason, stopOwnedMatchBgm, setMatchMenuOpen]);

  useEffect(() => {
    if (hud.phase !== MatchPhase.Lobby && bgmPickerOpen) {
      setBgmPickerOpen(false);
    }
  }, [hud.phase, bgmPickerOpen, setBgmPickerOpen]);

  useEffect(() => {
    if (hud.phase !== MatchPhase.Countdown) {
      prevCountdownSecRef.current = 0;
      return;
    }
    const sec = Math.ceil(hud.countdownTicks / 60);
    if (sec > 0 && sec !== prevCountdownSecRef.current) {
      prevCountdownSecRef.current = sec;
      spAudio.playBossCountdownTick(sec);
    }
  }, [hud.phase, hud.countdownTicks]);

  useEffect(() => {
    return () => {
      stopOwnedMatchBgm();
    };
  }, [stopOwnedMatchBgm]);
}
