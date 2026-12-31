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

function getBubbleCalloutClass(mine: boolean, pos: BubbleClusterPosition): string {
  if (mine) {
    if (pos === 'single') return 'spa-comms-callout-mine-single';
    if (pos === 'first') return 'spa-comms-callout-mine-first';
    if (pos === 'middle') return 'spa-comms-callout-mine-middle';
    return 'spa-comms-callout-mine-last';
  }
  if (pos === 'single') return 'spa-comms-callout-peer-single';
  if (pos === 'first') return 'spa-comms-callout-peer-first';
  if (pos === 'middle') return 'spa-comms-callout-peer-middle';
  return 'spa-comms-callout-peer-last';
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
          'inline-flex items-center gap-1 px-2.5 py-2 spa-comms-callout-peer-single border border-l-2',
          encrypted
            ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] border-l-[var(--spa-emerald)]'
            : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] border-l-[var(--spa-cyan)]'
        )}
      >
        {[0, 180, 360].map((delay) => (
          <span
            key={delay}
            style={{ animationDelay: `${delay}ms`, animationDuration: '1.2s' }}
            className={cn(
              'size-1.5 rounded-[1px] animate-pulse',
              encrypted ? 'bg-[var(--spa-emerald)]' : 'bg-[var(--spa-cyan)]'
            )}
          />
        ))}
      </div>
      <span className="font-mono text-[10px] text-[var(--spa-text-muted)] truncate max-w-[180px]">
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
      <div className="self-center my-2 px-2.5 py-1 spa-comms-chip text-[10px] uppercase tracking-wider text-[var(--spa-text-secondary)]">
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
  const isPracticeInvite = Boolean(inviteMeta?.roomId?.startsWith('practice-'));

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
            'text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--spa-cyan-hot)] mb-0.5',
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
            'mb-1 px-2.5 py-1 spa-surface-well border-l-2 text-[10px] font-mono text-[var(--spa-text-secondary)] max-w-full truncate',
            isEncrypted ? 'border-l-[var(--spa-emerald)]' : 'border-l-[var(--spa-cyan)]',
            mine ? 'self-end' : showPeerAvatar ? 'self-start ml-7' : 'self-start'
          )}
        >
          {replySenderName && (
            <span
              className={cn(
                'mr-1 font-semibold',
                isEncrypted ? 'text-[var(--spa-emerald)]' : 'text-[var(--spa-cyan-hot)]'
              )}
            >
              {replySenderName}:
            </span>
          )}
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
                className="size-6 spa-chamfer-sm bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] flex items-center justify-center font-display text-[10px] font-bold text-[var(--spa-cyan-hot)] select-none"
              >
                {peerInitial}
              </div>
            ) : (
              <span className="size-6 block" aria-hidden="true" />
            )}
          </div>
        )}

        {/* Main Tactical Callout Bubble */}
        <div
          title={exactTimeLabel}
          onDoubleClick={(e) => {
            if (!canInteract || !onReact) return;
            const target = e.target as HTMLElement | null;
            if (target?.closest('button, input, a')) return;
            onReact('❤️');
          }}
          className={cn(
            'relative isolate text-xs leading-relaxed break-words whitespace-pre-wrap spa-snap',
            inviteMeta?.roomId
              ? 'p-[4px] overflow-hidden rounded-none shadow-[var(--spa-shadow-hard)]'
              : cn('px-3 py-2', getBubbleCalloutClass(mine, clusterPosition)),
            !inviteMeta?.roomId && (mine ? 'border-r-2' : 'border-l-2'),
            isDeleted || decryptionError
              ? 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-muted)] italic font-mono'
              : inviteMeta?.roomId
                ? 'bg-[var(--spa-bg-deck)] text-[var(--spa-text-primary)]'
                : mine
                  ? isEncrypted
                    ? 'bg-[#081a15] border-r-[var(--spa-emerald)] text-[var(--spa-text-primary)]'
                    : 'bg-[#081722] border-r-[var(--spa-cyan)] text-[var(--spa-text-primary)]'
                  : 'bg-[var(--spa-surface-bulkhead)] border-l-[var(--spa-text-muted)] text-[var(--spa-text-primary)]',
            isSending && 'opacity-70',
            isFailed && 'border-r-[var(--spa-danger)] opacity-90'
          )}
        >
          <span
            aria-hidden="true"
            className={cn(
              'spa-inlet-chrome spa-inlet-chrome-compact',
              isFailed
                ? 'spa-inlet-tone-danger'
                : inviteMeta?.roomId
                  ? 'spa-inlet-tone-amber'
                  : mine
                    ? isEncrypted
                      ? 'spa-inlet-tone-emerald'
                      : 'spa-inlet-tone-cyan'
                    : ''
            )}
          />
          <div className="relative z-10">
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
                className={cn(
                  'h-7 text-xs font-mono spa-input-skin-sm text-[#f4f5f0]',
                  isEncrypted && 'spa-comms-input-e2ee'
                )}
              />
              <button
                type="submit"
                disabled={savingEdit || !editDraft.trim()}
                className="p-1 text-[var(--spa-emerald)] hover:text-emerald-200 spa-snap cursor-pointer"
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
                className="p-1 text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer"
                title="Cancel edit"
              >
                <X className="size-3.5" />
              </button>
            </form>
          ) : inviteMeta?.roomId ? (
            /* High-Contrast Tactical Arena / Practice Room Invite Card with Hazard-Hatch Header */
            <div className="flex flex-col min-w-[240px] max-w-[304px] bg-[var(--spa-bg-deck)]">
              <div className="px-3 py-1.5 spa-hazard-hatch bg-[var(--spa-amber-dim)] border-b border-[var(--spa-border-amber)] flex items-center justify-between gap-2">
                <span
                  className={cn(
                    'flex items-center gap-1.5 font-display text-[10px] font-bold uppercase tracking-[0.14em]',
                    isPracticeInvite ? 'text-amber-300' : 'text-[var(--spa-amber-hot)]'
                  )}
                >
                  <Rocket className="size-3 shrink-0" />
                  <span>{isPracticeInvite ? 'Practice Room Invite' : 'Arena Lobby Invite'}</span>
                </span>
                {inviteMeta.modeName && (
                  <Badge
                    variant="outline"
                    className="h-4 px-1.5 rounded-none font-mono text-[9px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-bg-obsidian)]"
                  >
                    {inviteMeta.modeName}
                  </Badge>
                )}
              </div>

              <div className="px-3 py-2.5 flex flex-col gap-2">
                <div className="text-xs text-[var(--spa-text-primary)] leading-snug">{body}</div>
                <div className="flex items-center justify-between gap-2 px-2.5 py-2 spa-surface-well border border-[var(--spa-border-dim)]">
                  <div className="min-w-0 font-mono">
                    <div className="text-[11px] font-bold text-[var(--spa-amber-hot)] spa-tabular truncate">
                      Room {inviteMeta.roomId}
                    </div>
                    {inviteMeta.mapName && (
                      <div className="text-[10px] text-[var(--spa-text-secondary)] truncate">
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
                      {isPracticeInvite ? 'Join Practice' : 'Join Lobby'}
                    </ChamferButton>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <span>
              {body}
              {editedAt && !isDeleted && (
                <span className="ml-1.5 text-[9px] font-mono text-[var(--spa-text-muted)]">
                  (edited)
                </span>
              )}
            </span>
          )}
          </div>
        </div>

        {/* Floating Hover Tactical Action Bar */}
        {canInteract && (
          <div className="relative self-center opacity-0 group-hover:opacity-100 focus-within:opacity-100 spa-snap flex items-center gap-0.5 bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] px-1 py-0.5 shadow-[var(--spa-shadow-hard)] shrink-0">
            {onReact && (
              <>
                {QUICK_PILL_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => onReact(em)}
                    className="size-6 flex items-center justify-center hover:bg-[var(--spa-surface-bulkhead)] text-xs spa-snap cursor-pointer"
                    title={`React ${em}`}
                  >
                    {em}
                  </button>
                ))}
                <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                  <PopoverTrigger
                    className="size-6 flex items-center justify-center text-[var(--spa-text-secondary)] hover:text-[var(--spa-amber-hot)] hover:bg-[var(--spa-surface-bulkhead)] spa-snap cursor-pointer"
                    title="More reactions"
                  >
                    <Plus className="size-3" />
                  </PopoverTrigger>
                  <PopoverContent
                    side="top"
                    className="w-auto p-1.5 flex-row gap-1 spa-surface-bulkhead border border-[var(--spa-border-dim)]"
                  >
                    {ALL_QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          setEmojiOpen(false);
                          onReact(em);
                        }}
                        className="size-7 flex items-center justify-center hover:bg-[var(--spa-bg-deck)] text-sm spa-snap cursor-pointer"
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
                className="size-6 flex items-center justify-center text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan-hot)] hover:bg-[var(--spa-surface-bulkhead)] spa-snap cursor-pointer"
                title="Reply"
              >
                <CornerUpLeft className="size-3" />
              </button>
            )}

            {hasOwnMenu && (
              <Popover open={moreOpen} onOpenChange={setMoreOpen}>
                <PopoverTrigger
                  className="size-6 flex items-center justify-center text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] hover:bg-[var(--spa-surface-bulkhead)] spa-snap cursor-pointer"
                  title="Message options"
                >
                  <MoreHorizontal className="size-3.5" />
                </PopoverTrigger>
                <PopoverContent
                  side="top"
                  align={mine ? 'end' : 'start'}
                  className="w-32 p-1 gap-0.5 spa-surface-bulkhead border border-[var(--spa-border-dim)]"
                >
                  {onEdit && !decryptionError && msgType === 'text' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMoreOpen(false);
                        setEditDraft(body);
                        setEditing(true);
                      }}
                      className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-[var(--spa-cyan-dim)] font-mono text-[11px] text-[var(--spa-text-primary)] spa-snap cursor-pointer"
                    >
                      <Pencil className="size-3 text-[var(--spa-cyan)]" />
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
                      className="w-full flex items-center gap-2 px-2 py-1.5 hover:bg-[var(--spa-danger-dim)] font-mono text-[11px] text-rose-200 spa-snap cursor-pointer"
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
          <span className="self-center opacity-0 group-hover:opacity-100 spa-snap spa-tabular text-[9px] text-[var(--spa-text-muted)] select-none shrink-0 pointer-events-none">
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
                'inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border text-[10px] spa-tabular cursor-pointer spa-snap',
                rx.meReacted
                  ? isEncrypted
                    ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                    : 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)]'
                  : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)]'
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
        <div className="mt-1 flex items-center gap-1.5 font-mono text-[10px] text-rose-300">
          <span className="inline-block size-1.5 rounded-[1px] bg-[var(--spa-danger)] spa-comms-alert-pulse" />
          <span>Not delivered</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] hover:bg-[rgba(255,59,92,0.28)] text-rose-200 spa-snap cursor-pointer"
            >
              <RotateCcw className="size-2.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Mini Peer Avatar Read Receipts (14px x 14px chamfered square tags) */}
      {mine && readByPeers && readByPeers.length > 0 && (
        <div className="mt-1 flex items-center justify-end gap-0.5">
          {readByPeers.map((peer, i) => (
            <span
              key={peer.playerId ?? `${peer.username}-${i}`}
              title={`Seen by ${peer.username}`}
              className={cn(
                'size-[14px] rounded-[2px] border flex items-center justify-center font-display text-[8px] font-bold select-none',
                isEncrypted
                  ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                  : 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)]'
              )}
            >
              {(peer.username || '?').slice(0, 1).toUpperCase()}
            </span>
          ))}
        </div>
      )}
    </div>
  );
};
