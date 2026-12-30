// src/utils/pilotFleet/rankEchelons.ts
import type {
  CatalogDoctrine,
  FlagshipUnitOverrides,
  PilotProfile,
  PilotRank,
} from '@/services/pilotAdminService';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
} from '@/services/pilotFleetService';
import type { SPAUnitConfig } from '@/services/spaService';

export interface FleetValidationResult {
  valid: boolean;
  errors: string[];
  slotErrors: Map<string, string>; // key: `${b}-${q}-${s}` (0-0-0 for Flagship)
  admiralCountByBattalion: Record<number, number>;
  admiralFleetCount: number;
  captainCountByBattalion: Record<number, number>;
  fleetCommanderCount: number;
  assignedPilotIds: Set<number>;
}

export function isFlagshipPilotSlot(s: {
  battalionIndex: number;
  squadSlot: number;
  shipIndex: number;
}): boolean {
  return s.battalionIndex === 0 && s.squadSlot === 0 && s.shipIndex === 0;
}

export function isRankFlagshipOnly(rank?: PilotRank | null): boolean {
  if (!rank) return false;
  return Boolean(rank.isFlagshipOnly || rank.commandScope === 'flagship');
}

export function isRankAdmiralEchelon(rank?: PilotRank | null): boolean {
  if (!rank || isRankFlagshipOnly(rank)) return false;
  return Boolean(
    rank.commandScope === 'fleet' ||
      rank.isAdmiralTier ||
      rank.chainTierGroup === 'admiral'
  );
}

export function isRankCaptainEchelon(rank?: PilotRank | null): boolean {
  if (!rank) return false;
  return Boolean(rank.commandScope === 'battalion' || rank.chainTierGroup === 'captain');
}

export function isRankCommanderEchelon(rank?: PilotRank | null): boolean {
  if (!rank) return false;
  return Boolean(rank.commandScope === 'squad' || rank.chainTierGroup === 'commander');
}

export function isRankLieutenantEchelon(rank?: PilotRank | null): boolean {
  if (!rank) return false;
  return Boolean(
    rank.commandScope === 'squad_fallback' || rank.chainTierGroup === 'lieutenant'
  );
}

/**
 * Resolves the fleet-wide cosmetic kit override wire ID from a slotted Fleet Commander
 * in Flagship sentinel (0,0,0). Returns 0 when no Fleet Commander override is active.
 */
export function resolveFleetCosmeticOverrideKitWireId(
  slots: PlayerFleetPilotSlot[],
  catalog?: PlayerPilotCatalogResponse | null
): number {
  if (!catalog) return 0;
  const flagSlot = slots.find((s) => isFlagshipPilotSlot(s) && s.pilotId > 0);
  if (!flagSlot) return 0;
  const pilot = catalog.pilots.find((p) => p.pilotId === flagSlot.pilotId);
  if (!pilot || !pilot.isFleetCommander) return 0;
  return pilot.cosmeticKitWireId && pilot.cosmeticKitWireId > 0
    ? pilot.cosmeticKitWireId
    : 0;
}


export function fleetSlotKey(b: number, q: number, s: number): string {
  return `${b}-${q}-${s}`;
}

export function getAdmiralTierCaps(ranks: PilotRank[]): {
  squadCap: number;
  battalionCap: number;
  fleetCap: number;
} {
  let squadCap = 0;
  let battalionCap = 0;
  let fleetCap = 0;
  for (const r of ranks) {
    if (!r.isAdmiralTier || isRankFlagshipOnly(r)) continue;
    if (r.maxPerSquad > squadCap) squadCap = r.maxPerSquad;
    if (r.maxPerBattalion && r.maxPerBattalion > battalionCap) battalionCap = r.maxPerBattalion;
    if (r.maxPerFleet && r.maxPerFleet > fleetCap) fleetCap = r.maxPerFleet;
  }
  return { squadCap, battalionCap, fleetCap };
}


export const ECHELON_DOCTRINE_ORDER = [
  'macro',
  'targeting',
  'formation',
  'tactical',
  'base_loop',
] as const;

function titleCaseSnake(val?: string): string {
  return (val || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDoctrineCategoryName(layer?: string): string {
  switch (layer) {
    case 'macro':
      return 'Macro Objective';
    case 'targeting':
      return 'Targeting';
    case 'formation':
      return 'Formation';
    case 'tactical':
      return 'Approach Tactic';
    case 'base_loop':
      return 'Base Loop';
    default:
      return titleCaseSnake(layer);
  }
}

export function formatDoctrineCategoryShortTag(layer?: string): string {
  switch (layer) {
    case 'macro':
      return 'MAC';
    case 'targeting':
      return 'TGT';
    case 'formation':
      return 'FRM';
    case 'tactical':
      return 'APP';
    case 'base_loop':
      return 'BASE';
    default:
      return (layer || 'DOC').toUpperCase();
  }
}

export function formatDoctrineChoiceDetail(d: CatalogDoctrine): string {
  switch (d.brainLayer) {
    case 'macro': {
      const tier =
        d.macroObjective === 'gatekeep_resource_node'
          ? ` (T${d.macroResourceTier && d.macroResourceTier > 0 ? d.macroResourceTier : 'Any'})`
          : '';
      return `${titleCaseSnake(d.macroObjective)}${tier}`;
    }
    case 'targeting':
      return titleCaseSnake(d.targetPriority);
    case 'formation':
      return `${titleCaseSnake(d.formationShape)} · ${titleCaseSnake(d.formationPlacement)} (${Math.round(
        d.spacingPx
      )}px)`;
    case 'tactical':
      return `${titleCaseSnake(d.tacticalManeuver)} · Flank ${Math.round(
        d.flankAngleDeg
      )}°`;
    case 'base_loop':
    default:
      return d.displayName || titleCaseSnake(d.slug);
  }
}

export function formatDoctrineChoiceCompact(d: CatalogDoctrine): string {
  switch (d.brainLayer) {
    case 'macro':
      return titleCaseSnake(d.macroObjective);
    case 'targeting':
      return titleCaseSnake(d.targetPriority);
    case 'formation':
      return titleCaseSnake(d.formationShape);
    case 'tactical':
      return titleCaseSnake(d.tacticalManeuver);
    case 'base_loop':
    default:
      return d.displayName || titleCaseSnake(d.slug);
  }
}

export function sortDoctrinesByEchelon(docs: CatalogDoctrine[]): CatalogDoctrine[] {
  const rankMap = new Map<string, number>(
    ECHELON_DOCTRINE_ORDER.map((k, idx) => [k, idx])
  );
  return [...docs].sort(
    (a, b) => (rankMap.get(a.brainLayer) ?? 99) - (rankMap.get(b.brainLayer) ?? 99)
  );
}

export function formatRankEchelonScope(rank?: PilotRank | null): string {
  if (!rank) return '';
  if (rank.isFlagshipOnly || rank.commandScope === 'flagship') {
    return 'Flagship Slot';
  }
  switch (rank.commandScope) {
    case 'fleet':
      return 'Fleet Command';
    case 'battalion':
      return 'Battalion Officer';
    case 'squad':
      return 'Squad Commander';
    case 'squad_fallback':
      return 'Tactical XO Fallback';
    case 'self':
    default:
      return 'Personal Loop';
  }
}

export function formatRankEchelonRoleTag(rank?: PilotRank | null): string {
  return formatRankEchelonScope(rank);
}

export interface FleetCommanderSummary {
  overrideCount: number;
  squadCount: number;
  projLabel: string;
  deliveryLabel: string;
  payloadLabel: string;
  thrustDeltaPct: number | null;
  dps: number | null;
  isTuned: boolean;
}

export function countFlagshipOverrides(ov?: FlagshipUnitOverrides | null): number {
  if (!ov) return 0;
  let count = 0;
  for (const [k, val] of Object.entries(ov)) {
    if (val === undefined || val === null) continue;
    if (k === 'payloadConfig' && typeof val === 'object' && Object.keys(val).length === 0) continue;
    count++;
  }
  return count;
}

export function summarizeFleetCommanderConfig(
  pilot: Pick<PilotProfile, 'isFleetCommander' | 'fleetCommanderConfig'>,
  stockFlagship?: SPAUnitConfig | null
): FleetCommanderSummary {
  const cfg = pilot.fleetCommanderConfig;
  const ov = cfg?.flagshipOverrides ?? null;
  const overrideCount = countFlagshipOverrides(ov);
  const squadCount = (cfg?.squads ?? []).filter((sq) => (sq.units?.length ?? 0) > 0).length;

  const effDelivery = (
    ov?.weaponDeliveryType ??
    stockFlagship?.extendedStats?.weaponDeliveryType ??
    'single'
  ).toLowerCase();
  const effProj = (ov?.projType ?? stockFlagship?.projType ?? 'laser').toUpperCase();
  const rawPayload = (
    ov?.weaponPayloadType !== undefined && ov?.weaponPayloadType !== null
      ? ov.weaponPayloadType
      : stockFlagship?.extendedStats?.weaponPayloadType ?? ''
  )
    .trim()
    .toLowerCase();
  const effPayload =
    rawPayload && rawPayload !== 'kinetic_laser'
      ? rawPayload
      : effProj === 'CRYO' && ov?.weaponPayloadType == null
      ? 'cryo_field'
      : '';

  const baseSpeed = stockFlagship?.speed ?? 0;
  const effSpeed = ov?.speed ?? baseSpeed;
  const thrustDeltaPct =
    ov?.speed != null && baseSpeed > 0
      ? Math.round(((effSpeed - baseSpeed) / baseSpeed) * 100)
      : null;

  const basePayloadCfg = (stockFlagship?.extendedStats?.payloadConfig ?? {}) as Record<
    string,
    unknown
  >;
  const effPayloadCfg: Record<string, unknown> = {
    ...basePayloadCfg,
    ...(ov?.payloadConfig ?? {}),
  };

  const effDmg = ov?.damagePerShot ?? stockFlagship?.damagePerShot ?? 0;
  const effCd = Math.max(1, ov?.maxCooldown ?? stockFlagship?.maxCooldown ?? 30);
  const cdSec = effCd / 60;
  const effBurst =
    effDelivery === 'burst_salvo' || effDelivery === 'spread_fan'
      ? Math.max(2, Math.round(ov?.burstCount ?? Number(effPayloadCfg.salvoCount ?? 3)))
      : Math.max(1, Math.round(ov?.burstCount ?? 1));
  const effBurstGap =
    ov?.burstIntervalTicks != null
      ? ov.burstIntervalTicks / 60
      : Math.max(1 / 60, stockFlagship?.extendedStats?.burstSalvoCooldown ?? 4 / 60);

  const canFire = ov?.canFire ?? stockFlagship?.canFire ?? true;
  let rawDps = 0;
  if (canFire && effDmg > 0) {
    if (effDelivery === 'raycast_beam') {
      const beamDur = Math.max(
        0.2,
        ov?.beamRaycastDuration ?? stockFlagship?.extendedStats?.beamRaycastDuration ?? 2.0
      );
      const rampMax = Math.max(1.0, Number(effPayloadCfg.beamRampMaxMult ?? 1.0));
      const ticksPerCycle = Math.max(1, Math.floor((beamDur * 60) / 6));
      rawDps = (ticksPerCycle * effDmg * ((1.0 + rampMax) * 0.5)) / (beamDur + cdSec);
    } else if (effDelivery === 'burst_salvo') {
      const cycleSec = cdSec + Math.max(0, effBurst - 1) * effBurstGap;
      rawDps = (effDmg * effBurst) / Math.max(0.05, cycleSec);
    } else {
      rawDps = (effDmg * effBurst) / Math.max(1 / 60, cdSec);
    }
  }
  const dotDps = Number(effPayloadCfg.dotDps ?? 0);
  const dps = canFire && rawDps > 0 ? Math.round(rawDps + (dotDps > 0 ? dotDps : 0)) : 0;

  return {
    overrideCount,
    squadCount,
    projLabel: effProj,
    deliveryLabel: effDelivery.replace(/_/g, ' ').toUpperCase(),
    payloadLabel: effPayload ? effPayload.replace(/_/g, ' ').toUpperCase() : '',
    thrustDeltaPct,
    dps,
    isTuned: overrideCount > 0,
  };
}
