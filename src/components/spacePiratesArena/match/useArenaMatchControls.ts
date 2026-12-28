// src/components/spacePiratesArena/match/useArenaMatchControls.ts
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { spAudio } from '../../../audio/spacePiratesAudio';
import { SPAConnectionStatus, SPAHudState } from '../../../hooks/useSpacePiratesArenaSocket';
import {
  MatchPhase,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
  SkirmishMode,
} from '../../../parsers/spacePiratesArenaCodec';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  computeSPASquadCost,
} from '../../../services/spaService';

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
  const [pendingDeploy, setPendingDeploy] = useState<{
    cost: number;
    units: number;
    baseResource: number;
    baseUnits: number;
  } | null>(null);
  const pendingDeployRef = useRef<{ cost: number; units: number } | null>(null);
  const lastDeployMsRef = useRef<number>(0);
  const pendingDeployTimerRef = useRef<number | null>(null);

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

  // Reconcile optimistic deploy overlay as soon as authoritative server echo updates resources or ship count
  useEffect(() => {
    if (!pendingDeploy) return;
    const confirmed =
      hud.phase !== MatchPhase.Active ||
      !mySeat ||
      mySeat.resourceCurrent < pendingDeploy.baseResource ||
      mySeat.activeUnitCount > pendingDeploy.baseUnits;
    if (confirmed) {
      if (pendingDeployTimerRef.current !== null) {
        window.clearTimeout(pendingDeployTimerRef.current);
        pendingDeployTimerRef.current = null;
      }
      pendingDeployRef.current = null;
      setPendingDeploy(null);
    }
  }, [pendingDeploy, hud.phase, hud.roundNumber, mySeat]);

  const handleDeploySquadWithAudio = useCallback(
    (compId: number) => {
      const nowMs = performance.now();
      lastDeployMsRef.current = nowMs;
      const cooldownTicks = config?.ruleset.deployCooldownTicks ?? 0;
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

      // Immediate 0ms optimistic deduction preview until authoritative server confirmation arrives (or 400ms safety timeout)
      if (config && activeLoadout && mySeat && hud.phase === MatchPhase.Active) {
        const sq = activeLoadout.squads.find((s) => s.id === compId);
        if (sq && sq.units.length > 0) {
          const cost = computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier);
          if (cost > 0) {
            pushDeployEcho(sq.name || `Squad ${sq.id}`, cost);
            const prevSync = pendingDeployRef.current;
            pendingDeployRef.current = prevSync
              ? { cost: prevSync.cost + cost, units: prevSync.units + sq.units.length }
              : { cost, units: sq.units.length };
            setPendingDeploy((prev) =>
              prev
                ? {
                    ...prev,
                    cost: prev.cost + cost,
                    units: prev.units + sq.units.length,
                  }
                : {
                    cost,
                    units: sq.units.length,
                    baseResource: mySeat.resourceCurrent,
                    baseUnits: mySeat.activeUnitCount,
                  }
            );
            if (pendingDeployTimerRef.current !== null) {
              window.clearTimeout(pendingDeployTimerRef.current);
            }
            pendingDeployTimerRef.current = window.setTimeout(() => {
              pendingDeployTimerRef.current = null;
              pendingDeployRef.current = null;
              setPendingDeploy(null);
            }, 400);
          }
        }
      }

      setActiveBattalion(compId > 4 ? 2 : 1);
      setSelectedSquadRow((compId - 1) % 4);
      deploySquad(compId);
    },
    [deploySquad, config, activeLoadout, mySeat, hud.phase, pushDeployEcho]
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

  const activeGameModeForPilot =
    config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
  const deployLocksOnFlagshipLoss = Boolean(
    activeGameModeForPilot?.rules.spawnFlagship &&
      activeGameModeForPilot.rules.flagshipLossLocksDeploy
  );
  const modeHasFlagship =
    Boolean(
      activeGameModeForPilot
        ? activeGameModeForPilot.rules.spawnFlagship
        : hud.skirmishMode === SkirmishMode.FlagshipBattle
    ) || Boolean(mySeat?.flagshipAlive);
  const deployControlsEnabled =
    status === 'connected' &&
    !isOverlayOpen &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    Boolean(
      mySeat &&
        !mySeat.eliminated &&
        mySeat.baseAlive &&
        !(hud.phase === MatchPhase.Active && deployLocksOnFlagshipLoss && !mySeat.flagshipAlive)
    );

  const handleRightClickDeploy = useCallback(() => {
    if (
      status !== 'connected' ||
      hud.phase !== MatchPhase.Active ||
      isOverlayOpen ||
      !activeLoadout ||
      !mySeat
    ) {
      return;
    }
    const cooldownTicks = config?.ruleset.deployCooldownTicks ?? 0;
    if (cooldownTicks > 0 && lastDeployMsRef.current > 0) {
      const minIntervalMs = (cooldownTicks * 1000) / 60 - 10;
      if (performance.now() - lastDeployMsRef.current < minIntervalMs) {
        return;
      }
    }
    const sq = activeLoadout.squads.find((s) => s.id === selectedSquadSlot);
    if (!sq || sq.units.length === 0) return;
    const cost = config
      ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
      : 0;
    const liveSeat = latestStateRef.current?.seats?.[mySeat.seatIndex] ?? mySeat;
    if (
      liveSeat.eliminated ||
      !liveSeat.baseAlive ||
      (deployLocksOnFlagshipLoss && !liveSeat.flagshipAlive)
    ) {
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
    }
  }, [
    status,
    hud.phase,
    hud.maxActiveUnitsPerSeat,
    isOverlayOpen,
    activeLoadout,
    mySeat,
    selectedSquadSlot,
    config,
    latestStateRef,
    deployLocksOnFlagshipLoss,
    handleDeploySquadWithAudio,
  ]);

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
    !isOverlayOpen &&
    (hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown) &&
    hasLiveFlagship;

  const flushFlagshipInput = useCallback(
    (force = false) => {
      const now = performance.now();
      const elapsed = now - lastFlagshipSendMsRef.current;
      if (!force && elapsed < 40) {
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
          }, Math.max(8, 40 - elapsed));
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

  const selectedSquadPill = useMemo(() => {
    const sq = activeLoadout?.squads.find((s) => s.id === selectedSquadSlot);
    if (!sq || sq.units.length === 0) {
      return { name: '', cost: 0, affordable: false, capBlocked: false, locked: false };
    }
    const cost = config
      ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
      : 0;
    const shipCap = hud.maxActiveUnitsPerSeat || 40;
    const locked = Boolean(
      displayMySeat &&
        hud.phase === MatchPhase.Active &&
        deployLocksOnFlagshipLoss &&
        !displayMySeat.flagshipAlive
    );
    const capBlocked = Boolean(
      displayMySeat && displayMySeat.activeUnitCount + sq.units.length > shipCap
    );
    const affordable = Boolean(
      displayMySeat &&
        !displayMySeat.eliminated &&
        displayMySeat.baseAlive &&
        !locked &&
        !capBlocked &&
        cost > 0 &&
        displayMySeat.resourceCurrent >= cost
    );
    return { name: sq.name || `Squad ${sq.id}`, cost, affordable, capBlocked, locked };
  }, [
    activeLoadout,
    selectedSquadSlot,
    config,
    displayMySeat,
    hud.maxActiveUnitsPerSeat,
    hud.phase,
    deployLocksOnFlagshipLoss,
  ]);

  return {
    activeBattalion,
    selectedSquadRow,
    selectedSquadSlot,
    recentDeploySlot,
    deployCooldown,
    pendingDeployRef,
    lastDeployMsRef,
    deployLocksOnFlagshipLoss,
    modeHasFlagship,
    deployControlsEnabled,
    hasLiveFlagship,
    manualFlagshipEnabled,
    displayMySeat,
    displayHud,
    selectedSquadPill,
    handleDeploySquadWithAudio,
    getPopulatedRowsForBattalion,
    handleToggleBattalion,
    handleScrollSquad,
    handleRightClickDeploy,
    flushFlagshipInput,
    handleFlagshipMoveChange,
    handleFlagshipAimChange,
  };
}
