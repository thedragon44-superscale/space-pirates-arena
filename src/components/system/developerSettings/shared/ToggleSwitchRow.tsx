// src/components/system/developerSettings/shared/ToggleSwitchRow.tsx
import React, { useId } from 'react';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { TelemetryWell } from '@/components/ui/tactical';

export interface ToggleSwitchRowProps {
  title: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

export const ToggleSwitchRow: React.FC<ToggleSwitchRowProps> = ({
  title,
  description,
  checked,
  onChange,
}) => {
  const id = useId();
  return (
    <TelemetryWell contentClassName="flex items-center justify-between gap-3 px-3.5 py-2.5 font-sans">
      <Label
        htmlFor={id}
        className="flex flex-col items-start gap-0.5 min-w-0 flex-1 cursor-pointer"
      >
        <span className="text-xs font-semibold text-[var(--spa-text-primary)] leading-snug">
          {title}
        </span>
        <span className="text-[11px] font-normal text-[var(--spa-text-secondary)] leading-snug">
          {description}
        </span>
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} />
    </TelemetryWell>
  );
};
