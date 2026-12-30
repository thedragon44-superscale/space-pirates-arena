// src/components/admin/gameModes/editor/editorSectionTypes.ts
// Shared prop contract for SPAGameModesEditor form sections.
import type { SPAGameMode } from '../../../../services/spaService';

export interface ModeEditorSectionProps {
  draft: SPAGameMode;
  savedSelected: SPAGameMode | null;
  patchDraft: (patch: Partial<SPAGameMode>) => void;
  patchRules: (patch: Partial<SPAGameMode['rules']>) => void;
  patchWin: (patch: Partial<SPAGameMode['winConditions']>) => void;
  isTopDirty: <K extends keyof SPAGameMode>(key: K) => boolean;
  isRuleDirty: <K extends keyof SPAGameMode['rules']>(key: K) => boolean;
  isWinDirty: <K extends keyof SPAGameMode['winConditions']>(key: K) => boolean;
}
