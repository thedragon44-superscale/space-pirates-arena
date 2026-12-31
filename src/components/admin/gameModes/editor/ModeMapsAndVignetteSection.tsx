// src/components/admin/gameModes/editor/ModeMapsAndVignetteSection.tsx
// Sections 7 (Map Compatibility + Min/Max Seats) & 8 (Lobby Mode Card Vignette).
import React from 'react';
import {
  TacticalChipMatrix,
  type TacticalChipOption,
  TacticalField,
  TacticalNumberInput,
  TacticalSegmentedControl,
  TacticalSwitchRow,
} from '../../ui';
import { SHOWCASE_SCENE_OPTIONS } from '../gameModeTemplates';
import { fmtNumDelta } from '../gameModeValidation';
import type { ModeEditorSectionProps } from './editorSectionTypes';

export interface ModeMapsAndVignetteSectionProps extends ModeEditorSectionProps {
  mapChipOptions: TacticalChipOption[];
  showcaseChipOptions: TacticalChipOption[];
  mapsDirty: boolean;
  showcaseUnitsDirty: boolean;
}

export const ModeMapsAndVignetteSection: React.FC<ModeMapsAndVignetteSectionProps> = ({
  draft,
  savedSelected,
  patchDraft,
  isTopDirty,
  mapChipOptions,
  showcaseChipOptions,
  mapsDirty,
  showcaseUnitsDirty,
}) => {
  return (
    <>
      {/* 7. Map Compatibility */}
      <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2">
          <div className="flex items-center gap-2">
            <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-magenta)]">
              7. Map Compatibility
            </h4>
            <span className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
              (
              {draft.compatibleMapIds.length === 0
                ? 'All Matching Maps'
                : `${draft.compatibleMapIds.length} Allowlisted`}
              )
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <TacticalSwitchRow
              fieldId="mode.requiresBaseAnchors"
              helpKey="mode.requiresBaseAnchors"
              label="Requires Base Anchors"
              size="sm"
              accent="magenta"
              checked={draft.requiresBaseAnchors}
              dirty={isTopDirty('requiresBaseAnchors')}
              baselineChecked={savedSelected?.requiresBaseAnchors}
              onCheckedChange={(v) => patchDraft({ requiresBaseAnchors: v })}
              onUndo={
                savedSelected
                  ? () =>
                      patchDraft({ requiresBaseAnchors: savedSelected.requiresBaseAnchors })
                  : undefined
              }
            />

            <div className="flex items-center gap-2">
              <TacticalField
                fieldId="minPlayersToStart"
                helpKey="minPlayersToStart"
                label="Min Seats"
                className="w-24"
                dirty={isTopDirty('minSeats')}
                delta={fmtNumDelta(savedSelected?.minSeats, draft.minSeats)}
                onUndo={
                  savedSelected
                    ? () => patchDraft({ minSeats: savedSelected.minSeats })
                    : undefined
                }
              >
                <TacticalNumberInput
                  min={1}
                  max={4}
                  step={1}
                  integer
                  dirty={isTopDirty('minSeats')}
                  value={draft.minSeats}
                  onCommit={(v) =>
                    patchDraft({
                      minSeats: v,
                      maxSeats: Math.max(v, draft.maxSeats),
                    })
                  }
                />
              </TacticalField>

              <TacticalField
                fieldId="mode.maxSeats"
                helpKey="mode.maxSeats"
                label="Max Seats"
                className="w-24"
                dirty={isTopDirty('maxSeats')}
                delta={fmtNumDelta(savedSelected?.maxSeats, draft.maxSeats)}
                onUndo={
                  savedSelected
                    ? () => patchDraft({ maxSeats: savedSelected.maxSeats })
                    : undefined
                }
              >
                <TacticalNumberInput
                  min={draft.minSeats}
                  max={4}
                  step={1}
                  integer
                  dirty={isTopDirty('maxSeats')}
                  value={draft.maxSeats}
                  onCommit={(v) => patchDraft({ maxSeats: v })}
                />
              </TacticalField>
            </div>
          </div>
        </div>

        <p className="font-mono text-[10px] text-[var(--spa-text-secondary)]">
          Leave all maps unselected to allow every Arena map satisfying Base Anchor &amp;
          seat bounds, or select specific maps to lock this mode to an allowlist.
        </p>

        <TacticalField
          fieldId="mode.compatibleMapIds"
          helpKey="mode.compatibleMapIds"
          label="Arena Map Allowlist"
          dirty={mapsDirty}
          delta="MOD"
          onUndo={
            savedSelected
              ? () => patchDraft({ compatibleMapIds: [...savedSelected.compatibleMapIds] })
              : undefined
          }
        >
          <TacticalChipMatrix
            label="COMPATIBLE MAPS"
            options={mapChipOptions}
            selectedValues={draft.compatibleMapIds.map(String)}
            onChange={(next) =>
              patchDraft({
                compatibleMapIds: next
                  .map((s) => Number(s))
                  .filter((n) => Number.isFinite(n)),
              })
            }
            accent="magenta"
            columnsClassName="grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            emptyText="No Arena maps found."
          />
        </TacticalField>
      </section>

      {/* 8. Lobby Mode Card Vignette */}
      <section className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[var(--spa-border-dim)] pb-2">
          <h4 className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-cyan)]">
            8. Lobby Mode Card Vignette
          </h4>
          <TacticalField
            fieldId="mode.showcaseScene"
            helpKey="mode.showcaseScene"
            label="Showcase Scene"
            dirty={isTopDirty('showcaseScene')}
            delta={
              savedSelected
                ? `${savedSelected.showcaseScene}→${draft.showcaseScene}`
                : undefined
            }
            onUndo={
              savedSelected
                ? () => patchDraft({ showcaseScene: savedSelected.showcaseScene })
                : undefined
            }
            className="min-w-[260px]"
          >
            <TacticalSegmentedControl
              value={draft.showcaseScene}
              onValueChange={(next) => patchDraft({ showcaseScene: next })}
              options={SHOWCASE_SCENE_OPTIONS}
              accent="cyan"
              size="sm"
              fullWidth
              ariaLabel="Lobby Showcase Scene"
            />
          </TacticalField>
        </div>

        <TacticalField
          fieldId="mode.showcaseUnits"
          helpKey="mode.showcaseUnits"
          label="Showcase Fleet Units"
          dirty={showcaseUnitsDirty}
          delta="MOD"
          onUndo={
            savedSelected
              ? () => patchDraft({ showcaseUnits: [...savedSelected.showcaseUnits] })
              : undefined
          }
        >
          <TacticalChipMatrix
            label="VIGNETTE UNITS"
            options={showcaseChipOptions}
            selectedValues={draft.showcaseUnits}
            onChange={(next) => patchDraft({ showcaseUnits: next })}
            maxSelected={6}
            accent="cyan"
            columnsClassName="grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
            emptyText="No eligible showcase units."
          />
        </TacticalField>
      </section>
    </>
  );
};
