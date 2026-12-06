// src/components/common/DiagnosticsTelemetryModal.tsx
// Non-blocking draggable floating telemetry window mounted at shell level so players/admins
// can keep hovering menus, opening dialogs, and watching active matches while inspecting live metrics.
import React, { useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { FloatingWindow } from './FloatingWindow';
import { DiagnosticsTelemetryPanel } from '../system/DiagnosticsTelemetryPanel';

export interface DiagnosticsTelemetryModalProps {
  boundsRef: React.RefObject<HTMLElement | null>;
  isAdmin: boolean;
}

export const DiagnosticsTelemetryModal: React.FC<DiagnosticsTelemetryModalProps> = ({
  boundsRef,
  isAdmin,
}) => {
  const open = useDiagnosticsModalStore((s) => s.open);
  const closeModal = useDiagnosticsModalStore((s) => s.closeModal);
  const [expanded, setExpanded] = useState<boolean>(false);

  if (!open) return null;

  return (
    <TooltipProvider delay={150}>
      <FloatingWindow
        title="Diagnostic Telemetry"
        subtitle={
          isAdmin
            ? 'Client UI · Cloudflare Tunnel · Pi 5 Backend'
            : 'Client UI · Cloudflare Tunnel · Match WS'
        }
        badge={
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? 'Compact telemetry window' : 'Expand telemetry window'}
            title={expanded ? 'Compact view' : 'Expand view'}
            className="h-5 w-5 bg-white/[0.04] hover:bg-white/[0.12] border-white/15 text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            {expanded ? <Minimize2 className="size-2.5" /> : <Maximize2 className="size-2.5" />}
          </Button>
        }
        accentColor="#22d3ee"
        isOpen={open}
        onClose={closeModal}
        defaultAnchor="top-right"
        defaultOffset={{ x: 16, y: 54 }}
        boundsRef={boundsRef}
        zIndex={60}
        widthClass={expanded ? 'w-[680px] max-w-[calc(100vw-24px)]' : 'w-[440px] max-w-[calc(100vw-24px)]'}
        maxHeightClass="max-h-[calc(100vh-76px)]"
      >
        <DiagnosticsTelemetryPanel isAdmin={isAdmin} compact={!expanded} />
      </FloatingWindow>
    </TooltipProvider>
  );
};
