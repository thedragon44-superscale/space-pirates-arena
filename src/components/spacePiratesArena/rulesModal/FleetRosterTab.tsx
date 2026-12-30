// src/components/spacePiratesArena/rulesModal/FleetRosterTab.tsx
// Tab 2: 100% PostgreSQL-driven Harvesters + Combat & Support Fleet grids with live mode filters & multipliers.
import React from 'react';
import { Shield } from 'lucide-react';
import type {
  SPAGameMode,
  SPARuleset,
  SPAUnitConfig,
} from '../../../services/spaService';
import { getUnitSpriteUrl } from '../../../utils/unitFormatting';
import { TelemetryWell } from '@/components/ui/tactical';

export interface FleetRosterTabProps {
  harvesters: SPAUnitConfig[];
  combatUnits: SPAUnitConfig[];
  effectiveMode?: SPAGameMode | null;
  ruleset?: SPARuleset;
}

export function isUnitAllowedInMode(
  unit: SPAUnitConfig,
  mode?: SPAGameMode | null
): boolean {
  if (!mode) return true;
  if (mode.rules.enableHarvesters === false && unit.isHarvester) return false;
  const allowed = mode.rules.allowedUnitClasses;
  if (allowed && allowed.length > 0 && !allowed.includes(unit.unitClass)) {
    return false;
  }
  const banned = mode.rules.bannedUnitClasses;
  if (banned && banned.length > 0 && banned.includes(unit.unitClass)) {
    return false;
  }
  return true;
}

const formatRoleLabel = (roleTag?: string): string => {
  if (!roleTag || !roleTag.trim()) return 'Combat';
  return roleTag
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

export const FleetRosterTab: React.FC<FleetRosterTabProps> = ({
  harvesters,
  combatUnits,
  effectiveMode = null,
}) => {
  const rules = effectiveMode?.rules ?? null;
  const isFreeDeploy = Boolean(rules?.freeDeployEnabled);
  const unitCostMult = rules?.unitCostMult && rules.unitCostMult > 0 ? rules.unitCostMult : 1;
  const damageMult = rules?.damageMult && rules.damageMult > 0 ? rules.damageMult : 1;
  const speedMult = rules?.speedMult && rules.speedMult > 0 ? rules.speedMult : 1;
  const flagshipHpMult =
    rules?.flagshipHpMult && rules.flagshipHpMult > 0 ? rules.flagshipHpMult : 1;
  const harvestersDisabledInMode = rules?.enableHarvesters === false;

  const allowedHarvesterCount = harvesters.filter((u) =>
    isUnitAllowedInMode(u, effectiveMode)
  ).length;
  const allowedCombatCount = combatUnits.filter((u) =>
    isUnitAllowedInMode(u, effectiveMode)
  ).length;

  const formatUnitCost = (baseCost: number): string => {
    if (isFreeDeploy) return 'FREE';
    const eff = unitCostMult === 1 ? baseCost : Math.round(baseCost * unitCostMult);
    return `$${eff}`;
  };

  const hasActiveModifiers = Boolean(
    effectiveMode &&
      (isFreeDeploy ||
        unitCostMult !== 1 ||
        damageMult !== 1 ||
        speedMult !== 1 ||
        flagshipHpMult !== 1 ||
        harvestersDisabledInMode ||
        (rules?.allowedUnitClasses && rules.allowedUnitClasses.length > 0) ||
        (rules?.bannedUnitClasses && rules.bannedUnitClasses.length > 0))
  );

  return (
    <div className="flex flex-col gap-5">
      {hasActiveModifiers && effectiveMode && (
        <TelemetryWell
          tone="amber"
          contentClassName="px-3.5 py-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-mono uppercase text-[var(--spa-text-secondary)]"
        >
          <strong className="text-[var(--spa-amber-hot)]">
            {effectiveMode.displayName} Stat Adjustments:
          </strong>
          {isFreeDeploy && <span className="text-[var(--spa-emerald)]">Free Deploy ($0)</span>}
          {!isFreeDeploy && unitCostMult !== 1 && (
            <span>Cost {unitCostMult.toFixed(2)}×</span>
          )}
          {damageMult !== 1 && <span>Damage {damageMult.toFixed(2)}×</span>}
          {speedMult !== 1 && <span>Speed {speedMult.toFixed(2)}×</span>}
          {flagshipHpMult !== 1 && <span>Command HP {flagshipHpMult.toFixed(2)}×</span>}
          {harvestersDisabledInMode && (
            <span className="text-[var(--spa-danger)]">Harvesters Disabled</span>
          )}
          {rules?.allowedUnitClasses && rules.allowedUnitClasses.length > 0 && (
            <span className="text-[var(--spa-cyan)]">
              Whitelist ({rules.allowedUnitClasses.length} classes)
            </span>
          )}
          {rules?.bannedUnitClasses && rules.bannedUnitClasses.length > 0 && (
            <span className="text-[var(--spa-danger)]">
              Restricted ({rules.bannedUnitClasses.length} classes)
            </span>
          )}
        </TelemetryWell>
      )}

      <section className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)]">
            Harvester Fleet (
            {effectiveMode
              ? `${allowedHarvesterCount}/${harvesters.length} Allowed`
              : `${harvesters.length} Enabled`}
            )
          </h3>
          {harvestersDisabledInMode && (
            <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] font-mono text-[9px] font-bold uppercase">
              Disabled in {effectiveMode?.displayName}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {harvesters.map((u) => {
            const sprite = getUnitSpriteUrl(u.unitClass);
            const allowed = isUnitAllowedInMode(u, effectiveMode);
            const effSpeed = Math.round(u.speed * speedMult);
            return (
              <TelemetryWell
                key={u.unitClass}
                tone="emerald"
                className={!allowed ? 'opacity-45' : undefined}
                contentClassName="p-3 flex items-center gap-2.5"
              >
                <div className="size-10 spa-chamfer-sm bg-[var(--spa-surface-void)] border border-[var(--spa-border-emerald)] flex items-center justify-center shrink-0">
                  {sprite ? (
                    <img
                      src={sprite}
                      alt={u.displayName}
                      className="size-7 object-contain"
                      draggable={false}
                    />
                  ) : (
                    <Shield className="size-4 text-[var(--spa-emerald)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 select-text">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                      {u.displayName}
                    </span>
                    <span
                      className={`spa-tabular text-xs font-bold shrink-0 ${
                        isFreeDeploy
                          ? 'text-[var(--spa-emerald)]'
                          : 'text-[var(--spa-amber-hot)]'
                      }`}
                    >
                      {formatUnitCost(u.resourceCost)}
                    </span>
                  </div>
                  <div className="text-[10px] spa-tabular text-[var(--spa-text-secondary)] mt-0.5">
                    {u.weightClass}W · Cap {u.cargoCapacity} · {u.harvestRatePerSec}/s ·
                    Spd {effSpeed} · {u.shieldBase}/{u.hullBase} HP
                    {(u.extendedStats?.armorMitigation ?? 0) > 0
                      ? ` · Arm ${Math.round(u.extendedStats.armorMitigation * 100)}%`
                      : ''}
                    {(u.shieldRegenRate ?? 0) > 0
                      ? ` · +${Math.round(u.shieldRegenRate)} Sh/s`
                      : ''}
                  </div>
                  {!allowed && (
                    <div className="mt-1 font-mono text-[9px] font-bold uppercase text-[var(--spa-danger)]">
                      Restricted in Mode
                    </div>
                  )}
                </div>
              </TelemetryWell>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-2.5">
        <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
          Combat &amp; Support Fleet (
          {effectiveMode
            ? `${allowedCombatCount}/${combatUnits.length} Allowed`
            : `${combatUnits.length} Enabled`}
          )
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {combatUnits.map((u) => {
            const sprite = getUnitSpriteUrl(u.unitClass);
            const allowed = isUnitAllowedInMode(u, effectiveMode);
            const hpMult = u.isCommandShip || u.unitClass === 'flagship' ? flagshipHpMult : 1;
            const effShield = Math.round(u.shieldBase * hpMult);
            const effHull = Math.round(u.hullBase * hpMult);
            const effSpeed = Math.round(u.speed * speedMult);
            const effDmg = Math.round(u.damagePerShot * damageMult);

            return (
              <TelemetryWell
                key={u.unitClass}
                className={!allowed ? 'opacity-45' : undefined}
                contentClassName="p-3 flex items-start gap-3"
              >
                <div className="size-11 spa-chamfer-sm bg-[var(--spa-surface-void)] border border-[var(--spa-border-cyan)] flex items-center justify-center shrink-0">
                  {sprite ? (
                    <img
                      src={sprite}
                      alt={u.displayName}
                      className="size-8 object-contain"
                      draggable={false}
                    />
                  ) : (
                    <Shield className="size-4 text-[var(--spa-cyan)]" />
                  )}
                </div>
                <div className="min-w-0 flex-1 select-text">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-display text-sm font-bold uppercase tracking-wide text-[var(--spa-text-primary)] truncate">
                        {u.displayName}
                      </span>
                      <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-bold">
                        {u.weightClass}W
                      </span>
                      {u.isCommandShip && (
                        <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[9px] font-bold uppercase">
                          CMD
                        </span>
                      )}
                      {!allowed && (
                        <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] text-[9px] font-bold uppercase">
                          Restricted
                        </span>
                      )}
                    </div>
                    <span
                      className={`spa-tabular text-xs font-bold shrink-0 ${
                        isFreeDeploy
                          ? 'text-[var(--spa-emerald)]'
                          : 'text-[var(--spa-amber-hot)]'
                      }`}
                    >
                      {formatUnitCost(u.resourceCost)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] spa-tabular text-[var(--spa-text-secondary)]">
                    <span>
                      Role:{' '}
                      <strong className="text-[var(--spa-amber-hot)]">
                        {formatRoleLabel(u.roleTag)}
                      </strong>
                    </span>
                    <span>
                      HP:{' '}
                      <strong className="text-[var(--spa-text-primary)]">
                        {effShield}/{effHull}
                      </strong>
                    </span>
                    <span>
                      Spd:{' '}
                      <strong className="text-[var(--spa-text-primary)]">
                        {effSpeed}
                      </strong>
                    </span>
                    <span>
                      Weapon:{' '}
                      <strong className="text-[var(--spa-cyan)] uppercase">
                        {u.canFire
                          ? `${u.projType} (${effDmg} / ${u.maxCooldown}t · ${u.projectileRange}px)`
                          : 'Unarmed'}
                      </strong>
                    </span>
                    {u.rallyAuraRadius > 0 && (
                      <span className="text-[var(--spa-emerald)]">
                        {(u.healRatePerSec ?? 0) > 0 && !u.isCommandShip
                          ? `Repair Beam ${u.rallyAuraRadius}px`
                          : `Rally Aura ${u.rallyAuraRadius}px`}
                      </span>
                    )}
                    {u.cryoRadius > 0 && (
                      <span className="text-[var(--spa-cyan)]">
                        Cryo {Math.round(u.cryoSlowFactor * 100)}% (
                        {u.cryoDurationSeconds}s)
                      </span>
                    )}
                    {(u.extendedStats?.armorMitigation ?? 0) > 0 && (
                      <span className="text-[var(--spa-cyan)]">
                        Armor {Math.round(u.extendedStats.armorMitigation * 100)}%
                      </span>
                    )}
                    {u.canFire &&
                      (u.extendedStats?.shieldPenetrationFactor ?? 0) > 0 && (
                        <span className="text-[var(--spa-amber-hot)]">
                          Pen{' '}
                          {Math.round(
                            u.extendedStats.shieldPenetrationFactor * 100
                          )}
                          %
                        </span>
                      )}
                    {(u.shieldRegenRate ?? 0) > 0 && (
                      <span className="text-[var(--spa-cyan)]">
                        +{Math.round(u.shieldRegenRate)} Shld/s
                      </span>
                    )}
                    {(u.healRatePerSec ?? 0) > 0 && (
                      <span className="text-[var(--spa-emerald)]">
                        Heal {Math.round(u.healRatePerSec)}/s
                        {u.maxHealSupply > 0 ? ` (${u.maxHealSupply} sup)` : ''}
                      </span>
                    )}
                  </div>
                </div>
              </TelemetryWell>
            );
          })}
        </div>
      </section>
    </div>
  );
};
