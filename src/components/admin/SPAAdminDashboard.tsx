// src/components/admin/SPAAdminDashboard.tsx
// Full-width Space Pirate's Arena Database-Driven Admin Workbench.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ENV_OBJECT_TYPE_META, EnvObjectType } from '../../services/envService';
import { MapDefinition, fetchMaps } from '../../services/mapService';
import {
  SPAAdminConfigResponse,
  SPARematchMapMode,
  SPAResource,
  SPARuleset,
  SPATiebreakerMode,
  SPATuningConfig,
  adminActivateSPARuleset,
  adminDeleteSPARuleset,
  adminFetchSPAConfig,
  adminUpdateSPAResource,
  adminUpdateSPARuleset,
  defaultSPATuningConfig,
} from '../../services/spaService';
import { PlayerSession } from '../../services/walletService';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { GlassSelect, GlassSelectOption } from '../common/GlassSelect';
import { MenuHeader } from '../common/MenuHeader';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import {
  IconBook,
  IconCheck,
  IconCrown,
  IconLayers,
  IconPlus,
  IconRefresh,
  IconShield,
  IconSliders,
  IconTrash,
} from '../common/TacticalIcons';
import { SpacePiratesArenaLoreAIEditor } from './SpacePiratesArenaLoreAIEditor';
import { SpacePiratesArenaMapPoolPanel } from './SpacePiratesArenaMapPoolPanel';
import { SpacePiratesArenaPresetsEditor } from './SpacePiratesArenaPresetsEditor';
import { SpacePiratesArenaRulesModal } from './SpacePiratesArenaRulesModal';
import { SpacePiratesArenaUnitsEditor } from './SpacePiratesArenaUnitsEditor';

export interface SPAAdminDashboardProps {
  player: PlayerSession;
  backLabel?: string;
  onBackToMenu: () => void;
}

type AdminTab = 'rulesets' | 'resources' | 'units' | 'spawn-pools' | 'lore-ai' | 'presets';

const TIEBREAKER_OPTIONS: GlassSelectOption[] = [
  { value: 'highest_capital', label: 'Highest Capital ($)', dotColor: '#34d399' },
  { value: 'highest_base_hp', label: 'Highest Base HP', dotColor: '#38bdf8' },
  { value: 'sudden_death', label: 'Sudden Death', dotColor: '#fb7185' },
];

const REMATCH_MAP_OPTIONS: GlassSelectOption[] = [
  { value: 'same', label: 'Keep Same Map', dotColor: '#38bdf8' },
  { value: 'rotate_arena', label: 'Rotate Arena Maps', dotColor: '#fbbf24' },
  { value: 'random_arena', label: 'Random Arena Map', dotColor: '#a855f7' },
];

const RESOURCE_TIER_OPTIONS: GlassSelectOption[] = [
  { value: 'common', label: 'Common', dotColor: '#94a3b8' },
  { value: 'mid', label: 'Mid Tier', dotColor: '#38bdf8' },
  { value: 'rare', label: 'Rare', dotColor: '#ec4899' },
];

const ALL_ENV_TYPES = Object.keys(ENV_OBJECT_TYPE_META) as EnvObjectType[];

export const SPAAdminDashboard: React.FC<SPAAdminDashboardProps> = ({
  player,
  backLabel = 'Command Bridge',
  onBackToMenu,
}) => {
  const [spaAdminConfig, setSpaAdminConfig] = useState<SPAAdminConfigResponse | null>(null);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [activeTab, setActiveTab] = useState<AdminTab>('rulesets');
  const [rulesPreviewOpen, setRulesPreviewOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Ruleset editor state (supports switching & cloning multiple spa_rulesets profiles)
  const [selectedRulesetId, setSelectedRulesetId] = useState<number>(0);
  const [rulesetDraft, setRulesetDraft] = useState<SPARuleset | null>(null);
  const [cloneName, setCloneName] = useState<string>('');
  const [savingRuleset, setSavingRuleset] = useState<boolean>(false);
  const [rulesetMsg, setRulesetMsg] = useState<string | null>(null);
  const [rulesetErr, setRulesetErr] = useState<string | null>(null);

  // Resource editor state
  const [resDrafts, setResDrafts] = useState<Record<string, SPAResource>>({});
  const [busyResKey, setBusyResKey] = useState<string | null>(null);
  const [resMsg, setResMsg] = useState<string | null>(null);
  const [resErr, setResErr] = useState<string | null>(null);

  const isAdmin = player.role === 'house_admin';

  const refreshConfig = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const [spaCfg, maps] = await Promise.all([
        adminFetchSPAConfig(),
        fetchMaps('arena').catch(() => [] as MapDefinition[]),
      ]);
      setSpaAdminConfig(spaCfg);
      setArenaMaps(maps);
      setSelectedRulesetId((prev) => {
        if (prev > 0 && spaCfg.rulesets.some((r) => r.rulesetId === prev)) return prev;
        return spaCfg.ruleset.rulesetId;
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Space Pirate's Arena admin config"
      );
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    refreshConfig();
  }, [refreshConfig]);

  useEffect(() => {
    if (!spaAdminConfig) return;
    const found =
      spaAdminConfig.rulesets.find((r) => r.rulesetId === selectedRulesetId) ||
      spaAdminConfig.ruleset;
    if (found) {
      setRulesetDraft({
        ...found,
        tuning: { ...defaultSPATuningConfig(), ...(found.tuning || {}) },
      });
    }
  }, [spaAdminConfig, selectedRulesetId]);

  const rulesetOptions = useMemo<GlassSelectOption[]>(() => {
    return (spaAdminConfig?.rulesets || []).map((r) => ({
      value: String(r.rulesetId),
      label: `${r.name}${r.isActive ? ' ★ Active' : ''}`,
      dotColor: r.isActive ? '#34d399' : '#94a3b8',
    }));
  }, [spaAdminConfig?.rulesets]);

  const defaultMapOptions = useMemo<GlassSelectOption[]>(() => {
    const opts: GlassSelectOption[] = [
      { value: '0', label: 'None (Manual Pick in Lobby)', dotColor: '#94a3b8' },
    ];
    for (const m of arenaMaps) {
      opts.push({
        value: String(m.id),
        label: `${m.name} (${Math.round(m.width)}×${Math.round(m.height)})`,
        dotColor: '#38bdf8',
      });
    }
    return opts;
  }, [arenaMaps]);

  const harvesterOptions = useMemo<GlassSelectOption[]>(() => {
    return Object.values(spaAdminConfig?.units || {})
      .filter((u) => u.isHarvester)
      .map((u) => ({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
      }));
  }, [spaAdminConfig?.units]);

  const resourcesSorted = useMemo(
    () =>
      Object.values(spaAdminConfig?.resources || {}).sort(
        (a, b) => (a.tierRank || 1) - (b.tierRank || 1) || a.enumCode - b.enumCode
      ),
    [spaAdminConfig?.resources]
  );

  const enabledUnitCount = useMemo(
    () =>
      Object.values(spaAdminConfig?.units || {}).filter((u) => u.isEnabled && !u.isBase).length,
    [spaAdminConfig?.units]
  );

  const previewConfig = useMemo(() => {
    if (!spaAdminConfig) return null;
    const enabledUnits: SPAAdminConfigResponse['units'] = {};
    for (const [k, u] of Object.entries(spaAdminConfig.units)) {
      if (u.isEnabled) enabledUnits[k] = u;
    }
    return {
      ruleset: spaAdminConfig.ruleset,
      units: enabledUnits,
      resources: spaAdminConfig.resources,
    };
  }, [spaAdminConfig]);

  const patchTuning = (patch: Partial<SPATuningConfig>) => {
    setRulesetDraft((prev) =>
      prev ? { ...prev, tuning: { ...prev.tuning, ...patch } } : prev
    );
    setRulesetMsg(null);
  };

  const handleSaveRuleset = async () => {
    if (!rulesetDraft) return;
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      await adminUpdateSPARuleset(rulesetDraft, false);
      await refreshConfig();
      setRulesetMsg('Saved! Applies to new rooms & next rematch.');
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to save Arena ruleset');
    } finally {
      setSavingRuleset(false);
    }
  };

  const handleCloneRuleset = async () => {
    if (!rulesetDraft) return;
    const targetName = cloneName.trim() || `${rulesetDraft.name} Copy`;
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      const res = await adminUpdateSPARuleset(
        { ...rulesetDraft, rulesetId: 0, name: targetName, isActive: false },
        false
      );
      setCloneName('');
      await refreshConfig();
      if (res.ruleset?.rulesetId) {
        setSelectedRulesetId(res.ruleset.rulesetId);
      }
      setRulesetMsg(`Created profile "${targetName}".`);
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to create ruleset profile');
    } finally {
      setSavingRuleset(false);
    }
  };

  const handleActivateRuleset = async () => {
    if (!rulesetDraft || rulesetDraft.isActive) return;
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      await adminActivateSPARuleset(rulesetDraft.rulesetId);
      await refreshConfig();
      setRulesetMsg(`Activated "${rulesetDraft.name}" as live Arena ruleset.`);
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to activate ruleset');
    } finally {
      setSavingRuleset(false);
    }
  };

  const handleDeleteRuleset = async () => {
    if (!rulesetDraft || rulesetDraft.isActive) return;
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      await adminDeleteSPARuleset(rulesetDraft.rulesetId);
      setSelectedRulesetId(0);
      await refreshConfig();
      setRulesetMsg('Deleted inactive ruleset profile.');
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to delete ruleset');
    } finally {
      setSavingRuleset(false);
    }
  };

  const getResDraft = (r: SPAResource): SPAResource => resDrafts[r.resourceKey] || r;

  const patchResDraft = (r: SPAResource, patch: Partial<SPAResource>) => {
    const cur = getResDraft(r);
    setResDrafts((prev) => ({ ...prev, [r.resourceKey]: { ...cur, ...patch } }));
    setResMsg(null);
  };

  const toggleAllowedObjType = (r: SPAResource, objType: EnvObjectType) => {
    const cur = getResDraft(r);
    const list = cur.allowedObjectTypes || [];
    const next = list.includes(objType)
      ? list.filter((t) => t !== objType)
      : [...list, objType];
    patchResDraft(r, { allowedObjectTypes: next });
  };

  const handleSaveResource = async (r: SPAResource) => {
    const cur = getResDraft(r);
    setBusyResKey(r.resourceKey);
    setResErr(null);
    setResMsg(null);
    try {
      await adminUpdateSPAResource(cur);
      setResDrafts((prev) => {
        const copy = { ...prev };
        delete copy[r.resourceKey];
        return copy;
      });
      await refreshConfig();
      setResMsg(`Updated ${cur.displayName}.`);
    } catch (err) {
      setResErr(err instanceof Error ? err.message : 'Failed to update resource');
    } finally {
      setBusyResKey(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="fixed inset-0 w-screen h-screen bg-[#050811] text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-rose-300 font-display text-xl font-bold uppercase tracking-wider">
          Admin Access Required
        </div>
        <button
          type="button"
          onClick={onBackToMenu}
          className="px-4 py-2 rounded-xl bg-white/[0.08] border border-white/15 text-xs font-semibold cursor-pointer"
        >
          Return to {backLabel}
        </button>
      </div>
    );
  }

  const numCls =
    'h-7 px-2 rounded-md bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-slate-100 font-mono text-[11px]';

  const tabs: Array<{ id: AdminTab; label: string; count?: number; icon: React.ReactNode }> = [
    {
      id: 'rulesets',
      label: 'Rulesets & Tuning',
      count: spaAdminConfig?.rulesets.length,
      icon: <IconSliders size={13} />,
    },
    {
      id: 'resources',
      label: 'Resources',
      count: resourcesSorted.length,
      icon: <IconLayers size={13} />,
    },
    {
      id: 'units',
      label: 'Units Roster',
      count: enabledUnitCount,
      icon: <IconShield size={13} />,
    },
    {
      id: 'spawn-pools',
      label: 'Map Spawn Pools',
      count: arenaMaps.length,
      icon: <IconLayers size={13} />,
    },
    {
      id: 'lore-ai',
      label: 'Lore & AI Commanders',
      icon: <IconCrown size={13} />,
    },
    {
      id: 'presets',
      label: 'Starter & AI Presets',
      count: spaAdminConfig?.aiPresets.length,
      icon: <IconBook size={13} />,
    },
  ];

  return (
    <div className="fixed inset-0 w-screen h-screen bg-[#050811] text-slate-100 flex flex-col overflow-hidden select-none">
      <MenuSpaceBackdrop accentTint="amber" />

      <MenuHeader
        title="Arena Admin Workbench"
        subtitle={
          spaAdminConfig
            ? `Active Ruleset: ${spaAdminConfig.ruleset.name} · Live DB Config (Applies to New Rooms & Rematches)`
            : "Space Pirate's Arena · Full Database Configuration"
        }
        accent="amber"
        icon={<IconCrown size={18} />}
        backLabel={backLabel}
        onBack={onBackToMenu}
        compact
        rightSlot={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!previewConfig}
              onClick={() => setRulesPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-cyan-500/14 hover:bg-cyan-500/24 border border-cyan-400/40 text-cyan-200 text-xs font-semibold cursor-pointer transition disabled:opacity-40"
            >
              <IconBook size={13} />
              <span className="hidden sm:inline">Field Manual</span>
            </button>
            <button
              type="button"
              onClick={refreshConfig}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.1] text-slate-200 text-xs font-semibold cursor-pointer transition"
            >
              <IconRefresh size={12} className={loading ? 'animate-spin' : ''} />
              <span className="hidden sm:inline">Refresh</span>
            </button>
          </div>
        }
      />

      {/* Workbench Tab Bar */}
      <div className="relative z-10 shrink-0 px-5 pt-3 pb-2 bg-[#070b15]/75 border-b border-white/[0.08]">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-1.5">
          {tabs.map((t) => {
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl font-display text-xs font-bold uppercase tracking-[0.09em] border transition cursor-pointer ${
                  active
                    ? 'bg-amber-400/18 border-amber-400/75 text-amber-200 shadow-[0_0_18px_rgba(251,191,36,0.16)]'
                    : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-slate-100 hover:bg-white/[0.06]'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
                {t.count !== undefined && (
                  <span className="px-1.5 py-0.25 rounded bg-black/35 text-[10px] font-mono text-slate-300">
                    {t.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Scrollable Content */}
      <main className="relative z-10 flex-1 min-h-0 overflow-y-auto casino-scroll">
        <div className="max-w-7xl mx-auto w-full px-5 py-5 flex flex-col gap-4 animate-menu-in">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/12 border border-rose-400/45 text-rose-200 text-xs font-mono">
              {error}
            </div>
          )}

          {!spaAdminConfig ? (
            <div className="py-16 text-center text-xs font-mono text-slate-400">
              {loading ? "Loading Space Pirate's Arena database configuration..." : 'No configuration loaded.'}
            </div>
          ) : (
            <>
              {/* TAB 1: RULESETS, REMATCH & SIMULATION TUNING */}
              {activeTab === 'rulesets' && rulesetDraft && (
                <div className="flex flex-col gap-4">
                  {/* Profile Selector & Actions Bar */}
                  <section className="glass-panel-elevated rounded-2xl p-4 flex flex-wrap items-end gap-3">
                    <div className="flex flex-col gap-1 min-w-[240px]">
                      <span className="text-[10px] font-mono uppercase text-amber-300">
                        Ruleset Profile
                      </span>
                      <GlassSelect
                        value={String(rulesetDraft.rulesetId)}
                        options={rulesetOptions}
                        onChange={(val) => {
                          setSelectedRulesetId(Number(val));
                          setRulesetMsg(null);
                          setRulesetErr(null);
                        }}
                        accent="amber"
                        size="sm"
                      />
                    </div>

                    <label className="flex flex-col gap-1 flex-1 min-w-[200px]">
                      <span className="text-[10px] font-mono uppercase text-slate-400">
                        Profile Name
                      </span>
                      <input
                        type="text"
                        maxLength={96}
                        value={rulesetDraft.name}
                        onChange={(e) => setRulesetDraft({ ...rulesetDraft, name: e.target.value })}
                        className="h-8 px-2.5 rounded-md bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-white text-xs font-semibold"
                      />
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      {!rulesetDraft.isActive ? (
                        <button
                          type="button"
                          disabled={savingRuleset}
                          onClick={handleActivateRuleset}
                          className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition"
                        >
                          <IconCheck size={12} /> Set Active
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-emerald-500/15 border border-emerald-400/45 text-emerald-300 font-mono text-[10px] font-bold uppercase">
                          <IconCheck size={11} /> Live Active Profile
                        </span>
                      )}

                      <button
                        type="button"
                        disabled={savingRuleset}
                        onClick={handleSaveRuleset}
                        className="h-8 px-4 rounded-lg bg-cyan-400 hover:bg-cyan-300 disabled:opacity-40 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer transition"
                      >
                        {savingRuleset ? 'Saving...' : 'Save Changes'}
                      </button>

                      {!rulesetDraft.isActive && (
                        <button
                          type="button"
                          disabled={savingRuleset}
                          onClick={handleDeleteRuleset}
                          title="Delete Inactive Profile"
                          className="h-8 px-2.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-300 cursor-pointer transition"
                        >
                          <IconTrash size={13} />
                        </button>
                      )}
                    </div>

                    {/* Clone to New Profile */}
                    <div className="w-full pt-3 border-t border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={cloneName}
                          onChange={(e) => setCloneName(e.target.value)}
                          placeholder="New profile name (e.g. Blitz Mode)..."
                          className="h-7 px-2.5 rounded-md bg-[#040814]/90 border border-white/10 text-xs text-slate-200 w-64"
                        />
                        <button
                          type="button"
                          disabled={savingRuleset}
                          onClick={handleCloneRuleset}
                          className="inline-flex items-center gap-1 h-7 px-3 rounded-md bg-white/[0.07] hover:bg-white/[0.14] border border-white/15 text-xs font-display font-bold uppercase tracking-wider text-slate-200 cursor-pointer transition"
                        >
                          <IconPlus size={11} /> Clone as New Profile
                        </button>
                      </div>
                      <div className="text-xs font-mono">
                        {rulesetErr && <span className="text-rose-300">{rulesetErr}</span>}
                        {!rulesetErr && rulesetMsg && (
                          <span className="text-emerald-300">{rulesetMsg}</span>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Core Economy, Victory & Base Rules */}
                  <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300 border-b border-white/[0.07] pb-2">
                      1. Economy, Pacing, Victory Conditions &amp; Corner Base
                    </h3>

                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-[10px]">
                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-cyan-300">Start Capital ($)</span>
                        <input
                          type="number"
                          min="50"
                          step="50"
                          value={rulesetDraft.startingResource}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              startingResource: Math.max(50, Math.floor(Number(e.target.value) || 50)),
                            })
                          }
                          className={`${numCls} text-cyan-300 font-bold`}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-emerald-300">Victory Goal ($)</span>
                        <input
                          type="number"
                          min="500"
                          step="100"
                          value={rulesetDraft.maxResourceMeter}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              maxResourceMeter: Math.max(100, Math.floor(Number(e.target.value) || 500)),
                            })
                          }
                          className={`${numCls} text-emerald-300 font-bold`}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-emerald-300">Passive $/sec</span>
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={rulesetDraft.passiveCapitalPerSec}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              passiveCapitalPerSec: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-amber-300">Max Ships / Seat</span>
                        <input
                          type="number"
                          min="1"
                          max="120"
                          value={rulesetDraft.maxActiveUnitsPerSeat}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              maxActiveUnitsPerSeat: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                            })
                          }
                          className={`${numCls} text-amber-300 font-bold`}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Squad Cost Mult</span>
                        <input
                          type="number"
                          min="0.25"
                          max="3"
                          step="0.05"
                          value={rulesetDraft.squadCostMultiplier}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              squadCostMultiplier: Math.max(0.25, Number(e.target.value) || 1),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Battalion Mult</span>
                        <input
                          type="number"
                          min="0.25"
                          max="3"
                          step="0.05"
                          value={rulesetDraft.battalionCostMultiplier}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              battalionCostMultiplier: Math.max(0.25, Number(e.target.value) || 1),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Deploy CD (ticks)</span>
                        <input
                          type="number"
                          min="0"
                          max="120"
                          value={rulesetDraft.deployCooldownTicks}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              deployCooldownTicks: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Start Countdown (s)</span>
                        <input
                          type="number"
                          min="0"
                          max="30"
                          value={rulesetDraft.countdownSec}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              countdownSec: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-amber-300">Time Limit (s, 0=∞)</span>
                        <input
                          type="number"
                          min="0"
                          step="30"
                          value={rulesetDraft.matchTimeLimitSec}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              matchTimeLimitSec: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <div className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Tiebreaker</span>
                        <GlassSelect
                          value={rulesetDraft.tiebreakerMode || 'highest_capital'}
                          options={TIEBREAKER_OPTIONS}
                          onChange={(val) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              tiebreakerMode: val as SPATiebreakerMode,
                            })
                          }
                          accent="amber"
                          size="xs"
                        />
                      </div>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Min Players</span>
                        <input
                          type="number"
                          min="1"
                          max="4"
                          value={rulesetDraft.minPlayersToStart}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              minPlayersToStart: Math.min(4, Math.max(1, Math.floor(Number(e.target.value) || 2))),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Fallback Clusters</span>
                        <input
                          type="number"
                          min="1"
                          max="25"
                          value={rulesetDraft.targetClusterCount}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              targetClusterCount: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Cargo Drop % (0–1)</span>
                        <input
                          type="number"
                          min="0"
                          max="1"
                          step="0.05"
                          value={rulesetDraft.cargoDropPct}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              cargoDropPct: Math.min(1, Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Cargo TTL (s)</span>
                        <input
                          type="number"
                          min="5"
                          step="5"
                          value={rulesetDraft.cargoDropTtlSec}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              cargoDropTtlSec: Math.max(5, Number(e.target.value) || 5),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Full Load Bonus</span>
                        <input
                          type="number"
                          min="0"
                          max="2"
                          step="0.05"
                          value={rulesetDraft.fullCargoOffloadBonusPct}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              fullCargoOffloadBonusPct: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Offload Rad (px)</span>
                        <input
                          type="number"
                          min="40"
                          step="5"
                          value={rulesetDraft.baseOffloadRadius}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              baseOffloadRadius: Math.max(40, Number(e.target.value) || 40),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Safe Zone (px)</span>
                        <input
                          type="number"
                          min="0"
                          step="15"
                          value={rulesetDraft.baseSafeZoneRadius}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              baseSafeZoneRadius: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-emerald-300">Base Regen/s</span>
                        <input
                          type="number"
                          min="0"
                          step="5"
                          value={rulesetDraft.baseShieldRegenPerSec}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              baseShieldRegenPerSec: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Regen Delay (s)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.5"
                          value={rulesetDraft.baseRegenDelaySec}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              baseRegenDelaySec: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className={numCls}
                        />
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-white/[0.06] text-xs font-mono text-slate-300">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rulesetDraft.enableCapitalVictory}
                          onChange={(e) =>
                            setRulesetDraft({ ...rulesetDraft, enableCapitalVictory: e.target.checked })
                          }
                          className="accent-emerald-400 cursor-pointer"
                        />
                        <span>Capital Goal Victory</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rulesetDraft.enableBaseDestructionVictory}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              enableBaseDestructionVictory: e.target.checked,
                            })
                          }
                          className="accent-rose-400 cursor-pointer"
                        />
                        <span>Base Destruction Elim</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rulesetDraft.enableBankruptcyElimination}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              enableBankruptcyElimination: e.target.checked,
                            })
                          }
                          className="accent-amber-400 cursor-pointer"
                        />
                        <span>Bankruptcy Elim</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={rulesetDraft.basePointDefenseEnabled}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              basePointDefenseEnabled: e.target.checked,
                            })
                          }
                          className="accent-cyan-400 cursor-pointer"
                        />
                        <span>Base Point-Defense</span>
                      </label>
                    </div>
                  </section>

                  {/* Rematch Lifecycle & Default Arena Map */}
                  <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300 border-b border-white/[0.07] pb-2">
                      2. Rematch Loop &amp; Lobby Defaults
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[10px]">
                      <div className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-cyan-300">Default Arena Map</span>
                        <GlassSelect
                          value={String(rulesetDraft.defaultArenaMapId || 0)}
                          options={defaultMapOptions}
                          onChange={(val) =>
                            setRulesetDraft({ ...rulesetDraft, defaultArenaMapId: Number(val) })
                          }
                          accent="cyan"
                          size="xs"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-amber-300">Rematch Map Behavior</span>
                        <GlassSelect
                          value={rulesetDraft.rematchMapMode || 'same'}
                          options={REMATCH_MAP_OPTIONS}
                          onChange={(val) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              rematchMapMode: val as SPARematchMapMode,
                            })
                          }
                          accent="amber"
                          size="xs"
                        />
                      </div>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">
                          Rematch Countdown (s)
                        </span>
                        <input
                          type="number"
                          min="0"
                          max="15"
                          value={rulesetDraft.rematchCountdownSec}
                          onChange={(e) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              rematchCountdownSec: Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            })
                          }
                          className={numCls}
                        />
                      </label>

                      <div className="flex flex-col justify-end gap-1.5 text-xs font-mono text-slate-300">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rulesetDraft.allowInstantRematch}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                allowInstantRematch: e.target.checked,
                              })
                            }
                            className="accent-amber-400 cursor-pointer"
                          />
                          <span>Allow Instant Rematch</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={rulesetDraft.reloadConfigOnRematch}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                reloadConfigOnRematch: e.target.checked,
                              })
                            }
                            className="accent-emerald-400 cursor-pointer"
                          />
                          <span>Reload Live DB Config on Rematch</span>
                        </label>
                      </div>
                    </div>
                  </section>

                  {/* Deep Simulation & AI Tuning (JSONB) */}
                  <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between border-b border-white/[0.07] pb-2">
                      <h3 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                        3. Simulation, Support, Cryo &amp; AI Scaling Tuning
                      </h3>
                      <button
                        type="button"
                        onClick={() => patchTuning(defaultSPATuningConfig())}
                        className="text-[10px] font-mono text-slate-400 hover:text-cyan-300 cursor-pointer"
                      >
                        Reset Tuning to Defaults
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-[10px]">
                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-emerald-300">Off-Spec Harv Mult</span>
                        <input
                          type="number"
                          min="0.1"
                          max="2"
                          step="0.05"
                          value={rulesetDraft.tuning.nonSpecialtyHarvestMult}
                          onChange={(e) =>
                            patchTuning({ nonSpecialtyHarvestMult: Number(e.target.value) || 0.65 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Cargo Pickup Rad</span>
                        <input
                          type="number"
                          min="15"
                          max="200"
                          step="2"
                          value={rulesetDraft.tuning.cargoPickupRadius}
                          onChange={(e) =>
                            patchTuning({ cargoPickupRadius: Number(e.target.value) || 52 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Cargo Seek Range</span>
                        <input
                          type="number"
                          min="100"
                          max="4000"
                          step="50"
                          value={rulesetDraft.tuning.cargoSeekRange}
                          onChange={(e) =>
                            patchTuning({ cargoSeekRange: Number(e.target.value) || 950 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Harv Retreat Shld%</span>
                        <input
                          type="number"
                          min="0"
                          max="0.95"
                          step="0.05"
                          value={rulesetDraft.tuning.harvesterRetreatShieldPct}
                          onChange={(e) =>
                            patchTuning({ harvesterRetreatShieldPct: Number(e.target.value) || 0 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-cyan-300">Ship Rally Shld/s</span>
                        <input
                          type="number"
                          min="0"
                          max="200"
                          step="1"
                          value={rulesetDraft.tuning.rallyAuraRegenPerSec}
                          onChange={(e) =>
                            patchTuning({ rallyAuraRegenPerSec: Number(e.target.value) || 0 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-cyan-300">Base Rally Shld/s</span>
                        <input
                          type="number"
                          min="0"
                          max="200"
                          step="1"
                          value={rulesetDraft.tuning.baseRallyRegenPerSec}
                          onChange={(e) =>
                            patchTuning({ baseRallyRegenPerSec: Number(e.target.value) || 0 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-emerald-300">Repair Supply Max</span>
                        <input
                          type="number"
                          min="50"
                          max="5000"
                          step="50"
                          value={rulesetDraft.tuning.repairSupplyMax}
                          onChange={(e) =>
                            patchTuning({ repairSupplyMax: Number(e.target.value) || 600 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-sky-300">Cryo Cloud Dmg×</span>
                        <input
                          type="number"
                          min="0.1"
                          max="5"
                          step="0.1"
                          value={rulesetDraft.tuning.cryoDamageMult}
                          onChange={(e) =>
                            patchTuning({ cryoDamageMult: Number(e.target.value) || 1.5 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-sky-300">Cryo vs Base Dmg×</span>
                        <input
                          type="number"
                          min="0"
                          max="2"
                          step="0.05"
                          value={rulesetDraft.tuning.cryoBaseDamageMult}
                          onChange={(e) =>
                            patchTuning({ cryoBaseDamageMult: Number(e.target.value) || 0 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-sky-300">Cryo Min Speed</span>
                        <input
                          type="number"
                          min="0.05"
                          max="0.95"
                          step="0.05"
                          value={rulesetDraft.tuning.cryoMinSpeedFloor}
                          onChange={(e) =>
                            patchTuning({ cryoMinSpeedFloor: Number(e.target.value) || 0.25 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Squad Leash (px)</span>
                        <input
                          type="number"
                          min="60"
                          max="800"
                          step="10"
                          value={rulesetDraft.tuning.squadLeashRadius}
                          onChange={(e) =>
                            patchTuning({ squadLeashRadius: Number(e.target.value) || 210 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-slate-400">Cardinal Base Inset</span>
                        <input
                          type="number"
                          min="80"
                          max="420"
                          step="5"
                          value={rulesetDraft.tuning.cornerBaseMargin}
                          onChange={(e) =>
                            patchTuning({ cornerBaseMargin: Number(e.target.value) || 175 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-amber-300">AI Opening (s)</span>
                        <input
                          type="number"
                          min="0"
                          max="300"
                          step="5"
                          value={rulesetDraft.tuning.openingWindowSec}
                          onChange={(e) =>
                            patchTuning({ openingWindowSec: Math.floor(Number(e.target.value) || 0) })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-amber-300">AI Clinch Hold %</span>
                        <input
                          type="number"
                          min="0.5"
                          max="1"
                          step="0.05"
                          value={rulesetDraft.tuning.capitalClinchHoldPct}
                          onChange={(e) =>
                            patchTuning({ capitalClinchHoldPct: Number(e.target.value) || 0.85 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-amber-300">Recruit Pace×</span>
                        <input
                          type="number"
                          min="0.3"
                          max="3"
                          step="0.05"
                          value={rulesetDraft.tuning.recruitIntervalMult}
                          onChange={(e) =>
                            patchTuning({ recruitIntervalMult: Number(e.target.value) || 1.35 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-amber-300">Tactician Pace×</span>
                        <input
                          type="number"
                          min="0.3"
                          max="3"
                          step="0.05"
                          value={rulesetDraft.tuning.tacticianIntervalMult}
                          onChange={(e) =>
                            patchTuning({ tacticianIntervalMult: Number(e.target.value) || 1.0 })
                          }
                          className={numCls}
                        />
                      </label>

                      <label className="flex flex-col gap-1">
                        <span className="font-mono uppercase text-amber-300">Corsair Pace×</span>
                        <input
                          type="number"
                          min="0.3"
                          max="3"
                          step="0.05"
                          value={rulesetDraft.tuning.corsairIntervalMult}
                          onChange={(e) =>
                            patchTuning({ corsairIntervalMult: Number(e.target.value) || 0.72 })
                          }
                          className={numCls}
                        />
                      </label>
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 2: RESOURCES (ALL COLUMNS + ALLOWED ARCHETYPES) */}
              {activeTab === 'resources' && (
                <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-white/[0.07] pb-2">
                    <h3 className="font-display text-sm font-bold uppercase tracking-wider text-sky-300">
                      5-Tier Dollar Resource Hierarchy ({resourcesSorted.length})
                    </h3>
                    <div className="text-xs font-mono">
                      {resErr && <span className="text-rose-300">{resErr}</span>}
                      {!resErr && resMsg && <span className="text-emerald-300">{resMsg}</span>}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    {resourcesSorted.map((r) => {
                      const draft = getResDraft(r);
                      const isDirty = Boolean(resDrafts[r.resourceKey]);
                      const isBusy = busyResKey === r.resourceKey;

                      return (
                        <div
                          key={r.resourceKey}
                          className="rounded-xl bg-[#040814]/65 border border-white/[0.08] p-3.5 flex flex-col gap-3"
                        >
                          <div className="flex flex-wrap items-end gap-2.5 text-[10px]">
                            <label className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-slate-400">Color</span>
                              <input
                                type="color"
                                value={draft.colorHex || '#38bdf8'}
                                onChange={(e) => patchResDraft(r, { colorHex: e.target.value })}
                                className="w-8 h-7 rounded bg-transparent border border-white/10 cursor-pointer"
                              />
                            </label>

                            <label className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-slate-400">Display Name</span>
                              <input
                                type="text"
                                value={draft.displayName}
                                onChange={(e) => patchResDraft(r, { displayName: e.target.value })}
                                className={`${numCls} w-36 font-sans text-white font-semibold`}
                              />
                            </label>

                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-slate-400">Rarity Tier</span>
                              <GlassSelect
                                value={draft.tier}
                                options={RESOURCE_TIER_OPTIONS}
                                onChange={(val) =>
                                  patchResDraft(r, { tier: val as SPAResource['tier'] })
                                }
                                accent="cyan"
                                size="xs"
                                className="w-28"
                              />
                            </div>

                            <label className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-amber-300">Rank (1–5)</span>
                              <input
                                type="number"
                                min="1"
                                max="5"
                                value={draft.tierRank || 1}
                                onChange={(e) =>
                                  patchResDraft(r, {
                                    tierRank: Math.min(5, Math.max(1, Math.floor(Number(e.target.value) || 1))),
                                  })
                                }
                                className={`${numCls} w-14 text-amber-300 font-bold`}
                              />
                            </label>

                            <label className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-emerald-300">$/Unit</span>
                              <input
                                type="number"
                                min="1"
                                value={draft.dollarValuePerUnit}
                                onChange={(e) =>
                                  patchResDraft(r, {
                                    dollarValuePerUnit: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                                  })
                                }
                                className={`${numCls} w-18 text-emerald-300 font-bold`}
                              />
                            </label>

                            <label className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-slate-400">Yield/s</span>
                              <input
                                type="number"
                                min="1"
                                value={draft.yieldPerSec}
                                onChange={(e) =>
                                  patchResDraft(r, {
                                    yieldPerSec: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                                  })
                                }
                                className={`${numCls} w-16`}
                              />
                            </label>

                            <label className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-cyan-300">Max Cargo ($)</span>
                              <input
                                type="number"
                                min="10"
                                step="10"
                                value={draft.maxCargoValue}
                                onChange={(e) =>
                                  patchResDraft(r, {
                                    maxCargoValue: Math.max(10, Math.floor(Number(e.target.value) || 10)),
                                  })
                                }
                                className={`${numCls} w-20 text-cyan-300 font-bold`}
                              />
                            </label>

                            <label className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-slate-400">Spawn Wt</span>
                              <input
                                type="number"
                                min="1"
                                max="500"
                                value={draft.spawnWeight}
                                onChange={(e) =>
                                  patchResDraft(r, {
                                    spawnWeight: Math.max(1, Math.floor(Number(e.target.value) || 1)),
                                  })
                                }
                                className={`${numCls} w-16`}
                              />
                            </label>

                            <div className="flex flex-col gap-0.5">
                              <span className="font-mono uppercase text-slate-400">Specialty Harvester</span>
                              <GlassSelect
                                value={draft.harvesterUnitClass}
                                options={harvesterOptions}
                                onChange={(val) => patchResDraft(r, { harvesterUnitClass: val })}
                                accent="cyan"
                                size="xs"
                                className="w-36"
                              />
                            </div>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleSaveResource(r)}
                              className={`h-7 px-3.5 rounded-md text-[10px] font-display font-bold uppercase tracking-wider cursor-pointer transition ml-auto ${
                                isDirty
                                  ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                                  : 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-slate-200'
                              }`}
                            >
                              {isBusy ? '...' : isDirty ? 'Save*' : 'Save'}
                            </button>
                          </div>

                          <div className="pt-2 border-t border-white/[0.05] flex flex-wrap items-center gap-1.5">
                            <span className="text-[9px] font-mono uppercase text-slate-500 mr-1">
                              Allowed Celestial Archetypes:
                            </span>
                            {ALL_ENV_TYPES.map((objType) => {
                              const active = (draft.allowedObjectTypes || []).includes(objType);
                              const meta = ENV_OBJECT_TYPE_META[objType];
                              return (
                                <button
                                  key={objType}
                                  type="button"
                                  onClick={() => toggleAllowedObjType(r, objType)}
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono border transition cursor-pointer ${
                                    active
                                      ? 'bg-sky-500/20 border-sky-400/70 text-sky-200'
                                      : 'bg-white/[0.02] border-white/[0.08] text-slate-500 hover:text-slate-300'
                                  }`}
                                >
                                  {meta.short}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* TAB 3: UNITS ROSTER */}
              {activeTab === 'units' && (
                <section className="glass-panel rounded-2xl p-4">
                  <SpacePiratesArenaUnitsEditor
                    units={spaAdminConfig.units}
                    unitTemplates={spaAdminConfig.unitTemplates}
                    onConfigChanged={refreshConfig}
                  />
                </section>
              )}

              {/* TAB 4: PER-MAP FLOATING SPAWN POOLS */}
              {activeTab === 'spawn-pools' && (
                <section className="glass-panel rounded-2xl p-4">
                  <SpacePiratesArenaMapPoolPanel onChanged={() => void refreshConfig()} />
                </section>
              )}

              {/* TAB 5: LORE & AI NAVAL COMMANDERS */}
              {activeTab === 'lore-ai' && (
                <section className="glass-panel rounded-2xl p-4">
                  <SpacePiratesArenaLoreAIEditor
                    units={spaAdminConfig.units}
                    squadCostMultiplier={spaAdminConfig.ruleset.squadCostMultiplier}
                    onChanged={() => void refreshConfig()}
                  />
                </section>
              )}

              {/* TAB 6: STARTER & AI FALLBACK PRESETS */}
              {activeTab === 'presets' && (
                <section className="glass-panel rounded-2xl p-4">
                  <SpacePiratesArenaPresetsEditor
                    presets={spaAdminConfig.aiPresets}
                    units={spaAdminConfig.units}
                    squadCostMultiplier={spaAdminConfig.ruleset.squadCostMultiplier}
                    onConfigChanged={refreshConfig}
                  />
                </section>
              )}
            </>
          )}
        </div>
      </main>

      <SpacePiratesArenaRulesModal
        open={rulesPreviewOpen}
        onClose={() => setRulesPreviewOpen(false)}
        config={previewConfig}
      />
    </div>
  );
};
