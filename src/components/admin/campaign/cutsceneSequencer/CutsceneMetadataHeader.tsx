// src/components/admin/campaign/cutsceneSequencer/CutsceneMetadataHeader.tsx
// Zone 1 compact metadata bar: rail toggle, title/slug, backdrop/music pickers,
// floating Beat Studio & Dialogue Writer toggles, script paste, preview, and delete actions.
import React from 'react';
import {
  ClipboardPaste,
  Image as ImageIcon,
  Layers,
  MessageSquareText,
  Music,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { Cutscene } from '../../../../services/campaignService';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import { DeckButton, DeckIconButton } from '../../ui';

export interface CutsceneMetadataHeaderProps {
  draft: Cutscene;
  cutscenesRailOpen: boolean;
  onToggleRail: () => void;
  onUpdateDraft: (updater: (prev: Cutscene) => Cutscene) => void;
  onMediaRefresh?: () => void;
  onOpenPasteScript: () => void;
  beatStudioOpen: boolean;
  onToggleBeatStudio: () => void;
  writerOpen: boolean;
  onToggleWriter: () => void;
  isPlayingPreview: boolean;
  onTogglePreview: () => void;
  busy: boolean;
  onRequestDelete: () => void;
}

export const CutsceneMetadataHeader: React.FC<CutsceneMetadataHeaderProps> = ({
  draft,
  cutscenesRailOpen,
  onToggleRail,
  onUpdateDraft,
  onMediaRefresh,
  onOpenPasteScript,
  beatStudioOpen,
  onToggleBeatStudio,
  writerOpen,
  onToggleWriter,
  isPlayingPreview,
  onTogglePreview,
  busy,
  onRequestDelete,
}) => {
  const hasBackdrop = Boolean(
    draft.defaultBackdropPath && draft.defaultBackdropPath !== 'blank'
  );

  return (
    <header className="shrink-0 px-3 py-2 bg-[var(--spa-surface-bulkhead)] border-b-2 border-[var(--spa-border-dim)] flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
        <DeckIconButton
          type="button"
          size="sm"
          variant="secondary"
          ariaLabel={cutscenesRailOpen ? 'Hide cutscenes list' : 'Show cutscenes list'}
          title={cutscenesRailOpen ? 'Hide cutscenes list' : 'Show cutscenes list'}
          onClick={onToggleRail}
        >
          {cutscenesRailOpen ? (
            <PanelLeftClose className="size-3.5" />
          ) : (
            <PanelLeftOpen className="size-3.5" />
          )}
        </DeckIconButton>

        <input
          type="text"
          value={draft.title}
          onChange={(e) => onUpdateDraft((p) => ({ ...p, title: e.target.value }))}
          placeholder="Cutscene Title"
          aria-label="Cutscene Title"
          className="spa-input-deck h-7 w-44 sm:w-52 px-2 text-xs font-semibold"
        />

        <input
          type="text"
          value={draft.slug}
          onChange={(e) => onUpdateDraft((p) => ({ ...p, slug: e.target.value }))}
          placeholder="cutscene_slug"
          aria-label="Cutscene Slug"
          className="spa-input-deck h-7 w-32 sm:w-40 px-2 font-mono text-[11px]"
        />

        <div className="inline-flex items-center gap-0.5">
          <DeckButton
            type="button"
            size="sm"
            variant={hasBackdrop ? 'secondary' : 'outline'}
            title={`Default Backdrop: ${hasBackdrop ? draft.defaultBackdropPath : 'Blank Canvas'}`}
            onClick={() =>
              useMediaLibraryStore.getState().open({
                category: 'backdrop',
                lockCategory: false,
                mode: 'browse',
                title: 'Choose Cutscene Backdrop',
                currentValue: hasBackdrop ? draft.defaultBackdropPath : '',
                autoSelectOnUpload: true,
                onSelect: (asset) => {
                  onUpdateDraft((p) => ({ ...p, defaultBackdropPath: asset.filePath }));
                  onMediaRefresh?.();
                },
                onUploaded: () => onMediaRefresh?.(),
              })
            }
          >
            <ImageIcon className="size-3 text-[var(--spa-cyan)]" />
            <span>{hasBackdrop ? 'Backdrop' : 'Blank'}</span>
          </DeckButton>
          {hasBackdrop && (
            <DeckIconButton
              type="button"
              size="sm"
              variant="secondary"
              ariaLabel="Clear backdrop to blank canvas"
              title="Reset backdrop to Blank Canvas"
              onClick={() => onUpdateDraft((p) => ({ ...p, defaultBackdropPath: 'blank' }))}
            >
              <X className="size-3" />
            </DeckIconButton>
          )}
        </div>

        <DeckButton
          type="button"
          size="sm"
          variant={draft.musicTrack && draft.musicTrack !== 'none' ? 'magenta' : 'secondary'}
          title={`Music Track: ${draft.musicTrack || 'none'}`}
          onClick={() =>
            useMediaLibraryStore.getState().open({
              category: 'music',
              lockCategory: false,
              mode: 'browse',
              title: 'Choose Cutscene Music Track',
              currentValue: draft.musicTrack,
              autoSelectOnUpload: true,
              onSelect: (asset) => {
                onUpdateDraft((p) => ({ ...p, musicTrack: asset.filePath }));
                onMediaRefresh?.();
              },
              onUploaded: () => onMediaRefresh?.(),
            })
          }
        >
          <Music className="size-3" />
          <span>Music</span>
        </DeckButton>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
        <DeckButton
          type="button"
          size="sm"
          variant={beatStudioOpen ? 'primary' : 'secondary'}
          onClick={onToggleBeatStudio}
          title="Toggle Floating Beat & Layer Studio Window"
        >
          <Layers className="size-3" />
          <span>Beat Studio</span>
        </DeckButton>

        <DeckButton
          type="button"
          size="sm"
          variant="secondary"
          onClick={onOpenPasteScript}
          title="Bulk-generate beats from pasted script lines"
        >
          <ClipboardPaste className="size-3 text-[var(--spa-amber)]" />
          <span>Paste Script</span>
        </DeckButton>

        <DeckButton
          type="button"
          size="sm"
          variant={writerOpen ? 'primary' : 'amber'}
          onClick={onToggleWriter}
          title="Toggle Floating Dialogue Writer"
        >
          <MessageSquareText className="size-3" />
          <span>Dialogue Writer</span>
        </DeckButton>

        <DeckButton
          type="button"
          size="sm"
          variant={isPlayingPreview ? 'danger' : 'emerald'}
          disabled={!isPlayingPreview && draft.beats.length === 0}
          onClick={onTogglePreview}
          title={
            isPlayingPreview
              ? 'Stop inline stage preview (ESC)'
              : 'Play live preview right inside the 16:9 stage canvas'
          }
        >
          {isPlayingPreview ? (
            <>
              <Square className="size-3" />
              <span>Stop Preview</span>
            </>
          ) : (
            <>
              <Play className="size-3" />
              <span>Preview</span>
            </>
          )}
        </DeckButton>

        {draft.id > 0 && (
          <DeckIconButton
            type="button"
            size="sm"
            variant="danger"
            disabled={busy}
            ariaLabel="Delete cutscene"
            title="Delete Cutscene"
            onClick={onRequestDelete}
          >
            <Trash2 className="size-3" />
          </DeckIconButton>
        )}
      </div>
    </header>
  );
};
