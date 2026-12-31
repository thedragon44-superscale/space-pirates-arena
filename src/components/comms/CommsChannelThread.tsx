// src/components/comms/CommsChannelThread.tsx
// Reusable real-time chat thread for Standard (TLS) DMs, Party Chat, and Group Chats.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  Bell,
  BellOff,
  Lock,
  Rocket,
  Send,
  Shield,
  UserPlus,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton } from '@/components/ui/tactical';
import { generateClientMsgId } from '../../services/e2eeClient';
import { type SPARoomSummary, fetchSPARooms } from '../../services/spaService';
import type { MessageReactionSummary } from '../../services/commsService';
import {
  type CommsChannelMessage,
  type CommsChannelSummary,
  blockPlayer,
  deleteChannelMessage,
  editChannelMessage,
  fetchChannelMessages,
  markChannelReadHttp,
  sendChannelMessageHttp,
  sendFriendRequest,
  setChannelMuted,
  subscribeCommsWsEvents,
  toggleMessageReaction,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import {
  CommsMessageBubble,
  CommsTypingBubble,
  type MessageDeliveryStatus,
  computeMessageLayout,
  formatMessageDividerLabel,
} from './CommsMessageBubble';
import { PresenceDot, formatPresenceLabel } from './CommsPresenceControls';

type ThreadChannelMessage = CommsChannelMessage & {
  deliveryStatus?: MessageDeliveryStatus;
};

function useDocumentVisible(): boolean {
  const [visible, setVisible] = useState<boolean>(() =>
    typeof document === 'undefined' ? true : document.visibilityState === 'visible'
  );
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibilityChange = () => {
      setVisible(document.visibilityState === 'visible');
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, []);
  return visible;
}

export interface CommsChannelThreadProps {
  playerId: number;
  channel: CommsChannelSummary;
  hideHeader?: boolean;
  compactMode?: boolean;
  isVisible?: boolean;
  onChannelMutated?: () => void;
  onSwitchToE2EE?: (peer: { playerId: number; username: string; rankTitle?: string }) => void;
  onJoinArenaRoom?: (roomId: string) => void;
  headerActions?: React.ReactNode;
}

export const CommsChannelThread: React.FC<CommsChannelThreadProps> = ({
  playerId,
  channel,
  hideHeader = false,
  compactMode = false,
  isVisible = true,
  onChannelMutated,
  onSwitchToE2EE,
  onJoinArenaRoom,
  headerActions,
}) => {
  const sendWsFrame = useCommsRealtimeStore((s) => s.sendFrame);
  const reconnectNonce = useCommsRealtimeStore((s) => s.reconnectNonce);
  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);

  const [messages, setMessages] = useState<ThreadChannelMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [nextBeforeId, setNextBeforeId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [peerLastReadId, setPeerLastReadId] = useState(channel.peerLastReadId ?? 0);
  const [isMuted, setIsMuted] = useState(channel.myIsMuted);

  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<CommsChannelMessage | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [typingUsers, setTypingUsers] = useState<Record<number, string>>({});

  // Arena Lobby Invite Picker
  const [lobbyPopoverOpen, setLobbyPopoverOpen] = useState(false);
  const [rooms, setRooms] = useState<SPARoomSummary[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [manualRoomId, setManualRoomId] = useState('');

  const documentVisible = useDocumentVisible();
  const effectiveVisible = isVisible && documentVisible;

  const onChannelMutatedRef = useRef(onChannelMutated);
  onChannelMutatedRef.current = onChannelMutated;
  const effectiveVisibleRef = useRef(effectiveVisible);
  effectiveVisibleRef.current = effectiveVisible;
  const prevVisibleRef = useRef(effectiveVisible);
  const lastSeenIdRef = useRef<number>(0);
  const lastMarkedReadIdRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());
  const lastTypingSentAtRef = useRef<number>(0);
  const isLocalTypingRef = useRef<boolean>(false);
  const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLocalTyping = useCallback(
    (targetChannelId: number) => {
      if (typingIdleTimerRef.current) {
        clearTimeout(typingIdleTimerRef.current);
        typingIdleTimerRef.current = null;
      }
      if (isLocalTypingRef.current) {
        isLocalTypingRef.current = false;
        lastTypingSentAtRef.current = 0;
        sendWsFrame({ type: 'channel.typing', channelId: targetChannelId, isTyping: false });
      }
    },
    [sendWsFrame]
  );

  useEffect(() => {
    const cid = channel.id;
    return () => {
      clearLocalTyping(cid);
    };
  }, [channel.id, clearLocalTyping]);

  useEffect(() => {
    setIsMuted(channel.myIsMuted);
  }, [channel.id, channel.myIsMuted]);

  // Initial load strictly on channel.id change (never re-fires on parent re-renders)
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setMessages([]);
    setReplyTo(null);
    setTypingUsers({});
    lastSeenIdRef.current = 0;
    lastMarkedReadIdRef.current = 0;

    fetchChannelMessages(channel.id, { limit: 50 })
      .then((page) => {
        if (!active) return;
        setMessages(page.messages);
        setHasMore(Boolean(page.hasMore));
        setNextBeforeId(page.nextBeforeId ?? null);
        setPeerLastReadId(page.peerLastReadId ?? 0);
        lastMarkedReadIdRef.current = page.myLastReadId ?? 0;
        if (page.messages.length > 0) {
          const latestId = page.messages[page.messages.length - 1].id;
          lastSeenIdRef.current = latestId;
          if (effectiveVisibleRef.current && latestId > (page.myLastReadId ?? 0)) {
            lastMarkedReadIdRef.current = latestId;
            void markChannelReadHttp(channel.id, latestId)
              .then(() => onChannelMutatedRef.current?.())
              .catch(() => {});
          }
        }
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'auto' }), 30);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : 'Failed to load messages.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [channel.id]);

  // Mark latest message read when thread transitions from hidden -> visible (gated on document visibility)
  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = effectiveVisible;
    if (!effectiveVisible || wasVisible) return;
    const latestId = lastSeenIdRef.current;
    if (latestId > 0 && latestId > lastMarkedReadIdRef.current) {
      lastMarkedReadIdRef.current = latestId;
      const sent = sendWsFrame({
        type: 'channel.read',
        channelId: channel.id,
        upToMessageId: latestId,
      });
      if (!sent) {
        void markChannelReadHttp(channel.id, latestId)
          .then(() => onChannelMutatedRef.current?.())
          .catch(() => {});
      }
    }
  }, [effectiveVisible, channel.id, sendWsFrame]);

  // Reconnect gap backfill
  useEffect(() => {
    if (reconnectNonce === 0 || lastSeenIdRef.current <= 0) return;
    void fetchChannelMessages(channel.id, { afterId: lastSeenIdRef.current, limit: 100 })
      .then((page) => {
        if (page.messages.length === 0) return;
        const latestId = Math.max(
          lastSeenIdRef.current,
          page.messages[page.messages.length - 1].id
        );
        lastSeenIdRef.current = latestId;
        setMessages((prev) => {
          const byKey = new Map<string | number, CommsChannelMessage>();
          for (const m of prev) byKey.set(m.id || m.clientMsgId, m);
          for (const m of page.messages) byKey.set(m.id || m.clientMsgId, m);
          return Array.from(byKey.values()).sort((a, b) => a.id - b.id);
        });
        if (effectiveVisibleRef.current && latestId > lastMarkedReadIdRef.current) {
          lastMarkedReadIdRef.current = latestId;
          const sent = sendWsFrame({
            type: 'channel.read',
            channelId: channel.id,
            upToMessageId: latestId,
          });
          if (!sent) {
            void markChannelReadHttp(channel.id, latestId)
              .then(() => onChannelMutatedRef.current?.())
              .catch(() => {});
          }
        }
      })
      .catch(() => {});
  }, [reconnectNonce, channel.id, sendWsFrame]);

  // Real-time WS event listener
  useEffect(() => {
    const timersMap = typingTimersRef.current;
    const unsub = subscribeCommsWsEvents((frame) => {
      if (frame.type === 'channel.message.ack' && frame.clientMsgId) {
        const ackClientId = String(frame.clientMsgId);
        const ackId = Number(frame.messageId || frame.id || 0);
        setMessages((prev) =>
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

      if (frame.type === 'channel.message.new' && frame.message) {
        const msg = frame.message as CommsChannelMessage;
        if (msg.channelId !== channel.id) return;
        lastSeenIdRef.current = Math.max(lastSeenIdRef.current, msg.id);
        setMessages((prev) => {
          const filtered = prev.filter(
            (m) => m.id !== msg.id && m.clientMsgId !== msg.clientMsgId
          );
          const nextMsg: ThreadChannelMessage = { ...msg, pending: false, deliveryStatus: 'sent' };
          return [...filtered, nextMsg].sort((a, b) => (a.id || 9e15) - (b.id || 9e15));
        });
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
        if (msg.senderId !== playerId && effectiveVisibleRef.current) {
          lastMarkedReadIdRef.current = Math.max(lastMarkedReadIdRef.current, msg.id);
          sendWsFrame({ type: 'channel.read', channelId: channel.id, upToMessageId: msg.id });
        }
        onChannelMutatedRef.current?.();
      } else if (frame.type === 'error' && frame.clientMsgId) {
        const failedClientId = String(frame.clientMsgId);
        setMessages((prev) =>
          prev.map((m) =>
            m.clientMsgId === failedClientId
              ? { ...m, pending: false, deliveryStatus: 'failed' }
              : m
          )
        );
      } else if (
        (frame.type === 'channel.message.edited' || frame.type === 'channel.message.deleted') &&
        frame.message
      ) {
        const updated = frame.message as CommsChannelMessage;
        if (updated.channelId !== channel.id) return;
        setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        onChannelMutatedRef.current?.();
      } else if (frame.type === 'channel.read') {
        if (Number(frame.channelId) !== channel.id) return;
        const readerId = Number(frame.readerId);
        const lastRead = Number(frame.lastReadId);
        if (readerId !== playerId && lastRead > 0) {
          setPeerLastReadId((prev) => Math.max(prev, lastRead));
        }
      } else if (frame.type === 'channel.typing') {
        if (Number(frame.channelId) !== channel.id) return;
        const sid = Number(frame.senderId);
        const sname = String(frame.senderUsername || 'Commander');
        if (sid === playerId) return;
        const prevTimer = timersMap.get(sid);
        if (prevTimer) clearTimeout(prevTimer);
        if (frame.isTyping) {
          setTypingUsers((prev) => ({ ...prev, [sid]: sname }));
          timersMap.set(
            sid,
            setTimeout(() => {
              setTypingUsers((prev) => {
                const next = { ...prev };
                delete next[sid];
                return next;
              });
              timersMap.delete(sid);
            }, 3500)
          );
        } else {
          setTypingUsers((prev) => {
            const next = { ...prev };
            delete next[sid];
            return next;
          });
        }
      } else if (
        frame.type === 'reaction.updated' &&
        frame.scope === 'channel' &&
        Number(frame.targetId) === channel.id
      ) {
        const msgId = Number(frame.messageId);
        const raw = (frame.reactions as MessageReactionSummary[] | undefined) ?? [];
        // Recompute meReacted for local viewer
        const normalized = raw.map((r) => ({
          ...r,
          meReacted: Array.isArray(r.playerIds) && r.playerIds.includes(playerId),
        }));
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, reactions: normalized } : m))
        );
      }
    });

    return () => {
      unsub();
      timersMap.forEach((t) => clearTimeout(t));
      timersMap.clear();
    };
  }, [channel.id, playerId, sendWsFrame]);

  const handleLoadOlder = async () => {
    if (!hasMore || !nextBeforeId || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await fetchChannelMessages(channel.id, { beforeId: nextBeforeId, limit: 50 });
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id || m.clientMsgId));
        return [...page.messages.filter((m) => !seen.has(m.id || m.clientMsgId)), ...prev];
      });
      setHasMore(Boolean(page.hasMore));
      setNextBeforeId(page.nextBeforeId ?? null);
    } finally {
      setLoadingOlder(false);
    }
  };

  const dispatchMessage = useCallback(
    async (
      body: string,
      msgType: 'text' | 'lobby_invite' = 'text',
      metadata?: Record<string, unknown>,
      existingClientMsgId?: string,
      overrideReplyToId?: number | null
    ) => {
      const trimmed = body.trim();
      if (!trimmed || sending) return;
      setSending(true);
      setError(null);
      const clientMsgId = existingClientMsgId || generateClientMsgId();
      const replyId = overrideReplyToId !== undefined ? overrideReplyToId : (replyTo?.id ?? null);

      // Optimistic bubble (update in-place on retry, append on new send)
      setMessages((prev) => {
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
            channelId: channel.id,
            senderId: playerId,
            msgType,
            body: trimmed,
            metadata: metadata ?? null,
            replyToId: replyId,
            replyPreview: replyTo?.body,
            replySenderName: replyTo?.senderUsername,
            createdAt: new Date().toISOString(),
            pending: true,
            deliveryStatus: 'sending',
          },
        ];
      });
      if (!existingClientMsgId) {
        setReplyTo(null);
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 20);
      }

      try {
        const sentViaWs = sendWsFrame({
          type: 'channel.message.send',
          channelId: channel.id,
          clientMsgId,
          msgType,
          body: trimmed,
          metadata,
          replyToId: replyId,
        });
        if (!sentViaWs) {
          const saved = await sendChannelMessageHttp(channel.id, {
            clientMsgId,
            msgType,
            body: trimmed,
            metadata,
            replyToId: replyId,
          });
          setMessages((prev) => {
            const filtered = prev.filter(
              (m) => m.id !== saved.id && m.clientMsgId !== saved.clientMsgId
            );
            const savedMsg: ThreadChannelMessage = {
              ...saved,
              pending: false,
              deliveryStatus: 'sent',
            };
            return [...filtered, savedMsg].sort((a, b) => (a.id || 9e15) - (b.id || 9e15));
          });
          onChannelMutatedRef.current?.();
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to send message.');
        setMessages((prev) =>
          prev.map((m) =>
            m.clientMsgId === clientMsgId
              ? { ...m, pending: false, deliveryStatus: 'failed' }
              : m
          )
        );
      } finally {
        setSending(false);
      }
    },
    [channel.id, playerId, replyTo, sending, sendWsFrame]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft;
    setDraft('');
    clearLocalTyping(channel.id);
    await dispatchMessage(text, 'text');
  };

  const openLobbyInvitePicker = () => {
    setLobbyPopoverOpen(true);
    setLoadingRooms(true);
    fetchSPARooms()
      .then((list) => setRooms(list))
      .catch(() => setRooms([]))
      .finally(() => setLoadingRooms(false));
  };

  const lastReadOwnMsgId = useMemo(() => {
    if (peerLastReadId <= 0) return 0;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.senderId === playerId && m.id > 0 && m.id <= peerLastReadId) {
        return m.id;
      }
    }
    return 0;
  }, [messages, playerId, peerLastReadId]);

  const peerLivePresence =
    channel.peerPlayerId && presenceMap[channel.peerPlayerId]
      ? presenceMap[channel.peerPlayerId].effectiveState
      : channel.peerPresence;
  const peerLiveCustom =
    channel.peerPlayerId && presenceMap[channel.peerPlayerId]
      ? presenceMap[channel.peerPlayerId].customStatus
      : channel.peerCustomStatus;

  const typingList = Object.values(typingUsers);

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-[var(--spa-bg-obsidian)]">
      {/* Header */}
      {!hideHeader && (
        <div className="shrink-0 px-4 py-2.5 spa-comms-rail-divider bg-[var(--spa-bg-deck)] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex items-center gap-2.5">
            {channel.kind === 'dm' && <PresenceDot state={peerLivePresence} size="md" />}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-sm font-bold uppercase tracking-wider text-slate-100 truncate">
                  {channel.kind === 'dm' ? channel.peerUsername || channel.name : channel.name}
                </span>
                {channel.kind === 'dm' && (
                  <Badge variant="outline" className="text-[9px] font-mono border-cyan-500/40 text-cyan-300">
                    <Shield className="size-2.5 mr-0.5" />
                    TLS
                  </Badge>
                )}
                {channel.kind !== 'dm' && (
                  <Badge variant="outline" className="text-[9px] font-mono border-slate-700 text-slate-300">
                    {channel.memberCount} members
                  </Badge>
                )}
              </div>
              <div className="text-[10px] font-mono text-slate-400 truncate">
                {channel.kind === 'dm'
                  ? `${formatPresenceLabel(peerLivePresence)}${peerLiveCustom ? ` · ${peerLiveCustom}` : ''}`
                  : channel.kind === 'party'
                    ? 'Live Squad Channel · TLS-Encrypted'
                    : 'Group Channel · TLS-Encrypted'}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {channel.kind === 'dm' && channel.peerPlayerId && onSwitchToE2EE && (
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={() =>
                  onSwitchToE2EE({
                    playerId: channel.peerPlayerId!,
                    username: channel.peerUsername || channel.name,
                    rankTitle: channel.peerRankTitle,
                  })
                }
                title="Switch to Opt-In End-to-End Encrypted Secret Channel"
              >
                <Lock className="size-3 text-emerald-400" />
                <span>E2EE Mode</span>
              </ChamferButton>
            )}
            {channel.kind === 'dm' && channel.peerPlayerId && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    void sendFriendRequest(channel.peerPlayerId!)
                      .then(() => setError(null))
                      .catch((e) => setError(e instanceof Error ? e.message : 'Request failed'))
                  }
                  className="p-1.5 text-slate-400 hover:text-cyan-300 cursor-pointer"
                  title="Send Friend Request"
                >
                  <UserPlus className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void blockPlayer(channel.peerPlayerId!)
                      .then(() => onChannelMutated?.())
                      .catch((e) => setError(e instanceof Error ? e.message : 'Block failed'))
                  }
                  className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                  title="Block Commander"
                >
                  <Ban className="size-3.5" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                const next = !isMuted;
                setIsMuted(next);
                void setChannelMuted(channel.id, next)
                  .then(() => onChannelMutated?.())
                  .catch(() => setIsMuted(!next));
              }}
              className="p-1.5 text-slate-400 hover:text-amber-300 cursor-pointer"
              title={isMuted ? 'Unmute Channel' : 'Mute Channel Notifications'}
            >
              {isMuted ? <BellOff className="size-3.5 text-amber-400" /> : <Bell className="size-3.5" />}
            </button>
            {headerActions}
          </div>
        </div>
      )}

      {/* Messages Scroll Area */}
      <ScrollArea className={compactMode ? 'flex-1 min-h-0 px-2.5 py-2' : 'flex-1 min-h-0 px-4 py-3'}>
        <div className={compactMode ? 'flex flex-col' : 'flex flex-col max-w-4xl mx-auto'}>
          {hasMore && (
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

          {loading && (
            <div className="py-8 text-center font-mono text-xs text-slate-400">
              Loading channel transmission log...
            </div>
          )}

          {!loading && messages.length === 0 && (
            <div className="py-8 text-center font-mono text-xs text-slate-500">
              No messages yet. Say hello or drop an Arena Lobby invite below!
            </div>
          )}

          {messages.map((m, idx) => {
            const { clusterPosition, showTimeDivider, isClusterStart } = computeMessageLayout(
              messages,
              idx
            );
            const peerReadAnchor =
              channel.kind === 'dm' && m.id > 0 && m.id === lastReadOwnMsgId
                ? [
                    {
                      playerId: channel.peerPlayerId,
                      username: channel.peerUsername || channel.name,
                    },
                  ]
                : undefined;

            return (
              <React.Fragment key={m.id || m.clientMsgId}>
                {showTimeDivider && (
                  <div className="self-center my-3 px-2.5 py-0.5 spa-comms-chip text-[9px] uppercase tracking-[0.14em] text-[var(--spa-text-muted)] select-none">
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
                    mine={m.senderId === playerId}
                    senderName={m.senderUsername || (channel.kind === 'dm' ? channel.peerUsername : undefined)}
                    showSenderName={channel.kind !== 'dm'}
                    showPeerAvatar={!compactMode && channel.kind !== 'dm'}
                    clusterPosition={clusterPosition}
                    msgType={m.msgType}
                    body={m.body}
                    metadata={m.metadata}
                    createdAt={m.createdAt}
                    editedAt={m.editedAt}
                    deletedAt={m.deletedAt}
                    pending={m.pending}
                    deliveryStatus={m.deliveryStatus}
                    replyPreview={m.replyPreview}
                    replySenderName={m.replySenderName}
                    reactions={m.reactions}
                    readByPeers={peerReadAnchor}
                    onReply={() => setReplyTo(m)}
                    onReact={(emoji) => {
                      void toggleMessageReaction('channel', m.id, emoji).catch((e) =>
                        setError(e instanceof Error ? e.message : 'Reaction failed')
                      );
                    }}
                    onEdit={async (newText) => {
                      await editChannelMessage(channel.id, m.id, newText);
                    }}
                    onDelete={async () => {
                      await deleteChannelMessage(channel.id, m.id);
                    }}
                    onRetry={
                      m.deliveryStatus === 'failed'
                        ? () =>
                            void dispatchMessage(
                              m.body,
                              m.msgType === 'lobby_invite' ? 'lobby_invite' : 'text',
                              (m.metadata as Record<string, unknown> | undefined) ?? undefined,
                              m.clientMsgId,
                              m.replyToId ?? null
                            )
                        : undefined
                    }
                    onJoinRoom={onJoinArenaRoom}
                  />
                </div>
              </React.Fragment>
            );
          })}

          <CommsTypingBubble names={typingList} />
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {error && (
        <div className="mx-3 mb-2 px-3 py-1.5 spa-surface-well spa-comms-signal-danger border border-[var(--spa-border-danger)] font-mono text-xs text-rose-200 flex items-center justify-between">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="size-3" />
          </button>
        </div>
      )}

      {/* Reply Quote Bar */}
      {replyTo && (
        <div className="mx-3 mt-1 px-2.5 py-1.5 spa-surface-well spa-comms-signal-cyan flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--spa-text-primary)]">
          <div className="min-w-0 truncate">
            <span className="text-[var(--spa-cyan-hot)] mr-1">
              Replying to {replyTo.senderUsername || 'message'}:
            </span>
            <span className="text-[var(--spa-text-secondary)]">{replyTo.body}</span>
          </div>
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer shrink-0"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className={
          compactMode
            ? 'shrink-0 p-2 border-t border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex items-center gap-1.5'
            : 'shrink-0 p-2.5 border-t border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] flex items-center gap-2'
        }
      >
        {/* Arena Lobby Invite Popover */}
        <Popover open={lobbyPopoverOpen} onOpenChange={setLobbyPopoverOpen}>
          <PopoverTrigger
            onClick={openLobbyInvitePicker}
            className={
              compactMode
                ? 'inline-flex items-center justify-center size-8 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-amber)] hover:bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] spa-snap cursor-pointer shrink-0'
                : 'inline-flex items-center justify-center size-9 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-amber)] hover:bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] spa-snap cursor-pointer shrink-0'
            }
            title="Send Arena Lobby Invite"
          >
            <Rocket className={compactMode ? 'size-3.5' : 'size-4'} />
          </PopoverTrigger>
          <PopoverContent
            side="top"
            align="start"
            className="w-72 p-0 overflow-hidden spa-surface-bulkhead border border-[var(--spa-border-amber)]"
          >
            <div className="px-3 py-2 spa-hazard-hatch border-b border-[var(--spa-border-amber)] bg-[var(--spa-bg-deck)] flex items-center justify-between">
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)]">
                Send Arena Room Invite
              </span>
              <span className="spa-comms-chip px-1.5 py-0.5 text-[9px] text-[var(--spa-amber-hot)] border-[var(--spa-border-amber)]">
                {rooms.length} OPEN
              </span>
            </div>
            <div className="p-2.5 flex flex-col gap-2">
              {loadingRooms ? (
                <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] py-2">
                  Scanning open lobbies...
                </div>
              ) : rooms.length > 0 ? (
                <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
                  {rooms.map((rm) => (
                    <button
                      key={rm.roomId}
                      type="button"
                      onClick={() => {
                        setLobbyPopoverOpen(false);
                        void dispatchMessage(
                          `Join my Arena lobby (${rm.roomId})!`,
                          'lobby_invite',
                          {
                            roomId: rm.roomId,
                            modeName: rm.matchMode?.toUpperCase() || 'PVP',
                            mapName: rm.hostUsername ? `Host: ${rm.hostUsername}` : undefined,
                          }
                        );
                      }}
                      className="text-left px-2.5 py-1.5 spa-comms-row spa-surface-well border border-[var(--spa-border-dim)] hover:border-[var(--spa-border-amber)] hover:bg-[var(--spa-amber-dim)] cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-mono font-bold text-[var(--spa-amber-hot)]">
                        <span className="truncate">Room {rm.roomId}</span>
                        <span className="spa-tabular text-[10px] text-[var(--spa-text-secondary)] shrink-0">
                          {rm.humanCount}/{rm.humanCount + rm.aiCount + rm.openSlots}
                        </span>
                      </div>
                      <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
                        {rm.matchMode?.toUpperCase() || 'PVP'} · {rm.hostUsername || 'Open Lobby'}
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] font-mono text-[var(--spa-text-muted)]">
                  No active public rooms found. Enter a Room ID below:
                </div>
              )}

              <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--spa-border-dim)]">
                <Input
                  value={manualRoomId}
                  onChange={(e) => setManualRoomId(e.target.value)}
                  placeholder="Room ID..."
                  className="h-7 text-xs font-mono spa-input-skin-sm text-[#f4f5f0]"
                />
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="xs"
                  disabled={!manualRoomId.trim()}
                  onClick={() => {
                    const rid = manualRoomId.trim();
                    setManualRoomId('');
                    setLobbyPopoverOpen(false);
                    void dispatchMessage(`Join Arena Room ${rid}!`, 'lobby_invite', { roomId: rid });
                  }}
                >
                  Send
                </ChamferButton>
              </div>
            </div>
          </PopoverContent>
        </Popover>

        <Input
          value={draft}
          disabled={sending}
          onChange={(e) => {
            const val = e.target.value;
            setDraft(val);
            if (val.trim().length === 0) {
              clearLocalTyping(channel.id);
              return;
            }
            const now = Date.now();
            if (!isLocalTypingRef.current || now - lastTypingSentAtRef.current >= 2000) {
              sendWsFrame({
                type: 'channel.typing',
                channelId: channel.id,
                isTyping: true,
              });
              lastTypingSentAtRef.current = now;
              isLocalTypingRef.current = true;
            }
            if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);
            const targetCid = channel.id;
            typingIdleTimerRef.current = setTimeout(() => {
              typingIdleTimerRef.current = null;
              if (isLocalTypingRef.current) {
                isLocalTypingRef.current = false;
                lastTypingSentAtRef.current = 0;
                sendWsFrame({ type: 'channel.typing', channelId: targetCid, isTyping: false });
              }
            }, 2500);
          }}
          placeholder={
            compactMode
              ? 'Message...'
              : channel.kind === 'dm'
                ? `Message ${channel.peerUsername || channel.name} (TLS-encrypted)...`
                : `Message #${channel.name}...`
          }
          className={
            compactMode
              ? 'h-8 text-xs font-mono spa-input-skin-sm text-[#f4f5f0]'
              : 'h-9 text-xs font-mono spa-input-skin-sm text-[#f4f5f0]'
          }
        />
        <ChamferButton
          type="submit"
          variant="primary"
          size={compactMode ? 'xs' : 'sm'}
          disabled={!draft.trim() || sending}
        >
          <Send className="size-3.5" />
          {!compactMode && <span>Send</span>}
        </ChamferButton>
      </form>
    </div>
  );
};
