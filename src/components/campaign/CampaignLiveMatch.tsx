// src/components/campaign/CampaignLiveMatch.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCcw, Zap } from 'lucide-react';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  isLegacyRemovedBgmKey,
} from '../../audio/bgmCatalog';
import { narrativeAudio } from '../../audio/narrativeAudio';
import { spAudio } from '../../audio/spacePiratesAudio';
import { useMatchTelemetryStream } from '../../hooks/useMatchTelemetryStream';
import { useSpacePiratesArenaSocket } from '../../hooks/useSpacePiratesArenaSocket';
import { MatchPhase, SkirmishMode } from '../../parsers/spacePiratesArenaCodec';
import {
  type CampaignMission,
  type CompleteMissionResult,
  fetchCampaignRoomResult,
} from '../../services/campaignService';
import {
  type SPAConfigSnapshot,
  type SPAPlayerLoadout,
  computeSPASquadCost,
} from '../../services/spaService';
import { type PlayerSession, isDevTesterOrAdminRole } from '../../services/walletService';
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { SpacePiratesArenaRulesModal } from '../admin/SpacePiratesArenaRulesModal';
import { ArenaMatchHud } from '../spacePiratesArena/ArenaMatchHud';
import { ArenaHotkeys } from '../spacePiratesArena/ArenaHotkeys';
import { ArenaViewport } from '../spacePiratesArena/ArenaViewport';
import {
  areRadialSquadSlotsEqual,
  buildRadialSquadSlots,
  type RadialSquadSlotViewModel,
} from '../spacePiratesArena/viewport/ArenaRadialDeployWheel';
import { CommsHudOverlay } from './CommsHudOverlay';

export interface CampaignLiveMatchProps {
  player: PlayerSession;
  roomId: string;
  mission: CampaignMission;
  config: SPAConfigSnapshot;
  activeLoadout: SPAPlayerLoadout | null;
  onVictory: (result: CompleteMissionResult | null) => void;
  onInstantRetry?: () => Promise<void> | void;
  onRefitAndRetry: () => void;
  onReturnToSelect: () => void;
}

export const CampaignLiveMatch: React.FC<CampaignLiveMatchProps> = ({
  player,
  roomId,
  mission,
  config,
  activeLoadout,
  onVictory,
  onInstantRetry,
  onRefitAndRetry,
  onReturnToSelect,
}) => {
  const [defeatOverlayOpen, setDefeatOverlayOpen] = useState<boolean>(false);
  const [recordingResult, setRecordingResult] = useState<boolean>(false);
  const [retrying, setRetrying] = useState<boolean>(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [rulesModalOpen, setRulesModalOpen] = useState<boolean>(false);
  const [pauseMenuOpen, setPauseMenuOpen] = useState<boolean>(false);
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [selectedSquadRow, setSelectedSquadRow] = useState<number>(0);
  const [recentDeploySlot, setRecentDeploySlot] = useState<number | null>(null);
  const [deployCooldown, setDeployCooldown] = useState<{ endMs: number; durationMs: number }>({
    endMs: 0,
    durationMs: 0,
  });
  const [deployErrorFlashNonce, setDeployErrorFlashNonce] = useState<number>(0);
  const missionCode = String(mission.missionOrder).padStart(2, '0');

  const flagshipInputRef = useRef({
    moveForward: 0,
    moveStrafe: 0,
    aimX: 0,
    aimY: 0,
    hasAim: false,
    manualFire: false,
  });
  const lastFlagshipSendMsRef = useRef<number>(0);
  const flagshipTrailingTimerRef = useRef<number | null>(null);
  const deployPulseTimerRef = useRef<number | null>(null);
  const lastDeployMsRef = useRef<number>(0);
  const pendingQueueRef = useRef<
    Array<{ cost: number; units: number; baseResource: number; baseUnits: number; expiresAt: number }>
  >([]);
  const [pendingDeploy, setPendingDeploy] = useState<{ cost: number; units: number } | null>(null);
  const pendingDeployRef = useRef<{ cost: number; units: number } | null>(null);
  const pendingDeployTimerRef = useRef<number | null>(null);

  const syncPendingDeployTotals = useCallback(() => {
    const now = performance.now();
    const alive = pendingQueueRef.current.filter((item) => item.expiresAt > now);
    pendingQueueRef.current = alive;
    if (alive.length === 0) {
      pendingDeployRef.current = null;
      setPendingDeploy(null);
      return;
    }
    let cost = 0;
    let units = 0;
    for (const item of alive) {
      cost += item.cost;
      units += item.units;
    }
    const next = { cost, units };
    pendingDeployRef.current = next;
    setPendingDeploy(next);
  }, []);

  const autoJoinedRoomRef = useRef<string>('');
  const autoStartedRoomRef = useRef<string>('');
  const prevPhaseRef = useRef<MatchPhase>(MatchPhase.Lobby);
  const campaignBgmSessionIdRef = useRef<number>(0);
  const victoryPollTimerRef = useRef<number | null>(null);
  const victoryPollSeqRef = useRef<number>(0);

  const {
    status,
    latestStateRef,
    consumeLatestSnapshot,
    consumeQueuedSnapshots,
    hud,
    latestCommsEvent,
    mySeat,
    roomClosedReason,
    joinSeat,
    leaveSeat,
    setReady,
    startMatch,
    deploySquad,
    sendFlagshipInput,
  } = useSpacePiratesArenaSocket(roomId, 'pve', player.id);

  const { events: telemetryEvents } = useMatchTelemetryStream({
    hud,
    mySeatIndex: mySeat?.seatIndex ?? -1,
    latestStateRef,
    config,
  });

  const stopOwnedCampaignBgm = useCallback(() => {
    const sessionId = campaignBgmSessionIdRef.current;
    if (sessionId > 0) {
      campaignBgmSessionIdRef.current = 0;
      spAudio.stopBGM(sessionId);
    }
  }, []);

  const cancelVictoryPoll = useCallback(() => {
    victoryPollSeqRef.current++;
    if (victoryPollTimerRef.current !== null) {
      window.clearTimeout(victoryPollTimerRef.current);
      victoryPollTimerRef.current = null;
    }
  }, []);

  const selectedSquadSlot = activeBattalion === 1 ? selectedSquadRow + 1 : selectedSquadRow + 5;

  const activeGameModeForPilot =
    config.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
  const effectiveSquadCostMult =
    (config.ruleset.squadCostMultiplier ?? 1) *
    (activeGameModeForPilot?.rules.unitCostMult ?? 1);
  const effectiveDeployCooldownTicks = Math.round(
    (config.ruleset.deployCooldownTicks ?? 0) *
      (activeGameModeForPilot?.rules.deployCooldownMult ?? 1)
  );
  const deployLocksOnFlagshipLoss = Boolean(
    activeGameModeForPilot?.rules.spawnFlagship &&
      activeGameModeForPilot.rules.flagshipLossLocksDeploy
  );
  const deployOrigin = activeGameModeForPilot?.rules.deployOrigin || 'flagship_or_base';
  const hasDeployOrigin = Boolean(
    mySeat &&
      (deployOrigin === 'flagship_only'
        ? mySeat.flagshipAlive || (hud.phase === MatchPhase.Countdown && mySeat.baseAlive)
        : deployOrigin === 'base_only'
        ? mySeat.baseAlive
        : mySeat.flagshipAlive || mySeat.baseAlive)
  );

  useEffect(() => {
    if (pendingQueueRef.current.length === 0) return;
    if (hud.phase !== MatchPhase.Active || !mySeat) {
      if (pendingDeployTimerRef.current !== null) {
        window.clearTimeout(pendingDeployTimerRef.current);
        pendingDeployTimerRef.current = null;
      }
      pendingQueueRef.current = [];
      pendingDeployRef.current = null;
      setPendingDeploy(null);
      return;
    }
    let changed = false;
    while (pendingQueueRef.current.length > 0) {
      const head = pendingQueueRef.current[0];
      const confirmed =
        mySeat.resourceCurrent < head.baseResource ||
        mySeat.activeUnitCount > head.baseUnits;
      if (!confirmed) break;
      pendingQueueRef.current.shift();
      changed = true;
    }
    if (changed) {
      syncPendingDeployTotals();
    }
  }, [pendingDeploy, hud.phase, hud.roundNumber, mySeat, syncPendingDeployTotals]);

  const displayMySeat = useMemo(() => {
    if (!mySeat || !pendingDeploy) return mySeat;
    return {
      ...mySeat,
      resourceCurrent: Math.max(0, mySeat.resourceCurrent - pendingDeploy.cost),
      activeUnitCount: Math.min(
        hud.maxActiveUnitsPerSeat || 40,
        mySeat.activeUnitCount + pendingDeploy.units
      ),
    };
  }, [mySeat, pendingDeploy, hud.maxActiveUnitsPerSeat]);

  const prevRadialSlotsRef = useRef<RadialSquadSlotViewModel[]>([]);
  const radialSlots = useMemo(() => {
    const next = buildRadialSquadSlots({
      activeBattalion,
      activeLoadout,
      mySeat: displayMySeat,
      config,
      phase: hud.phase,
      maxActiveUnitsPerSeat: hud.maxActiveUnitsPerSeat || 40,
      effectiveSquadCostMult,
      deployLocksOnFlagshipLoss,
    });
    if (areRadialSquadSlotsEqual(prevRadialSlotsRef.current, next)) {
      return prevRadialSlotsRef.current;
    }
    prevRadialSlotsRef.current = next;
    return next;
  }, [
    activeBattalion,
    activeLoadout,
    displayMySeat,
    config,
    hud.phase,
    hud.maxActiveUnitsPerSeat,
    effectiveSquadCostMult,
    deployLocksOnFlagshipLoss,
  ]);

  const selectedSquadLocked = Boolean(
    mySeat && hud.phase === MatchPhase.Active && deployLocksOnFlagshipLoss && !mySeat.flagshipAlive
  );

  const getPopulatedRowsForBattalion = useCallback(
    (bat: 1 | 2): number[] => {
      if (!activeLoadout) return [];
      const base = bat === 1 ? 1 : 5;
      const rows: number[] = [];
      for (let r = 0; r < 4; r++) {
        const sq = activeLoadout.squads.find((s) => s.id === base + r);
        if (sq && sq.units.length > 0) rows.push(r);
      }
      return rows;
    },
    [activeLoadout]
  );

  const handleSelectSquadSlot = useCallback((slotId: number) => {
    if (slotId < 1 || slotId > 8) return;
    setActiveBattalion(slotId > 4 ? 2 : 1);
    setSelectedSquadRow((slotId - 1) % 4);
  }, []);

  const handleDeployBlocked = useCallback(() => {
    spAudio.unlock();
    spAudio.playUiCue('ui.error');
    setDeployErrorFlashNonce((n) => n + 1);
  }, []);

  const handleToggleBattalion = useCallback(() => {
    setActiveBattalion((prevBat) => {
      const nextBat: 1 | 2 = prevBat === 1 ? 2 : 1;
      const populated = getPopulatedRowsForBattalion(nextBat);
      if (populated.length > 0) {
        setSelectedSquadRow((prevRow) =>
          populated.includes(prevRow) ? prevRow : populated[0]
        );
      }
      return nextBat;
    });
  }, [getPopulatedRowsForBattalion]);

  useEffect(() => {
    const populated = getPopulatedRowsForBattalion(activeBattalion);
    if (populated.length > 0 && !populated.includes(selectedSquadRow)) {
      setSelectedSquadRow(populated[0]);
    }
  }, [activeBattalion, selectedSquadRow, getPopulatedRowsForBattalion]);

  const modeHasFlagship =
    Boolean(
      activeGameModeForPilot
        ? activeGameModeForPilot.rules.spawnFlagship
        : hud.skirmishMode === SkirmishMode.FlagshipBattle
    ) || Boolean(mySeat?.flagshipAlive);
  const isOverlayOpenForPilot =
    pauseMenuOpen ||
    rulesModalOpen ||
    defeatOverlayOpen ||
    recordingResult ||
    Boolean(roomClosedReason);
  const deployControlsEnabled =
    status === 'connected' &&
    !isOverlayOpenForPilot &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    Boolean(
      mySeat &&
        !mySeat.eliminated &&
        hasDeployOrigin &&
        !(hud.phase === MatchPhase.Active && deployLocksOnFlagshipLoss && !mySeat.flagshipAlive)
    );
  const hasLiveFlagship = Boolean(
    mySeat &&
      !mySeat.eliminated &&
      (hud.phase === MatchPhase.Countdown
        ? mySeat.flagshipAlive || (modeHasFlagship && mySeat.baseAlive)
        : mySeat.flagshipAlive)
  );
  const manualFlagshipEnabled =
    status === 'connected' &&
    modeHasFlagship &&
    !isOverlayOpenForPilot &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    hasLiveFlagship;

  const flushFlagshipInput = useCallback(
    (force = false) => {
      const now = performance.now();
      const elapsed = now - lastFlagshipSendMsRef.current;
      if (!force && elapsed < 16) {
        if (flagshipTrailingTimerRef.current === null) {
          flagshipTrailingTimerRef.current = window.setTimeout(() => {
            flagshipTrailingTimerRef.current = null;
            lastFlagshipSendMsRef.current = performance.now();
            const inp = flagshipInputRef.current;
            sendFlagshipInput(
              inp.moveForward,
              inp.moveStrafe,
              inp.aimX,
              inp.aimY,
              inp.hasAim,
              inp.manualFire
            );
          }, Math.max(4, 16 - elapsed));
        }
        return;
      }
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
      lastFlagshipSendMsRef.current = now;
      const inp = flagshipInputRef.current;
      sendFlagshipInput(
        inp.moveForward,
        inp.moveStrafe,
        inp.aimX,
        inp.aimY,
        inp.hasAim,
        inp.manualFire
      );
    },
    [sendFlagshipInput]
  );

  const handleFlagshipMoveChange = useCallback(
    (moveForward: number, moveStrafe: number) => {
      flagshipInputRef.current.moveForward = moveForward;
      flagshipInputRef.current.moveStrafe = moveStrafe;
      flushFlagshipInput(true);
    },
    [flushFlagshipInput]
  );

  const handleFlagshipAimChange = useCallback(
    (aimX: number, aimY: number, isFiring: boolean, immediate = false) => {
      const inp = flagshipInputRef.current;
      const fireChanged = inp.manualFire !== isFiring;
      const aimMoved =
        !inp.hasAim ||
        Math.abs(inp.aimX - aimX) >= 1.5 ||
        Math.abs(inp.aimY - aimY) >= 1.5;
      inp.aimX = aimX;
      inp.aimY = aimY;
      inp.hasAim = true;
      inp.manualFire = isFiring;
      if (immediate || fireChanged) {
        flushFlagshipInput(true);
      } else if (aimMoved) {
        flushFlagshipInput(false);
      }
    },
    [flushFlagshipInput]
  );

  useEffect(() => {
    if (!manualFlagshipEnabled) {
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
      const inp = flagshipInputRef.current;
      if (inp.moveForward !== 0 || inp.moveStrafe !== 0 || inp.manualFire) {
        inp.moveForward = 0;
        inp.moveStrafe = 0;
        inp.manualFire = false;
        flushFlagshipInput(true);
      }
      return;
    }
    const timer = window.setInterval(() => {
      const inp = flagshipInputRef.current;
      if (
        (inp.moveForward !== 0 || inp.moveStrafe !== 0 || inp.manualFire) &&
        performance.now() - lastFlagshipSendMsRef.current >= 140
      ) {
        flushFlagshipInput(true);
      }
    }, 75);
    return () => {
      window.clearInterval(timer);
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
    };
  }, [manualFlagshipEnabled, flushFlagshipInput]);

  useEffect(() => {
    if (hud.phase === MatchPhase.Active && manualFlagshipEnabled) {
      const inp = flagshipInputRef.current;
      if (inp.moveForward !== 0 || inp.moveStrafe !== 0 || inp.manualFire) {
        flushFlagshipInput(true);
      }
    }
  }, [hud.phase, manualFlagshipEnabled, flushFlagshipInput]);

  useEffect(() => {
    if (
      hud.phase === MatchPhase.Lobby ||
      hud.phase === MatchPhase.Countdown ||
      hud.phase === MatchPhase.Finished
    ) {
      flagshipInputRef.current.hasAim = false;
      flagshipInputRef.current.aimX = 0;
      flagshipInputRef.current.aimY = 0;
      setDeployCooldown({ endMs: 0, durationMs: 0 });
      if (hud.phase !== MatchPhase.Finished) {
        setActiveBattalion(1);
        const populated = getPopulatedRowsForBattalion(1);
        setSelectedSquadRow(populated.length > 0 ? populated[0] : 0);
      }
    }
  }, [hud.phase, hud.roundNumber, roomId, getPopulatedRowsForBattalion]);

  // Auto-join Seat 0, mark ready, & auto-start campaign match as soon as connected
  useEffect(() => {
    if (status !== 'connected' || !roomId) return;
    if (
      hud.phase === MatchPhase.Lobby &&
      !mySeat &&
      autoJoinedRoomRef.current !== roomId &&
      hud.seats.length > 0
    ) {
      autoJoinedRoomRef.current = roomId;
      joinSeat(player.id, 0, 1);
      return;
    }
    if (hud.phase === MatchPhase.Lobby && mySeat && autoStartedRoomRef.current !== roomId) {
      spAudio.unlock();
      if (!mySeat.isReady) {
        setReady(true);
        return;
      }
      autoStartedRoomRef.current = roomId;
      startMatch();
    }
  }, [
    status,
    roomId,
    hud.phase,
    hud.seats.length,
    mySeat,
    joinSeat,
    player.id,
    setReady,
    startMatch,
  ]);

  // Audio BGM + Victory/Defeat transition handler during live campaign match
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = hud.phase;

    if (hud.phase === MatchPhase.Active && prev !== MatchPhase.Active) {
      const ov = (mission.missionOverridesJson || {}) as { battleMusicTrack?: string };
      const rawCustom =
        typeof ov.battleMusicTrack === 'string' ? ov.battleMusicTrack.trim() : '';
      const validCustom = rawCustom && !isLegacyRemovedBgmKey(rawCustom) ? rawCustom : '';
      const track =
        validCustom || hud.bgmTrack || config.ruleset?.bgmTrack || BGM_TRACK_DEFAULT;
      if (!track || track === BGM_TRACK_NONE || isLegacyRemovedBgmKey(track)) {
        stopOwnedCampaignBgm();
      } else {
        campaignBgmSessionIdRef.current = spAudio.startBGM(track);
      }
    } else if (hud.phase === MatchPhase.Finished && prev !== MatchPhase.Finished) {
      stopOwnedCampaignBgm();
      narrativeAudio.stop();
      setPauseMenuOpen(false);
      const humanWon = Boolean(mySeat && hud.winnerSeatIndex === mySeat.seatIndex);
      spAudio.playBossJackpot(humanWon);

      if (humanWon) {
        // Poll authoritative completion/unlock result recorded by backend
        setRecordingResult(true);
        cancelVictoryPoll();
        const pollSeq = victoryPollSeqRef.current;
        const pollRoomId = roomId;
        let attempts = 0;
        const finishVictoryTransition = (result: CompleteMissionResult | null) => {
          leaveSeat();
          onVictory(result);
        };
        const poll = async () => {
          if (victoryPollSeqRef.current !== pollSeq) return;
          attempts++;
          try {
            const res = await fetchCampaignRoomResult(pollRoomId);
            if (victoryPollSeqRef.current !== pollSeq) return;
            if (res.ready && res.result) {
              finishVictoryTransition(res.result);
              return;
            }
          } catch {
            // retry briefly
          }
          if (victoryPollSeqRef.current !== pollSeq) return;
          if (attempts < 8) {
            victoryPollTimerRef.current = window.setTimeout(() => {
              victoryPollTimerRef.current = null;
              void poll();
            }, 250);
          } else {
            finishVictoryTransition(null);
          }
        };
        void poll();
      } else {
        setDefeatOverlayOpen(true);
      }
    }
  }, [
    hud.phase,
    hud.bgmTrack,
    hud.winnerSeatIndex,
    config,
    mySeat,
    mission,
    roomId,
    leaveSeat,
    onVictory,
    stopOwnedCampaignBgm,
    cancelVictoryPoll,
  ]);

  useEffect(() => {
    if (roomClosedReason) {
      stopOwnedCampaignBgm();
      narrativeAudio.stop();
      setPauseMenuOpen(false);
    }
  }, [roomClosedReason, stopOwnedCampaignBgm]);

  const handleTogglePauseMenu = useCallback(() => {
    if (recordingResult || defeatOverlayOpen || Boolean(roomClosedReason)) return;
    setPauseMenuOpen((prev) => !prev);
  }, [recordingResult, defeatOverlayOpen, roomClosedReason]);

  const canInstantRetry = Boolean(activeLoadout && onInstantRetry);

  const handleInstantRetryClick = useCallback(async () => {
    if (!onInstantRetry || !activeLoadout || retrying) return;
    setRetrying(true);
    setRetryError(null);
    cancelVictoryPoll();
    stopOwnedCampaignBgm();
    narrativeAudio.stop();
    leaveSeat();
    try {
      await onInstantRetry();
    } catch (err) {
      setRetryError(err instanceof Error ? err.message : 'Failed to restart mission');
      setRetrying(false);
    }
  }, [onInstantRetry, activeLoadout, retrying, cancelVictoryPoll, stopOwnedCampaignBgm, leaveSeat]);

  // Critical cleanup on unmount: clear all timers, stop BGM & narrative audio
  useEffect(() => {
    return () => {
      cancelVictoryPoll();
      if (flagshipTrailingTimerRef.current !== null) {
        window.clearTimeout(flagshipTrailingTimerRef.current);
        flagshipTrailingTimerRef.current = null;
      }
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
        deployPulseTimerRef.current = null;
      }
      if (pendingDeployTimerRef.current !== null) {
        window.clearTimeout(pendingDeployTimerRef.current);
        pendingDeployTimerRef.current = null;
      }
      stopOwnedCampaignBgm();
      narrativeAudio.stop();
    };
  }, [cancelVictoryPoll, stopOwnedCampaignBgm]);

  const handleDeploySquadWithAudio = useCallback(
    (compId: number) => {
      const nowMs = performance.now();
      const cooldownTicks = effectiveDeployCooldownTicks;
      if (cooldownTicks > 0 && lastDeployMsRef.current > 0) {
        const minIntervalMs = (cooldownTicks * 1000) / 60 - 10;
        if (nowMs - lastDeployMsRef.current < minIntervalMs) {
          handleDeployBlocked();
          return;
        }
      }
      lastDeployMsRef.current = nowMs;
      if (cooldownTicks > 0) {
        const durationMs = (cooldownTicks * 1000) / 60;
        setDeployCooldown({ endMs: nowMs + durationMs, durationMs });
      }
      spAudio.unlock();
      spAudio.playDeployUnit(4, 1);
      setRecentDeploySlot(compId);
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
      }
      deployPulseTimerRef.current = window.setTimeout(() => {
        deployPulseTimerRef.current = null;
        setRecentDeploySlot(null);
      }, 220);

      if (activeLoadout && mySeat && hud.phase === MatchPhase.Active) {
        const sq = activeLoadout.squads.find((s) => s.id === compId);
        if (sq && sq.units.length > 0) {
          const cost = computeSPASquadCost(sq, config.units, effectiveSquadCostMult);
          if (cost > 0) {
            const liveSeat = latestStateRef.current?.seats?.[mySeat.seatIndex] ?? mySeat;
            const prevCost = pendingDeployRef.current?.cost ?? 0;
            const prevUnits = pendingDeployRef.current?.units ?? 0;
            pendingQueueRef.current.push({
              cost,
              units: sq.units.length,
              baseResource: Math.max(0, liveSeat.resourceCurrent - prevCost),
              baseUnits: liveSeat.activeUnitCount + prevUnits,
              expiresAt: nowMs + 420,
            });
            syncPendingDeployTotals();
            if (pendingDeployTimerRef.current !== null) {
              window.clearTimeout(pendingDeployTimerRef.current);
            }
            pendingDeployTimerRef.current = window.setTimeout(() => {
              pendingDeployTimerRef.current = null;
              syncPendingDeployTotals();
            }, 430);
          }
        }
      }

      setActiveBattalion(compId > 4 ? 2 : 1);
      setSelectedSquadRow((compId - 1) % 4);
      deploySquad(compId);
    },
    [
      deploySquad,
      effectiveDeployCooldownTicks,
      handleDeployBlocked,
      activeLoadout,
      mySeat,
      hud.phase,
      config.units,
      effectiveSquadCostMult,
      latestStateRef,
      syncPendingDeployTotals,
    ]
  );

  const handleDeploySlotIfValid = useCallback(
    (slotId: number) => {
      if (
        status !== 'connected' ||
        hud.phase !== MatchPhase.Active ||
        isOverlayOpenForPilot ||
        !activeLoadout ||
        !mySeat
      ) {
        return;
      }
      const cooldownTicks = effectiveDeployCooldownTicks;
      if (cooldownTicks > 0 && lastDeployMsRef.current > 0) {
        const minIntervalMs = (cooldownTicks * 1000) / 60 - 10;
        if (performance.now() - lastDeployMsRef.current < minIntervalMs) {
          handleDeployBlocked();
          return;
        }
      }
      const sq = activeLoadout.squads.find((s) => s.id === slotId);
      if (!sq || sq.units.length === 0) return;
      const cost = computeSPASquadCost(sq, config.units, effectiveSquadCostMult);
      const liveSeat = latestStateRef.current?.seats?.[mySeat.seatIndex] ?? mySeat;
      const liveHasOrigin =
        deployOrigin === 'flagship_only'
          ? liveSeat.flagshipAlive
          : deployOrigin === 'base_only'
          ? liveSeat.baseAlive
          : liveSeat.flagshipAlive || liveSeat.baseAlive;
      if (
        liveSeat.eliminated ||
        !liveHasOrigin ||
        (deployLocksOnFlagshipLoss && !liveSeat.flagshipAlive)
      ) {
        handleDeployBlocked();
        return;
      }
      const pendingCost = pendingDeployRef.current?.cost ?? 0;
      const pendingUnits = pendingDeployRef.current?.units ?? 0;
      const resCurrent = Math.max(0, (liveSeat.resourceCurrent ?? 0) - pendingCost);
      const shipCount = (liveSeat.activeUnitCount ?? 0) + pendingUnits;
      const shipCap =
        latestStateRef.current?.maxActiveUnitsPerSeat || hud.maxActiveUnitsPerSeat || 40;
      if (cost > 0 && resCurrent >= cost && shipCount + sq.units.length <= shipCap) {
        handleDeploySquadWithAudio(sq.id);
      } else {
        handleDeployBlocked();
      }
    },
    [
      status,
      hud.phase,
      hud.maxActiveUnitsPerSeat,
      isOverlayOpenForPilot,
      activeLoadout,
      mySeat,
      config,
      latestStateRef,
      deployOrigin,
      deployLocksOnFlagshipLoss,
      effectiveDeployCooldownTicks,
      effectiveSquadCostMult,
      handleDeploySquadWithAudio,
      handleDeployBlocked,
    ]
  );

  const countdownSec = Math.ceil(hud.countdownTicks / 60);

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#06070a] overflow-hidden select-none flex">
      {/* Live 60Hz Direct WebGL Arena Canvas with Central Bottom Cockpit Cutout HUD */}
      <div className="relative flex-1 min-w-0 min-h-0 h-full">
        <div className="absolute inset-0">
          <ArenaViewport
            latestStateRef={latestStateRef}
            consumeLatestSnapshot={consumeLatestSnapshot}
            consumeQueuedSnapshots={consumeQueuedSnapshots}
            resources={config.resources}
            units={config.units}
            mySeatIndex={mySeat?.seatIndex ?? -1}
            manualControlEnabled={manualFlagshipEnabled}
            onFlagshipAimChange={handleFlagshipAimChange}
            selectedSquadLocked={selectedSquadLocked}
            activeBattalion={activeBattalion}
            radialSlots={radialSlots}
            deployControlsEnabled={deployControlsEnabled}
            onToggleBattalion={handleToggleBattalion}
            onSelectSquadSlot={handleSelectSquadSlot}
            onDeploySquad={handleDeploySlotIfValid}
            deployCooldown={deployCooldown}
            recentDeploySlot={recentDeploySlot}
            deployErrorFlashNonce={deployErrorFlashNonce}
          />
        </div>

        {/* Non-Blocking Combat Overlays */}
        <div className="pointer-events-none absolute inset-0 z-20">
          {/* Non-blocking Comms-HUD in top-center */}
          {hud.phase === MatchPhase.Active && (
            <CommsHudOverlay incomingEvent={latestCommsEvent} topOffsetPx={12} />
          )}

          {/* Countdown / Connecting Overlay (Opaque Bulkhead Plate, Zero backdrop-filter) */}
          {(hud.phase === MatchPhase.Lobby || hud.phase === MatchPhase.Countdown) && (
            <div className="absolute inset-0 flex items-center justify-center">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="emerald"
                microgrid
                contentClassName="px-10 py-6 text-center"
              >
                <div className="text-xs font-mono uppercase tracking-[0.22em] text-[var(--spa-emerald)]">
                  Mission {missionCode} · {mission.title}
                </div>
                <div className="font-display text-5xl font-extrabold text-[var(--spa-text-primary)] mt-1 spa-tabular">
                  {hud.phase === MatchPhase.Countdown ? countdownSec : 'SYNCING'}
                </div>
              </TacticalFrame>
            </div>
          )}

          {/* Connection Lost / Room Closed Overlay */}
          {roomClosedReason && !defeatOverlayOpen && (
            <div className="pointer-events-auto absolute inset-0 bg-[rgba(3,5,10,0.88)] flex items-center justify-center p-4 z-40">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="amber"
                className="w-full max-w-md shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
                contentClassName="p-6 text-center gap-4"
              >
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-amber-hot)]">
                  Mission Link Interrupted
                </div>
                <p className="text-xs leading-relaxed text-[var(--spa-text-secondary)]">
                  {roomClosedReason}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="md"
                    onClick={onRefitAndRetry}
                  >
                    <RotateCcw className="size-3.5" />
                    <span>Refit &amp; Retry</span>
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="md"
                    onClick={onReturnToSelect}
                    className="bg-[var(--spa-border-dim)]"
                  >
                    Mission Select
                  </ChamferButton>
                </div>
              </TacticalFrame>
            </div>
          )}

          {/* Recording Mission Victory Poll Overlay */}
          {recordingResult && !defeatOverlayOpen && (
            <div className="pointer-events-auto absolute inset-0 bg-[rgba(3,5,10,0.82)] flex items-center justify-center p-4 z-40">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="emerald"
                microgrid
                className="w-full max-w-sm shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
                contentClassName="px-8 py-6 text-center gap-2"
              >
                <div className="text-[10px] font-mono uppercase tracking-[0.22em] text-[var(--spa-emerald)]">
                  OP-{missionCode} · Sector Secured
                </div>
                <div className="font-display text-2xl font-extrabold uppercase tracking-wider text-[var(--spa-text-primary)]">
                  Recording Mission Victory...
                </div>
                <div className="text-[11px] font-mono text-[var(--spa-text-secondary)]">
                  Syncing campaign unlocks &amp; battle telemetry
                </div>
              </TacticalFrame>
            </div>
          )}

          {/* Defeat Overlay */}
          {defeatOverlayOpen && (
            <div className="pointer-events-auto absolute inset-0 bg-[rgba(3,5,10,0.86)] flex items-center justify-center p-4 z-40">
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="magenta"
                className="w-full max-w-md shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
                contentClassName="p-6 text-center gap-4"
              >
                <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#ff8aa0]">
                  Mission {missionCode} Failed
                </div>
                <h3 className="font-display text-3xl font-extrabold uppercase text-[var(--spa-text-primary)]">
                  Fleet Defeated
                </h3>
                <p className="text-xs text-[var(--spa-text-secondary)]">
                  Re-engage immediately with your current fleet or refit your 4×5 squad formations.
                </p>
                {retryError && (
                  <TelemetryWell tone="danger" compact contentClassName="px-3 py-1.5 text-[11px] text-[#ffb4c2]">
                    {retryError}
                  </TelemetryWell>
                )}
                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                  {canInstantRetry && (
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="md"
                      disabled={retrying}
                      onClick={() => void handleInstantRetryClick()}
                    >
                      <Zap className="size-3.5" />
                      <span>{retrying ? 'Restarting...' : 'Instant Retry'}</span>
                    </ChamferButton>
                  )}
                  <ChamferButton
                    type="button"
                    variant={canInstantRetry ? 'telemetry' : 'primary'}
                    size="md"
                    disabled={retrying}
                    onClick={() => {
                      leaveSeat();
                      setDefeatOverlayOpen(false);
                      onRefitAndRetry();
                    }}
                  >
                    <RotateCcw className="size-3.5" />
                    <span>Refit &amp; Retry</span>
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="md"
                    disabled={retrying}
                    onClick={() => {
                      leaveSeat();
                      setDefeatOverlayOpen(false);
                      onReturnToSelect();
                    }}
                    className="bg-[var(--spa-border-dim)]"
                  >
                    Mission Select
                  </ChamferButton>
                </div>
              </TacticalFrame>
            </div>
          )}
        </div>

        {/* Minimal Corner Live HUD Trigger + Fortnite-Style Live Pause, Telemetry & Comms/Party Pop-Out */}
        <ArenaMatchHud
          player={player}
          status={status}
          hud={hud}
          mySeat={displayMySeat}
          latestStateRef={latestStateRef}
          config={config}
          activeLoadout={activeLoadout}
          open={
            pauseMenuOpen &&
            !defeatOverlayOpen &&
            !rulesModalOpen &&
            !recordingResult &&
            !roomClosedReason
          }
          onOpenChange={(nextOpen) => {
            if (recordingResult || defeatOverlayOpen || Boolean(roomClosedReason)) return;
            setPauseMenuOpen(nextOpen);
          }}
          disabled={defeatOverlayOpen || recordingResult || Boolean(roomClosedReason)}
          missionLabel={`MISSION ${missionCode}`}
          missionTitle={mission.title}
          canInstantRetry={canInstantRetry}
          retrying={retrying}
          retryError={retryError}
          onInstantRetry={handleInstantRetryClick}
          onRefitAndRetry={() => {
            stopOwnedCampaignBgm();
            narrativeAudio.stop();
            leaveSeat();
            onRefitAndRetry();
          }}
          onReturnToCampaignSelect={() => {
            stopOwnedCampaignBgm();
            narrativeAudio.stop();
            leaveSeat();
            onReturnToSelect();
          }}
          activeBattalion={activeBattalion}
          selectedSquadSlot={selectedSquadSlot}
          onToggleBattalion={handleToggleBattalion}
          onDeploySquad={handleDeploySquadWithAudio}
          recentDeploySlot={recentDeploySlot}
          telemetryEvents={telemetryEvents}
          deployCooldownEndMs={deployCooldown.endMs}
          deployCooldownDurationMs={deployCooldown.durationMs}
          canAccessDiagnostics={isDevTesterOrAdminRole(player.role)}
        />
      </div>

      {/* Dedicated Match Hotkeys Controller (auto-unmounts when leaving live-match stage) */}
      <ArenaHotkeys
        status={status}
        hud={hud}
        mySeat={displayMySeat}
        latestStateRef={latestStateRef}
        pendingDeployRef={pendingDeployRef}
        lastDeployMsRef={lastDeployMsRef}
        config={config}
        activeLoadout={activeLoadout}
        activeBattalion={activeBattalion}
        onToggleBattalion={handleToggleBattalion}
        isPaused={pauseMenuOpen}
        isModalOpen={
          rulesModalOpen || defeatOverlayOpen || recordingResult || Boolean(roomClosedReason)
        }
        isLobbyOpen={false}
        manualFlagshipEnabled={manualFlagshipEnabled}
        onFlagshipMoveChange={handleFlagshipMoveChange}
        onDeploySquad={handleDeploySquadWithAudio}
        onDeployBlocked={handleDeployBlocked}
        onToggleMenu={handleTogglePauseMenu}
        escapeManagedByDialog
      />

      <SpacePiratesArenaRulesModal
        open={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
        config={{ ruleset: config.ruleset, units: config.units, resources: config.resources }}
      />
    </div>
  );
};
