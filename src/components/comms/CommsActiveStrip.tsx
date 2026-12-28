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

function presenceBorderClass(state: string): string {
  switch (state) {
    case 'in_lobby':
      return 'border-[var(--spa-cyan)] text-[var(--spa-cyan-hot)]';
    case 'in_match':
      return 'border-violet-400 text-violet-200';
    case 'online':
      return 'border-[var(--spa-emerald)] text-[var(--spa-text-primary)]';
    case 'away':
      return 'border-[var(--spa-amber)] text-[var(--spa-amber-hot)]';
    case 'dnd':
      return 'border-[var(--spa-danger)] text-rose-200';
    default:
      return 'border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)]';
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
      <div className="shrink-0 spa-comms-rail-divider bg-[var(--spa-bg-obsidian)]">
        <div className="px-2.5 pt-2 flex items-center justify-between">
          <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--spa-text-secondary)]">
            Active Squadmates
          </span>
          <span className="spa-comms-chip px-1.5 py-0.5 text-[9px] text-[var(--spa-emerald)] border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)]">
            {activeFriends.length}
          </span>
        </div>

        <div className="flex items-end gap-2 overflow-x-auto px-2.5 pt-4 pb-2.5">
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
                  {/* Hard-edged chamfered callout tag for custom status */}
                  {customStatus && (
                    <span className="absolute -top-3.5 left-1/2 -translate-x-1/2 z-10 max-w-[74px] truncate px-1.5 py-0.5 spa-chamfer-sm bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] text-[9px] font-mono text-[var(--spa-text-primary)] shadow-[var(--spa-shadow-hard)] leading-tight pointer-events-none">
                      {customStatus}
                    </span>
                  )}

                  {/* 42px Chamfered Tactical Emblem with high-contrast presence border */}
                  <div
                    className={cn(
                      'relative size-[42px] spa-chamfer-sm border-2 bg-[var(--spa-surface-well)] flex items-center justify-center font-display text-sm font-bold spa-snap group-hover:bg-[var(--spa-surface-bulkhead)]',
                      presenceBorderClass(state)
                    )}
                  >
                    <span>{initial}</span>
                    <PresenceDot
                      state={state}
                      size="sm"
                      className="absolute bottom-0.5 right-0.5 ring-2 ring-[var(--spa-bg-obsidian)]"
                    />
                  </div>

                  <span className="w-full truncate text-center font-mono text-[10px] text-[var(--spa-text-secondary)] group-hover:text-[var(--spa-cyan-hot)] spa-snap">
                    {friend.username}
                  </span>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="max-w-[220px] font-mono text-[10px]">
                  <div className="font-bold text-[var(--spa-text-primary)]">{friend.username}</div>
                  <div className="text-[var(--spa-cyan-hot)]">{formatPresenceLabel(state)}</div>
                  {customStatus && (
                    <div className="mt-0.5 text-[var(--spa-text-secondary)] break-words">
                      &ldquo;{customStatus}&rdquo;
                    </div>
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
