import React from 'react';
import { Cpu, Crosshair, Maximize2, Package, Radar, Shield, Wind } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  DeckButton,
  DeckIconButton,
  type DeckButtonVariant,
  TacticalSelect,
} from '@/components/admin/ui';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { SPAUnitConfig } from '../../../services/spaService';
import { formatUnitClassName } from '../../../utils/unitFormatting';
import {
  NO_COMPARE_VALUE,
  type UnitDerivedMetrics,
  type UnitSelectOpt,
  type UnitSubTab,
  isStationaryBase,
} from './unitsEditorUtils';

export const SUBSYSTEM_TABS: readonly {
  id: UnitSubTab;
  label: string;
  icon: React.ReactNode;
  variant: DeckButtonVariant;
  accentBar: string;
}[] = [
  {
    id: 'identity',
    label: 'Identity & AI',
    icon: <Cpu className="size-3.5" />,
    variant: 'cyan',
    accentBar: 'bg-[var(--spa-cyan)]',
  },
  {
    id: 'vitals',
    label: 'Vitals & Armor',
    icon: <Shield className="size-3.5" />,
    variant: 'emerald',
    accentBar: 'bg-[var(--spa-emerald)]',
  },
  {
    id: 'weapons',
    label: 'Weapons & Thermal',
    icon: <Crosshair className="size-3.5" />,
    variant: 'amber',
    accentBar: 'bg-[var(--spa-amber)]',
  },
  {
    id: 'flight',
    label: 'Flight & Handling',
    icon: <Wind className="size-3.5" />,
    variant: 'cyan',
    accentBar: 'bg-sky-400',
  },
  {
    id: 'sensors',
    label: 'Sensors & Stealth',
    icon: <Radar className="size-3.5" />,
    variant: 'magenta',
    accentBar: 'bg-[var(--spa-magenta)]',
  },
  {
    id: 'logistics',
    label: 'Logistics & Bays',
    icon: <Package className="size-3.5" />,
    variant: 'emerald',
    accentBar: 'bg-teal-400',
  },
];

function renderCompareDelta(
  current: number,
  baseline: number | undefined,
  suffix = '',
  decimals = 0
) {
  if (baseline === undefined) return null;
  const diff = current - baseline;
  if (Math.abs(diff) < 0.05) {
    return (
      <span className="px-1 py-0.25 text-[9px] font-mono tabular-nums bg-white/[0.05] border border-white/10 text-slate-400">
        =0{suffix}
      </span>
    );
  }
  const positive = diff > 0;
  const formatted = decimals > 0 ? diff.toFixed(decimals) : Math.round(diff).toString();
  return (
    <span
      className={cn(
        'px-1 py-0.25 text-[9px] font-mono tabular-nums border',
        positive
          ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
          : 'bg-rose-500/15 border-rose-400/40 text-rose-300'
      )}
    >
      {positive ? `+${formatted}` : formatted}
      {suffix}
    </span>
  );
}

export interface UnitTelemetryHeaderProps {
  selectedUnit: SPAUnitConfig;
  activeDraft: SPAUnitConfig;
  activeSprite: string | null;
  activeResolvedPx: number;
  activeDirtyCount: number;
  activeMetrics: UnitDerivedMetrics;
  compareUnit: SPAUnitConfig | null;
  compareMetrics: UnitDerivedMetrics | null;
  compareOptions: readonly UnitSelectOpt[];
  activeSubTab: UnitSubTab;
  dirtyTabs: Set<UnitSubTab>;
  onOpenSizeModal: () => void;
  onCompareUnitChange: (unitClass: string) => void;
  onSelectSubTab: (tab: UnitSubTab) => void;
}

export const UnitTelemetryHeader: React.FC<UnitTelemetryHeaderProps> = ({
  selectedUnit,
  activeDraft,
  activeSprite,
  activeResolvedPx,
  activeDirtyCount,
  activeMetrics,
  compareUnit,
  compareMetrics,
  compareOptions,
  activeSubTab,
  dirtyTabs,
  onOpenSizeModal,
  onCompareUnitChange,
  onSelectSubTab,
}) => {
  const activeIsDirty = activeDirtyCount > 0;

  return (
    <header className="shrink-0 bg-[var(--spa-surface-bulkhead)] border-b border-[var(--spa-border-dim)] px-4 pt-3 pb-0">
      {/* Row 1: Identity & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="size-10 shrink-0 bg-[var(--spa-surface-well)] border border-[var(--spa-border-bright)] flex items-center justify-center">
            {activeSprite ? (
              <img
                src={activeSprite}
                alt={activeDraft.displayName}
                className="size-8 object-contain"
              />
            ) : (
              <Shield className="size-5 text-[var(--spa-text-muted)]" />
            )}
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="font-display text-base font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)] truncate">
                {activeDraft.displayName || formatUnitClassName(selectedUnit.unitClass)}
              </h2>
              <span className="px-1.5 py-0.5 rounded-none border border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)] font-mono text-[9px] font-bold text-[var(--spa-text-secondary)]">
                [{activeDraft.weightClass}W]
              </span>
              {activeDraft.isBase && (
                <span className="px-1.5 py-0.5 rounded-none bg-[var(--spa-amber)] text-[#06070a] font-mono text-[9px] font-bold uppercase">
                  [{activeDraft.unitClass === 'flagship' ? 'MOBILE FLAGSHIP' : 'CITADEL BASE'}]
                </span>
              )}
              {activeIsDirty && (
                <span className="px-1.5 py-0.5 rounded-none bg-[var(--spa-amber)] text-[#06070a] font-mono text-[9px] font-bold uppercase spa-tabular">
                  [UNSAVED: {activeDirtyCount}]
                </span>
              )}
            </div>
            <div className="font-mono text-[10px] text-[var(--spa-text-secondary)] truncate">
              {selectedUnit.unitClass} · {activeDraft.roleTag || 'Unassigned Role'}
            </div>
          </div>
        </div>

        {/* Utility Action Cluster (Save/Discard docked in WorkbenchCommitBar) */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <DeckButton size="sm" variant="cyan" onClick={onOpenSizeModal}>
            <Maximize2 className="size-3" />
            <span className="spa-tabular">Map Scale ({Math.round(activeResolvedPx)}px)</span>
          </DeckButton>

          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] font-bold uppercase text-[var(--spa-text-muted)]">
              [COMPARE]
            </span>
            <div className="w-44">
              <TacticalSelect
                compact
                searchable
                accent="magenta"
                value={compareUnit ? compareUnit.unitClass : NO_COMPARE_VALUE}
                options={compareOptions}
                onValueChange={onCompareUnitChange}
                ariaLabel="Compare against another unit"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Row 2: Live Derived KPI Strip (4-column grid) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5 mt-3">
        {/* KPI 1: Effective HP (or Bank Balance for stationary bases) */}
        <div className="px-3 py-2 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
              {isStationaryBase(activeDraft) ? 'Health Pool' : 'Effective HP (EHP)'}
            </span>
            {!isStationaryBase(activeDraft) &&
              renderCompareDelta(activeMetrics.ehp, compareMetrics?.ehp)}
          </div>
          {isStationaryBase(activeDraft) ? (
            <>
              <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-emerald)] mt-0.5">
                BANK BALANCE
              </div>
              <div className="font-mono text-[9px] text-[var(--spa-text-muted)] mt-0.5">
                Start $ / Goal $ · Set in Game Modes
              </div>
            </>
          ) : (
            <>
              <div className="font-mono text-base font-bold text-[var(--spa-text-primary)] tabular-nums leading-tight mt-0.5">
                {activeMetrics.ehp.toLocaleString()}
              </div>
              <div className="font-mono text-[9px] text-[var(--spa-text-muted)] tabular-nums mt-0.5">
                SH {Math.round(activeDraft.shieldBase)} · HL {Math.round(activeDraft.hullBase)} ·
                ARM {activeMetrics.armorPct}%
              </div>
            </>
          )}
        </div>

        {/* KPI 2: Burst / Sustained DPS */}
        <div className="px-3 py-2 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--spa-amber)]">
              Burst / Sustained DPS
            </span>
            {renderCompareDelta(activeMetrics.burstDps, compareMetrics?.burstDps)}
          </div>
          <div className="font-mono text-base font-bold text-[var(--spa-text-primary)] tabular-nums leading-tight mt-0.5">
            {activeDraft.canFire ? Math.round(activeMetrics.burstDps) : '0'}{' '}
            <span className="text-[10px] font-normal text-[var(--spa-text-muted)]">DPS</span>
          </div>
          <div className="font-mono text-[9px] text-[var(--spa-text-muted)] tabular-nums mt-0.5">
            sust {Math.round(activeMetrics.sustainedDps)} · pen {activeMetrics.shieldPenPct}%
          </div>
        </div>

        {/* KPI 3: Economy Efficiency */}
        <div className="px-3 py-2 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
              Economy Efficiency
            </span>
            {!activeDraft.isBase &&
              compareUnit &&
              !compareUnit.isBase &&
              renderCompareDelta(
                activeMetrics.ehpPerDollar,
                compareMetrics?.ehpPerDollar,
                '',
                1
              )}
          </div>
          {activeDraft.isBase ? (
            <>
              <div className="font-display text-sm font-bold uppercase tracking-wider text-[var(--spa-amber)] mt-0.5">
                {activeDraft.unitClass === 'flagship' ? 'MOBILE FLAGSHIP' : 'STATIONARY CITADEL'}
              </div>
              <div className="font-mono text-[9px] text-[var(--spa-text-muted)] mt-0.5">
                {activeDraft.unitClass === 'flagship'
                  ? 'Command vessel · Non-purchasable'
                  : 'Bank-health anchor · Non-purchasable'}
              </div>
            </>
          ) : (
            <>
              <div className="font-mono text-base font-bold text-[var(--spa-text-primary)] tabular-nums leading-tight mt-0.5">
                {activeMetrics.ehpPerDollar.toFixed(1)}{' '}
                <span className="text-[10px] font-normal text-[var(--spa-text-muted)]">EHP/$</span>
              </div>
              <div className="font-mono text-[9px] text-[var(--spa-text-muted)] tabular-nums mt-0.5">
                {activeMetrics.dpsPer100.toFixed(1)} DPS/$100 · Cost ${activeDraft.resourceCost}
              </div>
            </>
          )}
        </div>

        {/* KPI 4: Range Envelope Bar */}
        <div className="px-3 py-2 bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex flex-col justify-between">
          <div className="flex items-center justify-between gap-1">
            <span className="font-mono text-[9px] uppercase tracking-[0.12em] text-violet-300">
              Range Envelope
            </span>
            {activeMetrics.outRangesSensors && (
              <span className="px-1.5 py-0.5 rounded-none bg-[var(--spa-danger)] text-[#06070a] text-[8px] font-mono font-bold uppercase">
                [WPN &gt; SNS]
              </span>
            )}
          </div>

          {(() => {
            const maxVal = Math.max(
              1,
              activeMetrics.optimalRange,
              activeMetrics.weaponRange,
              activeMetrics.visionRange,
              activeMetrics.sensorRange
            );
            const pct = (v: number) => `${Math.min(100, Math.max(0, (v / maxVal) * 100))}%`;
            return (
              <div className="flex flex-col gap-1 mt-1">
                <div className="relative h-2.5 w-full bg-[var(--spa-surface-bulkhead)] overflow-hidden">
                  <div
                    title={`Sensor: ${Math.round(activeMetrics.sensorRange)}px`}
                    className="absolute inset-y-0 left-0 bg-violet-400/55"
                    style={{ width: pct(activeMetrics.sensorRange) }}
                  />
                  <div
                    title={`Vision: ${Math.round(activeMetrics.visionRange)}px`}
                    className="absolute inset-y-0 left-0 bg-sky-400/60"
                    style={{ width: pct(activeMetrics.visionRange) }}
                  />
                  <div
                    title={`Max Weapon: ${Math.round(activeMetrics.weaponRange)}px`}
                    className={cn(
                      'absolute top-0 h-1.5 left-0',
                      activeMetrics.outRangesSensors
                        ? 'bg-[var(--spa-danger)]'
                        : 'bg-[var(--spa-amber)]'
                    )}
                    style={{ width: pct(activeMetrics.weaponRange) }}
                  />
                  <div
                    title={`Optimal: ${Math.round(activeMetrics.optimalRange)}px`}
                    className="absolute bottom-0 h-1 left-0 bg-[var(--spa-cyan)]"
                    style={{ width: pct(activeMetrics.optimalRange) }}
                  />
                </div>
                <div className="flex items-center justify-between gap-1 font-mono text-[8px] tabular-nums">
                  <span className="text-[var(--spa-cyan)]">
                    OPT {Math.round(activeMetrics.optimalRange)}
                  </span>
                  <span
                    className={
                      activeMetrics.outRangesSensors
                        ? 'text-[var(--spa-danger)] font-bold'
                        : 'text-[var(--spa-amber)]'
                    }
                  >
                    WPN {Math.round(activeMetrics.weaponRange)}
                  </span>
                  <span className="text-sky-300">VIS {Math.round(activeMetrics.visionRange)}</span>
                  <span className="text-violet-300">
                    SNS {Math.round(activeMetrics.sensorRange)}
                  </span>
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* Row 3: 6 Unified Subsystem Tabs (Admin UI DeckIconButton + Base UI Tooltip) */}
      <nav
        aria-label="Unit subsystem categories"
        className="mt-3 -mx-4 px-4 py-1.5 border-t border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] flex items-center gap-1.5"
      >
        {SUBSYSTEM_TABS.map((tab) => {
          const active = activeSubTab === tab.id;
          const tabHasEdits = dirtyTabs.has(tab.id);
          return (
            <Tooltip key={tab.id}>
              <TooltipTrigger
                render={
                  <DeckIconButton
                    size="md"
                    variant={active ? tab.variant : 'outline'}
                    active={active}
                    ariaLabel={tab.label}
                    aria-current={active ? 'page' : undefined}
                    onClick={() => onSelectSubTab(tab.id)}
                    className="relative"
                  >
                    {tab.icon}
                    {active && (
                      <span
                        aria-hidden="true"
                        className={cn('absolute inset-x-1 bottom-0.5 h-0.5', tab.accentBar)}
                      />
                    )}
                    {tabHasEdits && (
                      <span
                        aria-hidden="true"
                        className="absolute top-1 right-1 size-1.5 bg-[var(--spa-amber)]"
                      />
                    )}
                  </DeckIconButton>
                }
              />
              <TooltipContent
                side="bottom"
                className="z-[110] rounded-none border-2 border-[var(--spa-border-bright)] bg-[var(--spa-bg-deck)] px-2 py-1 font-display text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--spa-text-primary)]"
              >
                {tab.label}
                {tabHasEdits && (
                  <span className="ml-1.5 text-[var(--spa-amber)]">· UNSAVED</span>
                )}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
    </header>
  );
};
