// src/components/store/storefront/UnopenedPacksBay.tsx
import React, { useState } from 'react';
import { AlertTriangle, Check, PackageOpen, RefreshCw, Sparkles, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { countEnabledUnopenedPacks, useStoreCartStore } from '../../../config/storeCartStore';
import type { PilotProfile } from '../../../services/pilotAdminService';
import {
  type PilotPackConfig,
  type PlayerPilotInventory,
  openPilotPack,
} from '../../../services/pilotFleetService';
import { PilotCcgCard } from '../../common/PilotCcgCard';
import type { PilotLookupMaps } from './storefrontTypes';

export interface UnopenedPacksBayProps {
  inventory: PlayerPilotInventory | null;
  totalUnopenedPacks: number;
  packsLoading: boolean;
  packsError: string | null;
  lookups: PilotLookupMaps;
  onRefresh: () => void;
  onInventoryUpdated: (next: PlayerPilotInventory) => void;
  onBrowseCardPacks: () => void;
}

export const UnopenedPacksBay: React.FC<UnopenedPacksBayProps> = ({
  inventory,
  totalUnopenedPacks,
  packsLoading,
  packsError,
  lookups,
  onRefresh,
  onInventoryUpdated,
  onBrowseCardPacks,
}) => {
  const [openingPackSlug, setOpeningPackSlug] = useState<string | null>(null);
  const [packReveal, setPackReveal] = useState<{
    packName: string;
    pulledIds: number[];
    bonus: { tier1: number; tier2: number; tier3: number };
  } | null>(null);
  const [packBanner, setPackBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const { pilotsById, ranksBySlug, factionsByKey, doctrinesById, skillsById, perksById } = lookups;

  const handleOpenPack = async (pc: PilotPackConfig) => {
    if (openingPackSlug) return;
    setOpeningPackSlug(pc.packSlug);
    setPackBanner(null);
    try {
      const res = await openPilotPack(pc.packSlug);
      onInventoryUpdated(res.inventory);
      useStoreCartStore.getState().setUnopenedPacksCount(countEnabledUnopenedPacks(res.inventory));
      setPackReveal({
        packName: pc.displayName,
        pulledIds: res.pulledPilotIds,
        bonus: res.bonusResources,
      });
      setPackBanner({
        kind: 'ok',
        text: `Opened ${pc.displayName}: Pulled ${res.pulledPilotIds.length} pilot card${res.pulledPilotIds.length === 1 ? '' : 's'} (+T1:${res.bonusResources.tier1} T2:${res.bonusResources.tier2} T3:${res.bonusResources.tier3}).`,
      });
    } catch (err) {
      setPackBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to open requisition pack.',
      });
    } finally {
      setOpeningPackSlug(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-5 flex flex-col gap-4">
      {/* Crafting Material Strip */}
      <TacticalFrame
        variant="bulkhead"
        chamfer="sm"
        accent="amber"
        contentClassName="px-4 py-2.5 flex flex-row flex-wrap items-center justify-between gap-3"
      >
        <div className="flex items-center gap-2">
          <PackageOpen className="size-4 text-[var(--spa-amber-hot)] shrink-0" />
          <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)]">
            Unopened Requisition Packs Bay
          </span>
          <Badge
            variant="outline"
            className="rounded-none font-mono text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] spa-tabular"
          >
            {totalUnopenedPacks} Ready
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs spa-tabular">
          <span className="text-[10px] uppercase tracking-wider text-[var(--spa-text-muted)]">
            Crafting Stock:
          </span>
          <span className="px-2 py-0.5 spa-surface-well border border-[var(--spa-border-dim)] text-[var(--spa-text-primary)]">
            T1: <strong>{inventory?.resources.tier1 ?? 0}</strong>
          </span>
          <span className="px-2 py-0.5 spa-surface-well border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
            T2: <strong>{inventory?.resources.tier2 ?? 0}</strong>
          </span>
          <span className="px-2 py-0.5 spa-surface-well border border-purple-500/45 text-purple-300">
            T3: <strong>{inventory?.resources.tier3 ?? 0}</strong>
          </span>
          <ChamferButton
            type="button"
            variant="ghost"
            size="xs"
            disabled={packsLoading}
            onClick={onRefresh}
            title="Refresh pack inventory"
          >
            <RefreshCw className={cn('size-3.5', packsLoading && 'animate-spin')} />
          </ChamferButton>
        </div>
      </TacticalFrame>

      {packBanner && (
        <div
          className={cn(
            'px-3 py-2 spa-chamfer-sm border text-xs font-mono flex items-center gap-2',
            packBanner.kind === 'ok'
              ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
              : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
          )}
        >
          {packBanner.kind === 'ok' ? (
            <Check className="size-3.5 shrink-0" />
          ) : (
            <AlertTriangle className="size-3.5 shrink-0" />
          )}
          <span>{packBanner.text}</span>
        </div>
      )}

      {/* Dedicated Pack Reveal Stage displaying newly pulled intact <PilotCcgCard>s */}
      {packReveal && (
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="amber"
          microgrid
          headerLeft={
            <>
              <Sparkles className="size-3.5 text-[var(--spa-amber-hot)]" />
              <span>Pack Reveal Stage · {packReveal.packName}</span>
            </>
          }
          headerRight={
            <div className="flex items-center gap-2">
              <span className="text-[var(--spa-emerald)] spa-tabular">
                +T1:{packReveal.bonus.tier1} · T2:{packReveal.bonus.tier2} · T3:{packReveal.bonus.tier3}
              </span>
              <ChamferButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => setPackReveal(null)}
              >
                <X className="size-3" />
                <span>Clear Stage</span>
              </ChamferButton>
            </div>
          }
          contentClassName="p-4"
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
            {packReveal.pulledIds.map((pid, idx) => {
              const pilot = pilotsById.get(pid);
              if (!pilot) return null;
              return (
                <PilotCcgCard
                  key={`${pid}-${idx}`}
                  pilot={pilot}
                  rank={ranksBySlug.get(pilot.rankSlug)}
                  faction={factionsByKey.get(pilot.factionSlug)}
                  doctrinesById={doctrinesById}
                  skillsById={skillsById}
                  perksById={perksById}
                  ownedCount={inventory?.ownedCounts?.[String(pid)] ?? 1}
                  compact
                />
              );
            })}
          </div>
        </TacticalFrame>
      )}

      {/* Owned & Configured Requisition Pack Cards */}
      {packsError ? (
        <TacticalFrame
          variant="telemetry"
          chamfer="md"
          accent="amber"
          contentClassName="p-6 flex flex-col items-center gap-2.5 text-center"
        >
          <AlertTriangle className="size-7 text-[var(--spa-danger)]" />
          <div className="font-display text-sm uppercase tracking-wider text-[var(--spa-text-primary)]">
            Unable to Load Requisition Packs
          </div>
          <p className="text-xs font-mono text-[var(--spa-danger)]">{packsError}</p>
          <ChamferButton
            type="button"
            variant="telemetry"
            size="sm"
            disabled={packsLoading}
            onClick={onRefresh}
          >
            <RefreshCw className={cn('size-3.5', packsLoading && 'animate-spin')} />
            <span>Retry</span>
          </ChamferButton>
        </TacticalFrame>
      ) : packsLoading && !inventory ? (
        <div className="py-12 text-center font-mono text-xs text-[var(--spa-text-muted)]">
          Loading Requisition Pack Vault...
        </div>
      ) : !inventory || (inventory.packConfigs ?? []).length === 0 ? (
        <TacticalFrame variant="telemetry" chamfer="md" contentClassName="p-8 text-center gap-2">
          <PackageOpen className="size-8 mx-auto text-[var(--spa-text-muted)]" />
          <div className="font-display text-sm uppercase tracking-wider text-[var(--spa-text-primary)]">
            No Requisition Packs Configured
          </div>
          <p className="text-xs font-mono text-[var(--spa-text-muted)]">
            Purchase Card Packs in the Armory Storefront or earn them through Campaign Operations.
          </p>
        </TacticalFrame>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {inventory.packConfigs.map((pc) => {
            const qty = inventory.packs?.[pc.packSlug] ?? 0;
            const fixedCount = pc.guaranteedPilotIds?.length ?? 0;
            const randCount = pc.cardsPerPack ?? 0;
            const modeBadge =
              pc.packMode === 'curated'
                ? 'Curated'
                : pc.packMode === 'hybrid'
                ? 'Hybrid'
                : 'Random';
            const guaranteedPilots = (pc.guaranteedPilotIds ?? [])
              .map((id) => pilotsById.get(id))
              .filter((p): p is PilotProfile => Boolean(p));

            return (
              <TacticalFrame
                key={pc.packSlug}
                variant="telemetry"
                chamfer="md"
                accent={qty > 0 ? 'amber' : 'none'}
                contentClassName="p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className="rounded-none font-mono text-[9px] uppercase border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]"
                        >
                          {modeBadge}
                        </Badge>
                        {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                          <Badge
                            variant="outline"
                            className="rounded-none font-mono text-[9px] uppercase border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]"
                          >
                            ★ {pc.guaranteedRankCount}x{' '}
                            {ranksBySlug.get(pc.guaranteedRankSlug)?.abbreviation ??
                              pc.guaranteedRankSlug}
                            {pc.guaranteedRankExact ? '' : '+'}
                          </Badge>
                        )}
                      </div>
                      <h3 className="font-display text-sm font-bold uppercase tracking-[0.06em] text-[var(--spa-text-primary)] mt-1.5 truncate">
                        {pc.displayName}
                      </h3>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        'rounded-none font-mono text-xs font-bold spa-tabular shrink-0',
                        qty > 0
                          ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                          : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                      )}
                    >
                      x{qty}
                    </Badge>
                  </div>

                  <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] spa-tabular">
                    {pc.packMode === 'curated'
                      ? `${fixedCount} fixed pilot${fixedCount === 1 ? '' : 's'}`
                      : pc.packMode === 'hybrid'
                      ? `${fixedCount} fixed + ${randCount} random`
                      : `${randCount} random pilot${randCount === 1 ? '' : 's'}`}{' '}
                    · +T1:{pc.tier1Grant} T2:{pc.tier2Grant} T3:{pc.tier3Grant}
                  </div>

                  {guaranteedPilots.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {guaranteedPilots.slice(0, 6).map((gp) => (
                        <span
                          key={gp.pilotId}
                          className="px-1.5 py-0.5 spa-surface-well border border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-primary)]"
                        >
                          {gp.name}
                        </span>
                      ))}
                      {guaranteedPilots.length > 6 && (
                        <span className="px-1.5 py-0.5 font-mono text-[10px] text-[var(--spa-text-muted)]">
                          +{guaranteedPilots.length - 6} more
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
                  {qty > 0 ? (
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="sm"
                      disabled={openingPackSlug === pc.packSlug}
                      onClick={() => void handleOpenPack(pc)}
                      className="w-full"
                    >
                      <PackageOpen className="size-3.5" />
                      <span>
                        {openingPackSlug === pc.packSlug ? 'Opening Pack...' : 'Open Pack'}
                      </span>
                    </ChamferButton>
                  ) : (
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="sm"
                      onClick={onBrowseCardPacks}
                      className="w-full"
                    >
                      <span>Acquire in Card Packs</span>
                    </ChamferButton>
                  )}
                </div>
              </TacticalFrame>
            );
          })}
        </div>
      )}
    </div>
  );
};
