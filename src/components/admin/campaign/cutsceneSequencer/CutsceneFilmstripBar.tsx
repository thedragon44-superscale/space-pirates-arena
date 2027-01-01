// src/components/admin/campaign/cutsceneSequencer/CutsceneFilmstripBar.tsx
// Collapsible horizontal beat filmstrip below the 16:9 Stage Zone with
// drag-to-reorder cards, Voice Readiness Badges, and Continue/Blank beat buttons.
import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FilePlus2,
  Film,
  GripHorizontal,
  Plus,
  Volume2,
} from 'lucide-react';
import { CutsceneBeat, NarrativeCharacter } from '../../../../services/campaignService';
import { resolveNarrativeMediaUrl } from '../../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { getFactionTheme, resolvePortraitPath } from '@/utils/factionStyles';
import { beatHasDialogueText } from './sequencerUtils';

export interface CutsceneFilmstripBarProps {
  beats: CutsceneBeat[];
  selectedBeatIdx: number;
  characters: NarrativeCharacter[];
  onSelectBeat: (idx: number) => void;
  onReorderBeat: (fromIdx: number, toIdx: number) => void;
  onAddContinueBeat: () => void;
  onAddBlankBeat: () => void;
}

export const CutsceneFilmstripBar: React.FC<CutsceneFilmstripBarProps> = ({
  beats,
  selectedBeatIdx,
  characters,
  onSelectBeat,
  onReorderBeat,
  onAddContinueBeat,
  onAddBlankBeat,
}) => {
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const charByKey = useMemo(() => {
    const map = new Map<string, NarrativeCharacter>();
    for (const c of characters) {
      map.set(String(c.id), c);
      if (c.slug) map.set(c.slug.toLowerCase(), c);
    }
    return map;
  }, [characters]);

  const unvoicedCount = useMemo(
    () => beats.filter((b) => beatHasDialogueText(b) && !b.audioPath?.trim()).length,
    [beats]
  );

  const resolveThumb = (beat: CutsceneBeat): { url: string; accent: string } => {
    const layers = [...(beat.layers || [])]
      .filter((l) => !l.hidden)
      .sort((a, b) => (b.z_index ?? 0) - (a.z_index ?? 0));
    const primary = layers.find((l) => l.kind === 'character') || layers[0];
    if (!primary) return { url: '', accent: '#334155' };
    let accent = '#38bdf8';
    let url = '';
    if (primary.kind === 'character' && primary.pilot_id) {
      const ch =
        charByKey.get(primary.pilot_id) || charByKey.get(primary.pilot_id.toLowerCase());
      if (ch) {
        accent = getFactionTheme(ch.frameStyle).accentHex;
        url = resolvePortraitPath(ch, primary.emote) || '';
      }
    } else if (primary.kind === 'vfx') {
      accent = '#fbbf24';
    }
    if (!url) url = resolveNarrativeMediaUrl(primary.asset_url) || '';
    return { url, accent };
  };

  return (
    <div className="shrink-0 border-t border-[var(--spa-border-dim)] bg-[#060912] flex flex-col">
      {/* Slim Filmstrip Header Toggle Bar */}
      <div className="h-7 px-2.5 flex items-center justify-between gap-2 border-b border-white/[0.06]">
        <button
          type="button"
          onClick={() => setCollapsed((v) => !v)}
          className="inline-flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-slate-200 hover:text-[var(--spa-cyan)] cursor-pointer"
        >
          {collapsed ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
          <Film className="size-3 text-[var(--spa-cyan)]" />
          <span>Filmstrip ({beats.length})</span>
          {unvoicedCount > 0 && (
            <span
              title={`${unvoicedCount} beat${unvoicedCount === 1 ? '' : 's'} with dialogue missing a voice clip`}
              className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 bg-amber-500/15 border border-amber-400/45 text-amber-300 text-[9px] font-bold spa-tabular"
            >
              <span className="size-1.5 rounded-full bg-amber-400" />
              <span>{unvoicedCount} unvoiced</span>
            </span>
          )}
        </button>

        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={onAddContinueBeat}
            title="Continue Scene: copy current layers & backdrop into next beat (Ctrl+Enter)"
            className="h-5 px-2 inline-flex items-center gap-1 border border-emerald-400/60 bg-emerald-500/15 hover:bg-emerald-500/28 text-emerald-200 font-mono text-[9px] font-bold uppercase cursor-pointer"
          >
            <Plus className="size-2.5" />
            <span>Continue</span>
          </button>
          <button
            type="button"
            onClick={onAddBlankBeat}
            title="Insert Blank Cut beat"
            className="h-5 px-1.5 inline-flex items-center gap-1 border border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)] bg-[var(--spa-surface-well)] text-slate-300 hover:text-white font-mono text-[9px] font-bold uppercase cursor-pointer"
          >
            <FilePlus2 className="size-2.5" />
            <span>Blank</span>
          </button>
        </div>
      </div>

      {/* Horizontal Drag-Reorderable Beat Strip */}
      {!collapsed && (
        <div className="px-2 py-1.5 flex items-center gap-1.5 overflow-x-auto menu-scroll">
          {beats.map((b, idx) => {
            const active = idx === selectedBeatIdx;
            const thumb = resolveThumb(b);
            const hasDialogue = beatHasDialogueText(b);
            const hasVoice = Boolean(b.audioPath?.trim());
            const missingVoice = hasDialogue && !hasVoice;
            const snippet =
              b.bubbles?.[0]?.text?.trim() ||
              (b.bottom_deck && b.bottom_deck.mode !== 'hidden'
                ? b.bottom_deck.body?.trim()
                : '') ||
              '';
            const isDropTarget = dragOverIdx === idx && draggedIdx !== null && draggedIdx !== idx;

            return (
              <div
                key={b.id > 0 ? `strip-${b.id}` : `strip-new-${idx}`}
                draggable
                onDragStart={(e) => {
                  setDraggedIdx(idx);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', String(idx));
                }}
                onDragOver={(e) => {
                  if (draggedIdx === null || draggedIdx === idx) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = 'move';
                  if (dragOverIdx !== idx) setDragOverIdx(idx);
                }}
                onDragLeave={() => {
                  if (dragOverIdx === idx) setDragOverIdx(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggedIdx !== null && draggedIdx !== idx) {
                    onReorderBeat(draggedIdx, idx);
                  }
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                onClick={() => onSelectBeat(idx)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectBeat(idx);
                  }
                }}
                title={`Beat #${idx + 1}${missingVoice ? ' — Missing voice clip' : ''} (drag to reorder)`}
                className={cn(
                  'shrink-0 w-[124px] p-1 border flex items-center gap-1.5 cursor-pointer select-none transition-colors',
                  active
                    ? 'bg-[var(--spa-cyan-dim)] border-[var(--spa-cyan)]'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]',
                  isDropTarget && 'border-l-4 border-l-amber-400',
                  draggedIdx === idx && 'opacity-50'
                )}
              >
                <div
                  className="relative w-8 h-8 shrink-0 bg-[#050811] border overflow-hidden flex items-center justify-center"
                  style={{ borderColor: thumb.accent }}
                >
                  {thumb.url ? (
                    <img
                      src={thumb.url}
                      alt=""
                      className="w-full h-full object-contain"
                      draggable={false}
                    />
                  ) : (
                    <span className="font-mono text-[8px] text-[var(--spa-text-muted)]">
                      #{idx + 1}
                    </span>
                  )}

                  {/* Voice Readiness Badge */}
                  {missingVoice && (
                    <span
                      title="Has dialogue text but no voice clip assigned"
                      className="absolute top-0.5 right-0.5 size-2 rounded-full bg-amber-400 ring-1 ring-[#050811]"
                    />
                  )}
                  {hasVoice && (
                    <span
                      title="Voice clip assigned"
                      className="absolute bottom-0 right-0 p-0.5 bg-[#050811]/85 text-[var(--spa-magenta)]"
                    >
                      <Volume2 className="size-2.5" />
                    </span>
                  )}
                </div>

                <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[9px] font-bold text-[var(--spa-amber-hot)] spa-tabular">
                      #{idx + 1}
                    </span>
                    <GripHorizontal className="size-2.5 text-[var(--spa-text-muted)] shrink-0 cursor-grab" />
                  </div>
                  <div className="text-[9px] text-slate-300 truncate leading-tight">
                    {snippet || (
                      <span className="italic text-[var(--spa-text-muted)]">
                        {(b.layers?.length ?? 0) > 0 ? `${b.layers?.length}L` : 'blank'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
