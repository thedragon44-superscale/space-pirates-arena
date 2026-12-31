// src/components/spacePiratesArena/ArenaDockingCard.tsx
// Arena Lobby Fleet Loadout Selector & Read-Only Fleet Docker Preview.
// Shares the exact canonical Pilot-First FleetDockCard visuals (2:3 pilot thumbnails,
// rank SVG medallions, Drone slots, sprite-only hull pills, telemetry tooltips &
// vertical emergent squad properties) with Barracks.
import React, { useEffect, useMemo, useState } from 'react';
import { Anchor, ExternalLink, Shield, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ChamferButton, SkinChrome, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  type SPAConfigSnapshot,
  type SPAGameMode,
  type SPAPlayerLoadout,
  type SPASquadComp,
} from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  fetchMyFleetPilots,
  fetchPlayerPilotCatalog,
} from '../../services/pilotFleetService';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
import {
  isFlagshipPilotSlot,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';
import {
  type ActiveMapManifest,
  FleetDockCard,
  type FleetDockPilotContext,
  type LoadoutConflictSummary,
  buildSquadsMap,
  evaluateSquadConflicts,
} from '../common/FleetDockCard';

export interface ArenaDockingCardProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  selectedSlot: number;
  onSelectSlot: (slot: number) => void;
  onSaved?: (saved: SPAPlayerLoadout) => void;
  activeMapManifest?: ActiveMapManifest | null;
  activeGameMode?: SPAGameMode | null;
  onConflictChange?: (summary: LoadoutConflictSummary) => void;
  externalStatus?: { kind: 'ok' | 'err'; text: string; nonce: number } | null;
  onOpenBarracks?: () => void;
  /** Optional shared pilot catalog from parent ArenaLobbyView to avoid duplicate fetches */
  pilotCatalog?: PlayerPilotCatalogResponse | null;
  /** Pin header & Fleet Commander bay at top and scroll squad rows inside the card's container height */
  scrollableSquads?: boolean;
}

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

export const ArenaDockingCard: React.FC<ArenaDockingCardProps> = React.memo(
  ({
    config,
    loadouts,
    selectedSlot,
    onSelectSlot,
    activeMapManifest,
    activeGameMode,
    onConflictChange,
    externalStatus,
    onOpenBarracks,
    pilotCatalog: externalPilotCatalog,
    scrollableSquads = false,
  }) => {
    const activeSlot = selectedSlot >= 1 && selectedSlot <= 5 ? selectedSlot : 1;
    const [fetchedPilotCatalog, setFetchedPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
    const pilotCatalog = externalPilotCatalog ?? fetchedPilotCatalog;
    const [fallbackFleetSlots, setFallbackFleetSlots] = useState<PlayerFleetPilotSlot[]>([]);

    useEffect(() => {
      let active = true;
      const catPromise = externalPilotCatalog
        ? Promise.resolve(externalPilotCatalog)
        : fetchPlayerPilotCatalog().catch(() => null);
      Promise.all([
        catPromise,
        fetchMyFleetPilots().catch(() => ({ playerId: 0, slots: [] as PlayerFleetPilotSlot[] })),
      ]).then(([cat, fleet]) => {
        if (!active) return;
        if (cat && !externalPilotCatalog) setFetchedPilotCatalog(cat);
        setFallbackFleetSlots(fleet.slots ?? []);
      });
      return () => {
        active = false;
      };
    }, [loadouts, externalPilotCatalog]);

    const selectedLoadout: SPAPlayerLoadout | null = useMemo(() => {
      return loadouts.find((l) => l.slotIndex === activeSlot) ?? null;
    }, [loadouts, activeSlot]);

    const hasConfiguredFleet = useMemo(
      () => Boolean(selectedLoadout?.squads?.some((sq) => sq.units && sq.units.length > 0)),
      [selectedLoadout]
    );

    // Build normalized 8-squad map with pilotIds hydrated (per-loadout embedded first, fallback to spa_player_fleet_pilots)
    const { squadsById, flagshipPilotId } = useMemo<{
      squadsById: Record<number, SPASquadComp>;
      flagshipPilotId: number;
    }>(() => {
      const map = buildSquadsMap(selectedLoadout?.squads);
      let hasEmbedded = Boolean(selectedLoadout?.flagshipPilotId && selectedLoadout.flagshipPilotId > 0);
      for (const id of ALL_SQUAD_IDS) {
        const sq = map[id];
        if (sq.pilotIds && sq.pilotIds.some((pid) => pid > 0)) {
          hasEmbedded = true;
        }
      }
      let fPid = selectedLoadout?.flagshipPilotId ?? 0;
      if (!hasEmbedded && fallbackFleetSlots.length > 0) {
        for (const fs of fallbackFleetSlots) {
          if (isFlagshipPilotSlot(fs)) {
            if (fs.pilotId > 0) fPid = fs.pilotId;
            continue;
          }
          const sqId = (fs.battalionIndex - 1) * 4 + fs.squadSlot;
          const sq = map[sqId];
          if (!sq || fs.shipIndex < 0 || fs.shipIndex >= sq.units.length) continue;
          const pids = [...(sq.pilotIds ?? Array.from({ length: sq.units.length }, () => 0))];
          pids[fs.shipIndex] = fs.pilotId;
          map[sqId] = { ...sq, pilotIds: pids };
        }
      }
      return { squadsById: map, flagshipPilotId: fPid };
    }, [selectedLoadout, fallbackFleetSlots]);

    const activePilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
      const out: PlayerFleetPilotSlot[] = [];
      if (flagshipPilotId > 0) {
        out.push({
          battalionIndex: 0,
          squadSlot: 0,
          shipIndex: 0,
          unitClass: 'flagship',
          pilotId: flagshipPilotId,
        });
      }
      for (const id of ALL_SQUAD_IDS) {
        const sq = squadsById[id];
        if (!sq) continue;
        const b = id <= 4 ? 1 : 2;
        const q = id <= 4 ? id : id - 4;
        sq.units.forEach((cls, sIdx) => {
          const pid = sq.pilotIds?.[sIdx] ?? 0;
          if (pid > 0) {
            out.push({
              battalionIndex: b,
              squadSlot: q,
              shipIndex: sIdx,
              unitClass: cls,
              pilotId: pid,
            });
          }
        });
      }
      return out;
    }, [squadsById, flagshipPilotId]);

    const fleetPilotCount = useMemo(
      () => activePilotSlots.filter((s) => !isFlagshipPilotSlot(s)).length,
      [activePilotSlots]
    );

    const validation = useMemo(() => {
      if (!pilotCatalog) {
        return {
          valid: true,
          errors: [] as string[],
          slotErrors: new Map<string, string>(),
          admiralCountByBattalion: { 1: 0, 2: 0 } as Record<number, number>,
          fleetCommanderCount: 0,
          assignedPilotIds: new Set<number>(),
        };
      }
      return validateFleetPilots(activePilotSlots, pilotCatalog, config.units);
    }, [activePilotSlots, pilotCatalog, config.units]);

    const chassisConflictReason = useMemo<string | null>(() => {
      for (const sqId of ALL_SQUAD_IDS) {
        const res = evaluateSquadConflicts(squadsById[sqId], config.units, activeMapManifest);
        if (res.squadMapConflict || res.incompatibleSlots.size > 0) {
          return res.reason || `Squad ${sqId} contains an invalid or disabled chassis.`;
        }
      }
      return null;
    }, [squadsById, config.units, activeMapManifest]);

    const isModePreconfigured =
      activeGameMode?.rules.playerLoadoutMode === 'mode_preconfigured';
    const preconfiguredSlots = activeGameMode?.rules.preconfiguredPlayerSlots ?? [];

    // Report combined fleet presence + chassis + pilot validation state to ArenaLobbyView
    useEffect(() => {
      if (!onConflictChange) return;
      if (isModePreconfigured) {
        onConflictChange({ hasConflict: false, reason: null });
        return;
      }
      if (!hasConfiguredFleet) {
        onConflictChange({
          hasConflict: true,
          reason: `Slot 0${activeSlot} has no configured fleet — configure squads in Barracks before readying up.`,
        });
        return;
      }
      if (chassisConflictReason) {
        onConflictChange({
          hasConflict: true,
          reason: chassisConflictReason,
        });
        return;
      }
      onConflictChange({
        hasConflict: !validation.valid,
        reason: validation.valid ? null : validation.errors[0] ?? 'Invalid fleet pilot roster.',
      });
    }, [
      onConflictChange,
      isModePreconfigured,
      hasConfiguredFleet,
      activeSlot,
      chassisConflictReason,
      validation,
    ]);

    const pilotDockContext = useMemo<FleetDockPilotContext | undefined>(() => {
      if (!pilotCatalog) return undefined;
      return {
        catalog: pilotCatalog,
        slotErrors: validation.slotErrors,
        dronePilotSlug: config.ruleset.tuning?.dronePilotSlug,
        flagshipPilotId,
        showFlagshipBay: true,
      };
    }, [pilotCatalog, validation.slotErrors, config.ruleset.tuning?.dronePilotSlug, flagshipPilotId]);

    const headerTitle = hasConfiguredFleet && selectedLoadout
      ? selectedLoadout.name
      : `Slot 0${activeSlot} (Empty)`;

    const headerRight = (
      <div className="flex items-center gap-1.5 flex-nowrap shrink-0">
        <Badge size="xs" variant="cyan" className="spa-badge-xxs h-5 px-[11px] text-[8.5px] spa-tabular">
          {fleetPilotCount}/40 Pilots
        </Badge>
        <Badge size="xs" variant="amber" className="spa-badge-xxs h-5 px-[11px] text-[8.5px] spa-tabular">
          FC {validation.fleetCommanderCount}/1
        </Badge>

        {/* Standalone Un-Framed Loadout Slot Keys (btn_icon.webp, 24px, gap-1) */}
        <div
          role="group"
          aria-label="Select Barracks Loadout Slot"
          className="flex items-center gap-1 shrink-0"
        >
          {LOADOUT_SLOTS.map((slot) => {
            const saved = loadouts.find((l) => l.slotIndex === slot);
            const isSelected = slot === activeSlot;
            return (
              <Tooltip key={slot}>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`Loadout Slot 0${slot}`}
                      onClick={() => {
                        if (slot !== activeSlot) onSelectSlot(slot);
                      }}
                      className={`spa-icon-bezel-btn size-6 rounded-none font-mono text-[9px] font-extrabold uppercase select-none spa-snap cursor-pointer ${
                        isSelected
                          ? 'spa-icon-bezel-active-cyan bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                          : 'text-[var(--spa-text-secondary)] hover:text-[#f4f5f0]'
                      }`}
                    />
                  }
                >
                  <span className="relative z-10 leading-none">0{slot}</span>
                  {saved && (
                    <span className="pointer-events-none absolute top-0.5 right-0.5 z-10 size-1 bg-[var(--spa-cyan)]" />
                  )}
                </TooltipTrigger>
                <TooltipContent side="top" className="font-mono text-[10px]">
                  {saved ? saved.name : `Slot 0${slot} (Not configured in Barracks)`}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>

        {onOpenBarracks && (
          <ChamferButton
            type="button"
            variant="primary"
            size="xs"
            onClick={onOpenBarracks}
            className="shrink-0"
          >
            <Users className="size-3 shrink-0" />
            <span>Barracks</span>
            <ExternalLink className="size-2.5 shrink-0" />
          </ChamferButton>
        )}
      </div>
    );

    const preconfiguredBanner = isModePreconfigured ? (
      <div className="relative shrink-0 p-[5px] bg-transparent font-mono">
        <div className="relative z-10 px-2.5 py-2 bg-[rgba(0,229,255,0.06)] flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
              Mode-Preconfigured Loadout Active
            </span>
            <Badge size="xs" variant="muted">
              {preconfiguredSlots.length} {preconfiguredSlots.length === 1 ? 'Unit' : 'Units'} Assigned
            </Badge>
          </div>
          {preconfiguredSlots.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {preconfiguredSlots.map((slot, idx) => {
                const sprite = getUnitSpriteUrl(slot.unitClass);
                const unitName =
                  config.units[slot.unitClass]?.displayName ||
                  formatUnitClassName(slot.unitClass);
                const pilot =
                  slot.pilotId && slot.pilotId > 0
                    ? pilotCatalog?.pilots?.find((p) => p.pilotId === slot.pilotId)
                    : null;
                return (
                  <span
                    key={`precfg-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-black/45 text-[10px] text-slate-100"
                  >
                    {sprite && (
                      <img
                        src={sprite}
                        alt=""
                        className="size-4 object-contain"
                        draggable={false}
                      />
                    )}
                    <span>{unitName}</span>
                    {pilot && (
                      <span className="text-amber-300 text-[9px]">· {pilot.name}</span>
                    )}
                  </span>
                );
              })}
            </div>
          ) : (
            <span className="text-[10px] text-slate-300">
              Ships are assigned automatically by this mode on match start.
            </span>
          )}
        </div>
        <SkinChrome slot="panel-inlet" tone="cyan" className="spa-inlet-slim z-20" />
      </div>
    ) : null;

    if (!hasConfiguredFleet || isModePreconfigured) {
      if (isModePreconfigured && !hasConfiguredFleet) {
        return (
          <TacticalFrame
            variant="telemetry"
            chamfer="md"
            accent="cyan"
            className={
              scrollableSquads
                ? 'w-full max-w-[760px] mx-auto min-w-0 h-full min-h-0'
                : 'w-full max-w-[760px] mx-auto min-w-0'
            }
            contentClassName="p-3.5 gap-3"
          >
            <div className="flex items-center justify-between gap-2 min-w-0 flex-nowrap pb-1.5 border-b border-white/[0.08]">
              <div className="flex items-center gap-2 min-w-0">
                <div className="size-6 bg-black/45 flex items-center justify-center text-[var(--spa-cyan)] shrink-0">
                  <Anchor className="size-3.5" />
                </div>
                <span className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                  {activeGameMode?.displayName || 'Preconfigured Mode'}
                </span>
              </div>
              {headerRight}
            </div>
            {preconfiguredBanner}
            {externalStatus && (
              <TelemetryWell
                tone={externalStatus.kind === 'err' ? 'danger' : 'emerald'}
                compact
                contentClassName={`px-2.5 py-1.5 text-[11px] font-mono ${
                  externalStatus.kind === 'err' ? 'text-[#ffb4c2]' : 'text-[var(--spa-emerald)]'
                }`}
              >
                {externalStatus.text}
              </TelemetryWell>
            )}
            <div className="py-6 text-center font-mono text-xs text-slate-300">
              Barracks fleet is optional for this mode — you are cleared to Ready Up.
            </div>
          </TacticalFrame>
        );
      }
      if (!hasConfiguredFleet) {
      return (
        <TacticalFrame
          variant="telemetry"
          chamfer="md"
          accent="amber"
          className={
            scrollableSquads
              ? 'w-full max-w-[760px] mx-auto min-w-0 h-full min-h-0'
              : 'w-full max-w-[760px] mx-auto min-w-0'
          }
          contentClassName="p-3.5 gap-3"
        >
          <div className="flex items-center justify-between gap-2 min-w-0 flex-nowrap pb-1.5 border-b border-white/[0.08]">
            <div className="flex items-center gap-2 min-w-0">
              <div className="size-6 bg-black/45 flex items-center justify-center text-[var(--spa-amber-hot)] shrink-0">
                <Anchor className="size-3.5" />
              </div>
              <span className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                {headerTitle}
              </span>
            </div>
            {headerRight}
          </div>
          {externalStatus && (
            <TelemetryWell
              tone={externalStatus.kind === 'err' ? 'danger' : 'emerald'}
              compact
              contentClassName={`px-2.5 py-1.5 text-[11px] font-mono ${
                externalStatus.kind === 'err' ? 'text-[#ffb4c2]' : 'text-[var(--spa-emerald)]'
              }`}
            >
              {externalStatus.text}
            </TelemetryWell>
          )}
          <div className="py-10 text-center flex flex-col items-center gap-2 font-mono text-xs text-slate-400">
            <Shield className="size-6 text-slate-600" />
            <div>Slot 0{activeSlot} has no configured squads yet.</div>
            {onOpenBarracks && (
              <ChamferButton
                type="button"
                variant="primary"
                size="sm"
                onClick={onOpenBarracks}
                className="mt-1"
              >
                <Users className="size-3.5" />
                <span>Configure Fleet in Barracks</span>
              </ChamferButton>
            )}
          </div>
        </TacticalFrame>
      );
      }
    }

    return (
      <div className={scrollableSquads ? 'w-full h-full min-h-0 min-w-0 flex flex-col gap-2' : 'w-full min-w-0 flex flex-col gap-2'}>
        {preconfiguredBanner}
        <FleetDockCard
          units={config.units}
          resources={config.resources}
          activeMapManifest={activeMapManifest}
          squadCostMultiplier={config.ruleset.squadCostMultiplier}
          squadsById={squadsById}
          pilotDock={pilotDockContext}
          readOnly
          title={headerTitle}
          headerRight={headerRight}
          scrollableSquads={scrollableSquads}
          className={scrollableSquads ? 'w-full flex-1 min-h-0 min-w-0' : 'w-full min-w-0'}
          statusToast={
            externalStatus
              ? { kind: externalStatus.kind, text: externalStatus.text }
              : !validation.valid
              ? { kind: 'err', text: validation.errors[0] || 'Invalid pilot roster' }
              : null
          }
          resetKey={activeSlot}
        />
      </div>
    );
  }
);
ArenaDockingCard.displayName = 'ArenaDockingCard';
