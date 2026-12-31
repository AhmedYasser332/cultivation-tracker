# Vault Realm-Percentage Scaling, 5 Backdated Seals & Day-by-Day Rich Ledgers — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:executing-plans` (native execution in this session). Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert Inner Demon Seals (`أختام الصمود`) Qi rewards/penalties to realm-gap percentages (`bp`) and World Essence to Inner World-scaled amounts, backdate `one alpha` and create 4 new calibrated seals (`6`, `overthinking`, `anime and manga`, `music`) starting Sunday `2026-12-27 10:00 AM Africa/Cairo`, and upgrade both the public `السجل` and private Vault `السجل والتحليلات` into day-by-day, deeply filterable, breakthrough-aware ledgers.

**Architecture:** Single SQL Authority (`supabase/migrations/0013_vault_realm_scaling_and_ledger.sql`) computes historical realm rank & Inner World level at every bucket's exact `due_at` instant using `public.breakthrough_chronicle` and `public.inner_world_upgrades`, storing a `pricing_json` snapshot on each `internal.inner_demon_buckets` row. Domain TS mirrors SQL math 1:1 for live UI previews, while the public Ledger API (`/api/ledger`) and Vault History RPC (`internal.inner_demon_history`) provide rich server-side multi-axis filtering, day-by-day aggregates, and breakthrough context without violating Stealth Vault privacy.

**Tech Stack:** Next.js 16, React 19, TypeScript, Zod, Supabase Postgres (PL/pgSQL, `SECURITY DEFINER`), Vitest.

**Spec / Decisions Locked in `/grilling` Rounds 1–2:**
- **Q1 (Scaling Scope):** `Qi` (daily, milestones, crisis, relapse loss) scales as basis points (`bp`, `100 bp = 1%`) of `realm_gap`; `World Essence` scales by `(30 + iw_levels) / 30` matching Shop `grant_world_essence_scaled`; `Spirit Stones` & `Sect Contribution` remain fixed integers.
- **Q2 & Q7 (Balanced 5-Seal Economy):** `growth_rate = 1.028`, `cap_mult = 5.0` (caps around Day 60).
  - **Heavy (`one alpha`, `6`, `overthinking`):** daily `{ qi: 50 bp (0.50%), stones: 2, essence: 2, contribution: 0 }`; crisis `{ qi: 600 bp (6.0%), stones: 20, essence: 30, contribution: 0 }`, `crisis_heart: 3`, `crisis_limit: 2`; `loss_qi: 3000 bp (30%)`, `loss_stones: 180`, `wound_points: 25`, `wound_hours: 48`, `quest_minutes: 60`, `quest_hours: 24`, `near_default: 25`, `near_wound: true`, `timer_minutes: 10`, `record_bp: 2500`; milestones: Day 3 minor `150bp/4/6/0`, Day 7 major `400bp/12/20/20`, Day 10 minor `250bp/6/10/0`, Day 14 minor `350bp/8/14/0`, Day 21 minor `450bp/10/18/0`, Day 30 major `800bp/25/40/40`, Day 45 minor `600bp/15/24/0`, Day 60 major `1400bp/45/70/75`, Day 90 major `2000bp/60/100/100`, Day 180 major `3000bp/100/160/160`.
  - **Medium (`anime and manga`, `music`):** ~60% of Heavy: daily `{ qi: 30 bp (0.30%), stones: 1, essence: 1, contribution: 0 }`; crisis `{ qi: 350 bp (3.5%), stones: 12, essence: 18, contribution: 0 }`, `crisis_heart: 2`, `crisis_limit: 2`; `loss_qi: 1800 bp (18%)`, `loss_stones: 110`, `wound_points: 15`, `wound_hours: 36`, `quest_minutes: 45`, `quest_hours: 24`, `near_default: 25`, `near_wound: false`, `timer_minutes: 10`, `record_bp: 2500`; milestones (~60%): Day 3 minor `90bp/2/4/0`, Day 7 major `240bp/7/12/12`, Day 10 minor `150bp/4/6/0`, Day 14 minor `210bp/5/8/0`, Day 21 minor `270bp/6/11/0`, Day 30 major `480bp/15/24/24`, Day 45 minor `360bp/9/14/0`, Day 60 major `840bp/27/42/45`, Day 90 major `1200bp/36/60/60`, Day 180 major `1800bp/60/96/96`.
- **Q3 (Backdated Start):** All 5 seals (`one alpha`, `6`, `overthinking`, `anime and manga`, `music`) start at `2026-12-27T08:00:00Z` (`2026-12-27 10:00:00 Africa/Cairo`), accruing Days 1–4 + Day 3 Milestone ready to claim.
- **Q4, Q9, Q10 (Both Ledgers Upgraded + Deep Flexible Filtering):** Both public `السجل` and private Vault `السجل والتحليلات` upgraded to day-by-day grouped views with rich multi-axis filtering, breakthrough jump banners, previous-day delta comparison, and human-readable calculation breakdowns.
- **Q5 (Zero-Leak Privacy):** Public `السجل` keeps all Vault entries masked as `توازن داخلي` (zero habit names, zero search leakage, `assertPublicZeroLeak` enforced).
- **Q6 (Accrual Pricing Instant):** Every accrued bucket is priced using the cultivator's realm rank & Inner World landmark levels at its exact `due_at` instant.
- **Q8 (Rule Editor UX):** Percentage input for Qi (`%` of realm gap) + live integer preview at current & next realm; scaled World Essence live preview; legacy `qi_unit: 'fixed'` backups remain 100% valid.

## Global Constraints
- Single SQL Authority: explicit `WHERE` on every `UPDATE`/`DELETE`, `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))`, zero RPC function overloads, `SECURITY DEFINER SET search_path = pg_catalog, pg_temp`, `service_role`-only RPC ACLs.
- Zero `DROP` and zero `DELETE` statements in `0013` migration so `supabase_mcp` `apply_migration` applies atomically without manual SQL Editor intervention.
- Backward-compatible Zod schemas: every new field MUST provide `.default(...)` so legacy `settings_versions` / `BackupV2` / `PairedArchive` payloads parse cleanly.
- Stealth Vault Privacy: never leak habit titles, triggers, notes, or private vault strings into public `/api/ledger` responses or public search matching.
- Arabic RTL & BiDi hygiene: zero `letter-spacing` on Arabic text, zero Arabic italics, `tabular-nums`, `<bdi dir="ltr">` around signed values, percentages, dates, and ratios; `>= 44px` tap targets & `0px` horizontal overflow at `360px` mobile width; `< 600` LOC soft cap per module; strict Halal copy (no `خلق`/`يخلق`/`مخلوق`).

## Review Focus (Updated after GPT-6.3-Astra Medium Review)
1. **Apex Rank 39 (`gap_qi IS NULL`):** `internal.wave3_gap(39, scale)` returns `NULL` for `gap_qi` (`a[40]` is out of bounds). `internal.inner_demon_scaling_at` MUST fall back to `wave3_gap(38, scale).gap_qi` when `rank >= 39` so Apex cultivators never receive `0 Qi` or fail `NOT NULL` checks.
2. **Backup v2 Import Verification (`inner_demon_verify_import`):** Both `inner_demon_accrue` and `inner_demon_verify_import` MUST share the exact same pure helper `internal.inner_demon_compute_payout(...)` (and `inner_demon_crisis` verification resolves via `inner_demon_scaling_at(e.logged_at)`), while keeping `pricing_json` nullable so legacy pre-0013 backups restore cleanly.
3. **Covenant Lock Mode-Switch Safety (Immutable):** Any edit changing `qi_unit` or `essence_scaled` is treated as loosening under Covenant Lock (`inner_demon_looser = true`), and `inner_demon_tighten` preserves `p_before`'s economic configuration verbatim while queuing the mode change for 24h — keeping both helpers `IMMUTABLE` and identical in SQL & TS.
4. **Historical Inner World & Pacing Accuracy:** Reconstruct each landmark's latest `to_level` at `p_instant` via `DISTINCT ON (target_key) ... ORDER BY target_key, created_at DESC, id DESC` (returning `0` before the first upgrade, falling back to `inner_world_state` ONLY when `inner_world_upgrades` has zero landmark rows at all), and read `pacing_scale` from the `settings_versions` row effective at `p_instant`.
5. **Public Ledger Zero-Leak Sanitized Projection & Keyset Pagination:** Sanitize (`maskInnerBalance`) and exclude private audit rows BEFORE search/filtering/aggregation/pagination; resolve `projectId` filter before cursor slicing; paginate by `(effective_date DESC, id DESC)`; compute `daySummaries`, `periodTotals`, and preceding-calendar-day deltas over the full filtered dataset; enforce `assertPublicZeroLeak` on the full response.
6. **Private Ledger Balance Accuracy & Exact Day-60 Math:** Separate accrued, pending, offset-applied, minted, and reversed amounts in `inner_demon_history`; assert exact Day-60 5-seal combined daily total = **`265 Qi`** (`3 × 63 + 2 × 38` at Rank 12, `cap_mult = 5`).

---

## File Structure & Responsibility Map

| Area | File | Action | Responsibility |
|---|---|---|---|
| SQL | `supabase/migrations/0013_vault_realm_scaling_and_ledger.sql` | Create | Scaling helpers, `pricing_json` column, updated Vault functions (`validate`, `looser`, `tighten`, `accrue`, `penalty`, `crisis`, `history`, `rpc_vault_read`), idempotent seeding/backdating of all 5 seals |
| Domain | `src/domain/vault/rules.ts` | Modify | Add `qi_unit`, `essence_scaled`, calibrated `severityPreset` (Heavy/Medium/Light), scaling-aware `isVaultChangeLoosening` |
| Domain | `src/domain/vault/curve.ts` | Modify | Add `VaultScalingContext`, `resolveVaultReward`, scaling-aware `dailyRewardAtDay`, `milestoneReward`, `simulateRunExposure` |
| Domain | `src/domain/vault/penalty.ts` | Modify | Scaling-aware `calculatePenalty` |
| Domain | `src/domain/vault/contracts.ts` | Modify | Add `scaling` to `VaultSnapshot`, rich filter fields to `VaultQuerySchema` (`history`), `habitTitle`/`pricing`/`breakthroughs` to `VaultResults.history` |
| Domain | `src/domain/ledger-breakdown.ts` | Create | Pure helper: Arabic human-readable calculation breakdown for every ledger entry source + breakthrough gap explanation + day grouping merger |
| Server | `src/server/services/ledger-service.ts` | Modify | Multi-axis filtering (`sources`, `direction`, `resource`, `projectId`, `dateFrom`, `dateTo`, `search`, `breakthroughOnly`), day summaries, breakthrough chronicle enrichment, zero-leak search guard |
| Server | `src/app/api/ledger/route.ts` | Modify | Parse and pass all new filter query params to `queryLedgerFeed` |
| Types | `src/client/types/bootstrap.ts` | Modify | Add `LedgerDaySummary`, `LedgerBreakthroughBanner`, `LedgerFeedResponse`, extended `LedgerFeedItem` |
| Vault UI | `src/client/components/vault/RuleEditor.tsx` | Modify | `%` input for Qi with live current & next realm preview, scaled Essence preview, clean preset diff |
| Vault UI | `src/client/components/vault/MilestoneRows.tsx` | Modify | `%` input + live preview + scaling-aware first-record preview |
| Vault UI | `src/client/components/vault/HabitTimer.tsx` | Modify | Pass `snapshot.scaling` to `dailyRewardAtDay` + display scaling basis pill |
| Vault UI | `src/client/components/vault/RewardCurve.tsx` | Modify | Pass `snapshot.scaling` to `dailyRewardAtDay` |
| Vault UI | `src/client/components/vault/SealSettings.tsx` | Modify | Thread `scaling` prop into `RuleEditor`, `RewardCurve`, `MilestoneRows` |
| Vault UI | `src/client/components/vault/VaultDayLedger.tsx` | Create | Day-by-day Vault ledger with multi-axis filters (`كل الأختام`, kinds, status, dates, search), formula breakdowns & breakthrough jump badges |
| Vault UI | `src/client/components/vault/PrivateHistory.tsx` | Modify | Integrate `VaultDayLedger` alongside calendar/stats/curve + support "كل الأختام معاً" |
| Ledger UI | `src/client/components/ledger/LedgerFilterBar.tsx` | Create | Search, multi-select source chips, quick date presets + custom range, collapsible advanced filters (direction, resource, Toggl project, breakthrough-only) |
| Ledger UI | `src/client/components/ledger/LedgerSummaryStrip.tsx` | Create | Filtered-period KPI strip (`Qi`, `أحجار`, `جوهر`, `مساهمة`, `مدة الخلوات`, `عدد القيود`) |
| Ledger UI | `src/client/components/ledger/LedgerBreakthroughCard.tsx` | Create | Golden inline breakthrough milestone card showing rank jump & realm-gap scaling impact |
| Ledger UI | `src/client/components/ledger/LedgerEntryRow.tsx` | Create | Clean RTL entry row + human-readable Arabic formula breakdown + raw JSON toggle |
| Ledger UI | `src/client/components/ledger/LedgerDayGroup.tsx` | Create | Collapsible day card with day totals, focus duration, prev-day delta badge, inline breakthroughs & rows |
| Ledger UI | `src/client/components/ledger/LedgerView.tsx` | Modify | Slim orchestrator wiring filters, day grouping merge across pages, expand/collapse all, void dialog |
| Docs | `docs/project-state.md` | Modify | Record Wave 3 Vault Realm Scaling & Day-by-Day Rich Ledgers release |
| Tests | `tests/unit/vault-scaling.test.ts` | Create | Unit tests for realm scaling, Rank 39 apex fallback, presets, Day-60 5-seal math, Covenant loosening |
| Tests | `tests/unit/ledger-filters.test.ts` | Create | Unit tests for Arabic breakdowns, day grouping merge, breakthrough gap jump, zero-leak privacy |

---

### Task 1: SQL Migration `0013_vault_realm_scaling_and_ledger.sql` & Live 5-Seal Setup

**Files:**
- Create: `supabase/migrations/0013_vault_realm_scaling_and_ledger.sql`

**Interfaces:**
- Produces:
  - Column `internal.inner_demon_buckets.pricing_json jsonb`
  - `internal.inner_demon_scaling_at(p_instant timestamptz) RETURNS TABLE(realm_rank int, realm_gap bigint, next_realm_gap bigint, iw_levels int, realm_name_ar text)`
  - `internal.inner_demon_resolve_vector(p_vec jsonb, p_qi_unit text, p_essence_scaled boolean, p_gap bigint, p_iw_levels int) RETURNS jsonb`
  - Updated `internal.inner_demon_validate`, `internal.inner_demon_looser`, `internal.inner_demon_tighten`, `internal.inner_demon_accrue`, `internal.inner_demon_penalty`, `internal.inner_demon_crisis`, `internal.inner_demon_history`, `public.rpc_vault_read`
  - All 5 live seals (`one alpha`, `6`, `overthinking`, `anime and manga`, `music`) starting `2026-12-27T08:00:00Z` with accrued Days 1–4 + Day 3 Milestone.

- [ ] **Step 1: Author `supabase/migrations/0013_vault_realm_scaling_and_ledger.sql`**
  - Zero `DROP`, zero `DELETE`, explicit `WHERE` on every `UPDATE`, `SET search_path = pg_catalog, pg_temp` on every function.
  - `internal.inner_demon_scaling_at(p_instant)`:
    - Resolves `realm_rank` at `p_instant` from `public.breakthrough_chronicle` (latest `to_rank` with `reached_at <= p_instant`, else earliest `from_rank` with `reached_at > p_instant`, else `account_state.current_realm_rank`).
    - Reads `pacing_scale` from latest `settings_versions` (default `1`).
    - Calls `internal.wave3_gap(LEAST(38, GREATEST(1, v_rank)), v_scale)` for `realm_gap` (so Rank 39 cleanly falls back to Rank 38 gap!), and `internal.wave3_gap(LEAST(38, GREATEST(1, v_rank + 1)), v_scale)` for `next_realm_gap`.
    - Computes `iw_levels` as sum of `MAX(to_level)` per `target_key` from `public.inner_world_upgrades WHERE action_kind = 'upgrade_landmark' AND created_at <= p_instant` (falling back to current `inner_world_state.landmarks_json` sum if no upgrade rows exist).
  - `internal.inner_demon_resolve_vector(p_vec, p_qi_unit, p_essence_scaled, p_gap, p_iw_levels)`:
    - `qi`: when `p_qi_unit = 'bp'`, `ROUND((p_vec->>'qi')::numeric * p_gap / 10000)` (with floor `1` if raw `bp > 0`), else `(p_vec->>'qi')::bigint`.
    - `essence`: when `p_essence_scaled`, `ROUND((p_vec->>'essence')::numeric * (30 + p_iw_levels) / 30)` (with floor `1` if raw `essence > 0`), else `(p_vec->>'essence')::bigint`.
    - `stones` & `contribution`: unchanged integers.
  - `internal.inner_demon_accrue`: for every accrued day/milestone, resolve via `internal.inner_demon_scaling_at(instant)`, compute `ROUND(base_exact * mult)` directly from unrounded `bp * gap / 10000` (avoiding double-rounding drift with TS!), and write `pricing_json = jsonb_build_object('rank', sc.realm_rank, 'realmNameAr', sc.realm_name_ar, 'realmGap', sc.realm_gap, 'iwLevels', sc.iw_levels, 'qiUnit', qi_unit, 'qiRaw', raw_qi, 'essenceScaled', ess_scaled, 'essenceBase', raw_ess, 'mult', mult, 'recordBp', CASE WHEN bonus THEN (config->>'record_bp')::int ELSE 0 END)`.
  - `internal.inner_demon_penalty`: resolve `loss_qi` via `p_at` scaling when `qi_unit = 'bp'` (`ROUND(loss_qi_bp * sc.realm_gap / 10000)`), include `scaling` snapshot in preview digest & payload.
  - `internal.inner_demon_crisis`: resolve `crisis` vector at `p_at` scaling and store `pricing` in `events.payload`.
  - `internal.inner_demon_validate`: accept optional `qi_unit` (`'fixed'|'bp'`), optional `essence_scaled` (`boolean`), allow `qi` up to `10000` and `loss_qi` up to `10000` when `qi_unit = 'bp'`.
  - `internal.inner_demon_looser` & `internal.inner_demon_tighten`: when `qi_unit` or `essence_scaled` differs, compare resolved values at current `clock_timestamp()` scaling (`internal.inner_demon_scaling_at(now())`), and preserve `qi_unit`/`essence_scaled` in `tighten`.
  - `internal.inner_demon_history(q jsonb)`:
    - Optional `habitId` (if null, returns across ALL habits!).
    - Optional `kinds` (jsonb array of strings), `status` (`'all'|'claimed'|'pending'|'voided'`), `dateFrom` / `dateTo` (`YYYY-MM-DD`), `search` (case-insensitive match on habit title, note, trigger, mood), `includeBuckets` (default `true`).
    - Returns `events` (with `habitId`, `habitTitle`, `pricing`), `runs`, `buckets` (with `habitTitle`, `pricing`), `breakthroughs` (matching date span from `public.breakthrough_chronicle` with `fromGap`, `toGap`), and `nextCursor`.
  - `public.rpc_vault_read`: include `scaling` object in `snapshot` response; keep `REVOKE ALL` / `GRANT EXECUTE TO service_role` intact.
  - Data migration block (`DO $$ ... END $$`):
    - Update `one alpha` (if un-claimed / 0 settled buckets) to `tracked_at = '2026-12-27T08:00:00Z'`, `streak_started_at = '2026-12-27T08:00:00Z'`, `rules.starts_at = '2026-12-27T08:00:00Z'`, Heavy `%` config, and update its 10 `inner_demon_milestones` rows in-place.
    - Idempotently insert `6` (heavy), `overthinking` (heavy), `anime and manga` (medium), `music` (medium) starting `'2026-12-27T08:00:00Z'` if no active habit with that exact title exists yet.
    - Run `PERFORM internal.inner_demon_accrue(id, clock_timestamp())` across all active habits.

- [ ] **Step 2: Apply migration to live Supabase (`dlsxczjbtzykzhsiewec`) via `supabase_mcp` `apply_migration` and verify with read-only SQL**
  - Verify all 5 habits exist with `streak_started_at = 2026-12-27 08:00:00+00`, Days 1–4 + Day 3 Milestone accrued with exact Rank `10 → 11 → 12` `pricing_json`, and `service_role`-only ACLs on `rpc_vault_read`.

---

### Task 2: Domain Layer & Unit Tests (`src/domain/vault/*` + `src/domain/ledger-breakdown.ts`)

**Files:**
- Modify: `src/domain/vault/rules.ts`
- Modify: `src/domain/vault/curve.ts`
- Modify: `src/domain/vault/penalty.ts`
- Modify: `src/domain/vault/contracts.ts`
- Create: `src/domain/ledger-breakdown.ts`
- Test: `tests/unit/vault-scaling.test.ts`
- Test: `tests/unit/ledger-filters.test.ts`

**Interfaces:**
- Produces:
  - `VaultScalingContext`: `{ rank: number; realmNameAr: string; realmGap: number; nextRealmGap: number; iwLevels: number }`
  - `resolveVaultQi(rawQi: number, qiUnit: 'fixed' | 'bp', realmGap: number): number`
  - `resolveVaultEssence(rawEssence: number, essenceScaled: boolean, iwLevels: number): number`
  - `resolveVaultReward(vec: RewardVector, rules: Pick<HabitRules, 'qi_unit' | 'essence_scaled'>, scaling?: Pick<VaultScalingContext, 'realmGap' | 'iwLevels'>): RewardVector`
  - `dailyRewardAtDay(day: number, rules: HabitRules, scaling?: Pick<VaultScalingContext, 'realmGap' | 'iwLevels'>): RewardVector`
  - `milestoneReward(m: MilestoneRule, first: boolean, recordBp?: number, rules?: Pick<HabitRules, 'qi_unit' | 'essence_scaled'>, scaling?: Pick<VaultScalingContext, 'realmGap' | 'iwLevels'>): RewardVector`
  - `calculatePenalty(rules: HabitRules, qi: number, stones: number, floorQi: number, event, scaling?: Pick<VaultScalingContext, 'realmGap'>)`
  - `describeLedgerEntryBreakdown(item: LedgerFeedItem): BreakdownLine[]`
  - `groupLedgerByDay(items: LedgerFeedItem[], breakthroughs: LedgerBreakthroughBanner[], daySummaries: LedgerDaySummary[]): LedgerDayBucket[]`

- [ ] **Step 1: Write failing unit tests in `tests/unit/vault-scaling.test.ts` and `tests/unit/ledger-filters.test.ts`**
  - Pin exact Rank 10 (`2,100`), Rank 11 (`2,300`), Rank 12 (`2,500`), Rank 39 (`5,600`) Qi & Essence scaling, unrounded `bp * gap * mult / 10000` parity with SQL, Heavy/Medium presets, Day-60 5-seal combined daily total (~263 Qi at Rank 12), legacy `qi_unit: 'fixed'` parse compatibility, Covenant loosening detection on `fixed → bp`, Arabic breakdown lines for Toggl/Shop/Mohasba/Sect/Tribulation/InnerBalance (zero leak!), and multi-page day merging.
- [ ] **Step 2: Run Vitest to confirm tests fail**
  - Run: `npx vitest run tests/unit/vault-scaling.test.ts tests/unit/ledger-filters.test.ts`
- [ ] **Step 3: Implement domain changes in `rules.ts`, `curve.ts`, `penalty.ts`, `contracts.ts`, and `ledger-breakdown.ts`**
- [ ] **Step 4: Run Vitest and verify all tests pass**
  - Run: `npx vitest run tests/unit/vault-scaling.test.ts tests/unit/ledger-filters.test.ts`

---

### Task 3: Main Ledger Server API (`src/server/services/ledger-service.ts`, `src/app/api/ledger/route.ts`, `src/client/types/bootstrap.ts`)

**Files:**
- Modify: `src/server/services/ledger-service.ts`
- Modify: `src/app/api/ledger/route.ts`
- Modify: `src/client/types/bootstrap.ts`

**Interfaces:**
- Consumes: `maskInnerBalance`, `assertPublicZeroLeak`, `maskedTitles`, `CANONICAL_REALMS` / `realm_definitions`
- Produces:
  - `GET /api/ledger?filter=&sources=&direction=&resource=&projectId=&dateFrom=&dateTo=&search=&breakthroughOnly=&cursor=&limit=`
  - `LedgerFeedResponse`: `{ items: LedgerFeedItem[]; breakthroughs: LedgerBreakthroughBanner[]; daySummaries: LedgerDaySummary[]; availableProjects: LedgerProjectRef[]; periodTotals: LedgerPeriodTotals; nextCursor: string | null }`

- [ ] **Step 1: Extend `src/client/types/bootstrap.ts` with `LedgerDaySummary`, `LedgerBreakthroughBanner`, `LedgerPeriodTotals`, `LedgerFeedResponse`**
- [ ] **Step 2: Upgrade `queryLedgerFeed` in `src/server/services/ledger-service.ts`**
  - Support backward-compatible `filter` AND rich multi-axis filters (`sources[]`, `direction`, `resource`, `projectId`, `dateFrom`, `dateTo`, `search`, `breakthroughOnly`).
  - Zero-leak guarantee: when `search` is set, NEVER filter raw `inner_balance` `title`/`metadata_json` in SQL; match `inner_balance` rows ONLY if `search` matches a safe public masked title (`توازن داخلي`, etc.), and run `maskInnerBalance` before returning.
  - Fetch `breakthrough_chronicle` entries in the returned date span (or all matching `dateFrom`/`dateTo` when `breakthroughOnly = true`), enrich each with `from_gap`, `to_gap`, `gap_change_pct` using `realm_definitions` + `pacing_scale`.
  - Compute `daySummaries` (per `effective_date`: `qi_in`, `qi_out`, `qi_net`, `stones_in`, `stones_out`, `stones_net`, `essence_net`, `contribution_net`, `focus_seconds`, `entry_count`, `prev_day_qi_net`, `qi_delta_pct_vs_prev`, `has_breakthrough`) and `periodTotals` over the filtered day span, plus `availableProjects` from `toggl_projects`.
- [ ] **Step 3: Wire all new query params in `src/app/api/ledger/route.ts`**
- [ ] **Step 4: Run `npm run typecheck` and `npm run test:unit`**

---

### Task 4: Vault UI — Percentage Rule Editor, Live Realm Previews & Day-by-Day Private Ledger

**Files:**
- Modify: `src/client/components/vault/RuleEditor.tsx`
- Modify: `src/client/components/vault/MilestoneRows.tsx`
- Modify: `src/client/components/vault/HabitTimer.tsx`
- Modify: `src/client/components/vault/RewardCurve.tsx`
- Modify: `src/client/components/vault/SealSettings.tsx`
- Modify: `src/client/components/vault/PenaltySheet.tsx`
- Create: `src/client/components/vault/VaultDayLedger.tsx`
- Modify: `src/client/components/vault/PrivateHistory.tsx`

**Interfaces:**
- Consumes: `session.snapshot.scaling`, `dailyRewardAtDay`, `milestoneReward`, `resolveVaultReward`, `session.read({ op: 'history', ... })`

- [ ] **Step 1: Upgrade `RuleEditor.tsx`, `MilestoneRows.tsx`, `SealSettings.tsx`, `HabitTimer.tsx`, `RewardCurve.tsx`, `PenaltySheet.tsx`**
  - When `rules.qi_unit === 'bp'`, render Qi inputs in `%` (step `0.01`, value `rawBp / 100`, label `تشي (% من فجوة المرتبة)`) with live preview pill beside each field (`= 13 الآن · 14 بالمرتبة التالية`).
  - Show scaled World Essence preview (`2 أساسي × 1.47 = 3 الآن`).
  - Thread `session.snapshot.scaling` into `HabitTimer`, `RewardCurve`, `RuleEditor`, `MilestoneRows`, `PenaltySheet` so every displayed integer matches SQL 100%.
- [ ] **Step 2: Create `src/client/components/vault/VaultDayLedger.tsx` (`< 400 LOC`)**
  - Supports `habitId: string | null` (`null` = **كل الأختام معاً**).
  - Rich filter bar: Seal selector (`كل الأختام` + each seal), kind filter chips (`الكل`, `يومي`, `أهداف`, `صدّ هجمة`, `انزلاق`, `انتكاسة`, `تعافٍ`), bucket claim status (`الكل`, `مستلم`, `بانتظار الاستلام`), quick date presets (`7 أيام`, `30 يوم`, `هذا الشهر`, `الكل`) + custom `dateFrom`/`dateTo`, text search.
  - Groups buckets + events by local date (`YYYY-MM-DD`), shows daily resource totals, inline breakthrough banners (`⚡ اخترقت للمرتبة X ← ارتفعت الأرقام تلقائياً`), and per-row exact formula breakdown (`اليوم 3 · ×1.06 · فجوة المرتبة 12 (2,500) · 0.50% = +13 Qi`).
- [ ] **Step 3: Integrate `VaultDayLedger` into `PrivateHistory.tsx`**
  - Add «كل الأختام معاً» option in the top selector; when a single seal is selected, show stats + calendar + curve + `VaultDayLedger`; when «كل الأختام» is selected, show unified `VaultDayLedger` across all seals immediately!

---

### Task 5: Main Ledger UI — Comprehensive Day-by-Day Timeline & Flexible Filters

**Files:**
- Create: `src/client/components/ledger/LedgerFilterBar.tsx`
- Create: `src/client/components/ledger/LedgerSummaryStrip.tsx`
- Create: `src/client/components/ledger/LedgerBreakthroughCard.tsx`
- Create: `src/client/components/ledger/LedgerEntryRow.tsx`
- Create: `src/client/components/ledger/LedgerDayGroup.tsx`
- Modify: `src/client/components/ledger/LedgerView.tsx`

**Interfaces:**
- Consumes: `GET /api/ledger`, `describeLedgerEntryBreakdown`, `groupLedgerByDay`, `BalanceDeltaRow`, `AppDialog`

- [ ] **Step 1: Create `LedgerFilterBar.tsx`, `LedgerSummaryStrip.tsx`, `LedgerBreakthroughCard.tsx`, `LedgerEntryRow.tsx`, `LedgerDayGroup.tsx`**
  - Every module `< 350 LOC`, clean RTL BiDi (`<bdi dir="ltr">`, `tabular-nums`, zero Arabic letter-spacing), `>= 44px` tap targets, `0px` horizontal overflow at `360px` mobile.
  - `LedgerFilterBar`: instant debounced search, multi-select source chips (plus quick `سجل التدقيق` mode), quick date presets (`اليوم`, `7 أيام`, `30 يوم`, `هذا الشهر`, `الكل`) + custom date range pickers, collapsible advanced filter panel (`الاتجاه: الكل / مكاسب / خصم وإنفاق`, `المورد: الكل / تشي / أحجار / جوهر / مساهمة`, `مشروع Toggl`, `أيام الاختراق فقط`, clear-all button with active count badge).
  - `LedgerDayGroup`: day header with Arabic date, daily net pills, focus time, comparison vs previous day (`↑ +18% Qi عن اليوم السابق`), expand/collapse (today & yesterday open by default + global expand/collapse all toggle).
  - `LedgerEntryRow`: crisp visual hierarchy + expandable **human-readable Arabic calculation breakdown** + optional raw JSON drawer.
- [ ] **Step 2: Refactor `LedgerView.tsx` (`< 350 LOC`) to orchestrate all filters, multi-page day merging, and manual-void dialog**
- [ ] **Step 3: Verify `npm run typecheck`, `npm run test:unit`, and `npx eslint` on all touched files**

---

### Task 6: Docs Sync, Neon High Review, Git Commit/Push & Live VPS Deploy

**Files:**
- Modify: `docs/project-state.md`

- [ ] **Step 1: Update `docs/project-state.md` with `0013_vault_realm_scaling_and_ledger.sql` and new Ledger / Vault features**
- [ ] **Step 2: Run full verification suite**
  - `npm run typecheck`
  - `npm run test:unit`
  - `npx eslint` on all touched TS/TSX files
- [ ] **Step 3: Run 1 single post-implementation review pass with `gemini-4-neon-high` (`swarm`), kill immediately, fix valid findings, re-verify**
- [ ] **Step 4: Commit & push to `origin/main` (Conventional Commit, zero secrets) and deploy to Oracle VPS (`https://cult.medolingo.me`), verifying `/api/health` and live DB state**
