// src/components/system/diagnosticsTelemetry/tabs/HttpWaterfallTab.tsx
import React from 'react';
import type { ClientDiagnosticsSnapshot } from '../../../../services/diagnosticsCollector';
import { cn } from '@/lib/utils';
import { TelemetryWell } from '@/components/ui/tactical';
import { TONE_TEXT, fmtClock, fmtMs, metricTone } from '../formatters';

export interface HttpWaterfallTabProps {
  clientSnap: ClientDiagnosticsSnapshot;
}

export const HttpWaterfallTab: React.FC<HttpWaterfallTabProps> = ({ clientSnap }) => {
  return (
    <>
      <TelemetryWell compact contentClassName="p-2.5 flex flex-col gap-1.5">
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
      </TelemetryWell>

      <TelemetryWell compact contentClassName="p-2.5 flex flex-col gap-1.5">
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
      </TelemetryWell>
    </>
  );
};
