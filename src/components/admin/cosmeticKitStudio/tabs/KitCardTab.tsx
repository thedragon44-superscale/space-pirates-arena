// src/components/admin/cosmeticKitStudio/tabs/KitCardTab.tsx
// Tab 6: 4-Layer Collector Card v2 controls.

import React from 'react';
import { Layers } from 'lucide-react';
import type {
  CardBgPreset,
  CardFramePreset,
  CardOverlayPreset,
} from '../../../../renderer/webgl2/cosmeticKitLut';
import {
  TacticalField,
  TacticalSelect,
  TacticalSliderField,
  TacticalSwitchRow,
} from '@/components/admin/ui';
import { ColorFieldRow } from '../ColorFieldRow';
import {
  CARD_BG_OPTS,
  CARD_FRAME_OPTS,
  CARD_OVERLAY_OPTS,
  DECK_INPUT_CLS,
  type KitTabUpdateProps,
} from '../cosmeticStudioUtils';

export const KitCardTab: React.FC<KitTabUpdateProps> = ({
  draftKit,
  fx,
  updateField,
  updateFx,
}) => (
  <div className="flex flex-col gap-2.5">
    <TacticalField
      label="Layer 1 · Backdrop (12)"
      helpKey="kit.card.backdrop"
      headerRight={<Layers className="size-3 text-[var(--spa-magenta)]" />}
    >
      <TacticalSelect
        size="sm"
        accent="magenta"
        value={draftKit.cardBgPreset}
        options={CARD_BG_OPTS}
        onValueChange={(v) => updateField('cardBgPreset', v as CardBgPreset)}
      />
      <div className="pt-1">
        <ColorFieldRow
          label="Backdrop Primary"
          value={draftKit.cardBgHex1}
          fallback={draftKit.primaryHex || '#0ea5e9'}
          onChange={(hex) => updateField('cardBgHex1', hex)}
        />
        <ColorFieldRow
          label="Backdrop Secondary"
          value={draftKit.cardBgHex2}
          fallback={draftKit.secondaryHex || '#0f172a'}
          onChange={(hex) => updateField('cardBgHex2', hex)}
        />
      </div>
    </TacticalField>

    <TacticalField label="Layer 3 · FX Overlay (10)" helpKey="kit.card.overlayPreset">
      <TacticalSelect
        size="sm"
        accent="magenta"
        value={draftKit.cardOverlayPreset}
        options={CARD_OVERLAY_OPTS}
        onValueChange={(v) => updateField('cardOverlayPreset', v as CardOverlayPreset)}
      />
    </TacticalField>

    <TacticalField label="Layer 4 · Rarity Frame (8)" helpKey="kit.card.framePreset">
      <TacticalSelect
        size="sm"
        accent="magenta"
        value={draftKit.cardFramePreset}
        options={CARD_FRAME_OPTS}
        onValueChange={(v) => updateField('cardFramePreset', v as CardFramePreset)}
      />
    </TacticalField>

    <TacticalSliderField
      label="Overlay / Foil Intensity"
      helpKey="kit.card.foilIntensity"
      accent="magenta"
      value={draftKit.cardFoilIntensity}
      min={0}
      max={1}
      step={0.02}
      onChange={(v) => updateField('cardFoilIntensity', v)}
    />

    <TacticalSwitchRow
      label="Team Crest Watermark"
      helpKey="kit.card.showTeamCrest"
      size="sm"
      accent="magenta"
      checked={fx.cardShowTeamCrest}
      onCheckedChange={(v) => updateFx('cardShowTeamCrest', v)}
    />

    <TacticalSliderField
      label="Crest Watermark Opacity"
      helpKey="kit.card.crestOpacity"
      accent="magenta"
      value={fx.cardCrestOpacity}
      min={0.05}
      max={0.8}
      step={0.02}
      onChange={(v) => updateFx('cardCrestOpacity', v)}
    />

    <TacticalSliderField
      label="Portrait Rim Gain"
      helpKey="kit.card.portraitRimGain"
      accent="magenta"
      value={fx.cardPortraitRimGain}
      min={0}
      max={2}
      step={0.05}
      unit="x"
      onChange={(v) => updateFx('cardPortraitRimGain', v)}
    />

    <TacticalField label="Sponsor Tag Ribbon" helpKey="kit.card.sponsorTag">
      <input
        className={DECK_INPUT_CLS}
        value={fx.cardSponsorTag}
        onChange={(e) => updateFx('cardSponsorTag', e.target.value)}
        placeholder="e.g. NOVA ESPORTS"
        maxLength={32}
      />
    </TacticalField>
  </div>
);
