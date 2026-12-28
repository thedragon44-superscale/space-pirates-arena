// src/components/barracks/pilotLibrary/PilotRosterRail.tsx
import React, { useMemo, useState } from 'react';
import { Recycle, Search, Sparkles } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { TacticalFrame } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { UNIT_ASSET_FILENAMES } from '../../../renderer/spriteRegistry';
import { resolveCosmeticKit } from '../../../renderer/webgl2/cosmeticKitLut';
import type { PilotRank } from '../../../services/pilotAdminService';
import type {
  PlayerPilotCatalogResponse,
  PlayerPilotInventory,
} from '../../../services/pilotFleetService';
import type { LoreNation, SPAUnitConfig } from '../../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import { RankSymbolIcon } from '../../common/RankSymbolIcon';
import {
  FACTION_COLOR_FALLBACK,
  type UnitStatMax,
  formatSnakeLabel,
} from './pilotLibraryUtils';
import { PilotThumbnailTile } from './PilotThumbnailTile';

export interface PilotRosterRailProps {
  catalog: PlayerPilotCatalogResponse;
  inventory: PlayerPilotInventory | null;
  units: Record<string, SPAUnitConfig>;
  ranksBySlug: Map<string, PilotRank>;
  factionsByKey: Map<string, LoreNation>;
  slotLabelByPilotId: Map<number, string>;
  unitStatMax: UnitStatMax;
  fallbackUnitClass: string;
  selectedPilotId: number | null;
  cosmeticVer: number;
  onSelectPilot: (pilotId: number) => void;
}

export const PilotRosterRail: React.FC<PilotRosterRailProps> = ({
  catalog,
  inventory,
  units,
  ranksBySlug,
  factionsByKey,
  slotLabelByPilotId,
  unitStatMax,
  fallbackUnitClass,
  selectedPilotId,
  cosmeticVer: _cosmeticVer,
  onSelectPilot,
}) => {
  const [search, setSearch] = useState<string>('');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [factionFilter, setFactionFilter] = useState<string>('all');
  const [ownedOnly, setOwnedOnly] = useState<boolean>(false);
  const [evolvableOnly, setEvolvableOnly] = useState<boolean>(false);
  const [excessDupesOnly, setExcessDupesOnly] = useState<boolean>(false);
  const [brokenCrests, setBrokenCrests] = useState<Record<string, boolean>>({});

  const getOwnedCount = (pilotId: number): number | undefined =>
    inventory ? inventory.ownedCounts?.[String(pilotId)] ?? 0 : undefined;

  const { evolvablePilotIds, excessDupePilotIds } = useMemo(() => {
    const evolvable = new Set<number>();
    const excess = new Set<number>();
    if (!inventory) {
      return { evolvablePilotIds: evolvable, excessDupePilotIds: excess };
    }
    const pilotsById = new Map(catalog.pilots.map((p) => [p.pilotId, p]));
    const savedSlotted = new Set(inventory.slottedPilotIds ?? []);
    const resT1 = inventory.resources.tier1 ?? 0;
    const resT2 = inventory.resources.tier2 ?? 0;
    const resT3 = inventory.resources.tier3 ?? 0;

    for (const p of catalog.pilots) {
      const owned = inventory.ownedCounts?.[String(p.pilotId)] ?? 0;
      if (owned > 1) {
        excess.add(p.pilotId);
      }
    }

    for (const edge of catalog.evoEdges) {
      const target = pilotsById.get(edge.targetPilotId);
      if (!target || target.rankSlug === 'grand_admiral') continue;
      const targetRank = ranksBySlug.get(target.rankSlug);
      if (!targetRank?.canEvolveInto) continue;

      const owned = inventory.ownedCounts?.[String(edge.sourcePilotId)] ?? 0;
      const isSlotted =
        savedSlotted.has(edge.sourcePilotId) || slotLabelByPilotId.has(edge.sourcePilotId);
      const minCopies = isSlotted ? edge.dupeCost + 1 : edge.dupeCost;
      if (owned < minCopies) continue;

      const needT1 = edge.resourceCosts?.tier1 ?? 0;
      const needT2 = edge.resourceCosts?.tier2 ?? 0;
      const needT3 = edge.resourceCosts?.tier3 ?? 0;
      if (resT1 >= needT1 && resT2 >= needT2 && resT3 >= needT3) {
        evolvable.add(edge.sourcePilotId);
      }
    }
    return { evolvablePilotIds: evolvable, excessDupePilotIds: excess };
  }, [catalog.pilots, catalog.evoEdges, inventory, ranksBySlug, slotLabelByPilotId]);

  const libraryFactions = useMemo(() => {
    const s = new Set<string>();
    for (const p of catalog.pilots) {
      if (p.factionSlug) s.add(p.factionSlug);
    }
    return Array.from(s).sort();
  }, [catalog.pilots]);

  const filteredPilots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return catalog.pilots
      .filter((p) => {
        if (rankFilter !== 'all' && p.rankSlug !== rankFilter) return false;
        if (factionFilter !== 'all' && p.factionSlug !== factionFilter) return false;
        const owned = inventory ? inventory.ownedCounts?.[String(p.pilotId)] ?? 0 : undefined;
        if (ownedOnly && owned !== undefined && owned < 1) return false;
        if (evolvableOnly && !evolvablePilotIds.has(p.pilotId)) return false;
        if (excessDupesOnly && !excessDupePilotIds.has(p.pilotId)) return false;
        if (q) {
          const faction = factionsByKey.get(p.factionSlug);
          const factionName = (faction?.name ?? formatSnakeLabel(p.factionSlug)).toLowerCase();
          const hullName = p.preferredUnitClass
            ? (
                units[p.preferredUnitClass]?.displayName ||
                formatUnitClassName(p.preferredUnitClass)
              ).toLowerCase()
            : 'universal';
          if (
            !p.name.toLowerCase().includes(q) &&
            !(p.callsign || '').toLowerCase().includes(q) &&
            !p.slug.toLowerCase().includes(q) &&
            !p.factionSlug.toLowerCase().includes(q) &&
            !factionName.includes(q) &&
            !(p.preferredUnitClass || '').toLowerCase().includes(q) &&
            !hullName.includes(q)
          ) {
            return false;
          }
        }
        return true;
      })
      .sort((a, b) => {
        const ra = ranksBySlug.get(a.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.name.localeCompare(b.name);
      });
  }, [
    catalog.pilots,
    search,
    rankFilter,
    factionFilter,
    ownedOnly,
    evolvableOnly,
    excessDupesOnly,
    evolvablePilotIds,
    excessDupePilotIds,
    inventory,
    ranksBySlug,
    factionsByKey,
    units,
  ]);

  return (
    <TacticalFrame
      variant="telemetry"
      chamfer="md"
      accent="amber"
      className="w-full lg:w-[var(--spa-layout-barracks-rail-w,368px)] shrink-0 h-[38vh] lg:h-full min-h-0"
      headerLeft={<span>Pilot Roster</span>}
      headerRight={
        <span className="spa-tabular">
          {filteredPilots.length} / {catalog.pilots.length}
        </span>
      }
      contentClassName="p-2.5 gap-2 flex flex-col min-h-0 overflow-hidden"
    >
      {/* Filter Strip */}
      <div className="flex flex-col gap-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
          <div className="relative flex-1 min-w-0">
            <Search className="size-3.5 text-[var(--spa-text-muted)] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pilot, callsign, hull, faction..."
              className="h-7 rounded-none pl-7 text-[11px] font-mono bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
            />
          </div>
          <label
            title={!inventory ? 'Pilot inventory unavailable' : 'Show only owned pilots'}
            className={cn(
              'inline-flex items-center gap-1 text-[10px] font-mono uppercase text-[var(--spa-text-secondary)] shrink-0',
              inventory ? 'cursor-pointer' : 'opacity-50 cursor-not-allowed'
            )}
          >
            <Switch
              checked={Boolean(inventory) && ownedOnly}
              disabled={!inventory}
              onCheckedChange={setOwnedOnly}
            />
            <span>Owned</span>
          </label>
        </div>

        {/* Visual Faction Crest Filter Chips */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setFactionFilter('all')}
            className={cn(
              'px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono uppercase spa-snap cursor-pointer',
              factionFilter === 'all'
                ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            All
          </button>
          {libraryFactions.map((fKey) => {
            const faction = factionsByKey.get(fKey);
            const name = faction?.name ?? formatSnakeLabel(fKey);
            const crestUrl = resolveNarrativeMediaUrl(faction?.symbolAssetKey);
            const accent = faction?.accentColor || FACTION_COLOR_FALLBACK[fKey] || '#00e5ff';
            const active = factionFilter === fKey;
            return (
              <button
                key={fKey}
                type="button"
                onClick={() => setFactionFilter(fKey)}
                title={name}
                className={cn(
                  'inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono spa-snap cursor-pointer',
                  active
                    ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-white'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                {crestUrl && !brokenCrests[crestUrl] ? (
                  <img
                    src={crestUrl}
                    alt=""
                    onError={() => setBrokenCrests((prev) => ({ ...prev, [crestUrl]: true }))}
                    className="size-3 object-contain shrink-0"
                    draggable={false}
                  />
                ) : (
                  <span className="size-2 shrink-0" style={{ backgroundColor: accent }} />
                )}
                <span className="truncate max-w-[78px]">{name}</span>
              </button>
            );
          })}
        </div>

        {/* Visual RankSymbolIcon Filter Chips */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setRankFilter('all')}
            className={cn(
              'px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono uppercase spa-snap cursor-pointer',
              rankFilter === 'all'
                ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
            )}
          >
            All
          </button>
          {catalog.ranks.map((r) => (
            <button
              key={r.rankSlug}
              type="button"
              onClick={() => setRankFilter(r.rankSlug)}
              title={r.displayName}
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono uppercase spa-snap cursor-pointer',
                rankFilter === r.rankSlug
                  ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              <RankSymbolIcon
                symbolKey={r.symbolKey}
                rankSlug={r.rankSlug}
                primaryColor={r.accentColor || undefined}
                secondaryColor={r.accentColorSecondary || undefined}
                size={10}
              />
              <span>{r.abbreviation}</span>
            </button>
          ))}
        </div>

        {/* Economy Quick Filter Pills (Evolvable / Excess Dupes) */}
        {inventory && (
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setEvolvableOnly((prev) => !prev)}
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono uppercase spa-snap cursor-pointer spa-tabular',
                evolvableOnly
                  ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              <Sparkles className="size-2.5 text-[var(--spa-amber-hot)]" />
              <span>Evolvable ({evolvablePilotIds.size})</span>
            </button>
            <button
              type="button"
              onClick={() => setExcessDupesOnly((prev) => !prev)}
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0.5 spa-chamfer-sm border text-[9.5px] font-mono uppercase spa-snap cursor-pointer spa-tabular',
                excessDupesOnly
                  ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              )}
            >
              <Recycle className="size-2.5 text-[var(--spa-cyan)]" />
              <span>Excess Dupes ({excessDupePilotIds.size})</span>
            </button>
          </div>
        )}
      </div>

      {/* 3-Column Compact Pilot Thumbnail Grid */}
      <ScrollArea className="flex-1 min-h-0 pr-1.5">
        <div className="grid grid-cols-3 gap-2 pb-2 pt-0.5 px-0.5">
          {filteredPilots.map((pilot) => {
            const kit =
              pilot.cosmeticKitWireId && pilot.cosmeticKitWireId > 0
                ? resolveCosmeticKit(pilot.cosmeticKitWireId)?.kit
                : undefined;
            const preferredHull =
              pilot.preferredUnitClass &&
              UNIT_ASSET_FILENAMES[pilot.preferredUnitClass] &&
              !pilot.preferredUnitClass.startsWith('base')
                ? pilot.preferredUnitClass
                : fallbackUnitClass;
            const canEvo = evolvablePilotIds.has(pilot.pilotId);
            return (
              <div key={pilot.pilotId} className="relative">
                <PilotThumbnailTile
                  pilot={pilot}
                  rank={ranksBySlug.get(pilot.rankSlug)}
                  faction={factionsByKey.get(pilot.factionSlug)}
                  preferredHull={preferredHull}
                  hullCfg={units[preferredHull]}
                  unitStatMax={unitStatMax}
                  ownedCount={getOwnedCount(pilot.pilotId)}
                  slottedLabel={slotLabelByPilotId.get(pilot.pilotId) ?? null}
                  kitResolved={Boolean(kit)}
                  kitPrimaryHex={kit?.primaryHex}
                  kitDisplayName={kit?.displayName}
                  selected={selectedPilotId === pilot.pilotId}
                  onSelect={onSelectPilot}
                />
                {canEvo && (
                  <span
                    title="Ready to Evolve"
                    aria-label="Ready to Evolve"
                    className="pointer-events-none absolute top-[28px] right-[5px] z-30 inline-flex items-center gap-0.5 px-1 py-[1px] bg-[rgba(24,14,4,0.92)] border border-[var(--spa-amber)] font-mono text-[6.5px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)] leading-none shadow-[0_0_6px_rgba(245,158,11,0.55)]"
                  >
                    <Sparkles className="size-2 shrink-0" />
                    <span>EVO</span>
                  </span>
                )}
              </div>
            );
          })}
          {filteredPilots.length === 0 && (
            <div className="col-span-3 py-12 text-center font-mono text-[11px] text-[var(--spa-text-muted)]">
              No pilots match this filter.
            </div>
          )}
        </div>
      </ScrollArea>
    </TacticalFrame>
  );
};
