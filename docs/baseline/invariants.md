# Architectural Invariants & Protected Paths (Baseline 1.0.0)

Any change touching these invariants or paths requires **Lane 3 (Architectural Evolution)** review.

## Non-Negotiable Invariants
- Tenant isolation / RLS boundaries must never be bypassed.
- Destructive schema or contract changes require explicit migration and rollback plans.
- All `DELETE` and `UPDATE` statements inside Postgres RPCs MUST include an explicit `WHERE` clause (e.g., `WHERE true` for intentional full-table ephemeral cache replacement) to satisfy hosted Supabase `pg_safeupdate` (ADR-001).
- **Exclusive Ledger Balance Mutation (`trg_sync_account_balances`):** `account_state.cumulative_qi`, `stone_balance`, and `credit_balance` MUST ONLY be mutated via `INSERT INTO public.ledger_entries` (handled by the `AFTER INSERT` trigger); no RPC may directly `UPDATE` those balance columns (ADR-002).
- **Non-Convertible Gamification Currencies:** `world_essence` and `sect_contribution` are strictly monotonic progression currencies and MUST NEVER convert into `Spirit Stones` or `chapter_credits`; Pavilion items are purchased with `Spirit Stones` only, and Sect Ranks unlock strictly via cumulative `sect_contribution` without spending it (ADR-002).
- **Tribulation Safety Floors:** Daily Focus Tribulation penalties MUST clamp `stone_balance >= 0` and `cumulative_qi >= current_realm_floor` inside `rpc_record_tribulation` (never demoting `current_realm_rank`), MUST never retroactively evaluate dates prior to `tribulation_baseline_date`, and MUST keep Dao Heart debuffs non-destructive to Mohasba's raw `dao_heart_score` (ADR-002).
- **Single SQL Passive & Foundation Authority (`internal.compute_inner_world_passives` & `internal.compute_foundation_eligibility`):** All Inner World passive bonuses (hard-capped at `+8% Qi`, `+5% Stones`, `+30% Essence`, `-15% Tribulation`, `+10% Sect Contribution`, `+5% Dao Heart cap <= 25%`) and Rank 23/33 Foundation eligibility checks MUST execute atomically inside SQL under `pg_advisory_xact_lock` (TS computes UI previews only and never double-applies passives or supplies client-trustworthy eligibility tiers). Every RPC MUST maintain a single unambiguous signature with zero PostgreSQL overloads (ADR-003).
- **Meridian Elixir Post-Bonus Cap & Single-Claim Conservation:** Meridian Elixir (`1.25x`, min `900s`) MUST cap post-bonus extra Qi at `LEAST(elixir_qi_cap, ROUND(normalQi * 0.25))` pinned per block, select a single authoritative predecessor row on mutable re-reconciliation (never column-wise `MAX()`), enforce single-claim conservation on split blocks via `v_claimed_elixir_keys`, and refund orphaned charges when a boosted mutable block vanishes or shrinks `< 900s` (ADR-003).
- **Manual Sync Soft-Warning & Lock/Budget Conservation:** Manual sync MUST NOT hard-block on the 120s advisory window (returning non-blocking `cooldownWarning` strictly for executed sources), MUST always hold `sync:<source>` lock release inside `try ... finally` covering `sync_runs` insert and connector execution, MUST reject invalid non-empty `/api/sync/now` payloads with HTTP `400`, and MUST strictly enforce Toggl's 12/hr hard API quota (ADR-004).
- **6-Counter Ledger Conservation & Controlled Debt Bounds:** `trg_sync_account_balances` MUST remain the sole balance mutator across all 6 progression counters (`cumulative_qi`, `stone_balance`, `credit_balance`, `world_essence`, `sect_contribution`, and bounded debt). Emergency borrowing MUST enforce `debt_max_balance` and `debt_daily_limit` inside SQL RPCs (ADR-005).
- **Stealth Vault Zero-Leak Privacy & Volatile Lease:** All `internal.inner_demon_*` tables MUST stay RLS-locked (`service_role` only via `rpc_vault_*`), Vault endpoints MUST require a valid RAM-only `X-Vault-Lease` with `Cache-Control: no-store`, and every public endpoint (`/api/bootstrap`, `/api/ledger`, `/api/backup/export`) MUST pass `assertPublicZeroLeak` with Vault entries masked strictly as `source = 'inner_balance'` (`توازن داخلي`) (ADR-005).
- **Vault Realm-Percentage Scaling & Backup v2 Lossless Determinism:** `internal.inner_demon_accrue` and `internal.inner_demon_verify_import` MUST share `internal.inner_demon_compute_payout` and strictly monotonic `internal.inner_demon_scaling_at` (clamping Rank 39 apex to Rank 38's gap), switching `qi_unit` or `essence_scaled` MUST always trigger the 24h Covenant Lock (`inner_demon_looser` / `inner_demon_tighten`), and TS previews (`src/domain/vault/{curve,penalty}.ts`) MUST match SQL half-away-from-zero rounding via `roundDivBigInt` (ADR-005).
- **Shop Inventory & Soft-Archive Conservation:** Personal Inventory mutations (`rpc_shop_buy_v2`, `rpc_shop_use`) MUST enforce per-item limits, cooldowns, contribution gates, inventory stack caps, and the Rank 39 guard atomically in SQL without a shared weekly Qi cap (`0013`). Shop items referenced by ledger/inventory MUST only be soft-archived (`is_archived = true`), never hard-deleted (ADR-005).
- **Halal Lore, Visuals & Audio Invariant:** Zero creation-from-nothing verbs (`خلق`/`يخلق`/`مخلوق`), zero music or melodic chimes (natural non-musical sounds only), and strict `مطموس الوجه` (zero facial features — no eyes, eyelashes, eyebrows, nose, or mouth) on all 2D/3D/SVG human or cultivator depictions (ADR-005).

## Additional Protected Globs (Additive to Built-In Tripwires)
```sfs-globs
supabase/migrations/**
src/domain/vault/**
src/domain/public-privacy.ts
src/server/security/**
src/server/services/ledger-service.ts
```
