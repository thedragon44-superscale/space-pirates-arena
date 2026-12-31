// src/components/admin/cosmeticKitStudio/ColorFieldRow.tsx
// Compact color swatch picker row with conditional reset/clear control.

import React from 'react';
import { RotateCcw } from 'lucide-react';
import { ColorSwatchPicker } from '../../common/color/ColorSwatchPicker';
import { DeckIconButton } from '@/components/admin/ui';

export interface ColorFieldRowProps {
  label: string;
  value: string;
  fallback: string;
  /** When true (optional override channels), reset clears to ''. Otherwise resets to fallback hex. */
  allowClear?: boolean;
  onChange: (hex: string) => void;
}

export const ColorFieldRow: React.FC<ColorFieldRowProps> = ({
  label,
  value,
  fallback,
  allowClear = false,
  onChange,
}) => {
  const showReset = allowClear
    ? Boolean(value)
    : Boolean(value && value.trim().toLowerCase() !== fallback.trim().toLowerCase());
  return (
    <div className="flex items-center justify-between gap-2 py-1 border-b border-[var(--spa-border-dim)]/50 last:border-b-0">
      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--spa-text-secondary)] whitespace-normal break-words leading-tight text-balance">
        {label}
      </span>
      <div className="flex items-center gap-1 shrink-0">
        <ColorSwatchPicker
          value={value || fallback}
          onChange={onChange}
          title={label}
          showHexLabel
        />
        {showReset && (
          <DeckIconButton
            size="sm"
            variant="outline"
            title={allowClear ? `Clear ${label}` : `Reset ${label} to ${fallback}`}
            ariaLabel={`Reset ${label}`}
            onClick={() => onChange(allowClear ? '' : fallback)}
          >
            <RotateCcw className="size-3" />
          </DeckIconButton>
        )}
      </div>
    </div>
  );
};
