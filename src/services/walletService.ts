// src/services/walletService.ts
// Space Pirate's Arena Authentication & Player Session Service
import { getApiBaseUrl } from '../config';

export type PlayerRole = 'player' | 'dev_tester' | 'house_admin' | 'super_admin';

export function normalizePlayerRole(raw: unknown): PlayerRole {
  if (raw === 'super_admin' || raw === 'house_admin' || raw === 'dev_tester') {
    return raw;
  }
  return 'player';
}

export function isHouseAdminRole(role: PlayerRole | string | undefined): boolean {
  return role === 'house_admin' || role === 'super_admin';
}

export function isSuperAdminRole(role: PlayerRole | string | undefined): boolean {
  return role === 'super_admin';
}

export function canCreateMapsRole(role: PlayerRole | string | undefined): boolean {
  return role === 'dev_tester' || role === 'house_admin' || role === 'super_admin';
}

export interface PlayerSession {
  id: number;
  username: string;
  role: PlayerRole;
  token?: string;
}

export interface AuthResponse {
  success: boolean;
  message?: string;
  playerId?: number;
  username?: string;
  role?: PlayerRole;
  token?: string;
}

export interface PlayerProfile {
  playerId: number;
  username: string;
  role: PlayerRole;
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  online?: boolean;
  currentRoomId?: string;
  currentPhase?: string;
}

const AUTH_TOKEN_STORAGE_KEY = 'spacetactics_auth_token';
const LEGACY_USER_STORAGE_KEY = 'spacetactics_user';

let activeAuthToken: string | null = null;

export function setAuthToken(token: string | null | undefined): void {
  activeAuthToken = token && token.trim() ? token.trim() : null;
}

// Store ONLY the server-signed Bearer token in localStorage — never store or trust client-side role.
export function persistAuthToken(token: string | null | undefined): void {
  const cleaned = token && token.trim() ? token.trim() : null;
  activeAuthToken = cleaned;
  try {
    localStorage.removeItem(LEGACY_USER_STORAGE_KEY);
    if (cleaned) {
      localStorage.setItem(AUTH_TOKEN_STORAGE_KEY, cleaned);
    } else {
      localStorage.removeItem(AUTH_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearAuthToken(): void {
  persistAuthToken(null);
}

export function getAuthToken(): string | null {
  if (activeAuthToken) return activeAuthToken;
  try {
    const storedTok = localStorage.getItem(AUTH_TOKEN_STORAGE_KEY);
    if (storedTok && storedTok.trim()) {
      activeAuthToken = storedTok.trim();
      return activeAuthToken;
    }
    // One-time seamless migration from legacy spacetactics_user object (strips stored role)
    const raw = localStorage.getItem(LEGACY_USER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.token === 'string' && parsed.token.trim()) {
        persistAuthToken(parsed.token);
        return activeAuthToken;
      }
      localStorage.removeItem(LEGACY_USER_STORAGE_KEY);
    }
  } catch {
    // ignore storage read errors
  }
  return null;
}

export function getAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra || {}) };
  const token = getAuthToken();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export async function loginPlayer(username: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    throw new Error(`Login request failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as AuthResponse;
  if (data.success && data.token) {
    setAuthToken(data.token);
  }
  return data;
}

export async function registerPlayer(username: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    throw new Error(`Registration request failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as AuthResponse;
  if (data.success && data.token) {
    setAuthToken(data.token);
  }
  return data;
}

export async function fetchCurrentPlayer(): Promise<PlayerProfile> {
  const res = await fetch(`${getApiBaseUrl()}/api/me`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const err = new Error(text.trim() || `Failed to verify session (HTTP ${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as PlayerProfile;
}

export async function adminListPlayers(): Promise<PlayerProfile[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/players`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text.trim() || `Failed to list players (HTTP ${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as PlayerProfile[]) : [];
}

export async function adminUpdatePlayer(
  playerId: number,
  updates: { role?: Exclude<PlayerRole, 'super_admin'>; isActive?: boolean }
): Promise<PlayerProfile> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/players/update`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ playerId, ...updates }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text.trim() || `Failed to update account (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { success?: boolean; player?: PlayerProfile };
  if (!data?.player) {
    throw new Error('Server did not return updated player profile');
  }
  return data.player;
}
