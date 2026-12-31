// src/components/spacePiratesArena/practice/PracticePilotLibraryPanel.tsx
// Full Pilot & Kit Library embedded inside the Universal Practice / Admin Lab Pause Menu.
// Reuses PilotKitLibraryWorkspace (3-col roster, 3D WebGL2 viewer, 2:3 PilotCcgCard, Brain/Cosmetic/Evo)
// and adds 1-click "Test Pilot in Solo Ship" live Practice deployment.
import React, { useEffect, useMemo, useState } from 'react';
import { Crosshair, FlaskConical, Sparkles } from 'lucide-react';
import type { PilotProfile } from '../../../services/pilotAdminService';
import {
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
} from '../../../services/pilotFleetService';
import type { SPAConfigSnapshot, SPAPlayerLoadout } from '../../../services/spaService';
import { PilotKitLibraryWorkspace } from '../../barracks/PilotKitLibraryWorkspace';
import {
  ChamferButton,
  TacticalSelect,
  type TacticalSelectOption,
  TelemetryWell,
} from '@/components/ui/tactical';

export interface PracticePilotLibraryPanelProps {
  config: SPAConfigSnapshot;
  loadouts: SPAPlayerLoadout[];
  initialPilotId?: number | null;
  activeUnitClass?: string | null;
  sandboxPilotsOverride?: PilotProfile[] | null;
  sandboxAuthorUsername?: string | null;
  onTestPilotSolo: (unitClass: string, pilotId: number, resumeAfter?: boolean) => void;
}

export const PracticePilotLibraryPanel: React.FC<PracticePilotLibraryPanelProps> = ({
  config,
  loadouts,
  initialPilotId = null,
  activeUnitClass = null,
  sandboxPilotsOverride = null,
  sandboxAuthorUsername = null,
  onTestPilotSolo,
}) => {
  const [rawCatalog, setRawCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [inventory, setInventory] = useState<PlayerPilotInventory | null>(null);
  const [selectedPilotId, setSelectedPilotId] = useState<number>(initialPilotId ?? 0);
  const [overrideHull, setOverrideHull] = useState<string>('');

  useEffect(() => {
    let active = true;
    Promise.all([
      fetchPlayerPilotCatalog(true).catch(() => null),
      fetchPlayerPilotInventory().catch(() => null),
    ]).then(([cat, inv]) => {
      if (!active) return;
      if (cat) {
        setRawCatalog(cat);
        setSelectedPilotId((prev) => prev || cat.pilots[0]?.pilotId || 0);
      }
      if (inv) setInventory(inv);
    });
    return () => {
      active = false;
    };
  }, []);

  const catalog = useMemo<PlayerPilotCatalogResponse | null>(() => {
    if (!rawCatalog) return null;
    if (!sandboxPilotsOverride || sandboxPilotsOverride.length === 0) return rawCatalog;
    return {
      ...rawCatalog,
      pilots: sandboxPilotsOverride,
    };
  }, [rawCatalog, sandboxPilotsOverride]);

  const playableUnits = useMemo(
    () =>
      Object.values(config.units || {})
        .filter((u) => u.isEnabled && !u.isBase)
        .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)),
    [config.units]
  );

  const hullOptions = useMemo<TacticalSelectOption[]>(
    () => [
      { value: '__preferred__', label: 'Pilot Preferred Chassis', metaRight: 'Auto' },
      ...playableUnits.map((u) => ({
        value: u.unitClass,
        label: u.displayName || u.unitClass,
        badge: `${u.weightClass}W`,
        badgeColor: '#ffb000',
      })),
    ],
    [playableUnits]
  );

  const slotLabelByPilotId = useMemo(() => {
    const m = new Map<number, string>();
    for (const l of loadouts) {
      if (l.flagshipPilotId && l.flagshipPilotId > 0) {
        m.set(l.flagshipPilotId, `F${l.slotIndex}·FLAG`);
      }
      for (const sq of l.squads ?? []) {
        for (const pid of sq.pilotIds ?? []) {
          if (pid > 0 && !m.has(pid)) {
            m.set(pid, `F${l.slotIndex}·S${sq.id}`);
          }
        }
      }
    }
    return m;
  }, [loadouts]);

  const selectedPilot = useMemo(
    () => catalog?.pilots.find((p) => p.pilotId === selectedPilotId) ?? catalog?.pilots[0] ?? null,
    [catalog, selectedPilotId]
  );

  const resolvedTestUnitClass = useMemo(() => {
    if (overrideHull && overrideHull !== '__preferred__' && config.units[overrideHull]?.isEnabled) {
      return overrideHull;
    }
    if (
      selectedPilot?.preferredUnitClass &&
      config.units[selectedPilot.preferredUnitClass]?.isEnabled &&
      !config.units[selectedPilot.preferredUnitClass].isBase
    ) {
      return selectedPilot.preferredUnitClass;
    }
    if (activeUnitClass && config.units[activeUnitClass]?.isEnabled && !config.units[activeUnitClass].isBase) {
      return activeUnitClass;
    }
    return playableUnits[0]?.unitClass ?? '';
  }, [overrideHull, selectedPilot, config.units, activeUnitClass, playableUnits]);

  if (!catalog) {
    return (
      <div className="flex-1 min-h-0 flex items-center justify-center font-mono text-xs uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
        Hydrating Pilot &amp; Kit Library...
      </div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      {/* Slim Practice Live-Test Action Ribbon */}
      <div className="shrink-0 px-3 py-2 border-b border-[var(--spa-border-dim)] bg-[rgba(8,12,22,0.92)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="size-3.5 text-[var(--spa-emerald)] shrink-0" />
          <span className="font-display text-[11px] font-bold uppercase tracking-wider text-white truncate">
            {selectedPilot ? selectedPilot.name : 'Select a Pilot'}
          </span>
          {selectedPilot?.preferredUnitClass && (
            <TelemetryWell compact tone="emerald" contentClassName="px-2 py-0.5 text-[9px] font-mono">
              Pref: {config.units[selectedPilot.preferredUnitClass]?.displayName || selectedPilot.preferredUnitClass}
            </TelemetryWell>
          )}
          {sandboxAuthorUsername && (
            <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/70 bg-amber-950/75 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-200">
              <FlaskConical className="size-2.5 text-amber-300" />
              <span>SANDBOX: @{sandboxAuthorUsername}</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="w-48">
            <TacticalSelect
              compact
              searchable
              accent="emerald"
              value={overrideHull || '__preferred__'}
              onValueChange={(v) => setOverrideHull(v === '__preferred__' ? '' : v)}
              options={hullOptions}
              ariaLabel="Test ship chassis for selected pilot"
            />
          </div>
          <ChamferButton
            type="button"
            variant="primary"
            size="xs"
            disabled={!selectedPilot || !resolvedTestUnitClass}
            onClick={() => {
              if (!selectedPilot || !resolvedTestUnitClass) return;
              onTestPilotSolo(resolvedTestUnitClass, selectedPilot.pilotId, true);
            }}
            className="h-7"
          >
            <Crosshair className="size-3" />
            <span>Test Pilot Live</span>
          </ChamferButton>
        </div>
      </div>

      {/* Canonical PilotKitLibraryWorkspace */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden p-2">
        <PilotKitLibraryWorkspace
          catalog={catalog}
          inventory={inventory}
          units={config.units}
          slotLabelByPilotId={slotLabelByPilotId}
          initialPilotId={initialPilotId}
          onSelectedPilotChange={setSelectedPilotId}
          onInventoryUpdated={setInventory}
        />
      </div>
    </div>
  );
};
