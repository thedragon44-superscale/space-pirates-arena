# CLI Handoff (Phase 11): Decouple `AccountsAdminDashboard.tsx` into `accountsAdmin/` Package

## Objective
Refactor `src/components/admin/AccountsAdminDashboard.tsx` into a modular package under `src/components/admin/accountsAdmin/` matching the repo's camelCase conventions (`admin/pilotCreator/`, `admin/campaign/`).

Keep a thin re-export shim at `src/components/admin/AccountsAdminDashboard.tsx` so `App.tsx` / `SPAAdminDashboard.tsx` and any other callers require zero import changes. Leave sibling modals (`AccountPilotInventoryModal.tsx`, `AccountSpaceBucksModal.tsx`, `EngineeringSuiteBar.tsx`) at their current paths.

Preserve 100% of existing UI layout, `super_admin` gate, 10s auto-poll with `playersVersionRef` stale-response guard, interactive KPI filters, 8-column sortable ledger, three-way House Admin elevation confirmation, self-rotation `persistAuthToken` refresh, and live dry-run password preview.

---

## Target Directory Structure

    src/components/admin/
    ├── AccountsAdminDashboard.tsx          # Thin re-export shim (component + props type)
    └── accountsAdmin/
        ├── index.ts                        # Public barrel
        ├── AccountsAdminDashboard.tsx      # Thin orchestrator (10s poll, playersVersionRef, confirm dialogs, modal wiring)
        ├── accountsAdminUtils.ts           # Types, role/filter constants, generateDryRunPassword, timestamp formatters
        ├── AccountsKpiAndBanners.tsx       # Interactive KPI strip, RBAC Guide popover, one-time IssuedCredentialNotice, error/notice bars
        ├── AccountsLedgerTable.tsx         # Search/filter toolbar + sortable 8-column accounts table
        └── dialogs/
            ├── MintAccountDialog.tsx       # Mint New Account modal (owns its form state locally)
            ├── EditAccountDialog.tsx       # Edit Account Credentials modal (owns its form state locally)
            ├── RotatePasswordDialog.tsx    # Rotate / Set Password modal + self-session token refresh
            └── PasswordSchemaDialog.tsx    # PostgreSQL password generator schema modal + live dry-run preview

---

## Relative Import Path Map (Verify Depths)

- **1 level deeper (`accountsAdmin/*.ts(x)`)**:
  - `src/config/*` -> `../../../config/shellStore`
  - `src/services/*` -> `../../../services/spaService`, `../../../services/walletService`, `../../../services/storeService`
  - `src/components/common/*` -> `../../common/DeckOpsSwitcher`
  - `src/components/admin/*` -> `../AccountPilotInventoryModal`, `../AccountSpaceBucksModal`, `../EngineeringSuiteBar`, `../ui`
  - Sibling package modules -> `./accountsAdminUtils`, `./AccountsKpiAndBanners`, `./AccountsLedgerTable`, `./dialogs/...`
- **2 levels deeper (`accountsAdmin/dialogs/*.tsx`)**:
  - `src/services/*` -> `../../../../services/walletService`
  - `src/components/admin/ui` -> `../../ui`
  - Sibling package utils -> `../accountsAdminUtils`
- **Aliases (`@/components/ui/...`, `@/components/ui/tactical`)**: unchanged at all depths.

---

## Step-by-Step Implementation Spec

### 1. `accountsAdmin/accountsAdminUtils.ts`
Move shared types, constants, and pure helpers verbatim:
- Types: `AssignableRole`, `RoleFilter`, `StatusFilter`, `SortField`, `SortDir`, `IssuedCredentialNotice`, `AccountsStats`, `NavalRankOption`, and `PendingAdminPromotion`:
  - `{ kind: 'row'; target: PlayerProfile; nextRole: AssignableRole }`
  - `{ kind: 'edit'; target: PlayerProfile; runConfirmed: () => Promise<void> }`
  - `{ kind: 'mint'; username: string; runConfirmed: () => Promise<void> }`
- Constants: `ROLE_SORT_WEIGHT`, `DEFAULT_PASSWORD_SCHEMA`, `ROLE_LABELS`, `ROLE_FILTER_OPTIONS`, `ASSIGNABLE_ROLE_OPTIONS`, `STATUS_FILTER_SEGMENTS`, `ROLE_BADGE_CLASSES`.
- Helpers: `generateDryRunPassword(schema, seed)`, `formatTimestamp(iso)`, `formatCompactTimestamp(iso)`.

### 2. `accountsAdmin/AccountsKpiAndBanners.tsx`
Extract the top summary strip and pinned banners:
- **Interactive KPI Strip**: `Total` (resets filters), `Online`, `Active`, `Suspended`, `Testers` (`dev_tester`), `Admins` (`admins`), and `Treasury` (`formatSpaceBucks(stats.totalBalanceCents)`).
- **Right Controls**: Clickable `Schema: {schemaSample}` preview chip (`onOpenSchemaDialog`) and `RBAC Guide` `Popover`.
- **One-Time Credential Reveal Card (`issuedCred`)**: Owns `copiedKey` (`'pw' | 'pair' | null`) + 1800ms reset timer locally around `navigator.clipboard.writeText(...)` for `Copy PW`, `Copy Pair`, and dismiss.
- **Feedback Banners**: Slim dismissible `error` and `notice` bars.

### 3. `accountsAdmin/AccountsLedgerTable.tsx`
Extract the filter toolbar and 8-column sortable table:
- Props: `players` (filtered & sorted), `totalCount`, `loading`, `currentPlayerId`, `busyById`, `search`, `roleFilter`, `statusFilter`, `hasActiveFilters`, `sortField`, `sortDir`, `onSearchChange`, `onRoleFilterChange`, `onStatusFilterChange`, `onResetFilters`, `onToggleSort`, `onQuickRoleChange`, `onRequestSuspend`, `onReactivate`, `onOpenWallet`, `onOpenInventory`, `onOpenEdit`, `onOpenRotate`.
- Preserves:
  - Search input + clear button, `roleFilter` `TacticalSelect`, 4-option `statusFilter` `TacticalSegmentedControl`, `Clear` button, and `Showing X of Y` counter.
  - Exact 8-column header with sort icons (`id`/`username`, `presence`, `role`, `balance`, `lastLogin`).
  - Row guards: `isSelf = acc.playerId === currentPlayerId`, `isOtherSuperAdmin = acc.role === 'super_admin' && !isSelf`, `lockRoleAndStatus = isSelf || acc.role === 'super_admin'`.
  - Admin note tooltip, Naval rank tooltip, Live presence dot/phase/room tooltip, inline Role `TacticalSelect`, inline Status `Switch`, Space Bucks button, Last Login audit tooltip (`Last Login`, `PW Updated`, `Created`), and `Packs` / `Edit` / `Password` action buttons.

### 4. `accountsAdmin/dialogs/`
Move each modal's form state inside its own component so typing no longer re-renders the accounts table:

- **`MintAccountDialog.tsx`**:
  - Props: `open`, `onOpenChange`, `navalRankOptions`, `schemaSample`, `onRequestAdminPromotion: (username: string, runConfirmed: () => Promise<void>) => void`, `onMinted: (created: PlayerProfile, generatedPassword?: string | null) => void`.
  - Owns `username`, `role` (`'dev_tester'`), `active` (`true`), `rankId` (`'0'`), `notes`, `generatePw` (`true`), `manualPw`, `showPw`, `busy`, `err` (resets on `open` becoming `true`).
  - Validates `username.trim().length >= 3` and `!generatePw && manualPw.length < 4`.
  - If `role === 'house_admin'`, calls `onRequestAdminPromotion(trimmed, executeMint)` instead of submitting directly.
- **`EditAccountDialog.tsx`**:
  - Props: `target: PlayerProfile | null`, `currentPlayerId: number`, `onClose`, `navalRankOptions`, `onRequestAdminPromotion: (target: PlayerProfile, runConfirmed: () => Promise<void>) => void`, `onUpdated: (updated: PlayerProfile) => void`.
  - Owns `username`, `role`, `active`, `rankId`, `notes`, `busy`, `err` (hydrates whenever `target` changes).
  - Enforces `isProtected = target.role === 'super_admin' || target.playerId === currentPlayerId` (renders protected role readout, disables active switch, and omits `role`/`isActive` from `adminUpdatePlayer` payload).
  - If `!isProtected && role === 'house_admin' && target.role !== 'house_admin'`, calls `onRequestAdminPromotion(target, executeEdit)`.
- **`RotatePasswordDialog.tsx`**:
  - Props: `target: PlayerProfile | null`, `currentPlayerId: number`, `onClose`, `schemaSample`, `onRotated: (updated: PlayerProfile, generatedPassword?: string | null, refreshedSelf?: boolean) => void`.
  - Owns `generate` (`true`), `manualPw`, `showPw`, `busy`, `err` (resets when `target` changes).
  - Calls `adminRotatePlayerPassword(...)`, executes `if (refreshedToken) persistAuthToken(refreshedToken)`, and notifies parent via `onRotated`.
- **`PasswordSchemaDialog.tsx`**:
  - Props: `open`, `onOpenChange`, `passwordSchema`, `schemaSample`, `onSaved: (schema: PasswordSchema, sample: string) => void`.
  - Owns `schemaDraft`, `dryRunSeed`, `busy`, `err`, and `schemaDryRunPreview = useMemo(() => generateDryRunPassword(schemaDraft, dryRunSeed), [schemaDraft, dryRunSeed])` (hydrates from `passwordSchema` on open).
  - Clamps `length` (`8–64`) and `groupSize` (`0–16`), calls `adminSavePasswordSchema(payload)`, and calls `onSaved(schema, sample)`.

### 5. Orchestrator, Barrel & Shim
- **`accountsAdmin/AccountsAdminDashboard.tsx`**:
  - Exports `AccountsAdminDashboardProps` and `AccountsAdminDashboard`.
  - Preserves `useSubmodeTag('Accounts Admin')` and the `!isSuperAdmin` authorization gate view.
  - Owns `players`, `navalRanks` (`navalRankOptions`), `passwordSchema`, `schemaSample`, `loading`, `refreshing`, `autoPoll` (10s interval), `error`, `notice`, `issuedCred`, `busyById`, `mountedRef`, `playersVersionRef`, filter/sort state (`search`, `roleFilter`, `statusFilter`, `sortField`, `sortDir`), `stats`, `filteredPlayers`, and modal/confirmation targets (`mintOpen`, `editTarget`, `rotateTarget`, `schemaOpen`, `confirmSuspendTarget`, `pendingAdminPromotion`, `promotionBusy`, `inventoryTarget`, `walletTarget`, `bundlesModalOpen`).
  - Increments `playersVersionRef.current++` on every successful mutation (`applyQuickRowUpdate`, `onMinted`, `onUpdated`, `onRotated`, and `AccountSpaceBucksModal`'s `onBalanceUpdated`) so in-flight 10s poll responses cannot overwrite fresher state.
  - Renders `EngineeringBayBackdrop`, `SecondaryWorkbenchBar` (`accent="magenta"`), `TooltipProvider`, `<AccountsKpiAndBanners/>`, `<AccountsLedgerTable/>`, all 4 extracted dialogs, both `AdminConfirmDialog`s (Suspend danger + House Admin Elevation magenta), `<AccountPilotInventoryModal/>`, `<AccountSpaceBucksModal/>`, and `<SpaceBucksBundlesModal/>`.
- **`accountsAdmin/index.ts`**:
  - `export { AccountsAdminDashboard, type AccountsAdminDashboardProps } from './AccountsAdminDashboard';`
- **`src/components/admin/AccountsAdminDashboard.tsx`**:
  - Replace body with:
    `export { AccountsAdminDashboard, type AccountsAdminDashboardProps } from './accountsAdmin';`

---

## Invariants & Guardrails
- **Stale Poll Protection**: Keep `playersVersionRef` guarding `loadPlayers` and incremented on every mutation.
- **Three-Way Admin Elevation Confirmation**: Inline role select, Mint Account, and Edit Account must all route `house_admin` promotion through the magenta `AdminConfirmDialog` before calling the backend.
- **Self-Rotation Session Continuity**: Rotating the logged-in `super_admin`'s own password must still call `persistAuthToken(refreshedToken)`.
- **Integer Cents Only**: Keep all Space Bucks displays routed through `formatSpaceBucks(balanceCents)` without floating-point math.

---

## Verification & Repo Map Sync
1. Run `npx tsc --noEmit` to confirm zero TypeScript or relative import-path errors across `accountsAdmin/`, `accountsAdmin/dialogs/`, and all parent callers.
2. Run `npm run build` to verify Vite bundling succeeds cleanly (both player and admin builds).
3. Apply a surgical diff to `REPO_MAP.md` under `Components -> Store & Admin` to document `AccountsAdminDashboard.tsx` as a shim pointing to `accountsAdmin/` (`accountsAdminUtils`, `AccountsKpiAndBanners`, `AccountsLedgerTable`, `dialogs/{MintAccountDialog,EditAccountDialog,RotatePasswordDialog,PasswordSchemaDialog}`).
4. Smoke-test in Accounts Admin Dashboard:
   - Click KPI filter chips (`Online`, `Active`, `Suspended`, `Testers`, `Admins`, `Total`), test search, role select, status segmented control, and column sorting.
   - Test **Mint Account** (auto-generated password -> verify one-time banner + `Copy PW` / `Copy Pair`, plus `house_admin` elevation confirm dialog).
   - Test **Edit Account** (protected `super_admin` / self lock + `house_admin` elevation confirm), **Suspend** confirmation + reactivate, **Rotate Password** (manual + generated), **PW Schema** dry-run preview + save, and **Packs** / **Space Bucks** / **Bundles** modals.
