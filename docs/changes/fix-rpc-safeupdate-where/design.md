# Architecture & Design: `pg_safeupdate` Compliance for Postgres RPCs

## Architecture & Data-Flow Impact
- **Zero schema or table mutations:** No tables, columns, indexes, constraints, or RLS policies are altered.
- **Exact behavioral parity:** `DELETE FROM <table> WHERE true;` is semantically identical to `DELETE FROM <table>;` while satisfying Supabase's `pg_safeupdate` extension (`safeupdate.so`), which enforces that every `DELETE` / `UPDATE` has an explicit `WHERE` clause.
- **Migration Strategy:**
  - Add additive migration `supabase/migrations/0003_fix_safeupdate_delete_where.sql` containing `CREATE OR REPLACE FUNCTION` for the 4 affected RPCs plus explicit `REVOKE`/`GRANT EXECUTE TO service_role` statements.
  - Keep `supabase/migrations/0002_rpcs.sql` in sync so fresh deployments from scratch are also `pg_safeupdate`-safe.
  - Apply `0003_fix_safeupdate_delete_where.sql` live on `Cultivation` Supabase (`dlsxczjbtzykzhsiewec`) via `supabase_mcp/apply_migration`.

## Risks / Edge Cases / Mitigations
1. **Risk: Privilege reset on `CREATE OR REPLACE FUNCTION`** — *Mitigation:* Explicitly re-run `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated;` and `GRANT EXECUTE ON FUNCTION ... TO service_role;` for all 4 RPCs in `0003_fix_safeupdate_delete_where.sql`, matching `0002_rpcs.sql`.
2. **Risk: Concurrent Toggl cron tick during `CREATE OR REPLACE FUNCTION`** — *Mitigation:* `CREATE OR REPLACE FUNCTION` acquires a brief lock on the `pg_proc` catalog row atomically without dropping the function or breaking active sessions; zero downtime.
3. **Risk: Other hidden bare `UPDATE`/`DELETE` in migrations** — *Mitigation:* Audit all `DELETE FROM` and `UPDATE ` statements across `0001_initial.sql` and `0002_rpcs.sql` before applying `0003`.

## Rollback Plan
Because `WHERE true` is strictly more compatible than bare `DELETE`, rollback is not expected; if needed, re-apply the prior function bodies from Git commit `4a4fc24`.
