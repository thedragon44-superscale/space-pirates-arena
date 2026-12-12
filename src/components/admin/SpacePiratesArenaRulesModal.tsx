// src/components/admin/SpacePiratesArenaRulesModal.tsx
// Read-only, 100% PostgreSQL-driven Space Pirate's Arena Rules, Economy, Roster & Controls Modal.
import React, { useMemo } from 'react';
import { Anchor, BookOpen, Keyboard, Navigation, Shield, Swords } from 'lucide-react';
import {
  SPAResource,
  SPARuleset,
  SPAUnitConfig,
  formatSPAAIBehaviorLabel,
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
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

export interface SpacePiratesArenaRulesConfig {
  ruleset: SPARuleset;
  units: Record<string, SPAUnitConfig>;
  resources: Record<string, SPAResource>;
}

export interface SpacePiratesArenaRulesModalProps {
  open: boolean;
  onClose: () => void;
  config: SpacePiratesArenaRulesConfig | null;
}

interface FlagshipNavBinding {
  key: string;
  label: string;
  accentHex: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const FLAGSHIP_NAV_BINDINGS: readonly FlagshipNavBinding[] = [
  {
    key: 'Q',
    label: 'HOLD',
    accentHex: '#38bdf8',
    description: 'Anchor position and orient weapons toward threats in range.',
    Icon: Anchor,
  },
  {
    key: 'W',
    label: 'ADVANCE',
    accentHex: '#f97316',
    description: 'Push toward the enemy flagship to optimal engagement range.',
    Icon: Swords,
  },
  {
    key: 'E',
    label: 'SUPPORT',
    accentHex: '#34d399',
    description: 'Escort harvesters (or nearest friendly combat ship) with shield rally aura.',
    Icon: Shield,
  },
  {
    key: 'R',
    label: 'EVADE',
    accentHex: '#c084fc',
    description: 'Hide behind projectile-blocking cover or evade threats to regenerate shields.',
    Icon: Navigation,
  },
];

export const SpacePiratesArenaRulesModal: React.FC<SpacePiratesArenaRulesModalProps> = ({
  open,
  onClose,
  config,
}) => {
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
      resources: Object.values(config?.resources || {}).sort((a, b) => a.enumCode - b.enumCode),
    };
  }, [config]);

  const rs = config?.ruleset;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-[min(1024px,92vw)] sm:max-w-[min(1024px,92vw)] h-[min(740px,86vh)] flex flex-col border-white/15 bg-[#070c18] p-0 gap-0 overflow-hidden select-none">
        {/* Header */}
        <DialogHeader className="shrink-0 px-6 py-4 bg-[#040814]/95 border-b border-white/[0.08] pr-12">
          <div className="flex items-center gap-3 min-w-0">
            <div className="size-9 rounded-none bg-cyan-500/15 border border-cyan-400/40 text-cyan-300 flex items-center justify-center shrink-0">
              <BookOpen className="size-4" />
            </div>
            <div className="min-w-0">
              <DialogDescription className="text-[10px] font-mono font-bold uppercase tracking-[0.16em] text-cyan-300">
                Arena Field Manual · Live PostgreSQL Ruleset
                {rs ? ` · ${rs.name}` : ''}
              </DialogDescription>
              <DialogTitle className="font-display text-xl sm:text-2xl font-bold uppercase tracking-[0.08em] text-white leading-tight truncate">
                Space Pirate&apos;s Arena — Rules, Economy &amp; Roster
              </DialogTitle>
            </div>
          </div>
        </DialogHeader>

        {!config || !rs ? (
          <div className="flex-1 flex items-center justify-center text-xs font-mono text-slate-400">
            Loading Space Pirate&apos;s Arena configuration...
          </div>
        ) : (
          <Tabs defaultValue="rules" className="flex-1 min-h-0 flex flex-col gap-0">
            <div className="shrink-0 px-6 py-2.5 bg-[#050914] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
              <TabsList className="bg-[#040814] border border-white/12 p-0.5 flex-wrap">
                <TabsTrigger
                  value="rules"
                  className="px-3 font-mono text-[11px] uppercase data-active:bg-cyan-500/20 data-active:border-cyan-400/50 data-active:text-cyan-200"
                >
                  Rules &amp; Base
                </TabsTrigger>
                <TabsTrigger
                  value="fleet"
                  className="px-3 font-mono text-[11px] uppercase data-active:bg-emerald-500/20 data-active:border-emerald-400/50 data-active:text-emerald-200"
                >
                  Fleet Roster ({harvesters.length + combatUnits.length})
                </TabsTrigger>
                <TabsTrigger
                  value="resources"
                  className="px-3 font-mono text-[11px] uppercase data-active:bg-amber-500/20 data-active:border-amber-400/50 data-active:text-amber-200"
                >
                  Resource Tiers ({resources.length})
                </TabsTrigger>
                <TabsTrigger
                  value="controls"
                  className="px-3 font-mono text-[11px] uppercase data-active:bg-sky-500/20 data-active:border-sky-400/50 data-active:text-sky-200"
                >
                  Controls
                </TabsTrigger>
              </TabsList>

              <span className="hidden sm:inline text-[10px] font-mono text-slate-400">
                Active Ruleset: <strong className="text-slate-200">{rs.name}</strong>
              </span>
            </div>

            <ScrollArea className="flex-1 min-h-0">
              <div className="p-6">
                {/* TAB 1: RULESET, SKIRMISH MODES & COMMAND VESSELS */}
                <TabsContent value="rules" className="flex flex-col gap-5">
                  <section className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-cyan-300">
                        Ruleset &amp; Victory Conditions
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5 font-mono text-[9px] uppercase">
                        <Badge
                          variant="outline"
                          className={
                            rs.enableCapitalVictory
                              ? 'h-4.5 px-1.5 bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                              : 'h-4.5 px-1.5 bg-white/[0.03] border-white/10 text-slate-500'
                          }
                        >
                          Capital Victory: {rs.enableCapitalVictory ? 'ON' : 'OFF'}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={
                            rs.enableBaseDestructionVictory
                              ? 'h-4.5 px-1.5 bg-amber-500/15 border-amber-400/40 text-amber-300'
                              : 'h-4.5 px-1.5 bg-white/[0.03] border-white/10 text-slate-500'
                          }
                        >
                          Base Elim: {rs.enableBaseDestructionVictory ? 'ON' : 'OFF'}
                        </Badge>
                        <Badge
                          variant="outline"
                          className={
                            rs.enableBankruptcyElimination
                              ? 'h-4.5 px-1.5 bg-rose-500/15 border-rose-400/40 text-rose-300'
                              : 'h-4.5 px-1.5 bg-white/[0.03] border-white/10 text-slate-500'
                          }
                        >
                          Bankruptcy Elim: {rs.enableBankruptcyElimination ? 'ON' : 'OFF'}
                        </Badge>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-300 leading-relaxed">
                      <div className="p-3.5 rounded-none bg-[#040814]/88 border border-white/[0.08] flex flex-col gap-1.5">
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                          Dollar Capital Economy &amp; Victory Race
                        </div>
                        <p>
                          Commanders start with{' '}
                          <strong className="font-mono text-cyan-300">
                            ${rs.startingResource.toLocaleString()}
                          </strong>{' '}
                          {rs.passiveCapitalPerSec > 0 && (
                            <>
                              (+
                              <strong className="font-mono text-emerald-300">
                                ${rs.passiveCapitalPerSec}/s
                              </strong>{' '}
                              passive drip){' '}
                            </>
                          )}
                          with a capital meter cap of{' '}
                          <strong className="font-mono text-emerald-300">
                            ${rs.maxResourceMeter.toLocaleString()}
                          </strong>{' '}
                          {rs.enableCapitalVictory
                            ? '(reaching the cap wins immediately)'
                            : '(capital victory disabled in this ruleset)'}
                          . Destroyed harvesters drop stealable cargo pods (TTL{' '}
                          <strong className="font-mono text-slate-200">{rs.cargoDropTtlSec}s</strong>
                          ). Up to{' '}
                          <strong className="font-mono text-amber-300">
                            {rs.maxActiveUnitsPerSeat}
                          </strong>{' '}
                          active ships may be fielded per commander.
                        </p>
                      </div>

                      <div className="p-3.5 rounded-none bg-[#040814]/88 border border-white/[0.08] flex flex-col gap-1.5">
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                          Skirmish Modes: Base Defense &amp; Flagship Battle
                        </div>
                        <p>
                          <strong className="text-cyan-300">Base Defense</strong> anchors a
                          stationary Command Base at each map seat (offload radius{' '}
                          <strong className="font-mono text-cyan-300">
                            {rs.baseOffloadRadius}px
                          </strong>
                          , shield regen{' '}
                          <strong className="font-mono text-emerald-300">
                            {rs.baseShieldRegenPerSec}/s
                          </strong>{' '}
                          after{' '}
                          <strong className="font-mono text-slate-200">
                            {rs.baseRegenDelaySec}s
                          </strong>{' '}
                          out of combat).{' '}
                          <strong className="text-amber-300">Flagship Battle</strong> deploys a
                          mobile Flagship controlled via 4 live navigation protocols (HOLD, ADVANCE,
                          SUPPORT, EVADE).
                        </p>
                      </div>

                      <div className="p-3.5 rounded-none bg-[#040814]/88 border border-white/[0.08] flex flex-col gap-1.5">
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                          Squad-Only Fleet Deployment (Battalions I &amp; II)
                        </div>
                        <p>
                          All ships launch through 8 pre-configured docking bay squads (1–5 ships
                          each) split across <strong className="text-slate-100">Battalion I</strong>{' '}
                          and <strong className="text-slate-100">Battalion II</strong>. Each squad
                          honors its saved formation, leader anchor, and tactical doctrine (cost
                          multiplier{' '}
                          <strong className="font-mono text-cyan-300">
                            {rs.squadCostMultiplier.toFixed(2)}×
                          </strong>
                          ), while <strong className="text-emerald-300">Aegis Repair</strong> ships
                          heal damaged allies and resupply at base.
                        </p>
                      </div>

                      <div className="p-3.5 rounded-none bg-[#040814]/88 border border-white/[0.08] flex flex-col gap-1.5">
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                          Dynamic Celestial Map &amp; Match Cadence
                        </div>
                        <p>
                          Up to{' '}
                          <strong className="font-mono text-sky-300">
                            {rs.targetClusterCount}
                          </strong>{' '}
                          drifting celestial objects cycle across the arena with solid cover,
                          gravity, nebula stealth, and rift refraction. Match countdown:{' '}
                          <strong className="font-mono text-slate-200">{rs.countdownSec}s</strong> ·
                          Time limit:{' '}
                          <strong className="font-mono text-amber-300">
                            {rs.matchTimeLimitSec > 0 ? `${rs.matchTimeLimitSec}s` : 'Unlimited'}
                          </strong>{' '}
                          · Deploy cooldown:{' '}
                          <strong className="font-mono text-slate-200">
                            {rs.deployCooldownTicks} ticks
                          </strong>
                          .
                        </p>
                      </div>
                    </div>
                  </section>

                  {(cornerBase || flagshipUnit) && (
                    <section className="flex flex-col gap-2.5">
                      <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-amber-300">
                        Command Base &amp; Flagship Specs
                      </h3>

                      {cornerBase && (
                        <div className="p-3.5 rounded-none bg-[#040814]/90 border border-cyan-400/30 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                          <div className="flex items-center gap-2.5">
                            <span className="font-display text-sm font-bold uppercase text-cyan-200">
                              {cornerBase.displayName}
                            </span>
                            <Badge
                              variant="outline"
                              className="h-4.5 px-1.5 bg-cyan-500/15 border-cyan-400/35 text-cyan-300 text-[9px]"
                            >
                              BASE DEFENSE
                            </Badge>
                            <Badge
                              variant="outline"
                              className="h-4.5 px-1.5 bg-white/[0.04] border-white/15 text-slate-300 text-[9px]"
                            >
                              UNIFIED POOL
                            </Badge>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300 tabular-nums">
                            <span>
                              Shield:{' '}
                              <strong className="text-cyan-300">{cornerBase.shieldBase}</strong>
                            </span>
                            <span>
                              Hull:{' '}
                              <strong className="text-emerald-300">{cornerBase.hullBase}</strong>
                            </span>
                            {(cornerBase.shieldRegenRate ?? 0) > 0 && (
                              <span>
                                Shld Regen:{' '}
                                <strong className="text-sky-300">
                                  +{cornerBase.shieldRegenRate}/s
                                </strong>
                              </span>
                            )}
                            {(cornerBase.extendedStats?.armorMitigation ?? 0) > 0 && (
                              <span>
                                Armor:{' '}
                                <strong className="text-cyan-300">
                                  {Math.round(cornerBase.extendedStats.armorMitigation * 100)}%
                                </strong>
                              </span>
                            )}
                            <span>
                              PD Weapon:{' '}
                              {rs.basePointDefenseEnabled && cornerBase.canFire ? (
                                <strong className="text-amber-200">
                                  {cornerBase.damagePerShot} dmg / {cornerBase.maxCooldown}t (
                                  {cornerBase.projectileRange}px)
                                </strong>
                              ) : (
                                <strong className="text-slate-500 uppercase">Disabled</strong>
                              )}
                            </span>
                            <span>
                              Rally Aura:{' '}
                              <strong className="text-sky-300">
                                {cornerBase.rallyAuraRadius}px
                              </strong>
                            </span>
                          </div>
                        </div>
                      )}

                      {flagshipUnit && (
                        <div className="p-3.5 rounded-none bg-[#040814]/90 border border-amber-400/30 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                          <div className="flex items-center gap-2.5">
                            <span className="font-display text-sm font-bold uppercase text-amber-200">
                              {flagshipUnit.displayName}
                            </span>
                            <Badge
                              variant="outline"
                              className="h-4.5 px-1.5 bg-amber-500/15 border-amber-400/35 text-amber-300 text-[9px]"
                            >
                              FLAGSHIP BATTLE
                            </Badge>
                            <Badge
                              variant="outline"
                              className="h-4.5 px-1.5 bg-white/[0.04] border-white/15 text-slate-300 text-[9px]"
                            >
                              MOBILE COMMAND
                            </Badge>
                          </div>
                          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-300 tabular-nums">
                            <span>
                              Shield:{' '}
                              <strong className="text-cyan-300">{flagshipUnit.shieldBase}</strong>
                            </span>
                            <span>
                              Hull:{' '}
                              <strong className="text-emerald-300">{flagshipUnit.hullBase}</strong>
                            </span>
                            {(flagshipUnit.shieldRegenRate ?? 0) > 0 && (
                              <span>
                                Shld Regen:{' '}
                                <strong className="text-sky-300">
                                  +{flagshipUnit.shieldRegenRate}/s
                                </strong>
                              </span>
                            )}
                            {(flagshipUnit.healRatePerSec ?? 0) > 0 && (
                              <span>
                                Heal:{' '}
                                <strong className="text-emerald-300">
                                  {flagshipUnit.healRatePerSec}/s
                                </strong>
                              </span>
                            )}
                            {(flagshipUnit.extendedStats?.armorMitigation ?? 0) > 0 && (
                              <span>
                                Armor:{' '}
                                <strong className="text-cyan-300">
                                  {Math.round(flagshipUnit.extendedStats.armorMitigation * 100)}%
                                </strong>
                              </span>
                            )}
                            <span>
                              Spd: <strong className="text-slate-100">{flagshipUnit.speed}</strong>
                            </span>
                            <span>
                              Weapon:{' '}
                              {flagshipUnit.canFire ? (
                                <strong className="text-amber-200 uppercase">
                                  {flagshipUnit.projType} ({flagshipUnit.damagePerShot} dmg /{' '}
                                  {flagshipUnit.maxCooldown}t · {flagshipUnit.projectileRange}px)
                                </strong>
                              ) : (
                                <strong className="text-slate-500 uppercase">Unarmed</strong>
                              )}
                            </span>
                            {flagshipUnit.rallyAuraRadius > 0 && (
                              <span>
                                Rally Aura:{' '}
                                <strong className="text-sky-300">
                                  {flagshipUnit.rallyAuraRadius}px
                                </strong>
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </section>
                  )}
                </TabsContent>

                {/* TAB 2: HARVESTERS & COMBAT ROSTER */}
                <TabsContent value="fleet" className="flex flex-col gap-5">
                  <section className="flex flex-col gap-2.5">
                    <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-emerald-300">
                      Harvester Fleet ({harvesters.length} Enabled)
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      {harvesters.map((u) => {
                        const sprite = getUnitSpriteUrl(u.unitClass);
                        return (
                          <div
                            key={u.unitClass}
                            className="p-3 rounded-none bg-[#040814]/90 border border-emerald-400/25 flex items-center gap-2.5"
                          >
                            <div className="size-10 rounded-none bg-[#070c18] border border-emerald-400/25 flex items-center justify-center shrink-0">
                              {sprite ? (
                                <img
                                  src={sprite}
                                  alt={u.displayName}
                                  className="size-7 object-contain"
                                  draggable={false}
                                />
                              ) : (
                                <Shield className="size-4 text-emerald-300" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-display text-xs font-bold uppercase text-white truncate">
                                  {u.displayName}
                                </span>
                                <span className="font-mono text-xs font-bold text-cyan-300 shrink-0 tabular-nums">
                                  ${u.resourceCost}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono text-slate-400 mt-0.5 tabular-nums">
                                {u.weightClass}W · Cap {u.cargoCapacity} · {u.harvestRatePerSec}/s ·{' '}
                                {u.shieldBase}/{u.hullBase} HP
                                {(u.extendedStats?.armorMitigation ?? 0) > 0
                                  ? ` · Arm ${Math.round(u.extendedStats.armorMitigation * 100)}%`
                                  : ''}
                                {(u.shieldRegenRate ?? 0) > 0
                                  ? ` · +${Math.round(u.shieldRegenRate)} Sh/s`
                                  : ''}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  <section className="flex flex-col gap-2.5">
                    <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-cyan-300">
                      Combat &amp; Support Fleet ({combatUnits.length} Enabled)
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {combatUnits.map((u) => {
                        const sprite = getUnitSpriteUrl(u.unitClass);
                        return (
                          <div
                            key={u.unitClass}
                            className="p-3 rounded-none bg-[#040814]/90 border border-white/[0.08] flex items-start gap-3"
                          >
                            <div className="size-11 rounded-none bg-[#070c18] border border-cyan-400/25 flex items-center justify-center shrink-0">
                              {sprite ? (
                                <img
                                  src={sprite}
                                  alt={u.displayName}
                                  className="size-8 object-contain"
                                  draggable={false}
                                />
                              ) : (
                                <Shield className="size-4 text-cyan-300" />
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className="font-display text-sm font-bold uppercase tracking-wide text-white truncate">
                                    {u.displayName}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className="h-4 px-1.5 py-0 bg-cyan-500/12 border-cyan-400/35 text-cyan-300 text-[9px] font-bold"
                                  >
                                    {u.weightClass}W
                                  </Badge>
                                </div>
                                <span className="font-mono text-xs font-bold text-cyan-300 shrink-0 tabular-nums">
                                  ${u.resourceCost}
                                </span>
                              </div>
                              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-mono text-slate-400 tabular-nums">
                                <span>
                                  HP:{' '}
                                  <strong className="text-slate-200">
                                    {u.shieldBase}/{u.hullBase}
                                  </strong>
                                </span>
                                <span>
                                  Spd: <strong className="text-slate-200">{u.speed}</strong>
                                </span>
                                <span>
                                  Weapon:{' '}
                                  <strong className="text-cyan-200 uppercase">
                                    {u.canFire ? `${u.projType} (${u.damagePerShot})` : 'Unarmed'}
                                  </strong>
                                </span>
                                <span>
                                  AI:{' '}
                                  <strong className="text-amber-200">
                                    {formatSPAAIBehaviorLabel(u.aiBehavior)}
                                  </strong>
                                </span>
                                {u.rallyAuraRadius > 0 && (
                                  <span className="text-emerald-300">
                                    {u.unitClass === 'aegis_repair' ||
                                    u.aiBehavior === 'aegis_repair'
                                      ? `Repair Beam ${u.rallyAuraRadius}px`
                                      : `Rally Aura ${u.rallyAuraRadius}px`}
                                  </span>
                                )}
                                {u.cryoRadius > 0 && (
                                  <span className="text-sky-300">
                                    Cryo {Math.round(u.cryoSlowFactor * 100)}% (
                                    {u.cryoDurationSeconds}s)
                                  </span>
                                )}
                                {(u.extendedStats?.armorMitigation ?? 0) > 0 && (
                                  <span className="text-cyan-300">
                                    Armor {Math.round(u.extendedStats.armorMitigation * 100)}%
                                  </span>
                                )}
                                {u.canFire && (u.extendedStats?.shieldPenetrationFactor ?? 0) > 0 && (
                                  <span className="text-amber-300">
                                    Pen {Math.round(u.extendedStats.shieldPenetrationFactor * 100)}%
                                  </span>
                                )}
                                {(u.shieldRegenRate ?? 0) > 0 && (
                                  <span className="text-sky-300">
                                    +{Math.round(u.shieldRegenRate)} Shld/s
                                  </span>
                                )}
                                {(u.healRatePerSec ?? 0) > 0 && (
                                  <span className="text-emerald-300">
                                    Heal {Math.round(u.healRatePerSec)}/s
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                </TabsContent>

                {/* TAB 3: RESOURCE TIER TABLE */}
                <TabsContent value="resources" className="flex flex-col gap-2.5">
                  <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-sky-300">
                    Drifting Resource Tiers ({resources.length})
                  </h3>
                  <div className="rounded-none overflow-hidden border border-white/[0.1] bg-[#040814]/90">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-white/[0.03] text-[10px] font-mono uppercase tracking-wider text-slate-400 border-b border-white/[0.08]">
                        <tr>
                          <th className="px-3.5 py-2">Resource</th>
                          <th className="px-3 py-2">Tier</th>
                          <th className="px-3 py-2">Specialty Harvester</th>
                          <th className="px-3 py-2 text-right">$/Unit</th>
                          <th className="px-3 py-2 text-right">Max Cargo</th>
                          <th className="px-3 py-2 text-right">Weight</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.05] tabular-nums">
                        {resources.map((r) => {
                          const specialtyHarvesterName =
                            config.units[r.harvesterUnitClass]?.displayName ||
                            formatUnitClassName(r.harvesterUnitClass);
                          return (
                            <tr key={r.resourceKey} className="hover:bg-white/[0.025]">
                              <td className="px-3.5 py-2 font-semibold text-slate-100">
                                <span className="inline-flex items-center gap-2">
                                  <span
                                    className="size-2.5 rounded-none shrink-0 border border-white/25"
                                    style={{ backgroundColor: r.colorHex }}
                                  />
                                  {r.displayName}
                                </span>
                              </td>
                              <td className="px-3 py-2 font-mono text-[10px] uppercase text-slate-400">
                                T{r.tierRank || 1} · {r.tier}
                              </td>
                              <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                                {specialtyHarvesterName}
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold text-emerald-300">
                                ${r.dollarValuePerUnit || r.yieldPerSec}/u
                              </td>
                              <td className="px-3 py-2 text-right font-mono font-bold text-cyan-300">
                                ${r.maxCargoValue}
                              </td>
                              <td className="px-3 py-2 text-right font-mono text-slate-300">
                                {r.spawnWeight}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </TabsContent>

                {/* TAB 4: CONTROLS & HOTKEY BINDINGS */}
                <TabsContent value="controls" className="flex flex-col gap-5">
                  {/* Battalion Squad Deployment Hotkeys */}
                  <section className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-cyan-300 flex items-center gap-2">
                        <Keyboard className="size-4" />
                        <span>Squad Deployment Hotkeys (1–8)</span>
                      </h3>
                      <span className="text-[10px] font-mono text-slate-400">
                        Top-row <strong className="text-slate-200">1–8</strong> or Numpad{' '}
                        <strong className="text-slate-200">1–8</strong> · Active Match Only
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {/* Battalion I (1–4) */}
                      <div className="p-3.5 rounded-none bg-[#040814]/90 border border-white/[0.09] flex flex-col gap-2.5">
                        <div className="flex items-center justify-between border-b border-white/[0.07] pb-1.5">
                          <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
                            Battalion I · Keys 1–4
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">Left Column</span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {BATTALION_1_SQUAD_IDS.map((sqId) => {
                            const color = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                            return (
                              <div
                                key={sqId}
                                className="px-2.5 py-1.5 bg-[#070c18] border border-white/[0.08] flex items-center justify-between gap-2 font-mono text-[11px]"
                              >
                                <span className="inline-flex items-center gap-2 text-slate-200">
                                  <span
                                    className="size-2.5 rounded-none shrink-0"
                                    style={{ backgroundColor: color.hex }}
                                  />
                                  <span>Squad {sqId}</span>
                                </span>
                                <kbd className="px-1.5 py-0.5 bg-[#040814] border border-white/20 text-[10px] font-bold text-cyan-200">
                                  {sqId}
                                </kbd>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Battalion II (5–8) */}
                      <div className="p-3.5 rounded-none bg-[#040814]/90 border border-black ring-1 ring-white/15 flex flex-col gap-2.5">
                        <div className="flex items-center justify-between border-b border-white/[0.07] pb-1.5">
                          <span className="font-display text-xs font-bold uppercase tracking-wider text-white">
                            Battalion II · Keys 5–8
                          </span>
                          <span className="text-[10px] font-mono text-slate-400">
                            Right Column · Black-Bordered
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {BATTALION_2_SQUAD_IDS.map((sqId) => {
                            const color = SQUAD_COLORS[sqId] || SQUAD_COLORS[0];
                            return (
                              <div
                                key={sqId}
                                className="px-2.5 py-1.5 bg-[#070c18] border border-black ring-1 ring-inset ring-white/12 flex items-center justify-between gap-2 font-mono text-[11px]"
                              >
                                <span className="inline-flex items-center gap-2 text-slate-200">
                                  <span
                                    className="size-2.5 rounded-none shrink-0 border border-black ring-1 ring-white/40"
                                    style={{ backgroundColor: color.hex }}
                                  />
                                  <span>Squad {sqId}</span>
                                </span>
                                <kbd className="px-1.5 py-0.5 bg-[#040814] border border-white/20 text-[10px] font-bold text-cyan-200">
                                  {sqId}
                                </kbd>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Flagship Battle Navigation Hotkeys */}
                  <section className="flex flex-col gap-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-amber-300">
                        Flagship Navigation Doctrines (Q / W / E / R)
                      </h3>
                      <span className="text-[10px] font-mono text-slate-400">
                        Flagship Battle Only · Countdown &amp; Active Match
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                      {FLAGSHIP_NAV_BINDINGS.map((opt) => {
                        const IconComp = opt.Icon;
                        return (
                          <div
                            key={opt.key}
                            className="p-3 rounded-none bg-[#040814]/90 border border-white/[0.09] flex items-start gap-3"
                          >
                            <div
                              className="size-9 rounded-none border flex items-center justify-center shrink-0"
                              style={{
                                backgroundColor: `${opt.accentHex}1f`,
                                borderColor: `${opt.accentHex}70`,
                                color: opt.accentHex,
                              }}
                            >
                              <IconComp className="size-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className="font-display text-xs font-bold uppercase tracking-wider"
                                  style={{ color: opt.accentHex }}
                                >
                                  {opt.label}
                                </span>
                                <kbd className="px-1.5 py-0.5 bg-[#070c18] border border-white/20 font-mono text-[10px] font-bold text-white">
                                  {opt.key}
                                </kbd>
                              </div>
                              <p className="text-xs text-slate-300 leading-snug mt-1">
                                {opt.description}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>

                  {/* Match & Interface Shortcuts */}
                  <section className="flex flex-col gap-2.5">
                    <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-sky-300">
                      Match &amp; Interface Shortcuts
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                      <div className="p-3 rounded-none bg-[#040814]/90 border border-white/[0.09] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                            Command / Pause Menu &amp; Modal Exit
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Toggles the in-match menu during Countdown/Active phases or closes open
                            modals.
                          </p>
                        </div>
                        <kbd className="px-2 py-1 bg-[#070c18] border border-white/20 font-mono text-[10px] font-bold text-cyan-200 shrink-0">
                          ESC
                        </kbd>
                      </div>

                      <div className="p-3 rounded-none bg-[#040814]/90 border border-white/[0.09] flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                            Input Safety Guard
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">
                            Guarded during active gameplay to prevent accidental HUD button triggers
                            or focus shifts.
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0 font-mono text-[10px] font-bold text-slate-300">
                          <kbd className="px-1.5 py-1 bg-[#070c18] border border-white/15">
                            SPACE
                          </kbd>
                          <kbd className="px-1.5 py-1 bg-[#070c18] border border-white/15">
                            TAB
                          </kbd>
                        </div>
                      </div>
                    </div>
                  </section>
                </TabsContent>
              </div>
            </ScrollArea>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
};
