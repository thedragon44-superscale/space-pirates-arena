// src/components/admin/cosmeticKitStudio/tabs/KitTrailTab.tsx
// Tab 4: Thruster Plume Colors, Ribbon Trail Style & Scale/Flicker/Core Sliders.

import React from 'react';
import { Flame } from 'lucide-react';
import {
  TacticalField,
  TacticalSelect,
  TacticalSliderField,
} from '@/components/admin/ui';
import { ColorFieldRow } from '../ColorFieldRow';
import { type KitTabUpdateProps, TRAIL_STYLE_OPTS } from '../cosmeticStudioUtils';

export const KitTrailTab: React.FC<KitTabUpdateProps> = ({
  draftKit,
  fx,
  updateField,
  updateFx,
}) => (
  <div className="flex flex-col gap-2.5">
    <TacticalField
      label="Plume Colors"
      helpKey="kit.trail.colors"
      headerRight={<Flame className="size-3 text-orange-400" />}
    >
      <ColorFieldRow
        label="Plume Core"
        value={draftKit.trailCoreHex}
        fallback="#e0f2fe"
        onChange={(hex) => updateField('trailCoreHex', hex)}
      />
      <ColorFieldRow
        label="Plume Outer Halo"
        value={draftKit.trailOuterHex}
        fallback="#22d3ee"
        onChange={(hex) => updateField('trailOuterHex', hex)}
      />
    </TacticalField>

    <TacticalField label="Ribbon Trail Style" helpKey="kit.trail.style">
      <TacticalSelect
        size="sm"
        accent="amber"
        value={String(draftKit.trailStyle)}
        options={TRAIL_STYLE_OPTS}
        onValueChange={(v) => updateField('trailStyle', Number(v))}
      />
    </TacticalField>

    <TacticalSliderField
      label="Width Scale"
      helpKey="kit.trail.widthScale"
      accent="amber"
      value={draftKit.trailWidthScale}
      min={0.3}
      max={2.5}
      step={0.05}
      unit="x"
      onChange={(v) => updateField('trailWidthScale', v)}
    />
    <TacticalSliderField
      label="Length Scale"
      helpKey="kit.trail.lengthScale"
      accent="amber"
      value={draftKit.trailLengthScale}
      min={0.3}
      max={2.5}
      step={0.05}
      unit="x"
      onChange={(v) => updateField('trailLengthScale', v)}
    />
    <TacticalSliderField
      label="Flicker Intensity"
      helpKey="kit.trail.flicker"
      accent="amber"
      value={fx.trailFlicker}
      min={0}
      max={1}
      step={0.02}
      onChange={(v) => updateFx('trailFlicker', v)}
    />
    <TacticalSliderField
      label="Core Ratio"
      helpKey="kit.trail.coreRatio"
      accent="amber"
      value={fx.trailCoreRatio}
      min={0.15}
      max={0.85}
      step={0.02}
      onChange={(v) => updateFx('trailCoreRatio', v)}
    />
  </div>
);
