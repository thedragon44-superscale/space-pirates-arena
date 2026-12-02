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

export async function adminFetchCampaignSnapshot(): Promise<CampaignAdminSnapshot> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/snapshot`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to load campaign builder snapshot'));
  const data = (await res.json()) as CampaignAdminSnapshot;
  return {
    campaigns: Array.isArray(data.campaigns) ? data.campaigns : [],
    characters: Array.isArray(data.characters) ? data.characters : [],
    cutscenes: Array.isArray(data.cutscenes) ? data.cutscenes : [],
    barks: Array.isArray(data.barks) ? data.barks : [],
  };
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

export async function adminUploadCampaignMedia(req: {
  kind: 'portrait' | 'audio';
  subdir: string;
  filename: string;
  dataBase64: string;
}): Promise<{ success: boolean; path: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/campaign/media`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(req),
  });
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to upload studio media'));
  return await res.json();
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
  return await res.json();
}

export async function adminDeleteCharacter(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/character?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete character'));
  return await res.json();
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
  return await res.json();
}

export async function adminDeleteExpression(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/expression?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete expression'));
  return await res.json();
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
  return await res.json();
}

export async function adminDeleteCutscene(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/cutscene?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete cutscene'));
  return await res.json();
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
  return await res.json();
}

export async function adminDeleteTelemetryBark(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/bark?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete telemetry bark'));
  return await res.json();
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
  return await res.json();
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
  return await res.json();
}

export async function adminDeleteMission(
  id: number
): Promise<{ success: boolean; snapshot: CampaignAdminSnapshot }> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/admin/campaign/mission?id=${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminErr(res, 'Failed to delete mission'));
  return await res.json();
}
