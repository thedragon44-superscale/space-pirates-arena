// src/components/mapBuilder/blueprints/MapObjectPropertiesModal.tsx
import React, { useId } from 'react';
import { Globe, Lock, RotateCcw, Save, Trash2 } from 'lucide-react';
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
import { TacticalSelect, type TacticalSelectOption } from '@/components/ui/tactical';
import { BufferedNumberInput } from '../shared/BufferedNumberInput';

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

const OBJECT_TYPE_OPTIONS: readonly TacticalSelectOption[] = EDITABLE_OBJECT_TYPES.map((type) => {
  const meta = ENV_OBJECT_TYPE_META[type];
  return {
    value: type,
    label: meta.label,
    dotColor: meta.color,
    badge: meta.short,
    badgeColor: meta.color,
  };
});

const MOTION_MODE_SEGMENTS: ReadonlyArray<{ value: EnvMotionMode; label: string; title: string }> = [
  { value: 'drift_wrap', label: 'Drift', title: 'Drift & Whole-Object Wrap' },
  { value: 'static', label: 'Static', title: 'Static Landmark' },
  { value: 'orbital', label: 'Orbit', title: 'Orbital Child' },
  { value: 'transient_transit', label: 'Comet', title: 'Transient Transit (Comet)' },
];

const PROJECTILE_BEHAVIOR_SEGMENTS: ReadonlyArray<{
  value: ProjectileBehavior;
  label: string;
  title: string;
}> = [
  { value: 'block', label: 'Block', title: 'Block projectiles' },
  { value: 'pass', label: 'Pass', title: 'Pass through' },
  { value: 'refract', label: 'Refract', title: 'Refract (Rift)' },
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
  isAdmin: boolean;
  canEdit: boolean;
  saving: boolean;
  dirty: boolean;
  statusMessage: string | null;
  errorMessage: string | null;
  onChangeBlueprint: (patch: Partial<EnvBlueprint>) => void;
  onChangeObjectType: (objectType: EnvObjectType) => void;
  onApplyArchetypeDefaults?: () => void;
  onSave: () => void;
  onToggleUniversal?: () => void;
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
  isAdmin,
  canEdit,
  saving,
  dirty,
  statusMessage,
  errorMessage,
  onChangeBlueprint,
  onChangeObjectType,
  onApplyArchetypeDefaults,
  onSave,
  onToggleUniversal,
  onDelete,
}) => {
  const stealthId = useId();
  const isUniv = blueprint.isUniversal !== false;
  const saveAsCopy = blueprint.blueprintId > 0 && !canEdit;

  const boundingRadius = computeEnvBoundingRadius(blueprint, allBlueprints);
  const meta = ENV_OBJECT_TYPE_META[blueprint.objectType];
  const phys = blueprint.physicsProfile;
  const mot = blueprint.motionProfile;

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
    'h-7 w-full rounded-none px-2 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-mono text-xs tabular-nums';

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
            className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
            style={{ color: meta.color }}
          >
            {meta.short}
          </Badge>
          {dirty && (
            <Badge
              variant="outline"
              className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-amber)]/15 border-[var(--spa-amber)]/45 text-[var(--spa-amber)]"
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
            className="w-full h-8 rounded-none font-display font-bold text-xs uppercase tracking-[0.12em] bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hot)] text-slate-950 transition-colors duration-75 ease-linear cursor-pointer"
          >
            <Save className="size-3.5" />
            <span>
              {saving
                ? 'Saving to PostgreSQL...'
                : saveAsCopy
                ? 'Save Copy to My Account'
                : blueprint.blueprintId > 0
                ? 'Save Blueprint'
                : isAdmin
                ? 'Save to Main Roster'
                : 'Save to My Account'}
            </span>
          </Button>

          {isAdmin && blueprint.blueprintId > 0 && onToggleUniversal && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={onToggleUniversal}
              className="w-full h-7 rounded-none font-mono font-bold text-[11px] uppercase tracking-wider bg-[var(--spa-cyan)]/12 hover:bg-[var(--spa-cyan)]/25 border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)] transition-colors duration-75 ease-linear cursor-pointer"
            >
              {isUniv ? <Lock className="size-3" /> : <Globe className="size-3" />}
              <span>{isUniv ? 'Remove from Main Roster' : 'Add to Main Roster'}</span>
            </Button>
          )}

          {blueprint.blueprintId > 0 && canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={onDelete}
              className="w-full h-7 rounded-none font-mono font-bold text-[11px] uppercase tracking-wider bg-[var(--spa-danger)]/12 hover:bg-[var(--spa-danger)]/25 border-[var(--spa-danger)]/40 text-[var(--spa-danger)] transition-colors duration-75 ease-linear cursor-pointer"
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
          <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
            Object Name
          </Label>
          <Input
            type="text"
            value={blueprint.name}
            onChange={(e) => onChangeBlueprint({ name: e.target.value })}
            placeholder="Enter blueprint name..."
            className="h-8 rounded-none px-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-sans text-xs font-semibold"
          />

          <div className="flex items-center justify-between gap-2 mt-1.5">
            <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
              Object Type
            </Label>
            {blueprint.blueprintId > 0 && onApplyArchetypeDefaults && (
              <button
                type="button"
                onClick={onApplyArchetypeDefaults}
                title="Reset Physics/Motion to Archetype Defaults"
                className="inline-flex items-center gap-1 text-[9px] font-mono uppercase tracking-wider text-[var(--spa-cyan)] hover:text-[var(--spa-cyan-hot)] cursor-pointer transition-colors duration-75 ease-linear"
              >
                <RotateCcw className="size-2.5" />
                <span>Reset Defaults</span>
              </button>
            )}
          </div>
          <TacticalSelect
            value={blueprint.objectType}
            options={OBJECT_TYPE_OPTIONS}
            onValueChange={(val) => onChangeObjectType(val as EnvObjectType)}
            ariaLabel="Map Object Archetype"
            title="Map object archetype"
            triggerClassName="border-[var(--spa-cyan)]/40"
          />
        </div>

        {/* Motion Profile */}
        <div className="flex flex-col gap-2 pt-2.5 border-t border-[var(--spa-border-dim)]">
          <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
            Motion &amp; Proportional Scale
          </div>
          <div
            role="radiogroup"
            aria-label="Blueprint Motion Mode"
            className="grid grid-cols-4 gap-0.5 p-0.5 spa-chamfer-sm bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]"
          >
            {MOTION_MODE_SEGMENTS.map((opt) => {
              const active = mot.mode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  title={opt.title}
                  onClick={() => patchMotion({ mode: opt.value })}
                  className={cn(
                    'h-7 px-1 spa-chamfer-sm font-mono text-[10px] uppercase tracking-wider spa-snap cursor-pointer',
                    active
                      ? 'bg-[var(--spa-cyan)]/22 text-[var(--spa-cyan)] font-bold border border-[var(--spa-cyan)]/55'
                      : 'text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] border border-transparent'
                  )}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Scale Min</Label>
              <BufferedNumberInput
                min={0.25}
                max={3.0}
                fallback={mot.scale_min}
                value={mot.scale_min}
                onCommit={(v) =>
                  patchMotion({ scale_min: v, scale_max: Math.max(v, mot.scale_max) })
                }
                ariaLabel="Scale Min"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Scale Max</Label>
              <BufferedNumberInput
                min={mot.scale_min}
                max={3.0}
                fallback={mot.scale_max}
                value={mot.scale_max}
                onCommit={(v) =>
                  patchMotion({ scale_max: Math.max(mot.scale_min, v) })
                }
                ariaLabel="Scale Max"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Speed Min</Label>
              <BufferedNumberInput
                min={0}
                max={15}
                fallback={mot.speed_min}
                value={mot.speed_min}
                onCommit={(v) =>
                  patchMotion({ speed_min: v, speed_max: Math.max(v, mot.speed_max) })
                }
                ariaLabel="Speed Min"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Speed Max</Label>
              <BufferedNumberInput
                min={mot.speed_min}
                max={15}
                fallback={mot.speed_max}
                value={mot.speed_max}
                onCommit={(v) =>
                  patchMotion({ speed_max: Math.max(mot.speed_min, v) })
                }
                ariaLabel="Speed Max"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Spin</Label>
              <BufferedNumberInput
                min={0}
                max={0.1}
                fallback={mot.spin_rate}
                value={mot.spin_rate}
                onCommit={(spin_rate) => patchMotion({ spin_rate })}
                ariaLabel="Spin Rate"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Min Wraps</Label>
              <BufferedNumberInput
                integer
                min={0}
                max={10}
                fallback={mot.min_wraps}
                value={mot.min_wraps}
                onCommit={(v) =>
                  patchMotion({ min_wraps: v, max_wraps: Math.max(v, mot.max_wraps) })
                }
                ariaLabel="Min Wraps"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Max Wraps</Label>
              <BufferedNumberInput
                integer
                min={mot.min_wraps}
                max={10}
                fallback={mot.max_wraps}
                value={mot.max_wraps}
                onCommit={(v) =>
                  patchMotion({ max_wraps: Math.max(mot.min_wraps, v) })
                }
                ariaLabel="Max Wraps"
                className={inputClass}
              />
            </div>
          </div>
        </div>

        {/* Physics Profile */}
        <div className="flex flex-col gap-2 pt-2.5 border-t border-[var(--spa-border-dim)]">
          <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
            Physics, Cover &amp; Stealth Profile
          </div>

          <div className="grid grid-cols-12 gap-2 items-end">
            <div className="col-span-8 flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">Projectiles</Label>
              <div
                role="radiogroup"
                aria-label="Projectile Collision Behavior"
                className="grid grid-cols-3 gap-0.5 p-0.5 spa-chamfer-sm bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]"
              >
                {PROJECTILE_BEHAVIOR_SEGMENTS.map((opt) => {
                  const active = phys.projectile_behavior === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      title={opt.title}
                      onClick={() => patchPhysics({ projectile_behavior: opt.value })}
                      className={cn(
                        'h-6 px-1 spa-chamfer-sm font-mono text-[9px] uppercase tracking-wider spa-snap cursor-pointer',
                        active
                          ? 'bg-[var(--spa-cyan)]/22 text-[var(--spa-cyan)] font-bold border border-[var(--spa-cyan)]/55'
                          : 'text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] border border-transparent'
                      )}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="col-span-4 flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Refract (rad)</Label>
              <BufferedNumberInput
                min={0}
                max={1.5}
                fallback={0}
                value={phys.refract_angle_rad}
                onCommit={(refract_angle_rad) => patchPhysics({ refract_angle_rad })}
                ariaLabel="Refract Angle (rad)"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Gravity Str</Label>
              <BufferedNumberInput
                min={0}
                max={0.5}
                fallback={0}
                value={phys.gravity_strength}
                onCommit={(gravity_strength) => patchPhysics({ gravity_strength })}
                ariaLabel="Gravity Strength"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Gravity R (px)</Label>
              <BufferedNumberInput
                min={0}
                max={600}
                fallback={0}
                value={phys.gravity_radius}
                onCommit={(gravity_radius) => patchPhysics({ gravity_radius })}
                ariaLabel="Gravity Radius (px)"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Repulsion Str</Label>
              <BufferedNumberInput
                min={0}
                max={0.5}
                fallback={0}
                value={phys.repulsion_strength}
                onCommit={(repulsion_strength) => patchPhysics({ repulsion_strength })}
                ariaLabel="Repulsion Strength"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Repulsion R</Label>
              <BufferedNumberInput
                min={0}
                max={600}
                fallback={0}
                value={phys.repulsion_radius}
                onCommit={(repulsion_radius) => patchPhysics({ repulsion_radius })}
                ariaLabel="Repulsion Radius"
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Drag (0-1)</Label>
              <BufferedNumberInput
                min={0}
                max={0.9}
                fallback={0}
                value={phys.drag_factor}
                onCommit={(drag_factor) => patchPhysics({ drag_factor })}
                ariaLabel="Drag Factor"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Drag Max W</Label>
              <BufferedNumberInput
                integer
                min={0}
                max={5}
                fallback={0}
                value={phys.drag_max_weight}
                onCommit={(drag_max_weight) => patchPhysics({ drag_max_weight })}
                ariaLabel="Drag Max Weight"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono text-slate-500">Passable W</Label>
              <BufferedNumberInput
                integer
                min={0}
                max={5}
                fallback={0}
                value={phys.max_passable_weight}
                onCommit={(max_passable_weight) => patchPhysics({ max_passable_weight })}
                ariaLabel="Max Passable Weight"
                className={inputClass}
              />
            </div>
          </div>

          {/* Stealth Lock-Break */}
          <div
            className={cn(
              'flex items-center justify-between px-2.5 py-2 rounded-none border transition-colors duration-75 ease-linear',
              phys.radar_opaque
                ? 'bg-purple-500/12 border-purple-400/45'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]'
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
              className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] tabular-nums"
            >
              {Math.round((phys.visual_range_mult || 1) * 100)}% Range
            </Badge>
          </div>

          {/* Unit Class Immunities (Interactive Chip Matrix) */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <Label className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                Field-Immune Hulls ({(phys.immune_unit_classes || []).length}/{IMMUNITY_OPTIONS.length})
              </Label>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {IMMUNITY_OPTIONS.map((cls) => {
                const active = (phys.immune_unit_classes || []).includes(cls);
                return (
                  <button
                    key={cls}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleImmunity(cls)}
                    className={cn(
                      'h-7 spa-chamfer-sm border px-2 text-[10px] font-mono flex items-center justify-between gap-1.5 spa-snap cursor-pointer',
                      active
                        ? 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)] text-[var(--spa-emerald)] font-bold'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <span className="truncate">{cls}</span>
                    <span
                      className={cn(
                        'size-1.5 shrink-0',
                        active ? 'bg-[var(--spa-emerald)]' : 'bg-[var(--spa-border-dim)]'
                      )}
                    />
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {errorMessage && (
          <div className="p-2.5 rounded-none bg-[var(--spa-danger)]/15 border border-[var(--spa-danger)]/50 text-[var(--spa-danger)] text-[11px]">
            {errorMessage}
          </div>
        )}
        {statusMessage && (
          <div className="p-2.5 rounded-none bg-[var(--spa-emerald)]/15 border border-[var(--spa-emerald)]/50 text-[var(--spa-emerald)] text-[11px]">
            {statusMessage}
          </div>
        )}
      </div>
    </FloatingWindow>
  );
};
