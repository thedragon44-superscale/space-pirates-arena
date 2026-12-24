// src/components/mapBuilder/composer/MapPropertiesModal.tsx
import React from 'react';
import { Globe, Lock, Save, Trash2 } from 'lucide-react';
import { MapType } from '../../../services/mapService';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { FloatingWindow } from '../../common/FloatingWindow';
import { MAP_TYPE_META } from './composerTypes';

export interface MapPropertiesModalProps {
  isOpen: boolean;
  onClose: () => void;
  boundsRef: React.RefObject<HTMLElement | null>;
  zIndex: number;
  onFocus: () => void;
  editingMapId: number | null;
  isAdmin: boolean;
  isUniversal: boolean;
  ownerUsername?: string;
  canEdit: boolean;
  mapType: MapType;
  mapName: string;
  mapDescription: string;
  arenaW: number;
  arenaH: number;
  placementCount: number;
  saving: boolean;
  dirty: boolean;
  statusMsg: string | null;
  errorMsg: string | null;
  onChangeName: (name: string) => void;
  onChangeDescription: (desc: string) => void;
  onSave: () => void;
  onToggleUniversal?: () => void;
  onDelete: () => void;
}

export const MapPropertiesModal: React.FC<MapPropertiesModalProps> = ({
  isOpen,
  onClose,
  boundsRef,
  zIndex,
  onFocus,
  editingMapId,
  isAdmin,
  isUniversal,
  ownerUsername,
  canEdit,
  mapType,
  mapName,
  mapDescription,
  arenaW,
  arenaH,
  placementCount,
  saving,
  dirty,
  statusMsg,
  errorMsg,
  onChangeName,
  onChangeDescription,
  onSave,
  onToggleUniversal,
  onDelete,
}) => {
  const typeMeta = MAP_TYPE_META[mapType];
  const saveAsCopy = editingMapId !== null && !canEdit;

  return (
    <FloatingWindow
      title="Map Properties"
      subtitle={`${editingMapId ? `Map #${editingMapId}` : 'Unsaved Map'} · ${arenaW}×${arenaH} · ${placementCount} placed`}
      badge={
        <div className="flex items-center gap-1 shrink-0">
          <Badge
            variant="outline"
            className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)]"
            style={{ color: typeMeta.accent }}
          >
            {typeMeta.short}
          </Badge>
          {dirty && (
            <Badge
              variant="outline"
              className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-amber)]/15 border-[var(--spa-amber)]/45 text-[var(--spa-amber)]"
            >
              Unsaved
            </Badge>
          )}
        </div>
      }
      accentColor={typeMeta.accent}
      isOpen={isOpen}
      onClose={onClose}
      defaultAnchor="top-right"
      defaultOffset={{ x: 16, y: 16 }}
      boundsRef={boundsRef}
      zIndex={zIndex}
      onFocus={onFocus}
      widthClass="w-[330px]"
      maxHeightClass="max-h-[calc(100%-32px)]"
      footer={
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            size="sm"
            disabled={saving || !mapName.trim()}
            onClick={onSave}
            className="w-full h-8 rounded-none font-display font-bold text-xs uppercase tracking-[0.12em] text-slate-950 bg-[var(--spa-amber)] hover:bg-[var(--spa-amber-hot)] transition-colors duration-75 ease-linear cursor-pointer"
          >
            <Save className="size-3.5" />
            <span>
              {saving
                ? 'Saving to PostgreSQL...'
                : saveAsCopy
                ? 'Save Copy to My Account'
                : editingMapId
                ? 'Save Map'
                : isAdmin
                ? 'Create & Save to Roster'
                : 'Save to My Account'}
            </span>
          </Button>

          {isAdmin && editingMapId !== null && onToggleUniversal && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={onToggleUniversal}
              className="w-full h-7 rounded-none font-mono font-bold text-[11px] uppercase tracking-wider bg-[var(--spa-cyan)]/12 hover:bg-[var(--spa-cyan)]/25 border-[var(--spa-cyan)]/40 text-[var(--spa-cyan)] transition-colors duration-75 ease-linear cursor-pointer"
            >
              {isUniversal ? <Lock className="size-3" /> : <Globe className="size-3" />}
              <span>{isUniversal ? 'Remove from Main Roster' : 'Add to Main Roster'}</span>
            </Button>
          )}

          {editingMapId !== null && canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={onDelete}
              className="w-full h-7 rounded-none font-mono font-bold text-[11px] uppercase tracking-wider bg-[var(--spa-danger)]/12 hover:bg-[var(--spa-danger)]/25 border-[var(--spa-danger)]/40 text-[var(--spa-danger)] transition-colors duration-75 ease-linear cursor-pointer"
            >
              <Trash2 className="size-3" />
              <span>Delete Map</span>
            </Button>
          )}
        </div>
      }
    >
      <div className="p-3.5 flex flex-col gap-3.5 text-xs font-mono">
        {/* Map Type Readout */}
        <div className="p-2.5 rounded-none bg-[var(--spa-surface-well)] border border-[var(--spa-border-dim)] flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
              Map Type
            </div>
            <div className="text-[11px] text-[var(--spa-text-primary)] font-sans truncate mt-0.5">
              {typeMeta.modesLabel}
              {editingMapId !== null && (
                <span className="text-[var(--spa-text-muted)]">
                  {' '}
                  · {isUniversal ? 'Main Roster' : ownerUsername ? `Private (${ownerUsername})` : 'Private'}
                </span>
              )}
            </div>
          </div>
          <Badge
            variant="outline"
            className="h-5 rounded-none px-2 text-[10px] font-mono font-bold uppercase bg-[var(--spa-surface-bulkhead)] border-[var(--spa-border-dim)] shrink-0"
            style={{ color: typeMeta.accent }}
          >
            {typeMeta.short}
          </Badge>
        </div>

        {/* Sector Identity */}
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
              Arena Name
            </Label>
            <Input
              type="text"
              value={mapName}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="Enter arena name..."
              className="h-8 rounded-none px-2.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] text-[var(--spa-text-primary)] font-sans text-xs font-bold"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label className="text-[10px] font-mono uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
              Tactical Description
            </Label>
            <Textarea
              rows={2}
              value={mapDescription}
              onChange={(e) => onChangeDescription(e.target.value)}
              placeholder="Short tactical notes for players..."
              className="min-h-0 rounded-none px-2.5 py-1.5 bg-[var(--spa-surface-well)] border-[var(--spa-border-dim)] focus-visible:border-[var(--spa-cyan)] resize-none font-sans text-xs text-[var(--spa-text-secondary)]"
            />
          </div>
        </div>

        {/* Locked SPA Viewport Dimensions */}
        <div className="flex flex-col gap-2 pt-3 border-t border-[var(--spa-border-dim)]">
          <span className="text-[10px] uppercase tracking-[0.12em] text-[var(--spa-text-secondary)] font-bold">
            Fixed SPA Viewport
          </span>

          <div className="p-3 rounded-none bg-[var(--spa-amber)]/[0.08] border border-[var(--spa-amber)]/35 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-[var(--spa-amber)] tabular-nums">
                {arenaW} × {arenaH} px
              </span>
              <Badge
                variant="outline"
                className="h-4 rounded-none px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[var(--spa-surface-well)] border-[var(--spa-amber)]/40 text-[var(--spa-amber)] gap-1"
              >
                <Lock className="size-2.5" />
                <span>Locked</span>
              </Badge>
            </div>
            <p className="text-[11px] font-sans text-[var(--spa-text-secondary)] leading-snug">
              Locked to the authoritative Space Pirate&apos;s Arena widescreen viewport.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-none bg-[var(--spa-danger)]/15 border border-[var(--spa-danger)]/50 text-[var(--spa-danger)] text-[11px]">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="p-2.5 rounded-none bg-[var(--spa-emerald)]/15 border border-[var(--spa-emerald)]/50 text-[var(--spa-emerald)] text-[11px]">
            {statusMsg}
          </div>
        )}
      </div>
    </FloatingWindow>
  );
};
