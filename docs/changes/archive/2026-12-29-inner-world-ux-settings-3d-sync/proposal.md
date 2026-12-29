# Proposal: Inner World Living 3D Animations, Breakthrough Cinematic, Mohasba-Style Settings UX, Foundation Guide & Quick Sync

- **Track ID:** `lane3-inner-world-ux-settings-3d-sync`
- **Date:** 2026-12-22
- **Scope Type:** UX Overhaul, Interactive 3D Stage & Breakthrough Cinematic, Soft-Warning Quick Sync

## 1. Problem & User Motivation
1. **Settings Cognitive Overload & Buried Inner World Controls:** The current `SettingsView` renders all 6 settings cards in a single vertical scroll wall, burying Inner World Foundation controls at the bottom of `SettingsWave1Section` while hiding all 8 configurable `inner_world.foundation.*` thresholds that already exist in Zod/SQL/cooling-off.
2. **Cramped Inner World Stats Panel:** In `InnerWorldBalancePanel`, placing the Three-Path SVG triangle side-by-side with the 2×2 stat tiles inside the narrow `1fr` desktop sidebar compresses tiles into tall wrapped slivers.
3. **Opaque Foundation System (Fledgling 8 Colors & Immortal 9 Tiers):** Users cannot inspect the exact point formula, pillar breakdowns, or rank ceilings for each of the 8 Fledgling Colors (Rank 23) and 9 Immortal Potential tiers (Rank 33), nor see how their live metrics score per pillar.
4. **Static-Feeling 3D Stage & Flat Breakthrough Modal:** The meditating cultivator stage (`InnerWorld3DStage`) needs livelier ambient idle motion (floating cosmic particles/runes, Qi inflow streams, gentle breathing/floating, pointer/tap Qi ripple) and clear reactive VFX for every user action (landmark upgrade, foundation refine, lens toggle). Confirming a Breakthrough currently shows a small pulsing sparkle icon instead of the 3D cultivator transforming into the new realm.
5. **High-Friction Manual Sync:** Manual sync enforces a hard `120s` cooldown (`429 COOLDOWN_ACTIVE`) even when the owner intentionally wants to re-sync, and requires opening the Sync Diagnostics Drawer before clicking "مزامنة الآن".

## 2. Proposed Solution
1. **Mohasba-Style Master-Detail Settings Architecture:**
   - Desktop (`>= 1024px`): Sticky section navigation rail (`SettingsDesktopRail`) with instant normalized Arabic search + 3 logical groups covering 7 dedicated sections (extracting `SettingsInnerWorldSection` out of `SettingsWave1Section` and exposing all 8 `foundation` thresholds + live preview + cooling-off hints).
   - Mobile (`< 1024px`, down to `360px`): Category home screen (`SettingsMobileHome`) with live summaries + drill-down subview with back button, persisting active section safely in `localStorage`.
2. **Spacious Inner World Balance Panel Layout:** Stack the Three-Path Equilibrium Triangle cleanly above full-width stat cards (`Hosting Capacity + Living Yield` banner + roomy `2×2` passive grid) with strict RTL/BiDi isolation.
3. **Interactive Foundation Guide (`FoundationGuideDialog`):** Accessible from both `InnerWorldBalancePanel` and `SettingsInnerWorldSection`. Displays live pillar-by-pillar points earned (from `eligibility.metrics` + `eligibility.pillars`), interactive tabs for Fledgling 8 Colors (Rank 23) and Immortal 9 Tiers (Rank 33), exact thresholds driven by live `settings.inner_world.foundation`, and rank ceilings.
4. **Codex-Crafted Living 3D Stage & Breakthrough Transformation (`gpt-6.3-astra high`):**
   - Enhance `InnerWorld3DStage.tsx` (zero external deps, `dpr <= 2`, visibility-paused `rAF`, `prefers-reduced-motion` compliant, Halal lore & zero music) with living idle atmosphere (floating wisps/motifs, Qi absorption currents, subtle breathing float, pointer/click Qi ripple) and typed action pulses (`upgrade`, `refine`, `scope`, `breakthrough`).
   - Embed a compact/cinematic 3D Cultivator Transformation sequence directly inside `BreakthroughModal.tsx` when confirming a breakthrough: Qi convergence → flash → evolution from `fromRank` to `toRank` (highlighting Rank 23 spectrum ignition or Rank 33 immortal crown).
5. **Soft-Warning Manual Sync & 1-Click Quick Sync Button:**
   - Remove the hard `120s` block in `sync-orchestrator.ts` & `/api/sync/now` (keeping distributed `sync:${source}` lock + Toggl's real 12/hr hard API quota intact); return non-blocking `cooldownWarning: { secondsAgo, thresholdSeconds }` when a manual sync runs within `120s` of the previous manual run so the UI surfaces a friendly amber warning toast while completing the sync.
   - Add an adjacent 1-click Quick Sync button (`>= 44px` tap target) right beside the `المزامنة X/12` button in `SkyHero.tsx`.

## 3. Non-Goals & Guardrails
- **Zero Database Migrations:** All 8 `inner_world.foundation.*` settings already exist in `settings_versions` JSON, Zod validation, `cooling-off.ts`, and SQL `internal.compute_foundation_eligibility`.
- **No Economy / Balance Formula Changes:** Passives, caps, and SQL authority (ADR-001/002/003) remain untouched.
- **Halal Lore & Audio Invariant:** Zero creation-from-nothing verbs (`خلق`/`يخلق`/`مخلوق`) and zero music/melodic chimes.
