// src/components/admin/gameModes/rulesModal/ResourceTiersTab.tsx
// Tab 3: Drifting Resource Tier Table.
import React from 'react';
import type { SPAResource, SPAUnitConfig } from '../../../../services/spaService';
import { formatUnitClassName } from '../../../../utils/unitFormatting';
import { resolveNarrativeMediaUrl } from '../../../../utils/mediaUrl';

export interface ResourceTiersTabProps {
  resources: SPAResource[];
  units: Record<string, SPAUnitConfig>;
}

export const ResourceTiersTab: React.FC<ResourceTiersTabProps> = ({
  resources,
  units,
}) => {
  return (
    <div className="flex flex-col gap-2.5">
      <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
        Drifting Resource Tiers ({resources.length})
      </h3>
      <div className="spa-surface-well border-2 border-[var(--spa-border-dim)] overflow-x-auto select-text">
        <table className="w-full min-w-[600px] text-left text-xs border-collapse">
          <thead className="bg-[rgba(17,22,34,0.88)] text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)] border-b border-[var(--spa-border-dim)]">
            <tr>
              <th className="px-3.5 py-2">Resource</th>
              <th className="px-3 py-2">Tier</th>
              <th className="px-3 py-2">Specialty Harvester</th>
              <th className="px-3 py-2 text-right">$/Unit</th>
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
                  <td className="px-3 py-2 text-right font-mono font-bold text-[var(--spa-emerald)]">
                    ${r.dollarValuePerUnit || r.yieldPerSec}/u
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
