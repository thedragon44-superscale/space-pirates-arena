// src/components/system/LoginScreen.tsx
import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, LogOut, Maximize2, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { useServerConfig } from '../../hooks/useServerConfig';
import {
  PlayerSession,
  loginPlayer,
  normalizePlayerRole,
  persistAuthToken,
  registerPlayer,
} from '../../services/walletService';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ChamferButton,
  TacticalFrame,
  TelemetryWell,
} from '@/components/ui/tactical';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ServerEndpointPicker } from './ServerEndpointPicker';
import spaLoginBg from '../../assets/spa_login.webp';

export interface ReadySessionInfo {
  player: PlayerSession;
  balanceCents?: number;
}

interface LoginScreenProps {
  onLoginSuccess: (player: PlayerSession) => void;
  readySession?: ReadySessionInfo | null;
  onEnterCockpit?: () => Promise<void> | void;
  onLogoutReadySession?: () => void;
  enterFullscreen: () => Promise<boolean>;
  exitFullscreen: () => Promise<void>;
  fsError?: string | null;
  clearFsError?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  readySession = null,
  onEnterCockpit,
  onLogoutReadySession,
  enterFullscreen,
  exitFullscreen,
  fsError = null,
  clearFsError,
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

    const trimmedUser = username.trim();
    if (trimmedUser.length < 3 || password.length < 4) {
      setError('Username must be at least 3 characters and password at least 4 characters.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    // Request fullscreen synchronously inside the submit gesture before awaiting network I/O.
    const fullscreenPromise = enterFullscreen();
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
        await fullscreenPromise;
        onLoginSuccess(playerSession);
      } else {
        await fullscreenPromise;
        await exitFullscreen();
        setError(data.message || 'Authentication failed');
      }
    } catch (err) {
      await fullscreenPromise;
      await exitFullscreen();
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

  return (
    <TooltipProvider delay={150}>
      <div className="relative w-screen h-screen overflow-hidden bg-[#050811] flex items-start justify-start px-6 pt-9 sm:px-10 sm:pt-16 lg:px-14 lg:pt-20 text-slate-100 select-none">
        {/* Full-Window Widescreen Artwork */}
        <img
          src={spaLoginBg}
          alt="Space Pirate's Arena"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover object-right sm:object-center"
        />

        {/* Ultra-Light Left Vignette (keeps artwork vibrant behind the translucent HUD) */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070414]/45 via-transparent to-transparent" />

        {/* Left-Side Cockpit Bulkhead Auth Terminal (Parity with Arena / Campaign UI) */}
        <div className="relative z-10 w-full max-w-[430px] xl:max-w-[460px] animate-menu-in">
          {isSessionReady && readySession ? (
            <TacticalFrame
              variant="bulkhead"
              chamfer="lg"
              accent="emerald"
              microgrid
              className="shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
              contentClassName="p-5 sm:p-6 flex flex-col gap-5"
            >
              <div className="flex flex-col gap-1.5 border-b border-[var(--spa-border-dim)] pb-4">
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
                  contentClassName="px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#ffb4c2] leading-relaxed"
                >
                  <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-[var(--spa-danger)]" />
                  <span role="alert">{fsError}</span>
                </TelemetryWell>
              )}

              <div className="flex flex-col gap-2.5">
                <ChamferButton
                  type="button"
                  variant="primary"
                  size="md"
                  disabled={enteringCockpit}
                  onClick={() => {
                    void handleEnterCockpitClick();
                  }}
                  className="w-full h-12 text-sm tracking-[0.16em]"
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
                  className="w-full h-10 text-xs tracking-[0.16em]"
                >
                  <LogOut className="size-3.5 shrink-0" />
                  <span>Log Out</span>
                </ChamferButton>
              </div>

              {/* Uplink Footer Bar */}
              <div className="pt-3 border-t border-[var(--spa-border-dim)] flex flex-col gap-2.5">
                <TelemetryWell
                  compact
                  contentClassName="px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--spa-text-secondary)]"
                >
                  <span className="truncate">
                    UPLINK:{' '}
                    <strong className="text-[var(--spa-amber-hot)]">
                      {apiBaseUrl.replace(/^https?:\/\//, '')}
                    </strong>
                  </span>
                  {__ENABLE_ADMIN_TOOLS__ && !isLocked ? (
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="xs"
                      onClick={() => setServerEditorOpen((prev) => !prev)}
                      className="shrink-0"
                    >
                      <SlidersHorizontal className="size-3" />
                      <span>{serverEditorOpen ? 'Hide Server' : 'Change Server'}</span>
                    </ChamferButton>
                  ) : (
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-emerald)] shrink-0">
                      Official
                    </span>
                  )}
                </TelemetryWell>

                {__ENABLE_ADMIN_TOOLS__ && !isLocked && serverEditorOpen && (
                  <TelemetryWell contentClassName="p-3">
                    <ServerEndpointPicker
                      compact
                      onEndpointChanged={() => setError('')}
                    />
                  </TelemetryWell>
                )}
              </div>
            </TacticalFrame>
          ) : (
          <TacticalFrame
            variant="bulkhead"
            chamfer="lg"
            accent={isRegister ? 'amber' : 'cyan'}
            microgrid
            className="shadow-[0_24px_64px_rgba(0,0,0,0.88)]"
            contentClassName="p-5 sm:p-6"
          >
            <form onSubmit={handleSubmit} className="flex flex-col gap-5">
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
                  }
                }}
                aria-label="Authentication Mode"
                className="w-full grid grid-cols-2 rounded-none p-1 gap-1 bg-[var(--spa-surface-well)] border-2 border-[var(--spa-border-dim)]"
              >
                <ToggleGroupItem
                  value="login"
                  className="h-9 rounded-none font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-cyan-dim)] data-pressed:text-[var(--spa-cyan)] data-pressed:border data-pressed:border-[var(--spa-border-cyan)] spa-snap cursor-pointer"
                >
                  Sign In
                </ToggleGroupItem>
                <ToggleGroupItem
                  value="register"
                  className="h-9 rounded-none font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-secondary)] hover:text-[var(--spa-text-primary)] data-pressed:bg-[var(--spa-amber-dim)] data-pressed:text-[var(--spa-amber-hot)] data-pressed:border data-pressed:border-[var(--spa-border-amber)] spa-snap cursor-pointer"
                >
                  Create Account
                </ToggleGroupItem>
              </ToggleGroup>

              {error && (
                <TelemetryWell
                  tone="danger"
                  contentClassName="px-3.5 py-2.5 flex items-start gap-2 text-xs text-[#ffb4c2] leading-relaxed"
                >
                  <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-[var(--spa-danger)]" />
                  <span role="alert">{error}</span>
                </TelemetryWell>
              )}

              <div className="flex flex-col gap-3.5">
                <div className="flex flex-col gap-1.5">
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
                    className="spa-input-deck h-11 px-3.5 rounded-none text-sm font-mono text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)]"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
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
                    className="spa-input-deck h-11 px-3.5 rounded-none text-sm font-mono text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)]"
                  />
                </div>

                {isRegister && (
                  <div className="flex flex-col gap-1.5">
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
                      className="spa-input-deck h-11 px-3.5 rounded-none text-sm font-mono text-[var(--spa-text-primary)] placeholder:text-[var(--spa-text-muted)]"
                    />
                    <p className="text-[11px] font-mono text-[var(--spa-text-secondary)] leading-relaxed mt-0.5">
                      Register a commander callsign to save custom Arena loadouts and join PvE/PvP
                      sectors.
                    </p>
                  </div>
                )}
              </div>

              <ChamferButton
                type="submit"
                variant="primary"
                size="md"
                disabled={loading}
                className="w-full h-12 text-sm tracking-[0.16em]"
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

              {/* Uplink Footer Bar */}
              <div className="pt-3 border-t border-[var(--spa-border-dim)] flex flex-col gap-2.5">
                <TelemetryWell
                  compact
                  contentClassName="px-3 py-2 flex items-center justify-between gap-2 text-[11px] font-mono text-[var(--spa-text-secondary)]"
                >
                  <span className="truncate">
                    UPLINK:{' '}
                    <strong className="text-[var(--spa-amber-hot)]">
                      {apiBaseUrl.replace(/^https?:\/\//, '')}
                    </strong>
                  </span>
                  {__ENABLE_ADMIN_TOOLS__ && !isLocked ? (
                    <ChamferButton
                      type="button"
                      variant="telemetry"
                      size="xs"
                      onClick={() => setServerEditorOpen((prev) => !prev)}
                      className="shrink-0"
                    >
                      <SlidersHorizontal className="size-3" />
                      <span>{serverEditorOpen ? 'Hide Server' : 'Change Server'}</span>
                    </ChamferButton>
                  ) : (
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-[var(--spa-emerald)] shrink-0">
                      Official
                    </span>
                  )}
                </TelemetryWell>

                {__ENABLE_ADMIN_TOOLS__ && !isLocked && serverEditorOpen && (
                  <TelemetryWell contentClassName="p-3">
                    <ServerEndpointPicker
                      compact
                      onEndpointChanged={() => setError('')}
                    />
                  </TelemetryWell>
                )}
              </div>
            </form>
          </TacticalFrame>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
};
