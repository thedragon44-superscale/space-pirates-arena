// src/components/spacePiratesArena/seatRoster/SoldierSelectModal.tsx
// Soldier & Fleet Commander selection <Dialog> for ArenaSeatRosterCard.
import React from 'react';
import { PilotCardThumbnail } from '@/components/common/PilotCardThumbnail';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  type SPASeatSnapshot,
  SeatKind,
} from '@/parsers/spacePiratesArenaCodec';
import type { SPAUnitConfig } from '@/services/spaService';
import { buildSpriteTransformStyle } from '@/utils/factionStyles';
import type { RosterCharacterOption } from './portraitHelpers';
import {
  FleetCommanderTooltipBody,
  SoldierTelemetryTooltipBody,
} from './SeatTooltipBodies';

export interface SoldierSelectModalProps {
  open: boolean;
  onClose: () => void;
  pickerSeat: SPASeatSnapshot | null;
  pickerIsMyHumanSeat: boolean;
  pickerCandidates: RosterCharacterOption[];
  availableSeats: SPASeatSnapshot[];
  mySeat: SPASeatSnapshot | null;
  myActiveFlagshipPilotId?: number;
  playerId: number;
  isHost: boolean;
  isAdmin?: boolean;
  canManageSeats: boolean;
  matchMode: 'pve' | 'pvp';
  seatColors: readonly string[];
  stockFlagship?: SPAUnitConfig | null;
  brokenPortraitUrls: Record<string, boolean>;
  onMarkPortraitBroken: (url: string) => void;
  onAssign: (opt: RosterCharacterOption) => void;
  onJoinSeat: (seatIndex: number) => void;
  onConfigureSeat: (
    seatIndex: number,
    kind: SeatKind,
    presetKey?: string,
    aiCommanderId?: number,
    characterId?: number
  ) => void;
}

export const SoldierSelectModal: React.FC<SoldierSelectModalProps> = ({
  open,
  onClose,
  pickerSeat,
  pickerIsMyHumanSeat,
  pickerCandidates,
  availableSeats,
  mySeat,
  myActiveFlagshipPilotId,
  playerId,
  isHost,
  isAdmin = false,
  canManageSeats,
  matchMode,
  seatColors,
  stockFlagship,
  brokenPortraitUrls,
  onMarkPortraitBroken,
  onAssign,
  onJoinSeat,
  onConfigureSeat,
}) => (
  <Dialog
    open={open}
    onOpenChange={(nextOpen) => {
      if (!nextOpen) onClose();
    }}
  >
    <DialogContent
      showCloseButton={false}
      className="sm:max-w-xl max-h-[85vh] flex flex-col border-0 bg-transparent p-0 shadow-none"
    >
      <TacticalFrame
        variant="bulkhead"
        chamfer="lg"
        accent="cyan"
        className="max-h-[85vh] min-h-0"
        contentClassName="flex flex-col overflow-hidden"
      >
        <DialogHeader className="shrink-0 px-4 py-3 bg-[rgba(8,12,22,0.94)] border-b border-[var(--spa-border-dim)]">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {pickerSeat && (
                <span
                  className="h-5 px-2 inline-flex items-center spa-chamfer-sm text-[10px] font-mono font-extrabold text-[#05070d] shrink-0"
                  style={{
                    backgroundColor: seatColors[pickerSeat.seatIndex] ?? '#00e5ff',
                  }}
                >
                  S{pickerSeat.seatIndex + 1}
                  {pickerIsMyHumanSeat ? (isHost ? ' · HOST' : ' · YOU') : ' · BOT'}
                </span>
              )}
              <div className="min-w-0">
                <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-text-primary)] leading-tight">
                  Select Fleet Commander
                </DialogTitle>
                <DialogDescription className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
                  {pickerIsMyHumanSeat
                    ? 'Swap your active Flagship Fleet Commander (owned Fleet Commanders only)'
                    : isAdmin
                    ? 'Assign an AI Fleet Commander (Admin Bypass: all enabled Fleet Commanders unlocked)'
                    : 'AI Bot seats require an owned Fleet Commander'}
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {pickerSeat && !pickerIsMyHumanSeat && !mySeat && canManageSeats && (
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="xs"
                  onClick={() => {
                    if (pickerSeat.kind !== SeatKind.Human) {
                      onConfigureSeat(pickerSeat.seatIndex, SeatKind.Human, '', 0, 0);
                    }
                    onJoinSeat(pickerSeat.seatIndex);
                    onClose();
                  }}
                >
                  Take Seat
                </ChamferButton>
              )}
              {pickerSeat && !pickerIsMyHumanSeat && canManageSeats && matchMode === 'pvp' && (
                <ChamferButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  onClick={() => {
                    onConfigureSeat(
                      pickerSeat.seatIndex,
                      pickerSeat.kind === SeatKind.Human ? SeatKind.Closed : SeatKind.Human,
                      '',
                      0,
                      0
                    );
                    onClose();
                  }}
                  className="bg-[var(--spa-border-dim)]"
                >
                  {pickerSeat.kind === SeatKind.Human ? 'Close Slot' : 'Open for Player'}
                </ChamferButton>
              )}
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={onClose}
              >
                Done
              </ChamferButton>
            </div>
          </div>
        </DialogHeader>

        {open &&
          (pickerCandidates.length === 0 ? (
            <div className="py-10 px-4 text-center text-xs font-mono text-[var(--spa-text-secondary)]">
              No owned Fleet Commanders found. Acquire Fleet Commanders in Barracks / Packs or
              grant one in Admin &rarr; Pilot Studio.
            </div>
          ) : (
            <ScrollArea className="flex-1 min-h-0 max-h-[60vh]">
              <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 p-3">
                {pickerCandidates.map((opt) => {
                  const claimingSeats = availableSeats.filter((s) => {
                    if (s.kind === SeatKind.Closed || opt.commanderId <= 0) return false;
                    if (s.kind === SeatKind.Human && s.occupied) {
                      const isMeSeat = s.playerId === playerId;
                      const effectiveId =
                        isMeSeat && myActiveFlagshipPilotId && myActiveFlagshipPilotId > 0
                          ? myActiveFlagshipPilotId
                          : (s.flagshipPilotId ?? 0) > 0
                          ? s.flagshipPilotId ?? 0
                          : s.aiCommanderId;
                      return effectiveId === opt.commanderId;
                    }
                    if (s.kind === SeatKind.AI) {
                      const effectiveId =
                        s.aiCommanderId > 0 ? s.aiCommanderId : s.flagshipPilotId ?? 0;
                      return effectiveId === opt.commanderId;
                    }
                    return false;
                  });

                  const isCurrentForTarget =
                    pickerSeat !== null &&
                    claimingSeats.some((s) => s.seatIndex === pickerSeat.seatIndex);
                  const isAdminBypassPick = !pickerIsMyHumanSeat && isAdmin && opt.owned === false;

                  return (
                    <Tooltip key={opt.key}>
                      <TooltipTrigger
                        render={
                          <button
                            type="button"
                            onClick={() => onAssign(opt)}
                            className={`group relative w-full aspect-[2/3] spa-chamfer-sm overflow-hidden border spa-surface-well text-left spa-snap cursor-pointer ${
                              isCurrentForTarget
                                ? 'border-[var(--spa-cyan)] ring-1 ring-[var(--spa-cyan)]'
                                : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]'
                            }`}
                          />
                        }
                      >
                        <span
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-0 w-[3px] z-20"
                          style={{ backgroundColor: opt.accentColor }}
                        />

                        {opt.pilot ? (
                          <PilotCardThumbnail
                            pilot={opt.pilot}
                            rank={opt.rank}
                            faction={opt.faction}
                            chamfered={false}
                            framePaddingPx={2}
                            className="w-full h-full"
                          />
                        ) : opt.portraitUrl && !brokenPortraitUrls[opt.portraitUrl] ? (
                          <img
                            src={opt.portraitUrl}
                            alt={opt.displayName}
                            onError={() => onMarkPortraitBroken(opt.portraitUrl)}
                            style={buildSpriteTransformStyle(opt.portraitFraming)}
                            className="w-full h-full object-cover object-top"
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

                        {claimingSeats.length > 0 && (
                          <div className="absolute top-1 left-1.5 z-10 flex flex-wrap gap-0.5">
                            {claimingSeats.map((cs) => {
                              const csColor = seatColors[cs.seatIndex] ?? '#00e5ff';
                              const csIsHost =
                                cs.kind === SeatKind.Human &&
                                cs.occupied &&
                                cs.playerId === playerId &&
                                isHost;
                              return (
                                <span
                                  key={cs.seatIndex}
                                  className="px-1 py-0.5 text-[8px] font-mono font-extrabold leading-none text-[#05070d]"
                                  style={{ backgroundColor: csColor }}
                                >
                                  {csIsHost ? 'H' : `S${cs.seatIndex + 1}`}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {isAdminBypassPick && (
                          <span
                            title="Unlocked via House Admin bypass (unowned)"
                            className="pointer-events-none absolute top-1 right-1 z-20 px-1 py-0.5 text-[7px] font-mono font-extrabold uppercase leading-none bg-amber-500/90 text-[#05070d]"
                          >
                            ADMIN
                          </span>
                        )}

                        {!opt.pilot && (
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#03050a] via-[#03050a]/88 to-transparent pl-2 pr-1.5 pt-4 pb-1">
                            <div className="font-display text-[10px] font-bold uppercase tracking-wide text-[var(--spa-text-primary)] truncate leading-tight">
                              {opt.shortName}
                            </div>
                          </div>
                        )}
                      </TooltipTrigger>

                      <TooltipContent side="top" className="w-60 p-2.5 font-mono text-[10px]">
                        {opt.pilot ? (
                          <FleetCommanderTooltipBody
                            pilot={opt.pilot}
                            rank={opt.rank}
                            faction={opt.faction}
                            stockFlagship={stockFlagship}
                          />
                        ) : (
                          <SoldierTelemetryTooltipBody
                            displayName={opt.displayName}
                            callsign={opt.commander?.callsign}
                            subtitle={opt.subtitle}
                            accentColor={opt.accentColor}
                            bio={opt.bio}
                            commander={opt.commander}
                          />
                        )}
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
            </ScrollArea>
          ))}
      </TacticalFrame>
    </DialogContent>
  </Dialog>
);
