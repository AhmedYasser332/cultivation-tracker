# Implementation Tasks: `lane3-inner-world-ux-settings-3d-sync`

## Track Checklist

### 1. Plan & Pre-Implementation Review
- [x] Draft `proposal.md`, `delta-spec.md`, `design.md`, and `tasks.md`
- [x] Run Pass 1 (`helium-plan-1`, Neutral) review on plan docs and resolve all valid findings
- [x] Run Pass 2 (`helium-plan-2`, `anti-inbitah`) review on plan docs and resolve all valid findings

### 2. Domain & Server (Foundation Pillars + Soft-Warning Manual Sync)
- [x] Extend `FoundationEligibilityResult` in `src/domain/inner-world.ts` with `metrics`, `fledglingPillars`, and `immortalPillars`, and verify `/api/bootstrap` producer returns it intact
- [x] Update `src/client/types/bootstrap.ts` if needed to reflect extended `FoundationEligibilityResult`
- [x] Convert 120s hard cooldown in `src/server/services/sync-orchestrator.ts` & `src/app/api/sync/now/route.ts` into non-blocking `cooldownWarning` while preserving distributed sync lock and Toggl 12/hr hard budget
- [x] Update `triggerSync` in `src/client/store/cultivation-provider.tsx` and `SyncDiagnosticsDrawer.tsx` to surface soft cooldown warning clearly
- [x] Add 1-click Quick Sync button directly beside `المزامنة X/12` in `src/client/components/shell/SkyHero.tsx`

### 3. Mohasba-Style Master-Detail Settings & Dedicated Inner World Section
- [x] Create `src/client/components/settings/settings-nav-config.ts` (3 groups, 7 sections, normalized Arabic search index, safe localStorage persistence)
- [x] Create `src/client/components/settings/SettingsDesktopRail.tsx` and `src/client/components/settings/SettingsMobileHome.tsx`
- [x] Create `src/client/components/settings/SettingsInnerWorldSection.tsx` exposing toggle, refine costs, all 8 `foundation` thresholds, and Foundation Guide trigger
- [x] Remove Inner World block from `src/client/components/settings/SettingsWave1Section.tsx`
- [x] Refactor `src/client/components/settings/SettingsView.tsx` to Master-Detail desktop rail + mobile drill-down while preserving unsaved draft & 409 conflict banner

### 4. Inner World Balance Panel & Interactive Foundation Guide
- [x] Create `src/client/components/inner-world/FoundationGuideDialog.tsx` (8-Color Fledgling & 9-Tier Immortal interactive tables + live pillar scorecard + refine explanation)
- [x] Redesign `src/client/components/inner-world/InnerWorldBalancePanel.tsx` layout (stack Three-Path triangle cleanly above wide `2×2` stat tiles, add Guide trigger, pass refine accent callback)

### 5. Codex-Upgraded 3D Living Animations & Breakthrough Transformation (`gpt-6.3-astra high`)
- [x] Delegate living 3D idle animations, pointer/click Qi ripple, action-specific VFX (`upgrade`, `refine`, `scope`, `breakthrough`), and `mode="breakthrough"` transformation sequence (`InnerWorld3DStage.tsx` + `inner-world-stage-fx.ts`) to Codex `gpt-6.3-astra high`
- [x] Wire `actionEvent` in `src/client/components/inner-world/InnerWorldView.tsx` for landmark upgrades, foundation refines, and scope lens changes
- [x] Wire live 3D Cultivator Transformation sequence inside `src/client/components/overlays/BreakthroughModal.tsx` on breakthrough celebration

### 6. Tests, Reviews, Live Deploy & Git Push
- [x] Add/update unit tests (`tests/domain/inner-world.test.ts` + `tests/server/sync-orchestrator.test.ts`)
- [x] Run `npm run typecheck`, `npm run test:unit`, `node scripts/verify-theme-contrast.mjs`, `npm run lint`, and `npm run build`
- [x] Run Pass 1 (`helium-impl-1`, Neutral) post-implementation review and fix valid findings
- [x] Run Pass 2 (`helium-impl-2`, `anti-inbitah`) post-implementation review and fix valid findings
- [x] Deploy live to Oracle VPS (`ssh vps`) and run Playwright Desktop (`1440px`) + Mobile (`360px`) Visual QA via subagent
- [x] Sync `docs/baseline/{system-map.md,invariants.md}`, write ADR (if required by Lane 3 closeout), archive track via `sfs_archive_track`, merge to `main`, and push to GitHub (`origin/main`)
