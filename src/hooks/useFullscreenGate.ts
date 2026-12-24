// src/hooks/useFullscreenGate.ts
import { useCallback, useEffect, useState } from 'react';
import {
  enterFullscreen as requestEnterFullscreen,
  exitFullscreen as requestExitFullscreen,
  getBrowserFullscreenSync,
  getFullscreenState,
  isTauriEnv,
  subscribeFullscreenChange,
  subscribeFullscreenError,
} from '../utils/fullscreen';

export interface FullscreenGateController {
  isFullscreen: boolean;
  fsError: string | null;
  enterFullscreen: () => Promise<boolean>;
  exitFullscreen: () => Promise<void>;
  clearFsError: () => void;
}

export function useFullscreenGate(): FullscreenGateController {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => getBrowserFullscreenSync());
  const [fsError, setFsError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;

    if (isTauriEnv()) {
      getFullscreenState().then((full) => {
        if (mounted) {
          setIsFullscreen(full);
        }
      });
    } else {
      setIsFullscreen(getBrowserFullscreenSync());
    }

    const unsubscribeChange = subscribeFullscreenChange((full) => {
      if (!mounted) return;
      setIsFullscreen(full);
      if (full) {
        setFsError(null);
      }
    });

    const unsubscribeError = subscribeFullscreenError(() => {
      if (!mounted) return;
      setIsFullscreen(getBrowserFullscreenSync());
      setFsError('Browser rejected fullscreen mode. Click again to allow fullscreen.');
    });

    return () => {
      mounted = false;
      unsubscribeChange();
      unsubscribeError();
    };
  }, []);

  const enterFullscreen = useCallback(async (): Promise<boolean> => {
    setFsError(null);
    const result = await requestEnterFullscreen();
    if (result.ok) {
      setIsFullscreen(true);
      setFsError(null);
      return true;
    }
    setIsFullscreen(getBrowserFullscreenSync());
    setFsError(result.error ?? 'Unable to enter fullscreen mode.');
    return false;
  }, []);

  const exitFullscreen = useCallback(async (): Promise<void> => {
    setFsError(null);
    await requestExitFullscreen();
    if (!isTauriEnv()) {
      setIsFullscreen(getBrowserFullscreenSync());
    }
  }, []);

  const clearFsError = useCallback(() => {
    setFsError(null);
  }, []);

  return {
    isFullscreen,
    fsError,
    enterFullscreen,
    exitFullscreen,
    clearFsError,
  };
}
