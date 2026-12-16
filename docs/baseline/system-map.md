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
  - `Mohasba`: Authenticates via `/api/auth/native/login` (`device_label`, `platform: 'desktop_linux'`) and immediately hydrates `mohasba_catalog_cache` so all actions appear on connect.
