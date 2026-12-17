// src/components/admin/SPAAdminDashboard.tsx
// Full-width Space Pirate's Arena Database-Driven Admin Workbench.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Crown,
  Layers,
  Music,
  Orbit,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Shield,
  SlidersHorizontal,
  Square,
  Trash2,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  BUNDLED_BGM_TRACKS,
  getBgmOptionsWithFallback,
} from '../../audio/bgmCatalog';
import { spAudio } from '../../audio/spacePiratesAudio';
import type { AdminConfigTab } from '../../constants/variableDocs';
import { useNavigationGuard, useShellStore, useSubmodeTag } from '../../config/shellStore';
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
import { PlayerSession, isHouseAdminRole } from '../../services/walletService';
import { formatUnitClassName } from '../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  TacticalKeycap,
  TacticalTabBar,
  TelemetryWell,
  type TacticalTabItem,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { MenuSpaceBackdrop } from '../common/MenuSpaceBackdrop';
import { ColorSwatchPicker } from '../common/color/ColorSwatchPicker';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../common/VariableInfoModal';
import { SPAGameModesEditor } from './SPAGameModesEditor';
import { SpacePiratesArenaLoreAIEditor } from './SpacePiratesArenaLoreAIEditor';
import { SpacePiratesArenaMapPoolPanel } from './SpacePiratesArenaMapPoolPanel';
import { SpacePiratesArenaRulesModal } from './SpacePiratesArenaRulesModal';
import { SpacePiratesArenaUnitsEditor } from './SpacePiratesArenaUnitsEditor';

export interface SPAAdminDashboardProps {
  player: PlayerSession;
  backLabel?: string;
  onBackToMenu: () => void;
}

interface SelectOpt {
  value: string;
  label: string;
  dotColor?: string;
}

const TIEBREAKER_OPTIONS: readonly SelectOpt[] = [
  { value: 'highest_capital', label: 'Highest Capital ($)', dotColor: '#34d399' },
  { value: 'highest_base_hp', label: 'Highest Base HP', dotColor: '#38bdf8' },
  { value: 'sudden_death', label: 'Sudden Death', dotColor: '#fb7185' },
];

const REMATCH_MAP_OPTIONS: readonly SelectOpt[] = [
  { value: 'same', label: 'Keep Same Map', dotColor: '#38bdf8' },
  { value: 'rotate_arena', label: 'Rotate Arena Maps', dotColor: '#fbbf24' },
  { value: 'random_arena', label: 'Random Arena Map', dotColor: '#a855f7' },
];

const RESOURCE_TIER_OPTIONS: readonly SelectOpt[] = [
  { value: 'common', label: 'Common', dotColor: '#94a3b8' },
  { value: 'mid', label: 'Mid Tier', dotColor: '#38bdf8' },
  { value: 'rare', label: 'Rare', dotColor: '#ec4899' },
];

const ALL_ENV_TYPES = (Object.keys(ENV_OBJECT_TYPE_META) as EnvObjectType[]).filter(
  (t) => t !== 'command_base'
);

const ADMIN_SUBMODE_LABELS: Record<AdminConfigTab, string> = {
  rulesets: 'Rulesets',
  resources: 'Resources',
  units: 'Units',
  'spawn-pools': 'Spawn Pools',
  'lore-ai': 'Lore & AI',
};

interface ConfigFieldBoxProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  className?: string;
  children: React.ReactNode;
}

const ConfigFieldBox: React.FC<ConfigFieldBoxProps> = ({
  fieldId,
  label,
  labelClassName = 'text-slate-400',
  className,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn('flex flex-col gap-1 p-1 -m-1 transition-all', highlightClass, className)}
    >
      <div className="flex items-center justify-between gap-1">
        <Label className={cn('font-mono text-[10px] uppercase tracking-wide', labelClassName)}>
          {label}
        </Label>
        <ConfigHelpTrigger fieldKey={fieldId} />
      </div>
      {children}
    </div>
  );
};

interface ConfigSwitchRowProps {
  fieldId: string;
  label: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}

const ConfigSwitchRow: React.FC<ConfigSwitchRowProps> = ({
  fieldId,
  label,
  checked,
  onCheckedChange,
}) => {
  const id = useId();
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'inline-flex items-center gap-2 px-2.5 py-1.5 spa-surface-well spa-chamfer-sm spa-snap',
        highlightClass
      )}
    >
      <Switch id={id} size="sm" checked={checked} onCheckedChange={onCheckedChange} />
      <Label htmlFor={id} className="font-mono text-[11px] text-slate-200 cursor-pointer">
        {label}
      </Label>
      <ConfigHelpTrigger fieldKey={fieldId} />
    </div>
  );
};

interface SharpSelectProps {
  value: string;
  options: readonly SelectOpt[];
  onValueChange: (val: string) => void;
  ariaLabel: string;
  triggerClassName?: string;
  align?: 'start' | 'center' | 'end';
}

const SharpSelect: React.FC<SharpSelectProps> = ({
  value,
  options,
  onValueChange,
  ariaLabel,
  triggerClassName,
  align = 'start',
}) => {
  const activeOpt = options.find((o) => o.value === value) || options[0];
  return (
    <Select
      value={value}
      onValueChange={(val) => {
        if (val) onValueChange(val);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={ariaLabel}
        className={cn(
          'h-7 w-full px-2 text-[11px] font-mono spa-surface-well border-[var(--spa-border-dim)] text-[var(--spa-text-primary)] hover:border-[var(--spa-border-cyan)]',
          triggerClassName
        )}
      >
        <span className="flex items-center gap-1.5 min-w-0 truncate">
          {activeOpt?.dotColor && (
            <span
              className="size-1.5 rounded-none shrink-0"
              style={{ backgroundColor: activeOpt.dotColor }}
            />
          )}
          <span className="truncate">{activeOpt?.label ?? value}</span>
        </span>
      </SelectTrigger>
      <SelectContent align={align}>
        {options.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="font-mono text-[11px]">
            {opt.dotColor && (
              <span
                className="size-1.5 rounded-none shrink-0"
                style={{ backgroundColor: opt.dotColor }}
              />
            )}
            <span>{opt.label}</span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
};

export const SPAAdminDashboard: React.FC<SPAAdminDashboardProps> = ({
  player,
  backLabel = 'Command Bridge',
  onBackToMenu,
}) => {
  const [spaAdminConfig, setSpaAdminConfig] = useState<SPAAdminConfigResponse | null>(null);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [activeTab, setActiveTab] = useState<AdminConfigTab>('rulesets');
  const [arenaConfigSubTab, setArenaConfigSubTab] = useState<'rulesets' | 'modes'>('rulesets');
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
  const [previewingBgm, setPreviewingBgm] = useState<'match' | null>(null);
  const previewingBgmRef = useRef<'match' | null>(null);

  // Resource editor state
  const [resDrafts, setResDrafts] = useState<Record<string, SPAResource>>({});
  const [dirtyUnitCount, setDirtyUnitCount] = useState<number>(0);
  const [busyResKey, setBusyResKey] = useState<string | null>(null);
  const [resMsg, setResMsg] = useState<string | null>(null);
  const [resErr, setResErr] = useState<string | null>(null);

  const openSearch = useVariableInfoStore((s) => s.openSearch);
  const { highlightClass: allowedObjHighlightClass } =
    useConfigFieldHighlight('res.allowedObjectTypes');
  const isAdmin = isHouseAdminRole(player.role);

  useSubmodeTag(`Admin · ${ADMIN_SUBMODE_LABELS[activeTab]}`);

  // Bridge shell-mounted VariableInfoModal "Jump to Tab" navigation into this workbench
  useEffect(() => {
    useShellStore.getState().setAdminTabBridge(activeTab, setActiveTab);
    return () => {
      useShellStore.getState().setAdminTabBridge(undefined, null);
    };
  }, [activeTab]);

  // Warn via GlobalNavHeader guard if Ruleset or Resource drafts have unsaved edits
  useNavigationGuard('spa-admin', () => {
    const dirtyAreas: string[] = [];
    if (spaAdminConfig && rulesetDraft) {
      const saved =
        spaAdminConfig.rulesets.find((r) => r.rulesetId === rulesetDraft.rulesetId) ||
        spaAdminConfig.ruleset;
      if (saved) {
        const normalizedSaved: SPARuleset = {
          ...saved,
          bgmTrack: saved.bgmTrack || BGM_TRACK_DEFAULT,
          menuBgmTrack: saved.menuBgmTrack || BGM_TRACK_NONE,
          tuning: { ...defaultSPATuningConfig(), ...(saved.tuning || {}) },
        };
        if (JSON.stringify(rulesetDraft) !== JSON.stringify(normalizedSaved)) {
          dirtyAreas.push(`Ruleset "${rulesetDraft.name}"`);
        }
      }
    }
    const dirtyResCount = Object.keys(resDrafts).length;
    if (dirtyResCount > 0) {
      dirtyAreas.push(`${dirtyResCount} Resource draft${dirtyResCount === 1 ? '' : 's'}`);
    }
    if (dirtyUnitCount > 0) {
      dirtyAreas.push(`${dirtyUnitCount} Unit draft${dirtyUnitCount === 1 ? '' : 's'}`);
    }
    return dirtyAreas.length > 0
      ? `You have unsaved Arena Admin edits (${dirtyAreas.join(', ')}).`
      : null;
  });

  // Ctrl+K / Cmd+K opens the Admin Config Search Engine from any tab
  useHotkeys(
    'mod+k',
    () => {
      openSearch('all');
    },
    {
      enabled: isAdmin,
      preventDefault: true,
      enableOnFormTags: true,
      ignoreEventWhen: (e) => e.repeat,
    }
  );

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
        bgmTrack: found.bgmTrack || BGM_TRACK_DEFAULT,
        menuBgmTrack: found.menuBgmTrack || BGM_TRACK_NONE,
        tuning: { ...defaultSPATuningConfig(), ...(found.tuning || {}) },
      });
    }
  }, [spaAdminConfig, selectedRulesetId]);

  const rulesetOptions = useMemo<SelectOpt[]>(() => {
    return (spaAdminConfig?.rulesets || []).map((r) => ({
      value: String(r.rulesetId),
      label: `${r.name}${r.isActive ? ' ★ Active' : ''}`,
      dotColor: r.isActive ? '#34d399' : '#94a3b8',
    }));
  }, [spaAdminConfig?.rulesets]);

  const defaultMapOptions = useMemo<SelectOpt[]>(() => {
    const opts: SelectOpt[] = [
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

  const stopBgmPreview = useCallback(() => {
    if (previewingBgmRef.current !== null) {
      previewingBgmRef.current = null;
      setPreviewingBgm(null);
      spAudio.stopBGM();
      window.dispatchEvent(new CustomEvent('spa:menu-bgm-sync'));
    }
  }, []);

  const toggleBgmPreview = useCallback(
    (field: 'match', track: string) => {
      const normalized = (track || '').trim() || BGM_TRACK_NONE;
      if (previewingBgmRef.current === field || normalized === BGM_TRACK_NONE) {
        stopBgmPreview();
        return;
      }
      previewingBgmRef.current = field;
      setPreviewingBgm(field);
      spAudio.unlock();
      spAudio.startBGM(normalized);
    },
    [stopBgmPreview]
  );

  useEffect(() => {
    if (activeTab !== 'rulesets') {
      stopBgmPreview();
    }
  }, [activeTab, stopBgmPreview]);

  useEffect(() => {
    return () => {
      stopBgmPreview();
    };
  }, [stopBgmPreview]);

  const matchBgmOptions = useMemo<readonly SelectOpt[]>(
    () => getBgmOptionsWithFallback(rulesetDraft?.bgmTrack, true),
    [rulesetDraft?.bgmTrack]
  );

  const harvesterOptions = useMemo<SelectOpt[]>(() => {
    return Object.values(spaAdminConfig?.units || {})
      .filter((u) => u.isHarvester)
      .map((u) => ({
        value: u.unitClass,
        label: u.displayName || formatUnitClassName(u.unitClass),
        dotColor: '#34d399',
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
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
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
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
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
      <div className="relative h-full w-full bg-[#050811] text-slate-100 flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-rose-300 font-display text-xl font-bold uppercase tracking-wider">
          Admin Access Required
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={onBackToMenu}
          className="bg-white/[0.08] border-white/15 text-xs font-semibold cursor-pointer"
        >
          Return to {backLabel}
        </Button>
      </div>
    );
  }

  const numCls =
    'h-7 px-2 spa-surface-well border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] spa-tabular text-[11px]';

  const tabs: readonly TacticalTabItem<AdminConfigTab>[] = [
    {
      id: 'rulesets',
      label: 'Rulesets & Tuning',
      badge: spaAdminConfig?.rulesets.length,
      icon: <SlidersHorizontal className="size-3.5" />,
      accent: 'amber',
    },
    {
      id: 'resources',
      label: 'Resources',
      badge: resourcesSorted.length,
      icon: <Layers className="size-3.5" />,
      accent: 'amber',
    },
    {
      id: 'units',
      label: 'Units Roster',
      badge: enabledUnitCount,
      icon: <Shield className="size-3.5" />,
      accent: 'amber',
    },
    {
      id: 'spawn-pools',
      label: 'Map Spawn Pools',
      badge: arenaMaps.length,
      icon: <Orbit className="size-3.5" />,
      accent: 'amber',
    },
    {
      id: 'lore-ai',
      label: 'Lore & AI Commanders',
      icon: <Crown className="size-3.5" />,
      accent: 'amber',
    },
  ];

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full bg-transparent text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        <MenuSpaceBackdrop accentTint="amber" />

        {/* Combined Bulkhead Workbench Tab & Action Bar */}
        <div className="relative z-10 shrink-0 px-5 pt-2 spa-surface-bulkhead border-x-0 border-t-0 border-b border-[rgba(255,157,0,0.28)]">
          <div className="max-w-7xl mx-auto flex flex-wrap items-end justify-between gap-3">
            <TacticalTabBar
              items={tabs}
              value={activeTab}
              onChange={setActiveTab}
              size="sm"
              className="border-b-0"
            />

            <div className="flex items-center gap-2 pb-1.5 shrink-0">
              {spaAdminConfig && (
                <TelemetryWell
                  tone="emerald"
                  compact
                  className="hidden xl:inline-flex"
                  contentClassName="h-7 px-2.5 py-0 flex items-center text-[10px] text-[var(--spa-emerald)]"
                >
                  Active: {spaAdminConfig.ruleset.name}
                </TelemetryWell>
              )}

              <Tooltip>
                <TooltipTrigger
                  render={
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="xs"
                      onClick={() => openSearch('all')}
                      className="h-7"
                    />
                  }
                >
                  <Search className="size-3 text-[var(--spa-amber-hot)]" />
                  <span className="hidden sm:inline">Search Config</span>
                  <TacticalKeycap
                    hotkey="Ctrl+K"
                    size="xs"
                    className="hidden md:inline-flex ml-0.5"
                  />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  Search all SPA Admin variables &amp; jump to any field (Ctrl+K)
                </TooltipContent>
              </Tooltip>

              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                disabled={!previewConfig}
                onClick={() => setRulesPreviewOpen(true)}
                className="h-7"
              >
                <BookOpen className="size-3 text-[var(--spa-cyan)]" />
                <span className="hidden sm:inline">Field Manual</span>
              </ChamferButton>

              <ChamferButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={refreshConfig}
                className="h-7 bg-[var(--spa-border-dim)]"
              >
                <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Refresh</span>
              </ChamferButton>
            </div>
          </div>
        </div>

        {/* Main Content: Viewport-locked split workbench for Units, ScrollArea for other tabs */}
        {activeTab === 'units' && spaAdminConfig ? (
          <div className="relative z-10 flex-1 min-h-0 w-full flex flex-col overflow-hidden">
            {error && (
              <div className="shrink-0 mx-4 mt-3">
                <TelemetryWell tone="danger" contentClassName="p-3 text-[#ffb4c2] text-xs">
                  {error}
                </TelemetryWell>
              </div>
            )}
            <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
              <SpacePiratesArenaUnitsEditor
                units={spaAdminConfig.units}
                unitTemplates={spaAdminConfig.unitTemplates}
                resources={spaAdminConfig.resources}
                defaultArenaMapId={spaAdminConfig.ruleset.defaultArenaMapId}
                dialogOpen={rulesPreviewOpen}
                onDirtyCountChange={setDirtyUnitCount}
                onConfigChanged={refreshConfig}
              />
            </div>
          </div>
        ) : (
        <ScrollArea className="relative z-10 flex-1 min-h-0">
          <main className="max-w-7xl mx-auto w-full px-5 py-5 flex flex-col gap-4">
            {error && (
              <TelemetryWell tone="danger" contentClassName="p-3 text-[#ffb4c2] text-xs">
                {error}
              </TelemetryWell>
            )}

            {!spaAdminConfig ? (
              <div className="py-16 text-center text-xs font-mono text-slate-400">
                {loading
                  ? "Loading Space Pirate's Arena database configuration..."
                  : 'No configuration loaded.'}
              </div>
            ) : (
              <>
                {/* TAB 1: RULESETS, GAME MODES & SIMULATION TUNING */}
                {activeTab === 'rulesets' && rulesetDraft && (
                  <div className="flex flex-col gap-4">
                    {/* Sub-Tab Nav: Global Rulesets vs Data-Driven Game Modes */}
                    <div className="flex items-center gap-1.5 border-b border-white/[0.08] pb-2">
                      <button
                        type="button"
                        onClick={() => setArenaConfigSubTab('rulesets')}
                        className={cn(
                          'h-7 px-3 border font-mono text-[10px] font-bold uppercase spa-chamfer-sm cursor-pointer transition-colors',
                          arenaConfigSubTab === 'rulesets'
                            ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                            : 'bg-slate-950/70 border-slate-700/80 text-slate-400 hover:text-slate-200'
                        )}
                      >
                        Global Rulesets
                      </button>
                      <button
                        type="button"
                        onClick={() => setArenaConfigSubTab('modes')}
                        className={cn(
                          'h-7 px-3 border font-mono text-[10px] font-bold uppercase spa-chamfer-sm cursor-pointer transition-colors',
                          arenaConfigSubTab === 'modes'
                            ? 'bg-cyan-500/15 border-cyan-400 text-cyan-100'
                            : 'bg-slate-950/70 border-slate-700/80 text-slate-400 hover:text-slate-200'
                        )}
                      >
                        Game Modes ({spaAdminConfig?.gameModes?.length ?? 0})
                      </button>
                    </div>

                    {arenaConfigSubTab === 'modes' && spaAdminConfig ? (
                      <SPAGameModesEditor
                        gameModes={spaAdminConfig.gameModes ?? []}
                        units={spaAdminConfig.units}
                        onModesChanged={refreshConfig}
                      />
                    ) : (
                    <>
                    {/* Profile Selector & Actions Bar */}
                    <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-wrap items-end gap-3">
                      <ConfigFieldBox
                        fieldId="rulesetId"
                        label="Ruleset Profile"
                        labelClassName="text-amber-300"
                        className="min-w-[240px]"
                      >
                        <SharpSelect
                          value={String(rulesetDraft.rulesetId)}
                          options={rulesetOptions}
                          onValueChange={(val) => {
                            setSelectedRulesetId(Number(val));
                            setRulesetMsg(null);
                            setRulesetErr(null);
                          }}
                          ariaLabel="Ruleset Profile"
                          triggerClassName="h-8 border-amber-400/40 text-amber-100"
                        />
                      </ConfigFieldBox>

                      <ConfigFieldBox
                        fieldId="name"
                        label="Profile Name"
                        className="flex-1 min-w-[200px]"
                      >
                        <Input
                          type="text"
                          maxLength={96}
                          value={rulesetDraft.name}
                          onChange={(e) =>
                            setRulesetDraft({ ...rulesetDraft, name: e.target.value })
                          }
                          aria-label="Profile Name"
                          className="h-8 px-2.5 bg-[#040814]/95 border-white/12 text-white text-xs font-semibold"
                        />
                      </ConfigFieldBox>

                      <div
                        data-config-field="isActive"
                        className="flex flex-wrap items-center gap-2"
                      >
                        {!rulesetDraft.isActive ? (
                          <Button
                            type="button"
                            size="default"
                            disabled={savingRuleset}
                            onClick={handleActivateRuleset}
                            className="bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                          >
                            <Check className="size-3.5" />
                            <span>Set Active</span>
                          </Button>
                        ) : (
                          <Badge
                            variant="outline"
                            className="h-8 px-3 bg-emerald-500/15 border-emerald-400/45 text-emerald-300 text-[10px] font-bold"
                          >
                            <Check className="size-3" />
                            <span>Live Active Profile</span>
                          </Badge>
                        )}

                        <Button
                          type="button"
                          size="default"
                          disabled={savingRuleset}
                          onClick={handleSaveRuleset}
                          className="px-4 bg-cyan-400 hover:bg-cyan-300 text-slate-950 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
                        >
                          <Save className="size-3.5" />
                          <span>{savingRuleset ? 'Saving...' : 'Save Changes'}</span>
                        </Button>

                        {!rulesetDraft.isActive && (
                          <Tooltip>
                            <TooltipTrigger
                              render={
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="icon"
                                  disabled={savingRuleset}
                                  onClick={handleDeleteRuleset}
                                  aria-label="Delete Inactive Profile"
                                  className="border border-rose-400/40 bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 cursor-pointer"
                                />
                              }
                            >
                              <Trash2 className="size-3.5" />
                            </TooltipTrigger>
                            <TooltipContent side="top" className="font-mono text-[10px]">
                              Delete Inactive Profile
                            </TooltipContent>
                          </Tooltip>
                        )}
                      </div>

                      {/* Clone to New Profile */}
                      <div className="w-full pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Input
                            type="text"
                            value={cloneName}
                            onChange={(e) => setCloneName(e.target.value)}
                            placeholder="New profile name (e.g. Blitz Mode)..."
                            aria-label="Clone Profile Name"
                            className="h-7 px-2.5 bg-[#040814]/95 border-white/12 text-xs text-slate-200 w-64"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={savingRuleset}
                            onClick={handleCloneRuleset}
                            className="bg-white/[0.06] hover:bg-white/[0.14] border-white/15 font-display text-xs font-bold uppercase tracking-wider text-slate-200 cursor-pointer"
                          >
                            <Plus className="size-3.5" />
                            <span>Clone as New Profile</span>
                          </Button>
                        </div>
                        <div className="text-xs font-mono">
                          {rulesetErr && <span className="text-rose-300">{rulesetErr}</span>}
                          {!rulesetErr && rulesetMsg && (
                            <span className="text-emerald-300">{rulesetMsg}</span>
                          )}
                        </div>
                      </div>
                    </section>

                    {/* 1.1 Core Economy, Victory & Base Rules */}
                    <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
                      <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300 border-b border-white/[0.08] pb-2">
                        1. Economy, Pacing, Victory Conditions &amp; Command Base
                      </h3>

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-[10px]">
                        <ConfigFieldBox
                          fieldId="startingResource"
                          label="Start Capital ($)"
                          labelClassName="text-cyan-300"
                        >
                          <Input
                            type="number"
                            min={50}
                            step={50}
                            value={rulesetDraft.startingResource}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                startingResource: Math.max(
                                  50,
                                  Math.floor(Number(e.target.value) || 50)
                                ),
                              })
                            }
                            className={cn(numCls, 'text-cyan-300 font-bold')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="maxResourceMeter"
                          label="Victory Goal ($)"
                          labelClassName="text-emerald-300"
                        >
                          <Input
                            type="number"
                            min={500}
                            step={100}
                            value={rulesetDraft.maxResourceMeter}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                maxResourceMeter: Math.max(
                                  100,
                                  Math.floor(Number(e.target.value) || 500)
                                ),
                              })
                            }
                            className={cn(numCls, 'text-emerald-300 font-bold')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="passiveCapitalPerSec"
                          label="Passive $/sec"
                          labelClassName="text-emerald-300"
                        >
                          <Input
                            type="number"
                            min={0}
                            step={1}
                            value={rulesetDraft.passiveCapitalPerSec}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                passiveCapitalPerSec: Math.max(
                                  0,
                                  Math.floor(Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="maxActiveUnitsPerSeat"
                          label="Max Ships / Seat"
                          labelClassName="text-amber-300"
                        >
                          <Input
                            type="number"
                            min={1}
                            max={120}
                            value={rulesetDraft.maxActiveUnitsPerSeat}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                maxActiveUnitsPerSeat: Math.max(
                                  1,
                                  Math.floor(Number(e.target.value) || 1)
                                ),
                              })
                            }
                            className={cn(numCls, 'text-amber-300 font-bold')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="squadCostMultiplier" label="Squad Cost Mult">
                          <Input
                            type="number"
                            min={0.25}
                            max={3}
                            step={0.05}
                            value={rulesetDraft.squadCostMultiplier}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                squadCostMultiplier: Math.max(0.25, Number(e.target.value) || 1),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="battalionCostMultiplier" label="Battalion Mult">
                          <Input
                            type="number"
                            min={0.25}
                            max={3}
                            step={0.05}
                            value={rulesetDraft.battalionCostMultiplier}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                battalionCostMultiplier: Math.max(
                                  0.25,
                                  Number(e.target.value) || 1
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="deployCooldownTicks" label="Deploy CD (ticks)">
                          <Input
                            type="number"
                            min={0}
                            max={120}
                            value={rulesetDraft.deployCooldownTicks}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                deployCooldownTicks: Math.max(
                                  0,
                                  Math.floor(Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="countdownSec" label="Start Countdown (s)">
                          <Input
                            type="number"
                            min={0}
                            max={30}
                            value={rulesetDraft.countdownSec}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                countdownSec: Math.max(
                                  0,
                                  Math.floor(Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="matchTimeLimitSec"
                          label="Time Limit (s, 0=∞)"
                          labelClassName="text-amber-300"
                        >
                          <Input
                            type="number"
                            min={0}
                            step={30}
                            value={rulesetDraft.matchTimeLimitSec}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                matchTimeLimitSec: Math.max(
                                  0,
                                  Math.floor(Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="tiebreakerMode" label="Tiebreaker">
                          <SharpSelect
                            value={rulesetDraft.tiebreakerMode || 'highest_capital'}
                            options={TIEBREAKER_OPTIONS}
                            onValueChange={(val) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                tiebreakerMode: val as SPATiebreakerMode,
                              })
                            }
                            ariaLabel="Tiebreaker Mode"
                            triggerClassName="border-amber-400/35 text-amber-100"
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="minPlayersToStart" label="Min Players">
                          <Input
                            type="number"
                            min={1}
                            max={4}
                            value={rulesetDraft.minPlayersToStart}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                minPlayersToStart: Math.min(
                                  4,
                                  Math.max(1, Math.floor(Number(e.target.value) || 2))
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="targetClusterCount" label="Fallback Clusters">
                          <Input
                            type="number"
                            min={1}
                            max={25}
                            value={rulesetDraft.targetClusterCount}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                targetClusterCount: Math.max(
                                  1,
                                  Math.floor(Number(e.target.value) || 1)
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="cargoDropPct" label="Cargo Drop % (0–1)">
                          <Input
                            type="number"
                            min={0}
                            max={1}
                            step={0.05}
                            value={rulesetDraft.cargoDropPct}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                cargoDropPct: Math.min(
                                  1,
                                  Math.max(0, Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="cargoDropTtlSec" label="Cargo TTL (s)">
                          <Input
                            type="number"
                            min={5}
                            step={5}
                            value={rulesetDraft.cargoDropTtlSec}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                cargoDropTtlSec: Math.max(5, Number(e.target.value) || 5),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="fullCargoOffloadBonusPct" label="Full Load Bonus">
                          <Input
                            type="number"
                            min={0}
                            max={2}
                            step={0.05}
                            value={rulesetDraft.fullCargoOffloadBonusPct}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                fullCargoOffloadBonusPct: Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="baseOffloadRadius" label="Offload Rad (px)">
                          <Input
                            type="number"
                            min={40}
                            step={5}
                            value={rulesetDraft.baseOffloadRadius}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                baseOffloadRadius: Math.max(40, Number(e.target.value) || 40),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="baseSafeZoneRadius" label="Safe Zone (px)">
                          <Input
                            type="number"
                            min={0}
                            step={15}
                            value={rulesetDraft.baseSafeZoneRadius}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                baseSafeZoneRadius: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="baseShieldRegenPerSec"
                          label="Base Regen/s"
                          labelClassName="text-emerald-300"
                        >
                          <Input
                            type="number"
                            min={0}
                            step={5}
                            value={rulesetDraft.baseShieldRegenPerSec}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                baseShieldRegenPerSec: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="baseRegenDelaySec" label="Regen Delay (s)">
                          <Input
                            type="number"
                            min={0}
                            step={0.5}
                            value={rulesetDraft.baseRegenDelaySec}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                baseRegenDelaySec: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-white/[0.06]">
                        <ConfigSwitchRow
                          fieldId="enableCapitalVictory"
                          label="Capital Goal Victory"
                          checked={rulesetDraft.enableCapitalVictory}
                          onCheckedChange={(checked) =>
                            setRulesetDraft({ ...rulesetDraft, enableCapitalVictory: checked })
                          }
                        />
                        <ConfigSwitchRow
                          fieldId="enableBaseDestructionVictory"
                          label="Base Destruction Elim"
                          checked={rulesetDraft.enableBaseDestructionVictory}
                          onCheckedChange={(checked) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              enableBaseDestructionVictory: checked,
                            })
                          }
                        />
                        <ConfigSwitchRow
                          fieldId="enableBankruptcyElimination"
                          label="Bankruptcy Elim"
                          checked={rulesetDraft.enableBankruptcyElimination}
                          onCheckedChange={(checked) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              enableBankruptcyElimination: checked,
                            })
                          }
                        />
                        <ConfigSwitchRow
                          fieldId="basePointDefenseEnabled"
                          label="Base Point-Defense"
                          checked={rulesetDraft.basePointDefenseEnabled}
                          onCheckedChange={(checked) =>
                            setRulesetDraft({
                              ...rulesetDraft,
                              basePointDefenseEnabled: checked,
                            })
                          }
                        />
                      </div>
                    </section>

                    {/* 1.2 Rematch Lifecycle & Default Arena Map */}
                    <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
                      <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300 border-b border-white/[0.08] pb-2">
                        2. Rematch Loop &amp; Lobby Defaults
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[10px]">
                        <ConfigFieldBox
                          fieldId="defaultArenaMapId"
                          label="Default Arena Map"
                          labelClassName="text-cyan-300"
                        >
                          <SharpSelect
                            value={String(rulesetDraft.defaultArenaMapId || 0)}
                            options={defaultMapOptions}
                            onValueChange={(val) =>
                              setRulesetDraft({ ...rulesetDraft, defaultArenaMapId: Number(val) })
                            }
                            ariaLabel="Default Arena Map"
                            triggerClassName="border-cyan-400/35 text-cyan-100"
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="rematchMapMode"
                          label="Rematch Map Behavior"
                          labelClassName="text-amber-300"
                        >
                          <SharpSelect
                            value={rulesetDraft.rematchMapMode || 'same'}
                            options={REMATCH_MAP_OPTIONS}
                            onValueChange={(val) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                rematchMapMode: val as SPARematchMapMode,
                              })
                            }
                            ariaLabel="Rematch Map Behavior"
                            triggerClassName="border-amber-400/35 text-amber-100"
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="rematchCountdownSec"
                          label="Rematch Countdown (s)"
                        >
                          <Input
                            type="number"
                            min={0}
                            max={15}
                            value={rulesetDraft.rematchCountdownSec}
                            onChange={(e) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                rematchCountdownSec: Math.max(
                                  0,
                                  Math.floor(Number(e.target.value) || 0)
                                ),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <div className="flex flex-col justify-end gap-1.5">
                          <ConfigSwitchRow
                            fieldId="allowInstantRematch"
                            label="Allow Instant Rematch"
                            checked={rulesetDraft.allowInstantRematch}
                            onCheckedChange={(checked) =>
                              setRulesetDraft({ ...rulesetDraft, allowInstantRematch: checked })
                            }
                          />
                          <ConfigSwitchRow
                            fieldId="reloadConfigOnRematch"
                            label="Reload Live DB on Rematch"
                            checked={rulesetDraft.reloadConfigOnRematch}
                            onCheckedChange={(checked) =>
                              setRulesetDraft({
                                ...rulesetDraft,
                                reloadConfigOnRematch: checked,
                              })
                            }
                          />
                        </div>
                      </div>

                      <div className="pt-3 border-t border-white/[0.06] flex flex-col gap-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                          <span className="inline-flex items-center gap-1.5 uppercase tracking-wider text-emerald-300 font-semibold">
                            <Music className="size-3" />
                            <span>Background Music (BGM)</span>
                          </span>
                          <span className="text-slate-400">
                            {BUNDLED_BGM_TRACKS.length} MP3 file
                            {BUNDLED_BGM_TRACKS.length === 1 ? '' : 's'} bundled from{' '}
                            <code className="text-slate-300">src/audio/mp3_output</code>
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[10px]">
                          <ConfigFieldBox
                            fieldId="bgmTrack"
                            label="Default Arena Match BGM"
                            labelClassName="text-cyan-300"
                            className="sm:col-span-2 lg:col-span-2"
                          >
                            <div className="flex items-center gap-1.5">
                              <div className="flex-1 min-w-0">
                                <SharpSelect
                                  value={rulesetDraft.bgmTrack || BGM_TRACK_DEFAULT}
                                  options={matchBgmOptions}
                                  onValueChange={(val) => {
                                    setRulesetDraft({ ...rulesetDraft, bgmTrack: val });
                                    setRulesetMsg(null);
                                    if (previewingBgmRef.current === 'match') {
                                      if (val === BGM_TRACK_NONE) {
                                        stopBgmPreview();
                                      } else {
                                        spAudio.startBGM(val);
                                      }
                                    }
                                  }}
                                  ariaLabel="Default Arena Match BGM"
                                  triggerClassName="border-cyan-400/35 text-cyan-100"
                                />
                              </div>
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="icon"
                                      disabled={
                                        (rulesetDraft.bgmTrack || BGM_TRACK_DEFAULT) ===
                                          BGM_TRACK_NONE && previewingBgm !== 'match'
                                      }
                                      onClick={() =>
                                        toggleBgmPreview(
                                          'match',
                                          rulesetDraft.bgmTrack || BGM_TRACK_DEFAULT
                                        )
                                      }
                                      aria-label={
                                        previewingBgm === 'match'
                                          ? 'Stop Match BGM Preview'
                                          : 'Preview Match BGM'
                                      }
                                      className={cn(
                                        'h-7 w-7 shrink-0 cursor-pointer',
                                        previewingBgm === 'match'
                                          ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30'
                                          : 'spa-surface-well border-[var(--spa-border-dim)] text-slate-200 hover:border-cyan-400/60'
                                      )}
                                    />
                                  }
                                >
                                  {previewingBgm === 'match' ? (
                                    <Square className="size-3 fill-current" />
                                  ) : (
                                    <Play className="size-3 fill-current" />
                                  )}
                                </TooltipTrigger>
                                <TooltipContent side="top" className="font-mono text-[10px]">
                                  {previewingBgm === 'match' ? 'Stop Preview' : 'Preview Track'}
                                </TooltipContent>
                              </Tooltip>
                            </div>
                          </ConfigFieldBox>
                        </div>
                      </div>
                    </section>

                    {/* 1.3 Deep Simulation & AI Tuning (JSONB) */}
                    <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
                      <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                        <h3 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300">
                          3. Simulation, Support, Cryo &amp; AI Scaling Tuning
                        </h3>
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          onClick={() => patchTuning(defaultSPATuningConfig())}
                          className="text-[10px] font-mono text-slate-400 hover:text-cyan-300 cursor-pointer"
                        >
                          <RotateCcw className="size-3" />
                          <span>Reset Tuning to Defaults</span>
                        </Button>
                      </div>

                      <p className="text-[10px] font-mono text-emerald-300/80 bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1.5 rounded">
                        Global Harvester Rules (locked): harvesters strictly mine their assigned
                        resource class only, fill to 100% cargo capacity before detaching from a
                        node, and receive active right-of-way from friendly ships while returning.
                      </p>

                      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3 text-[10px]">
                        <ConfigFieldBox fieldId="cargoPickupRadius" label="Cargo Pickup Rad">
                          <Input
                            type="number"
                            min={15}
                            max={200}
                            step={2}
                            value={rulesetDraft.tuning.cargoPickupRadius}
                            onChange={(e) =>
                              patchTuning({ cargoPickupRadius: Number(e.target.value) || 52 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="cargoSeekRange" label="Cargo Seek Range">
                          <Input
                            type="number"
                            min={100}
                            max={4000}
                            step={50}
                            value={rulesetDraft.tuning.cargoSeekRange}
                            onChange={(e) =>
                              patchTuning({ cargoSeekRange: Number(e.target.value) || 950 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="rallyAuraRegenPerSec"
                          label="Ship Rally Shld/s"
                          labelClassName="text-cyan-300"
                        >
                          <Input
                            type="number"
                            min={0}
                            max={200}
                            step={1}
                            value={rulesetDraft.tuning.rallyAuraRegenPerSec}
                            onChange={(e) =>
                              patchTuning({ rallyAuraRegenPerSec: Number(e.target.value) || 0 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="baseRallyRegenPerSec"
                          label="Base Rally Shld/s"
                          labelClassName="text-cyan-300"
                        >
                          <Input
                            type="number"
                            min={0}
                            max={200}
                            step={1}
                            value={rulesetDraft.tuning.baseRallyRegenPerSec}
                            onChange={(e) =>
                              patchTuning({ baseRallyRegenPerSec: Number(e.target.value) || 0 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="repairSupplyMax"
                          label="Repair Supply Max"
                          labelClassName="text-emerald-300"
                        >
                          <Input
                            type="number"
                            min={50}
                            max={5000}
                            step={50}
                            value={rulesetDraft.tuning.repairSupplyMax}
                            onChange={(e) =>
                              patchTuning({ repairSupplyMax: Number(e.target.value) || 600 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="healingRebindRange"
                          label="Heal Rebind (px)"
                          labelClassName="text-emerald-300"
                        >
                          <Input
                            type="number"
                            min={100}
                            max={3000}
                            step={50}
                            value={rulesetDraft.tuning.healingRebindRange ?? 650}
                            onChange={(e) =>
                              patchTuning({ healingRebindRange: Number(e.target.value) || 650 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cryoDamageMult"
                          label="Cryo Cloud Dmg×"
                          labelClassName="text-sky-300"
                        >
                          <Input
                            type="number"
                            min={0.1}
                            max={5}
                            step={0.1}
                            value={rulesetDraft.tuning.cryoDamageMult}
                            onChange={(e) =>
                              patchTuning({ cryoDamageMult: Number(e.target.value) || 1.5 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cryoBaseDamageMult"
                          label="Cryo vs Base Dmg×"
                          labelClassName="text-sky-300"
                        >
                          <Input
                            type="number"
                            min={0}
                            max={2}
                            step={0.05}
                            value={rulesetDraft.tuning.cryoBaseDamageMult}
                            onChange={(e) =>
                              patchTuning({ cryoBaseDamageMult: Number(e.target.value) || 0 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cryoMinSpeedFloor"
                          label="Cryo Min Speed"
                          labelClassName="text-sky-300"
                        >
                          <Input
                            type="number"
                            min={0.05}
                            max={0.95}
                            step={0.05}
                            value={rulesetDraft.tuning.cryoMinSpeedFloor}
                            onChange={(e) =>
                              patchTuning({ cryoMinSpeedFloor: Number(e.target.value) || 0.25 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="squadLeashRadius" label="Squad Leash (px)">
                          <Input
                            type="number"
                            min={60}
                            max={800}
                            step={10}
                            value={rulesetDraft.tuning.squadLeashRadius}
                            onChange={(e) =>
                              patchTuning({ squadLeashRadius: Number(e.target.value) || 210 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox fieldId="cornerBaseMargin" label="Base Anchor Inset">
                          <Input
                            type="number"
                            min={80}
                            max={420}
                            step={5}
                            value={rulesetDraft.tuning.cornerBaseMargin}
                            onChange={(e) =>
                              patchTuning({ cornerBaseMargin: Number(e.target.value) || 175 })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="openingWindowSec"
                          label="AI Opening (s)"
                          labelClassName="text-amber-300"
                        >
                          <Input
                            type="number"
                            min={0}
                            max={300}
                            step={5}
                            value={rulesetDraft.tuning.openingWindowSec}
                            onChange={(e) =>
                              patchTuning({
                                openingWindowSec: Math.floor(Number(e.target.value) || 0),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="multiplayerReadyTimerSec"
                          label="MP Ready Timer (s)"
                          labelClassName="text-cyan-300"
                        >
                          <Input
                            type="number"
                            min={5}
                            max={300}
                            step={5}
                            value={rulesetDraft.tuning.multiplayerReadyTimerSec ?? 45}
                            onChange={(e) =>
                              patchTuning({
                                multiplayerReadyTimerSec: Math.floor(Number(e.target.value) || 45),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="baseRaidDamagePerDrop"
                          label="Base Raid Dmg/Drop"
                          labelClassName="text-emerald-300"
                        >
                          <Input
                            type="number"
                            min={100}
                            max={50000}
                            step={100}
                            value={rulesetDraft.tuning.baseRaidDamagePerDrop ?? 1500}
                            onChange={(e) =>
                              patchTuning({
                                baseRaidDamagePerDrop: Number(e.target.value) || 1500,
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="baseRaidCargoValue"
                          label="Base Raid Cargo $"
                          labelClassName="text-emerald-300"
                        >
                          <Input
                            type="number"
                            min={10}
                            max={50000}
                            step={25}
                            value={rulesetDraft.tuning.baseRaidCargoValue ?? 250}
                            onChange={(e) =>
                              patchTuning({
                                baseRaidCargoValue: Math.floor(Number(e.target.value) || 250),
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cargoBoxColorHex"
                          label="Cargo Box Color"
                          labelClassName="text-emerald-300"
                        >
                          <div className="flex items-center gap-1.5">
                            <input
                              type="color"
                              aria-label="Cargo Box Color Picker"
                              value={
                                /^#[0-9a-fA-F]{6}$/.test(rulesetDraft.tuning.cargoBoxColorHex ?? '')
                                  ? rulesetDraft.tuning.cargoBoxColorHex
                                  : '#22c55e'
                              }
                              onChange={(e) => patchTuning({ cargoBoxColorHex: e.target.value })}
                              className="h-7 w-8 shrink-0 cursor-pointer border border-slate-700 bg-transparent p-0"
                            />
                            <Input
                              type="text"
                              maxLength={7}
                              value={rulesetDraft.tuning.cargoBoxColorHex ?? '#22c55e'}
                              onChange={(e) => patchTuning({ cargoBoxColorHex: e.target.value })}
                              className={numCls}
                            />
                          </div>
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="capitalClinchHoldPct"
                          label="AI Clinch Hold %"
                          labelClassName="text-amber-300"
                        >
                          <Input
                            type="number"
                            min={0.5}
                            max={1}
                            step={0.05}
                            value={rulesetDraft.tuning.capitalClinchHoldPct}
                            onChange={(e) =>
                              patchTuning({
                                capitalClinchHoldPct: Number(e.target.value) || 0.85,
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="recruitIntervalMult"
                          label="Recruit Pace×"
                          labelClassName="text-amber-300"
                        >
                          <Input
                            type="number"
                            min={0.3}
                            max={3}
                            step={0.05}
                            value={rulesetDraft.tuning.recruitIntervalMult}
                            onChange={(e) =>
                              patchTuning({
                                recruitIntervalMult: Number(e.target.value) || 1.35,
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="tacticianIntervalMult"
                          label="Tactician Pace×"
                          labelClassName="text-amber-300"
                        >
                          <Input
                            type="number"
                            min={0.3}
                            max={3}
                            step={0.05}
                            value={rulesetDraft.tuning.tacticianIntervalMult}
                            onChange={(e) =>
                              patchTuning({
                                tacticianIntervalMult: Number(e.target.value) || 1.0,
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="corsairIntervalMult"
                          label="Corsair Pace×"
                          labelClassName="text-amber-300"
                        >
                          <Input
                            type="number"
                            min={0.3}
                            max={3}
                            step={0.05}
                            value={rulesetDraft.tuning.corsairIntervalMult}
                            onChange={(e) =>
                              patchTuning({
                                corsairIntervalMult: Number(e.target.value) || 0.72,
                              })
                            }
                            className={numCls}
                          />
                        </ConfigFieldBox>
                      </div>
                    </section>
                    </>
                    )}
                  </div>
                )}

                {/* TAB 2: RESOURCES (ALL COLUMNS + ALLOWED ARCHETYPES) */}
                {activeTab === 'resources' && (
                  <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
                    <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                      <h3 className="font-display text-sm font-bold uppercase tracking-wider text-sky-300">
                        5-Tier Dollar Resource Hierarchy ({resourcesSorted.length})
                      </h3>
                      <div className="text-xs font-mono">
                        {resErr && <span className="text-rose-300">{resErr}</span>}
                        {!resErr && resMsg && <span className="text-emerald-300">{resMsg}</span>}
                      </div>
                    </div>

                    <div className="flex flex-col gap-3">
                      {resourcesSorted.map((r, rowIdx) => {
                        const draft = getResDraft(r);
                        const isDirty = Boolean(resDrafts[r.resourceKey]);
                        const isBusy = busyResKey === r.resourceKey;

                        return (
                          <div
                            key={r.resourceKey}
                            className="rounded-none bg-[#040814]/88 border border-white/[0.1] p-3.5 flex flex-col gap-3"
                          >
                            <div className="flex flex-wrap items-end gap-2.5 text-[10px]">
                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.colorHex' : ''}
                                label="Color"
                              >
                                <ColorSwatchPicker
                                  value={draft.colorHex || '#38bdf8'}
                                  onChange={(hex) => patchResDraft(r, { colorHex: hex })}
                                  title={`${draft.displayName} Color`}
                                  ariaLabel={`${draft.displayName} Color`}
                                  showHexLabel
                                  onReset={
                                    (draft.colorHex || '#38bdf8').toLowerCase() !==
                                    (r.colorHex || '#38bdf8').toLowerCase()
                                      ? () =>
                                          patchResDraft(r, {
                                            colorHex: r.colorHex || '#38bdf8',
                                          })
                                      : undefined
                                  }
                                  resetLabel="Revert Saved"
                                />
                              </ConfigFieldBox>

                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.displayName' : ''}
                                label="Display Name"
                              >
                                <Input
                                  type="text"
                                  value={draft.displayName}
                                  onChange={(e) =>
                                    patchResDraft(r, { displayName: e.target.value })
                                  }
                                  className={cn(numCls, 'w-36 font-sans text-white font-semibold')}
                                />
                              </ConfigFieldBox>

                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.tier' : ''}
                                label="Rarity Tier"
                                className="w-28"
                              >
                                <SharpSelect
                                  value={draft.tier}
                                  options={RESOURCE_TIER_OPTIONS}
                                  onValueChange={(val) =>
                                    patchResDraft(r, { tier: val as SPAResource['tier'] })
                                  }
                                  ariaLabel={`${draft.displayName} Rarity Tier`}
                                  triggerClassName="border-cyan-400/35 text-cyan-100"
                                />
                              </ConfigFieldBox>

                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.tierRank' : ''}
                                label="Rank (1–5)"
                                labelClassName="text-amber-300"
                              >
                                <Input
                                  type="number"
                                  min={1}
                                  max={5}
                                  value={draft.tierRank || 1}
                                  onChange={(e) =>
                                    patchResDraft(r, {
                                      tierRank: Math.min(
                                        5,
                                        Math.max(1, Math.floor(Number(e.target.value) || 1))
                                      ),
                                    })
                                  }
                                  className={cn(numCls, 'w-14 text-amber-300 font-bold')}
                                />
                              </ConfigFieldBox>

                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.dollarValuePerUnit' : ''}
                                label="$/Unit"
                                labelClassName="text-emerald-300"
                              >
                                <Input
                                  type="number"
                                  min={1}
                                  value={draft.dollarValuePerUnit}
                                  onChange={(e) =>
                                    patchResDraft(r, {
                                      dollarValuePerUnit: Math.max(
                                        1,
                                        Math.floor(Number(e.target.value) || 1)
                                      ),
                                    })
                                  }
                                  className={cn(numCls, 'w-18 text-emerald-300 font-bold')}
                                />
                              </ConfigFieldBox>

                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.yieldPerSec' : ''}
                                label="Yield/s"
                              >
                                <Input
                                  type="number"
                                  min={1}
                                  value={draft.yieldPerSec}
                                  onChange={(e) =>
                                    patchResDraft(r, {
                                      yieldPerSec: Math.max(
                                        1,
                                        Math.floor(Number(e.target.value) || 1)
                                      ),
                                    })
                                  }
                                  className={cn(numCls, 'w-16')}
                                />
                              </ConfigFieldBox>

                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.maxCargoValue' : ''}
                                label="Max Cargo ($)"
                                labelClassName="text-cyan-300"
                              >
                                <Input
                                  type="number"
                                  min={10}
                                  step={10}
                                  value={draft.maxCargoValue}
                                  onChange={(e) =>
                                    patchResDraft(r, {
                                      maxCargoValue: Math.max(
                                        10,
                                        Math.floor(Number(e.target.value) || 10)
                                      ),
                                    })
                                  }
                                  className={cn(numCls, 'w-20 text-cyan-300 font-bold')}
                                />
                              </ConfigFieldBox>

                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.spawnWeight' : ''}
                                label="Spawn Wt"
                              >
                                <Input
                                  type="number"
                                  min={1}
                                  max={500}
                                  value={draft.spawnWeight}
                                  onChange={(e) =>
                                    patchResDraft(r, {
                                      spawnWeight: Math.max(
                                        1,
                                        Math.floor(Number(e.target.value) || 1)
                                      ),
                                    })
                                  }
                                  className={cn(numCls, 'w-16')}
                                />
                              </ConfigFieldBox>

                              <ConfigFieldBox
                                fieldId={rowIdx === 0 ? 'res.harvesterUnitClass' : ''}
                                label="Required Harvester"
                                className="w-40"
                              >
                                <SharpSelect
                                  value={draft.harvesterUnitClass}
                                  options={harvesterOptions}
                                  onValueChange={(val) =>
                                    patchResDraft(r, { harvesterUnitClass: val })
                                  }
                                  ariaLabel={`${draft.displayName} Required Harvester`}
                                  triggerClassName="border-cyan-400/35 text-cyan-100"
                                />
                              </ConfigFieldBox>

                              <Button
                                type="button"
                                size="sm"
                                variant={isDirty ? 'default' : 'outline'}
                                disabled={isBusy}
                                onClick={() => handleSaveResource(r)}
                                className={cn(
                                  'h-7 px-3.5 text-[10px] font-display font-bold uppercase tracking-wider cursor-pointer ml-auto',
                                  isDirty
                                    ? 'bg-sky-400 hover:bg-sky-300 text-slate-950'
                                    : 'bg-white/[0.06] hover:bg-white/[0.14] border-white/12 text-slate-200'
                                )}
                              >
                                <Save className="size-3" />
                                <span>{isBusy ? '...' : isDirty ? 'Save*' : 'Save'}</span>
                              </Button>
                            </div>

                            <div
                              data-config-field={
                                rowIdx === 0 ? 'res.allowedObjectTypes' : undefined
                              }
                              className={cn(
                                'pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-1.5 transition-all',
                                rowIdx === 0 && allowedObjHighlightClass && 'p-1.5 -mx-1.5',
                                rowIdx === 0 && allowedObjHighlightClass
                              )}
                            >
                              <span className="inline-flex items-center gap-1 text-[9px] font-mono uppercase text-slate-400 mr-1">
                                <span>Allowed Celestial Archetypes:</span>
                                <ConfigHelpTrigger fieldKey="res.allowedObjectTypes" />
                              </span>
                              {ALL_ENV_TYPES.map((objType) => {
                                const active = (draft.allowedObjectTypes || []).includes(objType);
                                const meta = ENV_OBJECT_TYPE_META[objType];
                                return (
                                  <Button
                                    key={objType}
                                    type="button"
                                    variant="outline"
                                    size="xs"
                                    onClick={() => toggleAllowedObjType(r, objType)}
                                    className={cn(
                                      'h-5 px-2 text-[10px] font-mono cursor-pointer',
                                      active
                                        ? 'bg-sky-500/20 border-sky-400/70 text-sky-200 hover:bg-sky-500/30'
                                        : 'bg-white/[0.02] border-white/[0.09] text-slate-500 hover:text-slate-300'
                                    )}
                                  >
                                    {meta.short}
                                  </Button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* TAB 4: PER-MAP FLOATING SPAWN POOLS */}
                {activeTab === 'spawn-pools' && (
                  <section className="spa-surface-telemetry spa-chamfer-sm p-4">
                    <SpacePiratesArenaMapPoolPanel onChanged={() => void refreshConfig()} />
                  </section>
                )}

                {/* TAB 5: LORE & AI NAVAL COMMANDERS */}
                {activeTab === 'lore-ai' && (
                  <section className="spa-surface-telemetry spa-chamfer-sm p-4">
                    <SpacePiratesArenaLoreAIEditor
                      units={spaAdminConfig.units}
                      squadCostMultiplier={spaAdminConfig.ruleset.squadCostMultiplier}
                    />
                  </section>
                )}
              </>
            )}
          </main>
        </ScrollArea>
        )}

        <SpacePiratesArenaRulesModal
          open={rulesPreviewOpen}
          onClose={() => setRulesPreviewOpen(false)}
          config={previewConfig}
        />
      </div>
    </TooltipProvider>
  );
};
