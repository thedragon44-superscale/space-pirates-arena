// src/components/admin/campaign/MissionAssemblerPanel.tsx
// Panel 4 of Admin Campaign Builder: Toonami Broadcast Deck Mission Assembler.
// Structured MissionOverridesBuilder + ValidatedJsonDrawer, TacticalChipMatrix loadouts/rewards,
// TacticalAudioStrip battle music preview, dirty/undo + WorkbenchCommitBar & Tier 2 delete confirmation.
import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Music, Plus, Trash2 } from 'lucide-react';
import {
  CampaignAdminSnapshot,
  adminDeleteMission,
  adminSaveCampaign,
  adminSaveMission,
} from '../../../services/campaignAdminService';
import { CampaignMission } from '../../../services/campaignService';
import { MapDefinition } from '../../../services/mapService';
import {
  SPAAICommander,
  SPARuleset,
  SPAUnitConfig,
} from '../../../services/spaService';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  MissionOverridesBuilder,
  type MissionOverrideFieldDef,
  TacticalAudioStrip,
  TacticalChipMatrix,
  type TacticalChipOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from '../ui';
import { MediaPickerModal } from './MediaPickerModal';

export interface MissionAssemblerPanelProps {
  snapshot: CampaignAdminSnapshot;
  maps: MapDefinition[];
  rulesets: SPARuleset[];
  units: Record<string, SPAUnitConfig>;
  commanders: SPAAICommander[];
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onLaunchTestMission: (missionId: number) => void;
}

const DEFAULT_SENTINEL = '__default__';

const AI_DIFFICULTY_OPTIONS = [
  { value: 'recruit', label: 'Recruit' },
  { value: 'tactician', label: 'Tactician' },
  { value: 'corsair', label: 'Corsair' },
] as const;

const MISSION_OVERRIDE_FIELDS: readonly MissionOverrideFieldDef[] = [
  {
    key: 'startingResource',
    label: 'Starting Capital',
    type: 'number',
    min: 50,
    max: 50000,
    step: 50,
    integer: true,
    unit: '$',
    defaultValue: 1000,
    helpKey: 'startingResource',
  },
  {
    key: 'maxResourceMeter',
    label: 'Victory Capital Goal',
    type: 'number',
    min: 100,
    max: 100000,
    step: 100,
    integer: true,
    unit: '$',
    defaultValue: 5000,
    helpKey: 'maxResourceMeter',
  },
  {
    key: 'matchTimeLimitSec',
    label: 'Time Limit (0=∞)',
    type: 'number',
    min: 0,
    max: 3600,
    step: 30,
    integer: true,
    unit: 's',
    defaultValue: 0,
    helpKey: 'matchTimeLimitSec',
  },
  {
    key: 'enableCapitalVictory',
    label: 'Capital Goal Victory',
    type: 'boolean',
    defaultValue: true,
    helpKey: 'enableCapitalVictory',
  },
  {
    key: 'enableBaseDestructionVictory',
    label: 'Base Destruction Victory',
    type: 'boolean',
    defaultValue: true,
  },
  {
    key: 'passiveCapitalPerSec',
    label: 'Passive Capital / sec',
    type: 'number',
    min: 0,
    max: 500,
    step: 5,
    integer: true,
    unit: '$/s',
    defaultValue: 0,
  },
];

function cloneMission(m: CampaignMission): CampaignMission {
  return {
    ...m,
    allowedUnitClassIds: [...(m.allowedUnitClassIds || [])],
    rewardUnitClassIds: [...(m.rewardUnitClassIds || [])],
    missionOverridesJson: m.missionOverridesJson ? { ...m.missionOverridesJson } : {},
  };
}

export const MissionAssemblerPanel: React.FC<MissionAssemblerPanelProps> = ({
  snapshot,
  maps,
  rulesets,
  units,
  commanders,
  onSnapshotUpdated,
  onMediaRefresh,
  onDirtyChange,
  onLaunchTestMission,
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
  const [musicPickerOpen, setMusicPickerOpen] = useState<boolean>(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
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

  const deployableUnits = useMemo(
    () =>
      Object.values(units)
        .filter((u) => !u.isBase)
        .sort((a, b) => a.weightClass - b.weightClass || a.resourceCost - b.resourceCost),
    [units]
  );

  const unitChipOptions = useMemo<TacticalChipOption[]>(
    () =>
      deployableUnits.map((u) => ({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
        badge: `${u.weightClass}W`,
        iconUrl: getUnitSpriteUrl(u.unitClass) || undefined,
      })),
    [deployableUnits]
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
      draftStack.reset(null);
      return;
    }
    if (isCreatingNew) return;
    if (savedMission) {
      draftStack.reset(cloneMission(savedMission));
      setOverridesJsonValid(true);
    } else {
      draftStack.reset(null);
    }
    // Only re-hydrate when switching campaign/mission or exiting creation mode
    // (avoids wiping unsaved mission edits when toggling campaign Open Beta flag)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedCampaign?.id, selectedMissionId, isCreatingNew]);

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
        enemyCommanderId: commanders[0]?.commanderId ?? null,
        preCutsceneId: null,
        postCutsceneId: null,
        allowedUnitClassIds: deployableUnits.slice(0, 2).map((u) => u.unitClass),
        rewardUnitClassIds: [],
        missionOverridesJson: { aiDifficulty: 'tactician' },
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
    if (!draft || !overridesJsonValid) return false;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminSaveMission({
        ...draft,
        id: draft.id > 0 ? draft.id : undefined,
        missionOverridesJson: draft.missionOverridesJson || {},
      });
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
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteMission(draft.id);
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
  const currentBattleMusicTrack =
    typeof overridesObj.battleMusicTrack === 'string' ? overridesObj.battleMusicTrack : '';
  const currentAiDifficulty =
    overridesObj.aiDifficulty === 'recruit' ||
    overridesObj.aiDifficulty === 'tactician' ||
    overridesObj.aiDifficulty === 'corsair'
      ? overridesObj.aiDifficulty
      : 'tactician';

  const patchOverrides = (nextOverrides: Record<string, unknown>) => {
    updateDraft((p) => ({ ...p, missionOverridesJson: nextOverrides }));
  };

  const setBattleMusicTrack = (trackPath: string) => {
    const next = { ...overridesObj };
    if (trackPath.trim()) next.battleMusicTrack = trackPath.trim();
    else delete next.battleMusicTrack;
    patchOverrides(next);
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

  const commanderOptions = useMemo(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'Default AI', colorDot: '#7b8799' },
      ...commanders.map((c) => ({
        value: String(c.commanderId),
        label: `${c.rankAbbr ? `${c.rankAbbr}. ` : ''}${c.name}`,
        meta: c.navyName || 'AI Commander',
        colorDot: c.navyAccentColor || '#ffaa00',
      })),
    ];
  }, [commanders]);

  const cutsceneOptions = useMemo(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'None', colorDot: '#7b8799' },
      ...snapshot.cutscenes.map((cs) => ({
        value: String(cs.id),
        label: `#${cs.id} · ${cs.title}`,
        colorDot: '#ff2e97',
      })),
    ];
  }, [snapshot.cutscenes]);

  const playableBattleMusic =
    currentBattleMusicTrack &&
    (currentBattleMusicTrack.startsWith('/') || currentBattleMusicTrack.startsWith('http'))
      ? currentBattleMusicTrack
      : null;

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Campaign & Mission List */}
      <div className="lg:col-span-4 min-h-0 bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2.5">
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
          <DeckButton
            type="button"
            size="md"
            variant="emerald"
            disabled={!selectedCampaign}
            onClick={() => requestAction({ kind: 'new' })}
          >
            <Plus className="size-3.5" />
            <span>Mission</span>
          </DeckButton>
        </div>

        {selectedCampaign && (
          <TacticalSwitchRow
            label="Open Beta Active"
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
                </div>
              </button>
            ))}
        </div>
      </div>

      {/* Right: Viewport-Locked Mission Form + Docked WorkbenchCommitBar */}
      <div className="lg:col-span-8 min-h-0 flex flex-col overflow-hidden border-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
        {draft ? (
          <>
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
                  <TacticalField label="Order">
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

                  <TacticalField label="Mission Title" className="sm:col-span-5">
                    <input
                      type="text"
                      value={draft.title}
                      onChange={(e) => updateDraft((p) => ({ ...p, title: e.target.value }))}
                      className="spa-input-deck h-8 w-full px-2.5 text-xs font-semibold"
                    />
                  </TacticalField>
                </div>

                <TacticalField label="Briefing Text">
                  <Textarea
                    rows={2}
                    value={draft.briefingText}
                    onChange={(e) => updateDraft((p) => ({ ...p, briefingText: e.target.value }))}
                    className="spa-input-deck min-h-[54px] p-2.5 text-xs resize-y"
                  />
                </TacticalField>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <TacticalField label="Arena Map">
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

                  <TacticalField label="Ruleset Profile">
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

                  <TacticalField label="Enemy AI Commander">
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

                  <TacticalField label="Pre-Match Cutscene">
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

                  <TacticalField label="Post-Victory Cutscene">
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

                  <TacticalField label="Battle Music Track">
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
                        onClick={() => setMusicPickerOpen(true)}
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
                <TacticalChipMatrix
                  label="ALLOWED LOADOUT HULLS"
                  options={unitChipOptions}
                  selectedValues={draft.allowedUnitClassIds}
                  onChange={(next) =>
                    updateDraft((p) => ({ ...p, allowedUnitClassIds: next }))
                  }
                  accent="emerald"
                  columnsClassName="grid-cols-2"
                />

                <TacticalChipMatrix
                  label="VICTORY REWARD UNLOCKS"
                  options={unitChipOptions}
                  selectedValues={draft.rewardUnitClassIds}
                  onChange={(next) =>
                    updateDraft((p) => ({ ...p, rewardUnitClassIds: next }))
                  }
                  accent="amber"
                  columnsClassName="grid-cols-2"
                />
              </section>

              {/* Structured Mission Overrides + Collapsible Raw JSON Drawer */}
              <section className="bg-[var(--spa-surface-bulkhead)] border-2 border-[var(--spa-border-dim)] p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                  <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                    Mission Ruleset Overrides
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-secondary)]">
                      AI Difficulty:
                    </span>
                    <TacticalSegmentedControl
                      value={currentAiDifficulty}
                      onValueChange={(val) =>
                        patchOverrides({ ...overridesObj, aiDifficulty: val })
                      }
                      options={AI_DIFFICULTY_OPTIONS}
                      accent="amber"
                      size="sm"
                      ariaLabel="Mission AI Difficulty"
                    />
                  </div>
                </div>

                <MissionOverridesBuilder
                  overrides={overridesObj}
                  onChange={patchOverrides}
                  fields={MISSION_OVERRIDE_FIELDS}
                  onJsonValidityChange={setOverridesJsonValid}
                />
              </section>
            </div>

            <WorkbenchCommitBar
              alwaysVisible
              dirtyCount={dirtyCount}
              saving={busy}
              hasInvalidJson={!overridesJsonValid}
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
              commitLabel={draft.id > 0 ? 'COMMIT MISSION' : 'CREATE MISSION'}
              hotkeysDisabled={
                musicPickerOpen || deleteDialogOpen || pendingAction !== null
              }
            />
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center text-xs font-mono text-[var(--spa-text-muted)]">
            Select a mission or create a new one.
          </div>
        )}
      </div>

      <MediaPickerModal
        open={musicPickerOpen}
        initialCategory="music"
        title="Choose Mission Battle Music Track"
        currentValue={currentBattleMusicTrack}
        onSelect={(asset) => setBattleMusicTrack(asset.filePath)}
        onClose={() => {
          setMusicPickerOpen(false);
          onMediaRefresh?.();
        }}
      />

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

      <UnsavedChangesGuardDialog
        open={pendingAction !== null}
        title="Unsaved Mission Changes"
        description={`Mission "${draft?.title || 'Draft'}" has ${dirtyCount} uncommitted ${dirtyCount === 1 ? 'change' : 'changes'}. Save or discard before switching?`}
        saving={busy}
        canSave={overridesJsonValid}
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
