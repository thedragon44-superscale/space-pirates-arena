// src/components/comms/inboxRail/CommsCreateChannelDialogs.tsx
// Create Group Chat and Form a Battle Party <Dialog> modals for CommsInboxRail.
import React from 'react';
import { Check, Plus, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import type { FriendsOverviewResponse } from '@/services/commsSocialService';

export interface CommsCreateChannelDialogsProps {
  createGroupOpen: boolean;
  onCreateGroupOpenChange: (open: boolean) => void;
  groupName: string;
  onGroupNameChange: (name: string) => void;
  friendsOverview: FriendsOverviewResponse;
  selectedMemberIds: number[];
  onToggleMemberId: (playerId: number) => void;
  onSubmitCreateGroup: (e: React.FormEvent) => void;
  createPartyOpen: boolean;
  onCreatePartyOpenChange: (open: boolean) => void;
  partyName: string;
  onPartyNameChange: (name: string) => void;
  partyMaxMembers: number;
  onPartyMaxMembersChange: (size: number) => void;
  onSubmitCreateParty: (e: React.FormEvent) => void;
  submittingCreate: boolean;
}

export const CommsCreateChannelDialogs: React.FC<CommsCreateChannelDialogsProps> = ({
  createGroupOpen,
  onCreateGroupOpenChange,
  groupName,
  onGroupNameChange,
  friendsOverview,
  selectedMemberIds,
  onToggleMemberId,
  onSubmitCreateGroup,
  createPartyOpen,
  onCreatePartyOpenChange,
  partyName,
  onPartyNameChange,
  partyMaxMembers,
  onPartyMaxMembersChange,
  onSubmitCreateParty,
  submittingCreate,
}) => (
  <>
    {/* Create Group Dialog */}
    <Dialog open={createGroupOpen} onOpenChange={onCreateGroupOpenChange}>
      <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="cyan"
          contentClassName="p-5 gap-4"
        >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-cyan-300">
              Squadron Group Channel
            </DialogDescription>
            <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
              Create Group Chat
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={onSubmitCreateGroup} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">
                Group Name
              </Label>
              <Input
                value={groupName}
                maxLength={80}
                onChange={(e) => onGroupNameChange(e.target.value)}
                placeholder="Corsair Vanguard, Fleet Command..."
                className="h-9 text-xs font-mono spa-input-skin-sm text-[#f4f5f0]"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label className="text-[10px] font-mono uppercase text-slate-400">
                Add Friends ({selectedMemberIds.length} selected)
              </Label>
              {friendsOverview.friends.length === 0 ? (
                <div className="text-[11px] font-mono text-slate-500 py-2">
                  No friends added yet — you can invite commanders later from the Inspector.
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto flex flex-col gap-1 pr-1">
                  {friendsOverview.friends.map((f) => {
                    const picked = selectedMemberIds.includes(f.playerId);
                    return (
                      <button
                        key={f.playerId}
                        type="button"
                        onClick={() => onToggleMemberId(f.playerId)}
                        className={cn(
                          'flex items-center justify-between px-2.5 py-1.5 spa-chamfer-sm border text-xs font-mono cursor-pointer',
                          picked
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                            : 'bg-slate-950/80 border-slate-800 text-slate-300'
                        )}
                      >
                        <span className="truncate">{f.username}</span>
                        {picked && <Check className="size-3.5 text-cyan-300 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <ChamferButton
              type="submit"
              variant="primary"
              size="md"
              disabled={!groupName.trim() || submittingCreate}
            >
              <Plus className="size-4" />
              <span>{submittingCreate ? 'Creating...' : 'Create Group'}</span>
            </ChamferButton>
          </form>
        </TacticalFrame>
      </DialogContent>
    </Dialog>

    {/* Start Battle Party Dialog */}
    <Dialog open={createPartyOpen} onOpenChange={onCreatePartyOpenChange}>
      <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="amber"
          contentClassName="p-5 gap-4"
        >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-amber-300">
              Squad Telemetry
            </DialogDescription>
            <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-slate-100">
              Form a Battle Party
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={onSubmitCreateParty} className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">
                Party Name
              </Label>
              <Input
                value={partyName}
                maxLength={60}
                onChange={(e) => onPartyNameChange(e.target.value)}
                placeholder="Strike Squad"
                className="h-9 text-xs font-mono spa-input-skin-sm text-[#f4f5f0]"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-mono uppercase text-slate-400">
                Max Squad Size
              </span>
              <div className="flex items-center gap-1">
                {[2, 4, 6, 8].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onPartyMaxMembersChange(sz)}
                    className={cn(
                      'px-2.5 py-1 spa-chamfer-sm border font-mono text-[11px] cursor-pointer',
                      partyMaxMembers === sz
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    )}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <ChamferButton
              type="submit"
              variant="primary"
              size="md"
              disabled={submittingCreate}
            >
              <Users className="size-4" />
              <span>{submittingCreate ? 'Forming Party...' : 'Create Party'}</span>
            </ChamferButton>
          </form>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  </>
);
