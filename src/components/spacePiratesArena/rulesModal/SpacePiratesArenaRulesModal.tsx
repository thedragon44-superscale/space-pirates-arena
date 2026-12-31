// src/components/spacePiratesArena/rulesModal/SpacePiratesArenaRulesModal.tsx
// Read-only, 100% PostgreSQL & Control-Registry-driven Space Pirate's Arena Field Manual.
import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, X } from 'lucide-react';
import type {
  SPAGameMode,
  SPAResource,
  SPARuleset,
  SPAUnitConfig,
} from '../../../services/spaService';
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
  TacticalSelect,
  TacticalTabBar,
  type TacticalTabItem,
} from '@/components/ui/tactical';
import { RulesOverviewTab } from './RulesOverviewTab';
import { FleetRosterTab, isUnitAllowedInMode } from './FleetRosterTab';
import { ResourceTiersTab } from './ResourceTiersTab';
import { ControlsTab } from './ControlsTab';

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

  const sortedModes = useMemo(() => {
    if (!availableModes || availableModes.length === 0) return [];
    return [...availableModes].sort(
      (a, b) => a.displayOrder - b.displayOrder || a.displayName.localeCompare(b.displayName)
    );
  }, [availableModes]);

  const modePreviewOptions = useMemo(() => {
    if (sortedModes.length === 0) return [];
    return [
      { value: '__core__', label: 'Core Ruleset (Base)', badge: 'BASE' },
      ...sortedModes.map((m) => ({
        value: m.modeKey,
        label: m.displayName,
        badge: m.isEnabled ? 'LIVE' : 'OFF',
        colorDot: m.isEnabled ? 'var(--spa-emerald)' : 'var(--spa-text-muted)',
      })),
    ];
  }, [sortedModes]);

  const effectiveMode = useMemo<SPAGameMode | null>(() => {
    if (sortedModes.length === 0) return activeMode;
    if (previewModeKey === '__core__') return null;
    return sortedModes.find((m) => m.modeKey === previewModeKey) ?? activeMode;
  }, [activeMode, sortedModes, previewModeKey]);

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
        : all.find((u) => u.unitClass === 'flagship' || u.isCommandShip) || null;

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

  const allowedFleetCount = useMemo(() => {
    const allFieldable = [...harvesters, ...combatUnits];
    return allFieldable.filter((u) => isUnitAllowedInMode(u, effectiveMode)).length;
  }, [harvesters, combatUnits, effectiveMode]);

  const rs = config?.ruleset;

  const tabItems = useMemo<readonly TacticalTabItem<RulesTabId>[]>(
    () => [
      { id: 'rules', label: 'Rules & Base', accent: 'cyan' },
      {
        id: 'fleet',
        label: 'Fleet Roster',
        badge: allowedFleetCount,
        accent: 'emerald',
      },
      {
        id: 'resources',
        label: 'Resource Tiers',
        badge:
          effectiveMode?.rules.enableHarvesters === false ? 0 : resources.length,
        accent: 'amber',
      },
      { id: 'controls', label: 'Controls', accent: 'cyan' },
    ],
    [allowedFleetCount, effectiveMode?.rules.enableHarvesters, resources.length]
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="w-[min(1024px,92vw)] sm:max-w-[min(1024px,92vw)] h-[min(740px,86vh)] flex flex-col border-0 bg-transparent p-0 shadow-none select-none"
      >
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="cyan"
          className="w-full flex-1 min-h-0 shadow-[0_24px_64px_rgba(0,0,0,0.9)]"
          contentClassName="flex flex-col overflow-hidden"
        >
          {/* Header */}
          <DialogHeader className="shrink-0 px-6 py-4 bg-[rgba(8,12,22,0.94)] border-b border-[var(--spa-border-dim)] flex-row items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="size-9 spa-surface-well spa-chamfer-sm text-[var(--spa-cyan)] flex items-center justify-center shrink-0">
                <BookOpen className="size-4" />
              </div>
              <div className="min-w-0">
                <DialogDescription className="text-[10px] font-mono font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
                  Arena Field Manual · Live PostgreSQL Rules
                  {effectiveMode ? ` · ${effectiveMode.displayName}` : rs ? ` · ${rs.name}` : ''}
                </DialogDescription>
                <DialogTitle className="font-display text-lg sm:text-xl font-normal uppercase tracking-[0.05em] text-[var(--spa-text-primary)] leading-tight truncate">
                  Space Pirate&apos;s Arena — Rules, Economy &amp; Roster
                </DialogTitle>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Field Manual"
              className="shrink-0 size-7 spa-icon-bezel-btn spa-icon-bezel-hover-danger text-[var(--spa-text-secondary)] hover:text-[#ff9bb0] cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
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
                      compact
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
                  {activeTab === 'rules' && (
                    <RulesOverviewTab
                      effectiveMode={effectiveMode}
                      availableModes={sortedModes}
                      onSelectPreviewMode={setPreviewModeKey}
                      ruleset={rs}
                      units={config.units}
                      cornerBase={cornerBase}
                      flagshipUnit={flagshipUnit}
                    />
                  )}
                  {activeTab === 'fleet' && (
                    <FleetRosterTab
                      harvesters={harvesters}
                      combatUnits={combatUnits}
                      effectiveMode={effectiveMode}
                      ruleset={rs}
                    />
                  )}
                  {activeTab === 'resources' && (
                    <ResourceTiersTab
                      resources={resources}
                      units={config.units}
                      ruleset={rs}
                      effectiveMode={effectiveMode}
                    />
                  )}
                  {activeTab === 'controls' && (
                    <ControlsTab effectiveMode={effectiveMode} />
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
