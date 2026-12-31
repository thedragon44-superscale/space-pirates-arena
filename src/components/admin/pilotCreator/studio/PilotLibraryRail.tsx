import React, { useMemo, useState } from 'react';
import { Plus, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import { DeckButton, TacticalSelect } from '@/components/admin/ui';
import type { LoreNation } from '../../../../services/spaService';
import {
  type CatalogDoctrine,
  type CatalogPerk,
  type CatalogSkill,
  type PilotAdminCatalogResponse,
  type PilotBatchEvoInput,
  type PilotProfile,
  type PilotRank,
  saveAdminPilotBatch,
} from '../../../../services/pilotAdminService';
import type { buildUnitModifierRegistryMap } from '../../../../utils/unitStatModifiers';
import { PilotCcgCard } from '../../../common/PilotCcgCard';
import { RankSymbolIcon } from '../../../common/RankSymbolIcon';
import {
  type StatusBanner,
  emptyPilot,
  getRankDoctrineCategories,
  isDoctrineEligibleForRank,
  isPerkEligibleForRank,
  isSkillEligibleForRank,
} from '../pilotCreatorUtils';

export interface PilotLibraryRailProps {
  catalog: PilotAdminCatalogResponse;
  selectedPilotId: number;
  effectiveFactions: LoreNation[];
  factionsByKey: Map<string, LoreNation>;
  nationLabelsByKey: Map<string, string>;
  ranksBySlug: Map<string, PilotRank>;
  doctrinesById: Map<number, CatalogDoctrine>;
  skillsById: Map<number, CatalogSkill>;
  perksById: Map<number, CatalogPerk>;
  unitModifierRegistryMap: ReturnType<typeof buildUnitModifierRegistryMap>;
  busy: boolean;
  onBusyChange: (busy: boolean) => void;
  onSelectPilot: (pilot: PilotProfile) => void;
  onCatalogUpdated: (next: PilotAdminCatalogResponse) => void;
  onStatus: (msg: StatusBanner | null) => void;
  headerExtra?: React.ReactNode;
}

export const PilotLibraryRail: React.FC<PilotLibraryRailProps> = ({
  catalog,
  selectedPilotId,
  effectiveFactions,
  factionsByKey,
  nationLabelsByKey,
  ranksBySlug,
  doctrinesById,
  skillsById,
  perksById,
  unitModifierRegistryMap,
  busy,
  onBusyChange,
  onSelectPilot,
  onCatalogUpdated,
  onStatus,
  headerExtra,
}) => {
  const [searchFilter, setSearchFilter] = useState('');
  const [libraryRankFilter, setLibraryRankFilter] = useState<string>('all');
  const [libraryFactionFilter, setLibraryFactionFilter] = useState<string>('all');

  // Batch 5-rank squad + evo tree generator draft
  const [batchBaseSlug, setBatchBaseSlug] = useState('');
  const [batchBaseName, setBatchBaseName] = useState('');
  const [batchFaction, setBatchFaction] = useState('independent');

  const filteredPilots = useMemo(() => {
    const q = searchFilter.trim().toLowerCase();
    const list = catalog.pilots ?? [];
    return list
      .filter((p) => {
        if (libraryRankFilter !== 'all' && p.rankSlug !== libraryRankFilter) return false;
        if (libraryFactionFilter !== 'all' && p.factionSlug !== libraryFactionFilter) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.callsign.toLowerCase().includes(q) ||
          p.slug.toLowerCase().includes(q) ||
          p.rankSlug.toLowerCase().includes(q) ||
          p.loreCharacterGroup.toLowerCase().includes(q) ||
          (p.preferredUnitClass || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const ra = ranksBySlug.get(a.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.name.localeCompare(b.name);
      });
  }, [catalog.pilots, searchFilter, libraryRankFilter, libraryFactionFilter, ranksBySlug]);

  // Single-TX creator for a full 5-rank squad + linear evo tree (Ensign -> LT -> CDR -> CAPT -> ADM)
  const handleCreateFiveRankSquadBatch = async () => {
    const slugBase = batchBaseSlug
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '');
    const nameBase = batchBaseName.trim();
    if (!slugBase || !nameBase) {
      onStatus({
        kind: 'err',
        text: 'Provide a valid base slug (alphanumeric) and character/squad name for batch creation.',
      });
      return;
    }

    const evolvableRanks = catalog.ranks
      .filter((r) => !r.isFlagshipOnly && (r.rankOrder === 1 || r.canEvolveInto))
      .sort((a, b) => a.rankOrder - b.rankOrder)
      .slice(0, 5);

    if (evolvableRanks.length < 5) {
      onStatus({
        kind: 'err',
        text: 'Need 5 evolvable ranks (Ensign..Admiral) configured in spa_pilot_ranks.',
      });
      return;
    }

    const defaultAuxUnit =
      catalog.unitClasses.find((u) => !u.isCommandShip && !u.isHarvester && u.isEnabled)
        ?.unitClass ?? '';
    const defaultCmdUnit =
      catalog.unitClasses.find((u) => u.isCommandShip && u.isEnabled)?.unitClass ?? '';

    const pilotsToCreate: PilotProfile[] = evolvableRanks.map((rk) => {
      const eligibleDocs = catalog.doctrines.filter((d) => isDoctrineEligibleForRank(d, rk));
      const categories = getRankDoctrineCategories(rk);
      const primaryCategories = categories.some((c) => c !== 'base_loop')
        ? categories.filter((c) => c !== 'base_loop')
        : categories;
      const defaultDoctrineIds = primaryCategories
        .map((cat) => eligibleDocs.find((d) => d.brainLayer === cat && !d.isEnsignDefault)?.doctrineId)
        .filter((id): id is number => typeof id === 'number');
      const tierSkill = catalog.skills.find((s) => isSkillEligibleForRank(s, rk));
      const tierPerk = catalog.perks.find(
        (p) => isPerkEligibleForRank(p, rk) && p.perkCategory !== 'fleet_perk'
      );

      return {
        pilotId: 0,
        slug: `${slugBase}_${rk.rankSlug}`,
        loreCharacterGroup: slugBase,
        name: `${rk.abbreviation} ${nameBase}`,
        callsign: `${nameBase} (${rk.displayName})`,
        bio: `Promoted ${rk.displayName} tier of ${nameBase}.`,
        factionSlug: batchFaction.trim() || 'independent',
        rankSlug: rk.rankSlug,
        preferredUnitClass: rk.canPilotCommandShip ? defaultCmdUnit : defaultAuxUnit,
        formationPlacementPref: rk.canPilotCommandShip ? 'anchor' : 'center',
        commandShipAuxCap: rk.canPilotCommandShip && defaultAuxUnit ? 2 : 0,
        commandShipAuxUnitClass: rk.canPilotCommandShip ? defaultAuxUnit : '',
        portraitAssetKey: '',
        backgroundAssetKey: '',
        isFleetCommander: false,
        cardFrameColor: '',
        cardRailColor: '',
        commsPackKey: '',
        isStarter: rk.rankOrder === 1,
        isEnabled: true,
        doctrineIds: defaultDoctrineIds,
        skillIds: tierSkill ? [tierSkill.skillId] : [],
        perkIds: tierPerk ? [tierPerk.perkId] : [],
      };
    });

    const edges: PilotBatchEvoInput[] = [];
    for (let i = 0; i < pilotsToCreate.length - 1; i++) {
      edges.push({
        sourceSlug: pilotsToCreate[i].slug,
        targetSlug: pilotsToCreate[i + 1].slug,
        dupeCost: i + 2,
        resourceCosts: { tier1: (i + 1) * 50, tier2: i * 20, tier3: i >= 3 ? 10 : 0 },
      });
    }

    onBusyChange(true);
    onStatus(null);
    try {
      const res = await saveAdminPilotBatch(pilotsToCreate, edges);
      onCatalogUpdated(res.catalog);
      setBatchBaseSlug('');
      setBatchBaseName('');
      onStatus({
        kind: 'ok',
        text: `Created ${res.pilotIds.length} pilots + ${res.evoIds.length} evo links in one transaction.`,
      });
    } catch (err) {
      onStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      onBusyChange(false);
    }
  };

  return (
    <aside className="lg:w-[248px] xl:w-[280px] shrink-0 flex flex-col gap-2.5 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 min-h-0 overflow-hidden">
      <div className="flex items-center justify-between gap-2 pb-2 border-b-2 border-[var(--spa-border-dim)]">
        <div className="min-w-0">
          <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
            [PILOT LIBRARY]
          </h3>
          <p className="font-mono text-[9px] text-[var(--spa-text-muted)] spa-tabular">
            {filteredPilots.length} / {catalog.pilots.length} PILOTS
          </p>
        </div>
        <DeckButton
          size="sm"
          variant="primary"
          disabled={busy}
          onClick={() => onSelectPilot(emptyPilot(catalog.ranks[0]?.rankSlug ?? 'ensign'))}
        >
          <Plus className="size-3" />
          <span>New</span>
        </DeckButton>
      </div>

      {headerExtra && <div className="shrink-0">{headerExtra}</div>}

      <div className="flex flex-col gap-1.5">
        <input
          type="text"
          value={searchFilter}
          onChange={(e) => setSearchFilter(e.target.value)}
          placeholder="Search name, callsign, hull..."
          className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
        />
        <TacticalSelect
          compact
          ariaLabel="Filter by faction"
          value={libraryFactionFilter}
          onValueChange={setLibraryFactionFilter}
          options={[
            { value: 'all', label: 'All Factions' },
            { value: 'independent', label: 'Independent / Corsair' },
            ...effectiveFactions.map((n) => ({
              value: n.nationKey,
              label: n.name,
              colorDot: n.accentColor || undefined,
            })),
          ]}
        />
      </div>

      {/* Rank Filter Chips */}
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => setLibraryRankFilter('all')}
          className={cn(
            'h-6 px-2 rounded-none border-2 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
            libraryRankFilter === 'all'
              ? 'border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a]'
              : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
          )}
        >
          ALL
        </button>
        {catalog.ranks.map((r) => (
          <button
            key={r.rankSlug}
            type="button"
            onClick={() => setLibraryRankFilter(r.rankSlug)}
            title={r.displayName}
            className={cn(
              'h-6 px-1.5 inline-flex items-center gap-1 rounded-none border-2 font-mono text-[9px] font-bold uppercase cursor-pointer spa-snap',
              libraryRankFilter === r.rankSlug
                ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan)] text-[#06070a]'
                : 'border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)]'
            )}
          >
            <RankSymbolIcon
              symbolKey={r.symbolKey}
              rankSlug={r.rankSlug}
              primaryColor={
                libraryRankFilter === r.rankSlug ? '#06070a' : r.accentColor || undefined
              }
              secondaryColor={r.accentColorSecondary || undefined}
              size={11}
            />
            <span>{r.abbreviation}</span>
          </button>
        ))}
      </div>

      {/* 2:3 Pilot CCG Card Grid */}
      <div className="grid grid-cols-2 gap-2 flex-1 min-h-0 overflow-y-auto pr-1 py-0.5">
        {filteredPilots.map((p) => (
          <PilotCcgCard
            key={p.pilotId}
            pilot={p}
            rank={ranksBySlug.get(p.rankSlug)}
            faction={factionsByKey.get(p.factionSlug)}
            factionLabel={nationLabelsByKey.get(p.factionSlug) ?? p.factionSlug}
            doctrinesById={doctrinesById}
            skillsById={skillsById}
            perksById={perksById}
            unitModifierRegistryMap={unitModifierRegistryMap}
            selected={p.pilotId === selectedPilotId}
            compact
            onClick={() => {
              if (!busy) onSelectPilot(p);
            }}
          />
        ))}
        {filteredPilots.length === 0 && (
          <div className="col-span-2 font-mono text-[11px] text-[var(--spa-text-muted)] py-8 text-center">
            No pilots match this filter.
          </div>
        )}
      </div>

      {/* Single-TX 5-Rank Squad + Evo Tree Quick Builder */}
      <div className="pt-2.5 border-t-2 border-[var(--spa-border-dim)] flex flex-col gap-1.5 shrink-0">
        <div className="font-mono text-[10px] font-bold uppercase text-[var(--spa-cyan)] flex items-center gap-1.5">
          <Sparkles className="size-3.5" />
          <span>[5-RANK SQUAD TX]</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="text"
            value={batchBaseSlug}
            onChange={(e) => setBatchBaseSlug(e.target.value)}
            placeholder="slug_prefix"
            className="spa-input-deck h-7 px-2 font-mono text-[10px]"
          />
          <input
            type="text"
            value={batchBaseName}
            onChange={(e) => setBatchBaseName(e.target.value)}
            placeholder="Squad Name"
            className="spa-input-deck h-7 px-2 text-[11px]"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex-1 min-w-0">
            <TacticalSelect
              compact
              ariaLabel="Batch faction"
              value={batchFaction}
              onValueChange={setBatchFaction}
              options={[
                { value: 'independent', label: 'Independent' },
                ...effectiveFactions.map((n) => ({
                  value: n.nationKey,
                  label: n.name,
                  colorDot: n.accentColor || undefined,
                })),
              ]}
            />
          </div>
          <DeckButton
            size="sm"
            variant="cyan"
            disabled={busy}
            onClick={() => void handleCreateFiveRankSquadBatch()}
          >
            TX
          </DeckButton>
        </div>
      </div>
    </aside>
  );
};
