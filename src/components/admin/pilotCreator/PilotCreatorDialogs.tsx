// src/components/admin/pilotCreator/PilotCreatorDialogs.tsx
// Destructive delete confirmation and unsaved-change guard dialogs for SPAPilotCreatorPanel.

import React from 'react';
import { AdminConfirmDialog, UnsavedChangesGuardDialog } from '@/components/admin/ui';
import type { PilotProfile } from '../../../services/pilotAdminService';
import type { SPACosmeticKit } from '../../../services/spaService';
import type { PendingConfirmDelete } from './pilotCreatorUtils';
import type { CatalogViewKey, PendingCatalogNav } from './usePilotCreatorState';

export interface PilotCreatorDialogsProps {
  busy: boolean;
  pendingConfirmDelete: PendingConfirmDelete | null;
  onCancelDelete: () => void;
  onConfirmDelete: () => void;
  pendingPilotSwitch: PilotProfile | null;
  pilotDirtyCount: number;
  pilotName: string;
  onCancelPilotSwitch: () => void;
  onDiscardPilotSwitch: (next: PilotProfile) => void;
  onSavePilot: () => Promise<{ ok: boolean; kits?: SPACosmeticKit[] }>;
  onResetPilotDraftTo: (next: PilotProfile, kitsOverride?: SPACosmeticKit[]) => void;
  pendingCatalogNav: PendingCatalogNav | null;
  catalogView: CatalogViewKey;
  activeCatalogValidationError: string | null;
  onCancelCatalogNav: () => void;
  onResetCatalogViewDraft: (view: CatalogViewKey) => void;
  onExecuteCatalogNav: (action: PendingCatalogNav) => void;
  onSaveActiveCatalogDraft: () => Promise<boolean>;
}

export const PilotCreatorDialogs: React.FC<PilotCreatorDialogsProps> = ({
  busy,
  pendingConfirmDelete,
  onCancelDelete,
  onConfirmDelete,
  pendingPilotSwitch,
  pilotDirtyCount,
  pilotName,
  onCancelPilotSwitch,
  onDiscardPilotSwitch,
  onSavePilot,
  onResetPilotDraftTo,
  pendingCatalogNav,
  catalogView,
  activeCatalogValidationError,
  onCancelCatalogNav,
  onResetCatalogViewDraft,
  onExecuteCatalogNav,
  onSaveActiveCatalogDraft,
}) => {
  return (
    <>
      {/* Tier 2 Destructive Confirmation Dialog (Pilot / Doctrine / Skill / Perk) */}
      <AdminConfirmDialog
        open={pendingConfirmDelete !== null}
        title={
          pendingConfirmDelete
            ? `Delete ${pendingConfirmDelete.kind.toUpperCase()}`
            : 'Confirm Delete'
        }
        description={
          pendingConfirmDelete
            ? `Permanently delete ${pendingConfirmDelete.kind} "${pendingConfirmDelete.name}" from PostgreSQL?`
            : ''
        }
        accent="danger"
        confirmLabel={
          pendingConfirmDelete ? `Delete ${pendingConfirmDelete.kind}` : 'Delete'
        }
        busy={busy}
        impactItems={
          pendingConfirmDelete
            ? [
                { label: 'Record Type', value: pendingConfirmDelete.kind.toUpperCase() },
                { label: 'Name', value: pendingConfirmDelete.name, tone: 'danger' },
                {
                  label: 'Slug / ID',
                  value: `${pendingConfirmDelete.slug} (#${pendingConfirmDelete.id})`,
                },
              ]
            : undefined
        }
        onCancel={onCancelDelete}
        onConfirm={onConfirmDelete}
      />

      {/* Unsaved Pilot Switch Guard */}
      <UnsavedChangesGuardDialog
        open={pendingPilotSwitch !== null}
        title="Unsaved Pilot Changes"
        description={`You have ${pilotDirtyCount} unsaved edit(s) on "${pilotName || 'New Pilot'}". Save before switching pilots?`}
        saving={busy}
        onCancel={onCancelPilotSwitch}
        onDiscardAndContinue={() => {
          const next = pendingPilotSwitch;
          onCancelPilotSwitch();
          if (next) onDiscardPilotSwitch(next);
        }}
        onSaveAndContinue={async () => {
          const next = pendingPilotSwitch;
          const res = await onSavePilot();
          if (res.ok && next) {
            onCancelPilotSwitch();
            onResetPilotDraftTo(next, res.kits);
          }
        }}
      />

      {/* Unsaved Catalog Switch Guard (Ranks / Doctrines / Skills / Perks) */}
      <UnsavedChangesGuardDialog
        open={pendingCatalogNav !== null}
        title="Unsaved Catalog Changes"
        description={`You have unsaved edits in ${catalogView.toUpperCase()}. Save or discard before switching?`}
        saving={busy}
        canSave={!activeCatalogValidationError}
        onCancel={onCancelCatalogNav}
        onDiscardAndContinue={() => {
          const next = pendingCatalogNav;
          onCancelCatalogNav();
          onResetCatalogViewDraft(catalogView);
          if (next) onExecuteCatalogNav(next);
        }}
        onSaveAndContinue={async () => {
          const next = pendingCatalogNav;
          const ok = await onSaveActiveCatalogDraft();
          if (ok && next) {
            onCancelCatalogNav();
            onExecuteCatalogNav(next);
          }
        }}
      />
    </>
  );
};
