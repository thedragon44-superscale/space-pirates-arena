// src/components/common/ClientSettingsSidebar.tsx
// Universal right-side Account & Client Settings Sidebar accessible to all players.
// Stores graphics, frame-pacing, and network smoothing strictly per-device in localStorage
// ('spa_graphics_config_v1') — never persisted to PostgreSQL.
import React, { useEffect, useId, useState } from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';
import { create } from 'zustand';
import {
  Activity,
  Coins,
  Crown,
  Gauge,
  LogOut,
  Monitor,
  Sliders,
  Sparkles,
  Wifi,
  X,
} from 'lucide-react';
import {
  PLAYER_DISPLAY_PRESET_META,
  type SelectablePlayerDisplayPreset,
  resolveEffectiveDisplayConfig,
  useDisplayConfigStore,
} from '../../config/displayConfigResolver';
import {
  FRAME_CAP_OPTIONS,
  NET_SMOOTHING_DELAY_MS,
  PARTICLE_BUDGET_OPTIONS,
  clampClientRenderDelayMs,
  liveGraphicsRuntime,
  useGraphicsConfigStore,
  type FrameCap,
  type NetSmoothingMode,
  type ParticleBudget,
  type PbrQuality,
  type QualityPreset,
} from '../../config/graphicsConfig';
import { useStoreCartStore } from '../../config/storeCartStore';
import { formatSpaceBucks } from '../../services/storeService';
import { isHouseAdminRole, type PlayerSession } from '../../services/walletService';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ChamferButton, TelemetryWell } from '@/components/ui/tactical';

interface ClientSettingsUiState {
  open: boolean;
  openSidebar: () => void;
  closeSidebar: () => void;
  toggleSidebar: () => void;
}

export const useClientSettingsUiStore = create<ClientSettingsUiState>((set) => ({
  open: false,
  openSidebar: () => set({ open: true }),
  closeSidebar: () => set({ open: false }),
  toggleSidebar: () => set((s) => ({ open: !s.open })),
}));

export interface ClientSettingsSidebarProps {
  player: PlayerSession;
  onOpenWallet?: () => void;
  onLogout?: () => void;
}

const PRESET_OPTIONS: readonly { id: Exclude<QualityPreset, 'custom'>; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Med' },
  { id: 'high', label: 'High' },
];

const PBR_OPTIONS: readonly { id: PbrQuality; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const NET_SMOOTHING_OPTIONS: readonly {
  id: NetSmoothingMode;
  label: string;
  sublabel: string;
}[] = [
  { id: 'tight', label: 'Tight', sublabel: `${NET_SMOOTHING_DELAY_MS.tight}ms` },
  { id: 'balanced', label: 'Balanced', sublabel: `${NET_SMOOTHING_DELAY_MS.balanced}ms` },
  { id: 'high_jitter', label: 'High Jitter', sublabel: `${NET_SMOOTHING_DELAY_MS.high_jitter}ms` },
  { id: 'adaptive', label: 'Adaptive', sublabel: 'p95 Auto' },
];

export const ClientSettingsSidebar: React.FC<ClientSettingsSidebarProps> = ({
  player,
  onOpenWallet,
  onLogout,
}) => {
  const open = useClientSettingsUiStore((s) => s.open);
  const closeSidebar = useClientSettingsUiStore((s) => s.closeSidebar);

  const config = useGraphicsConfigStore((s) => s.config);
  const detectedPreset = useGraphicsConfigStore((s) => s.detectedPreset);
  const detectedGpuRenderer = useGraphicsConfigStore((s) => s.detectedGpuRenderer);
  const initialAntialias = useGraphicsConfigStore((s) => s.initialAntialias);
  const devNetBounds = useGraphicsConfigStore((s) => s.devNetBounds);
  const autoTuneState = useGraphicsConfigStore((s) => s.autoTuneState);
  const autoTuneMessage = useGraphicsConfigStore((s) => s.autoTuneMessage);
  const applyPreset = useGraphicsConfigStore((s) => s.applyPreset);
  const setKnob = useGraphicsConfigStore((s) => s.setKnob);
  const startAutoTune = useGraphicsConfigStore((s) => s.startAutoTune);

  const adminDevConfig = useDisplayConfigStore((s) => s.adminConfig);
  const userDisplaySettings = useDisplayConfigStore((s) => s.userSettings);
  const drsState = useDisplayConfigStore((s) => s.drsState);
  const lastDeviceInfo = useDisplayConfigStore((s) => s.lastDeviceInfo);
  const setUserDisplaySetting = useDisplayConfigStore((s) => s.setUserSetting);
  const applyPlayerDisplayPreset = useDisplayConfigStore((s) => s.applyPlayerPreset);
  const resetDisplayToAdminDefault = useDisplayConfigStore((s) => s.resetToAdminDefault);

  const effectiveDisplay = resolveEffectiveDisplayConfig(
    adminDevConfig,
    userDisplaySettings,
    drsState,
    lastDeviceInfo
  );

  const balanceCents = useStoreCartStore((s) => s.balanceCents);
  const isAdmin = isHouseAdminRole(player.role);

  const dynResId = useId();
  const aaId = useId();
  const perfHudId = useId();

  // Calmly poll live runtime telemetry ONLY while sidebar is open (zero overhead when closed)
  const [liveTelemetry, setLiveTelemetry] = useState(() => ({
    viewportMounted: liveGraphicsRuntime.viewportMounted,
    fps: Math.round(liveGraphicsRuntime.fps),
    avgFrameMs: Math.round(liveGraphicsRuntime.avgFrameMs * 10) / 10,
    activeScale: liveGraphicsRuntime.activeRenderScale,
    effectiveDelayMs: Math.round(liveGraphicsRuntime.effectiveRenderDelayMs),
    p95GapMs: Math.round(liveGraphicsRuntime.arrivalGapP95Ms),
  }));

  useEffect(() => {
    if (!open) return;
    const sample = () => {
      setLiveTelemetry({
        viewportMounted: liveGraphicsRuntime.viewportMounted,
        fps: Math.round(liveGraphicsRuntime.fps),
        avgFrameMs: Math.round(liveGraphicsRuntime.avgFrameMs * 10) / 10,
        activeScale: Math.round(liveGraphicsRuntime.activeRenderScale * 100) / 100,
        effectiveDelayMs: Math.round(liveGraphicsRuntime.effectiveRenderDelayMs),
        p95GapMs: Math.round(liveGraphicsRuntime.arrivalGapP95Ms),
      });
    };
    sample();
    const id = window.setInterval(sample, 400);
    return () => window.clearInterval(id);
  }, [open]);

  const aaNeedsReload = initialAntialias !== null && config.antialias !== initialAntialias;

  const fixedDelayDisplay =
    config.netSmoothing === 'adaptive'
      ? liveTelemetry.viewportMounted
        ? `${liveTelemetry.effectiveDelayMs}ms live`
        : `${clampClientRenderDelayMs(config.renderDelayMs, devNetBounds)}ms target`
      : `${clampClientRenderDelayMs(NET_SMOOTHING_DELAY_MS[config.netSmoothing], devNetBounds)}ms locked`;

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) closeSidebar();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Backdrop className="fixed inset-0 isolate z-[100] bg-[rgba(3,5,10,0.72)] transition-opacity duration-75 ease-linear data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <DialogPrimitive.Popup
          aria-label="Account and Client Settings"
          className="fixed top-0 right-0 bottom-0 z-[100] w-full max-w-[396px] flex flex-col border-l-2 border-[var(--spa-border-cyan)] bg-[#0a0e17] text-[var(--spa-text-primary)] shadow-[-16px_0_48px_rgba(0,0,0,0.92)] outline-none select-none"
        >
          {/* Specular Top Hairline */}
          <div
            aria-hidden="true"
            className="pointer-events-none h-[2px] w-full shrink-0 bg-[linear-gradient(90deg,rgba(0,229,255,0.75)_0%,rgba(255,42,133,0.45)_55%,rgba(255,157,0,0.75)_100%)]"
          />

          {/* Account Header */}
          <div className="shrink-0 px-4 py-3 border-b border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="size-2 bg-[var(--spa-emerald)] shrink-0" />
                <DialogPrimitive.Title className="font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                  {player.username}
                </DialogPrimitive.Title>
                {isAdmin && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm bg-[rgba(255,157,0,0.18)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-display text-[9px] font-bold uppercase tracking-[0.1em] shrink-0">
                    <Crown className="size-2.5" />
                    <span>Admin</span>
                  </span>
                )}
              </div>
              <DialogPrimitive.Description className="font-mono text-[10px] text-[var(--spa-text-muted)] mt-1">
                Account &amp; Per-Device Client Settings (Local Storage)
              </DialogPrimitive.Description>

              <div className="mt-2.5 flex items-center gap-2">
                {onOpenWallet && (
                  <button
                    type="button"
                    onClick={() => {
                      closeSidebar();
                      onOpenWallet();
                    }}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[rgba(255,157,0,0.12)] hover:bg-[rgba(255,157,0,0.2)] text-[var(--spa-amber-hot)] font-mono text-[10px] font-bold spa-tabular spa-snap cursor-pointer"
                  >
                    <Coins className="size-3 shrink-0" />
                    <span>{formatSpaceBucks(balanceCents)}</span>
                  </button>
                )}
                {onLogout && (
                  <button
                    type="button"
                    onClick={() => {
                      closeSidebar();
                      onLogout();
                    }}
                    className="inline-flex items-center gap-1.5 h-7 px-2.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.88)] hover:border-[var(--spa-border-magenta)] hover:text-[#ff85bb] text-[var(--spa-text-secondary)] font-mono text-[10px] uppercase spa-snap cursor-pointer"
                  >
                    <LogOut className="size-3 shrink-0" />
                    <span>Log Out</span>
                  </button>
                )}
              </div>
            </div>

            <DialogPrimitive.Close
              aria-label="Close Settings Sidebar"
              className="size-8 inline-flex items-center justify-center spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.9)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:text-[var(--spa-cyan)] spa-snap cursor-pointer shrink-0"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>

          {/* Scrollable Graphics & Pacing Controls */}
          <ScrollArea className="flex-1 min-h-0">
            <div className="p-4 flex flex-col gap-4">
              {/* Section Heading */}
              <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-2">
                <div className="flex items-center gap-2">
                  <Monitor className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                  <h3 className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                    Graphics &amp; Pacing
                  </h3>
                </div>
                <span
                  className={cn(
                    'px-1.5 py-0.5 spa-chamfer-sm border font-mono text-[9px] font-bold uppercase',
                    config.preset === 'custom'
                      ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                      : 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]'
                  )}
                >
                  {config.preset === 'auto' && detectedPreset
                    ? `Auto · ${detectedPreset}`
                    : config.preset}
                </span>
              </div>

              {/* Preset Selector */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--spa-text-primary)]">
                    Quality Preset
                  </span>
                  {detectedGpuRenderer && (
                    <span
                      title={detectedGpuRenderer}
                      className="font-mono text-[9px] text-[var(--spa-text-muted)] max-w-[190px] truncate"
                    >
                      {detectedGpuRenderer}
                    </span>
                  )}
                </div>
                <ToggleGroup
                  multiple={false}
                  spacing={1}
                  value={config.preset === 'custom' ? [] : [config.preset]}
                  onValueChange={(nextValues) => {
                    if (nextValues.length === 0) return;
                    const v = nextValues[0];
                    if (v === 'auto' || v === 'low' || v === 'medium' || v === 'high') {
                      applyPreset(v);
                    }
                  }}
                  aria-label="Graphics Quality Preset"
                  className="w-full grid grid-cols-4 gap-1.5"
                >
                  {PRESET_OPTIONS.map((opt) => (
                    <ToggleGroupItem
                      key={opt.id}
                      value={opt.id}
                      className="h-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                    >
                      {opt.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                {config.preset === 'custom' && (
                  <span className="font-mono text-[9px] text-[var(--spa-amber-hot)]">
                    Custom profile active — pick a preset above to re-sync.
                  </span>
                )}
              </div>

              {/* Arena Render Scale (0.05-step slider + Player Presets + Admin Default Reset) */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--spa-text-primary)]">
                    Display Presets
                  </span>
                  <button
                    type="button"
                    onClick={() => resetDisplayToAdminDefault()}
                    className="px-1.5 py-0.5 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[rgba(255,157,0,0.12)] hover:bg-[rgba(255,157,0,0.22)] text-[var(--spa-amber-hot)] font-mono text-[9px] font-bold uppercase cursor-pointer"
                  >
                    Reset to Admin Default
                  </button>
                </div>
                <ToggleGroup
                  multiple={false}
                  spacing={1}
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
                  className="w-full grid grid-cols-3 gap-1"
                >
                  {(
                    ['crisp_low_gpu', 'balanced', 'native_showcase'] as const
                  ).map((presetId) => (
                    <ToggleGroupItem
                      key={presetId}
                      value={presetId}
                      title={PLAYER_DISPLAY_PRESET_META[presetId].description}
                      className="h-7 px-1 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[9px] font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer truncate"
                    >
                      {PLAYER_DISPLAY_PRESET_META[presetId].label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>

                <div className="flex items-center justify-between text-[11px] pt-1">
                  <span className="font-semibold text-[var(--spa-text-primary)]">
                    Arena Resolution Scale
                  </span>
                  <span className="font-mono text-[10px] font-bold text-[var(--spa-cyan)] spa-tabular">
                    {effectiveDisplay.values.display.resolutionScale.toFixed(2)}x
                    <span className="text-[var(--spa-text-muted)] ml-1">
                      ({effectiveDisplay.sources.resolutionScale})
                    </span>
                    {liveTelemetry.viewportMounted &&
                      Math.abs(
                        liveTelemetry.activeScale -
                          effectiveDisplay.values.display.resolutionScale
                      ) > 0.01 && (
                        <span className="text-[var(--spa-amber-hot)] ml-1">
                          · eff {effectiveDisplay.values.display.effectiveDpr.toFixed(2)}x
                        </span>
                      )}
                  </span>
                </div>
                <input
                  type="range"
                  aria-label="Arena Resolution Scale"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={effectiveDisplay.values.display.resolutionScale}
                  onChange={(e) =>
                    setUserDisplaySetting(
                      'resolutionScale',
                      Number(Number(e.target.value).toFixed(2))
                    )
                  }
                  className="w-full accent-[#00e5ff] cursor-pointer"
                />
                <div className="flex items-center justify-between font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular">
                  <span>0.50x</span>
                  <span>DPR Cap: {effectiveDisplay.values.display.dprCap.toFixed(2)}x</span>
                  <span>2.00x</span>
                </div>
                <span className="text-[10px] text-[var(--spa-text-muted)]">
                  Scales WebGL2 arena buffer only — React HUD &amp; telemetry stay native crisp.
                </span>
              </div>

              {/* PBR Detail */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--spa-text-primary)]">PBR Detail</span>
                  <span className="font-mono text-[10px] uppercase text-[var(--spa-text-secondary)]">
                    {config.pbrQuality === 'low'
                      ? 'Albedo Only'
                      : config.pbrQuality === 'medium'
                      ? 'Albedo + Normal'
                      : 'Full PBR + ORM'}
                  </span>
                </div>
                <ToggleGroup
                  multiple={false}
                  spacing={1}
                  value={[config.pbrQuality]}
                  onValueChange={(nextValues) => {
                    if (nextValues.length === 0) return;
                    const v = nextValues[0];
                    if (v === 'low' || v === 'medium' || v === 'high') {
                      setKnob('pbrQuality', v);
                    }
                  }}
                  aria-label="PBR Detail"
                  className="w-full grid grid-cols-3 gap-1.5"
                >
                  {PBR_OPTIONS.map((opt) => (
                    <ToggleGroupItem
                      key={opt.id}
                      value={opt.id}
                      className="h-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-emerald-dim)] data-pressed:border-[var(--spa-emerald)] data-pressed:text-[var(--spa-emerald)] spa-snap cursor-pointer"
                    >
                      {opt.label}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              {/* Particles Budget */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--spa-text-primary)]">Particles</span>
                  <span className="font-mono text-[10px] font-bold text-[var(--spa-emerald)] spa-tabular">
                    {Math.round(config.particleBudget * 100)}%
                  </span>
                </div>
                <ToggleGroup
                  multiple={false}
                  spacing={1}
                  value={[String(config.particleBudget)]}
                  onValueChange={(nextValues) => {
                    if (nextValues.length === 0) return;
                    const v = Number(nextValues[0]) as ParticleBudget;
                    if (PARTICLE_BUDGET_OPTIONS.includes(v)) {
                      setKnob('particleBudget', v);
                    }
                  }}
                  aria-label="Particle Budget"
                  className="w-full grid grid-cols-3 gap-1.5"
                >
                  {PARTICLE_BUDGET_OPTIONS.map((budget) => (
                    <ToggleGroupItem
                      key={budget}
                      value={String(budget)}
                      className="h-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] font-bold text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-emerald-dim)] data-pressed:border-[var(--spa-emerald)] data-pressed:text-[var(--spa-emerald)] spa-snap cursor-pointer spa-tabular"
                    >
                      {Math.round(budget * 100)}%
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              {/* Frame Cap */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--spa-text-primary)]">Frame Cap</span>
                  <span className="font-mono text-[10px] uppercase text-[var(--spa-cyan)]">
                    {config.frameCap === 'vsync' ? 'VSync' : `${config.frameCap} FPS`}
                  </span>
                </div>
                <ToggleGroup
                  multiple={false}
                  spacing={1}
                  value={[String(config.frameCap)]}
                  onValueChange={(nextValues) => {
                    if (nextValues.length === 0) return;
                    const raw = nextValues[0];
                    const next: FrameCap = raw === 'vsync' ? 'vsync' : raw === '30' ? 30 : 60;
                    if (FRAME_CAP_OPTIONS.includes(next)) {
                      setKnob('frameCap', next);
                    }
                  }}
                  aria-label="Frame Cap"
                  className="w-full grid grid-cols-3 gap-1.5"
                >
                  {FRAME_CAP_OPTIONS.map((cap) => (
                    <ToggleGroupItem
                      key={String(cap)}
                      value={String(cap)}
                      className="h-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                    >
                      {cap === 'vsync' ? 'VSync' : `${cap} FPS`}
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
              </div>

              {/* Dynamic Resolution & Antialiasing Toggles */}
              <div className="flex flex-col gap-2">
                <TelemetryWell contentClassName="flex items-center justify-between gap-3 px-3 py-2.5 font-sans">
                  <Label
                    htmlFor={dynResId}
                    className="flex flex-col items-start gap-0.5 min-w-0 flex-1 cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-[var(--spa-text-primary)]">
                      Dynamic Resolution
                    </span>
                    <span className="text-[10px] font-normal text-[var(--spa-text-secondary)]">
                      Auto-scale to hold 60 FPS
                    </span>
                  </Label>
                  <Switch
                    id={dynResId}
                    checked={config.dynamicResolution}
                    onCheckedChange={(checked) => setKnob('dynamicResolution', checked)}
                  />
                </TelemetryWell>

                <TelemetryWell contentClassName="flex items-center justify-between gap-3 px-3 py-2.5 font-sans">
                  <Label
                    htmlFor={aaId}
                    className="flex flex-col items-start gap-0.5 min-w-0 flex-1 cursor-pointer"
                  >
                    <span className="text-xs font-semibold text-[var(--spa-text-primary)] flex items-center gap-1.5 flex-wrap">
                      <span>Antialiasing (MSAA)</span>
                      {aaNeedsReload && (
                        <span className="px-1.5 py-0.5 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-mono text-[9px] font-bold uppercase">
                          Reload to apply
                        </span>
                      )}
                    </span>
                    <span className="text-[10px] font-normal text-[var(--spa-text-secondary)]">
                      Applies on reload (avoids live context reset)
                    </span>
                  </Label>
                  <Switch
                    id={aaId}
                    checked={config.antialias}
                    onCheckedChange={(checked) => setKnob('antialias', checked)}
                  />
                </TelemetryWell>
              </div>

              {/* Network Smoothing */}
              <div className="flex flex-col gap-1.5 pt-1 border-t border-[var(--spa-border-dim)]">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[var(--spa-text-primary)] flex items-center gap-1.5">
                    <Wifi className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                    <span>Network Smoothing</span>
                  </span>
                  <span className="font-mono text-[10px] font-bold text-[var(--spa-emerald)] spa-tabular">
                    {fixedDelayDisplay}
                  </span>
                </div>
                <ToggleGroup
                  multiple={false}
                  spacing={1}
                  value={[config.netSmoothing]}
                  onValueChange={(nextValues) => {
                    if (nextValues.length === 0) return;
                    const v = nextValues[0];
                    if (
                      v === 'tight' ||
                      v === 'balanced' ||
                      v === 'high_jitter' ||
                      v === 'adaptive'
                    ) {
                      setKnob('netSmoothing', v);
                      setUserDisplaySetting('adaptiveRenderDelay', v === 'adaptive');
                      if (v !== 'adaptive') {
                        setUserDisplaySetting('renderDelay', NET_SMOOTHING_DELAY_MS[v]);
                      }
                    }
                  }}
                  aria-label="Network Smoothing"
                  className="w-full grid grid-cols-2 gap-1.5"
                >
                  {NET_SMOOTHING_OPTIONS.map((opt) => (
                    <ToggleGroupItem
                      key={opt.id}
                      value={opt.id}
                      className="h-auto py-1.5 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex flex-col items-start justify-center text-left text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-white data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-white spa-snap cursor-pointer"
                    >
                      <span className="font-mono text-[10px] font-bold uppercase leading-tight">
                        {opt.label}
                      </span>
                      <span className="font-mono text-[9px] text-[var(--spa-text-muted)] leading-tight spa-tabular">
                        {opt.sublabel}
                      </span>
                    </ToggleGroupItem>
                  ))}
                </ToggleGroup>
                <span className="font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular">
                  Server ruleset bounds: {devNetBounds.minRenderDelayMs}–{devNetBounds.maxRenderDelayMs}ms (updates live without reconnect)
                </span>
              </div>

              {/* Performance HUD Toggle */}
              <TelemetryWell contentClassName="flex items-center justify-between gap-3 px-3 py-2.5 font-sans">
                <Label
                  htmlFor={perfHudId}
                  className="flex flex-col items-start gap-0.5 min-w-0 flex-1 cursor-pointer"
                >
                  <span className="text-xs font-semibold text-[var(--spa-text-primary)] flex items-center gap-1.5">
                    <Activity className="size-3 text-[var(--spa-emerald)] shrink-0" />
                    <span>Performance HUD Overlay</span>
                  </span>
                  <span className="text-[10px] font-normal text-[var(--spa-text-secondary)]">
                    Show live FPS, frameMs, active scale &amp; WS p95 gap
                  </span>
                </Label>
                <Switch
                  id={perfHudId}
                  checked={config.showPerfHud}
                  onCheckedChange={(checked) => setKnob('showPerfHud', checked)}
                />
              </TelemetryWell>

              {/* Auto-Tune (3s Benchmark) */}
              <div className="pt-1 border-t border-[var(--spa-border-dim)] flex flex-col gap-2">
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="sm"
                  disabled={autoTuneState === 'running'}
                  onClick={() => startAutoTune()}
                  className="w-full justify-center"
                >
                  {autoTuneState === 'running' ? (
                    <>
                      <Gauge className="size-3.5 text-[var(--spa-amber-hot)] animate-pulse" />
                      <span>Benchmarking Live Frame Times (3s)...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="size-3.5 text-[var(--spa-cyan)]" />
                      <span>Auto-Tune (3s Benchmark)</span>
                    </>
                  )}
                </ChamferButton>

                {autoTuneMessage && (
                  <div
                    className={cn(
                      'px-2.5 py-1.5 border font-mono text-[10px] leading-snug',
                      autoTuneState === 'unavailable'
                        ? 'border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                        : autoTuneState === 'running'
                        ? 'border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                        : 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                    )}
                  >
                    {autoTuneMessage}
                  </div>
                )}

                {liveTelemetry.viewportMounted && (
                  <div className="px-2.5 py-1.5 bg-[#06070a] border border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-secondary)] flex items-center justify-between spa-tabular">
                    <span>LIVE: {liveTelemetry.fps} FPS ({liveTelemetry.avgFrameMs.toFixed(1)}ms)</span>
                    <span>WS p95: {liveTelemetry.p95GapMs}ms</span>
                  </div>
                )}
              </div>
            </div>
          </ScrollArea>

          {/* Footer Note */}
          <div className="shrink-0 px-4 py-2 border-t border-[var(--spa-border-dim)] bg-[#06070a] flex items-center justify-between font-mono text-[9px] text-[var(--spa-text-muted)] uppercase">
            <span className="inline-flex items-center gap-1">
              <Sliders className="size-2.5 text-[var(--spa-cyan)]" />
              <span>Device Profile · Local Only</span>
            </span>
            <span>ESC to Close</span>
          </div>
        </DialogPrimitive.Popup>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};
