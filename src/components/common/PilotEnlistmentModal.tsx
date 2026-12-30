// src/components/common/PilotEnlistmentModal.tsx
// Shared Pilot Enlistment modal used across Barracks, Admin AI Naval Commander Studio,
// and Campaign Curated Loadout. Displays DB-driven 2:3 PilotCcgCards with real-time
// rank/Command Ship cap enforcement and one-click "Revert to Drone".
import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Crown, Shield, X } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import type {
  PlayerFleetPilotSlot,
  PlayerPilotCatalogResponse,
  PlayerPilotInventory,
} from '../../services/pilotFleetService';
import type { SPAUnitConfig } from '../../services/spaService';
import {
  checkCandidatePilotForSlot,
  isFlagshipPilotSlot,
  isRankFlagshipOnly,
} from '../../utils/pilotFleetValidation';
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
  dronePilotSlug?: string | null;
  titleOverride?: string;
  subtitleOverride?: string;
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
  dronePilotSlug,
  titleOverride,
  subtitleOverride,
  onAssign,
  onRevertToDrone,
  onClose,
}) => {
  const [search, setSearch] = useState('');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [ownedOnly, setOwnedOnly] = useState<boolean>(() => Boolean(inventory));
  const [ownedTouched, setOwnedTouched] = useState<boolean>(false);
  const [preferredOnly, setPreferredOnly] = useState<boolean>(false);

  const isFlagshipTarget = Boolean(target && isFlagshipPilotSlot(target));
  const isCmdShip = Boolean(!isFlagshipTarget && target && units[target.unitClass]?.isCommandShip);
  const targetBattalion = target?.battalionIndex;
  const targetSquad = target?.squadSlot;
  const targetShip = target?.shipIndex;
  const targetUnitClass = target?.unitClass;

  useEffect(() => {
    if (inventory && !ownedTouched) {
      setOwnedOnly(true);
    }
  }, [inventory, ownedTouched]);

  useEffect(() => {
    if (targetUnitClass === undefined) return;
    setSearch('');
    setRankFilter(isCmdShip ? 'admiral_tier' : 'all');
    setPreferredOnly(false);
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
      m.set(s.pilotId, isFlagshipPilotSlot(s) ? 'FLAGSHIP' : `B${s.battalionIndex}·S${s.squadSlot}`);
    }
    return m;
  }, [activePilotSlots]);

  const getOwnedCount = (pilotId: number): number | undefined =>
    inventory ? inventory.ownedCounts?.[String(pilotId)] ?? 0 : undefined;

  const candidates = useMemo(() => {
    if (!catalog || !target) return [];
    const q = search.trim().toLowerCase();
    const normalizedDroneSlug = (dronePilotSlug || '').trim();
    return catalog.pilots
      .filter((p) => {
        if (normalizedDroneSlug && p.slug === normalizedDroneSlug) return false;
        const rk = ranksBySlug.get(p.rankSlug);
        if (isFlagshipTarget) {
          if (!p.isFleetCommander) return false;
        } else if (isRankFlagshipOnly(rk)) {
          return false;
        }
        if (!isFlagshipTarget) {
          if (rankFilter === 'admiral_tier') {
            if (!rk?.canPilotCommandShip) return false;
          } else if (rankFilter !== 'all' && p.rankSlug !== rankFilter) {
            return false;
          }
        }
        const owned = getOwnedCount(p.pilotId);
        if (ownedOnly && owned !== undefined && owned < 1) return false;
        if (preferredOnly && !isFlagshipTarget && target.unitClass) {
          if (p.preferredUnitClass !== target.unitClass) return false;
        }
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
  }, [catalog, target, search, rankFilter, ownedOnly, preferredOnly, isFlagshipTarget, activePilotSlots, units, ranksBySlug, inventory, dronePilotSlug]);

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
        className="w-[95vw] sm:max-w-5xl max-w-5xl max-h-[86vh] p-0 border-0 bg-transparent shadow-none flex flex-col"
      >
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="cyan"
          className="w-full max-h-[86vh] shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
          contentClassName="p-4 gap-3 flex flex-col min-h-0"
        >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2.5">
          <div className="font-sans">
            <DialogTitle className="font-display text-sm font-bold uppercase tracking-[0.08em] text-[var(--spa-cyan)] flex items-center gap-2">
              {isFlagshipTarget ? (
                <Crown className="size-4 text-[var(--spa-amber-hot)]" />
              ) : (
                <Shield className="size-4 text-[var(--spa-cyan)]" />
              )}
              {titleOverride ??
                (isFlagshipTarget
                  ? 'Fleet Commander Enlistment — Flagship Pilot Bay'
                  : `Pilot Enlistment — B${target.battalionIndex}·S${target.squadSlot}·Bay #${target.shipIndex + 1} (${formatUnitClassName(target.unitClass)})`)}
            </DialogTitle>
            {subtitleOverride ? (
              <DialogDescription className="text-xs text-[var(--spa-text-secondary)] mt-0.5">
                {subtitleOverride}
              </DialogDescription>
            ) : isFlagshipTarget ? (
              <DialogDescription className="text-xs text-[var(--spa-amber-hot)] mt-0.5">
                Flagship Pilot Bay: Assign a Fleet Commander for Flagship moveset overrides, fleet cosmetic override, and Arena seat portrait.
              </DialogDescription>
            ) : isCmdShip ? (
              <DialogDescription className="text-xs text-[var(--spa-amber-hot)] mt-0.5">
                Command Ship Bay: Exclusively accepts Admiral-tier pilots.
              </DialogDescription>
            ) : (
              <DialogDescription className="text-xs text-[var(--spa-text-secondary)] mt-0.5">
                Enlist a pilot to command this hull, or leave unpiloted as a Drone Unit (follows squad officer behavior).
              </DialogDescription>
            )}
          </div>

          <div className="flex items-center gap-2">
            {currentAssignedPilotId > 0 && (
              <ChamferButton
                type="button"
                size="xs"
                variant="telemetry"
                onClick={() => {
                  onRevertToDrone(target);
                  onClose();
                }}
              >
                {isFlagshipTarget ? <X className="size-3.5" /> : <Bot className="size-3.5" />}
                <span>{isFlagshipTarget ? 'Unassign Fleet Commander' : 'Revert to Drone'}</span>
              </ChamferButton>
            )}
            <ChamferButton
              type="button"
              size="xs"
              variant="ghost"
              onClick={onClose}
              aria-label="Close Pilot Enlistment"
              className="w-7"
            >
              <X className="size-4" />
            </ChamferButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search pilot name, callsign, faction, or preferred hull..."
            className="h-8 rounded-none text-xs font-sans bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] flex-1 min-w-[200px]"
          />
          {!isFlagshipTarget && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setRankFilter('all')}
                className={`px-2 py-1 spa-chamfer-sm border text-[10px] font-mono uppercase cursor-pointer spa-snap ${
                  rankFilter === 'all'
                    ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                    : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                }`}
              >
                All
              </button>
              {catalog.ranks.some((r) => r.canPilotCommandShip && !isRankFlagshipOnly(r)) && (
                <button
                  type="button"
                  onClick={() => setRankFilter('admiral_tier')}
                  className={`px-2 py-1 spa-chamfer-sm border text-[10px] font-mono uppercase cursor-pointer spa-snap ${
                    rankFilter === 'admiral_tier'
                      ? 'border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)]'
                      : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                  }`}
                >
                  Admiral Tier
                </button>
              )}
              {catalog.ranks
                .filter((r) => !isRankFlagshipOnly(r))
                .map((r) => (
                  <button
                    key={r.rankSlug}
                    type="button"
                    onClick={() => setRankFilter(r.rankSlug)}
                    title={r.displayName}
                    className={`inline-flex items-center gap-1 px-2 py-1 spa-chamfer-sm border text-[10px] font-mono uppercase cursor-pointer spa-snap ${
                      rankFilter === r.rankSlug
                        ? 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)]'
                        : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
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
          )}
          {!isFlagshipTarget && targetUnitClass && (
            <button
              type="button"
              onClick={() => setPreferredOnly((prev) => !prev)}
              className={`px-2 py-1 spa-chamfer-sm border text-[10px] font-mono uppercase cursor-pointer spa-snap ${
                preferredOnly
                  ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] text-[var(--spa-emerald)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
              }`}
            >
              Preferred Hull (★)
            </button>
          )}
          {inventory && (
            <label className="flex items-center gap-1.5 text-xs font-sans text-[var(--spa-text-secondary)] cursor-pointer">
              <Switch
                checked={ownedOnly}
                onCheckedChange={(checked) => {
                  setOwnedTouched(true);
                  setOwnedOnly(checked);
                }}
              />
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
              <div className="col-span-full py-10 text-center font-sans text-xs text-[var(--spa-text-muted)]">
                No matching pilots found.
              </div>
            )}
          </div>
        </ScrollArea>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
