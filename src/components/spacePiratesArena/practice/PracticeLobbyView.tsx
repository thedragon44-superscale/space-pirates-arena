// src/components/spacePiratesArena/practice/PracticeLobbyView.tsx
// Pre-match staging view for isolated single-player Practice Mode.
// Composes PracticeSectorPanel with full main-menu tactical UI parity
// (MenuSpaceBackdrop, CockpitCanopyOverlay, SecondaryWorkbenchBar, spa-rail-bottom-bg).
import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Crosshair,
  Play,
  Shield,
} from 'lucide-react';
import {
  PracticeDeployScope,
  type PracticeRoomConfigInput,
} from '../../../parsers/spacePiratesArenaCodec';
import type { MapDefinition } from '../../../services/mapService';
import type {
  SPAConfigSnapshot,
  SPAPlayerLoadout,
} from '../../../services/spaService';
import { MenuSpaceBackdrop } from '../../common/MenuSpaceBackdrop';
import {
  ChamferButton,
  CockpitCanopyOverlay,
  SecondaryWorkbenchBar,
} from '@/components/ui/tactical';
import { PracticeSectorPanel } from './PracticeSectorPanel';

export interface PracticeLobbyViewProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  initialArenaMaps: MapDefinition[];
  launching?: boolean;
  launchError?: string | null;
  onBackToLobby: () => void;
  onLaunchPractice: (cfg: PracticeRoomConfigInput, selectedMap: MapDefinition | null) => void;
}

export const PracticeLobbyView: React.FC<PracticeLobbyViewProps> = ({
  config,
  loadouts,
  initialArenaMaps,
  launching = false,
  launchError = null,
  onBackToLobby,
  onLaunchPractice,
}) => {
  const triggerLaunchRef = useRef<(() => void) | null>(null);
  const [summary, setSummary] = useState<{
    scope: PracticeDeployScope;
    squadCount: number;
    selectedMap: MapDefinition | null;
    canApply: boolean;
  }>({
    scope: PracticeDeployScope.SOLO,
    squadCount: 1,
    selectedMap: initialArenaMaps[0] ?? null,
    canApply: true,
  });

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-primary)]">
      <MenuSpaceBackdrop accentTint="amber" />
      <CockpitCanopyOverlay accent="amber" />

      <SecondaryWorkbenchBar
        accent="amber"
        left={
          <div className="flex items-center gap-2.5">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={onBackToLobby}
              className="h-7"
            >
              <ArrowLeft className="size-3.5" />
              <span>Arena Lobby</span>
            </ChamferButton>
            <div className="flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)]">
              <Crosshair className="size-4" />
              <span>Practice Mode Staging</span>
            </div>
          </div>
        }
        right={
          <div className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)]">
            Isolated 60Hz Sandbox · All Controls Inside Live Pause Menu (SHIFT)
          </div>
        }
      />

      <main className="relative z-10 flex-1 min-h-0 flex flex-col overflow-hidden px-1.5">
        <PracticeSectorPanel
          config={config}
          loadouts={loadouts}
          initialArenaMaps={initialArenaMaps}
          showInlineApplyBar={false}
          busy={launching}
          errorMessage={launchError}
          onApplyConfig={onLaunchPractice}
          onDraftSummaryChange={(next) => {
            triggerLaunchRef.current = next.triggerApply;
            if (
              next.scope !== summary.scope ||
              next.squadCount !== summary.squadCount ||
              next.selectedMap?.id !== summary.selectedMap?.id ||
              next.canApply !== summary.canApply
            ) {
              setSummary({
                scope: next.scope,
                squadCount: next.squadCount,
                selectedMap: next.selectedMap,
                canApply: next.canApply,
              });
            }
          }}
        />
      </main>

      <footer className="relative z-10 shrink-0 h-14 px-5 bg-[var(--spa-bg-obsidian)] flex items-center justify-between gap-3 overflow-hidden">
        <span aria-hidden="true" className="spa-rail-bottom-bg" />

        <div className="relative z-10 flex items-center gap-2 text-[11px] font-mono text-[var(--spa-text-secondary)] min-w-0">
          {launchError ? (
            <div className="relative h-8 px-6 inline-flex items-center font-mono text-[11px] text-[var(--spa-danger)]">
              <span aria-hidden="true" className="spa-alert-bay-bg" />
              <span className="relative z-10 truncate">{launchError}</span>
            </div>
          ) : (
            <>
              <Shield className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
              <span className="truncate">
                Sector:{' '}
                <strong className="text-white">{summary.selectedMap?.name ?? 'Default Arena'}</strong>{' '}
                · Scope:{' '}
                <strong className="text-[var(--spa-amber-hot)]">
                  {summary.scope === PracticeDeployScope.SOLO
                    ? 'SOLO UNIT'
                    : summary.scope === PracticeDeployScope.SQUAD
                    ? `SQUAD (${summary.squadCount})`
                    : 'FULL FLEET'}
                </strong>
              </span>
            </>
          )}
        </div>

        <ChamferButton
          type="button"
          variant="primary"
          size="md"
          disabled={!summary.canApply || launching}
          onClick={() => triggerLaunchRef.current?.()}
          className="relative z-10 shrink-0"
        >
          <Play className="size-3.5" />
          <span>{launching ? 'Launching...' : 'Launch Practice'}</span>
        </ChamferButton>
      </footer>
    </div>
  );
};
