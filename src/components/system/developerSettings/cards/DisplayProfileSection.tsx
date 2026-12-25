// src/components/system/developerSettings/cards/DisplayProfileSection.tsx
import React from 'react';
import {
  PLAYER_DISPLAY_PRESET_META,
  type SelectablePlayerDisplayPreset,
  useDisplayConfigStore,
} from '../../../../config/displayConfigResolver';
import { useSettingsStore } from '../../../../config/settingsStore';
import { TelemetryWell } from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TacticalSliderField } from '../../../admin/ui';
import { PLAYER_DISPLAY_PRESET_ORDER, PLAYER_FPS_CAP_OPTIONS } from '../constants';
import { useEffectiveDisplay } from '../shared/useEffectiveDisplay';

export const DisplayProfileSection: React.FC = () => {
  const setSetting = useSettingsStore((s) => s.setSetting);
  const setUserDisplaySetting = useDisplayConfigStore((s) => s.setUserSetting);
  const applyPlayerDisplayPreset = useDisplayConfigStore((s) => s.applyPlayerPreset);
  const resetDisplayToAdminDefault = useDisplayConfigStore((s) => s.resetToAdminDefault);

  const { adminDevConfig, userDisplaySettings, effectiveDisplay } = useEffectiveDisplay();

  const effectiveResScale = effectiveDisplay.values.display.resolutionScale;
  const effectiveDprCap = effectiveDisplay.values.display.dprCap;
  const effectiveTargetFpsCap = effectiveDisplay.values.display.targetFpsCap;
  const effectiveUpscaleSharpen = effectiveDisplay.values.display.upscaleSharpen;
  const effectiveUiScale = effectiveDisplay.values.display.uiScale;
  const hasUserDisplayOverrides = Object.keys(userDisplaySettings).length > 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--spa-text-primary)]">
          Display Profile Presets (spa_client_display_v1)
        </span>
        <button
          type="button"
          onClick={() => {
            resetDisplayToAdminDefault();
            setSetting('renderDelay', adminDevConfig?.netcode.renderDelayMs ?? 120);
            setSetting(
              'adaptiveRenderDelay',
              adminDevConfig?.netcode.adaptiveRenderDelay ?? true
            );
          }}
          className="h-6 px-2 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[rgba(255,157,0,0.12)] hover:bg-[rgba(255,157,0,0.22)] text-[var(--spa-amber-hot)] font-mono text-[10px] font-bold uppercase cursor-pointer"
        >
          Reset to Admin Default
        </button>
      </div>

      <ToggleGroup
        multiple={false}
        spacing={2}
        value={
          userDisplaySettings.preset && userDisplaySettings.preset !== 'custom'
            ? [userDisplaySettings.preset]
            : []
        }
        onValueChange={(nextValues) => {
          if (nextValues.length === 0) return;
          const p = nextValues[0] as SelectablePlayerDisplayPreset;
          if (p in PLAYER_DISPLAY_PRESET_META) {
            applyPlayerDisplayPreset(p);
          }
        }}
        aria-label="Player Display Presets"
        className="w-full grid grid-cols-3 gap-2"
      >
        {PLAYER_DISPLAY_PRESET_ORDER.map((presetId) => (
          <ToggleGroupItem
            key={presetId}
            value={presetId}
            title={PLAYER_DISPLAY_PRESET_META[presetId].description}
            className="h-9 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[11px] font-mono font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
          >
            {PLAYER_DISPLAY_PRESET_META[presetId].label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <TelemetryWell contentClassName="px-3.5 py-3 flex flex-col gap-3 font-sans">
        <TacticalSliderField
          label={`Arena Resolution Scale (${effectiveDisplay.sources.resolutionScale})`}
          accent="cyan"
          min={0.5}
          max={2.0}
          step={0.05}
          unit="x"
          value={effectiveResScale}
          onChange={(next) =>
            setUserDisplaySetting('resolutionScale', Number(next.toFixed(2)))
          }
          hint={`Effective Canvas DPR: ${effectiveDisplay.values.display.effectiveDpr}x (${effectiveDisplay.sources.effectiveDpr}) · ${effectiveDisplay.values.display.canvasPixels.toLocaleString()} px. WebGL2 canvas only — DOM HUD stays native DPR.`}
        />
        <TacticalSliderField
          label={`DPR Cap (${effectiveDisplay.sources.dprCap})`}
          accent="cyan"
          min={0.75}
          max={2.0}
          step={0.05}
          unit="x"
          value={effectiveDprCap}
          onChange={(next) => setUserDisplaySetting('dprCap', Number(next.toFixed(2)))}
        />
        <div className="grid grid-cols-2 gap-3">
          <TacticalSliderField
            label="Upscale Sharpen"
            accent="cyan"
            min={0.0}
            max={1.0}
            step={0.05}
            value={effectiveUpscaleSharpen}
            onChange={(next) =>
              setUserDisplaySetting('upscaleSharpen', Number(next.toFixed(2)))
            }
          />
          <TacticalSliderField
            label="UI Scale"
            accent="cyan"
            min={0.8}
            max={1.4}
            step={0.05}
            unit="x"
            value={effectiveUiScale}
            onChange={(next) => setUserDisplaySetting('uiScale', Number(next.toFixed(2)))}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono">
            <span className="text-[var(--spa-text-secondary)]">Target FPS Cap</span>
            <span className="text-[var(--spa-cyan)] font-bold">
              {effectiveTargetFpsCap === 0 ? 'Uncapped' : `${effectiveTargetFpsCap} FPS`}
              {!hasUserDisplayOverrides ? ' · Admin Default' : ''}
            </span>
          </div>
          <ToggleGroup
            multiple={false}
            spacing={1}
            value={[String(effectiveTargetFpsCap)]}
            onValueChange={(vals) => {
              if (!vals.length) return;
              setUserDisplaySetting('targetFpsCap', Number(vals[0]));
            }}
            aria-label="Target FPS Cap"
            className="w-full grid grid-cols-5 gap-1.5"
          >
            {PLAYER_FPS_CAP_OPTIONS.map((fps) => (
              <ToggleGroupItem
                key={fps}
                value={String(fps)}
                className="h-7 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[#060911] font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] cursor-pointer"
              >
                {fps === 0 ? 'MAX' : `${fps}`}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </TelemetryWell>
    </div>
  );
};
