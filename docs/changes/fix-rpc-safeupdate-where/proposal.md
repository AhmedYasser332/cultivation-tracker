# Proposal: Fix `pg_safeupdate` Bare `DELETE FROM` in Postgres RPCs

## Scope / Proposal
Supabase Postgres 17 runs with `pg_safeupdate` enabled on hosted projects (`dlsxczjbtzykzhsiewec`), which rejects any unqualified `DELETE FROM <table>;` statement with `ERROR: DELETE requires a WHERE clause`. Four `SECURITY DEFINER` RPCs in `supabase/migrations/0002_rpcs.sql` contain bare `DELETE FROM` statements:
1. `public.rpc_apply_toggl_sync` (line 594): `DELETE FROM public.toggl_raw_entries_cache;` — currently failing every live Toggl cron & manual sync with `UNHANDLED_SYNC_ERROR`.
2. `public.rpc_sync_owner_auth` (line 35): `DELETE FROM public.sessions;` — would fail when changing `OWNER_PASSWORD_HASH`.
3. `public.rpc_revoke_all_sessions` (line 61): `DELETE FROM public.sessions;` — would fail on "Log out all devices".
4. `public.rpc_restore_empty_workspace` (line 1683): `DELETE FROM public.settings_versions;` — would fail on empty-workspace JSON restore.

This Lane 3 change adds explicit `WHERE true` to all 4 statements via an idempotent forward migration `supabase/migrations/0003_fix_safeupdate_delete_where.sql` (and updates `0002_rpcs.sql` for clean fresh installs) and applies the 4 updated `CREATE OR REPLACE FUNCTION` definitions live on `Cultivation` Supabase (`dlsxczjbtzykzhsiewec`) via `supabase_mcp`.

## Why Lane 3
Touches Postgres `SECURITY DEFINER` RPC definitions and `supabase/migrations/**` (`data_schema_rls` tripwire). Zero table schema changes, zero RLS changes, zero data migrations.
