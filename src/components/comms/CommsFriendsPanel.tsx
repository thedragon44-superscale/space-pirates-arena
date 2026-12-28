// src/components/comms/CommsFriendsPanel.tsx
// Friends list (Online / All), Incoming & Outgoing Requests, Blocked list, and Commander Directory search.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  Lock,
  MessageSquare,
  Search,
  ShieldOff,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton } from '@/components/ui/tactical';
import { type E2EEUserDirectoryEntry, searchCommsUsers } from '../../services/commsService';
import {
  type FriendsOverviewResponse,
  acceptFriendRequest,
  blockPlayer,
  declineOrCancelFriendRequest,
  fetchFriendsOverview,
  inviteToChannel,
  removeFriend,
  sendFriendRequest,
  subscribeCommsWsEvents,
  unblockPlayer,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import { PresenceDot, formatPresenceLabel } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

type FriendsSubTab = 'online' | 'all' | 'pending' | 'blocked';

export interface CommsFriendsPanelProps {
  activePartyId?: number | null;
  compact?: boolean;
  onStartStandardDM: (peer: { playerId: number; username: string; rankTitle?: string }) => void;
  onStartE2EEDM: (peer: { playerId: number; username: string; rankTitle?: string }) => void;
}

export const CommsFriendsPanel: React.FC<CommsFriendsPanelProps> = ({
  activePartyId,
  compact = false,
  onStartStandardDM,
  onStartE2EEDM,
}) => {
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);

  const [subTab, setSubTab] = useState<FriendsSubTab>('online');
  const [overview, setOverview] = useState<FriendsOverviewResponse>({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    blocked: [],
  });
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // Commander Directory Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<E2EEUserDirectoryEntry[]>([]);
  const [searching, setSearching] = useState(false);

  const loadFriends = useCallback(async () => {
    try {
      const data = await fetchFriendsOverview();
      setOverview(data);
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Failed to load friends.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadFriends();
  }, [loadFriends]);

  useEffect(() => {
    return subscribeCommsWsEvents((frame) => {
      if (frame.type === 'friend.updated') {
        void loadFriends();
      }
    });
  }, [loadFriends]);

  // Debounced directory search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearching(false);
      return;
    }
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setSearching(true);
      searchCommsUsers(q, ctrl.signal)
        .then((res) => {
          if (!ctrl.signal.aborted) setSearchResults(res);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setSearchResults([]);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setSearching(false);
        });
    }, 260);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [searchQuery]);

  const effectivePresence = useCallback(
    (playerId: number, fallback?: string) =>
      presenceMap[playerId]?.effectiveState ?? fallback ?? 'offline',
    [presenceMap]
  );

  const effectiveCustomStatus = useCallback(
    (playerId: number, fallback?: string) =>
      presenceMap[playerId]?.customStatus ?? fallback ?? '',
    [presenceMap]
  );

  const onlineFriends = useMemo(
    () =>
      overview.friends.filter((f) => effectivePresence(f.playerId, f.presenceStatus) !== 'offline'),
    [overview.friends, effectivePresence]
  );

  const runAction = async (targetId: number, fn: () => Promise<void>, successMsg?: string) => {
    setBusyId(targetId);
    setFeedback(null);
    try {
      await fn();
      if (successMsg) setFeedback(successMsg);
      await loadFriends();
      if (searchQuery.trim()) {
        const res = await searchCommsUsers(searchQuery.trim());
        setSearchResults(res);
      }
    } catch (e) {
      setFeedback(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusyId(null);
    }
  };

  const pendingCount = overview.incomingRequests.length + overview.outgoingRequests.length;
  const visibleFriends = subTab === 'online' ? onlineFriends : overview.friends;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--spa-bg-obsidian)]">
      {/* Top Bar: Sub-tabs + Add Commander Search */}
      <div
        className={cn(
          'shrink-0 spa-comms-rail-divider bg-[var(--spa-bg-deck)] flex flex-col gap-2',
          compact ? 'p-2' : 'p-3 gap-2.5'
        )}
      >
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div
            className={cn(
              'grid grid-cols-4 gap-0.5 p-0.5 spa-comms-segment-bar spa-chamfer-sm',
              compact && 'w-full'
            )}
          >
            {(
              [
                ['online', compact ? `On (${onlineFriends.length})` : `Online (${onlineFriends.length})`],
                ['all', `All (${overview.friends.length})`],
                ['pending', compact ? `Req (${pendingCount})` : `Pending (${pendingCount})`],
                ['blocked', compact ? `Blk (${overview.blocked.length})` : `Blocked (${overview.blocked.length})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSubTab(key)}
                className={cn(
                  'spa-chamfer-sm border font-mono spa-tabular uppercase cursor-pointer spa-snap text-center truncate',
                  compact ? 'px-1 py-1 text-[9px]' : 'px-2.5 py-1 text-[10px]',
                  subTab === key
                    ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] font-bold'
                    : 'border-transparent text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                {label}
              </button>
            ))}
          </div>

          <div className={cn('relative', compact ? 'w-full' : 'w-full sm:w-64')}>
            <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Find commander to add or DM..."
              className="h-8 pl-8 pr-7 text-xs font-mono spa-input-deck"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <div className="px-2.5 py-1.5 spa-surface-well spa-comms-signal-cyan border border-[var(--spa-border-cyan)] font-mono text-[10px] text-[var(--spa-cyan-hot)] flex items-center justify-between gap-2">
            <span className="truncate">{feedback}</span>
            <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer shrink-0">
              <X className="size-3" />
            </button>
          </div>
        )}
      </div>

      <ScrollArea className="flex-1 min-h-0 p-2.5">
        <div className="max-w-4xl mx-auto flex flex-col gap-1.5">
          {/* Directory Search Results */}
          {searchQuery.trim() ? (
            <>
              <div className="text-[9px] font-mono spa-tabular uppercase tracking-[0.16em] text-[var(--spa-cyan-hot)] px-1">
                {searching ? 'Scanning Fleet Directory...' : `Directory Results (${searchResults.length})`}
              </div>
              {searchResults.map((u) => {
                const pState = effectivePresence(u.playerId, u.presenceStatus);
                return (
                  <div
                    key={u.playerId}
                    className="p-2.5 spa-surface-well spa-comms-row border border-[var(--spa-border-dim)] hover:border-[var(--spa-border-cyan)] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PresenceDot state={pState} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {u.username}
                          </span>
                          {u.rankTitle && (
                            <Badge variant="outline" className="text-[9px] font-mono border-slate-700 text-slate-400">
                              {u.rankTitle}
                            </Badge>
                          )}
                          {u.hasE2eeKey && (
                            <Badge variant="outline" className="text-[9px] font-mono border-emerald-500/40 text-emerald-300">
                              <Lock className="size-2.5 mr-0.5" />
                              E2EE
                            </Badge>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          {formatPresenceLabel(pState)}
                          {u.customStatus ? ` · ${u.customStatus}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {u.relationshipStatus !== 'blocked' && (
                        <ChamferButton
                          type="button"
                          variant="telemetry"
                          size="xs"
                          onClick={() =>
                            onStartStandardDM({
                              playerId: u.playerId,
                              username: u.username,
                              rankTitle: u.rankTitle,
                            })
                          }
                        >
                          <MessageSquare className="size-3" />
                          <span>DM</span>
                        </ChamferButton>
                      )}
                      {u.relationshipStatus === 'none' && (
                        <ChamferButton
                          type="button"
                          variant="primary"
                          size="xs"
                          disabled={busyId === u.playerId}
                          onClick={() =>
                            void runAction(
                              u.playerId,
                              async () => {
                                await sendFriendRequest(u.playerId);
                              },
                              `Friend request sent to ${u.username}.`
                            )
                          }
                        >
                          <UserPlus className="size-3" />
                          <span>Add Friend</span>
                        </ChamferButton>
                      )}
                      {u.relationshipStatus === 'pending_in' && (
                        <ChamferButton
                          type="button"
                          variant="primary"
                          size="xs"
                          disabled={busyId === u.playerId}
                          onClick={() =>
                            void runAction(
                              u.playerId,
                              () => acceptFriendRequest(u.playerId),
                              `Accepted ${u.username}'s friend request.`
                            )
                          }
                        >
                          <Check className="size-3" />
                          <span>Accept</span>
                        </ChamferButton>
                      )}
                      {u.relationshipStatus === 'pending_out' && (
                        <Badge variant="outline" className="text-[10px] font-mono border-amber-500/40 text-amber-300">
                          Request Sent
                        </Badge>
                      )}
                      {u.relationshipStatus === 'friend' && (
                        <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/40 text-emerald-300">
                          Friends
                        </Badge>
                      )}
                      {u.relationshipStatus === 'blocked' && (
                        <Badge variant="outline" className="text-[10px] font-mono border-rose-500/40 text-rose-300">
                          Blocked
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
              {!searching && searchResults.length === 0 && (
                <div className="py-8 text-center font-mono text-xs text-slate-500">
                  No commanders matching &quot;{searchQuery}&quot;.
                </div>
              )}
            </>
          ) : loading ? (
            <div className="py-10 text-center font-mono text-xs text-slate-400">
              Loading friends roster...
            </div>
          ) : subTab === 'online' || subTab === 'all' ? (
            visibleFriends.length === 0 ? (
              <div className="py-10 text-center font-mono text-xs text-slate-500">
                {subTab === 'online'
                  ? 'No friends currently online. Switch to "All" or search above to add commanders.'
                  : 'No friends yet. Search for a commander above to send a friend request.'}
              </div>
            ) : (
              visibleFriends.map((f) => {
                const pState = effectivePresence(f.playerId, f.presenceStatus);
                const cStatus = effectiveCustomStatus(f.playerId, f.customStatus);
                return (
                  <div
                    key={f.playerId}
                    className="p-2.5 spa-surface-well spa-comms-row border border-[var(--spa-border-dim)] hover:border-[var(--spa-border-cyan)] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PresenceDot state={pState} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {f.username}
                          </span>
                          {f.rankTitle && (
                            <Badge variant="outline" className="text-[9px] font-mono border-slate-700 text-slate-400">
                              {f.rankTitle}
                            </Badge>
                          )}
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 truncate">
                          {formatPresenceLabel(pState)}
                          {cStatus ? ` · ${cStatus}` : ''}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <ChamferButton
                        type="button"
                        variant="telemetry"
                        size="xs"
                        onClick={() =>
                          onStartStandardDM({
                            playerId: f.playerId,
                            username: f.username,
                            rankTitle: f.rankTitle,
                          })
                        }
                        title="Standard TLS Direct Message"
                      >
                        <MessageSquare className="size-3" />
                        <span>Message</span>
                      </ChamferButton>
                      {f.hasE2eeKey && (
                        <ChamferButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            onStartE2EEDM({
                              playerId: f.playerId,
                              username: f.username,
                              rankTitle: f.rankTitle,
                            })
                          }
                          title="Open Opt-In E2EE Secret Chat"
                        >
                          <Lock className="size-3 text-emerald-400" />
                        </ChamferButton>
                      )}
                      {activePartyId && (
                        <ChamferButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={busyId === f.playerId}
                          onClick={() =>
                            void runAction(
                              f.playerId,
                              async () => {
                                await inviteToChannel(activePartyId, f.playerId);
                              },
                              `Party invite sent to ${f.username}.`
                            )
                          }
                          title="Invite to Active Party"
                        >
                          <Users className="size-3 text-amber-300" />
                        </ChamferButton>
                      )}
                      <button
                        type="button"
                        disabled={busyId === f.playerId}
                        onClick={() =>
                          void runAction(
                            f.playerId,
                            () => removeFriend(f.playerId),
                            `Removed ${f.username} from friends.`
                          )
                        }
                        className="p-1.5 text-slate-400 hover:text-amber-300 cursor-pointer"
                        title="Remove Friend"
                      >
                        <UserMinus className="size-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === f.playerId}
                        onClick={() =>
                          void runAction(
                            f.playerId,
                            () => blockPlayer(f.playerId),
                            `Blocked ${f.username}.`
                          )
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                        title="Block Commander"
                      >
                        <Ban className="size-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : subTab === 'pending' ? (
            <div className="flex flex-col gap-4">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-300 mb-1.5 px-1">
                  Incoming Requests ({overview.incomingRequests.length})
                </div>
                {overview.incomingRequests.length === 0 ? (
                  <div className="py-4 text-center font-mono text-xs text-slate-500">
                    No incoming friend requests.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {overview.incomingRequests.map((req) => (
                      <div
                        key={req.playerId}
                        className="p-2.5 spa-chamfer-sm border border-emerald-500/35 bg-emerald-950/20 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100 truncate">
                            {req.username}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {req.rankTitle || 'Commander'} · Wants to connect
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <ChamferButton
                            type="button"
                            variant="primary"
                            size="xs"
                            disabled={busyId === req.playerId}
                            onClick={() =>
                              void runAction(
                                req.playerId,
                                () => acceptFriendRequest(req.playerId),
                                `You and ${req.username} are now friends.`
                              )
                            }
                          >
                            <Check className="size-3" />
                            <span>Accept</span>
                          </ChamferButton>
                          <ChamferButton
                            type="button"
                            variant="ghost"
                            size="xs"
                            disabled={busyId === req.playerId}
                            onClick={() =>
                              void runAction(req.playerId, () =>
                                declineOrCancelFriendRequest(req.playerId)
                              )
                            }
                          >
                            <X className="size-3" />
                            <span>Decline</span>
                          </ChamferButton>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300 mb-1.5 px-1">
                  Outgoing Requests ({overview.outgoingRequests.length})
                </div>
                {overview.outgoingRequests.length === 0 ? (
                  <div className="py-4 text-center font-mono text-xs text-slate-500">
                    No outgoing friend requests.
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    {overview.outgoingRequests.map((req) => (
                      <div
                        key={req.playerId}
                        className="p-2.5 spa-chamfer-sm border border-slate-800 bg-slate-950/70 flex items-center justify-between gap-2"
                      >
                        <div className="text-xs font-semibold text-slate-200 truncate">
                          {req.username}
                        </div>
                        <ChamferButton
                          type="button"
                          variant="ghost"
                          size="xs"
                          disabled={busyId === req.playerId}
                          onClick={() =>
                            void runAction(req.playerId, () =>
                              declineOrCancelFriendRequest(req.playerId)
                            )
                          }
                        >
                          Cancel
                        </ChamferButton>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : overview.blocked.length === 0 ? (
            <div className="py-10 text-center font-mono text-xs text-slate-500">
              No blocked commanders.
            </div>
          ) : (
            overview.blocked.map((b) => (
              <div
                key={b.playerId}
                className="p-2.5 spa-chamfer-sm border border-rose-500/30 bg-rose-950/15 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-200 truncate">{b.username}</div>
                  <div className="text-[10px] font-mono text-slate-500">
                    Blocked {new Date(b.blockedAt).toLocaleDateString()}
                  </div>
                </div>
                <ChamferButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={busyId === b.playerId}
                  onClick={() =>
                    void runAction(
                      b.playerId,
                      () => unblockPlayer(b.playerId),
                      `Unblocked ${b.username}.`
                    )
                  }
                >
                  <ShieldOff className="size-3" />
                  <span>Unblock</span>
                </ChamferButton>
              </div>
            ))
          )}
        </div>
      </ScrollArea>
    </div>
  );
};
