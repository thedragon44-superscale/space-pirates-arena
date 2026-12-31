// src/components/admin/campaign/MissionAssemblerPanel.tsx
// Panel 4 of Admin Campaign Builder: Toonami Broadcast Deck Mission Assembler.
// Structured MissionOverridesBuilder + ValidatedJsonDrawer, TacticalChipMatrix loadouts/rewards,
// TacticalAudioStrip battle music preview, dirty/undo + WorkbenchCommitBar & Tier 2 delete confirmation.
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Music, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import {
  type UnpublishedDependency,
  adminCloneMissionToDraft,
  adminDeactivateMission,
  adminDeleteCampaign,
  adminDeleteMission,
  adminPublishMission,
  adminSaveCampaign,
  adminSaveMission,
  adminSetMissionSandboxActive,
} from '../../../services/campaignAdminService';
import { CampaignMission } from '../../../services/campaignService';
import type { PilotRank } from '../../../services/pilotAdminService';
import { SPARuleset } from '../../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { ConfigHelpTrigger } from '../../common/VariableInfoModal';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  DraftActionBar,
  LaneScopeBar,
  MissionOverridesBuilder,
  TacticalAudioStrip,
  TacticalChipMatrix,
  type TacticalChipOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSelect,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from '../ui';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import {
  DEFAULT_SENTINEL,
  type MissionAssemblerPanelProps,
  buildMissionOverrideFields,
  cloneMission,
} from './missionAssembler';

export type { MissionAssemblerPanelProps };

export const MissionAssemblerPanel: React.FC<MissionAssemblerPanelProps> = ({
  snapshot,
  maps,
  rulesets,
  units,
  fleetCommanders,
  ranks = [],
  packConfigs = [],
  pickerCutscenes,
  refreshNonce = 0,
  onSnapshotUpdated,
  onMediaRefresh,
  onDirtyChange,
  onLaunchTestMission,
  isAdmin = true,
  laneScope = 'live',
  onLaneScopeChange,
  authorFilter = null,
  onAuthorFilterChange,
  sortBy = 'updated_desc',
  onSortChange,
  devAuthors = [],
  scopeQuery,
  onRefreshAll,
}) => {
  const [selectedCampaignId, setSelectedCampaignId] = useState<number>(
    snapshot.campaigns[0]?.id || 0
  );
  const selectedCampaign = useMemo(
    () =>
      snapshot.campaigns.find((c) => c.id === selectedCampaignId) || snapshot.campaigns[0] || null,
    [snapshot.campaigns, selectedCampaignId]
  );

  const [selectedMissionId, setSelectedMissionId] = useState<number>(
    selectedCampaign?.missions[0]?.id || 0
  );
  const draftStack = useUndoStack<CampaignMission | null>(
    selectedCampaign?.missions[0] ? cloneMission(selectedCampaign.missions[0]) : null
  );
  const draft = draftStack.state;

  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [overridesJsonValid, setOverridesJsonValid] = useState<boolean>(true);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [campaignEditorMode, setCampaignEditorMode] = useState<null | 'create' | 'edit'>(null);
  const [campSlug, setCampSlug] = useState<string>('');
  const [campTitle, setCampTitle] = useState<string>('');
  const [campDesc, setCampDesc] = useState<string>('');
  const [campOpenBeta, setCampOpenBeta] = useState<boolean>(false);
  const [deleteCampaignOpen, setDeleteCampaignOpen] = useState<boolean>(false);
  const [pendingAction, setPendingAction] = useState<
    | null
    | { kind: 'mission'; missionId: number }
    | { kind: 'new' }
    | { kind: 'campaign'; campaignId: number }
    | { kind: 'test-launch'; missionId: number }
  >(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [cascadeDeps, setCascadeDeps] = useState<UnpublishedDependency[] | null>(null);

  const isReadOnlyLive = Boolean(!isAdmin && draft && draft.id > 0 && draft.isPublished !== false);

  const deployableUnits = useMemo(
    () =>
      Object.values(units)
        .filter((u) => u.isEnabled && !u.isBase)
        .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost),
    [units]
  );

  const unitChipOptions = useMemo<TacticalChipOption[]>(() => {
    const baseOpts: TacticalChipOption[] = deployableUnits.map((u) => ({
      value: u.unitClass,
      label: u.displayName || formatUnitClassName(u.unitClass),
      badge: `${u.weightClass}W`,
      iconUrl: getUnitSpriteUrl(u.unitClass) || undefined,
    }));
    const included = new Set(baseOpts.map((o) => o.value));
    const referenced = [
      ...(draft?.allowedUnitClassIds || []),
      ...(draft?.rewardUnitClassIds || []),
    ];
    for (const cls of referenced) {
      if (included.has(cls)) continue;
      included.add(cls);
      const u = units[cls];
      baseOpts.push({
        value: cls,
        label: u?.displayName || formatUnitClassName(cls),
        badge: 'DISABLED',
        iconUrl: getUnitSpriteUrl(cls) || undefined,
      });
    }
    return baseOpts;
  }, [deployableUnits, units, draft?.allowedUnitClassIds, draft?.rewardUnitClassIds]);

  const effectiveRuleset = useMemo<SPARuleset | null>(() => {
    if (draft?.rulesetId) {
      const matched = rulesets.find((r) => r.rulesetId === draft.rulesetId);
      if (matched) return matched;
    }
    return rulesets.find((r) => r.isActive) || rulesets[0] || null;
  }, [rulesets, draft?.rulesetId]);

  const missionOverrideFields = useMemo(
    () => buildMissionOverrideFields(effectiveRuleset),
    [effectiveRuleset]
  );

  const savedMission = useMemo(
    () =>
      !isCreatingNew && selectedCampaign
        ? selectedCampaign.missions.find((m) => m.id === selectedMissionId) ?? null
        : null,
    [isCreatingNew, selectedCampaign, selectedMissionId]
  );

  useEffect(() => {
    if (!selectedCampaign) {
      setIsCreatingNew(false);
      setSelectedMissionId(0);
      draftStack.reset(null);
      return;
    }
    if (selectedCampaign.id !== selectedCampaignId) {
      setSelectedCampaignId(selectedCampaign.id);
    }
    if (isCreatingNew) return;
    if (savedMission) {
      draftStack.reset(cloneMission(savedMission));
      setOverridesJsonValid(true);
    } else if (selectedCampaign.missions.length > 0) {
      const first = [...selectedCampaign.missions].sort((a, b) => a.missionOrder - b.missionOrder)[0];
      setSelectedMissionId(first.id);
      draftStack.reset(cloneMission(first));
      setOverridesJsonValid(true);
    } else {
      setSelectedMissionId(0);
      draftStack.reset(null);
    }
    // Re-hydrates on campaign/mission change or explicit DB Refresh (refreshNonce),
    // without wiping unsaved mission edits when toggling Open Beta flag.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCampaign?.id, selectedMissionId, isCreatingNew, refreshNonce]);

  const dirtyCount = useMemo(() => {
    if (!draft) return 0;
    if (isCreatingNew || !savedMission) return 1;
    const base = cloneMission(savedMission);
    let c = 0;
    if (draft.missionOrder !== base.missionOrder) c++;
    if (draft.title !== base.title) c++;
    if (draft.briefingText !== base.briefingText) c++;
    if (draft.mapId !== base.mapId) c++;
    if (draft.rulesetId !== base.rulesetId) c++;
    if (draft.enemyCommanderId !== base.enemyCommanderId) c++;
    if (draft.preCutsceneId !== base.preCutsceneId) c++;
    if (draft.postCutsceneId !== base.postCutsceneId) c++;
    if (JSON.stringify(draft.allowedUnitClassIds) !== JSON.stringify(base.allowedUnitClassIds)) c++;
    if (JSON.stringify(draft.rewardUnitClassIds) !== JSON.stringify(base.rewardUnitClassIds)) c++;
    if ((draft.rewardPackSlug || '') !== (base.rewardPackSlug || '')) c++;
    if ((draft.rewardPackCount ?? 0) !== (base.rewardPackCount ?? 0)) c++;
    if (JSON.stringify(draft.rewardCraftingResources) !== JSON.stringify(base.rewardCraftingResources)) c++;
    if (JSON.stringify(draft.missionOverridesJson) !== JSON.stringify(base.missionOverridesJson)) c++;
    return c;
  }, [draft, isCreatingNew, savedMission]);

  useEffect(() => {
    onDirtyChange?.(dirtyCount > 0);
  }, [dirtyCount, onDirtyChange]);

  useEffect(() => {
    return () => {
      onDirtyChange?.(false);
    };
  }, [onDirtyChange]);

  const updateDraft = (updater: (prev: CampaignMission) => CampaignMission) => {
    draftStack.push((prev) => (prev ? updater(prev) : prev));
    setMsg(null);
  };

  const executeAction = (
    act:
      | { kind: 'mission'; missionId: number }
      | { kind: 'new' }
      | { kind: 'campaign'; campaignId: number }
      | { kind: 'test-launch'; missionId: number }
  ) => {
    if (act.kind === 'test-launch') {
      onLaunchTestMission(act.missionId);
      return;
    }
    setMsg(null);
    setErr(null);
    setOverridesJsonValid(true);
    if (act.kind === 'mission') {
      setIsCreatingNew(false);
      setSelectedMissionId(act.missionId);
    } else if (act.kind === 'campaign') {
      setSelectedCampaignId(act.campaignId);
      const camp = snapshot.campaigns.find((c) => c.id === act.campaignId);
      const nextId = camp?.missions[0]?.id || 0;
      setIsCreatingNew(false);
      setSelectedMissionId(nextId);
      if (nextId === 0) draftStack.reset(null);
    } else if (selectedCampaign) {
      const nextOrder =
        selectedCampaign.missions.reduce((max, m) => Math.max(max, m.missionOrder), 0) + 1;
      setIsCreatingNew(true);
      setSelectedMissionId(0);
      draftStack.reset({
        id: 0,
        campaignId: selectedCampaign.id,
        missionOrder: nextOrder,
        title: `Mission ${nextOrder}`,
        briefingText: '',
        mapId: maps[0]?.id ?? null,
        rulesetId: rulesets[0]?.rulesetId ?? null,
        enemyCommanderId: fleetCommanders[0]?.pilotId ?? null,
        preCutsceneId: null,
        postCutsceneId: null,
        allowedUnitClassIds: deployableUnits.slice(0, 2).map((u) => u.unitClass),
        rewardUnitClassIds: [],
        rewardPackSlug: packConfigs[0]?.packSlug || '',
        rewardPackCount: packConfigs[0] ? 1 : 0,
        rewardCraftingResources: { tier1: 40, tier2: 10, tier3: 0 },
        missionOverridesJson: {},
      });
    }
  };

  const requestAction = (
    act:
      | { kind: 'mission'; missionId: number }
      | { kind: 'new' }
      | { kind: 'campaign'; campaignId: number }
      | { kind: 'test-launch'; missionId: number }
  ) => {
    if (act.kind === 'mission' && !isCreatingNew && act.missionId === selectedMissionId) return;
    if (act.kind === 'campaign' && act.campaignId === selectedCampaignId) return;
    if (dirtyCount > 0) {
      setPendingAction(act);
      return;
    }
    executeAction(act);
  };

  const handleSaveMission = async (): Promise<boolean> => {
    if (!draft || !overridesJsonValid || overrideBoundsError || isReadOnlyLive) return false;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminSaveMission(
        {
          ...draft,
          id: draft.id > 0 ? draft.id : undefined,
          isPublished: draft.id > 0 ? draft.isPublished : isAdmin && laneScope === 'live',
          missionOverridesJson: draft.missionOverridesJson || {},
        },
        scopeQuery
      );
      onSnapshotUpdated(res.snapshot);
      const savedCamp = res.snapshot.campaigns.find((c) => c.id === draft.campaignId);
      const savedNext = savedCamp?.missions.find((m) => m.id === res.id) ?? null;
      if (savedNext) {
        draftStack.reset(cloneMission(savedNext));
      }
      setIsCreatingNew(false);
      setSelectedMissionId(res.id);
      setMsg(
        `Saved Mission ${String(draft.missionOrder).padStart(2, '0')}: "${draft.title}".`
      );
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save mission');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteMission = async () => {
    if (!draft || draft.id <= 0 || isReadOnlyLive) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteMission(draft.id, scopeQuery);
      setDeleteDialogOpen(false);
      onSnapshotUpdated(res.snapshot);
      const camp = res.snapshot.campaigns.find((c) => c.id === selectedCampaignId);
      const nextId = camp?.missions[0]?.id || 0;
      setIsCreatingNew(false);
      setSelectedMissionId(nextId);
      if (nextId === 0) draftStack.reset(null);
      setMsg('Deleted mission.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete mission');
    } finally {
      setBusy(false);
    }
  };

  const handleCloneMissionToDraft = async () => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminCloneMissionToDraft(draft.id, { scope: 'drafts' });
      onLaneScopeChange?.('drafts');
      onSnapshotUpdated(res.snapshot);
      setIsCreatingNew(false);
      setSelectedMissionId(res.id);
      setMsg('Cloned mission into My Drafts.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to clone mission');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleMissionSandbox = async (next: boolean) => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminSetMissionSandboxActive(draft.id, next, scopeQuery);
      onSnapshotUpdated(res.snapshot);
      setMsg(next ? 'Mission active in Sandbox preview.' : 'Mission hidden from Sandbox preview.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update mission sandbox state');
    } finally {
      setBusy(false);
    }
  };

  const handlePublishMission = async (cascade = false) => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminPublishMission(draft.id, cascade);
      if (res.requiresCascade && res.unpublishedDependencies?.length) {
        setCascadeDeps(res.unpublishedDependencies);
        return;
      }
      setCascadeDeps(null);
      await onRefreshAll?.();
      setMsg(cascade ? 'Cascade-published mission and its dependencies to Live.' : 'Published mission to Live.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to publish mission');
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivateMission = async () => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      await adminDeactivateMission(draft.id);
      await onRefreshAll?.();
      setMsg('Deactivated mission to Drafts.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to deactivate mission');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscard = () => {
    setMsg(null);
    setErr(null);
    setOverridesJsonValid(true);
    if (isCreatingNew) {
      const first = selectedCampaign?.missions[0] ?? null;
      setIsCreatingNew(false);
      setSelectedMissionId(first?.id || 0);
      draftStack.reset(first ? cloneMission(first) : null);
    } else if (savedMission) {
      draftStack.reset(cloneMission(savedMission));
    }
  };

  const overridesObj = (draft?.missionOverridesJson || {}) as Record<string, unknown>;
  const effectiveStartingCapital =
    typeof overridesObj.startingResource === 'number' && Number.isFinite(overridesObj.startingResource)
      ? overridesObj.startingResource
      : (effectiveRuleset?.startingResource ?? 1000);
  const effectiveMaxCapital =
    typeof overridesObj.maxResourceMeter === 'number' && Number.isFinite(overridesObj.maxResourceMeter)
      ? overridesObj.maxResourceMeter
      : (effectiveRuleset?.maxResourceMeter ?? 5000);
  const overrideBoundsError =
    effectiveMaxCapital < effectiveStartingCapital
      ? `VICTORY CAPITAL ($${effectiveMaxCapital}) MUST BE >= STARTING CAPITAL ($${effectiveStartingCapital})`
      : null;

  const currentBattleMusicTrack =
    typeof overridesObj.battleMusicTrack === 'string' ? overridesObj.battleMusicTrack : '';

  const patchOverrides = (nextOverrides: Record<string, unknown>) => {
    updateDraft((p) => ({ ...p, missionOverridesJson: nextOverrides }));
  };

  const setBattleMusicTrack = (trackPath: string) => {
    const next = { ...overridesObj };
    if (trackPath.trim()) next.battleMusicTrack = trackPath.trim();
    else delete next.battleMusicTrack;
    patchOverrides(next);
  };

  const openCampaignEditor = (mode: 'create' | 'edit') => {
    setErr(null);
    setMsg(null);
    if (mode === 'edit' && selectedCampaign) {
      setCampSlug(selectedCampaign.slug);
      setCampTitle(selectedCampaign.title);
      setCampDesc(selectedCampaign.description || '');
      setCampOpenBeta(selectedCampaign.isOpenBeta);
      setCampaignEditorMode('edit');
    } else {
      setCampSlug(`campaign_${Date.now().toString(36)}`);
      setCampTitle('New Campaign');
      setCampDesc('');
      setCampOpenBeta(false);
      setCampaignEditorMode('create');
    }
  };

  const handleSaveCampaignMeta = async () => {
    const cleanSlug = campSlug.trim().toLowerCase();
    const cleanTitle = campTitle.trim();
    if (!cleanSlug || !cleanTitle) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminSaveCampaign({
        id: campaignEditorMode === 'edit' && selectedCampaign ? selectedCampaign.id : undefined,
        slug: cleanSlug,
        title: cleanTitle,
        description: campDesc.trim(),
        isOpenBeta: campOpenBeta,
      });
      onSnapshotUpdated(res.snapshot);
      setSelectedCampaignId(res.id);
      const savedCamp = res.snapshot.campaigns.find((c) => c.id === res.id);
      if (campaignEditorMode === 'create') {
        setIsCreatingNew(false);
        setSelectedMissionId(savedCamp?.missions[0]?.id || 0);
        if (!savedCamp?.missions[0]) draftStack.reset(null);
      }
      setCampaignEditorMode(null);
      setMsg(`Saved campaign "${cleanTitle}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save campaign');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteCampaign = async () => {
    if (!selectedCampaign) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteCampaign(selectedCampaign.id);
      setDeleteCampaignOpen(false);
      setCampaignEditorMode(null);
      onSnapshotUpdated(res.snapshot);
      const nextCamp = res.snapshot.campaigns[0] || null;
      setSelectedCampaignId(nextCamp?.id || 0);
      setIsCreatingNew(false);
      setSelectedMissionId(nextCamp?.missions[0]?.id || 0);
      if (!nextCamp?.missions[0]) draftStack.reset(null);
      setMsg(`Deleted campaign "${selectedCampaign.title}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete campaign');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleBetaFlag = async (nextBeta: boolean) => {
    if (!selectedCampaign) return;
    setBusy(true);
    try {
      const res = await adminSaveCampaign({
        id: selectedCampaign.id,
        slug: selectedCampaign.slug,
        title: selectedCampaign.title,
        description: selectedCampaign.description,
        isOpenBeta: nextBeta,
      });
      onSnapshotUpdated(res.snapshot);
      setMsg(`Updated campaign "${selectedCampaign.title}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update campaign');
    } finally {
      setBusy(false);
    }
  };

  const campaignOptions = useMemo(() => {
    return snapshot.campaigns.map((c) => ({
      value: String(c.id),
      label: c.title,
      badge: c.isOpenBeta ? 'Open Beta' : undefined,
      colorDot: c.isOpenBeta ? '#00ff88' : '#7b8799',
    }));
  }, [snapshot.campaigns]);

  const mapOptions = useMemo(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'Default Sector', colorDot: '#7b8799' },
      ...maps.map((m) => ({
        value: String(m.id),
        label: `#${m.id} · ${m.name}`,
        colorDot: '#00e5ff',
      })),
    ];
  }, [maps]);

  const rulesetOptions = useMemo(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'Active Ruleset', colorDot: '#7b8799' },
      ...rulesets.map((rs) => ({
        value: String(rs.rulesetId),
        label: `#${rs.rulesetId} · ${rs.name}`,
        colorDot: rs.isActive ? '#00ff88' : '#ffaa00',
      })),
    ];
  }, [rulesets]);

  const ranksBySlug = useMemo(() => {
    const m = new Map<string, PilotRank>();
    for (const r of ranks) m.set(r.rankSlug, r);
    return m;
  }, [ranks]);

  const commanderOptions = useMemo(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'Default AI', colorDot: '#7b8799' },
      ...fleetCommanders.map((p) => {
        const rk = ranksBySlug.get(p.rankSlug);
        return {
          value: String(p.pilotId),
          label: `${rk?.abbreviation ? `${rk.abbreviation}. ` : ''}${p.name}`,
          meta: p.factionSlug || 'Fleet Commander',
          colorDot: p.cardFrameColor || rk?.accentColor || '#ffaa00',
        };
      }),
    ];
  }, [fleetCommanders, ranksBySlug]);

  const cutsceneOptions = useMemo(() => {
    const sourceCutscenes = pickerCutscenes ?? snapshot.cutscenes;
    return [
      { value: DEFAULT_SENTINEL, label: 'None', colorDot: '#7b8799' },
      ...sourceCutscenes.map((cs) => ({
        value: String(cs.id),
        label: `#${cs.id} · ${cs.title}${cs.isPublished === false ? ' [DRAFT]' : ''}`,
        colorDot: cs.isPublished === false ? '#f59e0b' : '#ff2e97',
      })),
    ];
  }, [pickerCutscenes, snapshot.cutscenes]);

  const packOptions = useMemo(() => {
    const opts = [
      { value: DEFAULT_SENTINEL, label: 'None (No Pilot Pack)', colorDot: '#7b8799' },
      ...packConfigs.map((pk) => ({
        value: pk.packSlug,
        label: pk.displayName || pk.packSlug,
        badge: pk.isEnabled ? undefined : 'DISABLED',
        colorDot: pk.isEnabled ? '#00ff88' : '#7b8799',
      })),
    ];
    const curSlug = (draft?.rewardPackSlug || '').trim();
    if (curSlug && !packConfigs.some((pk) => pk.packSlug === curSlug)) {
      opts.push({ value: curSlug, label: curSlug, badge: 'UNKNOWN', colorDot: '#ffaa00' });
    }
    return opts;
  }, [packConfigs, draft?.rewardPackSlug]);

  const playableBattleMusic =
    currentBattleMusicTrack &&
    (currentBattleMusicTrack.startsWith('/') || currentBattleMusicTrack.startsWith('http'))
      ? currentBattleMusicTrack
      : null;

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Campaign & Mission List */}
      <div className="lg:col-span-4 min-h-0 bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-1.5 border-b-2 border-[var(--spa-border-dim)] pb-2.5">
          <div className="flex-1 min-w-0">
            <TacticalSelect
              size="md"
              accent="amber"
              value={selectedCampaign ? String(selectedCampaign.id) : ''}
              options={campaignOptions}
              onValueChange={(val) => requestAction({ kind: 'campaign', campaignId: Number(val) })}
              ariaLabel="Select Campaign"
            />
          </div>
          {isAdmin && (
            <DeckIconButton
              type="button"
              size="md"
              variant="secondary"
              disabled={busy}
              ariaLabel="Create new campaign"
              title="New Campaign"
              onClick={() => openCampaignEditor('create')}
            >
              <Plus className="size-3.5" />
            </DeckIconButton>
          )}
          {isAdmin && selectedCampaign && (
            <DeckIconButton
              type="button"
              size="md"
              variant="secondary"
              disabled={busy}
              ariaLabel="Edit selected campaign"
              title="Edit Campaign Metadata"
              onClick={() => openCampaignEditor('edit')}
            >
              <Pencil className="size-3" />
            </DeckIconButton>
          )}
          <DeckButton
            type="button"
            size="md"
            variant="emerald"
            disabled={!selectedCampaign}
            onClick={() => {
              if (!isAdmin && laneScope === 'live') onLaneScopeChange?.('drafts');
              requestAction({ kind: 'new' });
            }}
          >
            <Plus className="size-3.5" />
            <span>Mission</span>
          </DeckButton>
        </div>

        {onLaneScopeChange && onAuthorFilterChange && onSortChange && (
          <LaneScopeBar
            compact
            scope={laneScope}
            onScopeChange={onLaneScopeChange}
            authorFilter={authorFilter}
            onAuthorFilterChange={onAuthorFilterChange}
            sortBy={sortBy}
            onSortChange={onSortChange}
            devAuthors={devAuthors}
            isAdmin={isAdmin}
            className="shrink-0"
          />
        )}

        {campaignEditorMode && (
          <div className="shrink-0 p-3 rounded-none bg-[var(--spa-surface-well)] border-2 border-[var(--spa-amber)] flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-display text-[11px] font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
                {campaignEditorMode === 'create' ? 'New Campaign' : `Edit Campaign #${selectedCampaign?.id}`}
              </span>
              <DeckIconButton
                type="button"
                size="sm"
                variant="ghost"
                ariaLabel="Close campaign editor"
                onClick={() => setCampaignEditorMode(null)}
              >
                <X className="size-3" />
              </DeckIconButton>
            </div>
            <input
              type="text"
              value={campSlug}
              onChange={(e) => setCampSlug(e.target.value)}
              placeholder="campaign_slug"
              aria-label="Campaign Slug"
              className="spa-input-deck h-7 w-full px-2 font-mono text-[11px]"
            />
            <input
              type="text"
              value={campTitle}
              onChange={(e) => setCampTitle(e.target.value)}
              placeholder="Campaign Title"
              aria-label="Campaign Title"
              className="spa-input-deck h-7 w-full px-2 text-xs font-semibold"
            />
            <Textarea
              rows={2}
              value={campDesc}
              onChange={(e) => setCampDesc(e.target.value)}
              placeholder="Campaign description..."
              aria-label="Campaign Description"
              className="spa-input-deck min-h-[44px] p-2 text-[11px] resize-y"
            />
            <TacticalSwitchRow
              label="Open Beta Active"
              helpKey="campaign.mission.openBeta"
              size="sm"
              accent="emerald"
              checked={campOpenBeta}
              onCheckedChange={setCampOpenBeta}
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              {campaignEditorMode === 'edit' && selectedCampaign ? (
                <DeckButton
                  type="button"
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => setDeleteCampaignOpen(true)}
                >
                  <Trash2 className="size-3" />
                  <span>Delete</span>
                </DeckButton>
              ) : (
                <span />
              )}
              <DeckButton
                type="button"
                size="sm"
                variant="primary"
                disabled={busy || !campSlug.trim() || !campTitle.trim()}
                onClick={() => void handleSaveCampaignMeta()}
              >
                <Save className="size-3" />
                <span>{campaignEditorMode === 'create' ? 'Create' : 'Save'}</span>
              </DeckButton>
            </div>
          </div>
        )}

        {isAdmin && selectedCampaign && (
          <TacticalSwitchRow
            label="Open Beta Active"
            helpKey="campaign.mission.openBeta"
            size="sm"
            accent="emerald"
            disabled={busy}
            checked={selectedCampaign.isOpenBeta}
            onCheckedChange={(checked) => void handleToggleBetaFlag(checked)}
          />
        )}

        <div className="flex-1 min-h-0 overflow-y-auto pr-1 flex flex-col gap-2">
          {(selectedCampaign?.missions || [])
            .slice()
            .sort((a, b) => a.missionOrder - b.missionOrder)
            .map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => requestAction({ kind: 'mission', missionId: m.id })}
                className={cn(
                  'p-3 rounded-none border-2 text-left spa-snap cursor-pointer',
                  !isCreatingNew && m.id === selectedMissionId
                    ? 'bg-[var(--spa-amber-dim)] border-[var(--spa-amber)] border-l-4'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-cyan)] spa-tabular">
                    Mission {String(m.missionOrder).padStart(2, '0')}
                    {m.isPublished === false && (
                      <span className="ml-1.5 px-1 py-0 text-[8px] bg-amber-500/20 text-amber-200 border border-amber-400/50">
                        {m.isSandboxActive ? 'SANDBOX' : 'DRAFT'}
                      </span>
                    )}
                  </span>
                  <span className="text-[10px] font-mono text-[var(--spa-amber-hot)] spa-tabular">
                    +{m.rewardUnitClassIds.length} unlocks
                  </span>
                </div>
                <div className="font-display text-sm font-bold uppercase text-[var(--spa-text-primary)] truncate mt-0.5">
                  {m.title}
                </div>
                <div className="text-[10px] font-mono text-[var(--spa-text-secondary)] mt-0.5 spa-tabular">
                  Allowed: {m.allowedUnitClassIds.length} hulls · Map #{m.mapId ?? '—'}
                  {m.authorUsername ? ` · @${m.authorUsername}` : ''}
                </div>
              </button>
            ))}
        </div>
      </div>

      {/* Right: Viewport-Locked Mission Form + Docked WorkbenchCommitBar */}
      <div className="lg:col-span-8 min-h-0 flex flex-col overflow-hidden border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
        {draft ? (
          <>
            {draft.id > 0 && (
              <DraftActionBar
                item={draft}
                isAdmin={isAdmin}
                busy={busy}
                onCloneToDraft={() => void handleCloneMissionToDraft()}
                onToggleSandbox={(next) => void handleToggleMissionSandbox(next)}
                onPublish={isAdmin ? () => void handlePublishMission(false) : undefined}
                onDeactivate={isAdmin ? () => void handleDeactivateMission() : undefined}
                className="shrink-0 border-x-0 border-t-0"
              />
            )}
            <div className="flex-1 min-h-0 overflow-y-auto p-4 flex flex-col gap-4">
              {/* Mission Core Settings */}
              <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                    Mission Configuration
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    {draft.id > 0 && (
                      <DeckButton
                        type="button"
                        size="md"
                        variant="emerald"
                        onClick={() =>
                          requestAction({ kind: 'test-launch', missionId: draft.id })
                        }
                      >
                        <span>Launch Test Mission</span>
                        <ArrowRight className="size-3.5" />
                      </DeckButton>
                    )}
                    {draft.id > 0 && (
                      <DeckIconButton
                        type="button"
                        size="md"
                        variant="danger"
                        disabled={busy}
                        ariaLabel="Delete mission"
                        title="Delete Mission"
                        onClick={() => setDeleteDialogOpen(true)}
                      >
                        <Trash2 className="size-3.5" />
                      </DeckIconButton>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                  <TacticalField label="Mission Order" helpKey="campaign.mission.order">
                    <TacticalNumberInput
                      min={1}
                      max={99}
                      step={1}
                      integer
                      unit="#"
                      size="md"
                      scrubbable
                      value={draft.missionOrder}
                      onCommit={(v) => updateDraft((p) => ({ ...p, missionOrder: v }))}
                    />
                  </TacticalField>

                  <TacticalField
                    label="Mission Title"
                    helpKey="campaign.mission.title"
                    className="sm:col-span-5"
                  >
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
                      className="spa-input-deck h-8 w-full px-2.5 text-xs font-semibold"
                    />
                  </TacticalField>
                </div>

                <TacticalField label="Briefing Text" helpKey="campaign.mission.briefingText">
                  <Textarea
                    rows={2}
                    value={draft.briefingText}
                    onChange={(e) => updateDraft((p) => ({ ...p, briefingText: e.target.value }))}
                    className="spa-input-deck min-h-[54px] p-2.5 text-xs resize-y"
                  />
                </TacticalField>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <TacticalField label="Arena Map" helpKey="campaign.mission.mapId">
                    <TacticalSelect
                      size="md"
                      searchable
                      accent="cyan"
                      value={draft.mapId ? String(draft.mapId) : DEFAULT_SENTINEL}
                      options={mapOptions}
                      onValueChange={(val) =>
                        updateDraft((p) => ({
                          ...p,
                          mapId: val === DEFAULT_SENTINEL ? null : Number(val),
                        }))
                      }
                      ariaLabel="Mission Arena Map"
                    />
                  </TacticalField>

                  <TacticalField label="Ruleset Profile" helpKey="campaign.mission.rulesetId">
                    <TacticalSelect
                      size="md"
                      accent="emerald"
                      value={draft.rulesetId ? String(draft.rulesetId) : DEFAULT_SENTINEL}
                      options={rulesetOptions}
                      onValueChange={(val) =>
                        updateDraft((p) => ({
                          ...p,
                          rulesetId: val === DEFAULT_SENTINEL ? null : Number(val),
                        }))
                      }
                      ariaLabel="Mission Ruleset Profile"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Enemy AI Commander"
                    helpKey="campaign.mission.enemyCommanderId"
                  >
                    <TacticalSelect
                      size="md"
                      searchable
                      accent="amber"
                      value={
                        draft.enemyCommanderId ? String(draft.enemyCommanderId) : DEFAULT_SENTINEL
                      }
                      options={commanderOptions}
                      onValueChange={(val) =>
                        updateDraft((p) => ({
                          ...p,
                          enemyCommanderId: val === DEFAULT_SENTINEL ? null : Number(val),
                        }))
                      }
                      ariaLabel="Mission Enemy AI Commander"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Pre-Match Cutscene"
                    helpKey="campaign.mission.preCutsceneId"
                  >
                    <TacticalSelect
                      size="md"
                      searchable
                      accent="magenta"
                      value={draft.preCutsceneId ? String(draft.preCutsceneId) : DEFAULT_SENTINEL}
                      options={cutsceneOptions}
                      onValueChange={(val) =>
                        updateDraft((p) => ({
                          ...p,
                          preCutsceneId: val === DEFAULT_SENTINEL ? null : Number(val),
                        }))
                      }
                      ariaLabel="Pre-Match Cutscene"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Post-Victory Cutscene"
                    helpKey="campaign.mission.postCutsceneId"
                  >
                    <TacticalSelect
                      size="md"
                      searchable
                      accent="magenta"
                      value={draft.postCutsceneId ? String(draft.postCutsceneId) : DEFAULT_SENTINEL}
                      options={cutsceneOptions}
                      onValueChange={(val) =>
                        updateDraft((p) => ({
                          ...p,
                          postCutsceneId: val === DEFAULT_SENTINEL ? null : Number(val),
                        }))
                      }
                      ariaLabel="Post-Victory Cutscene"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Battle Music Track"
                    helpKey="campaign.mission.battleMusicTrack"
                  >
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={currentBattleMusicTrack}
                        onChange={(e) => setBattleMusicTrack(e.target.value)}
                        placeholder="Default or /assets/..."
                        className="spa-input-deck h-8 flex-1 min-w-0 px-2 font-mono text-xs"
                      />
                      <DeckButton
                        type="button"
                        size="md"
                        variant="magenta"
                        onClick={() =>
                          useMediaLibraryStore.getState().open({
                            category: 'music',
                            lockCategory: false,
                            mode: 'browse',
                            title: 'Choose Mission Battle Music Track',
                            currentValue: currentBattleMusicTrack,
                            autoSelectOnUpload: true,
                            onSelect: (asset) => {
                              setBattleMusicTrack(asset.filePath);
                              onMediaRefresh?.();
                            },
                            onUploaded: () => {
                              onMediaRefresh?.();
                            },
                          })
                        }
                      >
                        <Music className="size-3" />
                        <span>Track</span>
                      </DeckButton>
                    </div>
                  </TacticalField>
                </div>

                {playableBattleMusic && (
                  <TacticalAudioStrip
                    src={playableBattleMusic}
                    label="MISSION BATTLE MUSIC"
                    showRadioToggle={false}
                  />
                )}
              </section>

              {/* Allowed Loadout Hulls & Victory Reward Unlocks (TacticalChipMatrix) */}
              <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="flex flex-col gap-1.5">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)]">
                      Allowed Loadout Hulls
                    </span>
                    <ConfigHelpTrigger fieldKey="campaign.mission.allowedUnitClassIds" />
                  </div>
                  <TacticalChipMatrix
                    options={unitChipOptions}
                    selectedValues={draft.allowedUnitClassIds}
                    onChange={(next) =>
                      updateDraft((p) => ({ ...p, allowedUnitClassIds: next }))
                    }
                    accent="emerald"
                    columnsClassName="grid-cols-2"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
                      Victory Reward Unlocks
                    </span>
                    <ConfigHelpTrigger fieldKey="campaign.mission.rewardUnitClassIds" />
                  </div>
                  <TacticalChipMatrix
                    options={unitChipOptions}
                    selectedValues={draft.rewardUnitClassIds}
                    onChange={(next) =>
                      updateDraft((p) => ({ ...p, rewardUnitClassIds: next }))
                    }
                    accent="amber"
                    columnsClassName="grid-cols-2"
                  />
                </div>
              </section>

              {/* Victory Pilot Pack & Tier 1-3 Crafting Rewards */}
              <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                    Victory Pilot Pack &amp; Crafting Rewards
                  </span>
                  <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                    Granted on mission clear
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <TacticalField
                    label="Reward Pilot Pack"
                    helpKey="campaign.mission.rewardPackSlug"
                    className="sm:col-span-4"
                  >
                    <TacticalSelect
                      size="sm"
                      searchable
                      accent="amber"
                      value={draft.rewardPackSlug ? draft.rewardPackSlug : DEFAULT_SENTINEL}
                      options={packOptions}
                      onValueChange={(val) =>
                        updateDraft((p) => ({
                          ...p,
                          rewardPackSlug: val === DEFAULT_SENTINEL ? '' : val,
                          rewardPackCount:
                            val === DEFAULT_SENTINEL
                              ? 0
                              : p.rewardPackCount > 0
                              ? p.rewardPackCount
                              : 1,
                        }))
                      }
                      ariaLabel="Reward Pilot Pack"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Pack Quantity"
                    helpKey="campaign.mission.rewardPackCount"
                    className="sm:col-span-2"
                  >
                    <TacticalNumberInput
                      min={0}
                      max={20}
                      step={1}
                      integer
                      unit="x"
                      size="sm"
                      disabled={!draft.rewardPackSlug}
                      value={draft.rewardPackCount}
                      onCommit={(v) => updateDraft((p) => ({ ...p, rewardPackCount: v }))}
                      ariaLabel="Reward Pack Quantity"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Tier 1 Alloys"
                    helpKey="campaign.mission.rewardTier1"
                    className="sm:col-span-2"
                  >
                    <TacticalNumberInput
                      min={0}
                      max={10000}
                      step={5}
                      integer
                      size="sm"
                      value={draft.rewardCraftingResources.tier1}
                      onCommit={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          rewardCraftingResources: { ...p.rewardCraftingResources, tier1: v },
                        }))
                      }
                      ariaLabel="Tier 1 Crafting Reward"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Tier 2 Cores"
                    helpKey="campaign.mission.rewardTier2"
                    className="sm:col-span-2"
                  >
                    <TacticalNumberInput
                      min={0}
                      max={10000}
                      step={5}
                      integer
                      size="sm"
                      value={draft.rewardCraftingResources.tier2}
                      onCommit={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          rewardCraftingResources: { ...p.rewardCraftingResources, tier2: v },
                        }))
                      }
                      ariaLabel="Tier 2 Crafting Reward"
                    />
                  </TacticalField>

                  <TacticalField
                    label="Tier 3 Relics"
                    helpKey="campaign.mission.rewardTier3"
                    className="sm:col-span-2"
                  >
                    <TacticalNumberInput
                      min={0}
                      max={10000}
                      step={1}
                      integer
                      size="sm"
                      value={draft.rewardCraftingResources.tier3}
                      onCommit={(v) =>
                        updateDraft((p) => ({
                          ...p,
                          rewardCraftingResources: { ...p.rewardCraftingResources, tier3: v },
                        }))
                      }
                      ariaLabel="Tier 3 Crafting Reward"
                    />
                  </TacticalField>
                </div>
              </section>

              {/* Structured Mission Overrides + Collapsible Raw JSON Drawer */}
              <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <div className="inline-flex items-center gap-1.5">
                    <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                      Mission Ruleset Overrides
                    </span>
                    <ConfigHelpTrigger fieldKey="campaign.mission.overrides" />
                  </div>
                  <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
                    AI behavior is governed by the selected Fleet Commander&apos;s doctrines &amp; macro config
                  </span>
                </div>

                <MissionOverridesBuilder
                  overrides={overridesObj}
                  onChange={patchOverrides}
                  fields={missionOverrideFields}
                  onJsonValidityChange={setOverridesJsonValid}
                />
              </section>
            </div>

            <WorkbenchCommitBar
              alwaysVisible
              dirtyCount={dirtyCount}
              saving={busy}
              hasInvalidJson={!overridesJsonValid}
              invalidReason={overrideBoundsError}
              statusMessage={msg}
              errorMessage={err}
              onDismissToast={() => {
                setMsg(null);
                setErr(null);
              }}
              canUndo={draftStack.canUndo}
              onUndo={() => draftStack.undo()}
              onDiscard={handleDiscard}
              onCommit={() => void handleSaveMission()}
              commitLabel={
                isReadOnlyLive
                  ? 'READ-ONLY (CLONE TO DRAFT)'
                  : draft.id > 0
                  ? 'COMMIT MISSION'
                  : 'CREATE MISSION'
              }
              commitDisabled={busy || isReadOnlyLive || !overridesJsonValid || Boolean(overrideBoundsError)}
              hotkeysDisabled={
                deleteDialogOpen || deleteCampaignOpen || pendingAction !== null || cascadeDeps !== null
              }
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs font-mono text-[var(--spa-text-muted)]">
            Select a mission or create a new one.
          </div>
        )}
      </div>

      <AdminConfirmDialog
        open={deleteDialogOpen && Boolean(draft)}
        accent="danger"
        title="Delete Campaign Mission"
        description="Permanently delete this mission from PostgreSQL. Player campaign progress referencing it will adjust to remaining missions."
        impactItems={
          draft
            ? [
                {
                  label: 'Mission',
                  value: `${String(draft.missionOrder).padStart(2, '0')}: ${draft.title}`,
                  tone: 'danger',
                },
                { label: 'Allowed Hulls', value: String(draft.allowedUnitClassIds.length) },
                { label: 'Reward Unlocks', value: String(draft.rewardUnitClassIds.length) },
              ]
            : undefined
        }
        confirmLabel="Delete Mission"
        busy={busy}
        onCancel={() => setDeleteDialogOpen(false)}
        onConfirm={() => void handleConfirmDeleteMission()}
      />

      <AdminConfirmDialog
        open={deleteCampaignOpen && Boolean(selectedCampaign)}
        accent="danger"
        title="Delete Campaign"
        description="Permanently delete this campaign and all of its missions from PostgreSQL."
        impactItems={
          selectedCampaign
            ? [
                { label: 'Campaign', value: selectedCampaign.title, tone: 'danger' },
                { label: 'Slug', value: selectedCampaign.slug },
                { label: 'Missions', value: String(selectedCampaign.missions.length), tone: 'amber' },
              ]
            : undefined
        }
        confirmLabel="Delete Campaign"
        busy={busy}
        onCancel={() => setDeleteCampaignOpen(false)}
        onConfirm={() => void handleConfirmDeleteCampaign()}
      />

      <AdminConfirmDialog
        open={cascadeDeps !== null && cascadeDeps.length > 0}
        accent="amber"
        title="Unpublished Draft Dependencies"
        description="This mission references unpublished draft assets. Confirm Cascade Publish to publish all listed dependencies together with the mission."
        impactItems={
          cascadeDeps?.map((d) => ({
            label: `${d.type.toUpperCase()} #${d.id}`,
            value: `${d.label}${d.authorUsername ? ` (@${d.authorUsername})` : ''}`,
            tone: 'amber' as const,
          }))
        }
        confirmLabel="Publish Mission + Dependencies"
        busy={busy}
        onCancel={() => setCascadeDeps(null)}
        onConfirm={() => void handlePublishMission(true)}
      />

      <UnsavedChangesGuardDialog
        open={pendingAction !== null}
        title="Unsaved Mission Changes"
        description={`Mission "${draft?.title || 'Draft'}" has ${dirtyCount} uncommitted ${dirtyCount === 1 ? 'change' : 'changes'}. Save or discard before switching?`}
        saving={busy}
        canSave={overridesJsonValid && !overrideBoundsError}
        onCancel={() => setPendingAction(null)}
        onDiscardAndContinue={() => {
          const act = pendingAction;
          setPendingAction(null);
          if (act) executeAction(act);
        }}
        onSaveAndContinue={async () => {
          const act = pendingAction;
          const ok = await handleSaveMission();
          if (ok && act) {
            setPendingAction(null);
            executeAction(act);
          }
        }}
      />
    </div>
  );
};
