// src/App.tsx
// Standalone Space Pirate's Arena Desktop / Web Client Entry
// Admin authoring tools (Campaign Builder, SPA Admin) are strictly gated behind
// compile-time __ENABLE_ADMIN_TOOLS__ so player builds tree-shake and exclude them completely.
// Arena, Campaign, Developer Tools, and Universal Map Builder are available in all builds.
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { DiagnosticsTelemetryModal } from './components/common/DiagnosticsTelemetryModal';
import { GlobalNavHeader, type GlobalNavMode } from './components/common/GlobalNavHeader';
import { VariableInfoModal } from './components/common/VariableInfoModal';
import { LoginScreen } from './components/system/LoginScreen';
import { MainMenu } from './components/system/MainMenu';
import { DeveloperSettingsDashboard } from './components/system/DeveloperSettingsDashboard';
import { SpacePiratesArenaView } from './components/spacePiratesArena/SpacePiratesArenaView';
import { CampaignModeView } from './components/campaign/CampaignModeView';
import type { MapBuilderTab } from './components/mapBuilder/UniversalMapBuilder';
import { useShellStore } from './config/shellStore';
import {
  clearAuthToken,
  fetchCurrentPlayer,
  getAuthToken,
  isHouseAdminRole,
  isSuperAdminRole,
  normalizePlayerRole,
  PlayerSession,
  setAuthToken,
} from './services/walletService';
import { BGM_TRACK_NONE } from './audio/bgmCatalog';
import { spAudio } from './audio/spacePiratesAudio';
import { fetchSPAConfig } from './services/spaService';
import { ensureUnitTemplatesLoaded } from './hooks/useUnitTemplates';

export type { MapBuilderTab };

export type AppView =
  | 'login'
  | 'main-menu'
  | 'campaign-mode'
  | 'space-pirates-arena'
  | 'spa-admin'
  | 'campaign-builder'
  | 'accounts-admin'
  | 'developer-settings'
  | 'universal-map-builder';

type ArenaOverlay = null | 'universal-map-builder' | 'spa-admin' | 'developer-settings';

const MENU_BGM_VIEWS: ReadonlySet<AppView> = new Set([
  'main-menu',
  'developer-settings',
  'spa-admin',
  'accounts-admin',
  'universal-map-builder',
]);

// Compile-time guarded lazy studio tools — eliminated from player release builds
const LazySPAAdminDashboard = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('./components/admin/SPAAdminDashboard').then((m) => ({
        default: m.SPAAdminDashboard,
      }))
    )
  : null;

const LazyCampaignBuilderStudio = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('./components/admin/campaign/CampaignBuilderStudio').then((m) => ({
        default: m.CampaignBuilderStudio,
      }))
    )
  : null;

const LazyAccountsAdminDashboard = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('./components/admin/AccountsAdminDashboard').then((m) => ({
        default: m.AccountsAdminDashboard,
      }))
    )
  : null;

const LazyUniversalMapBuilder = React.lazy(() =>
  import('./components/mapBuilder/UniversalMapBuilder').then((m) => ({
    default: m.UniversalMapBuilder,
  }))
);

const StudioFallback = (
  <div className="h-full w-full spa-backdrop-combat-flash text-[var(--spa-amber-hot)] font-mono text-xs uppercase tracking-[0.18em] flex items-center justify-center">
    Loading Studio Workbench...
  </div>
);

interface PendingNavConfirm {
  warnings: string[];
  onConfirm: () => void;
}

export default function App() {
  const shellContainerRef = useRef<HTMLDivElement | null>(null);
  const [player, setPlayer] = useState<PlayerSession | null>(null);
  const [restoringSession, setRestoringSession] = useState<boolean>(() => Boolean(getAuthToken()));
  const [view, setView] = useState<AppView>('login');
  const [mapBuilderInitialTab, setMapBuilderInitialTab] = useState<MapBuilderTab>('composer');
  const [arenaOverlay, setArenaOverlay] = useState<ArenaOverlay>(null);
  const [arenaRefreshNonce, setArenaRefreshNonce] = useState<number>(0);
  const [testMissionId, setTestMissionId] = useState<number | null>(null);
  const [pendingNavConfirm, setPendingNavConfirm] = useState<PendingNavConfirm | null>(null);
  const [menuBgmTrack, setMenuBgmTrack] = useState<string>(BGM_TRACK_NONE);
  const [menuBgmSyncNonce, setMenuBgmSyncNonce] = useState<number>(0);

  const submodeTagOverride = useShellStore((s) => s.submodeTag);
  const hideNavCount = useShellStore((s) => s.hideNavCount);
  const activeAdminTab = useShellStore((s) => s.activeAdminTab);
  const onNavigateAdminTab = useShellStore((s) => s.onNavigateAdminTab);

  useEffect(() => {
    const savedToken = getAuthToken();
    if (!savedToken) {
      setRestoringSession(false);
      return;
    }

    let active = true;
    setAuthToken(savedToken);
    // Zero-trust restore: NEVER read role from localStorage — hydrate authoritative role directly from PostgreSQL /api/me
    fetchCurrentPlayer()
      .then((profile) => {
        if (!active) return;
        const verified: PlayerSession = {
          id: profile.playerId,
          username: profile.username,
          role: normalizePlayerRole(profile.role),
          token: savedToken,
        };
        setPlayer(verified);
        setView('main-menu');
      })
      .catch(() => {
        if (!active) return;
        clearAuthToken();
        setPlayer(null);
        setView('login');
      })
      .finally(() => {
        if (active) setRestoringSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Pre-warm shared PostgreSQL unit templates once per signed-in session
  const signedInPlayerId = player?.id ?? null;
  useEffect(() => {
    if (signedInPlayerId !== null) {
      void ensureUnitTemplatesLoaded();
    }
  }, [signedInPlayerId]);

  // Load global menu BGM from the active PostgreSQL ruleset and refresh when Admin saves/activates a ruleset
  useEffect(() => {
    if (signedInPlayerId === null) {
      setMenuBgmTrack(BGM_TRACK_NONE);
      return;
    }
    let active = true;
    const loadMenuBgm = (force = false) => {
      fetchSPAConfig(force)
        .then((cfg) => {
          if (!active) return;
          setMenuBgmTrack((cfg.ruleset?.menuBgmTrack || '').trim() || BGM_TRACK_NONE);
        })
        .catch(() => {});
    };
    loadMenuBgm(false);

    const handleConfigUpdated = () => loadMenuBgm(true);
    const handleMenuBgmSync = () => setMenuBgmSyncNonce((n) => n + 1);
    window.addEventListener('spa:config-updated', handleConfigUpdated);
    window.addEventListener('spa:menu-bgm-sync', handleMenuBgmSync);
    return () => {
      active = false;
      window.removeEventListener('spa:config-updated', handleConfigUpdated);
      window.removeEventListener('spa:menu-bgm-sync', handleMenuBgmSync);
    };
  }, [signedInPlayerId]);

  // Play global menu BGM on menu/shell screens only (Arena & Campaign manage their own BGM)
  const inMenuBgmView = signedInPlayerId !== null && MENU_BGM_VIEWS.has(view);
  useEffect(() => {
    if (!inMenuBgmView || !menuBgmTrack || menuBgmTrack === BGM_TRACK_NONE) {
      return;
    }
    if (spAudio.getDesiredBGMTrack() !== menuBgmTrack) {
      spAudio.startBGM(menuBgmTrack);
    }
    return () => {
      if (spAudio.getDesiredBGMTrack() === menuBgmTrack) {
        spAudio.stopBGM();
      }
    };
  }, [inMenuBgmView, menuBgmTrack, menuBgmSyncNonce]);

  const handleLoginSuccess = (user: PlayerSession) => {
    setAuthToken(user.token || null);
    setPlayer(user);
    setArenaOverlay(null);
    setTestMissionId(null);
    setView('main-menu');
  };

  const handleLogout = () => {
    clearAuthToken();
    setPlayer(null);
    setArenaOverlay(null);
    setTestMissionId(null);
    setView('login');
  };

  const openMapBuilder = (tab: MapBuilderTab = 'composer') => {
    setMapBuilderInitialTab(tab);
    setView('universal-map-builder');
  };

  const closeArenaOverlay = useCallback((shouldRefreshArena = true) => {
    setArenaOverlay(null);
    if (shouldRefreshArena) {
      setArenaRefreshNonce((n) => n + 1);
    }
  }, []);

  const runGuardedNavigation = useCallback((action: () => void, excludeIds?: string[]) => {
    const warnings = useShellStore.getState().getActiveNavigationWarnings(excludeIds);
    if (warnings.length > 0) {
      setPendingNavConfirm({ warnings, onConfirm: action });
      return;
    }
    action();
  }, []);

  if (restoringSession) {
    return (
      <div className="h-screen w-screen spa-backdrop-combat-flash text-[var(--spa-cyan)] font-mono text-xs uppercase tracking-[0.2em] flex items-center justify-center">
        Verifying Commander Credentials...
      </div>
    );
  }

  if (view === 'login' || !player) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

  const playerIsAdmin = isHouseAdminRole(player.role);
  const playerIsSuperAdmin = isSuperAdminRole(player.role);

  const activeNavMode: GlobalNavMode =
    view === 'space-pirates-arena' && arenaOverlay === null
      ? 'arena'
      : view === 'campaign-mode'
      ? 'campaign'
      : null;

  const isSettingsActive =
    view === 'developer-settings' ||
    (view === 'space-pirates-arena' && arenaOverlay === 'developer-settings');

  const fallbackSubmodeTag: string | null = (() => {
    if (view === 'main-menu') return null;
    if (view === 'space-pirates-arena') {
      if (arenaOverlay === 'developer-settings') return 'Developer Tuning';
      if (arenaOverlay === 'spa-admin') return 'Admin';
      if (arenaOverlay === 'universal-map-builder') return 'Map Builder';
      return 'Lobby';
    }
    if (view === 'campaign-mode') return 'Campaign';
    if (view === 'developer-settings') return 'Developer Tuning';
    if (view === 'spa-admin') return 'Admin';
    if (view === 'campaign-builder') return 'Campaign Studio';
    if (view === 'accounts-admin') return 'Accounts Admin';
    if (view === 'universal-map-builder') return 'Map Builder';
    return null;
  })();

  const effectiveSubmodeTag = submodeTagOverride ?? fallbackSubmodeTag;
  const showGlobalNav = hideNavCount === 0;

  const handleGlobalHome = () => {
    if (view === 'main-menu') return;
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView('main-menu');
    });
  };

  const handleGlobalArena = () => {
    if (view === 'space-pirates-arena') {
      if (arenaOverlay !== null) {
        const shouldRefresh =
          arenaOverlay === 'universal-map-builder' || arenaOverlay === 'spa-admin';
        runGuardedNavigation(() => closeArenaOverlay(shouldRefresh), ['arena-docking']);
      }
      return;
    }
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView('space-pirates-arena');
    });
  };

  const handleGlobalCampaign = () => {
    if (view === 'campaign-mode') return;
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView('campaign-mode');
    });
  };

  const handleGlobalSettings = () => {
    if (view === 'space-pirates-arena') {
      if (arenaOverlay === 'developer-settings') {
        closeArenaOverlay(false);
        return;
      }
      runGuardedNavigation(() => setArenaOverlay('developer-settings'), ['arena-docking']);
      return;
    }
    if (view === 'developer-settings') return;
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView('developer-settings');
    });
  };

  const handleGlobalLogout = () => {
    runGuardedNavigation(() => handleLogout());
  };

  const renderActiveView = (): React.ReactNode => {
    if (view === 'main-menu') {
      return (
        <MainMenu
          player={player}
          onNavigate={(next) => {
            setArenaOverlay(null);
            setTestMissionId(null);
            setView(next);
          }}
          onOpenMapBuilder={openMapBuilder}
          onLogout={handleLogout}
        />
      );
    }

    if (view === 'campaign-mode') {
      return (
        <CampaignModeView
          player={player}
          initialTestMissionId={testMissionId}
          onExitToMenu={() => {
            const wasTest = testMissionId !== null;
            setTestMissionId(null);
            setView(wasTest && __ENABLE_ADMIN_TOOLS__ ? 'campaign-builder' : 'main-menu');
          }}
        />
      );
    }

    if (view === 'developer-settings') {
      return (
        <DeveloperSettingsDashboard
          isAdmin={playerIsAdmin}
          onNavigateHome={() => setView('main-menu')}
        />
      );
    }

    if (__ENABLE_ADMIN_TOOLS__ && playerIsAdmin && view === 'spa-admin' && LazySPAAdminDashboard) {
      return (
        <Suspense fallback={StudioFallback}>
          <LazySPAAdminDashboard player={player} onBackToMenu={() => setView('main-menu')} />
        </Suspense>
      );
    }

    if (__ENABLE_ADMIN_TOOLS__ && playerIsAdmin && view === 'campaign-builder' && LazyCampaignBuilderStudio) {
      return (
        <Suspense fallback={StudioFallback}>
          <LazyCampaignBuilderStudio
            player={player}
            onExit={() => setView('main-menu')}
            onLaunchTestMission={(missionId) => {
              setTestMissionId(missionId);
              setView('campaign-mode');
            }}
          />
        </Suspense>
      );
    }

    if (
      __ENABLE_ADMIN_TOOLS__ &&
      playerIsSuperAdmin &&
      view === 'accounts-admin' &&
      LazyAccountsAdminDashboard
    ) {
      return (
        <Suspense fallback={StudioFallback}>
          <LazyAccountsAdminDashboard player={player} onBackToMenu={() => setView('main-menu')} />
        </Suspense>
      );
    }

    if (view === 'space-pirates-arena') {
      return (
        <>
          {/* Keep SpacePiratesArenaView mounted while Map Builder / Admin / Settings overlays are open so room & seats stay alive */}
          <div className={arenaOverlay ? 'hidden' : 'h-full w-full'}>
            <SpacePiratesArenaView
              player={player}
              refreshNonce={arenaRefreshNonce}
              onExitToMenu={() => {
                setArenaOverlay(null);
                setView('main-menu');
              }}
              onOpenMapBuilder={() => {
                setMapBuilderInitialTab('composer');
                setArenaOverlay('universal-map-builder');
              }}
              onOpenAdmin={
                __ENABLE_ADMIN_TOOLS__ && playerIsAdmin
                  ? () => setArenaOverlay('spa-admin')
                  : undefined
              }
              onOpenSettings={() => setArenaOverlay('developer-settings')}
            />
          </div>

          {arenaOverlay === 'universal-map-builder' && (
            <Suspense fallback={StudioFallback}>
              <LazyUniversalMapBuilder
                initialTab={mapBuilderInitialTab}
                onExit={() => closeArenaOverlay(true)}
                onMapsChanged={() => setArenaRefreshNonce((n) => n + 1)}
              />
            </Suspense>
          )}

          {__ENABLE_ADMIN_TOOLS__ && playerIsAdmin && arenaOverlay === 'spa-admin' && LazySPAAdminDashboard && (
            <Suspense fallback={StudioFallback}>
              <LazySPAAdminDashboard
                player={player}
                backLabel="Arena Lobby"
                onBackToMenu={() => closeArenaOverlay(true)}
              />
            </Suspense>
          )}

          {arenaOverlay === 'developer-settings' && (
            <DeveloperSettingsDashboard
              isAdmin={playerIsAdmin}
              onNavigateHome={() => closeArenaOverlay(false)}
            />
          )}
        </>
      );
    }

    if (view === 'universal-map-builder') {
      return (
        <Suspense fallback={StudioFallback}>
          <LazyUniversalMapBuilder
            initialTab={mapBuilderInitialTab}
            onExit={() => setView('main-menu')}
          />
        </Suspense>
      );
    }

    return (
      <MainMenu
        player={player}
        onNavigate={(next) => {
          setArenaOverlay(null);
          setView(next);
        }}
        onOpenMapBuilder={openMapBuilder}
        onLogout={handleLogout}
      />
    );
  };

  return (
    <div
      ref={shellContainerRef}
      className={`relative h-screen w-screen flex flex-col overflow-hidden text-[var(--spa-text-primary)] ${
        showGlobalNav ? 'spa-backdrop-combat-flash' : 'bg-[#05070d]'
      }`}
    >
      {showGlobalNav && (
        <GlobalNavHeader
          player={player}
          activeMode={activeNavMode}
          submodeTag={effectiveSubmodeTag}
          isSettingsActive={isSettingsActive}
          onNavigateHome={handleGlobalHome}
          onSelectArena={handleGlobalArena}
          onSelectCampaign={handleGlobalCampaign}
          onOpenSettings={handleGlobalSettings}
          onLogout={handleGlobalLogout}
        />
      )}

      <main className="flex-1 min-h-0 overflow-hidden relative">{renderActiveView()}</main>

      {/* Shell-level global Variable & Config Reference Modal */}
      <VariableInfoModal
        activeAdminTab={activeAdminTab}
        onNavigateTab={onNavigateAdminTab ?? undefined}
      />

      {/* Shell-level non-blocking Floating Diagnostic Telemetry Window */}
      <DiagnosticsTelemetryModal
        boundsRef={shellContainerRef}
        isAdmin={playerIsAdmin}
      />

      {/* Unsaved-Changes Navigation Guard Confirmation Dialog */}
      <Dialog
        open={pendingNavConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setPendingNavConfirm(null);
        }}
      >
        <DialogContent className="sm:max-w-md border-0 bg-transparent p-0 shadow-none">
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent="amber"
            contentClassName="p-6 gap-4"
          >
            <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
              <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber-hot)] flex items-center gap-1.5">
                <AlertTriangle className="size-3.5" />
                <span>Unsaved Edits Detected</span>
              </DialogDescription>
              <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Discard Unsaved Changes?
              </DialogTitle>
            </DialogHeader>

            <div className="flex flex-col gap-2 text-xs text-[var(--spa-text-secondary)]">
              {pendingNavConfirm?.warnings.map((msg, i) => (
                <TelemetryWell key={i} tone="amber" compact>
                  <div className="text-[11px] text-[#ffe1a6]">{msg}</div>
                </TelemetryWell>
              ))}
              <p className="text-[var(--spa-text-muted)] leading-relaxed">
                Leaving this screen now will discard your unsaved edits.
              </p>
            </div>

            <DialogFooter className="gap-2">
              <ChamferButton
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPendingNavConfirm(null)}
              >
                Stay &amp; Keep Editing
              </ChamferButton>
              <ChamferButton
                type="button"
                variant="danger"
                size="sm"
                onClick={() => {
                  const action = pendingNavConfirm?.onConfirm;
                  setPendingNavConfirm(null);
                  action?.();
                }}
              >
                Discard &amp; Leave
              </ChamferButton>
            </DialogFooter>
          </TacticalFrame>
        </DialogContent>
      </Dialog>
    </div>
  );
}
