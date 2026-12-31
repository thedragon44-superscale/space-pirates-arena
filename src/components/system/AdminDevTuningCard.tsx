// src/components/system/AdminDevTuningCard.tsx
// Admin-only live editor for server-persisted Dev Tuning defaults, DRS, render passes,
// texture budgets, netcode bounds, server room limits, and telemetry hooks via
// GET / PATCH /api/admin/arena/sp/config.
import React, { useEffect, useState } from 'react';
import { RefreshCw, Save, ShieldCheck } from 'lucide-react';
import {
  DEFAULT_ADMIN_DEV_TUNING,
  type AdminDevTuningConfig,
} from '../../config/displayConfigResolver';
import {
  adminFetchSPAConfig,
  adminPatchSPADevTuning,
  type SPADevTuningPatchError,
} from '../../services/spaService';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ConfigHelpTrigger } from '@/components/common/VariableInfoModal';
import { DeckButton, TacticalSliderField } from '@/components/shared/deckUi';

const ALLOWED_FPS_CAPS = [0, 30, 45, 60, 120] as const;
const ALLOWED_TEX_DIMS = [256, 512, 1024, 2048, 4096] as const;

function ToggleMini({
  label,
  checked,
  onChange,
  helpKey,
  className,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  helpKey?: string;
  className?: string;
}) {
  return (
    <div
      data-config-field={helpKey}
      className={`flex items-center justify-between gap-2 px-2.5 py-2 border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] min-w-0 ${
        className ?? ''
      }`}
    >
      <div className="flex items-start gap-1.5 min-w-0">
        <span
          title={label}
          className="text-[11px] font-mono text-[var(--spa-text-primary)] whitespace-normal break-words leading-tight text-balance"
        >
          {label}
        </span>
        {helpKey && (
          <span className="shrink-0">
            <ConfigHelpTrigger fieldKey={helpKey} />
          </span>
        )}
      </div>
      <Switch checked={checked} onCheckedChange={onChange} className="shrink-0" />
    </div>
  );
}

export interface AdminDevTuningCardProps {
  className?: string;
}

export const AdminDevTuningCard: React.FC<AdminDevTuningCardProps> = ({ className }) => {
  const [draft, setDraft] = useState<AdminDevTuningConfig>(DEFAULT_ADMIN_DEV_TUNING);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorField, setErrorField] = useState<string | null>(null);

  const loadConfig = async () => {
    setLoading(true);
    setErrorMsg(null);
    setErrorField(null);
    try {
      const res = await adminFetchSPAConfig();
      setDraft(res.devTuning);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load Admin Dev Tuning');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadConfig();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    setErrorMsg(null);
    setErrorField(null);
    try {
      const res = await adminPatchSPADevTuning(draft);
      setDraft(res.devTuning);
      setStatusMsg(`Saved to PostgreSQL (${res.devTuning.telemetry.presetLabel})`);
    } catch (err) {
      const patchErr = err as SPADevTuningPatchError;
      setErrorField(patchErr.field ?? null);
      setErrorMsg(patchErr.message || 'Validation failed');
    } finally {
      setSaving(false);
    }
  };

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="amber"
      className={className}
      contentClassName="p-5 gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--spa-border-dim)] pb-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="size-4 text-[var(--spa-amber-hot)] shrink-0" />
          <div>
            <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-amber-hot)] leading-none">
              Admin Dev Tuning (Server Persisted)
            </h2>
            <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
              Live-patched via PATCH /api/admin/arena/sp/config without client redeploy.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <DeckButton
            size="sm"
            variant="ghost"
            disabled={loading || saving}
            onClick={() => void loadConfig()}
          >
            <RefreshCw className="size-3.5" />
            <span>Reload</span>
          </DeckButton>
          <DeckButton
            size="sm"
            variant="primary"
            disabled={loading || saving}
            onClick={() => void handleSave()}
          >
            <Save className="size-3.5" />
            <span>{saving ? 'Patching...' : 'Patch Server Config'}</span>
          </DeckButton>
        </div>
      </div>

      {statusMsg && (
        <TelemetryWell tone="emerald" contentClassName="px-3 py-2 text-xs font-mono text-[var(--spa-emerald)]">
          {statusMsg}
        </TelemetryWell>
      )}
      {errorMsg && (
        <TelemetryWell tone="danger" contentClassName="px-3 py-2 text-xs font-mono text-[#ffb4c2]">
          {errorField ? `[${errorField}] ` : ''}
          {errorMsg}
        </TelemetryWell>
      )}

      {loading ? (
        <div className="py-6 text-center font-mono text-xs text-[var(--spa-text-muted)]">
          Loading server dev tuning...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 1. Display Defaults */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-3">
            <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
              Display Defaults
            </div>
            <TacticalSliderField
              fieldId="dev.display.resolutionScale"
              helpKey="dev.display.resolutionScale"
              label="Default Resolution Scale"
              accent="cyan"
              min={0.5}
              max={2.0}
              step={0.05}
              unit="x"
              value={draft.displayDefaults.resolutionScale}
              onChange={(v) =>
                setDraft((d) => ({
                  ...d,
                  displayDefaults: { ...d.displayDefaults, resolutionScale: Number(v.toFixed(2)) },
                }))
              }
            />
            <TacticalSliderField
              fieldId="dev.display.dprCap"
              helpKey="dev.display.dprCap"
              label="Default Pixel Ratio (DPR) Cap"
              accent="cyan"
              min={0.75}
              max={2.0}
              step={0.05}
              unit="x"
              value={draft.displayDefaults.dprCap}
              onChange={(v) =>
                setDraft((d) => ({
                  ...d,
                  displayDefaults: { ...d.displayDefaults, dprCap: Number(v.toFixed(2)) },
                }))
              }
            />
            <TacticalSliderField
              fieldId="dev.display.maxCanvasPixels"
              helpKey="dev.display.maxCanvasPixels"
              label="Max Canvas Pixels"
              accent="cyan"
              min={921600}
              max={8294400}
              step={92160}
              integer
              unit="px"
              value={draft.displayDefaults.maxCanvasPixels}
              onChange={(v) =>
                setDraft((d) => ({
                  ...d,
                  displayDefaults: { ...d.displayDefaults, maxCanvasPixels: Math.round(v) },
                }))
              }
            />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              <TacticalSliderField
                fieldId="dev.display.upscaleSharpen"
                helpKey="dev.display.upscaleSharpen"
                label="Upscale Sharpen"
                accent="cyan"
                min={0.0}
                max={1.0}
                step={0.05}
                value={draft.displayDefaults.upscaleSharpen}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    displayDefaults: { ...d.displayDefaults, upscaleSharpen: Number(v.toFixed(2)) },
                  }))
                }
              />
              <TacticalSliderField
                fieldId="dev.display.uiScale"
                helpKey="dev.display.uiScale"
                label="UI Scale"
                accent="cyan"
                min={0.8}
                max={1.4}
                step={0.05}
                unit="x"
                value={draft.displayDefaults.uiScale}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    displayDefaults: { ...d.displayDefaults, uiScale: Number(v.toFixed(2)) },
                  }))
                }
              />
            </div>
            <div className="flex flex-col gap-1.5" data-config-field="dev.display.targetFpsCap">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-mono text-[var(--spa-text-secondary)]">
                  Target FPS Cap (0 = Uncapped)
                </span>
                <ConfigHelpTrigger fieldKey="dev.display.targetFpsCap" />
              </div>
              <ToggleGroup
                multiple={false}
                spacing={1}
                value={[String(draft.displayDefaults.targetFpsCap)]}
                onValueChange={(vals) => {
                  if (!vals.length) return;
                  setDraft((d) => ({
                    ...d,
                    displayDefaults: { ...d.displayDefaults, targetFpsCap: Number(vals[0]) },
                  }));
                }}
                className="w-full grid grid-cols-5 gap-1"
              >
                {ALLOWED_FPS_CAPS.map((fps) => (
                  <ToggleGroupItem
                    key={fps}
                    value={String(fps)}
                    className="h-7 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[#060911] font-mono text-[10px] font-bold text-[var(--spa-text-secondary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] cursor-pointer"
                  >
                    {fps === 0 ? 'MAX' : fps}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <ToggleMini
                helpKey="dev.display.autoResolutionScale"
                label="Auto Resolution Scale"
                checked={draft.displayDefaults.autoResolutionScale}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    displayDefaults: { ...d.displayDefaults, autoResolutionScale: v },
                  }))
                }
              />
              <ToggleMini
                helpKey="dev.display.vsyncHint"
                label="VSync Hint"
                checked={draft.displayDefaults.vsyncHint}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    displayDefaults: { ...d.displayDefaults, vsyncHint: v },
                  }))
                }
              />
            </div>
          </TelemetryWell>

          {/* 2. Dynamic Resolution Scaling (DRS) */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-3">
            <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
              Dynamic Resolution (DRS)
            </div>
            <ToggleMini
              helpKey="dev.drs.enabled"
              label="Dynamic Resolution (DRS)"
              checked={draft.drs.enabled}
              onChange={(v) => setDraft((d) => ({ ...d, drs: { ...d.drs, enabled: v } }))}
            />
            <TacticalSliderField
              fieldId="dev.drs.targetFrameMs"
              helpKey="dev.drs.targetFrameMs"
              label="Target Frame Time"
              accent="amber"
              min={8}
              max={50}
              step={0.5}
              unit="ms"
              value={draft.drs.targetFrameMs}
              onChange={(v) => setDraft((d) => ({ ...d, drs: { ...d.drs, targetFrameMs: v } }))}
            />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              <TacticalSliderField
                fieldId="dev.drs.minScale"
                helpKey="dev.drs.minScale"
                label="Min Scale"
                accent="amber"
                min={0.5}
                max={2.0}
                step={0.05}
                unit="x"
                value={draft.drs.minScale}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    drs: {
                      ...d.drs,
                      minScale: Number(v.toFixed(2)),
                      maxScale: Math.max(d.drs.maxScale, Number(v.toFixed(2))),
                    },
                  }))
                }
              />
              <TacticalSliderField
                fieldId="dev.drs.maxScale"
                helpKey="dev.drs.maxScale"
                label="Max Scale"
                accent="amber"
                min={0.5}
                max={2.0}
                step={0.05}
                unit="x"
                value={draft.drs.maxScale}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    drs: {
                      ...d.drs,
                      maxScale: Math.max(d.drs.minScale, Number(v.toFixed(2))),
                    },
                  }))
                }
              />
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              <TacticalSliderField
                fieldId="dev.drs.stepDown"
                helpKey="dev.drs.stepDown"
                label="Step Down"
                accent="amber"
                min={0.02}
                max={0.25}
                step={0.01}
                value={draft.drs.stepDown}
                onChange={(v) =>
                  setDraft((d) => ({ ...d, drs: { ...d.drs, stepDown: Number(v.toFixed(2)) } }))
                }
              />
              <TacticalSliderField
                fieldId="dev.drs.stepUp"
                helpKey="dev.drs.stepUp"
                label="Step Up"
                accent="amber"
                min={0.02}
                max={0.25}
                step={0.01}
                value={draft.drs.stepUp}
                onChange={(v) =>
                  setDraft((d) => ({ ...d, drs: { ...d.drs, stepUp: Number(v.toFixed(2)) } }))
                }
              />
            </div>
            <TacticalSliderField
              fieldId="dev.drs.cooldownMs"
              helpKey="dev.drs.cooldownMs"
              label="Cooldown"
              accent="amber"
              min={250}
              max={10000}
              step={50}
              integer
              unit="ms"
              value={draft.drs.cooldownMs}
              onChange={(v) =>
                setDraft((d) => ({ ...d, drs: { ...d.drs, cooldownMs: Math.round(v) } }))
              }
            />
          </TelemetryWell>

          {/* 3. Render Passes & Kill-Switches */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-3">
            <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
              Render Passes (Admin Kill-Switches)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <ToggleMini
                helpKey="dev.render.pbrNormalMaps"
                label="PBR Normal Maps"
                checked={draft.renderPasses.pbrNormalMaps}
                onChange={(v) =>
                  setDraft((d) => ({ ...d, renderPasses: { ...d.renderPasses, pbrNormalMaps: v } }))
                }
              />
              <ToggleMini
                helpKey="dev.render.pbrOrmMaps"
                label="PBR ORM Maps"
                checked={draft.renderPasses.pbrOrmMaps}
                onChange={(v) =>
                  setDraft((d) => ({ ...d, renderPasses: { ...d.renderPasses, pbrOrmMaps: v } }))
                }
              />
              <ToggleMini
                helpKey="dev.render.bloomEnabled"
                label="HDR Bloom"
                checked={draft.renderPasses.bloomEnabled}
                onChange={(v) =>
                  setDraft((d) => ({ ...d, renderPasses: { ...d.renderPasses, bloomEnabled: v } }))
                }
              />
              <ToggleMini
                helpKey="dev.render.starfieldLayer"
                label="Starfield Layer"
                checked={draft.renderPasses.starfieldLayer}
                onChange={(v) =>
                  setDraft((d) => ({ ...d, renderPasses: { ...d.renderPasses, starfieldLayer: v } }))
                }
              />
              <ToggleMini
                helpKey="dev.render.nebulaLayer"
                label="Nebula Layer"
                checked={draft.renderPasses.nebulaLayer}
                onChange={(v) =>
                  setDraft((d) => ({ ...d, renderPasses: { ...d.renderPasses, nebulaLayer: v } }))
                }
              />
              <ToggleMini
                helpKey="dev.render.projectileTrails"
                label="Projectile Trails"
                checked={draft.renderPasses.projectileTrails}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    renderPasses: { ...d.renderPasses, projectileTrails: v },
                  }))
                }
              />
              <ToggleMini
                helpKey="dev.render.screenShake"
                label="Screen Shake"
                checked={draft.renderPasses.screenShake}
                onChange={(v) =>
                  setDraft((d) => ({ ...d, renderPasses: { ...d.renderPasses, screenShake: v } }))
                }
                className="sm:col-span-2"
              />
            </div>
            <TacticalSliderField
              fieldId="dev.render.particleDensity"
              helpKey="dev.render.particleDensity"
              label="Default Particle Density"
              accent="emerald"
              min={0.0}
              max={1.5}
              step={0.05}
              unit="x"
              value={draft.renderPasses.particleDensity}
              onChange={(v) =>
                setDraft((d) => ({
                  ...d,
                  renderPasses: { ...d.renderPasses, particleDensity: Number(v.toFixed(2)) },
                }))
              }
            />
            <TacticalSliderField
              fieldId="dev.render.decalLimit"
              helpKey="dev.render.decalLimit"
              label="Decal Limit"
              accent="emerald"
              min={0}
              max={256}
              step={8}
              integer
              value={draft.renderPasses.decalLimit}
              onChange={(v) =>
                setDraft((d) => ({
                  ...d,
                  renderPasses: { ...d.renderPasses, decalLimit: Math.round(v) },
                }))
              }
            />
          </TelemetryWell>

          {/* 4. Netcode, Texture Budgets, Room Limits & Telemetry */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-3">
            <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-magenta)]">
              Netcode, Textures, Room Limits &amp; Telemetry
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              <TacticalSliderField
                fieldId="dev.netcode.renderDelayMs"
                helpKey="dev.netcode.renderDelayMs"
                label="Default Render Delay"
                accent="cyan"
                min={40}
                max={300}
                step={5}
                integer
                unit="ms"
                value={draft.netcode.renderDelayMs}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    netcode: { ...d.netcode, renderDelayMs: Math.round(v) },
                  }))
                }
              />
              <TacticalSliderField
                fieldId="dev.netcode.maxExtrapolationMs"
                helpKey="dev.netcode.maxExtrapolationMs"
                label="Max Extrapolation"
                accent="cyan"
                min={0}
                max={150}
                step={5}
                integer
                unit="ms"
                value={draft.netcode.maxExtrapolationMs}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    netcode: { ...d.netcode, maxExtrapolationMs: Math.round(v) },
                  }))
                }
              />
              <TacticalSliderField
                fieldId="dev.netcode.minRenderDelayMs"
                helpKey="dev.netcode.minRenderDelayMs"
                label="Min Delay Bound"
                accent="cyan"
                min={40}
                max={400}
                step={5}
                integer
                unit="ms"
                value={draft.netcode.minRenderDelayMs}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    netcode: {
                      ...d.netcode,
                      minRenderDelayMs: Math.round(v),
                      maxRenderDelayMs: Math.max(d.netcode.maxRenderDelayMs, Math.round(v)),
                    },
                  }))
                }
              />
              <TacticalSliderField
                fieldId="dev.netcode.maxRenderDelayMs"
                helpKey="dev.netcode.maxRenderDelayMs"
                label="Max Delay Bound"
                accent="cyan"
                min={40}
                max={400}
                step={5}
                integer
                unit="ms"
                value={draft.netcode.maxRenderDelayMs}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    netcode: {
                      ...d.netcode,
                      maxRenderDelayMs: Math.max(d.netcode.minRenderDelayMs, Math.round(v)),
                    },
                  }))
                }
              />
            </div>
            <ToggleMini
              helpKey="dev.netcode.adaptiveRenderDelay"
              label="Default Adaptive Render Delay"
              checked={draft.netcode.adaptiveRenderDelay}
              onChange={(v) =>
                setDraft((d) => ({ ...d, netcode: { ...d.netcode, adaptiveRenderDelay: v } }))
              }
            />
            <div className="flex flex-col gap-1.5" data-config-field="dev.textures.maxTextureDim">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-mono text-[var(--spa-text-secondary)]">
                  Max Texture Dimension (Power of 2)
                </span>
                <ConfigHelpTrigger fieldKey="dev.textures.maxTextureDim" />
              </div>
              <ToggleGroup
                multiple={false}
                spacing={1}
                value={[String(draft.textureBudgets.maxTextureDim)]}
                onValueChange={(vals) => {
                  if (!vals.length) return;
                  setDraft((d) => ({
                    ...d,
                    textureBudgets: { ...d.textureBudgets, maxTextureDim: Number(vals[0]) },
                  }));
                }}
                className="w-full grid grid-cols-5 gap-1"
              >
                {ALLOWED_TEX_DIMS.map((dim) => (
                  <ToggleGroupItem
                    key={dim}
                    value={String(dim)}
                    className="h-7 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[#060911] font-mono text-[10px] font-bold text-[var(--spa-text-secondary)] data-pressed:bg-[var(--spa-magenta-dim)] data-pressed:border-[var(--spa-magenta)] data-pressed:text-white cursor-pointer"
                  >
                    {dim}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
              <TacticalSliderField
                fieldId="dev.room.maxUnitsPerRoom"
                helpKey="dev.room.maxUnitsPerRoom"
                label="Max Units Per Room"
                accent="magenta"
                min={4}
                max={100}
                step={2}
                integer
                value={draft.serverRoomLimits.maxUnitsPerRoom}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    serverRoomLimits: { ...d.serverRoomLimits, maxUnitsPerRoom: Math.round(v) },
                  }))
                }
              />
              <TacticalSliderField
                fieldId="dev.room.maxProjectilesPerRoom"
                helpKey="dev.room.maxProjectilesPerRoom"
                label="Max Projectiles Per Room"
                accent="magenta"
                min={8}
                max={256}
                step={8}
                integer
                value={draft.serverRoomLimits.maxProjectilesPerRoom}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    serverRoomLimits: {
                      ...d.serverRoomLimits,
                      maxProjectilesPerRoom: Math.round(v),
                    },
                  }))
                }
              />
              <TacticalSliderField
                fieldId="dev.room.broadcastHzOverride"
                helpKey="dev.room.broadcastHzOverride"
                label="Broadcast Hz"
                accent="magenta"
                min={10}
                max={60}
                step={5}
                integer
                unit="Hz"
                value={draft.serverRoomLimits.broadcastHzOverride}
                onChange={(v) =>
                  setDraft((d) => ({
                    ...d,
                    serverRoomLimits: {
                      ...d.serverRoomLimits,
                      broadcastHzOverride: Math.round(v),
                    },
                  }))
                }
                className="xl:col-span-2"
              />
            </div>
            <div className="flex flex-col gap-1" data-config-field="dev.telemetry.presetLabel">
              <div className="flex items-center justify-between gap-1.5">
                <span className="text-[11px] font-mono text-[var(--spa-text-secondary)]">
                  Telemetry Preset Label
                </span>
                <ConfigHelpTrigger fieldKey="dev.telemetry.presetLabel" />
              </div>
              <Input
                value={draft.telemetry.presetLabel}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    telemetry: { ...d.telemetry, presetLabel: e.target.value },
                  }))
                }
                maxLength={64}
                className="h-8 font-mono text-xs bg-[#060911] border-[var(--spa-border-dim)]"
                placeholder="940mx-tuned-v1"
              />
            </div>
          </TelemetryWell>
        </div>
      )}
    </TacticalFrame>
  );
};
