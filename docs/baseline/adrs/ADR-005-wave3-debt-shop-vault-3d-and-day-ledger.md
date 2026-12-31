# ADR-005: Wave 3 — Controlled Debt, Grand Pavilion Shop & Inventory, Stealth Vault Realm Scaling, 3D Cultivator & Day-by-Day Ledgers

- **Status:** Accepted
- **Date:** 2026-12-31
- **Migrations:** `0006_debt_icebreaker_grace_day.sql` through `0014_vault_realm_scaling_and_ledger.sql`
- **Plans:**
  - `docs/changes/wave3-ux-shop-3d-inner-demon-seals/master-plan.md`
  - `docs/changes/shop-inventory-and-hud-buffs/plan.md`
  - `docs/changes/vault-realm-scaling-and-day-ledger/plan.md`

## Context
Following Wave 2 (Inner World) and ADR-004 (Master-Detail Settings), daily usage revealed five high-impact gaps:
1. Rigid zero-stone floors caused relapse loops during low-energy days, while starting the first daily session had high friction.
2. Fixed-value shop items lost relevance as realm gaps grew, purchased consumables were consumed immediately without a personal inventory, and active buffs were invisible inside the Toggl Track HUD.
3. Tracking bad-habit abstinence required strong privacy (hidden entry, zero public ledger leaks), realm-relative Qi scaling (so rewards stay meaningful across ranks 1..39), and calibrated multi-seal economics.
4. Both the Public Ledger (`السجل`) and Private Vault History needed day-by-day grouping, multi-axis filtering, breakthrough impact explanations, and readable Arabic breakdowns.
5. The 2D/canvas cultivator stage needed a lore-faithful 39-realm Three.js 3D upgrade strictly observing `مطموس الوجه` (zero facial features), unobstructed fullscreen breakthroughs, and non-blocking Sect Mission claiming.

## Decisions
1. **Controlled Debt Mode, Ice-Breaker Bonus & Weekly Grace Day Pass (`0006`):**
   - Added bounded Spirit Stone borrowing (`debt_max_balance`, `debt_daily_limit`), daily first-session Ice-Breaker Bonus, Debt Warmup Ticket, and Weekly Grace Day Pass (`grace_day_activations`, `grace_passes_available`) inside SQL RPCs without weakening ledger conservation.
2. **6-Counter Ledger, Grand Pavilion Shop, Personal Inventory & Live HUD Buffs (`0007`, `0011`, `0012`, `0013`):**
   - Extended `ledger_entries` + `trg_sync_account_balances` to conserve all 6 progression counters (`qi`, `spirit_stones`, `chapter_credits`, `world_essence`, `sect_contribution`, plus bounded debt).
   - Shipped 38 built-in shop items with plain-Arabic descriptions, realm-scaled effects, Effect Composer (create/edit custom effects), and non-pack soft-archive/restore (`rpc_shop_edit`).
   - Introduced Personal Inventory (`internal.shop_inventory`, `rpc_shop_buy_v2`, `rpc_shop_use`) with default buy-to-store + 1-tap immediate use, shared `internal.shop_active_effects` projection powering `ActiveBuffsBar`, `LiveSeclusionCard`, `ShopInventoryView`, and Toggl Chrome Extension HUD `v1.6.0` (inline armed/active buff pill, exact Qi breakdown tooltip, rest countdown timer, adaptive deletion/edit refresh).
   - Removed the shared weekly shop Qi cap (`0013`) while preserving per-item limits, cooldowns, contribution gates, inventory stack caps, and the Rank 39 apex guard.
3. **Stealth «أختام الشياطين الداخلية» Vault & Realm-Percentage Scaling (`0008`, `0009`, `0010`, `0014`):**
   - Isolated all sensitive abstinence data into 15 RLS-locked `internal.inner_demon_*` tables accessed strictly through 6 `rpc_vault_*` endpoints and volatile RAM-only `X-Vault-Lease` tokens (`Cache-Control: no-store`), unlocked via 7-tap `RankBadge` or `Ctrl+Alt+H`/`Alt+Shift+H`.
   - Public ledger entries emit only masked `source = 'inner_balance'` (`توازن داخلي`) rows; `assertPublicZeroLeak` blocks any accidental metadata leak across public APIs.
   - Upgraded Vault Qi to basis points (`bp`, `100 bp = 1%` of `realm_gap`) and World Essence to `(30 + iw_levels) / 30` via shared SQL helpers `internal.inner_demon_compute_payout` & strictly monotonic `internal.inner_demon_scaling_at` (clamping Rank 39 apex to Rank 38's gap), mirrored in TS with exact half-away-from-zero `roundDivBigInt` parity (`src/domain/vault/curve.ts`, `penalty.ts`).
   - Treated `qi_unit` and `essence_scaled` mode switches as loosening under the 24h Covenant Lock (`inner_demon_looser` / `inner_demon_tighten`), stored historical `pricing_json` on every bucket, and verified lossless Backup v2 (`archive-v2.bin` AES-256-GCM) restore via `internal.inner_demon_verify_import`.
4. **Day-by-Day Rich Filterable Ledgers (`0014`):**
   - Upgraded Public `السجل` (`src/domain/ledger-types.ts`, `ledger-breakdown.ts`, `src/server/services/ledger-enrichment.ts`, `ledger-service.ts`, `src/client/components/ledger/*`) with multi-select sources, direction/resource/project/date/search/breakthrough filters, 1-day lookback for accurate previous-day comparisons, chunked `<= 100`-ID enrichment queries, keyset `(effective_date DESC, id DESC)` SQL pagination, breakthrough banners, and human-readable Arabic breakdowns.
   - Upgraded Private Vault `السجل والتحليلات` (`VaultLedgerFilterBar.tsx`, `VaultDayLedger.tsx`) to support «كل الأختام معاً» or single-seal day-by-day views, separating gross accrued vs pending vs minted/offset payouts with exact historical pricing formula pills.
5. **39-Realm Faceless Three.js 3D Cultivator, Command-Row UX & 180-Day Auth:**
   - Replaced canvas 2D silhouette with a lazy-loaded, lore-faithful 39-realm Three.js 3D Cultivator strictly adhering to `مطموس الوجه` (zero facial features), unobstructed fullscreen breakthrough cinematic, instant `ActionFxOverlay`, Command-Row 6-tab right-anchored navigation, sequential non-blocking Sect Mission Claim Queue, and 180-day `AUTH_REQUIRED=true` session authentication.

## Consequences
- All ADR-001/002/003/004 invariants remain strictly enforced with zero PostgreSQL function overloads and zero `anon`/`authenticated` `EXECUTE` grants.
- Public and Private surfaces maintain a provable zero-leak boundary (`assertPublicZeroLeak`), while Backup v2 preserves both public progression and encrypted Vault history losslessly.
