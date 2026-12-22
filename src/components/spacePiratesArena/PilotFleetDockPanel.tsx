// src/components/spacePiratesArena/PilotFleetDockPanel.tsx
// 40-Pilot Fleet Docking Roster (Battalion I & Battalion II × 4 Squads × 5 Ships)
// Real-time DB-driven rank cap & Command Ship validation + pre-match 5-layer synergy preview.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  Crown,
  GitBranch,
  Lock,
  PackageOpen,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import type { PilotProfile } from '../../services/pilotAdminService';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchMyFleetPilots,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
  saveMyFleetPilots,
} from '../../services/pilotFleetService';
import { PilotInspectEvoModal } from './PilotInspectEvoModal';
import type { SPASquadComp, SPAUnitConfig } from '../../services/spaService';
import { formatUnitClassName } from '../../utils/unitFormatting';
import {
  checkCandidatePilotForSlot,
  evaluateSquadSynergy,
  fleetSlotKey,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';

export interface PilotFleetDockPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  units: Record<string, SPAUnitConfig>;
  squadsById: Record<number, SPASquadComp>;
  onSavedCountChange?: (slottedCount: number) => void;
}

interface PickingTarget {
  battalionIndex: number;
  squadSlot: number;
  shipIndex: number;
  unitClass: string;
}

export const PilotFleetDockPanel: React.FC<PilotFleetDockPanelProps> = ({
  open,
  onOpenChange,
  units,
  squadsById,
  onSavedCountChange,
}) => {
  const [catalog, setCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [inventory, setInventory] = useState<PlayerPilotInventory | null>(null);
  const [slots, setSlots] = useState<PlayerFleetPilotSlot[]>([]);
  const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const [pickingTarget, setPickingTarget] = useState<PickingTarget | null>(null);
  const [inspectPilotId, setInspectPilotId] = useState<number | null>(null);
  const [inspectOpen, setInspectOpen] = useState<boolean>(false);
  const [pilotSearch, setPilotSearch] = useState('');
  const [rankFilter, setRankFilter] = useState<string>('all');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const [cat, mine, inv] = await Promise.all([
        fetchPlayerPilotCatalog(),
        fetchMyFleetPilots(),
        fetchPlayerPilotInventory().catch(() => null),
      ]);
      setCatalog(cat);
      setSlots(mine.slots ?? []);
      if (inv) setInventory(inv);
      setDirty(false);
      onSavedCountChange?.((mine.slots ?? []).length);
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load pilot roster',
      });
    } finally {
      setLoading(false);
    }
  }, [onSavedCountChange]);

  useEffect(() => {
    if (open) {
      void loadAll();
    }
  }, [open, loadAll]);

  // Synchronize stored pilot slots' unitClass with current chassis docked in squadsById,
  // dropping orphaned pilot entries whose ship bay is now empty (drone ships simply have no slot entry).
  const effectiveSlots = useMemo(() => {
    const active: PlayerFleetPilotSlot[] = [];
    for (const s of slots) {
      const globalSquadId = (s.battalionIndex - 1) * 4 + s.squadSlot;
      const dockedClass = squadsById[globalSquadId]?.units[s.shipIndex];
      if (dockedClass) {
        active.push({ ...s, unitClass: dockedClass });
      }
    }
    return active;
  }, [slots, squadsById]);

  const slotMap = useMemo(() => {
    const m = new Map<string, PlayerFleetPilotSlot>();
    for (const s of effectiveSlots) {
      m.set(fleetSlotKey(s.battalionIndex, s.squadSlot, s.shipIndex), s);
    }
    return m;
  }, [effectiveSlots]);

  const pilotsById = useMemo(() => {
    const m = new Map<number, PilotProfile>();
    for (const p of catalog?.pilots ?? []) m.set(p.pilotId, p);
    return m;
  }, [catalog]);

  const ranksBySlug = useMemo(() => {
    const m = new Map<string, { displayName: string; abbreviation: string; rankOrder: number; canPilotCommandShip: boolean }>();
    for (const r of catalog?.ranks ?? []) m.set(r.rankSlug, r);
    return m;
  }, [catalog]);

  const validation = useMemo(() => {
    if (!catalog) {
      return {
        valid: true,
        errors: [],
        slotErrors: new Map<string, string>(),
        admiralCountByBattalion: { 1: 0, 2: 0 },
        grandAdmiralCount: 0,
        assignedPilotIds: new Set<number>(),
      };
    }
    return validateFleetPilots(effectiveSlots, catalog, units);
  }, [effectiveSlots, catalog, units]);

  const handleAssignPilot = (target: PickingTarget, pilotId: number) => {
    setSlots((prev) => {
      const filtered = prev.filter(
        (s) =>
          !(
            s.battalionIndex === target.battalionIndex &&
            s.squadSlot === target.squadSlot &&
            s.shipIndex === target.shipIndex
          )
      );
      return [
        ...filtered,
        {
          battalionIndex: target.battalionIndex,
          squadSlot: target.squadSlot,
          shipIndex: target.shipIndex,
          unitClass: target.unitClass,
          pilotId,
        },
      ];
    });
    setDirty(true);
    setPickingTarget(null);
    setStatusMsg(null);
  };

  const handleClearSlot = (b: number, q: number, sIdx: number) => {
    setSlots((prev) =>
      prev.filter(
        (s) => !(s.battalionIndex === b && s.squadSlot === q && s.shipIndex === sIdx)
      )
    );
    setDirty(true);
    setStatusMsg(null);
  };

  const handleSaveFleet = async () => {
    if (!validation.valid) {
      setStatusMsg({
        kind: 'err',
        text: validation.errors[0] || 'Resolve fleet validation errors before saving.',
      });
      return;
    }
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await saveMyFleetPilots(effectiveSlots);
      setSlots(res.slots ?? []);
      setDirty(false);
      onSavedCountChange?.((res.slots ?? []).length);
      setStatusMsg({
        kind: 'ok',
        text: `Saved ${(res.slots ?? []).length}/40 unique fleet pilots cleanly.`,
      });
    } catch (err) {
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save fleet pilots',
      });
    } finally {
      setSaving(false);
    }
  };

  const pickerCandidates = useMemo(() => {
    if (!catalog || !pickingTarget) return [];
    const q = pilotSearch.trim().toLowerCase();
    return catalog.pilots
      .filter((p) => {
        if (rankFilter === 'admiral_tier') {
          if (!ranksBySlug.get(p.rankSlug)?.canPilotCommandShip) return false;
        } else if (rankFilter !== 'all' && p.rankSlug !== rankFilter) {
          return false;
        }
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.slug.toLowerCase().includes(q) &&
          !p.rankSlug.toLowerCase().includes(q) &&
          !(p.preferredUnitClass || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .map((p) => {
        const blockReason = checkCandidatePilotForSlot(
          p,
          pickingTarget,
          effectiveSlots,
          catalog,
          units
        );
        const preferredMatch =
          Boolean(p.preferredUnitClass) && p.preferredUnitClass === pickingTarget.unitClass;
        return { pilot: p, blockReason, preferredMatch };
      })
      .sort((a, b) => {
        // Legal pilots first, then preferred-hull match, then rank order descending
        if (Boolean(a.blockReason) !== Boolean(b.blockReason)) {
          return a.blockReason ? 1 : -1;
        }
        if (a.preferredMatch !== b.preferredMatch) {
          return a.preferredMatch ? -1 : 1;
        }
        const ra = ranksBySlug.get(a.pilot.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.pilot.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.pilot.name.localeCompare(b.pilot.name);
      });
  }, [catalog, pickingTarget, pilotSearch, rankFilter, effectiveSlots, units, ranksBySlug]);

  const battalionSquadSlots = [1, 2, 3, 4] as const;

  const handleOuterOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && (pickingTarget || inspectOpen)) return;
    onOpenChange(nextOpen);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOuterOpenChange}>
        <DialogContent className="sm:max-w-6xl max-w-6xl w-[96vw] h-[88vh] flex flex-col bg-slate-950 border border-cyan-500/40 text-slate-100 p-4 gap-3">
        <DialogHeader className="shrink-0 border-b border-slate-800 pb-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="font-mono text-sm uppercase tracking-wider text-cyan-300 flex items-center gap-2">
                <Users className="size-4" />
                40-Pilot Fleet Docking Roster (2 Battalions × 4 Squads × 5 Ships)
              </DialogTitle>
              <DialogDescription className="font-mono text-[11px] text-slate-400">
                Assign unique pilot IDs per ship bay. Active combat deployment remains capped at 15 ships (excluding Admiral auxiliaries).
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="font-mono text-[10px] border-cyan-500/50 text-cyan-200">
                Slotted: {effectiveSlots.length}/40
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px] border-amber-500/50 text-amber-300">
                Grand Admiral: {validation.grandAdmiralCount}/1
              </Badge>
              <Badge variant="outline" className="font-mono text-[10px] border-purple-500/50 text-purple-300">
                B1 ADM: {validation.admiralCountByBattalion[1] ?? 0}/1 · B2 ADM:{' '}
                {validation.admiralCountByBattalion[2] ?? 0}/1
              </Badge>
              {catalog && inventory && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setInspectPilotId(catalog.pilots[0]?.pilotId ?? null);
                    setInspectOpen(true);
                  }}
                  className="h-7 px-2.5 text-[11px] font-mono border-amber-500/50 text-amber-200 hover:bg-amber-950/40"
                >
                  <PackageOpen className="size-3.5 mr-1" />
                  Packs &amp; Evo (
                  {Object.values(inventory.packs ?? {}).reduce((a, b) => a + b, 0)})
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={loading || saving}
                onClick={() => void loadAll()}
                className="h-7 px-2 text-[11px] font-mono border-slate-700"
              >
                <RefreshCw className="size-3.5" />
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={saving || !validation.valid}
                onClick={() => void handleSaveFleet()}
                className="h-7 px-3 text-[11px] font-mono bg-emerald-500 text-slate-950 hover:bg-emerald-400"
              >
                <Save className="size-3.5 mr-1" />
                {saving ? 'Saving...' : dirty ? 'Save Fleet*' : 'Save Fleet'}
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Battalion Switcher + Validation Banner */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {([1, 2] as const).map((b) => (
              <Button
                key={b}
                type="button"
                size="sm"
                variant={activeBattalion === b ? 'default' : 'outline'}
                onClick={() => setActiveBattalion(b)}
                className={
                  activeBattalion === b
                    ? 'h-7 px-3 text-xs font-mono bg-cyan-500 text-slate-950 hover:bg-cyan-400'
                    : 'h-7 px-3 text-xs font-mono border-slate-700 bg-slate-900 text-slate-300'
                }
              >
                Battalion {b === 1 ? 'I (Squads 1–4)' : 'II (Squads 5–8)'}
              </Button>
            ))}
          </div>

          {statusMsg && (
            <div
              className={`px-2.5 py-1 rounded border text-[11px] font-mono flex items-center gap-1.5 ${
                statusMsg.kind === 'ok'
                  ? 'border-emerald-500/50 bg-emerald-950/50 text-emerald-300'
                  : 'border-red-500/50 bg-red-950/50 text-red-300'
              }`}
            >
              {statusMsg.kind === 'ok' ? (
                <Check className="size-3.5" />
              ) : (
                <AlertTriangle className="size-3.5" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}

          {!validation.valid && (
            <div className="px-2.5 py-1 rounded border border-red-500/60 bg-red-950/60 text-[11px] font-mono text-red-200 flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span className="truncate max-w-[440px]">{validation.errors[0]}</span>
            </div>
          )}
        </div>

        {/* Main 4-Squad × 5-Ship Grid for Active Battalion */}
        <ScrollArea className="flex-1 min-h-0 pr-2">
          {loading && !catalog ? (
            <div className="p-8 text-center font-mono text-xs text-slate-400">
              Hydrating Pilot Roster &amp; Rank Caps...
            </div>
          ) : (
            <div className="flex flex-col gap-3 pb-2">
              {battalionSquadSlots.map((sqSlot) => {
                const globalSquadId = (activeBattalion - 1) * 4 + sqSlot;
                const sqComp = squadsById[globalSquadId];
                const sqSlots = effectiveSlots.filter(
                  (s) => s.battalionIndex === activeBattalion && s.squadSlot === sqSlot
                );
                const synergy = catalog
                  ? evaluateSquadSynergy(activeBattalion, sqSlot, sqSlots, catalog)
                  : null;

                return (
                  <div
                    key={globalSquadId}
                    className="rounded border border-slate-800 bg-slate-900/60 p-3 flex flex-col gap-2.5"
                  >
                    {/* Squad Header + Pre-Match Synergy Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 pb-2">
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <span className="font-bold text-cyan-300">
                          B{activeBattalion} · {sqComp?.name || `Squad ${globalSquadId}`}
                        </span>
                        {synergy?.leaderName && (
                          <Badge variant="outline" className="text-[10px] border-amber-500/50 text-amber-200">
                            <Crown className="size-3 mr-1" />
                            Lead: {synergy.leaderRankLabel} {synergy.leaderName} ({synergy.leaderPlacementPref})
                          </Badge>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 font-mono">
                        {synergy && (
                          <>
                            <Badge
                              variant="outline"
                              className={
                                synergy.fullChainOfCommand
                                  ? 'text-[10px] border-emerald-400 bg-emerald-500/20 text-emerald-200'
                                  : 'text-[10px] border-slate-700 text-slate-400'
                              }
                            >
                              <Sparkles className="size-3 mr-1" />
                              {synergy.fullChainOfCommand
                                ? 'FULL CHAIN OF COMMAND (5/5)'
                                : `Chain ${synergy.presentChainTiers.size}/5`}
                            </Badge>
                            <Badge variant="outline" className="text-[10px] border-cyan-500/40 text-cyan-200">
                              <Award className="size-3 mr-1" />
                              Affinity {synergy.preferredMatches}/{synergy.slottedCount}
                            </Badge>
                          </>
                        )}
                      </div>
                    </div>

                    {/* 5 Ship Bays */}
                    <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                      {[0, 1, 2, 3, 4].map((shipIdx) => {
                        const dockedClass = sqComp?.units[shipIdx] || '';
                        const slotKey = fleetSlotKey(activeBattalion, sqSlot, shipIdx);
                        const assigned = slotMap.get(slotKey);
                        const unitClass = dockedClass;
                        const unitCfg = unitClass ? units[unitClass] : undefined;
                        const pilot = assigned ? pilotsById.get(assigned.pilotId) : undefined;
                        const rank = pilot ? ranksBySlug.get(pilot.rankSlug) : undefined;
                        const slotErr = validation.slotErrors.get(slotKey);
                        const isCmdShip = Boolean(unitCfg?.isCommandShip);
                        const prefMatched =
                          Boolean(pilot && unitClass && pilot.preferredUnitClass === unitClass);

                        return (
                          <div
                            key={shipIdx}
                            className={`rounded border p-2 flex flex-col justify-between gap-1.5 font-mono text-[11px] min-h-[108px] ${
                              slotErr
                                ? 'border-red-500 bg-red-950/40'
                                : pilot
                                ? prefMatched
                                  ? 'border-emerald-500/60 bg-emerald-950/20'
                                  : 'border-cyan-500/40 bg-slate-950/75'
                                : 'border-slate-800 bg-slate-950/50'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] text-slate-400 truncate">
                                #{shipIdx + 1}{' '}
                                {unitCfg?.displayName ||
                                  (unitClass ? formatUnitClassName(unitClass) : 'Empty Bay')}
                              </span>
                              {isCmdShip && (
                                <span
                                  title="Command Ship: Strictly Admiral-tier pilots only"
                                  className="inline-flex items-center text-[9px] text-amber-300 shrink-0"
                                >
                                  <Lock className="size-2.5 mr-0.5" />
                                  ADM
                                </span>
                              )}
                            </div>

                            {pilot ? (
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="font-semibold text-slate-100 truncate">
                                    {pilot.name}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className="text-[9px] px-1 py-0 border-amber-500/50 text-amber-300 shrink-0"
                                  >
                                    {rank?.abbreviation ?? pilot.rankSlug}
                                  </Badge>
                                </div>
                                <div className="flex items-center justify-between gap-1 text-[9px]">
                                  {prefMatched ? (
                                    <span className="text-emerald-300 font-semibold">
                                      ★ Preferred Hull
                                    </span>
                                  ) : pilot.preferredUnitClass ? (
                                    <span className="text-slate-400 truncate">
                                      Pref: {formatUnitClassName(pilot.preferredUnitClass)}
                                    </span>
                                  ) : (
                                    <span className="text-slate-500">Universal</span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="text-[10px] text-slate-500 italic">
                                {unitClass ? 'No pilot assigned' : 'Dock a ship in squad first'}
                              </div>
                            )}

                            {slotErr && (
                              <div className="text-[9px] text-red-300 leading-tight">{slotErr}</div>
                            )}

                            <div className="flex items-center justify-between gap-1 pt-1 border-t border-slate-800/80">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={!unitClass || !catalog}
                                onClick={() => {
                                  setPilotSearch('');
                                  setRankFilter(isCmdShip ? 'admiral_tier' : 'all');
                                  setPickingTarget({
                                    battalionIndex: activeBattalion,
                                    squadSlot: sqSlot,
                                    shipIndex: shipIdx,
                                    unitClass,
                                  });
                                }}
                                className="h-6 px-1.5 text-[10px] font-mono border-slate-700 flex-1"
                              >
                                <UserPlus className="size-3 mr-1" />
                                {pilot ? 'Swap' : 'Assign'}
                              </Button>
                              {pilot && (
                                <>
                                  {inventory && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => {
                                        setInspectPilotId(pilot.pilotId);
                                        setInspectOpen(true);
                                      }}
                                      className="h-6 w-6 p-0 text-amber-300 hover:text-amber-200"
                                      title="Inspect pilot & full linear evolution tree"
                                    >
                                      <GitBranch className="size-3" />
                                    </Button>
                                  )}
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => handleClearSlot(activeBattalion, sqSlot, shipIdx)}
                                    className="h-6 w-6 p-0 text-slate-400 hover:text-red-300"
                                    title="Unassign pilot"
                                  >
                                    <X className="size-3" />
                                  </Button>
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Active 5-Layer Brain Summary Strip */}
                    {synergy && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1">
                        {synergy.layers.map((l) => (
                          <div
                            key={l.layer}
                            className={`px-2 py-1 rounded border text-[10px] font-mono ${
                              l.active
                                ? 'border-cyan-500/40 bg-cyan-950/25 text-cyan-100'
                                : 'border-slate-800 bg-slate-950/40 text-slate-500'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold truncate">{l.label}</span>
                              <span className="text-[9px]">{l.active ? 'ON' : 'ENS'}</span>
                            </div>
                            <div className="text-[9px] truncate opacity-85">{l.summary}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>
        </DialogContent>
      </Dialog>

      {/* Sibling Pilot Selector Modal for Clicked Ship Bay */}
      <Dialog
        open={Boolean(open && pickingTarget && catalog)}
        onOpenChange={(next) => {
          if (!next) setPickingTarget(null);
        }}
      >
        {pickingTarget && catalog && (
          <DialogContent
            showCloseButton={false}
            className="w-[95vw] sm:max-w-2xl max-w-2xl max-h-[80vh] flex flex-col rounded border border-amber-500/50 bg-slate-950 text-slate-100 p-4 gap-3 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-2">
              <div className="font-mono">
                <DialogTitle className="text-xs font-bold uppercase text-amber-300 flex items-center gap-1.5">
                  <Shield className="size-3.5" />
                  Assign Pilot → B{pickingTarget.battalionIndex}-S{pickingTarget.squadSlot}-Ship
                  {pickingTarget.shipIndex + 1} ({formatUnitClassName(pickingTarget.unitClass)})
                </DialogTitle>
                {units[pickingTarget.unitClass]?.isCommandShip && (
                  <DialogDescription className="text-[10px] text-amber-200 mt-0.5">
                    Command Ship Bay: Strictly locked to Admiral-tier pilots.
                  </DialogDescription>
                )}
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setPickingTarget(null)}
                className="h-7 w-7 p-0 text-slate-400"
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={pilotSearch}
                onChange={(e) => setPilotSearch(e.target.value)}
                placeholder="Search pilot name, rank, or preferred hull..."
                className="h-8 text-xs font-mono bg-slate-900 border-slate-700 flex-1"
              />
              <select
                value={rankFilter}
                onChange={(e) => setRankFilter(e.target.value)}
                className="h-8 rounded bg-slate-900 border border-slate-700 px-2 text-xs font-mono text-slate-100"
              >
                <option value="all">All Ranks</option>
                {catalog.ranks.some((r) => r.canPilotCommandShip) && (
                  <option value="admiral_tier">Admiral Tier</option>
                )}
                {catalog.ranks.map((r) => (
                  <option key={r.rankSlug} value={r.rankSlug}>
                    {r.displayName}
                  </option>
                ))}
              </select>
            </div>

            <ScrollArea className="flex-1 min-h-0 pr-1">
              <div className="flex flex-col gap-1.5">
                {pickerCandidates.map(({ pilot, blockReason, preferredMatch }) => {
                  const rk = ranksBySlug.get(pilot.rankSlug);
                  const disabled = Boolean(blockReason);
                  return (
                    <button
                      key={pilot.pilotId}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleAssignPilot(pickingTarget, pilot.pilotId)}
                      className={`w-full text-left p-2.5 rounded border font-mono text-xs transition ${
                        disabled
                          ? 'border-slate-800 bg-slate-900/30 text-slate-500 cursor-not-allowed opacity-60'
                          : preferredMatch
                          ? 'border-emerald-500/60 bg-emerald-950/30 text-emerald-100 hover:border-emerald-400'
                          : 'border-slate-700 bg-slate-900/70 text-slate-100 hover:border-cyan-400'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge variant="outline" className="text-[10px] border-amber-500/50 text-amber-300">
                            {rk?.abbreviation ?? pilot.rankSlug}
                          </Badge>
                          <span className="font-semibold truncate">{pilot.name}</span>
                          {preferredMatch && (
                            <Badge className="text-[9px] bg-emerald-500 text-slate-950">
                              ★ Affinity Match
                            </Badge>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          #{pilot.pilotId} · {pilot.formationPlacementPref}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-between gap-2">
                        <span>
                          Pref Hull:{' '}
                          {pilot.preferredUnitClass
                            ? formatUnitClassName(pilot.preferredUnitClass)
                            : 'Universal'}
                          {pilot.commandShipAuxCap > 0
                            ? ` · Aux Cap: ${pilot.commandShipAuxCap} (${pilot.commandShipAuxUnitClass})`
                            : ''}
                        </span>
                        {blockReason && (
                          <span className="text-red-400 truncate max-w-[300px]">{blockReason}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
                {pickerCandidates.length === 0 && (
                  <div className="p-6 text-center text-xs font-mono text-slate-500">
                    No pilots match this filter. Create pilots in Admin → Pilot System first.
                  </div>
                )}
              </div>
            </ScrollArea>
          </DialogContent>
        )}
      </Dialog>

      {/* Pilot Inspection Card, Packs, Dismantle & Full Linear Evo-Tree Preview Modal */}
      {catalog && inventory && (
        <PilotInspectEvoModal
          open={open && inspectOpen}
          initialPilotId={inspectPilotId}
          catalog={catalog}
          inventory={inventory}
          onInventoryUpdated={setInventory}
          onClose={() => setInspectOpen(false)}
        />
      )}
    </>
  );
};
