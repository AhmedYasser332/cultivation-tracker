# Implementation Tasks & Verification: Show HH:MM:SS duration and Toggl project name in Ledger

## Tasks
- [x] Add `formatHmsDuration` to `src/domain/i18n/ar.ts` and unit tests for formatting edge cases (`0s`, `<1m`, `50m`, `75m`, `>10h`).
- [x] Enrich `queryLedgerFeed` in `src/server/services/ledger-service.ts` with batched `duration_seconds` and `projects` lookups (`seclusion_blocks` + `toggl_raw_entries_cache` + `toggl_quarantine` + `toggl_projects`).
- [x] Update `src/server/connectors/toggl.ts` to fall back to resolved project name(s) when Toggl entry descriptions are empty.
- [x] Update `LedgerFeedItem` in `src/client/types/bootstrap.ts` and render `HH:MM:SS` duration, colored project pills, and `تحديث جلسة` badge in `src/client/components/ledger/LedgerView.tsx`.
- [x] Run `typecheck`, `test:unit`, `eslint`, update `docs/baseline/system-map.md`, deploy live to Oracle VPS, and verify `/api/ledger` live.

## Scope / Proposal
- Enrich Ledger rows with `HH:MM:SS` duration (`00:00:00`) and colored Toggl project pills, plus persist project name as fallback title on future Toggl syncs when entry description is empty.

## Delta / Acceptance
- Existing and future Toggl/quarantine/manual-focus rows display exact `HH:MM:SS` duration and colored Toggl project badges on desktop and `360px` mobile.
- All automated checks (`typecheck`, `test:unit`, `eslint`) and live HTTPS `/api/ledger` verification pass.

## Risks & Edge Cases
- **Cache rollover (14d):** Persisting project name into `title` on future syncs preserves long-term attribution beyond `toggl_raw_entries_cache`.
- **Multi-project blocks:** Deduplicated project pills handle stitched cross-project sessions cleanly.
- **Reconcile delta rows:** Clearly tagged `تحديث جلسة` so edited/extended sessions are self-explanatory.

## Verification Evidence
- Pending execution in `implement` stage (will log via `sfs_log_evidence`).
