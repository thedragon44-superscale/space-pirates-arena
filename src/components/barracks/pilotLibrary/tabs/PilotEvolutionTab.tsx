// src/components/barracks/pilotLibrary/tabs/PilotEvolutionTab.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, PackageOpen, Recycle, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ChamferButton, TelemetryWell } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { useStoreCartStore } from '../../../../config/storeCartStore';
import type {
  PilotEvoEdge,
  PilotProfile,
  PilotRank,
} from '../../../../services/pilotAdminService';
import {
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  dismantlePilotDuplicates,
  evolvePilot,
  openPilotPack,
} from '../../../../services/pilotFleetService';
import { RankSymbolIcon } from '../../../common/RankSymbolIcon';
import type { LibraryBanner } from '../pilotLibraryUtils';

export interface PilotEvolutionTabProps {
  selectedPilot: PilotProfile;
  catalog: PlayerPilotCatalogResponse;
  inventory: PlayerPilotInventory | null;
  pilotsById: Map<number, PilotProfile>;
  ranksBySlug: Map<string, PilotRank>;
  slotLabelByPilotId: Map<number, string>;
  totalPacksOwned: number;
  onSelectPilot: (pilotId: number) => void;
  onInventoryUpdated: (next: PlayerPilotInventory) => void;
  onBanner: (banner: LibraryBanner | null) => void;
}

export const PilotEvolutionTab: React.FC<PilotEvolutionTabProps> = ({
  selectedPilot,
  catalog,
  inventory,
  pilotsById,
  ranksBySlug,
  slotLabelByPilotId,
  totalPacksOwned,
  onSelectPilot,
  onInventoryUpdated,
  onBanner,
}) => {
  const [dismantleQty, setDismantleQty] = useState<number>(1);
  const [busy, setBusy] = useState<boolean>(false);
  const [lastPulledIds, setLastPulledIds] = useState<number[]>([]);

  useEffect(() => {
    setDismantleQty(1);
  }, [selectedPilot.pilotId]);

  const getOwnedCount = (pilotId: number): number | undefined =>
    inventory ? inventory.ownedCounts?.[String(pilotId)] ?? 0 : undefined;

  // Linear evolution chain containing selectedPilot (root -> ... -> apex)
  const linearChain = useMemo(() => {
    const bySource = new Map<number, PilotEvoEdge>();
    const byTarget = new Map<number, PilotEvoEdge>();
    for (const e of catalog.evoEdges) {
      bySource.set(e.sourcePilotId, e);
      byTarget.set(e.targetPilotId, e);
    }

    let rootId = selectedPilot.pilotId;
    const backGuard = new Set<number>([rootId]);
    while (byTarget.has(rootId)) {
      const prevId = byTarget.get(rootId)!.sourcePilotId;
      if (backGuard.has(prevId) || !pilotsById.has(prevId)) break;
      backGuard.add(prevId);
      rootId = prevId;
    }

    const nodes: PilotProfile[] = [pilotsById.get(rootId)!];
    const edges: PilotEvoEdge[] = [];
    let curId = rootId;
    const fwdGuard = new Set<number>([curId]);
    while (bySource.has(curId)) {
      const edge = bySource.get(curId)!;
      const next = pilotsById.get(edge.targetPilotId);
      if (!next || fwdGuard.has(next.pilotId)) break;
      fwdGuard.add(next.pilotId);
      edges.push(edge);
      nodes.push(next);
      curId = next.pilotId;
    }
    return { nodes, edges };
  }, [catalog.evoEdges, pilotsById, selectedPilot]);

  const slottedSet = useMemo(
    () => new Set(inventory?.slottedPilotIds ?? []),
    [inventory?.slottedPilotIds]
  );

  const ownedNumeric = getOwnedCount(selectedPilot.pilotId) ?? 0;
  const excessCount = Math.max(0, ownedNumeric - 1);
  const isSlotted =
    slottedSet.has(selectedPilot.pilotId) || slotLabelByPilotId.has(selectedPilot.pilotId);

  const outgoingEdge = catalog.evoEdges.find((e) => e.sourcePilotId === selectedPilot.pilotId);
  const evoTarget = outgoingEdge ? pilotsById.get(outgoingEdge.targetPilotId) : undefined;
  const evoTargetRank = evoTarget ? ranksBySlug.get(evoTarget.rankSlug) : undefined;

  const needT1 = outgoingEdge?.resourceCosts?.tier1 ?? 0;
  const needT2 = outgoingEdge?.resourceCosts?.tier2 ?? 0;
  const needT3 = outgoingEdge?.resourceCosts?.tier3 ?? 0;
  const minCopiesToEvolve = outgoingEdge
    ? isSlotted
      ? outgoingEdge.dupeCost + 1
      : outgoingEdge.dupeCost
    : 0;

  const canEvolve =
    Boolean(inventory && outgoingEdge && evoTarget && evoTargetRank?.canEvolveInto) &&
    evoTarget?.rankSlug !== 'grand_admiral' &&
    ownedNumeric >= minCopiesToEvolve &&
    (inventory?.resources.tier1 ?? 0) >= needT1 &&
    (inventory?.resources.tier2 ?? 0) >= needT2 &&
    (inventory?.resources.tier3 ?? 0) >= needT3;

  const dismantleYield = inventory ? inventory.dismantleYields?.[selectedPilot.rankSlug] : undefined;

  const syncInventoryAndStore = (nextInv: PlayerPilotInventory) => {
    onInventoryUpdated(nextInv);
    const packsTotal = Object.values(nextInv.packs ?? {}).reduce(
      (a, b) => a + (b > 0 ? b : 0),
      0
    );
    useStoreCartStore.getState().setUnopenedPacksCount(packsTotal);
  };

  const handleOpenPack = async (packSlug: string) => {
    setBusy(true);
    onBanner(null);
    setLastPulledIds([]);
    try {
      const res = await openPilotPack(packSlug);
      syncInventoryAndStore(res.inventory);
      setLastPulledIds(res.pulledPilotIds);
      const pulledNames = res.pulledPilotIds
        .map((id) => pilotsById.get(id)?.name ?? `#${id}`)
        .join(', ');
      onBanner({
        kind: 'ok',
        text: `Opened ${packSlug}: Pulled ${pulledNames} (+T1:${res.bonusResources.tier1} T2:${res.bonusResources.tier2} T3:${res.bonusResources.tier3})`,
      });
      if (res.pulledPilotIds[0]) {
        onSelectPilot(res.pulledPilotIds[0]);
      }
    } catch (err) {
      onBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleEvolve = async () => {
    if (!outgoingEdge) return;
    setBusy(true);
    onBanner(null);
    try {
      const res = await evolvePilot(selectedPilot.pilotId);
      syncInventoryAndStore(res.inventory);
      const tgtName = pilotsById.get(res.targetPilotId)?.name ?? `#${res.targetPilotId}`;
      onBanner({
        kind: 'ok',
        text: `Evolved! Minted ${tgtName} (now x${res.newTargetCount}). Remaining ${selectedPilot.name} copies: x${res.remainingSourceCount}.`,
      });
      onSelectPilot(res.targetPilotId);
    } catch (err) {
      onBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDismantle = async () => {
    const qty = Math.max(1, Math.min(excessCount, dismantleQty));
    setBusy(true);
    onBanner(null);
    try {
      const res = await dismantlePilotDuplicates(selectedPilot.pilotId, qty);
      syncInventoryAndStore(res.inventory);
      setDismantleQty(1);
      onBanner({
        kind: 'ok',
        text: `Dismantled x${res.quantity} ${selectedPilot.name} → +T1:${res.grantedResources.tier1} T2:${res.grantedResources.tier2} T3:${res.grantedResources.tier3} (x${res.remainingCount} remaining).`,
      });
    } catch (err) {
      onBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 pb-2 font-mono text-xs">
      {/* Linear Evolution Chain (root -> ... -> apex) */}
      <TelemetryWell
        tone="default"
        chamfer="sm"
        label="Linear Evolution Chain"
        unit={`${linearChain.nodes.length} Tier${linearChain.nodes.length === 1 ? '' : 's'}`}
        contentClassName="p-2.5 flex flex-wrap items-center gap-2"
      >
        {linearChain.nodes.map((node, idx) => {
          const nodeRank = ranksBySlug.get(node.rankSlug);
          const nodeOwned = getOwnedCount(node.pilotId) ?? 0;
          const isCurrent = node.pilotId === selectedPilot.pilotId;
          const edge = linearChain.edges[idx];
          return (
            <React.Fragment key={node.pilotId}>
              <button
                type="button"
                onClick={() => onSelectPilot(node.pilotId)}
                className={cn(
                  'px-2.5 py-1.5 spa-chamfer-sm border text-left font-mono spa-snap min-w-[132px] cursor-pointer',
                  isCurrent
                    ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)]'
                )}
              >
                <div className="flex items-center justify-between gap-1 text-[10px]">
                  <span className="inline-flex items-center gap-1 text-[var(--spa-amber-hot)] font-semibold">
                    <RankSymbolIcon
                      symbolKey={nodeRank?.symbolKey}
                      rankSlug={node.rankSlug}
                      primaryColor={nodeRank?.accentColor || undefined}
                      secondaryColor={nodeRank?.accentColorSecondary || undefined}
                      size="xs"
                    />
                    <span>{nodeRank?.displayName ?? node.rankSlug}</span>
                  </span>
                  <span
                    className={
                      nodeOwned > 0 ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-text-muted)]'
                    }
                  >
                    x{nodeOwned}
                  </span>
                </div>
                <div className="text-xs font-semibold mt-0.5 truncate text-[var(--spa-text-primary)]">
                  {node.name}
                </div>
                <div className="text-[9px] text-[var(--spa-text-muted)] truncate">
                  #{node.pilotId} · {nodeRank?.brainLayer ?? ''}
                </div>
              </button>

              {edge && (
                <div className="flex flex-col items-center text-[10px] font-mono text-[var(--spa-cyan)] px-1">
                  <ArrowRight className="size-3.5" />
                  <span>{edge.dupeCost}x dupes</span>
                  <span className="text-[9px] text-[var(--spa-text-muted)] spa-tabular">
                    T1:{edge.resourceCosts?.tier1 ?? 0} T2:{edge.resourceCosts?.tier2 ?? 0} T3:
                    {edge.resourceCosts?.tier3 ?? 0}
                  </span>
                </div>
              )}
            </React.Fragment>
          );
        })}
      </TelemetryWell>

      {!inventory ? (
        <TelemetryWell
          tone="default"
          chamfer="sm"
          contentClassName="p-4 text-center text-[11px] text-[var(--spa-text-muted)]"
        >
          Pilot inventory data is unavailable. Reload Barracks to enable Evolution, Dismantle, and
          Campaign Requisition Packs.
        </TelemetryWell>
      ) : (
        <>
          {/* Evolution & Dismantle Action Row */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
            {/* Permanent Evolution */}
            <TelemetryWell
              tone="amber"
              chamfer="sm"
              contentClassName="p-3 flex flex-col justify-between gap-2"
            >
              <div className="flex flex-col gap-1.5">
                <div className="text-xs font-display uppercase font-bold tracking-[0.08em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                  <Sparkles className="size-3.5" />
                  <span>Permanent Evolution</span>
                </div>
                {outgoingEdge && evoTarget ? (
                  <>
                    <div className="text-[11px] text-[var(--spa-text-primary)]">
                      Promote → <strong>{evoTarget.name}</strong> (
                      {evoTargetRank?.displayName ?? evoTarget.rankSlug})
                    </div>
                    <div className="text-[10px] text-[var(--spa-text-secondary)] spa-tabular">
                      Cost: <strong>{outgoingEdge.dupeCost}x</strong> {selectedPilot.name} copies ·
                      T1:{needT1} T2:{needT2} T3:{needT3}
                    </div>
                    <div className="text-[10px] text-[var(--spa-emerald)]">
                      Remaining playable copies after evolution:{' '}
                      <strong>x{Math.max(0, ownedNumeric - outgoingEdge.dupeCost)}</strong>
                      {isSlotted ? ' (slotted: requires ≥1 remaining copy)' : ''}
                    </div>
                  </>
                ) : (
                  <div className="text-[11px] text-[var(--spa-text-secondary)]">
                    {selectedPilot.rankSlug === 'grand_admiral'
                      ? 'Grand Admiral is an SS-Tier apex rank and cannot be obtained via evolution.'
                      : 'No further evolution tier configured for this pilot.'}
                  </div>
                )}
              </div>

              {outgoingEdge && evoTarget && (
                <ChamferButton
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={busy || !canEvolve}
                  onClick={() => void handleEvolve()}
                  className="w-full"
                >
                  <Sparkles className="size-3.5" />
                  <span>Evolve &amp; Mint {evoTargetRank?.abbreviation ?? 'Promoted'}</span>
                </ChamferButton>
              )}
            </TelemetryWell>

            {/* Dismantle Excess Duplicates */}
            <TelemetryWell
              tone="cyan"
              chamfer="sm"
              contentClassName="p-3 flex flex-col justify-between gap-2"
            >
              <div className="flex flex-col gap-1.5">
                <div className="text-xs font-display uppercase font-bold tracking-[0.08em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                  <Recycle className="size-3.5" />
                  <span>Dismantle Excess Duplicates</span>
                </div>
                <div className="text-[10px] text-[var(--spa-text-secondary)]">
                  Excess copies available: <strong>{excessCount}</strong> (1 playable copy always
                  retained)
                </div>
                {dismantleYield && (
                  <div className="text-[10px] text-[var(--spa-cyan)] spa-tabular">
                    Yield per copy: T1:+{dismantleYield.tier1Yield} · T2:+
                    {dismantleYield.tier2Yield} · T3:+{dismantleYield.tier3Yield}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Input
                  type="number"
                  min={1}
                  max={Math.max(1, excessCount)}
                  disabled={excessCount < 1}
                  value={dismantleQty}
                  onChange={(e) =>
                    setDismantleQty(
                      Math.max(
                        1,
                        Math.min(
                          Math.max(1, excessCount),
                          parseInt(e.target.value || '1', 10) || 1
                        )
                      )
                    )
                  }
                  className="h-8 w-20 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                />
                <ChamferButton
                  type="button"
                  size="sm"
                  variant="telemetry"
                  disabled={busy || excessCount < 1}
                  onClick={() => void handleDismantle()}
                  className="flex-1"
                >
                  <Recycle className="size-3.5" />
                  <span>Dismantle Excess</span>
                </ChamferButton>
              </div>
            </TelemetryWell>
          </div>

          {/* Campaign Requisition Packs Strip */}
          <TelemetryWell
            tone="default"
            chamfer="sm"
            contentClassName="p-3 flex flex-col gap-2"
          >
            <div className="text-xs font-display font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)] flex items-center gap-1.5">
              <PackageOpen className="size-3.5" />
              <span>Campaign Requisition Packs ({totalPacksOwned} unopened)</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
              {inventory.packConfigs.map((pc) => {
                const qty = inventory.packs?.[pc.packSlug] ?? 0;
                return (
                  <div
                    key={pc.packSlug}
                    className="spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[rgba(10,14,24,0.92)] p-2.5 flex flex-col justify-between gap-2 font-mono text-xs"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold text-[var(--spa-amber-hot)] truncate">
                          {pc.displayName}
                        </span>
                        <Badge
                          variant="outline"
                          className={
                            qty > 0
                              ? 'rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                              : 'rounded-none text-[10px] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                          }
                        >
                          x{qty}
                        </Badge>
                      </div>
                      <div className="text-[10px] text-[var(--spa-text-secondary)] mt-0.5 spa-tabular">
                        {pc.packMode === 'curated'
                          ? `${pc.guaranteedPilotIds?.length ?? 0} curated`
                          : pc.packMode === 'hybrid'
                          ? `${pc.guaranteedPilotIds?.length ?? 0} fixed + ${pc.cardsPerPack} random`
                          : `${pc.cardsPerPack} random`}{' '}
                        · +T1:{pc.tier1Grant} T2:{pc.tier2Grant} T3:{pc.tier3Grant}
                      </div>
                      {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                        <div className="text-[9px] text-[var(--spa-amber-hot)] mt-0.5">
                          ★ {pc.guaranteedRankCount}x{' '}
                          {ranksBySlug.get(pc.guaranteedRankSlug)?.abbreviation ??
                            pc.guaranteedRankSlug}
                          {pc.guaranteedRankExact ? '' : '+'}
                        </div>
                      )}
                    </div>
                    <ChamferButton
                      type="button"
                      size="xs"
                      variant="primary"
                      disabled={busy || qty < 1}
                      onClick={() => void handleOpenPack(pc.packSlug)}
                      className="w-full"
                    >
                      Open Pack
                    </ChamferButton>
                  </div>
                );
              })}
            </div>

            {lastPulledIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] font-mono">
                <span className="text-[var(--spa-emerald)]">Pulled:</span>
                {lastPulledIds.map((pid, idx) => {
                  const pp = pilotsById.get(pid);
                  return (
                    <button
                      key={`${pid}-${idx}`}
                      type="button"
                      onClick={() => onSelectPilot(pid)}
                      className="px-2 py-0.5 spa-chamfer-sm border border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)] hover:brightness-110 cursor-pointer spa-snap"
                    >
                      {pp ? `${pp.name} (${pp.rankSlug})` : `#${pid}`}
                    </button>
                  );
                })}
              </div>
            )}
          </TelemetryWell>
        </>
      )}
    </div>
  );
};
