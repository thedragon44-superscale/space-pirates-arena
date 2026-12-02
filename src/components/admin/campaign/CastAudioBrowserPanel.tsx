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
import { NarrativeCharacter } from '../../../services/campaignService';
import { LoreNation } from '../../../services/spaService';
import { resolveNarrativeMediaUrl } from '../../../utils/mediaUrl';
import { FACTION_FRAME_THEMES, getFactionTheme, resolvePortraitPath } from '../../campaign/factionStyles';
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

  // New expression fields
  const [exprTag, setExprTag] = useState<string>('neutral');
  const [exprPath, setExprPath] = useState<string>('');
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

  const selectCharacter = (c: NarrativeCharacter | null) => {
    if (!c) {
      setSelectedCharId(0);
      setSlug('');
      setName('');
      setFactionId('');
      setFrameStyle('corsair');
      setVoiceProfile('standard_radio');
      setPortraitBasePath('/portraits/');
      return;
    }
    setSelectedCharId(c.id);
    setSlug(c.slug);
    setName(c.name);
    setFactionId(c.factionId ? String(c.factionId) : '');
    setFrameStyle(c.frameStyle || 'corsair');
    setVoiceProfile(c.voiceProfile || 'standard_radio');
    setPortraitBasePath(c.portraitBasePath || '');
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
      });
      onSnapshotUpdated(res.snapshot);
      setMsg(`Saved expression "${exprTag.trim()}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save expression');
    } finally {
      setBusy(false);
    }
  };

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
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-400">Faction (Lore Nation)</span>
              <select value={factionId} onChange={(e) => setFactionId(e.target.value)} className={inputCls}>
                <option value="">Free Corsair / Neutral</option>
                {nations.map((n) => (
                  <option key={n.nationId} value={n.nationId}>
                    {n.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-mono uppercase text-slate-400">Frame Style</span>
              <select value={frameStyle} onChange={(e) => setFrameStyle(e.target.value)} className={inputCls}>
                {FRAME_STYLES.map((st) => (
                  <option key={st} value={st}>
                    {FACTION_FRAME_THEMES[st].label} ({st})
                  </option>
                ))}
              </select>
            </label>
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
              {selectedChar.expressions.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-xl border border-white/10 bg-[#040814]/80 p-2 flex flex-col gap-1.5"
                >
                  <div className="aspect-[5/6] rounded-lg overflow-hidden bg-black/40 border border-white/5">
                    {ex.spritePath && (
                      <img
                        src={resolveNarrativeMediaUrl(ex.spritePath)}
                        alt={ex.expressionTag}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[11px] font-bold text-cyan-200 uppercase truncate">
                      {ex.expressionTag}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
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
              ))}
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
                Upsert Expr
              </button>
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
