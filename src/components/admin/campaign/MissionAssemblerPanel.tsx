// src/components/admin/campaign/MissionAssemblerPanel.tsx
// Panel 4 of Admin Campaign Builder: Mission Assembler
// Configure the 5 beta missions (map, ruleset, AI commander, pre/post cutscenes,
// allowed loadout classes, victory reward classes, overrides) + Launch Test Mission!
import React, { useEffect, useId, useMemo, useState } from 'react';
import { ArrowRight, Music, Plus, Save, Star, Trash2 } from 'lucide-react';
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
import { formatUnitClassName } from '../../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { TacticalSelect, type TacticalSelectOption } from '@/components/ui/tactical';
import { MediaPickerModal } from './MediaPickerModal';

export interface MissionAssemblerPanelProps {
  snapshot: CampaignAdminSnapshot;
  maps: MapDefinition[];
  rulesets: SPARuleset[];
  units: Record<string, SPAUnitConfig>;
  commanders: SPAAICommander[];
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onLaunchTestMission: (missionId: number) => void;
}

const DEFAULT_SENTINEL = '__default__';

export const MissionAssemblerPanel: React.FC<MissionAssemblerPanelProps> = ({
  snapshot,
  maps,
  rulesets,
  units,
  commanders,
  onSnapshotUpdated,
  onLaunchTestMission,
}) => {
  const betaSwitchId = useId();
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
  const [draft, setDraft] = useState<CampaignMission | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState<boolean>(false);
  const [overridesText, setOverridesText] = useState<string>('{}');
  const [musicPickerOpen, setMusicPickerOpen] = useState<boolean>(false);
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

  useEffect(() => {
    if (!selectedCampaign) {
      setIsCreatingNew(false);
      setDraft(null);
      setOverridesText('{}');
      return;
    }
    const found = selectedCampaign.missions.find((m) => m.id === selectedMissionId);
    if (found) {
      setIsCreatingNew(false);
      setDraft({
        ...found,
        allowedUnitClassIds: [...(found.allowedUnitClassIds || [])],
        rewardUnitClassIds: [...(found.rewardUnitClassIds || [])],
      });
      setOverridesText(JSON.stringify(found.missionOverridesJson || {}, null, 2));
    } else if (!isCreatingNew) {
      setDraft(null);
      setOverridesText('{}');
    }
  }, [selectedCampaign, selectedMissionId, isCreatingNew]);

  const startNewMission = () => {
    if (!selectedCampaign) return;
    const nextOrder =
      selectedCampaign.missions.reduce((max, m) => Math.max(max, m.missionOrder), 0) + 1;
    setIsCreatingNew(true);
    setSelectedMissionId(0);
    setDraft({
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
      allowedUnitClassIds: ['mining_barge', 'viper_interceptor'],
      rewardUnitClassIds: [],
      missionOverridesJson: {},
    });
    setOverridesText('{\n  "aiDifficulty": "tactician"\n}');
    setMsg(null);
    setErr(null);
  };

  const toggleClassInList = (field: 'allowedUnitClassIds' | 'rewardUnitClassIds', cls: string) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const cur = prev[field] || [];
      const next = cur.includes(cls) ? cur.filter((x) => x !== cls) : [...cur, cls];
      return { ...prev, [field]: next };
    });
  };

  const handleSaveMission = async () => {
    if (!draft) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      let parsedOverrides: Record<string, unknown> = {};
      try {
        parsedOverrides = JSON.parse(overridesText || '{}');
      } catch {
        throw new Error('Mission Overrides must be valid JSON');
      }
      const res = await adminSaveMission({
        ...draft,
        id: draft.id > 0 ? draft.id : undefined,
        missionOverridesJson: parsedOverrides,
      });
      onSnapshotUpdated(res.snapshot);
      setIsCreatingNew(false);
      setSelectedMissionId(res.id);
      setMsg(`Saved Mission 0${draft.missionOrder}: "${draft.title}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save mission');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMission = async () => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteMission(draft.id);
      onSnapshotUpdated(res.snapshot);
      const camp = res.snapshot.campaigns.find((c) => c.id === selectedCampaignId);
      const nextId = camp?.missions[0]?.id || 0;
      setIsCreatingNew(false);
      setSelectedMissionId(nextId);
      if (nextId === 0) {
        setDraft(null);
        setOverridesText('{}');
      }
      setMsg('Deleted mission.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete mission');
    } finally {
      setBusy(false);
    }
  };

  const currentBattleMusicTrack = useMemo(() => {
    try {
      const parsed = JSON.parse(overridesText || '{}') as { battleMusicTrack?: string };
      return typeof parsed.battleMusicTrack === 'string' ? parsed.battleMusicTrack : '';
    } catch {
      return '';
    }
  }, [overridesText]);

  const setBattleMusicTrack = (trackPath: string) => {
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(overridesText || '{}');
    } catch {
      parsed = {};
    }
    if (trackPath.trim()) {
      parsed.battleMusicTrack = trackPath.trim();
    } else {
      delete parsed.battleMusicTrack;
    }
    setOverridesText(JSON.stringify(parsed, null, 2));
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

  const campaignOptions = useMemo<TacticalSelectOption[]>(() => {
    return snapshot.campaigns.map((c) => ({
      value: String(c.id),
      label: c.title,
      badge: c.isOpenBeta ? 'Open Beta' : undefined,
      dotColor: c.isOpenBeta ? '#34d399' : '#94a3b8',
    }));
  }, [snapshot.campaigns]);

  const mapOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'Default Sector', dotColor: '#64748b' },
      ...maps.map((m) => ({
        value: String(m.id),
        label: `#${m.id} · ${m.name}`,
        dotColor: '#38bdf8',
      })),
    ];
  }, [maps]);

  const rulesetOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'Active Ruleset', dotColor: '#64748b' },
      ...rulesets.map((rs) => ({
        value: String(rs.rulesetId),
        label: `#${rs.rulesetId} · ${rs.name}`,
        dotColor: rs.isActive ? '#34d399' : '#fbbf24',
      })),
    ];
  }, [rulesets]);

  const commanderOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'Default AI', dotColor: '#64748b' },
      ...commanders.map((c) => ({
        value: String(c.commanderId),
        label: `${c.rankAbbr ? `${c.rankAbbr}. ` : ''}${c.name}`,
        meta: c.navyName || 'AI Commander',
        dotColor: c.navyAccentColor || '#fbbf24',
      })),
    ];
  }, [commanders]);

  const cutsceneOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: DEFAULT_SENTINEL, label: 'None', dotColor: '#64748b' },
      ...snapshot.cutscenes.map((cs) => ({
        value: String(cs.id),
        label: `#${cs.id} · ${cs.title}`,
        dotColor: '#a855f7',
      })),
    ];
  }, [snapshot.cutscenes]);

  const inputCls =
    'h-8 rounded-none px-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-amber)] text-xs text-[var(--spa-text-primary)]';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Campaign & 5-Mission List */}
      <div className="lg:col-span-4 bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2.5">
          <div className="flex-1 min-w-0">
            <TacticalSelect accent="amber"
              value={selectedCampaign ? String(selectedCampaign.id) : ''}
              options={campaignOptions}
              onValueChange={(val) => {
                const cid = Number(val);
                setSelectedCampaignId(cid);
                const camp = snapshot.campaigns.find((c) => c.id === cid);
                const nextId = camp?.missions[0]?.id || 0;
                setIsCreatingNew(false);
                setSelectedMissionId(nextId);
                if (nextId === 0) {
                  setDraft(null);
                  setOverridesText('{}');
                }
              }}
              ariaLabel="Select Campaign"
              triggerClassName="border-amber-400/35"
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={startNewMission}
            className="h-8 px-2.5 bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200 font-mono text-[10px] font-bold uppercase cursor-pointer shrink-0"
          >
            <Plus className="size-3" />
            <span>Mission</span>
          </Button>
        </div>

        {selectedCampaign && (
          <div className="flex items-center justify-between px-2.5 py-2 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] text-[10px] font-mono">
            <Label htmlFor={betaSwitchId} className="text-slate-300 font-mono text-[10px] cursor-pointer">
              Open Beta Active
            </Label>
            <div className="flex items-center gap-2">
              <Badge
                variant="outline"
                className={cn(
                  'h-4 px-1.5 py-0 text-[9px] font-mono uppercase',
                  selectedCampaign.isOpenBeta
                    ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                    : 'bg-white/5 border-white/15 text-slate-400'
                )}
              >
                {selectedCampaign.isOpenBeta ? 'YES' : 'NO'}
              </Badge>
              <Switch
                id={betaSwitchId}
                size="sm"
                disabled={busy}
                checked={selectedCampaign.isOpenBeta}
                onCheckedChange={(checked) => void handleToggleBetaFlag(checked)}
              />
            </div>
          </div>
        )}

        <div className="flex flex-col gap-2">
          {(selectedCampaign?.missions || [])
            .slice()
            .sort((a, b) => a.missionOrder - b.missionOrder)
            .map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setIsCreatingNew(false);
                  setSelectedMissionId(m.id);
                  setMsg(null);
                  setErr(null);
                }}
                className={cn(
                  'p-3 rounded-none border text-left transition-colors duration-75 ease-linear cursor-pointer',
                  m.id === selectedMissionId
                    ? 'bg-[var(--spa-amber)]/14 border-[var(--spa-amber)]/75'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] hover:bg-[var(--spa-surface-smoked-hover)]'
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-cyan-300 tabular-nums">
                    Mission 0{m.missionOrder}
                  </span>
                  <span className="text-[10px] font-mono text-amber-300 tabular-nums">
                    +{m.rewardUnitClassIds.length} unlocks
                  </span>
                </div>
                <div className="font-display text-sm font-bold uppercase text-white truncate mt-0.5">
                  {m.title}
                </div>
                <div className="text-[10px] font-mono text-slate-400 mt-0.5 tabular-nums">
                  Allowed: {m.allowedUnitClassIds.length} hulls · Map #{m.mapId ?? '—'}
                </div>
              </button>
            ))}
        </div>
      </div>

      {/* Right: Mission Assembler Form */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {err && (
          <div className="p-3 rounded-none bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
            {err}
          </div>
        )}
        {msg && (
          <div className="p-3 rounded-none bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-xs font-mono">
            {msg}
          </div>
        )}

        {draft ? (
          <>
            <section className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
                  Mission Configuration
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {draft.id > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onLaunchTestMission(draft.id)}
                      className="h-8 px-3.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                    >
                      <span>Launch Test Mission</span>
                      <ArrowRight className="size-3.5" />
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={handleSaveMission}
                    className="h-8 px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    <Save className="size-3.5" />
                    <span>Save Mission</span>
                  </Button>
                  {draft.id > 0 && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            disabled={busy}
                            onClick={handleDeleteMission}
                            aria-label="Delete mission"
                            className="bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-rose-300 cursor-pointer"
                          />
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Delete Mission
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">Order</Label>
                  <Input
                    type="number"
                    min={1}
                    value={draft.missionOrder}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        missionOrder: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                    className={cn(inputCls, 'font-mono tabular-nums')}
                  />
                </div>
                <div className="sm:col-span-5 flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">
                    Mission Title
                  </Label>
                  <Input
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Briefing Text
                </Label>
                <Textarea
                  rows={2}
                  value={draft.briefingText}
                  onChange={(e) => setDraft({ ...draft, briefingText: e.target.value })}
                  className="min-h-0 rounded-none p-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-amber)] text-xs text-[var(--spa-text-primary)]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">
                    Arena Map
                  </Label>
                  <TacticalSelect accent="amber"
                    value={draft.mapId ? String(draft.mapId) : DEFAULT_SENTINEL}
                    options={mapOptions}
                    onValueChange={(val) =>
                      setDraft({ ...draft, mapId: val === DEFAULT_SENTINEL ? null : Number(val) })
                    }
                    ariaLabel="Mission Arena Map"
                    triggerClassName="border-sky-400/35"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">
                    Ruleset Profile
                  </Label>
                  <TacticalSelect accent="amber"
                    value={draft.rulesetId ? String(draft.rulesetId) : DEFAULT_SENTINEL}
                    options={rulesetOptions}
                    onValueChange={(val) =>
                      setDraft({
                        ...draft,
                        rulesetId: val === DEFAULT_SENTINEL ? null : Number(val),
                      })
                    }
                    ariaLabel="Mission Ruleset Profile"
                    triggerClassName="border-emerald-400/35"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">
                    Enemy AI Commander
                  </Label>
                  <TacticalSelect accent="amber"
                    value={
                      draft.enemyCommanderId ? String(draft.enemyCommanderId) : DEFAULT_SENTINEL
                    }
                    options={commanderOptions}
                    onValueChange={(val) =>
                      setDraft({
                        ...draft,
                        enemyCommanderId: val === DEFAULT_SENTINEL ? null : Number(val),
                      })
                    }
                    ariaLabel="Mission Enemy AI Commander"
                    triggerClassName="border-amber-400/35"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">
                    Pre-Match Cutscene
                  </Label>
                  <TacticalSelect accent="amber"
                    value={draft.preCutsceneId ? String(draft.preCutsceneId) : DEFAULT_SENTINEL}
                    options={cutsceneOptions}
                    onValueChange={(val) =>
                      setDraft({
                        ...draft,
                        preCutsceneId: val === DEFAULT_SENTINEL ? null : Number(val),
                      })
                    }
                    ariaLabel="Pre-Match Cutscene"
                    triggerClassName="border-cyan-400/35"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">
                    Post-Victory Cutscene
                  </Label>
                  <TacticalSelect accent="amber"
                    value={draft.postCutsceneId ? String(draft.postCutsceneId) : DEFAULT_SENTINEL}
                    options={cutsceneOptions}
                    onValueChange={(val) =>
                      setDraft({
                        ...draft,
                        postCutsceneId: val === DEFAULT_SENTINEL ? null : Number(val),
                      })
                    }
                    ariaLabel="Post-Victory Cutscene"
                    triggerClassName="border-cyan-400/35"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-purple-300">
                    Battle Music Track
                  </Label>
                  <div className="flex gap-1.5">
                    <Input
                      value={currentBattleMusicTrack}
                      onChange={(e) => setBattleMusicTrack(e.target.value)}
                      placeholder="Default (pit/boss) or /assets/narrative/music/..."
                      className={cn(inputCls, 'font-mono flex-1 min-w-0')}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setMusicPickerOpen(true)}
                      className="h-8 px-2.5 bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/50 text-purple-200 font-mono text-[10px] font-bold uppercase cursor-pointer shrink-0"
                    >
                      <Music className="size-3" />
                      <span>Track</span>
                    </Button>
                  </div>
                </div>
              </div>
            </section>

            {/* Allowed Loadout Classes & Victory Reward Unlocks */}
            <section className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
                  Allowed Loadout Unit Classes ({draft.allowedUnitClassIds.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {deployableUnits.map((u) => {
                    const active = draft.allowedUnitClassIds.includes(u.unitClass);
                    return (
                      <Button
                        key={u.unitClass}
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => toggleClassInList('allowedUnitClassIds', u.unitClass)}
                        className={cn(
                          'h-6 px-2 font-mono text-[10px] cursor-pointer',
                          active
                            ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-100 font-bold hover:bg-emerald-500/30'
                            : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                        )}
                      >
                        {u.weightClass}W · {u.displayName || formatUnitClassName(u.unitClass)}
                      </Button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col gap-2">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-amber-300">
                  Victory Reward Unlocks ({draft.rewardUnitClassIds.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {deployableUnits.map((u) => {
                    const active = draft.rewardUnitClassIds.includes(u.unitClass);
                    return (
                      <Button
                        key={u.unitClass}
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => toggleClassInList('rewardUnitClassIds', u.unitClass)}
                        className={cn(
                          'h-6 px-2 font-mono text-[10px] cursor-pointer',
                          active
                            ? 'bg-amber-500/22 border-amber-400/70 text-amber-100 font-bold hover:bg-amber-500/32'
                            : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                        )}
                      >
                        <Star className="size-2.5" />
                        <span>{u.displayName || formatUnitClassName(u.unitClass)}</span>
                      </Button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Mission Overrides JSON */}
            <section className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-2">
              <Label className="text-[10px] font-mono uppercase text-slate-400">
                Mission Overrides JSON (aiDifficulty, startingResource, maxResourceMeter,
                matchTimeLimitSec, enableCapitalVictory)
              </Label>
              <Textarea
                rows={4}
                value={overridesText}
                onChange={(e) => setOverridesText(e.target.value)}
                className="min-h-0 rounded-none p-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] font-mono text-xs text-[var(--spa-cyan)]"
              />
            </section>
          </>
        ) : (
          <div className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-10 text-center text-xs font-mono text-slate-400">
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
        onClose={() => setMusicPickerOpen(false)}
      />
    </div>
  );
};
