// src/components/admin/pilotCreator/PilotCreatorCatalogTab.tsx
// Sub-tab 4 of SPAPilotCreatorPanel: Ranks, Doctrines, Skills & Perks view switcher + editors.

import React, { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useVariableInfoStore } from '../../common/VariableInfoModal';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotAdminCatalogResponse,
  PilotRank,
  UnitStatVarMeta,
} from '../../../services/pilotAdminService';
import type {
  DoctrineFilterKey,
  PendingConfirmDelete,
  StatusBanner,
} from './pilotCreatorUtils';
import type { CatalogViewKey } from './usePilotCreatorState';
import { type DoctrineCounts, RanksCatalogEditor } from './catalog/RanksCatalogEditor';
import { DoctrinesCatalogEditor } from './catalog/DoctrinesCatalogEditor';
import { SkillsCatalogEditor } from './catalog/SkillsCatalogEditor';
import { PerksCatalogEditor } from './catalog/PerksCatalogEditor';

export interface PilotCreatorCatalogTabProps {
  catalog: PilotAdminCatalogResponse;
  catalogView: CatalogViewKey;
  catalogDirtyByView: Record<CatalogViewKey, boolean>;
  doctrineFilter: DoctrineFilterKey;
  doctrineCounts: DoctrineCounts;
  rankDraft: PilotRank | null;
  doctrineDraft: CatalogDoctrine;
  skillDraft: CatalogSkill;
  perkDraft: CatalogPerk;
  unitModifierRegistry: UnitStatVarMeta[];
  usingFallbackUnitRegistry: boolean;
  unitModifierRegistryMap: Map<string, UnitStatVarMeta>;
  busy: boolean;
  onRequestViewChange: (view: CatalogViewKey) => void;
  onSelectRank: (rank: PilotRank) => void;
  onChangeRankDraft: (rank: PilotRank | null) => void;
  onJumpToDoctrines: (filter: DoctrineFilterKey) => void;
  onChangeDoctrineFilter: (filter: DoctrineFilterKey) => void;
  onChangeDoctrineDraft: (next: CatalogDoctrine) => void;
  onChangeSkillDraft: (next: CatalogSkill) => void;
  onSelectSkill: (next: CatalogSkill) => void;
  onChangePerkDraft: (next: CatalogPerk) => void;
  onSelectPerk: (next: CatalogPerk) => void;
  onRequestDelete: (target: PendingConfirmDelete) => void;
  onBusyChange: (busy: boolean) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
}

export const PilotCreatorCatalogTab: React.FC<PilotCreatorCatalogTabProps> = ({
  catalog,
  catalogView,
  catalogDirtyByView,
  doctrineFilter,
  doctrineCounts,
  rankDraft,
  doctrineDraft,
  skillDraft,
  perkDraft,
  unitModifierRegistry,
  usingFallbackUnitRegistry,
  unitModifierRegistryMap,
  busy,
  onRequestViewChange,
  onSelectRank,
  onChangeRankDraft,
  onJumpToDoctrines,
  onChangeDoctrineFilter,
  onChangeDoctrineDraft,
  onChangeSkillDraft,
  onSelectSkill,
  onChangePerkDraft,
  onSelectPerk,
  onRequestDelete,
  onBusyChange,
  onCatalogUpdated,
  onStatus,
}) => {
  const highlightedFieldId = useVariableInfoStore((s) => s.highlightedFieldId);
  const lastHandledHighlightRef = useRef<string | null>(null);

  useEffect(() => {
    if (!highlightedFieldId) {
      lastHandledHighlightRef.current = null;
      return;
    }
    if (lastHandledHighlightRef.current === highlightedFieldId) return;

    let targetView: CatalogViewKey | null = null;
    if (highlightedFieldId.startsWith('pilot.rank.')) targetView = 'ranks';
    else if (highlightedFieldId.startsWith('pilot.doctrine.')) targetView = 'doctrines';
    else if (highlightedFieldId.startsWith('pilot.skill.')) targetView = 'skills';
    else if (highlightedFieldId.startsWith('pilot.perk.')) targetView = 'perks';

    if (targetView) {
      lastHandledHighlightRef.current = highlightedFieldId;
      if (catalogView !== targetView) {
        onRequestViewChange(targetView);
      }
    }
  }, [highlightedFieldId, catalogView, onRequestViewChange]);

  return (
    <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
      <div className="shrink-0 flex flex-wrap items-center gap-2">
        {(['ranks', 'doctrines', 'skills', 'perks'] as const).map((v) => {
          const isDirty = catalogDirtyByView[v];
          return (
            <Button
              key={v}
              type="button"
              size="sm"
              variant={catalogView === v ? 'default' : 'outline'}
              onClick={() => onRequestViewChange(v)}
              className={
                catalogView === v
                  ? 'h-8 px-3.5 text-xs font-semibold capitalize bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer'
                  : 'h-8 px-3.5 text-xs font-medium capitalize border-slate-700 bg-slate-900/80 text-slate-200 cursor-pointer'
              }
            >
              <span>{v}</span>
              {isDirty && (
                <span
                  className={cn(
                    'ml-1.5 inline-block size-1.5 rounded-full',
                    catalogView === v ? 'bg-slate-950' : 'bg-amber-400'
                  )}
                  aria-label="Unsaved changes"
                />
              )}
            </Button>
          );
        })}
      </div>

      {catalogView === 'ranks' && (
        <RanksCatalogEditor
          ranks={catalog.ranks}
          rankDraft={rankDraft}
          doctrineCounts={doctrineCounts}
          busy={busy}
          onSelectRank={onSelectRank}
          onChangeRankDraft={onChangeRankDraft}
          onJumpToDoctrines={onJumpToDoctrines}
          onBusyChange={onBusyChange}
          onCatalogUpdated={onCatalogUpdated}
          onStatus={onStatus}
        />
      )}

      {catalogView === 'doctrines' && (
        <DoctrinesCatalogEditor
          ranks={catalog.ranks}
          doctrines={catalog.doctrines}
          doctrineFilter={doctrineFilter}
          doctrineCounts={doctrineCounts}
          doctrineDraft={doctrineDraft}
          busy={busy}
          onChangeFilter={onChangeDoctrineFilter}
          onChangeDraft={onChangeDoctrineDraft}
          onRequestDelete={onRequestDelete}
          onBusyChange={onBusyChange}
          onCatalogUpdated={onCatalogUpdated}
          onStatus={onStatus}
        />
      )}

      {catalogView === 'skills' && (
        <SkillsCatalogEditor
          skills={catalog.skills}
          skillDraft={skillDraft}
          unitClasses={catalog.unitClasses}
          unitModifierRegistry={unitModifierRegistry}
          usingFallbackUnitRegistry={usingFallbackUnitRegistry}
          unitModifierRegistryMap={unitModifierRegistryMap}
          busy={busy}
          onChangeDraft={onChangeSkillDraft}
          onSelectSkill={onSelectSkill}
          onRequestDelete={onRequestDelete}
          onBusyChange={onBusyChange}
          onCatalogUpdated={onCatalogUpdated}
          onStatus={onStatus}
        />
      )}

      {catalogView === 'perks' && (
        <PerksCatalogEditor
          perks={catalog.perks}
          perkDraft={perkDraft}
          unitClasses={catalog.unitClasses}
          unitModifierRegistry={unitModifierRegistry}
          usingFallbackUnitRegistry={usingFallbackUnitRegistry}
          unitModifierRegistryMap={unitModifierRegistryMap}
          busy={busy}
          onChangeDraft={onChangePerkDraft}
          onSelectPerk={onSelectPerk}
          onRequestDelete={onRequestDelete}
          onBusyChange={onBusyChange}
          onCatalogUpdated={onCatalogUpdated}
          onStatus={onStatus}
        />
      )}
    </div>
  );
};
