# Change Proposal: Show HH:MM:SS duration and Toggl project name in Ledger

- **Track ID:** `lane2-ledger-toggl-duration-and-project`
- **Lane:** `lane2`
- **Capabilities:** `ledger-ui`, `toggl-sync`

## Problem & Goal
Toggl entries in the Ledger currently display a generic `خلوة تركيز` title (when the Toggl entry has no description) without showing how long the session lasted (`00:00:00`) or which Toggl project it belonged to. Users cannot tell at a glance which project (`Freelancing`, `College Studying`, `قرآن`, etc.) or duration produced each Qi/Stone row.

## Scope & Non-Goals
- **In scope:**
  - Add `formatHmsDuration(totalSeconds)` (`HH:MM:SS`, e.g. `01:15:00`, `00:50:00`) in `src/domain/i18n/ar.ts`.
  - Enrich `queryLedgerFeed` in `src/server/services/ledger-service.ts` to attach `duration_seconds` (from `metadata_json.active_seconds` / `seclusion_blocks.active_seconds` / `metadata_json.duration_minutes * 60`) and `projects: Array<{ project_id, name, color }>` (joined via `seclusion_blocks.constituent_entry_ids` → `toggl_raw_entries_cache` / `toggl_quarantine` → `toggl_projects`) so BOTH already-recorded and newly synced Ledger rows show exact duration and project badges.
  - Update `src/server/connectors/toggl.ts` so that when a block's entries have no description (`b.title === 'خلوة تركيز'`) and belong to known Toggl project(s), the persisted ledger `title` uses the project name(s) (e.g., `Freelancing`), ensuring project visibility survives permanently even after the 14-day `toggl_raw_entries_cache` rolls over.
  - Update `LedgerFeedItem` (`src/client/types/bootstrap.ts`) and `LedgerView.tsx` to render a crisp `00:00:00` duration badge, colored Toggl project pill(s), and a subtle `تحديث جلسة` pill when `kind === 'reconcile_delta'`, preserving 360px mobile parity.
- **Out of scope:**
  - Database schema or RPC migrations (zero schema changes required).

## Risks & Edge Cases
- **14-day `toggl_raw_entries_cache` rollover:** Existing blocks within the 14-day window resolve project pills dynamically via `seclusion_blocks -> toggl_raw_entries_cache -> toggl_projects`; setting the project name into `title` on future syncs guarantees permanent project attribution after cache rollover.
- **Multi-project stitched blocks (`any_eligible_project` mode):** Deduplicate project IDs across `constituent_entry_ids` so every contributing project renders cleanly without duplicates.
- **Zero/negative duration or missing project:** Guard `Math.max(0, Math.round(totalSeconds))` in `formatHmsDuration` and gracefully omit project pills when an entry has no `project_id`.
- **Reconciliation delta rows (`kind === 'reconcile_delta'`):** Clearly badge delta rows (`تحديث جلسة`) so extended/edited Toggl entries are visually distinct from initial `earn` rows.

## Decisions & User Input
- User explicitly requested displaying session duration in `00:00:00` (`HH:MM:SS`) format and the associated Toggl project name directly on Ledger rows.
