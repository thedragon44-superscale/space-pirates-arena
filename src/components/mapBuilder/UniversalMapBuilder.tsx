// src/components/mapBuilder/UniversalMapBuilder.tsx
import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Orbit } from 'lucide-react';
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
import { ChamferButton, SecondaryWorkbenchBar } from '@/components/ui/tactical';
import { BlueprintStudioView } from './blueprints/BlueprintStudioView';
import { MapComposerView } from './composer/MapComposerView';

export type MapBuilderTab = 'blueprints' | 'composer';

export interface UniversalMapBuilderProps {
  player: PlayerSession;
  initialTab?: MapBuilderTab;
  onExit?: () => void;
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
  const [pendingNavigation, setPendingNavigation] = useState<
    | { kind: 'tab'; nextTab: MapBuilderTab; warning: string }
    | { kind: 'exit'; warning: string }
    | null
  >(null);

  useEffect(() => {
    setActiveTab(initialTab);
    setPendingNavigation(null);
  }, [initialTab]);

  const handleTabChange = (nextTab: MapBuilderTab) => {
    if (nextTab === activeTab) return;
    const guardId = activeTab === 'blueprints' ? 'blueprint-studio' : 'map-composer';
    const warning = useShellStore.getState().navigationGuards[guardId]?.()?.trim();
    if (warning) {
      setPendingNavigation({ kind: 'tab', nextTab, warning });
      return;
    }
    setActiveTab(nextTab);
  };

  const handleExit = () => {
    if (!onExit) return;
    const guardId = activeTab === 'blueprints' ? 'blueprint-studio' : 'map-composer';
    const warning = useShellStore.getState().navigationGuards[guardId]?.()?.trim();
    if (warning) {
      setPendingNavigation({ kind: 'exit', warning });
      return;
    }
    onExit();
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
      <div className="relative h-full w-full flex flex-col bg-[var(--spa-bg-obsidian)] text-[var(--spa-text-primary)] overflow-hidden select-none">
        {/* Standardized h-10 SecondaryWorkbenchBar */}
        <SecondaryWorkbenchBar
          accent="cyan"
          left={
            <>
              {onExit && (
                <ChamferButton type="button" variant="ghost" size="xs" onClick={handleExit}>
                  <ArrowLeft className="size-3.5" />
                  <span>Exit</span>
                </ChamferButton>
              )}
              <Orbit className="size-3.5 text-[var(--spa-cyan)] shrink-0" />
              <span className="font-display text-xs font-bold uppercase tracking-[0.14em] text-[var(--spa-text-primary)] hidden md:inline truncate">
                Universal Map Builder
              </span>
            </>
          }
          center={
            <Tabs
              value={activeTab}
              onValueChange={(val) => handleTabChange(val as MapBuilderTab)}
            >
              <TabsList className="h-8 spa-chamfer-sm bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] p-0.5 gap-0.5">
                <TabsTrigger
                  value="blueprints"
                  className="spa-chamfer-sm px-3.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-active:bg-[var(--spa-amber)] data-active:text-slate-950 spa-snap cursor-pointer"
                >
                  1. Object Blueprints
                </TabsTrigger>
                <TabsTrigger
                  value="composer"
                  className="spa-chamfer-sm px-3.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-text-muted)] hover:text-[var(--spa-text-primary)] data-active:bg-[var(--spa-cyan)] data-active:text-slate-950 spa-snap cursor-pointer gap-1.5"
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
          }
          right={
            <div className="text-[10px] font-mono uppercase tracking-[0.1em] text-[var(--spa-text-muted)] hidden xl:block shrink-0">
              PGSQL · env_blueprints &amp; map_env_placements
            </div>
          }
        />

        {/* TAB 1: OBJECT BLUEPRINTS (Canvas-First Celestial Blueprint Studio) */}
        {activeTab === 'blueprints' ? (
          <BlueprintStudioView
            embedded
            player={player}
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
        open={Boolean(pendingNavigation)}
        onOpenChange={(open) => {
          if (!open) setPendingNavigation(null);
        }}
      >
        <DialogContent className="sm:max-w-md border-[var(--spa-border-amber)]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[var(--spa-amber-hot)] font-display uppercase tracking-wider text-sm">
              <AlertTriangle className="size-4 shrink-0" />
              <span>Unsaved Studio Changes</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--spa-text-secondary)] pt-1">
              {pendingNavigation?.warning}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <ChamferButton
              type="button"
              variant="telemetry"
              size="sm"
              onClick={() => setPendingNavigation(null)}
            >
              Stay &amp; Keep Editing
            </ChamferButton>
            <ChamferButton
              type="button"
              variant="danger"
              size="sm"
              onClick={() => {
                const pending = pendingNavigation;
                setPendingNavigation(null);
                if (pending?.kind === 'tab') {
                  setActiveTab(pending.nextTab);
                } else if (pending?.kind === 'exit') {
                  onExit?.();
                }
              }}
            >
              {pendingNavigation?.kind === 'exit' ? 'Discard & Exit' : 'Discard & Switch Tab'}
            </ChamferButton>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
};
