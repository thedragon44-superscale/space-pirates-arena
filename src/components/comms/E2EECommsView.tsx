// src/components/comms/E2EECommsView.tsx
// 3-Pane Fleet Comms Tactical Workspace:
//   - Pane 1 (Left Rail, 310px): CommsInboxRail (Presence, Active Strip, Party Pin, Requests, Deduplicated Inbox, Directory)
//   - Pane 2 (Center, flex-1): Unified 56px Header + Standard/Party/Group Thread or Opt-In E2EE Secret Thread
//   - Pane 3 (Right, 272px collapsible): CommsContextInspector (DM Intel / Party Squad Roster / Group Roster)
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Lock, MessageSquare, Radio, Shield, Users, Wifi, WifiOff, X } from 'lucide-react';
import { ChamferButton, SecondaryWorkbenchBar } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { getApiBaseUrl } from '../../config';
import { useSubmodeTag } from '../../config/shellStore';
import {
  type E2EEInboxConversation,
  type E2EEPublicKeyView,
  fetchCommsInbox,
  fetchPeerE2EEKeys,
  fetchPublicKeysBatch,
} from '../../services/commsService';
import {
  type CommsChannelInvite,
  type CommsChannelSummary,
  type FriendsOverviewResponse,
  fetchFriendsOverview,
  fetchMyChannels,
  fetchMyParty,
  fetchPendingInvites,
  openDirectChannel,
  sendChannelMessageHttp,
  subscribeCommsWsEvents,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import { computeSafetyNumber, generateClientMsgId } from '../../services/e2eeClient';
import type { PlayerSession } from '../../services/walletService';
import { type CommsThreadTarget, useCommsUiStore } from '../../stores/useCommsUiStore';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { CommsChannelThread } from './CommsChannelThread';
import { CommsContextInspector } from './CommsContextInspector';
import { CommsE2EEThread } from './CommsE2EEThread';
import { CommsInboxRail } from './CommsInboxRail';
import { formatPresenceLabel } from './CommsPresenceControls';
import { CommsThreadHeader } from './CommsThreadHeader';
import { CommsSafetyNumberDialog, CommsVaultModal } from './CommsVaultDialogs';
import { useE2EEVault } from './useE2EEVault';

export interface E2EECommsViewProps {
  player: PlayerSession;
  exitLabel?: string;
  onExit: () => void;
  /** When mounted inside FleetCommsModal, preserve underlying submode breadcrumb and omit full-page bar. */
  drawerMode?: boolean;
  /** Whether the comms view is currently visible to the user (gates read receipts). */
  isVisible?: boolean;
  /** Invoked when a player clicks "Join" on an Arena Lobby Invite card in chat. */
  onJoinArenaRoom?: (roomId: string) => void;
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
  isVisible = true,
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
  const activeRoom = useCommsUiStore((s) => s.activeRoom);

  // Ensure singleton realtime WS uplink is connected
  useEffect(() => {
    connectRealtime(player.id);
  }, [player.id, connectRealtime]);

  // Opt-In E2EE Key Vault controller (never blocks Standard TLS DMs, Friends, Party, or Groups)
  const vault = useE2EEVault(player.id, serverScope);
  const [vaultModalOpen, setVaultModalOpen] = useState(false);

  // Unified Social & Channel State
  const [friendsOverview, setFriendsOverview] = useState<FriendsOverviewResponse>({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
    blocked: [],
  });
  const [pendingInvites, setPendingInvites] = useState<CommsChannelInvite[]>([]);
  const [activeParty, setActiveParty] = useState<CommsChannelSummary | null>(null);
  const [partySynced, setPartySynced] = useState(false);
  const [standardDMs, setStandardDMs] = useState<CommsChannelSummary[]>([]);
  const [groups, setGroups] = useState<CommsChannelSummary[]>([]);
  const [groupsSynced, setGroupsSynced] = useState(false);
  const [e2eeInbox, setE2eeInbox] = useState<E2EEInboxConversation[]>([]);
  const [e2eePreviews, setE2eePreviews] = useState<Record<number, string>>({});
  const [peerKeysCache, setPeerKeysCache] = useState<Record<number, E2EEPublicKeyView[]>>({});
  const [peerInfoById, setPeerInfoById] = useState<Record<number, CachedPeerInfo>>({});
  const [ephemeralDmChannels, setEphemeralDmChannels] = useState<
    Record<number, CommsChannelSummary>
  >({});

  // Active DM peer key + workspace error + safety number modal
  const [peerActiveKey, setPeerActiveKey] = useState<E2EEPublicKeyView | null>(null);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [safetyModalOpen, setSafetyModalOpen] = useState(false);
  const [safetyBlocks, setSafetyBlocks] = useState<string[]>([]);

  // Refs for callback/effect stability (Hard Invariant #1)
  const activeTargetRef = useRef<CommsThreadTarget | null>(activeTarget);
  activeTargetRef.current = activeTarget;
  const peerKeysCacheRef = useRef(peerKeysCache);
  peerKeysCacheRef.current = peerKeysCache;

  // Load Social Graph, Party, Pending Invites, Channels, and E2EE Inbox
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
        fetchMyParty().then(
          (value) => ({ ok: true as const, value }),
          () => ({ ok: false as const, value: null })
        ),
      ]);
      setFriendsOverview(friendsRes);
      setPendingInvites(invitesRes);
      if (partyRes.ok) {
        setActiveParty(partyRes.value);
        setPartySynced(true);
      }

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
      const [stdChannels, groupRes, e2eeConvs] = await Promise.all([
        fetchMyChannels('dm').catch(() => [] as CommsChannelSummary[]),
        fetchMyChannels('group').then(
          (value) => ({ ok: true as const, value }),
          () => ({ ok: false as const, value: [] as CommsChannelSummary[] })
        ),
        fetchCommsInbox(50).catch(() => [] as E2EEInboxConversation[]),
      ]);
      setStandardDMs(stdChannels);
      if (groupRes.ok) {
        setGroups(groupRes.value);
        setGroupsSynced(true);
      }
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

  // Resync workspace inbox & social graph after WebSocket reconnect
  useEffect(() => {
    if (reconnectNonce > 0) {
      void loadSocialStateRef.current();
      void loadInboxRef.current();
    }
  }, [reconnectNonce]);

  // Decrypt E2EE inbox previews separately when vault/keys or inbox change
  useEffect(() => {
    if (vault.vaultStatus !== 'ready' || e2eeInbox.length === 0) return;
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
          const dec = await vault.decryptEnvelope(c.lastMessage, pKeys);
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
  }, [vault.vaultStatus, vault.localKeysNonce, vault.decryptEnvelope, e2eeInbox]);

  // Workspace-level realtime WS subscription (Hard Invariants #1, #2, #4)
  useEffect(() => {
    return subscribeCommsWsEvents((frame) => {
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
      // Hard Invariant #4: Keep E2EE inbox updates in E2EECommsView even while viewing Standard/Party/Group
      if (
        (frame.type === 'message.new' ||
          frame.type === 'message.edited' ||
          frame.type === 'message.deleted') &&
        frame.message
      ) {
        void loadInboxRef.current();
        return;
      }
      if (frame.type === 'conversation.read') {
        if (Number(frame.readerId) === player.id) {
          void loadInboxRef.current();
        }
      }
    });
  }, [player.id]);

  // Thread Selection & Standard/E2EE Resolution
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
      setWorkspaceError(e instanceof Error ? e.message : 'Failed to open direct message channel.');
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
      setWorkspaceError(null);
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
        setActiveTarget({
          kind: 'dm',
          peerId: peer.playerId,
          mode: 'e2ee',
          channelId: peer.channelId,
        });
      }
    },
    [standardDMs, ephemeralDmChannels, ensureStandardDMChannel, setActiveTarget]
  );

  const handleSelectChannel = useCallback(
    (kind: 'party' | 'group', channel: CommsChannelSummary) => {
      setWorkspaceError(null);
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

  // Quietly fetch peer active E2EE key on Standard DMs so Safety Number button works when available
  useEffect(() => {
    if (activeDmPeerId !== null && activeDmMode === 'standard' && vault.vaultStatus === 'ready') {
      let active = true;
      void fetchPeerE2EEKeys(activeDmPeerId)
        .then((res) => {
          if (!active) return;
          setPeerActiveKey(res.activeKey ?? null);
          setPeerKeysCache((prev) => ({ ...prev, [activeDmPeerId]: res.publicKeys ?? [] }));
        })
        .catch(() => {
          if (active) setPeerActiveKey(null);
        });
      return () => {
        active = false;
      };
    }
    if (activeDmPeerId === null) {
      setPeerActiveKey(null);
    }
  }, [activeDmPeerId, activeDmMode, vault.vaultStatus, vault.localKeysNonce]);

  const handleUpdatePeerKeys = useCallback(
    (peerId: number, activeKey: E2EEPublicKeyView | null, publicKeys: E2EEPublicKeyView[]) => {
      const cur = activeTargetRef.current;
      if (cur?.kind === 'dm' && cur.peerId === peerId) {
        setPeerActiveKey(activeKey);
      }
      if (publicKeys.length > 0) {
        setPeerKeysCache((prev) => ({ ...prev, [peerId]: publicKeys }));
      }
    },
    []
  );

  const handleOpenSafetyNumber = async () => {
    if (!vault.serverActiveKey || !peerActiveKey) return;
    try {
      const blocks = await computeSafetyNumber(
        vault.serverActiveKey.publicKeyJwk,
        peerActiveKey.publicKeyJwk
      );
      setSafetyBlocks(blocks);
      setSafetyModalOpen(true);
    } catch {
      setWorkspaceError('Failed to compute safety number.');
    }
  };

  // Clear stale activeTarget if active party disbands/kicks or active group disappears
  useEffect(() => {
    if (!activeTarget) return;
    if (activeTarget.kind === 'party' && partySynced) {
      if (!activeParty) {
        setActiveTarget(null);
      } else if (activeParty.id !== activeTarget.channelId) {
        setActiveTarget({ kind: 'party', channelId: activeParty.id });
      }
    } else if (activeTarget.kind === 'group' && groupsSynced) {
      if (!groups.some((g) => g.id === activeTarget.channelId)) {
        setActiveTarget(null);
      }
    }
  }, [activeTarget, activeParty, groups, partySynced, groupsSynced, setActiveTarget]);

  // Derived Active Channel & Header Metadata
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

  const sendLobbyInviteToChannel = useCallback(
    async (
      channelId: number,
      roomId: string,
      modeName?: string,
      mapName?: string
    ) => {
      const clientMsgId = generateClientMsgId();
      const body = roomId.startsWith('practice-')
        ? `Join my Practice room (${roomId})!`
        : `Join my Arena lobby (${roomId})!`;
      const metadata = { roomId, modeName, mapName };
      const sentViaWs = sendWsFrame({
        type: 'channel.message.send',
        channelId,
        clientMsgId,
        msgType: 'lobby_invite',
        body,
        metadata,
      });
      if (!sentViaWs) {
        await sendChannelMessageHttp(channelId, {
          clientMsgId,
          msgType: 'lobby_invite',
          body,
          metadata,
        });
      }
      void loadInboxRef.current();
    },
    [sendWsFrame]
  );

  const sendRoomInviteToPeer = useCallback(
    async (peerId: number) => {
      if (!activeRoom) return;
      setWorkspaceError(null);
      if (activeRoom.isHost && !activeRoom.roomOpen) {
        activeRoom.onSetRoomOpen?.(true);
      }
      const existing =
        standardDMs.find((c) => c.peerPlayerId === peerId) ?? ephemeralDmChannels[peerId];
      const ch = existing ?? (await ensureStandardDMChannel(peerId));
      if (!ch) {
        throw new Error('Unable to open direct message channel for room invite.');
      }
      try {
        await sendLobbyInviteToChannel(
          ch.id,
          activeRoom.roomId,
          activeRoom.modeName,
          activeRoom.mapName
        );
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'Failed to send room invite.';
        setWorkspaceError(msg);
        throw e;
      }
    },
    [
      activeRoom,
      standardDMs,
      ephemeralDmChannels,
      ensureStandardDMChannel,
      sendLobbyInviteToChannel,
    ]
  );

  const sendRoomInviteToParty = useCallback(async () => {
    if (!activeRoom || !activeParty) return;
    setWorkspaceError(null);
    if (activeRoom.isHost && !activeRoom.roomOpen) {
      activeRoom.onSetRoomOpen?.(true);
    }
    try {
      await sendLobbyInviteToChannel(
        activeParty.id,
        activeRoom.roomId,
        activeRoom.modeName,
        activeRoom.mapName
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Failed to invite party to room.';
      setWorkspaceError(msg);
      throw e;
    }
  }, [activeRoom, activeParty, sendLobbyInviteToChannel]);

  const sendHeaderLobbyInvite = async (
    roomId: string,
    modeName?: string,
    mapName?: string
  ) => {
    if (!activeTarget) return;
    setWorkspaceError(null);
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
        setWorkspaceError('Unable to resolve channel for lobby invite.');
        return;
      }
      await sendLobbyInviteToChannel(channelIdToSend, roomId, modeName, mapName);
    } catch (e) {
      setWorkspaceError(e instanceof Error ? e.message : 'Failed to send lobby invite.');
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
    [
      activeTarget,
      standardDMs,
      ephemeralDmChannels,
      ensureStandardDMChannel,
      setActiveTarget,
      setDmMode,
    ]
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

  const handleInboxRefreshStable = useCallback(() => {
    void loadInboxRef.current();
  }, []);

  const liveDmPresence =
    activeTarget?.kind === 'dm'
      ? presenceMap[activeTarget.peerId]?.effectiveState ?? activePeerInfo?.presenceStatus
      : undefined;

  const activeSignalAccent: 'cyan' | 'amber' | 'emerald' =
    activeTarget?.kind === 'party'
      ? 'amber'
      : activeTarget?.kind === 'dm' && activeTarget.mode === 'e2ee'
        ? 'emerald'
        : 'cyan';

  const activeStripClass =
    activeSignalAccent === 'amber'
      ? 'spa-comms-strip-amber'
      : activeSignalAccent === 'emerald'
        ? 'spa-comms-strip-emerald'
        : 'spa-comms-strip-cyan';

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[var(--spa-bg-obsidian)]">
      {!drawerMode && <MenuSpaceBackdrop accentTint="cyan" />}

      {/* Standalone Full-Page Header Bar (hidden inside FleetCommsModal) */}
      {!drawerMode && (
        <SecondaryWorkbenchBar
          accent={activeSignalAccent}
          left={
            <>
              <ChamferButton type="button" variant="ghost" size="xs" onClick={onExit}>
                <ArrowLeft className="size-3.5" />
                <span>{exitLabel}</span>
              </ChamferButton>
              <div className="flex items-center gap-2 min-w-0">
                <Radio
                  className={cn(
                    'size-3.5 shrink-0',
                    activeSignalAccent === 'amber'
                      ? 'text-[var(--spa-amber)]'
                      : activeSignalAccent === 'emerald'
                        ? 'text-[var(--spa-emerald)]'
                        : 'text-[var(--spa-cyan)]'
                  )}
                />
                <span className="font-display text-xs sm:text-sm font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)] truncate">
                  Fleet Comms
                </span>
                <span className="hidden sm:inline-flex spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase text-[var(--spa-text-secondary)]">
                  Ctrl+K
                </span>
              </div>
            </>
          }
          right={
            <div className="flex items-center gap-1.5">
              {activeTarget && (
                <span
                  className={cn(
                    'hidden sm:inline-flex spa-comms-chip h-6 px-2 text-[10px] uppercase',
                    activeSignalAccent === 'amber'
                      ? 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)]'
                      : activeSignalAccent === 'emerald'
                        ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                        : 'border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] bg-[var(--spa-cyan-dim)]'
                  )}
                >
                  {activeTarget.kind === 'party' ? (
                    <Users className="size-3" />
                  ) : activeTarget.kind === 'dm' && activeTarget.mode === 'e2ee' ? (
                    <Lock className="size-3" />
                  ) : (
                    <Shield className="size-3" />
                  )}
                  <span>
                    {activeTarget.kind === 'party'
                      ? 'Party'
                      : activeTarget.kind === 'group'
                        ? 'Group TLS'
                        : activeTarget.mode === 'e2ee'
                          ? 'E2EE'
                          : 'Std TLS'}
                  </span>
                </span>
              )}
              <span
                className={cn(
                  'inline-flex spa-comms-chip h-6 px-2 text-[10px] uppercase',
                  wsConnected
                    ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                    : 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)]'
                )}
              >
                {wsConnected ? <Wifi className="size-3" /> : <WifiOff className="size-3" />}
                <span>{wsConnected ? 'Live' : 'Sync'}</span>
              </span>
            </div>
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
          vaultReady={vault.vaultStatus === 'ready'}
          onOpenE2EESetup={() => {
            if (vault.vaultStatus === 'error') {
              void vault.initVault();
            }
            setVaultModalOpen(true);
          }}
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
          onInvitePeerToRoom={activeRoom ? sendRoomInviteToPeer : undefined}
          onInvitePartyToRoom={activeRoom && activeParty ? sendRoomInviteToParty : undefined}
        />

        {/* PANE 2: Center Thread Pane (flex-1) */}
        <section
          className={cn(
            'flex-1 min-w-0 flex flex-col bg-[var(--spa-bg-obsidian)] overflow-hidden',
            activeTarget && activeStripClass
          )}
        >
          {!activeTarget ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center">
              <div className="spa-surface-well spa-chamfer-md px-6 py-5 max-w-sm flex flex-col items-center gap-3 border border-[var(--spa-border-dim)]">
                <div className="size-11 spa-chamfer-sm border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] flex items-center justify-center text-[var(--spa-cyan)]">
                  <MessageSquare className="size-5" />
                </div>
                <div className="font-display text-xs font-bold uppercase tracking-[0.18em] text-[var(--spa-text-primary)]">
                  Fleet Comms Standby
                </div>
                <p className="text-[11px] font-mono text-[var(--spa-text-secondary)] leading-relaxed">
                  Select a channel from the left rail, ping a squadmate, or press{' '}
                  <span className="spa-comms-chip px-1 py-0.5 text-[10px] text-[var(--spa-cyan-hot)]">
                    Ctrl+K
                  </span>{' '}
                  to transmit over Standard TLS or opt-in E2EE.
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Unified 56px Thread Header */}
              <CommsThreadHeader
                activeTarget={activeTarget}
                title={activeHeaderTitle}
                subtitle={activeHeaderSubtitle}
                rankTitle={activeTarget.kind === 'dm' ? activePeerInfo?.rankTitle : undefined}
                liveDmPresence={liveDmPresence}
                wsConnected={wsConnected}
                drawerMode={drawerMode}
                inspectorOpen={inspectorOpen}
                onToggleInspector={toggleInspector}
                onSwitchDmMode={(mode) => void handleSwitchDmMode(mode)}
                onSendLobbyInvite={sendHeaderLobbyInvite}
                onPopOutToDock={() => {
                  const dockTarget: CommsThreadTarget =
                    activeTarget.kind === 'dm' && resolvedChannel
                      ? { ...activeTarget, channelId: resolvedChannel.id }
                      : activeTarget;
                  popOutToDock(dockTarget, activeHeaderTitle);
                }}
              />

              {workspaceError && (
                <div className="mx-3 mt-2 px-3 py-1.5 spa-surface-well spa-comms-signal-danger border border-[var(--spa-border-danger)] font-mono text-[11px] text-rose-200 flex items-center justify-between gap-2">
                  <span className="truncate">{workspaceError}</span>
                  <button
                    type="button"
                    onClick={() => setWorkspaceError(null)}
                    aria-label="Dismiss error"
                    className="text-rose-300 hover:text-rose-100 spa-snap cursor-pointer shrink-0"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              )}

              {/* Thread Body */}
              {activeTarget.kind === 'dm' && activeTarget.mode === 'e2ee' ? (
                <CommsE2EEThread
                  player={player}
                  peerId={activeTarget.peerId}
                  peerName={activeHeaderTitle}
                  vault={vault}
                  peerActiveKey={peerActiveKey}
                  peerKeysCacheRef={peerKeysCacheRef}
                  isVisible={isVisible}
                  onUpdatePeerKeys={handleUpdatePeerKeys}
                  onSwitchToStandard={() => void handleSwitchDmMode('standard')}
                  onInboxRefresh={handleInboxRefreshStable}
                />
              ) : resolvedChannel ? (
                /* Standard DM, Party, or Group Thread */
                <CommsChannelThread
                  playerId={player.id}
                  channel={resolvedChannel}
                  hideHeader
                  isVisible={isVisible}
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
                vault.vaultStatus === 'ready' &&
                vault.serverActiveKey &&
                peerActiveKey
            )}
            onSwitchDmMode={(mode) => void handleSwitchDmMode(mode)}
            onOpenSafetyNumber={() => void handleOpenSafetyNumber()}
            onChannelMutated={handleChannelMutatedStable}
            onSocialMutated={handleSocialMutatedStable}
            onChannelLeft={handleChannelLeftStable}
            onInvitePeerToRoom={activeRoom ? sendRoomInviteToPeer : undefined}
            onInvitePartyToRoom={activeRoom && activeParty ? sendRoomInviteToParty : undefined}
          />
        )}
      </div>

      {/* On-Demand Opt-In E2EE Vault Dialog */}
      <CommsVaultModal open={vaultModalOpen} onOpenChange={setVaultModalOpen} vault={vault} />

      {/* Safety Number Verification Dialog */}
      <CommsSafetyNumberDialog
        open={safetyModalOpen}
        onOpenChange={setSafetyModalOpen}
        peerName={activeHeaderTitle}
        safetyBlocks={safetyBlocks}
      />
    </div>
  );
};
