// src/components/system/DeveloperSettingsDashboard.tsx
import React from 'react';
import { useSettingsStore } from '../../config/settingsStore';
import { probeWebGL2Support } from '../../renderer/webgl2/glUtils';
import { MenuHeader } from '../common/MenuHeader';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { IconRefresh, IconSliders } from '../common/TacticalIcons';
import { ServerEndpointPicker } from './ServerEndpointPicker';

interface DeveloperSettingsProps {
  onNavigateHome: () => void;
}

const WipBadge: React.FC = () => (
  <span className="ml-2 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-mono font-bold uppercase tracking-wider">
    WIP
  </span>
);

interface ToggleSwitchRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  accent?: 'emerald' | 'cyan' | 'amber';
}

const ToggleSwitchRow: React.FC<ToggleSwitchRowProps> = ({
  title,
  description,
  checked,
  onChange,
  accent = 'emerald',
}) => {
  const checkedTrack =
    accent === 'cyan'
      ? 'peer-checked:bg-cyan-500/30 peer-checked:border-cyan-400/70'
      : accent === 'amber'
      ? 'peer-checked:bg-amber-500/30 peer-checked:border-amber-400/70'
      : 'peer-checked:bg-emerald-500/30 peer-checked:border-emerald-400/70';

  const checkedThumb =
    accent === 'cyan'
      ? 'peer-checked:bg-cyan-300'
      : accent === 'amber'
      ? 'peer-checked:bg-amber-300'
      : 'peer-checked:bg-emerald-300';

  return (
    <label className="flex items-center justify-between gap-3 glass-recessed px-3.5 py-3 rounded-xl cursor-pointer hover:border-white/20 transition-all">
      <div className="flex flex-col min-w-0">
        <span className="text-xs font-semibold text-white leading-snug">{title}</span>
        <span className="text-[11px] text-slate-400 leading-snug mt-0.5">{description}</span>
      </div>
      <div className="relative inline-flex items-center shrink-0">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="sr-only peer"
        />
        <div
          className={`w-9 h-5 rounded-full bg-slate-800 border border-white/10 transition-colors ${checkedTrack}`}
        />
        <div
          className={`absolute left-0.5 w-4 h-4 rounded-full bg-slate-400 transition-transform peer-checked:translate-x-4 ${checkedThumb}`}
        />
      </div>
    </label>
  );
};

export const DeveloperSettingsDashboard: React.FC<DeveloperSettingsProps> = ({ onNavigateHome }) => {
  const {
    rendererMode,
    resolutionScale,
    dynamicLighting,
    bloomIntensity,
    spaceDistortion,
    cameraShakeEnabled,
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
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#050811] text-slate-100 flex flex-col select-none">
      <MenuSpaceBackdrop accentTint="neutral" />

      <MenuHeader
        title="Developer Settings & Tuning"
        subtitle="Runtime Graphics, WebGL2 Shaders & Simulation Configuration"
        accent="amber"
        icon={<IconSliders size={18} />}
        backLabel="Command Bridge"
        onBack={onNavigateHome}
        rightSlot={
          <button
            type="button"
            onClick={resetToDefaults}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.1] text-slate-200 text-xs font-semibold cursor-pointer transition"
          >
            <IconRefresh size={13} />
            <span>Reset Defaults</span>
          </button>
        }
      />

      {/* Main Settings Grid */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto menu-scroll p-6">
        <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5 animate-menu-in">
          {/* Card 0: Graphics & Rendering Engine */}
          <section className="glass-panel-elevated tactical-corners rounded-2xl p-5 flex flex-col gap-4">
            <div className="border-b border-white/[0.08] pb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-emerald-300 leading-none">
                  Graphics &amp; Rendering Engine
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Switch between Ultra WebGL2 shaders and standard Canvas2D.
                </p>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-[10px] font-mono font-bold uppercase tracking-wider border shrink-0 ${
                  webgl2Available
                    ? 'bg-emerald-500/12 border-emerald-400/40 text-emerald-300'
                    : 'bg-rose-500/12 border-rose-400/40 text-rose-300'
                }`}
              >
                {webgl2Available ? 'WebGL2 Ready' : 'WebGL2 Unavailable'}
              </span>
            </div>

            <div className="flex flex-col gap-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setSetting('rendererMode', 'webgl2')}
                  disabled={!webgl2Available}
                  className={`p-3.5 rounded-xl border text-left transition-all ${
                    rendererMode === 'webgl2' && webgl2Available
                      ? 'bg-emerald-500/14 border-emerald-400/75 text-white shadow-[0_0_20px_rgba(52,211,153,0.16)]'
                      : 'bg-white/[0.025] border-white/[0.08] text-slate-400 hover:border-white/20'
                  } ${!webgl2Available ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <div className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                    Ultra (WebGL2)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                    Normal-mapped ship lighting, GPU nebula &amp; dynamic point lights.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setSetting('rendererMode', 'canvas2d')}
                  className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer ${
                    rendererMode === 'canvas2d' || !webgl2Available
                      ? 'bg-cyan-500/14 border-cyan-400/75 text-white shadow-[0_0_20px_rgba(34,211,238,0.16)]'
                      : 'bg-white/[0.025] border-white/[0.08] text-slate-400 hover:border-white/20'
                  }`}
                >
                  <div className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
                    Standard (Canvas2D)
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                    HiDPI mipmapped 2D Canvas with additive VFX fallback.
                  </div>
                </button>
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-200">Canvas Resolution Scale (DPR)</span>
                  <span className="font-mono font-bold text-cyan-300 uppercase">
                    {resolutionScale}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: '1x', label: '1.0x Fast' },
                      { id: '1.5x', label: '1.5x Crisp' },
                      { id: 'native', label: 'Native Max' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSetting('resolutionScale', opt.id)}
                      className={`py-2 px-2.5 rounded-xl border text-xs font-mono font-bold uppercase transition-all cursor-pointer ${
                        resolutionScale === opt.id
                          ? 'bg-cyan-500/18 border-cyan-400/70 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.15)]'
                          : 'bg-white/[0.025] border-white/[0.08] text-slate-400 hover:border-white/20'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-slate-500">
                  1.5x balances razor-sharp Retina detail with 44% less GPU fill-rate than 2x Native.
                </span>
              </div>

              <ToggleSwitchRow
                title="Dynamic Combat Point Lighting"
                description="Lasers, muzzle flashes, and explosions illuminate nearby ship armor (WebGL2)."
                checked={dynamicLighting}
                onChange={(v) => setSetting('dynamicLighting', v)}
                accent="emerald"
              />

              <div className="flex flex-col gap-1.5 glass-recessed px-3.5 py-3 rounded-xl">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-200">HDR Bloom Intensity (WebGL2)</span>
                  <span className="font-mono font-bold text-emerald-300">
                    {bloomIntensity <= 0.01 ? 'OFF' : `${Math.round(bloomIntensity * 100)}%`}
                  </span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1.5"
                  step="0.05"
                  value={bloomIntensity}
                  onChange={(e) => setSetting('bloomIntensity', Number(e.target.value))}
                  className="w-full cursor-pointer my-1"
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
                  accent="emerald"
                />
                <ToggleSwitchRow
                  title="Camera Micro-Shake"
                  description="Nearby explosion recoil."
                  checked={cameraShakeEnabled}
                  onChange={(v) => setSetting('cameraShakeEnabled', v)}
                  accent="cyan"
                />
              </div>

              <ToggleSwitchRow
                title="Match Dialogue & Comms-HUD"
                description="Show mid-battle commander radio popups and play voice/chirp clips (match_dialogue_enabled)."
                checked={matchDialogueEnabled}
                onChange={(v) => setSetting('matchDialogueEnabled', v)}
                accent="cyan"
              />
            </div>
          </section>

          {/* Right Column Stacked Cards */}
          <div className="flex flex-col gap-5">
            {/* Card 1A: Backend Server Uplink (Runtime Endpoint Selector) */}
            <section className="glass-panel rounded-2xl p-5 flex flex-col gap-4 border-cyan-400/25">
              <div className="border-b border-white/[0.08] pb-3">
                <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-emerald-300 leading-none">
                  Backend Server Uplink
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Point this client at your Raspberry Pi, local dev server, or custom LAN/WAN host at runtime.
                </p>
              </div>
              <ServerEndpointPicker />
            </section>

            {/* Card 1B: Network & Interpolation */}
            <section className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
              <div className="border-b border-white/[0.08] pb-3">
                <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-cyan-300 leading-none">
                  Network &amp; Client Interpolation
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Tune buffer latencies and connection smoothing parameters.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5 glass-recessed px-3.5 py-3 rounded-xl">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      Interpolation Render Delay
                    </span>
                    <span className="font-mono font-bold text-cyan-300">{renderDelay} ms</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="150"
                    step="5"
                    value={renderDelay}
                    onChange={(e) => setSetting('renderDelay', Number(e.target.value))}
                    className="w-full cursor-pointer my-1"
                  />
                  <span className="text-[11px] text-slate-500">
                    Buffers client rendering behind server time to smooth network jitter.
                  </span>
                </div>

                <div className="flex flex-col gap-1.5 glass-recessed px-3.5 py-3 rounded-xl opacity-75">
                  <div className="flex justify-between text-xs items-center">
                    <span className="font-semibold text-slate-200 flex items-center">
                      Simulated Network Latency
                      <WipBadge />
                    </span>
                    <span className="font-mono font-bold text-cyan-300">
                      {netSimulatedLatency} ms
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="500"
                    step="25"
                    value={netSimulatedLatency}
                    onChange={(e) => setSetting('netSimulatedLatency', Number(e.target.value))}
                    className="w-full cursor-pointer my-1"
                  />
                </div>
              </div>
            </section>

            {/* Card 2: Debug & Visualizers */}
            <section className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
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
                  accent="amber"
                />
                <ToggleSwitchRow
                  title="Radar & Aggro Ranges"
                  description="Vision and engagement rings."
                  checked={debugRadarRanges}
                  onChange={(v) => setSetting('debugRadarRanges', v)}
                  accent="amber"
                />
              </div>
            </section>

            {/* Card 3: Performance & Simulation */}
            <section className="glass-panel rounded-2xl p-5 flex flex-col gap-4">
              <div className="border-b border-white/[0.08] pb-3">
                <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-purple-300 leading-none">
                  Simulation &amp; Particles
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  Manage particle emitters and AI tick scaling.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <div className="flex flex-col gap-1.5 glass-recessed px-3.5 py-3 rounded-xl">
                  <div className="flex justify-between text-xs items-center">
                    <span className="font-semibold text-slate-200">
                      Particle Density Multiplier
                    </span>
                    <span className="font-mono font-bold text-purple-300">
                      {particleDensityMultiplier}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="2.0"
                    step="0.1"
                    value={particleDensityMultiplier}
                    onChange={(e) =>
                      setSetting('particleDensityMultiplier', Number(e.target.value))
                    }
                    className="w-full cursor-pointer my-1"
                  />
                </div>

                <div className="flex flex-col gap-1.5 glass-recessed px-3.5 py-3 rounded-xl opacity-75">
                  <div className="flex justify-between text-xs items-center">
                    <span className="font-semibold text-slate-200 flex items-center">
                      AI Tick Interval Skip
                      <WipBadge />
                    </span>
                    <span className="font-mono font-bold text-purple-300">
                      {aiUpdateIntervalTicks} tick(s)
                    </span>
                  </div>
                  <input
                    type="range"
                    min="1"
                    max="5"
                    step="1"
                    value={aiUpdateIntervalTicks}
                    onChange={(e) => setSetting('aiUpdateIntervalTicks', Number(e.target.value))}
                    className="w-full cursor-pointer my-1"
                  />
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
};
