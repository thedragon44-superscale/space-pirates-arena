// src/components/spacePiratesArena/rulesModal/ResourceTiersTab.tsx
// Tab 3: 100% PostgreSQL-driven Drifting Resource Tiers & Live Harvesting/Cargo Economy.
import React from 'react';
import type {
  SPAGameMode,
  SPAResource,
  SPARuleset,
  SPAUnitConfig,
} from '../../../services/spaService';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { TelemetryWell } from '@/components/ui/tactical';

export interface ResourceTiersTabProps {
  resources: SPAResource[];
  units: Record<string, SPAUnitConfig>;
  ruleset?: SPARuleset;
  effectiveMode?: SPAGameMode | null;
}

const formatObjectTypeLabel = (raw: string): string =>
  raw
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());

export const ResourceTiersTab: React.FC<ResourceTiersTabProps> = ({
  resources,
  units,
  ruleset: rs,
  effectiveMode = null,
}) => {
  const rules = effectiveMode?.rules ?? null;
  const harvestersDisabled = rules?.enableHarvesters === false;
  const harvestYieldMult =
    rules?.harvestYieldMult && rules.harvestYieldMult > 0 ? rules.harvestYieldMult : 1;
  const cargoDropPct =
    rules?.cargoDropPctOverride && rules.cargoDropPctOverride > 0
      ? rules.cargoDropPctOverride
      : rs?.cargoDropPct ?? 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
          Drifting Resource Tiers ({resources.length})
        </h3>
        {harvestersDisabled && effectiveMode && (
          <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] font-mono text-[9px] font-bold uppercase">
            Harvesters Disabled in {effectiveMode.displayName}
          </span>
        )}
      </div>

      {rs && (
        <TelemetryWell
          tone={harvestersDisabled ? 'danger' : 'amber'}
          contentClassName="px-3.5 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--spa-text-secondary)] spa-tabular select-text"
        >
          <span>
            Offload Radius:{' '}
            <strong className="text-[var(--spa-cyan)]">{rs.baseOffloadRadius}px</strong>
          </span>
          {rules?.harvesterDeliveryTarget && (
            <span>
              Delivery:{' '}
              <strong className="text-[var(--spa-emerald)] uppercase">
                {rules.harvesterDeliveryTarget.replace(/_/g, ' ')}
              </strong>
            </span>
          )}
          <span>
            Yield Mult:{' '}
            <strong
              className={
                harvestYieldMult !== 1
                  ? 'text-[var(--spa-emerald)]'
                  : 'text-[var(--spa-text-primary)]'
              }
            >
              {harvestYieldMult.toFixed(2)}×
            </strong>
          </span>
          <span>
            Non-Specialty:{' '}
            <strong className="text-[var(--spa-amber-hot)]">
              {Math.round((rs.tuning.nonSpecialtyHarvestMult ?? 0) * 100)}%
            </strong>
          </span>
          <span>
            Cargo Drop:{' '}
            <strong className="text-[var(--spa-text-primary)]">
              {Math.round(cargoDropPct * 100)}% (TTL {rs.cargoDropTtlSec}s)
            </strong>
          </span>
          {rs.fullCargoOffloadBonusPct > 0 && (
            <span>
              Full-Cargo Bonus:{' '}
              <strong className="text-[var(--spa-emerald)]">
                +{Math.round(rs.fullCargoOffloadBonusPct * 100)}%
              </strong>
            </span>
          )}
        </TelemetryWell>
      )}

      <div
        className={`spa-surface-well border-2 border-[var(--spa-border-dim)] overflow-x-auto select-text ${
          harvestersDisabled ? 'opacity-55' : ''
        }`}
      >
        <table className="w-full min-w-[640px] text-left text-xs border-collapse">
          <thead className="bg-[rgba(17,22,34,0.88)] text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)] border-b border-[var(--spa-border-dim)]">
            <tr>
              <th className="px-3.5 py-2">Resource</th>
              <th className="px-3 py-2">Tier</th>
              <th className="px-3 py-2">Specialty Harvester</th>
              <th className="px-3 py-2">Sources</th>
              <th className="px-3 py-2 text-right">
                $/Unit{harvestYieldMult !== 1 ? ` (${harvestYieldMult.toFixed(2)}×)` : ''}
              </th>
              <th className="px-3 py-2 text-right">Max Cargo</th>
              <th className="px-3 py-2 text-right">Weight</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--spa-border-dim)] spa-tabular">
            {resources.map((r) => {
              const specialtyHarvesterName =
                units[r.harvesterUnitClass]?.displayName ||
                formatUnitClassName(r.harvesterUnitClass);
              const iconUrl = resolveNarrativeMediaUrl(r.imageAssetKey);
              const baseVal = r.dollarValuePerUnit || r.yieldPerSec;
              const effVal =
                harvestYieldMult === 1
                  ? baseVal
                  : Math.round(baseVal * harvestYieldMult * 10) / 10;
              const sources =
                r.allowedObjectTypes && r.allowedObjectTypes.length > 0
                  ? r.allowedObjectTypes.map(formatObjectTypeLabel).join(', ')
                  : 'Any';

              return (
                <tr
                  key={r.resourceKey}
                  className="hover:bg-[rgba(16,23,38,0.55)]"
                >
                  <td className="px-3.5 py-2 font-sans font-semibold text-[var(--spa-text-primary)]">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="w-[3px] h-4 shrink-0"
                        style={{ backgroundColor: r.colorHex }}
                      />
                      {iconUrl && (
                        <img
                          src={iconUrl}
                          alt={r.displayName}
                          className="size-5 object-contain shrink-0"
                        />
                      )}
                      {r.displayName}
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-[10px] uppercase text-[var(--spa-text-secondary)]">
                    T{r.tierRank || 1} · {r.tier}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--spa-text-secondary)]">
                    {specialtyHarvesterName}
                  </td>
                  <td className="px-3 py-2 font-mono text-[10px] text-[var(--spa-text-secondary)]">
                    {sources}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-[var(--spa-emerald)]">
                    ${effVal}/u
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-[var(--spa-cyan)]">
                    ${r.maxCargoValue}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-[var(--spa-text-secondary)]">
                    {r.spawnWeight}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
