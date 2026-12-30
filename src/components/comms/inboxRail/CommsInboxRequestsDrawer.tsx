// src/components/comms/inboxRail/CommsInboxRequestsDrawer.tsx
// Collapsible Friend Requests + Party/Group Invites drawer for CommsInboxRail.
import React from 'react';
import { Bell, Check, ChevronDown, ChevronRight, X } from 'lucide-react';
import type {
  CommsChannelInvite,
  FriendsOverviewResponse,
} from '@/services/commsSocialService';

export interface CommsInboxRequestsDrawerProps {
  totalRequests: number;
  expanded: boolean;
  onToggleExpanded: () => void;
  friendsOverview: FriendsOverviewResponse;
  pendingInvites: CommsChannelInvite[];
  busyActionKey: string | null;
  onAcceptFriendRequest: (playerId: number) => void;
  onDeclineFriendRequest: (playerId: number) => void;
  onAcceptChannelInvite: (invite: CommsChannelInvite) => void;
  onDeclineChannelInvite: (invite: CommsChannelInvite) => void;
}

export const CommsInboxRequestsDrawer: React.FC<CommsInboxRequestsDrawerProps> = ({
  totalRequests,
  expanded,
  onToggleExpanded,
  friendsOverview,
  pendingInvites,
  busyActionKey,
  onAcceptFriendRequest,
  onDeclineFriendRequest,
  onAcceptChannelInvite,
  onDeclineChannelInvite,
}) => {
  if (totalRequests <= 0) return null;

  return (
    <div className="shrink-0 spa-comms-rail-divider spa-comms-signal-emerald bg-[var(--spa-bg-obsidian)]">
      <button
        type="button"
        onClick={onToggleExpanded}
        className="w-full px-3 py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-[var(--spa-emerald-dim)] spa-snap"
      >
        <span className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-wider font-semibold text-[var(--spa-emerald)]">
          <Bell className="size-3 shrink-0" />
          <span>Requests &amp; Invites</span>
        </span>
        <span className="flex items-center gap-1.5">
          <span className="px-1.5 py-0.5 spa-comms-unread-pill spa-comms-alert-pulse bg-[var(--spa-emerald)] text-[#05070d] text-[9px] leading-none">
            {totalRequests}
          </span>
          {expanded ? (
            <ChevronDown className="size-3.5 text-[var(--spa-emerald)]" />
          ) : (
            <ChevronRight className="size-3.5 text-[var(--spa-emerald)]" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="px-2 pb-2 flex flex-col gap-1 max-h-52 overflow-y-auto">
          {friendsOverview.incomingRequests.map((req) => {
            const key = `fr:${req.playerId}`;
            return (
              <div
                key={key}
                className="px-2 py-1.5 spa-surface-well border border-[var(--spa-border-emerald)] flex items-center justify-between gap-1.5"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                    {req.username}
                  </div>
                  <div className="text-[9px] font-mono uppercase text-[var(--spa-emerald)]">
                    Friend request
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busyActionKey === key}
                    onClick={() => onAcceptFriendRequest(req.playerId)}
                    className="p-1 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] hover:bg-[rgba(34,245,158,0.24)] spa-snap cursor-pointer"
                    title="Accept"
                  >
                    <Check className="size-3" />
                  </button>
                  <button
                    type="button"
                    disabled={busyActionKey === key}
                    onClick={() => onDeclineFriendRequest(req.playerId)}
                    className="p-1 spa-chamfer-sm bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
                    title="Decline"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              </div>
            );
          })}

          {pendingInvites.map((inv) => {
            const key = `inv:${inv.id}`;
            return (
              <div
                key={key}
                className="px-2 py-1.5 spa-surface-well border border-[var(--spa-border-amber)] flex items-center justify-between gap-1.5"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold text-[var(--spa-text-primary)] truncate">
                    {inv.channelName}
                  </div>
                  <div className="text-[9px] font-mono text-[var(--spa-amber-hot)] truncate">
                    {inv.channelKind === 'party' ? 'Party' : 'Group'} · from{' '}
                    {inv.inviterUsername}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busyActionKey === key}
                    onClick={() => onAcceptChannelInvite(inv)}
                    className="p-1 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] hover:bg-[rgba(255,176,0,0.24)] spa-snap cursor-pointer"
                    title="Join"
                  >
                    <Check className="size-3" />
                  </button>
                  <button
                    type="button"
                    disabled={busyActionKey === key}
                    onClick={() => onDeclineChannelInvite(inv)}
                    className="p-1 spa-chamfer-sm bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-danger)] spa-snap cursor-pointer"
                    title="Decline"
                  >
                    <X className="size-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
