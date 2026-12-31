// src/components/admin/panels/UnifiedMediaLibraryWindow.tsx
// Shell-mounted draggable FloatingWindow host for the unified SPAMediaLibraryPanel workbench.
// Summoned globally from DeckOpsSwitcher or any Admin Console editor via useMediaLibraryStore.
import React, { useState } from 'react';
import {
  Image as ImageIcon,
  Maximize2,
  Mic,
  Minimize2,
  Music,
  UserSquare2,
  Volume2,
} from 'lucide-react';
import type { NarrativeAssetCategory } from '@/services/campaignAdminService';
import { useAdminAudioStore } from '@/stores/useAdminAudioStore';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { TooltipProvider } from '@/components/ui/tooltip';
import { FloatingWindow } from '@/components/common/FloatingWindow';
import { SPAMediaLibraryPanel } from './SPAMediaLibraryPanel';

export interface UnifiedMediaLibraryWindowProps {
  boundsRef: React.RefObject<HTMLElement | null>;
  canDelete?: boolean;
  canManageSfxBindings?: boolean;
}

const CATEGORY_TABS: ReadonlyArray<{
  id: NarrativeAssetCategory;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'music', label: 'Music (BGM)', icon: <Music className="size-3.5" /> },
  { id: 'sfx', label: 'Sound Effects', icon: <Volume2 className="size-3.5" /> },
  { id: 'voice', label: 'Voice Clips', icon: <Mic className="size-3.5" /> },
  { id: 'portrait', label: 'Portraits', icon: <UserSquare2 className="size-3.5" /> },
  { id: 'backdrop', label: 'Backdrops', icon: <ImageIcon className="size-3.5" /> },
];

export const UnifiedMediaLibraryWindow: React.FC<UnifiedMediaLibraryWindowProps> = ({
  boundsRef,
  canDelete = true,
  canManageSfxBindings = true,
}) => {
  const isOpen = useMediaLibraryStore((s) => s.isOpen);
  const category = useMediaLibraryStore((s) => s.category);
  const lockCategory = useMediaLibraryStore((s) => s.lockCategory);
  const mode = useMediaLibraryStore((s) => s.mode);
  const title = useMediaLibraryStore((s) => s.title);
  const currentValue = useMediaLibraryStore((s) => s.currentValue);
  const defaultTags = useMediaLibraryStore((s) => s.defaultTags);
  const initialFile = useMediaLibraryStore((s) => s.initialFile);
  const initialFiles = useMediaLibraryStore((s) => s.initialFiles);
  const onSelect = useMediaLibraryStore((s) => s.onSelect);
  const onUploaded = useMediaLibraryStore((s) => s.onUploaded);
  const autoSelectOnUpload = useMediaLibraryStore((s) => s.autoSelectOnUpload);
  const close = useMediaLibraryStore((s) => s.close);
  const setCategory = useMediaLibraryStore((s) => s.setCategory);
  const setMode = useMediaLibraryStore((s) => s.setMode);
  const clearInitialMedia = useMediaLibraryStore((s) => s.clearInitialMedia);

  const [expanded, setExpanded] = useState<boolean>(false);

  if (!isOpen) return null;

  const handleClose = () => {
    useAdminAudioStore.getState().stop();
    close();
  };

  return (
    <TooltipProvider delay={150}>
      <FloatingWindow
        title={title || 'Media Library & Uploader'}
        subtitle={
          onSelect
            ? 'Browse, Pre-Save Snip & Upload, or Select an Asset'
            : 'Unified MinIO Asset Library · Pre-Save Alpha Cutout & Opus Audio'
        }
        badge={
          <Button
            type="button"
            variant="outline"
            size="icon-xs"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? 'Standard media window' : 'Expand media window'}
            title={expanded ? 'Standard size' : 'Expand size'}
            className="h-5 w-5 bg-white/[0.04] hover:bg-white/[0.12] border-white/15 text-slate-300 hover:text-white cursor-pointer shrink-0"
          >
            {expanded ? <Minimize2 className="size-2.5" /> : <Maximize2 className="size-2.5" />}
          </Button>
        }
        accentColor="#22d3ee"
        isOpen={isOpen}
        onClose={handleClose}
        defaultAnchor="top-right"
        defaultOffset={{ x: 24, y: 56 }}
        boundsRef={boundsRef}
        zIndex={70}
        widthClass={
          expanded
            ? 'w-[1280px] max-w-[calc(100vw-24px)]'
            : 'w-[1020px] max-w-[calc(100vw-32px)]'
        }
        maxHeightClass="max-h-[calc(100vh-76px)]"
      >
        <div className="flex flex-col h-[min(740px,calc(100vh-148px))] min-h-[420px] overflow-hidden bg-[var(--spa-surface-deck)]">
          {/* 5-Category Tab Bar (hidden when lockCategory === true) */}
          {!lockCategory && (
            <div className="shrink-0 px-4 py-2 bg-[var(--spa-bg-obsidian)] border-b-2 border-[var(--spa-border-dim)] flex flex-wrap items-center gap-1.5">
              {CATEGORY_TABS.map((tab) => {
                const active = tab.id === category;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      if (tab.id !== category) {
                        useAdminAudioStore.getState().stop();
                        setCategory(tab.id);
                      }
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 h-7 px-2.5 rounded-none border-2 font-mono text-[10px] font-bold uppercase tracking-[0.08em] spa-snap cursor-pointer',
                      active
                        ? 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#06070a]'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-cyan)] hover:text-[var(--spa-cyan)]'
                    )}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <SPAMediaLibraryPanel
              category={category}
              mode={mode}
              currentValue={currentValue}
              defaultTags={defaultTags}
              initialFile={initialFile}
              initialFiles={initialFiles}
              autoSelectOnUpload={autoSelectOnUpload}
              canDelete={canDelete}
              canManageSfxBindings={canManageSfxBindings}
              onModeChange={setMode}
              onUploaded={onUploaded}
              onConsumedInitialMedia={clearInitialMedia}
              onSelect={
                onSelect
                  ? (asset) => {
                      useAdminAudioStore.getState().stop();
                      onSelect(asset);
                      close();
                    }
                  : undefined
              }
            />
          </div>
        </div>
      </FloatingWindow>
    </TooltipProvider>
  );
};
