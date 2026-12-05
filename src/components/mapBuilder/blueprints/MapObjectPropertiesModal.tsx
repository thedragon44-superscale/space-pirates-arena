// src/components/mapBuilder/blueprints/MapObjectPropertiesModal.tsx
import React, { useId } from 'react';
import { Save, Trash2 } from 'lucide-react';
import {
  ENV_OBJECT_TYPE_META,
  EnvBlueprint,
  EnvMotionMode,
  EnvMotionProfile,
  EnvObjectType,
  EnvPhysicsProfile,
  ProjectileBehavior,
  computeEnvBoundingRadius,
} from '../../../services/envService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { FloatingWindow } from '../../common/FloatingWindow';
import { MapBuilderSelect, MapBuilderSelectItem } from '../MapBuilderSelect';

const EDITABLE_OBJECT_TYPES: EnvObjectType[] = [
  'asteroid_cluster',
  'asteroid_belt',
  'mineral_planetoid',
  'major_world',
  'gas_giant',
  'nebula_field',
  'singularity_rift',
  'moon',
  'comet',
];

const OBJECT_TYPE_OPTIONS: readonly MapBuilderSelectItem[] = EDITABLE_OBJECT_TYPES.map((type) => {
  const meta = ENV_OBJECT_TYPE_META[type];
  return {
    value: type,
    label: meta.label,
    dotColor: meta.color,
    badge: meta.short,
    badgeColor: meta.color,
  };
});

const MOTION_MODE_OPTIONS: readonly MapBuilderSelectItem[] = [
  { value: 'drift_wrap', label: 'Drift & Whole-Object Wrap', badge: 'DRIFT' },
  { value: 'static', label: 'Static Landmark', badge: 'STATIC' },
  { value: 'orbital', label: 'Orbital Child', badge: 'ORBIT' },
  { value: 'transient_transit', label: 'Transient Transit (Comet)', badge: 'COMET' },
];

const PROJECTILE_BEHAVIOR_OPTIONS: readonly MapBuilderSelectItem[] = [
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
  onChangeObjectType: (objectType: EnvObjectType) => void;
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
  onChangeObjectType,
  onSave,
  onDelete,
}) => {
  const stealthId = useId();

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
    'h-7 w-full px-2 bg-[#040814]/95 border-white/12 focus-visible:border-sky-400/70 text-slate-100 font-mono text-xs tabular-nums';

  return (
    <FloatingWindow
      title="Map Object Properties"
      subtitle={`${
        blueprint.blueprintId > 0 ? `Blueprint #${blueprint.blueprintId}` : 'Unsaved Blueprint'
      } · R=${boundingRadius}px`}
      badge={
        <div className="flex items-center gap-1 shrink-0">
          <Badge
            variant="outline"
            className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[#040814]/90 border-white/12"
            style={{ color: meta.color }}
          >
            {meta.short}
          </Badge>
          {dirty && (
            <Badge
              variant="outline"
              className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-amber-500/15 border-amber-400/40 text-amber-300"
            >
              Unsaved
            </Badge>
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
          <Button
            type="button"
            size="sm"
            disabled={saving || !blueprint.name.trim() || blueprint.components.length === 0}
            onClick={onSave}
            className="w-full h-8 font-display font-bold text-xs uppercase tracking-[0.12em] bg-sky-400 hover:bg-sky-300 text-slate-950 cursor-pointer"
          >
            <Save className="size-3.5" />
            <span>{saving ? 'Saving to PostgreSQL...' : 'Save Blueprint'}</span>
          </Button>

          {blueprint.blueprintId > 0 && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={onDelete}
              className="w-full h-7 font-mono font-bold text-[11px] uppercase tracking-wider bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/35 text-rose-300 cursor-pointer"
            >
              <Trash2 className="size-3" />
              <span>Delete Blueprint</span>
            </Button>
          )}
        </div>
      }
    >
      <div className="p-3.5 flex flex-col gap-3.5 text-xs font-mono">
        {/* Identity */}
        <div className="flex flex-col gap-1.5">
          <Label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
            Object Name
          </Label>
          <Input
            type="text"
            value={blueprint.name}
            onChange={(e) => onChangeBlueprint({ name: e.target.value })}
            placeholder="Enter blueprint name..."
            className="h-8 px-2.5 bg-[#040814]/95 border-white/12 focus-visible:border-sky-400/70 text-slate-100 font-sans text-xs font-semibold"
          />

          <Label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold mt-1.5">
            Object Type
          </Label>
          <MapBuilderSelect
            value={blueprint.objectType}
            options={OBJECT_TYPE_OPTIONS}
            onValueChange={(val) => onChangeObjectType(val as EnvObjectType)}
            ariaLabel="Map Object Archetype"
            title="Map object archetype"
            triggerClassName="border-sky-400/35"
          />
        </div>

        {/* Motion Profile */}
        <div className="flex flex-col gap-2 pt-2.5 border-t border-white/[0.08]">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            Motion &amp; Proportional Scale
          </div>
          <MapBuilderSelect
            value={mot.mode}
            options={MOTION_MODE_OPTIONS}
            onValueChange={(val) => patchMotion({ mode: val as EnvMotionMode })}
            ariaLabel="Blueprint Motion Mode"
            title="Blueprint motion mode"
            triggerClassName="border-sky-400/35"
          />

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Scale Min</Label>
              <Input
                type="number"
                step={0.05}
                min={0.25}
                max={3.0}
                value={mot.scale_min}
                onChange={(e) => {
                  const v = Math.max(0.25, num(e.target.value, mot.scale_min));
                  patchMotion({ scale_min: v, scale_max: Math.max(v, mot.scale_max) });
                }}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Scale Max</Label>
              <Input
                type="number"
                step={0.05}
                min={0.25}
                max={3.0}
                value={mot.scale_max}
                onChange={(e) =>
                  patchMotion({
                    scale_max: Math.max(mot.scale_min, num(e.target.value, mot.scale_max)),
                  })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Speed Min</Label>
              <Input
                type="number"
                step={0.05}
                min={0}
                max={15}
                value={mot.speed_min}
                onChange={(e) => {
                  const v = Math.max(0, num(e.target.value, mot.speed_min));
                  patchMotion({ speed_min: v, speed_max: Math.max(v, mot.speed_max) });
                }}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Speed Max</Label>
              <Input
                type="number"
                step={0.05}
                min={0}
                max={15}
                value={mot.speed_max}
                onChange={(e) =>
                  patchMotion({
                    speed_max: Math.max(mot.speed_min, num(e.target.value, mot.speed_max)),
                  })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Spin</Label>
              <Input
                type="number"
                step={0.0005}
                min={0}
                max={0.1}
                value={mot.spin_rate}
                onChange={(e) =>
                  patchMotion({ spin_rate: Math.max(0, num(e.target.value, mot.spin_rate)) })
                }
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Min Wraps</Label>
              <Input
                type="number"
                min={0}
                max={10}
                value={mot.min_wraps}
                onChange={(e) => {
                  const v = Math.max(0, Math.floor(num(e.target.value, mot.min_wraps)));
                  patchMotion({ min_wraps: v, max_wraps: Math.max(v, mot.max_wraps) });
                }}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Max Wraps</Label>
              <Input
                type="number"
                min={0}
                max={10}
                value={mot.max_wraps}
                onChange={(e) =>
                  patchMotion({
                    max_wraps: Math.max(
                      mot.min_wraps,
                      Math.floor(num(e.target.value, mot.max_wraps))
                    ),
                  })
                }
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* Physics Profile */}
        <div className="flex flex-col gap-2 pt-2.5 border-t border-white/[0.08]">
          <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            Physics, Cover &amp; Stealth Profile
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Projectiles</Label>
              <MapBuilderSelect
                value={phys.projectile_behavior}
                options={PROJECTILE_BEHAVIOR_OPTIONS}
                onValueChange={(val) =>
                  patchPhysics({ projectile_behavior: val as ProjectileBehavior })
                }
                ariaLabel="Projectile Collision Behavior"
                title="Projectile collision behavior"
                triggerClassName="h-7 border-sky-400/35"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Refract (rad)</Label>
              <Input
                type="number"
                step={0.05}
                min={0}
                max={1.5}
                value={phys.refract_angle_rad}
                onChange={(e) => patchPhysics({ refract_angle_rad: num(e.target.value, 0) })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Gravity Str</Label>
              <Input
                type="number"
                step={0.01}
                min={0}
                max={0.5}
                value={phys.gravity_strength}
                onChange={(e) =>
                  patchPhysics({ gravity_strength: Math.max(0, num(e.target.value, 0)) })
                }
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Gravity R (px)</Label>
              <Input
                type="number"
                step={10}
                min={0}
                max={600}
                value={phys.gravity_radius}
                onChange={(e) =>
                  patchPhysics({ gravity_radius: Math.max(0, num(e.target.value, 0)) })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Repulsion Str</Label>
              <Input
                type="number"
                step={0.01}
                min={0}
                max={0.5}
                value={phys.repulsion_strength}
                onChange={(e) =>
                  patchPhysics({ repulsion_strength: Math.max(0, num(e.target.value, 0)) })
                }
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Repulsion R</Label>
              <Input
                type="number"
                step={10}
                min={0}
                max={600}
                value={phys.repulsion_radius}
                onChange={(e) =>
                  patchPhysics({ repulsion_radius: Math.max(0, num(e.target.value, 0)) })
                }
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Drag (0-1)</Label>
              <Input
                type="number"
                step={0.05}
                min={0}
                max={0.9}
                value={phys.drag_factor}
                onChange={(e) =>
                  patchPhysics({ drag_factor: Math.max(0, Math.min(0.9, num(e.target.value, 0))) })
                }
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Drag Max W</Label>
              <Input
                type="number"
                min={0}
                max={5}
                value={phys.drag_max_weight}
                onChange={(e) =>
                  patchPhysics({
                    drag_max_weight: Math.max(0, Math.min(5, Math.floor(num(e.target.value, 0)))),
                  })
                }
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Passable W</Label>
              <Input
                type="number"
                min={0}
                max={5}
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
            </div>
          </div>

          {/* Stealth Lock-Break */}
          <div
            className={cn(
              'flex items-center justify-between px-2.5 py-2 rounded-none border transition-colors',
              phys.radar_opaque
                ? 'bg-purple-500/12 border-purple-400/40'
                : 'bg-[#040814]/85 border-white/10'
            )}
          >
            <div className="flex items-center gap-2">
              <Switch
                id={stealthId}
                size="sm"
                checked={phys.radar_opaque}
                onCheckedChange={(checked) =>
                  patchPhysics({
                    radar_opaque: checked,
                    visual_range_mult: checked ? 0.5 : 1.0,
                  })
                }
              />
              <Label
                htmlFor={stealthId}
                className="text-[11px] font-mono font-bold text-purple-300 cursor-pointer"
              >
                Stealth Lock-Break
              </Label>
            </div>
            <Badge
              variant="outline"
              className="h-4 px-1.5 py-0 text-[9px] font-mono bg-white/[0.04] border-white/12 text-slate-300 tabular-nums"
            >
              {Math.round((phys.visual_range_mult || 1) * 100)}% Range
            </Badge>
          </div>

          {/* Unit Class Immunities */}
          <div>
            <Label className="text-[10px] font-mono text-slate-500 mb-1.5 block">
              Field Immune Unit Classes
            </Label>
            <div className="flex flex-wrap gap-1.5">
              {IMMUNITY_OPTIONS.map((cls) => {
                const active = (phys.immune_unit_classes || []).includes(cls);
                return (
                  <Button
                    key={cls}
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => toggleImmunity(cls)}
                    className={cn(
                      'h-6 px-2 text-[10px] font-mono cursor-pointer',
                      active
                        ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 font-bold hover:bg-emerald-500/30'
                        : 'bg-[#040814]/90 border-white/12 text-slate-400 hover:text-slate-200'
                    )}
                  >
                    {cls}
                  </Button>
                );
              })}
            </div>
          </div>
        </div>

        {errorMessage && (
          <div className="p-2.5 rounded-none bg-rose-500/15 border border-rose-500/50 text-rose-300 text-[11px]">
            {errorMessage}
          </div>
        )}
        {statusMessage && (
          <div className="p-2.5 rounded-none bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 text-[11px]">
            {statusMessage}
          </div>
        )}
      </div>
    </FloatingWindow>
  );
};
