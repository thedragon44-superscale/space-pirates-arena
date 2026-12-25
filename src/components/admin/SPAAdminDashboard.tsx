// src/components/admin/SPAAdminDashboard.tsx
// Full-width Space Pirate's Arena Database-Driven Admin Workbench.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Menu,
  Music,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  getBgmOptionsWithFallback,
  getBgmTrackLabel,
  getRemoteBgmTracks,
  isLegacyRemovedBgmKey,
  useBgmCatalogVersion,
} from '../../audio/bgmCatalog';
import type { AdminConfigTab } from '../../constants/variableDocs';
import {
  useNavigationGuard,
  useShellStore,
  useSubmodeTag,
  useWorkspaceDirty,
} from '../../config/shellStore';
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
import { useAdminAudioStore } from '../../stores/useAdminAudioStore';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  ChamferButton,
  SecondaryWorkbenchBar,
  TacticalKeycap,
  TelemetryWell,
} from '@/components/ui/tactical';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { useDiagnosticsModalStore } from '../../services/diagnosticsCollector';
import { countAllUiKitDraftDiffs, useUiKitStore } from '../../services/uiKitService';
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
import { SPALoginSpreadPanel } from './SPALoginSpreadPanel';
import { SPAMediaLibraryPanel } from './SPAMediaLibraryPanel';
import { SPAStorefrontAdminPanel } from './SPAStorefrontAdminPanel';
import { SPAUiKitPanel } from './SPAUiKitPanel';
import { SpacePiratesArenaLoreAIEditor } from './SpacePiratesArenaLoreAIEditor';
import { SpacePiratesArenaMapPoolPanel } from './SpacePiratesArenaMapPoolPanel';
import { SpacePiratesArenaResourcesEditor } from './SpacePiratesArenaResourcesEditor';
import { SpacePiratesArenaRulesModal } from './SpacePiratesArenaRulesModal';
import { SpacePiratesArenaUnitsEditor } from './SpacePiratesArenaUnitsEditor';
import { MediaPickerModal } from './campaign/MediaPickerModal';
import {
  AdminConfirmDialog,
  DeckButton,
  DeckIconButton,
  InlineConfirmArm,
  TacticalAudioStrip,
  TacticalCombobox,
  type TacticalComboboxOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSliderField,
  TacticalSwitchRow,
  UnsavedChangesGuardDialog,
  WorkbenchCommitBar,
  useUndoStack,
} from './ui';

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

const REMATCH_MAP_SEGMENTS: ReadonlyArray<{
  value: SPARematchMapMode;
  label: string;
  title: string;
}> = [
  { value: 'same', label: 'Same', title: 'Keep Same Map' },
  { value: 'rotate_arena', label: 'Rotate', title: 'Rotate Arena Maps' },
  { value: 'random_arena', label: 'Random', title: 'Random Arena Map' },
];

const RULESET_DIFF_KEYS: ReadonlyArray<keyof SPARuleset> = [
  'name',
  'squadCostMultiplier',
  'battalionCostMultiplier',
  'deployCooldownTicks',
  'countdownSec',
  'targetClusterCount',
  'cargoDropPct',
  'cargoDropTtlSec',
  'fullCargoOffloadBonusPct',
  'baseOffloadRadius',
  'defaultArenaMapId',
  'rematchMapMode',
  'rematchCountdownSec',
  'allowInstantRematch',
  'reloadConfigOnRematch',
  'bgmTrack',
];

const TUNING_DIFF_KEYS: ReadonlyArray<keyof SPATuningConfig> = [
  'cargoPickupRadius',
  'cargoSeekRange',
  'rallyAuraRegenPerSec',
  'baseRallyRegenPerSec',
  'repairSupplyMax',
  'healingRebindRange',
  'cryoDamageMult',
  'cryoBaseDamageMult',
  'cryoMinSpeedFloor',
  'squadLeashRadius',
  'cornerBaseMargin',
  'openingWindowSec',
  'multiplayerReadyTimerSec',
  'capitalClinchHoldPct',
  'recruitIntervalMult',
  'tacticianIntervalMult',
  'corsairIntervalMult',
];

function normalizeRuleset(r: SPARuleset): SPARuleset {
  return {
    ...r,
    bgmTrack: r.bgmTrack || BGM_TRACK_DEFAULT,
    menuBgmTrack: r.menuBgmTrack || BGM_TRACK_NONE,
    tuning: { ...defaultSPATuningConfig(), ...(r.tuning || {}) },
  };
}

function countRulesetChanges(draft: SPARuleset | null, saved: SPARuleset | null): number {
  if (!draft || !saved) return 0;
  let count = 0;
  for (const k of RULESET_DIFF_KEYS) {
    if (draft[k] !== saved[k]) count++;
  }
  for (const k of TUNING_DIFF_KEYS) {
    if ((draft.tuning[k] ?? 0) !== (saved.tuning[k] ?? 0)) count++;
  }
  return count;
}

const ProfileNameInputField: React.FC<{
  value: string;
  dirty: boolean;
  onChange: (next: string) => void;
  onUndo?: () => void;
}> = ({ value, dirty, onChange, onUndo }) => {
  const { highlightClass } = useConfigFieldHighlight('name');
  return (
    <div
      data-config-field="name"
      className={cn(
        'flex items-center gap-1.5 flex-1 min-w-[180px] max-w-[340px]',
        highlightClass
      )}
    >
      <div className="relative flex-1 min-w-0 flex items-center">
        <input
          type="text"
          maxLength={96}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-label="Profile Name"
          placeholder="Ruleset Profile Name..."
          className={cn(
            'spa-input-deck h-8 w-full px-2.5 text-xs font-display font-bold uppercase tracking-wide',
            dirty && 'border-l-4 border-l-[var(--spa-amber)] text-[var(--spa-amber-hot)]'
          )}
        />
      </div>
      {dirty && onUndo && (
        <button
          type="button"
          title="Undo profile name change"
          onClick={onUndo}
          className="inline-flex h-8 w-8 items-center justify-center rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] hover:bg-[var(--spa-amber)] hover:text-[#06070a] spa-snap cursor-pointer shrink-0"
        >
          <RotateCcw className="size-3.5" />
        </button>
      )}
      <ConfigHelpTrigger fieldKey="name" />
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

export const SPAAdminDashboard: React.FC<SPAAdminDashboardProps> = ({
  player,
  backLabel = 'Command Bridge',
  onBackToMenu,
  onSelectSuite,
}) => {
  const diagnosticsOpen = useDiagnosticsModalStore((s) => s.open);
  const toggleDiagnostics = useDiagnosticsModalStore((s) => s.toggleModal);
  const liveTunerOpen = useUiKitStore((s) => s.liveTunerOpen);
  const toggleLiveTuner = useUiKitStore((s) => s.toggleLiveTuner);
  const activeUiKit = useUiKitStore((s) => s.activeKit);
  const draftLayoutOverrides = useUiKitStore((s) => s.draftLayoutOverrides);
  const draftThemeTokens = useUiKitStore((s) => s.draftThemeTokens);
  const draftElementOverrides = useUiKitStore((s) => s.draftElementOverrides);
  const liveTunerDirtyCount = useMemo(
    () =>
      countAllUiKitDraftDiffs(
        activeUiKit,
        draftLayoutOverrides,
        draftThemeTokens,
        draftElementOverrides
      ),
    [activeUiKit, draftLayoutOverrides, draftThemeTokens, draftElementOverrides]
  );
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
  const draftStack = useUndoStack<SPARuleset | null>(null);
  const rulesetDraft = draftStack.state;
  const [clonePopoverOpen, setClonePopoverOpen] = useState<boolean>(false);
  const [cloneName, setCloneName] = useState<string>('');
  const [savingRuleset, setSavingRuleset] = useState<boolean>(false);
  const [rulesetMsg, setRulesetMsg] = useState<string | null>(null);
  const [rulesetErr, setRulesetErr] = useState<string | null>(null);
  const [pendingRulesetId, setPendingRulesetId] = useState<number | null>(null);
  const [confirmAction, setConfirmAction] = useState<'delete' | 'activate' | null>(null);

  // Resource & Unit dirty counters (for navigation guard)
  const [dirtyResCount, setDirtyResCount] = useState<number>(0);
  const [dirtyUnitCount, setDirtyUnitCount] = useState<number>(0);
  const forceHydrateRulesetRef = useRef<boolean>(false);
  const lastHydratedRulesetRef = useRef<{ rulesetId: number; json: string } | null>(null);

  const commitDraftEdit = useCallback(
    (updater: (prev: SPARuleset) => SPARuleset) => {
      draftStack.push((prev) => (prev ? updater(prev) : prev));
      setRulesetMsg(null);
    },
    [draftStack]
  );

  useEffect(() => {
    if (activeTab !== 'resources') {
      setDirtyResCount(0);
    }
  }, [activeTab]);

  const openSearch = useVariableInfoStore((s) => s.openSearch);
  const isAdmin = isHouseAdminRole(player.role);

  useSubmodeTag(getAdminSubmodeLabel(navRoute));

  const savedRuleset = useMemo(() => {
    if (!spaAdminConfig || !rulesetDraft) return null;
    const raw =
      spaAdminConfig.rulesets.find((r) => r.rulesetId === rulesetDraft.rulesetId) ?? null;
    return raw ? normalizeRuleset(raw) : null;
  }, [spaAdminConfig, rulesetDraft?.rulesetId]);

  const dirtyFieldCount = useMemo(
    () => countRulesetChanges(rulesetDraft, savedRuleset),
    [rulesetDraft, savedRuleset]
  );
  const rulesetDirty = dirtyFieldCount > 0;

  useWorkspaceDirty('rulesets', dirtyFieldCount);

  // Bridge shell-mounted VariableInfoModal "Jump to Tab" navigation into this workbench
  useEffect(() => {
    const configTab: AdminConfigTab | undefined =
      activeTab === 'media' ||
      activeTab === 'store' ||
      activeTab === 'login-spread' ||
      activeTab === 'ui-kits'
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
    if (rulesetDirty && rulesetDraft) {
      dirtyAreas.push(`Ruleset "${rulesetDraft.name}"`);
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

  const anyModalOpen =
    rulesPreviewOpen ||
    bgmPickerOpen ||
    navDrawerOpen ||
    confirmAction !== null ||
    pendingRulesetId !== null;

  // Ctrl+K / Cmd+K opens the Admin Config Search Engine from any tab
  useHotkeys(
    'mod+k',
    () => {
      openSearch('all');
    },
    {
      enabled: isAdmin && !anyModalOpen,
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
    const normalized = normalizeRuleset(found);
    const nextJson = JSON.stringify(normalized);
    const force = forceHydrateRulesetRef.current;
    forceHydrateRulesetRef.current = false;

    const prev = draftStack.state;
    const prevBaseline = lastHydratedRulesetRef.current;
    const switchingRuleset = !prev || prev.rulesetId !== normalized.rulesetId;
    const isDirtyNow =
      prev !== null &&
      prevBaseline !== null &&
      prevBaseline.rulesetId === prev.rulesetId &&
      JSON.stringify(prev) !== prevBaseline.json;

    if (!force && !switchingRuleset && isDirtyNow) {
      if (prev.isActive !== normalized.isActive) {
        lastHydratedRulesetRef.current = { rulesetId: normalized.rulesetId, json: nextJson };
        draftStack.replace((p) => (p ? { ...p, isActive: normalized.isActive } : p));
      }
      return;
    }

    lastHydratedRulesetRef.current = { rulesetId: normalized.rulesetId, json: nextJson };
    draftStack.reset(normalized);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spaAdminConfig, selectedRulesetId]);

  const rulesetOptions = useMemo<SelectOpt[]>(() => {
    return (spaAdminConfig?.rulesets || []).map((r) => ({
      value: String(r.rulesetId),
      label: `${r.name}${r.isActive ? ' ★ Active' : ''}`,
      dotColor: r.isActive ? '#00ff88' : '#7b8799',
    }));
  }, [spaAdminConfig?.rulesets]);

  const defaultMapOptions = useMemo<SelectOpt[]>(() => {
    const opts: SelectOpt[] = [
      { value: '0', label: 'None (Manual Pick in Lobby)', dotColor: '#7b8799' },
    ];
    for (const m of arenaMaps) {
      opts.push({
        value: String(m.id),
        label: `${m.name} (${Math.round(m.width)}×${Math.round(m.height)})`,
        dotColor: '#00e5ff',
      });
    }
    return opts;
  }, [arenaMaps]);

  useEffect(() => {
    if (activeTab !== 'rulesets' || arenaConfigSubTab !== 'rulesets') {
      useAdminAudioStore.getState().stop();
    }
  }, [activeTab, arenaConfigSubTab]);

  useEffect(() => {
    return () => {
      useAdminAudioStore.getState().stop();
    };
  }, []);

  const bgmVersion = useBgmCatalogVersion();
  const matchBgmComboboxOptions = useMemo<TacticalComboboxOption[]>(() => {
    return getBgmOptionsWithFallback(rulesetDraft?.bgmTrack, true).map((o) => {
      const isPlayable = o.value !== BGM_TRACK_NONE && !isLegacyRemovedBgmKey(o.value);
      return {
        value: o.value,
        label: o.label,
        group:
          o.source === 'builtin'
            ? 'BUILTIN'
            : o.source === 'remote'
            ? 'MINIO LIBRARY'
            : 'CUSTOM / LEGACY',
        badge: o.source === 'remote' ? 'OPUS' : o.source === 'missing' ? 'MISSING' : undefined,
        meta: o.filename,
        dotColor: o.dotColor,
        audioPath: isPlayable ? o.value : undefined,
      };
    });
  }, [rulesetDraft?.bgmTrack, bgmVersion]);
  const remoteBgmCount = getRemoteBgmTracks().length;

  const activeBgmAudioSrc = useMemo(() => {
    const track = (rulesetDraft?.bgmTrack || BGM_TRACK_DEFAULT).trim();
    if (!track || track === BGM_TRACK_NONE || isLegacyRemovedBgmKey(track)) return null;
    return track;
  }, [rulesetDraft?.bgmTrack]);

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

  const patchTuning = useCallback(
    (patch: Partial<SPATuningConfig>) => {
      commitDraftEdit((prev) => ({ ...prev, tuning: { ...prev.tuning, ...patch } }));
    },
    [commitDraftEdit]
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

  const handleSaveRuleset = async (): Promise<boolean> => {
    if (!rulesetDraft) return false;
    const sanitized = clampRulesetDraft(rulesetDraft);
    draftStack.replace(sanitized);
    setSavingRuleset(true);
    setRulesetErr(null);
    setRulesetMsg(null);
    try {
      await adminUpdateSPARuleset(sanitized, false);
      forceHydrateRulesetRef.current = true;
      await refreshConfig();
      window.dispatchEvent(new CustomEvent('spa:config-updated'));
      setRulesetMsg('Saved! Applies to new rooms & next rematch.');
      return true;
    } catch (err) {
      setRulesetErr(err instanceof Error ? err.message : 'Failed to save Arena ruleset');
      return false;
    } finally {
      setSavingRuleset(false);
    }
  };

  const handleDiscardRuleset = () => {
    if (!savedRuleset) return;
    draftStack.reset(normalizeRuleset(savedRuleset));
    setRulesetMsg(null);
    setRulesetErr(null);
  };

  const handleSelectRulesetProfile = (nextId: number) => {
    if (nextId === selectedRulesetId) return;
    if (rulesetDirty) {
      setPendingRulesetId(nextId);
      return;
    }
    setSelectedRulesetId(nextId);
    setRulesetMsg(null);
    setRulesetErr(null);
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
      setClonePopoverOpen(false);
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
      setConfirmAction(null);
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
      setConfirmAction(null);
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
      <div className="relative h-full w-full bg-[#06070a] text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-[var(--spa-danger)] font-display text-xl font-bold uppercase tracking-wider">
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
                      variant={liveTunerOpen ? 'primary' : 'ghost'}
                      size="xs"
                      onClick={toggleLiveTuner}
                      className="h-7 w-7 relative"
                      aria-label="Toggle Pop-Out Live Layout Tuner"
                    />
                  }
                >
                  <SlidersHorizontal className="size-3.5" />
                  {liveTunerDirtyCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute top-0.5 right-0.5 size-1.5 rounded-full bg-[var(--spa-amber-hot)] shadow-[0_0_5px_var(--spa-amber)]"
                    />
                  )}
                </TooltipTrigger>
                <TooltipContent side="bottom" className="font-mono text-[10px]">
                  {liveTunerOpen
                    ? 'Hide Live Layout Tuner'
                    : liveTunerDirtyCount > 0
                      ? `Pop-Out Live Layout Tuner (${liveTunerDirtyCount} unsaved)`
                      : 'Pop-Out Live Layout Tuner (z-60)'}
                </TooltipContent>
              </Tooltip>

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

              {activeTab === 'rulesets' && arenaConfigSubTab === 'rulesets' && dirtyFieldCount > 0 && (
                <Badge
                  variant="outline"
                  className="h-7 rounded-none px-2 font-mono text-[10px] border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] spa-tabular"
                >
                  {dirtyFieldCount} Dirty
                </Badge>
              )}

              {activeTab === 'units' && dirtyUnitCount > 0 && (
                <Badge
                  variant="outline"
                  className="h-7 rounded-none px-2 font-mono text-[10px] border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] spa-tabular"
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
            ) : activeTab === 'rulesets' && arenaConfigSubTab === 'rulesets' && spaAdminConfig && rulesetDraft ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                {/* Sticky h-12 Profile Bar (Uniform h-8 controls + Clone Popover) */}
                <div className="shrink-0 z-20 min-h-12 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-4 py-2 flex flex-wrap items-center gap-2.5">
                  <div
                    data-config-field="rulesetId"
                    className="flex items-center gap-1.5 min-w-[230px]"
                  >
                    <span className="font-mono text-[9px] font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)] shrink-0">
                      [PROFILE]
                    </span>
                    <div className="flex-1 min-w-[180px]">
                      <TacticalSelect
                        size="md"
                        value={String(rulesetDraft.rulesetId)}
                        options={rulesetOptions.map((o) => ({
                          value: o.value,
                          label: o.label,
                          colorDot: o.dotColor,
                        }))}
                        onValueChange={(val) => handleSelectRulesetProfile(Number(val))}
                        ariaLabel="Ruleset Profile"
                        accent="amber"
                      />
                    </div>
                    <ConfigHelpTrigger fieldKey="rulesetId" />
                  </div>

                  <ProfileNameInputField
                    value={rulesetDraft.name}
                    dirty={rsDirty('name')}
                    onChange={(next) =>
                      commitDraftEdit((prev) => ({ ...prev, name: next }))
                    }
                    onUndo={
                      savedRuleset
                        ? () =>
                            commitDraftEdit((prev) => ({
                              ...prev,
                              name: savedRuleset.name,
                            }))
                        : undefined
                    }
                  />

                  <div
                    data-config-field="isActive"
                    className="ml-auto flex flex-wrap items-center gap-2"
                  >
                    {/* Clone Profile Popover */}
                    <Popover open={clonePopoverOpen} onOpenChange={setClonePopoverOpen}>
                      <PopoverTrigger
                        render={
                          <DeckButton
                            type="button"
                            variant="secondary"
                            size="md"
                            disabled={savingRuleset}
                          />
                        }
                      >
                        <Copy className="size-3.5" />
                        <span>Clone</span>
                      </PopoverTrigger>
                      <PopoverContent
                        align="end"
                        sideOffset={6}
                        className="z-[110] w-72 rounded-none border-2 border-[var(--spa-border-bright)] bg-[var(--spa-surface-bulkhead)] p-3 shadow-[4px_4px_0px_#000000]"
                      >
                        <div className="flex flex-col gap-2">
                          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                            [CLONE AS NEW PROFILE]
                          </div>
                          <input
                            type="text"
                            maxLength={96}
                            value={cloneName}
                            onChange={(e) => setCloneName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleCloneRuleset();
                              }
                            }}
                            placeholder={`${rulesetDraft.name} Copy`}
                            aria-label="Clone Profile Name"
                            className="spa-input-deck h-8 w-full px-2.5 text-xs"
                          />
                          <div className="flex items-center justify-end gap-1.5 pt-1">
                            <DeckButton
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setClonePopoverOpen(false)}
                            >
                              Cancel
                            </DeckButton>
                            <DeckButton
                              type="button"
                              variant="primary"
                              size="sm"
                              disabled={savingRuleset}
                              onClick={() => void handleCloneRuleset()}
                            >
                              <Plus className="size-3" />
                              <span>Create Clone</span>
                            </DeckButton>
                          </div>
                        </div>
                      </PopoverContent>
                    </Popover>

                    {!rulesetDraft.isActive ? (
                      <DeckButton
                        type="button"
                        variant="emerald"
                        size="md"
                        disabled={savingRuleset}
                        onClick={() => setConfirmAction('activate')}
                      >
                        <Check className="size-3.5" />
                        <span>Set Active</span>
                      </DeckButton>
                    ) : (
                      <span className="inline-flex h-8 items-center gap-1.5 px-2.5 rounded-none border-2 border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                        <Check className="size-3.5" />
                        <span>LIVE ACTIVE</span>
                      </span>
                    )}

                    {!rulesetDraft.isActive && (
                      <DeckIconButton
                        type="button"
                        variant="danger"
                        size="md"
                        disabled={savingRuleset}
                        ariaLabel="Delete Inactive Profile"
                        title="Delete Inactive Profile"
                        onClick={() => setConfirmAction('delete')}
                      >
                        <Trash2 className="size-3.5" />
                      </DeckIconButton>
                    )}
                  </div>
                </div>

                {/* Scrollable Ruleset Deck Body */}
                <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4">
                  <div className="max-w-7xl mx-auto w-full flex flex-col gap-4 pb-2">
                    {error && (
                      <TelemetryWell tone="danger" contentClassName="p-3 text-[#ffb4c2] text-xs">
                        {error}
                      </TelemetryWell>
                    )}

                    {/* 1. Core Deployment, Pacing & Cargo Laws */}
                    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                        <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                          1. Core Deployment, Pacing &amp; Cargo Laws
                        </h3>
                        <button
                          type="button"
                          onClick={() => updateNavRoute({ arenaConfigSubTab: 'modes' })}
                          className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--spa-cyan)] hover:underline underline-offset-2 cursor-pointer"
                        >
                          Economy, caps, timers &amp; win conditions live in Game Modes →
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                        <TacticalField
                          fieldId="squadCostMultiplier"
                          helpKey="squadCostMultiplier"
                          label="Squad Cost Mult"
                          dirty={rsDirty('squadCostMultiplier')}
                          delta={fmtRsDelta(savedRuleset?.squadCostMultiplier, rulesetDraft.squadCostMultiplier)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, squadCostMultiplier: savedRuleset.squadCostMultiplier })) : undefined}
                        >
                          <TacticalNumberInput
                            min={0.25}
                            max={3}
                            step={0.05}
                            fallback={1}
                            unit="×"
                            scrubbable
                            dirty={rsDirty('squadCostMultiplier')}
                            value={rulesetDraft.squadCostMultiplier}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, squadCostMultiplier: v }))}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="battalionCostMultiplier"
                          helpKey="battalionCostMultiplier"
                          label="Battalion Mult"
                          dirty={rsDirty('battalionCostMultiplier')}
                          delta={fmtRsDelta(savedRuleset?.battalionCostMultiplier, rulesetDraft.battalionCostMultiplier)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, battalionCostMultiplier: savedRuleset.battalionCostMultiplier })) : undefined}
                        >
                          <TacticalNumberInput
                            min={0.25}
                            max={3}
                            step={0.05}
                            fallback={1}
                            unit="×"
                            scrubbable
                            dirty={rsDirty('battalionCostMultiplier')}
                            value={rulesetDraft.battalionCostMultiplier}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, battalionCostMultiplier: v }))}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="deployCooldownTicks"
                          helpKey="deployCooldownTicks"
                          label="Deploy Cooldown"
                          dirty={rsDirty('deployCooldownTicks')}
                          delta={fmtRsDelta(savedRuleset?.deployCooldownTicks, rulesetDraft.deployCooldownTicks)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, deployCooldownTicks: savedRuleset.deployCooldownTicks })) : undefined}
                        >
                          <TacticalNumberInput
                            min={0}
                            max={120}
                            step={1}
                            fallback={0}
                            integer
                            unit="tks"
                            scrubbable
                            dirty={rsDirty('deployCooldownTicks')}
                            value={rulesetDraft.deployCooldownTicks}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, deployCooldownTicks: v }))}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="countdownSec"
                          helpKey="countdownSec"
                          label="Start Countdown"
                          dirty={rsDirty('countdownSec')}
                          delta={fmtRsDelta(savedRuleset?.countdownSec, rulesetDraft.countdownSec)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, countdownSec: savedRuleset.countdownSec })) : undefined}
                        >
                          <TacticalNumberInput
                            min={0}
                            max={30}
                            step={1}
                            fallback={0}
                            integer
                            unit="s"
                            scrubbable
                            dirty={rsDirty('countdownSec')}
                            value={rulesetDraft.countdownSec}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, countdownSec: v }))}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="targetClusterCount"
                          helpKey="targetClusterCount"
                          label="Fallback Clusters"
                          dirty={rsDirty('targetClusterCount')}
                          delta={fmtRsDelta(savedRuleset?.targetClusterCount, rulesetDraft.targetClusterCount)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, targetClusterCount: savedRuleset.targetClusterCount })) : undefined}
                        >
                          <TacticalNumberInput
                            min={1}
                            max={25}
                            step={1}
                            fallback={1}
                            integer
                            unit="cls"
                            scrubbable
                            dirty={rsDirty('targetClusterCount')}
                            value={rulesetDraft.targetClusterCount}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, targetClusterCount: v }))}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="cargoDropPct"
                          helpKey="cargoDropPct"
                          label="Cargo Drop Ratio"
                          dirty={rsDirty('cargoDropPct')}
                          delta={fmtRsDelta(savedRuleset?.cargoDropPct, rulesetDraft.cargoDropPct)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, cargoDropPct: savedRuleset.cargoDropPct })) : undefined}
                        >
                          <TacticalNumberInput
                            min={0}
                            max={1}
                            step={0.05}
                            fallback={0}
                            unit="0–1"
                            scrubbable
                            dirty={rsDirty('cargoDropPct')}
                            value={rulesetDraft.cargoDropPct}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, cargoDropPct: v }))}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="cargoDropTtlSec"
                          helpKey="cargoDropTtlSec"
                          label="Cargo Drop TTL"
                          dirty={rsDirty('cargoDropTtlSec')}
                          delta={fmtRsDelta(savedRuleset?.cargoDropTtlSec, rulesetDraft.cargoDropTtlSec)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, cargoDropTtlSec: savedRuleset.cargoDropTtlSec })) : undefined}
                        >
                          <TacticalNumberInput
                            min={5}
                            step={5}
                            fallback={5}
                            unit="s"
                            scrubbable
                            dirty={rsDirty('cargoDropTtlSec')}
                            value={rulesetDraft.cargoDropTtlSec}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, cargoDropTtlSec: v }))}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="fullCargoOffloadBonusPct"
                          helpKey="fullCargoOffloadBonusPct"
                          label="Full Load Bonus"
                          dirty={rsDirty('fullCargoOffloadBonusPct')}
                          delta={fmtRsDelta(savedRuleset?.fullCargoOffloadBonusPct, rulesetDraft.fullCargoOffloadBonusPct)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, fullCargoOffloadBonusPct: savedRuleset.fullCargoOffloadBonusPct })) : undefined}
                        >
                          <TacticalNumberInput
                            min={0}
                            max={2}
                            step={0.05}
                            fallback={0}
                            unit="×"
                            scrubbable
                            dirty={rsDirty('fullCargoOffloadBonusPct')}
                            value={rulesetDraft.fullCargoOffloadBonusPct}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, fullCargoOffloadBonusPct: v }))}
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="baseOffloadRadius"
                          helpKey="baseOffloadRadius"
                          label="Base Offload Rad"
                          dirty={rsDirty('baseOffloadRadius')}
                          delta={fmtRsDelta(savedRuleset?.baseOffloadRadius, rulesetDraft.baseOffloadRadius)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, baseOffloadRadius: savedRuleset.baseOffloadRadius })) : undefined}
                        >
                          <TacticalNumberInput
                            min={40}
                            step={5}
                            fallback={40}
                            unit="px"
                            scrubbable
                            dirty={rsDirty('baseOffloadRadius')}
                            value={rulesetDraft.baseOffloadRadius}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, baseOffloadRadius: v }))}
                          />
                        </TacticalField>
                      </div>
                    </section>

                    {/* 2. Rematch Lifecycle, Lobby Defaults & Background Music */}
                    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
                      <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] border-b-2 border-[var(--spa-border-dim)] pb-2">
                        2. Rematch Loop, Lobby Defaults &amp; Audio
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <TacticalField
                          fieldId="defaultArenaMapId"
                          helpKey="defaultArenaMapId"
                          label="Default Arena Map"
                          dirty={rsDirty('defaultArenaMapId')}
                          delta="MOD"
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, defaultArenaMapId: savedRuleset.defaultArenaMapId })) : undefined}
                        >
                          <TacticalSelect
                            size="sm"
                            searchable
                            dirty={rsDirty('defaultArenaMapId')}
                            value={String(rulesetDraft.defaultArenaMapId || 0)}
                            options={defaultMapOptions.map((o) => ({
                              value: o.value,
                              label: o.label,
                              colorDot: o.dotColor,
                            }))}
                            onValueChange={(val) =>
                              commitDraftEdit((p) => ({ ...p, defaultArenaMapId: Number(val) }))
                            }
                            ariaLabel="Default Arena Map"
                            accent="cyan"
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="rematchMapMode"
                          helpKey="rematchMapMode"
                          label="Rematch Map Behavior"
                          dirty={rsDirty('rematchMapMode')}
                          delta="MOD"
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, rematchMapMode: savedRuleset.rematchMapMode })) : undefined}
                        >
                          <TacticalSegmentedControl
                            value={rulesetDraft.rematchMapMode || 'same'}
                            onValueChange={(next) =>
                              commitDraftEdit((p) => ({ ...p, rematchMapMode: next }))
                            }
                            options={REMATCH_MAP_SEGMENTS}
                            accent="amber"
                            size="sm"
                            fullWidth
                            ariaLabel="Rematch Map Behavior"
                          />
                        </TacticalField>

                        <TacticalField
                          fieldId="rematchCountdownSec"
                          helpKey="rematchCountdownSec"
                          label="Rematch Countdown"
                          dirty={rsDirty('rematchCountdownSec')}
                          delta={fmtRsDelta(savedRuleset?.rematchCountdownSec, rulesetDraft.rematchCountdownSec)}
                          onUndo={savedRuleset ? () => commitDraftEdit((p) => ({ ...p, rematchCountdownSec: savedRuleset.rematchCountdownSec })) : undefined}
                        >
                          <TacticalNumberInput
                            min={0}
                            max={15}
                            step={1}
                            fallback={0}
                            integer
                            unit="s"
                            scrubbable
                            dirty={rsDirty('rematchCountdownSec')}
                            value={rulesetDraft.rematchCountdownSec}
                            onCommit={(v) => commitDraftEdit((p) => ({ ...p, rematchCountdownSec: v }))}
                          />
                        </TacticalField>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <TacticalSwitchRow
                          fieldId="allowInstantRematch"
                          helpKey="allowInstantRematch"
                          label="Allow Instant Rematch"
                          description="Enable post-match rematch vote & countdown"
                          size="sm"
                          accent="emerald"
                          checked={rulesetDraft.allowInstantRematch}
                          dirty={rsDirty('allowInstantRematch')}
                          baselineChecked={savedRuleset?.allowInstantRematch}
                          onCheckedChange={(checked) =>
                            commitDraftEdit((p) => ({ ...p, allowInstantRematch: checked }))
                          }
                          onUndo={
                            savedRuleset
                              ? () =>
                                  commitDraftEdit((p) => ({
                                    ...p,
                                    allowInstantRematch: savedRuleset.allowInstantRematch,
                                  }))
                              : undefined
                          }
                        />
                        <TacticalSwitchRow
                          fieldId="reloadConfigOnRematch"
                          helpKey="reloadConfigOnRematch"
                          label="Reload Live DB on Rematch"
                          description="Hot-reload ruleset, unit & resource caches between rounds"
                          size="sm"
                          accent="cyan"
                          checked={rulesetDraft.reloadConfigOnRematch}
                          dirty={rsDirty('reloadConfigOnRematch')}
                          baselineChecked={savedRuleset?.reloadConfigOnRematch}
                          onCheckedChange={(checked) =>
                            commitDraftEdit((p) => ({ ...p, reloadConfigOnRematch: checked }))
                          }
                          onUndo={
                            savedRuleset
                              ? () =>
                                  commitDraftEdit((p) => ({
                                    ...p,
                                    reloadConfigOnRematch: savedRuleset.reloadConfigOnRematch,
                                  }))
                              : undefined
                          }
                        />
                      </div>

                      {/* Background Music Combobox + Broadcast Audio Strip */}
                      <div className="pt-3 border-t-2 border-[var(--spa-border-dim)] flex flex-col gap-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10px]">
                          <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.1em] text-[var(--spa-emerald)] font-bold">
                            <Music className="size-3.5" />
                            <span>Background Music (BGM)</span>
                          </span>
                          <span className="text-[var(--spa-text-secondary)] spa-tabular">
                            {remoteBgmCount} MinIO/server track{remoteBgmCount === 1 ? '' : 's'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
                          <TacticalField
                            fieldId="bgmTrack"
                            helpKey="bgmTrack"
                            label="Default Arena Match BGM"
                            className="lg:col-span-6"
                            dirty={rsDirty('bgmTrack')}
                            delta="MOD"
                            onUndo={
                              savedRuleset
                                ? () =>
                                    commitDraftEdit((p) => ({
                                      ...p,
                                      bgmTrack: savedRuleset.bgmTrack,
                                    }))
                                : undefined
                            }
                          >
                            <div className="flex items-center gap-2">
                              <div className="flex-1 min-w-0">
                                <TacticalCombobox
                                  value={rulesetDraft.bgmTrack || BGM_TRACK_DEFAULT}
                                  onChange={(val) => {
                                    commitDraftEdit((p) => ({
                                      ...p,
                                      bgmTrack: val || BGM_TRACK_NONE,
                                    }));
                                  }}
                                  options={matchBgmComboboxOptions}
                                  allowClear={false}
                                  size="sm"
                                  dirty={rsDirty('bgmTrack')}
                                  searchPlaceholder="Filter BGM tracks..."
                                  ariaLabel="Default Arena Match BGM"
                                />
                              </div>
                              <DeckButton
                                type="button"
                                variant="emerald"
                                size="sm"
                                onClick={() => {
                                  useAdminAudioStore.getState().stop();
                                  setBgmPickerOpen(true);
                                }}
                                title="Upload new Opus BGM to MinIO or browse Music Library"
                              >
                                <UploadCloud className="size-3" />
                                <span>Upload / Pick</span>
                              </DeckButton>
                            </div>
                          </TacticalField>

                          <div className="lg:col-span-6">
                            <TacticalAudioStrip
                              src={activeBgmAudioSrc}
                              label={getBgmTrackLabel(rulesetDraft.bgmTrack)}
                              showRadioToggle={false}
                            />
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* 3. Deep Simulation & AI Tuning — Decomposed into 5 Sub-Decks */}
                    <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[var(--spa-border-dim)] pb-2">
                        <h3 className="font-display text-sm font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)]">
                          3. Simulation, Support, Cryo &amp; AI Scaling Tuning
                        </h3>
                        <InlineConfirmArm
                          iconOnly={false}
                          label="Reset Tuning"
                          confirmPrompt="RESET ALL 17?"
                          ariaLabel="Reset all 17 tuning parameters to defaults"
                          onConfirm={() => patchTuning(defaultSPATuningConfig())}
                        />
                      </div>

                      <div className="font-mono text-[10px] text-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)] border-2 border-[var(--spa-emerald)]/40 px-3 py-2">
                        [LOCKED LAW] Harvesters strictly mine their assigned resource class only,
                        fill to 100% cargo capacity before detaching from a node, and receive
                        active right-of-way from friendly ships while returning.
                      </div>

                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                        {/* Sub-deck 3A: Cargo Logistics */}
                        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
                          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)] border-b border-[var(--spa-border-dim)] pb-1.5">
                            [3A // CARGO LOGISTICS]
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <TacticalField
                              fieldId="cargoPickupRadius"
                              helpKey="cargoPickupRadius"
                              label="Cargo Pickup Rad"
                              dirty={tnDirty('cargoPickupRadius')}
                              delta={fmtRsDelta(savedRuleset?.tuning.cargoPickupRadius, rulesetDraft.tuning.cargoPickupRadius)}
                              onUndo={savedRuleset ? () => patchTuning({ cargoPickupRadius: savedRuleset.tuning.cargoPickupRadius }) : undefined}
                            >
                              <TacticalNumberInput
                                min={15}
                                max={200}
                                step={2}
                                fallback={52}
                                unit="px"
                                scrubbable
                                dirty={tnDirty('cargoPickupRadius')}
                                value={rulesetDraft.tuning.cargoPickupRadius}
                                onCommit={(v) => patchTuning({ cargoPickupRadius: v })}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="cargoSeekRange"
                              helpKey="cargoSeekRange"
                              label="Cargo Seek Range"
                              dirty={tnDirty('cargoSeekRange')}
                              delta={fmtRsDelta(savedRuleset?.tuning.cargoSeekRange, rulesetDraft.tuning.cargoSeekRange)}
                              onUndo={savedRuleset ? () => patchTuning({ cargoSeekRange: savedRuleset.tuning.cargoSeekRange }) : undefined}
                            >
                              <TacticalNumberInput
                                min={100}
                                max={4000}
                                step={50}
                                fallback={950}
                                unit="px"
                                scrubbable
                                dirty={tnDirty('cargoSeekRange')}
                                value={rulesetDraft.tuning.cargoSeekRange}
                                onCommit={(v) => patchTuning({ cargoSeekRange: v })}
                              />
                            </TacticalField>
                          </div>
                        </div>

                        {/* Sub-deck 3B: Rally & Repair */}
                        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
                          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-emerald)] border-b border-[var(--spa-border-dim)] pb-1.5">
                            [3B // RALLY &amp; REPAIR]
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <TacticalField
                              fieldId="rallyAuraRegenPerSec"
                              helpKey="rallyAuraRegenPerSec"
                              label="Ship Rally Regen"
                              dirty={tnDirty('rallyAuraRegenPerSec')}
                              delta={fmtRsDelta(savedRuleset?.tuning.rallyAuraRegenPerSec, rulesetDraft.tuning.rallyAuraRegenPerSec)}
                              onUndo={savedRuleset ? () => patchTuning({ rallyAuraRegenPerSec: savedRuleset.tuning.rallyAuraRegenPerSec }) : undefined}
                            >
                              <TacticalNumberInput
                                min={0}
                                max={200}
                                step={1}
                                fallback={0}
                                unit="sh/s"
                                scrubbable
                                dirty={tnDirty('rallyAuraRegenPerSec')}
                                value={rulesetDraft.tuning.rallyAuraRegenPerSec}
                                onCommit={(v) => patchTuning({ rallyAuraRegenPerSec: v })}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="baseRallyRegenPerSec"
                              helpKey="baseRallyRegenPerSec"
                              label="Base Rally Regen"
                              dirty={tnDirty('baseRallyRegenPerSec')}
                              delta={fmtRsDelta(savedRuleset?.tuning.baseRallyRegenPerSec, rulesetDraft.tuning.baseRallyRegenPerSec)}
                              onUndo={savedRuleset ? () => patchTuning({ baseRallyRegenPerSec: savedRuleset.tuning.baseRallyRegenPerSec }) : undefined}
                            >
                              <TacticalNumberInput
                                min={0}
                                max={200}
                                step={1}
                                fallback={0}
                                unit="sh/s"
                                scrubbable
                                dirty={tnDirty('baseRallyRegenPerSec')}
                                value={rulesetDraft.tuning.baseRallyRegenPerSec}
                                onCommit={(v) => patchTuning({ baseRallyRegenPerSec: v })}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="repairSupplyMax"
                              helpKey="repairSupplyMax"
                              label="Repair Supply Max"
                              dirty={tnDirty('repairSupplyMax')}
                              delta={fmtRsDelta(savedRuleset?.tuning.repairSupplyMax, rulesetDraft.tuning.repairSupplyMax)}
                              onUndo={savedRuleset ? () => patchTuning({ repairSupplyMax: savedRuleset.tuning.repairSupplyMax }) : undefined}
                            >
                              <TacticalNumberInput
                                min={50}
                                max={5000}
                                step={50}
                                fallback={600}
                                unit="hp"
                                scrubbable
                                dirty={tnDirty('repairSupplyMax')}
                                value={rulesetDraft.tuning.repairSupplyMax}
                                onCommit={(v) => patchTuning({ repairSupplyMax: v })}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="healingRebindRange"
                              helpKey="healingRebindRange"
                              label="Heal Rebind Range"
                              dirty={tnDirty('healingRebindRange')}
                              delta={fmtRsDelta(savedRuleset?.tuning.healingRebindRange ?? 650, rulesetDraft.tuning.healingRebindRange ?? 650)}
                              onUndo={savedRuleset ? () => patchTuning({ healingRebindRange: savedRuleset.tuning.healingRebindRange ?? 650 }) : undefined}
                            >
                              <TacticalNumberInput
                                min={100}
                                max={3000}
                                step={50}
                                fallback={650}
                                unit="px"
                                scrubbable
                                dirty={tnDirty('healingRebindRange')}
                                value={rulesetDraft.tuning.healingRebindRange ?? 650}
                                onCommit={(v) => patchTuning({ healingRebindRange: v })}
                              />
                            </TacticalField>
                          </div>
                        </div>

                        {/* Sub-deck 3C: Cryo Physics */}
                        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
                          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)] border-b border-[var(--spa-border-dim)] pb-1.5">
                            [3C // CRYO PHYSICS]
                          </div>
                          <div className="flex flex-col gap-2.5">
                            <TacticalSliderField
                              fieldId="cryoDamageMult"
                              helpKey="cryoDamageMult"
                              label="Cryo Cloud Damage Mult"
                              min={0.1}
                              max={5}
                              step={0.1}
                              unit="×"
                              accent="cyan"
                              dirty={tnDirty('cryoDamageMult')}
                              delta={fmtRsDelta(savedRuleset?.tuning.cryoDamageMult, rulesetDraft.tuning.cryoDamageMult)}
                              onUndo={savedRuleset ? () => patchTuning({ cryoDamageMult: savedRuleset.tuning.cryoDamageMult }) : undefined}
                              value={rulesetDraft.tuning.cryoDamageMult}
                              onChange={(v) => patchTuning({ cryoDamageMult: v })}
                            />

                            <TacticalSliderField
                              fieldId="cryoBaseDamageMult"
                              helpKey="cryoBaseDamageMult"
                              label="Cryo vs Base Damage Mult"
                              min={0}
                              max={2}
                              step={0.05}
                              unit="×"
                              accent="cyan"
                              dirty={tnDirty('cryoBaseDamageMult')}
                              delta={fmtRsDelta(savedRuleset?.tuning.cryoBaseDamageMult, rulesetDraft.tuning.cryoBaseDamageMult)}
                              onUndo={savedRuleset ? () => patchTuning({ cryoBaseDamageMult: savedRuleset.tuning.cryoBaseDamageMult }) : undefined}
                              value={rulesetDraft.tuning.cryoBaseDamageMult}
                              onChange={(v) => patchTuning({ cryoBaseDamageMult: v })}
                            />

                            <TacticalSliderField
                              fieldId="cryoMinSpeedFloor"
                              helpKey="cryoMinSpeedFloor"
                              label="Cryo Min Speed Floor"
                              min={0.05}
                              max={0.95}
                              step={0.05}
                              unit="×"
                              accent="cyan"
                              dirty={tnDirty('cryoMinSpeedFloor')}
                              delta={fmtRsDelta(savedRuleset?.tuning.cryoMinSpeedFloor, rulesetDraft.tuning.cryoMinSpeedFloor)}
                              onUndo={savedRuleset ? () => patchTuning({ cryoMinSpeedFloor: savedRuleset.tuning.cryoMinSpeedFloor }) : undefined}
                              value={rulesetDraft.tuning.cryoMinSpeedFloor}
                              onChange={(v) => patchTuning({ cryoMinSpeedFloor: v })}
                            />
                          </div>
                        </div>

                        {/* Sub-deck 3D: Arena Geometry & Timers */}
                        <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
                          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-text-secondary)] border-b border-[var(--spa-border-dim)] pb-1.5">
                            [3D // ARENA GEOMETRY &amp; TIMERS]
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <TacticalField
                              fieldId="squadLeashRadius"
                              helpKey="squadLeashRadius"
                              label="Squad Leash Rad"
                              dirty={tnDirty('squadLeashRadius')}
                              delta={fmtRsDelta(savedRuleset?.tuning.squadLeashRadius, rulesetDraft.tuning.squadLeashRadius)}
                              onUndo={savedRuleset ? () => patchTuning({ squadLeashRadius: savedRuleset.tuning.squadLeashRadius }) : undefined}
                            >
                              <TacticalNumberInput
                                min={60}
                                max={800}
                                step={10}
                                fallback={210}
                                unit="px"
                                scrubbable
                                dirty={tnDirty('squadLeashRadius')}
                                value={rulesetDraft.tuning.squadLeashRadius}
                                onCommit={(v) => patchTuning({ squadLeashRadius: v })}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="cornerBaseMargin"
                              helpKey="cornerBaseMargin"
                              label="Base Anchor Inset"
                              dirty={tnDirty('cornerBaseMargin')}
                              delta={fmtRsDelta(savedRuleset?.tuning.cornerBaseMargin, rulesetDraft.tuning.cornerBaseMargin)}
                              onUndo={savedRuleset ? () => patchTuning({ cornerBaseMargin: savedRuleset.tuning.cornerBaseMargin }) : undefined}
                            >
                              <TacticalNumberInput
                                min={80}
                                max={420}
                                step={5}
                                fallback={175}
                                unit="px"
                                scrubbable
                                dirty={tnDirty('cornerBaseMargin')}
                                value={rulesetDraft.tuning.cornerBaseMargin}
                                onCommit={(v) => patchTuning({ cornerBaseMargin: v })}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="openingWindowSec"
                              helpKey="openingWindowSec"
                              label="AI Opening Window"
                              dirty={tnDirty('openingWindowSec')}
                              delta={fmtRsDelta(savedRuleset?.tuning.openingWindowSec, rulesetDraft.tuning.openingWindowSec)}
                              onUndo={savedRuleset ? () => patchTuning({ openingWindowSec: savedRuleset.tuning.openingWindowSec }) : undefined}
                            >
                              <TacticalNumberInput
                                min={0}
                                max={300}
                                step={5}
                                fallback={0}
                                integer
                                unit="s"
                                scrubbable
                                dirty={tnDirty('openingWindowSec')}
                                value={rulesetDraft.tuning.openingWindowSec}
                                onCommit={(v) => patchTuning({ openingWindowSec: v })}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="multiplayerReadyTimerSec"
                              helpKey="multiplayerReadyTimerSec"
                              label="MP Ready Timer"
                              dirty={tnDirty('multiplayerReadyTimerSec')}
                              delta={fmtRsDelta(savedRuleset?.tuning.multiplayerReadyTimerSec ?? 45, rulesetDraft.tuning.multiplayerReadyTimerSec ?? 45)}
                              onUndo={savedRuleset ? () => patchTuning({ multiplayerReadyTimerSec: savedRuleset.tuning.multiplayerReadyTimerSec ?? 45 }) : undefined}
                            >
                              <TacticalNumberInput
                                min={5}
                                max={300}
                                step={5}
                                fallback={45}
                                integer
                                unit="s"
                                scrubbable
                                dirty={tnDirty('multiplayerReadyTimerSec')}
                                value={rulesetDraft.tuning.multiplayerReadyTimerSec ?? 45}
                                onCommit={(v) => patchTuning({ multiplayerReadyTimerSec: v })}
                              />
                            </TacticalField>
                          </div>
                        </div>

                        {/* Sub-deck 3E: AI Difficulty Curves (Full Width) */}
                        <div className="lg:col-span-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
                          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-amber-hot)] border-b border-[var(--spa-border-dim)] pb-1.5">
                            [3E // AI DIFFICULTY CURVES]
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                            <TacticalSliderField
                              fieldId="capitalClinchHoldPct"
                              helpKey="capitalClinchHoldPct"
                              label="AI Capital Clinch Hold"
                              min={0.5}
                              max={1}
                              step={0.05}
                              unit="ratio"
                              accent="amber"
                              dirty={tnDirty('capitalClinchHoldPct')}
                              delta={fmtRsDelta(savedRuleset?.tuning.capitalClinchHoldPct, rulesetDraft.tuning.capitalClinchHoldPct)}
                              onUndo={savedRuleset ? () => patchTuning({ capitalClinchHoldPct: savedRuleset.tuning.capitalClinchHoldPct }) : undefined}
                              value={rulesetDraft.tuning.capitalClinchHoldPct}
                              onChange={(v) => patchTuning({ capitalClinchHoldPct: v })}
                            />

                            <TacticalSliderField
                              fieldId="recruitIntervalMult"
                              helpKey="recruitIntervalMult"
                              label="Recruit Decision Pace"
                              min={0.3}
                              max={3}
                              step={0.05}
                              unit="×"
                              accent="amber"
                              dirty={tnDirty('recruitIntervalMult')}
                              delta={fmtRsDelta(savedRuleset?.tuning.recruitIntervalMult, rulesetDraft.tuning.recruitIntervalMult)}
                              onUndo={savedRuleset ? () => patchTuning({ recruitIntervalMult: savedRuleset.tuning.recruitIntervalMult }) : undefined}
                              value={rulesetDraft.tuning.recruitIntervalMult}
                              onChange={(v) => patchTuning({ recruitIntervalMult: v })}
                            />

                            <TacticalSliderField
                              fieldId="tacticianIntervalMult"
                              helpKey="tacticianIntervalMult"
                              label="Tactician Decision Pace"
                              min={0.3}
                              max={3}
                              step={0.05}
                              unit="×"
                              accent="amber"
                              dirty={tnDirty('tacticianIntervalMult')}
                              delta={fmtRsDelta(savedRuleset?.tuning.tacticianIntervalMult, rulesetDraft.tuning.tacticianIntervalMult)}
                              onUndo={savedRuleset ? () => patchTuning({ tacticianIntervalMult: savedRuleset.tuning.tacticianIntervalMult }) : undefined}
                              value={rulesetDraft.tuning.tacticianIntervalMult}
                              onChange={(v) => patchTuning({ tacticianIntervalMult: v })}
                            />

                            <TacticalSliderField
                              fieldId="corsairIntervalMult"
                              helpKey="corsairIntervalMult"
                              label="Corsair Decision Pace"
                              min={0.3}
                              max={3}
                              step={0.05}
                              unit="×"
                              accent="amber"
                              dirty={tnDirty('corsairIntervalMult')}
                              delta={fmtRsDelta(savedRuleset?.tuning.corsairIntervalMult, rulesetDraft.tuning.corsairIntervalMult)}
                              onUndo={savedRuleset ? () => patchTuning({ corsairIntervalMult: savedRuleset.tuning.corsairIntervalMult }) : undefined}
                              value={rulesetDraft.tuning.corsairIntervalMult}
                              onChange={(v) => patchTuning({ corsairIntervalMult: v })}
                            />
                          </div>
                        </div>

                        {/* Sub-deck 3F: Global Network & Interpolation Safety Bounds (Full Width) */}
                        <div className="lg:col-span-2 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] p-3 flex flex-col gap-2.5">
                          <div className="flex items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-1.5">
                            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--spa-cyan)]">
                              [3F // NETWORK &amp; INTERPOLATION BOUNDS]
                            </span>
                            <span className="font-mono text-[9px] text-[var(--spa-text-muted)] uppercase">
                              Authoritative clamp for all client smoothing modes
                            </span>
                          </div>
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                            <TacticalField
                              fieldId="broadcastHz"
                              helpKey="broadcastHz"
                              label="Snapshot Broadcast Rate"
                              dirty={tnDirty('broadcastHz')}
                              delta={fmtRsDelta(savedRuleset?.tuning.broadcastHz ?? 30, rulesetDraft.tuning.broadcastHz ?? 30)}
                              onUndo={savedRuleset ? () => patchTuning({ broadcastHz: savedRuleset.tuning.broadcastHz ?? 30 }) : undefined}
                            >
                              <TacticalNumberInput
                                min={10}
                                max={30}
                                step={1}
                                fallback={30}
                                integer
                                unit="Hz"
                                scrubbable
                                dirty={tnDirty('broadcastHz')}
                                value={rulesetDraft.tuning.broadcastHz ?? 30}
                                onCommit={(v) => patchTuning({ broadcastHz: Math.max(10, Math.min(30, Math.round(v))) })}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="minRenderDelayMs"
                              helpKey="minRenderDelayMs"
                              label="Min Client Render Delay"
                              dirty={tnDirty('minRenderDelayMs')}
                              delta={fmtRsDelta(savedRuleset?.tuning.minRenderDelayMs ?? 65, rulesetDraft.tuning.minRenderDelayMs ?? 65)}
                              onUndo={savedRuleset ? () => patchTuning({ minRenderDelayMs: savedRuleset.tuning.minRenderDelayMs ?? 65 }) : undefined}
                            >
                              <TacticalNumberInput
                                min={30}
                                max={250}
                                step={5}
                                fallback={65}
                                integer
                                unit="ms"
                                scrubbable
                                dirty={tnDirty('minRenderDelayMs')}
                                value={rulesetDraft.tuning.minRenderDelayMs ?? 65}
                                onCommit={(v) => {
                                  const nextMin = Math.max(30, Math.min(250, Math.round(v)));
                                  const curMax = rulesetDraft.tuning.maxRenderDelayMs ?? 200;
                                  patchTuning({
                                    minRenderDelayMs: nextMin,
                                    maxRenderDelayMs: Math.max(curMax, nextMin),
                                  });
                                }}
                              />
                            </TacticalField>

                            <TacticalField
                              fieldId="maxRenderDelayMs"
                              helpKey="maxRenderDelayMs"
                              label="Max Client Render Delay"
                              dirty={tnDirty('maxRenderDelayMs')}
                              delta={fmtRsDelta(savedRuleset?.tuning.maxRenderDelayMs ?? 200, rulesetDraft.tuning.maxRenderDelayMs ?? 200)}
                              onUndo={savedRuleset ? () => patchTuning({ maxRenderDelayMs: savedRuleset.tuning.maxRenderDelayMs ?? 200 }) : undefined}
                            >
                              <TacticalNumberInput
                                min={65}
                                max={400}
                                step={5}
                                fallback={200}
                                integer
                                unit="ms"
                                scrubbable
                                dirty={tnDirty('maxRenderDelayMs')}
                                value={rulesetDraft.tuning.maxRenderDelayMs ?? 200}
                                onCommit={(v) => {
                                  const curMin = rulesetDraft.tuning.minRenderDelayMs ?? 65;
                                  const nextMax = Math.max(curMin, Math.min(400, Math.round(v)));
                                  patchTuning({ maxRenderDelayMs: nextMax });
                                }}
                              />
                            </TacticalField>
                          </div>
                        </div>
                      </div>
                    </section>
                  </div>
                </div>

                {/* Docked Broadcast Deck Commit Bar */}
                <WorkbenchCommitBar
                  alwaysVisible
                  dirtyCount={dirtyFieldCount}
                  saving={savingRuleset}
                  statusMessage={rulesetMsg}
                  errorMessage={rulesetErr}
                  onDismissToast={() => {
                    setRulesetMsg(null);
                    setRulesetErr(null);
                  }}
                  canUndo={draftStack.canUndo}
                  onUndo={() => draftStack.undo()}
                  onDiscard={handleDiscardRuleset}
                  onCommit={() => void handleSaveRuleset()}
                  commitLabel="COMMIT RULESET"
                  hotkeysDisabled={anyModalOpen || clonePopoverOpen}
                />
              </div>
            ) : activeTab === 'rulesets' && arenaConfigSubTab === 'modes' && spaAdminConfig ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SPAGameModesEditor
                  gameModes={spaAdminConfig.gameModes ?? []}
                  units={spaAdminConfig.units}
                  onModesChanged={refreshConfig}
                />
              </div>
            ) : activeTab === 'resources' && spaAdminConfig ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SpacePiratesArenaResourcesEditor
                  resources={spaAdminConfig.resources}
                  units={spaAdminConfig.units}
                  onDirtyCountChange={setDirtyResCount}
                  onConfigChanged={refreshConfig}
                />
              </div>
            ) : activeTab === 'lore-ai' && spaAdminConfig ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SpacePiratesArenaLoreAIEditor
                  units={spaAdminConfig.units}
                  squadCostMultiplier={spaAdminConfig.ruleset.squadCostMultiplier}
                  activeSection={navRoute.loreSubTab}
                  onSectionChange={(loreSubTab) => updateNavRoute({ loreSubTab })}
                  activePilotSubTab={navRoute.pilotSubTab}
                />
              </div>
            ) : activeTab === 'store' && spaAdminConfig ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SPAStorefrontAdminPanel />
              </div>
            ) : activeTab === 'media' && spaAdminConfig ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SPAMediaLibraryPanel category={navRoute.mediaCategory} />
              </div>
            ) : activeTab === 'login-spread' ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SPALoginSpreadPanel />
              </div>
            ) : activeTab === 'ui-kits' ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SPAUiKitPanel />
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
              <div className="py-16 text-center text-xs font-mono text-[var(--spa-text-secondary)]">
                {loading
                  ? "Loading Space Pirate's Arena database configuration..."
                  : 'No configuration loaded.'}
              </div>
            ) : (
              <>

                {/* TAB 4: PER-MAP FLOATING SPAWN POOLS */}
                {activeTab === 'spawn-pools' && (
                  <section className="spa-surface-telemetry spa-chamfer-sm p-4">
                    <SpacePiratesArenaMapPoolPanel onChanged={() => void refreshConfig()} />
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
          availableModes={spaAdminConfig?.gameModes}
        />

        <MediaPickerModal
          open={bgmPickerOpen}
          initialCategory="music"
          title="Select or Upload Arena Match BGM"
          currentValue={rulesetDraft?.bgmTrack || BGM_TRACK_DEFAULT}
          onSelect={(asset) => {
            if (rulesetDraft) {
              commitDraftEdit((p) => ({ ...p, bgmTrack: asset.filePath }));
            }
          }}
          onClose={() => setBgmPickerOpen(false)}
        />

        <AdminConfirmDialog
          open={confirmAction === 'delete' && Boolean(rulesetDraft)}
          accent="danger"
          title="Delete Inactive Ruleset Profile"
          description="Permanently delete this inactive ruleset profile from PostgreSQL. Live matches will not be affected."
          impactItems={
            rulesetDraft
              ? [
                  { label: 'Profile Name', value: rulesetDraft.name, tone: 'danger' },
                  { label: 'Ruleset ID', value: `#${rulesetDraft.rulesetId}` },
                ]
              : undefined
          }
          confirmLabel="Delete Profile"
          busy={savingRuleset}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => void handleDeleteRuleset()}
        />

        <AdminConfirmDialog
          open={confirmAction === 'activate' && Boolean(rulesetDraft)}
          accent="amber"
          title="Activate Live Arena Ruleset"
          description="Switch the live Arena server ruleset to this profile. Applies immediately to new matches and next rematches."
          impactItems={
            rulesetDraft && spaAdminConfig
              ? [
                  { label: 'Current Live', value: spaAdminConfig.ruleset.name },
                  { label: 'New Live', value: rulesetDraft.name, tone: 'emerald' },
                  ...(rulesetDirty
                    ? [
                        {
                          label: 'Unsaved Draft Note',
                          value: `${dirtyFieldCount} uncommitted local edits will remain in draft`,
                          tone: 'amber' as const,
                        },
                      ]
                    : []),
                ]
              : undefined
          }
          confirmLabel="Activate Profile"
          busy={savingRuleset}
          onCancel={() => setConfirmAction(null)}
          onConfirm={() => void handleActivateRuleset()}
        />

        <UnsavedChangesGuardDialog
          open={pendingRulesetId !== null}
          title="Unsaved Ruleset Changes"
          description={`Ruleset "${rulesetDraft?.name || 'Profile'}" has ${dirtyFieldCount} uncommitted ${dirtyFieldCount === 1 ? 'change' : 'changes'}. Save or discard before switching profiles?`}
          saving={savingRuleset}
          onCancel={() => setPendingRulesetId(null)}
          onDiscardAndContinue={() => {
            const target = pendingRulesetId;
            setPendingRulesetId(null);
            if (target !== null) {
              setSelectedRulesetId(target);
              setRulesetMsg(null);
              setRulesetErr(null);
            }
          }}
          onSaveAndContinue={async () => {
            const target = pendingRulesetId;
            const ok = await handleSaveRuleset();
            if (ok && target !== null) {
              setPendingRulesetId(null);
              setSelectedRulesetId(target);
            }
          }}
        />
      </div>
    </TooltipProvider>
  );
};
