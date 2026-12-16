# Implementation Tasks & Verification: Fix Mohasba deed titles, period-grouped rules UI & Seclusion curve clarity

## Tasks
- [x] Update `MohasbaActionLike` in `src/domain/dao-heart.ts` and `MohasbaCatalogRow` / `MohasbaCatalogAction` in `src/client/types/bootstrap.ts` to include `title`, `periods_json`, `period_id`, `sort_order`, `supports_percentage`, and `archived_at`.
- [x] Fix action display-name resolution in `src/server/connectors/mohasba.ts` (`resolveMohasbaActionTitle` + `buildMohasbaActionNameMap` with period disambiguation for repeated deed titles).
- [x] Build `src/client/components/settings/MohasbaDeedsAccordion.tsx` (12 period accordions matching Mohasba, expand/collapse all, mode filter chips, Arabic search, honest Dao Heart checkbox, `DEFAULT_MOHASBA_ACTION_RULE` alignment, 360px mobile parity) and wire it into `src/client/components/settings/SettingsConnectorsSection.tsx`.
- [x] Upgrade `src/client/components/settings/SettingsSeclusionSection.tsx` with plain-Arabic helper text for stitching/quarantine controls, marginal-bracket explainer, human-friendly Arabic stage labels, and live effective session multiplier readout.
- [x] Add unit tests verifying Mohasba title resolution and duplicate-title disambiguation (`tests/domain/dao-heart.test.ts`).
- [x] Seed the Single-Source-of-Truth classification for all 53 Mohasba deeds into live `https://cult.medolingo.me` via `PUT /api/settings` (`settingsVersion: 20`) and trigger live Mohasba sync (`daoHeartScore: 71.46%`, `daoHeartBonusPct: +8.58%`).
- [x] Run full verification (`typecheck`, `test:unit`, `eslint`, theme contrast), deploy updated container to Oracle VPS, verify live HTTPS API & health, and update `docs/baseline/system-map.md`.

## Verification Evidence
- `npm run typecheck`: PASS (`0` errors)
- `npm run test:unit`: PASS (`6/6` test files, `31/31` tests including new Mohasba title & duplicate disambiguation test)
- `npx eslint` on all 7 modified/added files: PASS (`0` errors, `0` warnings)
- `node scripts/verify-theme-contrast.mjs`: PASS (`210/210` WCAG AA token pairs)
- Oracle VPS Docker rebuild (`docker compose up -d --build` at `/srv/cultivation`): PASS (`next build` compiled & container recreated cleanly)
- Live HTTPS verification (`https://cult.medolingo.me`):
  - `GET /api/health` → `200 {"ok":true}`
  - `GET /api/bootstrap` → `periodsCount: 12`, `actionsCount: 53` with Arabic `title`
  - `PUT /api/settings` (`expectedSettingsVersion: 19`) → `200` (`settingsVersion: 20`, `queuedCoolingOff: 0`, `53` rules saved: `2 QI_AND_STONES` + `51 DAO_HEART_ONLY`)
  - `POST /api/sync/now` (`mohasba`) → `200 status=ok`, `fetchedCount: 791`, `daoHeartScore: 71.46%`, `daoHeartBonusPct: +8.58%`
