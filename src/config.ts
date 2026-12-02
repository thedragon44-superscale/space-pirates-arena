// src/config.ts
// Runtime-configurable server endpoints with build-time Vite .env fallbacks.
// Allows a compiled Tauri desktop executable to switch between Raspberry Pi,
// local dev, or any custom LAN/WAN backend URL without recompiling.

const STORAGE_KEY = 'spa_server_api_base_url';

export const DEFAULT_SERVER_HOST =
  (import.meta.env.VITE_SERVER_HOST as string | undefined) || 'streetcode101.local';
export const DEFAULT_SERVER_PORT =
  (import.meta.env.VITE_SERVER_PORT as string | undefined) || '8080';

export const DEFAULT_API_BASE_URL = normalizeApiBaseUrl(
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
    `http://${DEFAULT_SERVER_HOST}:${DEFAULT_SERVER_PORT}`
);

const EXPLICIT_DEFAULT_WS_BASE_URL = (import.meta.env.VITE_WS_BASE_URL as string | undefined)?.replace(
  /\/+$/,
  ''
);

export interface ServerPreset {
  id: string;
  label: string;
  apiBaseUrl: string;
  description: string;
}

export const SERVER_PRESETS: readonly ServerPreset[] = [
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
] as const;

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
  return readStoredOverride() !== null;
}

export function getApiBaseUrl(): string {
  return readStoredOverride() || DEFAULT_API_BASE_URL;
}

export function getWsBaseUrl(): string {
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
    throw new Error('Invalid server URL (example: http://streetcode101.local:8080)');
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
