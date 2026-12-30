// src/services/spa/httpUtils.ts
// Re-export canonical HTTP helpers from shared services/httpClient.
export {
  DEFAULT_MUTATION_TIMEOUT_MS,
  SPA_CACHE_TTL_MS,
  fetchWithTimeout,
  readHttpError,
  requestJson,
} from '../httpClient';
