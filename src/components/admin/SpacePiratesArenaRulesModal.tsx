// src/components/admin/SpacePiratesArenaRulesModal.tsx
// Read-only, 100% PostgreSQL-driven Space Pirate's Arena Rules, Economy & Unit Roster Modal.
import React, { useMemo } from 'react';
import { BookOpen, Shield } from 'lucide-react';
import {
  SPAResource,
  SPARuleset,
  SPAUnitConfig,
  formatSPAAIBehaviorLabel,
} from '../../services/spaService';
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

export const SpacePiratesArenaRulesModal: React.FC<SpacePiratesArenaRulesModalProps> = ({
  open,
  onClose,
  config,
}) => {
  const { cornerBase, harvesters, combatUnits, resources } = useMemo(() => {
    const all = Object.values(config?.units || {}).filter((u) => u.isEnabled);
    const sortByWeightCost = (a: SPAUnitConfig, b: SPAUnitConfig) =>
      a.weightClass - b.weightClass ||
      a.resourceCost - b.resourceCost ||
      a.unitClass.localeCompare(b.unitClass);

    return {
      cornerBase: all.find((u) => u.isBase) || null,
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
      <DialogContent className="sm:max-w-5xl max-h-[88vh] flex flex-col border-white/15 bg-[#070c18] p-0 gap-0 overflow-hidden select-none">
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
          <div className="py-12 text-center text-xs font-mono text-slate-400">
            Loading Space Pirate&apos;s Arena configuration...
          </div>
        ) : (
          <Tabs defaultValue="rules" className="flex-1 min-h-0 flex flex-col gap-0">
            <div className="shrink-0 px-6 py-2.5 bg-[#050914] border-b border-white/[0.08] flex items-center justify-between gap-3">
              <TabsList className="bg-[#040814] border border-white/12 p-0.5">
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
              </TabsList>

              <span className="hidden sm:inline text-[10px] font-mono text-slate-400">
                Active Ruleset: <strong className="text-slate-200">{rs.name}</strong>
              </span>
            </div>

            <ScrollArea className="flex-1 min-h-0 max-h-[68vh]">
              <div className="p-6">
                {/* TAB 1: RULESET & COMMAND BASE */}
                <TabsContent value="rules" className="flex flex-col gap-5">
                  <section className="flex flex-col gap-3">
                    <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-cyan-300">
                      Ruleset &amp; Victory Conditions
                    </h3>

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
                          and race to reach{' '}
                          <strong className="font-mono text-emerald-300">
                            ${rs.maxResourceMeter.toLocaleString()}
                          </strong>{' '}
                          via harvesters and stealable dropped cargo pods (TTL{' '}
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
                          Command Base &amp; Elimination
                        </div>
                        <p>
                          Each commander anchors a citadel with unified shield/hull pools (offload
                          radius{' '}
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
                          out of combat). Destroy rival bases or out-harvest the arena to win.
                        </p>
                      </div>

                      <div className="p-3.5 rounded-none bg-[#040814]/88 border border-white/[0.08] flex flex-col gap-1.5">
                        <div className="font-display text-xs font-bold uppercase tracking-wider text-white">
                          Docking Bay Squads vs. Individual Protocols
                        </div>
                        <p>
                          Pre-configured squads honor their saved formation and doctrine (cost
                          multiplier{' '}
                          <strong className="font-mono text-cyan-300">
                            {rs.squadCostMultiplier.toFixed(2)}×
                          </strong>
                          ). Individually deployed ships execute their configured unit AI protocol,
                          while <strong className="text-emerald-300">Aegis Repair</strong> units
                          heal damaged allies and return to base to resupply.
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

                  {cornerBase && (
                    <section className="flex flex-col gap-2">
                      <h3 className="font-display text-base font-bold uppercase tracking-[0.1em] text-amber-300">
                        Command Base Specs
                      </h3>
                      <div className="p-3.5 rounded-none bg-[#040814]/90 border border-amber-400/30 flex flex-wrap items-center justify-between gap-3 text-xs font-mono">
                        <div className="flex items-center gap-2.5">
                          <span className="font-display text-sm font-bold uppercase text-amber-200">
                            {cornerBase.displayName}
                          </span>
                          <Badge
                            variant="outline"
                            className="h-4.5 px-1.5 bg-amber-500/15 border-amber-400/35 text-amber-300 text-[9px]"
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
                          <span>
                            PD Weapon:{' '}
                            <strong className="text-amber-200">
                              {cornerBase.damagePerShot} dmg / {cornerBase.maxCooldown}t (
                              {cornerBase.projectileRange}px)
                            </strong>
                          </span>
                          <span>
                            Rally Aura:{' '}
                            <strong className="text-sky-300">{cornerBase.rallyAuraRadius}px</strong>
                          </span>
                        </div>
                      </div>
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
                        {resources.map((r) => (
                          <tr key={r.resourceKey} className="hover:bg-white/[0.025]">
                            <td className="px-3.5 py-2 font-semibold text-slate-100">
                              <span className="inline-flex items-center gap-2">
                                <span
                                  className="size-2.5 rounded-none shrink-0"
                                  style={{
                                    backgroundColor: r.colorHex,
                                    boxShadow: `0 0 8px ${r.colorHex}88`,
                                  }}
                                />
                                {r.displayName}
                              </span>
                            </td>
                            <td className="px-3 py-2 font-mono text-[10px] uppercase text-slate-400">
                              T{r.tierRank || 1} · {r.tier}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px] text-slate-300">
                              {formatUnitClassName(r.harvesterUnitClass)}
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
                        ))}
                      </tbody>
                    </table>
                  </div>
                </TabsContent>
              </div>
            </ScrollArea>
          </Tabs>
        )}
      </DialogContent>
    </Dialog>
  );
};
