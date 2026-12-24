// src/services/commsService.ts
// E2EE Direct Messaging HTTP & WebSocket Ticket Client + Unread Badge Zustand Store.
import { create } from 'zustand';
import { getApiBaseUrl, getWsBaseUrl } from '../config';
import { getAuthHeaders } from './walletService';

export interface E2EEKeyBundle {
  id: number;
  playerId: number;
  keyVersion: number;
  algorithm: string;
  publicKeyJwk: string;
  encryptedPrivateKey?: string | null;
  backupSalt?: string | null;
  backupIv?: string | null;
  backupKdf?: {
    name?: string;
    iterations?: number;
    hash?: string;
  } | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface E2EEMyKeysResponse {
  activeKey: E2EEKeyBundle | null;
  historicalKeys: E2EEKeyBundle[];
}

export interface E2EEPublicKeyView {
  playerId: number;
  username?: string;
  keyVersion: number;
  algorithm: string;
  publicKeyJwk: string;
  isActive: boolean;
  createdAt: string;
}

export interface E2EEPeerKeysResponse {
  playerId: number;
  username: string;
  activeKey: E2EEPublicKeyView | null;
  publicKeys: E2EEPublicKeyView[];
}

export interface MessageReactionSummary {
  emoji: string;
  count: number;
  playerIds: number[];
  meReacted: boolean;
}

export interface E2EEEncryptedMessage {
  id: number;
  clientMsgId: string;
  conversationId: number;
  senderId: number;
  receiverId: number;
  ciphertext: string;
  iv: string;
  senderKeyVersion: number;
  receiverKeyVersion: number;
  replyToId?: number | null;
  editedAt?: string | null;
  deletedAt?: string | null;
  reactions?: MessageReactionSummary[];
  createdAt: string;
}

export interface E2EEInboxConversation {
  conversationId: number;
  peerPlayerId: number;
  peerUsername: string;
  peerRankTitle?: string;
  peerRankAbbreviation?: string;
  peerActiveKey?: E2EEPublicKeyView | null;
  lastMessage?: E2EEEncryptedMessage | null;
  myLastReadId: number;
  peerLastReadId: number;
  unreadCount: number;
  lastMessageAt?: string | null;
}

export interface E2EEMessagesPageResponse {
  conversationId: number;
  peerPlayerId: number;
  peerUsername: string;
  messages: E2EEEncryptedMessage[];
  nextBeforeId?: number | null;
  hasMore: boolean;
  myLastReadId: number;
  peerLastReadId: number;
}

export interface E2EEUserDirectoryEntry {
  playerId: number;
  username: string;
  rankTitle?: string;
  rankAbbreviation?: string;
  hasE2eeKey: boolean;
  e2eeOptIn?: boolean;
  activeKeyVersion?: number;
  relationshipStatus?: 'none' | 'friend' | 'pending_in' | 'pending_out' | 'blocked';
  presenceStatus?: string;
  customStatus?: string;
}

export interface CommsBadgeSummary {
  dmStandardUnread: number;
  dmE2eeUnread: number;
  partyUnread: number;
  groupUnread: number;
  pendingFriendRequests: number;
  pendingChannelInvites: number;
  totalUnread: number;
}

async function readErr(res: Response, fallback: string): Promise<string> {
  const txt = (await res.text()).trim();
  return txt || `${fallback} (HTTP ${res.status})`;
}

export async function fetchMyE2EEKeys(): Promise<E2EEMyKeysResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/e2ee/keys/me`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to fetch E2EE keys'));
  return res.json();
}

export async function uploadE2EEKeyBundle(payload: {
  algorithm: string;
  publicKeyJwk: string;
  encryptedPrivateKey?: string;
  backupSalt?: string;
  backupIv?: string;
  backupKdf?: { name: 'PBKDF2'; iterations: number; hash: 'SHA-256' };
  rotate?: boolean;
}): Promise<E2EEKeyBundle> {
  const res = await fetch(`${getApiBaseUrl()}/api/e2ee/keys`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to upload E2EE key bundle'));
  return res.json();
}

export async function fetchPeerE2EEKeys(peerPlayerId: number): Promise<E2EEPeerKeysResponse> {
  const res = await fetch(`${getApiBaseUrl()}/api/e2ee/keys/${peerPlayerId}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to fetch recipient public key'));
  return res.json();
}

export async function fetchPublicKeysBatch(
  playerIds: number[]
): Promise<Record<number, E2EEPublicKeyView[]>> {
  if (playerIds.length === 0) return {};
  const res = await fetch(`${getApiBaseUrl()}/api/e2ee/keys/batch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ playerIds }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to fetch peer public keys'));
  const data = await res.json();
  return (data?.keysByPlayer as Record<number, E2EEPublicKeyView[]>) ?? {};
}

export async function mintCommsWSTicket(): Promise<{ ticket: string; expiresInSeconds: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/ws/ticket`, {
    method: 'POST',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to mint WebSocket ticket'));
  return res.json();
}

export function buildCommsWSUrl(ticket: string): string {
  return `${getWsBaseUrl()}/ws/comms?ticket=${encodeURIComponent(ticket)}`;
}

export async function fetchCommsInbox(limit = 50): Promise<E2EEInboxConversation[]> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/inbox?limit=${limit}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to fetch inbox'));
  const data = await res.json();
  return Array.isArray(data?.conversations) ? data.conversations : [];
}

export async function fetchCommsUnreadSummary(): Promise<CommsBadgeSummary> {
  const empty: CommsBadgeSummary = {
    dmStandardUnread: 0,
    dmE2eeUnread: 0,
    partyUnread: 0,
    groupUnread: 0,
    pendingFriendRequests: 0,
    pendingChannelInvites: 0,
    totalUnread: 0,
  };
  const res = await fetch(`${getApiBaseUrl()}/api/comms/unread`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) return empty;
  const data = await res.json();
  if (data?.summary && typeof data.summary === 'object') {
    const s = data.summary as Partial<CommsBadgeSummary>;
    return {
      dmStandardUnread: Math.max(0, Math.trunc(s.dmStandardUnread ?? 0)),
      dmE2eeUnread: Math.max(0, Math.trunc(s.dmE2eeUnread ?? 0)),
      partyUnread: Math.max(0, Math.trunc(s.partyUnread ?? 0)),
      groupUnread: Math.max(0, Math.trunc(s.groupUnread ?? 0)),
      pendingFriendRequests: Math.max(0, Math.trunc(s.pendingFriendRequests ?? 0)),
      pendingChannelInvites: Math.max(0, Math.trunc(s.pendingChannelInvites ?? 0)),
      totalUnread: Math.max(0, Math.trunc(s.totalUnread ?? data.unreadCount ?? 0)),
    };
  }
  const count = typeof data?.unreadCount === 'number' ? Math.max(0, Math.trunc(data.unreadCount)) : 0;
  return { ...empty, dmE2eeUnread: count, totalUnread: count };
}

export async function fetchCommsUnreadCount(): Promise<number> {
  const s = await fetchCommsUnreadSummary();
  return s.totalUnread;
}

export async function searchCommsUsers(
  query: string,
  signal?: AbortSignal
): Promise<E2EEUserDirectoryEntry[]> {
  const q = new URLSearchParams();
  if (query.trim()) q.set('q', query.trim());
  q.set('limit', '20');
  const res = await fetch(`${getApiBaseUrl()}/api/comms/users?${q.toString()}`, {
    headers: getAuthHeaders(),
    signal,
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to search commanders'));
  const data = await res.json();
  return Array.isArray(data?.users) ? data.users : [];
}

export async function fetchConversationMessages(
  peerId: number,
  params: { beforeId?: number; afterId?: number; limit?: number } = {}
): Promise<E2EEMessagesPageResponse> {
  const q = new URLSearchParams();
  if (params.beforeId && params.beforeId > 0) q.set('beforeId', String(params.beforeId));
  if (params.afterId && params.afterId > 0) q.set('afterId', String(params.afterId));
  if (params.limit && params.limit > 0) q.set('limit', String(params.limit));
  const qs = q.toString();
  const res = await fetch(
    `${getApiBaseUrl()}/api/comms/conversations/${peerId}/messages${qs ? `?${qs}` : ''}`,
    { headers: getAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readErr(res, 'Failed to load messages'));
  return res.json();
}

export async function markConversationRead(
  peerId: number,
  upToMessageId?: number
): Promise<{ conversationId: number; lastReadId: number }> {
  const res = await fetch(`${getApiBaseUrl()}/api/comms/conversations/${peerId}/read`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
    body: JSON.stringify({ upToMessageId: upToMessageId ?? 0 }),
  });
  if (!res.ok) throw new Error(await readErr(res, 'Failed to mark conversation read'));
  return res.json();
}

// Lightweight Zustand badge store for GlobalNavHeader & Fleet Comms tab indicators
interface CommsBadgeState {
  unreadCount: number;
  summary: CommsBadgeSummary;
  setUnreadCount: (count: number) => void;
  setSummary: (summary: CommsBadgeSummary) => void;
  refreshUnreadCount: (force?: boolean) => Promise<void>;
  reset: () => void;
}

const EMPTY_BADGE_SUMMARY: CommsBadgeSummary = {
  dmStandardUnread: 0,
  dmE2eeUnread: 0,
  partyUnread: 0,
  groupUnread: 0,
  pendingFriendRequests: 0,
  pendingChannelInvites: 0,
  totalUnread: 0,
};

let unreadRefreshInFlight: Promise<void> | null = null;
let unreadRefreshGen = 0;
let lastUnreadRefreshAtMs = 0;
const UNREAD_REFRESH_DEDUP_MS = 1000;

export const useCommsBadgeStore = create<CommsBadgeState>((set) => ({
  unreadCount: 0,
  summary: EMPTY_BADGE_SUMMARY,
  setUnreadCount: (count) => set({ unreadCount: Math.max(0, Math.trunc(count)) }),
  setSummary: (summary) =>
    set({
      summary,
      unreadCount: Math.max(0, Math.trunc(summary.totalUnread)),
    }),
  refreshUnreadCount: async (force = false) => {
    if (unreadRefreshInFlight) {
      return unreadRefreshInFlight;
    }
    const now = Date.now();
    if (!force && lastUnreadRefreshAtMs > 0 && now - lastUnreadRefreshAtMs < UNREAD_REFRESH_DEDUP_MS) {
      return;
    }
    const gen = unreadRefreshGen;
    unreadRefreshInFlight = (async () => {
      try {
        const summary = await fetchCommsUnreadSummary();
        if (gen !== unreadRefreshGen) return;
        lastUnreadRefreshAtMs = Date.now();
        set({
          summary,
          unreadCount: Math.max(0, Math.trunc(summary.totalUnread)),
        });
      } catch {
        // Non-fatal if migration isn't applied yet
      } finally {
        if (gen === unreadRefreshGen) {
          unreadRefreshInFlight = null;
        }
      }
    })();
    return unreadRefreshInFlight;
  },
  reset: () => {
    unreadRefreshGen += 1;
    unreadRefreshInFlight = null;
    lastUnreadRefreshAtMs = 0;
    set({ unreadCount: 0, summary: EMPTY_BADGE_SUMMARY });
  },
}));
