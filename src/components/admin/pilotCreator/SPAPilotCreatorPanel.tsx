// src/components/admin/pilotCreator/SPAPilotCreatorPanel.tsx
// 100% Data-Driven Admin Pilot Creator Workbench Orchestrator:
//   1. Pilot Identity, MinIO Artwork Uploads, Color Creator & Live 2:3 Card Preview
//   2. Tier-Gated Kit Builder & Unified Fleet Commander Studio
//   3. Visual Linear Evo Tree Editor (enforces upward promotion & evolvable ranks)
//   4. Catalog & Rank Config (DB-driven ranks, symbols, Color Creator palettes, doctrines, skills, perks)
import React, { useRef } from 'react';
import { AlertTriangle, Check, RefreshCw, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DeckButton,
  DraftActionBar,
  LaneScopeBar,
  TacticalSelect,
  WorkbenchCommitBar,
} from '@/components/admin/ui';
import { useNavigationGuard, useWorkspaceDirty } from '../../../config/shellStore';
import type { LoreNation, SPARuleset } from '../../../services/spaService';
import type { PilotAdminCatalogResponse } from '../../../services/pilotAdminService';
import type { PilotCreatorSubTab } from '../spaAdmin/AdminNavDrawer';
import { SPAPilotPacksEditor } from './SPAPilotPacksEditor';
import { PilotLibraryRail } from './studio/PilotLibraryRail';
import { PilotPreviewColumn } from './studio/PilotPreviewColumn';
import { PilotInspectorPane } from './studio/PilotInspectorPane';
import { FleetCommanderStudioWindow } from './studio/FleetCommanderStudioWindow';
import { PilotEvoTreeTab } from './PilotEvoTreeTab';
import { DRONE_PILOT_NONE_VALUE, usePilotCreatorState } from './usePilotCreatorState';
import { usePilotCreatorActions } from './usePilotCreatorActions';
import { PilotCreatorCatalogTab } from './PilotCreatorCatalogTab';
import { PilotCreatorDialogs } from './PilotCreatorDialogs';

export interface SPAPilotCreatorPanelProps {
  activeSubTab: PilotCreatorSubTab;
  loreNations?: LoreNation[];
  activeRuleset?: SPARuleset;
  isAdmin?: boolean;
  playerId?: number;
  onConfigChanged?: () => void | Promise<void>;
  onCatalogChanged?: (catalog: PilotAdminCatalogResponse) => void;
}

export const SPAPilotCreatorPanel: React.FC<SPAPilotCreatorPanelProps> = ({
  activeSubTab,
  loreNations = [],
  activeRuleset,
  isAdmin = true,
  playerId = 0,
  onConfigChanged,
  onCatalogChanged,
}) => {
  const studioBoundsRef = useRef<HTMLDivElement | null>(null);
  const subTab = activeSubTab;

  const state = usePilotCreatorState({
    loreNations,
    activeRuleset,
    isAdmin,
    playerId,
    onCatalogChanged,
  });

  const actions = usePilotCreatorActions({
    state,
    onConfigChanged,
  });

  useWorkspaceDirty('pilot-editor', state.totalDirtyCount);
  useNavigationGuard('pilot-editor', () => {
    const parts: string[] = [];
    if (state.pilotDirtyCount > 0) {
      parts.push(
        `${state.pilotDirtyCount} unsaved edit(s) on pilot "${state.pilotDraft.name || 'New Pilot'}"`
      );
    }
    const dirtyCatalogNames: string[] = [];
    if (state.rankDraftDirty) dirtyCatalogNames.push('Ranks');
    if (state.doctrineDraftDirty) dirtyCatalogNames.push('Doctrines');
    if (state.skillDraftDirty) dirtyCatalogNames.push('Skills');
    if (state.perkDraftDirty) dirtyCatalogNames.push('Perks');
    if (dirtyCatalogNames.length > 0) {
      parts.push(`unsaved Catalog edits (${dirtyCatalogNames.join(', ')})`);
    }
    return parts.length > 0 ? `You have ${parts.join(' and ')}.` : null;
  });

  if (state.loading && !state.catalog) {
    return (
      <div className="p-8 font-mono text-xs text-[var(--spa-text-secondary)]">
        Loading Pilot System catalog from PostgreSQL...
      </div>
    );
  }

  return (
    <div
      ref={studioBoundsRef}
      className="flex flex-col flex-1 h-full min-h-0 overflow-hidden gap-3 font-sans text-[var(--spa-text-primary)]"
    >
      {/* Header + Reload Action */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2.5">
        <div>
          <h2 className="font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] flex items-center gap-2">
            <Users className="size-4" />
            <span>Pilot Creator &amp; Card Studio</span>
          </h2>
          <p className="font-mono text-[10px] text-[var(--spa-text-secondary)] mt-0.5">
            Upload pilot sprites &amp; card backdrops to MinIO, customize colors, configure
            tier-gated kits, and manage ranks.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin && (
            <div className="flex items-center gap-2 w-fit max-w-[360px]">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-text-secondary)] whitespace-nowrap">
                Generic Drone Pilot
              </span>
              <div className="w-fit min-w-[180px] max-w-[260px]">
                <TacticalSelect
                  compact
                  accent="amber"
                  ariaLabel="Generic Drone Pilot"
                  disabled={state.busy || state.savingDronePilot || !state.catalog}
                  value={state.currentDronePilotSlug || DRONE_PILOT_NONE_VALUE}
                  onValueChange={(val) => void actions.handleDronePilotSlugChange(val)}
                  options={state.dronePilotOptions}
                  triggerClassName="w-fit max-w-[260px]"
                />
              </div>
            </div>
          )}

          <DeckButton
            size="sm"
            variant="outline"
            disabled={state.busy || state.savingDronePilot}
            title="Reload catalog from server"
            onClick={() => void state.loadCatalog()}
          >
            <RefreshCw className="size-3.5" />
            <span>Reload Catalog</span>
          </DeckButton>
        </div>
      </div>

      {state.statusMsg && (subTab !== 'editor' || !state.catalog) && (
        <div
          className={cn(
            'shrink-0 px-3 py-2 rounded-none border-2 font-mono text-xs flex items-center gap-2',
            state.statusMsg.kind === 'ok'
              ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] text-[var(--spa-emerald)]'
              : 'bg-[var(--spa-danger-dim)] border-[var(--spa-danger)] text-[var(--spa-danger)]'
          )}
        >
          {state.statusMsg.kind === 'ok' ? (
            <Check className="size-4 shrink-0" />
          ) : (
            <AlertTriangle className="size-4 shrink-0" />
          )}
          <span>{state.statusMsg.text}</span>
        </div>
      )}

      {/* SUB-TAB 1: 3-COLUMN PILOT STUDIO */}
      {subTab === 'editor' && state.catalog && (() => {
        const isReadOnlyLive = Boolean(
          !isAdmin && state.pilotDraft.pilotId > 0 && state.pilotDraft.isPublished !== false
        );
        return (
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col gap-2">
          {state.pilotDraft.pilotId > 0 && (
            <DraftActionBar
              item={state.pilotDraft}
              isAdmin={isAdmin}
              busy={state.busy}
              onCloneToDraft={() => void actions.handleClonePilotToDraft()}
              onToggleSandbox={(next) => void actions.handleTogglePilotSandbox(next)}
              onPublish={isAdmin ? () => void actions.handlePublishPilot() : undefined}
              onDeactivate={isAdmin ? () => void actions.handleDeactivatePilot() : undefined}
              className="shrink-0"
            />
          )}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-3 items-stretch overflow-hidden">
            <PilotLibraryRail
              catalog={state.catalog}
              selectedPilotId={state.pilotDraft.pilotId}
              effectiveFactions={state.effectiveFactions}
              factionsByKey={state.factionsByKey}
              nationLabelsByKey={state.nationLabelsByKey}
              ranksBySlug={state.ranksBySlug}
              doctrinesById={state.doctrinesById}
              skillsById={state.skillsById}
              perksById={state.perksById}
              unitModifierRegistryMap={state.unitModifierRegistryMap}
              busy={state.busy}
              onBusyChange={state.setBusy}
              onSelectPilot={actions.requestSelectPilot}
              onCatalogUpdated={state.applyCatalogUpdate}
              onStatus={state.setStatusMsg}
              headerExtra={
                <LaneScopeBar
                  compact
                  scope={state.laneScope}
                  onScopeChange={state.setLaneScope}
                  authorFilter={state.authorFilter}
                  onAuthorFilterChange={state.setAuthorFilter}
                  sortBy={state.sortBy}
                  onSortChange={state.setSortBy}
                  devAuthors={state.devAuthors}
                  isAdmin={isAdmin}
                />
              }
            />

            <PilotPreviewColumn
              pilotDraft={state.pilotDraft}
              selectedRank={state.selectedRank}
              selectedFaction={state.selectedFaction}
              nationLabelsByKey={state.nationLabelsByKey}
              doctrinesById={state.doctrinesById}
              skillsById={state.skillsById}
              perksById={state.perksById}
              unitModifierRegistryMap={state.unitModifierRegistryMap}
              cosmeticKitDraft={state.cosmeticKitDraft}
              stockFlagship={state.unitsByClass['flagship'] ?? null}
              activePortraitFraming={state.activePortraitFraming}
              busy={state.busy}
              onUpdateDraft={state.setPilotDraft}
              onError={(msg) => state.setStatusMsg({ kind: 'err', text: msg })}
            />

            <PilotInspectorPane
              catalog={state.catalog}
              pilotDraft={state.pilotDraft}
              savedPilot={state.savedPilot}
              inspectorTab={state.inspectorTab}
              onInspectorTabChange={state.setInspectorTab}
              selectedRank={state.selectedRank}
              selectedFaction={state.selectedFaction}
              selectedRankOrder={state.selectedRankOrder}
              canConfigureAux={state.canConfigureAux}
              effectiveFactions={state.effectiveFactions}
              activePortraitFraming={state.activePortraitFraming}
              cosmeticKits={state.cosmeticKits}
              cosmeticKitDraft={state.cosmeticKitDraft}
              legalDoctrines={state.legalDoctrines}
              legalSkills={state.legalSkills}
              legalPerks={state.legalPerks}
              equippedLegalDoctrineCount={state.equippedLegalDoctrineCount}
              equippedLegalSkillCount={state.equippedLegalSkillCount}
              equippedLegalPerkCount={state.equippedLegalPerkCount}
              unitModifierRegistryMap={state.unitModifierRegistryMap}
              busy={state.busy}
              fleetStudioOpen={state.fleetStudioOpen}
              stockFlagship={state.unitsByClass['flagship'] ?? null}
              onToggleFleetStudio={() => state.setFleetStudioOpen((v) => !v)}
              onCloseFleetStudio={() => state.setFleetStudioOpen(false)}
              onUpdateDraft={state.setPilotDraft}
              onRankChange={actions.handleRankChange}
              onUndoRankChange={actions.handleUndoRankChange}
              onToggleKitId={actions.toggleId}
              onGrantPilotToSelf={(p) => void actions.handleGrantPilotToSelf(p)}
              onRequestDelete={state.setPendingConfirmDelete}
              onChangeCosmeticDraft={actions.handleChangeCosmeticDraft}
              onBindExistingCosmeticKit={actions.handleBindExistingCosmeticKit}
              onCosmeticCatalogUpdated={actions.handleCosmeticCatalogUpdated}
              onStatus={state.setStatusMsg}
              isAdmin={isAdmin}
            />
          </div>

          <WorkbenchCommitBar
            dirtyCount={state.pilotDirtyCount}
            invalidReason={
              isReadOnlyLive
                ? 'Live pilots are read-only — clone to My Drafts to edit'
                : state.pilotInvalidReason
            }
            saving={state.busy}
            commitDisabled={state.busy || isReadOnlyLive || Boolean(state.pilotInvalidReason)}
            statusMessage={state.statusMsg?.kind === 'ok' ? state.statusMsg.text : null}
            errorMessage={state.statusMsg?.kind === 'err' ? state.statusMsg.text : null}
            onDismissToast={() => state.setStatusMsg(null)}
            onDiscard={
              state.pilotDirtyCount > 0
                ? () => state.resetPilotDraftTo(state.baselinePilot)
                : undefined
            }
            onCommit={() => void actions.handleSavePilot()}
            commitLabel={isReadOnlyLive ? 'READ-ONLY' : 'SAVE PILOT'}
            alwaysVisible
            hotkeysDisabled={
              state.pendingConfirmDelete !== null || state.pendingPilotSwitch !== null
            }
          />

          <FleetCommanderStudioWindow
            isOpen={state.fleetStudioOpen && Boolean(state.pilotDraft.isFleetCommander)}
            onClose={() => state.setFleetStudioOpen(false)}
            boundsRef={studioBoundsRef}
            pilotDraft={state.pilotDraft}
            savedBaseline={state.savedPilot}
            onUpdateDraft={state.setPilotDraft}
            catalog={state.catalog}
            unitsByClass={state.unitsByClass}
          />
        </div>
        );
      })()}

      {/* SUB-TAB 2: VISUAL LINEAR EVO TREE EDITOR */}
      {subTab === 'evo' && state.catalog && (
        <PilotEvoTreeTab
          catalog={state.catalog}
          pilotsById={state.pilotsById}
          ranksBySlug={state.ranksBySlug}
          busy={state.busy}
          onBusyChange={state.setBusy}
          onCatalogUpdated={state.applyCatalogUpdate}
          onStatus={state.setStatusMsg}
        />
      )}

      {/* SUB-TAB 3: REQUISITION PACK STUDIO & DISMANTLE YIELDS */}
      {subTab === 'packs' && state.catalog && (
        <SPAPilotPacksEditor
          catalog={state.catalog}
          onCatalogUpdated={state.applyCatalogUpdate}
          onNotify={state.setStatusMsg}
        />
      )}

      {/* SUB-TAB 4: 100% DATA-DRIVEN RANKS & MASTER CATALOGS */}
      {subTab === 'catalog' && state.catalog && (
        <PilotCreatorCatalogTab
          catalog={state.catalog}
          catalogView={state.catalogView}
          catalogDirtyByView={state.catalogDirtyByView}
          doctrineFilter={state.doctrineFilter}
          doctrineCounts={state.doctrineCounts}
          rankDraft={state.rankDraft}
          doctrineDraft={state.doctrineDraft}
          skillDraft={state.skillDraft}
          perkDraft={state.perkDraft}
          unitModifierRegistry={state.unitModifierRegistry}
          usingFallbackUnitRegistry={state.usingFallbackUnitRegistry}
          unitModifierRegistryMap={state.unitModifierRegistryMap}
          busy={state.busy}
          onRequestViewChange={actions.requestCatalogViewChange}
          onSelectRank={actions.requestSelectRank}
          onChangeRankDraft={state.setRankDraft}
          onJumpToDoctrines={actions.requestJumpToDoctrines}
          onChangeDoctrineFilter={state.setDoctrineFilter}
          onChangeDoctrineDraft={actions.handleDoctrineDraftChange}
          onChangeSkillDraft={state.setSkillDraft}
          onSelectSkill={actions.requestSelectSkill}
          onChangePerkDraft={state.setPerkDraft}
          onSelectPerk={actions.requestSelectPerk}
          onRequestDelete={state.setPendingConfirmDelete}
          onBusyChange={state.setBusy}
          onCatalogUpdated={state.applyCatalogUpdate}
          onStatus={state.setStatusMsg}
        />
      )}

      <PilotCreatorDialogs
        busy={state.busy}
        pendingConfirmDelete={state.pendingConfirmDelete}
        onCancelDelete={() => state.setPendingConfirmDelete(null)}
        onConfirmDelete={() => void actions.executeConfirmedDelete()}
        pendingPilotSwitch={state.pendingPilotSwitch}
        pilotDirtyCount={state.pilotDirtyCount}
        pilotName={state.pilotDraft.name}
        onCancelPilotSwitch={() => state.setPendingPilotSwitch(null)}
        onDiscardPilotSwitch={(next) => state.resetPilotDraftTo(next)}
        onSavePilot={actions.handleSavePilot}
        onResetPilotDraftTo={state.resetPilotDraftTo}
        pendingCatalogNav={state.pendingCatalogNav}
        catalogView={state.catalogView}
        activeCatalogValidationError={state.activeCatalogValidationError}
        onCancelCatalogNav={() => state.setPendingCatalogNav(null)}
        onResetCatalogViewDraft={actions.resetCatalogViewDraft}
        onExecuteCatalogNav={actions.executeCatalogNav}
        onSaveActiveCatalogDraft={actions.handleSaveActiveCatalogDraft}
      />
    </div>
  );
};
