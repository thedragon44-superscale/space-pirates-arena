# Architecture Audit & CLI Implementation Handoff

> **Target Consumer**: Coding CLI / Engineering Agent in the destination project.
> **Source Repository Audited**: `streetcode101` (FastAPI + SQLModel/PostgreSQL + Redis/Celery + MinIO/S3 + React/Vite/Tailwind + Stripe).
> **Scope**: Assimilate three subsystems into the target project—**(1) E2EE Messaging**, **(2) Social Feed**, and **(3) Storefront / Cart / Checkout**—while **fixing every audited security vulnerability, runtime crash, and architectural flaw prior to implementation**.

---

## 0. Instructions for the Receiving CLI

1. **Do not port source files verbatim.** `streetcode101` is a monolithic prototype (`backend/routes.py` is 3,291 lines in one file) containing critical security flaws, runtime crashes, and unimplemented E2EE. Use this document as the **authoritative specification** and adapt models, routes, and UI components to the target project's existing tech stack, auth system, ORM, and design system.
2. **Enforce every "Required Fix" inline during implementation.** Every bug in Sections 1–4 was verified directly against the source codebase; none should be carried forward.
3. **Inspect the target project first** to map:
   - Existing User/Auth model & JWT/session mechanism
   - Database & migration tool (e.g., Alembic / Prisma / Drizzle)
   - Object storage (S3 / R2 / MinIO / GCS) & CDN base URL
   - Background job runner (Celery / BullMQ / Temporal / FastAPI BackgroundTasks)
   - Frontend framework & state management
4. **Implement in the phased order in Section 6** and pass every verification check before marking a subsystem complete.

---

## 1. Executive Audit Findings (Must-Fix Before Porting)

### P0 — Critical Security & Financial Vulnerabilities

| ID | Subsystem | Source Location | Vulnerability / Bug | Required Fix |
|---|---|---|---|---|
| **SEC-01** | Messaging | `frontend-react/src/Chat.jsx:99,139`, `backend/routes.py:1752-1787`, `backend/models.py:66-71` | **Fake E2EE (Security Theater).** UI displays `"E2EE Secured"`, but messages are transmitted and stored in plaintext JSON/text. Zero cryptography or key management exists. | Implement real client-side E2EE (ECDH P-256/X25519 + HKDF-SHA256 + AES-256-GCM) with key bundles and encrypted private-key backup (see Section 3). |
| **SEC-02** | Storefront | `backend/routes.py:637-667`, `frontend-react/src/Navbar.jsx:144-174` | **Free Orders / Unverified Checkout.** `POST /api/checkout` is unauthenticated and does not verify Stripe payment. Any caller can create arbitrary orders with arbitrary `status`. Conversely, browser drop after Stripe payment causes charge-without-order or partial multi-item orders. | Create `Order` (`pending_payment`) with `payment_intent_id` server-side or materialize orders exclusively inside the signature-verified `payment_intent.succeeded` Stripe webhook with idempotency. |
| **SEC-03** | Storefront | `backend/routes.py:424,471,820,825,832,841,854` | **Broken RBAC & Order IDOR.** Product create/delete, order listing, image updates, and order status updates only verify *any* valid user JWT—never admin/vendor role. `GET /api/orders/{order_id}` has **no auth at all** (exposes PII/addresses). | Enforce strict RBAC dependency (`require_role("admin")`, `require_vendor_or_admin`) and order ownership checks (`order.buyer_id == user.id`). |
| **SEC-04** | Shared Auth | `backend/routes.py:2,33,64-65,922-960` | **Hardcoded Reset Secret & Shadowed JWT Import.** `RESET_SECRET_KEY = "your_super_secret_jwt_key_here"` is hardcoded (anyone can forge password reset tokens for any user). `from jose import jwt, JWTError` is shadowed by `import jwt` (PyJWT), causing `except JWTError` to miss PyJWT exceptions (500 error). Fallback `JWT_SECRET` / `ADMIN_PASSWORD` allow insecure startup. | Fail fast at boot if secrets are missing; use a single JWT library; derive/separate reset tokens with a `purpose: "password_reset"` claim + single-use nonce/jti or hashed DB token. |
| **SEC-05** | Storefront | `backend/routes.py:703-774` | **Negative Total Exploit (Wallet/Credits Checkout).** `checkout_with_streetcoin` neither validates `item.quantity > 0` nor clamps combined discount `<= 100%`. Negative qty or >100% discount produces a negative total that *credits* funds to the buyer. | Validate `quantity >= 1`, reject invalid promo codes, clamp discount `[0, 100]`, and disallow stacking unless explicitly configured. |
| **SEC-06** | Messaging | `backend/routes.py:1752`, `frontend-react/src/Chat.jsx:49` | **JWT in WebSocket URL Path.** `/api/ws/chat/{token}` leaks long-lived JWTs to proxy logs, access logs, and browser history. | Issue a short-lived (30s) single-use WS auth ticket via `POST /api/ws/ticket` (stored in Redis) or authenticate via initial WS handshake frame / HttpOnly cookie. |
| **SEC-07** | Storefront | `backend/routes.py:2247-2377` | **Cross-Vendor Escrow Theft.** `Order` has no `vendor_id`/`vendor_username`. `GET /api/vendor/dashboard` returns all platform orders to any logged-in user, and `POST /api/vendor/orders/{id}/ship` lets any user claim escrow payout for any order. Also deducts `usd_payout` (95%) instead of `payout` (100%) on Stripe transfer, leaving the 5% fee in vendor balance. | Scope every `Order` / `OrderItem` to `vendor_id`, verify ownership before viewing or shipping, and deduct 100% of settled amount (retaining platform fee in platform ledger). |
| **SEC-08** | Shared | `backend/routes.py:1265-1290` | **Reflected XSS & Broken Unsubscribe Form.** `{email}` is interpolated unescaped into raw HTML, and form submits to `/unsubscribe/{email}` (missing `/api` prefix). | HTML-escape all interpolated values (or use signed opaque unsubscribe token) and fix route path. |

### P1 — Functional Bugs & Runtime Crashes

| ID | Subsystem | Source Location | Bug | Required Fix |
|---|---|---|---|---|
| **BUG-01** | Social Feed | `frontend-react/src/Post.jsx:77,83` | **Guaranteed Runtime Crash.** `<Navbar />` is rendered without importing `Navbar` (`ReferenceError` on every `/post/:id` view). | Import `Navbar` / use shared app layout wrapper. |
| **BUG-02** | Social Feed | `frontend-react/src/Profile.jsx:313,332` | **Missing Endpoint.** Frontend calls `PATCH /api/profile/me` to update bio & email preferences; `ProfileUpdate` schema exists (`routes.py:141`) but the endpoint is missing. | Implement `PATCH /api/profile/me` with explicit field allowlist. |
| **BUG-03** | Shared CORS | `backend/main.py:33-38` | **CORS Blocks All `PATCH` Requests.** `allow_methods` lists `GET, POST, PUT, DELETE, OPTIONS`—missing `PATCH`. | Include `"PATCH"` in CORS `allow_methods` and drive `allow_origins` from env var. |
| **BUG-04** | Storefront | `backend/routes.py:390-419`, `frontend-react/src/Storefront.jsx:84` | **Featured Item Breaks Pagination.** Prepending `featured` to page 0 returns 21 items when `limit=20`. Frontend checks `data.length === 20`, setting `hasMore = false` permanently! | Return `{ items, next_cursor, has_more, featured }` envelope (or exclude featured from main grid / fetch `limit + 1`). |
| **BUG-05** | Storefront | `frontend-react/src/VendorDashboard.jsx:197,209,224` | **Vendor Fulfillment UI Crashes.** Checks `order.status === 'pending'` while backend uses `'processing'`; falls into `else` branch and calls `order.trackingNumber.startsWith('1Z')` on `null` -> crash. Also calls `submitTracking(order.id)` omitting `rawId`. | Unify order status enum across backend/frontend, guard nullable `trackingNumber`, and pass `order.raw_id`. |
| **BUG-06** | Storefront | `backend/routes.py:617`, `backend/models.py` | **Money Precision & Truncation.** Uses `float` for prices/wallets and `int(final_total * 100)` (truncation: `$19.99` -> `1998` cents). | Store all money as **integer minor units (cents)** (`price_cents: int`) or `Decimal` with `ROUND_HALF_UP`. |
| **BUG-07** | Storefront | `frontend-react/src/Navbar.jsx:43-50,480-520`, `CheckoutForm.jsx` | **Empty Shipping Submission & Missing State Input.** Stripe charges execute even when shipping fields are empty. `checkoutState` & `checkoutApt` have state vars but no rendered inputs. | Validate shipping form before calling `stripe.confirmPayment()`, render State & Apt inputs, and send shipping address when creating/updating the PaymentIntent/Order. |
| **BUG-08** | Storefront | `frontend-react/src/Navbar.jsx:64-97` | **Orphaned PaymentIntents.** Creates a brand new Stripe PaymentIntent every time the cart opens or quantity changes. | Create/update PaymentIntent only on checkout step entry or update existing `payment_intent_id` server-side; bind PI to a server-side `CheckoutSession`/draft `Order`. |
| **BUG-09** | Storefront | `frontend-react/src/CartContext.jsx:13-33` | **Guest-to-Auth Cart Loss & Parse Crash.** Cart loads once on mount (`[]`); logging in without page reload never merges guest cart with DB cart (instead overwrites DB cart 800ms later). Unprotected `JSON.parse`. | Trigger cart merge on auth state change (`POST /api/cart/merge`), clear properly on logout before unsetting auth, and wrap `JSON.parse` in `try/catch`. |
| **BUG-10** | Storefront | `frontend-react/src/Storefront.jsx:337`, `ProductPage.jsx:233` | **Variant Bypass & Incomplete Buy Now.** Storefront grid "Add to Cart" adds base SKU instead of redirecting/opening variant selector for multi-variant items. ProductPage "Buy Now" is unfinished. | For multi-variant products, route grid button to product page / quick-select modal; make "Buy Now" add & jump directly to checkout. |
| **BUG-11** | Storefront | `backend/routes.py:595-635,703-774` | **Promo `usage_count` Never Incremented.** Admin tracks `usage_count`, but checkout never increments it (nor enforces max redemptions / expiry). | Atomically increment `usage_count` inside the finalized order transaction (`UPDATE promo_code SET usage_count = usage_count + 1 WHERE ...`). |
| **BUG-12** | Social Feed | `backend/routes.py:1311-1398`, `frontend-react/src/Navbar.jsx:127,370` | **Notifications Marked Read Before Viewing + Broken Follow Links.** `GET /api/notifications` marks all read on page load in `Navbar`. Follow notifications use `post_id=0`, linking to `/post/0` (404). | Separate `GET /api/notifications` (read-only) from `POST /api/notifications/read` (called when user opens bell/clicks item). Store typed `entity_type` + `entity_id` (`post`, `profile`, `order`) so links route accurately. |
| **BUG-13** | Social Feed | `backend/routes.py:1214-1230` | **Orphaned Records & Media on Post Delete.** Deleting a post leaves behind `Like`, `Comment`, `Notification` rows and S3 media objects. | Add `ON DELETE CASCADE` foreign keys and enqueue async object-storage deletion. |
| **BUG-14** | Messaging | `backend/routes.py:1600-1615,1765-1786` | **Multi-Tab Drop & Receiver Crash Kills Sender.** `active_connections` maps `username -> single WebSocket`; closing one tab drops another active tab. Exception sending to receiver kills sender's WS loop. No recipient existence check or message size limit. | Track `dict[user_id, set[WebSocket]]` (backed by Redis Pub/Sub for multi-worker), wrap receiver send in isolated `try/except`, validate recipient & payload size. |
| **BUG-15** | Social Feed | `frontend-react/src/Profile.jsx:755,775,820,881` | **Dead Buttons, ObjectURL Leak, Unparsed Mentions.** "Buy Drop" and "Book Job" have no `onClick`. `URL.createObjectURL(listingFile)` is called inline on every render without `revokeObjectURL`. Profile timeline/comments omit `parseMentions`. | Wire click handlers, manage preview URL in `useEffect` with cleanup, and use shared `PostCard` component across Feed, Profile, and Single Post views. |
| **BUG-16** | Storefront | `backend/routes.py:1488-1595`, `backend/tasks.py:17-84` | **CJ Token Rate-Limit & SKU Collisions.** `fetch_cj_product_data` requests a fresh CJ access token on every single item (CJ rate-limits auth to 1 per 5 min). `101-{sku[:8]}` causes PK collisions. `tasks.py` inventory/fulfillment tasks are still mocks using `1.4x` margin vs `2.5x` import margin. | Cache CJ access token in Redis (with TTL), use full deterministic SKU or UUID PK + unique `supplier_sku`, and replace mock Celery tasks with real provider adapters. |

### P2 — Performance & Architecture Debt

- **PERF-01 (N+1 Feed Queries)**: `routes.py:1110-1208` runs 3 queries per post and loads entire `Like`/`Comment` tables into Python just for `len()`. Use SQL aggregations or counter columns + single batch author lookup + `liked_by_me` flag.
- **PERF-02 (Inbox Full-History Scan)**: `routes.py:1790-1813` loads *all* user messages into memory to compute the inbox. Maintain a `Conversation` table (`last_message_id`, `last_message_at`, per-participant `last_read_message_id`).
- **PERF-03 (Variant Full-Table Scan)**: `routes.py:553-563` scans all `Product` rows in Python to resolve variant SKUs. Normalize into a `ProductVariant` table with indexed `sku`.
- **PERF-04 (Offset Pagination Drift)**: Feed (`routes.py:1145`) and Products (`routes.py:406`) use `OFFSET`, causing duplicates when rows are inserted. Switch Feed and Messages to cursor pagination (`before_id` / `(created_at, id)`).
- **PERF-05 (Blocking I/O in Sync/Async Handlers)**: SMTP emails and Expo push HTTP calls run inline inside HTTP requests (`routes.py:155-204`). Offload all emails/pushes to background worker queue.
- **PERF-06 (DB & Config Hygiene)**: `database.py:12` has `echo=True`; `routes.py:157` reads `SMTP_SERVER` while `env-template.txt:13` defines `SMTP_HOST`; `routes.py:121` hardcodes `https://streetcode101.com/...` for media URLs; `tasks.py:145` has a circular import of `routes.py`; `models.py` mixes naive `datetime.utcnow()` and aware `datetime.now(timezone.utc)`; `Storefront` + `Navbar` fire duplicate search calls (un-debounced in `Navbar`, `Inbox`, `Feed`).

---

## 2. Shared Foundation Architecture

Before building the 3 subsystems in the target project, ensure these cross-cutting primitives exist:

1. **Authentication & Authorization**:
   - Single JWT library (or target project's native auth). Short-lived access tokens + refresh flow, or secure `HttpOnly; SameSite=Lax; Secure` cookies.
   - Explicit RBAC (`roles`: `customer`, `vendor`, `admin`, etc.) verified via middleware/dependencies—never string-matching `username == "admin"`.
   - Rate limiting on auth, checkout, messaging, and media uploads.
2. **Media Sanitization & Storage Service** (extracted from `routes.py:92-122` — *this part of `streetcode101` is good and worth keeping!*):
   - Enforce `MAX_IMAGE_BYTES = 5 MB` and `Image.MAX_IMAGE_PIXELS = 25_000_000`.
   - Verify image integrity (`img.verify()`), apply EXIF orientation (`ImageOps.exif_transpose`), strip all EXIF/GPS metadata by re-encoding to `WebP` (quality 85), resize with `thumbnail(max_dim, LANCZOS)`.
   - Upload to S3/MinIO/R2 with `ContentType: image/webp` and UUID key.
   - Return URL built from configurable `PUBLIC_MEDIA_BASE_URL` env var (not hardcoded domain).
   - Provide a `delete_media(object_key)` helper for cleanup when posts/products/avatars are deleted.
3. **Async Notification & Email Dispatcher**:
   - Decouple SMTP/Resend/SES email and push delivery into background jobs (never block HTTP request handlers).
   - Use one consistent env schema (`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`).
4. **Database Conventions**:
   - Use UTC timezone-aware timestamps everywhere (`TIMESTAMPTZ`).
   - Use proper `ForeignKey` constraints with `ON DELETE CASCADE` where appropriate.
   - Store monetary amounts in integer cents (`price_cents: BIGINT/INT`) + ISO currency code (`currency: "usd"`).
   - Manage schema changes exclusively via migrations (no startup `ALTER TABLE` hacks like `main.py:49-62`).

---

## 3. System 1: True E2EE Direct Messaging Architecture

### What to Assimilate from `streetcode101`
- **UX Flows**:
  - **Inbox View** (`Inbox.jsx`): User search bar to start a new DM + chronological list of active conversations with contact avatar, handle, last-message preview, timestamp, and unread indicator.
  - **Chat Thread View** (`Chat.jsx`): Sticky header with peer info + E2EE verification status badge, scrollable message list with auto-scroll-to-bottom, deduplication by message ID, and auto-reconnecting WebSocket with exponential backoff.
- **What NOT to Assimilate**:
  - Plaintext `Message.text` storage/transmission.
  - JWT in WebSocket URL path.
  - Single-socket `dict[str, WebSocket]` manager.
  - Storing guest support tickets inside the peer-to-peer `Message` table (keep support tickets in a separate `SupportTicket` table).

### Real E2EE Cryptographic Specification (WebCrypto API — Zero External Crypto Deps Required)

Use standard, browser-native **WebCrypto (`window.crypto.subtle`)** (or `libsodium` / `@noble/curves` if targeting React Native/Expo too):

1. **Algorithm Suite (v1)**:
   - **Key Agreement**: `ECDH` on `P-256` (native in WebCrypto across all browsers) — *or* `X25519` via `@noble/curves` / `libsodium` if mobile parity is needed.
   - **Key Derivation**: `HKDF-SHA-256` with conversation-scoped salt (`sorted(userA_id, userB_id)` + key epoch) and info `"e2ee-dm-v1"` -> derives a 256-bit `AES-GCM` shared key.
   - **Message Encryption**: `AES-256-GCM` with a fresh cryptographically random **96-bit (12-byte) IV** per message (`crypto.getRandomValues(new Uint8Array(12))`).
   - **Associated Data (AAD)**: Bind `conversation_id | sender_id | receiver_id | key_version | client_msg_id` as AAD so the server cannot silently replay or transplant a ciphertext into another conversation or spoof sender/receiver.
   - **Safety Number / Fingerprint**: Display `SHA-256(sort(pubKeyA, pubKeyB))` formatted as 12 numeric/hex blocks in the chat header modal so users can out-of-band verify there is no MITM key substitution.

2. **Identity Keypair & Multi-Device / Recovery Flow**:
   - On registration (or first messaging setup):
     1. Client generates ECDH keypair (`publicKey`, `privateKey`).
     2. Client exports `publicKey` (JWK/SPKI base64) and uploads it to `POST /api/e2ee/keys`.
     3. **Private Key Storage**: Store non-extractable `CryptoKey` in **IndexedDB** (never `localStorage`).
     4. **Cross-Device Encrypted Key Backup (Recommended)**: Derive a Key-Encryption Key (KEK) from a user-chosen **Recovery PIN/Passphrase** via `PBKDF2-SHA256` (600,000 iterations) or `Argon2id` + random 16-byte salt; wrap `privateKey` with `AES-256-GCM` and upload `{ encrypted_private_key, kdf_salt, kdf_params, wrap_iv }` to the server. The server NEVER sees the plaintext private key or passphrase.
   - On login on a new device:
     - Fetch encrypted key backup -> prompt user for Recovery PIN/Passphrase -> unwrap private key into IndexedDB.
   - **Key Rotation (Epoch)**:
     - If a user resets keys (lost passphrase), increment `key_version` on their public key record. Old messages remain tagged with their original `sender_key_version` and `receiver_key_version` (unreadable without old key, clearly shown in UI as `"Encrypted with a previous key"` rather than crashing).

### Data Model

```text
UserKeyBundle
  - id (PK)
  - user_id (FK -> User.id, indexed)
  - key_version (INT, default 1)
  - algorithm (VARCHAR: "ECDH-P256-AES256GCM-v1")
  - public_key_jwk (TEXT / JSONB)
  - encrypted_private_key (TEXT, nullable)   # Client-wrapped backup
  - backup_salt (VARCHAR, nullable)
  - backup_iv (VARCHAR, nullable)
  - backup_kdf (JSONB, nullable)             # { name: "PBKDF2", iterations: 600000, hash: "SHA-256" }
  - is_active (BOOL, default true)
  - created_at (TIMESTAMPTZ)
  - UNIQUE(user_id, key_version)

Conversation
  - id (PK, UUID)
  - participant_a_id (FK -> User.id)         # Enforce participant_a_id < participant_b_id
  - participant_b_id (FK -> User.id)
  - last_message_id (FK -> Message.id, nullable)
  - last_message_at (TIMESTAMPTZ, indexed)
  - participant_a_last_read_id (BIGINT, nullable)
  - participant_b_last_read_id (BIGINT, nullable)
  - created_at (TIMESTAMPTZ)
  - UNIQUE(participant_a_id, participant_b_id)

Message
  - id (PK, BIGSERIAL)
  - client_msg_id (UUID, unique per sender)  # Idempotency & AAD binding
  - conversation_id (FK -> Conversation.id, indexed)
  - sender_id (FK -> User.id, indexed)
  - receiver_id (FK -> User.id, indexed)
  - ciphertext (TEXT)                        # Base64 AES-GCM ciphertext + auth tag
  - iv (VARCHAR(32))                         # Base64 12-byte nonce
  - sender_key_version (INT)
  - receiver_key_version (INT)
  - created_at (TIMESTAMPTZ, indexed)
  - INDEX(conversation_id, id DESC)
```

### API & WebSocket Contracts

| Endpoint | Method | Auth | Purpose |
|---|---|---|---|
| `/api/e2ee/keys` | `PUT` | User | Upload/rotate public key + optional encrypted private key backup. |
| `/api/e2ee/keys/me` | `GET` | User | Fetch own active key bundle + encrypted backup for new-device unlock. |
| `/api/e2ee/keys/{user_id}` | `GET` | User | Fetch recipient's active public key(s) & fingerprint. |
| `/api/ws/ticket` | `POST` | User | Mint 30s single-use WebSocket ticket in Redis (`ws:ticket:{uuid} -> user_id`). |
| `/api/inbox` | `GET` | User | Paginated list of `Conversation` rows joined with peer profile + last `Message` (ciphertext + iv + key versions) + `unread_count`. **Client decrypts preview locally.** |
| `/api/conversations/{peer_id}/messages` | `GET` | User | Cursor-paginated history (`?before_id=&limit=50`). Returns encrypted envelopes. |
| `/api/conversations/{peer_id}/read` | `POST` | User | Advance `last_read_id` for caller and push `read_receipt` event to peer over WS. |
| `/api/ws/chat?ticket={ticket}` | `WS` | Ticket | Real-time bidirectional messaging. |

#### WebSocket Event Protocol & Connection Manager
- **Multi-Tab + Multi-Worker**:
  - Maintain `local_sockets: dict[user_id, set[WebSocket]]`.
  - Publish every outbound event to Redis Pub/Sub channel `dm:user:{user_id}`; each worker forwards to all sockets in its `local_sockets[user_id]`.
  - Wrap every `socket.send_json(...)` in `try/except` to prune dead sockets without impacting other tabs or the sender.
- **Client -> Server Events**:
  - `{"type": "message.send", "client_msg_id": "<uuid>", "receiver_id": "...", "ciphertext": "<b64>", "iv": "<b64>", "sender_key_version": 1, "receiver_key_version": 1}`
  - Validate: `receiver_id` exists and `!= sender_id`; `len(ciphertext) <= 16384`; valid base64 `iv` (12 bytes); `client_msg_id` deduplicated.
  - `{"type": "typing", "receiver_id": "...", "is_typing": true}` (ephemeral, never persisted).
  - `{"type": "ping"}` -> server replies `{"type": "pong"}` (heartbeat).
- **Server -> Client Events**:
  - `{"type": "message.new", "message": { ...encrypted envelope... }}` (broadcast to all sockets of BOTH sender and receiver so sender's other tabs stay in sync!).
  - `{"type": "message.ack", "client_msg_id": "...", "id": 123, "created_at": "..."}`
  - `{"type": "conversation.read", "conversation_id": "...", "reader_id": "...", "last_read_id": 123}`
  - `{"type": "error", "code": "...", "detail": "..."}`

### Frontend Implementation Notes
- Build a dedicated `e2eeClient` module (`generateKeys`, `unlockKeys`, `deriveSharedKey(peerPubKey)`, `encryptMessage`, `decryptMessage`, `computeSafetyNumber`).
- Cache derived `CryptoKey`s in memory (`Map<conversationKeyPairId, CryptoKey>`); clear on logout.
- **Inbox previews**: Because the server only holds ciphertext, `Inbox` fetches peer public keys (batch endpoint `POST /api/e2ee/keys/batch`) and decrypts `last_message` client-side; show `"🔒 Encrypted message"` as fallback if keys are locked.
- **Reconnection**: Use exponential backoff with jitter (`1s -> 2s -> 4s -> max 30s`), fetch a fresh `/api/ws/ticket` on every reconnect, and call `GET /messages?after_id={lastSeenId}` after reconnecting to backfill any messages missed during disconnect.
- **Keying React lists**: Always key messages by `msg.id || msg.client_msg_id` (never array index).

---

## 4. System 2: Social Feed Architecture

### What to Assimilate from `streetcode101`
- **Core Features**:
  - **Global vs. Following Timeline** (`Feed.jsx`): Two-tab switcher, cursor pagination ("Load More" or infinite scroll), skeleton loaders.
  - **Polymorphic Post Types** (`models.py:43-52`, `Profile.jsx:788-835`): `text`, `image`, and `vendor_drop` (optional `title`, `price_cents`, `product_id`/`image_url`) — adapt types to target app's domain.
  - **Engagement**: Toggle Like, Expandable Comment Thread, Author Edit & Delete, Admin Moderation Delete (with notification reason).
  - **`@mention` Engine** (`utils.jsx`, `Feed.jsx:23-66`, `routes.py:1058-1078,1459-1479`):
    - Frontend cursor-aware `@query` regex + debounced user autocomplete dropdown + clickable `<Link>` rendering via `parseMentions()`.
    - Backend regex extraction `re.findall(r'@([a-zA-Z0-9_]+)', text)` creating mention notifications (deduplicating self-mentions and post-author double-notifications).
  - **Follow Graph & User Profiles** (`Profile.jsx`): Follower/following counts, `is_following` state, avatar upload, bio editing, tabbed profile (Timeline, Catalog/Drops, Reviews).
  - **Notification Bell** (`Navbar.jsx`): Unread count badge + dropdown linking to the triggering entity.

### Data Model (Fixing N+1, Orphans, Race Conditions)

```text
Post
  - id (PK, BIGSERIAL)
  - author_id (FK -> User.id ON DELETE CASCADE, indexed)
  - post_type (ENUM: 'text' | 'image' | 'vendor_drop')
  - title (VARCHAR(160), nullable)           # Required iff vendor_drop
  - description (TEXT, NOT NULL)             # Validate 1..5000 chars
  - price_cents (INT, nullable)              # >= 100 if vendor_drop
  - linked_product_sku (VARCHAR, FK -> Product.sku ON DELETE SET NULL, nullable)
  - image_url (TEXT, nullable)
  - image_storage_key (TEXT, nullable)       # For S3 cleanup on delete
  - likes_count (INT, default 0)             # Maintained atomically in transaction
  - comments_count (INT, default 0)          # Maintained atomically in transaction
  - created_at (TIMESTAMPTZ, indexed)
  - updated_at (TIMESTAMPTZ, nullable)

Like
  - id (PK, BIGSERIAL)
  - post_id (FK -> Post.id ON DELETE CASCADE, indexed)
  - user_id (FK -> User.id ON DELETE CASCADE, indexed)
  - created_at (TIMESTAMPTZ)
  - UNIQUE(post_id, user_id)                 # Prevents race-condition duplicate likes

Comment
  - id (PK, BIGSERIAL)
  - post_id (FK -> Post.id ON DELETE CASCADE, indexed)
  - author_id (FK -> User.id ON DELETE CASCADE)
  - text (TEXT, NOT NULL)                    # Validate 1..2000 chars
  - created_at (TIMESTAMPTZ)
  - INDEX(post_id, id ASC)

Follow
  - id (PK, BIGSERIAL)
  - follower_id (FK -> User.id ON DELETE CASCADE, indexed)
  - following_id (FK -> User.id ON DELETE CASCADE, indexed)
  - created_at (TIMESTAMPTZ)
  - UNIQUE(follower_id, following_id)
  - CHECK(follower_id != following_id)

Notification
  - id (PK, BIGSERIAL)
  - receiver_id (FK -> User.id ON DELETE CASCADE, indexed)
  - actor_id (FK -> User.id ON DELETE CASCADE)
  - type (ENUM: 'like' | 'comment' | 'mention_post' | 'mention_comment' | 'follow' | 'order_update')
  - entity_type (ENUM: 'post' | 'profile' | 'order')
  - entity_id (VARCHAR)                      # Post ID, username, or order ID
  - message (VARCHAR(255))
  - is_read (BOOL, default false, indexed)
  - created_at (TIMESTAMPTZ)
  - INDEX(receiver_id, is_read, created_at DESC)
```

### API Contracts

| Endpoint | Method | Auth | Notes / Bug Fixes Enforced |
|---|---|---|---|
| `/api/posts/feed` | `GET` | Optional | `?filter=global\|following&cursor={last_post_id}&limit=10`. Single joined query with author info + `EXISTS` check for `liked_by_me`. Returns `{ items, next_cursor, has_more }`. |
| `/api/posts` | `POST` | User | Multipart form. Validate `post_type` enum, non-empty `description`, `price_cents > 0` for `vendor_drop`. Sanitize image via Pillow->WebP. Dispatch mention notifications/emails asynchronously. |
| `/api/posts/{id}` | `GET` | Optional | Single post with `author`, `likes_count`, `comments_count`, `liked_by_me`. |
| `/api/posts/{id}` | `PATCH` | Author | Update allowed fields; optionally diff & notify newly added `@mentions`. |
| `/api/posts/{id}` | `DELETE` | Author/Admin | Cascade-deletes likes/comments; deletes notifications where `entity_type='post' AND entity_id=id`; enqueues S3 image deletion. |
| `/api/posts/{id}/like` | `POST` | User | Transactional toggle with `UNIQUE(post_id, user_id)` + atomic `likes_count +/- 1`. Deduplicate notification (don't create another like notification if one from `(actor, post)` already exists). |
| `/api/posts/{id}/comments` | `GET` | Public | Cursor-paginated comments joined with author username + avatar. |
| `/api/posts/{id}/comments` | `POST` | User | Atomic `comments_count + 1`; async notifications for post owner + `@mentions`. |
| `/api/users/{username}/follow` | `POST` | User | Transactional toggle with `UNIQUE(follower_id, following_id)`. Deduplicated follow notification (`entity_type='profile'`, `entity_id=actor.username`). |
| `/api/profile/me` | `GET` / `PATCH` | User | **FIXES BUG-02**: `PATCH` updates `bio`, `email_opt_in`, etc. |
| `/api/profile/{username}` | `GET` | Optional | Uses SQL `COUNT(*)` for followers/following/reviews instead of loading full tables. |
| `/api/notifications` | `GET` | User | **FIXES BUG-12**: Read-only! Returns `{ items, unread_count }`. Does NOT mutate `is_read`. |
| `/api/notifications/read` | `POST` | User | Marks specific `notification_ids` or `all: true` as `is_read = true`. |

### Frontend Refactoring Guidelines
- **Create ONE shared `<PostCard />` component** used identically in `Feed`, `Profile`, and `Post` detail pages (eliminates drift where `Profile.jsx` lacked `parseMentions`, `Post.jsx` forgot `Navbar`, and comment input state leaked across posts).
- **Debounce search & mention autocomplete** (250–300ms) with `AbortController` to prevent out-of-order responses.
- **Route notifications by `entity_type`**: `'post'` -> `/post/{entity_id}`, `'profile'` -> `/profile/{entity_id}`, `'order'` -> `/orders/{entity_id}`.
- **Revoke object URLs** created for image upload previews inside `useEffect` cleanup.

---

## 5. System 3: Storefront, Cart & Checkout Architecture

### What to Assimilate from `streetcode101`
- **Catalog & Discovery** (`Storefront.jsx`, `ProductPage.jsx`):
  - Featured drop hero banner + category dropdown + debounced server-side search + responsive product grid + skeleton loaders.
  - Product detail page with **two-dimensional variant picker** (Color -> dynamically filtered available Sizes, updating displayed image, price, and active `variant_sku`).
- **Hybrid Persistent Cart** (`CartContext.jsx`):
  - Guests store cart in `localStorage`; authenticated users sync cart to DB (`debounced`).
  - Slide-out cart drawer (`Navbar.jsx`) with quantity controls, subtotal, user base discount + promo code validation, and Express Checkout (Apple Pay / Google Pay) + Stripe PaymentElement.
- **Admin & Fulfillment** (`Admin.jsx`, `VendorDashboard.jsx`):
  - Product CRUD, Featured Drop toggle (single active featured item), Promo Code generator & kill switch, Order status management, optional third-party supplier import (e.g., CJ Dropshipping) and carrier tracking verification (e.g., Shippo).

### Data Model (Normalized Variants, Integer Cents, Webhook-Safe Orders)

```text
Product
  - id (PK, UUID)
  - sku (VARCHAR, UNIQUE, indexed)
  - vendor_id (FK -> User.id, indexed)       # FIXES SEC-07 (multi-vendor ownership)
  - title (VARCHAR(200))
  - description (TEXT)
  - price_cents (INT, CHECK >= 0)            # FIXES BUG-06
  - category (VARCHAR, indexed)
  - image_url (TEXT)
  - image_storage_key (TEXT, nullable)
  - is_active (BOOL, default true)
  - is_featured (BOOL, default false)        # Partial unique index WHERE is_featured = true
  - supplier_id (VARCHAR, nullable)          # e.g., CJ pid
  - supplier_sku (VARCHAR, UNIQUE, nullable)
  - created_at (TIMESTAMPTZ)

ProductVariant                               # FIXES PERF-03 (no full-table JSON scan)
  - id (PK, UUID)
  - product_id (FK -> Product.id ON DELETE CASCADE, indexed)
  - variant_sku (VARCHAR, UNIQUE, indexed)
  - color (VARCHAR(64), default 'Default')
  - size (VARCHAR(32), default 'OS')
  - price_cents (INT, CHECK >= 0)
  - stock_quantity (INT, default 0, CHECK >= 0)
  - image_url (TEXT, nullable)
  - is_active (BOOL, default true)

CartItem
  - id (PK, BIGSERIAL)
  - user_id (FK -> User.id ON DELETE CASCADE, indexed)
  - variant_id (FK -> ProductVariant.id ON DELETE CASCADE)
  - quantity (INT, CHECK >= 1)
  - updated_at (TIMESTAMPTZ)
  - UNIQUE(user_id, variant_id)

PromoCode
  - id (PK, BIGSERIAL)
  - code (VARCHAR(32), UNIQUE, indexed)      # Stored uppercase
  - discount_percent (NUMERIC(5,2), CHECK > 0 AND <= 100)
  - is_active (BOOL, default true)
  - usage_count (INT, default 0)
  - max_uses (INT, nullable)
  - expires_at (TIMESTAMPTZ, nullable)
  - created_at (TIMESTAMPTZ)

Order                                        # FIXES SEC-02 & multi-item atomicity
  - id (PK, BIGSERIAL)
  - buyer_id (FK -> User.id, nullable)       # Nullable for guest checkout
  - customer_email (VARCHAR, indexed)
  - shipping_name (VARCHAR)
  - shipping_address_json (JSONB)            # { street, apt, city, state, zip, country }
  - payment_method (ENUM: 'stripe' | 'wallet')
  - stripe_payment_intent_id (VARCHAR, UNIQUE, nullable, indexed)
  - subtotal_cents (INT)
  - discount_cents (INT)
  - total_cents (INT)
  - promo_code_id (FK -> PromoCode.id, nullable)
  - status (ENUM: 'pending_payment' | 'paid' | 'processing' | 'shipped' | 'delivered' | 'cancelled' | 'refunded')
  - created_at (TIMESTAMPTZ)
  - paid_at (TIMESTAMPTZ, nullable)

OrderItem                                    # Supports multi-item + multi-vendor orders
  - id (PK, BIGSERIAL)
  - order_id (FK -> Order.id ON DELETE CASCADE, indexed)
  - vendor_id (FK -> User.id, indexed)
  - product_id (FK -> Product.id)
  - variant_id (FK -> ProductVariant.id)
  - sku_snapshot (VARCHAR)
  - title_snapshot (VARCHAR)
  - unit_price_cents (INT)                   # Price locked at purchase time
  - quantity (INT, CHECK >= 1)
  - fulfillment_status (ENUM: 'pending' | 'shipped' | 'delivered' | 'cancelled')
  - supplier_order_id (VARCHAR, nullable)
  - tracking_number (VARCHAR, nullable)
  - carrier (VARCHAR, nullable)

ProcessedWebhookEvent                        # Stripe webhook idempotency
  - event_id (VARCHAR, PK)
  - event_type (VARCHAR)
  - processed_at (TIMESTAMPTZ)
```

### Secure Checkout & Fulfillment State Machine (Fixes SEC-02, SEC-05, BUG-06/07/08/11)

```text
[1] Cart Drawer / Checkout Page
    - User enters & validates shipping fields (email, name, street, apt, city, state, zip).
    - User clicks "Proceed to Payment" (NOT on every cart open/quantity click).

[2] POST /api/checkout/session  (Server-Side Authoritative Pricing)
    - Validate every item: variant exists, is_active, quantity >= 1, stock_quantity >= quantity.
    - Compute subtotal_cents using DB unit_price_cents (never trust client prices).
    - Validate promo_code (is_active, not expired, usage_count < max_uses).
    - Clamp total discount to [0, 100]% (define stacking rule explicitly).
    - Compute total_cents using integer/Decimal ROUND_HALF_UP. Enforce >= 50 cents for Stripe.
    - Inside DB transaction:
        a. Create Order (status='pending_payment') + OrderItems (snapshots).
        b. Create Stripe PaymentIntent with amount=total_cents, metadata={ order_id }.
           (If user already has an open pending_payment Order for this checkout attempt,
            update the existing PaymentIntent via stripe.PaymentIntent.modify instead of leaking new ones.)
        c. Save stripe_payment_intent_id on Order.
    - Return { order_id, client_secret, subtotal_cents, discount_cents, total_cents }.

[3] Frontend Stripe Confirmation
    - Mount <Elements clientSecret={client_secret}> ONLY after step [2].
    - Call stripe.confirmPayment({ elements, redirect: 'if_required' }).
    - On client success: clear local cart and navigate to /orders/{order_id} (which polls/displays status).
    - NEVER call a client-trusted "save order" endpoint!

[4] POST /api/webhooks/stripe (Authoritative Finalization)
    - Verify Stripe-Signature header with STRIPE_WEBHOOK_SECRET.
    - Check ProcessedWebhookEvent(event.id) -> if exists, return 200 immediately (idempotent).
    - On 'payment_intent.succeeded':
        a. Lock Order by stripe_payment_intent_id (SELECT ... FOR UPDATE).
        b. If status == 'pending_payment':
           - Transition status -> 'paid' (or 'processing'), set paid_at.
           - Decrement ProductVariant.stock_quantity (guard >= 0).
           - Atomically increment PromoCode.usage_count if promo_code_id set.
           - Clear buyer's DB CartItems if buyer_id present.
           - Record ProcessedWebhookEvent(event.id).
           - Enqueue async confirmation email + supplier fulfillment job.
    - On 'payment_intent.payment_failed' / 'payment_intent.canceled':
        - Mark Order status -> 'cancelled'.
```

### Storefront API Contracts

| Endpoint | Method | Auth | Notes |
|---|---|---|---|
| `/api/products` | `GET` | Public | `?category=&search=&cursor=&limit=20`. Returns `{ items, next_cursor, has_more, featured }` (**fixes BUG-04**). |
| `/api/products/{sku}` | `GET` | Public | Returns product + all active `variants`. |
| `/api/admin/products` | `POST` | Admin/Vendor | Create product + initial variants; upload/sanitize image. |
| `/api/admin/products/{sku}` | `PATCH` / `DELETE` | Admin/Owner | Strict RBAC check (**fixes SEC-03**). |
| `/api/admin/products/{sku}/featured` | `PATCH` | Admin | Transactional unset-previous + set-new featured product. |
| `/api/cart` | `GET` | User | Fetch DB cart joined with `ProductVariant` + `Product` (O(1) indexed join, **fixes PERF-03**). |
| `/api/cart/merge` | `POST` | User | **FIXES BUG-09**: Merges guest `localStorage` items into DB cart on login without clobbering existing DB items. |
| `/api/cart/sync` | `PUT` | User | Replace user's DB cart items transactionally. |
| `/api/promos/validate` | `POST` | Public | Validates active/unexpired/under-limit promo code. |
| `/api/checkout/session` | `POST` | Optional | Creates `pending_payment` Order + Stripe PaymentIntent (see State Machine above). |
| `/api/webhooks/stripe` | `POST` | Stripe Sig | Idempotent payment confirmation, stock decrement, promo usage increment, email dispatch. |
| `/api/orders` | `GET` | User/Admin | Users see ONLY their own orders (`buyer_id == user.id`); Admins see all with pagination & status filter (**fixes SEC-03**). |
| `/api/orders/{id}` | `GET` | Owner/Admin | Strict ownership check (or signed guest order-lookup token). |
| `/api/vendor/orders` | `GET` | Vendor | Returns ONLY `OrderItem`s where `vendor_id == user.id` (**fixes SEC-07**). |
| `/api/vendor/orders/{item_id}/ship` | `POST` | Vendor | Verifies `order_item.vendor_id == user.id`, validates tracking number, marks shipped, triggers customer email asynchronously. |

### Supplier Sync (CJ Dropshipping) — Optional Adapter Fixes
If porting the CJ Dropshipping integration (`routes.py:1488-1595`, `bulk_sync.py`):
1. **Cache the CJ access token in Redis** (TTL 24h or per CJ docs) — never call `getAccessToken` per product in a loop.
2. **Run bulk resyncs in a background worker** (never inside a synchronous HTTP request that times out).
3. **Do not truncate supplier SKUs** to 8 chars (`101-{sku[:8]}` causes collisions); use UUID PK + unique `supplier_sku` column.
4. **Unify markup math** in one config constant (e.g., `DEFAULT_MARKUP_MULTIPLIER = Decimal("2.50")`) and delete the mock `SUPP-A1`/`SUPP-B2` Celery tasks.

---

## 6. Phased Implementation Plan for Target Project CLI

Execute in this exact order so shared primitives are verified before building dependent features:

### Phase 1 — Foundation & Media/Auth Hardening
- [ ] Confirm target project's Auth/RBAC (`customer`, `vendor`, `admin`) and fail-fast secret loading.
- [ ] Add Pillow/Sharp image sanitization service (5MB limit, EXIF strip, WebP conversion, env-driven public URL, delete helper).
- [ ] Ensure CORS includes `PATCH` and env-driven origins.
- [ ] Set up async job queue for emails/notifications.

### Phase 2 — Storefront, Normalized Variants & Webhook Checkout
- [ ] Create migrations for `Product`, `ProductVariant`, `CartItem`, `PromoCode`, `Order`, `OrderItem`, `ProcessedWebhookEvent`.
- [ ] Implement catalog endpoints with `{ items, next_cursor, has_more, featured }` response and indexed variant resolution.
- [ ] Implement `CartContext` with guest `localStorage` + `POST /api/cart/merge` on login + `try/catch` parsing.
- [ ] Implement `POST /api/checkout/session` + `POST /api/webhooks/stripe` (idempotent, integer cents, promo `usage_count` increment, stock decrement).
- [ ] Build `Storefront`, `ProductPage` (variant matrix + real Buy Now), Cart/Checkout drawer (validated shipping form including State & Apt), and RBAC-protected Admin/Vendor order fulfillment.

### Phase 3 — Social Feed, Mentions & Notifications
- [ ] Create migrations for `Post`, `Like` (unique), `Comment`, `Follow` (unique), `Notification` (typed `entity_type`/`entity_id`).
- [ ] Implement feed endpoints with cursor pagination, zero N+1 queries, `liked_by_me`, and `PATCH /api/profile/me`.
- [ ] Implement read-only `GET /api/notifications` + explicit `POST /api/notifications/read`.
- [ ] Implement cascade post deletion + async media cleanup.
- [ ] Build shared `<PostCard />` component, `Feed`, `Post` detail (with layout/Navbar!), `Profile` (revoking preview ObjectURLs), and debounced `@mention` autocomplete.

### Phase 4 — True E2EE Direct Messaging
- [ ] Create migrations for `UserKeyBundle`, `Conversation`, `Message` (ciphertext + iv + key versions).
- [ ] Implement key bundle endpoints (`PUT /api/e2ee/keys`, `GET /api/e2ee/keys/me`, `GET /api/e2ee/keys/{user_id}`, batch lookup).
- [ ] Implement WS ticket auth (`POST /api/ws/ticket`) + Redis-backed multi-tab/multi-worker WebSocket manager.
- [ ] Build frontend `e2eeClient` (WebCrypto ECDH P-256 + HKDF-SHA256 + AES-256-GCM + AAD + IndexedDB storage + encrypted passphrase backup + safety number UI).
- [ ] Build `Inbox` (client-side decrypted last-message preview, debounced user search, live WS updates) and `Chat` (cursor pagination, exponential backoff reconnect + gap backfill, read receipts).

---

## 7. Security & Regression Verification Checklist

Before declaring handoff implementation complete in the target project, verify ALL of the following with automated tests:

1. **E2EE Proof**: Inspect the `Message` table in PostgreSQL after sending `"hello secret"` — confirm plaintext NEVER appears in DB or server logs; confirm tampering with `ciphertext`, `iv`, or `sender_id` fails AES-GCM authentication tag verification on the client.
2. **Multi-Tab Messaging**: Connect 2 tabs as User A and 1 tab as User B; close Tab 1 of User A; send from User B -> confirm Tab 2 of User A still receives in real time.
3. **WS Auth**: Confirm connecting to WebSocket without a valid short-lived ticket fails (`4401` / close `1008`), and reusing a ticket fails.
4. **Checkout Integrity**: Attempt `POST` directly to create/modify orders without Stripe webhook signature -> rejected (`401/403/400`). Replay the same `payment_intent.succeeded` webhook event twice -> order processed exactly once, stock decremented once, promo `usage_count` incremented once.
5. **Discount & Quantity Bounds**: Attempt `quantity: -5`, `quantity: 0`, and stacked discounts > 100% -> rejected with `400` / clamped safely; verify `$19.99` equals `1999` cents (not `1998`).
6. **RBAC Enforcement**: Authenticate as a normal customer and attempt product create/delete, listing all orders, reading another user's order, and shipping another vendor's order -> all return `403`.
7. **Feed Performance & Pagination**: Assert `GET /api/posts/feed` executes a constant number of SQL queries regardless of page size (no N+1). Insert a new post while paginating with `cursor` -> confirm zero duplicate posts returned.
8. **Notification Semantics**: Fetch `GET /api/notifications` twice -> unread count stays unchanged until `POST /api/notifications/read` is called. Click a follow notification -> routes to `/profile/{actor}` (never `/post/0`).
9. **Storefront Pagination with Featured Item**: Feature product #25 out of 30 products -> fetch page 1 (`limit=20`) -> confirm `has_more === true` and page 2 loads cleanly without duplicates.
10. **CORS**: Send an `OPTIONS` preflight with `Access-Control-Request-Method: PATCH` from the frontend origin -> returns `200/204` with `PATCH` allowed.
