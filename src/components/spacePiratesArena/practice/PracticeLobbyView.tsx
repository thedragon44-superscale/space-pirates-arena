// src/components/spacePiratesArena/practice/PracticeLobbyView.tsx
// Pre-match staging view for isolated single-player Practice Mode.
// 100% data-driven from PostgreSQL unit_templates, owned pilots, Fleet Docker loadouts,
// and Universal Map Builder pools (Arena & Theatre).
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crosshair,
  Layers,
  Map as MapIcon,
  Play,
  Plus,
  Shield,
  Sparkles,
  Trash2,
  User,
  Users,
} from 'lucide-react';
import {
  PracticeDeployScope,
  type PracticeRoomConfigInput,
  type PracticeSlotSpecInput,
} from '../../../parsers/spacePiratesArenaCodec';
import { type MapDefinition, fetchMaps } from '../../../services/mapService';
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
import { MenuSpaceBackdrop } from '../../common/MenuSpaceBackdrop';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import {
  ChamferButton,
  CockpitCanopyOverlay,
  SecondaryWorkbenchBar,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';

export interface PracticeLobbyViewProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  initialArenaMaps: MapDefinition[];
  launching?: boolean;
  launchError?: string | null;
  onBackToLobby: () => void;
  onLaunchPractice: (cfg: PracticeRoomConfigInput, selectedMap: MapDefinition | null) => void;
}

interface AdHocSquadSlot {
  unitTemplateId: string;
  pilotId: string;
}

export const PracticeLobbyView: React.FC<PracticeLobbyViewProps> = ({
  config,
  loadouts,
  initialArenaMaps,
  launching = false,
  launchError = null,
  onBackToLobby,
  onLaunchPractice,
}) => {
  const [scope, setScope] = useState<PracticeDeployScope>(PracticeDeployScope.SOLO);
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [pilotInventory, setPilotInventory] = useState<PlayerPilotInventory | null>(null);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>(initialArenaMaps);
  const [theatreMaps, setTheatreMaps] = useState<MapDefinition[]>([]);
  const [mapPoolTab, setMapPoolTab] = useState<'arena' | 'theatre'>('arena');
  const [selectedMapId, setSelectedMapId] = useState<number>(() => initialArenaMaps[0]?.id ?? 0);

  // Unit catalog (all enabled non-base DB units)
  const playableUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(config.units || {})
      .filter((u) => u.isEnabled && !u.isBase)
      .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName));
  }, [config.units]);

  const defaultUnitClass = playableUnits[0]?.unitClass ?? '';

  // SOLO state
  const [soloUnitClass, setSoloUnitClass] = useState<string>(defaultUnitClass);
  const [soloPilotId, setSoloPilotId] = useState<string>('');

  // SQUAD state (1..5 slots + starting piloted slot + chain-of-command toggle)
  const [squadSlots, setSquadSlots] = useState<AdHocSquadSlot[]>(() =>
    defaultUnitClass ? [{ unitTemplateId: defaultUnitClass, pilotId: '' }] : []
  );
  const [initialControlSlotIdx, setInitialControlSlotIdx] = useState<number>(0);
  const [squadEnforceChain, setSquadEnforceChain] = useState<boolean>(false);

  // FULL_FLEET state
  const configuredLoadouts = useMemo(
    () =>
      loadouts.filter(
        (l) => Array.isArray(l.squads) && l.squads.some((sq) => sq.units.length > 0)
      ),
    [loadouts]
  );
  const [selectedFleetSlot, setSelectedFleetSlot] = useState<number>(
    () => configuredLoadouts[0]?.slotIndex ?? loadouts[0]?.slotIndex ?? 1
  );
  const [fleetEnforceChain, setFleetEnforceChain] = useState<boolean>(true);

  useEffect(() => {
    if (!soloUnitClass && defaultUnitClass) {
      setSoloUnitClass(defaultUnitClass);
    }
    if (squadSlots.length === 0 && defaultUnitClass) {
      setSquadSlots([{ unitTemplateId: defaultUnitClass, pilotId: '' }]);
    }
  }, [defaultUnitClass, soloUnitClass, squadSlots.length]);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchPlayerPilotCatalog().catch(() => null),
      fetchPlayerPilotInventory().catch(() => null),
      fetchMaps('arena', true).catch(() => initialArenaMaps),
      fetchMaps('theatre', true).catch(() => [] as MapDefinition[]),
    ]).then(([cat, inv, aMaps, tMaps]) => {
      if (!active) return;
      if (cat) setPilotCatalog(cat);
      if (inv) setPilotInventory(inv);
      if (aMaps.length > 0) {
        setArenaMaps(aMaps);
        setSelectedMapId((prev) => (prev > 0 ? prev : aMaps[0].id));
      }
      setTheatreMaps(tMaps);
    });
    return () => {
      active = false;
    };
  }, [initialArenaMaps]);

  // Filter catalog pilots strictly to owned account pilots
  const ownedPilots = useMemo(() => {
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
  }, [pilotCatalog, pilotInventory]);

  const rankBySlug = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of pilotCatalog?.ranks ?? []) {
      map.set(r.rankSlug, r.displayName || r.rankSlug);
    }
    return map;
  }, [pilotCatalog]);

  const perkById = useMemo(() => {
    const map = new Map<number, string>();
    for (const p of pilotCatalog?.perks ?? []) {
      map.set(p.perkId, p.displayName);
    }
    return map;
  }, [pilotCatalog]);

  const skillById = useMemo(() => {
    const map = new Map<number, string>();
    for (const s of pilotCatalog?.skills ?? []) {
      map.set(s.skillId, s.displayName);
    }
    return map;
  }, [pilotCatalog]);

  // Saved Fleet Docker squads across all loadouts for one-click import into SQUAD mode
  const savedSquadOptions = useMemo(() => {
    const out: {
      key: string;
      label: string;
      units: string[];
      pilotIds: number[];
    }[] = [];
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

  const visibleMaps = mapPoolTab === 'arena' ? arenaMaps : theatreMaps;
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
    const imported: AdHocSquadSlot[] = match.units.map((u, idx) => ({
      unitTemplateId: u,
      pilotId: match.pilotIds[idx] && match.pilotIds[idx] > 0 ? String(match.pilotIds[idx]) : '',
    }));
    setSquadSlots(imported);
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

  const canLaunch = useMemo(() => {
    if (launching) return false;
    if (scope === PracticeDeployScope.SOLO) return Boolean(soloUnitClass);
    if (scope === PracticeDeployScope.SQUAD) return squadSlots.length > 0;
    return configuredLoadouts.length > 0 || loadouts.length > 0;
  }, [launching, scope, soloUnitClass, squadSlots.length, configuredLoadouts.length, loadouts.length]);

  const handleLaunch = () => {
    if (!canLaunch) return;
    const mapIdStr = selectedMap ? String(selectedMap.id) : '';
    if (scope === PracticeDeployScope.SOLO) {
      onLaunchPractice(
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
      onLaunchPractice(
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
    onLaunchPractice(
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

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[var(--spa-bg-void)] text-[var(--spa-text-primary)]">
      <MenuSpaceBackdrop />
      <CockpitCanopyOverlay />

      <SecondaryWorkbenchBar
        left={
          <div className="flex items-center gap-2.5">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={onBackToLobby}
              className="h-7"
            >
              <ArrowLeft className="size-3.5" />
              <span>Arena Lobby</span>
            </ChamferButton>
            <div className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)]">
              <Crosshair className="size-4" />
              <span>Practice Mode Staging</span>
            </div>
          </div>
        }
        right={
          <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-muted)]">
            Isolated 60Hz Sandbox · Zero Economy / History Impact
          </div>
        }
      />

      <main className="relative z-10 flex-1 min-h-0 px-4 py-3 grid grid-cols-1 lg:grid-cols-12 gap-4 overflow-hidden">
        {/* Left 7 columns: Deployment Scope & Loadout Builder */}
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="amber"
          className="lg:col-span-7 min-h-0 flex flex-col"
          contentClassName="flex flex-col min-h-0 overflow-hidden"
        >
          <div className="shrink-0 px-4 py-3 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.88)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)]">
                Deployment Scope
              </div>
              <div className="font-display text-sm font-bold uppercase tracking-wider">
                Select Unit, Squad, or Full Fleet
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: PracticeDeployScope.SOLO, label: 'Solo Unit', Icon: User },
                  { id: PracticeDeployScope.SQUAD, label: 'Squad (Lead)', Icon: Users },
                  { id: PracticeDeployScope.FULL_FLEET, label: 'Full Fleet', Icon: Layers },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active = scope === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setScope(id)}
                    className={`h-8 px-3 spa-chamfer-sm font-mono text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 border cursor-pointer transition-colors ${
                      active
                        ? 'bg-[rgba(255,176,0,0.2)] border-[var(--spa-amber-hot)] text-[var(--spa-amber-hot)] font-bold'
                        : 'bg-black/40 border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-white'
                    }`}
                  >
                    <Icon className="size-3.5" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <ScrollArea className="flex-1 min-h-0">
            <div className="p-4 flex flex-col gap-4">
              {scope === PracticeDeployScope.SOLO && (
                <>
                  <div>
                    <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-cyan)] mb-2">
                      Ship Chassis ({playableUnits.length} DB Templates)
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {playableUnits.map((u) => {
                        const selected = soloUnitClass === u.unitClass;
                        return (
                          <button
                            key={u.unitClass}
                            type="button"
                            onClick={() => setSoloUnitClass(u.unitClass)}
                            className={`p-2.5 spa-chamfer-sm border text-left cursor-pointer transition-colors ${
                              selected
                                ? 'bg-[rgba(0,229,255,0.18)] border-[var(--spa-cyan)] text-white'
                                : 'bg-black/40 border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-slate-500'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-display text-xs font-bold uppercase truncate">
                                {u.displayName}
                              </span>
                              <span className="text-[10px] font-mono text-[var(--spa-amber-hot)] shrink-0">
                                {u.weightClass}W
                              </span>
                            </div>
                            <div className="mt-1 text-[10px] font-mono text-[var(--spa-text-muted)] flex items-center justify-between">
                              <span>SHD {Math.round(u.shieldBase)}</span>
                              <span>HULL {Math.round(u.hullBase)}</span>
                              <span>DMG {Math.round(u.damagePerShot)}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-emerald)]">
                        Owned Pilot ({ownedPilots.length} Available)
                      </span>
                      {soloPilotId && (
                        <button
                          type="button"
                          onClick={() => setSoloPilotId('')}
                          className="text-[10px] font-mono uppercase text-[var(--spa-text-muted)] hover:text-white underline cursor-pointer"
                        >
                          Clear Pilot (Uncrewed Drone)
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto pr-1">
                      <button
                        type="button"
                        onClick={() => setSoloPilotId('')}
                        className={`p-2.5 spa-chamfer-sm border text-left cursor-pointer ${
                          soloPilotId === ''
                            ? 'bg-[rgba(16,232,152,0.16)] border-[var(--spa-emerald)] text-white'
                            : 'bg-black/40 border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]'
                        }`}
                      >
                        <div className="font-display text-xs font-bold uppercase">
                          Uncrewed Drone Baseline
                        </div>
                        <div className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                          Pure chassis stats · No pilot perks or skills
                        </div>
                      </button>
                      {ownedPilots.map((p) => {
                        const selected = soloPilotId === String(p.pilotId);
                        const rankLabel = rankBySlug.get(p.rankSlug) || p.rankSlug;
                        const perks = (p.perkIds ?? [])
                          .map((id) => perkById.get(id))
                          .filter(Boolean) as string[];
                        const skills = (p.skillIds ?? [])
                          .map((id) => skillById.get(id))
                          .filter(Boolean) as string[];
                        return (
                          <button
                            key={p.pilotId}
                            type="button"
                            onClick={() => setSoloPilotId(String(p.pilotId))}
                            className={`p-2.5 spa-chamfer-sm border text-left cursor-pointer ${
                              selected
                                ? 'bg-[rgba(16,232,152,0.18)] border-[var(--spa-emerald)] text-white'
                                : 'bg-black/40 border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-slate-500'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-display text-xs font-bold uppercase truncate">
                                {p.name}
                              </span>
                              <span className="text-[9px] font-mono uppercase px-1.5 py-0.5 bg-white/10 text-[var(--spa-amber-hot)] shrink-0">
                                {rankLabel}
                              </span>
                            </div>
                            <div className="mt-1 text-[10px] font-mono text-[var(--spa-text-muted)] truncate">
                              Pref: {p.preferredUnitClass || 'Any'}
                              {p.cosmeticKitId ? ' · Cosmetic Kit' : ''}
                            </div>
                            {(perks.length > 0 || skills.length > 0) && (
                              <div className="mt-1 flex flex-wrap gap-1">
                                {perks.slice(0, 2).map((pk, idx) => (
                                  <span
                                    key={`pk-${idx}`}
                                    className="text-[9px] font-mono px-1 py-0.5 bg-cyan-500/15 text-cyan-300"
                                  >
                                    {pk}
                                  </span>
                                ))}
                                {skills.slice(0, 2).map((sk, idx) => (
                                  <span
                                    key={`sk-${idx}`}
                                    className="text-[9px] font-mono px-1 py-0.5 bg-amber-500/15 text-amber-300"
                                  >
                                    {sk}
                                  </span>
                                ))}
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {selectedSoloPilot && (
                      <TelemetryWell
                        tone="emerald"
                        className="mt-3"
                        contentClassName="p-2.5 text-[11px] font-mono flex flex-wrap items-center gap-2"
                      >
                        <Sparkles className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
                        <span className="text-white font-semibold">
                          {selectedSoloPilot.name}
                        </span>
                        <span className="text-[var(--spa-text-muted)]">
                          ({rankBySlug.get(selectedSoloPilot.rankSlug) || selectedSoloPilot.rankSlug})
                        </span>
                        {selectedSoloPilot.preferredUnitClass &&
                          selectedSoloPilot.preferredUnitClass === soloUnitClass && (
                            <span className="text-[var(--spa-emerald)]">
                              · Preferred Class Match Active
                            </span>
                          )}
                      </TelemetryWell>
                    )}
                  </div>
                </>
              )}

              {scope === PracticeDeployScope.SQUAD && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                        Squad Slots ({squadSlots.length}/5)
                      </span>
                      <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                        Click a slot badge to pick starting piloted ship
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {savedSquadOptions.length > 0 && (
                        <select
                          aria-label="Import saved Fleet Docker squad"
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handleImportSavedSquad(e.target.value);
                              e.target.value = '';
                            }
                          }}
                          className="h-7 px-2 bg-black/60 border border-[var(--spa-border-dim)] text-[11px] font-mono text-slate-200 rounded-sm"
                        >
                          <option value="">Import Fleet Docker Squad...</option>
                          {savedSquadOptions.map((opt) => (
                            <option key={opt.key} value={opt.key}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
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
                        <div
                          key={idx}
                          className={`p-2.5 spa-chamfer-sm border flex flex-wrap items-center gap-2 ${
                            isControlled
                              ? 'bg-[rgba(255,176,0,0.14)] border-[var(--spa-amber-hot)]'
                              : 'bg-black/45 border-[var(--spa-border-dim)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => setInitialControlSlotIdx(idx)}
                            className={`h-7 px-2.5 spa-chamfer-sm font-mono text-[10px] uppercase tracking-wider border cursor-pointer shrink-0 ${
                              isControlled
                                ? 'bg-[var(--spa-amber-hot)] text-black font-extrabold border-amber-300'
                                : 'bg-black/60 text-slate-300 border-slate-600 hover:border-amber-400'
                            }`}
                          >
                            {isControlled ? `★ Pilot Slot ${idx + 1}` : `Slot ${idx + 1}`}
                          </button>

                          <select
                            aria-label={`Squad slot ${idx + 1} ship`}
                            value={slot.unitTemplateId}
                            onChange={(e) =>
                              handleUpdateSquadSlot(idx, { unitTemplateId: e.target.value })
                            }
                            className="h-7 flex-1 min-w-[140px] px-2 bg-black/60 border border-[var(--spa-border-dim)] text-xs font-mono text-white rounded-sm"
                          >
                            {playableUnits.map((u) => (
                              <option key={u.unitClass} value={u.unitClass}>
                                {u.displayName} ({u.weightClass}W)
                              </option>
                            ))}
                          </select>

                          <select
                            aria-label={`Squad slot ${idx + 1} pilot`}
                            value={slot.pilotId}
                            onChange={(e) =>
                              handleUpdateSquadSlot(idx, { pilotId: e.target.value })
                            }
                            className="h-7 flex-1 min-w-[150px] px-2 bg-black/60 border border-[var(--spa-border-dim)] text-xs font-mono text-slate-200 rounded-sm"
                          >
                            <option value="">Uncrewed Drone</option>
                            {ownedPilots.map((p) => (
                              <option key={p.pilotId} value={String(p.pilotId)}>
                                {p.name} ({rankBySlug.get(p.rankSlug) || p.rankSlug})
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={squadSlots.length <= 1}
                            onClick={() => handleRemoveSquadSlot(idx)}
                            aria-label={`Remove slot ${idx + 1}`}
                            className="h-7 w-7 inline-flex items-center justify-center border border-slate-700 text-slate-400 hover:text-red-400 hover:border-red-500/60 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>

                  <TelemetryWell
                    tone={squadEnforceChain ? 'amber' : 'cyan'}
                    contentClassName="p-3 flex items-center justify-between gap-3"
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
                          : 'Squad Lead Override: You command all 8 squad doctrines directly regardless of slotted officer ranks.'}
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
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {loadouts.map((l) => {
                      const squadCount = (l.squads ?? []).filter((sq) => sq.units.length > 0).length;
                      const shipCount = (l.squads ?? []).reduce(
                        (acc, sq) => acc + sq.units.length,
                        0
                      );
                      const selected = selectedFleetSlot === l.slotIndex;
                      return (
                        <button
                          key={l.slotIndex}
                          type="button"
                          onClick={() => setSelectedFleetSlot(l.slotIndex)}
                          className={`p-3 spa-chamfer-sm border text-left cursor-pointer transition-colors ${
                            selected
                              ? 'bg-[rgba(0,229,255,0.18)] border-[var(--spa-cyan)] text-white'
                              : 'bg-black/45 border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-slate-500'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-display text-xs font-bold uppercase">
                              Slot {l.slotIndex}: {l.name || `Fleet ${l.slotIndex}`}
                            </span>
                            {selected && <Check className="size-3.5 text-[var(--spa-cyan)]" />}
                          </div>
                          <div className="mt-1 text-[10px] font-mono text-[var(--spa-text-muted)]">
                            {squadCount} Squads · {shipCount} Ships
                            {l.flagshipPilotId ? ' · Flagship Grand Admiral' : ''}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <TelemetryWell
                    tone="cyan"
                    contentClassName="p-3 flex items-center justify-between gap-3"
                  >
                    <div>
                      <Label
                        htmlFor="practice-fleet-chain"
                        className="font-mono text-xs font-bold uppercase text-white cursor-pointer"
                      >
                        Enforce Strict Chain-of-Command
                      </Label>
                      <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] mt-0.5">
                        Starts in RTS Command View with live radial deploy wheel, Battalions I/II, Flagship nav stances, and click-to-pilot takeover (`Esc` to release).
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
          chamfer="lg"
          accent="cyan"
          className="lg:col-span-5 min-h-0 flex flex-col"
          contentClassName="flex flex-col min-h-0 overflow-hidden"
        >
          <div className="shrink-0 px-4 py-3 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.88)] flex items-center justify-between gap-2">
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
                Universal Map Builder Pools
              </div>
              <div className="font-display text-sm font-bold uppercase tracking-wider flex items-center gap-1.5">
                <MapIcon className="size-3.5 text-[var(--spa-cyan)]" />
                <span>Select Combat Sector</span>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMapPoolTab('arena')}
                className={`h-7 px-2.5 spa-chamfer-sm font-mono text-[10px] uppercase border cursor-pointer ${
                  mapPoolTab === 'arena'
                    ? 'bg-[rgba(0,229,255,0.2)] border-[var(--spa-cyan)] text-[var(--spa-cyan)] font-bold'
                    : 'bg-black/40 border-[var(--spa-border-dim)] text-slate-400'
                }`}
              >
                Arena ({arenaMaps.length})
              </button>
              <button
                type="button"
                onClick={() => setMapPoolTab('theatre')}
                className={`h-7 px-2.5 spa-chamfer-sm font-mono text-[10px] uppercase border cursor-pointer ${
                  mapPoolTab === 'theatre'
                    ? 'bg-[rgba(0,229,255,0.2)] border-[var(--spa-cyan)] text-[var(--spa-cyan)] font-bold'
                    : 'bg-black/40 border-[var(--spa-border-dim)] text-slate-400'
                }`}
              >
                Theatre ({theatreMaps.length})
              </button>
            </div>
          </div>

          <ScrollArea className="flex-1 min-h-0">
            <div className="p-4 flex flex-col gap-2">
              {visibleMaps.length === 0 ? (
                <TelemetryWell contentClassName="py-8 text-center text-xs font-mono text-[var(--spa-text-muted)]">
                  No {mapPoolTab} maps published in Universal Map Builder yet.
                </TelemetryWell>
              ) : (
                visibleMaps.map((m) => {
                  const selected = selectedMap?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMapId(m.id)}
                      className={`p-3 spa-chamfer-sm border text-left cursor-pointer transition-colors ${
                        selected
                          ? 'bg-[rgba(0,229,255,0.18)] border-[var(--spa-cyan)] text-white'
                          : 'bg-black/45 border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display text-xs font-bold uppercase truncate">
                          {m.name}
                        </span>
                        <span className="text-[10px] font-mono text-[var(--spa-cyan)] shrink-0">
                          {m.width}×{m.height}
                        </span>
                      </div>
                      {m.description && (
                        <div className="mt-1 text-[10px] text-[var(--spa-text-muted)] line-clamp-2">
                          {m.description}
                        </div>
                      )}
                      <div className="mt-1 text-[9px] font-mono uppercase text-[var(--spa-text-muted)]">
                        {m.mapType} · {m.placementCount ?? 0} Env Objects
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </ScrollArea>
        </TacticalFrame>
      </main>

      <footer className="relative z-10 shrink-0 px-4 py-2.5 bg-[rgba(7,11,20,0.94)] border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-[11px] font-mono text-[var(--spa-text-secondary)] min-w-0">
          <Shield className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
          <span className="truncate">
            {launchError ? (
              <span className="text-[var(--spa-danger)]">{launchError}</span>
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
          </span>
        </div>

        <ChamferButton
          type="button"
          variant="primary"
          size="md"
          disabled={!canLaunch}
          onClick={handleLaunch}
          className="shrink-0"
        >
          <Play className="size-3.5" />
          <span>{launching ? 'Launching...' : 'Launch Practice'}</span>
        </ChamferButton>
      </footer>
    </div>
  );
};
