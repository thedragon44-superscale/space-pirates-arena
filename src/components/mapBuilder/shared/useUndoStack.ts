// src/components/mapBuilder/shared/useUndoStack.ts
import { useCallback, useState } from 'react';

type StateUpdater<T> = T | ((prev: T) => T);

interface UndoHistory<T> {
  past: T[];
  present: T;
  future: T[];
}

export interface UndoStackResult<T> {
  state: T;
  canUndo: boolean;
  canRedo: boolean;
  push: (next: StateUpdater<T>) => void;
  replace: (next: StateUpdater<T>) => void;
  undo: () => void;
  redo: () => void;
  reset: (next: T) => void;
}

function resolveUpdater<T>(updater: StateUpdater<T>, prev: T): T {
  return typeof updater === 'function' ? (updater as (p: T) => T)(prev) : updater;
}

export function useUndoStack<T>(initial: T, maxDepth = 50): UndoStackResult<T> {
  const [history, setHistory] = useState<UndoHistory<T>>(() => ({
    past: [],
    present: initial,
    future: [],
  }));

  const push = useCallback(
    (next: StateUpdater<T>) => {
      setHistory((prev) => {
        const resolved = resolveUpdater(next, prev.present);
        const nextPast =
          prev.past.length >= maxDepth
            ? [...prev.past.slice(prev.past.length - maxDepth + 1), prev.present]
            : [...prev.past, prev.present];
        return {
          past: nextPast,
          present: resolved,
          future: [],
        };
      });
    },
    [maxDepth],
  );

  const replace = useCallback((next: StateUpdater<T>) => {
    setHistory((prev) => ({
      ...prev,
      present: resolveUpdater(next, prev.present),
    }));
  }, []);

  const undo = useCallback(() => {
    setHistory((prev) => {
      if (prev.past.length === 0) return prev;
      const previous = prev.past[prev.past.length - 1];
      return {
        past: prev.past.slice(0, -1),
        present: previous,
        future: [prev.present, ...prev.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((prev) => {
      if (prev.future.length === 0) return prev;
      const [next, ...restFuture] = prev.future;
      const nextPast =
        prev.past.length >= maxDepth
          ? [...prev.past.slice(prev.past.length - maxDepth + 1), prev.present]
          : [...prev.past, prev.present];
      return {
        past: nextPast,
        present: next,
        future: restFuture,
      };
    });
  }, [maxDepth]);

  const reset = useCallback((next: T) => {
    setHistory({
      past: [],
      present: next,
      future: [],
    });
  }, []);

  return {
    state: history.present,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    push,
    replace,
    undo,
    redo,
    reset,
  };
}
