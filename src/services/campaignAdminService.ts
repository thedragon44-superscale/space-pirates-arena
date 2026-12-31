// src/services/campaignAdminService.ts
// Admin-only Campaign Builder CRUD API client. Tree-shaken out of player builds via __ENABLE_ADMIN_TOOLS__.
import { getApiBaseUrl } from '../config';
import { readHttpError as readAdminErr } from './httpClient';
import {
  Campaign,
  CampaignMission,
  Cutscene,
  NarrativeCharacter,
  NarrativeExpression,
  TelemetryBark,
  normalizeCampaignCharacters,
  normalizeCampaignCutscenes,
  normalizeCampaignList,
} from './campaignService';
import { getAuthHeaders } from './walletService';
import {
  type ContentScopeQuery,
  appendContentScopeParams,
} from '../components/shared/deckUi/LaneScopeBar';

export interface UnpublishedDependency {
  type: 'map' | 'pilot' | 'cutscene';
  id: number;
  label: string;
  authorUsername?: string;
}

export interface PublishMissionResult {
  success: boolean;
  id?: number;
  requiresCascade?: boolean;
  message?: string;
  unpublishedDependencies?: UnpublishedDependency[];
}

export interface CampaignAdminSnapshot {
  campaigns: Campaign[];
  characters: NarrativeCharacter[];
  cutscenes: Cutscene[];
  barks: TelemetryBark[];
}

export interface StudioMediaListing {
  portraits: string[];
  audioFiles: string[];
}

function normalizeAdminSnapshot(data: CampaignAdminSnapshot | null | undefined): CampaignAdminSnapshot {
  return {
    campaigns: normalizeCampaignList(data?.campaigns),
    characters: normalizeCampaignCharacters(data?.characters),
    cutscenes: normalizeCampaignCutscenes(data?.cutscenes),
    barks: Array.isArray(data?.barks) ? data.barks : [],
  };
}

export async function adminFetchCampaignSnapshot(
  scopeQuery?: ContentScopeQuery
): Promise<CampaignAdminSnapshot> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/snapshot${qs}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to load campaign builder snapshot'));
  const data = (await res.json()) as CampaignAdminSnapshot;
  return normalizeAdminSnapshot(data);
}

export async function adminFetchCampaignMedia(): Promise<StudioMediaListing> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/media`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to list studio media assets'));
  const data = (await res.json()) as StudioMediaListing;
  return {
    portraits: Array.isArray(data.portraits) ? data.portraits : [],
    audioFiles: Array.isArray(data.audioFiles) ? data.audioFiles : [],
  };
}

export async function adminSaveCharacter(
  character: Omit<NarrativeCharacter, 'id' | 'expressions'> & { id?: number }
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/character`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(character),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to save character'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminDeleteCharacter(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/character?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete character'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminSaveExpression(
  expr: Omit<NarrativeExpression, 'id'> & { id?: number }
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/expression`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(expr),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to save expression'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminDeleteExpression(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/expression?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete expression'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminSaveCutscene(
  cutscene: Omit<Cutscene, 'id'> & { id?: number },
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/cutscene${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(cutscene),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to save cutscene'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminDeleteCutscene(
  id: number,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const params = appendContentScopeParams(new URLSearchParams({ id: String(id) }), scopeQuery);
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/cutscene?${params.toString()}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete cutscene'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminCloneCutsceneToDraft(
  id: number,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/cutscene/clone-draft${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to clone cutscene to drafts'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminSetCutsceneSandboxActive(
  id: number,
  isSandboxActive: boolean,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/cutscene/sandbox${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id, isSandboxActive }),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to update cutscene sandbox state'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminPublishCutscene(id: number): Promise<{ success: boolean; id: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/cutscene/publish`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to publish cutscene'));
  return (await res.json()) as { success: boolean; id: number };
}

export async function adminDeactivateCutscene(id: number): Promise<{ success: boolean }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/cutscene/deactivate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to deactivate cutscene'));
  return (await res.json()) as { success: boolean };
}

export async function adminSaveTelemetryBark(
  bark: Omit<TelemetryBark, 'id'> & { id?: number }
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/bark`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(bark),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to save telemetry bark'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminDeleteTelemetryBark(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/bark?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete telemetry bark'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminSaveCampaign(
  campaign: Omit<Campaign, 'id' | 'missions'> & { id?: number }
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/campaign`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(campaign),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to save campaign'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminDeleteCampaign(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/campaign?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete campaign'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminSaveMission(
  mission: Omit<CampaignMission, 'id'> & { id?: number },
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/mission${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(mission),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to save mission'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminDeleteMission(
  id: number,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const params = appendContentScopeParams(new URLSearchParams({ id: String(id) }), scopeQuery);
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/mission?${params.toString()}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete mission'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminCloneMissionToDraft(
  id: number,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/mission/clone-draft${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to clone mission to drafts'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminSetMissionSandboxActive(
  id: number,
  isSandboxActive: boolean,
  scopeQuery?: ContentScopeQuery
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const params = appendContentScopeParams(new URLSearchParams(), scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/mission/sandbox${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id, isSandboxActive }),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to update mission sandbox state'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminPublishMission(
  id: number,
  cascade = false
): Promise<PublishMissionResult> {
  const qs = cascade ? '?cascade=true' : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/mission/publish${qs}`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id, cascade }),
  });
  if (res.status === 409) {
    return (await res.json()) as PublishMissionResult;
  }
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to publish mission'));
  return (await res.json()) as PublishMissionResult;
}

export async function adminDeactivateMission(id: number): Promise<{ success: boolean }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/mission/deactivate`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to deactivate mission'));
  return (await res.json()) as { success: boolean };
}

// ============================================================================
// NARRATIVE MEDIA REGISTRY (/api/admin/narrative/assets/*)
// ============================================================================

export type NarrativeAssetCategory = 'portrait' | 'backdrop' | 'voice' | 'music' | 'sfx';

export interface NarrativeAsset {
  id: number;
  category: NarrativeAssetCategory;
  label: string;
  slug: string;
  filePath: string;
  thumbnailPath?: string;
  mimeType: string;
  fileSizeBytes: number;
  durationMs: number | null;
  tags: string[];
  authorId?: number | null;
  authorUsername?: string;
  isPublished?: boolean;
  isSandboxActive?: boolean;
  baseId?: number | null;
  createdAt: string;
}

export interface NarrativeAssetReference {
  table: string;
  id: number;
  label: string;
}

export interface DeleteNarrativeAssetResult {
  success?: boolean;
  id?: number;
  conflict?: boolean;
  message?: string;
  references?: NarrativeAssetReference[];
}

export async function adminListNarrativeAssets(
  category?: NarrativeAssetCategory | 'all',
  q?: string,
  scopeQuery?: ContentScopeQuery
): Promise<NarrativeAsset[]> {
  const params = new URLSearchParams();
  if (category && category !== 'all') params.set('category', category);
  if (q && q.trim()) params.set('q', q.trim());
  appendContentScopeParams(params, scopeQuery);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/narrative/assets${qs}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to list narrative assets'));
  const data = (await res.json()) as { assets?: NarrativeAsset[] };
  return Array.isArray(data.assets) ? data.assets : [];
}

export async function adminCloneNarrativeAssetToDraft(id: number): Promise<NarrativeAsset> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/narrative/assets/${encodeURIComponent(id)}/clone-draft`,
    { method: 'POST', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to clone media asset to drafts'));
  const data = (await res.json()) as { asset: NarrativeAsset };
  return data.asset;
}

export async function adminSetNarrativeAssetSandboxActive(
  id: number,
  isSandboxActive: boolean
): Promise<{ success: boolean }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/narrative/assets/${encodeURIComponent(id)}/sandbox`,
    {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ isSandboxActive }),
    }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to update asset sandbox state'));
  return (await res.json()) as { success: boolean };
}

export async function adminPublishNarrativeAsset(id: number): Promise<{ success: boolean; id: number }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/narrative/assets/${encodeURIComponent(id)}/publish`,
    { method: 'POST', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to publish narrative asset'));
  return (await res.json()) as { success: boolean; id: number };
}

export async function adminDeactivateNarrativeAsset(id: number): Promise<{ success: boolean }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/narrative/assets/${encodeURIComponent(id)}/deactivate`,
    { method: 'POST', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to deactivate narrative asset'));
  return (await res.json()) as { success: boolean };
}

async function probeAudioDurationMs(file: File): Promise<number | null> {
  if (!file.type.startsWith('audio/') && !/\.(ogg|opus|wav|mp3)$/i.test(file.name)) {
    return null;
  }
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    try {
      const buf = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      const ms = Math.round(decoded.duration * 1000);
      return ms > 0 ? ms : null;
    } finally {
      await ctx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

export async function adminUploadNarrativeAsset(opts: {
  file: File;
  thumbnail?: File;
  category: NarrativeAssetCategory;
  label?: string;
  tags?: string[];
  scope?: 'live' | 'drafts';
  isSandboxActive?: boolean;
  onProgress?: (pct: number) => void;
}): Promise<NarrativeAsset> {
  const form = new FormData();
  form.append('file', opts.file);
  if (opts.thumbnail) {
    form.append('thumbnail', opts.thumbnail);
  }
  form.append('category', opts.category);
  if (opts.label && opts.label.trim()) {
    form.append('label', opts.label.trim());
  }
  if (opts.tags && opts.tags.length > 0) {
    form.append('tags', JSON.stringify(opts.tags));
  }
  if (opts.scope) {
    form.append('scope', opts.scope);
  }
  if (typeof opts.isSandboxActive === 'boolean') {
    form.append('isSandboxActive', String(opts.isSandboxActive));
  }
  if (opts.category === 'voice' || opts.category === 'music' || opts.category === 'sfx') {
    const probed = await probeAudioDurationMs(opts.file);
    if (probed) {
      form.append('durationMs', String(probed));
    }
  }

  return await new Promise<NarrativeAsset>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${getApiBaseUrl()}/api/admin/narrative/assets/upload`);

    const authHeaders = getAuthHeaders();
    for (const [k, v] of Object.entries(authHeaders)) {
      xhr.setRequestHeader(k, v);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && opts.onProgress) {
        opts.onProgress(Math.min(100, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText) as NarrativeAsset);
        } catch {
          reject(new Error('Invalid JSON response from asset upload'));
        }
      } else {
        reject(new Error(xhr.responseText.trim() || `Upload failed (HTTP ${xhr.status})`));
      }
    };
    xhr.onerror = () => reject(new Error('Network error while uploading narrative asset'));
    xhr.send(form);
  });
}

export async function adminDeleteNarrativeAsset(
  id: number,
  force = false
): Promise<DeleteNarrativeAssetResult> {
  const qs = force ? '?force=true' : '';
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/narrative/assets/${encodeURIComponent(id)}${qs}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (res.status === 409) {
    return (await res.json()) as DeleteNarrativeAssetResult;
  }
  if (!res.ok) {
    throw new Error(await readAdminErr(res, 'Failed to delete narrative asset'));
  }
  return (await res.json()) as DeleteNarrativeAssetResult;
}

export async function adminPutSfxBinding(opts: {
  cueKey: string;
  assetId: number;
  gain?: number;
  pitchJitter?: number;
}): Promise<{ cueKey: string; assetId: number; filePath: string; gain: number; pitchJitter: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/arena/sp/sfx-binding`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(opts),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to assign SFX cue binding'));
  return (await res.json()) as {
    cueKey: string;
    assetId: number;
    filePath: string;
    gain: number;
    pitchJitter: number;
  };
}

export async function adminDeleteSfxBinding(cueKey: string): Promise<void> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/arena/sp/sfx-binding?cueKey=${encodeURIComponent(cueKey)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to clear SFX cue binding'));
}

