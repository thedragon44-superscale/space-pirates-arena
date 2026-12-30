// src/components/common/fleetDock/RapidDockPickerModal.tsx
import React from 'react';
import type { SPAUnitConfig } from '../../../services/spaService';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { ChamferButton, TacticalFrame } from '@/components/ui/tactical';
import { UnitCcgCard } from '../UnitCcgCard';
import type { PickerTarget } from './fleetDockTypes';

export interface RapidDockPickerModalProps {
  pickerTarget: PickerTarget | null;
  pickerSquadUnits: string[];
  replacingUnitClass: string | null;
  compatiblePickerUnits: SPAUnitConfig[];
  titleOverride?: string;
  maxSlots?: number;
  onClose: () => void;
  onDockUnit: (unitClass: string) => void;
}

export const RapidDockPickerModal: React.FC<RapidDockPickerModalProps> = ({
  pickerTarget,
  pickerSquadUnits,
  replacingUnitClass,
  compatiblePickerUnits,
  titleOverride,
  maxSlots = 5,
  onClose,
  onDockUnit,
}) => {
  return (
    <Dialog
      open={pickerTarget !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="sm:max-w-4xl lg:max-w-5xl max-h-[86vh] flex flex-col border-0 bg-transparent p-0 shadow-none"
      >
        <TacticalFrame
          variant="bulkhead"
          chamfer="lg"
          accent="cyan"
          className="max-h-[86vh] min-h-0"
          contentClassName="flex flex-col overflow-hidden"
        >
          <DialogHeader className="shrink-0 px-4 py-3 bg-[rgba(8,12,22,0.94)] border-b border-[var(--spa-border-dim)]">
            <div className="flex items-center justify-between gap-2">
              <div>
                <DialogDescription className="text-[9px] font-mono uppercase tracking-[0.16em] text-[var(--spa-cyan)]">
                  {pickerTarget?.replaceSlotIdx !== null &&
                  pickerTarget?.replaceSlotIdx !== undefined
                    ? `Replace Slot #${pickerTarget.replaceSlotIdx + 1} · Click a ship to swap`
                    : 'Rapid Dock · Click ships to fill squad'}
                </DialogDescription>
                <DialogTitle className="font-display text-base font-bold uppercase tracking-wider text-[var(--spa-text-primary)]">
                  {titleOverride ?? `Squad [${pickerTarget?.squadId ?? 1}]`} ({pickerSquadUnits.length}/{maxSlots})
                </DialogTitle>
                <p className="text-[9px] font-mono uppercase text-[var(--spa-text-muted)] mt-0.5">
                  All deployable chassis ({compatiblePickerUnits.length} available — AI behavior
                  governed by assigned Pilots)
                </p>
              </div>
              <ChamferButton type="button" variant="telemetry" size="xs" onClick={onClose}>
                Done
              </ChamferButton>
            </div>
          </DialogHeader>

          {pickerTarget !== null && (
            <ScrollArea className="flex-1 min-h-0 max-h-[68vh]">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 p-3">
                {compatiblePickerUnits.length === 0 && (
                  <div className="col-span-full py-8 text-center font-mono text-xs text-[var(--spa-text-muted)]">
                    No enabled units are compatible with this doctrine.
                  </div>
                )}
                {compatiblePickerUnits.map((unit) => {
                  const isCurrentReplacement = replacingUnitClass === unit.unitClass;

                  return (
                    <UnitCcgCard
                      key={unit.unitClass}
                      unit={unit}
                      isCurrent={isCurrentReplacement}
                      selected={isCurrentReplacement}
                      compact
                      onClick={() => onDockUnit(unit.unitClass)}
                    />
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </TacticalFrame>
      </DialogContent>
    </Dialog>
  );
};
