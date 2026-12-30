// src/components/admin/gameModes/rulesModal/RulesOverviewTab.tsx
// Tab 1: Core Laws, Victory Conditions, Economy/Spawning/Squad/Map Cards, and Command Base & Flagship Specs.
import React from 'react';
import type {
  SPAGameMode,
  SPARuleset,
  SPAUnitConfig,
} from '../../../../services/spaService';
import { getUnitSpriteUrl } from '../../../../utils/unitFormatting';
import { TelemetryWell } from '@/components/ui/tactical';

export interface RulesOverviewTabProps {
  effectiveMode: SPAGameMode | null;
  ruleset: SPARuleset;
  cornerBase: SPAUnitConfig | null;
  flagshipUnit: SPAUnitConfig | null;
}

export const RulesOverviewTab: React.FC<RulesOverviewTabProps> = ({
  effectiveMode,
  ruleset: rs,
  cornerBase,
  flagshipUnit,
}) => {
  const flagshipSprite = flagshipUnit ? getUnitSpriteUrl(flagshipUnit.unitClass) : null;

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
            {effectiveMode
              ? `${effectiveMode.displayName} — Rules & Victory Conditions`
              : 'Core Laws & Victory Conditions'}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9px] uppercase">
            {effectiveMode ? (
              <>
                <span
                  className={
                    effectiveMode.winConditions.enableCapitalVictory
                      ? 'h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-bold'
                      : 'h-5 px-2 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)]'
                  }
                >
                  Capital Victory:{' '}
                  {effectiveMode.winConditions.enableCapitalVictory ? 'ON' : 'OFF'}
                </span>
                <span
                  className={
                    effectiveMode.winConditions.enableBaseDestructionVictory
                      ? 'h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-bold'
                      : 'h-5 px-2 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)]'
                  }
                >
                  Base Elim:{' '}
                  {effectiveMode.winConditions.enableBaseDestructionVictory
                    ? 'ON'
                    : 'OFF'}
                </span>
                {effectiveMode.winConditions.enableFlagshipEliminationVictory && (
                  <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-bold">
                    Flagship Elim: ON
                  </span>
                )}
                {(effectiveMode.winConditions.killScoreVictoryTarget ?? 0) > 0 && (
                  <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-bold">
                    Kill Target: {effectiveMode.winConditions.killScoreVictoryTarget}
                  </span>
                )}
                {effectiveMode.rules.allowTeams !== false &&
                  effectiveMode.rules.teamFormat !== 'ffa_only' && (
                    <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-bold">
                      Teams / Co-op:{' '}
                      {effectiveMode.rules.teamFormat === 'teams_only'
                        ? 'Teams Only'
                        : 'FFA + Co-op'}
                    </span>
                  )}
                <span
                  className={
                    effectiveMode.winConditions.enableBankruptcyElimination
                      ? 'h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] font-bold'
                      : 'h-5 px-2 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)]'
                  }
                >
                  Bankruptcy Elim:{' '}
                  {effectiveMode.winConditions.enableBankruptcyElimination
                    ? 'ON'
                    : 'OFF'}
                </span>
              </>
            ) : (
              <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-secondary)]">
                Win Conditions: Configured Per Game Mode
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[var(--spa-text-secondary)] leading-relaxed select-text">
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-1.5 font-sans">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Dollar Capital Economy &amp; Victory Race
            </div>
            <p>
              {effectiveMode ? (
                <>
                  Commanders start with{' '}
                  <strong className="spa-tabular text-[var(--spa-cyan)]">
                    $
                    {(effectiveMode.rules.startingResource > 0
                      ? effectiveMode.rules.startingResource
                      : rs.startingResource
                    ).toLocaleString()}
                  </strong>{' '}
                  {(effectiveMode.rules.passiveCapitalPerSec ?? 0) > 0 && (
                    <>
                      (+
                      <strong className="spa-tabular text-[var(--spa-emerald)]">
                        ${effectiveMode.rules.passiveCapitalPerSec}/s
                      </strong>{' '}
                      passive drip){' '}
                    </>
                  )}
                  with a capital meter cap of{' '}
                  <strong className="spa-tabular text-[var(--spa-emerald)]">
                    $
                    {(effectiveMode.rules.maxResourceMeter > 0
                      ? effectiveMode.rules.maxResourceMeter
                      : rs.maxResourceMeter
                    ).toLocaleString()}
                  </strong>{' '}
                  {effectiveMode.winConditions.enableCapitalVictory
                    ? '(reaching the cap wins immediately)'
                    : '(capital victory disabled in this mode)'}
                  . Up to{' '}
                  <strong className="spa-tabular text-[var(--spa-amber-hot)]">
                    {effectiveMode.rules.maxActiveUnitsPerSeat > 0
                      ? effectiveMode.rules.maxActiveUnitsPerSeat
                      : rs.maxActiveUnitsPerSeat}
                  </strong>{' '}
                  active ships may be fielded per commander.{' '}
                </>
              ) : (
                <>
                  Starting capital, passive income, victory goal, and active ship
                  caps are configured individually per game mode.{' '}
                </>
              )}
              Destroyed harvesters drop stealable cargo pods (TTL{' '}
              <strong className="spa-tabular text-[var(--spa-text-primary)]">
                {rs.cargoDropTtlSec}s
              </strong>
              ).
            </p>
          </TelemetryWell>

          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-1.5 font-sans">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Spawning, Skirmish Modes &amp; Co-op Teams
            </div>
            <p>
              {effectiveMode ? (
                <>
                  <strong className="text-[var(--spa-cyan)]">
                    {effectiveMode.displayName}
                  </strong>{' '}
                  spawns{' '}
                  <strong className="text-[var(--spa-text-primary)]">
                    {effectiveMode.rules.spawnBase &&
                    effectiveMode.rules.spawnFlagship
                      ? 'Command Base + Mobile Flagship'
                      : effectiveMode.rules.spawnBase
                        ? 'Command Base Only'
                        : 'Mobile Flagship Only (No Bases)'}
                  </strong>{' '}
                  using{' '}
                  <strong className="text-[var(--spa-amber-hot)] uppercase">
                    {(
                      effectiveMode.rules.flagshipSpawnMode ||
                      (effectiveMode.rules.spawnBase
                        ? 'near_base'
                        : 'symmetric_random')
                    ).replace(/_/g, ' ')}
                  </strong>{' '}
                  placement. Harvesters deliver to{' '}
                  <strong className="text-[var(--spa-emerald)] uppercase">
                    {effectiveMode.rules.harvesterDeliveryTarget}
                  </strong>{' '}
                  within{' '}
                  <strong className="spa-tabular text-[var(--spa-cyan)]">
                    {rs.baseOffloadRadius}px
                  </strong>
                  . Supports 1v1, 1v2, 2v2, 1v3 &amp; FFA up to{' '}
                  <strong className="spa-tabular text-[var(--spa-text-primary)]">
                    {effectiveMode.maxSeats}P
                  </strong>
                  .
                </>
              ) : (
                <>
                  <strong className="text-[var(--spa-cyan)]">Base Defense</strong>{' '}
                  anchors a stationary Command Base on each placed map base paired
                  with a mobile Flagship.{' '}
                  <strong className="text-[var(--spa-amber-hot)]">
                    Flagship Battle
                  </strong>{' '}
                  spawns mobile Flagships at symmetric random map coordinates with
                  no bases. Supports 1v1, 1v2, 2v2, 1v3 &amp; FFA up to 4 players.
                </>
              )}
            </p>
          </TelemetryWell>

          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-1.5 font-sans">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Squad-Only Fleet Deployment (Battalions I &amp; II)
            </div>
            <p>
              All ships launch through 8 pre-configured docking bay squads (1–5
              ships each) split across{' '}
              <strong className="text-[var(--spa-text-primary)]">
                Battalion I
              </strong>{' '}
              and{' '}
              <strong className="text-[var(--spa-text-primary)]">
                Battalion II
              </strong>
              . Each squad honors its saved formation, leader anchor, and tactical
              doctrine (cost multiplier{' '}
              <strong className="spa-tabular text-[var(--spa-cyan)]">
                {rs.squadCostMultiplier.toFixed(2)}×
              </strong>
              ), while{' '}
              <strong className="text-[var(--spa-emerald)]">Aegis Repair</strong>{' '}
              ships heal damaged allies and resupply at base.
            </p>
          </TelemetryWell>

          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-1.5 font-sans">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Dynamic Celestial Map &amp; Match Cadence
            </div>
            <p>
              Up to{' '}
              <strong className="spa-tabular text-[var(--spa-cyan)]">
                {rs.targetClusterCount}
              </strong>{' '}
              drifting celestial objects cycle across the arena with solid cover,
              gravity, nebula stealth, and rift refraction. Match countdown:{' '}
              <strong className="spa-tabular text-[var(--spa-text-primary)]">
                {rs.countdownSec}s
              </strong>{' '}
              · Time limit:{' '}
              <strong className="spa-tabular text-[var(--spa-amber-hot)]">
                {effectiveMode
                  ? effectiveMode.rules.matchTimeLimitSec > 0
                    ? `${effectiveMode.rules.matchTimeLimitSec}s`
                    : 'Unlimited'
                  : 'Per Game Mode'}
              </strong>{' '}
              · Deploy cooldown:{' '}
              <strong className="spa-tabular text-[var(--spa-text-primary)]">
                {rs.deployCooldownTicks} ticks
              </strong>
              .
            </p>
          </TelemetryWell>
        </div>
      </section>

      {(cornerBase || flagshipUnit) && (
        <section className="flex flex-col gap-2.5">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
            Command Base &amp; Flagship Specs
          </h3>

          {cornerBase && (
            <TelemetryWell
              tone="cyan"
              contentClassName="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <span className="font-display text-sm font-bold uppercase text-[var(--spa-cyan)]">
                  {cornerBase.displayName}
                </span>
                <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-bold">
                  BASE DEFENSE
                </span>
                <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.9)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] text-[9px]">
                  BANK HEALTH
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--spa-text-secondary)] spa-tabular select-text">
                <span>
                  Health:{' '}
                  <strong className="text-[var(--spa-emerald)]">
                    {effectiveMode
                      ? `Held Bank ($${(effectiveMode.rules.startingResource > 0
                          ? effectiveMode.rules.startingResource
                          : rs.startingResource
                        ).toLocaleString()} / $${(effectiveMode.rules.maxResourceMeter > 0
                          ? effectiveMode.rules.maxResourceMeter
                          : rs.maxResourceMeter
                        ).toLocaleString()})`
                      : 'Held Bank Balance (Per Mode)'}
                  </strong>
                </span>
                <span>
                  PD Weapon:{' '}
                  {cornerBase.canFire ? (
                    effectiveMode && !effectiveMode.rules.basePointDefenseEnabled ? (
                      <strong className="text-[var(--spa-text-muted)] uppercase">
                        Disabled in Mode
                      </strong>
                    ) : (
                      <strong className="text-[var(--spa-amber-hot)]">
                        {cornerBase.damagePerShot} dmg / {cornerBase.maxCooldown}t (
                        {cornerBase.projectileRange}px)
                        {!effectiveMode ? ' · Mode-gated' : ''}
                      </strong>
                    )
                  ) : (
                    <strong className="text-[var(--spa-text-muted)] uppercase">
                      Disabled
                    </strong>
                  )}
                </span>
                <span>
                  Rally Aura:{' '}
                  <strong className="text-[var(--spa-cyan)]">
                    {cornerBase.rallyAuraRadius}px
                  </strong>
                </span>
              </div>
            </TelemetryWell>
          )}

          {flagshipUnit && (
            <TelemetryWell
              tone="amber"
              contentClassName="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5">
                {flagshipSprite && (
                  <div className="size-10 spa-chamfer-sm bg-[var(--spa-surface-void)] border border-[var(--spa-border-amber)] flex items-center justify-center shrink-0">
                    <img
                      src={flagshipSprite}
                      alt={flagshipUnit.displayName}
                      className="size-8 object-contain"
                      draggable={false}
                    />
                  </div>
                )}
                <span className="font-display text-sm font-bold uppercase text-[var(--spa-amber-hot)]">
                  {flagshipUnit.displayName}
                </span>
                <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[9px] font-bold">
                  FLAGSHIP BATTLE
                </span>
                <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.9)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] text-[9px]">
                  MOBILE COMMAND
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--spa-text-secondary)] spa-tabular select-text">
                <span>
                  Shield:{' '}
                  <strong className="text-[var(--spa-cyan)]">
                    {flagshipUnit.shieldBase}
                  </strong>
                </span>
                <span>
                  Hull:{' '}
                  <strong className="text-[var(--spa-emerald)]">
                    {flagshipUnit.hullBase}
                  </strong>
                </span>
                {(flagshipUnit.shieldRegenRate ?? 0) > 0 && (
                  <span>
                    Shld Regen:{' '}
                    <strong className="text-[var(--spa-cyan)]">
                      +{flagshipUnit.shieldRegenRate}/s
                    </strong>
                  </span>
                )}
                {(flagshipUnit.healRatePerSec ?? 0) > 0 && (
                  <span>
                    Heal:{' '}
                    <strong className="text-[var(--spa-emerald)]">
                      {flagshipUnit.healRatePerSec}/s
                    </strong>
                  </span>
                )}
                {(flagshipUnit.extendedStats?.armorMitigation ?? 0) > 0 && (
                  <span>
                    Armor:{' '}
                    <strong className="text-[var(--spa-cyan)]">
                      {Math.round(
                        flagshipUnit.extendedStats.armorMitigation * 100
                      )}
                      %
                    </strong>
                  </span>
                )}
                <span>
                  Spd:{' '}
                  <strong className="text-[var(--spa-text-primary)]">
                    {flagshipUnit.speed}
                  </strong>
                </span>
                <span>
                  Weapon:{' '}
                  {flagshipUnit.canFire ? (
                    <strong className="text-[var(--spa-amber-hot)] uppercase">
                      {flagshipUnit.projType} ({flagshipUnit.damagePerShot} dmg /{' '}
                      {flagshipUnit.maxCooldown}t · {flagshipUnit.projectileRange}
                      px)
                    </strong>
                  ) : (
                    <strong className="text-[var(--spa-text-muted)] uppercase">
                      Unarmed
                    </strong>
                  )}
                </span>
                {flagshipUnit.rallyAuraRadius > 0 && (
                  <span>
                    Rally Aura:{' '}
                    <strong className="text-[var(--spa-cyan)]">
                      {flagshipUnit.rallyAuraRadius}px
                    </strong>
                  </span>
                )}
              </div>
            </TelemetryWell>
          )}
        </section>
      )}
    </div>
  );
};
