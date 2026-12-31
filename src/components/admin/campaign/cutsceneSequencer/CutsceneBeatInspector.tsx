// src/components/admin/campaign/cutsceneSequencer/CutsceneBeatInspector.tsx
// 290px right inspector: active side, L/R speaker & expression strips, outline/aura, framing reset, cues, audio, backdrop, JSON drawer.
import React, { useMemo } from 'react';
import {
  Image as ImageIcon,
  Radio,
  RotateCcw,
  Sparkles,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import {
  CutsceneBeat,
  CutsceneStageCue,
  NarrativeCharacter,
  SpriteAuraStyle,
  SpriteFraming,
} from '../../../../services/campaignService';
import { resolveNarrativeMediaUrl } from '../../../../utils/mediaUrl';
import { cn } from '@/lib/utils';
import { defaultSpriteFraming, getFactionTheme } from '@/utils/factionStyles';
import { ColorSwatchPicker } from '../../../common/color/ColorSwatchPicker';
import { ConfigHelpTrigger } from '../../../common/VariableInfoModal';
import {
  DeckButton,
  DeckIconButton,
  TacticalAudioStrip,
  TacticalSegmentedControl,
  TacticalSelect,
  TacticalSliderField,
  ValidatedJsonDrawer,
} from '../../ui';
import { useMediaLibraryStore } from '@/stores/useMediaLibraryStore';
import {
  ACTIVE_SIDE_OPTIONS,
  AURA_MODE_OPTIONS,
  BACKDROP_PRESETS,
  INSPECTOR_SIDE_OPTIONS,
  NO_CHAR_SENTINEL,
  getAuraStyle,
} from './sequencerUtils';

export interface CutsceneBeatInspectorProps {
  selectedId: number;
  selectedBeat: CutsceneBeat | null;
  selectedBeatIdx: number;
  characters: NarrativeCharacter[];
  leftChar: NarrativeCharacter | null;
  rightChar: NarrativeCharacter | null;
  auraEditSide: 'left' | 'right';
  onChangeAuraEditSide: (side: 'left' | 'right') => void;
  getEffectiveFraming: (beat: CutsceneBeat, side: 'left' | 'right') => SpriteFraming;
  onUpdateBeat: (idx: number, patch: Partial<CutsceneBeat>) => void;
  onPatchBeatStageCue: (idx: number, cuePatch: Partial<CutsceneStageCue>) => void;
  onUpdateBeatAura: (
    beatIdx: number,
    side: 'left' | 'right',
    auraPatch: Partial<SpriteAuraStyle>
  ) => void;
  onUpdateBeatFraming: (beatIdx: number, side: 'left' | 'right', framing: SpriteFraming) => void;
  onOpenVoicePicker: (idx: number) => void;
  onCueValidityChange: (beatIdx: number, valid: boolean) => void;
  onMediaRefresh?: () => void;
}

export const CutsceneBeatInspector: React.FC<CutsceneBeatInspectorProps> = ({
  selectedId,
  selectedBeat,
  selectedBeatIdx,
  characters,
  leftChar,
  rightChar,
  auraEditSide,
  onChangeAuraEditSide,
  getEffectiveFraming,
  onUpdateBeat,
  onPatchBeatStageCue,
  onUpdateBeatAura,
  onUpdateBeatFraming,
  onOpenVoicePicker,
  onCueValidityChange,
  onMediaRefresh,
}) => {
  const charOptions = useMemo(() => {
    return [
      { value: NO_CHAR_SENTINEL, label: '(None)', colorDot: '#7b8799' },
      ...characters.map((c) => ({
        value: String(c.id),
        label: c.name,
        colorDot: getFactionTheme(c.frameStyle).accentHex,
      })),
    ];
  }, [characters]);

  const selectedCue = (selectedBeat?.stageCueJson || {}) as CutsceneStageCue;
  const auraSideChar = auraEditSide === 'left' ? leftChar : rightChar;
  const auraSideTheme = getFactionTheme(auraSideChar?.frameStyle);
  const activeSideAura = getAuraStyle(selectedCue, auraEditSide);
  const activeSideFraming = selectedBeat ? getEffectiveFraming(selectedBeat, auraEditSide) : null;

  const renderExpressionStrip = (
    side: 'left' | 'right',
    ch: NarrativeCharacter | null,
    currentExpr: string
  ) => {
    if (!ch) return null;
    const exprs = Array.isArray(ch.expressions) ? ch.expressions : [];
    if (exprs.length === 0) {
      return (
        <div className="text-[10px] font-mono text-[var(--spa-text-muted)] italic">
          No expressions uploaded for {ch.name}
        </div>
      );
    }
    return (
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 menu-scroll">
        {exprs.map((ex) => {
          const active =
            ex.expressionTag.toLowerCase().trim() === (currentExpr || 'neutral').toLowerCase().trim();
          const thumbUrl = resolveNarrativeMediaUrl(ex.spritePath);
          return (
            <button
              key={ex.id || ex.expressionTag}
              type="button"
              onClick={() =>
                onUpdateBeat(
                  selectedBeatIdx,
                  side === 'left'
                    ? { leftExpression: ex.expressionTag }
                    : { rightExpression: ex.expressionTag }
                )
              }
              title={`${ch.name} · ${ex.expressionTag}`}
              className={cn(
                'shrink-0 w-[52px] p-1 rounded-none border-2 flex flex-col items-center gap-0.5 spa-snap cursor-pointer',
                active
                  ? side === 'left'
                    ? 'border-[var(--spa-emerald)] bg-[var(--spa-emerald-dim)]'
                    : 'border-[var(--spa-cyan)] bg-[var(--spa-cyan-dim)]'
                  : 'border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-border-bright)]'
              )}
            >
              <div className="w-full h-10 bg-[#06070a]/70 overflow-hidden flex items-end justify-center">
                {thumbUrl ? (
                  <img
                    src={thumbUrl}
                    alt={ex.expressionTag}
                    className="w-full h-full object-contain object-bottom"
                    draggable={false}
                  />
                ) : null}
              </div>
              <span className="w-full text-center font-mono text-[8px] font-bold uppercase tracking-tight text-[var(--spa-text-primary)] truncate">
                {ex.expressionTag}
              </span>
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <aside className="w-[290px] shrink-0 min-h-0 border-l-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] flex flex-col overflow-hidden">
      <div className="shrink-0 px-3 py-2 border-b border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1 min-w-0">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--spa-cyan)] spa-tabular truncate">
            {selectedBeat ? `Beat #${selectedBeatIdx + 1} Inspector` : 'Beat Inspector'}
          </span>
          <ConfigHelpTrigger fieldKey="campaign.beat.activeSide" />
        </div>
        {selectedBeat && (
          <TacticalSegmentedControl
            value={selectedBeat.activeSide}
            onValueChange={(next) => {
              onUpdateBeat(selectedBeatIdx, { activeSide: next });
              onChangeAuraEditSide(next);
            }}
            options={ACTIVE_SIDE_OPTIONS}
            accent={selectedBeat.activeSide === 'left' ? 'emerald' : 'cyan'}
            size="sm"
            ariaLabel="Active Speaker Side"
          />
        )}
      </div>

      {selectedBeat ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 flex flex-col gap-3 menu-scroll">
          {/* Left Character + Visual Expression Strip */}
          <div className="flex flex-col gap-1.5 pb-2.5 border-b border-[var(--spa-border-dim)]">
            <div className="inline-flex items-center gap-1">
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-emerald)]">
                Left Speaker
              </span>
              <ConfigHelpTrigger fieldKey="campaign.beat.leftCharacter" />
            </div>
            <TacticalSelect
              size="sm"
              accent="emerald"
              value={
                selectedBeat.leftCharacterId
                  ? String(selectedBeat.leftCharacterId)
                  : NO_CHAR_SENTINEL
              }
              options={charOptions}
              onValueChange={(val) =>
                onUpdateBeat(selectedBeatIdx, {
                  leftCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                })
              }
              ariaLabel="Left Character"
            />
            {renderExpressionStrip('left', leftChar, selectedBeat.leftExpression)}
          </div>

          {/* Right Character + Visual Expression Strip */}
          <div className="flex flex-col gap-1.5 pb-2.5 border-b border-[var(--spa-border-dim)]">
            <div className="inline-flex items-center gap-1">
              <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                Right Speaker
              </span>
              <ConfigHelpTrigger fieldKey="campaign.beat.rightCharacter" />
            </div>
            <TacticalSelect
              size="sm"
              accent="cyan"
              value={
                selectedBeat.rightCharacterId
                  ? String(selectedBeat.rightCharacterId)
                  : NO_CHAR_SENTINEL
              }
              options={charOptions}
              onValueChange={(val) =>
                onUpdateBeat(selectedBeatIdx, {
                  rightCharacterId: val === NO_CHAR_SENTINEL ? null : Number(val),
                })
              }
              ariaLabel="Right Character"
            />
            {renderExpressionStrip('right', rightChar, selectedBeat.rightExpression)}
          </div>

          {/* Sprite Outline & Aura Controls */}
          <div className="flex flex-col gap-2 pb-2.5 border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-amber-hot)]">
                <Sparkles className="size-3" />
                <span>Outline &amp; Aura</span>
                <ConfigHelpTrigger fieldKey="campaign.beat.auraMode" />
              </span>
              <TacticalSegmentedControl
                value={auraEditSide}
                onValueChange={onChangeAuraEditSide}
                options={INSPECTOR_SIDE_OPTIONS}
                accent={auraEditSide === 'left' ? 'emerald' : 'cyan'}
                size="sm"
                className="w-fit"
                ariaLabel="Sprite Aura Target Side"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <TacticalSegmentedControl
                value={activeSideAura.mode}
                onValueChange={(nextMode) =>
                  onUpdateBeatAura(selectedBeatIdx, auraEditSide, { mode: nextMode })
                }
                options={AURA_MODE_OPTIONS}
                accent="amber"
                size="sm"
                className="w-fit"
                ariaLabel="Sprite Aura Mode"
              />
              <ColorSwatchPicker
                value={activeSideAura.color || auraSideTheme.accentHex}
                onChange={(hex) =>
                  onUpdateBeatAura(selectedBeatIdx, auraEditSide, {
                    mode: activeSideAura.mode === 'none' ? 'outline' : activeSideAura.mode,
                    color: hex,
                  })
                }
                onReset={() =>
                  onUpdateBeatAura(selectedBeatIdx, auraEditSide, { color: undefined })
                }
                resetLabel="Faction Default"
                title="Sprite Silhouette Color"
              />
            </div>

            {(activeSideAura.mode === 'outline' || activeSideAura.mode === 'both') && (
              <TacticalSliderField
                label="Thickness"
                helpKey="campaign.beat.outlineThickness"
                min={1}
                max={4}
                step={1}
                integer
                unit="px"
                accent="amber"
                value={activeSideAura.thickness ?? 2}
                onChange={(v) =>
                  onUpdateBeatAura(selectedBeatIdx, auraEditSide, { thickness: v })
                }
              />
            )}

            {(activeSideAura.mode === 'aura' || activeSideAura.mode === 'both') && (
              <TacticalSliderField
                label="Glow Radius"
                helpKey="campaign.beat.glowRadius"
                min={8}
                max={32}
                step={1}
                integer
                unit="px"
                accent="cyan"
                value={activeSideAura.glowRadius ?? 16}
                onChange={(v) =>
                  onUpdateBeatAura(selectedBeatIdx, auraEditSide, { glowRadius: v })
                }
              />
            )}

            {/* Compact Framing Readout & Reset */}
            {activeSideFraming && (
              <div className="flex items-center justify-between gap-2 pt-1 text-[10px] font-mono text-[var(--spa-text-secondary)]">
                <span className="spa-tabular">
                  {activeSideFraming.scale.toFixed(2)}× · X {Math.round(activeSideFraming.offsetX)}% · Y {Math.round(activeSideFraming.offsetY)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateBeatFraming(
                      selectedBeatIdx,
                      auraEditSide,
                      defaultSpriteFraming(auraEditSide === 'right')
                    )
                  }
                  title="Reset sprite framing to default"
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 border border-[var(--spa-border-dim)] hover:border-[var(--spa-cyan)] text-[9px] text-[var(--spa-text-secondary)] hover:text-[var(--spa-cyan)] cursor-pointer"
                >
                  <RotateCcw className="size-2.5" />
                  <span>Reset</span>
                </button>
              </div>
            )}
          </div>

          {/* Quick Stage Cues + Voice Clip + Backdrop Override */}
          <div className="flex flex-col gap-2 pb-2.5 border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center gap-1.5">
              <DeckButton
                type="button"
                size="sm"
                variant={selectedCue.radioFilter ? 'amber' : 'secondary'}
                onClick={() =>
                  onPatchBeatStageCue(selectedBeatIdx, {
                    radioFilter: !selectedCue.radioFilter,
                  })
                }
                title="Toggle subspace radio filter"
              >
                <Radio className="size-3" />
                <span>Radio</span>
              </DeckButton>
              <DeckButton
                type="button"
                size="sm"
                variant={selectedCue.screenShake ? 'danger' : 'secondary'}
                onClick={() =>
                  onPatchBeatStageCue(selectedBeatIdx, {
                    screenShake: !selectedCue.screenShake,
                  })
                }
                title="Toggle screen shake on beat entry"
              >
                <Zap className="size-3" />
                <span>Shake</span>
              </DeckButton>
              <ConfigHelpTrigger fieldKey="campaign.beat.stageCues" />
            </div>

            {/* Voice Clip */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1">
                <div className="inline-flex items-center gap-1">
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-magenta)]">
                    Voice Clip
                  </span>
                  <ConfigHelpTrigger fieldKey="campaign.beat.audioPath" />
                </div>
                <div className="inline-flex items-center gap-1">
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="magenta"
                    onClick={() => onOpenVoicePicker(selectedBeatIdx)}
                  >
                    <Volume2 className="size-3" />
                    <span>{selectedBeat.audioPath ? 'Swap' : 'Pick Voice'}</span>
                  </DeckButton>
                  {selectedBeat.audioPath && (
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="danger"
                      ariaLabel="Clear voice clip"
                      title="Clear voice clip"
                      onClick={() => onUpdateBeat(selectedBeatIdx, { audioPath: '' })}
                    >
                      <X className="size-3" />
                    </DeckIconButton>
                  )}
                </div>
              </div>
              {selectedBeat.audioPath && (
                <TacticalAudioStrip
                  src={selectedBeat.audioPath}
                  compact
                  showRadioToggle
                  showVolume={false}
                  defaultRadioFilter={Boolean(selectedCue.radioFilter)}
                />
              )}
            </div>

            {/* Backdrop Override */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1">
                <div className="inline-flex items-center gap-1">
                  <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-[var(--spa-cyan)]">
                    Backdrop Override
                  </span>
                  <ConfigHelpTrigger fieldKey="campaign.beat.backdropOverride" />
                </div>
                <div className="inline-flex items-center gap-1">
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() =>
                      useMediaLibraryStore.getState().open({
                        category: 'backdrop',
                        lockCategory: false,
                        mode: 'browse',
                        title: `Beat #${selectedBeatIdx + 1} Backdrop Override`,
                        currentValue: selectedCue.backdropOverride || '',
                        autoSelectOnUpload: true,
                        onSelect: (asset) => {
                          onPatchBeatStageCue(selectedBeatIdx, {
                            backdropOverride: asset.filePath,
                          });
                          onMediaRefresh?.();
                        },
                        onUploaded: () => onMediaRefresh?.(),
                      })
                    }
                  >
                    <ImageIcon className="size-3" />
                    <span>Library</span>
                  </DeckButton>
                  {selectedCue.backdropOverride && (
                    <DeckIconButton
                      type="button"
                      size="sm"
                      variant="danger"
                      ariaLabel="Clear backdrop override"
                      title="Reset to cutscene default backdrop"
                      onClick={() =>
                        onPatchBeatStageCue(selectedBeatIdx, { backdropOverride: undefined })
                      }
                    >
                      <X className="size-3" />
                    </DeckIconButton>
                  )}
                </div>
              </div>
              <TacticalSelect
                size="sm"
                accent="cyan"
                value={
                  BACKDROP_PRESETS.some(
                    (p) => p.value === (selectedCue.backdropOverride || '')
                  )
                    ? selectedCue.backdropOverride || ''
                    : ''
                }
                options={BACKDROP_PRESETS}
                onValueChange={(val) =>
                  onPatchBeatStageCue(selectedBeatIdx, {
                    backdropOverride: val || undefined,
                  })
                }
                ariaLabel="Beat Backdrop Override Preset"
              />
              {selectedCue.backdropOverride &&
                !BACKDROP_PRESETS.some((p) => p.value === selectedCue.backdropOverride) && (
                  <span className="font-mono text-[9px] text-[var(--spa-cyan)] truncate">
                    Custom: {selectedCue.backdropOverride.split('/').pop()}
                  </span>
                )}
            </div>
          </div>

          {/* Collapsed Advanced Stage Cue JSON */}
          <ValidatedJsonDrawer
            key={`cue-json-${selectedId}-${selectedBeatIdx}`}
            label="Advanced Stage Cue JSON"
            value={selectedBeat.stageCueJson || {}}
            defaultOpen={false}
            rows={5}
            onChangeValid={(parsed) => {
              if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                onUpdateBeat(selectedBeatIdx, {
                  stageCueJson: parsed as CutsceneStageCue,
                });
              }
            }}
            onValidityChange={(valid) => onCueValidityChange(selectedBeatIdx, valid)}
          />
        </div>
      ) : (
        <div className="p-4 text-xs font-mono text-[var(--spa-text-muted)]">
          Select or add a beat to inspect.
        </div>
      )}
    </aside>
  );
};
