// src/components/system/developerSettings/cards/TelemetryCard.tsx
import React from 'react';
import { Activity } from 'lucide-react';
import { useDiagnosticsModalStore } from '../../../../services/diagnosticsCollector';
import { ChamferButton, TacticalFrame, TelemetryWell } from '@/components/ui/tactical';
import { DiagnosticsTelemetryPanel } from '../../DiagnosticsTelemetryPanel';
import { getTelemetryVisibility } from '../searchUtils';

export interface TelemetryCardProps {
  normalizedFilter: string;
  isAdmin?: boolean;
}

export const TelemetryCard: React.FC<TelemetryCardProps> = ({
  normalizedFilter,
  isAdmin = false,
}) => {
  const diagnosticsModalOpen = useDiagnosticsModalStore((s) => s.open);
  const openDiagnosticsModal = useDiagnosticsModalStore((s) => s.openModal);
  const closeDiagnosticsModal = useDiagnosticsModalStore((s) => s.closeModal);

  if (!getTelemetryVisibility(normalizedFilter)) return null;

  return (
    <TacticalFrame
      uiId="dev.telemetry_card"
      variant="telemetry"
      chamfer="md"
      accent="cyan"
      className="lg:col-span-2"
      contentClassName="p-5 gap-4"
    >
      <div className="border-b border-[var(--spa-border-dim)] pb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-lg font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] leading-none flex items-center gap-2">
            <Activity className="size-4 text-[var(--spa-cyan)]" />
            <span>Live Diagnostic Telemetry</span>
          </h2>
          <p className="text-xs text-[var(--spa-text-secondary)] mt-1">
            Real-time UI hover/main-thread health, Cloudflare Tunnel RTT &amp; API waterfall,
            Match WS stream, and Raspberry Pi 5 server vitals.
          </p>
        </div>
        <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm text-[10px] font-mono bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] shrink-0">
          {isAdmin ? 'Admin Full Telemetry' : 'Client + Ping Telemetry'}
        </span>
      </div>

      {diagnosticsModalOpen ? (
        <TelemetryWell
          tone="cyan"
          contentClassName="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs text-[var(--spa-text-secondary)]"
        >
          <span>
            Floating Diagnostic Telemetry Window is currently active (embedded polling paused to
            prevent duplicate requests).
          </span>
          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            onClick={closeDiagnosticsModal}
            className="shrink-0"
          >
            Dock Back Here
          </ChamferButton>
        </TelemetryWell>
      ) : (
        <DiagnosticsTelemetryPanel
          isAdmin={isAdmin}
          onOpenFloatingModal={openDiagnosticsModal}
        />
      )}
    </TacticalFrame>
  );
};
