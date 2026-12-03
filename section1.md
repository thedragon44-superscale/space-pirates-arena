Strict scope reminder: Focus ONLY on Section 1 (Viewport & Geometry). Do not touch or plan Section 2 until Section 1 is completely implemented, tested, and approved by me.

Here are my answers for Section 1:

1. **World Dimensions & Migration:** **Option A (`3200 x 1800`)** so ship/object proportions, speeds, and weapon ranges stay the same as original SPA. **Yes**, include the idempotent migration to update existing arena maps and `spa_rulesets` and proportionally rescale `map_env_placements`.
2. **Full-Screen Scaling:** **Option A (modified for top bar)** — remove `bottomInsetPx` and `padding: 0`, and reserve space **only** for the compact top bar (seat cards, SFX, and menu controls). The canvas should fill 100% of the remaining window below the top bar with uniform scaling (preserving original ship/object aspect ratios) and full-bleed starfield backdrop (no black gutters).
3. **Perimeter Border & Grid:** **Option B** — remove the perimeter border completely (edge-to-edge open space + faint tactical grid, no visible boundary box).

Please confirm items 4 and 5 if you still need my input on them, then present the implementation plan for **Section 1 only** before editing any files.
