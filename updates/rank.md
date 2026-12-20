# Fleet's Mercy (Space Pirates Arena) — Naval & Pilot Rank Handoff (For Browser Gemini)

> **Purpose:** Self-contained reference for both Ensign → Grand Admiral rank systems in **Fleet's Mercy / Space Pirates Arena**—covering database schemas, seeded tiers, current UI symbols/badges, architectural constraints, and next-step design gaps for Browser Gemini sessions (e.g., designing custom rank insignia/SVGs, progression emblems, or player-facing rank badges).

---

## 1. Non-Negotiable Architecture Rules
- **Zero Hardcoding / DB-Driven Config:** All rank rows live in PostgreSQL (`lore_naval_ranks` and `spa_pilot_ranks`) and load into thread-safe in-memory caches (`db.SPCache`). Admin panels can add/edit ranks without redeploys.
- **Idempotent Migrations Only:** Any new rank columns (e.g., `icon_key`, `accent_color`, `insignia_svg_key`) must go into a numbered file in `backend/migrations/` using `IF NOT EXISTS` and `ON CONFLICT DO NOTHING`.
- **Zero In-Match Visual Rank Tells:** Rank badges, rarity borders, and emblems are displayed in **Lobby / Profile / Barracks / Collection / Pack / Evolution / Admin UI** only—never rendered on enemy ships during live 60Hz WebGL2 combat.
- **Protect 60Hz Performance & UI Boundaries:** Do not touch WebGL2 render pipelines, FlatBuffers decoding, or Zustand telemetry subscriptions when adding rank UI. Keep `z-index` clean so Base UI Portals (`Tooltip`, `Dialog`, `Select`, `Popover`) render above the `<canvas>`.
- **Integer Cents Only:** If rank rewards, cosmetics, or unlock costs are introduced, store all currency values as `BIGINT` / `int64` cents.

---

## 2. System A — Global Naval Ranks (`lore_naval_ranks` — 12 Tiers)

Used for **player accounts** (`players.rank_id`, FK in `backend/migrations/017_admin_account_management.sql`) and **AI Commanders** (`spa_ai_commanders.rank_id`, FK in `backend/migrations/001_spa_schema.sql`). Seeded in `backend/migrations/002_spa_seed_merged.sql`.

### Database Schema (`public.lore_naval_ranks`)
- `rank_id` (`SERIAL PRIMARY KEY`)
- `rank_order` (`INTEGER UNIQUE CHECK (rank_order >= 1)`)
- `title` (`TEXT`)
- `abbreviation` (`TEXT`)
- *(Note: No `icon_key`, `symbol`, or `color` column exists yet.)*

### Current UI Representation
- **No custom per-rank graphic/SVG symbol exists yet** in `src/` or `public/`.
- In `src/components/admin/AccountsAdminDashboard.tsx`, all 12 ranks render identically as a sky-blue outlined text `<Badge>`: `ABBR · Title` (e.g., `GADM · Grand Admiral`).
- Managed via Admin CRUD in `src/components/admin/SpacePiratesArenaLoreHierarchyPanel.tsx`.

### Full 12-Tier Global Rank Table (`Ensign` → `Grand Admiral`)

| `rank_id` / `rank_order` | Abbreviation | Title | Tier Bracket |
| :---: | :---: | :--- | :--- |
| `1` | `ENS` | Ensign | Junior Officer (Entry) |
| `2` | `LTJG` | Lieutenant Junior Grade | Junior Officer |
| `3` | `LT` | Lieutenant | Junior Officer |
| `4` | `LCDR` | Lieutenant Commander | Mid-Grade Officer |
| `5` | `CDR` | Commander | Senior Officer |
| `6` | `CAPT` | Captain | Senior Officer / Ship Command |
| `7` | `CDRE` | Commodore | Junior Flag / Flotilla Officer |
| `8` | `RADM` | Rear Admiral | Flag Officer |
| `9` | `VADM` | Vice Admiral | Senior Flag Officer |
| `10` | `ADM` | Admiral | Fleet Flag Officer |
| `11` | `FADM` | Fleet Admiral | High Command Flag Officer |
| `12` | `GADM` | Grand Admiral | Apex Naval Rank |

---

## 3. System B — Pilot CCG Command Ranks (`spa_pilot_ranks` — 6 Tiers)

Separate from the 12-tier global account/lore ladder, **Pilot CCG cards** use a 6-tier command hierarchy that governs the 5-layer Squad AI Brain, deckbuilding caps, Command Ship eligibility, and evolution rules. Seeded in `backend/migrations/030_spa_pilot_system.sql` and specified in `card_design.md`.

### Current UI Symbols & Visual Themes (`src/components/common/PilotCcgCard.tsx`)
- **Badge Icon (Lucide):**
  - Ranks 1–4 (`isAdmiralTier = false`): `Shield` icon
  - Ranks 5–6 (`isAdmiralTier = true`): `Crown` icon
- **Card Styling (`getPilotRankTheme`):** Color-coded border, gradient background, top 3px accent bar, badge pill, and rarity label.

### Full 6-Tier Pilot CCG Rank Table

| Order | `rank_slug` | Abbr | Badge Icon | Card Theme & Rarity Label | Squad / Battalion / Fleet Cap | Brain Layer Controlled | Command Ship? | Evolvable Into? |
| :---: | :--- | :---: | :---: | :--- | :---: | :--- | :---: | :---: |
| `1` | `ensign` | `ENS` | `Shield` | **Slate** — `D · BASE LOOP` *(Common)* | `5` / ∞ / ∞ *(min 14)* | `base_loop` (combat/harvest/survival) | No | Yes |
| `2` | `lieutenant` | `LT` | `Shield` | **Emerald** — `C · FORMATION` *(Uncommon)* | `1` / `4` / `8` | `formation` (shape & spacing) | No | Yes |
| `3` | `commander` | `CDR` | `Shield` | **Sky Blue** — `B · TARGETING` *(Rare)* | `1` / `4` / `8` | `targeting` (priority & focus-fire) | No | Yes |
| `4` | `captain` | `CAPT` | `Shield` | **Purple** — `A · TACTICAL` *(Epic)* | `1` / `4` / `8` | `tactical` (flank/kite/dive/disengage) | No | Yes |
| `5` | `admiral` | `ADM` | `Crown` | **Amber/Gold + glow** — `S · COMMAND` *(Legendary)* | `1`* / `1`* / `2`* | `macro` (objective + Command Auxiliaries) | **Yes** | Yes |
| `6` | `grand_admiral` | `GADM` | `Crown` | **Rose/Amber gradient + glow** — `SS · APEX` | `1`* / `1`* / `1` | `macro` (+ reserved `fleet_perk`) | **Yes** | **NO** *(Pack/Special only)* |

*\*Shared Admiral Slot (`is_admiral_tier = true`): max 1 Admiral-tier card per squad/battalion, max 2 per 40-card fleet (at most 1 Grand Admiral).*  
***Full Chain of Command (5/5):** Active when a squad has 1 living pilot across all 5 `chain_tier_group` values (`ensign`, `lieutenant`, `commander`, `captain`, `admiral` — where `admiral` is satisfied by either `admiral` or `grand_admiral`).*

---

## 4. Current Gaps & Design Targets for Browser Session

Use this handoff in Browser Gemini to design or specify:
1. **Custom Insignia / Symbol Set (12 Global Ranks):**
   - Create a cohesive visual progression from `ENS` (1) → `GADM` (12) (e.g., naval sleeve stripes/bars, chevrons, diamonds, stars, and wreaths/laurels) readable at small UI sizes (`14px–24px` in tables/headers and `48px–96px` on profiles/cards).
   - Keep visual distinction clear between Junior (`1–3`), Senior (`4–6`), Flag (`7–10`), and Apex (`11–12`) brackets.
2. **Optional Alignment Between Global Ranks & CCG Tiers:**
   - Decide whether the 6 CCG pilot ranks reuse a subset of the global insignia motifs (e.g., `ENS`, `LT`, `CDR`, `CAPT`, `ADM`, `GADM`) while preserving the `D` → `SS` color coding (`Slate` → `Emerald` → `Sky` → `Purple` → `Amber` → `Rose/Prismatic`).
3. **Data-Driven Storage Plan:**
   - Decide whether insignia keys/colors should be added as columns on `lore_naval_ranks` (e.g., `symbol_key TEXT`, `tier_color TEXT`) via a new idempotent migration so admins can configure ranks without hardcoding in React.
4. **Player-Facing Surface Placement:**
   - Currently global player ranks are shown in `AccountsAdminDashboard.tsx`. Define where players should see their own/others' global rank badges (e.g., Lobby header, Profile modal, Pre-match ready panel, Post-match summary—keeping live 60Hz combat enemy ships free of rank tells).

---

## 5. File Reference Checklist (Optional Uploads for Browser Gemini)

Upload only what is needed for your next task:
- `GEMINI.md` — Project architectural rules & workflow constraints
- `rank.md` — This handoff document
- `card_design.md` — Full Pilot CCG design spec
- `backend/migrations/002_spa_seed_merged.sql` — 12-tier `lore_naval_ranks` seed (lines 126–137)
- `backend/migrations/017_admin_account_management.sql` — `players.rank_id` FK
- `backend/migrations/030_spa_pilot_system.sql` — 6-tier `spa_pilot_ranks` schema & seed (lines 695–706)
- `backend/internal/db/lore_ai_db.go` — Go DB loader & CRUD for `lore_naval_ranks`
- `backend/internal/models/lore_ai.go` — `LoreNavalRank` Go struct
- `src/components/common/PilotCcgCard.tsx` — Current CCG rank badges & visual themes
- `src/components/admin/AccountsAdminDashboard.tsx` — Current global player rank `<Badge>` rendering
- `src/components/admin/SpacePiratesArenaLoreHierarchyPanel.tsx` — Admin CRUD UI for `lore_naval_ranks`
