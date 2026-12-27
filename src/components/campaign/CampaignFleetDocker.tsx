// src/components/campaign/CampaignFleetDocker.tsx
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Save } from 'lucide-react';
import {
  type PlayerCampaignLoadout,
  savePlayerCampaignLoadout,
} from '../../services/campaignService';
import {
  type PlayerFleetPilotSlot,
  type PlayerPilotCatalogResponse,
  type PlayerPilotInventory,
  fetchPlayerPilotCatalog,
  fetchPlayerPilotInventory,
} from '../../services/pilotFleetService';
import {
  type SPAConfigSnapshot,
  type SPASquadComp,
  type SPAUnitConfig,
  fetchSPACosmeticKits,
  fetchSPACosmeticsCatalog,
} from '../../services/spaService';
import { ALL_SQUAD_IDS } from '../../utils/groupingColors';
import {
  isFlagshipPilotSlot,
  validateFleetPilots,
} from '../../utils/pilotFleetValidation';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import {
  FleetDockCard,
  type FleetDockPilotContext,
  buildSquadsMap,
} from '../common/FleetDockCard';
import {
  PilotEnlistmentModal,
  type PilotEnlistmentTarget,
} from '../common/PilotEnlistmentModal';

export interface CampaignFleetDockerProps {
  activeCampaignId: number | null;
  activeCampaignLoadouts: PlayerCampaignLoadout[];
  selectedCampaignSlot: number;
  onSelectCampaignSlot: (slot: number) => void;
  config: SPAConfigSnapshot;
  campaignUnlockedUnits: SPAUnitConfig[];
  onLoadoutSaved: (loadout: PlayerCampaignLoadout) => void;
}

export const CampaignFleetDocker: React.FC<CampaignFleetDockerProps> = ({
  activeCampaignId,
  activeCampaignLoadouts,
  selectedCampaignSlot,
  onSelectCampaignSlot,
  config,
  campaignUnlockedUnits,
  onLoadoutSaved,
}) => {
  const [dockerSquads, setDockerSquads] = useState<Record<number, SPASquadComp>>(() =>
    buildSquadsMap()
  );
  const [dockerFlagshipPilotId, setDockerFlagshipPilotId] = useState<number>(0);
  const [dockerName, setDockerName] = useState<string>('Campaign Fleet 01');
  const [dockerSaving, setDockerSaving] = useState<boolean>(false);
  const [dockerToast, setDockerToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(
    null
  );
  const [pilotCatalog, setPilotCatalog] = useState<PlayerPilotCatalogResponse | null>(null);
  const [pilotInventory, setPilotInventory] = useState<PlayerPilotInventory | null>(null);
  const [enlistTarget, setEnlistTarget] = useState<PilotEnlistmentTarget | null>(null);

  useEffect(() => {
    void fetchSPACosmeticsCatalog();
    void fetchSPACosmeticKits();
    Promise.all([
      fetchPlayerPilotCatalog().catch(() => null),
      fetchPlayerPilotInventory().catch(() => null),
    ]).then(([cat, inv]) => {
      if (cat) setPilotCatalog(cat);
      if (inv) setPilotInventory(inv);
    });
  }, []);

  useEffect(() => {
    const saved = activeCampaignLoadouts.find((l) => l.slotIndex === selectedCampaignSlot);
    setDockerSquads(buildSquadsMap(saved?.squads));
    setDockerFlagshipPilotId(saved?.flagshipPilotId ?? 0);
    setDockerName(saved?.name || `Campaign Fleet 0${selectedCampaignSlot}`);
    setDockerToast(null);
  }, [activeCampaignId, selectedCampaignSlot, activeCampaignLoadouts]);

  const dockerPilotSlots = useMemo<PlayerFleetPilotSlot[]>(() => {
    const out: PlayerFleetPilotSlot[] = [];
    if (dockerFlagshipPilotId > 0) {
      out.push({
        battalionIndex: 0,
        squadSlot: 0,
        shipIndex: 0,
        unitClass: 'flagship',
        pilotId: dockerFlagshipPilotId,
      });
    }
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = dockerSquads[sqId];
      if (!sq) continue;
      const b = sqId <= 4 ? 1 : 2;
      const q = sqId <= 4 ? sqId : sqId - 4;
      sq.units.forEach((cls, sIdx) => {
        const pid = sq.pilotIds?.[sIdx] ?? 0;
        if (pid > 0) {
          out.push({
            battalionIndex: b,
            squadSlot: q,
            shipIndex: sIdx,
            unitClass: cls,
            pilotId: pid,
          });
        }
      });
    }
    return out;
  }, [dockerSquads, dockerFlagshipPilotId]);

  const dockerPilotValidation = useMemo(() => {
    if (!pilotCatalog) {
      return {
        valid: true,
        errors: [] as string[],
        slotErrors: new Map<string, string>(),
        admiralCountByBattalion: { 1: 0, 2: 0 } as Record<number, number>,
        grandAdmiralCount: 0,
        assignedPilotIds: new Set<number>(),
      };
    }
    return validateFleetPilots(dockerPilotSlots, pilotCatalog, config.units);
  }, [dockerPilotSlots, pilotCatalog, config.units]);

  const handleSetDockerPilot = useCallback((sqId: number, shipIndex: number, pilotId: number) => {
    setDockerSquads((prev) => {
      const sq = prev[sqId];
      if (!sq || shipIndex < 0 || shipIndex >= sq.units.length) return prev;
      const nextPids = Array.from({ length: sq.units.length }, (_, i) => sq.pilotIds?.[i] ?? 0);
      nextPids[shipIndex] = pilotId;
      return { ...prev, [sqId]: { ...sq, pilotIds: nextPids } };
    });
  }, []);

  const handleUpdateDockerSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      setDockerSquads((prev) => {
        const sq = prev[squadId];
        if (!sq) return prev;
        const nextSq = updater(sq);
        if (nextSq === sq) return prev;
        const nextPids = Array.from(
          { length: nextSq.units.length },
          (_, i) => nextSq.pilotIds?.[i] ?? 0
        );
        return { ...prev, [squadId]: { ...nextSq, pilotIds: nextPids } };
      });
    },
    []
  );

  const dockerPilotContext = useMemo<FleetDockPilotContext | undefined>(() => {
    if (!pilotCatalog) return undefined;
    return {
      catalog: pilotCatalog,
      slotErrors: dockerPilotValidation.slotErrors,
      flagshipPilotId: dockerFlagshipPilotId,
      showFlagshipBay: true,
      onOpenFlagshipEnlistment: () =>
        setEnlistTarget({
          squadId: 0,
          battalionIndex: 0,
          squadSlot: 0,
          shipIndex: 0,
          unitClass: 'flagship',
        }),
      onClearFlagshipPilot: () => setDockerFlagshipPilotId(0),
      onOpenPilotEnlistment: (target) => setEnlistTarget(target),
      onClearPilot: (sqId, shipIndex) => handleSetDockerPilot(sqId, shipIndex, 0),
    };
  }, [
    pilotCatalog,
    dockerPilotValidation.slotErrors,
    dockerFlagshipPilotId,
    handleSetDockerPilot,
  ]);

  const handleSaveCampaignLoadout = async () => {
    if (!activeCampaignId || !dockerPilotValidation.valid) return;
    setDockerSaving(true);
    setDockerToast(null);
    try {
      const squads = ALL_SQUAD_IDS.map((id) => dockerSquads[id])
        .filter((sq): sq is SPASquadComp => Boolean(sq && sq.units.length > 0))
        .map((sq) => ({ ...sq, name: sq.name.trim() || `Squad ${sq.id}` }));
      const res = await savePlayerCampaignLoadout({
        campaignId: activeCampaignId,
        slotIndex: selectedCampaignSlot,
        name: dockerName.trim() || `Campaign Fleet 0${selectedCampaignSlot}`,
        flagshipPilotId: dockerFlagshipPilotId,
        squads,
      });
      onLoadoutSaved(res.loadout);
      setDockerToast({
        kind: 'ok',
        text: `Saved "${res.loadout.name}" to Slot 0${selectedCampaignSlot}.`,
      });
    } catch (e) {
      setDockerToast({
        kind: 'err',
        text: e instanceof Error ? e.message : 'Failed to save campaign loadout',
      });
    } finally {
      setDockerSaving(false);
    }
  };

  return (
    <div
      className="max-w-6xl mx-auto flex flex-col gap-4"
    >
      <TacticalFrame
        variant="bulkhead"
        chamfer="md"
        accent="cyan"
        contentClassName="p-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          {[1, 2, 3, 4, 5].map((slot) => {
            const saved = activeCampaignLoadouts.find((l) => l.slotIndex === slot);
            const active = selectedCampaignSlot === slot;
            return (
              <ChamferButton
                key={slot}
                type="button"
                variant={active ? 'primary' : 'telemetry'}
                size="xs"
                onClick={() => onSelectCampaignSlot(slot)}
              >
                <span>
                  Slot 0{slot}
                  {saved ? ' ●' : ''}
                </span>
              </ChamferButton>
            );
          })}
          <input
            type="text"
            value={dockerName}
            onChange={(e) => setDockerName(e.target.value)}
            placeholder={`Campaign Fleet 0${selectedCampaignSlot}`}
            className="spa-input-deck h-8 px-2.5 font-mono text-xs w-52"
          />
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] font-mono text-[var(--spa-emerald)] uppercase">
            {campaignUnlockedUnits.length} Unlocked Hulls
          </span>
          <ChamferButton
            type="button"
            variant="primary"
            size="sm"
            disabled={dockerSaving || !dockerPilotValidation.valid}
            onClick={() => void handleSaveCampaignLoadout()}
          >
            <Save className="size-3.5" />
            <span>{dockerSaving ? 'Saving...' : 'Save Campaign Loadout'}</span>
          </ChamferButton>
        </div>
      </TacticalFrame>

      <FleetDockCard
        units={config.units}
        resources={config.resources}
        squadCostMultiplier={config.ruleset.squadCostMultiplier}
        squadsById={dockerSquads}
        onUpdateSquad={handleUpdateDockerSquad}
        deployableUnits={campaignUnlockedUnits}
        pilotDock={dockerPilotContext}
        statusToast={
          dockerToast ??
          (!dockerPilotValidation.valid
            ? {
                kind: 'err',
                text: dockerPilotValidation.errors[0] || 'Invalid pilot roster',
              }
            : null)
        }
        resetKey={selectedCampaignSlot}
      />

      <PilotEnlistmentModal
        target={enlistTarget}
        currentAssignedPilotId={
          enlistTarget
            ? isFlagshipPilotSlot(enlistTarget)
              ? dockerFlagshipPilotId
              : dockerSquads[enlistTarget.squadId]?.pilotIds?.[enlistTarget.shipIndex] ?? 0
            : 0
        }
        catalog={pilotCatalog}
        units={config.units}
        activePilotSlots={dockerPilotSlots}
        inventory={pilotInventory}
        onAssign={(t, pilotId) => {
          if (isFlagshipPilotSlot(t)) {
            setDockerFlagshipPilotId(pilotId);
          } else {
            handleSetDockerPilot(t.squadId, t.shipIndex, pilotId);
          }
          setEnlistTarget(null);
        }}
        onRevertToDrone={(t) => {
          if (isFlagshipPilotSlot(t)) {
            setDockerFlagshipPilotId(0);
          } else {
            handleSetDockerPilot(t.squadId, t.shipIndex, 0);
          }
        }}
        onClose={() => setEnlistTarget(null)}
      />
    </div>
  );
};
