import React from 'react';
import { TacticalSelect } from '@/components/admin/ui';
import type { SPAUnitConfig, SPAUnitExtendedStats } from '../../../../services/spaService';
import { PAYLOAD_TYPE_OPTIONS, PROJ_TYPE_OPTIONS } from '../unitsEditorUtils';
import {
  StatGenericBox,
  StatJsonField,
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
  onJsonValidity: (fieldId: string, valid: boolean) => void;
}

export const UnitWeaponsTab: React.FC<UnitWeaponsTabProps> = ({
  selectedUnit,
  activeDraft,
  activeExt,
  savedExt,
  patchDraft,
  patchExtDraft,
  onJsonValidity,
}) => (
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
          label="Weapon Payload"
          labelClassName="text-amber-300"
          isDirty={activeExt.weaponPayloadType !== savedExt.weaponPayloadType}
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              weaponPayloadType: savedExt.weaponPayloadType,
            })
          }
        >
          <TacticalSelect
            compact
            value={activeExt.weaponPayloadType || 'kinetic_laser'}
            options={PAYLOAD_TYPE_OPTIONS}
            ariaLabel={`${activeDraft.displayName} Weapon Payload Type`}
            onValueChange={(val) => patchExtDraft(selectedUnit, { weaponPayloadType: val })}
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
        disabled={!activeDraft.canFire}
        onChange={(v) => patchDraft(selectedUnit, { projectileSpeed: Math.max(1, v) })}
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
        onRevert={() => patchDraft(selectedUnit, { optimalRange: selectedUnit.optimalRange })}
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
        onRevert={() => patchDraft(selectedUnit, { maxAmmo: selectedUnit.maxAmmo })}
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
            onRevert={() => patchDraft(selectedUnit, { cryoRadius: selectedUnit.cryoRadius })}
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
          onRevert={() => patchExtDraft(selectedUnit, { maxRange: savedExt.maxRange })}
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
          onChange={(v) => patchExtDraft(selectedUnit, { initialOrdnanceCapacity: v })}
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
        title="Thermal & Power Grid"
        subtitle="Heat Cycle, Burst & Reactor Load"
        accentClass="bg-[var(--spa-danger)]"
        disabledBanner={
          !activeDraft.canFire
            ? 'UNARMED HULL — ENABLE "CAN FIRE" TO ACTIVATE THERMAL GRID'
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
          onChange={(v) => patchExtDraft(selectedUnit, { thermalDissipationRate: v })}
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
          onChange={(v) => patchExtDraft(selectedUnit, { powerGridAllocationWeight: v })}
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
        onValidityChange={onJsonValidity}
        onChange={(v) => patchExtDraft(selectedUnit, { payloadConfig: v })}
        onRevert={() => patchExtDraft(selectedUnit, { payloadConfig: savedExt.payloadConfig })}
      />
    </SubsystemCard>
  </>
);
