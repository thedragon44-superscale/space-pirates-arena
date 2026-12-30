// src/components/comms/CommsPresenceControls.tsx
// Presence indicator dot + header popover for status, custom status, DM privacy, and E2EE opt-in.
import React, { useEffect, useState } from 'react';
import { Check, Lock, Settings2, Shield } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  type DMPrivacy,
  type EffectivePresence,
  type PresencePreference,
  updateSocialSettings,
  useCommsRealtimeStore,
} from '../../services/commsSocialService';
import { cn } from '@/lib/utils';

export function formatPresenceLabel(state?: string): string {
  switch (state) {
    case 'online':
      return 'Online';
    case 'away':
      return 'Away';
    case 'dnd':
      return 'Do Not Disturb';
    case 'in_lobby':
      return 'In Lobby';
    case 'in_match':
      return 'In Match';
    case 'invisible':
      return 'Invisible';
    default:
      return 'Offline';
  }
}

export function presenceDotClass(state?: string): string {
  switch (state) {
    case 'online':
      return 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.75)]';
    case 'in_lobby':
      return 'bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.75)]';
    case 'in_match':
      return 'bg-violet-400 shadow-[0_0_6px_rgba(167,139,250,0.75)]';
    case 'away':
      return 'bg-amber-400';
    case 'dnd':
      return 'bg-rose-500';
    default:
      return 'bg-slate-600';
  }
}

export const PresenceDot: React.FC<{
  state?: EffectivePresence | string;
  size?: 'sm' | 'md';
  className?: string;
}> = ({ state, size = 'sm', className }) => (
  <span
    title={formatPresenceLabel(state)}
    className={cn(
      'inline-block rounded-[1px] shrink-0',
      size === 'sm' ? 'size-2' : 'size-2.5',
      presenceDotClass(state),
      className
    )}
  />
);

const STATUS_OPTIONS: Array<{
  value: PresencePreference;
  label: string;
  dot: string;
  activeClass: string;
  checkClass: string;
}> = [
  {
    value: 'online',
    label: 'Online',
    dot: 'bg-emerald-400',
    activeClass:
      'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-text-primary)]',
    checkClass: 'text-[var(--spa-cyan)]',
  },
  {
    value: 'away',
    label: 'Away',
    dot: 'bg-amber-400',
    activeClass:
      'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] text-[var(--spa-amber-hot)]',
    checkClass: 'text-[var(--spa-amber-hot)]',
  },
  {
    value: 'dnd',
    label: 'Do Not Disturb',
    dot: 'bg-rose-500',
    activeClass:
      'bg-[var(--spa-danger-dim)] border-[var(--spa-border-danger)] text-rose-200',
    checkClass: 'text-rose-300',
  },
  {
    value: 'invisible',
    label: 'Appear Offline',
    dot: 'bg-slate-500',
    activeClass:
      'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-text-primary)]',
    checkClass: 'text-[var(--spa-cyan)]',
  },
];

export interface CommsPresencePopoverProps {
  onOpenE2EESetup?: () => void;
  hasLocalE2EE?: boolean;
}

export const CommsPresencePopover: React.FC<CommsPresencePopoverProps> = ({
  onOpenE2EESetup,
  hasLocalE2EE = false,
}) => {
  const mySettings = useCommsRealtimeStore((s) => s.mySettings);
  const setMySettings = useCommsRealtimeStore((s) => s.setMySettings);
  const wsConnected = useCommsRealtimeStore((s) => s.wsConnected);

  const [open, setOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && mySettings) {
      setCustomDraft(mySettings.customStatus || '');
    }
  }, [open, mySettings]);

  const currentPref: PresencePreference = mySettings?.presenceStatus ?? 'online';
  const currentPrivacy: DMPrivacy = mySettings?.dmPrivacy ?? 'everyone';
  const effectiveDisplay = !wsConnected
    ? 'offline'
    : currentPref === 'invisible'
      ? 'offline'
      : mySettings?.activityStatus || currentPref;

  const applyPatch = async (patch: Parameters<typeof updateSocialSettings>[0]) => {
    setSaving(true);
    try {
      const updated = await updateSocialSettings(patch);
      setMySettings(updated);
    } catch {
      // Non-fatal
    } finally {
      setSaving(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className="inline-flex items-center gap-1.5 h-6 px-2 spa-chamfer-sm border border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-cyan)] text-[10px] font-mono text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer"
        title="Presence, Status & Privacy Settings"
      >
        <PresenceDot state={effectiveDisplay} />
        <span className="hidden sm:inline">{formatPresenceLabel(effectiveDisplay)}</span>
        <Settings2 className="size-3 opacity-75" />
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={6}
        frameless
        className="w-[312px] sm:w-[328px] max-h-[min(80vh,520px)] p-0 border-0 bg-transparent shadow-none"
      >
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="cyan"
          className="w-full max-h-[min(80vh,520px)] shadow-[0_18px_48px_rgba(0,0,0,0.92)]"
          contentClassName="p-4 flex flex-col gap-3.5 overflow-y-auto bg-[#070b14]"
        >
          {/* Header Row */}
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--spa-border-dim)]">
            <span className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)]">
              Status &amp; Privacy
            </span>
            <span
              className={cn(
                'spa-comms-chip px-1.5 py-0.5 text-[9px] uppercase shrink-0',
                wsConnected
                  ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                  : 'border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] bg-[var(--spa-amber-dim)]'
              )}
            >
              {wsConnected ? 'Live' : 'Sync'}
            </span>
          </div>

          {/* Presence Preference (2x2 Grid) */}
          <div className="grid grid-cols-2 gap-1.5">
            {STATUS_OPTIONS.map((opt) => {
              const active = currentPref === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={saving}
                  onClick={() => void applyPatch({ presenceStatus: opt.value })}
                  className={cn(
                    'flex items-center gap-1.5 h-8 px-2.5 spa-chamfer-sm border text-[11px] font-mono cursor-pointer spa-snap min-w-0',
                    active
                      ? opt.activeClass
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-cyan)]'
                  )}
                >
                  <span className={cn('size-2 rounded-[1px] shrink-0', opt.dot)} />
                  <span className="truncate">{opt.label}</span>
                  {active && (
                    <Check className={cn('size-3 ml-auto shrink-0', opt.checkClass)} />
                  )}
                </button>
              );
            })}
          </div>

          {/* Custom Status */}
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void applyPatch({ customStatus: customDraft });
            }}
          >
            <Label className="text-[10px] font-mono uppercase text-[var(--spa-text-secondary)]">
              Custom Status
            </Label>
            <div className="flex items-center gap-1.5">
              <Input
                value={customDraft}
                maxLength={140}
                onChange={(e) => setCustomDraft(e.target.value)}
                placeholder="LFG 2v2, trading pilots..."
                className="h-8 flex-1 min-w-0 text-[11px] font-mono spa-input-deck"
              />
              <ChamferButton
                type="submit"
                variant="telemetry"
                size="xs"
                disabled={saving}
                className="h-8 shrink-0"
              >
                Save
              </ChamferButton>
            </div>
          </form>

          {/* Direct Messages Privacy */}
          <div className="flex flex-col gap-1.5 pt-2.5 border-t border-[var(--spa-border-dim)]">
            <Label className="text-[10px] font-mono uppercase text-[var(--spa-text-secondary)] flex items-center gap-1">
              <Shield className="size-3 text-[var(--spa-cyan)] shrink-0" />
              <span>Direct Messages From</span>
            </Label>
            <div className="grid grid-cols-2 gap-1 p-0.5 spa-comms-segment-bar spa-chamfer-sm">
              {(['everyone', 'friends_only'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={saving}
                  onClick={() => void applyPatch({ dmPrivacy: mode })}
                  className={cn(
                    'h-8 px-2 border text-[10px] font-mono uppercase cursor-pointer spa-snap',
                    currentPrivacy === mode
                      ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-border-cyan)] text-[var(--spa-cyan-hot)] font-bold'
                      : 'border-transparent text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                  )}
                >
                  {mode === 'everyone' ? 'Everyone' : 'Friends Only'}
                </button>
              ))}
            </div>
          </div>

          {/* Opt-In E2EE Secret DMs Footer */}
          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[var(--spa-border-dim)]">
            <div className="min-w-0 flex flex-col gap-0.5">
              <div className="text-[10px] font-mono uppercase text-[var(--spa-emerald)] flex items-center gap-1">
                <Lock className="size-3 shrink-0" />
                <span className="truncate">Opt-In E2EE Secret DMs</span>
              </div>
              <div className="text-[10px] font-mono text-[var(--spa-text-muted)] truncate">
                {hasLocalE2EE ? 'Key vault unlocked' : 'Standard TLS active · E2EE optional'}
              </div>
            </div>
            {onOpenE2EESetup && (
              <ChamferButton
                type="button"
                variant={hasLocalE2EE ? 'ghost' : 'telemetry'}
                size="xs"
                className="shrink-0"
                onClick={() => {
                  setOpen(false);
                  onOpenE2EESetup();
                }}
              >
                {hasLocalE2EE ? 'Vault' : 'Opt In'}
              </ChamferButton>
            )}
          </div>
        </TacticalFrame>
      </PopoverContent>
    </Popover>
  );
};
