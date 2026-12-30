// src/app/lazyStudios.tsx
// App-level view types and compile-time __ENABLE_ADMIN_TOOLS__-guarded lazy studio loaders.
import React from 'react';

export type AppView =
  | 'login'
  | 'main-menu'
  | 'barracks'
  | 'campaign-mode'
  | 'store'
  | 'comms'
  | 'space-pirates-arena'
  | 'spa-admin'
  | 'campaign-builder'
  | 'accounts-admin'
  | 'developer-settings'
  | 'universal-map-builder';

export type ArenaOverlay =
  | null
  | 'barracks'
  | 'store'
  | 'universal-map-builder'
  | 'spa-admin'
  | 'campaign-builder'
  | 'accounts-admin'
  | 'developer-settings';

export interface PendingNavConfirm {
  warnings: string[];
  onConfirm: () => void;
}

// Compile-time guarded lazy studio tools — eliminated from player release builds
export const LazySPAAdminDashboard = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('../components/admin/spaAdmin').then((m) => ({
        default: m.SPAAdminDashboard,
      }))
    )
  : null;

export const LazyCampaignBuilderStudio = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('../components/admin/campaign/CampaignBuilderStudio').then((m) => ({
        default: m.CampaignBuilderStudio,
      }))
    )
  : null;

export const LazyAccountsAdminDashboard = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('../components/admin/accountsAdmin').then((m) => ({
        default: m.AccountsAdminDashboard,
      }))
    )
  : null;

export const LazyUnifiedMediaLibraryWindow = __ENABLE_ADMIN_TOOLS__
  ? React.lazy(() =>
      import('../components/admin/panels/UnifiedMediaLibraryWindow').then((m) => ({
        default: m.UnifiedMediaLibraryWindow,
      }))
    )
  : null;

export const LazyUniversalMapBuilder = React.lazy(() =>
  import('../components/mapBuilder/UniversalMapBuilder').then((m) => ({
    default: m.UniversalMapBuilder,
  }))
);

export const StudioFallback = (
  <div className="h-full w-full spa-backdrop-combat-flash text-[var(--spa-amber-hot)] font-mono text-xs uppercase tracking-[0.18em] flex items-center justify-center">
    Loading Studio Workbench...
  </div>
);
