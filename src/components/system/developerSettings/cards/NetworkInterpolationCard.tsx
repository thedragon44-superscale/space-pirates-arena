// src/components/system/developerSettings/cards/NetworkInterpolationCard.tsx
import React from 'react';
import { useDisplayConfigStore } from '../../../../config/displayConfigResolver';
import { useSettingsStore } from '../../../../config/settingsStore';
import { TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { TacticalSliderField } from '@/components/shared/deckUi';
import { getNetworkVisibility } from '../searchUtils';
import { ToggleSwitchRow } from '../shared/ToggleSwitchRow';
import { WipBadge } from '../shared/WipBadge';
import { useEffectiveDisplay } from '../shared/useEffectiveDisplay';

export interface NetworkInterpolationCardProps {
  normalizedFilter: string;
  className?: string;
}

export const NetworkInterpolationCard: React.FC<NetworkInterpolationCardProps> = ({
  normalizedFilter,
  className,
}) => {
  const netSimulatedLatency = useSettingsStore((s) => s.netSimulatedLatency);
  const setSetting = useSettingsStore((s) => s.setSetting);
  const setUserDisplaySetting = useDisplayConfigStore((s) => s.setUserSetting);
  const { effectiveDisplay } = useEffectiveDisplay();

  const vis = getNetworkVisibility(normalizedFilter);
  if (!vis.visible) return null;

  const effectiveRenderDelay = effectiveDisplay.values.netcode.renderDelayMs;
  const effectiveAdaptiveRenderDelay = effectiveDisplay.values.netcode.adaptiveRenderDelay;

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="cyan"
      className={className}
      contentClassName="p-5 gap-4"
    >
      <div className="border-b border-[var(--spa-border-dim)] pb-3">
        <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] leading-none">
          Network &amp; Client Interpolation
        </h2>
        <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
          Tune buffer latencies and connection smoothing parameters.
        </p>
      </div>

      <div className="flex flex-col gap-3">
        {(vis.showAll || vis.nAdaptive) && (
          <ToggleSwitchRow
            title={`Adaptive Render Delay (${effectiveDisplay.sources.adaptiveRenderDelay})`}
            description="Smoothly expands interpolation buffer within server bounds during WAN jitter or TCP stalls. Disable for fixed-delay testing."
            checked={effectiveAdaptiveRenderDelay}
            onChange={(v) => {
              setUserDisplaySetting('adaptiveRenderDelay', v);
              setSetting('adaptiveRenderDelay', v);
            }}
          />
        )}

        {(vis.showAll || vis.nDelay) && (
          <TelemetryWell contentClassName="px-3.5 py-3 font-sans">
            <TacticalSliderField
              label={
                effectiveAdaptiveRenderDelay
                  ? `Minimum Interpolation Render Delay (${effectiveDisplay.sources.renderDelayMs})`
                  : `Fixed Interpolation Render Delay (${effectiveDisplay.sources.renderDelayMs})`
              }
              accent="cyan"
              min={effectiveDisplay.values.netcode.minRenderDelayMs}
              max={effectiveDisplay.values.netcode.maxRenderDelayMs}
              step={5}
              integer
              unit="ms"
              value={effectiveRenderDelay}
              onChange={(next) => {
                setUserDisplaySetting('renderDelay', next);
                setSetting('renderDelay', next);
              }}
              hint={`Clamped to server admin bounds (${effectiveDisplay.values.netcode.minRenderDelayMs}–${effectiveDisplay.values.netcode.maxRenderDelayMs}ms).`}
            />
          </TelemetryWell>
        )}

        {(vis.showAll || vis.nSimLatency) && (
          <TelemetryWell className="opacity-80" contentClassName="px-3.5 py-3 font-sans">
            <div className="flex items-center mb-1">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)]">
                Experimental Simulation
              </span>
              <WipBadge />
            </div>
            <TacticalSliderField
              label="Simulated Network Latency"
              accent="cyan"
              min={0}
              max={500}
              step={25}
              integer
              unit="ms"
              value={netSimulatedLatency}
              onChange={(next) => setSetting('netSimulatedLatency', next)}
            />
          </TelemetryWell>
        )}
      </div>
    </TacticalFrame>
  );
};
