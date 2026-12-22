# Change Proposal: Gamification Wave 2 — Interactive Inner World, Native Toggl HUD, Timestripe Fix & Economy Calibration

- **Track ID:** `lane3-gamification-wave2-inner-world`
- **Lane:** `lane3` (Architectural Evolution — triggers `data_schema_rls`, `api_contracts`, `cross_cutting_blast`)
- **Branch:** `sfs/lane3/gamification-wave2-inner-world`
- **Capabilities:** `inner-world`, `toggl-hud-extension`, `timestripe-sync`, `economy-balance`
- **ADR:** [ADR-003-wave2-inner-world-gates-and-economy.md](../../baseline/adrs/ADR-003-wave2-inner-world-gates-and-economy.md)
- **Approved Visual Direction:** [w11-grand-synthesis.html](../../../prototypes/inner-world/w11-grand-synthesis.html) (synthesizing `w01` + `w06` + `w07`; production 3D character & animations to be delegated to Codex `gpt-6.3-astra` high via `codex-delegate` during `implement` phase).

## Problem & Goal
Wave 1 shipped the 30-minute seclusion curve, Sect Hall, Daily Focus Tribulation, 10-item Cultivation Pavilion, and MV3 Toggl Chrome Extension, introducing `World Essence` (`جوهر العالم`) as a preparation currency. Live production auditing across 6.3 real days (`Dec 16–22, 2026`, `5,312 Qi`, `~840 Qi/day`, `~190 Stones/day`, `89` unlocked chapters) plus user testing revealed four tightly coupled gaps to resolve in Wave 2:

1. **No Interactive Inner World Sink & Cosmic Progression Visualization:** `World Essence` has no interactive domain yet, and the user's canonical novel cosmology (`plot.md`: Primary Inner World stabilizing at Rank 7 + 50 Trillion Cellular Worlds awakening at Rank 13, Sentient Hosting Capacity → Bounded Living Yield, Cultivator Census Pyramid, Rank 23 Fledgling 8-Color Spectrum Gate, and Rank 33 Immortal Potential 1–9 Gate) is not yet playable.
2. **Toggl Chrome Extension UX Friction & Detection Bugs:** The Wave 1 floating bottom-left dark box feels detached from Toggl Track's UI, failed to resolve `• College Studying` (`1.0x` fallback instead of `2.4x`), and exhibited a phantom `+00:02:45` stitch carryover from a DOM load flicker.
3. **Timestripe `done` Goals Syncing Zero Records:** `src/server/connectors/timestripe.ts` silently returned `status: 'ok'` across 948 runs when no Timestripe secret was saved, and its `/api/v3/goals/` request lacked `?checked=true&limit=100&sort=-modified_datetime` and safe relative/`http` pagination cursor normalization.
4. **Empirical Economy Imbalances:** `Meridian Elixir` (`35` Stones, uncapped `×1.25`) yielded `3.2×` cheaper Qi than `Qi Gathering Pill` on 4h weighted blocks; `Daily Focus Tribulation` (`15` Stones max) was cheaper than `Seclusion Leave Talisman` (`30`) and `Inner Demon Ward` (`20`); `SECT_RANKS` (`6,500` max) peaked in ~6 weeks; and `daily_heavy_project` (`>= 1.5`) auto-triggered on all 5 user-weighted projects.

## Scope & Non-Goals
### In Scope
1. **Interactive Inner World Tab (`العالم` — 6th primary navigation tab):**
   - High-craft 3D sculpted animated meditating cultivator scene (`InnerWorld3DStage.tsx`, built via `codex-delegate` using `gpt-6.3-astra` high during `implement`) evolving visibly at every rank (`1..39`) with pivotal milestone bursts (`7, 13, 14, 17, 19, 20, 22, 23, 33, 39`), Three-Path Equilibrium Triangle (`Qi` / `Body 50T` / `Soul`), Dao Heart weather, and Tribulation storm FX.
   - 6 upgradeable landmarks (`Lv 0..5`) spending `World Essence` via atomic `rpc_upgrade_inner_world_landmark`, increasing Hosting Capacity (`فيض الأحياء`) and bounded direct passives (`<= +8% Qi`, `<= +5% Stones`, `<= +30% World Essence`, `<= -15% Tribulation relief`, `<= +10% Sect Contribution`, `<= +5% Dao Heart bonus cap`).
   - Custom Cultivation Cosmic Units (`ألف` .. `مُطلَق`, each `×1,000`) with toggleable glossary and scientific mode (`10^n`), Scope switcher (`Total` / `Primary` / `50T Cells`), and Cultivator Census Pyramid Table (`تعداد الصاقلين في عوالمك`).
   - Lore-accurate Breakthrough Foundation Gates: **Fledgling 8-Color Spectrum (`1..8`)** unlocked exclusively at Rank 23 (`الناشئ`) and **Immortal Potential (`1..9`)** unlocked exclusively at Rank 33 (`خالد`), driven deterministically by real productivity metrics (longest seclusion block, `>= 2h` sessions, 7-day Dao Heart average, total landmark levels, patience surplus, clean tribulation streak) with a high-cost **Foundation Re-Refinement (`إعادة صقل الأساس`)** safety valve.
   - Database migration `0005_inner_world_wave2.sql` + full `rpc_export_backup` / `rpc_restore_backup` parity.
2. **Native Toggl Track Inline Header HUD (`extensions/toggl-seclusion-hud/`):**
   - Redesign into an inline horizontal bar docked natively beneath Toggl's `Today / WEEK TOTAL` header strip (auto-adapting to Toggl light/dark mode) with compact fallback when viewing non-timer pages.
   - Reliable project pill matching against `hudConfig.toggl_projects` + `3s` DOM hydration debounce and overlap-safe stitch logic eliminating phantom carryover.
   - Expanded `/api/hud/config` exposing daily Tribulation progress (`actualMin / requiredMin`), `meridian_elixir_qi_cap`, and Inner World passive percentages for exact server-parity live estimates.
3. **Timestripe API v3 Done-Goals Fix & Missing-Secret Diagnostics:**
   - Explicit `needs_reconnect` (`TIMESTRIPE_SECRET_MISSING`) when `enabled=true` without a saved secret + visible warning in Settings and Sync Diagnostics.
   - Query `?space_id=<id>&checked=true&limit=100&sort=-modified_datetime` + safe HTTPS `next` cursor normalization while preserving existing 7-day Safe Reversal verification (`GET /api/v3/goals/{id}/`).
4. **Empirical Economy & Logic Calibration:**
   - `Meridian Elixir`: `75` Stones, `×1.25` Qi capped at `+250 Qi` per block (configurable).
   - `Daily Focus Tribulation`: default `50` Stones / `300` Qi / `-15` Dao Heart debuff (preserving non-demotion and `>= 0` stone floors).
   - `Seclusion Leave Talisman`: `35` Stones; `Inner Demon Ward`: `20` Stones.
   - `SECT_RANKS`: ranks 4–6 stretched to `2,400 / 5,500 / 10,000`.
   - `daily_heavy_project`: weight threshold raised to `>= 2.0` (`sect.heavy_project_min_weight`, configurable).
   - Non-destructive live `settings_versions` upgrade preserving user's 53 Mohasba rules, 5 Toggl weights, and Novel Gate prices (`20/95/185`).

### Non-Goals
- No multiplayer, social leaderboards, or external accounts.
- No music or melodic audio (strictly natural non-musical sounds only).
- No conversion of `World Essence` or `Sect Contribution` into `Spirit Stones` or `chapter_credits` (ADR-002 invariant).
- No creation-from-nothing cosmology wording (`plot.md §0` strictly enforced: hosting, simulating laws, natural reproduction only).
- No Toggl Track API polling from the Chrome Extension (`0` Toggl API calls preserved).

## Risks & Edge Cases
1. **Retroactive Mutation of Historical Seclusion Blocks:** Applying Inner World Qi/Stone passives or the `+250 Qi` Meridian Elixir cap retroactively could claw back past blocks. *Mitigation:* Store `inner_world_qi_bonus_pct` and `inner_world_stone_bonus_pct` on `seclusion_blocks` (`DEFAULT 0`), preserve frozen/existing predecessor bonus rates during 7-day reconciliation, and verify zero existing live blocks carry `qi_multiplier > 1.0`.
2. **Account Soft-Lock on Low Fledgling Color / Immortal Potential:** Breaking through early with Color 1–7 or Potential 1–8 limits higher ranks (`26..39`). *Mitigation:* Display an explicit live preview of current eligible tier + exact missing requirements before confirming breakthrough, AND provide `rpc_refine_foundation` (`إعادة صقل الأساس`) so the user can always raise their tier later once requirements are met + paying `World Essence`. Treat `NULL` gate columns on legacy backups as unlocked (`8` / `9`).
3. **Runaway Compounding Passives Breaking 4-Month Pacing:** Unbounded population rewards could inflate Qi/Stones exponentially. *Mitigation:* Logarithmic `log10(beings)` curve + hard domain and SQL clamps (`Qi <= +8%`, `Stones <= +5%`, `Essence <= +30%`, `Tribulation Relief <= -15%`, `Sect <= +10%`, `Dao Heart Cap <= +25%` total).
4. **3D Canvas Performance / WebGL Unavailable on Mobile (`360px`):** Heavy shaders could drop FPS or fail on low-end GPUs. *Mitigation:* Progressive enhancement with clean SVG/2D fallback when WebGL is unavailable or `prefers-reduced-motion: reduce` is active, capped `devicePixelRatio <= 2`, and zero horizontal overflow at `360px`.
5. **Toggl Track SPA DOM Drift:** Toggl updates class names frequently. *Mitigation:* Anchor insertion via semantic landmarks (`WEEK TOTAL` / `Today` / `header`) + MutationObserver re-mount guard + graceful compact top-bar fallback if the subheader is absent on non-Timer views.
6. **Timestripe Unchecked Reversals Under `?checked=true`:** Filtering the list endpoint to `checked=true` means unchecked goals vanish from the list. *Mitigation:* Existing Safe Reversal loop (`src/server/connectors/timestripe.ts:192-223`) explicitly queries `GET /api/v3/goals/{id}/` for credited goals within 7 days absent from `remoteIds` and reverses only on confirmed `404` or `checked === false`.
7. **Backup/Restore Schema Drift:** New tables (`inner_world_state`, `inner_world_upgrades`) and columns (`seclusion_blocks.inner_world_*`) must round-trip cleanly without breaking v1/Wave-1 backups. *Mitigation:* Export new tables in `rpc_export_backup`, keep them optional in `BackupDocumentSchema`, and default missing columns to `0` / default JSON in `rpc_restore_backup`.

## Decisions & User Input
All decisions were explicitly confirmed with the user during interactive Wave 2 consultation (`2026-12-22`):
1. **Inner World Rewards:** Approved bounded real passive rewards driven by **Hosting Capacity → Living Beings (`فيض الأحياء`)** + direct landmark passives (hard-capped to prevent exploits).
2. **Navigation Placement:** Approved **dedicated 6th tab (`العالم`)**.
3. **Visual Direction & 3D Character:** User explored 10 distinct prototypes (`w01`–`w10`) and selected **`w11` Grand Synthesis** (`w01` meditating character + `w06` 3-path triangle & stats + `w07` Fledgling spectral tails), requesting an elevated **3D animated meditating character** delegated via **`codex-delegate` (`gpt-6.3-astra`, effort `high`)** during `implement`.
4. **Custom Cosmic Units:** Approved Cultivation Cosmic Units (`ألف .. مُطلَق`) replacing hard-to-read `10^21` / quintillion notation (with optional scientific toggle + unit glossary).
5. **Exclusive Breakthrough Gates & Foundation Formula:** Confirmed Fledgling 8-Color Spectrum exclusively at Rank 23 (`الناشئ`) and Immortal Potential 1–9 exclusively at Rank 33 (`خالد`), computed transparently from real productivity metrics (longest Toggl seclusion block, `>= 2h` sessions, 7-day Dao Heart average, total landmark levels, patience surplus, clean tribulation streak) + configurable thresholds + `إعادة صقل الأساس` safety valve.
6. **Economy Calibrations:** Approved all live-audit economy adjustments (`Meridian Elixir` `75` / `+250 Qi` cap, Tribulation `50/300/-15`, `Leave Talisman` `35`, `SECT_RANKS` to `10,000`, `daily_heavy_project` `>= 2.0`).
7. **Review Model Override:** User explicitly requested **`adaptive helium high`** for Wave 2 design reviews (and approved authoring Wave 2 Specs before unlocking `implement` for `codex-delegate`).
