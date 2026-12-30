// src/components/spacePiratesArena/lobby/ArenaRoomBrowserDialog.tsx
// PvE / PvP Room Browser <Dialog> for ArenaLobbyView.
import React from 'react';
import { RefreshCw } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import type { SPARoomSummary } from '@/services/spaService';

export interface ArenaRoomBrowserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  roomId: string;
  matchMode: 'pve' | 'pvp';
  openRooms: SPARoomSummary[];
  loadingRooms: boolean;
  roomBusy: boolean;
  roomError: string | null;
  onDismissError: () => void;
  onRefresh: () => void;
  onCreateRoom?: (mode: 'pve' | 'pvp') => Promise<void>;
  onJoinRoom?: (roomId: string, mode: 'pve' | 'pvp') => void;
  onSetRoomBusy: (busy: boolean) => void;
  onSetRoomError: (err: string | null) => void;
}

export const ArenaRoomBrowserDialog: React.FC<ArenaRoomBrowserDialogProps> = ({
  open,
  onOpenChange,
  roomId,
  matchMode,
  openRooms,
  loadingRooms,
  roomBusy,
  roomError,
  onDismissError,
  onRefresh,
  onCreateRoom,
  onJoinRoom,
  onSetRoomBusy,
  onSetRoomError,
}) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="sm:max-w-2xl max-h-[80vh] flex flex-col border-0 bg-transparent p-0 shadow-none">
      <TacticalFrame
        variant="bulkhead"
        chamfer="lg"
        accent="cyan"
        className="max-h-[80vh] min-h-0"
        contentClassName="flex flex-col overflow-hidden"
      >
        <DialogHeader className="shrink-0 px-5 py-3.5 bg-[rgba(8,12,22,0.94)] border-b border-[var(--spa-border-dim)] pr-12">
          <div className="flex items-center justify-between gap-3">
            <div>
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-emerald)]">
                Current Room: {roomId} ({matchMode.toUpperCase()})
              </DialogDescription>
              <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                PvE &amp; PvP Arena Rooms
              </DialogTitle>
            </div>
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={onRefresh}
            >
              <RefreshCw className={`size-3 ${loadingRooms ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </ChamferButton>
          </div>
        </DialogHeader>

        <ScrollArea className="flex-1 min-h-0 max-h-[62vh]">
          <div className="p-5 flex flex-col gap-4">
            {roomError && (
              <div className="px-3 py-2 spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)] font-mono text-xs flex items-center justify-between gap-2">
                <span>{roomError}</span>
                <button
                  type="button"
                  onClick={onDismissError}
                  className="text-[10px] uppercase tracking-wider underline cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}
            {onCreateRoom && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={roomBusy}
                  onClick={async () => {
                    onSetRoomBusy(true);
                    onSetRoomError(null);
                    try {
                      await onCreateRoom('pve');
                      onOpenChange(false);
                    } catch (err) {
                      onSetRoomError(
                        err instanceof Error ? err.message : 'Failed to create skirmish room'
                      );
                    } finally {
                      onSetRoomBusy(false);
                    }
                  }}
                  className="p-3.5 spa-chamfer-sm bg-[var(--spa-cyan-dim)] hover:bg-[rgba(0,229,255,0.22)] border border-[var(--spa-border-cyan)] text-left cursor-pointer spa-snap disabled:opacity-40"
                >
                  <div className="font-display text-sm font-bold uppercase text-[var(--spa-cyan)]">
                    New Solo / Skirmish Room
                  </div>
                  <div className="text-[11px] text-[var(--spa-text-secondary)] mt-0.5">
                    Private room with instant rematch and full Soldier roster control.
                  </div>
                </button>

                <button
                  type="button"
                  disabled={roomBusy}
                  onClick={async () => {
                    onSetRoomBusy(true);
                    onSetRoomError(null);
                    try {
                      await onCreateRoom('pvp');
                      onOpenChange(false);
                    } catch (err) {
                      onSetRoomError(
                        err instanceof Error ? err.message : 'Failed to create PvP room'
                      );
                    } finally {
                      onSetRoomBusy(false);
                    }
                  }}
                  className="p-3.5 spa-chamfer-sm bg-[var(--spa-emerald-dim)] hover:bg-[rgba(16,232,152,0.22)] border border-[var(--spa-border-emerald)] text-left cursor-pointer spa-snap disabled:opacity-40"
                >
                  <div className="font-display text-sm font-bold uppercase text-[var(--spa-emerald)]">
                    Host Public PvP Room
                  </div>
                  <div className="text-[11px] text-[var(--spa-text-secondary)] mt-0.5">
                    Listed below so LAN/online players can join open map slots.
                  </div>
                </button>
              </div>
            )}

            <div className="flex flex-col gap-2">
              <div className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-text-muted)]">
                Open PvP Lobbies ({openRooms.length})
              </div>
              {loadingRooms ? (
                <TelemetryWell contentClassName="py-8 text-center text-xs text-[var(--spa-text-secondary)]">
                  Scanning active PvP lobbies...
                </TelemetryWell>
              ) : openRooms.length === 0 ? (
                <TelemetryWell contentClassName="py-8 text-center text-xs text-[var(--spa-text-muted)]">
                  No open PvP lobbies right now. Host one above to invite players!
                </TelemetryWell>
              ) : (
                openRooms.map((rm) => {
                  const isCurrent = rm.roomId === roomId;
                  return (
                    <TelemetryWell
                      key={rm.roomId}
                      tone={isCurrent ? 'cyan' : 'default'}
                      contentClassName="px-3.5 py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-display text-sm font-bold uppercase text-[var(--spa-text-primary)] flex items-center gap-2">
                          <span>{rm.roomId}</span>
                          {isCurrent && (
                            <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-mono">
                              CURRENT
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                          Host:{' '}
                          <strong className="text-[var(--spa-text-primary)]">
                            {rm.hostUsername || 'Open'}
                          </strong>{' '}
                          · {rm.humanCount + rm.aiCount} Active ·{' '}
                          <strong className="text-[var(--spa-emerald)]">
                            {rm.openSlots} open
                          </strong>
                        </div>
                      </div>
                      {onJoinRoom && !isCurrent && (
                        <ChamferButton
                          type="button"
                          variant="primary"
                          size="xs"
                          onClick={() => {
                            onJoinRoom(rm.roomId, 'pvp');
                            onOpenChange(false);
                          }}
                        >
                          Join
                        </ChamferButton>
                      )}
                    </TelemetryWell>
                  );
                })
              )}
            </div>
          </div>
        </ScrollArea>
      </TacticalFrame>
    </DialogContent>
  </Dialog>
);
