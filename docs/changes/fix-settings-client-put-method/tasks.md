# Implementation Tasks & Verification: Fix client PUT method for /api/settings

## Tasks
- [x] Update `method: 'PATCH'` to `method: 'PUT'` in `src/client/components/settings/SettingsView.tsx`
- [x] Update `method: 'PATCH'` to `method: 'PUT'` in `src/client/components/overlays/ThemePickerModal.tsx`
- [x] Update `route.request().method() === 'PATCH'` to `'PUT'` in `tests/e2e/cultivation.spec.ts`
- [x] Update `docs/baseline/system-map.md` (note client/server `PUT /api/settings` parity)
- [x] Run `npm run typecheck`, `npm run lint`, `npm run test:unit`, rebuild & deploy `/srv/cultivation` on VPS, and verify live

## Verification Evidence
- `npm run typecheck`, `npm run test:unit`, and VPS Docker rebuild + live HTTPS health/bootstrap verification executed and logged via `sfs_log_evidence`.
