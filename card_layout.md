# Space Pirates Arena — Pilot CCG Card Redesign & Rank SVG CLI Handoff

## 1. Objective
Refactor `src/components/common/PilotCcgCard.tsx` to implement the finalized tactical bulkhead Pilot CCG card layout and introduce the global **Rank Symbol SVG system**, replacing the current Lucide `Shield`/`Crown` placeholders and redundant text rank slugs (`ENS`, `LT`, `CDR`, `CAPT`, `ADM`, `GADM`, `S · MACRO`).

---

## 2. Non-Negotiable Architecture Rules
- **Zero Hardcoding / DB-Driven Config:** All rank symbols, faction accents, pilot metadata, doctrines, skills, and perks must resolve from PostgreSQL (`spa_pilot_ranks`, `lore_naval_ranks`, `spa_pilots`, `spa_catalog_*`) via `db.SPCache`. Do not hardcode pilot kits or rank definitions in React.
- **Idempotent Migrations Only:** Any schema additions (e.g., `symbol_key`) must live in a new numbered SQL file under `backend/migrations/` using `IF NOT EXISTS` and `ON CONFLICT DO NOTHING`.
- **Chassis vs. Brain Split:** Pilot cards must **NEVER** display ship hull stats (HP, Shields, Speed, Weapons, or Fleet Cap). Cards display AI behavior, active skills, passive perks/auras, preferred hull affinity, squad placement, and Admiral auxiliary capacity only.
- **Zero In-Match Visual Rank Tells:** Card frames, rank SVGs, and rarity borders render strictly in **Barracks / Collection / Pack / Evolution / Lobby / Profile / Admin UI** — never on enemy ships during live 60Hz WebGL2 combat.
- **Protect 60Hz Performance & UI Boundaries:** Do not modify WebGL2 render pipelines, FlatBuffers decoding, or Zustand telemetry subscriptions. Keep `z-index` clean so Base UI Portals (`Tooltip`, `Dialog`, `Select`, `Popover`) render above `<canvas>`.
- **Low-Motion Aesthetic:** Tactical bulkhead metal framing + dark smoked glass + crisp energy trim; avoid heavy blur loops or distracting animations.

---

## 3. Card Layout & Visual Geometry (`2:3` Aspect Ratio)

The card uses a full-bleed `2:3` vertical tactical bulkhead frame split into **4 distinct zones**:

### Zone A — Outer Bulkhead Frame & Dual-Channel Color Coding
- **Primary Metallic Frame (Rank Rarity):** Chamfered industrial sci-fi metal border with bolted corner brackets, colored by `spa_pilot_ranks` tier:
  - `ensign` (D · Common): Slate (`#94a3b8`)
  - `lieutenant` (C · Uncommon): Emerald (`#10b981`)
  - `commander` (B · Rare): Sky Blue (`#38bdf8`)
  - `captain` (A · Epic): Purple (`#a855f7`)
  - `admiral` (S · Legendary): Amber/Gold (`#f59e0b`) + subtle glow
  - `grand_admiral` (SS · Apex): Rose/Prismatic Gold gradient (`#f43f5e` -> `#fbbf24`) + glow
- **Side Rail Energy Trim (Faction Accent):** Thin recessed glowing conduit lines along the left and right outer rails tinted to `faction_slug`:
  - `iun`: `#38bdf8`
  - `voss_syndicates`: `#f97316`
  - `cloud_leagues`: `#a855f7`
  - `vesper_monarchy`: `#fbbf24`
  - `independent`: `#94a3b8`

### Zone B — Sweeping Top Header & Dual Medallions
1. **Top-Left Faction Medallion (`faction_slug`):**
   - Circular riveted metallic bezel overlapping the top-left corner of the frame.
   - Displays the faction insignia crest over a dark radial backdrop tinted with the faction accent color.
2. **Curved Center Nameplate (`name`, `callsign`):**
   - Sweeps horizontally out from behind the top-left medallion and curves smoothly upward on the right edge (SVG/CSS `clip-path` bulkhead plate).
   - **Line 1:** Pilot `name` in bold uppercase metallic/rarity-tinted display typography.
   - **Line 2:** Pilot `callsign` directly beneath in smaller tracked uppercase.
   - **No Rank Text:** Do **NOT** render `rank_slug`, `rank_abbr`, or `tier · brain_layer` text labels in the header.
3. **Top-Right Rank Symbol Medallion (`rank_slug` -> `symbol_key`):**
   - Circular riveted metallic medallion tucked cleanly into the upward sweep on the right side of the header bar.
   - Renders the standalone **Global Rank SVG** (`symbol_key`), tinted to the rank's metallic rarity palette.
   - Optional hover `Tooltip` (via Base UI Portal) may display full rank title and brain layer (`e.g., Admiral · Macro Layer`) without cluttering the card face.

### Zone C — Full-Bleed Portrait Stage (`portrait_asset_key`)
- Fills the entire central viewport and extends uninterrupted down the **lower-left quadrant** beside the offset info panel.
- Renders `portrait_asset_key` centered and prominent over a dark, low-contrast deep-space / starship bridge backdrop so both humanoid and non-humanoid (Aethelgard) sprites read with crisp edge separation.

### Zone D — Offset Bottom-Right Smoked-Glass Tactical Panel
- Anchored to the **bottom-right quadrant** (approx. 68–72% card width, leaving the lower-left portrait art visible).
- Chamfered top-left corner, rarity-colored metallic trim border, high-contrast dark smoked-glass background (`rgba(10, 14, 22, 0.88)` with subtle hairline inner border).
- **Compact Structured Readout (4–5 crisp lines, zero overflow):**
  1. **Header Strip (Metadata):**
     - Format: `<PREFERRED_HULL> · <FORMATION_PLACEMENT>` (e.g., `ASSAULT GUNSHIP · FLANK LEFT` or `UNIVERSAL · CENTER`).
     - If `is_admiral_tier` and `command_ship_aux_cap > 0`: append `· AUX <cap>× <AUX_HULL>` (e.g., `COMMAND SHIP · ANCHOR · AUX 4× VIPER`).
  2. **Doctrine Line (`spa_catalog_doctrines`):**
     - `DOCTRINE:` Primary doctrine name (e.g., `Flagship Spearhead`, `Pincer Flank`).
  3. **Active Skill Line(s) (`spa_catalog_skills`):**
     - `SKILL:` Skill name + compact cooldown badge (e.g., `Deploy Auxiliary (20s CD)`).
  4. **Passive / Aura / Chain Perks (`spa_catalog_perks`):**
     - Tagged inline prefixes by `perk_category`:
       - `class_affinity` -> `[AFFINITY]`
       - `personal_passive` -> `[PASSIVE]`
       - `squad_aura` -> `[SQUAD AURA]`
       - `chain_of_command` -> `[5/5 CHAIN]`
       - `fleet_perk` -> `[FLEET]`
     - Concise stat summary (e.g., `[AFFINITY] +15% Aux HP`, `[5/5 CHAIN] +10% Fire Rate`).
- *Note:* Owned count (`xN`), `bio`, full numeric doctrine tuning floats, and linear evolution path (`ENS -> LT -> CDR -> CAPT -> ADM`) remain on card inspection/hover modals or card-back flip views so the card face stays clean and legible at grid scale.

---

## 4. Global Rank Symbol SVG Specification

Create clean, scalable, high-contrast metallic-friendly SVG icons in `public/assets/ranks/` (or `src/assets/ranks/` imported via a single `RankSymbolIcon` component). Each SVG must use a `viewBox="0 0 64 64"`, clean geometric paths, and remain instantly legible at both `16px` (tables/badges) and `48px+` (card medallion).

### Pilot CCG Rank Symbol Set (`spa_pilot_ranks`)

| `rank_order` | `rank_slug` | `symbol_key` | Visual Geometry Spec | Default Metallic Palette |
| :---: | :--- | :--- | :--- | :--- |
| `1` | `ensign` | `rank_bar_v1` | **1 vertical bar** — single bold centered vertical beveled bar | Brushed Slate (`#cbd5e1` / `#64748b`) |
| `2` | `lieutenant` | `rank_bar_v2` | **2 vertical bars** — two parallel vertical beveled bars with crisp gap | Emerald Steel (`#34d399` / `#059669`) |
| `3` | `commander` | `rank_bar_h2` | **2 horizontal bars** — two stacked horizontal beveled bars | Sky Steel (`#38bdf8` / `#0284c7`) |
| `4` | `captain` | `rank_bar_h3` | **3 horizontal bars** — three stacked horizontal beveled bars | Royal Amethyst (`#c084fc` / `#7e22ce`) |
| `5` | `admiral` | `rank_star_5` | **5-pointed star** — bold faceted 5-pointed naval star | Forged Gold (`#fcd34d` / `#b45309`) |
| `6` | `grand_admiral` | `rank_star_5_ornate` | **Ornamented 5-pointed star** — 5-pointed star framed inside an intricate geometric metallic wreath/halo | Prismatic Rose-Gold (`#fb7185` / `#fbbf24`) |

- **SVG Implementation Guideline:** Support `currentColor` or CSS variable accents (`--rank-fill-light`, `--rank-fill-dark`, `--rank-stroke`) so the same SVG files can render in faction/rarity metallic gradients on CCG cards and flat monochrome/tinted variants in compact admin or lobby tables.

---

## 5. Backend & Database Changes (Idempotent)

1. **Migration (`backend/migrations/031_rank_symbol_keys.sql`):**
   - `ALTER TABLE spa_pilot_ranks ADD COLUMN IF NOT EXISTS symbol_key TEXT NOT NULL DEFAULT '';`
   - `ALTER TABLE lore_naval_ranks ADD COLUMN IF NOT EXISTS symbol_key TEXT NOT NULL DEFAULT '';`
   - Backfill the 6 `spa_pilot_ranks` rows with the `symbol_key` values from Section 4 (`UPDATE ... WHERE symbol_key = ''`).
   - Optionally backfill matching `lore_naval_ranks` rows (`ENS`, `LT`, `CDR`, `CAPT`, `ADM`, `GADM`) while leaving intermediate global ranks ready for future extension.
2. **Go Models & Cache (`backend/internal/models/`, `backend/internal/db/`):**
   - Add `SymbolKey string` (`json:"symbolKey"`) to the pilot rank and `LoreNavalRank` structs.
   - Include `symbol_key` in `SELECT` / `INSERT` / `UPDATE` queries and `db.SPCache` hydration.

---

## 6. Frontend Implementation Plan

1. **Create `src/components/common/RankSymbolIcon.tsx`:**
   - Resolves `symbolKey` from DB rank config to the corresponding SVG in `public/assets/ranks/` (with safe fallback if a custom admin rank has no `symbol_key` yet).
   - Supports `size` (`sm` 16px, `md` 24px, `lg` 44px) and `variant` (`medallion` vs `inline`).
2. **Refactor `src/components/common/PilotCcgCard.tsx`:**
   - Replace the existing flat header + Lucide `Shield`/`Crown` badge + text rank pill with the 4-zone tactical bulkhead layout from Section 3.
   - Drive outer rail trim from `faction_slug` and frame/panel trim from `rank_slug`.
   - Ensure graceful text truncation/wrapping inside the bottom-right smoked-glass panel at both compact Barracks grid sizes and full Inspection modal sizes.
   - Verify no ship hull stats (`HP`, `Shields`, `Speed`, `Fleet Cap`) appear anywhere on the card.
3. **Optional Follow-On (Admin/Lobby):**
   - Expose `symbol_key` in `src/components/admin/SpacePiratesArenaLoreHierarchyPanel.tsx` and render `RankSymbolIcon` alongside rank badges in `AccountsAdminDashboard.tsx`.

---

## 7. Verification Checklist
- [ ] New migration runs cleanly on both fresh and existing `spacetactics` databases (idempotent).
- [ ] All 6 `spa_pilot_ranks` render their exact SVG (`1 vertical`, `2 vertical`, `2 horizontal`, `3 horizontal`, `5-star`, `ornate 5-star`) inside the top-right medallion with zero redundant rank text.
- [ ] Top-left faction medallion and side-rail energy lines accurately reflect all 5 `faction_slug` palettes.
- [ ] Portrait remains unobstructed down the lower-left; bottom-right smoked-glass panel stays legible across grid and modal scales.
- [ ] Zero changes to WebGL2 render loop, FlatBuffers telemetry, or in-match enemy ship rendering.
