# CLI Handoff: ArenaSeatRosterCard (Minimal Seat Strip & Soldier Select Modal)

## Target File
- **New Component:** `src/components/spacePiratesArena/ArenaSeatRosterCard.tsx`
- **Source Logic to Extract From:** `src/components/spacePiratesArena/ArenaLobbyView.tsx` (`getCharacterPortraitUrl`, `matchCharacterForCommander`, `RosterCharacterOption`, roster filtering, and seat assignment handlers)

## Goal
Decouple seat management and soldier selection from `ArenaLobbyView.tsx` into a compact, fixed-geometry seat card that mirrors `ArenaDockingCard`'s visual language. Use only existing `shadcn/ui` primitives (`Dialog`, `ScrollArea`, `Tooltip`, `Badge`, `Button`), `lucide-react` (`Plus`, `Star`, `X`), and Tailwind v4 utilities. Do **not** touch room browser or room-creation UI.

---

## 1. Fixed-Geometry Seat Strip
- Render one slot per map-available seat (`mapSeats`, filtered by `seat.anchorAvailable`).
- Layout: Horizontal grid (`grid-cols-4 gap-2`, or matched cleanly to `mapSeats.length` up to 4 columns) where **every empty and filled seat shares the exact same locked dimensions** (`w-full aspect-[4/5]` or fixed `h-24`, `relative overflow-hidden`).
- Use `ARENA_SEAT_COLORS[seat.seatIndex]` for the filled seat border accent so each seat's faction color is immediately readable without text clutter.

### Empty Seat State (`SeatKind.Closed` or unassigned empty slot)
- Render a clean dashed box with **no words or labels**—only a centered `+` (`Plus`) icon that highlights cyan on hover.
- Clicking an editable empty seat opens the Soldier Select `<Dialog>` targeted at that `seatIndex`.

### Filled Seat State (Portrait-Only + Hover Controls)
- **Portrait Body:** Fill the box with the assigned soldier's portrait (`w-full h-full object-cover object-top`), with a centered 2-character uppercase monogram fallback if `portraitUrl` is empty. Clicking the portrait opens the Soldier Select `<Dialog>` to swap the soldier.
- **Hover Telemetry (`<Tooltip>`):** Attach the full soldier telemetry tooltip to every filled seat (Rank & Name, Callsign, Navy/Nation/Planet subtitle, Bio, Squad count, Harvester range, and Opening Doctrine).
- **Host / AI Toggle (`Star`, Top-Right Corner — `group/seat`):**
  - **Host Seat (`isMe`):** Always visible at rest as a solid amber `Star` (`bg-amber-400 text-slate-950`) with tooltip `"Host (You)"`.
  - **AI Bot Seat:** Hidden at rest (`opacity-0`), revealing on hover or keyboard focus (`group-hover/seat:opacity-100 focus-visible:opacity-100`). Tooltip: `"Switch Host to this Soldier"`.
  - **Click Behavior (Host Switch):** Clicking an inactive `Star` transfers Host control to that seat (preserving its assigned soldier) and switches the previous Host seat to an AI Bot **only if** the previous Host seat's soldier has an AI Commander profile (`commanderId > 0`). If the previous Host seat held a narrative-only character (`commanderId === 0`), clear that old seat back to empty (`SeatKind.Closed`).
- **Clear Seat (`X`, Top-Left Corner):**
  - Hidden at rest (`opacity-0`), revealing on hover or keyboard focus (`group-hover/seat:opacity-100 focus-visible:opacity-100`) with a rose hover highlight.
  - Clicking clears the seat back to empty (`onLeaveSeat()` if it is the Host's own seat, or `onConfigureSeat(seatIndex, SeatKind.Closed, undefined, '', 0, 0)` for AI seats).
- Call `e.stopPropagation()` on both corner buttons and preserve accessible `aria-label`s.

---

## 2. Soldier Select Modal (`<Dialog>`)
- Controlled by `pickerSeatIndex: number | null`.
- **Bot Restriction Rule (AI Commander Required):**
  - When targeting a **Bot / AI seat** (any seat that is not the Host's human seat), **only allow Soldiers with an AI Commander profile (`commanderId > 0`)**. Filter out narrative-only cast members (`commanderId === 0`) so new commanders automatically appear as they are added in Admin → Canon Lore & AI.
  - When targeting the **Host's seat**, allow both AI Commanders and narrative-only characters.
- **Modal Layout:**
  - Compact header showing which seat is being assigned (with its `ARENA_SEAT_COLORS` badge) and a `Done` / close button.
  - `<ScrollArea className="max-h-[58vh]">` containing a 4–5 column grid of portrait tiles (`aspect-[4/5]`), each showing the portrait, bottom short-name plate, claimed-seat corner chips, and the full telemetry `<Tooltip>` on hover.
  - Clicking a soldier assigns them via `onConfigureSeat(...)` (using `SeatKind.Human` for the Host's seat or `SeatKind.AI` for Bot seats) and closes the modal.

---

## 3. Props Interface
```ts
export interface ArenaSeatRosterCardProps {
  playerId: number;
  loreAI: LoreAISnapshot | null;
  mapSeats: SPASeatSnapshot[];
  mySeat: SPASeatSnapshot | null;
  isHost: boolean;
  canManageSeats: boolean;
  onJoinSeat: (seatIndex: number) => void;
  onLeaveSeat: () => void;
  onConfigureSeat: (
    seatIndex: number,
    kind: SeatKind,
    difficulty?: AIDifficulty,
    presetKey?: string,
    aiCommanderId?: number,
    characterId?: number
  ) => void;
}
