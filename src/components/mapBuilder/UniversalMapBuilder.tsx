// src/components/mapBuilder/UniversalMapBuilder.tsx
import React, { useEffect, useState } from 'react';
import { AlertTriangle, Orbit } from 'lucide-react';
import { useShellStore, useSubmodeTag } from '../../config/shellStore';
import { fetchMaps } from '../../services/mapService';
import { isHouseAdminRole, type PlayerSession } from '../../services/walletService';
import { Badge } from '@/components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ChamferButton } from '@/components/ui/tactical';
import { BlueprintStudioView } from './blueprints/BlueprintStudioView';
import { MapComposerView } from './composer/MapComposerView';

export type MapBuilderTab = 'blueprints' | 'composer';

export interface UniversalMapBuilderProps {
  player: PlayerSession;
  initialTab?: MapBuilderTab;
  onExit: () => void;
  onMapsChanged?: () => void;
}

export const UniversalMapBuilder: React.FC<UniversalMapBuilderProps> = ({
  player,
  initialTab = 'composer',
  onExit,
  onMapsChanged,
}) => {
  const isAdmin = isHouseAdminRole(player.role);
  const [activeTab, setActiveTab] = useState<MapBuilderTab>(initialTab);
  const [mapCount, setMapCount] = useState<number>(0);
  const [blueprintRevision, setBlueprintRevision] = useState<number>(0);
  const [pendingTabSwitch, setPendingTabSwitch] = useState<{
    nextTab: MapBuilderTab;
    warning: string;
  } | null>(null);

  const handleTabChange = (nextTab: MapBuilderTab) => {
    if (nextTab === activeTab) return;
    const guardId = activeTab === 'blueprints' ? 'blueprint-studio' : 'map-composer';
    const warning = useShellStore.getState().navigationGuards[guardId]?.()?.trim();
    if (warning) {
      setPendingTabSwitch({ nextTab, warning });
      return;
    }
    setActiveTab(nextTab);
  };

  useSubmodeTag(activeTab === 'blueprints' ? 'Blueprints' : 'Composer');

  useEffect(() => {
    let mounted = true;
    fetchMaps('arena', false, false, isAdmin)
      .then((list) => {
        if (mounted && Array.isArray(list)) {
          setMapCount(list.length);
        }
      })
      .catch(() => {
        // Non-fatal; MapComposerView will fetch and report errors if needed
      });
    return () => {
      mounted = false;
    };
  }, [isAdmin]);

  return (
    <TooltipProvider>
      <div className="relative h-full w-full flex flex-col bg-[var(--spa-bg-void)] text-[var(--spa-text-primary)] overflow-hidden select-none">
        {/* Compact 2-Tab Studio Switcher Bar */}
        <div className="relative z-20 h-10 shrink-0 px-4 bg-[var(--spa-bg-surface)] border-b border-[var(--spa-border-subtle)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Orbit className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
            <span className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)] hidden md:inline truncate">
              Universal Map Builder
            </span>
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(val) => handleTabChange(val as MapBuilderTab)}
          >
            <TabsList className="h-8 rounded-none bg-[var(--spa-bg-well)] border border-[var(--spa-border-subtle)] p-0.5 gap-0.5">
              <TabsTrigger
                value="blueprints"
                className="rounded-none px-3.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-active:bg-[var(--spa-amber)] data-active:text-slate-950 transition-colors duration-75 ease-linear cursor-pointer"
              >
                1. Object Blueprints
              </TabsTrigger>
              <TabsTrigger
                value="composer"
                className="rounded-none px-3.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-active:bg-[var(--spa-cyan)] data-active:text-slate-950 transition-colors duration-75 ease-linear cursor-pointer gap-1.5"
              >
                <span>2. Map Composer</span>
                <Badge
                  variant="outline"
                  className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono bg-black/25 border-current/30 text-inherit tabular-nums"
                >
                  {mapCount}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--spa-text-muted)] hidden xl:block shrink-0">
            PGSQL · env_blueprints &amp; map_env_placements
          </div>
        </div>

        {/* TAB 1: OBJECT BLUEPRINTS (Canvas-First Celestial Blueprint Studio) */}
        {activeTab === 'blueprints' ? (
          <BlueprintStudioView
            embedded
            player={player}
            onBack={onExit}
            onBlueprintsChanged={() => setBlueprintRevision((r) => r + 1)}
          />
        ) : (
          /* TAB 2: MAP COMPOSER (Canvas-First Sector Map Studio) */
          <MapComposerView
            player={player}
            blueprintRevision={blueprintRevision}
            onMapsChanged={onMapsChanged}
            onMapCountChange={setMapCount}
          />
        )}
      </div>

      <Dialog
        open={Boolean(pendingTabSwitch)}
        onOpenChange={(open) => {
          if (!open) setPendingTabSwitch(null);
        }}
      >
        <DialogContent className="sm:max-w-md border-[var(--spa-border-amber)]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[var(--spa-amber-hot)] font-display uppercase tracking-wider text-sm">
              <AlertTriangle className="size-4 shrink-0" />
              <span>Unsaved Studio Changes</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--spa-text-secondary)] pt-1">
              {pendingTabSwitch?.warning}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="sm"
              onClick={() => setPendingTabSwitch(null)}
            >
              Stay &amp; Keep Editing
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="danger"
              size="sm"
              onClick={() => {
                const target = pendingTabSwitch?.nextTab;
                setPendingTabSwitch(null);
                if (target) setActiveTab(target);
              }}
            >
              Discard &amp; Switch Tab
            </ChamferButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
};
