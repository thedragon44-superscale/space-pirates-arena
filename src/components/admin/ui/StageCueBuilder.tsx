// src/components/admin/ui/StageCueBuilder.tsx
// Structured Broadcast Deck builder for CutsceneStageCue (Radio Filter, Screen Shake, Backdrop Override).
import React from 'react';
import type { CutsceneStageCue } from '@/services/campaignService';
import { cn } from '@/lib/utils';
import { TacticalCombobox, type TacticalComboboxOption } from './TacticalCombobox';
import { TacticalField } from '@/components/shared/deckUi';
import { TacticalSegmentedControl } from './TacticalSegmentedControl';
import { TacticalSwitchRow } from './TacticalSwitch';

export interface StageCueBuilderProps {
  cue: CutsceneStageCue;
  onChange: (next: CutsceneStageCue) => void;
  backdropOptions: ReadonlyArray<TacticalComboboxOption>;
  disabled?: boolean;
  className?: string;
}

const SHAKE_OPTIONS = [
  { value: 'off', label: 'OFF' },
  { value: 'on', label: 'SHAKE' },
] as const;

export const StageCueBuilder: React.FC<StageCueBuilderProps> = ({
  cue,
  onChange,
  backdropOptions,
  disabled = false,
  className,
}) => {
  const patch = (partial: Partial<CutsceneStageCue>) => {
    onChange({ ...cue, ...partial });
  };

  return (
    <div className={cn('grid grid-cols-1 md:grid-cols-3 gap-2', className)}>
      <TacticalSwitchRow
        label="Radio Filter"
        checked={Boolean(cue.radioFilter)}
        onCheckedChange={(radioFilter) => patch({ radioFilter })}
        size="sm"
        accent="amber"
        onLabel="RADIO"
        offLabel="CLEAN"
        disabled={disabled}
      />

      <TacticalField label="Screen Shake" locked={disabled}>
        <TacticalSegmentedControl
          value={cue.screenShake ? 'on' : 'off'}
          onValueChange={(val) => patch({ screenShake: val === 'on' })}
          options={SHAKE_OPTIONS}
          accent="danger"
          size="sm"
          fullWidth
          disabled={disabled}
          ariaLabel="Screen Shake Cue"
        />
      </TacticalField>

      <TacticalField label="Backdrop Override" locked={disabled}>
        <TacticalCombobox
          value={cue.backdropOverride || ''}
          onChange={(backdropOverride) =>
            patch({ backdropOverride: backdropOverride || undefined })
          }
          options={backdropOptions}
          placeholder="Default cutscene backdrop..."
          creatable
          size="sm"
          disabled={disabled}
          ariaLabel="Backdrop Override"
        />
      </TacticalField>
    </div>
  );
};
