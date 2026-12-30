// src/components/campaign/CuratedLoadoutOverlay.tsx
// Curated 4x5 Mission Loadout Builder filtered strictly to mission.allowedUnitClassIds.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CampaignMission,
  PlayerCampaignLoadout,
  savePlayerCampaignLoadout,
} from '../../services/campaignService';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
} from '../../services/pilotFleetService';
import {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
  SPASquadComp,
  SPAUnitConfig,
} from '../../services/spaService';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
import {
  isFlagshipPilotSlot,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Lock,
  Map as MapIcon,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  UnitTelemetryTooltipBody,
  buildSquadsMap,
} from '../common/FleetDockCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../common/PilotEnlistmentModal';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const LOADOUT_SLOTS = [1, 2, 3, 4, 5] as const;

export interface CuratedLoadoutOverlayProps {
  mission: CampaignMission;
  config: SPAConfigSnapshot;
  campaignLoadouts: PlayerCampaignLoadout[];
  selectedSlot: number;
  onSelectSlot: (slot: number) => void;
  onOpenFleetDocker: () => void;
  onLoadoutSaved?: (loadout: PlayerCampaignLoadout) => void;
  mapName?: string | null;
  enemyCommander?: {
    name: string;
    rankAbbr?: string;
    navyAccentColor?: string;
  } | null;
  launching: boolean;
  launchError: string | null;
  onBack: () => void;
  onLaunch: (loadout: SPAPlayerLoadout) => void;
}

function buildDefaultCuratedSquads(allowedUnits: SPAUnitConfig[]): Record<number, SPASquadComp> {
  const harvesters = allowedUnits.filter((u) => u.isHarvester);
  const fighters = allowedUnits.filter((u) => !u.isHarvester && u.weightClass <= 3);
  const heavies = allowedUnits.filter((u) => !u.isHarvester && u.weightClass >= 4);
  const allCombat = allowedUnits.filter((u) => !u.isHarvester);

  const pick = (pool: SPAUnitConfig[], idx: number): string | null => {
    if (pool.length > 0) return pool[idx % pool.length].unitClass;
    if (allCombat.length > 0) return allCombat[idx % allCombat.length].unitClass;
    if (allowedUnits.length > 0) return allowedUnits[idx % allowedUnits.length].unitClass;
    return null;
  };

  const makeUnits = (list: Array<string | null>): string[] =>
    list.filter((x): x is string => Boolean(x)).slice(0, 5);

  const s1 = makeUnits([
    pick(harvesters, 0),
    pick(fighters, 0),
    pick(fighters, 1),
    pick(fighters, 0),
  ]);
  const s2 = makeUnits([
    pick(fighters, 0),
    pick(fighters, 1),
    pick(fighters, 2),
    pick(fighters, 0),
  ]);
  const s3 = makeUnits([
    pick(heavies.length > 0 ? heavies : fighters, 0),
    pick(fighters, 1),
    pick(fighters, 2),
    pick(fighters, 0),
  ]);
  const s4 = makeUnits([
    pick(heavies.length > 0 ? heavies : allCombat, 1),
    pick(heavies.length > 0 ? heavies : allCombat, 0),
    pick(fighters, 0),
    pick(fighters, 1),
  ]);

  return {
    1: {
      id: 1,
      name: 'Convoy Escort',
      formation: 'guard',
      doctrine: 'harvester_escort',
      leaderSlot: 0,
      units: s1,
    },
    2: {
      id: 2,
      name: 'Raider Wing',
      formation: 'flank',
      doctrine: 'cargo_hunter',
      leaderSlot: 0,
      units: s2,
    },
    3: {
      id: 3,
      name: 'Skirmish Line',
      formation: 'line',
      doctrine: 'nearest_threat',
      leaderSlot: 0,
      units: s3,
    },
    4: {
      id: 4,
      name: 'Siege Lance',
      formation: 'wedge',
      doctrine: 'flagship',
      doctrineTargetRef: 'enemy',
      leaderSlot: 0,
      units: s4,
    },
    5: {
      id: 5,
      name: 'Reserve Convoy',
      formation: 'guard',
      doctrine: 'harvester_escort',
      leaderSlot: 0,
      units: [],
    },
    6: {
      id: 6,
      name: 'Flank Interceptors',
      formation: 'flank',
      doctrine: 'cargo_hunter',
      leaderSlot: 0,
      units: [],
    },
    7: {
      id: 7,
      name: 'Support Wing',
      formation: 'line',
      doctrine: 'nearest_threat',
      leaderSlot: 0,
      units: [],
    },
    8: {
      id: 8,
      name: 'Heavy Strike',
      formation: 'wedge',
      doctrine: 'flagship',
      doctrineTargetRef: 'enemy',
      leaderSlot: 0,
      units: [],
    },
  };
}

export const CuratedLoadoutOverlay: React.FC<CuratedLoadoutOverlayProps> = ({
  mission,
  config,
  campaignLoadouts,
  selectedSlot,
  onSelectSlot,
  onOpenFleetDocker,
  onLoadoutSaved,
  mapName,
  enemyCommander,
  launching,
  launchError,
  onBack,
  onLaunch,
}) => {
  const activeSlot = selectedSlot >= 1 && selectedSlot <= 5 ? selectedSlot : 1;
  const missionCode = String(mission.missionOrder).padStart(2, '0');

  const allowedSet = useMemo(
    () => new Set(mission.allowedUnitClassIds || []),
    [mission.allowedUnitClassIds]
  );

  const allowedUnits = useMemo<SPAUnitConfig[]>(() => {
    return Object.values(config.units)
      .filter((u) => u.isEnabled && !u.isBase && (allowedSet.size === 0 || allowedSet.has(u.unitClass)))
      .sort((a, b) => {
        if (a.isHarvester !== b.isHarvester) return a.isHarvester ? -1 : 1;
        return a.weightClass - b.weightClass || a.resourceCost - b.resourceCost;
      });
  }, [config.units, allowedSet]);

  const lockedUnits = useMemo<SPAUnitConfig[]>(() => {
    if (allowedSet.size === 0) return [];
    return Object.values(config.units)
      .filter((u) => u.isEnabled && !u.isBase && !allowedSet.has(u.unitClass))
      .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost);
  }, [config.units, allowedSet]);

  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [pilotInventory, setPilotInventory] = useState<PlayerPilotInventory | null>(null);
  const [enlistTarget, setEnlistTarget] = useState<PilotEnlistmentTarget | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchPlayerPilotCatalog().catch(() => null),
      fetchPlayerPilotInventory().catch(() => null),
    ]).then(([cat, inv]) => {
      if (!active) return;
      if (cat) setPilotCatalog(cat);
      if (inv) setPilotInventory(inv);
    });
    return () => {
      active = false;
    };
  }, []);

  const selectedLoadout = useMemo(
    () => campaignLoadouts.find((l) => l.slotIndex === activeSlot) ?? null,
    [campaignLoadouts, activeSlot]
  );

  const hasConfiguredFleet = useMemo(
    () => Boolean(selectedLoadout?.squads?.some((sq) => sq.units && sq.units.length > 0)),
    [selectedLoadout]
  );

  const [squadsById, setSquadsById] = useState<Record<number, SPASquadComp>>(() =>
    hasConfiguredFleet
      ? buildSquadsMap(selectedLoadout?.squads)
      : buildDefaultCuratedSquads(allowedUnits)
  );
  const [flagshipPilotId, setFlagshipPilotId] = useState<number>(() =>
    hasConfiguredFleet ? selectedLoadout?.flagshipPilotId ?? 0 : 0
  );
  const [hasLocalEdits, setHasLocalEdits] = useState<boolean>(false);
  const [usingRecommended, setUsingRecommended] = useState<boolean>(() => !hasConfiguredFleet);
  const [savingSlot, setSavingSlot] = useState<boolean>(false);
  const [localToast, setLocalToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const lastSeedKeyRef = useRef<string>('');

  useEffect(() => {
    const seedKey = `${mission.id}:${activeSlot}:${selectedLoadout?.loadoutId ?? 0}:${selectedLoadout?.updatedAt ?? ''}`;
    if (lastSeedKeyRef.current === seedKey) return;
    const slotOrMissionChanged =
      lastSeedKeyRef.current.split(':').slice(0, 2).join(':') !== `${mission.id}:${activeSlot}`;
    lastSeedKeyRef.current = seedKey;
    if (hasConfiguredFleet) {
      setSquadsById(buildSquadsMap(selectedLoadout?.squads));
      setFlagshipPilotId(selectedLoadout?.flagshipPilotId ?? 0);
      setUsingRecommended(false);
    } else {
      setSquadsById(buildDefaultCuratedSquads(allowedUnits));
      setFlagshipPilotId(0);
      setUsingRecommended(true);
    }
    setHasLocalEdits(false);
    if (slotOrMissionChanged) {
      setLocalToast(null);
    }
  }, [mission.id, activeSlot, selectedLoadout, hasConfiguredFleet, allowedUnits]);

  const restrictedHullsInSlot = useMemo<string[]>(() => {
    if (allowedSet.size === 0) return [];
    const bad = new Set<string>();
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = squadsById[sqId];
      for (const cls of sq?.units ?? []) {
        if (!allowedSet.has(cls)) bad.add(cls);
      }
    }
    return Array.from(bad);
  }, [allowedSet, squadsById]);

  const handleUpdateSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      setSquadsById((prev) => {
        const sq = prev[squadId];
        if (!sq) return prev;
        const nextSq = updater(sq);
        if (nextSq === sq) return prev;
        const nextPids = Array.from(
          { length: nextSq.units.length },
          (_, i) => nextSq.pilotIds?.[i] ?? 0
        );
        return { ...prev, [squadId]: { ...nextSq, pilotIds: nextPids } };
      });
      setHasLocalEdits(true);
      setUsingRecommended(false);
      setLocalToast(null);
    },
    []
  );

  const handleSetPilot = useCallback((sqId: number, shipIndex: number, pilotId: number) => {
    setSquadsById((prev) => {
      const sq = prev[sqId];
      if (!sq || shipIndex < 0 || shipIndex >= sq.units.length) return prev;
      const nextPids = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
      nextPids[shipIndex] = pilotId;
      return { ...prev, [sqId]: { ...sq, pilotIds: nextPids } };
    });
    setHasLocalEdits(true);
    setLocalToast(null);
  }, []);

  const handleStripRestrictedHulls = useCallback(() => {
    if (allowedSet.size === 0) return;
    setSquadsById((prev) => {
      const next: Record<number, SPASquadComp> = {};
      for (const sqId of ALL_SQUAD_IDS) {
        const sq = prev[sqId];
        if (!sq) continue;
        const keptUnits: string[] = [];
        const keptPilots: number[] = [];
        sq.units.forEach((cls, idx) => {
          if (allowedSet.has(cls)) {
            keptUnits.push(cls);
            keptPilots.push(sq.pilotIds?.[idx] ?? 0);
          }
        });
        next[sqId] = {
          ...sq,
          units: keptUnits,
          pilotIds: keptPilots,
          leaderSlot:
            keptUnits.length > 0 ? Math.min(sq.leaderSlot, keptUnits.length - 1) : 0,
        };
      }
      return next;
    });
    setHasLocalEdits(true);
    setLocalToast({
      kind: 'ok',
      text: `Stripped restricted hulls for OP-${missionCode}. Ready to deploy or save.`,
    });
  }, [allowedSet, missionCode]);

  const handleUseRecommendedFleet = useCallback(() => {
    setSquadsById(buildDefaultCuratedSquads(allowedUnits));
    setFlagshipPilotId(0);
    setHasLocalEdits(true);
    setUsingRecommended(true);
    setLocalToast({
      kind: 'ok',
      text: `Loaded recommended OP-${missionCode} strike fleet.`,
    });
  }, [allowedUnits, missionCode]);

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
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = squadsById[sqId];
      if (!sq) continue;
      const b = sqId <= 4 ? 1 : 2;
      const q = sqId <= 4 ? sqId : sqId - 4;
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

  const pilotValidation = useMemo(() => {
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

  const pilotDockContext = useMemo<FleetDockPilotContext | undefined>(() => {
    if (!pilotCatalog) return undefined;
    return {
      catalog: pilotCatalog,
      slotErrors: pilotValidation.slotErrors,
      flagshipPilotId,
      showFlagshipBay: true,
      onOpenFlagshipEnlistment: () =>
        setEnlistTarget({
          squadId: 0,
          battalionIndex: 0,
          squadSlot: 0,
          shipIndex: 0,
          unitClass: 'flagship',
        }),
      onClearFlagshipPilot: () => {
        setFlagshipPilotId(0);
        setHasLocalEdits(true);
      },
      onOpenPilotEnlistment: (target) => setEnlistTarget(target),
      onClearPilot: (sqId, shipIndex) => handleSetPilot(sqId, shipIndex, 0),
    };
  }, [pilotCatalog, pilotValidation.slotErrors, flagshipPilotId, handleSetPilot]);

  const dockedSquadCount = useMemo(
    () => ALL_SQUAD_IDS.filter((id) => (squadsById[id]?.units.length ?? 0) > 0).length,
    [squadsById]
  );

  const canLaunch =
    !launching &&
    dockedSquadCount > 0 &&
    pilotValidation.valid &&
    restrictedHullsInSlot.length === 0;

  const handleSaveToSlot = async () => {
    if (!mission.campaignId || !pilotValidation.valid || savingSlot) return;
    setSavingSlot(true);
    setLocalToast(null);
    try {
      const squads = ALL_SQUAD_IDS.map((id) => squadsById[id])
        .filter((sq): sq is SPASquadComp => Boolean(sq && sq.units.length > 0))
        .map((sq) => ({ ...sq, name: sq.name.trim() || `Squad ${sq.id}` }));
      const res = await savePlayerCampaignLoadout({
        campaignId: mission.campaignId,
        slotIndex: activeSlot,
        name: selectedLoadout?.name || `Campaign Fleet 0${activeSlot}`,
        flagshipPilotId,
        squads,
      });
      onLoadoutSaved?.(res.loadout);
      setHasLocalEdits(false);
      setLocalToast({
        kind: 'ok',
        text: `Saved edits to Slot 0${activeSlot}.`,
      });
    } catch (err) {
      setLocalToast({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to save campaign loadout',
      });
    } finally {
      setSavingSlot(false);
    }
  };

  const handleLaunch = () => {
    const validSquads = ALL_SQUAD_IDS.map((id) => squadsById[id])
      .filter((sq): sq is SPASquadComp => Boolean(sq && sq.units.length >= 1))
      .map((sq) => ({
        ...sq,
        name: sq.name.trim() || `Squad ${sq.id}`,
      }));

    const individualUnits = allowedUnits.slice(0, 8).map((u) => u.unitClass);
    const loadout: SPAPlayerLoadout = {
      loadoutId: selectedLoadout?.loadoutId ?? 0,
      playerId: selectedLoadout?.playerId ?? 0,
      slotIndex: activeSlot,
      name: selectedLoadout?.name || `Mission ${missionCode} Strike Fleet`,
      flagshipPilotId,
      individualUnits,
      squads: validSquads,
      battalions: [],
      updatedAt: new Date().toISOString(),
    };
    onLaunch(loadout);
  };

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full bg-transparent text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        {/* Bulkhead Header */}
        <header className="shrink-0 px-6 py-3 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[rgba(0,229,255,0.24)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-[var(--spa-emerald)]">
              OP-{missionCode} · Curated 4×5 Fleet Loadout
            </div>
            <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              {mission.title}
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="sm"
              onClick={handleUseRecommendedFleet}
            >
              <Sparkles className="size-3.5 text-[var(--spa-emerald)]" />
              <span>Use Recommended Fleet</span>
            </ChamferButton>
            {hasLocalEdits && onLoadoutSaved && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="sm"
                disabled={savingSlot || !pilotValidation.valid}
                onClick={() => void handleSaveToSlot()}
              >
                <Save className="size-3.5 text-[var(--spa-cyan)]" />
                <span>{savingSlot ? 'Saving...' : `Save Slot 0${activeSlot}`}</span>
              </ChamferButton>
            )}
            <ChamferButton
              type="button"
              variant="telemetry"
              size="sm"
              onClick={onOpenFleetDocker}
            >
              <Users className="size-3.5" />
              <span>Campaign Fleet Docker</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="ghost"
              size="sm"
              onClick={onBack}
              className="bg-[var(--spa-border-dim)]"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="primary"
              size="md"
              disabled={!canLaunch}
              onClick={handleLaunch}
            >
              <span>{launching ? 'Launching Sector...' : 'Deploy to Sector'}</span>
              <ArrowRight className="size-4" />
            </ChamferButton>
          </div>
        </header>

        {launchError && (
          <div className="mx-6 mt-3">
            <TelemetryWell tone="danger" contentClassName="px-4 py-2 text-[#ffb4c2] text-xs">
              {launchError}
            </TelemetryWell>
          </div>
        )}

        {/* Body: Left 4x5 Squad Bays + Right Mission Intel & Authorized Roster */}
        <ScrollArea className="flex-1 min-h-0">
          <main className="p-6">
            <div className="max-w-[1360px] mx-auto grid grid-cols-1 lg:grid-cols-[760px_minmax(0,1fr)] gap-6 items-start">
              {/* Left: Canonical 760px Campaign Loadout Selector (Slots 01-05, Inline Editable) */}
              <div className="min-w-0 flex flex-col gap-3">
                {restrictedHullsInSlot.length > 0 && (
                  <TelemetryWell
                    tone="danger"
                    contentClassName="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#ffb4c2]"
                  >
                    <div className="flex items-start gap-2 min-w-0 flex-1">
                      <AlertTriangle className="size-4 shrink-0 mt-0.5 text-[var(--spa-danger)]" />
                      <span>
                        Slot 0{activeSlot} contains hulls restricted in OP-{missionCode}:{' '}
                        <strong>
                          {restrictedHullsInSlot.map((c) => formatUnitClassName(c)).join(', ')}
                        </strong>
                        . Strip them, swap inline, or load the recommended fleet.
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <ChamferButton
                        type="button"
                        variant="danger"
                        size="xs"
                        onClick={handleStripRestrictedHulls}
                      >
                        <RotateCcw className="size-3" />
                        <span>Strip Restricted Hulls</span>
                      </ChamferButton>
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        onClick={handleUseRecommendedFleet}
                      >
                        <Sparkles className="size-3 text-[var(--spa-emerald)]" />
                        <span>Use Recommended</span>
                      </ChamferButton>
                    </div>
                  </TelemetryWell>
                )}

                <FleetDockCard
                  units={config.units}
                  resources={config.resources}
                  squadCostMultiplier={config.ruleset.squadCostMultiplier}
                  squadsById={squadsById}
                  onUpdateSquad={handleUpdateSquad}
                  deployableUnits={allowedUnits}
                  pilotDock={pilotDockContext}
                  title={
                    usingRecommended
                      ? `Slot 0${activeSlot} (Recommended Fleet)`
                      : hasConfiguredFleet && selectedLoadout
                      ? `${selectedLoadout.name}${hasLocalEdits ? ' · Edited' : ''}`
                      : `Slot 0${activeSlot}${hasLocalEdits ? ' · Custom' : ''}`
                  }
                  statusToast={
                    !pilotValidation.valid
                      ? { kind: 'err', text: pilotValidation.errors[0] || 'Invalid pilot roster' }
                      : localToast
                  }
                  onDismissStatus={() => setLocalToast(null)}
                  resetKey={`${mission.id}:${activeSlot}`}
                  headerRight={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className="font-mono text-[9px] border-cyan-500/40 text-cyan-200"
                      >
                        {fleetPilotCount}/40 Pilots
                      </Badge>
                      <Badge
                        variant="outline"
                        className="font-mono text-[9px] border-amber-500/40 text-amber-200"
                      >
                        FC {pilotValidation.fleetCommanderCount}/1
                      </Badge>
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
                        aria-label="Select Campaign Loadout Slot"
                        className="gap-1"
                      >
                        {LOADOUT_SLOTS.map((slot) => {
                          const saved = campaignLoadouts.find((l) => l.slotIndex === slot);
                          return (
                            <Tooltip key={slot}>
                              <TooltipTrigger
                                render={
                                  <ToggleGroupItem
                                    value={String(slot)}
                                    variant="outline"
                                    size="xs"
                                    className="relative h-6 w-7 px-0 spa-chamfer-sm text-[9px] font-black uppercase bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:border-[var(--spa-cyan)] data-pressed:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                                  />
                                }
                              >
                                <span>0{slot}</span>
                                {saved && (
                                  <span className="absolute top-0.5 right-0.5 size-1 bg-[var(--spa-cyan)]" />
                                )}
                              </TooltipTrigger>
                              <TooltipContent side="top" className="font-mono text-[10px]">
                                {saved ? saved.name : `Slot 0${slot} (Empty — uses recommended fleet)`}
                              </TooltipContent>
                            </Tooltip>
                          );
                        })}
                      </ToggleGroup>
                    </div>
                  }
                />
              </div>

              {/* Right: Mission Briefing, Hull Authorization & Unlock Reference */}
              <div className="min-w-0 flex flex-col gap-4">
                {(mission.briefingText || enemyCommander || mapName) && (
                  <TacticalFrame
                    variant="telemetry"
                    chamfer="md"
                    accent="cyan"
                    factionColor={enemyCommander?.navyAccentColor}
                    contentClassName="p-4 pl-5 gap-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                      <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                        OP-{missionCode} Briefing
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[10px] font-mono">
                        {mapName && (
                          <span className="inline-flex items-center gap-1 text-[var(--spa-text-secondary)]">
                            <MapIcon className="size-3 text-[var(--spa-cyan)]" />
                            <span>{mapName}</span>
                          </span>
                        )}
                        {enemyCommander && (
                          <span className="text-[var(--spa-amber-hot)] font-bold">
                            vs {enemyCommander.rankAbbr ? `${enemyCommander.rankAbbr}. ` : ''}
                            {enemyCommander.name}
                          </span>
                        )}
                      </div>
                    </div>
                    {mission.briefingText && (
                      <p className="text-xs text-[var(--spa-text-secondary)] leading-relaxed">
                        {mission.briefingText}
                      </p>
                    )}
                  </TacticalFrame>
                )}

                <TacticalFrame
                  variant="telemetry"
                  chamfer="md"
                  accent="emerald"
                  contentClassName="p-4 gap-3"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                      Authorized Mission Hulls ({allowedUnits.length})
                    </h3>
                    <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                      Click any bay slot to dock or swap
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {allowedUnits.map((u) => {
                      const sprite = getUnitSpriteUrl(u.unitClass);
                      return (
                        <Tooltip key={u.unitClass}>
                          <TooltipTrigger
                            render={
                              <div className="w-full spa-surface-well spa-chamfer-sm border border-[var(--spa-border-dim)] hover:border-[var(--spa-emerald)] p-2 flex items-center gap-2.5 text-left spa-snap cursor-default" />
                            }
                          >
                            <div className="size-9 spa-chamfer-sm bg-[#080d18] border border-[var(--spa-border-dim)] flex items-center justify-center shrink-0">
                              {sprite ? (
                                <img
                                  src={sprite}
                                  alt={u.displayName}
                                  className="size-7 object-contain"
                                  draggable={false}
                                />
                              ) : (
                                <Shield className="size-4 text-[var(--spa-emerald)]" />
                              )}
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate leading-tight">
                                {u.displayName || formatUnitClassName(u.unitClass)}
                              </div>
                              <div className="flex items-center justify-between gap-1 mt-1 font-mono text-[9px] spa-tabular">
                                <div className="flex items-center gap-1">
                                  <span className="h-3.5 px-1 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.9)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] text-[8px]">
                                    {u.weightClass}W
                                  </span>
                                  {u.isHarvester && (
                                    <span className="h-3.5 px-1 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] text-[8px] font-bold">
                                      HARV
                                    </span>
                                  )}
                                </div>
                                <span className="font-bold text-[var(--spa-amber-hot)]">
                                  ${u.resourceCost}
                                </span>
                              </div>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent side="top" className="w-56 p-2.5">
                            <UnitTelemetryTooltipBody unit={u} />
                          </TooltipContent>
                        </Tooltip>
                      );
                    })}
                  </div>
                </TacticalFrame>

                {lockedUnits.length > 0 && (
                  <TacticalFrame
                    variant="telemetry"
                    chamfer="md"
                    accent="none"
                    contentClassName="p-4 gap-2.5"
                  >
                    <h3 className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-secondary)]">
                      Restricted / Future Unlocks ({lockedUnits.length})
                    </h3>
                    <div className="flex flex-wrap gap-1.5">
                      {lockedUnits.map((u) => {
                        const isReward = mission.rewardUnitClassIds.includes(u.unitClass);
                        return (
                          <Tooltip key={u.unitClass}>
                            <TooltipTrigger
                              render={
                                <span
                                  className={`h-6 px-2 inline-flex items-center gap-1 spa-chamfer-sm border font-mono text-[10px] cursor-default ${
                                    isReward
                                      ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                                      : 'spa-surface-well border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                                  }`}
                                />
                              }
                            >
                              {isReward ? (
                                <Star className="size-2.5" />
                              ) : (
                                <Lock className="size-2.5" />
                              )}
                              <span>
                                {isReward ? 'Reward: ' : ''}
                                {u.displayName || formatUnitClassName(u.unitClass)}
                              </span>
                            </TooltipTrigger>
                            <TooltipContent side="top" className="w-56 p-2.5">
                              <UnitTelemetryTooltipBody unit={u} />
                            </TooltipContent>
                          </Tooltip>
                        );
                      })}
                    </div>
                  </TacticalFrame>
                )}
              </div>
            </div>
          </main>
        </ScrollArea>

        <PilotEnlistmentModal
          target={enlistTarget}
          currentAssignedPilotId={
            enlistTarget
              ? isFlagshipPilotSlot(enlistTarget)
                ? flagshipPilotId
                : squadsById[enlistTarget.squadId]?.pilotIds?.[enlistTarget.shipIndex] ?? 0
              : 0
          }
          catalog={pilotCatalog}
          units={config.units}
          activePilotSlots={activePilotSlots}
          inventory={pilotInventory}
          onAssign={(t, pilotId) => {
            if (isFlagshipPilotSlot(t)) {
              setFlagshipPilotId(pilotId);
              setHasLocalEdits(true);
            } else {
              handleSetPilot(t.squadId, t.shipIndex, pilotId);
            }
            setEnlistTarget(null);
          }}
          onRevertToDrone={(t) => {
            if (isFlagshipPilotSlot(t)) {
              setFlagshipPilotId(0);
              setHasLocalEdits(true);
            } else {
              handleSetPilot(t.squadId, t.shipIndex, 0);
            }
          }}
          onClose={() => setEnlistTarget(null)}
        />
      </div>
    </TooltipProvider>
  );
};
