// src/components/system/developerSettings/DeveloperSettingsDashboard.tsx
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import type { AdminConfigTab } from '../../../constants/variableDocs';
import { useDisplayConfigStore } from '../../../config/displayConfigResolver';
import { SEAT_PALETTE_LABELS, useSettingsStore } from '../../../config/settingsStore';
import { useShellStore, useSubmodeTag } from '../../../config/shellStore';
import type { PlayerSession } from '../../../services/walletService';
import type { DeckOpsSuiteId } from '../../common/DeckOpsSwitcher';
import {
  AdminConfirmDialog,
  DeckButton,
  EngineeringBayBackdrop,
  EngineeringSuitePills,
} from '@/components/shared/deckUi';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SecondaryWorkbenchBar } from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AdminDevTuningCard } from '../AdminDevTuningCard';
import { DebugOverlaysCard } from './cards/DebugOverlaysCard';
import { DisplayProfileCard } from './cards/DisplayProfileCard';
import { GraphicsEngineCard } from './cards/GraphicsEngineCard';
import { NetworkInterpolationCard } from './cards/NetworkInterpolationCard';
import { ServerUplinkCard } from './cards/ServerUplinkCard';
import { SimulationParticlesCard } from './cards/SimulationParticlesCard';
import { TelemetryCard } from './cards/TelemetryCard';
import {
  countVisibleHalfCards,
  countVisibleSections,
  getAdminTuningVisibility,
} from './searchUtils';
import { SettingsFilterBar } from './shared/SettingsFilterBar';
import { useEffectiveDisplay } from './shared/useEffectiveDisplay';

interface DeveloperSettingsProps {
  player?: PlayerSession;
  isAdmin?: boolean;
  onNavigateHome?: () => void;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

export const DeveloperSettingsDashboard: React.FC<DeveloperSettingsProps> = ({
  player,
  isAdmin = false,
  onSelectSuite,
}) => {
  useSubmodeTag('Developer Tuning');

  const [filterQuery, setFilterQuery] = useState('');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const setAdminTabBridge = useShellStore((s) => s.setAdminTabBridge);
  const onSelectSuiteRef = useRef(onSelectSuite);
  onSelectSuiteRef.current = onSelectSuite;

  const stableAdminTabBridge = useCallback((next: AdminConfigTab) => {
    if (next === 'dev-tuning') {
      setFilterQuery('');
      return;
    }
    if (onSelectSuiteRef.current) {
      useShellStore.getState().setPendingAdminTab(next);
      onSelectSuiteRef.current('spa-admin');
    }
  }, []);

  // Bridge shell-mounted VariableInfoModal "Locate & Highlight / Jump to Tab" into Developer Settings
  useEffect(() => {
    if (!isAdmin) return;
    setAdminTabBridge('dev-tuning', stableAdminTabBridge);
    return () => {
      setAdminTabBridge(undefined, null);
    };
  }, [isAdmin, setAdminTabBridge, stableAdminTabBridge]);

  const videoPreset = useSettingsStore((s) => s.videoPreset);
  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const resetToDefaults = useSettingsStore((s) => s.resetToDefaults);
  const resetDisplayToAdminDefault = useDisplayConfigStore((s) => s.resetToAdminDefault);
  const { effectiveDisplay } = useEffectiveDisplay();

  const effectiveRenderDelay = effectiveDisplay.values.netcode.renderDelayMs;
  const normalizedFilter = filterQuery.trim().toLowerCase();
  const totalCardCount = isAdmin ? 8 : 7;
  const visibleCardCount = countVisibleSections(normalizedFilter, isAdmin);
  const singleHalfCardClass =
    countVisibleHalfCards(normalizedFilter) === 1 ? 'lg:col-span-2' : undefined;
  const showAdminTuning = isAdmin && getAdminTuningVisibility(normalizedFilter);

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full overflow-hidden bg-[var(--spa-surface-void)] text-[var(--spa-text-primary)] flex flex-col select-none">
        <EngineeringBayBackdrop />

        {/* Standardized h-10 SecondaryWorkbenchBar */}
        <SecondaryWorkbenchBar
          accent="cyan"
          left={
            <>
              <EngineeringSuitePills
                player={player}
                activeSuite="developer-settings"
                onSelectSuite={onSelectSuite}
              />
              {player && __ENABLE_ADMIN_TOOLS__ && (
                <div className="hidden lg:block h-4 w-px bg-[var(--spa-border-dim)] shrink-0" />
              )}
              <SlidersHorizontal className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
              <span className="text-[11px] font-mono text-[var(--spa-text-secondary)] truncate">
                Runtime Graphics, WebGL2 Shaders &amp; Simulation Configuration
              </span>
            </>
          }
          right={
            <DeckButton
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setConfirmResetOpen(true)}
              className="shrink-0"
            >
              <RefreshCw className="size-3" />
              <span>Reset Defaults</span>
            </DeckButton>
          }
        />

        {/* Quick Filter Bar */}
        <SettingsFilterBar
          filterQuery={filterQuery}
          onFilterChange={setFilterQuery}
          visibleCardCount={visibleCardCount}
          totalCardCount={totalCardCount}
        />

        {/* Main Settings Grid */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="p-6">
            {visibleCardCount === 0 ? (
              <div className="max-w-[1440px] mx-auto py-16 border-2 border-dashed border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-center flex flex-col items-center gap-3">
                <span className="font-mono text-xs text-[var(--spa-text-muted)]">
                  No developer settings match &ldquo;{filterQuery}&rdquo;.
                </span>
                <DeckButton
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setFilterQuery('')}
                >
                  CLEAR FILTER
                </DeckButton>
              </div>
            ) : (
              <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
                {/* Row 1 (Full-Width): Live Diagnostic Telemetry */}
                <TelemetryCard normalizedFilter={normalizedFilter} isAdmin={isAdmin} />

                {/* Row 2 (Balanced Pair): GPU Rendering vs Display & Interface */}
                <GraphicsEngineCard
                  normalizedFilter={normalizedFilter}
                  className={singleHalfCardClass}
                />
                <DisplayProfileCard
                  normalizedFilter={normalizedFilter}
                  className={singleHalfCardClass}
                />

                {/* Row 3 (Balanced Pair): Network Interpolation vs Simulation & Particles */}
                <NetworkInterpolationCard
                  normalizedFilter={normalizedFilter}
                  className={singleHalfCardClass}
                />
                <SimulationParticlesCard
                  normalizedFilter={normalizedFilter}
                  className={singleHalfCardClass}
                />

                {/* Row 4 (Balanced Pair): Server Uplink vs Debug Overlays */}
                <ServerUplinkCard
                  normalizedFilter={normalizedFilter}
                  className={singleHalfCardClass}
                />
                <DebugOverlaysCard
                  normalizedFilter={normalizedFilter}
                  className={singleHalfCardClass}
                />

                {/* Row 5 (Full-Width, Admin Only): Server-Persisted Dev Tuning */}
                {showAdminTuning && <AdminDevTuningCard className="lg:col-span-2" />}
              </div>
            )}
          </main>
        </ScrollArea>

        <AdminConfirmDialog
          open={confirmResetOpen}
          accent="amber"
          title="Reset Developer Settings to Defaults"
          description="Restore all runtime graphics, WebGL2 shaders, VFX opacity, interpolation delay, and debug overlays back to their factory/admin defaults."
          impactItems={[
            { label: 'Active Video Preset', value: videoPreset.toUpperCase(), tone: 'amber' },
            { label: 'Seat Color Palette', value: SEAT_PALETTE_LABELS[seatColorPalette] },
            { label: 'Render Delay', value: `${effectiveRenderDelay} ms` },
          ]}
          confirmLabel="Reset Defaults"
          onCancel={() => setConfirmResetOpen(false)}
          onConfirm={() => {
            resetToDefaults();
            resetDisplayToAdminDefault();
            setConfirmResetOpen(false);
          }}
        />
      </div>
    </TooltipProvider>
  );
};
