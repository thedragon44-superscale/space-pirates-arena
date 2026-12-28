// src/components/spacePiratesArena/PilotInspectEvoModal.tsx
// Pilot Inspection Card + Full Linear Evo-Tree Preview Modal + Packs & Excess Duplicate Dismantle.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  GitBranch,
  PackageOpen,
  Recycle,
  Shield,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame, TacticalSelect } from '@/components/ui/tactical';
import type { PilotEvoEdge, PilotProfile } from '../../services/pilotAdminService';
import {
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  dismantlePilotDuplicates,
  evolvePilot,
  openPilotPack,
} from '../../services/pilotFleetService';
import {
  formatDoctrineCategoryName,
  formatDoctrineChoiceDetail,
  formatRankEchelonScope,
  sortDoctrinesByEchelon,
} from '../../utils/pilotFleetValidation';
import { formatUnitClassName } from '../../utils/unitFormatting';
import {
  buildUnitModifierRegistryMap,
  formatPerkModifierSummary,
  formatSkillModifierSummary,
} from '../../utils/unitStatModifiers';
import { PilotCcgCard } from '../common/PilotCcgCard';
import { RankSymbolIcon } from '../common/RankSymbolIcon';

export interface PilotInspectEvoModalProps {
  open: boolean;
  initialPilotId: number | null;
  catalog: PlayerPilotCatalogResponse;
  inventory: PlayerPilotInventory;
  onInventoryUpdated: (next: PlayerPilotInventory) => void;
  onClose: () => void;
}

export const PilotInspectEvoModal: React.FC<PilotInspectEvoModalProps> = ({
  open,
  initialPilotId,
  catalog,
  inventory,
  onInventoryUpdated,
  onClose,
}) => {
  const [selectedPilotId, setSelectedPilotId] = useState<number>(
    initialPilotId ?? catalog.pilots[0]?.pilotId ?? 0
  );
  const [dismantleQty, setDismantleQty] = useState<number>(1);
  const [busy, setBusy] = useState<boolean>(false);
  const [banner, setBanner] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [lastPulledIds, setLastPulledIds] = useState<number[]>([]);

  const firstPilotIdRef = useRef<number>(catalog.pilots[0]?.pilotId ?? 0);
  firstPilotIdRef.current = catalog.pilots[0]?.pilotId ?? 0;
  const wasOpenRef = useRef<boolean>(false);

  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (justOpened) {
      setSelectedPilotId(initialPilotId ?? firstPilotIdRef.current);
      setDismantleQty(1);
      setBanner(null);
      setLastPulledIds([]);
    }
  }, [open, initialPilotId]);

  useEffect(() => {
    setDismantleQty(1);
  }, [selectedPilotId]);

  const pilotsById = useMemo(
    () => new Map(catalog.pilots.map((p) => [p.pilotId, p])),
    [catalog.pilots]
  );
  const ranksBySlug = useMemo(
    () => new Map(catalog.ranks.map((r) => [r.rankSlug, r])),
    [catalog.ranks]
  );
  const factionsByKey = useMemo(
    () => new Map((catalog.factions ?? []).map((f) => [f.nationKey, f])),
    [catalog.factions]
  );
  const doctrinesById = useMemo(
    () => new Map(catalog.doctrines.map((d) => [d.doctrineId, d])),
    [catalog.doctrines]
  );
  const skillsById = useMemo(
    () => new Map(catalog.skills.map((s) => [s.skillId, s])),
    [catalog.skills]
  );
  const perksById = useMemo(
    () => new Map(catalog.perks.map((p) => [p.perkId, p])),
    [catalog.perks]
  );
  const unitModifierRegistryMap = useMemo(
    () => buildUnitModifierRegistryMap(catalog.unitModifierRegistry),
    [catalog.unitModifierRegistry]
  );

  const slottedSet = useMemo(
    () => new Set(inventory.slottedPilotIds ?? []),
    [inventory.slottedPilotIds]
  );

  const getOwnedCount = (pilotId: number): number =>
    inventory.ownedCounts?.[String(pilotId)] ?? 0;

  // Build full linear evo chain containing selectedPilotId (root -> ... -> apex)
  const linearChain = useMemo(() => {
    const bySource = new Map<number, PilotEvoEdge>();
    const byTarget = new Map<number, PilotEvoEdge>();
    for (const e of catalog.evoEdges) {
      bySource.set(e.sourcePilotId, e);
      byTarget.set(e.targetPilotId, e);
    }

    const startPilot = pilotsById.get(selectedPilotId);
    if (!startPilot) return { nodes: [] as PilotProfile[], edges: [] as PilotEvoEdge[] };

    // Walk backward to root
    let rootId = startPilot.pilotId;
    const backGuard = new Set<number>([rootId]);
    while (byTarget.has(rootId)) {
      const prevId = byTarget.get(rootId)!.sourcePilotId;
      if (backGuard.has(prevId) || !pilotsById.has(prevId)) break;
      backGuard.add(prevId);
      rootId = prevId;
    }

    // Walk forward to terminal apex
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
  }, [catalog.evoEdges, pilotsById, selectedPilotId]);

  if (!open) return null;

  const pilot = pilotsById.get(selectedPilotId);
  const rank = pilot ? ranksBySlug.get(pilot.rankSlug) : undefined;
  const ownedCount = pilot ? getOwnedCount(pilot.pilotId) : 0;
  const excessCount = Math.max(0, ownedCount - 1);
  const isSlotted = pilot ? slottedSet.has(pilot.pilotId) : false;

  const outgoingEdge = pilot
    ? catalog.evoEdges.find((e) => e.sourcePilotId === pilot.pilotId)
    : undefined;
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

  const evoBlockReasons: string[] = [];
  if (outgoingEdge && evoTarget) {
    if (!evoTargetRank?.canEvolveInto || evoTarget.rankSlug === 'grand_admiral') {
      evoBlockReasons.push('Target rank cannot be obtained via evolution');
    }
    if (ownedCount < minCopiesToEvolve) {
      evoBlockReasons.push(
        `Need ${minCopiesToEvolve} copies (own ${ownedCount}${isSlotted ? ', keeping 1 slotted copy' : ''})`
      );
    }
    if (inventory.resources.tier1 < needT1) {
      evoBlockReasons.push(`Need ${needT1 - inventory.resources.tier1} more T1`);
    }
    if (inventory.resources.tier2 < needT2) {
      evoBlockReasons.push(`Need ${needT2 - inventory.resources.tier2} more T2`);
    }
    if (inventory.resources.tier3 < needT3) {
      evoBlockReasons.push(`Need ${needT3 - inventory.resources.tier3} more T3`);
    }
  }

  const canEvolve =
    Boolean(pilot && outgoingEdge && evoTarget && evoTargetRank?.canEvolveInto) &&
    evoTarget?.rankSlug !== 'grand_admiral' &&
    ownedCount >= minCopiesToEvolve &&
    inventory.resources.tier1 >= needT1 &&
    inventory.resources.tier2 >= needT2 &&
    inventory.resources.tier3 >= needT3;

  const dismantleYield = pilot ? inventory.dismantleYields?.[pilot.rankSlug] : undefined;

  const totalPacksOwned = Object.values(inventory.packs ?? {}).reduce((a, b) => a + b, 0);

  const handleOpenPack = async (packSlug: string) => {
    setBusy(true);
    setBanner(null);
    setLastPulledIds([]);
    try {
      const res = await openPilotPack(packSlug);
      onInventoryUpdated(res.inventory);
      setLastPulledIds(res.pulledPilotIds);
      const pulledNames = res.pulledPilotIds
        .map((id) => pilotsById.get(id)?.name ?? `#${id}`)
        .join(', ');
      setBanner({
        kind: 'ok',
        text: `Opened ${packSlug}: Pulled ${pulledNames} (+T1:${res.bonusResources.tier1} T2:${res.bonusResources.tier2} T3:${res.bonusResources.tier3})`,
      });
      if (res.pulledPilotIds[0]) {
        setSelectedPilotId(res.pulledPilotIds[0]);
      }
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleEvolve = async () => {
    if (!pilot || !outgoingEdge) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await evolvePilot(pilot.pilotId);
      onInventoryUpdated(res.inventory);
      const tgtName = pilotsById.get(res.targetPilotId)?.name ?? `#${res.targetPilotId}`;
      setBanner({
        kind: 'ok',
        text: `Evolved! Minted ${tgtName} (now x${res.newTargetCount}). Remaining ${pilot.name} copies: x${res.remainingSourceCount}.`,
      });
      setSelectedPilotId(res.targetPilotId);
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleDismantle = async () => {
    if (!pilot) return;
    const qty = Math.max(1, Math.min(excessCount, dismantleQty));
    setBusy(true);
    setBanner(null);
    try {
      const res = await dismantlePilotDuplicates(pilot.pilotId, qty);
      onInventoryUpdated(res.inventory);
      setDismantleQty(1);
      setBanner({
        kind: 'ok',
        text: `Dismantled x${res.quantity} ${pilot.name} → +T1:${res.grantedResources.tier1} T2:${res.grantedResources.tier2} T3:${res.grantedResources.tier3} (x${res.remainingCount} remaining).`,
      });
    } catch (err) {
      setBanner({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent
        showCloseButton={false}
        className="w-[95vw] sm:max-w-5xl max-w-5xl max-h-[90vh] p-0 border-0 bg-transparent shadow-none flex flex-col"
      >
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="amber"
          className="w-full max-h-[90vh] shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
          contentClassName="p-4 gap-3 flex flex-col min-h-0"
        >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2.5">
          <div className="font-mono">
            <DialogTitle className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--spa-amber-hot)] flex items-center gap-2">
              <GitBranch className="size-4" />
              Pilot Inspection, Linear Evolution Tree &amp; Supply Packs
            </DialogTitle>
            <DialogDescription className="text-[11px] text-[var(--spa-text-secondary)] spa-tabular">
              Tier 1: <strong className="text-[var(--spa-text-primary)]">{inventory.resources.tier1}</strong> · Tier 2:{' '}
              <strong className="text-[var(--spa-cyan)]">{inventory.resources.tier2}</strong> · Tier 3:{' '}
              <strong className="text-purple-300">{inventory.resources.tier3}</strong> · Packs:{' '}
              <strong className="text-[var(--spa-amber-hot)]">{totalPacksOwned}</strong>
            </DialogDescription>
          </div>
          <ChamferButton
            type="button"
            size="xs"
            variant="ghost"
            onClick={onClose}
            aria-label="Close Pilot Inspection"
            className="w-7"
          >
            <X className="size-4" />
          </ChamferButton>
        </div>

        {banner && (
          <div
            className={`px-3 py-2 spa-chamfer-sm border text-xs font-mono flex items-center gap-2 ${
              banner.kind === 'ok'
                ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
            }`}
          >
            {banner.kind === 'ok' ? (
              <Check className="size-3.5 shrink-0" />
            ) : (
              <AlertTriangle className="size-3.5 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
        )}

        <ScrollArea className="flex-1 min-h-0 pr-2">
          <div className="flex flex-col gap-4 pb-2">
            {/* 1. Unopened Pilot Packs Strip */}
            <TacticalFrame variant="telemetry" chamfer="sm" accent="none" contentClassName="p-3 flex flex-col gap-2">
              <div className="text-xs font-display font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                <PackageOpen className="size-3.5" />
                Campaign Requisition Packs ({totalPacksOwned} unopened)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {inventory.packConfigs.map((pc) => {
                  const qty = inventory.packs?.[pc.packSlug] ?? 0;
                  return (
                    <div
                      key={pc.packSlug}
                      className="spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-2.5 flex flex-col justify-between gap-2 font-mono text-xs"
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
                        <div className="text-[10px] text-[var(--spa-text-secondary)] mt-0.5">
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
                        onClick={() => setSelectedPilotId(pid)}
                        className="px-2 py-0.5 spa-chamfer-sm border border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)] hover:brightness-110 cursor-pointer"
                      >
                        {pp ? `${pp.name} (${pp.rankSlug})` : `#${pid}`}
                      </button>
                    );
                  })}
                </div>
              )}
            </TacticalFrame>

            {/* 2. Pilot Selector + Full Linear Evo-Tree Preview */}
            <TacticalFrame variant="telemetry" chamfer="sm" accent="none" contentClassName="p-3 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-display font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
                  Full Linear Evolution Tree Preview
                </span>
                <TacticalSelect
                  compact
                  searchable
                  accent="amber"
                  ariaLabel="Select Pilot to Inspect"
                  value={String(selectedPilotId)}
                  onValueChange={(val) => setSelectedPilotId(parseInt(val, 10) || 0)}
                  options={catalog.pilots.map((p) => ({
                    value: String(p.pilotId),
                    label: `#${p.pilotId} ${p.name}`,
                    badge: p.rankSlug,
                    metaRight: `x${getOwnedCount(p.pilotId)}`,
                  }))}
                  className="w-64 sm:w-80"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 p-3 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)]">
                {linearChain.nodes.map((node, idx) => {
                  const nodeRank = ranksBySlug.get(node.rankSlug);
                  const nodeOwned = getOwnedCount(node.pilotId);
                  const isCurrent = node.pilotId === selectedPilotId;
                  const edge = linearChain.edges[idx];
                  return (
                    <React.Fragment key={node.pilotId}>
                      <button
                        type="button"
                        onClick={() => setSelectedPilotId(node.pilotId)}
                        className={`px-3 py-2 spa-chamfer-sm border text-left font-mono spa-snap min-w-[132px] cursor-pointer ${
                          isCurrent
                            ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] shadow'
                            : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)]'
                        }`}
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
                          <span className={nodeOwned > 0 ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-text-muted)]'}>
                            x{nodeOwned}
                          </span>
                        </div>
                        <div className="text-xs font-semibold mt-1 truncate text-[var(--spa-text-primary)]">{node.name}</div>
                        <div className="text-[9px] text-[var(--spa-text-muted)] truncate">
                          #{node.pilotId}
                          {nodeRank ? ` · ${formatRankEchelonScope(nodeRank)}` : ''}
                        </div>
                      </button>

                      {edge && (
                        <div className="flex flex-col items-center text-[10px] font-mono text-[var(--spa-cyan)] px-1">
                          <ArrowRight className="size-4" />
                          <span>{edge.dupeCost}x dupes</span>
                          <span className="text-[9px] text-[var(--spa-text-muted)]">
                            T1:{edge.resourceCosts?.tier1 ?? 0} T2:{edge.resourceCosts?.tier2 ?? 0} T3:
                            {edge.resourceCosts?.tier3 ?? 0}
                          </span>
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </TacticalFrame>

            {/* 3. Inspected Pilot Card + Kit Breakdown + Evolution & Dismantle Actions */}
            {pilot && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 font-mono text-xs items-start">
                {/* Full-Scale 2:3 Pilot CCG Card */}
                <div className="lg:col-span-3 max-w-[240px] mx-auto w-full">
                  <PilotCcgCard
                    pilot={pilot}
                    rank={rank}
                    faction={factionsByKey.get(pilot.factionSlug)}
                    doctrinesById={doctrinesById}
                    skillsById={skillsById}
                    perksById={perksById}
                    ownedCount={ownedCount}
                    slottedLabel={isSlotted ? 'SLOTTED' : null}
                  />
                </div>

                {/* Kit Breakdown */}
                <TacticalFrame
                  variant="telemetry"
                  chamfer="sm"
                  accent="none"
                  className="lg:col-span-5"
                  contentClassName="p-3.5 flex flex-col gap-2.5"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                    <div>
                      <div className="text-sm font-bold text-[var(--spa-text-primary)] flex items-center gap-2">
                        <Shield className="size-4 text-[var(--spa-cyan)]" />
                        {pilot.name}
                        <Badge variant="outline" className="rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                          {rank?.displayName ?? pilot.rankSlug}
                        </Badge>
                      </div>
                      <div className="text-[10px] text-[var(--spa-text-secondary)] mt-0.5">
                        #{pilot.pilotId} · Faction: {pilot.factionSlug} · Placement:{' '}
                        {pilot.formationPlacementPref} · Pref Hull:{' '}
                        {pilot.preferredUnitClass
                          ? formatUnitClassName(pilot.preferredUnitClass)
                          : 'Universal'}
                      </div>
                    </div>
                    <Badge
                      variant="outline"
                      className={
                        ownedCount > 0
                          ? 'rounded-none border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                          : 'rounded-none border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                      }
                    >
                      Owned: x{ownedCount}
                      {isSlotted ? ' (Slotted)' : ''}
                    </Badge>
                  </div>

                  {pilot.commandShipAuxCap > 0 && (
                    <div className="px-2.5 py-1.5 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[11px] text-[var(--spa-amber-hot)]">
                      Command Ship Auxiliaries: up to <strong>{pilot.commandShipAuxCap}</strong>{' '}
                      {formatUnitClassName(pilot.commandShipAuxUnitClass)} (persist across Command Ship deaths)
                    </div>
                  )}

                  <div>
                    <div className="text-[10px] uppercase text-[var(--spa-cyan)] mb-1">Doctrines</div>
                    <div className="flex flex-wrap gap-1.5">
                      {rank?.isFlagshipOnly ||
                      rank?.commandScope === 'flagship' ||
                      pilot.rankSlug === 'grand_admiral' ? (
                        <span className="text-[10px] text-[var(--spa-text-muted)]">
                          Player-controlled Flagship (no AI doctrines)
                        </span>
                      ) : (pilot.doctrineIds ?? []).length === 0 ? (
                        <span className="text-[10px] text-[var(--spa-text-muted)]">
                          Squad Base Loop fallback
                        </span>
                      ) : (
                        sortDoctrinesByEchelon(
                          pilot.doctrineIds
                            .map((id) => doctrinesById.get(id))
                            .filter((d): d is NonNullable<typeof d> => Boolean(d))
                        ).map((d) => (
                          <Badge
                            key={d.doctrineId}
                            variant="outline"
                            className="rounded-none text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]"
                          >
                            {formatDoctrineCategoryName(d.brainLayer)}: {formatDoctrineChoiceDetail(d)}
                          </Badge>
                        ))
                      )}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] uppercase text-[var(--spa-emerald)] mb-1">Active Skills</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(pilot.skillIds ?? []).length === 0 && (
                        <span className="text-[10px] text-[var(--spa-text-muted)]">None</span>
                      )}
                      {(pilot.skillIds ?? []).map((id) => {
                        const s = skillsById.get(id);
                        return (
                          <Badge key={id} variant="outline" className="rounded-none text-[10px] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]">
                            {s
                              ? `${s.displayName} (${formatSkillModifierSummary(s, unitModifierRegistryMap)} · ${s.cooldownSec}s CD)`
                              : `Skill #${id}`}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] uppercase text-purple-300 mb-1">Passives &amp; Perks</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(pilot.perkIds ?? []).length === 0 && (
                        <span className="text-[10px] text-[var(--spa-text-muted)]">None</span>
                      )}
                      {(pilot.perkIds ?? []).map((id) => {
                        const p = perksById.get(id);
                        return (
                          <Badge key={id} variant="outline" className="rounded-none text-[10px] border-purple-500/40 text-purple-200">
                            {p
                              ? `${p.displayName} (${formatPerkModifierSummary(p, unitModifierRegistryMap)})`
                              : `Perk #${id}`}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>
                </TacticalFrame>

                {/* Evolution + Dismantle Action Cards */}
                <div className="lg:col-span-4 flex flex-col gap-3">
                  {/* Permanent Evolution */}
                  <TacticalFrame variant="well" chamfer="sm" accent="amber" contentClassName="p-3.5 flex flex-col gap-2">
                    <div className="text-xs font-display uppercase font-bold tracking-[0.08em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                      <Sparkles className="size-3.5" />
                      Permanent Evolution
                    </div>
                    {outgoingEdge && evoTarget ? (
                      <>
                        <div className="text-[11px] text-[var(--spa-text-primary)]">
                          Promote → <strong>{evoTarget.name}</strong> ({evoTargetRank?.displayName ?? evoTarget.rankSlug})
                        </div>
                        <div className="text-[10px] text-[var(--spa-text-secondary)]">
                          Cost: <strong>{outgoingEdge.dupeCost}x</strong> {pilot.name} copies · T1:{needT1}{' '}
                          T2:{needT2} T3:{needT3}
                        </div>
                        <div className="text-[10px] text-[var(--spa-emerald)]">
                          Remaining playable {pilot.name} copies after evolution:{' '}
                          <strong>x{Math.max(0, ownedCount - outgoingEdge.dupeCost)}</strong>
                          {isSlotted ? ' (slotted: requires ≥1 remaining copy)' : ''}
                        </div>
                        <ChamferButton
                          type="button"
                          size="sm"
                          variant="primary"
                          disabled={busy || !canEvolve}
                          onClick={() => void handleEvolve()}
                          className="w-full mt-1"
                        >
                          <Sparkles className="size-3.5" />
                          <span>Evolve &amp; Mint {evoTargetRank?.abbreviation ?? 'Promoted'}</span>
                        </ChamferButton>
                        {!canEvolve && evoBlockReasons.length > 0 && (
                          <div className="text-[10px] font-mono text-[var(--spa-amber-hot)]">
                            Blocked: {evoBlockReasons.join(' · ')}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-[11px] text-[var(--spa-text-secondary)]">
                        {pilot.rankSlug === 'grand_admiral'
                          ? 'Grand Admiral is an SS-Tier apex rank and cannot be obtained via evolution.'
                          : 'No further evolution tier configured for this pilot.'}
                      </div>
                    )}
                  </TacticalFrame>

                  {/* Excess Duplicate Dismantle */}
                  <TacticalFrame variant="well" chamfer="sm" accent="cyan" contentClassName="p-3.5 flex flex-col gap-2">
                    <div className="text-xs font-display uppercase font-bold tracking-[0.08em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                      <Recycle className="size-3.5" />
                      Dismantle Excess Duplicates
                    </div>
                    <div className="text-[10px] text-[var(--spa-text-secondary)]">
                      Excess copies available: <strong>{excessCount}</strong> (1 playable copy always retained)
                    </div>
                    {dismantleYield && (
                      <div className="text-[10px] text-[var(--spa-cyan)]">
                        Yield per copy: T1:+{dismantleYield.tier1Yield} · T2:+{dismantleYield.tier2Yield} · T3:+
                        {dismantleYield.tier3Yield}
                      </div>
                    )}
                    <div className="flex items-center gap-2 mt-1">
                      <Input
                        type="number"
                        min={1}
                        max={Math.max(1, excessCount)}
                        disabled={excessCount < 1}
                        value={dismantleQty === 0 ? '' : dismantleQty}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          if (raw === '') {
                            setDismantleQty(0);
                            return;
                          }
                          const parsed = parseInt(raw, 10);
                          if (!Number.isNaN(parsed)) {
                            setDismantleQty(Math.max(0, Math.min(Math.max(1, excessCount), parsed)));
                          }
                        }}
                        onBlur={() => {
                          setDismantleQty((q) =>
                            Math.max(1, Math.min(Math.max(1, excessCount), q || 1))
                          );
                        }}
                        className="h-8 w-20 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
                      />
                      {excessCount > 1 && (
                        <ChamferButton
                          type="button"
                          size="xs"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setDismantleQty(excessCount)}
                        >
                          Max
                        </ChamferButton>
                      )}
                      <ChamferButton
                        type="button"
                        size="sm"
                        variant="telemetry"
                        disabled={busy || excessCount < 1 || dismantleQty < 1}
                        onClick={() => void handleDismantle()}
                        className="flex-1"
                      >
                        <Recycle className="size-3.5" />
                        <span>Dismantle Excess</span>
                      </ChamferButton>
                    </div>
                  </TacticalFrame>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
