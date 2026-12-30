// src/components/system/developerSettings/cards/SimulationParticlesCard.tsx
import React from 'react';
import { useDisplayConfigStore } from '../../../../config/displayConfigResolver';
import { useSettingsStore } from '../../../../config/settingsStore';
import {
  TacticalFrame,
  TelemetryWell,
  UnitSpriteShowcase,
} from '@/components/ui/tactical';
import { TacticalSliderField } from '@/components/shared/deckUi';
import { SIM_UNITS } from '../constants';
import { getSimVisibility } from '../searchUtils';
import { WipBadge } from '../shared/WipBadge';
import { useEffectiveDisplay } from '../shared/useEffectiveDisplay';

export interface SimulationParticlesCardProps {
  normalizedFilter: string;
  className?: string;
}

export const SimulationParticlesCard: React.FC<SimulationParticlesCardProps> = ({
  normalizedFilter,
  className,
}) => {
  const aiUpdateIntervalTicks = useSettingsStore((s) => s.aiUpdateIntervalTicks);
  const setSetting = useSettingsStore((s) => s.setSetting);
  const setUserDisplaySetting = useDisplayConfigStore((s) => s.setUserSetting);
  const { effectiveDisplay } = useEffectiveDisplay();

  const vis = getSimVisibility(normalizedFilter);
  if (!vis.visible) return null;

  const effectiveParticleDensity = effectiveDisplay.values.renderPasses.particleDensity;

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="magenta"
      className={className}
      contentClassName="p-5 gap-4"
    >
      <div className="border-b border-[var(--spa-border-dim)] pb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-magenta)] leading-none">
            Simulation &amp; Particles
          </h2>
          <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
            Manage particle emitters and AI tick scaling.
          </p>
        </div>
        <UnitSpriteShowcase mode="card" units={SIM_UNITS} className="w-10 h-9 shrink-0" />
      </div>

      <div className="flex flex-col gap-3">
        {(vis.showAll || vis.sParticles) && (
          <TelemetryWell contentClassName="px-3.5 py-3 font-sans">
            <TacticalSliderField
              label="Particle Density Multiplier"
              accent="magenta"
              min={0.1}
              max={1.5}
              step={0.05}
              unit="×"
              value={effectiveParticleDensity}
              onChange={(next) => {
                const rounded = Number(next.toFixed(2));
                setUserDisplaySetting('particleDensity', rounded);
                setSetting('particleDensityMultiplier', rounded);
              }}
            />
          </TelemetryWell>
        )}

        {(vis.showAll || vis.sAiTick) && (
          <TelemetryWell className="opacity-80" contentClassName="px-3.5 py-3 font-sans">
            <div className="flex items-center mb-1">
              <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)]">
                Experimental Simulation
              </span>
              <WipBadge />
            </div>
            <TacticalSliderField
              label="AI Tick Interval Skip"
              accent="magenta"
              min={1}
              max={5}
              step={1}
              integer
              unit="t"
              value={aiUpdateIntervalTicks}
              onChange={(next) => setSetting('aiUpdateIntervalTicks', next)}
            />
          </TelemetryWell>
        )}
      </div>
    </TacticalFrame>
  );
};
