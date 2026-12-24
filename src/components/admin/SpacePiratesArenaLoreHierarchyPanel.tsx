// src/components/admin/SpacePiratesArenaLoreHierarchyPanel.tsx
// Toonami Broadcast Deck 4-Column Cascading Miller-Column Lore Browser
// (Planets → Nations → Navies → Naval Ranks) with search, reparenting TacticalSelects,
// rectangular TacticalMediaSlot crests (zero rounded-full), and cascade-count AdminConfirmDialog.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Filter,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  LoreAISnapshot,
  adminDeleteLoreNation,
  adminDeleteLoreNavalRank,
  adminDeleteLoreNavy,
  adminDeleteLorePlanet,
  adminSaveLoreNation,
  adminSaveLoreNavalRank,
  adminSaveLoreNavy,
  adminSaveLorePlanet,
} from '../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
} from '../common/VariableInfoModal';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import { RANK_SYMBOL_OPTIONS, RankSymbolIcon } from '../common/RankSymbolIcon';
import {
  AdminConfirmDialog,
  type AdminConfirmImpactItem,
  DeckButton,
  DeckIconButton,
  TacticalMediaSlot,
  TacticalNumberInput,
  TacticalSelect,
} from './ui';

export interface LoreSelectOpt {
  value: string;
  label: string;
  dotColor?: string;
  badge?: string;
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

type DeleteTarget =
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
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  // Quick-Add Form State
  const [newPlanetName, setNewPlanetName] = useState<string>('');
  const [newPlanetColor, setNewPlanetColor] = useState<string>('#00e5ff');
  const [newNationName, setNewNationName] = useState<string>('');
  const [newNationPlanetId, setNewNationPlanetId] = useState<number>(0);
  const [newNationColor, setNewNationColor] = useState<string>('#00ff88');
  const [newNationSymbolKey, setNewNationSymbolKey] = useState<string>('');
  const [showNewNationCrest, setShowNewNationCrest] = useState<boolean>(false);
  const [newNavyName, setNewNavyName] = useState<string>('');
  const [newNavyNationId, setNewNavyNationId] = useState<number>(0);
  const [newNavyColor, setNewNavyColor] = useState<string>('#ffaa00');
  const [newRankTitle, setNewRankTitle] = useState<string>('');
  const [newRankAbbr, setNewRankAbbr] = useState<string>('');
  const [newRankOrder, setNewRankOrder] = useState<number>(1);
  const [newRankSymbolKey, setNewRankSymbolKey] = useState<string>('');

  // Inline Edit State
  const [editPlanet, setEditPlanet] = useState<{
    planetId: number;
    planetKey: string;
    name: string;
    description: string;
    accentColor: string;
  } | null>(null);
  const [editNation, setEditNation] = useState<{
    nationId: number;
    planetId: number;
    nationKey: string;
    name: string;
    description: string;
    accentColor: string;
    symbolAssetKey: string;
  } | null>(null);
  const [editNavy, setEditNavy] = useState<{
    navyId: number;
    nationId: number;
    navyKey: string;
    name: string;
    doctrineSummary: string;
    accentColor: string;
  } | null>(null);
  const [editRank, setEditRank] = useState<{
    rankId: number;
    rankOrder: number;
    title: string;
    abbreviation: string;
    symbolKey: string;
  } | null>(null);

  const { highlightClass: planetsHighlight } = useConfigFieldHighlight('lore.planets');
  const { highlightClass: nationsHighlight } = useConfigFieldHighlight('lore.nations');
  const { highlightClass: naviesHighlight } = useConfigFieldHighlight('lore.navies');
  const { highlightClass: ranksHighlight } = useConfigFieldHighlight('lore.ranks');

  useEffect(() => {
    if (snapshot.planets.length > 0 && newNationPlanetId === 0) {
      setNewNationPlanetId(snapshot.planets[0].planetId);
    }
    if (snapshot.nations.length > 0 && newNavyNationId === 0) {
      setNewNavyNationId(snapshot.nations[0].nationId);
    }
  }, [snapshot.planets, snapshot.nations, newNationPlanetId, newNavyNationId]);

  // Keep quick-add parent synced with Miller selection
  useEffect(() => {
    if (selectedPlanetId) setNewNationPlanetId(selectedPlanetId);
  }, [selectedPlanetId]);

  useEffect(() => {
    if (selectedNationId) setNewNavyNationId(selectedNationId);
  }, [selectedNationId]);

  const planetOptions = useMemo(
    () =>
      snapshot.planets.map((p) => ({
        value: String(p.planetId),
        label: p.name,
        colorDot: p.accentColor || '#00e5ff',
      })),
    [snapshot.planets]
  );

  const nationOptions = useMemo(
    () =>
      snapshot.nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        colorDot: n.accentColor || '#00ff88',
      })),
    [snapshot.nations]
  );

  const rankSymbolSelectOptions = useMemo(
    () => [
      { value: '__none__', label: 'No Symbol' },
      ...RANK_SYMBOL_OPTIONS.map((opt) => ({
        value: opt.key,
        label: opt.label,
      })),
    ],
    []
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

  const handleAddPlanet = async () => {
    if (!newPlanetName.trim()) return;
    setBusy(true);
    onError(null);
    try {
      const key = newPlanetName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLorePlanet({
        planetKey: key,
        name: newPlanetName.trim(),
        description: '',
        accentColor: newPlanetColor,
      });
      onSnapshotUpdated(res.snapshot);
      setNewPlanetName('');
      if (newNationPlanetId === 0) setNewNationPlanetId(res.planetId);
      onStatus('Added planet.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save planet');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNation = async () => {
    if (!newNationName.trim() || newNationPlanetId <= 0) return;
    setBusy(true);
    onError(null);
    try {
      const key = newNationName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLoreNation({
        planetId: newNationPlanetId,
        nationKey: key,
        name: newNationName.trim(),
        description: '',
        accentColor: newNationColor,
        symbolAssetKey: newNationSymbolKey,
      });
      onSnapshotUpdated(res.snapshot);
      setNewNationName('');
      setNewNationSymbolKey('');
      setShowNewNationCrest(false);
      if (newNavyNationId === 0) setNewNavyNationId(res.nationId);
      onStatus('Added nation.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save nation');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNavy = async () => {
    if (!newNavyName.trim() || newNavyNationId <= 0) return;
    setBusy(true);
    onError(null);
    try {
      const key = newNavyName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
      const res = await adminSaveLoreNavy({
        nationId: newNavyNationId,
        navyKey: key,
        name: newNavyName.trim(),
        doctrineSummary: '',
        accentColor: newNavyColor,
      });
      onSnapshotUpdated(res.snapshot);
      setNewNavyName('');
      onEnsureCommanderDefaults({ navyId: res.navyId });
      onStatus('Added navy.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save navy');
    } finally {
      setBusy(false);
    }
  };

  const handleAddRank = async () => {
    if (!newRankTitle.trim() || !newRankAbbr.trim()) return;
    setBusy(true);
    onError(null);
    try {
      const res = await adminSaveLoreNavalRank({
        rankOrder: newRankOrder,
        title: newRankTitle.trim(),
        abbreviation: newRankAbbr.trim(),
        symbolKey: newRankSymbolKey,
      });
      onSnapshotUpdated(res.snapshot);
      setNewRankTitle('');
      setNewRankAbbr('');
      setNewRankSymbolKey('');
      setNewRankOrder((prev) => prev + 1);
      onEnsureCommanderDefaults({ rankId: res.rankId });
      onStatus('Added naval rank.');
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to save naval rank');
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
        {/* COLUMN 1: PLANETS */}
        <div
          data-config-field="lore.planets"
          className={cn(
            'min-h-0 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col overflow-hidden',
            planetsHighlight
          )}
        >
          <div className="shrink-0 px-3 py-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
              1. Planets ({visiblePlanets.length})
            </span>
            <ConfigHelpTrigger fieldKey="lore.planets" />
          </div>

          <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)] flex items-center gap-1.5">
            <input
              type="text"
              value={newPlanetName}
              onChange={(e) => setNewPlanetName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAddPlanet();
              }}
              placeholder="New planet..."
              aria-label="New planet name"
              className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
            />
            <ColorSwatchPicker
              value={newPlanetColor}
              onChange={setNewPlanetColor}
              title="New Planet Color"
              ariaLabel="New planet accent color"
              className="h-7 rounded-none border-2"
            />
            <DeckIconButton
              type="button"
              size="sm"
              variant="primary"
              disabled={busy || !newPlanetName.trim()}
              ariaLabel="Add Planet"
              title="Add Planet"
              onClick={() => void handleAddPlanet()}
            >
              <Plus className="size-3.5" />
            </DeckIconButton>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
            {visiblePlanets.map((p) => {
              const isEditing = editPlanet?.planetId === p.planetId;
              const isSelected = selectedPlanetId === p.planetId;
              const nationCount = snapshot.nations.filter((n) => n.planetId === p.planetId).length;
              return isEditing && editPlanet ? (
                <div
                  key={p.planetId}
                  className="p-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-cyan)] flex flex-col gap-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editPlanet.name}
                      onChange={(e) => setEditPlanet({ ...editPlanet, name: e.target.value })}
                      className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
                    />
                    <ColorSwatchPicker
                      value={editPlanet.accentColor || '#00e5ff'}
                      onChange={(hex) => setEditPlanet({ ...editPlanet, accentColor: hex })}
                      title={`Edit ${editPlanet.name || 'Planet'} Color`}
                      ariaLabel="Edit planet accent color"
                      className="h-7 rounded-none border-2"
                    />
                  </div>
                  <input
                    type="text"
                    value={editPlanet.description}
                    onChange={(e) => setEditPlanet({ ...editPlanet, description: e.target.value })}
                    placeholder="Planet description..."
                    className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
                  />
                  <div className="flex justify-end gap-1.5">
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditPlanet(null)}
                    >
                      Cancel
                    </DeckButton>
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="primary"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        onError(null);
                        try {
                          const res = await adminSaveLorePlanet(editPlanet);
                          onSnapshotUpdated(res.snapshot);
                          setEditPlanet(null);
                          onStatus(`Updated planet "${editPlanet.name}".`);
                        } catch (err) {
                          onError(err instanceof Error ? err.message : 'Failed to update planet');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Check className="size-3" />
                      <span>Save</span>
                    </DeckButton>
                  </div>
                </div>
              ) : (
                <div
                  key={p.planetId}
                  onClick={() => {
                    if (isSelected) {
                      setSelectedPlanetId(null);
                      setSelectedNationId(null);
                    } else {
                      setSelectedPlanetId(p.planetId);
                      setSelectedNationId(null);
                    }
                  }}
                  className={cn(
                    'px-2.5 py-2 rounded-none border-2 flex items-center justify-between gap-2 cursor-pointer spa-snap',
                    isSelected
                      ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] border-l-4'
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="size-2.5 shrink-0"
                        style={{ backgroundColor: p.accentColor || '#00e5ff' }}
                      />
                      <span className="font-mono text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                        {p.name}
                      </span>
                      <span className="ml-auto font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
                        {nationCount}N
                      </span>
                    </div>
                    {p.description && (
                      <div className="text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                        {p.description}
                      </div>
                    )}
                  </div>
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      ariaLabel={`Edit planet ${p.name}`}
                      onClick={() =>
                        setEditPlanet({
                          planetId: p.planetId,
                          planetKey: p.planetKey,
                          name: p.name,
                          description: p.description || '',
                          accentColor: p.accentColor || '#00e5ff',
                        })
                      }
                    >
                      <Pencil className="size-2.5" />
                    </DeckIconButton>
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      ariaLabel={`Delete planet ${p.name}`}
                      onClick={() =>
                        setDeleteTarget({ kind: 'planet', id: p.planetId, name: p.name })
                      }
                    >
                      <Trash2 className="size-2.5" />
                    </DeckIconButton>
                  </div>
                </div>
              );
            })}
            {visiblePlanets.length === 0 && (
              <div className="py-8 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
                No planets match.
              </div>
            )}
          </div>
        </div>

        {/* COLUMN 2: NATIONS */}
        <div
          data-config-field="lore.nations"
          className={cn(
            'min-h-0 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col overflow-hidden',
            nationsHighlight
          )}
        >
          <div className="shrink-0 px-3 py-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)] truncate">
                2. Nations ({visibleNations.length})
              </span>
              {cascadeFilter && selectedPlanetObj && (
                <span className="px-1 py-0.5 bg-[var(--spa-cyan-dim)] border border-[var(--spa-cyan)] font-mono text-[8px] font-bold uppercase text-[var(--spa-cyan)] truncate max-w-[90px]">
                  {selectedPlanetObj.name}
                </span>
              )}
            </div>
            <ConfigHelpTrigger fieldKey="lore.nations" />
          </div>

          <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)] flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <div className="w-28 shrink-0">
                <TacticalSelect
                  size="sm"
                  accent="cyan"
                  value={String(newNationPlanetId)}
                  options={planetOptions}
                  onValueChange={(val) => setNewNationPlanetId(Number(val))}
                  ariaLabel="Select parent planet"
                  placeholder="Planet..."
                />
              </div>
              <input
                type="text"
                value={newNationName}
                onChange={(e) => setNewNationName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddNation();
                }}
                placeholder="New nation..."
                aria-label="New nation name"
                className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
              />
              <ColorSwatchPicker
                value={newNationColor}
                onChange={setNewNationColor}
                title="New Nation Color"
                ariaLabel="New nation accent color"
                className="h-7 rounded-none border-2"
              />
              <DeckIconButton
                type="button"
                size="sm"
                variant="emerald"
                disabled={busy || !newNationName.trim() || newNationPlanetId <= 0}
                ariaLabel="Add Nation"
                title="Add Nation"
                onClick={() => void handleAddNation()}
              >
                <Plus className="size-3.5" />
              </DeckIconButton>
            </div>
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowNewNationCrest((v) => !v)}
                className="font-mono text-[9px] font-bold uppercase text-[var(--spa-text-secondary)] hover:text-[var(--spa-emerald)] cursor-pointer"
              >
                {showNewNationCrest ? '− Hide Crest Uploader' : '+ Attach Faction Crest (MinIO)'}
              </button>
              {newNationSymbolKey && (
                <span className="font-mono text-[9px] text-[var(--spa-emerald)]">CREST READY</span>
              )}
            </div>
            {showNewNationCrest && (
              <TacticalMediaSlot
                variant="portrait"
                category="portrait"
                label="New Faction Crest"
                value={newNationSymbolKey}
                tags={[
                  'faction_symbol',
                  newNationName.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_') || 'faction',
                ]}
                fit="contain"
                compact
                disabled={busy}
                pickerTitle="Select Faction Symbol"
                alphaCutout={{ defaultMode: 'solid_key', defaultAspect: 'square_1_1', maxDim: 512 }}
                onChange={setNewNationSymbolKey}
                onError={(msg) => onError(msg)}
              />
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
            {visibleNations.map((n) => {
              const isEditing = editNation?.nationId === n.nationId;
              const isSelected = selectedNationId === n.nationId;
              const navyCount = snapshot.navies.filter((nv) => nv.nationId === n.nationId).length;
              return isEditing && editNation ? (
                <div
                  key={n.nationId}
                  className="p-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-emerald)] flex flex-col gap-1.5"
                >
                  <TacticalSelect
                    size="sm"
                    accent="cyan"
                    value={String(editNation.planetId)}
                    options={planetOptions}
                    onValueChange={(val) =>
                      setEditNation({ ...editNation, planetId: Number(val) })
                    }
                    ariaLabel="Reparent Nation to Planet"
                    placeholder="Parent planet..."
                  />
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editNation.name}
                      onChange={(e) => setEditNation({ ...editNation, name: e.target.value })}
                      className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
                    />
                    <ColorSwatchPicker
                      value={editNation.accentColor || '#00ff88'}
                      onChange={(hex) => setEditNation({ ...editNation, accentColor: hex })}
                      title={`Edit ${editNation.name || 'Nation'} Color`}
                      ariaLabel="Edit nation accent color"
                      className="h-7 rounded-none border-2"
                    />
                  </div>
                  <input
                    type="text"
                    value={editNation.description}
                    onChange={(e) => setEditNation({ ...editNation, description: e.target.value })}
                    placeholder="Nation description..."
                    className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
                  />
                  <TacticalMediaSlot
                    variant="portrait"
                    category="portrait"
                    label="Faction Crest (Pilot Cards)"
                    value={editNation.symbolAssetKey}
                    tags={['faction_symbol', editNation.nationKey || 'faction']}
                    fit="contain"
                    compact
                    disabled={busy}
                    pickerTitle={`Select Faction Symbol — ${editNation.name}`}
                    alphaCutout={{ defaultMode: 'solid_key', defaultAspect: 'square_1_1', maxDim: 512 }}
                    onChange={(path) => setEditNation({ ...editNation, symbolAssetKey: path })}
                    onError={(msg) => onError(msg)}
                  />
                  <div className="flex justify-end gap-1.5">
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditNation(null)}
                    >
                      Cancel
                    </DeckButton>
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="emerald"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        onError(null);
                        try {
                          const res = await adminSaveLoreNation(editNation);
                          onSnapshotUpdated(res.snapshot);
                          setEditNation(null);
                          onStatus(`Updated nation "${editNation.name}".`);
                        } catch (err) {
                          onError(err instanceof Error ? err.message : 'Failed to update nation');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Check className="size-3" />
                      <span>Save</span>
                    </DeckButton>
                  </div>
                </div>
              ) : (
                <div
                  key={n.nationId}
                  onClick={() => setSelectedNationId(isSelected ? null : n.nationId)}
                  className={cn(
                    'px-2.5 py-2 rounded-none border-2 flex items-center justify-between gap-2 cursor-pointer spa-snap',
                    isSelected
                      ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] border-l-4'
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  <div className="min-w-0 flex-1 flex items-center gap-2">
                    {/* Rectangular Broadcast Deck Crest Frame (zero rounded-full) */}
                    <div
                      className="size-7 rounded-none border-2 flex items-center justify-center shrink-0 overflow-hidden bg-[#06070a]"
                      style={{ borderColor: n.accentColor || '#00ff88' }}
                      title={n.symbolAssetKey ? 'Faction crest assigned' : 'No crest assigned'}
                    >
                      {n.symbolAssetKey ? (
                        <img
                          src={resolveNarrativeMediaUrl(n.symbolAssetKey)}
                          alt={n.name}
                          className="w-5 h-5 object-contain"
                          draggable={false}
                        />
                      ) : (
                        <span
                          className="size-2.5"
                          style={{ backgroundColor: n.accentColor || '#00ff88' }}
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                          {n.name}
                        </span>
                        <span className="ml-auto font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
                          {navyCount}F
                        </span>
                      </div>
                      {n.description && (
                        <div className="text-[10px] text-[var(--spa-text-secondary)] truncate">
                          {n.description}
                        </div>
                      )}
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-1 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      ariaLabel={`Edit nation ${n.name}`}
                      onClick={() =>
                        setEditNation({
                          nationId: n.nationId,
                          planetId: n.planetId,
                          nationKey: n.nationKey,
                          name: n.name,
                          description: n.description || '',
                          accentColor: n.accentColor || '#00ff88',
                          symbolAssetKey: n.symbolAssetKey || '',
                        })
                      }
                    >
                      <Pencil className="size-2.5" />
                    </DeckIconButton>
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      ariaLabel={`Delete nation ${n.name}`}
                      onClick={() =>
                        setDeleteTarget({ kind: 'nation', id: n.nationId, name: n.name })
                      }
                    >
                      <Trash2 className="size-2.5" />
                    </DeckIconButton>
                  </div>
                </div>
              );
            })}
            {visibleNations.length === 0 && (
              <div className="py-8 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
                No nations in current scope.
              </div>
            )}
          </div>
        </div>

        {/* COLUMN 3: NAVIES */}
        <div
          data-config-field="lore.navies"
          className={cn(
            'min-h-0 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col overflow-hidden',
            naviesHighlight
          )}
        >
          <div className="shrink-0 px-3 py-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] truncate">
                3. Navies ({visibleNavies.length})
              </span>
              {cascadeFilter && selectedNationObj && (
                <span className="px-1 py-0.5 bg-[var(--spa-emerald-dim)] border border-[var(--spa-emerald)] font-mono text-[8px] font-bold uppercase text-[var(--spa-emerald)] truncate max-w-[90px]">
                  {selectedNationObj.name}
                </span>
              )}
            </div>
            <ConfigHelpTrigger fieldKey="lore.navies" />
          </div>

          <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)] flex items-center gap-1.5">
            <div className="w-28 shrink-0">
              <TacticalSelect
                size="sm"
                accent="emerald"
                value={String(newNavyNationId)}
                options={nationOptions}
                onValueChange={(val) => setNewNavyNationId(Number(val))}
                ariaLabel="Select parent nation"
                placeholder="Nation..."
              />
            </div>
            <input
              type="text"
              value={newNavyName}
              onChange={(e) => setNewNavyName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleAddNavy();
              }}
              placeholder="New navy..."
              aria-label="New navy name"
              className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
            />
            <ColorSwatchPicker
              value={newNavyColor}
              onChange={setNewNavyColor}
              title="New Navy Color"
              ariaLabel="New navy accent color"
              className="h-7 rounded-none border-2"
            />
            <DeckIconButton
              type="button"
              size="sm"
              variant="amber"
              disabled={busy || !newNavyName.trim() || newNavyNationId <= 0}
              ariaLabel="Add Navy"
              title="Add Navy"
              onClick={() => void handleAddNavy()}
            >
              <Plus className="size-3.5" />
            </DeckIconButton>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
            {visibleNavies.map((nv) => {
              const isEditing = editNavy?.navyId === nv.navyId;
              const cmdCount = snapshot.commanders.filter((c) => c.navyId === nv.navyId).length;
              return isEditing && editNavy ? (
                <div
                  key={nv.navyId}
                  className="p-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-amber)] flex flex-col gap-1.5"
                >
                  <TacticalSelect
                    size="sm"
                    accent="emerald"
                    value={String(editNavy.nationId)}
                    options={nationOptions}
                    onValueChange={(val) =>
                      setEditNavy({ ...editNavy, nationId: Number(val) })
                    }
                    ariaLabel="Reparent Navy to Nation"
                    placeholder="Parent nation..."
                  />
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editNavy.name}
                      onChange={(e) => setEditNavy({ ...editNavy, name: e.target.value })}
                      className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
                    />
                    <ColorSwatchPicker
                      value={editNavy.accentColor || '#ffaa00'}
                      onChange={(hex) => setEditNavy({ ...editNavy, accentColor: hex })}
                      title={`Edit ${editNavy.name || 'Navy'} Color`}
                      ariaLabel="Edit navy accent color"
                      className="h-7 rounded-none border-2"
                    />
                  </div>
                  <input
                    type="text"
                    value={editNavy.doctrineSummary}
                    onChange={(e) =>
                      setEditNavy({ ...editNavy, doctrineSummary: e.target.value })
                    }
                    placeholder="Fleet doctrine summary..."
                    className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
                  />
                  <div className="flex justify-end gap-1.5">
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditNavy(null)}
                    >
                      Cancel
                    </DeckButton>
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="amber"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        onError(null);
                        try {
                          const res = await adminSaveLoreNavy(editNavy);
                          onSnapshotUpdated(res.snapshot);
                          setEditNavy(null);
                          onStatus(`Updated navy "${editNavy.name}".`);
                        } catch (err) {
                          onError(err instanceof Error ? err.message : 'Failed to update navy');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Check className="size-3" />
                      <span>Save</span>
                    </DeckButton>
                  </div>
                </div>
              ) : (
                <div
                  key={nv.navyId}
                  className="px-2.5 py-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] flex items-center justify-between gap-2 spa-snap"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="size-2.5 shrink-0"
                        style={{ backgroundColor: nv.accentColor || '#ffaa00' }}
                      />
                      <span className="font-mono text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                        {nv.name}
                      </span>
                      <span className="ml-auto font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular shrink-0">
                        {cmdCount}C
                      </span>
                    </div>
                    {nv.doctrineSummary && (
                      <div className="text-[10px] text-[var(--spa-text-secondary)] truncate mt-0.5">
                        {nv.doctrineSummary}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      ariaLabel={`Edit navy ${nv.name}`}
                      onClick={() =>
                        setEditNavy({
                          navyId: nv.navyId,
                          nationId: nv.nationId,
                          navyKey: nv.navyKey,
                          name: nv.name,
                          doctrineSummary: nv.doctrineSummary || '',
                          accentColor: nv.accentColor || '#ffaa00',
                        })
                      }
                    >
                      <Pencil className="size-2.5" />
                    </DeckIconButton>
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      ariaLabel={`Delete navy ${nv.name}`}
                      onClick={() =>
                        setDeleteTarget({ kind: 'navy', id: nv.navyId, name: nv.name })
                      }
                    >
                      <Trash2 className="size-2.5" />
                    </DeckIconButton>
                  </div>
                </div>
              );
            })}
            {visibleNavies.length === 0 && (
              <div className="py-8 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
                No navies in current scope.
              </div>
            )}
          </div>
        </div>

        {/* COLUMN 4: NAVAL RANKS */}
        <div
          data-config-field="lore.ranks"
          className={cn(
            'min-h-0 rounded-none bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] flex flex-col overflow-hidden',
            ranksHighlight
          )}
        >
          <div className="shrink-0 px-3 py-2 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center justify-between gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-[0.1em] text-[var(--spa-magenta)]">
              4. Naval Ranks ({visibleRanks.length})
            </span>
            <ConfigHelpTrigger fieldKey="lore.ranks" />
          </div>

          <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)] flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5">
              <div className="w-16 shrink-0">
                <TacticalNumberInput
                  min={1}
                  max={99}
                  step={1}
                  integer
                  unit="#"
                  size="sm"
                  ariaLabel="New rank order"
                  value={newRankOrder}
                  onCommit={(v) => setNewRankOrder(v)}
                />
              </div>
              <input
                type="text"
                value={newRankTitle}
                onChange={(e) => setNewRankTitle(e.target.value)}
                placeholder="Title (Admiral)"
                aria-label="New rank title"
                className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
              />
              <input
                type="text"
                value={newRankAbbr}
                onChange={(e) => setNewRankAbbr(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleAddRank();
                }}
                placeholder="Adm."
                aria-label="New rank abbreviation"
                className="spa-input-deck h-7 w-16 shrink-0 px-2 font-mono text-[11px]"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex-1 min-w-0">
                <TacticalSelect
                  size="sm"
                  accent="magenta"
                  ariaLabel="New rank symbol key"
                  value={newRankSymbolKey || '__none__'}
                  onValueChange={(val) => setNewRankSymbolKey(val === '__none__' ? '' : val)}
                  options={rankSymbolSelectOptions}
                />
              </div>
              <DeckButton
                type="button"
                size="sm"
                variant="magenta"
                disabled={busy || !newRankTitle.trim() || !newRankAbbr.trim()}
                onClick={() => void handleAddRank()}
              >
                <Plus className="size-3" />
                <span>Add</span>
              </DeckButton>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-2 flex flex-col gap-1.5">
            {visibleRanks.map((r) => {
              const isEditing = editRank?.rankId === r.rankId;
              return isEditing && editRank ? (
                <div
                  key={r.rankId}
                  className="p-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-magenta)] flex flex-col gap-1.5"
                >
                  <div className="flex items-center gap-1.5">
                    <div className="w-16 shrink-0">
                      <TacticalNumberInput
                        min={1}
                        max={99}
                        step={1}
                        integer
                        unit="#"
                        size="sm"
                        value={editRank.rankOrder}
                        onCommit={(v) => setEditRank({ ...editRank, rankOrder: v })}
                      />
                    </div>
                    <input
                      type="text"
                      value={editRank.title}
                      onChange={(e) => setEditRank({ ...editRank, title: e.target.value })}
                      className="spa-input-deck h-7 flex-1 min-w-0 px-2 font-mono text-[11px]"
                    />
                    <input
                      type="text"
                      value={editRank.abbreviation}
                      onChange={(e) => setEditRank({ ...editRank, abbreviation: e.target.value })}
                      className="spa-input-deck h-7 w-16 shrink-0 px-2 font-mono text-[11px]"
                    />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <RankSymbolIcon
                      symbolKey={editRank.symbolKey}
                      size="sm"
                      primaryColor="#00e5ff"
                    />
                    <div className="flex-1 min-w-0">
                      <TacticalSelect
                        size="sm"
                        accent="magenta"
                        ariaLabel="Rank symbol key"
                        value={editRank.symbolKey || '__none__'}
                        onValueChange={(val) =>
                          setEditRank({ ...editRank, symbolKey: val === '__none__' ? '' : val })
                        }
                        options={rankSymbolSelectOptions}
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditRank(null)}
                    >
                      Cancel
                    </DeckButton>
                    <DeckButton
                      type="button"
                      size="sm"
                      variant="magenta"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        onError(null);
                        try {
                          const res = await adminSaveLoreNavalRank(editRank);
                          onSnapshotUpdated(res.snapshot);
                          setEditRank(null);
                          onStatus(`Updated rank "${editRank.title}".`);
                        } catch (err) {
                          onError(err instanceof Error ? err.message : 'Failed to update rank');
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      <Check className="size-3" />
                      <span>Save</span>
                    </DeckButton>
                  </div>
                </div>
              ) : (
                <div
                  key={r.rankId}
                  className="px-2.5 py-2 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] flex items-center justify-between gap-2 font-mono text-[11px] spa-snap"
                >
                  <span className="inline-flex items-center gap-1.5 text-[var(--spa-text-primary)] spa-tabular min-w-0 truncate">
                    {r.symbolKey && (
                      <RankSymbolIcon symbolKey={r.symbolKey} size="sm" primaryColor="#00e5ff" />
                    )}
                    <span className="text-[var(--spa-text-muted)] shrink-0">#{r.rankOrder}</span>
                    <span className="font-bold truncate">{r.title}</span>
                    <span className="text-[var(--spa-cyan)] shrink-0">({r.abbreviation})</span>
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="secondary"
                      ariaLabel={`Edit rank ${r.title}`}
                      onClick={() =>
                        setEditRank({
                          rankId: r.rankId,
                          rankOrder: r.rankOrder,
                          title: r.title,
                          abbreviation: r.abbreviation,
                          symbolKey: r.symbolKey || '',
                        })
                      }
                    >
                      <Pencil className="size-2.5" />
                    </DeckIconButton>
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="danger"
                      disabled={busy}
                      ariaLabel={`Delete rank ${r.title}`}
                      onClick={() =>
                        setDeleteTarget({ kind: 'rank', id: r.rankId, name: r.title })
                      }
                    >
                      <Trash2 className="size-2.5" />
                    </DeckIconButton>
                  </div>
                </div>
              );
            })}
            {visibleRanks.length === 0 && (
              <div className="py-8 text-center font-mono text-[10px] text-[var(--spa-text-muted)]">
                No naval ranks match.
              </div>
            )}
          </div>
        </div>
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
