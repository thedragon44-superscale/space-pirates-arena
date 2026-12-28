// src/services/spa/spaLoreApi.ts
import { getApiBaseUrl } from '../../config';
import { hydrateFactionCrestMap } from '../../renderer/webgl2/cosmeticKitLut';
import type { NarrativeCharacter, SpriteFraming } from '../campaignService';
import { getAuthHeaders } from '../walletService';
import {
  DEFAULT_MUTATION_TIMEOUT_MS,
  SPA_CACHE_TTL_MS,
  fetchWithTimeout,
  readHttpError,
} from './httpUtils';
import type { SPASquadComp } from './spaTypes';

// --- CANON LORE & AI NAVAL COMMANDERS ---

export type AIDeployTempo = 'swarm_stream' | 'wave_hoarder' | 'adaptive';
export type AIOpeningDoctrine = 'eco_boom' | 'early_raider' | 'balanced';
export type AISquadRotation = 'weighted_random' | 'sequential' | 'situational';

export interface LorePlanet {
  planetId: number;
  planetKey: string;
  name: string;
  description: string;
  accentColor: string;
  createdAt?: string;
}

export interface LoreNation {
  nationId: number;
  planetId: number;
  nationKey: string;
  name: string;
  description: string;
  accentColor: string;
  symbolAssetKey?: string;
  createdAt?: string;
}

export interface LoreNavy {
  navyId: number;
  nationId: number;
  navyKey: string;
  name: string;
  doctrineSummary: string;
  accentColor: string;
  createdAt?: string;
}

export interface LoreNavalRank {
  rankId: number;
  rankOrder: number;
  title: string;
  abbreviation: string;
  symbolKey?: string;
}

export interface AIDeployProfile {
  deployTempo: AIDeployTempo;
  openingDoctrine: AIOpeningDoctrine;
  openingSequence: number[];
  openingWindowSec: number;
  minHarvesters: number;
  maxHarvesters: number;
  emergencyReserveDollars: number;
  waveTargetDollars: number;
  fleetCapTargetPct: number;
  capitalClinchHoldPct: number;
  baseDefenseTriggerPct: number;
  leaderSuppressionPct: number;
  squadRotation: AISquadRotation;
  decisionIntervalSec: number;
  economySquadId: number;
  defenseSquadId: number;
  raidSquadId: number;
  siegeSquadId: number;
  squadWeights: number[];
  squadCooldownsSec: number[];
}

export type AIFlagshipNavStance = 'hold' | 'advance' | 'support' | 'evade';

export interface AIFlagshipNavConfig {
  defaultStance: AIFlagshipNavStance;
  evalIntervalSec: number;
  minHoldSec: number;
  evadeShieldPct: number;
  evadeHullPct: number;
  reengageShieldPct: number;
  supportHarvesterUnderFire: boolean;
  supportMinFriendlyEscorts: number;
  advanceFleetPowerRatio: number;
  advanceEnemyFlagshipHullPct: number;
  advanceAfterMatchSec: number;
  holdWhenEnemyInRange: boolean;
}

export interface SPAAICommander {
  commanderId: number;
  navyId: number;
  rankId: number;
  name: string;
  callsign: string;
  bio: string;
  portraitPath?: string;
  portraitFraming?: Partial<SpriteFraming>;
  individualUnits: string[];
  squads: SPASquadComp[];
  deployProfile: AIDeployProfile;
  flagshipNavConfig?: AIFlagshipNavConfig;
  cosmeticKitId?: number | null;
  cosmeticKitWireId?: number;
  isEnabled: boolean;
  createdAt?: string;
  updatedAt?: string;

  // Hydrated relational lore metadata
  rankOrder?: number;
  rankTitle?: string;
  rankAbbr?: string;
  navyName?: string;
  navyAccentColor?: string;
  nationId?: number;
  nationName?: string;
  planetId?: number;
  planetName?: string;
}

export interface LoreAISnapshot {
  planets: LorePlanet[];
  nations: LoreNation[];
  navies: LoreNavy[];
  ranks: LoreNavalRank[];
  commanders: SPAAICommander[];
  characters?: NarrativeCharacter[];
}

export function defaultAIDeployProfile(): AIDeployProfile {
  return {
    deployTempo: 'adaptive',
    openingDoctrine: 'balanced',
    openingSequence: [],
    openingWindowSec: 0,
    minHarvesters: 1,
    maxHarvesters: 3,
    emergencyReserveDollars: 150,
    waveTargetDollars: 0,
    fleetCapTargetPct: 100,
    capitalClinchHoldPct: 0,
    baseDefenseTriggerPct: 70,
    leaderSuppressionPct: 70,
    squadRotation: 'situational',
    decisionIntervalSec: 2.0,
    economySquadId: 0,
    defenseSquadId: 0,
    raidSquadId: 0,
    siegeSquadId: 0,
    squadWeights: [25, 25, 25, 25, 25, 25, 25, 25],
    squadCooldownsSec: [0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function normalizeAIDeployProfile(raw?: Partial<AIDeployProfile> | null): AIDeployProfile {
  const def = defaultAIDeployProfile();
  const merged = { ...def, ...(raw || {}) };
  const weights = Array.isArray(raw?.squadWeights)
    ? Array.from({ length: 8 }, (_, i) => {
        const v = Number(raw?.squadWeights?.[i]);
        return Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 25;
      })
    : [...def.squadWeights];
  const cooldowns = Array.isArray(raw?.squadCooldownsSec)
    ? Array.from({ length: 8 }, (_, i) => {
        const v = Number(raw?.squadCooldownsSec?.[i]);
        return Number.isFinite(v) ? Math.max(0, Math.min(60, v)) : 0;
      })
    : [...def.squadCooldownsSec];
  const openingSeq = Array.isArray(raw?.openingSequence)
    ? raw.openingSequence
        .map((n) => Math.floor(Number(n)))
        .filter((n) => n >= 1 && n <= 8)
        .slice(0, 6)
    : [];
  return {
    ...merged,
    openingSequence: openingSeq,
    fleetCapTargetPct: merged.fleetCapTargetPct > 0 ? merged.fleetCapTargetPct : 100,
    squadWeights: weights.some((w) => w > 0) ? weights : [...def.squadWeights],
    squadCooldownsSec: cooldowns,
  };
}

export function defaultAIFlagshipNavConfig(): AIFlagshipNavConfig {
  return {
    defaultStance: 'hold',
    evalIntervalSec: 0.5,
    minHoldSec: 2.5,
    evadeShieldPct: 25,
    evadeHullPct: 60,
    reengageShieldPct: 65,
    supportHarvesterUnderFire: true,
    supportMinFriendlyEscorts: 1,
    advanceFleetPowerRatio: 1.15,
    advanceEnemyFlagshipHullPct: 45,
    advanceAfterMatchSec: 120,
    holdWhenEnemyInRange: true,
  };
}

export function normalizeAIFlagshipNavConfig(
  raw?: Partial<AIFlagshipNavConfig> | null
): AIFlagshipNavConfig {
  const def = defaultAIFlagshipNavConfig();
  const merged = { ...def, ...(raw || {}) };
  const validStances: AIFlagshipNavStance[] = ['hold', 'advance', 'support', 'evade'];
  const defaultStance = validStances.includes(merged.defaultStance)
    ? merged.defaultStance
    : def.defaultStance;
  const evalIntervalSec = Number.isFinite(Number(merged.evalIntervalSec))
    ? Math.max(0.25, Math.min(10, Number(merged.evalIntervalSec)))
    : def.evalIntervalSec;
  const minHoldSec = Number.isFinite(Number(merged.minHoldSec))
    ? Math.max(0.5, Math.min(15, Number(merged.minHoldSec)))
    : def.minHoldSec;
  const evadeShieldPct = Number.isFinite(Number(merged.evadeShieldPct))
    ? Math.max(0, Math.min(95, Math.round(Number(merged.evadeShieldPct))))
    : def.evadeShieldPct;
  const evadeHullPct = Number.isFinite(Number(merged.evadeHullPct))
    ? Math.max(0, Math.min(95, Math.round(Number(merged.evadeHullPct))))
    : def.evadeHullPct;
  let reengageShieldPct = Number.isFinite(Number(merged.reengageShieldPct))
    ? Math.max(10, Math.min(100, Math.round(Number(merged.reengageShieldPct))))
    : def.reengageShieldPct;
  if (evadeShieldPct > 0 && reengageShieldPct < evadeShieldPct + 10) {
    reengageShieldPct = Math.min(100, evadeShieldPct + 10);
  }
  return {
    defaultStance,
    evalIntervalSec,
    minHoldSec,
    evadeShieldPct,
    evadeHullPct,
    reengageShieldPct,
    supportHarvesterUnderFire: Boolean(merged.supportHarvesterUnderFire),
    supportMinFriendlyEscorts: Math.max(
      0,
      Math.min(10, Math.round(Number(merged.supportMinFriendlyEscorts) || 0))
    ),
    advanceFleetPowerRatio: Math.max(
      0,
      Math.min(3, Number(merged.advanceFleetPowerRatio) || 0)
    ),
    advanceEnemyFlagshipHullPct: Math.max(
      0,
      Math.min(100, Math.round(Number(merged.advanceEnemyFlagshipHullPct) || 0))
    ),
    advanceAfterMatchSec: Math.max(
      0,
      Math.min(600, Math.round(Number(merged.advanceAfterMatchSec) || 0))
    ),
    holdWhenEnemyInRange: Boolean(merged.holdWhenEnemyInRange),
  };
}

export const AI_FLAGSHIP_NAV_ARCHETYPES: Record<
  string,
  { label: string; config: AIFlagshipNavConfig }
> = {
  brawler: {
    label: 'Aggressive Brawler',
    config: {
      defaultStance: 'advance',
      evalIntervalSec: 0.4,
      minHoldSec: 2.0,
      evadeShieldPct: 20,
      evadeHullPct: 45,
      reengageShieldPct: 55,
      supportHarvesterUnderFire: false,
      supportMinFriendlyEscorts: 0,
      advanceFleetPowerRatio: 0.95,
      advanceEnemyFlagshipHullPct: 60,
      advanceAfterMatchSec: 45,
      holdWhenEnemyInRange: false,
    },
  },
  guardian: {
    label: 'Harvester Guardian',
    config: {
      defaultStance: 'support',
      evalIntervalSec: 0.5,
      minHoldSec: 2.5,
      evadeShieldPct: 30,
      evadeHullPct: 65,
      reengageShieldPct: 70,
      supportHarvesterUnderFire: true,
      supportMinFriendlyEscorts: 2,
      advanceFleetPowerRatio: 1.35,
      advanceEnemyFlagshipHullPct: 40,
      advanceAfterMatchSec: 150,
      holdWhenEnemyInRange: true,
    },
  },
  skirmisher: {
    label: 'Cautious Skirmisher',
    config: {
      defaultStance: 'hold',
      evalIntervalSec: 0.35,
      minHoldSec: 2.0,
      evadeShieldPct: 40,
      evadeHullPct: 75,
      reengageShieldPct: 80,
      supportHarvesterUnderFire: true,
      supportMinFriendlyEscorts: 2,
      advanceFleetPowerRatio: 1.5,
      advanceEnemyFlagshipHullPct: 35,
      advanceAfterMatchSec: 180,
      holdWhenEnemyInRange: true,
    },
  },
  admiral: {
    label: 'Balanced Admiral',
    config: defaultAIFlagshipNavConfig(),
  },
};

const loreAICache = new Map<string, { fetchedAt: number; data: LoreAISnapshot }>();
const loreAIInFlight = new Map<string, Promise<LoreAISnapshot>>();
let loreAICacheVersion = 0;

export function invalidateSPALoreAICache(): void {
  loreAICacheVersion++;
  loreAICache.clear();
  loreAIInFlight.clear();
}

export async function fetchSPALoreAI(
  includeDisabled = false,
  forceRefresh = false
): Promise<LoreAISnapshot> {
  const apiBase = getApiBaseUrl();
  const cacheKey = `${apiBase}|${includeDisabled ? 'all' : 'enabled'}`;
  const now = Date.now();

  if (!forceRefresh) {
    const cached = loreAICache.get(cacheKey);
    if (cached && now - cached.fetchedAt < SPA_CACHE_TTL_MS) {
      return cached.data;
    }
    const existing = loreAIInFlight.get(cacheKey);
    if (existing) {
      return existing;
    }
  }

  const qs = includeDisabled ? '?includeDisabled=true' : '';
  const reqVersion = loreAICacheVersion;
  const promise = (async () => {
    const res = await fetch(`${apiBase}/api/arena/sp/lore-ai${qs}`);
    if (!res.ok) {
      throw new Error(await readHttpError(res, 'Failed to load Lore & AI Commanders'));
    }
    const data = (await res.json()) as LoreAISnapshot;
    const normalized: LoreAISnapshot = {
      planets: Array.isArray(data.planets) ? data.planets : [],
      nations: Array.isArray(data.nations) ? data.nations : [],
      navies: Array.isArray(data.navies) ? data.navies : [],
      ranks: Array.isArray(data.ranks) ? data.ranks : [],
      commanders: Array.isArray(data.commanders) ? data.commanders : [],
      characters: Array.isArray(data.characters)
        ? data.characters.map((c) => ({
            ...c,
            expressions: Array.isArray(c.expressions) ? c.expressions : [],
          }))
        : [],
    };
    hydrateFactionCrestMap(normalized.nations);
    if (reqVersion === loreAICacheVersion) {
      loreAICache.set(cacheKey, { fetchedAt: Date.now(), data: normalized });
    }
    return normalized;
  })().finally(() => {
    if (loreAIInFlight.get(cacheKey) === promise) {
      loreAIInFlight.delete(cacheKey);
    }
  });

  loreAIInFlight.set(cacheKey, promise);
  return promise;
}

export async function adminSaveLorePlanet(
  planet: Omit<LorePlanet, 'planetId'> & { planetId?: number }
): Promise<{ success: boolean; planetId: number; snapshot: LoreAISnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/lore/planet`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(planet),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to save planet'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteLorePlanet(
  planetId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/lore/planet?id=${encodeURIComponent(planetId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to delete planet'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminSaveLoreNation(
  nation: Omit<LoreNation, 'nationId'> & { nationId?: number }
): Promise<{ success: boolean; nationId: number; snapshot: LoreAISnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/lore/nation`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(nation),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to save nation'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteLoreNation(
  nationId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/lore/nation?id=${encodeURIComponent(nationId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to delete nation'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminSaveLoreNavy(
  navy: Omit<LoreNavy, 'navyId'> & { navyId?: number }
): Promise<{ success: boolean; navyId: number; snapshot: LoreAISnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/lore/navy`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(navy),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to save navy'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteLoreNavy(
  navyId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/lore/navy?id=${encodeURIComponent(navyId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to delete navy'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminSaveLoreNavalRank(
  rank: Omit<LoreNavalRank, 'rankId'> & { rankId?: number }
): Promise<{ success: boolean; rankId: number; snapshot: LoreAISnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/lore/rank`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(rank),
  });
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to save naval rank'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteLoreNavalRank(
  rankId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/lore/rank?id=${encodeURIComponent(rankId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to delete naval rank'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminSaveSPAAICommander(
  commander: Omit<SPAAICommander, 'commanderId'> & { commanderId?: number }
): Promise<{ success: boolean; commanderId: number; snapshot: LoreAISnapshot }> {
  const res = await fetchWithTimeout(
    `${getApiBaseUrl()}/api/admin/arena/sp/commanders`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(commander),
    },
    DEFAULT_MUTATION_TIMEOUT_MS,
    'Timed out saving AI commander. Check server connection and retry.'
  );
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to save AI commander'));
  invalidateSPALoreAICache();
  return await res.json();
}

export async function adminDeleteSPAAICommander(
  commanderId: number
): Promise<{ success: boolean; snapshot: LoreAISnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/commanders?id=${encodeURIComponent(commanderId)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readHttpError(res, 'Failed to delete AI commander'));
  invalidateSPALoreAICache();
  return await res.json();
}
