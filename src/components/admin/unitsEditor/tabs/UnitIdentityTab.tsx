import React from 'react';
import { Maximize2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { TacticalSelect } from '@/components/admin/ui';
import {
  MAX_SPA_UNIT_SIZE_PX,
  MIN_SPA_UNIT_SIZE_PX,
  type SPAUnitConfig,
  type SPAUnitExtendedStats,
} from '../../../../services/spaService';
import {
  type FleetBenchmarks,
  type UnitDerivedMetrics,
  formatNumberCompact,
  isStationaryBase,
} from '../unitsEditorUtils';
import {
  StatGenericBox,
  StatSliderField,
  StatSwitchField,
  SubsystemCard,
} from '../UnitStatControls';

export interface UnitIdentityTabProps {
  selectedUnit: SPAUnitConfig;
  activeDraft: SPAUnitConfig;
  activeExt: SPAUnitExtendedStats;
  savedExt: SPAUnitExtendedStats;
  patchDraft: (u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => void;
  patchExtDraft: (u: SPAUnitConfig, extPatch: Partial<SPAUnitExtendedStats>) => void;
  activeResolvedPx: number;
  savedResolvedPx: number;
  droneFallbackOptions: Array<{ value: string; label: string; meta?: string }>;
  activeMetrics: UnitDerivedMetrics;
  fleetBenchmarks: FleetBenchmarks;
  onOpenSizeModal: () => void;
}

export const UnitIdentityTab: React.FC<UnitIdentityTabProps> = ({
  selectedUnit,
  activeDraft,
  patchDraft,
  activeResolvedPx,
  savedResolvedPx,
  droneFallbackOptions,
  activeMetrics,
  fleetBenchmarks,
  onOpenSizeModal,
}) => (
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
        <input
          type="text"
          maxLength={64}
          value={activeDraft.displayName}
          onChange={(e) => patchDraft(selectedUnit, { displayName: e.target.value })}
          className="spa-input-deck h-7 w-full px-2 text-xs font-semibold"
        />
      </StatGenericBox>

      <StatGenericBox
        fieldId="units.roleTag"
        label="Role Tag"
        isDirty={activeDraft.roleTag !== selectedUnit.roleTag}
        onRevert={() => patchDraft(selectedUnit, { roleTag: selectedUnit.roleTag })}
      >
        <input
          type="text"
          maxLength={48}
          value={activeDraft.roleTag}
          onChange={(e) => patchDraft(selectedUnit, { roleTag: e.target.value })}
          className="spa-input-deck h-7 w-full px-2 text-xs"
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
          onRevert={() => patchDraft(selectedUnit, { resourceCost: selectedUnit.resourceCost })}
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
        onChange={(v) => patchDraft(selectedUnit, { weightClass: Math.min(10, Math.max(1, v)) })}
        onRevert={() => patchDraft(selectedUnit, { weightClass: selectedUnit.weightClass })}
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
            unitSizePx: Math.min(MAX_SPA_UNIT_SIZE_PX, Math.max(MIN_SPA_UNIT_SIZE_PX, v)),
          })
        }
        onRevert={() => patchDraft(selectedUnit, { unitSizePx: selectedUnit.unitSizePx })}
        extraAction={
          <button
            type="button"
            onClick={onOpenSizeModal}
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
      title="Chassis Role Flags"
      subtitle="Physical Hull Capabilities (AI Governed by Pilots)"
      accentClass="bg-amber-400"
    >
      <div className="rounded border border-cyan-500/35 bg-cyan-950/20 px-3 py-2 font-mono text-[10px] text-cyan-200 leading-relaxed">
        <strong className="text-cyan-100 uppercase">Chassis vs. Brain Split:</strong>{' '}
        <code className="text-amber-300">unit_class</code> governs strictly physical hull stats,
        movement, collision, harvesting/repair hardware, and weapons. All combat AI behavior,
        formations, and doctrines are configured 100% via{' '}
        <strong className="text-amber-200">Pilots</strong>.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <StatSwitchField
          fieldId="units.isHarvester"
          label="Harvester"
          labelClassName="text-emerald-300"
          checked={activeDraft.isHarvester}
          savedChecked={selectedUnit.isHarvester}
          disabled={selectedUnit.isBase}
          onCheckedChange={(checked) => patchDraft(selectedUnit, { isHarvester: checked })}
          onRevert={() => patchDraft(selectedUnit, { isHarvester: selectedUnit.isHarvester })}
        />
        <StatSwitchField
          fieldId="units.isCommandShip"
          label="Command Ship"
          labelClassName="text-amber-300"
          checked={activeDraft.isCommandShip}
          savedChecked={selectedUnit.isCommandShip}
          onCheckedChange={(checked) => patchDraft(selectedUnit, { isCommandShip: checked })}
          onRevert={() => patchDraft(selectedUnit, { isCommandShip: selectedUnit.isCommandShip })}
        />
        <StatSwitchField
          fieldId="units.unifiedVitals"
          label="Unified Vitals"
          labelClassName="text-sky-300"
          checked={activeDraft.unifiedVitals}
          savedChecked={selectedUnit.unifiedVitals}
          disabled={isStationaryBase(selectedUnit)}
          onCheckedChange={(checked) => patchDraft(selectedUnit, { unifiedVitals: checked })}
          onRevert={() => patchDraft(selectedUnit, { unifiedVitals: selectedUnit.unifiedVitals })}
        />
      </div>

      {!selectedUnit.isBase && (
        <StatGenericBox
          fieldId="units.defaultBaseLoopSlug"
          label="Unpiloted Drone Fallback Behavior"
          isDirty={
            (activeDraft.defaultBaseLoopSlug || '') !== (selectedUnit.defaultBaseLoopSlug || '')
          }
          onRevert={() =>
            patchDraft(selectedUnit, {
              defaultBaseLoopSlug: selectedUnit.defaultBaseLoopSlug || '',
            })
          }
        >
          <TacticalSelect
            compact
            accent="cyan"
            value={activeDraft.defaultBaseLoopSlug || '__default__'}
            options={droneFallbackOptions}
            onValueChange={(val) =>
              patchDraft(selectedUnit, {
                defaultBaseLoopSlug: val === '__default__' ? '' : val,
              })
            }
            ariaLabel="Unpiloted Drone Fallback Behavior"
          />
        </StatGenericBox>
      )}

      {/* Live Combat Profile Index */}
      <div className="mt-1 p-3 bg-[#040814]/90 border border-white/[0.08] flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="font-mono text-[10px] uppercase tracking-wider text-slate-300">
            Live Combat Profile Index
          </span>
          <span className="font-mono text-[9px] text-slate-500">Relative to active roster</span>
        </div>
        {(
          [
            {
              label: 'Firepower',
              pct: Math.min(100, Math.round((activeMetrics.burstDps / fleetBenchmarks.maxDps) * 100)),
              readout: `${Math.round(activeMetrics.burstDps)} DPS`,
              barCls: 'bg-amber-400',
              txtCls: 'text-amber-300',
            },
            {
              label: 'Survivability',
              pct: isStationaryBase(activeDraft)
                ? 0
                : Math.min(100, Math.round((activeMetrics.ehp / fleetBenchmarks.maxEhp) * 100)),
              readout: isStationaryBase(activeDraft) ? 'BANK HP' : `${activeMetrics.ehp} EHP`,
              barCls: 'bg-emerald-400',
              txtCls: 'text-emerald-300',
            },
            {
              label: 'Mobility',
              pct: Math.min(
                100,
                Math.round((activeMetrics.mobilityScore / fleetBenchmarks.maxMob) * 100)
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
                Math.round((activeMetrics.sensorScore / fleetBenchmarks.maxSns) * 100)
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
);
