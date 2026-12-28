// src/components/spacePiratesArena/PilotFleetDockPanel.tsx
// 40-Pilot Fleet Docking Roster (Battalion I & Battalion II × 4 Squads × 5 Ships)
// Real-time DB-driven rank cap & Command Ship validation + pre-match 5-layer synergy preview.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { ChamferButton, TacticalFrame, TacticalSelect } from '@/components/ui/tactical';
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
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import {
  checkCandidatePilotForSlot,
  evaluateSquadSynergy,
  fleetSlotKey,
  isFlagshipPilotSlot,
  isRankFlagshipOnly,
  resolveFleetCosmeticOverrideKitWireId,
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

  const loadSeqRef = useRef<number>(0);

  const loadAll = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    setLoading(true);
    setStatusMsg(null);
    try {
      const [cat, mine, inv] = await Promise.all([
        fetchPlayerPilotCatalog(),
        fetchMyFleetPilots(),
        fetchPlayerPilotInventory().catch(() => null),
      ]);
      if (loadSeqRef.current !== seq) return;
      setCatalog(cat);
      setSlots(mine.slots ?? []);
      if (inv) setInventory(inv);
      setDirty(false);
      onSavedCountChange?.((mine.slots ?? []).length);
    } catch (err) {
      if (loadSeqRef.current !== seq) return;
      setStatusMsg({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to load pilot roster',
      });
    } finally {
      if (loadSeqRef.current === seq) {
        setLoading(false);
      }
    }
  }, [onSavedCountChange]);

  useEffect(() => {
    if (open) {
      void loadAll();
    } else {
      loadSeqRef.current += 1;
    }
    return () => {
      loadSeqRef.current += 1;
    };
  }, [open, loadAll]);

  // Synchronize stored pilot slots' unitClass with current chassis docked in squadsById,
  // preserving Flagship sentinel (0,0,0) and dropping orphaned battalion entries.
  const effectiveSlots = useMemo(() => {
    const active: PlayerFleetPilotSlot[] = [];
    for (const s of slots) {
      if (isFlagshipPilotSlot(s)) {
        active.push({ ...s, unitClass: 'flagship' });
        continue;
      }
      const globalSquadId = (s.battalionIndex - 1) * 4 + s.squadSlot;
      const dockedClass = squadsById[globalSquadId]?.units[s.shipIndex];
      if (dockedClass) {
        active.push({ ...s, unitClass: dockedClass });
      }
    }
    return active;
  }, [slots, squadsById]);

  const flagshipSlot = useMemo(
    () => effectiveSlots.find((s) => isFlagshipPilotSlot(s)) ?? null,
    [effectiveSlots]
  );
  const fleetOnlySlottedCount = useMemo(
    () => effectiveSlots.filter((s) => !isFlagshipPilotSlot(s)).length,
    [effectiveSlots]
  );
  const flagshipCosmeticOverrideWireId = useMemo(
    () => resolveFleetCosmeticOverrideKitWireId(effectiveSlots, catalog),
    [effectiveSlots, catalog]
  );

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
    const m = new Map<
      string,
      {
        displayName: string;
        abbreviation: string;
        rankOrder: number;
        canPilotCommandShip: boolean;
        isFlagshipOnly?: boolean;
        commandScope?: string;
        rankSlug: string;
      }
    >();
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
        admiralFleetCount: 0,
        captainCountByBattalion: { 1: 0, 2: 0 },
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
      const savedFlagship = (res.slots ?? []).some((s) => isFlagshipPilotSlot(s));
      const savedFleetCount = (res.slots ?? []).filter((s) => !isFlagshipPilotSlot(s)).length;
      setStatusMsg({
        kind: 'ok',
        text: `Saved ${savedFleetCount}/40 fleet pilots${savedFlagship ? ' + Grand Admiral Flagship' : ''} cleanly.`,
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
    const pickingFlagship = isFlagshipPilotSlot(pickingTarget);
    const q = pilotSearch.trim().toLowerCase();
    return catalog.pilots
      .filter((p) => {
        const rk = catalog.ranks.find((r) => r.rankSlug === p.rankSlug);
        const isGadm = isRankFlagshipOnly(rk);
        if (pickingFlagship && !isGadm) return false;
        if (!pickingFlagship && isGadm) return false;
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
        <DialogContent className="sm:max-w-6xl max-w-6xl w-[96vw] h-[88vh] p-0 border-0 bg-transparent shadow-none flex flex-col">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="cyan"
          className="w-full h-full shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
          contentClassName="p-4 gap-3 flex flex-col min-h-0"
        >
        <DialogHeader className="shrink-0 border-b border-[var(--spa-border-dim)] pb-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <div>
              <DialogTitle className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)] flex items-center gap-2">
                <Users className="size-4" />
                40-Pilot Fleet Docking Roster (2 Battalions × 4 Squads × 5 Ships)
              </DialogTitle>
              <DialogDescription className="font-mono text-[11px] text-[var(--spa-text-secondary)]">
                Assign unique pilot IDs per ship bay. Active combat deployment remains capped at 15 ships (excluding Admiral auxiliaries).
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="rounded-none font-mono text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                Fleet: {fleetOnlySlottedCount}/40
              </Badge>
              <Badge variant="outline" className="rounded-none font-mono text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                Flagship GADM: {validation.grandAdmiralCount}/1
              </Badge>
              <Badge variant="outline" className="rounded-none font-mono text-[10px] border-purple-500/50 text-purple-300">
                ADM: {validation.admiralFleetCount}/1 · CAPT B1:{validation.captainCountByBattalion[1] ?? 0}/1 B2:{validation.captainCountByBattalion[2] ?? 0}/1
              </Badge>
              {catalog && inventory && (
                <ChamferButton
                  type="button"
                  size="xs"
                  variant="telemetry"
                  onClick={() => {
                    setInspectPilotId(catalog.pilots[0]?.pilotId ?? null);
                    setInspectOpen(true);
                  }}
                >
                  <PackageOpen className="size-3.5" />
                  <span>
                    Packs &amp; Evo (
                    {Object.values(inventory.packs ?? {}).reduce((a, b) => a + b, 0)})
                  </span>
                </ChamferButton>
              )}
              <ChamferButton
                type="button"
                size="xs"
                variant="ghost"
                disabled={loading || saving}
                onClick={() => void loadAll()}
                title="Refresh roster"
              >
                <RefreshCw className="size-3.5" />
              </ChamferButton>
              <ChamferButton
                type="button"
                size="xs"
                variant="primary"
                disabled={saving || !validation.valid}
                onClick={() => void handleSaveFleet()}
                title={!validation.valid ? validation.errors[0] : 'Save fleet loadout'}
              >
                {!validation.valid ? <Lock className="size-3.5" /> : <Save className="size-3.5" />}
                <span>
                  {saving
                    ? 'Saving...'
                    : !validation.valid
                    ? 'Save Locked'
                    : dirty
                    ? 'Save Loadout*'
                    : 'Save Loadout'}
                </span>
              </ChamferButton>
            </div>
          </div>
        </DialogHeader>

        {/* Dedicated Player Flagship Pilot Bay (Grand Admiral Only · 40 Fleet + 1 Flagship) */}
        {(() => {
          const flagKey = fleetSlotKey(0, 0, 0);
          const flagPilot = flagshipSlot ? pilotsById.get(flagshipSlot.pilotId) : undefined;
          const flagRank = flagPilot ? ranksBySlug.get(flagPilot.rankSlug) : undefined;
          const flagErr = validation.slotErrors.get(flagKey);
          const flagPortraitUrl = flagPilot ? resolveNarrativeMediaUrl(flagPilot.portraitAssetKey) : '';
          return (
            <div
              title={flagErr || undefined}
              className={`shrink-0 px-3 py-2 spa-chamfer-sm border flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] ${
                flagErr
                  ? 'border-rose-400 bg-rose-950/75 shadow-[0_0_16px_rgba(244,63,94,0.5)]'
                  : 'border-[var(--spa-border-amber)] bg-[rgba(28,18,6,0.55)]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`size-9 shrink-0 rounded-sm border overflow-hidden flex items-center justify-center ${
                    flagErr
                      ? 'border-rose-400 bg-[radial-gradient(circle,rgba(244,63,94,0.85),rgba(136,19,55,0.95))] shadow-[0_0_12px_rgba(244,63,94,0.85)]'
                      : 'border-[var(--spa-border-amber)] bg-slate-950/90'
                  }`}
                >
                  {flagPortraitUrl ? (
                    <img
                      src={flagPortraitUrl}
                      alt={flagPilot?.name ?? 'Flagship'}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Crown className="size-4 text-[var(--spa-amber-hot)]" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display text-[11px] font-bold uppercase tracking-[0.06em] text-[var(--spa-amber-hot)]">
                      Flagship Pilot Bay (Grand Admiral Only)
                    </span>
                    {flagPilot && (
                      <Badge variant="outline" className="rounded-none text-[9px] px-1 py-0 border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                        {flagRank?.abbreviation ?? flagPilot.rankSlug} · {(flagPilot.perkIds ?? []).length}/3 Perks
                      </Badge>
                    )}
                    {flagshipCosmeticOverrideWireId > 0 && (
                      <Badge variant="outline" className="rounded-none text-[9px] px-1.5 py-0 border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]">
                        <Sparkles className="size-2.5 mr-1" />
                        FLEET COSMETIC OVERRIDE ACTIVE
                      </Badge>
                    )}
                  </div>
                  <div className="text-[10px] text-[var(--spa-text-secondary)] truncate">
                    {flagErr ? (
                      <span className="text-rose-200 font-semibold">{flagErr}</span>
                    ) : flagPilot ? (
                      <span>
                        <strong className="text-white">{flagPilot.name}</strong> — Flagship-only perks (no AI doctrines; zero CoC impact).
                      </span>
                    ) : (
                      <span>Unassigned — slot a Grand Admiral for up to 3 Flagship perks &amp; fleet-wide cosmetic override.</span>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!catalog}
                  onClick={() => {
                    setPilotSearch('');
                    setRankFilter('all');
                    setPickingTarget({
                      battalionIndex: 0,
                      squadSlot: 0,
                      shipIndex: 0,
                      unitClass: 'flagship',
                    });
                  }}
                  className="h-7 rounded-none px-2 text-[10px] font-mono border-[var(--spa-border-amber)] bg-[var(--spa-surface-bulkhead)] hover:border-[var(--spa-amber-hot)] cursor-pointer"
                >
                  <Crown className="size-3 mr-1" />
                  {flagPilot ? 'Swap Grand Admiral' : 'Assign Grand Admiral'}
                </Button>
                {flagPilot && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => handleClearSlot(0, 0, 0)}
                    className="h-7 w-7 p-0 rounded-none text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] cursor-pointer"
                    title="Unassign Grand Admiral"
                  >
                    <X className="size-3.5" />
                  </Button>
                )}
              </div>
            </div>
          );
        })()}

        {/* Battalion Switcher + Validation Banner */}
        <div className="shrink-0 flex flex-wrap items-center justify-between gap-2 min-h-[28px]">
          <div className="flex items-center gap-1.5">
            {([1, 2] as const).map((b) => (
              <ChamferButton
                key={b}
                type="button"
                size="xs"
                variant={activeBattalion === b ? 'primary' : 'telemetry'}
                onClick={() => setActiveBattalion(b)}
              >
                Battalion {b === 1 ? 'I (Squads 1–4)' : 'II (Squads 5–8)'}
              </ChamferButton>
            ))}
          </div>

          {statusMsg && (
            <div
              className={`px-2.5 py-1 spa-chamfer-sm border text-[11px] font-mono flex items-center gap-1.5 ${
                statusMsg.kind === 'ok'
                  ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                  : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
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
            <div className="px-2.5 py-1 spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[11px] font-mono text-[var(--spa-danger)] flex items-center gap-1.5">
              <AlertTriangle className="size-3.5 shrink-0" />
              <span className="truncate max-w-[440px]">{validation.errors[0]}</span>
            </div>
          )}
        </div>

        {/* Main 4-Squad × 5-Ship Grid for Active Battalion */}
        <ScrollArea className="flex-1 min-h-0 pr-2">
          {loading && !catalog ? (
            <div className="p-8 text-center font-mono text-xs text-[var(--spa-text-secondary)]">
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
                  ? evaluateSquadSynergy(
                      activeBattalion,
                      sqSlot,
                      sqSlots,
                      catalog,
                      sqComp?.units.length,
                      units,
                      effectiveSlots
                    )
                  : null;

                return (
                  <TacticalFrame
                    key={globalSquadId}
                    variant="telemetry"
                    chamfer="sm"
                    accent="none"
                    contentClassName="p-3 flex flex-col gap-2.5"
                  >
                    {/* Squad Header + Pre-Match Synergy Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                      <div className="flex items-center gap-2 font-mono text-xs">
                        <span className="font-display font-bold uppercase tracking-[0.06em] text-[var(--spa-cyan)]">
                          B{activeBattalion} · {sqComp?.name || `Squad ${globalSquadId}`}
                        </span>
                        {synergy?.leaderName && (
                          <Badge variant="outline" className="rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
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
                                  ? 'rounded-none text-[10px] border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                                  : 'rounded-none text-[10px] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                              }
                            >
                              <Sparkles className="size-3 mr-1" />
                              {synergy.fullChainOfCommand
                                ? 'FLEET CoC: ACTIVE'
                                : 'Fleet CoC: Needs ADM + CAPT'}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={
                                synergy.fleetPerkLinkActive
                                  ? 'rounded-none text-[10px] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                                  : synergy.fleetAdmiralName
                                  ? 'rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                                  : 'rounded-none text-[10px] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                              }
                            >
                              {synergy.fleetPerkLinkActive
                                ? 'ADM Fleet Perks: ON'
                                : synergy.fleetAdmiralName
                                ? 'ADM Perks: Needs CDR'
                                : 'ADM Perks: None'}
                            </Badge>
                            <Badge
                              variant="outline"
                              className={
                                synergy.battalionPerkActive
                                  ? 'rounded-none text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]'
                                  : 'rounded-none text-[10px] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                              }
                            >
                              {synergy.isAdmiralsOwnSquad
                                ? 'Flagship Sq (No CAPT)'
                                : synergy.battalionPerkActive
                                ? `BN CAPT: ${synergy.battalionCaptainName}`
                                : 'BN CAPT: None'}
                            </Badge>
                            <Badge variant="outline" className="rounded-none text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)]">
                              <Award className="size-3 mr-1" />
                              Preferred {synergy.preferredMatches}/{synergy.slottedCount}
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

                        const portraitUrl = pilot
                          ? resolveNarrativeMediaUrl(pilot.portraitAssetKey)
                          : '';
                        return (
                          <div
                            key={shipIdx}
                            title={slotErr || undefined}
                            className={`spa-chamfer-sm border p-2 flex flex-col justify-between gap-1.5 font-mono text-[11px] min-h-[116px] ${
                              slotErr
                                ? 'border-rose-400 bg-rose-950/75 shadow-[0_0_16px_rgba(244,63,94,0.5)]'
                                : pilot
                                ? prefMatched
                                  ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)]'
                                  : 'border-[var(--spa-border-amber)] bg-[var(--spa-surface-well)]'
                                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[10px] text-[var(--spa-text-secondary)] truncate">
                                #{shipIdx + 1}{' '}
                                {unitCfg?.displayName ||
                                  (unitClass ? formatUnitClassName(unitClass) : 'Empty Bay')}
                              </span>
                              {isCmdShip && (
                                <span
                                  title="Command Ship: Strictly Admiral pilots only"
                                  className="inline-flex items-center text-[9px] text-[var(--spa-amber-hot)] shrink-0"
                                >
                                  <Lock className="size-2.5 mr-0.5" />
                                  ADM
                                </span>
                              )}
                            </div>

                            {pilot ? (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <div
                                  className={`size-9 shrink-0 rounded-sm border overflow-hidden flex items-center justify-center ${
                                    slotErr
                                      ? 'border-rose-400 bg-[radial-gradient(circle,rgba(244,63,94,0.88),rgba(136,19,55,0.96))] shadow-[0_0_12px_rgba(244,63,94,0.9)]'
                                      : 'border-white/15 bg-slate-950/85'
                                  }`}
                                >
                                  {portraitUrl ? (
                                    <img
                                      src={portraitUrl}
                                      alt={pilot.name}
                                      className="w-full h-full object-cover"
                                    />
                                  ) : (
                                    <span className="text-[9px] font-bold text-slate-300">
                                      {rank?.abbreviation ?? 'PLT'}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-col gap-0.5 min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold text-[var(--spa-text-primary)] truncate">
                                      {pilot.name}
                                    </span>
                                    <Badge
                                      variant="outline"
                                      className="rounded-none text-[9px] px-1 py-0 border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] shrink-0"
                                    >
                                      {rank?.abbreviation ?? pilot.rankSlug}
                                    </Badge>
                                  </div>
                                  <div className="flex items-center justify-between gap-1 text-[9px]">
                                    {prefMatched ? (
                                      <span className="text-[var(--spa-emerald)] font-semibold">
                                        ★ Preferred · Skills ON
                                      </span>
                                    ) : pilot.preferredUnitClass ? (
                                      <span
                                        className="text-[var(--spa-amber-hot)] truncate"
                                        title={`Prefers ${formatUnitClassName(pilot.preferredUnitClass)} — Skills & Perks inactive; Doctrines & Rank remain active`}
                                      >
                                        Off-Hull · Skills OFF
                                      </span>
                                    ) : (
                                      <span className="text-[var(--spa-text-muted)]">Universal</span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="text-[10px] text-[var(--spa-text-muted)] italic">
                                {unitClass ? 'No pilot assigned (Drone — immune to perks)' : 'Dock a ship in squad first'}
                              </div>
                            )}

                            {slotErr && (
                              <div className="text-[9px] text-rose-200 font-semibold leading-tight flex items-start gap-1">
                                <AlertTriangle className="size-3 shrink-0 text-rose-300 mt-0.5" />
                                <span>{slotErr}</span>
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-1 pt-1 border-t border-[var(--spa-border-dim)]">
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
                                className="h-6 rounded-none px-1.5 text-[10px] font-mono border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] hover:border-[var(--spa-border-cyan)] flex-1 cursor-pointer"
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
                                      className="h-6 w-6 p-0 rounded-none text-[var(--spa-amber-hot)] hover:text-[var(--spa-amber)] cursor-pointer"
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
                                    className="h-6 w-6 p-0 rounded-none text-[var(--spa-text-muted)] hover:text-[var(--spa-danger)] cursor-pointer"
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

                    {/* Active Echelon Doctrine Summary Strip */}
                    {synergy && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1">
                        {synergy.layers.map((l) => (
                          <div
                            key={l.layer}
                            className={`px-2 py-1 spa-chamfer-sm border text-[10px] font-mono ${
                              l.active
                                ? 'border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-text-primary)]'
                                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-semibold truncate">{l.label}</span>
                              <span className="text-[9px]">{l.active ? 'ON' : 'BASE'}</span>
                            </div>
                            <div className="text-[9px] truncate opacity-85">
                              {l.summary.replace(/_/g, ' ')}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </TacticalFrame>
                );
              })}
            </div>
          )}
        </ScrollArea>
        </TacticalFrame>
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
            className="w-[95vw] sm:max-w-2xl max-w-2xl max-h-[80vh] p-0 border-0 bg-transparent shadow-none flex flex-col"
          >
            <TacticalFrame
              variant="bulkhead"
              chamfer="md"
              accent="amber"
              className="w-full max-h-[80vh] shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
              contentClassName="p-4 gap-3 flex flex-col min-h-0"
            >
            <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-2">
              <div className="font-mono">
                <DialogTitle className="font-display text-xs font-bold uppercase tracking-[0.08em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                  <Shield className="size-3.5" />
                  {isFlagshipPilotSlot(pickingTarget)
                    ? 'Assign Grand Admiral → Fleet Flagship Bay'
                    : `Assign Pilot → B${pickingTarget.battalionIndex}-S${pickingTarget.squadSlot}-Ship${
                        pickingTarget.shipIndex + 1
                      } (${formatUnitClassName(pickingTarget.unitClass)})`}
                </DialogTitle>
                {isFlagshipPilotSlot(pickingTarget) ? (
                  <DialogDescription className="text-[10px] text-[var(--spa-amber-hot)] mt-0.5">
                    Flagship Bay: Strictly locked to SS-Tier Grand Admiral pilots.
                  </DialogDescription>
                ) : units[pickingTarget.unitClass]?.isCommandShip ? (
                  <DialogDescription className="text-[10px] text-[var(--spa-amber-hot)] mt-0.5">
                    Command Ship Bay: Strictly locked to Admiral-tier pilots.
                  </DialogDescription>
                ) : null}
              </div>
              <ChamferButton
                type="button"
                size="xs"
                variant="ghost"
                onClick={() => setPickingTarget(null)}
                className="w-7"
              >
                <X className="size-4" />
              </ChamferButton>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={pilotSearch}
                onChange={(e) => setPilotSearch(e.target.value)}
                placeholder="Search pilot name, rank, or preferred hull..."
                className="h-8 rounded-none text-xs font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] flex-1"
              />
              {!isFlagshipPilotSlot(pickingTarget) && (
                <TacticalSelect
                  ariaLabel="Filter pilots by rank"
                  value={rankFilter}
                  onValueChange={setRankFilter}
                  options={[
                    { value: 'all', label: 'All Ranks' },
                    ...(catalog.ranks.some((r) => r.canPilotCommandShip)
                      ? [{ value: 'admiral_tier', label: 'Admiral Tier', colorDot: '#ffb700' }]
                      : []),
                    ...catalog.ranks
                      .filter((r) => !isRankFlagshipOnly(r))
                      .map((r) => ({
                        value: r.rankSlug,
                        label: r.displayName,
                        colorDot: r.accentColor || undefined,
                      })),
                  ]}
                  className="w-44"
                />
              )}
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
                      className={`w-full text-left p-2.5 spa-chamfer-sm border font-mono text-xs spa-snap ${
                        disabled
                          ? 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)] cursor-not-allowed opacity-60'
                          : preferredMatch
                          ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-text-primary)] hover:brightness-110 cursor-pointer'
                          : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-primary)] hover:border-[var(--spa-border-cyan)] cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Badge variant="outline" className="rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]">
                            {rk?.abbreviation ?? pilot.rankSlug}
                          </Badge>
                          <span className="font-semibold truncate">{pilot.name}</span>
                          {preferredMatch && (
                            <Badge className="rounded-none text-[9px] bg-[var(--spa-emerald)] text-[#05070d]">
                              ★ Affinity Match
                            </Badge>
                          )}
                        </div>
                        <span className="text-[10px] text-[var(--spa-text-secondary)] shrink-0">
                          #{pilot.pilotId} · {pilot.formationPlacementPref}
                        </span>
                      </div>
                      <div className="text-[10px] text-[var(--spa-text-secondary)] mt-1 flex items-center justify-between gap-2">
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
                          <span className="text-[var(--spa-danger)] truncate max-w-[300px]">{blockReason}</span>
                        )}
                      </div>
                    </button>
                  );
                })}
                {pickerCandidates.length === 0 && (
                  <div className="p-6 text-center text-xs font-mono text-[var(--spa-text-muted)]">
                    No pilots match this filter. Create pilots in Admin → Pilot System first.
                  </div>
                )}
              </div>
            </ScrollArea>
            </TacticalFrame>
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
