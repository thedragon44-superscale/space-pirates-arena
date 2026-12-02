// src/components/system/ServerEndpointPicker.tsx
// Runtime server endpoint selector allowing compiled desktop clients to target
// Raspberry Pi, Local Dev, or any custom HTTP/HTTPS backend URL without rebuilding.
import React, { useEffect, useState } from 'react';
import { deriveWsBaseUrl } from '../../config';
import { useServerConfig } from '../../hooks/useServerConfig';
import { IconCheck, IconRefresh } from '../common/TacticalIcons';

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
      <div className="grid grid-cols-2 gap-2">
        {presets.map((preset) => {
          const active = apiBaseUrl === preset.apiBaseUrl;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyUrl(preset.apiBaseUrl)}
              className={`text-left rounded-xl border transition-all cursor-pointer ${
                compact ? 'px-2.5 py-2' : 'px-3.5 py-2.5'
              } ${
                active
                  ? 'bg-cyan-500/16 border-cyan-400/70 text-white shadow-[0_0_16px_rgba(34,211,238,0.16)]'
                  : 'bg-white/[0.025] border-white/[0.08] text-slate-300 hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
                  {preset.label}
                </span>
                {active && <IconCheck size={12} className="text-emerald-300 shrink-0" />}
              </div>
              <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                {preset.apiBaseUrl.replace(/^https?:\/\//, '')}
              </div>
            </button>
          );
        })}
      </div>

      {/* Custom URL Input */}
      <div className="flex items-center gap-2">
        <input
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
          placeholder="http://streetcode101.local:8080"
          aria-label="Backend server URL"
          className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-[#040814]/90 border border-white/10 focus:border-cyan-400/70 focus:outline-none text-slate-100 placeholder:text-slate-600 text-xs font-mono transition"
        />
        <button
          type="button"
          onClick={() => applyUrl(draft)}
          disabled={!dirty && !error}
          className="px-3 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition shrink-0"
        >
          Apply
        </button>
        {isCustom && (
          <button
            type="button"
            onClick={handleReset}
            title={`Reset to build default (${defaultApiBaseUrl})`}
            className="p-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-slate-300 cursor-pointer transition shrink-0"
          >
            <IconRefresh size={13} />
          </button>
        )}
      </div>

      {/* Live Derived Endpoints & Feedback */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
        <span className="text-slate-400 truncate">
          WS: <span className="text-emerald-300/90">{dirty ? deriveWsBaseUrl(draft) : wsBaseUrl}</span>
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
