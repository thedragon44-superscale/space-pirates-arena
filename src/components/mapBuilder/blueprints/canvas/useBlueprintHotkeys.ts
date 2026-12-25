// src/components/mapBuilder/blueprints/canvas/useBlueprintHotkeys.ts
import { useEffect, useState } from 'react';
import { useHotkeys } from 'react-hotkeys-hook';
import type { EnvBlueprint, EnvComponentSpec } from '../../../../services/envService';
import { type CanvasToolMode, isInteractiveControlTarget } from '../../shared/editorHotkeys';

export interface UseBlueprintHotkeysParams {
  hotkeysDisabled: boolean;
  blueprint: EnvBlueprint | null;
  previewMotion: boolean;
  testShotMode: boolean;
  setTestShotMode: (next: boolean) => void;
  toolMode: CanvasToolMode;
  selectedIndex: number | null;
  canUndo: boolean;
  canRedo: boolean;
  onChangeToolMode: (mode: CanvasToolMode) => void;
  onSelectIndex: (idx: number | null) => void;
  onUndo: () => void;
  onRedo: () => void;
  onDuplicateSelected: () => void;
  onNudgeSelected: (dx: number, dy: number) => void;
  onChangeComponents: (components: EnvComponentSpec[]) => void;
}

export function useBlueprintHotkeys({
  hotkeysDisabled,
  blueprint,
  previewMotion,
  testShotMode,
  setTestShotMode,
  toolMode,
  selectedIndex,
  canUndo,
  canRedo,
  onChangeToolMode,
  onSelectIndex,
  onUndo,
  onRedo,
  onDuplicateSelected,
  onNudgeSelected,
  onChangeComponents,
}: UseBlueprintHotkeysParams) {
  const [spaceDown, setSpaceDown] = useState<boolean>(false);

  // Clear Space hold-to-pan on window blur or when a modal disables hotkeys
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
      enabled: !hotkeysDisabled && Boolean(blueprint) && !previewMotion && !testShotMode,
      preventDefault: true,
      ignoreEventWhen: (e) =>
        e.repeat || e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'p',
    () => onChangeToolMode('place'),
    {
      enabled: !hotkeysDisabled && Boolean(blueprint) && !previewMotion && !testShotMode,
      preventDefault: true,
      ignoreEventWhen: (e) =>
        e.repeat || e.metaKey || e.ctrlKey || e.altKey || isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'escape',
    () => {
      if (testShotMode) {
        setTestShotMode(false);
        return;
      }
      if (toolMode === 'place') {
        onChangeToolMode('select');
        return;
      }
      onSelectIndex(null);
    },
    {
      enabled: !hotkeysDisabled && Boolean(blueprint),
      preventDefault: true,
      ignoreEventWhen: (e) => e.repeat || isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'mod+z',
    () => onUndo(),
    {
      enabled: !hotkeysDisabled && Boolean(blueprint) && !previewMotion && canUndo,
      preventDefault: true,
      ignoreEventWhen: (e) => isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'mod+shift+z',
    () => onRedo(),
    {
      enabled: !hotkeysDisabled && Boolean(blueprint) && !previewMotion && canRedo,
      preventDefault: true,
      ignoreEventWhen: (e) => isInteractiveControlTarget(e.target),
    }
  );

  useHotkeys(
    'mod+d',
    () => onDuplicateSelected(),
    {
      enabled:
        !hotkeysDisabled &&
        Boolean(blueprint) &&
        !previewMotion &&
        !testShotMode &&
        selectedIndex !== null,
      preventDefault: true,
      ignoreEventWhen: (e) => e.repeat || isInteractiveControlTarget(e.target),
    }
  );

  const canNudgeSelected = Boolean(
    !hotkeysDisabled && blueprint && !previewMotion && !testShotMode && selectedIndex !== null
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

  const canDeleteSelectedComponent = Boolean(
    !hotkeysDisabled &&
      blueprint &&
      !previewMotion &&
      !testShotMode &&
      selectedIndex !== null &&
      blueprint.components.length >= 1
  );
  useHotkeys(
    'delete, backspace',
    () => {
      if (!blueprint || selectedIndex === null || blueprint.components.length === 0) return;
      onChangeComponents(blueprint.components.filter((_, i) => i !== selectedIndex));
      onSelectIndex(null);
    },
    {
      enabled: canDeleteSelectedComponent,
      preventDefault: true,
      ignoreEventWhen: (e) => e.repeat || isInteractiveControlTarget(e.target),
    }
  );

  return { spaceDown };
}
