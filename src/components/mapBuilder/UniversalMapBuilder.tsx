// src/components/mapBuilder/UniversalMapBuilder.tsx
import React, { useEffect, useState } from 'react';
import { Orbit } from 'lucide-react';
import { useSubmodeTag } from '../../config/shellStore';
import { fetchMaps } from '../../services/mapService';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { TooltipProvider } from '@/components/ui/tooltip';
import { BlueprintStudioView } from './blueprints/BlueprintStudioView';
import { MapComposerView } from './composer/MapComposerView';

export type MapBuilderTab = 'blueprints' | 'composer';

export interface UniversalMapBuilderProps {
  initialTab?: MapBuilderTab;
  onExit: () => void;
  onMapsChanged?: () => void;
}

export const UniversalMapBuilder: React.FC<UniversalMapBuilderProps> = ({
  initialTab = 'composer',
  onExit,
  onMapsChanged,
}) => {
  const [activeTab, setActiveTab] = useState<MapBuilderTab>(initialTab);
  const [mapCount, setMapCount] = useState<number>(0);
  const [blueprintRevision, setBlueprintRevision] = useState<number>(0);

  useSubmodeTag(activeTab === 'blueprints' ? 'Blueprints' : 'Composer');

  useEffect(() => {
    let mounted = true;
    fetchMaps('arena')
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
  }, []);

  return (
    <TooltipProvider>
      <div className="relative h-full w-full flex flex-col bg-[#050811] text-slate-100 overflow-hidden select-none">
        {/* Compact 2-Tab Studio Switcher Bar */}
        <div className="relative z-20 h-10 shrink-0 px-4 bg-[#070b15]/94 border-b border-white/[0.09] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Orbit className="size-3.5 text-sky-300 shrink-0" />
            <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-slate-200 hidden md:inline truncate">
              Universal Map Builder
            </span>
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(val) => setActiveTab(val as MapBuilderTab)}
          >
            <TabsList className="h-8 bg-[#040814]/95 border border-white/12 p-0.5 gap-0.5">
              <TabsTrigger
                value="blueprints"
                className="px-3.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-slate-400 data-active:bg-amber-400 data-active:text-slate-950 cursor-pointer"
              >
                1. Object Blueprints
              </TabsTrigger>
              <TabsTrigger
                value="composer"
                className="px-3.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-slate-400 data-active:bg-cyan-400 data-active:text-slate-950 cursor-pointer gap-1.5"
              >
                <span>2. Map Composer</span>
                <Badge
                  variant="outline"
                  className="h-4 px-1.5 py-0 text-[9px] font-mono bg-black/25 border-current/25 text-inherit tabular-nums"
                >
                  {mapCount}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="text-[10px] font-mono text-slate-500 hidden xl:block shrink-0">
            PGSQL · env_blueprints &amp; map_env_placements
          </div>
        </div>

        {/* TAB 1: OBJECT BLUEPRINTS (Canvas-First Celestial Blueprint Studio) */}
        {activeTab === 'blueprints' ? (
          <BlueprintStudioView
            embedded
            onBack={onExit}
            onBlueprintsChanged={() => setBlueprintRevision((r) => r + 1)}
          />
        ) : (
          /* TAB 2: MAP COMPOSER (Canvas-First Sector Map Studio) */
          <MapComposerView
            blueprintRevision={blueprintRevision}
            onMapsChanged={onMapsChanged}
            onMapCountChange={setMapCount}
          />
        )}
      </div>
    </TooltipProvider>
  );
};
