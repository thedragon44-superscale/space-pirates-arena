// src/components/store/storefront/dialogs/StoreListingInspectDialog.tsx
import React from 'react';
import { Coins, Eye, ShoppingCart } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import type { PilotProfile } from '../../../../services/pilotAdminService';
import type { PlayerPilotInventory } from '../../../../services/pilotFleetService';
import { type StoreListing, formatSpaceBucks } from '../../../../services/storeService';
import {
  formatDoctrineChoiceCompact,
  formatPerkStatSummary,
} from '../../../../utils/pilotFleetValidation';
import { formatUnitClassName } from '../../../../utils/unitFormatting';
import { PilotCcgCard } from '../../../common/PilotCcgCard';
import { RankSymbolIcon } from '../../../common/RankSymbolIcon';
import type { PilotLookupMaps } from '../storefrontTypes';

export interface StoreListingInspectDialogProps {
  listing: StoreListing | null;
  inventory: PlayerPilotInventory | null;
  lookups: PilotLookupMaps;
  onClose: () => void;
  onAddToCart: (listing: StoreListing) => void;
  onBuyNow: (listing: StoreListing) => void;
}

export const StoreListingInspectDialog: React.FC<StoreListingInspectDialogProps> = ({
  listing,
  inventory,
  lookups,
  onClose,
  onAddToCart,
  onBuyNow,
}) => {
  const {
    pilotsById,
    ranksBySlug,
    factionsByKey,
    doctrinesById,
    skillsById,
    perksById,
    unitModifierRegistryMap,
  } = lookups;

  return (
    <Dialog
      open={Boolean(listing)}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="sm:max-w-2xl border-0 bg-transparent p-0 shadow-none">
        {listing &&
          (() => {
            const isPack = listing.itemType === 'pilot_pack';
            const packCfg = listing.packConfig;
            const listedPilot =
              (listing.pilotId ? pilotsById.get(listing.pilotId) : undefined) ??
              listing.pilot ??
              null;
            const outOfStock =
              listing.stockQuantity !== null &&
              listing.stockQuantity !== undefined &&
              listing.stockQuantity <= 0;
            const pilotDoctrines = listedPilot
              ? (listedPilot.doctrineIds ?? [])
                  .map((id) => doctrinesById.get(id))
                  .filter((d): d is NonNullable<typeof d> => Boolean(d))
              : [];
            const pilotSkills = listedPilot
              ? (listedPilot.skillIds ?? [])
                  .map((id) => skillsById.get(id))
                  .filter((s): s is NonNullable<typeof s> => Boolean(s))
              : [];
            const pilotPerks = listedPilot
              ? (listedPilot.perkIds ?? [])
                  .map((id) => perksById.get(id))
                  .filter((p): p is NonNullable<typeof p> => Boolean(p))
              : [];
            const guaranteedPilots = isPack
              ? (packCfg?.guaranteedPilotIds ?? [])
                  .map((id) => pilotsById.get(id))
                  .filter((p): p is PilotProfile => Boolean(p))
              : [];
            const rankWeightEntries = isPack
              ? Object.entries(packCfg?.rankWeights ?? {}).filter(([, w]) => w > 0)
              : [];
            const totalWeight = rankWeightEntries.reduce((acc, [, w]) => acc + w, 0);

            return (
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent={isPack ? 'cyan' : 'amber'}
                contentClassName="p-5 gap-4 max-h-[85vh] flex flex-col"
              >
                <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
                  <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                    <Eye className="size-3.5" />
                    <span>
                      {isPack ? 'Requisition Pack Drop Manifest' : 'Pilot Dossier & Kit Preview'}
                    </span>
                  </DialogDescription>
                  <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)] flex items-center justify-between gap-2">
                    <span className="truncate">{listing.title}</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 spa-chamfer-sm bg-[rgba(255,157,0,0.14)] border border-[var(--spa-border-amber)] font-mono text-xs font-bold text-[var(--spa-amber-hot)] shrink-0">
                      <Coins className="size-3" />
                      <span>{formatSpaceBucks(listing.priceCents)}</span>
                    </span>
                  </DialogTitle>
                </DialogHeader>

                <ScrollArea className="flex-1 min-h-0 pr-2">
                  {!isPack && listedPilot ? (
                    <div className="flex flex-col sm:flex-row gap-4 items-start">
                      <div className="w-44 sm:w-48 shrink-0 mx-auto sm:mx-0">
                        <PilotCcgCard
                          pilot={listedPilot}
                          rank={ranksBySlug.get(listedPilot.rankSlug)}
                          faction={factionsByKey.get(listedPilot.factionSlug)}
                          doctrinesById={doctrinesById}
                          skillsById={skillsById}
                          perksById={perksById}
                          unitModifierRegistryMap={unitModifierRegistryMap}
                          ownedCount={listing.ownedCount}
                          compact
                        />
                      </div>
                      <div className="flex-1 min-w-0 flex flex-col gap-2.5 font-mono text-xs">
                        {listing.description && (
                          <p className="text-[var(--spa-text-secondary)] font-sans text-xs leading-relaxed">
                            {listing.description}
                          </p>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          <Badge
                            variant="outline"
                            className="rounded-none text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]"
                          >
                            Preferred Hull:{' '}
                            {listedPilot.preferredUnitClass
                              ? formatUnitClassName(listedPilot.preferredUnitClass)
                              : 'Universal'}
                          </Badge>
                          <Badge
                            variant="outline"
                            className="rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]"
                          >
                            Rank:{' '}
                            {ranksBySlug.get(listedPilot.rankSlug)?.displayName ??
                              listedPilot.rankSlug}
                          </Badge>
                        </div>

                        {pilotDoctrines.length > 0 && (
                          <TelemetryWell tone="default" compact label="Doctrines">
                            <div className="flex flex-wrap gap-1">
                              {pilotDoctrines.map((d) => (
                                <span
                                  key={d.doctrineId}
                                  className="px-1.5 py-0.5 spa-surface-bulkhead border border-[var(--spa-border-dim)] text-[10px] text-slate-200"
                                >
                                  {d.displayName || formatDoctrineChoiceCompact(d)}
                                </span>
                              ))}
                            </div>
                          </TelemetryWell>
                        )}

                        {pilotSkills.length > 0 && (
                          <TelemetryWell tone="cyan" compact label="Active Skills">
                            <div className="flex flex-col gap-1">
                              {pilotSkills.map((sk) => (
                                <div key={sk.skillId} className="text-[10.5px]">
                                  <span className="text-[var(--spa-cyan)] font-semibold">
                                    {sk.displayName}
                                  </span>
                                  <span className="text-[var(--spa-text-muted)]">
                                    {' '}
                                    ({Math.round(sk.cooldownSec)}s CD)
                                  </span>
                                  {sk.description && (
                                    <div className="text-[10px] text-slate-300 font-sans">
                                      {sk.description}
                                    </div>
                                  )}
                                </div>
                              ))}
                            </div>
                          </TelemetryWell>
                        )}

                        {pilotPerks.length > 0 && (
                          <TelemetryWell tone="amber" compact label="Passive Perks">
                            <div className="flex flex-col gap-1">
                              {pilotPerks.map((pk) => (
                                <div key={pk.perkId} className="text-[10.5px]">
                                  <span className="text-[var(--spa-amber-hot)] font-semibold">
                                    {pk.displayName}
                                  </span>
                                  <span className="text-slate-300">
                                    {' '}
                                    — {formatPerkStatSummary(pk, unitModifierRegistryMap)}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </TelemetryWell>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3 font-mono text-xs">
                      {listing.description && (
                        <p className="text-[var(--spa-text-secondary)] font-sans text-xs leading-relaxed">
                          {listing.description}
                        </p>
                      )}
                      {packCfg && (
                        <>
                          <div className="flex flex-wrap gap-1.5">
                            <Badge
                              variant="outline"
                              className="rounded-none text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] uppercase"
                            >
                              Mode: {packCfg.packMode.replace('_', ' ')}
                            </Badge>
                            {packCfg.cardsPerPack > 0 && (
                              <Badge
                                variant="outline"
                                className="rounded-none text-[10px] border-slate-700 text-slate-200"
                              >
                                {packCfg.cardsPerPack} Random Pull
                                {packCfg.cardsPerPack === 1 ? '' : 's'}
                              </Badge>
                            )}
                            {packCfg.guaranteedRankSlug && packCfg.guaranteedRankCount > 0 && (
                              <Badge
                                variant="outline"
                                className="rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]"
                              >
                                ★ {packCfg.guaranteedRankCount}x{' '}
                                {ranksBySlug.get(packCfg.guaranteedRankSlug)?.displayName ??
                                  packCfg.guaranteedRankSlug}
                                {packCfg.guaranteedRankExact ? '' : '+'}
                              </Badge>
                            )}
                            <Badge
                              variant="outline"
                              className="rounded-none text-[10px] border-emerald-500/40 text-emerald-300 spa-tabular"
                            >
                              Bonus Materials: +T1:{packCfg.tier1Grant} · T2:{packCfg.tier2Grant} ·
                              T3:{packCfg.tier3Grant}
                            </Badge>
                          </div>

                          {rankWeightEntries.length > 0 && totalWeight > 0 && (
                            <TelemetryWell tone="cyan" compact label="Random Drop Pool Odds">
                              <div className="flex flex-wrap gap-2">
                                {rankWeightEntries.map(([slug, weight]) => {
                                  const pct = ((weight / totalWeight) * 100).toFixed(1);
                                  const rk = ranksBySlug.get(slug);
                                  return (
                                    <div
                                      key={slug}
                                      className="inline-flex items-center gap-1.5 px-2 py-1 spa-surface-bulkhead border border-[var(--spa-border-dim)] text-[11px] spa-tabular"
                                    >
                                      <RankSymbolIcon
                                        symbolKey={rk?.symbolKey}
                                        rankSlug={slug}
                                        primaryColor={rk?.accentColor || undefined}
                                        size={12}
                                      />
                                      <span className="text-slate-200">
                                        {rk?.displayName ?? slug}
                                      </span>
                                      <span className="text-[var(--spa-cyan)] font-bold">
                                        {pct}%
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            </TelemetryWell>
                          )}

                          {guaranteedPilots.length > 0 && (
                            <TelemetryWell
                              tone="amber"
                              compact
                              label={`Guaranteed Pilots (${guaranteedPilots.length})`}
                            >
                              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-1">
                                {guaranteedPilots.map((gp) => (
                                  <PilotCcgCard
                                    key={gp.pilotId}
                                    pilot={gp}
                                    rank={ranksBySlug.get(gp.rankSlug)}
                                    faction={factionsByKey.get(gp.factionSlug)}
                                    doctrinesById={doctrinesById}
                                    skillsById={skillsById}
                                    perksById={perksById}
                                    unitModifierRegistryMap={unitModifierRegistryMap}
                                    ownedCount={inventory?.ownedCounts?.[String(gp.pilotId)]}
                                    compact
                                  />
                                ))}
                              </div>
                            </TelemetryWell>
                          )}
                        </>
                      )}
                    </div>
                  )}
                </ScrollArea>

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[var(--spa-border-dim)]">
                  <ChamferButton type="button" variant="ghost" size="sm" onClick={onClose}>
                    Close
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="telemetry"
                    size="sm"
                    disabled={outOfStock}
                    onClick={() => {
                      onAddToCart(listing);
                      onClose();
                    }}
                  >
                    <ShoppingCart className="size-3.5" />
                    <span>{outOfStock ? 'Sold Out' : 'Add to Cart'}</span>
                  </ChamferButton>
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={outOfStock}
                    onClick={() => {
                      onBuyNow(listing);
                      onClose();
                    }}
                  >
                    <span>Buy Now</span>
                  </ChamferButton>
                </div>
              </TacticalFrame>
            );
          })()}
      </DialogContent>
    </Dialog>
  );
};
