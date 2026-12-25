// src/components/system/developerSettings/cards/GraphicsEngineCard.tsx
import React from 'react';
import { useDisplayConfigStore } from '../../../../config/displayConfigResolver';
import {
  SEAT_COLOR_PALETTES,
  SEAT_PALETTE_LABELS,
  VIDEO_PRESET_META,
  type SeatColorPalette,
  useSettingsStore,
} from '../../../../config/settingsStore';
import { probeWebGL2Support } from '../../../../renderer/webgl2/glUtils';
import {
  TacticalFrame,
  TelemetryWell,
  UnitSpriteShowcase,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TacticalSliderField } from '../../../admin/ui';
import { GRAPHICS_UNITS, SEAT_PALETTE_ORDER, VIDEO_PRESET_ORDER } from '../constants';
import { getGraphicsVisibility } from '../searchUtils';
import { ToggleSwitchRow } from '../shared/ToggleSwitchRow';
import { useEffectiveDisplay } from '../shared/useEffectiveDisplay';
import { DisplayProfileSection } from './DisplayProfileSection';

export interface GraphicsEngineCardProps {
  normalizedFilter: string;
}

export const GraphicsEngineCard: React.FC<GraphicsEngineCardProps> = ({ normalizedFilter }) => {
  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const videoPreset = useSettingsStore((s) => s.videoPreset);
  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const dynamicLighting = useSettingsStore((s) => s.dynamicLighting);
  const bloomIntensity = useSettingsStore((s) => s.bloomIntensity);
  const spaceDistortion = useSettingsStore((s) => s.spaceDistortion);
  const fxaaEnabled = useSettingsStore((s) => s.fxaaEnabled);
  const cameraShakeEnabled = useSettingsStore((s) => s.cameraShakeEnabled);
  const groundingShadows = useSettingsStore((s) => s.groundingShadows);
  const allyVfxOpacity = useSettingsStore((s) => s.allyVfxOpacity);
  const enemyVfxOpacity = useSettingsStore((s) => s.enemyVfxOpacity);
  const animatedMenuBackdrop = useSettingsStore((s) => s.animatedMenuBackdrop);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const setSetting = useSettingsStore((s) => s.setSetting);
  const applyVideoPreset = useSettingsStore((s) => s.applyVideoPreset);

  const setUserDisplaySetting = useDisplayConfigStore((s) => s.setUserSetting);
  const { effectiveDisplay } = useEffectiveDisplay();
  const effectiveAutoResScale = effectiveDisplay.values.display.autoResolutionScale;

  const vis = getGraphicsVisibility(normalizedFilter);
  if (!vis.visible) return null;

  const webgl2Available = probeWebGL2Support();

  return (
    <TacticalFrame
      uiId="dev.graphics_card"
      variant="telemetry"
      chamfer="md"
      accent="emerald"
      contentClassName="p-5 gap-4"
    >
      <div className="border-b border-[var(--spa-border-dim)] pb-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-emerald)] leading-none">
            Graphics &amp; Rendering Engine
          </h2>
          <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
            Switch between Ultra WebGL2 shaders and standard Canvas2D.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <UnitSpriteShowcase mode="card" units={GRAPHICS_UNITS} className="w-10 h-9" />
          <span
            className={`h-5 px-2 inline-flex items-center spa-chamfer-sm border font-mono text-[10px] font-bold shrink-0 ${
              webgl2Available
                ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                : 'bg-[var(--spa-danger-dim)] border-[var(--spa-border-danger)] text-[var(--spa-danger)]'
            }`}
          >
            {webgl2Available ? 'WebGL2 Ready' : 'WebGL2 Unavailable'}
          </span>
        </div>
      </div>

      <div className="flex flex-col gap-3.5">
        {(vis.showAll || vis.gRenderer) && (
          <ToggleGroup
            multiple={false}
            spacing={2}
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
            className="w-full grid grid-cols-2 gap-2.5"
          >
            <ToggleGroupItem
              value="webgl2"
              disabled={!webgl2Available}
              className="h-auto p-3.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)] text-left flex-col items-start justify-start whitespace-normal spa-snap data-pressed:bg-[var(--spa-emerald-dim)] data-pressed:border-[var(--spa-emerald)] data-pressed:text-white cursor-pointer"
            >
              <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                Ultra (WebGL2)
              </div>
              <div className="text-[11px] font-sans font-normal text-[var(--spa-text-secondary)] mt-1 leading-relaxed">
                Normal-mapped ship lighting, GPU nebula &amp; dynamic point lights.
              </div>
            </ToggleGroupItem>

            <ToggleGroupItem
              value="canvas2d"
              className="h-auto p-3.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)] text-left flex-col items-start justify-start whitespace-normal spa-snap data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-white cursor-pointer"
            >
              <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                Standard (Canvas2D)
              </div>
              <div className="text-[11px] font-sans font-normal text-[var(--spa-text-secondary)] mt-1 leading-relaxed">
                HiDPI mipmapped 2D Canvas with additive VFX fallback.
              </div>
            </ToggleGroupItem>
          </ToggleGroup>
        )}

        {/* Video Quality Preset Selector */}
        {(vis.showAll || vis.gPreset) && (
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-[var(--spa-text-primary)]">
                Video Quality Preset
              </span>
              <span
                className={`spa-tabular font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 spa-chamfer-sm border ${
                  videoPreset === 'custom'
                    ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                    : 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                }`}
              >
                {videoPreset === 'custom' ? 'Custom' : VIDEO_PRESET_META[videoPreset].label}
              </span>
            </div>
            <ToggleGroup
              multiple={false}
              spacing={2}
              value={videoPreset === 'custom' ? [] : [videoPreset]}
              onValueChange={(nextValues) => {
                if (nextValues.length === 0) return;
                const next = nextValues[0];
                if (next === 'esports' || next === 'balanced' || next === 'ultra') {
                  applyVideoPreset(next);
                }
              }}
              aria-label="Video Quality Preset"
              className="w-full grid grid-cols-3 gap-2"
            >
              {VIDEO_PRESET_ORDER.map((presetId) => (
                <ToggleGroupItem
                  key={presetId}
                  value={presetId}
                  className="h-9 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[11px] font-mono font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-emerald-dim)] data-pressed:border-[var(--spa-emerald)] data-pressed:text-[var(--spa-emerald)] spa-snap cursor-pointer"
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

        {/* Colorblind-Safe & High-Contrast Seat Palette */}
        {(vis.showAll || vis.gPalette) && (
          <div className="flex flex-col gap-2">
            <div className="flex justify-between items-center text-xs">
              <span className="font-semibold text-[var(--spa-text-primary)]">
                Seat Color Palette (Accessibility)
              </span>
              <span className="font-mono text-[10px] font-bold text-[var(--spa-cyan)]">
                {SEAT_PALETTE_LABELS[seatColorPalette]}
              </span>
            </div>
            <ToggleGroup
              multiple={false}
              spacing={2}
              value={[seatColorPalette]}
              onValueChange={(nextValues) => {
                if (nextValues.length === 0) return;
                const next = nextValues[0] as SeatColorPalette;
                if (next in SEAT_COLOR_PALETTES) {
                  setSetting('seatColorPalette', next);
                }
              }}
              aria-label="Seat Color Palette"
              className="w-full grid grid-cols-1 sm:grid-cols-2 gap-2"
            >
              {SEAT_PALETTE_ORDER.map((palId) => {
                const swatches = SEAT_COLOR_PALETTES[palId];
                return (
                  <ToggleGroupItem
                    key={palId}
                    value={palId}
                    className="h-auto px-3 py-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-left flex items-center justify-between gap-2 text-[11px] font-sans font-semibold text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-white spa-snap cursor-pointer"
                  >
                    <span className="truncate">{SEAT_PALETTE_LABELS[palId]}</span>
                    <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                      {swatches.map((hex, idx) => (
                        <span
                          key={idx}
                          className="inline-block size-3 rounded-[2px] border border-black/50"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </span>
                  </ToggleGroupItem>
                );
              })}
            </ToggleGroup>
          </div>
        )}

        {(vis.showAll || vis.gDpr) && <DisplayProfileSection />}

        {(vis.showAll || vis.gAutoScale) && (
          <ToggleSwitchRow
            title="Auto-Cap Scale on Slow GPU"
            description="Activates DRS/auto-scaling ceiling on slow GPUs or software WebGL. Disable for manual resolution scale testing."
            checked={effectiveAutoResScale}
            onChange={(v) => {
              setUserDisplaySetting('autoResolutionScale', v);
              setSetting('autoResolutionScale', v);
            }}
          />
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

        {(vis.showAll || vis.gBackdrop) && (
          <ToggleSwitchRow
            title="Animated Menu Starfield Backdrop"
            description="Continuously animate the 2D menu starfield. Keep OFF (static crisp starfield) for 60 FPS menu hover responsiveness on Linux/WebKitGTK."
            checked={animatedMenuBackdrop}
            onChange={(v) => setSetting('animatedMenuBackdrop', v)}
          />
        )}

        {(vis.showAll || vis.gDialogue) && (
          <ToggleSwitchRow
            title="Match Dialogue & Comms-HUD"
            description="Show mid-battle commander radio popups and play voice/chirp clips (match_dialogue_enabled)."
            checked={matchDialogueEnabled}
            onChange={(v) => setSetting('matchDialogueEnabled', v)}
          />
        )}
      </div>
    </TacticalFrame>
  );
};
