// src/components/admin/campaign/CutsceneSequencerPanel.tsx
// Panel 2 of Admin Campaign Builder: Cutscene Sequencer
// Edit ordered beats, speaker side, expressions, dialogue, audio, and stage cues
// with LIVE PREVIEW powered by the real FullStageCutsceneOverlay.
import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  FlipHorizontal2,
  Image as ImageIcon,
  Music,
  Play,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  Volume2,
} from 'lucide-react';
import { narrativeAudio } from '../../../audio/narrativeAudio';
import {
  CampaignAdminSnapshot,
  NarrativeAssetCategory,
  StudioMediaListing,
  adminDeleteCutscene,
  adminSaveCutscene,
} from '../../../services/campaignAdminService';
import {
  Cutscene,
  CutsceneBeat,
  CutsceneStageCue,
  SpriteFraming,
} from '../../../services/campaignService';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Textarea } from '@/components/ui/textarea';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { FullStageCutsceneOverlay } from '../../campaign/FullStageCutsceneOverlay';
import {
  getFactionTheme,
  mergeSpriteFraming,
  resolveExpressionFraming,
} from '../../campaign/factionStyles';
import { TacticalSelect, type TacticalSelectOption } from '@/components/ui/tactical';
import { MediaPickerModal } from './MediaPickerModal';

export interface CutsceneSequencerPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
}

const BACKDROP_PRESETS = [
  'nebula_cyan',
  'nebula_amber',
  'nebula_violet',
  'nebula_gold',
  'nebula_crimson',
];

const NO_CHAR_SENTINEL = '__none__';

export const CutsceneSequencerPanel: React.FC<CutsceneSequencerPanelProps> = ({
  snapshot,
  media,
  onSnapshotUpdated,
}) => {
  const [selectedId, setSelectedId] = useState<number>(snapshot.cutscenes[0]?.id || 0);
  const [draft, setDraft] = useState<Cutscene | null>(null);
  const [cueTextByIdx, setCueTextByIdx] = useState<Record<number, string>>({});
  const [previewOpen, setPreviewOpen] = useState<boolean>(false);
  const [previewStartBeatIdx, setPreviewStartBeatIdx] = useState<number>(0);
  const [pickerTarget, setPickerTarget] = useState<
    | null
    | { kind: 'backdrop' }
    | { kind: 'music' }
    | { kind: 'beat-audio'; beatIdx: number }
    | { kind: 'beat-backdrop'; beatIdx: number }
  >(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    const found = snapshot.cutscenes.find((c) => c.id === selectedId);
    if (found) {
      const cloned: Cutscene = {
        ...found,
        beats: [...found.beats].sort((a, b) => a.beatOrder - b.beatOrder).map((b) => ({ ...b })),
      };
      setDraft(cloned);
      const cues: Record<number, string> = {};
      cloned.beats.forEach((b, idx) => {
        cues[idx] = JSON.stringify(b.stageCueJson || {});
      });
      setCueTextByIdx(cues);
    }
  }, [selectedId, snapshot.cutscenes]);

  const startNewCutscene = () => {
    setSelectedId(0);
    setDraft({
      id: 0,
      slug: `cutscene_${Date.now().toString(36)}`,
      title: 'New Tactical Cutscene',
      defaultBackdropPath: 'nebula_cyan',
      musicTrack: 'pit',
      beats: [
        {
          id: 0,
          cutsceneId: 0,
          beatOrder: 1,
          leftCharacterId: snapshot.characters[0]?.id || null,
          leftExpression: 'neutral',
          rightCharacterId: snapshot.characters[1]?.id || null,
          rightExpression: 'neutral',
          activeSide: 'left',
          dialogueText: 'Commander, stand by for sector briefing.',
          audioPath: '',
          stageCueJson: {},
        },
      ],
    });
    setCueTextByIdx({ 0: '{}' });
    setMsg(null);
    setErr(null);
  };

  const parseCueObject = (raw?: string): CutsceneStageCue => {
    try {
      const parsed = JSON.parse(raw || '{}');
      return parsed && typeof parsed === 'object' ? (parsed as CutsceneStageCue) : {};
    } catch {
      return {};
    }
  };

  const updateBeatFraming = (beatIdx: number, side: 'left' | 'right', framing: SpriteFraming) => {
    const key = side === 'left' ? 'leftFraming' : 'rightFraming';
    const nextCue: CutsceneStageCue = {
      ...parseCueObject(cueTextByIdx[beatIdx]),
      [key]: {
        scale: Number(framing.scale.toFixed(2)),
        offsetX: Math.round(framing.offsetX),
        offsetY: Math.round(framing.offsetY),
        flipX: Boolean(framing.flipX),
      },
    };
    const serialized = JSON.stringify(nextCue);
    setCueTextByIdx((prev) => ({ ...prev, [beatIdx]: serialized }));
    setDraft((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        beats: prev.beats.map((b, i) => (i === beatIdx ? { ...b, stageCueJson: nextCue } : b)),
      };
    });
  };

  const toggleBeatFlip = (beatIdx: number, side: 'left' | 'right') => {
    if (!draft) return;
    const beat = draft.beats[beatIdx];
    if (!beat) return;
    const charId = side === 'left' ? beat.leftCharacterId : beat.rightCharacterId;
    const exprTag = side === 'left' ? beat.leftExpression : beat.rightExpression;
    const ch = snapshot.characters.find((c) => c.id === charId) || null;
    const cue = parseCueObject(cueTextByIdx[beatIdx]);
    const current = mergeSpriteFraming(
      resolveExpressionFraming(ch, exprTag, 'stage', side === 'right'),
      side === 'left' ? cue.leftFraming : cue.rightFraming
    );
    updateBeatFraming(beatIdx, side, { ...current, flipX: !current.flipX });
  };

  const formatFramingSummary = (cue: CutsceneStageCue): string | null => {
    const parts: string[] = [];
    if (cue.leftFraming) {
      const f = cue.leftFraming;
      parts.push(`L ${f.scale ?? 1}x${f.flipX ? ' ⇄' : ''}`);
    }
    if (cue.rightFraming) {
      const f = cue.rightFraming;
      parts.push(`R ${f.scale ?? 1}x${f.flipX ? ' ⇄' : ''}`);
    }
    return parts.length > 0 ? parts.join(' · ') : null;
  };

  const updateBeat = (idx: number, patch: Partial<CutsceneBeat>) => {
    setDraft((prev) => {
      if (!prev) return prev;
      const beats = prev.beats.map((b, i) => (i === idx ? { ...b, ...patch } : b));
      return { ...prev, beats };
    });
  };

  const moveBeat = (idx: number, dir: -1 | 1) => {
    if (!draft) return;
    const target = idx + dir;
    if (target < 0 || target >= draft.beats.length) return;
    const next = [...draft.beats];
    const tmp = next[idx];
    next[idx] = next[target];
    next[target] = tmp;
    const reordered = next.map((b, i) => ({ ...b, beatOrder: i + 1 }));
    setDraft({ ...draft, beats: reordered });
    setCueTextByIdx((prev) => {
      const cues: Record<number, string> = {};
      for (let i = 0; i < draft.beats.length; i++) {
        cues[i] = prev[i] ?? JSON.stringify(draft.beats[i].stageCueJson || {});
      }
      const tmpCue = cues[idx];
      cues[idx] = cues[target];
      cues[target] = tmpCue;
      return cues;
    });
  };

  const addBeat = () => {
    if (!draft) return;
    const prev = draft.beats[draft.beats.length - 1];
    const nextIdx = draft.beats.length;
    const newBeat: CutsceneBeat = {
      id: 0,
      cutsceneId: draft.id,
      beatOrder: nextIdx + 1,
      leftCharacterId: prev?.leftCharacterId ?? snapshot.characters[0]?.id ?? null,
      leftExpression: prev?.leftExpression || 'neutral',
      rightCharacterId: prev?.rightCharacterId ?? snapshot.characters[1]?.id ?? null,
      rightExpression: prev?.rightExpression || 'neutral',
      activeSide: prev?.activeSide === 'left' ? 'right' : 'left',
      dialogueText: '',
      audioPath: '',
      stageCueJson: {},
    };
    setDraft({ ...draft, beats: [...draft.beats, newBeat] });
    setCueTextByIdx((m) => ({ ...m, [nextIdx]: '{}' }));
  };

  const removeBeat = (idx: number) => {
    if (!draft) return;
    const prevBeats = draft.beats;
    const next = prevBeats
      .filter((_, i) => i !== idx)
      .map((b, i) => ({ ...b, beatOrder: i + 1 }));
    setDraft({ ...draft, beats: next });
    setCueTextByIdx((prev) => {
      const cues: Record<number, string> = {};
      let outIdx = 0;
      for (let i = 0; i < prevBeats.length; i++) {
        if (i === idx) continue;
        cues[outIdx++] = prev[i] ?? JSON.stringify(prevBeats[i].stageCueJson || {});
      }
      return cues;
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const preparedBeats = draft.beats.map((b, i) => {
        let parsedCue: Record<string, unknown> = {};
        try {
          parsedCue = JSON.parse(cueTextByIdx[i] || '{}');
        } catch {
          throw new Error(`Beat #${i + 1} has invalid Stage Cue JSON`);
        }
        return { ...b, beatOrder: i + 1, stageCueJson: parsedCue };
      });
      const res = await adminSaveCutscene({
        ...draft,
        id: draft.id > 0 ? draft.id : undefined,
        beats: preparedBeats,
      });
      onSnapshotUpdated(res.snapshot);
      setSelectedId(res.id);
      setMsg(`Saved cutscene "${draft.title}" (${preparedBeats.length} beats).`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save cutscene');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!draft || draft.id <= 0) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteCutscene(draft.id);
      onSnapshotUpdated(res.snapshot);
      setSelectedId(res.snapshot.cutscenes[0]?.id || 0);
      setMsg('Deleted cutscene.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete cutscene');
    } finally {
      setBusy(false);
    }
  };

  const leftCharOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: NO_CHAR_SENTINEL, label: 'Left: (None)', dotColor: '#64748b' },
      ...snapshot.characters.map((c) => ({
        value: String(c.id),
        label: `L: ${c.name}`,
        dotColor: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [snapshot.characters]);

  const rightCharOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: NO_CHAR_SENTINEL, label: 'Right: (None)', dotColor: '#64748b' },
      ...snapshot.characters.map((c) => ({
        value: String(c.id),
        label: `R: ${c.name}`,
        dotColor: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [snapshot.characters]);

  const inputCls =
    'h-8 rounded-none px-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs text-[var(--spa-text-primary)]';

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Cutscene List (Independent Scroll) */}
      <div className="lg:col-span-3 min-h-0 bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] spa-chamfer-sm p-4 flex flex-col gap-3 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
            Cutscenes ({snapshot.cutscenes.length})
          </h3>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={startNewCutscene}
            className="bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
          >
            <Plus className="size-3" />
            <span>New</span>
          </Button>
        </div>

        <ScrollArea className="flex-1 min-h-0 pr-1">
          <div className="flex flex-col gap-1.5">
            {snapshot.cutscenes.map((cs) => (
              <button
                key={cs.id}
                type="button"
                onClick={() => {
                  setSelectedId(cs.id);
                  setMsg(null);
                  setErr(null);
                }}
                className={cn(
                  'p-2.5 rounded-none border text-left transition-colors duration-75 ease-linear cursor-pointer',
                  cs.id === selectedId
                    ? 'bg-[var(--spa-cyan)]/14 border-[var(--spa-cyan)]/75'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] hover:bg-[var(--spa-surface-smoked-hover)]'
                )}
              >
                <div className="font-display text-xs font-bold uppercase text-white truncate">
                  {cs.title}
                </div>
                <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5 tabular-nums">
                  {cs.slug} · {cs.beats.length} beats
                </div>
              </button>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Right: Sequencer Editor (Independent Scroll) */}
      <div className="lg:col-span-9 min-h-0 overflow-y-auto pr-1 flex flex-col gap-4">
        {err && (
          <div className="p-3 rounded-none bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
            {err}
          </div>
        )}
        {msg && (
          <div className="p-3 rounded-none bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-xs font-mono">
            {msg}
          </div>
        )}

        {draft ? (
          <>
            <section className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
                  Cutscene Metadata &amp; Live Stage Preview
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      setPreviewStartBeatIdx(0);
                      setPreviewOpen(true);
                    }}
                    className="h-8 px-3.5 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    <Play className="size-3.5" />
                    <span>Live Preview</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={handleSave}
                    className="h-8 px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    <Save className="size-3.5" />
                    <span>Save Cutscene</span>
                  </Button>
                  {draft.id > 0 && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <Button
                            type="button"
                            size="icon-sm"
                            variant="outline"
                            disabled={busy}
                            onClick={handleDelete}
                            aria-label="Delete cutscene"
                            className="bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-rose-300 cursor-pointer"
                          />
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </TooltipTrigger>
                      <TooltipContent side="top" className="font-mono text-[10px]">
                        Delete Cutscene
                      </TooltipContent>
                    </Tooltip>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="flex flex-col gap-1">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">Slug</Label>
                  <Input
                    value={draft.slug}
                    onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                    className={cn(inputCls, 'font-mono')}
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-3">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">Title</Label>
                  <Input
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className={inputCls}
                  />
                </div>
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">
                    Default Backdrop
                  </Label>
                  <div className="flex gap-1.5">
                    <Input
                      list="backdrop-presets"
                      value={draft.defaultBackdropPath}
                      onChange={(e) => setDraft({ ...draft, defaultBackdropPath: e.target.value })}
                      placeholder="nebula_cyan or /assets/narrative/backdrops/..."
                      className={cn(inputCls, 'font-mono flex-1 min-w-0')}
                    />
                    <datalist id="backdrop-presets">
                      {BACKDROP_PRESETS.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPickerTarget({ kind: 'backdrop' })}
                      className="h-8 px-2.5 bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-200 font-mono text-[10px] font-bold uppercase shrink-0 cursor-pointer"
                    >
                      <ImageIcon className="size-3" />
                      <span>Backdrop</span>
                    </Button>
                  </div>
                </div>
                <div className="flex flex-col gap-1 sm:col-span-2">
                  <Label className="text-[10px] font-mono uppercase text-slate-400">
                    Cutscene Music Track
                  </Label>
                  <div className="flex gap-1.5">
                    <Input
                      list="music-presets"
                      value={draft.musicTrack}
                      onChange={(e) => setDraft({ ...draft, musicTrack: e.target.value })}
                      placeholder="pit, boss, or /assets/narrative/music/..."
                      className={cn(inputCls, 'font-mono flex-1 min-w-0')}
                    />
                    <datalist id="music-presets">
                      <option value="pit" />
                      <option value="boss" />
                    </datalist>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setPickerTarget({ kind: 'music' })}
                      className="h-8 px-2.5 bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/50 text-purple-200 font-mono text-[10px] font-bold uppercase shrink-0 cursor-pointer"
                    >
                      <Music className="size-3" />
                      <span>Music</span>
                    </Button>
                  </div>
                </div>
              </div>
            </section>

            {/* Ordered Beats */}
            <section className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                  Ordered Dialogue Beats ({draft.beats.length})
                </h3>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={addBeat}
                  className="bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/45 text-cyan-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
                >
                  <Plus className="size-3" />
                  <span>Add Beat</span>
                </Button>
              </div>

              <div className="flex flex-col gap-3">
                {draft.beats.map((beat, idx) => {
                  const cueObj = parseCueObject(cueTextByIdx[idx]);
                  const summary = formatFramingSummary(cueObj);
                  return (
                    <div
                      key={idx}
                      className="p-3.5 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex flex-col gap-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Badge
                            variant="outline"
                            className="h-5 px-2 bg-amber-500/20 border-amber-400/45 text-amber-200 text-[10px] font-mono font-bold tabular-nums"
                          >
                            BEAT #{idx + 1}
                          </Badge>

                          <ToggleGroup
                            multiple={false}
                            value={[beat.activeSide]}
                            onValueChange={(next) => {
                              if (next.length === 0) return;
                              updateBeat(idx, { activeSide: next[0] as 'left' | 'right' });
                            }}
                            className="rounded-none bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] p-0.5 gap-0.5"
                          >
                            <ToggleGroupItem
                              value="left"
                              className="h-5 px-2 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-emerald-400 data-[pressed]:text-slate-950 font-bold cursor-pointer"
                            >
                              Left Speaks
                            </ToggleGroupItem>
                            <ToggleGroupItem
                              value="right"
                              className="h-5 px-2 font-mono text-[10px] uppercase text-slate-400 data-[pressed]:bg-cyan-400 data-[pressed]:text-slate-950 font-bold cursor-pointer"
                            >
                              Right Speaks
                            </ToggleGroupItem>
                          </ToggleGroup>
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {summary && (
                            <Badge
                              variant="outline"
                              className="h-5 px-1.5 bg-cyan-500/12 border-cyan-400/35 text-cyan-200 text-[9px] font-mono"
                            >
                              {summary}
                            </Badge>
                          )}
                          {beat.leftCharacterId && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={() => toggleBeatFlip(idx, 'left')}
                                    className={cn(
                                      'h-6 px-1.5 font-mono text-[10px] cursor-pointer',
                                      cueObj.leftFraming?.flipX
                                        ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                                        : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                                    )}
                                  />
                                }
                              >
                                <span>L</span>
                                <FlipHorizontal2 className="size-2.5" />
                              </TooltipTrigger>
                              <TooltipContent side="top" className="font-mono text-[10px]">
                                Flip Left Sprite Horizontally
                              </TooltipContent>
                            </Tooltip>
                          )}
                          {beat.rightCharacterId && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    onClick={() => toggleBeatFlip(idx, 'right')}
                                    className={cn(
                                      'h-6 px-1.5 font-mono text-[10px] cursor-pointer',
                                      cueObj.rightFraming?.flipX === false
                                        ? 'bg-cyan-500/20 border-cyan-400/55 text-cyan-200'
                                        : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                                    )}
                                  />
                                }
                              >
                                <span>R</span>
                                <FlipHorizontal2 className="size-2.5" />
                              </TooltipTrigger>
                              <TooltipContent side="top" className="font-mono text-[10px]">
                                Flip Right Sprite Horizontally
                              </TooltipContent>
                            </Tooltip>
                          )}
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => {
                              setPreviewStartBeatIdx(idx);
                              setPreviewOpen(true);
                            }}
                            title="Open Live Preview at this beat with interactive Scale / X-Y Offset / Flip sliders"
                            className="h-6 px-2 bg-amber-500/20 hover:bg-amber-500/30 border-amber-400/50 text-amber-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
                          >
                            <SlidersHorizontal className="size-2.5" />
                            <span>Frame Beat</span>
                          </Button>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            disabled={idx === 0}
                            onClick={() => moveBeat(idx, -1)}
                            aria-label={`Move beat ${idx + 1} up`}
                            className="bg-white/[0.06] border-white/12 text-slate-200 cursor-pointer"
                          >
                            <ArrowUp className="size-3" />
                          </Button>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            disabled={idx === draft.beats.length - 1}
                            onClick={() => moveBeat(idx, 1)}
                            aria-label={`Move beat ${idx + 1} down`}
                            className="bg-white/[0.06] border-white/12 text-slate-200 cursor-pointer"
                          >
                            <ArrowDown className="size-3" />
                          </Button>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="outline"
                            onClick={() => removeBeat(idx)}
                            aria-label={`Remove beat ${idx + 1}`}
                            className="bg-rose-500/15 hover:bg-rose-500/28 border-rose-400/35 text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                        <TacticalSelect accent="amber"
                          value={beat.leftCharacterId ? String(beat.leftCharacterId) : NO_CHAR_SENTINEL}
                          options={leftCharOptions}
                          onValueChange={(val) =>
                            updateBeat(idx, {
                              leftCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                            })
                          }
                          ariaLabel={`Beat ${idx + 1} Left Character`}
                          triggerClassName="border-emerald-400/35"
                        />
                        <Input
                          value={beat.leftExpression}
                          onChange={(e) => updateBeat(idx, { leftExpression: e.target.value })}
                          placeholder="Left expr (neutral)"
                          className={cn(inputCls, 'font-mono')}
                        />
                        <TacticalSelect accent="amber"
                          value={beat.rightCharacterId ? String(beat.rightCharacterId) : NO_CHAR_SENTINEL}
                          options={rightCharOptions}
                          onValueChange={(val) =>
                            updateBeat(idx, {
                              rightCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                            })
                          }
                          ariaLabel={`Beat ${idx + 1} Right Character`}
                          triggerClassName="border-cyan-400/35"
                        />
                        <Input
                          value={beat.rightExpression}
                          onChange={(e) => updateBeat(idx, { rightExpression: e.target.value })}
                          placeholder="Right expr (neutral)"
                          className={cn(inputCls, 'font-mono')}
                        />
                      </div>

                      <Textarea
                        rows={2}
                        value={beat.dialogueText}
                        onChange={(e) => updateBeat(idx, { dialogueText: e.target.value })}
                        placeholder="Dialogue text..."
                        className="min-h-0 rounded-none p-2.5 bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-xs text-[var(--spa-text-primary)]"
                      />

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="flex items-center gap-1.5">
                          <Input
                            list="studio-audio-list"
                            value={beat.audioPath}
                            onChange={(e) => updateBeat(idx, { audioPath: e.target.value })}
                            placeholder="Optional voice clip (/assets/narrative/voice/...)"
                            className={cn(inputCls, 'font-mono flex-1 min-w-0')}
                          />
                          {beat.audioPath && (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Button
                                    type="button"
                                    size="icon-sm"
                                    variant="outline"
                                    onClick={() =>
                                      narrativeAudio.playVoiceLine({
                                        audioPath: beat.audioPath,
                                        dialogueText: beat.dialogueText,
                                        radioFilter: false,
                                      })
                                    }
                                    aria-label="Play voice clip"
                                    className="bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200 cursor-pointer shrink-0"
                                  />
                                }
                              >
                                <Play className="size-3" />
                              </TooltipTrigger>
                              <TooltipContent side="top" className="font-mono text-[10px]">
                                Play Voice Clip
                              </TooltipContent>
                            </Tooltip>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setPickerTarget({ kind: 'beat-audio', beatIdx: idx })}
                            className="h-8 px-2.5 bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/45 text-purple-200 font-mono text-[10px] font-bold uppercase cursor-pointer shrink-0"
                          >
                            <Volume2 className="size-3" />
                            <span>Voice</span>
                          </Button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <Input
                            value={cueTextByIdx[idx] ?? '{}'}
                            onChange={(e) => {
                              const nextText = e.target.value;
                              setCueTextByIdx((prev) => ({ ...prev, [idx]: nextText }));
                              try {
                                const parsed = JSON.parse(nextText);
                                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                                  updateBeat(idx, { stageCueJson: parsed as Record<string, unknown> });
                                }
                              } catch {
                                // Allow mid-edit invalid JSON in cueTextByIdx until finished typing
                              }
                            }}
                            placeholder='Stage cue JSON (e.g. {"radioFilter":true,"screenShake":true})'
                            className={cn(inputCls, 'font-mono flex-1 min-w-0')}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => setPickerTarget({ kind: 'beat-backdrop', beatIdx: idx })}
                            title="Assign per-beat backdropOverride"
                            className="h-8 px-2.5 bg-cyan-500/18 hover:bg-cyan-500/28 border-cyan-400/45 text-cyan-200 font-mono text-[10px] font-bold uppercase cursor-pointer shrink-0"
                          >
                            <ImageIcon className="size-3" />
                            <span>Backdrop</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <datalist id="studio-audio-list">
                {media.audioFiles.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </section>
          </>
        ) : (
          <div className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-10 text-center text-xs font-mono text-slate-400">
            Select a cutscene or click + New to start sequencing.
          </div>
        )}
      </div>

      {/* Live Preview using the REAL FullStageCutsceneOverlay */}
      {previewOpen && draft && (
        <FullStageCutsceneOverlay
          cutscene={{
            ...draft,
            beats: draft.beats.map((b, i) => ({
              ...b,
              stageCueJson: parseCueObject(cueTextByIdx[i]),
            })),
          }}
          characters={snapshot.characters}
          previewBadge="LIVE STUDIO PREVIEW"
          initialBeatIdx={previewStartBeatIdx}
          onUpdateBeatFraming={updateBeatFraming}
          onComplete={() => setPreviewOpen(false)}
        />
      )}

      {/* Integrated Media Picker Modal for Backdrops, Music, and Beat Voice Clips */}
      <MediaPickerModal
        open={pickerTarget !== null}
        initialCategory={
          pickerTarget?.kind === 'music'
            ? ('music' as NarrativeAssetCategory)
            : pickerTarget?.kind === 'beat-audio'
            ? ('voice' as NarrativeAssetCategory)
            : ('backdrop' as NarrativeAssetCategory)
        }
        title={
          pickerTarget?.kind === 'music'
            ? 'Choose Cutscene Music Track'
            : pickerTarget?.kind === 'beat-audio'
            ? `Assign Voice Clip to Beat #${pickerTarget.beatIdx + 1}`
            : pickerTarget?.kind === 'beat-backdrop'
            ? `Choose Backdrop Override for Beat #${pickerTarget.beatIdx + 1}`
            : 'Choose Cutscene Backdrop'
        }
        currentValue={
          pickerTarget?.kind === 'backdrop'
            ? draft?.defaultBackdropPath
            : pickerTarget?.kind === 'music'
            ? draft?.musicTrack
            : pickerTarget?.kind === 'beat-audio'
            ? draft?.beats[pickerTarget.beatIdx]?.audioPath
            : undefined
        }
        onSelect={(asset) => {
          if (!pickerTarget || !draft) return;
          if (pickerTarget.kind === 'backdrop') {
            setDraft({ ...draft, defaultBackdropPath: asset.filePath });
          } else if (pickerTarget.kind === 'music') {
            setDraft({ ...draft, musicTrack: asset.filePath });
          } else if (pickerTarget.kind === 'beat-audio') {
            updateBeat(pickerTarget.beatIdx, { audioPath: asset.filePath });
          } else if (pickerTarget.kind === 'beat-backdrop') {
            const idx = pickerTarget.beatIdx;
            let parsed: Record<string, unknown> = {};
            try {
              parsed = JSON.parse(cueTextByIdx[idx] || '{}');
            } catch {
              parsed = {};
            }
            parsed.backdropOverride = asset.filePath;
            setCueTextByIdx((prev) => ({ ...prev, [idx]: JSON.stringify(parsed) }));
            updateBeat(idx, { stageCueJson: parsed });
          }
        }}
        onClose={() => setPickerTarget(null)}
      />
    </div>
  );
};
