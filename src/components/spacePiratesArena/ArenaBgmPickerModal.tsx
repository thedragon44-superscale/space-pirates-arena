// src/components/spacePiratesArena/ArenaBgmPickerModal.tsx
// Host modal for choosing the background music track played during active Arena matches.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Music, Play, RotateCcw, Square, VolumeX } from 'lucide-react';
import {
  BGM_TRACK_DEFAULT,
  BGM_TRACK_NONE,
  BUNDLED_BGM_TRACKS,
  getBgmOptionsWithFallback,
  getBgmTrackLabel,
  getRemoteBgmTracks,
  loadRemoteBgmTracks,
  useBgmCatalogVersion,
} from '../../audio/bgmCatalog';
import { spAudio } from '../../audio/spacePiratesAudio';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton } from '@/components/ui/tactical';

export interface ArenaBgmPickerModalProps {
  open: boolean;
  currentTrack: string;
  defaultTrack: string;
  canEdit: boolean;
  onSelectTrack: (track: string) => void;
  onClose: () => void;
}

export const ArenaBgmPickerModal: React.FC<ArenaBgmPickerModalProps> = ({
  open,
  currentTrack,
  defaultTrack,
  canEdit,
  onSelectTrack,
  onClose,
}) => {
  const normalizedDefault = (defaultTrack || '').trim() || BGM_TRACK_DEFAULT;
  const normalizedCurrent = (currentTrack || '').trim() || normalizedDefault;

  const [previewTrack, setPreviewTrack] = useState<string | null>(null);
  const previewTrackRef = useRef<string | null>(null);
  const bgmVersion = useBgmCatalogVersion();

  useEffect(() => {
    if (open) {
      void loadRemoteBgmTracks(true);
    }
  }, [open]);

  const options = useMemo(
    () => getBgmOptionsWithFallback(normalizedCurrent, true),
    [normalizedCurrent, bgmVersion]
  );
  const remoteTrackCount = getRemoteBgmTracks().length;

  const stopPreview = useCallback(() => {
    if (previewTrackRef.current !== null) {
      previewTrackRef.current = null;
      setPreviewTrack(null);
      spAudio.stopBGM();
      window.dispatchEvent(new CustomEvent('spa:menu-bgm-sync'));
    }
  }, []);

  useEffect(() => {
    if (!open) {
      stopPreview();
    }
  }, [open, stopPreview]);

  useEffect(() => {
    return () => {
      stopPreview();
    };
  }, [stopPreview]);

  const handleTogglePreview = (e: React.MouseEvent, trackValue: string) => {
    e.stopPropagation();
    if (trackValue === BGM_TRACK_NONE) return;
    if (previewTrackRef.current === trackValue) {
      stopPreview();
      return;
    }
    previewTrackRef.current = trackValue;
    setPreviewTrack(trackValue);
    spAudio.unlock();
    spAudio.startBGM(trackValue);
  };

  const handleChoose = (trackValue: string) => {
    if (!canEdit) return;
    stopPreview();
    onSelectTrack(trackValue);
    onClose();
  };

  const currentLabel = getBgmTrackLabel(normalizedCurrent, normalizedDefault);
  const canResetDefault = canEdit && normalizedCurrent !== normalizedDefault;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          stopPreview();
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-lg spa-surface-bulkhead border-[var(--spa-border-cyan)] text-[var(--spa-text-primary)] p-0 overflow-hidden gap-0">
        <DialogHeader className="px-5 pt-4 pb-3 border-b border-[var(--spa-border-dim)]">
          <div className="flex items-center gap-2">
            <Music className="size-4 text-[var(--spa-amber-hot)] shrink-0" />
            <DialogTitle className="font-display text-sm font-bold uppercase tracking-[0.12em] text-[var(--spa-text-primary)]">
              Match Background Music
            </DialogTitle>
          </div>
          <DialogDescription className="text-[11px] font-mono text-[var(--spa-text-secondary)]">
            Plays during active Arena matches only. Current:{' '}
            <span className="text-[var(--spa-cyan)]">{currentLabel}</span> ·{' '}
            {remoteTrackCount > 0 ? `${remoteTrackCount} cloud · ` : ''}
            {BUNDLED_BGM_TRACKS.length} bundled
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[56vh]">
          <div className="p-3 flex flex-col gap-1.5">
            {options.map((opt) => {
              const isSelected = opt.value === normalizedCurrent;
              const isDefault = opt.value === normalizedDefault;
              const isPreviewing = previewTrack === opt.value;
              const isSilent = opt.value === BGM_TRACK_NONE;
              const isMissing = opt.source === 'missing';

              return (
                <div
                  key={opt.value}
                  role="button"
                  tabIndex={canEdit ? 0 : -1}
                  aria-disabled={!canEdit}
                  onClick={() => handleChoose(opt.value)}
                  onKeyDown={(e) => {
                    if (canEdit && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault();
                      handleChoose(opt.value);
                    }
                  }}
                  className={cn(
                    'flex items-center justify-between gap-2.5 px-3 py-2 spa-chamfer-sm border spa-snap',
                    canEdit ? 'cursor-pointer' : 'cursor-default opacity-80',
                    isSelected
                      ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)]'
                      : 'spa-surface-well border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                  )}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {isSilent ? (
                      <VolumeX className="size-3.5 text-slate-400 shrink-0" />
                    ) : (
                      <span
                        className="size-2 shrink-0"
                        style={{ backgroundColor: opt.dotColor }}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={cn(
                            'font-mono text-xs truncate',
                            isSelected
                              ? 'text-white font-semibold'
                              : isMissing
                              ? 'text-rose-300'
                              : 'text-[var(--spa-text-primary)]'
                          )}
                        >
                          {opt.label}
                        </span>
                        {isDefault && (
                          <Badge
                            variant="outline"
                            className="h-4 px-1.5 text-[9px] font-mono uppercase border-amber-400/40 bg-amber-500/10 text-amber-200"
                          >
                            Default
                          </Badge>
                        )}
                        {opt.source === 'remote' && (
                          <Badge
                            variant="outline"
                            className="h-4 px-1.5 text-[9px] font-mono uppercase border-cyan-400/35 bg-cyan-500/10 text-cyan-200"
                          >
                            {opt.mimeType?.includes('ogg') || opt.mimeType?.includes('opus')
                              ? 'OPUS'
                              : 'CLOUD'}
                          </Badge>
                        )}
                        {opt.source === 'bundled' && (
                          <Badge
                            variant="outline"
                            className="h-4 px-1.5 text-[9px] font-mono uppercase border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                          >
                            MP3
                          </Badge>
                        )}
                      </div>
                      {opt.filename && !isMissing && (
                        <div className="text-[10px] font-mono text-[var(--spa-text-muted)] truncate">
                          {opt.filename}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!isSilent && !isMissing && (
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        aria-label={isPreviewing ? `Stop ${opt.label}` : `Preview ${opt.label}`}
                        onClick={(e) => handleTogglePreview(e, opt.value)}
                        className={cn(
                          'h-7 w-7 cursor-pointer',
                          isPreviewing
                            ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 hover:bg-emerald-500/30'
                            : 'bg-[#040814]/90 border-white/15 text-slate-200 hover:border-cyan-400/60'
                        )}
                      >
                        {isPreviewing ? (
                          <Square className="size-3 fill-current" />
                        ) : (
                          <Play className="size-3 fill-current" />
                        )}
                      </Button>
                    )}

                    {isSelected && (
                      <span
                        className="h-7 w-7 inline-flex items-center justify-center text-[var(--spa-cyan)]"
                        aria-label="Selected"
                      >
                        <Check className="size-4" />
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </ScrollArea>

        <div className="px-4 py-2.5 border-t border-[var(--spa-border-dim)] bg-[rgba(4,7,13,0.75)] flex items-center justify-between gap-2">
          <div>
            {canResetDefault && (
              <ChamferButton
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => handleChoose(normalizedDefault)}
              >
                <RotateCcw className="size-3" />
                <span>Use Ruleset Default</span>
              </ChamferButton>
            )}
          </div>
          <ChamferButton
            type="button"
            variant="telemetry"
            size="xs"
            onClick={() => {
              stopPreview();
              onClose();
            }}
          >
            Close
          </ChamferButton>
        </div>
      </DialogContent>
    </Dialog>
  );
};
