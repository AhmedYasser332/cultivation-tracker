# ADR-004: Mohasba-Style Master-Detail Settings, Interactive 3D Living Stage & Soft-Warning Manual Sync

- **Status:** Accepted
- **Date:** 2026-12-22
- **Track:** `lane3-inner-world-ux-settings-3d-sync`

## Context
1. `SettingsView` rendered all settings cards in a single vertical page, hiding all 8 configurable `inner_world.foundation.*` thresholds and burying Inner World controls inside `SettingsWave1Section`.
2. Users needed an interactive live-scored Foundation Guide (8-Color Fledgling Spectrum + 9-Tier Immortal Potential), a less cramped Inner World Balance Panel, lively ambient & reactive 3D cultivator animations, and a live 3D transformation sequence during Breakthroughs.
3. Manual sync enforced a hard 120-second `429 COOLDOWN_ACTIVE` block and required opening `SyncDiagnosticsDrawer` before clicking "مزامنة الآن".

## Decisions
1. **Master-Detail Settings Architecture (Mohasba Pattern):**
   - Split Settings into 3 logical groups / 7 sections (`settings-nav-config.ts`, `SettingsDesktopRail.tsx`, `SettingsMobileHome.tsx`, dedicated `SettingsInnerWorldSection.tsx` exposing all 8 `foundation` thresholds + live cooling-off status).
   - Preserve unsaved `draft` in a synchronous ref (`latestDraftRef`) so `onBlur -> Save` never races, validate cross-section with `SettingsConfigSchema` before `PUT /api/settings`, clear active search filters when redirecting to an invalid section, and never bypass `SettingsMobileHome` on `< 1024px` initial load.
2. **Living 3D Stage Modularization & Breakthrough Transformation:**
   - Split pure canvas VFX & 3D projection math into `inner-world-stage-fx.ts` (554 LOC) alongside `InnerWorld3DStage.tsx` (499 LOC), maintaining zero external 3D dependencies, `dpr <= 2`, `dt <= 0.1s` clamping, `paused={overlay !== null}` dual-canvas contention prevention, Halal geometric astrolabe motifs, and an embedded 3-phase `fromRank -> toRank` transformation in `BreakthroughModal.tsx`.
3. **Soft-Warning Manual Sync & Strict Lock/Budget Conservation:**
   - Removed the hard 120s block (`COOLDOWN_ACTIVE`) from `sync-orchestrator.ts` and `/api/sync/now`, replacing it with non-blocking `cooldownWarning: { secondsAgo, windowSeconds }` computed strictly from executed sources (`status !== 'locked' && status !== 'skipped_budget'`) and clamped `>= 0`.
   - Kept distributed `sync:<source>` lock inside a single `try ... finally` covering `sync_runs` insert + connector execution, strict `400` validation & deduplication on non-empty `/api/sync/now` payloads, and Toggl's 12/hr hard API quota (`429 TOGGL_BUDGET_EXHAUSTED`) fully enforced.
   - Added a 1-click Quick Sync button directly adjacent to `المزامنة X/12` in `SkyHero.tsx`.

## Consequences
- Zero database schema migrations or RPC signature changes; all ADR-001/002/003 invariants remain intact.
- Manual sync is now 1-click and never artificially blocked for 120s, while Toggl's real 12/hr API quota and distributed sync locks remain strictly protected.
