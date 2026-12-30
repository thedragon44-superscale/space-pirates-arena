// src/components/admin/panels/SpacePiratesArenaLoreHierarchyPanel.tsx
// Toonami Broadcast Deck 4-Column Cascading Miller-Column Lore Browser
// (Planets → Nations → Navies → Naval Ranks) with search, reparenting TacticalSelects,
// rectangular TacticalMediaSlot crests (zero rounded-full), and cascade-count AdminConfirmDialog.
import React, { useMemo, useState } from 'react';
import { ChevronRight, Filter, Search, X } from 'lucide-react';
import {
  LoreAISnapshot,
  adminDeleteLoreNation,
  adminDeleteLoreNavalRank,
  adminDeleteLoreNavy,
  adminDeleteLorePlanet,
} from '../../../services/spaService';
import { cn } from '@/lib/utils';
import { AdminConfirmDialog, type AdminConfirmImpactItem } from '../ui';
import { LoreNationsColumn } from './loreHierarchy/LoreNationsColumn';
import { LoreNaviesColumn } from './loreHierarchy/LoreNaviesColumn';
import { LorePlanetsColumn } from './loreHierarchy/LorePlanetsColumn';
import { LoreRanksColumn } from './loreHierarchy/LoreRanksColumn';

export interface LoreSelectOpt {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
}

export interface LoreParentOption {
  value: string;
  label: string;
  colorDot: string;
}

export interface SpacePiratesArenaLoreHierarchyPanelProps {
  snapshot: LoreAISnapshot;
  busy: boolean;
  setBusy: (busy: boolean) => void;
  onSnapshotUpdated: (next: LoreAISnapshot) => void;
  onEnsureCommanderDefaults: (ids: { navyId?: number; rankId?: number }) => void;
  onStatus: (msg: string | null) => void;
  onError: (msg: string | null) => void;
}

export type LoreDeleteTarget =
  | { kind: 'planet'; id: number; name: string }
  | { kind: 'nation'; id: number; name: string }
  | { kind: 'navy'; id: number; name: string }
  | { kind: 'rank'; id: number; name: string };

export const SpacePiratesArenaLoreHierarchyPanel: React.FC<
  SpacePiratesArenaLoreHierarchyPanelProps
> = ({
  snapshot,
  busy,
  setBusy,
  onSnapshotUpdated,
  onEnsureCommanderDefaults,
  onStatus,
  onError,
}) => {
  // Miller-column selection & search
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedPlanetId, setSelectedPlanetId] = useState<number | null>(null);
  const [selectedNationId, setSelectedNationId] = useState<number | null>(null);
  const [cascadeFilter, setCascadeFilter] = useState<boolean>(true);
  const [deleteTarget, setDeleteTarget] = useState<LoreDeleteTarget | null>(null);

  const planetOptions = useMemo<LoreParentOption[]>(
    () =>
      snapshot.planets.map((p) => ({
        value: String(p.planetId),
        label: p.name,
        colorDot: p.accentColor || '#00e5ff',
      })),
    [snapshot.planets]
  );

  const nationOptions = useMemo<LoreParentOption[]>(
    () =>
      snapshot.nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        colorDot: n.accentColor || '#00ff88',
      })),
    [snapshot.nations]
  );

  const q = searchQuery.trim().toLowerCase();

  const visiblePlanets = useMemo(
    () =>
      snapshot.planets.filter(
        (p) => !q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q)
      ),
    [snapshot.planets, q]
  );

  const visibleNations = useMemo(() => {
    return snapshot.nations.filter((n) => {
      if (cascadeFilter && selectedPlanetId !== null && n.planetId !== selectedPlanetId) {
        return false;
      }
      if (!q) return true;
      return n.name.toLowerCase().includes(q) || (n.description || '').toLowerCase().includes(q);
    });
  }, [snapshot.nations, cascadeFilter, selectedPlanetId, q]);

  const visibleNavies = useMemo(() => {
    const allowedNationIds =
      cascadeFilter && selectedPlanetId !== null && selectedNationId === null
        ? new Set(
            snapshot.nations
              .filter((n) => n.planetId === selectedPlanetId)
              .map((n) => n.nationId)
          )
        : null;
    return snapshot.navies.filter((nv) => {
      if (cascadeFilter && selectedNationId !== null && nv.nationId !== selectedNationId) {
        return false;
      }
      if (allowedNationIds && !allowedNationIds.has(nv.nationId)) {
        return false;
      }
      if (!q) return true;
      return (
        nv.name.toLowerCase().includes(q) || (nv.doctrineSummary || '').toLowerCase().includes(q)
      );
    });
  }, [snapshot.navies, snapshot.nations, cascadeFilter, selectedPlanetId, selectedNationId, q]);

  const visibleRanks = useMemo(
    () =>
      snapshot.ranks.filter(
        (r) =>
          !q ||
          r.title.toLowerCase().includes(q) ||
          r.abbreviation.toLowerCase().includes(q)
      ),
    [snapshot.ranks, q]
  );

  const selectedPlanetObj = useMemo(
    () => snapshot.planets.find((p) => p.planetId === selectedPlanetId) ?? null,
    [snapshot.planets, selectedPlanetId]
  );
  const selectedNationObj = useMemo(
    () => snapshot.nations.find((n) => n.nationId === selectedNationId) ?? null,
    [snapshot.nations, selectedNationId]
  );

  // Cascade impact calculator for AdminConfirmDialog
  const deleteImpactItems = useMemo<AdminConfirmImpactItem[]>(() => {
    if (!deleteTarget) return [];
    if (deleteTarget.kind === 'planet') {
      const childNations = snapshot.nations.filter((n) => n.planetId === deleteTarget.id);
      const childNationIds = new Set(childNations.map((n) => n.nationId));
      const childNavies = snapshot.navies.filter((nv) => childNationIds.has(nv.nationId));
      const childNavyIds = new Set(childNavies.map((nv) => nv.navyId));
      const childCmds = snapshot.commanders.filter((c) => childNavyIds.has(c.navyId));
      return [
        { label: 'Target Planet', value: deleteTarget.name, tone: 'danger' },
        { label: 'Child Nations', value: String(childNations.length), tone: childNations.length > 0 ? 'amber' : 'default' },
        { label: 'Child Navies', value: String(childNavies.length), tone: childNavies.length > 0 ? 'amber' : 'default' },
        { label: 'AI Commanders Affected', value: String(childCmds.length), tone: childCmds.length > 0 ? 'danger' : 'default' },
      ];
    }
    if (deleteTarget.kind === 'nation') {
      const childNavies = snapshot.navies.filter((nv) => nv.nationId === deleteTarget.id);
      const childNavyIds = new Set(childNavies.map((nv) => nv.navyId));
      const childCmds = snapshot.commanders.filter((c) => childNavyIds.has(c.navyId));
      return [
        { label: 'Target Nation', value: deleteTarget.name, tone: 'danger' },
        { label: 'Child Navies', value: String(childNavies.length), tone: childNavies.length > 0 ? 'amber' : 'default' },
        { label: 'AI Commanders Affected', value: String(childCmds.length), tone: childCmds.length > 0 ? 'danger' : 'default' },
      ];
    }
    if (deleteTarget.kind === 'navy') {
      const childCmds = snapshot.commanders.filter((c) => c.navyId === deleteTarget.id);
      return [
        { label: 'Target Navy', value: deleteTarget.name, tone: 'danger' },
        { label: 'AI Commanders Assigned', value: String(childCmds.length), tone: childCmds.length > 0 ? 'danger' : 'default' },
      ];
    }
    const childCmds = snapshot.commanders.filter((c) => c.rankId === deleteTarget.id);
    return [
      { label: 'Target Naval Rank', value: deleteTarget.name, tone: 'danger' },
      { label: 'AI Commanders Assigned', value: String(childCmds.length), tone: childCmds.length > 0 ? 'danger' : 'default' },
    ];
  }, [deleteTarget, snapshot]);

  const executeDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    onError(null);
    try {
      let res: { snapshot: LoreAISnapshot };
      if (deleteTarget.kind === 'planet') {
        res = await adminDeleteLorePlanet(deleteTarget.id);
        if (selectedPlanetId === deleteTarget.id) {
          setSelectedPlanetId(null);
          setSelectedNationId(null);
        }
      } else if (deleteTarget.kind === 'nation') {
        res = await adminDeleteLoreNation(deleteTarget.id);
        if (selectedNationId === deleteTarget.id) setSelectedNationId(null);
      } else if (deleteTarget.kind === 'navy') {
        res = await adminDeleteLoreNavy(deleteTarget.id);
      } else {
        res = await adminDeleteLoreNavalRank(deleteTarget.id);
      }
      onSnapshotUpdated(res.snapshot);
      onStatus(`Deleted ${deleteTarget.kind} "${deleteTarget.name}".`);
      setDeleteTarget(null);
    } catch (err) {
      onError(err instanceof Error ? err.message : `Failed to delete ${deleteTarget.kind}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* Top Miller-Column Search & Cascade Breadcrumb Bar */}
      <div className="shrink-0 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-3 py-2 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-1 min-w-[200px] max-w-md">
          <div className="relative flex-1">
            <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search planets, nations, navies, ranks..."
              aria-label="Search Canon Lore Hierarchy"
              className="spa-input-deck h-7 w-full pl-8 pr-7 font-mono text-[11px]"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear lore search"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] cursor-pointer"
              >
                <X className="size-3" />
              </button>
            )}
          </div>
        </div>

        {/* Active Cascade Breadcrumb */}
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
          <button
            type="button"
            onClick={() => setCascadeFilter((v) => !v)}
            className={cn(
              'h-7 px-2 rounded-none border-2 inline-flex items-center gap-1.5 font-bold uppercase spa-snap cursor-pointer',
              cascadeFilter
                ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)]'
            )}
          >
            <Filter className="size-3" />
            <span>{cascadeFilter ? 'CASCADE: ON' : 'CASCADE: ALL'}</span>
          </button>

          {(selectedPlanetObj || selectedNationObj) && (
            <div className="inline-flex items-center gap-1 px-2 h-7 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]">
              <button
                type="button"
                onClick={() => {
                  setSelectedPlanetId(null);
                  setSelectedNationId(null);
                }}
                className="text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] uppercase cursor-pointer"
              >
                ALL
              </button>
              {selectedPlanetObj && (
                <>
                  <ChevronRight className="size-3 text-[var(--spa-text-muted)]" />
                  <button
                    type="button"
                    onClick={() => setSelectedNationId(null)}
                    className="text-[var(--spa-cyan)] font-bold uppercase cursor-pointer"
                  >
                    {selectedPlanetObj.name}
                  </button>
                </>
              )}
              {selectedNationObj && (
                <>
                  <ChevronRight className="size-3 text-[var(--spa-text-muted)]" />
                  <span className="text-[var(--spa-emerald)] font-bold uppercase">
                    {selectedNationObj.name}
                  </span>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 4-Column Cascading Miller-Column Grid */}
      <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 overflow-hidden text-xs">
        <LorePlanetsColumn
          visiblePlanets={visiblePlanets}
          nations={snapshot.nations}
          selectedPlanetId={selectedPlanetId}
          busy={busy}
          setBusy={setBusy}
          onSelectPlanet={(planetId) => {
            setSelectedPlanetId(planetId);
            setSelectedNationId(null);
          }}
          onRequestDelete={setDeleteTarget}
          onSnapshotUpdated={onSnapshotUpdated}
          onStatus={onStatus}
          onError={onError}
        />

        <LoreNationsColumn
          visibleNations={visibleNations}
          navies={snapshot.navies}
          planetOptions={planetOptions}
          selectedPlanetId={selectedPlanetId}
          selectedPlanetName={selectedPlanetObj?.name ?? null}
          selectedNationId={selectedNationId}
          cascadeFilter={cascadeFilter}
          busy={busy}
          setBusy={setBusy}
          onSelectNation={setSelectedNationId}
          onRequestDelete={setDeleteTarget}
          onSnapshotUpdated={onSnapshotUpdated}
          onStatus={onStatus}
          onError={onError}
        />

        <LoreNaviesColumn
          visibleNavies={visibleNavies}
          commanders={snapshot.commanders}
          nationOptions={nationOptions}
          selectedNationId={selectedNationId}
          selectedNationName={selectedNationObj?.name ?? null}
          cascadeFilter={cascadeFilter}
          busy={busy}
          setBusy={setBusy}
          onNavyCreated={(navyId) => onEnsureCommanderDefaults({ navyId })}
          onRequestDelete={setDeleteTarget}
          onSnapshotUpdated={onSnapshotUpdated}
          onStatus={onStatus}
          onError={onError}
        />

        <LoreRanksColumn
          visibleRanks={visibleRanks}
          busy={busy}
          setBusy={setBusy}
          onRankCreated={(rankId) => onEnsureCommanderDefaults({ rankId })}
          onRequestDelete={setDeleteTarget}
          onSnapshotUpdated={onSnapshotUpdated}
          onStatus={onStatus}
          onError={onError}
        />
      </div>

      {/* Cascade-Count Delete Confirmation Modal */}
      <AdminConfirmDialog
        open={deleteTarget !== null}
        accent="danger"
        title={deleteTarget ? `Delete Lore ${deleteTarget.kind.toUpperCase()}` : 'Confirm Delete'}
        description="Permanently delete this Canon Lore record from PostgreSQL. Check the cascade impact below before confirming."
        impactItems={deleteImpactItems}
        confirmLabel={deleteTarget ? `Delete ${deleteTarget.kind}` : 'Delete'}
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void executeDelete()}
      />
    </div>
  );
};
