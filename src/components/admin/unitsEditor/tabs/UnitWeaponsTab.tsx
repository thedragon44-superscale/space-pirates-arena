import React, { useMemo } from 'react';
import { TacticalSelect } from '@/components/admin/ui';
import type { SPAUnitConfig, SPAUnitExtendedStats } from '../../../../services/spaService';
import {
  PAYLOAD_UI_SCHEMAS,
  PROJ_TYPE_OPTIONS,
  WEAPON_DELIVERY_OPTIONS,
  WEAPON_PAYLOAD_OPTIONS,
} from '../unitsEditorUtils';
import {
  StatGenericBox,
  StatSliderField,
  StatSwitchField,
  SubsystemCard,
} from '../UnitStatControls';

export interface UnitWeaponsTabProps {
  selectedUnit: SPAUnitConfig;
  activeDraft: SPAUnitConfig;
  activeExt: SPAUnitExtendedStats;
  savedExt: SPAUnitExtendedStats;
  patchDraft: (u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => void;
  patchExtDraft: (u: SPAUnitConfig, extPatch: Partial<SPAUnitExtendedStats>) => void;
}

function readNum(cfg: Record<string, unknown> | undefined, key: string, fallback: number): number {
  const raw = cfg?.[key];
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  return fallback;
}

function resolveNormalizedPayloadType(draft: SPAUnitConfig, ext: SPAUnitExtendedStats): string {
  const raw = (ext.weaponPayloadType || '').trim().toLowerCase();
  if (raw && raw !== 'kinetic_laser') return raw;
  if (draft.projType === 'cryo') return 'cryo_field';
  return '';
}

export const UnitWeaponsTab: React.FC<UnitWeaponsTabProps> = ({
  selectedUnit,
  activeDraft,
  activeExt,
  savedExt,
  patchDraft,
  patchExtDraft,
}) => {
  const deliveryType = activeExt.weaponDeliveryType || 'single';
  const savedDeliveryType = savedExt.weaponDeliveryType || 'single';
  const payloadType = resolveNormalizedPayloadType(activeDraft, activeExt);
  const savedPayloadType = resolveNormalizedPayloadType(selectedUnit, savedExt);
  const payloadSchema = PAYLOAD_UI_SCHEMAS[payloadType] ?? [];
  const activeCfg = (activeExt.payloadConfig ?? {}) as Record<string, unknown>;
  const savedCfg = (savedExt.payloadConfig ?? {}) as Record<string, unknown>;

  const patchPayloadParam = (key: string, val: number) => {
    const nextCfg = { ...activeCfg, [key]: val };
    patchExtDraft(selectedUnit, { payloadConfig: nextCfg });
    if (payloadType === 'cryo_field') {
      if (key === 'fieldRadius') patchDraft(selectedUnit, { cryoRadius: val });
      if (key === 'fieldDurationSec') patchDraft(selectedUnit, { cryoDurationSeconds: val });
      if (key === 'fieldStrength') patchDraft(selectedUnit, { cryoSlowFactor: val });
    }
  };

  const telemetry = useMemo(() => {
    if (!activeDraft.canFire || activeDraft.damagePerShot <= 0) {
      return { burstDmg: 0, sustainedDps: 0, shieldDps: 0, effectiveRange: 0 };
    }
    const cdSec = Math.max(1, activeDraft.maxCooldown) / 60;
    const salvoCount =
      deliveryType === 'burst_salvo' || deliveryType === 'spread_fan'
        ? Math.max(2, Math.round(readNum(activeCfg, 'salvoCount', 3)))
        : 1;

    let burstDmg = activeDraft.damagePerShot * salvoCount;
    let rawDps = 0;

    if (deliveryType === 'raycast_beam') {
      const beamDur = Math.max(0.2, activeExt.beamRaycastDuration ?? 2.0);
      const rampMax = Math.max(1.0, readNum(activeCfg, 'beamRampMaxMult', 1.0));
      const avgMult = (1.0 + rampMax) * 0.5;
      const ticksPerCycle = Math.max(1, Math.floor((beamDur * 60) / 6));
      burstDmg = activeDraft.damagePerShot * rampMax;
      rawDps = (ticksPerCycle * activeDraft.damagePerShot * avgMult) / (beamDur + cdSec);
    } else if (deliveryType === 'burst_salvo') {
      const gapSec = Math.max(1 / 60, activeExt.burstSalvoCooldown ?? 4 / 60);
      const cycleSec = cdSec + Math.max(0, salvoCount - 1) * gapSec;
      rawDps = burstDmg / Math.max(0.05, cycleSec);
    } else {
      rawDps = burstDmg / Math.max(1 / 60, cdSec);
    }

    // Factor sustained fire thermal overheat / barrel cooling duty cycle
    const fireLim = activeExt.sustainedFireLimitSeconds || 0;
    const coolDur = activeExt.barrelCoolingDurationSeconds || 0;
    const dutyCycle = fireLim > 0 && coolDur > 0 ? fireLim / (fireLim + coolDur) : 1.0;

    // Add steady-state DoT contribution if configured
    const dotDps = readNum(activeCfg, 'dotDps', 0);
    const sustainedDps = rawDps * dutyCycle + (dotDps > 0 ? dotDps : 0);

    const shieldPen = Math.max(0, Math.min(1, activeExt.shieldPenetrationFactor || 0));
    const drainMult =
      payloadType === 'emp_drain' ? Math.max(1.0, readNum(activeCfg, 'shieldDrainMult', 1.75)) : 1.0;
    const shieldDps = rawDps * dutyCycle * (1 - shieldPen) * drainMult;

    const effectiveRange = Math.max(activeDraft.optimalRange, activeDraft.projectileRange);
    return { burstDmg, sustainedDps, shieldDps, effectiveRange };
  }, [activeDraft, activeExt, activeCfg, deliveryType, payloadType]);

  return (
    <>
      <SubsystemCard
        title="Primary Armament"
        subtitle="3-Axis Decoupled Weapon Architecture"
        accentClass="bg-amber-400"
      >
        {/* Live Computed Telemetry Strip */}
        <div className="grid grid-cols-4 gap-2 rounded border border-amber-400/25 bg-slate-950/75 px-3 py-2 mb-1">
          <div className="flex flex-col">
            <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
              Burst Dmg
            </span>
            <span className="font-mono text-xs font-semibold text-amber-300">
              {telemetry.burstDmg.toFixed(1)}
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
              Sustained DPS
            </span>
            <span className="font-mono text-xs font-semibold text-emerald-300">
              {telemetry.sustainedDps.toFixed(1)}/s
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
              Shield DPS
            </span>
            <span className="font-mono text-xs font-semibold text-cyan-300">
              {telemetry.shieldDps.toFixed(1)}/s
            </span>
          </div>
          <div className="flex flex-col">
            <span className="font-mono text-[9px] uppercase tracking-wider text-slate-400">
              Eff. Range
            </span>
            <span className="font-mono text-xs font-semibold text-sky-300">
              {Math.round(telemetry.effectiveRange)}px
            </span>
          </div>
        </div>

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

        {/* 3-Column Selector: Delivery Pattern | Projectile Archetype | Payload Effect */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <StatGenericBox
            fieldId="units.ext.weaponDeliveryType"
            label="Delivery Pattern"
            labelClassName="text-amber-300"
            isDirty={deliveryType !== savedDeliveryType}
            onRevert={() =>
              patchExtDraft(selectedUnit, { weaponDeliveryType: savedDeliveryType })
            }
          >
            <TacticalSelect
              compact
              value={deliveryType}
              options={WEAPON_DELIVERY_OPTIONS}
              disabled={!activeDraft.canFire}
              ariaLabel={`${activeDraft.displayName} Delivery Pattern`}
              onValueChange={(val) => {
                const nextPatch: Partial<SPAUnitExtendedStats> = { weaponDeliveryType: val };
                if (val === 'burst_salvo' && !(activeExt.burstSalvoCooldown && activeExt.burstSalvoCooldown > 0)) {
                  nextPatch.burstSalvoCooldown = 0.08;
                }
                if (val === 'raycast_beam' && !(activeExt.beamRaycastDuration && activeExt.beamRaycastDuration > 0)) {
                  nextPatch.beamRaycastDuration = 2.0;
                }
                patchExtDraft(selectedUnit, nextPatch);
              }}
              triggerClassName="border-amber-400/35 text-amber-100"
            />
          </StatGenericBox>

          <StatGenericBox
            fieldId="units.projType"
            label="Projectile Archetype"
            labelClassName="text-sky-300"
            isDirty={activeDraft.projType !== selectedUnit.projType}
            onRevert={() => patchDraft(selectedUnit, { projType: selectedUnit.projType })}
          >
            <TacticalSelect
              compact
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
                  if (activeDraft.cryoDurationSeconds <= 0) patch.cryoDurationSeconds = 5.5;
                  if (activeDraft.cryoSlowFactor <= 0) patch.cryoSlowFactor = 0.45;
                }
                patchDraft(selectedUnit, patch);
              }}
              triggerClassName="border-sky-400/35 text-sky-100"
            />
          </StatGenericBox>

          <StatGenericBox
            fieldId="units.ext.weaponPayloadType"
            label="Payload Effect"
            labelClassName="text-cyan-300"
            isDirty={payloadType !== savedPayloadType}
            onRevert={() =>
              patchExtDraft(selectedUnit, { weaponPayloadType: savedExt.weaponPayloadType })
            }
          >
            <TacticalSelect
              compact
              value={payloadType}
              options={WEAPON_PAYLOAD_OPTIONS}
              disabled={!activeDraft.canFire}
              ariaLabel={`${activeDraft.displayName} Payload Effect`}
              onValueChange={(val) => {
                const schema = PAYLOAD_UI_SCHEMAS[val] ?? [];
                const nextCfg: Record<string, unknown> = { ...activeCfg };
                for (const item of schema) {
                  if (nextCfg[item.key] === undefined) {
                    nextCfg[item.key] = item.default;
                  }
                }
                patchExtDraft(selectedUnit, {
                  weaponPayloadType: val,
                  payloadConfig: nextCfg,
                });
              }}
              triggerClassName="border-cyan-400/35 text-cyan-100"
            />
          </StatGenericBox>
        </div>

        <StatSliderField
          fieldId="units.damagePerShot"
          label="Damage Per Shot / Tick"
          labelClassName="text-amber-300"
          value={activeDraft.damagePerShot}
          savedValue={selectedUnit.damagePerShot}
          min={0}
          max={500}
          step={1}
          disabled={!activeDraft.canFire}
          onChange={(v) => patchDraft(selectedUnit, { damagePerShot: v })}
          onRevert={() => patchDraft(selectedUnit, { damagePerShot: selectedUnit.damagePerShot })}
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
          onChange={(v) => patchDraft(selectedUnit, { maxCooldown: Math.max(1, v) })}
          onRevert={() => patchDraft(selectedUnit, { maxCooldown: selectedUnit.maxCooldown })}
        />
        <StatSliderField
          fieldId="units.projectileSpeed"
          label="Projectile Velocity"
          value={activeDraft.projectileSpeed}
          savedValue={selectedUnit.projectileSpeed}
          min={1}
          max={100}
          step={1}
          disabled={!activeDraft.canFire || deliveryType === 'raycast_beam' || deliveryType === 'hitscan_lance'}
          onChange={(v) => patchDraft(selectedUnit, { projectileSpeed: Math.max(1, v) })}
          onRevert={() =>
            patchDraft(selectedUnit, {
              projectileSpeed: selectedUnit.projectileSpeed,
            })
          }
        />
        <StatSliderField
          fieldId="units.projectileRange"
          label="Projectile / Beam Range"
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
          onRevert={() => patchDraft(selectedUnit, { optimalRange: selectedUnit.optimalRange })}
        />
        <StatSliderField
          fieldId="units.maxAmmo"
          label="Max Ammunition"
          value={activeDraft.maxAmmo}
          savedValue={selectedUnit.maxAmmo}
          min={1}
          max={500}
          step={1}
          integer
          allowUnlimited
          unlimitedResetValue={30}
          onChange={(v) => patchDraft(selectedUnit, { maxAmmo: v })}
          onRevert={() => patchDraft(selectedUnit, { maxAmmo: selectedUnit.maxAmmo })}
        />

        {/* Dynamic Delivery & Payload Parameter Card */}
        {activeDraft.canFire && (payloadSchema.length > 0 || deliveryType !== 'single') && (
          <div className="pt-2 mt-1 border-t border-cyan-400/25 flex flex-col gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
              Delivery &amp; Payload Parameters
            </span>

            {(deliveryType === 'burst_salvo' || deliveryType === 'spread_fan') && (
              <StatSliderField
                fieldId="units.ext.payloadConfig"
                label={deliveryType === 'spread_fan' ? 'Fan Pellet Count' : 'Salvo Round Count'}
                labelClassName="text-amber-300"
                value={readNum(activeCfg, 'salvoCount', 3)}
                savedValue={readNum(savedCfg, 'salvoCount', 3)}
                min={2}
                max={12}
                step={1}
                integer
                onChange={(v) => patchPayloadParam('salvoCount', Math.round(v))}
                onRevert={() =>
                  patchPayloadParam('salvoCount', readNum(savedCfg, 'salvoCount', 3))
                }
              />
            )}

            {deliveryType === 'burst_salvo' && (
              <StatSliderField
                fieldId="units.ext.burstSalvoCooldown"
                label="Intra-Salvo Interval"
                labelClassName="text-amber-300"
                value={activeExt.burstSalvoCooldown ?? 0.08}
                savedValue={savedExt.burstSalvoCooldown ?? 0.08}
                min={0.02}
                max={1.0}
                step={0.02}
                unit="s"
                onChange={(v) => patchExtDraft(selectedUnit, { burstSalvoCooldown: v })}
                onRevert={() =>
                  patchExtDraft(selectedUnit, {
                    burstSalvoCooldown: savedExt.burstSalvoCooldown,
                  })
                }
              />
            )}

            {deliveryType === 'raycast_beam' && (
              <StatSliderField
                fieldId="units.ext.beamRaycastDuration"
                label="Beam Channel Duration"
                labelClassName="text-rose-300"
                value={activeExt.beamRaycastDuration ?? 2.0}
                savedValue={savedExt.beamRaycastDuration ?? 2.0}
                min={0.3}
                max={10.0}
                step={0.1}
                unit="s"
                onChange={(v) => patchExtDraft(selectedUnit, { beamRaycastDuration: v })}
                onRevert={() =>
                  patchExtDraft(selectedUnit, {
                    beamRaycastDuration: savedExt.beamRaycastDuration,
                  })
                }
              />
            )}

            {deliveryType === 'deployable_field' && (
              <StatSliderField
                fieldId="units.ext.warpCanisterCapacity"
                label="Field Canister Capacity"
                labelClassName="text-purple-300"
                value={activeExt.warpCanisterCapacity ?? 0}
                savedValue={savedExt.warpCanisterCapacity ?? 0}
                min={0}
                max={20}
                step={1}
                integer
                onChange={(v) => patchExtDraft(selectedUnit, { warpCanisterCapacity: Math.round(v) })}
                onRevert={() =>
                  patchExtDraft(selectedUnit, {
                    warpCanisterCapacity: savedExt.warpCanisterCapacity,
                  })
                }
              />
            )}

            {payloadSchema.map((param) => {
              const curVal = readNum(activeCfg, param.key, param.default);
              const savVal = readNum(savedCfg, param.key, param.default);
              return (
                <StatSliderField
                  key={param.key}
                  fieldId="units.ext.payloadConfig"
                  label={param.label}
                  labelClassName="text-cyan-300"
                  value={curVal}
                  savedValue={savVal}
                  min={param.min}
                  max={param.max}
                  step={param.step}
                  integer={param.integer}
                  isPercent={param.isPercent}
                  unit={param.unit}
                  onChange={(v) => patchPayloadParam(param.key, v)}
                  onRevert={() => patchPayloadParam(param.key, savVal)}
                />
              );
            })}
          </div>
        )}
      </SubsystemCard>

      <div className="flex flex-col gap-4">
        <SubsystemCard
          title="Ballistics & Penetration"
          subtitle="Penetration, Tracking & Interlocks"
          accentClass="bg-[var(--spa-amber)]"
          disabledBanner={
            !activeDraft.canFire
              ? 'UNARMED HULL — ENABLE "CAN FIRE" TO ACTIVATE BALLISTICS'
              : undefined
          }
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
            onChange={(v) => patchExtDraft(selectedUnit, { shieldPenetrationFactor: v })}
            onRevert={() =>
              patchExtDraft(selectedUnit, {
                shieldPenetrationFactor: savedExt.shieldPenetrationFactor,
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
            onChange={(v) => patchExtDraft(selectedUnit, { weaponDispersionBloom: v })}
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
            onChange={(v) => patchExtDraft(selectedUnit, { projectileTrackingCapability: v })}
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
          title="Thermal Overheat Cycle"
          subtitle="Sustained Fire & Barrel Cooling"
          accentClass="bg-[var(--spa-danger)]"
          disabledBanner={
            !activeDraft.canFire
              ? 'UNARMED HULL — ENABLE "CAN FIRE" TO ACTIVATE THERMAL CYCLE'
              : undefined
          }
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
            onChange={(v) => patchExtDraft(selectedUnit, { sustainedFireLimitSeconds: v })}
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
            onChange={(v) => patchExtDraft(selectedUnit, { barrelCoolingDurationSeconds: v })}
            onRevert={() =>
              patchExtDraft(selectedUnit, {
                barrelCoolingDurationSeconds: savedExt.barrelCoolingDurationSeconds,
              })
            }
          />
        </SubsystemCard>
      </div>
    </>
  );
};
