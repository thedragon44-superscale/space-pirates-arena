// src/components/comms/CommsGroupsPanel.tsx
// Persistent multi-player Group Chats: create group, manage members, invite friends, live group chat.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Crown,
  Hash,
  LogOut,
  Plus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  type CommsChannelSummary,
  type FriendEntry,
  createGroupChannel,
  fetchChannelDetail,
  fetchFriendsOverview,
  fetchMyChannels,
  inviteToChannel,
  leaveChannel,
  subscribeCommsWsEvents,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import { CommsChannelThread } from './CommsChannelThread';
import { PresenceDot } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

export interface CommsGroupsPanelProps {
  playerId: number;
  onJoinArenaRoom?: (roomId: string) => void;
}

export const CommsGroupsPanel: React.FC<CommsGroupsPanelProps> = ({
  playerId,
  onJoinArenaRoom,
}) => {
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);

  const [groups, setGroups] = useState<CommsChannelSummary[]>([]);
  const [selectedGroup, setSelectedGroup] = useState<CommsChannelSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create Group Dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [friends, setFriends] = useState<FriendEntry[]>([]);
  const [selectedFriendIds, setSelectedFriendIds] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);

  // Members / Invite Popover
  const [membersOpen, setMembersOpen] = useState(false);

  const loadGroups = useCallback(async () => {
    try {
      const list = await fetchMyChannels('group');
      setGroups(list);
      setSelectedGroup((prev) => {
        if (!prev) return list[0] ?? null;
        return list.find((g) => g.id === prev.id) ?? list[0] ?? null;
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load group chats.');
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshSelectedDetail = useCallback(async (groupId: number) => {
    try {
      const detail = await fetchChannelDetail(groupId);
      setSelectedGroup(detail);
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    void loadGroups();
  }, [loadGroups]);

  useEffect(() => {
    if (selectedGroup?.id) {
      void refreshSelectedDetail(selectedGroup.id);
    }
  }, [selectedGroup?.id, refreshSelectedDetail]);

  useEffect(() => {
    return subscribeCommsWsEvents((frame) => {
      if (
        frame.type === 'channel.updated' ||
        frame.type === 'channel.message.new' ||
        (frame.type === 'channel.read' && Number(frame.readerId) === playerId)
      ) {
        void loadGroups();
      }
    });
  }, [loadGroups, playerId]);

  const openCreateModal = () => {
    setNewName('');
    setSelectedFriendIds([]);
    setCreateOpen(true);
    void fetchFriendsOverview()
      .then((res) => setFriends(res.friends))
      .catch(() => setFriends([]));
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || creating) return;
    setCreating(true);
    setError(null);
    try {
      const created = await createGroupChannel(newName.trim(), selectedFriendIds);
      setCreateOpen(false);
      await loadGroups();
      setSelectedGroup(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create group.');
    } finally {
      setCreating(false);
    }
  };

  const openMembersPopover = () => {
    setMembersOpen(true);
    if (selectedGroup) {
      void refreshSelectedDetail(selectedGroup.id);
    }
    void fetchFriendsOverview()
      .then((res) => setFriends(res.friends))
      .catch(() => {});
  };

  const memberIds = new Set((selectedGroup?.members ?? []).map((m) => m.playerId));
  const invitableFriends = friends.filter((f) => !memberIds.has(f.playerId));

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
      {/* Left Sidebar: Group List */}
      <aside className="md:col-span-4 lg:col-span-3 border-r border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-col min-h-0">
        <div className="p-2.5 spa-comms-rail-divider bg-[var(--spa-surface-bulkhead)] flex items-center justify-between gap-2">
          <span className="font-mono spa-tabular text-[10px] uppercase tracking-[0.14em] text-[var(--spa-text-secondary)]">
            Group Channels ({groups.length})
          </span>
          <ChamferButton type="button" variant="primary" size="xs" onClick={openCreateModal}>
            <Plus className="size-3" />
            <span>New Group</span>
          </ChamferButton>
        </div>

        <ScrollArea className="flex-1 min-h-0">
          <div className="p-1.5 flex flex-col gap-1">
            {loading ? (
              <div className="py-8 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                Loading...
              </div>
            ) : groups.length === 0 ? (
              <div className="py-10 px-3 text-center flex flex-col items-center gap-2 text-[var(--spa-text-muted)]">
                <Hash className="size-6 opacity-60" />
                <div className="text-xs font-mono">
                  No group channels yet. Create one to chat with your squadron or crew.
                </div>
              </div>
            ) : (
              groups.map((g) => {
                const active = selectedGroup?.id === g.id;
                return (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGroup(g)}
                    className={cn(
                      'w-full text-left p-2.5 spa-comms-row border flex flex-col gap-1 cursor-pointer',
                      active
                        ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] spa-comms-signal-cyan'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]/60 hover:border-[var(--spa-border-dim)] hover:bg-[var(--spa-surface-bulkhead)]'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[var(--spa-text-primary)] truncate flex items-center gap-1">
                        <Hash className="size-3 text-[var(--spa-cyan)] shrink-0" />
                        <span className="truncate">{g.name}</span>
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {g.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 spa-comms-unread-pill spa-comms-alert-pulse bg-[var(--spa-cyan)] text-[#05070d] text-[9px] leading-none">
                            {g.unreadCount}
                          </span>
                        )}
                        <span className="spa-tabular text-[9px] text-[var(--spa-text-muted)]">
                          {g.memberCount}
                        </span>
                      </div>
                    </div>
                    <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
                      {g.lastMessage
                        ? g.lastMessage.deletedAt
                          ? 'Message unsent'
                          : `${g.lastMessage.senderUsername ? `${g.lastMessage.senderUsername}: ` : ''}${g.lastMessage.body}`
                        : 'No messages yet'}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </ScrollArea>
      </aside>

      {/* Right Pane: Active Group Chat */}
      <section className="md:col-span-8 lg:col-span-9 flex flex-col min-h-0 bg-[var(--spa-bg-obsidian)]">
        {error && (
          <div className="mx-3 mt-2 px-3 py-1.5 spa-surface-well spa-comms-signal-danger border border-[var(--spa-border-danger)] font-mono text-xs text-rose-200 flex items-center justify-between">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer">
              <X className="size-3" />
            </button>
          </div>
        )}

        {!selectedGroup ? (
          <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3 text-slate-400">
            <Hash className="size-10 text-cyan-400/50" />
            <div className="font-display text-sm uppercase tracking-wider text-slate-200">
              Select or Create a Group Channel
            </div>
            <ChamferButton type="button" variant="primary" size="sm" onClick={openCreateModal}>
              <Plus className="size-3.5" />
              <span>Create Group Chat</span>
            </ChamferButton>
          </div>
        ) : (
          <CommsChannelThread
            playerId={playerId}
            channel={selectedGroup}
            onChannelMutated={() => void loadGroups()}
            onJoinArenaRoom={onJoinArenaRoom}
            headerActions={
              <>
                <Popover open={membersOpen} onOpenChange={setMembersOpen}>
                  <PopoverTrigger
                    onClick={openMembersPopover}
                    className="inline-flex items-center gap-1 h-6 px-2 spa-chamfer-sm border border-slate-700 bg-slate-950 hover:border-cyan-400/60 text-[10px] font-mono text-slate-200 cursor-pointer"
                    title="View Members & Invite Friends"
                  >
                    <Users className="size-3" />
                    <span>Members</span>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-72 p-3 gap-2.5 border border-cyan-500/40">
                    <div className="font-display text-xs font-bold uppercase text-slate-100">
                      {selectedGroup.name} Roster
                    </div>
                    <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                      {(selectedGroup.members ?? []).map((m) => (
                        <div
                          key={m.playerId}
                          className="flex items-center justify-between gap-2 px-2 py-1 bg-slate-950/80 border border-slate-800 text-[11px] font-mono"
                        >
                          <span className="flex items-center gap-1.5 truncate">
                            <PresenceDot
                              state={presenceMap[m.playerId]?.effectiveState ?? m.presenceStatus}
                            />
                            {m.role === 'leader' && <Crown className="size-3 text-amber-400" />}
                            <span className="truncate text-slate-200">{m.username}</span>
                          </span>
                          <Badge variant="outline" className="text-[9px] border-slate-700 text-slate-400">
                            {m.role}
                          </Badge>
                        </div>
                      ))}
                    </div>

                    {invitableFriends.length > 0 && (
                      <div className="pt-2 border-t border-slate-800 flex flex-col gap-1">
                        <div className="text-[10px] font-mono uppercase text-cyan-300">
                          Invite Friends
                        </div>
                        <div className="flex flex-col gap-1 max-h-32 overflow-y-auto">
                          {invitableFriends.map((f) => (
                            <button
                              key={f.playerId}
                              type="button"
                              onClick={() => {
                                void inviteToChannel(selectedGroup.id, f.playerId)
                                  .then(() => setMembersOpen(false))
                                  .catch((e) =>
                                    setError(e instanceof Error ? e.message : 'Invite failed')
                                  );
                              }}
                              className="flex items-center justify-between px-2 py-1 rounded bg-slate-950 hover:bg-cyan-950/50 border border-slate-800 text-[11px] font-mono text-slate-200 cursor-pointer"
                            >
                              <span className="truncate">{f.username}</span>
                              <UserPlus className="size-3 text-cyan-400" />
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </PopoverContent>
                </Popover>

                <button
                  type="button"
                  onClick={() =>
                    void leaveChannel(selectedGroup.id)
                      .then(() => {
                        setSelectedGroup(null);
                        return loadGroups();
                      })
                      .catch((e) => setError(e instanceof Error ? e.message : 'Failed to leave'))
                  }
                  className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                  title="Leave Group"
                >
                  <LogOut className="size-3.5" />
                </button>
              </>
            }
          />
        )}
      </section>

      {/* Create Group Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
          <TacticalFrame variant="bulkhead" chamfer="lg" accent="cyan" contentClassName="p-5 gap-4">
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                Squadron Group Channel
              </DialogDescription>
              <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
                Create New Group Chat
              </DialogTitle>
            </DialogHeader>

            <form onSubmit={(e) => void handleCreateGroup(e)} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">Group Name</Label>
                <Input
                  value={newName}
                  maxLength={80}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Corsair Vanguard, Fleet Command..."
                  className="h-9 text-xs font-mono spa-input-deck"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Add Friends ({selectedFriendIds.length} selected)
                </Label>
                {friends.length === 0 ? (
                  <div className="text-[11px] font-mono text-slate-500 py-2">
                    No friends added yet — you can invite commanders later from the Members menu.
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto flex flex-col gap-1 pr-1">
                    {friends.map((f) => {
                      const picked = selectedFriendIds.includes(f.playerId);
                      return (
                        <button
                          key={f.playerId}
                          type="button"
                          onClick={() =>
                            setSelectedFriendIds((prev) =>
                              picked
                                ? prev.filter((id) => id !== f.playerId)
                                : [...prev, f.playerId]
                            )
                          }
                          className={cn(
                            'flex items-center justify-between px-2.5 py-1.5 spa-chamfer-sm border text-xs font-mono cursor-pointer',
                            picked
                              ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                              : 'bg-slate-950/80 border-slate-800 text-slate-300'
                          )}
                        >
                          <span className="truncate">{f.username}</span>
                          {picked && <Check className="size-3.5 text-cyan-300 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <ChamferButton
                type="submit"
                variant="primary"
                size="md"
                disabled={!newName.trim() || creating}
              >
                <Plus className="size-4" />
                <span>{creating ? 'Creating Group...' : 'Create Group'}</span>
              </ChamferButton>
            </form>
          </TacticalFrame>
        </DialogContent>
      </Dialog>
    </div>
  );
};
