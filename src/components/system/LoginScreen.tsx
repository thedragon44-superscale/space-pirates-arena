// src/components/system/LoginScreen.tsx
import React, { useState } from 'react';
import { useServerConfig } from '../../hooks/useServerConfig';
import {
  PlayerSession,
  loginPlayer,
  registerPlayer,
} from '../../services/walletService';
import { IconArrowRight, IconSliders } from '../common/TacticalIcons';
import { ServerEndpointPicker } from './ServerEndpointPicker';
import spaLoginBg from '../../assets/spa_login.png';

interface LoginScreenProps {
  onLoginSuccess: (player: PlayerSession) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const { apiBaseUrl } = useServerConfig();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [serverEditorOpen, setServerEditorOpen] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedUser = username.trim();
    if (trimmedUser.length < 3 || password.length < 4) {
      setError('Username must be at least 3 characters and password at least 4 characters.');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const data =
        mode === 'register'
          ? await registerPlayer(trimmedUser, password)
          : await loginPlayer(trimmedUser, password);

      if (data.success && data.playerId && data.username) {
        const playerSession: PlayerSession = {
          id: data.playerId,
          username: data.username,
          role: data.role === 'house_admin' ? 'house_admin' : 'player',
          token: data.token,
        };
        localStorage.setItem('spacetactics_user', JSON.stringify(playerSession));
        onLoginSuccess(playerSession);
      } else {
        setError(data.message || 'Authentication failed');
      }
    } catch {
      setError(`Unable to reach auth server at ${apiBaseUrl}`);
    } finally {
      setLoading(false);
    }
  };

  const isRegister = mode === 'register';

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#050811] flex items-start justify-start px-6 pt-9 sm:px-10 sm:pt-16 lg:px-14 lg:pt-20 text-slate-100 select-none">
      {/* Full-Window Widescreen Artwork */}
      <img
        src={spaLoginBg}
        alt="Space Pirate's Arena"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-right sm:object-center"
      />

      {/* Ultra-Light Left Vignette (keeps artwork vibrant behind the translucent HUD) */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#070414]/45 via-transparent to-transparent" />

      {/* Prominent Left-Side Holographic HUD Panel */}
      <div className="relative z-10 w-full max-w-[430px] xl:max-w-[460px] animate-menu-in">
        {/* Soft Cosmic Neon Halo */}
        <div
          className={`pointer-events-none absolute -inset-1 rounded-2xl blur-2xl opacity-30 transition-colors duration-300 ${
            isRegister
              ? 'bg-gradient-to-br from-cyan-400/45 via-fuchsia-500/20 to-amber-400/25'
              : 'bg-gradient-to-br from-fuchsia-500/40 via-cyan-400/25 to-orange-500/35'
          }`}
        />

        <form
          onSubmit={handleSubmit}
          className="relative rounded-2xl bg-[#090516]/25 backdrop-blur-[6px] border border-cyan-300/25 shadow-[0_18px_55px_rgba(4,2,14,0.55),inset_0_1px_0_rgba(255,255,255,0.14)] p-5 sm:p-7 flex flex-col gap-5"
        >
          {/* Tactical HUD Corner Brackets matching the circular reticle */}
          <span className="pointer-events-none absolute -top-[1px] -left-[1px] w-5 h-5 border-t-2 border-l-2 border-cyan-400/85 rounded-tl-2xl" />
          <span className="pointer-events-none absolute -top-[1px] -right-[1px] w-5 h-5 border-t-2 border-r-2 border-fuchsia-400/85 rounded-tr-2xl" />
          <span className="pointer-events-none absolute -bottom-[1px] -left-[1px] w-5 h-5 border-b-2 border-l-2 border-fuchsia-400/85 rounded-bl-2xl" />
          <span className="pointer-events-none absolute -bottom-[1px] -right-[1px] w-5 h-5 border-b-2 border-r-2 border-amber-400/85 rounded-br-2xl" />

          {/* Mode Toggle Segmented Control */}
          <div className="grid grid-cols-2 rounded-xl p-1.5 gap-1.5 bg-[#070414]/40 border border-fuchsia-400/25 shadow-[inset_0_1px_8px_rgba(0,0,0,0.45)]">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`py-2.5 rounded-lg font-display text-sm font-bold uppercase tracking-[0.16em] cursor-pointer transition-all ${
                !isRegister
                  ? 'bg-gradient-to-r from-cyan-400/90 via-sky-400/90 to-fuchsia-500/90 text-white border border-cyan-200/40 shadow-[0_0_20px_rgba(34,211,238,0.4)]'
                  : 'text-slate-200/80 hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-2.5 rounded-lg font-display text-sm font-bold uppercase tracking-[0.16em] cursor-pointer transition-all ${
                isRegister
                  ? 'bg-gradient-to-r from-fuchsia-500/90 via-purple-500/90 to-cyan-400/90 text-white border border-fuchsia-200/40 shadow-[0_0_20px_rgba(217,70,239,0.4)]'
                  : 'text-slate-200/80 hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="px-4 py-2.5 rounded-xl bg-rose-950/70 backdrop-blur-md border border-rose-400/60 text-rose-100 text-xs leading-relaxed text-center shadow-[0_0_16px_rgba(244,63,94,0.25)]">
              {error}
            </div>
          )}

          <div className="flex flex-col gap-4">
            <div>
              <label className="text-xs font-mono font-semibold uppercase tracking-[0.18em] text-cyan-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] block mb-1.5">
                Commander Callsign
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                autoComplete="username"
                placeholder="Enter username"
                className="w-full px-4 py-3.5 rounded-xl bg-[#070414]/45 backdrop-blur-sm border border-cyan-300/30 hover:border-cyan-300/50 focus:border-fuchsia-400/90 focus:bg-[#070414]/65 focus:ring-2 focus:ring-fuchsia-500/25 focus:shadow-[0_0_18px_rgba(217,70,239,0.28)] focus:outline-none text-white placeholder:text-slate-300/60 text-base font-mono transition"
              />
            </div>

            <div>
              <label className="text-xs font-mono font-semibold uppercase tracking-[0.18em] text-cyan-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] block mb-1.5">
                Access Key
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete={isRegister ? 'new-password' : 'current-password'}
                placeholder="Enter password"
                className="w-full px-4 py-3.5 rounded-xl bg-[#070414]/45 backdrop-blur-sm border border-cyan-300/30 hover:border-cyan-300/50 focus:border-fuchsia-400/90 focus:bg-[#070414]/65 focus:ring-2 focus:ring-fuchsia-500/25 focus:shadow-[0_0_18px_rgba(217,70,239,0.28)] focus:outline-none text-white placeholder:text-slate-300/60 text-base font-mono transition"
              />
            </div>

            {isRegister && (
              <div>
                <label className="text-xs font-mono font-semibold uppercase tracking-[0.18em] text-fuchsia-200 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] block mb-1.5">
                  Confirm Access Key
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                  className="w-full px-4 py-3.5 rounded-xl bg-[#070414]/45 backdrop-blur-sm border border-fuchsia-300/35 hover:border-fuchsia-300/60 focus:border-cyan-400/90 focus:bg-[#070414]/65 focus:ring-2 focus:ring-cyan-400/25 focus:shadow-[0_0_18px_rgba(34,211,238,0.28)] focus:outline-none text-white placeholder:text-slate-300/60 text-base font-mono transition"
                />
                <p className="text-xs text-slate-200/90 drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] mt-2 leading-relaxed">
                  Register a commander callsign to save custom Arena loadouts and join PvE/PvP
                  sectors.
                </p>
              </div>
            )}
          </div>

          {/* Molten Gold/Orange Primary CTA matching ARENA typography & thrusters */}
          <button
            type="submit"
            disabled={loading}
            className={`mt-1 w-full py-4 rounded-xl font-display text-lg font-extrabold uppercase tracking-[0.16em] inline-flex items-center justify-center gap-2.5 transition-all cursor-pointer disabled:opacity-50 active:scale-[0.99] border ${
              isRegister
                ? 'bg-gradient-to-r from-fuchsia-600 via-orange-500 to-amber-400 hover:from-fuchsia-500 hover:via-orange-400 hover:to-amber-300 text-slate-950 border-amber-200/60 shadow-[0_0_28px_rgba(249,115,22,0.45),inset_0_1px_0_rgba(255,255,255,0.45)]'
                : 'bg-gradient-to-r from-amber-400 via-orange-500 to-rose-500 hover:from-amber-300 hover:via-orange-400 hover:to-rose-400 text-slate-950 border-amber-200/60 shadow-[0_0_28px_rgba(249,115,22,0.5),inset_0_1px_0_rgba(255,255,255,0.45)]'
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
            {!loading && <IconArrowRight size={18} />}
          </button>

          {/* Uplink Footer Bar */}
          <div className="pt-3 border-t border-cyan-300/20 flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 text-xs font-mono text-slate-200 drop-shadow-[0_1px_5px_rgba(0,0,0,0.95)]">
              <span className="truncate">
                UPLINK:{' '}
                <strong className="text-amber-300">
                  {apiBaseUrl.replace(/^https?:\/\//, '')}
                </strong>
              </span>
              <button
                type="button"
                onClick={() => setServerEditorOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#070414]/45 hover:bg-fuchsia-500/25 border border-cyan-300/30 hover:border-fuchsia-400/60 text-cyan-200 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconSliders size={12} />
                <span>{serverEditorOpen ? 'Hide Server' : 'Change Server'}</span>
              </button>
            </div>

            {serverEditorOpen && (
              <div className="p-3 rounded-xl bg-[#070414]/75 backdrop-blur-md border border-fuchsia-400/35">
                <ServerEndpointPicker
                  compact
                  onEndpointChanged={() => setError('')}
                />
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
