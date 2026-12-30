// src/components/admin/pilotCreator/studio/FleetCommanderStudioWindow.tsx
// Draggable, resizable FloatingWindow for authoring Unified Fleet Commander systems
// directly inside Pilot Studio with live draft sync (Save Pilot commits everything atomically).
// 4 Tabs:
//   1. Flagship Moveset (Thrust/Velocity + Weapons only — strictly ZERO Shield/Hull/Armor/Regen)
//   2. AI Fleet (8 Squads via FleetDockCard + Auto-Fill Pilots)
//   3. AI Macro & Nav (CommanderDeployProfileSection + CommanderFlagshipNavSection)
//   4. Expressions & Barks (direct useMediaLibraryStore cutout/browse uploads + bark roster)

import React, { useCallback, useMemo, useState } from 'react';
import { Brain, Crosshair, MessageSquare, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import type {
  FlagshipUnitOverrides,
  FleetCommanderConfig,
  PilotAdminCatalogResponse,
  PilotProfile,
} from '../../../../services/pilotAdminService';
import {
  type AIDeployProfile,
  type AIFlagshipNavConfig,
  type SPASquadComp,
  type SPAUnitConfig,
  defaultAIDeployProfile,
  defaultAIFlagshipNavConfig,
  normalizeAIDeployProfile,
  normalizeAIFlagshipNavConfig,
} from '../../../../services/spaService';
import { ALL_SQUAD_IDS } from '../../../../utils/groupingColors';
import {
  type FleetCommanderSummary,
  countFlagshipOverrides,
  summarizeFleetCommanderConfig,
  validateFleetPilots,
} from '../../../../utils/pilotFleetValidation';
import { defaultSpriteFraming } from '@/utils/factionStyles';
import { FloatingWindow } from '../../../common/FloatingWindow';
import { buildSquadsMap } from '../../../common/FleetDockCard';
import { PilotEnlistmentModal } from '../../../common/PilotEnlistmentModal';
import { CommanderDeployProfileSection } from './CommanderDeployProfileSection';
import { CommanderFlagshipNavSection } from './CommanderFlagshipNavSection';
import type { CommanderDraft, SelectOption } from './loreAIUtils';
import {
  buildFleetSlotsFromSquads,
  buildPlayerCatalogShim,
  cloneSquadPilotIds,
  compactOverrides,
  computeAutoFillFleetPilots,
  squadsArrayToMap,
  squadsMapToArray,
} from './fleetCommanderStudioHelpers';
import { useFleetCommanderCampaign } from './useFleetCommanderCampaign';
import { FlagshipMovesetTab } from './FlagshipMovesetTab';
import { FleetCommanderFleetTab } from './FleetCommanderFleetTab';
import { FleetCommanderNarrativeTab } from './FleetCommanderNarrativeTab';

export type FleetCommanderStudioTab = 'moveset' | 'fleet' | 'macro-nav' | 'narrative';

export { countFlagshipOverrides, summarizeFleetCommanderConfig, type FleetCommanderSummary };

export interface FleetCommanderStudioWindowProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  pilotDraft: PilotProfile;
  savedBaseline?: PilotProfile | null;
  onUpdateDraft: (updater: (prev: PilotProfile) => PilotProfile) => void;
  catalog: PilotAdminCatalogResponse;
  unitsByClass: Record<string, SPAUnitConfig>;
}

export const FleetCommanderStudioWindow: React.FC<FleetCommanderStudioWindowProps> = ({
  isOpen,
  onClose,
  boundsRef,
  pilotDraft,
  savedBaseline,
  onUpdateDraft,
  catalog,
  unitsByClass,
}) => {
  const [activeTab, setActiveTab] = useState<FleetCommanderStudioTab>('moveset');
  const [fleetStatusToast, setFleetStatusToast] = useState<{
    kind: 'ok' | 'err';
    text: string;
  } | null>(null);
  const [enlistTarget, setEnlistTarget] = useState<{
    squadId: number;
    battalionIndex: number;
    squadSlot: number;
    shipIndex: number;
    unitClass: string;
  } | null>(null);

  const stockFlagship = unitsByClass['flagship'] ?? null;

  const fcConfig: FleetCommanderConfig = useMemo(
    () => pilotDraft.fleetCommanderConfig ?? {},
    [pilotDraft.fleetCommanderConfig]
  );

  const overrides: FlagshipUnitOverrides = useMemo(
    () => fcConfig.flagshipOverrides ?? {},
    [fcConfig.flagshipOverrides]
  );

  const deployProfile: AIDeployProfile = useMemo(
    () => normalizeAIDeployProfile(fcConfig.deployProfile ?? defaultAIDeployProfile()),
    [fcConfig.deployProfile]
  );

  const flagshipNavConfig: AIFlagshipNavConfig = useMemo(
    () => normalizeAIFlagshipNavConfig(fcConfig.flagshipNavConfig ?? defaultAIFlagshipNavConfig()),
    [fcConfig.flagshipNavConfig]
  );

  const squadsById = useMemo(() => squadsArrayToMap(fcConfig.squads), [fcConfig.squads]);

  const summary = useMemo(
    () => summarizeFleetCommanderConfig(pilotDraft, stockFlagship),
    [pilotDraft, stockFlagship]
  );

  const patchFcConfig = useCallback(
    (updater: (prev: FleetCommanderConfig) => FleetCommanderConfig) => {
      onUpdateDraft((prev) => ({
        ...prev,
        fleetCommanderConfig: updater(prev.fleetCommanderConfig ?? {}),
      }));
    },
    [onUpdateDraft]
  );

  const patchFlagshipOverrides = useCallback(
    (patch: Partial<FlagshipUnitOverrides>) => {
      patchFcConfig((prev) => ({
        ...prev,
        flagshipOverrides: compactOverrides(prev.flagshipOverrides, patch),
      }));
    },
    [patchFcConfig]
  );

  const resetAllFlagshipOverrides = useCallback(() => {
    patchFcConfig((prev) => ({
      ...prev,
      flagshipOverrides: undefined,
    }));
  }, [patchFcConfig]);

  // AI Fleet helpers
  const deployableUnits = useMemo(
    () =>
      Object.values(unitsByClass)
        .filter((u) => u.isEnabled && !u.isBase && u.unitClass !== 'flagship')
        .sort((a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)),
    [unitsByClass]
  );

  const playerCatalogShim = useMemo(() => buildPlayerCatalogShim(catalog), [catalog]);

  const currentFleetSlots = useMemo(() => buildFleetSlotsFromSquads(squadsById), [squadsById]);

  const fleetValidation = useMemo(
    () => validateFleetPilots(currentFleetSlots, playerCatalogShim, unitsByClass),
    [currentFleetSlots, playerCatalogShim, unitsByClass]
  );

  const handleUpdateSquad = useCallback(
    (squadId: number, updater: (sq: SPASquadComp) => SPASquadComp) => {
      patchFcConfig((prev) => {
        const map = squadsArrayToMap(prev.squads);
        const existing = map[squadId];
        if (!existing) return prev;
        const nextMap = { ...map, [squadId]: updater(existing) };
        return { ...prev, squads: squadsMapToArray(nextMap) };
      });
    },
    [patchFcConfig]
  );

  const handleAutoFillPilots = useCallback(() => {
    const { nextSquads, filled } = computeAutoFillFleetPilots({
      catalog,
      squadsById,
      unitsByClass,
      factionSlug: pilotDraft.factionSlug,
      excludePilotId: pilotDraft.pilotId || undefined,
    });
    patchFcConfig((prev) => ({ ...prev, squads: squadsMapToArray(nextSquads) }));
    setFleetStatusToast({
      kind: 'ok',
      text:
        filled > 0
          ? `Auto-filled ${filled} empty pilot bay${filled === 1 ? '' : 's'} (faction-prioritized).`
          : 'No empty bays eligible for auto-fill.',
    });
  }, [catalog, squadsById, unitsByClass, pilotDraft.factionSlug, pilotDraft.pilotId, patchFcConfig]);

  const handleClearAllSquads = useCallback(() => {
    patchFcConfig((prev) => ({ ...prev, squads: squadsMapToArray(buildSquadsMap([])) }));
    setFleetStatusToast({ kind: 'ok', text: 'Cleared all 8 AI fleet squads.' });
  }, [patchFcConfig]);

  // AI Macro & Nav adapter for existing CommanderDeployProfileSection & CommanderFlagshipNavSection
  const commanderDraftShim: CommanderDraft = useMemo(
    () => ({
      commanderId: pilotDraft.pilotId,
      name: pilotDraft.name,
      callsign: pilotDraft.callsign,
      bio: pilotDraft.bio,
      portraitPath: pilotDraft.portraitAssetKey,
      portraitFraming: defaultSpriteFraming(false),
      navyId: 0,
      rankId: 0,
      isEnabled: pilotDraft.isEnabled,
      deployProfile,
      flagshipNavConfig,
      squadsById,
    }),
    [pilotDraft, deployProfile, flagshipNavConfig, squadsById]
  );

  const savedBaselineShim: CommanderDraft | null = useMemo(() => {
    if (!savedBaseline) return null;
    const baseCfg = savedBaseline.fleetCommanderConfig ?? {};
    return {
      commanderId: savedBaseline.pilotId,
      name: savedBaseline.name,
      callsign: savedBaseline.callsign,
      bio: savedBaseline.bio,
      portraitPath: savedBaseline.portraitAssetKey,
      portraitFraming: defaultSpriteFraming(false),
      navyId: 0,
      rankId: 0,
      isEnabled: savedBaseline.isEnabled,
      deployProfile: normalizeAIDeployProfile(baseCfg.deployProfile ?? defaultAIDeployProfile()),
      flagshipNavConfig: normalizeAIFlagshipNavConfig(
        baseCfg.flagshipNavConfig ?? defaultAIFlagshipNavConfig()
      ),
      squadsById: squadsArrayToMap(baseCfg.squads),
    };
  }, [savedBaseline]);

  const roleSquadOptions: SelectOption[] = useMemo(() => {
    const opts: SelectOption[] = [{ value: '0', label: 'Auto-Detect by Composition' }];
    for (const sqId of ALL_SQUAD_IDS) {
      const sq = squadsById[sqId];
      const count = sq?.units?.length ?? 0;
      const nm = sq?.name?.trim() || `Squad ${sqId}`;
      opts.push({
        value: String(sqId),
        label: `Sq ${sqId}: ${nm} (${count} ships)`,
      });
    }
    return opts;
  }, [squadsById]);

  const handlePatchProfile = useCallback(
    (patch: Partial<AIDeployProfile>) => {
      patchFcConfig((prev) => ({
        ...prev,
        deployProfile: normalizeAIDeployProfile({
          ...(prev.deployProfile ?? defaultAIDeployProfile()),
          ...patch,
        }),
      }));
    },
    [patchFcConfig]
  );

  const handleAppendOpeningSquad = useCallback(
    (sqId: number) => {
      patchFcConfig((prev) => {
        const cur = normalizeAIDeployProfile(prev.deployProfile ?? defaultAIDeployProfile());
        const seq = [...(cur.openingSequence ?? []), sqId].slice(0, 6);
        return { ...prev, deployProfile: { ...cur, openingSequence: seq } };
      });
    },
    [patchFcConfig]
  );

  const handleRemoveOpeningStep = useCallback(
    (idx: number) => {
      patchFcConfig((prev) => {
        const cur = normalizeAIDeployProfile(prev.deployProfile ?? defaultAIDeployProfile());
        const seq = (cur.openingSequence ?? []).filter((_, i) => i !== idx);
        return { ...prev, deployProfile: { ...cur, openingSequence: seq } };
      });
    },
    [patchFcConfig]
  );

  const handlePatchNav = useCallback(
    (patch: Partial<AIFlagshipNavConfig>) => {
      patchFcConfig((prev) => ({
        ...prev,
        flagshipNavConfig: normalizeAIFlagshipNavConfig({
          ...(prev.flagshipNavConfig ?? defaultAIFlagshipNavConfig()),
          ...patch,
        }),
      }));
    },
    [patchFcConfig]
  );

  // Lazy campaign snapshot, linked Narrative Cast expressions & telemetry barks
  const campaign = useFleetCommanderCampaign({
    isOpen,
    activeTab,
    pilotDraft,
    catalog,
  });

  const tabs: Array<{ id: FleetCommanderStudioTab; label: string; icon: React.ReactNode }> = [
    { id: 'moveset', label: 'Flagship Moveset', icon: <Crosshair className="w-3.5 h-3.5" /> },
    { id: 'fleet', label: `AI Fleet (${summary.squadCount}/8)`, icon: <Users className="w-3.5 h-3.5" /> },
    { id: 'macro-nav', label: 'AI Macro & Nav', icon: <Brain className="w-3.5 h-3.5" /> },
    { id: 'narrative', label: 'Expressions & Barks', icon: <MessageSquare className="w-3.5 h-3.5" /> },
  ];

  return (
    <>
      <FloatingWindow
        title={`Fleet Command Studio — ${pilotDraft.name || 'New Pilot'}`}
        subtitle="Live-synced to Pilot Draft · Click Save Pilot in Pilot Studio to commit"
        badge={
          <span className="font-mono text-[10px] px-1.5 py-0.5 border border-amber-400/50 bg-amber-500/15 text-amber-300 uppercase tracking-wider">
            {summary.isTuned ? `${summary.overrideCount} Overrides` : 'Stock Flagship'} ·{' '}
            {summary.squadCount}/8 Squads
          </span>
        }
        accentColor="#f59e0b"
        isOpen={isOpen}
        onClose={onClose}
        boundsRef={boundsRef}
        portalToBody
        resizable
        collapsible
        defaultAnchor="top-right"
        defaultOffset={{ x: 24, y: 56 }}
        zIndex={55}
        widthClass="w-[920px]"
        maxHeightClass="max-h-[84vh]"
        minWidth={720}
        minHeight={520}
        maxWidth={1280}
        maxHeight={920}
      >
        <div className="flex flex-col gap-3">
          {/* 4-Tab Studio Bar */}
          <div className="flex flex-wrap items-center gap-1 border-b border-[var(--spa-border-dim)] pb-2">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'flex items-center gap-1.5 px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider border transition-colors',
                    active
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200 font-bold'
                      : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-panel)] text-[var(--spa-text-secondary)] hover:text-white hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* TAB 1: FLAGSHIP MOVESET */}
          {activeTab === 'moveset' && (
            <FlagshipMovesetTab
              stockFlagship={stockFlagship}
              overrides={overrides}
              summary={summary}
              onPatchOverrides={patchFlagshipOverrides}
              onResetAllOverrides={resetAllFlagshipOverrides}
            />
          )}

          {/* TAB 2: AI FLEET (8 SQUADS) */}
          {activeTab === 'fleet' && (
            <FleetCommanderFleetTab
              pilotName={pilotDraft.name}
              resetKey={pilotDraft.pilotId || pilotDraft.slug}
              unitsByClass={unitsByClass}
              deployableUnits={deployableUnits}
              squadsById={squadsById}
              playerCatalogShim={playerCatalogShim}
              slotErrors={fleetValidation.slotErrors}
              statusToast={fleetStatusToast}
              onDismissStatus={() => setFleetStatusToast(null)}
              onUpdateSquad={handleUpdateSquad}
              onAutoFillPilots={handleAutoFillPilots}
              onClearAllSquads={handleClearAllSquads}
              onOpenPilotEnlistment={(target) => setEnlistTarget(target)}
            />
          )}

          {/* TAB 3: AI MACRO & NAV */}
          {activeTab === 'macro-nav' && (
            <div className="flex flex-col gap-3">
              <CommanderDeployProfileSection
                draft={commanderDraftShim}
                savedBaseline={savedBaselineShim}
                roleSquadOptions={roleSquadOptions}
                openingSeqHighlight=""
                onPatchProfile={handlePatchProfile}
                onAppendOpeningSquad={handleAppendOpeningSquad}
                onRemoveOpeningStep={handleRemoveOpeningStep}
              />
              <CommanderFlagshipNavSection
                draft={commanderDraftShim}
                savedBaseline={savedBaselineShim}
                onPatchNav={handlePatchNav}
              />
            </div>
          )}

          {/* TAB 4: EXPRESSIONS & BARKS */}
          {activeTab === 'narrative' && (
            <FleetCommanderNarrativeTab
              pilotId={pilotDraft.pilotId}
              pilotName={pilotDraft.name}
              campaignLoading={campaign.campaignLoading}
              campaignErr={campaign.campaignErr}
              narrativeBusy={campaign.narrativeBusy}
              narrativeMsg={campaign.narrativeMsg}
              linkedCharacter={campaign.linkedCharacter}
              pilotBarks={campaign.pilotBarks}
              expressionTags={campaign.expressionTags}
              onRefresh={() => void campaign.refreshCampaignSnap()}
              onOpenExpressionMediaPicker={campaign.openExpressionMediaPicker}
              onDeleteExpression={(exprId, tag) => void campaign.handleDeleteExpression(exprId, tag)}
            />
          )}
        </div>
      </FloatingWindow>

      {/* Manual Pilot Enlistment Modal for AI Fleet Squad Bays */}
      <PilotEnlistmentModal
        target={enlistTarget}
        currentAssignedPilotId={
          enlistTarget
            ? squadsById[enlistTarget.squadId]?.pilotIds?.[enlistTarget.shipIndex] ?? 0
            : 0
        }
        catalog={playerCatalogShim}
        units={unitsByClass}
        activePilotSlots={currentFleetSlots}
        onClose={() => setEnlistTarget(null)}
        onAssign={(target, pilotId) => {
          handleUpdateSquad(target.squadId, (sq) => ({
            ...sq,
            pilotIds: cloneSquadPilotIds(sq, target.shipIndex, pilotId),
          }));
          setEnlistTarget(null);
        }}
        onRevertToDrone={(target) => {
          handleUpdateSquad(target.squadId, (sq) => ({
            ...sq,
            pilotIds: cloneSquadPilotIds(sq, target.shipIndex, 0),
          }));
          setEnlistTarget(null);
        }}
      />
    </>
  );
};
