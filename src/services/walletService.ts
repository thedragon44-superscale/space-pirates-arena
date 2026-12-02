// src/services/walletService.ts
// Space Pirate's Arena Authentication & Player Session Service
import { getApiBaseUrl } from '../config';

export type PlayerRole = 'player' | 'house_admin';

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
}

let activeAuthToken: string | null = null;

export function setAuthToken(token: string | null | undefined): void {
  activeAuthToken = token && token.trim() ? token.trim() : null;
}

export function getAuthToken(): string | null {
  if (activeAuthToken) return activeAuthToken;
  try {
    const raw = localStorage.getItem('spacetactics_user');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (typeof parsed?.token === 'string' && parsed.token.trim()) {
        activeAuthToken = parsed.token.trim();
        return activeAuthToken;
      }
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
