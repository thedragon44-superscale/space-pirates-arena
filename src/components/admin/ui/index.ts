// src/components/admin/ui/index.ts
// Barrel exports for the Toonami Broadcast Deck Admin UI Kit.
export * from './DeckButton';
export * from './TacticalField';
export * from './TacticalNumberInput';
export * from './TacticalSliderField';
export * from './TacticalCurrencyInput';
export * from './TacticalSelect';
export * from './TacticalCombobox';
export * from './TacticalSwitch';
export * from './TacticalSegmentedControl';
export * from './TacticalChipMatrix';
export * from './TacticalMediaSlot';
export * from './SpriteFramingDeck';
export * from './TacticalAudioStrip';
export * from './TacticalDateTimePicker';
export * from './ValidatedJsonDrawer';
export * from './StageCueBuilder';
export * from './MissionOverridesBuilder';
export * from './InlineConfirmArm';
export * from './AdminConfirmDialog';
export * from './WorkbenchCommitBar';

// Re-export shared Phase 1 primitives so admin panels share a single canonical source
export {
  BufferedNumberInput,
  type BufferedNumberInputProps,
} from '@/components/mapBuilder/shared/BufferedNumberInput';
export {
  useUndoStack,
  type UndoStackResult,
} from '@/components/mapBuilder/shared/useUndoStack';
export {
  ConfirmDeleteDialog,
  type ConfirmDeleteDialogProps,
} from '@/components/mapBuilder/shared/ConfirmDeleteDialog';
