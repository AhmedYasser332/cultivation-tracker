# System Map (Baseline 1.0.0)

## Runtime & Architecture Overview
Project: Cultivation Tracker
Baseline Status: active

## Core Capabilities
- Document each active capability under `docs/baseline/capabilities/<domain>.md`.

## Key Data Flows & External Integrations
- Summarize critical runtime boundaries, databases, auth providers, and background jobs.
- **Settings UI -> API Contract (`PUT /api/settings`):** Both `SettingsView.tsx` and `ThemePickerModal.tsx` send `PUT /api/settings` with `expectedSettingsVersion` and full `SettingsConfig`, matching `src/app/api/settings/route.ts` and preserving CSRF, optimistic concurrency (`409`), and 24h cooling-off invariants.
