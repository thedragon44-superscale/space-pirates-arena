// src/components/mapBuilder/blueprints/MapObjectPropertiesModal.tsx
import React from 'react';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  EnvMotionMode,
  EnvMotionProfile,
  EnvPhysicsProfile,
  ProjectileBehavior,
  computeEnvBoundingRadius,
} from '../../../services/envService';
import { FloatingWindow } from '../../common/FloatingWindow';
import { GlassSelect, GlassSelectOption } from '../../common/GlassSelect';

const MOTION_MODE_OPTIONS: GlassSelectOption[] = [
  { value: 'drift_wrap', label: 'Drift & Whole-Object Wrap', badge: 'DRIFT' },
  { value: 'static', label: 'Static Landmark', badge: 'STATIC' },
  { value: 'orbital', label: 'Orbital Child', badge: 'ORBIT' },
  { value: 'transient_transit', label: 'Transient Transit (Comet)', badge: 'COMET' },
];

const PROJECTILE_BEHAVIOR_OPTIONS: GlassSelectOption[] = [
  { value: 'block', label: 'Block' },
  { value: 'pass', label: 'Pass Through' },
  { value: 'refract', label: 'Refract (Rift)' },
];

const IMMUNITY_OPTIONS = ['plasma_skimmer', 'grav_extractor', 'mining_barge', 'flagship'];

export interface MapObjectPropertiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex: number;
  onFocus: () => void;
  blueprint: EnvBlueprint;
  allBlueprints: EnvBlueprint[];
  saving: boolean;
  dirty: boolean;
  statusMessage: string | null;
  errorMessage: string | null;
  onChangeBlueprint: (patch: Partial<EnvBlueprint>) => void;
  onSave: () => void;
  onDelete: () => void;
}

export const MapObjectPropertiesModal: React.FC<MapObjectPropertiesModalProps> = ({
  isOpen,
  onClose,
  boundsRef,
  zIndex,
  onFocus,
  blueprint,
  allBlueprints,
  saving,
  dirty,
  statusMessage,
  errorMessage,
  onChangeBlueprint,
  onSave,
  onDelete,
}) => {
  const boundingRadius = computeEnvBoundingRadius(blueprint, allBlueprints);
  const meta = ENV_OBJECT_TYPE_META[blueprint.objectType];
  const phys = blueprint.physicsProfile;
  const mot = blueprint.motionProfile;

  const num = (raw: string, fallback: number): number => {
    const v = Number(raw);
    return Number.isFinite(v) ? v : fallback;
  };

  const patchPhysics = (p: Partial<EnvPhysicsProfile>) =>
    onChangeBlueprint({ physicsProfile: { ...phys, ...p } });

  const patchMotion = (m: Partial<EnvMotionProfile>) =>
    onChangeBlueprint({ motionProfile: { ...mot, ...m } });

  const toggleImmunity = (unitClass: string) => {
    const cur = phys.immune_unit_classes || [];
    const next = cur.includes(unitClass)
      ? cur.filter((x) => x !== unitClass)
      : [...cur, unitClass];
    patchPhysics({ immune_unit_classes: next });
  };

  const inputClass =
    'px-2 py-1 rounded-lg bg-[#040814]/85 border border-white/10 focus:border-sky-400/60 focus:outline-none text-slate-100 text-xs transition';

  return (
    <FloatingWindow
      title="Map Object Properties"
      subtitle={`${
        blueprint.blueprintId > 0 ? `Blueprint #${blueprint.blueprintId}` : 'Unsaved Blueprint'
      } · R=${boundingRadius}px`}
      badge={
        <div className="flex items-center gap-1 shrink-0">
          <span
            className="px-1.5 py-0.5 rounded bg-[#040814]/90 border border-white/10 text-[9px] font-mono font-bold uppercase"
            style={{ color: meta.color }}
          >
            {meta.short}
          </span>
          {dirty && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-mono font-bold uppercase">
              Unsaved
            </span>
          )}
        </div>
      }
      accentColor={meta.color}
      isOpen={isOpen}
      onClose={onClose}
      defaultAnchor="top-right"
      defaultOffset={{ x: 16, y: 16 }}
      boundsRef={boundsRef}
      zIndex={zIndex}
      onFocus={onFocus}
      widthClass="w-[340px]"
      maxHeightClass="max-h-[calc(100%-32px)]"
      footer={
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={saving || !blueprint.name.trim() || blueprint.components.length === 0}
            onClick={onSave}
            className="w-full py-2 rounded-lg font-display font-bold text-xs uppercase tracking-[0.12em] bg-gradient-to-r from-sky-400 to-cyan-400 hover:from-sky-300 hover:to-cyan-300 disabled:opacity-40 text-slate-950 transition cursor-pointer shadow-md"
          >
            {saving ? 'Saving to PostgreSQL...' : 'Save Blueprint'}
          </button>

          {blueprint.blueprintId > 0 && (
            <button
              type="button"
              disabled={saving}
              onClick={onDelete}
              className="w-full py-1.5 rounded-lg font-mono font-bold text-[11px] uppercase tracking-wider bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 transition cursor-pointer"
            >
              Delete Blueprint
            </button>
          )}
        </div>
      }
    >
      <div className="p-3.5 flex flex-col gap-3.5 text-xs font-mono">
        {/* Identity */}
        <div className="flex flex-col gap-1.5">
          <label className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            Object Name
          </label>
          <input
            type="text"
            value={blueprint.name}
            onChange={(e) => onChangeBlueprint({ name: e.target.value })}
            placeholder="Enter blueprint name..."
            className="w-full px-2.5 py-2 rounded-lg bg-[#040814]/85 border border-white/10 focus:border-sky-400/60 focus:outline-none text-slate-100 text-xs transition"
          />
        </div>

        {/* Motion Profile */}
        <div className="flex flex-col gap-2 pt-2.5 border-t border-white/[0.08]">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            Motion &amp; Proportional Scale
          </div>
          <GlassSelect
            value={mot.mode}
            options={MOTION_MODE_OPTIONS}
            onChange={(val) => patchMotion({ mode: val as EnvMotionMode })}
            accent="sky"
            size="sm"
            className="w-full"
            title="Blueprint motion mode"
          />

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Scale Min</span>
              <input
                type="number"
                step="0.05"
                min="0.25"
                max="3.0"
                value={mot.scale_min}
                onChange={(e) => {
                  const v = Math.max(0.25, num(e.target.value, mot.scale_min));
                  patchMotion({ scale_min: v, scale_max: Math.max(v, mot.scale_max) });
                }}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Scale Max</span>
              <input
                type="number"
                step="0.05"
                min="0.25"
                max="3.0"
                value={mot.scale_max}
                onChange={(e) =>
                  patchMotion({
                    scale_max: Math.max(mot.scale_min, num(e.target.value, mot.scale_max)),
                  })
                }
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Speed Min</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="15"
                value={mot.speed_min}
                onChange={(e) => {
                  const v = Math.max(0, num(e.target.value, mot.speed_min));
                  patchMotion({ speed_min: v, speed_max: Math.max(v, mot.speed_max) });
                }}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Speed Max</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="15"
                value={mot.speed_max}
                onChange={(e) =>
                  patchMotion({
                    speed_max: Math.max(mot.speed_min, num(e.target.value, mot.speed_max)),
                  })
                }
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Spin</span>
              <input
                type="number"
                step="0.0005"
                min="0"
                max="0.1"
                value={mot.spin_rate}
                onChange={(e) =>
                  patchMotion({ spin_rate: Math.max(0, num(e.target.value, mot.spin_rate)) })
                }
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Min Wraps</span>
              <input
                type="number"
                min="0"
                max="10"
                value={mot.min_wraps}
                onChange={(e) => {
                  const v = Math.max(0, Math.floor(num(e.target.value, mot.min_wraps)));
                  patchMotion({ min_wraps: v, max_wraps: Math.max(v, mot.max_wraps) });
                }}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Max Wraps</span>
              <input
                type="number"
                min="0"
                max="10"
                value={mot.max_wraps}
                onChange={(e) =>
                  patchMotion({
                    max_wraps: Math.max(mot.min_wraps, Math.floor(num(e.target.value, mot.max_wraps))),
                  })
                }
                className={inputClass}
              />
            </label>
          </div>
        </div>

        {/* Physics Profile */}
        <div className="flex flex-col gap-2 pt-2.5 border-t border-white/[0.08]">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            Physics, Cover &amp; Stealth Profile
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Projectiles</span>
              <GlassSelect
                value={phys.projectile_behavior}
                options={PROJECTILE_BEHAVIOR_OPTIONS}
                onChange={(val) =>
                  patchPhysics({ projectile_behavior: val as ProjectileBehavior })
                }
                accent="sky"
                size="sm"
                className="w-full"
                title="Projectile collision behavior"
              />
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Refract (rad)</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="1.5"
                value={phys.refract_angle_rad}
                onChange={(e) => patchPhysics({ refract_angle_rad: num(e.target.value, 0) })}
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Gravity Str</span>
              <input
                type="number"
                step="0.01"
                min="0"
                max="0.5"
                value={phys.gravity_strength}
                onChange={(e) =>
                  patchPhysics({ gravity_strength: Math.max(0, num(e.target.value, 0)) })
                }
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Gravity R (px)</span>
              <input
                type="number"
                step="10"
                min="0"
                max="600"
                value={phys.gravity_radius}
                onChange={(e) =>
                  patchPhysics({ gravity_radius: Math.max(0, num(e.target.value, 0)) })
                }
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Repulsion Str</span>
              <input
                type="number"
                step="0.01"
                min="0"
                max="0.5"
                value={phys.repulsion_strength}
                onChange={(e) =>
                  patchPhysics({ repulsion_strength: Math.max(0, num(e.target.value, 0)) })
                }
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Repulsion R</span>
              <input
                type="number"
                step="10"
                min="0"
                max="600"
                value={phys.repulsion_radius}
                onChange={(e) =>
                  patchPhysics({ repulsion_radius: Math.max(0, num(e.target.value, 0)) })
                }
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Drag (0-1)</span>
              <input
                type="number"
                step="0.05"
                min="0"
                max="0.9"
                value={phys.drag_factor}
                onChange={(e) =>
                  patchPhysics({ drag_factor: Math.max(0, Math.min(0.9, num(e.target.value, 0))) })
                }
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Drag Max W</span>
              <input
                type="number"
                min="0"
                max="5"
                value={phys.drag_max_weight}
                onChange={(e) =>
                  patchPhysics({
                    drag_max_weight: Math.max(0, Math.min(5, Math.floor(num(e.target.value, 0)))),
                  })
                }
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] text-slate-500">Passable W</span>
              <input
                type="number"
                min="0"
                max="5"
                value={phys.max_passable_weight}
                onChange={(e) =>
                  patchPhysics({
                    max_passable_weight: Math.max(
                      0,
                      Math.min(5, Math.floor(num(e.target.value, 0)))
                    ),
                  })
                }
                className={inputClass}
              />
            </label>
          </div>

          {/* Stealth Lock-Break */}
          <div className="flex items-center justify-between px-2.5 py-2 rounded-lg bg-[#040814]/70 border border-white/[0.08]">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={phys.radar_opaque}
                onChange={(e) =>
                  patchPhysics({
                    radar_opaque: e.target.checked,
                    visual_range_mult: e.target.checked ? 0.5 : 1.0,
                  })
                }
                className="accent-purple-400 w-4 h-4 cursor-pointer"
              />
              <span className="text-[11px] font-bold text-purple-300">Stealth Lock-Break</span>
            </label>
            <span className="text-[10px] text-slate-400">
              {Math.round((phys.visual_range_mult || 1) * 100)}% Range
            </span>
          </div>

          {/* Unit Class Immunities */}
          <div>
            <div className="text-[10px] text-slate-500 mb-1">Field Immune Unit Classes</div>
            <div className="flex flex-wrap gap-1.5">
              {IMMUNITY_OPTIONS.map((cls) => {
                const active = (phys.immune_unit_classes || []).includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    onClick={() => toggleImmunity(cls)}
                    className={`px-2 py-0.5 rounded-md text-[10px] border cursor-pointer transition ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold'
                        : 'bg-[#040814]/80 border-white/10 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {cls}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {errorMessage && (
          <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/50 text-rose-300 text-[11px]">
            {errorMessage}
          </div>
        )}
        {statusMessage && (
          <div className="p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 text-[11px]">
            {statusMessage}
          </div>
        )}
      </div>
    </FloatingWindow>
  );
};
