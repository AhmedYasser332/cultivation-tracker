-- Project A: Cultivation Supabase (eu-west-1)
-- Migration 0004: Gamification Wave 1 — Sect Hall, Breakthrough Chronicle,
-- Daily Focus Tribulation, 10-Item Cultivation Pavilion, Meridian Elixir persistence,
-- Effective Dao Heart SQL helper, and Backup/Restore parity.
-- Complies strictly with ADR-001 (explicit WHERE on every UPDATE/DELETE) and
-- trg_sync_account_balances (ledger balances mutated exclusively via ledger_entries).

-- ============================================================================
-- 1. Core Table Extensions
-- ============================================================================
ALTER TABLE public.account_state
  ADD COLUMN IF NOT EXISTS world_essence BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS sect_contribution BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tribulation_baseline_date DATE,
  ADD COLUMN IF NOT EXISTS dao_heart_tribulation_debuff NUMERIC(5, 2) NOT NULL DEFAULT 0
    CHECK (dao_heart_tribulation_debuff >= 0 AND dao_heart_tribulation_debuff <= 30),
  ADD COLUMN IF NOT EXISTS dao_heart_tribulation_date DATE,
  ADD COLUMN IF NOT EXISTS dao_heart_incense_bonus NUMERIC(5, 2) NOT NULL DEFAULT 0
    CHECK (dao_heart_incense_bonus >= 0 AND dao_heart_incense_bonus <= 20),
  ADD COLUMN IF NOT EXISTS dao_heart_incense_date DATE,
  ADD COLUMN IF NOT EXISTS active_effects_json JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.seclusion_blocks
  ADD COLUMN IF NOT EXISTS qi_multiplier NUMERIC(5, 3) NOT NULL DEFAULT 1.000
    CHECK (qi_multiplier >= 1.000 AND qi_multiplier <= 2.000);

-- Expand ledger_entries CHECK constraints
ALTER TABLE public.ledger_entries
  DROP CONSTRAINT IF EXISTS ledger_entries_source_check,
  ADD CONSTRAINT ledger_entries_source_check
    CHECK (source IN ('toggl', 'timestripe', 'mohasba', 'manual', 'shop', 'novel_gate', 'quarantine', 'sect', 'tribulation'));

ALTER TABLE public.ledger_entries
  DROP CONSTRAINT IF EXISTS ledger_entries_kind_check,
  ADD CONSTRAINT ledger_entries_kind_check
    CHECK (kind IN (
      'earn', 'reconcile_delta', 'reconcile_reversal', 'manual_void',
      'spend_stones', 'buy_bundle', 'unlock_chapter', 'redeem_custom',
      'sect_mission', 'buy_pavilion_item', 'tribulation_penalty', 'breakthrough_bonus'
    ));

-- ============================================================================
-- 2. New Wave 1 Tables (Default-Deny RLS + service_role grants)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.sect_mission_claims (
  claim_key TEXT PRIMARY KEY,
  period_type TEXT NOT NULL CHECK (period_type IN ('daily', 'weekly')),
  period_key TEXT NOT NULL,
  mission_id TEXT NOT NULL,
  title TEXT NOT NULL,
  qi_awarded INTEGER NOT NULL DEFAULT 0,
  stones_awarded INTEGER NOT NULL DEFAULT 0,
  essence_awarded INTEGER NOT NULL DEFAULT 0,
  contribution_awarded INTEGER NOT NULL DEFAULT 0,
  ledger_id BIGINT REFERENCES public.ledger_entries(id),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sect_mission_claims_claimed_at
  ON public.sect_mission_claims (claimed_at DESC);

CREATE TABLE IF NOT EXISTS public.breakthrough_chronicle (
  id BIGSERIAL PRIMARY KEY,
  from_rank INTEGER NOT NULL,
  to_rank INTEGER NOT NULL,
  realm_name_ar TEXT NOT NULL,
  realm_name_en TEXT NOT NULL,
  tier TEXT NOT NULL,
  cumulative_qi_at BIGINT NOT NULL,
  dao_heart_at NUMERIC(5, 2) NOT NULL DEFAULT 0,
  longest_block_sec_at INTEGER NOT NULL DEFAULT 0,
  days_since_prev INTEGER,
  reached_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_breakthrough_chronicle_reached_at
  ON public.breakthrough_chronicle (reached_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS public.tribulation_evaluations (
  eval_date DATE PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('passed', 'exempt_rest_day', 'exempt_talisman', 'exempt_disabled', 'penalized')),
  required_minutes INTEGER NOT NULL,
  actual_minutes INTEGER NOT NULL,
  shortfall_ratio NUMERIC(5, 4) NOT NULL DEFAULT 0,
  ward_applied BOOLEAN NOT NULL DEFAULT false,
  qi_penalty INTEGER NOT NULL DEFAULT 0,
  stone_penalty INTEGER NOT NULL DEFAULT 0,
  dao_heart_debuff NUMERIC(5, 2) NOT NULL DEFAULT 0,
  ledger_id BIGINT REFERENCES public.ledger_entries(id),
  evaluated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_tribulation_evaluations_date
  ON public.tribulation_evaluations (eval_date DESC);

CREATE TABLE IF NOT EXISTS public.pavilion_purchases (
  id BIGSERIAL PRIMARY KEY,
  item_id TEXT NOT NULL,
  effective_date DATE NOT NULL,
  period_week TEXT NOT NULL,
  cost_stones INTEGER NOT NULL CHECK (cost_stones >= 1),
  ledger_id BIGINT REFERENCES public.ledger_entries(id),
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pavilion_purchases_item_date
  ON public.pavilion_purchases (item_id, effective_date DESC);

CREATE INDEX IF NOT EXISTS idx_pavilion_purchases_item_week
  ON public.pavilion_purchases (item_id, period_week DESC);

DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOR v_tbl IN SELECT unnest(ARRAY[
    'sect_mission_claims',
    'breakthrough_chronicle',
    'tribulation_evaluations',
    'pavilion_purchases'
  ])
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated;', v_tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', v_tbl);
  END LOOP;
END;
$$;

REVOKE ALL ON SEQUENCE public.breakthrough_chronicle_id_seq FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.pavilion_purchases_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.breakthrough_chronicle_id_seq TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.pavilion_purchases_id_seq TO service_role;

-- ============================================================================
-- 3. Internal Helper: Effective Dao Heart (Non-Destructive Daily Modifiers)
-- ============================================================================
CREATE OR REPLACE FUNCTION internal.compute_effective_dao_heart(
  p_acct public.account_state,
  p_cfg JSONB,
  p_today_iso DATE
)
RETURNS TABLE(effective_score NUMERIC(5, 2), effective_bonus_pct NUMERIC(5, 2))
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw NUMERIC;
  v_debuff NUMERIC := 0;
  v_incense NUMERIC := 0;
  v_eff NUMERIC;
  v_floor NUMERIC;
  v_max_bonus NUMERIC;
  v_bonus NUMERIC := 0;
BEGIN
  v_raw := LEAST(100, GREATEST(0, COALESCE(p_acct.dao_heart_score, 0)));
  IF p_today_iso IS NOT NULL AND p_acct.dao_heart_tribulation_date IS NOT DISTINCT FROM p_today_iso THEN
    v_debuff := LEAST(30, GREATEST(0, COALESCE(p_acct.dao_heart_tribulation_debuff, 0)));
  END IF;
  IF p_today_iso IS NOT NULL AND p_acct.dao_heart_incense_date IS NOT DISTINCT FROM p_today_iso THEN
    v_incense := LEAST(20, GREATEST(0, COALESCE(p_acct.dao_heart_incense_bonus, 0)));
  END IF;

  v_eff := ROUND(LEAST(100, GREATEST(0, v_raw - v_debuff + v_incense)), 2);
  v_floor := LEAST(99, GREATEST(0, COALESCE((p_cfg #>> '{mohasba,dao_heart_floor}')::NUMERIC, 50)));
  v_max_bonus := LEAST(50, GREATEST(0, COALESCE((p_cfg #>> '{mohasba,max_dao_heart_bonus_pct}')::NUMERIC, 20)));

  IF v_eff > v_floor THEN
    v_bonus := ROUND(((v_eff - v_floor) / (100.0 - v_floor)) * v_max_bonus, 2);
  END IF;

  RETURN QUERY SELECT v_eff::NUMERIC(5, 2), v_bonus::NUMERIC(5, 2);
END;
$$;

-- ============================================================================
-- 4. Drop Old Overloaded Signatures Before Recreating with p_today_iso
-- ============================================================================
DROP FUNCTION IF EXISTS internal.reconcile_toggl_blocks(TIMESTAMPTZ, JSONB, TEXT);
DROP FUNCTION IF EXISTS public.rpc_apply_toggl_sync(TEXT, TIMESTAMPTZ, JSONB, BIGINT[], TIMESTAMPTZ, JSONB, JSONB, JSONB);
DROP FUNCTION IF EXISTS public.rpc_resolve_quarantine(BIGINT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, JSONB, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.rpc_apply_mohasba_sync(TEXT, NUMERIC, NUMERIC, JSONB, JSONB, JSONB, JSONB);
DROP FUNCTION IF EXISTS public.rpc_breakthrough(INTEGER, BOOLEAN);

-- ============================================================================
-- 5. Upgraded internal.reconcile_toggl_blocks (Meridian Elixir + Effective DH)
-- ============================================================================
CREATE OR REPLACE FUNCTION internal.reconcile_toggl_blocks(
  p_freeze_before TIMESTAMPTZ,
  p_candidate_blocks JSONB,
  p_ledger_source TEXT DEFAULT 'toggl',
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE(qi_delta BIGINT, stone_delta BIGINT)
LANGUAGE plpgsql
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct public.account_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_account_bonus NUMERIC(5, 2);
  v_elixir_charges INTEGER := 0;
  v_elixir_armed_at TIMESTAMPTZ;
  v_elixir_consumed BOOLEAN := false;
  v_total_qi BIGINT := 0;
  v_total_stones BIGINT := 0;
  v_seen_keys TEXT[] := ARRAY[]::TEXT[];
  v_blk JSONB;
  v_block_key TEXT;
  v_entry_ids BIGINT[];
  v_pred_bonus NUMERIC(5, 2);
  v_pred_mult NUMERIC(5, 3);
  v_bonus NUMERIC(5, 2);
  v_qi_mult NUMERIC(5, 3);
  v_base_qi NUMERIC;
  v_target_qi BIGINT;
  v_target_stones BIGINT;
  v_existing RECORD;
  v_prev_qi BIGINT;
  v_prev_stones BIGINT;
  v_d_qi BIGINT;
  v_d_stones BIGINT;
  v_vanished RECORD;
  v_new_effects JSONB;
BEGIN
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
  v_account_bonus := COALESCE(v_eff_dh.effective_bonus_pct, 0);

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
  SELECT block_key, constituent_entry_ids, dao_heart_bonus_pct, qi_multiplier
  FROM public.seclusion_blocks
  WHERE is_active = true AND is_frozen = false;

  -- Step 2: Upsert each candidate mutable block ordered chronologically (start_at ASC)
  FOR v_blk IN
    SELECT value
    FROM jsonb_array_elements(COALESCE(p_candidate_blocks, '[]'::jsonb))
    ORDER BY (value ->> 'start_at')::TIMESTAMPTZ ASC, (value ->> 'block_key') ASC
  LOOP
    v_block_key := v_blk ->> 'block_key';
    v_entry_ids := ARRAY(SELECT jsonb_array_elements_text(v_blk -> 'constituent_entry_ids')::BIGINT);
    v_seen_keys := array_append(v_seen_keys, v_block_key);

    SELECT is_active, is_frozen, net_qi, net_stones
    INTO v_existing
    FROM public.seclusion_blocks
    WHERE block_key = v_block_key;

    IF FOUND AND v_existing.is_frozen THEN
      CONTINUE;
    END IF;

    SELECT MAX(snap.dao_heart_bonus_pct), MAX(snap.qi_multiplier)
    INTO v_pred_bonus, v_pred_mult
    FROM pg_temp.tmp_mutable_seclusion_snap snap
    WHERE snap.block_key = v_block_key OR snap.constituent_entry_ids && v_entry_ids;

    v_bonus := COALESCE(v_pred_bonus, v_account_bonus, 0);

    IF COALESCE(v_pred_mult, 1.000) > 1.000 THEN
      v_qi_mult := v_pred_mult;
    ELSIF v_elixir_charges > 0
      AND (v_blk ->> 'active_seconds')::INTEGER >= 900
      AND (v_elixir_armed_at IS NULL OR (v_blk ->> 'end_at')::TIMESTAMPTZ >= v_elixir_armed_at)
    THEN
      v_qi_mult := 1.250;
      v_elixir_charges := v_elixir_charges - 1;
      v_elixir_consumed := true;
    ELSE
      v_qi_mult := 1.000;
    END IF;

    v_base_qi := (v_blk ->> 'base_qi')::NUMERIC;
    v_target_qi := ROUND(v_base_qi * v_qi_mult * (1.0 + v_bonus / 100.0))::BIGINT;
    v_target_stones := (v_blk ->> 'target_stones')::BIGINT;

    IF FOUND AND v_existing.is_active THEN
      v_prev_qi := v_existing.net_qi;
      v_prev_stones := v_existing.net_stones;
    ELSE
      v_prev_qi := 0;
      v_prev_stones := 0;
    END IF;

    INSERT INTO public.seclusion_blocks (
      block_key, source, settings_version_id, start_at, end_at, effective_date,
      active_seconds, excluded_gap_seconds, constituent_entry_ids, dao_heart_bonus_pct,
      qi_multiplier, net_qi, net_stones, is_frozen, is_active, updated_at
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
          'qi_multiplier', v_qi_mult
        )
      );

      v_total_qi := v_total_qi + v_d_qi;
      v_total_stones := v_total_stones + v_d_stones;
    END IF;
  END LOOP;

  IF v_elixir_consumed THEN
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

-- ============================================================================
-- 6. Recreated Sync & Quarantine RPCs with p_today_iso
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_apply_toggl_sync(
  p_lock_owner_id TEXT,
  p_freeze_before TIMESTAMPTZ,
  p_quarantine_upserts JSONB,
  p_current_over_threshold_ids BIGINT[],
  p_reconcile_from TIMESTAMPTZ,
  p_raw_entries_cache JSONB,
  p_active_entry_json JSONB,
  p_candidate_blocks JSONB,
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_q JSONB;
  v_r JSONB;
  v_res RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  IF NOT EXISTS (
    SELECT 1 FROM public.sync_locks
    WHERE lock_key = 'sync:toggl'
      AND owner_id = p_lock_owner_id
      AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'SYNC_IN_PROGRESS', 'detail', 'Toggl sync lock lost or expired'));
  END IF;

  DELETE FROM public.toggl_raw_entries_cache WHERE true;
  FOR v_r IN SELECT value FROM jsonb_array_elements(COALESCE(p_raw_entries_cache, '[]'::jsonb))
  LOOP
    INSERT INTO public.toggl_raw_entries_cache (
      toggl_entry_id, workspace_id, project_id, description, start_at, stop_at, duration_sec, synced_at
    )
    VALUES (
      (v_r ->> 'toggl_entry_id')::BIGINT,
      (v_r ->> 'workspace_id')::BIGINT,
      NULLIF(v_r ->> 'project_id', '')::BIGINT,
      v_r ->> 'description',
      (v_r ->> 'start_at')::TIMESTAMPTZ,
      (v_r ->> 'stop_at')::TIMESTAMPTZ,
      (v_r ->> 'duration_sec')::INTEGER,
      now()
    )
    ON CONFLICT (toggl_entry_id) DO UPDATE
    SET workspace_id = EXCLUDED.workspace_id,
        project_id = EXCLUDED.project_id,
        description = EXCLUDED.description,
        start_at = EXCLUDED.start_at,
        stop_at = EXCLUDED.stop_at,
        duration_sec = EXCLUDED.duration_sec,
        synced_at = now();
  END LOOP;

  UPDATE public.account_state
  SET toggl_cache_synced_at = now(),
      toggl_active_entry_json = p_active_entry_json,
      tribulation_baseline_date = COALESCE(tribulation_baseline_date, p_today_iso),
      updated_at = now()
  WHERE id = 1;

  FOR v_q IN SELECT value FROM jsonb_array_elements(COALESCE(p_quarantine_upserts, '[]'::jsonb))
  LOOP
    INSERT INTO public.toggl_quarantine (
      toggl_entry_id, workspace_id, project_id, description, start_at, raw_stop_at, raw_duration_sec, status
    )
    VALUES (
      (v_q ->> 'toggl_entry_id')::BIGINT,
      (v_q ->> 'workspace_id')::BIGINT,
      NULLIF(v_q ->> 'project_id', '')::BIGINT,
      v_q ->> 'description',
      (v_q ->> 'start_at')::TIMESTAMPTZ,
      (v_q ->> 'raw_stop_at')::TIMESTAMPTZ,
      (v_q ->> 'raw_duration_sec')::INTEGER,
      'pending'
    )
    ON CONFLICT (toggl_entry_id) DO UPDATE
    SET workspace_id = EXCLUDED.workspace_id,
        project_id = EXCLUDED.project_id,
        description = EXCLUDED.description,
        start_at = EXCLUDED.start_at,
        raw_stop_at = EXCLUDED.raw_stop_at,
        raw_duration_sec = EXCLUDED.raw_duration_sec,
        capped_duration_sec = CASE
          WHEN public.toggl_quarantine.capped_duration_sec IS NULL THEN NULL
          ELSE LEAST(public.toggl_quarantine.capped_duration_sec, EXCLUDED.raw_duration_sec)
        END,
        effective_stop_at = CASE
          WHEN public.toggl_quarantine.status = 'capped' AND public.toggl_quarantine.capped_duration_sec IS NOT NULL
            THEN EXCLUDED.start_at + make_interval(secs => LEAST(public.toggl_quarantine.capped_duration_sec, EXCLUDED.raw_duration_sec))
          WHEN public.toggl_quarantine.status = 'approved'
            THEN EXCLUDED.raw_stop_at
          ELSE public.toggl_quarantine.effective_stop_at
        END;
  END LOOP;

  DELETE FROM public.toggl_quarantine
  WHERE status = 'pending'
    AND raw_stop_at >= p_reconcile_from
    AND NOT (toggl_entry_id = ANY(COALESCE(p_current_over_threshold_ids, ARRAY[]::BIGINT[])));

  SELECT qi_delta, stone_delta INTO v_res
  FROM internal.reconcile_toggl_blocks(p_freeze_before, p_candidate_blocks, 'toggl', p_today_iso);

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object('qiDelta', COALESCE(v_res.qi_delta, 0), 'stoneDelta', COALESCE(v_res.stone_delta, 0))
  );
END;
$$;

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
  v_cfg JSONB;
  v_eff_dh RECORD;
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
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);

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
        v_late_qi := ROUND(((p_late_block ->> 'base_qi')::NUMERIC) * (1.0 + COALESCE(v_eff_dh.effective_bonus_pct, 0) / 100.0))::BIGINT;
        v_late_stones := (p_late_block ->> 'target_stones')::BIGINT;

        INSERT INTO public.seclusion_blocks (
          block_key, source, settings_version_id, start_at, end_at, effective_date,
          active_seconds, excluded_gap_seconds, constituent_entry_ids, dao_heart_bonus_pct,
          qi_multiplier, net_qi, net_stones, is_frozen, is_active, updated_at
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
            jsonb_build_object('entry_id', p_entry_id, 'action', p_action, 'late', true)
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

CREATE OR REPLACE FUNCTION public.rpc_apply_mohasba_sync(
  p_lock_owner_id TEXT,
  p_dao_heart_score NUMERIC,
  p_dao_heart_bonus_pct NUMERIC,
  p_catalog_periods JSONB,
  p_catalog_actions JSONB,
  p_catalog_settings JSONB,
  p_state_ops JSONB,
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_op JSONB;
  v_total_qi BIGINT := 0;
  v_total_stones BIGINT := 0;
  v_d_qi BIGINT;
  v_d_stones BIGINT;
  v_acct public.account_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  IF NOT EXISTS (
    SELECT 1 FROM public.sync_locks
    WHERE lock_key = 'sync:mohasba'
      AND owner_id = p_lock_owner_id
      AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'SYNC_IN_PROGRESS'));
  END IF;

  UPDATE public.account_state
  SET dao_heart_score = p_dao_heart_score,
      dao_heart_computed_at = now(),
      updated_at = now()
  WHERE id = 1;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);

  UPDATE public.account_state
  SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, p_dao_heart_bonus_pct, 0),
      updated_at = now()
  WHERE id = 1;

  INSERT INTO public.mohasba_catalog_cache (id, periods_json, actions_json, mohasba_settings_json, fetched_at)
  VALUES (1, p_catalog_periods, p_catalog_actions, p_catalog_settings, now())
  ON CONFLICT (id) DO UPDATE
  SET periods_json = EXCLUDED.periods_json,
      actions_json = EXCLUDED.actions_json,
      mohasba_settings_json = EXCLUDED.mohasba_settings_json,
      fetched_at = now();

  FOR v_op IN SELECT value FROM jsonb_array_elements(COALESCE(p_state_ops, '[]'::jsonb))
  LOOP
    v_d_qi := COALESCE((v_op ->> 'qi_delta')::BIGINT, 0);
    v_d_stones := COALESCE((v_op ->> 'stone_delta')::BIGINT, 0);

    INSERT INTO public.mohasba_sync_state (
      external_key, action_id, log_date, settings_version_id, status, net_qi, net_stones, updated_at
    )
    VALUES (
      v_op ->> 'external_key',
      v_op ->> 'action_id',
      (v_op ->> 'log_date')::DATE,
      (v_op ->> 'settings_version_id')::BIGINT,
      v_op ->> 'status',
      COALESCE((v_op ->> 'net_qi')::BIGINT, 0),
      COALESCE((v_op ->> 'net_stones')::BIGINT, 0),
      now()
    )
    ON CONFLICT (external_key) DO UPDATE
    SET status = EXCLUDED.status,
        net_qi = EXCLUDED.net_qi,
        net_stones = EXCLUDED.net_stones,
        updated_at = now();

    IF v_d_qi <> 0 OR v_d_stones <> 0 THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
      )
      VALUES (
        'mohasba',
        v_op ->> 'external_key',
        v_op ->> 'ledger_kind',
        v_d_qi,
        v_d_stones,
        0,
        (v_op ->> 'log_date')::DATE,
        v_op ->> 'title',
        jsonb_build_object('action_id', v_op ->> 'action_id', 'log_date', v_op ->> 'log_date')
      );
      v_total_qi := v_total_qi + v_d_qi;
      v_total_stones := v_total_stones + v_d_stones;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'qiDelta', v_total_qi,
      'stoneDelta', v_total_stones,
      'effectiveDaoHeartScore', COALESCE(v_eff_dh.effective_score, p_dao_heart_score),
      'effectiveDaoHeartBonusPct', COALESCE(v_eff_dh.effective_bonus_pct, p_dao_heart_bonus_pct)
    )
  );
END;
$$;

-- ============================================================================
-- 7. Upgraded rpc_breakthrough (Effective DH, Bottleneck Pill, Chronicle, Essence)
-- ============================================================================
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
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_scale NUMERIC;
  v_req_dh BOOLEAN;
  v_min_dh NUMERIC;
  v_pill_active BOOLEAN := false;
  v_effective_qi BIGINT;
  v_target_rank INTEGER;
  v_next_threshold BIGINT;
  v_from_rank INTEGER;
  v_advanced INTEGER;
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
  IF v_acct.current_realm_rank <> p_expected_rank THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'RANK_CONFLICT', 'currentRank', v_acct.current_realm_rank));
  END IF;

  IF v_acct.current_realm_rank >= 39 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'MAX_REALM_REACHED'));
  END IF;

  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);

  v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
  v_req_dh := COALESCE((v_cfg #>> '{progression,require_dao_heart_for_breakthrough}')::BOOLEAN, false);
  v_min_dh := COALESCE((v_cfg #>> '{progression,min_breakthrough_dao_heart}')::NUMERIC, 60);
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

  LOOP
    EXIT WHEN v_target_rank >= 39;
    SELECT ROUND(base_qi_threshold * v_scale)::BIGINT INTO v_next_threshold
    FROM public.realm_definitions
    WHERE rank = v_target_rank + 1;

    IF v_effective_qi < v_next_threshold THEN
      EXIT;
    END IF;

    v_target_rank := v_target_rank + 1;
    EXIT WHEN NOT p_claim_all;
  END LOOP;

  IF v_target_rank = v_from_rank THEN
    RETURN jsonb_build_object(
      'status', 400,
      'body', jsonb_build_object('error', 'INSUFFICIENT_QI', 'requiredQi', v_next_threshold, 'cumulativeQi', v_effective_qi)
    );
  END IF;

  -- Commit Bottleneck Pill +200 Qi exclusively via ledger_entries (preserves SUM(ledger) == account_state)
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

  v_advanced := v_target_rank - v_from_rank;
  v_essence_gain := v_advanced * 50;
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
    cumulative_qi_at, dao_heart_at, longest_block_sec_at, days_since_prev, reached_at
  )
  VALUES (
    v_from_rank, v_target_rank, v_realm.name_ar, v_realm.name_en, v_realm.tier,
    v_effective_qi, COALESCE(v_eff_dh.effective_score, 0), v_longest_sec, v_days_since, now()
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
      'bottleneck_pill_used', v_pill_active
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
      'bottleneckPillUsed', v_pill_active
    )
  );
END;
$$;

-- ============================================================================
-- 8. New Atomic Wave 1 RPCs (Sect Mission, Tribulation, Pavilion Shop)
-- ============================================================================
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
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  IF EXISTS (SELECT 1 FROM public.sect_mission_claims WHERE claim_key = p_claim_key) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_CLAIMED'));
  END IF;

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
        'essence_awarded', p_essence_awarded,
        'contribution_awarded', p_contribution_awarded
      )
    )
    RETURNING id INTO v_ledger_id;
  END IF;

  -- Non-ledger columns only (cumulative_qi & stone_balance synced by trigger)
  UPDATE public.account_state
  SET world_essence = world_essence + GREATEST(0, p_essence_awarded),
      sect_contribution = sect_contribution + GREATEST(0, p_contribution_awarded),
      updated_at = now()
  WHERE id = 1;

  INSERT INTO public.sect_mission_claims (
    claim_key, period_type, period_key, mission_id, title,
    qi_awarded, stones_awarded, essence_awarded, contribution_awarded, ledger_id
  )
  VALUES (
    p_claim_key, p_period_type, p_period_key, p_mission_id, p_title,
    p_qi_awarded, p_stones_awarded, p_essence_awarded, p_contribution_awarded, v_ledger_id
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    'sect_mission_claimed',
    jsonb_build_object(
      'claim_key', p_claim_key,
      'mission_id', p_mission_id,
      'qi', p_qi_awarded,
      'stones', p_stones_awarded,
      'essence', p_essence_awarded,
      'contribution', p_contribution_awarded
    )
  );

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'claimed', true,
      'claimKey', p_claim_key,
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
  v_cfg JSONB;
  v_scale NUMERIC;
  v_realm_floor_qi BIGINT;
  v_final_status TEXT := p_status;
  v_ward_applied BOOLEAN := false;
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
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  -- Authoritative Leave Talisman check directly from pavilion_purchases
  IF v_final_status = 'penalized' AND EXISTS (
    SELECT 1 FROM public.pavilion_purchases
    WHERE item_id = 'seclusion_leave_talisman' AND effective_date = p_eval_date
  ) THEN
    v_final_status := 'exempt_talisman';
  END IF;

  IF v_final_status = 'penalized' THEN
    v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
    SELECT ROUND(base_qi_threshold * v_scale)::BIGINT INTO v_realm_floor_qi
    FROM public.realm_definitions
    WHERE rank = v_acct.current_realm_rank;

    v_ward_applied := p_use_ward AND COALESCE((v_acct.active_effects_json ->> 'inner_demon_ward_active')::BOOLEAN, false);

    -- Live locked clamps: Stones >= 0, Qi >= current realm floor (BIGINT-safe before ::INTEGER cast)
    v_stone_pen := LEAST(GREATEST(0::BIGINT, v_acct.stone_balance), GREATEST(0, p_requested_stone_penalty)::BIGINT)::INTEGER;
    v_qi_pen := LEAST(GREATEST(0::BIGINT, v_acct.cumulative_qi - COALESCE(v_realm_floor_qi, 0)), GREATEST(0, p_requested_qi_penalty)::BIGINT)::INTEGER;
    v_dh_debuff := LEAST(30, GREATEST(0, COALESCE(p_dao_heart_debuff, 0)));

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
          'dao_heart_debuff', v_dh_debuff
        )
      )
      RETURNING id INTO v_ledger_id;
    END IF;

    v_new_effects := COALESCE(v_acct.active_effects_json, '{}'::jsonb);
    IF v_ward_applied THEN
      v_new_effects := v_new_effects || jsonb_build_object('inner_demon_ward_active', false);
    END IF;

    -- Non-ledger columns only (balances already updated by ledger trigger)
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

CREATE OR REPLACE FUNCTION public.rpc_buy_pavilion_item(
  p_item_id TEXT,
  p_title TEXT,
  p_effective_date DATE,
  p_period_week TEXT,
  p_default_cost INTEGER,
  p_min_contribution INTEGER,
  p_daily_limit INTEGER,
  p_weekly_limit INTEGER,
  p_max_held INTEGER,
  p_same_day_unique BOOLEAN,
  p_one_time_unlock BOOLEAN,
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
  v_cfg JSONB;
  v_pav_enabled BOOLEAN;
  v_item_cfg JSONB;
  v_item_enabled BOOLEAN;
  v_cost INTEGER;
  v_today_count INTEGER;
  v_week_count INTEGER;
  v_qi_gain INTEGER := 0;
  v_essence_gain INTEGER := 0;
  v_ledger_id BIGINT;
  v_new_effects JSONB;
  v_eff_dh RECORD;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  v_pav_enabled := COALESCE((v_cfg #>> '{pavilion,enabled}')::BOOLEAN, true);
  v_item_cfg := v_cfg #> ARRAY['pavilion', 'items', p_item_id];
  v_item_enabled := v_pav_enabled AND COALESCE((v_item_cfg ->> 'enabled')::BOOLEAN, true);

  IF NOT v_item_enabled THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'ITEM_DISABLED'));
  END IF;

  v_cost := GREATEST(1, COALESCE((v_item_cfg ->> 'cost_stones')::INTEGER, p_default_cost));

  IF v_acct.stone_balance < 0 THEN
    RETURN jsonb_build_object('status', 402, 'body', jsonb_build_object('error', 'RECONCILIATION_DEBT', 'stoneBalance', v_acct.stone_balance));
  END IF;

  IF v_acct.sect_contribution < p_min_contribution THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'RANK_LOCKED', 'requiredContribution', p_min_contribution, 'currentContribution', v_acct.sect_contribution));
  END IF;

  v_new_effects := COALESCE(v_acct.active_effects_json, '{}'::jsonb);

  IF p_one_time_unlock AND COALESCE((v_new_effects ->> 'dao_title_unlocked')::BOOLEAN, false) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_UNLOCKED'));
  END IF;

  IF p_max_held IS NOT NULL THEN
    IF p_item_id = 'meridian_elixir' AND COALESCE((v_new_effects ->> 'meridian_elixir_charges')::INTEGER, 0) >= p_max_held THEN
      RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'LIMIT_REACHED'));
    ELSIF p_item_id = 'bottleneck_pill' AND COALESCE((v_new_effects ->> 'bottleneck_pill_active')::BOOLEAN, false) THEN
      RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'LIMIT_REACHED'));
    ELSIF p_item_id = 'inner_demon_ward' AND COALESCE((v_new_effects ->> 'inner_demon_ward_active')::BOOLEAN, false) THEN
      RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'LIMIT_REACHED'));
    END IF;
  END IF;

  SELECT COUNT(*) INTO v_today_count
  FROM public.pavilion_purchases
  WHERE item_id = p_item_id AND effective_date = p_effective_date;

  IF p_same_day_unique AND v_today_count > 0 THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_ACTIVE_TODAY'));
  END IF;

  IF p_daily_limit IS NOT NULL AND v_today_count >= p_daily_limit THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'LIMIT_REACHED'));
  END IF;

  IF p_weekly_limit IS NOT NULL THEN
    SELECT COUNT(*) INTO v_week_count
    FROM public.pavilion_purchases
    WHERE item_id = p_item_id AND period_week = p_period_week;

    IF v_week_count >= p_weekly_limit THEN
      RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'LIMIT_REACHED'));
    END IF;
  END IF;

  IF v_acct.stone_balance < v_cost THEN
    RETURN jsonb_build_object('status', 402, 'body', jsonb_build_object('error', 'INSUFFICIENT_FUNDS', 'required', v_cost, 'stoneBalance', v_acct.stone_balance));
  END IF;

  IF p_item_id = 'qi_gathering_pill' THEN
    v_qi_gain := 120;
  ELSIF p_item_id = 'world_essence_crystal' THEN
    v_essence_gain := 60;
  END IF;

  -- Ledger insert updates stone_balance & cumulative_qi via AFTER INSERT trigger
  INSERT INTO public.ledger_entries (
    source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
  )
  VALUES (
    'shop',
    'pavilion:' || p_item_id,
    'buy_pavilion_item',
    v_qi_gain,
    -v_cost,
    0,
    p_effective_date,
    'خزانة الطائفة: ' || p_title,
    jsonb_build_object('item_id', p_item_id, 'cost_stones', v_cost, 'qi_gain', v_qi_gain, 'essence_gain', v_essence_gain)
  )
  RETURNING id INTO v_ledger_id;

  -- Apply non-ledger item effects atomically
  IF p_item_id = 'meridian_elixir' THEN
    v_new_effects := v_new_effects || jsonb_build_object(
      'meridian_elixir_charges', COALESCE((v_new_effects ->> 'meridian_elixir_charges')::INTEGER, 0) + 1,
      'meridian_elixir_armed_at', now()
    );
    UPDATE public.account_state SET active_effects_json = v_new_effects, updated_at = now() WHERE id = 1;
  ELSIF p_item_id = 'bottleneck_pill' THEN
    v_new_effects := v_new_effects || jsonb_build_object('bottleneck_pill_active', true);
    UPDATE public.account_state SET active_effects_json = v_new_effects, updated_at = now() WHERE id = 1;
  ELSIF p_item_id = 'inner_demon_ward' THEN
    v_new_effects := v_new_effects || jsonb_build_object('inner_demon_ward_active', true);
    UPDATE public.account_state SET active_effects_json = v_new_effects, updated_at = now() WHERE id = 1;
  ELSIF p_item_id = 'dao_title_seal' THEN
    v_new_effects := v_new_effects || jsonb_build_object('dao_title_unlocked', true);
    UPDATE public.account_state SET active_effects_json = v_new_effects, updated_at = now() WHERE id = 1;
  ELSIF p_item_id = 'world_essence_crystal' THEN
    UPDATE public.account_state SET world_essence = world_essence + v_essence_gain, updated_at = now() WHERE id = 1;
  ELSIF p_item_id = 'heart_calming_incense' THEN
    UPDATE public.account_state
    SET dao_heart_tribulation_debuff = 0,
        dao_heart_incense_bonus = 8,
        dao_heart_incense_date = p_effective_date,
        updated_at = now()
    WHERE id = 1;

    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_effective_date);

    UPDATE public.account_state
    SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, 0),
        updated_at = now()
    WHERE id = 1;
  END IF;

  INSERT INTO public.pavilion_purchases (
    item_id, effective_date, period_week, cost_stones, ledger_id, metadata_json
  )
  VALUES (
    p_item_id, p_effective_date, p_period_week, v_cost, v_ledger_id,
    jsonb_build_object('qi_gain', v_qi_gain, 'essence_gain', v_essence_gain)
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    'pavilion_purchased',
    jsonb_build_object('item_id', p_item_id, 'cost_stones', v_cost, 'effective_date', p_effective_date)
  );

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  v_body := jsonb_build_object(
    'purchased', true,
    'itemId', p_item_id,
    'costStones', v_cost,
    'stoneBalance', v_acct.stone_balance,
    'cumulativeQi', v_acct.cumulative_qi,
    'worldEssence', v_acct.world_essence
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_set_dao_title(
  p_title TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct public.account_state%ROWTYPE;
  v_clean TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  IF NOT COALESCE((v_acct.active_effects_json ->> 'dao_title_unlocked')::BOOLEAN, false) THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'TITLE_LOCKED'));
  END IF;

  v_clean := NULLIF(BTRIM(COALESCE(p_title, '')), '');

  UPDATE public.account_state
  SET active_effects_json = COALESCE(active_effects_json, '{}'::jsonb) || jsonb_build_object('equipped_dao_title', v_clean),
      updated_at = now()
  WHERE id = 1;

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('equippedDaoTitle', v_clean));
END;
$$;

-- ============================================================================
-- 9. Updated rpc_export_backup & rpc_restore_backup (Full Wave 1 + v1 Compat)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_export_backup()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT to_jsonb(a) INTO v_acct FROM public.account_state a WHERE a.id = 1;

  RETURN jsonb_build_object(
    'schema_version', 1,
    'exported_at', now(),
    'account_state', v_acct,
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
  v_exp_acct JSONB;
  v_rec JSONB;
  v_max_id BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;

  IF v_acct.gate_initialized
     OR v_acct.settings_version <> 1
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

  -- Ledger entries (AFTER INSERT trigger materializes balances)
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
      constituent_entry_ids, dao_heart_bonus_pct, qi_multiplier, net_qi, net_stones, is_frozen, is_active, updated_at
    )
    VALUES (
      v_rec ->> 'block_key', v_rec ->> 'source', (v_rec ->> 'settings_version_id')::BIGINT,
      (v_rec ->> 'start_at')::TIMESTAMPTZ, (v_rec ->> 'end_at')::TIMESTAMPTZ, (v_rec ->> 'effective_date')::DATE,
      (v_rec ->> 'active_seconds')::INTEGER, COALESCE((v_rec ->> 'excluded_gap_seconds')::INTEGER, 0),
      ARRAY(SELECT jsonb_array_elements_text(v_rec -> 'constituent_entry_ids')::BIGINT),
      (v_rec ->> 'dao_heart_bonus_pct')::NUMERIC,
      COALESCE((v_rec ->> 'qi_multiplier')::NUMERIC, 1.000),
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

  -- Wave 1 dependent tables (inserted AFTER ledger_entries for FK integrity)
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
      cumulative_qi_at, dao_heart_at, longest_block_sec_at, days_since_prev, reached_at
    )
    VALUES (
      (v_rec ->> 'id')::BIGINT, (v_rec ->> 'from_rank')::INTEGER, (v_rec ->> 'to_rank')::INTEGER,
      v_rec ->> 'realm_name_ar', v_rec ->> 'realm_name_en', v_rec ->> 'tier',
      (v_rec ->> 'cumulative_qi_at')::BIGINT, COALESCE((v_rec ->> 'dao_heart_at')::NUMERIC, 0),
      COALESCE((v_rec ->> 'longest_block_sec_at')::INTEGER, 0), NULLIF(v_rec ->> 'days_since_prev', '')::INTEGER,
      COALESCE((v_rec ->> 'reached_at')::TIMESTAMPTZ, now())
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

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('backup_restored', jsonb_build_object('restored_at', now(), 'exported_at', p_backup ->> 'exported_at'));

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('restored', true));
END;
$$;

-- ============================================================================
-- 10. Strict Function Execution Grants
-- ============================================================================
REVOKE ALL ON FUNCTION internal.compute_effective_dao_heart(public.account_state, JSONB, DATE) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.reconcile_toggl_blocks(TIMESTAMPTZ, JSONB, TEXT, DATE) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_apply_toggl_sync(TEXT, TIMESTAMPTZ, JSONB, BIGINT[], TIMESTAMPTZ, JSONB, JSONB, JSONB, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_apply_toggl_sync(TEXT, TIMESTAMPTZ, JSONB, BIGINT[], TIMESTAMPTZ, JSONB, JSONB, JSONB, DATE) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_resolve_quarantine(BIGINT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, JSONB, TEXT, TEXT, TEXT, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_resolve_quarantine(BIGINT, TEXT, TEXT, INTEGER, BOOLEAN, TEXT, TIMESTAMPTZ, TIMESTAMPTZ, JSONB, JSONB, TEXT, TEXT, TEXT, DATE) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_apply_mohasba_sync(TEXT, NUMERIC, NUMERIC, JSONB, JSONB, JSONB, JSONB, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_apply_mohasba_sync(TEXT, NUMERIC, NUMERIC, JSONB, JSONB, JSONB, JSONB, DATE) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_breakthrough(INTEGER, BOOLEAN, DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_breakthrough(INTEGER, BOOLEAN, DATE) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_claim_sect_mission(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_claim_sect_mission(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_record_tribulation(DATE, DATE, TEXT, INTEGER, INTEGER, NUMERIC, INTEGER, INTEGER, NUMERIC, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_tribulation(DATE, DATE, TEXT, INTEGER, INTEGER, NUMERIC, INTEGER, INTEGER, NUMERIC, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_buy_pavilion_item(TEXT, TEXT, DATE, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_buy_pavilion_item(TEXT, TEXT, DATE, TEXT, INTEGER, INTEGER, INTEGER, INTEGER, INTEGER, BOOLEAN, BOOLEAN, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_set_dao_title(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_set_dao_title(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_export_backup() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_export_backup() TO service_role;

REVOKE ALL ON FUNCTION public.rpc_restore_backup(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_restore_backup(JSONB) TO service_role;
