// src/components/admin/campaign/CutsceneSequencerPanel.tsx
// Panel 2 of Admin Campaign Builder: Cutscene Sequencer
// Edit ordered beats, speaker side, expressions, dialogue, audio, and stage cues
// with LIVE PREVIEW powered by the real FullStageCutsceneOverlay.
import React, { useEffect, useMemo, useState } from 'react';
import { narrativeAudio } from '../../../audio/narrativeAudio';
import {
  CampaignAdminSnapshot,
  NarrativeAssetCategory,
  StudioMediaListing,
  adminDeleteCutscene,
  adminSaveCutscene,
} from '../../../services/campaignAdminService';
import { Cutscene, CutsceneBeat, CutsceneStageCue, SpriteFraming } from '../../../services/campaignService';
import { FullStageCutsceneOverlay } from '../../campaign/FullStageCutsceneOverlay';
import {
  getFactionTheme,
  mergeSpriteFraming,
  resolveExpressionFraming,
} from '../../campaign/factionStyles';
import { GlassSelect, GlassSelectOption } from '../../common/GlassSelect';
import { IconPlus, IconTrash } from '../../common/TacticalIcons';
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
    const cues: Record<number, string> = {};
    reordered.forEach((b, i) => {
      cues[i] = JSON.stringify(b.stageCueJson || {});
    });
    setCueTextByIdx(cues);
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
    const next = draft.beats.filter((_, i) => i !== idx).map((b, i) => ({ ...b, beatOrder: i + 1 }));
    setDraft({ ...draft, beats: next });
    const cues: Record<number, string> = {};
    next.forEach((b, i) => {
      cues[i] = JSON.stringify(b.stageCueJson || {});
    });
    setCueTextByIdx(cues);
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

  const leftCharOptions = useMemo<GlassSelectOption[]>(() => {
    return [
      { value: '', label: 'Left: (None)', dotColor: '#64748b' },
      ...snapshot.characters.map((c) => ({
        value: String(c.id),
        label: `L: ${c.name}`,
        dotColor: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [snapshot.characters]);

  const rightCharOptions = useMemo<GlassSelectOption[]>(() => {
    return [
      { value: '', label: 'Right: (None)', dotColor: '#64748b' },
      ...snapshot.characters.map((c) => ({
        value: String(c.id),
        label: `R: ${c.name}`,
        dotColor: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [snapshot.characters]);

  const inputCls =
    'h-8 px-2.5 rounded-lg bg-[#040814]/90 border border-white/10 focus:border-cyan-400/60 focus:outline-none text-xs text-slate-100';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Cutscene List */}
      <div className="lg:col-span-3 glass-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
            Cutscenes ({snapshot.cutscenes.length})
          </h3>
          <button
            type="button"
            onClick={startNewCutscene}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            <IconPlus size={11} /> New
          </button>
        </div>

        <div className="flex flex-col gap-1.5 max-h-[560px] overflow-y-auto pr-1">
          {snapshot.cutscenes.map((cs) => (
            <button
              key={cs.id}
              type="button"
              onClick={() => {
                setSelectedId(cs.id);
                setMsg(null);
                setErr(null);
              }}
              className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                cs.id === selectedId
                  ? 'bg-cyan-500/14 border-cyan-400/70'
                  : 'bg-white/[0.02] border-white/[0.08] hover:bg-white/[0.06]'
              }`}
            >
              <div className="font-display text-xs font-bold uppercase text-white truncate">
                {cs.title}
              </div>
              <div className="text-[10px] font-mono text-slate-400 truncate mt-0.5">
                {cs.slug} · {cs.beats.length} beats
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Right: Sequencer Editor */}
      <div className="lg:col-span-9 flex flex-col gap-4">
        {err && (
          <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/45 text-rose-200 text-xs font-mono">
            {err}
          </div>
        )}
        {msg && (
          <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-400/45 text-emerald-200 text-xs font-mono">
            {msg}
          </div>
        )}

        {draft ? (
          <>
            <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
                  Cutscene Metadata &amp; Live Stage Preview
                </h3>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewStartBeatIdx(0);
                      setPreviewOpen(true);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    ▶ Live Preview
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleSave}
                    className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
                  >
                    Save Cutscene
                  </button>
                  {draft.id > 0 && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDelete}
                      className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 border border-rose-400/40 text-rose-300 text-xs cursor-pointer"
                    >
                      <IconTrash size={13} />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Slug</span>
                  <input
                    value={draft.slug}
                    onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                    className={inputCls}
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-3">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Title</span>
                  <input
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                    className={inputCls}
                  />
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Default Backdrop</span>
                  <div className="flex gap-1.5">
                    <input
                      list="backdrop-presets"
                      value={draft.defaultBackdropPath}
                      onChange={(e) => setDraft({ ...draft, defaultBackdropPath: e.target.value })}
                      placeholder="nebula_cyan or /assets/narrative/backdrops/..."
                      className={`${inputCls} flex-1 min-w-0`}
                    />
                    <datalist id="backdrop-presets">
                      {BACKDROP_PRESETS.map((b) => (
                        <option key={b} value={b} />
                      ))}
                    </datalist>
                    <button
                      type="button"
                      onClick={() => setPickerTarget({ kind: 'backdrop' })}
                      className="px-2.5 h-8 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-[10px] font-mono font-bold uppercase shrink-0 cursor-pointer"
                    >
                      Choose Backdrop
                    </button>
                  </div>
                </label>
                <label className="flex flex-col gap-1 sm:col-span-2">
                  <span className="text-[10px] font-mono uppercase text-slate-400">Cutscene Music Track</span>
                  <div className="flex gap-1.5">
                    <input
                      list="music-presets"
                      value={draft.musicTrack}
                      onChange={(e) => setDraft({ ...draft, musicTrack: e.target.value })}
                      placeholder="pit, boss, or /assets/narrative/music/..."
                      className={`${inputCls} flex-1 min-w-0`}
                    />
                    <datalist id="music-presets">
                      <option value="pit" />
                      <option value="boss" />
                    </datalist>
                    <button
                      type="button"
                      onClick={() => setPickerTarget({ kind: 'music' })}
                      className="px-2.5 h-8 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/50 text-purple-200 text-[10px] font-mono font-bold uppercase shrink-0 cursor-pointer"
                    >
                      Choose Music Track
                    </button>
                  </div>
                </label>
              </div>
            </section>

            {/* Ordered Beats */}
            <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
                  Ordered Dialogue Beats ({draft.beats.length})
                </h3>
                <button
                  type="button"
                  onClick={addBeat}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/45 text-cyan-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
                >
                  <IconPlus size={11} /> Add Beat
                </button>
              </div>

              <div className="flex flex-col gap-3">
                {draft.beats.map((beat, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-xl bg-[#040814]/85 border border-white/10 flex flex-col gap-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/45 text-amber-200 text-[10px] font-mono font-bold">
                          BEAT #{idx + 1}
                        </span>
                        <div className="inline-flex rounded-lg overflow-hidden border border-white/15 text-[10px] font-mono">
                          <button
                            type="button"
                            onClick={() => updateBeat(idx, { activeSide: 'left' })}
                            className={`px-2.5 py-0.5 uppercase cursor-pointer ${
                              beat.activeSide === 'left'
                                ? 'bg-emerald-400 text-slate-950 font-bold'
                                : 'bg-white/5 text-slate-400'
                            }`}
                          >
                            Left Speaks
                          </button>
                          <button
                            type="button"
                            onClick={() => updateBeat(idx, { activeSide: 'right' })}
                            className={`px-2.5 py-0.5 uppercase cursor-pointer ${
                              beat.activeSide === 'right'
                                ? 'bg-cyan-400 text-slate-950 font-bold'
                                : 'bg-white/5 text-slate-400'
                            }`}
                          >
                            Right Speaks
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1">
                        {(() => {
                          const cueObj = parseCueObject(cueTextByIdx[idx]);
                          const summary = formatFramingSummary(cueObj);
                          return (
                            <>
                              {summary && (
                                <span className="px-1.5 py-0.5 rounded bg-cyan-500/12 border border-cyan-400/35 text-cyan-200 text-[9px] font-mono">
                                  {summary}
                                </span>
                              )}
                              {beat.leftCharacterId && (
                                <button
                                  type="button"
                                  onClick={() => toggleBeatFlip(idx, 'left')}
                                  title="Flip Left Sprite Horizontally"
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono cursor-pointer ${
                                    cueObj.leftFraming?.flipX
                                      ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200'
                                      : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                                  }`}
                                >
                                  L ⇄
                                </button>
                              )}
                              {beat.rightCharacterId && (
                                <button
                                  type="button"
                                  onClick={() => toggleBeatFlip(idx, 'right')}
                                  title="Flip Right Sprite Horizontally"
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-mono cursor-pointer ${
                                    cueObj.rightFraming?.flipX === false
                                      ? 'bg-cyan-500/20 border-cyan-400/55 text-cyan-200'
                                      : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                                  }`}
                                >
                                  R ⇄
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  setPreviewStartBeatIdx(idx);
                                  setPreviewOpen(true);
                                }}
                                title="Open Live Preview at this beat with interactive Scale / X-Y Offset / Flip sliders"
                                className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
                              >
                                Frame Beat
                              </button>
                            </>
                          );
                        })()}
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveBeat(idx, -1)}
                          className="px-2 py-0.5 rounded bg-white/10 disabled:opacity-30 text-[10px] font-mono cursor-pointer"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === draft.beats.length - 1}
                          onClick={() => moveBeat(idx, 1)}
                          className="px-2 py-0.5 rounded bg-white/10 disabled:opacity-30 text-[10px] font-mono cursor-pointer"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => removeBeat(idx)}
                          className="px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 text-[10px] cursor-pointer"
                        >
                          <IconTrash size={11} />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-center">
                      <GlassSelect
                        value={beat.leftCharacterId ? String(beat.leftCharacterId) : ''}
                        options={leftCharOptions}
                        onChange={(val) =>
                          updateBeat(idx, {
                            leftCharacterId: val ? Number(val) : null,
                          })
                        }
                        accent="emerald"
                        className="w-full"
                      />
                      <input
                        value={beat.leftExpression}
                        onChange={(e) => updateBeat(idx, { leftExpression: e.target.value })}
                        placeholder="Left expr (neutral)"
                        className={inputCls}
                      />
                      <GlassSelect
                        value={beat.rightCharacterId ? String(beat.rightCharacterId) : ''}
                        options={rightCharOptions}
                        onChange={(val) =>
                          updateBeat(idx, {
                            rightCharacterId: val ? Number(val) : null,
                          })
                        }
                        accent="cyan"
                        className="w-full"
                      />
                      <input
                        value={beat.rightExpression}
                        onChange={(e) => updateBeat(idx, { rightExpression: e.target.value })}
                        placeholder="Right expr (neutral)"
                        className={inputCls}
                      />
                    </div>

                    <textarea
                      rows={2}
                      value={beat.dialogueText}
                      onChange={(e) => updateBeat(idx, { dialogueText: e.target.value })}
                      placeholder="Dialogue text..."
                      className="w-full p-2.5 rounded-lg bg-[#050a18] border border-white/10 focus:border-cyan-400/60 focus:outline-none text-xs text-slate-100"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="flex items-center gap-1.5">
                        <input
                          list="studio-audio-list"
                          value={beat.audioPath}
                          onChange={(e) => updateBeat(idx, { audioPath: e.target.value })}
                          placeholder="Optional voice clip (/assets/narrative/voice/...)"
                          className={`${inputCls} flex-1 min-w-0`}
                        />
                        {beat.audioPath && (
                          <button
                            type="button"
                            onClick={() =>
                              narrativeAudio.playVoiceLine({
                                audioPath: beat.audioPath,
                                dialogueText: beat.dialogueText,
                                radioFilter: false,
                              })
                            }
                            title="Play voice clip"
                            className="px-2 h-8 rounded-lg bg-emerald-500/20 border border-emerald-400/45 text-emerald-200 text-[10px] font-mono cursor-pointer shrink-0"
                          >
                            ▶
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPickerTarget({ kind: 'beat-audio', beatIdx: idx })}
                          className="px-2.5 h-8 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/45 text-purple-200 text-[10px] font-mono font-bold uppercase cursor-pointer shrink-0"
                        >
                          Assign Voice Clip
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <input
                          value={cueTextByIdx[idx] ?? '{}'}
                          onChange={(e) =>
                            setCueTextByIdx((prev) => ({ ...prev, [idx]: e.target.value }))
                          }
                          placeholder='Stage cue JSON (e.g. {"radioFilter":true,"screenShake":true})'
                          className={`${inputCls} font-mono flex-1 min-w-0`}
                        />
                        <button
                          type="button"
                          onClick={() => setPickerTarget({ kind: 'beat-backdrop', beatIdx: idx })}
                          title="Assign per-beat backdropOverride"
                          className="px-2.5 h-8 rounded-lg bg-cyan-500/18 hover:bg-cyan-500/28 border border-cyan-400/45 text-cyan-200 text-[10px] font-mono font-bold uppercase cursor-pointer shrink-0"
                        >
                          Beat Backdrop
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <datalist id="studio-audio-list">
                {media.audioFiles.map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
            </section>
          </>
        ) : (
          <div className="glass-panel rounded-2xl p-10 text-center text-xs font-mono text-slate-400">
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
          }
        }}
        onClose={() => setPickerTarget(null)}
      />
    </div>
  );
};
