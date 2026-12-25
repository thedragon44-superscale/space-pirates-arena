// src/components/system/DeveloperSettingsDashboard.tsx
import React, { useId, useMemo, useState } from 'react';
import { Activity, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react';
import {
  PLAYER_DISPLAY_PRESET_META,
  type SelectablePlayerDisplayPreset,
  resolveEffectiveDisplayConfig,
  useDisplayConfigStore,
} from '../../config/displayConfigResolver';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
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
import { AdminConfirmDialog, DeckButton, TacticalSliderField } from '../admin/ui';
import { AdminDevTuningCard } from './AdminDevTuningCard';
import { DiagnosticsTelemetryPanel } from './DiagnosticsTelemetryPanel';
import { ServerEndpointPicker } from './ServerEndpointPicker';

interface DeveloperSettingsProps {
  player?: PlayerSession;
  isAdmin?: boolean;
  onNavigateHome?: () => void;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

const VIDEO_PRESET_ORDER: readonly SelectableVideoPreset[] = ['esports', 'balanced', 'ultra'];
const PLAYER_DISPLAY_PRESET_ORDER: readonly SelectablePlayerDisplayPreset[] = [
  'crisp_low_gpu',
  'balanced',
  'native_showcase',
];
const PLAYER_FPS_CAP_OPTIONS = [0, 30, 45, 60, 120] as const;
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
    <TelemetryWell contentClassName="flex items-center justify-between gap-3 px-3.5 py-2.5 font-sans">
      <Label
        htmlFor={id}
        className="flex flex-col items-start gap-0.5 min-w-0 flex-1 cursor-pointer"
      >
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

function matchesSearch(q: string, ...haystacks: string[]): boolean {
  if (!q) return true;
  return haystacks.some((h) => h.toLowerCase().includes(q));
}

export const DeveloperSettingsDashboard: React.FC<DeveloperSettingsProps> = ({
  player,
  isAdmin = false,
  onSelectSuite,
}) => {
  useSubmodeTag('Developer Tuning');

  const [filterQuery, setFilterQuery] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const diagnosticsModalOpen = useDiagnosticsModalStore((s) => s.open);
  const openDiagnosticsModal = useDiagnosticsModalStore((s) => s.openModal);
  const closeDiagnosticsModal = useDiagnosticsModalStore((s) => s.closeModal);

  const {
    rendererMode,
    videoPreset,
    seatColorPalette,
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
    debugCollisions,
    debugRadarRanges,
    aiUpdateIntervalTicks,
    netSimulatedLatency,
    setSetting,
    applyVideoPreset,
    resetToDefaults,
  } = useSettingsStore();

  const adminDevConfig = useDisplayConfigStore((s) => s.adminConfig);
  const userDisplaySettings = useDisplayConfigStore((s) => s.userSettings);
  const drsState = useDisplayConfigStore((s) => s.drsState);
  const lastDeviceInfo = useDisplayConfigStore((s) => s.lastDeviceInfo);
  const setUserDisplaySetting = useDisplayConfigStore((s) => s.setUserSetting);
  const applyPlayerDisplayPreset = useDisplayConfigStore((s) => s.applyPlayerPreset);
  const resetDisplayToAdminDefault = useDisplayConfigStore((s) => s.resetToAdminDefault);

  const effectiveDisplay = useMemo(
    () =>
      resolveEffectiveDisplayConfig(
        adminDevConfig,
        userDisplaySettings,
        drsState,
        lastDeviceInfo
      ),
    [adminDevConfig, userDisplaySettings, drsState, lastDeviceInfo]
  );

  const effectiveResScale = effectiveDisplay.values.display.resolutionScale;
  const effectiveDprCap = effectiveDisplay.values.display.dprCap;
  const effectiveAutoResScale = effectiveDisplay.values.display.autoResolutionScale;
  const effectiveTargetFpsCap = effectiveDisplay.values.display.targetFpsCap;
  const effectiveUpscaleSharpen = effectiveDisplay.values.display.upscaleSharpen;
  const effectiveUiScale = effectiveDisplay.values.display.uiScale;
  const effectiveParticleDensity = effectiveDisplay.values.renderPasses.particleDensity;
  const effectiveRenderDelay = effectiveDisplay.values.netcode.renderDelayMs;
  const effectiveAdaptiveRenderDelay = effectiveDisplay.values.netcode.adaptiveRenderDelay;
  const hasUserDisplayOverrides = Object.keys(userDisplaySettings).length > 0;

  const webgl2Available = probeWebGL2Support();
  const normalizedFilter = filterQuery.trim().toLowerCase();

  // Compute section visibility based on quick filter query
  const visibility = useMemo(() => {
    const q = normalizedFilter;
    const telemetry = matchesSearch(
      q,
      'live diagnostic telemetry',
      'hover main-thread cloudflare tunnel rtt api waterfall ws stream raspberry pi vitals ping'
    );

    const gRenderer = matchesSearch(q, 'renderer mode ultra webgl2 standard canvas2d shaders');
    const gPreset = matchesSearch(q, 'video quality preset esports balanced ultra custom');
    const gPalette = matchesSearch(
      q,
      'seat color palette accessibility okabe ito deuteranopia tritanopia high contrast colorblind'
    );
    const gDpr = matchesSearch(q, 'canvas resolution scale dpr 1.0x 1.5x native retina fill-rate');
    const gAutoScale = matchesSearch(q, 'auto-cap scale slow gpu dpr fill-rate stalls');
    const gLighting = matchesSearch(q, 'dynamic combat point lighting lasers muzzle explosions');
    const gBloom = matchesSearch(q, 'hdr bloom intensity webgl2 dual-kawase glow');
    const gSpaceDistortion = matchesSearch(q, 'space distortion rift lensing blast ripples');
    const gCameraShake = matchesSearch(q, 'camera micro-shake explosion recoil');
    const gShadows = matchesSearch(q, 'grounding drop-shadows gpu pass ship base');
    const gFxaa = matchesSearch(q, 'fxaa anti-aliasing edge smoothing');
    const gVfxOpacity = matchesSearch(
      q,
      'allied vfx opacity enemy vfx opacity trails weapons esports'
    );
    const gBackdrop = matchesSearch(
      q,
      'animated menu starfield backdrop 2d webkitgtk linux hover'
    );
    const gDialogue = matchesSearch(
      q,
      'match dialogue comms-hud commander radio voice chirp match_dialogue_enabled'
    );
    const graphicsCard =
      matchesSearch(q, 'graphics rendering engine') ||
      gRenderer ||
      gPreset ||
      gPalette ||
      gDpr ||
      gAutoScale ||
      gLighting ||
      gBloom ||
      gSpaceDistortion ||
      gCameraShake ||
      gShadows ||
      gFxaa ||
      gVfxOpacity ||
      gBackdrop ||
      gDialogue;
    const showAllGraphics = !q || matchesSearch(q, 'graphics rendering engine');

    const uplink = matchesSearch(
      q,
      'backend server uplink endpoint live raspberry pi local dev lan wan host'
    );

    const nAdaptive = matchesSearch(q, 'adaptive render delay interpolation buffer wan jitter');
    const nDelay = matchesSearch(
      q,
      'minimum fixed interpolation render delay buffer latency ms'
    );
    const nSimLatency = matchesSearch(q, 'simulated network latency wip ms');
    const networkCard =
      matchesSearch(q, 'network client interpolation') || nAdaptive || nDelay || nSimLatency;
    const showAllNetwork = !q || matchesSearch(q, 'network client interpolation');

    const dCollisions = matchesSearch(q, 'collision wireframes bounding boxes ships hazards');
    const dRadar = matchesSearch(q, 'radar aggro ranges vision engagement rings');
    const debugCard =
      matchesSearch(q, 'debug overlays viewports') || dCollisions || dRadar;
    const showAllDebug = !q || matchesSearch(q, 'debug overlays viewports');

    const sParticles = matchesSearch(q, 'particle density multiplier emitters');
    const sAiTick = matchesSearch(q, 'ai tick interval skip wip simulation');
    const simCard =
      matchesSearch(q, 'simulation particles performance') || sParticles || sAiTick;
    const showAllSim = !q || matchesSearch(q, 'simulation particles performance');

    const visibleCardCount = [
      telemetry,
      graphicsCard,
      uplink,
      networkCard,
      debugCard,
      simCard,
    ].filter(Boolean).length;

    return {
      telemetry,
      graphicsCard,
      showAllGraphics,
      gRenderer,
      gPreset,
      gPalette,
      gDpr,
      gAutoScale,
      gLighting,
      gBloom,
      gSpaceDistortion,
      gCameraShake,
      gShadows,
      gFxaa,
      gVfxOpacity,
      gBackdrop,
      gDialogue,
      uplink,
      networkCard,
      showAllNetwork,
      nAdaptive,
      nDelay,
      nSimLatency,
      debugCard,
      showAllDebug,
      dCollisions,
      dRadar,
      simCard,
      showAllSim,
      sParticles,
      sAiTick,
      visibleCardCount,
    };
  }, [normalizedFilter]);

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full overflow-hidden bg-[var(--spa-surface-void)] text-[var(--spa-text-primary)] flex flex-col select-none">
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
            <DeckButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setConfirmResetOpen(true)}
              className="shrink-0"
            >
              <RefreshCw className="size-3" />
              <span>Reset Defaults</span>
            </DeckButton>
          }
        />

        {/* Quick Filter Bar */}
        <div className="relative z-10 shrink-0 px-6 py-2.5 bg-[var(--spa-surface-bulkhead)] border-b-2 border-[var(--spa-border-dim)] flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md min-w-[220px]">
            <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder="Filter settings (bloom, uplink, palette, delay, radar, particles...)"
              aria-label="Filter developer settings"
              className="h-8 pl-8 pr-7 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs font-mono text-[var(--spa-text-primary)]"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                aria-label="Clear settings filter"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 font-mono text-[10px] uppercase">
            <span className="px-2 py-0.5 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] tabular-nums">
              {visibility.visibleCardCount} / 6 SECTIONS
            </span>
            {normalizedFilter && (
              <DeckButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setFilterQuery('')}
              >
                <X className="size-3" />
                <span>CLEAR</span>
              </DeckButton>
            )}
          </div>
        </div>

        {/* Main Settings Grid */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="p-6">
            {visibility.visibleCardCount === 0 ? (
              <div className="max-w-7xl mx-auto py-16 border-2 border-dashed border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-center flex flex-col items-center gap-3">
                <span className="font-mono text-xs text-[var(--spa-text-muted)]">
                  No developer settings match &ldquo;{filterQuery}&rdquo;.
                </span>
                <DeckButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setFilterQuery('')}
                >
                  CLEAR FILTER
                </DeckButton>
              </div>
            ) : (
              <div
                data-ui-id="dev.grid"
                className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5"
              >
                {/* Full-Width Live Diagnostic Telemetry Card */}
                {visibility.telemetry && (
                  <TacticalFrame
                    uiId="dev.telemetry_card"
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
                )}

                {/* Card 0: Graphics & Rendering Engine */}
                {visibility.graphicsCard && (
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
                        <UnitSpriteShowcase
                          mode="card"
                          units={GRAPHICS_UNITS}
                          className="w-10 h-9"
                        />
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
                      {(visibility.showAllGraphics || visibility.gRenderer) && (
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
                      {(visibility.showAllGraphics || visibility.gPreset) && (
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
                      )}

                      {/* Colorblind-Safe & High-Contrast Seat Palette */}
                      {(visibility.showAllGraphics || visibility.gPalette) && (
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
                                  <span
                                    className="flex items-center gap-1 shrink-0"
                                    aria-hidden="true"
                                  >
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

                      {(visibility.showAllGraphics || visibility.gDpr) && (
                        <div className="flex flex-col gap-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-[var(--spa-text-primary)]">
                              Display Profile Presets (spa_client_display_v1)
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                resetDisplayToAdminDefault();
                                setSetting(
                                  'renderDelay',
                                  adminDevConfig?.netcode.renderDelayMs ?? 120
                                );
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
                              userDisplaySettings.preset &&
                              userDisplaySettings.preset !== 'custom'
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
                                setUserDisplaySetting(
                                  'resolutionScale',
                                  Number(next.toFixed(2))
                                )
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
                              onChange={(next) =>
                                setUserDisplaySetting('dprCap', Number(next.toFixed(2)))
                              }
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
                                  setUserDisplaySetting(
                                    'upscaleSharpen',
                                    Number(next.toFixed(2))
                                  )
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
                                onChange={(next) =>
                                  setUserDisplaySetting('uiScale', Number(next.toFixed(2)))
                                }
                              />
                            </div>
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center justify-between text-[11px] font-mono">
                                <span className="text-[var(--spa-text-secondary)]">
                                  Target FPS Cap
                                </span>
                                <span className="text-[var(--spa-cyan)] font-bold">
                                  {effectiveTargetFpsCap === 0
                                    ? 'Uncapped'
                                    : `${effectiveTargetFpsCap} FPS`}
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

                      {(visibility.showAllGraphics || visibility.gAutoScale) && (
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

                      {(visibility.showAllGraphics || visibility.gLighting) && (
                        <ToggleSwitchRow
                          title="Dynamic Combat Point Lighting"
                          description="Lasers, muzzle flashes, and explosions illuminate nearby ship armor (WebGL2)."
                          checked={dynamicLighting}
                          onChange={(v) => setSetting('dynamicLighting', v)}
                        />
                      )}

                      {(visibility.showAllGraphics || visibility.gBloom) && (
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
                            onChange={(pct) =>
                              setSetting('bloomIntensity', Number((pct / 100).toFixed(2)))
                            }
                            hint="Dual-Kawase optical glow on lasers, engines, shields, and explosions (0% = OFF)."
                          />
                        </TelemetryWell>
                      )}

                      {(visibility.showAllGraphics ||
                        visibility.gSpaceDistortion ||
                        visibility.gCameraShake ||
                        visibility.gShadows ||
                        visibility.gFxaa) && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {(visibility.showAllGraphics || visibility.gSpaceDistortion) && (
                            <ToggleSwitchRow
                              title="Space Distortion"
                              description="Rift lensing & blast ripples."
                              checked={spaceDistortion}
                              onChange={(v) => setSetting('spaceDistortion', v)}
                            />
                          )}
                          {(visibility.showAllGraphics || visibility.gCameraShake) && (
                            <ToggleSwitchRow
                              title="Camera Micro-Shake"
                              description="Nearby explosion recoil."
                              checked={cameraShakeEnabled}
                              onChange={(v) => setSetting('cameraShakeEnabled', v)}
                            />
                          )}
                          {(visibility.showAllGraphics || visibility.gShadows) && (
                            <ToggleSwitchRow
                              title="Grounding Drop-Shadows"
                              description="GPU Pass 4 ship & base shadows."
                              checked={groundingShadows}
                              onChange={(v) => setSetting('groundingShadows', v)}
                            />
                          )}
                          {(visibility.showAllGraphics || visibility.gFxaa) && (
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
                      {(visibility.showAllGraphics || visibility.gVfxOpacity) && (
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
                            onChange={(pct) =>
                              setSetting('allyVfxOpacity', Number((pct / 100).toFixed(2)))
                            }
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
                            onChange={(pct) =>
                              setSetting('enemyVfxOpacity', Number((pct / 100).toFixed(2)))
                            }
                            hint="Dial back friendly trails/weapons to keep enemy fire crystal-clear in heavy fleet brawls."
                          />
                        </TelemetryWell>
                      )}

                      {(visibility.showAllGraphics || visibility.gBackdrop) && (
                        <ToggleSwitchRow
                          title="Animated Menu Starfield Backdrop"
                          description="Continuously animate the 2D menu starfield. Keep OFF (static crisp starfield) for 60 FPS menu hover responsiveness on Linux/WebKitGTK."
                          checked={animatedMenuBackdrop}
                          onChange={(v) => setSetting('animatedMenuBackdrop', v)}
                        />
                      )}

                      {(visibility.showAllGraphics || visibility.gDialogue) && (
                        <ToggleSwitchRow
                          title="Match Dialogue & Comms-HUD"
                          description="Show mid-battle commander radio popups and play voice/chirp clips (match_dialogue_enabled)."
                          checked={matchDialogueEnabled}
                          onChange={(v) => setSetting('matchDialogueEnabled', v)}
                        />
                      )}
                    </div>
                  </TacticalFrame>
                )}

                {/* Right Column Stacked Cards */}
                {(visibility.uplink ||
                  visibility.networkCard ||
                  visibility.debugCard ||
                  visibility.simCard) && (
                  <div data-ui-id="dev.right_stack" className="flex flex-col gap-5">
                    {/* Card 1A: Backend Server Uplink (Runtime Endpoint Selector) */}
                    {visibility.uplink && (
                      <TacticalFrame
                        uiId="dev.uplink_card"
                        variant="telemetry"
                        chamfer="md"
                        accent="cyan"
                        contentClassName="p-5 gap-4"
                      >
                        <div className="border-b border-[var(--spa-border-dim)] pb-3">
                          <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] leading-none">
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
                    )}

                    {/* Card 1B: Network & Interpolation */}
                    {visibility.networkCard && (
                      <TacticalFrame
                        uiId="dev.network_card"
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
                          {(visibility.showAllNetwork || visibility.nAdaptive) && (
                            <ToggleSwitchRow
                              title={`Adaptive Render Delay (${effectiveDisplay.sources.adaptiveRenderDelay})`}
                              description="Smoothly expands interpolation buffer within server bounds during WAN jitter or TCP stalls. Disable for fixed-delay testing."
                              checked={effectiveAdaptiveRenderDelay}
                              onChange={(v) => {
                                setUserDisplaySetting('adaptiveRenderDelay', v);
                                setSetting('adaptiveRenderDelay', v);
                              }}
                            />
                          )}

                          {(visibility.showAllNetwork || visibility.nDelay) && (
                            <TelemetryWell contentClassName="px-3.5 py-3 font-sans">
                              <TacticalSliderField
                                label={
                                  effectiveAdaptiveRenderDelay
                                    ? `Minimum Interpolation Render Delay (${effectiveDisplay.sources.renderDelayMs})`
                                    : `Fixed Interpolation Render Delay (${effectiveDisplay.sources.renderDelayMs})`
                                }
                                accent="cyan"
                                min={effectiveDisplay.values.netcode.minRenderDelayMs}
                                max={effectiveDisplay.values.netcode.maxRenderDelayMs}
                                step={5}
                                integer
                                unit="ms"
                                value={effectiveRenderDelay}
                                onChange={(next) => {
                                  setUserDisplaySetting('renderDelay', next);
                                  setSetting('renderDelay', next);
                                }}
                                hint={`Clamped to server admin bounds (${effectiveDisplay.values.netcode.minRenderDelayMs}–${effectiveDisplay.values.netcode.maxRenderDelayMs}ms).`}
                              />
                            </TelemetryWell>
                          )}

                          {(visibility.showAllNetwork || visibility.nSimLatency) && (
                            <TelemetryWell
                              className="opacity-80"
                              contentClassName="px-3.5 py-3 font-sans"
                            >
                              <div className="flex items-center mb-1">
                                <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)]">
                                  Experimental Simulation
                                </span>
                                <WipBadge />
                              </div>
                              <TacticalSliderField
                                label="Simulated Network Latency"
                                accent="cyan"
                                min={0}
                                max={500}
                                step={25}
                                integer
                                unit="ms"
                                value={netSimulatedLatency}
                                onChange={(next) => setSetting('netSimulatedLatency', next)}
                              />
                            </TelemetryWell>
                          )}
                        </div>
                      </TacticalFrame>
                    )}

                    {/* Card 2: Debug & Visualizers */}
                    {visibility.debugCard && (
                      <TacticalFrame
                        uiId="dev.debug_card"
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
                          {(visibility.showAllDebug || visibility.dCollisions) && (
                            <ToggleSwitchRow
                              title="Collision Wireframes"
                              description="Bounding boxes for ships and hazards."
                              checked={debugCollisions}
                              onChange={(v) => setSetting('debugCollisions', v)}
                            />
                          )}
                          {(visibility.showAllDebug || visibility.dRadar) && (
                            <ToggleSwitchRow
                              title="Radar & Aggro Ranges"
                              description="Vision and engagement rings."
                              checked={debugRadarRanges}
                              onChange={(v) => setSetting('debugRadarRanges', v)}
                            />
                          )}
                        </div>
                      </TacticalFrame>
                    )}

                    {/* Card 3: Performance & Simulation */}
                    {visibility.simCard && (
                      <TacticalFrame
                        uiId="dev.sim_card"
                        variant="telemetry"
                        chamfer="md"
                        accent="magenta"
                        contentClassName="p-5 gap-4"
                      >
                        <div className="border-b border-[var(--spa-border-dim)] pb-3 flex items-center justify-between gap-2">
                          <div>
                            <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-magenta)] leading-none">
                              Simulation &amp; Particles
                            </h2>
                            <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
                              Manage particle emitters and AI tick scaling.
                            </p>
                          </div>
                          <UnitSpriteShowcase
                            mode="card"
                            units={SIM_UNITS}
                            className="w-10 h-9 shrink-0"
                          />
                        </div>

                        <div className="flex flex-col gap-3">
                          {(visibility.showAllSim || visibility.sParticles) && (
                            <TelemetryWell contentClassName="px-3.5 py-3 font-sans">
                              <TacticalSliderField
                                label="Particle Density Multiplier"
                                accent="magenta"
                                min={0.1}
                                max={1.5}
                                step={0.05}
                                unit="×"
                                value={effectiveParticleDensity}
                                onChange={(next) => {
                                  const rounded = Number(next.toFixed(2));
                                  setUserDisplaySetting('particleDensity', rounded);
                                  setSetting('particleDensityMultiplier', rounded);
                                }}
                              />
                            </TelemetryWell>
                          )}

                          {(visibility.showAllSim || visibility.sAiTick) && (
                            <TelemetryWell
                              className="opacity-80"
                              contentClassName="px-3.5 py-3 font-sans"
                            >
                              <div className="flex items-center mb-1">
                                <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)]">
                                  Experimental Simulation
                                </span>
                                <WipBadge />
                              </div>
                              <TacticalSliderField
                                label="AI Tick Interval Skip"
                                accent="magenta"
                                min={1}
                                max={5}
                                step={1}
                                integer
                                unit="t"
                                value={aiUpdateIntervalTicks}
                                onChange={(next) => setSetting('aiUpdateIntervalTicks', next)}
                              />
                            </TelemetryWell>
                          )}
                        </div>
                      </TacticalFrame>
                    )}
                  </div>
                )}

                {isAdmin && (
                  <div data-ui-id="dev.admin_tuning_card" className="mt-2">
                    <AdminDevTuningCard />
                  </div>
                )}
              </div>
            )}
          </main>
        </ScrollArea>

        <AdminConfirmDialog
          open={confirmResetOpen}
          accent="amber"
          title="Reset Developer Settings to Defaults"
          description="Restore all runtime graphics, WebGL2 shaders, VFX opacity, interpolation delay, and debug overlays back to their factory/admin defaults."
          impactItems={[
            { label: 'Active Video Preset', value: videoPreset.toUpperCase(), tone: 'amber' },
            { label: 'Seat Color Palette', value: SEAT_PALETTE_LABELS[seatColorPalette] },
            { label: 'Render Delay', value: `${effectiveRenderDelay} ms` },
          ]}
          confirmLabel="Reset Defaults"
          onCancel={() => setConfirmResetOpen(false)}
          onConfirm={() => {
            resetToDefaults();
            resetDisplayToAdminDefault();
            setConfirmResetOpen(false);
          }}
        />
      </div>
    </TooltipProvider>
  );
};
