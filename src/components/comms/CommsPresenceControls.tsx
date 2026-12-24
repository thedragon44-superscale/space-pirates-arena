// src/components/comms/CommsPresenceControls.tsx
// Presence indicator dot + header popover for status, custom status, DM privacy, and E2EE opt-in.
import React, { useEffect, useState } from 'react';
import { Check, Lock, Settings2, Shield } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ChamferButton } from '@/components/ui/tactical';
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
      'inline-block rounded-full shrink-0',
      size === 'sm' ? 'size-2' : 'size-2.5',
      presenceDotClass(state),
      className
    )}
  />
);

const STATUS_OPTIONS: Array<{ value: PresencePreference; label: string; dot: string }> = [
  { value: 'online', label: 'Online', dot: 'bg-emerald-400' },
  { value: 'away', label: 'Away', dot: 'bg-amber-400' },
  { value: 'dnd', label: 'Do Not Disturb', dot: 'bg-rose-500' },
  { value: 'invisible', label: 'Appear Offline', dot: 'bg-slate-500' },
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

      <PopoverContent align="end" className="w-72 p-3 gap-3 border border-[var(--spa-border-cyan)]">
        <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-2">
          <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-100">
            Status & Privacy
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            {wsConnected ? 'Live' : 'Reconnecting'}
          </span>
        </div>

        {/* Presence Preference */}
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
                  'flex items-center gap-1.5 px-2 py-1.5 spa-chamfer-sm border text-[11px] font-mono cursor-pointer spa-snap',
                  active
                    ? 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-cyan)] text-slate-100'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-600'
                )}
              >
                <span className={cn('size-2 rounded-full shrink-0', opt.dot)} />
                <span className="truncate">{opt.label}</span>
                {active && <Check className="size-3 ml-auto text-cyan-400 shrink-0" />}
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
          <Label className="text-[10px] font-mono uppercase text-slate-400">Custom Status</Label>
          <div className="flex items-center gap-1.5">
            <Input
              value={customDraft}
              maxLength={140}
              onChange={(e) => setCustomDraft(e.target.value)}
              placeholder="LFG 2v2, trading pilots..."
              className="h-7 text-[11px] font-mono bg-slate-950 border-slate-700"
            />
            <ChamferButton type="submit" variant="telemetry" size="xs" disabled={saving}>
              Save
            </ChamferButton>
          </div>
        </form>

        {/* DM Privacy */}
        <div className="flex flex-col gap-1.5 pt-1 border-t border-[var(--spa-border-dim)]">
          <Label className="text-[10px] font-mono uppercase text-slate-400 flex items-center gap-1">
            <Shield className="size-3 text-cyan-400" />
            <span>Direct Messages From</span>
          </Label>
          <div className="grid grid-cols-2 gap-1.5">
            {(['everyone', 'friends_only'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                disabled={saving}
                onClick={() => void applyPatch({ dmPrivacy: mode })}
                className={cn(
                  'px-2 py-1 spa-chamfer-sm border text-[10px] font-mono uppercase cursor-pointer',
                  currentPrivacy === mode
                    ? 'bg-[rgba(0,229,255,0.14)] border-[var(--spa-cyan)] text-cyan-200'
                    : 'bg-slate-950/70 border-slate-800 text-slate-400 hover:border-slate-600'
                )}
              >
                {mode === 'everyone' ? 'Everyone' : 'Friends Only'}
              </button>
            ))}
          </div>
        </div>

        {/* Opt-In E2EE Status */}
        <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--spa-border-dim)]">
          <div className="min-w-0">
            <div className="text-[10px] font-mono uppercase text-emerald-300 flex items-center gap-1">
              <Lock className="size-3" />
              <span>Opt-In E2EE Secret DMs</span>
            </div>
            <div className="text-[10px] font-mono text-slate-500 truncate">
              {hasLocalE2EE ? 'Key Vault Unlocked' : 'Standard TLS active · E2EE optional'}
            </div>
          </div>
          {onOpenE2EESetup && (
            <ChamferButton
              type="button"
              variant={hasLocalE2EE ? 'ghost' : 'telemetry'}
              size="xs"
              onClick={() => {
                setOpen(false);
                onOpenE2EESetup();
              }}
            >
              {hasLocalE2EE ? 'Vault' : 'Opt In'}
            </ChamferButton>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};
