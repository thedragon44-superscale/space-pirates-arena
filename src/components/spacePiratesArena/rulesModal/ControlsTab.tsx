// src/components/spacePiratesArena/rulesModal/ControlsTab.tsx
// Tab 4: 100% Data-Driven Controls Reference sourced directly from src/config/arenaControls.ts
// and adapted to the currently previewed PostgreSQL game mode.
import React from 'react';
import { Gamepad2, Keyboard, Navigation, SlidersHorizontal } from 'lucide-react';
import {
  ARENA_BATTALION_1_KEYS,
  ARENA_BATTALION_2_DIRECT_KEYS,
  ARENA_CONTROL_BINDINGS,
  ARENA_CONTROL_CATEGORIES,
  ARENA_KEYCAP,
  type ArenaControlCategory,
  isMidMatchDeployEnabledForMode,
} from '../../../config/arenaControls';
import type { SPAGameMode } from '../../../services/spaService';
import {
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../../utils/groupingColors';
import { TacticalKeycap, TelemetryWell } from '@/components/ui/tactical';

export interface ControlsTabProps {
  effectiveMode?: SPAGameMode | null;
}

const CATEGORY_ICON: Record<ArenaControlCategory, React.ReactNode> = {
  deployment: <Keyboard className="size-4" />,
  piloting: <Navigation className="size-4" />,
  match_ui: <SlidersHorizontal className="size-4" />,
  practice: <Gamepad2 className="size-4" />,
};

const CATEGORY_HEADING_CLASS: Record<'cyan' | 'amber' | 'emerald', string> = {
  cyan: 'text-[var(--spa-cyan)]',
  amber: 'text-[var(--spa-amber-hot)]',
  emerald: 'text-[var(--spa-emerald)]',
};

export const ControlsTab: React.FC<ControlsTabProps> = ({ effectiveMode = null }) => {
  const deployEnabled = isMidMatchDeployEnabledForMode(effectiveMode);

  return (
    <div className="flex flex-col gap-5">
      {/* Live Battalion / Squad Slot Keymap (derived from groupingColors + arenaControls) */}
      <section className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)] flex items-center gap-2">
            <Keyboard className="size-4" />
            <span>
              Battalion &amp; Squad Slot Keymap ({ARENA_KEYCAP.DIGITS_ALL_SQUADS} ·{' '}
              {ARENA_KEYCAP.SPACE} / {ARENA_KEYCAP.SCROLL})
            </span>
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-[var(--spa-text-secondary)]">
            {!deployEnabled && (
              <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] font-bold uppercase text-[9px]">
                Mid-Match Deploy Disabled in Mode
              </span>
            )}
            <span>
              <strong className="text-[var(--spa-text-primary)]">
                {ARENA_KEYCAP.HOLD_RMB}
              </strong>{' '}
              Radial Wheel ·{' '}
              <strong className="text-[var(--spa-text-primary)]">
                {ARENA_KEYCAP.SPACE} / {ARENA_KEYCAP.SCROLL}
              </strong>{' '}
              Bat I/II ·{' '}
              <strong className="text-[var(--spa-text-primary)]">
                {ARENA_KEYCAP.SHIFT}
              </strong>{' '}
              Match Menu
            </span>
          </div>
        </div>

        <div
          className={`grid grid-cols-1 md:grid-cols-2 gap-3 ${
            !deployEnabled ? 'opacity-55' : ''
          }`}
        >
          {/* Battalion I (Slots 1–4) */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-1.5">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Battalion I · Squads {BATTALION_1_SQUAD_IDS[0]}–
                {BATTALION_1_SQUAD_IDS[BATTALION_1_SQUAD_IDS.length - 1]}
              </span>
              <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                Keys {ARENA_KEYCAP.DIGITS_ACTIVE_BAT} (or Numpad)
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BATTALION_1_SQUAD_IDS.map((sqId, idx) => {
                const color = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                const hotkey = ARENA_BATTALION_1_KEYS[idx];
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

          {/* Battalion II (Slots 5–8: Direct 5–8 OR Toggle Bat II + 1–4) */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-2.5">
            <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-1.5">
              <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                Battalion II · Squads {BATTALION_2_SQUAD_IDS[0]}–
                {BATTALION_2_SQUAD_IDS[BATTALION_2_SQUAD_IDS.length - 1]}
              </span>
              <span className="text-[10px] font-mono text-[var(--spa-text-muted)]">
                Direct {ARENA_KEYCAP.DIGITS_DIRECT_BAT2} · or {ARENA_KEYCAP.SPACE}/
                {ARENA_KEYCAP.SCROLL} → {ARENA_KEYCAP.DIGITS_ACTIVE_BAT}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {BATTALION_2_SQUAD_IDS.map((sqId, idx) => {
                const color = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                const activeBatKey = ARENA_BATTALION_1_KEYS[idx];
                const directKey = ARENA_BATTALION_2_DIRECT_KEYS[idx];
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
                    <div className="flex items-center gap-1 shrink-0">
                      <TacticalKeycap hotkey={directKey} size="sm" />
                      <span className="text-[9px] text-[var(--spa-text-muted)]">/</span>
                      <TacticalKeycap hotkey={activeBatKey} size="xs" />
                    </div>
                  </div>
                );
              })}
            </div>
          </TelemetryWell>
        </div>
      </section>

      {/* Data-Driven Control Categories from arenaControls.ts */}
      {ARENA_CONTROL_CATEGORIES.map((cat) => {
        const items = ARENA_CONTROL_BINDINGS.filter((b) => b.category === cat.id);
        if (items.length === 0) return null;

        return (
          <section key={cat.id} className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3
                className={`font-display text-base font-bold uppercase tracking-[0.1em] flex items-center gap-2 ${CATEGORY_HEADING_CLASS[cat.accent]}`}
              >
                {CATEGORY_ICON[cat.id]}
                <span>{cat.title}</span>
              </h3>
              <span className="text-[10px] font-mono text-[var(--spa-text-secondary)]">
                {cat.subtitle}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
              {items.map((binding) => {
                const modeStatus = binding.getModeStatus?.(effectiveMode) ?? 'active';
                const modeNote = binding.getModeNote?.(effectiveMode) ?? null;
                const inactive = modeStatus === 'inactive';

                const titleColor =
                  binding.accent === 'amber'
                    ? 'text-[var(--spa-amber-hot)]'
                    : binding.accent === 'emerald'
                    ? 'text-[var(--spa-emerald)]'
                    : 'text-[var(--spa-cyan)]';

                return (
                  <TelemetryWell
                    key={binding.id}
                    className={inactive ? 'opacity-60' : undefined}
                    contentClassName="p-3 flex items-start justify-between gap-3 font-sans select-text"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`font-display text-xs font-bold uppercase tracking-wider ${titleColor}`}
                        >
                          {binding.title}
                        </span>
                        {inactive && (
                          <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] font-mono text-[8px] font-bold uppercase">
                            Inactive in Mode
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[var(--spa-text-secondary)] mt-0.5 leading-relaxed">
                        {binding.description}
                      </p>
                      {modeNote && (
                        <p
                          className={`text-[10px] font-mono mt-1 ${
                            inactive
                              ? 'text-[var(--spa-danger)]'
                              : 'text-[var(--spa-amber-hot)]'
                          }`}
                        >
                          {modeNote}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1 shrink-0 pt-0.5">
                      {binding.keycaps.map((kc) => (
                        <TacticalKeycap
                          key={kc.label}
                          hotkey={kc.label}
                          size="sm"
                          tone={kc.tone ?? 'cyan'}
                          className="whitespace-nowrap"
                        />
                      ))}
                    </div>
                  </TelemetryWell>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
};
