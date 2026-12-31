// src/components/system/diagnosticsTelemetry/tabs/PiServerTab.tsx
import React from 'react';
import { Cpu, Database, Lock } from 'lucide-react';
import type { BackendTelemetrySnapshot } from '../../../../services/diagnosticsCollector';
import { cn } from '@/lib/utils';
import { TelemetryWell } from '@/components/ui/tactical';
import { TONE_TEXT, fmtBytes, fmtMs, fmtUptime, metricTone } from '../formatters';

export interface PiServerTabProps {
  backendSnap: BackendTelemetrySnapshot | null;
  adminRestricted: boolean;
  backendError: string | null;
}

export const PiServerTab: React.FC<PiServerTabProps> = ({
  backendSnap,
  adminRestricted,
  backendError,
}) => {
  if (adminRestricted) {
    return (
      <TelemetryWell compact tone="amber" contentClassName="p-4 text-center flex flex-col items-center gap-1.5">
        <Lock className="size-5 text-amber-300" />
        <div className="text-xs font-display font-bold uppercase tracking-wider text-amber-200">
          Admin Access Required
        </div>
        <p className="text-[11px] font-mono text-slate-400 max-w-md">
          Pi 5 hardware vitals, Go runtime stats, PostgreSQL pool metrics, and authoritative 60Hz
          room telemetry are restricted to{' '}
          <span className="text-amber-300">dev_tester, house_admin, and super_admin</span> sessions.
        </p>
      </TelemetryWell>
    );
  }

  if (backendError) {
    return (
      <TelemetryWell compact tone="danger" contentClassName="p-3 text-xs font-mono text-rose-200">
        Backend telemetry error: {backendError}
      </TelemetryWell>
    );
  }

  if (!backendSnap) {
    return (
      <TelemetryWell compact contentClassName="p-3 text-xs font-mono text-slate-400">
        Loading Raspberry Pi 5 server snapshot…
      </TelemetryWell>
    );
  }

  return (
    <>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {/* Pi 5 Host + Go Runtime */}
        <TelemetryWell compact tone="amber" contentClassName="p-2.5 flex flex-col gap-1.5">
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
              · RSS{' '}
              {backendSnap.host.processRssMb !== null
                ? `${Math.round(backendSnap.host.processRssMb)}MB`
                : '—'}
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
        </TelemetryWell>

        {/* PostgreSQL Pool */}
        <TelemetryWell compact tone="emerald" contentClassName="p-2.5 flex flex-col gap-1.5">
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
        </TelemetryWell>
      </div>

      {/* Active 60Hz Arena Rooms */}
      <TelemetryWell compact contentClassName="p-2.5 flex flex-col gap-1.5">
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
      </TelemetryWell>

      {/* Server-Side Route Timings */}
      {backendSnap.http.routes.length > 0 && (
        <TelemetryWell compact contentClassName="p-2.5 flex flex-col gap-1.5">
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
        </TelemetryWell>
      )}
    </>
  );
};
