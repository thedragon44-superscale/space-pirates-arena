// src/components/admin/campaign/cutsceneSequencer/QuickScriptPasteDialog.tsx
// Bulk script parser dialog for generating cutscene beats from pasted multi-speaker lines.
import React, { useMemo, useState } from 'react';
import { NarrativeCharacter } from '../../../../services/campaignService';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { DeckButton } from '../../ui';
import { ParsedScriptLine, parseQuickScript } from './sequencerUtils';

export interface QuickScriptPasteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  characters: NarrativeCharacter[];
  onApply: (parsedLines: ParsedScriptLine[], mode: 'append' | 'replace') => void;
}

export const QuickScriptPasteDialog: React.FC<QuickScriptPasteDialogProps> = ({
  open,
  onOpenChange,
  characters,
  onApply,
}) => {
  const [pasteScriptText, setPasteScriptText] = useState<string>('');

  const parsedScriptLines = useMemo(
    () => parseQuickScript(pasteScriptText, characters),
    [pasteScriptText, characters]
  );

  const handleApply = (mode: 'append' | 'replace') => {
    if (parsedScriptLines.length === 0) return;
    onApply(parsedScriptLines, mode);
    setPasteScriptText('');
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg border-2 border-[var(--spa-amber)] bg-[#0b101b]">
        <DialogHeader>
          <DialogTitle className="text-[var(--spa-amber-hot)]">
            Quick Script Paste
          </DialogTitle>
          <DialogDescription className="font-mono text-[11px] text-[var(--spa-text-secondary)]">
            Paste lines as <code className="text-[var(--spa-cyan)]">NAME [expression]: Dialogue text</code>.
            Maintains persistent 2-speaker staging and parses inline tags:{' '}
            <code className="text-[var(--spa-amber-hot)]">[SHAKE]</code>,{' '}
            <code className="text-[var(--spa-cyan)]">[RADIO]</code>,{' '}
            <code className="text-white">[FLASH]</code>,{' '}
            <code className="text-[var(--spa-emerald)]">[SFX: filename]</code>.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-2">
          <Textarea
            rows={8}
            value={pasteScriptText}
            onChange={(e) => setPasteScriptText(e.target.value)}
            placeholder={`VANCE [smirk]: We're in.\nKORA [alert]: [RADIO] Incoming contacts on bearing 040! [SFX: alarm.ogg]\nVANCE [angry]: [SHAKE] [FLASH] All squads, weapons free!`}
            className="rounded-none border-2 border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-amber)] bg-[var(--spa-bg-obsidian)] font-mono text-xs leading-relaxed text-[var(--spa-text-primary)] select-text"
          />

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
            <span className="text-[var(--spa-cyan)] font-bold spa-tabular">
              Detected {parsedScriptLines.length} beat
              {parsedScriptLines.length === 1 ? '' : 's'}
            </span>
            {parsedScriptLines.length > 0 && (
              <div className="flex items-center gap-3 text-[var(--spa-text-secondary)]">
                <span>
                  Matched:{' '}
                  <strong className="text-[var(--spa-emerald)]">
                    {parsedScriptLines.filter((l) => l.matchedChar !== null).length}
                  </strong>{' '}
                  / {parsedScriptLines.length}
                </span>
                {parsedScriptLines.some(
                  (l) =>
                    l.cues.screenShake ||
                    l.cues.radioFilter ||
                    l.cues.flash ||
                    l.cues.sfxName
                ) && (
                  <span className="text-[var(--spa-amber-hot)]">
                    Cues:{' '}
                    <strong>
                      {
                        parsedScriptLines.filter(
                          (l) =>
                            l.cues.screenShake ||
                            l.cues.radioFilter ||
                            l.cues.flash ||
                            l.cues.sfxName
                        ).length
                      }
                    </strong>
                  </span>
                )}
              </div>
            )}
          </div>

          {parsedScriptLines.some((l) => !l.matchedChar) && (
            <div className="px-2 py-1 border border-[var(--spa-amber)]/50 bg-[var(--spa-amber-dim)] font-mono text-[10px] text-[var(--spa-amber-hot)]">
              Unmatched speaker(s):{' '}
              {Array.from(
                new Set(
                  parsedScriptLines
                    .filter((l) => !l.matchedChar)
                    .map((l) => l.speakerRaw)
                )
              ).join(', ')}{' '}
              (will keep current slot speaker)
            </div>
          )}
        </div>

        <DialogFooter>
          <DeckButton
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </DeckButton>
          <DeckButton
            type="button"
            size="sm"
            variant="amber"
            disabled={parsedScriptLines.length === 0}
            onClick={() => handleApply('replace')}
          >
            Replace Beats ({parsedScriptLines.length})
          </DeckButton>
          <DeckButton
            type="button"
            size="sm"
            variant="emerald"
            disabled={parsedScriptLines.length === 0}
            onClick={() => handleApply('append')}
          >
            Append Beats ({parsedScriptLines.length})
          </DeckButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
