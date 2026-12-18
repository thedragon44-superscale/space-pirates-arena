// src/components/admin/SpacePiratesArenaUnitsEditor.tsx
// Master-Detail Split Workbench for Space Pirate's Arena units (spa_unit_configs + all 64 extended_stats).
// Powered by Base UI primitives + lucide-react + universal `?` Config Help & Ctrl+K Search Highlights.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Crosshair,
  Maximize2,
  Package,
  Plus,
  Radar,
  RotateCcw,
  Save,
  Search,
  Shield,
  Trash2,
  Undo2,
  Wind,
  X,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  MAX_SPA_UNIT_SIZE_PX,
  MIN_SPA_UNIT_SIZE_PX,
  SPAResource,
  SPASquadDoctrine,
  SPUnitTemplateSummary,
  SPAUnitConfig,
  SPAUnitExtendedStats,
  SPA_AI_BEHAVIORS,
  SPA_SQUAD_DOCTRINES,
  SPA_WEAPON_PAYLOAD_TYPES,
  adminDeleteSPAUnit,
  adminSaveSPAUnit,
  defaultSPACompatibleDoctrines,
  defaultSPAUnitExtendedStats,
  getDefaultArenaUnitSizePx,
  resolveArenaUnitSizePx,
} from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../common/VariableInfoModal';
import { UnitSizeScaleModal } from './UnitSizeScaleModal';

export interface SpacePiratesArenaUnitsEditorProps {
  units: Record<string, SPAUnitConfig>;
  unitTemplates: Record<string, SPUnitTemplateSummary>;
  resources?: Record<string, SPAResource>;
  defaultArenaMapId?: number;
  dialogOpen?: boolean;
  onDirtyCountChange?: (count: number) => void;
  onConfigChanged: () => Promise<void>;
  onOpenGameModes?: () => void;
}

interface UnitSelectOpt {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
  meta?: string;
}

type RosterFilter = 'all' | 'combat' | 'harvesters' | 'disabled';
type UnitSubTab = 'identity' | 'vitals' | 'weapons' | 'flight' | 'sensors' | 'logistics';

const NO_COMPARE_VALUE = '__none__';

const PROJ_TYPE_OPTIONS: readonly UnitSelectOpt[] = [
  { value: 'laser', label: 'Laser', dotColor: '#38bdf8' },
  { value: 'rotary', label: 'Rotary', dotColor: '#fbbf24' },
  { value: 'ion', label: 'Ion', dotColor: '#22d3ee' },
  { value: 'railgun', label: 'Railgun', dotColor: '#a78bfa' },
  { value: 'torpedo', label: 'Torpedo', dotColor: '#fb923c' },
  { value: 'cryo', label: 'Cryo AoE', dotColor: '#67e8f9' },
  { value: 'none', label: 'None', dotColor: '#64748b' },
];

const PAYLOAD_TYPE_OPTIONS: readonly UnitSelectOpt[] = SPA_WEAPON_PAYLOAD_TYPES.map((opt) => ({
  value: opt,
  label: opt,
  dotColor: opt === 'none' ? '#64748b' : '#fbbf24',
}));

const SUBSYSTEM_TABS: readonly {
  id: UnitSubTab;
  label: string;
  icon: React.ReactNode;
  accentActive: string;
}[] = [
  {
    id: 'identity',
    label: 'Identity & AI',
    icon: <Cpu className="size-3.5" />,
    accentActive: 'border-b-[var(--spa-cyan)] text-[var(--spa-cyan)] bg-[var(--spa-cyan)]/[0.08]',
  },
  {
    id: 'vitals',
    label: 'Vitals & Armor',
    icon: <Shield className="size-3.5" />,
    accentActive: 'border-b-[var(--spa-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald)]/[0.08]',
  },
  {
    id: 'weapons',
    label: 'Weapons & Thermal',
    icon: <Crosshair className="size-3.5" />,
    accentActive: 'border-b-[var(--spa-amber)] text-[var(--spa-amber)] bg-[var(--spa-amber)]/[0.08]',
  },
  {
    id: 'flight',
    label: 'Flight & Handling',
    icon: <Wind className="size-3.5" />,
    accentActive: 'border-b-sky-400 text-sky-300 bg-sky-500/[0.08]',
  },
  {
    id: 'sensors',
    label: 'Sensors & Stealth',
    icon: <Radar className="size-3.5" />,
    accentActive: 'border-b-violet-400 text-violet-300 bg-violet-500/[0.08]',
  },
  {
    id: 'logistics',
    label: 'Logistics & Bays',
    icon: <Package className="size-3.5" />,
    accentActive: 'border-b-teal-400 text-teal-300 bg-teal-500/[0.08]',
  },
];

// Unified Ctrl+K & dirty-tab mapping covering all core SPAUnitConfig and all 64 SPAUnitExtendedStats fields
const UNIT_FIELD_TO_TAB: Record<string, UnitSubTab> = {
  // Tab 1: Identity & AI
  'units.displayName': 'identity',
  'units.roleTag': 'identity',
  'units.resourceCost': 'identity',
  'units.weightClass': 'identity',
  'units.unitSizePx': 'identity',
  'units.aiBehavior': 'identity',
  'units.compatibleDoctrines': 'identity',
  'units.isHarvester': 'identity',
  'units.isCommandShip': 'identity',
  'units.unifiedVitals': 'identity',

  // Tab 2: Vitals & Armor
  'units.shieldBase': 'vitals',
  'units.hullBase': 'vitals',
  'units.shieldRegenRate': 'vitals',
  'units.shieldRegenDelaySec': 'vitals',
  'units.healRatePerSec': 'vitals',
  'units.maxHealSupply': 'vitals',
  'units.ext.armorMitigation': 'vitals',
  'units.ext.armorHardnessRating': 'vitals',
  'units.ext.ablativePlatingDurability': 'vitals',
  'units.ext.directionalShieldArc': 'vitals',
  'units.ext.quadrantShieldingEnabled': 'vitals',
  'units.ext.quadrantShieldPoolsEnabled': 'vitals',
  'units.ext.quadrantHullPoolsEnabled': 'vitals',
  'units.ext.asymmetricVulnerabilityEnabled': 'vitals',
  'units.ext.rearHullBoostScalingEnabled': 'vitals',
  'units.ext.subsystemVulnerabilityMask': 'vitals',

  // Tab 3: Weapons & Thermal
  'units.canFire': 'weapons',
  'units.projType': 'weapons',
  'units.ext.weaponPayloadType': 'weapons',
  'units.damagePerShot': 'weapons',
  'units.maxCooldown': 'weapons',
  'units.projectileSpeed': 'weapons',
  'units.projectileRange': 'weapons',
  'units.optimalRange': 'weapons',
  'units.maxAmmo': 'weapons',
  'units.cryoRadius': 'weapons',
  'units.cryoDurationSeconds': 'weapons',
  'units.cryoSlowFactor': 'weapons',
  'units.ext.shieldPenetrationFactor': 'weapons',
  'units.ext.maxRange': 'weapons',
  'units.ext.engagementRangeCap': 'weapons',
  'units.ext.initialOrdnanceCapacity': 'weapons',
  'units.ext.turretTraverseSpeed': 'weapons',
  'units.ext.weaponDispersionBloom': 'weapons',
  'units.ext.projectileTrackingCapability': 'weapons',
  'units.ext.frontQuadrantWeaponInterlock': 'weapons',
  'units.ext.sustainedFireLimitSeconds': 'weapons',
  'units.ext.barrelCoolingDurationSeconds': 'weapons',
  'units.ext.burstSalvoCooldown': 'weapons',
  'units.ext.beamRaycastDuration': 'weapons',
  'units.ext.maxThermalCapacity': 'weapons',
  'units.ext.thermalDissipationRate': 'weapons',
  'units.ext.powerGridAllocationWeight': 'weapons',
  'units.ext.payloadConfig': 'weapons',

  // Tab 4: Flight & Handling
  'units.speed': 'flight',
  'units.turnRate': 'flight',
  'units.ext.strafingSpeed': 'flight',
  'units.ext.angularVelocity': 'flight',
  'units.ext.accelerationCurve': 'flight',
  'units.ext.lateralThrustPower': 'flight',
  'units.ext.reverseThrustPower': 'flight',
  'units.ext.brakingThrustPower': 'flight',
  'units.ext.driftCoefficient': 'flight',
  'units.ext.inertialDamping': 'flight',
  'units.ext.aftQuadrantPropulsionPenalty': 'flight',

  // Tab 5: Sensors & Stealth
  'units.ext.visionRange': 'sensors',
  'units.ext.sensorRange': 'sensors',
  'units.ext.aggroRange': 'sensors',
  'units.ext.squadCohesionLeashRange': 'sensors',
  'units.ext.aggroThreatWeight': 'sensors',
  'units.ext.retreatMoraleThreshold': 'sensors',
  'units.ext.radarCrossSection': 'sensors',
  'units.ext.sensorResolutionTier': 'sensors',
  'units.ext.jammingSusceptibility': 'sensors',
  'units.ext.targetLockTime': 'sensors',
  'units.ext.shieldGatedStealthThreshold': 'sensors',
  'units.ext.stealthRecoveryDelaySeconds': 'sensors',
  'units.ext.radarImmunityActive': 'sensors',
  'units.ext.decloakOnActionFlag': 'sensors',

  // Tab 6: Logistics & Bays
  'units.cargoCapacity': 'logistics',
  'units.harvestRatePerSec': 'logistics',
  'units.rallyAuraRadius': 'logistics',
  'units.ext.resourceHarvestingType': 'logistics',
  'units.ext.gravitonVortexDuration': 'logistics',
  'units.ext.warpCanisterCapacity': 'logistics',
  'units.ext.requiresReconTelemetry': 'logistics',
  'units.ext.requiresAnchorDrone': 'logistics',
  'units.ext.requiresReconAnchor': 'logistics',
  'units.ext.isStationaryAfterDeployment': 'logistics',
  'units.ext.isStationaryLandmarkBound': 'logistics',
  'units.ext.salvageableUponDestruction': 'logistics',
  'units.ext.portDockingBayStatus': 'logistics',
  'units.ext.starboardDeploymentBayStatus': 'logistics',
  'units.ext.emergencyWarpEvacuationTarget': 'logistics',
  'units.ext.repairResourceRequirementMask': 'logistics',
  'units.ext.wreckageProfile': 'logistics',
};

const HARVESTER_ONLY_FIELDS = new Set(['units.cargoCapacity', 'units.harvestRatePerSec']);
const CRYO_ONLY_FIELDS = new Set([
  'units.cryoRadius',
  'units.cryoDurationSeconds',
  'units.cryoSlowFactor',
]);
const WEAPON_ONLY_FIELDS = new Set([
  'units.projType',
  'units.damagePerShot',
  'units.maxCooldown',
  'units.projectileSpeed',
  'units.projectileRange',
  'units.optimalRange',
]);
const NON_BASE_ONLY_FIELDS = new Set(['units.resourceCost', 'units.speed', 'units.isEnabled']);

const CORE_COMPARED_KEYS: readonly (keyof Omit<SPAUnitConfig, 'unitClass' | 'isBase' | 'extendedStats'>)[] = [
  'displayName',
  'roleTag',
  'weightClass',
  'unitSizePx',
  'resourceCost',
  'unifiedVitals',
  'isHarvester',
  'isCommandShip',
  'cargoCapacity',
  'harvestRatePerSec',
  'aiBehavior',
  'projType',
  'canFire',
  'shieldBase',
  'hullBase',
  'shieldRegenRate',
  'shieldRegenDelaySec',
  'healRatePerSec',
  'maxHealSupply',
  'speed',
  'turnRate',
  'damagePerShot',
  'maxCooldown',
  'projectileSpeed',
  'projectileRange',
  'optimalRange',
  'maxAmmo',
  'cryoRadius',
  'cryoDurationSeconds',
  'cryoSlowFactor',
  'rallyAuraRadius',
  'isEnabled',
  'compatibleDoctrines',
];

const EXT_COMPARED_KEYS = Object.keys(
  defaultSPAUnitExtendedStats()
) as (keyof SPAUnitExtendedStats)[];

function mergeExtStats(ext?: Partial<SPAUnitExtendedStats>): SPAUnitExtendedStats {
  return {
    ...defaultSPAUnitExtendedStats(),
    ...(ext || {}),
  };
}

function valuesDiffer(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) > 1e-6;
  }
  if (typeof a === 'object' || typeof b === 'object') {
    return JSON.stringify(a || {}) !== JSON.stringify(b || {});
  }
  return a !== b;
}

function getDirtyFieldIds(draft: SPAUnitConfig, saved: SPAUnitConfig): Set<string> {
  const dirty = new Set<string>();
  for (const key of CORE_COMPARED_KEYS) {
    if (key === 'unitSizePx') {
      const dPx = resolveArenaUnitSizePx(
        draft.unitClass,
        draft.unitSizePx,
        draft.isBase,
        draft.weightClass
      );
      const sPx = resolveArenaUnitSizePx(
        saved.unitClass,
        saved.unitSizePx,
        saved.isBase,
        saved.weightClass
      );
      if (dPx !== sPx) dirty.add('units.unitSizePx');
      continue;
    }
    if (valuesDiffer(draft[key], saved[key])) {
      dirty.add(`units.${key}`);
    }
  }
  const dExt = mergeExtStats(draft.extendedStats);
  const sExt = mergeExtStats(saved.extendedStats);
  for (const key of EXT_COMPARED_KEYS) {
    if (valuesDiffer(dExt[key], sExt[key])) {
      dirty.add(`units.ext.${key}`);
    }
  }
  return dirty;
}

function isStationaryBase(u: Pick<SPAUnitConfig, 'isBase' | 'unitClass'>): boolean {
  return u.isBase && u.unitClass !== 'flagship';
}

const STATIONARY_BASE_HIDDEN_VITALS_FIELDS = new Set<string>([
  'units.shieldBase',
  'units.hullBase',
  'units.shieldRegenRate',
  'units.shieldRegenDelaySec',
  'units.healRatePerSec',
  'units.maxHealSupply',
  'units.ext.armorMitigation',
  'units.ext.armorHardnessRating',
  'units.ext.ablativePlatingDurability',
  'units.ext.directionalShieldArc',
  'units.ext.quadrantShieldingEnabled',
  'units.ext.quadrantShieldPoolsEnabled',
  'units.ext.quadrantHullPoolsEnabled',
  'units.ext.asymmetricVulnerabilityEnabled',
  'units.ext.rearHullBoostScalingEnabled',
  'units.ext.subsystemVulnerabilityMask',
]);

function unitExposesField(u: SPAUnitConfig, fieldId: string): boolean {
  if (isStationaryBase(u) && STATIONARY_BASE_HIDDEN_VITALS_FIELDS.has(fieldId)) return false;
  if (HARVESTER_ONLY_FIELDS.has(fieldId)) return u.isHarvester;
  if (CRYO_ONLY_FIELDS.has(fieldId)) return u.canFire && u.projType === 'cryo';
  if (WEAPON_ONLY_FIELDS.has(fieldId)) return u.canFire;
  if (NON_BASE_ONLY_FIELDS.has(fieldId)) return !u.isBase;
  return true;
}

interface UnitDerivedMetrics {
  ehp: number;
  armorPct: number;
  burstDps: number;
  sustainedDps: number;
  shieldPenPct: number;
  ehpPerDollar: number;
  dpsPer100: number;
  optimalRange: number;
  weaponRange: number;
  visionRange: number;
  sensorRange: number;
  outRangesSensors: boolean;
  mobilityScore: number;
  sensorScore: number;
}

function computeUnitMetrics(u: SPAUnitConfig): UnitDerivedMetrics {
  const ext = mergeExtStats(u.extendedStats);
  const armorMit = Math.min(0.95, Math.max(0, ext.armorMitigation || 0));
  const shield = Math.max(0, u.shieldBase || 0);
  const hull = Math.max(0, u.hullBase || 0);
  const ablative = Math.max(0, ext.ablativePlatingDurability || 0);
  const ehp = Math.round(shield + hull / (1 - armorMit) + ablative);

  const burstDps =
    u.canFire && u.maxCooldown > 0 && u.damagePerShot > 0
      ? (u.damagePerShot * 60) / u.maxCooldown
      : 0;
  const sustainLim = Math.max(0, ext.sustainedFireLimitSeconds || 0);
  const coolDur = Math.max(0, ext.barrelCoolingDurationSeconds || 0);
  const sustainedDps =
    sustainLim > 0 && coolDur > 0
      ? burstDps * (sustainLim / (sustainLim + coolDur))
      : burstDps;

  const cost = Math.max(0, u.resourceCost || 0);
  const ehpPerDollar = !u.isBase && cost > 0 ? ehp / cost : 0;
  const dpsPer100 = !u.isBase && cost > 0 ? (burstDps / cost) * 100 : 0;

  const optimalRange = u.canFire ? Math.max(0, u.optimalRange || 0) : 0;
  const weaponRange = u.canFire
    ? Math.max(Math.max(0, u.projectileRange || 0), Math.max(0, ext.maxRange || 0))
    : 0;
  const visionRange = Math.max(0, ext.visionRange || 0);
  const sensorRange = Math.max(0, ext.sensorRange || 0);
  const outRangesSensors = u.canFire && weaponRange > 0 && weaponRange > sensorRange;

  const mobilityScore = isStationaryBase(u)
    ? 0
    : Math.max(0, u.speed || 0) * 20 +
      Math.max(0, u.turnRate || 0) * 45 +
      Math.max(0, ext.strafingSpeed || 0) * 8;
  const sensorScore = Math.max(visionRange, sensorRange) + (ext.sensorResolutionTier || 0) * 80;

  return {
    ehp,
    armorPct: Math.round(armorMit * 100),
    burstDps,
    sustainedDps,
    shieldPenPct: Math.round(Math.min(1, Math.max(0, ext.shieldPenetrationFactor || 0)) * 100),
    ehpPerDollar,
    dpsPer100,
    optimalRange,
    weaponRange,
    visionRange,
    sensorRange,
    outRangesSensors,
    mobilityScore,
    sensorScore,
  };
}

function formatNumberCompact(val: number, maxDecimals = 2): string {
  if (!Number.isFinite(val)) return '0';
  if (Math.abs(val - Math.round(val)) < 1e-4) return String(Math.round(val));
  return Number(val.toFixed(maxDecimals)).toString();
}

// --- SHARED SHARP CONTROLS ---

interface SharpUnitSelectProps {
  value: string;
  options: readonly UnitSelectOpt[];
  onValueChange: (val: string) => void;
  ariaLabel: string;
  placeholder?: string;
  triggerClassName?: string;
  disabled?: boolean;
}

const SharpUnitSelect: React.FC<SharpUnitSelectProps> = ({
  value,
  options,
  onValueChange,
  ariaLabel,
  placeholder = 'Select...',
  triggerClassName,
  disabled,
}) => {
  const activeOpt = options.find((o) => o.value === value);
  return (
    <Select
      value={value}
      disabled={disabled}
      onValueChange={(val) => {
        if (val) onValueChange(val);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={ariaLabel}
        className={cn(
          'h-7 w-full rounded-none px-2 text-[11px] font-mono bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)] hover:border-[var(--spa-cyan)]/60 transition-colors duration-75 ease-linear',
          triggerClassName
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {activeOpt?.dotColor && (
            <span
              className="size-1.5 rounded-none shrink-0"
              style={{ backgroundColor: activeOpt.dotColor }}
            />
          )}
          <span className="truncate">{activeOpt?.label ?? (value || placeholder)}</span>
          {activeOpt?.badge && (
            <span className="px-1 bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] text-[9px] text-[var(--spa-text-secondary)] shrink-0">
              {activeOpt.badge}
            </span>
          )}
        </span>
      </SelectTrigger>
      <SelectContent align="start">
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="font-mono text-[11px]">
            {opt.dotColor && (
              <span
                className="size-1.5 rounded-none shrink-0"
                style={{ backgroundColor: opt.dotColor }}
              />
            )}
            <span className="truncate">{opt.label}</span>
            {opt.badge && (
              <span className="ml-1 px-1 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] text-[9px] text-[var(--spa-text-secondary)] shrink-0">
                {opt.badge}
              </span>
            )}
            {opt.meta && (
              <span className="ml-auto pl-2 text-[9px] uppercase text-[var(--spa-emerald)] shrink-0">
                {opt.meta}
              </span>
            )}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

interface SubsystemCardProps {
  title: string;
  subtitle?: string;
  accentClass?: string;
  fullWidth?: boolean;
  children: React.ReactNode;
}

const SubsystemCard: React.FC<SubsystemCardProps> = ({
  title,
  subtitle,
  accentClass = 'bg-[var(--spa-cyan)]',
  fullWidth = false,
  children,
}) => (
  <section
    className={cn(
      'bg-[var(--spa-bg-surface)] border border-[var(--spa-border-subtle)] p-3.5 flex flex-col gap-2.5',
      fullWidth && 'lg:col-span-2'
    )}
  >
    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--spa-border-subtle)]">
      <div className="flex items-center gap-2 min-w-0">
        <span className={cn('w-1 h-3.5 shrink-0', accentClass)} />
        <h3 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
          {title}
        </h3>
      </div>
      {subtitle && (
        <span className="font-mono text-[9px] uppercase tracking-wide text-[var(--spa-text-muted)] shrink-0">
          {subtitle}
        </span>
      )}
    </div>
    {children}
  </section>
);

interface StatSliderFieldProps {
  fieldId: string;
  label: string;
  value: number;
  savedValue: number;
  min: number;
  max: number;
  step?: number;
  integer?: boolean;
  unit?: string;
  isPercent?: boolean;
  allowUnlimited?: boolean;
  unlimitedResetValue?: number;
  labelClassName?: string;
  disabled?: boolean;
  extraAction?: React.ReactNode;
  onChange: (next: number) => void;
  onRevert: () => void;
}

const StatSliderField: React.FC<StatSliderFieldProps> = ({
  fieldId,
  label,
  value,
  savedValue,
  min,
  max,
  step = 1,
  integer = false,
  unit,
  isPercent = false,
  allowUnlimited = false,
  unlimitedResetValue = 100,
  labelClassName = 'text-slate-300',
  disabled = false,
  extraAction,
  onChange,
  onRevert,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  const safeVal = Number.isFinite(value) ? value : min;
  const safeSaved = Number.isFinite(savedValue) ? savedValue : min;
  const isUnlimited = allowUnlimited && safeVal < 0;
  const isDirty = Math.abs(safeVal - safeSaved) > 1e-6;

  const displayMin = isPercent ? Math.round(min * 100) : min;
  const displayMax = isPercent ? Math.round(max * 100) : max;
  const displayStep = isPercent ? Math.max(1, Math.round(step * 100)) : step;
  const displayVal = isPercent
    ? Number((safeVal * 100).toFixed(1))
    : integer
    ? Math.round(safeVal)
    : Number(safeVal.toFixed(4));
  const sliderVal = Math.min(displayMax, Math.max(displayMin, displayVal));

  let deltaText: string | null = null;
  let deltaPositive = true;
  if (isDirty) {
    if (allowUnlimited && safeVal < 0 && safeSaved >= 0) {
      deltaText = '→ ∞';
      deltaPositive = true;
    } else if (allowUnlimited && safeVal >= 0 && safeSaved < 0) {
      deltaText = `→ ${formatNumberCompact(displayVal)}${unit || ''}`;
      deltaPositive = false;
    } else {
      const diff = isPercent ? (safeVal - safeSaved) * 100 : safeVal - safeSaved;
      deltaPositive = diff >= 0;
      const sign = diff >= 0 ? '+' : '';
      deltaText = `${sign}${formatNumberCompact(diff, isPercent ? 1 : 2)}${
        isPercent ? '%' : unit ? unit : ''
      }`;
    }
  }

  const commitDisplayVal = (nextDisplay: number) => {
    if (!Number.isFinite(nextDisplay)) return;
    if (allowUnlimited && nextDisplay < 0) {
      onChange(-1);
      return;
    }
    const clampedMin = Math.max(displayMin, nextDisplay);
    if (isPercent) {
      const clampedPct = Math.min(displayMax, clampedMin);
      onChange(Number((clampedPct / 100).toFixed(4)));
    } else {
      const normalized = integer ? Math.round(clampedMin) : Number(clampedMin.toFixed(4));
      onChange(normalized);
    }
  };

  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'flex flex-col gap-1.5 px-2.5 py-2 border border-[var(--spa-border-subtle)] bg-[var(--spa-bg-well)] transition-colors duration-75 ease-linear',
        isDirty && 'border-l-2 border-l-[var(--spa-amber)] bg-[var(--spa-amber)]/[0.06]',
        disabled && 'opacity-50',
        highlightClass
      )}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Label
            className={cn(
              'font-mono text-[10px] uppercase tracking-wide truncate',
              labelClassName
            )}
          >
            {label}
          </Label>
          <ConfigHelpTrigger fieldKey={fieldId} />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {deltaText && (
            <span
              className={cn(
                'px-1 py-0.25 text-[9px] font-mono tabular-nums border',
                deltaPositive
                  ? 'bg-[var(--spa-emerald)]/15 border-[var(--spa-emerald)]/40 text-[var(--spa-emerald)]'
                  : 'bg-[var(--spa-crimson)]/15 border-[var(--spa-crimson)]/40 text-[var(--spa-crimson)]'
              )}
            >
              {deltaText}
            </span>
          )}

          {isDirty && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={onRevert}
                    aria-label={`Revert ${label}`}
                    className="size-5 flex items-center justify-center border border-[var(--spa-amber)]/40 bg-[var(--spa-amber)]/12 hover:bg-[var(--spa-amber)]/25 text-[var(--spa-amber)] transition-colors duration-75 ease-linear cursor-pointer"
                  />
                }
              >
                <Undo2 className="size-3" />
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Revert to saved ({allowUnlimited && safeSaved < 0 ? '∞' : isPercent ? `${Math.round(safeSaved * 100)}%` : formatNumberCompact(safeSaved)})
              </TooltipContent>
            </Tooltip>
          )}

          {allowUnlimited && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange(isUnlimited ? unlimitedResetValue : -1)}
                    aria-label={`Toggle unlimited ${label}`}
                    className={cn(
                      'h-5 px-1.5 flex items-center justify-center font-mono text-[10px] border cursor-pointer transition-colors duration-75 ease-linear',
                      isUnlimited
                        ? 'bg-[var(--spa-emerald)]/20 border-[var(--spa-emerald)]/60 text-[var(--spa-emerald)] font-bold'
                        : 'bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] hover:border-[var(--spa-border-strong)]'
                    )}
                  />
                }
              >
                ∞
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                {isUnlimited ? 'Switch to finite capacity' : 'Set to unlimited (-1)'}
              </TooltipContent>
            </Tooltip>
          )}

          {extraAction}
        </div>
      </div>

      {isUnlimited ? (
        <div className="flex items-center justify-between h-7 px-2.5 bg-[var(--spa-emerald)]/[0.08] border border-[var(--spa-emerald)]/30 font-mono text-[10px] text-[var(--spa-emerald)]">
          <span>∞ UNLIMITED SUPPLY (-1)</span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onChange(unlimitedResetValue)}
            className="text-[9px] uppercase text-[var(--spa-emerald)] hover:text-[var(--spa-text-primary)] underline cursor-pointer"
          >
            Set Cap
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2.5">
          <div className="flex-1 min-w-0 py-1">
            <Slider
              value={[sliderVal]}
              min={displayMin}
              max={displayMax}
              step={displayStep}
              disabled={disabled}
              onValueChange={(val) => {
                const next = Array.isArray(val) ? val[0] : val;
                if (typeof next === 'number') commitDisplayVal(next);
              }}
            />
          </div>
          <div className="relative flex items-center shrink-0">
            <Input
              type="number"
              min={allowUnlimited ? -1 : displayMin}
              max={isPercent ? displayMax : undefined}
              step={displayStep}
              disabled={disabled}
              value={displayVal}
              aria-label={label}
              onChange={(e) => {
                const raw = Number(e.target.value);
                if (Number.isFinite(raw)) commitDisplayVal(raw);
              }}
              className={cn(
                'h-7 w-20 rounded-none px-2 bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-mono text-[11px] text-right tabular-nums',
                unit && 'pr-6'
              )}
            />
            {unit && (
              <span className="pointer-events-none absolute right-1.5 font-mono text-[9px] text-[var(--spa-text-muted)]">
                {unit}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

interface StatSwitchFieldProps {
  fieldId: string;
  label: string;
  checked: boolean;
  savedChecked: boolean;
  disabled?: boolean;
  labelClassName?: string;
  onCheckedChange: (checked: boolean) => void;
  onRevert: () => void;
}

const StatSwitchField: React.FC<StatSwitchFieldProps> = ({
  fieldId,
  label,
  checked,
  savedChecked,
  disabled = false,
  labelClassName = 'text-slate-200',
  onCheckedChange,
  onRevert,
}) => {
  const id = useId();
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  const isDirty = checked !== savedChecked;

  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'flex items-center justify-between gap-2 px-2.5 py-1.5 border border-[var(--spa-border-subtle)] bg-[var(--spa-bg-well)] transition-colors duration-75 ease-linear',
        isDirty && 'border-l-2 border-l-[var(--spa-amber)] bg-[var(--spa-amber)]/[0.06]',
        disabled && 'opacity-50',
        highlightClass
      )}
    >
      <div className="flex items-center gap-1.5 min-w-0">
        <Label
          htmlFor={id}
          className={cn(
            'font-mono text-[10px] uppercase tracking-wide truncate',
            disabled ? 'cursor-not-allowed' : 'cursor-pointer',
            labelClassName
          )}
        >
          {label}
        </Label>
        <ConfigHelpTrigger fieldKey={fieldId} />
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {isDirty && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  disabled={disabled}
                  onClick={onRevert}
                  aria-label={`Revert ${label}`}
                  className="size-5 flex items-center justify-center border border-[var(--spa-amber)]/40 bg-[var(--spa-amber)]/12 hover:bg-[var(--spa-amber)]/25 text-[var(--spa-amber)] transition-colors duration-75 ease-linear cursor-pointer"
                />
              }
            >
              <Undo2 className="size-3" />
            </TooltipTrigger>
            <TooltipContent side="top" className="font-mono text-[10px]">
              Revert to {savedChecked ? 'ON' : 'OFF'}
            </TooltipContent>
          </Tooltip>
        )}
        <Switch
          id={id}
          size="sm"
          checked={checked}
          disabled={disabled}
          onCheckedChange={onCheckedChange}
        />
      </div>
    </div>
  );
};

interface StatJsonFieldProps {
  fieldId: string;
  label: string;
  unitKey: string;
  value: Record<string, unknown>;
  savedValue: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  onRevert: () => void;
}

const StatJsonField: React.FC<StatJsonFieldProps> = ({
  fieldId,
  label,
  unitKey,
  value,
  savedValue,
  onChange,
  onRevert,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  const serialized = JSON.stringify(value || {}, null, 2);
  const savedSerialized = JSON.stringify(savedValue || {}, null, 2);
  const isDirty = serialized !== savedSerialized;
  const [text, setText] = useState<string>(serialized);
  const [parseErr, setParseErr] = useState<string | null>(null);

  useEffect(() => {
    setText(serialized);
    setParseErr(null);
  }, [unitKey, serialized]);

  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'flex flex-col gap-1.5 p-2.5 border border-[var(--spa-border-subtle)] bg-[var(--spa-bg-well)] transition-colors duration-75 ease-linear',
        isDirty && 'border-l-2 border-l-[var(--spa-amber)] bg-[var(--spa-amber)]/[0.06]',
        highlightClass
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Label className="font-mono text-[10px] uppercase tracking-wide text-[var(--spa-text-secondary)] truncate">
            {label}
          </Label>
          <ConfigHelpTrigger fieldKey={fieldId} />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {parseErr ? (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[var(--spa-crimson)]/15 border border-[var(--spa-crimson)]/45 font-mono text-[9px] text-[var(--spa-crimson)]">
              <AlertTriangle className="size-2.5" />
              <span>{parseErr}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-[var(--spa-emerald)]/12 border border-[var(--spa-emerald)]/35 font-mono text-[9px] text-[var(--spa-emerald)]">
              <CheckCircle2 className="size-2.5" />
              <span>VALID JSON</span>
            </span>
          )}

          {isDirty && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={onRevert}
                    aria-label={`Revert ${label}`}
                    className="size-5 flex items-center justify-center border border-[var(--spa-amber)]/40 bg-[var(--spa-amber)]/12 hover:bg-[var(--spa-amber)]/25 text-[var(--spa-amber)] transition-colors duration-75 ease-linear cursor-pointer"
                  />
                }
              >
                <Undo2 className="size-3" />
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-[10px]">
                Revert JSON to saved
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>

      <Textarea
        rows={4}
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
              setParseErr('Must be JSON object {...}');
            }
          } catch {
            setParseErr('Invalid JSON (unsaved)');
          }
        }}
        className="min-h-[82px] rounded-none px-2.5 py-2 bg-[var(--spa-bg-void)] border-[var(--spa-border-subtle)] focus-visible:border-[var(--spa-cyan)] font-mono text-[11px] text-[var(--spa-text-primary)] leading-snug"
      />
    </div>
  );
};

interface StatGenericBoxProps {
  fieldId: string;
  label: string;
  isDirty: boolean;
  labelClassName?: string;
  onRevert: () => void;
  children: React.ReactNode;
}

const StatGenericBox: React.FC<StatGenericBoxProps> = ({
  fieldId,
  label,
  isDirty,
  labelClassName = 'text-[var(--spa-text-secondary)]',
  onRevert,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'flex flex-col gap-1.5 px-2.5 py-2 border border-[var(--spa-border-subtle)] bg-[var(--spa-bg-well)] transition-colors duration-75 ease-linear',
        isDirty && 'border-l-2 border-l-[var(--spa-amber)] bg-[var(--spa-amber)]/[0.06]',
        highlightClass
      )}
    >
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <Label className={cn('font-mono text-[10px] uppercase tracking-wide truncate', labelClassName)}>
            {label}
          </Label>
          <ConfigHelpTrigger fieldKey={fieldId} />
        </div>
        {isDirty && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onRevert}
                  aria-label={`Revert ${label}`}
                  className="size-5 flex items-center justify-center border border-[var(--spa-amber)]/40 bg-[var(--spa-amber)]/12 hover:bg-[var(--spa-amber)]/25 text-[var(--spa-amber)] transition-colors duration-75 ease-linear cursor-pointer shrink-0"
                />
              }
            >
              <Undo2 className="size-3" />
            </TooltipTrigger>
            <TooltipContent side="top" className="font-mono text-[10px]">
              Revert to saved
            </TooltipContent>
          </Tooltip>
        )}
      </div>
      {children}
    </div>
  );
};

// --- MAIN WORKBENCH COMPONENT ---

export const SpacePiratesArenaUnitsEditor: React.FC<SpacePiratesArenaUnitsEditorProps> = ({
  units,
  unitTemplates,
  resources,
  defaultArenaMapId = 0,
  dialogOpen = false,
  onDirtyCountChange,
  onConfigChanged,
  onOpenGameModes,
}) => {
  const [selectedTemplate, setSelectedTemplate] = useState<string>('');
  const [selectedUnitClass, setSelectedUnitClass] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<UnitSubTab>('identity');
  const [compareUnitClass, setCompareUnitClass] = useState<string>(NO_COMPARE_VALUE);
  const [drafts, setDrafts] = useState<Record<string, SPAUnitConfig>>({});
  const [sizeModalUnitClass, setSizeModalUnitClass] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState<string>('');
  const [rosterFilter, setRosterFilter] = useState<RosterFilter>('all');

  const inspectorScrollRef = useRef<HTMLDivElement | null>(null);
  const draftsRef = useRef(drafts);
  draftsRef.current = drafts;

  const dirtyUnitCount = Object.keys(drafts).length;
  useEffect(() => {
    onDirtyCountChange?.(dirtyUnitCount);
  }, [dirtyUnitCount, onDirtyCountChange]);

  useEffect(() => {
    return () => {
      onDirtyCountChange?.(0);
    };
  }, [onDirtyCountChange]);

  const highlightedFieldId = useVariableInfoStore((s) => s.highlightedFieldId);
  const infoModalOpen = useVariableInfoStore((s) => s.open);
  const { highlightClass: isEnabledHighlightClass } = useConfigFieldHighlight('units.isEnabled');

  const unitList = useMemo(() => {
    return Object.values(units).sort((a, b) => {
      if (a.isBase !== b.isBase) return a.isBase ? 1 : -1;
      if (a.weightClass !== b.weightClass) return a.weightClass - b.weightClass;
      if (a.resourceCost !== b.resourceCost) return a.resourceCost - b.resourceCost;
      return a.unitClass.localeCompare(b.unitClass);
    });
  }, [units]);

  // Keep a valid unit selected whenever the roster loads or changes
  useEffect(() => {
    if (unitList.length === 0) {
      setSelectedUnitClass(null);
      return;
    }
    if (!selectedUnitClass || !units[selectedUnitClass]) {
      setSelectedUnitClass(unitList[0].unitClass);
    }
  }, [unitList, units, selectedUnitClass]);

  const filterCounts = useMemo(() => {
    let combat = 0;
    let harvesters = 0;
    let disabled = 0;
    for (const u of unitList) {
      if (u.isHarvester) harvesters++;
      else if (!u.isBase) combat++;
      if (!u.isEnabled) disabled++;
    }
    return { all: unitList.length, combat, harvesters, disabled };
  }, [unitList]);

  const filteredUnits = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    return unitList.filter((u) => {
      if (rosterFilter === 'combat' && (u.isHarvester || u.isBase)) return false;
      if (rosterFilter === 'harvesters' && !u.isHarvester) return false;
      if (rosterFilter === 'disabled' && u.isEnabled) return false;
      if (!q) return true;
      const haystack = `${u.displayName} ${u.unitClass} ${u.roleTag} ${u.aiBehavior}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [unitList, rosterFilter, rosterSearch]);

  const firstNonBaseKey = useMemo(() => {
    return filteredUnits.find((u) => !u.isBase)?.unitClass ?? null;
  }, [filteredUnits]);

  // Fleet-wide ceiling benchmarks for the Live Combat Profile Index bars
  const fleetBenchmarks = useMemo(() => {
    let maxDps = 100;
    let maxEhp = 1000;
    let maxMob = 100;
    let maxSns = 800;
    for (const u of unitList) {
      const m = computeUnitMetrics(drafts[u.unitClass] || u);
      if (m.burstDps > maxDps) maxDps = m.burstDps;
      if (!u.isBase && m.ehp > maxEhp) maxEhp = m.ehp;
      if (m.mobilityScore > maxMob) maxMob = m.mobilityScore;
      if (m.sensorScore > maxSns) maxSns = m.sensorScore;
    }
    return { maxDps, maxEhp, maxMob, maxSns };
  }, [unitList, drafts]);

  // Ctrl+K Search Navigation: select compatible unit, switch subsystem tab, scroll into view
  useEffect(() => {
    if (!highlightedFieldId || !highlightedFieldId.startsWith('units.') || infoModalOpen) return;

    if (highlightedFieldId === 'units.isEnabled') {
      if (!firstNonBaseKey) {
        setRosterFilter('all');
        setRosterSearch('');
      }
      let r1 = 0;
      let r2 = 0;
      r1 = window.requestAnimationFrame(() => {
        r2 = window.requestAnimationFrame(() => {
          const el = document.querySelector<HTMLElement>(
            `[data-config-field="${CSS.escape(highlightedFieldId)}"]`
          );
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });
      return () => {
        window.cancelAnimationFrame(r1);
        window.cancelAnimationFrame(r2);
      };
    }

    const targetTab = UNIT_FIELD_TO_TAB[highlightedFieldId];
    if (targetTab) {
      setActiveSubTab(targetTab);
    }

    const currentSaved = selectedUnitClass ? units[selectedUnitClass] : undefined;
    const currentDraft = currentSaved
      ? draftsRef.current[currentSaved.unitClass] || currentSaved
      : undefined;

    if (!currentDraft || !unitExposesField(currentDraft, highlightedFieldId)) {
      const candidate =
        unitList.find((u) => unitExposesField(draftsRef.current[u.unitClass] || u, highlightedFieldId)) ||
        unitList[0];
      if (candidate) {
        if (!filteredUnits.some((u) => u.unitClass === candidate.unitClass)) {
          setRosterFilter('all');
          setRosterSearch('');
        }
        setSelectedUnitClass(candidate.unitClass);
      }
    }

    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(
          `[data-config-field="${CSS.escape(highlightedFieldId)}"]`
        );
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
    };
  }, [highlightedFieldId, infoModalOpen, selectedUnitClass, units, unitList, filteredUnits, firstNonBaseKey]);

  const templateOptions = useMemo<UnitSelectOpt[]>(() => {
    return Object.keys(unitTemplates)
      .sort()
      .map((key) => {
        const tmpl = unitTemplates[key];
        const exists = Boolean(units[key]);
        return {
          value: key,
          label: formatUnitClassName(key),
          badge: tmpl?.weightClass ? `${tmpl.weightClass}W` : undefined,
          meta: exists ? 'Added' : undefined,
        };
      });
  }, [unitTemplates, units]);

  const activeTemplateKey = selectedTemplate || templateOptions[0]?.value || '';

  const aiBehaviorOptions = useMemo<UnitSelectOpt[]>(
    () =>
      SPA_AI_BEHAVIORS.map((b) => ({
        value: b.value,
        label: b.label,
      })),
    []
  );

  const getDraft = useCallback(
    (u: SPAUnitConfig): SPAUnitConfig => drafts[u.unitClass] || u,
    [drafts]
  );

  const patchDraft = useCallback((u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => {
    setDrafts((prev) => {
      const cur = prev[u.unitClass] || u;
      const next: SPAUnitConfig = { ...cur, ...patch };
      const dirty = getDirtyFieldIds(next, u);
      if (dirty.size === 0) {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      }
      return { ...prev, [u.unitClass]: next };
    });
    setStatusMsg(null);
  }, []);

  const patchExtDraft = useCallback(
    (u: SPAUnitConfig, extPatch: Partial<SPAUnitExtendedStats>) => {
      setDrafts((prev) => {
        const cur = prev[u.unitClass] || u;
        const next: SPAUnitConfig = {
          ...cur,
          extendedStats: {
            ...mergeExtStats(cur.extendedStats),
            ...extPatch,
          },
        };
        const dirty = getDirtyFieldIds(next, u);
        if (dirty.size === 0) {
          const copy = { ...prev };
          delete copy[u.unitClass];
          return copy;
        }
        return { ...prev, [u.unitClass]: next };
      });
      setStatusMsg(null);
    },
    []
  );

  const discardDraft = useCallback((unitClass: string) => {
    setDrafts((prev) => {
      if (!prev[unitClass]) return prev;
      const copy = { ...prev };
      delete copy[unitClass];
      return copy;
    });
    setStatusMsg('Discarded unsaved edits.');
  }, []);

  const handleAddUnit = async () => {
    if (!activeTemplateKey) return;
    if (units[activeTemplateKey]) {
      setRosterFilter('all');
      setRosterSearch('');
      setSelectedUnitClass(activeTemplateKey);
      setStatusMsg(`"${formatUnitClassName(activeTemplateKey)}" is already in the Arena roster.`);
      return;
    }

    const tmpl = unitTemplates[activeTemplateKey];
    const weight = Math.max(1, Math.min(5, Math.round(tmpl?.weightClass || 2)));
    const isHarvester =
      activeTemplateKey === 'mining_barge' ||
      activeTemplateKey === 'plasma_skimmer' ||
      activeTemplateKey === 'grav_extractor';
    const isRepair = activeTemplateKey === 'aegis_repair';
    const isCryo = activeTemplateKey === 'cryo_flak';

    const rawTurn = tmpl?.turnRate || 0.1;
    const turnRate = Number((rawTurn > 0.8 ? rawTurn / 60 : rawTurn).toFixed(3));
    const speed = Number(Math.min(4.5, Math.max(1.0, (tmpl?.speed || 1.5) * 1.6)).toFixed(2));
    const projRange = isHarvester
      ? 0
      : Math.min(900, Math.max(320, Math.round(tmpl?.projectileRange || 420)));
    const optRange = isHarvester
      ? 0
      : Math.min(
          Math.round(projRange * 0.88),
          Math.round(
            tmpl?.optimalRange && tmpl.optimalRange > 0 ? tmpl.optimalRange : projRange * 0.68
          )
        );

    const newUnit: SPAUnitConfig = {
      unitClass: activeTemplateKey,
      displayName: formatUnitClassName(activeTemplateKey),
      roleTag: isHarvester ? 'Harvester' : isRepair ? 'Field Support' : 'Combat',
      weightClass: weight,
      unitSizePx: getDefaultArenaUnitSizePx(activeTemplateKey, false, weight),
      resourceCost: weight * 50,
      isBase: false,
      unifiedVitals: false,
      isHarvester,
      isCommandShip: activeTemplateKey === 'battalion_command_ship' || activeTemplateKey === 'flagship',
      cargoCapacity: isHarvester ? 240 : 0,
      harvestRatePerSec: isHarvester ? 35 : 0,
      aiBehavior: isHarvester
        ? 'harvester_gather_return'
        : isRepair
        ? 'aegis_repair'
        : isCryo
        ? 'cryo_support'
        : 'skirmish_seek',
      projType: isHarvester ? 'none' : isCryo ? 'cryo' : 'laser',
      canFire: !isHarvester,
      shieldBase: Math.round(tmpl?.shieldBase || weight * 75),
      hullBase: Math.round(tmpl?.hullBase || weight * 80),
      shieldRegenRate: 0,
      shieldRegenDelaySec: 6,
      healRatePerSec: isRepair ? 90 : 0,
      maxHealSupply: isRepair ? -1 : 0,
      speed,
      turnRate,
      damagePerShot: isHarvester ? 0 : Math.max(12, Math.round((tmpl?.dps || 25) * 0.8)),
      maxCooldown: isHarvester ? 60 : Math.max(8, Math.round(tmpl?.maxCooldown || 14)),
      projectileSpeed: isHarvester
        ? 0
        : Math.min(32, Math.max(12, Math.round(tmpl?.projectileSpeed || 20))),
      projectileRange: projRange,
      optimalRange: optRange,
      maxAmmo: -1,
      cryoRadius: isCryo ? 90 : 0,
      cryoDurationSeconds: isCryo ? 5.5 : 0,
      cryoSlowFactor: isCryo ? 0.45 : 0,
      rallyAuraRadius: isRepair ? 210 : 0,
      isEnabled: true,
      compatibleDoctrines: defaultSPACompatibleDoctrines(false, isHarvester, isRepair ? 90 : 0),
      extendedStats: defaultSPAUnitExtendedStats(),
    };

    setBusyKey('add');
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminSaveSPAUnit(newUnit);
      await onConfigChanged();
      setRosterFilter('all');
      setRosterSearch('');
      setSelectedUnitClass(activeTemplateKey);
      setStatusMsg(`Added ${newUnit.displayName} (applies to new rooms).`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add Arena unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleAvailable = async (u: SPAUnitConfig, nextEnabled: boolean) => {
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const cur = draftsRef.current[u.unitClass] || u;
      await adminSaveSPAUnit({ ...cur, isEnabled: nextEnabled });
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      await onConfigChanged();
      setStatusMsg(
        `${u.displayName || formatUnitClassName(u.unitClass)} ${
          nextEnabled ? 'enabled' : 'disabled'
        } (new rooms).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle unit');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveUnit = useCallback(
    async (u: SPAUnitConfig) => {
      const cur = draftsRef.current[u.unitClass] || u;
      setBusyKey(u.unitClass);
      setErrorMsg(null);
      setStatusMsg(null);
      try {
        await adminSaveSPAUnit(cur);
        setDrafts((prev) => {
          const copy = { ...prev };
          delete copy[u.unitClass];
          return copy;
        });
        await onConfigChanged();
        setStatusMsg(`Saved ${cur.displayName || formatUnitClassName(cur.unitClass)} (new rooms).`);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save unit');
      } finally {
        setBusyKey(null);
      }
    },
    [onConfigChanged]
  );

  const handleDeleteUnit = async (u: SPAUnitConfig, e: React.MouseEvent) => {
    e.stopPropagation();
    if (u.isBase) return;
    setBusyKey(u.unitClass);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminDeleteSPAUnit(u.unitClass);
      setDrafts((prev) => {
        const copy = { ...prev };
        delete copy[u.unitClass];
        return copy;
      });
      if (compareUnitClass === u.unitClass) {
        setCompareUnitClass(NO_COMPARE_VALUE);
      }
      await onConfigChanged();
      setStatusMsg(`Removed ${u.displayName || formatUnitClassName(u.unitClass)}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove unit');
    } finally {
      setBusyKey(null);
    }
  };

  const selectedUnit = selectedUnitClass ? units[selectedUnitClass] ?? null : null;
  const activeDraft = selectedUnit ? getDraft(selectedUnit) : null;
  const activeExt = activeDraft ? mergeExtStats(activeDraft.extendedStats) : null;
  const savedExt = selectedUnit ? mergeExtStats(selectedUnit.extendedStats) : null;

  const activeDirtyFields = useMemo(() => {
    if (!selectedUnit || !activeDraft) return new Set<string>();
    return getDirtyFieldIds(activeDraft, selectedUnit);
  }, [selectedUnit, activeDraft]);

  const dirtyTabs = useMemo(() => {
    const tabs = new Set<UnitSubTab>();
    for (const fid of activeDirtyFields) {
      const tab = UNIT_FIELD_TO_TAB[fid];
      if (tab) tabs.add(tab);
    }
    return tabs;
  }, [activeDirtyFields]);

  const activeIsDirty = activeDirtyFields.size > 0;
  const activeIsBusy = Boolean(selectedUnit && busyKey === selectedUnit.unitClass);

  // Ctrl+S / Cmd+S saves the currently selected unit (gated when any Dialog/Modal is open)
  useHotkeys(
    'mod+s',
    () => {
      if (selectedUnit && busyKey !== selectedUnit.unitClass) {
        void handleSaveUnit(selectedUnit);
      }
    },
    {
      enabled:
        Boolean(selectedUnit) &&
        !dialogOpen &&
        !sizeModalUnitClass &&
        !infoModalOpen &&
        busyKey !== selectedUnit?.unitClass,
      preventDefault: true,
      enableOnFormTags: true,
      ignoreEventWhen: (e) => e.repeat,
    },
    [selectedUnit, dialogOpen, sizeModalUnitClass, infoModalOpen, busyKey, handleSaveUnit]
  );

  const compareOptions = useMemo<UnitSelectOpt[]>(() => {
    const opts: UnitSelectOpt[] = [{ value: NO_COMPARE_VALUE, label: 'None', dotColor: '#64748b' }];
    for (const u of unitList) {
      if (selectedUnit && u.unitClass === selectedUnit.unitClass) continue;
      opts.push({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
        badge: `${u.weightClass}W`,
        dotColor: u.isBase ? '#fbbf24' : u.isHarvester ? '#34d399' : '#38bdf8',
      });
    }
    return opts;
  }, [unitList, selectedUnit]);

  const compareUnit =
    compareUnitClass !== NO_COMPARE_VALUE &&
    selectedUnit &&
    compareUnitClass !== selectedUnit.unitClass &&
    units[compareUnitClass]
      ? getDraft(units[compareUnitClass])
      : null;

  const activeMetrics = useMemo(
    () => (activeDraft ? computeUnitMetrics(activeDraft) : null),
    [activeDraft]
  );
  const compareMetrics = useMemo(
    () => (compareUnit ? computeUnitMetrics(compareUnit) : null),
    [compareUnit]
  );

  const activeResolvedPx = activeDraft
    ? resolveArenaUnitSizePx(
        activeDraft.unitClass,
        activeDraft.unitSizePx,
        activeDraft.isBase,
        activeDraft.weightClass
      )
    : 56;
  const savedResolvedPx = selectedUnit
    ? resolveArenaUnitSizePx(
        selectedUnit.unitClass,
        selectedUnit.unitSizePx,
        selectedUnit.isBase,
        selectedUnit.weightClass
      )
    : 56;

  const activeSprite = selectedUnit ? getUnitSpriteUrl(selectedUnit.unitClass) : null;
  const activeAiMeta = activeDraft
    ? SPA_AI_BEHAVIORS.find((b) => b.value === activeDraft.aiBehavior)
    : undefined;

  const renderCompareDelta = (current: number, baseline: number | undefined, suffix = '', decimals = 0) => {
    if (baseline === undefined) return null;
    const diff = current - baseline;
    if (Math.abs(diff) < 0.05) {
      return (
        <span className="px-1 py-0.25 text-[9px] font-mono tabular-nums bg-white/[0.05] border border-white/10 text-slate-400">
          =0{suffix}
        </span>
      );
    }
    const positive = diff > 0;
    const formatted = decimals > 0 ? diff.toFixed(decimals) : Math.round(diff).toString();
    return (
      <span
        className={cn(
          'px-1 py-0.25 text-[9px] font-mono tabular-nums border',
          positive
            ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
            : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
        )}
      >
        {positive ? `+${formatted}` : formatted}
        {suffix}
      </span>
    );
  };

  return (
    <div className="flex-1 min-h-0 h-full w-full flex overflow-hidden bg-[var(--spa-bg-void)]">
      {/* LEFT RAIL — ROSTER SIDEBAR */}
      <aside className="w-[295px] shrink-0 border-r border-[var(--spa-border-subtle)] bg-[var(--spa-bg-surface)] flex flex-col min-h-0">
        {/* Pinned Top Controls */}
        <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-subtle)] bg-[var(--spa-bg-well)] flex flex-col gap-2">
          {/* Add Hull Row */}
          <div className="flex items-center gap-1.5">
            <div className="flex-1 min-w-0">
              <SharpUnitSelect
                value={activeTemplateKey}
                options={templateOptions}
                onValueChange={setSelectedTemplate}
                ariaLabel="Select Hull Template"
                placeholder="Select hull..."
                triggerClassName="border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)]"
              />
            </div>
            <Button
              type="button"
              size="sm"
              disabled={!activeTemplateKey || busyKey === 'add'}
              onClick={handleAddUnit}
              className="h-7 rounded-none px-2.5 bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hi)] text-slate-950 font-display text-[11px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer shrink-0"
            >
              <Plus className="size-3.5" />
              <span>{busyKey === 'add' ? '...' : 'Add'}</span>
            </Button>
          </div>

          {/* Search Input */}
          <div className="relative flex items-center">
            <Search className="pointer-events-none absolute left-2 size-3 text-[var(--spa-text-muted)]" />
            <Input
              type="text"
              value={rosterSearch}
              onChange={(e) => setRosterSearch(e.target.value)}
              placeholder="Filter roster..."
              aria-label="Filter Arena units roster"
              className="h-7 rounded-none pl-7 pr-6 bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] focus-visible:border-[var(--spa-cyan)] font-mono text-[11px] text-[var(--spa-text-primary)]"
            />
            {rosterSearch && (
              <button
                type="button"
                aria-label="Clear roster filter"
                onClick={() => setRosterSearch('')}
                className="absolute right-1.5 size-4 flex items-center justify-center text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>

          {/* Role Filter Pills */}
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                {
                  id: 'all',
                  label: 'All',
                  count: filterCounts.all,
                  activeCls: 'bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/60 text-[var(--spa-cyan)]',
                },
                {
                  id: 'combat',
                  label: 'Combat',
                  count: filterCounts.combat,
                  activeCls: 'bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/60 text-[var(--spa-amber)]',
                },
                {
                  id: 'harvesters',
                  label: 'Harvesters',
                  count: filterCounts.harvesters,
                  activeCls: 'bg-[var(--spa-emerald)]/18 border-[var(--spa-emerald)]/60 text-[var(--spa-emerald)]',
                },
                {
                  id: 'disabled',
                  label: 'Disabled',
                  count: filterCounts.disabled,
                  activeCls: 'bg-[var(--spa-crimson)]/18 border-[var(--spa-crimson)]/60 text-[var(--spa-crimson)]',
                },
              ] as const
            ).map((pill) => {
              const active = rosterFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setRosterFilter(pill.id)}
                  className={cn(
                    'h-6 px-1 flex items-center justify-center gap-0.5 border font-mono text-[9px] uppercase tracking-tight cursor-pointer transition-colors duration-75 ease-linear truncate',
                    active
                      ? pill.activeCls
                      : 'bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] hover:border-[var(--spa-border-strong)]'
                  )}
                >
                  <span className="truncate">{pill.label}</span>
                  <span className="text-[8px] opacity-75 tabular-nums">{pill.count}</span>
                </button>
              );
            })}
          </div>

          {errorMsg && (
            <div className="px-2 py-1 bg-[var(--spa-crimson)]/14 border border-[var(--spa-crimson)]/45 font-mono text-[10px] text-[var(--spa-crimson)]">
              {errorMsg}
            </div>
          )}
          {!errorMsg && statusMsg && (
            <div className="px-2 py-1 bg-[var(--spa-emerald)]/12 border border-[var(--spa-emerald)]/40 font-mono text-[10px] text-[var(--spa-emerald)]">
              {statusMsg}
            </div>
          )}
        </div>

        {/* Scrollable Unit Cards */}
        <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
          {filteredUnits.length === 0 ? (
            <div className="py-10 px-3 text-center text-[11px] font-mono text-[var(--spa-text-muted)] bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)]">
              {unitList.length === 0
                ? 'No Arena units configured.'
                : 'No Arena units match the current filter.'}
            </div>
          ) : (
            filteredUnits.map((u) => {
              const isSelected = selectedUnitClass === u.unitClass;
              const isBusy = busyKey === u.unitClass;
              const draft = getDraft(u);
              const isDirty = Boolean(drafts[u.unitClass]);
              const sprite = getUnitSpriteUrl(u.unitClass);
              const metrics = computeUnitMetrics(draft);
              const isFirstNonBase = u.unitClass === firstNonBaseKey;

              return (
                <div
                  key={u.unitClass}
                  role="button"
                  tabIndex={0}
                  onClick={() => setSelectedUnitClass(u.unitClass)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedUnitClass(u.unitClass);
                    }
                  }}
                  className={cn(
                    'p-2 border rounded-none cursor-pointer transition-colors duration-75 ease-linear flex flex-col gap-1.5',
                    isSelected
                      ? 'bg-[var(--spa-bg-elevated)] border-[var(--spa-cyan)]/75 shadow-[inset_2px_0_0_var(--spa-cyan)]'
                      : !u.isEnabled
                      ? 'bg-[var(--spa-bg-void)]/60 border-[var(--spa-border-subtle)] opacity-70 hover:opacity-95 hover:border-[var(--spa-border-strong)]'
                      : 'bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] hover:border-[var(--spa-border-strong)] hover:bg-[var(--spa-bg-elevated)]'
                  )}
                >
                  {/* Top Card Row: Sprite, Name, Dirty *, Cost/HQ */}
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="size-7 shrink-0 bg-[var(--spa-bg-void)] border border-[var(--spa-border-subtle)] flex items-center justify-center">
                      {sprite ? (
                        <img
                          src={sprite}
                          alt={draft.displayName}
                          className="size-5 object-contain"
                        />
                      ) : (
                        <Shield className="size-3.5 text-[var(--spa-text-muted)]" />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="font-semibold text-xs text-[var(--spa-text-primary)] truncate">
                          {draft.displayName || formatUnitClassName(u.unitClass)}
                        </span>
                        {isDirty && (
                          <span
                            title="Unsaved changes"
                            className="px-1 bg-[var(--spa-amber)]/20 border border-[var(--spa-amber)]/55 font-mono text-[9px] font-bold text-[var(--spa-amber)] shrink-0"
                          >
                            *
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-[9px] text-[var(--spa-text-secondary)] tabular-nums truncate">
                        {Math.round(metrics.burstDps)} DPS ·{' '}
                        {isStationaryBase(u) ? 'Bank HP' : `${metrics.ehp} EHP`}
                      </div>
                    </div>

                    <span
                      className={cn(
                        'font-mono text-[11px] font-bold tabular-nums shrink-0',
                        u.isBase ? 'text-[var(--spa-amber)]' : 'text-[var(--spa-cyan)]'
                      )}
                    >
                      {u.isBase ? 'HQ' : `$${draft.resourceCost}`}
                    </span>
                  </div>

                  {/* Bottom Card Row: Badges + Enable Switch + Remove */}
                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-[var(--spa-border-subtle)]">
                    <div className="flex items-center gap-1 min-w-0">
                      <Badge
                        variant="outline"
                        className="h-4 rounded-none px-1 py-0 text-[9px] font-mono bg-[var(--spa-bg-surface)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)] shrink-0"
                      >
                        {draft.weightClass}W
                      </Badge>
                      {u.isBase && (
                        <Badge
                          variant="outline"
                          className="h-4 rounded-none px-1 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-amber)]/15 border-[var(--spa-amber)]/45 text-[var(--spa-amber)] shrink-0"
                        >
                          {u.unitClass === 'flagship' ? 'Flagship' : 'Base'}
                        </Badge>
                      )}
                      {draft.isHarvester && (
                        <Badge
                          variant="outline"
                          className="h-4 rounded-none px-1 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-emerald)]/15 border-[var(--spa-emerald)]/40 text-[var(--spa-emerald)] shrink-0"
                        >
                          Harv
                        </Badge>
                      )}
                    </div>

                    {!u.isBase && (
                      <div
                        className="flex items-center gap-1.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                        onKeyDown={(e) => e.stopPropagation()}
                      >
                        <div
                          data-config-field={isFirstNonBase ? 'units.isEnabled' : undefined}
                          className={cn(
                            'inline-flex items-center gap-1 p-0.5 transition-all',
                            isFirstNonBase && isEnabledHighlightClass
                          )}
                        >
                          {(isFirstNonBase || isSelected) && (
                            <ConfigHelpTrigger fieldKey="units.isEnabled" />
                          )}
                          <Tooltip>
                            <TooltipTrigger render={<span className="inline-flex items-center" />}>
                              <Switch
                                size="sm"
                                checked={u.isEnabled}
                                disabled={isBusy}
                                aria-label={`Toggle ${u.displayName || u.unitClass} availability`}
                                onCheckedChange={(checked) => handleToggleAvailable(u, checked)}
                              />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[10px]">
                              {u.isEnabled ? 'Available in new rooms' : 'Disabled in new rooms'}
                            </TooltipContent>
                          </Tooltip>
                        </div>

                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                variant="outline"
                                size="icon-xs"
                                disabled={isBusy}
                                onClick={(e) => handleDeleteUnit(u, e)}
                                aria-label={`Remove ${u.displayName || u.unitClass}`}
                                className="rounded-none bg-[var(--spa-crimson)]/12 hover:bg-[var(--spa-crimson)]/26 border-[var(--spa-crimson)]/35 text-[var(--spa-crimson)] transition-colors duration-75 ease-linear cursor-pointer"
                              />
                            }
                          >
                            <Trash2 className="size-3" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Remove from Arena
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* RIGHT PANE — UNIFIED UNIT INSPECTOR */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden bg-[var(--spa-bg-void)]">
        {!selectedUnit || !activeDraft || !activeExt || !savedExt || !activeMetrics ? (
          <div className="flex-1 flex items-center justify-center font-mono text-xs text-[var(--spa-text-muted)]">
            Select a hull from the roster sidebar to inspect and tune its subsystems.
          </div>
        ) : (
          <>
            {/* STICKY TELEMETRY HEADER */}
            <header className="shrink-0 bg-[var(--spa-bg-surface)] border-b border-[var(--spa-border-subtle)] px-4 pt-3 pb-0">
              {/* Row 1: Identity & Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="size-10 shrink-0 bg-[var(--spa-bg-well)] border border-[var(--spa-border-strong)] flex items-center justify-center">
                    {activeSprite ? (
                      <img
                        src={activeSprite}
                        alt={activeDraft.displayName}
                        className="size-8 object-contain"
                      />
                    ) : (
                      <Shield className="size-5 text-[var(--spa-text-muted)]" />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h2 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] truncate">
                        {activeDraft.displayName || formatUnitClassName(selectedUnit.unitClass)}
                      </h2>
                      <Badge
                        variant="outline"
                        className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-[var(--spa-bg-well)] border-[var(--spa-border-subtle)] text-[var(--spa-text-secondary)]"
                      >
                        {activeDraft.weightClass}W
                      </Badge>
                      {activeDraft.isBase && (
                        <Badge
                          variant="outline"
                          className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-amber)]/15 border-[var(--spa-amber)]/45 text-[var(--spa-amber)]"
                        >
                          {activeDraft.unitClass === 'flagship' ? 'Mobile Flagship' : 'Citadel Base'}
                        </Badge>
                      )}
                      {activeIsDirty && (
                        <Badge
                          variant="outline"
                          className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-amber)]/18 border-[var(--spa-amber)]/60 text-[var(--spa-amber)]"
                        >
                          Unsaved Changes ({activeDirtyFields.size})
                        </Badge>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--spa-text-secondary)] truncate">
                      {selectedUnit.unitClass} · {activeDraft.roleTag || 'Unassigned Role'}
                    </div>
                  </div>
                </div>

                {/* Action Cluster */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setSizeModalUnitClass(selectedUnit.unitClass)}
                    className="h-7 rounded-none px-2.5 bg-[var(--spa-bg-well)] hover:bg-[var(--spa-cyan)]/18 border-[var(--spa-cyan)]/45 text-[var(--spa-cyan)] font-mono text-[11px] tabular-nums transition-colors duration-75 ease-linear cursor-pointer"
                  >
                    <Maximize2 className="size-3 text-[var(--spa-cyan)]" />
                    <span>Map Scale ({Math.round(activeResolvedPx)}px)</span>
                  </Button>

                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-[10px] uppercase text-[var(--spa-text-muted)]">Compare:</span>
                    <div className="w-40">
                      <SharpUnitSelect
                        value={compareUnit ? compareUnit.unitClass : NO_COMPARE_VALUE}
                        options={compareOptions}
                        onValueChange={setCompareUnitClass}
                        ariaLabel="Compare against another unit"
                        triggerClassName="border-violet-400/40 text-violet-200"
                      />
                    </div>
                  </div>

                  {activeIsDirty && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={activeIsBusy}
                      onClick={() => discardDraft(selectedUnit.unitClass)}
                      className="h-7 rounded-none px-2.5 bg-[var(--spa-bg-well)] hover:bg-[var(--spa-crimson)]/15 border-[var(--spa-border-subtle)] hover:border-[var(--spa-crimson)]/45 text-[var(--spa-text-secondary)] hover:text-[var(--spa-crimson)] font-mono text-[11px] transition-colors duration-75 ease-linear cursor-pointer"
                    >
                      <RotateCcw className="size-3" />
                      <span>Discard</span>
                    </Button>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    variant={activeIsDirty ? 'default' : 'outline'}
                    disabled={activeIsBusy}
                    onClick={() => handleSaveUnit(selectedUnit)}
                    className={cn(
                      'h-7 rounded-none px-3 font-display text-[11px] font-bold uppercase tracking-wider transition-colors duration-75 ease-linear cursor-pointer',
                      activeIsDirty
                        ? 'bg-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-hi)] text-slate-950'
                        : 'bg-[var(--spa-bg-well)] hover:bg-[var(--spa-bg-elevated)] border-[var(--spa-border-subtle)] text-[var(--spa-text-primary)]'
                    )}
                  >
                    <Save className="size-3.5" />
                    <span>
                      {activeIsBusy
                        ? 'Saving...'
                        : activeIsDirty
                        ? 'Save* (Ctrl+S)'
                        : 'Save (Ctrl+S)'}
                    </span>
                  </Button>
                </div>
              </div>

              {/* Row 2: Live Derived KPI Strip (4-column grid) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 mt-3">
                {/* KPI 1: Effective HP (or Bank Balance for stationary bases) */}
                <div className="px-3 py-2 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
                      {isStationaryBase(activeDraft) ? 'Health Pool' : 'Effective HP (EHP)'}
                    </span>
                    {!isStationaryBase(activeDraft) &&
                      renderCompareDelta(activeMetrics.ehp, compareMetrics?.ehp)}
                  </div>
                  {isStationaryBase(activeDraft) ? (
                    <>
                      <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-emerald)] mt-0.5">
                        BANK BALANCE
                      </div>
                      <div className="font-mono text-[9px] text-[var(--spa-text-muted)] mt-0.5">
                        Start $ / Goal $ · Set in Game Modes
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="font-mono text-base font-bold text-[var(--spa-text-primary)] tabular-nums leading-tight mt-0.5">
                        {activeMetrics.ehp.toLocaleString()}
                      </div>
                      <div className="font-mono text-[9px] text-[var(--spa-text-muted)] tabular-nums mt-0.5">
                        SH {Math.round(activeDraft.shieldBase)} · HL {Math.round(activeDraft.hullBase)} ·
                        ARM {activeMetrics.armorPct}%
                      </div>
                    </>
                  )}
                </div>

                {/* KPI 2: Burst / Sustained DPS */}
                <div className="px-3 py-2 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--spa-amber)]">
                      Burst / Sustained DPS
                    </span>
                    {renderCompareDelta(activeMetrics.burstDps, compareMetrics?.burstDps)}
                  </div>
                  <div className="font-mono text-base font-bold text-[var(--spa-text-primary)] tabular-nums leading-tight mt-0.5">
                    {activeDraft.canFire ? Math.round(activeMetrics.burstDps) : '0'}{' '}
                    <span className="text-[10px] font-normal text-[var(--spa-text-muted)]">DPS</span>
                  </div>
                  <div className="font-mono text-[9px] text-[var(--spa-text-muted)] tabular-nums mt-0.5">
                    sust {Math.round(activeMetrics.sustainedDps)} · pen {activeMetrics.shieldPenPct}%
                  </div>
                </div>

                {/* KPI 3: Economy Efficiency */}
                <div className="px-3 py-2 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                      Economy Efficiency
                    </span>
                    {!activeDraft.isBase &&
                      compareUnit &&
                      !compareUnit.isBase &&
                      renderCompareDelta(
                        activeMetrics.ehpPerDollar,
                        compareMetrics?.ehpPerDollar,
                        '',
                        1
                      )}
                  </div>
                  {activeDraft.isBase ? (
                    <>
                      <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-amber)] mt-0.5">
                        {activeDraft.unitClass === 'flagship'
                          ? 'MOBILE FLAGSHIP'
                          : 'STATIONARY CITADEL'}
                      </div>
                      <div className="font-mono text-[9px] text-[var(--spa-text-muted)] mt-0.5">
                        {activeDraft.unitClass === 'flagship'
                          ? 'Command vessel · Non-purchasable'
                          : 'Bank-health anchor · Non-purchasable'}
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="font-mono text-base font-bold text-[var(--spa-text-primary)] tabular-nums leading-tight mt-0.5">
                        {activeMetrics.ehpPerDollar.toFixed(1)}{' '}
                        <span className="text-[10px] font-normal text-[var(--spa-text-muted)]">EHP/$</span>
                      </div>
                      <div className="font-mono text-[9px] text-[var(--spa-text-muted)] tabular-nums mt-0.5">
                        {activeMetrics.dpsPer100.toFixed(1)} DPS/$100 · Cost ${activeDraft.resourceCost}
                      </div>
                    </>
                  )}
                </div>

                {/* KPI 4: Range Envelope Bar */}
                <div className="px-3 py-2 bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] flex flex-col justify-between">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-violet-300">
                      Range Envelope
                    </span>
                    {activeMetrics.outRangesSensors && (
                      <Badge
                        variant="outline"
                        className="h-4 rounded-none px-1 py-0 text-[8px] font-mono font-bold bg-[var(--spa-crimson)]/20 border-[var(--spa-crimson)]/60 text-[var(--spa-crimson)]"
                      >
                        WPN &gt; SNS
                      </Badge>
                    )}
                  </div>

                  {(() => {
                    const maxVal = Math.max(
                      1,
                      activeMetrics.optimalRange,
                      activeMetrics.weaponRange,
                      activeMetrics.visionRange,
                      activeMetrics.sensorRange
                    );
                    const pct = (v: number) => `${Math.min(100, Math.max(0, (v / maxVal) * 100))}%`;
                    return (
                      <div className="flex flex-col gap-1 mt-1">
                        <div className="relative h-2.5 w-full bg-[var(--spa-bg-surface)] overflow-hidden">
                          <div
                            title={`Sensor: ${Math.round(activeMetrics.sensorRange)}px`}
                            className="absolute inset-y-0 left-0 bg-violet-400/55"
                            style={{ width: pct(activeMetrics.sensorRange) }}
                          />
                          <div
                            title={`Vision: ${Math.round(activeMetrics.visionRange)}px`}
                            className="absolute inset-y-0 left-0 bg-sky-400/60"
                            style={{ width: pct(activeMetrics.visionRange) }}
                          />
                          <div
                            title={`Max Weapon: ${Math.round(activeMetrics.weaponRange)}px`}
                            className={cn(
                              'absolute top-0 h-1.5 left-0',
                              activeMetrics.outRangesSensors ? 'bg-[var(--spa-crimson)]' : 'bg-[var(--spa-amber)]'
                            )}
                            style={{ width: pct(activeMetrics.weaponRange) }}
                          />
                          <div
                            title={`Optimal: ${Math.round(activeMetrics.optimalRange)}px`}
                            className="absolute bottom-0 h-1 left-0 bg-[var(--spa-cyan)]"
                            style={{ width: pct(activeMetrics.optimalRange) }}
                          />
                        </div>
                        <div className="flex items-center justify-between gap-1 font-mono text-[8px] tabular-nums">
                          <span className="text-[var(--spa-cyan)]">OPT {Math.round(activeMetrics.optimalRange)}</span>
                          <span
                            className={
                              activeMetrics.outRangesSensors ? 'text-[var(--spa-crimson)] font-bold' : 'text-[var(--spa-amber)]'
                            }
                          >
                            WPN {Math.round(activeMetrics.weaponRange)}
                          </span>
                          <span className="text-sky-300">VIS {Math.round(activeMetrics.visionRange)}</span>
                          <span className="text-violet-300">SNS {Math.round(activeMetrics.sensorRange)}</span>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Row 3: 6 Unified Subsystem Tabs */}
              <nav
                aria-label="Unit subsystem categories"
                className="mt-3 -mx-4 px-4 border-t border-[var(--spa-border-subtle)] bg-[var(--spa-bg-well)] flex items-center gap-0.5 overflow-x-auto"
              >
                {SUBSYSTEM_TABS.map((tab) => {
                  const active = activeSubTab === tab.id;
                  const tabHasEdits = dirtyTabs.has(tab.id);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveSubTab(tab.id);
                        inspectorScrollRef.current?.scrollTo({ top: 0, behavior: 'auto' });
                      }}
                      className={cn(
                        'h-9 px-3 flex items-center gap-1.5 border-b-2 font-display text-[11px] font-bold uppercase tracking-[0.1em] shrink-0 cursor-pointer transition-colors duration-75 ease-linear',
                        active
                          ? tab.accentActive
                          : 'border-b-transparent text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] hover:bg-[var(--spa-bg-surface)]'
                      )}
                    >
                      {tab.icon}
                      <span>{tab.label}</span>
                      {tabHasEdits && (
                        <span
                          title="Tab has unsaved edits"
                          className="size-1.5 bg-[var(--spa-amber)] shrink-0"
                        />
                      )}
                    </button>
                  );
                })}
              </nav>
            </header>

            {/* SCROLLABLE SUBSYSTEM BODY */}
            <div ref={inspectorScrollRef} className="flex-1 min-h-0 overflow-y-auto p-4">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
                {/* TAB 1: IDENTITY & AI */}
                {activeSubTab === 'identity' && (
                  <>
                    <SubsystemCard
                      title="Hull Identity & Economy"
                      subtitle="Core Roster Profile"
                      accentClass="bg-cyan-400"
                    >
                      <StatGenericBox
                        fieldId="units.displayName"
                        label="Display Name"
                        isDirty={activeDraft.displayName !== selectedUnit.displayName}
                        onRevert={() => patchDraft(selectedUnit, { displayName: selectedUnit.displayName })}
                      >
                        <Input
                          type="text"
                          maxLength={64}
                          value={activeDraft.displayName}
                          onChange={(e) => patchDraft(selectedUnit, { displayName: e.target.value })}
                          className="h-7 px-2 bg-[#060c1b] border-white/12 focus-visible:border-cyan-400/70 text-white text-xs font-semibold"
                        />
                      </StatGenericBox>

                      <StatGenericBox
                        fieldId="units.roleTag"
                        label="Role Tag"
                        isDirty={activeDraft.roleTag !== selectedUnit.roleTag}
                        onRevert={() => patchDraft(selectedUnit, { roleTag: selectedUnit.roleTag })}
                      >
                        <Input
                          type="text"
                          maxLength={48}
                          value={activeDraft.roleTag}
                          onChange={(e) => patchDraft(selectedUnit, { roleTag: e.target.value })}
                          className="h-7 px-2 bg-[#060c1b] border-white/12 focus-visible:border-cyan-400/70 text-slate-200 text-xs"
                        />
                      </StatGenericBox>

                      {!selectedUnit.isBase && (
                        <StatSliderField
                          fieldId="units.resourceCost"
                          label="Resource Cost"
                          labelClassName="text-cyan-300"
                          value={activeDraft.resourceCost}
                          savedValue={selectedUnit.resourceCost}
                          min={0}
                          max={1000}
                          step={5}
                          integer
                          unit="$"
                          onChange={(v) => patchDraft(selectedUnit, { resourceCost: v })}
                          onRevert={() =>
                            patchDraft(selectedUnit, { resourceCost: selectedUnit.resourceCost })
                          }
                        />
                      )}

                      <StatSliderField
                        fieldId="units.weightClass"
                        label="Weight Class"
                        value={activeDraft.weightClass}
                        savedValue={selectedUnit.weightClass}
                        min={1}
                        max={10}
                        step={1}
                        integer
                        unit="W"
                        onChange={(v) =>
                          patchDraft(selectedUnit, { weightClass: Math.min(10, Math.max(1, v)) })
                        }
                        onRevert={() =>
                          patchDraft(selectedUnit, { weightClass: selectedUnit.weightClass })
                        }
                      />

                      <StatSliderField
                        fieldId="units.unitSizePx"
                        label="Hull World Diameter"
                        labelClassName="text-cyan-300"
                        value={activeResolvedPx}
                        savedValue={savedResolvedPx}
                        min={MIN_SPA_UNIT_SIZE_PX}
                        max={MAX_SPA_UNIT_SIZE_PX}
                        step={2}
                        integer
                        unit="px"
                        onChange={(v) =>
                          patchDraft(selectedUnit, {
                            unitSizePx: Math.min(
                              MAX_SPA_UNIT_SIZE_PX,
                              Math.max(MIN_SPA_UNIT_SIZE_PX, v)
                            ),
                          })
                        }
                        onRevert={() =>
                          patchDraft(selectedUnit, { unitSizePx: selectedUnit.unitSizePx })
                        }
                        extraAction={
                          <button
                            type="button"
                            onClick={() => setSizeModalUnitClass(selectedUnit.unitClass)}
                            title="Open 1:1 Map Scale Preview"
                            className="h-5 px-1.5 inline-flex items-center gap-1 border border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/25 font-mono text-[9px] text-cyan-200 cursor-pointer"
                          >
                            <Maximize2 className="size-2.5" />
                            <span>Map</span>
                          </button>
                        }
                      />
                    </SubsystemCard>

                    <SubsystemCard
                      title="Autonomous AI & Role Flags"
                      subtitle="Doctrine & Fleet Index"
                      accentClass="bg-amber-400"
                    >
                      <StatGenericBox
                        fieldId="units.aiBehavior"
                        label="AI Behavior Protocol"
                        labelClassName="text-amber-300"
                        isDirty={activeDraft.aiBehavior !== selectedUnit.aiBehavior}
                        onRevert={() =>
                          patchDraft(selectedUnit, { aiBehavior: selectedUnit.aiBehavior })
                        }
                      >
                        <SharpUnitSelect
                          value={activeDraft.aiBehavior}
                          options={aiBehaviorOptions}
                          onValueChange={(val) => patchDraft(selectedUnit, { aiBehavior: val })}
                          ariaLabel={`${activeDraft.displayName} AI Behavior`}
                          triggerClassName="border-amber-400/35 text-amber-100"
                        />
                        <p className="font-mono text-[10px] text-slate-400 leading-relaxed pt-0.5">
                          {activeAiMeta?.summary ||
                            "Space Pirate's Arena autonomous combat & movement protocol."}
                        </p>
                      </StatGenericBox>

                      <StatGenericBox
                        fieldId="units.compatibleDoctrines"
                        label="Compatible Squad Doctrines"
                        labelClassName="text-cyan-300"
                        isDirty={
                          JSON.stringify(activeDraft.compatibleDoctrines ?? []) !==
                          JSON.stringify(selectedUnit.compatibleDoctrines ?? [])
                        }
                        onRevert={() =>
                          patchDraft(selectedUnit, {
                            compatibleDoctrines: [...(selectedUnit.compatibleDoctrines ?? [])],
                          })
                        }
                      >
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
                          {SPA_SQUAD_DOCTRINES.map((doc) => {
                            const current = activeDraft.compatibleDoctrines ?? [];
                            const active = current.includes(doc.value);
                            return (
                              <button
                                key={doc.value}
                                type="button"
                                disabled={selectedUnit.isBase}
                                title={doc.summary}
                                onClick={() => {
                                  const next: SPASquadDoctrine[] = active
                                    ? current.filter((d) => d !== doc.value)
                                    : [...current, doc.value];
                                  patchDraft(selectedUnit, { compatibleDoctrines: next });
                                }}
                                className={cn(
                                  'inline-flex items-center gap-1.5 px-2 py-1 border font-mono text-[10px] uppercase transition-colors disabled:opacity-40',
                                  active
                                    ? 'bg-cyan-500/15 border-cyan-400/70 text-cyan-100'
                                    : 'bg-slate-950/60 border-slate-700/70 text-slate-400 hover:border-slate-500'
                                )}
                              >
                                <span
                                  className="size-1.5 shrink-0"
                                  style={{ backgroundColor: doc.dotColor }}
                                />
                                <span>{doc.label}</span>
                              </button>
                            );
                          })}
                        </div>
                      </StatGenericBox>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <StatSwitchField
                          fieldId="units.isHarvester"
                          label="Harvester"
                          labelClassName="text-emerald-300"
                          checked={activeDraft.isHarvester}
                          savedChecked={selectedUnit.isHarvester}
                          disabled={selectedUnit.isBase}
                          onCheckedChange={(checked) =>
                            patchDraft(selectedUnit, { isHarvester: checked })
                          }
                          onRevert={() =>
                            patchDraft(selectedUnit, { isHarvester: selectedUnit.isHarvester })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.isCommandShip"
                          label="Command Ship"
                          labelClassName="text-amber-300"
                          checked={activeDraft.isCommandShip}
                          savedChecked={selectedUnit.isCommandShip}
                          onCheckedChange={(checked) =>
                            patchDraft(selectedUnit, { isCommandShip: checked })
                          }
                          onRevert={() =>
                            patchDraft(selectedUnit, { isCommandShip: selectedUnit.isCommandShip })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.unifiedVitals"
                          label="Unified Vitals"
                          labelClassName="text-sky-300"
                          checked={activeDraft.unifiedVitals}
                          savedChecked={selectedUnit.unifiedVitals}
                          disabled={isStationaryBase(selectedUnit)}
                          onCheckedChange={(checked) =>
                            patchDraft(selectedUnit, { unifiedVitals: checked })
                          }
                          onRevert={() =>
                            patchDraft(selectedUnit, { unifiedVitals: selectedUnit.unifiedVitals })
                          }
                        />
                      </div>

                      {/* Live Combat Profile Index */}
                      <div className="mt-1 p-3 bg-[#040814]/90 border border-white/[0.08] flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-300">
                            Live Combat Profile Index
                          </span>
                          <span className="font-mono text-[9px] text-slate-500">
                            Relative to active roster
                          </span>
                        </div>
                        {(
                          [
                            {
                              label: 'Firepower',
                              pct: Math.min(
                                100,
                                Math.round((activeMetrics.burstDps / fleetBenchmarks.maxDps) * 100)
                              ),
                              readout: `${Math.round(activeMetrics.burstDps)} DPS`,
                              barCls: 'bg-amber-400',
                              txtCls: 'text-amber-300',
                            },
                            {
                              label: 'Survivability',
                              pct: isStationaryBase(activeDraft)
                                ? 0
                                : Math.min(
                                    100,
                                    Math.round((activeMetrics.ehp / fleetBenchmarks.maxEhp) * 100)
                                  ),
                              readout: isStationaryBase(activeDraft)
                                ? 'BANK HP'
                                : `${activeMetrics.ehp} EHP`,
                              barCls: 'bg-emerald-400',
                              txtCls: 'text-emerald-300',
                            },
                            {
                              label: 'Mobility',
                              pct: Math.min(
                                100,
                                Math.round(
                                  (activeMetrics.mobilityScore / fleetBenchmarks.maxMob) * 100
                                )
                              ),
                              readout: isStationaryBase(activeDraft)
                                ? 'STATIC'
                                : `Spd ${formatNumberCompact(activeDraft.speed, 1)}`,
                              barCls: 'bg-sky-400',
                              txtCls: 'text-sky-300',
                            },
                            {
                              label: 'Sensors',
                              pct: Math.min(
                                100,
                                Math.round(
                                  (activeMetrics.sensorScore / fleetBenchmarks.maxSns) * 100
                                )
                              ),
                              readout: `${Math.round(
                                Math.max(activeMetrics.visionRange, activeMetrics.sensorRange)
                              )}px`,
                              barCls: 'bg-violet-400',
                              txtCls: 'text-violet-300',
                            },
                          ] as const
                        ).map((row) => (
                          <div key={row.label} className="flex flex-col gap-1">
                            <div className="flex items-center justify-between font-mono text-[10px]">
                              <span className="text-slate-400 uppercase">{row.label}</span>
                              <span className={cn('tabular-nums font-semibold', row.txtCls)}>
                                {row.readout} ({row.pct}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-white/[0.07] overflow-hidden">
                              <div
                                className={cn('h-full transition-all duration-150', row.barCls)}
                                style={{ width: `${row.pct}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </SubsystemCard>
                  </>
                )}

                {/* TAB 2: VITALS & ARMOR */}
                {activeSubTab === 'vitals' && isStationaryBase(activeDraft) && (
                  <SubsystemCard
                    title="Bank-Health Anchor (Configured Per Game Mode)"
                    subtitle="Migrations 022–024 · Resource-Driven Base Vitals"
                    accentClass="bg-amber-400"
                    fullWidth
                  >
                    <div className="flex flex-col gap-3 p-1 font-mono text-xs text-slate-300 leading-relaxed">
                      <p>
                        Stationary Command Bases do not use static shield, hull, regen, or armor
                        pools. At match start the server sets the base&apos;s health strictly to the
                        commander&apos;s held bank balance (<strong className="text-cyan-300">Start $</strong>{' '}
                        / <strong className="text-emerald-300">Victory Goal $</strong>).
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Configure starting bank balance, victory goal, base-raid drop thresholds
                        (<code className="text-slate-200">Raid Dmg/Drop</code>,{' '}
                        <code className="text-slate-200">Raid Cargo $</code>,{' '}
                        <code className="text-slate-200">Cargo Box Color</code>), and point-defense
                        gating per mode in <strong className="text-amber-300">Game Modes</strong>.
                        Point-defense turret damage, cooldown, and range remain editable in the{' '}
                        <strong className="text-slate-200">Weapons</strong> tab.
                      </p>
                      {onOpenGameModes && (
                        <div>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={onOpenGameModes}
                            className="bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/50 text-amber-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                          >
                            Open Game Modes →
                          </Button>
                        </div>
                      )}
                    </div>
                  </SubsystemCard>
                )}
                {activeSubTab === 'vitals' && !isStationaryBase(activeDraft) && (
                  <>
                    <SubsystemCard
                      title="Core Vitals & Repair"
                      subtitle="Shields, Hull & Nanite Supply"
                      accentClass="bg-emerald-400"
                    >
                      <StatSliderField
                        fieldId="units.shieldBase"
                        label="Shield Pool"
                        labelClassName="text-cyan-300"
                        value={activeDraft.shieldBase}
                        savedValue={selectedUnit.shieldBase}
                        min={0}
                        max={5000}
                        step={10}
                        integer
                        onChange={(v) => patchDraft(selectedUnit, { shieldBase: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, { shieldBase: selectedUnit.shieldBase })
                        }
                      />
                      <StatSliderField
                        fieldId="units.hullBase"
                        label="Hull Integrity"
                        labelClassName="text-emerald-300"
                        value={activeDraft.hullBase}
                        savedValue={selectedUnit.hullBase}
                        min={1}
                        max={5000}
                        step={10}
                        integer
                        onChange={(v) => patchDraft(selectedUnit, { hullBase: Math.max(1, v) })}
                        onRevert={() =>
                          patchDraft(selectedUnit, { hullBase: selectedUnit.hullBase })
                        }
                      />
                      <StatSliderField
                        fieldId="units.shieldRegenRate"
                        label="Shield Regen Rate"
                        labelClassName="text-sky-300"
                        value={activeDraft.shieldRegenRate ?? 0}
                        savedValue={selectedUnit.shieldRegenRate ?? 0}
                        min={0}
                        max={200}
                        step={1}
                        unit="/s"
                        onChange={(v) => patchDraft(selectedUnit, { shieldRegenRate: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, {
                            shieldRegenRate: selectedUnit.shieldRegenRate,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.shieldRegenDelaySec"
                        label="Shield Regen Delay"
                        labelClassName="text-sky-300"
                        value={activeDraft.shieldRegenDelaySec ?? 6}
                        savedValue={selectedUnit.shieldRegenDelaySec ?? 6}
                        min={0}
                        max={30}
                        step={0.5}
                        unit="s"
                        onChange={(v) => patchDraft(selectedUnit, { shieldRegenDelaySec: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, {
                            shieldRegenDelaySec: selectedUnit.shieldRegenDelaySec,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.healRatePerSec"
                        label="Repair Beam Rate"
                        labelClassName="text-emerald-300"
                        value={activeDraft.healRatePerSec ?? 0}
                        savedValue={selectedUnit.healRatePerSec ?? 0}
                        min={0}
                        max={300}
                        step={5}
                        unit="/s"
                        onChange={(v) => patchDraft(selectedUnit, { healRatePerSec: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, { healRatePerSec: selectedUnit.healRatePerSec })
                        }
                      />
                      <StatSliderField
                        fieldId="units.maxHealSupply"
                        label="Max Heal Supply"
                        labelClassName="text-emerald-300"
                        value={activeDraft.maxHealSupply ?? 0}
                        savedValue={selectedUnit.maxHealSupply ?? 0}
                        min={0}
                        max={3000}
                        step={50}
                        integer
                        allowUnlimited
                        unlimitedResetValue={600}
                        onChange={(v) => patchDraft(selectedUnit, { maxHealSupply: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, { maxHealSupply: selectedUnit.maxHealSupply })
                        }
                      />
                    </SubsystemCard>

                    <SubsystemCard
                      title="Armor & Directional Quadrants"
                      subtitle="Mitigation, Plating & Facing"
                      accentClass="bg-cyan-400"
                    >
                      <StatSliderField
                        fieldId="units.ext.armorMitigation"
                        label="Armor Mitigation"
                        labelClassName="text-cyan-300"
                        value={activeExt.armorMitigation}
                        savedValue={savedExt.armorMitigation}
                        min={0}
                        max={0.95}
                        step={0.01}
                        isPercent
                        unit="%"
                        onChange={(v) => patchExtDraft(selectedUnit, { armorMitigation: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, { armorMitigation: savedExt.armorMitigation })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.armorHardnessRating"
                        label="Armor Hardness Rating"
                        value={activeExt.armorHardnessRating}
                        savedValue={savedExt.armorHardnessRating}
                        min={0}
                        max={100}
                        step={0.5}
                        onChange={(v) => patchExtDraft(selectedUnit, { armorHardnessRating: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            armorHardnessRating: savedExt.armorHardnessRating,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.ablativePlatingDurability"
                        label="Ablative Plating Durability"
                        value={activeExt.ablativePlatingDurability}
                        savedValue={savedExt.ablativePlatingDurability}
                        min={0}
                        max={2000}
                        step={10}
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, { ablativePlatingDurability: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            ablativePlatingDurability: savedExt.ablativePlatingDurability,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.directionalShieldArc"
                        label="Directional Shield Arc"
                        value={activeExt.directionalShieldArc}
                        savedValue={savedExt.directionalShieldArc}
                        min={0}
                        max={360}
                        step={15}
                        integer
                        unit="°"
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, {
                            directionalShieldArc: Math.min(360, Math.max(0, v)),
                          })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            directionalShieldArc: savedExt.directionalShieldArc,
                          })
                        }
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        <StatSwitchField
                          fieldId="units.ext.quadrantShieldingEnabled"
                          label="Quadrant Shielding"
                          checked={activeExt.quadrantShieldingEnabled}
                          savedChecked={savedExt.quadrantShieldingEnabled}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { quadrantShieldingEnabled: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              quadrantShieldingEnabled: savedExt.quadrantShieldingEnabled,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.quadrantShieldPoolsEnabled"
                          label="Quadrant Shield Pools"
                          checked={activeExt.quadrantShieldPoolsEnabled}
                          savedChecked={savedExt.quadrantShieldPoolsEnabled}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { quadrantShieldPoolsEnabled: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              quadrantShieldPoolsEnabled: savedExt.quadrantShieldPoolsEnabled,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.quadrantHullPoolsEnabled"
                          label="Quadrant Hull Pools"
                          checked={activeExt.quadrantHullPoolsEnabled}
                          savedChecked={savedExt.quadrantHullPoolsEnabled}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { quadrantHullPoolsEnabled: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              quadrantHullPoolsEnabled: savedExt.quadrantHullPoolsEnabled,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.asymmetricVulnerabilityEnabled"
                          label="Asymmetric Vulnerability"
                          checked={activeExt.asymmetricVulnerabilityEnabled}
                          savedChecked={savedExt.asymmetricVulnerabilityEnabled}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { asymmetricVulnerabilityEnabled: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              asymmetricVulnerabilityEnabled:
                                savedExt.asymmetricVulnerabilityEnabled,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.rearHullBoostScalingEnabled"
                          label="Rear Hull Boost Scale"
                          checked={activeExt.rearHullBoostScalingEnabled}
                          savedChecked={savedExt.rearHullBoostScalingEnabled}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { rearHullBoostScalingEnabled: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              rearHullBoostScalingEnabled: savedExt.rearHullBoostScalingEnabled,
                            })
                          }
                        />
                      </div>
                    </SubsystemCard>

                    <SubsystemCard
                      title="Subsystem Vulnerability Profile (JSONB)"
                      subtitle="extended_stats.subsystem_vulnerability_mask"
                      accentClass="bg-slate-400"
                      fullWidth
                    >
                      <StatJsonField
                        fieldId="units.ext.subsystemVulnerabilityMask"
                        label="Subsystem Vulnerability Mask"
                        unitKey={selectedUnit.unitClass}
                        value={activeExt.subsystemVulnerabilityMask}
                        savedValue={savedExt.subsystemVulnerabilityMask}
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, { subsystemVulnerabilityMask: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            subsystemVulnerabilityMask: savedExt.subsystemVulnerabilityMask,
                          })
                        }
                      />
                    </SubsystemCard>
                  </>
                )}

                {/* TAB 3: WEAPONS & THERMAL */}
                {activeSubTab === 'weapons' && (
                  <>
                    <SubsystemCard
                      title="Primary Armament"
                      subtitle="Core Weapon Profile"
                      accentClass="bg-amber-400"
                    >
                      <StatSwitchField
                        fieldId="units.canFire"
                        label={activeDraft.canFire ? 'Can Fire: Armed' : 'Can Fire: Unarmed'}
                        labelClassName={activeDraft.canFire ? 'text-amber-300' : 'text-slate-400'}
                        checked={activeDraft.canFire}
                        savedChecked={selectedUnit.canFire}
                        onCheckedChange={(nextFire) =>
                          patchDraft(selectedUnit, {
                            canFire: nextFire,
                            projType: nextFire
                              ? activeDraft.projType && activeDraft.projType !== 'none'
                                ? activeDraft.projType
                                : 'laser'
                              : 'none',
                          })
                        }
                        onRevert={() =>
                          patchDraft(selectedUnit, {
                            canFire: selectedUnit.canFire,
                            projType: selectedUnit.projType,
                          })
                        }
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <StatGenericBox
                          fieldId="units.projType"
                          label="Projectile Archetype"
                          labelClassName="text-sky-300"
                          isDirty={activeDraft.projType !== selectedUnit.projType}
                          onRevert={() =>
                            patchDraft(selectedUnit, { projType: selectedUnit.projType })
                          }
                        >
                          <SharpUnitSelect
                            value={activeDraft.projType || 'none'}
                            options={PROJ_TYPE_OPTIONS}
                            disabled={!activeDraft.canFire}
                            ariaLabel={`${activeDraft.displayName} Projectile Type`}
                            onValueChange={(val) => {
                              const patch: Partial<SPAUnitConfig> = {
                                projType: val,
                                canFire: val !== 'none',
                              };
                              if (val === 'cryo') {
                                if (activeDraft.cryoRadius <= 0) patch.cryoRadius = 90;
                                if (activeDraft.cryoDurationSeconds <= 0)
                                  patch.cryoDurationSeconds = 5.5;
                                if (activeDraft.cryoSlowFactor <= 0) patch.cryoSlowFactor = 0.45;
                              }
                              patchDraft(selectedUnit, patch);
                            }}
                            triggerClassName="border-sky-400/35 text-sky-100"
                          />
                        </StatGenericBox>

                        <StatGenericBox
                          fieldId="units.ext.weaponPayloadType"
                          label="Weapon Payload"
                          labelClassName="text-amber-300"
                          isDirty={activeExt.weaponPayloadType !== savedExt.weaponPayloadType}
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              weaponPayloadType: savedExt.weaponPayloadType,
                            })
                          }
                        >
                          <SharpUnitSelect
                            value={activeExt.weaponPayloadType || 'kinetic_laser'}
                            options={PAYLOAD_TYPE_OPTIONS}
                            ariaLabel={`${activeDraft.displayName} Weapon Payload Type`}
                            onValueChange={(val) =>
                              patchExtDraft(selectedUnit, { weaponPayloadType: val })
                            }
                            triggerClassName="border-amber-400/35 text-amber-100"
                          />
                        </StatGenericBox>
                      </div>

                      <StatSliderField
                        fieldId="units.damagePerShot"
                        label="Damage Per Shot"
                        labelClassName="text-amber-300"
                        value={activeDraft.damagePerShot}
                        savedValue={selectedUnit.damagePerShot}
                        min={0}
                        max={500}
                        step={1}
                        disabled={!activeDraft.canFire}
                        onChange={(v) => patchDraft(selectedUnit, { damagePerShot: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, { damagePerShot: selectedUnit.damagePerShot })
                        }
                      />
                      <StatSliderField
                        fieldId="units.maxCooldown"
                        label="Fire Cooldown (60Hz ticks)"
                        value={activeDraft.maxCooldown}
                        savedValue={selectedUnit.maxCooldown}
                        min={1}
                        max={300}
                        step={1}
                        integer
                        unit="t"
                        disabled={!activeDraft.canFire}
                        onChange={(v) =>
                          patchDraft(selectedUnit, { maxCooldown: Math.max(1, v) })
                        }
                        onRevert={() =>
                          patchDraft(selectedUnit, { maxCooldown: selectedUnit.maxCooldown })
                        }
                      />
                      <StatSliderField
                        fieldId="units.projectileSpeed"
                        label="Projectile Velocity"
                        value={activeDraft.projectileSpeed}
                        savedValue={selectedUnit.projectileSpeed}
                        min={1}
                        max={100}
                        step={1}
                        disabled={!activeDraft.canFire}
                        onChange={(v) =>
                          patchDraft(selectedUnit, { projectileSpeed: Math.max(1, v) })
                        }
                        onRevert={() =>
                          patchDraft(selectedUnit, {
                            projectileSpeed: selectedUnit.projectileSpeed,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.projectileRange"
                        label="Projectile Range"
                        value={activeDraft.projectileRange}
                        savedValue={selectedUnit.projectileRange}
                        min={100}
                        max={2000}
                        step={20}
                        integer
                        unit="px"
                        disabled={!activeDraft.canFire}
                        onChange={(v) => patchDraft(selectedUnit, { projectileRange: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, {
                            projectileRange: selectedUnit.projectileRange,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.optimalRange"
                        label="Optimal Engagement Range"
                        value={activeDraft.optimalRange}
                        savedValue={selectedUnit.optimalRange}
                        min={50}
                        max={2000}
                        step={20}
                        integer
                        unit="px"
                        disabled={!activeDraft.canFire}
                        onChange={(v) => patchDraft(selectedUnit, { optimalRange: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, { optimalRange: selectedUnit.optimalRange })
                        }
                      />
                      <StatSliderField
                        fieldId="units.maxAmmo"
                        label="Max Ammunition"
                        value={activeDraft.maxAmmo}
                        savedValue={selectedUnit.maxAmmo}
                        min={0}
                        max={500}
                        step={1}
                        integer
                        allowUnlimited
                        unlimitedResetValue={30}
                        onChange={(v) => patchDraft(selectedUnit, { maxAmmo: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, { maxAmmo: selectedUnit.maxAmmo })
                        }
                      />

                      {/* Conditional Cryo AoE Block */}
                      {activeDraft.canFire && activeDraft.projType === 'cryo' && (
                        <div className="pt-2 mt-1 border-t border-cyan-400/25 flex flex-col gap-2">
                          <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
                            Cryo AoE Disruption Payload
                          </span>
                          <StatSliderField
                            fieldId="units.cryoRadius"
                            label="Cryo Blast Radius"
                            labelClassName="text-cyan-300"
                            value={activeDraft.cryoRadius}
                            savedValue={selectedUnit.cryoRadius}
                            min={10}
                            max={400}
                            step={5}
                            integer
                            unit="px"
                            onChange={(v) => patchDraft(selectedUnit, { cryoRadius: v })}
                            onRevert={() =>
                              patchDraft(selectedUnit, { cryoRadius: selectedUnit.cryoRadius })
                            }
                          />
                          <StatSliderField
                            fieldId="units.cryoDurationSeconds"
                            label="Cryo Duration"
                            labelClassName="text-cyan-300"
                            value={activeDraft.cryoDurationSeconds}
                            savedValue={selectedUnit.cryoDurationSeconds}
                            min={0.5}
                            max={30}
                            step={0.5}
                            unit="s"
                            onChange={(v) => patchDraft(selectedUnit, { cryoDurationSeconds: v })}
                            onRevert={() =>
                              patchDraft(selectedUnit, {
                                cryoDurationSeconds: selectedUnit.cryoDurationSeconds,
                              })
                            }
                          />
                          <StatSliderField
                            fieldId="units.cryoSlowFactor"
                            label="Cryo Slow Factor"
                            labelClassName="text-cyan-300"
                            value={activeDraft.cryoSlowFactor}
                            savedValue={selectedUnit.cryoSlowFactor}
                            min={0.1}
                            max={0.95}
                            step={0.05}
                            isPercent
                            unit="%"
                            onChange={(v) => patchDraft(selectedUnit, { cryoSlowFactor: v })}
                            onRevert={() =>
                              patchDraft(selectedUnit, {
                                cryoSlowFactor: selectedUnit.cryoSlowFactor,
                              })
                            }
                          />
                        </div>
                      )}
                    </SubsystemCard>

                    <div className="flex flex-col gap-4">
                      <SubsystemCard
                        title="Ballistics & Penetration"
                        subtitle="Ordnance, Tracking & Interlocks"
                        accentClass="bg-orange-400"
                      >
                        <StatSliderField
                          fieldId="units.ext.shieldPenetrationFactor"
                          label="Shield Penetration"
                          labelClassName="text-cyan-300"
                          value={activeExt.shieldPenetrationFactor}
                          savedValue={savedExt.shieldPenetrationFactor}
                          min={0}
                          max={1}
                          step={0.05}
                          isPercent
                          unit="%"
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { shieldPenetrationFactor: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              shieldPenetrationFactor: savedExt.shieldPenetrationFactor,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.maxRange"
                          label="Extended Max Range"
                          value={activeExt.maxRange}
                          savedValue={savedExt.maxRange}
                          min={0}
                          max={2400}
                          step={20}
                          integer
                          unit="px"
                          onChange={(v) => patchExtDraft(selectedUnit, { maxRange: v })}
                          onRevert={() =>
                            patchExtDraft(selectedUnit, { maxRange: savedExt.maxRange })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.engagementRangeCap"
                          label="Engagement Range Cap"
                          value={activeExt.engagementRangeCap}
                          savedValue={savedExt.engagementRangeCap}
                          min={0}
                          max={2400}
                          step={20}
                          integer
                          unit="px"
                          onChange={(v) => patchExtDraft(selectedUnit, { engagementRangeCap: v })}
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              engagementRangeCap: savedExt.engagementRangeCap,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.initialOrdnanceCapacity"
                          label="Initial Ordnance Capacity"
                          value={activeExt.initialOrdnanceCapacity}
                          savedValue={savedExt.initialOrdnanceCapacity}
                          min={0}
                          max={500}
                          step={1}
                          integer
                          allowUnlimited
                          unlimitedResetValue={20}
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { initialOrdnanceCapacity: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              initialOrdnanceCapacity: savedExt.initialOrdnanceCapacity,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.turretTraverseSpeed"
                          label="Turret Traverse Speed"
                          value={activeExt.turretTraverseSpeed}
                          savedValue={savedExt.turretTraverseSpeed}
                          min={0}
                          max={180}
                          step={1}
                          unit="°/s"
                          onChange={(v) => patchExtDraft(selectedUnit, { turretTraverseSpeed: v })}
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              turretTraverseSpeed: savedExt.turretTraverseSpeed,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.weaponDispersionBloom"
                          label="Weapon Dispersion Bloom"
                          value={activeExt.weaponDispersionBloom}
                          savedValue={savedExt.weaponDispersionBloom}
                          min={0}
                          max={5}
                          step={0.05}
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { weaponDispersionBloom: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              weaponDispersionBloom: savedExt.weaponDispersionBloom,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.projectileTrackingCapability"
                          label="Projectile Tracking"
                          value={activeExt.projectileTrackingCapability}
                          savedValue={savedExt.projectileTrackingCapability}
                          min={0}
                          max={5}
                          step={0.05}
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { projectileTrackingCapability: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              projectileTrackingCapability: savedExt.projectileTrackingCapability,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.frontQuadrantWeaponInterlock"
                          label="Front Quadrant Weapon Interlock"
                          checked={activeExt.frontQuadrantWeaponInterlock}
                          savedChecked={savedExt.frontQuadrantWeaponInterlock}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { frontQuadrantWeaponInterlock: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              frontQuadrantWeaponInterlock: savedExt.frontQuadrantWeaponInterlock,
                            })
                          }
                        />
                      </SubsystemCard>

                      <SubsystemCard
                        title="Thermal & Power Grid"
                        subtitle="Heat Cycle, Burst & Reactor Load"
                        accentClass="bg-rose-400"
                      >
                        <StatSliderField
                          fieldId="units.ext.sustainedFireLimitSeconds"
                          label="Sustained Fire Limit"
                          value={activeExt.sustainedFireLimitSeconds}
                          savedValue={savedExt.sustainedFireLimitSeconds}
                          min={0}
                          max={60}
                          step={0.5}
                          unit="s"
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { sustainedFireLimitSeconds: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              sustainedFireLimitSeconds: savedExt.sustainedFireLimitSeconds,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.barrelCoolingDurationSeconds"
                          label="Barrel Cooling Duration"
                          value={activeExt.barrelCoolingDurationSeconds}
                          savedValue={savedExt.barrelCoolingDurationSeconds}
                          min={0}
                          max={30}
                          step={0.5}
                          unit="s"
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { barrelCoolingDurationSeconds: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              barrelCoolingDurationSeconds: savedExt.barrelCoolingDurationSeconds,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.burstSalvoCooldown"
                          label="Burst Salvo Cooldown"
                          value={activeExt.burstSalvoCooldown}
                          savedValue={savedExt.burstSalvoCooldown}
                          min={0}
                          max={120}
                          step={1}
                          unit="t"
                          onChange={(v) => patchExtDraft(selectedUnit, { burstSalvoCooldown: v })}
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              burstSalvoCooldown: savedExt.burstSalvoCooldown,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.beamRaycastDuration"
                          label="Beam Raycast Duration"
                          value={activeExt.beamRaycastDuration}
                          savedValue={savedExt.beamRaycastDuration}
                          min={0}
                          max={10}
                          step={0.1}
                          unit="s"
                          onChange={(v) => patchExtDraft(selectedUnit, { beamRaycastDuration: v })}
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              beamRaycastDuration: savedExt.beamRaycastDuration,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.maxThermalCapacity"
                          label="Max Thermal Capacity"
                          value={activeExt.maxThermalCapacity}
                          savedValue={savedExt.maxThermalCapacity}
                          min={0}
                          max={1000}
                          step={10}
                          onChange={(v) => patchExtDraft(selectedUnit, { maxThermalCapacity: v })}
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              maxThermalCapacity: savedExt.maxThermalCapacity,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.thermalDissipationRate"
                          label="Thermal Dissipation Rate"
                          value={activeExt.thermalDissipationRate}
                          savedValue={savedExt.thermalDissipationRate}
                          min={0}
                          max={200}
                          step={1}
                          unit="/s"
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { thermalDissipationRate: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              thermalDissipationRate: savedExt.thermalDissipationRate,
                            })
                          }
                        />
                        <StatSliderField
                          fieldId="units.ext.powerGridAllocationWeight"
                          label="Power Grid Allocation Weight"
                          value={activeExt.powerGridAllocationWeight}
                          savedValue={savedExt.powerGridAllocationWeight}
                          min={0}
                          max={10}
                          step={0.05}
                          unit="W"
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { powerGridAllocationWeight: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              powerGridAllocationWeight: savedExt.powerGridAllocationWeight,
                            })
                          }
                        />
                      </SubsystemCard>
                    </div>

                    <SubsystemCard
                      title="Weapon Payload Configuration (JSONB)"
                      subtitle="extended_stats.payload_config"
                      accentClass="bg-amber-400"
                      fullWidth
                    >
                      <StatJsonField
                        fieldId="units.ext.payloadConfig"
                        label="Payload Config"
                        unitKey={selectedUnit.unitClass}
                        value={activeExt.payloadConfig}
                        savedValue={savedExt.payloadConfig}
                        onChange={(v) => patchExtDraft(selectedUnit, { payloadConfig: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, { payloadConfig: savedExt.payloadConfig })
                        }
                      />
                    </SubsystemCard>
                  </>
                )}

                {/* TAB 4: FLIGHT & HANDLING */}
                {activeSubTab === 'flight' && (
                  <>
                    <SubsystemCard
                      title="Primary Kinematics"
                      subtitle="Linear & Rotational Envelope"
                      accentClass="bg-sky-400"
                    >
                      {!selectedUnit.isBase && (
                        <StatSliderField
                          fieldId="units.speed"
                          label="Max Cruise Speed"
                          labelClassName="text-sky-300"
                          value={activeDraft.speed}
                          savedValue={selectedUnit.speed}
                          min={0}
                          max={12}
                          step={0.1}
                          onChange={(v) => patchDraft(selectedUnit, { speed: v })}
                          onRevert={() =>
                            patchDraft(selectedUnit, { speed: selectedUnit.speed })
                          }
                        />
                      )}
                      <StatSliderField
                        fieldId="units.turnRate"
                        label="Turn Rate (rad/tick)"
                        value={activeDraft.turnRate}
                        savedValue={selectedUnit.turnRate}
                        min={0.01}
                        max={0.8}
                        step={0.01}
                        onChange={(v) =>
                          patchDraft(selectedUnit, { turnRate: Math.max(0.01, v) })
                        }
                        onRevert={() =>
                          patchDraft(selectedUnit, { turnRate: selectedUnit.turnRate })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.strafingSpeed"
                        label="Strafing Speed"
                        value={activeExt.strafingSpeed}
                        savedValue={savedExt.strafingSpeed}
                        min={0}
                        max={10}
                        step={0.05}
                        onChange={(v) => patchExtDraft(selectedUnit, { strafingSpeed: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, { strafingSpeed: savedExt.strafingSpeed })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.angularVelocity"
                        label="Angular Velocity"
                        value={activeExt.angularVelocity}
                        savedValue={savedExt.angularVelocity}
                        min={0}
                        max={180}
                        step={1}
                        unit="°/s"
                        onChange={(v) => patchExtDraft(selectedUnit, { angularVelocity: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            angularVelocity: savedExt.angularVelocity,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.accelerationCurve"
                        label="Acceleration Curve"
                        value={activeExt.accelerationCurve}
                        savedValue={savedExt.accelerationCurve}
                        min={0}
                        max={10}
                        step={0.05}
                        onChange={(v) => patchExtDraft(selectedUnit, { accelerationCurve: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            accelerationCurve: savedExt.accelerationCurve,
                          })
                        }
                      />
                    </SubsystemCard>

                    <SubsystemCard
                      title="Thrusters & Drift Physics"
                      subtitle="RCS, Braking & Damping"
                      accentClass="bg-cyan-400"
                    >
                      <StatSliderField
                        fieldId="units.ext.lateralThrustPower"
                        label="Lateral Thrust Power"
                        value={activeExt.lateralThrustPower}
                        savedValue={savedExt.lateralThrustPower}
                        min={0}
                        max={10}
                        step={0.05}
                        onChange={(v) => patchExtDraft(selectedUnit, { lateralThrustPower: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            lateralThrustPower: savedExt.lateralThrustPower,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.reverseThrustPower"
                        label="Reverse Thrust Power"
                        value={activeExt.reverseThrustPower}
                        savedValue={savedExt.reverseThrustPower}
                        min={0}
                        max={10}
                        step={0.05}
                        onChange={(v) => patchExtDraft(selectedUnit, { reverseThrustPower: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            reverseThrustPower: savedExt.reverseThrustPower,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.brakingThrustPower"
                        label="Braking Thrust Power"
                        value={activeExt.brakingThrustPower}
                        savedValue={savedExt.brakingThrustPower}
                        min={0}
                        max={15}
                        step={0.1}
                        onChange={(v) => patchExtDraft(selectedUnit, { brakingThrustPower: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            brakingThrustPower: savedExt.brakingThrustPower,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.driftCoefficient"
                        label="Drift Coefficient"
                        value={activeExt.driftCoefficient}
                        savedValue={savedExt.driftCoefficient}
                        min={0}
                        max={1}
                        step={0.05}
                        isPercent
                        unit="%"
                        onChange={(v) => patchExtDraft(selectedUnit, { driftCoefficient: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            driftCoefficient: savedExt.driftCoefficient,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.inertialDamping"
                        label="Inertial Damping"
                        value={activeExt.inertialDamping}
                        savedValue={savedExt.inertialDamping}
                        min={0}
                        max={10}
                        step={0.05}
                        onChange={(v) => patchExtDraft(selectedUnit, { inertialDamping: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            inertialDamping: savedExt.inertialDamping,
                          })
                        }
                      />
                      <StatSwitchField
                        fieldId="units.ext.aftQuadrantPropulsionPenalty"
                        label="Aft Quadrant Propulsion Penalty"
                        checked={activeExt.aftQuadrantPropulsionPenalty}
                        savedChecked={savedExt.aftQuadrantPropulsionPenalty}
                        onCheckedChange={(v) =>
                          patchExtDraft(selectedUnit, { aftQuadrantPropulsionPenalty: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            aftQuadrantPropulsionPenalty: savedExt.aftQuadrantPropulsionPenalty,
                          })
                        }
                      />
                    </SubsystemCard>
                  </>
                )}

                {/* TAB 5: SENSORS & STEALTH */}
                {activeSubTab === 'sensors' && (
                  <>
                    <SubsystemCard
                      title="Detection & AI Ranges"
                      subtitle="Vision, Aggro & Cohesion"
                      accentClass="bg-violet-400"
                    >
                      <StatSliderField
                        fieldId="units.ext.visionRange"
                        label="Vision Range"
                        labelClassName="text-sky-300"
                        value={activeExt.visionRange}
                        savedValue={savedExt.visionRange}
                        min={0}
                        max={2500}
                        step={25}
                        integer
                        unit="px"
                        onChange={(v) => patchExtDraft(selectedUnit, { visionRange: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, { visionRange: savedExt.visionRange })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.sensorRange"
                        label="Sensor Range"
                        labelClassName="text-violet-300"
                        value={activeExt.sensorRange}
                        savedValue={savedExt.sensorRange}
                        min={0}
                        max={2500}
                        step={25}
                        integer
                        unit="px"
                        onChange={(v) => patchExtDraft(selectedUnit, { sensorRange: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, { sensorRange: savedExt.sensorRange })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.aggroRange"
                        label="Aggro Range"
                        value={activeExt.aggroRange}
                        savedValue={savedExt.aggroRange}
                        min={0}
                        max={2500}
                        step={25}
                        integer
                        unit="px"
                        onChange={(v) => patchExtDraft(selectedUnit, { aggroRange: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, { aggroRange: savedExt.aggroRange })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.squadCohesionLeashRange"
                        label="Squad Cohesion Leash"
                        value={activeExt.squadCohesionLeashRange}
                        savedValue={savedExt.squadCohesionLeashRange}
                        min={0}
                        max={2000}
                        step={25}
                        integer
                        unit="px"
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, { squadCohesionLeashRange: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            squadCohesionLeashRange: savedExt.squadCohesionLeashRange,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.aggroThreatWeight"
                        label="Aggro Threat Weight"
                        value={activeExt.aggroThreatWeight}
                        savedValue={savedExt.aggroThreatWeight}
                        min={0}
                        max={10}
                        step={0.1}
                        onChange={(v) => patchExtDraft(selectedUnit, { aggroThreatWeight: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            aggroThreatWeight: savedExt.aggroThreatWeight,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.retreatMoraleThreshold"
                        label="Retreat Morale Threshold"
                        value={activeExt.retreatMoraleThreshold}
                        savedValue={savedExt.retreatMoraleThreshold}
                        min={0}
                        max={1}
                        step={0.05}
                        isPercent
                        unit="%"
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, { retreatMoraleThreshold: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            retreatMoraleThreshold: savedExt.retreatMoraleThreshold,
                          })
                        }
                      />
                    </SubsystemCard>

                    <SubsystemCard
                      title="EW, Radar & Cloak"
                      subtitle="Signatures, Jamming & Stealth"
                      accentClass="bg-fuchsia-400"
                    >
                      <StatSliderField
                        fieldId="units.ext.radarCrossSection"
                        label="Radar Cross Section (RCS)"
                        value={activeExt.radarCrossSection}
                        savedValue={savedExt.radarCrossSection}
                        min={0}
                        max={10}
                        step={0.1}
                        onChange={(v) => patchExtDraft(selectedUnit, { radarCrossSection: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            radarCrossSection: savedExt.radarCrossSection,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.sensorResolutionTier"
                        label="Sensor Resolution Tier"
                        value={activeExt.sensorResolutionTier}
                        savedValue={savedExt.sensorResolutionTier}
                        min={0}
                        max={5}
                        step={1}
                        integer
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, {
                            sensorResolutionTier: Math.min(5, Math.max(0, v)),
                          })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            sensorResolutionTier: savedExt.sensorResolutionTier,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.jammingSusceptibility"
                        label="Jamming Susceptibility"
                        value={activeExt.jammingSusceptibility}
                        savedValue={savedExt.jammingSusceptibility}
                        min={0}
                        max={1}
                        step={0.05}
                        isPercent
                        unit="%"
                        onChange={(v) => patchExtDraft(selectedUnit, { jammingSusceptibility: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            jammingSusceptibility: savedExt.jammingSusceptibility,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.targetLockTime"
                        label="Target Lock Time"
                        value={activeExt.targetLockTime}
                        savedValue={savedExt.targetLockTime}
                        min={0}
                        max={10}
                        step={0.1}
                        unit="s"
                        onChange={(v) => patchExtDraft(selectedUnit, { targetLockTime: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, { targetLockTime: savedExt.targetLockTime })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.shieldGatedStealthThreshold"
                        label="Shield-Gated Stealth Threshold"
                        value={activeExt.shieldGatedStealthThreshold}
                        savedValue={savedExt.shieldGatedStealthThreshold}
                        min={0}
                        max={1}
                        step={0.05}
                        isPercent
                        unit="%"
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, { shieldGatedStealthThreshold: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            shieldGatedStealthThreshold: savedExt.shieldGatedStealthThreshold,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.stealthRecoveryDelaySeconds"
                        label="Stealth Recovery Delay"
                        value={activeExt.stealthRecoveryDelaySeconds}
                        savedValue={savedExt.stealthRecoveryDelaySeconds}
                        min={0}
                        max={30}
                        step={0.5}
                        unit="s"
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, { stealthRecoveryDelaySeconds: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            stealthRecoveryDelaySeconds: savedExt.stealthRecoveryDelaySeconds,
                          })
                        }
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        <StatSwitchField
                          fieldId="units.ext.radarImmunityActive"
                          label="Radar Immunity Active"
                          checked={activeExt.radarImmunityActive}
                          savedChecked={savedExt.radarImmunityActive}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { radarImmunityActive: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              radarImmunityActive: savedExt.radarImmunityActive,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.decloakOnActionFlag"
                          label="Decloak On Action"
                          checked={activeExt.decloakOnActionFlag}
                          savedChecked={savedExt.decloakOnActionFlag}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { decloakOnActionFlag: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              decloakOnActionFlag: savedExt.decloakOnActionFlag,
                            })
                          }
                        />
                      </div>
                    </SubsystemCard>
                  </>
                )}

                {/* TAB 6: LOGISTICS & BAYS */}
                {activeSubTab === 'logistics' && (
                  <>
                    <SubsystemCard
                      title="Harvesting, Aura & Special Systems"
                      subtitle="Cargo, Support & Exotic Modules"
                      accentClass="bg-teal-400"
                    >
                      <StatSliderField
                        fieldId="units.cargoCapacity"
                        label="Cargo Capacity"
                        labelClassName="text-emerald-300"
                        value={activeDraft.cargoCapacity}
                        savedValue={selectedUnit.cargoCapacity}
                        min={0}
                        max={2000}
                        step={10}
                        integer
                        onChange={(v) => patchDraft(selectedUnit, { cargoCapacity: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, { cargoCapacity: selectedUnit.cargoCapacity })
                        }
                      />
                      <StatSliderField
                        fieldId="units.harvestRatePerSec"
                        label="Harvest Rate"
                        labelClassName="text-emerald-300"
                        value={activeDraft.harvestRatePerSec}
                        savedValue={selectedUnit.harvestRatePerSec}
                        min={0}
                        max={250}
                        step={2}
                        integer
                        unit="/s"
                        onChange={(v) => patchDraft(selectedUnit, { harvestRatePerSec: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, {
                            harvestRatePerSec: selectedUnit.harvestRatePerSec,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.rallyAuraRadius"
                        label="Rally / Heal Aura Radius"
                        labelClassName="text-teal-300"
                        value={activeDraft.rallyAuraRadius}
                        savedValue={selectedUnit.rallyAuraRadius}
                        min={0}
                        max={600}
                        step={10}
                        integer
                        unit="px"
                        onChange={(v) => patchDraft(selectedUnit, { rallyAuraRadius: v })}
                        onRevert={() =>
                          patchDraft(selectedUnit, {
                            rallyAuraRadius: selectedUnit.rallyAuraRadius,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.resourceHarvestingType"
                        label="Resource Harvesting Type ID"
                        value={activeExt.resourceHarvestingType}
                        savedValue={savedExt.resourceHarvestingType}
                        min={0}
                        max={10}
                        step={1}
                        integer
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, { resourceHarvestingType: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            resourceHarvestingType: savedExt.resourceHarvestingType,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.gravitonVortexDuration"
                        label="Graviton Vortex Duration"
                        value={activeExt.gravitonVortexDuration}
                        savedValue={savedExt.gravitonVortexDuration}
                        min={0}
                        max={30}
                        step={0.5}
                        unit="s"
                        onChange={(v) =>
                          patchExtDraft(selectedUnit, { gravitonVortexDuration: v })
                        }
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            gravitonVortexDuration: savedExt.gravitonVortexDuration,
                          })
                        }
                      />
                      <StatSliderField
                        fieldId="units.ext.warpCanisterCapacity"
                        label="Warp Canister Capacity"
                        value={activeExt.warpCanisterCapacity}
                        savedValue={savedExt.warpCanisterCapacity}
                        min={0}
                        max={20}
                        step={1}
                        integer
                        onChange={(v) => patchExtDraft(selectedUnit, { warpCanisterCapacity: v })}
                        onRevert={() =>
                          patchExtDraft(selectedUnit, {
                            warpCanisterCapacity: savedExt.warpCanisterCapacity,
                          })
                        }
                      />
                    </SubsystemCard>

                    <SubsystemCard
                      title="Deployment, Bays & Flags"
                      subtitle="Prerequisites, Docking & Evacuation"
                      accentClass="bg-emerald-400"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                        <StatSwitchField
                          fieldId="units.ext.requiresReconTelemetry"
                          label="Req Recon Telemetry"
                          checked={activeExt.requiresReconTelemetry}
                          savedChecked={savedExt.requiresReconTelemetry}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { requiresReconTelemetry: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              requiresReconTelemetry: savedExt.requiresReconTelemetry,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.requiresAnchorDrone"
                          label="Req Anchor Drone"
                          checked={activeExt.requiresAnchorDrone}
                          savedChecked={savedExt.requiresAnchorDrone}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { requiresAnchorDrone: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              requiresAnchorDrone: savedExt.requiresAnchorDrone,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.requiresReconAnchor"
                          label="Req Recon Anchor"
                          checked={activeExt.requiresReconAnchor}
                          savedChecked={savedExt.requiresReconAnchor}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { requiresReconAnchor: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              requiresReconAnchor: savedExt.requiresReconAnchor,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.isStationaryAfterDeployment"
                          label="Stationary Post-Deploy"
                          checked={activeExt.isStationaryAfterDeployment}
                          savedChecked={savedExt.isStationaryAfterDeployment}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { isStationaryAfterDeployment: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              isStationaryAfterDeployment: savedExt.isStationaryAfterDeployment,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.isStationaryLandmarkBound"
                          label="Landmark Bound"
                          checked={activeExt.isStationaryLandmarkBound}
                          savedChecked={savedExt.isStationaryLandmarkBound}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { isStationaryLandmarkBound: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              isStationaryLandmarkBound: savedExt.isStationaryLandmarkBound,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.salvageableUponDestruction"
                          label="Salvageable Wreck"
                          checked={activeExt.salvageableUponDestruction}
                          savedChecked={savedExt.salvageableUponDestruction}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { salvageableUponDestruction: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              salvageableUponDestruction: savedExt.salvageableUponDestruction,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.portDockingBayStatus"
                          label="Port Docking Bay"
                          checked={activeExt.portDockingBayStatus}
                          savedChecked={savedExt.portDockingBayStatus}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { portDockingBayStatus: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              portDockingBayStatus: savedExt.portDockingBayStatus,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.starboardDeploymentBayStatus"
                          label="Starboard Deploy Bay"
                          checked={activeExt.starboardDeploymentBayStatus}
                          savedChecked={savedExt.starboardDeploymentBayStatus}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { starboardDeploymentBayStatus: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              starboardDeploymentBayStatus: savedExt.starboardDeploymentBayStatus,
                            })
                          }
                        />
                        <StatSwitchField
                          fieldId="units.ext.emergencyWarpEvacuationTarget"
                          label="Emergency Warp Evac"
                          checked={activeExt.emergencyWarpEvacuationTarget}
                          savedChecked={savedExt.emergencyWarpEvacuationTarget}
                          onCheckedChange={(v) =>
                            patchExtDraft(selectedUnit, { emergencyWarpEvacuationTarget: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              emergencyWarpEvacuationTarget:
                                savedExt.emergencyWarpEvacuationTarget,
                            })
                          }
                        />
                      </div>
                    </SubsystemCard>

                    <SubsystemCard
                      title="Repair & Wreckage Profiles (JSONB)"
                      subtitle="Resource Masks & Salvage Tables"
                      accentClass="bg-slate-400"
                      fullWidth
                    >
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <StatJsonField
                          fieldId="units.ext.repairResourceRequirementMask"
                          label="Repair Resource Requirement Mask"
                          unitKey={selectedUnit.unitClass}
                          value={activeExt.repairResourceRequirementMask}
                          savedValue={savedExt.repairResourceRequirementMask}
                          onChange={(v) =>
                            patchExtDraft(selectedUnit, { repairResourceRequirementMask: v })
                          }
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              repairResourceRequirementMask:
                                savedExt.repairResourceRequirementMask,
                            })
                          }
                        />
                        <StatJsonField
                          fieldId="units.ext.wreckageProfile"
                          label="Wreckage Profile"
                          unitKey={selectedUnit.unitClass}
                          value={activeExt.wreckageProfile}
                          savedValue={savedExt.wreckageProfile}
                          onChange={(v) => patchExtDraft(selectedUnit, { wreckageProfile: v })}
                          onRevert={() =>
                            patchExtDraft(selectedUnit, {
                              wreckageProfile: savedExt.wreckageProfile,
                            })
                          }
                        />
                      </div>
                    </SubsystemCard>
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Map Scale Ratio Modal */}
      <UnitSizeScaleModal
        open={Boolean(sizeModalUnitClass && units[sizeModalUnitClass])}
        unit={
          sizeModalUnitClass && units[sizeModalUnitClass]
            ? getDraft(units[sizeModalUnitClass])
            : null
        }
        allUnits={units}
        resources={resources}
        defaultArenaMapId={defaultArenaMapId}
        saving={Boolean(sizeModalUnitClass && busyKey === sizeModalUnitClass)}
        onClose={() => setSizeModalUnitClass(null)}
        onApply={(nextPx) => {
          if (!sizeModalUnitClass || !units[sizeModalUnitClass]) return;
          patchDraft(units[sizeModalUnitClass], { unitSizePx: nextPx });
        }}
        onApplyAndSave={async (nextPx) => {
          if (!sizeModalUnitClass || !units[sizeModalUnitClass]) return;
          const baseUnit = units[sizeModalUnitClass];
          const nextUnit: SPAUnitConfig = { ...getDraft(baseUnit), unitSizePx: nextPx };
          setBusyKey(baseUnit.unitClass);
          setErrorMsg(null);
          setStatusMsg(null);
          try {
            await adminSaveSPAUnit(nextUnit);
            setDrafts((prev) => {
              const copy = { ...prev };
              delete copy[baseUnit.unitClass];
              return copy;
            });
            await onConfigChanged();
            setStatusMsg(
              `Saved ${nextUnit.displayName || formatUnitClassName(baseUnit.unitClass)} size (${Math.round(nextPx)}px, new rooms).`
            );
          } catch (err) {
            setErrorMsg(err instanceof Error ? err.message : 'Failed to save unit size');
          } finally {
            setBusyKey(null);
          }
        }}
      />
    </div>
  );
};
