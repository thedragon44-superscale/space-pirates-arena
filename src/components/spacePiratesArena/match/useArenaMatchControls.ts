// src/components/spacePiratesArena/match/useArenaMatchControls.ts
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { spAudio } from '../../../audio/spacePiratesAudio';
import { SPAConnectionStatus, SPAHudState } from '../../../hooks/useSpacePiratesArenaSocket';
import {
  MatchPhase,
  PracticeDeployScope,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
  SkirmishMode,
} from '../../../parsers/spacePiratesArenaCodec';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  computeSPASquadCost,
} from '../../../services/spaService';
import {
  areRadialSquadSlotsEqual,
  buildRadialSquadSlots,
  type RadialSquadSlotViewModel,
} from '../viewport/ArenaRadialDeployWheel';

export interface UseArenaMatchControlsParams {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  latestStateRef: React.MutableRefObject<SPAServerStateSnapshot | null>;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  roomId: string;
  isOverlayOpen: boolean;
  deploySquad: (compId: number) => void;
  sendFlagshipInput: (
    moveForward: number,
    moveStrafe: number,
    aimX: number,
    aimY: number,
    hasAim: boolean,
    manualFire: boolean
  ) => void;
  pushDeployEcho: (squadName: string, cost: number) => void;
}

export function useArenaMatchControls({
  status,
  hud,
  mySeat,
  latestStateRef,
  config,
  activeLoadout,
  roomId,
  isOverlayOpen,
  deploySquad,
  sendFlagshipInput,
  pushDeployEcho,
}: UseArenaMatchControlsParams) {
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [selectedSquadRow, setSelectedSquadRow] = useState<number>(0);
  const [recentDeploySlot, setRecentDeploySlot] = useState<number | null>(null);
  const [deployCooldown, setDeployCooldown] = useState<{ endMs: number; durationMs: number }>({
    endMs: 0,
    durationMs: 0,
  });
  const [deployErrorFlashNonce, setDeployErrorFlashNonce] = useState<number>(0);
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
  const pendingQueueRef = useRef<
    Array<{ cost: number; units: number; baseResource: number; baseUnits: number; expiresAt: number }>
  >([]);
  const [pendingDeploy, setPendingDeploy] = useState<{
    cost: number;
    units: number;
  } | null>(null);
  const pendingDeployRef = useRef<{ cost: number; units: number } | null>(null);
  const lastDeployMsRef = useRef<number>(0);
  const pendingDeployTimerRef = useRef<number | null>(null);
  const mySeatRef = useRef<SPASeatSnapshot | null>(mySeat);
  mySeatRef.current = mySeat;
  const mySeatIndex = mySeat?.seatIndex ?? -1;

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

  const handleDeployBlocked = useCallback(() => {
    spAudio.unlock();
    spAudio.playUiCue('ui.error');
    setDeployErrorFlashNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    return () => {
      if (deployPulseTimerRef.current !== null) {
        window.clearTimeout(deployPulseTimerRef.current);
      }
      if (pendingDeployTimerRef.current !== null) {
        window.clearTimeout(pendingDeployTimerRef.current);
      }
    };
  }, []);

  // Reconcile optimistic deploy queue incrementally as server echoes confirm resources / unit counts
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

  const activeGameModeForPilot =
    config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
  const effectiveSquadCostMult =
    (config?.ruleset.squadCostMultiplier ?? 1) *
    (activeGameModeForPilot?.rules.unitCostMult ?? 1);
  const effectiveDeployCooldownTicks = Math.round(
    (config?.ruleset.deployCooldownTicks ?? 0) *
      (activeGameModeForPilot?.rules.deployCooldownMult ?? 1)
  );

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

      // Immediate 0ms optimistic deduction preview until authoritative server confirmation arrives (or 420ms safety timeout)
      const seatForDeploy = mySeatRef.current;
      if (config && activeLoadout && seatForDeploy && hud.phase === MatchPhase.Active) {
        const sq = activeLoadout.squads.find((s) => s.id === compId);
        if (sq && sq.units.length > 0) {
          const cost = computeSPASquadCost(sq, config.units, effectiveSquadCostMult);
          if (cost > 0) {
            pushDeployEcho(sq.name || `Squad ${sq.id}`, cost);
            const liveSeat =
              latestStateRef.current?.seats?.[seatForDeploy.seatIndex] ?? seatForDeploy;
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
      config,
      activeLoadout,
      mySeatIndex,
      hud.phase,
      latestStateRef,
      pushDeployEcho,
      handleDeployBlocked,
      syncPendingDeployTotals,
      effectiveSquadCostMult,
      effectiveDeployCooldownTicks,
    ]
  );

  const selectedSquadSlot = activeBattalion === 1 ? selectedSquadRow + 1 : selectedSquadRow + 5;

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

  const handleScrollSquad = useCallback(
    (delta: 1 | -1) => {
      const populated = getPopulatedRowsForBattalion(activeBattalion);
      setSelectedSquadRow((prevRow) => {
        if (populated.length === 0) {
          return (prevRow + delta + 4) % 4;
        }
        const idx = populated.indexOf(prevRow);
        if (idx === -1) {
          return delta > 0 ? populated[0] : populated[populated.length - 1];
        }
        return populated[(idx + delta + populated.length) % populated.length];
      });
    },
    [activeBattalion, getPopulatedRowsForBattalion]
  );

  // Keep highlighted squad row pointing at a populated slot when loadout changes
  useEffect(() => {
    const populated = getPopulatedRowsForBattalion(activeBattalion);
    if (populated.length > 0 && !populated.includes(selectedSquadRow)) {
      setSelectedSquadRow(populated[0]);
    }
  }, [activeBattalion, selectedSquadRow, getPopulatedRowsForBattalion]);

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
  const modeHasFlagship =
    Boolean(
      activeGameModeForPilot
        ? activeGameModeForPilot.rules.spawnFlagship
        : hud.skirmishMode === SkirmishMode.FlagshipBattle
    ) || Boolean(mySeat?.flagshipAlive);
  const isPracticeMode = hud.matchMode === 'practice';
  const practiceDeployScope =
    hud.practiceTelemetry?.deployScope ?? PracticeDeployScope.SOLO;
  const practiceControlledId = hud.practiceTelemetry?.controlledEntityId ?? 0;

  const isFreeDeploy = Boolean(activeGameModeForPilot?.rules.freeDeployEnabled);
  const isMidMatchDeployDisabled = Boolean(
    activeGameModeForPilot?.rules.disableMidMatchDeploy
  );
  const isDuelFormat =
    activeGameModeForPilot?.rules.matchFormat === 'solo_duel' ||
    activeGameModeForPilot?.rules.matchFormat === 'squad_duel';

  const deployControlsEnabled =
    status === 'connected' &&
    !isOverlayOpen &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    (isPracticeMode
      ? practiceDeployScope === PracticeDeployScope.FULL_FLEET && Boolean(mySeat && !mySeat.eliminated)
      : !isMidMatchDeployDisabled &&
        Boolean(
          mySeat &&
            !mySeat.eliminated &&
            hasDeployOrigin &&
            !(hud.phase === MatchPhase.Active && deployLocksOnFlagshipLoss && !mySeat.flagshipAlive)
        ));

  const handleDeploySlotIfValid = useCallback(
    (slotId: number) => {
      const seatForDeploy = mySeatRef.current;
      if (
        status !== 'connected' ||
        hud.phase !== MatchPhase.Active ||
        isOverlayOpen ||
        !activeLoadout ||
        !seatForDeploy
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
      if (isMidMatchDeployDisabled) {
        handleDeployBlocked();
        return;
      }
      const sq = activeLoadout.squads.find((s) => s.id === slotId);
      if (!sq || sq.units.length === 0) return;
      const cost = isFreeDeploy
        ? 0
        : config
        ? computeSPASquadCost(sq, config.units, effectiveSquadCostMult)
        : 0;
      const liveSeat =
        latestStateRef.current?.seats?.[seatForDeploy.seatIndex] ?? seatForDeploy;
      if (
        liveSeat.eliminated ||
        !liveSeat.baseAlive ||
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
      if ((isFreeDeploy || (cost > 0 && resCurrent >= cost)) && shipCount + sq.units.length <= shipCap) {
        handleDeploySquadWithAudio(sq.id);
      } else {
        handleDeployBlocked();
      }
    },
    [
      status,
      hud.phase,
      hud.maxActiveUnitsPerSeat,
      isOverlayOpen,
      activeLoadout,
      mySeatIndex,
      config,
      latestStateRef,
      deployLocksOnFlagshipLoss,
      isFreeDeploy,
      isMidMatchDeployDisabled,
      effectiveDeployCooldownTicks,
      effectiveSquadCostMult,
      handleDeploySquadWithAudio,
      handleDeployBlocked,
    ]
  );

  const handleRightClickDeploy = useCallback(() => {
    handleDeploySlotIfValid(selectedSquadSlot);
  }, [handleDeploySlotIfValid, selectedSquadSlot]);

  const hasLiveFlagship = Boolean(
    mySeat &&
      !mySeat.eliminated &&
      (hud.phase === MatchPhase.Countdown
        ? mySeat.flagshipAlive || (modeHasFlagship && mySeat.baseAlive)
        : mySeat.flagshipAlive)
  );
  const manualFlagshipEnabled = isPracticeMode
    ? status === 'connected' &&
      !isOverlayOpen &&
      hud.phase === MatchPhase.Active &&
      practiceControlledId > 0
    : status === 'connected' &&
      !isOverlayOpen &&
      (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
      ((modeHasFlagship && hasLiveFlagship) ||
        (isDuelFormat && Boolean(mySeat && !mySeat.eliminated)));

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

  // Keep server deadman timer (500ms) alive while holding movement keys or fire button,
  // without duplicating traffic when pointermove/key changes already sent a frame recently.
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

  // Flush held movement/fire immediately when entering Active phase so holding LMB across Countdown->Active fires on tick 1
  useEffect(() => {
    if (hud.phase === MatchPhase.Active && manualFlagshipEnabled) {
      const inp = flagshipInputRef.current;
      if (inp.moveForward !== 0 || inp.moveStrafe !== 0 || inp.manualFire) {
        flushFlagshipInput(true);
      }
    }
  }, [hud.phase, manualFlagshipEnabled, flushFlagshipInput]);

  // Reset active battalion, highlighted squad, deploy cooldown, and stale flagship aim on Lobby / Countdown / Finished / round change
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

  const displayMySeat = useMemo<SPASeatSnapshot | null>(() => {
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

  const displayHud = useMemo(() => {
    if (!displayMySeat || !pendingDeploy) return hud;
    return {
      ...hud,
      seats: hud.seats.map((s) =>
        s.seatIndex === displayMySeat.seatIndex ? displayMySeat : s
      ),
    };
  }, [hud, displayMySeat, pendingDeploy]);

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
    displayMySeat &&
      hud.phase === MatchPhase.Active &&
      deployLocksOnFlagshipLoss &&
      !displayMySeat.flagshipAlive
  );

  return {
    activeBattalion,
    selectedSquadRow,
    selectedSquadSlot,
    recentDeploySlot,
    deployCooldown,
    deployErrorFlashNonce,
    pendingDeployRef,
    lastDeployMsRef,
    deployLocksOnFlagshipLoss,
    modeHasFlagship,
    deployControlsEnabled,
    hasLiveFlagship,
    manualFlagshipEnabled,
    displayMySeat,
    displayHud,
    selectedSquadLocked,
    radialSlots,
    handleDeploySquadWithAudio,
    handleDeploySlotIfValid,
    handleDeployBlocked,
    getPopulatedRowsForBattalion,
    handleSelectSquadSlot,
    handleToggleBattalion,
    handleScrollSquad,
    handleRightClickDeploy,
    flushFlagshipInput,
    handleFlagshipMoveChange,
    handleFlagshipAimChange,
  };
}
