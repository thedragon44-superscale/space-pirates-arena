// src/components/comms/E2EECommsView.tsx
// Unified Fleet Comms Social Hub:
//   - Standard (TLS-encrypted) Direct Messaging ready immediately with zero setup
//   - Opt-In E2EE Secret Direct Messaging (WebCrypto ECDH P-256 + HKDF-SHA256 + AES-256-GCM)
//   - Friends & Social Graph (requests, presence, blocking, DM privacy)
//   - Game Parties (Squads) + Party Chat + Arena Lobby Invite cards
//   - Persistent Group Chats
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Hash,
  KeyRound,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  SecondaryWorkbenchBar,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { getApiBaseUrl } from '../../config';
import { useSubmodeTag } from '../../config/shellStore';
import {
  type E2EEEncryptedMessage,
  type E2EEInboxConversation,
  type E2EEKeyBundle,
  type E2EEPublicKeyView,
  type E2EEUserDirectoryEntry,
  type MessageReactionSummary,
  fetchCommsInbox,
  fetchConversationMessages,
  fetchMyE2EEKeys,
  fetchPeerE2EEKeys,
  fetchPublicKeysBatch,
  markConversationRead,
  searchCommsUsers,
  uploadE2EEKeyBundle,
  useCommsBadgeStore,
} from '../../services/commsService';
import {
  type CommsChannelSummary,
  deleteE2EEMessage,
  editE2EEMessage,
  fetchMyChannels,
  fetchMyParty,
  openDirectChannel,
  subscribeCommsWsEvents,
  toggleMessageReaction,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import {
  type StoredIdentityRecord,
  computeSafetyNumber,
  decryptDirectMessage,
  encryptDirectMessage,
  generateAndWrapIdentityKey,
  loadAllLocalPrivateKeys,
  saveLocalPrivateKey,
  unwrapEncryptedPrivateKey,
} from '../../services/e2eeClient';
import type { PlayerSession } from '../../services/walletService';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { CommsChannelThread } from './CommsChannelThread';
import { CommsFriendsPanel } from './CommsFriendsPanel';
import { CommsGroupsPanel } from './CommsGroupsPanel';
import { CommsMessageBubble } from './CommsMessageBubble';
import { CommsPartyPanel } from './CommsPartyPanel';
import { CommsPresencePopover, PresenceDot } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

export interface E2EECommsViewProps {
  player: PlayerSession;
  exitLabel?: string;
  onExit: () => void;
  /** When mounted inside the persistent slide-over cockpit drawer, preserve underlying submode breadcrumb. */
  drawerMode?: boolean;
  /** Invoked when a player clicks "Join" on an Arena Lobby Invite card in chat. */
  onJoinArenaRoom?: (roomId: string) => void;
}

type MainCommsTab = 'messages' | 'friends' | 'party' | 'groups';
type VaultStatus = 'loading' | 'needs_setup' | 'needs_unlock' | 'ready';

interface DecryptedChatMessage {
  id: number;
  clientMsgId: string;
  conversationId: number;
  senderId: number;
  receiverId: number;
  senderKeyVersion: number;
  receiverKeyVersion: number;
  replyToId?: number | null;
  editedAt?: string | null;
  deletedAt?: string | null;
  reactions?: MessageReactionSummary[];
  createdAt: string;
  plaintext: string;
  decryptionError?: boolean;
  pending?: boolean;
}

type ActiveDMSelection =
  | {
      mode: 'standard';
      channel: CommsChannelSummary;
      peerId: number;
      peerUsername: string;
      peerRankTitle?: string;
    }
  | {
      mode: 'e2ee';
      peerId: number;
      peerUsername: string;
      peerRankTitle?: string;
    };

interface UnifiedInboxRow {
  key: string;
  mode: 'standard' | 'e2ee';
  peerId: number;
  peerUsername: string;
  peerRankTitle?: string;
  peerPresence?: string;
  unreadCount: number;
  lastMessageAt?: string | null;
  preview: string;
  channel?: CommsChannelSummary;
}

export const E2EECommsView: React.FC<E2EECommsViewProps> = ({
  player,
  exitLabel = 'Main Menu',
  onExit,
  drawerMode = false,
  onJoinArenaRoom,
}) => {
  useSubmodeTag('Fleet Comms', !drawerMode);

  const serverScope = getApiBaseUrl();
  const badgeSummary = useCommsBadgeStore((s) => s.summary);
  const refreshBadges = useCommsBadgeStore((s) => s.refreshUnreadCount);

  const wsConnected = useCommsRealtimeStore((s) => s.wsConnected);
  const reconnectNonce = useCommsRealtimeStore((s) => s.reconnectNonce);
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);
  const sendWsFrame = useCommsRealtimeStore((s) => s.sendFrame);
  const connectRealtime = useCommsRealtimeStore((s) => s.connect);

  // Ensure singleton realtime WS uplink is connected
  useEffect(() => {
    connectRealtime(player.id);
  }, [player.id, connectRealtime]);

  const [activeTab, setActiveTab] = useState<MainCommsTab>('messages');
  const [activePartyId, setActivePartyId] = useState<number | null>(null);

  // Opt-In E2EE Key Vault state (never blocks Standard TLS DMs, Friends, Party, or Groups!)
  const [vaultStatus, setVaultStatus] = useState<VaultStatus>('loading');
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [serverActiveKey, setServerActiveKey] = useState<E2EEKeyBundle | null>(null);
  const [serverHistoricalKeys, setServerHistoricalKeys] = useState<E2EEKeyBundle[]>([]);
  const localKeysRef = useRef<Map<number, StoredIdentityRecord>>(new Map());
  const [localKeysNonce, setLocalKeysNonce] = useState(0);

  // Vault modal form
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);

  // Unified Inbox State (Standard TLS DMs + Opt-In E2EE Secret DMs)
  const [standardDMs, setStandardDMs] = useState<CommsChannelSummary[]>([]);
  const [e2eeInbox, setE2eeInbox] = useState<E2EEInboxConversation[]>([]);
  const [e2eePreviews, setE2eePreviews] = useState<Record<number, string>>({});
  const [peerKeysCache, setPeerKeysCache] = useState<Record<number, E2EEPublicKeyView[]>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<E2EEUserDirectoryEntry[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  // Active DM Selection (either Standard TLS or Opt-In E2EE)
  const [activeDM, setActiveDM] = useState<ActiveDMSelection | null>(null);

  // Active E2EE Thread State
  const [peerActiveKey, setPeerActiveKey] = useState<E2EEPublicKeyView | null>(null);
  const [e2eeMessages, setE2eeMessages] = useState<DecryptedChatMessage[]>([]);
  const [hasMoreE2EE, setHasMoreE2EE] = useState(false);
  const [nextBeforeE2EE, setNextBeforeE2EE] = useState<number | null>(null);
  const [loadingE2EE, setLoadingE2EE] = useState(false);
  const [loadingOlderE2EE, setLoadingOlderE2EE] = useState(false);
  const [peerLastReadId, setPeerLastReadId] = useState(0);
  const [peerTyping, setPeerTyping] = useState(false);
  const [e2eeReplyTo, setE2eeReplyTo] = useState<DecryptedChatMessage | null>(null);
  const [draftText, setDraftText] = useState('');
  const [sendingE2EE, setSendingE2EE] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);

  // Safety Number Dialog
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [safetyBlocks, setSafetyBlocks] = useState<string[]>([]);

  const activeDMRef = useRef(activeDM);
  activeDMRef.current = activeDM;
  const peerKeysCacheRef = useRef(peerKeysCache);
  peerKeysCacheRef.current = peerKeysCache;
  const lastSeenE2EEMsgIdRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load initial active party ID so Friends panel can offer "Invite to Party"
  useEffect(() => {
    void fetchMyParty()
      .then((p) => setActivePartyId(p?.id ?? null))
      .catch(() => {});
  }, []);

  // Decrypt helper using local multi-epoch private keys + peer public keys across epochs
  const decryptEnvelope = useCallback(
    async (
      env: E2EEEncryptedMessage,
      peerKeysList: E2EEPublicKeyView[]
    ): Promise<DecryptedChatMessage> => {
      if (env.deletedAt) {
        return { ...env, plaintext: '', decryptionError: false };
      }
      const isSender = env.senderId === player.id;
      const myVer = isSender ? env.senderKeyVersion : env.receiverKeyVersion;
      const peerVer = isSender ? env.receiverKeyVersion : env.senderKeyVersion;

      const myLocal = localKeysRef.current.get(myVer);
      const peerPub =
        peerKeysList.find((k) => k.keyVersion === peerVer) ??
        peerKeysList.find((k) => k.isActive);

      if (!myLocal || !peerPub) {
        return {
          ...env,
          plaintext: `Encrypted with key epoch v${myVer}/v${peerVer}`,
          decryptionError: true,
        };
      }

      try {
        const plaintext = await decryptDirectMessage({
          myPlayerId: player.id,
          senderId: env.senderId,
          receiverId: env.receiverId,
          senderKeyVersion: env.senderKeyVersion,
          receiverKeyVersion: env.receiverKeyVersion,
          clientMsgId: env.clientMsgId,
          ciphertext: env.ciphertext,
          iv: env.iv,
          myPrivateKey: myLocal.privateKey,
          peerPublicKeyJwk: peerPub.publicKeyJwk,
        });
        return { ...env, plaintext, decryptionError: false };
      } catch {
        return {
          ...env,
          plaintext: `Encrypted with key epoch v${myVer}/v${peerVer}`,
          decryptionError: true,
        };
      }
    },
    [player.id]
  );

  // 1. Quietly check E2EE Key Vault status in background (never blocks regular UI!)
  const initVault = useCallback(async () => {
    setVaultStatus('loading');
    setVaultError(null);
    try {
      const [serverRes, localMap] = await Promise.all([
        fetchMyE2EEKeys(),
        loadAllLocalPrivateKeys(serverScope, player.id),
      ]);
      localKeysRef.current = localMap;
      setLocalKeysNonce((n) => n + 1);
      setServerActiveKey(serverRes.activeKey ?? null);
      setServerHistoricalKeys(serverRes.historicalKeys ?? []);

      if (!serverRes.activeKey) {
        setVaultStatus('needs_setup');
      } else if (localMap.get(serverRes.activeKey.keyVersion)) {
        setVaultStatus('ready');
      } else {
        setVaultStatus('needs_unlock');
      }
    } catch {
      setVaultStatus('needs_setup');
    }
  }, [player.id, serverScope]);

  useEffect(() => {
    void initVault();
  }, [initVault]);

  // Opt-In E2EE key creation / rotation
  const handleCreateOrRotateKey = async (rotate: boolean) => {
    if (vaultBusy) return;
    setVaultError(null);
    if (pinInput.trim().length < 6) {
      setVaultError('Recovery Passphrase/PIN must be at least 6 characters.');
      return;
    }
    if (pinInput !== pinConfirm) {
      setVaultError('Recovery Passphrase/PIN entries do not match.');
      return;
    }

    setVaultBusy(true);
    try {
      const wrapped = await generateAndWrapIdentityKey(pinInput);
      const uploaded = await uploadE2EEKeyBundle({
        algorithm: wrapped.algorithm,
        publicKeyJwk: wrapped.publicKeyJwk,
        encryptedPrivateKey: wrapped.encryptedPrivateKey,
        backupSalt: wrapped.backupSalt,
        backupIv: wrapped.backupIv,
        backupKdf: wrapped.backupKdf,
        rotate,
      });

      await saveLocalPrivateKey(
        serverScope,
        player.id,
        uploaded.keyVersion,
        uploaded.publicKeyJwk,
        wrapped.nonExtractablePrivateKey
      );
      localKeysRef.current.set(uploaded.keyVersion, {
        storageKey: `${serverScope}|p:${player.id}|v:${uploaded.keyVersion}`,
        serverScope,
        playerId: player.id,
        keyVersion: uploaded.keyVersion,
        publicKeyJwk: uploaded.publicKeyJwk,
        privateKey: wrapped.nonExtractablePrivateKey,
      });
      setLocalKeysNonce((n) => n + 1);
      setServerActiveKey(uploaded);
      setPinInput('');
      setPinConfirm('');
      setVaultStatus('ready');
      setVaultModalOpen(false);
    } catch (e) {
      setVaultError(e instanceof Error ? e.message : 'Failed to create E2EE identity key.');
    } finally {
      setVaultBusy(false);
    }
  };

  // Unlock existing E2EE backup
  const handleUnlockBackup = async () => {
    if (vaultBusy || !serverActiveKey) return;
    setVaultError(null);
    if (!pinInput.trim()) {
      setVaultError('Enter your Recovery Passphrase/PIN to unlock E2EE history.');
      return;
    }

    setVaultBusy(true);
    try {
      const activePriv = await unwrapEncryptedPrivateKey(serverActiveKey, pinInput);
      await saveLocalPrivateKey(
        serverScope,
        player.id,
        serverActiveKey.keyVersion,
        serverActiveKey.publicKeyJwk,
        activePriv
      );
      localKeysRef.current.set(serverActiveKey.keyVersion, {
        storageKey: `${serverScope}|p:${player.id}|v:${serverActiveKey.keyVersion}`,
        serverScope,
        playerId: player.id,
        keyVersion: serverActiveKey.keyVersion,
        publicKeyJwk: serverActiveKey.publicKeyJwk,
        privateKey: activePriv,
      });

      for (const hist of serverHistoricalKeys) {
        if (localKeysRef.current.has(hist.keyVersion) || !hist.encryptedPrivateKey) continue;
        try {
          const histPriv = await unwrapEncryptedPrivateKey(hist, pinInput);
          await saveLocalPrivateKey(
            serverScope,
            player.id,
            hist.keyVersion,
            hist.publicKeyJwk,
            histPriv
          );
          localKeysRef.current.set(hist.keyVersion, {
            storageKey: `${serverScope}|p:${player.id}|v:${hist.keyVersion}`,
            serverScope,
            playerId: player.id,
            keyVersion: hist.keyVersion,
            publicKeyJwk: hist.publicKeyJwk,
            privateKey: histPriv,
          });
        } catch {
          // Skip historical epoch with different PIN
        }
      }

      setLocalKeysNonce((n) => n + 1);
      setPinInput('');
      setVaultStatus('ready');
      setVaultModalOpen(false);
    } catch (e) {
      setVaultError(e instanceof Error ? e.message : 'Failed to unlock E2EE backup.');
    } finally {
      setVaultBusy(false);
    }
  };

  // 2. Load Unified Inbox (Standard TLS DMs + Opt-In E2EE DMs)
  const loadInbox = useCallback(async () => {
    try {
      const [stdChannels, e2eeConvs] = await Promise.all([
        fetchMyChannels('dm').catch(() => [] as CommsChannelSummary[]),
        fetchCommsInbox(50).catch(() => [] as E2EEInboxConversation[]),
      ]);
      setStandardDMs(stdChannels);
      setE2eeInbox(e2eeConvs);
      void refreshBadges();

      if (vaultStatus === 'ready' && e2eeConvs.length > 0) {
        const peerIds = e2eeConvs.map((c) => c.peerPlayerId);
        const batchKeys = await fetchPublicKeysBatch(peerIds).catch(
          () => ({}) as Record<number, E2EEPublicKeyView[]>
        );
        setPeerKeysCache((prev) => ({ ...prev, ...batchKeys }));

        const previews: Record<number, string> = {};
        for (const c of e2eeConvs) {
          if (!c.lastMessage) continue;
          if (c.lastMessage.deletedAt) {
            previews[c.conversationId] = 'Message unsent';
            continue;
          }
          const pKeys = batchKeys[c.peerPlayerId] ?? (c.peerActiveKey ? [c.peerActiveKey] : []);
          const dec = await decryptEnvelope(c.lastMessage, pKeys);
          previews[c.conversationId] = dec.decryptionError ? '🔒 Encrypted message' : dec.plaintext;
        }
        setE2eePreviews(previews);
      }
    } catch {
      // Non-fatal
    }
  }, [vaultStatus, decryptEnvelope, refreshBadges]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox, localKeysNonce]);

  // 3. Debounced Commander Search (Messages sidebar)
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchingUsers(false);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearchingUsers(true);
      searchCommsUsers(q, controller.signal)
        .then((users) => {
          if (!controller.signal.aborted) setSearchResults(users);
        })
        .catch(() => {
          if (!controller.signal.aborted) setSearchResults([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearchingUsers(false);
        });
    }, 260);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  // 4A. Open Standard (TLS) DM Thread (Default — zero E2EE friction!)
  const openStandardDMThread = useCallback(
    async (peer: { playerId: number; username: string; rankTitle?: string }) => {
      setActiveTab('messages');
      setThreadError(null);
      try {
        const ch = await openDirectChannel(peer.playerId);
        setActiveDM({
          mode: 'standard',
          channel: ch,
          peerId: peer.playerId,
          peerUsername: peer.username,
          peerRankTitle: peer.rankTitle,
        });
        void loadInbox();
      } catch (e) {
        setThreadError(e instanceof Error ? e.message : 'Failed to open direct message channel.');
      }
    },
    [loadInbox]
  );

  // 4B. Open Opt-In E2EE Secret DM Thread
  const openE2EEThread = useCallback(
    async (peer: { playerId: number; username: string; rankTitle?: string }) => {
      setActiveTab('messages');
      setActiveDM({
        mode: 'e2ee',
        peerId: peer.playerId,
        peerUsername: peer.username,
        peerRankTitle: peer.rankTitle,
      });
      setThreadError(null);
      setPeerTyping(false);
      setE2eeReplyTo(null);

      if (vaultStatus !== 'ready') {
        setE2eeMessages([]);
        setPeerActiveKey(null);
        return;
      }

      setLoadingE2EE(true);
      setE2eeMessages([]);
      lastSeenE2EEMsgIdRef.current = 0;

      try {
        const [peerKeysRes, page] = await Promise.all([
          fetchPeerE2EEKeys(peer.playerId),
          fetchConversationMessages(peer.playerId, { limit: 50 }),
        ]);
        const pKeys = peerKeysRes.publicKeys ?? [];
        setPeerActiveKey(peerKeysRes.activeKey ?? null);
        setPeerKeysCache((prev) => ({ ...prev, [peer.playerId]: pKeys }));

        const decrypted = await Promise.all(page.messages.map((m) => decryptEnvelope(m, pKeys)));
        setE2eeMessages(decrypted);
        setHasMoreE2EE(Boolean(page.hasMore));
        setNextBeforeE2EE(page.nextBeforeId ?? null);
        setPeerLastReadId(page.peerLastReadId ?? 0);

        if (decrypted.length > 0) {
          const latestId = decrypted[decrypted.length - 1].id;
          lastSeenE2EEMsgIdRef.current = latestId;
          void markConversationRead(peer.playerId, latestId)
            .then(() => void loadInbox())
            .catch(() => {});
        }
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'auto' }), 30);
      } catch (e) {
        setThreadError(e instanceof Error ? e.message : 'Failed to open E2EE thread.');
      } finally {
        setLoadingE2EE(false);
      }
    },
    [vaultStatus, decryptEnvelope, loadInbox]
  );

  // Re-open active E2EE thread automatically once user unlocks/initializes their vault
  useEffect(() => {
    if (vaultStatus === 'ready' && activeDM?.mode === 'e2ee') {
      void openE2EEThread({
        playerId: activeDM.peerId,
        username: activeDM.peerUsername,
        rankTitle: activeDM.peerRankTitle,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vaultStatus, localKeysNonce]);

  // Gap backfill on reconnect for active E2EE thread
  useEffect(() => {
    if (reconnectNonce === 0 || vaultStatus !== 'ready') return;
    const cur = activeDMRef.current;
    if (!cur || cur.mode !== 'e2ee' || lastSeenE2EEMsgIdRef.current <= 0) return;

    void fetchConversationMessages(cur.peerId, {
      afterId: lastSeenE2EEMsgIdRef.current,
      limit: 100,
    }).then(async (page) => {
      const pKeys = peerKeysCacheRef.current[cur.peerId] ?? [];
      const fresh = await Promise.all(page.messages.map((m) => decryptEnvelope(m, pKeys)));
      if (fresh.length === 0) return;
      lastSeenE2EEMsgIdRef.current = Math.max(
        lastSeenE2EEMsgIdRef.current,
        fresh[fresh.length - 1].id
      );
      setE2eeMessages((prev) => {
        const byId = new Map<string | number, DecryptedChatMessage>();
        for (const m of prev) byId.set(m.id || m.clientMsgId, m);
        for (const m of fresh) byId.set(m.id || m.clientMsgId, m);
        return Array.from(byId.values()).sort((a, b) => a.id - b.id);
      });
    });
  }, [reconnectNonce, vaultStatus, decryptEnvelope]);

  // 5. Subscribe to Shared Singleton Realtime WS Events for Inbox & Active E2EE Thread
  useEffect(() => {
    return subscribeCommsWsEvents(async (frame) => {
      if (frame.type === 'channel.message.new' || frame.type === 'channel.read') {
        void loadInbox();
        return;
      }

      if (
        (frame.type === 'message.new' ||
          frame.type === 'message.edited' ||
          frame.type === 'message.deleted') &&
        frame.message
      ) {
        const env = frame.message as E2EEEncryptedMessage;
        const peerId = env.senderId === player.id ? env.receiverId : env.senderId;

        if (vaultStatus === 'ready') {
          let pKeys = peerKeysCacheRef.current[peerId];
          const neededVer =
            env.senderId === player.id ? env.receiverKeyVersion : env.senderKeyVersion;
          if (!pKeys || !pKeys.some((k) => k.keyVersion === neededVer)) {
            try {
              const fetched = await fetchPeerE2EEKeys(peerId);
              pKeys = fetched.publicKeys ?? [];
              setPeerKeysCache((prev) => ({ ...prev, [peerId]: pKeys! }));
            } catch {
              pKeys = pKeys ?? [];
            }
          }
          const dec = await decryptEnvelope(env, pKeys);

          const cur = activeDMRef.current;
          if (cur?.mode === 'e2ee' && cur.peerId === peerId) {
            if (frame.type === 'message.new') {
              lastSeenE2EEMsgIdRef.current = Math.max(lastSeenE2EEMsgIdRef.current, dec.id);
              setE2eeMessages((prev) => {
                const filtered = prev.filter(
                  (m) => m.id !== dec.id && m.clientMsgId !== dec.clientMsgId
                );
                return [...filtered, dec].sort((a, b) => (a.id || 9e15) - (b.id || 9e15));
              });
              setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
              if (env.receiverId === player.id) {
                sendWsFrame({ type: 'read', peerId, upToMessageId: dec.id });
              }
            } else {
              setE2eeMessages((prev) =>
                prev.map((m) => (m.id === dec.id ? { ...dec, reactions: m.reactions } : m))
              );
            }
          }
        }
        void loadInbox();
      } else if (frame.type === 'conversation.read') {
        const readerId = Number(frame.readerId);
        const lastReadId = Number(frame.lastReadId);
        const cur = activeDMRef.current;
        if (cur?.mode === 'e2ee' && cur.peerId === readerId && lastReadId > 0) {
          setPeerLastReadId((prev) => Math.max(prev, lastReadId));
        }
        if (readerId === player.id) {
          void loadInbox();
        }
      } else if (frame.type === 'typing') {
        const senderId = Number(frame.senderId);
        const cur = activeDMRef.current;
        if (cur?.mode === 'e2ee' && cur.peerId === senderId) {
          setPeerTyping(Boolean(frame.isTyping));
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          if (frame.isTyping) {
            typingTimeoutRef.current = setTimeout(() => setPeerTyping(false), 3500);
          }
        }
      } else if (frame.type === 'reaction.updated' && frame.scope === 'e2ee_dm') {
        const msgId = Number(frame.messageId);
        const raw = (frame.reactions as MessageReactionSummary[] | undefined) ?? [];
        const normalized = raw.map((r) => ({
          ...r,
          meReacted: Array.isArray(r.playerIds) && r.playerIds.includes(player.id),
        }));
        setE2eeMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, reactions: normalized } : m))
        );
      } else if (frame.type === 'error' && frame.detail) {
        setThreadError(String(frame.detail));
      }
    });
  }, [player.id, vaultStatus, decryptEnvelope, loadInbox, sendWsFrame]);

  // Load older E2EE history
  const handleLoadOlderE2EE = async () => {
    if (!activeDM || activeDM.mode !== 'e2ee' || !hasMoreE2EE || !nextBeforeE2EE || loadingOlderE2EE)
      return;
    setLoadingOlderE2EE(true);
    try {
      const page = await fetchConversationMessages(activeDM.peerId, {
        beforeId: nextBeforeE2EE,
        limit: 50,
      });
      const pKeys = peerKeysCacheRef.current[activeDM.peerId] ?? [];
      const older = await Promise.all(page.messages.map((m) => decryptEnvelope(m, pKeys)));
      setE2eeMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id || m.clientMsgId));
        return [...older.filter((m) => !seen.has(m.id || m.clientMsgId)), ...prev];
      });
      setHasMoreE2EE(Boolean(page.hasMore));
      setNextBeforeE2EE(page.nextBeforeId ?? null);
    } finally {
      setLoadingOlderE2EE(false);
    }
  };

  // Send E2EE message
  const handleSendE2EE = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draftText.trim();
    if (!body || !activeDM || activeDM.mode !== 'e2ee' || !serverActiveKey || !peerActiveKey || sendingE2EE)
      return;

    const myLocal = localKeysRef.current.get(serverActiveKey.keyVersion);
    if (!myLocal) {
      setThreadError('Local E2EE private key is locked.');
      return;
    }

    setSendingE2EE(true);
    setThreadError(null);
    const replyId = e2eeReplyTo?.id ?? null;
    try {
      const enc = await encryptDirectMessage({
        plaintext: body,
        senderId: player.id,
        receiverId: activeDM.peerId,
        senderKeyVersion: serverActiveKey.keyVersion,
        receiverKeyVersion: peerActiveKey.keyVersion,
        myPrivateKey: myLocal.privateKey,
        peerPublicKeyJwk: peerActiveKey.publicKeyJwk,
      });

      const sent = sendWsFrame({
        type: 'message.send',
        clientMsgId: enc.clientMsgId,
        receiverId: activeDM.peerId,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        senderKeyVersion: enc.senderKeyVersion,
        receiverKeyVersion: enc.receiverKeyVersion,
        replyToId: replyId,
      });
      if (!sent) {
        setThreadError('Encrypted uplink is reconnecting — please retry in a moment.');
        return;
      }

      setE2eeMessages((prev) => [
        ...prev,
        {
          id: 0,
          clientMsgId: enc.clientMsgId,
          conversationId: 0,
          senderId: player.id,
          receiverId: activeDM.peerId,
          senderKeyVersion: enc.senderKeyVersion,
          receiverKeyVersion: enc.receiverKeyVersion,
          replyToId: replyId,
          createdAt: new Date().toISOString(),
          plaintext: body,
          pending: true,
        },
      ]);
      setDraftText('');
      setE2eeReplyTo(null);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 20);
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Encryption failed.');
    } finally {
      setSendingE2EE(false);
    }
  };

  // Edit an E2EE message (re-encrypt with original clientMsgId so canonical AAD stays intact)
  const handleEditE2EEMessage = async (msg: DecryptedChatMessage, newPlaintext: string) => {
    if (!activeDM || activeDM.mode !== 'e2ee' || !serverActiveKey || !peerActiveKey) return;
    const myLocal = localKeysRef.current.get(serverActiveKey.keyVersion);
    if (!myLocal) throw new Error('Vault locked');
    const enc = await encryptDirectMessage({
      plaintext: newPlaintext,
      senderId: player.id,
      receiverId: activeDM.peerId,
      senderKeyVersion: serverActiveKey.keyVersion,
      receiverKeyVersion: peerActiveKey.keyVersion,
      myPrivateKey: myLocal.privateKey,
      peerPublicKeyJwk: peerActiveKey.publicKeyJwk,
      clientMsgId: msg.clientMsgId,
    });
    await editE2EEMessage(activeDM.peerId, msg.id, {
      ciphertext: enc.ciphertext,
      iv: enc.iv,
      senderKeyVersion: enc.senderKeyVersion,
      receiverKeyVersion: enc.receiverKeyVersion,
    });
  };

  const handleOpenSafetyNumber = async () => {
    if (!serverActiveKey || !peerActiveKey) return;
    try {
      const blocks = await computeSafetyNumber(
        serverActiveKey.publicKeyJwk,
        peerActiveKey.publicKeyJwk
      );
      setSafetyBlocks(blocks);
      setSafetyModalOpen(true);
    } catch {
      setThreadError('Failed to compute safety number.');
    }
  };

  // Merge Standard TLS DMs and Opt-In E2EE Secret DMs into one chronological inbox
  const unifiedInbox = useMemo<UnifiedInboxRow[]>(() => {
    const rows: UnifiedInboxRow[] = [];
    for (const ch of standardDMs) {
      if (!ch.peerPlayerId) continue;
      rows.push({
        key: `std:${ch.id}`,
        mode: 'standard',
        peerId: ch.peerPlayerId,
        peerUsername: ch.peerUsername || ch.name,
        peerRankTitle: ch.peerRankTitle,
        peerPresence: presenceMap[ch.peerPlayerId]?.effectiveState ?? ch.peerPresence,
        unreadCount: ch.unreadCount,
        lastMessageAt: ch.lastMessageAt ?? ch.createdAt,
        preview: ch.lastMessage
          ? ch.lastMessage.deletedAt
            ? 'Message unsent'
            : ch.lastMessage.body
          : 'Standard TLS direct message',
        channel: ch,
      });
    }
    for (const c of e2eeInbox) {
      rows.push({
        key: `e2ee:${c.conversationId}`,
        mode: 'e2ee',
        peerId: c.peerPlayerId,
        peerUsername: c.peerUsername,
        peerRankTitle: c.peerRankTitle,
        peerPresence: presenceMap[c.peerPlayerId]?.effectiveState,
        unreadCount: c.unreadCount,
        lastMessageAt: c.lastMessageAt,
        preview:
          vaultStatus === 'ready'
            ? e2eePreviews[c.conversationId] || '🔒 Encrypted secret chat'
            : '🔒 Opt-in E2EE thread (unlock vault to read)',
      });
    }
    rows.sort((a, b) => {
      const ta = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
      const tb = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
      return tb - ta;
    });
    return rows;
  }, [standardDMs, e2eeInbox, e2eePreviews, vaultStatus, presenceMap]);

  const myLastSentE2EEId = useMemo(() => {
    for (let i = e2eeMessages.length - 1; i >= 0; i--) {
      if (e2eeMessages[i].senderId === player.id && e2eeMessages[i].id > 0) {
        return e2eeMessages[i].id;
      }
    }
    return 0;
  }, [e2eeMessages, player.id]);

  const e2eeMsgById = useMemo(() => {
    const map = new Map<number, DecryptedChatMessage>();
    for (const m of e2eeMessages) {
      if (m.id > 0) map.set(m.id, m);
    }
    return map;
  }, [e2eeMessages]);

  const dmTotalBadge = badgeSummary.dmStandardUnread + badgeSummary.dmE2eeUnread;
  const partyTotalBadge = badgeSummary.partyUnread + badgeSummary.pendingChannelInvites;

  const renderVaultCard = (inModal: boolean) => (
    <TacticalFrame
      variant="bulkhead"
      chamfer="lg"
      accent="emerald"
      className={inModal ? 'w-full' : 'w-full max-w-md'}
      contentClassName="p-5 gap-4"
    >
      <div className="flex items-center gap-2.5 border-b border-[var(--spa-border-dim)] pb-3 pr-6">
        {vaultStatus === 'needs_setup' ? (
          <KeyRound className="size-5 text-emerald-400 shrink-0" />
        ) : (
          <Unlock className="size-5 text-amber-400 shrink-0" />
        )}
        <div>
          <h2 className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
            {vaultStatus === 'needs_setup'
              ? 'Opt In to E2EE Secret DMs'
              : 'Unlock E2EE Key Vault'}
          </h2>
          <p className="text-[11px] font-mono text-slate-400">
            {vaultStatus === 'needs_setup'
              ? 'Create a Recovery Passphrase/PIN independent of your login password.'
              : 'Enter your Recovery Passphrase/PIN to unwrap your private key on this device.'}
          </p>
        </div>
      </div>

      <TelemetryWell tone="cyan" compact>
        <p className="text-[11px] font-mono text-slate-300 leading-relaxed">
          Standard (TLS) DMs, Friends, Party Chat, and Group Chats work without this vault.
          Opting in enables <strong>zero-knowledge client-side E2EE</strong> (ECDH P-256 + AES-256-GCM)
          for Secret DM threads.
        </p>
      </TelemetryWell>

      {vaultError && (
        <div className="px-3 py-2 rounded border border-rose-500/50 bg-rose-950/40 font-mono text-xs text-rose-200">
          {vaultError}
        </div>
      )}

      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (vaultStatus === 'needs_setup') {
            void handleCreateOrRotateKey(false);
          } else {
            void handleUnlockBackup();
          }
        }}
      >
        <div className="flex flex-col gap-1">
          <Label className="text-[10px] font-mono uppercase text-slate-400">
            Recovery Passphrase / PIN (min 6 chars)
          </Label>
          <Input
            type="password"
            autoComplete={vaultStatus === 'needs_setup' ? 'new-password' : 'current-password'}
            value={pinInput}
            onChange={(e) => setPinInput(e.target.value)}
            placeholder="Enter Recovery Passphrase..."
            className="h-9 text-xs font-mono bg-slate-950 border-slate-700"
          />
        </div>

        {vaultStatus === 'needs_setup' && (
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] font-mono uppercase text-slate-400">
              Confirm Recovery Passphrase / PIN
            </Label>
            <Input
              type="password"
              autoComplete="new-password"
              value={pinConfirm}
              onChange={(e) => setPinConfirm(e.target.value)}
              placeholder="Re-enter Recovery Passphrase..."
              className="h-9 text-xs font-mono bg-slate-950 border-slate-700"
            />
          </div>
        )}

        {vaultStatus === 'needs_setup' ? (
          <ChamferButton type="submit" variant="primary" size="md" disabled={vaultBusy}>
            <ShieldCheck className="size-4" />
            <span>{vaultBusy ? 'Generating ECDH Keypair...' : 'Enable E2EE & Save Backup'}</span>
          </ChamferButton>
        ) : (
          <div className="flex flex-col gap-2">
            <ChamferButton type="submit" variant="primary" size="md" disabled={vaultBusy}>
              <Unlock className="size-4" />
              <span>{vaultBusy ? 'Unwrapping Private Key...' : 'Unlock E2EE History'}</span>
            </ChamferButton>
            <button
              type="button"
              onClick={() => {
                setVaultStatus('needs_setup');
                setVaultError(null);
                setPinInput('');
                setPinConfirm('');
              }}
              className="text-[11px] font-mono text-slate-400 hover:text-amber-300 underline cursor-pointer pt-1"
            >
              Forgot Recovery Passphrase? Generate a new key epoch (older E2EE messages stay locked)
            </button>
          </div>
        )}
      </form>
    </TacticalFrame>
  );

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[#05070d]">
      {!drawerMode && <MenuSpaceBackdrop accentTint="cyan" />}

      {/* Top Workbench Header */}
      <SecondaryWorkbenchBar
        accent="cyan"
        left={
          <>
            {!drawerMode && (
              <ChamferButton type="button" variant="ghost" size="xs" onClick={onExit}>
                <ArrowLeft className="size-3.5" />
                <span>{exitLabel}</span>
              </ChamferButton>
            )}
            <div className="flex items-center gap-2 min-w-0">
              <MessageSquare className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
              <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                Fleet Comms
              </span>
              {vaultStatus === 'ready' && serverActiveKey && (
                <Badge
                  variant="outline"
                  className="hidden sm:inline-flex h-5 rounded-none font-mono text-[9px] border-emerald-500/45 text-emerald-300 gap-1"
                >
                  <Lock className="size-2.5" />
                  E2EE v{serverActiveKey.keyVersion}
                </Badge>
              )}
            </div>
          </>
        }
        right={
          <>
            <CommsPresencePopover
              hasLocalE2EE={vaultStatus === 'ready'}
              onOpenE2EESetup={() => setVaultModalOpen(true)}
            />
            <Badge
              variant="outline"
              className={cn(
                'h-6 rounded-none font-mono text-[10px] uppercase px-2 py-0 flex items-center gap-1',
                wsConnected
                  ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                  : 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)]'
              )}
            >
              {wsConnected ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
              <span className="hidden sm:inline">{wsConnected ? 'Live' : 'Sync'}</span>
            </Badge>
          </>
        }
      />

      {/* Primary Social Navigation Tabs */}
      <div className="relative z-10 shrink-0 px-3 py-1.5 border-b border-[var(--spa-border-dim)] bg-[rgba(6,10,18,0.92)] flex items-center gap-1.5 overflow-x-auto">
        {(
          [
            ['messages', 'Messages', MessageSquare, dmTotalBadge],
            ['friends', 'Friends', UserPlus, badgeSummary.pendingFriendRequests],
            ['party', 'Party', Users, partyTotalBadge],
            ['groups', 'Groups', Hash, badgeSummary.groupUnread],
          ] as const
        ).map(([key, label, Icon, badge]) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 spa-chamfer-sm border text-[11px] font-display uppercase tracking-wider cursor-pointer spa-snap shrink-0',
                active
                  ? 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-cyan)] text-cyan-200'
                  : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:text-slate-200 hover:border-slate-600'
              )}
            >
              <Icon className="size-3.5" />
              <span>{label}</span>
              {badge > 0 && (
                <span className="px-1.5 py-0 rounded-full bg-[var(--spa-cyan)] text-slate-950 font-mono text-[9px] font-bold">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Main Workspace */}
      <div className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden">
        {activeTab === 'friends' ? (
          <CommsFriendsPanel
            activePartyId={activePartyId}
            onStartStandardDM={(peer) => void openStandardDMThread(peer)}
            onStartE2EEDM={(peer) => void openE2EEThread(peer)}
          />
        ) : activeTab === 'party' ? (
          <CommsPartyPanel
            playerId={player.id}
            onPartyChanged={(p) => setActivePartyId(p?.id ?? null)}
            onJoinArenaRoom={onJoinArenaRoom}
          />
        ) : activeTab === 'groups' ? (
          <CommsGroupsPanel playerId={player.id} onJoinArenaRoom={onJoinArenaRoom} />
        ) : (
          /* MESSAGES TAB: Dual-Mode DMs (Standard TLS Default + Opt-In E2EE Secret) */
          <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
            {/* LEFT PANE: Unified DM Inbox & Commander Search */}
            <aside className="md:col-span-4 lg:col-span-3 border-r border-[var(--spa-border-dim)] bg-[rgba(5,9,17,0.85)] flex flex-col min-h-0">
              <div className="p-2.5 border-b border-[var(--spa-border-dim)] flex items-center gap-1.5">
                <div className="relative flex-1">
                  <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Message commander..."
                    className="h-8 pl-8 pr-7 text-xs font-mono bg-slate-950/90 border-[var(--spa-border-dim)]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                    >
                      <X className="size-3.5" />
                    </button>
                  )}
                </div>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  className="size-8 border-slate-800 bg-slate-950/80"
                  onClick={() => void loadInbox()}
                  title="Refresh Inbox"
                >
                  <RefreshCw className="size-3.5" />
                </Button>
              </div>

              <ScrollArea className="flex-1 min-h-0">
                {searchQuery.trim() ? (
                  <div className="p-2 flex flex-col gap-1">
                    <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                      {searchingUsers ? 'Searching Commanders...' : 'Start Direct Message'}
                    </div>
                    {searchResults.map((u) => (
                      <div
                        key={u.playerId}
                        className="p-2 rounded border border-slate-800/80 hover:border-cyan-500/40 bg-slate-950/70 flex items-center justify-between gap-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSearchQuery('');
                            void openStandardDMThread({
                              playerId: u.playerId,
                              username: u.username,
                              rankTitle: u.rankTitle,
                            });
                          }}
                          className="flex-1 min-w-0 text-left flex items-center gap-2 cursor-pointer"
                        >
                          <PresenceDot
                            state={presenceMap[u.playerId]?.effectiveState ?? u.presenceStatus}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-100 truncate">
                              {u.username}
                            </div>
                            <div className="text-[10px] font-mono text-slate-400 truncate">
                              {u.rankTitle || 'Standard TLS DM'}
                            </div>
                          </div>
                        </button>
                        {u.hasE2eeKey && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              void openE2EEThread({
                                playerId: u.playerId,
                                username: u.username,
                                rankTitle: u.rankTitle,
                              });
                            }}
                            className="p-1.5 rounded border border-emerald-500/40 bg-emerald-950/40 text-emerald-300 hover:bg-emerald-900/50 cursor-pointer shrink-0"
                            title="Start Opt-In E2EE Secret Chat"
                          >
                            <Lock className="size-3" />
                          </button>
                        )}
                      </div>
                    ))}
                    {!searchingUsers && searchResults.length === 0 && (
                      <div className="py-6 text-center text-xs font-mono text-slate-500">
                        No commanders found matching &quot;{searchQuery}&quot;.
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="p-2 flex flex-col gap-1">
                    {unifiedInbox.map((item) => {
                      const active =
                        activeDM?.mode === item.mode && activeDM?.peerId === item.peerId;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => {
                            if (item.mode === 'standard' && item.channel) {
                              setActiveDM({
                                mode: 'standard',
                                channel: item.channel,
                                peerId: item.peerId,
                                peerUsername: item.peerUsername,
                                peerRankTitle: item.peerRankTitle,
                              });
                            } else {
                              void openE2EEThread({
                                playerId: item.peerId,
                                username: item.peerUsername,
                                rankTitle: item.peerRankTitle,
                              });
                            }
                          }}
                          className={cn(
                            'w-full text-left p-2.5 spa-chamfer-sm border flex flex-col gap-1 cursor-pointer spa-snap',
                            active
                              ? item.mode === 'e2ee'
                                ? 'bg-[rgba(16,185,129,0.14)] border-[var(--spa-emerald)]'
                                : 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-cyan)]'
                              : 'bg-[rgba(8,12,22,0.65)] border-transparent hover:border-[var(--spa-border-dim)]'
                          )}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <PresenceDot state={item.peerPresence} />
                              <span className="text-xs font-bold text-slate-100 truncate">
                                {item.peerUsername}
                              </span>
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {item.mode === 'e2ee' && (
                                <Lock className="size-2.5 text-emerald-400" />
                              )}
                              {item.unreadCount > 0 && (
                                <span className="px-1.5 py-0 rounded-full bg-[var(--spa-cyan)] text-slate-950 font-mono text-[9px] font-bold">
                                  {item.unreadCount}
                                </span>
                              )}
                              {item.lastMessageAt && (
                                <span className="text-[9px] font-mono text-slate-500">
                                  {new Date(item.lastMessageAt).toLocaleTimeString([], {
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-[11px] font-mono text-slate-400 truncate">
                            {item.preview}
                          </div>
                        </button>
                      );
                    })}
                    {unifiedInbox.length === 0 && (
                      <div className="py-10 px-3 text-center flex flex-col items-center gap-2 text-slate-500">
                        <MessageSquare className="size-6 opacity-60" />
                        <div className="text-xs font-mono">
                          No conversations yet. Search for any commander above to send a Standard TLS DM or opt into E2EE.
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </ScrollArea>
            </aside>

            {/* RIGHT PANE: Active Standard (TLS) DM or Opt-In E2EE Secret DM */}
            <section className="md:col-span-8 lg:col-span-9 flex flex-col min-h-0 bg-[rgba(4,7,14,0.72)]">
              {!activeDM ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3 text-slate-400">
                  <MessageSquare className="size-10 text-[var(--spa-cyan)]/60" />
                  <div className="font-display text-sm uppercase tracking-wider text-slate-200">
                    Direct Messaging Ready
                  </div>
                  <p className="text-xs font-mono max-w-md text-slate-500">
                    Send regular TLS-encrypted DMs immediately to any commander, or opt into{' '}
                    <span className="text-emerald-300">End-to-End Encrypted Secret DMs</span>{' '}
                    whenever you want zero-knowledge encryption.
                  </p>
                </div>
              ) : activeDM.mode === 'standard' ? (
                <CommsChannelThread
                  playerId={player.id}
                  channel={activeDM.channel}
                  onChannelMutated={() => void loadInbox()}
                  onSwitchToE2EE={(peer) => void openE2EEThread(peer)}
                  onJoinArenaRoom={onJoinArenaRoom}
                />
              ) : vaultStatus !== 'ready' ? (
                /* Opt-In E2EE Vault Gate (only shown when user explicitly switches to E2EE mode) */
                <div className="flex-1 flex flex-col items-center justify-center p-4 gap-3 overflow-y-auto">
                  {renderVaultCard(false)}
                  <ChamferButton
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      void openStandardDMThread({
                        playerId: activeDM.peerId,
                        username: activeDM.peerUsername,
                        rankTitle: activeDM.peerRankTitle,
                      })
                    }
                  >
                    <Shield className="size-3 text-cyan-400" />
                    <span>Use Standard TLS DM with {activeDM.peerUsername} instead</span>
                  </ChamferButton>
                </div>
              ) : (
                /* Active Opt-In E2EE Secret DM Thread */
                <>
                  <div className="shrink-0 px-4 py-2.5 border-b border-emerald-500/30 bg-[rgba(7,14,22,0.92)] flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex items-center gap-2.5">
                      <PresenceDot state={presenceMap[activeDM.peerId]?.effectiveState} size="md" />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm font-bold uppercase tracking-wider text-slate-100 truncate">
                            {activeDM.peerUsername}
                          </span>
                          <Badge variant="outline" className="text-[9px] font-mono border-emerald-500/50 text-emerald-300">
                            <Lock className="size-2.5 mr-0.5" />
                            E2EE Secret
                          </Badge>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1.5 mt-0.5">
                          {peerActiveKey ? (
                            <>
                              <ShieldCheck className="size-3 text-emerald-400" />
                              <span className="text-emerald-300">
                                ECDH P-256 · AES-256-GCM · Peer Key v{peerActiveKey.keyVersion}
                              </span>
                            </>
                          ) : (
                            <>
                              <ShieldAlert className="size-3 text-amber-400" />
                              <span className="text-amber-300">
                                {activeDM.peerUsername} has not opted into E2EE yet — switch to Standard TLS DM to message them now
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <ChamferButton
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() =>
                          void openStandardDMThread({
                            playerId: activeDM.peerId,
                            username: activeDM.peerUsername,
                            rankTitle: activeDM.peerRankTitle,
                          })
                        }
                      >
                        <Shield className="size-3 text-cyan-400" />
                        <span>Standard TLS</span>
                      </ChamferButton>
                      {peerActiveKey && serverActiveKey && (
                        <ChamferButton
                          type="button"
                          variant="telemetry"
                          size="xs"
                          onClick={() => void handleOpenSafetyNumber()}
                        >
                          <ShieldCheck className="size-3" />
                          <span>Safety #</span>
                        </ChamferButton>
                      )}
                    </div>
                  </div>

                  <ScrollArea className="flex-1 min-h-0 px-4 py-3">
                    <div className="flex flex-col gap-2.5 max-w-4xl mx-auto">
                      {hasMoreE2EE && (
                        <div className="flex justify-center pb-2">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            disabled={loadingOlderE2EE}
                            onClick={() => void handleLoadOlderE2EE()}
                            className="font-mono text-[10px] border-slate-700 text-slate-300 cursor-pointer"
                          >
                            {loadingOlderE2EE ? 'Loading Older...' : 'Load Older Messages'}
                          </Button>
                        </div>
                      )}

                      {loadingE2EE && (
                        <div className="py-8 text-center font-mono text-xs text-slate-400">
                          Decrypting message history...
                        </div>
                      )}

                      {e2eeMessages.map((m) => {
                        const mine = m.senderId === player.id;
                        const replied = m.replyToId ? e2eeMsgById.get(m.replyToId) : undefined;
                        return (
                          <CommsMessageBubble
                            key={m.id || m.clientMsgId}
                            id={m.id}
                            mine={mine}
                            isEncrypted
                            body={m.plaintext}
                            createdAt={m.createdAt}
                            editedAt={m.editedAt}
                            deletedAt={m.deletedAt}
                            decryptionError={m.decryptionError}
                            pending={m.pending}
                            replyPreview={replied?.deletedAt ? '(deleted message)' : replied?.plaintext}
                            replySenderName={
                              replied
                                ? replied.senderId === player.id
                                  ? 'You'
                                  : activeDM.peerUsername
                                : undefined
                            }
                            reactions={m.reactions}
                            showReadReceipt={mine && m.id === myLastSentE2EEId}
                            isReadByPeer={peerLastReadId >= m.id}
                            onReply={() => setE2eeReplyTo(m)}
                            onReact={(emoji) => {
                              void toggleMessageReaction('e2ee_dm', m.id, emoji).catch((e) =>
                                setThreadError(e instanceof Error ? e.message : 'Reaction failed')
                              );
                            }}
                            onEdit={async (newText) => {
                              await handleEditE2EEMessage(m, newText);
                            }}
                            onDelete={async () => {
                              await deleteE2EEMessage(activeDM.peerId, m.id);
                            }}
                          />
                        );
                      })}

                      {peerTyping && (
                        <div className="text-[11px] font-mono text-emerald-300 animate-pulse">
                          {activeDM.peerUsername} is typing...
                        </div>
                      )}
                      <div ref={bottomRef} />
                    </div>
                  </ScrollArea>

                  {threadError && (
                    <div className="mx-4 mb-2 px-3 py-1.5 rounded border border-rose-500/45 bg-rose-950/40 font-mono text-xs text-rose-200 flex items-center justify-between">
                      <span>{threadError}</span>
                      <button type="button" onClick={() => setThreadError(null)} className="cursor-pointer">
                        <X className="size-3" />
                      </button>
                    </div>
                  )}

                  {e2eeReplyTo && (
                    <div className="mx-3 mt-1 px-2.5 py-1.5 bg-slate-900/90 border-l-2 border-emerald-400 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                      <div className="min-w-0 truncate">
                        <span className="text-emerald-300 mr-1">
                          Replying to {e2eeReplyTo.senderId === player.id ? 'yourself' : activeDM.peerUsername}:
                        </span>
                        <span className="text-slate-400">{e2eeReplyTo.plaintext}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setE2eeReplyTo(null)}
                        className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  )}

                  <form
                    onSubmit={(e) => void handleSendE2EE(e)}
                    className="shrink-0 p-3 border-t border-emerald-500/25 bg-[rgba(7,12,22,0.92)] flex items-center gap-2"
                  >
                    <Input
                      value={draftText}
                      disabled={!peerActiveKey || sendingE2EE}
                      onChange={(e) => {
                        setDraftText(e.target.value);
                        sendWsFrame({
                          type: 'typing',
                          receiverId: activeDM.peerId,
                          isTyping: e.target.value.trim().length > 0,
                        });
                      }}
                      placeholder={
                        peerActiveKey
                          ? `Send E2EE secret message to ${activeDM.peerUsername}...`
                          : `${activeDM.peerUsername} hasn't opted into E2EE — click "Standard TLS" above to chat now.`
                      }
                      className="h-9 text-xs font-mono bg-slate-950 border-slate-700"
                    />
                    <ChamferButton
                      type="submit"
                      variant="primary"
                      size="sm"
                      disabled={!peerActiveKey || !draftText.trim() || sendingE2EE}
                    >
                      <Send className="size-3.5" />
                      <span>Send</span>
                    </ChamferButton>
                  </form>
                </>
              )}
            </section>
          </div>
        )}
      </div>

      {/* On-Demand Opt-In E2EE Vault Dialog */}
      <Dialog open={vaultModalOpen} onOpenChange={setVaultModalOpen}>
        <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
          <DialogHeader className="sr-only">
            <DialogTitle>E2EE Key Vault</DialogTitle>
            <DialogDescription>Opt in to or unlock your End-to-End Encrypted DM Vault.</DialogDescription>
          </DialogHeader>
          {vaultStatus === 'ready' ? (
            <TacticalFrame variant="bulkhead" chamfer="lg" accent="emerald" contentClassName="p-5 gap-3">
              <div className="flex items-center gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                <ShieldCheck className="size-5 text-emerald-400" />
                <span className="font-display text-sm font-bold uppercase text-slate-100">
                  E2EE Key Vault Active (v{serverActiveKey?.keyVersion ?? 1})
                </span>
              </div>
              <p className="text-xs font-mono text-slate-300 leading-relaxed">
                Your non-extractable ECDH P-256 identity key is unlocked on this device. You can
                freely switch between Standard TLS DMs and Opt-In E2EE Secret DMs in any thread.
              </p>
            </TacticalFrame>
          ) : (
            renderVaultCard(true)
          )}
        </DialogContent>
      </Dialog>

      {/* Safety Number Verification Dialog */}
      <Dialog open={safetyModalOpen} onOpenChange={setSafetyModalOpen}>
        <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
          <TacticalFrame variant="bulkhead" chamfer="lg" accent="emerald" contentClassName="p-5 gap-4">
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="size-3.5" />
                <span>Out-of-Band MITM Verification</span>
              </DialogDescription>
              <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
                Safety Number with {activeDM?.peerUsername}
              </DialogTitle>
            </DialogHeader>

            <p className="text-xs font-mono text-slate-400 leading-relaxed">
              Compare these 12 verification blocks with <strong>{activeDM?.peerUsername}</strong>.
              If they match identically, your ECDH P-256 public keys have not been substituted.
            </p>

            <div className="grid grid-cols-3 gap-2 spa-surface-well spa-chamfer-sm p-3 border border-emerald-500/35 font-mono text-sm font-bold text-emerald-200 text-center tracking-widest">
              {safetyBlocks.map((blk, i) => (
                <span key={i}>{blk}</span>
              ))}
            </div>
          </TacticalFrame>
        </DialogContent>
      </Dialog>
    </div>
  );
};
