// src/components/system/ServerEndpointPicker.tsx
// Runtime server endpoint selector allowing admin/dev clients to target the
// Live Server, Raspberry Pi, Local Dev, or any custom HTTP/HTTPS backend URL.
// Player-only builds render a locked read-only uplink display.
import React, { useEffect, useState } from 'react';
import { Check, Lock, RefreshCw } from 'lucide-react';
import { deriveWsBaseUrl } from '../../config';
import { useServerConfig } from '../../hooks/useServerConfig';
import { Input } from '@/components/ui/input';
import { ChamferButton, TelemetryWell } from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';

export interface ServerEndpointPickerProps {
  compact?: boolean;
  onEndpointChanged?: (nextApiBaseUrl: string) => void;
}

export const ServerEndpointPicker: React.FC<ServerEndpointPickerProps> = ({
  compact = false,
  onEndpointChanged,
}) => {
  const {
    apiBaseUrl,
    wsBaseUrl,
    defaultApiBaseUrl,
    isCustom,
    isLocked,
    presets,
    setServerUrl,
    resetServerUrl,
  } = useServerConfig();

  const [draft, setDraft] = useState<string>(apiBaseUrl);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraft(apiBaseUrl);
  }, [apiBaseUrl]);

  if (!__ENABLE_ADMIN_TOOLS__ || isLocked) {
    return (
      <div className={`flex flex-col ${compact ? 'gap-2' : 'gap-2.5'}`}>
        <TelemetryWell
          tone="cyan"
          contentClassName={compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
              Live Server
            </span>
            <span className="inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-[var(--spa-emerald)] shrink-0">
              <Lock className="size-3" />
              <span>Official</span>
            </span>
          </div>
          <div className="text-[11px] font-mono text-[var(--spa-text-primary)] truncate mt-0.5">
            {apiBaseUrl}
          </div>
        </TelemetryWell>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
          <span className="text-[var(--spa-text-secondary)] truncate">
            WS: <span className="text-[var(--spa-emerald)]">{wsBaseUrl}</span>
          </span>
          <span className="text-[var(--spa-text-muted)]">Locked to official server</span>
        </div>
      </div>
    );
  }

  const applyUrl = (raw: string) => {
    setError(null);
    setSavedNotice(null);
    try {
      const next = setServerUrl(raw);
      setDraft(next);
      setSavedNotice('Uplink updated');
      onEndpointChanged?.(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid server URL');
    }
  };

  const handleReset = () => {
    setError(null);
    const next = resetServerUrl();
    setDraft(next);
    setSavedNotice('Reset to default');
    onEndpointChanged?.(next);
  };

  const dirty = draft.trim().replace(/\/+$/, '') !== apiBaseUrl;

  return (
    <div className={`flex flex-col ${compact ? 'gap-2' : 'gap-3'}`}>
      {/* Quick Presets */}
      <div
        className={
          compact
            ? 'grid grid-cols-2 gap-2'
            : 'grid grid-cols-1 sm:grid-cols-3 gap-2'
        }
      >
        {presets.map((preset, index) => {
          const active = apiBaseUrl === preset.apiBaseUrl;
          const spanFullCompact = compact && presets.length % 2 === 1 && index === 0;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyUrl(preset.apiBaseUrl)}
              className={`text-left spa-chamfer-sm border spa-snap cursor-pointer ${
                spanFullCompact ? 'col-span-2 ' : ''
              }${compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'} ${
                active
                  ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)] text-[var(--spa-text-primary)]'
                  : 'spa-surface-well border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                  {preset.label}
                </span>
                {active && <Check className="size-3 text-[var(--spa-emerald)] shrink-0" />}
              </div>
              <div className="text-[10px] font-mono text-[var(--spa-text-muted)] truncate mt-0.5">
                {preset.apiBaseUrl.replace(/^https?:\/\//, '')}
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom URL Input */}
      <div className="flex items-center gap-2">
        <Input
          type="text"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            setError(null);
            setSavedNotice(null);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              applyUrl(draft);
            }
          }}
          placeholder="https://spa.streetcode101.com"
          aria-label="Backend server URL"
          className="flex-1 min-w-0 h-8 spa-surface-well border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)] text-xs font-mono"
        />
        <ChamferButton
          type="button"
          variant="primary"
          size="sm"
          onClick={() => applyUrl(draft)}
          disabled={!dirty && !error}
          className="shrink-0"
        >
          Apply
        </ChamferButton>
        {isCustom && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  aria-label={`Reset to build default (${defaultApiBaseUrl})`}
                  onClick={handleReset}
                  className="size-8 inline-flex items-center justify-center spa-chamfer-sm bg-[rgba(8,12,22,0.88)] border border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] spa-snap cursor-pointer shrink-0"
                />
              }
            >
              <RefreshCw className="size-3.5" />
            </TooltipTrigger>
            <TooltipContent side="top" className="font-mono text-[10px]">
              Reset to build default ({defaultApiBaseUrl})
            </TooltipContent>
          </Tooltip>
        )}
      </div>

      {/* Live Derived Endpoints & Feedback */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
        <span className="text-slate-400 truncate">
          WS:{' '}
          <span className="text-emerald-300/90">
            {dirty ? deriveWsBaseUrl(draft) : wsBaseUrl}
          </span>
        </span>
        {error ? (
          <span className="text-rose-300">{error}</span>
        ) : savedNotice ? (
          <span className="text-emerald-300">{savedNotice}</span>
        ) : (
          <span className="text-slate-500">
            {isCustom ? 'Custom override active' : 'Build default'}
          </span>
        )}
      </div>
    </div>
  );
};
