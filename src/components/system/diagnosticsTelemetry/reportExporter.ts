// src/components/system/diagnosticsTelemetry/reportExporter.ts
import { getApiBaseUrl } from '../../../config';
import {
  type DeviceDisplayInfo,
  resolveEffectiveDisplayConfig,
  useDisplayConfigStore,
} from '../../../config/displayConfigResolver';
import {
  type BackendTelemetrySnapshot,
  getClientDiagnosticsSnapshot,
} from '../../../services/diagnosticsCollector';

export interface BuildDiagnosticsReportParams {
  rendererMode: string;
  lastDeviceInfo: DeviceDisplayInfo;
  backendSnap: BackendTelemetrySnapshot | null;
  adminRestricted: boolean;
  backendError: string | null;
  backendFetchMs: number | null;
}

export function buildDiagnosticsReport({
  rendererMode,
  lastDeviceInfo,
  backendSnap,
  adminRestricted,
  backendError,
  backendFetchMs,
}: BuildDiagnosticsReportParams) {
  const clientLatest = getClientDiagnosticsSnapshot();
  const resolvedForExport = resolveEffectiveDisplayConfig(
    useDisplayConfigStore.getState().adminConfig,
    useDisplayConfigStore.getState().userSettings,
    useDisplayConfigStore.getState().drsState,
    {
      devicePixelRatio:
        clientLatest.renderer.devicePixelRatio ||
        (typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1),
      viewportWidth:
        clientLatest.renderer.canvasWidth > 0 && clientLatest.renderer.effectiveDpr > 0
          ? Math.round(clientLatest.renderer.canvasWidth / clientLatest.renderer.effectiveDpr)
          : lastDeviceInfo.viewportWidth,
      viewportHeight:
        clientLatest.renderer.canvasHeight > 0 && clientLatest.renderer.effectiveDpr > 0
          ? Math.round(clientLatest.renderer.canvasHeight / clientLatest.renderer.effectiveDpr)
          : lastDeviceInfo.viewportHeight,
    }
  );

  return {
    capturedAt: new Date().toISOString(),
    apiBaseUrl: getApiBaseUrl(),
    clientSettings: {
      rendererMode,
      resolutionScale: resolvedForExport.values.display.resolutionScale,
      autoResolutionScale: resolvedForExport.values.display.autoResolutionScale,
      renderDelay: resolvedForExport.values.netcode.renderDelayMs,
      adaptiveRenderDelay: resolvedForExport.values.netcode.adaptiveRenderDelay,
    },
    effectiveConfig: resolvedForExport.summary,
    client: {
      ...clientLatest,
      websocket: {
        ...clientLatest.websocket,
        adaptiveRenderDelay: resolvedForExport.values.netcode.adaptiveRenderDelay,
      },
    },
    backend: backendSnap,
    backendMeta: {
      status: adminRestricted
        ? 'restricted'
        : backendError
        ? 'error'
        : backendSnap
        ? 'ok'
        : 'pending',
      adminRestricted,
      error: backendError,
      fetchMs: backendFetchMs,
    },
  };
}
