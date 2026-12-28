// src/components/spacePiratesArena/ArenaModePickerModal.tsx
// Data-driven Arena Mode picker modal with live telemetry & staged unit-class sprite vignettes.
import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, Swords } from 'lucide-react';
import type { MapDefinition } from '../../services/mapService';
import type { SPAGameMode, SPARuleset } from '../../services/spaService';
import { getUnitSpriteUrl } from '../../utils/unitFormatting';
import { cn } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';

export interface ModeMapCompatResult {
  compatible: boolean;
  reason: string | null;
}

export function isMapCompatibleWithGameMode(
  map: MapDefinition | null,
  mode: SPAGameMode | null
): ModeMapCompatResult {
  if (!map) {
    return { compatible: false, reason: 'Choose an Arena map' };
  }
  if (!mode) {
    return { compatible: true, reason: null };
  }
  const requiresPlacedBases = mode.requiresBaseAnchors || mode.rules.spawnBase;
  if (requiresPlacedBases && (map.baseCount ?? 0) <= 0) {
    return {
      compatible: false,
      reason: `${map.name} has no Base Anchors for ${mode.displayName}`,
    };
  }
  const usesMapSeatsOnly =
    requiresPlacedBases || mode.rules.seatAvailabilityMode === 'map_anchors';
  const mapSeats = map.seatAnchors?.length ?? map.baseCount ?? 4;
  if (usesMapSeatsOnly && mapSeats > 0 && mapSeats < mode.minSeats) {
    return {
      compatible: false,
      reason: `${mode.displayName} requires at least ${mode.minSeats} placed bases`,
    };
  }
  if (
    Array.isArray(mode.compatibleMapIds) &&
    mode.compatibleMapIds.length > 0 &&
    !mode.compatibleMapIds.includes(map.id)
  ) {
    return {
      compatible: false,
      reason: `${map.name} is not enabled for ${mode.displayName}`,
    };
  }
  return { compatible: true, reason: null };
}

function formatDuration(sec: number): string {
  if (sec <= 0) return 'Unlimited';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return s === 0 ? `${m}m` : `${m}m ${s}s`;
}

interface VignetteSpriteSlot {
  left: string;
  top: string;
  size: number;
  rotate: number;
  glow: string;
}

const SCENE_SLOTS: Record<'battle' | 'logistics' | 'siege', VignetteSpriteSlot[]> = {
  battle: [
    { left: '12%', top: '26%', size: 42, rotate: 28, glow: '#38bdf8' },
    { left: '24%', top: '58%', size: 36, rotate: 18, glow: '#22d3ee' },
    { left: '36%', top: '34%', size: 48, rotate: 12, glow: '#60a5fa' },
    { left: '68%', top: '28%', size: 46, rotate: -162, glow: '#fb7185' },
    { left: '80%', top: '56%', size: 38, rotate: -148, glow: '#f97316' },
    { left: '54%', top: '62%', size: 34, rotate: -22, glow: '#a855f7' },
  ],
  logistics: [
    { left: '28%', top: '42%', size: 42, rotate: -18, glow: '#facc15' },
    { left: '44%', top: '20%', size: 32, rotate: 16, glow: '#34d399' },
    { left: '56%', top: '58%', size: 36, rotate: -8, glow: '#4ade80' },
    { left: '72%', top: '34%', size: 40, rotate: -168, glow: '#38bdf8' },
    { left: '18%', top: '64%', size: 30, rotate: 12, glow: '#22d3ee' },
    { left: '84%', top: '62%', size: 30, rotate: -155, glow: '#fbbf24' },
  ],
  siege: [
    { left: '12%', top: '24%', size: 44, rotate: 22, glow: '#f97316' },
    { left: '24%', top: '58%', size: 46, rotate: 10, glow: '#ef4444' },
    { left: '38%', top: '34%', size: 38, rotate: 18, glow: '#fbbf24' },
    { left: '52%', top: '60%', size: 36, rotate: -12, glow: '#c084fc' },
    { left: '66%', top: '22%', size: 34, rotate: -165, glow: '#38bdf8' },
    { left: '10%', top: '68%', size: 32, rotate: 26, glow: '#fb7185' },
  ],
};

const ModeCardVignette: React.FC<{ mode: SPAGameMode }> = ({ mode }) => {
  const scene =
    mode.showcaseScene === 'logistics' || mode.showcaseScene === 'siege'
      ? mode.showcaseScene
      : 'battle';
  const slots = SCENE_SLOTS[scene];
  const fallbackUnits =
    scene === 'logistics'
      ? ['mining_barge', 'command_escort', 'aegis_repair', 'viper_interceptor']
      : scene === 'siege'
        ? ['torpedo_bomber', 'lancer_corvette', 'assault_gunship', 'viper_interceptor']
        : ['viper_interceptor', 'assault_gunship', 'lancer_corvette', 'cryo_frigate', 'battalion_command_ship'];
  const sprites = (mode.showcaseUnits?.length ? mode.showcaseUnits : fallbackUnits).slice(0, 6);
  const accent = mode.accentColor || '#00e5ff';

  return (
    <div
      className="relative h-32 w-full overflow-hidden border-b border-[var(--spa-border-dim)] bg-[#040812]"
      style={{
        backgroundImage: `radial-gradient(circle at 20% 25%, ${accent}22 0%, transparent 55%), radial-gradient(circle at 82% 72%, rgba(249,115,22,0.16) 0%, transparent 55%), linear-gradient(rgba(148,163,184,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.06) 1px, transparent 1px)`,
        backgroundSize: '100% 100%, 100% 100%, 24px 24px, 24px 24px',
      }}
    >
      {/* Tactical SVG vectors (beams, tracers, resource node / base silhouette) */}
      <svg
        viewBox="0 0 360 128"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        {scene === 'battle' && (
          <>
            <line x1="80" y1="48" x2="235" y2="54" stroke="#38bdf8" strokeWidth="2" strokeDasharray="10 6" opacity="0.85" />
            <line x1="115" y1="84" x2="275" y2="76" stroke="#22d3ee" strokeWidth="1.6" strokeDasharray="8 8" opacity="0.7" />
            <line x1="242" y1="46" x2="128" y2="58" stroke="#fb7185" strokeWidth="2" strokeDasharray="12 6" opacity="0.8" />
            <circle cx="192" cy="56" r="14" fill="#38bdf8" fillOpacity="0.14" stroke="#7dd3fc" strokeWidth="0.9" strokeOpacity="0.45" />
          </>
        )}
        {scene === 'logistics' && (
          <>
            {/* Resource asteroid node on left */}
            <polygon points="34,54 52,44 66,56 60,76 40,78 28,66" fill="#1e293b" stroke="#facc15" strokeWidth="1.8" />
            {/* Mining beam */}
            <line x1="58" y1="62" x2="112" y2="66" stroke="#facc15" strokeWidth="3" opacity="0.65" />
            <line x1="58" y1="62" x2="112" y2="66" stroke="#fef9c3" strokeWidth="1" opacity="0.95" />
            {/* Delivery lane dashed arc to Base */}
            <path d="M 122 68 Q 205 92 292 60" fill="none" stroke="#22c55e" strokeWidth="1.5" strokeDasharray="5 5" opacity="0.65" />
            {/* Repair beam */}
            <line x1="205" y1="86" x2="256" y2="56" stroke="#4ade80" strokeWidth="2.2" strokeDasharray="4 3" opacity="0.8" />
            {/* Base silhouette on right */}
            <polygon points="310,36 336,48 336,78 310,90 284,78 284,48" fill="#0f172a" stroke={accent} strokeWidth="2" />
            <circle cx="310" cy="63" r="10" fill={accent} fillOpacity="0.28" />
          </>
        )}
        {scene === 'siege' && (
          <>
            {/* Heavy torpedo / railgun salvo */}
            <line x1="78" y1="46" x2="278" y2="62" stroke="#f97316" strokeWidth="2.5" strokeDasharray="14 6" opacity="0.9" />
            <line x1="112" y1="86" x2="274" y2="70" stroke="#ef4444" strokeWidth="2" strokeDasharray="10 6" opacity="0.85" />
            <line x1="154" y1="54" x2="282" y2="54" stroke="#fbbf24" strokeWidth="1.5" opacity="0.7" />
            {/* Base under siege */}
            <polygon points="306,30 338,46 338,82 306,98 274,82 274,46" fill="#1e1b2e" stroke="#fb7185" strokeWidth="2" />
            <circle cx="278" cy="64" r="16" fill="#f97316" fillOpacity="0.22" />
          </>
        )}
      </svg>

      {/* Staged 3D vector cargo boxes for logistics & siege scenes */}
      {(scene === 'logistics' || scene === 'siege') && (
        <>
          <img
            src="/assets/cargo_box.svg"
            alt=""
            draggable={false}
            className="pointer-events-none absolute size-6 drop-shadow-[0_0_8px_rgba(34,197,94,0.8)]"
            style={{
              left: scene === 'logistics' ? '48%' : '68%',
              top: scene === 'logistics' ? '42%' : '64%',
            }}
          />
          {scene === 'siege' && (
            <img
              src="/assets/cargo_box.svg"
              alt=""
              draggable={false}
              className="pointer-events-none absolute size-5 drop-shadow-[0_0_8px_rgba(34,197,94,0.8)]"
              style={{ left: '62%', top: '76%' }}
            />
          )}
        </>
      )}

      {/* Real unit class sprites staged across the scene */}
      {sprites.map((unitClass, idx) => {
        const slot = slots[idx];
        const url = getUnitSpriteUrl(unitClass);
        if (!slot || !url) return null;
        return (
          <img
            key={`${unitClass}-${idx}`}
            src={url}
            alt={unitClass}
            draggable={false}
            className="pointer-events-none absolute object-contain"
            style={{
              left: slot.left,
              top: slot.top,
              width: slot.size,
              height: slot.size,
              transform: `rotate(${slot.rotate}deg)`,
              filter: `drop-shadow(0 0 8px ${slot.glow}aa)`,
            }}
          />
        );
      })}

      {/* Scene label tag */}
      <span className="pointer-events-none absolute bottom-1.5 left-2 px-1.5 py-0.5 bg-black/75 border border-white/15 font-mono text-[8px] font-bold uppercase tracking-widest text-slate-300">
        {scene} vignette
      </span>
    </div>
  );
};

export interface ArenaModePickerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gameModes: SPAGameMode[];
  activeModeKey: string;
  ruleset: SPARuleset;
  selectedMap: MapDefinition | null;
  arenaMaps: MapDefinition[];
  onSelectMode: (modeKey: string) => void;
}

export const ArenaModePickerModal: React.FC<ArenaModePickerModalProps> = ({
  open,
  onOpenChange,
  gameModes,
  activeModeKey,
  ruleset,
  selectedMap,
  arenaMaps,
  onSelectMode,
}) => {
  const enabledModes = useMemo(
    () => gameModes.filter((m) => m.isEnabled !== false),
    [gameModes]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-4xl max-h-[86vh] flex flex-col border-0 bg-transparent p-0 shadow-none"
      >
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="cyan"
          className="max-h-[86vh] min-h-0"
          contentClassName="flex flex-col overflow-hidden"
        >
          <DialogHeader className="shrink-0 px-5 py-3.5 bg-[rgba(8,12,22,0.94)] border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center justify-between gap-3">
              <div>
                <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)] flex items-center gap-1.5">
                  <Swords className="size-3" />
                  <span>Select Arena Match Protocol</span>
                </DialogDescription>
                <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                  Arena Game Modes ({enabledModes.length})
                </DialogTitle>
              </div>
              <ChamferButton
                type="button"
                variant="telemetry"
                size="xs"
                onClick={() => onOpenChange(false)}
              >
                Close
              </ChamferButton>
            </div>
          </DialogHeader>

          <ScrollArea className="flex-1 min-h-0 max-h-[70vh]">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 p-4">
              {enabledModes.map((mode) => {
                const isSelected = mode.modeKey === activeModeKey;
                const compat = isMapCompatibleWithGameMode(selectedMap, mode);
                const compatibleMapCount = arenaMaps.filter(
                  (m) => isMapCompatibleWithGameMode(m, mode).compatible
                ).length;

                const startRes =
                  mode.rules.startingResource > 0
                    ? mode.rules.startingResource
                    : ruleset.startingResource;
                const maxRes =
                  mode.rules.maxResourceMeter > 0
                    ? mode.rules.maxResourceMeter
                    : ruleset.maxResourceMeter;
                const unitCap =
                  mode.rules.maxActiveUnitsPerSeat > 0
                    ? mode.rules.maxActiveUnitsPerSeat
                    : ruleset.maxActiveUnitsPerSeat;
                const timeLimit = Math.max(0, mode.rules.matchTimeLimitSec ?? 0);
                const raidDmg = mode.rules.baseRaidDamagePerDrop ?? 0;
                const raidVal = mode.rules.baseRaidCargoValue ?? 0;

                const winChips: string[] = [];
                if (mode.winConditions.enableBaseDestructionVictory && mode.rules.spawnBase) {
                  winChips.push('Base Kill');
                }
                if (mode.winConditions.enableFlagshipEliminationVictory) winChips.push('Flagship Kill');
                if (mode.winConditions.enableCapitalVictory) winChips.push('Capital Goal');
                if ((mode.winConditions.killScoreVictoryTarget ?? 0) > 0) {
                  winChips.push(`${mode.winConditions.killScoreVictoryTarget} Kills`);
                }
                if (mode.winConditions.enableBankruptcyElimination) winChips.push('Bankruptcy');

                const spawnLabelMap: Record<string, string> = {
                  symmetric_random: 'Sym Rand',
                  random_safe: 'Rand Safe',
                  random_perimeter: 'Perimeter',
                  near_base: 'Near Base',
                  map_anchor: 'Anchor',
                };
                const spawnBadge =
                  spawnLabelMap[mode.rules.flagshipSpawnMode || ''] ||
                  (mode.rules.spawnBase ? 'Near Base' : 'Sym Rand');

                const modifierTags: string[] = [];
                if (mode.rules.matchFormat === 'solo_duel') {
                  modifierTags.push('Solo Duel');
                } else if (mode.rules.matchFormat === 'squad_duel') {
                  modifierTags.push('Squad Duel');
                }
                if (
                  mode.rules.matchFormat === 'full_fleet_elimination' ||
                  mode.rules.deployFullFleetOnStart
                ) {
                  modifierTags.push('Full Fleet Start');
                }
                if (mode.rules.freeDeployEnabled) {
                  modifierTags.push('Free Deploy');
                }
                if ((mode.rules.freeUnitRespawnSec ?? 0) > 0) {
                  modifierTags.push(`Respawn ${mode.rules.freeUnitRespawnSec}s`);
                  if ((mode.rules.freeRespawnMaxLives ?? 0) > 0) {
                    modifierTags.push(`${mode.rules.freeRespawnMaxLives} Lives`);
                  }
                }
                if ((mode.rules.maxTotalUnitsDeployedPerSeat ?? 0) > 0) {
                  modifierTags.push(`Cap ${mode.rules.maxTotalUnitsDeployedPerSeat} Units`);
                }
                if ((mode.rules.maxTotalSquadsDeployedPerSeat ?? 0) > 0) {
                  modifierTags.push(`Cap ${mode.rules.maxTotalSquadsDeployedPerSeat} Squads`);
                }
                if (mode.rules.allowTeams !== false && mode.rules.teamFormat !== 'ffa_only') {
                  modifierTags.push(
                    mode.rules.teamFormat === 'teams_only' ? 'Co-op / Teams' : 'FFA + Co-op'
                  );
                }
                if ((mode.rules.harvestYieldMult ?? 1) !== 1) {
                  modifierTags.push(`${mode.rules.harvestYieldMult}× Yield`);
                }
                if ((mode.rules.damageMult ?? 1) !== 1) {
                  modifierTags.push(`${mode.rules.damageMult}× Dmg`);
                }
                if ((mode.rules.flagshipHpMult ?? 1) !== 1) {
                  modifierTags.push(`${mode.rules.flagshipHpMult}× Flag HP`);
                }
                if ((mode.rules.flagshipRespawnSec ?? 0) > 0) {
                  modifierTags.push(`Flag Respawn ${mode.rules.flagshipRespawnSec}s`);
                }
                if (mode.rules.enableHarvesters === false) {
                  modifierTags.push('No Harvesters');
                }
                if ((mode.rules.startingEscortUnits?.length ?? 0) > 0) {
                  modifierTags.push(`+${mode.rules.startingEscortUnits!.length} Escorts`);
                }

                return (
                  <button
                    key={mode.modeKey}
                    type="button"
                    onClick={() => {
                      onSelectMode(mode.modeKey);
                      onOpenChange(false);
                    }}
                    className={cn(
                      'group flex flex-col text-left overflow-hidden spa-chamfer-sm spa-surface-well border transition-all cursor-pointer',
                      isSelected
                        ? 'border-[var(--spa-cyan)] ring-1 ring-[var(--spa-cyan)]/60 bg-[#081529]'
                        : 'border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)]/80 hover:bg-[#0a1324]'
                    )}
                  >
                    <ModeCardVignette mode={mode} />

                    <div className="flex flex-col gap-2.5 p-3.5 font-mono">
                      {/* Title & Badges */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-4 w-1 shrink-0"
                            style={{ backgroundColor: mode.accentColor || '#00e5ff' }}
                          />
                          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-text-primary)] truncate">
                            {mode.displayName}
                          </h3>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {isSelected && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 bg-cyan-500/20 border border-cyan-400 text-[8px] font-bold uppercase text-cyan-200">
                              <CheckCircle2 className="size-2.5" />
                              Active
                            </span>
                          )}
                          {selectedMap && (
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 px-1.5 py-0.5 border text-[8px] font-bold uppercase',
                                compat.compatible
                                  ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-300'
                                  : 'bg-rose-500/20 border-rose-400/70 text-rose-200'
                              )}
                              title={compat.reason ?? undefined}
                            >
                              {!compat.compatible && <AlertTriangle className="size-2.5" />}
                              {compat.compatible ? 'Map OK' : 'Map Mismatch'}
                            </span>
                          )}
                        </div>
                      </div>

                      {mode.description && (
                        <p className="font-sans text-xs text-slate-300 leading-snug line-clamp-2">
                          {mode.description}
                        </p>
                      )}

                      {/* Telemetry Grid */}
                      <div className="grid grid-cols-3 gap-1.5 border-y border-white/[0.08] py-2 text-[10px]">
                        <div>
                          <div className="text-[8px] uppercase text-slate-500">Start / Goal</div>
                          <div className="text-amber-300 font-bold spa-tabular">
                            ${startRes.toLocaleString()} / ${maxRes.toLocaleString()}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase text-slate-500">Seats / Cap</div>
                          <div className="text-cyan-200 font-bold spa-tabular">
                            {mode.minSeats}–{mode.maxSeats}P · {unitCap}u
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase text-slate-500">Time Limit</div>
                          <div className="text-slate-200 font-bold">
                            {formatDuration(timeLimit)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase text-slate-500">Assets</div>
                          <div className="text-slate-200 font-bold uppercase">
                            {mode.rules.spawnBase && mode.rules.spawnFlagship
                              ? 'Base + Flag'
                              : mode.rules.spawnBase
                                ? 'Base Only'
                                : mode.rules.spawnFlagship
                                  ? 'Flagship'
                                  : 'Direct Force'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase text-slate-500">Spawn</div>
                          <div className="text-amber-300 font-bold uppercase">
                            {spawnBadge}
                          </div>
                        </div>
                        <div>
                          <div className="text-[8px] uppercase text-slate-500">Maps</div>
                          <div className="text-purple-300 font-bold spa-tabular">
                            {compatibleMapCount}/{arenaMaps.length} Ready
                          </div>
                        </div>
                      </div>

                      {/* Win Conditions, Modifiers & Raid note */}
                      <div className="flex flex-wrap items-center justify-between gap-1.5">
                        <div className="flex flex-wrap gap-1">
                          {winChips.map((chip) => (
                            <span
                              key={chip}
                              className="px-1.5 py-0.5 bg-slate-900 border border-slate-700 text-[8px] font-bold uppercase text-slate-300"
                            >
                              {chip}
                            </span>
                          ))}
                          {modifierTags.slice(0, 6).map((tag) => (
                            <span
                              key={tag}
                              className="px-1.5 py-0.5 bg-cyan-950/60 border border-cyan-500/40 text-[8px] font-bold uppercase text-cyan-200"
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                        {mode.rules.spawnBase && mode.rules.baseHealthIsResource && (
                          <span className="text-[9px] text-emerald-300 font-bold spa-tabular">
                            Raid: ${raidVal} / {raidDmg} dmg
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </ScrollArea>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
