# ADR-001: Explicit `WHERE` Clause Invariant for Hosted Supabase `pg_safeupdate`

- **Date:** 2026-12-16
- **Status:** Accepted
- **Track:** `lane3-fix-rpc-safeupdate-where`

## Context
Hosted Supabase Postgres 17 enforces the `pg_safeupdate` extension, which aborts any `DELETE` or `UPDATE` statement lacking a `WHERE` clause (`ERROR: DELETE requires a WHERE clause`). Four `SECURITY DEFINER` RPCs in `0002_rpcs.sql` (`rpc_apply_toggl_sync`, `rpc_sync_owner_password`, `rpc_revoke_all_sessions`, `rpc_restore_backup`) used bare `DELETE FROM <table>;` to replace ephemeral caches or reset sessions/versions inside transactionally locked RPCs, causing live Toggl syncs to fail with `UNHANDLED_SYNC_ERROR`.

## Decision
1. Add explicit `WHERE true` to all 4 unqualified `DELETE FROM` statements in both `0002_rpcs.sql` and live Supabase via migration `fix_safeupdate_delete_where` while preserving `SECURITY DEFINER`, `SET search_path = public, internal, pg_temp`, and strict `service_role`-only execution grants.
2. Promote explicit `WHERE` clauses on every `DELETE`/`UPDATE` inside Postgres RPCs into `docs/baseline/invariants.md`.

## Consequences
- Toggl sync (`rpc_apply_toggl_sync`), session revocation (`rpc_sync_owner_password`, `rpc_revoke_all_sessions`), and empty-workspace restore (`rpc_restore_backup`) execute cleanly on hosted Supabase.
- Zero behavioral, schema, or RLS regressions.
