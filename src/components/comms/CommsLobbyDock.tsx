// src/components/comms/CommsLobbyDock.tsx
// Bottom-Right Minimized Lobby Chat Dock (up to 2 floating windows).
// Automatically hides while FleetCommsModal is open or while in-match (hidden=true)
// without clearing dockedThreads so lobby chats reappear when returning to the lobby.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Hash,
  Lock,
  Minus,
  Users,
  X,
} from 'lucide-react';
import {
  type CommsChannelSummary,
  fetchMyChannels,
  openDirectChannel,
  subscribeCommsWsEvents,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import type { PlayerSession } from '../../services/walletService';
import {
  type DockedThread,
  useCommsUiStore,
} from '../../stores/useCommsUiStore';
import { CommsChannelThread } from './CommsChannelThread';
import { PresenceDot } from './CommsPresenceControls';
import { cn } from '@/lib/utils';

export interface CommsLobbyDockProps {
  player: PlayerSession;
  /** Hide visually (e.g. during active matches) while preserving dockedThreads. */
  hidden?: boolean;
  onJoinArenaRoom?: (roomId: string) => void;
}

export const CommsLobbyDock: React.FC<CommsLobbyDockProps> = ({
  player,
  hidden = false,
  onJoinArenaRoom,
}) => {
  const modalOpen = useCommsUiStore((s) => s.modalOpen);
  const dockedThreads = useCommsUiStore((s) => s.dockedThreads);
  const expandFromDock = useCommsUiStore((s) => s.expandFromDock);
  const toggleDockMinimize = useCommsUiStore((s) => s.toggleDockMinimize);
  const closeDockThread = useCommsUiStore((s) => s.closeDockThread);

  const presenceMap = useCommsRealtimeStore((s) => s.presenceByPlayerId);
  const reconnectNonce = useCommsRealtimeStore((s) => s.reconnectNonce);

  const [channelsById, setChannelsById] = useState<Record<number, CommsChannelSummary>>({});
  const [dmChannelByPeerId, setDmChannelByPeerId] = useState<Record<number, CommsChannelSummary>>({});
  const [unreadByDockId, setUnreadByDockId] = useState<Record<string, number>>({});
  const [resolving, setResolving] = useState(false);

  const suppressVisibility = hidden || modalOpen;
  const suppressVisibilityRef = useRef(suppressVisibility);
  suppressVisibilityRef.current = suppressVisibility;

  const dockedThreadsRef = useRef<DockedThread[]>(dockedThreads);
  dockedThreadsRef.current = dockedThreads;
  const channelsByIdRef = useRef(channelsById);
  channelsByIdRef.current = channelsById;
  const dmChannelByPeerIdRef = useRef(dmChannelByPeerId);
  dmChannelByPeerIdRef.current = dmChannelByPeerId;

  const dockIdsKey = useMemo(
    () =>
      dockedThreads
        .map((d) =>
          d.target.kind === 'dm'
            ? `${d.id}:${d.target.mode}:${d.target.channelId ?? ''}`
            : `${d.id}:${d.target.channelId}`
        )
        .join('|'),
    [dockedThreads]
  );

  // Resolve CommsChannelSummary objects for active docked standard/party/group windows
  const resolveDockedChannels = useCallback(async () => {
    const current = dockedThreadsRef.current;
    if (current.length === 0) return;

    setResolving(true);
    try {
      const list = await fetchMyChannels();
      const byId: Record<number, CommsChannelSummary> = {};
      const byPeer: Record<number, CommsChannelSummary> = {};
      for (const ch of list) {
        byId[ch.id] = ch;
        if (ch.kind === 'dm' && ch.peerPlayerId) {
          byPeer[ch.peerPlayerId] = ch;
        }
      }

      // If a docked standard DM wasn't returned yet, open/resolve it explicitly
      for (const dock of current) {
        if (
          dock.target.kind === 'dm' &&
          dock.target.mode === 'standard' &&
          !byPeer[dock.target.peerId] &&
          !(dock.target.channelId && byId[dock.target.channelId])
        ) {
          try {
            const opened = await openDirectChannel(dock.target.peerId);
            byId[opened.id] = opened;
            byPeer[dock.target.peerId] = opened;
          } catch {
            // Non-fatal: leave unresolved
          }
        }
      }

      setChannelsById(byId);
      setDmChannelByPeerId(byPeer);
    } catch {
      // Non-fatal: keep previous cache
    } finally {
      setResolving(false);
    }
  }, []);

  useEffect(() => {
    if (dockedThreads.length === 0) return;
    void resolveDockedChannels();
  }, [dockIdsKey, reconnectNonce, resolveDockedChannels, dockedThreads.length]);

  // Clear local dock unread counter whenever a window becomes visible or is removed
  useEffect(() => {
    setUnreadByDockId((prev) => {
      let changed = false;
      const next: Record<string, number> = {};
      for (const dock of dockedThreads) {
        const count = prev[dock.id] ?? 0;
        const dockVisible = !suppressVisibility && !dock.minimized;
        if (!dockVisible && count > 0) {
          next[dock.id] = count;
        } else if (count > 0) {
          changed = true;
        }
      }
      if (Object.keys(prev).length !== Object.keys(next).length) {
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [dockedThreads, suppressVisibility]);

  // Increment local unread pill badges when incoming WS messages hit a non-visible dock window
  useEffect(() => {
    return subscribeCommsWsEvents((evt) => {
      if (evt.type === 'channel.message.new' && evt.message) {
        const msg = evt.message as { channelId?: number; senderId?: number };
        if (!msg.channelId || msg.senderId === player.id) return;
        const matching = dockedThreadsRef.current.find((d) => {
          const isVisible = !suppressVisibilityRef.current && !d.minimized;
          if (isVisible) return false;
          if (d.target.kind === 'party' || d.target.kind === 'group') {
            return d.target.channelId === msg.channelId;
          }
          if (d.target.kind === 'dm' && d.target.mode === 'standard') {
            const resolved =
              (d.target.channelId ? channelsByIdRef.current[d.target.channelId] : undefined) ||
              dmChannelByPeerIdRef.current[d.target.peerId];
            return resolved?.id === msg.channelId;
          }
          return false;
        });
        if (matching) {
          setUnreadByDockId((prev) => ({
            ...prev,
            [matching.id]: (prev[matching.id] ?? 0) + 1,
          }));
        }
      } else if (evt.type === 'message.new' && evt.message) {
        const msg = evt.message as { senderId?: number };
        if (!msg.senderId || msg.senderId === player.id) return;
        const matching = dockedThreadsRef.current.find((d) => {
          const isVisible = !suppressVisibilityRef.current && !d.minimized;
          return (
            !isVisible &&
            d.target.kind === 'dm' &&
            d.target.mode === 'e2ee' &&
            d.target.peerId === msg.senderId
          );
        });
        if (matching) {
          setUnreadByDockId((prev) => ({
            ...prev,
            [matching.id]: (prev[matching.id] ?? 0) + 1,
          }));
        }
      } else if (evt.type === 'channel.updated') {
        const chId = Number(evt.channelId);
        if (!chId) return;
        const matched = dockedThreadsRef.current.filter(
          (d) => (d.target.kind === 'party' || d.target.kind === 'group') && d.target.channelId === chId
        );
        if (matched.length === 0) return;
        const removedSelf =
          Boolean(evt.disbanded) ||
          Number(evt.kickedId) === player.id ||
          Number(evt.leftId) === player.id;
        if (removedSelf) {
          for (const dock of matched) {
            closeDockThread(dock.id);
          }
        } else {
          void resolveDockedChannels();
        }
      }
    });
  }, [player.id, closeDockThread, resolveDockedChannels]);

  if (dockedThreads.length === 0) {
    return null;
  }

  return (
    <div
      aria-label="Docked Fleet Comms Windows"
      className={cn(
        'fixed bottom-3 right-3 z-[35] flex items-end gap-3 pointer-events-none',
        suppressVisibility && 'hidden'
      )}
    >
      {dockedThreads.map((dock) => {
        const target = dock.target;
        const isDm = target.kind === 'dm';
        const isParty = target.kind === 'party';
        const isE2ee = target.kind === 'dm' && target.mode === 'e2ee';
        const accentBorderClass = isParty
          ? 'border-[var(--spa-border-amber)]'
          : isE2ee
            ? 'border-[var(--spa-border-emerald)]'
            : 'border-[var(--spa-border-cyan)]';
        const accentStripClass = isParty
          ? 'spa-comms-strip-amber'
          : isE2ee
            ? 'spa-comms-strip-emerald'
            : 'spa-comms-strip-cyan';
        const peerPresence =
          target.kind === 'dm' ? presenceMap[target.peerId]?.effectiveState : undefined;
        const resolvedChannel: CommsChannelSummary | undefined =
          target.kind === 'dm'
            ? (target.channelId ? channelsById[target.channelId] : undefined) ||
              dmChannelByPeerId[target.peerId]
            : channelsById[target.channelId];

        const unread = unreadByDockId[dock.id] ?? 0;
        const displayTitle = (!isDm && resolvedChannel?.name) || dock.title;
        const initial = (displayTitle || '?').slice(0, 1).toUpperCase();

        if (dock.minimized) {
          return (
            <div
              key={dock.id}
              className={cn(
                'pointer-events-auto w-[238px] h-[42px] spa-comms-dock-shell spa-snap flex items-center justify-between gap-1.5 px-2.5 select-none',
                accentStripClass,
                unread > 0 ? accentBorderClass : 'hover:border-[var(--spa-border-cyan)]'
              )}
            >
              <button
                type="button"
                onClick={() => toggleDockMinimize(dock.id)}
                className="flex-1 min-w-0 h-full flex items-center gap-2 text-left cursor-pointer"
                title={`Restore ${displayTitle}`}
              >
                {isDm ? (
                  <PresenceDot state={peerPresence} size="sm" />
                ) : isParty ? (
                  <Users className="size-3.5 text-[var(--spa-amber)] shrink-0" />
                ) : (
                  <Hash className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
                )}
                <span className="font-mono text-[11px] font-semibold text-[var(--spa-text-primary)] truncate">
                  {displayTitle}
                </span>
                {isE2ee && <Lock className="size-3 text-[var(--spa-emerald)] shrink-0" />}
                {unread > 0 && (
                  <span className="ml-auto px-1.5 py-0.5 spa-comms-unread-pill spa-comms-alert-pulse bg-[var(--spa-emerald)] text-[#05070d] text-[9px] leading-none shrink-0">
                    {unread}
                  </span>
                )}
              </button>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => expandFromDock(dock.id)}
                  aria-label={`Expand ${dock.title} to Fleet Comms Modal`}
                  title="Expand to Modal"
                  className="inline-flex items-center justify-center size-6 text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                >
                  <ArrowUpRight className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => closeDockThread(dock.id)}
                  aria-label={`Close ${dock.title}`}
                  title="Close"
                  className="inline-flex items-center justify-center size-6 text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </div>
          );
        }

        return (
          <section
            key={dock.id}
            aria-label={`Docked chat: ${dock.title}`}
            className={cn(
              'pointer-events-auto w-[324px] h-[404px] flex flex-col overflow-hidden spa-comms-dock-shell',
              accentBorderClass,
              accentStripClass
            )}
          >
            {/* Compact 40px Bulkhead Header */}
            <header className="shrink-0 h-10 px-2.5 spa-surface-bulkhead-fill spa-comms-rail-divider flex items-center justify-between gap-2 select-none">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className={cn(
                    'relative size-6 spa-chamfer-sm bg-[var(--spa-surface-well)] border flex items-center justify-center font-display text-[10px] font-bold shrink-0',
                    isParty
                      ? 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]'
                      : isE2ee
                        ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                        : 'border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)]'
                  )}
                >
                  {isParty ? (
                    <Users className="size-3 text-[var(--spa-amber)]" />
                  ) : dock.target.kind === 'group' ? (
                    <Hash className="size-3 text-[var(--spa-cyan)]" />
                  ) : (
                    initial
                  )}
                  {isDm && (
                    <PresenceDot
                      state={peerPresence}
                      size="sm"
                      className="absolute -bottom-0.5 -right-0.5 ring-2 ring-[var(--spa-bg-deck)]"
                    />
                  )}
                </div>
                <div className="min-w-0 flex items-center gap-1.5">
                  <span className="font-mono text-xs font-semibold text-[var(--spa-text-primary)] truncate">
                    {displayTitle}
                  </span>
                  {isE2ee && <Lock className="size-3 text-[var(--spa-emerald)] shrink-0" />}
                </div>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => expandFromDock(dock.id)}
                  aria-label="Expand to Modal"
                  title="Expand to Modal"
                  className="inline-flex items-center justify-center size-6 text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] spa-snap cursor-pointer"
                >
                  <ArrowUpRight className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => toggleDockMinimize(dock.id)}
                  aria-label="Minimize"
                  title="Minimize"
                  className="inline-flex items-center justify-center size-6 text-[var(--spa-text-secondary)] hover:text-[var(--spa-amber-hot)] spa-snap cursor-pointer"
                >
                  <Minus className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => closeDockThread(dock.id)}
                  aria-label="Close"
                  title="Close"
                  className="inline-flex items-center justify-center size-6 text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
                >
                  <X className="size-3.5" />
                </button>
              </div>
            </header>

            {/* Body */}
            <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--spa-bg-obsidian)]">
              {isE2ee ? (
                <div className="flex-1 flex flex-col items-center justify-center p-5 text-center gap-3">
                  <div className="size-10 spa-chamfer-sm border border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] flex items-center justify-center text-[var(--spa-emerald)]">
                    <Lock className="size-4" />
                  </div>
                  <div className="space-y-1">
                    <div className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-emerald)]">
                      Encrypted Channel
                    </div>
                    <p className="font-mono text-[11px] text-[var(--spa-text-secondary)] leading-relaxed">
                      Expand to Fleet Comms Modal to decrypt and reply over E2EE.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => expandFromDock(dock.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 spa-chamfer-sm border border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] hover:bg-[rgba(34,245,158,0.22)] font-mono text-[11px] uppercase tracking-wider text-[var(--spa-emerald)] spa-snap cursor-pointer"
                  >
                    <ArrowUpRight className="size-3.5" />
                    <span>Expand to Modal</span>
                  </button>
                </div>
              ) : resolvedChannel ? (
                <CommsChannelThread
                  playerId={player.id}
                  channel={resolvedChannel}
                  hideHeader
                  compactMode
                  isVisible={!suppressVisibility && !dock.minimized}
                  onJoinArenaRoom={onJoinArenaRoom}
                />
              ) : (
                <div className="flex-1 flex items-center justify-center p-4 text-center font-mono text-[11px] text-[var(--spa-text-secondary)]">
                  {resolving ? 'Linking channel...' : 'Channel unavailable.'}
                </div>
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
};
