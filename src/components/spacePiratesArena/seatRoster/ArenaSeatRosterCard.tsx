// src/components/spacePiratesArena/seatRoster/ArenaSeatRosterCard.tsx
// Minimal fixed-geometry Seat Strip & Soldier Select Modal (<Dialog>) for ArenaLobbyView.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Lock, Plus, Star, Unlock, User, X } from 'lucide-react';
import { getSeatPaletteColors, useSettingsStore } from '@/config/settingsStore';
import { SPASeatSnapshot, SeatKind } from '@/parsers/spacePiratesArenaCodec';
import type { NarrativeCharacter } from '@/services/campaignService';
import type { PilotProfile, PilotRank } from '@/services/pilotAdminService';
import {
  type PlayerPilotCatalogResponse,
  fetchPlayerPilotInventory,
} from '@/services/pilotFleetService';
import type {
  LoreAISnapshot,
  LoreNation,
  SPAAICommander,
  SPAGameMode,
  SPAUnitConfig,
} from '@/services/spaService';
import { resolveNarrativeMediaUrl } from '@/utils/mediaUrl';
import { PilotCardThumbnail } from '@/components/common/PilotCardThumbnail';
import {
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  mergeSpriteFraming,
  resolveExpressionFraming,
} from '@/utils/factionStyles';
import { TacticalFrame } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  type RosterCharacterOption,
  TEAM_STYLES,
  getCharacterPortraitUrl,
  getCommanderPortraitFraming,
  getCommanderPortraitUrl,
  matchCharacterForCommander,
} from './portraitHelpers';
import {
  FleetCommanderTooltipBody,
  SoldierTelemetryTooltipBody,
} from './SeatTooltipBodies';
import { SoldierSelectModal } from './SoldierSelectModal';

export interface ArenaSeatRosterCardProps {
  playerId: number;
  matchMode?: 'pve' | 'pvp';
  hostSeatIndex?: number;
  activeGameMode?: SPAGameMode | null;
  loreAI: LoreAISnapshot | null;
  pilotCatalog?: PlayerPilotCatalogResponse | null;
  ownedCounts?: Record<string, number> | null;
  stockFlagship?: SPAUnitConfig | null;
  mySelectedLoadoutSlot?: number;
  myActiveFlagshipPilotId?: number;
  mapSeats: SPASeatSnapshot[];
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  canManageSeats: boolean;
  onJoinSeat: (seatIndex: number) => void;
  onLeaveSeat: () => void;
  onConfigureSeat: (
    seatIndex: number,
    kind: SeatKind,
    presetKey?: string,
    aiCommanderId?: number,
    characterId?: number
  ) => void;
  onSetSeatTeam?: (seatIndex: number, teamId: number) => void;
}

export const ArenaSeatRosterCard: React.FC<ArenaSeatRosterCardProps> = React.memo(({
  playerId,
  matchMode = 'pve',
  hostSeatIndex = -1,
  activeGameMode,
  loreAI,
  pilotCatalog,
  ownedCounts: ownedCountsProp,
  stockFlagship,
  mySelectedLoadoutSlot,
  myActiveFlagshipPilotId,
  mapSeats,
  mySeat,
  isHost,
  canManageSeats,
  onJoinSeat,
  onLeaveSeat,
  onConfigureSeat,
  onSetSeatTeam,
}) => {
  const [pickerSeatIndex, setPickerSeatIndex] = useState<number | null>(null);
  const [brokenPortraitUrls, setBrokenPortraitUrls] = useState<Record<string, true>>({});
  const [fetchedOwnedCounts, setFetchedOwnedCounts] = useState<Record<string, number>>({});
  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const seatColors = useMemo(() => getSeatPaletteColors(seatColorPalette), [seatColorPalette]);

  useEffect(() => {
    if (ownedCountsProp || playerId <= 0) return;
    let active = true;
    void fetchPlayerPilotInventory()
      .then((inv) => {
        if (active && inv?.ownedCounts) {
          setFetchedOwnedCounts(inv.ownedCounts);
        }
      })
      .catch(() => {
        // non-fatal
      });
    return () => {
      active = false;
    };
  }, [ownedCountsProp, playerId]);

  const effectiveOwnedCounts = ownedCountsProp ?? fetchedOwnedCounts;

  useEffect(() => {
    setBrokenPortraitUrls({});
  }, [loreAI]);

  const markPortraitBroken = useCallback((url: string) => {
    if (!url) return;
    setBrokenPortraitUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  }, []);

  const availableSeats = useMemo(
    () => mapSeats.filter((s) => Boolean(s) && s.anchorAvailable),
    [mapSeats]
  );

  const enabledCommanders = useMemo<SPAAICommander[]>(
    () => (loreAI?.commanders || []).filter((c) => c.isEnabled),
    [loreAI]
  );

  const narrativeCharacters = useMemo<NarrativeCharacter[]>(
    () => loreAI?.characters || [],
    [loreAI]
  );

  const commanderById = useMemo(() => {
    const map = new Map<number, SPAAICommander>();
    for (const c of enabledCommanders) map.set(c.commanderId, c);
    return map;
  }, [enabledCommanders]);

  const characterById = useMemo(() => {
    const map = new Map<number, NarrativeCharacter>();
    for (const c of narrativeCharacters) map.set(c.id, c);
    return map;
  }, [narrativeCharacters]);

  const pilotLookups = useMemo(() => {
    const pilotsById = new Map<number, PilotProfile>();
    const ranksBySlug = new Map<string, PilotRank>();
    const factionsByKey = new Map<string, LoreNation>();
    for (const p of pilotCatalog?.pilots ?? []) pilotsById.set(p.pilotId, p);
    for (const r of pilotCatalog?.ranks ?? []) ranksBySlug.set(r.rankSlug, r);
    for (const f of pilotCatalog?.factions ?? []) factionsByKey.set(f.nationKey, f);
    for (const n of loreAI?.nations ?? []) {
      if (!factionsByKey.has(n.nationKey)) factionsByKey.set(n.nationKey, n);
    }
    return {
      pilotsById,
      ranksBySlug,
      factionsByKey,
    };
  }, [pilotCatalog, loreAI?.nations]);

  // Owned-only Unified Fleet Commanders for AI Bot seats
  const aiRosterOptions = useMemo<RosterCharacterOption[]>(() => {
    return (pilotCatalog?.pilots ?? [])
      .filter(
        (p) =>
          p.isFleetCommander &&
          p.isEnabled &&
          (effectiveOwnedCounts[String(p.pilotId)] ?? 0) > 0
      )
      .map((pilot) => {
        const rank = pilotLookups.ranksBySlug.get(pilot.rankSlug);
        const faction = pilotLookups.factionsByKey.get(pilot.factionSlug);
        const displayName = `${rank?.abbreviation ? `${rank.abbreviation} ` : ''}${pilot.name}`;
        const matchedChar =
          narrativeCharacters.find(
            (ch) =>
              ch.slug.toLowerCase() === pilot.slug.toLowerCase() ||
              ch.name.toLowerCase() === pilot.name.toLowerCase()
          ) ?? null;
        return {
          key: `fc-${pilot.pilotId}`,
          displayName,
          shortName: pilot.name.split(/\s+/).slice(-1)[0] || pilot.name,
          subtitle: [rank?.displayName || pilot.rankSlug, faction?.name || pilot.factionSlug]
            .filter(Boolean)
            .join(' · '),
          bio: pilot.bio || '',
          accentColor:
            pilot.cardFrameColor || rank?.accentColor || faction?.accentColor || '#f59e0b',
          portraitUrl: pilot.portraitAssetKey
            ? resolveNarrativeMediaUrl(pilot.portraitAssetKey)
            : getCharacterPortraitUrl(matchedChar),
          portraitFraming: mergeSpriteFraming(defaultSpriteFraming(false), pilot.portraitFraming),
          characterId: matchedChar?.id ?? 0,
          commanderId: pilot.pilotId,
          commander: null,
          pilot,
          rank,
          faction,
        };
      });
  }, [pilotCatalog?.pilots, effectiveOwnedCounts, pilotLookups, narrativeCharacters]);

  // Unified roster: owned Fleet Commanders + narrative-only cast (Host-selectable)
  const rosterOptions = useMemo<RosterCharacterOption[]>(() => {
    const out: RosterCharacterOption[] = [...aiRosterOptions];
    const usedCharIds = new Set(aiRosterOptions.map((o) => o.characterId).filter((id) => id > 0));

    for (const ch of narrativeCharacters) {
      if (!usedCharIds.has(ch.id)) {
        out.push({
          key: `char-${ch.id}`,
          displayName: ch.name,
          shortName: ch.name.split(/\s+/).slice(-1)[0] || ch.name,
          subtitle: `${ch.frameStyle.toUpperCase()} · Narrative Cast`,
          bio: 'Selectable as your Host Soldier for live match dialogue & comms.',
          accentColor: '#22d3ee',
          portraitUrl: getCharacterPortraitUrl(ch),
          portraitFraming: resolveExpressionFraming(ch, 'neutral', 'comms', false),
          characterId: ch.id,
          commanderId: 0,
          commander: null,
        });
      }
    }

    return out;
  }, [narrativeCharacters, aiRosterOptions]);

  const canEditSlot = useCallback(
    (seat: SPASeatSnapshot): boolean => {
      const seatIsMe =
        seat.occupied && seat.kind === SeatKind.Human && seat.playerId === playerId;
      if (seatIsMe) return true;
      return canManageSeats && !(seat.occupied && seat.kind === SeatKind.Human && !seatIsMe);
    },
    [playerId, canManageSeats]
  );

  const pickerSeat = useMemo<SPASeatSnapshot | null>(() => {
    if (pickerSeatIndex === null) return null;
    return availableSeats.find((s) => s.seatIndex === pickerSeatIndex) || null;
  }, [pickerSeatIndex, availableSeats]);

  const pickerIsMyHumanSeat = Boolean(
    pickerSeat &&
      pickerSeat.occupied &&
      pickerSeat.kind === SeatKind.Human &&
      pickerSeat.playerId === playerId
  );

  // Bot Restriction Rule: AI/Bot seats strictly allow commanderId > 0 only; Host seat allows all
  const pickerCandidates = useMemo<RosterCharacterOption[]>(() => {
    return pickerIsMyHumanSeat ? rosterOptions : aiRosterOptions;
  }, [pickerIsMyHumanSeat, rosterOptions, aiRosterOptions]);

  const handleAssignFromModal = (opt: RosterCharacterOption) => {
    if (!pickerSeat) return;

    if (pickerIsMyHumanSeat) {
      onConfigureSeat(
        pickerSeat.seatIndex,
        SeatKind.Human,
        '',
        opt.commanderId,
        opt.characterId
      );
    } else {
      if (!canManageSeats || opt.commanderId <= 0) return;
      onConfigureSeat(
        pickerSeat.seatIndex,
        SeatKind.AI,
        '',
        opt.commanderId,
        opt.characterId
      );
    }
    setPickerSeatIndex(null);
  };

  // Switch Host control to an existing AI seat while preserving its assigned Soldier.
  // Converts previous Host seat to AI only if it has a commanderId > 0; otherwise clears it.
  const handleSwitchHostToSeat = (targetSeat: SPASeatSnapshot) => {
    if (!canManageSeats) return;
    if (
      targetSeat.occupied &&
      targetSeat.kind === SeatKind.Human &&
      targetSeat.playerId === playerId
    ) {
      return;
    }

    const targetIdx = targetSeat.seatIndex;
    const targetCmdId = targetSeat.aiCommanderId;
    const targetCharId = targetSeat.characterId;

    // 1. Open target seat for human join while still Host
    onConfigureSeat(targetIdx, SeatKind.Human, '', 0, 0);

    // 2. Atomically vacate old Host seat -> AI (if commander) or Closed (if narrative-only)
    if (mySeat && mySeat.seatIndex !== targetIdx) {
      if (mySeat.aiCommanderId > 0) {
        onConfigureSeat(
          mySeat.seatIndex,
          SeatKind.AI,
          '',
          mySeat.aiCommanderId,
          mySeat.characterId
        );
      } else {
        onConfigureSeat(mySeat.seatIndex, SeatKind.Closed, '', 0, 0);
      }
    }

    // 3. Join the target seat as Host
    onJoinSeat(targetIdx);

    // 4. Restore the target seat's Soldier persona on our newly claimed Human seat
    if (targetCmdId > 0 || targetCharId > 0) {
      onConfigureSeat(
        targetIdx,
        SeatKind.Human,
        '',
        targetCmdId,
        targetCharId
      );
    }
  };

  const handleClearSeat = (seat: SPASeatSnapshot, isMe: boolean) => {
    if (isMe) {
      onLeaveSeat();
      return;
    }
    if (!canManageSeats) return;
    // In PvP, clearing a seat (or kicking a guest) leaves it open for another human player;
    // host can toggle the slot lock icon to close it explicitly.
    if (matchMode === 'pvp' || (seat.occupied && seat.kind === SeatKind.Human)) {
      onConfigureSeat(seat.seatIndex, SeatKind.Human, '', 0, 0);
      return;
    }
    onConfigureSeat(seat.seatIndex, SeatKind.Closed, '', 0, 0);
  };

  const readyCount = availableSeats.filter(
    (s) => s.occupied && (s.kind !== SeatKind.AI || s.aiCommanderId > 0)
  ).length;

  const allowTeams =
    activeGameMode?.rules?.allowTeams !== false &&
    activeGameMode?.rules?.teamFormat !== 'ffa_only';
  const teamFormat = activeGameMode?.rules?.teamFormat || 'any';

  const applyTeamPreset = (preset: 'ffa' | '1v1' | '1v2' | '2v2' | '1v3') => {
    if (!onSetSeatTeam || !canManageSeats || !allowTeams) return;
    const occupied = availableSeats.filter((s) => s.occupied);
    const targets = occupied.length >= 2 ? occupied : availableSeats;
    if (preset === 'ffa') {
      for (const s of availableSeats) onSetSeatTeam(s.seatIndex, 0);
      return;
    }
    const pattern: Record<'1v1' | '1v2' | '2v2' | '1v3', number[]> = {
      '1v1': [1, 2, 0, 0],
      '1v2': [1, 2, 2, 0],
      '2v2': [1, 1, 2, 2],
      '1v3': [1, 2, 2, 2],
    };
    const teams = pattern[preset];
    targets.forEach((s, i) => {
      onSetSeatTeam(s.seatIndex, teams[i] ?? 2);
    });
  };

  const activeTeamSummary = useMemo(() => {
    const occupied = availableSeats.filter((s) => s.occupied);
    if (occupied.length < 2) return 'FFA';
    const counts = new Map<number, number>();
    let hasTeam = false;
    for (const s of occupied) {
      const t = s.teamId ?? 0;
      if (t > 0) {
        hasTeam = true;
        counts.set(t, (counts.get(t) ?? 0) + 1);
      } else {
        counts.set(100 + s.seatIndex, 1);
      }
    }
    if (!hasTeam) return 'FFA';
    return Array.from(counts.values())
      .sort((a, b) => a - b)
      .join('v');
  }, [availableSeats]);

  const cycleSeatTeam = (seat: SPASeatSnapshot) => {
    if (!onSetSeatTeam || !canManageSeats || !allowTeams) return;
    const cur = seat.teamId ?? 0;
    const next =
      teamFormat === 'teams_only'
        ? cur <= 0 || cur >= 4
          ? 1
          : cur + 1
        : cur >= 4
        ? 0
        : cur + 1;
    onSetSeatTeam(seat.seatIndex, next);
  };

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="cyan"
      contentClassName="p-3 gap-2.5"
    >
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-text-secondary)]">
            Command Roster
          </span>
          {allowTeams && (
            <span className="h-4 px-1.5 inline-flex items-center bg-[var(--spa-surface-well)] border border-[var(--spa-border-cyan)] font-mono text-[9px] font-bold uppercase text-[var(--spa-cyan)]">
              {activeTeamSummary}
            </span>
          )}
        </div>
        <span className="text-[10px] font-mono text-[var(--spa-text-secondary)] spa-tabular">
          <strong className="text-[var(--spa-cyan)]">{readyCount}</strong> / {availableSeats.length} Ready
        </span>
      </div>

      {/* Co-op & Team Matchup Preset Strip */}
      {allowTeams && onSetSeatTeam && canManageSeats && availableSeats.length >= 2 && (
        <div className="flex flex-wrap items-center justify-between gap-1.5 border-y border-[var(--spa-border-dim)] py-1.5">
          <span className="text-[9px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)]">
            Teams / Co-op
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ['ffa', 'FFA', teamFormat !== 'teams_only' && availableSeats.length >= 2],
                ['1v1', '1v1', availableSeats.length >= 2],
                ['1v2', '1v2', availableSeats.length >= 3],
                ['2v2', '2v2', availableSeats.length >= 4],
                ['1v3', '1v3', availableSeats.length >= 4],
              ] as const
            )
              .filter(([, , show]) => show)
              .map(([preset, label]) => {
                const isActive = activeTeamSummary.toLowerCase() === label.toLowerCase();
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => applyTeamPreset(preset)}
                    className={`h-5 px-1.5 font-mono text-[9px] font-bold uppercase border spa-snap cursor-pointer ${
                      isActive
                        ? 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#05070d]'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-cyan)] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {/* Fixed-Geometry Seat Strip */}
      {availableSeats.length === 0 ? (
        <div className="h-24 spa-chamfer-sm spa-surface-well border-dashed flex items-center justify-center text-[11px] font-mono text-[var(--spa-text-muted)]">
          Waiting for map seat anchors...
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {availableSeats.map((seat) => {
            const idx = seat.seatIndex;
            const color = seatColors[idx] ?? '#00e5ff';
            const isMe =
              seat.occupied &&
              seat.kind === SeatKind.Human &&
              seat.playerId === playerId;
            const isOtherHuman =
              seat.occupied &&
              seat.kind === SeatKind.Human &&
              seat.playerId !== playerId;
            const editable = canEditSlot(seat);
            const isUnassignedAI =
              seat.kind === SeatKind.AI && seat.aiCommanderId <= 0;
            const isFilled =
              seat.kind !== SeatKind.Closed && seat.occupied && !isUnassignedAI;

            if (!isFilled) {
              const isClosed = seat.kind === SeatKind.Closed;
              const isOpenHuman = seat.kind === SeatKind.Human && !seat.occupied;
              // Non-host guests claim an open human seat directly on click.
              // Room managers (Host / All-Bot lobby) open the Soldier picker so they can assign
              // a 4th AI for fully spectated matches, with a 1-click "Take Seat" option on hover or in the modal.
              const directJoinOnClick = !mySeat && isOpenHuman && !canManageSeats;
              const canTakeSeatAsHost = !mySeat && canManageSeats;
              const clickable = directJoinOnClick || editable;
              const isPvP = matchMode === 'pvp';

              return (
                <div
                  key={idx}
                  className="group/empty relative w-full aspect-[2/3]"
                >
                  <button
                    type="button"
                    disabled={!clickable}
                    aria-label={
                      directJoinOnClick
                        ? `Join open seat S${idx + 1}`
                        : isClosed
                        ? `Closed seat S${idx + 1} — click to assign Bot`
                        : `Assign Soldier or Bot to seat S${idx + 1}`
                    }
                    onClick={() => {
                      if (directJoinOnClick) {
                        onJoinSeat(idx);
                      } else if (editable) {
                        setPickerSeatIndex(idx);
                      }
                    }}
                    className={`relative w-full h-full overflow-hidden spa-chamfer-sm bg-[rgba(4,7,13,0.75)] border border-dashed flex flex-col items-center justify-center gap-1 spa-snap cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
                      isClosed
                        ? 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-secondary)]'
                        : isPvP && isOpenHuman
                        ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]/80 hover:border-[var(--spa-emerald)] hover:text-[var(--spa-emerald)] hover:bg-[var(--spa-emerald-dim)]'
                        : 'border-[var(--spa-border-cyan)] text-[var(--spa-text-muted)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-cyan)] hover:bg-[var(--spa-cyan-dim)]'
                    }`}
                  >
                    {isClosed ? <Lock className="size-4" /> : <Plus className="size-5" />}
                    {isPvP && (
                      <span className="text-[8px] font-mono uppercase tracking-wider">
                        {isClosed ? 'Closed' : directJoinOnClick ? 'Join' : 'Open'}
                      </span>
                    )}
                    <span
                      className="pointer-events-none absolute bottom-1 right-1 px-1 py-0.5 text-[8px] font-mono font-extrabold leading-none text-[#05070d] opacity-70"
                      style={{ backgroundColor: color }}
                    >
                      S{idx + 1}
                    </span>
                  </button>

                  {canTakeSeatAsHost && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label={`Take seat S${idx + 1} as Human`}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (isClosed) {
                                onConfigureSeat(idx, SeatKind.Human, '', 0, 0);
                              }
                              onJoinSeat(idx);
                            }}
                            className="absolute top-1 right-1 z-20 size-5 flex items-center justify-center bg-[#05070d]/90 border border-[var(--spa-border-dim)] hover:border-[var(--spa-emerald)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-emerald)] opacity-0 group-hover/empty:opacity-100 focus-visible:opacity-100 spa-snap cursor-pointer"
                          />
                        }
                      >
                        <User className="size-3" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Take seat S{idx + 1}
                      </TooltipContent>
                    </Tooltip>
                  )}

                  {canManageSeats && isPvP && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label={
                              isClosed
                                ? `Open seat S${idx + 1} for players`
                                : `Close seat S${idx + 1}`
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              onConfigureSeat(
                                idx,
                                isClosed ? SeatKind.Human : SeatKind.Closed,
                                '',
                                0,
                                0
                              );
                            }}
                            className="absolute top-1 left-1 z-20 size-5 flex items-center justify-center bg-[#05070d]/90 border border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] opacity-0 group-hover/empty:opacity-100 focus-visible:opacity-100 spa-snap cursor-pointer"
                          />
                        }
                      >
                        {isClosed ? <Unlock className="size-3" /> : <Lock className="size-3" />}
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        {isClosed ? 'Open slot for players' : 'Close slot'}
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
              );
            }

            const assignedCmd =
              seat.aiCommanderId > 0
                ? commanderById.get(seat.aiCommanderId) || null
                : null;
            const assignedChar =
              (seat.characterId > 0 ? characterById.get(seat.characterId) : null) ||
              (assignedCmd
                ? matchCharacterForCommander(assignedCmd, narrativeCharacters)
                : null);

            // Resolve Fleet Commander PilotProfile for BOTH Human seats (active loadout flagshipPilotId)
            // and AI seats (aiCommanderId / flagshipPilotId) so Human & AI seats share identical 2:3 card geometry.
            let effectiveFlagshipPilotId = 0;
            if (seat.kind === SeatKind.Human && seat.occupied) {
              if (isMe && myActiveFlagshipPilotId !== undefined) {
                if (myActiveFlagshipPilotId > 0) {
                  effectiveFlagshipPilotId = myActiveFlagshipPilotId;
                } else if (
                  mySelectedLoadoutSlot !== undefined &&
                  mySelectedLoadoutSlot !== seat.loadoutSlot
                ) {
                  effectiveFlagshipPilotId = 0;
                } else {
                  effectiveFlagshipPilotId = seat.flagshipPilotId ?? 0;
                }
              } else {
                effectiveFlagshipPilotId = seat.flagshipPilotId ?? 0;
              }
            } else if (seat.kind === SeatKind.AI && seat.occupied) {
              effectiveFlagshipPilotId = seat.aiCommanderId > 0 ? seat.aiCommanderId : seat.flagshipPilotId ?? 0;
            }
            const fleetCommanderPilot =
              effectiveFlagshipPilotId > 0
                ? pilotLookups.pilotsById.get(effectiveFlagshipPilotId) ?? null
                : null;
            const fleetCommanderRank = fleetCommanderPilot
              ? pilotLookups.ranksBySlug.get(fleetCommanderPilot.rankSlug)
              : undefined;
            const fleetCommanderFaction = fleetCommanderPilot
              ? pilotLookups.factionsByKey.get(fleetCommanderPilot.factionSlug)
              : undefined;

            const portraitUrl = getCommanderPortraitUrl(assignedCmd, assignedChar);
            const portraitFraming = getCommanderPortraitFraming(assignedCmd, assignedChar);

            const displayName = fleetCommanderPilot
              ? fleetCommanderPilot.name
              : assignedCmd
              ? `${assignedCmd.rankAbbr ? `${assignedCmd.rankAbbr} ` : ''}${assignedCmd.name}`
              : assignedChar
              ? assignedChar.name
              : seat.username || `Seat ${idx + 1}`;
            const monogram = (
              fleetCommanderPilot?.name.split(/\s+/).slice(-1)[0] ||
              assignedCmd?.name.split(/\s+/).slice(-1)[0] ||
              assignedChar?.name.split(/\s+/).slice(-1)[0] ||
              seat.username ||
              `S${idx + 1}`
            )
              .slice(0, 2)
              .toUpperCase();

            const tooltipSubtitle = assignedCmd
              ? [
                  assignedCmd.navyName || 'Independent Fleet',
                  assignedCmd.nationName,
                  assignedCmd.planetName,
                ]
                  .filter(Boolean)
                  .join(' · ')
              : assignedChar
              ? `${assignedChar.frameStyle.toUpperCase()} · Narrative Cast`
              : isMe
              ? isHost
                ? 'Host Player · Click to pick a Soldier'
                : 'Player Seat · Click to pick a Soldier'
              : 'Human Commander';

            const tooltipAccent = assignedCmd?.navyAccentColor || color;
            const stripColor =
              fleetCommanderPilot?.cardFrameColor ||
              fleetCommanderRank?.accentColor ||
              assignedCmd?.navyAccentColor ||
              color;
            const canSwitchHostHere =
              canManageSeats && !isMe && !isOtherHuman && seat.kind === SeatKind.AI;
            const topActionOffsetClass = fleetCommanderPilot ? 'top-[27px]' : 'top-1';

            return (
              <Tooltip key={idx}>
                <TooltipTrigger
                  render={
                    <div
                      role={editable ? 'button' : undefined}
                      tabIndex={editable ? 0 : undefined}
                      aria-label={
                        editable
                          ? `Swap Soldier in seat S${idx + 1} (${displayName})`
                          : `Seat S${idx + 1}: ${displayName}`
                      }
                      onClick={() => {
                        if (editable) setPickerSeatIndex(idx);
                      }}
                      onKeyDown={(e) => {
                        if (e.target !== e.currentTarget) return;
                        if (editable && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setPickerSeatIndex(idx);
                        }
                      }}
                      className={`group/seat relative w-full aspect-[2/3] overflow-hidden spa-chamfer-sm spa-surface-well border spa-snap ${
                        seat.isReady
                          ? 'border-[var(--spa-emerald)] shadow-[inset_0_0_16px_rgba(16,232,152,0.24)]'
                          : 'border-[var(--spa-border-bright)]'
                      } ${
                        editable
                          ? 'cursor-pointer hover:border-[var(--spa-cyan)] hover:brightness-110'
                          : ''
                      }`}
                    />
                  }
                >
                  {/* Localized 3px left-edge seat/faction color strip ONLY */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-[3px] z-20"
                    style={{ backgroundColor: stripColor }}
                  />

                  {/* Full-Bleed Fleet Commander 2:3 Pilot Card Thumbnail (Human & AI), Portrait, or Monogram Fallback */}
                  {fleetCommanderPilot ? (
                    <PilotCardThumbnail
                      pilot={fleetCommanderPilot}
                      rank={fleetCommanderRank}
                      faction={fleetCommanderFaction}
                      chamfered={false}
                      framePaddingPx={2}
                      className="w-full h-full"
                    />
                  ) : portraitUrl && !brokenPortraitUrls[portraitUrl] ? (
                    <img
                      src={portraitUrl}
                      alt={displayName}
                      onError={() => markPortraitBroken(portraitUrl)}
                      style={buildSpriteTransformStyle(portraitFraming)}
                      className="w-full h-full object-cover object-top"
                      draggable={false}
                    />
                  ) : (
                    <div
                      className="w-full h-full flex items-center justify-center font-display text-lg font-extrabold uppercase bg-[#081020]"
                      style={{ color }}
                    >
                      {monogram}
                    </div>
                  )}

                  {/* Top-Left: Clear Seat / Kick Human (X) — Hover / Focus Revealed */}
                  {(editable || (canManageSeats && isOtherHuman)) && (
                    <button
                      type="button"
                      aria-label={
                        isMe
                          ? `Leave seat S${idx + 1}`
                          : isOtherHuman
                          ? `Remove ${seat.username} from seat S${idx + 1}`
                          : `Clear seat S${idx + 1} (${displayName})`
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClearSeat(seat, isMe);
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                      }}
                      className={`absolute ${topActionOffsetClass} left-1.5 z-30 size-5 flex items-center justify-center bg-[#05070d]/90 border border-[var(--spa-border-dim)] hover:bg-[var(--spa-danger)] hover:border-[var(--spa-danger)] text-[var(--spa-text-secondary)] hover:text-white opacity-0 group-hover/seat:opacity-100 focus-visible:opacity-100 spa-snap cursor-pointer`}
                    >
                      <X className="size-3" />
                    </button>
                  )}

                  {/* Top-Right: Host / You / AI Switch Badge (native title avoids overlapping nested Tooltip popups) */}
                  {isMe && isHost ? (
                    <span
                      aria-label="Host (You)"
                      title="Host (You)"
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute ${topActionOffsetClass} right-1 z-30 size-5 flex items-center justify-center bg-[var(--spa-amber)] text-[#05070d]`}
                    >
                      <Star className="size-3" fill="currentColor" />
                    </span>
                  ) : isMe ? (
                    <span
                      aria-label="You"
                      title="You"
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute ${topActionOffsetClass} right-1 z-30 size-5 flex items-center justify-center bg-[var(--spa-cyan)] text-[#05070d]`}
                    >
                      <User className="size-3" />
                    </span>
                  ) : isOtherHuman && seat.seatIndex === hostSeatIndex ? (
                    <span
                      aria-label="Room Host"
                      title="Room Host"
                      onClick={(e) => e.stopPropagation()}
                      className={`absolute ${topActionOffsetClass} right-1 z-30 size-5 flex items-center justify-center bg-[var(--spa-amber)]/85 text-[#05070d]`}
                    >
                      <Star className="size-3" fill="currentColor" />
                    </span>
                  ) : canSwitchHostHere ? (
                    <button
                      type="button"
                      aria-label={`Switch Host to ${displayName} in seat S${idx + 1}`}
                      title="Switch Host to this Soldier"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleSwitchHostToSeat(seat);
                      }}
                      onKeyDown={(e) => {
                        e.stopPropagation();
                      }}
                      className={`absolute ${topActionOffsetClass} right-1 z-30 size-5 flex items-center justify-center bg-[#05070d]/90 border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-amber-hot)] hover:border-[var(--spa-amber)] opacity-0 group-hover/seat:opacity-100 focus-visible:opacity-100 spa-snap cursor-pointer`}
                    >
                      <Star className="size-3" />
                    </button>
                  ) : null}

                  {/* Bottom-Left Ready Pip */}
                  <span
                    className={`pointer-events-none absolute bottom-1 left-1 z-20 px-1 py-0.5 text-[7px] font-mono font-extrabold uppercase leading-none border ${
                      seat.isReady
                        ? 'bg-emerald-500/85 border-emerald-300 text-[#04120c]'
                        : 'bg-amber-500/80 border-amber-300 text-[#120b02]'
                    }`}
                  >
                    {seat.isReady ? 'RDY' : 'WAIT'}
                  </span>

                  {/* Bottom-Center Team Badge (clickable for host to cycle FFA / T1..T4) */}
                  {allowTeams && (() => {
                    const tid = seat.teamId ?? 0;
                    const st = TEAM_STYLES[tid] ?? TEAM_STYLES[0];
                    if (canManageSeats && onSetSeatTeam) {
                      return (
                        <button
                          type="button"
                          title={`Seat S${idx + 1} Team: ${st.label} — click to cycle team`}
                          aria-label={`Change team for seat S${idx + 1} (currently ${st.label})`}
                          onClick={(e) => {
                            e.stopPropagation();
                            cycleSeatTeam(seat);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          style={{
                            backgroundColor: st.bg,
                            borderColor: st.border,
                            color: st.text,
                          }}
                          className="absolute bottom-1 left-1/2 -translate-x-1/2 z-30 px-1.5 py-0.5 text-[8px] font-mono font-extrabold uppercase leading-none border hover:brightness-125 cursor-pointer spa-snap"
                        >
                          {st.label}
                        </button>
                      );
                    }
                    return tid > 0 ? (
                      <span
                        style={{
                          backgroundColor: st.bg,
                          borderColor: st.border,
                          color: st.text,
                        }}
                        className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 z-20 px-1.5 py-0.5 text-[8px] font-mono font-extrabold uppercase leading-none border"
                      >
                        {st.label}
                      </span>
                    ) : null;
                  })()}

                  {/* Bottom Seat Index Pip */}
                  <span
                    className="pointer-events-none absolute bottom-1 right-1 z-20 px-1 py-0.5 text-[8px] font-mono font-extrabold leading-none text-[#05070d]"
                    style={{ backgroundColor: color }}
                  >
                    S{idx + 1}
                  </span>
                </TooltipTrigger>

                <TooltipContent side="top" className="w-64 p-2.5 font-mono text-[10px]">
                  {fleetCommanderPilot ? (
                    <FleetCommanderTooltipBody
                      pilot={fleetCommanderPilot}
                      rank={fleetCommanderRank}
                      faction={fleetCommanderFaction}
                      stockFlagship={stockFlagship}
                      footer={
                        <>
                          {seat.kind === SeatKind.AI
                            ? `Seat S${idx + 1} · AI Fleet Commander`
                            : isMe
                            ? `Seat S${idx + 1} · ${isHost ? 'Host' : 'You'} (${seat.username})`
                            : isOtherHuman && seat.seatIndex === hostSeatIndex
                            ? `Seat S${idx + 1} · Host (${seat.username})`
                            : `Seat S${idx + 1} · ${seat.username}`}
                        </>
                      }
                    />
                  ) : (
                    <SoldierTelemetryTooltipBody
                      displayName={displayName}
                      callsign={assignedCmd?.callsign}
                      subtitle={tooltipSubtitle}
                      accentColor={tooltipAccent}
                      bio={assignedCmd?.bio}
                      commander={assignedCmd}
                      footerFallback={
                        isMe
                          ? `Seat S${idx + 1} · ${isHost ? 'Host' : 'You'} (${seat.username})`
                          : isOtherHuman && seat.seatIndex === hostSeatIndex
                          ? `Seat S${idx + 1} · Host (${seat.username})`
                          : `Seat S${idx + 1} · ${seat.username}`
                      }
                    />
                  )}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      )}

      <SoldierSelectModal
        open={pickerSeatIndex !== null}
        onClose={() => setPickerSeatIndex(null)}
        pickerSeat={pickerSeat}
        pickerIsMyHumanSeat={pickerIsMyHumanSeat}
        pickerCandidates={pickerCandidates}
        availableSeats={availableSeats}
        mySeat={mySeat}
        playerId={playerId}
        isHost={isHost}
        canManageSeats={canManageSeats}
        matchMode={matchMode}
        seatColors={seatColors}
        stockFlagship={stockFlagship}
        brokenPortraitUrls={brokenPortraitUrls}
        onMarkPortraitBroken={markPortraitBroken}
        onAssign={handleAssignFromModal}
        onJoinSeat={onJoinSeat}
        onConfigureSeat={onConfigureSeat}
      />
    </TacticalFrame>
  );
});
ArenaSeatRosterCard.displayName = 'ArenaSeatRosterCard';
