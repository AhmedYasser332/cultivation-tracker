# Implementation Tasks & Verification: Gamification Wave 1 — Sect Hall, Tribulation & Cultivation Pavilion

## Tasks
- [x] Fix `ليس رقمًا` (`NaN`) in `SanctumView.tsx` & `src/client/types/bootstrap.ts` (`net_qi`/`net_stones` instead of `base_qi`/`target_stones`) + harden `formatNumber` in `src/domain/i18n/ar.ts`.
- [x] Upgrade Mohasba 30-day `QADAA_DONE` (`0.85`) support: verify `mohasba.medolingo.me/api/bootstrap` log lookback window (`src/server/connectors/mohasba.ts`) and update `src/domain/reconciliation.ts` (keep normal `DONE` bounded to 7d `>= effectiveFrom`, include `QADAA_DONE` up to 30d back with `updated_at >= baselineDate`, resolve NEW rows at `updated_at` and keep existing credited rows pinned to stored `settings_version_id`, preserving 7-day reversibility), plus unit tests in `tests/domain/reconciliation-validation.test.ts`.
- [x] Create `supabase/migrations/0004_gamification_wave1.sql`: `account_state` extensions, `seclusion_blocks.qi_multiplier`, `ledger_entries` `'sect'`/`'tribulation'` sources & 4 new kinds, 4 RLS-enabled tables with `REVOKE ALL`/`GRANT TO service_role`, `DROP FUNCTION IF EXISTS` old signatures before recreating (`internal.reconcile_toggl_blocks`, `rpc_apply_toggl_sync`, `rpc_apply_mohasba_sync`, `rpc_resolve_quarantine`, `rpc_breakthrough`) with `p_today_iso DATE DEFAULT CURRENT_DATE`, `internal.compute_effective_dao_heart`, Meridian Elixir `armed_at` + `>= 900s` local counter logic, `rpc_claim_sect_mission`, `rpc_record_tribulation` (checking `pavilion_purchases` directly for Leave Talisman), `rpc_buy_pavilion_item`, `rpc_set_dao_title`, and backwards-compatible `rpc_export_backup` & `rpc_restore_backup`; applied to live Supabase (`dlsxczjbtzykzhsiewec`).
- [x] Update domain layer: `src/domain/types.ts`, `src/domain/defaults.ts` (9 half-hour brackets + `DEFAULT_SECT_CONFIG`, `DEFAULT_TRIBULATION_CONFIG`, `DEFAULT_PAVILION_CONFIG`), `src/domain/validation.ts` (nested `.default(...)` on every sub-field), `src/domain/cooling-off.ts` (guard `sect.*_stones_reward`), `src/domain/dao-heart.ts` (`applyDaoHeartModifiers`), `src/domain/seclusion.ts` (`extendedGraceDates` parameter), plus new pure modules `src/domain/sect.ts`, `src/domain/tribulation.ts`, `src/domain/pavilion.ts`, and `src/domain/gamification.ts`.
- [x] Add comprehensive unit tests (`tests/domain/sect.test.ts`, `tests/domain/tribulation.test.ts`, `tests/domain/pavilion.test.ts`, `tests/domain/gamification.test.ts`, extension math parity test, and update `tests/domain/cooling-off.test.ts` & `tests/domain/reconciliation-validation.test.ts`).
- [x] Update server layer: `src/server/db/rpc.ts` (pass `p_today_iso` across all 5 updated RPCs + new RPCs), `src/server/services/ledger-service.ts` (`sect`/`tribulation` filters & labels), new `src/server/services/sect-service.ts`, `src/server/services/tribulation-service.ts`, `src/server/services/pavilion-service.ts`, query `extended_sandglass` dates in BOTH `src/server/connectors/toggl.ts` and `src/server/services/quarantine-service.ts`, hook `p_today_iso` in `src/server/connectors/mohasba.ts`, hook Tribulation evaluation at tail of `src/server/services/sync-orchestrator.ts`, enrich `buildBootstrapSnapshot` (`limit(5000)` on 120d blocks), and add routes `POST /api/sect/missions/claim`, `POST /api/shop/pavilion/buy`, `PATCH /api/account/title`, `GET /api/hud/config` (`requireOwnerSession` only, `Cache-Control: private, no-store`).
- [x] Build Toggl Track Chrome Extension (`extensions/toggl-seclusion-hud/` — MV3): `scripts/generate-extension-icons.mjs` (real `16/48/128` PNGs), `shared/seclusion-math.js`, Shadow-DOM `content/toggl-hud.js` (0 Toggl API calls, 8 half-hour checkpoints, 10-min gold push prompt, live `Extended Sandglass` grace stitching received via `chrome.runtime.sendMessage`), stateless `background/service-worker.js` (sole fetcher of `GET /api/hud/config` under `host_permissions`), `popup/*`, and `README.md`.
- [x] Build modular UI components (each `<= 450 LOC`, Desktop + `360px` Mobile parity): `LiveSeclusionCard.tsx`, `TribulationBanner.tsx`, `SectHallView.tsx`, `JourneyHeatmap.tsx`, `DaoChronicleSection.tsx`, `StaminaBadgesGrid.tsx`, `PavilionShopSection.tsx`, `SettingsWave1Section.tsx`; upgrade `BreakthroughModal.tsx`, `SkyHero.tsx` (8-bar ladder + equipped Dao Title), `PrimaryNav.tsx` & `AppShell.tsx` (5 tabs), `SanctumView.tsx`, `ShopView.tsx`, `SettingsSeclusionSection.tsx`, `SettingsView.tsx`, and `LedgerView.tsx` (`sect` & `tribulation` labels).
- [x] Append live `settings_versions` row (`v33`, `effective_from = now()`) AND update `account_state.settings_version = 33` + `tribulation_baseline_date = '2026-12-22'` in the same transaction, migrating active config to the 9 half-hour brackets + `sect`/`tribulation`/`pavilion` defaults while preserving all 53 calibrated Mohasba rules & 5 Toggl weights.
- [x] Run `typecheck`, `test:unit`, targeted `eslint`, `verify-theme-contrast.mjs` (`210/210`), run 2 sequential `gemini-4-neon-high` post-implementation reviews & fix findings, sync `docs/baseline/system-map.md` & `docs/baseline/invariants.md`, log verification evidence, deploy to Oracle VPS, verify live HTTPS endpoints, and archive track.

## Architecture / Design / Alternatives
- Authoritative design specification: `docs/changes/gamification-wave1-sect-hall/design.md` and `docs/baseline/adrs/ADR-002-wave1-sect-economy-and-30m-curve.md`.
- **Key trade-offs settled:** Non-convertible `world_essence` & `sect_contribution` progression currencies (preventing Spirit Stone inflation), exclusive balance mutation via `ledger_entries` + `trg_sync_account_balances`, MV3 background-only `GET /api/hud/config` with 0 Toggl API calls, and non-destructive 1-day Tribulation Dao Heart debuffs.

## Scope / Proposal
- Deliver Wave 1 Gamification Core (9-bracket 30m curve, Live Seclusion Card, Toggl Track MV3 Chrome Extension HUD, Calm Mountain Sect Mission Hall `الطائفة` tab, Daily Focus Tribulation penalty system, 10-item Cultivation Pavilion RPG Shop, Ceremonial Breakthrough + Dao Chronicle + 120-day Heatmap + 12 Stamina Badges) + bundled `NaN` and 30-day `QADAA_DONE` fixes.

## Delta / Acceptance
- 9 half-hour seclusion brackets conserve the 4h Qi (`516`) and Stone (`321`) weighted-minute integrals exactly.
- Tribulation evaluates yesterday only (after Toggl sync past midnight & `>= baseline_date`), respects weekly rest days & `Seclusion Leave Talisman`, halves penalty with `Inner Demon Ward`, clamps Stones at `0` and Qi at current realm floor (never demoting rank), and applies a non-destructive 1-day Dao Heart debuff.
- All 10 Cultivation Pavilion items buy with Spirit Stones only, enforce Sect Rank unlocks & daily/weekly/held limits atomically in SQL, and execute real end-to-end mechanics.
- Chrome Extension runs with 0 Toggl API calls, strict MV3 compliance, and parity-tested math.
- All 5 tabs + Pavilion Shop render cleanly at desktop and `360px` mobile with `>= 44px` tap targets and `210/210` WCAG AA contrast.

## Risks & Edge Cases
- Premature Tribulation before Toggl sync passes midnight or retroactive punishment before Wave 1 baseline.
- TOCTOU race between Tribulation penalty and concurrent Shop/Breakthrough writes (solved via `pg_advisory_xact_lock` + SQL clamping).
- Retroactive `Seclusion Leave Talisman` abuse (strictly applies to `todayIso` only).
- Cooling-off protection on `sect.*_stones_reward` and zero reverse conversion from `World Essence` / `Sect Contribution` to `Spirit Stones`.
- Historical `settings_versions` rows missing `sect`/`tribulation`/`pavilion` keys (Zod `.default`).
- ADR-001 `pg_safeupdate` explicit `WHERE` clause on every SQL `UPDATE`/`DELETE` inside RPCs.
- Toggl SPA DOM selector resilience & MV3 stateless service worker persistence.

## Verification Evidence
- **Local Verification Suite (Post-Pass 2 Fixes):**
  - `npm run typecheck`: PASS (`tsc --noEmit`, 0 errors).
  - `npm run test:unit`: PASS (11 test files, 47/47 tests passed, including Chrome extension `seclusion-math.js` exact parity vs `src/domain/seclusion.ts`).
  - `node scripts/verify-theme-contrast.mjs`: PASS (`210/210` WCAG AA token pairs across 12 Cultivation + 3 Novel themes).
  - `npm run lint`: PASS (0 errors).
  - `npm run build`: PASS (Next.js 16.5.1 Turbopack production build compiled all routes cleanly).
- **Post-Implementation Multi-Pass Code Reviews (Sequential `gemini-4-neon-high`):**
  - Pass 1 (Neutral): 10 findings identified and resolved.
  - Pass 2 (`anti-inbitah`): `0004_gamification_wave1.sql` verified clean; 7 final edge cases identified and resolved. User explicitly waived Opus 5.5 on Wave 1.
- **Live Supabase (`dlsxczjbtzykzhsiewec`) Verification:**
  - Applied `0004_gamification_wave1.sql` (`{"success":true}`); verified all 4 new tables with RLS enabled and all 12 Wave 1 RPCs/functions with single unambiguous signatures.
  - Upgraded `settings_versions` to `v33` (9 half-hour Qi/Stone brackets + `sect`/`tribulation`/`pavilion` defaults) with `tribulation_baseline_date = '2026-12-22'`, preserving all 53 Mohasba action rules & 5 Toggl project weights.
- **Live Oracle VPS (`https://cult.medolingo.me`) Verification:**
  - Docker Compose rebuilt and container `cultivation-tracker` reported `Up (healthy)` with 0 startup errors.
  - `GET /api/health` → `200 {"ok":true}`.
  - `GET /api/bootstrap` → `200` (`settingsVersion: 33`, 9 Qi/Stone brackets, `sectSnapshot` Rank 1 `تلميذ خارجي` with 3 daily + 2 weekly missions, 10 `pavilionCatalog` items, 120 `journeyHeatmap` days, 12 `staminaBadges`, `tribulationStatus` active).
  - `GET /api/hud/config` → `200`, `Cache-Control: private, no-store`, 9 brackets, `grace: 7`, `10` Toggl projects, `daoHeartBonusPct: 12.67`.
  - Invalid-payload guards verified cleanly (`POST /api/sect/missions/claim` → `400 VALIDATION_ERROR`; `POST /api/shop/pavilion/buy` → `400 IDEMPOTENCY_KEY_REQUIRED`) without mutating live balances.
