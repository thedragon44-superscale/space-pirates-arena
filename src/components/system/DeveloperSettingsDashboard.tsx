// src/components/system/DeveloperSettingsDashboard.tsx
import React, { useId } from 'react';
import { Activity, RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useSettingsStore } from '../../config/settingsStore';
import { useSubmodeTag } from '../../config/shellStore';
import { probeWebGL2Support } from '../../renderer/webgl2/glUtils';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TooltipProvider } from '@/components/ui/tooltip';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { DiagnosticsTelemetryPanel } from './DiagnosticsTelemetryPanel';
import { ServerEndpointPicker } from './ServerEndpointPicker';

interface DeveloperSettingsProps {
  isAdmin?: boolean;
  onNavigateHome?: () => void;
}

const WipBadge: React.FC = () => (
  <Badge
    variant="outline"
    className="ml-2 h-4 px-1.5 py-0 bg-amber-500/15 border-amber-400/40 text-amber-300 text-[9px] font-bold"
  >
    WIP
  </Badge>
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
    <div className="flex items-center justify-between gap-3 bg-[#040814]/88 border border-white/[0.08] px-3.5 py-3 rounded-none hover:border-white/20 transition-colors">
      <Label htmlFor={id} className="flex flex-col items-start gap-0.5 min-w-0 flex-1 cursor-pointer">
        <span className="text-xs font-semibold text-white leading-snug">{title}</span>
        <span className="text-[11px] font-normal text-slate-400 leading-snug">{description}</span>
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </div>
  );
};

export const DeveloperSettingsDashboard: React.FC<DeveloperSettingsProps> = ({
  isAdmin = false,
}) => {
  useSubmodeTag('Developer Tuning');

  const diagnosticsModalOpen = useDiagnosticsModalStore((s) => s.open);
  const openDiagnosticsModal = useDiagnosticsModalStore((s) => s.openModal);
  const closeDiagnosticsModal = useDiagnosticsModalStore((s) => s.closeModal);

  const {
    rendererMode,
    resolutionScale,
    dynamicLighting,
    bloomIntensity,
    spaceDistortion,
    cameraShakeEnabled,
    animatedMenuBackdrop,
    matchDialogueEnabled,
    renderDelay,
    debugCollisions,
    debugRadarRanges,
    particleDensityMultiplier,
    aiUpdateIntervalTicks,
    netSimulatedLatency,
    setSetting,
    resetToDefaults,
  } = useSettingsStore();

  const webgl2Available = probeWebGL2Support();

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full overflow-hidden bg-[#050811] text-slate-100 flex flex-col select-none">
        <MenuSpaceBackdrop accentTint="neutral" />

        {/* Slim Workspace Sub-Bar */}
        <div className="relative z-10 h-10 shrink-0 px-4 sm:px-6 bg-[#070b15]/92 border-b border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="size-3.5 text-amber-300 shrink-0" />
            <span className="text-[11px] font-mono text-slate-400 truncate">
              Runtime Graphics, WebGL2 Shaders &amp; Simulation Configuration
            </span>
          </div>
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={resetToDefaults}
            className="bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.12] text-slate-200 hover:text-white text-[11px] font-semibold cursor-pointer shrink-0"
          >
            <RefreshCw className="size-3" />
            <span>Reset Defaults</span>
          </Button>
        </div>

        {/* Main Settings Grid */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="p-6">
            <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5 animate-menu-in">
              {/* Full-Width Live Diagnostic Telemetry Card */}
              <section className="lg:col-span-2 bg-[#070c18]/94 border border-cyan-400/30 rounded-none p-5 flex flex-col gap-4 shadow-[0_18px_48px_rgba(0,0,0,0.6)]">
                <div className="border-b border-white/[0.08] pb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-cyan-300 leading-none flex items-center gap-2">
                      <Activity className="size-4 text-cyan-300" />
                      <span>Live Diagnostic Telemetry</span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Real-time UI hover/main-thread health, Cloudflare Tunnel RTT &amp; API
                      waterfall, Match WS stream, and Raspberry Pi 5 server vitals.
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className="h-5 px-2 text-[10px] font-mono bg-cyan-500/12 border-cyan-400/40 text-cyan-200 shrink-0"
                  >
                    {isAdmin ? 'Admin Full Telemetry' : 'Client + Ping Telemetry'}
                  </Badge>
                </div>

                {diagnosticsModalOpen ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-[#040814]/88 border border-cyan-400/25 px-4 py-3 text-xs font-mono text-slate-300">
                    <span>
                      Floating Diagnostic Telemetry Window is currently active (embedded polling
                      paused to prevent duplicate requests).
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={closeDiagnosticsModal}
                      className="bg-white/[0.04] hover:bg-white/[0.1] border-white/15 text-slate-200 cursor-pointer shrink-0"
                    >
                      Dock Back Here
                    </Button>
                  </div>
                ) : (
                  <DiagnosticsTelemetryPanel
                    isAdmin={isAdmin}
                    onOpenFloatingModal={openDiagnosticsModal}
                  />
                )}
              </section>

              {/* Card 0: Graphics & Rendering Engine */}
              <section className="bg-[#070c18]/94 border border-white/15 rounded-none p-5 flex flex-col gap-4 shadow-[0_18px_48px_rgba(0,0,0,0.6)]">
                <div className="border-b border-white/[0.08] pb-3 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-emerald-300 leading-none">
                      Graphics &amp; Rendering Engine
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Switch between Ultra WebGL2 shaders and standard Canvas2D.
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={`h-5 px-2 text-[10px] font-bold shrink-0 ${
                      webgl2Available
                        ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-300'
                        : 'bg-rose-500/12 border-rose-400/40 text-rose-300'
                    }`}
                  >
                    {webgl2Available ? 'WebGL2 Ready' : 'WebGL2 Unavailable'}
                  </Badge>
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
                      className="h-auto p-3.5 rounded-none border border-white/[0.1] bg-[#040814]/88 hover:border-white/25 text-left flex-col items-start justify-start whitespace-normal data-pressed:bg-emerald-500/14 data-pressed:border-emerald-400/75 data-pressed:text-white data-pressed:shadow-[0_0_20px_rgba(52,211,153,0.16)]"
                    >
                      <div className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                        Ultra (WebGL2)
                      </div>
                      <div className="text-[11px] font-sans font-normal text-slate-400 mt-1 leading-relaxed">
                        Normal-mapped ship lighting, GPU nebula &amp; dynamic point lights.
                      </div>
                    </ToggleGroupItem>

                    <ToggleGroupItem
                      value="canvas2d"
                      className="h-auto p-3.5 rounded-none border border-white/[0.1] bg-[#040814]/88 hover:border-white/25 text-left flex-col items-start justify-start whitespace-normal data-pressed:bg-cyan-500/14 data-pressed:border-cyan-400/75 data-pressed:text-white data-pressed:shadow-[0_0_20px_rgba(34,211,238,0.16)]"
                    >
                      <div className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
                        Standard (Canvas2D)
                      </div>
                      <div className="text-[11px] font-sans font-normal text-slate-400 mt-1 leading-relaxed">
                        HiDPI mipmapped 2D Canvas with additive VFX fallback.
                      </div>
                    </ToggleGroupItem>
                  </ToggleGroup>

                  <div className="flex flex-col gap-2">
                    <div className="flex justify-between items-center text-xs">
                      <span className="font-semibold text-slate-200">
                        Canvas Resolution Scale (DPR)
                      </span>
                      <span className="font-mono font-bold text-cyan-300 uppercase">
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
                          className="h-9 rounded-none border border-white/[0.1] bg-[#040814]/88 text-xs font-mono font-bold uppercase text-slate-400 hover:border-white/25 hover:text-white data-pressed:bg-cyan-500/18 data-pressed:border-cyan-400/70 data-pressed:text-cyan-200 data-pressed:shadow-[0_0_16px_rgba(34,211,238,0.15)]"
                        >
                          {opt.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                    <span className="text-[11px] text-slate-500">
                      1.5x balances razor-sharp Retina detail with 44% less GPU fill-rate than 2x
                      Native.
                    </span>
                  </div>

                  <ToggleSwitchRow
                    title="Dynamic Combat Point Lighting"
                    description="Lasers, muzzle flashes, and explosions illuminate nearby ship armor (WebGL2)."
                    checked={dynamicLighting}
                    onChange={(v) => setSetting('dynamicLighting', v)}
                  />

                  <div className="flex flex-col gap-2 bg-[#040814]/88 border border-white/[0.08] px-3.5 py-3 rounded-none">
                    <div className="flex justify-between text-xs">
                      <Label className="font-semibold text-slate-200">
                        HDR Bloom Intensity (WebGL2)
                      </Label>
                      <span className="font-mono font-bold text-emerald-300 tabular-nums">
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
                    <span className="text-[11px] text-slate-500">
                      Dual-Kawase optical glow on lasers, engines, shields, and explosions.
                    </span>
                  </div>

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
                  </div>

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
              </section>

              {/* Right Column Stacked Cards */}
              <div className="flex flex-col gap-5">
                {/* Card 1A: Backend Server Uplink (Runtime Endpoint Selector) */}
                <section className="bg-[#070c18]/94 border border-cyan-400/30 rounded-none p-5 flex flex-col gap-4 shadow-[0_18px_48px_rgba(0,0,0,0.6)]">
                  <div className="border-b border-white/[0.08] pb-3">
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-emerald-300 leading-none">
                      Backend Server Uplink
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      {__ENABLE_ADMIN_TOOLS__
                        ? 'Point this client at the live server, your Raspberry Pi, local dev server, or a custom LAN/WAN host at runtime.'
                        : "Connected to the official Space Pirate's Arena live server."}
                    </p>
                  </div>
                  <ServerEndpointPicker />
                </section>

                {/* Card 1B: Network & Interpolation */}
                <section className="bg-[#070c18]/94 border border-white/12 rounded-none p-5 flex flex-col gap-4 shadow-[0_18px_48px_rgba(0,0,0,0.6)]">
                  <div className="border-b border-white/[0.08] pb-3">
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-cyan-300 leading-none">
                      Network &amp; Client Interpolation
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Tune buffer latencies and connection smoothing parameters.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2 bg-[#040814]/88 border border-white/[0.08] px-3.5 py-3 rounded-none">
                      <div className="flex justify-between text-xs">
                        <Label className="font-semibold text-slate-200">
                          Interpolation Render Delay
                        </Label>
                        <span className="font-mono font-bold text-cyan-300 tabular-nums">
                          {renderDelay} ms
                        </span>
                      </div>
                      <Slider
                        aria-label="Interpolation Render Delay"
                        min={0}
                        max={150}
                        step={5}
                        value={renderDelay}
                        onValueChange={(val) => {
                          const next = Array.isArray(val) ? val[0] : val;
                          setSetting('renderDelay', next);
                        }}
                      />
                      <span className="text-[11px] text-slate-500">
                        Buffers client rendering behind server time to smooth network jitter.
                      </span>
                    </div>

                    <div className="flex flex-col gap-2 bg-[#040814]/88 border border-white/[0.08] px-3.5 py-3 rounded-none opacity-75">
                      <div className="flex justify-between text-xs items-center">
                        <Label className="font-semibold text-slate-200">
                          Simulated Network Latency
                          <WipBadge />
                        </Label>
                        <span className="font-mono font-bold text-cyan-300 tabular-nums">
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
                    </div>
                  </div>
                </section>

                {/* Card 2: Debug & Visualizers */}
                <section className="bg-[#070c18]/94 border border-white/12 rounded-none p-5 flex flex-col gap-4 shadow-[0_18px_48px_rgba(0,0,0,0.6)]">
                  <div className="border-b border-white/[0.08] pb-3">
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-amber-300 leading-none">
                      Debug Overlays &amp; Viewports
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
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
                </section>

                {/* Card 3: Performance & Simulation */}
                <section className="bg-[#070c18]/94 border border-white/12 rounded-none p-5 flex flex-col gap-4 shadow-[0_18px_48px_rgba(0,0,0,0.6)]">
                  <div className="border-b border-white/[0.08] pb-3">
                    <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-purple-300 leading-none">
                      Simulation &amp; Particles
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      Manage particle emitters and AI tick scaling.
                    </p>
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2 bg-[#040814]/88 border border-white/[0.08] px-3.5 py-3 rounded-none">
                      <div className="flex justify-between text-xs items-center">
                        <Label className="font-semibold text-slate-200">
                          Particle Density Multiplier
                        </Label>
                        <span className="font-mono font-bold text-purple-300 tabular-nums">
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
                    </div>

                    <div className="flex flex-col gap-2 bg-[#040814]/88 border border-white/[0.08] px-3.5 py-3 rounded-none opacity-75">
                      <div className="flex justify-between text-xs items-center">
                        <Label className="font-semibold text-slate-200">
                          AI Tick Interval Skip
                          <WipBadge />
                        </Label>
                        <span className="font-mono font-bold text-purple-300 tabular-nums">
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
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </main>
        </ScrollArea>
      </div>
    </TooltipProvider>
  );
};
