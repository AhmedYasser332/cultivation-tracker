# Tasks & Verification: Fix `pg_safeupdate` WHERE Clause in Postgres RPCs

## Scope / Proposal
Add explicit `WHERE true` to all 4 unqualified `DELETE FROM` statements in `public.rpc_apply_toggl_sync`, `public.rpc_sync_owner_password`, `public.rpc_revoke_all_sessions`, and `public.rpc_restore_backup`.

## Delta / Acceptance
- All 4 RPCs execute cleanly under Supabase Postgres `pg_safeupdate`.
- Live `POST https://cult.medolingo.me/api/sync/now` for `toggl` returns `status = 'ok'` (zero `DELETE requires a WHERE clause`).
- `docs/baseline/adrs/ADR-001-pg-safeupdate-rpc-where.md` and `docs/baseline/invariants.md` updated before archiving.

## Tasks
- [x] Audit `0001_initial.sql` and `0002_rpcs.sql` for any other bare `DELETE FROM` or bare `UPDATE` statements (confirmed zero remaining)
- [x] Update the 4 bare `DELETE FROM` statements in `supabase/migrations/0002_rpcs.sql` to include `WHERE true`
- [x] Create `supabase/migrations/0003_fix_safeupdate_delete_where.sql` with the 4 `CREATE OR REPLACE FUNCTION` definitions + explicit `service_role` grants
- [x] Apply migration live to `Cultivation` Supabase (`dlsxczjbtzykzhsiewec`) via `supabase_mcp/apply_migration` (`{"success":true}`)
- [x] Trigger live `POST https://cult.medolingo.me/api/sync/now` for `toggl` and confirm `status = 'ok'` (`id: 249`, zero errors) alongside `mohasba` (`ok`) and `timestripe` (`ok`)
- [x] Record Lane 3 ADR (`docs/baseline/adrs/ADR-001-pg-safeupdate-rpc-where.md`) and update `docs/baseline/invariants.md`
- [x] Run `npm run test:unit`, commit on Lane 3 branch, and log ADR + verification evidence

## Risks / Edge Cases / Mitigations
- Preserved `SECURITY DEFINER`, `SET search_path = public, internal, pg_temp`, and strict `service_role`-only grants on all 4 replaced RPCs.

## Verification Evidence
- `supabase_mcp/apply_migration` (`fix_safeupdate_delete_where`): `{"success":true}` on live `dlsxczjbtzykzhsiewec`.
- Live `POST https://cult.medolingo.me/api/sync/now` (`sources: ["toggl"]`): HTTP `200`, `status: "ok"`, `error_message: null` (`sync_runs.id = 249`).
