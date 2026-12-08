// src/hooks/useServerConfig.ts
import { useSyncExternalStore } from 'react';
import {
  DEFAULT_API_BASE_URL,
  IS_SERVER_ENDPOINT_LOCKED,
  SERVER_PRESETS,
  getApiBaseUrl,
  getWsBaseUrl,
  hasCustomServerUrl,
  resetConfiguredServerUrl,
  setConfiguredServerUrl,
  subscribeServerConfig,
} from '../config';

export function useServerConfig() {
  const apiBaseUrl = useSyncExternalStore(
    subscribeServerConfig,
    getApiBaseUrl,
    () => DEFAULT_API_BASE_URL
  );
  const wsBaseUrl = getWsBaseUrl();

  return {
    apiBaseUrl,
    wsBaseUrl,
    defaultApiBaseUrl: DEFAULT_API_BASE_URL,
    isCustom: hasCustomServerUrl(),
    isLocked: IS_SERVER_ENDPOINT_LOCKED,
    presets: SERVER_PRESETS,
    setServerUrl: setConfiguredServerUrl,
    resetServerUrl: resetConfiguredServerUrl,
  };
}
