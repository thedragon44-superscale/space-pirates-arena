// src/components/admin/cosmeticKitStudio/tabs/KitShieldTab.tsx
// Tab 3: Shield Pattern, Impact Waveform, Shield Sliders & Holographic Crest Projector.

import React from 'react';
import { Award, Shield } from 'lucide-react';
import type { ShieldCrestSource } from '../../../../renderer/webgl2/cosmeticKitLut';
import {
  TacticalField,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSliderField,
} from '@/components/admin/ui';
import { ColorFieldRow } from '../ColorFieldRow';
import {
  CREST_SOURCE_SEGMENT_OPTIONS,
  DECK_INPUT_CLS,
  type KitTabUpdateProps,
  SHIELD_CREST_COLOR_OPTS,
  SHIELD_CREST_MODE_OPTS,
  SHIELD_IMPACT_OPTS,
  SHIELD_PATTERN_OPTS,
} from '../cosmeticStudioUtils';

export const KitShieldTab: React.FC<KitTabUpdateProps> = ({
  draftKit,
  fx,
  updateField,
  updateFx,
}) => (
  <div className="flex flex-col gap-2.5">
    <div className="px-2 py-1.5 border-2 border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] font-mono text-[10px] text-[var(--spa-cyan)] flex items-center gap-1.5">
      <Shield className="size-3.5 shrink-0" />
      <span>Resting shield field RGB stays locked to Faction IFF.</span>
    </div>

    <TacticalField label="Shield Pattern" helpKey="kit.shield.pattern">
      <TacticalSelect
        size="sm"
        accent="cyan"
        value={String(draftKit.shieldPattern)}
        options={SHIELD_PATTERN_OPTS}
        onValueChange={(v) => updateField('shieldPattern', Number(v))}
      />
    </TacticalField>

    <TacticalField label="Impact Waveform" helpKey="kit.shield.impactStyle">
      <TacticalSelect
        size="sm"
        accent="cyan"
        value={String(fx.shieldImpactStyle)}
        options={SHIELD_IMPACT_OPTS}
        onValueChange={(v) => updateFx('shieldImpactStyle', Number(v))}
      />
      <div className="pt-1">
        <ColorFieldRow
          label="Impact Flash Tint"
          value={draftKit.shieldImpactHex}
          fallback="#f8fafc"
          onChange={(hex) => updateField('shieldImpactHex', hex)}
        />
      </div>
    </TacticalField>

    <TacticalSliderField
      label="Pattern Scale"
      helpKey="kit.shield.hexScale"
      accent="cyan"
      value={draftKit.shieldHexScale}
      min={0.3}
      max={4}
      step={0.05}
      onChange={(v) => updateField('shieldHexScale', v)}
    />
    <TacticalSliderField
      label="Pulse Speed"
      helpKey="kit.shield.pulseSpeed"
      accent="cyan"
      value={draftKit.shieldPulseSpeed}
      min={0}
      max={4}
      step={0.05}
      onChange={(v) => updateField('shieldPulseSpeed', v)}
    />
    <TacticalSliderField
      label="Fresnel Power"
      helpKey="kit.shield.fresnelPower"
      accent="cyan"
      value={draftKit.shieldFresnelPower}
      min={0.5}
      max={6}
      step={0.1}
      onChange={(v) => updateField('shieldFresnelPower', v)}
    />
    <TacticalSliderField
      label="Shield Opacity"
      helpKey="kit.shield.opacity"
      accent="cyan"
      value={fx.shieldOpacity}
      min={0.2}
      max={1.5}
      step={0.05}
      onChange={(v) => updateFx('shieldOpacity', v)}
    />
    <TacticalSliderField
      label="Rim Thickness"
      helpKey="kit.shield.rimThickness"
      accent="cyan"
      value={fx.shieldRimThickness}
      min={0.4}
      max={2.5}
      step={0.05}
      onChange={(v) => updateFx('shieldRimThickness', v)}
    />
    <TacticalSliderField
      label="Rotation Speed"
      helpKey="kit.shield.rotationSpeed"
      accent="cyan"
      value={fx.shieldRotationSpeed}
      min={-3}
      max={3}
      step={0.1}
      onChange={(v) => updateFx('shieldRotationSpeed', v)}
    />

    {/* Holographic Crest Projector */}
    <TacticalField
      label="Holographic Crest Source"
      helpKey="kit.shield.crestSource"
      headerRight={<Award className="size-3 text-[var(--spa-magenta)]" />}
    >
      <TacticalSegmentedControl
        value={fx.shieldCrestSource}
        onValueChange={(v) => updateFx('shieldCrestSource', v as ShieldCrestSource)}
        options={CREST_SOURCE_SEGMENT_OPTIONS}
        accent="magenta"
        size="sm"
        fullWidth
        ariaLabel="Shield Crest Source"
      />
    </TacticalField>

    {fx.shieldCrestSource === 'custom' && (
      <TacticalField label="Custom Crest Asset Key / URL" helpKey="kit.shield.crestAssetKey">
        <input
          className={DECK_INPUT_CLS}
          value={fx.shieldCrestAssetKey}
          onChange={(e) => updateFx('shieldCrestAssetKey', e.target.value)}
          placeholder="lore/teams/my_team_crest.png"
        />
      </TacticalField>
    )}

    <TacticalField label="Crest Projection Mode" helpKey="kit.shield.crestMode">
      <TacticalSelect
        size="sm"
        accent="magenta"
        value={String(fx.shieldCrestMode)}
        options={SHIELD_CREST_MODE_OPTS}
        onValueChange={(v) => updateFx('shieldCrestMode', Number(v))}
      />
    </TacticalField>

    <TacticalField label="Crest Color Mode" helpKey="kit.shield.crestColorMode">
      <TacticalSelect
        size="sm"
        accent="magenta"
        value={String(fx.shieldCrestColorMode)}
        options={SHIELD_CREST_COLOR_OPTS}
        onValueChange={(v) => updateFx('shieldCrestColorMode', Number(v))}
      />
    </TacticalField>

    <TacticalSliderField
      label="Crest Scale"
      helpKey="kit.shield.crestScale"
      accent="magenta"
      value={fx.shieldCrestScale}
      min={0.2}
      max={1.25}
      step={0.02}
      onChange={(v) => updateFx('shieldCrestScale', v)}
    />
    <TacticalSliderField
      label="Crest Opacity"
      helpKey="kit.shield.crestOpacity"
      accent="magenta"
      value={fx.shieldCrestOpacity}
      min={0}
      max={1}
      step={0.02}
      onChange={(v) => updateFx('shieldCrestOpacity', v)}
    />
    <TacticalSliderField
      label="Hologram Scanlines"
      helpKey="kit.shield.crestScanlines"
      accent="magenta"
      value={fx.shieldCrestScanlines}
      min={0}
      max={1}
      step={0.02}
      onChange={(v) => updateFx('shieldCrestScanlines', v)}
    />
    <TacticalSliderField
      label="Crest Angle"
      helpKey="kit.shield.crestAngleDeg"
      accent="magenta"
      value={fx.shieldCrestAngleDeg}
      min={-180}
      max={180}
      step={1}
      integer
      unit="deg"
      onChange={(v) => updateFx('shieldCrestAngleDeg', v)}
    />
  </div>
);
