// src/components/barracks/pilotLibrary/PilotShowcaseRow.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { Flame, Zap } from 'lucide-react';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { ChamferButton, TacticalFrame, TacticalSelect } from '@/components/ui/tactical';
import { UNIT_ASSET_FILENAMES } from '../../../renderer/spriteRegistry';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
} from '../../../services/pilotAdminService';
import type { LoreNation, SPACosmeticKit, SPAUnitConfig } from '../../../services/spaService';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import type { buildUnitModifierRegistryMap } from '../../../utils/unitStatModifiers';
import { PilotCcgCard } from '../../common/PilotCcgCard';
import { UnitWebGLInspect } from '../../UnitWebGLInspect';
import { PilotCollectorCard } from '../PilotCollectorCard';
import type { CardViewMode } from './pilotLibraryUtils';

export interface PilotShowcaseRowProps {
  selectedPilot: PilotProfile;
  selectedRank?: PilotRank;
  selectedFaction?: LoreNation;
  activeKit: SPACosmeticKit | null;
  units: Record<string, SPAUnitConfig>;
  fallbackUnitClass: string;
  doctrinesById: Map<number, CatalogDoctrine>;
  skillsById: Map<number, CatalogSkill>;
  perksById: Map<number, CatalogPerk>;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
  selectedOwnedCount?: number;
  selectedSlottedLabel: string | null;
}

function resolvePreviewHull(preferredUnitClass: string | undefined, fallback: string): string {
  if (
    preferredUnitClass &&
    UNIT_ASSET_FILENAMES[preferredUnitClass] &&
    !preferredUnitClass.startsWith('base')
  ) {
    return preferredUnitClass;
  }
  return fallback;
}

export const PilotShowcaseRow: React.FC<PilotShowcaseRowProps> = ({
  selectedPilot,
  selectedRank,
  selectedFaction,
  activeKit,
  units,
  fallbackUnitClass,
  doctrinesById,
  skillsById,
  perksById,
  unitModifierRegistryMap,
  selectedOwnedCount,
  selectedSlottedLabel,
}) => {
  const [previewUnitClass, setPreviewUnitClass] = useState<string>(() =>
    resolvePreviewHull(selectedPilot.preferredUnitClass, fallbackUnitClass)
  );
  const [cardMode, setCardMode] = useState<CardViewMode>('ccg');
  const [shieldImpactSeq, setShieldImpactSeq] = useState<number>(0);
  const [explosionSeq, setExplosionSeq] = useState<number>(0);

  // Auto-sync preview hull when switching pilots
  useEffect(() => {
    setPreviewUnitClass(resolvePreviewHull(selectedPilot.preferredUnitClass, fallbackUnitClass));
  }, [selectedPilot.pilotId, selectedPilot.preferredUnitClass, fallbackUnitClass]);

  const previewHullOptions = useMemo(() => {
    return Object.keys(UNIT_ASSET_FILENAMES)
      .filter((u) => !u.startsWith('base'))
      .sort((a, b) => formatUnitClassName(a).localeCompare(formatUnitClassName(b)))
      .map((u) => {
        const cfg = units[u];
        return {
          value: u,
          label: cfg?.displayName || formatUnitClassName(u),
          badge: cfg?.roleTag || undefined,
          metaRight: cfg ? `$${cfg.resourceCost}` : undefined,
        };
      });
  }, [units]);

  const effectiveUnit = previewUnitClass || fallbackUnitClass;
  const effectiveUnitLabel =
    units[effectiveUnit]?.displayName || formatUnitClassName(effectiveUnit);

  return (
    <div
      data-ui-id="barracks.top_row"
      className="flex flex-col md:flex-row gap-[var(--spa-layout-barracks-gap,10px)] md:h-[var(--spa-layout-barracks-top-h,52%)] md:min-h-[290px] md:max-h-[430px] shrink-0"
    >
      {/* Ship Unit View */}
      <TacticalFrame
        uiId="barracks.ship_bay"
        variant="telemetry"
        chamfer="md"
        accent="cyan"
        className="flex-1 min-w-0 h-[240px] md:h-auto min-h-0"
        headerLeft={
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate hidden sm:inline">Ship Bay</span>
            <TacticalSelect
              compact
              searchable
              accent="cyan"
              ariaLabel="Select preview hull"
              searchPlaceholder="Filter hulls..."
              value={effectiveUnit}
              onValueChange={setPreviewUnitClass}
              options={previewHullOptions}
              className="w-[155px] sm:w-[190px]"
            />
          </div>
        }
        headerRight={
          <div className="flex items-center gap-1">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="xs"
              onClick={() => setShieldImpactSeq((n) => n + 1)}
            >
              <Zap className="size-3 text-[var(--spa-cyan)]" />
              <span className="hidden sm:inline">Shield Ripple</span>
              <span className="sm:hidden">Ripple</span>
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="danger"
              size="xs"
              onClick={() => setExplosionSeq((n) => n + 1)}
            >
              <Flame className="size-3" />
              <span className="hidden sm:inline">Test Death FX</span>
              <span className="sm:hidden">Death FX</span>
            </ChamferButton>
          </div>
        }
        contentClassName="flex-1 min-h-0 overflow-hidden bg-[#050811]"
      >
        <UnitWebGLInspect
          unitType={effectiveUnit}
          unitDisplayName={`${effectiveUnitLabel} · ${activeKit?.displayName || 'Standard Issue'}`}
          cosmeticKitWireId={selectedPilot.cosmeticKitWireId}
          factionHex={selectedFaction?.accentColor || '#22d3ee'}
          factionSymbolKey={selectedFaction?.symbolAssetKey || ''}
          shieldImpactTrigger={shieldImpactSeq}
          explosionTrigger={explosionSeq}
          defaultShowProjectileTest={false}
          className="w-full h-full border-0 rounded-none"
        />
      </TacticalFrame>

      {/* Full-Scale 2:3 Pilot Card */}
      <TacticalFrame
        uiId="barracks.pilot_card"
        variant="bulkhead"
        chamfer="md"
        accent="amber"
        className="w-full h-[320px] md:h-auto md:w-[var(--spa-layout-barracks-card-w,256px)] shrink-0 min-h-0"
        headerLeft={<span className="truncate">Pilot Card</span>}
        headerRight={
          <ToggleGroup
            value={[cardMode]}
            onValueChange={(vals) => {
              const next = vals[0] as CardViewMode | undefined;
              if (next === 'ccg' || next === 'collector') setCardMode(next);
            }}
            variant="outline"
            size="xs"
            aria-label="Pilot card view mode"
          >
            <ToggleGroupItem
              value="ccg"
              className="h-5 px-2 font-display text-[9px] font-bold uppercase tracking-wider data-pressed:border-[var(--spa-amber)] data-pressed:bg-[var(--spa-amber-dim)] data-pressed:text-[var(--spa-amber-hot)]"
            >
              CCG
            </ToggleGroupItem>
            <ToggleGroupItem
              value="collector"
              className="h-5 px-2 font-display text-[9px] font-bold uppercase tracking-wider data-pressed:border-[var(--spa-cyan)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:text-[var(--spa-cyan)]"
            >
              ART
            </ToggleGroupItem>
          </ToggleGroup>
        }
        contentClassName="flex-1 min-h-0 p-2 bg-[#060912]"
      >
        <div className="w-full h-full flex items-center justify-center [container-type:size]">
          <div
            style={{
              width: 'min(100cqw, calc(100cqh * 2 / 3))',
              height: 'min(100cqh, calc(100cqw * 1.5))',
            }}
            className="flex items-center justify-center"
          >
            {cardMode === 'ccg' ? (
              <PilotCcgCard
                pilot={selectedPilot}
                rank={selectedRank}
                faction={selectedFaction}
                doctrinesById={doctrinesById}
                skillsById={skillsById}
                perksById={perksById}
                unitModifierRegistryMap={unitModifierRegistryMap}
                ownedCount={selectedOwnedCount}
                slottedLabel={selectedSlottedLabel}
                className="h-full w-full"
              />
            ) : (
              <PilotCollectorCard
                pilot={selectedPilot}
                rank={selectedRank}
                faction={selectedFaction}
                className="h-full w-full"
              />
            )}
          </div>
        </div>
      </TacticalFrame>
    </div>
  );
};
