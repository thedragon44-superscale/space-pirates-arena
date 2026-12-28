// src/stores/useMediaLibraryStore.ts
import { create } from 'zustand';
import type { NarrativeAsset, NarrativeAssetCategory } from '../services/campaignAdminService';

export type MediaLibraryMode = 'browse' | 'upload' | 'cutout';

export interface MediaLibraryOpenOptions {
  category?: NarrativeAssetCategory;
  lockCategory?: boolean;
  /** Defaults to 'cutout' for new image uploads, 'upload' for audio, or 'browse' when browsing/picking */
  mode?: MediaLibraryMode;
  title?: string;
  /** Optional currently assigned filePath to highlight in browse mode */
  currentValue?: string;
  /** Optional default tags pre-filled in Snip & Upload / Batch Upload metadata */
  defaultTags?: string[];
  /** Optional local image file preloaded into SmartAssetDropzone for immediate pre-save snipping */
  initialFile?: File | null;
  /** Optional files pre-queued for audio batch upload */
  initialFiles?: File[];
  /** When provided, asset cards/rows expose a SELECT action and close on pick */
  onSelect?: (asset: NarrativeAsset) => void;
  /** Fired whenever new assets are saved to MinIO/DB */
  onUploaded?: (created: NarrativeAsset[]) => void;
  /** If true (default when onSelect is provided), automatically select & close right after uploading */
  autoSelectOnUpload?: boolean;
}

interface MediaLibraryState {
  isOpen: boolean;
  category: NarrativeAssetCategory;
  lockCategory: boolean;
  mode: MediaLibraryMode;
  title?: string;
  currentValue?: string;
  defaultTags: string[];
  initialFile: File | null;
  initialFiles: File[];
  onSelect?: (asset: NarrativeAsset) => void;
  onUploaded?: (created: NarrativeAsset[]) => void;
  autoSelectOnUpload: boolean;

  open: (opts?: MediaLibraryOpenOptions) => void;
  close: () => void;
  setCategory: (category: NarrativeAssetCategory) => void;
  setMode: (mode: MediaLibraryMode) => void;
  clearInitialMedia: () => void;
}

export const useMediaLibraryStore = create<MediaLibraryState>()((set) => ({
  isOpen: false,
  category: 'portrait',
  lockCategory: false,
  mode: 'browse',
  title: undefined,
  currentValue: undefined,
  defaultTags: [],
  initialFile: null,
  initialFiles: [],
  onSelect: undefined,
  onUploaded: undefined,
  autoSelectOnUpload: false,

  open: (opts = {}) => {
    const category = opts.category ?? 'portrait';
    const isAudio = category === 'music' || category === 'sfx' || category === 'voice';
    const defaultMode: MediaLibraryMode = opts.initialFile
      ? 'cutout'
      : opts.mode ?? (opts.onSelect ? 'browse' : isAudio ? 'upload' : 'cutout');

    set({
      isOpen: true,
      category,
      lockCategory: Boolean(opts.lockCategory),
      mode: defaultMode,
      title: opts.title,
      currentValue: opts.currentValue,
      defaultTags: opts.defaultTags ? [...opts.defaultTags] : [],
      initialFile: opts.initialFile ?? null,
      initialFiles: opts.initialFiles ?? [],
      onSelect: opts.onSelect,
      onUploaded: opts.onUploaded,
      autoSelectOnUpload: opts.autoSelectOnUpload ?? Boolean(opts.onSelect),
    });
  },

  close: () =>
    set({
      isOpen: false,
      title: undefined,
      currentValue: undefined,
      defaultTags: [],
      initialFile: null,
      initialFiles: [],
      onSelect: undefined,
      onUploaded: undefined,
      autoSelectOnUpload: false,
    }),

  setCategory: (category) =>
    set((state) => {
      const isAudio = category === 'music' || category === 'sfx' || category === 'voice';
      const nextMode = isAudio && state.mode === 'cutout' ? 'upload' : state.mode;
      return { category, mode: nextMode };
    }),
  setMode: (mode) => set({ mode }),
  clearInitialMedia: () => set({ initialFile: null, initialFiles: [] }),
}));
