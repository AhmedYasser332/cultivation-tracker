# ADR-003: Wave 2 Inner World Passives, Exclusive Breakthrough Foundation Gates, and Empirical Economy Calibration

- **Date:** 2026-12-22
- **Status:** Proposed (Wave 2 `design_review`)
- **Track:** `lane3-gamification-wave2-inner-world`
- **Supersedes / Extends:** Extends [ADR-002](ADR-002-wave1-sect-economy-and-30m-curve.md)

## Context
Live production telemetry from Dec 16–22, 2026 (`~840 Qi/day`, `~190 Stones/day`, `5,312 Qi`, Rank `7`) and user design direction established four architectural requirements for Wave 2:
1. `World Essence` needs an engaging, non-exploitable interactive Inner World sink (`العالم`) aligned with `plot.md` (Primary Inner World + 50 Trillion Cellular Worlds, Halal hosting/simulation cosmology, and exclusive Rank 23 Fledgling 8-Color & Rank 33 Immortal Potential 1–9 progression gates).
2. The user wants tangible gameplay rewards as hosted sentient beings grow (`فيض الأحياء`), without breaking the 4-month (`120,000 Qi`) pacing curve or creating currency-conversion arbitrage.
3. Live audit exposed economy distortions (`Meridian Elixir` `3.2×` Qi arbitrage vs `Qi Gathering Pill`, `Daily Focus Tribulation` softer than `Seclusion Leave Talisman`, `SECT_RANKS` capping in 6 weeks, `daily_heavy_project` firing on all 5 user projects).
4. Timestripe `done` goals failed silently due to missing-secret masking and unoptimized API v3 pagination/filtering, while the Toggl Chrome Extension needed native inline header integration and reliable project/stitch detection.

## Decisions
1. **Hard-Capped Logarithmic Living Yield + Pinned Per-Block Bonuses:**
   - Hosting Capacity multipliers from the 6 Inner World landmarks scale hosted sentient beings, which yield logarithmic (`log10(beings)`) passive bonuses strictly bounded by hard SQL and domain caps: `Qi <= +8.0%`, `Stones <= +5.0%`, `World Essence <= +30.0%` (excluded from Pavilion crystal purchases), `Tribulation Relief <= -15.0%`, `Sect Contribution <= +10.0%`, and `Dao Heart Max Bonus <= 25.0%`.
   - Toggl seclusion blocks pin `inner_world_qi_bonus_pct` and `inner_world_stone_bonus_pct` at creation/first-reconcile time (`seclusion_blocks` additive columns, `DEFAULT 0`) so upgrading landmarks never mutates historical blocks retroactively.
   - ADR-002's non-convertibility invariant remains absolute: `World Essence` spends exclusively inward on Inner World landmarks and Foundation Re-Refinement, never into Spirit Stones.
2. **Exclusive Rank 23 & Rank 33 Foundation Gates with Non-Locking Re-Refinement:**
   - `fledgling_color_level (1..8)` is recorded on Rank 22→23 breakthrough (`inner_world_state`) and caps ascent across Ranks 26–32 (`1→25 .. 7→31`, `8 Blood-Red → full horizon`).
   - `immortal_potential_tier (1..9)` is recorded on Rank 32→33 breakthrough (requiring Blood-Red `8`) and caps ascent across Ranks 34–39 (`1–3→33, 4→34 .. 9→39 OPM`).
   - Eligibility is computed deterministically from real verified productivity metrics (Toggl longest block & `>= 2h` count, 7-day Dao Heart average, total landmark levels, patience surplus, clean tribulation streak).
   - `rpc_refine_foundation` provides a high-cost `World Essence` safety valve (`إعادة صقل الأساس`) so accounts can never be permanently bricked. Legacy/restored `NULL` gate states default to unlocked (`8`/`9`).
3. **Empirical Economy Recalibration:**
   - `Meridian Elixir` raised to `75` Stones with a server-enforced **post-bonus `+250 Qi` cap** per block (`LEAST(cap, ROUND(normalQi * 0.25))`, pinned per block via `seclusion_blocks.elixir_qi_cap` inside `internal.reconcile_toggl_blocks`).
   - `Daily Focus Tribulation` defaults calibrated to `50` Stones / `300` Qi / `-15` Dao Heart (with `Seclusion Leave Talisman` at `35` Stones and `Inner Demon Ward` at `20` Stones), restoring clear risk/reward hierarchy while preserving ADR-002 safety floors and enforcing SQL RPCs as the sole passive mutation point (zero TS double-application).
   - `SECT_RANKS` stretched to `10,000` cumulative contribution and `daily_heavy_project` threshold raised to configurable `>= 2.0` weight; all loosening Wave 2 settings levers (pavilion costs, elixir cap, tribulation, heavy weight, foundation gate toggle/thresholds/refine costs) routed through 24h cooling-off.
4. **Timestripe API v3 & Toggl Extension Native Integration:**
   - Timestripe queries `?checked=true&limit=100&sort=-modified_datetime` with SSRF-safe HTTPS `next` cursor normalization, explicit `needs_reconnect` on missing secret, and preserved 7-day Safe Reversal verification (`GET /api/v3/goals/{id}/`).
   - Toggl Chrome Extension docks inline below `Today / WEEK TOTAL`, auto-adapts to Toggl light/dark mode, resolves projects against `hudConfig.toggl_projects`, and enforces `3s` DOM debounce + overlap-safe stitching.

## Consequences
- **Positive:** Gives `World Essence` a deep, lore-faithful interactive progression loop; ties endgame breakthroughs (`Blood-Red`, `OPM`) directly to the user's real stamina goal (`3–4h` seclusion blocks + Dao Heart consistency); closes all audited economy exploits and connector/HUD bugs.
- **Trade-offs / Mitigations:** Adds 2 small singleton/audit tables and 2 additive columns on `seclusion_blocks`, requiring full `rpc_export_backup` / `rpc_restore_backup` parity and careful `DROP FUNCTION IF EXISTS` cleanup for modified RPC signatures in `0005_inner_world_wave2.sql`.
