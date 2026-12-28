// src/components/spacePiratesArena/viewport/ArenaPerfHudOverlay.tsx
import React, { useEffect, useState } from 'react';
import { useDisplayConfigStore } from '../../../config/displayConfigResolver';
import { liveGraphicsRuntime, useGraphicsConfigStore } from '../../../config/graphicsConfig';

export const ArenaPerfHudOverlay: React.FC = React.memo(() => {
  const [snap, setSnap] = useState(() => {
    const eff = useDisplayConfigStore.getState().getEffectiveConfig();
    return {
      fps: 0,
      avgFrameMs: 0,
      activeScale: liveGraphicsRuntime.activeRenderScale,
      targetScale: eff.values.display.resolutionScale,
      p95GapMs: 0,
      delayMs: liveGraphicsRuntime.effectiveRenderDelayMs,
      netMode: eff.values.netcode.adaptiveRenderDelay ? 'adaptive' : 'fixed',
    };
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      const eff = useDisplayConfigStore.getState().getEffectiveConfig();
      const targetScale =
        eff.values.display.resolutionScale || useGraphicsConfigStore.getState().config.renderScale;
      setSnap({
        fps: Math.round(liveGraphicsRuntime.fps),
        avgFrameMs: Math.round(liveGraphicsRuntime.avgFrameMs * 10) / 10,
        activeScale: Math.round(liveGraphicsRuntime.activeRenderScale * 100) / 100,
        targetScale,
        p95GapMs: Math.round(liveGraphicsRuntime.arrivalGapP95Ms),
        delayMs: Math.round(liveGraphicsRuntime.effectiveRenderDelayMs),
        netMode: eff.values.netcode.adaptiveRenderDelay ? 'adaptive' : 'fixed',
      });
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
        <strong
          className={snap.activeScale < snap.targetScale ? 'text-[#ffb000]' : 'text-[#f4f5f0]'}
        >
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
        <span className="text-[#5c6475] uppercase ml-1">
          [{snap.netMode === 'high_jitter' ? 'JITTER' : snap.netMode}]
        </span>
      </span>
    </div>
  );
});
ArenaPerfHudOverlay.displayName = 'ArenaPerfHudOverlay';
