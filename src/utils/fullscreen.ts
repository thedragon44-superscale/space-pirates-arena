export interface FullscreenAttemptResult {
  ok: boolean;
  error: string | null;
}

export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

export function getBrowserFullscreenSync(): boolean {
  return typeof document !== 'undefined' && Boolean(document.fullscreenElement);
}

export async function getFullscreenState(): Promise<boolean> {
  if (isTauriEnv()) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      return await getCurrentWindow().isFullscreen();
    } catch {
      return false;
    }
  }
  return getBrowserFullscreenSync();
}

export async function enterFullscreen(): Promise<FullscreenAttemptResult> {
  if (isTauriEnv()) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      await win.setFullscreen(true);
      return { ok: true, error: null };
    } catch (err) {
      const msg =
        err instanceof Error && err.message.trim()
          ? err.message
          : 'Unable to enter desktop fullscreen mode.';
      return { ok: false, error: msg };
    }
  }

  if (typeof document === 'undefined') {
    return { ok: false, error: 'Fullscreen API is unavailable in this environment.' };
  }

  if (document.fullscreenElement) {
    return { ok: true, error: null };
  }

  const root = document.documentElement;
  if (!root || typeof root.requestFullscreen !== 'function') {
    return { ok: false, error: 'Fullscreen mode is not supported by this browser.' };
  }

  try {
    // Invoke synchronously before awaiting so Chrome preserves the user-gesture token.
    const requestPromise = root.requestFullscreen();
    await requestPromise;
    if (document.fullscreenElement) {
      return { ok: true, error: null };
    }
    return {
      ok: false,
      error: 'Browser blocked fullscreen entry. Click the button again to continue.',
    };
  } catch (err) {
    const msg =
      err instanceof Error && err.message.trim()
        ? err.message
        : 'Fullscreen request was blocked by the browser.';
    return { ok: false, error: msg };
  }
}

export async function exitFullscreen(): Promise<void> {
  if (isTauriEnv()) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      if (await win.isFullscreen()) {
        await win.setFullscreen(false);
      }
    } catch {
      // Ignore fullscreen exit errors during window teardown.
    }
    return;
  }

  try {
    if (typeof document !== 'undefined' && document.fullscreenElement) {
      await document.exitFullscreen();
    }
  } catch {
    // Ignore browser rejection if fullscreen is already inactive.
  }
}

export function subscribeFullscreenChange(
  onChange: (isFull: boolean) => void
): () => void {
  const handleBrowserChange = () => {
    onChange(getBrowserFullscreenSync());
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('fullscreenchange', handleBrowserChange);
  }

  let unlistenTauri: (() => void) | undefined;
  let cancelled = false;

  if (isTauriEnv()) {
    import('@tauri-apps/api/window')
      .then(async ({ getCurrentWindow }) => {
        if (cancelled) return;
        const win = getCurrentWindow();
        const unlisten = await win.onResized(async () => {
          try {
            onChange(await win.isFullscreen());
          } catch {
            // Ignore fullscreen state read errors during window teardown.
          }
        });
        if (cancelled) {
          unlisten();
          return;
        }
        unlistenTauri = unlisten;
      })
      .catch(() => {});
  }

  return () => {
    cancelled = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('fullscreenchange', handleBrowserChange);
    }
    if (unlistenTauri) unlistenTauri();
  };
}

export function subscribeFullscreenError(onError: () => void): () => void {
  if (typeof document === 'undefined') {
    return () => {};
  }
  document.addEventListener('fullscreenerror', onError);
  return () => {
    document.removeEventListener('fullscreenerror', onError);
  };
}
