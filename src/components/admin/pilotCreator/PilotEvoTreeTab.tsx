import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowRight, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { InlineConfirmArm, TacticalNumberInput, TacticalSelect } from '@/components/admin/ui';
import {
  type PilotAdminCatalogResponse,
  type PilotEvoEdge,
  type PilotProfile,
  type PilotRank,
  deleteAdminEvoEdge,
  saveAdminEvoEdge,
} from '../../../services/pilotAdminService';
import { RankSymbolIcon } from '../../common/RankSymbolIcon';
import { type StatusBanner, fieldLabelCls } from './pilotCreatorUtils';

export interface PilotEvoTreeTabProps {
  catalog: PilotAdminCatalogResponse;
  pilotsById: Map<number, PilotProfile>;
  ranksBySlug: Map<string, PilotRank>;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
}

export const PilotEvoTreeTab: React.FC<PilotEvoTreeTabProps> = ({
  catalog,
  pilotsById,
  ranksBySlug,
  busy,
  onBusyChange,
  onCatalogUpdated,
  onStatus,
}) => {
  const [evoSourceId, setEvoSourceId] = useState<number>(0);
  const [evoTargetId, setEvoTargetId] = useState<number>(0);
  const [evoDupeCost, setEvoDupeCost] = useState<number>(2);
  const [evoTier1, setEvoTier1] = useState<number>(50);
  const [evoTier2, setEvoTier2] = useState<number>(15);
  const [evoTier3, setEvoTier3] = useState<number>(0);

  const existingSourceEdge = useMemo(
    () => (catalog.evoEdges ?? []).find((e) => e.sourcePilotId === evoSourceId) ?? null,
    [catalog.evoEdges, evoSourceId]
  );

  const handleSelectSourcePilot = (nextSourceId: number) => {
    setEvoSourceId(nextSourceId);
    const existing = (catalog.evoEdges ?? []).find((e) => e.sourcePilotId === nextSourceId);
    if (existing) {
      setEvoTargetId(existing.targetPilotId);
      setEvoDupeCost(Math.max(0, existing.dupeCost ?? 0));
      setEvoTier1(Math.max(0, existing.resourceCosts?.tier1 ?? 0));
      setEvoTier2(Math.max(0, existing.resourceCosts?.tier2 ?? 0));
      setEvoTier3(Math.max(0, existing.resourceCosts?.tier3 ?? 0));
    }
  };

  const evoValidationError = useMemo(() => {
    if (!evoSourceId || !evoTargetId) return null;
    if (evoSourceId === evoTargetId) return 'Source and target pilot cannot be the same.';
    const src = pilotsById.get(evoSourceId);
    const tgt = pilotsById.get(evoTargetId);
    if (!src || !tgt) return 'Select valid source and target pilots.';
    const srcRank = ranksBySlug.get(src.rankSlug);
    const tgtRank = ranksBySlug.get(tgt.rankSlug);
    if (!srcRank || !tgtRank) return 'Missing rank metadata.';
    if (tgt.rankSlug === 'grand_admiral' || !tgtRank.canEvolveInto) {
      return `Blocked: Evolution into ${tgtRank.displayName} (${tgt.rankSlug}) is strictly prohibited.`;
    }
    if (tgtRank.rankOrder <= srcRank.rankOrder) {
      return `Blocked: Target (${tgtRank.displayName}) must outrank source (${srcRank.displayName}).`;
    }
    return null;
  }, [evoSourceId, evoTargetId, pilotsById, ranksBySlug]);

  // Linear evo chains computed from evoEdges (including fallback chains for any cyclic/orphaned edges)
  const evoChains = useMemo(() => {
    const edges = catalog.evoEdges ?? [];
    const bySource = new Map<number, PilotEvoEdge>();
    const hasIncoming = new Set<number>();
    for (const e of edges) {
      bySource.set(e.sourcePilotId, e);
      hasIncoming.add(e.targetPilotId);
    }
    const chains: Array<{
      key: string;
      nodes: Array<{ pilotId: number; pilot?: PilotProfile }>;
      edges: PilotEvoEdge[];
    }> = [];
    const visitedEdgeIds = new Set<number>();

    const walkChain = (startEdge: PilotEvoEdge) => {
      const nodes: Array<{ pilotId: number; pilot?: PilotProfile }> = [
        { pilotId: startEdge.sourcePilotId, pilot: pilotsById.get(startEdge.sourcePilotId) },
      ];
      const chainEdges: PilotEvoEdge[] = [];
      let curId = startEdge.sourcePilotId;
      const guard = new Set<number>([curId]);
      while (bySource.has(curId)) {
        const edge = bySource.get(curId)!;
        if (visitedEdgeIds.has(edge.evoId) && chainEdges.length > 0) break;
        visitedEdgeIds.add(edge.evoId);
        chainEdges.push(edge);
        nodes.push({ pilotId: edge.targetPilotId, pilot: pilotsById.get(edge.targetPilotId) });
        if (guard.has(edge.targetPilotId)) break;
        guard.add(edge.targetPilotId);
        curId = edge.targetPilotId;
      }
      if (chainEdges.length > 0) {
        chains.push({
          key: chainEdges.map((ce) => ce.evoId).join('-'),
          nodes,
          edges: chainEdges,
        });
      }
    };

    // Pass 1: Walk from true chain roots (no incoming edge)
    for (const e of edges) {
      if (hasIncoming.has(e.sourcePilotId)) continue;
      walkChain(e);
    }
    // Pass 2: Surface any remaining edges (e.g., cycles or broken ancestors) so none are hidden/undeletable
    for (const e of edges) {
      if (visitedEdgeIds.has(e.evoId)) continue;
      walkChain(e);
    }
    return chains;
  }, [catalog.evoEdges, pilotsById]);

  const handleSaveEvoEdge = async () => {
    if (evoValidationError || !evoSourceId || !evoTargetId) return;
    onBusyChange(true);
    onStatus(null);
    try {
      const res = await saveAdminEvoEdge({
        evoId: 0,
        sourcePilotId: evoSourceId,
        targetPilotId: evoTargetId,
        dupeCost: Math.max(0, evoDupeCost),
        resourceCosts: {
          tier1: Math.max(0, evoTier1),
          tier2: Math.max(0, evoTier2),
          tier3: Math.max(0, evoTier3),
        },
      });
      onCatalogUpdated(res.catalog);
      onStatus({ kind: 'ok', text: `Saved linear evolution edge #${res.evoId}` });
    } catch (err) {
      onStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      onBusyChange(false);
    }
  };

  const handleDeleteEvoEdge = async (evoId: number) => {
    onBusyChange(true);
    onStatus(null);
    try {
      const res = await deleteAdminEvoEdge(evoId);
      onCatalogUpdated(res.catalog);
      onStatus({ kind: 'ok', text: `Removed evolution edge #${evoId}` });
    } catch (err) {
      onStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-4">
      <div className="shrink-0 max-h-[46%] rounded-lg border border-slate-800 bg-slate-950/75 p-5 flex flex-col gap-4 overflow-y-auto">
        <div>
          <h3 className="text-sm font-semibold text-amber-300">
            Add or Update Linear Promotion Edge
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Promotion strictly requires an upward rank jump; Grand Admiral evolution is blocked at
            both UI and database levels.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-6 gap-3 items-end">
          <div className="md:col-span-2">
            <Label className={fieldLabelCls}>Source Pilot</Label>
            <TacticalSelect
              searchable
              accent="amber"
              ariaLabel="Source pilot"
              disabled={busy}
              value={String(evoSourceId)}
              onValueChange={(val) => handleSelectSourcePilot(parseInt(val, 10) || 0)}
              options={[
                { value: '0', label: 'Select source pilot...' },
                ...catalog.pilots.map((p) => ({
                  value: String(p.pilotId),
                  label: `#${p.pilotId} ${p.name}`,
                  badge: p.rankSlug,
                })),
              ]}
            />
          </div>
          <div className="md:col-span-2">
            <Label className={fieldLabelCls}>Target Pilot (Promoted)</Label>
            <TacticalSelect
              searchable
              accent="amber"
              ariaLabel="Target pilot"
              disabled={busy}
              value={String(evoTargetId)}
              onValueChange={(val) => setEvoTargetId(parseInt(val, 10) || 0)}
              options={[
                { value: '0', label: 'Select target pilot...' },
                ...catalog.pilots.map((p) => {
                  const rk = ranksBySlug.get(p.rankSlug);
                  const blocked = p.rankSlug === 'grand_admiral' || !rk?.canEvolveInto;
                  return {
                    value: String(p.pilotId),
                    label: `#${p.pilotId} ${p.name}${blocked ? ' [NO EVO]' : ''}`,
                    badge: p.rankSlug,
                    disabled: blocked,
                  };
                }),
              ]}
            />
          </div>
          <div>
            <Label className={fieldLabelCls}>Duplicate Cost</Label>
            <TacticalNumberInput
              value={evoDupeCost}
              min={0}
              integer
              fallback={0}
              disabled={busy}
              ariaLabel="Duplicate cost"
              onCommit={setEvoDupeCost}
            />
          </div>
          <div>
            <Button
              type="button"
              disabled={busy || Boolean(evoValidationError) || !evoSourceId || !evoTargetId}
              onClick={() => void handleSaveEvoEdge()}
              className="h-9 w-full text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <Save className="size-3.5 mr-1.5" />
              {existingSourceEdge ? 'Update Edge' : 'Link Edge'}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 max-w-md">
          <div>
            <Label className={fieldLabelCls}>Tier 1 Resource</Label>
            <TacticalNumberInput
              value={evoTier1}
              min={0}
              integer
              fallback={0}
              disabled={busy}
              ariaLabel="Tier 1 resource cost"
              onCommit={setEvoTier1}
            />
          </div>
          <div>
            <Label className={fieldLabelCls}>Tier 2 Resource</Label>
            <TacticalNumberInput
              value={evoTier2}
              min={0}
              integer
              fallback={0}
              disabled={busy}
              ariaLabel="Tier 2 resource cost"
              onCommit={setEvoTier2}
            />
          </div>
          <div>
            <Label className={fieldLabelCls}>Tier 3 Resource</Label>
            <TacticalNumberInput
              value={evoTier3}
              min={0}
              integer
              fallback={0}
              disabled={busy}
              ariaLabel="Tier 3 resource cost"
              onCommit={setEvoTier3}
            />
          </div>
        </div>

        {existingSourceEdge && !evoValidationError && (
          <div className="text-xs text-amber-300 font-mono">
            Editing existing promotion edge #{existingSourceEdge.evoId} for source pilot #
            {existingSourceEdge.sourcePilotId} — saving will overwrite it.
          </div>
        )}

        {evoValidationError && (
          <div className="text-xs text-rose-300 flex items-center gap-1.5">
            <AlertTriangle className="size-4" />
            {evoValidationError}
          </div>
        )}
      </div>

      {/* Visual Linear Chains */}
      <div className="flex-1 min-h-0 rounded-lg border border-slate-800 bg-slate-950/75 p-5 flex flex-col gap-3 overflow-hidden">
        <h3 className="shrink-0 text-sm font-semibold text-cyan-300">
          Active Linear Evolution Chains ({evoChains.length})
        </h3>
        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-3">
          {evoChains.length === 0 && (
            <div className="text-xs text-slate-400">No evolution chains configured yet.</div>
          )}
          {evoChains.map((ch) => (
            <div
              key={ch.key}
              className="flex flex-wrap items-center gap-2.5 p-3.5 rounded-md border border-slate-800 bg-slate-900/60"
            >
              {ch.nodes.map((node, ni) => {
                const edge = ch.edges[ni];
                const rk = node.pilot ? ranksBySlug.get(node.pilot.rankSlug) : undefined;
                const nonZeroCosts = edge
                  ? Object.entries(edge.resourceCosts || {}).filter(([, v]) => v > 0)
                  : [];
                return (
                  <React.Fragment key={`${node.pilotId}-${ni}`}>
                    <div className="px-3 py-2 rounded-md border border-amber-500/35 bg-slate-950 flex items-center gap-2">
                      {node.pilot && (
                        <RankSymbolIcon
                          symbolKey={rk?.symbolKey}
                          rankSlug={node.pilot.rankSlug}
                          primaryColor={rk?.accentColor || undefined}
                          secondaryColor={rk?.accentColorSecondary || undefined}
                          size={18}
                        />
                      )}
                      <div>
                        <div className="text-xs font-semibold text-slate-100">
                          {node.pilot ? node.pilot.name : `Unknown Pilot #${node.pilotId}`}
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          #{node.pilotId} ·{' '}
                          {node.pilot ? rk?.displayName ?? node.pilot.rankSlug : 'missing'}
                        </div>
                      </div>
                    </div>
                    {edge && (
                      <div className="flex items-center gap-1.5 text-xs font-mono text-cyan-300">
                        <ArrowRight className="size-4" />
                        <span>
                          {edge.dupeCost}x dupes
                          {nonZeroCosts.length > 0
                            ? ` · ${nonZeroCosts.map(([k, v]) => `${k}:${v}`).join(' ')}`
                            : ''}
                        </span>
                        <InlineConfirmArm
                          disabled={busy}
                          onConfirm={() => void handleDeleteEvoEdge(edge.evoId)}
                          ariaLabel={`Delete evolution edge #${edge.evoId}`}
                          className="ml-1"
                        />
                      </div>
                    )}
                  </React.Fragment>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
