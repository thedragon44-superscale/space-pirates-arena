// src/services/diagnosticsCollector.ts
// Lightweight, zero-React-render-overhead client telemetry collector + backend diagnostics API client.
// High-frequency probes write into fixed-size Float64Array ring buffers outside React state;
// UI panels snapshot metrics on a calm ~500ms interval only while mounted/visible.
import { create } from 'zustand';
import { getApiBaseUrl } from '../config';
import { getAuthHeaders } from './walletService';

// --- BACKEND SNAPSHOT TYPES (1:1 with backend/internal/diagnostics/diagnostics.go) ---

export interface BackendHostMetrics {
  hostname: string;
  goos: string;
  goarch: string;
  numCpu: number;
  cpuTempC: number | null;
  cpuFreqMHz: number | null;
  cpuMaxFreqMHz: number | null;
  load1: number | null;
  load5: number | null;
  load15: number | null;
  memTotalMb: number | null;
  memUsedMb: number | null;
  memUsedPct: number | null;
  processRssMb: number | null;
}

export interface BackendRuntimeMetrics {
  goVersion: string;
  uptimeSec: number;
  goroutines: number;
  heapAllocMb: number;
  heapInuseMb: number;
  heapSysMb: number;
  stackInuseMb: number;
  numGc: number;
  lastGcPauseMs: number;
  recentGcCount?: number;
  recentGcMaxPauseMs?: number;
  pauseTotalMs: number;
}

export interface BackendDBMetrics {
  connected: boolean;
  pingMs: number | null;
  maxOpen: number;
  open: number;
  inUse: number;
  idle: number;
  waitCount: number;
  waitDurationMs: number;
  maxIdleClosed: number;
  maxLifetimeClosed: number;
}

export interface BackendRoomMetrics {
  roomId: string;
  matchMode: string;
  phase: string;
  clients: number;
  units: number;
  projectiles: number;
  tick: number;
  configuredTickHz?: number;
  effectiveTickHz: number;
  avgTickMs: number;
  p95TickMs?: number;
  maxTickMs: number;
  avgSimMs: number;
  maxSimMs: number;
  avgEncodeMs: number;
  maxEncodeMs: number;
  tickOverruns: number;
  lastPayloadBytes: number;
  maxPayloadBytes: number;
  broadcastHz: number;
  droppedFrames: number;
  wsQueueDepth?: number;
  wsAvgWriteMs?: number;
  wsMaxWriteMs?: number;
  wsWriteErrors?: number;
}

export interface BackendHTTPSample {
  timestampMs: number;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  bytes: number;
}

export interface BackendRouteMetrics {
  method: string;
  path: string;
  count: number;
  errorCount: number;
  avgMs: number;
  p95Ms: number;
  maxMs: number;
  lastMs: number;
  avgBytes: number;
  lastStatus: number;
  lastSeenMs: number;
}

export interface BackendTelemetrySnapshot {
  serverTimeMs: number;
  host: BackendHostMetrics;
  runtime: BackendRuntimeMetrics;
  database: BackendDBMetrics;
  rooms: BackendRoomMetrics[];
  http: {
    totalRequests: number;
    totalErrors: number;
    routes: BackendRouteMetrics[];
    recent: BackendHTTPSample[];
  };
}

// --- CLIENT SNAPSHOT TYPES ---

export interface StatSummary {
  last: number;
  avg: number;
  p95: number;
  max: number;
  count: number;
}

export interface ClientHttpRequestRecord {
  id: number;
  timestampMs: number;
  method: string;
  path: string;
  status: number;
  ok: boolean;
  totalMs: number;
  serverMs: number | null;
  networkMs: number | null;
  bytes: number | null;
}

export interface ClientRouteSummary {
  method: string;
  path: string;
  count: number;
  errorCount: number;
  avgTotalMs: number;
  p95TotalMs: number;
  maxTotalMs: number;
  avgServerMs: number | null;
  avgNetworkMs: number | null;
  lastStatus: number;
}

export interface ClientRendererDiagnostics {
  backend: 'webgl2' | 'canvas2d' | null;
  webglRenderer: string | null;
  webglVendor: string | null;
  isSoftwareRenderer: boolean;
  devicePixelRatio: number;
  effectiveDpr: number;
  canvasWidth: number;
  canvasHeight: number;
  autoScaleCapped: boolean;
  autoQualityTier?: number;
}

export interface ClientDiagnosticsSnapshot {
  capturedAtMs: number;
  renderer: ClientRendererDiagnostics;
  mainThread: {
    fps: number;
    frameMs: StatSummary;
    pointerToPaintMs: StatSummary;
    eventLoopLagMs: StatSummary;
    longTaskSupported: boolean;
    longTaskCount: number;
    longTaskMaxMs: number;
    longTaskTotalMs: number;
    menuBackdropMounted: boolean;
    menuBackdropDrawMs: StatSummary;
    arenaViewportMounted: boolean;
    arenaViewportRenderMs: StatSummary;
    jsHeapUsedMb: number | null;
    jsHeapLimitMb: number | null;
  };
  ping: {
    rttMs: StatSummary;
    jitterMs: StatSummary;
    lastServerMs: number | null;
    lastError: string | null;
    lastProbeMs: number | null;
  };
  websocket: {
    status: string;
    roomId: string;
    arrivalGapMs: StatSummary;
    effectiveServerTickHz: number;
    lastTick: number;
    kbps: number;
    lastFrameBytes: number;
    maxFrameBytes: number;
    totalFrames: number;
    coalescedFrames: number;
    effectiveRenderDelayMs: number;
    adaptiveRenderDelay: boolean;
    bufferStarvationCount: number;
    maxExtrapolationMs: number;
  };
  http: {
    totalRequests: number;
    totalErrors: number;
    recent: ClientHttpRequestRecord[];
    routes: ClientRouteSummary[];
  };
}

// --- FIXED-SIZE ZERO-ALLOCATION RING BUFFER ---

class NumericRing {
  private readonly buf: Float64Array;
  private head = 0;
  private len = 0;
  private lastVal = 0;
  private sessionMax = 0;

  constructor(capacity: number) {
    this.buf = new Float64Array(capacity);
  }

  push(val: number): void {
    if (!Number.isFinite(val)) return;
    this.buf[this.head] = val;
    this.head = (this.head + 1) % this.buf.length;
    if (this.len < this.buf.length) this.len++;
    this.lastVal = val;
    if (val > this.sessionMax) this.sessionMax = val;
  }

  clear(): void {
    this.head = 0;
    this.len = 0;
    this.lastVal = 0;
    this.sessionMax = 0;
  }

  count(): number {
    return this.len;
  }

  avg(): number {
    if (this.len === 0) return 0;
    let sum = 0;
    for (let i = 0; i < this.len; i++) {
      sum += this.buf[i];
    }
    return sum / this.len;
  }

  recentAvg(maxSamples: number): number {
    if (this.len === 0) return 0;
    const take = Math.min(this.len, Math.max(1, maxSamples));
    const cap = this.buf.length;
    let sum = 0;
    for (let i = 0; i < take; i++) {
      const idx = (this.head - 1 - i + cap) % cap;
      sum += this.buf[idx];
    }
    return sum / take;
  }

  summary(): StatSummary {
    if (this.len === 0) {
      return { last: 0, avg: 0, p95: 0, max: 0, count: 0 };
    }
    const vals = new Array<number>(this.len);
    let sum = 0;
    let windowMax = 0;
    for (let i = 0; i < this.len; i++) {
      const v = this.buf[i];
      vals[i] = v;
      sum += v;
      if (v > windowMax) windowMax = v;
    }
    vals.sort((a, b) => a - b);
    const p95Idx = Math.min(vals.length - 1, Math.max(0, Math.ceil(vals.length * 0.95) - 1));
    return {
      last: round2(this.lastVal),
      avg: round2(sum / this.len),
      p95: round2(vals[p95Idx]),
      max: round2(windowMax),
      count: this.len,
    };
  }
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

// --- MUTABLE COLLECTOR STATE (OUTSIDE REACT) ---

let collectorsInstalled = false;
let rawFetchRef: typeof window.fetch | null = null;

// Main thread / hover / rendering rings
const frameDeltaRing = new NumericRing(120);
const pointerToPaintRing = new NumericRing(60);
const eventLoopLagRing = new NumericRing(32);
const menuBackdropDrawRing = new NumericRing(60);
const arenaViewportRenderRing = new NumericRing(60);

let pendingPointerTs = 0;
let longTaskSupported = false;
let longTaskCount = 0;
let longTaskMaxMs = 0;
let longTaskTotalMs = 0;
let menuBackdropMounts = 0;
let arenaViewportMounts = 0;

// Active viewport renderer / GPU diagnostics (preserved across unmount for post-match exports)
const SOFTWARE_RENDERER_RE = /swiftshader|llvmpipe|software|basic render driver/i;
let rendererDiag: ClientRendererDiagnostics = {
  backend: null,
  webglRenderer: null,
  webglVendor: null,
  isSoftwareRenderer: false,
  devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio ?? 1 : 1,
  effectiveDpr: 1,
  canvasWidth: 0,
  canvasHeight: 0,
  autoScaleCapped: false,
  autoQualityTier: 0,
};

// Ping probe rings
const pingRttRing = new NumericRing(32);
const pingJitterRing = new NumericRing(32);
let lastPingRtt: number | null = null;
let lastPingServerMs: number | null = null;
let lastPingError: string | null = null;
let lastPingProbeMs: number | null = null;

// WebSocket telemetry
let wsStatus = 'idle';
let wsRoomId = '';
let lastWsMsgTs = 0;
const wsArrivalGapRing = new NumericRing(120);
let wsBytesWindowStart = 0;
let wsBytesWindowAccum = 0;
let wsKbps = 0;
let wsLastFrameBytes = 0;
let wsMaxFrameBytes = 0;
let wsTotalFrames = 0;
let wsCoalescedFrames = 0;
let wsLastTick = 0;
let wsTickWindowStartMs = 0;
let wsTickWindowStartTick = 0;
let wsEffectiveTickHz = 0;
let wsEffectiveRenderDelayMs = 0;
let wsAdaptiveRenderDelay = true;
let wsBufferStarvationCount = 0;
let wsMaxExtrapolationMs = 0;

// Client HTTP waterfall
interface ClientRouteAcc {
  method: string;
  path: string;
  count: number;
  errorCount: number;
  totalMsSum: number;
  maxTotalMs: number;
  serverMsSum: number;
  serverMsCount: number;
  networkMsSum: number;
  networkMsCount: number;
  lastStatus: number;
  samples: NumericRing;
}

const RECENT_HTTP_LIMIT = 60;
let httpReqSeq = 0;
let httpTotalRequests = 0;
let httpTotalErrors = 0;
const recentHttpRequests: ClientHttpRequestRecord[] = [];
const clientRouteAccs = new Map<string, ClientRouteAcc>();

function parseServerTimingAppMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const match = /app\s*;\s*dur\s*=\s*([0-9.]+)/i.exec(headerVal);
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? round2(parsed) : null;
}

function normalizeClientApiPath(rawUrl: string): string | null {
  const apiBase = getApiBaseUrl();
  let urlObj: URL;
  try {
    urlObj = new URL(rawUrl, window.location.origin);
  } catch {
    return null;
  }

  let matchesBackend = false;
  try {
    const baseObj = new URL(apiBase, window.location.origin);
    if (urlObj.origin === baseObj.origin) {
      matchesBackend = true;
    }
  } catch {
    // ignore malformed base
  }

  const p = urlObj.pathname;
  if (!matchesBackend && !p.startsWith('/api/') && !p.startsWith('/assets/narrative/')) {
    return null;
  }
  if (!p.startsWith('/api/') && !p.startsWith('/assets/narrative/')) {
    return null;
  }
  if (p.startsWith('/api/diagnostics/')) {
    return null; // exclude diagnostic self-polling from gameplay waterfall
  }
  if (p.startsWith('/assets/narrative/')) {
    return '/assets/narrative/*';
  }
  if (p.startsWith('/api/admin/narrative/assets/')) {
    return '/api/admin/narrative/assets/:id';
  }
  return p;
}

function recordClientHttpRequest(rec: ClientHttpRequestRecord): void {
  httpTotalRequests++;
  if (!rec.ok) httpTotalErrors++;

  recentHttpRequests.unshift(rec);
  if (recentHttpRequests.length > RECENT_HTTP_LIMIT) {
    recentHttpRequests.length = RECENT_HTTP_LIMIT;
  }

  const key = `${rec.method} ${rec.path}`;
  let acc = clientRouteAccs.get(key);
  if (!acc) {
    acc = {
      method: rec.method,
      path: rec.path,
      count: 0,
      errorCount: 0,
      totalMsSum: 0,
      maxTotalMs: 0,
      serverMsSum: 0,
      serverMsCount: 0,
      networkMsSum: 0,
      networkMsCount: 0,
      lastStatus: rec.status,
      samples: new NumericRing(32),
    };
    clientRouteAccs.set(key, acc);
  }
  acc.count++;
  if (!rec.ok) acc.errorCount++;
  acc.totalMsSum += rec.totalMs;
  if (rec.totalMs > acc.maxTotalMs) acc.maxTotalMs = rec.totalMs;
  if (rec.serverMs !== null) {
    acc.serverMsSum += rec.serverMs;
    acc.serverMsCount++;
  }
  if (rec.networkMs !== null) {
    acc.networkMsSum += rec.networkMs;
    acc.networkMsCount++;
  }
  acc.lastStatus = rec.status;
  acc.samples.push(rec.totalMs);
}

// --- PUBLIC HOOKS FOR RENDERERS / SOCKETS ---

export function recordMenuBackdropMount(delta: 1 | -1): void {
  menuBackdropMounts = Math.max(0, menuBackdropMounts + delta);
  if (menuBackdropMounts === 0) {
    menuBackdropDrawRing.clear();
  }
}

export function recordMenuBackdropDraw(durationMs: number): void {
  menuBackdropDrawRing.push(durationMs);
}

export function recordArenaViewportMount(delta: 1 | -1): void {
  const prev = arenaViewportMounts;
  arenaViewportMounts = Math.max(0, arenaViewportMounts + delta);
  // Reset draw-time samples when entering a fresh match, but preserve them on unmount
  // so post-match diagnostic exports retain combat WebGL2/2D render timings until cleared.
  if (prev === 0 && arenaViewportMounts > 0) {
    arenaViewportRenderRing.clear();
  }
}

export function recordArenaViewportRender(durationMs: number): void {
  arenaViewportRenderRing.push(durationMs);
}

export function detectSoftwareRenderer(renderer: string | null): boolean {
  return renderer !== null && SOFTWARE_RENDERER_RE.test(renderer);
}

export function recordRendererDiagnostics(patch: Partial<ClientRendererDiagnostics>): void {
  rendererDiag = { ...rendererDiag, ...patch };
}

export function getGpuBoundFrameStats(): {
  frameAvgMs: number;
  frameCount: number;
  renderAvgMs: number;
  renderCount: number;
} {
  return {
    frameAvgMs: frameDeltaRing.recentAvg(45),
    frameCount: frameDeltaRing.count(),
    renderAvgMs: arenaViewportRenderRing.recentAvg(30),
    renderCount: arenaViewportRenderRing.count(),
  };
}

export function recordWsStatus(status: string, roomId: string): void {
  wsStatus = status;
  wsRoomId = roomId;
  if (status === 'idle' || status === 'connecting' || status === 'disconnected') {
    lastWsMsgTs = 0;
    wsBytesWindowStart = 0;
    wsBytesWindowAccum = 0;
    wsKbps = 0;
    wsTickWindowStartMs = 0;
    wsTickWindowStartTick = 0;
    wsEffectiveTickHz = 0;
    wsEffectiveRenderDelayMs = 0;
    wsBufferStarvationCount = 0;
    wsMaxExtrapolationMs = 0;
  }
}

export function recordWsMessage(byteLength: number, overwrittenPrev: boolean): void {
  const now = performance.now();
  if (lastWsMsgTs > 0) {
    const gap = now - lastWsMsgTs;
    if (gap >= 0 && gap < 5000) {
      wsArrivalGapRing.push(gap);
    }
  }
  lastWsMsgTs = now;
  wsLastFrameBytes = byteLength;
  if (byteLength > wsMaxFrameBytes) wsMaxFrameBytes = byteLength;
  wsTotalFrames++;
  if (overwrittenPrev) wsCoalescedFrames++;

  if (wsBytesWindowStart === 0) {
    wsBytesWindowStart = now;
    wsBytesWindowAccum = byteLength;
  } else {
    wsBytesWindowAccum += byteLength;
    const elapsedSec = (now - wsBytesWindowStart) / 1000;
    if (elapsedSec >= 1.0) {
      wsKbps = round2(wsBytesWindowAccum / 1024 / elapsedSec);
      wsBytesWindowStart = now;
      wsBytesWindowAccum = 0;
    }
  }
}

export function recordWsDecodedTick(tick: number): void {
  const now = performance.now();
  if (tick < wsLastTick || wsTickWindowStartMs === 0) {
    wsLastTick = tick;
    wsTickWindowStartMs = now;
    wsTickWindowStartTick = tick;
    return;
  }
  if (tick === wsLastTick) return;
  wsLastTick = tick;
  const elapsedSec = (now - wsTickWindowStartMs) / 1000;
  if (elapsedSec >= 1.0) {
    wsEffectiveTickHz = round2((tick - wsTickWindowStartTick) / elapsedSec);
    wsTickWindowStartMs = now;
    wsTickWindowStartTick = tick;
  }
}

export function getLatestWsReceiptMs(): number {
  return lastWsMsgTs;
}

export function recordInterpolationStats(
  effectiveRenderDelayMs: number,
  adaptive: boolean,
  starved: boolean,
  overshootMs: number
): void {
  wsEffectiveRenderDelayMs = round2(effectiveRenderDelayMs);
  wsAdaptiveRenderDelay = adaptive;
  if (starved && wsStatus === 'connected') {
    wsBufferStarvationCount++;
    if (overshootMs > wsMaxExtrapolationMs) {
      wsMaxExtrapolationMs = round2(overshootMs);
    }
  }
}

// --- BOOTSTRAP INSTALLER ---

export function installDiagnosticsCollectors(): void {
  if (collectorsInstalled || typeof window === 'undefined') return;
  collectorsInstalled = true;

  // 1. rAF frame timing + pointer-to-paint latency probe
  let lastRafTs = performance.now();
  const rafStep = (now: number) => {
    window.requestAnimationFrame(rafStep);
    if (document.hidden) {
      lastRafTs = now;
      pendingPointerTs = 0;
      return;
    }
    const dt = now - lastRafTs;
    lastRafTs = now;
    if (dt > 0 && dt < 500) {
      frameDeltaRing.push(dt);
    }
    if (pendingPointerTs > 0) {
      const p2p = now - pendingPointerTs;
      pendingPointerTs = 0;
      if (p2p >= 0 && p2p < 1000) {
        pointerToPaintRing.push(p2p);
      }
    }
  };
  window.requestAnimationFrame(rafStep);

  window.addEventListener(
    'pointermove',
    () => {
      if (pendingPointerTs === 0) {
        pendingPointerTs = performance.now();
      }
    },
    { passive: true }
  );

  // 2. Event-loop lag probe (250ms timer drift)
  const LOOP_INTERVAL_MS = 250;
  let expectedTs = performance.now() + LOOP_INTERVAL_MS;
  window.setInterval(() => {
    const now = performance.now();
    if (!document.hidden) {
      const drift = Math.max(0, now - expectedTs);
      if (drift < 5000) {
        eventLoopLagRing.push(drift);
      }
    }
    expectedTs = now + LOOP_INTERVAL_MS;
  }, LOOP_INTERVAL_MS);

  // 3. Browser Long Task Observer (>50ms main-thread blocks)
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const supported = (PerformanceObserver as unknown as { supportedEntryTypes?: string[] })
        .supportedEntryTypes;
      if (!supported || supported.includes('longtask')) {
        const obs = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          for (let i = 0; i < entries.length; i++) {
            const dur = entries[i].duration;
            longTaskCount++;
            longTaskTotalMs += dur;
            if (dur > longTaskMaxMs) longTaskMaxMs = dur;
          }
        });
        obs.observe({ entryTypes: ['longtask'] });
        longTaskSupported = true;
      }
    } catch {
      longTaskSupported = false;
    }
  }

  // 4. Lightweight window.fetch instrumentation for backend API waterfall
  const originalFetch = window.fetch.bind(window);
  rawFetchRef = originalFetch;

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl =
      typeof input === 'string'
        ? input
        : input instanceof URL
        ? input.toString()
        : input.url;

    const normalizedPath = normalizeClientApiPath(rawUrl);
    if (!normalizedPath) {
      return originalFetch(input, init);
    }

    const method = (
      init?.method ||
      (typeof input !== 'string' && !(input instanceof URL) ? input.method : 'GET')
    ).toUpperCase();

    const start = performance.now();
    try {
      const res = await originalFetch(input, init);
      const totalMs = round2(performance.now() - start);
      const serverMs = parseServerTimingAppMs(res.headers.get('Server-Timing'));
      const networkMs = serverMs !== null ? round2(Math.max(0, totalMs - serverMs)) : null;
      const clHeader = res.headers.get('Content-Length');
      const bytes = clHeader && /^\d+$/.test(clHeader) ? Number(clHeader) : null;

      recordClientHttpRequest({
        id: ++httpReqSeq,
        timestampMs: Date.now(),
        method,
        path: normalizedPath,
        status: res.status,
        ok: res.ok,
        totalMs,
        serverMs,
        networkMs,
        bytes,
      });
      return res;
    } catch (err) {
      const totalMs = round2(performance.now() - start);
      recordClientHttpRequest({
        id: ++httpReqSeq,
        timestampMs: Date.now(),
        method,
        path: normalizedPath,
        status: 0,
        ok: false,
        totalMs,
        serverMs: null,
        networkMs: null,
        bytes: null,
      });
      throw err;
    }
  };
}

// --- SNAPSHOT & HISTORY CONTROLS ---

export function getClientDiagnosticsSnapshot(): ClientDiagnosticsSnapshot {
  const frameSummary = frameDeltaRing.summary();
  const fps = frameSummary.avg > 0 ? round2(1000 / frameSummary.avg) : 0;

  let jsHeapUsedMb: number | null = null;
  let jsHeapLimitMb: number | null = null;
  const perfMem = (
    performance as unknown as {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
    }
  ).memory;
  if (perfMem && Number.isFinite(perfMem.usedJSHeapSize)) {
    jsHeapUsedMb = round2(perfMem.usedJSHeapSize / (1024 * 1024));
    jsHeapLimitMb = round2(perfMem.jsHeapSizeLimit / (1024 * 1024));
  }

  const routes: ClientRouteSummary[] = [];
  clientRouteAccs.forEach((acc) => {
    const sampleSummary = acc.samples.summary();
    routes.push({
      method: acc.method,
      path: acc.path,
      count: acc.count,
      errorCount: acc.errorCount,
      avgTotalMs: acc.count > 0 ? round2(acc.totalMsSum / acc.count) : 0,
      p95TotalMs: sampleSummary.p95,
      maxTotalMs: round2(acc.maxTotalMs),
      avgServerMs:
        acc.serverMsCount > 0 ? round2(acc.serverMsSum / acc.serverMsCount) : null,
      avgNetworkMs:
        acc.networkMsCount > 0 ? round2(acc.networkMsSum / acc.networkMsCount) : null,
      lastStatus: acc.lastStatus,
    });
  });
  routes.sort((a, b) => b.p95TotalMs - a.p95TotalMs || b.count - a.count);

  return {
    capturedAtMs: Date.now(),
    renderer: { ...rendererDiag },
    mainThread: {
      fps,
      frameMs: frameSummary,
      pointerToPaintMs: pointerToPaintRing.summary(),
      eventLoopLagMs: eventLoopLagRing.summary(),
      longTaskSupported,
      longTaskCount,
      longTaskMaxMs: round2(longTaskMaxMs),
      longTaskTotalMs: round2(longTaskTotalMs),
      menuBackdropMounted: menuBackdropMounts > 0,
      menuBackdropDrawMs: menuBackdropDrawRing.summary(),
      arenaViewportMounted: arenaViewportMounts > 0,
      arenaViewportRenderMs: arenaViewportRenderRing.summary(),
      jsHeapUsedMb,
      jsHeapLimitMb,
    },
    ping: {
      rttMs: pingRttRing.summary(),
      jitterMs: pingJitterRing.summary(),
      lastServerMs: lastPingServerMs,
      lastError: lastPingError,
      lastProbeMs: lastPingProbeMs,
    },
    websocket: {
      status: wsStatus,
      roomId: wsRoomId,
      arrivalGapMs: wsArrivalGapRing.summary(),
      effectiveServerTickHz: wsEffectiveTickHz,
      lastTick: wsLastTick,
      kbps: wsKbps,
      lastFrameBytes: wsLastFrameBytes,
      maxFrameBytes: wsMaxFrameBytes,
      totalFrames: wsTotalFrames,
      coalescedFrames: wsCoalescedFrames,
      effectiveRenderDelayMs: wsEffectiveRenderDelayMs,
      adaptiveRenderDelay: wsAdaptiveRenderDelay,
      bufferStarvationCount: wsBufferStarvationCount,
      maxExtrapolationMs: wsMaxExtrapolationMs,
    },
    http: {
      totalRequests: httpTotalRequests,
      totalErrors: httpTotalErrors,
      recent: recentHttpRequests.slice(),
      routes,
    },
  };
}

export function clearClientDiagnosticsHistory(): void {
  frameDeltaRing.clear();
  pointerToPaintRing.clear();
  eventLoopLagRing.clear();
  menuBackdropDrawRing.clear();
  arenaViewportRenderRing.clear();
  longTaskCount = 0;
  longTaskMaxMs = 0;
  longTaskTotalMs = 0;
  pingRttRing.clear();
  pingJitterRing.clear();
  lastPingRtt = null;
  lastPingServerMs = null;
  lastPingError = null;
  wsArrivalGapRing.clear();
  wsMaxFrameBytes = 0;
  wsTotalFrames = 0;
  wsCoalescedFrames = 0;
  wsBufferStarvationCount = 0;
  wsMaxExtrapolationMs = 0;
  httpTotalRequests = 0;
  httpTotalErrors = 0;
  recentHttpRequests.length = 0;
  clientRouteAccs.clear();
}

// --- ON-DEMAND BACKEND PROBES (ONLY CALLED WHILE TELEMETRY UI IS VISIBLE) ---

export async function probeDiagnosticsPing(): Promise<{
  ok: boolean;
  rttMs: number | null;
  serverMs: number | null;
  error: string | null;
}> {
  const fetcher = rawFetchRef ?? window.fetch.bind(window);
  const start = performance.now();
  try {
    const res = await fetcher(`${getApiBaseUrl()}/api/diagnostics/ping`, {
      method: 'GET',
      cache: 'no-store',
    });
    const rttMs = round2(performance.now() - start);
    lastPingProbeMs = Date.now();
    if (!res.ok) {
      lastPingError = `HTTP ${res.status}`;
      return { ok: false, rttMs, serverMs: null, error: lastPingError };
    }
    const serverMs = parseServerTimingAppMs(res.headers.get('Server-Timing'));
    pingRttRing.push(rttMs);
    if (lastPingRtt !== null) {
      pingJitterRing.push(Math.abs(rttMs - lastPingRtt));
    }
    lastPingRtt = rttMs;
    lastPingServerMs = serverMs;
    lastPingError = null;
    return { ok: true, rttMs, serverMs, error: null };
  } catch (err) {
    lastPingProbeMs = Date.now();
    lastPingError = err instanceof Error ? err.message : 'Ping failed';
    return { ok: false, rttMs: null, serverMs: null, error: lastPingError };
  }
}

export interface BackendTelemetryFetchResult {
  snapshot: BackendTelemetrySnapshot | null;
  adminRestricted: boolean;
  error: string | null;
  fetchMs: number;
}

const BACKEND_TELEMETRY_TIMEOUT_MS = 4000;

export async function fetchBackendTelemetry(): Promise<BackendTelemetryFetchResult> {
  const fetcher = rawFetchRef ?? window.fetch.bind(window);
  const start = performance.now();
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), BACKEND_TELEMETRY_TIMEOUT_MS);
  try {
    const res = await fetcher(`${getApiBaseUrl()}/api/diagnostics/telemetry`, {
      method: 'GET',
      headers: getAuthHeaders(),
      cache: 'no-store',
      signal: controller.signal,
    });
    const fetchMs = round2(performance.now() - start);
    if (res.status === 401 || res.status === 403) {
      return {
        snapshot: null,
        adminRestricted: true,
        error: `HTTP ${res.status} — dev_tester, house_admin, or super_admin required`,
        fetchMs,
      };
    }
    if (!res.ok) {
      return {
        snapshot: null,
        adminRestricted: false,
        error: `HTTP ${res.status}`,
        fetchMs,
      };
    }
    const snapshot = (await res.json()) as BackendTelemetrySnapshot;
    return { snapshot, adminRestricted: false, error: null, fetchMs };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      snapshot: null,
      adminRestricted: false,
      error: isAbort
        ? `Timed out after ${BACKEND_TELEMETRY_TIMEOUT_MS}ms`
        : err instanceof Error
        ? err.message
        : 'Failed to fetch backend telemetry',
      fetchMs: round2(performance.now() - start),
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

// --- ZUSTAND UI CONTROLLER FOR GLOBAL FLOATING TELEMETRY WINDOW ---

interface DiagnosticsModalStore {
  open: boolean;
  paused: boolean;
  openModal: () => void;
  closeModal: () => void;
  toggleModal: () => void;
  setPaused: (paused: boolean) => void;
}

export const useDiagnosticsModalStore = create<DiagnosticsModalStore>((set) => ({
  open: false,
  paused: false,
  openModal: () => set({ open: true }),
  closeModal: () => set({ open: false }),
  toggleModal: () => set((s) => ({ open: !s.open })),
  setPaused: (paused) => set({ paused }),
}));
