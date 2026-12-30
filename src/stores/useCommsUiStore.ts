// src/stores/useCommsUiStore.ts
// Lightweight UI coordination store for the Fleet Comms 3-Pane Tactical Modal
// and Bottom-Right Minimized Lobby Chat Dock.
// Never duplicates message lists or WebSocket state from useCommsRealtimeStore.
import { create } from 'zustand';

export type CommsThreadTarget =
  | { kind: 'dm'; peerId: number; mode: 'standard' | 'e2ee'; channelId?: number }
  | { kind: 'party'; channelId: number }
  | { kind: 'group'; channelId: number };

export interface DockedThread {
  /** Canonical key: `dm:${peerId}` | `party:${channelId}` | `group:${channelId}` */
  id: string;
  target: CommsThreadTarget;
  title: string;
  minimized: boolean;
}

export type InboxFilter = 'all' | 'unread' | 'party' | 'groups';
export type LeftPaneMode = 'inbox' | 'directory';

export interface ActiveCommsRoom {
  roomId: string;
  matchMode: 'pve' | 'pvp' | 'practice';
  gameModeKey?: string;
  modeName?: string;
  mapName?: string;
  isHost: boolean;
  roomOpen: boolean;
  occupiedSeats: number;
  maxSeats: number;
  onSetRoomOpen?: (open: boolean) => void;
}

export function getCommsTargetDockId(target: CommsThreadTarget): string {
  if (target.kind === 'dm') return `dm:${target.peerId}`;
  if (target.kind === 'party') return `party:${target.channelId}`;
  return `group:${target.channelId}`;
}

export interface CommsUiState {
  modalOpen: boolean;
  activeTarget: CommsThreadTarget | null;
  inboxFilter: InboxFilter;
  leftPaneMode: LeftPaneMode;
  inspectorOpen: boolean;
  dockedThreads: DockedThread[]; // max length: 2 (evicts oldest non-party first, else FIFO)
  searchFocusNonce: number;
  activeRoom: ActiveCommsRoom | null;

  openModal: (target?: CommsThreadTarget) => void;
  closeModal: () => void;
  toggleModal: () => void;
  setActiveTarget: (target: CommsThreadTarget | null) => void;
  setDmMode: (peerId: number, mode: 'standard' | 'e2ee') => void;
  setInboxFilter: (filter: InboxFilter) => void;
  setLeftPaneMode: (mode: LeftPaneMode) => void;
  toggleInspector: () => void;
  requestSearchFocus: () => void;
  setActiveRoom: (room: ActiveCommsRoom | null) => void;

  popOutToDock: (target: CommsThreadTarget, title: string) => void;
  expandFromDock: (dockId: string) => void;
  toggleDockMinimize: (dockId: string) => void;
  closeDockThread: (dockId: string) => void;

  reset: () => void;
}

const MAX_DOCKED_THREADS = 2;

export const useCommsUiStore = create<CommsUiState>((set) => ({
  modalOpen: false,
  activeTarget: null,
  inboxFilter: 'all',
  leftPaneMode: 'inbox',
  inspectorOpen: true,
  dockedThreads: [],
  searchFocusNonce: 0,
  activeRoom: null,

  openModal: (target) =>
    set((state) => ({
      modalOpen: true,
      activeTarget: target !== undefined ? target : state.activeTarget,
    })),

  closeModal: () => set({ modalOpen: false }),

  toggleModal: () => set((state) => ({ modalOpen: !state.modalOpen })),

  setActiveTarget: (target) => set({ activeTarget: target }),

  setDmMode: (peerId, mode) =>
    set((state) => {
      const nextActive =
        state.activeTarget &&
        state.activeTarget.kind === 'dm' &&
        state.activeTarget.peerId === peerId
          ? { ...state.activeTarget, mode }
          : state.activeTarget;

      const nextDocked = state.dockedThreads.map((d) =>
        d.target.kind === 'dm' && d.target.peerId === peerId
          ? { ...d, target: { ...d.target, mode } }
          : d
      );

      return { activeTarget: nextActive, dockedThreads: nextDocked };
    }),

  setInboxFilter: (inboxFilter) => set({ inboxFilter }),

  setLeftPaneMode: (leftPaneMode) => set({ leftPaneMode }),

  toggleInspector: () => set((state) => ({ inspectorOpen: !state.inspectorOpen })),

  requestSearchFocus: () =>
    set((state) => ({ searchFocusNonce: state.searchFocusNonce + 1 })),

  setActiveRoom: (activeRoom) => set({ activeRoom }),

  popOutToDock: (target, title) =>
    set((state) => {
      const id = getCommsTargetDockId(target);
      const cleanTitle = title.trim() || 'Channel';
      const existingIdx = state.dockedThreads.findIndex((d) => d.id === id);

      if (existingIdx !== -1) {
        const updated = state.dockedThreads.map((d, idx) =>
          idx === existingIdx
            ? { ...d, target, title: cleanTitle, minimized: false }
            : d
        );
        return {
          dockedThreads: updated,
          modalOpen: false,
        };
      }

      const next = [...state.dockedThreads];
      if (next.length >= MAX_DOCKED_THREADS) {
        // Evict the oldest non-party thread first; otherwise FIFO (index 0)
        const nonPartyIdx = next.findIndex((d) => d.target.kind !== 'party');
        next.splice(nonPartyIdx !== -1 ? nonPartyIdx : 0, 1);
      }

      next.push({
        id,
        target,
        title: cleanTitle,
        minimized: false,
      });

      return {
        dockedThreads: next,
        modalOpen: false,
      };
    }),

  expandFromDock: (dockId) =>
    set((state) => {
      const targetDock = state.dockedThreads.find((d) => d.id === dockId);
      if (!targetDock) {
        return { modalOpen: true };
      }
      return {
        activeTarget: targetDock.target,
        dockedThreads: state.dockedThreads.filter((d) => d.id !== dockId),
        modalOpen: true,
        leftPaneMode: 'inbox',
      };
    }),

  toggleDockMinimize: (dockId) =>
    set((state) => ({
      dockedThreads: state.dockedThreads.map((d) =>
        d.id === dockId ? { ...d, minimized: !d.minimized } : d
      ),
    })),

  closeDockThread: (dockId) =>
    set((state) => ({
      dockedThreads: state.dockedThreads.filter((d) => d.id !== dockId),
    })),

  reset: () =>
    set({
      modalOpen: false,
      activeTarget: null,
      inboxFilter: 'all',
      leftPaneMode: 'inbox',
      inspectorOpen: true,
      dockedThreads: [],
      activeRoom: null,
    }),
}));
