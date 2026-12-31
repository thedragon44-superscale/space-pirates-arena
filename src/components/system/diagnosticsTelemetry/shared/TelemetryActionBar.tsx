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
import { Badge } from '@/components/ui/badge';
import { ChamferButton } from '@/components/ui/tactical';
import { fmtMs } from '../formatters';

export interface TelemetryActionBarProps {
  isAdmin: boolean;
  compact?: boolean;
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
  compact = false,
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
    <div
      className={cn(
        'border-b border-white/[0.08] flex flex-col gap-2',
        compact ? 'px-4 py-2.5' : 'pb-2.5'
      )}
    >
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
          <Badge size="xs" variant="muted" className="shrink-0 spa-tabular">
            poll {fmtMs(backendFetchMs)}
          </Badge>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <ChamferButton
          type="button"
          variant="telemetry"
          size="xs"
          onClick={onTogglePaused}
        >
          {paused ? <Play className="size-3 shrink-0" /> : <Pause className="size-3 shrink-0" />}
          <span>{paused ? 'Resume' : 'Pause'}</span>
        </ChamferButton>
        <ChamferButton
          type="button"
          variant="telemetry"
          size="xs"
          disabled={pollingNow}
          onClick={onPoll}
        >
          <RefreshCw className={cn('size-3 shrink-0', pollingNow && 'opacity-50')} />
          <span>Poll</span>
        </ChamferButton>
        <ChamferButton
          type="button"
          variant="telemetry"
          size="xs"
          onClick={onClear}
        >
          <Trash2 className="size-3 shrink-0" />
          <span>Clear</span>
        </ChamferButton>
        <ChamferButton
          type="button"
          variant="telemetry"
          size="xs"
          onClick={() => void handleCopyReport()}
        >
          {copied ? (
            <Check className="size-3 shrink-0 text-[var(--spa-emerald)]" />
          ) : (
            <Copy className="size-3 shrink-0 text-[var(--spa-cyan)]" />
          )}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </ChamferButton>
        {onOpenFloatingModal && (
          <ChamferButton
            type="button"
            variant="primary"
            size="xs"
            onClick={onOpenFloatingModal}
          >
            <Activity className="size-3 shrink-0" />
            <span>Pop Out</span>
          </ChamferButton>
        )}
      </div>
    </div>
  );
};
