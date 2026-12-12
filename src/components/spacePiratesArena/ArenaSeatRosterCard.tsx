// src/components/spacePiratesArena/ArenaSeatRosterCard.tsx
// Minimal fixed-geometry Seat Strip & Soldier Select Modal (<Dialog>) for ArenaLobbyView.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Star, X } from 'lucide-react';
import { ARENA_SEAT_COLORS } from '../../config/arenaSeats';
import {
  AIDifficulty,
  SPASeatSnapshot,
  SeatKind,
} from '../../parsers/spacePiratesArenaCodec';
import type { NarrativeCharacter } from '../../services/campaignService';
import type { LoreAISnapshot, SPAAICommander } from '../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface ArenaSeatRosterCardProps {
  playerId: number;
  loreAI: LoreAISnapshot | null;
  mapSeats: SPASeatSnapshot[];
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  canManageSeats: boolean;
  onJoinSeat: (seatIndex: number) => void;
  onLeaveSeat: () => void;
  onConfigureSeat: (
    seatIndex: number,
    kind: SeatKind,
    difficulty?: AIDifficulty,
    presetKey?: string,
    aiCommanderId?: number,
    characterId?: number
  ) => void;
}

export interface RosterCharacterOption {
  key: string;
  displayName: string;
  shortName: string;
  subtitle: string;
  bio: string;
  accentColor: string;
  portraitUrl: string;
  characterId: number;
  commanderId: number;
  commander: SPAAICommander | null;
}

export function getCharacterPortraitUrl(
  ch: NarrativeCharacter | null | undefined
): string {
  if (!ch) return '';
  const neutral = ch.expressions?.find(
    (e) => e.expressionTag.toLowerCase() === 'neutral' && e.spritePath
  );
  if (neutral?.spritePath) return resolveNarrativeMediaUrl(neutral.spritePath);
  const first = ch.expressions?.find((e) => Boolean(e.spritePath));
  if (first?.spritePath) return resolveNarrativeMediaUrl(first.spritePath);
  if (ch.portraitBasePath) {
    return resolveNarrativeMediaUrl(
      `${ch.portraitBasePath.replace(/\/+$/, '')}/neutral.svg`
    );
  }
  return '';
}

export function getCommanderPortraitUrl(
  cmd: SPAAICommander | null | undefined,
  matchedChar?: NarrativeCharacter | null
): string {
  if (cmd?.portraitPath?.trim()) {
    return resolveNarrativeMediaUrl(cmd.portraitPath);
  }
  return getCharacterPortraitUrl(matchedChar);
}

export function matchCharacterForCommander(
  cmd: SPAAICommander,
  characters: NarrativeCharacter[]
): NarrativeCharacter | null {
  const norm = cmd.name.trim().toLowerCase();
  const slug = norm.replace(/\s+/g, '_');
  const bySlug = characters.find((c) => c.slug.toLowerCase() === slug);
  if (bySlug) return bySlug;
  return characters.find((c) => c.name.toLowerCase().includes(norm)) || null;
}

interface SoldierTelemetryTooltipBodyProps {
  displayName: string;
  callsign?: string;
  subtitle: string;
  accentColor: string;
  bio?: string;
  commander: SPAAICommander | null;
  footerFallback?: string;
}

const SoldierTelemetryTooltipBody: React.FC<SoldierTelemetryTooltipBodyProps> = ({
  displayName,
  callsign,
  subtitle,
  accentColor,
  bio,
  commander,
  footerFallback = 'Host Soldier persona',
}) => {
  const squadCount = commander
    ? (commander.squads || []).filter((s) => s.units.length >= 2).length
    : 0;
  const prof = commander?.deployProfile;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-display text-xs font-bold uppercase text-white truncate">
          {displayName}
        </span>
        {callsign && (
          <span className="text-[9px] text-amber-300 shrink-0">
            &ldquo;{callsign}&rdquo;
          </span>
        )}
      </div>
      <div className="text-[9px] uppercase font-semibold" style={{ color: accentColor }}>
        {subtitle}
      </div>
      {bio && (
        <p className="text-[10px] font-sans text-slate-300 leading-snug line-clamp-3">
          {bio}
        </p>
      )}
      {prof ? (
        <div className="pt-1 mt-0.5 border-t border-white/10 flex items-center justify-between text-[9px] text-slate-400">
          <span>
            {squadCount} Squads · {prof.minHarvesters}–{prof.maxHarvesters} Harv
          </span>
          <span className="text-cyan-300 uppercase">{prof.openingDoctrine}</span>
        </div>
      ) : (
        <div className="pt-1 mt-0.5 border-t border-white/10 text-[9px] text-cyan-300">
          {footerFallback}
        </div>
      )}
    </div>
  );
};

export const ArenaSeatRosterCard: React.FC<ArenaSeatRosterCardProps> = React.memo(({
  playerId,
  loreAI,
  mapSeats,
  mySeat,
  isHost,
  canManageSeats,
  onJoinSeat,
  onLeaveSeat,
  onConfigureSeat,
}) => {
  const [pickerSeatIndex, setPickerSeatIndex] = useState<number | null>(null);
  const [brokenPortraitUrls, setBrokenPortraitUrls] = useState<Record<string, true>>({});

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

  const aiRosterOptions = useMemo<RosterCharacterOption[]>(() => {
    return enabledCommanders.map((cmd) => {
      const matchedChar = matchCharacterForCommander(cmd, narrativeCharacters);
      const displayName = `${cmd.rankAbbr ? `${cmd.rankAbbr} ` : ''}${cmd.name}`;
      return {
        key: `cmd-${cmd.commanderId}`,
        displayName,
        shortName: cmd.name.split(/\s+/).slice(-1)[0] || cmd.name,
        subtitle: [cmd.navyName || 'Independent Fleet', cmd.nationName, cmd.planetName]
          .filter(Boolean)
          .join(' · '),
        bio: cmd.bio || '',
        accentColor: cmd.navyAccentColor || '#38bdf8',
        portraitUrl: getCommanderPortraitUrl(cmd, matchedChar),
        characterId: matchedChar?.id ?? 0,
        commanderId: cmd.commanderId,
        commander: cmd,
      };
    });
  }, [enabledCommanders, narrativeCharacters]);

  // Unified roster: narrative-only cast (Host-selectable) + all enabled AI Commanders
  const rosterOptions = useMemo<RosterCharacterOption[]>(() => {
    const out: RosterCharacterOption[] = [];

    for (const ch of narrativeCharacters) {
      const matchedCmd = enabledCommanders.find(
        (cmd) => matchCharacterForCommander(cmd, [ch]) !== null
      );
      if (!matchedCmd) {
        out.push({
          key: `char-${ch.id}`,
          displayName: ch.name,
          shortName: ch.name.split(/\s+/).slice(-1)[0] || ch.name,
          subtitle: `${ch.frameStyle.toUpperCase()} · Narrative Cast`,
          bio: 'Selectable as your Host Soldier for live match dialogue & comms.',
          accentColor: '#22d3ee',
          portraitUrl: getCharacterPortraitUrl(ch),
          characterId: ch.id,
          commanderId: 0,
          commander: null,
        });
      }
    }

    for (const opt of aiRosterOptions) {
      out.push(opt);
    }

    return out;
  }, [narrativeCharacters, enabledCommanders, aiRosterOptions]);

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
        undefined,
        '',
        opt.commanderId,
        opt.characterId
      );
    } else {
      if (!canManageSeats || opt.commanderId <= 0) return;
      onConfigureSeat(
        pickerSeat.seatIndex,
        SeatKind.AI,
        undefined,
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
    onConfigureSeat(targetIdx, SeatKind.Human, undefined, '', 0, 0);

    // 2. Atomically vacate old Host seat -> AI (if commander) or Closed (if narrative-only)
    if (mySeat && mySeat.seatIndex !== targetIdx) {
      if (mySeat.aiCommanderId > 0) {
        onConfigureSeat(
          mySeat.seatIndex,
          SeatKind.AI,
          undefined,
          '',
          mySeat.aiCommanderId,
          mySeat.characterId
        );
      } else {
        onConfigureSeat(mySeat.seatIndex, SeatKind.Closed, undefined, '', 0, 0);
      }
    }

    // 3. Join the target seat as Host
    onJoinSeat(targetIdx);

    // 4. Restore the target seat's Soldier persona on our newly claimed Human seat
    if (targetCmdId > 0 || targetCharId > 0) {
      onConfigureSeat(
        targetIdx,
        SeatKind.Human,
        undefined,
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
    onConfigureSeat(seat.seatIndex, SeatKind.Closed, undefined, '', 0, 0);
  };

  const readyCount = availableSeats.filter(
    (s) => s.occupied && (s.kind !== SeatKind.AI || s.aiCommanderId > 0)
  ).length;

  return (
    <section className="p-3 rounded-none bg-[#070c18]/92 border border-white/[0.1] flex flex-col gap-2.5">
      {/* Compact Header */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-slate-400">
          Command Roster
        </span>
        <span className="text-[10px] font-mono text-slate-400 tabular-nums">
          <strong className="text-cyan-300">{readyCount}</strong> / {availableSeats.length} Ready
        </span>
      </div>

      {/* Fixed-Geometry Seat Strip */}
      {availableSeats.length === 0 ? (
        <div className="h-24 rounded-none bg-[#040814]/80 border border-dashed border-white/10 flex items-center justify-center text-[11px] font-mono text-slate-500">
          Waiting for map seat anchors...
        </div>
      ) : (
        <div className="grid grid-cols-4 gap-2">
          {availableSeats.map((seat) => {
            const idx = seat.seatIndex;
            const color = ARENA_SEAT_COLORS[idx] ?? '#22d3ee';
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
              const canClaimAsGuest =
                !canManageSeats &&
                !mySeat &&
                seat.kind === SeatKind.Human &&
                !seat.occupied;
              const clickable = editable || canClaimAsGuest;

              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!clickable}
                  aria-label={
                    canClaimAsGuest
                      ? `Join open seat S${idx + 1}`
                      : `Assign Soldier to seat S${idx + 1}`
                  }
                  onClick={() => {
                    if (canClaimAsGuest) {
                      onJoinSeat(idx);
                    } else if (editable) {
                      setPickerSeatIndex(idx);
                    }
                  }}
                  className="relative w-full aspect-[4/5] overflow-hidden rounded-none bg-[#040814]/60 border border-dashed border-white/15 flex items-center justify-center text-slate-600 hover:border-cyan-400/75 hover:text-cyan-300 hover:bg-cyan-500/10 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                >
                  <Plus className="size-5" />
                </button>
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
            const portraitUrl = getCommanderPortraitUrl(assignedCmd, assignedChar);

            const displayName = assignedCmd
              ? `${assignedCmd.rankAbbr ? `${assignedCmd.rankAbbr} ` : ''}${assignedCmd.name}`
              : assignedChar
              ? assignedChar.name
              : seat.username || `Seat ${idx + 1}`;
            const monogram = (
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
            const canSwitchHostHere =
              canManageSeats && !isMe && !isOtherHuman && seat.kind === SeatKind.AI;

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
                        if (editable && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          setPickerSeatIndex(idx);
                        }
                      }}
                      className={`group/seat relative w-full aspect-[4/5] overflow-hidden rounded-none bg-[#040814] border-2 transition ${
                        editable ? 'cursor-pointer hover:brightness-110' : ''
                      }`}
                      style={{
                        borderColor: color,
                        boxShadow: `0 0 12px ${color}2a`,
                      }}
                    />
                  }
                >
                  {/* Full-Bleed Portrait or Monogram Fallback */}
                  {portraitUrl && !brokenPortraitUrls[portraitUrl] ? (
                    <img
                      src={portraitUrl}
                      alt={displayName}
                      onError={() => markPortraitBroken(portraitUrl)}
                      className="w-full h-full object-cover object-top transition-transform duration-150 group-hover/seat:scale-105"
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

                  {/* Top-Left: Clear Seat (X) — Hover / Focus Revealed */}
                  {editable && (
                    <button
                      type="button"
                      aria-label={
                        isMe
                          ? `Leave seat S${idx + 1}`
                          : `Clear seat S${idx + 1} (${displayName})`
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        handleClearSeat(seat, isMe);
                      }}
                      className="absolute top-1 left-1 z-10 size-5 rounded-none flex items-center justify-center bg-slate-950/85 border border-white/15 hover:bg-rose-500/90 hover:border-rose-400 text-slate-300 hover:text-white opacity-0 group-hover/seat:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  )}

                  {/* Top-Right: Host / AI Toggle (Star) */}
                  {isMe ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <span
                            aria-label="Host (You)"
                            onClick={(e) => e.stopPropagation()}
                            className="absolute top-1 right-1 z-10 size-5 rounded-none flex items-center justify-center bg-amber-400 text-slate-950 shadow-sm"
                          />
                        }
                      >
                        <Star className="size-3" fill="currentColor" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Host (You)
                      </TooltipContent>
                    </Tooltip>
                  ) : canSwitchHostHere ? (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            aria-label={`Switch Host to ${displayName} in seat S${idx + 1}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSwitchHostToSeat(seat);
                            }}
                            className="absolute top-1 right-1 z-10 size-5 rounded-none flex items-center justify-center bg-slate-950/85 border border-white/15 text-slate-300 hover:text-amber-300 hover:border-amber-400/60 opacity-0 group-hover/seat:opacity-100 focus-visible:opacity-100 transition-all cursor-pointer"
                          />
                        }
                      >
                        <Star className="size-3" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Switch Host to this Soldier
                      </TooltipContent>
                    </Tooltip>
                  ) : null}
                </TooltipTrigger>

                <TooltipContent side="top" className="w-60 p-2.5 font-mono text-[10px]">
                  <SoldierTelemetryTooltipBody
                    displayName={displayName}
                    callsign={assignedCmd?.callsign}
                    subtitle={tooltipSubtitle}
                    accentColor={tooltipAccent}
                    bio={assignedCmd?.bio}
                    commander={assignedCmd}
                    footerFallback={
                      isMe
                        ? `Seat S${idx + 1} · Host (${seat.username})`
                        : `Seat S${idx + 1} · ${seat.username}`
                    }
                  />
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      )}

      {/* Soldier Select Modal (<Dialog>) */}
      <Dialog
        open={pickerSeatIndex !== null}
        onOpenChange={(open) => {
          if (!open) setPickerSeatIndex(null);
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="sm:max-w-xl border-cyan-400/50 bg-[#070c18] p-0 gap-0 overflow-hidden"
        >
          <DialogHeader className="px-4 py-3 bg-[#040814]/95 border-b border-white/[0.08]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {pickerSeat && (
                  <Badge
                    variant="default"
                    className="h-5 px-2 py-0 text-[10px] font-mono font-extrabold text-slate-950 border-0 shrink-0"
                    style={{
                      backgroundColor:
                        ARENA_SEAT_COLORS[pickerSeat.seatIndex] ?? '#22d3ee',
                    }}
                  >
                    S{pickerSeat.seatIndex + 1}
                    {pickerIsMyHumanSeat ? ' · HOST' : ' · BOT'}
                  </Badge>
                )}
                <div className="min-w-0">
                  <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-white leading-tight">
                    Select Soldier
                  </DialogTitle>
                  <DialogDescription className="text-[10px] font-mono text-slate-400 truncate">
                    {pickerIsMyHumanSeat
                      ? 'Choose any Commander or Narrative Cast persona for your seat'
                      : 'AI Bot seats require an enabled Lore AI Commander'}
                  </DialogDescription>
                </div>
              </div>

              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => setPickerSeatIndex(null)}
                className="bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-200 font-mono text-[10px] font-bold uppercase cursor-pointer shrink-0"
              >
                Done
              </Button>
            </div>
          </DialogHeader>

          {pickerSeatIndex !== null && (
            pickerCandidates.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs font-mono text-slate-400">
                No enabled Soldiers found. Seed or enable commanders in Admin &rarr; Canon Lore
                &amp; AI.
              </div>
            ) : (
              <ScrollArea className="max-h-[58vh]">
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 p-3">
                  {pickerCandidates.map((opt) => {
                  const claimingSeats = availableSeats.filter((s) => {
                    if (s.kind === SeatKind.Closed) return false;
                    if (s.kind === SeatKind.Human && s.occupied) {
                      return (
                        (opt.characterId > 0 && s.characterId === opt.characterId) ||
                        (opt.commanderId > 0 && s.aiCommanderId === opt.commanderId)
                      );
                    }
                    if (s.kind === SeatKind.AI) {
                      return opt.commanderId > 0 && s.aiCommanderId === opt.commanderId;
                    }
                    return false;
                  });

                  const isCurrentForTarget =
                    pickerSeat !== null &&
                    claimingSeats.some((s) => s.seatIndex === pickerSeat.seatIndex);
                  const targetColor =
                    pickerSeat !== null
                      ? ARENA_SEAT_COLORS[pickerSeat.seatIndex] ?? '#22d3ee'
                      : '#22d3ee';

                  return (
                    <Tooltip key={opt.key}>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            onClick={() => handleAssignFromModal(opt)}
                            className={`group relative w-full aspect-[4/5] rounded-none overflow-hidden border bg-[#040814] text-left transition cursor-pointer ${
                              isCurrentForTarget
                                ? 'ring-1 ring-white/80'
                                : 'border-white/12 hover:border-cyan-300/80'
                            }`}
                            style={
                              isCurrentForTarget
                                ? {
                                    borderColor: targetColor,
                                    boxShadow: `0 0 14px ${targetColor}44`,
                                  }
                                : undefined
                            }
                          />
                        }
                      >
                        {opt.portraitUrl && !brokenPortraitUrls[opt.portraitUrl] ? (
                          <img
                            src={opt.portraitUrl}
                            alt={opt.displayName}
                            onError={() => markPortraitBroken(opt.portraitUrl)}
                            className="w-full h-full object-cover object-top transition-transform duration-150 group-hover:scale-105"
                            draggable={false}
                          />
                        ) : (
                          <div
                            className="w-full h-full flex items-center justify-center font-display text-sm font-extrabold uppercase bg-[#081020]"
                            style={{ color: opt.accentColor }}
                          >
                            {opt.shortName.slice(0, 2)}
                          </div>
                        )}

                        {/* Top-Left Claimed Seat Chips */}
                        {claimingSeats.length > 0 && (
                          <div className="absolute top-1 left-1 flex flex-wrap gap-0.5">
                            {claimingSeats.map((cs) => {
                              const csColor =
                                ARENA_SEAT_COLORS[cs.seatIndex] ?? '#22d3ee';
                              const csIsHost =
                                cs.kind === SeatKind.Human &&
                                cs.occupied &&
                                cs.playerId === playerId &&
                                isHost;
                              return (
                                <span
                                  key={cs.seatIndex}
                                  className="px-1 py-0.5 text-[8px] font-mono font-extrabold leading-none text-slate-950"
                                  style={{ backgroundColor: csColor }}
                                >
                                  {csIsHost ? 'H' : `S${cs.seatIndex + 1}`}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {/* Bottom Short-Name Plate */}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#03060d] via-[#03060d]/85 to-transparent px-1.5 pt-4 pb-1">
                          <div className="font-display text-[10px] font-bold uppercase tracking-wide text-white truncate leading-tight">
                            {opt.shortName}
                          </div>
                        </div>
                      </TooltipTrigger>

                      <TooltipContent side="top" className="w-60 p-2.5 font-mono text-[10px]">
                        <SoldierTelemetryTooltipBody
                          displayName={opt.displayName}
                          callsign={opt.commander?.callsign}
                          subtitle={opt.subtitle}
                          accentColor={opt.accentColor}
                          bio={opt.bio}
                          commander={opt.commander}
                        />
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
                </div>
              </ScrollArea>
            )
          )}
        </DialogContent>
      </Dialog>
    </section>
  );
});
ArenaSeatRosterCard.displayName = 'ArenaSeatRosterCard';
