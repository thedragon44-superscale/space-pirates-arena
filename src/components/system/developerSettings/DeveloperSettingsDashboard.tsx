// src/components/system/developerSettings/DeveloperSettingsDashboard.tsx
import React, { useState } from 'react';
import { RefreshCw, SlidersHorizontal } from 'lucide-react';
import { useDisplayConfigStore } from '../../../config/displayConfigResolver';
import { SEAT_PALETTE_LABELS, useSettingsStore } from '../../../config/settingsStore';
import { useSubmodeTag } from '../../../config/shellStore';
import type { PlayerSession } from '../../../services/walletService';
import type { DeckOpsSuiteId } from '../../common/DeckOpsSwitcher';
import { EngineeringBayBackdrop, EngineeringSuitePills } from '../../admin/EngineeringSuiteBar';
import { AdminConfirmDialog, DeckButton } from '../../admin/ui';
import { ScrollArea } from '@/components/ui/scroll-area';
import { SecondaryWorkbenchBar } from '@/components/ui/tactical';
import { TooltipProvider } from '@/components/ui/tooltip';
import { AdminDevTuningCard } from '../AdminDevTuningCard';
import { DebugOverlaysCard } from './cards/DebugOverlaysCard';
import { GraphicsEngineCard } from './cards/GraphicsEngineCard';
import { NetworkInterpolationCard } from './cards/NetworkInterpolationCard';
import { ServerUplinkCard } from './cards/ServerUplinkCard';
import { SimulationParticlesCard } from './cards/SimulationParticlesCard';
import { TelemetryCard } from './cards/TelemetryCard';
import { countVisibleSections, getRightStackVisible } from './searchUtils';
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

  const videoPreset = useSettingsStore((s) => s.videoPreset);
  const seatColorPalette = useSettingsStore((s) => s.seatColorPalette);
  const resetToDefaults = useSettingsStore((s) => s.resetToDefaults);
  const resetDisplayToAdminDefault = useDisplayConfigStore((s) => s.resetToAdminDefault);
  const { effectiveDisplay } = useEffectiveDisplay();

  const effectiveRenderDelay = effectiveDisplay.values.netcode.renderDelayMs;
  const normalizedFilter = filterQuery.trim().toLowerCase();
  const visibleCardCount = countVisibleSections(normalizedFilter);
  const rightStackVisible = getRightStackVisible(normalizedFilter);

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
          totalCardCount={6}
        />

        {/* Main Settings Grid */}
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="p-6">
            {visibleCardCount === 0 ? (
              <div className="max-w-7xl mx-auto py-16 border-2 border-dashed border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-center flex flex-col items-center gap-3">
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
              <div
                data-ui-id="dev.grid"
                className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-5"
              >
                {/* Full-Width Live Diagnostic Telemetry Card */}
                <TelemetryCard normalizedFilter={normalizedFilter} isAdmin={isAdmin} />

                {/* Card 0: Graphics & Rendering Engine */}
                <GraphicsEngineCard normalizedFilter={normalizedFilter} />

                {/* Right Column Stacked Cards */}
                {rightStackVisible && (
                  <div data-ui-id="dev.right_stack" className="flex flex-col gap-5">
                    <ServerUplinkCard normalizedFilter={normalizedFilter} />
                    <NetworkInterpolationCard normalizedFilter={normalizedFilter} />
                    <DebugOverlaysCard normalizedFilter={normalizedFilter} />
                    <SimulationParticlesCard normalizedFilter={normalizedFilter} />
                  </div>
                )}

                {isAdmin && (
                  <div data-ui-id="dev.admin_tuning_card" className="mt-2">
                    <AdminDevTuningCard />
                  </div>
                )}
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
