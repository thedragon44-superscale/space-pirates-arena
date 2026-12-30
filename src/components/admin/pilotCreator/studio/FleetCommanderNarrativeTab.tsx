// src/components/admin/pilotCreator/studio/FleetCommanderNarrativeTab.tsx
// Tab 4 of FleetCommanderStudioWindow: Expression sprites (direct Media Library cutout/browse)
// and read-only assigned telemetry barks list.

import React, { useState } from 'react';
import {
  FolderOpen,
  Image as ImageIcon,
  Plus,
  Radio,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import type { CampaignAdminSnapshot } from '../../../../services/campaignAdminService';
import {
  type NarrativeCharacter,
  SEMANTIC_TRIGGER_META,
} from '../../../../services/campaignService';
import { resolveNarrativeMediaUrl } from '../../../../utils/mediaUrl';
import { DeckButton } from '../../ui';

export interface FleetCommanderNarrativeTabProps {
  pilotId: number;
  pilotName: string;
  campaignLoading: boolean;
  campaignErr: string | null;
  narrativeBusy: boolean;
  narrativeMsg: string | null;
  linkedCharacter: NarrativeCharacter | null;
  pilotBarks: CampaignAdminSnapshot['barks'];
  expressionTags: string[];
  onRefresh: () => void;
  onOpenExpressionMediaPicker: (
    tag: string,
    mode: 'cutout' | 'browse',
    currentPath?: string
  ) => void;
  onDeleteExpression: (exprId: number, tag: string) => void;
}

export const FleetCommanderNarrativeTab: React.FC<FleetCommanderNarrativeTabProps> = ({
  pilotId,
  pilotName,
  campaignLoading,
  campaignErr,
  narrativeBusy,
  narrativeMsg,
  linkedCharacter,
  pilotBarks,
  expressionTags,
  onRefresh,
  onOpenExpressionMediaPicker,
  onDeleteExpression,
}) => {
  const [customTagInput, setCustomTagInput] = useState<string>('');

  return (
    <div className="flex flex-col gap-3">
      {campaignErr && (
        <div className="border border-rose-500/60 bg-rose-950/50 px-3 py-2 font-mono text-[11px] text-rose-200">
          {campaignErr}
        </div>
      )}
      {narrativeMsg && (
        <div className="border border-emerald-500/50 bg-emerald-950/40 px-3 py-2 font-mono text-[11px] text-emerald-200">
          {narrativeMsg}
        </div>
      )}

      {/* Expression Sprites with Direct Media Library Upload/Cutout */}
      <section className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--spa-border-dim)] pb-2">
          <div>
            <div className="font-display text-xs font-bold uppercase tracking-[0.12em] text-cyan-300 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5" />
              Expression Sprites
            </div>
            <div className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
              {linkedCharacter
                ? `Linked Narrative Cast: ${linkedCharacter.name} (${linkedCharacter.slug})`
                : 'Uploading any expression auto-provisions a linked Narrative Cast entry for this commander.'}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <DeckButton
              type="button"
              size="sm"
              variant="secondary"
              disabled={campaignLoading || narrativeBusy}
              onClick={onRefresh}
            >
              <RefreshCw className={cn('w-3.5 h-3.5 mr-1', campaignLoading && 'animate-spin')} />
              Refresh
            </DeckButton>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {expressionTags.map((tag) => {
            const expr = (linkedCharacter?.expressions ?? []).find(
              (e) => e.expressionTag === tag
            );
            const imgUrl = expr?.spritePath ? resolveNarrativeMediaUrl(expr.spritePath) : '';
            return (
              <div
                key={tag}
                className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-panel)] p-2 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-amber-300">
                    {tag}
                  </span>
                  {expr ? (
                    <span className="font-mono text-[9px] text-emerald-400 uppercase">
                      Assigned
                    </span>
                  ) : (
                    <span className="font-mono text-[9px] text-slate-500 uppercase">Empty</span>
                  )}
                </div>
                <div className="h-24 w-full bg-slate-950/90 border border-slate-800 flex items-center justify-center overflow-hidden">
                  {imgUrl ? (
                    <img
                      src={imgUrl}
                      alt={`${pilotName} ${tag}`}
                      className="h-full w-full object-contain"
                    />
                  ) : (
                    <span className="font-mono text-[10px] text-slate-600">No sprite assigned</span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    disabled={narrativeBusy}
                    onClick={() => onOpenExpressionMediaPicker(tag, 'cutout', expr?.spritePath)}
                  >
                    <Upload className="w-3 h-3 mr-1" />
                    Upload
                  </DeckButton>
                  <DeckButton
                    type="button"
                    size="sm"
                    variant="secondary"
                    className="flex-1"
                    disabled={narrativeBusy}
                    onClick={() => onOpenExpressionMediaPicker(tag, 'browse', expr?.spritePath)}
                  >
                    <FolderOpen className="w-3 h-3 mr-1" />
                    Library
                  </DeckButton>
                  {expr && (
                    <button
                      type="button"
                      title={`Remove ${tag} expression`}
                      disabled={narrativeBusy}
                      onClick={() => onDeleteExpression(expr.id, tag)}
                      className="p-1.5 border border-rose-500/40 bg-rose-950/40 text-rose-300 hover:bg-rose-900/60"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add Custom Expression Tag */}
        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--spa-border-dim)] pt-2.5">
          <Input
            value={customTagInput}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
              setCustomTagInput(e.target.value)
            }
            placeholder="Custom expression tag (e.g. enraged, comms_glitch)"
            className="h-8 max-w-xs bg-[var(--spa-surface-well)] font-mono text-xs"
          />
          <DeckButton
            type="button"
            size="sm"
            variant="secondary"
            disabled={!customTagInput.trim() || narrativeBusy}
            onClick={() => {
              const clean = customTagInput.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_');
              if (!clean) return;
              setCustomTagInput('');
              onOpenExpressionMediaPicker(clean, 'cutout');
            }}
          >
            <Plus className="w-3.5 h-3.5 mr-1" />
            Upload Custom Tag
          </DeckButton>
        </div>
      </section>

      {/* Assigned Telemetry Barks (Compact Read/Link View) */}
      <section className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between border-b border-[var(--spa-border-dim)] pb-1.5">
          <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-amber-300 flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5" />
            Assigned Telemetry Barks ({pilotBarks.length})
          </span>
          <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
            Edit bark triggers &amp; voice lines in Campaign Studio → Telemetry Barks
          </span>
        </div>

        {!pilotId ? (
          <div className="font-mono text-[11px] text-slate-400 py-2">
            Save this pilot first to bind telemetry barks to their pilot ID.
          </div>
        ) : pilotBarks.length === 0 ? (
          <div className="font-mono text-[11px] text-slate-400 py-2">
            No telemetry barks assigned to pilot #{pilotId} yet.
          </div>
        ) : (
          <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
            {pilotBarks.map((bark) => {
              const meta = SEMANTIC_TRIGGER_META.find((m) => m.key === bark.triggerKey);
              return (
                <div
                  key={bark.id}
                  className="border border-[var(--spa-border-dim)] bg-[var(--spa-surface-panel)] px-2.5 py-1.5 flex items-start justify-between gap-2 font-mono text-[11px]"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-cyan-300 font-bold">
                        {meta?.label ?? bark.triggerKey}
                      </span>
                      <span className="text-[10px] px-1 border border-amber-400/40 text-amber-300 uppercase">
                        {bark.expressionTag}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        P{bark.priority} · CD {bark.cooldownSec}s
                      </span>
                    </div>
                    <p className="text-slate-200 text-[11px] truncate">{bark.lineText}</p>
                  </div>
                  {bark.audioPath && (
                    <span className="text-[9px] text-emerald-400 uppercase shrink-0">
                      <Sparkles className="w-3 h-3 inline mr-0.5" />
                      VO
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
