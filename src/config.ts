// src/config.ts
// Runtime-configurable server endpoints with build-time Vite .env fallbacks.
// Admin/dev builds can switch between the Live Server, Raspberry Pi, local dev,
// or any custom LAN/WAN backend URL without recompiling.
// Player-only builds (__ENABLE_ADMIN_TOOLS__ === false) are locked strictly to
// https://spa.streetcode101.com.

const STORAGE_KEY = 'spa_server_api_base_url';

// Detect public HTTPS browser deployment (not Tauri desktop) so browser Admin Releases
// always target same-origin HTTPS (preventing Mixed Content to http://streetcode101.local:8080)
// and hide LAN server endpoint presets on the public web login screen.
const IS_TAURI_RUNTIME =
  typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const IS_PUBLIC_HTTPS_BROWSER =
  typeof window !== 'undefined' &&
  !IS_TAURI_RUNTIME &&
  window.location.protocol === 'https:';

export const PLAYER_LOCKED_API_BASE_URL = IS_PUBLIC_HTTPS_BROWSER
  ? window.location.origin.replace(/\/+$/, '')
  : 'https://spa.streetcode101.com';

export const IS_SERVER_ENDPOINT_LOCKED = !__ENABLE_ADMIN_TOOLS__ || IS_PUBLIC_HTTPS_BROWSER;

export const DEFAULT_SERVER_HOST = !IS_SERVER_ENDPOINT_LOCKED
  ? (import.meta.env.VITE_SERVER_HOST as string | undefined) || 'streetcode101.local'
  : 'spa.streetcode101.com';
export const DEFAULT_SERVER_PORT = !IS_SERVER_ENDPOINT_LOCKED
  ? (import.meta.env.VITE_SERVER_PORT as string | undefined) || '8080'
  : '443';

export const DEFAULT_API_BASE_URL = !IS_SERVER_ENDPOINT_LOCKED
  ? normalizeApiBaseUrl(
      (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
        `http://${DEFAULT_SERVER_HOST}:${DEFAULT_SERVER_PORT}`
    )
  : PLAYER_LOCKED_API_BASE_URL;

const EXPLICIT_DEFAULT_WS_BASE_URL = !IS_SERVER_ENDPOINT_LOCKED
  ? (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.replace(/\/+$/, '')
  : undefined;

export interface ServerPreset {
  id: string;
  label: string;
  apiBaseUrl: string;
  description: string;
}

const LIVE_SERVER_PRESET: ServerPreset = {
  id: 'live',
  label: 'Live Server',
  apiBaseUrl: PLAYER_LOCKED_API_BASE_URL,
  description: 'Official public host (spa.streetcode101.com)',
};

export const SERVER_PRESETS: readonly ServerPreset[] = !IS_SERVER_ENDPOINT_LOCKED
  ? ([
      LIVE_SERVER_PRESET,
      {
        id: 'pi',
        label: 'Raspberry Pi',
        apiBaseUrl: 'http://streetcode101.local:8080',
        description: 'Pi 5 LAN host (streetcode101.local:8080)',
      },
      {
        id: 'local',
        label: 'Local Dev',
        apiBaseUrl: 'http://127.0.0.1:8080',
        description: 'Local machine backend (127.0.0.1:8080)',
      },
    ] as const)
  : ([LIVE_SERVER_PRESET] as const);

const listeners = new Set<() => void>();

export function normalizeApiBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^wss?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^ws/i, 'http');
  }
  return `http://${trimmed}`;
}

export function deriveWsBaseUrl(apiBaseUrl: string): string {
  const normalized = normalizeApiBaseUrl(apiBaseUrl);
  if (/^https:\/\//i.test(normalized)) {
    return normalized.replace(/^https:\/\//i, 'wss://');
  }
  if (/^http:\/\//i.test(normalized)) {
    return normalized.replace(/^http:\/\//i, 'ws://');
  }
  return `ws://${normalized}`;
}

function readStoredOverride(): string | null {
  if (IS_SERVER_ENDPOINT_LOCKED) return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const norm = normalizeApiBaseUrl(raw);
    return norm || null;
  } catch {
    return null;
  }
}

export function hasCustomServerUrl(): boolean {
  if (IS_SERVER_ENDPOINT_LOCKED) return false;
  return readStoredOverride() !== null;
}

export function getApiBaseUrl(): string {
  if (IS_SERVER_ENDPOINT_LOCKED) return PLAYER_LOCKED_API_BASE_URL;
  return readStoredOverride() || DEFAULT_API_BASE_URL;
}

export function getWsBaseUrl(): string {
  if (IS_SERVER_ENDPOINT_LOCKED) {
    return deriveWsBaseUrl(PLAYER_LOCKED_API_BASE_URL);
  }
  const override = readStoredOverride();
  if (override) {
    return deriveWsBaseUrl(override);
  }
  if (EXPLICIT_DEFAULT_WS_BASE_URL) {
    return EXPLICIT_DEFAULT_WS_BASE_URL;
  }
  return deriveWsBaseUrl(DEFAULT_API_BASE_URL);
}

export function setConfiguredServerUrl(rawInput: string): string {
  if (IS_SERVER_ENDPOINT_LOCKED) {
    return PLAYER_LOCKED_API_BASE_URL;
  }
  const normalized = normalizeApiBaseUrl(rawInput);
  if (!normalized) {
    throw new Error('Server URL cannot be empty');
  }
  // Basic structural validation
  try {
    const parsed = new URL(normalized);
    if (!parsed.hostname) {
      throw new Error('Missing hostname');
    }
  } catch {
    throw new Error('Invalid server URL (example: https://spa.streetcode101.com)');
  }

  try {
    localStorage.setItem(STORAGE_KEY, normalized);
  } catch {
    // Ignore storage write errors in restricted webviews
  }
  listeners.forEach((fn) => fn());
  return normalized;
}

export function resetConfiguredServerUrl(): string {
  if (IS_SERVER_ENDPOINT_LOCKED) {
    return PLAYER_LOCKED_API_BASE_URL;
  }
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
  listeners.forEach((fn) => fn());
  return DEFAULT_API_BASE_URL;
}

export function subscribeServerConfig(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
