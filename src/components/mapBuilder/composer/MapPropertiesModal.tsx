// src/components/mapBuilder/composer/MapPropertiesModal.tsx
import React from 'react';
import { Lock, Save, Trash2 } from 'lucide-react';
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
  onDelete: () => void;
}

export const MapPropertiesModal: React.FC<MapPropertiesModalProps> = ({
  isOpen,
  onClose,
  boundsRef,
  zIndex,
  onFocus,
  editingMapId,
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
  onDelete,
}) => {
  const typeMeta = MAP_TYPE_META[mapType];

  return (
    <FloatingWindow
      title="Map Properties"
      subtitle={`${editingMapId ? `Map #${editingMapId}` : 'Unsaved Map'} · ${arenaW}×${arenaH} · ${placementCount} placed`}
      badge={
        <div className="flex items-center gap-1 shrink-0">
          <Badge
            variant="outline"
            className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[#040814]/90 border-white/12"
            style={{ color: typeMeta.accent }}
          >
            {typeMeta.short}
          </Badge>
          {dirty && (
            <Badge
              variant="outline"
              className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-amber-500/15 border-amber-400/40 text-amber-300"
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
            className="w-full h-8 font-display font-bold text-xs uppercase tracking-[0.12em] text-slate-950 bg-amber-400 hover:bg-amber-300 cursor-pointer"
          >
            <Save className="size-3.5" />
            <span>
              {saving ? 'Saving to PostgreSQL...' : editingMapId ? 'Save Map' : 'Create & Save Map'}
            </span>
          </Button>

          {editingMapId !== null && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={onDelete}
              className="w-full h-7 font-mono font-bold text-[11px] uppercase tracking-wider bg-rose-500/10 hover:bg-rose-500/25 border-rose-500/35 text-rose-300 cursor-pointer"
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
        <div className="p-2.5 rounded-none bg-[#040814]/88 border border-white/10 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
              Map Type
            </div>
            <div className="text-[11px] text-slate-200 font-sans truncate mt-0.5">
              {typeMeta.modesLabel}
            </div>
          </div>
          <Badge
            variant="outline"
            className="h-5 px-2 text-[10px] font-mono font-bold uppercase bg-[#040814] border-white/12 shrink-0"
            style={{ color: typeMeta.accent }}
          >
            {typeMeta.short}
          </Badge>
        </div>

        {/* Sector Identity */}
        <div className="flex flex-col gap-2.5">
          <div className="flex flex-col gap-1">
            <Label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Arena Name
            </Label>
            <Input
              type="text"
              value={mapName}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="Enter arena name..."
              className="h-8 px-2.5 bg-[#040814]/95 border-white/12 focus-visible:border-cyan-400/70 text-slate-100 font-sans text-xs font-bold"
            />
          </div>

          <div className="flex flex-col gap-1">
            <Label className="text-[10px] font-mono uppercase tracking-wider text-slate-400 font-bold">
              Tactical Description
            </Label>
            <Textarea
              rows={2}
              value={mapDescription}
              onChange={(e) => onChangeDescription(e.target.value)}
              placeholder="Short tactical notes for players..."
              className="min-h-0 px-2.5 py-1.5 bg-[#040814]/95 border-white/12 focus-visible:border-cyan-400/70 resize-none font-sans text-xs text-slate-300"
            />
          </div>
        </div>

        {/* Locked SPA Viewport Dimensions */}
        <div className="flex flex-col gap-2 pt-3 border-t border-white/[0.08]">
          <span className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
            Fixed SPA Viewport
          </span>

          <div className="p-3 rounded-none bg-amber-500/[0.07] border border-amber-400/30 flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-amber-300 tabular-nums">
                {arenaW} × {arenaH} px
              </span>
              <Badge
                variant="outline"
                className="h-4 px-1.5 py-0 text-[9px] font-mono font-bold uppercase bg-[#040814]/90 border-amber-400/35 text-amber-200 gap-1"
              >
                <Lock className="size-2.5" />
                <span>Locked</span>
              </Badge>
            </div>
            <p className="text-[11px] font-sans text-slate-400 leading-snug">
              Locked to the authoritative Space Pirate&apos;s Arena widescreen viewport.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div className="p-2.5 rounded-none bg-rose-500/15 border border-rose-500/50 text-rose-300 text-[11px]">
            {errorMsg}
          </div>
        )}
        {statusMsg && (
          <div className="p-2.5 rounded-none bg-emerald-500/15 border border-emerald-500/50 text-emerald-300 text-[11px]">
            {statusMsg}
          </div>
        )}
      </div>
    </FloatingWindow>
  );
};
