# Delta Specification: Inner World UX, Mohasba-Style Settings, 3D Living Stage & Quick Sync

## 1. Functional Requirements

### FR-1: Mohasba-Style Master-Detail Settings UX
- **FR-1.1 Desktop Master-Detail:** At `>= 1024px`, `SettingsView` renders a 2-column layout: sticky navigation rail (`260px–280px`) on the RTL start side + active section content pane on the end side.
- **FR-1.2 Grouped 7-Section IA:**
  - Group 1 (*الأساسيات والواجهة*): `appearance` (المظهر والواجهة), `connectors` (المصادر والربط), `seclusion` (منحنى التركيز والخلوة)
  - Group 2 (*أنظمة الصقل واللعبة*): `gate` (بوابة الرواية والاختراق), `sect_tribulation` (الطائفة والمحنة والخزانة), `inner_world` (العالم الداخلي والتأسيس)
  - Group 3 (*النظام والبيانات*): `realms_backup` (أطلس المراتب والنسخ الاحتياطي)
- **FR-1.3 Mobile Drill-Down (`< 1024px`, verified at `360px`):** Renders `SettingsMobileHome` listing all 7 sections with concise live summaries (e.g., active theme name, connected sources count, daily min minutes, foundation gate status). Initial `< 1024px` load always lands on `SettingsMobileHome` (`mobileDrilldownOpen = false`, never bypassed by desktop `localStorage` section memory). Selecting a section drills into that section with a `>= 44px` sticky «رجوع إلى الأقسام» button.
- **FR-1.4 Instant Arabic Search:** Normalized Arabic search bar filters matching sections/settings; selecting a search result jumps directly to the owning section (and opens it on mobile) without losing unsaved `draft` edits!
- **FR-1.5 Unsaved Draft Preservation & Cross-Section Validation:** Switching sections or searching preserves `draft` and keeps the floating Save/Discard bar visible whenever `isDirty === true`. Before `PUT /api/settings`, client validates `draft` against `SettingsConfigSchema`; if any unmounted section contains invalid values, error count badges appear on the rail/mobile cards and UI auto-jumps to the first invalid section. All numeric inputs guard against `NaN` with finite clamping.
- **FR-1.6 Dedicated Inner World & Foundation Settings (`SettingsInnerWorldSection`):**
  - Removes the Inner World block from `SettingsWave1Section` into its own `SettingsInnerWorldSection`.
  - Exposes: `foundation_gates_enabled`, `refine_cost_per_delta_fledgling` (`50–1000`), `refine_cost_per_delta_immortal` (`100–2000`), and all 8 `inner_world.foundation.*` thresholds with exact Zod min/max bounds (`fledgling_pb_minutes_for_max` 60–480, `fledgling_two_hour_blocks_for_max` 2–100, `fledgling_dao_heart_avg_for_max` 50–100, `fledgling_landmark_levels_for_max` 1–30, `fledgling_surplus_qi_bonus` 0–50000, `immortal_pb_minutes_for_max` 60–480, `immortal_dao_heart_avg_for_max` 50–100, `immortal_landmark_levels_for_max` 1–30).
  - Surfaces any active/pending 24h cooling-off entries (`pendingCoolingOff` keys starting with `inner_world.`) directly inside `SettingsInnerWorldSection` and as pending badges on the rail/mobile home card, alongside a concise cooling-off note.
  - Includes a quick trigger button to open the interactive Foundation Guide modal previewing live `draft.inner_world` thresholds via client-side `evaluateFoundationEligibility(eligibility.metrics, previewConfig)`.

### FR-2: Inner World Balance Panel Layout Polish
- **FR-2.1 Vertical Hierarchy:** Stack the Three-Path Equilibrium Triangle SVG centered above the stat tiles (replacing the cramped `sm:flex-row` horizontal squeeze inside the `1fr` sidebar).
- **FR-2.2 Roomy Stat Tiles & BiDi Hygiene:** Full-width Hosting Capacity + Living Beings Yield card, followed by a clean `grid-cols-2` grid for the 4 passive cards with single-line non-wrapping `<span dir="ltr">` signed values (`+0.37%`, `-0%`, `+0%`, `×1.20`). Zero horizontal overflow down to `360px`.

### FR-3: Interactive Foundation Guide (8 Colors & 9 Tiers)
- **FR-3.1 Live Pillar Scoring in Domain:** Extend `FoundationEligibilityResult` in `src/domain/inner-world.ts` with `metrics` (`FoundationMetricsInput`) and structured `fledglingPillars` / `immortalPillars` breakdowns (label, current value, target value, points earned, max points, satisfied boolean) — pure deterministic read-only metadata, zero change to `eligibleFledglingColor` or `eligibleImmortalPotential` formulas.
- **FR-3.2 Guide Dialog (`FoundationGuideDialog`):** Accessible from `InnerWorldBalancePanel` («دليل الأساس والألوان») and `SettingsInnerWorldSection`.
  - Two tabs: `طيف الناشئ (8 ألوان — رتبة 23)` and `إمكانية الخالد (9 درجات — رتبة 33)`.
  - Shows a clear "كيف تُحسب نقاطك الآن" live scorecard capped explicitly at `min(8, sum)/8` (labeling Surplus Qi `+1` clearly as an optional cushion up to cap 8, never rendering `9/8`), clearly distinguishes **locked foundation level** vs **live re-refine eligibility**, and renders the full 8-row color table and 9-row immortal table showing swatch/badge, points required, rank ceiling, and current status (`الحالي` / `مؤهل` / `مقفول`).
  - Re-evaluates `evaluateFoundationEligibility(eligibility.metrics, previewConfig)` client-side whenever opened with unsaved `draft.inner_world` settings so edits reflect instantaneously.
  - Explains clearly what «إعادة صقل الأساس» does and its current Essence cost per step.

### FR-4: Living 3D Cultivator Stage & Action Reactions
- **FR-4.1 Ambient Living World (Idle):** `InnerWorld3DStage.tsx` renders continuous smooth 3D life: gentle hovering/breathing cultivator figure, floating cosmic wisps, concentric star-free astrolabe rings and luminous energy motes with 3D perspective depth, slow Qi absorption streams into the Dantian, subtle parallax tilt on pointer move, and tap/click Qi ripple ring.
- **FR-4.2 Action-Specific Visual Effects:** Replace bare `upgradePulseKey: number` with `actionEvent: { key: number; kind: 'upgrade' | 'refine' | 'scope' | 'breakthrough'; accentHex?: string } | null` deduplicated strictly via a `lastHandledEventKey` ref so unrelated re-renders never replay VFX:
  - `upgrade`: golden-jade expanding shockwave + ascending spiral particle burst toward the Dantian.
  - `refine`: multi-ring spectral aura flare tinted with the new Fledgling color or Immortal gold.
  - `scope`: luminous transition sweep highlighting either the 50T cellular constellation (`cells`), central planet/cosmos (`primary`), or unified field (`total`).
  - `breakthrough`: high-intensity convergence + radial ascension burst.
- **FR-4.3 Performance & Accessibility Invariants:** Zero external 3D libs, `dpr <= 2`, `document.visibilitychange` + `IntersectionObserver` + explicit `paused?: boolean` prop (wired to `paused={overlay !== null}` on `InnerWorldView` to prevent dual 60fps canvases while `BreakthroughModal` is open), `prefers-reduced-motion` triggers a crisp single static repaint on state/action updates (never frozen mid-flash), zero memory leaks on unmount.

### FR-5: Breakthrough Modal 3D Transformation Sequence
- **FR-5.1 Live Transformation Stage:** In `BreakthroughModal.tsx`, when the user confirms a breakthrough (`POST /api/breakthrough` succeeds), render an embedded 3D Cultivator Transformation showcase (`InnerWorld3DStage` in `mode="breakthrough"` with explicit `breakthroughKey` trigger, bounded responsive height `h-[220px] sm:h-[260px]` so `360×640` mobile never clips buttons, and `fromRank` → `toRank` animated transition over ~2.2s):
  1. Phase 1 (`0–0.7s`): Qi convergence + ring contraction at `fromRank`.
  2. Phase 2 (`0.7–1.2s`): Radial breakthrough flash + rank step transition.
  3. Phase 3 (`1.2s+`): Stabilized radiant `toRank` appearance (showing newly awakened cells at Rank 13, ignited Fledgling spectrum ribbon at Rank 23, or Immortal crown at Rank 33) alongside the new realm title, `breakthrough_sign`, and gained Essence/Contribution badges.
- **FR-5.2 Reduced Motion & Clean Close:** Under `prefers-reduced-motion: reduce`, immediately renders the final `toRank` state without flash; closing the modal cleanly unmounts the canvas and cancels `rAF`.

### FR-6: Soft-Warning Manual Sync & 1-Click Quick Sync Button
- **FR-6.1 Remove Hard 120s Block:** In `src/server/services/sync-orchestrator.ts`, `runSourceSync(source, 'manual')` no longer returns `status: 'cooldown'` (`429 COOLDOWN_ACTIVE`). Instead it checks if a manual run (`ok`/`partial`/`running`) occurred within `MANUAL_SYNC_COOLDOWN_SECONDS` (120s), attaches `recentSyncWarning: true` & `secondsSinceLastManualSync`, and proceeds to acquire the distributed `sync:${source}` lock and execute the sync normally.
- **FR-6.2 Preserved Hard Guards:** Distributed `sync:${source}` lock (`SYNC_IN_PROGRESS`) and Toggl's 12/hr hard API quota (`TOGGL_BUDGET_EXHAUSTED`, `429`) remain 100% enforced.
- **FR-6.3 API & Client Warning UX:** `/api/sync/now` returns HTTP `200` (keeping existing contract for `locked` outcomes and `429 TOGGL_BUDGET_EXHAUSTED` when all sources are budget-exhausted; never HTTP `429 COOLDOWN_ACTIVE`). `cooldownWarning: { secondsAgo: number; windowSeconds: number } | null` is computed strictly from sources whose final outcome is NOT `locked` and NOT `skipped_budget`, with `secondsAgo = Math.max(0, ...)` clamped against clock skew. `cultivation-provider.tsx` displays a clear amber warning toast (`تنبيه: آخر مزامنة كانت منذ X ثانية — تم التنفيذ بناءً على طلبك`) alongside the sync result toast (and an info toast if all sources returned `locked`), and `SyncDiagnosticsDrawer` displays a subtle inline warning note if synced within the last 2 minutes.
- **FR-6.4 Quick 1-Click Sync Button in `SkyHero.tsx`:** Place an explicit 1-click Quick Sync button (`>= 44px` tap target, spinning `IconRefresh` while `syncing`, disabled when `syncing || isOffline`, tooltip showing remaining Toggl quota `مزامنة فورية الآن — حصة Toggl: X/12`) directly adjacent to the `المزامنة X/12` diagnostics button in a logical-border (`rounded-s-xl` / `rounded-e-xl`) flex-wrap strip. Zero horizontal overflow on `360px` mobile.

## 2. Non-Functional Requirements
- **Zero TypeScript / ESLint Errors:** `npm run typecheck`, `npm run lint`, `npm run test:unit`, `npm run build`, and `node scripts/verify-theme-contrast.mjs` (`210/210`) must all pass.
- **Dual Desktop (`1440px`) & Mobile (`360px`) Parity:** `>= 44px` tap targets, zero horizontal scroll, all Arabic copy `letter-spacing: 0`, zero Arabic italics, `tabular-nums` on numbers, isolated `dir="ltr"` spans for ratios/multipliers/signed values.
- **Halal Lore & Audio Compliance:** Zero prohibited creation verbs; zero music/melodic audio.
