# Architectural Invariants & Protected Paths (Baseline 1.0.0)

Any change touching these invariants or paths requires **Lane 3 (Architectural Evolution)** review.

## Non-Negotiable Invariants
- Tenant isolation / RLS boundaries must never be bypassed.
- Destructive schema or contract changes require explicit migration and rollback plans.
- All `DELETE` and `UPDATE` statements inside Postgres RPCs MUST include an explicit `WHERE` clause (e.g., `WHERE true` for intentional full-table ephemeral cache replacement) to satisfy hosted Supabase `pg_safeupdate` (ADR-001).
- **Exclusive Ledger Balance Mutation (`trg_sync_account_balances`):** `account_state.cumulative_qi`, `stone_balance`, and `credit_balance` MUST ONLY be mutated via `INSERT INTO public.ledger_entries` (handled by the `AFTER INSERT` trigger); no RPC may directly `UPDATE` those balance columns (ADR-002).
- **Non-Convertible Gamification Currencies:** `world_essence` and `sect_contribution` are strictly monotonic progression currencies and MUST NEVER convert into `Spirit Stones` or `chapter_credits`; Pavilion items are purchased with `Spirit Stones` only, and Sect Ranks unlock strictly via cumulative `sect_contribution` without spending it (ADR-002).
- **Tribulation Safety Floors:** Daily Focus Tribulation penalties MUST clamp `stone_balance >= 0` and `cumulative_qi >= current_realm_floor` inside `rpc_record_tribulation` (never demoting `current_realm_rank`), MUST never retroactively evaluate dates prior to `tribulation_baseline_date`, and MUST keep Dao Heart debuffs non-destructive to Mohasba's raw `dao_heart_score` (ADR-002).

## Additional Protected Globs (Additive to Built-In Tripwires)
```sfs-globs
# Add project-specific protected file globs here (one per line):
# src/core/ledger/**
```
