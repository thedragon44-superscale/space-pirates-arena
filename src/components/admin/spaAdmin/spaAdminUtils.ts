// src/components/admin/spaAdmin/spaAdminUtils.ts
// Pure types, diff keys, normalization, and clamping helpers for SPA Admin Rulesets.
import { BGM_TRACK_DEFAULT, BGM_TRACK_NONE } from '../../../audio/bgmCatalog';
import {
  SPARematchMapMode,
  SPARuleset,
  SPATuningConfig,
  defaultSPATuningConfig,
} from '../../../services/spaService';

export interface SelectOpt {
  value: string;
  label: string;
  dotColor?: string;
}

export const REMATCH_MAP_SEGMENTS: ReadonlyArray<{
  value: SPARematchMapMode;
  label: string;
  title: string;
}> = [
  { value: 'same', label: 'Same', title: 'Keep Same Map' },
  { value: 'rotate_arena', label: 'Rotate', title: 'Rotate Arena Maps' },
  { value: 'random_arena', label: 'Random', title: 'Random Arena Map' },
];

export const RULESET_DIFF_KEYS: ReadonlyArray<keyof SPARuleset> = [
  'name',
  'squadCostMultiplier',
  'battalionCostMultiplier',
  'deployCooldownTicks',
  'countdownSec',
  'targetClusterCount',
  'cargoDropPct',
  'cargoDropTtlSec',
  'fullCargoOffloadBonusPct',
  'baseOffloadRadius',
  'defaultArenaMapId',
  'rematchMapMode',
  'rematchCountdownSec',
  'allowInstantRematch',
  'reloadConfigOnRematch',
  'bgmTrack',
];

export const TUNING_DIFF_KEYS: ReadonlyArray<keyof SPATuningConfig> = [
  'cargoPickupRadius',
  'cargoSeekRange',
  'rallyAuraRegenPerSec',
  'baseRallyRegenPerSec',
  'repairSupplyMax',
  'healingRebindRange',
  'cryoDamageMult',
  'cryoBaseDamageMult',
  'cryoMinSpeedFloor',
  'squadLeashRadius',
  'cornerBaseMargin',
  'openingWindowSec',
  'multiplayerReadyTimerSec',
  'capitalClinchHoldPct',
  'broadcastHz',
  'minRenderDelayMs',
  'maxRenderDelayMs',
];

export function normalizeRuleset(r: SPARuleset): SPARuleset {
  return {
    ...r,
    bgmTrack: r.bgmTrack || BGM_TRACK_DEFAULT,
    menuBgmTrack: r.menuBgmTrack || BGM_TRACK_NONE,
    tuning: { ...defaultSPATuningConfig(), ...(r.tuning || {}) },
  };
}

export function countRulesetChanges(
  draft: SPARuleset | null,
  saved: SPARuleset | null
): number {
  if (!draft || !saved) return 0;
  let count = 0;
  for (const k of RULESET_DIFF_KEYS) {
    if (draft[k] !== saved[k]) count++;
  }
  for (const k of TUNING_DIFF_KEYS) {
    if ((draft.tuning[k] ?? 0) !== (saved.tuning[k] ?? 0)) count++;
  }
  return count;
}

export function clampNum(
  v: number,
  min: number,
  max: number | undefined,
  fallback: number,
  integer = false
): number {
  const n = Number.isFinite(v) ? v : fallback;
  const floored = integer ? Math.floor(n) : n;
  const lo = Math.max(min, floored);
  return max !== undefined ? Math.min(max, lo) : lo;
}

export function clampRulesetDraft(d: SPARuleset): SPARuleset {
  const t = d.tuning;
  const minRenderDelayMs = clampNum(t.minRenderDelayMs ?? 65, 30, 250, 65, true);
  const maxRenderDelayMs = clampNum(
    t.maxRenderDelayMs ?? 200,
    Math.max(minRenderDelayMs, 65),
    400,
    200,
    true
  );
  return {
    ...d,
    squadCostMultiplier: clampNum(d.squadCostMultiplier, 0.25, 3, 1),
    battalionCostMultiplier: clampNum(d.battalionCostMultiplier, 0.25, 3, 1),
    deployCooldownTicks: clampNum(d.deployCooldownTicks, 0, 120, 0, true),
    countdownSec: clampNum(d.countdownSec, 0, 30, 0, true),
    targetClusterCount: clampNum(d.targetClusterCount, 1, 25, 1, true),
    cargoDropPct: clampNum(d.cargoDropPct, 0, 1, 0),
    cargoDropTtlSec: clampNum(d.cargoDropTtlSec, 5, undefined, 5),
    fullCargoOffloadBonusPct: clampNum(d.fullCargoOffloadBonusPct, 0, 2, 0),
    baseOffloadRadius: clampNum(d.baseOffloadRadius, 40, undefined, 40),
    rematchCountdownSec: clampNum(d.rematchCountdownSec, 0, 15, 0, true),
    tuning: {
      ...t,
      cargoPickupRadius: clampNum(t.cargoPickupRadius, 15, 200, 52),
      cargoSeekRange: clampNum(t.cargoSeekRange, 100, 4000, 950),
      rallyAuraRegenPerSec: clampNum(t.rallyAuraRegenPerSec, 0, 200, 0),
      baseRallyRegenPerSec: clampNum(t.baseRallyRegenPerSec, 0, 200, 0),
      repairSupplyMax: clampNum(t.repairSupplyMax, 50, 5000, 600),
      healingRebindRange: clampNum(t.healingRebindRange ?? 650, 100, 3000, 650),
      cryoDamageMult: clampNum(t.cryoDamageMult, 0.1, 5, 1.5),
      cryoBaseDamageMult: clampNum(t.cryoBaseDamageMult, 0, 2, 0),
      cryoMinSpeedFloor: clampNum(t.cryoMinSpeedFloor, 0.05, 0.95, 0.25),
      squadLeashRadius: clampNum(t.squadLeashRadius, 60, 800, 210),
      cornerBaseMargin: clampNum(t.cornerBaseMargin, 80, 420, 175),
      openingWindowSec: clampNum(t.openingWindowSec, 0, 300, 0, true),
      multiplayerReadyTimerSec: clampNum(t.multiplayerReadyTimerSec ?? 45, 5, 300, 45, true),
      capitalClinchHoldPct: clampNum(t.capitalClinchHoldPct, 0.5, 1, 0.85),
      broadcastHz: clampNum(t.broadcastHz ?? 30, 10, 30, 30, true),
      minRenderDelayMs,
      maxRenderDelayMs,
    },
  };
}

export function fmtRsDelta(a: number | undefined, b: number | undefined): string {
  const x = a ?? 0;
  const y = b ?? 0;
  return `${x}→${y}`;
}
