// src/utils/mediaUrl.ts
// Resolves narrative media paths consistently across browser, Vite dev, and Tauri desktop builds.
// Paths served by the Go backend (/assets/narrative/...) are resolved against getApiBaseUrl();
// bundled public assets (/portraits/..., /audio/...) and absolute URLs are preserved as-is.
import { getApiBaseUrl } from '../config';

export function resolveNarrativeMediaUrl(rawPath?: string | null): string {
  const trimmed = (rawPath || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  if (trimmed.startsWith('/assets/narrative/')) {
    return `${getApiBaseUrl().replace(/\/$/, '')}${trimmed}`;
  }
  return trimmed;
}

export function isMediaUrlPath(rawPath?: string | null): boolean {
  const t = (rawPath || '').trim();
  return t.startsWith('/') || t.startsWith('http://') || t.startsWith('https://');
}

export function withMediaRetryParam(url: string, retryNonce: number): string {
  if (!url || retryNonce <= 0) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}retry=${retryNonce}`;
}
