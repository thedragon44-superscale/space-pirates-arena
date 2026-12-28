// src/services/walletService.ts
// Space Pirate's Arena Authentication & Player Session Service
import { getApiBaseUrl, subscribeServerConfig } from '../config';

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

export function isDevTesterOrAdminRole(role: PlayerRole | string | undefined): boolean {
  return role === 'dev_tester' || role === 'house_admin' || role === 'super_admin';
}

export function isSuperAdminRole(role: PlayerRole | string | undefined): boolean {
  return role === 'super_admin';
}

export function canCreateMapsRole(role: PlayerRole | string | undefined): boolean {
  return role === 'player' || role === 'dev_tester' || role === 'house_admin' || role === 'super_admin';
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
  balanceCents?: number;
}

export interface PlayerProfile {
  playerId: number;
  username: string;
  role: PlayerRole;
  isActive: boolean;
  balanceCents?: number;
  rankId?: number | null;
  rankTitle?: string;
  rankAbbreviation?: string;
  adminNotes?: string;
  passwordUpdatedAt?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
  online?: boolean;
  currentRoomId?: string;
  currentPhase?: string;
}

export interface PasswordSchema {
  length: number;
  includeUppercase: boolean;
  includeLowercase: boolean;
  includeDigits: boolean;
  includeSymbols: boolean;
  excludeAmbiguous: boolean;
  symbols: string;
  prefix: string;
  groupSize: number;
  groupSeparator: string;
  customPattern: string;
  updatedAt?: string;
}

export interface AdminCreatePlayerPayload {
  username: string;
  password?: string;
  generatePassword: boolean;
  schemaOverride?: PasswordSchema;
  role: Exclude<PlayerRole, 'super_admin'>;
  isActive?: boolean;
  rankId?: number | null;
  adminNotes?: string;
}

export interface AdminUpdatePlayerPayload {
  username?: string;
  role?: Exclude<PlayerRole, 'super_admin'>;
  isActive?: boolean;
  rankId?: number; // 0 clears rank, >0 assigns lore_naval_ranks.rank_id
  adminNotes?: string;
}

export interface AdminRotatePasswordPayload {
  playerId: number;
  password?: string;
  generatePassword: boolean;
  schemaOverride?: PasswordSchema;
}

const AUTH_TOKEN_STORAGE_KEY = 'spacetactics_auth_token';
const LEGACY_USER_STORAGE_KEY = 'spacetactics_user';

export const AUTH_EXPIRED_EVENT = 'spa:auth-expired';

const AUTH_EXPIRED_DEBOUNCE_MS = 2500;

let activeAuthToken: string | null = null;
let lastAuthExpiredDispatchMs = 0;

export function setAuthToken(token: string | null | undefined): void {
  activeAuthToken = token && token.trim() ? token.trim() : null;
  if (activeAuthToken) {
    lastAuthExpiredDispatchMs = 0;
  }
}

// Store ONLY the server-signed Bearer token in localStorage — never store or trust client-side role.
export function persistAuthToken(token: string | null | undefined): void {
  const cleaned = token && token.trim() ? token.trim() : null;
  activeAuthToken = cleaned;
  if (cleaned) {
    lastAuthExpiredDispatchMs = 0;
  }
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

/**
 * Emits a debounced global `spa:auth-expired` event whenever an authenticated API request
 * receives HTTP 401 Unauthorized while a session token is currently active.
 */
export function notifyUnauthorizedResponse(
  res: Response | { status?: number } | null | undefined,
  reason?: string
): void {
  if (!res || res.status !== 401) return;
  if (!getAuthToken()) return;
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastAuthExpiredDispatchMs < AUTH_EXPIRED_DEBOUNCE_MS) return;
  lastAuthExpiredDispatchMs = now;
  window.dispatchEvent(
    new CustomEvent(AUTH_EXPIRED_EVENT, {
      detail: { reason: reason || 'Session expired' },
    })
  );
}

function requestHasBearerAuth(input: RequestInfo | URL, init?: RequestInit): boolean {
  const checkHeaders = (headers?: HeadersInit): boolean => {
    if (!headers) return false;
    if (headers instanceof Headers) {
      const val = headers.get('Authorization');
      return Boolean(val && /^Bearer\s+\S+/i.test(val));
    }
    if (Array.isArray(headers)) {
      return headers.some(
        ([k, v]) => k.toLowerCase() === 'authorization' && /^Bearer\s+\S+/i.test(v)
      );
    }
    for (const [k, v] of Object.entries(headers)) {
      if (k.toLowerCase() === 'authorization' && typeof v === 'string' && /^Bearer\s+\S+/i.test(v)) {
        return true;
      }
    }
    return false;
  };

  if (checkHeaders(init?.headers)) return true;
  if (typeof Request !== 'undefined' && input instanceof Request) {
    return checkHeaders(input.headers);
  }
  return false;
}

function isAuthenticatedApiRequest(input: RequestInfo | URL, init?: RequestInit): boolean {
  if (!requestHasBearerAuth(input, init)) return false;
  const rawUrl =
    typeof input === 'string'
      ? input
      : input instanceof URL
      ? input.href
      : typeof Request !== 'undefined' && input instanceof Request
      ? input.url
      : '';
  if (!rawUrl) return false;
  const baseUrl = getApiBaseUrl().replace(/\/$/, '');
  let path = '';
  if (baseUrl && rawUrl.startsWith(baseUrl)) {
    path = rawUrl.slice(baseUrl.length);
  } else if (rawUrl.startsWith('/api/')) {
    path = rawUrl;
  } else {
    return false;
  }
  if (path.startsWith('/api/login') || path.startsWith('/api/register')) return false;
  return true;
}

// Install a lightweight, idempotent fetch observer so any authenticated service receiving 401
// triggers runtime session expiration cleanly without modifying responses.
const AUTH_FETCH_OBSERVER_KEY = '__spaAuthFetchObserverInstalled';
if (
  typeof window !== 'undefined' &&
  typeof window.fetch === 'function' &&
  !(window as unknown as Record<string, unknown>)[AUTH_FETCH_OBSERVER_KEY]
) {
  (window as unknown as Record<string, unknown>)[AUTH_FETCH_OBSERVER_KEY] = true;
  const originalFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const res = await originalFetch(input, init);
    if (res.status === 401 && isAuthenticatedApiRequest(input, init)) {
      notifyUnauthorizedResponse(res);
    }
    return res;
  };
}

export function clearAuthToken(): void {
  persistAuthToken(null);
}

// Immediately wipe stored auth token whenever the active server origin changes
// so background pollers never leak a Bearer token to a different/plaintext host.
let lastAuthApiBaseUrl = getApiBaseUrl();
subscribeServerConfig(() => {
  const nextUrl = getApiBaseUrl();
  if (nextUrl !== lastAuthApiBaseUrl) {
    lastAuthApiBaseUrl = nextUrl;
    clearAuthToken();
  }
});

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

async function buildAuthHttpError(res: Response, fallbackPrefix: string): Promise<Error & { status?: number }> {
  let detail = '';
  try {
    const raw = (await res.text()).trim();
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { message?: unknown; error?: unknown };
        if (typeof parsed?.message === 'string' && parsed.message.trim()) {
          detail = parsed.message.trim();
        } else if (typeof parsed?.error === 'string' && parsed.error.trim()) {
          detail = parsed.error.trim();
        } else {
          detail = raw;
        }
      } catch {
        detail = raw;
      }
    }
  } catch {
    // ignore body read errors
  }
  const err = new Error(detail || `${fallbackPrefix} (HTTP ${res.status})`) as Error & {
    status?: number;
  };
  err.status = res.status;
  return err;
}

export async function loginPlayer(username: string, password: string): Promise<AuthResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  if (!res.ok) {
    throw await buildAuthHttpError(res, 'Login request failed');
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
    throw await buildAuthHttpError(res, 'Registration request failed');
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
    notifyUnauthorizedResponse(res);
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
    notifyUnauthorizedResponse(res);
    const text = await res.text().catch(() => '');
    throw new Error(text.trim() || `Failed to list players (HTTP ${res.status})`);
  }
  const data = await res.json();
  return Array.isArray(data) ? (data as PlayerProfile[]) : [];
}

export async function adminUpdatePlayer(
  playerId: number,
  updates: AdminUpdatePlayerPayload
): Promise<PlayerProfile> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/players/update`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ playerId, ...updates }),
  });
  if (!res.ok) {
    notifyUnauthorizedResponse(res);
    const text = await res.text().catch(() => '');
    throw new Error(text.trim() || `Failed to update account (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { success?: boolean; player?: PlayerProfile };
  if (!data?.player) {
    throw new Error('Server did not return updated player profile');
  }
  return data.player;
}

export async function adminCreatePlayer(
  payload: AdminCreatePlayerPayload
): Promise<{ player: PlayerProfile; generatedPassword?: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/players/create`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    notifyUnauthorizedResponse(res);
    const text = await res.text().catch(() => '');
    throw new Error(text.trim() || `Failed to mint account (HTTP ${res.status})`);
  }
  const data = (await res.json()) as {
    success?: boolean;
    player?: PlayerProfile;
    generatedPassword?: string;
  };
  if (!data?.player) {
    throw new Error('Server did not return created player profile');
  }
  return { player: data.player, generatedPassword: data.generatedPassword };
}

export async function adminRotatePlayerPassword(
  payload: AdminRotatePasswordPayload
): Promise<{
  player: PlayerProfile;
  generatedPassword?: string;
  refreshedToken?: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/players/password`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    notifyUnauthorizedResponse(res);
    const text = await res.text().catch(() => '');
    throw new Error(text.trim() || `Failed to rotate password (HTTP ${res.status})`);
  }
  const data = (await res.json()) as {
    success?: boolean;
    player?: PlayerProfile;
    generatedPassword?: string;
    refreshedToken?: string;
  };
  if (!data?.player) {
    throw new Error('Server did not return updated player profile');
  }
  return {
    player: data.player,
    generatedPassword: data.generatedPassword,
    refreshedToken: data.refreshedToken,
  };
}

export async function adminFetchPasswordSchema(): Promise<{
  schema: PasswordSchema;
  sample: string;
}> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/password-schema`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    notifyUnauthorizedResponse(res);
    const text = await res.text().catch(() => '');
    throw new Error(text.trim() || `Failed to load password schema (HTTP ${res.status})`);
  }
  return (await res.json()) as { schema: PasswordSchema; sample: string };
}

export async function adminSavePasswordSchema(
  schema: PasswordSchema
): Promise<{ schema: PasswordSchema; sample: string }> {
  const res = await fetch(`${getApiBaseUrl()}/api/admin/password-schema`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(schema),
  });
  if (!res.ok) {
    notifyUnauthorizedResponse(res);
    const text = await res.text().catch(() => '');
    throw new Error(text.trim() || `Failed to save password schema (HTTP ${res.status})`);
  }
  return (await res.json()) as { schema: PasswordSchema; sample: string };
}
