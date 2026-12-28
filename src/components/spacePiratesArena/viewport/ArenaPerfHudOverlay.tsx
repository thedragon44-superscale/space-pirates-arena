// src/components/spacePiratesArena/viewport/ArenaPerfHudOverlay.tsx
import React, { useEffect, useState } from 'react';
import { useDisplayConfigStore } from '../../../config/displayConfigResolver';
import { liveGraphicsRuntime, useGraphicsConfigStore } from '../../../config/graphicsConfig';

type PerfHudNetMode = 'adaptive' | 'fixed' | 'high_jitter';

const HIGH_JITTER_P95_THRESHOLD_MS = 100;

function readPerfSnapshot(): {
  fps: number;
  avgFrameMs: number;
  activeScale: number;
  targetScale: number;
  scaleClamped: boolean;
  p95GapMs: number;
  delayMs: number;
  netMode: PerfHudNetMode;
} {
  const eff = useDisplayConfigStore.getState().getEffectiveConfig();
  const gfxCfg = useGraphicsConfigStore.getState().config;
  const activeScale = Math.round(eff.values.display.effectiveDpr * 100) / 100;
  // Compare effective backing DPR against the nominal uncapped target DPR (min(resolutionScale, dprCap))
  // so HiDPI displays hitting their configured dprCap are not falsely flagged as DRS-clamped.
  const targetScale =
    Math.round(
      Math.min(eff.values.display.resolutionScale, eff.values.display.dprCap) * 100
    ) / 100;
  const scaleClamped =
    eff.sources.effectiveDpr === 'drs_clamp' || activeScale < targetScale - 0.01;
  const p95GapMs = Math.round(liveGraphicsRuntime.arrivalGapP95Ms);
  const netMode: PerfHudNetMode = eff.values.netcode.adaptiveRenderDelay
    ? p95GapMs >= HIGH_JITTER_P95_THRESHOLD_MS
      ? 'high_jitter'
      : 'adaptive'
    : gfxCfg.netSmoothing === 'high_jitter' || eff.values.netcode.renderDelayMs >= 150
    ? 'high_jitter'
    : 'fixed';

  return {
    fps: Math.round(liveGraphicsRuntime.fps),
    avgFrameMs: Math.round(liveGraphicsRuntime.avgFrameMs * 10) / 10,
    activeScale,
    targetScale,
    scaleClamped,
    p95GapMs,
    delayMs: Math.round(liveGraphicsRuntime.effectiveRenderDelayMs),
    netMode,
  };
}

export const ArenaPerfHudOverlay: React.FC = React.memo(() => {
  const [snap, setSnap] = useState(readPerfSnapshot);

  useEffect(() => {
    const id = window.setInterval(() => {
      setSnap(readPerfSnapshot());
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div
      aria-label="Performance Telemetry Overlay"
      className="pointer-events-none absolute top-2.5 left-2.5 z-20 bg-[#06070a]/90 border-2 border-[#2b3040] px-2.5 py-1.5 shadow-[3px_3px_0px_#000000] font-mono text-[10px] leading-tight text-[#f4f5f0] spa-tabular flex items-center gap-3"
    >
      <span>
        <strong
          className={
            snap.fps >= 55
              ? 'text-[#22f59e]'
              : snap.fps >= 30
              ? 'text-[#ffb000]'
              : 'text-[#ff3b5c]'
          }
        >
          {snap.fps}
        </strong>{' '}
        <span className="text-[#9aa3b5]">FPS</span>
      </span>
      <span>
        <strong className="text-[#00e5ff]">{snap.avgFrameMs.toFixed(1)}</strong>
        <span className="text-[#9aa3b5]">ms</span>
      </span>
      <span>
        <span className="text-[#9aa3b5]">SCALE </span>
        <strong className={snap.scaleClamped ? 'text-[#ffb000]' : 'text-[#f4f5f0]'}>
          {snap.activeScale.toFixed(2)}x
        </strong>
      </span>
      <span>
        <span className="text-[#9aa3b5]">WS p95 </span>
        <strong className="text-[#00e5ff]">{snap.p95GapMs}ms</strong>
      </span>
      <span>
        <span className="text-[#9aa3b5]">DELAY </span>
        <strong className="text-[#22f59e]">{snap.delayMs}ms</strong>
        <span
          className={
            snap.netMode === 'high_jitter'
              ? 'text-[#ffb000] uppercase ml-1'
              : 'text-[#5c6475] uppercase ml-1'
          }
        >
          [{snap.netMode === 'high_jitter' ? 'JITTER' : snap.netMode}]
        </span>
      </span>
    </div>
  );
});
ArenaPerfHudOverlay.displayName = 'ArenaPerfHudOverlay';
