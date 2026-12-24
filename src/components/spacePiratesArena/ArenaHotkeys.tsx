// src/components/spacePiratesArena/ArenaHotkeys.tsx
// Dedicated headless match hotkey controller mounted ONLY during active gameplay.
// Unmounting when returning to ArenaLobbyView / Campaign menus automatically unbinds all match shortcuts.
import React, { useEffect, useRef } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { useClientSettingsUiStore } from '../common/ClientSettingsSidebar';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  MatchPhase,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
} from '../../parsers/spacePiratesArenaCodec';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  computeSPASquadCost,
} from '../../services/spaService';

const SQUAD_SLOT_BY_CODE: Record<string, number> = {
  Digit1: 1,
  Digit2: 2,
  Digit3: 3,
  Digit4: 4,
  Numpad1: 1,
  Numpad2: 2,
  Numpad3: 3,
  Numpad4: 4,
};

const SQUAD_SLOT_BY_KEY: Record<string, number> = {
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
};

const resolveSquadDigitSlot = (e: KeyboardEvent): number | null => {
  return SQUAD_SLOT_BY_CODE[e.code] ?? SQUAD_SLOT_BY_KEY[e.key] ?? null;
};

const isRepeatKeyEvent = (e: KeyboardEvent): boolean => e.repeat;

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
};

const resolveWasdKey = (e: KeyboardEvent): 'w' | 'a' | 's' | 'd' | null => {
  switch (e.code) {
    case 'KeyW':
      return 'w';
    case 'KeyA':
      return 'a';
    case 'KeyS':
      return 's';
    case 'KeyD':
      return 'd';
    default:
      break;
  }
  const key = e.key.toLowerCase();
  if (key === 'w' || key === 'a' || key === 's' || key === 'd') {
    return key;
  }
  return null;
};

export interface ArenaHotkeysProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  /** Live unthrottled snapshot ref so deploy hotkeys never stall behind the 180ms React HUD throttle */
  latestStateRef?: React.MutableRefObject<SPAServerStateSnapshot | null>;
  /** Synchronous in-flight optimistic deploy totals to prevent rapid double-deploy before server echo */
  pendingDeployRef?: React.RefObject<{ cost: number; units: number } | null>;
  /** Timestamp (performance.now()) of last local deploy for server deployCooldownTicks parity */
  lastDeployMsRef?: React.RefObject<number>;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  /** Currently toggled battalion (1 = slots 1–4, 2 = slots 5–8) */
  activeBattalion: 1 | 2;
  /** Toggle active battalion via Shift key */
  onToggleBattalion: () => void;
  /** True when in-match pause/command menu is open */
  isPaused: boolean;
  /** True when a secondary modal/overlay (e.g., Field Manual, Map Picker, Defeat screen) is open */
  isModalOpen?: boolean;
  /** True when the lobby is open (defaults to hud.phase === MatchPhase.Lobby) */
  isLobbyOpen?: boolean;
  onDeploySquad: (compId: number) => void;
  /** True when the human player has a live mobile flagship to pilot with WASD */
  manualFlagshipEnabled?: boolean;
  /** Called with normalized ship-relative movement axes (W=+1, S=-1; D=+1, A=-1) */
  onFlagshipMoveChange?: (moveForward: number, moveStrafe: number) => void;
  /** Esc menu toggle handler during Countdown / Active phases */
  onToggleMenu?: () => void;
  /** When true, Base UI <Dialog> owns Escape dismissal while isPaused is true (prevents Esc close+reopen double-fire) */
  escapeManagedByDialog?: boolean;
  /** Optional future match action hooks while still preventing WebKitGTK default Space/Tab behavior */
  onSpaceAction?: () => void;
  onTabAction?: () => void;
}

export const ArenaHotkeys: React.FC<ArenaHotkeysProps> = React.memo(
  ({
    status,
    hud,
    mySeat,
    latestStateRef,
    pendingDeployRef,
    lastDeployMsRef,
    config,
    activeLoadout,
    activeBattalion,
    onToggleBattalion,
    isPaused,
    isModalOpen = false,
    isLobbyOpen = false,
    onDeploySquad,
    manualFlagshipEnabled = false,
    onFlagshipMoveChange,
    onToggleMenu,
    escapeManagedByDialog = false,
    onSpaceAction,
    onTabAction,
  }) => {
    const clientSettingsOpen = useClientSettingsUiStore((s) => s.open);
    const lobbyOpen = isLobbyOpen || hud.phase === MatchPhase.Lobby;
    const isOverlayOpen = isPaused || isModalOpen || lobbyOpen || clientSettingsOpen;
    const isMatchActive = hud.phase === MatchPhase.Active;
    const isLiveOrCountdown =
      hud.phase === MatchPhase.Active || hud.phase === MatchPhase.Countdown;
    const activeGameMode = config?.gameModes?.find((m) => m.modeKey === hud.gameModeKey) ?? null;
    const deployLocksOnFlagshipLoss = Boolean(
      activeGameMode?.rules.spawnFlagship && activeGameMode.rules.flagshipLossLocksDeploy
    );
    const seatCanAct =
      status === 'connected' && !!mySeat && !mySeat.eliminated && mySeat.baseAlive;
    const seatCanDeploy =
      seatCanAct && !(deployLocksOnFlagshipLoss && mySeat && !mySeat.flagshipAlive);
    const seatCanPilot =
      manualFlagshipEnabled &&
      status === 'connected' &&
      !!mySeat &&
      !mySeat.eliminated &&
      (hud.phase === MatchPhase.Countdown
        ? mySeat.flagshipAlive || mySeat.baseAlive
        : mySeat.flagshipAlive);

    // 1. Squad deploy shortcuts (physical Digit1–Digit4 / Numpad1–4 deploy active battalion:
    // I -> slots 1–4, II -> slots 5–8; works on non-QWERTY layouts and even if Shift is held).
    const combatEnabled = isMatchActive && !isOverlayOpen && seatCanDeploy && !!activeLoadout;
    useEffect(() => {
      if (!combatEnabled) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
        if (isEditableTarget(e.target)) return;
        const baseSlot = resolveSquadDigitSlot(e);
        if (!baseSlot || !activeLoadout || !mySeat) return;
        e.preventDefault();

        const cooldownTicks = config?.ruleset.deployCooldownTicks ?? 0;
        if (cooldownTicks > 0 && lastDeployMsRef?.current) {
          const minIntervalMs = (cooldownTicks * 1000) / 60 - 10;
          if (performance.now() - lastDeployMsRef.current < minIntervalMs) {
            return;
          }
        }

        const slotNum = activeBattalion === 2 ? baseSlot + 4 : baseSlot;
        const sq = activeLoadout.squads.find((s) => s.id === slotNum);
        if (!sq || sq.units.length === 0) return;

        const cost = config
          ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
          : 0;
        const liveSeat = latestStateRef?.current?.seats?.[mySeat.seatIndex] ?? mySeat;
        if (
          liveSeat.eliminated ||
          !liveSeat.baseAlive ||
          (deployLocksOnFlagshipLoss && !liveSeat.flagshipAlive)
        ) {
          return;
        }
        const pendingCost = pendingDeployRef?.current?.cost ?? 0;
        const pendingUnits = pendingDeployRef?.current?.units ?? 0;
        const resCurrent = Math.max(0, (liveSeat.resourceCurrent ?? 0) - pendingCost);
        const shipCount = (liveSeat.activeUnitCount ?? 0) + pendingUnits;
        const shipCap =
          latestStateRef?.current?.maxActiveUnitsPerSeat || hud.maxActiveUnitsPerSeat || 40;

        if (cost > 0 && resCurrent >= cost && shipCount + sq.units.length <= shipCap) {
          onDeploySquad(sq.id);
        }
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
      };
    }, [
      combatEnabled,
      activeLoadout,
      mySeat,
      activeBattalion,
      config,
      latestStateRef,
      pendingDeployRef,
      lastDeployMsRef,
      deployLocksOnFlagshipLoss,
      hud.maxActiveUnitsPerSeat,
      onDeploySquad,
    ]);

    // 2. Shift key toggles active battalion (Battalion I <-> Battalion II) during both Countdown & Active
    // (matching Middle-Click, Scroll Wheel, and Command Card header toggles).
    const seatCanToggleBattalion =
      seatCanAct && !(isMatchActive && deployLocksOnFlagshipLoss && mySeat && !mySeat.flagshipAlive);
    const shiftToggleEnabled =
      isLiveOrCountdown && !isOverlayOpen && seatCanToggleBattalion && !!activeLoadout;
    useEffect(() => {
      if (!shiftToggleEnabled) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'Shift' || e.repeat) return;
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (isEditableTarget(e.target)) return;
        onToggleBattalion();
      };
      window.addEventListener('keydown', handleKeyDown);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
      };
    }, [shiftToggleEnabled, onToggleBattalion]);

    // 3. WASD manual flagship piloting (W=forward along mouse heading, S=reverse, A/D=strafe)
    const wasdRef = useRef({ w: false, a: false, s: false, d: false });
    const moveCbRef = useRef(onFlagshipMoveChange);
    useEffect(() => {
      moveCbRef.current = onFlagshipMoveChange;
    }, [onFlagshipMoveChange]);

    const pilotTrackEnabled = isLiveOrCountdown && !isOverlayOpen && seatCanPilot;
    const pilotActive = isMatchActive && pilotTrackEnabled;
    const pilotActiveRef = useRef(pilotActive);
    pilotActiveRef.current = pilotActive;

    const emitCurrentMove = () => {
      const k = wasdRef.current;
      let fwd = (k.w ? 1 : 0) - (k.s ? 1 : 0);
      let strafe = (k.d ? 1 : 0) - (k.a ? 1 : 0);
      const mag = Math.hypot(fwd, strafe);
      if (mag > 1) {
        fwd /= mag;
        strafe /= mag;
      }
      moveCbRef.current?.(fwd, strafe);
    };

    // Track physical WASD state across Countdown & Active so keys held at countdown end move immediately.
    useEffect(() => {
      const clearKeys = () => {
        const k = wasdRef.current;
        if (k.w || k.a || k.s || k.d) {
          k.w = false;
          k.a = false;
          k.s = false;
          k.d = false;
          moveCbRef.current?.(0, 0);
        }
      };

      if (!pilotTrackEnabled) {
        clearKeys();
        return;
      }

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (isEditableTarget(e.target)) return;
        const key = resolveWasdKey(e);
        if (!key) return;
        e.preventDefault();
        if (!wasdRef.current[key]) {
          wasdRef.current[key] = true;
          if (pilotActiveRef.current) {
            emitCurrentMove();
          }
        }
      };

      const handleKeyUp = (e: KeyboardEvent) => {
        const key = resolveWasdKey(e);
        if (!key) return;
        if (wasdRef.current[key]) {
          wasdRef.current[key] = false;
          if (pilotActiveRef.current) {
            emitCurrentMove();
          }
        }
      };

      const handleVisibility = () => {
        if (document.hidden) clearKeys();
      };

      window.addEventListener('keydown', handleKeyDown);
      window.addEventListener('keyup', handleKeyUp);
      window.addEventListener('blur', clearKeys);
      document.addEventListener('visibilitychange', handleVisibility);
      return () => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('blur', clearKeys);
        document.removeEventListener('visibilitychange', handleVisibility);
        clearKeys();
      };
    }, [pilotTrackEnabled]);

    // Flush any WASD keys held when transitioning Countdown -> Active (and zero thrust when leaving Active).
    useEffect(() => {
      if (pilotActive) {
        const k = wasdRef.current;
        if (k.w || k.a || k.s || k.d) {
          emitCurrentMove();
        }
      } else {
        moveCbRef.current?.(0, 0);
      }
    }, [pilotActive]);

    // 4. Tauri / WebKitGTK guard: prevent Space from re-firing a focused HUD button and Tab from shifting focus.
    // Intentionally omits ignoreEventWhen on repeat so held Space/Tab keeps calling preventDefault().
    const spaceTabGuardEnabled = isLiveOrCountdown && !isOverlayOpen;
    useHotkeys(
      'space, tab',
      (event, handler) => {
        if (event.repeat) return;
        const matchedKey = handler.keys?.[0];
        if (matchedKey === 'space') {
          onSpaceAction?.();
        } else if (matchedKey === 'tab') {
          onTabAction?.();
        }
      },
      {
        enabled: spaceTabGuardEnabled,
        preventDefault: true,
      }
    );

    // 5. In-match Esc menu toggle (enableOnFormTags allows Esc to close menu even after dragging SFX/BGM sliders)
    // When escapeManagedByDialog is true, Base UI <Dialog> owns Esc dismissal while isPaused is true.
    const escMenuEnabled =
      isLiveOrCountdown &&
      !isModalOpen &&
      !lobbyOpen &&
      !clientSettingsOpen &&
      !(escapeManagedByDialog && isPaused) &&
      !!onToggleMenu;
    useHotkeys(
      'escape',
      () => {
        onToggleMenu?.();
      },
      {
        enabled: escMenuEnabled,
        preventDefault: true,
        enableOnFormTags: true,
        ignoreEventWhen: isRepeatKeyEvent,
      }
    );

    return null;
  }
);
