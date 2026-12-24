// src/components/admin/SPAAdminDashboard.tsx
// Full-width Space Pirate's Arena Database-Driven Admin Workbench.
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  ChevronRight,
  Menu,
  Music,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Square,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  getBgmOptionsWithFallback,
  getRemoteBgmTracks,
  useBgmCatalogVersion,
} from '../../audio/bgmCatalog';
import { spAudio } from '../../audio/spacePiratesAudio';
import type { AdminConfigTab } from '../../constants/variableDocs';
import { useNavigationGuard, useShellStore, useSubmodeTag } from '../../config/shellStore';
import { MapDefinition, fetchMaps } from '../../services/mapService';
import {
  SPAAdminConfigResponse,
  SPARematchMapMode,
  SPARuleset,
  SPATuningConfig,
  adminActivateSPARuleset,
  adminDeleteSPARuleset,
  adminFetchSPAConfig,
  adminUpdateSPARuleset,
  defaultSPATuningConfig,
} from '../../services/spaService';
import { PlayerSession, isHouseAdminRole } from '../../services/walletService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Switch } from '@/components/ui/switch';
import {
  ChamferButton,
  SecondaryWorkbenchBar,
  TacticalKeycap,
  TacticalSelect,
  TelemetryWell,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import type { DeckOpsSuiteId } from '../common/DeckOpsSwitcher';
import {
  ConfigHelpTrigger,
  useConfigFieldHighlight,
  useVariableInfoStore,
} from '../common/VariableInfoModal';
import {
  AdminEngineeringRail,
  AdminNavDrawer,
  type AdminNavRoute,
  getAdminBreadcrumb,
  getAdminSubmodeLabel,
} from './AdminNavDrawer';
import { EngineeringBayBackdrop, EngineeringSuitePills } from './EngineeringSuiteBar';
import { SPAGameModesEditor } from './SPAGameModesEditor';
import { SPAMediaLibraryPanel } from './SPAMediaLibraryPanel';
import { SPAStorefrontAdminPanel } from './SPAStorefrontAdminPanel';
import { SpacePiratesArenaLoreAIEditor } from './SpacePiratesArenaLoreAIEditor';
import { SpacePiratesArenaMapPoolPanel } from './SpacePiratesArenaMapPoolPanel';
import { SpacePiratesArenaResourcesEditor } from './SpacePiratesArenaResourcesEditor';
import { SpacePiratesArenaRulesModal } from './SpacePiratesArenaRulesModal';
import { SpacePiratesArenaUnitsEditor } from './SpacePiratesArenaUnitsEditor';
import { MediaPickerModal } from './campaign/MediaPickerModal';

export interface SPAAdminDashboardProps {
  player: PlayerSession;
  backLabel?: string;
  onBackToMenu: () => void;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

interface SelectOpt {
  value: string;
  label: string;
  dotColor?: string;
}

const REMATCH_MAP_OPTIONS: readonly SelectOpt[] = [
  { value: 'same', label: 'Keep Same Map', dotColor: '#38bdf8' },
  { value: 'rotate_arena', label: 'Rotate Arena Maps', dotColor: '#fbbf24' },
  { value: 'random_arena', label: 'Random Arena Map', dotColor: '#a855f7' },
];

interface ConfigFieldBoxProps {
  fieldId: string;
  label: string;
  labelClassName?: string;
  className?: string;
  dirty?: boolean;
  deltaLabel?: string;
  onUndo?: () => void;
  children: React.ReactNode;
}

const ConfigFieldBox: React.FC<ConfigFieldBoxProps> = ({
  fieldId,
  label,
  labelClassName = 'text-slate-400',
  className,
  dirty,
  deltaLabel,
  onUndo,
  children,
}) => {
  const { highlightClass } = useConfigFieldHighlight(fieldId);
  return (
    <div
      data-config-field={fieldId}
      className={cn(
        'flex flex-col gap-1 p-1 -m-1 transition-all',
        dirty && 'ring-1 ring-amber-400/75 bg-amber-500/[0.06] spa-chamfer-sm',
        highlightClass,
        className
      )}
    >
      <div className="flex items-center justify-between gap-1">
        <Label className={cn('font-mono text-[10px] uppercase tracking-wide', labelClassName)}>
          {label}
        </Label>
        <div className="flex items-center gap-1 shrink-0">
          {dirty && onUndo && (
            <button
              type="button"
              title={deltaLabel ? `Undo (${deltaLabel})` : 'Undo change'}
              onClick={onUndo}
              className="inline-flex items-center gap-0.5 px-1 h-4 bg-amber-500/18 hover:bg-amber-500/32 border border-amber-400/50 text-[8px] font-mono text-amber-200 cursor-pointer spa-tabular"
            >
              {deltaLabel && <span className="max-w-[78px] truncate">{deltaLabel}</span>}
              <RotateCcw className="size-2.5 shrink-0" />
            </button>
          )}
          <ConfigHelpTrigger fieldKey={fieldId} />
        </div>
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

function clampNum(v: number, min: number, max: number | undefined, fallback: number, integer = false): number {
  const n = Number.isFinite(v) ? v : fallback;
  const floored = integer ? Math.floor(n) : n;
  const lo = Math.max(min, floored);
  return max !== undefined ? Math.min(max, lo) : lo;
}

function clampRulesetDraft(d: SPARuleset): SPARuleset {
  const t = d.tuning;
  return {
    ...d,
    squadCostMultiplier: clampNum(d.squadCostMultiplier, 0.25, 3, 1),
    battalionCostMultiplier: clampNum(d.battalionCostMultiplier, 0.25, 3, 1),
    deployCooldownTicks: clampNum(d.deployCooldownTicks, 0, 120, 0, true),
    countdownSec: clampNum(d.countdownSec, 0, 30, 0, true),
    targetClusterCount: clampNum(d.targetClusterCount, 1, 25, 1, true),
    cargoDropPct: clampNum(d.cargoDropPct, 0, 1, 0),
    cargoDropTtlSec: clampNum(d.cargoDropTtlSec, 5, undefined, 5),
    fullCargoOffloadBonusPct: clampNum(d.fullCargoOffloadBonusPct, 0, 2, 0),
    baseOffloadRadius: clampNum(d.baseOffloadRadius, 40, undefined, 40),
    rematchCountdownSec: clampNum(d.rematchCountdownSec, 0, 15, 0, true),
    tuning: {
      ...t,
      cargoPickupRadius: clampNum(t.cargoPickupRadius, 15, 200, 52),
      cargoSeekRange: clampNum(t.cargoSeekRange, 100, 4000, 950),
      rallyAuraRegenPerSec: clampNum(t.rallyAuraRegenPerSec, 0, 200, 0),
      baseRallyRegenPerSec: clampNum(t.baseRallyRegenPerSec, 0, 200, 0),
      repairSupplyMax: clampNum(t.repairSupplyMax, 50, 5000, 600),
      healingRebindRange: clampNum(t.healingRebindRange ?? 650, 100, 3000, 650),
      cryoDamageMult: clampNum(t.cryoDamageMult, 0.1, 5, 1.5),
      cryoBaseDamageMult: clampNum(t.cryoBaseDamageMult, 0, 2, 0),
      cryoMinSpeedFloor: clampNum(t.cryoMinSpeedFloor, 0.05, 0.95, 0.25),
      squadLeashRadius: clampNum(t.squadLeashRadius, 60, 800, 210),
      cornerBaseMargin: clampNum(t.cornerBaseMargin, 80, 420, 175),
      openingWindowSec: clampNum(t.openingWindowSec, 0, 300, 0, true),
      multiplayerReadyTimerSec: clampNum(t.multiplayerReadyTimerSec ?? 45, 5, 300, 45, true),
      capitalClinchHoldPct: clampNum(t.capitalClinchHoldPct, 0.5, 1, 0.85),
      recruitIntervalMult: clampNum(t.recruitIntervalMult, 0.3, 3, 1.35),
      tacticianIntervalMult: clampNum(t.tacticianIntervalMult, 0.3, 3, 1.0),
      corsairIntervalMult: clampNum(t.corsairIntervalMult, 0.3, 3, 0.72),
    },
  };
}

interface ClampedNumericInputProps {
  value: number;
  min: number;
  max?: number;
  step?: number;
  fallback: number;
  integer?: boolean;
  className?: string;
  onCommit: (next: number) => void;
}

const ClampedNumericInput: React.FC<ClampedNumericInputProps> = ({
  value,
  min,
  max,
  step,
  fallback,
  integer = false,
  className,
  onCommit,
}) => {
  const [text, setText] = useState<string>(String(value));
  const [focused, setFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!focused) {
      setText(String(value));
    }
  }, [value, focused]);

  const commit = (rawStr: string) => {
    const trimmed = rawStr.trim();
    const parsed = trimmed === '' ? NaN : Number(trimmed);
    const next = clampNum(parsed, min, max, fallback, integer);
    setText(String(next));
    onCommit(next);
  };

  return (
    <Input
      type="number"
      min={min}
      max={max}
      step={step}
      value={focused ? text : String(value)}
      onFocus={() => {
        setFocused(true);
        setText(String(value));
      }}
      onChange={(e) => {
        const nextText = e.target.value;
        setText(nextText);
        const trimmed = nextText.trim();
        if (trimmed === '' || trimmed === '-' || trimmed === '.' || trimmed.endsWith('.')) {
          return;
        }
        const parsed = Number(trimmed);
        if (!Number.isFinite(parsed)) return;
        const candidate = integer ? Math.floor(parsed) : parsed;
        if (candidate >= min && (max === undefined || candidate <= max)) {
          onCommit(candidate);
        }
      }}
      onBlur={() => {
        setFocused(false);
        commit(text);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
};

export const SPAAdminDashboard: React.FC<SPAAdminDashboardProps> = ({
  player,
  backLabel = 'Command Bridge',
  onBackToMenu,
  onSelectSuite,
}) => {
  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);
  const [railExpanded, setRailExpanded] = useState<boolean>(false);
  const [spaAdminConfig, setSpaAdminConfig] = useState<SPAAdminConfigResponse | null>(null);
  const [arenaMaps, setArenaMaps] = useState<MapDefinition[]>([]);
  const [navRoute, setNavRoute] = useState<AdminNavRoute>({
    tab: 'rulesets',
    arenaConfigSubTab: 'rulesets',
    loreSubTab: 'commanders',
    pilotSubTab: 'editor',
    mediaCategory: 'music',
  });
  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);
  const [rulesPreviewOpen, setRulesPreviewOpen] = useState<boolean>(false);
  const [bgmPickerOpen, setBgmPickerOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const activeTab = navRoute.tab;
  const arenaConfigSubTab = navRoute.arenaConfigSubTab;

  const updateNavRoute = useCallback((patch: Partial<AdminNavRoute>) => {
    setNavRoute((prev) => ({ ...prev, ...patch }));
  }, []);

  // Ruleset editor state (supports switching & cloning multiple spa_rulesets profiles)
  const [selectedRulesetId, setSelectedRulesetId] = useState<number>(0);
  const [rulesetDraft, setRulesetDraft] = useState<SPARuleset | null>(null);
  const [cloneName, setCloneName] = useState<string>('');
  const [savingRuleset, setSavingRuleset] = useState<boolean>(false);
  const [rulesetMsg, setRulesetMsg] = useState<string | null>(null);
  const [rulesetErr, setRulesetErr] = useState<string | null>(null);
  const [previewingBgm, setPreviewingBgm] = useState<'match' | null>(null);
  const previewingBgmRef = useRef<'match' | null>(null);

  // Resource & Unit dirty counters (for navigation guard)
  const [dirtyResCount, setDirtyResCount] = useState<number>(0);
  const [dirtyUnitCount, setDirtyUnitCount] = useState<number>(0);
  const forceHydrateRulesetRef = useRef<boolean>(false);
  const lastHydratedRulesetRef = useRef<{ rulesetId: number; json: string } | null>(null);

  useEffect(() => {
    if (activeTab !== 'resources') {
      setDirtyResCount(0);
    }
  }, [activeTab]);

  const openSearch = useVariableInfoStore((s) => s.openSearch);
  const isAdmin = isHouseAdminRole(player.role);

  useSubmodeTag(getAdminSubmodeLabel(navRoute));

  // Bridge shell-mounted VariableInfoModal "Jump to Tab" navigation into this workbench
  useEffect(() => {
    const configTab: AdminConfigTab | undefined =
      activeTab === 'media' || activeTab === 'store'
        ? undefined
        : activeTab === 'rulesets' && arenaConfigSubTab === 'modes'
          ? 'game-modes'
          : activeTab;
    useShellStore.getState().setAdminTabBridge(configTab, (next) => {
      setNavRoute((prev) =>
        next === 'game-modes'
          ? { ...prev, tab: 'rulesets', arenaConfigSubTab: 'modes' as const }
          : {
              ...prev,
              tab: next,
              ...(next === 'rulesets' ? { arenaConfigSubTab: 'rulesets' as const } : {}),
            }
      );
    });
    return () => {
      useShellStore.getState().setAdminTabBridge(undefined, null);
    };
  }, [activeTab, arenaConfigSubTab]);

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
      enabled: isAdmin && !rulesPreviewOpen && !bgmPickerOpen && !navDrawerOpen,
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
    if (!found) return;
    const normalized: SPARuleset = {
      ...found,
      bgmTrack: found.bgmTrack || BGM_TRACK_DEFAULT,
      menuBgmTrack: found.menuBgmTrack || BGM_TRACK_NONE,
      tuning: { ...defaultSPATuningConfig(), ...(found.tuning || {}) },
    };
    const nextJson = JSON.stringify(normalized);
    const force = forceHydrateRulesetRef.current;
    forceHydrateRulesetRef.current = false;

    setRulesetDraft((prev) => {
      const prevBaseline = lastHydratedRulesetRef.current;
      const switchingRuleset = !prev || prev.rulesetId !== normalized.rulesetId;
      const isDirty =
        prev !== null &&
        prevBaseline !== null &&
        prevBaseline.rulesetId === prev.rulesetId &&
        JSON.stringify(prev) !== prevBaseline.json;

      if (!force && !switchingRuleset && isDirty) {
        if (prev.isActive !== normalized.isActive) {
          lastHydratedRulesetRef.current = { rulesetId: normalized.rulesetId, json: nextJson };
          return { ...prev, isActive: normalized.isActive };
        }
        return prev;
      }

      lastHydratedRulesetRef.current = { rulesetId: normalized.rulesetId, json: nextJson };
      return normalized;
    });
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
    if (activeTab !== 'rulesets' || arenaConfigSubTab !== 'rulesets') {
      stopBgmPreview();
    }
  }, [activeTab, arenaConfigSubTab, stopBgmPreview]);

  useEffect(() => {
    return () => {
      stopBgmPreview();
    };
  }, [stopBgmPreview]);

  const bgmVersion = useBgmCatalogVersion();
  const matchBgmOptions = useMemo<readonly SelectOpt[]>(
    () => getBgmOptionsWithFallback(rulesetDraft?.bgmTrack, true),
    [rulesetDraft?.bgmTrack, bgmVersion]
  );
  const remoteBgmCount = getRemoteBgmTracks().length;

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

  const savedRuleset = useMemo(
    () =>
      spaAdminConfig?.rulesets.find((r) => r.rulesetId === rulesetDraft?.rulesetId) ?? null,
    [spaAdminConfig, rulesetDraft?.rulesetId]
  );

  const rsDirty = <K extends keyof SPARuleset>(key: K): boolean =>
    Boolean(savedRuleset && rulesetDraft && rulesetDraft[key] !== savedRuleset[key]);

  const tnDirty = <K extends keyof SPATuningConfig>(key: K): boolean =>
    Boolean(
      savedRuleset &&
        rulesetDraft &&
        (rulesetDraft.tuning[key] ?? 0) !== (savedRuleset.tuning[key] ?? 0)
    );

  const fmtRsDelta = (a: number | undefined, b: number | undefined): string => {
    const x = a ?? 0;
    const y = b ?? 0;
    return `${x}→${y}`;
  };

  const handleSaveRuleset = async () => {
    if (!rulesetDraft) return;
    const sanitized = clampRulesetDraft(rulesetDraft);
    setRulesetDraft(sanitized);
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      await adminUpdateSPARuleset(sanitized, false);
      forceHydrateRulesetRef.current = true;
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
    const sanitized = clampRulesetDraft(rulesetDraft);
    const targetName = cloneName.trim() || `${sanitized.name} Copy`;
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      const res = await adminUpdateSPARuleset(
        { ...sanitized, rulesetId: 0, name: targetName, isActive: false },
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

  const rulesetDirty = useMemo(() => {
    if (!rulesetDraft || !spaAdminConfig) return false;
    const src = (spaAdminConfig.rulesets || []).find(
      (r) => r.rulesetId === rulesetDraft.rulesetId
    );
    if (!src) return false;
    return JSON.stringify(rulesetDraft) !== JSON.stringify(src);
  }, [rulesetDraft, spaAdminConfig]);

  useHotkeys(
    'ctrl+s, meta+s',
    (e) => {
      if (
        activeTab === 'rulesets' &&
        arenaConfigSubTab === 'rulesets' &&
        rulesetDraft &&
        rulesetDirty &&
        !savingRuleset &&
        !rulesPreviewOpen &&
        !bgmPickerOpen
      ) {
        e.preventDefault();
        void handleSaveRuleset();
      }
    },
    { enableOnFormTags: true },
    [activeTab, arenaConfigSubTab, rulesetDraft, rulesetDirty, savingRuleset, rulesPreviewOpen, bgmPickerOpen]
  );

  const numCls =
    'h-7 px-2 spa-surface-well border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] spa-tabular text-[11px]';

  const breadcrumbParts = getAdminBreadcrumb(navRoute);

  return (
    <TooltipProvider delay={150}>
      <div className="relative h-full w-full bg-[#05070d] text-[var(--spa-text-primary)] flex flex-col overflow-hidden select-none">
        <EngineeringBayBackdrop />

        {/* Standardized h-10 SecondaryWorkbenchBar */}
        <SecondaryWorkbenchBar
          accent="amber"
          left={
            <>
              <button
                type="button"
                onClick={() => setNavDrawerOpen((v) => !v)}
                aria-label="Open Admin Navigation Menu"
                className="md:hidden size-7 inline-flex items-center justify-center spa-chamfer-sm border border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] cursor-pointer shrink-0"
              >
                <Menu className="size-3.5" />
              </button>

              <EngineeringSuitePills
                player={player}
                activeSuite="spa-admin"
                onSelectSuite={onSelectSuite}
              />

              <div className="hidden lg:block h-4 w-px bg-[var(--spa-border-dim)] shrink-0" />

              <div className="flex items-center gap-1 min-w-0 font-mono text-[11px]">
                {breadcrumbParts.map((part, idx) => (
                  <React.Fragment key={`${part}-${idx}`}>
                    {idx > 0 && (
                      <ChevronRight className="size-3 text-[var(--spa-text-muted)] shrink-0" />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        if (idx === 0) setRailExpanded((v) => !v);
                      }}
                      className={cn(
                        'truncate cursor-pointer spa-snap',
                        idx === breadcrumbParts.length - 1
                          ? 'font-display font-bold uppercase tracking-[0.08em] text-[var(--spa-amber-hot)]'
                          : 'text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)]'
                      )}
                    >
                      {part}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            </>
          }
          right={
            <>
              {spaAdminConfig && (
                <TelemetryWell
                  tone="emerald"
                  compact
                  className="hidden 2xl:inline-flex"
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
                  <span className="hidden sm:inline">Search</span>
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
                <span className="hidden xl:inline">Field Manual</span>
              </ChamferButton>

              <Tooltip>
                <TooltipTrigger
                  render={
                    <ChamferButton
                      type="button"
                      variant={diagnosticsOpen ? 'primary' : 'ghost'}
                      size="xs"
                      onClick={toggleDiagnostics}
                      className="h-7 w-7"
                      aria-label="Toggle Pop-Out Live Diagnostics"
                    />
                  }
                >
                  <Activity className="size-3.5" />
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  {diagnosticsOpen ? 'Hide Live Diagnostics' : 'Pop-Out Live Diagnostics (z-60)'}
                </TooltipContent>
              </Tooltip>

              <ChamferButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={refreshConfig}
                className="h-7 bg-[var(--spa-border-dim)]"
                title="Reload SPA Admin configuration"
              >
                <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
              </ChamferButton>

              {activeTab === 'rulesets' && arenaConfigSubTab === 'rulesets' && rulesetDraft && (
                <ChamferButton
                  type="button"
                  variant={rulesetDirty ? 'primary' : 'telemetry'}
                  size="xs"
                  disabled={savingRuleset || !rulesetDirty}
                  onClick={() => void handleSaveRuleset()}
                  className="h-7"
                >
                  <Save className="size-3" />
                  <span>{savingRuleset ? 'Saving...' : rulesetDirty ? 'Save*' : 'Saved'}</span>
                  <TacticalKeycap hotkey="Ctrl+S" size="xs" className="hidden xl:inline-flex" />
                </ChamferButton>
              )}

              {activeTab === 'units' && dirtyUnitCount > 0 && (
                <Badge
                  variant="outline"
                  className="h-7 rounded-none px-2 font-mono text-[10px] border-[var(--spa-border-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] spa-tabular"
                >
                  {dirtyUnitCount} Dirty
                </Badge>
              )}
            </>
          }
        />

        {/* Mobile Fallback Drawer */}
        <AdminNavDrawer
          open={navDrawerOpen}
          onOpenChange={setNavDrawerOpen}
          route={navRoute}
          onSelectRoute={updateNavRoute}
          activeRulesetName={spaAdminConfig?.ruleset.name}
          onOpenSearch={() => openSearch('all')}
          onOpenFieldManual={() => setRulesPreviewOpen(true)}
          canOpenFieldManual={Boolean(previewConfig)}
        />

        {/* Viewport-Locked Engineering Bay Split: Docked 52px/260px Rail + Active Workspace */}
        <div className="relative z-10 flex-1 min-h-0 w-full flex overflow-hidden">
          <AdminEngineeringRail
            expanded={railExpanded}
            onToggleExpanded={() => setRailExpanded((v) => !v)}
            route={navRoute}
            onSelectRoute={updateNavRoute}
          />

          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
            {/* Main Content: Viewport-locked split workbench for Units, ScrollArea for other tabs */}
            {activeTab === 'units' && spaAdminConfig ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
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
                    dialogOpen={rulesPreviewOpen || navDrawerOpen}
                    onDirtyCountChange={setDirtyUnitCount}
                    onConfigChanged={refreshConfig}
                    onOpenGameModes={() =>
                      updateNavRoute({ tab: 'rulesets', arenaConfigSubTab: 'modes' })
                    }
                  />
                </div>
              </div>
            ) : (
            <ScrollArea className="flex-1 min-h-0">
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
                        <TacticalSelect
                          value={String(rulesetDraft.rulesetId)}
                          options={rulesetOptions.map((o) => ({
                            value: o.value,
                            label: o.label,
                            colorDot: o.dotColor,
                          }))}
                          onValueChange={(val) => {
                            setSelectedRulesetId(Number(val));
                            setRulesetMsg(null);
                            setRulesetErr(null);
                          }}
                          ariaLabel="Ruleset Profile"
                          accent="amber"
                          triggerClassName="h-8 border-amber-400/40 text-amber-100"
                        />
                      </ConfigFieldBox>

                      <ConfigFieldBox
                        fieldId="name"
                        label="Profile Name"
                        className="flex-1 min-w-[200px]"
                        dirty={rsDirty('name')}
                        deltaLabel="MOD"
                        onUndo={
                          savedRuleset
                            ? () => setRulesetDraft((p) => (p ? { ...p, name: savedRuleset.name } : p))
                            : undefined
                        }
                      >
                        <Input
                          type="text"
                          maxLength={96}
                          value={rulesetDraft.name}
                          onChange={(e) =>
                            setRulesetDraft({ ...rulesetDraft, name: e.target.value })
                          }
                          aria-label="Profile Name"
                          className={cn(
                            'h-8 px-2.5 bg-[#040814]/95 border-white/12 text-white text-xs font-semibold',
                            rsDirty('name') && 'border-amber-400/80 text-amber-200'
                          )}
                        />
                      </ConfigFieldBox>

                      <div
                        data-config-field="isActive"
                        className="flex flex-wrap items-center gap-2"
                      >
                        {rulesetDirty && savedRuleset && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={savingRuleset}
                            onClick={() => {
                              setRulesetDraft({
                                ...savedRuleset,
                                tuning: { ...savedRuleset.tuning },
                              });
                              setRulesetMsg(null);
                              setRulesetErr(null);
                            }}
                            className="h-8 px-2.5 border-amber-400/55 bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 font-mono text-[10px] uppercase cursor-pointer"
                          >
                            <RotateCcw className="size-3" />
                            <span>Revert All</span>
                          </Button>
                        )}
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

                    {/* 1.1 Core Deployment, Pacing & Cargo Laws */}
                    <section className="spa-surface-telemetry spa-chamfer-sm p-4 flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                        <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
                          1. Core Deployment, Pacing &amp; Cargo Laws
                        </h3>
                        <button
                          type="button"
                          onClick={() => updateNavRoute({ arenaConfigSubTab: 'modes' })}
                          className="text-[10px] font-mono text-cyan-300/80 hover:text-cyan-200 underline underline-offset-2 cursor-pointer"
                        >
                          Economy, caps, timers, win conditions &amp; base rules live in Game Modes →
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-[10px]">
                        <ConfigFieldBox
                          fieldId="squadCostMultiplier"
                          label="Squad Cost Mult"
                          dirty={rsDirty('squadCostMultiplier')}
                          deltaLabel={fmtRsDelta(savedRuleset?.squadCostMultiplier, rulesetDraft.squadCostMultiplier)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, squadCostMultiplier: savedRuleset.squadCostMultiplier } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={0.25}
                            max={3}
                            step={0.05}
                            fallback={1}
                            value={rulesetDraft.squadCostMultiplier}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, squadCostMultiplier: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('squadCostMultiplier') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="battalionCostMultiplier"
                          label="Battalion Mult"
                          dirty={rsDirty('battalionCostMultiplier')}
                          deltaLabel={fmtRsDelta(savedRuleset?.battalionCostMultiplier, rulesetDraft.battalionCostMultiplier)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, battalionCostMultiplier: savedRuleset.battalionCostMultiplier } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={0.25}
                            max={3}
                            step={0.05}
                            fallback={1}
                            value={rulesetDraft.battalionCostMultiplier}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, battalionCostMultiplier: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('battalionCostMultiplier') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="deployCooldownTicks"
                          label="Deploy CD (ticks)"
                          dirty={rsDirty('deployCooldownTicks')}
                          deltaLabel={fmtRsDelta(savedRuleset?.deployCooldownTicks, rulesetDraft.deployCooldownTicks)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, deployCooldownTicks: savedRuleset.deployCooldownTicks } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={120}
                            fallback={0}
                            integer
                            value={rulesetDraft.deployCooldownTicks}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, deployCooldownTicks: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('deployCooldownTicks') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="countdownSec"
                          label="Start Countdown (s)"
                          dirty={rsDirty('countdownSec')}
                          deltaLabel={fmtRsDelta(savedRuleset?.countdownSec, rulesetDraft.countdownSec)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, countdownSec: savedRuleset.countdownSec } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={30}
                            fallback={0}
                            integer
                            value={rulesetDraft.countdownSec}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, countdownSec: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('countdownSec') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="targetClusterCount"
                          label="Fallback Clusters"
                          dirty={rsDirty('targetClusterCount')}
                          deltaLabel={fmtRsDelta(savedRuleset?.targetClusterCount, rulesetDraft.targetClusterCount)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, targetClusterCount: savedRuleset.targetClusterCount } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={1}
                            max={25}
                            fallback={1}
                            integer
                            value={rulesetDraft.targetClusterCount}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, targetClusterCount: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('targetClusterCount') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cargoDropPct"
                          label="Cargo Drop % (0–1)"
                          dirty={rsDirty('cargoDropPct')}
                          deltaLabel={fmtRsDelta(savedRuleset?.cargoDropPct, rulesetDraft.cargoDropPct)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, cargoDropPct: savedRuleset.cargoDropPct } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={1}
                            step={0.05}
                            fallback={0}
                            value={rulesetDraft.cargoDropPct}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, cargoDropPct: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('cargoDropPct') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cargoDropTtlSec"
                          label="Cargo TTL (s)"
                          dirty={rsDirty('cargoDropTtlSec')}
                          deltaLabel={fmtRsDelta(savedRuleset?.cargoDropTtlSec, rulesetDraft.cargoDropTtlSec)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, cargoDropTtlSec: savedRuleset.cargoDropTtlSec } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={5}
                            step={5}
                            fallback={5}
                            value={rulesetDraft.cargoDropTtlSec}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, cargoDropTtlSec: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('cargoDropTtlSec') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="fullCargoOffloadBonusPct"
                          label="Full Load Bonus"
                          dirty={rsDirty('fullCargoOffloadBonusPct')}
                          deltaLabel={fmtRsDelta(savedRuleset?.fullCargoOffloadBonusPct, rulesetDraft.fullCargoOffloadBonusPct)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, fullCargoOffloadBonusPct: savedRuleset.fullCargoOffloadBonusPct } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={2}
                            step={0.05}
                            fallback={0}
                            value={rulesetDraft.fullCargoOffloadBonusPct}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, fullCargoOffloadBonusPct: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('fullCargoOffloadBonusPct') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="baseOffloadRadius"
                          label="Offload Rad (px)"
                          dirty={rsDirty('baseOffloadRadius')}
                          deltaLabel={fmtRsDelta(savedRuleset?.baseOffloadRadius, rulesetDraft.baseOffloadRadius)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, baseOffloadRadius: savedRuleset.baseOffloadRadius } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={40}
                            step={5}
                            fallback={40}
                            value={rulesetDraft.baseOffloadRadius}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, baseOffloadRadius: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('baseOffloadRadius') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>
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
                          dirty={rsDirty('defaultArenaMapId')}
                          deltaLabel="MOD"
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, defaultArenaMapId: savedRuleset.defaultArenaMapId } : p)) : undefined}
                        >
                          <TacticalSelect
                            compact
                            dirty={rsDirty('defaultArenaMapId')}
                            value={String(rulesetDraft.defaultArenaMapId || 0)}
                            options={defaultMapOptions.map((o) => ({
                              value: o.value,
                              label: o.label,
                              colorDot: o.dotColor,
                            }))}
                            onValueChange={(val) =>
                              setRulesetDraft({ ...rulesetDraft, defaultArenaMapId: Number(val) })
                            }
                            ariaLabel="Default Arena Map"
                            accent="cyan"
                            triggerClassName="border-cyan-400/35 text-cyan-100"
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="rematchMapMode"
                          label="Rematch Map Behavior"
                          labelClassName="text-amber-300"
                          dirty={rsDirty('rematchMapMode')}
                          deltaLabel="MOD"
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, rematchMapMode: savedRuleset.rematchMapMode } : p)) : undefined}
                        >
                          <div
                            role="radiogroup"
                            aria-label="Rematch Map Behavior"
                            className="grid grid-cols-3 gap-0.5 p-0.5 spa-chamfer-sm bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)]"
                          >
                            {REMATCH_MAP_OPTIONS.map((opt) => {
                              const active = (rulesetDraft.rematchMapMode || 'same') === opt.value;
                              const shortLabel =
                                opt.value === 'same'
                                  ? 'Same'
                                  : opt.value === 'rotate_arena'
                                  ? 'Rotate'
                                  : 'Random';
                              return (
                                <button
                                  key={opt.value}
                                  type="button"
                                  role="radio"
                                  aria-checked={active}
                                  title={opt.label}
                                  onClick={() =>
                                    setRulesetDraft({
                                      ...rulesetDraft,
                                      rematchMapMode: opt.value as SPARematchMapMode,
                                    })
                                  }
                                  className={cn(
                                    'h-6 px-1 spa-chamfer-sm font-mono text-[9px] uppercase spa-snap cursor-pointer',
                                    active
                                      ? 'bg-amber-500/22 border border-amber-400/60 text-amber-200 font-bold'
                                      : 'border border-transparent text-slate-400 hover:text-slate-100'
                                  )}
                                >
                                  {shortLabel}
                                </button>
                              );
                            })}
                          </div>
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="rematchCountdownSec"
                          label="Rematch Countdown (s)"
                          dirty={rsDirty('rematchCountdownSec')}
                          deltaLabel={fmtRsDelta(savedRuleset?.rematchCountdownSec, rulesetDraft.rematchCountdownSec)}
                          onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, rematchCountdownSec: savedRuleset.rematchCountdownSec } : p)) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={15}
                            fallback={0}
                            integer
                            value={rulesetDraft.rematchCountdownSec}
                            onCommit={(v) =>
                              setRulesetDraft((prev) =>
                                prev ? { ...prev, rematchCountdownSec: v } : prev
                              )
                            }
                            className={cn(numCls, rsDirty('rematchCountdownSec') && 'border-amber-400/80 text-amber-200')}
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
                            {remoteBgmCount} MinIO/server track{remoteBgmCount === 1 ? '' : 's'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[10px]">
                          <ConfigFieldBox
                            fieldId="bgmTrack"
                            label="Default Arena Match BGM"
                            labelClassName="text-cyan-300"
                            className="sm:col-span-2 lg:col-span-2"
                            dirty={rsDirty('bgmTrack')}
                            deltaLabel="MOD"
                            onUndo={savedRuleset ? () => setRulesetDraft((p) => (p ? { ...p, bgmTrack: savedRuleset.bgmTrack } : p)) : undefined}
                          >
                            <div className="flex items-center gap-1.5">
                              <div className="flex-1 min-w-0">
                                <TacticalSelect
                                  compact
                                  searchable
                                  dirty={rsDirty('bgmTrack')}
                                  value={rulesetDraft.bgmTrack || BGM_TRACK_DEFAULT}
                                  options={matchBgmOptions.map((o) => ({
                                    value: o.value,
                                    label: o.label,
                                    colorDot: o.dotColor,
                                  }))}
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
                                  accent="cyan"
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
                              <Tooltip>
                                <TooltipTrigger
                                  render={
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      onClick={() => {
                                        stopBgmPreview();
                                        setBgmPickerOpen(true);
                                      }}
                                      className="h-7 px-2 shrink-0 bg-emerald-500/15 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/25 font-mono text-[10px] uppercase cursor-pointer"
                                    />
                                  }
                                >
                                  <UploadCloud className="size-3" />
                                  <span>Upload / Pick</span>
                                </TooltipTrigger>
                                <TooltipContent side="top" className="font-mono text-[10px]">
                                  Upload new Opus BGM to MinIO or browse Music Library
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
                        <ConfigFieldBox
                          fieldId="cargoPickupRadius"
                          label="Cargo Pickup Rad"
                          dirty={tnDirty('cargoPickupRadius')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.cargoPickupRadius, rulesetDraft.tuning.cargoPickupRadius)}
                          onUndo={savedRuleset ? () => patchTuning({ cargoPickupRadius: savedRuleset.tuning.cargoPickupRadius }) : undefined}
                        >
                          <ClampedNumericInput
                            min={15}
                            max={200}
                            step={2}
                            fallback={52}
                            value={rulesetDraft.tuning.cargoPickupRadius}
                            onCommit={(v) => patchTuning({ cargoPickupRadius: v })}
                            className={cn(numCls, tnDirty('cargoPickupRadius') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cargoSeekRange"
                          label="Cargo Seek Range"
                          dirty={tnDirty('cargoSeekRange')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.cargoSeekRange, rulesetDraft.tuning.cargoSeekRange)}
                          onUndo={savedRuleset ? () => patchTuning({ cargoSeekRange: savedRuleset.tuning.cargoSeekRange }) : undefined}
                        >
                          <ClampedNumericInput
                            min={100}
                            max={4000}
                            step={50}
                            fallback={950}
                            value={rulesetDraft.tuning.cargoSeekRange}
                            onCommit={(v) => patchTuning({ cargoSeekRange: v })}
                            className={cn(numCls, tnDirty('cargoSeekRange') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="rallyAuraRegenPerSec"
                          label="Ship Rally Shld/s"
                          labelClassName="text-cyan-300"
                          dirty={tnDirty('rallyAuraRegenPerSec')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.rallyAuraRegenPerSec, rulesetDraft.tuning.rallyAuraRegenPerSec)}
                          onUndo={savedRuleset ? () => patchTuning({ rallyAuraRegenPerSec: savedRuleset.tuning.rallyAuraRegenPerSec }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={200}
                            step={1}
                            fallback={0}
                            value={rulesetDraft.tuning.rallyAuraRegenPerSec}
                            onCommit={(v) => patchTuning({ rallyAuraRegenPerSec: v })}
                            className={cn(numCls, tnDirty('rallyAuraRegenPerSec') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="baseRallyRegenPerSec"
                          label="Base Rally Shld/s"
                          labelClassName="text-cyan-300"
                          dirty={tnDirty('baseRallyRegenPerSec')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.baseRallyRegenPerSec, rulesetDraft.tuning.baseRallyRegenPerSec)}
                          onUndo={savedRuleset ? () => patchTuning({ baseRallyRegenPerSec: savedRuleset.tuning.baseRallyRegenPerSec }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={200}
                            step={1}
                            fallback={0}
                            value={rulesetDraft.tuning.baseRallyRegenPerSec}
                            onCommit={(v) => patchTuning({ baseRallyRegenPerSec: v })}
                            className={cn(numCls, tnDirty('baseRallyRegenPerSec') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="repairSupplyMax"
                          label="Repair Supply Max"
                          labelClassName="text-emerald-300"
                          dirty={tnDirty('repairSupplyMax')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.repairSupplyMax, rulesetDraft.tuning.repairSupplyMax)}
                          onUndo={savedRuleset ? () => patchTuning({ repairSupplyMax: savedRuleset.tuning.repairSupplyMax }) : undefined}
                        >
                          <ClampedNumericInput
                            min={50}
                            max={5000}
                            step={50}
                            fallback={600}
                            value={rulesetDraft.tuning.repairSupplyMax}
                            onCommit={(v) => patchTuning({ repairSupplyMax: v })}
                            className={cn(numCls, tnDirty('repairSupplyMax') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="healingRebindRange"
                          label="Heal Rebind (px)"
                          labelClassName="text-emerald-300"
                          dirty={tnDirty('healingRebindRange')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.healingRebindRange ?? 650, rulesetDraft.tuning.healingRebindRange ?? 650)}
                          onUndo={savedRuleset ? () => patchTuning({ healingRebindRange: savedRuleset.tuning.healingRebindRange ?? 650 }) : undefined}
                        >
                          <ClampedNumericInput
                            min={100}
                            max={3000}
                            step={50}
                            fallback={650}
                            value={rulesetDraft.tuning.healingRebindRange ?? 650}
                            onCommit={(v) => patchTuning({ healingRebindRange: v })}
                            className={cn(numCls, tnDirty('healingRebindRange') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cryoDamageMult"
                          label="Cryo Cloud Dmg×"
                          labelClassName="text-sky-300"
                          dirty={tnDirty('cryoDamageMult')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.cryoDamageMult, rulesetDraft.tuning.cryoDamageMult)}
                          onUndo={savedRuleset ? () => patchTuning({ cryoDamageMult: savedRuleset.tuning.cryoDamageMult }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0.1}
                            max={5}
                            step={0.1}
                            fallback={1.5}
                            value={rulesetDraft.tuning.cryoDamageMult}
                            onCommit={(v) => patchTuning({ cryoDamageMult: v })}
                            className={cn(numCls, tnDirty('cryoDamageMult') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cryoBaseDamageMult"
                          label="Cryo vs Base Dmg×"
                          labelClassName="text-sky-300"
                          dirty={tnDirty('cryoBaseDamageMult')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.cryoBaseDamageMult, rulesetDraft.tuning.cryoBaseDamageMult)}
                          onUndo={savedRuleset ? () => patchTuning({ cryoBaseDamageMult: savedRuleset.tuning.cryoBaseDamageMult }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={2}
                            step={0.05}
                            fallback={0}
                            value={rulesetDraft.tuning.cryoBaseDamageMult}
                            onCommit={(v) => patchTuning({ cryoBaseDamageMult: v })}
                            className={cn(numCls, tnDirty('cryoBaseDamageMult') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cryoMinSpeedFloor"
                          label="Cryo Min Speed"
                          labelClassName="text-sky-300"
                          dirty={tnDirty('cryoMinSpeedFloor')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.cryoMinSpeedFloor, rulesetDraft.tuning.cryoMinSpeedFloor)}
                          onUndo={savedRuleset ? () => patchTuning({ cryoMinSpeedFloor: savedRuleset.tuning.cryoMinSpeedFloor }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0.05}
                            max={0.95}
                            step={0.05}
                            fallback={0.25}
                            value={rulesetDraft.tuning.cryoMinSpeedFloor}
                            onCommit={(v) => patchTuning({ cryoMinSpeedFloor: v })}
                            className={cn(numCls, tnDirty('cryoMinSpeedFloor') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="squadLeashRadius"
                          label="Squad Leash (px)"
                          dirty={tnDirty('squadLeashRadius')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.squadLeashRadius, rulesetDraft.tuning.squadLeashRadius)}
                          onUndo={savedRuleset ? () => patchTuning({ squadLeashRadius: savedRuleset.tuning.squadLeashRadius }) : undefined}
                        >
                          <ClampedNumericInput
                            min={60}
                            max={800}
                            step={10}
                            fallback={210}
                            value={rulesetDraft.tuning.squadLeashRadius}
                            onCommit={(v) => patchTuning({ squadLeashRadius: v })}
                            className={cn(numCls, tnDirty('squadLeashRadius') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="cornerBaseMargin"
                          label="Base Anchor Inset"
                          dirty={tnDirty('cornerBaseMargin')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.cornerBaseMargin, rulesetDraft.tuning.cornerBaseMargin)}
                          onUndo={savedRuleset ? () => patchTuning({ cornerBaseMargin: savedRuleset.tuning.cornerBaseMargin }) : undefined}
                        >
                          <ClampedNumericInput
                            min={80}
                            max={420}
                            step={5}
                            fallback={175}
                            value={rulesetDraft.tuning.cornerBaseMargin}
                            onCommit={(v) => patchTuning({ cornerBaseMargin: v })}
                            className={cn(numCls, tnDirty('cornerBaseMargin') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="openingWindowSec"
                          label="AI Opening (s)"
                          labelClassName="text-amber-300"
                          dirty={tnDirty('openingWindowSec')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.openingWindowSec, rulesetDraft.tuning.openingWindowSec)}
                          onUndo={savedRuleset ? () => patchTuning({ openingWindowSec: savedRuleset.tuning.openingWindowSec }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0}
                            max={300}
                            step={5}
                            fallback={0}
                            integer
                            value={rulesetDraft.tuning.openingWindowSec}
                            onCommit={(v) => patchTuning({ openingWindowSec: v })}
                            className={cn(numCls, tnDirty('openingWindowSec') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="multiplayerReadyTimerSec"
                          label="MP Ready Timer (s)"
                          labelClassName="text-cyan-300"
                          dirty={tnDirty('multiplayerReadyTimerSec')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.multiplayerReadyTimerSec ?? 45, rulesetDraft.tuning.multiplayerReadyTimerSec ?? 45)}
                          onUndo={savedRuleset ? () => patchTuning({ multiplayerReadyTimerSec: savedRuleset.tuning.multiplayerReadyTimerSec ?? 45 }) : undefined}
                        >
                          <ClampedNumericInput
                            min={5}
                            max={300}
                            step={5}
                            fallback={45}
                            integer
                            value={rulesetDraft.tuning.multiplayerReadyTimerSec ?? 45}
                            onCommit={(v) => patchTuning({ multiplayerReadyTimerSec: v })}
                            className={cn(numCls, tnDirty('multiplayerReadyTimerSec') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="capitalClinchHoldPct"
                          label="AI Clinch Hold %"
                          labelClassName="text-amber-300"
                          dirty={tnDirty('capitalClinchHoldPct')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.capitalClinchHoldPct, rulesetDraft.tuning.capitalClinchHoldPct)}
                          onUndo={savedRuleset ? () => patchTuning({ capitalClinchHoldPct: savedRuleset.tuning.capitalClinchHoldPct }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0.5}
                            max={1}
                            step={0.05}
                            fallback={0.85}
                            value={rulesetDraft.tuning.capitalClinchHoldPct}
                            onCommit={(v) => patchTuning({ capitalClinchHoldPct: v })}
                            className={cn(numCls, tnDirty('capitalClinchHoldPct') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="recruitIntervalMult"
                          label="Recruit Pace×"
                          labelClassName="text-amber-300"
                          dirty={tnDirty('recruitIntervalMult')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.recruitIntervalMult, rulesetDraft.tuning.recruitIntervalMult)}
                          onUndo={savedRuleset ? () => patchTuning({ recruitIntervalMult: savedRuleset.tuning.recruitIntervalMult }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0.3}
                            max={3}
                            step={0.05}
                            fallback={1.35}
                            value={rulesetDraft.tuning.recruitIntervalMult}
                            onCommit={(v) => patchTuning({ recruitIntervalMult: v })}
                            className={cn(numCls, tnDirty('recruitIntervalMult') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="tacticianIntervalMult"
                          label="Tactician Pace×"
                          labelClassName="text-amber-300"
                          dirty={tnDirty('tacticianIntervalMult')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.tacticianIntervalMult, rulesetDraft.tuning.tacticianIntervalMult)}
                          onUndo={savedRuleset ? () => patchTuning({ tacticianIntervalMult: savedRuleset.tuning.tacticianIntervalMult }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0.3}
                            max={3}
                            step={0.05}
                            fallback={1.0}
                            value={rulesetDraft.tuning.tacticianIntervalMult}
                            onCommit={(v) => patchTuning({ tacticianIntervalMult: v })}
                            className={cn(numCls, tnDirty('tacticianIntervalMult') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>

                        <ConfigFieldBox
                          fieldId="corsairIntervalMult"
                          label="Corsair Pace×"
                          labelClassName="text-amber-300"
                          dirty={tnDirty('corsairIntervalMult')}
                          deltaLabel={fmtRsDelta(savedRuleset?.tuning.corsairIntervalMult, rulesetDraft.tuning.corsairIntervalMult)}
                          onUndo={savedRuleset ? () => patchTuning({ corsairIntervalMult: savedRuleset.tuning.corsairIntervalMult }) : undefined}
                        >
                          <ClampedNumericInput
                            min={0.3}
                            max={3}
                            step={0.05}
                            fallback={0.72}
                            value={rulesetDraft.tuning.corsairIntervalMult}
                            onCommit={(v) => patchTuning({ corsairIntervalMult: v })}
                            className={cn(numCls, tnDirty('corsairIntervalMult') && 'border-amber-400/80 text-amber-200')}
                          />
                        </ConfigFieldBox>
                      </div>
                    </section>
                    </>
                    )}
                  </div>
                )}

                {/* TAB 2: RESOURCES (CREATE, EDIT, DELETE + MINIO IMAGE PIPELINE) */}
                {activeTab === 'resources' && (
                  <SpacePiratesArenaResourcesEditor
                    resources={spaAdminConfig.resources}
                    units={spaAdminConfig.units}
                    onDirtyCountChange={setDirtyResCount}
                    onConfigChanged={refreshConfig}
                  />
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
                      activeSection={navRoute.loreSubTab}
                      onSectionChange={(loreSubTab) => updateNavRoute({ loreSubTab })}
                      activePilotSubTab={navRoute.pilotSubTab}
                    />
                  </section>
                )}

                {/* TAB 6: MINIO MEDIA LIBRARY (MUSIC, VOICE, PORTRAITS, BACKDROPS) */}
                {activeTab === 'media' && (
                  <section className="spa-surface-telemetry spa-chamfer-sm p-4">
                    <SPAMediaLibraryPanel category={navRoute.mediaCategory} />
                  </section>
                )}

                {/* TAB 7: STOREFRONT & PROMO MANAGER */}
                {activeTab === 'store' && (
                  <section className="spa-surface-telemetry spa-chamfer-sm p-4">
                    <SPAStorefrontAdminPanel />
                  </section>
                )}
              </>
            )}
          </main>
        </ScrollArea>
        )}
          </div>
        </div>

        <SpacePiratesArenaRulesModal
          open={rulesPreviewOpen}
          onClose={() => setRulesPreviewOpen(false)}
          config={previewConfig}
        />

        <MediaPickerModal
          open={bgmPickerOpen}
          initialCategory="music"
          title="Select or Upload Arena Match BGM"
          currentValue={rulesetDraft?.bgmTrack || BGM_TRACK_DEFAULT}
          onSelect={(asset) => {
            if (rulesetDraft) {
              setRulesetDraft({ ...rulesetDraft, bgmTrack: asset.filePath });
              setRulesetMsg(null);
            }
          }}
          onClose={() => setBgmPickerOpen(false)}
        />
      </div>
    </TooltipProvider>
  );
};
