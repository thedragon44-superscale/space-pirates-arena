// src/components/admin/SPAUnitExtendedStatsPanel.tsx
// Collapsible 5-category micromanagement panel for all 64 extended unit_templates stats
// stored in spa_unit_configs.extended_stats JSONB.
import React, { useEffect, useId, useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import {
  SPAUnitExtendedStats,
  SPA_WEAPON_PAYLOAD_TYPES,
  defaultSPAUnitExtendedStats,
} from '../../services/spaService';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../common/VariableInfoModal';

type ExtCategory = 'armor' | 'propulsion' | 'weapons' | 'sensors' | 'logistics';

const FIELD_TO_CATEGORY: Record<string, ExtCategory> = {
  armorMitigation: 'armor',
  armorHardnessRating: 'armor',
  ablativePlatingDurability: 'armor',
  directionalShieldArc: 'armor',
  quadrantShieldingEnabled: 'armor',
  quadrantShieldPoolsEnabled: 'armor',
  quadrantHullPoolsEnabled: 'armor',
  asymmetricVulnerabilityEnabled: 'armor',
  rearHullBoostScalingEnabled: 'armor',
  subsystemVulnerabilityMask: 'armor',

  strafingSpeed: 'propulsion',
  angularVelocity: 'propulsion',
  lateralThrustPower: 'propulsion',
  reverseThrustPower: 'propulsion',
  driftCoefficient: 'propulsion',
  accelerationCurve: 'propulsion',
  brakingThrustPower: 'propulsion',
  inertialDamping: 'propulsion',
  aftQuadrantPropulsionPenalty: 'propulsion',

  maxRange: 'weapons',
  engagementRangeCap: 'weapons',
  initialOrdnanceCapacity: 'weapons',
  turretTraverseSpeed: 'weapons',
  weaponDispersionBloom: 'weapons',
  projectileTrackingCapability: 'weapons',
  shieldPenetrationFactor: 'weapons',
  frontQuadrantWeaponInterlock: 'weapons',
  sustainedFireLimitSeconds: 'weapons',
  barrelCoolingDurationSeconds: 'weapons',
  burstSalvoCooldown: 'weapons',
  beamRaycastDuration: 'weapons',
  maxThermalCapacity: 'weapons',
  thermalDissipationRate: 'weapons',
  powerGridAllocationWeight: 'weapons',
  weaponPayloadType: 'weapons',
  payloadConfig: 'weapons',

  visionRange: 'sensors',
  sensorRange: 'sensors',
  aggroRange: 'sensors',
  aggroThreatWeight: 'sensors',
  retreatMoraleThreshold: 'sensors',
  squadCohesionLeashRange: 'sensors',
  radarCrossSection: 'sensors',
  sensorResolutionTier: 'sensors',
  jammingSusceptibility: 'sensors',
  targetLockTime: 'sensors',
  radarImmunityActive: 'sensors',
  shieldGatedStealthThreshold: 'sensors',
  decloakOnActionFlag: 'sensors',
  stealthRecoveryDelaySeconds: 'sensors',

  resourceHarvestingType: 'logistics',
  requiresReconTelemetry: 'logistics',
  requiresAnchorDrone: 'logistics',
  requiresReconAnchor: 'logistics',
  isStationaryAfterDeployment: 'logistics',
  isStationaryLandmarkBound: 'logistics',
  salvageableUponDestruction: 'logistics',
  portDockingBayStatus: 'logistics',
  starboardDeploymentBayStatus: 'logistics',
  gravitonVortexDuration: 'logistics',
  warpCanisterCapacity: 'logistics',
  emergencyWarpEvacuationTarget: 'logistics',
  repairResourceRequirementMask: 'logistics',
  wreckageProfile: 'logistics',
};

const NUM_CLS =
  'h-7 px-2 bg-[#040814]/95 border-white/12 focus-visible:border-cyan-400/70 text-slate-100 font-mono text-[11px] tabular-nums';

interface ExtFieldBoxProps {
  fieldKey: keyof SPAUnitExtendedStats;
  label: string;
  labelClassName?: string;
  className?: string;
  children: React.ReactNode;
}

const ExtFieldBox: React.FC<ExtFieldBoxProps> = ({
  fieldKey,
  label,
  labelClassName = 'text-slate-400',
  className,
  children,
}) => {
  const fieldId = `units.ext.${fieldKey}`;
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn('flex flex-col gap-1 p-1 -m-1 transition-all', highlightClass, className)}
    >
      <div className="flex items-center justify-between gap-1">
        <Label className={cn('font-mono text-[9px] uppercase tracking-wide', labelClassName)}>
          {label}
        </Label>
        <ConfigHelpTrigger fieldKey={fieldId} />
      </div>
      {children}
    </div>
  );
};

interface ExtNumFieldProps {
  fieldKey: keyof SPAUnitExtendedStats;
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  widthClass?: string;
  labelClassName?: string;
  onChange: (val: number) => void;
}

const ExtNumField: React.FC<ExtNumFieldProps> = ({
  fieldKey,
  label,
  value,
  min = 0,
  max,
  step = 0.05,
  integer = false,
  widthClass = 'w-22',
  labelClassName,
  onChange,
}) => (
  <ExtFieldBox fieldKey={fieldKey} label={label} labelClassName={labelClassName}>
    <Input
      type="number"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => {
        const raw = Number(e.target.value);
        let next = Number.isFinite(raw) ? raw : min;
        if (integer) next = Math.floor(next);
        if (next < min) next = min;
        if (max !== undefined && next > max) next = max;
        onChange(next);
      }}
      className={cn(NUM_CLS, widthClass)}
    />
  </ExtFieldBox>
);

interface ExtSwitchChipProps {
  fieldKey: keyof SPAUnitExtendedStats;
  label: string;
  checked: boolean;
  labelClassName?: string;
  onCheckedChange: (checked: boolean) => void;
}

const ExtSwitchChip: React.FC<ExtSwitchChipProps> = ({
  fieldKey,
  label,
  checked,
  labelClassName = 'text-slate-200',
  onCheckedChange,
}) => {
  const id = useId();
  const fieldId = `units.ext.${fieldKey}`;
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'inline-flex items-center gap-1.5 h-7 px-2 bg-[#040814]/95 border border-white/12 transition-all',
        highlightClass
      )}
    >
      <Switch id={id} size="sm" checked={checked} onCheckedChange={onCheckedChange} />
      <Label
        htmlFor={id}
        className={cn(
          'font-mono text-[10px] uppercase tracking-wide cursor-pointer',
          labelClassName
        )}
      >
        {label}
      </Label>
      <ConfigHelpTrigger fieldKey={fieldId} />
    </div>
  );
};

interface ExtJsonFieldProps {
  fieldKey: keyof SPAUnitExtendedStats;
  label: string;
  value: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
}

const ExtJsonField: React.FC<ExtJsonFieldProps> = ({ fieldKey, label, value, onChange }) => {
  const serialized = JSON.stringify(value || {}, null, 2);
  const [text, setText] = useState<string>(serialized);
  const [parseErr, setParseErr] = useState<string | null>(null);

  useEffect(() => {
    setText(JSON.stringify(value || {}, null, 2));
    setParseErr(null);
  }, [serialized]);

  return (
    <ExtFieldBox fieldKey={fieldKey} label={label} className="w-full md:w-[calc(50%-0.5rem)]">
      <Textarea
        rows={3}
        value={text}
        onChange={(e) => {
          const nextText = e.target.value;
          setText(nextText);
          try {
            const parsed = JSON.parse(nextText);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
              setParseErr(null);
              onChange(parsed as Record<string, unknown>);
            } else {
              setParseErr('Must be a JSON object ({...})');
            }
          } catch {
            setParseErr('Invalid JSON syntax (unsaved)');
          }
        }}
        className="min-h-[62px] px-2 py-1.5 bg-[#030610] border-white/12 focus-visible:border-cyan-400/70 font-mono text-[10px] text-slate-200 leading-snug"
      />
      {parseErr && <span className="font-mono text-[9px] text-rose-300">{parseErr}</span>}
    </ExtFieldBox>
  );
};

export interface SPAUnitExtendedStatsPanelProps {
  unitClass: string;
  stats: SPAUnitExtendedStats;
  onPatch: (patch: Partial<SPAUnitExtendedStats>) => void;
}

export const SPAUnitExtendedStatsPanel: React.FC<SPAUnitExtendedStatsPanelProps> = ({
  unitClass,
  stats,
  onPatch,
}) => {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ExtCategory>('armor');

  const highlightedFieldId = useVariableInfoStore((s) => s.highlightedFieldId);
  const infoModalOpen = useVariableInfoStore((s) => s.open);

  const s: SPAUnitExtendedStats = {
    ...defaultSPAUnitExtendedStats(),
    ...(stats || {}),
  };

  // Auto-open & switch category when Ctrl+K Search jumps to any `units.ext.*` field
  useEffect(() => {
    if (!highlightedFieldId || !highlightedFieldId.startsWith('units.ext.') || infoModalOpen) {
      return;
    }
    const rawKey = highlightedFieldId.slice('units.ext.'.length);
    const cat = FIELD_TO_CATEGORY[rawKey];
    if (cat) {
      setOpen(true);
      setCategory(cat);
    }
  }, [highlightedFieldId, infoModalOpen]);

  return (
    <div className="pt-2.5 border-t border-white/[0.06]">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[#060d1e]/90 hover:bg-[#09142c] border border-white/10 text-left cursor-pointer transition-colors"
      >
        <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider text-cyan-200">
          <SlidersHorizontal className="size-3 text-cyan-400" />
          <span>Extended Unit Config (All 64 DB Stats)</span>
        </span>
        <span className="flex items-center gap-2 font-mono text-[9px] text-slate-400">
          <span>
            Armor {Math.round(s.armorMitigation * 100)}% · Pen{' '}
            {Math.round(s.shieldPenetrationFactor * 100)}% · {s.weaponPayloadType}
          </span>
          <ChevronDown
            className={cn(
              'size-3.5 text-slate-400 transition-transform duration-150',
              open ? 'rotate-0 text-cyan-300' : '-rotate-90'
            )}
          />
        </span>
      </button>

      {open && (
        <div className="mt-2 p-2.5 bg-[#030712]/90 border border-white/[0.08] flex flex-col gap-3">
          {/* Category Sub-Tabs */}
          <ToggleGroup
            multiple={false}
            value={[category]}
            onValueChange={(next) => {
              if (next.length > 0) setCategory(next[0] as ExtCategory);
            }}
            className="flex flex-wrap bg-[#040814] border border-white/10 p-0.5 gap-0.5 w-fit"
          >
            <ToggleGroupItem
              value="armor"
              className="h-6 px-2.5 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-cyan-500/20 data-[pressed]:text-cyan-200 cursor-pointer"
            >
              Armor & Quadrants (10)
            </ToggleGroupItem>
            <ToggleGroupItem
              value="propulsion"
              className="h-6 px-2.5 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-sky-500/20 data-[pressed]:text-sky-200 cursor-pointer"
            >
              Flight & Propulsion (9)
            </ToggleGroupItem>
            <ToggleGroupItem
              value="weapons"
              className="h-6 px-2.5 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-amber-500/20 data-[pressed]:text-amber-200 cursor-pointer"
            >
              Ballistics & Thermal (17)
            </ToggleGroupItem>
            <ToggleGroupItem
              value="sensors"
              className="h-6 px-2.5 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-violet-500/20 data-[pressed]:text-violet-200 cursor-pointer"
            >
              Sensors & Stealth (14)
            </ToggleGroupItem>
            <ToggleGroupItem
              value="logistics"
              className="h-6 px-2.5 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-emerald-500/20 data-[pressed]:text-emerald-200 cursor-pointer"
            >
              Logistics & Bays (14)
            </ToggleGroupItem>
          </ToggleGroup>

          {/* 3.5 Armor & Quadrant Vitals */}
          {category === 'armor' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-end gap-3">
                <ExtNumField
                  fieldKey="armorMitigation"
                  label="Armor Mit (0–0.95)"
                  labelClassName="text-cyan-300"
                  value={s.armorMitigation}
                  min={0}
                  max={0.95}
                  step={0.05}
                  onChange={(v) => onPatch({ armorMitigation: v })}
                />
                <ExtNumField
                  fieldKey="armorHardnessRating"
                  label="Armor Hardness"
                  value={s.armorHardnessRating}
                  min={0}
                  step={0.5}
                  onChange={(v) => onPatch({ armorHardnessRating: v })}
                />
                <ExtNumField
                  fieldKey="ablativePlatingDurability"
                  label="Ablative Plating"
                  value={s.ablativePlatingDurability}
                  min={0}
                  step={10}
                  onChange={(v) => onPatch({ ablativePlatingDurability: v })}
                />
                <ExtNumField
                  fieldKey="directionalShieldArc"
                  label="Dir Shield Arc (°)"
                  value={s.directionalShieldArc}
                  min={0}
                  max={360}
                  step={15}
                  onChange={(v) => onPatch({ directionalShieldArc: v })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ExtSwitchChip
                  fieldKey="quadrantShieldingEnabled"
                  label="Quadrant Shielding"
                  checked={s.quadrantShieldingEnabled}
                  onCheckedChange={(v) => onPatch({ quadrantShieldingEnabled: v })}
                />
                <ExtSwitchChip
                  fieldKey="quadrantShieldPoolsEnabled"
                  label="Quadrant Shield Pools"
                  checked={s.quadrantShieldPoolsEnabled}
                  onCheckedChange={(v) => onPatch({ quadrantShieldPoolsEnabled: v })}
                />
                <ExtSwitchChip
                  fieldKey="quadrantHullPoolsEnabled"
                  label="Quadrant Hull Pools"
                  checked={s.quadrantHullPoolsEnabled}
                  onCheckedChange={(v) => onPatch({ quadrantHullPoolsEnabled: v })}
                />
                <ExtSwitchChip
                  fieldKey="asymmetricVulnerabilityEnabled"
                  label="Asymmetric Vuln"
                  checked={s.asymmetricVulnerabilityEnabled}
                  onCheckedChange={(v) => onPatch({ asymmetricVulnerabilityEnabled: v })}
                />
                <ExtSwitchChip
                  fieldKey="rearHullBoostScalingEnabled"
                  label="Rear Hull Boost Scale"
                  checked={s.rearHullBoostScalingEnabled}
                  onCheckedChange={(v) => onPatch({ rearHullBoostScalingEnabled: v })}
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <ExtJsonField
                  fieldKey="subsystemVulnerabilityMask"
                  label="Subsystem Vulnerability Mask (JSON)"
                  value={s.subsystemVulnerabilityMask}
                  onChange={(v) => onPatch({ subsystemVulnerabilityMask: v })}
                />
              </div>
            </div>
          )}

          {/* 3.6 Flight & Propulsion Physics */}
          {category === 'propulsion' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-end gap-3">
                <ExtNumField
                  fieldKey="strafingSpeed"
                  label="Strafe Spd"
                  value={s.strafingSpeed}
                  step={0.05}
                  onChange={(v) => onPatch({ strafingSpeed: v })}
                />
                <ExtNumField
                  fieldKey="angularVelocity"
                  label="Angular Vel"
                  value={s.angularVelocity}
                  step={0.5}
                  onChange={(v) => onPatch({ angularVelocity: v })}
                />
                <ExtNumField
                  fieldKey="lateralThrustPower"
                  label="Lat Thrust"
                  value={s.lateralThrustPower}
                  step={0.05}
                  onChange={(v) => onPatch({ lateralThrustPower: v })}
                />
                <ExtNumField
                  fieldKey="reverseThrustPower"
                  label="Rev Thrust"
                  value={s.reverseThrustPower}
                  step={0.05}
                  onChange={(v) => onPatch({ reverseThrustPower: v })}
                />
                <ExtNumField
                  fieldKey="driftCoefficient"
                  label="Drift Coeff"
                  value={s.driftCoefficient}
                  max={1}
                  step={0.05}
                  onChange={(v) => onPatch({ driftCoefficient: v })}
                />
                <ExtNumField
                  fieldKey="accelerationCurve"
                  label="Accel Curve"
                  value={s.accelerationCurve}
                  step={0.05}
                  onChange={(v) => onPatch({ accelerationCurve: v })}
                />
                <ExtNumField
                  fieldKey="brakingThrustPower"
                  label="Brake Thrust"
                  value={s.brakingThrustPower}
                  step={0.1}
                  onChange={(v) => onPatch({ brakingThrustPower: v })}
                />
                <ExtNumField
                  fieldKey="inertialDamping"
                  label="Inertial Damp"
                  value={s.inertialDamping}
                  step={0.05}
                  onChange={(v) => onPatch({ inertialDamping: v })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ExtSwitchChip
                  fieldKey="aftQuadrantPropulsionPenalty"
                  label="Aft Propulsion Penalty"
                  checked={s.aftQuadrantPropulsionPenalty}
                  onCheckedChange={(v) => onPatch({ aftQuadrantPropulsionPenalty: v })}
                />
              </div>
            </div>
          )}

          {/* 3.7 Ballistics, Thermal & Power */}
          {category === 'weapons' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-end gap-3">
                <ExtFieldBox
                  fieldKey="weaponPayloadType"
                  label="Weapon Payload"
                  labelClassName="text-amber-300"
                  className="w-48"
                >
                  <Select
                    value={s.weaponPayloadType || 'kinetic_laser'}
                    onValueChange={(val) => {
                      if (val) onPatch({ weaponPayloadType: val });
                    }}
                  >
                    <SelectTrigger
                      size="sm"
                      aria-label={`${unitClass} Weapon Payload Type`}
                      className="h-7 w-full px-2 text-[11px] font-mono bg-[#040814]/95 border-amber-400/30 text-amber-100 hover:border-amber-400/60"
                    >
                      <span className="truncate">{s.weaponPayloadType || 'kinetic_laser'}</span>
                    </SelectTrigger>
                    <SelectContent align="start">
                      {SPA_WEAPON_PAYLOAD_TYPES.map((opt) => (
                        <SelectItem key={opt} value={opt} className="font-mono text-[11px]">
                          {opt}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </ExtFieldBox>

                <ExtNumField
                  fieldKey="shieldPenetrationFactor"
                  label="Shield Pen (0–1)"
                  labelClassName="text-cyan-300"
                  value={s.shieldPenetrationFactor}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => onPatch({ shieldPenetrationFactor: v })}
                />
                <ExtNumField
                  fieldKey="maxRange"
                  label="Max Range"
                  value={s.maxRange}
                  step={20}
                  onChange={(v) => onPatch({ maxRange: v })}
                />
                <ExtNumField
                  fieldKey="engagementRangeCap"
                  label="Engage Cap"
                  value={s.engagementRangeCap}
                  step={20}
                  onChange={(v) => onPatch({ engagementRangeCap: v })}
                />
                <ExtNumField
                  fieldKey="initialOrdnanceCapacity"
                  label="Init Ordnance"
                  value={s.initialOrdnanceCapacity}
                  min={-1}
                  step={1}
                  integer
                  onChange={(v) => onPatch({ initialOrdnanceCapacity: v })}
                />
                <ExtNumField
                  fieldKey="turretTraverseSpeed"
                  label="Turret Trav"
                  value={s.turretTraverseSpeed}
                  step={0.5}
                  onChange={(v) => onPatch({ turretTraverseSpeed: v })}
                />
                <ExtNumField
                  fieldKey="weaponDispersionBloom"
                  label="Dispersion"
                  value={s.weaponDispersionBloom}
                  step={0.05}
                  onChange={(v) => onPatch({ weaponDispersionBloom: v })}
                />
                <ExtNumField
                  fieldKey="projectileTrackingCapability"
                  label="Proj Tracking"
                  value={s.projectileTrackingCapability}
                  step={0.05}
                  onChange={(v) => onPatch({ projectileTrackingCapability: v })}
                />
                <ExtNumField
                  fieldKey="sustainedFireLimitSeconds"
                  label="Sustained Fire (s)"
                  value={s.sustainedFireLimitSeconds}
                  step={0.5}
                  onChange={(v) => onPatch({ sustainedFireLimitSeconds: v })}
                />
                <ExtNumField
                  fieldKey="barrelCoolingDurationSeconds"
                  label="Barrel Cool (s)"
                  value={s.barrelCoolingDurationSeconds}
                  step={0.5}
                  onChange={(v) => onPatch({ barrelCoolingDurationSeconds: v })}
                />
                <ExtNumField
                  fieldKey="burstSalvoCooldown"
                  label="Burst CD"
                  value={s.burstSalvoCooldown}
                  step={1}
                  onChange={(v) => onPatch({ burstSalvoCooldown: v })}
                />
                <ExtNumField
                  fieldKey="beamRaycastDuration"
                  label="Beam Dur (s)"
                  value={s.beamRaycastDuration}
                  step={0.1}
                  onChange={(v) => onPatch({ beamRaycastDuration: v })}
                />
                <ExtNumField
                  fieldKey="maxThermalCapacity"
                  label="Max Thermal"
                  value={s.maxThermalCapacity}
                  step={10}
                  onChange={(v) => onPatch({ maxThermalCapacity: v })}
                />
                <ExtNumField
                  fieldKey="thermalDissipationRate"
                  label="Thermal Diss/s"
                  value={s.thermalDissipationRate}
                  step={1}
                  onChange={(v) => onPatch({ thermalDissipationRate: v })}
                />
                <ExtNumField
                  fieldKey="powerGridAllocationWeight"
                  label="Power Grid Wt"
                  value={s.powerGridAllocationWeight}
                  step={0.05}
                  onChange={(v) => onPatch({ powerGridAllocationWeight: v })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ExtSwitchChip
                  fieldKey="frontQuadrantWeaponInterlock"
                  label="Front Weapon Interlock"
                  checked={s.frontQuadrantWeaponInterlock}
                  onCheckedChange={(v) => onPatch({ frontQuadrantWeaponInterlock: v })}
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <ExtJsonField
                  fieldKey="payloadConfig"
                  label="Payload Config (JSON)"
                  value={s.payloadConfig}
                  onChange={(v) => onPatch({ payloadConfig: v })}
                />
              </div>
            </div>
          )}

          {/* 3.8 Sensors, Radar, Stealth & AI Control */}
          {category === 'sensors' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-end gap-3">
                <ExtNumField
                  fieldKey="visionRange"
                  label="Vision Rng"
                  value={s.visionRange}
                  step={25}
                  integer
                  onChange={(v) => onPatch({ visionRange: v })}
                />
                <ExtNumField
                  fieldKey="sensorRange"
                  label="Sensor Rng"
                  value={s.sensorRange}
                  step={25}
                  onChange={(v) => onPatch({ sensorRange: v })}
                />
                <ExtNumField
                  fieldKey="aggroRange"
                  label="Aggro Rng"
                  value={s.aggroRange}
                  step={25}
                  onChange={(v) => onPatch({ aggroRange: v })}
                />
                <ExtNumField
                  fieldKey="aggroThreatWeight"
                  label="Threat Wt"
                  value={s.aggroThreatWeight}
                  step={0.1}
                  onChange={(v) => onPatch({ aggroThreatWeight: v })}
                />
                <ExtNumField
                  fieldKey="retreatMoraleThreshold"
                  label="Retreat Thresh"
                  value={s.retreatMoraleThreshold}
                  max={1}
                  step={0.05}
                  onChange={(v) => onPatch({ retreatMoraleThreshold: v })}
                />
                <ExtNumField
                  fieldKey="squadCohesionLeashRange"
                  label="Cohesion Leash"
                  value={s.squadCohesionLeashRange}
                  step={25}
                  onChange={(v) => onPatch({ squadCohesionLeashRange: v })}
                />
                <ExtNumField
                  fieldKey="radarCrossSection"
                  label="Radar RCS"
                  value={s.radarCrossSection}
                  step={0.1}
                  onChange={(v) => onPatch({ radarCrossSection: v })}
                />
                <ExtNumField
                  fieldKey="sensorResolutionTier"
                  label="Sensor Tier"
                  value={s.sensorResolutionTier}
                  max={5}
                  step={1}
                  integer
                  onChange={(v) => onPatch({ sensorResolutionTier: v })}
                />
                <ExtNumField
                  fieldKey="jammingSusceptibility"
                  label="Jamming Susc"
                  value={s.jammingSusceptibility}
                  max={1}
                  step={0.05}
                  onChange={(v) => onPatch({ jammingSusceptibility: v })}
                />
                <ExtNumField
                  fieldKey="targetLockTime"
                  label="Lock Time (s)"
                  value={s.targetLockTime}
                  step={0.1}
                  onChange={(v) => onPatch({ targetLockTime: v })}
                />
                <ExtNumField
                  fieldKey="shieldGatedStealthThreshold"
                  label="Stealth Shld%"
                  value={s.shieldGatedStealthThreshold}
                  max={1}
                  step={0.05}
                  onChange={(v) => onPatch({ shieldGatedStealthThreshold: v })}
                />
                <ExtNumField
                  fieldKey="stealthRecoveryDelaySeconds"
                  label="Recloak Delay (s)"
                  value={s.stealthRecoveryDelaySeconds}
                  step={0.5}
                  onChange={(v) => onPatch({ stealthRecoveryDelaySeconds: v })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ExtSwitchChip
                  fieldKey="radarImmunityActive"
                  label="Radar Immunity"
                  checked={s.radarImmunityActive}
                  onCheckedChange={(v) => onPatch({ radarImmunityActive: v })}
                />
                <ExtSwitchChip
                  fieldKey="decloakOnActionFlag"
                  label="Decloak On Action"
                  checked={s.decloakOnActionFlag}
                  onCheckedChange={(v) => onPatch({ decloakOnActionFlag: v })}
                />
              </div>
            </div>
          )}

          {/* 3.9 Logistics, Bays & Special Systems */}
          {category === 'logistics' && (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap items-end gap-3">
                <ExtNumField
                  fieldKey="resourceHarvestingType"
                  label="Harvest Type ID"
                  value={s.resourceHarvestingType}
                  step={1}
                  integer
                  onChange={(v) => onPatch({ resourceHarvestingType: v })}
                />
                <ExtNumField
                  fieldKey="gravitonVortexDuration"
                  label="Graviton Dur (s)"
                  value={s.gravitonVortexDuration}
                  step={0.5}
                  onChange={(v) => onPatch({ gravitonVortexDuration: v })}
                />
                <ExtNumField
                  fieldKey="warpCanisterCapacity"
                  label="Warp Canisters"
                  value={s.warpCanisterCapacity}
                  step={1}
                  integer
                  onChange={(v) => onPatch({ warpCanisterCapacity: v })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <ExtSwitchChip
                  fieldKey="requiresReconTelemetry"
                  label="Req Recon Telemetry"
                  checked={s.requiresReconTelemetry}
                  onCheckedChange={(v) => onPatch({ requiresReconTelemetry: v })}
                />
                <ExtSwitchChip
                  fieldKey="requiresAnchorDrone"
                  label="Req Anchor Drone"
                  checked={s.requiresAnchorDrone}
                  onCheckedChange={(v) => onPatch({ requiresAnchorDrone: v })}
                />
                <ExtSwitchChip
                  fieldKey="requiresReconAnchor"
                  label="Req Recon Anchor"
                  checked={s.requiresReconAnchor}
                  onCheckedChange={(v) => onPatch({ requiresReconAnchor: v })}
                />
                <ExtSwitchChip
                  fieldKey="isStationaryAfterDeployment"
                  label="Stationary Post-Deploy"
                  checked={s.isStationaryAfterDeployment}
                  onCheckedChange={(v) => onPatch({ isStationaryAfterDeployment: v })}
                />
                <ExtSwitchChip
                  fieldKey="isStationaryLandmarkBound"
                  label="Landmark Bound"
                  checked={s.isStationaryLandmarkBound}
                  onCheckedChange={(v) => onPatch({ isStationaryLandmarkBound: v })}
                />
                <ExtSwitchChip
                  fieldKey="salvageableUponDestruction"
                  label="Salvageable"
                  checked={s.salvageableUponDestruction}
                  onCheckedChange={(v) => onPatch({ salvageableUponDestruction: v })}
                />
                <ExtSwitchChip
                  fieldKey="portDockingBayStatus"
                  label="Port Docking Bay"
                  checked={s.portDockingBayStatus}
                  onCheckedChange={(v) => onPatch({ portDockingBayStatus: v })}
                />
                <ExtSwitchChip
                  fieldKey="starboardDeploymentBayStatus"
                  label="Stbd Deploy Bay"
                  checked={s.starboardDeploymentBayStatus}
                  onCheckedChange={(v) => onPatch({ starboardDeploymentBayStatus: v })}
                />
                <ExtSwitchChip
                  fieldKey="emergencyWarpEvacuationTarget"
                  label="Emergency Warp Evac"
                  checked={s.emergencyWarpEvacuationTarget}
                  onCheckedChange={(v) => onPatch({ emergencyWarpEvacuationTarget: v })}
                />
              </div>
              <div className="flex flex-wrap gap-3">
                <ExtJsonField
                  fieldKey="repairResourceRequirementMask"
                  label="Repair Resource Mask (JSON)"
                  value={s.repairResourceRequirementMask}
                  onChange={(v) => onPatch({ repairResourceRequirementMask: v })}
                />
                <ExtJsonField
                  fieldKey="wreckageProfile"
                  label="Wreckage Profile (JSON)"
                  value={s.wreckageProfile}
                  onChange={(v) => onPatch({ wreckageProfile: v })}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
