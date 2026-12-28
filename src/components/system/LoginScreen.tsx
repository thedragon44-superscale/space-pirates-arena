// src/components/system/LoginScreen.tsx
import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  LogOut,
  Maximize2,
  Radio,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import { useServerConfig } from '../../hooks/useServerConfig';
import {
  DEFAULT_LOGIN_SHOWCASE_CONFIG,
  type LoginShowcaseConfig,
  fetchPublicLoginShowcase,
} from '../../services/loginShowcaseService';
import {
  PlayerSession,
  loginPlayer,
  normalizePlayerRole,
  persistAuthToken,
  registerPlayer,
} from '../../services/walletService';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LoginCrestDossierCard } from './LoginCrestDossierCard';
import { LoginHeroSpreadCard } from './LoginHeroSpreadCard';
import { ServerEndpointPicker } from './ServerEndpointPicker';
import spaLoginBg from '../../assets/spa_login.webp';

export interface ReadySessionInfo {
  player: PlayerSession;
  balanceCents?: number;
}

interface LoginScreenProps {
  onLoginSuccess: (player: PlayerSession) => void;
  onSessionReady?: (session: ReadySessionInfo) => void;
  readySession?: ReadySessionInfo | null;
  onEnterCockpit?: () => Promise<void> | void;
  onLogoutReadySession?: () => void;
  enterFullscreen: () => Promise<boolean>;
  exitFullscreen?: () => Promise<void>;
  fsError?: string | null;
  clearFsError?: () => void;
  sessionNotice?: string | null;
  onDismissSessionNotice?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  onSessionReady,
  readySession = null,
  onEnterCockpit,
  onLogoutReadySession,
  enterFullscreen,
  fsError = null,
  clearFsError,
  sessionNotice = null,
  onDismissSessionNotice,
}) => {
  const { apiBaseUrl, isLocked } = useServerConfig();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [enteringCockpit, setEnteringCockpit] = useState(false);
  const [serverEditorOpen, setServerEditorOpen] = useState(false);

  // Frame-0 compiled fallback manifest so auth is never blocked by network I/O.
  const [showcase, setShowcase] = useState<LoginShowcaseConfig>(DEFAULT_LOGIN_SHOWCASE_CONFIG);

  // Silently hydrate editorial spread from the active server on mount / endpoint change.
  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    void fetchPublicLoginShowcase(apiBaseUrl, controller.signal).then((remote) => {
      if (cancelled || !remote) return;
      setShowcase(remote);
    });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [apiBaseUrl]);

  const handleEnterCockpitClick = async () => {
    if (!onEnterCockpit || enteringCockpit) return;
    setError('');
    setEnteringCockpit(true);
    try {
      await onEnterCockpit();
    } finally {
      setEnteringCockpit(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    clearFsError?.();
    onDismissSessionNotice?.();

    const trimmedUser = username.trim();
    if (trimmedUser.length < 3 || password.length < 4) {
      setError('Username must be at least 3 characters and password at least 4 characters.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    // Authenticate BEFORE requesting fullscreen so wrong credentials never flash fullscreen.
    setLoading(true);
    try {
      const data =
        mode === 'register'
          ? await registerPlayer(trimmedUser, password)
          : await loginPlayer(trimmedUser, password);

      if (data.success && data.playerId && data.username && data.token) {
        const playerSession: PlayerSession = {
          id: data.playerId,
          username: data.username,
          role: normalizePlayerRole(data.role),
          token: data.token,
        };
        persistAuthToken(data.token);
        const entered = await enterFullscreen();
        if (entered) {
          onLoginSuccess(playerSession);
        } else if (onSessionReady) {
          // Fullscreen was rejected (e.g. gesture expired during fetch): transition to Session Verified gate
          // so the player can click "Enter Cockpit" once without re-typing credentials.
          onSessionReady({
            player: playerSession,
            balanceCents: data.balanceCents,
          });
        } else {
          onLoginSuccess(playerSession);
        }
      } else {
        setError(data.message || 'Authentication failed');
      }
    } catch (err) {
      const httpStatus = (err as { status?: number } | null)?.status;
      if (typeof httpStatus === 'number' && err instanceof Error && err.message.trim()) {
        setError(err.message);
      } else {
        setError(`Unable to reach auth server at ${apiBaseUrl}`);
      }
    } finally {
      setLoading(false);
    }
  };

  const isRegister = mode === 'register';
  const isSessionReady = Boolean(readySession);
  const displayHost = apiBaseUrl.replace(/^https?:\/\//, '');

  const renderUplinkFooter = () => (
    <div className="pt-2.5 border-t border-[var(--spa-border-dim)] shrink-0">
      <TelemetryWell
        compact
        contentClassName="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--spa-text-secondary)]"
      >
        <span className="truncate">
          UPLINK:{' '}
          <strong className="text-[var(--spa-amber-hot)]">{displayHost}</strong>
        </span>
        {__ENABLE_ADMIN_TOOLS__ && !isLocked ? (
          <Popover open={serverEditorOpen} onOpenChange={setServerEditorOpen}>
            <PopoverTrigger
              render={
                <ChamferButton
                  type="button"
                  variant="telemetry"
                  size="xs"
                  className="shrink-0"
                >
                  <SlidersHorizontal className="size-3" />
                  <span>{serverEditorOpen ? 'Hide Server' : 'Change Server'}</span>
                </ChamferButton>
              }
            />
            <PopoverContent
              side="top"
              align="end"
              sideOffset={8}
              className="w-[360px] max-w-[92vw] p-3 border border-[var(--spa-border-cyan)]"
            >
              <ServerEndpointPicker
                compact
                onEndpointChanged={() => setError('')}
              />
            </PopoverContent>
          </Popover>
        ) : (
          <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-emerald)] shrink-0">
            Official
          </span>
        )}
      </TelemetryWell>
    </div>
  );

  return (
    <TooltipProvider delay={150}>
      <div className="relative w-full min-h-screen lg:h-screen lg:overflow-hidden overflow-y-auto bg-[#050811] flex flex-col text-slate-100 select-none">
        {/* Subtle Atmospheric Widescreen Backdrop */}
        <img
          src={spaLoginBg}
          alt=""
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 w-full h-full object-cover opacity-20 scale-105 blur-[2px]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_25%_15%,rgba(0,229,255,0.10),transparent_48%),linear-gradient(180deg,rgba(5,8,17,0.84)_0%,rgba(5,8,17,0.94)_100%)]"
        />

        {/* 1. Top Issue Masthead (~32px Fixed Height) */}
        <header className="relative z-10 h-8 shrink-0 px-3.5 sm:px-5 bg-[#070b15]/95 border-b border-[rgba(0,229,255,0.28)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-[11px] font-black uppercase tracking-[0.18em] text-[var(--spa-cyan)] shrink-0">
              SPA // {showcase.mastheadTag}
            </span>
            <span className="hidden sm:inline-block h-3 w-[1px] bg-[var(--spa-border-dim)]" />
            <span className="hidden sm:inline-block font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--spa-amber-hot)] truncate">
              {showcase.issueLabel}
            </span>
          </div>

          <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.14em] shrink-0">
            <span className="inline-flex items-center gap-1.5 text-[var(--spa-emerald)]">
              <Radio className="size-3 animate-pulse" />
              <span>Uplink Live</span>
            </span>
            <span className="hidden md:inline-block text-[var(--spa-text-muted)]">·</span>
            <span className="hidden md:inline-block text-[var(--spa-text-secondary)] max-w-[200px] truncate">
              {displayHost}
            </span>
          </div>
        </header>

        {/* 2. Two-Tier Editorial Grid (Bottom-First Height Reservation on lg+, Auth-First on <lg) */}
        <main className="relative z-10 flex-1 min-h-0 w-full max-w-[1920px] mx-auto p-3 sm:p-4 grid grid-cols-1 gap-3 lg:grid-cols-[minmax(420px,440px)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)_minmax(404px,46%)] animate-menu-in">
          {/* Bottom-Left on Desktop / First on Mobile: Auth / Session Bulkhead */}
          <section
            aria-label="Commander Authentication"
            className="order-1 lg:order-none lg:col-start-1 lg:row-start-2 min-h-0 flex flex-col"
          >
            {isSessionReady && readySession ? (
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent="emerald"
                microgrid
                className="h-full shadow-[0_20px_56px_rgba(0,0,0,0.85)]"
                contentClassName="h-full p-4 sm:p-5 flex flex-col justify-between gap-3.5"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-col gap-1 border-b border-[var(--spa-border-dim)] pb-3">
                    <div className="flex items-center gap-1.5 text-[10px] font-mono font-bold uppercase tracking-[0.18em] text-[var(--spa-emerald)]">
                      <ShieldCheck className="size-3.5 shrink-0" />
                      <span>Session Verified</span>
                    </div>
                    <div className="font-display text-2xl font-extrabold uppercase tracking-[0.12em] text-[var(--spa-text-primary)] truncate">
                      {readySession.player.username}
                    </div>
                    <p className="text-xs font-mono text-[var(--spa-text-secondary)] leading-relaxed">
                      Enter fullscreen cockpit mode to resume your command bridge session.
                    </p>
                  </div>

                  {fsError && (
                    <TelemetryWell
                      tone="danger"
                      contentClassName="px-3 py-2 flex items-start gap-2 text-xs text-[#ffb4c2] leading-snug"
                    >
                      <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-[var(--spa-danger)]" />
                      <span role="alert">{fsError}</span>
                    </TelemetryWell>
                  )}

                  <div className="flex flex-col gap-2">
                    <ChamferButton
                      type="button"
                      variant="primary"
                      size="md"
                      disabled={enteringCockpit}
                      onClick={() => {
                        void handleEnterCockpitClick();
                      }}
                      className="w-full h-11 text-sm tracking-[0.16em]"
                    >
                      <Maximize2 className="size-4 shrink-0" />
                      <span>{enteringCockpit ? 'Entering Cockpit...' : 'Enter Cockpit'}</span>
                    </ChamferButton>

                    <ChamferButton
                      type="button"
                      variant="danger"
                      size="md"
                      disabled={enteringCockpit}
                      onClick={() => {
                        setError('');
                        clearFsError?.();
                        onLogoutReadySession?.();
                      }}
                      className="w-full h-9 text-xs tracking-[0.16em]"
                    >
                      <LogOut className="size-3.5 shrink-0" />
                      <span>Log Out</span>
                    </ChamferButton>
                  </div>
                </div>

                {renderUplinkFooter()}
              </TacticalFrame>
            ) : (
              <TacticalFrame
                variant="bulkhead"
                chamfer="lg"
                accent={isRegister ? 'amber' : 'cyan'}
                microgrid
                className="h-full shadow-[0_20px_56px_rgba(0,0,0,0.85)]"
                contentClassName="h-full p-4 sm:p-5 flex flex-col"
              >
                <form
                  onSubmit={handleSubmit}
                  className="h-full flex flex-col justify-between gap-2.5"
                >
                  <div className="flex flex-col gap-2.5">
                    {/* Mode Toggle Segmented Control */}
                    <ToggleGroup
                      multiple={false}
                      spacing={1}
                      value={[mode]}
                      onValueChange={(nextValues) => {
                        if (nextValues.length === 0) return;
                        const next = nextValues[0];
                        if (next === 'login' || next === 'register') {
                          setMode(next);
                          setError('');
                          onDismissSessionNotice?.();
                        }
                      }}
                      aria-label="Authentication Mode"
                      className="w-full grid grid-cols-2 rounded-none p-0.5 gap-1 bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]"
                    >
                      <ToggleGroupItem
                        value="login"
                        className="h-8 rounded-none font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:text-[var(--spa-cyan)] data-pressed:border data-pressed:border-[var(--spa-border-cyan)] spa-snap cursor-pointer"
                      >
                        Sign In
                      </ToggleGroupItem>
                      <ToggleGroupItem
                        value="register"
                        className="h-8 rounded-none font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-amber-dim)] data-pressed:text-[var(--spa-amber-hot)] data-pressed:border data-pressed:border-[var(--spa-border-amber)] spa-snap cursor-pointer"
                      >
                        Create Account
                      </ToggleGroupItem>
                    </ToggleGroup>

                    {sessionNotice && !error && (
                      <TelemetryWell
                        tone="amber"
                        contentClassName="px-3 py-1.5 flex items-start gap-2 text-[11px] text-[#ffe1a6] leading-snug"
                      >
                        <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-[var(--spa-amber-hot)]" />
                        <span role="status" className="line-clamp-2">
                          {sessionNotice}
                        </span>
                      </TelemetryWell>
                    )}

                    {error && (
                      <TelemetryWell
                        tone="danger"
                        contentClassName="px-3 py-1.5 flex items-start gap-2 text-[11px] text-[#ffb4c2] leading-snug"
                      >
                        <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-[var(--spa-danger)]" />
                        <span role="alert" className="line-clamp-2">
                          {error}
                        </span>
                      </TelemetryWell>
                    )}

                    <div className="flex flex-col gap-2">
                      <div className="flex flex-col gap-1">
                        <Label
                          htmlFor="login-username"
                          className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-[var(--spa-cyan)]"
                        >
                          Commander Callsign
                        </Label>
                        <Input
                          id="login-username"
                          name="username"
                          type="text"
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          required
                          autoComplete="username"
                          placeholder="Enter username"
                          className="spa-input-deck h-9 px-3 rounded-none text-sm font-mono text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)]"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <Label
                          htmlFor="login-password"
                          className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-[var(--spa-cyan)]"
                        >
                          Access Key
                        </Label>
                        <Input
                          id="login-password"
                          name="password"
                          type="password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          required
                          autoComplete={isRegister ? 'new-password' : 'current-password'}
                          placeholder="Enter password"
                          className="spa-input-deck h-9 px-3 rounded-none text-sm font-mono text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)]"
                        />
                      </div>

                      {isRegister && (
                        <div className="flex flex-col gap-1">
                          <Label
                            htmlFor="login-confirm-password"
                            className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-[var(--spa-amber-hot)]"
                          >
                            Confirm Access Key
                          </Label>
                          <Input
                            id="login-confirm-password"
                            name="confirmPassword"
                            type="password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            required
                            autoComplete="new-password"
                            placeholder="Re-enter password"
                            className="spa-input-deck h-9 px-3 rounded-none text-sm font-mono text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)]"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2.5">
                    <ChamferButton
                      type="submit"
                      variant="primary"
                      size="md"
                      disabled={loading}
                      className="w-full h-10 text-xs sm:text-sm tracking-[0.16em]"
                    >
                      <span>
                        {loading
                          ? isRegister
                            ? 'Creating Account...'
                            : 'Authenticating...'
                          : isRegister
                          ? 'Register & Enter Bridge'
                          : 'Access Command Bridge'}
                      </span>
                      {!loading && <ArrowRight className="size-4" />}
                    </ChamferButton>

                    {renderUplinkFooter()}
                  </div>
                </form>
              </TacticalFrame>
            )}
          </section>

          {/* Top Row on Desktop / Second on Mobile: Full-Width Hero Mechanics Card */}
          <section
            aria-label="Featured Mechanics Spread"
            className="order-2 lg:order-none lg:col-span-2 lg:row-start-1 min-h-0 flex flex-col"
          >
            <LoginHeroSpreadCard slides={showcase.heroSlides} />
          </section>

          {/* Bottom-Right on Desktop / Third on Mobile: Faction & Esports Crest Wild Card */}
          <section
            aria-label="Faction and Squad Crests"
            className="order-3 lg:order-none lg:col-start-2 lg:row-start-2 min-h-0 flex flex-col"
          >
            <LoginCrestDossierCard wildCard={showcase.wildCard} />
          </section>
        </main>
      </div>
    </TooltipProvider>
  );
};
