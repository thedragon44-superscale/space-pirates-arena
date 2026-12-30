// src/components/comms/CommsInboxRail.tsx
// Pane 1 (310px Left Rail) — Unified Messenger/IG Inbox, Active Now Strip,
// Pinned Battle Party, Collapsible Requests Banner, Deduplicated DM + Group Feed,
// and Directory Mode switcher.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Hash,
  Lock,
  MessageSquare,
  Plus,
  Rocket,
  Search,
  Unlock,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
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
  type E2EEInboxConversation,
  type E2EEUserDirectoryEntry,
  searchCommsUsers,
} from '../../services/commsService';
import {
  type CommsChannelInvite,
  type CommsChannelSummary,
  type FriendsOverviewResponse,
  acceptFriendRequest,
  createGroupChannel,
  createParty,
  declineOrCancelFriendRequest,
  fetchChannelDetail,
  respondToChannelInvite,
  sendFriendRequest,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import {
  type InboxFilter,
  useCommsUiStore,
} from '../../stores/useCommsUiStore';
import { CommsActiveStrip } from './CommsActiveStrip';
import { CommsFriendsPanel } from './CommsFriendsPanel';
import { CommsPresencePopover, PresenceDot } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

export interface CommsInboxRailProps {
  friendsOverview: FriendsOverviewResponse;
  pendingInvites: CommsChannelInvite[];
  activeParty: CommsChannelSummary | null;
  standardDMs: CommsChannelSummary[];
  e2eeInbox: E2EEInboxConversation[];
  e2eePreviews: Record<number, string>;
  groups: CommsChannelSummary[];
  vaultReady: boolean;
  onOpenE2EESetup: () => void;
  onSelectPeerDM: (peer: {
    playerId: number;
    username: string;
    rankTitle?: string;
    preferredMode?: 'standard' | 'e2ee';
    channelId?: number;
  }) => void;
  onSelectChannel: (kind: 'party' | 'group', channel: CommsChannelSummary) => void;
  onRefreshSocial: () => void;
  onPartyCreated: (party: CommsChannelSummary) => void;
  onGroupCreated: (group: CommsChannelSummary) => void;
  onInvitePeerToRoom?: (peerId: number) => Promise<void>;
  onInvitePartyToRoom?: () => Promise<void>;
}

type UnifiedFeedItem =
  | {
      kind: 'dm';
      key: string;
      peerId: number;
      title: string;
      rankTitle?: string;
      presence?: string;
      latestMode: 'standard' | 'e2ee';
      standardChannel?: CommsChannelSummary;
      unreadCount: number;
      lastMessageAt?: string | null;
      preview: string;
    }
  | {
      kind: 'group';
      key: string;
      channel: CommsChannelSummary;
      title: string;
      unreadCount: number;
      lastMessageAt?: string | null;
      preview: string;
    };

function formatShortTime(iso?: string | null): string {
  if (!iso) return '';
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffMs = Date.now() - ts;
  if (diffMs < 60_000) return 'now';
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m`;
  if (diffMs < 86_400_000) {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export const CommsInboxRail: React.FC<CommsInboxRailProps> = ({
  friendsOverview,
  pendingInvites,
  activeParty,
  standardDMs,
  e2eeInbox,
  e2eePreviews,
  groups,
  vaultReady,
  onOpenE2EESetup,
  onSelectPeerDM,
  onSelectChannel,
  onRefreshSocial,
  onPartyCreated,
  onGroupCreated,
  onInvitePeerToRoom,
  onInvitePartyToRoom,
}) => {
  const activeTarget = useCommsUiStore((s) => s.activeTarget);
  const inboxFilter = useCommsUiStore((s) => s.inboxFilter);
  const setInboxFilter = useCommsUiStore((s) => s.setInboxFilter);
  const leftPaneMode = useCommsUiStore((s) => s.leftPaneMode);
  const setLeftPaneMode = useCommsUiStore((s) => s.setLeftPaneMode);
  const searchFocusNonce = useCommsUiStore((s) => s.searchFocusNonce);
  const activeRoom = useCommsUiStore((s) => s.activeRoom);

  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteUsers, setRemoteUsers] = useState<E2EEUserDirectoryEntry[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [requestsExpanded, setRequestsExpanded] = useState(false);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [railError, setRailError] = useState<string | null>(null);
  const [copiedRoomId, setCopiedRoomId] = useState(false);
  const [partyPulledSent, setPartyPulledSent] = useState(false);

  // Create menu + dialogs
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<number[]>([]);
  const [createPartyOpen, setCreatePartyOpen] = useState(false);
  const [partyName, setPartyName] = useState('Strike Squad');
  const [partyMaxMembers, setPartyMaxMembers] = useState(4);
  const [submittingCreate, setSubmittingCreate] = useState(false);

  // Focus search input whenever Ctrl+K / Cmd+K fires
  useEffect(() => {
    if (searchFocusNonce === 0) return;
    setLeftPaneMode('inbox');
    const t = setTimeout(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    }, 30);
    return () => clearTimeout(t);
  }, [searchFocusNonce, setLeftPaneMode]);

  // Debounced remote user search when query length >= 2
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRemoteUsers([]);
      setSearchingRemote(false);
      return;
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => {
      setSearchingRemote(true);
      searchCommsUsers(q, ctrl.signal)
        .then((users) => {
          if (!ctrl.signal.aborted) setRemoteUsers(users);
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setRemoteUsers([]);
        })
        .finally(() => {
          if (!ctrl.signal.aborted) setSearchingRemote(false);
        });
    }, 250);
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [searchQuery]);

  // Deduplicate Standard + E2EE DMs by peerId and merge with Groups sorted by lastMessageAt DESC
  const unifiedFeed = useMemo<UnifiedFeedItem[]>(() => {
    const dmMap = new Map<
      number,
      {
        peerId: number;
        title: string;
        rankTitle?: string;
        presence?: string;
        latestMode: 'standard' | 'e2ee';
        standardChannel?: CommsChannelSummary;
        unreadCount: number;
        lastMessageAt?: string | null;
        lastTs: number;
        preview: string;
      }
    >();

    for (const ch of standardDMs) {
      if (!ch.peerPlayerId) continue;
      const lastIso = ch.lastMessageAt ?? ch.createdAt;
      const ts = lastIso ? Date.parse(lastIso) || 0 : 0;
      dmMap.set(ch.peerPlayerId, {
        peerId: ch.peerPlayerId,
        title: ch.peerUsername || ch.name,
        rankTitle: ch.peerRankTitle,
        presence: presenceMap[ch.peerPlayerId]?.effectiveState ?? ch.peerPresence,
        latestMode: 'standard',
        standardChannel: ch,
        unreadCount: ch.unreadCount,
        lastMessageAt: lastIso,
        lastTs: ts,
        preview: ch.lastMessage
          ? ch.lastMessage.deletedAt
            ? 'Message unsent'
            : ch.lastMessage.body
          : 'Direct message',
      });
    }

    for (const conv of e2eeInbox) {
      const ts = conv.lastMessageAt ? Date.parse(conv.lastMessageAt) || 0 : 0;
      const e2eePreview = vaultReady
        ? e2eePreviews[conv.conversationId] || 'Encrypted message'
        : 'Encrypted thread (unlock vault)';
      const existing = dmMap.get(conv.peerPlayerId);
      if (!existing) {
        dmMap.set(conv.peerPlayerId, {
          peerId: conv.peerPlayerId,
          title: conv.peerUsername,
          rankTitle: conv.peerRankTitle,
          presence: presenceMap[conv.peerPlayerId]?.effectiveState,
          latestMode: 'e2ee',
          unreadCount: conv.unreadCount,
          lastMessageAt: conv.lastMessageAt,
          lastTs: ts,
          preview: e2eePreview,
        });
      } else {
        existing.unreadCount += conv.unreadCount;
        if (ts >= existing.lastTs) {
          existing.latestMode = 'e2ee';
          existing.lastMessageAt = conv.lastMessageAt;
          existing.lastTs = ts;
          existing.preview = e2eePreview;
        }
      }
    }

    const items: UnifiedFeedItem[] = [];
    for (const dm of dmMap.values()) {
      items.push({
        kind: 'dm',
        key: `dm:${dm.peerId}`,
        peerId: dm.peerId,
        title: dm.title,
        rankTitle: dm.rankTitle,
        presence: dm.presence,
        latestMode: dm.latestMode,
        standardChannel: dm.standardChannel,
        unreadCount: dm.unreadCount,
        lastMessageAt: dm.lastMessageAt,
        preview: dm.preview,
      });
    }

    for (const g of groups) {
      items.push({
        kind: 'group',
        key: `group:${g.id}`,
        channel: g,
        title: g.name,
        unreadCount: g.unreadCount,
        lastMessageAt: g.lastMessageAt ?? g.createdAt,
        preview: g.lastMessage
          ? g.lastMessage.deletedAt
            ? 'Message unsent'
            : `${g.lastMessage.senderUsername ? `${g.lastMessage.senderUsername}: ` : ''}${g.lastMessage.body}`
          : `${g.memberCount} members`,
      });
    }

    items.sort((a, b) => {
      const ta = a.lastMessageAt ? Date.parse(a.lastMessageAt) || 0 : 0;
      const tb = b.lastMessageAt ? Date.parse(b.lastMessageAt) || 0 : 0;
      return tb - ta;
    });

    return items;
  }, [standardDMs, e2eeInbox, e2eePreviews, groups, vaultReady, presenceMap]);

  const filteredFeed = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedFeed.filter((item) => {
      if (inboxFilter === 'party') return false;
      if (inboxFilter === 'groups' && item.kind !== 'group') return false;
      if (inboxFilter === 'unread' && item.unreadCount === 0) return false;
      if (q && !item.title.toLowerCase().includes(q) && !item.preview.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [unifiedFeed, inboxFilter, searchQuery]);

  const totalRequests = friendsOverview.incomingRequests.length + pendingInvites.length;
  const partyReadyCount = (activeParty?.members ?? []).filter((m) => m.isReady).length;
  const partyTotalCount = activeParty?.memberCount ?? activeParty?.members?.length ?? 0;

  const showPinnedParty =
    activeParty !== null &&
    (inboxFilter === 'all' ||
      inboxFilter === 'party' ||
      (inboxFilter === 'unread' && activeParty.unreadCount > 0)) &&
    (!searchQuery.trim() ||
      activeParty.name.toLowerCase().includes(searchQuery.trim().toLowerCase()));

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim() || submittingCreate) return;
    setSubmittingCreate(true);
    setRailError(null);
    try {
      const created = await createGroupChannel(groupName.trim(), selectedMemberIds);
      setCreateGroupOpen(false);
      setGroupName('');
      setSelectedMemberIds([]);
      onGroupCreated(created);
    } catch (err) {
      setRailError(err instanceof Error ? err.message : 'Failed to create group.');
    } finally {
      setSubmittingCreate(false);
    }
  };

  const handleCreateParty = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingCreate) return;
    setSubmittingCreate(true);
    setRailError(null);
    try {
      const created = await createParty(partyName.trim() || 'Strike Squad', partyMaxMembers);
      setCreatePartyOpen(false);
      onPartyCreated(created);
    } catch (err) {
      setRailError(err instanceof Error ? err.message : 'Failed to create party.');
    } finally {
      setSubmittingCreate(false);
    }
  };

  const handleInlineFriendReq = async (
    key: string,
    fn: () => Promise<unknown>
  ) => {
    setBusyActionKey(key);
    setRailError(null);
    try {
      await fn();
      onRefreshSocial();
    } catch (err) {
      setRailError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleAcceptChannelInvite = async (inv: CommsChannelInvite) => {
    const key = `inv:${inv.id}`;
    setBusyActionKey(key);
    setRailError(null);
    try {
      const res = await respondToChannelInvite(inv.id, true);
      const joinedChannel =
        res.channel ?? (await fetchChannelDetail(inv.channelId).catch(() => null));
      if (joinedChannel) {
        if (joinedChannel.kind === 'party') {
          onPartyCreated(joinedChannel);
        } else if (joinedChannel.kind === 'group') {
          onGroupCreated(joinedChannel);
        }
      }
      onRefreshSocial();
    } catch (err) {
      setRailError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyActionKey(null);
    }
  };

  const handleCopyActiveRoomId = () => {
    if (!activeRoom?.roomId) return;
    void navigator.clipboard?.writeText(activeRoom.roomId).catch(() => {});
    setCopiedRoomId(true);
    setTimeout(() => setCopiedRoomId(false), 1400);
  };

  const handlePullPartyToRoom = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onInvitePartyToRoom || busyActionKey === 'pull-party') return;
    setBusyActionKey('pull-party');
    setRailError(null);
    try {
      await onInvitePartyToRoom();
      setPartyPulledSent(true);
      setTimeout(() => setPartyPulledSent(false), 1600);
    } catch (err) {
      setRailError(err instanceof Error ? err.message : 'Failed to invite party to room.');
    } finally {
      setBusyActionKey(null);
    }
  };

  return (
    <aside className="w-[310px] shrink-0 border-r border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex flex-col min-h-0">
      {/* Top Utility Bar */}
      <div className="shrink-0 h-11 px-2.5 spa-comms-rail-divider bg-[var(--spa-surface-bulkhead)] flex items-center justify-between gap-2">
        <CommsPresencePopover
          hasLocalE2EE={vaultReady}
          onOpenE2EESetup={onOpenE2EESetup}
        />

        <div className="flex items-center gap-1 shrink-0">
          {/* Friends & Directory Toggle */}
          <button
            type="button"
            onClick={() =>
              setLeftPaneMode(leftPaneMode === 'directory' ? 'inbox' : 'directory')
            }
            title={leftPaneMode === 'directory' ? 'Back to Inbox' : 'Friends & Directory'}
            aria-pressed={leftPaneMode === 'directory'}
            className={cn(
              'relative inline-flex items-center justify-center size-7 spa-chamfer-sm border spa-snap cursor-pointer',
              leftPaneMode === 'directory'
                ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-cyan-hot)]'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:text-[var(--spa-cyan-hot)]'
            )}
          >
            <Users className="size-3.5" />
            {friendsOverview.incomingRequests.length > 0 && (
              <span className="absolute -top-0.5 -right-0.5 size-2 rounded-[1px] bg-[var(--spa-emerald)] spa-comms-alert-pulse" />
            )}
          </button>

          {/* Create Group / Start Party Popover */}
          <Popover open={createMenuOpen} onOpenChange={setCreateMenuOpen}>
            <PopoverTrigger
              className="inline-flex items-center justify-center size-7 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-cyan)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan-hot)] spa-snap cursor-pointer"
              title="Create Group or Start Party"
            >
              <Plus className="size-3.5" />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-52 p-1.5 gap-1 spa-surface-bulkhead border border-[var(--spa-border-cyan)]"
            >
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  setGroupName('');
                  setSelectedMemberIds([]);
                  setCreateGroupOpen(true);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm hover:bg-[var(--spa-cyan-dim)] text-left font-mono text-xs text-[var(--spa-text-primary)] spa-snap cursor-pointer"
              >
                <Hash className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                <span>Create Group Chat</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  if (activeParty) {
                    setLeftPaneMode('inbox');
                    onSelectChannel('party', activeParty);
                  } else {
                    setCreatePartyOpen(true);
                  }
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm hover:bg-[var(--spa-amber-dim)] text-left font-mono text-xs text-[var(--spa-text-primary)] spa-snap cursor-pointer"
              >
                <Users className="size-3.5 text-[var(--spa-amber)] shrink-0" />
                <span>{activeParty ? 'Open Active Party' : 'Start Battle Party'}</span>
              </button>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Directory Mode */}
      {leftPaneMode === 'directory' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="shrink-0 px-2.5 py-2 spa-comms-rail-divider bg-[var(--spa-bg-obsidian)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setLeftPaneMode('inbox')}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--spa-cyan-hot)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to Inbox</span>
            </button>
            <span className="spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
              Directory
            </span>
          </div>
          <CommsFriendsPanel
            compact
            activePartyId={activeParty?.id ?? null}
            onInvitePeerToRoom={onInvitePeerToRoom}
            onStartStandardDM={(peer) => {
              setLeftPaneMode('inbox');
              onSelectPeerDM({ ...peer, preferredMode: 'standard' });
            }}
            onStartE2EEDM={(peer) => {
              setLeftPaneMode('inbox');
              onSelectPeerDM({ ...peer, preferredMode: 'e2ee' });
            }}
          />
        </div>
      ) : (
        /* Unified Inbox Mode */
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Unified Search Bar */}
          <div className="shrink-0 p-2 spa-comms-rail-divider bg-[var(--spa-bg-deck)]">
            <div className="relative">
              <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats or commanders..."
                className="h-8 pl-8 pr-7 text-xs font-mono spa-input-deck"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          {railError && (
            <div className="mx-2 mt-2 px-2.5 py-1 spa-surface-well spa-comms-signal-danger border border-[var(--spa-border-danger)] font-mono text-[10px] text-rose-200 flex items-center justify-between gap-2">
              <span className="truncate">{railError}</span>
              <button
                type="button"
                onClick={() => setRailError(null)}
                className="cursor-pointer shrink-0"
              >
                <X className="size-3" />
              </button>
            </div>
          )}

          {/* Compact Active Room Strip (above Pinned Party when inside any room) */}
          {activeRoom && (
            <div className="shrink-0 p-2 spa-comms-rail-divider bg-[var(--spa-bg-obsidian)]">
              <div
                className={cn(
                  'spa-surface-well spa-chamfer-sm border px-2.5 py-1.5 flex flex-col gap-1',
                  activeRoom.matchMode === 'practice'
                    ? 'border-[var(--spa-border-amber)] spa-comms-signal-amber'
                    : 'border-[var(--spa-border-cyan)] spa-comms-signal-cyan'
                )}
              >
                <div className="flex items-center justify-between gap-1.5 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={cn(
                        'spa-comms-chip px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider shrink-0',
                        activeRoom.matchMode === 'practice'
                          ? 'border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                          : 'border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan-hot)]'
                      )}
                    >
                      {activeRoom.matchMode === 'practice' ? 'PRACTICE' : 'ARENA'}
                    </span>
                    <span className="font-mono text-[10px] font-bold text-[var(--spa-text-primary)] truncate spa-tabular">
                      {activeRoom.roomId}
                    </span>
                  </div>
                  <span className="font-mono text-[9px] text-[var(--spa-text-secondary)] spa-tabular shrink-0">
                    {activeRoom.occupiedSeats}/{activeRoom.maxSeats}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono text-[9px] text-[var(--spa-text-muted)] truncate">
                    {activeRoom.modeName || activeRoom.matchMode.toUpperCase()}
                    {activeRoom.mapName ? ` · ${activeRoom.mapName}` : ''}
                  </span>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={handleCopyActiveRoomId}
                      title={copiedRoomId ? 'Room code copied' : 'Copy room code'}
                      aria-label="Copy room code"
                      className={cn(
                        'inline-flex items-center justify-center size-5 spa-chamfer-sm border spa-snap cursor-pointer',
                        copiedRoomId
                          ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                          : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:text-[var(--spa-cyan-hot)]'
                      )}
                    >
                      {copiedRoomId ? (
                        <Check className="size-2.5" />
                      ) : (
                        <Copy className="size-2.5" />
                      )}
                    </button>

                    {activeRoom.isHost && activeRoom.onSetRoomOpen && (
                      <button
                        type="button"
                        onClick={() => activeRoom.onSetRoomOpen?.(!activeRoom.roomOpen)}
                        title={
                          activeRoom.roomOpen
                            ? 'Room is open — click to lock'
                            : 'Room is locked — click to open'
                        }
                        className={cn(
                          'inline-flex items-center gap-1 w-fit h-5 px-1.5 spa-chamfer-sm border font-mono text-[9px] font-bold uppercase tracking-wider spa-snap cursor-pointer',
                          activeRoom.roomOpen
                            ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)] hover:bg-[rgba(34,245,158,0.24)]'
                            : 'border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] hover:bg-[rgba(255,176,0,0.24)]'
                        )}
                      >
                        {activeRoom.roomOpen ? (
                          <Unlock className="size-2.5 shrink-0" />
                        ) : (
                          <Lock className="size-2.5 shrink-0" />
                        )}
                        <span>{activeRoom.roomOpen ? 'Open' : 'Locked'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Squad-First Hierarchy: Pinned Battle Party Card */}
          {showPinnedParty && activeParty && (
            <div className="shrink-0 p-2 spa-comms-rail-divider bg-[var(--spa-bg-obsidian)]">
              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelectChannel('party', activeParty)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectChannel('party', activeParty);
                  }
                }}
                className={cn(
                  'w-full text-left px-2.5 py-2 spa-chamfer-sm spa-comms-row spa-comms-signal-amber border flex flex-col gap-1.5 cursor-pointer',
                  activeTarget?.kind === 'party' && activeTarget.channelId === activeParty.id
                    ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-text-primary)]'
                    : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-amber)] hover:bg-[var(--spa-amber-dim)] text-[var(--spa-text-primary)]'
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="size-8 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] flex items-center justify-center text-[var(--spa-amber)] shrink-0">
                    <Users className="size-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-display text-xs font-bold uppercase tracking-[0.08em] text-[var(--spa-amber-hot)] truncate">
                        {activeParty.name}
                      </span>
                      <span className="spa-comms-chip px-1.5 py-0.5 border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[9px] font-bold text-[var(--spa-emerald)] shrink-0">
                        {partyReadyCount}/{partyTotalCount} RDY
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-1.5 mt-0.5">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-[var(--spa-amber)]/85 truncate">
                        Pinned Squad · Party
                      </span>
                      {activeParty.unreadCount > 0 && (
                        <span className="px-1.5 py-0.5 spa-comms-unread-pill spa-comms-alert-pulse bg-[var(--spa-amber)] text-[#05070d] text-[9px] leading-none shrink-0">
                          {activeParty.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {activeRoom && onInvitePartyToRoom && (
                  <div className="flex items-center justify-end pt-1 border-t border-[var(--spa-border-amber)]/40">
                    <button
                      type="button"
                      disabled={busyActionKey === 'pull-party'}
                      onClick={(e) => void handlePullPartyToRoom(e)}
                      title={`Send room invite (${activeRoom.roomId}) to Battle Party`}
                      className={cn(
                        'inline-flex items-center gap-1 h-6 px-2 w-fit spa-chamfer-sm border font-mono text-[9px] font-bold uppercase tracking-wider spa-snap cursor-pointer disabled:opacity-50',
                        partyPulledSent
                          ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                          : 'border-[var(--spa-border-amber)] bg-[var(--spa-bg-deck)] hover:bg-[rgba(255,176,0,0.22)] text-[var(--spa-amber-hot)]'
                      )}
                    >
                      {partyPulledSent ? (
                        <Check className="size-2.5 shrink-0" />
                      ) : (
                        <Rocket className="size-2.5 shrink-0" />
                      )}
                      <span>{partyPulledSent ? 'Invited' : 'Pull to Room'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Active Now Strip (hidden while typing search query) */}
          {!searchQuery.trim() && (
            <CommsActiveStrip
              friends={friendsOverview.friends}
              onSelectPeer={(peer) =>
                onSelectPeerDM({ ...peer, preferredMode: 'standard' })
              }
            />
          )}

          {/* Chamfered Filter Tabs */}
          <div className="shrink-0 px-2 py-1.5 spa-comms-rail-divider bg-[var(--spa-bg-deck)]">
            <div className="grid grid-cols-4 gap-1 p-0.5 spa-comms-segment-bar spa-chamfer-sm">
              {(
                [
                  ['all', 'All'],
                  ['unread', 'Unread'],
                  ['party', 'Party'],
                  ['groups', 'Groups'],
                ] as Array<[InboxFilter, string]>
              ).map(([key, label]) => {
                const active = inboxFilter === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setInboxFilter(key)}
                    aria-pressed={active}
                    className={cn(
                      'py-1 spa-chamfer-sm border font-mono text-[10px] uppercase tracking-wider cursor-pointer spa-snap',
                      active
                        ? key === 'party'
                          ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-bold'
                          : 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] font-bold'
                        : 'border-transparent text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                    )}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Requests Drawer (Friend Requests + Party/Group Invites) */}
          {totalRequests > 0 && (
            <div className="shrink-0 spa-comms-rail-divider spa-comms-signal-emerald bg-[var(--spa-bg-obsidian)]">
              <button
                type="button"
                onClick={() => setRequestsExpanded((v) => !v)}
                className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--spa-emerald-dim)] spa-snap"
              >
                <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider font-semibold text-[var(--spa-emerald)]">
                  <Bell className="size-3 shrink-0" />
                  <span>Requests &amp; Invites</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0.5 spa-comms-unread-pill spa-comms-alert-pulse bg-[var(--spa-emerald)] text-[#05070d] text-[9px] leading-none">
                    {totalRequests}
                  </span>
                  {requestsExpanded ? (
                    <ChevronDown className="size-3.5 text-[var(--spa-emerald)]" />
                  ) : (
                    <ChevronRight className="size-3.5 text-[var(--spa-emerald)]" />
                  )}
                </span>
              </button>

              {requestsExpanded && (
                <div className="px-2 pb-2 flex flex-col gap-1 max-h-52 overflow-y-auto">
                  {friendsOverview.incomingRequests.map((req) => {
                    const key = `fr:${req.playerId}`;
                    return (
                      <div
                        key={key}
                        className="px-2 py-1.5 spa-surface-well border border-[var(--spa-border-emerald)] flex items-center justify-between gap-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                            {req.username}
                          </div>
                          <div className="text-[9px] font-mono uppercase text-[var(--spa-emerald)]">
                            Friend request
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busyActionKey === key}
                            onClick={() =>
                              void handleInlineFriendReq(key, () =>
                                acceptFriendRequest(req.playerId)
                              )
                            }
                            className="p-1 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] hover:bg-[rgba(34,245,158,0.24)] spa-snap cursor-pointer"
                            title="Accept"
                          >
                            <Check className="size-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busyActionKey === key}
                            onClick={() =>
                              void handleInlineFriendReq(key, () =>
                                declineOrCancelFriendRequest(req.playerId)
                              )
                            }
                            className="p-1 spa-chamfer-sm bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
                            title="Decline"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}

                  {pendingInvites.map((inv) => {
                    const key = `inv:${inv.id}`;
                    return (
                      <div
                        key={key}
                        className="px-2 py-1.5 spa-surface-well border border-[var(--spa-border-amber)] flex items-center justify-between gap-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                            {inv.channelName}
                          </div>
                          <div className="text-[9px] font-mono text-[var(--spa-amber-hot)] truncate">
                            {inv.channelKind === 'party' ? 'Party' : 'Group'} · from{' '}
                            {inv.inviterUsername}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busyActionKey === key}
                            onClick={() => void handleAcceptChannelInvite(inv)}
                            className="p-1 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] hover:bg-[rgba(255,176,0,0.24)] spa-snap cursor-pointer"
                            title="Join"
                          >
                            <Check className="size-3" />
                          </button>
                          <button
                            type="button"
                            disabled={busyActionKey === key}
                            onClick={() =>
                              void handleInlineFriendReq(key, () =>
                                respondToChannelInvite(inv.id, false)
                              )
                            }
                            className="p-1 spa-chamfer-sm bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
                            title="Decline"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Unified Chronological Thread List + Inline Directory Search */}
          <ScrollArea className="flex-1 min-h-0">
            <div className="p-1.5 flex flex-col gap-1">
              {/* Party filter empty CTA */}
              {inboxFilter === 'party' && !activeParty && (
                <div className="py-8 px-3 text-center flex flex-col items-center gap-2.5">
                  <div className="size-9 spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] flex items-center justify-center text-[var(--spa-amber)]">
                    <Users className="size-4" />
                  </div>
                  <div className="font-mono text-xs text-[var(--spa-text-secondary)]">
                    Not in a Battle Party yet.
                  </div>
                  <ChamferButton
                    type="button"
                    variant="primary"
                    size="xs"
                    onClick={() => setCreatePartyOpen(true)}
                  >
                    <Plus className="size-3" />
                    <span>Start Battle Party</span>
                  </ChamferButton>
                </div>
              )}

              {/* Deduplicated DMs & Groups */}
              {filteredFeed.map((item) => {
                if (item.kind === 'dm') {
                  const isActive =
                    activeTarget?.kind === 'dm' && activeTarget.peerId === item.peerId;
                  const isE2ee = item.latestMode === 'e2ee';
                  const initial = (item.title || '?').slice(0, 1).toUpperCase();
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() =>
                        onSelectPeerDM({
                          playerId: item.peerId,
                          username: item.title,
                          rankTitle: item.rankTitle,
                          preferredMode: item.latestMode,
                          channelId: item.standardChannel?.id,
                        })
                      }
                      className={cn(
                        'w-full text-left px-2.5 py-2 spa-comms-row border flex items-center gap-2.5 cursor-pointer',
                        isActive
                          ? isE2ee
                            ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] spa-comms-signal-emerald'
                            : 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] spa-comms-signal-cyan'
                          : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]/55 hover:border-[var(--spa-border-dim)] hover:bg-[var(--spa-surface-bulkhead)]'
                      )}
                    >
                      <div
                        className={cn(
                          'relative size-8 spa-chamfer-sm bg-[var(--spa-bg-deck)] border flex items-center justify-center font-display text-xs font-bold shrink-0',
                          isE2ee
                            ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                            : 'border-[var(--spa-border-dim)] text-[var(--spa-text-primary)]'
                        )}
                      >
                        <span>{initial}</span>
                        <PresenceDot
                          state={item.presence}
                          size="sm"
                          className="absolute -bottom-0.5 -right-0.5 ring-2 ring-[var(--spa-bg-deck)]"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="flex items-center gap-1 min-w-0">
                            <span
                              className={cn(
                                'text-xs truncate',
                                item.unreadCount > 0
                                  ? 'font-bold text-[var(--spa-text-primary)]'
                                  : 'font-semibold text-slate-200'
                              )}
                            >
                              {item.title}
                            </span>
                            {isE2ee && (
                              <Lock className="size-2.5 text-[var(--spa-emerald)] shrink-0" />
                            )}
                          </span>
                          <span className="spa-tabular text-[9px] text-[var(--spa-text-muted)] shrink-0">
                            {formatShortTime(item.lastMessageAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1.5 mt-0.5">
                          <span
                            className={cn(
                              'font-mono text-[10px] truncate',
                              item.unreadCount > 0
                                ? 'text-[var(--spa-text-primary)]'
                                : 'text-[var(--spa-text-secondary)]'
                            )}
                          >
                            {item.preview}
                          </span>
                          {item.unreadCount > 0 && (
                            <span
                              className={cn(
                                'px-1.5 py-0.5 spa-comms-unread-pill spa-comms-alert-pulse text-[#05070d] text-[9px] leading-none shrink-0',
                                isE2ee ? 'bg-[var(--spa-emerald)]' : 'bg-[var(--spa-cyan)]'
                              )}
                            >
                              {item.unreadCount > 99 ? '99+' : item.unreadCount}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                }

                // Group row
                const isActive =
                  activeTarget?.kind === 'group' && activeTarget.channelId === item.channel.id;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => onSelectChannel('group', item.channel)}
                    className={cn(
                      'w-full text-left px-2.5 py-2 spa-comms-row border flex items-center gap-2.5 cursor-pointer',
                      isActive
                        ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] spa-comms-signal-cyan'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]/55 hover:border-[var(--spa-border-dim)] hover:bg-[var(--spa-surface-bulkhead)]'
                    )}
                  >
                    <div className="size-8 spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] flex items-center justify-center text-[var(--spa-cyan)] shrink-0">
                      <Hash className="size-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={cn(
                            'text-xs truncate',
                            item.unreadCount > 0
                              ? 'font-bold text-[var(--spa-text-primary)]'
                              : 'font-semibold text-slate-200'
                          )}
                        >
                          {item.title}
                        </span>
                        <span className="spa-tabular text-[9px] text-[var(--spa-text-muted)] shrink-0">
                          {formatShortTime(item.lastMessageAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 mt-0.5">
                        <span className="font-mono text-[10px] text-[var(--spa-text-secondary)] truncate">
                          {item.preview}
                        </span>
                        {item.unreadCount > 0 && (
                          <span className="px-1.5 py-0.5 spa-comms-unread-pill spa-comms-alert-pulse bg-[var(--spa-cyan)] text-[#05070d] text-[9px] leading-none shrink-0">
                            {item.unreadCount > 99 ? '99+' : item.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}

              {/* Empty Inbox State */}
              {inboxFilter !== 'party' &&
                filteredFeed.length === 0 &&
                searchQuery.trim().length < 2 && (
                  <div className="py-10 px-4 text-center flex flex-col items-center gap-2 text-[var(--spa-text-muted)]">
                    <MessageSquare className="size-6 opacity-55" />
                    <div className="font-mono text-[11px] leading-relaxed">
                      {inboxFilter === 'unread'
                        ? 'All caught up — no unread threads.'
                        : inboxFilter === 'groups'
                          ? 'No group channels yet. Click + above to create one.'
                          : 'No threads yet. Search above to message any commander.'}
                    </div>
                  </div>
                )}

              {/* Inline Fleet Directory Search Results (query.length >= 2) */}
              {searchQuery.trim().length >= 2 && (
                <div className="pt-2 mt-1 border-t border-[var(--spa-border-dim)] flex flex-col gap-1">
                  <div className="px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--spa-cyan-hot)] spa-tabular">
                    {searchingRemote
                      ? 'Scanning Fleet Directory...'
                      : `Fleet Directory (${remoteUsers.length})`}
                  </div>
                  {remoteUsers.map((u) => {
                    const liveState =
                      presenceMap[u.playerId]?.effectiveState ?? u.presenceStatus;
                    const addKey = `add:${u.playerId}`;
                    return (
                      <div
                        key={u.playerId}
                        className="px-2 py-1.5 spa-surface-well border border-[var(--spa-border-dim)] hover:border-[var(--spa-border-cyan)] flex items-center justify-between gap-1.5 spa-snap"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            onSelectPeerDM({
                              playerId: u.playerId,
                              username: u.username,
                              rankTitle: u.rankTitle,
                              preferredMode: 'standard',
                            });
                          }}
                          className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                        >
                          <PresenceDot state={liveState} />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[var(--spa-text-primary)] truncate">
                              {u.username}
                            </div>
                            <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
                              {u.rankTitle || 'Commander'}
                            </div>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          {u.relationshipStatus === 'none' && (
                            <button
                              type="button"
                              disabled={busyActionKey === addKey}
                              onClick={() =>
                                void handleInlineFriendReq(addKey, () =>
                                  sendFriendRequest(u.playerId)
                                )
                              }
                              title="Send Friend Request"
                              className="p-1.5 spa-chamfer-sm border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan-hot)] hover:bg-[rgba(0,229,255,0.22)] spa-snap cursor-pointer"
                            >
                              <UserPlus className="size-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              onSelectPeerDM({
                                playerId: u.playerId,
                                username: u.username,
                                rankTitle: u.rankTitle,
                                preferredMode: 'standard',
                              });
                            }}
                            title="Start Direct Message"
                            className="p-1.5 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)] hover:text-[var(--spa-cyan-hot)] spa-snap cursor-pointer"
                          >
                            <MessageSquare className="size-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {!searchingRemote && remoteUsers.length === 0 && (
                    <div className="py-4 text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
                      No commanders found for &ldquo;{searchQuery.trim()}&rdquo;.
                    </div>
                  )}
                </div>
              )}
            </div>
          </ScrollArea>
        </div>
      )}

      {/* Create Group Dialog */}
      <Dialog open={createGroupOpen} onOpenChange={setCreateGroupOpen}>
        <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="cyan"
            contentClassName="p-5 gap-4"
          >
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
                Squadron Group Channel
              </DialogDescription>
              <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
                Create Group Chat
              </DialogTitle>
            </DialogHeader>

            <form onSubmit={(e) => void handleCreateGroup(e)} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Group Name
                </Label>
                <Input
                  value={groupName}
                  maxLength={80}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="Corsair Vanguard, Fleet Command..."
                  className="h-9 text-xs font-mono spa-input-deck"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Add Friends ({selectedMemberIds.length} selected)
                </Label>
                {friendsOverview.friends.length === 0 ? (
                  <div className="text-[11px] font-mono text-slate-500 py-2">
                    No friends added yet — you can invite commanders later from the Inspector.
                  </div>
                ) : (
                  <div className="max-h-40 overflow-y-auto flex flex-col gap-1 pr-1">
                    {friendsOverview.friends.map((f) => {
                      const picked = selectedMemberIds.includes(f.playerId);
                      return (
                        <button
                          key={f.playerId}
                          type="button"
                          onClick={() =>
                            setSelectedMemberIds((prev) =>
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
                disabled={!groupName.trim() || submittingCreate}
              >
                <Plus className="size-4" />
                <span>{submittingCreate ? 'Creating...' : 'Create Group'}</span>
              </ChamferButton>
            </form>
          </TacticalFrame>
        </DialogContent>
      </Dialog>

      {/* Start Battle Party Dialog */}
      <Dialog open={createPartyOpen} onOpenChange={setCreatePartyOpen}>
        <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="amber"
            contentClassName="p-5 gap-4"
          >
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-amber-300">
                Squad Telemetry
              </DialogDescription>
              <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
                Form a Battle Party
              </DialogTitle>
            </DialogHeader>

            <form onSubmit={(e) => void handleCreateParty(e)} className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Party Name
                </Label>
                <Input
                  value={partyName}
                  maxLength={60}
                  onChange={(e) => setPartyName(e.target.value)}
                  placeholder="Strike Squad"
                  className="h-9 text-xs font-mono spa-input-deck"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-mono uppercase text-slate-400">
                  Max Squad Size
                </span>
                <div className="flex items-center gap-1">
                  {[2, 4, 6, 8].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => setPartyMaxMembers(sz)}
                      className={cn(
                        'px-2.5 py-1 spa-chamfer-sm border font-mono text-[11px] cursor-pointer',
                        partyMaxMembers === sz
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-slate-950 border-slate-800 text-slate-400'
                      )}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </div>

              <ChamferButton
                type="submit"
                variant="primary"
                size="md"
                disabled={submittingCreate}
              >
                <Users className="size-4" />
                <span>{submittingCreate ? 'Forming Party...' : 'Create Party'}</span>
              </ChamferButton>
            </form>
          </TacticalFrame>
        </DialogContent>
      </Dialog>
    </aside>
  );
};
