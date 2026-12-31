// src/components/admin/cosmeticKitStudio/tabs/KitHullTab.tsx
// Tab 2: Hull Paint Zones, Finish, 61 Textile/Print Patterns, PBR Sliders, Pattern Transform, Decals & 3-Channel Weathering.

import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles } from 'lucide-react';
import {
  TacticalField,
  TacticalSelect,
  type TacticalSelectOption,
  TacticalSliderField,
  TacticalSwitchRow,
} from '@/components/admin/ui';
import {
  PATTERN_CATEGORIES,
  PATTERN_TYPES,
  type PatternCategoryKey,
  getPatternCatalogEntry,
} from '@/constants/cosmeticKitPresets';
import { ColorFieldRow } from '../ColorFieldRow';
import {
  DECAL_OPTS,
  FINISH_OPTS,
  type KitTabUpdateProps,
  WEAR_TINT_OPTS,
} from '../cosmeticStudioUtils';

export interface KitHullTabProps extends KitTabUpdateProps {
  onSelectPattern: (patternType: number, patternKey: string) => void;
  syncedPatternCategory?: PatternCategoryKey | null;
  onPatternCategorySynced?: () => void;
}

export const KitHullTab: React.FC<KitHullTabProps> = ({
  draftKit,
  fx,
  updateField,
  updateFx,
  onSelectPattern,
  syncedPatternCategory,
  onPatternCategorySynced,
}) => {
  const [patternCategory, setPatternCategory] = useState<'all' | PatternCategoryKey>(
    () => syncedPatternCategory ?? 'all'
  );

  useEffect(() => {
    if (syncedPatternCategory) {
      setPatternCategory(syncedPatternCategory);
      onPatternCategorySynced?.();
    }
  }, [syncedPatternCategory, onPatternCategorySynced]);

  const activePatternEntry = useMemo(
    () => getPatternCatalogEntry(draftKit.patternType ?? 0, draftKit.patternKey),
    [draftKit.patternType, draftKit.patternKey]
  );

  const filteredPatternOptions = useMemo<TacticalSelectOption[]>(() => {
    const list =
      patternCategory === 'all'
        ? PATTERN_TYPES
        : PATTERN_TYPES.filter(
            (p) => p.category === patternCategory || p.value === activePatternEntry.value
          );
    return list.map((p) => ({
      value: String(p.value),
      label: p.label,
      metaRight: p.backend === 'atlas' ? 'ATLAS' : 'GLSL',
      searchText: `${p.key} ${p.label} ${p.category} ${p.backend}`,
    }));
  }, [patternCategory, activePatternEntry.value]);

  const handleSelectPattern = (rawVal: string) => {
    const entry = getPatternCatalogEntry(Number(rawVal));
    onSelectPattern(entry.value, entry.key);
  };

  return (
    <div className="flex flex-col gap-2.5">
      <TacticalField
        label="Hull Paint Zones & Emissive"
        helpKey="kit.hull.paintZones"
        headerRight={<Sparkles className="size-3 text-[var(--spa-amber)]" />}
      >
        <div className="flex flex-col">
          <ColorFieldRow
            label="Primary (Zone 1)"
            value={draftKit.primaryHex}
            fallback="#22d3ee"
            onChange={(hex) => updateField('primaryHex', hex)}
          />
          <ColorFieldRow
            label="Secondary (Zone 2)"
            value={draftKit.secondaryHex}
            fallback="#0f172a"
            onChange={(hex) => updateField('secondaryHex', hex)}
          />
          <ColorFieldRow
            label="Tertiary Trim (Zone 3)"
            value={fx.tertiaryHex}
            fallback="#fbbf24"
            allowClear
            onChange={(hex) => updateFx('tertiaryHex', hex)}
          />
          <ColorFieldRow
            label="HDR Emissive"
            value={draftKit.emissiveHex}
            fallback="#38bdf8"
            onChange={(hex) => updateField('emissiveHex', hex)}
          />
        </div>
      </TacticalField>

      <TacticalField label="Surface Finish" helpKey="kit.hull.finishMode">
        <TacticalSelect
          size="sm"
          accent="amber"
          value={String(draftKit.finishMode)}
          options={FINISH_OPTS}
          onValueChange={(v) => updateField('finishMode', Number(v))}
        />
      </TacticalField>

      <TacticalField
        label="Textile / Print Pattern"
        helpKey="kit.hull.patternType"
        headerRight={
          <span className="font-mono text-[9px] uppercase tracking-wider text-[var(--spa-cyan)]">
            {activePatternEntry.key} · {activePatternEntry.backend === 'atlas' ? 'ATLAS' : 'GLSL'}
          </span>
        }
      >
        <div className="flex flex-col gap-1.5">
          <div className="grid grid-cols-6 gap-1">
            <button
              type="button"
              onClick={() => setPatternCategory('all')}
              className={`h-6 px-1 border text-[9px] font-mono uppercase tracking-wider transition-colors ${
                patternCategory === 'all'
                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)]/15 text-[var(--spa-amber)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-dim)] hover:text-[var(--spa-text-primary)]'
              }`}
              title="All 61 Tactical, Textile & Print Patterns"
            >
              ALL
            </button>
            {PATTERN_CATEGORIES.map((cat) => (
              <button
                key={cat.key}
                type="button"
                onClick={() => setPatternCategory(cat.key)}
                className={`h-6 px-1 border text-[9px] font-mono uppercase tracking-wider transition-colors ${
                  patternCategory === cat.key
                    ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)]/15 text-[var(--spa-amber)]'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-dim)] hover:text-[var(--spa-text-primary)]'
                }`}
                title={cat.label}
              >
                {cat.shortLabel}
              </button>
            ))}
          </div>
          <TacticalSelect
            size="sm"
            accent="amber"
            searchable
            value={String(activePatternEntry.value)}
            options={filteredPatternOptions}
            onValueChange={handleSelectPattern}
          />
        </div>
      </TacticalField>

      <TacticalSliderField
        label="Paint Opacity"
        helpKey="kit.hull.paintOpacity"
        accent="amber"
        value={fx.paintOpacity}
        min={0.1}
        max={1}
        step={0.02}
        onChange={(v) => updateFx('paintOpacity', v)}
      />
      <TacticalSliderField
        label="Clearcoat Strength"
        helpKey="kit.hull.clearcoatStrength"
        accent="amber"
        value={fx.clearcoatStrength}
        min={0}
        max={1}
        step={0.02}
        onChange={(v) => updateFx('clearcoatStrength', v)}
      />
      <TacticalSliderField
        label="Emissive Gain"
        helpKey="kit.hull.emissiveGain"
        accent="amber"
        value={draftKit.emissiveGain}
        min={0}
        max={5}
        step={0.05}
        unit="x"
        onChange={(v) => updateField('emissiveGain', v)}
      />
      <TacticalSliderField
        label="Roughness Bias"
        helpKey="kit.hull.roughnessBias"
        accent="amber"
        value={draftKit.roughnessBias}
        min={-0.5}
        max={0.5}
        step={0.02}
        onChange={(v) => updateField('roughnessBias', v)}
      />
      <TacticalSliderField
        label="Metallic Bias"
        helpKey="kit.hull.metallicBias"
        accent="amber"
        value={draftKit.metallicBias}
        min={-0.5}
        max={0.5}
        step={0.02}
        onChange={(v) => updateField('metallicBias', v)}
      />

      {/* Pattern Transform */}
      <TacticalSliderField
        label="Pattern Scale"
        helpKey="kit.hull.patternScale"
        accent="cyan"
        value={draftKit.patternScale}
        min={0.25}
        max={4}
        step={0.05}
        onChange={(v) => updateField('patternScale', v)}
      />
      <TacticalSliderField
        label="Pattern Animation Speed"
        helpKey="kit.hull.animSpeed"
        accent="cyan"
        value={draftKit.animSpeed}
        min={0}
        max={5}
        step={0.1}
        onChange={(v) => updateField('animSpeed', v)}
      />
      <TacticalSliderField
        label="Pattern Angle"
        helpKey="kit.hull.patternAngleDeg"
        accent="cyan"
        value={fx.patternAngleDeg}
        min={-180}
        max={180}
        step={1}
        integer
        unit="deg"
        onChange={(v) => updateFx('patternAngleDeg', v)}
      />
      <TacticalSliderField
        label="Pattern Offset X"
        helpKey="kit.hull.patternOffsetX"
        accent="cyan"
        value={fx.patternOffsetX}
        min={-1}
        max={1}
        step={0.02}
        onChange={(v) => updateFx('patternOffsetX', v)}
      />
      <TacticalSliderField
        label="Pattern Offset Y"
        helpKey="kit.hull.patternOffsetY"
        accent="cyan"
        value={fx.patternOffsetY}
        min={-1}
        max={1}
        step={0.02}
        onChange={(v) => updateFx('patternOffsetY', v)}
      />
      <TacticalSliderField
        label="Pattern Contrast"
        helpKey="kit.hull.patternContrast"
        accent="cyan"
        value={fx.patternContrast}
        min={0.25}
        max={3}
        step={0.05}
        onChange={(v) => updateFx('patternContrast', v)}
      />
      <TacticalSwitchRow
        label="Invert Pattern Mask"
        helpKey="kit.hull.patternInvert"
        size="sm"
        accent="cyan"
        checked={fx.patternInvert}
        onCheckedChange={(v) => updateFx('patternInvert', v)}
      />

      {/* Procedural Decal */}
      <TacticalField label="Hull Decal Stamp" helpKey="kit.hull.decalType">
        <TacticalSelect
          size="sm"
          accent="amber"
          value={String(fx.decalType)}
          options={DECAL_OPTS}
          onValueChange={(v) => updateFx('decalType', Number(v))}
        />
        <div className="pt-1">
          <ColorFieldRow
            label="Decal Color"
            value={fx.decalColorHex}
            fallback={fx.tertiaryHex || '#f8fafc'}
            allowClear
            onChange={(hex) => updateFx('decalColorHex', hex)}
          />
        </div>
      </TacticalField>
      <TacticalSliderField
        label="Decal Scale"
        helpKey="kit.hull.decalScale"
        accent="amber"
        value={fx.decalScale}
        min={0.25}
        max={2.5}
        step={0.05}
        onChange={(v) => updateFx('decalScale', v)}
      />
      <TacticalSliderField
        label="Decal Y Offset"
        helpKey="kit.hull.decalOffsetY"
        accent="amber"
        value={fx.decalOffsetY}
        min={-0.4}
        max={0.4}
        step={0.02}
        onChange={(v) => updateFx('decalOffsetY', v)}
      />

      {/* 3-Channel Weathering */}
      <TacticalField label="Wear Tint Mode" helpKey="kit.hull.wearTintMode">
        <TacticalSelect
          size="sm"
          accent="amber"
          value={String(fx.wearTintMode)}
          options={WEAR_TINT_OPTS}
          onValueChange={(v) => updateFx('wearTintMode', Number(v))}
        />
      </TacticalField>
      <TacticalSliderField
        label="Edge Chipping"
        helpKey="kit.hull.wearAmount"
        accent="amber"
        value={draftKit.wearAmount}
        min={0}
        max={1}
        step={0.02}
        onChange={(v) => updateField('wearAmount', v)}
      />
      <TacticalSliderField
        label="Panel Grime"
        helpKey="kit.hull.grimeAmount"
        accent="amber"
        value={fx.grimeAmount}
        min={0}
        max={1}
        step={0.02}
        onChange={(v) => updateFx('grimeAmount', v)}
      />
      <TacticalSliderField
        label="Battle Scorch"
        helpKey="kit.hull.scorchAmount"
        accent="amber"
        value={fx.scorchAmount}
        min={0}
        max={1}
        step={0.02}
        onChange={(v) => updateFx('scorchAmount', v)}
      />
    </div>
  );
};
