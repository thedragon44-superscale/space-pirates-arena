import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import type {
  CatalogDoctrine,
  CatalogPerk,
  CatalogSkill,
  PilotAdminCatalogResponse,
  PilotRank,
} from '../../../../services/pilotAdminService';
import type {
  buildUnitModifierRegistryMap,
  resolveUnitModifierRegistry,
} from '../../../../utils/unitStatModifiers';
import {
  type DoctrineFilterKey,
  type PendingConfirmDelete,
  type StatusBanner,
  emptyDoctrine,
  emptyPerk,
  emptySkill,
  isDegradedOfficerDefault,
} from '../pilotCreatorUtils';
import { type DoctrineCounts, RanksCatalogEditor } from './RanksCatalogEditor';
import { DoctrinesCatalogEditor } from './DoctrinesCatalogEditor';
import { SkillsCatalogEditor } from './SkillsCatalogEditor';
import { PerksCatalogEditor } from './PerksCatalogEditor';

export interface PilotCatalogTabProps {
  catalog: PilotAdminCatalogResponse;
  unitModifierRegistry: ReturnType<typeof resolveUnitModifierRegistry>['registry'];
  usingFallbackUnitRegistry: boolean;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
  onRequestDelete: (target: PendingConfirmDelete) => void;
}

export const PilotCatalogTab: React.FC<PilotCatalogTabProps> = ({
  catalog,
  unitModifierRegistry,
  usingFallbackUnitRegistry,
  unitModifierRegistryMap,
  busy,
  onBusyChange,
  onCatalogUpdated,
  onStatus,
  onRequestDelete,
}) => {
  const [catalogView, setCatalogView] = useState<'ranks' | 'doctrines' | 'skills' | 'perks'>(
    'ranks'
  );
  const [doctrineFilter, setDoctrineFilter] = useState<DoctrineFilterKey>('all');
  const [rankDraft, setRankDraft] = useState<PilotRank | null>(() => catalog.ranks[0] ?? null);
  const [doctrineDraft, setDoctrineDraft] = useState<CatalogDoctrine>(() => emptyDoctrine());
  const [skillDraft, setSkillDraft] = useState<CatalogSkill>(() => emptySkill());
  const [perkDraft, setPerkDraft] = useState<CatalogPerk>(() => emptyPerk());

  // Only initialize rankDraft or recover if its rankSlug was removed — avoid wiping unsaved edits on unrelated catalog updates
  useEffect(() => {
    setRankDraft((prev) => {
      if (!prev) return catalog.ranks[0] ? { ...catalog.ranks[0] } : null;
      if (!catalog.ranks.some((r) => r.rankSlug === prev.rankSlug)) {
        return catalog.ranks[0] ? { ...catalog.ranks[0] } : null;
      }
      return prev;
    });
  }, [catalog.ranks]);

  // Reset draft if a deleted record's ID is no longer present in catalog
  useEffect(() => {
    setDoctrineDraft((prev) => {
      if (prev.doctrineId > 0 && !catalog.doctrines.some((d) => d.doctrineId === prev.doctrineId)) {
        return emptyDoctrine();
      }
      return prev;
    });
  }, [catalog.doctrines]);

  useEffect(() => {
    setSkillDraft((prev) => {
      if (prev.skillId > 0 && !catalog.skills.some((s) => s.skillId === prev.skillId)) {
        return emptySkill();
      }
      return prev;
    });
  }, [catalog.skills]);

  useEffect(() => {
    setPerkDraft((prev) => {
      if (prev.perkId > 0 && !catalog.perks.some((p) => p.perkId === prev.perkId)) {
        return emptyPerk();
      }
      return prev;
    });
  }, [catalog.perks]);

  // Dynamic per-rank & category doctrine counts (zero hardcoded numbers)
  const doctrineCounts = useMemo<DoctrineCounts>(() => {
    const byRankOrder = new Map<number, number>();
    let degraded = 0;
    let drone = 0;
    const list = catalog.doctrines ?? [];
    for (const d of list) {
      if (d.isDroneFallback) {
        drone++;
      } else if (isDegradedOfficerDefault(d)) {
        degraded++;
      } else {
        byRankOrder.set(d.minRankOrder, (byRankOrder.get(d.minRankOrder) ?? 0) + 1);
      }
    }
    return {
      total: list.length,
      byRankOrder,
      degraded,
      drone,
    };
  }, [catalog.doctrines]);

  return (
    <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-3">
      <div className="shrink-0 flex flex-wrap items-center gap-2">
        {(['ranks', 'doctrines', 'skills', 'perks'] as const).map((v) => (
          <Button
            key={v}
            type="button"
            size="sm"
            variant={catalogView === v ? 'default' : 'outline'}
            onClick={() => setCatalogView(v)}
            className={
              catalogView === v
                ? 'h-8 px-3.5 text-xs font-semibold capitalize bg-amber-500 text-slate-950 hover:bg-amber-400 cursor-pointer'
                : 'h-8 px-3.5 text-xs font-medium capitalize border-slate-700 bg-slate-900/80 text-slate-200 cursor-pointer'
            }
          >
            {v}
          </Button>
        ))}
      </div>

      {catalogView === 'ranks' && (
        <RanksCatalogEditor
          ranks={catalog.ranks}
          rankDraft={rankDraft}
          doctrineCounts={doctrineCounts}
          busy={busy}
          onSelectRank={setRankDraft}
          onChangeRankDraft={setRankDraft}
          onJumpToDoctrines={(filter) => {
            setDoctrineFilter(filter);
            setCatalogView('doctrines');
          }}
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
          onChangeFilter={setDoctrineFilter}
          onChangeDraft={setDoctrineDraft}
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
          onChangeDraft={setSkillDraft}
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
          onChangeDraft={setPerkDraft}
          onRequestDelete={onRequestDelete}
          onBusyChange={onBusyChange}
          onCatalogUpdated={onCatalogUpdated}
          onStatus={onStatus}
        />
      )}
    </div>
  );
};
