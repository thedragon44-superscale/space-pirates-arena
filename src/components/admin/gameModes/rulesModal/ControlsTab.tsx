// src/components/admin/gameModes/rulesModal/ControlsTab.tsx
// Tab 4: Squad Deployment Hotkeys, Flagship WASD Piloting, and Match/Interface Shortcuts.
import React from 'react';
import { Keyboard, Navigation } from 'lucide-react';
import {
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../../../utils/groupingColors';
import { TacticalKeycap, TelemetryWell } from '@/components/ui/tactical';

const SQUAD_DEPLOY_KEYS = ['1', '2', '3', '4'] as const;

export const ControlsTab: React.FC = () => {
  return (
    <div className="flex flex-col gap-5">
      {/* Battalion Squad Deployment Hotkeys */}
      <section className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)] flex items-center gap-2">
            <Keyboard className="size-4" />
            <span>Squad Deployment Hotkeys (1–4 / Shift or Tab Toggle)</span>
          </h3>
          <span className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
            <strong className="text-[var(--spa-text-primary)]">1–4</strong> Deploy
            · <strong className="text-[var(--spa-text-primary)]">Shift / Tab</strong>{' '}
            Toggle Bat I / II (Slots 5–8) ·{' '}
            <strong className="text-[var(--spa-text-primary)]">WASD + Mouse</strong>{' '}
            Pilot Flagship ·{' '}
            <strong className="text-[var(--spa-text-primary)]">LMB</strong> Fire ·{' '}
            <strong className="text-[var(--spa-text-primary)]">RMB</strong> Menu
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {/* Battalion I (1–4) */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-1.5">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Battalion I · Squads 1–4
              </span>
              <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                Left Column · Keys 1–4
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BATTALION_1_SQUAD_IDS.map((sqId) => {
                const color = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                const hotkey = SQUAD_DEPLOY_KEYS[(sqId - 1) % 4];
                return (
                  <div
                    key={sqId}
                    className="px-2.5 py-1.5 bg-[rgba(12,18,30,0.92)] border border-[var(--spa-border-dim)] flex items-center justify-between gap-2 font-mono text-[11px]"
                  >
                    <span className="inline-flex items-center gap-2 text-[var(--spa-text-primary)]">
                      <span
                        className="w-[3px] h-3.5 shrink-0"
                        style={{ backgroundColor: color.hex }}
                      />
                      <span>Squad {sqId}</span>
                    </span>
                    <TacticalKeycap hotkey={hotkey} size="sm" />
                  </div>
                );
              })}
            </div>
          </TelemetryWell>

          {/* Battalion II (Shift / Tab Toggle → 1–4 for Squads 5–8) */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-1.5">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Battalion II · Squads 5–8
              </span>
              <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                Right Column · Shift / Tab → Keys 1–4
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BATTALION_2_SQUAD_IDS.map((sqId) => {
                const color = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                const hotkey = SQUAD_DEPLOY_KEYS[(sqId - 1) % 4];
                return (
                  <div
                    key={sqId}
                    className="px-2.5 py-1.5 bg-[rgba(12,18,30,0.92)] border border-black ring-1 ring-inset ring-white/12 flex items-center justify-between gap-2 font-mono text-[11px]"
                  >
                    <span className="inline-flex items-center gap-2 text-[var(--spa-text-primary)]">
                      <span
                        className="w-[3px] h-3.5 shrink-0 border border-black"
                        style={{ backgroundColor: color.hex }}
                      />
                      <span>Squad {sqId}</span>
                    </span>
                    <TacticalKeycap
                      hotkey={hotkey}
                      size="sm"
                      className="shrink-0 whitespace-nowrap"
                    />
                  </div>
                );
              })}
            </div>
          </TelemetryWell>
        </div>
      </section>

      {/* Manual Flagship Piloting (WASD + Mouse) */}
      <section className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)] flex items-center gap-2">
            <Navigation className="size-4" />
            <span>Flagship Piloting (WASD + Mouse)</span>
          </h3>
          <span className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
            Direct ship-relative flight &amp; manual targeting during Active Match
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          <TelemetryWell contentClassName="p-3 flex items-center justify-between gap-3 font-sans">
            <div className="min-w-0">
              <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                Thrusters &amp; Strafing
              </div>
              <p className="text-[11px] text-[var(--spa-text-secondary)] mt-0.5">
                Thrust forward/reverse along heading and strafe port/starboard.
              </p>
            </div>
            <TacticalKeycap hotkey="WASD" size="md" tone="amber" className="shrink-0" />
          </TelemetryWell>

          <TelemetryWell contentClassName="p-3 flex items-center justify-between gap-3 font-sans">
            <div className="min-w-0">
              <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                Aim, Primary Fire &amp; Tactical Menu
              </div>
              <p className="text-[11px] text-[var(--spa-text-secondary)] mt-0.5">
                Aim with cursor, Left-Click to fire primary weapons, Right-Click for menu.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <TacticalKeycap hotkey="LMB" size="sm" />
              <TacticalKeycap hotkey="RMB" size="sm" />
            </div>
          </TelemetryWell>
        </div>
      </section>

      {/* Match & Interface Shortcuts */}
      <section className="flex flex-col gap-2.5">
        <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
          Match &amp; Interface Shortcuts
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
          <TelemetryWell contentClassName="p-3 flex items-center justify-between gap-3 font-sans">
            <div className="min-w-0">
              <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Command / Pause Menu &amp; Modal Exit
              </div>
              <p className="text-[11px] text-[var(--spa-text-secondary)] mt-0.5">
                Toggles the in-match menu during Countdown/Active phases or closes
                open modals.
              </p>
            </div>
            <TacticalKeycap hotkey="ESC" size="md" className="shrink-0" />
          </TelemetryWell>

          <TelemetryWell contentClassName="p-3 flex items-center justify-between gap-3 font-sans">
            <div className="min-w-0">
              <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Input Safety Guard
              </div>
              <p className="text-[11px] text-[var(--spa-text-secondary)] mt-0.5">
                Guarded during active gameplay to prevent accidental HUD button
                triggers or focus shifts.
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <TacticalKeycap hotkey="SPACE" size="md" />
              <TacticalKeycap hotkey="TAB" size="md" />
            </div>
          </TelemetryWell>
        </div>
      </section>
    </div>
  );
};
