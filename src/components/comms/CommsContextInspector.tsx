// src/components/comms/CommsContextInspector.tsx
// Pane 3 (272px Collapsible Right Context Inspector) — Dynamically adapts to DM, Party, or Group.
// Absorbs squad management UI (Ready Check, Roster, Leader Kick/Promote, Invite, Leave) for Party.
import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Circle,
  Crown,
  Hash,
  Lock,
  LogOut,
  Shield,
  ShieldCheck,
  ShieldOff,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton } from '@/components/ui/tactical';
import {
  type CommsChannelSummary,
  type FriendsOverviewResponse,
  acceptFriendRequest,
  blockPlayer,
  declineOrCancelFriendRequest,
  fetchChannelDetail,
  inviteToChannel,
  kickChannelMember,
  leaveChannel,
  promoteChannelLeader,
  removeFriend,
  sendFriendRequest,
  setChannelMuted,
  setPartyReady,
  unblockPlayer,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import type { CommsThreadTarget } from '../../stores/useCommsUiStore';
import { PresenceDot, formatPresenceLabel } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

export interface CommsContextInspectorProps {
  playerId: number;
  target: CommsThreadTarget;
  peerInfo?: {
    playerId: number;
    username: string;
    rankTitle?: string;
    presenceStatus?: string;
    customStatus?: string;
  } | null;
  channel?: CommsChannelSummary | null;
  friendsOverview: FriendsOverviewResponse;
  canVerifySafetyNumber: boolean;
  onSwitchDmMode: (mode: 'standard' | 'e2ee') => void;
  onOpenSafetyNumber: () => void;
  onChannelMutated: () => void;
  onSocialMutated: () => void;
  onChannelLeft: () => void;
}

export const CommsContextInspector: React.FC<CommsContextInspectorProps> = ({
  playerId,
  target,
  peerInfo,
  channel,
  friendsOverview,
  canVerifySafetyNumber,
  onSwitchDmMode,
  onOpenSafetyNumber,
  onChannelMutated,
  onSocialMutated,
  onChannelLeft,
}) => {
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);

  const [detail, setDetail] = useState<CommsChannelSummary | null>(channel ?? null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(channel?.myIsMuted ?? false);

  const onChannelMutatedRef = useRef(onChannelMutated);
  onChannelMutatedRef.current = onChannelMutated;
  const onSocialMutatedRef = useRef(onSocialMutated);
  onSocialMutatedRef.current = onSocialMutated;
  const onChannelLeftRef = useRef(onChannelLeft);
  onChannelLeftRef.current = onChannelLeft;

  const channelId =
    target.kind === 'dm' ? channel?.id ?? target.channelId : target.channelId;

  useEffect(() => {
    setDetail(channel ?? null);
    setIsMuted(channel?.myIsMuted ?? false);
    setError(null);
  }, [channel]);

  // Hydrate full member roster for party/group channels
  useEffect(() => {
    if (target.kind === 'dm' || !channelId) return;
    let active = true;
    void fetchChannelDetail(channelId)
      .then((res) => {
        if (active) {
          setDetail(res);
          setIsMuted(res.myIsMuted);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [target.kind, channelId]);

  const refreshDetail = async () => {
    if (!channelId) return;
    try {
      const res = await fetchChannelDetail(channelId);
      setDetail(res);
      setIsMuted(res.myIsMuted);
    } catch {
      // Non-fatal
    }
  };

  const runAction = async (fn: () => Promise<unknown>, after?: () => void | Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await fn();
      await after?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  // --- DM INSPECTOR ---
  if (target.kind === 'dm') {
    const peerId = target.peerId;
    const friendRecord = friendsOverview.friends.find((f) => f.playerId === peerId);
    const incomingReq = friendsOverview.incomingRequests.find((r) => r.playerId === peerId);
    const outgoingReq = friendsOverview.outgoingRequests.find((r) => r.playerId === peerId);
    const blockedRecord = friendsOverview.blocked.find((b) => b.playerId === peerId);

    const username =
      peerInfo?.username ||
      friendRecord?.username ||
      channel?.peerUsername ||
      `Commander #${peerId}`;
    const rankTitle = peerInfo?.rankTitle || friendRecord?.rankTitle || channel?.peerRankTitle;
    const livePresence =
      presenceMap[peerId]?.effectiveState ??
      friendRecord?.presenceStatus ??
      peerInfo?.presenceStatus ??
      channel?.peerPresence ??
      'offline';
    const customStatus = (
      presenceMap[peerId]?.customStatus ??
      friendRecord?.customStatus ??
      peerInfo?.customStatus ??
      ''
    ).trim();

    const initial = username.slice(0, 1).toUpperCase();

    return (
      <aside className="w-[272px] shrink-0 border-l border-[var(--spa-border-dim)] bg-[rgba(5,9,17,0.94)] flex flex-col min-h-0">
        <div className="shrink-0 h-14 px-3.5 border-b border-[var(--spa-border-dim)] flex items-center justify-between">
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-slate-300">
            Commander Intel
          </span>
          <Badge
            variant="outline"
            className={cn(
              'text-[9px] font-mono rounded-none',
              target.mode === 'e2ee'
                ? 'border-emerald-500/50 text-emerald-300'
                : 'border-cyan-500/40 text-cyan-300'
            )}
          >
            {target.mode === 'e2ee' ? 'E2EE' : 'TLS'}
          </Badge>
        </div>

        <ScrollArea className="flex-1 min-h-0">
          <div className="p-4 flex flex-col gap-4">
            {/* Commander Identity */}
            <div className="flex flex-col items-center text-center gap-2">
              <div className="relative size-14 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center font-display text-lg font-bold text-cyan-100">
                <span>{initial}</span>
                <PresenceDot
                  state={livePresence}
                  size="md"
                  className="absolute bottom-0 right-0 ring-2 ring-[#050911]"
                />
              </div>
              <div className="min-w-0 w-full">
                <div className="font-display text-sm font-bold uppercase tracking-wider text-slate-100 truncate">
                  {username}
                </div>
                {rankTitle && (
                  <div className="font-mono text-[10px] text-amber-300/90 mt-0.5 truncate">
                    {rankTitle}
                  </div>
                )}
                <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                  {formatPresenceLabel(livePresence)}
                </div>
              </div>
              {customStatus && (
                <div className="w-full px-2.5 py-1.5 spa-surface-well spa-chamfer-sm border border-[var(--spa-border-dim)] font-mono text-[11px] text-slate-300 break-words">
                  &ldquo;{customStatus}&rdquo;
                </div>
              )}
            </div>

            {error && (
              <div className="px-2.5 py-1.5 rounded border border-rose-500/45 bg-rose-950/40 font-mono text-[10px] text-rose-200 flex items-center justify-between gap-1">
                <span className="truncate">{error}</span>
                <button type="button" onClick={() => setError(null)} className="cursor-pointer">
                  <X className="size-3" />
                </button>
              </div>
            )}

            {/* Encryption Mode Switch */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--spa-border-dim)]">
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-slate-400">
                Channel Encryption
              </span>
              <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-950 border border-slate-800 spa-chamfer-sm">
                <button
                  type="button"
                  onClick={() => onSwitchDmMode('standard')}
                  className={cn(
                    'flex items-center justify-center gap-1 py-1.5 font-mono text-[10px] uppercase cursor-pointer spa-snap',
                    target.mode === 'standard'
                      ? 'bg-[rgba(0,229,255,0.18)] text-cyan-200 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  <Shield className="size-3" />
                  <span>Standard</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchDmMode('e2ee')}
                  className={cn(
                    'flex items-center justify-center gap-1 py-1.5 font-mono text-[10px] uppercase cursor-pointer spa-snap',
                    target.mode === 'e2ee'
                      ? 'bg-[rgba(16,185,129,0.2)] text-emerald-200 font-bold'
                      : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  <Lock className="size-3" />
                  <span>E2EE</span>
                </button>
              </div>

              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                disabled={!canVerifySafetyNumber}
                onClick={onOpenSafetyNumber}
                className="w-full justify-center mt-1"
              >
                <ShieldCheck className="size-3.5" />
                <span>Verify Safety Number</span>
              </ChamferButton>
            </div>

            {/* Channel & Social Controls */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--spa-border-dim)]">
              <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-slate-400">
                Controls
              </span>

              {channelId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const next = !isMuted;
                    setIsMuted(next);
                    void runAction(
                      () => setChannelMuted(channelId, next),
                      () => onChannelMutatedRef.current()
                    ).catch(() => setIsMuted(!next));
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-2 spa-chamfer-sm border border-slate-800 bg-slate-950/75 hover:border-amber-400/50 text-xs font-mono text-slate-200 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {isMuted ? (
                      <BellOff className="size-3.5 text-amber-400" />
                    ) : (
                      <Bell className="size-3.5 text-slate-400" />
                    )}
                    <span>{isMuted ? 'Unmute Channel' : 'Mute Channel'}</span>
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {isMuted ? 'Muted' : 'Active'}
                  </span>
                </button>
              )}

              {friendRecord ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => removeFriend(peerId),
                      () => onSocialMutatedRef.current()
                    )
                  }
                  className="w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border border-slate-800 bg-slate-950/75 hover:border-amber-400/50 text-xs font-mono text-amber-200 cursor-pointer"
                >
                  <UserMinus className="size-3.5" />
                  <span>Remove Friend</span>
                </button>
              ) : incomingReq ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => acceptFriendRequest(peerId),
                      () => onSocialMutatedRef.current()
                    )
                  }
                  className="w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border border-emerald-500/45 bg-emerald-950/35 hover:bg-emerald-900/40 text-xs font-mono text-emerald-200 cursor-pointer"
                >
                  <Check className="size-3.5" />
                  <span>Accept Friend Request</span>
                </button>
              ) : outgoingReq ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => declineOrCancelFriendRequest(peerId),
                      () => onSocialMutatedRef.current()
                    )
                  }
                  className="w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border border-slate-800 bg-slate-950/75 text-xs font-mono text-slate-300 hover:text-amber-200 cursor-pointer"
                >
                  <X className="size-3.5" />
                  <span>Cancel Friend Request</span>
                </button>
              ) : !blockedRecord ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => sendFriendRequest(peerId),
                      () => onSocialMutatedRef.current()
                    )
                  }
                  className="w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border border-cyan-500/40 bg-cyan-950/30 hover:bg-cyan-900/40 text-xs font-mono text-cyan-200 cursor-pointer"
                >
                  <UserPlus className="size-3.5" />
                  <span>Add Friend</span>
                </button>
              ) : null}

              {blockedRecord ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => unblockPlayer(peerId),
                      () => onSocialMutatedRef.current()
                    )
                  }
                  className="w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border border-slate-700 bg-slate-950/80 hover:border-cyan-400/50 text-xs font-mono text-slate-200 cursor-pointer"
                >
                  <ShieldOff className="size-3.5 text-cyan-400" />
                  <span>Unblock Commander</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => blockPlayer(peerId),
                      () => {
                        onSocialMutatedRef.current();
                        onChannelMutatedRef.current();
                      }
                    )
                  }
                  className="w-full flex items-center gap-2 px-2.5 py-2 spa-chamfer-sm border border-rose-500/35 bg-rose-950/20 hover:bg-rose-950/45 text-xs font-mono text-rose-300 cursor-pointer"
                >
                  <Ban className="size-3.5" />
                  <span>Block Commander</span>
                </button>
              )}
            </div>
          </div>
        </ScrollArea>
      </aside>
    );
  }

  // --- PARTY OR GROUP INSPECTOR ---
  const isParty = target.kind === 'party';
  const activeChannel = detail ?? channel;
  const members = activeChannel?.members ?? [];
  const memberIds = new Set(members.map((m) => m.playerId));
  const invitableFriends = friendsOverview.friends.filter((f) => !memberIds.has(f.playerId));
  const isLeader = activeChannel?.myRole === 'leader';
  const myMember = members.find((m) => m.playerId === playerId);
  const myReady = myMember?.isReady ?? activeChannel?.myIsReady ?? false;
  const readyCount = members.filter((m) => m.isReady).length;

  return (
    <aside className="w-[272px] shrink-0 border-l border-[var(--spa-border-dim)] bg-[rgba(5,9,17,0.94)] flex flex-col min-h-0">
      <div className="shrink-0 h-14 px-3.5 border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {isParty ? (
            <Users className="size-4 text-amber-400 shrink-0" />
          ) : (
            <Hash className="size-4 text-cyan-400 shrink-0" />
          )}
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-slate-200 truncate">
            {isParty ? 'Battle Party' : 'Group Intel'}
          </span>
        </div>
        {activeChannel && (
          <Badge
            variant="outline"
            className={cn(
              'text-[9px] font-mono rounded-none shrink-0',
              isParty
                ? 'border-amber-500/45 text-amber-300'
                : 'border-cyan-500/45 text-cyan-300'
            )}
          >
            {isParty
              ? `${activeChannel.memberCount}/${activeChannel.maxMembers}`
              : `${activeChannel.memberCount}`}
          </Badge>
        )}
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3.5 flex flex-col gap-3.5">
          {/* Channel Title */}
          <div className="spa-surface-well spa-chamfer-sm p-2.5 border border-[var(--spa-border-dim)]">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-slate-100 truncate">
              {activeChannel?.name || (isParty ? 'Battle Party' : 'Group Channel')}
            </div>
            <div className="font-mono text-[10px] text-slate-400 mt-0.5">
              {isParty
                ? `${readyCount}/${members.length || activeChannel?.memberCount || 0} Squad Ready`
                : `${members.length || activeChannel?.memberCount || 0} Commanders`}
            </div>
          </div>

          {error && (
            <div className="px-2.5 py-1.5 rounded border border-rose-500/45 bg-rose-950/40 font-mono text-[10px] text-rose-200 flex items-center justify-between gap-1">
              <span className="truncate">{error}</span>
              <button type="button" onClick={() => setError(null)} className="cursor-pointer">
                <X className="size-3" />
              </button>
            </div>
          )}

          {/* Party Ready Check Toggle */}
          {isParty && activeChannel && (
            <ChamferButton
              type="button"
              variant={myReady ? 'primary' : 'telemetry'}
              size="sm"
              disabled={busy}
              onClick={() =>
                void runAction(
                  () => setPartyReady(activeChannel.id, !myReady),
                  async () => {
                    await refreshDetail();
                    onChannelMutatedRef.current();
                  }
                )
              }
              className="w-full justify-center"
            >
              {myReady ? (
                <CheckCircle2 className="size-3.5" />
              ) : (
                <Circle className="size-3.5" />
              )}
              <span>{myReady ? 'Ready Checked' : 'Ready Up'}</span>
            </ChamferButton>
          )}

          {/* Action Row: Invite Friends + Mute (Group) */}
          {activeChannel && (
            <div className="flex items-center gap-1.5">
              <Popover open={inviteOpen} onOpenChange={setInviteOpen}>
                <PopoverTrigger className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 spa-chamfer-sm border border-[var(--spa-border-cyan)] bg-[rgba(0,229,255,0.12)] hover:bg-[rgba(0,229,255,0.2)] font-mono text-[11px] text-cyan-200 cursor-pointer">
                  <UserPlus className="size-3.5" />
                  <span>{isParty ? 'Invite Friends' : 'Add Member'}</span>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-60 p-2.5 gap-2 border border-cyan-500/45"
                >
                  <div className="font-display text-xs font-bold uppercase text-cyan-200">
                    {isParty ? 'Invite Friend to Party' : 'Add Friend to Group'}
                  </div>
                  {invitableFriends.length === 0 ? (
                    <div className="font-mono text-[11px] text-slate-500 py-2">
                      No available friends to invite.
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
                      {invitableFriends.map((f) => (
                        <button
                          key={f.playerId}
                          type="button"
                          onClick={() => {
                            setInviteOpen(false);
                            void runAction(() => inviteToChannel(activeChannel.id, f.playerId));
                          }}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-slate-950/85 hover:bg-cyan-950/50 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-200 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <PresenceDot
                              state={
                                presenceMap[f.playerId]?.effectiveState ?? f.presenceStatus
                              }
                            />
                            <span className="truncate">{f.username}</span>
                          </span>
                          <UserPlus className="size-3 text-cyan-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                </PopoverContent>
              </Popover>

              {!isParty && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const next = !isMuted;
                    setIsMuted(next);
                    void runAction(
                      () => setChannelMuted(activeChannel.id, next),
                      () => onChannelMutatedRef.current()
                    ).catch(() => setIsMuted(!next));
                  }}
                  title={isMuted ? 'Unmute Group' : 'Mute Group'}
                  className="inline-flex items-center justify-center size-8 spa-chamfer-sm border border-slate-700 bg-slate-950 hover:border-amber-400/60 text-slate-300 cursor-pointer shrink-0"
                >
                  {isMuted ? (
                    <BellOff className="size-3.5 text-amber-400" />
                  ) : (
                    <Bell className="size-3.5" />
                  )}
                </button>
              )}
            </div>
          )}

          {/* Roster */}
          <div className="flex flex-col gap-1.5 pt-2 border-t border-[var(--spa-border-dim)]">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-slate-400">
              {isParty ? 'Squad Roster' : 'Members'} ({members.length})
            </span>

            <div className="flex flex-col gap-1">
              {members.map((m) => {
                const liveState =
                  presenceMap[m.playerId]?.effectiveState ?? m.presenceStatus;
                return (
                  <div
                    key={m.playerId}
                    className={cn(
                      'px-2.5 py-1.5 spa-chamfer-sm border flex items-center justify-between gap-1.5',
                      isParty && m.isReady
                        ? 'bg-emerald-950/30 border-emerald-500/45'
                        : 'bg-slate-950/75 border-slate-800/90'
                    )}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <PresenceDot state={liveState} />
                      {m.role === 'leader' && (
                        <Crown className="size-3 text-amber-400 shrink-0" />
                      )}
                      <span className="font-mono text-[11px] text-slate-100 truncate">
                        {m.username}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {isParty && m.isReady && (
                        <span className="px-1 py-0 rounded bg-emerald-500/20 font-mono text-[9px] font-bold text-emerald-300">
                          RDY
                        </span>
                      )}
                      {isParty && isLeader && m.playerId !== playerId && activeChannel && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () => promoteChannelLeader(activeChannel.id, m.playerId),
                                async () => {
                                  await refreshDetail();
                                  onChannelMutatedRef.current();
                                }
                              )
                            }
                            title="Promote to Party Leader"
                            className="p-0.5 text-slate-400 hover:text-amber-300 cursor-pointer"
                          >
                            <Crown className="size-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              void runAction(
                                () => kickChannelMember(activeChannel.id, m.playerId),
                                async () => {
                                  await refreshDetail();
                                  onChannelMutatedRef.current();
                                }
                              )
                            }
                            title="Kick from Party"
                            className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                          >
                            <UserX className="size-3" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Leave / Disband */}
          {activeChannel && (
            <div className="pt-2 border-t border-[var(--spa-border-dim)]">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () => leaveChannel(activeChannel.id),
                    () => onChannelLeftRef.current()
                  )
                }
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 spa-chamfer-sm border border-rose-500/40 bg-rose-950/25 hover:bg-rose-950/50 font-mono text-xs text-rose-300 cursor-pointer"
              >
                <LogOut className="size-3.5" />
                <span>
                  {isParty
                    ? isLeader && members.length <= 1
                      ? 'Disband Party'
                      : 'Leave Party'
                    : 'Leave Group'}
                </span>
              </button>
            </div>
          )}
        </div>
      </ScrollArea>
    </aside>
  );
};
