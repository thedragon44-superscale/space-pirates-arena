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
import { TooltipProvider } from '@/components/ui/tooltip';
import { TacticalTabBar, type TacticalTabItem } from '@/components/ui/tactical';
import { FloatingWindow } from '@/components/common/FloatingWindow';
import { SPAMediaLibraryPanel } from './SPAMediaLibraryPanel';

export interface UnifiedMediaLibraryWindowProps {
  boundsRef: React.RefObject<HTMLElement | null>;
  canDelete?: boolean;
  canManageSfxBindings?: boolean;
}

const CATEGORY_TABS: ReadonlyArray<TacticalTabItem<NarrativeAssetCategory>> = [
  { id: 'music', label: 'Music (BGM)', icon: <Music className="size-3.5" />, accent: 'cyan' },
  { id: 'sfx', label: 'Sound Effects', icon: <Volume2 className="size-3.5" />, accent: 'cyan' },
  { id: 'voice', label: 'Voice Clips', icon: <Mic className="size-3.5" />, accent: 'cyan' },
  { id: 'portrait', label: 'Portraits', icon: <UserSquare2 className="size-3.5" />, accent: 'cyan' },
  { id: 'backdrop', label: 'Backdrops', icon: <ImageIcon className="size-3.5" />, accent: 'cyan' },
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
          <button
            type="button"
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? 'Standard media window' : 'Expand media window'}
            title={expanded ? 'Standard size' : 'Expand size'}
            className="size-6 spa-icon-bezel-btn border-0 outline-none text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] cursor-pointer shrink-0"
          >
            {expanded ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
          </button>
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
        <div className="flex flex-col h-[min(740px,calc(100vh-148px))] min-h-[420px] overflow-hidden bg-[var(--spa-bg-obsidian)]">
          {/* Skinned 5-Category Tab Bar (tab_item.webp — hidden when lockCategory === true) */}
          {!lockCategory && (
            <div className="shrink-0 px-4 pt-2.5 pb-2 border-b border-white/[0.08]">
              <TacticalTabBar
                items={CATEGORY_TABS}
                value={category}
                onChange={(next) => {
                  if (next !== category) {
                    useAdminAudioStore.getState().stop();
                    setCategory(next);
                  }
                }}
                size="sm"
              />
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
