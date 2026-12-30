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
import type { DeckOpsSuiteId } from './components/common/DeckOpsSwitcher';
import {
  ClientSettingsSidebar,
  useClientSettingsUiStore,
} from './components/common/ClientSettingsSidebar';
import { DiagnosticsTelemetryModal } from './components/common/DiagnosticsTelemetryModal';
import { FullscreenGateOverlay } from './components/common/FullscreenGateOverlay';
import { GlobalNavHeader, type GlobalNavMode } from './components/common/GlobalNavHeader';
import { VariableInfoModal } from './components/common/VariableInfoModal';
import { LoginScreen, type ReadySessionInfo } from './components/system/LoginScreen';
import { MainMenu } from './components/system/MainMenu';
import { PlayModeModal } from './components/system/PlayModeModal';
import { DeveloperSettingsDashboard } from './components/system/DeveloperSettingsDashboard';
import { SpacePiratesArenaView } from './components/spacePiratesArena/SpacePiratesArenaView';
import { BarracksView } from './components/barracks/BarracksView';
import { CampaignModeView } from './components/campaign/CampaignModeView';
import { E2EECommsView } from './components/comms/E2EECommsView';
import { FleetCommsModal } from './components/comms/FleetCommsModal';
import { CommsLobbyDock } from './components/comms/CommsLobbyDock';
import { StorefrontView } from './components/store/StorefrontView';
import type { MapBuilderTab } from './components/mapBuilder/UniversalMapBuilder';
import { useDisplayConfigStore } from './config/displayConfigResolver';
import { useShellStore } from './config/shellStore';
import { useSettingsStore } from './config/settingsStore';
import { useStoreCartStore } from './config/storeCartStore';
import { useCommsUiStore } from './stores/useCommsUiStore';
import { useMediaLibraryStore } from './stores/useMediaLibraryStore';
import { useCommsBadgeStore } from './services/commsService';
import { useCommsRealtimeStore } from './services/commsSocialService';
import { clearE2EEMemoryCache } from './services/e2eeClient';
import {
  AUTH_EXPIRED_EVENT,
  clearAuthToken,
  fetchCurrentPlayer,
  getAuthToken,
  isDevTesterOrAdminRole,
  isHouseAdminRole,
  isSuperAdminRole,
  normalizePlayerRole,
  PlayerSession,
  setAuthToken,
} from './services/walletService';
import { getApiBaseUrl, subscribeServerConfig } from './config';
import { invalidateMapsCache } from './services/mapService';
import { invalidateSPAConfigCache, invalidateSPALoreAICache } from './services/spaService';
import { BGM_TRACK_NONE } from './audio/bgmCatalog';
import { installGlobalUiAudio } from './audio/globalUiAudio';
import { spAudio } from './audio/spacePiratesAudio';
import { useFullscreenGate } from './hooks/useFullscreenGate';

export type { MapBuilderTab };

export type AppView =
  | 'login'
  | 'main-menu'
  | 'barracks'
  | 'campaign-mode'
  | 'store'
  | 'comms'
  | 'space-pirates-arena'
  | 'spa-admin'
  | 'campaign-builder'
  | 'accounts-admin'
  | 'developer-settings'
  | 'universal-map-builder';

type ArenaOverlay =
  | null
  | 'barracks'
  | 'store'
  | 'universal-map-builder'
  | 'spa-admin'
  | 'campaign-builder'
  | 'accounts-admin'
  | 'developer-settings';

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

const LazyUnifiedMediaLibraryWindow = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('./components/common/UnifiedMediaLibraryWindow').then((m) => ({
        default: m.UnifiedMediaLibraryWindow,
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
  const loggingOutRef = useRef<boolean>(false);
  const {
    isFullscreen,
    fsError,
    enterFullscreen,
    exitFullscreen,
    clearFsError,
  } = useFullscreenGate();
  const [player, setPlayer] = useState<PlayerSession | null>(null);
  const [readySession, setReadySession] = useState<ReadySessionInfo | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState<boolean>(false);
  const [restoringSession, setRestoringSession] = useState<boolean>(() => Boolean(getAuthToken()));
  const [view, setView] = useState<AppView>('login');
  const [mapBuilderInitialTab, setMapBuilderInitialTab] = useState<MapBuilderTab>('composer');
  const [arenaOpenBrowserOnMount, setArenaOpenBrowserOnMount] = useState<boolean>(false);
  const [arenaStartAdminPracticeLab, setArenaStartAdminPracticeLab] = useState<boolean>(false);
  const [pendingJoinRoomId, setPendingJoinRoomId] = useState<string | null>(null);
  const [arenaOverlay, setArenaOverlay] = useState<ArenaOverlay>(null);
  const [arenaRefreshNonce, setArenaRefreshNonce] = useState<number>(0);
  const [testMissionId, setTestMissionId] = useState<number | null>(null);
  const [playModalOpen, setPlayModalOpen] = useState<boolean>(false);
  const [pendingNavConfirm, setPendingNavConfirm] = useState<PendingNavConfirm | null>(null);
  const [authExpiredNotice, setAuthExpiredNotice] = useState<string | null>(null);
  const [menuBgmSyncNonce, setMenuBgmSyncNonce] = useState<number>(0);
  const hasActiveSessionRef = useRef<boolean>(false);
  hasActiveSessionRef.current = Boolean(player || readySession);

  const commsModalOpen = useCommsUiStore((s) => s.modalOpen);
  const mediaLibraryOpen = useMediaLibraryStore((s) => s.isOpen);

  const menuBgmTrack = useSettingsStore((s) => s.menuBgmTrack) || BGM_TRACK_NONE;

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
    // Zero-trust restore: NEVER read role from localStorage — hydrate authoritative role directly from PostgreSQL /api/me.
    // Keep the player in the "session_ready" entry gate rather than auto-mounting the windowed shell.
    fetchCurrentPlayer()
      .then((profile) => {
        if (!active) return;
        const verified: PlayerSession = {
          id: profile.playerId,
          username: profile.username,
          role: normalizePlayerRole(profile.role),
          token: savedToken,
        };
        setReadySession({
          player: verified,
          balanceCents: profile.balanceCents,
        });
        setView('login');
      })
      .catch(() => {
        if (!active) return;
        clearAuthToken();
        setReadySession(null);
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

  // Install zero-boilerplate global UI SFX listeners across all views & portals
  useEffect(() => installGlobalUiAudio(), []);

  // Force re-authentication and clear server-scoped caches whenever the active server URL changes
  const lastApiBaseUrlRef = useRef<string>(getApiBaseUrl());
  useEffect(() => {
    return subscribeServerConfig(() => {
      const nextUrl = getApiBaseUrl();
      if (nextUrl === lastApiBaseUrlRef.current) return;
      lastApiBaseUrlRef.current = nextUrl;
      clearAuthToken();
      clearE2EEMemoryCache();
      useCommsRealtimeStore.getState().disconnect();
      useCommsBadgeStore.getState().reset();
      useStoreCartStore.getState().resetOnLogout();
      invalidateMapsCache();
      invalidateSPAConfigCache();
      invalidateSPALoreAICache();
      useDisplayConfigStore.getState().setAdminConfig(null);
      void exitFullscreen();
      clearFsError();
      setAuthExpiredNotice(null);
      setReadySession(null);
      setPlayer(null);
      setArenaOverlay(null);
      setPlayModalOpen(false);
      useCommsUiStore.getState().reset();
      useMediaLibraryStore.getState().close();
      useClientSettingsUiStore.getState().closeSidebar();
      setTestMissionId(null);
      setView('login');
    });
  }, [clearFsError, exitFullscreen]);

  // Handle runtime 401 Unauthorized session expiry cleanly when a session is active
  useEffect(() => {
    const handleAuthExpired = () => {
      if (!hasActiveSessionRef.current || loggingOutRef.current) return;
      clearAuthToken();
      clearE2EEMemoryCache();
      useCommsRealtimeStore.getState().disconnect();
      useCommsBadgeStore.getState().reset();
      useStoreCartStore.getState().resetOnLogout();
      invalidateMapsCache();
      invalidateSPAConfigCache();
      invalidateSPALoreAICache();
      useDisplayConfigStore.getState().setAdminConfig(null);
      void exitFullscreen();
      clearFsError();
      setReadySession(null);
      setPlayer(null);
      setArenaOverlay(null);
      setPlayModalOpen(false);
      useCommsUiStore.getState().reset();
      useMediaLibraryStore.getState().close();
      useClientSettingsUiStore.getState().closeSidebar();
      setTestMissionId(null);
      setPendingNavConfirm(null);
      setAuthExpiredNotice('Your commander session expired. Please sign in again.');
      setView('login');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return () => {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    };
  }, [clearFsError, exitFullscreen]);

  // Connect persistent Fleet Comms WS uplink once per session
  const signedInPlayerId = player?.id ?? null;
  useEffect(() => {
    if (signedInPlayerId !== null) {
      useCommsRealtimeStore.getState().connect(signedInPlayerId);
      return () => {
        useCommsRealtimeStore.getState().disconnect();
      };
    }
    useCommsRealtimeStore.getState().disconnect();
    return undefined;
  }, [signedInPlayerId]);

  // Keep live gaming presence activity synced ('in_match' | 'in_lobby' | '')
  useEffect(() => {
    if (signedInPlayerId === null) return;
    const activity: '' | 'in_lobby' | 'in_match' =
      hideNavCount > 0 ? 'in_match' : view === 'space-pirates-arena' ? 'in_lobby' : '';
    useCommsRealtimeStore.getState().setActivityStatus(activity);
  }, [signedInPlayerId, view, hideNavCount]);

  // Resume global menu BGM when an inline track preview (Lobby modal / Admin dash) stops
  useEffect(() => {
    const handleMenuBgmSync = () => setMenuBgmSyncNonce((n) => n + 1);
    window.addEventListener('spa:menu-bgm-sync', handleMenuBgmSync);
    return () => {
      window.removeEventListener('spa:menu-bgm-sync', handleMenuBgmSync);
    };
  }, []);

  // Play the user's chosen menu BGM continuously on all screens where GlobalNavHeader is visible
  // (Main Menu, Arena Lobby, Campaign menus/loadout, Campaign Builder, Admin, Settings, Map Builder).
  // Active matches, countdowns, victory screens, and cutscenes push hideNavCount > 0 and own their own BGM.
  const inMenuBgmView = signedInPlayerId !== null && hideNavCount === 0;
  useEffect(() => {
    if (!inMenuBgmView || !menuBgmTrack || menuBgmTrack === BGM_TRACK_NONE) {
      return;
    }
    const sessionId = spAudio.startBGM(menuBgmTrack);
    return () => {
      if (sessionId) spAudio.stopBGM(sessionId);
    };
  }, [inMenuBgmView, menuBgmTrack, menuBgmSyncNonce]);

  // If the PvP host starts the match while the player is inside a lobby overlay or Comms modal,
  // hideNavCount transitions 0 -> >0; auto-close modal (preserving dockedThreads for lobby return).
  const prevHideNavCountRef = useRef<number>(hideNavCount);
  useEffect(() => {
    const prev = prevHideNavCountRef.current;
    prevHideNavCountRef.current = hideNavCount;
    if (hideNavCount > 0 && commsModalOpen) {
      useCommsUiStore.getState().closeModal();
    }
    if (hideNavCount > 0 && playModalOpen) {
      setPlayModalOpen(false);
    }
    if (prev === 0 && hideNavCount > 0) {
      if (view === 'space-pirates-arena' && arenaOverlay !== null) {
        setArenaOverlay(null);
      }
    }
  }, [view, hideNavCount, arenaOverlay, commsModalOpen, playModalOpen]);

  const handleLoginSuccess = (user: PlayerSession) => {
    setAuthExpiredNotice(null);
    setReadySession(null);
    setAuthToken(user.token || null);
    invalidateMapsCache();
    setPlayer(user);
    void useStoreCartStore.getState().hydrateForPlayer();
    void useCommsBadgeStore.getState().refreshUnreadCount();
    setArenaOverlay(null);
    useCommsUiStore.getState().reset();
    setTestMissionId(null);
    setView('main-menu');
  };

  const handleEnterCockpit = useCallback(async () => {
    if (!readySession) return;
    const entered = await enterFullscreen();
    if (!entered) return;
    const { player: verified, balanceCents } = readySession;
    setAuthExpiredNotice(null);
    setReadySession(null);
    setAuthToken(verified.token || null);
    invalidateMapsCache();
    setPlayer(verified);
    void useStoreCartStore.getState().hydrateForPlayer(balanceCents);
    void useCommsBadgeStore.getState().refreshUnreadCount();
    setArenaOverlay(null);
    useCommsUiStore.getState().reset();
    setTestMissionId(null);
    setView('main-menu');
  }, [readySession, enterFullscreen]);

  const handleLogoutReadySession = useCallback(() => {
    clearAuthToken();
    clearFsError();
    setAuthExpiredNotice(null);
    setReadySession(null);
    setPlayer(null);
    setView('login');
  }, [clearFsError]);

  const handleLogout = useCallback(async () => {
    if (loggingOutRef.current) return;
    loggingOutRef.current = true;
    setIsLoggingOut(true);
    try {
      await exitFullscreen();
    } finally {
      clearAuthToken();
      clearE2EEMemoryCache();
      useCommsRealtimeStore.getState().disconnect();
      useCommsBadgeStore.getState().reset();
      useStoreCartStore.getState().resetOnLogout();
      invalidateMapsCache();
      setAuthExpiredNotice(null);
      setReadySession(null);
      setPlayer(null);
      setArenaOverlay(null);
      setPlayModalOpen(false);
      useCommsUiStore.getState().reset();
      useMediaLibraryStore.getState().close();
      useClientSettingsUiStore.getState().closeSidebar();
      setTestMissionId(null);
      setPendingNavConfirm(null);
      setView('login');
      setIsLoggingOut(false);
      loggingOutRef.current = false;
    }
  }, [exitFullscreen]);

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
    return (
      <LoginScreen
        onLoginSuccess={handleLoginSuccess}
        onSessionReady={(session) => {
          setAuthExpiredNotice(null);
          setReadySession(session);
        }}
        readySession={readySession}
        onEnterCockpit={handleEnterCockpit}
        onLogoutReadySession={handleLogoutReadySession}
        enterFullscreen={enterFullscreen}
        exitFullscreen={exitFullscreen}
        fsError={fsError}
        clearFsError={clearFsError}
        sessionNotice={authExpiredNotice}
        onDismissSessionNotice={() => setAuthExpiredNotice(null)}
      />
    );
  }

  const playerIsAdmin = isHouseAdminRole(player.role);
  const playerIsSuperAdmin = isSuperAdminRole(player.role);
  const playerCanAccessDev = isDevTesterOrAdminRole(player.role);

  const activeNavMode: GlobalNavMode =
    view === 'barracks' || (view === 'space-pirates-arena' && arenaOverlay === 'barracks')
      ? 'fleet'
      : view === 'store' || (view === 'space-pirates-arena' && arenaOverlay === 'store')
      ? 'armory'
      : view === 'main-menu' ||
        view === 'campaign-mode' ||
        view === 'universal-map-builder' ||
        (view === 'space-pirates-arena' &&
          (arenaOverlay === null || arenaOverlay === 'universal-map-builder'))
      ? 'play'
      : null;

  const activeDeckOpsSuite: DeckOpsSuiteId | null = (() => {
    const current = view === 'space-pirates-arena' ? arenaOverlay : view;
    if (
      current === 'spa-admin' ||
      current === 'campaign-builder' ||
      current === 'accounts-admin' ||
      current === 'developer-settings'
    ) {
      return current;
    }
    return null;
  })();

  const fallbackSubmodeTag: string | null = (() => {
    if (view === 'main-menu') return null;
    if (view === 'space-pirates-arena') {
      if (arenaOverlay === 'barracks') return 'Fleet · Barracks';
      if (arenaOverlay === 'store') return 'Armory';
      if (arenaOverlay === 'developer-settings') return 'Developer Tuning';
      if (arenaOverlay === 'spa-admin') return 'SPA Admin';
      if (arenaOverlay === 'campaign-builder') return 'Campaign Studio';
      if (arenaOverlay === 'accounts-admin') return 'Accounts Admin';
      if (arenaOverlay === 'universal-map-builder') return 'Map Builder';
      return 'Arena Lobby';
    }
    if (view === 'barracks') return 'Barracks';
    if (view === 'store') return 'Armory';
    if (view === 'comms') return 'Encrypted Comms';
    if (view === 'campaign-mode') return 'Campaign';
    if (view === 'developer-settings') return 'Developer Tuning';
    if (view === 'spa-admin') return 'SPA Admin';
    if (view === 'campaign-builder') return 'Campaign Studio';
    if (view === 'accounts-admin') return 'Accounts Admin';
    if (view === 'universal-map-builder') return 'Map Builder';
    return null;
  })();

  const effectiveSubmodeTag = submodeTagOverride ?? fallbackSubmodeTag;
  const showGlobalNav = hideNavCount === 0;

  const handleGlobalHome = () => {
    useCommsUiStore.getState().closeModal();
    if (view === 'main-menu') return;
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView('main-menu');
    });
  };

  const handleGlobalPlay = () => {
    useCommsUiStore.getState().closeModal();
    if (view === 'space-pirates-arena') {
      if (arenaOverlay !== null) {
        const shouldRefresh =
          arenaOverlay === 'barracks' ||
          arenaOverlay === 'store' ||
          arenaOverlay === 'universal-map-builder' ||
          arenaOverlay === 'spa-admin';
        runGuardedNavigation(() => closeArenaOverlay(shouldRefresh), ['arena-docking']);
      }
      return;
    }
    if (view === 'main-menu') return;
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView('main-menu');
    });
  };

  const handleGlobalFleet = () => {
    useCommsUiStore.getState().closeModal();
    if (view === 'space-pirates-arena') {
      if (arenaOverlay === 'barracks') return;
      runGuardedNavigation(() => setArenaOverlay('barracks'), ['arena-docking']);
      return;
    }
    if (view === 'barracks') return;
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView('barracks');
    });
  };

  const handleGlobalArmory = () => {
    useCommsUiStore.getState().closeModal();
    if (view === 'space-pirates-arena') {
      if (arenaOverlay === 'store') return;
      runGuardedNavigation(() => setArenaOverlay('store'), ['arena-docking']);
      return;
    }
    if (view === 'store') return;
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView('store');
    });
  };

  const handleOpenWallet = () => {
    useCommsUiStore.getState().closeModal();
    const openWalletInArmory = () => {
      if (view === 'space-pirates-arena') {
        if (arenaOverlay !== 'store') setArenaOverlay('store');
      } else if (view !== 'store') {
        setArenaOverlay(null);
        setTestMissionId(null);
        setView('store');
      }
      useStoreCartStore.getState().setWalletModalOpen(true);
    };
    if (view === 'store' || (view === 'space-pirates-arena' && arenaOverlay === 'store')) {
      openWalletInArmory();
      return;
    }
    runGuardedNavigation(
      openWalletInArmory,
      view === 'space-pirates-arena' ? ['arena-docking'] : undefined
    );
  };

  const handleToggleComms = () => {
    useCommsUiStore.getState().toggleModal();
  };

  const handleSelectDeckOpsSuite = (suite: DeckOpsSuiteId) => {
    if (!__ENABLE_ADMIN_TOOLS__ || !playerCanAccessDev) return;
    if (
      (suite === 'spa-admin' || suite === 'admin-practice-lab' || suite === 'campaign-builder') &&
      !playerIsAdmin
    ) {
      return;
    }
    if (suite === 'accounts-admin' && !playerIsSuperAdmin) return;
    useCommsUiStore.getState().closeModal();

    if (suite === 'admin-practice-lab') {
      runGuardedNavigation(() => {
        setArenaOverlay(null);
        setArenaOpenBrowserOnMount(false);
        setTestMissionId(null);
        setArenaStartAdminPracticeLab(true);
        setView('space-pirates-arena');
      });
      return;
    }

    if (view === 'space-pirates-arena') {
      if (arenaOverlay === suite) return;
      runGuardedNavigation(() => setArenaOverlay(suite), ['arena-docking']);
      return;
    }
    if (view === suite) return;
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setTestMissionId(null);
      setView(suite);
    });
  };

  const handleGlobalLogout = () => {
    runGuardedNavigation(() => {
      void handleLogout();
    });
  };

  const openArenaLobby = (openBrowser = false) => {
    setArenaOpenBrowserOnMount(openBrowser);
    setArenaOverlay(null);
    setTestMissionId(null);
    setView('space-pirates-arena');
  };

  const handleJoinArenaRoomFromComms = (roomId: string) => {
    const clean = roomId.trim();
    if (!clean) return;
    useCommsUiStore.getState().closeModal();
    runGuardedNavigation(() => {
      setArenaOverlay(null);
      setArenaOpenBrowserOnMount(false);
      setPendingJoinRoomId(clean);
      setView('space-pirates-arena');
    });
  };

  const renderActiveView = (): React.ReactNode => {
    if (view === 'main-menu') {
      return (
        <MainMenu
          player={player}
          onNavigate={(next) => {
            if (next === 'developer-settings' && !playerCanAccessDev) return;
            if (next === 'space-pirates-arena') {
              openArenaLobby(false);
              return;
            }
            setArenaOverlay(null);
            setTestMissionId(null);
            setView(next);
          }}
          onOpenArenaBrowser={() => openArenaLobby(true)}
          onOpenMapBuilder={openMapBuilder}
          onLogout={() => {
            void handleLogout();
          }}
        />
      );
    }

    if (view === 'barracks') {
      return (
        <BarracksView
          player={player}
          exitLabel="Main Menu"
          onExit={() => setView('main-menu')}
        />
      );
    }

    if (view === 'store') {
      return (
        <StorefrontView
          player={player}
          exitLabel="Main Menu"
          onExit={() => setView('main-menu')}
          onOpenBarracks={() => setView('barracks')}
        />
      );
    }

    if (view === 'comms') {
      return (
        <E2EECommsView
          player={player}
          exitLabel="Main Menu"
          onExit={() => setView('main-menu')}
          onJoinArenaRoom={handleJoinArenaRoomFromComms}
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

    if (playerCanAccessDev && view === 'developer-settings') {
      return (
        <DeveloperSettingsDashboard
          player={player}
          isAdmin={playerCanAccessDev}
          onNavigateHome={() => setView('main-menu')}
          onSelectSuite={handleSelectDeckOpsSuite}
        />
      );
    }

    if (__ENABLE_ADMIN_TOOLS__ && playerIsAdmin && view === 'spa-admin' && LazySPAAdminDashboard) {
      return (
        <Suspense fallback={StudioFallback}>
          <LazySPAAdminDashboard
            player={player}
            onBackToMenu={() => setView('main-menu')}
            onSelectSuite={handleSelectDeckOpsSuite}
          />
        </Suspense>
      );
    }

    if (__ENABLE_ADMIN_TOOLS__ && playerIsAdmin && view === 'campaign-builder' && LazyCampaignBuilderStudio) {
      return (
        <Suspense fallback={StudioFallback}>
          <LazyCampaignBuilderStudio
            player={player}
            onExit={() => setView('main-menu')}
            onSelectSuite={handleSelectDeckOpsSuite}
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
          <LazyAccountsAdminDashboard
            player={player}
            onBackToMenu={() => setView('main-menu')}
            onSelectSuite={handleSelectDeckOpsSuite}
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
              externalOverlayOpen={Boolean(arenaOverlay)}
              initialOpenRoomBrowser={arenaOpenBrowserOnMount}
              onConsumedInitialRoomBrowser={() => setArenaOpenBrowserOnMount(false)}
              initialAdminPracticeLab={arenaStartAdminPracticeLab}
              onConsumedInitialAdminPracticeLab={() => setArenaStartAdminPracticeLab(false)}
              initialJoinRoomId={pendingJoinRoomId}
              onConsumedInitialJoinRoom={() => setPendingJoinRoomId(null)}
              onExitToMenu={() => {
                setArenaOverlay(null);
                setArenaOpenBrowserOnMount(false);
                setView('main-menu');
              }}
              onOpenBarracks={() => setArenaOverlay('barracks')}
              onOpenMapBuilder={() => {
                setMapBuilderInitialTab('composer');
                setArenaOverlay('universal-map-builder');
              }}
              onOpenAdmin={
                __ENABLE_ADMIN_TOOLS__ && playerIsAdmin
                  ? () => setArenaOverlay('spa-admin')
                  : undefined
              }
              onOpenSettings={
                playerCanAccessDev ? () => setArenaOverlay('developer-settings') : undefined
              }
            />
          </div>

          {arenaOverlay === 'barracks' && (
            <BarracksView
              player={player}
              exitLabel="Return to Lobby"
              onExit={() => closeArenaOverlay(true)}
              onLoadoutsChanged={() => setArenaRefreshNonce((n) => n + 1)}
            />
          )}

          {arenaOverlay === 'store' && (
            <StorefrontView
              player={player}
              exitLabel="Return to Lobby"
              onExit={() => closeArenaOverlay(true)}
              onOpenBarracks={() => setArenaOverlay('barracks')}
            />
          )}

          {arenaOverlay === 'universal-map-builder' && (
            <Suspense fallback={StudioFallback}>
              <LazyUniversalMapBuilder
                player={player}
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
                onSelectSuite={handleSelectDeckOpsSuite}
              />
            </Suspense>
          )}

          {__ENABLE_ADMIN_TOOLS__ &&
            playerIsAdmin &&
            arenaOverlay === 'campaign-builder' &&
            LazyCampaignBuilderStudio && (
              <Suspense fallback={StudioFallback}>
                <LazyCampaignBuilderStudio
                  player={player}
                  onExit={() => closeArenaOverlay(false)}
                  onSelectSuite={handleSelectDeckOpsSuite}
                  onLaunchTestMission={(missionId) => {
                    setArenaOverlay(null);
                    setTestMissionId(missionId);
                    setView('campaign-mode');
                  }}
                />
              </Suspense>
            )}

          {__ENABLE_ADMIN_TOOLS__ &&
            playerIsSuperAdmin &&
            arenaOverlay === 'accounts-admin' &&
            LazyAccountsAdminDashboard && (
              <Suspense fallback={StudioFallback}>
                <LazyAccountsAdminDashboard
                  player={player}
                  onBackToMenu={() => closeArenaOverlay(false)}
                  onSelectSuite={handleSelectDeckOpsSuite}
                />
              </Suspense>
            )}

          {playerCanAccessDev && arenaOverlay === 'developer-settings' && (
            <DeveloperSettingsDashboard
              player={player}
              isAdmin={playerCanAccessDev}
              onNavigateHome={() => closeArenaOverlay(false)}
              onSelectSuite={handleSelectDeckOpsSuite}
            />
          )}
        </>
      );
    }

    if (view === 'universal-map-builder') {
      return (
        <Suspense fallback={StudioFallback}>
          <LazyUniversalMapBuilder
            player={player}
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
          if (next === 'developer-settings' && !playerCanAccessDev) return;
          if (next === 'space-pirates-arena') {
            openArenaLobby(false);
            return;
          }
          setArenaOverlay(null);
          setView(next);
        }}
        onOpenArenaBrowser={() => openArenaLobby(true)}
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
          commsDrawerOpen={commsModalOpen}
          submodeTag={effectiveSubmodeTag}
          activeDeckOpsSuite={activeDeckOpsSuite}
          onNavigateHome={handleGlobalHome}
          onSelectPlay={handleGlobalPlay}
          onOpenPlayModal={() => {
            useCommsUiStore.getState().closeModal();
            setPlayModalOpen(true);
          }}
          onSelectFleet={handleGlobalFleet}
          onSelectArmory={handleGlobalArmory}
          onToggleComms={handleToggleComms}
          onOpenClientSettings={() => useClientSettingsUiStore.getState().openSidebar()}
          onSelectDeckOpsSuite={handleSelectDeckOpsSuite}
          onLogout={handleGlobalLogout}
        />
      )}

      <main className="flex-1 min-h-0 overflow-hidden relative">{renderActiveView()}</main>

      {/* Persistent Centered 3-Pane Tactical Comms Modal (Zero Unmount of Underlying View) */}
      <FleetCommsModal
        player={player}
        disabled={!showGlobalNav}
        onJoinArenaRoom={handleJoinArenaRoomFromComms}
      />

      {/* Shell-level Global Play Mode Picker Modal (Arena, Multiplayer, Campaign, Map Builder) */}
      <PlayModeModal
        open={playModalOpen}
        onOpenChange={setPlayModalOpen}
        player={player}
        onNavigate={(next) => {
          if (next === 'developer-settings' && !playerCanAccessDev) return;
          runGuardedNavigation(() => {
            if (next === 'space-pirates-arena') {
              openArenaLobby(false);
              return;
            }
            setArenaOverlay(null);
            setTestMissionId(null);
            setView(next);
          });
        }}
        onOpenArenaBrowser={() => {
          runGuardedNavigation(() => {
            openArenaLobby(true);
          });
        }}
        onOpenMapBuilder={(tab) => {
          runGuardedNavigation(() => {
            setArenaOverlay(null);
            setTestMissionId(null);
            openMapBuilder(tab);
          });
        }}
      />

      {/* Bottom-Right Minimized Lobby Chat Dock (auto-hidden when modal open or in-match) */}
      <CommsLobbyDock
        player={player}
        hidden={!showGlobalNav}
        onJoinArenaRoom={handleJoinArenaRoomFromComms}
      />

      {/* Shell-level global Variable & Config Reference Modal */}
      <VariableInfoModal
        activeAdminTab={activeAdminTab}
        onNavigateTab={onNavigateAdminTab ?? undefined}
      />

      {/* Shell-level Universal Right-Side Account & Client Settings Sidebar (all players) */}
      <ClientSettingsSidebar
        player={player}
        onOpenWallet={handleOpenWallet}
        onLogout={handleGlobalLogout}
      />

      {/* Shell-level non-blocking Floating Diagnostic Telemetry Window (dev_tester / admin only) */}
      {playerCanAccessDev && (
        <DiagnosticsTelemetryModal
          boundsRef={shellContainerRef}
          isAdmin={playerCanAccessDev}
        />
      )}

      {/* Shell-level Floating Unified Media Library & Pre-Save Cutout Uploader (admin only) */}
      {__ENABLE_ADMIN_TOOLS__ &&
        playerIsAdmin &&
        mediaLibraryOpen &&
        LazyUnifiedMediaLibraryWindow && (
          <Suspense fallback={null}>
            <LazyUnifiedMediaLibraryWindow boundsRef={shellContainerRef} />
          </Suspense>
        )}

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

      {/* Steam-style Fullscreen Enforcement Gate (blocks windowed UI without unmounting WebGL2/WebSocket) */}
      <FullscreenGateOverlay
        visible={!isFullscreen && !isLoggingOut}
        fsError={fsError}
        username={player.username}
        onResumeFullscreen={enterFullscreen}
        onLogout={handleLogout}
      />
    </div>
  );
}
