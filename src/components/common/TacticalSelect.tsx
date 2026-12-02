// src/components/common/TacticalSelect.tsx
// Backwards-compatible wrapper over GlassSelect for Sandbox Command Menu dropdowns.
import React from 'react';
import { GlassSelect, GlassSelectOption } from './GlassSelect';

export interface TacticalSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
}

interface TacticalSelectProps {
  value: string;
  options: TacticalSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  disabled?: boolean;
  accent?: 'cyan' | 'amber';
  title?: string;
}

export const TacticalSelect: React.FC<TacticalSelectProps> = ({
  value,
  options,
  onChange,
  placeholder = 'Select...',
  emptyText = 'No options available',
  disabled = false,
  accent = 'cyan',
  title,
}) => {
  const mapped: GlassSelectOption[] = options.map((opt) => ({
    value: opt.value,
    label: opt.label,
    sublabel: opt.sublabel,
    badge: opt.badge,
  }));

  return (
    <GlassSelect
      value={value}
      options={mapped}
      onChange={onChange}
      placeholder={placeholder}
      emptyText={emptyText}
      disabled={disabled}
      accent={accent}
      size="sm"
      className="flex-1 min-w-0"
      title={title}
    />
  );
};
