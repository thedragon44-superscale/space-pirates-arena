// src/services/spa/spaAdminApi.ts
import { getApiBaseUrl } from '../../config';
import {
  DEFAULT_ADMIN_DEV_TUNING,
  useDisplayConfigStore,
  type AdminDevTuningConfig,
  type AdminDevTuningPatch,
} from '../../config/displayConfigResolver';
import { useGraphicsConfigStore } from '../../config/graphicsConfig';
import { getAuthHeaders } from '../walletService';
import {
  appendContentScopeParams,
  type ContentScopeQuery,
} from '../../components/shared/deckUi/LaneScopeBar';
import { readHttpError } from './httpUtils';
import { invalidateSPAConfigCache } from './spaCoreApi';
import {
  hydrateRulesetDefaults,
  hydrateUnitMapDefaults,
  type SPAAIPreset,
  type SPAGameMode,
  type SPAResource,
  type SPARuleset,
  type SPAUnitConfig,
} from './spaTypes';

// --- SPACE PIRATE'S ARENA ADMIN TYPES & API (HOUSE_ADMIN ONLY) ---

export interface SPAAdminConfigResponse {
  ruleset: SPARuleset;
  rulesets: SPARuleset[];
  units: Record<string, SPAUnitConfig>;
  resources: Record<string, SPAResource>;
  aiPresets: SPAAIPreset[];
  gameModes?: SPAGameMode[];
  devTuning: AdminDevTuningConfig;
}

export interface SPADevTuningPatchError extends Error {
  field?: string;
}

export interface SPAAIBehaviorOption {
  value: string;
  label: string;
  summary: string;
}

export const SPA_AI_BEHAVIORS: SPAAIBehaviorOption[] = [
  {
    value: 'skirmish_seek',
    label: 'Skirmish Seek',
    summary: 'Engage enemy ships and disrupt loaded harvesters with decoupled strafing.',
  },
  {
    value: 'harvester_hunter',
    label: 'Harvester Hunter',
    summary: 'Interdict rival harvesters by positioning between them and their flagship/base.',
  },
  {
    value: 'raid_harvesters',
    label: 'Raid Harvesters',
    summary: 'Cut off rival harvesters by moving between them and their flagship/base while firing.',
  },
  {
    value: 'escort_harvesters',
    label: 'Escort Harvesters',
    summary: 'Screen friendly harvesters and peel incoming raiders.',
  },
  {
    value: 'escort_interceptor',
    label: 'Escort Interceptor',
    summary: 'Protect allied convoys and prioritize hostile combat escorts.',
  },
  {
    value: 'defend_flagship',
    label: 'Defend Flagship',
    summary: 'Screen the allied flagship and peel hostiles entering its defensive perimeter.',
  },
  {
    value: 'aegis_repair',
    label: 'Aegis Repair Loop',
    summary: 'Seek damaged allies, heal shields/hull, then return to base to resupply.',
  },
  {
    value: 'standoff_sniper',
    label: 'Standoff Sniper',
    summary: 'Engage heavy targets and harvesters from maximum optimal range.',
  },
  {
    value: 'cryo_support',
    label: 'Cryo Support',
    summary: 'Target clustered hostiles and loaded harvesters with Cryo AoE slows.',
  },
  {
    value: 'assault_base',
    label: 'Assault Base',
    summary: 'Push rival Corner Command Bases while engaging defenders in range.',
  },
  {
    value: 'heavy_bounty_striker',
    label: 'Heavy Striker',
    summary: 'Focus high-tier harvesters, capital ships, and rival Corner Bases.',
  },
  {
    value: 'battalion_anchor',
    label: 'Battalion Anchor',
    summary: 'Heavy frontline anchor emitting a passive shield rally aura.',
  },
  {
    value: 'nearest_threat',
    label: 'Nearest Threat',
    summary: 'Engage the closest visible hostile target.',
  },
  {
    value: 'harvester_gather_return',
    label: 'Harvester Loop',
    summary: 'Scoop dropped cargo pods, mine drifting nodes, and offload at base.',
  },
  {
    value: 'base_point_defense',
    label: 'Base Point Defense',
    summary: 'Stationary corner citadel turret (health equals held bank balance).',
  },
];

export function formatSPAAIBehaviorLabel(behavior: string): string {
  const found = SPA_AI_BEHAVIORS.find((b) => b.value === behavior);
  if (found) return found.label;
  return behavior
    .split('_')
    .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : ''))
    .join(' ');
}

export async function adminFetchSPAConfig(
  scopeQuery?: ContentScopeQuery
): Promise<SPAAdminConfigResponse> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/config${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, "Failed to load Space Pirate's Arena admin config"));
  }
  const data = (await res.json()) as SPAAdminConfigResponse;
  const activeRs = hydrateRulesetDefaults(data.ruleset);
  const rulesets = Array.isArray(data.rulesets) && data.rulesets.length > 0
    ? data.rulesets.map(hydrateRulesetDefaults)
    : [activeRs];
  const devTuning: AdminDevTuningConfig = data.devTuning
    ? {
        displayDefaults: {
          ...DEFAULT_ADMIN_DEV_TUNING.displayDefaults,
          ...(data.devTuning.displayDefaults || {}),
        },
        drs: { ...DEFAULT_ADMIN_DEV_TUNING.drs, ...(data.devTuning.drs || {}) },
        renderPasses: {
          ...DEFAULT_ADMIN_DEV_TUNING.renderPasses,
          ...(data.devTuning.renderPasses || {}),
        },
        textureBudgets: {
          ...DEFAULT_ADMIN_DEV_TUNING.textureBudgets,
          ...(data.devTuning.textureBudgets || {}),
        },
        netcode: { ...DEFAULT_ADMIN_DEV_TUNING.netcode, ...(data.devTuning.netcode || {}) },
        serverRoomLimits: {
          ...DEFAULT_ADMIN_DEV_TUNING.serverRoomLimits,
          ...(data.devTuning.serverRoomLimits || {}),
        },
        telemetry: {
          ...DEFAULT_ADMIN_DEV_TUNING.telemetry,
          ...(data.devTuning.telemetry || {}),
        },
      }
    : DEFAULT_ADMIN_DEV_TUNING;
  useDisplayConfigStore.getState().setAdminConfig(devTuning);
  return {
    ruleset: activeRs,
    rulesets,
    units: hydrateUnitMapDefaults(data.units || {}),
    resources: data.resources || {},
    aiPresets: Array.isArray(data.aiPresets) ? data.aiPresets : [],
    gameModes: Array.isArray(data.gameModes) ? data.gameModes : [],
    devTuning,
  };
}

export async function adminPatchSPADevTuning(
  patch: AdminDevTuningPatch
): Promise<{ success: boolean; devTuning: AdminDevTuningConfig }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/config`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(patch),
  });
  if (!res.ok) {
    let field: string | undefined;
    let message = 'Failed to update Admin Dev Tuning config';
    try {
      const rawText = (await res.text()).trim();
      if (rawText) {
        let parsed: { error?: string; field?: string; message?: string } | null = null;
        try {
          const candidate = JSON.parse(rawText);
          if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
            parsed = candidate as { error?: string; field?: string; message?: string };
          }
        } catch {
          parsed = null;
        }
        if (parsed) {
          if (typeof parsed.field === 'string' && parsed.field) {
            field = parsed.field;
          }
          const detail =
            (typeof parsed.message === 'string' && parsed.message.trim()) ||
            (typeof parsed.error === 'string' && parsed.error.trim()) ||
            '';
          if (detail) {
            message = field ? `${field}: ${detail}` : detail;
          } else {
            message = `${message} (HTTP ${res.status})`;
          }
        } else {
          const contentType = (res.headers.get('content-type') || '').toLowerCase();
          const looksLikeHtml =
            contentType.includes('text/html') ||
            /^<!doctype\s+html/i.test(rawText) ||
            /^<html[\s>]/i.test(rawText) ||
            /<\/html>/i.test(rawText);
          if (looksLikeHtml) {
            message = `${message} (HTTP ${res.status})`;
          } else {
            const normalized = rawText.replace(/\s+/g, ' ');
            message =
              normalized.length > 240 ? `${normalized.slice(0, 237)}...` : normalized;
          }
        }
      } else {
        message = `${message} (HTTP ${res.status})`;
      }
    } catch {
      message = `${message} (HTTP ${res.status})`;
    }
    const err = new Error(message) as SPADevTuningPatchError;
    err.field = field;
    throw err;
  }
  const payload = (await res.json()) as {
    success: boolean;
    devTuning: AdminDevTuningConfig;
  };
  invalidateSPAConfigCache();
  if (payload.devTuning) {
    useDisplayConfigStore.getState().setAdminConfig(payload.devTuning);
    useGraphicsConfigStore
      .getState()
      .setDevNetBounds(
        payload.devTuning.netcode.minRenderDelayMs,
        payload.devTuning.netcode.maxRenderDelayMs
      );
  }
  return payload;
}

export async function adminListSPARulesets(
  scopeQuery?: ContentScopeQuery
): Promise<SPARuleset[]> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to load Arena rulesets'));
  }
  const data = (await res.json()) as { rulesets?: SPARuleset[] };
  return Array.isArray(data.rulesets) ? data.rulesets.map(hydrateRulesetDefaults) : [];
}

export async function adminUpdateSPARuleset(
  ruleset: SPARuleset,
  activate = false,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; ruleset: SPARuleset; rulesets?: SPARuleset[] }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset${qs ? `?${qs}` : ''}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ ruleset, activate }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to update Arena ruleset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; ruleset: SPARuleset; rulesets?: SPARuleset[] };
}

export async function adminCloneSPARulesetDraft(
  rulesetId: number
): Promise<{ success: boolean; ruleset: SPARuleset }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset/clone-draft`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ rulesetId }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to clone ruleset to draft'));
  }
  const data = (await res.json()) as { success: boolean; ruleset: SPARuleset };
  return { ...data, ruleset: hydrateRulesetDefaults(data.ruleset) };
}

export async function adminSetSPARulesetSandbox(
  rulesetId: number,
  isSandboxActive: boolean
): Promise<{ success: boolean; rulesetId: number; isSandboxActive: boolean }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset/sandbox`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ rulesetId, isSandboxActive }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to toggle ruleset sandbox state'));
  }
  return (await res.json()) as { success: boolean; rulesetId: number; isSandboxActive: boolean };
}

export async function adminPublishSPARuleset(
  rulesetId: number
): Promise<{ success: boolean; ruleset: SPARuleset; rulesets?: SPARuleset[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset/publish`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ rulesetId }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to publish ruleset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; ruleset: SPARuleset; rulesets?: SPARuleset[] };
}

export async function adminDeactivateSPARuleset(
  rulesetId: number
): Promise<{ success: boolean; rulesets?: SPARuleset[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset/deactivate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ rulesetId }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to deactivate ruleset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; rulesets?: SPARuleset[] };
}

export async function adminActivateSPARuleset(
  rulesetId: number
): Promise<{ success: boolean; ruleset: SPARuleset; rulesets: SPARuleset[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/ruleset/activate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ rulesetId }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to activate Arena ruleset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; ruleset: SPARuleset; rulesets: SPARuleset[] };
}

export async function adminDeleteSPARuleset(
  rulesetId: number
): Promise<{ success: boolean; rulesets: SPARuleset[] }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/ruleset?id=${encodeURIComponent(rulesetId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to delete Arena ruleset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; rulesets: SPARuleset[] };
}

export async function adminSaveSPAAIPreset(
  preset: SPAAIPreset
): Promise<{ success: boolean; preset: SPAAIPreset; aiPresets: SPAAIPreset[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/preset`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ preset }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to save AI/Starter preset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; preset: SPAAIPreset; aiPresets: SPAAIPreset[] };
}

export async function adminDeleteSPAAIPreset(
  presetKey: string
): Promise<{ success: boolean; aiPresets: SPAAIPreset[] }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/preset?presetKey=${encodeURIComponent(presetKey)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to delete AI/Starter preset'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; aiPresets: SPAAIPreset[] };
}

export async function adminUpdateSPAResource(
  resource: SPAResource
): Promise<{ success: boolean; resource: SPAResource; resources?: Record<string, SPAResource> }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/resource`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ resource }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to save Arena resource'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as {
    success: boolean;
    resource: SPAResource;
    resources?: Record<string, SPAResource>;
  };
}

export async function adminDeleteSPAResource(
  resourceKey: string
): Promise<{ success: boolean; resources?: Record<string, SPAResource> }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/resource?resourceKey=${encodeURIComponent(resourceKey)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to delete Arena resource'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; resources?: Record<string, SPAResource> };
}

export async function adminListSPAGameModes(
  scopeQuery?: ContentScopeQuery
): Promise<SPAGameMode[]> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/mode${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to load Arena game modes'));
  }
  const data = (await res.json()) as { gameModes?: SPAGameMode[] };
  return Array.isArray(data.gameModes) ? data.gameModes : [];
}

export async function adminSaveSPAGameMode(
  mode: SPAGameMode,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; mode: SPAGameMode }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/mode${qs ? `?${qs}` : ''}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ mode }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to save Arena game mode'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; mode: SPAGameMode };
}

export async function adminCloneSPAGameModeDraft(
  modeKey: string
): Promise<{ success: boolean; mode: SPAGameMode }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/mode/clone-draft`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ modeKey }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to clone game mode to draft'));
  }
  return (await res.json()) as { success: boolean; mode: SPAGameMode };
}

export async function adminSetSPAGameModeSandbox(
  modeKey: string,
  isSandboxActive: boolean
): Promise<{ success: boolean; modeKey: string; isSandboxActive: boolean }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/mode/sandbox`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ modeKey, isSandboxActive }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to toggle game mode sandbox state'));
  }
  return (await res.json()) as { success: boolean; modeKey: string; isSandboxActive: boolean };
}

export async function adminPublishSPAGameMode(
  modeKey: string
): Promise<{ success: boolean; mode: SPAGameMode }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/mode/publish`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ modeKey }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to publish game mode'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; mode: SPAGameMode };
}

export async function adminDeactivateSPAGameMode(
  modeKey: string
): Promise<{ success: boolean; modeKey: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/mode/deactivate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ modeKey }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to deactivate game mode'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; modeKey: string };
}

export async function adminDeleteSPAGameMode(modeKey: string): Promise<{ success: boolean }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/mode?modeKey=${encodeURIComponent(modeKey)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to delete Arena game mode'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean };
}

export async function adminListSPAUnits(
  scopeQuery?: ContentScopeQuery
): Promise<Record<string, SPAUnitConfig>> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/unit${qs ? `?${qs}` : ''}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to load Arena units'));
  }
  const data = (await res.json()) as { units?: Record<string, SPAUnitConfig> };
  return hydrateUnitMapDefaults(data.units || {});
}

export async function adminSaveSPAUnit(
  unit: SPAUnitConfig,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; unit: SPAUnitConfig }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString();
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/unit${qs ? `?${qs}` : ''}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ unit }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to save Arena unit'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; unit: SPAUnitConfig };
}

export async function adminCloneSPAUnitDraft(
  unitClass: string
): Promise<{ success: boolean; unit: SPAUnitConfig }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/unit/clone-draft`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ unitClass }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to clone unit to draft'));
  }
  return (await res.json()) as { success: boolean; unit: SPAUnitConfig };
}

export async function adminSetSPAUnitSandbox(
  unitClass: string,
  isSandboxActive: boolean
): Promise<{ success: boolean; unitClass: string; isSandboxActive: boolean }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/unit/sandbox`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ unitClass, isSandboxActive }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to toggle unit sandbox state'));
  }
  return (await res.json()) as { success: boolean; unitClass: string; isSandboxActive: boolean };
}

export async function adminPublishSPAUnit(
  unitClass: string
): Promise<{ success: boolean; unit: SPAUnitConfig }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/unit/publish`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ unitClass }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to publish unit'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; unit: SPAUnitConfig };
}

export async function adminDeactivateSPAUnit(
  unitClass: string
): Promise<{ success: boolean; unitClass: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/unit/deactivate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ unitClass }),
  });
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to deactivate unit'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean; unitClass: string };
}

export async function adminDeleteSPAUnit(unitClass: string): Promise<{ success: boolean }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/unit?unitClass=${encodeURIComponent(unitClass)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await readHttpError(res, 'Failed to remove Arena unit'));
  }
  invalidateSPAConfigCache();
  return (await res.json()) as { success: boolean };
}
