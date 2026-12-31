// src/components/admin/spaAdmin/rulesets/RulesetProfileBar.tsx
// Sticky ruleset profile selector, profile name input, clone popover, activate & delete controls.
import React from 'react';
import { Check, Copy, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { SPARuleset } from '../../../../services/spaService';
import { cn } from '@/lib/utils';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ConfigHelpTrigger, useConfigFieldHighlight } from '../../../common/VariableInfoModal';
import { DeckButton, DeckIconButton, TacticalSelect } from '../../ui';
import type { SelectOpt } from '../spaAdminUtils';

const ProfileNameInputField: React.FC<{
  value: string;
  dirty: boolean;
  onChange: (next: string) => void;
  onUndo?: () => void;
}> = ({ value, dirty, onChange, onUndo }) => {
  const { highlightClass } = useConfigFieldHighlight('name');
  return (
    <div
      data-config-field="name"
      className={cn(
        'flex items-center gap-1.5 flex-1 min-w-[180px] max-w-[340px]',
        highlightClass
      )}
    >
      <div className="relative flex-1 min-w-0 flex items-center">
        <input
          type="text"
          maxLength={96}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Profile Name"
          placeholder="Ruleset Profile Name..."
          className={cn(
            'spa-input-deck h-8 w-full px-2.5 text-xs font-display font-bold uppercase tracking-wide',
            dirty && 'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
          )}
        />
      </div>
      {dirty && onUndo && (
        <button
          type="button"
          title="Undo profile name change"
          onClick={onUndo}
          className="inline-flex h-8 w-8 items-center justify-center rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] hover:bg-[var(--spa-amber)] hover:text-[#06070a] spa-snap cursor-pointer shrink-0"
        >
          <RotateCcw className="size-3.5" />
        </button>
      )}
      <ConfigHelpTrigger fieldKey="name" />
    </div>
  );
};

export interface RulesetProfileBarProps {
  rulesetDraft: SPARuleset;
  savedRuleset: SPARuleset | null;
  rulesetOptions: SelectOpt[];
  savingRuleset: boolean;
  clonePopoverOpen: boolean;
  cloneName: string;
  onClonePopoverOpenChange: (open: boolean) => void;
  onCloneNameChange: (name: string) => void;
  onSelectProfile: (rulesetId: number) => void;
  onNameChange: (nextName: string) => void;
  onUndoName?: () => void;
  onCloneSubmit: () => void;
  onRequestActivate: () => void;
  onRequestDelete: () => void;
  isAdmin?: boolean;
  canMutate?: boolean;
  isDraftLane?: boolean;
}

export const RulesetProfileBar: React.FC<RulesetProfileBarProps> = ({
  rulesetDraft,
  savedRuleset,
  rulesetOptions,
  savingRuleset,
  clonePopoverOpen,
  cloneName,
  onClonePopoverOpenChange,
  onCloneNameChange,
  onSelectProfile,
  onNameChange,
  onUndoName,
  onCloneSubmit,
  onRequestActivate,
  onRequestDelete,
  isAdmin = true,
  canMutate = true,
  isDraftLane = false,
}) => {
  const nameDirty = Boolean(savedRuleset && rulesetDraft.name !== savedRuleset.name);

  return (
    <div className="shrink-0 z-20 min-h-12 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-4 py-2 flex flex-wrap items-center gap-2.5">
      <div
        data-config-field="rulesetId"
        className="flex items-center gap-1.5 min-w-[230px]"
      >
        <span className="font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] shrink-0">
          [PROFILE]
        </span>
        <div className="flex-1 min-w-[180px]">
          <TacticalSelect
            size="md"
            value={String(rulesetDraft.rulesetId)}
            options={rulesetOptions.map((o) => ({
              value: o.value,
              label: o.label,
              colorDot: o.dotColor,
            }))}
            onValueChange={(val) => onSelectProfile(Number(val))}
            ariaLabel="Ruleset Profile"
            accent="amber"
          />
        </div>
        <ConfigHelpTrigger fieldKey="rulesetId" />
      </div>

      <ProfileNameInputField
        value={rulesetDraft.name}
        dirty={nameDirty}
        onChange={onNameChange}
        onUndo={onUndoName}
      />

      <div
        data-config-field="isActive"
        className="ml-auto flex flex-wrap items-center gap-2"
      >
        {/* Clone Profile Popover */}
        {(isAdmin || isDraftLane) && (
          <Popover open={clonePopoverOpen} onOpenChange={onClonePopoverOpenChange}>
            <PopoverTrigger
              render={
                <DeckButton
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={savingRuleset}
                />
              }
            >
              <Copy className="size-3.5" />
              <span>Clone</span>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={6}
              className="z-[110] w-72 rounded-none border-2 border-[var(--spa-border-bright)] bg-[var(--spa-surface-bulkhead)] p-3 shadow-[4px_4px_0px_#000000]"
            >
              <div className="flex flex-col gap-2">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                  [CLONE AS NEW PROFILE]
                </div>
                <input
                  type="text"
                  maxLength={96}
                  value={cloneName}
                  onChange={(e) => onCloneNameChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onCloneSubmit();
                    }
                  }}
                  placeholder={`${rulesetDraft.name} Copy`}
                  aria-label="Clone Profile Name"
                  className="spa-input-deck h-8 w-full px-2.5 text-xs"
                />
                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <DeckButton
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => onClonePopoverOpenChange(false)}
                  >
                    Cancel
                  </DeckButton>
                  <DeckButton
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={savingRuleset}
                    onClick={onCloneSubmit}
                  >
                    <Plus className="size-3" />
                    <span>Create Clone</span>
                  </DeckButton>
                </div>
              </div>
            </PopoverContent>
          </Popover>
        )}

        {!isDraftLane && isAdmin && !rulesetDraft.isActive ? (
          <DeckButton
            type="button"
            variant="emerald"
            size="md"
            disabled={savingRuleset}
            onClick={onRequestActivate}
          >
            <Check className="size-3.5" />
            <span>Set Active</span>
          </DeckButton>
        ) : !isDraftLane && rulesetDraft.isActive ? (
          <span className="inline-flex h-8 items-center gap-1.5 px-2.5 rounded-none border-2 border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
            <Check className="size-3.5" />
            <span>LIVE ACTIVE</span>
          </span>
        ) : null}

        {canMutate && !rulesetDraft.isActive && (
          <DeckIconButton
            type="button"
            variant="danger"
            size="md"
            disabled={savingRuleset}
            ariaLabel="Delete Inactive Profile"
            title="Delete Inactive Profile"
            onClick={onRequestDelete}
          >
            <Trash2 className="size-3.5" />
          </DeckIconButton>
        )}
      </div>
    </div>
  );
};
