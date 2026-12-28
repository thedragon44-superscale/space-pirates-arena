// src/components/system/developerSettings/cards/DebugOverlaysCard.tsx
import React from 'react';
import { useSettingsStore } from '../../../../config/settingsStore';
import { TacticalFrame } from '@/components/ui/tactical';
import { getDebugVisibility } from '../searchUtils';
import { ToggleSwitchRow } from '../shared/ToggleSwitchRow';

export interface DebugOverlaysCardProps {
  normalizedFilter: string;
  className?: string;
}

export const DebugOverlaysCard: React.FC<DebugOverlaysCardProps> = ({
  normalizedFilter,
  className,
}) => {
  const debugCollisions = useSettingsStore((s) => s.debugCollisions);
  const debugRadarRanges = useSettingsStore((s) => s.debugRadarRanges);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const vis = getDebugVisibility(normalizedFilter);
  if (!vis.visible) return null;

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="amber"
      className={className}
      contentClassName="p-5 gap-4"
    >
      <div className="border-b border-[var(--spa-border-dim)] pb-3">
        <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-amber-hot)] leading-none">
          Debug Overlays &amp; Viewports
        </h2>
        <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
          Toggle collision wireframes and sensor telemetry rings.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {(vis.showAll || vis.dCollisions) && (
          <ToggleSwitchRow
            title="Collision Wireframes"
            description="Bounding boxes for ships and hazards."
            checked={debugCollisions}
            onChange={(v) => setSetting('debugCollisions', v)}
          />
        )}
        {(vis.showAll || vis.dRadar) && (
          <ToggleSwitchRow
            title="Radar & Aggro Ranges"
            description="Vision and engagement rings."
            checked={debugRadarRanges}
            onChange={(v) => setSetting('debugRadarRanges', v)}
          />
        )}
      </div>
    </TacticalFrame>
  );
};
