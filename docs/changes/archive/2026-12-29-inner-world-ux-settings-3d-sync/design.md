# Technical Design: Inner World UX, Mohasba-Style Settings, 3D Stage & Quick Sync

## 1. Architecture & Component Map

### 1.1 Mohasba-Style Master-Detail Settings (`src/client/components/settings/`)
- **`settings-nav-config.ts`** (new, ~110 LOC):
  - Defines `SettingsSectionKey = 'appearance' | 'connectors' | 'seclusion' | 'gate' | 'sect_tribulation' | 'inner_world' | 'realms_backup'`.
  - Defines `SETTINGS_NAV_GROUPS` (3 groups) and `SETTINGS_SECTIONS` metadata (Arabic label, subtitle, icon key, normalized search keywords covering every child control).
  - Safe `localStorage` persistence helper (`cultivation.ui.settings-section`) with SSR/private-mode try-catch fallback.
- **`SettingsDesktopRail.tsx`** (new, ~100 LOC):
  - Sticky desktop sidebar (`lg:sticky lg:top-4`) with normalized Arabic search input + live jumpable search results dropdown + grouped section cards with active highlight (`aria-current="page"`) and live badges (e.g., customized badge, enabled connectors count, cooling-off pending count).
- **`SettingsMobileHome.tsx`** (new, ~95 LOC):
  - Mobile (`< lg`) category list mirroring `mohasba`'s `SettingsMobileHome`: search bar + grouped cards with live one-line status summaries + chevron drill-down.
- **`SettingsInnerWorldSection.tsx`** (new, ~240 LOC):
  - Dedicated section extracted from `SettingsWave1Section.tsx` (reducing `SettingsWave1Section.tsx` by ~90 LOC and keeping every settings file `< 460 LOC`).
  - Controls:
    1. Master `foundation_gates_enabled` toggle + cooling-off notice.
    2. Re-refinement Essence costs (`refine_cost_per_delta_fledgling`, `refine_cost_per_delta_immortal`).
    3. Fledgling 8-Color Thresholds (5 inputs: PB minutes, 2h blocks count, Dao Heart 7d %, landmark levels, surplus Qi bonus).
    4. Immortal 9-Tier Thresholds (3 inputs: PB minutes, Dao Heart 7d %, landmark levels).
    5. Button to open `FoundationGuideDialog` using the live `draft.inner_world` thresholds so the user can preview their edits immediately!
- **`SettingsView.tsx`** (refactored, ~260 LOC):
  - Orchestrates `draft`, `isDirty`, cross-section `SettingsConfigSchema` validation on Save (mapping Zod path errors to owning section keys, showing error count badges on rail/mobile cards, auto-jumping to first invalid section), 409 conflict banner, responsive desktop rail (`hidden lg:grid lg:grid-cols-[270px_1fr]`) vs mobile home/detail toggle (`mobileDrilldownOpen` initialized strictly `false` on `< lg` load), single active section rendering, and sticky Save/Discard bar.
  - Validates persisted `localStorage` key strictly against the 7 valid `SettingsSectionKey` values.
  - Passes pending cooling-off counts per section to rail/mobile cards and renders `inner_world.*` pending cooling-off entries directly in `SettingsInnerWorldSection`.

### 1.2 Inner World Balance Panel & Interactive Foundation Guide
- **`src/domain/inner-world.ts`**:
  - Add `FoundationPillarBreakdown` interface: `{ id: string; labelAr: string; currentLabelAr: string; targetLabelAr: string; points: number; maxPoints: number; met: boolean }`.
  - Include `metrics: FoundationMetricsInput`, `fledglingPillars: FoundationPillarBreakdown[]`, and `immortalPillars: FoundationPillarBreakdown[]` inside `FoundationEligibilityResult`.
  - Keep existing fields (`eligibleFledglingColor`, `eligibleImmortalPotential`, `fledglingProgressAr`, `immortalProgressAr`) 100% backward compatible.
- **`src/client/components/inner-world/FoundationGuideDialog.tsx`** (new, ~240 LOC):
  - Built on `AppDialog` (`maxWidth={720}`), clean RTL tables + mobile cards (`360px` safe).
  - Tab 1: **طيف الناشئ (8 ألوان — رتبة 23)** — Live pillar points breakdown (`min(8, 1 + earned)/8`, marking Surplus Qi `+1` as optional cushion up to cap 8) + 8-row spectrum matrix (color swatch, name, points `1..8`, max rank ceiling, status pill) + clear "ما هي إعادة صقل الأساس؟" callout with live Essence cost.
  - Tab 2: **إمكانية الخالد (9 درجات — رتبة 33)** — Live pillar points breakdown (`1 + earned = Y/9`, with explicit note distinguishing locked `fledglingColorLevel` vs live `eligibleFledglingColor` on `hasBloodRed`) + 9-row tier matrix (`1..9`, max rank ceiling, status pill).
  - Gracefully handles missing `eligibility.metrics` (stale offline cache) without crashing.
- **`src/client/components/inner-world/InnerWorldBalancePanel.tsx`** (updated):
  - Stack Three-Path SVG triangle vertically centered above full-width `Hosting Capacity + Living Beings Yield` card and spacious `grid-cols-2` passive tiles (no cramped `sm:flex-row`).
  - Add prominent «دليل الأساس والشروط» button in the Foundation card header opening `FoundationGuideDialog`.
  - Pass typed `onRefined(accentHex)` callback up to `InnerWorldView` so refining foundation triggers a spectral `refine` pulse on the 3D stage!

### 1.3 Living 3D Cultivator Stage & Breakthrough Transformation (Codex `gpt-6.3-astra high`)
- **`src/client/components/inner-world/InnerWorld3DStage.tsx`**:
  - Extract BOTH existing canvas helpers (`sky`, `cosmos`, `ribbons`, `crown`, `lawDome`, `burst`, `camera`, `planet`) AND new living/ripple VFX helpers into `src/client/components/inner-world/inner-world-stage-fx.ts` so BOTH files stay strictly `< 600 LOC`!
  - Props contract:
    - `onScopeChange?: (scope: 'total' | 'primary' | 'cells') => void` (optional so `mode="breakthrough"` omits scope controls cleanly)
    - `actionEvent?: { key: number; kind: 'upgrade' | 'refine' | 'scope' | 'breakthrough'; accentHex?: string } | null` (deduplicated via `lastHandledEventKey` ref)
    - `paused?: boolean` (gates `draw()`, `resize`, `visibilitychange`, `IntersectionObserver`, and `pointermove` `refresh()` calls so background stage halts completely while any modal is open)
    - `mode?: 'sanctum' | 'breakthrough'` (in `'breakthrough'` mode: bounded `h-[220px] sm:h-[260px]` cinematic frame without scope buttons, initializing `breakthroughStartTime = time` immediately on mount, holding `displayRank` at `fromRank` until `>= 0.7s` then swapping once to `rank` without re-triggering the burst)
    - `breakthroughKey?: number` (resets transformation timer cleanly on each breakthrough confirmation)
    - `fromRank?: number` (used when `mode === 'breakthrough'` to morph from old rank aura/geometry into new rank over ~2.2s)
  - Living Idle Animations:
    - Smooth breathing/levitation offset on the cultivator + lotus pedestal.
    - Floating 3D-projected cosmic dust, concentric star-free astrolabe rings, luminous energy motes (strictly Halal geometric motifs, zero occult/hexagram shapes), and curling Qi intake wisps spiralling into the Dantian.
    - Interactive pointer parallax (gentle yaw/pitch offset within `±0.14 rad`) + click/tap expanding Qi ripple converted via `(e.clientX - rect.left - rect.width / 2) / fit` and `(e.clientY - rect.top - rect.height / 2) / fit`.
    - Under `prefers-reduced-motion: reduce`, renders a crisp static final frame and triggers a single repaint whenever props or `actionEvent.key` change (never stuck mid-flash).
  - Action Reactions (`actionEvent`):
    - `'upgrade'`: expanding golden-jade shockwave ring + upward spiral surge of 36 luminous particles into the Dantian (~1.4s).
    - `'refine'`: multi-layered spectral ribbons flaring outward behind the shoulders in `accentHex` (~1.6s).
    - `'scope'`: crisp radial focus scan transitioning luminosity cleanly between Primary Cosmos and 50T Cellular Network (~0.9s).
    - `'breakthrough'`: 3-phase cinematic transformation (`0..0.7s` inward Qi vortex at `fromRank`, `0.7..1.25s` luminous ascension flash + dual shockwaves, `1.25s+` stabilized radiant `rank` aura with Rank 23 spectrum or Rank 33 immortal crown).
- **`src/client/components/overlays/BreakthroughModal.tsx`**:
  - Dynamically import `InnerWorld3DStage` (`ssr: false`) with an explicit `h-[220px] sm:h-[260px]` loading placeholder to prevent layout shift (CLS).
  - Store `fromRank`, `toRank`, and `breakthroughKey` inside `celebrated` state on successful `POST /api/breakthrough`.
  - Render `<InnerWorld3DStage mode="breakthrough" fromRank={celebrated.fromRank} rank={celebrated.toRank} ... />` inside the celebrated view so the cultivator visibly transforms right in front of the user, accompanied by the new realm name, `breakthrough_sign`, gained Essence/Contribution, and foundation note.

### 1.4 Soft-Warning Manual Sync & 1-Click Quick Sync Button
- **`src/server/services/sync-orchestrator.ts`**:
  - Replace `checkManualCooldown` hard-return with `getRecentManualSyncSecondsAgo(source): Promise<number | null>` checking `trigger='manual'` and `status IN ('ok','partial')` (excluding orphaned `'running'` rows) within `MANUAL_SYNC_COOLDOWN_SECONDS` (120s), logging any DB error cleanly and clamping `secondsAgo = Math.max(0, Math.floor((Date.now() - Date.parse(...)) / 1000))` against clock skew.
  - Remove dead `'cooldown'` / `COOLDOWN_ACTIVE` status branch; continue to `acquireSyncLock(lockKey, ownerId, 300)` and execute the connector normally.
  - Attach `recentSyncWarning?: boolean` and `secondsSinceLastManualSync?: number` onto `SourceSyncOutcome` ONLY when the source actually executed (`status !== 'locked' && status !== 'skipped_budget'`).
  - Return `cooldownWarning?: { secondsAgo: number; windowSeconds: number } | null` from `runManualSyncAll` (minimum `secondsSinceLastManualSync` across executed warned sources).
- **`src/app/api/sync/now/route.ts`**:
  - Remove the `allCooldown -> 429 COOLDOWN_ACTIVE` branch.
  - Keep existing `allBudget -> 429 TOGGL_BUDGET_EXHAUSTED` and HTTP `200` for normal/partial/`locked` outcomes intact (no unexpected 409 contract break).
  - Return HTTP `200` with `{ results, lastSyncedAt, cooldownWarning }`.
- **`src/client/store/cultivation-provider.tsx`**:
  - When `res.cooldownWarning` is present, emit a clear warning toast including remaining Toggl quota (`تنبيه: آخر مزامنة كانت منذ ${res.cooldownWarning.secondsAgo} ثانية — تم التنفيذ (حصة Toggl: X/12)`) and explicitly note if `toggl` returned `skipped_budget` while other sources succeeded.
  - When all `res.results` have `status === 'locked'`, emit a clean info toast (`المزامنة قيد التنفيذ بالفعل — حاول بعد لحظات`).
- **`src/client/components/shell/SkyHero.tsx`**:
  - Split the Sync control cleanly into a compact joined group (`inline-flex items-center`, `flex-wrap` parent, logical `rounded-s-xl` / `rounded-e-xl`):
    1. **Quick Sync Button:** `tap-target` (`min-h-[44px] min-w-[44px]`) calling `triggerSync()` directly, with spinning `IconRefresh` while `syncing`, `aria-label="مزامنة فورية الآن"`, `title` showing remaining Toggl hourly quota (`مزامنة فورية الآن — حصة Toggl: X/12`).
    2. **Sync Status / Diagnostics Button:** `المزامنة 6/12` opening `SyncDiagnosticsDrawer` (`setOverlay('diagnostics')`).
  - Verify `360px` mobile width wraps cleanly with zero overflow.

## 2. Verification Strategy
1. Unit tests (`vitest`):
   - Update/add tests in `tests/domain/inner-world.test.ts` for `fledglingPillars` & `immortalPillars` breakdown accuracy and live metrics exposure.
   - Add `tests/server/sync-orchestrator.test.ts` verifying manual sync within 120s executes (does NOT return `cooldown`), returns `cooldownWarning`, and still enforces distributed lock & Toggl budget.
2. Static & build checks: `npm run typecheck`, `npm run lint`, `node scripts/verify-theme-contrast.mjs`, `npm run build`.
3. Two sequential `gemini-helium-high` review passes on implementation (`helium-impl-1` Neutral → fix → `helium-impl-2` `anti-inbitah` → fix).
4. Live Docker deploy to Oracle VPS (`ssh vps`) + Playwright desktop (`1440px`) & mobile (`360px`) visual QA via subagent returning text-only findings.
5. Baseline docs sync (`docs/baseline/system-map.md`, `invariants.md`), `sfs_archive_track`, merge to `main`, and `git push origin main`.
