// src/components/admin/SpacePiratesArenaRulesModal.tsx
// Read-only, 100% PostgreSQL-driven Space Pirate's Arena Rules, Economy, Roster & Controls Modal.
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Keyboard, Navigation, Shield } from 'lucide-react';
import {
  SPAGameMode,
  SPAResource,
  SPARuleset,
  SPAUnitConfig,
} from '../../services/spaService';
import {
  BATTALION_1_SQUAD_IDS,
  BATTALION_2_SQUAD_IDS,
  SQUAD_COLORS,
} from '../../utils/groupingColors';
import {
  formatUnitClassName,
  getUnitSpriteUrl,
} from '../../utils/unitFormatting';
import { resolveNarrativeMediaUrl } from '../../utils/mediaUrl';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  TacticalFrame,
  TacticalKeycap,
  TacticalTabBar,
  TelemetryWell,
  type TacticalTabItem,
} from '@/components/ui/tactical';
import { TacticalSelect } from './ui';

export interface SpacePiratesArenaRulesConfig {
  ruleset: SPARuleset;
  units: Record<string, SPAUnitConfig>;
  resources: Record<string, SPAResource>;
}

export interface SpacePiratesArenaRulesModalProps {
  open: boolean;
  onClose: () => void;
  config: SpacePiratesArenaRulesConfig | null;
  activeMode?: SPAGameMode | null;
  availableModes?: SPAGameMode[];
}

type RulesTabId = 'rules' | 'fleet' | 'resources' | 'controls';

const SQUAD_DEPLOY_KEYS = ['1', '2', '3', '4'] as const;

export const SpacePiratesArenaRulesModal: React.FC<SpacePiratesArenaRulesModalProps> = ({
  open,
  onClose,
  config,
  activeMode = null,
  availableModes,
}) => {
  const [activeTab, setActiveTab] = useState<RulesTabId>('rules');
  const [previewModeKey, setPreviewModeKey] = useState<string>(
    activeMode?.modeKey || '__core__'
  );

  useEffect(() => {
    if (open) {
      setPreviewModeKey(activeMode?.modeKey || '__core__');
    }
  }, [open, activeMode?.modeKey]);

  const modePreviewOptions = useMemo(() => {
    if (!availableModes || availableModes.length === 0) return [];
    return [
      { value: '__core__', label: 'Core Ruleset (Base)', badge: 'BASE' },
      ...availableModes.map((m) => ({
        value: m.modeKey,
        label: m.displayName,
        badge: m.isEnabled ? 'LIVE' : 'OFF',
        colorDot: m.isEnabled ? 'var(--spa-emerald)' : 'var(--spa-text-muted)',
      })),
    ];
  }, [availableModes]);

  const effectiveMode = useMemo<SPAGameMode | null>(() => {
    if (!availableModes || availableModes.length === 0) return activeMode;
    if (previewModeKey === '__core__') return null;
    return availableModes.find((m) => m.modeKey === previewModeKey) ?? activeMode;
  }, [activeMode, availableModes, previewModeKey]);

  const { cornerBase, flagshipUnit, harvesters, combatUnits, resources } = useMemo(() => {
    const all = Object.values(config?.units || {}).filter((u) => u.isEnabled);
    const sortByWeightCost = (a: SPAUnitConfig, b: SPAUnitConfig) =>
      a.weightClass - b.weightClass ||
      a.resourceCost - b.resourceCost ||
      a.unitClass.localeCompare(b.unitClass);

    const base =
      all.find((u) => u.unitClass === 'corner_base') ||
      all.find((u) => u.isBase) ||
      null;
    const flagship =
      config?.units?.flagship?.isEnabled
        ? config.units.flagship
        : all.find((u) => u.unitClass === 'flagship') || null;

    return {
      cornerBase: base,
      flagshipUnit: flagship,
      harvesters: all.filter((u) => !u.isBase && u.isHarvester).sort(sortByWeightCost),
      combatUnits: all.filter((u) => !u.isBase && !u.isHarvester).sort(sortByWeightCost),
      resources: Object.values(config?.resources || {}).sort(
        (a, b) => (a.tierRank || 1) - (b.tierRank || 1) || a.enumCode - b.enumCode
      ),
    };
  }, [config]);

  const rs = config?.ruleset;

  const tabItems = useMemo<readonly TacticalTabItem<RulesTabId>[]>(
    () => [
      { id: 'rules', label: 'Rules & Base', accent: 'cyan' },
      {
        id: 'fleet',
        label: 'Fleet Roster',
        badge: harvesters.length + combatUnits.length,
        accent: 'emerald',
      },
      {
        id: 'resources',
        label: 'Resource Tiers',
        badge: resources.length,
        accent: 'amber',
      },
      { id: 'controls', label: 'Controls', accent: 'cyan' },
    ],
    [harvesters.length, combatUnits.length, resources.length]
  );

  const flagshipSprite = flagshipUnit ? getUnitSpriteUrl(flagshipUnit.unitClass) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-[min(1024px,92vw)] sm:max-w-[min(1024px,92vw)] h-[min(740px,86vh)] flex flex-col border-0 bg-transparent p-0 shadow-none select-none">
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="cyan"
          className="w-full flex-1 min-h-0 shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
          contentClassName="flex flex-col overflow-hidden"
        >
          {/* Header */}
          <DialogHeader className="shrink-0 px-6 py-4 bg-[rgba(8,12,22,0.94)] border-b border-[var(--spa-border-dim)] pr-12">
            <div className="flex items-center gap-3 min-w-0">
              <div className="size-9 spa-surface-well spa-chamfer-sm text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                <BookOpen className="size-4" />
              </div>
              <div className="min-w-0">
                <DialogDescription className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
                  Arena Field Manual · Live PostgreSQL Rules
                  {effectiveMode ? ` · ${effectiveMode.displayName}` : rs ? ` · ${rs.name}` : ''}
                </DialogDescription>
                <DialogTitle className="font-display text-xl sm:text-2xl font-bold uppercase tracking-[0.08em] text-[var(--spa-text-primary)] leading-tight truncate">
                  Space Pirate&apos;s Arena — Rules, Economy &amp; Roster
                </DialogTitle>
              </div>
            </div>
          </DialogHeader>

          {!config || !rs ? (
            <div className="flex-1 flex items-center justify-center text-xs font-mono text-[var(--spa-text-secondary)]">
              Loading Space Pirate&apos;s Arena configuration...
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col">
              {/* Interlocking Chamfered 4-Tab Bar */}
              <div className="shrink-0 px-6 pt-2.5 pb-2 bg-[var(--spa-surface-bulkhead)] flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)]">
                <TacticalTabBar
                  items={tabItems}
                  value={activeTab}
                  onChange={setActiveTab}
                  size="sm"
                  className="border-b-0"
                />

                {modePreviewOptions.length > 0 ? (
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)]">
                      Preview Mode
                    </span>
                    <TacticalSelect
                      size="sm"
                      accent="cyan"
                      value={previewModeKey}
                      onValueChange={setPreviewModeKey}
                      options={modePreviewOptions}
                      ariaLabel="Preview game mode rules"
                      className="w-56"
                    />
                  </div>
                ) : (
                  <span className="hidden sm:inline text-[10px] font-mono text-[var(--spa-text-muted)]">
                    {effectiveMode ? 'Active Mode: ' : 'Core Laws: '}
                    <strong className="text-[var(--spa-text-primary)] select-text">
                      {effectiveMode ? effectiveMode.displayName : rs.name}
                    </strong>
                  </span>
                )}
              </div>

              <ScrollArea className="flex-1 min-h-0">
                <div className="p-6">
                  {/* TAB 1: RULESET, SKIRMISH MODES & COMMAND VESSELS */}
                  {activeTab === 'rules' && (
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
                  )}

                  {/* TAB 2: HARVESTERS & COMBAT ROSTER (Unit Sprites Preserved) */}
                  {activeTab === 'fleet' && (
                    <div className="flex flex-col gap-5">
                      <section className="flex flex-col gap-2.5">
                        <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-emerald)]">
                          Harvester Fleet ({harvesters.length} Enabled)
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                          {harvesters.map((u) => {
                            const sprite = getUnitSpriteUrl(u.unitClass);
                            return (
                              <TelemetryWell
                                key={u.unitClass}
                                tone="emerald"
                                contentClassName="p-3 flex items-center gap-2.5"
                              >
                                <div className="size-10 spa-chamfer-sm bg-[var(--spa-surface-void)] border border-[var(--spa-border-emerald)] flex items-center justify-center shrink-0">
                                  {sprite ? (
                                    <img
                                      src={sprite}
                                      alt={u.displayName}
                                      className="size-7 object-contain"
                                      draggable={false}
                                    />
                                  ) : (
                                    <Shield className="size-4 text-[var(--spa-emerald)]" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1 select-text">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                                      {u.displayName}
                                    </span>
                                    <span className="spa-tabular text-xs font-bold text-[var(--spa-amber-hot)] shrink-0">
                                      ${u.resourceCost}
                                    </span>
                                  </div>
                                  <div className="text-[10px] spa-tabular text-[var(--spa-text-secondary)] mt-0.5">
                                    {u.weightClass}W · Cap {u.cargoCapacity} ·{' '}
                                    {u.harvestRatePerSec}/s · {u.shieldBase}/{u.hullBase} HP
                                    {(u.extendedStats?.armorMitigation ?? 0) > 0
                                      ? ` · Arm ${Math.round(
                                          u.extendedStats.armorMitigation * 100
                                        )}%`
                                      : ''}
                                    {(u.shieldRegenRate ?? 0) > 0
                                      ? ` · +${Math.round(u.shieldRegenRate)} Sh/s`
                                      : ''}
                                  </div>
                                </div>
                              </TelemetryWell>
                            );
                          })}
                        </div>
                      </section>

                      <section className="flex flex-col gap-2.5">
                        <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-cyan)]">
                          Combat &amp; Support Fleet ({combatUnits.length} Enabled)
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {combatUnits.map((u) => {
                            const sprite = getUnitSpriteUrl(u.unitClass);
                            return (
                              <TelemetryWell
                                key={u.unitClass}
                                contentClassName="p-3 flex items-start gap-3"
                              >
                                <div className="size-11 spa-chamfer-sm bg-[var(--spa-surface-void)] border border-[var(--spa-border-cyan)] flex items-center justify-center shrink-0">
                                  {sprite ? (
                                    <img
                                      src={sprite}
                                      alt={u.displayName}
                                      className="size-8 object-contain"
                                      draggable={false}
                                    />
                                  ) : (
                                    <Shield className="size-4 text-[var(--spa-cyan)]" />
                                  )}
                                </div>
                                <div className="min-w-0 flex-1 select-text">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      <span className="font-display text-sm font-bold uppercase tracking-wide text-[var(--spa-text-primary)] truncate">
                                        {u.displayName}
                                      </span>
                                      <span className="h-4 px-1.5 inline-flex items-center spa-chamfer-sm bg-[var(--spa-cyan-dim)] border border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] text-[9px] font-bold">
                                        {u.weightClass}W
                                      </span>
                                    </div>
                                    <span className="spa-tabular text-xs font-bold text-[var(--spa-amber-hot)] shrink-0">
                                      ${u.resourceCost}
                                    </span>
                                  </div>
                                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] spa-tabular text-[var(--spa-text-secondary)]">
                                    <span>
                                      HP:{' '}
                                      <strong className="text-[var(--spa-text-primary)]">
                                        {u.shieldBase}/{u.hullBase}
                                      </strong>
                                    </span>
                                    <span>
                                      Spd:{' '}
                                      <strong className="text-[var(--spa-text-primary)]">
                                        {u.speed}
                                      </strong>
                                    </span>
                                    <span>
                                      Weapon:{' '}
                                      <strong className="text-[var(--spa-cyan)] uppercase">
                                        {u.canFire
                                          ? `${u.projType} (${u.damagePerShot})`
                                          : 'Unarmed'}
                                      </strong>
                                    </span>
                                    <span>
                                      AI:{' '}
                                      <strong className="text-[var(--spa-amber-hot)]">
                                        Pilot-Driven
                                      </strong>
                                    </span>
                                    {u.rallyAuraRadius > 0 && (
                                      <span className="text-[var(--spa-emerald)]">
                                        {(u.healRatePerSec ?? 0) > 0 && !u.isCommandShip
                                          ? `Repair Beam ${u.rallyAuraRadius}px`
                                          : `Rally Aura ${u.rallyAuraRadius}px`}
                                      </span>
                                    )}
                                    {u.cryoRadius > 0 && (
                                      <span className="text-[var(--spa-cyan)]">
                                        Cryo {Math.round(u.cryoSlowFactor * 100)}% (
                                        {u.cryoDurationSeconds}s)
                                      </span>
                                    )}
                                    {(u.extendedStats?.armorMitigation ?? 0) > 0 && (
                                      <span className="text-[var(--spa-cyan)]">
                                        Armor {Math.round(u.extendedStats.armorMitigation * 100)}%
                                      </span>
                                    )}
                                    {u.canFire &&
                                      (u.extendedStats?.shieldPenetrationFactor ?? 0) > 0 && (
                                        <span className="text-[var(--spa-amber-hot)]">
                                          Pen{' '}
                                          {Math.round(
                                            u.extendedStats.shieldPenetrationFactor * 100
                                          )}
                                          %
                                        </span>
                                      )}
                                    {(u.shieldRegenRate ?? 0) > 0 && (
                                      <span className="text-[var(--spa-cyan)]">
                                        +{Math.round(u.shieldRegenRate)} Shld/s
                                      </span>
                                    )}
                                    {(u.healRatePerSec ?? 0) > 0 && (
                                      <span className="text-[var(--spa-emerald)]">
                                        Heal {Math.round(u.healRatePerSec)}/s
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </TelemetryWell>
                            );
                          })}
                        </div>
                      </section>
                    </div>
                  )}

                  {/* TAB 3: RESOURCE TIER TABLE */}
                  {activeTab === 'resources' && (
                    <div className="flex flex-col gap-2.5">
                      <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
                        Drifting Resource Tiers ({resources.length})
                      </h3>
                      <div className="spa-surface-well border-2 border-[var(--spa-border-dim)] overflow-x-auto select-text">
                        <table className="w-full min-w-[600px] text-left text-xs border-collapse">
                          <thead className="bg-[rgba(17,22,34,0.88)] text-[10px] font-mono uppercase tracking-wider text-[var(--spa-text-muted)] border-b border-[var(--spa-border-dim)]">
                            <tr>
                              <th className="px-3.5 py-2">Resource</th>
                              <th className="px-3 py-2">Tier</th>
                              <th className="px-3 py-2">Specialty Harvester</th>
                              <th className="px-3 py-2 text-right">$/Unit</th>
                              <th className="px-3 py-2 text-right">Max Cargo</th>
                              <th className="px-3 py-2 text-right">Weight</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[var(--spa-border-dim)] spa-tabular">
                            {resources.map((r) => {
                              const specialtyHarvesterName =
                                config.units[r.harvesterUnitClass]?.displayName ||
                                formatUnitClassName(r.harvesterUnitClass);
                              const iconUrl = resolveNarrativeMediaUrl(r.imageAssetKey);
                              return (
                                <tr
                                  key={r.resourceKey}
                                  className="hover:bg-[rgba(16,23,38,0.55)]"
                                >
                                  <td className="px-3.5 py-2 font-sans font-semibold text-[var(--spa-text-primary)]">
                                    <span className="inline-flex items-center gap-2">
                                      <span
                                        className="w-[3px] h-4 shrink-0"
                                        style={{ backgroundColor: r.colorHex }}
                                      />
                                      {iconUrl && (
                                        <img
                                          src={iconUrl}
                                          alt={r.displayName}
                                          className="size-5 object-contain shrink-0"
                                        />
                                      )}
                                      {r.displayName}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 font-mono text-[10px] uppercase text-[var(--spa-text-secondary)]">
                                    T{r.tierRank || 1} · {r.tier}
                                  </td>
                                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--spa-text-secondary)]">
                                    {specialtyHarvesterName}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono font-bold text-[var(--spa-emerald)]">
                                    ${r.dollarValuePerUnit || r.yieldPerSec}/u
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono font-bold text-[var(--spa-cyan)]">
                                    ${r.maxCargoValue}
                                  </td>
                                  <td className="px-3 py-2 text-right font-mono text-[var(--spa-text-secondary)]">
                                    {r.spawnWeight}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* TAB 4: CONTROLS & HOTKEY BINDINGS (TacticalKeycap Grids) */}
                  {activeTab === 'controls' && (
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
                  )}
                </div>
              </ScrollArea>
            </div>
          )}
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
