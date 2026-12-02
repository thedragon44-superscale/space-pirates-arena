// src/components/admin/campaign/MissionAssemblerPanel.tsx
// Panel 4 of Admin Campaign Builder: Mission Assembler
// Configure the 5 beta missions (map, ruleset, AI commander, pre/post cutscenes,
// allowed loadout classes, victory reward classes, overrides) + Launch Test Mission!
import React, { useEffect, useMemo, useState } from 'react';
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
import { IconArrowRight, IconPlus, IconTrash } from '../../common/TacticalIcons';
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

export const MissionAssemblerPanel: React.FC<MissionAssemblerPanelProps> = ({
  snapshot,
  maps,
  rulesets,
  units,
  commanders,
  onSnapshotUpdated,
  onLaunchTestMission,
}) => {
  const [selectedCampaignId, setSelectedCampaignId] = useState<number>(
    snapshot.campaigns[0]?.id || 0
  );
  const selectedCampaign = useMemo(
    () => snapshot.campaigns.find((c) => c.id === selectedCampaignId) || snapshot.campaigns[0] || null,
    [snapshot.campaigns, selectedCampaignId]
  );

  const [selectedMissionId, setSelectedMissionId] = useState<number>(
    selectedCampaign?.missions[0]?.id || 0
  );
  const [draft, setDraft] = useState<CampaignMission | null>(null);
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
    if (!selectedCampaign) return;
    const found = selectedCampaign.missions.find((m) => m.id === selectedMissionId);
    if (found) {
      setDraft({
        ...found,
        allowedUnitClassIds: [...(found.allowedUnitClassIds || [])],
        rewardUnitClassIds: [...(found.rewardUnitClassIds || [])],
      });
      setOverridesText(JSON.stringify(found.missionOverridesJson || {}, null, 2));
    }
  }, [selectedCampaign, selectedMissionId]);

  const startNewMission = () => {
    if (!selectedCampaign) return;
    const nextOrder =
      selectedCampaign.missions.reduce((max, m) => Math.max(max, m.missionOrder), 0) + 1;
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
      setSelectedMissionId(camp?.missions[0]?.id || 0);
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

  const handleToggleBetaFlag = async () => {
    if (!selectedCampaign) return;
    setBusy(true);
    try {
      const res = await adminSaveCampaign({
        id: selectedCampaign.id,
        slug: selectedCampaign.slug,
        title: selectedCampaign.title,
        description: selectedCampaign.description,
        isOpenBeta: !selectedCampaign.isOpenBeta,
      });
      onSnapshotUpdated(res.snapshot);
      setMsg(`Updated campaign "${selectedCampaign.title}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to update campaign');
    } finally {
      setBusy(false);
    }
  };

  const inputCls =
    'h-8 px-2.5 rounded-lg bg-[#040814]/90 border border-white/10 focus:border-amber-400/60 focus:outline-none text-xs text-slate-100';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Campaign & 5-Mission List */}
      <div className="lg:col-span-4 glass-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
          <select
            value={selectedCampaign?.id || ''}
            onChange={(e) => {
              const cid = Number(e.target.value);
              setSelectedCampaignId(cid);
              const camp = snapshot.campaigns.find((c) => c.id === cid);
              setSelectedMissionId(camp?.missions[0]?.id || 0);
            }}
            className={`${inputCls} flex-1`}
          >
            {snapshot.campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title} {c.isOpenBeta ? '(Open Beta)' : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={startNewMission}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            <IconPlus size={11} /> Mission
          </button>
        </div>

        {selectedCampaign && (
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#040814]/75 border border-white/[0.07] text-[10px] font-mono">
            <span className="text-slate-400">Open Beta Active</span>
            <button
              type="button"
              disabled={busy}
              onClick={handleToggleBetaFlag}
              className={`px-2 py-0.5 rounded border uppercase cursor-pointer ${
                selectedCampaign.isOpenBeta
                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                  : 'bg-white/5 border-white/15 text-slate-400'
              }`}
            >
              {selectedCampaign.isOpenBeta ? 'YES' : 'NO'}
            </button>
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
                  setSelectedMissionId(m.id);
                  setMsg(null);
                  setErr(null);
                }}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  m.id === selectedMissionId
                    ? 'bg-amber-500/14 border-amber-400/75'
                    : 'bg-white/[0.02] border-white/[0.08] hover:bg-white/[0.06]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-cyan-300">
                    Mission 0{m.missionOrder}
                  </span>
                  <span className="text-[10px] font-mono text-amber-300">
                    +{m.rewardUnitClassIds.length} unlocks
                  </span>
                </div>
                <div className="font-display text-sm font-bold uppercase text-white truncate mt-0.5">
                  {m.title}
                </div>
                <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                  Allowed: {m.allowedUnitClassIds.length} hulls · Map #{m.mapId ?? '—'}
                </div>
              </button>
            ))}
        </div>
      </div>

      {/* Right: Mission Assembler Form */}
      <div className="lg:col-span-8 flex flex-col gap-4">
        {err && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
            {err}
          </div>
        )}
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-xs font-mono">
            {msg}
          </div>
        )}

        {draft ? (
          <>
            <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
                  Mission Configuration
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  {draft.id > 0 && (
                    <button
                      type="button"
                      onClick={() => onLaunchTestMission(draft.id)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-emerald-400 to-cyan-400 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                    >
                      <span>Launch Test Mission</span>
                      <IconArrowRight size={13} />
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSaveMission}
                    className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    Save Mission
                  </button>
                  {draft.id > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDeleteMission}
                      className="p-1.5 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-300 cursor-pointer"
                    >
                      <IconTrash size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Order</span>
                  <input
                    type="number"
                    min={1}
                    value={draft.missionOrder}
                    onChange={(e) =>
                      setDraft({ ...draft, missionOrder: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className={inputCls}
                  />
                </label>
                <label className="sm:col-span-5 flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Mission Title</span>
                  <input
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className={inputCls}
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Briefing Text</span>
                <textarea
                  rows={2}
                  value={draft.briefingText}
                  onChange={(e) => setDraft({ ...draft, briefingText: e.target.value })}
                  className="w-full p-2.5 rounded-lg bg-[#040814] border border-white/10 focus:border-amber-400/60 focus:outline-none text-xs text-slate-100"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Arena Map</span>
                  <select
                    value={draft.mapId ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, mapId: e.target.value ? Number(e.target.value) : null })
                    }
                    className={inputCls}
                  >
                    <option value="">Default Sector</option>
                    {maps.map((m) => (
                      <option key={m.id} value={m.id}>
                        #{m.id} · {m.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Ruleset Profile</span>
                  <select
                    value={draft.rulesetId ?? ''}
                    onChange={(e) =>
                      setDraft({ ...draft, rulesetId: e.target.value ? Number(e.target.value) : null })
                    }
                    className={inputCls}
                  >
                    <option value="">Active Ruleset</option>
                    {rulesets.map((rs) => (
                      <option key={rs.rulesetId} value={rs.rulesetId}>
                        #{rs.rulesetId} · {rs.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Enemy AI Commander</span>
                  <select
                    value={draft.enemyCommanderId ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        enemyCommanderId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className={inputCls}
                  >
                    <option value="">Default AI</option>
                    {commanders.map((c) => (
                      <option key={c.commanderId} value={c.commanderId}>
                        {c.rankAbbr ? `${c.rankAbbr}. ` : ''}
                        {c.name} ({c.navyName || 'AI'})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Pre-Match Cutscene</span>
                  <select
                    value={draft.preCutsceneId ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        preCutsceneId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className={inputCls}
                  >
                    <option value="">None</option>
                    {snapshot.cutscenes.map((cs) => (
                      <option key={cs.id} value={cs.id}>
                        #{cs.id} · {cs.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Post-Victory Cutscene</span>
                  <select
                    value={draft.postCutsceneId ?? ''}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        postCutsceneId: e.target.value ? Number(e.target.value) : null,
                      })
                    }
                    className={inputCls}
                  >
                    <option value="">None</option>
                    {snapshot.cutscenes.map((cs) => (
                      <option key={cs.id} value={cs.id}>
                        #{cs.id} · {cs.title}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-purple-300">Battle Music Track</span>
                  <div className="flex gap-1.5">
                    <input
                      value={currentBattleMusicTrack}
                      onChange={(e) => setBattleMusicTrack(e.target.value)}
                      placeholder="Default (pit/boss) or /assets/narrative/music/..."
                      className={`${inputCls} flex-1 min-w-0`}
                    />
                    <button
                      type="button"
                      onClick={() => setMusicPickerOpen(true)}
                      className="px-2.5 h-8 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/50 text-purple-200 text-[10px] font-mono font-bold uppercase cursor-pointer shrink-0"
                    >
                      Pick Track
                    </button>
                  </div>
                </label>
              </div>
            </section>

            {/* Allowed Loadout Classes & Victory Reward Unlocks */}
            <section className="glass-panel rounded-2xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <h4 className="font-display text-xs font-bold uppercase tracking-wider text-emerald-300">
                  Allowed Loadout Unit Classes ({draft.allowedUnitClassIds.length})
                </h4>
                <div className="flex flex-wrap gap-1.5">
                  {deployableUnits.map((u) => {
                    const active = draft.allowedUnitClassIds.includes(u.unitClass);
                    return (
                      <button
                        key={u.unitClass}
                        type="button"
                        onClick={() => toggleClassInList('allowedUnitClassIds', u.unitClass)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-mono transition cursor-pointer ${
                          active
                            ? 'bg-emerald-500/20 border-emerald-400/65 text-emerald-100 font-bold'
                            : 'bg-white/[0.02] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        {u.weightClass}W · {u.displayName || formatUnitClassName(u.unitClass)}
                      </button>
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
                      <button
                        key={u.unitClass}
                        type="button"
                        onClick={() => toggleClassInList('rewardUnitClassIds', u.unitClass)}
                        className={`px-2 py-1 rounded-lg border text-[10px] font-mono transition cursor-pointer ${
                          active
                            ? 'bg-amber-500/22 border-amber-400/70 text-amber-100 font-bold'
                            : 'bg-white/[0.02] border-white/10 text-slate-400 hover:text-white'
                        }`}
                      >
                        ★ {u.displayName || formatUnitClassName(u.unitClass)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Mission Overrides JSON */}
            <section className="glass-panel rounded-2xl p-4 flex flex-col gap-2">
              <span className="text-[10px] font-mono uppercase text-slate-400">
                Mission Overrides JSON (aiDifficulty, startingResource, maxResourceMeter, matchTimeLimitSec, enableCapitalVictory)
              </span>
              <textarea
                rows={4}
                value={overridesText}
                onChange={(e) => setOverridesText(e.target.value)}
                className="w-full p-2.5 rounded-lg bg-[#040814] border border-white/10 focus:border-cyan-400/60 focus:outline-none font-mono text-xs text-cyan-200"
              />
            </section>
          </>
        ) : (
          <div className="glass-panel rounded-2xl p-10 text-center text-xs font-mono text-slate-400">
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
