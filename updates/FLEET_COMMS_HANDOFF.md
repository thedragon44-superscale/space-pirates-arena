# Fleet Comms System — Architecture & Design Handoff

> **Purpose:** Complete structural, database, cryptographic, API, WebSocket, and frontend reference for the **Fleet Comms** social & messaging system in **Space Pirate's Arena**. Designed as a standalone context handoff for downstream engineering or browser-based AI sessions.

---

## 1. System Overview & Architectural Boundaries

Fleet Comms is a full gaming + social messaging suite supporting:
- **Dual-Mode Direct Messaging (DMs):**
  - **Standard (TLS-encrypted, server-persisted) DMs** — immediately usable on login with zero vault/key setup.
  - **Opt-In End-to-End Encrypted (E2EE) Secret DMs** — zero-knowledge browser-native WebCrypto (`ECDH P-256` + `HKDF-SHA256` + `AES-256-GCM`) with multi-epoch key history and decoupled Recovery Passphrase/PIN backups.
- **Friends & Social Graph:** Friend requests (send, accept, decline, cancel, auto-accept on mutual request), unfriend, independent directed blocking, DM privacy (`everyone` vs. `friends_only`), and Commander Directory search.
- **Live Presence & Activity Status:** Real-time multi-tab presence (`online`, `away`, `dnd`, `invisible`, `in_lobby`, `in_match`, `offline`), custom status text, and `last_seen_at` tracking.
- **Battle Parties (Squads) & Party Chat:** Create/disband squads (2–8 commanders, default 4), leader crown, ready-check toggle, friend invites, kick, leadership promotion/auto-handoff on leader departure, and embedded live Party Chat.
- **Persistent Group Chats:** Named multi-player channels (up to 64 members) with member rosters, friend invites, per-channel mute toggle, and unread tracking.
- **Rich Messaging UX:** Quote-replies, toggleable emoji reactions, inline editing, soft-delete ("unsend"), typing indicators, read receipts, cursor scrollback pagination, WS reconnect gap backfill, and clickable **Arena Lobby Invite** cards that jump players directly into an active Arena room.

### Strict Boundary: Fleet Comms vs. In-Match Tactical Comms
Do **not** confuse Fleet Comms with the 60Hz in-match narrative radio system:
- **Fleet Comms (This System):** Out-of-match & slide-over overlay social messaging running over REST (`/api/comms/*`, `/api/e2ee/*`) and its own dedicated JSON WebSocket (`/ws/comms?ticket=...`). Completely decoupled from the 60Hz physics tick loop.
- **In-Match Tactical / Narrative Comms (Separate):** `backend/internal/game/spacePiratesArena/spa_comms.go` (`BarkArbiter`) and `src/components/campaign/CommsHudOverlay.tsx`. Serialized strictly as FlatBuffers (`SPACommsEvent` inside `SPAServerState`) over `/ws/arena/space-pirates`.

---

## 2. Dual-Mode Direct Messaging Design

| Aspect | Standard DM (Default) | Opt-In E2EE Secret DM |
| --- | --- | --- |
| **Availability** | Ready immediately upon login | Opt-in per player / per thread via **E2EE Mode** toggle |
| **Transport Security** | TLS in transit (HTTPS / WSS) | TLS + client-side `AES-256-GCM` before leaving browser |
| **PostgreSQL Tables** | `comms_channels (kind='dm')` + `comms_channel_messages` | `e2ee_conversations` + `e2ee_messages` (strictly ciphertext-only, **SEC-01**) |
| **Vault / Key Setup** | None required | Browser WebCrypto ECDH P-256 keypair stored non-extractably in IndexedDB + PBKDF2-600k Recovery PIN backup |
| **Rich Features** | Replies, reactions, edit, unsend, typing, read receipts, mute, **Arena Lobby Invite cards** | Replies, reactions, re-encrypted edit, unsend (wipes ciphertext), typing, read receipts, **Safety Number verification** |
| **Privacy & Blocks** | Enforces bidirectional `player_blocks` & recipient `dm_privacy` | Enforces bidirectional `player_blocks` & recipient `dm_privacy` |

### E2EE Cryptography Specification (`src/services/e2eeClient.ts`)
1. **Identity Keypair:** `ECDH` on `P-256` (`ECDH-P256-AES256GCM-v1`). Generated extractably only long enough to wrap the private JWK into a Recovery PIN backup, then re-imported as **non-extractable** (`extractable: false`) into IndexedDB (`spa_e2ee_keystore_v1` / `identity_keys`). Never stored in `localStorage`.
2. **Recovery Backup:** Decoupled from account login password so Admin password rotations never break message history. Derives a 256-bit AES-GCM KEK using `PBKDF2-SHA-256` (`600,000` iterations, random 16-byte salt, random 12-byte IV). All historical `key_version` epochs remain retained in `e2ee_user_key_bundles` so older threads remain decryptable after key rotations or device switches.
3. **Shared Key Derivation:** `ECDH(myPrivateKey, peerPublicKey)` -> 256 shared bits -> `HKDF-SHA-256` with canonical deterministic salt:
   - `salt = "${lowId}:v${lowVer}:${highId}:v${highVer}"` (where `lowId < highId`)
   - `info = "e2ee-dm-v1"`
   - Output: non-extractable `AES-GCM` 256-bit key (cached in RAM only, wiped via `clearE2EEMemoryCache()` on logout/server switch).
4. **Envelope & Canonical AAD:** Fresh random 96-bit (12-byte) IV per message/edit. Additional Authenticated Data binds:
   - `aad = "${minId}:${maxId}|${senderId}|${receiverId}|${senderKeyVersion}|${receiverKeyVersion}|${clientMsgId}"`
   - **Critical Edit Invariant:** When editing an E2EE message (`PATCH /api/comms/conversations/{peerId}/messages/{msgId}`), the client **must** pass the original `clientMsgId` into `encryptDirectMessage()` so canonical AAD verification succeeds on decryption.
5. **Safety Number:** `SHA-256(sort(normPubA, normPubB).join('|'))` formatted as 12 uppercase 4-hex-char blocks (192 bits) for out-of-band MITM verification.

---

## 3. PostgreSQL Schema & Migrations

All schema changes are idempotent (`IF NOT EXISTS`, `ADD COLUMN IF NOT EXISTS`, `ON CONFLICT DO NOTHING`):
- **`backend/migrations/038_e2ee_messaging.sql`** — E2EE identity keys, canonical E2EE conversations, ciphertext-only E2EE messages.
- **`backend/migrations/041_fleet_comms_social.sql`** — Social settings/presence, friendships, directed blocks, unified channels (`dm` | `party` | `group`), memberships, invites, channel messages, reactions, and additive reply/edit/delete columns on `e2ee_messages`.

### Entity Map

```mermaid
erDiagram
    players ||--o| player_social_settings : "presence & privacy"
    players ||--o{ e2ee_user_key_bundles : "multi-epoch keys"
    players ||--o{ player_relationships : "canonical friends/requests"
    players ||--o{ player_blocks : "directed blocks"
    players ||--o{ e2ee_conversations : "canonical E2EE DM"
    e2ee_conversations ||--o{ e2ee_messages : "ciphertext envelopes"
    comms_channels ||--o{ comms_channel_members : "roles, ready, mute, read cursor"
    comms_channels ||--o{ comms_channel_invites : "pending/resolved invites"
    comms_channels ||--o{ comms_channel_messages : "TLS DM / party / group msgs"
    comms_message_reactions }o--|| players : "emoji toggle (scope: channel | e2ee_dm)"
```

### Key Table Invariants
- **`player_social_settings`**: `presence_status IN ('online','away','dnd','invisible')`, `activity_status` (`''`, `'in_lobby'`, `'in_match'`), `custom_status` (`<= 140` chars), `dm_privacy IN ('everyone','friends_only')`, `e2ee_opt_in BOOLEAN`, `last_seen_at`. Uploading an E2EE key bundle automatically sets `e2ee_opt_in = TRUE`.
- **`player_relationships`**: Canonical `user_low_id < user_high_id` with `UNIQUE (user_low_id, user_high_id)`, `requester_id`, `status IN ('pending','accepted')`.
- **`player_blocks`**: Directed `PRIMARY KEY (blocker_id, blocked_id)` with `blocker_id <> blocked_id`. Separate from friendships so mutual one-way/two-way blocks never overwrite each other. Blocking deletes any `player_relationships` row and cancels pending channel invites between the pair.
- **`comms_channels`**: `kind IN ('dm','party','group')`, `max_members` (2..64), `linked_room_id`, `is_active`, `last_message_id`, `last_message_at`. For `kind = 'dm'`, enforces `dm_user_a_id < dm_user_b_id` with partial unique index `idx_comms_channels_dm_pair`.
- **`comms_channel_members`**: `PRIMARY KEY (channel_id, player_id)`, `role IN ('leader','member')`, `is_ready` (party ready-check), `is_muted` (excludes channel from unread badge counts), `last_read_message_id`.
- **`comms_channel_invites`**: Partial unique index on `(channel_id, invitee_id) WHERE status = 'pending'`. Party invites expire after 30 minutes; group invites do not expire.
- **`comms_channel_messages`**: `UNIQUE (channel_id, client_msg_id)` for idempotent retry deduplication; `msg_type IN ('text','system','lobby_invite')`; optional `metadata_json JSONB`, `reply_to_id`, `edited_at`, `deleted_at`. Messages from blocked senders are masked as `"[Message from blocked commander]"` in shared group/party queries.
- **`comms_message_reactions`**: `UNIQUE (scope, message_id, player_id, emoji)` supporting `scope IN ('channel','e2ee_dm')`.
- **`e2ee_messages`**: `UNIQUE (sender_id, client_msg_id)`, plus additive `reply_to_id`, `edited_at`, `deleted_at`. Deleting wipes `ciphertext = ''` and sets `deleted_at = NOW()`.

---

## 4. Backend Architecture (Go)

### File Inventory
- **`backend/internal/models/e2ee.go`** — E2EE key bundle, encrypted message, inbox, page, and directory structs.
- **`backend/internal/models/comms_social.go`** — Social settings, presence view, friend/block entries, channel summaries, members, invites, channel messages, reaction summaries, and unified `CommsBadgeSummary`.
- **`backend/internal/db/e2ee_db.go`** — JWK validation (strictly rejects private scalar `"d"`), envelope validation (12-byte IV, `<= 16KB` base64 ciphertext), key rotation, E2EE send/edit/delete, inbox, pagination, and directory search with relationship & presence metadata.
- **`backend/internal/db/comms_social_db.go`** — Transactional social settings, `checkDMAllowedTx` (block + `friends_only` guard), friends/blocks, Standard DM channels, Parties (max 1 active party per player; auto-promotes earliest member if leader leaves; disbands when empty), Groups (auto-adds friends directly, sends pending invites to non-friends), channel messages, reactions, and `GetCommsBadgeSummary`.
- **`backend/internal/api/e2ee_hub.go`** — Single-use 30-second WebSocket ticket store (`globalWSTickets`, **SEC-06** — no JWTs in WS query strings), thread-safe multi-tab `commsHub` (**BUG-14** — isolated per-socket pumps & non-blocking dead-socket pruning), live presence resolution, and WS frame dispatch.
- **`backend/internal/api/e2ee_handlers.go`** — E2EE keys, WS ticket minting, E2EE inbox, unified unread summary, directory search with live presence overlay, and E2EE conversation messages/read/edit/delete.
- **`backend/internal/api/comms_social_handlers.go`** — REST endpoints for settings, friends, blocks, Standard DMs, parties, groups, invites, channel messages, and reactions.
- **`backend/internal/api/rate_limit.go`** — Token-bucket limiters (`socialRateLimiter`: 20 burst / 1 req/s; `commsRateLimiter`: 30 burst / 2 req/s).
- **`backend/cmd/server/main.go`** — HTTP & WS route registration.
- **Unit Tests:** `backend/internal/db/e2ee_db_test.go`, `backend/internal/db/comms_social_db_test.go`, `backend/internal/api/e2ee_handlers_test.go`.

### REST API Reference (All Require `Authorization: Bearer <JWT>`)

| Endpoint | Methods | Purpose |
| --- | --- | --- |
| `/api/ws/ticket` | `POST` | Mint single-use 30s WebSocket ticket for `/ws/comms` |
| `/api/e2ee/keys` | `PUT`, `POST` | Upload/rotate P-256 public key & wrapped Recovery PIN backup |
| `/api/e2ee/keys/me` | `GET` | Fetch caller's active + historical key bundles |
| `/api/e2ee/keys/batch` | `POST` | Fetch public keys for up to 100 `playerIds` |
| `/api/e2ee/keys/{playerId}` | `GET` | Fetch one peer's public keys across epochs |
| `/api/comms/inbox` | `GET` | List caller's E2EE conversations (latest ciphertext + unread count) |
| `/api/comms/unread` | `GET` | Returns `{ unreadCount, summary: CommsBadgeSummary }` |
| `/api/comms/users?q=` | `GET` | Search active commanders with relationship, E2EE & live presence status |
| `/api/comms/conversations/{peerId}/messages` | `GET` | Cursor scrollback (`beforeId`) or reconnect backfill (`afterId`) for E2EE DM |
| `/api/comms/conversations/{peerId}/messages/{msgId}` | `PATCH`, `DELETE` | Edit (re-encrypted) or unsend an E2EE message |
| `/api/comms/conversations/{peerId}/read` | `POST` | Monotonically advance E2EE read cursor |
| `/api/comms/settings` | `GET`, `PUT` | Read or update presence preference, activity, custom status, DM privacy, `e2eeOptIn` |
| `/api/comms/friends` | `GET` | Return `{ friends, incomingRequests, outgoingRequests, blocked }` with live presence |
| `/api/comms/friends/request` | `POST` | Send friend request (`{ targetPlayerId }`); auto-accepts if reciprocal |
| `/api/comms/friends/accept` | `POST` | Accept incoming friend request (`{ peerPlayerId }`) |
| `/api/comms/friends/decline` | `POST` | Decline incoming or cancel outgoing request (`{ peerPlayerId }`) |
| `/api/comms/friends/{peerId}` | `DELETE` | Remove accepted friend |
| `/api/comms/blocks/{peerId}` | `POST`, `DELETE` | Block or unblock player |
| `/api/comms/dm/{peerId}` | `POST` | Get or create Standard (TLS) DM channel (enforces block & DM privacy) |
| `/api/comms/party` | `GET`, `POST` | Fetch active party or form new party (`{ name, maxMembers }`) |
| `/api/comms/channels` | `GET`, `POST` | List caller's channels (`?kind=dm\|party\|group`) or create group (`{ name, memberIds }`) |
| `/api/comms/channels/{id}` | `GET`, `PATCH` | Fetch full channel + members, or update `name` / `linkedRoomId` (leader only) |
| `/api/comms/channels/{id}/messages` | `GET`, `POST` | Paginate/backfill or send Standard DM / Party / Group message |
| `/api/comms/channels/{id}/messages/{msgId}` | `PATCH`, `DELETE` | Edit or soft-delete own channel message |
| `/api/comms/channels/{id}/read` | `POST` | Advance channel read cursor |
| `/api/comms/channels/{id}/invite` | `POST` | Invite `targetPlayerId` to Party or Group |
| `/api/comms/channels/{id}/leave` | `POST` | Leave Party or Group (auto-promotes leader or disbands if empty) |
| `/api/comms/channels/{id}/kick` | `POST` | Kick `targetPlayerId` (leader only) |
| `/api/comms/channels/{id}/promote` | `POST` | Transfer leader role to `targetPlayerId` (leader only) |
| `/api/comms/channels/{id}/ready` | `POST` | Toggle Party ready-check (`{ isReady }`) |
| `/api/comms/channels/{id}/mute` | `POST` | Mute/unmute channel notifications (`{ isMuted }`) |
| `/api/comms/invites` | `GET` | List caller's pending Party & Group invitations |
| `/api/comms/invites/{id}/respond` | `POST` | Accept or decline invitation (`{ accept }`) |
| `/api/comms/reactions` | `POST` | Toggle emoji reaction (`{ scope: "channel"\|"e2ee_dm", messageId, emoji }`) |

---

## 5. WebSocket Protocol (`/ws/comms?ticket=<64-hex>`)

### Live Multi-Tab Presence Resolution
`commsHub.resolveEffectivePresence(playerID, preferredStatus, activityStatus)` computes effective state in O(1) memory:
1. If `connectionCount(playerID) == 0` -> `"offline"` (only transitions offline when the **last** open browser tab closes, updating `last_seen_at`).
2. Else if `preferredStatus == "invisible"` -> `"offline"`.
3. Else if `preferredStatus == "dnd"` -> `"dnd"`.
4. Else if `preferredStatus == "away"` -> `"away"`.
5. Else if `activityStatus == "in_match"` -> `"in_match"`.
6. Else if `activityStatus == "in_lobby"` -> `"in_lobby"`.
7. Otherwise -> `"online"`.

Presence updates fan out asynchronously via `notifyPresenceToPeers()` to all accepted friends, active DM/Party/Group peers, and the player's own tabs.

### Inbound Client Frames
- `{"type": "ping"}`
- `{"type": "typing", "receiverId": 2, "isTyping": true}` *(E2EE DM typing)*
- `{"type": "read", "peerId": 2, "upToMessageId": 42}` *(E2EE DM read)*
- `{"type": "message.send", "clientMsgId": "...", "receiverId": 2, "ciphertext": "...", "iv": "...", "senderKeyVersion": 1, "receiverKeyVersion": 1, "replyToId": null}` *(E2EE DM)*
- `{"type": "channel.message.send", "channelId": 7, "clientMsgId": "...", "msgType": "text|lobby_invite", "body": "...", "metadata": {...}, "replyToId": null}` *(Standard DM / Party / Group)*
- `{"type": "channel.typing", "channelId": 7, "isTyping": true}`
- `{"type": "channel.read", "channelId": 7, "upToMessageId": 99}`
- `{"type": "presence.set", "presenceStatus": "...", "activityStatus": "in_lobby|in_match|", "customStatus": "..."}`

### Outbound Server Events
- `pong`, `error` (`{ code, clientMsgId?, detail }`)
- `presence.update` (`{ presence: PlayerPresenceView }`)
- `friend.updated` (`{ action, relationshipId?, actorId, actorUsername?, targetId }`)
- `channel.invite` (`{ invite?, channelId? }`)
- `channel.updated` (`{ channelId, kind?, disbanded?, leftId?, kickedId?, newLeaderId?, playerId?, isReady? }`)
- `message.ack`, `message.new`, `message.edited`, `message.deleted`, `conversation.read`, `typing` *(E2EE DMs)*
- `channel.message.ack`, `channel.message.new`, `channel.message.edited`, `channel.message.deleted`, `channel.read`, `channel.typing` *(Standard DMs / Parties / Groups)*
- `reaction.updated` (`{ scope, targetId, messageId, reactions }`)

---

## 6. Frontend Architecture (React / Zustand / WebCrypto)

### Services & State Stores
- **`src/services/e2eeClient.ts`**: Zero-dependency WebCrypto engine & IndexedDB non-extractable keystore (`spa_e2ee_keystore_v1`).
- **`src/services/commsService.ts`**: E2EE HTTP client + `useCommsBadgeStore` (Zustand store holding `unreadCount` and the full `CommsBadgeSummary` breakdown for `GlobalNavHeader` and Comms tabs).
- **`src/services/commsSocialService.ts`**: Social/Channel/Party/Reaction REST clients + **`useCommsRealtimeStore`** (singleton auto-reconnecting `/ws/comms` WebSocket with exponential backoff + jitter, 25s ping keepalive, `reconnectNonce` for thread gap backfill, live `presenceByPlayerId` map, `mySettings`, `setActivityStatus()`, and `subscribeCommsWsEvents()` pub/sub bus).

### UI Component Hierarchy
```text
App.tsx (connects useCommsRealtimeStore on login, syncs in_lobby/in_match activity, routes onJoinArenaRoom)
 ├── GlobalNavHeader.tsx (reads useCommsBadgeStore.unreadCount; toggles Slide-Over Drawer)
 └── E2EECommsView.tsx (Unified Fleet Comms Hub — works in both Fullscreen and 760px drawerMode)
      ├── SecondaryWorkbenchBar + CommsPresenceControls.tsx (status, custom status, DM privacy, E2EE vault button)
      ├── Tab: Messages (Unified inbox merging Standard TLS DMs + Opt-In E2EE Secret DMs)
      │    ├── Standard TLS DM -> CommsChannelThread.tsx (with 1-click "E2EE Mode" switch)
      │    └── Opt-In E2EE DM  -> Inline E2EE Vault Gate (if locked) OR E2EE thread + Safety Number Dialog
      │         └── CommsMessageBubble.tsx (shared renderer: replies, reactions, edit, unsend, lobby invite card)
      ├── Tab: Friends -> CommsFriendsPanel.tsx (Online / All / Pending / Blocked + Directory Search)
      ├── Tab: Party   -> CommsPartyPanel.tsx (Pending invites strip, Squad roster, Ready-check, Invite, CommsChannelThread)
      └── Tab: Groups  -> CommsGroupsPanel.tsx (Group sidebar, Create Group Dialog, Members/Invite Popover, CommsChannelThread)
```

### Shell & Arena Integration (`src/App.tsx` & `src/components/spacePiratesArena/SpacePiratesArenaView.tsx`)
- **Persistent Uplink:** `App.tsx` connects `useCommsRealtimeStore` immediately upon authentication and disconnects cleanly on logout or server URL switch. This keeps live presence and header unread badges accurate even when Fleet Comms is closed.
- **Auto Activity Sync:** `App.tsx` updates `activityStatus` to `'in_match'` when `hideNavCount > 0`, `'in_lobby'` when `view === 'space-pirates-arena'`, and `''` elsewhere.
- **Zero-Unmount Slide-Over Drawer:** Mounted at `z-40` anchored right (`max-w-[760px]` or expandable fullscreen) so players can chat while keeping Arena Lobby seats or Map Builder state mounted underneath. Automatically dismisses if a PvP match transitions into active gameplay (`hideNavCount` `0 -> >0`).
- **1-Click Arena Lobby Invites:** `CommsChannelThread` lets players pick an active room from `fetchSPARooms()` (or type a Room ID) to send a `lobby_invite` message. Clicking **Join** on the card calls `onJoinArenaRoom(roomId)` in `App.tsx`, which closes the drawer, navigates to `space-pirates-arena`, and passes `initialJoinRoomId` to `SpacePiratesArenaView` (works both on fresh mount and when already inside Arena Lobby).

---

## 7. Known Pitfalls & Rules for Future Changes

1. **Avoid Unstable Parent Callback Dependencies in Thread Effects:** `CommsChannelThread` and `CommsPartyPanel` store parent callbacks (`onChannelMutated`, `onPartyChanged`) in `useRef`. Never add inline callback props back into data-fetching `useEffect` dependency arrays or you will recreate an infinite reload/flicker loop when read receipts refresh the parent inbox.
2. **Gate Read Receipts Monotonically:** Only call `markChannelReadHttp` / `markConversationRead` when `latestMessageId > page.myLastReadId`, and ignore `channel.read` WS events from peers when refreshing the caller's own inbox/group list.
3. **Preserve E2EE `clientMsgId` on Edit:** Re-encrypting an edited E2EE message must reuse the original `clientMsgId` so AES-GCM AAD verification remains valid.
4. **Keep Portal `z-index` Above WebGL & Drawer:** All Base UI `Popover` (`z-[110]`) and `Dialog` portals render cleanly above both the WebGL `<canvas>` and the `z-40` comms drawer; avoid placing `overflow-hidden` wrappers that break portal stacking or adding `backdrop-filter` scrims over WebGL.
5. **Never Touch the 60Hz Loop:** All Fleet Comms DB queries and WS broadcasts must stay inside `/api/comms/*`, `/api/e2ee/*`, and `/ws/comms` — never inside `spacePiratesArena` room ticks.

### Local Verification Commands
```bash
# Apply social comms migration (idempotent)
psql "$DATABASE_URL" -f backend/migrations/041_fleet_comms_social.sql

# Backend tests & build
cd backend && go test ./internal/api/... ./internal/db/... && go build ./cmd/server

# Frontend typecheck & production build
npx tsc --noEmit && npm run build
```
