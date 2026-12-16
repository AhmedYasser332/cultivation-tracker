# Delta Spec: Fix client PUT method for /api/settings

## ADDED Behavior
- None (aligns client callers with existing canonical `PUT /api/settings` contract).

## MODIFIED Behavior
- `src/client/components/settings/SettingsView.tsx`: `saveSettings()` sends `PUT /api/settings` (was `PATCH /api/settings`).
- `src/client/components/overlays/ThemePickerModal.tsx`: `selectTheme()` sends `PUT /api/settings` (was `PATCH /api/settings`).
- `tests/e2e/cultivation.spec.ts`: mock route handler for `**/api/settings` matches `PUT` (was `PATCH`).

## REMOVED Behavior
- None.

## Acceptance Criteria
- `src/client/components/settings/SettingsView.tsx` and `src/client/components/overlays/ThemePickerModal.tsx` send `PUT /api/settings` with identical `SaveSettingsRequestSchema` payloads.
- Zero remaining `PATCH /api/settings` references anywhere in `src/` or `tests/`.
- `npm run typecheck`, `npm run lint`, and `npm run test:unit` pass with zero errors.
- Live VPS container at `/srv/cultivation` (`https://cult.medolingo.me`) is rebuilt cleanly and healthy; owner can click **"اعتماد وإغلاق التهيئة الأولى للبوابة"** or **"حفظ التعديلات"** or switch themes without `405 Method Not Allowed`.
