// src/App.tsx
// Standalone Space Pirate's Arena Desktop / Web Client Entry
// Admin authoring tools (Campaign Builder, Map Builder, SPA Admin) are strictly gated behind
// compile-time __ENABLE_ADMIN_TOOLS__ so player builds tree-shake and exclude them completely.
import React, { Suspense, useEffect, useState } from 'react';
import { LoginScreen } from './components/system/LoginScreen';
import { MainMenu } from './components/system/MainMenu';
import { DeveloperSettingsDashboard } from './components/system/DeveloperSettingsDashboard';
import { SpacePiratesArenaView } from './components/spacePiratesArena/SpacePiratesArenaView';
import { CampaignModeView } from './components/campaign/CampaignModeView';
import type { MapBuilderTab } from './components/mapBuilder/UniversalMapBuilder';
import { fetchCurrentPlayer, PlayerSession, setAuthToken } from './services/walletService';
import { refreshUnitTemplates } from './hooks/useUnitTemplates';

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
  <div className="fixed inset-0 bg-[#050811] text-amber-300 font-mono text-sm flex items-center justify-center">
    Loading Studio Workbench...
  </div>
);

export default function App() {
  const [player, setPlayer] = useState<PlayerSession | null>(null);
  const [view, setView] = useState<AppView>('login');
  const [mapBuilderInitialTab, setMapBuilderInitialTab] = useState<MapBuilderTab>('composer');
  const [arenaOverlay, setArenaOverlay] = useState<ArenaOverlay>(null);
  const [arenaRefreshNonce, setArenaRefreshNonce] = useState<number>(0);
  const [testMissionId, setTestMissionId] = useState<number | null>(null);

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
            localStorage.setItem('spacetactics_user', JSON.stringify(synced));
            setPlayer(synced);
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

  // Pre-warm shared PostgreSQL unit templates once logged in
  useEffect(() => {
    if (player) {
      refreshUnitTemplates();
    }
  }, [player]);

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

  const closeArenaOverlay = (shouldRefreshArena = true) => {
    setArenaOverlay(null);
    if (shouldRefreshArena) {
      setArenaRefreshNonce((n) => n + 1);
    }
  };

  if (view === 'login' || !player) {
    return <LoginScreen onLoginSuccess={handleLoginSuccess} />;
  }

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
    return <DeveloperSettingsDashboard onNavigateHome={() => setView('main-menu')} />;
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
        <div className={arenaOverlay ? 'hidden' : 'contents'}>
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
          <DeveloperSettingsDashboard onNavigateHome={() => closeArenaOverlay(false)} />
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
}
