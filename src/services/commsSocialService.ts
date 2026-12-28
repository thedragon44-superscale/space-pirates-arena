// src/services/commsSocialService.ts
// Fleet Comms Social Suite API client (Friends, Presence, Blocks, Standard TLS DMs,
// Parties, Group Chats, Reactions, Edits/Deletes) + Persistent Singleton WS Uplink Store.
import { create } from 'zustand';
import { getApiBaseUrl } from '../config';
import { getAuthHeaders } from './walletService';
import {
  type E2EEEncryptedMessage,
  type MessageReactionSummary,
  buildCommsWSUrl,
  mintCommsWSTicket,
  useCommsBadgeStore,
} from './commsService';

export type PresencePreference = 'online' | 'away' | 'dnd' | 'invisible';
export type EffectivePresence = 'online' | 'away' | 'dnd' | 'in_lobby' | 'in_match' | 'offline';
export type DMPrivacy = 'everyone' | 'friends_only';
export type ChannelKind = 'dm' | 'party' | 'group';

export interface PlayerSocialSettings {
  playerId: number;
  presenceStatus: PresencePreference;
  activityStatus: string;
  customStatus: string;
  dmPrivacy: DMPrivacy;
  e2eeOptIn: boolean;
  lastSeenAt: string;
  updatedAt: string;
}

export interface PlayerPresenceView {
  playerId: number;
  effectiveState: EffectivePresence;
  activityStatus?: string;
  customStatus?: string;
  lastSeenAt: string;
}

export interface FriendEntry {
  relationshipId: number;
  playerId: number;
  username: string;
  rankTitle?: string;
  rankAbbreviation?: string;
  status: 'accepted' | 'pending_in' | 'pending_out';
  presenceStatus: EffectivePresence | string;
  activityStatus?: string;
  customStatus?: string;
  lastSeenAt?: string | null;
  hasE2eeKey: boolean;
  e2eeOptIn: boolean;
  createdAt: string;
}

export interface BlockedPlayerEntry {
  playerId: number;
  username: string;
  rankTitle?: string;
  rankAbbreviation?: string;
  blockedAt: string;
}

export interface FriendsOverviewResponse {
  friends: FriendEntry[];
  incomingRequests: FriendEntry[];
  outgoingRequests: FriendEntry[];
  blocked: BlockedPlayerEntry[];
}

export interface CommsChannelMember {
  channelId: number;
  playerId: number;
  username: string;
  rankTitle?: string;
  rankAbbreviation?: string;
  role: 'leader' | 'member';
  isReady: boolean;
  isMuted: boolean;
  lastReadMessageId: number;
  presenceStatus: EffectivePresence | string;
  activityStatus?: string;
  customStatus?: string;
  lastSeenAt?: string | null;
  hasE2eeKey: boolean;
  e2eeOptIn: boolean;
  joinedAt: string;
}

export interface LobbyInviteMetadata {
  roomId: string;
  roomName?: string;
  modeName?: string;
  mapName?: string;
}

export interface CommsChannelMessage {
  id: number;
  clientMsgId: string;
  channelId: number;
  senderId?: number | null;
  senderUsername?: string;
  senderRankAbbreviation?: string;
  msgType: 'text' | 'system' | 'lobby_invite';
  body: string;
  metadata?: LobbyInviteMetadata | Record<string, unknown> | null;
  replyToId?: number | null;
  replyPreview?: string;
  replySenderName?: string;
  editedAt?: string | null;
  deletedAt?: string | null;
  reactions?: MessageReactionSummary[];
  createdAt: string;
  pending?: boolean;
}

export interface CommsChannelSummary {
  id: number;
  kind: ChannelKind;
  name: string;
  ownerId?: number | null;
  maxMembers: number;
  linkedRoomId?: string;
  isActive: boolean;
  myRole: 'leader' | 'member';
  myIsReady: boolean;
  myIsMuted: boolean;
  myLastReadId: number;
  peerLastReadId?: number;
  unreadCount: number;
  memberCount: number;
  peerPlayerId?: number;
  peerUsername?: string;
  peerRankTitle?: string;
  peerPresence?: EffectivePresence | string;
  peerActivity?: string;
  peerCustomStatus?: string;
  peerHasE2eeKey?: boolean;
  peerE2eeOptIn?: boolean;
  lastMessage?: CommsChannelMessage | null;
  lastMessageAt?: string | null;
  members?: CommsChannelMember[];
  createdAt: string;
}

export interface CommsChannelMessagesPage {
  channelId: number;
  kind: ChannelKind;
  messages: CommsChannelMessage[];
  nextBeforeId?: number | null;
  hasMore: boolean;
  myLastReadId: number;
  peerLastReadId?: number;
}

export interface CommsChannelInvite {
  id: number;
  channelId: number;
  channelKind: ChannelKind;
  channelName: string;
  inviterId: number;
  inviterUsername: string;
  inviteeId: number;
  inviteeUsername: string;
  status: string;
  expiresAt?: string | null;
  createdAt: string;
}

export type CommsWsEvent = Record<string, unknown> & { type: string };

async function readErr(res: Response, fallback: string): Promise<string> {
  const txt = (await res.text()).trim();
  return txt || `${fallback} (HTTP ${res.status})`;
}

// ============================================================================
// Social Settings & Presence API
// ============================================================================

export async function fetchSocialSettings(): Promise<PlayerSocialSettings> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/settings`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to load social settings'));
  return res.json();
}

export async function updateSocialSettings(payload: {
  presenceStatus?: PresencePreference;
  activityStatus?: string;
  customStatus?: string;
  dmPrivacy?: DMPrivacy;
  e2eeOptIn?: boolean;
}): Promise<PlayerSocialSettings> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to update social settings'));
  return res.json();
}

// ============================================================================
// Friends, Friend Requests & Blocks API
// ============================================================================

export async function fetchFriendsOverview(): Promise<FriendsOverviewResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/friends`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to load friends list'));
  return res.json();
}

export async function sendFriendRequest(
  targetPlayerId: number
): Promise<{ relationshipId: number; status: 'pending' | 'accepted' }> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/friends/request`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ targetPlayerId }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to send friend request'));
  return res.json();
}

export async function acceptFriendRequest(peerPlayerId: number): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/friends/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ peerPlayerId }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to accept friend request'));
}

export async function declineOrCancelFriendRequest(peerPlayerId: number): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/friends/decline`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ peerPlayerId }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to decline/cancel request'));
}

export async function removeFriend(peerPlayerId: number): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/friends/${peerPlayerId}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to remove friend'));
}

export async function blockPlayer(peerPlayerId: number): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/blocks/${peerPlayerId}`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to block player'));
}

export async function unblockPlayer(peerPlayerId: number): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/blocks/${peerPlayerId}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to unblock player'));
}

// ============================================================================
// Standard (TLS) DM Channels, Parties & Group Chats API
// ============================================================================

export async function openDirectChannel(peerPlayerId: number): Promise<CommsChannelSummary> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/dm/${peerPlayerId}`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to open direct message channel'));
  return res.json();
}

export async function fetchMyParty(): Promise<CommsChannelSummary | null> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/party`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to fetch active party'));
  const data = await res.json();
  return (data?.party as CommsChannelSummary | null) ?? null;
}

export async function createParty(name?: string, maxMembers = 4): Promise<CommsChannelSummary> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/party`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ name: name ?? '', maxMembers }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to create party'));
  return res.json();
}

export async function fetchMyChannels(kind?: ChannelKind): Promise<CommsChannelSummary[]> {
  const qs = kind ? `?kind=${encodeURIComponent(kind)}` : '';
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels${qs}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to fetch channels'));
  const data = await res.json();
  return Array.isArray(data?.channels) ? data.channels : [];
}

export async function fetchChannelDetail(channelId: number): Promise<CommsChannelSummary> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to fetch channel details'));
  return res.json();
}

export async function createGroupChannel(
  name: string,
  memberIds: number[] = []
): Promise<CommsChannelSummary> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ name, memberIds }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to create group chat'));
  return res.json();
}

export async function updateChannelMeta(
  channelId: number,
  payload: { name?: string; linkedRoomId?: string }
): Promise<CommsChannelSummary> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to update channel'));
  return res.json();
}

export async function inviteToChannel(
  channelId: number,
  targetPlayerId: number
): Promise<CommsChannelInvite> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}/invite`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ targetPlayerId }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to send invite'));
  return res.json();
}

export async function fetchPendingInvites(): Promise<CommsChannelInvite[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/invites`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to load invites'));
  const data = await res.json();
  return Array.isArray(data?.invites) ? data.invites : [];
}

export async function respondToChannelInvite(
  inviteId: number,
  accept: boolean
): Promise<{ status: string; channel?: CommsChannelSummary | null }> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/invites/${inviteId}/respond`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ accept }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to respond to invite'));
  return res.json();
}

export async function leaveChannel(channelId: number): Promise<{ disbanded: boolean }> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}/leave`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to leave channel'));
  return res.json();
}

export async function kickChannelMember(channelId: number, targetPlayerId: number): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}/kick`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ targetPlayerId }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to remove member'));
}

export async function promoteChannelLeader(
  channelId: number,
  targetPlayerId: number
): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}/promote`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ targetPlayerId }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to transfer leadership'));
}

export async function setPartyReady(channelId: number, isReady: boolean): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}/ready`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ isReady }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to toggle ready status'));
}

export async function setChannelMuted(channelId: number, isMuted: boolean): Promise<void> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}/mute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ isMuted }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to toggle mute'));
}

// ============================================================================
// Channel Messages, E2EE Message Edit/Delete & Reactions API
// ============================================================================

export async function fetchChannelMessages(
  channelId: number,
  params: { beforeId?: number; afterId?: number; limit?: number } = {}
): Promise<CommsChannelMessagesPage> {
  const q = new URLSearchParams();
  if (params.beforeId && params.beforeId > 0) q.set('beforeId', String(params.beforeId));
  if (params.afterId && params.afterId > 0) q.set('afterId', String(params.afterId));
  if (params.limit && params.limit > 0) q.set('limit', String(params.limit));
  const qs = q.toString();
  const res = await fetch(
    `${getApiBaseUrl()}/api/comms/channels/${channelId}/messages${qs ? `?${qs}` : ''}`,
    { headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readErr(res, 'Failed to load messages'));
  return res.json();
}

export async function sendChannelMessageHttp(
  channelId: number,
  payload: {
    clientMsgId: string;
    msgType?: 'text' | 'lobby_invite';
    body: string;
    metadata?: Record<string, unknown>;
    replyToId?: number | null;
  }
): Promise<CommsChannelMessage> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to send message'));
  return res.json();
}

export async function editChannelMessage(
  channelId: number,
  messageId: number,
  body: string
): Promise<CommsChannelMessage> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/comms/channels/${channelId}/messages/${messageId}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({ body }),
    }
  );
  if (!res.ok) throw new Error(await readErr(res, 'Failed to edit message'));
  return res.json();
}

export async function deleteChannelMessage(
  channelId: number,
  messageId: number
): Promise<CommsChannelMessage> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/comms/channels/${channelId}/messages/${messageId}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) throw new Error(await readErr(res, 'Failed to delete message'));
  return res.json();
}

export async function markChannelReadHttp(
  channelId: number,
  upToMessageId?: number
): Promise<{ channelId: number; lastReadId: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/channels/${channelId}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ upToMessageId: upToMessageId ?? 0 }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to mark channel read'));
  return res.json();
}

export async function editE2EEMessage(
  peerId: number,
  messageId: number,
  payload: {
    ciphertext: string;
    iv: string;
    senderKeyVersion: number;
    receiverKeyVersion: number;
  }
): Promise<E2EEEncryptedMessage> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/comms/conversations/${peerId}/messages/${messageId}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) throw new Error(await readErr(res, 'Failed to edit encrypted message'));
  return res.json();
}

export async function deleteE2EEMessage(
  peerId: number,
  messageId: number
): Promise<E2EEEncryptedMessage> {
  const res = await fetch(
    `${getApiBaseUrl()}/api/comms/conversations/${peerId}/messages/${messageId}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) throw new Error(await readErr(res, 'Failed to unsend encrypted message'));
  return res.json();
}

export async function toggleMessageReaction(
  scope: 'channel' | 'e2ee_dm',
  messageId: number,
  emoji: string
): Promise<{ messageId: number; reactions: MessageReactionSummary[] }> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/reactions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ scope, messageId, emoji }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to update reaction'));
  return res.json();
}

// ============================================================================
// Persistent Singleton Real-Time WebSocket Uplink Store (/ws/comms)
// ============================================================================

type WsEventListener = (frame: CommsWsEvent) => void;
const wsListeners = new Set<WsEventListener>();

let activeWs: WebSocket | null = null;
let connectedPlayerId: number | null = null;
let isOpeningSocket = false;
let socketGeneration = 0;
let desiredActivityStatus: '' | 'in_lobby' | 'in_match' = '';
let lastSentActivityStatus: '' | 'in_lobby' | 'in_match' | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let reconnectAttempt = 0;
let badgeRefreshTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleBadgeRefresh(): void {
  if (badgeRefreshTimer) return;
  badgeRefreshTimer = setTimeout(() => {
    badgeRefreshTimer = null;
    void useCommsBadgeStore.getState().refreshUnreadCount(true);
  }, 250);
}

interface CommsRealtimeState {
  wsConnected: boolean;
  reconnectNonce: number;
  presenceByPlayerId: Record<number, PlayerPresenceView>;
  mySettings: PlayerSocialSettings | null;
  connect: (playerId: number) => void;
  disconnect: () => void;
  sendFrame: (payload: Record<string, unknown>) => boolean;
  setMySettings: (settings: PlayerSocialSettings | null) => void;
  loadMySettings: () => Promise<void>;
  setActivityStatus: (activity: '' | 'in_lobby' | 'in_match') => void;
}

export function subscribeCommsWsEvents(listener: WsEventListener): () => void {
  wsListeners.add(listener);
  return () => {
    wsListeners.delete(listener);
  };
}

export const useCommsRealtimeStore = create<CommsRealtimeState>((set, get) => {
  const clearTimers = () => {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
  };

  const openSocket = async (playerId: number) => {
    if (connectedPlayerId !== playerId || isOpeningSocket) return;
    isOpeningSocket = true;
    const gen = ++socketGeneration;
    try {
      const { ticket } = await mintCommsWSTicket();
      if (connectedPlayerId !== playerId || socketGeneration !== gen) return;

      const ws = new WebSocket(buildCommsWSUrl(ticket));
      activeWs = ws;
      isOpeningSocket = false;

      ws.onopen = () => {
        if (activeWs !== ws || connectedPlayerId !== playerId || socketGeneration !== gen) {
          try {
            ws.close();
          } catch {
            // ignore
          }
          return;
        }
        const wasReconnect = reconnectAttempt > 0;
        reconnectAttempt = 0;
        set((s) => ({
          wsConnected: true,
          reconnectNonce: wasReconnect ? s.reconnectNonce + 1 : s.reconnectNonce,
        }));
        void useCommsBadgeStore.getState().refreshUnreadCount(wasReconnect);
        if (desiredActivityStatus !== lastSentActivityStatus) {
          ws.send(JSON.stringify({ type: 'presence.set', activityStatus: desiredActivityStatus }));
          lastSentActivityStatus = desiredActivityStatus;
        }

        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        pingTimer = setInterval(() => {
          if (activeWs === ws && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (ev) => {
        if (activeWs !== ws) return;
        let frame: CommsWsEvent;
        try {
          frame = JSON.parse(String(ev.data)) as CommsWsEvent;
        } catch {
          return;
        }
        if (frame.type === 'presence.update' && frame.presence) {
          const p = frame.presence as PlayerPresenceView;
          if (typeof p.playerId === 'number' && p.playerId > 0) {
            set((s) => ({
              presenceByPlayerId: {
                ...s.presenceByPlayerId,
                [p.playerId]: p,
              },
            }));
          }
        } else if (
          frame.type === 'message.new' ||
          frame.type === 'message.deleted' ||
          frame.type === 'channel.message.new' ||
          frame.type === 'channel.message.deleted' ||
          frame.type === 'friend.updated' ||
          frame.type === 'channel.invite' ||
          frame.type === 'channel.updated' ||
          frame.type === 'channel.read' ||
          frame.type === 'conversation.read'
        ) {
          scheduleBadgeRefresh();
        }

        wsListeners.forEach((fn) => {
          try {
            fn(frame);
          } catch {
            // Isolate listener errors
          }
        });
      };

      ws.onclose = () => {
        if (activeWs !== ws) return;
        activeWs = null;
        clearTimers();
        lastSentActivityStatus = null;
        set({ wsConnected: false });
        if (connectedPlayerId !== playerId || socketGeneration !== gen) return;

        const base = Math.min(30_000, 1000 * Math.pow(2, reconnectAttempt));
        const jitter = Math.floor(Math.random() * 600);
        reconnectAttempt += 1;
        reconnectTimer = setTimeout(() => void openSocket(playerId), base + jitter);
      };
    } catch {
      if (socketGeneration !== gen || connectedPlayerId !== playerId) return;
      isOpeningSocket = false;
      const base = Math.min(30_000, 1000 * Math.pow(2, reconnectAttempt));
      reconnectAttempt += 1;
      reconnectTimer = setTimeout(() => void openSocket(playerId), base);
    } finally {
      if (socketGeneration === gen) {
        isOpeningSocket = false;
      }
    }
  };

  return {
    wsConnected: false,
    reconnectNonce: 0,
    presenceByPlayerId: {},
    mySettings: null,

    connect: (playerId: number) => {
      if (playerId <= 0) return;
      if (
        connectedPlayerId === playerId &&
        (isOpeningSocket ||
          reconnectTimer !== null ||
          (activeWs && activeWs.readyState <= WebSocket.OPEN))
      ) {
        return;
      }
      get().disconnect();
      connectedPlayerId = playerId;
      reconnectAttempt = 0;
      void get().loadMySettings();
      void openSocket(playerId);
    },

    disconnect: () => {
      socketGeneration += 1;
      connectedPlayerId = null;
      isOpeningSocket = false;
      desiredActivityStatus = '';
      lastSentActivityStatus = null;
      reconnectAttempt = 0;
      clearTimers();
      if (badgeRefreshTimer) {
        clearTimeout(badgeRefreshTimer);
        badgeRefreshTimer = null;
      }
      if (activeWs) {
        const old = activeWs;
        activeWs = null;
        try {
          old.close();
        } catch {
          // ignore
        }
      }
      set({ wsConnected: false, presenceByPlayerId: {}, mySettings: null });
    },

    sendFrame: (payload: Record<string, unknown>) => {
      if (!activeWs || activeWs.readyState !== WebSocket.OPEN) return false;
      activeWs.send(JSON.stringify(payload));
      return true;
    },

    setMySettings: (settings) => set({ mySettings: settings }),

    loadMySettings: async () => {
      try {
        const s = await fetchSocialSettings();
        set({ mySettings: s });
      } catch {
        // Non-fatal
      }
    },

    setActivityStatus: (activity) => {
      desiredActivityStatus = activity;
      if (!connectedPlayerId || activity === lastSentActivityStatus) return;
      const sent = get().sendFrame({ type: 'presence.set', activityStatus: activity });
      if (sent) {
        lastSentActivityStatus = activity;
        return;
      }
      // If the socket is currently connecting on boot, ws.onopen will flush desiredActivityStatus
      // over WebSocket without burning an HTTP PUT /api/comms/settings round-trip.
      if (isOpeningSocket || (activeWs && activeWs.readyState === WebSocket.CONNECTING)) {
        return;
      }
      lastSentActivityStatus = activity;
      void updateSocialSettings({ activityStatus: activity }).catch(() => {
        if (lastSentActivityStatus === activity) {
          lastSentActivityStatus = null;
        }
      });
    },
  };
});
