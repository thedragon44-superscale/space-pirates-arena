// src/App.tsx
// Standalone Space Pirate's Arena Desktop / Web Client Entry
// Admin authoring tools (Campaign Builder, Map Builder, SPA Admin) are strictly gated behind
// compile-time __ENABLE_ADMIN_TOOLS__ so player builds tree-shake and exclude them completely.
import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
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
import { fetchCurrentPlayer, PlayerSession, setAuthToken } from './services/walletService';
import { ensureUnitTemplatesLoaded } from './hooks/useUnitTemplates';

export type { MapBuilderTab };

export type AppView =
  | 'login'
  | 'main-menu'
  | 'campaign-mode'
  | 'space-pirates-arena'
  | 'spa-admin'
  | 'campaign-builder'
  | 'developer-settings'
  | 'universal-map-builder';

type ArenaOverlay = null | 'universal-map-builder' | 'spa-admin' | 'developer-settings';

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

const LazyUniversalMapBuilder = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('./components/mapBuilder/UniversalMapBuilder').then((m) => ({
        default: m.UniversalMapBuilder,
      }))
    )
  : null;

const StudioFallback = (
  <div className="h-full w-full bg-[#050811] text-amber-300 font-mono text-sm flex items-center justify-center">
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
  const [view, setView] = useState<AppView>('login');
  const [mapBuilderInitialTab, setMapBuilderInitialTab] = useState<MapBuilderTab>('composer');
  const [arenaOverlay, setArenaOverlay] = useState<ArenaOverlay>(null);
  const [arenaRefreshNonce, setArenaRefreshNonce] = useState<number>(0);
  const [testMissionId, setTestMissionId] = useState<number | null>(null);
  const [pendingNavConfirm, setPendingNavConfirm] = useState<PendingNavConfirm | null>(null);

  const submodeTagOverride = useShellStore((s) => s.submodeTag);
  const hideNavCount = useShellStore((s) => s.hideNavCount);
  const activeAdminTab = useShellStore((s) => s.activeAdminTab);
  const onNavigateAdminTab = useShellStore((s) => s.onNavigateAdminTab);

  useEffect(() => {
    const savedUser = localStorage.getItem('spacetactics_user');
    if (savedUser) {
      try {
        const parsed = JSON.parse(savedUser);
        if (typeof parsed?.token !== 'string' || !parsed.token.trim()) {
          localStorage.removeItem('spacetactics_user');
          setAuthToken(null);
          return;
        }
        setAuthToken(parsed.token);
        const restored: PlayerSession = {
          id: parsed.id,
          username: parsed.username,
          role: parsed.role === 'house_admin' ? 'house_admin' : 'player',
          token: parsed.token,
        };
        setPlayer(restored);
        setView('main-menu');

        // Refresh authoritative player role & account state from PostgreSQL on restore
        fetchCurrentPlayer()
          .then((profile) => {
            const synced: PlayerSession = {
              id: profile.playerId,
              username: profile.username,
              role: profile.role,
              token: restored.token,
            };
            if (
              synced.id !== restored.id ||
              synced.username !== restored.username ||
              synced.role !== restored.role
            ) {
              localStorage.setItem('spacetactics_user', JSON.stringify(synced));
              setPlayer(synced);
            }
          })
          .catch((err: Error & { status?: number }) => {
            if (err?.status === 401 || err?.status === 403) {
              localStorage.removeItem('spacetactics_user');
              setAuthToken(null);
              setPlayer(null);
              setView('login');
            }
          });
      } catch {
        localStorage.removeItem('spacetactics_user');
        setAuthToken(null);
      }
    }
  }, []);

  // Pre-warm shared PostgreSQL unit templates once per signed-in session
  const signedInPlayerId = player?.id ?? null;
  useEffect(() => {
    if (signedInPlayerId !== null) {
      void ensureUnitTemplatesLoaded();
    }
  }, [signedInPlayerId]);

  const handleLoginSuccess = (user: PlayerSession) => {
    setAuthToken(user.token || null);
    setPlayer(user);
    setArenaOverlay(null);
    setTestMissionId(null);
    setView('main-menu');
  };

  const handleLogout = () => {
    localStorage.removeItem('spacetactics_user');
    setAuthToken(null);
    setPlayer(null);
    setArenaOverlay(null);
    setTestMissionId(null);
    setView('login');
  };

  const openMapBuilder = (tab: MapBuilderTab = 'composer') => {
    if (!__ENABLE_ADMIN_TOOLS__) return;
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

  if (view === 'login' || !player) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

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
          isAdmin={player.role === 'house_admin'}
          onNavigateHome={() => setView('main-menu')}
        />
      );
    }

    if (__ENABLE_ADMIN_TOOLS__ && view === 'spa-admin' && LazySPAAdminDashboard) {
      return (
        <Suspense fallback={StudioFallback}>
          <LazySPAAdminDashboard player={player} onBackToMenu={() => setView('main-menu')} />
        </Suspense>
      );
    }

    if (__ENABLE_ADMIN_TOOLS__ && view === 'campaign-builder' && LazyCampaignBuilderStudio) {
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
              onOpenMapBuilder={
                __ENABLE_ADMIN_TOOLS__
                  ? () => {
                      setMapBuilderInitialTab('composer');
                      setArenaOverlay('universal-map-builder');
                    }
                  : undefined
              }
              onOpenAdmin={
                __ENABLE_ADMIN_TOOLS__ && player.role === 'house_admin'
                  ? () => setArenaOverlay('spa-admin')
                  : undefined
              }
              onOpenSettings={() => setArenaOverlay('developer-settings')}
            />
          </div>

          {__ENABLE_ADMIN_TOOLS__ &&
            arenaOverlay === 'universal-map-builder' &&
            LazyUniversalMapBuilder && (
              <Suspense fallback={StudioFallback}>
                <LazyUniversalMapBuilder
                  initialTab={mapBuilderInitialTab}
                  onExit={() => closeArenaOverlay(true)}
                  onMapsChanged={() => setArenaRefreshNonce((n) => n + 1)}
                />
              </Suspense>
            )}

          {__ENABLE_ADMIN_TOOLS__ && arenaOverlay === 'spa-admin' && LazySPAAdminDashboard && (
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
              isAdmin={player.role === 'house_admin'}
              onNavigateHome={() => closeArenaOverlay(false)}
            />
          )}
        </>
      );
    }

    if (__ENABLE_ADMIN_TOOLS__ && view === 'universal-map-builder' && LazyUniversalMapBuilder) {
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
      className="relative h-screen w-screen flex flex-col overflow-hidden bg-[#050811] text-slate-100"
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
        isAdmin={player.role === 'house_admin'}
      />

      {/* Unsaved-Changes Navigation Guard Confirmation Dialog */}
      <Dialog
        open={pendingNavConfirm !== null}
        onOpenChange={(open) => {
          if (!open) setPendingNavConfirm(null);
        }}
      >
        <DialogContent className="sm:max-w-md border-amber-400/35 bg-[#070c18] p-6 gap-4">
          <DialogHeader className="border-b border-white/[0.08] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="size-3.5" />
              <span>Unsaved Edits Detected</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-white">
              Discard Unsaved Changes?
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-2 text-xs text-slate-300">
            {pendingNavConfirm?.warnings.map((msg, i) => (
              <div
                key={i}
                className="px-3 py-2 rounded-none bg-amber-500/10 border border-amber-400/30 font-mono text-[11px] text-amber-200"
              >
                {msg}
              </div>
            ))}
            <p className="text-slate-400 leading-relaxed">
              Leaving this screen now will discard your unsaved edits.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPendingNavConfirm(null)}
              className="bg-white/[0.06] hover:bg-white/[0.12] border-white/15 text-slate-200 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Stay &amp; Keep Editing
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() => {
                const action = pendingNavConfirm?.onConfirm;
                setPendingNavConfirm(null);
                action?.();
              }}
              className="border border-rose-400/45 bg-rose-500/20 hover:bg-rose-500/30 text-rose-100 font-display text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              Discard &amp; Leave
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
