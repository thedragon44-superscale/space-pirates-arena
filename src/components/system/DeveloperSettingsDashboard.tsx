// src/components/system/DeveloperSettingsDashboard.tsx
import React, { useId } from 'react';
import { Activity, RefreshCw, SlidersHorizontal } from 'lucide-react';
import {
  SEAT_COLOR_PALETTES,
  SEAT_PALETTE_LABELS,
  VIDEO_PRESET_META,
  type SeatColorPalette,
  type SelectableVideoPreset,
  useSettingsStore,
} from '../../config/settingsStore';
import { useSubmodeTag } from '../../config/shellStore';
import { probeWebGL2Support } from '../../renderer/webgl2/glUtils';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  SecondaryWorkbenchBar,
  TacticalFrame,
  TelemetryWell,
  UnitSpriteShowcase,
  type UnitSpriteSpec,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TooltipProvider } from '@/components/ui/tooltip';
import type { PlayerSession } from '../../services/walletService';
import type { DeckOpsSuiteId } from '../common/DeckOpsSwitcher';
import { EngineeringBayBackdrop, EngineeringSuitePills } from '../admin/EngineeringSuiteBar';
import { DiagnosticsTelemetryPanel } from './DiagnosticsTelemetryPanel';
import { ServerEndpointPicker } from './ServerEndpointPicker';

interface DeveloperSettingsProps {
  player?: PlayerSession;
  isAdmin?: boolean;
  onNavigateHome?: () => void;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

const VIDEO_PRESET_ORDER: readonly SelectableVideoPreset[] = ['esports', 'balanced', 'ultra'];
const SEAT_PALETTE_ORDER: readonly SeatColorPalette[] = [
  'default',
  'okabe_ito',
  'deuteranopia',
  'tritanopia',
  'high_contrast',
];

const GRAPHICS_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'ion_interceptor', facingDeg: -26, sizeClassName: 'w-9 h-9' },
];

const SIM_UNITS: readonly UnitSpriteSpec[] = [
  { unitType: 'vortex_minelayer', facingDeg: -26, sizeClassName: 'w-9 h-9' },
];

const WipBadge: React.FC = () => (
  <span className="ml-2 h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-mono text-[9px] font-bold">
    WIP
  </span>
);

interface ToggleSwitchRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const ToggleSwitchRow: React.FC<ToggleSwitchRowProps> = ({
  title,
  description,
  checked,
  onChange,
}) => {
  const id = useId();
  return (
    <TelemetryWell
      contentClassName="flex items-center justify-between gap-3 px-3.5 py-2.5 font-sans"
    >
      <Label htmlFor={id} className="flex flex-col items-start gap-0.5 min-w-0 flex-1 cursor-pointer">
        <span className="text-xs font-semibold text-[var(--spa-text-primary)] leading-snug">
          {title}
        </span>
        <span className="text-[11px] font-normal text-[var(--spa-text-secondary)] leading-snug">
          {description}
        </span>
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </TelemetryWell>
  );
};

export const DeveloperSettingsDashboard: React.FC<DeveloperSettingsProps> = ({
  player,
  isAdmin = false,
  onSelectSuite,
}) => {
  useSubmodeTag('Developer Tuning');

  const diagnosticsModalOpen = useDiagnosticsModalStore((s) => s.open);
  const openDiagnosticsModal = useDiagnosticsModalStore((s) => s.openModal);
  const closeDiagnosticsModal = useDiagnosticsModalStore((s) => s.closeModal);

  const {
    rendererMode,
    videoPreset,
    seatColorPalette,
    resolutionScale,
    autoResolutionScale,
    dynamicLighting,
    bloomIntensity,
    spaceDistortion,
    fxaaEnabled,
    cameraShakeEnabled,
    groundingShadows,
    allyVfxOpacity,
    enemyVfxOpacity,
    animatedMenuBackdrop,
    matchDialogueEnabled,
    renderDelay,
    adaptiveRenderDelay,
    debugCollisions,
    debugRadarRanges,
    particleDensityMultiplier,
    aiUpdateIntervalTicks,
    netSimulatedLatency,
    setSetting,
    applyVideoPreset,
    resetToDefaults,
  } = useSettingsStore();

  const webgl2Available = probeWebGL2Support();

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full overflow-hidden bg-[#05070d] text-[var(--spa-text-primary)] flex flex-col select-none">
        <EngineeringBayBackdrop />

        {/* Standardized h-10 SecondaryWorkbenchBar */}
        <SecondaryWorkbenchBar
          accent="cyan"
          left={
            <>
              <EngineeringSuitePills
                player={player}
                activeSuite="developer-settings"
                onSelectSuite={onSelectSuite}
              />
              {player && __ENABLE_ADMIN_TOOLS__ && (
                <div className="hidden lg:block h-4 w-px bg-[var(--spa-border-dim)] shrink-0" />
              )}
              <SlidersHorizontal className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
              <span className="text-[11px] font-mono text-[var(--spa-text-secondary)] truncate">
                Runtime Graphics, WebGL2 Shaders &amp; Simulation Configuration
              </span>
            </>
          }
          right={
            <ChamferButton
              type="button"
              variant="ghost"
              size="xs"
              onClick={resetToDefaults}
              className="bg-[var(--spa-border-dim)] shrink-0"
            >
              <RefreshCw className="size-3" />
              <span>Reset Defaults</span>
            </ChamferButton>
          }
        />

        {/* Main Settings Grid */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="p-6">
            <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Full-Width Live Diagnostic Telemetry Card */}
              <TacticalFrame
                variant="telemetry"
                chamfer="md"
                accent="cyan"
                className="lg:col-span-2"
                contentClassName="p-5 gap-4"
              >
                <div className="border-b border-[var(--spa-border-dim)] pb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] leading-none flex items-center gap-2">
                      <Activity className="size-4 text-[var(--spa-cyan)]" />
                      <span>Live Diagnostic Telemetry</span>
                    </h2>
                    <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
                      Real-time UI hover/main-thread health, Cloudflare Tunnel RTT &amp; API
                      waterfall, Match WS stream, and Raspberry Pi 5 server vitals.
                    </p>
                  </div>
                  <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm text-[10px] font-mono bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] shrink-0">
                    {isAdmin ? 'Admin Full Telemetry' : 'Client + Ping Telemetry'}
                  </span>
                </div>

                {diagnosticsModalOpen ? (
                  <TelemetryWell
                    tone="cyan"
                    contentClassName="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-[var(--spa-text-secondary)]"
                  >
                    <span>
                      Floating Diagnostic Telemetry Window is currently active (embedded polling
                      paused to prevent duplicate requests).
                    </span>
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="xs"
                      onClick={closeDiagnosticsModal}
                      className="shrink-0"
                    >
                      Dock Back Here
                    </ChamferButton>
                  </TelemetryWell>
                ) : (
                  <DiagnosticsTelemetryPanel
                    isAdmin={isAdmin}
                    onOpenFloatingModal={openDiagnosticsModal}
                  />
                )}
              </TacticalFrame>

              {/* Card 0: Graphics & Rendering Engine */}
              <TacticalFrame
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
                          : 'bg-[var(--spa-danger-dim)] border-[var(--spa-border-danger)] text-[#ff9bb0]'
                      }`}
                    >
                      {webgl2Available ? 'WebGL2 Ready' : 'WebGL2 Unavailable'}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-3.5">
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

                  {/* Video Quality Preset Selector */}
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
                        {videoPreset === 'custom'
                          ? 'Custom'
                          : VIDEO_PRESET_META[videoPreset].label}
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

                  {/* Colorblind-Safe & High-Contrast Seat Palette */}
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

                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-[var(--spa-text-primary)]">
                        Canvas Resolution Scale (DPR)
                      </span>
                      <span className="spa-tabular font-bold text-[var(--spa-cyan)] uppercase">
                        {resolutionScale}
                      </span>
                    </div>
                    <ToggleGroup
                      multiple={false}
                      spacing={2}
                      value={[resolutionScale]}
                      onValueChange={(nextValues) => {
                        if (nextValues.length === 0) return;
                        const next = nextValues[0];
                        if (next === '1x' || next === '1.5x' || next === 'native') {
                          setSetting('resolutionScale', next);
                        }
                      }}
                      aria-label="Canvas Resolution Scale"
                      className="w-full grid grid-cols-3 gap-2"
                    >
                      {(
                        [
                          { id: '1x', label: '1.0x Fast' },
                          { id: '1.5x', label: '1.5x Crisp' },
                          { id: 'native', label: 'Native Max' },
                        ] as const
                      ).map((opt) => (
                        <ToggleGroupItem
                          key={opt.id}
                          value={opt.id}
                          className="h-9 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-xs font-mono font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                        >
                          {opt.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                    <span className="text-[11px] text-[var(--spa-text-muted)]">
                      1.5x balances razor-sharp Retina detail with 44% less GPU fill-rate than 2x
                      Native.
                    </span>
                  </div>

                  <ToggleSwitchRow
                    title="Auto-Cap Scale on Slow GPU"
                    description="Caps DPR to 1.0x on software WebGL or GPU fill-rate stalls (frame > 33ms, JS < 8ms). Disable for manual 1.5x/native testing."
                    checked={autoResolutionScale}
                    onChange={(v) => setSetting('autoResolutionScale', v)}
                  />

                  <ToggleSwitchRow
                    title="Dynamic Combat Point Lighting"
                    description="Lasers, muzzle flashes, and explosions illuminate nearby ship armor (WebGL2)."
                    checked={dynamicLighting}
                    onChange={(v) => setSetting('dynamicLighting', v)}
                  />

                  <TelemetryWell contentClassName="flex flex-col gap-2 px-3.5 py-3 font-sans">
                    <div className="flex justify-between text-xs">
                      <Label className="font-semibold text-[var(--spa-text-primary)]">
                        HDR Bloom Intensity (WebGL2)
                      </Label>
                      <span className="spa-tabular font-bold text-[var(--spa-emerald)]">
                        {bloomIntensity <= 0.01 ? 'OFF' : `${Math.round(bloomIntensity * 100)}%`}
                      </span>
                    </div>
                    <Slider
                      aria-label="HDR Bloom Intensity"
                      min={0}
                      max={150}
                      step={5}
                      value={Math.round(bloomIntensity * 100)}
                      onValueChange={(val) => {
                        const pct = Array.isArray(val) ? val[0] : val;
                        setSetting('bloomIntensity', Number((pct / 100).toFixed(2)));
                      }}
                    />
                    <span className="text-[11px] text-[var(--spa-text-muted)]">
                      Dual-Kawase optical glow on lasers, engines, shields, and explosions.
                    </span>
                  </TelemetryWell>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <ToggleSwitchRow
                      title="Space Distortion"
                      description="Rift lensing & blast ripples."
                      checked={spaceDistortion}
                      onChange={(v) => setSetting('spaceDistortion', v)}
                    />
                    <ToggleSwitchRow
                      title="Camera Micro-Shake"
                      description="Nearby explosion recoil."
                      checked={cameraShakeEnabled}
                      onChange={(v) => setSetting('cameraShakeEnabled', v)}
                    />
                    <ToggleSwitchRow
                      title="Grounding Drop-Shadows"
                      description="GPU Pass 4 ship & base shadows."
                      checked={groundingShadows}
                      onChange={(v) => setSetting('groundingShadows', v)}
                    />
                    <ToggleSwitchRow
                      title="FXAA Anti-Aliasing"
                      description="Single-pass edge smoothing."
                      checked={fxaaEnabled}
                      onChange={(v) => setSetting('fxaaEnabled', v)}
                    />
                  </div>

                  {/* Esports Ally / Enemy VFX Opacity Sliders */}
                  <TelemetryWell contentClassName="flex flex-col gap-3 px-3.5 py-3 font-sans">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-xs">
                        <Label className="font-semibold text-[var(--spa-text-primary)]">
                          Allied VFX Opacity
                        </Label>
                        <span className="spa-tabular font-bold text-[var(--spa-cyan)]">
                          {Math.round(allyVfxOpacity * 100)}%
                        </span>
                      </div>
                      <Slider
                        aria-label="Allied VFX Opacity"
                        min={15}
                        max={100}
                        step={5}
                        value={Math.round(allyVfxOpacity * 100)}
                        onValueChange={(val) => {
                          const pct = Array.isArray(val) ? val[0] : val;
                          setSetting('allyVfxOpacity', Number((pct / 100).toFixed(2)));
                        }}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-xs">
                        <Label className="font-semibold text-[var(--spa-text-primary)]">
                          Enemy VFX Opacity
                        </Label>
                        <span className="spa-tabular font-bold text-[var(--spa-amber-hot)]">
                          {Math.round(enemyVfxOpacity * 100)}%
                        </span>
                      </div>
                      <Slider
                        aria-label="Enemy VFX Opacity"
                        min={25}
                        max={100}
                        step={5}
                        value={Math.round(enemyVfxOpacity * 100)}
                        onValueChange={(val) => {
                          const pct = Array.isArray(val) ? val[0] : val;
                          setSetting('enemyVfxOpacity', Number((pct / 100).toFixed(2)));
                        }}
                      />
                    </div>

                    <span className="text-[11px] text-[var(--spa-text-muted)]">
                      Dial back friendly trails/weapons to keep enemy fire crystal-clear in heavy
                      fleet brawls.
                    </span>
                  </TelemetryWell>

                  <ToggleSwitchRow
                    title="Animated Menu Starfield Backdrop"
                    description="Continuously animate the 2D menu starfield. Keep OFF (static crisp starfield) for 60 FPS menu hover responsiveness on Linux/WebKitGTK."
                    checked={animatedMenuBackdrop}
                    onChange={(v) => setSetting('animatedMenuBackdrop', v)}
                  />

                  <ToggleSwitchRow
                    title="Match Dialogue & Comms-HUD"
                    description="Show mid-battle commander radio popups and play voice/chirp clips (match_dialogue_enabled)."
                    checked={matchDialogueEnabled}
                    onChange={(v) => setSetting('matchDialogueEnabled', v)}
                  />
                </div>
              </TacticalFrame>

              {/* Right Column Stacked Cards */}
              <div className="flex flex-col gap-5">
                {/* Card 1A: Backend Server Uplink (Runtime Endpoint Selector) */}
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="cyan"
                  contentClassName="p-5 gap-4"
                >
                  <div className="border-b border-[var(--spa-border-dim)] pb-3">
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-emerald)] leading-none">
                      Backend Server Uplink
                    </h2>
                    <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
                      {__ENABLE_ADMIN_TOOLS__
                        ? 'Point this client at the live server, your Raspberry Pi, local dev server, or a custom LAN/WAN host at runtime.'
                        : "Connected to the official Space Pirate's Arena live server."}
                    </p>
                  </div>
                  <ServerEndpointPicker />
                </TacticalFrame>

                {/* Card 1B: Network & Interpolation */}
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="cyan"
                  contentClassName="p-5 gap-4"
                >
                  <div className="border-b border-[var(--spa-border-dim)] pb-3">
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] leading-none">
                      Network &amp; Client Interpolation
                    </h2>
                    <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
                      Tune buffer latencies and connection smoothing parameters.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <ToggleSwitchRow
                      title="Adaptive Render Delay"
                      description="Smoothly expands interpolation buffer up to 250ms during WAN jitter or TCP stalls. Disable for fixed-delay testing."
                      checked={adaptiveRenderDelay}
                      onChange={(v) => setSetting('adaptiveRenderDelay', v)}
                    />

                    <TelemetryWell contentClassName="flex flex-col gap-2 px-3.5 py-3 font-sans">
                      <div className="flex justify-between text-xs">
                        <Label className="font-semibold text-[var(--spa-text-primary)]">
                          {adaptiveRenderDelay
                            ? 'Minimum Interpolation Render Delay'
                            : 'Fixed Interpolation Render Delay'}
                        </Label>
                        <span className="spa-tabular font-bold text-[var(--spa-cyan)]">
                          {renderDelay} ms
                        </span>
                      </div>
                      <Slider
                        aria-label="Interpolation Render Delay"
                        min={0}
                        max={250}
                        step={5}
                        value={renderDelay}
                        onValueChange={(val) => {
                          const next = Array.isArray(val) ? val[0] : val;
                          setSetting('renderDelay', next);
                        }}
                      />
                      <span className="text-[11px] text-[var(--spa-text-muted)]">
                        {adaptiveRenderDelay
                          ? 'Floor delay when network is calm (0ms disables buffering completely).'
                          : 'Static buffer behind server time used for repeatable latency tests.'}
                      </span>
                    </TelemetryWell>

                    <TelemetryWell
                      className="opacity-75"
                      contentClassName="flex flex-col gap-2 px-3.5 py-3 font-sans"
                    >
                      <div className="flex justify-between text-xs items-center">
                        <Label className="font-semibold text-[var(--spa-text-primary)]">
                          Simulated Network Latency
                          <WipBadge />
                        </Label>
                        <span className="spa-tabular font-bold text-[var(--spa-cyan)]">
                          {netSimulatedLatency} ms
                        </span>
                      </div>
                      <Slider
                        aria-label="Simulated Network Latency"
                        min={0}
                        max={500}
                        step={25}
                        value={netSimulatedLatency}
                        onValueChange={(val) => {
                          const next = Array.isArray(val) ? val[0] : val;
                          setSetting('netSimulatedLatency', next);
                        }}
                      />
                    </TelemetryWell>
                  </div>
                </TacticalFrame>

                {/* Card 2: Debug & Visualizers */}
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="amber"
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
                    <ToggleSwitchRow
                      title="Collision Wireframes"
                      description="Bounding boxes for ships and hazards."
                      checked={debugCollisions}
                      onChange={(v) => setSetting('debugCollisions', v)}
                    />
                    <ToggleSwitchRow
                      title="Radar & Aggro Ranges"
                      description="Vision and engagement rings."
                      checked={debugRadarRanges}
                      onChange={(v) => setSetting('debugRadarRanges', v)}
                    />
                  </div>
                </TacticalFrame>

                {/* Card 3: Performance & Simulation */}
                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="magenta"
                  contentClassName="p-5 gap-4"
                >
                  <div className="border-b border-[var(--spa-border-dim)] pb-3 flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[#ff8ac0] leading-none">
                        Simulation &amp; Particles
                      </h2>
                      <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
                        Manage particle emitters and AI tick scaling.
                      </p>
                    </div>
                    <UnitSpriteShowcase mode="card" units={SIM_UNITS} className="w-10 h-9 shrink-0" />
                  </div>

                  <div className="flex flex-col gap-3">
                    <TelemetryWell contentClassName="flex flex-col gap-2 px-3.5 py-3 font-sans">
                      <div className="flex justify-between text-xs items-center">
                        <Label className="font-semibold text-[var(--spa-text-primary)]">
                          Particle Density Multiplier
                        </Label>
                        <span className="spa-tabular font-bold text-[#ff8ac0]">
                          {particleDensityMultiplier.toFixed(1)}x
                        </span>
                      </div>
                      <Slider
                        aria-label="Particle Density Multiplier"
                        min={1}
                        max={20}
                        step={1}
                        value={Math.round(particleDensityMultiplier * 10)}
                        onValueChange={(val) => {
                          const tenth = Array.isArray(val) ? val[0] : val;
                          setSetting('particleDensityMultiplier', Number((tenth / 10).toFixed(1)));
                        }}
                      />
                    </TelemetryWell>

                    <TelemetryWell
                      className="opacity-75"
                      contentClassName="flex flex-col gap-2 px-3.5 py-3 font-sans"
                    >
                      <div className="flex justify-between text-xs items-center">
                        <Label className="font-semibold text-[var(--spa-text-primary)]">
                          AI Tick Interval Skip
                          <WipBadge />
                        </Label>
                        <span className="spa-tabular font-bold text-[#ff8ac0]">
                          {aiUpdateIntervalTicks} tick(s)
                        </span>
                      </div>
                      <Slider
                        aria-label="AI Tick Interval Skip"
                        min={1}
                        max={5}
                        step={1}
                        value={aiUpdateIntervalTicks}
                        onValueChange={(val) => {
                          const next = Array.isArray(val) ? val[0] : val;
                          setSetting('aiUpdateIntervalTicks', next);
                        }}
                      />
                    </TelemetryWell>
                  </div>
                </TacticalFrame>
              </div>
            </div>
          </main>
        </ScrollArea>
      </div>
    </TooltipProvider>
  );
};
