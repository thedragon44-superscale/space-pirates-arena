// src/config/arenaControls.ts
// Single authoritative source of truth for all Arena runtime hotkeys, mouse gestures,
// HUD keycap labels, and Field Manual Controls documentation.
import type { SPAGameMode } from '../services/spaService';

export const ARENA_SQUAD_SLOT_BY_CODE: Readonly<Record<string, number>> = {
  Digit1: 1,
  Digit2: 2,
  Digit3: 3,
  Digit4: 4,
  Digit5: 5,
  Digit6: 6,
  Digit7: 7,
  Digit8: 8,
  Numpad1: 1,
  Numpad2: 2,
  Numpad3: 3,
  Numpad4: 4,
  Numpad5: 5,
  Numpad6: 6,
  Numpad7: 7,
  Numpad8: 8,
};

export const ARENA_SQUAD_SLOT_BY_KEY: Readonly<Record<string, number>> = {
  '1': 1,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
};

export const ARENA_WASD_BY_CODE: Readonly<Record<string, 'w' | 'a' | 's' | 'd'>> = {
  KeyW: 'w',
  KeyA: 'a',
  KeyS: 's',
  KeyD: 'd',
};

export const ARENA_BATTALION_1_KEYS = ['1', '2', '3', '4'] as const;
export const ARENA_BATTALION_2_DIRECT_KEYS = ['5', '6', '7', '8'] as const;

export const ARENA_MENU_TOGGLE_KEY = 'Shift' as const;
export const ARENA_BATTALION_TOGGLE_HOTKEY = 'space' as const;
export const ARENA_FOCUS_GUARD_HOTKEY = 'tab' as const;
export const ARENA_SPACE_TAB_HOTKEYS = `${ARENA_BATTALION_TOGGLE_HOTKEY}, ${ARENA_FOCUS_GUARD_HOTKEY}` as const;
export const ARENA_ESCAPE_HOTKEY = 'escape' as const;

export const ARENA_KEYCAP = {
  WASD: 'WASD',
  MOUSE: 'MOUSE',
  LMB: 'LMB',
  HOLD_RMB: 'HOLD RMB',
  SCROLL: 'SCROLL',
  SPACE: 'SPACE',
  SHIFT: 'SHIFT',
  ESC: 'ESC',
  TAB: 'TAB',
  CTRL_K: 'CTRL+K',
  DIGITS_ACTIVE_BAT: '1–4',
  DIGITS_DIRECT_BAT2: '5–8',
  DIGITS_ALL_SQUADS: '1–8',
  PRACTICE_SQUAD_SWAP: '1–5',
} as const;

export type ArenaControlCategory = 'deployment' | 'piloting' | 'match_ui' | 'practice';
export type ArenaControlModeStatus = 'active' | 'inactive' | 'conditional';

export interface ArenaControlKeycapSpec {
  label: string;
  tone?: 'cyan' | 'amber';
}

export interface ArenaControlBinding {
  id: string;
  category: ArenaControlCategory;
  title: string;
  description: string;
  keycaps: readonly ArenaControlKeycapSpec[];
  accent?: 'cyan' | 'amber' | 'emerald';
  getModeStatus?: (mode: SPAGameMode | null) => ArenaControlModeStatus;
  getModeNote?: (mode: SPAGameMode | null) => string | null;
}

export function isMidMatchDeployEnabledForMode(mode: SPAGameMode | null): boolean {
  if (!mode) return true;
  return !mode.rules.disableMidMatchDeploy;
}

export function isManualPilotingEnabledForMode(mode: SPAGameMode | null): boolean {
  if (!mode) return true;
  return Boolean(
    mode.rules.spawnFlagship ||
      mode.rules.matchFormat === 'solo_duel' ||
      mode.rules.matchFormat === 'squad_duel'
  );
}

const getDeployModeStatus = (mode: SPAGameMode | null): ArenaControlModeStatus =>
  isMidMatchDeployEnabledForMode(mode) ? 'active' : 'inactive';

const getDeployModeNote = (mode: SPAGameMode | null): string | null => {
  if (!mode) return null;
  if (mode.rules.disableMidMatchDeploy) {
    return 'Disabled in this mode (no mid-match squad deployment).';
  }
  const notes: string[] = [];
  if (mode.rules.freeDeployEnabled) {
    notes.push('Free deploy enabled ($0 cost).');
  }
  if (mode.rules.spawnFlagship && mode.rules.flagshipLossLocksDeploy) {
    notes.push('Locks while your Flagship is destroyed.');
  }
  if (mode.rules.deployOrigin === 'base_only') {
    notes.push('Deploys from Command Base only.');
  } else if (mode.rules.deployOrigin === 'flagship_only') {
    notes.push('Deploys from Flagship only.');
  }
  return notes.length > 0 ? notes.join(' ') : null;
};

const getPilotModeStatus = (mode: SPAGameMode | null): ArenaControlModeStatus =>
  isManualPilotingEnabledForMode(mode) ? 'active' : 'inactive';

const getPilotModeNote = (mode: SPAGameMode | null): string | null => {
  if (!mode) return null;
  if (!isManualPilotingEnabledForMode(mode)) {
    return 'Inactive in this mode (no playable Flagship or Duel ship).';
  }
  if (mode.rules.matchFormat === 'solo_duel' || mode.rules.matchFormat === 'squad_duel') {
    return 'Directly pilots your active duel craft.';
  }
  if ((mode.rules.flagshipRespawnSec ?? 0) > 0) {
    return `Flagship respawns after ${mode.rules.flagshipRespawnSec}s if destroyed.`;
  }
  return null;
};

export const ARENA_CONTROL_BINDINGS: readonly ArenaControlBinding[] = [
  // Squad Deployment & Battalion Switching
  {
    id: 'deploy-active-battalion',
    category: 'deployment',
    title: 'Deploy Active Battalion Squads',
    description:
      'Launches Squads 1–4 while Battalion I is active, or Squads 5–8 while Battalion II is active (top row or Numpad).',
    keycaps: [{ label: ARENA_KEYCAP.DIGITS_ACTIVE_BAT, tone: 'cyan' }],
    accent: 'cyan',
    getModeStatus: getDeployModeStatus,
    getModeNote: getDeployModeNote,
  },
  {
    id: 'deploy-battalion-2-direct',
    category: 'deployment',
    title: 'Direct Deploy Battalion II',
    description:
      'Directly deploys Battalion II slots 5–8 without toggling battalions first (top row or Numpad).',
    keycaps: [{ label: ARENA_KEYCAP.DIGITS_DIRECT_BAT2, tone: 'cyan' }],
    accent: 'cyan',
    getModeStatus: getDeployModeStatus,
  },
  {
    id: 'radial-deploy-wheel',
    category: 'deployment',
    title: 'Directional Radial Deploy Wheel',
    description:
      'Hold RMB to open the 4-way squad selector around your Flagship (or cursor), push mouse toward a squad pod, and release RMB to deploy. Press LMB while open to cancel without deploying or firing.',
    keycaps: [
      { label: ARENA_KEYCAP.HOLD_RMB, tone: 'cyan' },
      { label: ARENA_KEYCAP.LMB, tone: 'amber' },
    ],
    accent: 'cyan',
    getModeStatus: getDeployModeStatus,
    getModeNote: getDeployModeNote,
  },
  {
    id: 'toggle-battalion',
    category: 'deployment',
    title: 'Toggle Battalion I ↔ II',
    description:
      'Flips active deployment focus between Battalion I (Squads 1–4) and Battalion II (Squads 5–8). Scroll Wheel works even while the Radial Deploy Wheel is held open.',
    keycaps: [
      { label: ARENA_KEYCAP.SPACE, tone: 'cyan' },
      { label: ARENA_KEYCAP.SCROLL, tone: 'cyan' },
    ],
    accent: 'cyan',
    getModeStatus: getDeployModeStatus,
  },

  // Manual Flagship Piloting
  {
    id: 'pilot-thrusters',
    category: 'piloting',
    title: 'Thrusters & Strafing',
    description:
      'Ship-relative flight along your aim heading: W/S thrusts forward/reverse, A/D strafes port/starboard. Holding keys across Countdown launches immediately on tick 1.',
    keycaps: [{ label: ARENA_KEYCAP.WASD, tone: 'amber' }],
    accent: 'amber',
    getModeStatus: getPilotModeStatus,
    getModeNote: getPilotModeNote,
  },
  {
    id: 'pilot-aim-fire',
    category: 'piloting',
    title: 'Virtual-Joystick Aim & Primary Fire',
    description:
      'Move mouse to rotate Flagship heading (Pointer Lock engages on click), hold LMB to fire primary weapons.',
    keycaps: [
      { label: ARENA_KEYCAP.MOUSE, tone: 'amber' },
      { label: ARENA_KEYCAP.LMB, tone: 'amber' },
    ],
    accent: 'amber',
    getModeStatus: getPilotModeStatus,
    getModeNote: getPilotModeNote,
  },

  // Match HUD, Fullscreen & Interface
  {
    id: 'match-hud-menu',
    category: 'match_ui',
    title: 'In-Match HUD, Telemetry & Pause Menu',
    description:
      'Clean tap toggles the live match HUD (Telemetry, Comms & Party, Audio, Practice Workbench, and Exit controls) during Countdown and Active phases without firing on Shift+Key chords.',
    keycaps: [{ label: ARENA_KEYCAP.SHIFT, tone: 'cyan' }],
    accent: 'cyan',
  },
  {
    id: 'escape-fullscreen',
    category: 'match_ui',
    title: 'Exit Fullscreen / Pointer Lock & Close Dialogs',
    description:
      'Exits browser/desktop fullscreen (triggering the Fullscreen Lock overlay to keep the HUD aligned) and releases Pointer Lock. Does NOT open the in-match menu — use SHIFT in match. Outside fullscreen exit, dismisses open dialogs.',
    keycaps: [{ label: ARENA_KEYCAP.ESC, tone: 'amber' }],
    accent: 'amber',
  },
  {
    id: 'tab-focus-guard',
    category: 'match_ui',
    title: 'Focus-Drift Safety Guard',
    description:
      'Intercepted during active gameplay so pressing Tab never shifts keyboard focus onto HUD buttons.',
    keycaps: [{ label: ARENA_KEYCAP.TAB, tone: 'cyan' }],
    accent: 'cyan',
  },
  {
    id: 'comms-terminal',
    category: 'match_ui',
    title: 'Fleet Comms Terminal (Menus & Lobby)',
    description:
      'Opens the encrypted Fleet Comms modal and focuses search whenever you are outside an active match.',
    keycaps: [{ label: ARENA_KEYCAP.CTRL_K, tone: 'cyan' }],
    accent: 'emerald',
  },

  // Practice Sandbox Shortcuts
  {
    id: 'practice-squad-swap',
    category: 'practice',
    title: 'Practice Squad Ship Hot-Swap',
    description:
      'In Practice SQUAD scope, keys 1–5 immediately switch direct piloting between ships in your active test squad (replaces squad deploy digits).',
    keycaps: [{ label: ARENA_KEYCAP.PRACTICE_SQUAD_SWAP, tone: 'amber' }],
    accent: 'amber',
  },
  {
    id: 'practice-click-pilot',
    category: 'practice',
    title: 'Practice Full-Fleet Assume / Release Control',
    description:
      'In Practice FULL FLEET scope, click any friendly ship (LMB) to assume direct WASD/Mouse piloting, and press ESC (while no modal is open) to hand control back to AI/RTS view.',
    keycaps: [
      { label: ARENA_KEYCAP.LMB, tone: 'amber' },
      { label: ARENA_KEYCAP.ESC, tone: 'amber' },
    ],
    accent: 'amber',
  },
] as const;

export const ARENA_CONTROL_CATEGORIES: readonly {
  id: ArenaControlCategory;
  title: string;
  subtitle: string;
  accent: 'cyan' | 'amber' | 'emerald';
}[] = [
  {
    id: 'deployment',
    title: 'Squad Deployment & Battalions',
    subtitle: 'Keyboard slots 1–8, Hold RMB Radial Wheel, and Space / Scroll Battalion flip',
    accent: 'cyan',
  },
  {
    id: 'piloting',
    title: 'Flagship Piloting (WASD + Mouse)',
    subtitle: 'Direct ship-relative flight and virtual-joystick manual targeting',
    accent: 'amber',
  },
  {
    id: 'match_ui',
    title: 'Match Menu, Fullscreen & System',
    subtitle: 'In-match SHIFT pause menu, ESC fullscreen behavior, and lobby shortcuts',
    accent: 'cyan',
  },
  {
    id: 'practice',
    title: 'Practice Sandbox Controls',
    subtitle: 'Additional shortcuts active inside Practice & Admin Unit Lab sessions',
    accent: 'emerald',
  },
] as const;
