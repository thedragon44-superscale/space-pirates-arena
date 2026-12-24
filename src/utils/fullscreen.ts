export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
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
  return Boolean(document.fullscreenElement);
}

export async function toggleFullscreen(): Promise<boolean> {
  if (isTauriEnv()) {
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const win = getCurrentWindow();
      const next = !(await win.isFullscreen());
      await win.setFullscreen(next);
      return next;
    } catch {
      return false;
    }
  }

  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      return true;
    } else {
      await document.exitFullscreen();
      return false;
    }
  } catch {
    return Boolean(document.fullscreenElement);
  }
}

export function subscribeFullscreenChange(
  onChange: (isFull: boolean) => void
): () => void {
  const handleBrowserChange = () => {
    onChange(Boolean(document.fullscreenElement));
  };

  document.addEventListener('fullscreenchange', handleBrowserChange);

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
    document.removeEventListener('fullscreenchange', handleBrowserChange);
    if (unlistenTauri) unlistenTauri();
  };
}
