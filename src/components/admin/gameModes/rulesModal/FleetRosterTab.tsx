// src/components/admin/gameModes/rulesModal/FleetRosterTab.tsx
// Tab 2: Enabled Harvesters + Combat & Support Fleet grids.
import React from 'react';
import { Shield } from 'lucide-react';
import type { SPAUnitConfig } from '../../../../services/spaService';
import { getUnitSpriteUrl } from '../../../../utils/unitFormatting';
import { TelemetryWell } from '@/components/ui/tactical';

export interface FleetRosterTabProps {
  harvesters: SPAUnitConfig[];
  combatUnits: SPAUnitConfig[];
}

export const FleetRosterTab: React.FC<FleetRosterTabProps> = ({
  harvesters,
  combatUnits,
}) => {
  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-2.5">
        <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)]">
          Harvester Fleet ({harvesters.length} Enabled)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {harvesters.map((u) => {
            const sprite = getUnitSpriteUrl(u.unitClass);
            return (
              <TelemetryWell
                key={u.unitClass}
                tone="emerald"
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
                    <span className="spa-tabular text-xs font-bold text-[var(--spa-amber-hot)] shrink-0">
                      ${u.resourceCost}
                    </span>
                  </div>
                  <div className="text-[10px] spa-tabular text-[var(--spa-text-secondary)] mt-0.5">
                    {u.weightClass}W · Cap {u.cargoCapacity} ·{' '}
                    {u.harvestRatePerSec}/s · {u.shieldBase}/{u.hullBase} HP
                    {(u.extendedStats?.armorMitigation ?? 0) > 0
                      ? ` · Arm ${Math.round(
                          u.extendedStats.armorMitigation * 100
                        )}%`
                      : ''}
                    {(u.shieldRegenRate ?? 0) > 0
                      ? ` · +${Math.round(u.shieldRegenRate)} Sh/s`
                      : ''}
                  </div>
                </div>
              </TelemetryWell>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-2.5">
        <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
          Combat &amp; Support Fleet ({combatUnits.length} Enabled)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {combatUnits.map((u) => {
            const sprite = getUnitSpriteUrl(u.unitClass);
            return (
              <TelemetryWell
                key={u.unitClass}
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
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-display text-sm font-bold uppercase tracking-wide text-[var(--spa-text-primary)] truncate">
                        {u.displayName}
                      </span>
                      <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-bold">
                        {u.weightClass}W
                      </span>
                    </div>
                    <span className="spa-tabular text-xs font-bold text-[var(--spa-amber-hot)] shrink-0">
                      ${u.resourceCost}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] spa-tabular text-[var(--spa-text-secondary)]">
                    <span>
                      HP:{' '}
                      <strong className="text-[var(--spa-text-primary)]">
                        {u.shieldBase}/{u.hullBase}
                      </strong>
                    </span>
                    <span>
                      Spd:{' '}
                      <strong className="text-[var(--spa-text-primary)]">
                        {u.speed}
                      </strong>
                    </span>
                    <span>
                      Weapon:{' '}
                      <strong className="text-[var(--spa-cyan)] uppercase">
                        {u.canFire
                          ? `${u.projType} (${u.damagePerShot})`
                          : 'Unarmed'}
                      </strong>
                    </span>
                    <span>
                      AI:{' '}
                      <strong className="text-[var(--spa-amber-hot)]">
                        Pilot-Driven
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
