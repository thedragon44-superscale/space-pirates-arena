// src/components/admin/cosmeticKitStudio/tabs/KitCombatFxTab.tsx
// Tab 5: Projectiles, Tracers, Muzzle & Signature Death FX.

import React from 'react';
import { Zap } from 'lucide-react';
import {
  TacticalField,
  TacticalSelect,
  TacticalSliderField,
} from '@/components/admin/ui';
import { ColorFieldRow } from '../ColorFieldRow';
import {
  DEATH_FX_OPTS,
  type KitTabUpdateProps,
  MUZZLE_STYLE_OPTS,
  PROJ_STYLE_OPTS,
} from '../cosmeticStudioUtils';

export const KitCombatFxTab: React.FC<KitTabUpdateProps> = ({
  draftKit,
  fx,
  updateField,
  updateFx,
}) => (
  <div className="flex flex-col gap-2.5">
    <TacticalField
      label="Weapon & Explosion Palette"
      helpKey="kit.combat.palette"
      headerRight={<Zap className="size-3 text-rose-400" />}
    >
      <ColorFieldRow
        label="Projectile Core"
        value={draftKit.projCoreHex}
        fallback="#ffffff"
        onChange={(hex) => updateField('projCoreHex', hex)}
      />
      <ColorFieldRow
        label="Projectile Glow"
        value={draftKit.projGlowHex}
        fallback="#38bdf8"
        onChange={(hex) => updateField('projGlowHex', hex)}
      />
      <ColorFieldRow
        label="Tracer Ribbon"
        value={draftKit.tracerHex}
        fallback="#38bdf8"
        onChange={(hex) => updateField('tracerHex', hex)}
      />
      <ColorFieldRow
        label="Muzzle Flash"
        value={draftKit.muzzleHex}
        fallback="#fbbf24"
        onChange={(hex) => updateField('muzzleHex', hex)}
      />
      <ColorFieldRow
        label="Explosion Primary"
        value={draftKit.explosionHex}
        fallback="#fb923c"
        onChange={(hex) => updateField('explosionHex', hex)}
      />
      <ColorFieldRow
        label="Explosion Secondary"
        value={fx.explosionSecondaryHex}
        fallback="#38bdf8"
        allowClear
        onChange={(hex) => updateFx('explosionSecondaryHex', hex)}
      />
    </TacticalField>

    <TacticalField label="Projectile Style" helpKey="kit.combat.projStyle">
      <TacticalSelect
        size="sm"
        accent="cyan"
        value={String(fx.projStyle)}
        options={PROJ_STYLE_OPTS}
        onValueChange={(v) => updateFx('projStyle', Number(v))}
      />
    </TacticalField>

    <TacticalField label="Muzzle Style" helpKey="kit.combat.muzzleStyle">
      <TacticalSelect
        size="sm"
        accent="amber"
        value={String(fx.muzzleStyle)}
        options={MUZZLE_STYLE_OPTS}
        onValueChange={(v) => updateFx('muzzleStyle', Number(v))}
      />
    </TacticalField>

    <TacticalField label="Signature Death FX" helpKey="kit.combat.deathFxStyle">
      <TacticalSelect
        size="sm"
        accent="magenta"
        value={String(fx.deathFxStyle)}
        options={DEATH_FX_OPTS}
        onValueChange={(v) => updateFx('deathFxStyle', Number(v))}
      />
    </TacticalField>

    <TacticalSliderField
      label="Projectile Scale"
      helpKey="kit.combat.projScale"
      accent="cyan"
      value={fx.projScale}
      min={0.5}
      max={2}
      step={0.05}
      unit="x"
      onChange={(v) => updateFx('projScale', v)}
    />
    <TacticalSliderField
      label="Tracer Length Scale"
      helpKey="kit.combat.tracerLengthScale"
      accent="cyan"
      value={fx.tracerLengthScale}
      min={0.4}
      max={2.5}
      step={0.05}
      unit="x"
      onChange={(v) => updateFx('tracerLengthScale', v)}
    />
  </div>
);
