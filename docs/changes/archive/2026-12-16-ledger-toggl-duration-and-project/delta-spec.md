# Delta Spec: Show HH:MM:SS duration and Toggl project name in Ledger

## ADDED Behavior
- `formatHmsDuration(totalSeconds)` in `src/domain/i18n/ar.ts` returning zero-padded `HH:MM:SS` (`01:15:00`, `00:50:00`, `10:05:09`).
- `queryLedgerFeed` (`src/server/services/ledger-service.ts`) enriches ledger rows with:
  - `duration_seconds`: resolved from `metadata_json.active_seconds`, linked `seclusion_blocks.active_seconds`, or `metadata_json.duration_minutes * 60` (manual focus).
  - `projects`: deduplicated array of `{ project_id, name, color }` resolved for `toggl` and `quarantine` entries via `seclusion_blocks` + `toggl_raw_entries_cache` / `toggl_quarantine` + `toggl_projects`.
- `LedgerView.tsx` displays on each enriched row:
  - A `tabular-nums` `<bdi dir="ltr">` `HH:MM:SS` duration pill (with clock icon).
  - Colored dot + project name pill(s) for each linked Toggl project.
  - A subtle `تحديث جلسة` pill when `kind === 'reconcile_delta'`.

## MODIFIED Behavior
- `src/server/connectors/toggl.ts`: when a scored seclusion block has no user-entered description (`b.title === 'خلوة تركيز'`) and has resolved project name(s) in `toggl_projects`, uses the joined project name(s) as `title` so project attribution persists permanently in `ledger_entries.title`.
- `src/client/types/bootstrap.ts`: extends `LedgerFeedItem` with optional `duration_seconds` and `projects`.

## REMOVED Behavior
- None.

## Acceptance Criteria
1. Live Ledger rows for today's existing Toggl entries (`4655558821`, `4655559255`, `4655558135`) show `01:15:00` / `01:05:00` / `00:50:00` alongside their exact colored Toggl project pills (`Freelancing`, `College Studying`).
2. Future Toggl syncs with empty descriptions persist the project name in `ledger_entries.title`.
3. `npm run typecheck`, `npm run test:unit`, and `eslint` pass with zero errors, and the updated container is deployed and verified live on `https://cult.medolingo.me`.
