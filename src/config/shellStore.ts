// src/config/shellStore.ts
// Lightweight global UI shell controller for GlobalNavHeader visibility, dynamic submode tags,
// unsaved-changes navigation guards, and the shell-mounted VariableInfoModal admin tab bridge.
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { AdminConfigTab } from '../constants/variableDocs';

export type NavigationGuardCheck = () => string | null;

interface ShellStoreState {
  submodeTag: string | null;
  submodeOwner: symbol | null;
  hideNavCount: number;
  navigationGuards: Record<string, NavigationGuardCheck>;
  activeAdminTab: AdminConfigTab | undefined;
  onNavigateAdminTab: ((tab: AdminConfigTab) => void) | null;

  setSubmodeTag: (tag: string | null, owner?: symbol) => void;
  clearSubmodeTag: (owner: symbol) => void;
  pushHideGlobalNav: () => void;
  popHideGlobalNav: () => void;
  registerNavigationGuard: (id: string, check: NavigationGuardCheck) => void;
  unregisterNavigationGuard: (id: string) => void;
  getActiveNavigationWarnings: (excludeIds?: string[]) => string[];
  setAdminTabBridge: (
    activeAdminTab: AdminConfigTab | undefined,
    onNavigateAdminTab: ((tab: AdminConfigTab) => void) | null
  ) => void;
}

export const useShellStore = create<ShellStoreState>((set, get) => ({
  submodeTag: null,
  submodeOwner: null,
  hideNavCount: 0,
  navigationGuards: {},
  activeAdminTab: undefined,
  onNavigateAdminTab: null,

  setSubmodeTag: (tag, owner) =>
    set({
      submodeTag: tag,
      submodeOwner: owner ?? null,
    }),

  clearSubmodeTag: (owner) =>
    set((state) =>
      state.submodeOwner === owner ? { submodeTag: null, submodeOwner: null } : state
    ),

  pushHideGlobalNav: () =>
    set((state) => ({ hideNavCount: state.hideNavCount + 1 })),

  popHideGlobalNav: () =>
    set((state) => ({ hideNavCount: Math.max(0, state.hideNavCount - 1) })),

  registerNavigationGuard: (id, check) =>
    set((state) => ({
      navigationGuards: { ...state.navigationGuards, [id]: check },
    })),

  unregisterNavigationGuard: (id) =>
    set((state) => {
      if (!(id in state.navigationGuards)) return state;
      const next = { ...state.navigationGuards };
      delete next[id];
      return { navigationGuards: next };
    }),

  getActiveNavigationWarnings: (excludeIds) => {
    const guards = get().navigationGuards;
    const excluded = excludeIds ? new Set(excludeIds) : null;
    const warnings: string[] = [];
    for (const [id, check] of Object.entries(guards)) {
      if (excluded?.has(id)) continue;
      const msg = check();
      if (msg && msg.trim()) {
        warnings.push(msg.trim());
      }
    }
    return warnings;
  },

  setAdminTabBridge: (activeAdminTab, onNavigateAdminTab) =>
    set({ activeAdminTab, onNavigateAdminTab }),
}));

/**
 * Sets GlobalNavHeader's dynamic submode tag while the calling component is mounted.
 * Uses an ownership symbol so unmounting a previous screen cannot clobber the next screen's tag.
 */
export function useSubmodeTag(tag: string | null, enabled = true): void {
  const ownerRef = useRef<symbol | null>(null);
  if (ownerRef.current === null) {
    ownerRef.current = Symbol('submodeTag');
  }

  useEffect(() => {
    if (!enabled) return;
    const owner = ownerRef.current!;
    useShellStore.getState().setSubmodeTag(tag, owner);
    return () => {
      useShellStore.getState().clearSubmodeTag(owner);
    };
  }, [tag, enabled]);
}

/**
 * Reference-counted hook to auto-hide GlobalNavHeader while a fullscreen match canvas
 * or blocking cutscene overlay is active.
 */
export function useHideGlobalNav(active = true): void {
  useEffect(() => {
    if (!active) return;
    useShellStore.getState().pushHideGlobalNav();
    return () => {
      useShellStore.getState().popHideGlobalNav();
    };
  }, [active]);
}

/**
 * Registers an unsaved-changes check with the shell navigation guard while mounted.
 * Return a non-empty warning string when dirty, or null when safe to navigate.
 */
export function useNavigationGuard(id: string, check: NavigationGuardCheck): void {
  const checkRef = useRef<NavigationGuardCheck>(check);
  checkRef.current = check;

  useEffect(() => {
    useShellStore.getState().registerNavigationGuard(id, () => checkRef.current());
    return () => {
      useShellStore.getState().unregisterNavigationGuard(id);
    };
  }, [id]);
}
