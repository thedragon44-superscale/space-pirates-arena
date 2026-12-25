// src/components/system/diagnosticsTelemetry/shared/TelemetryActionBar.tsx
import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Check,
  Copy,
  Pause,
  Play,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { getApiBaseUrl } from '../../../../config';
import { cn } from '@/lib/utils';
import { ChamferButton, TelemetryWell } from '@/components/ui/tactical';
import { fmtMs } from '../formatters';

export interface TelemetryActionBarProps {
  isAdmin: boolean;
  paused: boolean;
  onTogglePaused: () => void;
  pollingNow: boolean;
  onPoll: () => void;
  onClear: () => void;
  onBuildReport: () => unknown;
  backendFetchMs: number | null;
  onOpenFloatingModal?: () => void;
}

export const TelemetryActionBar: React.FC<TelemetryActionBarProps> = ({
  isAdmin,
  paused,
  onTogglePaused,
  pollingNow,
  onPoll,
  onClear,
  onBuildReport,
  backendFetchMs,
  onOpenFloatingModal,
}) => {
  const [copied, setCopied] = useState<boolean>(false);
  const mountedRef = useRef<boolean>(true);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const handleCopyReport = async () => {
    const report = onBuildReport();
    try {
      await navigator.clipboard.writeText(JSON.stringify(report, null, 2));
      if (!mountedRef.current) return;
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) setCopied(false);
      }, 1800);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  return (
    <TelemetryWell contentClassName="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2">
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={cn(
            'size-2 shrink-0',
            paused ? 'bg-[var(--spa-text-muted)]' : 'bg-[var(--spa-emerald)]'
          )}
        />
        <span className="text-[10px] font-mono text-[var(--spa-text-secondary)] truncate">
          {getApiBaseUrl().replace(/^https?:\/\//, '')}
        </span>
        {backendFetchMs !== null && isAdmin && (
          <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.9)] border border-[var(--spa-border-dim)] text-[9px] font-mono text-[var(--spa-text-secondary)]">
            poll {fmtMs(backendFetchMs)}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <ChamferButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={onTogglePaused}
          className="bg-[var(--spa-border-dim)]"
        >
          {paused ? <Play className="size-3" /> : <Pause className="size-3" />}
          <span>{paused ? 'Resume' : 'Pause'}</span>
        </ChamferButton>
        <ChamferButton
          type="button"
          variant="ghost"
          size="xs"
          disabled={pollingNow}
          onClick={onPoll}
          className="bg-[var(--spa-border-dim)]"
        >
          <RefreshCw className={cn('size-3', pollingNow && 'opacity-50')} />
          <span>Poll</span>
        </ChamferButton>
        <ChamferButton
          type="button"
          variant="ghost"
          size="xs"
          onClick={onClear}
          className="bg-[var(--spa-border-dim)]"
        >
          <Trash2 className="size-3" />
          <span>Clear</span>
        </ChamferButton>
        <ChamferButton
          type="button"
          variant="telemetry"
          size="xs"
          onClick={() => void handleCopyReport()}
        >
          {copied ? (
            <Check className="size-3 text-[var(--spa-emerald)]" />
          ) : (
            <Copy className="size-3 text-[var(--spa-cyan)]" />
          )}
          <span>{copied ? 'Copied' : 'Copy JSON'}</span>
        </ChamferButton>
        {onOpenFloatingModal && (
          <ChamferButton
            type="button"
            variant="primary"
            size="xs"
            onClick={onOpenFloatingModal}
          >
            <Activity className="size-3" />
            <span>Pop Out</span>
          </ChamferButton>
        )}
      </div>
    </TelemetryWell>
  );
};
