// src/components/spacePiratesArena/ArenaHotkeys.tsx
// Dedicated headless match hotkey controller mounted ONLY during active gameplay.
// Unmounting when returning to ArenaLobbyView / Campaign menus automatically unbinds all match shortcuts.
import React from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  SPAConnectionStatus,
  SPAHudState,
} from '../../hooks/useSpacePiratesArenaSocket';
import {
  FlagshipNavMode,
  MatchPhase,
  SPASeatSnapshot,
  SPAServerStateSnapshot,
} from '../../parsers/spacePiratesArenaCodec';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  computeSPASquadCost,
} from '../../services/spaService';

const SQUAD_SLOT_BY_KEY: Record<string, number> = {
  q: 1,
  w: 2,
  e: 3,
  r: 4,
};

const FLAGSHIP_NAV_BY_KEY: Record<string, FlagshipNavMode> = {
  '1': FlagshipNavMode.Hold,
  '2': FlagshipNavMode.Advance,
  '3': FlagshipNavMode.Support,
  '4': FlagshipNavMode.Evade,
};

const isRepeatKeyEvent = (e: KeyboardEvent): boolean => e.repeat;

export interface ArenaHotkeysProps {
  status: SPAConnectionStatus;
  hud: SPAHudState;
  mySeat: SPASeatSnapshot | null;
  /** Live unthrottled snapshot ref so deploy hotkeys never stall behind the 180ms React HUD throttle */
  latestStateRef?: React.MutableRefObject<SPAServerStateSnapshot | null>;
  config: SPAConfigSnapshot | null;
  activeLoadout: SPAPlayerLoadout | null;
  /** True when in-match pause/command menu is open */
  isPaused: boolean;
  /** True when a secondary modal/overlay (e.g., Field Manual, Map Picker, Defeat screen) is open */
  isModalOpen?: boolean;
  /** True when the lobby is open (defaults to hud.phase === MatchPhase.Lobby) */
  isLobbyOpen?: boolean;
  onDeploySquad: (compId: number) => void;
  /** Flagship Battle 4x1 nav shortcuts (1–4) */
  showFlagshipNav?: boolean;
  onSelectFlagshipNav?: (mode: FlagshipNavMode) => void;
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
    config,
    activeLoadout,
    isPaused,
    isModalOpen = false,
    isLobbyOpen = false,
    onDeploySquad,
    showFlagshipNav = false,
    onSelectFlagshipNav,
    onToggleMenu,
    escapeManagedByDialog = false,
    onSpaceAction,
    onTabAction,
  }) => {
    const lobbyOpen = isLobbyOpen || hud.phase === MatchPhase.Lobby;
    const isOverlayOpen = isPaused || isModalOpen || lobbyOpen;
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
    const seatCanNav =
      status === 'connected' &&
      !!mySeat &&
      !mySeat.eliminated &&
      (hud.phase === MatchPhase.Countdown
        ? mySeat.baseAlive || mySeat.flagshipAlive
        : mySeat.flagshipAlive);

    // 1. Squad deploy shortcuts (Battalion I: Q/W/E/R -> 1–4; Battalion II: Shift+Q/W/E/R -> 5–8)
    const combatEnabled = isMatchActive && !isOverlayOpen && seatCanDeploy && !!activeLoadout;
    useHotkeys(
      'q, w, e, r, shift+q, shift+w, shift+e, shift+r',
      (event, handler) => {
        if (!activeLoadout || !mySeat) return;
        const matchedKey = handler.keys?.[0]?.toLowerCase();
        const baseSlot = matchedKey ? SQUAD_SLOT_BY_KEY[matchedKey] : undefined;
        if (!baseSlot) return;
        const slotNum = handler.shift || event.shiftKey ? baseSlot + 4 : baseSlot;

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
        const resCurrent = liveSeat.resourceCurrent ?? 0;
        const shipCount = liveSeat.activeUnitCount ?? 0;
        const shipCap =
          latestStateRef?.current?.maxActiveUnitsPerSeat || hud.maxActiveUnitsPerSeat || 40;

        if (cost > 0 && resCurrent >= cost && shipCount + sq.units.length <= shipCap) {
          onDeploySquad(sq.id);
        }
      },
      {
        enabled: combatEnabled,
        preventDefault: true,
        ignoreEventWhen: isRepeatKeyEvent,
      }
    );

    // 2. Flagship Battle navigation shortcuts (1–4; top-row Digit1–4 and Numpad1–4 both match via react-hotkeys-hook mapCode)
    const navEnabled =
      isLiveOrCountdown &&
      !isOverlayOpen &&
      seatCanNav &&
      showFlagshipNav &&
      !!onSelectFlagshipNav;
    useHotkeys(
      '1, 2, 3, 4',
      (_event, handler) => {
        if (!onSelectFlagshipNav || !mySeat) return;
        const liveSeat = latestStateRef?.current?.seats?.[mySeat.seatIndex] ?? mySeat;
        if (
          liveSeat.eliminated ||
          (hud.phase === MatchPhase.Active && !liveSeat.flagshipAlive)
        ) {
          return;
        }
        const matchedKey = handler.keys?.[0];
        if (!matchedKey) return;
        const nextMode = FLAGSHIP_NAV_BY_KEY[matchedKey];
        if (nextMode !== undefined) {
          onSelectFlagshipNav(nextMode);
        }
      },
      {
        enabled: navEnabled,
        preventDefault: true,
        ignoreEventWhen: isRepeatKeyEvent,
      }
    );

    // 3. Tauri / WebKitGTK guard: prevent Space from re-firing a focused HUD button and Tab from shifting focus.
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

    // 4. In-match Esc menu toggle (enableOnFormTags allows Esc to close menu even after dragging SFX/BGM sliders)
    // When escapeManagedByDialog is true, Base UI <Dialog> owns Esc dismissal while isPaused is true.
    const escMenuEnabled =
      isLiveOrCountdown &&
      !isModalOpen &&
      !lobbyOpen &&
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
