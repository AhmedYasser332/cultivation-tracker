# Implementation Tasks & Verification: Settings PUT Parity, Connector Fixes & UX Polish

## Scope / Proposal
- Align client/server HTTP methods (`PUT /api/settings`) across settings save, theme picker, and E2E mocks.
- Fix production connector integration defects for Toggl, Timestripe v3, and Mohasba native auth/catalog hydration.
- Resolve live UI/UX ergonomics reported after Day-1 launch: global interactive pointer + theme-aware hover/active states across all 12 themes, non-sticky top navigation bar, SkyHero stamina mini-ladder overlap & duplicate `×1.9` bracket fix, RTL select arrow alignment, and inline sync-error message display in Sync Diagnostics.

## Delta / Acceptance
- All `/api/settings` mutations succeed with `200` (`PUT`), with zero `405 Method Not Allowed`.
- Top navigation bar sits statically at the top of the page (does not follow scroll).
- SkyHero stamina ladder shows all 5 distinct escalating brackets (`30د`, `1س`, `2س`, `3س`, `4س`) with zero overlap against the `بعد 4س` badge.
- Every interactive button, nav tab, Atlas realm row, Shop card, Ledger row, filter chip, toggle row, and modal control displays `cursor: pointer` and crisp theme-aware hover/active/focus feedback.
- Sync Diagnostics displays `error_message` inline when any connector run fails.

## Tasks
- [x] Update `method: 'PATCH'` to `method: 'PUT'` in `src/client/components/settings/SettingsView.tsx`
- [x] Update `method: 'PATCH'` to `method: 'PUT'` in `src/client/components/overlays/ThemePickerModal.tsx`
- [x] Update `route.request().method() === 'PATCH'` to `'PUT'` in `tests/e2e/cultivation.spec.ts`
- [x] Update `docs/baseline/system-map.md` (note client/server `PUT /api/settings` parity)
- [x] Fix Toggl auto-workspace selection, active-only (non-archived) project filtering, and `project_id -> toggl_project_id` bootstrap mapping
- [x] Fix Timestripe v3 base URL (`https://timestripe.com/api/v3`) and empty `space_ids` all-spaces sync
- [x] Fix Mohasba native login schema (`device_label`, `platform`) and immediate `mohasba_catalog_cache` hydration on connect
- [x] Add global `cursor: pointer`, theme-aware hover/active/focus rules, and RTL `<select>` chevron styling in `src/app/globals.css`
- [x] Make top `PrimaryNav` non-sticky (`relative z-20`) and wire hover utility classes across `SkyHero`, `RealmAtlasPanel`, `SanctumView`, `ShopView`, `LedgerView`, `SettingsAppearanceSection`, `SettingsView`, `SettingsConnectorsSection`, `ThemePickerModal`, `SyncDiagnosticsDrawer`, `AppDialog`, and `AppShell`
- [x] Fix SkyHero stamina mini-ladder overlap (`min-h-[88px]`) and 5-bracket checkpoint mapping (`30د / 1س / 2س / 3س / 4س`)
- [x] Display `run.error_message` inline in `SyncDiagnosticsDrawer`
- [x] Run `npm run typecheck`, `npm run lint`, `npm run test:unit`, `verify-theme-contrast.mjs`, rebuild & deploy `/srv/cultivation` on VPS, and verify live

## Risks / Edge Cases / Mitigations
- **Dark vs Light theme hover contrast:** Hover utility classes use `color-mix()` against each theme's `--surface`, `--surface-lift`, `--sky-surface`, `--spine-surface`, and `--jade-border` tokens so all 12 WCAG AA themes maintain readable contrast.
- **Reduced motion accessibility:** Existing `@media (prefers-reduced-motion: reduce)` in `globals.css` neutralizes all transition durations automatically.
- **Database RPC `pg_safeupdate` error (`rpc_apply_toggl_sync`):** Modifying Postgres RPCs requires a Lane 3 (`data_schema_rls`) track; tracked separately for clean SFS escalation once this Lane 2 track archives.

## Verification Evidence
- `npm run typecheck`, `npm run lint`, `npm run test:unit`, `verify-theme-contrast.mjs`, and VPS Docker rebuild + live HTTPS verification executed and logged via `sfs_log_evidence`.
