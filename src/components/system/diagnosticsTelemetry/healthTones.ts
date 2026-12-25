// src/components/system/diagnosticsTelemetry/healthTones.ts
import type {
  BackendTelemetrySnapshot,
  ClientDiagnosticsSnapshot,
} from '../../../services/diagnosticsCollector';
import { type HealthTone, metricTone } from './formatters';

export interface DiagnosticsHealthInput {
  clientSnap: ClientDiagnosticsSnapshot;
  backendSnap: BackendTelemetrySnapshot | null;
  renderDelay: number;
  adminRestricted: boolean;
  backendError: string | null;
}

export interface DiagnosticsHealthResult {
  uiTone: HealthTone;
  pingTone: HealthTone;
  wsTone: HealthTone;
  serverTone: HealthTone;
  activeDelayMs: number;
  headroomMs: number | null;
  piTemp: number | null;
}

export function computeDiagnosticsHealth({
  clientSnap,
  backendSnap,
  renderDelay,
  adminRestricted,
  backendError,
}: DiagnosticsHealthInput): DiagnosticsHealthResult {
  const mt = clientSnap.mainThread;
  const ping = clientSnap.ping;
  const ws = clientSnap.websocket;

  const activeDelayMs =
    ws.effectiveRenderDelayMs > 0 ? ws.effectiveRenderDelayMs : renderDelay;

  const uiTone: HealthTone =
    mt.fps > 0 && mt.fps < 40
      ? 'bad'
      : mt.pointerToPaintMs.p95 >= 35 || mt.frameMs.p95 >= 26 || mt.longTaskMaxMs >= 100
      ? 'bad'
      : mt.pointerToPaintMs.p95 >= 20 || mt.frameMs.p95 >= 20 || mt.menuBackdropDrawMs.avg >= 6
      ? 'warn'
      : 'good';

  const pingTone: HealthTone = ping.lastError
    ? 'bad'
    : ping.rttMs.count === 0
    ? 'muted'
    : metricTone(ping.rttMs.p95, 80, 180);

  const wsGapWarn = mt.arenaViewportMounted
    ? ws.arrivalGapMs.p95 > activeDelayMs + 20
    : ws.arrivalGapMs.p95 > 160;

  const wsTone: HealthTone =
    ws.status === 'idle'
      ? 'muted'
      : ws.status === 'error' || ws.status === 'disconnected'
      ? 'bad'
      : wsGapWarn || (ws.effectiveServerTickHz > 0 && ws.effectiveServerTickHz < 55)
      ? 'warn'
      : 'good';

  const piTemp = backendSnap?.host.cpuTempC ?? null;
  const serverTone: HealthTone = adminRestricted
    ? 'muted'
    : backendError
    ? 'bad'
    : !backendSnap
    ? 'muted'
    : (piTemp !== null && piTemp >= 80) || !backendSnap.database.connected
    ? 'bad'
    : (piTemp !== null && piTemp >= 70) ||
      backendSnap.rooms.some((r) => r.tickOverruns > 0 || r.droppedFrames > 0)
    ? 'warn'
    : 'good';

  const headroomMs =
    mt.arenaViewportMounted && ws.arrivalGapMs.count > 0
      ? Math.round((activeDelayMs - ws.arrivalGapMs.p95) * 10) / 10
      : null;

  return {
    uiTone,
    pingTone,
    wsTone,
    serverTone,
    activeDelayMs,
    headroomMs,
    piTemp,
  };
}
