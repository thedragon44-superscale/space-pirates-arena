// src/components/admin/panels/storefrontAdmin/StorefrontPromosTab.tsx
import React from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { StorePromoCode } from '@/services/storeService';
import {
  DeckButton,
  InlineConfirmArm,
  TacticalDateTimePicker,
  TacticalField,
  TacticalNumberInput,
  TacticalSwitch,
  TacticalSwitchRow,
} from '../../ui';

export interface StorefrontPromosTabProps {
  promos: StorePromoCode[];
  editingPromoId: number | null;
  promoCode: string;
  promoPct: number;
  promoMaxUses: string;
  promoExpires: string;
  promoActive: boolean;
  saving: boolean;
  onResetPromoForm: () => void;
  onPromoCodeChange: (v: string) => void;
  onPromoPctChange: (v: number) => void;
  onPromoMaxUsesChange: (v: string) => void;
  onPromoExpiresChange: (v: string) => void;
  onPromoActiveChange: (v: boolean) => void;
  onSavePromo: () => void;
  onSelectPromoForEdit: (promo: StorePromoCode) => void;
  onTogglePromo: (promo: StorePromoCode) => void;
  onDeletePromo: (promo: StorePromoCode) => void;
}

export const StorefrontPromosTab: React.FC<StorefrontPromosTabProps> = ({
  promos,
  editingPromoId,
  promoCode,
  promoPct,
  promoMaxUses,
  promoExpires,
  promoActive,
  saving,
  onResetPromoForm,
  onPromoCodeChange,
  onPromoPctChange,
  onPromoMaxUsesChange,
  onPromoExpiresChange,
  onPromoActiveChange,
  onSavePromo,
  onSelectPromoForEdit,
  onTogglePromo,
  onDeletePromo,
}) => (
  <div className="flex-1 min-h-0 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-0">
    <div className="lg:col-span-5 min-h-0 overflow-y-auto p-4 border-b-2 lg:border-b-0 lg:border-r-2 border-[var(--spa-border-dim)] bg-[var(--spa-bg-deck)]">
      <div className="rounded-none border-2 border-[var(--spa-border-dim)] bg-[var(--spa-surface-bulkhead)] p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between border-b-2 border-[var(--spa-border-dim)] pb-2">
          <span className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[var(--spa-emerald)]">
            {editingPromoId ? `Edit Promo: ${promoCode}` : 'Create Promo Code'}
          </span>
          {editingPromoId && (
            <DeckButton type="button" size="sm" variant="ghost" onClick={onResetPromoForm}>
              New Promo
            </DeckButton>
          )}
        </div>

        <TacticalField label="Promo Code" helpKey="store.promo.code">
          <input
            type="text"
            value={promoCode}
            onChange={(e) => onPromoCodeChange(e.target.value.toUpperCase())}
            placeholder="FLEET20"
            className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs font-bold uppercase"
          />
        </TacticalField>

        <div className="grid grid-cols-2 gap-2.5">
          <TacticalField label="Discount Percent" helpKey="store.promo.discountPercent">
            <TacticalNumberInput
              min={1}
              max={100}
              step={5}
              integer
              unit="%"
              size="md"
              scrubbable
              value={promoPct}
              onCommit={onPromoPctChange}
            />
          </TacticalField>

          <TacticalField label="Max Uses (Blank = ∞)" helpKey="store.promo.maxUses">
            <input
              type="number"
              min="1"
              value={promoMaxUses}
              onChange={(e) => onPromoMaxUsesChange(e.target.value)}
              placeholder="Unlimited"
              className="spa-input-deck h-8 w-full px-2.5 font-mono text-xs spa-tabular"
            />
          </TacticalField>
        </div>

        <TacticalField label="Expires At (Optional · UTC)" helpKey="store.promo.expiresAt">
          <TacticalDateTimePicker
            value={promoExpires}
            onChange={onPromoExpiresChange}
            size="md"
            placeholder="NO EXPIRY"
            ariaLabel="Promo Code Expiration"
          />
        </TacticalField>

        <TacticalSwitchRow
          label="Promo Active"
          helpKey="store.promo.isActive"
          size="sm"
          accent="emerald"
          checked={promoActive}
          onCheckedChange={onPromoActiveChange}
        />

        <DeckButton
          type="button"
          size="md"
          variant="emerald"
          disabled={saving || !promoCode.trim()}
          onClick={onSavePromo}
          className="w-full"
        >
          <Check className="size-3.5" />
          <span>{editingPromoId ? 'Update Promo Code' : 'Save Promo Code'}</span>
        </DeckButton>
      </div>
    </div>

    <div className="lg:col-span-7 min-h-0 overflow-y-auto p-4 flex flex-col gap-2">
      {promos.map((p) => {
        const isSelected = editingPromoId === p.id;
        return (
          <div
            key={p.id}
            onClick={() => onSelectPromoForEdit(p)}
            className={cn(
              'p-3 rounded-none border-2 flex items-center justify-between gap-3 cursor-pointer spa-snap',
              isSelected
                ? 'bg-[var(--spa-emerald-dim)] border-[var(--spa-emerald)] border-l-4'
                : 'bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] hover:border-[var(--spa-border-bright)]'
            )}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono font-bold text-sm text-[var(--spa-amber-hot)] select-text">
                  {p.code}
                </span>
                <span className="px-1.5 py-0.5 bg-[var(--spa-emerald-dim)] border border-[var(--spa-emerald)] font-mono text-[10px] font-bold text-[var(--spa-emerald)]">
                  {p.discountPercent}% OFF
                </span>
                {!p.isActive && (
                  <span className="px-1.5 py-0.5 bg-[var(--spa-danger-dim)] border border-[var(--spa-danger)] font-mono text-[10px] font-bold uppercase text-[var(--spa-danger)]">
                    INACTIVE
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-[var(--spa-text-secondary)] mt-0.5 spa-tabular">
                Used {p.usageCount}
                {p.maxUses != null ? ` / ${p.maxUses}` : ' / ∞'}
                {p.expiresAt ? ` · Expires ${new Date(p.expiresAt).toLocaleString()}` : ' · No Expiry'}
              </div>
            </div>
            <div
              className="flex items-center gap-2 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <TacticalSwitch
                size="sm"
                accent="emerald"
                checked={p.isActive}
                onCheckedChange={() => onTogglePromo(p)}
                ariaLabel={`Toggle promo ${p.code}`}
              />
              <InlineConfirmArm
                iconOnly
                disabled={saving}
                confirmPrompt="DEL?"
                ariaLabel={`Delete promo ${p.code}`}
                onConfirm={() => onDeletePromo(p)}
              />
            </div>
          </div>
        );
      })}
      {promos.length === 0 && (
        <div className="text-xs font-mono text-[var(--spa-text-muted)] py-10 text-center border-2 border-dashed border-[var(--spa-border-dim)]">
          No promo codes created yet.
        </div>
      )}
    </div>
  </div>
);
