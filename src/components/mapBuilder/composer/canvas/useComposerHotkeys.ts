// src/components/mapBuilder/composer/canvas/useComposerHotkeys.ts
import { useEffect, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import { type CanvasToolMode, isInteractiveControlTarget } from '../../shared/editorHotkeys';

export interface UseComposerHotkeysParams {
  hotkeysDisabled: boolean;
  hasActiveMap: boolean;
  previewMotion: boolean;
  toolMode: CanvasToolMode;
  selectedIdx: number | null;
  canUndo: boolean;
  canRedo: boolean;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  onSelectIdx: (idx: number | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onDuplicateSelected: () => void;
  onNudgeSelected: (dx: number, dy: number) => void;
  onRemovePlacement: (idx: number) => void;
}

export function useComposerHotkeys({
  hotkeysDisabled,
  hasActiveMap,
  previewMotion,
  toolMode,
  selectedIdx,
  canUndo,
  canRedo,
  onChangeToolMode,
  onSelectIdx,
  onUndo,
  onRedo,
  onDuplicateSelected,
  onNudgeSelected,
  onRemovePlacement,
}: UseComposerHotkeysParams) {
  const [spaceDown, setSpaceDown] = useState<boolean>(false);

  // Release pan state on window blur or when a modal disables canvas hotkeys
  useEffect(() => {
    if (hotkeysDisabled) setSpaceDown(false);
  }, [hotkeysDisabled]);

  useEffect(() => {
    const handleBlur = () => setSpaceDown(false);
    window.addEventListener('blur', handleBlur);
    return () => window.removeEventListener('blur', handleBlur);
  }, []);

  useHotkeys(
    'space',
    (e) => {
      if (!e.repeat) setSpaceDown(true);
    },
    {
      enabled: !hotkeysDisabled,
      preventDefault: true,
      keydown: true,
      keyup: false,
      ignoreEventWhen: (e) => isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'space',
    () => setSpaceDown(false),
    {
      enabled: !hotkeysDisabled,
      keydown: false,
      keyup: true,
      enableOnFormTags: true,
    }
  );

  useHotkeys(
    'v',
    () => onChangeToolMode('select'),
    {
      enabled: !hotkeysDisabled && hasActiveMap && !previewMotion,
      preventDefault: true,
      ignoreEventWhen: (e) =>
        e.repeat || e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'p',
    () => onChangeToolMode('place'),
    {
      enabled: !hotkeysDisabled && hasActiveMap && !previewMotion,
      preventDefault: true,
      ignoreEventWhen: (e) =>
        e.repeat || e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'escape',
    () => {
      if (toolMode === 'place') {
        onChangeToolMode('select');
        return;
      }
      onSelectIdx(null);
    },
    {
      enabled: !hotkeysDisabled && hasActiveMap,
      preventDefault: true,
      ignoreEventWhen: (e) => e.repeat || isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'mod+z',
    () => onUndo(),
    {
      enabled: !hotkeysDisabled && hasActiveMap && !previewMotion && canUndo,
      preventDefault: true,
      ignoreEventWhen: (e) => isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'mod+shift+z',
    () => onRedo(),
    {
      enabled: !hotkeysDisabled && hasActiveMap && !previewMotion && canRedo,
      preventDefault: true,
      ignoreEventWhen: (e) => isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'mod+d',
    () => onDuplicateSelected(),
    {
      enabled: !hotkeysDisabled && hasActiveMap && !previewMotion && selectedIdx !== null,
      preventDefault: true,
      ignoreEventWhen: (e) => e.repeat || isInteractiveControlTarget(e.target),
    }
  );

  const canNudgeSelected = Boolean(
    !hotkeysDisabled && hasActiveMap && !previewMotion && selectedIdx !== null
  );

  useHotkeys('up', () => onNudgeSelected(0, -1), {
    enabled: canNudgeSelected,
    preventDefault: true,
    ignoreEventWhen: (e) =>
      e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
  });
  useHotkeys('down', () => onNudgeSelected(0, 1), {
    enabled: canNudgeSelected,
    preventDefault: true,
    ignoreEventWhen: (e) =>
      e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
  });
  useHotkeys('left', () => onNudgeSelected(-1, 0), {
    enabled: canNudgeSelected,
    preventDefault: true,
    ignoreEventWhen: (e) =>
      e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
  });
  useHotkeys('right', () => onNudgeSelected(1, 0), {
    enabled: canNudgeSelected,
    preventDefault: true,
    ignoreEventWhen: (e) =>
      e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
  });
  useHotkeys('shift+up', () => onNudgeSelected(0, -10), {
    enabled: canNudgeSelected,
    preventDefault: true,
    ignoreEventWhen: (e) =>
      e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
  });
  useHotkeys('shift+down', () => onNudgeSelected(0, 10), {
    enabled: canNudgeSelected,
    preventDefault: true,
    ignoreEventWhen: (e) =>
      e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
  });
  useHotkeys('shift+left', () => onNudgeSelected(-10, 0), {
    enabled: canNudgeSelected,
    preventDefault: true,
    ignoreEventWhen: (e) =>
      e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
  });
  useHotkeys('shift+right', () => onNudgeSelected(10, 0), {
    enabled: canNudgeSelected,
    preventDefault: true,
    ignoreEventWhen: (e) =>
      e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
  });

  const canDeleteSelectedPlacement = Boolean(
    !hotkeysDisabled && hasActiveMap && !previewMotion && selectedIdx !== null
  );
  useHotkeys(
    'delete, backspace',
    () => {
      if (selectedIdx === null) return;
      onRemovePlacement(selectedIdx);
    },
    {
      enabled: canDeleteSelectedPlacement,
      preventDefault: true,
      ignoreEventWhen: (e) => e.repeat || isInteractiveControlTarget(e.target),
    }
  );

  return { spaceDown };
}
