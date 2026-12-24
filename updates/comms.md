# Fleet Comms UX Overhaul — 3-Pane Tactical Modal & Lobby Dock (CLI Handoff)

> **Scope:** Frontend-only UX upgrade for **Space Pirate's Arena** Fleet Comms. Transforms the 760px 4-tab slide-over drawer into a Messenger/Instagram-grade **Centered 3-Pane Tactical Modal** paired with a **Bottom-Right Minimized Lobby Chat Dock** (up to 2 floating windows).
> **Strict Rule:** Zero backend edits. Zero protocol edits. Reuse 100% of existing REST, WebSocket, Zustand, and WebCrypto services.

---

## 1. Strict Do-Not-Touch Boundary (Save Tokens)

Do **not** read, inspect, or modify any of the following:
- `backend/**` (No Go, SQL, or migration changes)
- `src/services/e2eeClient.ts` (WebCrypto / IndexedDB keystore)
- `src/services/commsService.ts` (E2EE HTTP client & `useCommsBadgeStore`)
- `src/services/commsSocialService.ts` (Social REST client & `useCommsRealtimeStore`)
- `src/components/campaign/CommsHudOverlay.tsx` and any 60Hz Arena simulation files

Only read and modify files inside `src/stores/`, `src/components/comms/`, `src/components/E2EECommsView.tsx`, `src/components/GlobalNavHeader.tsx`, and `src/App.tsx`.

---

## 2. UI State Store (`src/stores/useCommsUiStore.ts`)

Create a lightweight Zustand store to coordinate the Modal and Lobby Dock without duplicating message or WebSocket state from `useCommsRealtimeStore`:

```ts
export type CommsThreadTarget =
  | { kind: 'dm'; peerId: number; mode: 'standard' | 'e2ee'; channelId?: number }
  | { kind: 'party'; channelId: number }
  | { kind: 'group'; channelId: number };

export interface DockedThread {
  id: string; // canonical key: `dm:${peerId}` | `party:${channelId}` | `group:${channelId}`
  target: CommsThreadTarget;
  title: string;
  minimized: boolean;
}

export type InboxFilter = 'all' | 'unread' | 'party' | 'groups';
export type LeftPaneMode = 'inbox' | 'directory';

export interface CommsUiState {
  modalOpen: boolean;
  activeTarget: CommsThreadTarget | null;
  inboxFilter: InboxFilter;
  leftPaneMode: LeftPaneMode;
  inspectorOpen: boolean;
  dockedThreads: DockedThread[]; // max length: 2 (FIFO eviction when adding a 3rd)

  openModal: (target?: CommsThreadTarget) => void;
  closeModal: () => void;
  toggleModal: () => void;
  setActiveTarget: (target: CommsThreadTarget | null) => void;
  setDmMode: (peerId: number, mode: 'standard' | 'e2ee') => void;
  setInboxFilter: (filter: InboxFilter) => void;
  setLeftPaneMode: (mode: LeftPaneMode) => void;
  toggleInspector: () => void;

  popOutToDock: (target: CommsThreadTarget, title: string) => void;
  expandFromDock: (dockId: string) => void;
  toggleDockMinimize: (dockId: string) => void;
  closeDockThread: (dockId: string) => void;
}
```

### Modal <-> Dock Coordination Rules
1. **Pop Out (`popOutToDock`):** Adds/focuses the thread in `dockedThreads` (max 2; if already 2, evict the oldest non-party thread first, else FIFO) and closes `modalOpen` so the player immediately sees the Arena Lobby underneath.
2. **Expand (`expandFromDock`):** Sets `activeTarget` to that thread, removes it from `dockedThreads`, and sets `modalOpen = true`.
3. **Mutual Visibility:** While `modalOpen === true`, hide `CommsLobbyDock` (CSS `hidden` / `pointer-events-none`) so the dock never visually collides with the modal.
4. **In-Match Auto-Hide:** When `hideNavCount > 0` in `App.tsx`, auto-close `modalOpen` AND hide `CommsLobbyDock` (do **not** clear `dockedThreads` so docked lobby chats reappear automatically when returning to the lobby).

---

## 3. Container Architecture & Layering

### A. Centered 3-Pane Tactical Modal (`src/components/comms/FleetCommsModal.tsx`)
- Replaces the 760px right-anchored drawer wrapper in `App.tsx` / `E2EECommsView.tsx`.
- **Dimensions:** `max-w-[1140px] w-[92vw] h-[82vh] max-h-[820px]`, centered in viewport.
- **Zero-Unmount Rule:** Keep mounted at `z-40`; toggle visibility with `opacity-0 pointer-events-none` (or `hidden` on the backdrop wrapper while keeping state in stores) so Arena Lobby seats and Map Builder never unmount.
- **WebGL Safety:** Use a flat translucent scrim (`bg-black/75`). **NEVER** use `backdrop-filter` / `backdrop-blur-*` over the WebGL2 `<canvas>`.
- **Aesthetic:** Tactical bulkhead borders (`1px` subtle slate/steel borders, dark obsidian/smoked surfaces, crisp cyan/amber telemetry accents, low-motion transitions `<= 150ms`).
- **Hotkeys:** `Escape` closes the modal (unless a nested Base UI Dialog/Popover is open); `Ctrl+K` / `Cmd+K` opens the modal and focuses the Left Rail search input.

### B. Minimized Lobby Chat Dock (`src/components/comms/CommsLobbyDock.tsx`)
- Fixed bottom-right container (`fixed bottom-3 right-3 z-[35] flex items-end gap-3 pointer-events-none`). Each dock window sets `pointer-events-auto`.
- **Expanded Dock Window:** `w-[320px] h-[400px]` tactical bulkhead frame containing:
  - Compact Header (`40px`): Avatar + live status dot, title, unread badge (if minimized), and 3 icon buttons: **Expand to Modal** (`↗`), **Minimize** (`–`), **Close** (`×`).
  - Body: Reuses `CommsChannelThread` (or compact E2EE thread) in `compactMode={true}` (hides right inspector, tightens padding).
- **Minimized Pill:** `w-[230px] h-[42px]` header-only bar with live status dot, title, and pulsing unread count badge. Clicking the bar expands it back to `320px × 400px`.
- **Placement Guardrail:** Stays strictly in the bottom-right corner so top-aligned `ArenaSeatRosterCard` rows and center lobby controls remain unobstructed.

---

## 4. Three-Pane Modal Layout Specification

### Pane 1 — Left Rail (`w-[310px] shrink-0 border-r`) — `CommsInboxRail.tsx`
Replaces the 4-tab (`Messages | Friends | Party | Groups`) navigation bar with a single unified Messenger/IG feed:
1. **Top Utility Bar:**
   - Compact `CommsPresenceControls` pill (own avatar, status dot, clickable status/custom-status popover).
   - Right-side icon buttons: **Friends & Directory** toggle (`leftPaneMode: 'inbox' | 'directory'`), **Create Group / Start Party** menu.
2. **Unified Search Bar:**
   - Filters existing conversations immediately; when query length `>= 2`, also queries `/api/comms/users?q=` (debounced `250ms`) to start a new DM or send a friend request inline.
3. **Active Now Strip (`CommsActiveStrip.tsx`):**
   - Horizontal scrollable row of circular avatars (`44px`) populated from `useCommsRealtimeStore.presenceByPlayerId` + accepted friends.
   - Sort priority: `in_lobby` -> `in_match` -> `online` -> `away`/`dnd`.
   - Status ring color reflects live state.
   - **Instagram-Style Notes:** If a peer has a non-empty `custom_status`, render a compact speech-bubble pill (`max-w-[72px] truncate`) overlapping the top of their avatar; full text on hover tooltip. Clicking an avatar opens/creates their Standard DM immediately.
4. **Filter Pills:** Compact horizontal chips: `All`, `Unread`, `Party`, `Groups`.
5. **Pinned Active Party Row:** If the player is in an active Battle Party, pin it above the scrollable inbox with a subtle highlight and live ready count (`3/4 Ready`).
6. **Collapsible Requests Banner:** Single highlighted row showing combined count of `incomingRequests.length + pendingInvites.length` (hidden when `0`). Clicking expands inline Accept/Decline controls for friend requests and party/group invites.
7. **Unified Chronological Thread List:**
   - Merges Standard TLS DMs, Opt-In E2EE DMs, and Groups sorted by `last_message_at DESC`.
   - **DM Deduplication Rule:** Render **one** row per `peerId` (never separate rows for Standard and E2EE). Show whichever mode has the newer message timestamp; display a subtle lock icon if the latest message is E2EE.
   - Clicking a row sets `activeTarget` in `useCommsUiStore`.
8. **Directory Mode (`leftPaneMode === 'directory'`):** Swaps the list area cleanly to `CommsFriendsPanel` (Online / All / Pending / Blocked + Directory Search) with a `← Back to Inbox` header.

### Pane 2 — Center Pane (`flex-1 min-w-0 flex flex-col`)
1. **Thread Header (`56px`):**
   - Peer/Channel avatar + name + live status/activity subtitle (`In Lobby`, `In Match`, `Last seen...`, or `4 members`).
   - Right controls:
     - **DM Mode Switch (DMs only):** Compact segmented toggle (`Standard` | `🔒 E2EE`) that switches `activeTarget.mode` in place.
     - **Invite to Lobby** icon button (opens existing `fetchSPARooms()` room picker popover).
     - **Pop Out to Dock** icon button (`popOutToDock`).
     - **Toggle Inspector** (`ⓘ`) icon button (`toggleInspector`).
2. **Thread Body:**
   - **Standard DM / Party / Group:** `CommsChannelThread` (full height).
   - **E2EE DM:** If keystore is locked, render a centered inline PIN-unlock keypad card over the center pane; once unlocked, render the E2EE thread using the shared `CommsMessageBubble` renderer.

### Pane 3 — Right Context Inspector (`w-[272px] shrink-0 border-l`, collapsible) — `CommsContextInspector.tsx`
Adapts dynamically to `activeTarget.kind`:
- **`dm`:** Commander avatar, username, live presence & `custom_status`, Standard/E2EE toggle, **Verify Safety Number** button (opens existing Safety Number Dialog), Mute channel toggle, Friend/Unfriend button, Block button.
- **`party`:** Absorbs the squad management UI from `CommsPartyPanel` — Party name, Leader Crown, Squad Roster with per-member Ready badges, self **Ready Check** toggle button, **Invite Friends** picker, Leader actions (Kick / Promote), and **Leave / Disband Party**.
- **`group`:** Group name (inline rename for leader), Member Roster with live presence dots, **Add Member** picker, Mute channel toggle, and **Leave Group**.

---

## 5. Messenger / IG Thread Micro-Interactions

Apply these targeted upgrades to `CommsChannelThread.tsx`, the E2EE thread renderer, and `CommsMessageBubble.tsx`:

1. **Smart Bubble Clustering:**
   - Group consecutive messages from the same `senderId` when the time delta is `<= 180s` (3 minutes) and neither message is `msg_type === 'system'`.
   - Hide repeated sender avatar & display name inside a cluster.
   - Tighten intra-cluster spacing to `gap-0.5` (`2px`) vs. `mt-3` between clusters.
   - Shape corners by cluster position: `single` (`rounded-2xl`), `first` (`rounded-2xl rounded-br-md` for self / `rounded-bl-md` for peer), `middle` (`rounded-2xl rounded-r-md` / `rounded-l-md`), `last` (`rounded-2xl rounded-tr-md` / `rounded-tl-md`).
   - Show timestamp dividers only when the gap between messages exceeds `15 minutes`; show exact time on bubble hover.
2. **Optimistic Send (`clientMsgId`):**
   - Immediately append outgoing messages with `status: 'sending'` (`opacity-70`) keyed by `clientMsgId`.
   - Reconcile to `'sent'` on `channel.message.ack` / `message.ack`, or `'failed'` with a 1-click **Retry** badge on WS/HTTP error.
3. **Hover Action Pill & Double-Click Quick React:**
   - Keep bubbles uncluttered at rest; on hover (`group-hover:opacity-100`), float a compact horizontal pill beside the bubble: 3 quick-react emojis + `+` reaction picker, **Reply**, and `⋯` menu (Edit / Unsend for own messages).
   - Double-clicking any non-deleted bubble toggles a default quick reaction (e.g., `❤️` or `👍`) via `/api/comms/reactions`.
4. **Avatar Read Receipts:**
   - Replace text `"Seen"` footers with `14px × 14px` circular peer avatar badges anchored directly beneath the exact message matching that peer's `last_read_message_id`.
5. **Animated Typing Bubble:**
   - Render `typing` / `channel.typing` as an incoming pill bubble with 3 subtle pulsing dots at the bottom of the message list (low-motion opacity pulse, no aggressive bouncing).
6. **Rich Arena Lobby Invite Cards (`msg_type === 'lobby_invite'`):**
   - Render as a structured tactical card inside the bubble stream (Room ID / Map / Mode badge from `metadata_json` + crisp **Join Lobby** CTA calling `onJoinArenaRoom(roomId)`).

---

## 6. Hard Invariants (Must Not Regress)

1. **No Unstable Callback Loops:** Keep parent callbacks (`onChannelMutated`, `onPartyChanged`) stored in `useRef` inside `CommsChannelThread` and inspector hooks. Never place inline parent callbacks in data-fetching `useEffect` dependency arrays.
2. **Monotonic Read Receipts:** Only fire `markChannelReadHttp` / `markConversationRead` when `latestMessageId > page.myLastReadId`. Ignore peer `channel.read` WS events when refreshing the caller's own inbox list.
3. **E2EE Edit AAD Invariant:** Editing an E2EE message **must** reuse the original `clientMsgId` when calling `encryptDirectMessage()`.
4. **Portal Stacking:** All Base UI `Popover` and `Dialog` portals must remain at `z-[110]` (above both `z-40` modal and `z-[35]` dock). Avoid `overflow-hidden` ancestors that clip portals.

---

## 7. Phased Execution & Verification Order

Execute strictly in 4 small phases to minimize diffs and catch TypeScript errors early:
1. **Phase 1 (Store & Shell):** Add `src/stores/useCommsUiStore.ts`, `FleetCommsModal.tsx`, and `CommsLobbyDock.tsx`; wire into `App.tsx` (replacing the drawer wrapper and syncing `hideNavCount > 0`) and `GlobalNavHeader.tsx`.
2. **Phase 2 (3-Pane Layout):** Build `CommsActiveStrip.tsx`, `CommsInboxRail.tsx` (with DM deduplication, Party pin, Requests banner, Directory switch), and `CommsContextInspector.tsx` (absorbing `CommsPartyPanel` roster + Group/DM controls); refactor `E2EECommsView.tsx` to compose the 3 panes.
3. **Phase 3 (Thread Micro-Interactions):** Add bubble clustering, optimistic `clientMsgId` send, hover action pill, double-click quick react, mini-avatar read receipts, animated typing bubble, and rich `lobby_invite` cards in `CommsChannelThread.tsx` and `CommsMessageBubble.tsx`.
4. **Phase 4 (Verify):** Run full check and fix any issues:
```bash
npx tsc --noEmit && npm run build
```
