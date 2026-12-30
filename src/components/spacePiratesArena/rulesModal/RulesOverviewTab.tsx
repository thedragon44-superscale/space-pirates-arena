// src/components/spacePiratesArena/rulesModal/RulesOverviewTab.tsx
// Tab 1: 100% PostgreSQL-driven Core Laws, Mode Overrides, Victory Conditions, and Command Base / Flagship Specs.
import React from 'react';
import type {
  SPAGameMode,
  SPARuleset,
  SPAUnitConfig,
} from '../../../services/spaService';
import { ALL_SQUAD_IDS } from '../../../utils/groupingColors';
import { formatUnitClassName, getUnitSpriteUrl } from '../../../utils/unitFormatting';
import { TelemetryWell } from '@/components/ui/tactical';

export interface RulesOverviewTabProps {
  effectiveMode: SPAGameMode | null;
  availableModes?: SPAGameMode[];
  onSelectPreviewMode?: (modeKey: string) => void;
  ruleset: SPARuleset;
  units: Record<string, SPAUnitConfig>;
  cornerBase: SPAUnitConfig | null;
  flagshipUnit: SPAUnitConfig | null;
}

const formatSlugLabel = (value?: string | null): string =>
  (value || '').replace(/_/g, ' ').trim();

const formatSeatRange = (minSeats: number, maxSeats: number): string => {
  const min = Math.max(1, minSeats || 1);
  const max = Math.max(min, maxSeats || min);
  return min === max ? `${max}P` : `${min}–${max}P`;
};

const formatTeamFormatLabel = (
  allowTeams?: boolean,
  teamFormat?: string
): string => {
  if (allowTeams === false || teamFormat === 'ffa_only') return 'FFA Only';
  if (teamFormat === 'teams_only') return 'Teams Only';
  if (teamFormat === 'coop_vs_ai') return 'Co-op vs AI';
  return 'FFA + Co-op Teams';
};

const formatMatchFormatLabel = (format?: string): string => {
  switch (format) {
    case 'solo_duel':
      return 'Solo Duel';
    case 'squad_duel':
      return 'Squad Duel';
    case 'full_fleet_elimination':
      return 'Full-Fleet Elimination';
    default:
      return 'Standard Skirmish';
  }
};

const formatLoadoutSourceLabel = (source?: string): string => {
  switch (source) {
    case 'lobby_duel_picker':
      return 'Lobby Duel Picker';
    case 'mode_preconfigured':
      return 'Mode Preconfigured';
    default:
      return 'Barracks Fleet Loadout';
  }
};

export const RulesOverviewTab: React.FC<RulesOverviewTabProps> = ({
  effectiveMode,
  availableModes = [],
  onSelectPreviewMode,
  ruleset: rs,
  units,
  cornerBase,
  flagshipUnit,
}) => {
  const flagshipSprite = flagshipUnit ? getUnitSpriteUrl(flagshipUnit.unitClass) : null;
  const rules = effectiveMode?.rules ?? null;
  const win = effectiveMode?.winConditions ?? null;

  // Authoritative effective values (matching backend + useArenaMatchControls.ts)
  const effectiveStartingResource =
    rules && rules.startingResource > 0 ? rules.startingResource : rs.startingResource;
  const effectiveMaxResource =
    rules && rules.maxResourceMeter > 0 ? rules.maxResourceMeter : rs.maxResourceMeter;
  const effectivePassiveCapital =
    rules !== null ? rules.passiveCapitalPerSec ?? 0 : rs.passiveCapitalPerSec ?? 0;
  const effectiveMaxUnits =
    rules && rules.maxActiveUnitsPerSeat > 0
      ? rules.maxActiveUnitsPerSeat
      : rs.maxActiveUnitsPerSeat;
  const effectiveTimeLimitSec =
    rules !== null ? rules.matchTimeLimitSec ?? 0 : rs.matchTimeLimitSec ?? 0;
  const effectiveTiebreaker =
    (rules?.tiebreakerMode && rules.tiebreakerMode.trim()) || rs.tiebreakerMode;
  const effectiveCargoDropPct =
    rules?.cargoDropPctOverride && rules.cargoDropPctOverride > 0
      ? rules.cargoDropPctOverride
      : rs.cargoDropPct;
  const effectiveBaseSafeZone =
    rules && rules.baseSafeZoneRadius > 0
      ? rules.baseSafeZoneRadius
      : rs.baseSafeZoneRadius;
  const effectiveBaseRaidDamage =
    rules && rules.baseRaidDamagePerDrop > 0
      ? rules.baseRaidDamagePerDrop
      : rs.tuning.baseRaidDamagePerDrop;
  const effectiveBaseRaidCargo =
    rules && rules.baseRaidCargoValue > 0
      ? rules.baseRaidCargoValue
      : rs.tuning.baseRaidCargoValue;

  const unitCostMult = rules?.unitCostMult && rules.unitCostMult > 0 ? rules.unitCostMult : 1;
  const deployCooldownMult =
    rules?.deployCooldownMult && rules.deployCooldownMult > 0 ? rules.deployCooldownMult : 1;
  const harvestYieldMult =
    rules?.harvestYieldMult && rules.harvestYieldMult > 0 ? rules.harvestYieldMult : 1;
  const damageMult = rules?.damageMult && rules.damageMult > 0 ? rules.damageMult : 1;
  const speedMult = rules?.speedMult && rules.speedMult > 0 ? rules.speedMult : 1;
  const flagshipHpMult =
    rules?.flagshipHpMult && rules.flagshipHpMult > 0 ? rules.flagshipHpMult : 1;
  const baseHpMult = rules?.baseHpMult && rules.baseHpMult > 0 ? rules.baseHpMult : 1;

  const effectiveSquadCostMult = (rs.squadCostMultiplier || 1) * unitCostMult;
  const effectiveDeployCooldownTicks = Math.round(
    (rs.deployCooldownTicks || 0) * deployCooldownMult
  );
  const effectiveDeployCooldownSec = (effectiveDeployCooldownTicks / 60).toFixed(2);

  const capitalVictoryOn = win ? win.enableCapitalVictory : rs.enableCapitalVictory;
  const baseDestructionOn = win
    ? win.enableBaseDestructionVictory
    : rs.enableBaseDestructionVictory;
  const flagshipElimOn = win ? win.enableFlagshipEliminationVictory : false;
  const bankruptcyElimOn = win
    ? win.enableBankruptcyElimination
    : rs.enableBankruptcyElimination;
  const killTarget = win?.killScoreVictoryTarget ?? 0;

  const repairUnitNames = Object.values(units)
    .filter((u) => u.isEnabled && !u.isBase && (u.healRatePerSec ?? 0) > 0)
    .map((u) => u.displayName);

  const startingEscorts = (rules?.startingEscortUnits || []).filter(Boolean);
  const modeMultiplierBadges: { label: string; value: string; tone: 'cyan' | 'amber' | 'emerald' }[] =
    [];
  if (effectiveMode) {
    if (unitCostMult !== 1)
      modeMultiplierBadges.push({ label: 'Unit Cost', value: `${unitCostMult.toFixed(2)}×`, tone: 'amber' });
    if (harvestYieldMult !== 1)
      modeMultiplierBadges.push({ label: 'Harvest Yield', value: `${harvestYieldMult.toFixed(2)}×`, tone: 'emerald' });
    if (damageMult !== 1)
      modeMultiplierBadges.push({ label: 'Damage', value: `${damageMult.toFixed(2)}×`, tone: 'amber' });
    if (speedMult !== 1)
      modeMultiplierBadges.push({ label: 'Speed', value: `${speedMult.toFixed(2)}×`, tone: 'cyan' });
    if (flagshipHpMult !== 1)
      modeMultiplierBadges.push({ label: 'Flagship HP', value: `${flagshipHpMult.toFixed(2)}×`, tone: 'amber' });
    if (baseHpMult !== 1)
      modeMultiplierBadges.push({ label: 'Base HP', value: `${baseHpMult.toFixed(2)}×`, tone: 'cyan' });
    if (deployCooldownMult !== 1)
      modeMultiplierBadges.push({ label: 'Deploy CD', value: `${deployCooldownMult.toFixed(2)}×`, tone: 'cyan' });
  }

  const baseSpawned = effectiveMode ? Boolean(rules?.spawnBase) : true;
  const flagshipSpawned = effectiveMode ? Boolean(rules?.spawnFlagship) : true;
  const baseHealthIsResource = effectiveMode ? Boolean(rules?.baseHealthIsResource) : true;
  const basePdEnabled = effectiveMode
    ? Boolean(rules?.basePointDefenseEnabled)
    : rs.basePointDefenseEnabled;

  const effBaseShield = cornerBase ? Math.round(cornerBase.shieldBase * baseHpMult) : 0;
  const effBaseHull = cornerBase ? Math.round(cornerBase.hullBase * baseHpMult) : 0;
  const effBaseDmg = cornerBase ? Math.round(cornerBase.damagePerShot * damageMult) : 0;

  const effFlagshipShield = flagshipUnit
    ? Math.round(flagshipUnit.shieldBase * flagshipHpMult)
    : 0;
  const effFlagshipHull = flagshipUnit
    ? Math.round(flagshipUnit.hullBase * flagshipHpMult)
    : 0;
  const effFlagshipSpeed = flagshipUnit ? Math.round(flagshipUnit.speed * speedMult) : 0;
  const effFlagshipDmg = flagshipUnit
    ? Math.round(flagshipUnit.damagePerShot * damageMult)
    : 0;

  return (
    <div className="flex flex-col gap-5">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
            {effectiveMode
              ? `${effectiveMode.displayName} — Rules & Victory Conditions`
              : `${rs.name} — Core Laws & Base Defaults`}
          </h3>
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9px] uppercase">
            <span
              className={
                capitalVictoryOn
                  ? 'h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-bold'
                  : 'h-5 px-2 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)]'
              }
            >
              Capital Victory: {capitalVictoryOn ? 'ON' : 'OFF'}
            </span>
            <span
              className={
                baseDestructionOn
                  ? 'h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-bold'
                  : 'h-5 px-2 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)]'
              }
            >
              Base Elim: {baseDestructionOn ? 'ON' : 'OFF'}
            </span>
            {effectiveMode && flagshipElimOn && (
              <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-bold">
                Flagship Elim: ON
              </span>
            )}
            {killTarget > 0 && (
              <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-bold">
                Kill Target: {killTarget}
              </span>
            )}
            <span
              className={
                bankruptcyElimOn
                  ? 'h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] font-bold'
                  : 'h-5 px-2 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)]'
              }
            >
              Bankruptcy Elim: {bankruptcyElimOn ? 'ON' : 'OFF'}
            </span>
            {effectiveMode && (
              <span className="h-5 px-2 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-bold">
                {formatMatchFormatLabel(rules?.matchFormat)} ·{' '}
                {formatTeamFormatLabel(rules?.allowTeams, rules?.teamFormat)}
              </span>
            )}
          </div>
        </div>

        {effectiveMode?.description && (
          <TelemetryWell
            tone="cyan"
            contentClassName="px-3.5 py-2.5 text-xs text-[var(--spa-text-primary)] leading-relaxed font-sans select-text"
          >
            {effectiveMode.description}
          </TelemetryWell>
        )}

        {modeMultiplierBadges.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] uppercase">
            <span className="text-[9px] text-[var(--spa-text-muted)] mr-1">
              Active Mode Multipliers:
            </span>
            {modeMultiplierBadges.map((b) => (
              <span
                key={b.label}
                className={
                  b.tone === 'emerald'
                    ? 'h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-bold spa-tabular'
                    : b.tone === 'amber'
                    ? 'h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] font-bold spa-tabular'
                    : 'h-5 px-2 inline-flex items-center gap-1 spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] font-bold spa-tabular'
                }
              >
                <span>{b.label}</span>
                <span>{b.value}</span>
              </span>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-[var(--spa-text-secondary)] leading-relaxed select-text">
          {/* Card 1: Economy & Victory Race */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-1.5 font-sans">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Dollar Capital Economy &amp; Cargo
            </div>
            <p>
              Commanders start with{' '}
              <strong className="spa-tabular text-[var(--spa-cyan)]">
                ${effectiveStartingResource.toLocaleString()}
              </strong>
              {effectivePassiveCapital > 0 && (
                <>
                  {' '}
                  (+
                  <strong className="spa-tabular text-[var(--spa-emerald)]">
                    ${effectivePassiveCapital}/s
                  </strong>{' '}
                  passive income)
                </>
              )}{' '}
              with a capital cap of{' '}
              <strong className="spa-tabular text-[var(--spa-emerald)]">
                ${effectiveMaxResource.toLocaleString()}
              </strong>{' '}
              {capitalVictoryOn
                ? effectiveMode?.rules.sharedTeamCapitalVictory
                  ? '(shared team capital cap wins immediately)'
                  : '(reaching the cap wins immediately)'
                : '(capital victory disabled)'}
              . Active ship cap:{' '}
              <strong className="spa-tabular text-[var(--spa-amber-hot)]">
                {effectiveMaxUnits}
              </strong>{' '}
              per seat. Destroyed harvesters drop{' '}
              <strong className="spa-tabular text-[var(--spa-text-primary)]">
                {Math.round(effectiveCargoDropPct * 100)}%
              </strong>{' '}
              stealable cargo (TTL{' '}
              <strong className="spa-tabular text-[var(--spa-text-primary)]">
                {rs.cargoDropTtlSec}s
              </strong>
              )
              {rs.fullCargoOffloadBonusPct > 0 && (
                <>
                  ; full-load offloads grant{' '}
                  <strong className="spa-tabular text-[var(--spa-emerald)]">
                    +{Math.round(rs.fullCargoOffloadBonusPct * 100)}%
                  </strong>{' '}
                  bonus
                </>
              )}
              .
            </p>
          </TelemetryWell>

          {/* Card 2: Spawning, Seats & Team Rules */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-1.5 font-sans">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Spawning, Seats &amp; Team Format
            </div>
            <p>
              {effectiveMode && rules ? (
                <>
                  <strong className="text-[var(--spa-cyan)]">
                    {effectiveMode.displayName}
                  </strong>{' '}
                  supports{' '}
                  <strong className="spa-tabular text-[var(--spa-text-primary)]">
                    {formatSeatRange(effectiveMode.minSeats, effectiveMode.maxSeats)}
                  </strong>{' '}
                  ({formatTeamFormatLabel(rules.allowTeams, rules.teamFormat)}
                  {rules.sharedAlliedHealing ? ' · Allied Healing ON' : ''}
                  {rules.friendlyFireEnabled ? ' · Friendly Fire ON' : ''}). Spawns{' '}
                  <strong className="text-[var(--spa-text-primary)]">
                    {rules.spawnBase && rules.spawnFlagship
                      ? 'Command Base + Mobile Flagship'
                      : rules.spawnBase
                      ? 'Command Base Only'
                      : rules.spawnFlagship
                      ? 'Mobile Flagship Only (No Bases)'
                      : 'Combat Ships Only'}
                  </strong>{' '}
                  {rules.spawnFlagship && (
                    <>
                      (placement:{' '}
                      <strong className="text-[var(--spa-amber-hot)] uppercase">
                        {formatSlugLabel(
                          rules.flagshipSpawnMode ||
                            (rules.spawnBase ? 'near_base' : 'symmetric_random')
                        )}
                      </strong>
                      {(rules.flagshipRespawnSec ?? 0) > 0
                        ? `, respawn ${rules.flagshipRespawnSec}s`
                        : ''}
                      )
                    </>
                  )}
                  .{' '}
                  {rules.enableHarvesters === false ? (
                    <strong className="text-[var(--spa-amber-hot)]">
                      Harvesters disabled in this mode.
                    </strong>
                  ) : (
                    <>
                      Harvesters deliver to{' '}
                      <strong className="text-[var(--spa-emerald)] uppercase">
                        {formatSlugLabel(rules.harvesterDeliveryTarget)}
                      </strong>{' '}
                      within{' '}
                      <strong className="spa-tabular text-[var(--spa-cyan)]">
                        {rs.baseOffloadRadius}px
                      </strong>
                      .
                    </>
                  )}
                  {startingEscorts.length > 0 && (
                    <>
                      {' '}
                      Starting escorts:{' '}
                      <strong className="text-[var(--spa-text-primary)]">
                        {startingEscorts
                          .map((cls) => units[cls]?.displayName || formatUnitClassName(cls))
                          .join(', ')}
                      </strong>
                      .
                    </>
                  )}
                </>
              ) : (
                <>
                  Minimum players to start:{' '}
                  <strong className="spa-tabular text-[var(--spa-text-primary)]">
                    {rs.minPlayersToStart}
                  </strong>
                  . Harvester offload radius:{' '}
                  <strong className="spa-tabular text-[var(--spa-cyan)]">
                    {rs.baseOffloadRadius}px
                  </strong>
                  . Non-specialty harvest rate:{' '}
                  <strong className="spa-tabular text-[var(--spa-amber-hot)]">
                    {Math.round((rs.tuning.nonSpecialtyHarvestMult ?? 0) * 100)}%
                  </strong>
                  . Spawn entities, seat caps, and team formats are configured per game
                  mode below.
                </>
              )}
            </p>
          </TelemetryWell>

          {/* Card 3: Deployment, Loadouts & Respawn */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-1.5 font-sans">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Fleet Deployment, Loadouts &amp; Support
            </div>
            <p>
              {effectiveMode && rules ? (
                <>
                  Loadout source:{' '}
                  <strong className="text-[var(--spa-cyan)]">
                    {formatLoadoutSourceLabel(rules.playerLoadoutMode)}
                  </strong>
                  {rules.playerLoadoutMode === 'lobby_duel_picker' &&
                    (rules.duelMaxSquadSize ?? 0) > 0 && (
                      <>
                        {' '}
                        (up to{' '}
                        <strong className="spa-tabular text-[var(--spa-text-primary)]">
                          {rules.duelMaxSquadSize}
                        </strong>{' '}
                        ships)
                      </>
                    )}
                  .{' '}
                  {rules.deployFullFleetOnStart && (
                    <>
                      <strong className="text-[var(--spa-emerald)]">
                        Full fleet auto-deploys at match start
                      </strong>
                      {rules.fullFleetRespectUnitCap ? ' (capped by unit limit)' : ''}.{' '}
                    </>
                  )}
                  {rules.disableMidMatchDeploy ? (
                    <strong className="text-[var(--spa-amber-hot)]">
                      Mid-match squad deployment disabled.
                    </strong>
                  ) : (
                    <>
                      Deploy across{' '}
                      <strong className="spa-tabular text-[var(--spa-text-primary)]">
                        {ALL_SQUAD_IDS.length}
                      </strong>{' '}
                      squad slots (Battalions I &amp; II) from{' '}
                      <strong className="text-[var(--spa-cyan)] uppercase">
                        {formatSlugLabel(rules.deployOrigin || 'flagship_or_base')}
                      </strong>
                      {rules.freeDeployEnabled ? (
                        <>
                          {' '}
                          at{' '}
                          <strong className="text-[var(--spa-emerald)]">FREE ($0)</strong>{' '}
                          cost
                        </>
                      ) : (
                        <>
                          {' '}
                          (squad cost mult{' '}
                          <strong className="spa-tabular text-[var(--spa-cyan)]">
                            {effectiveSquadCostMult.toFixed(2)}×
                          </strong>
                          )
                        </>
                      )}
                      {rules.spawnFlagship && rules.flagshipLossLocksDeploy
                        ? ' — locks if Flagship falls'
                        : ''}
                      .
                    </>
                  )}
                  {(rules.freeUnitRespawnSec ?? 0) > 0 && (
                    <>
                      {' '}
                      Free respawn every{' '}
                      <strong className="spa-tabular text-[var(--spa-emerald)]">
                        {rules.freeUnitRespawnSec}s
                      </strong>
                      {(rules.freeRespawnMaxLives ?? 0) > 0
                        ? ` (${rules.freeRespawnMaxLives} lives, ${formatSlugLabel(
                            rules.freeRespawnGranularity || 'individual'
                          )})`
                        : ''}
                      .
                    </>
                  )}
                </>
              ) : (
                <>
                  Standard fleet matches launch through{' '}
                  <strong className="spa-tabular text-[var(--spa-text-primary)]">
                    {ALL_SQUAD_IDS.length}
                  </strong>{' '}
                  docking bay squads split across Battalion I (1–4) and Battalion II (5–8),
                  with base squad cost multiplier{' '}
                  <strong className="spa-tabular text-[var(--spa-cyan)]">
                    {effectiveSquadCostMult.toFixed(2)}×
                  </strong>{' '}
                  and squad leash radius{' '}
                  <strong className="spa-tabular text-[var(--spa-text-primary)]">
                    {rs.tuning.squadLeashRadius}px
                  </strong>
                  .
                </>
              )}
              {repairUnitNames.length > 0 && (
                <>
                  {' '}
                  Support repair ({repairUnitNames.join(', ')}) rebind range:{' '}
                  <strong className="spa-tabular text-[var(--spa-emerald)]">
                    {rs.tuning.healingRebindRange}px
                  </strong>
                  .
                </>
              )}
            </p>
          </TelemetryWell>

          {/* Card 4: Arena Dimensions, Celestial Objects & Cadence */}
          <TelemetryWell contentClassName="p-3.5 flex flex-col gap-1.5 font-sans">
            <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Arena Sector, Cadence &amp; Raids
            </div>
            <p>
              Arena bounds:{' '}
              <strong className="spa-tabular text-[var(--spa-text-primary)]">
                {rs.arenaWidth}×{rs.arenaHeight}px
              </strong>{' '}
              with up to{' '}
              <strong className="spa-tabular text-[var(--spa-cyan)]">
                {rs.targetClusterCount}
              </strong>{' '}
              drifting celestial clusters. Countdown:{' '}
              <strong className="spa-tabular text-[var(--spa-text-primary)]">
                {rs.countdownSec}s
              </strong>{' '}
              · Time limit:{' '}
              <strong className="spa-tabular text-[var(--spa-amber-hot)]">
                {effectiveTimeLimitSec > 0
                  ? `${effectiveTimeLimitSec}s (${formatSlugLabel(effectiveTiebreaker)})`
                  : 'Unlimited'}
              </strong>{' '}
              · Deploy cooldown:{' '}
              <strong className="spa-tabular text-[var(--spa-text-primary)]">
                {effectiveDeployCooldownTicks}t ({effectiveDeployCooldownSec}s)
              </strong>
              {effectiveBaseRaidDamage > 0 && effectiveBaseRaidCargo > 0 && (
                <>
                  {' '}
                  · Base raid drop:{' '}
                  <strong className="spa-tabular text-[var(--spa-emerald)]">
                    ${effectiveBaseRaidCargo}
                  </strong>{' '}
                  per{' '}
                  <strong className="spa-tabular text-[var(--spa-amber-hot)]">
                    {effectiveBaseRaidDamage}
                  </strong>{' '}
                  base dmg
                </>
              )}
              .
            </p>
          </TelemetryWell>
        </div>
      </section>

      {/* Live Game Modes Directory (shown in Core Ruleset view) */}
      {!effectiveMode && availableModes.length > 0 && (
        <section className="flex flex-col gap-2.5">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)]">
            Live PostgreSQL Game Modes ({availableModes.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {availableModes.map((mode) => (
              <TelemetryWell
                key={mode.modeKey}
                contentClassName="p-3 flex flex-col gap-1.5 font-sans select-text"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className="size-2 shrink-0"
                      style={{ backgroundColor: mode.accentColor || 'var(--spa-cyan)' }}
                    />
                    <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                      {mode.displayName}
                    </span>
                    <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm spa-surface-well font-mono text-[9px] text-[var(--spa-text-secondary)] shrink-0">
                      {formatSeatRange(mode.minSeats, mode.maxSeats)}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={
                        mode.isEnabled
                          ? 'h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-emerald-dim)] border border-[var(--spa-border-emerald)] text-[var(--spa-emerald)] font-mono text-[8px] font-bold uppercase'
                          : 'h-4 px-1.5 inline-flex items-center spa-chamfer-sm spa-surface-well text-[var(--spa-text-muted)] font-mono text-[8px] uppercase'
                      }
                    >
                      {mode.isEnabled ? 'LIVE' : 'OFF'}
                    </span>
                    {onSelectPreviewMode && (
                      <button
                        type="button"
                        onClick={() => onSelectPreviewMode(mode.modeKey)}
                        className="h-5 px-2 spa-chamfer-sm border border-[var(--spa-border-cyan)] bg-[var(--spa-cyan-dim)] text-[var(--spa-cyan)] hover:brightness-125 font-mono text-[9px] font-bold uppercase cursor-pointer"
                      >
                        Inspect
                      </button>
                    )}
                  </div>
                </div>
                {mode.description && (
                  <p className="text-[11px] text-[var(--spa-text-secondary)] leading-snug">
                    {mode.description}
                  </p>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] font-mono text-[var(--spa-text-muted)] spa-tabular">
                  <span>{formatMatchFormatLabel(mode.rules.matchFormat)}</span>
                  <span>
                    {formatTeamFormatLabel(mode.rules.allowTeams, mode.rules.teamFormat)}
                  </span>
                  <span>
                    Start $
                    {(mode.rules.startingResource > 0
                      ? mode.rules.startingResource
                      : rs.startingResource
                    ).toLocaleString()}
                  </span>
                  {mode.winConditions.enableCapitalVictory && (
                    <span className="text-[var(--spa-emerald)]">
                      Cap $
                      {(mode.rules.maxResourceMeter > 0
                        ? mode.rules.maxResourceMeter
                        : rs.maxResourceMeter
                      ).toLocaleString()}
                    </span>
                  )}
                </div>
              </TelemetryWell>
            ))}
          </div>
        </section>
      )}

      {(cornerBase || flagshipUnit) && (
        <section className="flex flex-col gap-2.5">
          <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
            Command Base &amp; Flagship Specs
          </h3>

          {cornerBase && (
            <TelemetryWell
              tone="cyan"
              className={!baseSpawned ? 'opacity-60' : undefined}
              contentClassName="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display text-sm font-bold uppercase text-[var(--spa-cyan)]">
                  {cornerBase.displayName}
                </span>
                <span
                  className={
                    baseSpawned
                      ? 'h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-bold uppercase'
                      : 'h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] text-[9px] font-bold uppercase'
                  }
                >
                  {effectiveMode
                    ? baseSpawned
                      ? 'SPAWNED IN MODE'
                      : 'NOT SPAWNED IN MODE'
                    : 'COMMAND STRUCTURE'}
                </span>
                <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.9)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] text-[9px] uppercase">
                  {baseHealthIsResource ? 'BANK HEALTH' : 'SHIELD / HULL HP'}
                </span>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--spa-text-secondary)] spa-tabular select-text">
                <span>
                  Health:{' '}
                  <strong className="text-[var(--spa-emerald)]">
                    {baseHealthIsResource
                      ? `Held Bank ($${effectiveStartingResource.toLocaleString()} / $${effectiveMaxResource.toLocaleString()})`
                      : `${effBaseShield} Shld / ${effBaseHull} Hull${
                          baseHpMult !== 1 ? ` (${baseHpMult.toFixed(2)}×)` : ''
                        }`}
                  </strong>
                </span>
                {rs.baseShieldRegenPerSec > 0 && (
                  <span>
                    Regen:{' '}
                    <strong className="text-[var(--spa-cyan)]">
                      +{rs.baseShieldRegenPerSec}/s ({rs.baseRegenDelaySec}s delay)
                    </strong>
                  </span>
                )}
                <span>
                  PD Weapon:{' '}
                  {cornerBase.canFire ? (
                    !basePdEnabled ? (
                      <strong className="text-[var(--spa-text-muted)] uppercase">
                        Disabled
                      </strong>
                    ) : (
                      <strong className="text-[var(--spa-amber-hot)]">
                        {effBaseDmg} dmg / {cornerBase.maxCooldown}t (
                        {cornerBase.projectileRange}px)
                      </strong>
                    )
                  ) : (
                    <strong className="text-[var(--spa-text-muted)] uppercase">
                      Disabled
                    </strong>
                  )}
                </span>
                {effectiveBaseSafeZone > 0 && (
                  <span>
                    Safe Zone:{' '}
                    <strong className="text-[var(--spa-cyan)]">
                      {effectiveBaseSafeZone}px
                    </strong>
                  </span>
                )}
                {cornerBase.rallyAuraRadius > 0 && (
                  <span>
                    Rally Aura:{' '}
                    <strong className="text-[var(--spa-cyan)]">
                      {cornerBase.rallyAuraRadius}px (+{rs.tuning.baseRallyRegenPerSec}/s)
                    </strong>
                  </span>
                )}
              </div>
            </TelemetryWell>
          )}

          {flagshipUnit && (
            <TelemetryWell
              tone="amber"
              className={!flagshipSpawned ? 'opacity-60' : undefined}
              contentClassName="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2">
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
                <span
                  className={
                    flagshipSpawned
                      ? 'h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-amber-dim)] border border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)] text-[9px] font-bold uppercase'
                      : 'h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-danger-dim)] border border-[var(--spa-border-danger)] text-[var(--spa-danger)] text-[9px] font-bold uppercase'
                  }
                >
                  {effectiveMode
                    ? flagshipSpawned
                      ? 'SPAWNED IN MODE'
                      : 'NOT SPAWNED IN MODE'
                    : 'MOBILE COMMAND'}
                </span>
                {flagshipUnit.roleTag && (
                  <span className="h-4.5 px-1.5 inline-flex items-center spa-chamfer-sm bg-[rgba(16,23,38,0.9)] border border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] text-[9px] uppercase">
                    {formatSlugLabel(flagshipUnit.roleTag)}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[var(--spa-text-secondary)] spa-tabular select-text">
                <span>
                  Shield:{' '}
                  <strong className="text-[var(--spa-cyan)]">
                    {effFlagshipShield}
                  </strong>
                </span>
                <span>
                  Hull:{' '}
                  <strong className="text-[var(--spa-emerald)]">
                    {effFlagshipHull}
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
                    {effFlagshipSpeed}
                  </strong>
                </span>
                <span>
                  Weapon:{' '}
                  {flagshipUnit.canFire ? (
                    <strong className="text-[var(--spa-amber-hot)] uppercase">
                      {flagshipUnit.projType} ({effFlagshipDmg} dmg /{' '}
                      {flagshipUnit.maxCooldown}t · {flagshipUnit.projectileRange}px)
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
                      {flagshipUnit.rallyAuraRadius}px (+{rs.tuning.rallyAuraRegenPerSec}/s)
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
