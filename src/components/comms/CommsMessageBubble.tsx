// src/components/comms/CommsMessageBubble.tsx
// Rich Messenger/IG-grade tactical message bubble shared by Standard TLS DMs,
// Opt-In E2EE DMs, Party Chat, and Group Chat.
import React, { useState } from 'react';
import {
  Check,
  CornerUpLeft,
  MoreHorizontal,
  Pencil,
  Plus,
  Rocket,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChamferButton } from '@/components/ui/tactical';
import type { MessageReactionSummary } from '../../services/commsService';
import type { LobbyInviteMetadata } from '../../services/commsSocialService';
import { cn } from '@/lib/utils';

const QUICK_PILL_EMOJIS = ['❤️', '👍', '🔥'] as const;
const ALL_QUICK_EMOJIS = ['❤️', '👍', '🔥', '⚔️', '🚀', '😂', '👀', '🫡'] as const;

export type BubbleClusterPosition = 'single' | 'first' | 'middle' | 'last';
export type MessageDeliveryStatus = 'sending' | 'sent' | 'failed';

export interface ReadReceiptPeer {
  playerId?: number;
  username: string;
}

export interface ClusterableMessage {
  senderId?: number | null;
  createdAt: string;
  msgType?: 'text' | 'system' | 'lobby_invite';
}

const CLUSTER_WINDOW_MS = 180_000; // 3 minutes
const DIVIDER_GAP_MS = 900_000; // 15 minutes

export function computeMessageLayout(
  messages: ClusterableMessage[],
  idx: number
): {
  clusterPosition: BubbleClusterPosition;
  showTimeDivider: boolean;
  isClusterStart: boolean;
} {
  const cur = messages[idx];
  if (!cur || cur.msgType === 'system') {
    return { clusterPosition: 'single', showTimeDivider: false, isClusterStart: true };
  }

  const prev = idx > 0 ? messages[idx - 1] : undefined;
  const next = idx < messages.length - 1 ? messages[idx + 1] : undefined;

  const curTs = Date.parse(cur.createdAt) || 0;
  const prevTs = prev ? Date.parse(prev.createdAt) || 0 : 0;
  const nextTs = next ? Date.parse(next.createdAt) || 0 : 0;

  const showTimeDivider =
    idx === 0 || (Boolean(prev) && Math.abs(curTs - prevTs) > DIVIDER_GAP_MS);
  const nextHasDivider = Boolean(next && Math.abs(nextTs - curTs) > DIVIDER_GAP_MS);

  const sameAsPrev = Boolean(
    prev &&
      prev.msgType !== 'system' &&
      cur.senderId != null &&
      prev.senderId === cur.senderId &&
      !showTimeDivider &&
      Math.abs(curTs - prevTs) <= CLUSTER_WINDOW_MS
  );

  const sameAsNext = Boolean(
    next &&
      next.msgType !== 'system' &&
      cur.senderId != null &&
      next.senderId === cur.senderId &&
      !nextHasDivider &&
      Math.abs(nextTs - curTs) <= CLUSTER_WINDOW_MS
  );

  let clusterPosition: BubbleClusterPosition = 'single';
  if (!sameAsPrev && sameAsNext) clusterPosition = 'first';
  else if (sameAsPrev && sameAsNext) clusterPosition = 'middle';
  else if (sameAsPrev && !sameAsNext) clusterPosition = 'last';

  return {
    clusterPosition,
    showTimeDivider,
    isClusterStart: !sameAsPrev,
  };
}

export function formatMessageDividerLabel(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const d = new Date(ts);
  const now = new Date();
  const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `Today · ${timeStr}`;

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) return `Yesterday · ${timeStr}`;

  const dateStr = d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${dateStr} · ${timeStr}`;
}

function getBubbleRadiusClass(mine: boolean, pos: BubbleClusterPosition): string {
  if (pos === 'single') return 'rounded-2xl';
  if (pos === 'first') return mine ? 'rounded-2xl rounded-br-md' : 'rounded-2xl rounded-bl-md';
  if (pos === 'middle') return mine ? 'rounded-2xl rounded-r-md' : 'rounded-2xl rounded-l-md';
  return mine ? 'rounded-2xl rounded-tr-md' : 'rounded-2xl rounded-tl-md';
}

export const CommsTypingBubble: React.FC<{
  names: string[];
  encrypted?: boolean;
}> = ({ names, encrypted = false }) => {
  if (names.length === 0) return null;
  const label =
    names.length === 1
      ? `${names[0]} is typing`
      : `${names.slice(0, 2).join(', ')} typing`;

  return (
    <div className="self-start mt-3 flex items-center gap-2">
      <div
        title={label}
        aria-label={label}
        className={cn(
          'inline-flex items-center gap-1 px-3 py-2 rounded-2xl rounded-bl-md border',
          encrypted
            ? 'bg-emerald-950/35 border-emerald-500/35'
            : 'bg-[rgba(15,23,42,0.88)] border-[var(--spa-border-dim)]'
        )}
      >
        {[0, 180, 360].map((delay) => (
          <span
            key={delay}
            style={{ animationDelay: `${delay}ms`, animationDuration: '1.2s' }}
            className={cn(
              'size-1.5 rounded-full animate-pulse',
              encrypted ? 'bg-emerald-300' : 'bg-cyan-300'
            )}
          />
        ))}
      </div>
      <span className="font-mono text-[10px] text-slate-500 truncate max-w-[180px]">
        {label}
      </span>
    </div>
  );
};

export interface CommsMessageBubbleProps {
  id: number;
  mine: boolean;
  senderName?: string;
  showSenderName?: boolean;
  showPeerAvatar?: boolean;
  clusterPosition?: BubbleClusterPosition;
  msgType?: 'text' | 'system' | 'lobby_invite';
  body: string;
  metadata?: LobbyInviteMetadata | Record<string, unknown> | null;
  createdAt: string;
  editedAt?: string | null;
  deletedAt?: string | null;
  decryptionError?: boolean;
  pending?: boolean;
  deliveryStatus?: MessageDeliveryStatus;
  isEncrypted?: boolean;
  replyPreview?: string;
  replySenderName?: string;
  reactions?: MessageReactionSummary[];
  readByPeers?: ReadReceiptPeer[];
  showReadReceipt?: boolean;
  isReadByPeer?: boolean;
  onReply?: () => void;
  onReact?: (emoji: string) => void;
  onEdit?: (newText: string) => Promise<void>;
  onDelete?: () => Promise<void>;
  onRetry?: () => void;
  onJoinRoom?: (roomId: string) => void;
}

export const CommsMessageBubble: React.FC<CommsMessageBubbleProps> = ({
  id,
  mine,
  senderName,
  showSenderName = false,
  showPeerAvatar = false,
  clusterPosition = 'single',
  msgType = 'text',
  body,
  metadata,
  createdAt,
  editedAt,
  deletedAt,
  decryptionError = false,
  pending = false,
  deliveryStatus,
  isEncrypted = false,
  replyPreview,
  replySenderName,
  reactions,
  readByPeers,
  onReply,
  onReact,
  onEdit,
  onDelete,
  onRetry,
  onJoinRoom,
}) => {
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(body);
  const [savingEdit, setSavingEdit] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  if (msgType === 'system') {
    return (
      <div className="self-center my-2 px-3 py-0.5 rounded-full bg-slate-900/75 border border-slate-800 text-[10px] font-mono text-slate-400">
        {body}
      </div>
    );
  }

  const isDeleted = Boolean(deletedAt);
  const effectiveStatus: MessageDeliveryStatus =
    deliveryStatus ?? (pending ? 'sending' : 'sent');
  const isSending = effectiveStatus === 'sending';
  const isFailed = effectiveStatus === 'failed';

  const inviteMeta =
    msgType === 'lobby_invite' && metadata && typeof metadata === 'object'
      ? (metadata as LobbyInviteMetadata)
      : null;

  const isFirstInCluster = clusterPosition === 'single' || clusterPosition === 'first';
  const isLastInCluster = clusterPosition === 'single' || clusterPosition === 'last';

  const exactTimeLabel = (() => {
    const ts = Date.parse(createdAt);
    if (!Number.isFinite(ts)) return '';
    return new Date(ts).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  })();

  const commitEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = editDraft.trim();
    if (!trimmed || !onEdit || savingEdit) return;
    if (trimmed === body) {
      setEditing(false);
      return;
    }
    setSavingEdit(true);
    try {
      await onEdit(trimmed);
      setEditing(false);
    } finally {
      setSavingEdit(false);
    }
  };

  const canInteract = !isDeleted && !editing && id > 0 && !isSending && !isFailed;
  const hasOwnMenu = Boolean(
    mine && ((onEdit && !decryptionError && msgType === 'text') || onDelete)
  );
  const peerInitial = (senderName || '?').slice(0, 1).toUpperCase();

  return (
    <div
      className={cn(
        'group flex flex-col max-w-[85%] relative',
        mine ? 'self-end items-end' : 'self-start items-start'
      )}
    >
      {/* Sender name only on first bubble of a peer cluster */}
      {showSenderName && !mine && senderName && isFirstInCluster && (
        <span
          className={cn(
            'text-[10px] font-mono font-semibold text-cyan-300 mb-0.5',
            showPeerAvatar ? 'pl-8' : 'px-1'
          )}
        >
          {senderName}
        </span>
      )}

      {/* Quote-Reply Preview */}
      {replyPreview && !isDeleted && (
        <div
          className={cn(
            'mb-1 px-2.5 py-1 rounded-lg border-l-2 border-cyan-400/70 bg-slate-900/70 text-[10px] font-mono text-slate-400 max-w-full truncate',
            mine ? 'self-end' : showPeerAvatar ? 'self-start ml-7' : 'self-start'
          )}
        >
          {replySenderName && <span className="text-cyan-300 mr-1">{replySenderName}:</span>}
          <span>{replyPreview}</span>
        </div>
      )}

      <div className={cn('flex items-end gap-1.5', mine ? 'flex-row-reverse' : 'flex-row')}>
        {/* Peer Avatar (only visible on last bubble of a peer cluster; spacer keeps alignment) */}
        {showPeerAvatar && !mine && (
          <div className="w-6 shrink-0 flex justify-center">
            {isLastInCluster ? (
              <div
                title={senderName}
                className="size-6 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center font-display text-[10px] font-bold text-cyan-200 select-none"
              >
                {peerInitial}
              </div>
            ) : (
              <span className="size-6 block" aria-hidden="true" />
            )}
          </div>
        )}

        {/* Main Bubble */}
        <div
          title={exactTimeLabel}
          onDoubleClick={(e) => {
            if (!canInteract || !onReact) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('button, input, a')) return;
            onReact('❤️');
          }}
          className={cn(
            'border text-xs leading-relaxed break-words whitespace-pre-wrap transition-opacity duration-150',
            inviteMeta?.roomId ? 'p-0 overflow-hidden' : 'px-3 py-1.5',
            getBubbleRadiusClass(mine, clusterPosition),
            isDeleted || decryptionError
              ? 'bg-slate-900/65 border-slate-800 text-slate-500 italic font-mono'
              : mine
                ? isEncrypted
                  ? 'bg-[rgba(16,185,129,0.18)] border-[var(--spa-border-emerald)] text-slate-100'
                  : 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-border-cyan)] text-slate-100'
                : 'bg-[rgba(15,23,42,0.9)] border-[var(--spa-border-dim)] text-slate-100',
            isSending && 'opacity-70',
            isFailed && 'border-rose-500/65 opacity-85'
          )}
        >
          {isDeleted ? (
            'Message unsent'
          ) : editing ? (
            <form
              onSubmit={(e) => void commitEdit(e)}
              className="flex items-center gap-1.5 min-w-[210px]"
            >
              <Input
                autoFocus
                value={editDraft}
                disabled={savingEdit}
                onChange={(e) => setEditDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setEditing(false);
                    setEditDraft(body);
                  }
                }}
                className="h-7 text-xs font-mono bg-slate-950 border-slate-700"
              />
              <button
                type="submit"
                disabled={savingEdit || !editDraft.trim()}
                className="p-1 text-emerald-400 hover:text-emerald-300 cursor-pointer"
                title="Save edit"
              >
                <Check className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setEditDraft(body);
                }}
                className="p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                title="Cancel edit"
              >
                <X className="size-3.5" />
              </button>
            </form>
          ) : inviteMeta?.roomId ? (
            /* Rich Tactical Arena Lobby Invite Card */
            <div className="flex flex-col min-w-[235px] max-w-[300px] bg-[rgba(7,12,22,0.96)]">
              <div className="px-3 py-1.5 bg-amber-500/15 border-b border-amber-500/35 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-display text-[10px] font-bold uppercase tracking-[0.14em] text-amber-300">
                  <Rocket className="size-3 shrink-0" />
                  <span>Arena Lobby Invite</span>
                </span>
                {inviteMeta.modeName && (
                  <Badge
                    variant="outline"
                    className="h-4 px-1.5 rounded-none font-mono text-[9px] border-amber-400/50 text-amber-200 bg-amber-950/40"
                  >
                    {inviteMeta.modeName}
                  </Badge>
                )}
              </div>

              <div className="px-3 py-2.5 flex flex-col gap-2">
                <div className="text-xs text-slate-100 leading-snug">{body}</div>
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-slate-950/90 border border-slate-800">
                  <div className="min-w-0 font-mono">
                    <div className="text-[11px] font-bold text-amber-200 truncate">
                      Room {inviteMeta.roomId}
                    </div>
                    {inviteMeta.mapName && (
                      <div className="text-[10px] text-slate-400 truncate">
                        {inviteMeta.mapName}
                      </div>
                    )}
                  </div>
                  {onJoinRoom && (
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="xs"
                      onClick={() => onJoinRoom(inviteMeta.roomId)}
                    >
                      Join Lobby
                    </ChamferButton>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <span>
              {body}
              {editedAt && !isDeleted && (
                <span className="ml-1.5 text-[9px] font-mono text-slate-400/80">(edited)</span>
              )}
            </span>
          )}
        </div>

        {/* Floating Hover Action Pill (3 Quick Reacts + Picker + Reply + Overflow Menu) */}
        {canInteract && (
          <div className="self-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity duration-150 flex items-center gap-0.5 rounded-full bg-[#09101e]/95 border border-slate-700/80 px-1 py-0.5 shadow-lg shrink-0">
            {onReact && (
              <>
                {QUICK_PILL_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => onReact(em)}
                    className="size-6 flex items-center justify-center rounded-full hover:bg-slate-800 text-xs cursor-pointer"
                    title={`React ${em}`}
                  >
                    {em}
                  </button>
                ))}
                <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                  <PopoverTrigger
                    className="size-6 flex items-center justify-center rounded-full text-slate-400 hover:text-amber-300 hover:bg-slate-800 cursor-pointer"
                    title="More reactions"
                  >
                    <Plus className="size-3" />
                  </PopoverTrigger>
                  <PopoverContent
                    side="top"
                    className="w-auto p-1.5 flex-row gap-1 border border-slate-700"
                  >
                    {ALL_QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          setEmojiOpen(false);
                          onReact(em);
                        }}
                        className="size-7 flex items-center justify-center rounded hover:bg-slate-800 text-sm cursor-pointer"
                      >
                        {em}
                      </button>
                    ))}
                  </PopoverContent>
                </Popover>
              </>
            )}

            {onReply && (
              <button
                type="button"
                onClick={onReply}
                className="size-6 flex items-center justify-center rounded-full text-slate-400 hover:text-cyan-300 hover:bg-slate-800 cursor-pointer"
                title="Reply"
              >
                <CornerUpLeft className="size-3" />
              </button>
            )}

            {hasOwnMenu && (
              <Popover open={moreOpen} onOpenChange={setMoreOpen}>
                <PopoverTrigger
                  className="size-6 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
                  title="Message options"
                >
                  <MoreHorizontal className="size-3.5" />
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align={mine ? 'end' : 'start'}
                  className="w-32 p-1 gap-0.5 border border-slate-700"
                >
                  {onEdit && !decryptionError && msgType === 'text' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setEditDraft(body);
                        setEditing(true);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-slate-800 font-mono text-[11px] text-slate-200 cursor-pointer"
                    >
                      <Pencil className="size-3 text-cyan-300" />
                      <span>Edit</span>
                    </button>
                  )}
                  {onDelete && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        void onDelete();
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 rounded hover:bg-rose-950/60 font-mono text-[11px] text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="size-3" />
                      <span>Unsend</span>
                    </button>
                  )}
                </PopoverContent>
              </Popover>
            )}
          </div>
        )}

        {/* Subtle Hover Exact Time */}
        {exactTimeLabel && !editing && (
          <span className="self-center opacity-0 group-hover:opacity-100 transition-opacity duration-150 font-mono text-[9px] text-slate-500 select-none shrink-0 pointer-events-none">
            {exactTimeLabel}
          </span>
        )}
      </div>

      {/* Reactions Row */}
      {reactions && reactions.length > 0 && !isDeleted && (
        <div
          className={cn(
            'flex flex-wrap gap-1 mt-0.5',
            mine ? 'justify-end' : showPeerAvatar ? 'justify-start pl-7' : 'justify-start'
          )}
        >
          {reactions.map((rx) => (
            <button
              key={rx.emoji}
              type="button"
              onClick={() => onReact?.(rx.emoji)}
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0 rounded-full border text-[10px] font-mono cursor-pointer spa-snap',
                rx.meReacted
                  ? 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200'
                  : 'bg-slate-900/85 border-slate-700 text-slate-300 hover:border-slate-500'
              )}
            >
              <span>{rx.emoji}</span>
              <span>{rx.count}</span>
            </button>
          ))}
        </div>
      )}

      {/* Optimistic Sending / Failed + 1-Click Retry Status */}
      {isFailed && (
        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-rose-300">
          <span>Not delivered</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-rose-500/50 bg-rose-950/50 hover:bg-rose-900/60 text-rose-200 cursor-pointer"
            >
              <RotateCcw className="size-2.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Mini Peer Avatar Read Receipts (14px x 14px) */}
      {mine && readByPeers && readByPeers.length > 0 && (
        <div className="mt-1 flex items-center justify-end gap-0.5">
          {readByPeers.map((peer, i) => (
            <span
              key={peer.playerId ?? `${peer.username}-${i}`}
              title={`Seen by ${peer.username}`}
              className="size-[14px] rounded-full bg-cyan-950 border border-cyan-400/70 flex items-center justify-center font-display text-[8px] font-bold text-cyan-200 select-none"
            >
              {(peer.username || '?').slice(0, 1).toUpperCase()}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
