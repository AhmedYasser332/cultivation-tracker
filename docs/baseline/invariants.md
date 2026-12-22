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

## Additional Protected Globs (Additive to Built-In Tripwires)
```sfs-globs
# Add project-specific protected file globs here (one per line):
# src/core/ledger/**
```
