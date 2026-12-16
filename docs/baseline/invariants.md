# Architectural Invariants & Protected Paths (Baseline 1.0.0)

Any change touching these invariants or paths requires **Lane 3 (Architectural Evolution)** review.

## Non-Negotiable Invariants
- Tenant isolation / RLS boundaries must never be bypassed.
- Destructive schema or contract changes require explicit migration and rollback plans.
- All `DELETE` and `UPDATE` statements inside Postgres RPCs MUST include an explicit `WHERE` clause (e.g., `WHERE true` for intentional full-table ephemeral cache replacement) to satisfy hosted Supabase `pg_safeupdate` (ADR-001).

## Additional Protected Globs (Additive to Built-In Tripwires)
```sfs-globs
# Add project-specific protected file globs here (one per line):
# src/core/ledger/**
```
