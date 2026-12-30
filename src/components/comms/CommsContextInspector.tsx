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
  Rocket,
  Shield,
  ShieldCheck,
  ShieldOff,
  UserMinus,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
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
  subscribeCommsWsEvents,
  unblockPlayer,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import { type CommsThreadTarget, useCommsUiStore } from '../../stores/useCommsUiStore';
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
  onInvitePeerToRoom?: (peerId: number) => Promise<void>;
  onInvitePartyToRoom?: () => Promise<void>;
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
  onInvitePeerToRoom,
  onInvitePartyToRoom,
}) => {
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);
  const activeRoom = useCommsUiStore((s) => s.activeRoom);

  const [detail, setDetail] = useState<CommsChannelSummary | null>(channel ?? null);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isMuted, setIsMuted] = useState<boolean>(channel?.myIsMuted ?? false);
  const [roomInviteSent, setRoomInviteSent] = useState(false);

  const onChannelMutatedRef = useRef(onChannelMutated);
  onChannelMutatedRef.current = onChannelMutated;
  const onSocialMutatedRef = useRef(onSocialMutated);
  onSocialMutatedRef.current = onSocialMutated;
  const onChannelLeftRef = useRef(onChannelLeft);
  onChannelLeftRef.current = onChannelLeft;

  const channelId =
    target.kind === 'dm' ? channel?.id ?? target.channelId : target.channelId;

  useEffect(() => {
    setDetail((prev) => {
      if (!channel) return null;
      if (prev && prev.id === channel.id) {
        return {
          ...channel,
          members: channel.members?.length ? channel.members : prev.members,
        };
      }
      return channel;
    });
    setIsMuted(channel?.myIsMuted ?? false);
    setError(null);
  }, [channel]);

  // Hydrate full member roster for party/group channels and keep live on memberCount / channel.updated changes
  const channelMemberCount = channel?.memberCount;
  useEffect(() => {
    if (target.kind === 'dm' || !channelId) return;
    let active = true;
    const hydrate = () => {
      void fetchChannelDetail(channelId)
        .then((res) => {
          if (active) {
            setDetail(res);
            setIsMuted(res.myIsMuted);
          }
        })
        .catch(() => {});
    };

    hydrate();

    const unsub = subscribeCommsWsEvents((frame) => {
      if (frame.type !== 'channel.updated') return;
      if (Number(frame.channelId) !== channelId) return;
      if (Boolean(frame.disbanded)) return;
      hydrate();
    });

    return () => {
      active = false;
      unsub();
    };
  }, [target.kind, channelId, channelMemberCount]);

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

  const runAction = async (
    fn: () => Promise<unknown>,
    after?: () => void | Promise<void>,
    onError?: () => void
  ): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      await fn();
      await after?.();
      return true;
    } catch (e) {
      onError?.();
      setError(e instanceof Error ? e.message : 'Action failed.');
      return false;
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
      <aside className="w-[272px] shrink-0 border-l border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-col min-h-0">
        <div
          className={cn(
            'shrink-0 h-14 px-3.5 spa-comms-rail-divider bg-[var(--spa-surface-bulkhead)] flex items-center justify-between',
            target.mode === 'e2ee' ? 'spa-comms-signal-emerald' : 'spa-comms-signal-cyan'
          )}
        >
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)]">
            Commander Intel
          </span>
          <span
            className={cn(
              'spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase',
              target.mode === 'e2ee'
                ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                : 'border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] bg-[var(--spa-cyan-dim)]'
            )}
          >
            {target.mode === 'e2ee' ? 'E2EE' : 'TLS'}
          </span>
        </div>

        <ScrollArea className="flex-1 min-h-0">
          <div className="p-3 flex flex-col gap-3">
            {/* Commander Identity Well */}
            <div className="spa-surface-well p-3 flex flex-col items-center text-center gap-2">
              <div
                className={cn(
                  'relative size-14 spa-chamfer-sm bg-[var(--spa-bg-deck)] border-2 flex items-center justify-center font-display text-lg font-bold',
                  target.mode === 'e2ee'
                    ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                    : 'border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)]'
                )}
              >
                <span>{initial}</span>
                <PresenceDot
                  state={livePresence}
                  size="md"
                  className="absolute bottom-0.5 right-0.5 ring-2 ring-[var(--spa-bg-deck)]"
                />
              </div>
              <div className="min-w-0 w-full">
                <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                  {username}
                </div>
                {rankTitle && (
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--spa-amber-hot)] mt-0.5 truncate">
                    {rankTitle}
                  </div>
                )}
                <div className="font-mono text-[10px] text-[var(--spa-text-secondary)] mt-0.5">
                  {formatPresenceLabel(livePresence)}
                </div>
              </div>
              {customStatus && (
                <div className="w-full px-2.5 py-1.5 bg-[var(--spa-bg-deck)] spa-chamfer-sm border border-[var(--spa-border-dim)] font-mono text-[10px] text-[var(--spa-text-secondary)] break-words">
                  &ldquo;{customStatus}&rdquo;
                </div>
              )}
            </div>

            {error && (
              <div className="px-2.5 py-1.5 spa-surface-well spa-comms-signal-danger border border-[var(--spa-border-danger)] font-mono text-[10px] text-rose-200 flex items-center justify-between gap-1">
                <span className="truncate">{error}</span>
                <button type="button" onClick={() => setError(null)} className="cursor-pointer">
                  <X className="size-3" />
                </button>
              </div>
            )}

            {/* Encryption Mode Section */}
            <div className="spa-surface-well p-2.5 flex flex-col gap-2">
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--spa-text-secondary)]">
                Channel Encryption
              </span>
              <div className="grid grid-cols-2 gap-1 p-0.5 spa-comms-segment-bar spa-chamfer-sm">
                <button
                  type="button"
                  onClick={() => onSwitchDmMode('standard')}
                  className={cn(
                    'flex items-center justify-center gap-1 py-1.5 border font-mono text-[10px] uppercase cursor-pointer spa-snap',
                    target.mode === 'standard'
                      ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] font-bold'
                      : 'border-transparent text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                  )}
                >
                  <Shield className="size-3" />
                  <span>Standard</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSwitchDmMode('e2ee')}
                  className={cn(
                    'flex items-center justify-center gap-1 py-1.5 border font-mono text-[10px] uppercase cursor-pointer spa-snap',
                    target.mode === 'e2ee'
                      ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-bold'
                      : 'border-transparent text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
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
                className="w-full justify-center"
              >
                <ShieldCheck className="size-3.5 text-[var(--spa-emerald)]" />
                <span>Verify Safety Number</span>
              </ChamferButton>
            </div>

            {/* Channel & Social Controls */}
            <div className="spa-surface-well p-2.5 flex flex-col gap-1.5">
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--spa-text-secondary)] mb-0.5">
                Channel &amp; Social
              </span>

              {activeRoom && onInvitePeerToRoom && (
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="xs"
                  disabled={busy}
                  onClick={() =>
                    void runAction(
                      () => onInvitePeerToRoom(peerId),
                      () => {
                        setRoomInviteSent(true);
                        setTimeout(() => setRoomInviteSent(false), 1600);
                      }
                    )
                  }
                  className="w-fit"
                >
                  {roomInviteSent ? (
                    <Check className="size-3" />
                  ) : (
                    <Rocket className="size-3" />
                  )}
                  <span>{roomInviteSent ? 'Room Invite Sent' : 'Invite to Current Room'}</span>
                </ChamferButton>
              )}

              {channelId && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (busy) return;
                    const next = !isMuted;
                    setIsMuted(next);
                    void runAction(
                      () => setChannelMuted(channelId, next),
                      () => onChannelMutatedRef.current(),
                      () => setIsMuted(!next)
                    );
                  }}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] hover:border-[var(--spa-border-amber)] text-[11px] font-mono text-[var(--spa-text-primary)] spa-snap cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {isMuted ? (
                      <BellOff className="size-3.5 text-[var(--spa-amber)]" />
                    ) : (
                      <Bell className="size-3.5 text-[var(--spa-text-secondary)]" />
                    )}
                    <span>{isMuted ? 'Unmute Channel' : 'Mute Channel'}</span>
                  </span>
                  <span className="text-[9px] uppercase text-[var(--spa-text-muted)]">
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
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] hover:border-[var(--spa-border-amber)] text-[11px] font-mono text-[var(--spa-amber-hot)] spa-snap cursor-pointer"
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
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm border border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] hover:bg-[rgba(34,245,158,0.22)] text-[11px] font-mono text-[var(--spa-emerald)] spa-snap cursor-pointer"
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
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[11px] font-mono text-[var(--spa-text-secondary)] hover:text-[var(--spa-amber-hot)] spa-snap cursor-pointer"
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
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] hover:bg-[rgba(0,229,255,0.22)] text-[11px] font-mono text-[var(--spa-cyan-hot)] spa-snap cursor-pointer"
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
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] hover:border-[var(--spa-border-cyan)] text-[11px] font-mono text-[var(--spa-text-primary)] spa-snap cursor-pointer"
                >
                  <ShieldOff className="size-3.5 text-[var(--spa-cyan)]" />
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
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] hover:bg-[rgba(255,59,92,0.24)] text-[11px] font-mono text-rose-200 spa-snap cursor-pointer"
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
    <aside className="w-[272px] shrink-0 border-l border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-col min-h-0">
      <div
        className={cn(
          'shrink-0 h-14 px-3.5 spa-comms-rail-divider bg-[var(--spa-surface-bulkhead)] flex items-center justify-between gap-2',
          isParty ? 'spa-comms-signal-amber' : 'spa-comms-signal-cyan'
        )}
      >
        <div className="flex items-center gap-2 min-w-0">
          {isParty ? (
            <Users className="size-4 text-[var(--spa-amber)] shrink-0" />
          ) : (
            <Hash className="size-4 text-[var(--spa-cyan)] shrink-0" />
          )}
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)] truncate">
            {isParty ? 'Battle Party' : 'Group Intel'}
          </span>
        </div>
        {activeChannel && (
          <span
            className={cn(
              'spa-comms-chip px-1.5 py-0.5 text-[9px] shrink-0',
              isParty
                ? 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)]'
                : 'border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] bg-[var(--spa-cyan-dim)]'
            )}
          >
            {isParty
              ? `${activeChannel.memberCount}/${activeChannel.maxMembers}`
              : `${activeChannel.memberCount}`}
          </span>
        )}
      </div>

      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3 flex flex-col gap-3">
          {/* Channel Telemetry Well */}
          <div
            className={cn(
              'spa-surface-well p-2.5 flex flex-col gap-1.5',
              isParty ? 'spa-comms-signal-amber' : 'spa-comms-signal-cyan'
            )}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                {activeChannel?.name || (isParty ? 'Battle Party' : 'Group Channel')}
              </div>
              {isParty && (
                <span className="spa-comms-chip px-1.5 py-0.5 border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[9px] font-bold text-[var(--spa-emerald)] shrink-0">
                  {readyCount}/{members.length || activeChannel?.memberCount || 0} RDY
                </span>
              )}
            </div>
            <div className="spa-tabular text-[10px] text-[var(--spa-text-secondary)]">
              {isParty
                ? isLeader
                  ? 'Role: Squad Leader · Tactical Uplink'
                  : 'Role: Squad Member · Tactical Uplink'
                : `${members.length || activeChannel?.memberCount || 0} Commanders Active`}
            </div>
          </div>

          {error && (
            <div className="px-2.5 py-1.5 spa-surface-well spa-comms-signal-danger border border-[var(--spa-border-danger)] font-mono text-[10px] text-rose-200 flex items-center justify-between gap-1">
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
                <PopoverTrigger className="flex-1 inline-flex items-center justify-center gap-1.5 h-8 px-2.5 spa-chamfer-sm border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] hover:bg-[rgba(0,229,255,0.22)] font-mono text-[11px] text-[var(--spa-cyan-hot)] spa-snap cursor-pointer">
                  <UserPlus className="size-3.5" />
                  <span>{isParty ? 'Invite Friends' : 'Add Member'}</span>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-60 p-2.5 gap-2 spa-surface-bulkhead border border-[var(--spa-border-cyan)]"
                >
                  <div className="font-display text-xs font-bold uppercase text-[var(--spa-cyan-hot)]">
                    {isParty ? 'Invite Friend to Party' : 'Add Friend to Group'}
                  </div>
                  {invitableFriends.length === 0 ? (
                    <div className="font-mono text-[11px] text-[var(--spa-text-muted)] py-2">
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
                          className="flex items-center justify-between gap-2 px-2 py-1.5 spa-surface-well hover:bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-dim)] hover:border-[var(--spa-border-cyan)] text-xs font-mono text-[var(--spa-text-primary)] spa-snap cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <PresenceDot
                              state={
                                presenceMap[f.playerId]?.effectiveState ?? f.presenceStatus
                              }
                            />
                            <span className="truncate">{f.username}</span>
                          </span>
                          <UserPlus className="size-3 text-[var(--spa-cyan)] shrink-0" />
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
                    if (busy) return;
                    const next = !isMuted;
                    setIsMuted(next);
                    void runAction(
                      () => setChannelMuted(activeChannel.id, next),
                      () => onChannelMutatedRef.current(),
                      () => setIsMuted(!next)
                    );
                  }}
                  title={isMuted ? 'Unmute Group' : 'Mute Group'}
                  className="inline-flex items-center justify-center size-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-amber)] text-[var(--spa-text-secondary)] spa-snap cursor-pointer shrink-0"
                >
                  {isMuted ? (
                    <BellOff className="size-3.5 text-[var(--spa-amber)]" />
                  ) : (
                    <Bell className="size-3.5" />
                  )}
                </button>
              )}
            </div>
          )}

          {/* Recessed Squad / Group Roster Well */}
          <div className="spa-surface-well p-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--spa-text-secondary)]">
                {isParty ? 'Squad Roster' : 'Members'}
              </span>
              <span className="spa-comms-chip px-1.5 py-0.5 text-[9px] text-[var(--spa-text-secondary)]">
                {members.length}
              </span>
            </div>

            {isParty && activeRoom && onInvitePartyToRoom && (
              <ChamferButton
                type="button"
                variant="primary"
                size="xs"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () => onInvitePartyToRoom(),
                    () => {
                      setRoomInviteSent(true);
                      setTimeout(() => setRoomInviteSent(false), 1600);
                    }
                  )
                }
                className="w-fit"
              >
                {roomInviteSent ? (
                  <Check className="size-3" />
                ) : (
                  <Rocket className="size-3" />
                )}
                <span>
                  {roomInviteSent ? 'Party Invited' : 'Invite Party to Current Room'}
                </span>
              </ChamferButton>
            )}

            <div className="flex flex-col gap-1">
              {members.map((m) => {
                const liveState =
                  presenceMap[m.playerId]?.effectiveState ?? m.presenceStatus;
                const canLeadAct = isParty && isLeader && m.playerId !== playerId && activeChannel;
                return (
                  <div
                    key={m.playerId}
                    className={cn(
                      'px-2 py-1.5 border flex flex-col gap-1',
                      isParty && m.isReady
                        ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] spa-comms-signal-emerald'
                        : 'bg-[var(--spa-bg-deck)] border-[var(--spa-border-dim)]'
                    )}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <PresenceDot state={liveState} />
                        {m.role === 'leader' && (
                          <Crown className="size-3 text-[var(--spa-amber)] shrink-0" />
                        )}
                        <span className="font-mono text-[11px] text-[var(--spa-text-primary)] truncate">
                          {m.username}
                        </span>
                      </div>

                      {isParty && (
                        <span
                          className={cn(
                            'spa-comms-chip px-1 py-0.5 text-[8px] font-bold uppercase shrink-0',
                            m.isReady
                              ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                              : 'text-[var(--spa-text-muted)]'
                          )}
                        >
                          {m.isReady ? 'RDY' : 'WAIT'}
                        </span>
                      )}
                    </div>

                    {/* Explicit Leader Action Bar Separation */}
                    {canLeadAct && (
                      <div className="flex items-center justify-end gap-1 pt-1 border-t border-[var(--spa-border-dim)]/70">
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
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] hover:bg-[rgba(255,176,0,0.22)] font-mono text-[9px] uppercase text-[var(--spa-amber-hot)] spa-snap cursor-pointer"
                        >
                          <Crown className="size-2.5" />
                          <span>Promote</span>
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
                          className="inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] hover:bg-[rgba(255,59,92,0.24)] font-mono text-[9px] uppercase text-rose-200 spa-snap cursor-pointer"
                        >
                          <UserX className="size-2.5" />
                          <span>Kick</span>
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Dedicated Danger Action: Leave / Disband */}
          {activeChannel && (
            <div className="spa-surface-well spa-comms-signal-danger p-2">
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void runAction(
                    () => leaveChannel(activeChannel.id),
                    () => onChannelLeftRef.current()
                  )
                }
                className="w-full flex items-center justify-center gap-1.5 px-3 py-1.5 spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] hover:bg-[rgba(255,59,92,0.24)] font-mono text-[11px] uppercase tracking-wider text-rose-200 spa-snap cursor-pointer"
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
