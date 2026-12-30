// src/components/spacePiratesArena/ArenaDuelSeatCard.tsx
import React, { useMemo } from 'react';
import { Bot, Lock, Plus, Star, Unlock, User, X } from 'lucide-react';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import {
  AIDifficulty,
  SPASeatSnapshot,
  SeatKind,
} from '../../parsers/spacePiratesArenaCodec';
import type { PlayerPilotCatalogResponse } from '../../services/pilotFleetService';
import type { SPAConfigSnapshot, SPAGameMode } from '../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../utils/unitFormatting';
import { useSkinnedUnitThumbnail } from '../../renderer/webgl2/shipThumbnailBaker';
import { TacticalFrame, getUnitDisplayRotationDeg } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { PilotCardThumbnail } from '../common/PilotCardThumbnail';
import {
  BLUEPRINT_GRID_STYLE,
  computeUnitDps,
  resolveDronePilotProfile,
} from '../common/fleetDock/fleetDockUtils';
import type { DuelDraftSlot } from './ArenaDuelPickerCard';

export interface ArenaDuelSeatCardProps {
  playerId: number;
  matchMode?: 'pve' | 'pvp';
  hostSeatIndex?: number;
  config: SPAConfigSnapshot;
  activeGameMode: SPAGameMode;
  pilotCatalog: PlayerPilotCatalogResponse | null;
  mapSeats: SPASeatSnapshot[];
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  canManageSeats: boolean;
  editingSeatIndex: number;
  duelSlotsBySeat: Record<number, DuelDraftSlot[]>;
  onSelectEditSeat: (seatIndex: number) => void;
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
  onSetSeatTeam?: (seatIndex: number, teamId: number) => void;
}

const TEAM_STYLES: Record<number, { label: string; bg: string; border: string; text: string }> = {
  0: { label: 'FFA', bg: 'rgba(15,23,42,0.88)', border: 'rgba(148,163,184,0.45)', text: '#cbd5e1' },
  1: { label: 'T1', bg: 'rgba(6,182,212,0.28)', border: '#22d3ee', text: '#67e8f9' },
  2: { label: 'T2', bg: 'rgba(249,115,22,0.28)', border: '#fb923c', text: '#fed7aa' },
  3: { label: 'T3', bg: 'rgba(16,185,129,0.28)', border: '#34d399', text: '#a7f3d0' },
  4: { label: 'T4', bg: 'rgba(217,70,239,0.28)', border: '#e879f9', text: '#f5d0fe' },
};

const LeadShipStickerImg: React.FC<{
  unitClass: string;
  kitWireId?: number;
  alt: string;
  className: string;
}> = React.memo(({ unitClass, kitWireId, alt, className }) => {
  const skinned = useSkinnedUnitThumbnail(unitClass, kitWireId);
  const src = skinned || getUnitSpriteUrl(unitClass);
  const rotDeg = getUnitDisplayRotationDeg(unitClass);
  if (!src) return null;
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      style={{
        transform: `rotate(${rotDeg}deg)`,
        filter:
          'drop-shadow(0 0 1px rgba(248,250,252,0.95)) drop-shadow(0 0 3.5px rgba(56,189,248,0.88)) drop-shadow(0 2px 4px rgba(0,0,0,0.95))',
      }}
      className={className}
    />
  );
});
LeadShipStickerImg.displayName = 'LeadShipStickerImg';

export const ArenaDuelSeatCard: React.FC<ArenaDuelSeatCardProps> = React.memo(
  ({
    playerId,
    matchMode = 'pve',
    hostSeatIndex = -1,
    config,
    activeGameMode,
    pilotCatalog,
    mapSeats,
    mySeat,
    isHost,
    canManageSeats,
    editingSeatIndex,
    duelSlotsBySeat,
    onSelectEditSeat,
    onJoinSeat,
    onLeaveSeat,
    onConfigureSeat,
    onSetSeatTeam,
  }) => {
    const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
    const seatColors = useMemo(() => getSeatPaletteColors(seatColorPalette), [seatColorPalette]);
    const availableSeats = useMemo(
      () => mapSeats.filter((s) => Boolean(s) && s.anchorAvailable),
      [mapSeats]
    );

    const pilotsById = useMemo(
      () => new Map((pilotCatalog?.pilots ?? []).map((p) => [p.pilotId, p])),
      [pilotCatalog]
    );
    const ranksBySlug = useMemo(
      () => new Map((pilotCatalog?.ranks ?? []).map((r) => [r.rankSlug, r])),
      [pilotCatalog]
    );
    const factionsByKey = useMemo(
      () => new Map((pilotCatalog?.factions ?? []).map((f) => [f.nationKey, f])),
      [pilotCatalog]
    );

    const dronePilot = useMemo(
      () => resolveDronePilotProfile(pilotCatalog, config.ruleset.tuning?.dronePilotSlug),
      [pilotCatalog, config.ruleset.tuning?.dronePilotSlug]
    );

    const allowTeams =
      activeGameMode.rules.allowTeams !== false &&
      activeGameMode.rules.teamFormat !== 'ffa_only';
    const teamFormat = activeGameMode.rules.teamFormat || 'any';

    const defaultAiSlots: DuelDraftSlot[] = useMemo(
      () =>
        (activeGameMode.rules.pveEnemySlots ?? []).map((s) => ({
          unitClass: s.unitClass,
          pilotId: s.pilotId ?? 0,
        })),
      [activeGameMode.rules.pveEnemySlots]
    );

    const activeCount = availableSeats.filter(
      (s) => s.occupied && s.kind !== SeatKind.Closed
    ).length;

    const applyTeamPreset = (preset: 'ffa' | '1v1' | '1v2' | '2v2' | '1v3') => {
      if (!onSetSeatTeam || !canManageSeats || !allowTeams) return;
      const occupied = availableSeats.filter((s) => s.occupied && s.kind !== SeatKind.Closed);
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
      const occupied = availableSeats.filter((s) => s.occupied && s.kind !== SeatKind.Closed);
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

    const handleClearSeat = (seat: SPASeatSnapshot, isMe: boolean) => {
      if (isMe) {
        onLeaveSeat();
        return;
      }
      if (!canManageSeats) return;
      if (editingSeatIndex === seat.seatIndex) {
        onSelectEditSeat(-1);
      }
      if (matchMode === 'pvp' || (seat.occupied && seat.kind === SeatKind.Human)) {
        onConfigureSeat(seat.seatIndex, SeatKind.Human, undefined, '', 0, 0);
        return;
      }
      onConfigureSeat(seat.seatIndex, SeatKind.Closed, undefined, '', 0, 0);
    };

    return (
      <TacticalFrame
        variant="telemetry"
        chamfer="md"
        accent="cyan"
        contentClassName="p-3 gap-2.5"
      >
        {/* Compact Header (ArenaSeatRosterCard parity) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-text-secondary)]">
              Duel Roster
            </span>
            {allowTeams && (
              <span className="h-4 px-1.5 inline-flex items-center bg-[var(--spa-surface-well)] border border-[var(--spa-border-cyan)] font-mono text-[9px] font-bold uppercase text-[var(--spa-cyan)]">
                {activeTeamSummary}
              </span>
            )}
          </div>
          <span className="text-[10px] font-mono text-[var(--spa-text-secondary)] spa-tabular">
            <strong className="text-[var(--spa-cyan)]">{activeCount}</strong> / {availableSeats.length} Active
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

        {/* Fixed-Geometry 2:3 Seat Strip */}
        {availableSeats.length === 0 ? (
          <div className="h-24 spa-chamfer-sm spa-surface-well border-dashed flex items-center justify-center text-[11px] font-mono text-[var(--spa-text-muted)]">
            Waiting for map seat anchors...
          </div>
        ) : (
          <div className="grid grid-cols-4 gap-2">
            {availableSeats.map((seat) => {
              const idx = seat.seatIndex;
              const color = seatColors[idx] ?? '#00e5ff';
              const isMe = seat.occupied && seat.kind === SeatKind.Human && seat.playerId === playerId;
              const isOtherHuman =
                seat.occupied && seat.kind === SeatKind.Human && seat.playerId !== playerId;
              const isAi = seat.occupied && seat.kind === SeatKind.AI;
              const isEditing = (isMe && editingSeatIndex < 0) || (isAi && editingSeatIndex === idx);
              const isPvP = matchMode === 'pvp';

              if (!seat.occupied || seat.kind === SeatKind.Closed) {
                const isClosed = seat.kind === SeatKind.Closed;
                const isOpenHuman = seat.kind === SeatKind.Human && !seat.occupied;
                const directJoinOnClick = !mySeat && isOpenHuman && !canManageSeats;
                const canTakeSeatAsHost = !mySeat && canManageSeats;
                const clickable = directJoinOnClick || canManageSeats;

                return (
                  <div key={idx} className="group/empty relative w-full aspect-[2/3]">
                    <button
                      type="button"
                      disabled={!clickable}
                      aria-label={
                        directJoinOnClick
                          ? `Join open seat S${idx + 1}`
                          : isClosed
                          ? `Closed seat S${idx + 1} — click to add AI`
                          : `Add AI opponent to seat S${idx + 1}`
                      }
                      onClick={() => {
                        if (directJoinOnClick) {
                          onJoinSeat(idx);
                        } else if (canManageSeats) {
                          onConfigureSeat(idx, SeatKind.AI, AIDifficulty.Tactician, '', 0, 0);
                          onSelectEditSeat(idx);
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
                      <span className="font-mono text-[8px] uppercase tracking-wider">
                        {isPvP
                          ? isClosed
                            ? 'Closed'
                            : directJoinOnClick
                            ? 'Join'
                            : 'Open'
                          : 'Add AI'}
                      </span>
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
                                  onConfigureSeat(idx, SeatKind.Human, undefined, '', 0, 0);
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
                                  undefined,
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

              const serverSlots =
                seat.duelSlots && seat.duelSlots.length > 0 ? seat.duelSlots : null;
              const seatSlots = isMe
                ? duelSlotsBySeat[-1] ?? serverSlots ?? []
                : isAi
                ? duelSlotsBySeat[idx] ?? serverSlots ?? defaultAiSlots
                : serverSlots ?? [];
              const lead = seatSlots[0];
              const leadPilot = lead?.pilotId ? pilotsById.get(lead.pilotId) : undefined;
              const displayPilot = leadPilot ?? dronePilot;
              const isDroneDisplay = !leadPilot && Boolean(dronePilot);
              const leadHull = lead?.unitClass || '';
              const leadUnitCfg = leadHull ? config.units[leadHull] : undefined;
              const leadHullName = leadUnitCfg?.displayName || (leadHull ? formatUnitClassName(leadHull) : '');
              const seatDisplayName = isAi ? 'AI BOT' : seat.username || `Seat ${idx + 1}`;
              const topActionOffsetClass = displayPilot ? 'top-[27px]' : 'top-1';
              const canSelectSeat = isMe || (isAi && canManageSeats);

              let totalEhp = 0;
              let totalDps = 0;
              for (const s of seatSlots) {
                const u = config.units[s.unitClass];
                if (!u) continue;
                totalEhp += Math.max(0, u.shieldBase || 0) + Math.max(0, u.hullBase || 0);
                totalDps += computeUnitDps(u);
              }
              totalEhp = Math.round(totalEhp);
              totalDps = Math.round(totalDps);

              const roleLabel = isMe
                ? isHost
                  ? 'Host (You)'
                  : 'You'
                : isOtherHuman && seat.seatIndex === hostSeatIndex
                ? 'Room Host'
                : isOtherHuman
                ? 'Human Challenger'
                : 'AI Opponent';

              const tid = seat.teamId ?? 0;
              const teamStyle = TEAM_STYLES[tid] ?? TEAM_STYLES[0];

              return (
                <Tooltip key={idx}>
                  <TooltipTrigger
                    render={
                      <div
                        role={canSelectSeat ? 'button' : undefined}
                        tabIndex={canSelectSeat ? 0 : undefined}
                        aria-label={`Seat S${idx + 1}: ${seatDisplayName}${canSelectSeat ? ' — click to configure' : ''}`}
                        onClick={() => {
                          if (isMe) onSelectEditSeat(-1);
                          else if (isAi && canManageSeats) onSelectEditSeat(idx);
                        }}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (isMe) onSelectEditSeat(-1);
                            else if (isAi && canManageSeats) onSelectEditSeat(idx);
                          }
                        }}
                        className={`group/dseat relative w-full aspect-[2/3] spa-chamfer-sm overflow-hidden border spa-snap ${
                          canSelectSeat ? 'cursor-pointer hover:brightness-110' : 'cursor-default'
                        } ${
                          isEditing
                            ? 'border-[var(--spa-amber)] ring-1 ring-[var(--spa-amber)]'
                            : seat.isReady
                            ? 'border-[var(--spa-emerald)] shadow-[inset_0_0_16px_rgba(16,232,152,0.24)]'
                            : 'border-[var(--spa-border-bright)]'
                        }`}
                      />
                    }
                  >
                    {/* Localized 3px left-edge seat color strip */}
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-[3px] z-20"
                      style={{ backgroundColor: color }}
                    />

                    {/* Full-bleed 2:3 PilotCardThumbnail (Lead Pilot or Generic Drone Pilot) or Blueprint Ship Fallback */}
                    {displayPilot ? (
                      <PilotCardThumbnail
                        pilot={displayPilot}
                        rank={ranksBySlug.get(displayPilot.rankSlug)}
                        faction={factionsByKey.get(displayPilot.factionSlug)}
                        chamfered={false}
                        framePaddingPx={2}
                        className="w-full h-full"
                      >
                        {isDroneDisplay && (
                          <span className="pointer-events-none absolute top-[26px] left-[4px] z-20 px-1 py-0.5 rounded-sm bg-slate-950/90 border border-cyan-400/75 inline-flex items-center gap-0.5 font-mono text-[6px] font-bold uppercase text-cyan-200 leading-none shadow">
                            <Bot className="size-2 shrink-0" />
                            <span>DRONE</span>
                          </span>
                        )}
                        {leadHull && (
                          <div className="pointer-events-none absolute right-[3px] bottom-[30px] z-20 size-10 sm:size-11 flex items-center justify-center">
                            <LeadShipStickerImg
                              unitClass={leadHull}
                              kitWireId={leadPilot?.cosmeticKitWireId}
                              alt={leadHullName}
                              className="w-full h-full object-contain"
                            />
                          </div>
                        )}
                      </PilotCardThumbnail>
                    ) : (
                      <div
                        style={BLUEPRINT_GRID_STYLE}
                        className="w-full h-full flex flex-col items-center justify-center gap-1 p-1.5 pb-8"
                      >
                        {leadHull ? (
                          <LeadShipStickerImg
                            unitClass={leadHull}
                            alt={leadHullName}
                            className="size-11 sm:size-12 object-contain"
                          />
                        ) : (
                          <Bot className="size-6 text-cyan-300" />
                        )}
                        {leadHullName && (
                          <span className="font-mono text-[7.5px] uppercase text-cyan-200/90 truncate max-w-full">
                            {leadHullName}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Top-Left: Clear / Leave / Kick Seat (Hover Revealed) */}
                    {(isMe || canManageSeats) && (
                      <button
                        type="button"
                        aria-label={
                          isMe
                            ? `Leave seat S${idx + 1}`
                            : isOtherHuman
                            ? `Remove ${seat.username} from seat S${idx + 1}`
                            : `Clear AI seat S${idx + 1}`
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          handleClearSeat(seat, isMe);
                        }}
                        onKeyDown={(e) => e.stopPropagation()}
                        className={`absolute ${topActionOffsetClass} left-1.5 z-30 size-5 flex items-center justify-center bg-[#05070d]/90 border border-[var(--spa-border-dim)] hover:bg-[var(--spa-danger)] hover:border-[var(--spa-danger)] text-[var(--spa-text-secondary)] hover:text-white opacity-0 group-hover/dseat:opacity-100 focus-visible:opacity-100 spa-snap cursor-pointer`}
                      >
                        <X className="size-3" />
                      </button>
                    )}

                    {/* Top-Right Role Badge */}
                    <span
                      title={roleLabel}
                      className={`pointer-events-none absolute ${topActionOffsetClass} right-1 z-30 size-5 flex items-center justify-center border ${
                        isMe && isHost
                          ? 'bg-[var(--spa-amber)] border-[var(--spa-amber)] text-[#05070d]'
                          : isMe
                          ? 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#05070d]'
                          : isOtherHuman && seat.seatIndex === hostSeatIndex
                          ? 'bg-[var(--spa-amber)]/85 border-[var(--spa-amber)] text-[#05070d]'
                          : 'bg-[#05070d]/85 border-white/15 text-[var(--spa-amber-hot)]'
                      }`}
                    >
                      {(isMe && isHost) || (isOtherHuman && seat.seatIndex === hostSeatIndex) ? (
                        <Star className="size-3" fill="currentColor" />
                      ) : isMe || isOtherHuman ? (
                        <User className="size-3" />
                      ) : (
                        <Bot className="size-3 text-[var(--spa-amber-hot)]" />
                      )}
                    </span>

                    {/* Wingman Count Pip (+N) */}
                    {seatSlots.length > 1 && (
                      <span className="pointer-events-none absolute bottom-[34px] left-1.5 z-30 px-1 py-0.5 bg-cyan-950/92 border border-cyan-400/75 font-mono text-[7.5px] font-bold text-cyan-200 leading-none shadow">
                        +{seatSlots.length - 1}
                      </span>
                    )}

                    {/* Compact Bottom Gradient Nameplate (Username / AI BOT) */}
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-5 pb-[19px] px-1.5 bg-gradient-to-t from-[#04070f]/95 via-[#04070f]/82 to-transparent">
                      <div className="font-mono text-[8px] font-bold uppercase tracking-wide text-slate-100 truncate text-center leading-none drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                        {seatDisplayName}
                      </div>
                    </div>

                    {/* Bottom-Left Ready Pip */}
                    <span
                      className={`pointer-events-none absolute bottom-1 left-1 z-30 px-1 py-0.5 text-[7px] font-mono font-extrabold uppercase leading-none border ${
                        seat.isReady
                          ? 'bg-emerald-500/85 border-emerald-300 text-[#04120c]'
                          : 'bg-amber-500/80 border-amber-300 text-[#120b02]'
                      }`}
                    >
                      {seat.isReady ? 'RDY' : 'WAIT'}
                    </span>

                    {/* Bottom-Center Team Pip */}
                    {allowTeams &&
                      (canManageSeats && onSetSeatTeam ? (
                        <button
                          type="button"
                          title={`Seat S${idx + 1} Team: ${teamStyle.label} — click to cycle team`}
                          aria-label={`Change team for seat S${idx + 1} (currently ${teamStyle.label})`}
                          onClick={(e) => {
                            e.stopPropagation();
                            cycleSeatTeam(seat);
                          }}
                          onKeyDown={(e) => e.stopPropagation()}
                          style={{
                            backgroundColor: teamStyle.bg,
                            borderColor: teamStyle.border,
                            color: teamStyle.text,
                          }}
                          className="absolute bottom-1 left-1/2 -translate-x-1/2 z-30 px-1.5 py-0.5 text-[8px] font-mono font-extrabold uppercase leading-none border hover:brightness-125 cursor-pointer spa-snap"
                        >
                          {teamStyle.label}
                        </button>
                      ) : tid > 0 ? (
                        <span
                          style={{
                            backgroundColor: teamStyle.bg,
                            borderColor: teamStyle.border,
                            color: teamStyle.text,
                          }}
                          className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 z-30 px-1.5 py-0.5 text-[8px] font-mono font-extrabold uppercase leading-none border"
                        >
                          {teamStyle.label}
                        </span>
                      ) : null)}

                    {/* Bottom-Right Seat Index Pip */}
                    <span
                      className="pointer-events-none absolute bottom-1 right-1 z-30 px-1 py-0.5 text-[8px] font-mono font-extrabold leading-none text-[#05070d]"
                      style={{ backgroundColor: color }}
                    >
                      S{idx + 1}
                    </span>
                  </TooltipTrigger>

                  {/* Full Duel Squad Lineup Tooltip */}
                  <TooltipContent side="top" className="w-64 p-2.5 font-mono text-[10px]">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-1">
                        <div className="min-w-0">
                          <div className="font-display text-xs font-bold uppercase text-white truncate">
                            {seatDisplayName}
                          </div>
                          <div className="text-[9px] uppercase text-cyan-300">
                            {roleLabel} · S{idx + 1}
                            {allowTeams ? ` · ${teamStyle.label}` : ''}
                          </div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 text-[8px] font-bold uppercase border shrink-0 ${
                            seat.isReady
                              ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-300'
                              : 'bg-amber-500/20 border-amber-400/70 text-amber-300'
                          }`}
                        >
                          {seat.isReady ? 'RDY' : 'WAIT'}
                        </span>
                      </div>

                      {seatSlots.length > 0 ? (
                        <div className="flex flex-col gap-1">
                          {seatSlots.map((slot, sIdx) => {
                            const uCfg = config.units[slot.unitClass];
                            const uName = uCfg?.displayName || formatUnitClassName(slot.unitClass);
                            const p = slot.pilotId > 0 ? pilotsById.get(slot.pilotId) : undefined;
                            const rk = p ? ranksBySlug.get(p.rankSlug) : undefined;
                            const sprite = getUnitSpriteUrl(slot.unitClass);
                            return (
                              <div
                                key={`${slot.unitClass}-${sIdx}`}
                                className="flex items-center justify-between gap-1.5 text-[9.5px]"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  {sprite && (
                                    <img
                                      src={sprite}
                                      alt=""
                                      className="size-4 object-contain shrink-0"
                                      draggable={false}
                                    />
                                  )}
                                  <span className="text-slate-100 truncate font-semibold">
                                    {uName}
                                  </span>
                                </div>
                                <span
                                  className={`shrink-0 truncate max-w-[110px] text-[9px] ${
                                    p ? 'text-amber-300' : 'text-cyan-300/80'
                                  }`}
                                >
                                  {p ? `${rk ? `${rk.abbreviation} ` : ''}${p.name}` : 'Drone'}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="text-[9.5px] text-slate-400">No ships docked yet.</div>
                      )}

                      <div className="border-t border-white/10 pt-1 flex items-center justify-between text-[9px] text-slate-300 spa-tabular">
                        <span>
                          EHP <strong className="text-emerald-300">{totalEhp.toLocaleString()}</strong>
                        </span>
                        <span>
                          DPS <strong className="text-orange-300">{totalDps.toLocaleString()}</strong>
                        </span>
                        <span className="text-slate-400">
                          {seatSlots.length} {seatSlots.length === 1 ? 'Ship' : 'Ships'}
                        </span>
                      </div>

                      {canSelectSeat && (
                        <div className="text-[8.5px] text-slate-400">
                          {isMe
                            ? 'Click seat to edit your Duel loadout'
                            : 'Click seat to configure AI Duel loadout'}
                        </div>
                      )}
                    </div>
                  </TooltipContent>
                </Tooltip>
              );
            })}
          </div>
        )}
      </TacticalFrame>
    );
  }
);
ArenaDuelSeatCard.displayName = 'ArenaDuelSeatCard';
