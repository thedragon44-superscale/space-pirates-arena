// src/components/common/PilotEnlistmentModal.tsx
// Shared Pilot Enlistment modal used across Barracks, Admin AI Naval Commander Studio,
// and Campaign Curated Loadout. Displays DB-driven 2:3 PilotCcgCards with real-time
// rank/Command Ship cap enforcement and one-click "Revert to Drone".
import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Shield, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
  PlayerPilotInventory,
} from '../../services/pilotFleetService';
import type { SPAUnitConfig } from '../../services/spaService';
import { checkCandidatePilotForSlot } from '../../utils/pilotFleetValidation';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { PilotCcgCard } from './PilotCcgCard';
import { RankSymbolIcon } from './RankSymbolIcon';

export interface PilotEnlistmentTarget {
  squadId: number;
  battalionIndex: number;
  squadSlot: number;
  shipIndex: number;
  unitClass: string;
}

export interface PilotEnlistmentModalProps {
  target: PilotEnlistmentTarget | null;
  currentAssignedPilotId?: number;
  catalog: PlayerPilotCatalogResponse | null;
  units: Record<string, SPAUnitConfig>;
  activePilotSlots: PlayerFleetPilotSlot[];
  inventory?: PlayerPilotInventory | null;
  onAssign: (target: PilotEnlistmentTarget, pilotId: number) => void;
  onRevertToDrone: (target: PilotEnlistmentTarget) => void;
  onClose: () => void;
}

export const PilotEnlistmentModal: React.FC<PilotEnlistmentModalProps> = ({
  target,
  currentAssignedPilotId = 0,
  catalog,
  units,
  activePilotSlots,
  inventory,
  onAssign,
  onRevertToDrone,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [ownedOnly, setOwnedOnly] = useState<boolean>(false);

  const isCmdShip = Boolean(target && units[target.unitClass]?.isCommandShip);
  const targetBattalion = target?.battalionIndex;
  const targetSquad = target?.squadSlot;
  const targetShip = target?.shipIndex;
  const targetUnitClass = target?.unitClass;

  useEffect(() => {
    if (targetUnitClass === undefined) return;
    setSearch('');
    setRankFilter(isCmdShip ? 'admiral_tier' : 'all');
  }, [targetBattalion, targetSquad, targetShip, targetUnitClass, isCmdShip]);

  const ranksBySlug = useMemo(
    () => new Map((catalog?.ranks ?? []).map((r) => [r.rankSlug, r])),
    [catalog]
  );
  const factionsByKey = useMemo(
    () => new Map((catalog?.factions ?? []).map((f) => [f.nationKey, f])),
    [catalog]
  );
  const doctrinesById = useMemo(
    () => new Map((catalog?.doctrines ?? []).map((d) => [d.doctrineId, d])),
    [catalog]
  );
  const skillsById = useMemo(
    () => new Map((catalog?.skills ?? []).map((s) => [s.skillId, s])),
    [catalog]
  );
  const perksById = useMemo(
    () => new Map((catalog?.perks ?? []).map((p) => [p.perkId, p])),
    [catalog]
  );

  const slotLabelByPilotId = useMemo(() => {
    const m = new Map<number, string>();
    for (const s of activePilotSlots) {
      m.set(s.pilotId, `B${s.battalionIndex}·S${s.squadSlot}`);
    }
    return m;
  }, [activePilotSlots]);

  const getOwnedCount = (pilotId: number): number | undefined =>
    inventory ? inventory.ownedCounts?.[String(pilotId)] ?? 0 : undefined;

  const candidates = useMemo(() => {
    if (!catalog || !target) return [];
    const q = search.trim().toLowerCase();
    return catalog.pilots
      .filter((p) => {
        if (rankFilter === 'admiral_tier') {
          if (!ranksBySlug.get(p.rankSlug)?.canPilotCommandShip) return false;
        } else if (rankFilter !== 'all' && p.rankSlug !== rankFilter) {
          return false;
        }
        const owned = getOwnedCount(p.pilotId);
        if (ownedOnly && owned !== undefined && owned < 1) return false;
        if (
          q &&
          !p.name.toLowerCase().includes(q) &&
          !p.callsign.toLowerCase().includes(q) &&
          !p.slug.toLowerCase().includes(q) &&
          !p.factionSlug.toLowerCase().includes(q) &&
          !(p.preferredUnitClass || '').toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .map((p) => {
        const owned = getOwnedCount(p.pilotId);
        let blockReason: string | null = null;
        if (owned !== undefined && owned < 1) {
          blockReason = 'Not owned yet (open packs or evolve).';
        } else {
          blockReason = checkCandidatePilotForSlot(
            p,
            target,
            activePilotSlots,
            catalog,
            units
          );
        }
        const preferredMatch =
          Boolean(p.preferredUnitClass) && p.preferredUnitClass === target.unitClass;
        return { pilot: p, blockReason, preferredMatch };
      })
      .sort((a, b) => {
        if (Boolean(a.blockReason) !== Boolean(b.blockReason)) {
          return a.blockReason ? 1 : -1;
        }
        if (a.preferredMatch !== b.preferredMatch) {
          return a.preferredMatch ? -1 : 1;
        }
        const ra = ranksBySlug.get(a.pilot.rankSlug)?.rankOrder ?? 0;
        const rb = ranksBySlug.get(b.pilot.rankSlug)?.rankOrder ?? 0;
        if (ra !== rb) return rb - ra;
        return a.pilot.name.localeCompare(b.pilot.name);
      });
  }, [catalog, target, search, rankFilter, ownedOnly, activePilotSlots, units, ranksBySlug, inventory]);

  if (!target || !catalog) return null;

  return (
    <Dialog
      open={Boolean(target && catalog)}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="w-[95vw] sm:max-w-5xl max-w-5xl max-h-[86vh] flex flex-col rounded-lg border border-cyan-500/50 bg-slate-950 text-slate-100 p-4 gap-3 shadow-2xl"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="font-sans">
            <DialogTitle className="text-sm font-bold text-cyan-200 flex items-center gap-2">
              <Shield className="size-4 text-cyan-400" />
              Pilot Enlistment — B{target.battalionIndex}·S{target.squadSlot}·Bay #
              {target.shipIndex + 1} ({formatUnitClassName(target.unitClass)})
            </DialogTitle>
            {isCmdShip ? (
              <DialogDescription className="text-xs text-amber-300 mt-0.5">
                Command Ship Bay: Exclusively accepts Admiral / Grand Admiral pilots.
              </DialogDescription>
            ) : (
              <DialogDescription className="text-xs text-slate-400 mt-0.5">
                Enlist a pilot to command this hull, or leave unpiloted as a Drone Unit (follows squad officer behavior).
              </DialogDescription>
            )}
          </div>

          <div className="flex items-center gap-2">
            {currentAssignedPilotId > 0 && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  onRevertToDrone(target);
                  onClose();
                }}
                className="h-7 px-2.5 text-xs border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400 hover:text-amber-200 cursor-pointer"
              >
                <Bot className="size-3.5 mr-1.5" />
                Revert to Drone
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onClose}
              aria-label="Close Pilot Enlistment"
              className="h-7 w-7 p-0 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pilot name, callsign, faction, or preferred hull..."
            className="h-8 text-xs font-sans bg-slate-900 border-slate-700 flex-1 min-w-[200px]"
          />
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setRankFilter('all')}
              className={`px-2 py-1 rounded border text-[10px] font-mono uppercase cursor-pointer ${
                rankFilter === 'all'
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-slate-800 bg-slate-900 text-slate-400'
              }`}
            >
              All
            </button>
            {catalog.ranks.some((r) => r.canPilotCommandShip) && (
              <button
                type="button"
                onClick={() => setRankFilter('admiral_tier')}
                className={`px-2 py-1 rounded border text-[10px] font-mono uppercase cursor-pointer ${
                  rankFilter === 'admiral_tier'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
              >
                Admiral Tier
              </button>
            )}
            {catalog.ranks.map((r) => (
              <button
                key={r.rankSlug}
                type="button"
                onClick={() => setRankFilter(r.rankSlug)}
                title={r.displayName}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-mono uppercase cursor-pointer ${
                  rankFilter === r.rankSlug
                    ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200'
                    : 'border-slate-800 bg-slate-900 text-slate-400'
                }`}
              >
                <RankSymbolIcon
                  symbolKey={r.symbolKey}
                  rankSlug={r.rankSlug}
                  primaryColor={r.accentColor || undefined}
                  secondaryColor={r.accentColorSecondary || undefined}
                  size={12}
                />
                <span>{r.abbreviation}</span>
              </button>
            ))}
          </div>
          {inventory && (
            <label className="flex items-center gap-1.5 text-xs font-sans text-slate-300 cursor-pointer">
              <Switch checked={ownedOnly} onCheckedChange={setOwnedOnly} />
              Owned
            </label>
          )}
        </div>

        <ScrollArea className="flex-1 min-h-0 pr-1">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 pb-1">
            {candidates.map(({ pilot, blockReason, preferredMatch }) => (
              <PilotCcgCard
                key={pilot.pilotId}
                pilot={pilot}
                rank={ranksBySlug.get(pilot.rankSlug)}
                faction={factionsByKey.get(pilot.factionSlug)}
                doctrinesById={doctrinesById}
                skillsById={skillsById}
                perksById={perksById}
                ownedCount={getOwnedCount(pilot.pilotId)}
                slottedLabel={slotLabelByPilotId.get(pilot.pilotId) ?? null}
                preferredMatch={preferredMatch}
                disabled={Boolean(blockReason)}
                disabledReason={blockReason}
                compact
                onClick={() => onAssign(target, pilot.pilotId)}
              />
            ))}
            {candidates.length === 0 && (
              <div className="col-span-full py-10 text-center font-sans text-xs text-slate-400">
                No matching pilots found.
              </div>
            )}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
};
