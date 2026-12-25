// src/services/campaignAdminService.ts
// Admin-only Campaign Builder CRUD API client. Tree-shaken out of player builds via __ENABLE_ADMIN_TOOLS__.
import { getApiBaseUrl } from '../config';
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

async function readAdminErr(res: Response, fallback: string): Promise<string> {
  try {
    const text = await res.text();
    return text.trim() || `${fallback} (HTTP ${res.status})`;
  } catch {
    return `${fallback} (HTTP ${res.status})`;
  }
}

function normalizeAdminSnapshot(data: CampaignAdminSnapshot | null | undefined): CampaignAdminSnapshot {
  return {
    campaigns: normalizeCampaignList(data?.campaigns),
    characters: normalizeCampaignCharacters(data?.characters),
    cutscenes: normalizeCampaignCutscenes(data?.cutscenes),
    barks: Array.isArray(data?.barks) ? data.barks : [],
  };
}

export async function adminFetchCampaignSnapshot(): Promise<CampaignAdminSnapshot> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/snapshot`, {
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
  cutscene: Omit<Cutscene, 'id'> & { id?: number }
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/cutscene`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(cutscene),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to save cutscene'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminDeleteCutscene(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/cutscene?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete cutscene'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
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
  mission: Omit<CampaignMission, 'id'> & { id?: number }
): Promise<{ success: boolean; id: number; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/mission`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(mission),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to save mission'));
  const data = (await res.json()) as { success: boolean; id: number; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
}

export async function adminDeleteMission(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/mission?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete mission'));
  const data = (await res.json()) as { success: boolean; snapshot: CampaignAdminSnapshot };
  return { ...data, snapshot: normalizeAdminSnapshot(data.snapshot) };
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
  q?: string
): Promise<NarrativeAsset[]> {
  const params = new URLSearchParams();
  if (category && category !== 'all') params.set('category', category);
  if (q && q.trim()) params.set('q', q.trim());
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/admin/narrative/assets${qs}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to list narrative assets'));
  const data = (await res.json()) as { assets?: NarrativeAsset[] };
  return Array.isArray(data.assets) ? data.assets : [];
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

