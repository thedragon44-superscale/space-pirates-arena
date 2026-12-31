// src/components/system/diagnosticsTelemetry/tabs/ClientStreamTab.tsx
import React from 'react';
import type { ClientDiagnosticsSnapshot } from '../../../../services/diagnosticsCollector';
import { cn } from '@/lib/utils';
import { TelemetryWell } from '@/components/ui/tactical';
import { fmtBytes, fmtMs } from '../formatters';

export interface ClientStreamTabProps {
  clientSnap: ClientDiagnosticsSnapshot;
  rendererMode: string;
  resolutionScale: number;
  renderDelay: number;
  adaptiveRenderDelay: boolean;
  activeDelayMs: number;
  headroomMs: number | null;
}

export const ClientStreamTab: React.FC<ClientStreamTabProps> = ({
  clientSnap,
  rendererMode,
  resolutionScale,
  renderDelay,
  adaptiveRenderDelay,
  activeDelayMs,
  headroomMs,
}) => {
  const mt = clientSnap.mainThread;
  const gpu = clientSnap.renderer;
  const ws = clientSnap.websocket;

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
      {/* Main Thread & Renderer */}
      <TelemetryWell compact tone="cyan" contentClassName="p-2.5 flex flex-col gap-1.5">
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
      </TelemetryWell>

      {/* WebSocket Stream */}
      <TelemetryWell compact tone="cyan" contentClassName="p-2.5 flex flex-col gap-1.5">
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
      </TelemetryWell>
    </div>
  );
};
