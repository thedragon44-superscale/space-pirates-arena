// src/components/admin/spaAdmin/spaAdminUtils.ts
// Pure types, diff keys, normalization, and clamping helpers for SPA Admin Rulesets.
import { BGM_TRACK_DEFAULT, BGM_TRACK_NONE } from '../../../audio/bgmCatalog';
import {
  SPARematchMapMode,
  SPARuleset,
  SPATuningConfig,
  defaultSPATuningConfig,
  mergeSPATuningDefaults,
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

export const AI_TUNING_GROUPS = [
  'aiTargeting',
  'aiManeuver',
  'aiRepair',
  'aiHarvester',
  'aiFlagship',
] as const;

export type AITuningGroupKey = (typeof AI_TUNING_GROUPS)[number];

export function normalizeRuleset(r: SPARuleset): SPARuleset {
  return {
    ...r,
    bgmTrack: r.bgmTrack || BGM_TRACK_DEFAULT,
    menuBgmTrack: r.menuBgmTrack || BGM_TRACK_NONE,
    tuning: mergeSPATuningDefaults(r.tuning),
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
  const def = defaultSPATuningConfig();
  for (const grp of AI_TUNING_GROUPS) {
    const defObj = def[grp] as unknown as Record<string, number>;
    const dObj = (draft.tuning[grp] ?? defObj) as unknown as Record<string, number>;
    const sObj = (saved.tuning[grp] ?? defObj) as unknown as Record<string, number>;
    for (const fk of Object.keys(defObj)) {
      const dv = dObj[fk] ?? defObj[fk];
      const sv = sObj[fk] ?? defObj[fk];
      if (Math.abs(dv - sv) > 1e-6) count++;
    }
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

function clampNegBonus(v: number | undefined, fallback: number): number {
  if (v === undefined || !Number.isFinite(v) || v === 0) return fallback;
  return Math.max(-2000, Math.min(-1, v));
}

export function clampRulesetDraft(d: SPARuleset): SPARuleset {
  const t = mergeSPATuningDefaults(d.tuning);
  const def = defaultSPATuningConfig();
  const minRenderDelayMs = clampNum(t.minRenderDelayMs ?? 65, 30, 250, 65, true);
  const maxRenderDelayMs = clampNum(
    t.maxRenderDelayMs ?? 200,
    Math.max(minRenderDelayMs, 65),
    400,
    200,
    true
  );

  const aiT = t.aiTargeting!;
  const aiM = t.aiManeuver!;
  const aiR = t.aiRepair!;
  const aiH = t.aiHarvester!;
  const aiF = t.aiFlagship!;

  const leashMinScale = clampNum(aiM.leashMinScale, 0.2, 4.0, def.aiManeuver!.leashMinScale);
  const leashMaxScale = clampNum(
    aiM.leashMaxScale,
    leashMinScale,
    4.0,
    def.aiManeuver!.leashMaxScale
  );
  const holdEnterMult = clampNum(aiF.holdEnterMult, 0.3, 1.5, def.aiFlagship!.holdEnterMult);
  const holdExitMult = clampNum(
    aiF.holdExitMult,
    Math.min(2.0, Number((holdEnterMult + 0.05).toFixed(2))),
    2.0,
    def.aiFlagship!.holdExitMult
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
      aiTargeting: {
        leaderFocusBonus: clampNegBonus(aiT.leaderFocusBonus, def.aiTargeting!.leaderFocusBonus),
        squadSaturationPenalty: clampNum(aiT.squadSaturationPenalty, 1, 2000, def.aiTargeting!.squadSaturationPenalty),
        harvesterSaturationPenalty: clampNum(aiT.harvesterSaturationPenalty, 1, 2000, def.aiTargeting!.harvesterSaturationPenalty),
        losBlockedPenalty: clampNum(aiT.losBlockedPenalty, 1, 2000, def.aiTargeting!.losBlockedPenalty),
        stealthUnacquiredPenalty: clampNum(aiT.stealthUnacquiredPenalty, 1, 2000, def.aiTargeting!.stealthUnacquiredPenalty),
        rivalNearGoalPct: clampNum(aiT.rivalNearGoalPct, 0.05, 1.0, def.aiTargeting!.rivalNearGoalPct),
        rivalNearGoalBonus: clampNegBonus(aiT.rivalNearGoalBonus, def.aiTargeting!.rivalNearGoalBonus),
        baseDefenseRadius: clampNum(aiT.baseDefenseRadius, 50, 2000, def.aiTargeting!.baseDefenseRadius),
        baseDefenseBonus: clampNegBonus(aiT.baseDefenseBonus, def.aiTargeting!.baseDefenseBonus),
        retaliationWindowSec: clampNum(aiT.retaliationWindowSec, 0.5, 30.0, def.aiTargeting!.retaliationWindowSec),
        retaliationRangeMult: clampNum(aiT.retaliationRangeMult, 0.5, 5.0, def.aiTargeting!.retaliationRangeMult),
      },
      aiManeuver: {
        kiteFracDefault: clampNum(aiM.kiteFracDefault, 0.05, 0.95, def.aiManeuver!.kiteFracDefault),
        kiteFracStandoff: clampNum(aiM.kiteFracStandoff, 0.05, 0.95, def.aiManeuver!.kiteFracStandoff),
        kiteFracBrawl: clampNum(aiM.kiteFracBrawl, 0.05, 0.95, def.aiManeuver!.kiteFracBrawl),
        kiteFracDisengage: clampNum(aiM.kiteFracDisengage, 0.05, 0.95, def.aiManeuver!.kiteFracDisengage),
        kiteFracScreen: clampNum(aiM.kiteFracScreen, 0.05, 0.95, def.aiManeuver!.kiteFracScreen),
        aggressionKiteScale: clampNum(aiM.aggressionKiteScale, 0.01, 1.0, def.aiManeuver!.aggressionKiteScale),
        cautionKiteScale: clampNum(aiM.cautionKiteScale, 0.01, 1.0, def.aiManeuver!.cautionKiteScale),
        escortPeelBase: clampNum(aiM.escortPeelBase, 50, 2000, def.aiManeuver!.escortPeelBase),
        escortPeelAnchor: clampNum(aiM.escortPeelAnchor, 50, 2000, def.aiManeuver!.escortPeelAnchor),
        leashMinScale,
        leashMaxScale,
        disengageHullHysteresis: clampNum(aiM.disengageHullHysteresis, 0.01, 0.6, def.aiManeuver!.disengageHullHysteresis),
        disengageShieldRecoveryPct: clampNum(aiM.disengageShieldRecoveryPct, 0.05, 1.0, def.aiManeuver!.disengageShieldRecoveryPct),
      },
      aiRepair: {
        dmgRatioWeight: clampNum(aiR.dmgRatioWeight, 1, 5000, def.aiRepair!.dmgRatioWeight),
        missingHullWeight: clampNum(aiR.missingHullWeight, 0.1, 50, def.aiRepair!.missingHullWeight),
        distancePenalty: clampNum(aiR.distancePenalty, 0.01, 20, def.aiRepair!.distancePenalty),
        loadedHarvesterBonus: clampNum(aiR.loadedHarvesterBonus, 1, 2000, def.aiRepair!.loadedHarvesterBonus),
        ownSeatBonus: clampNum(aiR.ownSeatBonus, 1, 2000, def.aiRepair!.ownSeatBonus),
        proactiveResupplyPct: clampNum(aiR.proactiveResupplyPct, 0.05, 0.95, def.aiRepair!.proactiveResupplyPct),
        resupplyRefillSec: clampNum(aiR.resupplyRefillSec, 0.25, 30.0, def.aiRepair!.resupplyRefillSec),
      },
      aiHarvester: {
        homeDistWeight: clampNum(aiH.homeDistWeight, 0.01, 5.0, def.aiHarvester!.homeDistWeight),
        sameSeatNodePenalty: clampNum(aiH.sameSeatNodePenalty, 1, 5000, def.aiHarvester!.sameSeatNodePenalty),
        sameSeatClusterPenalty: clampNum(aiH.sameSeatClusterPenalty, 1, 5000, def.aiHarvester!.sameSeatClusterPenalty),
        enemyHarvNodePenalty: clampNum(aiH.enemyHarvNodePenalty, 1, 5000, def.aiHarvester!.enemyHarvNodePenalty),
        enemyThreatRadius: clampNum(aiH.enemyThreatRadius, 50, 2000, def.aiHarvester!.enemyThreatRadius),
        allyCoverRadius: clampNum(aiH.allyCoverRadius, 50, 2000, def.aiHarvester!.allyCoverRadius),
        allyCoverBonus: clampNum(aiH.allyCoverBonus, 1, 2000, def.aiHarvester!.allyCoverBonus),
        allyCoverCap: clampNum(aiH.allyCoverCap, 1, 3000, def.aiHarvester!.allyCoverCap),
        nodeStickinessBonus: clampNegBonus(aiH.nodeStickinessBonus, def.aiHarvester!.nodeStickinessBonus),
        reevalIntervalTicks: clampNum(aiH.reevalIntervalTicks, 10, 300, def.aiHarvester!.reevalIntervalTicks, true),
      },
      aiFlagship: {
        holdEnterMult,
        holdExitMult,
        coverMaxDist: clampNum(aiF.coverMaxDist, 100, 4000, def.aiFlagship!.coverMaxDist),
        supportHarvUnderFireBonus: clampNegBonus(aiF.supportHarvUnderFireBonus, def.aiFlagship!.supportHarvUnderFireBonus),
        supportHarvCargoBonus: clampNegBonus(aiF.supportHarvCargoBonus, def.aiFlagship!.supportHarvCargoBonus),
        supportHarvStickyBonus: clampNegBonus(aiF.supportHarvStickyBonus, def.aiFlagship!.supportHarvStickyBonus),
      },
    },
  };
}

export function fmtRsDelta(a: number | undefined, b: number | undefined): string {
  const x = a ?? 0;
  const y = b ?? 0;
  return `${x}→${y}`;
}
