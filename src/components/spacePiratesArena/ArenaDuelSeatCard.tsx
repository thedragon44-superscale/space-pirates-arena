// src/components/spacePiratesArena/ArenaDuelSeatCard.tsx
import React, { useMemo } from 'react';
import { Bot, Plus, Star, User, X } from 'lucide-react';
import { getSeatPaletteColors, useSettingsStore } from '../../config/settingsStore';
import {
  AIDifficulty,
  SPASeatSnapshot,
  SeatKind,
} from '../../parsers/spacePiratesArenaCodec';
import type { PlayerPilotCatalogResponse } from '../../services/pilotFleetService';
import type { SPAConfigSnapshot, SPAGameMode } from '../../services/spaService';
import { getUnitSpriteUrl } from '../../utils/unitFormatting';
import { TacticalFrame } from '@/components/ui/tactical';
import { PilotThumbnailTile } from '../barracks/pilotLibrary/PilotThumbnailTile';
import { computeUnitDps } from '../common/FleetDockCard';
import type { DuelDraftSlot } from './ArenaDuelPickerCard';

export interface ArenaDuelSeatCardProps {
  playerId: number;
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

const TEAM_LABELS: Record<number, string> = { 0: 'FFA', 1: 'T1', 2: 'T2', 3: 'T3', 4: 'T4' };

export const ArenaDuelSeatCard: React.FC<ArenaDuelSeatCardProps> = React.memo(
  ({
    playerId,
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

    const unitStatMax = useMemo(() => {
      let maxShield = 1;
      let maxHull = 1;
      let maxDps = 1;
      let maxCargo = 1;
      for (const u of Object.values(config.units)) {
        if (!u.isEnabled || u.isBase) continue;
        maxShield = Math.max(maxShield, u.shieldBase || 1);
        maxHull = Math.max(maxHull, u.hullBase || 1);
        maxDps = Math.max(maxDps, computeUnitDps(u) || 1);
        maxCargo = Math.max(maxCargo, u.cargoCapacity || 1);
      }
      return { maxShield, maxHull, maxDps, maxCargo };
    }, [config.units]);

    const allowTeams =
      activeGameMode.rules.allowTeams !== false &&
      activeGameMode.rules.teamFormat !== 'ffa_only';
    const defaultAiSlots: DuelDraftSlot[] = (activeGameMode.rules.pveEnemySlots ?? []).map((s) => ({
      unitClass: s.unitClass,
      pilotId: s.pilotId ?? 0,
    }));

    return (
      <TacticalFrame
        variant="telemetry"
        chamfer="md"
        accent="cyan"
        contentClassName="p-3 gap-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-text-secondary)]">
            Duel Roster · Click AI Seat to Configure
          </span>
          <span className="text-[10px] font-mono text-[var(--spa-cyan)] spa-tabular">
            {availableSeats.filter((s) => s.occupied).length} / {availableSeats.length} Active
          </span>
        </div>

        <div className="grid grid-cols-4 gap-2">
          {availableSeats.map((seat) => {
            const idx = seat.seatIndex;
            const color = seatColors[idx] ?? '#00e5ff';
            const isMe = seat.occupied && seat.kind === SeatKind.Human && seat.playerId === playerId;
            const isAi = seat.occupied && seat.kind === SeatKind.AI;
            const isEditing = (isMe && editingSeatIndex < 0) || (isAi && editingSeatIndex === idx);

            if (!seat.occupied || seat.kind === SeatKind.Closed) {
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={!canManageSeats && Boolean(mySeat)}
                  onClick={() => {
                    if (!mySeat && seat.kind === SeatKind.Human) {
                      onJoinSeat(idx);
                    } else if (canManageSeats) {
                      onConfigureSeat(idx, SeatKind.AI, AIDifficulty.Tactician, '', 0, 0);
                      onSelectEditSeat(idx);
                    }
                  }}
                  className="relative w-full aspect-[2/3] spa-chamfer-sm bg-[rgba(4,7,13,0.75)] border border-dashed border-[var(--spa-border-cyan)] flex flex-col items-center justify-center gap-1 text-[var(--spa-text-muted)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-cyan)] cursor-pointer disabled:opacity-35"
                >
                  <Plus className="size-5" />
                  <span className="font-mono text-[8px] uppercase">Add AI</span>
                  <span
                    className="absolute bottom-1 right-1 px-1 py-0.5 text-[8px] font-mono font-extrabold text-[#05070d]"
                    style={{ backgroundColor: color }}
                  >
                    S{idx + 1}
                  </span>
                </button>
              );
            }

            const seatSlots = isMe
              ? duelSlotsBySeat[-1] ?? []
              : duelSlotsBySeat[idx] ?? defaultAiSlots;
            const lead = seatSlots[0];
            const leadPilot = lead?.pilotId ? pilotsById.get(lead.pilotId) : undefined;
            const leadHull = lead?.unitClass || 'viper_interceptor';
            const leadSprite = getUnitSpriteUrl(leadHull);

            return (
              <div
                key={idx}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (isMe) onSelectEditSeat(-1);
                  else if (isAi && canManageSeats) onSelectEditSeat(idx);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (isMe) onSelectEditSeat(-1);
                    else if (isAi && canManageSeats) onSelectEditSeat(idx);
                  }
                }}
                className={`group/dseat relative w-full aspect-[2/3] spa-chamfer-sm overflow-hidden border cursor-pointer spa-snap ${
                  isEditing
                    ? 'border-[var(--spa-amber)] ring-1 ring-[var(--spa-amber)]'
                    : seat.isReady
                    ? 'border-[var(--spa-emerald)]'
                    : 'border-[var(--spa-border-bright)]'
                }`}
              >
                {leadPilot ? (
                  <PilotThumbnailTile
                    pilot={leadPilot}
                    rank={ranksBySlug.get(leadPilot.rankSlug)}
                    faction={factionsByKey.get(leadPilot.factionSlug)}
                    preferredHull={leadHull}
                    hullCfg={config.units[leadHull]}
                    unitStatMax={unitStatMax}
                    slottedLabel={null}
                    selected={isEditing}
                    onSelect={() => {
                      if (isMe) onSelectEditSeat(-1);
                      else if (isAi && canManageSeats) onSelectEditSeat(idx);
                    }}
                  />
                ) : (
                  <div className="w-full h-full bg-[#070b14] flex flex-col items-center justify-center gap-1 p-1.5">
                    {leadSprite ? (
                      <img src={leadSprite} alt="" className="size-12 object-contain" draggable={false} />
                    ) : (
                      <Bot className="size-6 text-cyan-300" />
                    )}
                    <span className="font-mono text-[8px] uppercase text-slate-300 truncate max-w-full">
                      {config.units[leadHull]?.displayName || (isAi ? 'AI Bot' : seat.username)}
                    </span>
                  </div>
                )}

                {/* Clear / Leave Seat */}
                {(isMe || canManageSeats) && (
                  <button
                    type="button"
                    aria-label={isMe ? 'Leave seat' : `Clear AI seat S${idx + 1}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isMe) onLeaveSeat();
                      else onConfigureSeat(idx, SeatKind.Closed, undefined, '', 0, 0);
                    }}
                    className="absolute top-1 left-1 z-30 size-5 flex items-center justify-center bg-[#05070d]/90 border border-[var(--spa-border-dim)] hover:bg-[var(--spa-danger)] text-slate-300 hover:text-white opacity-0 group-hover/dseat:opacity-100 cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                )}

                {/* Role Badge */}
                <span className="pointer-events-none absolute top-1 right-1 z-30 size-5 flex items-center justify-center bg-[#05070d]/85 border border-white/15 text-[var(--spa-amber-hot)]">
                  {isMe && isHost ? (
                    <Star className="size-3" fill="currentColor" />
                  ) : isMe ? (
                    <User className="size-3 text-[var(--spa-cyan)]" />
                  ) : (
                    <Bot className="size-3 text-[var(--spa-amber-hot)]" />
                  )}
                </span>

                {/* Squad Count Pip (+N Wingmen) */}
                {seatSlots.length > 1 && (
                  <span className="pointer-events-none absolute bottom-6 right-1 z-30 px-1 py-0.5 bg-cyan-950/90 border border-cyan-400/70 font-mono text-[8px] font-bold text-cyan-200">
                    +{seatSlots.length - 1}
                  </span>
                )}

                {/* Team & Seat Index Pips */}
                {allowTeams && onSetSeatTeam && canManageSeats && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const cur = seat.teamId ?? 0;
                      onSetSeatTeam(idx, cur >= 4 ? 0 : cur + 1);
                    }}
                    className="absolute bottom-1 left-1 z-30 px-1 py-0.5 bg-[#05070d]/90 border border-cyan-500/60 font-mono text-[8px] font-bold text-cyan-200 cursor-pointer"
                  >
                    {TEAM_LABELS[seat.teamId ?? 0] ?? 'FFA'}
                  </button>
                )}
                <span
                  className="pointer-events-none absolute bottom-1 right-1 z-30 px-1 py-0.5 text-[8px] font-mono font-extrabold text-[#05070d]"
                  style={{ backgroundColor: color }}
                >
                  S{idx + 1}
                </span>
              </div>
            );
          })}
        </div>
      </TacticalFrame>
    );
  }
);
ArenaDuelSeatCard.displayName = 'ArenaDuelSeatCard';
