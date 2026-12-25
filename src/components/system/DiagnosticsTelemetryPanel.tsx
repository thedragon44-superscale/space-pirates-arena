// src/components/system/DiagnosticsTelemetryPanel.tsx
// Live Client + Cloudflare Tunnel + Raspberry Pi 5 Backend Diagnostic Telemetry Panel.
// Shared between DeveloperSettingsDashboard (full) and DiagnosticsTelemetryModal (compact/floating).
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Cpu,
  Database,
  Globe,
  Lock,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Server,
  Trash2,
} from 'lucide-react';
import { getApiBaseUrl } from '../../config';
import {
  resolveEffectiveDisplayConfig,
  useDisplayConfigStore,
} from '../../config/displayConfigResolver';
import { useSettingsStore } from '../../config/settingsStore';
import {
  BackendTelemetrySnapshot,
  ClientDiagnosticsSnapshot,
  clearClientDiagnosticsHistory,
  fetchBackendTelemetry,
  getClientDiagnosticsSnapshot,
  probeDiagnosticsPing,
  useDiagnosticsModalStore,
} from '../../services/diagnosticsCollector';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import {
  ChamferButton,
  TacticalTabBar,
  TelemetryWell,
  type TacticalTabItem,
} from '@/components/ui/tactical';
import { Tabs, TabsContent } from '@/components/ui/tabs';

export interface DiagnosticsTelemetryPanelProps {
  isAdmin: boolean;
  compact?: boolean;
  onOpenFloatingModal?: () => void;
}

type HealthTone = 'good' | 'warn' | 'bad' | 'muted';

const TONE_TEXT: Record<HealthTone, string> = {
  good: 'text-emerald-300',
  warn: 'text-amber-300',
  bad: 'text-rose-300',
  muted: 'text-slate-400',
};

const TONE_BORDER: Record<HealthTone, string> = {
  good: 'border-[var(--spa-border-emerald)] bg-[rgba(16,232,152,0.06)] spa-chamfer-sm',
  warn: 'border-[var(--spa-border-amber)] bg-[rgba(255,157,0,0.07)] spa-chamfer-sm',
  bad: 'border-[var(--spa-border-danger)] bg-[rgba(255,59,92,0.09)] spa-chamfer-sm',
  muted: 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] spa-chamfer-sm',
};

function fmtMs(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return `${v.toFixed(v >= 100 ? 0 : 1)}ms`;
}

function fmtBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function fmtClock(tsMs: number): string {
  const d = new Date(tsMs);
  return d.toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function metricTone(val: number, warnAt: number, badAt: number): HealthTone {
  if (val >= badAt) return 'bad';
  if (val >= warnAt) return 'warn';
  return 'good';
}

export const DiagnosticsTelemetryPanel: React.FC<DiagnosticsTelemetryPanelProps> = ({
  isAdmin,
  compact = false,
  onOpenFloatingModal,
}) => {
  const paused = useDiagnosticsModalStore((s) => s.paused);
  const setPaused = useDiagnosticsModalStore((s) => s.setPaused);

  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const adminDevConfig = useDisplayConfigStore((s) => s.adminConfig);
  const userDisplaySettings = useDisplayConfigStore((s) => s.userSettings);
  const drsState = useDisplayConfigStore((s) => s.drsState);
  const lastDeviceInfo = useDisplayConfigStore((s) => s.lastDeviceInfo);

  const effectiveDisplay = resolveEffectiveDisplayConfig(
    adminDevConfig,
    userDisplaySettings,
    drsState,
    lastDeviceInfo
  );
  const resolutionScale = effectiveDisplay.values.display.resolutionScale;
  const renderDelay = effectiveDisplay.values.netcode.renderDelayMs;
  const adaptiveRenderDelay = effectiveDisplay.values.netcode.adaptiveRenderDelay;

  const [tab, setTab] = useState<string>('overview');
  const [clientSnap, setClientSnap] = useState<ClientDiagnosticsSnapshot>(() =>
    getClientDiagnosticsSnapshot()
  );
  const [backendSnap, setBackendSnap] = useState<BackendTelemetrySnapshot | null>(null);
  const [backendFetchMs, setBackendFetchMs] = useState<number | null>(null);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [adminRestricted, setAdminRestricted] = useState<boolean>(!isAdmin);
  const [copied, setCopied] = useState<boolean>(false);
  const [pollingNow, setPollingNow] = useState<boolean>(false);
  const pollInFlightRef = useRef<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const runBackendPoll = useCallback(async () => {
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    setPollingNow(true);
    try {
      if (isAdmin) {
        const [, res] = await Promise.all([probeDiagnosticsPing(), fetchBackendTelemetry()]);
        if (!mountedRef.current) return;
        setBackendFetchMs(res.fetchMs);
        setAdminRestricted(res.adminRestricted);
        setBackendError(res.error);
        setBackendSnap(res.snapshot ?? null);
      } else {
        await probeDiagnosticsPing();
        if (!mountedRef.current) return;
        setBackendSnap(null);
        setAdminRestricted(true);
        setBackendError('dev_tester, house_admin, or super_admin role required');
      }
      if (mountedRef.current) {
        setClientSnap(getClientDiagnosticsSnapshot());
      }
    } finally {
      pollInFlightRef.current = false;
      if (mountedRef.current) {
        setPollingNow(false);
      }
    }
  }, [isAdmin]);

  // 500ms client snapshot refresh (reads mutable ring buffers outside React)
  useEffect(() => {
    if (paused) return;
    setClientSnap(getClientDiagnosticsSnapshot());
    const id = window.setInterval(() => {
      setClientSnap(getClientDiagnosticsSnapshot());
    }, 500);
    return () => window.clearInterval(id);
  }, [paused]);

  // 2000ms on-demand backend ping + admin telemetry poll
  useEffect(() => {
    if (paused) return;
    void runBackendPoll();
    const id = window.setInterval(() => {
      void runBackendPoll();
    }, 2000);
    return () => window.clearInterval(id);
  }, [paused, runBackendPoll]);

  const handleClear = () => {
    clearClientDiagnosticsHistory();
    setClientSnap(getClientDiagnosticsSnapshot());
  };

  const handleCopyReport = async () => {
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
    const report = {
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
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      if (!mountedRef.current) return;
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) setCopied(false);
      }, 1800);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  // --- DERIVED HEALTH TONES ---
  const mt = clientSnap.mainThread;
  const gpu = clientSnap.renderer;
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

  const diagTabs: readonly TacticalTabItem<string>[] = [
    { id: 'overview', label: 'Overview', accent: 'cyan' },
    { id: 'http', label: 'HTTP', badge: clientSnap.http.totalRequests, accent: 'cyan' },
    { id: 'client', label: 'UI & WS', accent: 'cyan' },
    { id: 'server', label: 'Pi 5 Server', accent: 'amber' },
  ];

  return (
    <div className={cn('flex flex-col gap-3', compact ? 'p-3' : '')}>
      {/* Top Action Bar */}
      <TelemetryWell contentClassName="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cn(
              'size-2 shrink-0',
              paused ? 'bg-[var(--spa-text-muted)]' : 'bg-[var(--spa-emerald)]'
            )}
          />
          <span className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
            {getApiBaseUrl().replace(/^https?:\/\//, '')}
          </span>
          {backendFetchMs !== null && isAdmin && (
            <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.9)] border border-[var(--spa-border-dim)] text-[9px] font-mono text-[var(--spa-text-secondary)]">
              poll {fmtMs(backendFetchMs)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <ChamferButton
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => setPaused(!paused)}
            className="bg-[var(--spa-border-dim)]"
          >
            {paused ? <Play className="size-3" /> : <Pause className="size-3" />}
            <span>{paused ? 'Resume' : 'Pause'}</span>
          </ChamferButton>
          <ChamferButton
            type="button"
            variant="ghost"
            size="xs"
            disabled={pollingNow}
            onClick={() => void runBackendPoll()}
            className="bg-[var(--spa-border-dim)]"
          >
            <RefreshCw className={cn('size-3', pollingNow && 'opacity-50')} />
            <span>Poll</span>
          </ChamferButton>
          <ChamferButton
            type="button"
            variant="ghost"
            size="xs"
            onClick={handleClear}
            className="bg-[var(--spa-border-dim)]"
          >
            <Trash2 className="size-3" />
            <span>Clear</span>
          </ChamferButton>
          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            onClick={() => void handleCopyReport()}
          >
            {copied ? (
              <Check className="size-3 text-[var(--spa-emerald)]" />
            ) : (
              <Copy className="size-3 text-[var(--spa-cyan)]" />
            )}
            <span>{copied ? 'Copied' : 'Copy JSON'}</span>
          </ChamferButton>
          {onOpenFloatingModal && (
            <ChamferButton
              type="button"
              variant="primary"
              size="xs"
              onClick={onOpenFloatingModal}
            >
              <Activity className="size-3" />
              <span>Pop Out</span>
            </ChamferButton>
          )}
        </div>
      </TelemetryWell>

      {/* Tabs */}
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TacticalTabBar items={diagTabs} value={tab} onChange={setTab} size="sm" />

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview" className="mt-2 flex flex-col gap-2.5">
          <div
            className={cn(
              'grid gap-2',
              compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
            )}
          >
            {/* Card 1: UI / Hover / Main Thread */}
            <div className={cn('border p-2.5 flex flex-col gap-1.5', TONE_BORDER[uiTone])}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1">
                  <Activity className="size-3 text-cyan-300" />
                  UI &amp; Hover
                </span>
                <span className={cn('text-xs font-mono font-bold tabular-nums', TONE_TEXT[uiTone])}>
                  {mt.fps > 0 ? `${Math.round(mt.fps)} FPS` : '—'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums text-slate-400">
                <span>Frame p95:</span>
                <span className="text-right text-slate-100">{fmtMs(mt.frameMs.p95)}</span>
                <span>Hover→Paint:</span>
                <span
                  className={cn(
                    'text-right font-semibold',
                    mt.pointerToPaintMs.count > 0
                      ? TONE_TEXT[metricTone(mt.pointerToPaintMs.p95, 20, 35)]
                      : 'text-slate-400'
                  )}
                >
                  {mt.pointerToPaintMs.count > 0
                    ? `${fmtMs(mt.pointerToPaintMs.avg)} / ${fmtMs(mt.pointerToPaintMs.max)}`
                    : 'move mouse'}
                </span>
                <span>Long Tasks:</span>
                <span className="text-right text-slate-100">
                  {mt.longTaskSupported ? `${mt.longTaskCount} (max ${fmtMs(mt.longTaskMaxMs)})` : 'N/A'}
                </span>
                <span>Backdrop 2D:</span>
                <span className="text-right text-slate-100">
                  {mt.menuBackdropMounted
                    ? `${fmtMs(mt.menuBackdropDrawMs.avg)} (max ${fmtMs(mt.menuBackdropDrawMs.max)})`
                    : 'unmounted'}
                </span>
              </div>
            </div>

            {/* Card 2: Cloudflare Tunnel Ping */}
            <div className={cn('border p-2.5 flex flex-col gap-1.5', TONE_BORDER[pingTone])}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1">
                  <Globe className="size-3 text-emerald-300" />
                  Tunnel Ping
                </span>
                <span className={cn('text-xs font-mono font-bold tabular-nums', TONE_TEXT[pingTone])}>
                  {ping.lastError ? 'ERR' : ping.rttMs.count > 0 ? fmtMs(ping.rttMs.last) : '—'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums text-slate-400">
                <span>RTT Avg/p95:</span>
                <span className="text-right text-slate-100">
                  {ping.rttMs.count > 0
                    ? `${fmtMs(ping.rttMs.avg)} / ${fmtMs(ping.rttMs.p95)}`
                    : '—'}
                </span>
                <span>RTT Max:</span>
                <span className="text-right text-slate-100">
                  {ping.rttMs.count > 0 ? fmtMs(ping.rttMs.max) : '—'}
                </span>
                <span>Jitter Avg/Max:</span>
                <span className="text-right text-slate-100">
                  {ping.jitterMs.count > 0
                    ? `${fmtMs(ping.jitterMs.avg)} / ${fmtMs(ping.jitterMs.max)}`
                    : '—'}
                </span>
                <span>Server App:</span>
                <span className="text-right text-slate-100">
                  {ping.lastError ? (
                    <span className="text-rose-300">{ping.lastError}</span>
                  ) : (
                    fmtMs(ping.lastServerMs)
                  )}
                </span>
              </div>
            </div>

            {/* Card 3: WebSocket Match Stream */}
            <div className={cn('border p-2.5 flex flex-col gap-1.5', TONE_BORDER[wsTone])}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1">
                  <Radio className="size-3 text-sky-300" />
                  Match WS
                </span>
                <span className={cn('text-xs font-mono font-bold uppercase', TONE_TEXT[wsTone])}>
                  {ws.status}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums text-slate-400">
                <span>Server Tick:</span>
                <span className="text-right text-slate-100">
                  {ws.effectiveServerTickHz > 0 ? `${ws.effectiveServerTickHz.toFixed(1)} Hz` : '—'}
                </span>
                <span>Arrival p95:</span>
                <span className="text-right text-slate-100">
                  {ws.arrivalGapMs.count > 0 ? fmtMs(ws.arrivalGapMs.p95) : '—'}
                </span>
                <span>Delay Margin:</span>
                <span
                  className={cn(
                    'text-right font-semibold',
                    headroomMs === null
                      ? 'text-slate-400'
                      : headroomMs < 0
                      ? 'text-rose-300'
                      : headroomMs < 10
                      ? 'text-amber-300'
                      : 'text-emerald-300'
                  )}
                >
                  {headroomMs !== null ? `${headroomMs >= 0 ? '+' : ''}${headroomMs}ms` : `${renderDelay}ms buf`}
                </span>
                <span>Throughput:</span>
                <span className="text-right text-slate-100">
                  {ws.kbps > 0 ? `${ws.kbps.toFixed(1)} KB/s` : '—'} ({ws.coalescedFrames} skip)
                </span>
              </div>
            </div>

            {/* Card 4: Pi 5 Host & Backend (Admin Only) */}
            <div className={cn('border p-2.5 flex flex-col gap-1.5', TONE_BORDER[serverTone])}>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1">
                  <Server className="size-3 text-amber-300" />
                  Pi 5 Backend
                </span>
                {adminRestricted ? (
                  <Badge
                    variant="outline"
                    className="h-4 px-1.5 text-[9px] font-mono border-amber-400/35 text-amber-300"
                  >
                    <Lock className="size-2.5 mr-0.5" />
                    Admin
                  </Badge>
                ) : (
                  <span
                    className={cn('text-xs font-mono font-bold tabular-nums', TONE_TEXT[serverTone])}
                  >
                    {piTemp !== null ? `${piTemp.toFixed(1)}°C` : backendSnap ? 'ONLINE' : '—'}
                  </span>
                )}
              </div>

              {adminRestricted ? (
                <p className="text-[10px] font-mono text-slate-400 leading-relaxed">
                  Pi 5 CPU, Go runtime, PostgreSQL &amp; room metrics require a{' '}
                  <span className="text-amber-300">dev_tester / admin</span> session.
                </p>
              ) : backendError ? (
                <p className="text-[10px] font-mono text-rose-300">{backendError}</p>
              ) : backendSnap ? (
                <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums text-slate-400">
                  <span>CPU / Load1:</span>
                  <span className="text-right text-slate-100">
                    {backendSnap.host.cpuFreqMHz !== null
                      ? `${Math.round(backendSnap.host.cpuFreqMHz)}MHz`
                      : `${backendSnap.host.numCpu}c`}{' '}
                    / {backendSnap.host.load1 !== null ? backendSnap.host.load1.toFixed(2) : '—'}
                  </span>
                  <span>RAM / Go:</span>
                  <span className="text-right text-slate-100">
                    {backendSnap.host.memUsedPct !== null
                      ? `${Math.round(backendSnap.host.memUsedPct)}%`
                      : '—'}{' '}
                    / {backendSnap.runtime.heapAllocMb.toFixed(0)}MB
                  </span>
                  <span>DB Ping/Pool:</span>
                  <span className="text-right text-slate-100">
                    {fmtMs(backendSnap.database.pingMs)} ({backendSnap.database.inUse}/
                    {backendSnap.database.open})
                  </span>
                  <span>Rooms / Drops:</span>
                  <span className="text-right text-slate-100">
                    {backendSnap.rooms.length} /{' '}
                    {backendSnap.rooms.reduce((acc, r) => acc + r.droppedFrames, 0)}
                  </span>
                </div>
              ) : (
                <p className="text-[10px] font-mono text-slate-500">Polling Pi 5…</p>
              )}
            </div>
          </div>

          {/* Quick Top-5 Slowest Client API Calls Preview */}
          <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[10px] font-mono">
              <span className="uppercase tracking-wider text-cyan-300 font-semibold">
                Slowest API Calls (Client Total = Server + Cloudflare/Net)
              </span>
              <span className="text-slate-500">
                {clientSnap.http.totalRequests} req / {clientSnap.http.totalErrors} err
              </span>
            </div>
            {clientSnap.http.routes.length === 0 ? (
              <div className="text-[10px] font-mono text-slate-500 py-1">
                Open a menu or modal to capture live REST timings…
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[10px] font-mono tabular-nums border-collapse">
                  <thead>
                    <tr className="text-slate-500 border-b border-white/[0.08] text-left">
                      <th className="py-1 pr-2 font-normal">Endpoint</th>
                      <th className="py-1 px-1.5 text-right font-normal">p95</th>
                      <th className="py-1 px-1.5 text-right font-normal">Server</th>
                      <th className="py-1 px-1.5 text-right font-normal">Net/CF</th>
                      <th className="py-1 pl-1.5 text-right font-normal">Cnt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientSnap.http.routes.slice(0, 5).map((r) => (
                      <tr
                        key={`${r.method} ${r.path}`}
                        className="border-b border-white/[0.04] text-slate-200"
                      >
                        <td className="py-1 pr-2 truncate max-w-[200px]" title={`${r.method} ${r.path}`}>
                          <span className="text-slate-500 mr-1">{r.method}</span>
                          {r.path}
                        </td>
                        <td
                          className={cn(
                            'py-1 px-1.5 text-right font-semibold',
                            TONE_TEXT[metricTone(r.p95TotalMs, 250, 700)]
                          )}
                        >
                          {fmtMs(r.p95TotalMs)}
                        </td>
                        <td className="py-1 px-1.5 text-right text-emerald-300">
                          {fmtMs(r.avgServerMs)}
                        </td>
                        <td className="py-1 px-1.5 text-right text-amber-300">
                          {fmtMs(r.avgNetworkMs)}
                        </td>
                        <td className="py-1 pl-1.5 text-right text-slate-400">{r.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>

        {/* TAB 2: HTTP / MODALS WATERFALL */}
        <TabsContent value="http" className="mt-2 flex flex-col gap-2.5">
          <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 font-semibold">
              Per-Route Latency Breakdown (Client View)
            </div>
            {clientSnap.http.routes.length === 0 ? (
              <div className="text-[10px] font-mono text-slate-500 py-1">
                No backend API requests captured yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[10px] font-mono tabular-nums border-collapse">
                  <thead>
                    <tr className="text-slate-500 border-b border-white/[0.08] text-left">
                      <th className="py-1 pr-2 font-normal">Route</th>
                      <th className="py-1 px-1.5 text-right font-normal">Avg</th>
                      <th className="py-1 px-1.5 text-right font-normal">p95</th>
                      <th className="py-1 px-1.5 text-right font-normal">Max</th>
                      <th className="py-1 px-1.5 text-right font-normal">Server</th>
                      <th className="py-1 px-1.5 text-right font-normal">Net/CF</th>
                      <th className="py-1 pl-1.5 text-right font-normal">N</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientSnap.http.routes.map((r) => (
                      <tr
                        key={`${r.method} ${r.path}`}
                        className="border-b border-white/[0.04] text-slate-200"
                      >
                        <td className="py-1 pr-2 truncate max-w-[180px]" title={`${r.method} ${r.path}`}>
                          <span className="text-slate-500 mr-1">{r.method}</span>
                          {r.path}
                        </td>
                        <td className="py-1 px-1.5 text-right">{fmtMs(r.avgTotalMs)}</td>
                        <td
                          className={cn(
                            'py-1 px-1.5 text-right font-semibold',
                            TONE_TEXT[metricTone(r.p95TotalMs, 250, 700)]
                          )}
                        >
                          {fmtMs(r.p95TotalMs)}
                        </td>
                        <td className="py-1 px-1.5 text-right text-slate-400">
                          {fmtMs(r.maxTotalMs)}
                        </td>
                        <td className="py-1 px-1.5 text-right text-emerald-300">
                          {fmtMs(r.avgServerMs)}
                        </td>
                        <td className="py-1 px-1.5 text-right text-amber-300">
                          {fmtMs(r.avgNetworkMs)}
                        </td>
                        <td className="py-1 pl-1.5 text-right text-slate-400">{r.count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
            <div className="text-[10px] font-mono uppercase tracking-wider text-slate-300 font-semibold">
              Recent Requests (Newest First)
            </div>
            {clientSnap.http.recent.length === 0 ? (
              <div className="text-[10px] font-mono text-slate-500 py-1">No requests yet.</div>
            ) : (
              <div className="max-h-56 overflow-y-auto menu-scroll">
                <table className="w-full text-[10px] font-mono tabular-nums border-collapse">
                  <thead>
                    <tr className="text-slate-500 border-b border-white/[0.08] text-left">
                      <th className="py-1 pr-2 font-normal">Time</th>
                      <th className="py-1 pr-2 font-normal">Path</th>
                      <th className="py-1 px-1 text-right font-normal">St</th>
                      <th className="py-1 px-1 text-right font-normal">Total</th>
                      <th className="py-1 px-1 text-right font-normal">Srv</th>
                      <th className="py-1 pl-1 text-right font-normal">Net</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clientSnap.http.recent.slice(0, 30).map((req) => (
                      <tr
                        key={req.id}
                        className="border-b border-white/[0.04] text-slate-200"
                      >
                        <td className="py-1 pr-2 text-slate-500 whitespace-nowrap">
                          {fmtClock(req.timestampMs)}
                        </td>
                        <td className="py-1 pr-2 truncate max-w-[160px]" title={`${req.method} ${req.path}`}>
                          <span className="text-slate-500 mr-1">{req.method}</span>
                          {req.path}
                        </td>
                        <td
                          className={cn(
                            'py-1 px-1 text-right',
                            req.ok ? 'text-emerald-300' : 'text-rose-300'
                          )}
                        >
                          {req.status || 'ERR'}
                        </td>
                        <td
                          className={cn(
                            'py-1 px-1 text-right font-semibold',
                            TONE_TEXT[metricTone(req.totalMs, 250, 700)]
                          )}
                        >
                          {fmtMs(req.totalMs)}
                        </td>
                        <td className="py-1 px-1 text-right text-emerald-300">
                          {fmtMs(req.serverMs)}
                        </td>
                        <td className="py-1 pl-1 text-right text-amber-300">
                          {fmtMs(req.networkMs)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </TabsContent>

        {/* TAB 3: UI MAIN THREAD & WEBSOCKET STREAM */}
        <TabsContent value="client" className="mt-2 flex flex-col gap-2.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {/* Main Thread & Renderer */}
            <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 font-semibold">
                Frontend Main Thread &amp; Hover Paint
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono tabular-nums text-slate-400">
                <span>FPS / Frame Avg:</span>
                <span className="text-right text-slate-100">
                  {mt.fps > 0 ? `${mt.fps.toFixed(1)} FPS` : '—'} ({fmtMs(mt.frameMs.avg)})
                </span>
                <span>Frame p95 / Max:</span>
                <span className="text-right text-slate-100">
                  {fmtMs(mt.frameMs.p95)} / {fmtMs(mt.frameMs.max)}
                </span>
                <span>Pointer→Paint Avg/p95/Max:</span>
                <span className="text-right text-slate-100">
                  {mt.pointerToPaintMs.count > 0
                    ? `${fmtMs(mt.pointerToPaintMs.avg)} / ${fmtMs(mt.pointerToPaintMs.p95)} / ${fmtMs(mt.pointerToPaintMs.max)}`
                    : '—'}
                </span>
                <span>Event-Loop Lag Avg/Max:</span>
                <span className="text-right text-slate-100">
                  {fmtMs(mt.eventLoopLagMs.avg)} / {fmtMs(mt.eventLoopLagMs.max)}
                </span>
                <span>Long Tasks (&gt;50ms):</span>
                <span className="text-right text-slate-100">
                  {mt.longTaskSupported
                    ? `${mt.longTaskCount} (max ${fmtMs(mt.longTaskMaxMs)}, sum ${fmtMs(mt.longTaskTotalMs)})`
                    : 'Unsupported in WebView'}
                </span>
                <span>MenuSpaceBackdrop (2D):</span>
                <span className="text-right text-slate-100">
                  {mt.menuBackdropMounted
                    ? `ON · avg ${fmtMs(mt.menuBackdropDrawMs.avg)} / p95 ${fmtMs(mt.menuBackdropDrawMs.p95)}`
                    : 'Unmounted'}
                </span>
                <span>ArenaViewport ({rendererMode}):</span>
                <span className="text-right text-slate-100">
                  {mt.arenaViewportMounted
                    ? `ON · avg ${fmtMs(mt.arenaViewportRenderMs.avg)} / p95 ${fmtMs(mt.arenaViewportRenderMs.p95)}`
                    : 'Unmounted'}
                </span>
                <span>DPR / JS Heap:</span>
                <span className="text-right text-slate-100">
                  {resolutionScale.toFixed(2)}x (eff {gpu.effectiveDpr}x / sys {gpu.devicePixelRatio}x
                  {gpu.autoScaleCapped ? ' capped' : ''}) /{' '}
                  {mt.jsHeapUsedMb !== null ? `${mt.jsHeapUsedMb.toFixed(0)} MB` : 'N/A'}
                </span>
                <span>Canvas Backing:</span>
                <span className="text-right text-slate-100">
                  {gpu.canvasWidth > 0 ? `${gpu.canvasWidth}×${gpu.canvasHeight}` : '—'}
                </span>
                <span>GPU Renderer:</span>
                <span
                  className={cn(
                    'text-right truncate',
                    gpu.isSoftwareRenderer ? 'text-rose-300 font-semibold' : 'text-slate-100'
                  )}
                  title={gpu.webglRenderer ?? 'Unavailable'}
                >
                  {gpu.webglRenderer
                    ? `${gpu.isSoftwareRenderer ? '[SW] ' : ''}${gpu.webglRenderer}`
                    : gpu.backend === 'canvas2d'
                    ? 'Canvas2D'
                    : '—'}
                </span>
              </div>
            </div>

            {/* WebSocket Stream */}
            <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
              <div className="text-[10px] font-mono uppercase tracking-wider text-sky-300 font-semibold">
                Arena Binary WebSocket Stream
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono tabular-nums text-slate-400">
                <span>Status / Room:</span>
                <span className="text-right text-slate-100">
                  {ws.status} {ws.roomId ? `(${ws.roomId})` : ''}
                </span>
                <span>Effective Server Tick:</span>
                <span className="text-right text-slate-100">
                  {ws.effectiveServerTickHz > 0 ? `${ws.effectiveServerTickHz.toFixed(1)} Hz` : '—'}{' '}
                  (t={ws.lastTick})
                </span>
                <span>Arrival Gap Avg/p95/Max:</span>
                <span className="text-right text-slate-100">
                  {ws.arrivalGapMs.count > 0
                    ? `${fmtMs(ws.arrivalGapMs.avg)} / ${fmtMs(ws.arrivalGapMs.p95)} / ${fmtMs(ws.arrivalGapMs.max)}`
                    : '—'}
                </span>
                <span>renderDelay / Margin:</span>
                <span className="text-right text-slate-100">
                  {Math.round(activeDelayMs)}ms ({adaptiveRenderDelay ? `auto ≥${renderDelay}` : 'fixed'}) /{' '}
                  {headroomMs !== null ? `${headroomMs >= 0 ? '+' : ''}${headroomMs}ms` : '—'}
                </span>
                <span>Starved / Max Extrap:</span>
                <span
                  className={cn(
                    'text-right',
                    ws.bufferStarvationCount > 0 ? 'text-amber-300' : 'text-slate-100'
                  )}
                >
                  {ws.bufferStarvationCount} ({fmtMs(ws.maxExtrapolationMs)})
                </span>
                <span>Frame Size Last / Max:</span>
                <span className="text-right text-slate-100">
                  {fmtBytes(ws.lastFrameBytes)} / {fmtBytes(ws.maxFrameBytes)}
                </span>
                <span>Bandwidth / Frames:</span>
                <span className="text-right text-slate-100">
                  {ws.kbps.toFixed(1)} KB/s · {ws.totalFrames} rx ({ws.coalescedFrames} coalesced)
                </span>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* TAB 4: PI 5 SERVER, DB & ROOMS (ADMIN ONLY) */}
        <TabsContent value="server" className="mt-2 flex flex-col gap-2.5">
          {adminRestricted ? (
            <div className="bg-[#040814]/88 border border-amber-400/30 p-4 text-center flex flex-col items-center gap-1.5">
              <Lock className="size-5 text-amber-300" />
              <div className="text-xs font-display font-bold uppercase tracking-wider text-amber-200">
                Admin Access Required
              </div>
              <p className="text-[11px] font-mono text-slate-400 max-w-md">
                Pi 5 hardware vitals, Go runtime stats, PostgreSQL pool metrics, and authoritative
                60Hz room telemetry are restricted to{' '}
                <span className="text-amber-300">dev_tester, house_admin, and super_admin</span>{' '}
                sessions.
              </p>
            </div>
          ) : backendError ? (
            <div className="bg-rose-500/10 border border-rose-400/35 p-3 text-xs font-mono text-rose-200">
              Backend telemetry error: {backendError}
            </div>
          ) : !backendSnap ? (
            <div className="bg-[#040814]/88 border border-white/[0.08] p-3 text-xs font-mono text-slate-400">
              Loading Raspberry Pi 5 server snapshot…
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {/* Pi 5 Host + Go Runtime */}
                <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300 font-semibold flex items-center gap-1">
                    <Cpu className="size-3" />
                    Host &amp; Go Runtime ({backendSnap.host.hostname || backendSnap.host.goarch})
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono tabular-nums text-slate-400">
                    <span>Platform / Uptime:</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.host.goos}/{backendSnap.host.goarch} ({backendSnap.host.numCpu}c) ·{' '}
                      {fmtUptime(backendSnap.runtime.uptimeSec)}
                    </span>
                    <span>CPU Temp / Clock:</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.host.cpuTempC !== null ? `${backendSnap.host.cpuTempC}°C` : 'N/A'} ·{' '}
                      {backendSnap.host.cpuFreqMHz !== null
                        ? `${Math.round(backendSnap.host.cpuFreqMHz)}/${Math.round(
                            backendSnap.host.cpuMaxFreqMHz ?? backendSnap.host.cpuFreqMHz
                          )} MHz`
                        : 'N/A'}
                    </span>
                    <span>Load (1 / 5 / 15m):</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.host.load1 !== null
                        ? `${backendSnap.host.load1} / ${backendSnap.host.load5} / ${backendSnap.host.load15}`
                        : 'N/A'}
                    </span>
                    <span>System RAM / RSS:</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.host.memUsedMb !== null
                        ? `${Math.round(backendSnap.host.memUsedMb)}/${Math.round(
                            backendSnap.host.memTotalMb ?? 0
                          )} MB (${Math.round(backendSnap.host.memUsedPct ?? 0)}%)`
                        : 'N/A'}{' '}
                      · RSS {backendSnap.host.processRssMb !== null ? `${Math.round(backendSnap.host.processRssMb)}MB` : '—'}
                    </span>
                    <span>Go Goroutines / Heap:</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.runtime.goroutines} gor · {backendSnap.runtime.heapAllocMb} /{' '}
                      {backendSnap.runtime.heapSysMb} MB
                    </span>
                    <span>Go GC (Cnt / Last / Max):</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.runtime.numGc} · {fmtMs(backendSnap.runtime.lastGcPauseMs)} ·{' '}
                      {fmtMs(backendSnap.runtime.recentGcMaxPauseMs ?? backendSnap.runtime.lastGcPauseMs)}
                    </span>
                  </div>
                </div>

                {/* PostgreSQL Pool */}
                <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-300 font-semibold flex items-center gap-1">
                    <Database className="size-3" />
                    PostgreSQL Pool
                  </div>
                  <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] font-mono tabular-nums text-slate-400">
                    <span>Status / Live Ping:</span>
                    <span
                      className={cn(
                        'text-right font-semibold',
                        backendSnap.database.connected ? 'text-emerald-300' : 'text-rose-300'
                      )}
                    >
                      {backendSnap.database.connected ? 'CONNECTED' : 'DISCONNECTED'} ·{' '}
                      {fmtMs(backendSnap.database.pingMs)}
                    </span>
                    <span>Open / InUse / Idle:</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.database.open} / {backendSnap.database.inUse} /{' '}
                      {backendSnap.database.idle} (max {backendSnap.database.maxOpen || 'unlim'})
                    </span>
                    <span>Pool Waits / Wait Ms:</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.database.waitCount} / {fmtMs(backendSnap.database.waitDurationMs)}
                    </span>
                    <span>Server HTTP Total / Err:</span>
                    <span className="text-right text-slate-100">
                      {backendSnap.http.totalRequests} / {backendSnap.http.totalErrors}
                    </span>
                  </div>
                </div>
              </div>

              {/* Active 60Hz Arena Rooms */}
              <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
                <div className="text-[10px] font-mono uppercase tracking-wider text-cyan-300 font-semibold">
                  Active 60Hz Arena Rooms ({backendSnap.rooms.length})
                </div>
                {backendSnap.rooms.length === 0 ? (
                  <div className="text-[10px] font-mono text-slate-500">No active rooms on server.</div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[10px] font-mono tabular-nums border-collapse">
                      <thead>
                        <tr className="text-slate-500 border-b border-white/[0.08] text-left">
                          <th className="py-1 pr-2 font-normal">Room</th>
                          <th className="py-1 px-1.5 text-right font-normal">Hz</th>
                          <th className="py-1 px-1.5 text-right font-normal">Tick avg/p95/max</th>
                          <th className="py-1 px-1.5 text-right font-normal">WS Q / wr</th>
                          <th className="py-1 px-1.5 text-right font-normal">Units/P</th>
                          <th className="py-1 px-1.5 text-right font-normal">Payload</th>
                          <th className="py-1 pl-1.5 text-right font-normal">Ovr/Drp</th>
                        </tr>
                      </thead>
                      <tbody>
                        {backendSnap.rooms.map((rm) => (
                          <tr
                            key={rm.roomId}
                            className="border-b border-white/[0.04] text-slate-200"
                          >
                            <td className="py-1 pr-2 whitespace-nowrap">
                              <span className="text-cyan-200">{rm.roomId}</span>{' '}
                              <span className="text-slate-500 uppercase">{rm.phase}</span>
                            </td>
                            <td className="py-1 px-1.5 text-right">{rm.effectiveTickHz.toFixed(1)}</td>
                            <td
                              className={cn(
                                'py-1 px-1.5 text-right',
                                TONE_TEXT[metricTone(rm.maxTickMs, 12, 16.67)]
                              )}
                            >
                              {fmtMs(rm.avgTickMs)} / {fmtMs(rm.p95TickMs)} / {fmtMs(rm.maxTickMs)}
                            </td>
                            <td className="py-1 px-1.5 text-right text-slate-300">
                              {rm.wsQueueDepth ?? 0} / {fmtMs(rm.wsAvgWriteMs)}
                            </td>
                            <td className="py-1 px-1.5 text-right">
                              {rm.units}/{rm.projectiles}
                            </td>
                            <td className="py-1 px-1.5 text-right">
                              {fmtBytes(rm.lastPayloadBytes)}
                            </td>
                            <td
                              className={cn(
                                'py-1 pl-1.5 text-right',
                                rm.tickOverruns > 0 || rm.droppedFrames > 0
                                  ? 'text-amber-300 font-semibold'
                                  : 'text-slate-400'
                              )}
                            >
                              {rm.tickOverruns}/{rm.droppedFrames}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Server-Side Route Timings */}
              {backendSnap.http.routes.length > 0 && (
                <div className="bg-[#040814]/88 border border-white/[0.08] p-2.5 flex flex-col gap-1.5">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-slate-300 font-semibold">
                    Server-Side Go Handler Latencies (Excludes Cloudflare Tunnel)
                  </div>
                  <div className="overflow-x-auto max-h-40 overflow-y-auto menu-scroll">
                    <table className="w-full text-[10px] font-mono tabular-nums border-collapse">
                      <thead>
                        <tr className="text-slate-500 border-b border-white/[0.08] text-left">
                          <th className="py-1 pr-2 font-normal">Route</th>
                          <th className="py-1 px-1.5 text-right font-normal">Avg</th>
                          <th className="py-1 px-1.5 text-right font-normal">p95</th>
                          <th className="py-1 px-1.5 text-right font-normal">Max</th>
                          <th className="py-1 px-1.5 text-right font-normal">Size</th>
                          <th className="py-1 pl-1.5 text-right font-normal">N</th>
                        </tr>
                      </thead>
                      <tbody>
                        {backendSnap.http.routes.slice(0, 12).map((r) => (
                          <tr
                            key={`${r.method} ${r.path}`}
                            className="border-b border-white/[0.04] text-slate-200"
                          >
                            <td className="py-1 pr-2 truncate max-w-[180px]" title={`${r.method} ${r.path}`}>
                              <span className="text-slate-500 mr-1">{r.method}</span>
                              {r.path}
                            </td>
                            <td className="py-1 px-1.5 text-right">{fmtMs(r.avgMs)}</td>
                            <td className="py-1 px-1.5 text-right text-emerald-300">
                              {fmtMs(r.p95Ms)}
                            </td>
                            <td className="py-1 px-1.5 text-right text-slate-400">
                              {fmtMs(r.maxMs)}
                            </td>
                            <td className="py-1 px-1.5 text-right text-slate-400">
                              {fmtBytes(r.avgBytes)}
                            </td>
                            <td className="py-1 pl-1.5 text-right text-slate-400">{r.count}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
};
