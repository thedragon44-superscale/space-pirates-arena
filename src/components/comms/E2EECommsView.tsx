// src/components/comms/E2EECommsView.tsx
// 3-Pane Fleet Comms Tactical Workspace:
//   - Pane 1 (Left Rail, 310px): CommsInboxRail (Presence, Active Strip, Party Pin, Requests, Deduplicated Inbox, Directory)
//   - Pane 2 (Center, flex-1): Unified 56px Header + Standard/Party/Group Thread or Opt-In E2EE Secret Thread
//   - Pane 3 (Right, 272px collapsible): CommsContextInspector (DM Intel / Party Squad Roster / Group Roster)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Hash,
  Info,
  KeyRound,
  Lock,
  MessageSquare,
  PictureInPicture2,
  Rocket,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Unlock,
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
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
  type MessageReactionSummary,
  fetchCommsInbox,
  fetchConversationMessages,
  fetchMyE2EEKeys,
  fetchPeerE2EEKeys,
  fetchPublicKeysBatch,
  markConversationRead,
  uploadE2EEKeyBundle,
} from '../../services/commsService';
import {
  type CommsChannelInvite,
  type CommsChannelSummary,
  type FriendsOverviewResponse,
  deleteE2EEMessage,
  editE2EEMessage,
  fetchFriendsOverview,
  fetchMyChannels,
  fetchMyParty,
  fetchPendingInvites,
  openDirectChannel,
  sendChannelMessageHttp,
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
  generateClientMsgId,
  loadAllLocalPrivateKeys,
  saveLocalPrivateKey,
  unwrapEncryptedPrivateKey,
} from '../../services/e2eeClient';
import { type SPARoomSummary, fetchSPARooms } from '../../services/spaService';
import type { PlayerSession } from '../../services/walletService';
import {
  type CommsThreadTarget,
  useCommsUiStore,
} from '../../stores/useCommsUiStore';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { CommsChannelThread } from './CommsChannelThread';
import { CommsContextInspector } from './CommsContextInspector';
import { CommsInboxRail } from './CommsInboxRail';
import {
  CommsMessageBubble,
  CommsTypingBubble,
  type MessageDeliveryStatus,
  computeMessageLayout,
  formatMessageDividerLabel,
} from './CommsMessageBubble';
import { PresenceDot, formatPresenceLabel } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

export interface E2EECommsViewProps {
  player: PlayerSession;
  exitLabel?: string;
  onExit: () => void;
  /** When mounted inside FleetCommsModal, preserve underlying submode breadcrumb and omit full-page bar. */
  drawerMode?: boolean;
  /** Invoked when a player clicks "Join" on an Arena Lobby Invite card in chat. */
  onJoinArenaRoom?: (roomId: string) => void;
}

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
  deliveryStatus?: MessageDeliveryStatus;
}

interface CachedPeerInfo {
  playerId: number;
  username: string;
  rankTitle?: string;
  presenceStatus?: string;
  customStatus?: string;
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

  const wsConnected = useCommsRealtimeStore((s) => s.wsConnected);
  const reconnectNonce = useCommsRealtimeStore((s) => s.reconnectNonce);
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);
  const sendWsFrame = useCommsRealtimeStore((s) => s.sendFrame);
  const connectRealtime = useCommsRealtimeStore((s) => s.connect);

  // Shared Modal / Dock UI Store
  const activeTarget = useCommsUiStore((s) => s.activeTarget);
  const setActiveTarget = useCommsUiStore((s) => s.setActiveTarget);
  const setDmMode = useCommsUiStore((s) => s.setDmMode);
  const inspectorOpen = useCommsUiStore((s) => s.inspectorOpen);
  const toggleInspector = useCommsUiStore((s) => s.toggleInspector);
  const popOutToDock = useCommsUiStore((s) => s.popOutToDock);

  // Ensure singleton realtime WS uplink is connected
  useEffect(() => {
    connectRealtime(player.id);
  }, [player.id, connectRealtime]);

  // Opt-In E2EE Key Vault state (never blocks Standard TLS DMs, Friends, Party, or Groups)
  const [vaultStatus, setVaultStatus] = useState<VaultStatus>('loading');
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [serverActiveKey, setServerActiveKey] = useState<E2EEKeyBundle | null>(null);
  const [serverHistoricalKeys, setServerHistoricalKeys] = useState<E2EEKeyBundle[]>([]);
  const localKeysRef = useRef<Map<number, StoredIdentityRecord>>(new Map());
  const [localKeysNonce, setLocalKeysNonce] = useState(0);

  // Vault unlock/setup form
  const [pinInput, setPinInput] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [vaultError, setVaultError] = useState<string | null>(null);
  const [vaultBusy, setVaultBusy] = useState(false);

  // Unified Social & Channel State
  const [friendsOverview, setFriendsOverview] = useState<FriendsOverviewResponse>({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    blocked: [],
  });
  const [pendingInvites, setPendingInvites] = useState<CommsChannelInvite[]>([]);
  const [activeParty, setActiveParty] = useState<CommsChannelSummary | null>(null);
  const [standardDMs, setStandardDMs] = useState<CommsChannelSummary[]>([]);
  const [groups, setGroups] = useState<CommsChannelSummary[]>([]);
  const [e2eeInbox, setE2eeInbox] = useState<E2EEInboxConversation[]>([]);
  const [e2eePreviews, setE2eePreviews] = useState<Record<number, string>>({});
  const [peerKeysCache, setPeerKeysCache] = useState<Record<number, E2EEPublicKeyView[]>>({});
  const [peerInfoById, setPeerInfoById] = useState<Record<number, CachedPeerInfo>>({});
  const [ephemeralDmChannels, setEphemeralDmChannels] = useState<
    Record<number, CommsChannelSummary>
  >({});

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

  // Header Arena Lobby Invite Popover
  const [headerInviteOpen, setHeaderInviteOpen] = useState(false);
  const [headerRooms, setHeaderRooms] = useState<SPARoomSummary[]>([]);
  const [loadingHeaderRooms, setLoadingHeaderRooms] = useState(false);
  const [headerManualRoomId, setHeaderManualRoomId] = useState('');
  const [sendingHeaderInvite, setSendingHeaderInvite] = useState(false);

  // Safety Number Dialog
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [safetyBlocks, setSafetyBlocks] = useState<string[]>([]);

  // Refs for callback/effect stability (Hard Invariant #1)
  const activeTargetRef = useRef<CommsThreadTarget | null>(activeTarget);
  activeTargetRef.current = activeTarget;
  const peerKeysCacheRef = useRef(peerKeysCache);
  peerKeysCacheRef.current = peerKeysCache;
  const e2eeLoadSeqRef = useRef<number>(0);
  const lastSeenE2EEMsgIdRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  // 1. Quietly check E2EE Key Vault status in background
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

  // 2. Load Social Graph, Party, Pending Invites, Channels, and E2EE Inbox
  const loadSocialState = useCallback(async () => {
    try {
      const [friendsRes, invitesRes, partyRes] = await Promise.all([
        fetchFriendsOverview().catch(() => ({
          friends: [],
          incomingRequests: [],
          outgoingRequests: [],
          blocked: [],
        })),
        fetchPendingInvites().catch(() => [] as CommsChannelInvite[]),
        fetchMyParty().catch(() => null),
      ]);
      setFriendsOverview(friendsRes);
      setPendingInvites(invitesRes);
      setActiveParty(partyRes);

      if (friendsRes.friends.length > 0) {
        setPeerInfoById((prev) => {
          const next = { ...prev };
          for (const f of friendsRes.friends) {
            next[f.playerId] = {
              playerId: f.playerId,
              username: f.username,
              rankTitle: f.rankTitle,
              presenceStatus: f.presenceStatus,
              customStatus: f.customStatus,
            };
          }
          return next;
        });
      }
    } catch {
      // Non-fatal
    }
  }, []);

  const loadInbox = useCallback(async () => {
    try {
      const [stdChannels, groupChannels, e2eeConvs] = await Promise.all([
        fetchMyChannels('dm').catch(() => [] as CommsChannelSummary[]),
        fetchMyChannels('group').catch(() => [] as CommsChannelSummary[]),
        fetchCommsInbox(50).catch(() => [] as E2EEInboxConversation[]),
      ]);
      setStandardDMs(stdChannels);
      setGroups(groupChannels);
      setE2eeInbox(e2eeConvs);

      setPeerInfoById((prev) => {
        const next = { ...prev };
        for (const ch of stdChannels) {
          if (ch.peerPlayerId) {
            next[ch.peerPlayerId] = {
              ...next[ch.peerPlayerId],
              playerId: ch.peerPlayerId,
              username: ch.peerUsername || next[ch.peerPlayerId]?.username || ch.name,
              rankTitle: ch.peerRankTitle ?? next[ch.peerPlayerId]?.rankTitle,
              presenceStatus: ch.peerPresence ?? next[ch.peerPlayerId]?.presenceStatus,
            };
          }
        }
        for (const c of e2eeConvs) {
          next[c.peerPlayerId] = {
            ...next[c.peerPlayerId],
            playerId: c.peerPlayerId,
            username: c.peerUsername,
            rankTitle: c.peerRankTitle ?? next[c.peerPlayerId]?.rankTitle,
          };
        }
        return next;
      });
    } catch {
      // Non-fatal
    }
  }, []);

  // Decrypt E2EE inbox previews separately when vault/keys or inbox change (without re-fetching channels/inbox)
  useEffect(() => {
    if (vaultStatus !== 'ready' || e2eeInbox.length === 0) return;
    let active = true;
    (async () => {
      try {
        const peerIds = e2eeInbox.map((c) => c.peerPlayerId);
        const batchKeys = await fetchPublicKeysBatch(peerIds).catch(
          () => ({}) as Record<number, E2EEPublicKeyView[]>
        );
        if (!active) return;
        setPeerKeysCache((prev) => ({ ...prev, ...batchKeys }));

        const previews: Record<number, string> = {};
        for (const c of e2eeInbox) {
          if (!c.lastMessage) continue;
          if (c.lastMessage.deletedAt) {
            previews[c.conversationId] = 'Message unsent';
            continue;
          }
          const pKeys = batchKeys[c.peerPlayerId] ?? (c.peerActiveKey ? [c.peerActiveKey] : []);
          const dec = await decryptEnvelope(c.lastMessage, pKeys);
          previews[c.conversationId] = dec.decryptionError ? '🔒 Encrypted message' : dec.plaintext;
        }
        if (active) {
          setE2eePreviews(previews);
        }
      } catch {
        // Non-fatal
      }
    })();
    return () => {
      active = false;
    };
  }, [vaultStatus, localKeysNonce, e2eeInbox, decryptEnvelope]);

  const loadInboxRef = useRef(loadInbox);
  loadInboxRef.current = loadInbox;
  const loadSocialStateRef = useRef(loadSocialState);
  loadSocialStateRef.current = loadSocialState;

  useEffect(() => {
    void loadSocialState();
  }, [loadSocialState]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  // 3. Opt-In E2EE Key Vault Actions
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

  // 4. Thread Selection & Standard/E2EE Resolution
  const ensureStandardDMChannel = useCallback(async (peerId: number) => {
    try {
      const ch = await openDirectChannel(peerId);
      setEphemeralDmChannels((prev) => ({ ...prev, [peerId]: ch }));
      setStandardDMs((prev) => {
        if (prev.some((c) => c.id === ch.id)) return prev;
        return [ch, ...prev];
      });
      return ch;
    } catch (e) {
      setThreadError(e instanceof Error ? e.message : 'Failed to open direct message channel.');
      return null;
    }
  }, []);

  const handleSelectPeerDM = useCallback(
    async (peer: {
      playerId: number;
      username: string;
      rankTitle?: string;
      preferredMode?: 'standard' | 'e2ee';
      channelId?: number;
    }) => {
      setThreadError(null);
      setPeerInfoById((prev) => ({
        ...prev,
        [peer.playerId]: {
          ...prev[peer.playerId],
          playerId: peer.playerId,
          username: peer.username,
          rankTitle: peer.rankTitle ?? prev[peer.playerId]?.rankTitle,
        },
      }));

      const mode = peer.preferredMode ?? 'standard';
      if (mode === 'standard') {
        let chId = peer.channelId;
        if (!chId) {
          const existing =
            standardDMs.find((c) => c.peerPlayerId === peer.playerId) ??
            ephemeralDmChannels[peer.playerId];
          if (existing) {
            chId = existing.id;
          } else {
            const opened = await ensureStandardDMChannel(peer.playerId);
            chId = opened?.id;
          }
        }
        setActiveTarget({ kind: 'dm', peerId: peer.playerId, mode: 'standard', channelId: chId });
      } else {
        setActiveTarget({ kind: 'dm', peerId: peer.playerId, mode: 'e2ee', channelId: peer.channelId });
      }
    },
    [standardDMs, ephemeralDmChannels, ensureStandardDMChannel, setActiveTarget]
  );

  const handleSelectChannel = useCallback(
    (kind: 'party' | 'group', channel: CommsChannelSummary) => {
      setThreadError(null);
      setActiveTarget({ kind, channelId: channel.id });
    },
    [setActiveTarget]
  );

  // Resolve standard DM channel automatically if activeTarget was set externally (e.g. expandFromDock)
  const activeDmPeerId = activeTarget?.kind === 'dm' ? activeTarget.peerId : null;
  const activeDmMode = activeTarget?.kind === 'dm' ? activeTarget.mode : null;

  useEffect(() => {
    if (activeDmPeerId === null || activeDmMode !== 'standard') return;
    const hasChannel =
      standardDMs.some((c) => c.peerPlayerId === activeDmPeerId) ||
      Boolean(ephemeralDmChannels[activeDmPeerId]);
    if (!hasChannel) {
      void ensureStandardDMChannel(activeDmPeerId);
    }
  }, [activeDmPeerId, activeDmMode, standardDMs, ephemeralDmChannels, ensureStandardDMChannel]);

  // Load E2EE thread whenever activeTarget points to an E2EE DM (or vault unlocks)
  const loadE2EEThread = useCallback(
    async (peerId: number) => {
      setThreadError(null);
      setPeerTyping(false);
      setE2eeReplyTo(null);

      if (vaultStatus !== 'ready') {
        setE2eeMessages([]);
        setPeerActiveKey(null);
        return;
      }

      const seq = ++e2eeLoadSeqRef.current;
      setLoadingE2EE(true);
      setE2eeMessages([]);
      lastSeenE2EEMsgIdRef.current = 0;

      try {
        const [peerKeysRes, page] = await Promise.all([
          fetchPeerE2EEKeys(peerId),
          fetchConversationMessages(peerId, { limit: 50 }),
        ]);
        if (e2eeLoadSeqRef.current !== seq) return;
        const pKeys = peerKeysRes.publicKeys ?? [];
        setPeerActiveKey(peerKeysRes.activeKey ?? null);
        setPeerKeysCache((prev) => ({ ...prev, [peerId]: pKeys }));

        const decrypted = await Promise.all(page.messages.map((m) => decryptEnvelope(m, pKeys)));
        if (e2eeLoadSeqRef.current !== seq) return;
        setE2eeMessages(decrypted);
        setHasMoreE2EE(Boolean(page.hasMore));
        setNextBeforeE2EE(page.nextBeforeId ?? null);
        setPeerLastReadId(page.peerLastReadId ?? 0);

        // Hard Invariant #2: Monotonic Read Receipts
        if (decrypted.length > 0) {
          const latestId = decrypted[decrypted.length - 1].id;
          lastSeenE2EEMsgIdRef.current = latestId;
          if (latestId > (page.myLastReadId ?? 0)) {
            void markConversationRead(peerId, latestId)
              .then(() => void loadInboxRef.current())
              .catch(() => {});
          }
        }
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'auto' }), 30);
      } catch (e) {
        if (e2eeLoadSeqRef.current === seq) {
          setThreadError(e instanceof Error ? e.message : 'Failed to open E2EE thread.');
        }
      } finally {
        if (e2eeLoadSeqRef.current === seq) {
          setLoadingE2EE(false);
        }
      }
    },
    [vaultStatus, decryptEnvelope]
  );

  useEffect(() => {
    if (activeDmPeerId !== null && activeDmMode === 'e2ee') {
      void loadE2EEThread(activeDmPeerId);
    } else if (activeDmPeerId !== null && activeDmMode === 'standard' && vaultStatus === 'ready') {
      // Quietly fetch peer active E2EE key so Safety Number button works cleanly if available
      void fetchPeerE2EEKeys(activeDmPeerId)
        .then((res) => {
          setPeerActiveKey(res.activeKey ?? null);
          setPeerKeysCache((prev) => ({ ...prev, [activeDmPeerId]: res.publicKeys ?? [] }));
        })
        .catch(() => setPeerActiveKey(null));
    } else {
      setPeerActiveKey(null);
    }
  }, [activeDmPeerId, activeDmMode, vaultStatus, localKeysNonce, loadE2EEThread]);

  // Gap backfill on reconnect for active E2EE thread
  useEffect(() => {
    if (reconnectNonce === 0 || vaultStatus !== 'ready') return;
    const cur = activeTargetRef.current;
    if (!cur || cur.kind !== 'dm' || cur.mode !== 'e2ee' || lastSeenE2EEMsgIdRef.current <= 0) {
      return;
    }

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

  // 5. Subscribe to Shared Singleton Realtime WS Events
  useEffect(() => {
    return subscribeCommsWsEvents(async (frame) => {
      if (frame.type === 'channel.message.new') {
        void loadInboxRef.current();
        return;
      }
      if (frame.type === 'channel.read') {
        // Hard Invariant #2: ignore peer channel.read when refreshing caller's own inbox
        if (Number(frame.readerId) === player.id) {
          void loadInboxRef.current();
        }
        return;
      }
      if (frame.type === 'channel.updated' || frame.type === 'channel.invite') {
        void loadSocialStateRef.current();
        void loadInboxRef.current();
        return;
      }
      if (frame.type === 'friend.updated') {
        void loadSocialStateRef.current();
        return;
      }

      if (frame.type === 'message.ack' && frame.clientMsgId) {
        const ackClientId = String(frame.clientMsgId);
        const ackId = Number(frame.messageId || frame.id || 0);
        setE2eeMessages((prev) =>
          prev.map((m) =>
            m.clientMsgId === ackClientId
              ? {
                  ...m,
                  id: ackId > 0 ? ackId : m.id,
                  pending: false,
                  deliveryStatus: 'sent',
                }
              : m
          )
        );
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

          const cur = activeTargetRef.current;
          if (cur?.kind === 'dm' && cur.mode === 'e2ee' && cur.peerId === peerId) {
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
        void loadInboxRef.current();
      } else if (frame.type === 'conversation.read') {
        const readerId = Number(frame.readerId);
        const lastReadId = Number(frame.lastReadId);
        const cur = activeTargetRef.current;
        if (cur?.kind === 'dm' && cur.mode === 'e2ee' && cur.peerId === readerId && lastReadId > 0) {
          setPeerLastReadId((prev) => Math.max(prev, lastReadId));
        }
        if (readerId === player.id) {
          void loadInboxRef.current();
        }
      } else if (frame.type === 'typing') {
        const senderId = Number(frame.senderId);
        const cur = activeTargetRef.current;
        if (cur?.kind === 'dm' && cur.mode === 'e2ee' && cur.peerId === senderId) {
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
      } else if (frame.type === 'error') {
        if (frame.clientMsgId) {
          const failedClientId = String(frame.clientMsgId);
          setE2eeMessages((prev) =>
            prev.map((m) =>
              m.clientMsgId === failedClientId
                ? { ...m, pending: false, deliveryStatus: 'failed' }
                : m
            )
          );
        }
        if (frame.detail) {
          setThreadError(String(frame.detail));
        }
      }
    });
  }, [player.id, vaultStatus, decryptEnvelope, sendWsFrame]);

  // 6. E2EE Message Operations
  const handleLoadOlderE2EE = async () => {
    if (
      !activeTarget ||
      activeTarget.kind !== 'dm' ||
      activeTarget.mode !== 'e2ee' ||
      !hasMoreE2EE ||
      !nextBeforeE2EE ||
      loadingOlderE2EE
    ) {
      return;
    }
    setLoadingOlderE2EE(true);
    try {
      const page = await fetchConversationMessages(activeTarget.peerId, {
        beforeId: nextBeforeE2EE,
        limit: 50,
      });
      const pKeys = peerKeysCacheRef.current[activeTarget.peerId] ?? [];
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

  const sendE2EEPlaintext = async (
    body: string,
    replyId: number | null,
    existingClientMsgId?: string
  ) => {
    if (
      !body ||
      !activeTarget ||
      activeTarget.kind !== 'dm' ||
      activeTarget.mode !== 'e2ee' ||
      !serverActiveKey ||
      !peerActiveKey ||
      sendingE2EE
    ) {
      return;
    }

    const myLocal = localKeysRef.current.get(serverActiveKey.keyVersion);
    if (!myLocal) {
      setThreadError('Local E2EE private key is locked.');
      return;
    }

    const clientMsgId = existingClientMsgId || generateClientMsgId();
    setSendingE2EE(true);
    setThreadError(null);

    // Optimistic append / retry update
    setE2eeMessages((prev) => {
      const exists = prev.some((m) => m.clientMsgId === clientMsgId);
      if (exists) {
        return prev.map((m) =>
          m.clientMsgId === clientMsgId
            ? { ...m, pending: true, deliveryStatus: 'sending' }
            : m
        );
      }
      return [
        ...prev,
        {
          id: 0,
          clientMsgId,
          conversationId: 0,
          senderId: player.id,
          receiverId: activeTarget.peerId,
          senderKeyVersion: serverActiveKey.keyVersion,
          receiverKeyVersion: peerActiveKey.keyVersion,
          replyToId: replyId,
          createdAt: new Date().toISOString(),
          plaintext: body,
          pending: true,
          deliveryStatus: 'sending',
        },
      ];
    });
    if (!existingClientMsgId) {
      setDraftText('');
      setE2eeReplyTo(null);
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 20);
    }

    try {
      const enc = await encryptDirectMessage({
        plaintext: body,
        senderId: player.id,
        receiverId: activeTarget.peerId,
        senderKeyVersion: serverActiveKey.keyVersion,
        receiverKeyVersion: peerActiveKey.keyVersion,
        myPrivateKey: myLocal.privateKey,
        peerPublicKeyJwk: peerActiveKey.publicKeyJwk,
        clientMsgId,
      });

      const sent = sendWsFrame({
        type: 'message.send',
        clientMsgId: enc.clientMsgId,
        receiverId: activeTarget.peerId,
        ciphertext: enc.ciphertext,
        iv: enc.iv,
        senderKeyVersion: enc.senderKeyVersion,
        receiverKeyVersion: enc.receiverKeyVersion,
        replyToId: replyId,
      });
      if (!sent) {
        setThreadError('Encrypted uplink is reconnecting — click Retry once connected.');
        setE2eeMessages((prev) =>
          prev.map((m) =>
            m.clientMsgId === clientMsgId
              ? { ...m, pending: false, deliveryStatus: 'failed' }
              : m
          )
        );
      }
    } catch (err) {
      setThreadError(err instanceof Error ? err.message : 'Encryption failed.');
      setE2eeMessages((prev) =>
        prev.map((m) =>
          m.clientMsgId === clientMsgId
            ? { ...m, pending: false, deliveryStatus: 'failed' }
            : m
        )
      );
    } finally {
      setSendingE2EE(false);
    }
  };

  const handleSendE2EE = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draftText.trim();
    if (!body) return;
    await sendE2EEPlaintext(body, e2eeReplyTo?.id ?? null);
  };

  // Hard Invariant #3: E2EE Edit MUST reuse original clientMsgId so canonical AAD stays intact
  const handleEditE2EEMessage = async (msg: DecryptedChatMessage, newPlaintext: string) => {
    if (
      !activeTarget ||
      activeTarget.kind !== 'dm' ||
      activeTarget.mode !== 'e2ee' ||
      !serverActiveKey ||
      !peerActiveKey
    ) {
      return;
    }
    const myLocal = localKeysRef.current.get(serverActiveKey.keyVersion);
    if (!myLocal) throw new Error('Vault locked');
    const enc = await encryptDirectMessage({
      plaintext: newPlaintext,
      senderId: player.id,
      receiverId: activeTarget.peerId,
      senderKeyVersion: serverActiveKey.keyVersion,
      receiverKeyVersion: peerActiveKey.keyVersion,
      myPrivateKey: myLocal.privateKey,
      peerPublicKeyJwk: peerActiveKey.publicKeyJwk,
      clientMsgId: msg.clientMsgId,
    });
    await editE2EEMessage(activeTarget.peerId, msg.id, {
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

  // 7. Derived Active Channel & Header Metadata
  const resolvedChannel: CommsChannelSummary | null = useMemo(() => {
    if (!activeTarget) return null;
    if (activeTarget.kind === 'party') {
      if (activeParty && activeParty.id === activeTarget.channelId) return activeParty;
      return activeParty;
    }
    if (activeTarget.kind === 'group') {
      return groups.find((g) => g.id === activeTarget.channelId) ?? null;
    }
    return (
      standardDMs.find(
        (c) =>
          (activeTarget.channelId && c.id === activeTarget.channelId) ||
          c.peerPlayerId === activeTarget.peerId
      ) ??
      ephemeralDmChannels[activeTarget.peerId] ??
      null
    );
  }, [activeTarget, activeParty, groups, standardDMs, ephemeralDmChannels]);

  const activePeerInfo: CachedPeerInfo | null = useMemo(() => {
    if (!activeTarget || activeTarget.kind !== 'dm') return null;
    const cached = peerInfoById[activeTarget.peerId];
    const friend = friendsOverview.friends.find((f) => f.playerId === activeTarget.peerId);
    const e2eeRow = e2eeInbox.find((c) => c.peerPlayerId === activeTarget.peerId);
    return {
      playerId: activeTarget.peerId,
      username:
        cached?.username ||
        friend?.username ||
        resolvedChannel?.peerUsername ||
        e2eeRow?.peerUsername ||
        `Commander #${activeTarget.peerId}`,
      rankTitle:
        cached?.rankTitle ||
        friend?.rankTitle ||
        resolvedChannel?.peerRankTitle ||
        e2eeRow?.peerRankTitle,
      presenceStatus:
        friend?.presenceStatus || resolvedChannel?.peerPresence || cached?.presenceStatus,
      customStatus: friend?.customStatus || cached?.customStatus,
    };
  }, [activeTarget, peerInfoById, friendsOverview.friends, resolvedChannel, e2eeInbox]);

  const activeHeaderTitle = useMemo(() => {
    if (!activeTarget) return '';
    if (activeTarget.kind === 'dm') return activePeerInfo?.username ?? 'Commander';
    if (activeTarget.kind === 'party') return resolvedChannel?.name ?? 'Battle Party';
    return resolvedChannel?.name ?? 'Group Channel';
  }, [activeTarget, activePeerInfo, resolvedChannel]);

  const activeHeaderSubtitle = useMemo(() => {
    if (!activeTarget) return '';
    if (activeTarget.kind === 'dm') {
      const live = presenceMap[activeTarget.peerId];
      const state = live?.effectiveState ?? activePeerInfo?.presenceStatus ?? 'offline';
      const custom = (live?.customStatus ?? activePeerInfo?.customStatus ?? '').trim();
      const base = formatPresenceLabel(state);
      return custom ? `${base} · ${custom}` : base;
    }
    if (activeTarget.kind === 'party') {
      const members = resolvedChannel?.members ?? [];
      const ready = members.filter((m) => m.isReady).length;
      const total = resolvedChannel?.memberCount ?? members.length;
      return `${ready}/${total} Ready · Battle Party`;
    }
    return `${resolvedChannel?.memberCount ?? 0} members`;
  }, [activeTarget, presenceMap, activePeerInfo, resolvedChannel]);

  // Header Lobby Invite Picker
  const openHeaderLobbyPicker = () => {
    setHeaderInviteOpen(true);
    setLoadingHeaderRooms(true);
    fetchSPARooms()
      .then((res) => setHeaderRooms(res))
      .catch(() => setHeaderRooms([]))
      .finally(() => setLoadingHeaderRooms(false));
  };

  const sendHeaderLobbyInvite = async (
    roomId: string,
    modeName?: string,
    mapName?: string
  ) => {
    if (!activeTarget || sendingHeaderInvite) return;
    const cleanRoomId = roomId.trim();
    if (!cleanRoomId) return;

    setSendingHeaderInvite(true);
    setHeaderInviteOpen(false);
    setThreadError(null);
    try {
      let channelIdToSend: number | undefined;
      if (activeTarget.kind === 'party' || activeTarget.kind === 'group') {
        channelIdToSend = activeTarget.channelId;
      } else {
        const ch = resolvedChannel ?? (await ensureStandardDMChannel(activeTarget.peerId));
        channelIdToSend = ch?.id;
        if (activeTarget.mode === 'e2ee' && ch) {
          setDmMode(activeTarget.peerId, 'standard');
        }
      }
      if (!channelIdToSend) {
        setThreadError('Unable to resolve channel for lobby invite.');
        return;
      }
      const clientMsgId = generateClientMsgId();
      const body = `Join my Arena lobby (${cleanRoomId})!`;
      const metadata = { roomId: cleanRoomId, modeName, mapName };
      const sentViaWs = sendWsFrame({
        type: 'channel.message.send',
        channelId: channelIdToSend,
        clientMsgId,
        msgType: 'lobby_invite',
        body,
        metadata,
      });
      if (!sentViaWs) {
        await sendChannelMessageHttp(channelIdToSend, {
          clientMsgId,
          msgType: 'lobby_invite',
          body,
          metadata,
        });
      }
      void loadInboxRef.current();
    } catch (e) {
      setThreadError(e instanceof Error ? e.message : 'Failed to send lobby invite.');
    } finally {
      setSendingHeaderInvite(false);
    }
  };

  const handleSwitchDmMode = useCallback(
    async (mode: 'standard' | 'e2ee') => {
      if (!activeTarget || activeTarget.kind !== 'dm') return;
      if (mode === 'standard') {
        const existing =
          standardDMs.find((c) => c.peerPlayerId === activeTarget.peerId) ??
          ephemeralDmChannels[activeTarget.peerId];
        const ch = existing ?? (await ensureStandardDMChannel(activeTarget.peerId));
        setActiveTarget({
          kind: 'dm',
          peerId: activeTarget.peerId,
          mode: 'standard',
          channelId: ch?.id,
        });
      } else {
        setDmMode(activeTarget.peerId, 'e2ee');
      }
    },
    [activeTarget, standardDMs, ephemeralDmChannels, ensureStandardDMChannel, setActiveTarget, setDmMode]
  );

  const handleChannelMutatedStable = useCallback(() => {
    void loadInboxRef.current();
    void loadSocialStateRef.current();
  }, []);

  const handleSocialMutatedStable = useCallback(() => {
    void loadSocialStateRef.current();
  }, []);

  const handleChannelLeftStable = useCallback(() => {
    setActiveTarget(null);
    void loadSocialStateRef.current();
    void loadInboxRef.current();
  }, [setActiveTarget]);

  const lastReadOwnE2EEId = useMemo(() => {
    if (peerLastReadId <= 0) return 0;
    for (let i = e2eeMessages.length - 1; i >= 0; i--) {
      const m = e2eeMessages[i];
      if (m.senderId === player.id && m.id > 0 && m.id <= peerLastReadId) {
        return m.id;
      }
    }
    return 0;
  }, [e2eeMessages, player.id, peerLastReadId]);

  const e2eeMsgById = useMemo(() => {
    const map = new Map<number, DecryptedChatMessage>();
    for (const m of e2eeMessages) {
      if (m.id > 0) map.set(m.id, m);
    }
    return map;
  }, [e2eeMessages]);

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

  const liveDmPresence =
    activeTarget?.kind === 'dm'
      ? presenceMap[activeTarget.peerId]?.effectiveState ?? activePeerInfo?.presenceStatus
      : undefined;

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[#05070d]">
      {!drawerMode && <MenuSpaceBackdrop accentTint="cyan" />}

      {/* Standalone Full-Page Header Bar (hidden inside FleetCommsModal) */}
      {!drawerMode && (
        <SecondaryWorkbenchBar
          accent="cyan"
          left={
            <>
              <ChamferButton type="button" variant="ghost" size="xs" onClick={onExit}>
                <ArrowLeft className="size-3.5" />
                <span>{exitLabel}</span>
              </ChamferButton>
              <div className="flex items-center gap-2 min-w-0">
                <MessageSquare className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                  Fleet Comms
                </span>
              </div>
            </>
          }
          right={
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
              <span>{wsConnected ? 'Live' : 'Sync'}</span>
            </Badge>
          }
        />
      )}

      {/* 3-Pane Tactical Workspace */}
      <div className="relative z-10 flex-1 min-h-0 flex overflow-hidden">
        {/* PANE 1: Left Inbox & Directory Rail (310px) */}
        <CommsInboxRail
          friendsOverview={friendsOverview}
          pendingInvites={pendingInvites}
          activeParty={activeParty}
          standardDMs={standardDMs}
          e2eeInbox={e2eeInbox}
          e2eePreviews={e2eePreviews}
          groups={groups}
          vaultReady={vaultStatus === 'ready'}
          onOpenE2EESetup={() => setVaultModalOpen(true)}
          onSelectPeerDM={(peer) => void handleSelectPeerDM(peer)}
          onSelectChannel={handleSelectChannel}
          onRefreshSocial={() => {
            void loadSocialState();
            void loadInbox();
          }}
          onPartyCreated={(party) => {
            setActiveParty(party);
            setActiveTarget({ kind: 'party', channelId: party.id });
            void loadSocialState();
          }}
          onGroupCreated={(group) => {
            setGroups((prev) => [group, ...prev.filter((g) => g.id !== group.id)]);
            setActiveTarget({ kind: 'group', channelId: group.id });
            void loadInbox();
          }}
        />

        {/* PANE 2: Center Thread Pane (flex-1) */}
        <section className="flex-1 min-w-0 flex flex-col bg-[rgba(4,7,14,0.82)] overflow-hidden">
          {!activeTarget ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3 text-slate-400">
              <div className="size-12 rounded-full border border-cyan-500/35 bg-cyan-950/25 flex items-center justify-center text-[var(--spa-cyan)]">
                <MessageSquare className="size-5" />
              </div>
              <div className="font-display text-sm uppercase tracking-[0.14em] text-slate-200">
                Fleet Comms Ready
              </div>
              <p className="text-xs font-mono max-w-sm text-slate-500 leading-relaxed">
                Select a conversation on the left, click an active friend, or press{' '}
                <span className="text-cyan-300">Ctrl+K</span> to message any commander over
                Standard TLS or opt-in E2EE.
              </p>
            </div>
          ) : (
            <>
              {/* Unified 56px Thread Header */}
              <header className="shrink-0 h-14 px-3.5 border-b border-[var(--spa-border-dim)] bg-[rgba(7,12,22,0.94)] flex items-center justify-between gap-2">
                {/* Left Identity */}
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative size-9 rounded-full bg-slate-900 border border-slate-700/90 flex items-center justify-center font-display text-xs font-bold text-cyan-100 shrink-0">
                    {activeTarget.kind === 'party' ? (
                      <Users className="size-4 text-amber-300" />
                    ) : activeTarget.kind === 'group' ? (
                      <Hash className="size-4 text-cyan-300" />
                    ) : (
                      <span>{(activeHeaderTitle || '?').slice(0, 1).toUpperCase()}</span>
                    )}
                    {activeTarget.kind === 'dm' && (
                      <PresenceDot
                        state={liveDmPresence}
                        size="sm"
                        className="absolute -bottom-0.5 -right-0.5 ring-2 ring-[#070c16]"
                      />
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-display text-sm font-bold uppercase tracking-wider text-slate-100 truncate">
                        {activeHeaderTitle}
                      </span>
                      {activeTarget.kind === 'dm' && activeTarget.mode === 'e2ee' && (
                        <Badge
                          variant="outline"
                          className="h-4 px-1.5 rounded-none font-mono text-[9px] border-emerald-500/50 text-emerald-300 gap-0.5 shrink-0"
                        >
                          <Lock className="size-2.5" />
                          E2EE
                        </Badge>
                      )}
                    </div>
                    <div className="font-mono text-[10px] text-slate-400 truncate">
                      {activeHeaderSubtitle}
                    </div>
                  </div>
                </div>

                {/* Right Thread Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {/* DM Mode Switch (DMs only) */}
                  {activeTarget.kind === 'dm' && (
                    <div className="inline-flex items-center p-0.5 bg-slate-950 border border-slate-800 spa-chamfer-sm">
                      <button
                        type="button"
                        onClick={() => void handleSwitchDmMode('standard')}
                        className={cn(
                          'px-2 py-1 font-mono text-[10px] uppercase cursor-pointer spa-snap',
                          activeTarget.mode === 'standard'
                            ? 'bg-[rgba(0,229,255,0.18)] text-cyan-200 font-bold'
                            : 'text-slate-400 hover:text-slate-200'
                        )}
                      >
                        Standard
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleSwitchDmMode('e2ee')}
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-1 font-mono text-[10px] uppercase cursor-pointer spa-snap',
                          activeTarget.mode === 'e2ee'
                            ? 'bg-[rgba(16,185,129,0.2)] text-emerald-200 font-bold'
                            : 'text-slate-400 hover:text-slate-200'
                        )}
                      >
                        <Lock className="size-2.5" />
                        <span>E2EE</span>
                      </button>
                    </div>
                  )}

                  {/* Invite to Lobby Popover */}
                  <Popover open={headerInviteOpen} onOpenChange={setHeaderInviteOpen}>
                    <PopoverTrigger
                      onClick={openHeaderLobbyPicker}
                      title="Invite to Arena Lobby"
                      className="inline-flex items-center justify-center size-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-amber-400/70 text-amber-300 spa-snap cursor-pointer"
                    >
                      <Rocket className="size-3.5" />
                    </PopoverTrigger>
                    <PopoverContent
                      align="end"
                      className="w-72 p-3 gap-2.5 border border-amber-500/40"
                    >
                      <div className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
                        Invite to Arena Lobby
                      </div>
                      {loadingHeaderRooms ? (
                        <div className="text-[11px] font-mono text-slate-400 py-2">
                          Scanning open lobbies...
                        </div>
                      ) : headerRooms.length > 0 ? (
                        <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                          {headerRooms.map((rm) => (
                            <button
                              key={rm.roomId}
                              type="button"
                              onClick={() =>
                                void sendHeaderLobbyInvite(
                                  rm.roomId,
                                  rm.matchMode?.toUpperCase() || 'PVP',
                                  rm.hostUsername ? `Host: ${rm.hostUsername}` : undefined
                                )
                              }
                              className="text-left px-2 py-1.5 spa-chamfer-sm border border-slate-800 hover:border-amber-400/60 bg-slate-950/80 cursor-pointer"
                            >
                              <div className="text-xs font-mono font-bold text-amber-200">
                                Room {rm.roomId} ({rm.humanCount}/
                                {rm.humanCount + rm.aiCount + rm.openSlots})
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 truncate">
                                {rm.matchMode?.toUpperCase() || 'PVP'} ·{' '}
                                {rm.hostUsername || 'Open Lobby'}
                              </div>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[11px] font-mono text-slate-500">
                          No active public rooms found. Enter a Room ID below:
                        </div>
                      )}

                      <div className="flex items-center gap-1.5 pt-1 border-t border-slate-800">
                        <Input
                          value={headerManualRoomId}
                          onChange={(e) => setHeaderManualRoomId(e.target.value)}
                          placeholder="Room ID..."
                          className="h-7 text-xs font-mono bg-slate-950 border-slate-700"
                        />
                        <ChamferButton
                          type="button"
                          variant="primary"
                          size="xs"
                          disabled={!headerManualRoomId.trim() || sendingHeaderInvite}
                          onClick={() => {
                            const rid = headerManualRoomId.trim();
                            setHeaderManualRoomId('');
                            void sendHeaderLobbyInvite(rid);
                          }}
                        >
                          Send
                        </ChamferButton>
                      </div>
                    </PopoverContent>
                  </Popover>

                  {/* Pop Out to Lobby Dock */}
                  {drawerMode && (
                    <button
                      type="button"
                      onClick={() => {
                        const dockTarget: CommsThreadTarget =
                          activeTarget.kind === 'dm' && resolvedChannel
                            ? { ...activeTarget, channelId: resolvedChannel.id }
                            : activeTarget;
                        popOutToDock(dockTarget, activeHeaderTitle);
                      }}
                      title="Pop Out to Lobby Dock"
                      aria-label="Pop Out to Lobby Dock"
                      className="inline-flex items-center justify-center size-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-cyan)] text-slate-300 hover:text-cyan-200 spa-snap cursor-pointer"
                    >
                      <PictureInPicture2 className="size-3.5" />
                    </button>
                  )}

                  {/* Toggle Context Inspector */}
                  <button
                    type="button"
                    onClick={toggleInspector}
                    title={inspectorOpen ? 'Hide Inspector' : 'Show Inspector'}
                    aria-pressed={inspectorOpen}
                    className={cn(
                      'inline-flex items-center justify-center size-8 spa-chamfer-sm border spa-snap cursor-pointer',
                      inspectorOpen
                        ? 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-cyan)] text-cyan-200'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-slate-300 hover:border-[var(--spa-border-cyan)] hover:text-cyan-200'
                    )}
                  >
                    <Info className="size-3.5" />
                  </button>
                </div>
              </header>

              {/* Thread Body */}
              {activeTarget.kind === 'dm' && activeTarget.mode === 'e2ee' ? (
                vaultStatus !== 'ready' ? (
                  /* Inline Centered E2EE PIN Unlock / Setup Card */
                  <div className="flex-1 flex flex-col items-center justify-center p-4 gap-3 overflow-y-auto">
                    {renderVaultCard(false)}
                    <ChamferButton
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => void handleSwitchDmMode('standard')}
                    >
                      <Shield className="size-3 text-cyan-400" />
                      <span>Use Standard TLS DM with {activeHeaderTitle} instead</span>
                    </ChamferButton>
                  </div>
                ) : (
                  /* Unlocked E2EE Thread */
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                    {!peerActiveKey && !loadingE2EE && (
                      <div className="shrink-0 px-3.5 py-2 border-b border-amber-500/35 bg-amber-950/25 flex items-center justify-between gap-2 text-[11px] font-mono text-amber-200">
                        <span className="flex items-center gap-1.5 truncate">
                          <ShieldAlert className="size-3.5 shrink-0 text-amber-400" />
                          <span className="truncate">
                            {activeHeaderTitle} has not opted into E2EE yet — switch to Standard TLS to chat now.
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleSwitchDmMode('standard')}
                          className="shrink-0 px-2 py-0.5 rounded border border-cyan-500/50 bg-cyan-950/40 text-cyan-200 hover:bg-cyan-900/50 text-[10px] cursor-pointer"
                        >
                          Switch to Standard
                        </button>
                      </div>
                    )}

                    <ScrollArea className="flex-1 min-h-0 px-4 py-3">
                      <div className="flex flex-col max-w-4xl mx-auto">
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

                        {!loadingE2EE && e2eeMessages.length === 0 && (
                          <div className="py-8 text-center font-mono text-xs text-slate-500">
                            End-to-end encrypted channel ready. Messages are encrypted client-side.
                          </div>
                        )}

                        {e2eeMessages.map((m, idx) => {
                          const mine = m.senderId === player.id;
                          const replied = m.replyToId ? e2eeMsgById.get(m.replyToId) : undefined;
                          const { clusterPosition, showTimeDivider, isClusterStart } =
                            computeMessageLayout(e2eeMessages, idx);
                          const peerReadAnchor =
                            mine && m.id > 0 && m.id === lastReadOwnE2EEId
                              ? [{ playerId: activeTarget.peerId, username: activeHeaderTitle }]
                              : undefined;

                          return (
                            <React.Fragment key={m.id || m.clientMsgId}>
                              {showTimeDivider && (
                                <div className="self-center my-3 px-2.5 py-0.5 rounded-full bg-slate-900/70 border border-slate-800/80 font-mono text-[9px] uppercase tracking-wider text-slate-500 select-none">
                                  {formatMessageDividerLabel(m.createdAt)}
                                </div>
                              )}
                              <div
                                className={
                                  idx === 0 || showTimeDivider
                                    ? 'flex flex-col'
                                    : isClusterStart
                                      ? 'mt-3 flex flex-col'
                                      : 'mt-0.5 flex flex-col'
                                }
                              >
                                <CommsMessageBubble
                                  id={m.id}
                                  mine={mine}
                                  senderName={mine ? player.username : activeHeaderTitle}
                                  clusterPosition={clusterPosition}
                                  isEncrypted
                                  body={m.plaintext}
                                  createdAt={m.createdAt}
                                  editedAt={m.editedAt}
                                  deletedAt={m.deletedAt}
                                  decryptionError={m.decryptionError}
                                  pending={m.pending}
                                  deliveryStatus={m.deliveryStatus}
                                  replyPreview={
                                    replied?.deletedAt ? '(deleted message)' : replied?.plaintext
                                  }
                                  replySenderName={
                                    replied
                                      ? replied.senderId === player.id
                                        ? 'You'
                                        : activeHeaderTitle
                                      : undefined
                                  }
                                  reactions={m.reactions}
                                  readByPeers={peerReadAnchor}
                                  onReply={() => setE2eeReplyTo(m)}
                                  onReact={(emoji) => {
                                    void toggleMessageReaction('e2ee_dm', m.id, emoji).catch((e) =>
                                      setThreadError(
                                        e instanceof Error ? e.message : 'Reaction failed'
                                      )
                                    );
                                  }}
                                  onEdit={async (newText) => {
                                    await handleEditE2EEMessage(m, newText);
                                  }}
                                  onDelete={async () => {
                                    await deleteE2EEMessage(activeTarget.peerId, m.id);
                                  }}
                                  onRetry={
                                    m.deliveryStatus === 'failed'
                                      ? () =>
                                          void sendE2EEPlaintext(
                                            m.plaintext,
                                            m.replyToId ?? null,
                                            m.clientMsgId
                                          )
                                      : undefined
                                  }
                                />
                              </div>
                            </React.Fragment>
                          );
                        })}

                        <CommsTypingBubble
                          names={peerTyping ? [activeHeaderTitle] : []}
                          encrypted
                        />
                        <div ref={bottomRef} />
                      </div>
                    </ScrollArea>

                    {threadError && (
                      <div className="mx-4 mb-2 px-3 py-1.5 rounded border border-rose-500/45 bg-rose-950/40 font-mono text-xs text-rose-200 flex items-center justify-between">
                        <span>{threadError}</span>
                        <button
                          type="button"
                          onClick={() => setThreadError(null)}
                          className="cursor-pointer"
                        >
                          <X className="size-3" />
                        </button>
                      </div>
                    )}

                    {e2eeReplyTo && (
                      <div className="mx-3 mt-1 px-2.5 py-1.5 bg-slate-900/90 border-l-2 border-emerald-400 flex items-center justify-between gap-2 text-[11px] font-mono text-slate-300">
                        <div className="min-w-0 truncate">
                          <span className="text-emerald-300 mr-1">
                            Replying to{' '}
                            {e2eeReplyTo.senderId === player.id ? 'yourself' : activeHeaderTitle}:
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
                            receiverId: activeTarget.peerId,
                            isTyping: e.target.value.trim().length > 0,
                          });
                        }}
                        placeholder={
                          peerActiveKey
                            ? `Send E2EE secret message to ${activeHeaderTitle}...`
                            : `${activeHeaderTitle} hasn't opted into E2EE — switch to Standard above.`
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
                  </div>
                )
              ) : resolvedChannel ? (
                /* Standard DM, Party, or Group Thread */
                <CommsChannelThread
                  playerId={player.id}
                  channel={resolvedChannel}
                  hideHeader
                  onChannelMutated={handleChannelMutatedStable}
                  onJoinArenaRoom={onJoinArenaRoom}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center p-6 font-mono text-xs text-slate-400">
                  Linking channel telemetry...
                </div>
              )}
            </>
          )}
        </section>

        {/* PANE 3: Right Context Inspector (272px, collapsible) */}
        {inspectorOpen && activeTarget && (
          <CommsContextInspector
            playerId={player.id}
            target={activeTarget}
            peerInfo={activePeerInfo}
            channel={resolvedChannel}
            friendsOverview={friendsOverview}
            canVerifySafetyNumber={Boolean(
              activeTarget.kind === 'dm' &&
                vaultStatus === 'ready' &&
                serverActiveKey &&
                peerActiveKey
            )}
            onSwitchDmMode={(mode) => void handleSwitchDmMode(mode)}
            onOpenSafetyNumber={() => void handleOpenSafetyNumber()}
            onChannelMutated={handleChannelMutatedStable}
            onSocialMutated={handleSocialMutatedStable}
            onChannelLeft={handleChannelLeftStable}
          />
        )}
      </div>

      {/* On-Demand Opt-In E2EE Vault Dialog */}
      <Dialog open={vaultModalOpen} onOpenChange={setVaultModalOpen}>
        <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
          <DialogHeader className="sr-only">
            <DialogTitle>E2EE Key Vault</DialogTitle>
            <DialogDescription>
              Opt in to or unlock your End-to-End Encrypted DM Vault.
            </DialogDescription>
          </DialogHeader>
          {vaultStatus === 'ready' ? (
            <TacticalFrame
              variant="bulkhead"
              chamfer="lg"
              accent="emerald"
              contentClassName="p-5 gap-3"
            >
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
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="emerald"
            contentClassName="p-5 gap-4"
          >
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-emerald-300 flex items-center gap-1.5">
                <ShieldCheck className="size-3.5" />
                <span>Out-of-Band MITM Verification</span>
              </DialogDescription>
              <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
                Safety Number with {activeHeaderTitle}
              </DialogTitle>
            </DialogHeader>

            <p className="text-xs font-mono text-slate-400 leading-relaxed">
              Compare these 12 verification blocks with <strong>{activeHeaderTitle}</strong>. If
              they match identically, your ECDH P-256 public keys have not been substituted.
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
