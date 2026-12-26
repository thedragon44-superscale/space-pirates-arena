import React from 'react';
import type { SPAUnitConfig, SPAUnitExtendedStats } from '../../../../services/spaService';
import { StatSliderField, StatSwitchField, SubsystemCard } from '../UnitStatControls';

export interface UnitSensorsTabProps {
  selectedUnit: SPAUnitConfig;
  activeDraft: SPAUnitConfig;
  activeExt: SPAUnitExtendedStats;
  savedExt: SPAUnitExtendedStats;
  patchDraft: (u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => void;
  patchExtDraft: (u: SPAUnitConfig, extPatch: Partial<SPAUnitExtendedStats>) => void;
}

export const UnitSensorsTab: React.FC<UnitSensorsTabProps> = ({
  selectedUnit,
  activeExt,
  savedExt,
  patchExtDraft,
}) => (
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
        onRevert={() => patchExtDraft(selectedUnit, { visionRange: savedExt.visionRange })}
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
        onRevert={() => patchExtDraft(selectedUnit, { sensorRange: savedExt.sensorRange })}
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
        onRevert={() => patchExtDraft(selectedUnit, { aggroRange: savedExt.aggroRange })}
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
        onChange={(v) => patchExtDraft(selectedUnit, { squadCohesionLeashRange: v })}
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
        onChange={(v) => patchExtDraft(selectedUnit, { retreatMoraleThreshold: v })}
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
        onRevert={() => patchExtDraft(selectedUnit, { targetLockTime: savedExt.targetLockTime })}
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
        onChange={(v) => patchExtDraft(selectedUnit, { shieldGatedStealthThreshold: v })}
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
        onChange={(v) => patchExtDraft(selectedUnit, { stealthRecoveryDelaySeconds: v })}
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
          onCheckedChange={(v) => patchExtDraft(selectedUnit, { radarImmunityActive: v })}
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
          onCheckedChange={(v) => patchExtDraft(selectedUnit, { decloakOnActionFlag: v })}
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              decloakOnActionFlag: savedExt.decloakOnActionFlag,
            })
          }
        />
      </div>
    </SubsystemCard>
  </>
);
