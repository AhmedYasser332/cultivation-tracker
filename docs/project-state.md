# Project State Index — Cultivation Tracker

> **Managed by Start-From-Scratch Plugin.** Authoritative approvals, hashes, and policies are stored outside the workspace to prevent drift.

- **Lifecycle Mode:** `post_mvp` (Baseline: `active` v1.0.0)
- **Classification:** Rigor `focused` | Governance `balanced` | Risk Overlays: external_dependencies, concurrency_inventory
- **Active Track:** `none`
- **Last Action:** Archived completed track "Inner World 3D Living Animations, Breakthrough Cinematic, Mohasba-Style Settings UX, Foundation Guide & Quick Sync" (lane3-inner-world-ux-settings-3d-sync).

## Active Tracks
- None (ready to launch a new Post-MVP lane).

## Shipped & Archived Tracks
- `mvp` (shipped) — MVP Build (0 -> Launch)
- `lane2-fix-settings-client-put-method` (archived) — Fix client PUT method for /api/settings -> `docs/changes/archive/2026-12-16-fix-settings-client-put-method`
- `lane3-fix-rpc-safeupdate-where` (archived) — Fix pg_safeupdate WHERE clause in Postgres RPCs -> `docs/changes/archive/2026-12-16-fix-rpc-safeupdate-where`
- `lane2-mohasba-deeds-ui-and-seclusion-clarity` (archived) — Fix Mohasba deed titles, period-grouped rules UI & Seclusion curve clarity -> `docs/changes/archive/2026-12-16-mohasba-deeds-ui-and-seclusion-clarity`
- `lane2-ledger-toggl-duration-and-project` (archived) — Show HH:MM:SS duration and Toggl project name in Ledger -> `docs/changes/archive/2026-12-16-ledger-toggl-duration-and-project`
- `lane3-gamification-wave1-sect-hall` (archived) — Gamification Wave 1: 30m Seclusion Curve, Live Card, Sect Hall, Chronicle & Heatmap -> `docs/changes/archive/2026-12-22-gamification-wave1-sect-hall`
- `lane3-gamification-wave2-inner-world` (archived) — Gamification Wave 2: Interactive Inner World, Native Toggl HUD, Timestripe Fix & Economy Calibration -> `docs/changes/archive/2026-12-22-gamification-wave2-inner-world`
- `lane3-inner-world-ux-settings-3d-sync` (archived) — Inner World 3D Living Animations, Breakthrough Cinematic, Mohasba-Style Settings UX, Foundation Guide & Quick Sync -> `docs/changes/archive/2026-12-29-inner-world-ux-settings-3d-sync`

## Live Post-MVP Releases (Wave 3 — Deployed on `cult.medolingo.me`)
- **Master Architecture Plan:** `docs/changes/wave3-ux-shop-3d-inner-demon-seals/master-plan.md`
- **Shop Inventory & Active Buffs HUD Plan:** `docs/changes/shop-inventory-and-hud-buffs/plan.md`
- **Migrations Applied (`0001`–`0013`):** `0007_ledger_and_shop_foundation.sql` (6-counter ledger conservation, Grand Pavilion 38 built-in items + Effect Composer + Covenant lock), `0008_inner_demon_seals.sql` (15 RLS-locked `internal.inner_demon_*` tables, 6 `rpc_vault_*` endpoints, Day-60 exponential abstinence curve, crisis resistance & Dao Heart wound/redemption), `0009_backup_v2_and_grants.sql` (Backup v2 + lossless v1 restore + zero-overload/RLS/ACL assertions), `0010_wave3_vault_polish.sql` (preserve 24h pending covenant on title/reasons/savings edits + immediate tightening split via `internal.inner_demon_tighten`, lock-free `rpc_vault_read` for `touch`/`month`/`history` + subtransaction rollback on `preview`, and bucket-excluded/direct-day `internal.inner_demon_history`), `0011_shop_descriptions.sql` (plain-Arabic descriptions for all 38 factory shop items), `0012_shop_inventory_and_active_buffs.sql` (Personal Shop Inventory `internal.shop_inventory`, `rpc_shop_buy_v2` / `rpc_shop_use` with zero-DROP backward-compatible wrappers, `internal.shop_active_effects` shared projection, cross-week direct-Qi cap accounting, soft-archive/restore for non-pack shop items, and Backup v2 inventory export/restore; `0012_part2_sql_editor.sql` packages the 3 `DELETE`-containing functions for one-click Supabase SQL Editor execution), `0013_remove_weekly_shop_qi_cap.sql` (removes shared `WEEKLY_QI_LIMIT` enforcement from `internal.shop_eval_effects` and `internal.shop_quote` while keeping per-item limits, cooldowns, contribution gates, inventory stack caps, and rank-39 guard intact).
- **Shipped Surfaces:** Command-Row 6-tab UX (`المحراب`, `العالم`, `الطائفة`, `المتجر`, `السجل`, `الإعدادات`), sequential non-blocking Sect Mission Claim Queue, lazy-loaded 39-realm faceless (`مطموس الوجه`) Three.js 3D Cultivator with unobstructed fullscreen breakthrough cinematic and instant `ActionFxOverlay`, Grand Pavilion Shop + Personal Inventory (`المخزن والتأثيرات`, default buy-to-store + 1-tap immediate use, Effect Composer with smooth numeric editing & non-pack soft-archive/restore, Aura Wardrobe), live Active Buffs visibility (`ActiveBuffsBar`, `LiveSeclusionCard`, `ShopInventoryView`), Stealth «أختام الشياطين الداخلية» Vault (7-tap `RankBadge` + `Ctrl+Alt+H`/`Alt+Shift+H`, volatile `X-Vault-Lease`, AES-256-GCM paired archive `archive-v2.bin`), and Chrome Extension HUD `v1.6.0` (inline active/armed buff pill, exact Qi breakdown tooltip, race-free session pinning with early-consumption reconciliation, and fast alt-tab sync).
