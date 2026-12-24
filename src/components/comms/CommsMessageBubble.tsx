// src/components/comms/CommsMessageBubble.tsx
// Rich social message bubble shared by Standard TLS DMs, Opt-In E2EE DMs, Party Chat, and Group Chat.
import React, { useState } from 'react';
import {
  Check,
  CheckCheck,
  CornerUpLeft,
  Pencil,
  Rocket,
  SmilePlus,
  Trash2,
  X,
} from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChamferButton } from '@/components/ui/tactical';
import type { MessageReactionSummary } from '../../services/commsService';
import type { LobbyInviteMetadata } from '../../services/commsSocialService';
import { cn } from '@/lib/utils';

const QUICK_EMOJIS = ['👍', '🔥', '⚔️', '🚀', '😂', '❤️', '👀', '🫡'] as const;

export interface CommsMessageBubbleProps {
  id: number;
  mine: boolean;
  senderName?: string;
  showSenderName?: boolean;
  msgType?: 'text' | 'system' | 'lobby_invite';
  body: string;
  metadata?: LobbyInviteMetadata | Record<string, unknown> | null;
  createdAt: string;
  editedAt?: string | null;
  deletedAt?: string | null;
  decryptionError?: boolean;
  pending?: boolean;
  isEncrypted?: boolean;
  replyPreview?: string;
  replySenderName?: string;
  reactions?: MessageReactionSummary[];
  showReadReceipt?: boolean;
  isReadByPeer?: boolean;
  onReply?: () => void;
  onReact?: (emoji: string) => void;
  onEdit?: (newText: string) => Promise<void>;
  onDelete?: () => Promise<void>;
  onJoinRoom?: (roomId: string) => void;
}

export const CommsMessageBubble: React.FC<CommsMessageBubbleProps> = ({
  id,
  mine,
  senderName,
  showSenderName = false,
  msgType = 'text',
  body,
  metadata,
  createdAt,
  editedAt,
  deletedAt,
  decryptionError = false,
  pending = false,
  isEncrypted = false,
  replyPreview,
  replySenderName,
  reactions,
  showReadReceipt = false,
  isReadByPeer = false,
  onReply,
  onReact,
  onEdit,
  onDelete,
  onJoinRoom,
}) => {
  const [editing, setEditing] = useState(false);
  const [editDraft, setEditDraft] = useState(body);
  const [savingEdit, setSavingEdit] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  if (msgType === 'system') {
    return (
      <div className="self-center my-1 px-3 py-0.5 rounded-full bg-slate-900/70 border border-slate-800 text-[10px] font-mono text-slate-400">
        {body}
      </div>
    );
  }

  const isDeleted = Boolean(deletedAt);
  const inviteMeta =
    msgType === 'lobby_invite' && metadata && typeof metadata === 'object'
      ? (metadata as LobbyInviteMetadata)
      : null;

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

  return (
    <div
      className={cn(
        'group flex flex-col max-w-[85%] relative',
        mine ? 'self-end items-end' : 'self-start items-start'
      )}
    >
      {showSenderName && !mine && senderName && (
        <span className="text-[10px] font-mono font-semibold text-cyan-300 mb-0.5 px-1">
          {senderName}
        </span>
      )}

      {/* Quote-Reply Preview */}
      {replyPreview && !isDeleted && (
        <div
          className={cn(
            'mb-1 px-2 py-1 border-l-2 border-cyan-400/70 bg-slate-900/65 text-[10px] font-mono text-slate-400 max-w-full truncate',
            mine ? 'self-end' : 'self-start'
          )}
        >
          {replySenderName && <span className="text-cyan-300 mr-1">{replySenderName}:</span>}
          <span>{replyPreview}</span>
        </div>
      )}

      <div className={cn('flex items-center gap-1.5', mine ? 'flex-row-reverse' : 'flex-row')}>
        {/* Main Bubble */}
        <div
          className={cn(
            'px-3 py-2 spa-chamfer-sm border text-xs leading-relaxed break-words whitespace-pre-wrap',
            isDeleted || decryptionError
              ? 'bg-slate-900/65 border-slate-800 text-slate-500 italic font-mono'
              : mine
                ? isEncrypted
                  ? 'bg-[rgba(16,185,129,0.16)] border-[var(--spa-border-emerald)] text-slate-100'
                  : 'bg-[rgba(0,229,255,0.16)] border-[var(--spa-border-cyan)] text-slate-100'
                : 'bg-[rgba(15,23,42,0.88)] border-[var(--spa-border-dim)] text-slate-100',
            pending && 'opacity-70'
          )}
        >
          {isDeleted ? (
            'Message unsent'
          ) : editing ? (
            <form onSubmit={(e) => void commitEdit(e)} className="flex items-center gap-1.5 min-w-[210px]">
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
            <div className="flex flex-col gap-2 min-w-[210px]">
              <div className="flex items-center gap-1.5 font-display text-[11px] uppercase tracking-wider text-amber-300">
                <Rocket className="size-3.5 shrink-0" />
                <span>Arena Lobby Invite</span>
              </div>
              <div className="text-xs text-slate-100">{body}</div>
              <div className="flex items-center justify-between gap-2 px-2 py-1.5 bg-slate-950/80 border border-amber-500/35">
                <div className="min-w-0 font-mono text-[10px]">
                  <div className="text-amber-200 font-bold truncate">Room {inviteMeta.roomId}</div>
                  {(inviteMeta.modeName || inviteMeta.mapName) && (
                    <div className="text-slate-400 truncate">
                      {[inviteMeta.modeName, inviteMeta.mapName].filter(Boolean).join(' · ')}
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
                    Join
                  </ChamferButton>
                )}
              </div>
            </div>
          ) : (
            body
          )}
        </div>

        {/* Hover Action Toolbar */}
        {!isDeleted && !editing && id > 0 && (
          <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 bg-slate-950/90 border border-slate-800 px-1 py-0.5 spa-chamfer-sm shrink-0">
            {onReact && (
              <Popover open={emojiOpen} onOpenChange={setEmojiOpen}>
                <PopoverTrigger
                  className="p-1 text-slate-400 hover:text-amber-300 cursor-pointer"
                  title="React"
                >
                  <SmilePlus className="size-3" />
                </PopoverTrigger>
                <PopoverContent side="top" className="w-auto p-1.5 flex-row gap-1 border border-slate-700">
                  {QUICK_EMOJIS.map((em) => (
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
            )}
            {onReply && (
              <button
                type="button"
                onClick={onReply}
                className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                title="Reply"
              >
                <CornerUpLeft className="size-3" />
              </button>
            )}
            {mine && onEdit && !decryptionError && msgType === 'text' && (
              <button
                type="button"
                onClick={() => {
                  setEditDraft(body);
                  setEditing(true);
                }}
                className="p-1 text-slate-400 hover:text-cyan-300 cursor-pointer"
                title="Edit"
              >
                <Pencil className="size-3" />
              </button>
            )}
            {mine && onDelete && (
              <button
                type="button"
                onClick={() => void onDelete()}
                className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer"
                title="Unsend"
              >
                <Trash2 className="size-3" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Reactions Row */}
      {reactions && reactions.length > 0 && !isDeleted && (
        <div className={cn('flex flex-wrap gap-1 mt-1', mine ? 'justify-end' : 'justify-start')}>
          {reactions.map((rx) => (
            <button
              key={rx.emoji}
              type="button"
              onClick={() => onReact?.(rx.emoji)}
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[10px] font-mono cursor-pointer spa-snap',
                rx.meReacted
                  ? 'bg-cyan-500/20 border-cyan-400/70 text-cyan-200'
                  : 'bg-slate-900/80 border-slate-700 text-slate-300 hover:border-slate-500'
              )}
            >
              <span>{rx.emoji}</span>
              <span>{rx.count}</span>
            </button>
          ))}
        </div>
      )}

      {/* Timestamp + Edited + Read Receipt */}
      <div className="flex items-center gap-1 mt-0.5 text-[9px] font-mono text-slate-500">
        <span>
          {new Date(createdAt).toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
        {editedAt && !isDeleted && <span>· edited</span>}
        {mine && showReadReceipt && (
          isReadByPeer ? (
            <CheckCheck className="size-3 text-cyan-400" />
          ) : (
            <Check className="size-3 text-slate-500" />
          )
        )}
      </div>
    </div>
  );
};
