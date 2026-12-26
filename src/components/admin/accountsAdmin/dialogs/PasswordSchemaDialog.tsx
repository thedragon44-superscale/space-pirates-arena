import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Dices, SlidersHorizontal } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { TacticalFrame } from '@/components/ui/tactical';
import { type PasswordSchema, adminSavePasswordSchema } from '../../../../services/walletService';
import { DeckButton, TacticalField, TacticalNumberInput, TacticalSwitchRow } from '../../ui';
import { generateDryRunPassword } from '../accountsAdminUtils';

export interface PasswordSchemaDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  passwordSchema: PasswordSchema;
  schemaSample: string;
  onSaved: (schema: PasswordSchema, sample: string) => void;
}

export const PasswordSchemaDialog: React.FC<PasswordSchemaDialogProps> = ({
  open,
  onOpenChange,
  passwordSchema,
  schemaSample,
  onSaved,
}) => {
  const [schemaDraft, setSchemaDraft] = useState<PasswordSchema>(passwordSchema);
  const [dryRunSeed, setDryRunSeed] = useState<number>(1);
  const [busy, setBusy] = useState<boolean>(false);
  const [err, setErr] = useState<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (open) {
      setSchemaDraft(passwordSchema);
      setDryRunSeed((s) => s + 1);
      setErr(null);
    }
  }, [open, passwordSchema]);

  const schemaDryRunPreview = useMemo(
    () => generateDryRunPassword(schemaDraft, dryRunSeed),
    [schemaDraft, dryRunSeed]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    const payload: PasswordSchema = {
      ...schemaDraft,
      length: Math.max(8, Math.min(64, Math.round(schemaDraft.length || 16))),
      groupSize: Math.max(0, Math.min(16, Math.round(schemaDraft.groupSize || 0))),
    };
    setSchemaDraft(payload);
    setBusy(true);
    try {
      const { schema, sample } = await adminSavePasswordSchema(payload);
      if (!mountedRef.current) return;
      setSchemaDraft(schema);
      onSaved(schema, sample);
    } catch (error) {
      if (!mountedRef.current) return;
      setErr(error instanceof Error ? error.message : 'Failed to save password schema');
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] p-0 border-0 bg-transparent shadow-none overflow-hidden">
        <TacticalFrame
          variant="bulkhead"
          chamfer="md"
          accent="amber"
          className="w-full max-h-[90vh]"
          contentClassName="p-6 flex flex-col gap-4 overflow-y-auto"
        >
          <DialogHeader className="border-b border-[var(--spa-border-dim)] pb-3 pr-8">
            <DialogDescription className="text-[10px] font-mono uppercase tracking-[0.16em] text-[var(--spa-amber)] flex items-center gap-1.5">
              <SlidersHorizontal className="size-3.5" />
              <span>PostgreSQL admin_password_schema</span>
            </DialogDescription>
            <DialogTitle className="font-display text-lg font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
              Password Generator Schema
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="flex flex-col gap-3.5 font-mono text-xs">
            {/* Live Dry-Run Client Preview + Saved Server Sample */}
            <div className="p-3 bg-[var(--spa-bg-obsidian)] border-2 border-[var(--spa-amber)] flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold uppercase tracking-[0.1em] text-[var(--spa-amber-hot)]">
                  [LIVE DRY-RUN PREVIEW]
                </span>
                <DeckButton
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setDryRunSeed((s) => s + 1)}
                >
                  <Dices className="size-3" />
                  <span>Regenerate</span>
                </DeckButton>
              </div>
              <code className="text-sm font-bold text-[var(--spa-cyan)] select-text break-all">
                {schemaDryRunPreview}
              </code>
              {schemaSample && (
                <div className="text-[10px] text-[var(--spa-text-muted)] pt-1 border-t border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
                  <span>SAVED SERVER SAMPLE:</span>
                  <code className="text-[var(--spa-amber-hot)] select-text truncate">
                    {schemaSample}
                  </code>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <TacticalField label="Length (8–64)">
                <TacticalNumberInput
                  min={8}
                  max={64}
                  step={1}
                  integer
                  unit="ch"
                  size="md"
                  scrubbable
                  value={schemaDraft.length}
                  onCommit={(v) => setSchemaDraft((prev) => ({ ...prev, length: v }))}
                />
              </TacticalField>

              <TacticalField label="Group Size (0 = off)">
                <TacticalNumberInput
                  min={0}
                  max={16}
                  step={1}
                  integer
                  unit="grp"
                  size="md"
                  scrubbable
                  value={schemaDraft.groupSize}
                  onCommit={(v) => setSchemaDraft((prev) => ({ ...prev, groupSize: v }))}
                />
              </TacticalField>

              <TacticalField label="Group Separator">
                <Input
                  value={schemaDraft.groupSeparator}
                  maxLength={4}
                  onChange={(e) =>
                    setSchemaDraft((prev) => ({ ...prev, groupSeparator: e.target.value }))
                  }
                  placeholder="-"
                  className="spa-input-deck h-8 text-xs rounded-none"
                />
              </TacticalField>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <TacticalField label="Literal Prefix">
                <Input
                  value={schemaDraft.prefix}
                  maxLength={24}
                  onChange={(e) => setSchemaDraft((prev) => ({ ...prev, prefix: e.target.value }))}
                  placeholder="Optional (e.g. SPA-)"
                  className="spa-input-deck h-8 text-xs rounded-none"
                />
              </TacticalField>

              <TacticalField label="Allowed Symbols">
                <Input
                  value={schemaDraft.symbols}
                  onChange={(e) => setSchemaDraft((prev) => ({ ...prev, symbols: e.target.value }))}
                  placeholder="!@#$%^&*-_=+"
                  className="spa-input-deck h-8 text-xs rounded-none"
                />
              </TacticalField>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {(
                [
                  ['includeUppercase', 'Uppercase (A-Z)'],
                  ['includeLowercase', 'Lowercase (a-z)'],
                  ['includeDigits', 'Digits (0-9)'],
                  ['includeSymbols', 'Symbols'],
                  ['excludeAmbiguous', 'No O/0/I/l/1'],
                ] as const
              ).map(([key, label]) => (
                <TacticalSwitchRow
                  key={key}
                  label={label}
                  size="sm"
                  accent="cyan"
                  checked={schemaDraft[key]}
                  onCheckedChange={(v) => setSchemaDraft((prev) => ({ ...prev, [key]: v }))}
                />
              ))}
            </div>

            <TacticalField
              label="Custom Pattern Override (Optional)"
              hint="Tokens: U=upper, L=lower, d=digit, S=symbol, A=alphanumeric; other chars kept verbatim."
            >
              <Input
                value={schemaDraft.customPattern}
                maxLength={80}
                onChange={(e) =>
                  setSchemaDraft((prev) => ({ ...prev, customPattern: e.target.value }))
                }
                placeholder="e.g. UUU-LLLL-dddd-SS (leave blank for standard length mode)"
                className="spa-input-deck h-8 text-xs rounded-none"
              />
            </TacticalField>

            {err && (
              <div className="px-2.5 py-1.5 bg-[var(--spa-danger-dim)] border-2 border-[var(--spa-danger)] text-[var(--spa-danger)] text-[11px]">
                {err}
              </div>
            )}

            <DialogFooter className="gap-2 pt-1">
              <DeckButton
                type="button"
                size="md"
                variant="ghost"
                onClick={() => onOpenChange(false)}
              >
                Close
              </DeckButton>
              <DeckButton type="submit" size="md" variant="amber" disabled={busy}>
                {busy ? 'Saving...' : 'Save Schema'}
              </DeckButton>
            </DialogFooter>
          </form>
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
