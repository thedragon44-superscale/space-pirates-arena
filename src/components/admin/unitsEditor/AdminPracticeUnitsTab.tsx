// src/components/admin/unitsEditor/AdminPracticeUnitsTab.tsx
// Compile-time tree-shaken Admin Unit Config workbench embedded inside the Admin Practice Lab Pause Menu.
// Allows live editing of spa_unit_configs + 64 extended_stats and instant hot-reload testing in the 60Hz Practice Arena.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Crosshair,
  RefreshCw,
  SlidersHorizontal,
  Swords,
} from 'lucide-react';
import {
  type SPAAdminConfigResponse,
  adminFetchSPAConfig,
} from '../../../services/spaService';
import { SpacePiratesArenaUnitsEditor } from './SpacePiratesArenaUnitsEditor';
import {
  ChamferButton,
  TelemetryWell,
} from '@/components/ui/tactical';

export interface AdminPracticeUnitsTabProps {
  dialogOpen: boolean;
  initialSelectedUnitClass?: string | null;
  isAdmin?: boolean;
  playerId?: number;
  onPilotUnitLive: (unitClass: string, resumeAfter?: boolean) => void;
  onSpawnEnemyUnit: (unitClass: string, count: number) => void;
  onUnitsConfigSaved: () => Promise<void>;
  onRespawnWithLatestConfig: () => void;
  onAdminAllUnitsLoaded?: (allUnits: SPAAdminConfigResponse['units']) => void;
}

export const AdminPracticeUnitsTab: React.FC<AdminPracticeUnitsTabProps> = ({
  dialogOpen,
  initialSelectedUnitClass = null,
  isAdmin = true,
  playerId,
  onPilotUnitLive,
  onSpawnEnemyUnit,
  onUnitsConfigSaved,
  onRespawnWithLatestConfig,
  onAdminAllUnitsLoaded,
}) => {
  const [adminCfg, setAdminCfg] = useState<SPAAdminConfigResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedUnitClass, setSelectedUnitClass] = useState<string | null>(
    initialSelectedUnitClass
  );
  const [dirtyCount, setDirtyCount] = useState<number>(0);

  useEffect(() => {
    if (initialSelectedUnitClass) {
      setSelectedUnitClass(initialSelectedUnitClass);
    }
  }, [initialSelectedUnitClass]);

  const loadAdminConfig = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await adminFetchSPAConfig();
      setAdminCfg(resp);
      onAdminAllUnitsLoaded?.(resp.units);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Admin Unit Config');
    } finally {
      setLoading(false);
    }
  }, [onAdminAllUnitsLoaded]);

  useEffect(() => {
    void loadAdminConfig();
  }, [loadAdminConfig]);

  const handleConfigChanged = useCallback(async () => {
    await loadAdminConfig();
    await onUnitsConfigSaved();
  }, [loadAdminConfig, onUnitsConfigSaved]);

  const selectedUnit =
    selectedUnitClass && adminCfg?.units ? adminCfg.units[selectedUnitClass] : null;
  const canTestSelected = Boolean(selectedUnit && selectedUnit.isEnabled && !selectedUnit.isBase);

  if (loading && !adminCfg) {
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center font-mono text-xs uppercase tracking-[0.18em] text-[var(--spa-amber-hot)]">
        Loading Admin Unit Configuration Workbench...
      </div>
    );
  }

  if (error && !adminCfg) {
    return (
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-3 p-6">
        <TelemetryWell tone="danger" contentClassName="px-4 py-3 text-xs font-mono text-[#ffb4c2]">
          {error}
        </TelemetryWell>
        <ChamferButton type="button" variant="telemetry" size="sm" onClick={() => void loadAdminConfig()}>
          <RefreshCw className="size-3.5" />
          <span>Retry Load</span>
        </ChamferButton>
      </div>
    );
  }

  if (!adminCfg) return null;

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Live Unit Testing Action Bar */}
      <div className="shrink-0 px-3 py-2 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.94)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="size-3.5 text-[var(--spa-amber-hot)] shrink-0" />
          <span className="font-display text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] truncate">
            Live Unit Config Workbench
          </span>
          {selectedUnit && (
            <TelemetryWell compact tone="amber" contentClassName="px-2 py-0.5 text-[10px] font-mono">
              {selectedUnit.displayName || selectedUnit.unitClass}
              {dirtyCount > 0 ? ` · ${dirtyCount} UNSAVED` : ' · LIVE'}
            </TelemetryWell>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <ChamferButton
            type="button"
            variant="primary"
            size="xs"
            disabled={!canTestSelected}
            onClick={() => {
              if (selectedUnit) onPilotUnitLive(selectedUnit.unitClass, true);
            }}
            className="h-7"
          >
            <Crosshair className="size-3" />
            <span>Pilot Edited Unit &amp; Go</span>
          </ChamferButton>

          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            disabled={!canTestSelected}
            onClick={() => {
              if (selectedUnit) onSpawnEnemyUnit(selectedUnit.unitClass, 3);
            }}
            className="h-7"
          >
            <Swords className="size-3 text-[var(--spa-amber-hot)]" />
            <span>Spawn 3× Target</span>
          </ChamferButton>

          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            onClick={onRespawnWithLatestConfig}
            className="h-7"
          >
            <RefreshCw className="size-3 text-[var(--spa-emerald)]" />
            <span>Hot-Reload Live Ship</span>
          </ChamferButton>
        </div>
      </div>

      {/* Canonical SpacePiratesArenaUnitsEditor */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <SpacePiratesArenaUnitsEditor
          units={adminCfg.units}
          resources={adminCfg.resources}
          defaultArenaMapId={adminCfg.ruleset?.defaultArenaMapId ?? 0}
          panelOpen={dialogOpen}
          initialSelectedUnitClass={initialSelectedUnitClass}
          isAdmin={isAdmin}
          playerId={playerId}
          onSelectedUnitClassChange={setSelectedUnitClass}
          onDirtyCountChange={setDirtyCount}
          onConfigChanged={handleConfigChanged}
        />
      </div>
    </div>
  );
};
