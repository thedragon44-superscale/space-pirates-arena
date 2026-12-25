// src/components/barracks/pilotLibrary/tabs/PilotCosmeticTab.tsx
import React, { useMemo } from 'react';
import { Palette, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { TelemetryWell } from '@/components/ui/tactical';
import { cn } from '@/lib/utils';
import { normalizeSPACosmeticKitExtendedFX } from '../../../../renderer/webgl2/cosmeticKitLut';
import type { PilotProfile } from '../../../../services/pilotAdminService';
import type { LoreNation, SPACosmeticKit } from '../../../../services/spaService';
import {
  CARD_BG_PRESETS,
  CARD_FRAME_PRESETS,
  CARD_OVERLAY_PRESETS,
  DEATH_FX_STYLES,
  FINISH_MODES,
  PATTERN_TYPES,
  SHIELD_PATTERNS,
  TRAIL_STYLES,
} from '../../../admin/pilotCosmeticKitStudioPresets';
import {
  RARITY_BADGE_STYLE,
  findPresetLabel,
  formatSnakeLabel,
} from '../pilotLibraryUtils';

export interface PilotCosmeticTabProps {
  selectedPilot: PilotProfile;
  selectedFaction?: LoreNation;
  activeKit: SPACosmeticKit | null;
  factionsByKey: Map<string, LoreNation>;
}

export const PilotCosmeticTab: React.FC<PilotCosmeticTabProps> = ({
  selectedPilot,
  selectedFaction,
  activeKit,
  factionsByKey,
}) => {
  const activeKitFx = useMemo(
    () => (activeKit ? normalizeSPACosmeticKitExtendedFX(activeKit.extendedFx) : null),
    [activeKit]
  );

  const cosmeticSwatches = useMemo(() => {
    if (!activeKit || !activeKitFx) return [];
    return [
      { label: 'Primary', hex: activeKit.primaryHex },
      { label: 'Secondary', hex: activeKit.secondaryHex },
      { label: 'Tertiary', hex: activeKitFx.tertiaryHex || activeKit.primaryHex },
      { label: 'Emissive', hex: activeKit.emissiveHex },
      { label: 'Trail Core', hex: activeKit.trailCoreHex },
      { label: 'Trail Outer', hex: activeKit.trailOuterHex },
      { label: 'Shield Impact', hex: activeKit.shieldImpactHex },
      { label: 'Explosion', hex: activeKit.explosionHex },
    ];
  }, [activeKit, activeKitFx]);

  return (
    <div className="flex flex-col gap-2.5 pb-2 font-mono text-xs">
      {activeKit && activeKitFx ? (
        <>
          {/* Kit Summary Header */}
          <TelemetryWell
            tone="cyan"
            chamfer="sm"
            pipColor={activeKit.primaryHex}
            contentClassName="px-3 py-2 flex flex-wrap items-center justify-between gap-2"
          >
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <Sparkles className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
              <span className="font-display text-sm font-bold uppercase text-white">
                {activeKit.displayName}
              </span>
              <Badge
                variant="outline"
                className={cn(
                  'rounded-none text-[10px] uppercase',
                  RARITY_BADGE_STYLE[activeKit.rarity] ?? RARITY_BADGE_STYLE.common
                )}
              >
                {activeKit.rarity}
              </Badge>
              <Badge
                variant="outline"
                className="rounded-none text-[10px] border-[var(--spa-border-cyan)] text-[var(--spa-cyan)] spa-tabular"
              >
                Wire #{activeKit.wireId}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-[10.5px] text-[var(--spa-text-secondary)]">
              <span>
                Team Binding:{' '}
                <strong className="text-[var(--spa-text-primary)]">
                  {activeKit.teamFactionKey
                    ? factionsByKey.get(activeKit.teamFactionKey)?.name ??
                      formatSnakeLabel(activeKit.teamFactionKey)
                    : 'Pilot Bound'}
                </strong>
              </span>
              {activeKitFx.cardSponsorTag && (
                <Badge
                  variant="outline"
                  className="rounded-none text-[9.5px] border-[var(--spa-border-amber)] text-[var(--spa-amber-hot)]"
                >
                  {activeKitFx.cardSponsorTag}
                </Badge>
              )}
            </div>
          </TelemetryWell>

          {/* 8-Color Palette Swatch Strip */}
          <TelemetryWell
            tone="default"
            chamfer="sm"
            label="Livery & FX Palette"
            unit="8 Channels"
            contentClassName="px-2.5 py-2"
          >
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-1.5">
              {cosmeticSwatches.map((sw) => (
                <div
                  key={sw.label}
                  className="border border-[var(--spa-border-dim)] bg-[rgba(10,14,24,0.9)] p-1.5 flex items-center gap-2 min-w-0"
                >
                  <span
                    className="size-5 shrink-0 border border-white/25"
                    style={{ backgroundColor: sw.hex || '#334155' }}
                  />
                  <div className="min-w-0">
                    <div className="text-[9px] uppercase text-[var(--spa-text-muted)] truncate">
                      {sw.label}
                    </div>
                    <div className="text-[10px] font-bold text-[var(--spa-text-primary)] uppercase spa-tabular truncate">
                      {sw.hex || '—'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </TelemetryWell>

          {/* Shader / FX / Collector Card Presets Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <TelemetryWell
              tone="default"
              chamfer="sm"
              compact
              label="Hull Finish"
              unit={`Wear ${Math.round(activeKit.wearAmount * 100)}%`}
            >
              <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                {findPresetLabel(FINISH_MODES, activeKit.finishMode)}
              </div>
            </TelemetryWell>

            <TelemetryWell
              tone="default"
              chamfer="sm"
              compact
              label="Hull Pattern"
              unit={`×${activeKit.patternScale.toFixed(2)}`}
            >
              <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                {findPresetLabel(PATTERN_TYPES, activeKit.patternType)}
              </div>
            </TelemetryWell>

            <TelemetryWell
              tone="cyan"
              chamfer="sm"
              compact
              label="Shield Lattice"
              unit={`F:${activeKit.shieldFresnelPower.toFixed(1)}`}
            >
              <div className="font-display text-xs font-bold uppercase text-[var(--spa-cyan)] truncate">
                {findPresetLabel(SHIELD_PATTERNS, activeKit.shieldPattern)}
              </div>
            </TelemetryWell>

            <TelemetryWell
              tone="amber"
              chamfer="sm"
              compact
              label="Thruster Trail"
              unit={`W:${activeKit.trailWidthScale.toFixed(2)}`}
            >
              <div className="font-display text-xs font-bold uppercase text-[var(--spa-amber-hot)] truncate">
                {findPresetLabel(TRAIL_STYLES, activeKit.trailStyle)}
              </div>
            </TelemetryWell>

            <TelemetryWell
              tone="danger"
              chamfer="sm"
              compact
              label="Death FX"
              unit={`Gain ${activeKit.emissiveGain.toFixed(2)}`}
            >
              <div className="font-display text-xs font-bold uppercase text-[var(--spa-danger)] truncate">
                {findPresetLabel(DEATH_FX_STYLES, activeKitFx.deathFxStyle)}
              </div>
            </TelemetryWell>

            <TelemetryWell tone="default" chamfer="sm" compact label="Card Backdrop">
              <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                {findPresetLabel(CARD_BG_PRESETS, activeKit.cardBgPreset)}
              </div>
            </TelemetryWell>

            <TelemetryWell
              tone="default"
              chamfer="sm"
              compact
              label="Card Overlay"
              unit={`Foil ${Math.round(activeKit.cardFoilIntensity * 100)}%`}
            >
              <div className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)] truncate">
                {findPresetLabel(CARD_OVERLAY_PRESETS, activeKit.cardOverlayPreset)}
              </div>
            </TelemetryWell>

            <TelemetryWell tone="magenta" chamfer="sm" compact label="Card Frame">
              <div className="font-display text-xs font-bold uppercase text-[#ff7bb6] truncate">
                {findPresetLabel(CARD_FRAME_PRESETS, activeKit.cardFramePreset)}
              </div>
            </TelemetryWell>
          </div>
        </>
      ) : (
        <TelemetryWell
          tone="default"
          chamfer="sm"
          contentClassName="p-6 flex flex-col items-center justify-center text-center gap-1.5"
        >
          <Palette className="size-5 text-[var(--spa-text-muted)]" />
          <div className="font-display text-xs font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
            Standard Faction Hull Livery
          </div>
          <p className="font-sans text-xs text-[var(--spa-text-secondary)] max-w-md">
            {selectedPilot.name} does not have a bespoke Cosmetic Kit bound and deploys with
            standard {selectedFaction?.name ?? formatSnakeLabel(selectedPilot.factionSlug)} hull
            paint, ion thrusters, and faction-locked shield geometry.
          </p>
        </TelemetryWell>
      )}
    </div>
  );
};
