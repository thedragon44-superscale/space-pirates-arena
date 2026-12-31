import React, { useMemo } from 'react';
import { TacticalSelect } from '@/components/admin/ui';
import type { SPAUnitConfig, SPAUnitExtendedStats } from '../../../../services/spaService';
import {
  PAYLOAD_UI_SCHEMAS,
  PROJ_TYPE_OPTIONS,
  WEAPON_DELIVERY_OPTIONS,
  WEAPON_HEAL_MODE_OPTIONS,
  WEAPON_PAYLOAD_OPTIONS,
  WEAPON_TARGET_TEAM_OPTIONS,
  computeUnitWeaponTelemetry,
  readPayloadBool,
  readPayloadNum,
  readPayloadString,
  resolveNormalizedPayloadType,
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

function resolvePayloadParamFallback(
  unit: SPAUnitConfig,
  payloadType: string,
  key: string,
  schemaDefault: number
): number {
  if (payloadType === 'cryo_field') {
    if (key === 'fieldRadius' && unit.cryoRadius > 0) return unit.cryoRadius;
    if (key === 'fieldDurationSec' && unit.cryoDurationSeconds > 0) return unit.cryoDurationSeconds;
    if (key === 'fieldStrength' && unit.cryoSlowFactor > 0) return unit.cryoSlowFactor;
  }
  return schemaDefault;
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

  const patchPayloadValue = (key: string, val: unknown) => {
    const nextCfg = { ...activeCfg, [key]: val };
    patchExtDraft(selectedUnit, { payloadConfig: nextCfg });
  };

  const patchPayloadParam = (key: string, val: number) => {
    patchPayloadValue(key, val);
    if (payloadType === 'cryo_field') {
      if (key === 'fieldRadius') patchDraft(selectedUnit, { cryoRadius: val });
      if (key === 'fieldDurationSec') patchDraft(selectedUnit, { cryoDurationSeconds: val });
      if (key === 'fieldStrength') patchDraft(selectedUnit, { cryoSlowFactor: val });
    }
  };

  const resolveSupportDefaults = (
    unit: SPAUnitConfig,
    delivery: string,
    pType: string,
    cfg: Record<string, unknown>
  ) => {
    const isAutoNanite = pType === 'nanite_cloud' || unit.projType === 'nanite_pod';
    const defaultTargetTeam = isAutoNanite ? 'allied' : 'hostile';
    const targetTeam = readPayloadString(cfg, 'targetTeam', defaultTargetTeam);
    let defaultHealMode = 'none';
    if (targetTeam === 'allied' && unit.canFire) {
      if (delivery === 'deployable_field') defaultHealMode = 'field';
      else if (delivery === 'raycast_beam') defaultHealMode = 'beam';
      else defaultHealMode = 'projectile';
    } else if (!unit.canFire && unit.healRatePerSec > 0) {
      defaultHealMode = 'aura';
    }
    const healMode = readPayloadString(cfg, 'healMode', defaultHealMode);
    const defaultHealPerHit =
      targetTeam === 'allied' || (targetTeam === 'both' && healMode !== 'none')
        ? Math.max(0, unit.damagePerShot)
        : 0;
    const healPerHit = readPayloadNum(cfg, 'healPerHit', defaultHealPerHit);
    const supplyCostPerShot = readPayloadNum(cfg, 'supplyCostPerShot', 0);
    const passThroughEnemies = readPayloadBool(cfg, 'passThroughEnemies', targetTeam === 'allied');
    const canHealFlagships = readPayloadBool(cfg, 'canHealFlagships', false);
    const canHealBases = readPayloadBool(cfg, 'canHealBases', false);
    return {
      targetTeam,
      healMode,
      healPerHit,
      supplyCostPerShot,
      passThroughEnemies,
      canHealFlagships,
      canHealBases,
    };
  };

  const activeSupport = resolveSupportDefaults(activeDraft, deliveryType, payloadType, activeCfg);
  const savedSupport = resolveSupportDefaults(selectedUnit, savedDeliveryType, savedPayloadType, savedCfg);
  const showSupportDetails = activeSupport.targetTeam !== 'hostile' || activeSupport.healMode !== 'none';

  const revertPayloadParam = (key: string) => {
    const nextCfg = { ...activeCfg };
    if (key in savedCfg && savedCfg[key] !== undefined) {
      nextCfg[key] = savedCfg[key];
    } else {
      delete nextCfg[key];
    }
    patchExtDraft(selectedUnit, { payloadConfig: nextCfg });
    if (payloadType === 'cryo_field') {
      if (key === 'fieldRadius') patchDraft(selectedUnit, { cryoRadius: selectedUnit.cryoRadius });
      if (key === 'fieldDurationSec') {
        patchDraft(selectedUnit, { cryoDurationSeconds: selectedUnit.cryoDurationSeconds });
      }
      if (key === 'fieldStrength') {
        patchDraft(selectedUnit, { cryoSlowFactor: selectedUnit.cryoSlowFactor });
      }
    }
  };

  const telemetry = useMemo(
    () => computeUnitWeaponTelemetry(activeDraft, activeExt),
    [activeDraft, activeExt]
  );

  const activeSalvoCooldown =
    activeExt.burstSalvoCooldown && activeExt.burstSalvoCooldown > 0
      ? activeExt.burstSalvoCooldown
      : 0.08;
  const savedSalvoCooldown =
    savedExt.burstSalvoCooldown && savedExt.burstSalvoCooldown > 0
      ? savedExt.burstSalvoCooldown
      : 0.08;
  const activeBeamDuration =
    activeExt.beamRaycastDuration && activeExt.beamRaycastDuration > 0
      ? activeExt.beamRaycastDuration
      : 2.0;
  const savedBeamDuration =
    savedExt.beamRaycastDuration && savedExt.beamRaycastDuration > 0
      ? savedExt.beamRaycastDuration
      : 2.0;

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
              Burst Damage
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
              Effective Range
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
            onRevert={() => {
              patchExtDraft(selectedUnit, {
                weaponPayloadType: savedExt.weaponPayloadType ?? '',
                payloadConfig: { ...savedCfg },
              });
              if (payloadType === 'cryo_field' || savedPayloadType === 'cryo_field') {
                patchDraft(selectedUnit, {
                  cryoRadius: selectedUnit.cryoRadius,
                  cryoDurationSeconds: selectedUnit.cryoDurationSeconds,
                  cryoSlowFactor: selectedUnit.cryoSlowFactor,
                });
              }
            }}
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

        {/* Targeting & Support Payload Sub-section */}
        {activeDraft.canFire && (
          <div className="pt-2 mt-1 border-t border-emerald-400/25 flex flex-col gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-300">
              Targeting &amp; Support Payload
            </span>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              <StatGenericBox
                fieldId="units.ext.payload.targetTeam"
                label="Target Team"
                labelClassName="text-emerald-300"
                isDirty={activeSupport.targetTeam !== savedSupport.targetTeam}
                onRevert={() => revertPayloadParam('targetTeam')}
              >
                <TacticalSelect
                  compact
                  value={activeSupport.targetTeam}
                  options={WEAPON_TARGET_TEAM_OPTIONS}
                  ariaLabel={`${activeDraft.displayName} Target Team`}
                  onValueChange={(val) => {
                    const nextCfg: Record<string, unknown> = { ...activeCfg, targetTeam: val };
                    if (val === 'allied') {
                      if (nextCfg.healMode === undefined || nextCfg.healMode === 'none') {
                        nextCfg.healMode =
                          deliveryType === 'deployable_field'
                            ? 'field'
                            : deliveryType === 'raycast_beam'
                            ? 'beam'
                            : 'projectile';
                      }
                      if (nextCfg.passThroughEnemies === undefined) {
                        nextCfg.passThroughEnemies = true;
                      }
                    }
                    patchExtDraft(selectedUnit, { payloadConfig: nextCfg });
                  }}
                  triggerClassName="border-emerald-400/35 text-emerald-100"
                />
              </StatGenericBox>

              <StatGenericBox
                fieldId="units.ext.payload.healMode"
                label="Heal Delivery Mode"
                labelClassName="text-cyan-300"
                isDirty={activeSupport.healMode !== savedSupport.healMode}
                onRevert={() => revertPayloadParam('healMode')}
              >
                <TacticalSelect
                  compact
                  value={activeSupport.healMode}
                  options={WEAPON_HEAL_MODE_OPTIONS}
                  ariaLabel={`${activeDraft.displayName} Heal Mode`}
                  onValueChange={(val) => patchPayloadValue('healMode', val)}
                  triggerClassName="border-cyan-400/35 text-cyan-100"
                />
              </StatGenericBox>
            </div>

            {showSupportDetails && (
              <div className="flex flex-col gap-2 pt-1">
                <StatSliderField
                  fieldId="units.ext.payload.healPerHit"
                  label="Heal Per Hit / Pulse"
                  labelClassName="text-emerald-300"
                  value={activeSupport.healPerHit}
                  savedValue={savedSupport.healPerHit}
                  min={0}
                  max={500}
                  step={1}
                  unit="hp"
                  onChange={(v) => patchPayloadValue('healPerHit', Math.max(0, v))}
                  onRevert={() => revertPayloadParam('healPerHit')}
                />
                <StatSliderField
                  fieldId="units.ext.payload.supplyCostPerShot"
                  label="Repair Supply Cost / Shot"
                  labelClassName="text-amber-300"
                  value={activeSupport.supplyCostPerShot}
                  savedValue={savedSupport.supplyCostPerShot}
                  min={0}
                  max={200}
                  step={1}
                  unit="sup"
                  onChange={(v) => patchPayloadValue('supplyCostPerShot', Math.max(0, v))}
                  onRevert={() => revertPayloadParam('supplyCostPerShot')}
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <StatSwitchField
                    fieldId="units.ext.payload.passThroughEnemies"
                    label="Pass Through Enemies"
                    labelClassName="text-emerald-200"
                    checked={activeSupport.passThroughEnemies}
                    savedChecked={savedSupport.passThroughEnemies}
                    onCheckedChange={(v) => patchPayloadValue('passThroughEnemies', v)}
                    onRevert={() => revertPayloadParam('passThroughEnemies')}
                  />
                  <StatSwitchField
                    fieldId="units.ext.payload.canHealFlagships"
                    label="Can Heal Flagships"
                    labelClassName="text-sky-200"
                    checked={activeSupport.canHealFlagships}
                    savedChecked={savedSupport.canHealFlagships}
                    onCheckedChange={(v) => patchPayloadValue('canHealFlagships', v)}
                    onRevert={() => revertPayloadParam('canHealFlagships')}
                  />
                  <StatSwitchField
                    fieldId="units.ext.payload.canHealBases"
                    label="Can Heal Bases"
                    labelClassName="text-amber-200"
                    checked={activeSupport.canHealBases}
                    savedChecked={savedSupport.canHealBases}
                    onCheckedChange={(v) => patchPayloadValue('canHealBases', v)}
                    onRevert={() => revertPayloadParam('canHealBases')}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dynamic Delivery & Payload Parameter Card */}
        {activeDraft.canFire && (payloadSchema.length > 0 || deliveryType !== 'single') && (
          <div className="pt-2 mt-1 border-t border-cyan-400/25 flex flex-col gap-2">
            <span className="font-mono text-[10px] uppercase tracking-wider text-cyan-300">
              Delivery &amp; Payload Parameters
            </span>

            {(deliveryType === 'burst_salvo' || deliveryType === 'spread_fan') && (
              <StatSliderField
                fieldId="units.ext.payload.salvoCount"
                label={deliveryType === 'spread_fan' ? 'Fan Pellet Count' : 'Salvo Round Count'}
                labelClassName="text-amber-300"
                value={readPayloadNum(activeCfg, 'salvoCount', 3)}
                savedValue={readPayloadNum(savedCfg, 'salvoCount', 3)}
                min={2}
                max={12}
                step={1}
                integer
                onChange={(v) => patchPayloadParam('salvoCount', Math.round(v))}
                onRevert={() => revertPayloadParam('salvoCount')}
              />
            )}

            {deliveryType === 'burst_salvo' && (
              <StatSliderField
                fieldId="units.ext.burstSalvoCooldown"
                label="Intra-Salvo Interval"
                labelClassName="text-amber-300"
                value={activeSalvoCooldown}
                savedValue={savedSalvoCooldown}
                min={0.02}
                max={1.0}
                step={0.02}
                unit="s"
                onChange={(v) => patchExtDraft(selectedUnit, { burstSalvoCooldown: v })}
                onRevert={() =>
                  patchExtDraft(selectedUnit, {
                    burstSalvoCooldown: savedExt.burstSalvoCooldown ?? 0,
                  })
                }
              />
            )}

            {deliveryType === 'raycast_beam' && (
              <StatSliderField
                fieldId="units.ext.beamRaycastDuration"
                label="Beam Channel Duration"
                labelClassName="text-rose-300"
                value={activeBeamDuration}
                savedValue={savedBeamDuration}
                min={0.3}
                max={10.0}
                step={0.1}
                unit="s"
                onChange={(v) => patchExtDraft(selectedUnit, { beamRaycastDuration: v })}
                onRevert={() =>
                  patchExtDraft(selectedUnit, {
                    beamRaycastDuration: savedExt.beamRaycastDuration ?? 0,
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
              const curVal = readPayloadNum(
                activeCfg,
                param.key,
                resolvePayloadParamFallback(activeDraft, payloadType, param.key, param.default)
              );
              const savVal = readPayloadNum(
                savedCfg,
                param.key,
                resolvePayloadParamFallback(selectedUnit, savedPayloadType, param.key, param.default)
              );
              return (
                <StatSliderField
                  key={param.key}
                  fieldId={`units.ext.payload.${param.key}`}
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
                  onRevert={() => revertPayloadParam(param.key)}
                />
              );
            })}
          </div>
        )}
      </SubsystemCard>

      <div className="flex flex-col gap-4">
        <SubsystemCard
          title="Ballistics & Penetration"
          subtitle="Penetration & Tracking"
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
