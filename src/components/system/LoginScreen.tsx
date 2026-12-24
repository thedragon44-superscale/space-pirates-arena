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
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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

        {/* Prominent Left-Side Holographic HUD Panel (Translucent + Sharp Edges) */}
        <div className="relative z-10 w-full max-w-[430px] xl:max-w-[460px] animate-menu-in">
          {/* Soft Cosmic Neon Halo */}
          <div
            className={`pointer-events-none absolute -inset-1 rounded-none blur-2xl opacity-30 transition-colors duration-300 ${
              isRegister
                ? 'bg-gradient-to-br from-cyan-400/45 via-fuchsia-500/20 to-amber-400/25'
                : 'bg-gradient-to-br from-fuchsia-500/40 via-cyan-400/25 to-orange-500/35'
            }`}
          />

          {isSessionReady && readySession ? (
            <div className="relative rounded-none bg-[#090516]/35 backdrop-blur-[6px] border border-cyan-300/30 shadow-[0_18px_55px_rgba(4,2,14,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] p-5 sm:p-7 flex flex-col gap-5">
              {/* Sharp Right-Angle Tactical HUD Corner Brackets */}
              <span className="pointer-events-none absolute -top-[1px] -left-[1px] w-5 h-5 border-t-2 border-l-2 border-cyan-400/85" />
              <span className="pointer-events-none absolute -top-[1px] -right-[1px] w-5 h-5 border-t-2 border-r-2 border-fuchsia-400/85" />
              <span className="pointer-events-none absolute -bottom-[1px] -left-[1px] w-5 h-5 border-b-2 border-l-2 border-fuchsia-400/85" />
              <span className="pointer-events-none absolute -bottom-[1px] -right-[1px] w-5 h-5 border-b-2 border-r-2 border-amber-400/85" />

              <div className="flex flex-col gap-2 border-b border-cyan-300/20 pb-4">
                <div className="flex items-center gap-1.5 text-[11px] font-mono font-semibold uppercase tracking-[0.18em] text-emerald-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)]">
                  <ShieldCheck className="size-3.5 shrink-0" />
                  <span>Session Verified</span>
                </div>
                <div className="font-display text-2xl font-extrabold uppercase tracking-[0.12em] text-white drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] truncate">
                  {readySession.player.username}
                </div>
                <p className="text-xs font-mono text-slate-200/90 leading-relaxed drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]">
                  Enter fullscreen cockpit mode to resume your command bridge session.
                </p>
              </div>

              {fsError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 px-4 py-2.5 rounded-none bg-rose-950/75 backdrop-blur-md border border-rose-400/60 text-rose-100 text-xs font-mono leading-relaxed shadow-[0_0_16px_rgba(244,63,94,0.25)]"
                >
                  <AlertTriangle className="size-3.5 shrink-0 mt-0.5 text-rose-300" />
                  <span>{fsError}</span>
                </div>
              )}

              <div className="flex flex-col gap-3">
                <Button
                  type="button"
                  disabled={enteringCockpit}
                  onClick={() => {
                    void handleEnterCockpitClick();
                  }}
                  className="w-full h-14 rounded-none font-display text-lg font-extrabold uppercase tracking-[0.16em] gap-2.5 cursor-pointer border bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 hover:brightness-110 text-slate-950 border-amber-200/60 shadow-[0_0_28px_rgba(249,115,22,0.5),inset_0_1px_0_rgba(255,255,255,0.45)]"
                >
                  <Maximize2 className="size-4.5 shrink-0" />
                  <span className="drop-shadow-[0_1px_0_rgba(255,255,255,0.25)]">
                    {enteringCockpit ? 'Entering Cockpit...' : 'ENTER COCKPIT'}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  disabled={enteringCockpit}
                  onClick={() => {
                    setError('');
                    clearFsError?.();
                    onLogoutReadySession?.();
                  }}
                  className="w-full h-11 rounded-none font-display text-sm font-bold uppercase tracking-[0.16em] gap-2 cursor-pointer bg-[#070414]/65 hover:bg-rose-950/75 border-fuchsia-400/45 hover:border-rose-400/80 text-slate-100 hover:text-white"
                >
                  <LogOut className="size-4 shrink-0" />
                  <span>LOG OUT</span>
                </Button>
              </div>

              {/* Uplink Footer Bar */}
              <div className="pt-3 border-t border-cyan-300/20 flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-200 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]">
                  <span className="truncate">
                    UPLINK:{' '}
                    <strong className="text-amber-300">
                      {apiBaseUrl.replace(/^https?:\/\//, '')}
                    </strong>
                  </span>
                  {__ENABLE_ADMIN_TOOLS__ && !isLocked ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() => setServerEditorOpen((prev) => !prev)}
                      className="bg-[#070414]/45 hover:bg-fuchsia-500/25 border-cyan-300/30 hover:border-fuchsia-400/60 text-cyan-200 hover:text-white cursor-pointer shrink-0"
                    >
                      <SlidersHorizontal className="size-3" />
                      <span>{serverEditorOpen ? 'Hide Server' : 'Change Server'}</span>
                    </Button>
                  ) : (
                    <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-emerald-300/90 shrink-0">
                      Official
                    </span>
                  )}
                </div>

                {__ENABLE_ADMIN_TOOLS__ && !isLocked && serverEditorOpen && (
                  <div className="p-3 rounded-none bg-[#070414]/78 backdrop-blur-md border border-fuchsia-400/35">
                    <ServerEndpointPicker
                      compact
                      onEndpointChanged={() => setError('')}
                    />
                  </div>
                )}
              </div>
            </div>
          ) : (
          <form
            onSubmit={handleSubmit}
            className="relative rounded-none bg-[#090516]/25 backdrop-blur-[6px] border border-cyan-300/25 shadow-[0_18px_55px_rgba(4,2,14,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] p-5 sm:p-7 flex flex-col gap-5"
          >
            {/* Sharp Right-Angle Tactical HUD Corner Brackets */}
            <span className="pointer-events-none absolute -top-[1px] -left-[1px] w-5 h-5 border-t-2 border-l-2 border-cyan-400/85" />
            <span className="pointer-events-none absolute -top-[1px] -right-[1px] w-5 h-5 border-t-2 border-r-2 border-fuchsia-400/85" />
            <span className="pointer-events-none absolute -bottom-[1px] -left-[1px] w-5 h-5 border-b-2 border-l-2 border-fuchsia-400/85" />
            <span className="pointer-events-none absolute -bottom-[1px] -right-[1px] w-5 h-5 border-b-2 border-r-2 border-amber-400/85" />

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
              className="w-full grid grid-cols-2 rounded-none p-1.5 gap-1.5 bg-[#070414]/40 border border-fuchsia-400/25 shadow-[inset_0_1px_8px_rgba(0,0,0,0.45)]"
            >
              <ToggleGroupItem
                value="login"
                className="h-10 rounded-none font-display text-sm font-bold uppercase tracking-[0.16em] text-slate-200/80 hover:text-white hover:bg-white/[0.07] data-pressed:bg-gradient-to-r data-pressed:from-cyan-400/90 data-pressed:via-sky-400/90 data-pressed:to-fuchsia-500/90 data-pressed:text-white data-pressed:border data-pressed:border-cyan-200/40 data-pressed:shadow-[0_0_20px_rgba(34,211,238,0.4)]"
              >
                Sign In
              </ToggleGroupItem>
              <ToggleGroupItem
                value="register"
                className="h-10 rounded-none font-display text-sm font-bold uppercase tracking-[0.16em] text-slate-200/80 hover:text-white hover:bg-white/[0.07] data-pressed:bg-gradient-to-r data-pressed:from-fuchsia-500/90 data-pressed:via-purple-500/90 data-pressed:to-cyan-400/90 data-pressed:text-white data-pressed:border data-pressed:border-fuchsia-200/40 data-pressed:shadow-[0_0_20px_rgba(217,70,239,0.4)]"
              >
                Create Account
              </ToggleGroupItem>
            </ToggleGroup>

            {error && (
              <div className="px-4 py-2.5 rounded-none bg-rose-950/75 backdrop-blur-md border border-rose-400/60 text-rose-100 text-xs leading-relaxed text-center shadow-[0_0_16px_rgba(244,63,94,0.25)]">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-4">
              <div>
                <Label
                  htmlFor="login-username"
                  className="text-xs font-mono font-semibold uppercase tracking-[0.18em] text-cyan-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] mb-1.5"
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
                  className="h-12 px-4 rounded-none bg-[#070414]/45 backdrop-blur-sm border-cyan-300/30 hover:border-cyan-300/50 focus-visible:border-fuchsia-400/90 focus-visible:bg-[#070414]/65 focus-visible:ring-2 focus-visible:ring-fuchsia-500/25 focus-visible:shadow-[0_0_18px_rgba(217,70,239,0.28)] text-white placeholder:text-slate-300/60 text-base font-mono"
                />
              </div>

              <div>
                <Label
                  htmlFor="login-password"
                  className="text-xs font-mono font-semibold uppercase tracking-[0.18em] text-cyan-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] mb-1.5"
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
                  className="h-12 px-4 rounded-none bg-[#070414]/45 backdrop-blur-sm border-cyan-300/30 hover:border-cyan-300/50 focus-visible:border-fuchsia-400/90 focus-visible:bg-[#070414]/65 focus-visible:ring-2 focus-visible:ring-fuchsia-500/25 focus-visible:shadow-[0_0_18px_rgba(217,70,239,0.28)] text-white placeholder:text-slate-300/60 text-base font-mono"
                />
              </div>

              {isRegister && (
                <div>
                  <Label
                    htmlFor="login-confirm-password"
                    className="text-xs font-mono font-semibold uppercase tracking-[0.18em] text-fuchsia-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] mb-1.5"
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
                    className="h-12 px-4 rounded-none bg-[#070414]/45 backdrop-blur-sm border-fuchsia-300/35 hover:border-fuchsia-300/60 focus-visible:border-cyan-400/90 focus-visible:bg-[#070414]/65 focus-visible:ring-2 focus-visible:ring-cyan-400/25 focus-visible:shadow-[0_0_18px_rgba(34,211,238,0.28)] text-white placeholder:text-slate-300/60 text-base font-mono"
                  />
                  <p className="text-xs text-slate-200/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] mt-2 leading-relaxed">
                    Register a commander callsign to save custom Arena loadouts and join PvE/PvP
                    sectors.
                  </p>
                </div>
              )}
            </div>

            {/* Molten Gold/Orange Primary CTA matching ARENA typography & thrusters */}
            <Button
              type="submit"
              disabled={loading}
              className={`mt-1 w-full h-14 rounded-none font-display text-lg font-extrabold uppercase tracking-[0.16em] gap-2.5 cursor-pointer border ${
                isRegister
                  ? 'bg-gradient-to-r from-fuchsia-600 via-orange-500 to-amber-400 hover:brightness-110 text-slate-950 border-amber-200/60 shadow-[0_0_28px_rgba(249,115,22,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]'
                  : 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 hover:brightness-110 text-slate-950 border-amber-200/60 shadow-[0_0_28px_rgba(249,115,22,0.5),inset_0_1px_0_rgba(255,255,255,0.45)]'
              }`}
            >
              <span className="drop-shadow-[0_1px_0_rgba(255,255,255,0.25)]">
                {loading
                  ? isRegister
                    ? 'Creating Account...'
                    : 'Authenticating...'
                  : isRegister
                  ? 'Register & Enter Bridge'
                  : 'Access Command Bridge'}
              </span>
              {!loading && <ArrowRight className="size-4.5" />}
            </Button>

            {/* Uplink Footer Bar */}
            <div className="pt-3 border-t border-cyan-300/20 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-200 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]">
                <span className="truncate">
                  UPLINK:{' '}
                  <strong className="text-amber-300">
                    {apiBaseUrl.replace(/^https?:\/\//, '')}
                  </strong>
                </span>
                {__ENABLE_ADMIN_TOOLS__ && !isLocked ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() => setServerEditorOpen((prev) => !prev)}
                    className="bg-[#070414]/45 hover:bg-fuchsia-500/25 border-cyan-300/30 hover:border-fuchsia-400/60 text-cyan-200 hover:text-white cursor-pointer shrink-0"
                  >
                    <SlidersHorizontal className="size-3" />
                    <span>{serverEditorOpen ? 'Hide Server' : 'Change Server'}</span>
                  </Button>
                ) : (
                  <span className="text-[10px] font-mono uppercase tracking-[0.14em] text-emerald-300/90 shrink-0">
                    Official
                  </span>
                )}
              </div>

              {__ENABLE_ADMIN_TOOLS__ && !isLocked && serverEditorOpen && (
                <div className="p-3 rounded-none bg-[#070414]/78 backdrop-blur-md border border-fuchsia-400/35">
                  <ServerEndpointPicker
                    compact
                    onEndpointChanged={() => setError('')}
                  />
                </div>
              )}
            </div>
          </form>
          )}
        </div>
      </div>
    </TooltipProvider>
  );
};
