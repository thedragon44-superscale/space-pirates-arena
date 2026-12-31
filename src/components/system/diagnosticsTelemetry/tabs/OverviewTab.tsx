// src/components/system/diagnosticsTelemetry/tabs/OverviewTab.tsx
import React from 'react';
import { Activity, Globe, Lock, Radio, Server } from 'lucide-react';
import type {
  BackendTelemetrySnapshot,
  ClientDiagnosticsSnapshot,
} from '../../../../services/diagnosticsCollector';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { TelemetryWell, type TelemetryWellTone } from '@/components/ui/tactical';
import { TONE_TEXT, fmtMs, metricTone, type HealthTone } from '../formatters';
import type { DiagnosticsHealthResult } from '../healthTones';

const WELL_TONE: Record<HealthTone, TelemetryWellTone> = {
  good: 'emerald',
  warn: 'amber',
  bad: 'danger',
  muted: 'default',
};

export interface OverviewTabProps {
  clientSnap: ClientDiagnosticsSnapshot;
  backendSnap: BackendTelemetrySnapshot | null;
  compact: boolean;
  adminRestricted: boolean;
  backendError: string | null;
  renderDelay: number;
  health: DiagnosticsHealthResult;
}

export const OverviewTab: React.FC<OverviewTabProps> = ({
  clientSnap,
  backendSnap,
  compact,
  adminRestricted,
  backendError,
  renderDelay,
  health,
}) => {
  const mt = clientSnap.mainThread;
  const ping = clientSnap.ping;
  const ws = clientSnap.websocket;
  const { uiTone, pingTone, wsTone, serverTone, headroomMs, piTemp } = health;

  return (
    <>
      <div
        className={cn(
          'grid gap-2',
          compact ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'
        )}
      >
        {/* Card 1: UI / Hover / Main Thread */}
        <TelemetryWell compact tone={WELL_TONE[uiTone]} contentClassName="p-2.5 flex flex-col gap-1.5">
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
        </TelemetryWell>

        {/* Card 2: Cloudflare Tunnel Ping */}
        <TelemetryWell compact tone={WELL_TONE[pingTone]} contentClassName="p-2.5 flex flex-col gap-1.5">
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
        </TelemetryWell>

        {/* Card 3: WebSocket Match Stream */}
        <TelemetryWell compact tone={WELL_TONE[wsTone]} contentClassName="p-2.5 flex flex-col gap-1.5">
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
        </TelemetryWell>

        {/* Card 4: Pi 5 Host & Backend (Admin Only) */}
        <TelemetryWell compact tone={WELL_TONE[serverTone]} contentClassName="p-2.5 flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono uppercase tracking-wider text-slate-300 flex items-center gap-1">
              <Server className="size-3 text-amber-300" />
              Pi 5 Backend
            </span>
            {adminRestricted ? (
              <Badge size="xs" variant="amber">
                <Lock className="size-2.5" />
                <span>Admin</span>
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
        </TelemetryWell>
      </div>

      {/* Quick Top-5 Slowest Client API Calls Preview */}
      <TelemetryWell compact contentClassName="p-2.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
          <span className="uppercase tracking-wider text-cyan-300 font-semibold truncate">
            Slowest API Calls (Client Total = Server + Cloudflare/Net)
          </span>
          <span className="text-slate-400 shrink-0 spa-tabular">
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
                    <td className="py-1 pr-2 truncate max-w-[220px]" title={`${r.method} ${r.path}`}>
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
      </TelemetryWell>
    </>
  );
};
