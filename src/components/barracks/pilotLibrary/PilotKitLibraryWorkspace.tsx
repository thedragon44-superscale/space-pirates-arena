// src/components/barracks/pilotLibrary/PilotKitLibraryWorkspace.tsx
// Unified Fleet Barracks Workspace: Pilots & Kits Library
// Conforms strictly to SPA Global Parity UI (TacticalFrame, TelemetryWell, TacticalTabBar,
// ChamferButton, TacticalSelect, ToggleGroup, zero backdrop-filter, --spa-* tokens).

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Brain, Check, GitBranch, Palette, X } from 'lucide-react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { TacticalFrame, TacticalTabBar } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { UNIT_ASSET_FILENAMES } from '../../../renderer/spriteRegistry';
import {
  getCosmeticCatalogVersion,
  hydrateFactionCrestMap,
  resolveCosmeticKit,
  subscribeCosmeticKits,
} from '../../../renderer/webgl2/cosmeticKitLut';
import type {
  PlayerPilotCatalogResponse,
  PlayerPilotInventory,
} from '../../../services/pilotFleetService';
import { type SPAUnitConfig, fetchSPACosmeticKits } from '../../../services/spaService';
import { buildUnitModifierRegistryMap } from '../../../utils/unitStatModifiers';
import { computeUnitDps } from '../../common/FleetDockCard';
import type {
  LibraryBanner,
  TelemetryDeckTab,
  UnitStatMax,
} from './pilotLibraryUtils';
import { PilotRosterRail } from './PilotRosterRail';
import { PilotShowcaseRow } from './PilotShowcaseRow';
import { PilotBrainTab } from './tabs/PilotBrainTab';
import { PilotCosmeticTab } from './tabs/PilotCosmeticTab';
import { PilotEvolutionTab } from './tabs/PilotEvolutionTab';

export interface PilotKitLibraryWorkspaceProps {
  catalog: PlayerPilotCatalogResponse;
  inventory: PlayerPilotInventory | null;
  units: Record<string, SPAUnitConfig>;
  slotLabelByPilotId: Map<number, string>;
  initialPilotId?: number | null;
  onInventoryUpdated: (next: PlayerPilotInventory) => void;
}

export const PilotKitLibraryWorkspace: React.FC<PilotKitLibraryWorkspaceProps> = ({
  catalog,
  inventory,
  units,
  slotLabelByPilotId,
  initialPilotId,
  onInventoryUpdated,
}) => {
  const [cosmeticVer, setCosmeticVer] = useState<number>(() => getCosmeticCatalogVersion());

  useEffect(() => {
    void fetchSPACosmeticKits();
    return subscribeCosmeticKits((v) => setCosmeticVer(v));
  }, []);

  useEffect(() => {
    if (catalog.factions && catalog.factions.length > 0) {
      hydrateFactionCrestMap(catalog.factions);
    }
  }, [catalog.factions]);

  const fallbackUnitClass = useMemo(() => {
    if (
      units['viper_interceptor']?.isEnabled &&
      !units['viper_interceptor'].isBase &&
      UNIT_ASSET_FILENAMES['viper_interceptor']
    ) {
      return 'viper_interceptor';
    }
    const first = Object.values(units).find(
      (u) =>
        u &&
        u.isEnabled &&
        !u.isBase &&
        !u.unitClass.startsWith('base') &&
        Boolean(UNIT_ASSET_FILENAMES[u.unitClass])
    );
    if (first?.unitClass) return first.unitClass;
    const firstSprite = Object.keys(UNIT_ASSET_FILENAMES).find((k) => !k.startsWith('base'));
    return firstSprite || 'viper_interceptor';
  }, [units]);

  const [selectedPilotId, setSelectedPilotId] = useState<number>(
    initialPilotId ?? catalog.pilots[0]?.pilotId ?? 0
  );
  const [deckTab, setDeckTab] = useState<TelemetryDeckTab>('brain');
  const [banner, setBanner] = useState<LibraryBanner | null>(null);
  const lastAppliedInitialPilotIdRef = useRef<number | null>(null);

  const pilotsById = useMemo(
    () => new Map(catalog.pilots.map((p) => [p.pilotId, p])),
    [catalog.pilots]
  );
  const ranksBySlug = useMemo(
    () => new Map(catalog.ranks.map((r) => [r.rankSlug, r])),
    [catalog.ranks]
  );
  const factionsByKey = useMemo(
    () => new Map((catalog.factions ?? []).map((f) => [f.nationKey, f])),
    [catalog.factions]
  );
  const doctrinesById = useMemo(
    () => new Map(catalog.doctrines.map((d) => [d.doctrineId, d])),
    [catalog.doctrines]
  );
  const skillsById = useMemo(
    () => new Map(catalog.skills.map((s) => [s.skillId, s])),
    [catalog.skills]
  );
  const perksById = useMemo(
    () => new Map(catalog.perks.map((p) => [p.perkId, p])),
    [catalog.perks]
  );
  const unitModifierRegistryMap = useMemo(
    () => buildUnitModifierRegistryMap(catalog.unitModifierRegistry),
    [catalog.unitModifierRegistry]
  );

  // Sync external initialPilotId changes (e.g. clicking inspect from Loadouts & Docking)
  // without clobbering manual user selection when catalog.pilots refreshes.
  useEffect(() => {
    if (!initialPilotId) {
      lastAppliedInitialPilotIdRef.current = null;
      return;
    }
    if (initialPilotId !== lastAppliedInitialPilotIdRef.current && pilotsById.has(initialPilotId)) {
      lastAppliedInitialPilotIdRef.current = initialPilotId;
      setSelectedPilotId(initialPilotId);
      setBanner(null);
    }
  }, [initialPilotId, pilotsById]);

  const handleSelectPilot = useCallback(
    (pilotId: number, opts?: { preserveBanner?: boolean }) => {
      setSelectedPilotId(pilotId);
      if (!opts?.preserveBanner) {
        setBanner(null);
      }
    },
    []
  );

  const handleDeckTabChange = useCallback((nextTab: TelemetryDeckTab) => {
    setDeckTab(nextTab);
    setBanner(null);
  }, []);

  // Ensure selectedPilotId stays valid if catalog refreshes
  useEffect(() => {
    if (!pilotsById.has(selectedPilotId) && catalog.pilots[0]) {
      setSelectedPilotId(catalog.pilots[0].pilotId);
    }
  }, [catalog.pilots, pilotsById, selectedPilotId]);

  const selectedPilot = pilotsById.get(selectedPilotId) ?? catalog.pilots[0] ?? null;

  const unitStatMax = useMemo<UnitStatMax>(() => {
    let maxShield = 1;
    let maxHull = 1;
    let maxDps = 1;
    let maxCargo = 1;
    for (const u of Object.values(units)) {
      if (!u || !u.isEnabled || u.isBase) continue;
      if (u.shieldBase > maxShield) maxShield = u.shieldBase;
      if (u.hullBase > maxHull) maxHull = u.hullBase;
      const dps = computeUnitDps(u);
      if (dps > maxDps) maxDps = dps;
      if (u.cargoCapacity > maxCargo) maxCargo = u.cargoCapacity;
    }
    return { maxShield, maxHull, maxDps, maxCargo };
  }, [units]);

  const selectedRank = selectedPilot ? ranksBySlug.get(selectedPilot.rankSlug) : undefined;
  const selectedFaction = selectedPilot ? factionsByKey.get(selectedPilot.factionSlug) : undefined;
  const activeKit = useMemo(() => {
    if (!selectedPilot?.cosmeticKitWireId || selectedPilot.cosmeticKitWireId <= 0) return null;
    return resolveCosmeticKit(selectedPilot.cosmeticKitWireId)?.kit ?? null;
  }, [selectedPilot?.cosmeticKitWireId, cosmeticVer]);

  const selectedOwnedCount = selectedPilot
    ? inventory
      ? inventory.ownedCounts?.[String(selectedPilot.pilotId)] ?? 0
      : undefined
    : undefined;
  const selectedSlottedLabel = selectedPilot
    ? slotLabelByPilotId.get(selectedPilot.pilotId) ?? null
    : null;

  const totalPacksOwned = useMemo(() => {
    if (!inventory) return 0;
    const enabledSlugs = new Set((inventory.packConfigs ?? []).map((pc) => pc.packSlug));
    let sum = 0;
    for (const [slug, count] of Object.entries(inventory.packs ?? {})) {
      if (enabledSlugs.has(slug) && count > 0) {
        sum += count;
      }
    }
    return sum;
  }, [inventory]);

  const deckTabItems = useMemo(
    () => [
      {
        id: 'brain' as const,
        label: 'Kit & Brain',
        icon: <Brain className="size-3" />,
        accent: 'cyan' as const,
      },
      {
        id: 'cosmetic' as const,
        label: 'Cosmetic Specs',
        icon: <Palette className="size-3" />,
        accent: 'magenta' as const,
        badge: activeKit ? `#${activeKit.wireId}` : undefined,
      },
      {
        id: 'evo' as const,
        label: 'Evolution & Packs',
        icon: <GitBranch className="size-3" />,
        accent: 'amber' as const,
        badge: totalPacksOwned > 0 ? `${totalPacksOwned}P` : undefined,
      },
    ],
    [activeKit, totalPacksOwned]
  );

  return (
    <div
      data-ui-id="barracks.workspace"
      data-layout-region="barracks_workspace"
      className="flex-1 min-h-0 flex flex-col lg:flex-row gap-[var(--spa-layout-barracks-gap,10px)] overflow-hidden"
    >
      {/* LEFT COLUMN: Compact Pilot Thumbnail Library */}
      <PilotRosterRail
        catalog={catalog}
        inventory={inventory}
        units={units}
        ranksBySlug={ranksBySlug}
        factionsByKey={factionsByKey}
        slotLabelByPilotId={slotLabelByPilotId}
        unitStatMax={unitStatMax}
        fallbackUnitClass={fallbackUnitClass}
        selectedPilotId={selectedPilot?.pilotId ?? null}
        cosmeticVer={cosmeticVer}
        onSelectPilot={handleSelectPilot}
      />

      {/* RIGHT COLUMN: Ship 3D View + Full-Scale Pilot Card (Top) & Telemetry Deck (Bottom) */}
      <div
        data-ui-id="barracks.right_column"
        className="flex-1 min-w-0 flex flex-col gap-[var(--spa-layout-barracks-gap,10px)] min-h-0 overflow-hidden"
      >
        {!selectedPilot ? (
          <TacticalFrame
            variant="telemetry"
            chamfer="md"
            accent="cyan"
            className="flex-1 min-h-0"
            contentClassName="items-center justify-center p-6 font-mono text-xs text-[var(--spa-text-muted)]"
          >
            Select a pilot from the roster to inspect hull livery, pilot card, and evolution path.
          </TacticalFrame>
        ) : (
          <>
            {/* TOP ROW: Ship Unit View (Left) + Full-Scale 2:3 Pilot Card (Right) */}
            <PilotShowcaseRow
              selectedPilot={selectedPilot}
              selectedRank={selectedRank}
              selectedFaction={selectedFaction}
              activeKit={activeKit}
              units={units}
              fallbackUnitClass={fallbackUnitClass}
              doctrinesById={doctrinesById}
              skillsById={skillsById}
              perksById={perksById}
              unitModifierRegistryMap={unitModifierRegistryMap}
              selectedOwnedCount={selectedOwnedCount}
              selectedSlottedLabel={selectedSlottedLabel}
            />

            {/* BOTTOM ROW: Descriptions & Telemetry Deck */}
            <TacticalFrame
              variant="telemetry"
              chamfer="md"
              accent="amber"
              className="flex-1 min-h-0"
              contentClassName="flex flex-col min-h-0 overflow-hidden"
            >
              {/* Deck Header with Canonical TacticalTabBar */}
              <div className="shrink-0 px-3 pt-2 bg-[rgba(14,19,30,0.92)] border-b border-[var(--spa-border-dim)] flex flex-wrap items-end justify-between gap-2">
                <TacticalTabBar
                  items={deckTabItems}
                  value={deckTab}
                  onChange={handleDeckTabChange}
                  size="sm"
                  className="border-b-0"
                />
                <div className="hidden sm:flex items-center gap-1.5 pb-1.5 font-mono text-[10px] text-[var(--spa-text-secondary)] spa-tabular">
                  <span className="text-[var(--spa-text-muted)]">ID #{selectedPilot.pilotId}</span>
                  <span>·</span>
                  <span className="text-[var(--spa-amber-hot)] font-bold">
                    {selectedRank?.displayName ?? selectedPilot.rankSlug}
                  </span>
                </div>
              </div>

              {/* Inline Status Feedback Banner */}
              {banner && (
                <div
                  title={banner.text}
                  className={cn(
                    'shrink-0 mx-3 mt-2 px-3 py-1.5 spa-chamfer-sm border text-xs font-mono flex items-start gap-2',
                    banner.kind === 'ok'
                      ? 'border-[var(--spa-border-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                      : 'border-[var(--spa-border-danger)] bg-[var(--spa-danger-dim)] text-[var(--spa-danger)]'
                  )}
                >
                  {banner.kind === 'ok' ? (
                    <Check className="size-3.5 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="size-3.5 shrink-0 mt-0.5" />
                  )}
                  <span className="min-w-0 flex-1 break-words leading-snug">{banner.text}</span>
                  <button
                    type="button"
                    aria-label="Dismiss status message"
                    onClick={() => setBanner(null)}
                    className="shrink-0 opacity-75 hover:opacity-100 cursor-pointer p-0.5"
                  >
                    <X className="size-3.5" />
                  </button>
                </div>
              )}

              {/* Scrollable Deck Body */}
              <ScrollArea className="flex-1 min-h-0 px-3 py-2.5">
                {deckTab === 'brain' && (
                  <PilotBrainTab
                    selectedPilot={selectedPilot}
                    selectedRank={selectedRank}
                    selectedFaction={selectedFaction}
                    selectedSlottedLabel={selectedSlottedLabel}
                    selectedOwnedCount={selectedOwnedCount}
                    doctrinesById={doctrinesById}
                    skillsById={skillsById}
                    perksById={perksById}
                    unitModifierRegistryMap={unitModifierRegistryMap}
                  />
                )}

                {deckTab === 'cosmetic' && (
                  <PilotCosmeticTab
                    selectedPilot={selectedPilot}
                    selectedFaction={selectedFaction}
                    activeKit={activeKit}
                    factionsByKey={factionsByKey}
                  />
                )}

                {deckTab === 'evo' && (
                  <PilotEvolutionTab
                    selectedPilot={selectedPilot}
                    catalog={catalog}
                    inventory={inventory}
                    pilotsById={pilotsById}
                    ranksBySlug={ranksBySlug}
                    slotLabelByPilotId={slotLabelByPilotId}
                    totalPacksOwned={totalPacksOwned}
                    onSelectPilot={handleSelectPilot}
                    onInventoryUpdated={onInventoryUpdated}
                    onBanner={setBanner}
                  />
                )}
              </ScrollArea>
            </TacticalFrame>
          </>
        )}
      </div>
    </div>
  );
};
