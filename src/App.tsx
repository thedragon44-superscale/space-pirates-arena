// src/App.tsx
// Standalone Space Pirate's Arena Desktop / Web Client Entry
import { useState, useEffect } from 'react';
import { LoginScreen } from './components/system/LoginScreen';
import { MainMenu } from './components/system/MainMenu';
import { DeveloperSettingsDashboard } from './components/system/DeveloperSettingsDashboard';
import { SPAAdminDashboard } from './components/admin/SPAAdminDashboard';
import { SpacePiratesArenaView } from './components/spacePiratesArena/SpacePiratesArenaView';
import { MapBuilderTab, UniversalMapBuilder } from './components/mapBuilder/UniversalMapBuilder';
import { fetchCurrentPlayer, PlayerSession, setAuthToken } from './services/walletService';
import { refreshUnitTemplates } from './hooks/useUnitTemplates';

export type AppView =
  | 'login'
  | 'main-menu'
  | 'space-pirates-arena'
  | 'spa-admin'
  | 'developer-settings'
  | 'universal-map-builder';

type ArenaOverlay = null | 'universal-map-builder' | 'spa-admin' | 'developer-settings';

export default function App() {
  const [player, setPlayer] = useState<PlayerSession | null>(null);
  const [view, setView] = useState<AppView>('login');
  const [mapBuilderInitialTab, setMapBuilderInitialTab] = useState<MapBuilderTab>('composer');
  const [arenaOverlay, setArenaOverlay] = useState<ArenaOverlay>(null);
  const [arenaRefreshNonce, setArenaRefreshNonce] = useState<number>(0);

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
    setView('main-menu');
  };

  const handleLogout = () => {
    localStorage.removeItem('spacetactics_user');
    setAuthToken(null);
    setPlayer(null);
    setArenaOverlay(null);
    setView('login');
  };

  const openMapBuilder = (tab: MapBuilderTab = 'composer') => {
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
          setView(next);
        }}
        onOpenMapBuilder={openMapBuilder}
        onLogout={handleLogout}
      />
    );
  }

  if (view === 'developer-settings') {
    return <DeveloperSettingsDashboard onNavigateHome={() => setView('main-menu')} />;
  }

  if (view === 'spa-admin') {
    return (
      <SPAAdminDashboard
        player={player}
        onBackToMenu={() => setView('main-menu')}
      />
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
            onOpenMapBuilder={() => {
              setMapBuilderInitialTab('composer');
              setArenaOverlay('universal-map-builder');
            }}
            onOpenAdmin={
              player.role === 'house_admin' ? () => setArenaOverlay('spa-admin') : undefined
            }
            onOpenSettings={() => setArenaOverlay('developer-settings')}
          />
        </div>

        {arenaOverlay === 'universal-map-builder' && (
          <UniversalMapBuilder
            initialTab={mapBuilderInitialTab}
            onExit={() => closeArenaOverlay(true)}
            onMapsChanged={() => setArenaRefreshNonce((n) => n + 1)}
          />
        )}

        {arenaOverlay === 'spa-admin' && (
          <SPAAdminDashboard
            player={player}
            backLabel="Arena Lobby"
            onBackToMenu={() => closeArenaOverlay(true)}
          />
        )}

        {arenaOverlay === 'developer-settings' && (
          <DeveloperSettingsDashboard onNavigateHome={() => closeArenaOverlay(false)} />
        )}
      </>
    );
  }

  if (view === 'universal-map-builder') {
    return (
      <UniversalMapBuilder
        initialTab={mapBuilderInitialTab}
        onExit={() => setView('main-menu')}
      />
    );
  }

  return null;
}
