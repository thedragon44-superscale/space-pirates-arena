// src/services/pilotAdminService.ts
import { getApiBaseUrl } from '../config';
import { getAuthHeaders } from './walletService';
import {
  type ContentScopeQuery,
  appendContentScopeParams,
} from '../components/shared/deckUi/LaneScopeBar';
import type { SpriteFraming } from './campaignService';
import {
  type AIDeployProfile,
  type AIFlagshipNavConfig,
  type LoreNation,
  type SPACosmeticKit,
  type SPASquadComp,
  type SPAUnitConfig,
  invalidateSPALoreAICache,
} from './spaService';
import {
  type PilotDismantleYield,
  type PilotPackConfig,
  type PlayerPilotInventory,
  invalidatePlayerPilotCatalogCache,
} from './pilotFleetService';

export type PilotBrainLayer = 'base_loop' | 'formation' | 'targeting' | 'tactical' | 'macro';
export type PilotChainTierGroup = 'ensign' | 'lieutenant' | 'commander' | 'captain' | 'admiral';
export type PilotCommandScope =
  | 'flagship'
  | 'fleet'
  | 'battalion'
  | 'squad'
  | 'squad_fallback'
  | 'self';
export type PilotFormationPlacement =
  | 'vanguard'
  | 'center'
  | 'rear'
  | 'flank_left'
  | 'flank_right'
  | 'anchor';

export interface PilotRank {
  rankSlug: string;
  displayName: string;
  abbreviation: string;
  rankOrder: number;
  brainLayer: PilotBrainLayer;
  chainTierGroup: PilotChainTierGroup;
  commandScope?: PilotCommandScope;
  allowedDoctrineLayers?: PilotBrainLayer[];
  maxPerSquad: number;
  maxPerBattalion?: number | null;
  maxPerFleet?: number | null;
  canPilotCommandShip: boolean;
  isAdmiralTier: boolean;
  isFlagshipOnly?: boolean;
  canEvolveInto: boolean;
  symbolKey?: string;
  accentColor?: string;
  accentColorSecondary?: string;
  updatedAt?: string;
}

export interface CatalogDoctrine {
  doctrineId: number;
  slug: string;
  displayName: string;
  description: string;
  brainLayer: PilotBrainLayer;
  minRankOrder: number;
  isEnsignDefault: boolean;
  isDroneFallback?: boolean;
  aggression: number;
  caution: number;
  cohesionWeight: number;
  disengageHpPct: number;
  engagementRangeMult: number;
  flankAngleDeg: number;
  spacingPx: number;
  targetPriority: string;
  tacticalManeuver: string;
  macroObjective: string;
  macroResourceTier?: number | null;
  formationShape: string;
  formationPlacement: PilotFormationPlacement;
  compatibleMacros?: string[];
  extraParams?: Record<string, unknown>;
  isEnabled: boolean;
  updatedAt?: string;
}

export type UnitStatModifierOp = 'percent' | 'flat' | 'set' | 'bool' | 'enum';

export interface UnitStatModifier {
  varKey: string;
  op: UnitStatModifierOp;
  value?: number;
  boolValue?: boolean;
  stringValue?: string;
}

export interface UnitStatVarMeta {
  varKey: string;
  label: string;
  shortLabel: string;
  category: 'vitals' | 'weapons' | 'flight' | 'sensors' | 'logistics' | 'special';
  categoryLabel: string;
  valueType: 'number' | 'boolean' | 'enum';
  defaultOp: UnitStatModifierOp;
  unit?: string;
  enumOptions?: string[];
  lowerIsBetter?: boolean;
  skillOnly?: boolean;
  perkOnly?: boolean;
}

export interface CatalogSkill {
  skillId: number;
  slug: string;
  displayName: string;
  description: string;
  minRankOrder: number;
  triggerType: string;
  scopeType: string;
  effectType: string;
  thresholdPct: number;
  radius: number;
  magnitude: number;
  durationSec: number;
  cooldownSec: number;
  modifiers?: UnitStatModifier[];
  isEnabled: boolean;
  updatedAt?: string;
}

export interface CatalogPerk {
  perkId: number;
  slug: string;
  displayName: string;
  description: string;
  minRankOrder: number;
  perkCategory: 'class_affinity' | 'personal_passive' | 'squad_aura' | 'chain_of_command' | 'fleet_perk';
  requiresPreferredClass: boolean;
  requiresFullChain: boolean;
  scopeType: 'self' | 'squad' | 'battalion' | 'fleet' | 'command_auxiliaries';
  statKey: string;
  modifierValue: number;
  modifiers?: UnitStatModifier[];
  isEnabled: boolean;
  updatedAt?: string;
}

/**
 * Sparse Flagship Moveset overrides for a Fleet Commander (Thrust/Velocity + Weapons only).
 * Strictly zero Shield, Hull, Armor, or Regen fields.
 */
export interface FlagshipUnitOverrides {
  speed?: number | null;
  turnRate?: number | null;
  acceleration?: number | null;
  canFire?: boolean | null;
  weaponDeliveryType?: string | null;
  projType?: string | null;
  weaponPayloadType?: string | null;
  payloadConfig?: Record<string, number> | null;
  beamRaycastDuration?: number | null;
  damagePerShot?: number | null;
  maxCooldown?: number | null;
  projectileRange?: number | null;
  projectileSpeed?: number | null;
  burstCount?: number | null;
  burstIntervalTicks?: number | null;
  spreadDeg?: number | null;
  shieldPenetration?: number | null;
  cryoRadius?: number | null;
  cryoSlowFactor?: number | null;
  cryoDurationSeconds?: number | null;
}

/**
 * Unified Fleet Commander configuration persisted in spa_pilots.fleet_commander_config JSONB.
 */
export interface FleetCommanderConfig {
  flagshipOverrides?: FlagshipUnitOverrides | null;
  deployProfile?: AIDeployProfile | null;
  flagshipNavConfig?: AIFlagshipNavConfig | null;
  squads?: SPASquadComp[] | null;
}

/** Stat variable keys strictly forbidden from Flagship Moveset overrides (vitals/armor/HP). */
export const FLAGSHIP_FORBIDDEN_STAT_KEYS = new Set<string>([
  'ext.armorMitigation',
  'ext.armorHardnessRating',
  'ext.ablativePlatingDurability',
  'special.auxHpMult',
]);

/** Guards Flagship Moveset UIs against vitals, armor, shield, hull, or auxiliary HP mutations. */
export function isFlagshipAllowedStatVar(meta: UnitStatVarMeta): boolean {
  if (meta.category === 'vitals') return false;
  if (FLAGSHIP_FORBIDDEN_STAT_KEYS.has(meta.varKey)) return false;
  return true;
}

export interface PilotProfile {
  pilotId: number;
  slug: string;
  loreCharacterGroup: string;
  name: string;
  callsign: string;
  bio: string;
  factionSlug: string;
  rankSlug: string;
  preferredUnitClass: string;
  formationPlacementPref: PilotFormationPlacement;
  commandShipAuxCap: number;
  commandShipAuxUnitClass: string;
  portraitAssetKey: string;
  portraitFraming?: Partial<SpriteFraming>;
  backgroundAssetKey?: string;
  cardFrameColor?: string;
  cardRailColor?: string;
  commsPackKey: string;
  cosmeticKitId?: number;
  cosmeticKitWireId?: number;
  isStarter: boolean;
  isEnabled: boolean;
  isFleetCommander: boolean;
  fleetCommanderConfig?: FleetCommanderConfig | null;
  doctrineIds: number[];
  skillIds: number[];
  perkIds: number[];
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: number | null;
  updatedAt?: string;
}

export interface PilotEvoEdge {
  evoId: number;
  sourcePilotId: number;
  targetPilotId: number;
  dupeCost: number;
  resourceCosts: Record<string, number>;
  updatedAt?: string;
}

export interface PilotBatchEvoInput {
  evoId?: number;
  sourcePilotId?: number;
  targetPilotId?: number;
  sourceSlug?: string;
  targetSlug?: string;
  dupeCost: number;
  resourceCosts: Record<string, number>;
}

export interface PilotAdminCatalogResponse {
  ranks: PilotRank[];
  doctrines: CatalogDoctrine[];
  skills: CatalogSkill[];
  perks: CatalogPerk[];
  pilots: PilotProfile[];
  evoEdges: PilotEvoEdge[];
  unitClasses: SPAUnitConfig[];
  factions?: LoreNation[];
  unitModifierRegistry?: UnitStatVarMeta[];
  packConfigs?: PilotPackConfig[];
  dismantleYields?: Record<string, PilotDismantleYield>;
}

export interface AdminPilotGrantEntry {
  pilotId: number;
  delta?: number;
  setCount?: number;
}

export interface AdminPackGrantEntry {
  packSlug: string;
  delta?: number;
  setCount?: number;
}

export interface AdminPilotInventoryGrantRequest {
  playerId?: number;
  pilotGrants?: AdminPilotGrantEntry[];
  packGrants?: AdminPackGrantEntry[];
  grantAllEnabledPilots?: boolean;
  tier1Delta?: number;
  tier2Delta?: number;
  tier3Delta?: number;
}

async function handleJson<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const txt = (await res.text()).trim();
    throw new Error(txt || `HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

const base = () => `${getApiBaseUrl()}/api/admin/arena/sp/pilots`;

export async function fetchAdminPilotCatalog(
  scopeQuery?: ContentScopeQuery
): Promise<PilotAdminCatalogResponse> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${base()}/catalog${qs}`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });
  return handleJson<PilotAdminCatalogResponse>(res);
}

export async function saveAdminPilot(
  pilot: PilotProfile,
  cosmeticKit?: Partial<SPACosmeticKit> | null,
  scopeQuery?: ContentScopeQuery
): Promise<{
  success: boolean;
  pilotId: number;
  catalog: PilotAdminCatalogResponse;
  cosmeticKit?: SPACosmeticKit;
  cosmeticCatalogVersion?: number;
}> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const payload = cosmeticKit ? { ...pilot, cosmeticKit } : pilot;
  const res = await fetch(`${base()}${qs}`, {
    method: pilot.pilotId > 0 ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{
    success: boolean;
    pilotId: number;
    catalog: PilotAdminCatalogResponse;
    cosmeticKit?: SPACosmeticKit;
    cosmeticCatalogVersion?: number;
  }>(res);
  invalidatePlayerPilotCatalogCache();
  invalidateSPALoreAICache();
  return data;
}

export async function deleteAdminPilot(
  pilotId: number,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const params = appendContentScopeParams(new URLSearchParams({ id: String(pilotId) }), scopeQuery);
  const res = await fetch(`${base()}?${params.toString()}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
  invalidatePlayerPilotCatalogCache();
  invalidateSPALoreAICache();
  return data;
}

export async function cloneAdminPilotToDraft(
  pilotId: number,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; pilotId: number; catalog: PilotAdminCatalogResponse }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${base()}/clone-draft${qs}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ pilotId }),
  });
  return handleJson<{ success: boolean; pilotId: number; catalog: PilotAdminCatalogResponse }>(res);
}

export async function setAdminPilotSandboxActive(
  pilotId: number,
  isSandboxActive: boolean,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${base()}/sandbox${qs}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ pilotId, isSandboxActive }),
  });
  return handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
}

export async function publishAdminPilot(pilotId: number): Promise<{ success: boolean; pilotId: number }> {
  const res = await fetch(`${base()}/publish`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ pilotId }),
  });
  const data = await handleJson<{ success: boolean; pilotId: number }>(res);
  invalidatePlayerPilotCatalogCache();
  invalidateSPALoreAICache();
  return data;
}

export async function deactivateAdminPilot(pilotId: number): Promise<{ success: boolean }> {
  const res = await fetch(`${base()}/deactivate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ pilotId }),
  });
  const data = await handleJson<{ success: boolean }>(res);
  invalidatePlayerPilotCatalogCache();
  invalidateSPALoreAICache();
  return data;
}

export async function saveAdminPilotBatch(
  pilots: PilotProfile[],
  evoEdges: PilotBatchEvoInput[]
): Promise<{ success: boolean; pilotIds: number[]; evoIds: number[]; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ pilots, evoEdges }),
  });
  const data = await handleJson<{
    success: boolean;
    pilotIds: number[];
    evoIds: number[];
    catalog: PilotAdminCatalogResponse;
  }>(res);
  invalidatePlayerPilotCatalogCache();
  invalidateSPALoreAICache();
  return data;
}

export async function saveAdminPilotRank(
  rank: PilotRank
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/ranks`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(rank),
  });
  const data = await handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function saveAdminDoctrine(
  doctrine: CatalogDoctrine
): Promise<{ success: boolean; doctrineId: number; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/doctrines`, {
    method: doctrine.doctrineId > 0 ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(doctrine),
  });
  const data = await handleJson<{
    success: boolean;
    doctrineId: number;
    catalog: PilotAdminCatalogResponse;
  }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function deleteAdminDoctrine(
  doctrineId: number
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/doctrines?id=${encodeURIComponent(String(doctrineId))}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function saveAdminSkill(
  skill: CatalogSkill
): Promise<{ success: boolean; skillId: number; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/skills`, {
    method: skill.skillId > 0 ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(skill),
  });
  const data = await handleJson<{
    success: boolean;
    skillId: number;
    catalog: PilotAdminCatalogResponse;
  }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function deleteAdminSkill(
  skillId: number
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/skills?id=${encodeURIComponent(String(skillId))}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function saveAdminPerk(
  perk: CatalogPerk
): Promise<{ success: boolean; perkId: number; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/perks`, {
    method: perk.perkId > 0 ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(perk),
  });
  const data = await handleJson<{
    success: boolean;
    perkId: number;
    catalog: PilotAdminCatalogResponse;
  }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function deleteAdminPerk(
  perkId: number
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/perks?id=${encodeURIComponent(String(perkId))}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function saveAdminEvoEdge(
  edge: PilotEvoEdge
): Promise<{ success: boolean; evoId: number; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/evo`, {
    method: edge.evoId > 0 ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(edge),
  });
  const data = await handleJson<{
    success: boolean;
    evoId: number;
    catalog: PilotAdminCatalogResponse;
  }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function deleteAdminEvoEdge(
  evoId: number
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/evo?id=${encodeURIComponent(String(evoId))}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function saveAdminPilotPack(
  pack: PilotPackConfig
): Promise<{ success: boolean; packSlug: string; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/packs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(pack),
  });
  const data = await handleJson<{
    success: boolean;
    packSlug: string;
    catalog: PilotAdminCatalogResponse;
  }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function deleteAdminPilotPack(
  packSlug: string
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/packs?packSlug=${encodeURIComponent(packSlug)}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  const data = await handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function saveAdminDismantleYield(
  yieldCfg: PilotDismantleYield
): Promise<{ success: boolean; catalog: PilotAdminCatalogResponse }> {
  const res = await fetch(`${base()}/dismantle-yields`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(yieldCfg),
  });
  const data = await handleJson<{ success: boolean; catalog: PilotAdminCatalogResponse }>(res);
  invalidatePlayerPilotCatalogCache();
  return data;
}

export async function fetchAdminPlayerPilotInventory(
  playerId?: number
): Promise<PlayerPilotInventory> {
  const qs = playerId && playerId > 0 ? `?playerId=${encodeURIComponent(String(playerId))}` : '';
  const res = await fetch(`${base()}/inventory${qs}`, {
    method: 'GET',
    headers: getAuthHeaders(),
  });
  return handleJson<PlayerPilotInventory>(res);
}

export async function adminGrantPlayerPilotInventory(
  req: AdminPilotInventoryGrantRequest
): Promise<{ success: boolean; inventory: PlayerPilotInventory }> {
  const res = await fetch(`${base()}/inventory`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(req),
  });
  return handleJson(res);
}
