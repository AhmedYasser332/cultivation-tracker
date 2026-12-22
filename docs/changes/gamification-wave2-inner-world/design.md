# Technical Design (Mini-RFC): Gamification Wave 2

- **Track ID:** `lane3-gamification-wave2-inner-world`
- **ADR:** [ADR-003-wave2-inner-world-gates-and-economy.md](../../baseline/adrs/ADR-003-wave2-inner-world-gates-and-economy.md)
- **Migration:** `supabase/migrations/0005_inner_world_wave2.sql`

---

## 1. Database Schema & Migration (`0005_inner_world_wave2.sql`)

### 1.1 New Tables, Explicit ACLs & RLS (Service-Role Only)
```sql
CREATE TABLE IF NOT EXISTS public.inner_world_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  landmarks_json JSONB NOT NULL DEFAULT '{
    "sanctuary_gardens": 0,
    "spirit_vein_nexus": 0,
    "astral_law_observatory": 0,
    "soul_anchor_pavilion": 0,
    "cellular_star_net": 0,
    "law_equilibrium_dome": 0
  }'::jsonb,
  fledgling_color_level SMALLINT DEFAULT NULL
    CHECK (fledgling_color_level IS NULL OR (fledgling_color_level BETWEEN 1 AND 8)),
  immortal_potential_tier SMALLINT DEFAULT NULL
    CHECK (immortal_potential_tier IS NULL OR (immortal_potential_tier BETWEEN 1 AND 9)),
  preferred_unit_mode TEXT NOT NULL DEFAULT 'cosmic'
    CHECK (preferred_unit_mode IN ('cosmic', 'scientific')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.inner_world_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.inner_world_upgrades (
  id BIGSERIAL PRIMARY KEY,
  action_kind TEXT NOT NULL CHECK (action_kind IN ('upgrade_landmark', 'refine_fledgling', 'refine_immortal')),
  target_key TEXT NOT NULL,
  from_level SMALLINT NOT NULL,
  to_level SMALLINT NOT NULL,
  essence_cost INTEGER NOT NULL CHECK (essence_cost >= 0),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.inner_world_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inner_world_upgrades ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.inner_world_state, public.inner_world_upgrades FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.inner_world_state, public.inner_world_upgrades TO service_role;
REVOKE ALL ON SEQUENCE public.inner_world_upgrades_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.inner_world_upgrades_id_seq TO service_role;
```

### 1.2 Additive Columns on `public.seclusion_blocks`
```sql
ALTER TABLE public.seclusion_blocks
  ADD COLUMN IF NOT EXISTS inner_world_qi_bonus_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS inner_world_stone_bonus_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS elixir_qi_cap INTEGER DEFAULT NULL;
```
**Why these 3 columns?** Pinning `inner_world_qi_bonus_pct`, `inner_world_stone_bonus_pct`, and `elixir_qi_cap` per block guarantees that upgrading an Inner World landmark or later editing `pavilion.meridian_elixir_qi_cap` NEVER retroactively re-scores historical or existing mutable blocks.

### 1.3 Internal SQL Helpers & Updated RPCs (Zero Overloaded Signatures + Explicit Grants)
Every modified RPC whose parameter list changes MUST `DROP FUNCTION IF EXISTS` the exact old Wave 1 signature before `CREATE OR REPLACE FUNCTION`, and MUST include explicit `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION ... TO service_role;`. Every `UPDATE`/`DELETE` carries an explicit `WHERE` clause (ADR-001). Every `cumulative_qi`, `stone_balance`, and `credit_balance` mutation occurs strictly via `INSERT INTO public.ledger_entries` (ADR-002).

1. **`internal.compute_inner_world_passives(p_rank INTEGER, p_dao_heart NUMERIC, p_tribulation_active BOOLEAN, p_landmarks JSONB)`**
   - Pure deterministic SQL mirror of `src/domain/inner-world.ts` (`computeInnerWorldPassives`), returning:
     - `total_qi_bonus_pct NUMERIC(5,2)` (`0..8.00`)
     - `total_stones_bonus_pct NUMERIC(5,2)` (`0..5.00`)
     - `total_essence_bonus_pct NUMERIC(5,2)` (`0..30.00`)
     - `tribulation_relief_pct NUMERIC(5,2)` (`0..15.00`)
     - `sect_contribution_bonus_pct NUMERIC(5,2)` (`0..10.00`)
     - `dao_cap_bonus_pct NUMERIC(5,2)` (`0..5.00`)
   - Cross-checked against TypeScript across ranks `1, 7, 12, 13, 14, 19, 22, 23, 33, 39` and landmark levels `0..5` in verification.
2. **`internal.compute_effective_dao_heart(p_acct, p_cfg, p_today_iso)` (Updated):**
   - Reads `law_equilibrium_dome` level from `public.inner_world_state WHERE id = 1` and clamps `effective_max_bonus = LEAST(25, base_max_bonus + LEAST(5, dome_lv))`.
3. **`internal.reconcile_toggl_blocks(...)` & `public.rpc_resolve_quarantine(...)` (Updated):**
   - Computes `v_iw := internal.compute_inner_world_passives(...)` once per sync.
   - `tmp_mutable_seclusion_snap` explicitly captures `inner_world_qi_bonus_pct`, `inner_world_stone_bonus_pct`, and `elixir_qi_cap` alongside `dao_heart_bonus_pct` and `qi_multiplier`.
   - New blocks use current `v_iw`; existing mutable predecessors keep their pinned `inner_world_qi_bonus_pct`, `inner_world_stone_bonus_pct`, and `elixir_qi_cap`.
   - **Strict Elixir Cap Pinning:** Write `elixir_qi_cap = NULL` whenever `v_qi_mult <= 1.000`, and pin `COALESCE(v_pred_elixir_cap, v_cfg_elixir_cap)` strictly when `v_qi_mult > 1.000` (so a normal block that later activates an elixir never inherits a stale pre-activation cap).
   - **Post-Bonus Hard Cap for Meridian Elixir (Exact match to `FR-W2-09` & HUD math):**
     ```sql
     v_normal_qi := ROUND(v_base_qi * (1.0 + (v_bonus + v_iw_qi_bonus) / 100.0))::BIGINT;
     v_elixir_extra := CASE
       WHEN v_qi_mult > 1.000 THEN LEAST(COALESCE(v_pinned_elixir_cap, v_cfg_elixir_cap)::BIGINT, ROUND(v_normal_qi * (v_qi_mult - 1.000))::BIGINT)
       ELSE 0
     END;
     v_target_qi := v_normal_qi + v_elixir_extra;
     v_target_stones := ROUND((v_blk ->> 'target_stones')::NUMERIC * (1.0 + v_iw_stone_bonus / 100.0))::BIGINT;
     ```
   - `INSERT ... ON CONFLICT (block_key) DO UPDATE` explicitly persists `inner_world_qi_bonus_pct`, `inner_world_stone_bonus_pct`, and `elixir_qi_cap`.
   - `rpc_resolve_quarantine` (`p_is_late = true` branch) also computes and applies `v_iw.total_qi_bonus_pct` and `v_iw.total_stones_bonus_pct` and stores them on the late-approved `seclusion_blocks` row.
4. **`public.rpc_upgrade_inner_world_landmark(p_landmark_id TEXT, p_today_iso DATE, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT)`:**
   - Acquires `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))`, checks `internal.check_idempotency`.
   - Server-authoritative unlock rank & 5-level cost schedule lookup in SQL (validated against the 6 canonical landmark IDs, cross-checked by TS↔SQL parity test).
   - Validates `current_realm_rank >= unlock_rank` (`403 RANK_LOCKED`), `cur_lv < 5` (`409 LIMIT_REACHED`), `world_essence >= cost` (`402 INSUFFICIENT_ESSENCE`).
   - Atomically deducts `world_essence` (`UPDATE public.account_state ... WHERE id = 1`), increments `landmarks_json[p_landmark_id]` (`UPDATE public.inner_world_state ... WHERE id = 1`), inserts audit rows into `inner_world_upgrades` & `audit_log`, recomputes `dao_heart_bonus_pct` when `law_equilibrium_dome` is upgraded strictly via `internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso)` (preserving any active `dao_heart_tribulation_debuff` and `dao_heart_incense_bonus`), and stores idempotency response.
5. **`public.rpc_refine_foundation(p_gate TEXT, p_target_level SMALLINT, p_eligible_max_level SMALLINT, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT)`:**
   - Acquires `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))`, checks idempotency.
   - **Strict Server-Only Trust Boundary:** HTTP routes MUST NEVER accept `eligible_max_level`, `fledgling_color_level`, or `immortal_potential_tier` from the client request body; `inner-world-service.ts` and `breakthrough-service.ts` always compute `eligible_max_level` authoritatively from live Postgres metrics.
   - **Three-Valued SQL `NULL` Guard:** Explicitly check `IF v_cur_level IS NULL THEN RETURN 409 ALREADY_UNLOCKED; END IF;` BEFORE any numeric comparison (`p_target_level <= v_cur_level`) or subtraction so legacy/restored `NULL` rows can never produce `NULL` cost or bypass essence checks.
   - **Strictly Server-Computed Cost (no caller-supplied cost):** Reads `refine_cost_per_delta_fledgling` (default `150`) or `refine_cost_per_delta_immortal` (default `250`) from `settings_versions`, enforcing `v_unit_cost := GREATEST(1, ...)`, and computes `v_cost := (p_target_level - v_cur_level) * v_unit_cost`.
   - Validates `p_gate IN ('fledgling', 'immortal')`, required rank (`>= 23` / `>= 33`), `p_eligible_max_level BETWEEN 1 AND (8|9)`, `p_target_level BETWEEN 1 AND p_eligible_max_level`, `p_target_level > v_cur_level`, and `world_essence >= v_cost` (`402 INSUFFICIENT_ESSENCE`).
   - Atomically deducts `world_essence`, updates `inner_world_state` (`WHERE id = 1`), logs to `inner_world_upgrades` & `audit_log`, stores idempotency response.
6. **`public.rpc_breakthrough(p_expected_rank INTEGER, p_claim_all BOOLEAN, p_today_iso DATE DEFAULT CURRENT_DATE, p_fledgling_color_level SMALLINT DEFAULT NULL, p_immortal_potential_tier SMALLINT DEFAULT NULL)` (Updated):**
   - Drops old 3-arg signature (`DROP FUNCTION IF EXISTS public.rpc_breakthrough(INTEGER, BOOLEAN, DATE);`) and creates this 5-arg signature with `DEFAULT NULL` on args #4 and #5 so zero-downtime callers passing the original 3 named parameters continue working during container rollout. Grants `EXECUTE` strictly to `service_role`.
   - **In-Loop Gate Enforcement (prevents `p_claim_all` leapfrog bugs & partial-rollback traps):**
     - Load `v_eff_fledgling := inner_world_state.fledgling_color_level`, `v_eff_immortal := inner_world_state.immortal_potential_tier`, and `v_gates_enabled := COALESCE((v_cfg #>> '{inner_world,foundation_gates_enabled}')::BOOLEAN, true)`.
     - Inside the `WHILE` rank-advancement loop checking `v_next_rank := v_target_rank + 1`:
       - When `v_gates_enabled` and `v_next_rank = 23`: if `p_fledgling_color_level IS NULL OR NOT (p_fledgling_color_level BETWEEN 1 AND 8)`: return `400 VALIDATION_ERROR` **only** if `v_target_rank = v_from_rank`, otherwise set `v_blocked_reason := 'fledgling_color_required'` and `EXIT` cleanly (committing earlier ranks). Else set `v_eff_fledgling := p_fledgling_color_level`.
       - When `v_gates_enabled` and `v_next_rank BETWEEN 26 AND 32`: compute `v_fledgling_cap` (`1→25, 2→26, 3→27, 4→28, 5→29, 6→30, 7→31, 8→39`; `NULL` legacy = `39`). If `v_next_rank > v_fledgling_cap`, set `v_blocked_reason := 'fledgling'` and `EXIT` the loop (clamping multi-rank ascent cleanly at the ceiling; return `403 HORIZON_LOCKED` only if `v_target_rank = v_from_rank`).
       - When `v_gates_enabled` and `v_next_rank = 33`: require `COALESCE(v_eff_fledgling, 8) = 8` (else set `v_blocked_reason := 'fledgling_blood_red_required'` and `EXIT`); if `p_immortal_potential_tier IS NULL OR NOT (p_immortal_potential_tier BETWEEN 1 AND 9)`: return `400 VALIDATION_ERROR` **only** if `v_target_rank = v_from_rank`, otherwise set `v_blocked_reason := 'immortal_potential_required'` and `EXIT` cleanly (e.g., advancing `22→32` cleanly without rolling back!). Else set `v_eff_immortal := p_immortal_potential_tier`.
       - When `v_gates_enabled` and `v_next_rank BETWEEN 34 AND 39`: compute `v_immortal_cap` (`1..3→33, 4→34, 5→35, 6→36, 7→37, 8→38, 9→39`; `NULL` legacy = `39`). If `v_next_rank > v_immortal_cap`, set `v_blocked_reason := 'immortal'` and `EXIT`.
     - Persist `fledgling_color_level = v_eff_fledgling` whenever `v_from_rank < 23 AND v_target_rank >= 23`, and `immortal_potential_tier = v_eff_immortal` whenever `v_from_rank < 33 AND v_target_rank >= 33`, recording both in `breakthrough_chronicle.metadata_json`.
     - Multiply breakthrough `world_essence` reward by `ROUND(v_base_essence * (1.0 + v_iw.total_essence_bonus_pct / 100.0))::INTEGER`.
7. **Single SQL Mutation Point for `rpc_claim_sect_mission` & `rpc_record_tribulation` (Zero Double Application):**
   - `rpc_claim_sect_mission`: SQL applies `ROUND(p_contribution * (1.0 + v_iw.sect_contribution_bonus_pct / 100.0))::INTEGER` and `ROUND(p_essence * (1.0 + v_iw.total_essence_bonus_pct / 100.0))::INTEGER`. `sect-service.ts` passes un-multiplied base rewards to SQL and computes passive-adjusted previews for UI display only.
   - `rpc_record_tribulation`: SQL applies `v_relief_mult := 1.0 - (v_iw.tribulation_relief_pct / 100.0)` to `p_requested_stone_penalty`, `p_requested_qi_penalty`, and `p_dao_heart_debuff` (`ROUND(...)::INTEGER` / `ROUND(..., 2)`) BEFORE applying safe clamps (`stone_balance >= 0`, `cumulative_qi >= current_realm_floor`). `tribulation-service.ts` passes pre-relief penalties to SQL and uses `tribulation_relief_pct` strictly for UI preview.
8. **`public.rpc_export_backup` & `public.rpc_restore_backup` (Full Parity & Safe Singleton Restore):**
   - `rpc_export_backup` exports `inner_world_state` and `inner_world_upgrades`.
   - `rpc_restore_backup`:
     - Empty-workspace guard checks `EXISTS (SELECT 1 FROM public.inner_world_upgrades)` and checks whether `inner_world_state` has been mutated (non-zero landmark or non-null gate), NEVER failing on the migration-seeded default `id = 1` row.
     - Restores `inner_world_state` via `INSERT ... ON CONFLICT (id) DO UPDATE` (when present in backup; keeps clean default for v1/Wave-1 backups).
     - Restores `inner_world_upgrades` and resets its sequence: `PERFORM setval(pg_get_serial_sequence('public.inner_world_upgrades', 'id'), COALESCE((SELECT MAX(id) FROM public.inner_world_upgrades), 1), EXISTS (SELECT 1 FROM public.inner_world_upgrades));`.
     - Restores `seclusion_blocks.inner_world_qi_bonus_pct`, `inner_world_stone_bonus_pct` (`COALESCE(..., 0)`), and `elixir_qi_cap` (`NULLIF(..., '')::INTEGER`).

---

## 2. Domain, Server & Cooling-Off Architecture

### 2.1 Modules (Modular <= 600 LOC Soft Cap)
- `src/domain/inner-world.ts`: Landmark catalog, Custom Cultivation Cosmic Units (`formatCosmicScale`, `formatScientificExact`), 39-rank dual-domain simulation, Cultivator Census Pyramid, Three-Path Equilibrium, `computeInnerWorldPassives`, Fledgling 8-Color & Immortal Potential 1–9 eligibility + horizon ceiling functions.
- `src/server/services/inner-world-service.ts`: Hydrates live productivity metrics for `evaluateFoundationEligibility` (PB block, `>= 2h` count, 7d Dao Heart avg, clean tribulation streak), exposes `getInnerWorldSnapshot()`, `upgradeLandmark()`, `refineFoundation()`, and `setPreferredUnitMode()`.
- `src/domain/validation.ts` (`SettingsConfigSchema` & `BackupDocumentSchema`): **Every** new Wave 2 field (`inner_world`, `pavilion.meridian_elixir_qi_cap`, `sect.heavy_project_min_weight`) MUST carry an explicit `.default(...)` in `SettingsConfigSchema` so historical `settings_versions` rows (`v1..v33`) and the pre-v34 container-swap window parse cleanly without validation errors.
- **Cross-Surface Dao Heart Cap Parity:** Every TypeScript callsite invoking `applyDaoHeartModifiers` (including `src/server/connectors/timestripe.ts`, `src/app/api/hud/config/route.ts`, `src/server/services/bootstrap-service.ts`, `src/server/services/sect-service.ts`, `src/server/services/breakthrough-service.ts`, `src/server/connectors/mohasba.ts`) MUST pass `effectiveMaxBonusPct = Math.min(25, cfg.mohasba.max_dao_heart_bonus_pct + daoCapBonusPct)` matching SQL `internal.compute_effective_dao_heart`.
- `src/domain/cooling-off.ts`: Guards **every** loosening Wave 2 lever through the 24-hour cooling-off queue (`internal.promote_due_pending_settings()` verified in `0001_initial.sql:467-468` to handle nested dotted keys via `string_to_array` + `jsonb_set_deep`):
  - Lowering any `pavilion.items.<id>.cost_stones` or raising `pavilion.meridian_elixir_qi_cap`
  - Weakening `tribulation` (`enabled: true→false`, lowering `daily_min_minutes`, adding any new rest day via **set-difference** `proposed.some(d => !old.includes(d))` — keeping `old ∩ proposed` immediately and queuing `proposed` so `[5] → [6]` day-swaps cannot dodge penalties! — lowering `max_stone_penalty` / `max_qi_penalty` / `max_dao_heart_debuff`)
  - Lowering `sect.heavy_project_min_weight`
  - Disabling `inner_world.foundation_gates_enabled`, lowering any `inner_world.foundation.*` eligibility threshold, or lowering `inner_world.refine_cost_per_delta_*`.
- `src/server/connectors/timestripe.ts`:
  - Loads `activeVersion.config_json` and checks `if (!cfg.timestripe.enabled) return { status: 'ok', fetchedCount: 0, qiDelta: 0, stoneDelta: 0 }` **FIRST** (before inspecting `!stored`).
  - Only when `cfg.timestripe.enabled === true && !stored`, returns `{ status: 'needs_reconnect', fetchedCount: 0, qiDelta: 0, stoneDelta: 0, errorCode: 'TIMESTRIPE_SECRET_MISSING', errorMessage: '...' }` (`public.sync_runs.status` already includes `'needs_reconnect'` in `0001_initial.sql:300`).
  - Queries `${TIMESTRIPE_API_BASE}/goals/?space_id=${encodeURIComponent(spaceId)}&checked=true&limit=100&sort=-modified_datetime`.
  - Strict `resolveTimestripeNextUrl(rawNext, currentRequestUrl)`: resolves relative AND query-relative (`"?page=2"`) URLs against the **current request URL (`currentRequestUrl`)** (never bare `/api/v3/` which would drop `goals/`!), requires `url.hostname === 'timestripe.com'`, `url.port === ''`, `url.username === ''`, `url.password === ''`, `url.pathname.startsWith('/api/v3/')`, and `url.protocol === 'https:' || url.protocol === 'http:'` (upgrading `http:` → `https:` ONLY after host/port/userinfo validation; rejecting protocol-relative external hosts).

### 2.2 Modular UI & Bounded 3D Stage Budget (`src/client/components/inner-world/`)
- `InnerWorld3DStage.tsx` (delegated to **Codex `gpt-6.3-astra` high** via `codex-delegate` during `implement`):
  - **Strict Renderer & Bundle Budget:** Zero heavy external 3D npm libraries (no `three` / `@react-three/fiber` bloat); pure self-contained HTML5 `<canvas>` (2D/WebGL2 progressive) + volumetric 3D-shaded SVG + CSS 3D perspective rig, dynamically imported with `next/dynamic(..., { ssr: false })`, `<= 35 KB` gzipped chunk, `devicePixelRatio <= 2`, `requestAnimationFrame` auto-paused when `document.hidden`, static high-craft fallback under `prefers-reduced-motion: reduce`, zero audio, zero overflow at `360px`.
  - Visual features: sculpted 3D meditating cultivator (`w01` silhouette upgraded), living cosmos sphere inside Dantian, distinct visual change at every rank (`1..39`) + pivotal milestone bursts (`7, 13, 14, 17, 19, 20, 22, 23, 33, 39`), 50T cellular star-net at Rank 13+, exclusive Rank 23+ Fledgling 8-color spectral tails (`w07`), exclusive Rank 33+ Immortal Potential 9-star crown arc, Dao Heart weather & Tribulation storm lightning.
- `InnerWorldView.tsx`, `InnerWorldBalancePanel.tsx`, `InnerWorldCosmicLedger.tsx`, `InnerWorldLandmarksGrid.tsx`: each `<= 450` LOC, full 12-theme WCAG AA contrast (`210/210`), Desktop + `360px` mobile parity.

---

## 3. Native Toggl Track Chrome Extension (`extensions/toggl-seclusion-hud/`)
- `content/toggl-hud.js`:
  - `findHeaderDockAnchor()`: inserts inline horizontal Shadow-DOM strip directly below Toggl's `Today / WEEK TOTAL` subheader row (with slim top-dock fallback on non-Timer views and throttled `500ms` MutationObserver re-attach).
  - `detectTogglTheme()`: computes luminance of Toggl body/header background to switch `.theme-light` / `.theme-dark` natively.
  - `detectTogglProjectName(searchRoot, hudConfig)`: scoped strictly to the active timer bar container, strips leading bullet glyphs (`•`, `●`, `·`) and whitespace, and requires **exact case-insensitive normalized match** (never substring `.includes()`) against `hudConfig.toggl_projects` before falling back to `[data-testid*="project" i]`.
  - `DOM_DEBOUNCE_TICKS = 3`: requires 3 consecutive identical `running` ticks before dispatching state-change heartbeats to SW, while keeping the displayed live timer immediately synced to `rawStartMs` so the user sees zero 3-second UI freeze.
- `background/service-worker.js`:
  - Rejects stitch carryover if prior segment `< 10s` OR if same-timer flicker reload is detected (`Math.abs(incomingRawStartMs - lastStopped.rawStartMs) < 5_000 || incomingRawStartMs < lastStopped.stoppedAtMs - 2_000`), accommodating `1–2s` local clock skew on genuine fast stop+restart micro-breaks while eliminating phantom `+00:02:45` carryovers.
- `shared/seclusion-math.js`:
  - Mirrors exact server post-bonus capped Meridian Elixir (`LEAST(cap, ROUND(normalQi * 0.25))`) and Inner World Qi/Stone bonus percentages.

---

## 4. Zero-Downtime Rollout & Verification Plan
1. **Unit & Parity Tests (`npm run test:unit`):**
   - `tests/unit/inner-world.test.ts`: Cosmic units (`10^3..10^48`), dual-domain 39-rank progression, hard-capped Living Yield, Foundation Eligibility (`1..8` & `1..9`), Horizon Ceilings, Halal lore check.
   - **TS↔SQL Parity Check:** Verify BOTH `internal.compute_inner_world_passives` outputs (`<= 0.01` delta across ranks `1, 7, 12, 13, 14, 19, 22, 23, 33, 39` and landmark levels `0..5`) AND the 6-landmark unlock-rank / 5-level cost schedule in SQL match `src/domain/inner-world.ts` identically against live Postgres.
   - `tests/unit/timestripe-connector.test.ts`, `tests/unit/economy-calibration.test.ts`, `tests/unit/hud-math.test.ts`.
2. **Safe Production Rollout Order (Zero Gap / Idempotent `v34`):**
   - Pre-flight check on Supabase: confirm zero mutable `seclusion_blocks` carry `qi_multiplier > 1.000` and check `pending_settings_changes` for any conflicting calibrated keys (`pavilion.items.meridian_elixir.cost_stones`, `pavilion.items.seclusion_leave_talisman.cost_stones`, `tribulation.*`, `sect.heavy_project_min_weight`) — explicitly resolve/cancel conflicting rows before v34 so 24h auto-promotion cannot overwrite Wave 2 defaults.
   - Apply `0005_inner_world_wave2.sql` (backward-compatible default parameters on `rpc_breakthrough` keep the running Wave 1 container healthy during the swap).
   - Build & swap Docker container on Oracle VPS (`ssh vps`, `/srv/cultivation`); all new Wave 2 `SettingsConfigSchema` fields carry `.default(...)` so pre-v34 `v33` parses cleanly during swap.
   - Apply idempotent `settings_versions` upgrade (`WHERE NOT EXISTS` by `change_summary = 'wave2_economy_and_inner_world_defaults'`), merging Wave 2 calibrated defaults onto latest `config_json` while strictly preserving all 53 Mohasba rules, 5 Toggl weights, and Novel Gate prices (`20/95/185`).
   - Verify live HTTPS endpoints + Desktop/`360px` visual QA.
