// src/components/admin/campaign/CastAudioBrowserPanel.tsx
// Panel 1 of Admin Campaign Builder: Cast & Audio Browser
// Manage narrative_characters, narrative_expressions, portrait uploads, and .ogg/.opus voice clips.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { narrativeAudio } from '../../../audio/narrativeAudio';
import {
  CampaignAdminSnapshot,
  NarrativeAsset,
  StudioMediaListing,
  adminDeleteCharacter,
  adminDeleteExpression,
  adminListNarrativeAssets,
  adminSaveCharacter,
  adminSaveExpression,
} from '../../../services/campaignAdminService';
import {
  ExpressionFramingConfig,
  NarrativeCharacter,
  NarrativeExpression,
  SpriteFraming,
} from '../../../services/campaignService';
import { LoreNation } from '../../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import {
  FACTION_FRAME_THEMES,
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  getFactionTheme,
  mergeSpriteFraming,
  resolvePortraitPath,
} from '../../campaign/factionStyles';
import { GlassSelect, GlassSelectOption } from '../../common/GlassSelect';
import { IconPlus, IconTrash } from '../../common/TacticalIcons';
import { AssetDropzone } from './AssetDropzone';
import { MediaPickerModal } from './MediaPickerModal';

export interface CastAudioBrowserPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  nations: LoreNation[];
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh: () => void;
}

const FRAME_STYLES = Object.keys(FACTION_FRAME_THEMES);

export const CastAudioBrowserPanel: React.FC<CastAudioBrowserPanelProps> = ({
  snapshot,
  media,
  nations,
  onSnapshotUpdated,
  onMediaRefresh,
}) => {
  const [selectedCharId, setSelectedCharId] = useState<number>(snapshot.characters[0]?.id || 0);
  const [busy, setBusy] = useState<boolean>(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const selectedChar = useMemo<NarrativeCharacter | null>(
    () => snapshot.characters.find((c) => c.id === selectedCharId) || null,
    [snapshot.characters, selectedCharId]
  );

  // Character editor fields
  const [slug, setSlug] = useState<string>(selectedChar?.slug || '');
  const [name, setName] = useState<string>(selectedChar?.name || '');
  const [factionId, setFactionId] = useState<string>(
    selectedChar?.factionId ? String(selectedChar.factionId) : ''
  );
  const [frameStyle, setFrameStyle] = useState<string>(selectedChar?.frameStyle || 'corsair');
  const [voiceProfile, setVoiceProfile] = useState<string>(
    selectedChar?.voiceProfile || 'standard_radio'
  );
  const [portraitBasePath, setPortraitBasePath] = useState<string>(
    selectedChar?.portraitBasePath || ''
  );

  // Expression editor fields (including per-sprite framing for Full-Stage & Comms-HUD)
  const [exprTag, setExprTag] = useState<string>(
    selectedChar?.expressions[0]?.expressionTag || 'neutral'
  );
  const [exprPath, setExprPath] = useState<string>(
    selectedChar?.expressions[0]?.spritePath || ''
  );
  const [stageFraming, setStageFraming] = useState<SpriteFraming>(() =>
    mergeSpriteFraming(
      defaultSpriteFraming(false),
      selectedChar?.expressions[0]?.framingJson?.stage
    )
  );
  const [commsFraming, setCommsFraming] = useState<SpriteFraming>(() =>
    mergeSpriteFraming(
      defaultSpriteFraming(false),
      selectedChar?.expressions[0]?.framingJson?.comms
    )
  );
  const [framingTab, setFramingTab] = useState<'comms' | 'stage'>('comms');
  const [pickerOpen, setPickerOpen] = useState<'portrait' | 'voice' | null>(null);
  const [voiceAssets, setVoiceAssets] = useState<NarrativeAsset[]>([]);

  const loadVoiceAssets = useCallback(async () => {
    try {
      const list = await adminListNarrativeAssets('voice');
      setVoiceAssets(list);
    } catch {
      // non-fatal if migration 005 hasn't run yet
    }
  }, []);

  useEffect(() => {
    void loadVoiceAssets();
  }, [loadVoiceAssets]);

  const loadExpressionIntoEditor = (ex: NarrativeExpression | null) => {
    if (!ex) {
      setExprTag('neutral');
      setExprPath('');
      setStageFraming(defaultSpriteFraming(false));
      setCommsFraming(defaultSpriteFraming(false));
      return;
    }
    setExprTag(ex.expressionTag);
    setExprPath(ex.spritePath);
    const cfg = (ex.framingJson || {}) as ExpressionFramingConfig;
    setStageFraming(mergeSpriteFraming(defaultSpriteFraming(false), cfg.stage));
    setCommsFraming(mergeSpriteFraming(defaultSpriteFraming(false), cfg.comms));
  };

  const selectCharacter = (c: NarrativeCharacter | null) => {
    if (!c) {
      setSelectedCharId(0);
      setSlug('');
      setName('');
      setFactionId('');
      setFrameStyle('corsair');
      setVoiceProfile('standard_radio');
      setPortraitBasePath('/portraits/');
      loadExpressionIntoEditor(null);
      return;
    }
    setSelectedCharId(c.id);
    setSlug(c.slug);
    setName(c.name);
    setFactionId(c.factionId ? String(c.factionId) : '');
    setFrameStyle(c.frameStyle || 'corsair');
    setVoiceProfile(c.voiceProfile || 'standard_radio');
    setPortraitBasePath(c.portraitBasePath || '');
    loadExpressionIntoEditor(c.expressions[0] || null);
    setMsg(null);
    setErr(null);
  };

  const handleSaveCharacter = async () => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminSaveCharacter({
        id: selectedCharId > 0 ? selectedCharId : undefined,
        slug: slug.trim().toLowerCase(),
        name: name.trim(),
        factionId: factionId ? Number(factionId) : null,
        frameStyle,
        voiceProfile: voiceProfile.trim() || 'standard_radio',
        portraitBasePath: portraitBasePath.trim(),
      });
      onSnapshotUpdated(res.snapshot);
      setSelectedCharId(res.id);
      setMsg(`Saved character "${name.trim()}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save character');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCharacter = async (id: number) => {
    setBusy(true);
    setErr(null);
    try {
      const res = await adminDeleteCharacter(id);
      onSnapshotUpdated(res.snapshot);
      selectCharacter(res.snapshot.characters[0] || null);
      setMsg('Deleted character.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete character');
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpression = async () => {
    if (!selectedChar) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await adminSaveExpression({
        characterId: selectedChar.id,
        expressionTag: exprTag.trim().toLowerCase(),
        spritePath: exprPath.trim(),
        framingJson: {
          stage: {
            scale: Number(stageFraming.scale.toFixed(2)),
            offsetX: Math.round(stageFraming.offsetX),
            offsetY: Math.round(stageFraming.offsetY),
            flipX: Boolean(stageFraming.flipX),
          },
          comms: {
            scale: Number(commsFraming.scale.toFixed(2)),
            offsetX: Math.round(commsFraming.offsetX),
            offsetY: Math.round(commsFraming.offsetY),
            flipX: Boolean(commsFraming.flipX),
          },
        },
      });
      onSnapshotUpdated(res.snapshot);
      setMsg(`Saved expression "${exprTag.trim()}" with Stage & Comms-HUD framing.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save expression');
    } finally {
      setBusy(false);
    }
  };

  const activeFraming = framingTab === 'comms' ? commsFraming : stageFraming;
  const setActiveFraming = (patch: Partial<SpriteFraming>) => {
    if (framingTab === 'comms') {
      setCommsFraming((prev) => ({ ...prev, ...patch }));
    } else {
      setStageFraming((prev) => ({ ...prev, ...patch }));
    }
  };

  const hasCustomFraming = (cfg?: ExpressionFramingConfig): boolean => {
    if (!cfg) return false;
    const check = (f?: Partial<SpriteFraming>) =>
      Boolean(
        f &&
          ((typeof f.scale === 'number' && Math.abs(f.scale - 1) > 0.01) ||
            (typeof f.offsetX === 'number' && Math.abs(f.offsetX) > 0) ||
            (typeof f.offsetY === 'number' && Math.abs(f.offsetY) > 0) ||
            Boolean(f.flipX))
      );
    return check(cfg.stage) || check(cfg.comms);
  };

  const factionOptions = useMemo<GlassSelectOption[]>(() => {
    return [
      { value: '', label: 'Free Corsair / Neutral', dotColor: '#34d399' },
      ...nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        dotColor: n.accentColor || '#38bdf8',
      })),
    ];
  }, [nations]);

  const frameStyleOptions = useMemo<GlassSelectOption[]>(() => {
    return FRAME_STYLES.map((st) => ({
      value: st,
      label: `${FACTION_FRAME_THEMES[st].label} (${st})`,
      dotColor: FACTION_FRAME_THEMES[st].accentHex,
    }));
  }, []);

  const inputCls =
    'h-8 px-2.5 rounded-lg bg-[#040814]/90 border border-white/10 focus:border-amber-400/60 focus:outline-none text-xs text-slate-100';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Cast Roster */}
      <div className="lg:col-span-4 glass-panel rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
            Narrative Cast ({snapshot.characters.length})
          </h3>
          <button
            type="button"
            onClick={() => selectCharacter(null)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-emerald-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
          >
            <IconPlus size={11} /> New
          </button>
        </div>

        <div className="flex flex-col gap-2 max-h-[520px] overflow-y-auto pr-1">
          {snapshot.characters.map((c) => {
            const theme = getFactionTheme(c.frameStyle);
            const active = c.id === selectedCharId;
            const thumb = resolvePortraitPath(c, 'neutral');
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => selectCharacter(c)}
                className={`p-2.5 rounded-xl border text-left flex items-center gap-3 transition cursor-pointer ${
                  active
                    ? 'bg-amber-500/14 border-amber-400/70'
                    : 'bg-white/[0.02] border-white/[0.08] hover:bg-white/[0.06]'
                }`}
              >
                <div className={`w-11 h-12 rounded-lg overflow-hidden border shrink-0 bg-[#040814] ${theme.borderClass}`}>
                  {thumb && <img src={thumb} alt={c.name} className="w-full h-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm font-bold uppercase text-white truncate">
                    {c.name}
                  </div>
                  <div className="text-[10px] font-mono text-slate-400 truncate">
                    {c.slug} · {theme.label} · {c.expressions.length} expr
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Character & Expressions Editor + Audio Browser */}
      <div className="lg:col-span-8 flex flex-col gap-4">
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

        {/* Character Form */}
        <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
              {selectedCharId > 0 ? `Edit Character #${selectedCharId}` : 'Create New Character'}
            </h3>
            <div className="flex items-center gap-2">
              {selectedCharId > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDeleteCharacter(selectedCharId)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/40 text-rose-300 text-[10px] font-mono uppercase cursor-pointer"
                >
                  <IconTrash size={11} /> Delete
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={handleSaveCharacter}
                className="px-4 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                Save Character
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-400">Slug</span>
              <input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="mara_vey" className={inputCls} />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-400">Display Name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Capt. Mara Vey" className={inputCls} />
            </label>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-400">Faction (Lore Nation)</span>
              <GlassSelect
                value={factionId}
                options={factionOptions}
                onChange={setFactionId}
                accent="amber"
                className="w-full"
              />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-400">Frame Style</span>
              <GlassSelect
                value={frameStyle}
                options={frameStyleOptions}
                onChange={setFrameStyle}
                accent="amber"
                className="w-full"
              />
            </div>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-400">Voice Profile</span>
              <input
                value={voiceProfile}
                onChange={(e) => setVoiceProfile(e.target.value)}
                placeholder="tactical_xo_calm"
                className={inputCls}
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-400">Portrait Base Path</span>
              <input
                value={portraitBasePath}
                onChange={(e) => setPortraitBasePath(e.target.value)}
                placeholder="/portraits/mara_vey"
                className={inputCls}
              />
            </label>
          </div>
        </section>

        {/* Expression Sprites */}
        {selectedChar && (
          <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300 border-b border-white/[0.08] pb-2">
              Expression Sprites ({selectedChar.expressions.length})
            </h3>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {selectedChar.expressions.map((ex) => {
                const isEditing =
                  ex.expressionTag.toLowerCase().trim() === exprTag.toLowerCase().trim();
                const thumbFraming = mergeSpriteFraming(
                  defaultSpriteFraming(false),
                  ex.framingJson?.stage
                );
                const framed = hasCustomFraming(ex.framingJson);
                return (
                  <div
                    key={ex.id}
                    onClick={() => loadExpressionIntoEditor(ex)}
                    className={`rounded-xl border p-2 flex flex-col gap-1.5 cursor-pointer transition ${
                      isEditing
                        ? 'bg-emerald-500/12 border-emerald-400/70'
                        : 'bg-[#040814]/80 border-white/10 hover:border-white/25'
                    }`}
                  >
                    <div className="relative aspect-[5/6] rounded-lg overflow-hidden bg-black/40 border border-white/5">
                      {ex.spritePath && (
                        <img
                          src={resolveNarrativeMediaUrl(ex.spritePath)}
                          alt={ex.expressionTag}
                          style={buildSpriteTransformStyle(thumbFraming)}
                          className="w-full h-full object-cover object-top"
                        />
                      )}
                      {framed && (
                        <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/75 border border-cyan-400/50 text-[8px] font-mono font-bold uppercase text-cyan-200">
                          Framed
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-bold text-cyan-200 uppercase truncate">
                        {ex.expressionTag}
                      </span>
                      <button
                        type="button"
                        onClick={async (e) => {
                          e.stopPropagation();
                          const res = await adminDeleteExpression(ex.id);
                          onSnapshotUpdated(res.snapshot);
                        }}
                        className="text-rose-300 hover:text-rose-200 cursor-pointer"
                        title="Delete expression"
                      >
                        <IconTrash size={11} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-white/[0.07] grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <label className="sm:col-span-3 flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Expression Tag</span>
                <input
                  value={exprTag}
                  onChange={(e) => setExprTag(e.target.value)}
                  placeholder="neutral / alert / smirk"
                  className={inputCls}
                />
              </label>
              <label className="sm:col-span-5 flex flex-col gap-1">
                <span className="text-[10px] font-mono uppercase text-slate-400">Sprite Path</span>
                <input
                  list="studio-portraits-list"
                  value={exprPath}
                  onChange={(e) => setExprPath(e.target.value)}
                  placeholder="/assets/narrative/portraits/..."
                  className={inputCls}
                />
                <datalist id="studio-portraits-list">
                  {media.portraits.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </label>
              <button
                type="button"
                onClick={() => setPickerOpen('portrait')}
                className="sm:col-span-2 h-8 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-display text-[11px] font-bold uppercase cursor-pointer"
              >
                Choose Portrait
              </button>
              <button
                type="button"
                disabled={busy || !exprTag.trim() || !exprPath.trim()}
                onClick={handleAddExpression}
                className="sm:col-span-2 h-8 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-slate-950 font-display text-xs font-bold uppercase cursor-pointer"
              >
                Save Expr
              </button>
            </div>

            {/* Interactive Per-Sprite Framing Editor (Comms-HUD Corner Crop + Full-Stage Default) */}
            <div className="rounded-xl border border-cyan-400/25 bg-[#040917]/90 p-3 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
                <div>
                  <div className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
                    Sprite Framing · &quot;{exprTag || 'neutral'}&quot;
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    Frame head-and-shoulders for the compact Comms-HUD corner box or full-body default for cutscenes using the same sprite file.
                  </div>
                </div>
                <div className="inline-flex rounded-lg overflow-hidden border border-white/15 text-[10px] font-mono">
                  <button
                    type="button"
                    onClick={() => setFramingTab('comms')}
                    className={`px-2.5 py-1 uppercase cursor-pointer ${
                      framingTab === 'comms'
                        ? 'bg-emerald-400 text-slate-950 font-bold'
                        : 'bg-white/5 text-slate-300'
                    }`}
                  >
                    Comms-HUD Crop
                  </button>
                  <button
                    type="button"
                    onClick={() => setFramingTab('stage')}
                    className={`px-2.5 py-1 uppercase cursor-pointer ${
                      framingTab === 'stage'
                        ? 'bg-cyan-400 text-slate-950 font-bold'
                        : 'bg-white/5 text-slate-300'
                    }`}
                  >
                    Full-Stage Default
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                {/* Live Side-by-Side Previews */}
                <div className="md:col-span-5 flex items-end justify-center gap-3 p-2.5 rounded-xl bg-black/40 border border-white/10">
                  {/* Comms-HUD Corner Window Mockup */}
                  <button
                    type="button"
                    onClick={() => setFramingTab('comms')}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-lg border transition cursor-pointer ${
                      framingTab === 'comms'
                        ? 'border-emerald-400/80 bg-emerald-500/10'
                        : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                    }`}
                  >
                    <div
                      className={`w-16 h-20 rounded-lg overflow-hidden border bg-[#060c1a] ${
                        getFactionTheme(frameStyle).borderClass
                      }`}
                    >
                      {exprPath ? (
                        <img
                          src={resolveNarrativeMediaUrl(exprPath)}
                          alt="Comms-HUD framing preview"
                          style={buildSpriteTransformStyle(commsFraming)}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[9px] font-mono text-slate-500">
                          HUD
                        </div>
                      )}
                    </div>
                    <span className="text-[9px] font-mono uppercase text-emerald-200">
                      Comms-HUD
                    </span>
                  </button>

                  {/* Full-Stage Cutscene Frame Mockup */}
                  <button
                    type="button"
                    onClick={() => setFramingTab('stage')}
                    className={`flex flex-col items-center gap-1 p-1.5 rounded-lg border transition cursor-pointer ${
                      framingTab === 'stage'
                        ? 'border-cyan-400/80 bg-cyan-500/10'
                        : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                    }`}
                  >
                    <div
                      className={`w-28 h-36 rounded-lg overflow-hidden border bg-[#060c1a] ${
                        getFactionTheme(frameStyle).borderClass
                      }`}
                    >
                      {exprPath ? (
                        <img
                          src={resolveNarrativeMediaUrl(exprPath)}
                          alt="Full-Stage framing preview"
                          style={buildSpriteTransformStyle(stageFraming)}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[9px] font-mono text-slate-500">
                          STAGE
                        </div>
                      )}
                    </div>
                    <span className="text-[9px] font-mono uppercase text-cyan-200">
                      Full-Stage
                    </span>
                  </button>
                </div>

                {/* Sliders + Presets */}
                <div className="md:col-span-7 flex flex-col gap-2">
                  <label className="flex flex-col gap-0.5">
                    <div className="flex justify-between text-[10px] font-mono text-slate-300">
                      <span>Scale (Zoom)</span>
                      <span className="text-cyan-300">{activeFraming.scale.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={3.0}
                      step={0.05}
                      value={activeFraming.scale}
                      onChange={(e) => setActiveFraming({ scale: Number(e.target.value) })}
                      className="w-full accent-cyan-400 cursor-pointer"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex flex-col gap-0.5">
                      <div className="flex justify-between text-[10px] font-mono text-slate-300">
                        <span>X Offset</span>
                        <span className="text-cyan-300">{Math.round(activeFraming.offsetX)}%</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={1}
                        value={Math.round(activeFraming.offsetX)}
                        onChange={(e) => setActiveFraming({ offsetX: Number(e.target.value) })}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </label>

                    <label className="flex flex-col gap-0.5">
                      <div className="flex justify-between text-[10px] font-mono text-slate-300">
                        <span>Y Offset</span>
                        <span className="text-cyan-300">{Math.round(activeFraming.offsetY)}%</span>
                      </div>
                      <input
                        type="range"
                        min={-100}
                        max={100}
                        step={1}
                        value={Math.round(activeFraming.offsetY)}
                        onChange={(e) => setActiveFraming({ offsetY: Number(e.target.value) })}
                        className="w-full accent-cyan-400 cursor-pointer"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveFraming({ flipX: !activeFraming.flipX })}
                      className={`px-2.5 py-1 rounded-lg border text-[10px] font-mono font-bold uppercase cursor-pointer ${
                        activeFraming.flipX
                          ? 'bg-amber-400/20 border-amber-400/65 text-amber-200'
                          : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                      }`}
                    >
                      ⇄ Flip {activeFraming.flipX ? 'ON' : 'OFF'}
                    </button>

                    {framingTab === 'comms' ? (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveFraming({ scale: 1.9, offsetX: 0, offsetY: 34 })
                          }
                          className="px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-emerald-200 text-[10px] font-mono cursor-pointer"
                        >
                          Full-Body → Headshot
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveFraming({ scale: 1.35, offsetX: 0, offsetY: 16 })
                          }
                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-[10px] font-mono cursor-pointer"
                        >
                          Chest Bust
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveFraming({ scale: 1.15, offsetX: 0, offsetY: 8 })
                          }
                          className="px-2 py-1 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono cursor-pointer"
                        >
                          3/4 Standing
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setActiveFraming({ scale: 1.45, offsetX: 0, offsetY: 22 })
                          }
                          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 text-[10px] font-mono cursor-pointer"
                        >
                          Dramatic Close-Up
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => setActiveFraming(defaultSpriteFraming(false))}
                      className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-400 text-[10px] font-mono cursor-pointer"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.06]">
              <AssetDropzone
                category="portrait"
                compact
                defaultTags={selectedChar ? [selectedChar.slug, selectedChar.frameStyle] : []}
                onUploaded={(uploaded) => {
                  if (uploaded[0]) {
                    setExprPath(uploaded[0].filePath);
                    setMsg(`Uploaded portrait "${uploaded[0].label}" — click Upsert Expr to assign.`);
                  }
                  onMediaRefresh();
                }}
              />
            </div>
          </section>
        )}

        {/* Voice Audio Library (.ogg / .opus) */}
        <section className="glass-panel rounded-2xl p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] pb-2">
            <div>
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-purple-300">
                Voice &amp; Audio Registry ({voiceAssets.length} uploaded · {media.audioFiles.length} bundled)
              </h3>
              <p className="text-[10px] font-mono text-slate-400">
                Batch drop .ogg / .opus / .wav / .mp3 voice clips and audition clean or with tactical radio squelch.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen('voice')}
              className="px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/45 text-purple-200 text-[10px] font-mono font-bold uppercase cursor-pointer"
            >
              Open Media Library
            </button>
          </div>

          <AssetDropzone
            category="voice"
            compact
            defaultTags={selectedChar ? [selectedChar.slug, selectedChar.frameStyle] : []}
            onUploaded={(uploaded) => {
              void loadVoiceAssets();
              onMediaRefresh();
              setMsg(`Uploaded ${uploaded.length} voice clip(s) to narrative registry.`);
            }}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
            {voiceAssets.map((asset) => (
              <div
                key={`reg-${asset.id}`}
                className="px-3 py-2 rounded-lg bg-[#040814]/85 border border-purple-400/25 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-display text-xs font-bold text-white truncate">
                    {asset.label}
                  </div>
                  <div className="font-mono text-[10px] text-slate-400 truncate">
                    {asset.durationMs ? `${(asset.durationMs / 1000).toFixed(1)}s · ` : ''}
                    {asset.filePath}
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      narrativeAudio.playVoiceLine({
                        audioPath: asset.filePath,
                        dialogueText: asset.label,
                        radioFilter: false,
                      })
                    }
                    className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono cursor-pointer"
                  >
                    Clean
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      narrativeAudio.playVoiceLine({
                        audioPath: asset.filePath,
                        dialogueText: asset.label,
                        radioFilter: true,
                      })
                    }
                    className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-mono cursor-pointer"
                  >
                    Radio
                  </button>
                </div>
              </div>
            ))}
            {media.audioFiles.map((file) => (
              <div
                key={file}
                className="px-3 py-2 rounded-lg bg-[#040814]/80 border border-white/10 flex items-center justify-between gap-2"
              >
                <span className="font-mono text-[11px] text-slate-200 truncate">{file}</span>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      narrativeAudio.playVoiceLine({
                        audioPath: file,
                        dialogueText: file,
                        radioFilter: false,
                      })
                    }
                    className="px-2 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 text-[10px] font-mono cursor-pointer"
                  >
                    Clean
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      narrativeAudio.playVoiceLine({
                        audioPath: file,
                        dialogueText: file,
                        radioFilter: true,
                      })
                    }
                    className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/40 text-amber-200 text-[10px] font-mono cursor-pointer"
                  >
                    Radio
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <MediaPickerModal
        open={pickerOpen !== null}
        initialCategory={pickerOpen || 'portrait'}
        title={pickerOpen === 'portrait' ? 'Choose Character Portrait Sprite' : 'Browse Voice Clips'}
        currentValue={pickerOpen === 'portrait' ? exprPath : undefined}
        onSelect={(asset) => {
          if (pickerOpen === 'portrait') {
            setExprPath(asset.filePath);
            setMsg(`Selected portrait "${asset.label}" — click Upsert Expr to save.`);
          } else {
            narrativeAudio.playVoiceLine({
              audioPath: asset.filePath,
              dialogueText: asset.label,
              radioFilter: true,
            });
          }
          void loadVoiceAssets();
        }}
        onClose={() => setPickerOpen(null)}
      />
    </div>
  );
};
