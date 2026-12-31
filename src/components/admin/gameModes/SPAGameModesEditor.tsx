// src/components/admin/gameModes/SPAGameModesEditor.tsx
// Toonami Broadcast Deck Game Mode Builder Studio inside SPAAdminDashboard Arena Config.
// Orchestrates state, undo stack, template hydration, save/delete, nav guards, and commit bar.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { useWorkspaceDirty } from '../../../config/shellStore';
import { fetchMaps, type MapDefinition } from '../../../services/mapService';
import {
  type SPAGameMode,
  type SPAUnitConfig,
  adminCloneSPAGameModeDraft,
  adminDeactivateSPAGameMode,
  adminDeleteSPAGameMode,
  adminListSPAGameModes,
  adminPublishSPAGameMode,
  adminSaveSPAGameMode,
  adminSetSPAGameModeSandbox,
} from '../../../services/spaService';
import { fetchPlayerPilotCatalog } from '../../../services/pilotFleetService';
import type { PilotProfile } from '../../../services/pilotAdminService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../utils/unitFormatting';
import {
  AdminConfirmDialog,
  DraftActionBar,
  LaneScopeBar,
  type TacticalChipOption,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useDevAuthors,
  useUndoStack,
  type LaneScope,
  type LaneSortBy,
} from '../ui';
import {
  MODE_BLUEPRINT_TEMPLATES,
  type ModeTemplateId,
  hydrateMode,
} from './gameModeTemplates';
import {
  computeModeDirtyCount,
  computeModeValidationWarnings,
} from './gameModeValidation';
import { ModeHeaderAndTemplates } from './editor/ModeHeaderAndTemplates';
import { ModeIdentityAndSpawningSection } from './editor/ModeIdentityAndSpawningSection';
import { ModeFormatRespawnSection } from './editor/ModeFormatRespawnSection';
import { ModeTeamsAndWinSection } from './editor/ModeTeamsAndWinSection';
import { ModeEconomyAndRosterSection } from './editor/ModeEconomyAndRosterSection';
import { ModeMapsAndVignetteSection } from './editor/ModeMapsAndVignetteSection';

export interface SPAGameModesEditorProps {
  gameModes: SPAGameMode[];
  units: Record<string, SPAUnitConfig>;
  onModesChanged: () => Promise<void> | void;
  isAdmin?: boolean;
  playerId?: number;
}

type PendingNavAction =
  | { kind: 'select'; modeKey: string }
  | { kind: 'new'; templateId: ModeTemplateId }
  | { kind: 'duplicate' };

export const SPAGameModesEditor: React.FC<SPAGameModesEditorProps> = ({
  gameModes,
  units,
  onModesChanged,
  isAdmin = true,
  playerId,
}) => {
  const [laneScope, setLaneScope] = useState<LaneScope>('live');
  const [authorFilter, setAuthorFilter] = useState<number | null>(null);
  const [sortBy, setSortBy] = useState<LaneSortBy>('updated_desc');
  const devAuthors = useDevAuthors(isAdmin);
  const [draftLaneModes, setDraftLaneModes] = useState<SPAGameMode[]>([]);

  const loadDraftModes = useCallback(async () => {
    try {
      const list = await adminListSPAGameModes({
        scope: 'drafts',
        authorId: isAdmin ? authorFilter : undefined,
        sortBy,
      });
      setDraftLaneModes(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load draft game modes');
    }
  }, [isAdmin, authorFilter, sortBy]);

  useEffect(() => {
    if (laneScope !== 'drafts') return;
    void loadDraftModes();
  }, [laneScope, loadDraftModes]);

  const activeModes = laneScope === 'live' ? gameModes : draftLaneModes;

  const refreshActiveLane = useCallback(async () => {
    if (laneScope === 'drafts') {
      await loadDraftModes();
    } else {
      await onModesChanged();
    }
  }, [laneScope, loadDraftModes, onModesChanged]);

  const [selectedKey, setSelectedKey] = useState<string>(() => gameModes[0]?.modeKey ?? '');
  const draftStack = useUndoStack<SPAGameMode | null>(
    gameModes[0] ? hydrateMode(gameModes[0]) : null
  );
  const draft = draftStack.state;

  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [showTemplateTray, setShowTemplateTray] = useState(false);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [pilotCatalog, setPilotCatalog] = useState<PilotProfile[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [pendingNav, setPendingNav] = useState<PendingNavAction | null>(null);

  useEffect(() => {
    let active = true;
    const loadArenaMaps = (forceRefresh: boolean) => {
      fetchMaps('arena', false, forceRefresh, true)
        .then((list) => {
          if (active) setArenaMaps(list);
        })
        .catch(() => {
          if (active) setArenaMaps([]);
        });
    };
    loadArenaMaps(false);
    const onConfigUpdated = () => loadArenaMaps(true);
    window.addEventListener('spa:config-updated', onConfigUpdated);
    fetchPlayerPilotCatalog()
      .then((res) => {
        if (active) {
          setPilotCatalog(
            (res.pilots ?? [])
              .filter((p) => p.isEnabled)
              .sort((a, b) => a.name.localeCompare(b.name))
          );
        }
      })
      .catch(() => {
        if (active) setPilotCatalog([]);
      });
    return () => {
      active = false;
      window.removeEventListener('spa:config-updated', onConfigUpdated);
    };
  }, []);

  const pendingCreatedKeyRef = useRef<string | null>(null);
  const lastSyncedKeyRef = useRef<string>(gameModes[0]?.modeKey ?? '');
  const dirtyFieldCountRef = useRef<number>(0);

  useEffect(() => {
    if (isCreatingNew) return;
    const pendingKey = pendingCreatedKeyRef.current;
    if (pendingKey) {
      const pendingFound = activeModes.find((m) => m.modeKey === pendingKey);
      if (!pendingFound) return;
      pendingCreatedKeyRef.current = null;
      lastSyncedKeyRef.current = pendingFound.modeKey;
      setSelectedKey(pendingFound.modeKey);
      draftStack.reset(hydrateMode(pendingFound));
      return;
    }
    const exactMatch = activeModes.find((m) => m.modeKey === selectedKey) ?? null;
    const keyChanged = selectedKey !== lastSyncedKeyRef.current;
    if (exactMatch) {
      if (!keyChanged && (dirtyFieldCountRef.current > 0 || draftStack.canUndo)) {
        return;
      }
      lastSyncedKeyRef.current = exactMatch.modeKey;
      draftStack.reset(hydrateMode(exactMatch));
      return;
    }
    const fallback = activeModes[0] ?? null;
    if (fallback) {
      lastSyncedKeyRef.current = fallback.modeKey;
      setSelectedKey(fallback.modeKey);
      draftStack.reset(hydrateMode(fallback));
    } else {
      lastSyncedKeyRef.current = '';
      draftStack.reset(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModes, selectedKey, isCreatingNew]);

  const savedSelected = useMemo(() => {
    if (isCreatingNew) return null;
    const raw = activeModes.find((m) => m.modeKey === selectedKey) ?? null;
    return raw ? hydrateMode(raw) : null;
  }, [activeModes, selectedKey, isCreatingNew]);

  const canCreate = isAdmin || laneScope === 'drafts';
  const canMutateSelected = useMemo(() => {
    if (isCreatingNew) return canCreate;
    if (!savedSelected) return false;
    if (isAdmin) return true;
    return savedSelected.isPublished === false && (!playerId || savedSelected.authorId === playerId);
  }, [isCreatingNew, canCreate, savedSelected, isAdmin, playerId]);

  const isRuleDirty = <K extends keyof SPAGameMode['rules']>(key: K): boolean =>
    Boolean(
      savedSelected &&
        draft &&
        JSON.stringify(draft.rules[key]) !== JSON.stringify(savedSelected.rules[key])
    );

  const isWinDirty = <K extends keyof SPAGameMode['winConditions']>(key: K): boolean =>
    Boolean(
      savedSelected && draft && draft.winConditions[key] !== savedSelected.winConditions[key]
    );

  const isTopDirty = <K extends keyof SPAGameMode>(key: K): boolean =>
    Boolean(savedSelected && draft && draft[key] !== savedSelected[key]);

  const dirtyFieldCount = useMemo(
    () => computeModeDirtyCount(draft, savedSelected, isCreatingNew),
    [isCreatingNew, savedSelected, draft]
  );

  dirtyFieldCountRef.current = dirtyFieldCount;
  useWorkspaceDirty('game-modes', dirtyFieldCount);

  const patchDraft = useCallback(
    (patch: Partial<SPAGameMode>) => {
      draftStack.push((prev) => (prev ? { ...prev, ...patch } : prev));
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const patchRules = useCallback(
    (patch: Partial<SPAGameMode['rules']>) => {
      draftStack.push((prev) => {
        if (!prev) return prev;
        const nextRules = { ...prev.rules, ...patch };
        let nextRequiresAnchors = prev.requiresBaseAnchors;
        // Maintain smart invariants when toggling Spawn Base
        if (patch.spawnBase === false) {
          nextRules.resourceHolder = 'flagship';
          nextRules.harvesterDeliveryTarget = 'flagship';
          nextRules.baseHealthIsResource = false;
          nextRules.basePointDefenseEnabled = false;
          nextRules.keepDerelictBaseOnElim = false;
          if (nextRules.flagshipSpawnMode === 'near_base') {
            nextRules.flagshipSpawnMode = 'symmetric_random';
          }
          if (nextRules.deployOrigin === 'base_only') {
            nextRules.deployOrigin = 'flagship_only';
          }
          nextRequiresAnchors = false;
        } else if (patch.spawnBase === true) {
          nextRules.seatAvailabilityMode = 'map_anchors';
          nextRequiresAnchors = true;
        }
        if (patch.allowTeams === false) {
          nextRules.teamFormat = 'ffa_only';
        }
        return {
          ...prev,
          requiresBaseAnchors: nextRequiresAnchors,
          rules: nextRules,
        };
      });
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const patchWin = useCallback(
    (patch: Partial<SPAGameMode['winConditions']>) => {
      draftStack.push((prev) =>
        prev ? { ...prev, winConditions: { ...prev.winConditions, ...patch } } : prev
      );
      setStatusMsg(null);
      setErrorMsg(null);
    },
    [draftStack]
  );

  const executeNav = (action: PendingNavAction) => {
    pendingCreatedKeyRef.current = null;
    setStatusMsg(null);
    setErrorMsg(null);
    setShowTemplateTray(false);
    if (action.kind === 'select') {
      const target = activeModes.find((m) => m.modeKey === action.modeKey) ?? null;
      setIsCreatingNew(false);
      setSelectedKey(action.modeKey);
      lastSyncedKeyRef.current = action.modeKey;
      draftStack.reset(target ? hydrateMode(target) : null);
    } else if (action.kind === 'duplicate' && draft) {
      const nextOrder =
        activeModes.reduce((max, m) => Math.max(max, m.displayOrder || 0), 0) + 10;
      const cloned = hydrateMode({
        ...draft,
        modeKey: `${draft.modeKey}_copy_${Date.now().toString(36).slice(-3)}`,
        displayName: `${draft.displayName} Copy`,
        isBuiltin: false,
        displayOrder: nextOrder,
      });
      setIsCreatingNew(true);
      setSelectedKey('');
      lastSyncedKeyRef.current = '';
      draftStack.reset(cloned);
    } else if (action.kind === 'new') {
      const nextOrder =
        activeModes.reduce((max, m) => Math.max(max, m.displayOrder || 0), 0) + 10;
      const tmpl =
        MODE_BLUEPRINT_TEMPLATES.find((t) => t.id === action.templateId) ||
        MODE_BLUEPRINT_TEMPLATES[0];
      setIsCreatingNew(true);
      setSelectedKey('');
      lastSyncedKeyRef.current = '';
      draftStack.reset(tmpl.build(nextOrder));
    }
  };

  const handleSelectMode = (modeKey: string) => {
    if (!isCreatingNew && modeKey === selectedKey) return;
    if (dirtyFieldCount > 0) {
      setPendingNav({ kind: 'select', modeKey });
      return;
    }
    executeNav({ kind: 'select', modeKey });
  };

  const handleCreateFromTemplate = (templateId: ModeTemplateId) => {
    if (dirtyFieldCount > 0) {
      setPendingNav({ kind: 'new', templateId });
      return;
    }
    executeNav({ kind: 'new', templateId });
  };

  const handleDuplicate = () => {
    if (!draft) return;
    if (dirtyFieldCount > 0) {
      setPendingNav({ kind: 'duplicate' });
      return;
    }
    executeNav({ kind: 'duplicate' });
  };

  const handleDiscard = () => {
    setStatusMsg(null);
    setErrorMsg(null);
    if (isCreatingNew) {
      const fallback = activeModes[0] ?? null;
      setIsCreatingNew(false);
      if (fallback) {
        setSelectedKey(fallback.modeKey);
        draftStack.reset(hydrateMode(fallback));
      } else {
        draftStack.reset(null);
      }
      return;
    }
    if (savedSelected) {
      draftStack.reset(hydrateMode(savedSelected));
    }
  };

  const validationWarnings = useMemo<string[]>(
    () => computeModeValidationWarnings(draft),
    [draft]
  );

  const handleSave = async (): Promise<boolean> => {
    if (!draft || !canMutateSelected) return false;
    const trimmedKey = draft.modeKey.trim();
    const trimmedName = draft.displayName.trim();
    if (!trimmedKey || !trimmedName) {
      setErrorMsg('Mode Key and Display Name are required.');
      return false;
    }
    if (
      isCreatingNew &&
      (gameModes.some((m) => m.modeKey === trimmedKey) ||
        activeModes.some((m) => m.modeKey === trimmedKey))
    ) {
      setErrorMsg(
        `Mode Key "${trimmedKey}" already exists. Choose a unique key instead of overwriting an existing mode.`
      );
      return false;
    }
    if (draft.rules.startingResource > draft.rules.maxResourceMeter) {
      setErrorMsg(
        `Starting Capital ($${draft.rules.startingResource}) cannot exceed Victory Goal ($${draft.rules.maxResourceMeter}).`
      );
      return false;
    }
    if (
      !draft.rules.spawnBase &&
      (draft.rules.resourceHolder === 'base' || draft.rules.harvesterDeliveryTarget === 'base')
    ) {
      setErrorMsg(
        'Spawn Base is disabled: Resource Holder and Harvester Delivery Target must be "Flagship".'
      );
      return false;
    }
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await adminSaveSPAGameMode(
        {
          ...draft,
          modeKey: trimmedKey,
          displayName: trimmedName,
          isPublished: isCreatingNew ? laneScope === 'live' && isAdmin : draft.isPublished,
        },
        { scope: laneScope }
      );
      pendingCreatedKeyRef.current = res.mode.modeKey;
      setSelectedKey(res.mode.modeKey);
      draftStack.reset(hydrateMode(res.mode));
      await refreshActiveLane();
      setIsCreatingNew(false);
      setStatusMsg(`Saved game mode "${res.mode.displayName}".`);
      return true;
    } catch (err) {
      pendingCreatedKeyRef.current = null;
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save game mode');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!draft || draft.isBuiltin || isCreatingNew || !canMutateSelected) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await adminDeleteSPAGameMode(draft.modeKey);
      setDeleteDialogOpen(false);
      setSelectedKey('');
      await refreshActiveLane();
      setStatusMsg(`Deleted game mode "${draft.displayName}".`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete game mode');
    } finally {
      setBusy(false);
    }
  };

  const handleCloneModeToDraft = async () => {
    if (!draft || isCreatingNew) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await adminCloneSPAGameModeDraft(draft.modeKey);
      setLaneScope('drafts');
      pendingCreatedKeyRef.current = res.mode.modeKey;
      await loadDraftModes();
      setSelectedKey(res.mode.modeKey);
      setStatusMsg(`Cloned "${draft.displayName}" to your drafts.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clone game mode to draft');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleModeSandbox = async (next: boolean) => {
    if (!draft || isCreatingNew) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await adminSetSPAGameModeSandbox(draft.modeKey, next);
      await loadDraftModes();
      setStatusMsg(
        next
          ? `"${draft.displayName}" active in Practice Sandbox.`
          : `"${draft.displayName}" disabled in Practice Sandbox.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to toggle sandbox state');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishMode = async () => {
    if (!draft || isCreatingNew || !isAdmin) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await adminPublishSPAGameMode(draft.modeKey);
      await Promise.all([onModesChanged(), loadDraftModes()]);
      setStatusMsg(
        draft.baseId
          ? `Merged draft "${draft.displayName}" into live mode "${res.mode?.modeKey ?? draft.baseId}".`
          : `Published "${draft.displayName}" to Live.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish game mode');
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivateMode = async () => {
    if (!draft || isCreatingNew || !isAdmin || draft.isBuiltin) return;
    setBusy(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      await adminDeactivateSPAGameMode(draft.modeKey);
      await Promise.all([onModesChanged(), loadDraftModes()]);
      setStatusMsg(`Moved "${draft.displayName}" back to drafts.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to deactivate game mode');
    } finally {
      setBusy(false);
    }
  };

  const mapChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      arenaMaps.map((m) => ({
        value: String(m.id),
        label: m.name,
        badge: `${m.baseCount ?? 0} BASES`,
        dotColor: (m.baseCount ?? 0) > 0 ? '#00e5ff' : '#ff9d00',
      })),
    [arenaMaps]
  );

  const deployableUnits = useMemo(
    () =>
      Object.values(units)
        .filter((u) => !u.isBase && u.isEnabled)
        .sort(
          (a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)
        ),
    [units]
  );

  const rosterUnitChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      deployableUnits.map((u) => ({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
        badge: u.isHarvester ? 'HARV' : `W${u.weightClass}`,
        iconUrl: getUnitSpriteUrl(u.unitClass) || undefined,
      })),
    [deployableUnits]
  );

  const showcaseChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      Object.values(units)
        .filter((u) => !u.isBase || u.unitClass === 'flagship')
        .sort(
          (a, b) => a.weightClass - b.weightClass || a.displayName.localeCompare(b.displayName)
        )
        .map((u) => ({
          value: u.unitClass,
          label: u.displayName || formatUnitClassName(u.unitClass),
          badge: `W${u.weightClass}`,
          iconUrl: getUnitSpriteUrl(u.unitClass) || undefined,
        })),
    [units]
  );

  const enabledModeCount = useMemo(
    () => activeModes.filter((m) => m.isEnabled).length,
    [activeModes]
  );
  const isLastEnabledMode = Boolean(
    laneScope === 'live' && !isCreatingNew && savedSelected?.isEnabled && enabledModeCount <= 1
  );

  const mapsDirty = Boolean(
    savedSelected &&
      draft &&
      JSON.stringify(draft.compatibleMapIds) !== JSON.stringify(savedSelected.compatibleMapIds)
  );
  const showcaseUnitsDirty = Boolean(
    savedSelected &&
      draft &&
      JSON.stringify(draft.showcaseUnits) !== JSON.stringify(savedSelected.showcaseUnits)
  );

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      <div className="shrink-0 z-20 border-b border-[var(--spa-border-dim)] bg-[#070c16] px-4 py-1.5 flex flex-wrap items-center gap-3">
        <div className="w-full max-w-md">
          <LaneScopeBar
            compact
            scope={laneScope}
            onScopeChange={(next) => {
              setLaneScope(next);
              setIsCreatingNew(false);
              setShowTemplateTray(false);
              setStatusMsg(null);
              setErrorMsg(null);
            }}
            authorFilter={authorFilter}
            onAuthorFilterChange={setAuthorFilter}
            sortBy={sortBy}
            onSortChange={setSortBy}
            devAuthors={devAuthors}
            isAdmin={isAdmin}
          />
        </div>
        {!isCreatingNew && draft && (
          <div className="flex-1 min-w-[260px]">
            <DraftActionBar
              item={savedSelected ?? draft}
              isAdmin={isAdmin}
              busy={busy}
              onCloneToDraft={() => void handleCloneModeToDraft()}
              onToggleSandbox={
                canMutateSelected ? (next) => void handleToggleModeSandbox(next) : undefined
              }
              onPublish={isAdmin ? () => void handlePublishMode() : undefined}
              onDeactivate={
                isAdmin && !draft.isBuiltin ? () => void handleDeactivateMode() : undefined
              }
            />
          </div>
        )}
      </div>

      <ModeHeaderAndTemplates
        gameModes={activeModes}
        selectedKey={selectedKey}
        draft={draft}
        isCreatingNew={isCreatingNew}
        showTemplateTray={showTemplateTray}
        busy={busy}
        isLastEnabledMode={isLastEnabledMode}
        onSelectMode={handleSelectMode}
        onDuplicate={handleDuplicate}
        onRequestDelete={() => setDeleteDialogOpen(true)}
        onToggleTemplateTray={() => setShowTemplateTray((v) => !v)}
        onCloseTemplateTray={() => setShowTemplateTray(false)}
        onCreateFromTemplate={handleCreateFromTemplate}
        canCreate={canCreate}
        canMutate={canMutateSelected}
      />

      {/* Scrollable Editor Deck */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
        <div className="max-w-7xl mx-auto w-full flex flex-col gap-4 pb-2">
          {!draft ? (
            <div className="py-16 text-center font-mono text-xs text-[var(--spa-text-muted)]">
              {laneScope === 'drafts'
                ? 'No draft game modes yet. Switch to Live and click "Clone to My Drafts", or click "New Mode" to build a fresh draft.'
                : 'Select a Game Mode or create a new one from a Blueprint Template.'}
            </div>
          ) : (
            <>
              {/* Live Rule Validation Warnings */}
              {validationWarnings.length > 0 && (
                <div className="rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber-dim)]/30 px-4 py-2.5 flex flex-col gap-1">
                  <div className="flex items-center gap-1.5 font-display text-[11px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                    <AlertTriangle className="size-3.5 shrink-0" />
                    <span>Rule Advisory ({validationWarnings.length})</span>
                  </div>
                  {validationWarnings.map((w, idx) => (
                    <p key={idx} className="font-mono text-[11px] text-amber-100/90">
                      • {w}
                    </p>
                  ))}
                </div>
              )}

              <ModeIdentityAndSpawningSection
                draft={draft}
                savedSelected={savedSelected}
                patchDraft={patchDraft}
                patchRules={patchRules}
                patchWin={patchWin}
                isTopDirty={isTopDirty}
                isRuleDirty={isRuleDirty}
                isWinDirty={isWinDirty}
                isCreatingNew={isCreatingNew}
                isLastEnabledMode={isLastEnabledMode}
              />

              <ModeFormatRespawnSection
                draft={draft}
                savedSelected={savedSelected}
                patchDraft={patchDraft}
                patchRules={patchRules}
                patchWin={patchWin}
                isTopDirty={isTopDirty}
                isRuleDirty={isRuleDirty}
                isWinDirty={isWinDirty}
                deployableUnits={deployableUnits}
                pilotCatalog={pilotCatalog}
              />

              <ModeTeamsAndWinSection
                draft={draft}
                savedSelected={savedSelected}
                patchDraft={patchDraft}
                patchRules={patchRules}
                patchWin={patchWin}
                isTopDirty={isTopDirty}
                isRuleDirty={isRuleDirty}
                isWinDirty={isWinDirty}
              />

              <ModeEconomyAndRosterSection
                draft={draft}
                savedSelected={savedSelected}
                patchDraft={patchDraft}
                patchRules={patchRules}
                patchWin={patchWin}
                isTopDirty={isTopDirty}
                isRuleDirty={isRuleDirty}
                isWinDirty={isWinDirty}
                units={units}
                deployableUnits={deployableUnits}
                rosterUnitChipOptions={rosterUnitChipOptions}
              />

              <ModeMapsAndVignetteSection
                draft={draft}
                savedSelected={savedSelected}
                patchDraft={patchDraft}
                patchRules={patchRules}
                patchWin={patchWin}
                isTopDirty={isTopDirty}
                isRuleDirty={isRuleDirty}
                isWinDirty={isWinDirty}
                mapChipOptions={mapChipOptions}
                showcaseChipOptions={showcaseChipOptions}
                mapsDirty={mapsDirty}
                showcaseUnitsDirty={showcaseUnitsDirty}
              />
            </>
          )}
        </div>
      </div>

      {/* Docked Commit Bar */}
      <WorkbenchCommitBar
        alwaysVisible
        dirtyCount={dirtyFieldCount}
        saving={busy}
        commitDisabled={!canMutateSelected}
        statusMessage={statusMsg}
        errorMessage={errorMsg}
        onDismissToast={() => {
          setStatusMsg(null);
          setErrorMsg(null);
        }}
        canUndo={draftStack.canUndo}
        onUndo={() => draftStack.undo()}
        onDiscard={handleDiscard}
        onCommit={() => void handleSave()}
        commitLabel={isCreatingNew ? 'CREATE MODE' : 'COMMIT MODE'}
        hotkeysDisabled={deleteDialogOpen || pendingNav !== null || !canMutateSelected}
      />

      <AdminConfirmDialog
        open={deleteDialogOpen && Boolean(draft)}
        accent="danger"
        title="Delete Custom Game Mode"
        description="Permanently delete this custom Game Mode from PostgreSQL. Existing lobbies using this mode will fall back to default."
        impactItems={
          draft
            ? [
                { label: 'Display Name', value: draft.displayName, tone: 'danger' },
                { label: 'Mode Key', value: draft.modeKey },
              ]
            : undefined
        }
        confirmLabel="Delete Mode"
        busy={busy}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleDelete()}
      />

      <UnsavedChangesGuardDialog
        open={pendingNav !== null}
        title="Unsaved Game Mode Changes"
        description={`Game Mode "${draft?.displayName || 'Mode'}" has ${dirtyFieldCount} uncommitted ${dirtyFieldCount === 1 ? 'change' : 'changes'}. Save or discard before switching?`}
        saving={busy}
        onCancel={() => setPendingNav(null)}
        onDiscardAndContinue={() => {
          const act = pendingNav;
          setPendingNav(null);
          if (act) executeNav(act);
        }}
        onSaveAndContinue={async () => {
          const act = pendingNav;
          const ok = await handleSave();
          if (ok && act) {
            setPendingNav(null);
            executeNav(act);
          }
        }}
      />
    </div>
  );
};
