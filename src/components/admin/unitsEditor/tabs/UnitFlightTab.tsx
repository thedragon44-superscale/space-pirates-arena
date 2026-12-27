import React from 'react';
import type { SPAUnitConfig, SPAUnitExtendedStats } from '../../../../services/spaService';
import { StatSliderField, StatSwitchField, SubsystemCard } from '../UnitStatControls';
import { isStationaryBase } from '../unitsEditorUtils';

export interface UnitFlightTabProps {
  selectedUnit: SPAUnitConfig;
  activeDraft: SPAUnitConfig;
  activeExt: SPAUnitExtendedStats;
  savedExt: SPAUnitExtendedStats;
  patchDraft: (u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => void;
  patchExtDraft: (u: SPAUnitConfig, extPatch: Partial<SPAUnitExtendedStats>) => void;
}

export const UnitFlightTab: React.FC<UnitFlightTabProps> = ({
  selectedUnit,
  activeDraft,
  activeExt,
  savedExt,
  patchDraft,
  patchExtDraft,
}) => (
  <>
    <SubsystemCard
      title="Primary Kinematics"
      subtitle="Linear & Rotational Envelope"
      accentClass="bg-sky-400"
    >
      {!isStationaryBase(selectedUnit) && (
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
          onRevert={() => patchDraft(selectedUnit, { speed: selectedUnit.speed })}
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
        onChange={(v) => patchDraft(selectedUnit, { turnRate: Math.max(0.01, v) })}
        onRevert={() => patchDraft(selectedUnit, { turnRate: selectedUnit.turnRate })}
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
        onRevert={() => patchExtDraft(selectedUnit, { strafingSpeed: savedExt.strafingSpeed })}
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
);
