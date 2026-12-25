// src/components/system/diagnosticsTelemetry/DiagnosticsTelemetryPanel.tsx
// Live Client + Cloudflare Tunnel + Raspberry Pi 5 Backend Diagnostic Telemetry Panel.
// Shared between DeveloperSettingsDashboard (full) and DiagnosticsTelemetryModal (compact/floating).
import React, { useCallback, useState } from 'react';
import {
  resolveEffectiveDisplayConfig,
  useDisplayConfigStore,
} from '../../../config/displayConfigResolver';
import { useSettingsStore } from '../../../config/settingsStore';
import { cn } from '@/lib/utils';
import { TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
import { Tabs, TabsContent } from '@/components/ui/tabs';
import { computeDiagnosticsHealth } from './healthTones';
import { buildDiagnosticsReport } from './reportExporter';
import { TelemetryActionBar } from './shared/TelemetryActionBar';
import { useDiagnosticsPolling } from './shared/useDiagnosticsPolling';
import { ClientStreamTab } from './tabs/ClientStreamTab';
import { HttpWaterfallTab } from './tabs/HttpWaterfallTab';
import { OverviewTab } from './tabs/OverviewTab';
import { PiServerTab } from './tabs/PiServerTab';

export interface DiagnosticsTelemetryPanelProps {
  isAdmin: boolean;
  compact?: boolean;
  onOpenFloatingModal?: () => void;
}

export const DiagnosticsTelemetryPanel: React.FC<DiagnosticsTelemetryPanelProps> = ({
  isAdmin,
  compact = false,
  onOpenFloatingModal,
}) => {
  const rendererMode = useSettingsStore((s) => s.rendererMode);
  const adminDevConfig = useDisplayConfigStore((s) => s.adminConfig);
  const userDisplaySettings = useDisplayConfigStore((s) => s.userSettings);
  const drsState = useDisplayConfigStore((s) => s.drsState);
  const lastDeviceInfo = useDisplayConfigStore((s) => s.lastDeviceInfo);

  const effectiveDisplay = resolveEffectiveDisplayConfig(
    adminDevConfig,
    userDisplaySettings,
    drsState,
    lastDeviceInfo
  );
  const resolutionScale = effectiveDisplay.values.display.resolutionScale;
  const renderDelay = effectiveDisplay.values.netcode.renderDelayMs;
  const adaptiveRenderDelay = effectiveDisplay.values.netcode.adaptiveRenderDelay;

  const [tab, setTab] = useState<string>('overview');

  const {
    paused,
    setPaused,
    clientSnap,
    backendSnap,
    backendFetchMs,
    backendError,
    adminRestricted,
    pollingNow,
    runBackendPoll,
    handleClear,
  } = useDiagnosticsPolling(isAdmin);

  const health = computeDiagnosticsHealth({
    clientSnap,
    backendSnap,
    renderDelay,
    adminRestricted,
    backendError,
  });

  const handleBuildReport = useCallback(
    () =>
      buildDiagnosticsReport({
        rendererMode,
        lastDeviceInfo,
        backendSnap,
        adminRestricted,
        backendError,
        backendFetchMs,
      }),
    [rendererMode, lastDeviceInfo, backendSnap, adminRestricted, backendError, backendFetchMs]
  );

  const diagTabs: readonly TacticalTabItem<string>[] = [
    { id: 'overview', label: 'Overview', accent: 'cyan' },
    { id: 'http', label: 'HTTP', badge: clientSnap.http.totalRequests, accent: 'cyan' },
    { id: 'client', label: 'UI & WS', accent: 'cyan' },
    { id: 'server', label: 'Pi 5 Server', accent: 'amber' },
  ];

  return (
    <div className={cn('flex flex-col gap-3', compact ? 'p-3' : '')}>
      {/* Top Action Bar */}
      <TelemetryActionBar
        isAdmin={isAdmin}
        paused={paused}
        onTogglePaused={() => setPaused(!paused)}
        pollingNow={pollingNow}
        onPoll={() => void runBackendPoll()}
        onClear={handleClear}
        onBuildReport={handleBuildReport}
        backendFetchMs={backendFetchMs}
        onOpenFloatingModal={onOpenFloatingModal}
      />

      {/* Tabs */}
      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TacticalTabBar items={diagTabs} value={tab} onChange={setTab} size="sm" />

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview" className="mt-2 flex flex-col gap-2.5">
          <OverviewTab
            clientSnap={clientSnap}
            backendSnap={backendSnap}
            compact={compact}
            adminRestricted={adminRestricted}
            backendError={backendError}
            renderDelay={renderDelay}
            health={health}
          />
        </TabsContent>

        {/* TAB 2: HTTP / MODALS WATERFALL */}
        <TabsContent value="http" className="mt-2 flex flex-col gap-2.5">
          <HttpWaterfallTab clientSnap={clientSnap} />
        </TabsContent>

        {/* TAB 3: UI MAIN THREAD & WEBSOCKET STREAM */}
        <TabsContent value="client" className="mt-2 flex flex-col gap-2.5">
          <ClientStreamTab
            clientSnap={clientSnap}
            rendererMode={rendererMode}
            resolutionScale={resolutionScale}
            renderDelay={renderDelay}
            adaptiveRenderDelay={adaptiveRenderDelay}
            activeDelayMs={health.activeDelayMs}
            headroomMs={health.headroomMs}
          />
        </TabsContent>

        {/* TAB 4: PI 5 SERVER, DB & ROOMS (ADMIN ONLY) */}
        <TabsContent value="server" className="mt-2 flex flex-col gap-2.5">
          <PiServerTab
            backendSnap={backendSnap}
            adminRestricted={adminRestricted}
            backendError={backendError}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
};
