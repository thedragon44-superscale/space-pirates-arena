// src/components/admin/gameModes/editor/ModeHeaderAndTemplates.tsx
// Top mode tab strip, Duplicate / Delete / New Mode actions, and collapsible Blueprint Template Picker tray.
import React from 'react';
import { Copy, Plus, Sparkles, Trash2 } from 'lucide-react';
import type { SPAGameMode } from '../../../../services/spaService';
import { cn } from '@/lib/utils';
import { DeckButton } from '../../ui';
import { MODE_BLUEPRINT_TEMPLATES, type ModeTemplateId } from '../gameModeTemplates';

export interface ModeHeaderAndTemplatesProps {
  gameModes: SPAGameMode[];
  selectedKey: string;
  draft: SPAGameMode | null;
  isCreatingNew: boolean;
  showTemplateTray: boolean;
  busy: boolean;
  isLastEnabledMode: boolean;
  onSelectMode: (modeKey: string) => void;
  onDuplicate: () => void;
  onRequestDelete: () => void;
  onToggleTemplateTray: () => void;
  onCloseTemplateTray: () => void;
  onCreateFromTemplate: (templateId: ModeTemplateId) => void;
  canCreate?: boolean;
  canMutate?: boolean;
}

export const ModeHeaderAndTemplates: React.FC<ModeHeaderAndTemplatesProps> = ({
  gameModes,
  selectedKey,
  draft,
  isCreatingNew,
  showTemplateTray,
  busy,
  isLastEnabledMode,
  onSelectMode,
  onDuplicate,
  onRequestDelete,
  onToggleTemplateTray,
  onCloseTemplateTray,
  onCreateFromTemplate,
  canCreate = true,
  canMutate = true,
}) => {
  return (
    <>
      {/* Top Mode Tab Strip */}
      <div className="shrink-0 z-20 min-h-12 border-b-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {gameModes.map((m) => {
            const active = !isCreatingNew && selectedKey === m.modeKey;
            return (
              <button
                key={m.modeKey}
                type="button"
                onClick={() => onSelectMode(m.modeKey)}
                className={cn(
                  'h-8 px-3 inline-flex items-center gap-2 rounded-none border-2 font-mono text-[11px] font-bold uppercase tracking-wide cursor-pointer spa-snap',
                  active
                    ? 'bg-[var(--spa-cyan)] border-[var(--spa-cyan)] text-[#06070a]'
                    : 'bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] text-[var(--spa-text-secondary)] hover:border-[var(--spa-border-bright)] hover:text-[var(--spa-text-primary)]'
                )}
              >
                <span
                  className={cn('size-2.5 shrink-0', active && 'border border-[#06070a]')}
                  style={{ backgroundColor: m.accentColor }}
                />
                <span>{m.displayName}</span>
                {m.isBuiltin && (
                  <span
                    className={cn(
                      'px-1 py-0.5 text-[8px] font-bold uppercase',
                      active
                        ? 'bg-[#06070a]/20 text-[#06070a]'
                        : 'bg-[var(--spa-bg-deck)] border border-[var(--spa-border-dim)] text-[var(--spa-text-muted)]'
                    )}
                  >
                    CORE
                  </span>
                )}
                {!m.isEnabled && (
                  <span className="px-1 py-0.5 text-[8px] font-bold uppercase bg-[var(--spa-danger-dim)] border border-[var(--spa-danger)] text-[var(--spa-danger)]">
                    OFF
                  </span>
                )}
              </button>
            );
          })}

          {isCreatingNew && draft && (
            <div className="h-8 px-3 inline-flex items-center gap-2 rounded-none border-2 border-[var(--spa-amber)] bg-[var(--spa-amber)] text-[#06070a] font-mono text-[11px] font-bold uppercase">
              <span
                className="size-2.5 shrink-0 border border-[#06070a]"
                style={{ backgroundColor: draft.accentColor }}
              />
              <span>{draft.displayName || 'NEW MODE'} *</span>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isCreatingNew && draft && canCreate && (
            <DeckButton
              type="button"
              variant="secondary"
              size="md"
              disabled={busy}
              onClick={onDuplicate}
            >
              <Copy className="size-3.5" />
              <span>Duplicate</span>
            </DeckButton>
          )}
          {!isCreatingNew && draft && !draft.isBuiltin && canMutate && (
            <DeckButton
              type="button"
              variant="danger"
              size="md"
              disabled={busy || isLastEnabledMode}
              onClick={onRequestDelete}
            >
              <Trash2 className="size-3.5" />
              <span>Delete</span>
            </DeckButton>
          )}
          <DeckButton
            type="button"
            variant="primary"
            size="md"
            disabled={!canCreate}
            title={!canCreate ? 'Switch to My Drafts to create new game modes' : undefined}
            onClick={onToggleTemplateTray}
          >
            <Plus className="size-3.5" />
            <span>New Mode</span>
          </DeckButton>
        </div>
      </div>

      {/* Mode Blueprint Template Picker Tray */}
      {showTemplateTray && (
        <div className="shrink-0 border-b-2 border-[var(--spa-amber)] bg-[#080e1a] px-5 py-3">
          <div className="max-w-7xl mx-auto flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-amber-hot)]">
                <Sparkles className="size-3.5" />
                <span>Choose Mode Blueprint Template</span>
              </span>
              <button
                type="button"
                onClick={onCloseTemplateTray}
                className="text-[10px] font-mono uppercase text-[var(--spa-text-muted)] hover:text-white cursor-pointer"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {MODE_BLUEPRINT_TEMPLATES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onCreateFromTemplate(t.id)}
                  className="text-left p-2.5 rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-well)] hover:border-[var(--spa-cyan)] hover:bg-[#0d192e] spa-snap cursor-pointer flex flex-col gap-1"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="size-2.5 shrink-0" style={{ backgroundColor: t.accent }} />
                    <span className="font-display text-xs font-bold uppercase text-[var(--spa-text-primary)]">
                      {t.label}
                    </span>
                  </div>
                  <p className="font-mono text-[10px] text-[var(--spa-text-secondary)] leading-snug">
                    {t.tagline}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
