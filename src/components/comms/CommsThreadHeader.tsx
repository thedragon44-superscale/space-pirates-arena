// src/components/comms/CommsThreadHeader.tsx
import React, { useState } from 'react';
import { Check, Hash, Info, Lock, PictureInPicture2, Rocket, Shield, Users } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChamferButton } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { type SPARoomSummary, fetchSPARooms } from '../../services/spaService';
import { type CommsThreadTarget, useCommsUiStore } from '../../stores/useCommsUiStore';
import { PresenceDot } from './CommsPresenceControls';

export interface CommsThreadHeaderProps {
  activeTarget: CommsThreadTarget;
  title: string;
  subtitle: string;
  rankTitle?: string;
  liveDmPresence?: string;
  wsConnected?: boolean;
  drawerMode: boolean;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
  onSwitchDmMode: (mode: 'standard' | 'e2ee') => void;
  onSendLobbyInvite: (roomId: string, modeName?: string, mapName?: string) => Promise<void>;
  onPopOutToDock: () => void;
}

export const CommsThreadHeader: React.FC<CommsThreadHeaderProps> = ({
  activeTarget,
  title,
  subtitle,
  rankTitle,
  liveDmPresence,
  wsConnected = true,
  drawerMode,
  inspectorOpen,
  onToggleInspector,
  onSwitchDmMode,
  onSendLobbyInvite,
  onPopOutToDock,
}) => {
  const activeRoom = useCommsUiStore((s) => s.activeRoom);

  const [headerInviteOpen, setHeaderInviteOpen] = useState(false);
  const [headerRooms, setHeaderRooms] = useState<SPARoomSummary[]>([]);
  const [loadingHeaderRooms, setLoadingHeaderRooms] = useState(false);
  const [headerManualRoomId, setHeaderManualRoomId] = useState('');
  const [sendingHeaderInvite, setSendingHeaderInvite] = useState(false);
  const [quickInviteSent, setQuickInviteSent] = useState(false);

  const openHeaderLobbyPicker = () => {
    setHeaderInviteOpen(true);
    setLoadingHeaderRooms(true);
    fetchSPARooms()
      .then((res) => setHeaderRooms(res))
      .catch(() => setHeaderRooms([]))
      .finally(() => setLoadingHeaderRooms(false));
  };

  const handleInvite = async (roomId: string, modeName?: string, mapName?: string) => {
    if (sendingHeaderInvite) return;
    const cleanRoomId = roomId.trim();
    if (!cleanRoomId) return;
    setSendingHeaderInvite(true);
    setHeaderInviteOpen(false);
    try {
      await onSendLobbyInvite(cleanRoomId, modeName, mapName);
    } finally {
      setSendingHeaderInvite(false);
    }
  };

  const handleQuickInviteToActiveRoom = async () => {
    if (!activeRoom || sendingHeaderInvite) return;
    if (activeRoom.isHost && !activeRoom.roomOpen) {
      activeRoom.onSetRoomOpen?.(true);
    }
    setSendingHeaderInvite(true);
    try {
      await onSendLobbyInvite(activeRoom.roomId, activeRoom.modeName, activeRoom.mapName);
      setQuickInviteSent(true);
      setTimeout(() => setQuickInviteSent(false), 1600);
    } finally {
      setSendingHeaderInvite(false);
    }
  };

  const isParty = activeTarget.kind === 'party';
  const isE2ee = activeTarget.kind === 'dm' && activeTarget.mode === 'e2ee';
  const signalRailClass = isParty
    ? 'spa-comms-signal-amber'
    : isE2ee
      ? 'spa-comms-signal-emerald'
      : 'spa-comms-signal-cyan';
  const activeBars = wsConnected ? 3 : 1;

  return (
    <header
      className={cn(
        'shrink-0 h-14 px-3.5 spa-comms-rail-divider bg-[var(--spa-bg-deck)] flex items-center justify-between gap-2',
        signalRailClass
      )}
    >
      {/* Left Identity & Rank/Callsign Telemetry */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={cn(
            'relative size-9 spa-chamfer-sm bg-[var(--spa-surface-well)] border flex items-center justify-center font-display text-xs font-bold shrink-0 select-none',
            isParty
              ? 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
              : isE2ee
                ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                : 'border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)]'
          )}
        >
          {isParty ? (
            <Users className="size-4 text-[var(--spa-amber)]" />
          ) : activeTarget.kind === 'group' ? (
            <Hash className="size-4 text-[var(--spa-cyan)]" />
          ) : (
            <span>{(title || '?').slice(0, 1).toUpperCase()}</span>
          )}
          {activeTarget.kind === 'dm' && (
            <PresenceDot
              state={liveDmPresence}
              size="sm"
              className="absolute -bottom-0.5 -right-0.5 ring-2 ring-[var(--spa-bg-deck)]"
            />
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] truncate">
              {title}
            </span>
            {activeTarget.kind === 'dm' && rankTitle && (
              <span className="hidden sm:inline-flex spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[var(--spa-text-secondary)] shrink-0">
                {rankTitle}
              </span>
            )}
            {isParty && (
              <span className="inline-flex spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase tracking-wider border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)] shrink-0">
                Squad
              </span>
            )}
            {activeTarget.kind === 'group' && (
              <span className="inline-flex spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase tracking-wider border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] bg-[var(--spa-cyan-dim)] shrink-0">
                Group
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 font-mono text-[10px] text-[var(--spa-text-secondary)] truncate">
            <span
              aria-label={wsConnected ? 'Uplink active' : 'Uplink syncing'}
              title={wsConnected ? 'Signal: Live' : 'Signal: Syncing'}
              className="inline-flex items-end gap-[2px] h-2.5 shrink-0"
            >
              {[1, 2, 3].map((bar) => (
                <span
                  key={bar}
                  style={{ height: `${bar * 3 + 1}px` }}
                  className={cn(
                    'w-[2px]',
                    bar <= activeBars
                      ? isE2ee
                        ? 'bg-[var(--spa-emerald)]'
                        : isParty
                          ? 'bg-[var(--spa-amber)]'
                          : 'bg-[var(--spa-cyan)]'
                      : 'bg-[var(--spa-border-dim)]'
                  )}
                />
              ))}
            </span>
            <span className="truncate spa-tabular">{subtitle}</span>
          </div>
        </div>
      </div>

      {/* Right Thread Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* Signal Mode Segmented Bar (Standard TLS vs E2EE for DMs) */}
        {activeTarget.kind === 'dm' && (
          <div
            role="group"
            aria-label="Encryption mode"
            className="inline-flex items-center p-0.5 spa-comms-segment-bar spa-chamfer-sm"
          >
            <button
              type="button"
              onClick={() => onSwitchDmMode('standard')}
              aria-pressed={activeTarget.mode === 'standard'}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase tracking-wider cursor-pointer spa-snap',
                activeTarget.mode === 'standard'
                  ? 'bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan-hot)] font-bold border border-[var(--spa-border-cyan)]'
                  : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              <Shield className="size-2.5" />
              <span>Standard</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchDmMode('e2ee')}
              aria-pressed={activeTarget.mode === 'e2ee'}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase tracking-wider cursor-pointer spa-snap',
                activeTarget.mode === 'e2ee'
                  ? 'bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)] font-bold border border-[var(--spa-border-emerald)]'
                  : 'border border-transparent text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              <Lock className="size-2.5" />
              <span>E2EE</span>
            </button>
          </div>
        )}

        {/* 1-Click Active Room Invite (when inside a room) or Open Lobby Picker Popover */}
        {activeRoom ? (
          <button
            type="button"
            disabled={sendingHeaderInvite}
            onClick={() => void handleQuickInviteToActiveRoom()}
            title={`Send invite to ${activeRoom.modeName || activeRoom.roomId} (${activeRoom.roomId})`}
            className={cn(
              'inline-flex items-center gap-1.5 w-fit h-7 px-2.5 spa-chamfer-sm border font-mono text-[10px] font-bold uppercase tracking-wider spa-snap cursor-pointer shrink-0 disabled:opacity-50',
              quickInviteSent
                ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                : 'border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] hover:bg-[rgba(255,176,0,0.24)] text-[var(--spa-amber-hot)]'
            )}
          >
            {quickInviteSent ? (
              <Check className="size-3 shrink-0" />
            ) : (
              <Rocket className="size-3 shrink-0" />
            )}
            <span>{quickInviteSent ? 'Invite Sent' : 'Invite to Room'}</span>
          </button>
        ) : (
          <Popover open={headerInviteOpen} onOpenChange={setHeaderInviteOpen}>
            <PopoverTrigger
              onClick={openHeaderLobbyPicker}
              title="Invite to Arena Lobby"
              aria-label="Invite to Arena Lobby"
              className="inline-flex items-center justify-center size-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-amber)] hover:bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] spa-snap cursor-pointer"
            >
              <Rocket className="size-3.5" />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-72 p-0 overflow-hidden spa-surface-bulkhead border border-[var(--spa-border-amber)]"
            >
              <div className="px-3 py-2 spa-hazard-hatch border-b border-[var(--spa-border-amber)] bg-[var(--spa-bg-deck)] flex items-center justify-between">
                <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                  <Rocket className="size-3.5" />
                  <span>Arena Lobby Invite</span>
                </span>
                <span className="spa-comms-chip px-1.5 py-0.5 text-[9px] text-[var(--spa-amber-hot)] border-[var(--spa-border-amber)]">
                  {headerRooms.length} OPEN
                </span>
              </div>

              <div className="p-2.5 flex flex-col gap-2">
                {loadingHeaderRooms ? (
                  <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] py-2">
                    Scanning open lobbies...
                  </div>
                ) : headerRooms.length > 0 ? (
                  <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
                    {headerRooms.map((rm) => (
                      <button
                        key={rm.roomId}
                        type="button"
                        onClick={() =>
                          void handleInvite(
                            rm.roomId,
                            rm.matchMode?.toUpperCase() || 'PVP',
                            rm.hostUsername ? `Host: ${rm.hostUsername}` : undefined
                          )
                        }
                        className="text-left px-2.5 py-1.5 spa-comms-row spa-surface-well border border-[var(--spa-border-dim)] hover:border-[var(--spa-border-amber)] hover:bg-[var(--spa-amber-dim)] cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold text-[var(--spa-amber-hot)]">
                          <span className="truncate">Room {rm.roomId}</span>
                          <span className="spa-tabular text-[10px] text-[var(--spa-text-secondary)] shrink-0">
                            {rm.humanCount}/{rm.humanCount + rm.aiCount + rm.openSlots}
                          </span>
                        </div>
                        <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
                          {rm.matchMode?.toUpperCase() || 'PVP'} · {rm.hostUsername || 'Open Lobby'}
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="text-[11px] font-mono text-[var(--spa-text-muted)]">
                    No active public rooms found. Enter a Room ID below:
                  </div>
                )}

                <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--spa-border-dim)]">
                  <Input
                    value={headerManualRoomId}
                    onChange={(e) => setHeaderManualRoomId(e.target.value)}
                    placeholder="Room ID..."
                    className="h-7 text-xs font-mono spa-input-deck"
                  />
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="xs"
                    disabled={!headerManualRoomId.trim() || sendingHeaderInvite}
                    onClick={() => {
                      const rid = headerManualRoomId.trim();
                      setHeaderManualRoomId('');
                      void handleInvite(rid);
                    }}
                  >
                    Send
                  </ChamferButton>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        )}

        {/* Pop Out to Lobby Dock */}
        {drawerMode && (
          <button
            type="button"
            onClick={onPopOutToDock}
            title="Pop Out to Lobby Dock"
            aria-label="Pop Out to Lobby Dock"
            className="inline-flex items-center justify-center size-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-cyan)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan-hot)] spa-snap cursor-pointer"
          >
            <PictureInPicture2 className="size-3.5" />
          </button>
        )}

        {/* Toggle Context Inspector */}
        <button
          type="button"
          onClick={onToggleInspector}
          title={inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}
          aria-pressed={inspectorOpen}
          className={cn(
            'inline-flex items-center justify-center size-8 spa-chamfer-sm border spa-snap cursor-pointer',
            inspectorOpen
              ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan-hot)] shadow-[var(--spa-shadow-focus-cyan)]'
              : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:text-[var(--spa-cyan-hot)]'
          )}
        >
          <Info className="size-3.5" />
        </button>
      </div>
    </header>
  );
};
