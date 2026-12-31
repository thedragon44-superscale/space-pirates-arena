// src/components/system/developerSettings/cards/GraphicsEngineCard.tsx
import React from 'react';
import {
  VIDEO_PRESET_META,
  useSettingsStore,
} from '../../../../config/settingsStore';
import { probeWebGL2Support } from '../../../../renderer/webgl2/glUtils';
import { Badge } from '@/components/ui/badge';
import {
  TacticalFrame,
  TelemetryWell,
  UnitSpriteShowcase,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TacticalSliderField } from '@/components/shared/deckUi';
import { GRAPHICS_UNITS, VIDEO_PRESET_ORDER } from '../constants';
import { getGraphicsVisibility } from '../searchUtils';
import { ToggleSwitchRow } from '../shared/ToggleSwitchRow';

export interface GraphicsEngineCardProps {
  normalizedFilter: string;
  className?: string;
}

export const GraphicsEngineCard: React.FC<GraphicsEngineCardProps> = ({
  normalizedFilter,
  className,
}) => {
  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const videoPreset = useSettingsStore((s) => s.videoPreset);
  const dynamicLighting = useSettingsStore((s) => s.dynamicLighting);
  const bloomIntensity = useSettingsStore((s) => s.bloomIntensity);
  const spaceDistortion = useSettingsStore((s) => s.spaceDistortion);
  const fxaaEnabled = useSettingsStore((s) => s.fxaaEnabled);
  const cameraShakeEnabled = useSettingsStore((s) => s.cameraShakeEnabled);
  const groundingShadows = useSettingsStore((s) => s.groundingShadows);
  const allyVfxOpacity = useSettingsStore((s) => s.allyVfxOpacity);
  const enemyVfxOpacity = useSettingsStore((s) => s.enemyVfxOpacity);
  const setSetting = useSettingsStore((s) => s.setSetting);
  const applyVideoPreset = useSettingsStore((s) => s.applyVideoPreset);

  const vis = getGraphicsVisibility(normalizedFilter);
  if (!vis.visible) return null;

  const webgl2Available = probeWebGL2Support();

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="emerald"
      className={className}
      contentClassName="p-5 gap-4"
    >
      <div className="border-b border-[var(--spa-border-dim)] pb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-emerald)] leading-none">
            Graphics &amp; Rendering Engine
          </h2>
          <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
            Switch between Ultra WebGL2 shaders, post-processing effects, and combat VFX clarity.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <UnitSpriteShowcase mode="card" units={GRAPHICS_UNITS} className="w-10 h-9" />
          <Badge size="xs" variant={webgl2Available ? 'emerald' : 'danger'} className="shrink-0">
            {webgl2Available ? 'WebGL2 Ready' : 'WebGL2 Unavailable'}
          </Badge>
        </div>
      </div>

      <div className="flex flex-col gap-3.5">
        {(vis.showAll || vis.gRenderer) && (
          <TelemetryWell compact contentClassName="p-1.5">
            <ToggleGroup
              multiple={false}
              spacing={1}
              value={[webgl2Available ? rendererMode : 'canvas2d']}
              onValueChange={(nextValues) => {
                if (nextValues.length === 0) return;
                const next = nextValues[0];
                if (next === 'webgl2' && webgl2Available) {
                  setSetting('rendererMode', 'webgl2');
                } else if (next === 'canvas2d') {
                  setSetting('rendererMode', 'canvas2d');
                }
              }}
              aria-label="Renderer Mode"
              className="w-full grid grid-cols-1 sm:grid-cols-2 gap-1.5"
            >
              <ToggleGroupItem
                value="webgl2"
                tone="emerald"
                disabled={!webgl2Available}
                className="group/rend h-16 px-5 bg-[var(--spa-bg-deck)]/75 hover:bg-[var(--spa-surface-bulkhead)] text-left"
              >
                <span className="min-w-0 w-full flex flex-col items-start justify-center gap-1 overflow-hidden text-left">
                  <span className="font-sans text-xs font-extrabold uppercase tracking-[0.05em] leading-none text-[var(--spa-emerald)] group-data-pressed/rend:text-[var(--spa-ink-dark)] group-data-pressed/rend:[text-shadow:none] truncate w-full">
                    WEBGL2
                  </span>
                  <span className="font-mono text-[10px] font-medium leading-tight text-[var(--spa-text-secondary)] group-data-pressed/rend:text-[var(--spa-ink-dark-muted)] group-data-pressed/rend:font-semibold group-data-pressed/rend:[text-shadow:none] truncate w-full">
                    Normal-mapped PBR, GPU nebula &amp; dynamic lights
                  </span>
                </span>
              </ToggleGroupItem>

              <ToggleGroupItem
                value="canvas2d"
                tone="cyan"
                className="group/rend h-16 px-5 bg-[var(--spa-bg-deck)]/75 hover:bg-[var(--spa-surface-bulkhead)] text-left"
              >
                <span className="min-w-0 w-full flex flex-col items-start justify-center gap-1 overflow-hidden text-left">
                  <span className="font-sans text-xs font-extrabold uppercase tracking-[0.05em] leading-none text-[var(--spa-cyan)] group-data-pressed/rend:text-[var(--spa-ink-dark)] group-data-pressed/rend:[text-shadow:none] truncate w-full">
                    CANVAS2D
                  </span>
                  <span className="font-mono text-[10px] font-medium leading-tight text-[var(--spa-text-secondary)] group-data-pressed/rend:text-[var(--spa-ink-dark-muted)] group-data-pressed/rend:font-semibold group-data-pressed/rend:[text-shadow:none] truncate w-full">
                    HiDPI mipmapped 2D Canvas with additive VFX
                  </span>
                </span>
              </ToggleGroupItem>
            </ToggleGroup>
          </TelemetryWell>
        )}

        {/* Video Quality Preset Selector */}
        {(vis.showAll || vis.gPreset) && (
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-[var(--spa-text-primary)]">
                Video Quality Preset
              </span>
              <Badge size="xs" variant={videoPreset === 'custom' ? 'amber' : 'emerald'}>
                {videoPreset === 'custom' ? 'Custom' : VIDEO_PRESET_META[videoPreset].label}
              </Badge>
            </div>
            <ToggleGroup
              multiple={false}
              value={videoPreset === 'custom' ? [] : [videoPreset]}
              onValueChange={(nextValues) => {
                if (nextValues.length === 0) return;
                const next = nextValues[0];
                if (next === 'esports' || next === 'balanced' || next === 'ultra') {
                  applyVideoPreset(next);
                }
              }}
              aria-label="Video Quality Preset"
              className="w-full grid grid-cols-3"
            >
              {VIDEO_PRESET_ORDER.map((presetId) => (
                <ToggleGroupItem
                  key={presetId}
                  value={presetId}
                  tone="emerald"
                  className="h-8 text-[11px] font-mono font-bold uppercase text-[var(--spa-text-secondary)] hover:text-white"
                >
                  {presetId === 'esports'
                    ? 'Esports'
                    : presetId === 'balanced'
                      ? 'Balanced'
                      : 'Ultra'}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <span className="text-[11px] text-[var(--spa-text-muted)]">
              {videoPreset === 'custom'
                ? 'Manual graphics overrides active. Pick a preset above to re-sync.'
                : VIDEO_PRESET_META[videoPreset].description}
            </span>
          </div>
        )}

        {(vis.showAll || vis.gLighting) && (
          <ToggleSwitchRow
            title="Dynamic Combat Point Lighting"
            description="Lasers, muzzle flashes, and explosions illuminate nearby ship armor (WebGL2)."
            checked={dynamicLighting}
            onChange={(v) => setSetting('dynamicLighting', v)}
          />
        )}

        {(vis.showAll || vis.gBloom) && (
          <TelemetryWell contentClassName="px-3.5 py-3 font-sans">
            <TacticalSliderField
              label="HDR Bloom Intensity (WebGL2)"
              accent="emerald"
              min={0}
              max={150}
              step={5}
              integer
              unit="%"
              value={Math.round(bloomIntensity * 100)}
              onChange={(pct) => setSetting('bloomIntensity', Number((pct / 100).toFixed(2)))}
              hint="Dual-Kawase optical glow on lasers, engines, shields, and explosions (0% = OFF)."
            />
          </TelemetryWell>
        )}

        {(vis.showAll ||
          vis.gSpaceDistortion ||
          vis.gCameraShake ||
          vis.gShadows ||
          vis.gFxaa) && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {(vis.showAll || vis.gSpaceDistortion) && (
              <ToggleSwitchRow
                title="Space Distortion"
                description="Rift lensing & blast ripples."
                checked={spaceDistortion}
                onChange={(v) => setSetting('spaceDistortion', v)}
              />
            )}
            {(vis.showAll || vis.gCameraShake) && (
              <ToggleSwitchRow
                title="Camera Micro-Shake"
                description="Nearby explosion recoil."
                checked={cameraShakeEnabled}
                onChange={(v) => setSetting('cameraShakeEnabled', v)}
              />
            )}
            {(vis.showAll || vis.gShadows) && (
              <ToggleSwitchRow
                title="Grounding Drop-Shadows"
                description="GPU Pass 4 ship & base shadows."
                checked={groundingShadows}
                onChange={(v) => setSetting('groundingShadows', v)}
              />
            )}
            {(vis.showAll || vis.gFxaa) && (
              <ToggleSwitchRow
                title="FXAA Anti-Aliasing"
                description="Single-pass edge smoothing."
                checked={fxaaEnabled}
                onChange={(v) => setSetting('fxaaEnabled', v)}
              />
            )}
          </div>
        )}

        {/* Esports Ally / Enemy VFX Opacity Sliders */}
        {(vis.showAll || vis.gVfxOpacity) && (
          <TelemetryWell contentClassName="flex flex-col gap-3 px-3.5 py-3 font-sans">
            <TacticalSliderField
              label="Allied VFX Opacity"
              accent="cyan"
              min={15}
              max={100}
              step={5}
              integer
              unit="%"
              value={Math.round(allyVfxOpacity * 100)}
              onChange={(pct) => setSetting('allyVfxOpacity', Number((pct / 100).toFixed(2)))}
            />

            <TacticalSliderField
              label="Enemy VFX Opacity"
              accent="amber"
              min={25}
              max={100}
              step={5}
              integer
              unit="%"
              value={Math.round(enemyVfxOpacity * 100)}
              onChange={(pct) => setSetting('enemyVfxOpacity', Number((pct / 100).toFixed(2)))}
              hint="Dial back friendly trails/weapons to keep enemy fire crystal-clear in heavy fleet brawls."
            />
          </TelemetryWell>
        )}
      </div>
    </TacticalFrame>
  );
};
