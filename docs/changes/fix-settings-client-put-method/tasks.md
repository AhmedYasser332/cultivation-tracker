# Implementation Tasks & Verification: Fix client PUT method for /api/settings

## Tasks
- [ ] Update `method: 'PATCH'` to `method: 'PUT'` in `src/client/components/settings/SettingsView.tsx`
- [ ] Update `method: 'PATCH'` to `method: 'PUT'` in `src/client/components/overlays/ThemePickerModal.tsx`
- [ ] Update `route.request().method() === 'PATCH'` to `'PUT'` in `tests/e2e/cultivation.spec.ts`
- [ ] Update `docs/baseline/system-map.md` (note client/server `PUT /api/settings` parity)
- [ ] Run `npm run typecheck`, `npm run lint`, `npm run test:unit`, rebuild & deploy `/srv/cultivation` on VPS, and verify live

## Verification Evidence
- Pending execution after `spec_approval` gate unlock.
