// src/components/admin/ui/MissionOverridesBuilder.tsx
// Structured Broadcast Deck builder for MissionAssemblerPanel ruleset/mission overrides
// paired with a collapsible ValidatedJsonDrawer for raw inspection.
import React from 'react';
import { cn } from '@/lib/utils';
import { TacticalField } from './TacticalField';
import { TacticalNumberInput } from './TacticalNumberInput';
import { TacticalSwitchRow } from './TacticalSwitch';
import { ValidatedJsonDrawer } from './ValidatedJsonDrawer';

export interface MissionOverrideFieldDef {
  key: string;
  label: string;
  type: 'number' | 'boolean';
  min?: number;
  max?: number;
  step?: number;
  integer?: boolean;
  unit?: string;
  defaultValue: number | boolean;
  helpKey?: string;
}

export interface MissionOverridesBuilderProps {
  overrides: Record<string, unknown>;
  onChange: (next: Record<string, unknown>) => void;
  fields: ReadonlyArray<MissionOverrideFieldDef>;
  onJsonValidityChange?: (isValid: boolean) => void;
  disabled?: boolean;
  className?: string;
}

export const MissionOverridesBuilder: React.FC<MissionOverridesBuilderProps> = ({
  overrides,
  onChange,
  fields,
  onJsonValidityChange,
  disabled = false,
  className,
}) => {
  const setKey = (key: string, val: number | boolean | undefined) => {
    const next = { ...overrides };
    if (val === undefined) {
      delete next[key];
    } else {
      next[key] = val;
    }
    onChange(next);
  };

  return (
    <div className={cn('flex flex-col gap-2.5', className)}>
      {fields.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {fields.map((def) => {
            const hasOverride = def.key in overrides;
            const rawVal = overrides[def.key];

            if (def.type === 'boolean') {
              const checked =
                typeof rawVal === 'boolean' ? rawVal : Boolean(def.defaultValue);
              return (
                <TacticalSwitchRow
                  key={def.key}
                  label={def.label}
                  checked={checked}
                  onCheckedChange={(v) => setKey(def.key, v)}
                  size="sm"
                  accent="cyan"
                  helpKey={def.helpKey}
                  dirty={hasOverride}
                  baselineChecked={Boolean(def.defaultValue)}
                  onUndo={hasOverride ? () => setKey(def.key, undefined) : undefined}
                  disabled={disabled}
                />
              );
            }

            const numVal =
              typeof rawVal === 'number' && Number.isFinite(rawVal)
                ? rawVal
                : Number(def.defaultValue);

            return (
              <TacticalField
                key={def.key}
                label={def.label}
                helpKey={def.helpKey}
                dirty={hasOverride}
                baselineLabel={String(def.defaultValue)}
                onUndo={hasOverride ? () => setKey(def.key, undefined) : undefined}
                locked={disabled}
              >
                <TacticalNumberInput
                  value={numVal}
                  onCommit={(v) => setKey(def.key, v)}
                  min={def.min}
                  max={def.max}
                  step={def.step}
                  integer={def.integer}
                  unit={def.unit}
                  size="sm"
                  disabled={disabled}
                  ariaLabel={def.label}
                />
              </TacticalField>
            );
          })}
        </div>
      )}

      <ValidatedJsonDrawer
        label="Raw Mission Overrides JSON"
        value={overrides}
        onChangeValid={(parsed) => {
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            onChange(parsed as Record<string, unknown>);
          }
        }}
        onValidityChange={onJsonValidityChange}
        disabled={disabled}
      />
    </div>
  );
};
