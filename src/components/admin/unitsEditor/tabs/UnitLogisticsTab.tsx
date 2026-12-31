import React from 'react';
import type { SPAUnitConfig, SPAUnitExtendedStats } from '../../../../services/spaService';
import {
  StatJsonField,
  StatSliderField,
  StatSwitchField,
  SubsystemCard,
} from '../UnitStatControls';

export interface UnitLogisticsTabProps {
  selectedUnit: SPAUnitConfig;
  activeDraft: SPAUnitConfig;
  activeExt: SPAUnitExtendedStats;
  savedExt: SPAUnitExtendedStats;
  patchDraft: (u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => void;
  patchExtDraft: (u: SPAUnitConfig, extPatch: Partial<SPAUnitExtendedStats>) => void;
  onJsonValidity: (fieldId: string, valid: boolean) => void;
}

export const UnitLogisticsTab: React.FC<UnitLogisticsTabProps> = ({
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
      title="Harvesting, Aura & Special Systems"
      subtitle="Cargo, Support & Exotic Modules"
      accentClass="bg-[var(--spa-emerald)]"
    >
      {!activeDraft.isHarvester && (
        <div className="spa-hazard-hatch px-2.5 py-1.5 border-2 border-[var(--spa-amber)]/50 font-mono text-[10px] font-bold uppercase text-[var(--spa-amber-hot)]">
          [NON-HARVESTER HULL — HARVESTING FIELDS LOCKED (ENABLE IS_HARVESTER IN IDENTITY TAB)]
        </div>
      )}
      <StatSliderField
        fieldId="units.cargoCapacity"
        label="Cargo Capacity"
        disabled={!activeDraft.isHarvester}
        value={activeDraft.cargoCapacity}
        savedValue={selectedUnit.cargoCapacity}
        min={0}
        max={2000}
        step={10}
        integer
        onChange={(v) => patchDraft(selectedUnit, { cargoCapacity: v })}
        onRevert={() => patchDraft(selectedUnit, { cargoCapacity: selectedUnit.cargoCapacity })}
      />
      <StatSliderField
        fieldId="units.harvestRatePerSec"
        label="Harvest Rate"
        disabled={!activeDraft.isHarvester}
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
        disabled={!activeDraft.isHarvester}
        value={activeExt.resourceHarvestingType}
        savedValue={savedExt.resourceHarvestingType}
        min={0}
        max={10}
        step={1}
        integer
        onChange={(v) => patchExtDraft(selectedUnit, { resourceHarvestingType: v })}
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
        onChange={(v) => patchExtDraft(selectedUnit, { gravitonVortexDuration: v })}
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
          label="Requires Recon Telemetry"
          checked={activeExt.requiresReconTelemetry}
          savedChecked={savedExt.requiresReconTelemetry}
          onCheckedChange={(v) => patchExtDraft(selectedUnit, { requiresReconTelemetry: v })}
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              requiresReconTelemetry: savedExt.requiresReconTelemetry,
            })
          }
        />
        <StatSwitchField
          fieldId="units.ext.requiresAnchorDrone"
          label="Requires Anchor Drone"
          checked={activeExt.requiresAnchorDrone}
          savedChecked={savedExt.requiresAnchorDrone}
          onCheckedChange={(v) => patchExtDraft(selectedUnit, { requiresAnchorDrone: v })}
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              requiresAnchorDrone: savedExt.requiresAnchorDrone,
            })
          }
        />
        <StatSwitchField
          fieldId="units.ext.requiresReconAnchor"
          label="Requires Recon Anchor"
          checked={activeExt.requiresReconAnchor}
          savedChecked={savedExt.requiresReconAnchor}
          onCheckedChange={(v) => patchExtDraft(selectedUnit, { requiresReconAnchor: v })}
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              requiresReconAnchor: savedExt.requiresReconAnchor,
            })
          }
        />
        <StatSwitchField
          fieldId="units.ext.isStationaryAfterDeployment"
          label="Stationary After Deploy"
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
          onCheckedChange={(v) => patchExtDraft(selectedUnit, { isStationaryLandmarkBound: v })}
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
          onCheckedChange={(v) => patchExtDraft(selectedUnit, { salvageableUponDestruction: v })}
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
          onCheckedChange={(v) => patchExtDraft(selectedUnit, { portDockingBayStatus: v })}
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              portDockingBayStatus: savedExt.portDockingBayStatus,
            })
          }
        />
        <StatSwitchField
          fieldId="units.ext.starboardDeploymentBayStatus"
          label="Starboard Deployment Bay"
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
          label="Emergency Warp Evacuation"
          checked={activeExt.emergencyWarpEvacuationTarget}
          savedChecked={savedExt.emergencyWarpEvacuationTarget}
          onCheckedChange={(v) =>
            patchExtDraft(selectedUnit, { emergencyWarpEvacuationTarget: v })
          }
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              emergencyWarpEvacuationTarget: savedExt.emergencyWarpEvacuationTarget,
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
          onValidityChange={onJsonValidity}
          onChange={(v) => patchExtDraft(selectedUnit, { repairResourceRequirementMask: v })}
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              repairResourceRequirementMask: savedExt.repairResourceRequirementMask,
            })
          }
        />
        <StatJsonField
          fieldId="units.ext.wreckageProfile"
          label="Wreckage Profile"
          unitKey={selectedUnit.unitClass}
          value={activeExt.wreckageProfile}
          savedValue={savedExt.wreckageProfile}
          onValidityChange={onJsonValidity}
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
);
