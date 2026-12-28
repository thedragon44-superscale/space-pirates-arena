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
  Hash,
  Lock,
  MessageSquare,
  Plus,
  Search,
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
}) => {
  const activeTarget = useCommsUiStore((s) => s.activeTarget);
  const inboxFilter = useCommsUiStore((s) => s.inboxFilter);
  const setInboxFilter = useCommsUiStore((s) => s.setInboxFilter);
  const leftPaneMode = useCommsUiStore((s) => s.leftPaneMode);
  const setLeftPaneMode = useCommsUiStore((s) => s.setLeftPaneMode);
  const searchFocusNonce = useCommsUiStore((s) => s.searchFocusNonce);

  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteUsers, setRemoteUsers] = useState<E2EEUserDirectoryEntry[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [requestsExpanded, setRequestsExpanded] = useState(false);
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [railError, setRailError] = useState<string | null>(null);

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

  return (
    <aside className="w-[310px] shrink-0 border-r border-[var(--spa-border-dim)] bg-[rgba(5,9,17,0.94)] flex flex-col min-h-0">
      {/* Top Utility Bar */}
      <div className="shrink-0 h-11 px-2.5 border-b border-[var(--spa-border-dim)] bg-[rgba(7,12,22,0.92)] flex items-center justify-between gap-2">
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
                ? 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-cyan)] text-cyan-200'
                : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-slate-300 hover:border-[var(--spa-border-cyan)] hover:text-cyan-200'
            )}
          >
            <Users className="size-3.5" />
            {friendsOverview.incomingRequests.length > 0 && (
              <span className="absolute -top-1 -right-1 size-2 rounded-full bg-[var(--spa-emerald)]" />
            )}
          </button>

          {/* Create Group / Start Party Popover */}
          <Popover open={createMenuOpen} onOpenChange={setCreateMenuOpen}>
            <PopoverTrigger
              className="inline-flex items-center justify-center size-7 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-cyan)] text-slate-300 hover:text-cyan-200 spa-snap cursor-pointer"
              title="Create Group or Start Party"
            >
              <Plus className="size-3.5" />
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-52 p-1.5 gap-1 border border-[var(--spa-border-cyan)]"
            >
              <button
                type="button"
                onClick={() => {
                  setCreateMenuOpen(false);
                  setGroupName('');
                  setSelectedMemberIds([]);
                  setCreateGroupOpen(true);
                }}
                className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm hover:bg-[rgba(0,229,255,0.12)] text-left font-mono text-xs text-slate-100 cursor-pointer"
              >
                <Hash className="size-3.5 text-cyan-400 shrink-0" />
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
                className="w-full flex items-center gap-2 px-2.5 py-1.5 spa-chamfer-sm hover:bg-[rgba(255,157,0,0.14)] text-left font-mono text-xs text-slate-100 cursor-pointer"
              >
                <Users className="size-3.5 text-amber-400 shrink-0" />
                <span>{activeParty ? 'Open Active Party' : 'Start Battle Party'}</span>
              </button>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      {/* Directory Mode */}
      {leftPaneMode === 'directory' ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="shrink-0 px-2.5 py-2 border-b border-[var(--spa-border-dim)] bg-[rgba(9,15,28,0.85)] flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setLeftPaneMode('inbox')}
              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-cyan-300 hover:text-cyan-100 cursor-pointer"
            >
              <ArrowLeft className="size-3.5" />
              <span>Back to Inbox</span>
            </button>
            <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
              Directory
            </span>
          </div>
          <CommsFriendsPanel
            compact
            activePartyId={activeParty?.id ?? null}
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
          <div className="shrink-0 p-2.5 border-b border-[var(--spa-border-dim)]">
            <div className="relative">
              <Search className="size-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search chats or commanders..."
                className="h-8 pl-8 pr-7 text-xs font-mono bg-slate-950/90 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          </div>

          {railError && (
            <div className="mx-2.5 mt-2 px-2.5 py-1 rounded border border-rose-500/45 bg-rose-950/40 font-mono text-[10px] text-rose-200 flex items-center justify-between gap-2">
              <span className="truncate">{railError}</span>
              <button type="button" onClick={() => setRailError(null)} className="cursor-pointer">
                <X className="size-3" />
              </button>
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

          {/* Filter Chips */}
          <div className="shrink-0 px-2.5 py-2 border-b border-[var(--spa-border-dim)] flex items-center gap-1">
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
                  className={cn(
                    'flex-1 py-1 spa-chamfer-sm border font-mono text-[10px] uppercase tracking-wider cursor-pointer spa-snap',
                    active
                      ? 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-cyan)] text-cyan-200'
                      : 'bg-slate-950/70 border-slate-800/90 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                  )}
                >
                  {label}
                </button>
              );
            })}
          </div>

          {/* Pinned Active Battle Party Row */}
          {showPinnedParty && activeParty && (
            <div className="shrink-0 p-2 border-b border-amber-500/30 bg-amber-950/15">
              <button
                type="button"
                onClick={() => onSelectChannel('party', activeParty)}
                className={cn(
                  'w-full text-left px-2.5 py-2 spa-chamfer-sm border flex items-center gap-2.5 cursor-pointer spa-snap',
                  activeTarget?.kind === 'party' && activeTarget.channelId === activeParty.id
                    ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                    : 'bg-slate-950/80 border-amber-500/40 hover:border-amber-400/80 text-slate-100'
                )}
              >
                <div className="size-9 rounded-full bg-amber-500/20 border border-amber-400/60 flex items-center justify-center text-amber-300 shrink-0">
                  <Users className="size-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-amber-200 truncate">
                      {activeParty.name}
                    </span>
                    <span className="px-1.5 py-0 rounded bg-emerald-500/20 border border-emerald-500/40 font-mono text-[9px] text-emerald-300 shrink-0">
                      {partyReadyCount}/{partyTotalCount} Ready
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-0.5">
                    <span className="font-mono text-[10px] text-amber-300/80 truncate">
                      Active Battle Party
                    </span>
                    {activeParty.unreadCount > 0 && (
                      <span className="px-1.5 py-0 rounded-full bg-amber-400 text-slate-950 font-mono text-[9px] font-bold shrink-0">
                        {activeParty.unreadCount}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            </div>
          )}

          {/* Collapsible Requests Banner (Friend Requests + Party/Group Invites) */}
          {totalRequests > 0 && (
            <div className="shrink-0 border-b border-emerald-500/30 bg-emerald-950/15">
              <button
                type="button"
                onClick={() => setRequestsExpanded((v) => !v)}
                className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-emerald-950/30"
              >
                <span className="flex items-center gap-2 font-mono text-[11px] font-semibold text-emerald-200">
                  <Bell className="size-3.5 text-emerald-400 shrink-0" />
                  <span>Requests &amp; Invites</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="px-1.5 py-0 rounded-full bg-emerald-400 text-slate-950 font-mono text-[9px] font-bold">
                    {totalRequests}
                  </span>
                  {requestsExpanded ? (
                    <ChevronDown className="size-3.5 text-emerald-300" />
                  ) : (
                    <ChevronRight className="size-3.5 text-emerald-300" />
                  )}
                </span>
              </button>

              {requestsExpanded && (
                <div className="px-2.5 pb-2.5 flex flex-col gap-1.5 max-h-52 overflow-y-auto">
                  {friendsOverview.incomingRequests.map((req) => {
                    const key = `fr:${req.playerId}`;
                    return (
                      <div
                        key={key}
                        className="px-2 py-1.5 rounded border border-emerald-500/35 bg-slate-950/85 flex items-center justify-between gap-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-slate-100 truncate">
                            {req.username}
                          </div>
                          <div className="text-[9px] font-mono text-emerald-300">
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
                            className="p-1 rounded bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/35 cursor-pointer"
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
                            className="p-1 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer"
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
                        className="px-2 py-1.5 rounded border border-amber-500/35 bg-slate-950/85 flex items-center justify-between gap-1.5"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-bold text-slate-100 truncate">
                            {inv.channelName}
                          </div>
                          <div className="text-[9px] font-mono text-amber-300 truncate">
                            {inv.channelKind === 'party' ? 'Party' : 'Group'} · from{' '}
                            {inv.inviterUsername}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busyActionKey === key}
                            onClick={() => void handleAcceptChannelInvite(inv)}
                            className="p-1 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 hover:bg-amber-500/35 cursor-pointer"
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
                            className="p-1 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-rose-300 cursor-pointer"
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
            <div className="p-2 flex flex-col gap-1">
              {/* Party filter empty CTA */}
              {inboxFilter === 'party' && !activeParty && (
                <div className="py-8 px-3 text-center flex flex-col items-center gap-2.5">
                  <Users className="size-7 text-amber-400/60" />
                  <div className="font-mono text-xs text-slate-400">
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
                        'w-full text-left px-2.5 py-2 spa-chamfer-sm border flex items-center gap-2.5 cursor-pointer spa-snap',
                        isActive
                          ? item.latestMode === 'e2ee'
                            ? 'bg-[rgba(16,185,129,0.16)] border-[var(--spa-emerald)]'
                            : 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-cyan)]'
                          : 'bg-[rgba(8,12,22,0.55)] border-transparent hover:border-[var(--spa-border-dim)] hover:bg-[rgba(12,18,32,0.75)]'
                      )}
                    >
                      <div className="relative size-9 rounded-full bg-slate-900 border border-slate-700/80 flex items-center justify-center font-display text-xs font-bold text-slate-200 shrink-0">
                        <span>{initial}</span>
                        <PresenceDot
                          state={item.presence}
                          size="sm"
                          className="absolute -bottom-0.5 -right-0.5 ring-2 ring-[#050911]"
                        />
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="flex items-center gap-1 min-w-0">
                            <span
                              className={cn(
                                'text-xs truncate',
                                item.unreadCount > 0
                                  ? 'font-bold text-white'
                                  : 'font-semibold text-slate-100'
                              )}
                            >
                              {item.title}
                            </span>
                            {item.latestMode === 'e2ee' && (
                              <Lock className="size-2.5 text-emerald-400 shrink-0" />
                            )}
                          </span>
                          <span className="font-mono text-[9px] text-slate-500 shrink-0">
                            {formatShortTime(item.lastMessageAt)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1.5 mt-0.5">
                          <span
                            className={cn(
                              'font-mono text-[11px] truncate',
                              item.unreadCount > 0 ? 'text-slate-200' : 'text-slate-400'
                            )}
                          >
                            {item.preview}
                          </span>
                          {item.unreadCount > 0 && (
                            <span className="px-1.5 py-0 rounded-full bg-[var(--spa-cyan)] text-slate-950 font-mono text-[9px] font-bold shrink-0">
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
                      'w-full text-left px-2.5 py-2 spa-chamfer-sm border flex items-center gap-2.5 cursor-pointer spa-snap',
                      isActive
                        ? 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-cyan)]'
                        : 'bg-[rgba(8,12,22,0.55)] border-transparent hover:border-[var(--spa-border-dim)] hover:bg-[rgba(12,18,32,0.75)]'
                    )}
                  >
                    <div className="size-9 rounded-full bg-cyan-950/50 border border-cyan-500/40 flex items-center justify-center text-cyan-300 shrink-0">
                      <Hash className="size-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-1.5">
                        <span
                          className={cn(
                            'text-xs truncate',
                            item.unreadCount > 0
                              ? 'font-bold text-white'
                              : 'font-semibold text-slate-100'
                          )}
                        >
                          {item.title}
                        </span>
                        <span className="font-mono text-[9px] text-slate-500 shrink-0">
                          {formatShortTime(item.lastMessageAt)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-1.5 mt-0.5">
                        <span className="font-mono text-[11px] text-slate-400 truncate">
                          {item.preview}
                        </span>
                        {item.unreadCount > 0 && (
                          <span className="px-1.5 py-0 rounded-full bg-[var(--spa-cyan)] text-slate-950 font-mono text-[9px] font-bold shrink-0">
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
                  <div className="py-10 px-4 text-center flex flex-col items-center gap-2 text-slate-500">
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
                  <div className="px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-[0.14em] text-cyan-300">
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
                        className="px-2 py-1.5 spa-chamfer-sm border border-slate-800/90 hover:border-cyan-500/40 bg-slate-950/75 flex items-center justify-between gap-1.5"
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
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {u.username}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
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
                              className="p-1.5 rounded border border-cyan-500/40 bg-cyan-950/40 text-cyan-300 hover:bg-cyan-900/50 cursor-pointer"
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
                            className="p-1.5 rounded border border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-400 hover:text-cyan-200 cursor-pointer"
                          >
                            <MessageSquare className="size-3" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                  {!searchingRemote && remoteUsers.length === 0 && (
                    <div className="py-4 text-center font-mono text-[11px] text-slate-500">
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
                  className="h-9 text-xs font-mono bg-slate-950 border-slate-700"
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
                  className="h-9 text-xs font-mono bg-slate-950 border-slate-700"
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
