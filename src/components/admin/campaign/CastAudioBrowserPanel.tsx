// src/components/admin/campaign/CastAudioBrowserPanel.tsx
// Panel 1 of Admin Campaign Builder: Cast & Audio Browser
// Manage narrative_characters, narrative_expressions, portrait uploads, and .ogg/.opus voice clips.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FlipHorizontal2,
  FolderOpen,
  Image as ImageIcon,
  ImageOff,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  Volume2,
} from 'lucide-react';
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
import { resolveNarrativeMediaUrl, withMediaRetryParam } from '../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import {
  FACTION_FRAME_THEMES,
  buildSpriteTransformStyle,
  defaultSpriteFraming,
  getFactionTheme,
  mergeSpriteFraming,
  resolvePortraitPath,
} from '../../campaign/factionStyles';
import { AssetDropzone } from './AssetDropzone';
import { TacticalSelect, type TacticalSelectOption } from '@/components/ui/tactical';
import { MediaPickerModal } from './MediaPickerModal';

export interface CastAudioBrowserPanelProps {
  snapshot: CampaignAdminSnapshot;
  media: StudioMediaListing;
  nations: LoreNation[];
  onSnapshotUpdated: (next: CampaignAdminSnapshot) => void;
  onMediaRefresh: () => void;
}

const FRAME_STYLES = Object.keys(FACTION_FRAME_THEMES);
const NEUTRAL_FACTION_SENTINEL = '__neutral__';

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
    selectedChar?.expressions?.[0]?.expressionTag || 'neutral'
  );
  const [exprPath, setExprPath] = useState<string>(
    selectedChar?.expressions?.[0]?.spritePath || ''
  );
  const [stageFraming, setStageFraming] = useState<SpriteFraming>(() =>
    mergeSpriteFraming(
      defaultSpriteFraming(false),
      selectedChar?.expressions?.[0]?.framingJson?.stage
    )
  );
  const [commsFraming, setCommsFraming] = useState<SpriteFraming>(() =>
    mergeSpriteFraming(
      defaultSpriteFraming(false),
      selectedChar?.expressions?.[0]?.framingJson?.comms
    )
  );
  const [framingTab, setFramingTab] = useState<'comms' | 'stage'>('comms');
  const [pickerOpen, setPickerOpen] = useState<'portrait' | 'voice' | null>(null);
  const [swapTargetExpr, setSwapTargetExpr] = useState<NarrativeExpression | null>(null);
  const [portraitAssets, setPortraitAssets] = useState<NarrativeAsset[]>([]);
  const [voiceAssets, setVoiceAssets] = useState<NarrativeAsset[]>([]);
  const [brokenImgByKey, setBrokenImgByKey] = useState<Record<string, string>>({});
  const [imgRetryByKey, setImgRetryByKey] = useState<Record<string, number>>({});
  const [previewImgErrorUrl, setPreviewImgErrorUrl] = useState<string | null>(null);
  const [previewRetryNonce, setPreviewRetryNonce] = useState<number>(0);

  useEffect(() => {
    setPreviewImgErrorUrl(null);
    setPreviewRetryNonce(0);
  }, [exprPath]);

  useEffect(() => {
    setBrokenImgByKey({});
  }, [snapshot.characters]);

  const loadRegistryAssets = useCallback(async () => {
    try {
      const [portraits, voices] = await Promise.all([
        adminListNarrativeAssets('portrait'),
        adminListNarrativeAssets('voice'),
      ]);
      setPortraitAssets(portraits);
      setVoiceAssets(voices);
    } catch {
      // non-fatal if migration 005 hasn't run yet
    }
  }, []);

  useEffect(() => {
    void loadRegistryAssets();
  }, [loadRegistryAssets]);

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
      setPortraitBasePath('');
      loadExpressionIntoEditor(null);
      return;
    }
    const exprs = Array.isArray(c.expressions) ? c.expressions : [];
    setSelectedCharId(c.id);
    setSlug(c.slug);
    setName(c.name);
    setFactionId(c.factionId ? String(c.factionId) : '');
    setFrameStyle(c.frameStyle || 'corsair');
    setVoiceProfile(c.voiceProfile || 'standard_radio');
    setPortraitBasePath(c.portraitBasePath || '');
    loadExpressionIntoEditor(exprs[0] || null);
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

  const saveExpressionRecord = async (opts: {
    tag: string;
    spritePath: string;
    stage: SpriteFraming;
    comms: SpriteFraming;
    successMessage?: string;
  }) => {
    if (!selectedChar) return;
    const cleanTag = opts.tag.trim().toLowerCase() || 'neutral';
    const cleanPath = opts.spritePath.trim();
    if (!cleanPath) return;

    setBusy(true);
    setErr(null);
    try {
      const res = await adminSaveExpression({
        characterId: selectedChar.id,
        expressionTag: cleanTag,
        spritePath: cleanPath,
        framingJson: {
          stage: {
            scale: Number(opts.stage.scale.toFixed(2)),
            offsetX: Math.round(opts.stage.offsetX),
            offsetY: Math.round(opts.stage.offsetY),
            flipX: Boolean(opts.stage.flipX),
          },
          comms: {
            scale: Number(opts.comms.scale.toFixed(2)),
            offsetX: Math.round(opts.comms.offsetX),
            offsetY: Math.round(opts.comms.offsetY),
            flipX: Boolean(opts.comms.flipX),
          },
        },
      });
      onSnapshotUpdated(res.snapshot);
      setExprTag(cleanTag);
      setExprPath(cleanPath);
      setMsg(
        opts.successMessage ||
          `Saved expression "${cleanTag}" with Stage & Comms-HUD framing.`
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to save expression');
    } finally {
      setBusy(false);
    }
  };

  const handleAddExpression = async () => {
    await saveExpressionRecord({
      tag: exprTag,
      spritePath: exprPath,
      stage: stageFraming,
      comms: commsFraming,
    });
  };

  const handleDeleteExpression = async (ex: NarrativeExpression) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      const res = await adminDeleteExpression(ex.id);
      onSnapshotUpdated(res.snapshot);
      const updatedChar = res.snapshot.characters.find((c) => c.id === selectedCharId) || null;
      const remaining = Array.isArray(updatedChar?.expressions) ? updatedChar.expressions : [];
      if (ex.expressionTag.toLowerCase().trim() === exprTag.toLowerCase().trim()) {
        loadExpressionIntoEditor(remaining[0] || null);
      }
      setMsg(`Deleted expression "${ex.expressionTag}".`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to delete expression');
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

  const factionOptions = useMemo<TacticalSelectOption[]>(() => {
    return [
      { value: NEUTRAL_FACTION_SENTINEL, label: 'Free Corsair / Neutral', dotColor: '#34d399' },
      ...nations.map((n) => ({
        value: String(n.nationId),
        label: n.name,
        dotColor: n.accentColor || '#38bdf8',
      })),
    ];
  }, [nations]);

  const frameStyleOptions = useMemo<TacticalSelectOption[]>(() => {
    return FRAME_STYLES.map((st) => ({
      value: st,
      label: `${FACTION_FRAME_THEMES[st].label} (${st})`,
      dotColor: FACTION_FRAME_THEMES[st].accentHex,
    }));
  }, []);

  const inputCls =
    'h-8 rounded-none px-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-amber)] text-xs text-[var(--spa-text-primary)]';

  return (
    <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Left: Cast Roster (Independent Scroll) */}
      <div className="lg:col-span-4 min-h-0 bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] spa-chamfer-sm p-4 flex flex-col gap-3 overflow-hidden">
        <div className="shrink-0 flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-2">
          <h3 className="font-display text-sm font-bold uppercase tracking-wider text-amber-300">
            Narrative Cast ({snapshot.characters.length})
          </h3>
          <Button
            type="button"
            size="xs"
            variant="outline"
            onClick={() => selectCharacter(null)}
            className="bg-emerald-500/20 hover:bg-emerald-500/30 border-emerald-400/45 text-emerald-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
          >
            <Plus className="size-3" />
            <span>New</span>
          </Button>
        </div>

        <ScrollArea className="flex-1 min-h-0 pr-1">
          <div className="flex flex-col gap-2">
            {snapshot.characters.map((c) => {
              const theme = getFactionTheme(c.frameStyle);
              const active = c.id === selectedCharId;
              const thumb = resolvePortraitPath(c, 'neutral');
              const rosterKey = `char-${c.id}`;
              const rosterBroken = Boolean(brokenImgByKey[rosterKey]);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => selectCharacter(c)}
                  className={cn(
                    'p-2.5 rounded-none border text-left flex items-center gap-3 transition-colors duration-75 ease-linear cursor-pointer',
                    active
                      ? 'bg-[var(--spa-amber)]/14 border-[var(--spa-amber)]/75'
                      : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)] hover:bg-[var(--spa-surface-smoked-hover)]'
                  )}
                >
                  <div
                    className={cn(
                      'w-11 h-12 rounded-none overflow-hidden border shrink-0 bg-[#040814]',
                      rosterBroken ? 'border-rose-400/60 bg-rose-950/35' : theme.borderClass
                    )}
                  >
                    {thumb && !rosterBroken ? (
                      <img
                        src={thumb}
                        alt={c.name}
                        onError={() =>
                          setBrokenImgByKey((prev) => ({ ...prev, [rosterKey]: thumb }))
                        }
                        className="w-full h-full object-cover"
                      />
                    ) : rosterBroken ? (
                      <div
                        title={`Image failed to load: ${brokenImgByKey[rosterKey]}`}
                        className="w-full h-full flex items-center justify-center text-rose-300"
                      >
                        <ImageOff className="size-4" />
                      </div>
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-display text-xs font-extrabold uppercase text-slate-500">
                        {(c.name.trim().split(/\s+/).slice(-1)[0] || c.slug || '?').slice(0, 2)}
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-sm font-bold uppercase text-white truncate">
                      {c.name}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400 truncate">
                      {c.slug} · {theme.label} · {(c.expressions || []).length} expr
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </ScrollArea>
      </div>

      {/* Right: Character & Expressions Editor + Audio Browser (Independent Scroll) */}
      <div className="lg:col-span-8 min-h-0 overflow-y-auto pr-1 flex flex-col gap-4">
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

        {/* Character Form */}
        <section className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-2">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-cyan-300">
              {selectedCharId > 0 ? `Edit Character #${selectedCharId}` : 'Create New Character'}
            </h3>
            <div className="flex items-center gap-2">
              {selectedCharId > 0 && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={busy}
                  onClick={() => handleDeleteCharacter(selectedCharId)}
                  className="bg-rose-500/15 hover:bg-rose-500/25 border-rose-400/40 text-rose-300 font-mono text-[10px] uppercase cursor-pointer"
                >
                  <Trash2 className="size-3" />
                  <span>Delete</span>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={handleSaveCharacter}
                className="h-8 px-4 bg-amber-400 hover:bg-amber-300 text-slate-950 font-display text-xs font-extrabold uppercase tracking-wider cursor-pointer"
              >
                <Save className="size-3.5" />
                <span>Save Character</span>
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">Slug</Label>
              <Input
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="mara_vey"
                className={cn(inputCls, 'font-mono')}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">Display Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Capt. Mara Vey"
                className={inputCls}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">
                Faction (Lore Nation)
              </Label>
              <TacticalSelect accent="amber"
                value={factionId || NEUTRAL_FACTION_SENTINEL}
                options={factionOptions}
                onValueChange={(val) => setFactionId(val === NEUTRAL_FACTION_SENTINEL ? '' : val)}
                ariaLabel="Character Faction"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">Frame Style</Label>
              <TacticalSelect accent="amber"
                value={frameStyle}
                options={frameStyleOptions}
                onValueChange={setFrameStyle}
                ariaLabel="Character Frame Style"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">Voice Profile</Label>
              <Input
                value={voiceProfile}
                onChange={(e) => setVoiceProfile(e.target.value)}
                placeholder="tactical_xo_calm"
                className={cn(inputCls, 'font-mono')}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label className="text-[10px] font-mono uppercase text-slate-400">
                Portrait Base Path (Optional)
              </Label>
              <Input
                value={portraitBasePath}
                onChange={(e) => setPortraitBasePath(e.target.value)}
                placeholder="Optional (leave blank for uploaded sprites)"
                className={cn(inputCls, 'font-mono')}
              />
            </div>
          </div>
        </section>

        {/* Expression Sprites */}
        {selectedChar && (
          <section className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
            <h3 className="font-display text-sm font-bold uppercase tracking-wider text-emerald-300 border-b border-[var(--spa-border-dim)] pb-2">
              Expression Sprites ({(selectedChar.expressions || []).length})
            </h3>

            {(selectedChar.expressions || []).length === 0 ? (
              <div className="p-3 rounded-none bg-[#040814]/80 border border-dashed border-white/12 text-[11px] font-mono text-slate-400">
                No expression sprites assigned yet. Upload a portrait below or click{' '}
                <span className="text-cyan-300 font-bold">Portrait</span> to assign one to{' '}
                <span className="text-emerald-300 font-bold">{exprTag || 'neutral'}</span>.
              </div>
            ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {(selectedChar.expressions || []).map((ex) => {
                const isEditing =
                  ex.expressionTag.toLowerCase().trim() === exprTag.toLowerCase().trim();
                const thumbFraming = mergeSpriteFraming(
                  defaultSpriteFraming(false),
                  ex.framingJson?.stage
                );
                const framed = hasCustomFraming(ex.framingJson);
                const exprKey = `expr-${ex.id}`;
                const exprBaseUrl = resolveNarrativeMediaUrl(ex.spritePath);
                const exprSrc = withMediaRetryParam(exprBaseUrl, imgRetryByKey[exprKey] || 0);
                const exprBrokenUrl = brokenImgByKey[exprKey];
                return (
                  <div
                    key={ex.id}
                    onClick={() => loadExpressionIntoEditor(ex)}
                    className={cn(
                      'rounded-none border p-2 flex flex-col gap-1.5 cursor-pointer transition-colors',
                      isEditing
                        ? 'bg-[var(--spa-emerald)]/12 border-[var(--spa-emerald)]/75'
                        : exprBrokenUrl
                        ? 'bg-[var(--spa-surface-well)] border-[var(--spa-danger)]/55'
                        : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
                    )}
                  >
                    <div className="relative aspect-[5/6] rounded-none overflow-hidden bg-black/40 border border-white/5">
                      {ex.spritePath && exprBrokenUrl ? (
                        <div className="w-full h-full bg-rose-950/35 p-2 flex flex-col items-center justify-center text-center gap-1">
                          <ImageOff className="size-4 text-rose-300 shrink-0" />
                          <span className="font-mono text-[9px] font-bold uppercase text-rose-200">
                            Load Failed
                          </span>
                          <span
                            title={exprBrokenUrl}
                            className="w-full font-mono text-[8px] text-rose-200/80 truncate"
                          >
                            {exprBrokenUrl}
                          </span>
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              setBrokenImgByKey((prev) => {
                                const next = { ...prev };
                                delete next[exprKey];
                                return next;
                              });
                              setImgRetryByKey((prev) => ({
                                ...prev,
                                [exprKey]: (prev[exprKey] || 0) + 1,
                              }));
                            }}
                            className="mt-0.5 h-5 px-1.5 bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-100 font-mono text-[9px] uppercase cursor-pointer"
                          >
                            <RefreshCw className="size-2.5" />
                            <span>Retry</span>
                          </Button>
                        </div>
                      ) : ex.spritePath ? (
                        <img
                          src={exprSrc}
                          alt={ex.expressionTag}
                          onError={() =>
                            setBrokenImgByKey((prev) => ({
                              ...prev,
                              [exprKey]: exprBaseUrl || ex.spritePath,
                            }))
                          }
                          style={buildSpriteTransformStyle(thumbFraming)}
                          className="w-full h-full object-cover object-top"
                        />
                      ) : null}
                      {framed && (
                        <Badge
                          variant="outline"
                          className="absolute top-1 left-1 h-4 px-1.5 py-0 bg-black/80 border-cyan-400/50 text-[8px] font-mono font-bold uppercase text-cyan-200"
                        >
                          Framed
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-mono text-[11px] font-bold text-cyan-200 uppercase truncate">
                        {ex.expressionTag}
                      </span>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="ghost"
                                disabled={busy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  loadExpressionIntoEditor(ex);
                                  setSwapTargetExpr(ex);
                                  setPickerOpen('portrait');
                                }}
                                aria-label={`Swap image for ${ex.expressionTag}`}
                                className="size-5 text-cyan-300 hover:text-cyan-100 hover:bg-cyan-500/20 cursor-pointer"
                              />
                            }
                          >
                            <ImageIcon className="size-3" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Swap Portrait Image
                          </TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger
                            render={
                              <Button
                                type="button"
                                size="icon-xs"
                                variant="ghost"
                                disabled={busy}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteExpression(ex);
                                }}
                                aria-label={`Delete expression ${ex.expressionTag}`}
                                className="size-5 text-rose-300 hover:text-rose-200 hover:bg-rose-500/20 cursor-pointer"
                              />
                            }
                          >
                            <Trash2 className="size-3" />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="font-mono text-[10px]">
                            Delete Expression
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            )}

            <div className="pt-2 border-t border-[var(--spa-border-dim)] grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
              <div className="sm:col-span-3 flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Expression Tag
                </Label>
                <Input
                  value={exprTag}
                  onChange={(e) => setExprTag(e.target.value)}
                  placeholder="neutral / alert / smirk"
                  className={cn(inputCls, 'font-mono')}
                />
              </div>
              <div className="sm:col-span-5 flex flex-col gap-1">
                <Label className="text-[10px] font-mono uppercase text-slate-400">
                  Sprite Path
                </Label>
                <Input
                  list="studio-portraits-list"
                  value={exprPath}
                  onChange={(e) => setExprPath(e.target.value)}
                  placeholder="/assets/narrative/portraits/..."
                  className={cn(inputCls, 'font-mono')}
                />
                <datalist id="studio-portraits-list">
                  {portraitAssets.map((p) => (
                    <option key={p.id} value={p.filePath}>
                      {p.label}
                    </option>
                  ))}
                </datalist>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setSwapTargetExpr(null);
                  setPickerOpen('portrait');
                }}
                className="sm:col-span-2 h-8 bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400/50 text-cyan-200 font-display text-[11px] font-bold uppercase cursor-pointer"
              >
                <ImageIcon className="size-3" />
                <span>Portrait</span>
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy || !exprTag.trim() || !exprPath.trim()}
                onClick={handleAddExpression}
                className="sm:col-span-2 h-8 bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display text-xs font-bold uppercase cursor-pointer"
              >
                <Save className="size-3" />
                <span>Save Expr</span>
              </Button>
            </div>

            {/* Interactive Per-Sprite Framing Editor (Comms-HUD Corner Crop + Full-Stage Default) */}
            <div className="rounded-none border border-[var(--spa-cyan)]/35 bg-[var(--spa-surface-well)] p-3.5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
                <div>
                  <div className="font-display text-xs font-bold uppercase tracking-wider text-cyan-200">
                    Sprite Framing · &quot;{exprTag || 'neutral'}&quot;
                  </div>
                  <div className="text-[10px] font-mono text-slate-400">
                    Frame head-and-shoulders for the compact Comms-HUD corner box or full-body
                    default for cutscenes using the same sprite file.
                  </div>
                </div>
                <Tabs
                  value={framingTab}
                  onValueChange={(v) => setFramingTab(v as 'comms' | 'stage')}
                >
                  <TabsList className="h-7 rounded-none bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] p-0.5 gap-0.5">
                    <TabsTrigger
                      value="comms"
                      className="px-2.5 font-mono text-[10px] uppercase text-slate-300 data-active:bg-emerald-400 data-active:text-slate-950 font-bold cursor-pointer"
                    >
                      Comms-HUD Crop
                    </TabsTrigger>
                    <TabsTrigger
                      value="stage"
                      className="px-2.5 font-mono text-[10px] uppercase text-slate-300 data-active:bg-cyan-400 data-active:text-slate-950 font-bold cursor-pointer"
                    >
                      Full-Stage Default
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                {/* Live Side-by-Side Previews */}
                <div className="md:col-span-5 flex flex-col gap-2">
                  <div className="flex items-end justify-center gap-3 p-2.5 rounded-none bg-black/45 border border-white/10">
                    {/* Comms-HUD Corner Window Mockup */}
                    <button
                      type="button"
                      onClick={() => setFramingTab('comms')}
                      className={cn(
                        'flex flex-col items-center gap-1 p-1.5 rounded-none border transition-colors cursor-pointer',
                        framingTab === 'comms'
                          ? 'border-emerald-400/80 bg-emerald-500/10'
                          : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                      )}
                    >
                      <div
                        className={cn(
                          'w-16 h-20 rounded-none overflow-hidden border bg-[#060c1a]',
                          previewImgErrorUrl
                            ? 'border-rose-400/70 bg-rose-950/35'
                            : getFactionTheme(frameStyle).borderClass
                        )}
                      >
                        {exprPath && previewImgErrorUrl ? (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-0.5 text-rose-300">
                            <ImageOff className="size-4" />
                            <span className="text-[8px] font-mono uppercase">Error</span>
                          </div>
                        ) : exprPath ? (
                          <img
                            src={withMediaRetryParam(
                              resolveNarrativeMediaUrl(exprPath),
                              previewRetryNonce
                            )}
                            alt="Comms-HUD framing preview"
                            onError={() =>
                              setPreviewImgErrorUrl(resolveNarrativeMediaUrl(exprPath) || exprPath)
                            }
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
                      className={cn(
                        'flex flex-col items-center gap-1 p-1.5 rounded-none border transition-colors cursor-pointer',
                        framingTab === 'stage'
                          ? 'border-cyan-400/80 bg-cyan-500/10'
                          : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                      )}
                    >
                      <div
                        className={cn(
                          'w-28 h-36 rounded-none overflow-hidden border bg-[#060c1a]',
                          previewImgErrorUrl
                            ? 'border-rose-400/70 bg-rose-950/35'
                            : getFactionTheme(frameStyle).borderClass
                        )}
                      >
                        {exprPath && previewImgErrorUrl ? (
                          <div className="w-full h-full p-2 flex flex-col items-center justify-center text-center gap-1 text-rose-300">
                            <ImageOff className="size-5" />
                            <span className="text-[9px] font-mono font-bold uppercase text-rose-200">
                              Load Failed
                            </span>
                          </div>
                        ) : exprPath ? (
                          <img
                            src={withMediaRetryParam(
                              resolveNarrativeMediaUrl(exprPath),
                              previewRetryNonce
                            )}
                            alt="Full-Stage framing preview"
                            onError={() =>
                              setPreviewImgErrorUrl(resolveNarrativeMediaUrl(exprPath) || exprPath)
                            }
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

                  {previewImgErrorUrl && (
                    <div className="p-2 rounded-none bg-rose-500/14 border border-rose-400/45 flex items-center justify-between gap-2 text-[10px] font-mono text-rose-200">
                      <div className="min-w-0 flex-1">
                        <div className="font-bold uppercase text-[9px] text-rose-300">
                          Portrait Image Failed to Load
                        </div>
                        <div title={previewImgErrorUrl} className="truncate text-[9px] text-rose-200/85">
                          {previewImgErrorUrl}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={() => {
                          setPreviewImgErrorUrl(null);
                          setPreviewRetryNonce((n) => n + 1);
                        }}
                        className="h-6 px-2 bg-rose-500/20 hover:bg-rose-500/35 border-rose-400/50 text-rose-100 font-mono text-[9px] uppercase shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="size-2.5" />
                        <span>Retry</span>
                      </Button>
                    </div>
                  )}
                </div>

                {/* Sliders + Presets */}
                <div className="md:col-span-7 flex flex-col gap-3">
                  <div className="flex flex-col gap-1.5">
                    <div className="flex justify-between text-[10px] font-mono text-slate-300">
                      <span>Scale (Zoom)</span>
                      <span className="text-cyan-300 tabular-nums">
                        {activeFraming.scale.toFixed(2)}x
                      </span>
                    </div>
                    <Slider
                      min={50}
                      max={300}
                      step={5}
                      value={[Math.round(activeFraming.scale * 100)]}
                      onValueChange={(val) => {
                        const n = Array.isArray(val) ? val[0] : val;
                        setActiveFraming({ scale: n / 100 });
                      }}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[10px] font-mono text-slate-300">
                        <span>X Offset</span>
                        <span className="text-cyan-300 tabular-nums">
                          {Math.round(activeFraming.offsetX)}%
                        </span>
                      </div>
                      <Slider
                        min={-100}
                        max={100}
                        step={1}
                        value={[Math.round(activeFraming.offsetX)]}
                        onValueChange={(val) => {
                          const n = Array.isArray(val) ? val[0] : val;
                          setActiveFraming({ offsetX: n });
                        }}
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex justify-between text-[10px] font-mono text-slate-300">
                        <span>Y Offset</span>
                        <span className="text-cyan-300 tabular-nums">
                          {Math.round(activeFraming.offsetY)}%
                        </span>
                      </div>
                      <Slider
                        min={-100}
                        max={100}
                        step={1}
                        value={[Math.round(activeFraming.offsetY)]}
                        onValueChange={(val) => {
                          const n = Array.isArray(val) ? val[0] : val;
                          setActiveFraming({ offsetY: n });
                        }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setActiveFraming({ flipX: !activeFraming.flipX })}
                      className={cn(
                        'font-mono text-[10px] font-bold uppercase cursor-pointer',
                        activeFraming.flipX
                          ? 'bg-amber-400/20 border-amber-400/65 text-amber-200 hover:bg-amber-400/30'
                          : 'bg-white/5 border-white/15 text-slate-300 hover:bg-white/10'
                      )}
                    >
                      <FlipHorizontal2 className="size-3" />
                      <span>Flip {activeFraming.flipX ? 'ON' : 'OFF'}</span>
                    </Button>

                    {framingTab === 'comms' ? (
                      <>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            setActiveFraming({ scale: 1.9, offsetX: 0, offsetY: 34 })
                          }
                          className="bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/40 text-emerald-200 font-mono text-[10px] cursor-pointer"
                        >
                          Full-Body → Headshot
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            setActiveFraming({ scale: 1.35, offsetX: 0, offsetY: 16 })
                          }
                          className="bg-white/5 hover:bg-white/10 border-white/15 text-slate-200 font-mono text-[10px] cursor-pointer"
                        >
                          Chest Bust
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            setActiveFraming({ scale: 1.15, offsetX: 0, offsetY: 8 })
                          }
                          className="bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200 font-mono text-[10px] cursor-pointer"
                        >
                          3/4 Standing
                        </Button>
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() =>
                            setActiveFraming({ scale: 1.45, offsetX: 0, offsetY: 22 })
                          }
                          className="bg-white/5 hover:bg-white/10 border-white/15 text-slate-200 font-mono text-[10px] cursor-pointer"
                        >
                          Dramatic Close-Up
                        </Button>
                      </>
                    )}

                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setActiveFraming(defaultSpriteFraming(false))}
                      className="bg-white/5 hover:bg-white/10 border-white/15 text-slate-400 font-mono text-[10px] cursor-pointer"
                    >
                      <RotateCcw className="size-3" />
                      <span>Reset</span>
                    </Button>
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-[var(--spa-border-dim)]">
              <AssetDropzone
                category="portrait"
                compact
                defaultTags={selectedChar ? [selectedChar.slug, selectedChar.frameStyle] : []}
                onUploaded={(uploaded) => {
                  if (uploaded[0]) {
                    const targetTag = exprTag.trim().toLowerCase() || 'neutral';
                    setExprTag(targetTag);
                    setExprPath(uploaded[0].filePath);
                    void saveExpressionRecord({
                      tag: targetTag,
                      spritePath: uploaded[0].filePath,
                      stage: stageFraming,
                      comms: commsFraming,
                      successMessage: `Uploaded & saved portrait "${uploaded[0].label}" for expression "${targetTag}".`,
                    });
                  }
                  void loadRegistryAssets();
                  onMediaRefresh();
                }}
              />
            </div>
          </section>
        )}

        {/* Voice Audio Library (.ogg / .opus) */}
        <section className="bg-[var(--spa-surface-bulkhead)] border border-[var(--spa-border-dim)] rounded-none p-4 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
            <div>
              <h3 className="font-display text-sm font-bold uppercase tracking-wider text-purple-300">
                Voice &amp; Audio Registry ({voiceAssets.length} uploaded · {media.audioFiles.length}{' '}
                bundled)
              </h3>
              <p className="text-[10px] font-mono text-slate-400">
                Batch drop .ogg / .opus / .wav / .mp3 voice clips and audition clean or with
                tactical radio squelch.
              </p>
            </div>
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() => setPickerOpen('voice')}
              className="bg-purple-500/20 hover:bg-purple-500/30 border-purple-400/45 text-purple-200 font-mono text-[10px] font-bold uppercase cursor-pointer"
            >
              <FolderOpen className="size-3" />
              <span>Open Media Library</span>
            </Button>
          </div>

          <AssetDropzone
            category="voice"
            compact
            defaultTags={selectedChar ? [selectedChar.slug, selectedChar.frameStyle] : []}
            onUploaded={(uploaded) => {
              void loadRegistryAssets();
              onMediaRefresh();
              setMsg(`Uploaded ${uploaded.length} voice clip(s) to narrative registry.`);
            }}
          />

          <ScrollArea className="max-h-52 pr-1">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {voiceAssets.map((asset) => (
                <div
                  key={`reg-${asset.id}`}
                  className="px-3 py-2 rounded-none bg-[var(--spa-surface-well)] border border-purple-400/30 flex items-center justify-between gap-2"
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
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        narrativeAudio.playVoiceLine({
                          audioPath: asset.filePath,
                          dialogueText: asset.label,
                          radioFilter: false,
                        })
                      }
                      className="h-6 px-2 bg-cyan-500/18 hover:bg-cyan-500/30 border-cyan-400/40 text-cyan-200 font-mono text-[10px] cursor-pointer"
                    >
                      <Volume2 className="size-2.5" />
                      <span>Clean</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        narrativeAudio.playVoiceLine({
                          audioPath: asset.filePath,
                          dialogueText: asset.label,
                          radioFilter: true,
                        })
                      }
                      className="h-6 px-2 bg-amber-500/18 hover:bg-amber-500/30 border-amber-400/40 text-amber-200 font-mono text-[10px] cursor-pointer"
                    >
                      <Radio className="size-2.5" />
                      <span>Radio</span>
                    </Button>
                  </div>
                </div>
              ))}
              {media.audioFiles.map((file) => (
                <div
                  key={file}
                  className="px-3 py-2 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex items-center justify-between gap-2"
                >
                  <span className="font-mono text-[11px] text-slate-200 truncate">{file}</span>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        narrativeAudio.playVoiceLine({
                          audioPath: file,
                          dialogueText: file,
                          radioFilter: false,
                        })
                      }
                      className="h-6 px-2 bg-cyan-500/18 hover:bg-cyan-500/30 border-cyan-400/40 text-cyan-200 font-mono text-[10px] cursor-pointer"
                    >
                      <Volume2 className="size-2.5" />
                      <span>Clean</span>
                    </Button>
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() =>
                        narrativeAudio.playVoiceLine({
                          audioPath: file,
                          dialogueText: file,
                          radioFilter: true,
                        })
                      }
                      className="h-6 px-2 bg-amber-500/18 hover:bg-amber-500/30 border-amber-400/40 text-amber-200 font-mono text-[10px] cursor-pointer"
                    >
                      <Radio className="size-2.5" />
                      <span>Radio</span>
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </section>
      </div>

      <MediaPickerModal
        open={pickerOpen !== null}
        initialCategory={pickerOpen || 'portrait'}
        title={
          pickerOpen === 'portrait'
            ? swapTargetExpr
              ? `Swap Portrait for "${swapTargetExpr.expressionTag}"`
              : 'Choose Character Portrait Sprite'
            : 'Browse Voice Clips'
        }
        currentValue={
          pickerOpen === 'portrait' ? swapTargetExpr?.spritePath || exprPath : undefined
        }
        onSelect={(asset) => {
          if (pickerOpen === 'portrait') {
            const targetTag =
              (swapTargetExpr?.expressionTag || exprTag).trim().toLowerCase() || 'neutral';
            const cfg = (swapTargetExpr?.framingJson || {}) as ExpressionFramingConfig;
            const nextStage = swapTargetExpr
              ? mergeSpriteFraming(defaultSpriteFraming(false), cfg.stage)
              : stageFraming;
            const nextComms = swapTargetExpr
              ? mergeSpriteFraming(defaultSpriteFraming(false), cfg.comms)
              : commsFraming;
            setExprTag(targetTag);
            setExprPath(asset.filePath);
            setStageFraming(nextStage);
            setCommsFraming(nextComms);
            void saveExpressionRecord({
              tag: targetTag,
              spritePath: asset.filePath,
              stage: nextStage,
              comms: nextComms,
              successMessage: `Assigned "${asset.label}" to expression "${targetTag}".`,
            });
          } else {
            narrativeAudio.playVoiceLine({
              audioPath: asset.filePath,
              dialogueText: asset.label,
              radioFilter: true,
            });
          }
          setSwapTargetExpr(null);
          void loadRegistryAssets();
        }}
        onClose={() => {
          setSwapTargetExpr(null);
          setPickerOpen(null);
        }}
      />
    </div>
  );
};
