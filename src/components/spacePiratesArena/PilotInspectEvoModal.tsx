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
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { PilotEvoEdge, PilotProfile } from '../../services/pilotAdminService';
import {
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  dismantlePilotDuplicates,
  evolvePilot,
  openPilotPack,
} from '../../services/pilotFleetService';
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
        className="w-[95vw] sm:max-w-5xl max-w-5xl max-h-[90vh] flex flex-col rounded border border-amber-500/50 bg-slate-950 text-slate-100 p-4 gap-3 shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="font-mono">
            <DialogTitle className="text-sm font-bold uppercase text-amber-300 flex items-center gap-2">
              <GitBranch className="size-4" />
              Pilot Inspection, Linear Evolution Tree &amp; Supply Packs
            </DialogTitle>
            <DialogDescription className="text-[11px] text-slate-400">
              Tier 1: <strong className="text-slate-100">{inventory.resources.tier1}</strong> · Tier 2:{' '}
              <strong className="text-cyan-300">{inventory.resources.tier2}</strong> · Tier 3:{' '}
              <strong className="text-purple-300">{inventory.resources.tier3}</strong> · Packs:{' '}
              <strong className="text-amber-300">{totalPacksOwned}</strong>
            </DialogDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onClose}
            className="h-7 w-7 p-0 text-slate-400 hover:text-white"
          >
            <X className="size-4" />
          </Button>
        </div>

        {banner && (
          <div
            className={`px-3 py-2 rounded border text-xs font-mono flex items-center gap-2 ${
              banner.kind === 'ok'
                ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200'
                : 'border-red-500/50 bg-red-950/50 text-red-200'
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
            <div className="rounded border border-slate-800 bg-slate-900/50 p-3 flex flex-col gap-2">
              <div className="text-xs font-mono uppercase text-cyan-300 flex items-center gap-1.5">
                <PackageOpen className="size-3.5" />
                Campaign Requisition Packs ({totalPacksOwned} unopened)
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {inventory.packConfigs.map((pc) => {
                  const qty = inventory.packs?.[pc.packSlug] ?? 0;
                  return (
                    <div
                      key={pc.packSlug}
                      className="rounded border border-slate-800 bg-slate-950/70 p-2.5 flex flex-col justify-between gap-2 font-mono text-xs"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-amber-200 truncate">
                            {pc.displayName}
                          </span>
                          <Badge
                            variant="outline"
                            className={
                              qty > 0
                                ? 'text-[10px] border-amber-400 text-amber-200'
                                : 'text-[10px] border-slate-700 text-slate-500'
                            }
                          >
                            x{qty}
                          </Badge>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {pc.packMode === 'curated'
                            ? `${pc.guaranteedPilotIds?.length ?? 0} curated`
                            : pc.packMode === 'hybrid'
                            ? `${pc.guaranteedPilotIds?.length ?? 0} fixed + ${pc.cardsPerPack} random`
                            : `${pc.cardsPerPack} random`}{' '}
                          · +T1:{pc.tier1Grant} T2:{pc.tier2Grant} T3:{pc.tier3Grant}
                        </div>
                        {pc.guaranteedRankSlug && pc.guaranteedRankCount > 0 && (
                          <div className="text-[9px] text-amber-300 mt-0.5">
                            ★ {pc.guaranteedRankCount}x{' '}
                            {ranksBySlug.get(pc.guaranteedRankSlug)?.abbreviation ??
                              pc.guaranteedRankSlug}
                            {pc.guaranteedRankExact ? '' : '+'}
                          </div>
                        )}
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy || qty < 1}
                        onClick={() => void handleOpenPack(pc.packSlug)}
                        className="h-7 text-[11px] font-mono bg-amber-500 text-slate-950 hover:bg-amber-400"
                      >
                        Open Pack
                      </Button>
                    </div>
                  );
                })}
              </div>
              {lastPulledIds.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px] font-mono">
                  <span className="text-emerald-300">Pulled:</span>
                  {lastPulledIds.map((pid, idx) => {
                    const pp = pilotsById.get(pid);
                    return (
                      <button
                        key={`${pid}-${idx}`}
                        type="button"
                        onClick={() => setSelectedPilotId(pid)}
                        className="px-2 py-0.5 rounded border border-emerald-500/50 bg-emerald-950/40 text-emerald-100 hover:border-emerald-300"
                      >
                        {pp ? `${pp.name} (${pp.rankSlug})` : `#${pid}`}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Pilot Selector + Full Linear Evo-Tree Preview */}
            <div className="rounded border border-slate-800 bg-slate-900/50 p-3 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-mono uppercase text-amber-300">
                  Full Linear Evolution Tree Preview
                </span>
                <select
                  value={selectedPilotId}
                  onChange={(e) => setSelectedPilotId(parseInt(e.target.value, 10) || 0)}
                  className="h-7 rounded bg-slate-950 border border-slate-700 px-2 text-xs font-mono text-slate-100"
                >
                  {catalog.pilots.map((p) => (
                    <option key={p.pilotId} value={p.pilotId}>
                      #{p.pilotId} {p.name} ({p.rankSlug}) — Owned x{getOwnedCount(p.pilotId)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 p-3 rounded border border-slate-800 bg-slate-950/70">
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
                        className={`px-3 py-2 rounded border text-left font-mono transition min-w-[132px] ${
                          isCurrent
                            ? 'border-amber-400 bg-amber-500/20 text-amber-100 shadow'
                            : 'border-slate-700 bg-slate-900/70 text-slate-300 hover:border-cyan-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 text-[10px]">
                          <span className="inline-flex items-center gap-1 text-amber-300 font-semibold">
                            <RankSymbolIcon
                              symbolKey={nodeRank?.symbolKey}
                              rankSlug={node.rankSlug}
                              primaryColor={nodeRank?.accentColor || undefined}
                              secondaryColor={nodeRank?.accentColorSecondary || undefined}
                              size="xs"
                            />
                            <span>{nodeRank?.displayName ?? node.rankSlug}</span>
                          </span>
                          <span className={nodeOwned > 0 ? 'text-emerald-300' : 'text-slate-500'}>
                            x{nodeOwned}
                          </span>
                        </div>
                        <div className="text-xs font-semibold mt-1 truncate">{node.name}</div>
                        <div className="text-[9px] text-slate-400 truncate">
                          #{node.pilotId} · {nodeRank?.brainLayer ?? ''}
                        </div>
                      </button>

                      {edge && (
                        <div className="flex flex-col items-center text-[10px] font-mono text-cyan-300 px-1">
                          <ArrowRight className="size-4" />
                          <span>{edge.dupeCost}x dupes</span>
                          <span className="text-[9px] text-slate-400">
                            T1:{edge.resourceCosts?.tier1 ?? 0} T2:{edge.resourceCosts?.tier2 ?? 0} T3:
                            {edge.resourceCosts?.tier3 ?? 0}
                          </span>
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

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
                <div className="lg:col-span-5 rounded border border-slate-800 bg-slate-900/50 p-3.5 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between gap-2 border-b border-slate-800 pb-2">
                    <div>
                      <div className="text-sm font-bold text-slate-100 flex items-center gap-2">
                        <Shield className="size-4 text-cyan-400" />
                        {pilot.name}
                        <Badge variant="outline" className="text-[10px] border-amber-500/50 text-amber-300">
                          {rank?.displayName ?? pilot.rankSlug}
                        </Badge>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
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
                          ? 'border-emerald-500/50 text-emerald-300'
                          : 'border-slate-700 text-slate-500'
                      }
                    >
                      Owned: x{ownedCount}
                      {isSlotted ? ' (Slotted)' : ''}
                    </Badge>
                  </div>

                  {pilot.commandShipAuxCap > 0 && (
                    <div className="px-2.5 py-1.5 rounded border border-amber-500/40 bg-amber-950/25 text-[11px] text-amber-200">
                      Command Ship Auxiliaries: up to <strong>{pilot.commandShipAuxCap}</strong>{' '}
                      {formatUnitClassName(pilot.commandShipAuxUnitClass)} (persist across Command Ship deaths)
                    </div>
                  )}

                  <div>
                    <div className="text-[10px] uppercase text-cyan-300 mb-1">Doctrines</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(pilot.doctrineIds ?? []).length === 0 && (
                        <span className="text-[10px] text-slate-500">Ensign default layer</span>
                      )}
                      {(pilot.doctrineIds ?? []).map((id) => {
                        const d = doctrinesById.get(id);
                        return (
                          <Badge key={id} variant="outline" className="text-[10px] border-cyan-500/40 text-cyan-200">
                            {d ? `${d.displayName} (${d.brainLayer})` : `Doctrine #${id}`}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-[10px] uppercase text-emerald-300 mb-1">Active Skills</div>
                    <div className="flex flex-wrap gap-1.5">
                      {(pilot.skillIds ?? []).length === 0 && (
                        <span className="text-[10px] text-slate-500">None</span>
                      )}
                      {(pilot.skillIds ?? []).map((id) => {
                        const s = skillsById.get(id);
                        return (
                          <Badge key={id} variant="outline" className="text-[10px] border-emerald-500/40 text-emerald-200">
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
                        <span className="text-[10px] text-slate-500">None</span>
                      )}
                      {(pilot.perkIds ?? []).map((id) => {
                        const p = perksById.get(id);
                        return (
                          <Badge key={id} variant="outline" className="text-[10px] border-purple-500/40 text-purple-200">
                            {p
                              ? `${p.displayName} (${formatPerkModifierSummary(p, unitModifierRegistryMap)})`
                              : `Perk #${id}`}
                          </Badge>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Evolution + Dismantle Action Cards */}
                <div className="lg:col-span-4 flex flex-col gap-3">
                  {/* Permanent Evolution */}
                  <div className="rounded border border-amber-500/40 bg-amber-950/15 p-3.5 flex flex-col gap-2">
                    <div className="text-xs uppercase font-bold text-amber-300 flex items-center gap-1.5">
                      <Sparkles className="size-3.5" />
                      Permanent Evolution
                    </div>
                    {outgoingEdge && evoTarget ? (
                      <>
                        <div className="text-[11px] text-slate-200">
                          Promote → <strong>{evoTarget.name}</strong> ({evoTargetRank?.displayName ?? evoTarget.rankSlug})
                        </div>
                        <div className="text-[10px] text-slate-400">
                          Cost: <strong>{outgoingEdge.dupeCost}x</strong> {pilot.name} copies · T1:{needT1}{' '}
                          T2:{needT2} T3:{needT3}
                        </div>
                        <div className="text-[10px] text-emerald-300">
                          Remaining playable {pilot.name} copies after evolution:{' '}
                          <strong>x{Math.max(0, ownedCount - outgoingEdge.dupeCost)}</strong>
                          {isSlotted ? ' (slotted: requires ≥1 remaining copy)' : ''}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy || !canEvolve}
                          onClick={() => void handleEvolve()}
                          className="h-8 text-xs font-mono bg-amber-500 text-slate-950 hover:bg-amber-400 mt-1"
                        >
                          <Sparkles className="size-3.5 mr-1" />
                          Evolve &amp; Mint {evoTargetRank?.abbreviation ?? 'Promoted'}
                        </Button>
                      </>
                    ) : (
                      <div className="text-[11px] text-slate-400">
                        {pilot.rankSlug === 'grand_admiral'
                          ? 'Grand Admiral is an SS-Tier apex rank and cannot be obtained via evolution.'
                          : 'No further evolution tier configured for this pilot.'}
                      </div>
                    )}
                  </div>

                  {/* Excess Duplicate Dismantle */}
                  <div className="rounded border border-slate-700 bg-slate-900/60 p-3.5 flex flex-col gap-2">
                    <div className="text-xs uppercase font-bold text-cyan-300 flex items-center gap-1.5">
                      <Recycle className="size-3.5" />
                      Dismantle Excess Duplicates
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Excess copies available: <strong>{excessCount}</strong> (1 playable copy always retained)
                    </div>
                    {dismantleYield && (
                      <div className="text-[10px] text-cyan-200">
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
                        value={dismantleQty}
                        onChange={(e) =>
                          setDismantleQty(
                            Math.max(1, Math.min(Math.max(1, excessCount), parseInt(e.target.value || '1', 10) || 1))
                          )
                        }
                        className="h-8 w-20 text-xs font-mono bg-slate-950 border-slate-700"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy || excessCount < 1}
                        onClick={() => void handleDismantle()}
                        className="h-8 flex-1 text-xs font-mono border-cyan-500/50 text-cyan-200 hover:bg-cyan-950/40"
                      >
                        <Recycle className="size-3.5 mr-1" />
                        Dismantle Excess
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};
