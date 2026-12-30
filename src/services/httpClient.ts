// src/services/httpClient.ts
// Shared zero-dependency HTTP transport & error-decoding utilities for all frontend API services.

export const DEFAULT_MUTATION_TIMEOUT_MS = 15_000;
export const SPA_CACHE_TTL_MS = 5 * 60 * 1000;

export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_MUTATION_TIMEOUT_MS,
  timeoutMessage = 'Request timed out — server did not respond in time. Please retry.'
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError' && !externalSignal?.aborted) {
      throw new Error(timeoutMessage);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  }
}

export async function readHttpError(res: Response, fallback: string): Promise<string> {
  const status = res.status;
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  let text = '';
  try {
    text = (await res.text()).trim();
  } catch {
    return `${fallback} (HTTP ${status})`;
  }

  const looksLikeHtml =
    contentType.includes('text/html') ||
    /^<!doctype\s+html/i.test(text) ||
    /^<html[\s>]/i.test(text) ||
    /<\/html>/i.test(text);

  if (looksLikeHtml || !text) {
    if (status === 408) {
      return `${fallback}: Request timed out (HTTP 408). Please try again.`;
    }
    if (status === 502) {
      return `${fallback}: Bad gateway (HTTP 502). The server may be restarting.`;
    }
    if (status === 503) {
      return `${fallback}: Service temporarily unavailable (HTTP 503).`;
    }
    if (status === 504) {
      return `${fallback}: Gateway timed out (HTTP 504). Please try again.`;
    }
    if (status >= 520 && status <= 524) {
      return `${fallback}: Server timed out behind proxy (Cloudflare HTTP ${status}). Please retry.`;
    }
    return `${fallback} (HTTP ${status})`;
  }

  const normalized = text.replace(/\s+/g, ' ');
  return normalized.length > 240 ? `${normalized.slice(0, 237)}...` : normalized;
}

export async function requestJson<T>(
  url: string,
  init: RequestInit,
  errorFallback: string,
  timeoutMs?: number
): Promise<T> {
  const res =
    timeoutMs !== undefined
      ? await fetchWithTimeout(url, init, timeoutMs)
      : await fetch(url, init);
  if (!res.ok) {
    throw new Error(await readHttpError(res, errorFallback));
  }
  return (await res.json()) as T;
}
