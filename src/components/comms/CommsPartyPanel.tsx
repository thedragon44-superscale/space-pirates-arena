// src/components/comms/CommsPartyPanel.tsx
// Game Party (Squad) management + pending Party/Group Invites + embedded live Party Chat.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  Crown,
  LogOut,
  ShieldAlert,
  UserPlus,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  type CommsChannelInvite,
  type CommsChannelSummary,
  type FriendEntry,
  createParty,
  fetchFriendsOverview,
  fetchMyParty,
  fetchPendingInvites,
  inviteToChannel,
  kickChannelMember,
  leaveChannel,
  promoteChannelLeader,
  respondToChannelInvite,
  setPartyReady,
  subscribeCommsWsEvents,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import { CommsChannelThread } from './CommsChannelThread';
import { PresenceDot } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

export interface CommsPartyPanelProps {
  playerId: number;
  onPartyChanged?: (party: CommsChannelSummary | null) => void;
  onJoinArenaRoom?: (roomId: string) => void;
}

export const CommsPartyPanel: React.FC<CommsPartyPanelProps> = ({
  playerId,
  onPartyChanged,
  onJoinArenaRoom,
}) => {
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);

  const [party, setParty] = useState<CommsChannelSummary | null>(null);
  const [invites, setInvites] = useState<CommsChannelInvite[]>([]);
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [partyNameInput, setPartyNameInput] = useState('Strike Squad');
  const [maxMembers, setMaxMembers] = useState(4);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inviteOpen, setInviteOpen] = useState(false);

  const onPartyChangedRef = useRef(onPartyChanged);
  onPartyChangedRef.current = onPartyChanged;

  const loadPartyState = useCallback(async () => {
    try {
      const [p, invs] = await Promise.all([fetchMyParty(), fetchPendingInvites()]);
      setParty(p);
      setInvites(invs);
      onPartyChangedRef.current?.(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load party state.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPartyState();
  }, [loadPartyState]);

  useEffect(() => {
    return subscribeCommsWsEvents((frame) => {
      if (frame.type === 'channel.updated' || frame.type === 'channel.invite') {
        void loadPartyState();
      }
    });
  }, [loadPartyState]);

  const handleOpenInvitePopover = () => {
    setInviteOpen(true);
    void fetchFriendsOverview()
      .then((res) => setFriends(res.friends))
      .catch(() => {});
  };

  const handleCreateParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createParty(partyNameInput.trim() || 'Strike Squad', maxMembers);
      setParty(created);
      onPartyChanged?.(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to form party.');
    } finally {
      setBusy(false);
    }
  };

  const handleRespondInvite = async (inviteId: number, accept: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await respondToChannelInvite(inviteId, accept);
      await loadPartyState();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to respond to invite.');
    } finally {
      setBusy(false);
    }
  };

  const isLeader = party?.myRole === 'leader';
  const myMember = party?.members?.find((m) => m.playerId === playerId);
  const myReady = myMember?.isReady ?? party?.myIsReady ?? false;
  const memberIds = new Set((party?.members ?? []).map((m) => m.playerId));
  const invitableFriends = friends.filter((f) => !memberIds.has(f.playerId));

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[rgba(4,7,14,0.78)] overflow-hidden">
      {/* Pending Invites Strip (Party & Group Invites) */}
      {invites.length > 0 && (
        <div className="shrink-0 p-2.5 border-b border-amber-500/35 bg-amber-950/20 flex flex-col gap-1.5">
          <div className="text-[10px] font-mono uppercase tracking-wider text-amber-300">
            Pending Squad & Group Invites ({invites.length})
          </div>
          {invites.map((inv) => (
            <div
              key={inv.id}
              className="px-2.5 py-1.5 spa-chamfer-sm border border-amber-500/40 bg-slate-950/80 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="min-w-0 text-xs font-mono text-slate-200 truncate">
                <span className="text-amber-200 font-bold">{inv.inviterUsername}</span> invited you
                to {inv.channelKind === 'party' ? 'Party' : 'Group'}{' '}
                <span className="text-cyan-300">&quot;{inv.channelName}&quot;</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="xs"
                  disabled={busy}
                  onClick={() => void handleRespondInvite(inv.id, true)}
                >
                  <Check className="size-3" />
                  <span>Join</span>
                </ChamferButton>
                <ChamferButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  onClick={() => void handleRespondInvite(inv.id, false)}
                >
                  <X className="size-3" />
                  <span>Decline</span>
                </ChamferButton>
              </div>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="mx-3 mt-2 px-3 py-1.5 rounded border border-rose-500/45 bg-rose-950/40 font-mono text-xs text-rose-200 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="size-3" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center font-mono text-xs text-slate-400">
          Syncing squad telemetry...
        </div>
      ) : !party ? (
        <div className="flex-1 flex items-center justify-center p-4">
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="amber"
            className="w-full max-w-md"
            contentClassName="p-5 gap-4"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--spa-border-dim)] pb-3">
              <Users className="size-5 text-amber-400 shrink-0" />
              <div>
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-slate-100">
                  Form a Battle Party
                </h3>
                <p className="text-[11px] font-mono text-slate-400">
                  Group up with friends, toggle ready-checks, coordinate in Party Chat, and jump into Arena lobbies together.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleCreateParty(e)} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label className="text-[10px] font-mono uppercase text-slate-400">Party Name</label>
                <Input
                  value={partyNameInput}
                  maxLength={60}
                  onChange={(e) => setPartyNameInput(e.target.value)}
                  placeholder="Strike Squad"
                  className="h-8 text-xs font-mono bg-slate-950 border-slate-700"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase text-slate-400">Max Squad Size</span>
                <div className="flex items-center gap-1">
                  {[2, 4, 6, 8].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setMaxMembers(sz)}
                      className={cn(
                        'px-2 py-0.5 spa-chamfer-sm border font-mono text-[11px] cursor-pointer',
                        maxMembers === sz
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      )}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              <ChamferButton type="submit" variant="primary" size="md" disabled={busy}>
                <Users className="size-4" />
                <span>{busy ? 'Forming Party...' : 'Create Party'}</span>
              </ChamferButton>
            </form>
          </TacticalFrame>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Active Party Roster Bar */}
          <div className="shrink-0 p-3 border-b border-[var(--spa-border-dim)] bg-[rgba(8,13,24,0.92)] flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="size-4 text-amber-400 shrink-0" />
                <span className="font-display text-sm font-bold uppercase tracking-wider text-slate-100 truncate">
                  {party.name}
                </span>
                <Badge variant="outline" className="text-[10px] font-mono border-amber-500/45 text-amber-300">
                  {party.memberCount}/{party.maxMembers}
                </Badge>
              </div>

              <div className="flex items-center gap-1.5">
                <ChamferButton
                  type="button"
                  variant={myReady ? 'primary' : 'telemetry'}
                  size="xs"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void setPartyReady(party.id, !myReady)
                      .then(() => loadPartyState())
                      .catch((e) => setError(e instanceof Error ? e.message : 'Failed'))
                      .finally(() => setBusy(false));
                  }}
                >
                  {myReady ? <CheckCircle2 className="size-3" /> : <Circle className="size-3" />}
                  <span>{myReady ? 'Ready' : 'Ready Up'}</span>
                </ChamferButton>

                <Popover open={inviteOpen} onOpenChange={setInviteOpen}>
                  <PopoverTrigger
                    onClick={handleOpenInvitePopover}
                    className="inline-flex items-center gap-1 h-6 px-2 spa-chamfer-sm border border-[var(--spa-border-cyan)] bg-[rgba(0,229,255,0.12)] hover:bg-[rgba(0,229,255,0.2)] text-[10px] font-mono uppercase text-cyan-200 cursor-pointer"
                  >
                    <UserPlus className="size-3" />
                    <span>Invite</span>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-64 p-2.5 gap-2 border border-cyan-500/40">
                    <div className="font-display text-xs font-bold uppercase text-cyan-200">
                      Invite Friend to Party
                    </div>
                    {invitableFriends.length === 0 ? (
                      <div className="text-[11px] font-mono text-slate-500 py-2">
                        No available friends to invite. Add friends in the Friends tab first!
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1 max-h-48 overflow-y-auto">
                        {invitableFriends.map((f) => (
                          <button
                            key={f.playerId}
                            type="button"
                            onClick={() => {
                              setInviteOpen(false);
                              void inviteToChannel(party.id, f.playerId).catch((e) =>
                                setError(e instanceof Error ? e.message : 'Invite failed')
                              );
                            }}
                            className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-slate-950/80 hover:bg-cyan-950/50 border border-slate-800 hover:border-cyan-500/40 text-xs font-mono text-slate-200 cursor-pointer"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <PresenceDot
                                state={presenceMap[f.playerId]?.effectiveState ?? f.presenceStatus}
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

                <ChamferButton
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={busy}
                  onClick={() => {
                    setBusy(true);
                    void leaveChannel(party.id)
                      .then(() => loadPartyState())
                      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to leave'))
                      .finally(() => setBusy(false));
                  }}
                >
                  <LogOut className="size-3 text-rose-400" />
                  <span className="text-rose-300">Leave</span>
                </ChamferButton>
              </div>
            </div>

            {/* Member Pills */}
            <div className="flex flex-wrap gap-1.5">
              {(party.members ?? []).map((m) => {
                const liveState = presenceMap[m.playerId]?.effectiveState ?? m.presenceStatus;
                return (
                  <div
                    key={m.playerId}
                    className={cn(
                      'px-2 py-1 spa-chamfer-sm border flex items-center gap-1.5 text-[11px] font-mono',
                      m.isReady
                        ? 'bg-emerald-950/35 border-emerald-500/50 text-emerald-100'
                        : 'bg-slate-950/80 border-slate-800 text-slate-200'
                    )}
                  >
                    <PresenceDot state={liveState} />
                    {m.role === 'leader' && <Crown className="size-3 text-amber-400 shrink-0" />}
                    <span className="font-semibold">{m.username}</span>
                    {m.isReady && (
                      <span className="text-[9px] uppercase text-emerald-300">RDY</span>
                    )}
                    {isLeader && m.playerId !== playerId && (
                      <div className="flex items-center gap-0.5 ml-1 pl-1 border-l border-slate-700">
                        <button
                          type="button"
                          onClick={() =>
                            void promoteChannelLeader(party.id, m.playerId)
                              .then(() => loadPartyState())
                              .catch((e) => setError(e instanceof Error ? e.message : 'Failed'))
                          }
                          className="p-0.5 text-slate-400 hover:text-amber-300 cursor-pointer"
                          title="Make Party Leader"
                        >
                          <Crown className="size-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void kickChannelMember(party.id, m.playerId)
                              .then(() => loadPartyState())
                              .catch((e) => setError(e instanceof Error ? e.message : 'Failed'))
                          }
                          className="p-0.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                          title="Kick from Party"
                        >
                          <UserX className="size-2.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
              {party.memberCount < 2 && (
                <div className="px-2 py-1 text-[10px] font-mono text-slate-500 flex items-center gap-1">
                  <ShieldAlert className="size-3" />
                  <span>Invite friends to fill squad slots</span>
                </div>
              )}
            </div>
          </div>

          {/* Embedded Party Chat */}
          <CommsChannelThread
            playerId={playerId}
            channel={party}
            hideHeader
            onChannelMutated={() => void loadPartyState()}
            onJoinArenaRoom={onJoinArenaRoom}
          />
        </div>
      )}
    </div>
  );
};
