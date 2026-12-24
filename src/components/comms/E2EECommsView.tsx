// src/components/comms/E2EECommsView.tsx
// True End-to-End Encrypted Direct Messaging Hub (WebCrypto ECDH P-256 + HKDF-SHA256 + AES-256-GCM).
// Decoupled Recovery PIN preserves full multi-epoch message history across login password rotations
// and device switches. Real-time WS uses single-use 30s tickets, exponential backoff, and gap backfill.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  KeyRound,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  UserPlus,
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
  buildCommsWSUrl,
  fetchCommsInbox,
  fetchConversationMessages,
  fetchMyE2EEKeys,
  fetchPeerE2EEKeys,
  fetchPublicKeysBatch,
  markConversationRead,
  mintCommsWSTicket,
  searchCommsUsers,
  uploadE2EEKeyBundle,
  useCommsBadgeStore,
} from '../../services/commsService';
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
import { cn } from '@/lib/utils';

export interface E2EECommsViewProps {
  player: PlayerSession;
  exitLabel?: string;
  onExit: () => void;
  /** When mounted inside the persistent slide-over cockpit drawer, preserve underlying submode breadcrumb. */
  drawerMode?: boolean;
}

interface DecryptedChatMessage {
  id: number;
  clientMsgId: string;
  conversationId: number;
  senderId: number;
  receiverId: number;
  senderKeyVersion: number;
  receiverKeyVersion: number;
  createdAt: string;
  plaintext: string;
  decryptionError?: boolean;
  pending?: boolean;
}

type VaultStatus = 'loading' | 'needs_setup' | 'needs_unlock' | 'ready';

export const E2EECommsView: React.FC<E2EECommsViewProps> = ({
  player,
  exitLabel = 'Main Menu',
  onExit,
  drawerMode = false,
}) => {
  useSubmodeTag('Encrypted Comms', !drawerMode);

  const serverScope = getApiBaseUrl();
  const setGlobalUnread = useCommsBadgeStore((s) => s.setUnreadCount);

  // Vault / Identity Key state (supports multi-epoch local keys so full history decrypts)
  const [vaultStatus, setVaultStatus] = useState<VaultStatus>('loading');
  const [serverActiveKey, setServerActiveKey] = useState<E2EEKeyBundle | null>(null);
  const [serverHistoricalKeys, setServerHistoricalKeys] = useState<E2EEKeyBundle[]>([]);
  const localKeysRef = useRef<Map<number, StoredIdentityRecord>>(new Map());
  const [localKeysNonce, setLocalKeysNonce] = useState(0);

  // Setup / Unlock form
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);

  // Inbox & Directory
  const [conversations, setConversations] = useState<E2EEInboxConversation[]>([]);
  const [inboxPreviews, setInboxPreviews] = useState<Record<number, string>>({});
  const [peerKeysCache, setPeerKeysCache] = useState<Record<number, E2EEPublicKeyView[]>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<E2EEUserDirectoryEntry[]>([]);
  const [searchingUsers, setSearchingUsers] = useState(false);

  // Active Chat Thread
  const [selectedPeer, setSelectedPeer] = useState<{
    playerId: number;
    username: string;
    rankTitle?: string;
  } | null>(null);
  const [peerActiveKey, setPeerActiveKey] = useState<E2EEPublicKeyView | null>(null);
  const [messages, setMessages] = useState<DecryptedChatMessage[]>([]);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [nextBeforeId, setNextBeforeId] = useState<number | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [peerLastReadId, setPeerLastReadId] = useState(0);
  const [peerTyping, setPeerTyping] = useState(false);

  // Composer & WS status
  const [draftText, setDraftText] = useState('');
  const [sending, setSending] = useState(false);
  const [threadError, setThreadError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  // Safety Number Dialog
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [safetyBlocks, setSafetyBlocks] = useState<string[]>([]);

  const wsRef = useRef<WebSocket | null>(null);
  const selectedPeerRef = useRef(selectedPeer);
  selectedPeerRef.current = selectedPeer;
  const peerKeysCacheRef = useRef(peerKeysCache);
  peerKeysCacheRef.current = peerKeysCache;
  const lastSeenMsgIdRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Decrypt helper using local multi-epoch private keys + peer public keys across epochs
  const decryptEnvelope = useCallback(
    async (
      env: E2EEEncryptedMessage,
      peerKeysList: E2EEPublicKeyView[]
    ): Promise<DecryptedChatMessage> => {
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
          plaintext: `Encrypted with a previous key (v${myVer}/v${peerVer})`,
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
          plaintext: `Encrypted with a previous key (v${myVer}/v${peerVer})`,
          decryptionError: true,
        };
      }
    },
    [player.id]
  );

  // 1. Initialize E2EE Key Vault on mount (IndexedDB survives login password rotations!)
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
        return;
      }

      const activeLocal = localMap.get(serverRes.activeKey.keyVersion);
      if (activeLocal) {
        setVaultStatus('ready');
      } else {
        setVaultStatus('needs_unlock');
      }
    } catch (e) {
      setVaultError(e instanceof Error ? e.message : 'Failed to initialize E2EE vault.');
      setVaultStatus('needs_setup');
    }
  }, [player.id, serverScope]);

  useEffect(() => {
    void initVault();
  }, [initVault]);

  // First-time E2EE key creation or deliberate rotation with decoupled Recovery PIN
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
    } catch (e) {
      setVaultError(e instanceof Error ? e.message : 'Failed to create E2EE identity key.');
    } finally {
      setVaultBusy(false);
    }
  };

  // Unlock existing server backup (restores ACTIVE + ALL HISTORICAL epochs for full message history!)
  const handleUnlockBackup = async () => {
    if (vaultBusy || !serverActiveKey) return;
    setVaultError(null);
    if (!pinInput.trim()) {
      setVaultError('Enter your Recovery Passphrase/PIN to unlock your message history.');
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

      // Also unwrap any historical key epochs that share the same Recovery PIN so older history decrypts seamlessly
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
          // Historical epoch used a different passphrase; skip cleanly
        }
      }

      setLocalKeysNonce((n) => n + 1);
      setPinInput('');
      setVaultStatus('ready');
    } catch (e) {
      setVaultError(e instanceof Error ? e.message : 'Failed to unlock E2EE backup.');
    } finally {
      setVaultBusy(false);
    }
  };

  // 2. Load Inbox & Client-Side Decrypt Last-Message Previews (batch public key fetch)
  const loadInbox = useCallback(async () => {
    if (vaultStatus !== 'ready') return;
    try {
      const convs = await fetchCommsInbox(50);
      setConversations(convs);
      const totalUnread = convs.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
      setGlobalUnread(totalUnread);

      const peerIds = convs.map((c) => c.peerPlayerId);
      const batchKeys = peerIds.length > 0 ? await fetchPublicKeysBatch(peerIds) : {};
      setPeerKeysCache((prev) => ({ ...prev, ...batchKeys }));

      const previews: Record<number, string> = {};
      for (const c of convs) {
        if (!c.lastMessage) continue;
        const pKeys = batchKeys[c.peerPlayerId] ?? (c.peerActiveKey ? [c.peerActiveKey] : []);
        const dec = await decryptEnvelope(c.lastMessage, pKeys);
        previews[c.conversationId] = dec.decryptionError ? '🔒 Encrypted message' : dec.plaintext;
      }
      setInboxPreviews(previews);
    } catch {
      // Non-fatal
    }
  }, [vaultStatus, decryptEnvelope, setGlobalUnread]);

  useEffect(() => {
    if (vaultStatus === 'ready') {
      void loadInbox();
    }
  }, [vaultStatus, localKeysNonce, loadInbox]);

  // 3. Debounced Commander Directory Search (280ms + AbortController)
  useEffect(() => {
    if (vaultStatus !== 'ready') return;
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
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, vaultStatus]);

  // 4. Open a Peer Conversation Thread
  const openThread = useCallback(
    async (peer: { playerId: number; username: string; rankTitle?: string }) => {
      setSelectedPeer(peer);
      setThreadError(null);
      setPeerTyping(false);
      setLoadingThread(true);
      setMessages([]);
      lastSeenMsgIdRef.current = 0;

      try {
        const [peerKeysRes, page] = await Promise.all([
          fetchPeerE2EEKeys(peer.playerId),
          fetchConversationMessages(peer.playerId, { limit: 50 }),
        ]);
        const pKeys = peerKeysRes.publicKeys ?? [];
        setPeerActiveKey(peerKeysRes.activeKey ?? null);
        setPeerKeysCache((prev) => ({ ...prev, [peer.playerId]: pKeys }));

        const decrypted = await Promise.all(page.messages.map((m) => decryptEnvelope(m, pKeys)));
        setMessages(decrypted);
        setHasMoreHistory(Boolean(page.hasMore));
        setNextBeforeId(page.nextBeforeId ?? null);
        setPeerLastReadId(page.peerLastReadId ?? 0);

        if (decrypted.length > 0) {
          const latestId = decrypted[decrypted.length - 1].id;
          lastSeenMsgIdRef.current = latestId;
          void markConversationRead(peer.playerId, latestId)
            .then(() => void loadInbox())
            .catch(() => {});
        }
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'auto' }), 30);
      } catch (e) {
        setThreadError(e instanceof Error ? e.message : 'Failed to open encrypted conversation.');
      } finally {
        setLoadingThread(false);
      }
    },
    [decryptEnvelope, loadInbox]
  );

  // Load older cursor page
  const handleLoadOlder = async () => {
    if (!selectedPeer || !hasMoreHistory || !nextBeforeId || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await fetchConversationMessages(selectedPeer.playerId, {
        beforeId: nextBeforeId,
        limit: 50,
      });
      const pKeys = peerKeysCacheRef.current[selectedPeer.playerId] ?? [];
      const older = await Promise.all(page.messages.map((m) => decryptEnvelope(m, pKeys)));
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id || m.clientMsgId));
        const uniqueOlder = older.filter((m) => !seen.has(m.id || m.clientMsgId));
        return [...uniqueOlder, ...prev];
      });
      setHasMoreHistory(Boolean(page.hasMore));
      setNextBeforeId(page.nextBeforeId ?? null);
    } finally {
      setLoadingOlder(false);
    }
  };

  // 5. Persistent Auto-Reconnecting WebSocket (/ws/comms?ticket=...) with Exponential Backoff & Gap Backfill
  useEffect(() => {
    if (vaultStatus !== 'ready') return;
    let disposed = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connect = async () => {
      if (disposed) return;
      try {
        const { ticket } = await mintCommsWSTicket();
        if (disposed) return;
        const ws = new WebSocket(buildCommsWSUrl(ticket));
        wsRef.current = ws;

        ws.onopen = () => {
          if (disposed) {
            ws.close();
            return;
          }
          const wasReconnect = attempt > 0;
          attempt = 0;
          setWsConnected(true);

          // Gap backfill on reconnect for currently open conversation
          const activePeer = selectedPeerRef.current;
          if (wasReconnect && activePeer && lastSeenMsgIdRef.current > 0) {
            void fetchConversationMessages(activePeer.playerId, {
              afterId: lastSeenMsgIdRef.current,
              limit: 100,
            }).then(async (page) => {
              const pKeys = peerKeysCacheRef.current[activePeer.playerId] ?? [];
              const fresh = await Promise.all(page.messages.map((m) => decryptEnvelope(m, pKeys)));
              if (fresh.length === 0) return;
              lastSeenMsgIdRef.current = Math.max(
                lastSeenMsgIdRef.current,
                fresh[fresh.length - 1].id
              );
              setMessages((prev) => {
                const byId = new Map<string | number, DecryptedChatMessage>();
                for (const m of prev) byId.set(m.id || m.clientMsgId, m);
                for (const m of fresh) byId.set(m.id || m.clientMsgId, m);
                return Array.from(byId.values()).sort((a, b) => a.id - b.id);
              });
            });
          }

          pingTimer = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25_000);
        };

        ws.onmessage = async (ev) => {
          let frame: Record<string, unknown>;
          try {
            frame = JSON.parse(String(ev.data)) as Record<string, unknown>;
          } catch {
            return;
          }

          if (frame.type === 'message.new' && frame.message) {
            const env = frame.message as E2EEEncryptedMessage;
            const peerId = env.senderId === player.id ? env.receiverId : env.senderId;

            let pKeys = peerKeysCacheRef.current[peerId];
            if (!pKeys || !pKeys.some((k) => k.keyVersion === (env.senderId === player.id ? env.receiverKeyVersion : env.senderKeyVersion))) {
              try {
                const fetched = await fetchPeerE2EEKeys(peerId);
                pKeys = fetched.publicKeys ?? [];
                setPeerKeysCache((prev) => ({ ...prev, [peerId]: pKeys! }));
              } catch {
                pKeys = pKeys ?? [];
              }
            }

            const dec = await decryptEnvelope(env, pKeys);

            if (selectedPeerRef.current?.playerId === peerId) {
              lastSeenMsgIdRef.current = Math.max(lastSeenMsgIdRef.current, dec.id);
              setMessages((prev) => {
                // Deduplicate optimistic pending message by clientMsgId or confirmed id
                const filtered = prev.filter(
                  (m) => m.id !== dec.id && m.clientMsgId !== dec.clientMsgId
                );
                return [...filtered, dec].sort((a, b) => (a.id || 9e15) - (b.id || 9e15));
              });
              setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);

              if (env.receiverId === player.id && ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: 'read', peerId, upToMessageId: dec.id }));
              }
            }

            void loadInbox();
          } else if (frame.type === 'conversation.read') {
            const readerId = Number(frame.readerId);
            const lastReadId = Number(frame.lastReadId);
            if (selectedPeerRef.current?.playerId === readerId && lastReadId > 0) {
              setPeerLastReadId((prev) => Math.max(prev, lastReadId));
            }
            if (readerId === player.id) {
              void loadInbox();
            }
          } else if (frame.type === 'typing') {
            const senderId = Number(frame.senderId);
            if (selectedPeerRef.current?.playerId === senderId) {
              setPeerTyping(Boolean(frame.isTyping));
              if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
              if (frame.isTyping) {
                typingTimeoutRef.current = setTimeout(() => setPeerTyping(false), 3500);
              }
            }
          } else if (frame.type === 'error' && frame.detail) {
            setThreadError(String(frame.detail));
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (pingTimer) {
            clearInterval(pingTimer);
            pingTimer = null;
          }
          if (disposed) return;
          // Exponential backoff with jitter: 1s -> 2s -> 4s -> max 30s
          const base = Math.min(30_000, 1000 * Math.pow(2, attempt));
          const jitter = Math.floor(Math.random() * 600);
          attempt += 1;
          reconnectTimer = setTimeout(() => void connect(), base + jitter);
        };
      } catch {
        if (disposed) return;
        const base = Math.min(30_000, 1000 * Math.pow(2, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(() => void connect(), base);
      }
    };

    void connect();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [vaultStatus, player.id, decryptEnvelope, loadInbox]);

  // 6. Encrypt & Send Message over WS
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draftText.trim();
    if (!body || !selectedPeer || !serverActiveKey || !peerActiveKey || sending) return;

    const myLocal = localKeysRef.current.get(serverActiveKey.keyVersion);
    if (!myLocal) {
      setThreadError('Local E2EE private key is locked.');
      return;
    }
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      setThreadError('Encrypted uplink is reconnecting — please retry in a moment.');
      return;
    }

    setSending(true);
    setThreadError(null);
    try {
      const enc = await encryptDirectMessage({
        plaintext: body,
        senderId: player.id,
        receiverId: selectedPeer.playerId,
        senderKeyVersion: serverActiveKey.keyVersion,
        receiverKeyVersion: peerActiveKey.keyVersion,
        myPrivateKey: myLocal.privateKey,
        peerPublicKeyJwk: peerActiveKey.publicKeyJwk,
      });

      // Optimistic local bubble (replaced atomically when message.new arrives with server id)
      setMessages((prev) => [
        ...prev,
        {
          id: 0,
          clientMsgId: enc.clientMsgId,
          conversationId: 0,
          senderId: player.id,
          receiverId: selectedPeer.playerId,
          senderKeyVersion: enc.senderKeyVersion,
          receiverKeyVersion: enc.receiverKeyVersion,
          createdAt: new Date().toISOString(),
          plaintext: body,
          pending: true,
        },
      ]);
      setDraftText('');
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 20);

      ws.send(
        JSON.stringify({
          type: 'message.send',
          clientMsgId: enc.clientMsgId,
          receiverId: selectedPeer.playerId,
          ciphertext: enc.ciphertext,
          iv: enc.iv,
          senderKeyVersion: enc.senderKeyVersion,
          receiverKeyVersion: enc.receiverKeyVersion,
        })
      );
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Encryption failed.');
    } finally {
      setSending(false);
    }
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

  const myLastSentId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].senderId === player.id && messages[i].id > 0) {
        return messages[i].id;
      }
    }
    return 0;
  }, [messages, player.id]);

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[#05070d]">
      {!drawerMode && <MenuSpaceBackdrop accentTint="cyan" />}

      {/* Standardized h-10 SecondaryWorkbenchBar */}
      <SecondaryWorkbenchBar
        accent="emerald"
        left={
          <>
            {!drawerMode && (
              <ChamferButton type="button" variant="ghost" size="xs" onClick={onExit}>
                <ArrowLeft className="size-3.5" />
                <span>{exitLabel}</span>
              </ChamferButton>
            )}
            <div className="flex items-center gap-2 min-w-0">
              <Lock className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
              <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                Encrypted Fleet Comms
              </span>
              <span className="hidden lg:inline text-[10px] font-mono text-[var(--spa-text-muted)] truncate">
                · ECDH P-256 · HKDF-SHA256 · AES-256-GCM
              </span>
            </div>
          </>
        }
        right={
          <>
            <Badge
              variant="outline"
              className={cn(
                'h-6 rounded-none font-mono text-[10px] uppercase px-2 py-0 flex items-center gap-1.5',
                wsConnected
                  ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                  : 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)]'
              )}
            >
              {wsConnected ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
              <span>{wsConnected ? 'Live Uplink' : 'Connecting...'}</span>
            </Badge>
            {serverActiveKey && (
              <Badge
                variant="outline"
                className="h-6 rounded-none font-mono text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] spa-tabular"
              >
                Key v{serverActiveKey.keyVersion}
              </Badge>
            )}
          </>
        }
      />

      {/* Main Content Area */}
      {vaultStatus === 'loading' ? (
        <div className="relative z-10 flex-1 flex items-center justify-center font-mono text-xs uppercase tracking-[0.2em] text-[var(--spa-cyan)]">
          Initializing Local WebCrypto Key Vault...
        </div>
      ) : vaultStatus === 'needs_setup' || vaultStatus === 'needs_unlock' ? (
        <div className="relative z-10 flex-1 flex items-center justify-center p-4">
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="emerald"
            className="w-full max-w-md"
            contentClassName="p-6 gap-4"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--spa-border-dim)] pb-3">
              {vaultStatus === 'needs_setup' ? (
                <KeyRound className="size-5 text-emerald-400 shrink-0" />
              ) : (
                <Unlock className="size-5 text-amber-400 shrink-0" />
              )}
              <div>
                <h2 className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
                  {vaultStatus === 'needs_setup'
                    ? 'Initialize E2EE Key Vault'
                    : 'Unlock Encrypted Message History'}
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
                Your Recovery Passphrase/PIN is <strong>separate from your account password</strong>.
                Even if an Admin rotates your login password, your full encrypted message history stays intact.
                The server never sees your passphrase or private key.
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
                <ChamferButton
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={vaultBusy}
                >
                  <ShieldCheck className="size-4" />
                  <span>{vaultBusy ? 'Generating ECDH Keypair...' : 'Generate Keys & Backup'}</span>
                </ChamferButton>
              ) : (
                <div className="flex flex-col gap-2">
                  <ChamferButton
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={vaultBusy}
                  >
                    <Unlock className="size-4" />
                    <span>{vaultBusy ? 'Unwrapping Private Key...' : 'Unlock Full Message History'}</span>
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
                    Forgot Recovery Passphrase? Generate a new key epoch (older messages stay locked)
                  </button>
                </div>
              )}
            </form>
          </TacticalFrame>
        </div>
      ) : (
        <div className="relative z-10 flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* LEFT PANE: Inbox & Commander Search */}
          <aside className="md:col-span-4 lg:col-span-3 border-r border-[var(--spa-border-dim)] bg-[rgba(5,9,17,0.85)] flex flex-col min-h-0">
            <div className="p-3 border-b border-[var(--spa-border-dim)] flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Find commander to message..."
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
              {/* Commander Directory Search Results */}
              {searchQuery.trim() ? (
                <div className="p-2 flex flex-col gap-1">
                  <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-cyan-300">
                    {searchingUsers ? 'Searching Commanders...' : 'Start Encrypted DM'}
                  </div>
                  {searchResults.map((u) => (
                    <button
                      key={u.playerId}
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        void openThread({
                          playerId: u.playerId,
                          username: u.username,
                          rankTitle: u.rankTitle,
                        });
                      }}
                      className="w-full text-left p-2.5 rounded border border-transparent hover:border-cyan-500/40 hover:bg-cyan-500/10 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-100 truncate">
                          {u.username}
                        </div>
                        {u.rankTitle && (
                          <div className="text-[10px] font-mono text-slate-400 truncate">
                            {u.rankTitle}
                          </div>
                        )}
                      </div>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[9px] font-mono shrink-0',
                          u.hasE2eeKey
                            ? 'border-emerald-500/50 text-emerald-300'
                            : 'border-slate-700 text-slate-500'
                        )}
                      >
                        {u.hasE2eeKey ? 'E2EE Ready' : 'Not Enrolled'}
                      </Badge>
                    </button>
                  ))}
                  {!searchingUsers && searchResults.length === 0 && (
                    <div className="py-6 text-center text-xs font-mono text-slate-500">
                      No commanders found matching &quot;{searchQuery}&quot;.
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-2 flex flex-col gap-1">
                  {conversations.map((c) => {
                    const active = selectedPeer?.playerId === c.peerPlayerId;
                    const preview = inboxPreviews[c.conversationId] || '🔒 Encrypted conversation';
                    return (
                      <button
                        key={c.conversationId}
                        type="button"
                        onClick={() =>
                          void openThread({
                            playerId: c.peerPlayerId,
                            username: c.peerUsername,
                            rankTitle: c.peerRankTitle,
                          })
                        }
                        className={cn(
                          'w-full text-left p-2.5 spa-chamfer-sm border flex flex-col gap-1 cursor-pointer spa-snap',
                          active
                            ? 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-cyan)]'
                            : 'bg-[rgba(8,12,22,0.65)] border-transparent hover:border-[var(--spa-border-dim)]'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-100 truncate">
                            {c.peerUsername}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {c.unreadCount > 0 && (
                              <span className="px-1.5 py-0 rounded-full bg-[var(--spa-cyan)] text-slate-950 font-mono text-[9px] font-bold">
                                {c.unreadCount}
                              </span>
                            )}
                            {c.lastMessageAt && (
                              <span className="text-[9px] font-mono text-slate-500">
                                {new Date(c.lastMessageAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400 truncate">
                          {preview}
                        </div>
                      </button>
                    );
                  })}
                  {conversations.length === 0 && (
                    <div className="py-10 px-3 text-center flex flex-col items-center gap-2 text-slate-500">
                      <UserPlus className="size-6 opacity-60" />
                      <div className="text-xs font-mono">
                        No encrypted threads yet. Search for a commander above to start messaging.
                      </div>
                    </div>
                  )}
                </div>
              )}
            </ScrollArea>
          </aside>

          {/* RIGHT PANE: Encrypted Thread */}
          <section className="md:col-span-8 lg:col-span-9 flex flex-col min-h-0 bg-[rgba(4,7,14,0.72)]">
            {!selectedPeer ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3 text-slate-400">
                <MessageSquare className="size-10 text-[var(--spa-cyan)]/60" />
                <div className="font-display text-sm uppercase tracking-wider text-slate-200">
                  Select a Conversation or Start a New Secure Channel
                </div>
                <p className="text-xs font-mono max-w-md text-slate-500">
                  Every message is encrypted in your browser with AES-256-GCM before leaving your device.
                </p>
              </div>
            ) : (
              <>
                {/* Sticky Peer Header */}
                <div className="shrink-0 px-4 py-2.5 border-b border-[var(--spa-border-dim)] bg-[rgba(7,12,22,0.9)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold uppercase tracking-wider text-slate-100 truncate">
                        {selectedPeer.username}
                      </span>
                      {selectedPeer.rankTitle && (
                        <Badge variant="outline" className="text-[9px] font-mono border-slate-700 text-slate-300">
                          {selectedPeer.rankTitle}
                        </Badge>
                      )}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1.5 mt-0.5">
                      {peerActiveKey ? (
                        <>
                          <ShieldCheck className="size-3 text-emerald-400" />
                          <span className="text-emerald-300">
                            E2EE Active (ECDH P-256 · Peer Key v{peerActiveKey.keyVersion})
                          </span>
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="size-3 text-amber-400" />
                          <span className="text-amber-300">
                            Recipient has not initialized their E2EE Key Vault yet
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {peerActiveKey && serverActiveKey && (
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="xs"
                      onClick={() => void handleOpenSafetyNumber()}
                    >
                      <ShieldCheck className="size-3" />
                      <span>Safety Number</span>
                    </ChamferButton>
                  )}
                </div>

                {/* Messages Scroll Area */}
                <ScrollArea className="flex-1 min-h-0 px-4 py-3">
                  <div className="flex flex-col gap-2.5 max-w-4xl mx-auto">
                    {hasMoreHistory && (
                      <div className="flex justify-center pb-2">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={loadingOlder}
                          onClick={() => void handleLoadOlder()}
                          className="font-mono text-[10px] border-slate-700 text-slate-300 cursor-pointer"
                        >
                          {loadingOlder ? 'Loading Older...' : 'Load Older Messages'}
                        </Button>
                      </div>
                    )}

                    {loadingThread && (
                      <div className="py-8 text-center font-mono text-xs text-slate-400">
                        Decrypting message history...
                      </div>
                    )}

                    {messages.map((m) => {
                      const mine = m.senderId === player.id;
                      const isReadByPeer = mine && m.id > 0 && peerLastReadId >= m.id;
                      return (
                        <div
                          key={m.id || m.clientMsgId}
                          className={cn('flex flex-col max-w-[82%]', mine ? 'self-end items-end' : 'self-start items-start')}
                        >
                          <div
                            className={cn(
                              'px-3 py-2 spa-chamfer-sm border text-xs leading-relaxed break-words whitespace-pre-wrap',
                              m.decryptionError
                                ? 'bg-slate-900/70 border-slate-700 text-slate-400 italic font-mono'
                                : mine
                                  ? 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-border-cyan)] text-slate-100'
                                  : 'bg-[rgba(15,23,42,0.88)] border-[var(--spa-border-dim)] text-slate-100'
                            )}
                          >
                            {m.plaintext}
                          </div>
                          <div className="flex items-center gap-1 mt-0.5 text-[9px] font-mono text-slate-500">
                            <span>
                              {new Date(m.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            {mine && m.id === myLastSentId && (
                              isReadByPeer ? (
                                <CheckCheck className="size-3 text-cyan-400" />
                              ) : (
                                <Check className="size-3 text-slate-500" />
                              )
                            )}
                          </div>
                        </div>
                      );
                    })}

                    {peerTyping && (
                      <div className="text-[11px] font-mono text-cyan-300 animate-pulse">
                        {selectedPeer.username} is typing...
                      </div>
                    )}
                    <div ref={bottomRef} />
                  </div>
                </ScrollArea>

                {threadError && (
                  <div className="mx-4 mb-2 px-3 py-1.5 rounded border border-rose-500/45 bg-rose-950/40 font-mono text-xs text-rose-200">
                    {threadError}
                  </div>
                )}

                {/* Encrypted Message Composer */}
                <form
                  onSubmit={(e) => void handleSendMessage(e)}
                  className="shrink-0 p-3 border-t border-[var(--spa-border-dim)] bg-[rgba(7,12,22,0.92)] flex items-center gap-2"
                >
                  <Input
                    value={draftText}
                    disabled={!peerActiveKey || sending}
                    onChange={(e) => {
                      setDraftText(e.target.value);
                      if (wsRef.current?.readyState === WebSocket.OPEN && selectedPeer) {
                        wsRef.current.send(
                          JSON.stringify({
                            type: 'typing',
                            receiverId: selectedPeer.playerId,
                            isTyping: e.target.value.trim().length > 0,
                          })
                        );
                      }
                    }}
                    placeholder={
                      peerActiveKey
                        ? `Send end-to-end encrypted message to ${selectedPeer.username}...`
                        : `${selectedPeer.username} must open Encrypted Comms once to publish their public key.`
                    }
                    className="h-9 text-xs font-mono bg-slate-950 border-slate-700"
                  />
                  <ChamferButton
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={!peerActiveKey || !draftText.trim() || sending}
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
                Safety Number with {selectedPeer?.username}
              </DialogTitle>
            </DialogHeader>

            <p className="text-xs font-mono text-slate-400 leading-relaxed">
              Compare these 12 verification blocks with <strong>{selectedPeer?.username}</strong>.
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
