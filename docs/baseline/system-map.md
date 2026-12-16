# System Map (Baseline 1.0.0)

## Runtime & Architecture Overview
Project: Cultivation Tracker
Baseline Status: active

## Core Capabilities
- Document each active capability under `docs/baseline/capabilities/<domain>.md`.

## Key Data Flows & External Integrations
- Summarize critical runtime boundaries, databases, auth providers, and background jobs.
- **Settings UI -> API Contract (`PUT /api/settings`):** Both `SettingsView.tsx` and `ThemePickerModal.tsx` send `PUT /api/settings` with `expectedSettingsVersion` and full `SettingsConfig`, matching `src/app/api/settings/route.ts` and preserving CSRF, optimistic concurrency (`409`), and 24h cooling-off invariants.
- **External Connectors Parity (Toggl / Timestripe / Mohasba):**
  - `Toggl Track`: Auto-selects `default_workspace_id` on connect, fetches and displays strictly active (`active=true`, non-archived) projects, and maps `project_id -> toggl_project_id` in bootstrap.
  - `Timestripe`: Targets official `https://timestripe.com/api/v3` and auto-fetches all spaces when `space_ids` is empty.
  - `Mohasba`: Authenticates via `/api/auth/native/login` (`device_label`, `platform: 'desktop_linux'`), hydrates `mohasba_catalog_cache` (`periods_json` + `actions_json`), resolves deed titles via `resolveMohasbaActionTitle` (`title || label_ar || name || id`, with period disambiguation for duplicate names in ledger entries), and renders per-deed rules grouped by Mohasba periods inside `MohasbaDeedsAccordion.tsx` (defaulting unconfigured keys to `DEFAULT_MOHASBA_ACTION_RULE` to match backend `computeDaoHeart`).
- **Seclusion Curve Settings (`SettingsSeclusionSection.tsx`):** Displays plain-Arabic explanations for micro-break grace, context-merge rule, quarantine threshold, marginal bracket stages, and live effective session multipliers.
- **Ledger Enrichment (`queryLedgerFeed` + `LedgerView.tsx` + `toggl.ts`):** Batches lookups across `seclusion_blocks`, `toggl_raw_entries_cache`, `toggl_quarantine`, and `toggl_projects` to attach `duration_seconds` (`HH:MM:SS` via `formatHmsDuration`) and deduplicated colored `projects` badges to Ledger rows (with `تحديث جلسة` pill for `reconcile_delta` rows); `executeTogglSync` also persists resolved project name(s) as fallback `title` when Toggl descriptions are empty.
