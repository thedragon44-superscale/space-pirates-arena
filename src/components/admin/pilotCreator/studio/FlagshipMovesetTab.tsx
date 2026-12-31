// src/components/admin/pilotCreator/studio/FlagshipMovesetTab.tsx
// Tab 1 of FleetCommanderStudioWindow: Flagship Thrust/Maneuvering + Primary Armament overrides.
// Invariant: strictly ZERO Shield/Hull/Armor/Regen vitals overrides.

import React, { useCallback } from 'react';
import { RotateCcw, ShieldAlert } from 'lucide-react';
import type { FlagshipUnitOverrides } from '../../../../services/pilotAdminService';
import type { SPAUnitConfig } from '../../../../services/spaService';
import type { FleetCommanderSummary } from '../../../../utils/pilotFleetValidation';
import {
  PAYLOAD_UI_SCHEMAS,
  PROJ_TYPE_OPTIONS,
  WEAPON_DELIVERY_OPTIONS,
  WEAPON_PAYLOAD_OPTIONS,
} from '../../unitsEditor/unitsEditorUtils';
import {
  DeckButton,
  TacticalField,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitchRow,
} from '../../ui';
import { formatNumDelta } from './fleetCommanderStudioHelpers';

export interface FlagshipMovesetTabProps {
  stockFlagship: SPAUnitConfig | null;
  overrides: FlagshipUnitOverrides;
  summary: FleetCommanderSummary;
  onPatchOverrides: (patch: Partial<FlagshipUnitOverrides>) => void;
  onResetAllOverrides: () => void;
}

export const FlagshipMovesetTab: React.FC<FlagshipMovesetTabProps> = ({
  stockFlagship,
  overrides,
  summary,
  onPatchOverrides,
  onResetAllOverrides,
}) => {
  // Stock Flagship baseline values for live deltas
  const baseSpeed = stockFlagship?.speed ?? 2.0;
  const baseTurnRate = stockFlagship?.turnRate ?? 0.05;
  const baseAccel = stockFlagship?.extendedStats?.accelerationCurve ?? 1.0;
  const baseCanFire = stockFlagship?.canFire ?? true;
  const baseDeliveryType = stockFlagship?.extendedStats?.weaponDeliveryType || 'single';
  const baseProjType = stockFlagship?.projType ?? 'laser';
  const basePayloadTypeRaw = (stockFlagship?.extendedStats?.weaponPayloadType || '')
    .trim()
    .toLowerCase();
  const basePayloadType =
    basePayloadTypeRaw && basePayloadTypeRaw !== 'kinetic_laser'
      ? basePayloadTypeRaw
      : baseProjType === 'cryo'
      ? 'cryo_field'
      : '';
  const basePayloadCfg = (stockFlagship?.extendedStats?.payloadConfig ?? {}) as Record<
    string,
    unknown
  >;
  const baseBeamDuration = stockFlagship?.extendedStats?.beamRaycastDuration ?? 2.0;
  const baseDamage = stockFlagship?.damagePerShot ?? 60;
  const baseCooldown = stockFlagship?.maxCooldown ?? 30;
  const baseRange = stockFlagship?.projectileRange ?? 650;
  const baseProjSpeed = stockFlagship?.projectileSpeed ?? 12;
  const baseBurstCount = Math.max(1, Number(basePayloadCfg.salvoCount ?? 1));
  const baseBurstInterval = Math.round(
    (stockFlagship?.extendedStats?.burstSalvoCooldown ?? 4 / 60) * 60
  );
  const baseSpreadDeg = stockFlagship?.extendedStats?.weaponDispersionBloom ?? 0;
  const baseShieldPen = stockFlagship?.extendedStats?.shieldPenetrationFactor ?? 0;
  const baseCryoRadius = stockFlagship?.cryoRadius ?? 90;
  const baseCryoSlow = stockFlagship?.cryoSlowFactor ?? 0.5;
  const baseCryoDur = stockFlagship?.cryoDurationSeconds ?? 3;

  const effCanFire = overrides.canFire ?? baseCanFire;
  const effDeliveryType = overrides.weaponDeliveryType ?? baseDeliveryType;
  const effProjType = overrides.projType ?? baseProjType;
  const effPayloadType =
    overrides.weaponPayloadType !== undefined && overrides.weaponPayloadType !== null
      ? overrides.weaponPayloadType
      : basePayloadType;
  const payloadSchema = PAYLOAD_UI_SCHEMAS[effPayloadType] ?? [];
  const activePayloadCfg: Record<string, number> = {
    ...(Object.fromEntries(
      Object.entries(basePayloadCfg).filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
    ) as Record<string, number>),
    ...(overrides.payloadConfig ?? {}),
  };
  const showCryoFields =
    effPayloadType !== 'cryo_field' &&
    (effProjType === 'cryo' ||
      overrides.cryoRadius != null ||
      overrides.cryoSlowFactor != null ||
      overrides.cryoDurationSeconds != null);

  const patchPayloadParam = useCallback(
    (key: string, val: number) => {
      const nextPayloadCfg: Record<string, number> = {
        ...(overrides.payloadConfig ?? {}),
        [key]: val,
      };
      const extra: Partial<FlagshipUnitOverrides> = { payloadConfig: nextPayloadCfg };
      if (effPayloadType === 'cryo_field') {
        if (key === 'fieldRadius') extra.cryoRadius = val;
        if (key === 'fieldDurationSec') extra.cryoDurationSeconds = val;
        if (key === 'fieldStrength') extra.cryoSlowFactor = val;
      }
      onPatchOverrides(extra);
    },
    [overrides.payloadConfig, effPayloadType, onPatchOverrides]
  );

  return (
    <div className="flex flex-col gap-3">
      {/* Live Telemetry Strip + Reset Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 border border-amber-400/35 bg-slate-950/80 px-3 py-2">
        <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
          <div>
            <span className="text-[var(--spa-text-muted)] text-[9px] uppercase block">Weapon</span>
            <span className="text-amber-300 font-bold">
              {summary.projLabel} · {summary.deliveryLabel}
              {summary.payloadLabel ? ` · ${summary.payloadLabel}` : ''}
            </span>
          </div>
          <div>
            <span className="text-[var(--spa-text-muted)] text-[9px] uppercase block">Estimated DPS</span>
            <span className="text-cyan-300 font-bold">{summary.dps ?? 0}/s</span>
          </div>
          <div>
            <span className="text-[var(--spa-text-muted)] text-[9px] uppercase block">
              Thrust Speed
            </span>
            <span className="text-emerald-300 font-bold">
              {(overrides.speed ?? baseSpeed).toFixed(2)}
              {summary.thrustDeltaPct != null && summary.thrustDeltaPct !== 0
                ? ` (${summary.thrustDeltaPct > 0 ? '+' : ''}${summary.thrustDeltaPct}%)`
                : ''}
            </span>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-slate-400 border-l border-slate-700 pl-3">
            <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Vitals (Shield / Hull / Armor / Regen) locked to stock Flagship.</span>
          </div>
        </div>
        <DeckButton
          type="button"
          size="sm"
          variant="secondary"
          disabled={summary.overrideCount === 0}
          onClick={onResetAllOverrides}
        >
          <RotateCcw className="w-3.5 h-3.5 mr-1" />
          Reset to Stock Flagship
        </DeckButton>
      </div>

      {/* Thrust & Velocity */}
      <section className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-3">
        <div className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-cyan-300 border-b border-[var(--spa-border-dim)] pb-1.5">
          Thrust &amp; Maneuvering (Fighting-Game Mobility)
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <TacticalField
            helpKey="units.speed"
            label={`Max Speed (stock ${baseSpeed})`}
            dirty={overrides.speed != null}
            delta={formatNumDelta(baseSpeed, overrides.speed) ?? undefined}
            onUndo={
              overrides.speed != null ? () => onPatchOverrides({ speed: null }) : undefined
            }
          >
            <TacticalNumberInput
              min={0.2}
              max={12}
              step={0.05}
              scrubbable
              dirty={overrides.speed != null}
              value={overrides.speed ?? baseSpeed}
              onCommit={(v) => onPatchOverrides({ speed: v })}
            />
          </TacticalField>

          <TacticalField
            helpKey="units.turnRate"
            label={`Turn Rate (stock ${baseTurnRate})`}
            dirty={overrides.turnRate != null}
            delta={formatNumDelta(baseTurnRate, overrides.turnRate) ?? undefined}
            onUndo={
              overrides.turnRate != null ? () => onPatchOverrides({ turnRate: null }) : undefined
            }
          >
            <TacticalNumberInput
              min={0.01}
              max={0.5}
              step={0.005}
              scrubbable
              dirty={overrides.turnRate != null}
              value={overrides.turnRate ?? baseTurnRate}
              onCommit={(v) => onPatchOverrides({ turnRate: v })}
            />
          </TacticalField>

          <TacticalField
            helpKey="units.ext.accelerationCurve"
            label={`Acceleration Curve (stock ${baseAccel})`}
            dirty={overrides.acceleration != null}
            delta={formatNumDelta(baseAccel, overrides.acceleration) ?? undefined}
            onUndo={
              overrides.acceleration != null
                ? () => onPatchOverrides({ acceleration: null })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0.1}
              max={5}
              step={0.05}
              scrubbable
              dirty={overrides.acceleration != null}
              value={overrides.acceleration ?? baseAccel}
              onCommit={(v) => onPatchOverrides({ acceleration: v })}
            />
          </TacticalField>
        </div>
      </section>

      {/* Weapons & Ballistics */}
      <section className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-3">
        <div className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-amber-300 border-b border-[var(--spa-border-dim)] pb-1.5">
          Primary Armament &amp; Ballistics (UnitWeaponsTab Parity)
        </div>

        <TacticalSwitchRow
          helpKey="units.canFire"
          label={
            effCanFire ? 'Weapons Active (canFire: Armed)' : 'Weapons Disabled (canFire: Unarmed)'
          }
          checked={effCanFire}
          onCheckedChange={(checked) => onPatchOverrides({ canFire: checked })}
        />

        {/* 3-Axis Weapon Selector: Delivery Pattern | Projectile Archetype | Payload Effect */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <TacticalField
            helpKey="units.ext.weaponDeliveryType"
            label={`Delivery Pattern (stock ${baseDeliveryType.replace(/_/g, ' ')})`}
            dirty={overrides.weaponDeliveryType != null}
            delta={
              overrides.weaponDeliveryType != null
                ? overrides.weaponDeliveryType.replace(/_/g, ' ').toUpperCase()
                : undefined
            }
            onUndo={
              overrides.weaponDeliveryType != null
                ? () => onPatchOverrides({ weaponDeliveryType: null })
                : undefined
            }
          >
            <TacticalSelect
              size="sm"
              accent="amber"
              disabled={!effCanFire}
              dirty={overrides.weaponDeliveryType != null}
              value={effDeliveryType}
              options={WEAPON_DELIVERY_OPTIONS}
              onValueChange={(val) => {
                const patch: Partial<FlagshipUnitOverrides> = { weaponDeliveryType: val };
                if (val === 'burst_salvo' && overrides.burstCount == null && baseBurstCount < 2) {
                  patch.burstCount = 3;
                }
                if (val === 'burst_salvo' && overrides.burstIntervalTicks == null) {
                  patch.burstIntervalTicks = 5;
                }
                if (val === 'spread_fan' && overrides.burstCount == null && baseBurstCount < 2) {
                  patch.burstCount = 3;
                }
                if (val === 'raycast_beam' && overrides.beamRaycastDuration == null) {
                  patch.beamRaycastDuration = baseBeamDuration || 2.0;
                }
                onPatchOverrides(patch);
              }}
              ariaLabel="Flagship Delivery Pattern"
            />
          </TacticalField>

          <TacticalField
            helpKey="units.projType"
            label={`Projectile Archetype (stock ${baseProjType})`}
            dirty={overrides.projType != null}
            delta={overrides.projType != null ? overrides.projType.toUpperCase() : undefined}
            onUndo={
              overrides.projType != null ? () => onPatchOverrides({ projType: null }) : undefined
            }
          >
            <TacticalSelect
              size="sm"
              accent="cyan"
              disabled={!effCanFire}
              dirty={overrides.projType != null}
              value={effProjType}
              options={PROJ_TYPE_OPTIONS}
              onValueChange={(val) => onPatchOverrides({ projType: val })}
              ariaLabel="Flagship Projectile Type"
            />
          </TacticalField>

          <TacticalField
            helpKey="units.ext.weaponPayloadType"
            label={`Payload Effect (stock ${basePayloadType ? basePayloadType.replace(/_/g, ' ') : 'none'})`}
            dirty={overrides.weaponPayloadType != null}
            delta={
              overrides.weaponPayloadType != null
                ? (overrides.weaponPayloadType || 'NONE').replace(/_/g, ' ').toUpperCase()
                : undefined
            }
            onUndo={
              overrides.weaponPayloadType != null
                ? () =>
                    onPatchOverrides({
                      weaponPayloadType: null,
                      payloadConfig: null,
                    })
                : undefined
            }
          >
            <TacticalSelect
              size="sm"
              accent="cyan"
              disabled={!effCanFire}
              dirty={overrides.weaponPayloadType != null}
              value={effPayloadType}
              options={WEAPON_PAYLOAD_OPTIONS}
              onValueChange={(val) => {
                const schema = PAYLOAD_UI_SCHEMAS[val] ?? [];
                const nextCfg: Record<string, number> = {};
                for (const item of schema) {
                  nextCfg[item.key] =
                    typeof activePayloadCfg[item.key] === 'number'
                      ? activePayloadCfg[item.key]
                      : item.default;
                }
                const patch: Partial<FlagshipUnitOverrides> = {
                  weaponPayloadType: val,
                  payloadConfig: Object.keys(nextCfg).length > 0 ? nextCfg : null,
                };
                if (val === 'cryo_field') {
                  patch.cryoRadius = nextCfg.fieldRadius ?? baseCryoRadius;
                  patch.cryoDurationSeconds = nextCfg.fieldDurationSec ?? baseCryoDur;
                  patch.cryoSlowFactor = nextCfg.fieldStrength ?? baseCryoSlow;
                }
                onPatchOverrides(patch);
              }}
              ariaLabel="Flagship Payload Effect"
            />
          </TacticalField>
        </div>

        {/* Dynamic Payload Effect Parameter Controls */}
        {payloadSchema.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 border border-cyan-500/30 bg-cyan-950/15 p-2.5">
            {payloadSchema.map((param) => {
              const rawVal =
                typeof activePayloadCfg[param.key] === 'number'
                  ? activePayloadCfg[param.key]
                  : param.default;
              const stockVal =
                typeof basePayloadCfg[param.key] === 'number'
                  ? Number(basePayloadCfg[param.key])
                  : param.default;
              const isOverridden =
                overrides.payloadConfig?.[param.key] !== undefined &&
                Math.abs(overrides.payloadConfig[param.key] - stockVal) > 0.0001;
              return (
                <TacticalField
                  key={param.key}
                  helpKey={`units.ext.payload.${param.key}`}
                  label={param.label}
                  dirty={isOverridden}
                  delta={
                    isOverridden
                      ? param.isPercent
                        ? `${Math.round(rawVal * 100)}%`
                        : `${rawVal}${param.unit ?? ''}`
                      : undefined
                  }
                >
                  <TacticalNumberInput
                    min={param.min}
                    max={param.max}
                    step={param.step}
                    unit={param.isPercent ? undefined : param.unit}
                    scrubbable
                    disabled={!effCanFire}
                    dirty={isOverridden}
                    value={rawVal}
                    onCommit={(v) =>
                      patchPayloadParam(param.key, param.integer ? Math.round(v) : v)
                    }
                  />
                </TacticalField>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 items-stretch">
          {effDeliveryType === 'raycast_beam' && (
            <TacticalField
              helpKey="units.ext.beamRaycastDuration"
              label={`Beam Duration (stock ${baseBeamDuration}s)`}
              dirty={overrides.beamRaycastDuration != null}
              delta={
                formatNumDelta(baseBeamDuration, overrides.beamRaycastDuration, 's') ?? undefined
              }
              onUndo={
                overrides.beamRaycastDuration != null
                  ? () => onPatchOverrides({ beamRaycastDuration: null })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0.2}
                max={10}
                step={0.1}
                unit="s"
                scrubbable
                disabled={!effCanFire}
                dirty={overrides.beamRaycastDuration != null}
                value={overrides.beamRaycastDuration ?? baseBeamDuration}
                onCommit={(v) => onPatchOverrides({ beamRaycastDuration: v })}
              />
            </TacticalField>
          )}

          <TacticalField
            helpKey="units.damagePerShot"
            label={`Damage / Shot (stock ${baseDamage})`}
            dirty={overrides.damagePerShot != null}
            delta={formatNumDelta(baseDamage, overrides.damagePerShot) ?? undefined}
            onUndo={
              overrides.damagePerShot != null
                ? () => onPatchOverrides({ damagePerShot: null })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={2000}
              step={5}
              scrubbable
              dirty={overrides.damagePerShot != null}
              value={overrides.damagePerShot ?? baseDamage}
              onCommit={(v) => onPatchOverrides({ damagePerShot: v })}
            />
          </TacticalField>

          <TacticalField
            helpKey="units.maxCooldown"
            label={`Fire Cooldown Ticks (stock ${baseCooldown})`}
            dirty={overrides.maxCooldown != null}
            delta={formatNumDelta(baseCooldown, overrides.maxCooldown, 't') ?? undefined}
            onUndo={
              overrides.maxCooldown != null
                ? () => onPatchOverrides({ maxCooldown: null })
                : undefined
            }
          >
            <TacticalNumberInput
              min={1}
              max={300}
              step={1}
              unit="t"
              scrubbable
              dirty={overrides.maxCooldown != null}
              value={overrides.maxCooldown ?? baseCooldown}
              onCommit={(v) => onPatchOverrides({ maxCooldown: Math.round(v) })}
            />
          </TacticalField>

          <TacticalField
            helpKey="units.projectileRange"
            label={`Range (stock ${baseRange}px)`}
            dirty={overrides.projectileRange != null}
            delta={formatNumDelta(baseRange, overrides.projectileRange, 'px') ?? undefined}
            onUndo={
              overrides.projectileRange != null
                ? () => onPatchOverrides({ projectileRange: null })
                : undefined
            }
          >
            <TacticalNumberInput
              min={100}
              max={2400}
              step={25}
              unit="px"
              scrubbable
              dirty={overrides.projectileRange != null}
              value={overrides.projectileRange ?? baseRange}
              onCommit={(v) => onPatchOverrides({ projectileRange: v })}
            />
          </TacticalField>

          <TacticalField
            helpKey="units.projectileSpeed"
            label={`Projectile Speed (stock ${baseProjSpeed})`}
            dirty={overrides.projectileSpeed != null}
            delta={formatNumDelta(baseProjSpeed, overrides.projectileSpeed) ?? undefined}
            onUndo={
              overrides.projectileSpeed != null
                ? () => onPatchOverrides({ projectileSpeed: null })
                : undefined
            }
          >
            <TacticalNumberInput
              min={2}
              max={40}
              step={0.5}
              scrubbable
              dirty={overrides.projectileSpeed != null}
              value={overrides.projectileSpeed ?? baseProjSpeed}
              onCommit={(v) => onPatchOverrides({ projectileSpeed: v })}
            />
          </TacticalField>

          <TacticalField
            helpKey="units.ext.payload.salvoCount"
            label={`Burst Count (stock ${baseBurstCount})`}
            dirty={overrides.burstCount != null}
            delta={formatNumDelta(baseBurstCount, overrides.burstCount) ?? undefined}
            onUndo={
              overrides.burstCount != null
                ? () => onPatchOverrides({ burstCount: null })
                : undefined
            }
          >
            <TacticalNumberInput
              min={1}
              max={12}
              step={1}
              scrubbable
              dirty={overrides.burstCount != null}
              value={overrides.burstCount ?? baseBurstCount}
              onCommit={(v) => onPatchOverrides({ burstCount: Math.max(1, Math.round(v)) })}
            />
          </TacticalField>

          <TacticalField
            helpKey="units.ext.burstSalvoCooldown"
            label={`Burst Interval Ticks (stock ${baseBurstInterval})`}
            dirty={overrides.burstIntervalTicks != null}
            delta={
              formatNumDelta(baseBurstInterval, overrides.burstIntervalTicks, 't') ?? undefined
            }
            onUndo={
              overrides.burstIntervalTicks != null
                ? () => onPatchOverrides({ burstIntervalTicks: null })
                : undefined
            }
          >
            <TacticalNumberInput
              min={1}
              max={60}
              step={1}
              unit="t"
              scrubbable
              dirty={overrides.burstIntervalTicks != null}
              value={overrides.burstIntervalTicks ?? baseBurstInterval}
              onCommit={(v) =>
                onPatchOverrides({ burstIntervalTicks: Math.max(1, Math.round(v)) })
              }
            />
          </TacticalField>

          <TacticalField
            helpKey="units.ext.weaponDispersionBloom"
            label={`Spread / Bloom (stock ${baseSpreadDeg})`}
            dirty={overrides.spreadDeg != null}
            delta={formatNumDelta(baseSpreadDeg, overrides.spreadDeg, '°') ?? undefined}
            onUndo={
              overrides.spreadDeg != null ? () => onPatchOverrides({ spreadDeg: null }) : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={15}
              step={0.25}
              unit="°"
              scrubbable
              dirty={overrides.spreadDeg != null}
              value={overrides.spreadDeg ?? baseSpreadDeg}
              onCommit={(v) => onPatchOverrides({ spreadDeg: v })}
            />
          </TacticalField>

          <TacticalField
            helpKey="units.ext.shieldPenetrationFactor"
            label={`Shield Penetration (stock ${Math.round(baseShieldPen * 100)}%)`}
            dirty={overrides.shieldPenetration != null}
            delta={
              overrides.shieldPenetration != null
                ? `${Math.round(overrides.shieldPenetration * 100)}%`
                : undefined
            }
            onUndo={
              overrides.shieldPenetration != null
                ? () => onPatchOverrides({ shieldPenetration: null })
                : undefined
            }
          >
            <TacticalNumberInput
              min={0}
              max={1}
              step={0.05}
              scrubbable
              dirty={overrides.shieldPenetration != null}
              value={overrides.shieldPenetration ?? baseShieldPen}
              onCommit={(v) =>
                onPatchOverrides({ shieldPenetration: Math.max(0, Math.min(1, v)) })
              }
            />
          </TacticalField>
        </div>

        {showCryoFields && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-cyan-500/30 pt-3 mt-1">
            <TacticalField
              helpKey="units.cryoRadius"
              label={`Cryo Radius (stock ${baseCryoRadius}px)`}
              dirty={overrides.cryoRadius != null}
              delta={formatNumDelta(baseCryoRadius, overrides.cryoRadius, 'px') ?? undefined}
              onUndo={
                overrides.cryoRadius != null
                  ? () => onPatchOverrides({ cryoRadius: null })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={20}
                max={400}
                step={5}
                unit="px"
                scrubbable
                dirty={overrides.cryoRadius != null}
                value={overrides.cryoRadius ?? baseCryoRadius}
                onCommit={(v) => onPatchOverrides({ cryoRadius: v })}
              />
            </TacticalField>

            <TacticalField
              helpKey="units.cryoSlowFactor"
              label={`Cryo Slow Factor (stock ${baseCryoSlow})`}
              dirty={overrides.cryoSlowFactor != null}
              delta={formatNumDelta(baseCryoSlow, overrides.cryoSlowFactor) ?? undefined}
              onUndo={
                overrides.cryoSlowFactor != null
                  ? () => onPatchOverrides({ cryoSlowFactor: null })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0.05}
                max={0.95}
                step={0.05}
                scrubbable
                dirty={overrides.cryoSlowFactor != null}
                value={overrides.cryoSlowFactor ?? baseCryoSlow}
                onCommit={(v) => onPatchOverrides({ cryoSlowFactor: v })}
              />
            </TacticalField>

            <TacticalField
              helpKey="units.cryoDurationSeconds"
              label={`Cryo Duration (stock ${baseCryoDur}s)`}
              dirty={overrides.cryoDurationSeconds != null}
              delta={
                formatNumDelta(baseCryoDur, overrides.cryoDurationSeconds, 's') ?? undefined
              }
              onUndo={
                overrides.cryoDurationSeconds != null
                  ? () => onPatchOverrides({ cryoDurationSeconds: null })
                  : undefined
              }
            >
              <TacticalNumberInput
                min={0.5}
                max={15}
                step={0.25}
                unit="s"
                scrubbable
                dirty={overrides.cryoDurationSeconds != null}
                value={overrides.cryoDurationSeconds ?? baseCryoDur}
                onCommit={(v) => onPatchOverrides({ cryoDurationSeconds: v })}
              />
            </TacticalField>
          </div>
        )}
      </section>
    </div>
  );
};
