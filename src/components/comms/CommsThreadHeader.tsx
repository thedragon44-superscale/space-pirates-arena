// src/components/comms/CommsThreadHeader.tsx
import React, { useState } from 'react';
import { Hash, Info, Lock, PictureInPicture2, Rocket, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChamferButton } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { type SPARoomSummary, fetchSPARooms } from '../../services/spaService';
import type { CommsThreadTarget } from '../../stores/useCommsUiStore';
import { PresenceDot } from './CommsPresenceControls';

export interface CommsThreadHeaderProps {
  activeTarget: CommsThreadTarget;
  title: string;
  subtitle: string;
  liveDmPresence?: string;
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
  liveDmPresence,
  drawerMode,
  inspectorOpen,
  onToggleInspector,
  onSwitchDmMode,
  onSendLobbyInvite,
  onPopOutToDock,
}) => {
  const [headerInviteOpen, setHeaderInviteOpen] = useState(false);
  const [headerRooms, setHeaderRooms] = useState<SPARoomSummary[]>([]);
  const [loadingHeaderRooms, setLoadingHeaderRooms] = useState(false);
  const [headerManualRoomId, setHeaderManualRoomId] = useState('');
  const [sendingHeaderInvite, setSendingHeaderInvite] = useState(false);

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

  return (
    <header className="shrink-0 h-14 px-3.5 border-b border-[var(--spa-border-dim)] bg-[rgba(7,12,22,0.94)] flex items-center justify-between gap-2">
      {/* Left Identity */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="relative size-9 rounded-full bg-slate-900 border border-slate-700/90 flex items-center justify-center font-display text-xs font-bold text-cyan-100 shrink-0">
          {activeTarget.kind === 'party' ? (
            <Users className="size-4 text-amber-300" />
          ) : activeTarget.kind === 'group' ? (
            <Hash className="size-4 text-cyan-300" />
          ) : (
            <span>{(title || '?').slice(0, 1).toUpperCase()}</span>
          )}
          {activeTarget.kind === 'dm' && (
            <PresenceDot
              state={liveDmPresence}
              size="sm"
              className="absolute -bottom-0.5 -right-0.5 ring-2 ring-[#070c16]"
            />
          )}
        </div>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-display text-sm font-bold uppercase tracking-wider text-slate-100 truncate">
              {title}
            </span>
            {activeTarget.kind === 'dm' && activeTarget.mode === 'e2ee' && (
              <Badge
                variant="outline"
                className="h-4 px-1.5 rounded-none font-mono text-[9px] border-emerald-500/50 text-emerald-300 gap-0.5 shrink-0"
              >
                <Lock className="size-2.5" />
                E2EE
              </Badge>
            )}
          </div>
          <div className="font-mono text-[10px] text-slate-400 truncate">{subtitle}</div>
        </div>
      </div>

      {/* Right Thread Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* DM Mode Switch (DMs only) */}
        {activeTarget.kind === 'dm' && (
          <div className="inline-flex items-center p-0.5 bg-slate-950 border border-slate-800 spa-chamfer-sm">
            <button
              type="button"
              onClick={() => onSwitchDmMode('standard')}
              className={cn(
                'px-2 py-1 font-mono text-[10px] uppercase cursor-pointer spa-snap',
                activeTarget.mode === 'standard'
                  ? 'bg-[rgba(0,229,255,0.18)] text-cyan-200 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              )}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => onSwitchDmMode('e2ee')}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase cursor-pointer spa-snap',
                activeTarget.mode === 'e2ee'
                  ? 'bg-[rgba(16,185,129,0.2)] text-emerald-200 font-bold'
                  : 'text-slate-400 hover:text-slate-200'
              )}
            >
              <Lock className="size-2.5" />
              <span>E2EE</span>
            </button>
          </div>
        )}

        {/* Invite to Lobby Popover */}
        <Popover open={headerInviteOpen} onOpenChange={setHeaderInviteOpen}>
          <PopoverTrigger
            onClick={openHeaderLobbyPicker}
            title="Invite to Arena Lobby"
            className="inline-flex items-center justify-center size-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-amber-400/70 text-amber-300 spa-snap cursor-pointer"
          >
            <Rocket className="size-3.5" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-72 p-3 gap-2.5 border border-amber-500/40">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
              Invite to Arena Lobby
            </div>
            {loadingHeaderRooms ? (
              <div className="text-[11px] font-mono text-slate-400 py-2">
                Scanning open lobbies...
              </div>
            ) : headerRooms.length > 0 ? (
              <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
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
                    className="text-left px-2 py-1.5 spa-chamfer-sm border border-slate-800 hover:border-amber-400/60 bg-slate-950/80 cursor-pointer"
                  >
                    <div className="text-xs font-mono font-bold text-amber-200">
                      Room {rm.roomId} ({rm.humanCount}/
                      {rm.humanCount + rm.aiCount + rm.openSlots})
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 truncate">
                      {rm.matchMode?.toUpperCase() || 'PVP'} · {rm.hostUsername || 'Open Lobby'}
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-[11px] font-mono text-slate-500">
                No active public rooms found. Enter a Room ID below:
              </div>
            )}

            <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800">
              <Input
                value={headerManualRoomId}
                onChange={(e) => setHeaderManualRoomId(e.target.value)}
                placeholder="Room ID..."
                className="h-7 text-xs font-mono bg-slate-950 border-slate-700"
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
          </PopoverContent>
        </Popover>

        {/* Pop Out to Lobby Dock */}
        {drawerMode && (
          <button
            type="button"
            onClick={onPopOutToDock}
            title="Pop Out to Lobby Dock"
            aria-label="Pop Out to Lobby Dock"
            className="inline-flex items-center justify-center size-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-cyan)] text-slate-300 hover:text-cyan-200 spa-snap cursor-pointer"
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
              ? 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-cyan)] text-cyan-200'
              : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-slate-300 hover:border-[var(--spa-border-cyan)] hover:text-cyan-200'
          )}
        >
          <Info className="size-3.5" />
        </button>
      </div>
    </header>
  );
};
