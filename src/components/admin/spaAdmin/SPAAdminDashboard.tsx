// src/components/admin/spaAdmin/SPAAdminDashboard.tsx
// Full-width Space Pirate's Arena Database-Driven Admin Workbench Shell Orchestrator.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  ChevronRight,
  Menu,
  RefreshCw,
  Search,
} from 'lucide-react';
import { useHotkeys } from 'react-hotkeys-hook';
import type { AdminConfigTab } from '../../../constants/variableDocs';
import {
  useNavigationGuard,
  useShellStore,
  useSubmodeTag,
} from '../../../config/shellStore';
import { MapDefinition, fetchMaps } from '../../../services/mapService';
import {
  LoreAISnapshot,
  SPAAdminConfigResponse,
  adminFetchSPAConfig,
  fetchSPALoreAI,
} from '../../../services/spaService';
import {
  PlayerSession,
  isDevTesterOrAdminRole,
  isHouseAdminRole,
} from '../../../services/walletService';
import { useDiagnosticsModalStore } from '../../../services/diagnosticsCollector';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import type { DeckOpsSuiteId } from '../../common/DeckOpsSwitcher';
import { useVariableInfoStore } from '../../common/VariableInfoModal';
import {
  AdminEngineeringRail,
  AdminNavDrawer,
  type AdminNavRoute,
  getAdminBreadcrumb,
  getAdminSubmodeLabel,
} from './AdminNavDrawer';
import { EngineeringBayBackdrop, EngineeringSuitePills } from '../ui';
import { SPAGameModesEditor } from '../gameModes';
import { SPALoginSpreadPanel } from '../panels/SPALoginSpreadPanel';
import { SPAPilotCreatorPanel } from '../pilotCreator';
import { SPAStorefrontAdminPanel } from '../panels/SPAStorefrontAdminPanel';
import { SpacePiratesArenaLoreHierarchyPanel } from '../panels/SpacePiratesArenaLoreHierarchyPanel';
import { SpacePiratesArenaMapPoolPanel } from '../panels/SpacePiratesArenaMapPoolPanel';
import { SpacePiratesArenaResourcesEditor } from '../panels/SpacePiratesArenaResourcesEditor';
import { SpacePiratesArenaUnitsEditor } from '../unitsEditor';
import { RulesetEditorPanel } from './rulesets/RulesetEditorPanel';

export interface SPAAdminDashboardProps {
  player: PlayerSession;
  backLabel?: string;
  onBackToMenu: () => void;
  onSelectSuite?: (suite: DeckOpsSuiteId) => void;
}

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
    loreSubTab: 'pilots',
    pilotSubTab: 'editor',
  });
  const [loreSnapshot, setLoreSnapshot] = useState<LoreAISnapshot>({
    planets: [],
    nations: [],
    navies: [],
    ranks: [],
    commanders: [],
  });
  const [loreBusy, setLoreBusy] = useState<boolean>(false);
  const [loreMsg, setLoreMsg] = useState<string | null>(null);
  const [loreErr, setLoreErr] = useState<string | null>(null);
  const loreLoadedRef = useRef<boolean>(false);

  const [navDrawerOpen, setNavDrawerOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Dirty & modal state reported from child workspaces (for header badges, nav guard & hotkeys)
  const [rulesetDirtyInfo, setRulesetDirtyInfo] = useState<{
    count: number;
    draftName: string;
  }>({ count: 0, draftName: '' });
  const [rulesetModalOpen, setRulesetModalOpen] = useState<boolean>(false);
  const [dirtyResCount, setDirtyResCount] = useState<number>(0);
  const [dirtyUnitCount, setDirtyUnitCount] = useState<number>(0);

  const activeTab = navRoute.tab;
  const arenaConfigSubTab = navRoute.arenaConfigSubTab;

  const updateNavRoute = useCallback((patch: Partial<AdminNavRoute>) => {
    setNavRoute((prev) => ({ ...prev, ...patch }));
  }, []);

  const openGameModes = useCallback(() => {
    updateNavRoute({ tab: 'rulesets', arenaConfigSubTab: 'modes' });
  }, [updateNavRoute]);

  useEffect(() => {
    if (navRoute.tab !== 'lore-ai' || loreLoadedRef.current) return;
    loreLoadedRef.current = true;
    void fetchSPALoreAI()
      .then((snap) => setLoreSnapshot(snap))
      .catch((err) => {
        loreLoadedRef.current = false;
        setLoreErr(err instanceof Error ? err.message : 'Failed to load Lore Hierarchy');
      });
  }, [navRoute.tab]);

  useEffect(() => {
    if (activeTab !== 'resources') {
      setDirtyResCount(0);
    }
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'rulesets' || arenaConfigSubTab !== 'rulesets') {
      setRulesetDirtyInfo({ count: 0, draftName: '' });
      setRulesetModalOpen(false);
    }
  }, [activeTab, arenaConfigSubTab]);

  const openSearch = useVariableInfoStore((s) => s.openSearch);
  const isAdmin = isHouseAdminRole(player.role);
  const canAuthor = isDevTesterOrAdminRole(player.role);

  useSubmodeTag(getAdminSubmodeLabel(navRoute));

  const applyAdminConfigTabRoute = useCallback(
    (next: AdminConfigTab) => {
      if (next === 'dev-tuning') {
        onSelectSuite?.('developer-settings');
        return;
      }
      if (next === 'campaign') {
        onSelectSuite?.('campaign-builder');
        return;
      }
      if (next === 'game-modes') {
        setNavRoute((prev) => ({ ...prev, tab: 'rulesets', arenaConfigSubTab: 'modes' as const }));
        return;
      }
      if (next === 'pilot-creator') {
        setNavRoute((prev) => ({
          ...prev,
          tab: 'lore-ai',
          loreSubTab: 'pilots' as const,
          pilotSubTab: 'catalog' as const,
        }));
        return;
      }
      if (next === 'cosmetic-kits') {
        setNavRoute((prev) => ({
          ...prev,
          tab: 'lore-ai',
          loreSubTab: 'pilots' as const,
          pilotSubTab: 'editor' as const,
        }));
        return;
      }
      if (next === 'storefront-ops') {
        setNavRoute((prev) => ({
          ...prev,
          tab: 'store',
        }));
        return;
      }
      setNavRoute((prev) => ({
        ...prev,
        tab: next,
        ...(next === 'rulesets' ? { arenaConfigSubTab: 'rulesets' as const } : {}),
        ...(next === 'lore-ai' ? { loreSubTab: 'lore' as const } : {}),
      }));
    },
    [onSelectSuite]
  );

  const applyAdminConfigTabRouteRef = useRef(applyAdminConfigTabRoute);
  applyAdminConfigTabRouteRef.current = applyAdminConfigTabRoute;

  const stableAdminTabBridge = useCallback((next: AdminConfigTab) => {
    applyAdminConfigTabRouteRef.current(next);
  }, []);

  // Consume cross-suite Jump-to-Tab intent (e.g. from DeveloperSettingsDashboard -> SPAAdminDashboard)
  const pendingAdminTab = useShellStore((s) => s.pendingAdminTab);
  const setAdminTabBridge = useShellStore((s) => s.setAdminTabBridge);
  useEffect(() => {
    if (!pendingAdminTab) return;
    useShellStore.getState().setPendingAdminTab(null);
    if (pendingAdminTab !== 'dev-tuning') {
      applyAdminConfigTabRouteRef.current(pendingAdminTab);
    }
  }, [pendingAdminTab]);

  // Bridge shell-mounted VariableInfoModal "Jump to Tab" navigation into this workbench
  const configTab: AdminConfigTab | undefined =
    activeTab === 'store' || activeTab === 'login-spread'
      ? 'storefront-ops'
      : activeTab === 'rulesets' && arenaConfigSubTab === 'modes'
        ? 'game-modes'
        : activeTab === 'lore-ai' && navRoute.loreSubTab === 'pilots'
          ? 'pilot-creator'
          : activeTab;

  useEffect(() => {
    setAdminTabBridge(configTab, stableAdminTabBridge);
  }, [configTab, setAdminTabBridge, stableAdminTabBridge]);

  useEffect(() => {
    return () => {
      setAdminTabBridge(undefined, null);
    };
  }, [setAdminTabBridge]);

  // Warn via GlobalNavHeader guard if Ruleset, Resource, or Unit drafts have unsaved edits
  useNavigationGuard('spa-admin', () => {
    const dirtyAreas: string[] = [];
    if (rulesetDirtyInfo.count > 0) {
      dirtyAreas.push(`Ruleset "${rulesetDirtyInfo.draftName || 'Profile'}"`);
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

  const anyModalOpen = navDrawerOpen || rulesetModalOpen;

  // Ctrl+K / Cmd+K opens the Admin Config Search Engine from any tab
  useHotkeys(
    'mod+k',
    () => {
      openSearch('all');
    },
    {
      enabled: canAuthor && !anyModalOpen,
      preventDefault: true,
      enableOnFormTags: true,
      ignoreEventWhen: (e) => e.repeat,
    }
  );

  const refreshConfig = useCallback(async () => {
    if (!canAuthor) return;
    setLoading(true);
    setError(null);
    try {
      const [spaCfg, maps] = await Promise.all([
        adminFetchSPAConfig(),
        fetchMaps('arena').catch(() => [] as MapDefinition[]),
      ]);
      setSpaAdminConfig(spaCfg);
      setArenaMaps(maps);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load Space Pirate's Arena admin config"
      );
    } finally {
      setLoading(false);
    }
  }, [canAuthor]);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  if (!canAuthor) {
    return (
      <div className="relative h-full w-full bg-[#06070a] text-[var(--spa-text-primary)] flex flex-col items-center justify-center gap-4 p-6">
        <div className="text-[var(--spa-danger)] font-display text-xl font-bold uppercase tracking-wider">
          Authoring Access Required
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
                onClick={() => void refreshConfig()}
                className="h-7 bg-[var(--spa-border-dim)]"
                title="Reload SPA Admin configuration"
              >
                <RefreshCw className={`size-3 ${loading ? 'animate-spin' : ''}`} />
              </ChamferButton>

              {activeTab === 'rulesets' &&
                arenaConfigSubTab === 'rulesets' &&
                rulesetDirtyInfo.count > 0 && (
                  <Badge
                    variant="outline"
                    className="h-7 rounded-none px-2 font-mono text-[10px] border-[var(--spa-amber)] bg-[var(--spa-amber-dim)] text-[var(--spa-amber-hot)] spa-tabular"
                  >
                    {rulesetDirtyInfo.count} Dirty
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
          isAdmin={isAdmin}
        />

        {/* Viewport-Locked Engineering Bay Split: Docked 52px/260px Rail + Active Workspace */}
        <div className="relative z-10 flex-1 min-h-0 w-full flex overflow-hidden">
          <AdminEngineeringRail
            expanded={railExpanded}
            onToggleExpanded={() => setRailExpanded((v) => !v)}
            route={navRoute}
            onSelectRoute={updateNavRoute}
            isAdmin={isAdmin}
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
                    resources={spaAdminConfig.resources}
                    defaultArenaMapId={spaAdminConfig.ruleset.defaultArenaMapId}
                    dialogOpen={navDrawerOpen}
                    onDirtyCountChange={setDirtyUnitCount}
                    onConfigChanged={refreshConfig}
                    onOpenGameModes={openGameModes}
                    isAdmin={isAdmin}
                    playerId={player.id}
                  />
                </div>
              </div>
            ) : activeTab === 'rulesets' && arenaConfigSubTab === 'rulesets' && spaAdminConfig ? (
              <RulesetEditorPanel
                spaAdminConfig={spaAdminConfig}
                arenaMaps={arenaMaps}
                error={error}
                externalModalOpen={navDrawerOpen}
                onRefreshConfig={refreshConfig}
                onOpenGameModes={openGameModes}
                onDirtyStateChange={setRulesetDirtyInfo}
                onModalOpenChange={setRulesetModalOpen}
                isAdmin={isAdmin}
                playerId={player.id}
              />
            ) : activeTab === 'rulesets' && arenaConfigSubTab === 'modes' && spaAdminConfig ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SPAGameModesEditor
                  gameModes={spaAdminConfig.gameModes ?? []}
                  units={spaAdminConfig.units}
                  onModesChanged={refreshConfig}
                  isAdmin={isAdmin}
                  playerId={player.id}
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
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden px-4 py-3">
                {navRoute.loreSubTab === 'lore' ? (
                  <div className="flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
                    {(loreMsg || loreErr) && (
                      <div
                        className={cn(
                          'shrink-0 px-3 py-1.5 border font-mono text-xs',
                          loreErr
                            ? 'border-rose-500/60 bg-rose-950/50 text-rose-200'
                            : 'border-emerald-500/50 bg-emerald-950/40 text-emerald-200'
                        )}
                      >
                        {loreErr ?? loreMsg}
                      </div>
                    )}
                    <div className="flex-1 min-h-0 overflow-hidden">
                      <SpacePiratesArenaLoreHierarchyPanel
                        snapshot={loreSnapshot}
                        busy={loreBusy}
                        setBusy={setLoreBusy}
                        onSnapshotUpdated={setLoreSnapshot}
                        onEnsureCommanderDefaults={() => {}}
                        onStatus={setLoreMsg}
                        onError={setLoreErr}
                      />
                    </div>
                  </div>
                ) : (
                  <SPAPilotCreatorPanel
                    activeSubTab={navRoute.pilotSubTab}
                    loreNations={loreSnapshot.nations}
                    activeRuleset={spaAdminConfig.ruleset}
                    isAdmin={isAdmin}
                    playerId={player.id}
                    onConfigChanged={refreshConfig}
                  />
                )}
              </div>
            ) : activeTab === 'store' && spaAdminConfig ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SPAStorefrontAdminPanel />
              </div>
            ) : activeTab === 'login-spread' ? (
              <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
                <SPALoginSpreadPanel />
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
      </div>
    </TooltipProvider>
  );
};
