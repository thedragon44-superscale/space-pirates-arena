import React from 'react';
import { DeckButton } from '@/components/admin/ui';
import type { SPAUnitConfig, SPAUnitExtendedStats } from '../../../../services/spaService';
import { isStationaryBase } from '../unitsEditorUtils';
import {
  StatJsonField,
  StatSliderField,
  StatSwitchField,
  SubsystemCard,
} from '../UnitStatControls';

export interface UnitVitalsTabProps {
  selectedUnit: SPAUnitConfig;
  activeDraft: SPAUnitConfig;
  activeExt: SPAUnitExtendedStats;
  savedExt: SPAUnitExtendedStats;
  patchDraft: (u: SPAUnitConfig, patch: Partial<SPAUnitConfig>) => void;
  patchExtDraft: (u: SPAUnitConfig, extPatch: Partial<SPAUnitExtendedStats>) => void;
  onOpenGameModes?: () => void;
  onJsonValidity: (fieldId: string, valid: boolean) => void;
}

export const UnitVitalsTab: React.FC<UnitVitalsTabProps> = ({
  selectedUnit,
  activeDraft,
  activeExt,
  savedExt,
  patchDraft,
  patchExtDraft,
  onOpenGameModes,
  onJsonValidity,
}) => {
  if (isStationaryBase(activeDraft)) {
    return (
      <SubsystemCard
        title="Bank-Health Anchor (Configured Per Game Mode)"
        subtitle="Migrations 022–024 · Resource-Driven Base Vitals"
        accentClass="bg-amber-400"
        fullWidth
      >
        <div className="flex flex-col gap-3 p-1 font-mono text-xs text-slate-300 leading-relaxed">
          <p>
            Stationary Command Bases do not use static shield, hull, regen, or armor pools. At
            match start the server sets the base&apos;s health strictly to the commander&apos;s held
            bank balance (<strong className="text-cyan-300">Start $</strong> /{' '}
            <strong className="text-emerald-300">Victory Goal $</strong>).
          </p>
          <p className="text-[11px] text-slate-400">
            Configure starting bank balance, victory goal, base-raid drop thresholds (
            <code className="text-slate-200">Raid Dmg/Drop</code>,{' '}
            <code className="text-slate-200">Raid Cargo $</code>,{' '}
            <code className="text-slate-200">Cargo Box Color</code>), and point-defense gating per
            mode in <strong className="text-amber-300">Game Modes</strong>. Point-defense turret
            damage, cooldown, and range remain editable in the{' '}
            <strong className="text-slate-200">Weapons</strong> tab.
          </p>
          {onOpenGameModes && (
            <div>
              <DeckButton size="sm" variant="amber" onClick={onOpenGameModes}>
                Open Game Modes →
              </DeckButton>
            </div>
          )}
        </div>
      </SubsystemCard>
    );
  }

  return (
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
          onRevert={() => patchDraft(selectedUnit, { shieldBase: selectedUnit.shieldBase })}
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
          onRevert={() => patchDraft(selectedUnit, { hullBase: selectedUnit.hullBase })}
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
          onRevert={() => patchDraft(selectedUnit, { healRatePerSec: selectedUnit.healRatePerSec })}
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
          onRevert={() => patchDraft(selectedUnit, { maxHealSupply: selectedUnit.maxHealSupply })}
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
          onChange={(v) => patchExtDraft(selectedUnit, { ablativePlatingDurability: v })}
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
            onCheckedChange={(v) => patchExtDraft(selectedUnit, { quadrantShieldingEnabled: v })}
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
            onCheckedChange={(v) => patchExtDraft(selectedUnit, { quadrantShieldPoolsEnabled: v })}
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
            onCheckedChange={(v) => patchExtDraft(selectedUnit, { quadrantHullPoolsEnabled: v })}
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
                asymmetricVulnerabilityEnabled: savedExt.asymmetricVulnerabilityEnabled,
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
          onValidityChange={onJsonValidity}
          onChange={(v) => patchExtDraft(selectedUnit, { subsystemVulnerabilityMask: v })}
          onRevert={() =>
            patchExtDraft(selectedUnit, {
              subsystemVulnerabilityMask: savedExt.subsystemVulnerabilityMask,
            })
          }
        />
      </SubsystemCard>
    </>
  );
};
