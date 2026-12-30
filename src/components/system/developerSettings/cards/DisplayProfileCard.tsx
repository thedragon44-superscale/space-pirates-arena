// src/components/system/developerSettings/cards/DisplayProfileCard.tsx
import React from 'react';
import {
  PLAYER_DISPLAY_PRESET_META,
  type SelectablePlayerDisplayPreset,
  useDisplayConfigStore,
} from '../../../../config/displayConfigResolver';
import {
  SEAT_COLOR_PALETTES,
  SEAT_PALETTE_LABELS,
  type SeatColorPalette,
  useSettingsStore,
} from '../../../../config/settingsStore';
import { TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TacticalSliderField } from '@/components/shared/deckUi';
import {
  PLAYER_DISPLAY_PRESET_ORDER,
  PLAYER_FPS_CAP_OPTIONS,
  SEAT_PALETTE_ORDER,
} from '../constants';
import { getDisplayProfileVisibility } from '../searchUtils';
import { ToggleSwitchRow } from '../shared/ToggleSwitchRow';
import { useEffectiveDisplay } from '../shared/useEffectiveDisplay';

export interface DisplayProfileCardProps {
  normalizedFilter: string;
  className?: string;
}

export const DisplayProfileCard: React.FC<DisplayProfileCardProps> = ({
  normalizedFilter,
  className,
}) => {
  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const animatedMenuBackdrop = useSettingsStore((s) => s.animatedMenuBackdrop);
  const matchDialogueEnabled = useSettingsStore((s) => s.matchDialogueEnabled);
  const setSetting = useSettingsStore((s) => s.setSetting);

  const setUserDisplaySetting = useDisplayConfigStore((s) => s.setUserSetting);
  const applyPlayerDisplayPreset = useDisplayConfigStore((s) => s.applyPlayerPreset);
  const resetDisplayToAdminDefault = useDisplayConfigStore((s) => s.resetToAdminDefault);

  const { adminDevConfig, userDisplaySettings, effectiveDisplay } = useEffectiveDisplay();

  const vis = getDisplayProfileVisibility(normalizedFilter);
  if (!vis.visible) return null;

  const effectiveResScale = effectiveDisplay.values.display.resolutionScale;
  const effectiveDprCap = effectiveDisplay.values.display.dprCap;
  const effectiveTargetFpsCap = effectiveDisplay.values.display.targetFpsCap;
  const effectiveUpscaleSharpen = effectiveDisplay.values.display.upscaleSharpen;
  const effectiveUiScale = effectiveDisplay.values.display.uiScale;
  const effectiveAutoResScale = effectiveDisplay.values.display.autoResolutionScale;
  const hasUserDisplayOverrides = Object.keys(userDisplaySettings).length > 0;

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="cyan"
      className={className}
      contentClassName="p-5 gap-4"
    >
      <div className="border-b border-[var(--spa-border-dim)] pb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] leading-none">
            Display, Scaling &amp; Interface
          </h2>
          <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
            Canvas resolution scaling, frame caps, colorblind palettes, and client HUD options.
          </p>
        </div>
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
          className="h-6 px-2.5 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[rgba(255,157,0,0.12)] hover:bg-[rgba(255,157,0,0.22)] text-[var(--spa-amber-hot)] font-mono text-[10px] font-bold uppercase shrink-0 cursor-pointer"
        >
          Reset to Admin Default
        </button>
      </div>

      <div className="flex flex-col gap-3.5">
        {(vis.showAll || vis.dPresets) && (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--spa-text-primary)]">
                Display Profile Presets
              </span>
              <span className="font-mono text-[10px] text-[var(--spa-text-muted)]">
                spa_client_display_v1
              </span>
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
              className="w-full grid grid-cols-1 sm:grid-cols-3 gap-2"
            >
              {PLAYER_DISPLAY_PRESET_ORDER.map((presetId) => (
                <ToggleGroupItem
                  key={presetId}
                  value={presetId}
                  title={PLAYER_DISPLAY_PRESET_META[presetId].description}
                  className="h-9 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[11px] font-mono font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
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
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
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
        )}

        {(vis.showAll || vis.dAutoScale) && (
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

        {/* Colorblind-Safe & High-Contrast Seat Palette */}
        {(vis.showAll || vis.dPalette) && (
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
              {SEAT_PALETTE_ORDER.map((palId, idx) => {
                const swatches = SEAT_COLOR_PALETTES[palId];
                const isLastOdd =
                  SEAT_PALETTE_ORDER.length % 2 === 1 && idx === SEAT_PALETTE_ORDER.length - 1;
                return (
                  <ToggleGroupItem
                    key={palId}
                    value={palId}
                    className={`h-auto px-3 py-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-left flex items-center justify-between gap-2 text-[11px] font-sans font-semibold text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-white spa-snap cursor-pointer ${
                      isLastOdd ? 'sm:col-span-2' : ''
                    }`}
                  >
                    <span className="truncate">{SEAT_PALETTE_LABELS[palId]}</span>
                    <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                      {swatches.map((hex, swatchIdx) => (
                        <span
                          key={swatchIdx}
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

        {(vis.showAll || vis.dBackdrop) && (
          <ToggleSwitchRow
            title="Animated Menu Starfield Backdrop"
            description="Continuously animate the 2D menu starfield. Keep OFF (static crisp starfield) for 60 FPS menu hover responsiveness on Linux/WebKitGTK."
            checked={animatedMenuBackdrop}
            onChange={(v) => setSetting('animatedMenuBackdrop', v)}
          />
        )}

        {(vis.showAll || vis.dDialogue) && (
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
