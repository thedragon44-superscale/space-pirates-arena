// src/components/spacePiratesArena/practice/PracticeSectorPanel.tsx
// Reusable Practice Deployment Scope & Universal Map Builder Sector Configurator.
// Used inside both the Practice Pause Menu (live SWAP_LOADOUT) and PracticeLobbyView staging.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Layers,
  Map as MapIcon,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  PracticeDeployScope,
  type PracticeRoomConfigInput,
  type PracticeSlotSpecInput,
} from '../../../parsers/spacePiratesArenaCodec';
import { type MapDefinition, fetchMaps } from '../../../services/mapService';
import type { PilotProfile } from '../../../services/pilotAdminService';
import {
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
} from '../../../services/pilotFleetService';
import type {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPAUnitConfig,
} from '../../../services/spaService';
import { UnitCcgCard } from '../../common/UnitCcgCard';
import { cn } from '@/lib/utils';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  TacticalFrame,
  TacticalSelect,
  type TacticalSelectOption,
  TacticalTabBar,
  TelemetryWell,
} from '@/components/ui/tactical';

interface AdHocSquadSlot {
  unitTemplateId: string;
  pilotId: string;
}

export interface PracticeSectorPanelProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  initialArenaMaps: MapDefinition[];
  /** Optional initial active practice config when mounted inside live pause menu */
  initialConfig?: PracticeRoomConfigInput | null;
  /** Optional pre-fetched pilot catalog & inventory */
  pilotCatalog?: PlayerPilotCatalogResponse | null;
  pilotInventory?: PlayerPilotInventory | null;
  /** Optional overlaid pilots list when running a Practice sandbox bundle */
  sandboxPilotsOverride?: PilotProfile[] | null;
  /** Optional overlaid maps list when running a Practice sandbox bundle */
  sandboxMapsOverride?: MapDefinition[] | null;
  /** Compact action bar inside Pause Menu vs external launch footer in PracticeLobbyView */
  showInlineApplyBar?: boolean;
  applyLabel?: string;
  busy?: boolean;
  errorMessage?: string | null;
  onApplyConfig: (cfg: PracticeRoomConfigInput, selectedMap: MapDefinition | null) => void;
  /** Optional listener for external staging footer summary */
  onDraftSummaryChange?: (summary: {
    scope: PracticeDeployScope;
    squadCount: number;
    selectedMap: MapDefinition | null;
    canApply: boolean;
    triggerApply: () => void;
  }) => void;
}

export const PracticeSectorPanel: React.FC<PracticeSectorPanelProps> = ({
  config,
  loadouts,
  initialArenaMaps,
  initialConfig = null,
  pilotCatalog: externalCatalog = null,
  pilotInventory: externalInventory = null,
  sandboxPilotsOverride = null,
  sandboxMapsOverride = null,
  showInlineApplyBar = true,
  applyLabel = 'Apply to Live Arena',
  busy = false,
  errorMessage = null,
  onApplyConfig,
  onDraftSummaryChange,
}) => {
  const [scope, setScope] = useState<PracticeDeployScope>(
    () => initialConfig?.deployScope ?? PracticeDeployScope.SOLO
  );
  const [fetchedCatalog, setFetchedCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [fetchedInventory, setFetchedInventory] = useState<PlayerPilotInventory | null>(null);
  const pilotCatalog = externalCatalog ?? fetchedCatalog;
  const pilotInventory = externalInventory ?? fetchedInventory;

  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>(initialArenaMaps);
  const [theatreMaps, setTheatreMaps] = useState<MapDefinition[]>([]);
  const [mapPoolTab, setMapPoolTab] = useState<'arena' | 'theatre'>('arena');
  const [mapSearch, setMapSearch] = useState<string>('');
  const [selectedMapId, setSelectedMapId] = useState<number>(() => {
    const parsed = initialConfig?.mapId ? Number.parseInt(initialConfig.mapId, 10) : 0;
    return parsed > 0 ? parsed : initialArenaMaps[0]?.id ?? 0;
  });

  const playableUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(config.units || {})
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName));
  }, [config.units]);

  const defaultUnitClass = playableUnits[0]?.unitClass ?? '';

  // SOLO state
  const [soloUnitClass, setSoloUnitClass] = useState<string>(
    () => initialConfig?.soloUnitTemplateId || defaultUnitClass
  );
  const [soloPilotId, setSoloPilotId] = useState<string>(
    () => initialConfig?.soloPilotId || ''
  );

  // SQUAD state
  const [squadSlots, setSquadSlots] = useState<AdHocSquadSlot[]>(() => {
    if (initialConfig?.squadSlots && initialConfig.squadSlots.length > 0) {
      return initialConfig.squadSlots.slice(0, 5).map((s) => ({
        unitTemplateId: s.unitTemplateId,
        pilotId: s.pilotId || '',
      }));
    }
    return defaultUnitClass ? [{ unitTemplateId: defaultUnitClass, pilotId: '' }] : [];
  });
  const [initialControlSlotIdx, setInitialControlSlotIdx] = useState<number>(
    () => Math.max(0, initialConfig?.initialControlSlotIdx ?? 0)
  );
  const [squadEnforceChain, setSquadEnforceChain] = useState<boolean>(
    () => initialConfig?.enforceChainOfCommand ?? false
  );

  // FULL_FLEET state
  const configuredLoadouts = useMemo(
    () =>
      loadouts.filter(
        (l) => Array.isArray(l.squads) && l.squads.some((sq) => sq.units.length > 0)
      ),
    [loadouts]
  );
  const [selectedFleetSlot, setSelectedFleetSlot] = useState<number>(() => {
    const parsed = initialConfig?.fleetPresetId ? Number.parseInt(initialConfig.fleetPresetId, 10) : 0;
    if (parsed >= 1 && parsed <= 5) return parsed;
    return configuredLoadouts[0]?.slotIndex ?? loadouts[0]?.slotIndex ?? 1;
  });
  const [fleetEnforceChain, setFleetEnforceChain] = useState<boolean>(
    () => initialConfig?.enforceChainOfCommand ?? true
  );

  useEffect(() => {
    if (!soloUnitClass && defaultUnitClass) setSoloUnitClass(defaultUnitClass);
    if (squadSlots.length === 0 && defaultUnitClass) {
      setSquadSlots([{ unitTemplateId: defaultUnitClass, pilotId: '' }]);
    }
  }, [defaultUnitClass, soloUnitClass, squadSlots.length]);

  useEffect(() => {
    if (sandboxMapsOverride && sandboxMapsOverride.length > 0) {
      setArenaMaps(sandboxMapsOverride);
      setSelectedMapId((prev) =>
        sandboxMapsOverride.some((m) => m.id === prev) ? prev : sandboxMapsOverride[0].id
      );
      return;
    }
    let active = true;
    Promise.all([
      externalCatalog ? Promise.resolve(externalCatalog) : fetchPlayerPilotCatalog(true).catch(() => null),
      externalInventory ? Promise.resolve(externalInventory) : fetchPlayerPilotInventory().catch(() => null),
      fetchMaps('arena', true).catch(() => initialArenaMaps),
      fetchMaps('theatre', true).catch(() => [] as MapDefinition[]),
    ]).then(([cat, inv, aMaps, tMaps]) => {
      if (!active) return;
      if (cat && !externalCatalog) setFetchedCatalog(cat);
      if (inv && !externalInventory) setFetchedInventory(inv);
      if (aMaps.length > 0) {
        setArenaMaps(aMaps);
        setSelectedMapId((prev) => (prev > 0 ? prev : aMaps[0].id));
      }
      setTheatreMaps(tMaps);
    });
    return () => {
      active = false;
    };
  }, [initialArenaMaps, externalCatalog, externalInventory, sandboxMapsOverride]);

  const ownedPilots = useMemo(() => {
    if (sandboxPilotsOverride && sandboxPilotsOverride.length > 0) {
      return [...sandboxPilotsOverride]
        .filter((p) => p.isEnabled)
        .sort((a, b) => {
          const aDraft = a.isPublished === false ? 0 : 1;
          const bDraft = b.isPublished === false ? 0 : 1;
          if (aDraft !== bDraft) return aDraft - bDraft;
          return a.name.localeCompare(b.name);
        });
    }
    if (!pilotCatalog) return [];
    const ownedMap = pilotInventory?.ownedCounts ?? {};
    const hasInventory = pilotInventory !== null;
    return pilotCatalog.pilots
      .filter((p) => {
        if (!p.isEnabled) return false;
        if (!hasInventory) return true;
        return (ownedMap[String(p.pilotId)] ?? 0) > 0;
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [pilotCatalog, pilotInventory, sandboxPilotsOverride]);

  const rankBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of pilotCatalog?.ranks ?? []) {
      map.set(r.rankSlug, r.displayName || r.rankSlug);
    }
    return map;
  }, [pilotCatalog]);

  const unitOptions = useMemo<TacticalSelectOption[]>(
    () =>
      playableUnits.map((u) => ({
        value: u.unitClass,
        label: u.displayName || u.unitClass,
        badge: `${u.weightClass}W`,
        badgeColor: '#ffb000',
        metaRight: `H:${Math.round(u.hullBase)}`,
      })),
    [playableUnits]
  );

  const pilotOptions = useMemo<TacticalSelectOption[]>(
    () => [
      { value: '__none__', label: 'Uncrewed Drone Baseline', metaRight: '0 perks' },
      ...ownedPilots.map((p) => ({
        value: String(p.pilotId),
        label: p.name,
        badge: rankBySlug.get(p.rankSlug) || p.rankSlug,
        badgeColor: '#22f59e',
        metaRight: p.preferredUnitClass || 'Any',
      })),
    ],
    [ownedPilots, rankBySlug]
  );

  const savedSquadOptions = useMemo(() => {
    const out: { key: string; label: string; units: string[]; pilotIds: number[] }[] = [];
    for (const l of loadouts) {
      for (const sq of l.squads ?? []) {
        if (!sq.units || sq.units.length === 0) continue;
        out.push({
          key: `${l.slotIndex}-${sq.id}`,
          label: `${l.name || `Fleet ${l.slotIndex}`} · ${sq.name || `Squad ${sq.id}`} (${sq.units.length})`,
          units: sq.units.slice(0, 5),
          pilotIds: (sq.pilotIds ?? []).slice(0, 5),
        });
      }
    }
    return out;
  }, [loadouts]);

  const savedSquadSelectOptions = useMemo<TacticalSelectOption[]>(
    () =>
      savedSquadOptions.map((o) => ({
        value: o.key,
        label: o.label,
        badge: `${o.units.length}u`,
        badgeColor: '#00e5ff',
      })),
    [savedSquadOptions]
  );

  const visibleMaps = useMemo(() => {
    const base = mapPoolTab === 'arena' ? arenaMaps : theatreMaps;
    const q = mapSearch.trim().toLowerCase();
    if (!q) return base;
    return base.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.description || '').toLowerCase().includes(q)
    );
  }, [mapPoolTab, arenaMaps, theatreMaps, mapSearch]);

  const allMaps = useMemo(() => [...arenaMaps, ...theatreMaps], [arenaMaps, theatreMaps]);
  const selectedMap = useMemo(
    () => allMaps.find((m) => m.id === selectedMapId) ?? visibleMaps[0] ?? null,
    [allMaps, selectedMapId, visibleMaps]
  );

  const selectedSoloPilot = useMemo(
    () => ownedPilots.find((p) => String(p.pilotId) === soloPilotId) ?? null,
    [ownedPilots, soloPilotId]
  );

  const handleImportSavedSquad = (key: string) => {
    const match = savedSquadOptions.find((o) => o.key === key);
    if (!match) return;
    setSquadSlots(
      match.units.map((u, idx) => ({
        unitTemplateId: u,
        pilotId: match.pilotIds[idx] && match.pilotIds[idx] > 0 ? String(match.pilotIds[idx]) : '',
      }))
    );
    setInitialControlSlotIdx(0);
  };

  const handleAddSquadSlot = () => {
    if (squadSlots.length >= 5 || !defaultUnitClass) return;
    setSquadSlots((prev) => [...prev, { unitTemplateId: defaultUnitClass, pilotId: '' }]);
  };

  const handleRemoveSquadSlot = (idx: number) => {
    if (squadSlots.length <= 1) return;
    setSquadSlots((prev) => {
      const next = prev.filter((_, i) => i !== idx);
      setInitialControlSlotIdx((cur) => Math.min(cur, Math.max(0, next.length - 1)));
      return next;
    });
  };

  const handleUpdateSquadSlot = (idx: number, patch: Partial<AdHocSquadSlot>) => {
    setSquadSlots((prev) => prev.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  };

  const canApply = useMemo(() => {
    if (busy) return false;
    if (scope === PracticeDeployScope.SOLO) return Boolean(soloUnitClass);
    if (scope === PracticeDeployScope.SQUAD) return squadSlots.length > 0;
    return configuredLoadouts.length > 0 || loadouts.length > 0;
  }, [busy, scope, soloUnitClass, squadSlots.length, configuredLoadouts.length, loadouts.length]);

  const triggerApply = () => {
    if (!canApply) return;
    const mapIdStr = selectedMap ? String(selectedMap.id) : '';
    if (scope === PracticeDeployScope.SOLO) {
      onApplyConfig(
        {
          mapId: mapIdStr,
          deployScope: PracticeDeployScope.SOLO,
          soloUnitTemplateId: soloUnitClass,
          soloPilotId,
          initialControlSlotIdx: 0,
          enforceChainOfCommand: false,
        },
        selectedMap
      );
      return;
    }
    if (scope === PracticeDeployScope.SQUAD) {
      const wireSlots: PracticeSlotSpecInput[] = squadSlots.map((s, idx) => ({
        unitTemplateId: s.unitTemplateId,
        pilotId: s.pilotId,
        slotIndex: idx,
      }));
      onApplyConfig(
        {
          mapId: mapIdStr,
          deployScope: PracticeDeployScope.SQUAD,
          squadSlots: wireSlots,
          initialControlSlotIdx: Math.max(0, Math.min(initialControlSlotIdx, wireSlots.length - 1)),
          enforceChainOfCommand: squadEnforceChain,
        },
        selectedMap
      );
      return;
    }
    onApplyConfig(
      {
        mapId: mapIdStr,
        deployScope: PracticeDeployScope.FULL_FLEET,
        fleetPresetId: String(selectedFleetSlot),
        initialControlSlotIdx: -1,
        enforceChainOfCommand: fleetEnforceChain,
      },
      selectedMap
    );
  };

  const onDraftSummaryChangeRef = useRef(onDraftSummaryChange);
  onDraftSummaryChangeRef.current = onDraftSummaryChange;
  const triggerApplyRef = useRef(triggerApply);
  triggerApplyRef.current = triggerApply;

  // Notify parent staging footer when embedded in PracticeLobbyView
  useEffect(() => {
    onDraftSummaryChangeRef.current?.({
      scope,
      squadCount: squadSlots.length,
      selectedMap,
      canApply,
      triggerApply: () => triggerApplyRef.current(),
    });
  }, [scope, squadSlots.length, selectedMap, canApply]);

  const scopeTabs = useMemo(
    () => [
      { id: String(PracticeDeployScope.SOLO), label: 'Solo Unit', icon: <User className="size-3.5" />, accent: 'amber' as const },
      { id: String(PracticeDeployScope.SQUAD), label: 'Squad (Lead)', icon: <Users className="size-3.5" />, accent: 'cyan' as const },
      { id: String(PracticeDeployScope.FULL_FLEET), label: 'Full Fleet', icon: <Layers className="size-3.5" />, accent: 'emerald' as const },
    ],
    []
  );

  const mapPoolTabs = useMemo(
    () => [
      { id: 'arena' as const, label: 'Arena', badge: arenaMaps.length, accent: 'cyan' as const },
      { id: 'theatre' as const, label: 'Theatre', badge: theatreMaps.length, accent: 'amber' as const },
    ],
    [arenaMaps.length, theatreMaps.length]
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
        {/* Left 7 columns: Deployment Scope & Loadout Builder */}
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="amber"
          className="lg:col-span-7 min-h-0 flex flex-col"
          contentClassName="flex flex-col min-h-0 overflow-hidden"
        >
          <div className="shrink-0 px-3 pt-2.5 pb-0 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.9)] flex flex-wrap items-end justify-between gap-2">
            <div className="pb-2">
              <div className="text-[9px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)]">
                Deployment Scope
              </div>
              <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Unit, Squad, or Full Fleet
              </div>
            </div>
            <TacticalTabBar
              size="sm"
              items={scopeTabs}
              value={String(scope)}
              onChange={(v) => setScope(Number(v) as PracticeDeployScope)}
              className="border-b-0"
            />
          </div>

          <ScrollArea className="flex-1 min-h-0">
            <div className="p-3 flex flex-col gap-3">
              {scope === PracticeDeployScope.SOLO && (
                <>
                  {/* Pilot Selector */}
                  <TelemetryWell
                    tone={selectedSoloPilot ? 'emerald' : 'default'}
                    compact
                    contentClassName="p-2.5 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-emerald)] font-bold">
                        Assigned Pilot ({ownedPilots.length} Owned)
                      </span>
                      {selectedSoloPilot && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono text-[var(--spa-emerald)]">
                          <Sparkles className="size-3" />
                          <span>
                            {selectedSoloPilot.preferredUnitClass === soloUnitClass
                              ? 'Preferred Class Match'
                              : rankBySlug.get(selectedSoloPilot.rankSlug) || selectedSoloPilot.rankSlug}
                          </span>
                        </span>
                      )}
                    </div>
                    <TacticalSelect
                      compact
                      searchable
                      accent="emerald"
                      value={soloPilotId || '__none__'}
                      onValueChange={(v) => setSoloPilotId(v === '__none__' ? '' : v)}
                      options={pilotOptions}
                      placeholder="Select owned pilot or uncrewed drone..."
                      searchPlaceholder="Search owned pilots..."
                      ariaLabel="Solo Practice Pilot"
                    />
                  </TelemetryWell>

                  {/* Ship Chassis 2:3 Collector Card Grid */}
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-cyan)] mb-2">
                      Ship Chassis ({playableUnits.length} DB Templates)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                      {playableUnits.map((u) => (
                        <UnitCcgCard
                          key={u.unitClass}
                          unit={u}
                          selected={soloUnitClass === u.unitClass}
                          compact
                          onClick={() => setSoloUnitClass(u.unitClass)}
                        />
                      ))}
                    </div>
                  </div>
                </>
              )}

              {scope === PracticeDeployScope.SQUAD && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                      Squad Slots ({squadSlots.length}/5) · Pick Starting Pilot Slot
                    </span>
                    <div className="flex items-center gap-1.5">
                      {savedSquadSelectOptions.length > 0 && (
                        <div className="w-52">
                          <TacticalSelect
                            compact
                            searchable
                            accent="cyan"
                            value=""
                            onValueChange={(v) => {
                              if (v) handleImportSavedSquad(v);
                            }}
                            options={savedSquadSelectOptions}
                            placeholder="Import Fleet Docker Squad..."
                            searchPlaceholder="Filter saved squads..."
                            ariaLabel="Import saved Fleet Docker squad"
                          />
                        </div>
                      )}
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        disabled={squadSlots.length >= 5}
                        onClick={handleAddSquadSlot}
                        className="h-7"
                      >
                        <Plus className="size-3" />
                        <span>Add Ship</span>
                      </ChamferButton>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    {squadSlots.map((slot, idx) => {
                      const isControlled = idx === initialControlSlotIdx;
                      return (
                        <TelemetryWell
                          key={idx}
                          compact
                          tone={isControlled ? 'amber' : 'default'}
                          contentClassName="p-2 flex flex-wrap items-center gap-2"
                        >
                          <button
                            type="button"
                            onClick={() => setInitialControlSlotIdx(idx)}
                            className={cn(
                              'h-7 px-2.5 spa-chamfer-sm font-mono text-[10px] uppercase tracking-wider border cursor-pointer shrink-0 spa-snap',
                              isControlled
                                ? 'bg-[var(--spa-amber)] text-[#05070d] font-extrabold border-amber-300'
                                : 'bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] border-[var(--spa-border-dim)] hover:border-[var(--spa-amber)] hover:text-white'
                            )}
                          >
                            {isControlled ? `★ Pilot #${idx + 1}` : `Slot ${idx + 1}`}
                          </button>

                          <div className="flex-1 min-w-[140px]">
                            <TacticalSelect
                              compact
                              searchable
                              accent="cyan"
                              value={slot.unitTemplateId}
                              onValueChange={(v) => handleUpdateSquadSlot(idx, { unitTemplateId: v })}
                              options={unitOptions}
                              ariaLabel={`Squad slot ${idx + 1} ship`}
                            />
                          </div>

                          <div className="flex-1 min-w-[150px]">
                            <TacticalSelect
                              compact
                              searchable
                              accent="emerald"
                              value={slot.pilotId || '__none__'}
                              onValueChange={(v) =>
                                handleUpdateSquadSlot(idx, { pilotId: v === '__none__' ? '' : v })
                              }
                              options={pilotOptions}
                              ariaLabel={`Squad slot ${idx + 1} pilot`}
                            />
                          </div>

                          <button
                            type="button"
                            disabled={squadSlots.length <= 1}
                            onClick={() => handleRemoveSquadSlot(idx)}
                            aria-label={`Remove slot ${idx + 1}`}
                            className="size-7 spa-icon-bezel-btn spa-icon-bezel-hover-danger text-[var(--spa-text-secondary)] hover:text-[#ff9bb0] disabled:opacity-30 cursor-pointer shrink-0"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </TelemetryWell>
                      );
                    })}
                  </div>

                  <TelemetryWell
                    tone={squadEnforceChain ? 'amber' : 'cyan'}
                    contentClassName="p-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <Label
                        htmlFor="practice-squad-chain"
                        className="font-mono text-xs font-bold uppercase text-white cursor-pointer"
                      >
                        Enforce Strict Chain-of-Command
                      </Label>
                      <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] mt-0.5">
                        {squadEnforceChain
                          ? 'Standard 5-layer officer brain & surgical death degradation active.'
                          : 'Squad Lead Override: You command all 8 squad doctrines directly regardless of officer rank.'}
                      </div>
                    </div>
                    <Switch
                      id="practice-squad-chain"
                      checked={squadEnforceChain}
                      onCheckedChange={setSquadEnforceChain}
                    />
                  </TelemetryWell>
                </>
              )}

              {scope === PracticeDeployScope.FULL_FLEET && (
                <>
                  <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                    Saved 2-Battalion Fleet Docker Rosters
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {loadouts.map((l) => {
                      const squadCount = (l.squads ?? []).filter((sq) => sq.units.length > 0).length;
                      const shipCount = (l.squads ?? []).reduce(
                        (acc, sq) => acc + sq.units.length,
                        0
                      );
                      const selected = selectedFleetSlot === l.slotIndex;
                      return (
                        <TelemetryWell
                          key={l.slotIndex}
                          tone={selected ? 'cyan' : 'default'}
                          role="button"
                          tabIndex={0}
                          onClick={() => setSelectedFleetSlot(l.slotIndex)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedFleetSlot(l.slotIndex);
                            }
                          }}
                          className="cursor-pointer"
                          contentClassName="p-2.5 text-left"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-xs font-bold uppercase text-white truncate">
                              Slot {l.slotIndex}: {l.name || `Fleet ${l.slotIndex}`}
                            </span>
                            {selected && <Check className="size-3.5 text-[var(--spa-cyan)] shrink-0" />}
                          </div>
                          <div className="mt-1 text-[10px] font-mono text-[var(--spa-text-secondary)]">
                            {squadCount} Squads · {shipCount} Ships
                            {l.flagshipPilotId ? ' · Fleet Commander' : ''}
                          </div>
                        </TelemetryWell>
                      );
                    })}
                  </div>

                  <TelemetryWell
                    tone="cyan"
                    contentClassName="p-2.5 flex items-center justify-between gap-3"
                  >
                    <div>
                      <Label
                        htmlFor="practice-fleet-chain"
                        className="font-mono text-xs font-bold uppercase text-white cursor-pointer"
                      >
                        Enforce Strict Chain-of-Command
                      </Label>
                      <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] mt-0.5">
                        Starts in RTS Command View with live radial deploy wheel, Battalions I/II, Flagship nav stances, and click-to-pilot takeover.
                      </div>
                    </div>
                    <Switch
                      id="practice-fleet-chain"
                      checked={fleetEnforceChain}
                      onCheckedChange={setFleetEnforceChain}
                    />
                  </TelemetryWell>
                </>
              )}
            </div>
          </ScrollArea>
        </TacticalFrame>

        {/* Right 5 columns: Universal Map Builder Pool Picker (Arena & Theatre) */}
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="cyan"
          className="lg:col-span-5 min-h-0 flex flex-col"
          contentClassName="flex flex-col min-h-0 overflow-hidden"
        >
          <div className="shrink-0 px-3 pt-2.5 pb-0 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.9)] flex flex-wrap items-end justify-between gap-2">
            <div className="pb-2">
              <div className="text-[9px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
                Universal Map Builder
              </div>
              <div className="font-display text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                <MapIcon className="size-3.5 text-[var(--spa-cyan)]" />
                <span>Combat Sector</span>
              </div>
            </div>
            <TacticalTabBar
              size="sm"
              items={mapPoolTabs}
              value={mapPoolTab}
              onChange={setMapPoolTab}
              className="border-b-0"
            />
          </div>

          <div className="shrink-0 px-3 pt-2.5">
            <div className="relative flex items-center">
              <Search className="pointer-events-none absolute left-2.5 size-3.5 text-[var(--spa-text-muted)]" />
              <input
                type="text"
                value={mapSearch}
                onChange={(e) => setMapSearch(e.target.value)}
                placeholder={`Filter ${mapPoolTab} sectors...`}
                aria-label="Filter combat sectors"
                className="spa-input-deck h-7 w-full pl-8 pr-6 font-mono text-[11px]"
              />
              {mapSearch && (
                <button
                  type="button"
                  onClick={() => setMapSearch('')}
                  className="absolute right-2 text-[var(--spa-text-muted)] hover:text-white cursor-pointer"
                >
                  <X className="size-3" />
                </button>
              )}
            </div>
          </div>

          <ScrollArea className="flex-1 min-h-0">
            <div className="p-3 flex flex-col gap-2">
              {visibleMaps.length === 0 ? (
                <TelemetryWell contentClassName="py-8 text-center text-xs font-mono text-[var(--spa-text-muted)]">
                  No {mapPoolTab} sectors match.
                </TelemetryWell>
              ) : (
                visibleMaps.map((m) => {
                  const selected = selectedMap?.id === m.id;
                  return (
                    <TelemetryWell
                      key={m.id}
                      tone={selected ? 'cyan' : 'default'}
                      role="button"
                      tabIndex={0}
                      aria-pressed={selected}
                      onClick={() => setSelectedMapId(m.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedMapId(m.id);
                        }
                      }}
                      className={cn(
                        'cursor-pointer transition-all duration-150',
                        selected
                          ? 'ring-1 ring-[var(--spa-cyan)] shadow-[0_0_16px_rgba(0,229,255,0.32)] brightness-110'
                          : 'opacity-80 hover:opacity-100'
                      )}
                      contentClassName={cn(
                        'p-2.5 text-left transition-colors duration-150',
                        selected &&
                          'bg-[rgba(0,229,255,0.12)] border-l-2 border-l-[var(--spa-cyan)]'
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            'font-display text-xs font-bold uppercase truncate flex items-center gap-1.5',
                            selected ? 'text-[var(--spa-cyan)]' : 'text-white'
                          )}
                        >
                          {selected && <Check className="size-3.5 shrink-0" />}
                          <span className="truncate">{m.name}</span>
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {selected && (
                            <span className="px-1.5 py-0.5 bg-[var(--spa-cyan)] text-[#05070d] font-mono text-[8px] font-extrabold uppercase tracking-wider">
                              ACTIVE
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-[var(--spa-cyan)] spa-tabular">
                            {m.width}×{m.height}
                          </span>
                        </div>
                      </div>
                      {m.description && (
                        <div className="mt-1 text-[10px] text-[var(--spa-text-secondary)] line-clamp-2">
                          {m.description}
                        </div>
                      )}
                      <div className="mt-1 text-[9px] font-mono uppercase text-[var(--spa-text-muted)]">
                        {m.mapType} · {m.placementCount ?? 0} Env Objects
                      </div>
                    </TelemetryWell>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </TacticalFrame>
      </div>

      {showInlineApplyBar && (
        <div className="shrink-0 relative px-3 py-2 border-t border-[var(--spa-border-dim)] bg-[rgba(7,11,20,0.96)] flex items-center justify-between gap-3">
          <div className="font-mono text-[10px] text-[var(--spa-text-secondary)] truncate">
            {errorMessage ? (
              <span className="text-[var(--spa-danger)]">{errorMessage}</span>
            ) : (
              <>
                Sector:{' '}
                <strong className="text-white">{selectedMap?.name ?? 'Default Arena'}</strong> ·
                Scope:{' '}
                <strong className="text-[var(--spa-amber-hot)]">
                  {scope === PracticeDeployScope.SOLO
                    ? 'SOLO UNIT'
                    : scope === PracticeDeployScope.SQUAD
                    ? `SQUAD (${squadSlots.length})`
                    : 'FULL FLEET'}
                </strong>
              </>
            )}
          </div>
          <ChamferButton
            type="button"
            variant="primary"
            size="sm"
            disabled={!canApply}
            onClick={triggerApply}
            className="shrink-0"
          >
            <Play className="size-3.5" />
            <span>{busy ? 'Applying...' : applyLabel}</span>
          </ChamferButton>
        </div>
      )}
    </div>
  );
};
