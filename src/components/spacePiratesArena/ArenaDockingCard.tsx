// src/components/spacePiratesArena/ArenaDockingCard.tsx
// Clean Arena Lobby Fleet Loadout Selector & Read-Only Pre-Match Synergy Preview.
// Squads and Pilots are configured in the dedicated Barracks menu; the Lobby selects saved loadouts.
import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Crown,
  ExternalLink,
  Layers,
  Shield,
  Sparkles,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  type SPAConfigSnapshot,
  type SPAPlayerLoadout,
  type SPASquadComp,
  computeSPASquadCost,
} from '../../services/spaService';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  fetchMyFleetPilots,
  fetchPlayerPilotCatalog,
} from '../../services/pilotFleetService';
import {
  ALL_SQUAD_IDS,
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import {
  evaluateSquadSynergy,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';
import type { ActiveMapManifest, LoadoutConflictSummary } from '../common/FleetDockCard';

export interface ArenaDockingCardProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  starterDefault?: SPAPlayerLoadout | null;
  selectedSlot: number;
  onSelectSlot: (slot: number) => void;
  onSaved?: (saved: SPAPlayerLoadout) => void;
  activeMapManifest?: ActiveMapManifest | null;
  onConflictChange?: (summary: LoadoutConflictSummary) => void;
  externalStatus?: { kind: 'ok' | 'err'; text: string; nonce: number } | null;
  onOpenBarracks?: () => void;
}

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

export const ArenaDockingCard: React.FC<ArenaDockingCardProps> = React.memo(
  ({
    config,
    loadouts,
    starterDefault,
    selectedSlot,
    onSelectSlot,
    onConflictChange,
    externalStatus,
    onOpenBarracks,
  }) => {
    const activeSlot = selectedSlot >= 1 && selectedSlot <= 5 ? selectedSlot : 1;
    const [activeBattalion, setActiveBattalion] = useState<1 | 2>(1);
    const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
    const [fallbackFleetSlots, setFallbackFleetSlots] = useState<PlayerFleetPilotSlot[]>([]);

    useEffect(() => {
      let active = true;
      Promise.all([
        fetchPlayerPilotCatalog().catch(() => null),
        fetchMyFleetPilots().catch(() => ({ playerId: 0, slots: [] as PlayerFleetPilotSlot[] })),
      ]).then(([cat, fleet]) => {
        if (!active) return;
        if (cat) setPilotCatalog(cat);
        setFallbackFleetSlots(fleet.slots ?? []);
      });
      return () => {
        active = false;
      };
    }, [loadouts]);

    const selectedLoadout: SPAPlayerLoadout | null = useMemo(() => {
      return loadouts.find((l) => l.slotIndex === activeSlot) ?? null;
    }, [loadouts, activeSlot]);

    const displayLoadout: SPAPlayerLoadout | null = selectedLoadout ?? starterDefault ?? null;

    const squadsById = useMemo(() => {
      const map: Record<number, SPASquadComp> = {};
      for (const id of ALL_SQUAD_IDS) {
        const found = displayLoadout?.squads.find((s) => s.id === id);
        if (found) map[id] = found;
      }
      return map;
    }, [displayLoadout]);

    // Extract active loadout's 40-pilot slots (per-loadout pilotIds first, fallback to spa_player_fleet_pilots)
    const activePilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
      const embedded: PlayerFleetPilotSlot[] = [];
      for (const id of ALL_SQUAD_IDS) {
        const sq = squadsById[id];
        if (!sq || !sq.pilotIds) continue;
        const b = id <= 4 ? 1 : 2;
        const q = id <= 4 ? id : id - 4;
        sq.units.forEach((cls, sIdx) => {
          const pid = sq.pilotIds?.[sIdx] ?? 0;
          if (pid > 0) {
            embedded.push({
              battalionIndex: b,
              squadSlot: q,
              shipIndex: sIdx,
              unitClass: cls,
              pilotId: pid,
            });
          }
        });
      }
      if (embedded.length > 0) return embedded;
      return fallbackFleetSlots;
    }, [squadsById, fallbackFleetSlots]);

    const pilotByPosKey = useMemo(() => {
      const m = new Map<string, number>();
      for (const s of activePilotSlots) {
        m.set(`${s.battalionIndex}-${s.squadSlot}-${s.shipIndex}`, s.pilotId);
      }
      return m;
    }, [activePilotSlots]);

    const pilotsById = useMemo(
      () => new Map(pilotCatalog?.pilots.map((p) => [p.pilotId, p]) ?? []),
      [pilotCatalog]
    );
    const ranksBySlug = useMemo(
      () => new Map(pilotCatalog?.ranks.map((r) => [r.rankSlug, r]) ?? []),
      [pilotCatalog]
    );

    const validation = useMemo(() => {
      if (!pilotCatalog) {
        return {
          valid: true,
          errors: [] as string[],
          slotErrors: new Map<string, string>(),
          admiralCountByBattalion: { 1: 0, 2: 0 } as Record<number, number>,
          grandAdmiralCount: 0,
          assignedPilotIds: new Set<number>(),
        };
      }
      return validateFleetPilots(activePilotSlots, pilotCatalog, config.units);
    }, [activePilotSlots, pilotCatalog, config.units]);

    // Report pilot validation state to ArenaLobbyView
    useEffect(() => {
      if (!onConflictChange) return;
      onConflictChange({
        hasConflict: !validation.valid,
        reason: validation.valid ? null : validation.errors[0] ?? 'Invalid fleet pilot roster.',
      });
    }, [onConflictChange, validation]);

    const visibleSquadIds =
      activeBattalion === 1 ? BATTALION_1_SQUAD_IDS : BATTALION_2_SQUAD_IDS;

    const totalDockedShips = ALL_SQUAD_IDS.reduce(
      (sum, id) => sum + (squadsById[id]?.units.length ?? 0),
      0
    );

    return (
      <TacticalFrame
        variant="telemetry"
        chamfer="md"
        accent="cyan"
        contentClassName="p-3.5 gap-3"
      >
        {/* Header Bar: Loadout Selector + Edit in Barracks */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[var(--spa-border-dim)]">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="size-4 text-[var(--spa-cyan)] shrink-0" />
            <div className="min-w-0">
              <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                {selectedLoadout
                  ? selectedLoadout.name
                  : starterDefault
                  ? `${starterDefault.name} (Starter)`
                  : `Slot 0${activeSlot} (Empty)`}
              </div>
              <div className="font-mono text-[9px] uppercase tracking-wider text-[var(--spa-text-muted)]">
                Barracks Loadout Selector · {totalDockedShips} Ships · {activePilotSlots.length}/40 Pilots
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <ToggleGroup
              multiple={false}
              spacing={1}
              value={[String(activeSlot)]}
              onValueChange={(nextValues) => {
                if (nextValues.length === 0) return;
                const slot = Number(nextValues[0]);
                if (Number.isInteger(slot) && slot >= 1 && slot <= 5 && slot !== activeSlot) {
                  onSelectSlot(slot);
                }
              }}
              aria-label="Select Barracks Loadout Slot"
              className="gap-1"
            >
              {LOADOUT_SLOTS.map((slot) => {
                const saved = loadouts.find((l) => l.slotIndex === slot);
                return (
                  <Tooltip key={slot}>
                    <TooltipTrigger
                      render={
                        <ToggleGroupItem
                          value={String(slot)}
                          variant="outline"
                          size="xs"
                          className="relative h-6 w-8 px-0 spa-chamfer-sm text-[9px] font-black uppercase bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                        />
                      }
                    >
                      <span>0{slot}</span>
                      {saved && (
                        <span className="absolute top-0.5 right-0.5 size-1 bg-[var(--spa-cyan)]" />
                      )}
                    </TooltipTrigger>
                    <TooltipContent side="top" className="font-mono text-[10px]">
                      {saved ? saved.name : `Slot 0${slot} (Not configured in Barracks)`}
                    </TooltipContent>
                  </Tooltip>
                );
              })}
            </ToggleGroup>

            {onOpenBarracks && (
              <ChamferButton
                type="button"
                variant="primary"
                size="xs"
                onClick={onOpenBarracks}
                className="h-6 px-2.5 shrink-0"
              >
                <Users className="size-3 shrink-0" />
                <span>Edit in Barracks</span>
                <ExternalLink className="size-2.5 shrink-0" />
              </ChamferButton>
            )}
          </div>
        </div>

        {/* Battalion Switcher + Fleet Telemetry Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {([1, 2] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setActiveBattalion(b)}
                className={`h-6 px-2.5 rounded border font-mono text-[10px] uppercase font-bold transition cursor-pointer ${
                  activeBattalion === b
                    ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)]'
                }`}
              >
                Battalion {b === 1 ? 'I (1–4)' : 'II (5–8)'}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9px]">
            <Badge variant="outline" className="border-amber-500/40 text-amber-200 text-[9px]">
              GADM {validation.grandAdmiralCount}/1
            </Badge>
            <Badge variant="outline" className="border-cyan-500/40 text-cyan-200 text-[9px]">
              B1 ADM {validation.admiralCountByBattalion[1] ?? 0}/1 · B2 ADM{' '}
              {validation.admiralCountByBattalion[2] ?? 0}/1
            </Badge>
          </div>
        </div>

        {externalStatus && (
          <div
            className={`px-2.5 py-1.5 rounded border font-mono text-[10px] ${
              externalStatus.kind === 'ok'
                ? 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200'
                : 'border-red-500/50 bg-red-950/40 text-red-200'
            }`}
          >
            {externalStatus.text}
          </div>
        )}

        {/* Read-Only Squad Preview Grid */}
        {!selectedLoadout && !starterDefault ? (
          <div className="py-10 text-center flex flex-col items-center gap-2 font-mono text-xs text-slate-400">
            <Shield className="size-6 text-slate-600" />
            <div>Slot 0{activeSlot} has no configured squads yet.</div>
            {onOpenBarracks && (
              <ChamferButton
                type="button"
                variant="primary"
                size="xs"
                onClick={onOpenBarracks}
                className="h-7 px-3 mt-1"
              >
                <Users className="size-3.5" />
                <span>Configure Fleet in Barracks</span>
              </ChamferButton>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {visibleSquadIds.map((sqId) => {
              const sq = squadsById[sqId];
              const sqStyle = SQUAD_COLORS[sqId];
              const b = sqId <= 4 ? 1 : 2;
              const q = sqId <= 4 ? sqId : sqId - 4;
              const sqSlots = activePilotSlots.filter(
                (s) => s.battalionIndex === b && s.squadSlot === q
              );
              const synergy =
                pilotCatalog && sq && sq.units.length > 0
                  ? evaluateSquadSynergy(b, q, sqSlots, pilotCatalog)
                  : null;
              const cost = sq
                ? computeSPASquadCost(sq, config.units, config.ruleset.squadCostMultiplier)
                : 0;

              return (
                <div
                  key={sqId}
                  className="relative spa-surface-telemetry-fill pl-3 pr-2.5 py-2 border border-[var(--spa-border-dim)] flex flex-col gap-1.5"
                >
                  <div
                    className="pointer-events-none absolute inset-y-0 left-0 w-[3px]"
                    style={{ backgroundColor: sqStyle.hex }}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-bold text-[var(--spa-text-primary)] truncate">
                        [{sqId}] {sq?.name || `Squad ${sqId}`}
                      </span>
                      {cost > 0 && (
                        <span className="text-[var(--spa-amber-hot)] font-bold">
                          ${cost}
                        </span>
                      )}
                      {synergy?.leaderName && (
                        <span className="inline-flex items-center gap-1 text-[9px] text-amber-200 truncate">
                          <Crown className="size-2.5 shrink-0" />
                          {synergy.leaderRankLabel} {synergy.leaderName} ({synergy.leaderPlacementPref})
                        </span>
                      )}
                    </div>

                    {synergy && (
                      <div className="flex items-center gap-1.5 text-[9px]">
                        <span
                          className={
                            synergy.fullChainOfCommand
                              ? 'px-1.5 py-0.5 rounded border border-emerald-400/60 bg-emerald-500/20 text-emerald-200 font-bold inline-flex items-center gap-1'
                              : 'px-1.5 py-0.5 rounded border border-slate-700 text-slate-400 inline-flex items-center gap-1'
                          }
                        >
                          <Sparkles className="size-2.5" />
                          {synergy.fullChainOfCommand
                            ? 'FULL CHAIN 5/5'
                            : `Chain ${synergy.presentChainTiers.size}/5`}
                        </span>
                        <span className="text-cyan-300 inline-flex items-center gap-0.5">
                          <Award className="size-2.5" />
                          {synergy.preferredMatches}/{synergy.slottedCount}
                        </span>
                      </div>
                    )}
                  </div>

                  {!sq || sq.units.length === 0 ? (
                    <div className="font-mono text-[10px] text-slate-500 italic">
                      Empty squad bay
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-5 gap-1.5">
                        {sq.units.map((cls, sIdx) => {
                          const unitCfg = config.units[cls];
                          const spriteUrl = getUnitSpriteUrl(cls);
                          const pid = pilotByPosKey.get(`${b}-${q}-${sIdx}`) ?? 0;
                          const pilot = pid > 0 ? pilotsById.get(pid) : undefined;
                          const rank = pilot ? ranksBySlug.get(pilot.rankSlug) : undefined;
                          const prefMatch = Boolean(pilot && pilot.preferredUnitClass === cls);

                          return (
                            <div
                              key={`${sqId}-${sIdx}`}
                              className={`rounded border px-1.5 py-1 flex flex-col gap-0.5 font-mono text-[9px] min-w-0 ${
                                pilot
                                  ? prefMatch
                                    ? 'border-emerald-500/50 bg-emerald-950/20'
                                    : 'border-cyan-500/35 bg-slate-950/70'
                                  : 'border-slate-800 bg-slate-950/50'
                              }`}
                            >
                              <div className="flex items-center gap-1 min-w-0">
                                {spriteUrl && (
                                  <img
                                    src={spriteUrl}
                                    alt={unitCfg?.displayName || cls}
                                    className="size-4 object-contain shrink-0"
                                    draggable={false}
                                  />
                                )}
                                <span className="truncate text-slate-200 font-semibold">
                                  {unitCfg?.displayName || formatUnitClassName(cls)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-1 text-[8px] truncate">
                                {pilot ? (
                                  <>
                                    <span className="text-amber-300 font-bold shrink-0">
                                      {rank?.abbreviation ?? pilot.rankSlug}
                                    </span>
                                    <span className="truncate text-slate-300">{pilot.name}</span>
                                    {prefMatch && (
                                      <span className="text-emerald-300 shrink-0">★</span>
                                    )}
                                  </>
                                ) : (
                                  <span className="text-slate-500 italic">Ensign Def</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {synergy && (
                        <div className="grid grid-cols-5 gap-1 font-mono text-[8px]">
                          {synergy.layers.map((l) => (
                            <div
                              key={l.layer}
                              className={`px-1.5 py-0.5 rounded border truncate ${
                                l.active
                                  ? 'border-cyan-500/35 bg-cyan-950/25 text-cyan-200'
                                  : 'border-slate-800/80 bg-slate-950/40 text-slate-500'
                              }`}
                              title={`${l.label}: ${l.summary}`}
                            >
                              <span className="font-semibold">{l.label.split(' ')[0]}:</span>{' '}
                              {l.summary}
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </TacticalFrame>
    );
  }
);
ArenaDockingCard.displayName = 'ArenaDockingCard';
