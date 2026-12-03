// src/components/mapBuilder/UniversalMapBuilder.tsx
import React, { useEffect, useState } from 'react';
import { fetchMaps } from '../../services/mapService';
import { MenuHeader } from '../common/MenuHeader';
import { IconOrbit } from '../common/TacticalIcons';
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
    <div className="fixed inset-0 w-screen h-screen flex flex-col bg-[#050811] text-slate-100 overflow-hidden select-none">
      {/* Unified 2-Tab Studio Header */}
      <MenuHeader
        title="Universal Map Builder"
        subtitle="Unified Authoring · Object Blueprints & Map Composer"
        accent="sky"
        icon={<IconOrbit size={18} />}
        backLabel="Command Bridge"
        onBack={onExit}
        compact
        centerSlot={
          <div className="flex items-center gap-1 glass-recessed p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('blueprints')}
              className={`px-4 py-1.5 rounded-lg font-display text-xs font-bold uppercase tracking-[0.12em] transition cursor-pointer ${
                activeTab === 'blueprints'
                  ? 'bg-gradient-to-r from-amber-400 to-orange-400 text-slate-950 shadow-[0_0_16px_rgba(251,191,36,0.28)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
              }`}
            >
              1. Object Blueprints
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('composer')}
              className={`px-4 py-1.5 rounded-lg font-display text-xs font-bold uppercase tracking-[0.12em] transition cursor-pointer ${
                activeTab === 'composer'
                  ? 'bg-gradient-to-r from-cyan-400 to-sky-400 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
              }`}
            >
              2. Map Composer ({mapCount})
            </button>
          </div>
        }
        rightSlot={
          <div className="text-[10px] font-mono text-slate-500 hidden xl:block">
            PGSQL · env_blueprints &amp; map_env_placements
          </div>
        }
      />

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
  );
};
