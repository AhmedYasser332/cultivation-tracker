# Change Proposal: Fix client PUT method for /api/settings

- **Track ID:** `lane2-fix-settings-client-put-method`
- **Lane:** `lane2`
- **Capabilities:** settings-ui

## Problem & Goal
The canonical server API route `src/app/api/settings/route.ts` implements `PUT /api/settings` (matching `docs/04-architecture.md`), while two client UI callers (`src/client/components/settings/SettingsView.tsx` and `src/client/components/overlays/ThemePickerModal.tsx`) and the Playwright E2E mock (`tests/e2e/cultivation.spec.ts`) sent/intercepted `PATCH /api/settings`. On live production (`https://cult.medolingo.me`), saving settings, finalizing initial novel gate setup (`grandfathered_until_chapter = 330`), or picking a theme from the 12-theme picker would fail with `405 Method Not Allowed`.

Full audit across all 32 server API routes and all client callers confirmed every other route/method matches 100%; `/api/settings` is the sole mismatch.

## Scope & Non-Goals
- **In scope:**
  - Change `method: 'PATCH'` → `method: 'PUT'` in `src/client/components/settings/SettingsView.tsx` and `src/client/components/overlays/ThemePickerModal.tsx`.
  - Update `tests/e2e/cultivation.spec.ts` mock route matcher from `'PATCH'` → `'PUT'`.
  - Run `npm run typecheck`, `npm run lint`, `npm run test:unit`, rebuild and redeploy `/srv/cultivation` on the VPS, and verify live `PUT /api/settings` readiness.
- **Out of scope:**
  - Changing the server API contract (`src/app/api/settings/route.ts` remains strictly `PUT /api/settings`), DB schema, or Novel Reader.

## Risks & Edge Cases
- **Risk 1 — Stale browser bundle after VPS redeploy:** Next.js content-hashed JS chunks invalidate automatically on page reload; verify live `https://cult.medolingo.me` serves the fresh build and zero `405` occurs.
- **Risk 2 — Optimistic concurrency (`409`):** Both callers already pass `expectedSettingsVersion` and full `config` matching `SaveSettingsRequestSchema`; changing only the HTTP verb preserves all CSRF, cooling-off, and version-conflict invariants.
- **Risk 3 — Production data pollution during verification:** Do not mutate owner settings (`grandfathered_until_chapter` remains `0`, `gate_initialized` remains `false`) during post-deploy checks; verify with read-only checks + clean `400 VALIDATION_ERROR` (not `405`) or unit/E2E verification.

## Decisions & User Input
- User explicitly confirmed (`2026-12-16`): *"ماشي صلح الدنيا"* to fix the `/api/settings` HTTP method mismatch and redeploy to the VPS so they can immediately finalize `grandfathered_until_chapter = 330` from the live UI.
