// src/components/comms/CommsActiveStrip.tsx
// Horizontal "Active Now" avatar strip for accepted friends with live presence rings
// and Instagram-style custom_status note pills.
import React, { useMemo } from 'react';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  type FriendEntry,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import { PresenceDot, formatPresenceLabel } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

export interface CommsActiveStripProps {
  friends: FriendEntry[];
  onSelectPeer: (peer: { playerId: number; username: string; rankTitle?: string }) => void;
}

const PRESENCE_SORT_PRIORITY: Record<string, number> = {
  in_lobby: 0,
  in_match: 1,
  online: 2,
  away: 3,
  dnd: 4,
};

function presenceRingClass(state: string): string {
  switch (state) {
    case 'in_lobby':
      return 'ring-cyan-400';
    case 'in_match':
      return 'ring-violet-400';
    case 'online':
      return 'ring-emerald-400';
    case 'away':
      return 'ring-amber-400';
    case 'dnd':
      return 'ring-rose-500';
    default:
      return 'ring-slate-700';
  }
}

export const CommsActiveStrip: React.FC<CommsActiveStripProps> = ({
  friends,
  onSelectPeer,
}) => {
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);

  const activeFriends = useMemo(() => {
    return friends
      .map((f) => {
        const live = presenceMap[f.playerId];
        const state = live?.effectiveState ?? f.presenceStatus ?? 'offline';
        const customStatus = (live?.customStatus ?? f.customStatus ?? '').trim();
        return { friend: f, state, customStatus };
      })
      .filter((item) => item.state !== 'offline')
      .sort((a, b) => {
        const pa = PRESENCE_SORT_PRIORITY[a.state] ?? 99;
        const pb = PRESENCE_SORT_PRIORITY[b.state] ?? 99;
        if (pa !== pb) return pa - pb;
        return a.friend.username.localeCompare(b.friend.username);
      });
  }, [friends, presenceMap]);

  if (activeFriends.length === 0) {
    return null;
  }

  return (
    <TooltipProvider delay={150}>
      <div className="shrink-0 border-b border-[var(--spa-border-dim)] bg-[rgba(7,12,22,0.68)]">
        <div className="px-2.5 pt-2 flex items-center justify-between">
          <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-slate-400">
            Active Now · {activeFriends.length}
          </span>
        </div>

        <div className="flex items-end gap-2.5 overflow-x-auto px-2.5 pt-4 pb-2.5">
          {activeFriends.map(({ friend, state, customStatus }) => {
            const initial = (friend.username || '?').slice(0, 1).toUpperCase();
            return (
              <Tooltip key={friend.playerId}>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      onClick={() =>
                        onSelectPeer({
                          playerId: friend.playerId,
                          username: friend.username,
                          rankTitle: friend.rankTitle,
                        })
                      }
                      className="group relative flex flex-col items-center gap-1 w-[54px] shrink-0 cursor-pointer focus:outline-none"
                    />
                  }
                >
                  {/* Instagram-style overlapping note pill */}
                  {customStatus && (
                    <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-10 max-w-[72px] truncate px-1.5 py-0.5 rounded-full bg-[#0f172a] border border-slate-700/90 text-[9px] font-mono text-slate-200 shadow-md leading-tight pointer-events-none">
                      {customStatus}
                    </span>
                  )}

                  {/* 44px Circular Avatar with live presence ring */}
                  <div
                    className={cn(
                      'relative size-[44px] rounded-full ring-2 ring-offset-2 ring-offset-[#050911] bg-slate-900 flex items-center justify-center font-display text-sm font-bold text-slate-100 transition-transform duration-150 group-hover:scale-105',
                      presenceRingClass(state)
                    )}
                  >
                    <span>{initial}</span>
                    <PresenceDot
                      state={state}
                      size="sm"
                      className="absolute -bottom-0.5 -right-0.5 ring-2 ring-[#050911]"
                    />
                  </div>

                  <span className="w-full truncate text-center font-mono text-[10px] text-slate-300 group-hover:text-cyan-200">
                    {friend.username}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[220px] font-mono text-[10px]">
                  <div className="font-bold text-slate-100">{friend.username}</div>
                  <div className="text-cyan-300">{formatPresenceLabel(state)}</div>
                  {customStatus && (
                    <div className="mt-0.5 text-slate-300 break-words">&ldquo;{customStatus}&rdquo;</div>
                  )}
                </TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      </div>
    </TooltipProvider>
  );
};
