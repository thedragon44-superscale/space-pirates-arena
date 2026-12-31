// src/components/comms/CommsE2EEThread.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw, Send, Shield, ShieldAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  type E2EEEncryptedMessage,
  type E2EEPublicKeyView,
  type MessageReactionSummary,
  fetchConversationMessages,
  fetchPeerE2EEKeys,
  markConversationRead,
} from '../../services/commsService';
import {
  deleteE2EEMessage,
  editE2EEMessage,
  subscribeCommsWsEvents,
  toggleMessageReaction,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import { encryptDirectMessage, generateClientMsgId } from '../../services/e2eeClient';
import type { PlayerSession } from '../../services/walletService';
import {
  CommsMessageBubble,
  CommsTypingBubble,
  computeMessageLayout,
  formatMessageDividerLabel,
} from './CommsMessageBubble';
import { CommsVaultCard } from './CommsVaultDialogs';
import type { DecryptedChatMessage, E2EEVaultController } from './useE2EEVault';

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

export interface CommsE2EEThreadProps {
  player: PlayerSession;
  peerId: number;
  peerName: string;
  vault: E2EEVaultController;
  peerActiveKey: E2EEPublicKeyView | null;
  peerKeysCacheRef: React.MutableRefObject<Record<number, E2EEPublicKeyView[]>>;
  isVisible?: boolean;
  onUpdatePeerKeys: (
    peerId: number,
    activeKey: E2EEPublicKeyView | null,
    publicKeys: E2EEPublicKeyView[]
  ) => void;
  onSwitchToStandard: () => void;
  onInboxRefresh: () => void;
}

export const CommsE2EEThread: React.FC<CommsE2EEThreadProps> = ({
  player,
  peerId,
  peerName,
  vault,
  peerActiveKey,
  peerKeysCacheRef,
  isVisible = true,
  onUpdatePeerKeys,
  onSwitchToStandard,
  onInboxRefresh,
}) => {
  const reconnectNonce = useCommsRealtimeStore((s) => s.reconnectNonce);
  const sendWsFrame = useCommsRealtimeStore((s) => s.sendFrame);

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

  const documentVisible = useDocumentVisible();
  const effectiveVisible = isVisible && documentVisible;

  const peerIdRef = useRef(peerId);
  peerIdRef.current = peerId;
  const effectiveVisibleRef = useRef(effectiveVisible);
  effectiveVisibleRef.current = effectiveVisible;
  const prevVisibleRef = useRef(effectiveVisible);
  const onInboxRefreshRef = useRef(onInboxRefresh);
  onInboxRefreshRef.current = onInboxRefresh;
  const onUpdatePeerKeysRef = useRef(onUpdatePeerKeys);
  onUpdatePeerKeysRef.current = onUpdatePeerKeys;

  const e2eeLoadSeqRef = useRef<number>(0);
  const lastSeenE2EEMsgIdRef = useRef<number>(0);
  const lastMarkedReadIdRef = useRef<number>(0);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentAtRef = useRef<number>(0);
  const isLocalTypingRef = useRef<boolean>(false);
  const typingIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearLocalTyping = useCallback(
    (targetPeerId: number) => {
      if (typingIdleTimerRef.current) {
        clearTimeout(typingIdleTimerRef.current);
        typingIdleTimerRef.current = null;
      }
      if (isLocalTypingRef.current) {
        isLocalTypingRef.current = false;
        lastTypingSentAtRef.current = 0;
        sendWsFrame({ type: 'typing', receiverId: targetPeerId, isTyping: false });
      }
    },
    [sendWsFrame]
  );

  useEffect(() => {
    return () => {
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    };
  }, []);

  useEffect(() => {
    const pid = peerId;
    return () => {
      clearLocalTyping(pid);
    };
  }, [peerId, clearLocalTyping]);

  // Load E2EE thread whenever peerId changes or vault unlocks
  const loadE2EEThread = useCallback(
    async (targetPeerId: number) => {
      setThreadError(null);
      setPeerTyping(false);
      setE2eeReplyTo(null);

      if (vault.vaultStatus !== 'ready') {
        setE2eeMessages([]);
        onUpdatePeerKeysRef.current(targetPeerId, null, []);
        return;
      }

      const seq = ++e2eeLoadSeqRef.current;
      setLoadingE2EE(true);
      setE2eeMessages([]);
      lastSeenE2EEMsgIdRef.current = 0;
      lastMarkedReadIdRef.current = 0;

      try {
        const [peerKeysRes, page] = await Promise.all([
          fetchPeerE2EEKeys(targetPeerId),
          fetchConversationMessages(targetPeerId, { limit: 50 }),
        ]);
        if (e2eeLoadSeqRef.current !== seq) return;
        const pKeys = peerKeysRes.publicKeys ?? [];
        onUpdatePeerKeysRef.current(targetPeerId, peerKeysRes.activeKey ?? null, pKeys);

        const decrypted = await Promise.all(
          page.messages.map((m) => vault.decryptEnvelope(m, pKeys))
        );
        if (e2eeLoadSeqRef.current !== seq) return;
        setE2eeMessages(decrypted);
        setHasMoreE2EE(Boolean(page.hasMore));
        setNextBeforeE2EE(page.nextBeforeId ?? null);
        setPeerLastReadId(page.peerLastReadId ?? 0);
        lastMarkedReadIdRef.current = page.myLastReadId ?? 0;

        // Hard Invariant #2: Monotonic Read Receipts (visibility-gated)
        if (decrypted.length > 0) {
          const latestId = decrypted[decrypted.length - 1].id;
          lastSeenE2EEMsgIdRef.current = latestId;
          if (effectiveVisibleRef.current && latestId > (page.myLastReadId ?? 0)) {
            lastMarkedReadIdRef.current = latestId;
            void markConversationRead(targetPeerId, latestId)
              .then(() => onInboxRefreshRef.current())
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
    [vault.vaultStatus, vault.decryptEnvelope]
  );

  useEffect(() => {
    void loadE2EEThread(peerId);
  }, [peerId, vault.vaultStatus, vault.localKeysNonce, loadE2EEThread]);

  // Mark latest message read when thread transitions from hidden -> visible (gated on document visibility)
  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = effectiveVisible;
    if (!effectiveVisible || wasVisible || vault.vaultStatus !== 'ready') return;
    const latestId = lastSeenE2EEMsgIdRef.current;
    if (latestId > 0 && latestId > lastMarkedReadIdRef.current) {
      lastMarkedReadIdRef.current = latestId;
      const sent = sendWsFrame({ type: 'read', peerId, upToMessageId: latestId });
      if (!sent) {
        void markConversationRead(peerId, latestId)
          .then(() => onInboxRefreshRef.current())
          .catch(() => {});
      }
    }
  }, [effectiveVisible, peerId, vault.vaultStatus, sendWsFrame]);

  // Gap backfill on reconnect for active E2EE thread (refetches peer keys if rotated offline)
  useEffect(() => {
    if (reconnectNonce === 0 || vault.vaultStatus !== 'ready') return;
    const curPeerId = peerIdRef.current;
    if (lastSeenE2EEMsgIdRef.current <= 0) return;

    void fetchConversationMessages(curPeerId, {
      afterId: lastSeenE2EEMsgIdRef.current,
      limit: 100,
    })
      .then(async (page) => {
        if (peerIdRef.current !== curPeerId || page.messages.length === 0) return;
        let pKeys = peerKeysCacheRef.current[curPeerId] ?? [];
        let refetchedKeys = false;
        const missingPeerKeyVersion = page.messages.some((m) => {
          if (m.deletedAt) return false;
          const neededVer = m.senderId === player.id ? m.receiverKeyVersion : m.senderKeyVersion;
          return !pKeys.some((k) => k.keyVersion === neededVer);
        });
        if (missingPeerKeyVersion) {
          refetchedKeys = true;
          try {
            const fetched = await fetchPeerE2EEKeys(curPeerId);
            if (peerIdRef.current !== curPeerId) return;
            pKeys = fetched.publicKeys ?? [];
            onUpdatePeerKeysRef.current(curPeerId, fetched.activeKey ?? null, pKeys);
          } catch {
            // Proceed with cached keys
          }
        }

        let fresh = await Promise.all(page.messages.map((m) => vault.decryptEnvelope(m, pKeys)));
        if (peerIdRef.current !== curPeerId) return;

        if (!refetchedKeys && fresh.some((m) => m.decryptionError)) {
          try {
            const fetched = await fetchPeerE2EEKeys(curPeerId);
            if (peerIdRef.current !== curPeerId) return;
            pKeys = fetched.publicKeys ?? [];
            onUpdatePeerKeysRef.current(curPeerId, fetched.activeKey ?? null, pKeys);
            fresh = await Promise.all(page.messages.map((m) => vault.decryptEnvelope(m, pKeys)));
          } catch {
            // Keep existing decryption results
          }
        }
        if (fresh.length === 0 || peerIdRef.current !== curPeerId) return;
        const latestId = Math.max(
          lastSeenE2EEMsgIdRef.current,
          fresh[fresh.length - 1].id
        );
        lastSeenE2EEMsgIdRef.current = latestId;
        setE2eeMessages((prev) => {
          const byId = new Map<string | number, DecryptedChatMessage>();
          for (const m of prev) byId.set(m.id || m.clientMsgId, m);
          for (const m of fresh) byId.set(m.id || m.clientMsgId, m);
          return Array.from(byId.values()).sort((a, b) => a.id - b.id);
        });
        if (effectiveVisibleRef.current && latestId > lastMarkedReadIdRef.current) {
          lastMarkedReadIdRef.current = latestId;
          const sent = sendWsFrame({ type: 'read', peerId: curPeerId, upToMessageId: latestId });
          if (!sent) {
            void markConversationRead(curPeerId, latestId)
              .then(() => onInboxRefreshRef.current())
              .catch(() => {});
          }
        }
      })
      .catch(() => {});
  }, [reconnectNonce, player.id, vault.vaultStatus, vault.decryptEnvelope, peerKeysCacheRef, sendWsFrame]);

  // Active-thread WS events (background inbox updates stay in E2EECommsView.tsx per Invariant #4)
  useEffect(() => {
    if (vault.vaultStatus !== 'ready') return;
    return subscribeCommsWsEvents(async (frame) => {
      const curPeerId = peerIdRef.current;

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
        const msgPeerId = env.senderId === player.id ? env.receiverId : env.senderId;
        if (msgPeerId !== curPeerId) return;

        let pKeys = peerKeysCacheRef.current[msgPeerId];
        const neededVer =
          env.senderId === player.id ? env.receiverKeyVersion : env.senderKeyVersion;
        if (!pKeys || !pKeys.some((k) => k.keyVersion === neededVer)) {
          try {
            const fetched = await fetchPeerE2EEKeys(msgPeerId);
            pKeys = fetched.publicKeys ?? [];
            onUpdatePeerKeysRef.current(msgPeerId, fetched.activeKey ?? null, pKeys);
          } catch {
            pKeys = pKeys ?? [];
          }
        }
        const dec = await vault.decryptEnvelope(env, pKeys);
        if (peerIdRef.current !== curPeerId) return;

        if (frame.type === 'message.new') {
          lastSeenE2EEMsgIdRef.current = Math.max(lastSeenE2EEMsgIdRef.current, dec.id);
          setE2eeMessages((prev) => {
            const filtered = prev.filter(
              (m) => m.id !== dec.id && m.clientMsgId !== dec.clientMsgId
            );
            return [...filtered, dec].sort((a, b) => (a.id || 9e15) - (b.id || 9e15));
          });
          setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 30);
          if (env.receiverId === player.id && effectiveVisibleRef.current) {
            lastMarkedReadIdRef.current = Math.max(lastMarkedReadIdRef.current, dec.id);
            sendWsFrame({ type: 'read', peerId: msgPeerId, upToMessageId: dec.id });
          }
        } else {
          setE2eeMessages((prev) =>
            prev.map((m) => (m.id === dec.id ? { ...dec, reactions: m.reactions } : m))
          );
        }
        return;
      }

      if (frame.type === 'conversation.read') {
        const readerId = Number(frame.readerId);
        const lastReadId = Number(frame.lastReadId);
        if (readerId === curPeerId && lastReadId > 0) {
          setPeerLastReadId((prev) => Math.max(prev, lastReadId));
        }
        return;
      }

      if (frame.type === 'typing') {
        const senderId = Number(frame.senderId);
        if (senderId === curPeerId) {
          setPeerTyping(Boolean(frame.isTyping));
          if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
          if (frame.isTyping) {
            typingTimeoutRef.current = setTimeout(() => setPeerTyping(false), 3500);
          }
        }
        return;
      }

      if (frame.type === 'reaction.updated' && frame.scope === 'e2ee_dm') {
        const msgId = Number(frame.messageId);
        const raw = (frame.reactions as MessageReactionSummary[] | undefined) ?? [];
        const normalized = raw.map((r) => ({
          ...r,
          meReacted: Array.isArray(r.playerIds) && r.playerIds.includes(player.id),
        }));
        setE2eeMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, reactions: normalized } : m))
        );
        return;
      }

      if (frame.type === 'error') {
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
  }, [player.id, vault.vaultStatus, vault.decryptEnvelope, peerKeysCacheRef, sendWsFrame]);

  const handleLoadOlderE2EE = async () => {
    if (!hasMoreE2EE || !nextBeforeE2EE || loadingOlderE2EE) return;
    setLoadingOlderE2EE(true);
    try {
      const page = await fetchConversationMessages(peerId, {
        beforeId: nextBeforeE2EE,
        limit: 50,
      });
      const pKeys = peerKeysCacheRef.current[peerId] ?? [];
      const older = await Promise.all(page.messages.map((m) => vault.decryptEnvelope(m, pKeys)));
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
    if (!body || !vault.serverActiveKey || !peerActiveKey || sendingE2EE) return;

    const myLocal = vault.localKeysRef.current.get(vault.serverActiveKey.keyVersion);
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
          receiverId: peerId,
          senderKeyVersion: vault.serverActiveKey!.keyVersion,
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
        receiverId: peerId,
        senderKeyVersion: vault.serverActiveKey.keyVersion,
        receiverKeyVersion: peerActiveKey.keyVersion,
        myPrivateKey: myLocal.privateKey,
        peerPublicKeyJwk: peerActiveKey.publicKeyJwk,
        clientMsgId,
      });

      const sent = sendWsFrame({
        type: 'message.send',
        clientMsgId: enc.clientMsgId,
        receiverId: peerId,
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
    clearLocalTyping(peerId);
    await sendE2EEPlaintext(body, e2eeReplyTo?.id ?? null);
  };

  // Hard Invariant #3: E2EE Edit MUST reuse original clientMsgId so canonical AAD stays intact
  const handleEditE2EEMessage = async (msg: DecryptedChatMessage, newPlaintext: string) => {
    if (!vault.serverActiveKey || !peerActiveKey) return;
    const myLocal = vault.localKeysRef.current.get(vault.serverActiveKey.keyVersion);
    if (!myLocal) throw new Error('Vault locked');
    const enc = await encryptDirectMessage({
      plaintext: newPlaintext,
      senderId: player.id,
      receiverId: peerId,
      senderKeyVersion: vault.serverActiveKey.keyVersion,
      receiverKeyVersion: peerActiveKey.keyVersion,
      myPrivateKey: myLocal.privateKey,
      peerPublicKeyJwk: peerActiveKey.publicKeyJwk,
      clientMsgId: msg.clientMsgId,
    });
    await editE2EEMessage(peerId, msg.id, {
      ciphertext: enc.ciphertext,
      iv: enc.iv,
      senderKeyVersion: enc.senderKeyVersion,
      receiverKeyVersion: enc.receiverKeyVersion,
    });
  };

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

  if (vault.vaultStatus === 'loading') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-4 gap-3 overflow-y-auto">
        <div className="font-mono text-xs text-slate-400">Checking E2EE key vault...</div>
        <ChamferButton type="button" variant="ghost" size="xs" onClick={onSwitchToStandard}>
          <Shield className="size-3 text-cyan-400" />
          <span>Use Standard TLS DM with {peerName} instead</span>
        </ChamferButton>
      </div>
    );
  }

  if (vault.vaultStatus === 'error') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-4 gap-3 overflow-y-auto">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="amber"
          className="w-full max-w-md"
          contentClassName="p-5 gap-4"
        >
          <div className="flex items-center gap-2.5 border-b border-[var(--spa-border-dim)] pb-3">
            <ShieldAlert className="size-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="font-display text-sm font-bold uppercase tracking-wider text-slate-100">
                E2EE Key Vault Unavailable
              </h2>
              <p className="text-[11px] font-mono text-slate-400">
                Could not verify your existing E2EE keys. Retry before creating a new key.
              </p>
            </div>
          </div>
          {vault.vaultError && (
            <div className="px-3 py-2 rounded border border-rose-500/50 bg-rose-950/40 font-mono text-xs text-rose-200">
              {vault.vaultError}
            </div>
          )}
          <ChamferButton
            type="button"
            variant="primary"
            size="md"
            disabled={vault.vaultBusy}
            onClick={() => void vault.initVault()}
          >
            <RefreshCw className="size-4" />
            <span>Retry Vault Sync</span>
          </ChamferButton>
        </TacticalFrame>
        <ChamferButton type="button" variant="ghost" size="xs" onClick={onSwitchToStandard}>
          <Shield className="size-3 text-cyan-400" />
          <span>Use Standard TLS DM with {peerName} instead</span>
        </ChamferButton>
      </div>
    );
  }

  if (vault.vaultStatus !== 'ready') {
    return (
      <div className="flex-1 flex flex-col items-center justify-center p-4 gap-3 overflow-y-auto">
        <CommsVaultCard vault={vault} inModal={false} />
        <ChamferButton type="button" variant="ghost" size="xs" onClick={onSwitchToStandard}>
          <Shield className="size-3 text-cyan-400" />
          <span>Use Standard TLS DM with {peerName} instead</span>
        </ChamferButton>
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--spa-bg-obsidian)]">
      {!peerActiveKey && !loadingE2EE && (
        <div className="shrink-0 px-3.5 py-2 spa-comms-rail-divider spa-comms-signal-amber bg-[var(--spa-amber-dim)] flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--spa-amber-hot)]">
          <span className="flex items-center gap-1.5 truncate">
            <ShieldAlert className="size-3.5 shrink-0 text-[var(--spa-amber)]" />
            <span className="truncate">
              {peerName} has not opted into E2EE yet — switch to Standard TLS to chat now.
            </span>
          </span>
          <button
            type="button"
            onClick={onSwitchToStandard}
            className="shrink-0 px-2 py-0.5 spa-chamfer-sm border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan-hot)] hover:bg-[rgba(0,229,255,0.22)] text-[10px] uppercase spa-snap cursor-pointer"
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
            const { clusterPosition, showTimeDivider, isClusterStart } = computeMessageLayout(
              e2eeMessages,
              idx
            );
            const peerReadAnchor =
              mine && m.id > 0 && m.id === lastReadOwnE2EEId
                ? [{ playerId: peerId, username: peerName }]
                : undefined;

            return (
              <React.Fragment key={m.id || m.clientMsgId}>
                {showTimeDivider && (
                  <div className="self-center my-3 px-2.5 py-0.5 spa-comms-chip border-[var(--spa-border-emerald)] text-[9px] uppercase tracking-[0.14em] text-[var(--spa-emerald)] select-none">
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
                    senderName={mine ? player.username : peerName}
                    clusterPosition={clusterPosition}
                    isEncrypted
                    body={m.plaintext}
                    createdAt={m.createdAt}
                    editedAt={m.editedAt}
                    deletedAt={m.deletedAt}
                    decryptionError={m.decryptionError}
                    pending={m.pending}
                    deliveryStatus={m.deliveryStatus}
                    replyPreview={replied?.deletedAt ? '(deleted message)' : replied?.plaintext}
                    replySenderName={
                      replied
                        ? replied.senderId === player.id
                          ? 'You'
                          : peerName
                        : undefined
                    }
                    reactions={m.reactions}
                    readByPeers={peerReadAnchor}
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
                      await deleteE2EEMessage(peerId, m.id);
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

          <CommsTypingBubble names={peerTyping ? [peerName] : []} encrypted />
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {threadError && (
        <div className="mx-3 mb-2 px-3 py-1.5 spa-surface-well spa-comms-signal-danger border border-[var(--spa-border-danger)] font-mono text-xs text-rose-200 flex items-center justify-between">
          <span>{threadError}</span>
          <button type="button" onClick={() => setThreadError(null)} className="cursor-pointer">
            <X className="size-3" />
          </button>
        </div>
      )}

      {e2eeReplyTo && (
        <div className="mx-3 mt-1 px-2.5 py-1.5 spa-surface-well spa-comms-signal-emerald flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--spa-text-primary)]">
          <div className="min-w-0 truncate">
            <span className="text-[var(--spa-emerald)] mr-1">
              Replying to {e2eeReplyTo.senderId === player.id ? 'yourself' : peerName}:
            </span>
            <span className="text-[var(--spa-text-secondary)]">{e2eeReplyTo.plaintext}</span>
          </div>
          <button
            type="button"
            onClick={() => setE2eeReplyTo(null)}
            className="text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer shrink-0"
          >
            <X className="size-3.5" />
          </button>
        </div>
      )}

      <form
        onSubmit={(e) => void handleSendE2EE(e)}
        className="shrink-0 p-2.5 border-t border-[var(--spa-border-emerald)] bg-[var(--spa-bg-deck)] flex items-center gap-2"
      >
        <Input
          value={draftText}
          disabled={!peerActiveKey || sendingE2EE}
          onChange={(e) => {
            const val = e.target.value;
            setDraftText(val);
            if (val.trim().length === 0) {
              clearLocalTyping(peerId);
              return;
            }
            const now = Date.now();
            if (!isLocalTypingRef.current || now - lastTypingSentAtRef.current >= 2000) {
              sendWsFrame({
                type: 'typing',
                receiverId: peerId,
                isTyping: true,
              });
              lastTypingSentAtRef.current = now;
              isLocalTypingRef.current = true;
            }
            if (typingIdleTimerRef.current) clearTimeout(typingIdleTimerRef.current);
            const targetPid = peerId;
            typingIdleTimerRef.current = setTimeout(() => {
              typingIdleTimerRef.current = null;
              if (isLocalTypingRef.current) {
                isLocalTypingRef.current = false;
                lastTypingSentAtRef.current = 0;
                sendWsFrame({ type: 'typing', receiverId: targetPid, isTyping: false });
              }
            }, 2500);
          }}
          placeholder={
            peerActiveKey
              ? `Send E2EE secret message to ${peerName}...`
              : `${peerName} hasn't opted into E2EE — switch to Standard above.`
          }
          className="h-9 text-xs font-mono spa-input-skin-sm spa-comms-input-e2ee text-[#f4f5f0]"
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
  );
};
