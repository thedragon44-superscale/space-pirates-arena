// src/components/barracks/pilotLibrary/tabs/PilotBrainTab.tsx
import React from 'react';
import { Crown, Shield, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { TelemetryWell } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotProfile,
  PilotRank,
} from '../../../../services/pilotAdminService';
import type { LoreNation } from '../../../../services/spaService';
import {
  formatDoctrineCategoryName,
  formatDoctrineChoiceDetail,
  sortDoctrinesByEchelon,
} from '../../../../utils/pilotFleetValidation';
import { formatUnitClassName } from '../../../../utils/unitFormatting';
import {
  type buildUnitModifierRegistryMap,
  formatPerkModifierSummary,
  formatSkillModifierSummary,
} from '../../../../utils/unitStatModifiers';
import { RankSymbolIcon } from '../../../common/RankSymbolIcon';
import { formatSnakeLabel } from '../pilotLibraryUtils';

export interface PilotBrainTabProps {
  selectedPilot: PilotProfile;
  selectedRank?: PilotRank;
  selectedFaction?: LoreNation;
  selectedSlottedLabel: string | null;
  selectedOwnedCount?: number;
  doctrinesById: Map<number, CatalogDoctrine>;
  skillsById: Map<number, CatalogSkill>;
  perksById: Map<number, CatalogPerk>;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
}

export const PilotBrainTab: React.FC<PilotBrainTabProps> = ({
  selectedPilot,
  selectedRank,
  selectedFaction,
  selectedSlottedLabel,
  selectedOwnedCount,
  doctrinesById,
  skillsById,
  perksById,
  unitModifierRegistryMap,
}) => {
  return (
    <div className="flex flex-col gap-2.5 pb-2 font-mono text-xs">
      {/* Identity Strip */}
      <TelemetryWell
        tone="default"
        chamfer="sm"
        pipColor={selectedFaction?.accentColor || 'var(--spa-amber)'}
        contentClassName="flex flex-col gap-1.5 px-3 py-2"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Shield className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
            <span className="font-display text-sm font-bold uppercase tracking-wide text-[var(--spa-text-primary)]">
              {selectedPilot.name}
            </span>
            {selectedPilot.callsign && (
              <span className="text-[11px] uppercase text-[var(--spa-amber-hot)]">
                "{selectedPilot.callsign}"
              </span>
            )}
            <Badge
              variant="outline"
              className="rounded-none text-[10px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] inline-flex items-center gap-1"
            >
              <RankSymbolIcon
                symbolKey={selectedRank?.symbolKey}
                rankSlug={selectedPilot.rankSlug}
                primaryColor={selectedRank?.accentColor || undefined}
                secondaryColor={selectedRank?.accentColorSecondary || undefined}
                size={11}
              />
              <span>{selectedRank?.displayName ?? selectedPilot.rankSlug}</span>
            </Badge>
            {selectedPilot.isFleetCommander && (
              <Badge
                variant="outline"
                className="rounded-none text-[10px] border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] inline-flex items-center gap-1"
              >
                <Crown className="size-3 shrink-0" />
                <span>Fleet Commander</span>
              </Badge>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {selectedSlottedLabel && (
              <Badge
                variant="outline"
                className="rounded-none text-[10px] border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]"
              >
                SLOTTED {selectedSlottedLabel}
              </Badge>
            )}
            {selectedOwnedCount !== undefined && (
              <Badge
                variant="outline"
                className={cn(
                  'rounded-none text-[10px]',
                  selectedOwnedCount > 0
                    ? 'border-[var(--spa-border-emerald)] text-[var(--spa-emerald)]'
                    : 'border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                )}
              >
                Owned: x{selectedOwnedCount}
              </Badge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-[var(--spa-text-secondary)]">
          <span>
            Faction:{' '}
            <strong className="text-[var(--spa-text-primary)]">
              {selectedFaction?.name ?? formatSnakeLabel(selectedPilot.factionSlug)}
            </strong>
          </span>
          <span>
            Preferred Hull:{' '}
            <strong className="text-[var(--spa-cyan)]">
              {selectedPilot.preferredUnitClass
                ? formatUnitClassName(selectedPilot.preferredUnitClass)
                : 'Universal'}
            </strong>
          </span>
          <span>
            Formation Placement:{' '}
            <strong className="text-[var(--spa-text-primary)]">
              {formatSnakeLabel(selectedPilot.formationPlacementPref || 'center')}
            </strong>
          </span>
        </div>

        {selectedPilot.bio && (
          <p className="font-sans text-xs text-[var(--spa-text-secondary)] leading-relaxed border-t border-[var(--spa-border-dim)] pt-1.5 mt-0.5">
            {selectedPilot.bio}
          </p>
        )}
      </TelemetryWell>

      {/* Command Ship Auxiliaries Banner */}
      {selectedPilot.commandShipAuxCap > 0 && (
        <TelemetryWell
          tone="amber"
          chamfer="sm"
          compact
          contentClassName="px-3 py-1.5 text-[11px] text-[var(--spa-amber-hot)] flex items-center gap-2"
        >
          <Sparkles className="size-3.5 shrink-0" />
          <span>
            Command Ship Auxiliaries: up to <strong>{selectedPilot.commandShipAuxCap}</strong>{' '}
            {selectedPilot.commandShipAuxUnitClass
              ? formatUnitClassName(selectedPilot.commandShipAuxUnitClass)
              : 'Auxiliary Craft'}{' '}
            (persist across Command Ship deaths)
          </span>
        </TelemetryWell>
      )}

      {/* 3-Column Doctrines / Active Skills / Passives & Perks */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {/* Doctrines */}
        <TelemetryWell
          tone="cyan"
          chamfer="sm"
          label="Doctrines"
          unit={`${selectedPilot.doctrineIds?.length ?? 0}`}
          contentClassName="flex flex-col gap-1.5 px-2.5 py-2"
        >
          {selectedRank?.isFlagshipOnly || selectedRank?.commandScope === 'flagship' ? (
            <div className="text-[11px] text-[var(--spa-text-muted)]">
              Player-controlled Flagship — no AI doctrines.
            </div>
          ) : (selectedPilot.doctrineIds ?? []).length === 0 ? (
            <div className="text-[11px] text-[var(--spa-text-muted)]">
              Squad-cohesive Base Loop fallback (Harvester &gt; Repair &gt; Skirmish).
            </div>
          ) : (
            sortDoctrinesByEchelon(
              selectedPilot.doctrineIds
                .map((id) => doctrinesById.get(id))
                .filter((d): d is CatalogDoctrine => Boolean(d))
            ).map((d) => (
              <div
                key={d.doctrineId}
                className="p-2 border border-[var(--spa-border-dim)] bg-[rgba(10,16,28,0.85)] flex flex-col gap-1"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-display text-[11px] font-bold uppercase text-[var(--spa-cyan)] truncate">
                    {d.displayName}
                  </span>
                  <Badge
                    variant="outline"
                    className="rounded-none text-[9px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] shrink-0"
                  >
                    {formatDoctrineCategoryName(d.brainLayer)}
                  </Badge>
                </div>
                <div className="text-[10px] text-[var(--spa-amber-hot)]">
                  {formatDoctrineChoiceDetail(d)}
                </div>
                {d.description && (
                  <p className="font-sans text-[11px] text-[var(--spa-text-secondary)] leading-snug">
                    {d.description}
                  </p>
                )}
              </div>
            ))
          )}
        </TelemetryWell>

        {/* Active Skills */}
        <TelemetryWell
          tone="emerald"
          chamfer="sm"
          label="Active Skills"
          unit={`${selectedPilot.skillIds?.length ?? 0}`}
          contentClassName="flex flex-col gap-1.5 px-2.5 py-2"
        >
          {(selectedPilot.skillIds ?? []).length === 0 ? (
            <div className="text-[11px] text-[var(--spa-text-muted)]">
              No active combat skills assigned.
            </div>
          ) : (
            selectedPilot.skillIds.map((id) => {
              const s = skillsById.get(id);
              const summary = s ? formatSkillModifierSummary(s, unitModifierRegistryMap) : '';
              return (
                <div
                  key={id}
                  className="p-2 border border-[var(--spa-border-dim)] bg-[rgba(10,16,28,0.85)] flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-display text-[11px] font-bold uppercase text-[var(--spa-emerald)] truncate">
                      {s?.displayName ?? `Skill #${id}`}
                    </span>
                    {s && (
                      <Badge
                        variant="outline"
                        className="rounded-none text-[9px] border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] shrink-0 spa-tabular"
                      >
                        {s.cooldownSec}s CD
                      </Badge>
                    )}
                  </div>
                  {summary && (
                    <div className="text-[10px] text-[var(--spa-text-primary)]">{summary}</div>
                  )}
                  {s?.description && (
                    <p className="font-sans text-[11px] text-[var(--spa-text-secondary)] leading-snug">
                      {s.description}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </TelemetryWell>

        {/* Passives & Perks */}
        <TelemetryWell
          tone="magenta"
          chamfer="sm"
          label="Passives & Perks"
          unit={`${selectedPilot.perkIds?.length ?? 0}`}
          contentClassName="flex flex-col gap-1.5 px-2.5 py-2"
        >
          {(selectedPilot.perkIds ?? []).length === 0 ? (
            <div className="text-[11px] text-[var(--spa-text-muted)]">
              {selectedPilot.isFleetCommander
                ? 'Fleet Commander — uses Flagship Moveset overrides instead of passive perks.'
                : 'No passive perks assigned.'}
            </div>
          ) : (
            selectedPilot.perkIds.map((id) => {
              const p = perksById.get(id);
              const summary = p ? formatPerkModifierSummary(p, unitModifierRegistryMap) : '';
              return (
                <div
                  key={id}
                  className="p-2 border border-[var(--spa-border-dim)] bg-[rgba(10,16,28,0.85)] flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-display text-[11px] font-bold uppercase text-[#ff7bb6] truncate">
                      {p?.displayName ?? `Perk #${id}`}
                    </span>
                    {p?.perkCategory && (
                      <Badge
                        variant="outline"
                        className="rounded-none text-[9px] border-[var(--spa-border-magenta)] text-[#ff7bb6] shrink-0"
                      >
                        {formatSnakeLabel(p.perkCategory)}
                      </Badge>
                    )}
                  </div>
                  {summary && (
                    <div className="text-[10px] text-[var(--spa-text-primary)]">{summary}</div>
                  )}
                  {p?.description && (
                    <p className="font-sans text-[11px] text-[var(--spa-text-secondary)] leading-snug">
                      {p.description}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </TelemetryWell>
      </div>
    </div>
  );
};
