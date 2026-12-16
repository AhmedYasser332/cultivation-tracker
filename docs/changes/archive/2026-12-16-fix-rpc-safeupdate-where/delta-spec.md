# Delta Spec & Acceptance Criteria: `pg_safeupdate` RPC Fix

## Delta / Acceptance
1. **Toggl Sync (`rpc_apply_toggl_sync`):** Replacing `DELETE FROM public.toggl_raw_entries_cache;` with `DELETE FROM public.toggl_raw_entries_cache WHERE true;` allows live manual and cron Toggl syncs against `dlsxczjbtzykzhsiewec` to succeed (`status = 'ok'`) without `DELETE requires a WHERE clause`.
2. **Session Revocation (`rpc_sync_owner_auth`, `rpc_revoke_all_sessions`):** Replacing `DELETE FROM public.sessions;` with `DELETE FROM public.sessions WHERE true;` allows password rotation and "Log out all devices" to execute cleanly under `pg_safeupdate`.
3. **Empty-Workspace Restore (`rpc_restore_empty_workspace`):** Replacing `DELETE FROM public.settings_versions;` with `DELETE FROM public.settings_versions WHERE true;` allows restoring JSON backups into a fresh workspace under `pg_safeupdate`.
4. **No Other Bare `DELETE FROM` Remains:** Searching `supabase/migrations/0002_rpcs.sql` and `0003_fix_safeupdate_delete_where.sql` confirms zero remaining unqualified `DELETE FROM` statements.
5. **Security Invariant Preserved:** All 4 functions retain `SECURITY DEFINER`, `SET search_path = public, internal, pg_temp`, and `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;`.
