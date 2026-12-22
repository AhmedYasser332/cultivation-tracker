-- ============================================================================
-- Migration 0005: Gamification Wave 2 — Interactive Inner World, Foundation
-- Gates, Hard-Capped Living Yield, Post-Bonus Meridian Elixir Cap & Backup Parity
-- ============================================================================
-- Invariants upheld:
--   - ADR-001: Every UPDATE/DELETE carries an explicit WHERE clause.
--   - ADR-002: cumulative_qi / stone_balance / credit_balance mutate ONLY via
--              INSERT INTO public.ledger_entries trigger; world_essence never
--              converts into Spirit Stones.
--   - ADR-003: Single SQL mutation point for passives; zero overloaded RPC
--              signatures; explicit RLS + service_role ACLs.
-- ============================================================================

-- 1. New Inner World Tables & Explicit ACLs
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

-- 2. Additive Pinning Columns on seclusion_blocks & breakthrough_chronicle
ALTER TABLE public.seclusion_blocks
  ADD COLUMN IF NOT EXISTS inner_world_qi_bonus_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS inner_world_stone_bonus_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS elixir_qi_cap INTEGER DEFAULT NULL;

ALTER TABLE public.breakthrough_chronicle
  ADD COLUMN IF NOT EXISTS metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb;

-- 3. Pure Deterministic SQL Helper: internal.compute_inner_world_passives
-- Exact mathematical mirror of src/domain/inner-world.ts (computeInnerWorldPassives).
CREATE OR REPLACE FUNCTION internal.compute_inner_world_passives(
  p_rank INTEGER,
  p_dao_heart NUMERIC,
  p_tribulation_active BOOLEAN,
  p_landmarks JSONB
)
RETURNS TABLE (
  total_qi_bonus_pct NUMERIC(5, 2),
  total_stones_bonus_pct NUMERIC(5, 2),
  total_essence_bonus_pct NUMERIC(5, 2),
  tribulation_relief_pct NUMERIC(5, 2),
  sect_contribution_bonus_pct NUMERIC(5, 2),
  dao_cap_bonus_pct NUMERIC(5, 2)
)
LANGUAGE plpgsql
STABLE
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_rank INTEGER := LEAST(39, GREATEST(1, COALESCE(p_rank, 1)));
  v_dh DOUBLE PRECISION := LEAST(100.0, GREATEST(0.0, COALESCE(p_dao_heart, 0)::DOUBLE PRECISION));
  v_gardens INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'sanctuary_gardens')::INTEGER, 0)));
  v_vein INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'spirit_vein_nexus')::INTEGER, 0)));
  v_obs INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'astral_law_observatory')::INTEGER, 0)));
  v_anchor INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'soul_anchor_pavilion')::INTEGER, 0)));
  v_cellnet INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'cellular_star_net')::INTEGER, 0)));
  v_dome INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'law_equilibrium_dome')::INTEGER, 0)));
  v_host_mult DOUBLE PRECISION;
  v_stab DOUBLE PRECISION;
  v_pop_factor DOUBLE PRECISION;
  v_cell_boost DOUBLE PRECISION;
  v_awakened DOUBLE PRECISION := 0;
  v_primary_planets DOUBLE PRECISION := 0;
  v_primary_beings DOUBLE PRECISION := 0;
  v_cells_beings DOUBLE PRECISION := 0;
  v_total_beings DOUBLE PRECISION := 0;
  v_beings_log DOUBLE PRECISION := 0;
  v_cap_factor DOUBLE PRECISION;
  v_living_qi NUMERIC(5, 2) := 0;
  v_living_stones NUMERIC(5, 2) := 0;
  v_living_essence NUMERIC(5, 2) := 0;
  v_struct_qi NUMERIC(5, 2);
  v_struct_stones NUMERIC(5, 2);
  v_struct_essence NUMERIC(5, 2);
BEGIN
  v_host_mult := 1.0 + v_gardens * 0.45 + v_vein * 0.25 + v_obs * 0.20 + v_anchor * 0.15 + v_cellnet * 0.40 + v_dome * 0.20;
  v_stab := (CASE WHEN COALESCE(p_tribulation_active, false) THEN 0.90 ELSE 1.0 END) * (0.82 + (v_dh / 100.0) * 0.28);
  v_pop_factor := v_host_mult * v_stab;
  v_cell_boost := LEAST(1.5, 1.0 + v_cellnet * 0.25);

  IF v_rank >= 13 THEN
    IF v_rank >= 22 THEN
      v_awakened := 50e12;
    ELSE
      v_awakened := LEAST(50e12, GREATEST(1e9, ROUND(50e12 * POWER(LEAST(1.0, (v_rank - 12)::DOUBLE PRECISION / 10.0), 1.85) * v_cell_boost)));
    END IF;
  END IF;

  -- Primary Inner World beings
  IF v_rank < 7 THEN
    IF v_rank >= 5 THEN
      v_primary_beings := ROUND(180.0 * POWER(4.5, v_rank - 5) * v_pop_factor);
    END IF;
  ELSIF v_rank = 7 THEN
    v_primary_beings := ROUND(52000.0 * v_pop_factor);
  ELSIF v_rank = 8 THEN
    v_primary_beings := ROUND(680000.0 * v_pop_factor);
  ELSIF v_rank = 9 THEN
    v_primary_beings := ROUND(22e6 * v_pop_factor);
  ELSIF v_rank = 10 THEN
    v_primary_beings := ROUND(480e6 * v_pop_factor);
  ELSIF v_rank = 11 THEN
    v_primary_beings := ROUND(1.6e10 * v_pop_factor);
  ELSIF v_rank = 12 THEN
    v_primary_beings := ROUND(5.4e11 * v_pop_factor);
  ELSE
    v_primary_planets := 1.2e4 * POWER(18.0, LEAST(v_rank - 12, 12)) * v_pop_factor;
    v_primary_beings := v_primary_planets * 2.6e8 * (1.0 + (v_rank - 13) * 0.15);
  END IF;

  -- 50T Cellular Worlds beings
  IF v_rank = 14 THEN
    v_cells_beings := v_awakened * 2.4e5 * v_pop_factor;
  ELSIF v_rank = 15 THEN
    v_cells_beings := (v_awakened * 4.5) * 1.2e7 * v_pop_factor;
  ELSIF v_rank = 16 THEN
    v_cells_beings := (v_awakened * 36.0 * 5.0) * 6e7 * v_pop_factor;
  ELSIF v_rank = 17 THEN
    v_cells_beings := (v_awakened * 1.2e7 * 3.5) * 1.8e8 * v_pop_factor;
  ELSIF v_rank = 18 THEN
    v_cells_beings := (v_awakened * 40.0 * 2e7 * 4.0) * 4e8 * v_pop_factor;
  ELSIF v_rank = 19 THEN
    v_cells_beings := (v_awakened * 10.0 * 2e5 * 5e7 * 4.0) * 1e9 * v_pop_factor;
  ELSIF v_rank = 20 THEN
    v_cells_beings := (v_awakened * 1000.0 * 5e5 * 5e7 * 4.0) * 2e9 * v_pop_factor;
  ELSIF v_rank = 21 THEN
    v_cells_beings := (v_awakened * 500.0 * 1000.0 * 1e6 * 5e7 * 4.0) * 3e9 * v_pop_factor;
  ELSIF v_rank >= 22 THEN
    v_cells_beings := (v_awakened * POWER(3.2, v_rank - 22) * 300.0 * 500.0 * 1000.0 * 1e6 * 5e7 * 4.0) * 5e9 * v_pop_factor;
  END IF;

  v_total_beings := v_primary_beings + v_cells_beings;
  IF v_total_beings > 10.0 THEN
    v_beings_log := LOG10(v_total_beings);
  END IF;

  v_cap_factor := LEAST(1.6, 0.85 + (v_host_mult - 1.0) * 0.14);

  IF v_total_beings > 0 THEN
    v_living_qi := LEAST(5.50, ROUND(((v_beings_log / 48.0) * 4.2 * v_cap_factor)::NUMERIC, 2));
    v_living_stones := LEAST(2.50, ROUND(((v_beings_log / 48.0) * 1.9 * v_cap_factor)::NUMERIC, 2));
    v_living_essence := LEAST(10.00, ROUND(((v_beings_log / 48.0) * 7.5 * v_cap_factor)::NUMERIC, 1));
  END IF;

  v_struct_qi := LEAST(2.50, ROUND((v_vein * 0.5)::NUMERIC, 2));
  v_struct_stones := LEAST(2.50, ROUND((v_obs * 0.5)::NUMERIC, 2));
  v_struct_essence := LEAST(20.00, (v_cellnet * 4)::NUMERIC);

  total_qi_bonus_pct := LEAST(8.00, ROUND(v_living_qi + v_struct_qi, 2));
  total_stones_bonus_pct := LEAST(5.00, ROUND(v_living_stones + v_struct_stones, 2));
  total_essence_bonus_pct := LEAST(30.00, ROUND(v_struct_essence + v_living_essence, 1));
  tribulation_relief_pct := LEAST(15.00, (v_anchor * 3)::NUMERIC);
  sect_contribution_bonus_pct := LEAST(10.00, (v_gardens * 2)::NUMERIC);
  dao_cap_bonus_pct := LEAST(5.00, (v_dome * 1)::NUMERIC);
  RETURN NEXT;
END;
$$;

-- 4. Updated internal.compute_effective_dao_heart (Law Equilibrium Dome Cap Bonus <= 25%)
CREATE OR REPLACE FUNCTION internal.compute_effective_dao_heart(
  p_acct public.account_state,
  p_cfg JSONB,
  p_today_iso DATE
)
RETURNS TABLE (effective_score NUMERIC(5, 2), effective_bonus_pct NUMERIC(5, 2))
LANGUAGE plpgsql
STABLE
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_debuff NUMERIC := 0;
  v_incense NUMERIC := 0;
  v_floor NUMERIC := COALESCE((p_cfg #>> '{mohasba,dao_heart_floor}')::NUMERIC, 50);
  v_base_max_bonus NUMERIC := COALESCE((p_cfg #>> '{mohasba,max_dao_heart_bonus_pct}')::NUMERIC, 20);
  v_dome_lv INTEGER := 0;
  v_max_bonus NUMERIC;
  v_eff NUMERIC;
BEGIN
  IF p_acct.dao_heart_tribulation_date = p_today_iso THEN
    v_debuff := GREATEST(0, COALESCE(p_acct.dao_heart_tribulation_debuff, 0));
  END IF;

  IF p_acct.dao_heart_incense_date = p_today_iso THEN
    v_incense := GREATEST(0, COALESCE(p_acct.dao_heart_incense_bonus, 0));
  END IF;

  SELECT LEAST(5, GREATEST(0, COALESCE((landmarks_json ->> 'law_equilibrium_dome')::INTEGER, 0)))
  INTO v_dome_lv
  FROM public.inner_world_state
  WHERE id = 1;

  v_max_bonus := LEAST(25, v_base_max_bonus + COALESCE(v_dome_lv, 0));
  v_eff := LEAST(100, GREATEST(0, COALESCE(p_acct.dao_heart_score, 0) - v_debuff + v_incense));
  effective_score := ROUND(v_eff, 2);

  IF v_eff <= v_floor OR v_floor >= 100 OR v_max_bonus <= 0 THEN
    effective_bonus_pct := 0;
  ELSE
    effective_bonus_pct := ROUND(((v_eff - v_floor) / (100 - v_floor)) * v_max_bonus, 2);
  END IF;

  RETURN NEXT;
END;
$$;

-- 5. Updated internal.reconcile_toggl_blocks (Post-Bonus Meridian Elixir Cap + Pinned Inner World Bonuses)
CREATE OR REPLACE FUNCTION internal.reconcile_toggl_blocks(
  p_freeze_before TIMESTAMPTZ,
  p_candidate_blocks JSONB,
  p_ledger_source TEXT DEFAULT 'toggl',
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (qi_delta BIGINT, stone_delta BIGINT)
LANGUAGE plpgsql
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct public.account_state%ROWTYPE;
  v_iw_row public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_iw_passives RECORD;
  v_trib_active BOOLEAN := false;
  v_account_bonus NUMERIC(5, 2);
  v_cfg_elixir_cap INTEGER := 250;
  v_elixir_charges INTEGER := 0;
  v_elixir_armed_at TIMESTAMPTZ;
  v_elixir_consumed BOOLEAN := false;
  v_snap_elixir_count INTEGER := 0;
  v_retained_elixir_count INTEGER := 0;
  v_refund_elixir INTEGER := 0;
  v_claimed_elixir_keys TEXT[] := ARRAY[]::TEXT[];
  v_total_qi BIGINT := 0;
  v_total_stones BIGINT := 0;
  v_seen_keys TEXT[] := ARRAY[]::TEXT[];
  v_blk JSONB;
  v_block_key TEXT;
  v_entry_ids BIGINT[];
  v_pred_key TEXT;
  v_pred_bonus NUMERIC(5, 2);
  v_pred_mult NUMERIC(5, 3);
  v_pred_iw_qi NUMERIC(5, 2);
  v_pred_iw_stones NUMERIC(5, 2);
  v_pred_elixir_cap INTEGER;
  v_bonus NUMERIC(5, 2);
  v_qi_mult NUMERIC(5, 3);
  v_iw_qi_bonus NUMERIC(5, 2);
  v_iw_stone_bonus NUMERIC(5, 2);
  v_applied_elixir_cap INTEGER;
  v_base_qi NUMERIC;
  v_normal_qi BIGINT;
  v_elixir_extra BIGINT;
  v_target_qi BIGINT;
  v_target_stones BIGINT;
  v_existing_is_active BOOLEAN := false;
  v_existing_is_frozen BOOLEAN := false;
  v_existing_net_qi BIGINT := 0;
  v_existing_net_stones BIGINT := 0;
  v_existing_found BOOLEAN := false;
  v_prev_qi BIGINT;
  v_prev_stones BIGINT;
  v_d_qi BIGINT;
  v_d_stones BIGINT;
  v_vanished RECORD;
  v_new_effects JSONB;
BEGIN
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw_row FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
  v_account_bonus := COALESCE(v_eff_dh.effective_bonus_pct, 0);

  v_trib_active := (v_acct.dao_heart_tribulation_date = p_today_iso AND COALESCE(v_acct.dao_heart_tribulation_debuff, 0) > 0);
  SELECT * INTO v_iw_passives
  FROM internal.compute_inner_world_passives(
    v_acct.current_realm_rank,
    COALESCE(v_eff_dh.effective_score, 0),
    v_trib_active,
    COALESCE(v_iw_row.landmarks_json, '{}'::jsonb)
  );

  v_cfg_elixir_cap := GREATEST(50, COALESCE((v_cfg #>> '{pavilion,meridian_elixir_qi_cap}')::INTEGER, 250));
  v_elixir_charges := GREATEST(0, COALESCE((v_acct.active_effects_json ->> 'meridian_elixir_charges')::INTEGER, 0));
  v_elixir_armed_at := NULLIF(v_acct.active_effects_json ->> 'meridian_elixir_armed_at', '')::TIMESTAMPTZ;

  -- Step 1: Age-only freeze strictly before mutable set-diff
  UPDATE public.seclusion_blocks
  SET is_frozen = true,
      updated_at = now()
  WHERE is_active = true
    AND is_frozen = false
    AND end_at < p_freeze_before;

  -- Snapshot remaining active mutable blocks BEFORE Step 2 mutates constituent_entry_ids
  DROP TABLE IF EXISTS pg_temp.tmp_mutable_seclusion_snap;
  CREATE TEMP TABLE tmp_mutable_seclusion_snap ON COMMIT DROP AS
  SELECT block_key, start_at, active_seconds, constituent_entry_ids, dao_heart_bonus_pct, qi_multiplier,
         inner_world_qi_bonus_pct, inner_world_stone_bonus_pct, elixir_qi_cap
  FROM public.seclusion_blocks
  WHERE is_active = true AND is_frozen = false;

  SELECT COUNT(*)::INTEGER INTO v_snap_elixir_count
  FROM pg_temp.tmp_mutable_seclusion_snap
  WHERE qi_multiplier > 1.000;

  -- Step 2: Upsert each candidate mutable block ordered chronologically (start_at ASC)
  FOR v_blk IN
    SELECT value
    FROM jsonb_array_elements(COALESCE(p_candidate_blocks, '[]'::jsonb))
    ORDER BY (value ->> 'start_at')::TIMESTAMPTZ ASC, (value ->> 'block_key') ASC
  LOOP
    v_block_key := v_blk ->> 'block_key';
    v_entry_ids := ARRAY(SELECT jsonb_array_elements_text(v_blk -> 'constituent_entry_ids')::BIGINT);
    v_seen_keys := array_append(v_seen_keys, v_block_key);

    v_existing_is_active := false;
    v_existing_is_frozen := false;
    v_existing_net_qi := 0;
    v_existing_net_stones := 0;

    SELECT is_active, is_frozen, net_qi, net_stones
    INTO v_existing_is_active, v_existing_is_frozen, v_existing_net_qi, v_existing_net_stones
    FROM public.seclusion_blocks
    WHERE block_key = v_block_key;
    v_existing_found := FOUND;

    IF v_existing_found AND COALESCE(v_existing_is_frozen, false) THEN
      CONTINUE;
    END IF;

    -- Select ONE authoritative predecessor row (largest active_seconds, earliest start_at) to avoid column-wise MAX cross-contamination
    v_pred_key := NULL;
    v_pred_bonus := NULL;
    v_pred_mult := NULL;
    v_pred_iw_qi := NULL;
    v_pred_iw_stones := NULL;
    v_pred_elixir_cap := NULL;

    SELECT snap.block_key,
           snap.dao_heart_bonus_pct,
           snap.qi_multiplier,
           snap.inner_world_qi_bonus_pct,
           snap.inner_world_stone_bonus_pct,
           snap.elixir_qi_cap
    INTO v_pred_key, v_pred_bonus, v_pred_mult, v_pred_iw_qi, v_pred_iw_stones, v_pred_elixir_cap
    FROM pg_temp.tmp_mutable_seclusion_snap snap
    WHERE snap.block_key = v_block_key OR snap.constituent_entry_ids && v_entry_ids
    ORDER BY snap.active_seconds DESC, snap.start_at ASC
    LIMIT 1;

    v_bonus := COALESCE(v_pred_bonus, v_account_bonus, 0);
    v_iw_qi_bonus := COALESCE(v_pred_iw_qi, v_iw_passives.total_qi_bonus_pct, 0);
    v_iw_stone_bonus := COALESCE(v_pred_iw_stones, v_iw_passives.total_stones_bonus_pct, 0);

    IF COALESCE(v_pred_mult, 1.000) > 1.000
      AND (v_blk ->> 'active_seconds')::INTEGER >= 900
      AND v_pred_key IS NOT NULL
      AND NOT (v_pred_key = ANY(v_claimed_elixir_keys))
    THEN
      v_qi_mult := v_pred_mult;
      v_applied_elixir_cap := COALESCE(v_pred_elixir_cap, v_cfg_elixir_cap);
      v_claimed_elixir_keys := array_append(v_claimed_elixir_keys, v_pred_key);
      v_retained_elixir_count := v_retained_elixir_count + 1;
    ELSIF v_elixir_charges > 0
      AND (v_blk ->> 'active_seconds')::INTEGER >= 900
      AND (v_elixir_armed_at IS NULL OR (v_blk ->> 'end_at')::TIMESTAMPTZ >= v_elixir_armed_at)
    THEN
      v_qi_mult := 1.250;
      v_applied_elixir_cap := v_cfg_elixir_cap;
      v_elixir_charges := v_elixir_charges - 1;
      v_elixir_consumed := true;
    ELSE
      v_qi_mult := 1.000;
      v_applied_elixir_cap := NULL;
    END IF;

    v_base_qi := (v_blk ->> 'base_qi')::NUMERIC;
    v_normal_qi := ROUND(v_base_qi * (1.0 + (v_bonus + v_iw_qi_bonus) / 100.0))::BIGINT;
    v_elixir_extra := CASE
      WHEN v_qi_mult > 1.000 THEN LEAST(v_applied_elixir_cap::BIGINT, ROUND(v_normal_qi * (v_qi_mult - 1.000))::BIGINT)
      ELSE 0
    END;
    v_target_qi := v_normal_qi + v_elixir_extra;
    v_target_stones := ROUND((v_blk ->> 'target_stones')::NUMERIC * (1.0 + v_iw_stone_bonus / 100.0))::BIGINT;

    IF v_existing_found AND COALESCE(v_existing_is_active, false) THEN
      v_prev_qi := COALESCE(v_existing_net_qi, 0);
      v_prev_stones := COALESCE(v_existing_net_stones, 0);
    ELSE
      v_prev_qi := 0;
      v_prev_stones := 0;
    END IF;

    INSERT INTO public.seclusion_blocks (
      block_key, source, settings_version_id, start_at, end_at, effective_date,
      active_seconds, excluded_gap_seconds, constituent_entry_ids, dao_heart_bonus_pct,
      qi_multiplier, inner_world_qi_bonus_pct, inner_world_stone_bonus_pct, elixir_qi_cap,
      net_qi, net_stones, is_frozen, is_active, updated_at
    )
    VALUES (
      v_block_key,
      'toggl',
      (v_blk ->> 'settings_version_id')::BIGINT,
      (v_blk ->> 'start_at')::TIMESTAMPTZ,
      (v_blk ->> 'end_at')::TIMESTAMPTZ,
      (v_blk ->> 'effective_date')::DATE,
      (v_blk ->> 'active_seconds')::INTEGER,
      COALESCE((v_blk ->> 'excluded_gap_seconds')::INTEGER, 0),
      v_entry_ids,
      v_bonus,
      v_qi_mult,
      v_iw_qi_bonus,
      v_iw_stone_bonus,
      v_applied_elixir_cap,
      v_target_qi,
      v_target_stones,
      false,
      true,
      now()
    )
    ON CONFLICT (block_key) DO UPDATE
    SET settings_version_id = EXCLUDED.settings_version_id,
        start_at = EXCLUDED.start_at,
        end_at = EXCLUDED.end_at,
        effective_date = EXCLUDED.effective_date,
        active_seconds = EXCLUDED.active_seconds,
        excluded_gap_seconds = EXCLUDED.excluded_gap_seconds,
        constituent_entry_ids = EXCLUDED.constituent_entry_ids,
        dao_heart_bonus_pct = EXCLUDED.dao_heart_bonus_pct,
        qi_multiplier = EXCLUDED.qi_multiplier,
        inner_world_qi_bonus_pct = EXCLUDED.inner_world_qi_bonus_pct,
        inner_world_stone_bonus_pct = EXCLUDED.inner_world_stone_bonus_pct,
        elixir_qi_cap = EXCLUDED.elixir_qi_cap,
        net_qi = EXCLUDED.net_qi,
        net_stones = EXCLUDED.net_stones,
        is_frozen = false,
        is_active = true,
        updated_at = now()
    WHERE public.seclusion_blocks.is_frozen = false;

    v_d_qi := v_target_qi - v_prev_qi;
    v_d_stones := v_target_stones - v_prev_stones;

    IF v_d_qi <> 0 OR v_d_stones <> 0 THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta,
        effective_date, title, metadata_json
      )
      VALUES (
        p_ledger_source,
        'block:' || v_block_key::TEXT,
        CASE WHEN v_prev_qi = 0 AND v_prev_stones = 0 THEN 'earn' ELSE 'reconcile_delta' END,
        v_d_qi,
        v_d_stones,
        0,
        (v_blk ->> 'effective_date')::DATE,
        COALESCE(v_blk ->> 'title', 'خلوة تركيز'),
        jsonb_build_object(
          'block_key', v_block_key,
          'active_seconds', (v_blk ->> 'active_seconds')::INTEGER,
          'excluded_gap_seconds', COALESCE((v_blk ->> 'excluded_gap_seconds')::INTEGER, 0),
          'dao_heart_bonus_pct', v_bonus,
          'qi_multiplier', v_qi_mult,
          'elixir_qi_cap', v_applied_elixir_cap,
          'inner_world_qi_bonus_pct', v_iw_qi_bonus,
          'inner_world_stone_bonus_pct', v_iw_stone_bonus
        )
      );

      v_total_qi := v_total_qi + v_d_qi;
      v_total_stones := v_total_stones + v_d_stones;
    END IF;
  END LOOP;

  -- Refund orphaned Meridian Elixir charge(s) if a boosted mutable block vanished or shrank < 900s
  v_refund_elixir := GREATEST(0, v_snap_elixir_count - v_retained_elixir_count);
  IF v_elixir_consumed OR v_refund_elixir > 0 THEN
    v_elixir_charges := v_elixir_charges + v_refund_elixir;
    IF v_refund_elixir > 0 AND v_elixir_armed_at IS NULL THEN
      v_elixir_armed_at := now();
    END IF;
    v_new_effects := COALESCE(v_acct.active_effects_json, '{}'::jsonb)
      || jsonb_build_object(
        'meridian_elixir_charges', v_elixir_charges,
        'meridian_elixir_armed_at', CASE WHEN v_elixir_charges > 0 THEN to_jsonb(v_elixir_armed_at) ELSE 'null'::jsonb END
      );
    UPDATE public.account_state
    SET active_effects_json = v_new_effects,
        updated_at = now()
    WHERE id = 1;
  END IF;

  -- Step 3: Reverse any vanished active non-frozen blocks
  FOR v_vanished IN
    SELECT block_key, effective_date, net_qi, net_stones
    FROM public.seclusion_blocks
    WHERE is_active = true
      AND is_frozen = false
      AND NOT (block_key = ANY(v_seen_keys))
  LOOP
    IF v_vanished.net_qi <> 0 OR v_vanished.net_stones <> 0 THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta,
        effective_date, title, metadata_json
      )
      VALUES (
        p_ledger_source,
        'block:' || v_vanished.block_key::TEXT,
        'reconcile_reversal',
        -v_vanished.net_qi,
        -v_vanished.net_stones,
        0,
        v_vanished.effective_date,
        'تسوية عكسية لكتلة خلوة',
        jsonb_build_object('block_key', v_vanished.block_key)
      );

      v_total_qi := v_total_qi - v_vanished.net_qi;
      v_total_stones := v_total_stones - v_vanished.net_stones;
    END IF;

    UPDATE public.seclusion_blocks
    SET is_active = false,
        net_qi = 0,
        net_stones = 0,
        updated_at = now()
    WHERE block_key = v_vanished.block_key;
  END LOOP;

  RETURN QUERY SELECT v_total_qi, v_total_stones;
END;
$$;

-- 6. Updated rpc_resolve_quarantine (Late-Block Inner World Passive Parity)
CREATE OR REPLACE FUNCTION public.rpc_resolve_quarantine(
  p_entry_id BIGINT,
  p_action TEXT,
  p_expected_status TEXT,
  p_capped_duration_sec INTEGER,
  p_is_late BOOLEAN,
  p_lock_owner_id TEXT,
  p_expected_cache_synced_at TIMESTAMPTZ,
  p_freeze_before TIMESTAMPTZ,
  p_candidate_blocks JSONB,
  p_late_block JSONB,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT,
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_idem RECORD;
  v_q RECORD;
  v_acct public.account_state%ROWTYPE;
  v_iw_row public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_iw_passives RECORD;
  v_trib_active BOOLEAN := false;
  v_eff_stop TIMESTAMPTZ;
  v_res RECORD;
  v_qi_delta BIGINT := 0;
  v_stone_delta BIGINT := 0;
  v_late_qi BIGINT := 0;
  v_late_stones BIGINT := 0;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT * INTO v_q FROM public.toggl_quarantine WHERE toggl_entry_id = p_entry_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 404, 'body', jsonb_build_object('error', 'NOT_FOUND'));
  END IF;

  IF v_q.status <> p_expected_status THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'QUARANTINE_CONFLICT', 'currentStatus', v_q.status));
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw_row FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
  v_trib_active := (v_acct.dao_heart_tribulation_date = p_today_iso AND COALESCE(v_acct.dao_heart_tribulation_debuff, 0) > 0);
  SELECT * INTO v_iw_passives
  FROM internal.compute_inner_world_passives(
    v_acct.current_realm_rank,
    COALESCE(v_eff_dh.effective_score, 0),
    v_trib_active,
    COALESCE(v_iw_row.landmarks_json, '{}'::jsonb)
  );

  IF p_action = 'dismiss' THEN
    UPDATE public.toggl_quarantine
    SET status = 'dismissed',
        resolved_at = now()
    WHERE toggl_entry_id = p_entry_id;
  ELSE
    IF p_action = 'cap' THEN
      IF p_capped_duration_sec IS NULL OR p_capped_duration_sec < 60 OR p_capped_duration_sec > v_q.raw_duration_sec THEN
        RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Invalid capped duration'));
      END IF;
      v_eff_stop := v_q.start_at + make_interval(secs => p_capped_duration_sec);
    ELSIF p_action = 'approve' THEN
      v_eff_stop := v_q.raw_stop_at;
    ELSE
      RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Invalid quarantine action'));
    END IF;

    IF p_is_late THEN
      IF p_late_block IS NOT NULL AND EXISTS (
        SELECT 1 FROM public.seclusion_blocks
        WHERE (is_active = true OR is_frozen = true)
          AND (
            block_key = 'quarantine:' || p_entry_id::TEXT
            OR block_key = p_entry_id::TEXT
            OR constituent_entry_ids @> ARRAY[p_entry_id]
          )
      ) THEN
        RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'QUARANTINE_CONFLICT'));
      END IF;

      UPDATE public.toggl_quarantine
      SET status = CASE WHEN p_action = 'cap' THEN 'capped' ELSE 'approved' END,
          capped_duration_sec = CASE WHEN p_action = 'cap' THEN p_capped_duration_sec ELSE NULL END,
          effective_stop_at = v_eff_stop,
          resolved_at = now()
      WHERE toggl_entry_id = p_entry_id;

      IF p_late_block IS NOT NULL THEN
        v_late_qi := ROUND(((p_late_block ->> 'base_qi')::NUMERIC) * (1.0 + (COALESCE(v_eff_dh.effective_bonus_pct, 0) + COALESCE(v_iw_passives.total_qi_bonus_pct, 0)) / 100.0))::BIGINT;
        v_late_stones := ROUND(((p_late_block ->> 'target_stones')::NUMERIC) * (1.0 + COALESCE(v_iw_passives.total_stones_bonus_pct, 0) / 100.0))::BIGINT;

        INSERT INTO public.seclusion_blocks (
          block_key, source, settings_version_id, start_at, end_at, effective_date,
          active_seconds, excluded_gap_seconds, constituent_entry_ids, dao_heart_bonus_pct,
          qi_multiplier, inner_world_qi_bonus_pct, inner_world_stone_bonus_pct, elixir_qi_cap,
          net_qi, net_stones, is_frozen, is_active, updated_at
        )
        VALUES (
          'quarantine:' || p_entry_id::TEXT,
          'quarantine_late',
          (p_late_block ->> 'settings_version_id')::BIGINT,
          (p_late_block ->> 'start_at')::TIMESTAMPTZ,
          (p_late_block ->> 'end_at')::TIMESTAMPTZ,
          (p_late_block ->> 'effective_date')::DATE,
          (p_late_block ->> 'active_seconds')::INTEGER,
          0,
          ARRAY[p_entry_id],
          COALESCE(v_eff_dh.effective_bonus_pct, 0),
          1.000,
          COALESCE(v_iw_passives.total_qi_bonus_pct, 0),
          COALESCE(v_iw_passives.total_stones_bonus_pct, 0),
          NULL,
          v_late_qi,
          v_late_stones,
          true,
          true,
          now()
        )
        ON CONFLICT (block_key) DO UPDATE
        SET source = 'quarantine_late',
            settings_version_id = EXCLUDED.settings_version_id,
            start_at = EXCLUDED.start_at,
            end_at = EXCLUDED.end_at,
            effective_date = EXCLUDED.effective_date,
            active_seconds = EXCLUDED.active_seconds,
            dao_heart_bonus_pct = EXCLUDED.dao_heart_bonus_pct,
            qi_multiplier = EXCLUDED.qi_multiplier,
            inner_world_qi_bonus_pct = EXCLUDED.inner_world_qi_bonus_pct,
            inner_world_stone_bonus_pct = EXCLUDED.inner_world_stone_bonus_pct,
            elixir_qi_cap = EXCLUDED.elixir_qi_cap,
            net_qi = EXCLUDED.net_qi,
            net_stones = EXCLUDED.net_stones,
            is_frozen = true,
            is_active = true,
            updated_at = now();

        IF v_late_qi <> 0 OR v_late_stones <> 0 THEN
          INSERT INTO public.ledger_entries (
            source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
          )
          VALUES (
            'quarantine',
            'quarantine:' || p_entry_id::TEXT,
            'earn',
            v_late_qi,
            v_late_stones,
            0,
            (p_late_block ->> 'effective_date')::DATE,
            COALESCE(p_late_block ->> 'title', 'اعتماد خلوة مؤجلة من الحجر الصحي'),
            jsonb_build_object(
              'entry_id', p_entry_id,
              'action', p_action,
              'late', true,
              'inner_world_qi_bonus_pct', COALESCE(v_iw_passives.total_qi_bonus_pct, 0),
              'inner_world_stone_bonus_pct', COALESCE(v_iw_passives.total_stones_bonus_pct, 0)
            )
          );
          v_qi_delta := v_late_qi;
          v_stone_delta := v_late_stones;
        END IF;
      END IF;
    ELSE
      IF NOT EXISTS (
        SELECT 1 FROM public.sync_locks
        WHERE lock_key = 'sync:toggl'
          AND owner_id = p_lock_owner_id
          AND expires_at > now()
      ) THEN
        RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'SYNC_IN_PROGRESS'));
      END IF;

      IF p_expected_cache_synced_at IS DISTINCT FROM v_acct.toggl_cache_synced_at THEN
        RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'TOGGL_SYNC_REQUIRED'));
      END IF;

      UPDATE public.toggl_quarantine
      SET status = CASE WHEN p_action = 'cap' THEN 'capped' ELSE 'approved' END,
          capped_duration_sec = CASE WHEN p_action = 'cap' THEN p_capped_duration_sec ELSE NULL END,
          effective_stop_at = v_eff_stop,
          resolved_at = now()
      WHERE toggl_entry_id = p_entry_id;

      SELECT qi_delta, stone_delta INTO v_res
      FROM internal.reconcile_toggl_blocks(p_freeze_before, p_candidate_blocks, 'quarantine', p_today_iso);

      v_qi_delta := COALESCE(v_res.qi_delta, 0);
      v_stone_delta := COALESCE(v_res.stone_delta, 0);
    END IF;
  END IF;

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    'quarantine_resolved',
    jsonb_build_object('entry_id', p_entry_id, 'action', p_action, 'is_late', p_is_late, 'qi_delta', v_qi_delta, 'stone_delta', v_stone_delta)
  );

  v_body := jsonb_build_object('resolved', true, 'entryId', p_entry_id, 'action', p_action, 'qiDelta', v_qi_delta, 'stoneDelta', v_stone_delta);
  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);

  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

-- 7. New Atomic Inner World RPCs (Landmark Upgrade & Foundation Re-Refinement)
CREATE OR REPLACE FUNCTION public.rpc_upgrade_inner_world_landmark(
  p_landmark_id TEXT,
  p_today_iso DATE,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_idem RECORD;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_unlock_rank INTEGER;
  v_costs INTEGER[];
  v_cur_lv INTEGER;
  v_next_lv INTEGER;
  v_cost INTEGER;
  v_new_landmarks JSONB;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  -- Server-authoritative 6-landmark unlock & cost schedule (matches src/domain/inner-world.ts)
  CASE p_landmark_id
    WHEN 'sanctuary_gardens'      THEN v_unlock_rank := 7;  v_costs := ARRAY[40, 85, 140, 220, 340];
    WHEN 'spirit_vein_nexus'      THEN v_unlock_rank := 1;  v_costs := ARRAY[45, 90, 150, 240, 360];
    WHEN 'astral_law_observatory' THEN v_unlock_rank := 1;  v_costs := ARRAY[55, 110, 180, 280, 420];
    WHEN 'soul_anchor_pavilion'   THEN v_unlock_rank := 1;  v_costs := ARRAY[50, 100, 165, 250, 380];
    WHEN 'cellular_star_net'      THEN v_unlock_rank := 13; v_costs := ARRAY[75, 140, 230, 350, 500];
    WHEN 'law_equilibrium_dome'   THEN v_unlock_rank := 9;  v_costs := ARRAY[65, 130, 210, 320, 460];
    ELSE
      RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Unknown landmark id'));
  END CASE;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  IF v_acct.current_realm_rank < v_unlock_rank THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'RANK_LOCKED', 'requiredRank', v_unlock_rank, 'currentRank', v_acct.current_realm_rank));
  END IF;

  v_cur_lv := LEAST(5, GREATEST(0, COALESCE((v_iw.landmarks_json ->> p_landmark_id)::INTEGER, 0)));
  IF v_cur_lv >= 5 THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'LIMIT_REACHED', 'currentLevel', v_cur_lv));
  END IF;

  v_next_lv := v_cur_lv + 1;
  v_cost := v_costs[v_next_lv];

  IF v_acct.world_essence < v_cost THEN
    RETURN jsonb_build_object('status', 402, 'body', jsonb_build_object('error', 'INSUFFICIENT_ESSENCE', 'required', v_cost, 'worldEssence', v_acct.world_essence));
  END IF;

  v_new_landmarks := COALESCE(v_iw.landmarks_json, '{}'::jsonb) || jsonb_build_object(p_landmark_id, v_next_lv);

  UPDATE public.account_state
  SET world_essence = world_essence - v_cost,
      updated_at = now()
  WHERE id = 1;

  UPDATE public.inner_world_state
  SET landmarks_json = v_new_landmarks,
      updated_at = now()
  WHERE id = 1;

  -- Recompute effective Dao Heart bonus cleanly via compute_effective_dao_heart (preserves active debuff/incense!)
  IF p_landmark_id = 'law_equilibrium_dome' THEN
    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
    UPDATE public.account_state
    SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, 0),
        updated_at = now()
    WHERE id = 1;
  END IF;

  INSERT INTO public.inner_world_upgrades (action_kind, target_key, from_level, to_level, essence_cost, metadata_json)
  VALUES ('upgrade_landmark', p_landmark_id, v_cur_lv, v_next_lv, v_cost, jsonb_build_object('rank', v_acct.current_realm_rank));

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('inner_world_landmark_upgraded', jsonb_build_object('landmark_id', p_landmark_id, 'from_level', v_cur_lv, 'to_level', v_next_lv, 'essence_cost', v_cost));

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  v_body := jsonb_build_object(
    'upgraded', true,
    'landmarkId', p_landmark_id,
    'fromLevel', v_cur_lv,
    'toLevel', v_next_lv,
    'essenceCost', v_cost,
    'worldEssence', v_acct.world_essence,
    'landmarks', v_new_landmarks
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

-- 7b. Authoritative SQL Foundation Eligibility Helper (zero TOCTOU outside advisory lock; uses 7d raw Dao Heart score)
CREATE OR REPLACE FUNCTION internal.compute_foundation_eligibility(
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (
  eligible_fledgling SMALLINT,
  eligible_immortal SMALLINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_longest_min INTEGER := 0;
  v_two_hour_cnt INTEGER := 0;
  v_penalized_7d INTEGER := 0;
  v_total_lm INTEGER := 0;
  v_scale NUMERIC := 1.0;
  v_rank23_base BIGINT := 48300;
  v_surplus_qi BIGINT := 0;
  v_dh_7d NUMERIC := 0;
  v_pb_fledgling INTEGER := 180;
  v_2h_fledgling INTEGER := 10;
  v_dh_fledgling NUMERIC := 82;
  v_lm_fledgling INTEGER := 12;
  v_surplus_req BIGINT := 1500;
  v_pb_immortal INTEGER := 210;
  v_dh_immortal NUMERIC := 85;
  v_lm_immortal INTEGER := 22;
  v_depth_ratio NUMERIC := 0;
  v_f_pts INTEGER := 1;
  v_i_pts INTEGER := 1;
  v_has_blood_red BOOLEAN := false;
BEGIN
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  SELECT COALESCE(FLOOR(MAX(active_seconds) / 60.0), 0)::INTEGER,
         COALESCE(COUNT(*) FILTER (WHERE active_seconds >= 7200), 0)::INTEGER
  INTO v_longest_min, v_two_hour_cnt
  FROM public.seclusion_blocks
  WHERE is_active = true;

  SELECT COUNT(*)::INTEGER INTO v_penalized_7d
  FROM public.tribulation_evaluations
  WHERE eval_date >= (p_today_iso - 6)
    AND status = 'penalized';

  v_total_lm :=
      LEAST(5, GREATEST(0, COALESCE((v_iw.landmarks_json ->> 'sanctuary_gardens')::INTEGER, 0)))
    + LEAST(5, GREATEST(0, COALESCE((v_iw.landmarks_json ->> 'spirit_vein_nexus')::INTEGER, 0)))
    + LEAST(5, GREATEST(0, COALESCE((v_iw.landmarks_json ->> 'astral_law_observatory')::INTEGER, 0)))
    + LEAST(5, GREATEST(0, COALESCE((v_iw.landmarks_json ->> 'soul_anchor_pavilion')::INTEGER, 0)))
    + LEAST(5, GREATEST(0, COALESCE((v_iw.landmarks_json ->> 'cellular_star_net')::INTEGER, 0)))
    + LEAST(5, GREATEST(0, COALESCE((v_iw.landmarks_json ->> 'law_equilibrium_dome')::INTEGER, 0)));

  v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
  SELECT COALESCE(base_qi_threshold, 48300) INTO v_rank23_base FROM public.realm_definitions WHERE rank = 23;
  v_surplus_qi := GREATEST(0, COALESCE(v_acct.cumulative_qi, 0) - ROUND(v_rank23_base * v_scale)::BIGINT);

  -- Use Mohasba's true 7-day rolling Dao Heart score (uncontaminated by same-day incense bursts or single-day debuffs)
  v_dh_7d := COALESCE(v_acct.dao_heart_score, 0);

  v_pb_fledgling := GREATEST(60, COALESCE((v_cfg #>> '{inner_world,foundation,fledgling_pb_minutes_for_max}')::INTEGER, 180));
  v_2h_fledgling := GREATEST(2, COALESCE((v_cfg #>> '{inner_world,foundation,fledgling_two_hour_blocks_for_max}')::INTEGER, 10));
  v_dh_fledgling := COALESCE((v_cfg #>> '{inner_world,foundation,fledgling_dao_heart_avg_for_max}')::NUMERIC, 82);
  v_lm_fledgling := COALESCE((v_cfg #>> '{inner_world,foundation,fledgling_landmark_levels_for_max}')::INTEGER, 12);
  v_surplus_req := COALESCE((v_cfg #>> '{inner_world,foundation,fledgling_surplus_qi_bonus}')::BIGINT, 1500);
  v_pb_immortal := GREATEST(60, COALESCE((v_cfg #>> '{inner_world,foundation,immortal_pb_minutes_for_max}')::INTEGER, 210));
  v_dh_immortal := COALESCE((v_cfg #>> '{inner_world,foundation,immortal_dao_heart_avg_for_max}')::NUMERIC, 85);
  v_lm_immortal := COALESCE((v_cfg #>> '{inner_world,foundation,immortal_landmark_levels_for_max}')::INTEGER, 22);

  v_depth_ratio := GREATEST(v_longest_min::NUMERIC / v_pb_fledgling, v_two_hour_cnt::NUMERIC / v_2h_fledgling);
  IF v_depth_ratio >= 1.0 THEN v_f_pts := v_f_pts + 3;
  ELSIF v_depth_ratio >= 0.72 THEN v_f_pts := v_f_pts + 2;
  ELSIF v_depth_ratio >= 0.45 THEN v_f_pts := v_f_pts + 1;
  END IF;

  IF v_dh_7d >= v_dh_fledgling THEN v_f_pts := v_f_pts + 2;
  ELSIF v_dh_7d >= (v_dh_fledgling - 12) THEN v_f_pts := v_f_pts + 1;
  END IF;

  IF v_total_lm >= v_lm_fledgling THEN v_f_pts := v_f_pts + 2;
  ELSIF v_total_lm >= CEIL(v_lm_fledgling / 2.0)::INTEGER THEN v_f_pts := v_f_pts + 1;
  END IF;

  IF v_surplus_qi >= v_surplus_req THEN v_f_pts := v_f_pts + 1; END IF;
  eligible_fledgling := LEAST(8, GREATEST(1, v_f_pts))::SMALLINT;

  v_has_blood_red := COALESCE(v_iw.fledgling_color_level, eligible_fledgling) >= 8;
  IF v_has_blood_red THEN v_i_pts := v_i_pts + 2; END IF;

  IF v_longest_min >= v_pb_immortal THEN v_i_pts := v_i_pts + 2;
  ELSIF v_longest_min >= ROUND(v_pb_immortal * 0.75)::INTEGER THEN v_i_pts := v_i_pts + 1;
  END IF;

  IF v_dh_7d >= v_dh_immortal THEN v_i_pts := v_i_pts + 2;
  ELSIF v_dh_7d >= (v_dh_immortal - 10) THEN v_i_pts := v_i_pts + 1;
  END IF;

  IF v_total_lm >= v_lm_immortal THEN v_i_pts := v_i_pts + 1; END IF;
  IF v_penalized_7d = 0 THEN v_i_pts := v_i_pts + 1; END IF;
  eligible_immortal := LEAST(9, GREATEST(1, v_i_pts))::SMALLINT;

  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_refine_foundation(
  p_gate TEXT,
  p_target_level SMALLINT,
  p_today_iso DATE,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_idem RECORD;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_elig RECORD;
  v_eligible_max SMALLINT;
  v_max_bound SMALLINT;
  v_req_rank INTEGER;
  v_cur_level SMALLINT;
  v_unit_cost INTEGER;
  v_cost INTEGER;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_elig FROM internal.compute_foundation_eligibility(COALESCE(p_today_iso, CURRENT_DATE));

  IF p_gate = 'fledgling' THEN
    v_max_bound := 8;
    v_req_rank := 23;
    v_cur_level := v_iw.fledgling_color_level;
    v_eligible_max := v_elig.eligible_fledgling;
    v_unit_cost := GREATEST(1, COALESCE((v_cfg #>> '{inner_world,refine_cost_per_delta_fledgling}')::INTEGER, 150));
  ELSIF p_gate = 'immortal' THEN
    v_max_bound := 9;
    v_req_rank := 33;
    v_cur_level := v_iw.immortal_potential_tier;
    v_eligible_max := v_elig.eligible_immortal;
    v_unit_cost := GREATEST(1, COALESCE((v_cfg #>> '{inner_world,refine_cost_per_delta_immortal}')::INTEGER, 250));
  ELSE
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Invalid foundation gate'));
  END IF;

  IF v_acct.current_realm_rank < v_req_rank THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'RANK_LOCKED', 'requiredRank', v_req_rank, 'currentRank', v_acct.current_realm_rank));
  END IF;

  -- Three-valued SQL NULL guard: legacy/restored NULL means fully unlocked!
  IF v_cur_level IS NULL THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_UNLOCKED'));
  END IF;

  IF p_target_level IS NULL OR p_target_level < 1 OR p_target_level > v_max_bound THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Invalid target level'));
  END IF;

  IF p_target_level <= v_cur_level THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_UNLOCKED', 'currentLevel', v_cur_level));
  END IF;

  IF p_target_level > v_eligible_max THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'HORIZON_LOCKED', 'eligibleMax', v_eligible_max, 'requested', p_target_level));
  END IF;

  v_cost := (p_target_level - v_cur_level) * v_unit_cost;
  IF v_acct.world_essence < v_cost THEN
    RETURN jsonb_build_object('status', 402, 'body', jsonb_build_object('error', 'INSUFFICIENT_ESSENCE', 'required', v_cost, 'worldEssence', v_acct.world_essence));
  END IF;

  UPDATE public.account_state
  SET world_essence = world_essence - v_cost,
      updated_at = now()
  WHERE id = 1;

  IF p_gate = 'fledgling' THEN
    UPDATE public.inner_world_state
    SET fledgling_color_level = p_target_level,
        updated_at = now()
    WHERE id = 1;
  ELSE
    UPDATE public.inner_world_state
    SET immortal_potential_tier = p_target_level,
        updated_at = now()
    WHERE id = 1;
  END IF;

  INSERT INTO public.inner_world_upgrades (action_kind, target_key, from_level, to_level, essence_cost, metadata_json)
  VALUES (
    CASE WHEN p_gate = 'fledgling' THEN 'refine_fledgling' ELSE 'refine_immortal' END,
    p_gate,
    v_cur_level,
    p_target_level,
    v_cost,
    jsonb_build_object('eligible_max', v_eligible_max)
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('foundation_refined', jsonb_build_object('gate', p_gate, 'from_level', v_cur_level, 'to_level', p_target_level, 'essence_cost', v_cost));

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  v_body := jsonb_build_object(
    'refined', true,
    'gate', p_gate,
    'fromLevel', v_cur_level,
    'toLevel', p_target_level,
    'essenceCost', v_cost,
    'worldEssence', v_acct.world_essence
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

-- 8. Upgraded rpc_breakthrough (Atomic SQL Foundation Gates under Advisory Lock + Inner World Essence Passive)
CREATE OR REPLACE FUNCTION public.rpc_breakthrough(
  p_expected_rank INTEGER,
  p_claim_all BOOLEAN DEFAULT false,
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_iw_passives RECORD;
  v_elig RECORD;
  v_trib_active BOOLEAN := false;
  v_scale NUMERIC;
  v_req_dh BOOLEAN;
  v_min_dh NUMERIC;
  v_pill_active BOOLEAN := false;
  v_gates_enabled BOOLEAN := true;
  v_effective_qi BIGINT;
  v_from_rank INTEGER;
  v_target_rank INTEGER;
  v_next_rank INTEGER;
  v_next_threshold BIGINT;
  v_eff_fledgling SMALLINT;
  v_eff_immortal SMALLINT;
  v_fledgling_cap INTEGER;
  v_immortal_cap INTEGER;
  v_blocked_reason TEXT := NULL;
  v_advanced INTEGER;
  v_base_essence INTEGER;
  v_essence_gain INTEGER;
  v_contrib_gain INTEGER;
  v_longest_sec INTEGER;
  v_prev_reached TIMESTAMPTZ;
  v_days_since INTEGER;
  v_realm RECORD;
  v_new_effects JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;

  IF v_acct.current_realm_rank <> p_expected_rank THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'RANK_CONFLICT', 'currentRank', v_acct.current_realm_rank));
  END IF;

  IF v_acct.current_realm_rank >= 39 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'MAX_REALM_REACHED'));
  END IF;

  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
  SELECT * INTO v_elig FROM internal.compute_foundation_eligibility(p_today_iso);

  v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
  v_req_dh := COALESCE((v_cfg #>> '{progression,require_dao_heart_for_breakthrough}')::BOOLEAN, false);
  v_min_dh := COALESCE((v_cfg #>> '{progression,min_breakthrough_dao_heart}')::NUMERIC, 60);
  v_gates_enabled := COALESCE((v_cfg #>> '{inner_world,foundation_gates_enabled}')::BOOLEAN, true);
  v_pill_active := COALESCE((v_acct.active_effects_json ->> 'bottleneck_pill_active')::BOOLEAN, false);

  IF v_pill_active THEN
    v_min_dh := GREATEST(0, v_min_dh - 10);
  END IF;

  IF v_req_dh AND COALESCE(v_eff_dh.effective_score, 0) < v_min_dh THEN
    RETURN jsonb_build_object(
      'status', 403,
      'body', jsonb_build_object('error', 'DAO_HEART_TOO_LOW', 'required', v_min_dh, 'current', COALESCE(v_eff_dh.effective_score, 0))
    );
  END IF;

  v_effective_qi := v_acct.cumulative_qi + CASE WHEN v_pill_active THEN 200 ELSE 0 END;
  v_from_rank := v_acct.current_realm_rank;
  v_target_rank := v_from_rank;
  v_eff_fledgling := v_iw.fledgling_color_level;
  v_eff_immortal := v_iw.immortal_potential_tier;

  LOOP
    EXIT WHEN v_target_rank >= 39;
    v_next_rank := v_target_rank + 1;

    SELECT ROUND(base_qi_threshold * v_scale)::BIGINT INTO v_next_threshold
    FROM public.realm_definitions
    WHERE rank = v_next_rank;

    IF v_effective_qi < v_next_threshold THEN
      EXIT;
    END IF;

    -- In-loop Rank 23 Fledgling & Rank 33 Immortal Foundation Gates (computed atomically inside advisory lock)
    IF v_gates_enabled THEN
      IF v_next_rank = 23 THEN
        v_eff_fledgling := v_elig.eligible_fledgling;
      ELSIF v_next_rank BETWEEN 26 AND 32 THEN
        v_fledgling_cap := CASE v_eff_fledgling
          WHEN 1 THEN 25 WHEN 2 THEN 26 WHEN 3 THEN 27 WHEN 4 THEN 28
          WHEN 5 THEN 29 WHEN 6 THEN 30 WHEN 7 THEN 31 ELSE 39
        END;
        IF v_next_rank > v_fledgling_cap THEN
          v_blocked_reason := 'fledgling';
          EXIT;
        END IF;
      ELSIF v_next_rank = 33 THEN
        IF COALESCE(v_eff_fledgling, 8) < 8 THEN
          v_blocked_reason := 'fledgling_blood_red_required';
          EXIT;
        END IF;
        v_eff_immortal := v_elig.eligible_immortal;
      ELSIF v_next_rank BETWEEN 34 AND 39 THEN
        v_immortal_cap := CASE v_eff_immortal
          WHEN 1 THEN 33 WHEN 2 THEN 33 WHEN 3 THEN 33 WHEN 4 THEN 34
          WHEN 5 THEN 35 WHEN 6 THEN 36 WHEN 7 THEN 37 WHEN 8 THEN 38 ELSE 39
        END;
        IF v_next_rank > v_immortal_cap THEN
          v_blocked_reason := 'immortal';
          EXIT;
        END IF;
      END IF;
    END IF;

    v_target_rank := v_next_rank;
    EXIT WHEN NOT p_claim_all;
  END LOOP;

  IF v_target_rank = v_from_rank THEN
    IF v_blocked_reason IS NOT NULL THEN
      RETURN jsonb_build_object(
        'status', 403,
        'body', jsonb_build_object(
          'error', 'HORIZON_LOCKED',
          'reason', v_blocked_reason,
          'fledglingColorLevel', v_eff_fledgling,
          'immortalPotentialTier', v_eff_immortal
        )
      );
    END IF;
    RETURN jsonb_build_object(
      'status', 400,
      'body', jsonb_build_object('error', 'INSUFFICIENT_QI', 'requiredQi', v_next_threshold, 'cumulativeQi', v_effective_qi)
    );
  END IF;

  -- Commit Bottleneck Pill +200 Qi exclusively via ledger_entries (ADR-002)
  IF v_pill_active THEN
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
    )
    VALUES (
      'shop',
      'bottleneck_pill:' || v_from_rank::TEXT || '->' || v_target_rank::TEXT,
      'breakthrough_bonus',
      200,
      0,
      0,
      p_today_iso,
      'مكافأة حبة كسر العنق الزجاجي عند الاختراق',
      jsonb_build_object('from_rank', v_from_rank, 'to_rank', v_target_rank)
    );
  END IF;

  v_trib_active := (v_acct.dao_heart_tribulation_date = p_today_iso AND COALESCE(v_acct.dao_heart_tribulation_debuff, 0) > 0);
  SELECT * INTO v_iw_passives
  FROM internal.compute_inner_world_passives(
    v_target_rank,
    COALESCE(v_eff_dh.effective_score, 0),
    v_trib_active,
    COALESCE(v_iw.landmarks_json, '{}'::jsonb)
  );

  v_advanced := v_target_rank - v_from_rank;
  v_base_essence := v_advanced * 50;
  v_essence_gain := ROUND(v_base_essence * (1.0 + COALESCE(v_iw_passives.total_essence_bonus_pct, 0) / 100.0))::INTEGER;
  v_contrib_gain := v_advanced * 40;

  v_new_effects := COALESCE(v_acct.active_effects_json, '{}'::jsonb);
  IF v_pill_active THEN
    v_new_effects := v_new_effects || jsonb_build_object('bottleneck_pill_active', false);
  END IF;

  UPDATE public.account_state
  SET current_realm_rank = v_target_rank,
      world_essence = world_essence + v_essence_gain,
      sect_contribution = sect_contribution + v_contrib_gain,
      active_effects_json = v_new_effects,
      updated_at = now()
  WHERE id = 1;

  IF (v_from_rank < 23 AND v_target_rank >= 23) OR (v_from_rank < 33 AND v_target_rank >= 33) THEN
    UPDATE public.inner_world_state
    SET fledgling_color_level = CASE WHEN v_from_rank < 23 AND v_target_rank >= 23 THEN v_eff_fledgling ELSE fledgling_color_level END,
        immortal_potential_tier = CASE WHEN v_from_rank < 33 AND v_target_rank >= 33 THEN v_eff_immortal ELSE immortal_potential_tier END,
        updated_at = now()
    WHERE id = 1;
  END IF;

  SELECT COALESCE(MAX(active_seconds), 0) INTO v_longest_sec
  FROM public.seclusion_blocks
  WHERE is_active = true;

  SELECT MAX(reached_at) INTO v_prev_reached FROM public.breakthrough_chronicle;
  IF v_prev_reached IS NOT NULL THEN
    v_days_since := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (now() - v_prev_reached)) / 86400.0)::INTEGER);
  ELSE
    v_days_since := NULL;
  END IF;

  SELECT * INTO v_realm FROM public.realm_definitions WHERE rank = v_target_rank;

  INSERT INTO public.breakthrough_chronicle (
    from_rank, to_rank, realm_name_ar, realm_name_en, tier,
    cumulative_qi_at, dao_heart_at, longest_block_sec_at, days_since_prev, metadata_json, reached_at
  )
  VALUES (
    v_from_rank, v_target_rank, v_realm.name_ar, v_realm.name_en, v_realm.tier,
    v_effective_qi, COALESCE(v_eff_dh.effective_score, 0), v_longest_sec, v_days_since,
    jsonb_build_object(
      'fledgling_color_level', CASE WHEN v_from_rank < 23 AND v_target_rank >= 23 THEN v_eff_fledgling ELSE NULL END,
      'immortal_potential_tier', CASE WHEN v_from_rank < 33 AND v_target_rank >= 33 THEN v_eff_immortal ELSE NULL END,
      'blocked_reason', v_blocked_reason
    ),
    now()
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    'breakthrough',
    jsonb_build_object(
      'from_rank', v_from_rank,
      'to_rank', v_target_rank,
      'cumulative_qi', v_effective_qi,
      'essence_gained', v_essence_gain,
      'contribution_gained', v_contrib_gain,
      'bottleneck_pill_used', v_pill_active,
      'fledgling_color_level', v_eff_fledgling,
      'immortal_potential_tier', v_eff_immortal,
      'blocked_reason', v_blocked_reason
    )
  );

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'fromRank', v_from_rank,
      'toRank', v_target_rank,
      'advancedCount', v_advanced,
      'essenceGained', v_essence_gain,
      'contributionGained', v_contrib_gain,
      'bottleneckPillUsed', v_pill_active,
      'fledglingColorLevel', v_eff_fledgling,
      'immortalPotentialTier', v_eff_immortal,
      'blockedReason', v_blocked_reason
    )
  );
END;
$$;

-- 9. Updated rpc_claim_sect_mission & rpc_record_tribulation (Sole SQL Passive Mutation Points)
CREATE OR REPLACE FUNCTION public.rpc_claim_sect_mission(
  p_claim_key TEXT,
  p_period_type TEXT,
  p_period_key TEXT,
  p_mission_id TEXT,
  p_title TEXT,
  p_effective_date DATE,
  p_qi_awarded INTEGER,
  p_stones_awarded INTEGER,
  p_essence_awarded INTEGER,
  p_contribution_awarded INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_ledger_id BIGINT := NULL;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_iw_passives RECORD;
  v_trib_active BOOLEAN := false;
  v_final_essence INTEGER;
  v_final_contrib INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  IF EXISTS (SELECT 1 FROM public.sect_mission_claims WHERE claim_key = p_claim_key) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_CLAIMED'));
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_effective_date);
  v_trib_active := (v_acct.dao_heart_tribulation_date = p_effective_date AND COALESCE(v_acct.dao_heart_tribulation_debuff, 0) > 0);
  SELECT * INTO v_iw_passives
  FROM internal.compute_inner_world_passives(
    v_acct.current_realm_rank,
    COALESCE(v_eff_dh.effective_score, 0),
    v_trib_active,
    COALESCE(v_iw.landmarks_json, '{}'::jsonb)
  );

  v_final_essence := ROUND(GREATEST(0, p_essence_awarded) * (1.0 + COALESCE(v_iw_passives.total_essence_bonus_pct, 0) / 100.0))::INTEGER;
  v_final_contrib := ROUND(GREATEST(0, p_contribution_awarded) * (1.0 + COALESCE(v_iw_passives.sect_contribution_bonus_pct, 0) / 100.0))::INTEGER;

  IF p_qi_awarded > 0 OR p_stones_awarded > 0 THEN
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
    )
    VALUES (
      'sect',
      p_claim_key,
      'sect_mission',
      p_qi_awarded,
      p_stones_awarded,
      0,
      p_effective_date,
      'مهمة طائفة: ' || p_title,
      jsonb_build_object(
        'mission_id', p_mission_id,
        'period_type', p_period_type,
        'period_key', p_period_key,
        'essence_awarded', v_final_essence,
        'contribution_awarded', v_final_contrib
      )
    )
    RETURNING id INTO v_ledger_id;
  END IF;

  UPDATE public.account_state
  SET world_essence = world_essence + v_final_essence,
      sect_contribution = sect_contribution + v_final_contrib,
      updated_at = now()
  WHERE id = 1;

  INSERT INTO public.sect_mission_claims (
    claim_key, period_type, period_key, mission_id, title,
    qi_awarded, stones_awarded, essence_awarded, contribution_awarded, ledger_id
  )
  VALUES (
    p_claim_key, p_period_type, p_period_key, p_mission_id, p_title,
    p_qi_awarded, p_stones_awarded, v_final_essence, v_final_contrib, v_ledger_id
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    'sect_mission_claimed',
    jsonb_build_object(
      'claim_key', p_claim_key,
      'mission_id', p_mission_id,
      'qi', p_qi_awarded,
      'stones', p_stones_awarded,
      'essence', v_final_essence,
      'contribution', v_final_contrib
    )
  );

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'claimed', true,
      'claimKey', p_claim_key,
      'essenceAwarded', v_final_essence,
      'contributionAwarded', v_final_contrib,
      'worldEssence', v_acct.world_essence,
      'sectContribution', v_acct.sect_contribution,
      'cumulativeQi', v_acct.cumulative_qi,
      'stoneBalance', v_acct.stone_balance
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_record_tribulation(
  p_eval_date DATE,
  p_today_iso DATE,
  p_status TEXT,
  p_required_minutes INTEGER,
  p_actual_minutes INTEGER,
  p_shortfall_ratio NUMERIC,
  p_requested_qi_penalty INTEGER,
  p_requested_stone_penalty INTEGER,
  p_dao_heart_debuff NUMERIC,
  p_use_ward BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_existing RECORD;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_iw_passives RECORD;
  v_relief_mult NUMERIC := 1.0;
  v_scale NUMERIC;
  v_realm_floor_qi BIGINT;
  v_final_status TEXT := p_status;
  v_ward_applied BOOLEAN := false;
  v_relieved_stone INTEGER := 0;
  v_relieved_qi INTEGER := 0;
  v_qi_pen INTEGER := 0;
  v_stone_pen INTEGER := 0;
  v_dh_debuff NUMERIC(5, 2) := 0;
  v_ledger_id BIGINT := NULL;
  v_eff_dh RECORD;
  v_new_effects JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_existing FROM public.tribulation_evaluations WHERE eval_date = p_eval_date;
  IF FOUND THEN
    RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('alreadyEvaluated', true, 'evaluation', to_jsonb(v_existing)));
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  IF v_final_status = 'penalized' AND EXISTS (
    SELECT 1 FROM public.pavilion_purchases
    WHERE item_id = 'seclusion_leave_talisman' AND effective_date = p_eval_date
  ) THEN
    v_final_status := 'exempt_talisman';
  END IF;

  IF v_final_status = 'penalized' THEN
    SELECT * INTO v_iw_passives
    FROM internal.compute_inner_world_passives(
      v_acct.current_realm_rank,
      COALESCE(v_acct.dao_heart_score, 0),
      false,
      COALESCE(v_iw.landmarks_json, '{}'::jsonb)
    );
    v_relief_mult := 1.0 - (LEAST(15.0, GREATEST(0.0, COALESCE(v_iw_passives.tribulation_relief_pct, 0))) / 100.0);

    v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
    SELECT ROUND(base_qi_threshold * v_scale)::BIGINT INTO v_realm_floor_qi
    FROM public.realm_definitions
    WHERE rank = v_acct.current_realm_rank;

    v_ward_applied := p_use_ward AND COALESCE((v_acct.active_effects_json ->> 'inner_demon_ward_active')::BOOLEAN, false);

    -- Apply Inner World Soul Anchor relief ONCE inside SQL before live safety floor clamps
    v_relieved_stone := ROUND(GREATEST(0, p_requested_stone_penalty) * v_relief_mult)::INTEGER;
    v_relieved_qi := ROUND(GREATEST(0, p_requested_qi_penalty) * v_relief_mult)::INTEGER;

    v_stone_pen := LEAST(GREATEST(0::BIGINT, v_acct.stone_balance), v_relieved_stone::BIGINT)::INTEGER;
    v_qi_pen := LEAST(GREATEST(0::BIGINT, v_acct.cumulative_qi - COALESCE(v_realm_floor_qi, 0)), v_relieved_qi::BIGINT)::INTEGER;
    v_dh_debuff := LEAST(30, GREATEST(0, ROUND(COALESCE(p_dao_heart_debuff, 0) * v_relief_mult, 2)));

    IF v_qi_pen > 0 OR v_stone_pen > 0 THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
      )
      VALUES (
        'tribulation',
        'tribulation:' || p_eval_date::TEXT,
        'tribulation_penalty',
        -v_qi_pen,
        -v_stone_pen,
        0,
        p_today_iso,
        'محنة التقصير عن ورد يوم ' || p_eval_date::TEXT,
        jsonb_build_object(
          'eval_date', p_eval_date,
          'required_minutes', p_required_minutes,
          'actual_minutes', p_actual_minutes,
          'shortfall_ratio', p_shortfall_ratio,
          'ward_applied', v_ward_applied,
          'inner_world_relief_pct', COALESCE(v_iw_passives.tribulation_relief_pct, 0),
          'dao_heart_debuff', v_dh_debuff
        )
      )
      RETURNING id INTO v_ledger_id;
    END IF;

    v_new_effects := COALESCE(v_acct.active_effects_json, '{}'::jsonb);
    IF v_ward_applied THEN
      v_new_effects := v_new_effects || jsonb_build_object('inner_demon_ward_active', false);
    END IF;

    UPDATE public.account_state
    SET dao_heart_tribulation_debuff = v_dh_debuff,
        dao_heart_tribulation_date = CASE WHEN v_dh_debuff > 0 THEN p_today_iso ELSE dao_heart_tribulation_date END,
        active_effects_json = v_new_effects,
        updated_at = now()
    WHERE id = 1;

    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);

    UPDATE public.account_state
    SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, 0),
        updated_at = now()
    WHERE id = 1;
  END IF;

  INSERT INTO public.tribulation_evaluations (
    eval_date, status, required_minutes, actual_minutes, shortfall_ratio,
    ward_applied, qi_penalty, stone_penalty, dao_heart_debuff, ledger_id
  )
  VALUES (
    p_eval_date, v_final_status, p_required_minutes, p_actual_minutes,
    CASE WHEN v_final_status = 'penalized' THEN p_shortfall_ratio ELSE 0 END,
    v_ward_applied, v_qi_pen, v_stone_pen, v_dh_debuff, v_ledger_id
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    'tribulation_evaluated',
    jsonb_build_object(
      'eval_date', p_eval_date,
      'status', v_final_status,
      'qi_penalty', v_qi_pen,
      'stone_penalty', v_stone_pen,
      'dao_heart_debuff', v_dh_debuff,
      'ward_applied', v_ward_applied
    )
  );

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'alreadyEvaluated', false,
      'evalDate', p_eval_date,
      'status', v_final_status,
      'qiPenalty', v_qi_pen,
      'stonePenalty', v_stone_pen,
      'daoHeartDebuff', v_dh_debuff,
      'wardApplied', v_ward_applied
    )
  );
END;
$$;

-- 10. Updated rpc_export_backup & rpc_restore_backup (Full Wave 2 + v1/Wave-1 Compat)
CREATE OR REPLACE FUNCTION public.rpc_export_backup()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct JSONB;
  v_iw JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT to_jsonb(a) INTO v_acct FROM public.account_state a WHERE a.id = 1;
  SELECT to_jsonb(w) INTO v_iw FROM public.inner_world_state w WHERE w.id = 1;

  RETURN jsonb_build_object(
    'schema_version', 1,
    'exported_at', now(),
    'account_state', v_acct,
    'inner_world_state', v_iw,
    'inner_world_upgrades', COALESCE((SELECT jsonb_agg(to_jsonb(u) ORDER BY u.id ASC) FROM public.inner_world_upgrades u), '[]'::jsonb),
    'realm_definitions', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank ASC) FROM public.realm_definitions r), '[]'::jsonb),
    'settings_versions', COALESCE((SELECT jsonb_agg(to_jsonb(s) ORDER BY s.version_num ASC) FROM public.settings_versions s), '[]'::jsonb),
    'pending_settings_changes', COALESCE((SELECT jsonb_agg(to_jsonb(p) ORDER BY p.setting_key ASC) FROM public.pending_settings_changes p), '[]'::jsonb),
    'ledger_entries', COALESCE((SELECT jsonb_agg(to_jsonb(l) ORDER BY l.id ASC) FROM public.ledger_entries l), '[]'::jsonb),
    'voided_manual_entries', COALESCE((SELECT jsonb_agg(to_jsonb(v) ORDER BY v.original_ledger_id ASC) FROM public.voided_manual_entries v), '[]'::jsonb),
    'seclusion_blocks', COALESCE((SELECT jsonb_agg(to_jsonb(b) ORDER BY b.block_key ASC) FROM public.seclusion_blocks b), '[]'::jsonb),
    'toggl_quarantine', COALESCE((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.toggl_entry_id ASC) FROM public.toggl_quarantine q), '[]'::jsonb),
    'toggl_raw_entries_cache', COALESCE((SELECT jsonb_agg(to_jsonb(c) ORDER BY c.toggl_entry_id ASC) FROM public.toggl_raw_entries_cache c), '[]'::jsonb),
    'timestripe_goals_state', COALESCE((SELECT jsonb_agg(to_jsonb(t) ORDER BY t.goal_id ASC) FROM public.timestripe_goals_state t), '[]'::jsonb),
    'mohasba_sync_state', COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.external_key ASC) FROM public.mohasba_sync_state m), '[]'::jsonb),
    'custom_rewards', COALESCE((SELECT jsonb_agg(to_jsonb(cr) ORDER BY cr.created_at ASC) FROM public.custom_rewards cr), '[]'::jsonb),
    'unlocked_chapters', COALESCE((SELECT jsonb_agg(to_jsonb(uc) ORDER BY uc.novel_slug ASC, uc.chapter_id ASC) FROM public.unlocked_chapters uc), '[]'::jsonb),
    'audit_log', COALESCE((SELECT jsonb_agg(to_jsonb(al) ORDER BY al.id ASC) FROM public.audit_log al), '[]'::jsonb),
    'sect_mission_claims', COALESCE((SELECT jsonb_agg(to_jsonb(sc) ORDER BY sc.claimed_at ASC) FROM public.sect_mission_claims sc), '[]'::jsonb),
    'breakthrough_chronicle', COALESCE((SELECT jsonb_agg(to_jsonb(bc) ORDER BY bc.id ASC) FROM public.breakthrough_chronicle bc), '[]'::jsonb),
    'tribulation_evaluations', COALESCE((SELECT jsonb_agg(to_jsonb(te) ORDER BY te.eval_date ASC) FROM public.tribulation_evaluations te), '[]'::jsonb),
    'pavilion_purchases', COALESCE((SELECT jsonb_agg(to_jsonb(pp) ORDER BY pp.id ASC) FROM public.pavilion_purchases pp), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_restore_backup(p_backup JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct RECORD;
  v_iw_cur public.inner_world_state%ROWTYPE;
  v_iw_mutated BOOLEAN := false;
  v_exp_acct JSONB;
  v_exp_iw JSONB;
  v_rec JSONB;
  v_max_id BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw_cur FROM public.inner_world_state WHERE id = 1;
  IF FOUND THEN
    v_iw_mutated := v_iw_cur.fledgling_color_level IS NOT NULL
      OR v_iw_cur.immortal_potential_tier IS NOT NULL
      OR EXISTS (
        SELECT 1 FROM jsonb_each_text(COALESCE(v_iw_cur.landmarks_json, '{}'::jsonb)) kv
        WHERE COALESCE(kv.value::INTEGER, 0) > 0
      );
  END IF;

  IF v_acct.gate_initialized
     OR v_acct.settings_version <> 1
     OR v_iw_mutated
     OR EXISTS (SELECT 1 FROM public.inner_world_upgrades)
     OR EXISTS (SELECT 1 FROM public.ledger_entries)
     OR EXISTS (SELECT 1 FROM public.unlocked_chapters)
     OR EXISTS (SELECT 1 FROM public.seclusion_blocks)
     OR EXISTS (SELECT 1 FROM public.toggl_quarantine)
     OR EXISTS (SELECT 1 FROM public.toggl_raw_entries_cache)
     OR EXISTS (SELECT 1 FROM public.timestripe_goals_state)
     OR EXISTS (SELECT 1 FROM public.mohasba_sync_state)
     OR EXISTS (SELECT 1 FROM public.custom_rewards)
     OR EXISTS (SELECT 1 FROM public.pending_settings_changes)
     OR EXISTS (SELECT 1 FROM public.audit_log)
     OR EXISTS (SELECT 1 FROM public.sect_mission_claims)
     OR EXISTS (SELECT 1 FROM public.breakthrough_chronicle)
     OR EXISTS (SELECT 1 FROM public.tribulation_evaluations)
     OR EXISTS (SELECT 1 FROM public.pavilion_purchases) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'WORKSPACE_NOT_EMPTY'));
  END IF;

  IF p_backup -> 'settings_versions' IS NULL
     OR jsonb_typeof(p_backup -> 'settings_versions') <> 'array'
     OR jsonb_array_length(p_backup -> 'settings_versions') < 1 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Backup must contain at least 1 settings_versions row'));
  END IF;

  PERFORM set_config('app.restore_empty_workspace', 'true', true);
  DELETE FROM public.settings_versions WHERE true;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'realm_definitions', '[]'::jsonb))
  LOOP
    INSERT INTO public.realm_definitions (rank, tier, name_en, name_ar, base_qi_threshold, lore_summary, breakthrough_sign)
    VALUES (
      (v_rec ->> 'rank')::INTEGER, v_rec ->> 'tier', v_rec ->> 'name_en', v_rec ->> 'name_ar',
      (v_rec ->> 'base_qi_threshold')::BIGINT, v_rec ->> 'lore_summary', v_rec ->> 'breakthrough_sign'
    )
    ON CONFLICT (rank) DO UPDATE
    SET tier = EXCLUDED.tier, name_en = EXCLUDED.name_en, name_ar = EXCLUDED.name_ar,
        base_qi_threshold = EXCLUDED.base_qi_threshold, lore_summary = EXCLUDED.lore_summary,
        breakthrough_sign = EXCLUDED.breakthrough_sign;
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'settings_versions', '[]'::jsonb))
  LOOP
    INSERT INTO public.settings_versions (id, version_num, effective_from, config_json, change_summary, created_at)
    VALUES (
      (v_rec ->> 'id')::BIGINT, (v_rec ->> 'version_num')::INTEGER, (v_rec ->> 'effective_from')::TIMESTAMPTZ,
      v_rec -> 'config_json', v_rec ->> 'change_summary', COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'pending_settings_changes', '[]'::jsonb))
  LOOP
    INSERT INTO public.pending_settings_changes (setting_key, proposed_value, previous_value, reason, queued_at, effective_at)
    VALUES (
      v_rec ->> 'setting_key', v_rec -> 'proposed_value', v_rec -> 'previous_value',
      v_rec ->> 'reason', (v_rec ->> 'queued_at')::TIMESTAMPTZ, (v_rec ->> 'effective_at')::TIMESTAMPTZ
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'ledger_entries', '[]'::jsonb))
  LOOP
    INSERT INTO public.ledger_entries (
      id, source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json, created_at
    )
    VALUES (
      (v_rec ->> 'id')::BIGINT, v_rec ->> 'source', v_rec ->> 'external_id', v_rec ->> 'kind',
      (v_rec ->> 'qi_delta')::BIGINT, (v_rec ->> 'stone_delta')::BIGINT, (v_rec ->> 'credit_delta')::BIGINT,
      (v_rec ->> 'effective_date')::DATE, v_rec ->> 'title', COALESCE(v_rec -> 'metadata_json', '{}'::jsonb),
      COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'voided_manual_entries', '[]'::jsonb))
  LOOP
    INSERT INTO public.voided_manual_entries (original_ledger_id, reversal_ledger_id, voided_at)
    VALUES ((v_rec ->> 'original_ledger_id')::BIGINT, (v_rec ->> 'reversal_ledger_id')::BIGINT, COALESCE((v_rec ->> 'voided_at')::TIMESTAMPTZ, now()));
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'seclusion_blocks', '[]'::jsonb))
  LOOP
    INSERT INTO public.seclusion_blocks (
      block_key, source, settings_version_id, start_at, end_at, effective_date, active_seconds, excluded_gap_seconds,
      constituent_entry_ids, dao_heart_bonus_pct, qi_multiplier,
      inner_world_qi_bonus_pct, inner_world_stone_bonus_pct, elixir_qi_cap,
      net_qi, net_stones, is_frozen, is_active, updated_at
    )
    VALUES (
      v_rec ->> 'block_key', v_rec ->> 'source', (v_rec ->> 'settings_version_id')::BIGINT,
      (v_rec ->> 'start_at')::TIMESTAMPTZ, (v_rec ->> 'end_at')::TIMESTAMPTZ, (v_rec ->> 'effective_date')::DATE,
      (v_rec ->> 'active_seconds')::INTEGER, COALESCE((v_rec ->> 'excluded_gap_seconds')::INTEGER, 0),
      ARRAY(SELECT jsonb_array_elements_text(v_rec -> 'constituent_entry_ids')::BIGINT),
      (v_rec ->> 'dao_heart_bonus_pct')::NUMERIC,
      COALESCE((v_rec ->> 'qi_multiplier')::NUMERIC, 1.000),
      COALESCE((v_rec ->> 'inner_world_qi_bonus_pct')::NUMERIC, 0),
      COALESCE((v_rec ->> 'inner_world_stone_bonus_pct')::NUMERIC, 0),
      NULLIF(v_rec ->> 'elixir_qi_cap', '')::INTEGER,
      (v_rec ->> 'net_qi')::BIGINT, (v_rec ->> 'net_stones')::BIGINT,
      (v_rec ->> 'is_frozen')::BOOLEAN, (v_rec ->> 'is_active')::BOOLEAN, COALESCE((v_rec ->> 'updated_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'toggl_quarantine', '[]'::jsonb))
  LOOP
    INSERT INTO public.toggl_quarantine (
      toggl_entry_id, workspace_id, project_id, description, start_at, raw_stop_at, raw_duration_sec,
      status, capped_duration_sec, effective_stop_at, resolved_at, created_at
    )
    VALUES (
      (v_rec ->> 'toggl_entry_id')::BIGINT, (v_rec ->> 'workspace_id')::BIGINT, NULLIF(v_rec ->> 'project_id', '')::BIGINT,
      v_rec ->> 'description', (v_rec ->> 'start_at')::TIMESTAMPTZ, (v_rec ->> 'raw_stop_at')::TIMESTAMPTZ,
      (v_rec ->> 'raw_duration_sec')::INTEGER, v_rec ->> 'status', NULLIF(v_rec ->> 'capped_duration_sec', '')::INTEGER,
      NULLIF(v_rec ->> 'effective_stop_at', '')::TIMESTAMPTZ, NULLIF(v_rec ->> 'resolved_at', '')::TIMESTAMPTZ,
      COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'toggl_raw_entries_cache', '[]'::jsonb))
  LOOP
    INSERT INTO public.toggl_raw_entries_cache (
      toggl_entry_id, workspace_id, project_id, description, start_at, stop_at, duration_sec, synced_at
    )
    VALUES (
      (v_rec ->> 'toggl_entry_id')::BIGINT, (v_rec ->> 'workspace_id')::BIGINT, NULLIF(v_rec ->> 'project_id', '')::BIGINT,
      v_rec ->> 'description', (v_rec ->> 'start_at')::TIMESTAMPTZ, (v_rec ->> 'stop_at')::TIMESTAMPTZ,
      (v_rec ->> 'duration_sec')::INTEGER, COALESCE((v_rec ->> 'synced_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'timestripe_goals_state', '[]'::jsonb))
  LOOP
    INSERT INTO public.timestripe_goals_state (
      goal_id, space_id, title, horizon, status, first_credited_at, settings_version_id,
      dao_heart_bonus_pct, credited_qi, credited_stones, net_qi, net_stones, updated_at
    )
    VALUES (
      v_rec ->> 'goal_id', v_rec ->> 'space_id', v_rec ->> 'title', v_rec ->> 'horizon', v_rec ->> 'status',
      NULLIF(v_rec ->> 'first_credited_at', '')::TIMESTAMPTZ, NULLIF(v_rec ->> 'settings_version_id', '')::BIGINT,
      COALESCE((v_rec ->> 'dao_heart_bonus_pct')::NUMERIC, 0), COALESCE((v_rec ->> 'credited_qi')::BIGINT, 0),
      COALESCE((v_rec ->> 'credited_stones')::BIGINT, 0), COALESCE((v_rec ->> 'net_qi')::BIGINT, 0),
      COALESCE((v_rec ->> 'net_stones')::BIGINT, 0), COALESCE((v_rec ->> 'updated_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'mohasba_sync_state', '[]'::jsonb))
  LOOP
    INSERT INTO public.mohasba_sync_state (
      external_key, action_id, log_date, settings_version_id, status, net_qi, net_stones, updated_at
    )
    VALUES (
      v_rec ->> 'external_key', v_rec ->> 'action_id', (v_rec ->> 'log_date')::DATE,
      (v_rec ->> 'settings_version_id')::BIGINT, v_rec ->> 'status',
      COALESCE((v_rec ->> 'net_qi')::BIGINT, 0), COALESCE((v_rec ->> 'net_stones')::BIGINT, 0),
      COALESCE((v_rec ->> 'updated_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'custom_rewards', '[]'::jsonb))
  LOOP
    INSERT INTO public.custom_rewards (id, title, description, cost_stones, cooldown_minutes, last_redeemed_at, is_archived, created_at)
    VALUES (
      (v_rec ->> 'id')::UUID, v_rec ->> 'title', v_rec ->> 'description', (v_rec ->> 'cost_stones')::INTEGER,
      COALESCE((v_rec ->> 'cooldown_minutes')::INTEGER, 0), NULLIF(v_rec ->> 'last_redeemed_at', '')::TIMESTAMPTZ,
      COALESCE((v_rec ->> 'is_archived')::BOOLEAN, false), COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'unlocked_chapters', '[]'::jsonb))
  LOOP
    INSERT INTO public.unlocked_chapters (novel_slug, chapter_id, payment_method, ledger_entry_id, unlocked_at)
    VALUES (
      v_rec ->> 'novel_slug', (v_rec ->> 'chapter_id')::INTEGER, v_rec ->> 'payment_method',
      (v_rec ->> 'ledger_entry_id')::BIGINT, COALESCE((v_rec ->> 'unlocked_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'sect_mission_claims', '[]'::jsonb))
  LOOP
    INSERT INTO public.sect_mission_claims (
      claim_key, period_type, period_key, mission_id, title,
      qi_awarded, stones_awarded, essence_awarded, contribution_awarded, ledger_id, claimed_at
    )
    VALUES (
      v_rec ->> 'claim_key', v_rec ->> 'period_type', v_rec ->> 'period_key', v_rec ->> 'mission_id', v_rec ->> 'title',
      COALESCE((v_rec ->> 'qi_awarded')::INTEGER, 0), COALESCE((v_rec ->> 'stones_awarded')::INTEGER, 0),
      COALESCE((v_rec ->> 'essence_awarded')::INTEGER, 0), COALESCE((v_rec ->> 'contribution_awarded')::INTEGER, 0),
      NULLIF(v_rec ->> 'ledger_id', '')::BIGINT, COALESCE((v_rec ->> 'claimed_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'breakthrough_chronicle', '[]'::jsonb))
  LOOP
    INSERT INTO public.breakthrough_chronicle (
      id, from_rank, to_rank, realm_name_ar, realm_name_en, tier,
      cumulative_qi_at, dao_heart_at, longest_block_sec_at, days_since_prev, metadata_json, reached_at
    )
    VALUES (
      (v_rec ->> 'id')::BIGINT, (v_rec ->> 'from_rank')::INTEGER, (v_rec ->> 'to_rank')::INTEGER,
      v_rec ->> 'realm_name_ar', v_rec ->> 'realm_name_en', v_rec ->> 'tier',
      (v_rec ->> 'cumulative_qi_at')::BIGINT, COALESCE((v_rec ->> 'dao_heart_at')::NUMERIC, 0),
      COALESCE((v_rec ->> 'longest_block_sec_at')::INTEGER, 0), NULLIF(v_rec ->> 'days_since_prev', '')::INTEGER,
      COALESCE(v_rec -> 'metadata_json', '{}'::jsonb), COALESCE((v_rec ->> 'reached_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'tribulation_evaluations', '[]'::jsonb))
  LOOP
    INSERT INTO public.tribulation_evaluations (
      eval_date, status, required_minutes, actual_minutes, shortfall_ratio,
      ward_applied, qi_penalty, stone_penalty, dao_heart_debuff, ledger_id, evaluated_at
    )
    VALUES (
      (v_rec ->> 'eval_date')::DATE, v_rec ->> 'status', (v_rec ->> 'required_minutes')::INTEGER,
      (v_rec ->> 'actual_minutes')::INTEGER, COALESCE((v_rec ->> 'shortfall_ratio')::NUMERIC, 0),
      COALESCE((v_rec ->> 'ward_applied')::BOOLEAN, false), COALESCE((v_rec ->> 'qi_penalty')::INTEGER, 0),
      COALESCE((v_rec ->> 'stone_penalty')::INTEGER, 0), COALESCE((v_rec ->> 'dao_heart_debuff')::NUMERIC, 0),
      NULLIF(v_rec ->> 'ledger_id', '')::BIGINT, COALESCE((v_rec ->> 'evaluated_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'pavilion_purchases', '[]'::jsonb))
  LOOP
    INSERT INTO public.pavilion_purchases (
      id, item_id, effective_date, period_week, cost_stones, ledger_id, metadata_json, purchased_at
    )
    VALUES (
      (v_rec ->> 'id')::BIGINT, v_rec ->> 'item_id', (v_rec ->> 'effective_date')::DATE, v_rec ->> 'period_week',
      (v_rec ->> 'cost_stones')::INTEGER, NULLIF(v_rec ->> 'ledger_id', '')::BIGINT,
      COALESCE(v_rec -> 'metadata_json', '{}'::jsonb), COALESCE((v_rec ->> 'purchased_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  -- Wave 2 Inner World restore (singleton upsert + upgrade audit rows)
  v_exp_iw := p_backup -> 'inner_world_state';
  IF v_exp_iw IS NOT NULL AND jsonb_typeof(v_exp_iw) = 'object' THEN
    INSERT INTO public.inner_world_state (
      id, landmarks_json, fledgling_color_level, immortal_potential_tier, preferred_unit_mode, updated_at
    )
    VALUES (
      1,
      COALESCE(v_exp_iw -> 'landmarks_json', '{}'::jsonb),
      NULLIF(v_exp_iw ->> 'fledgling_color_level', '')::SMALLINT,
      NULLIF(v_exp_iw ->> 'immortal_potential_tier', '')::SMALLINT,
      COALESCE(NULLIF(v_exp_iw ->> 'preferred_unit_mode', ''), 'cosmic'),
      COALESCE((v_exp_iw ->> 'updated_at')::TIMESTAMPTZ, now())
    )
    ON CONFLICT (id) DO UPDATE
    SET landmarks_json = EXCLUDED.landmarks_json,
        fledgling_color_level = EXCLUDED.fledgling_color_level,
        immortal_potential_tier = EXCLUDED.immortal_potential_tier,
        preferred_unit_mode = EXCLUDED.preferred_unit_mode,
        updated_at = EXCLUDED.updated_at;
  END IF;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'inner_world_upgrades', '[]'::jsonb))
  LOOP
    INSERT INTO public.inner_world_upgrades (
      id, action_kind, target_key, from_level, to_level, essence_cost, metadata_json, created_at
    )
    VALUES (
      (v_rec ->> 'id')::BIGINT, v_rec ->> 'action_kind', v_rec ->> 'target_key',
      (v_rec ->> 'from_level')::SMALLINT, (v_rec ->> 'to_level')::SMALLINT,
      (v_rec ->> 'essence_cost')::INTEGER, COALESCE(v_rec -> 'metadata_json', '{}'::jsonb),
      COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'audit_log', '[]'::jsonb))
  LOOP
    INSERT INTO public.audit_log (id, event_type, payload_json, created_at)
    VALUES ((v_rec ->> 'id')::BIGINT, v_rec ->> 'event_type', v_rec -> 'payload_json', COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, now()));
  END LOOP;

  v_exp_acct := p_backup -> 'account_state';
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  IF v_exp_acct IS NULL
     OR (v_exp_acct ->> 'cumulative_qi') IS NULL
     OR (v_exp_acct ->> 'stone_balance') IS NULL
     OR (v_exp_acct ->> 'credit_balance') IS NULL
     OR v_acct.cumulative_qi IS DISTINCT FROM (v_exp_acct ->> 'cumulative_qi')::BIGINT
     OR v_acct.stone_balance IS DISTINCT FROM (v_exp_acct ->> 'stone_balance')::BIGINT
     OR v_acct.credit_balance IS DISTINCT FROM (v_exp_acct ->> 'credit_balance')::BIGINT THEN
    RAISE EXCEPTION 'Backup balance parity mismatch: ledger sum does not match exported account_state';
  END IF;

  UPDATE public.account_state
  SET current_realm_rank = (v_exp_acct ->> 'current_realm_rank')::INTEGER,
      gate_initialized = (v_exp_acct ->> 'gate_initialized')::BOOLEAN,
      settings_version = (v_exp_acct ->> 'settings_version')::INTEGER,
      dao_heart_score = COALESCE((v_exp_acct ->> 'dao_heart_score')::NUMERIC, 0),
      dao_heart_bonus_pct = COALESCE((v_exp_acct ->> 'dao_heart_bonus_pct')::NUMERIC, 0),
      dao_heart_computed_at = NULLIF(v_exp_acct ->> 'dao_heart_computed_at', '')::TIMESTAMPTZ,
      toggl_baseline_connected_at = NULLIF(v_exp_acct ->> 'toggl_baseline_connected_at', '')::TIMESTAMPTZ,
      toggl_cache_synced_at = NULLIF(v_exp_acct ->> 'toggl_cache_synced_at', '')::TIMESTAMPTZ,
      toggl_active_entry_json = CASE
        WHEN v_exp_acct -> 'toggl_active_entry_json' IS NULL
          OR jsonb_typeof(v_exp_acct -> 'toggl_active_entry_json') = 'null'
        THEN NULL
        ELSE v_exp_acct -> 'toggl_active_entry_json'
      END,
      timestripe_space_baselines = COALESCE(v_exp_acct -> 'timestripe_space_baselines', '{}'::jsonb),
      mohasba_baseline_date = NULLIF(v_exp_acct ->> 'mohasba_baseline_date', '')::DATE,
      world_essence = COALESCE((v_exp_acct ->> 'world_essence')::BIGINT, 0),
      sect_contribution = COALESCE((v_exp_acct ->> 'sect_contribution')::BIGINT, 0),
      tribulation_baseline_date = NULLIF(v_exp_acct ->> 'tribulation_baseline_date', '')::DATE,
      dao_heart_tribulation_debuff = COALESCE((v_exp_acct ->> 'dao_heart_tribulation_debuff')::NUMERIC, 0),
      dao_heart_tribulation_date = NULLIF(v_exp_acct ->> 'dao_heart_tribulation_date', '')::DATE,
      dao_heart_incense_bonus = COALESCE((v_exp_acct ->> 'dao_heart_incense_bonus')::NUMERIC, 0),
      dao_heart_incense_date = NULLIF(v_exp_acct ->> 'dao_heart_incense_date', '')::DATE,
      active_effects_json = COALESCE(v_exp_acct -> 'active_effects_json', '{}'::jsonb),
      updated_at = now()
  WHERE id = 1;

  SELECT MAX(id) INTO v_max_id FROM public.ledger_entries;
  PERFORM setval(pg_get_serial_sequence('public.ledger_entries', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.settings_versions;
  PERFORM setval(pg_get_serial_sequence('public.settings_versions', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.audit_log;
  PERFORM setval(pg_get_serial_sequence('public.audit_log', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.breakthrough_chronicle;
  PERFORM setval(pg_get_serial_sequence('public.breakthrough_chronicle', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.pavilion_purchases;
  PERFORM setval(pg_get_serial_sequence('public.pavilion_purchases', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.inner_world_upgrades;
  PERFORM setval(pg_get_serial_sequence('public.inner_world_upgrades', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('backup_restored', jsonb_build_object('restored_at', now(), 'exported_at', p_backup ->> 'exported_at'));

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('restored', true));
END;
$$;

-- 11. Strict Function Execution Grants
REVOKE ALL ON FUNCTION internal.compute_inner_world_passives(INTEGER, NUMERIC, BOOLEAN, JSONB) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.compute_foundation_eligibility(DATE) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.compute_effective_dao_heart(public.account_state, JSONB, DATE) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.reconcile_toggl_blocks(TIMESTAMPTZ, JSONB, TEXT, DATE) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_resolve_quarantine(BIGINT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, JSONB, TEXT, TEXT, TEXT, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_resolve_quarantine(BIGINT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, JSONB, TEXT, TEXT, TEXT, DATE) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_upgrade_inner_world_landmark(TEXT, DATE, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_upgrade_inner_world_landmark(TEXT, DATE, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_refine_foundation(TEXT, SMALLINT, DATE, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_refine_foundation(TEXT, SMALLINT, DATE, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_breakthrough(INTEGER, BOOLEAN, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_breakthrough(INTEGER, BOOLEAN, DATE) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_claim_sect_mission(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_claim_sect_mission(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_record_tribulation(DATE, DATE, TEXT, INTEGER, INTEGER, NUMERIC, INTEGER, INTEGER, NUMERIC, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_tribulation(DATE, DATE, TEXT, INTEGER, INTEGER, NUMERIC, INTEGER, INTEGER, NUMERIC, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_export_backup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_export_backup() TO service_role;

REVOKE ALL ON FUNCTION public.rpc_restore_backup(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_restore_backup(JSONB) TO service_role;
