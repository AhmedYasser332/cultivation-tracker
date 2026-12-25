-- Cultivation Tracker — Migration 0006
-- Controlled Emergency Borrowing (Debt Mode), Ice-Breaker Bonus, Debt Warmup Ticket,
-- and Weekly Grace Day Pass (Anti-Relapse Behavioral System).
-- Preserves all ADR-001/002/003/004 invariants:
--   - Explicit WHERE on every UPDATE/DELETE
--   - Zero RPC overloads
--   - Single advisory lock (cultivation_ledger_write)
--   - Balances (qi, stones, credits) mutated ONLY via ledger_entries triggers

-- 1. Account State columns for Weekly Grace Day Passes
ALTER TABLE public.account_state
  ADD COLUMN IF NOT EXISTS grace_passes_available INTEGER NOT NULL DEFAULT 1 CHECK (grace_passes_available >= 0),
  ADD COLUMN IF NOT EXISTS grace_pass_last_refill_week TEXT,
  ADD COLUMN IF NOT EXISTS grace_pass_weekly_bonus_week TEXT;

UPDATE public.account_state
SET grace_pass_last_refill_week = to_char(CURRENT_DATE, 'IYYY-"W"IW')
WHERE id = 1
  AND grace_pass_last_refill_week IS NULL;

-- 2. Grace Day Activations history table (service_role only via RLS)
CREATE TABLE IF NOT EXISTS public.grace_day_activations (
  eval_date DATE PRIMARY KEY,
  week_key TEXT NOT NULL,
  activated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.grace_day_activations ENABLE ROW LEVEL SECURITY;

-- 3. Expand CHECK constraints idempotently
ALTER TABLE public.ledger_entries DROP CONSTRAINT IF EXISTS ledger_entries_kind_check;
ALTER TABLE public.ledger_entries
  ADD CONSTRAINT ledger_entries_kind_check CHECK (
    kind IN (
      'earn',
      'reconcile_delta',
      'reconcile_reversal',
      'manual_void',
      'spend_stones',
      'buy_bundle',
      'unlock_chapter',
      'redeem_custom',
      'sect_mission',
      'buy_pavilion_item',
      'tribulation_penalty',
      'breakthrough_bonus',
      'ice_breaker_bonus',
      'debt_warmup_ticket'
    )
  );

ALTER TABLE public.unlocked_chapters DROP CONSTRAINT IF EXISTS unlocked_chapters_payment_method_check;
ALTER TABLE public.unlocked_chapters
  ADD CONSTRAINT unlocked_chapters_payment_method_check CHECK (
    payment_method IN ('credit', 'stones', 'debt')
  );

ALTER TABLE public.tribulation_evaluations DROP CONSTRAINT IF EXISTS tribulation_evaluations_status_check;
ALTER TABLE public.tribulation_evaluations
  ADD CONSTRAINT tribulation_evaluations_status_check CHECK (
    status IN (
      'passed',
      'exempt_rest_day',
      'exempt_talisman',
      'exempt_grace_day',
      'exempt_disabled',
      'penalized'
    )
  );

-- 4. Internal helper: Ensure weekly Grace Pass refill (+1 per new ISO week, capped at max_bank)
CREATE OR REPLACE FUNCTION internal.ensure_weekly_grace_refill(
  p_week_key TEXT,
  p_max_bank INTEGER DEFAULT 2
)
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct public.account_state%ROWTYPE;
  v_cap INTEGER := GREATEST(1, LEAST(5, COALESCE(p_max_bank, 2)));
  v_next INTEGER;
BEGIN
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  IF v_acct.grace_pass_last_refill_week IS DISTINCT FROM p_week_key THEN
    v_next := LEAST(v_cap, GREATEST(0, COALESCE(v_acct.grace_passes_available, 0)) + 1);
    UPDATE public.account_state
    SET grace_passes_available = v_next,
        grace_pass_last_refill_week = p_week_key,
        updated_at = now()
    WHERE id = 1;
    RETURN v_next;
  END IF;
  RETURN GREATEST(0, COALESCE(v_acct.grace_passes_available, 0));
END;
$$;

-- 5. Upgraded public.rpc_unlock_chapter (Controlled Emergency Borrowing + Credit Redemption While In Debt)
CREATE OR REPLACE FUNCTION public.rpc_unlock_chapter(
  p_novel_slug TEXT,
  p_chapter_id INTEGER,
  p_effective_date DATE,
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
  v_acct RECORD;
  v_cfg JSONB;
  v_grandfathered INTEGER;
  v_cost BIGINT;
  v_debt_enabled BOOLEAN;
  v_debt_max_total BIGINT;
  v_debt_daily_limit BIGINT;
  v_debt_surcharge_pct NUMERIC;
  v_debt_cost BIGINT;
  v_borrowed_today BIGINT := 0;
  v_newly_borrowed BIGINT := 0;
  v_payment TEXT;
  v_charged BIGINT;
  v_ledger_id BIGINT;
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

  v_grandfathered := COALESCE((v_cfg #>> '{novel_gate,grandfathered_until_chapter}')::INTEGER, 0);
  v_cost := COALESCE((v_cfg #>> '{novel_gate,single_chapter_cost}')::BIGINT, 18);
  v_debt_enabled := COALESCE((v_cfg #>> '{novel_gate,debt_enabled}')::BOOLEAN, true);
  v_debt_max_total := GREATEST(0, COALESCE((v_cfg #>> '{novel_gate,debt_max_total}')::BIGINT, 240));
  v_debt_daily_limit := GREATEST(0, COALESCE((v_cfg #>> '{novel_gate,debt_daily_limit}')::BIGINT, 80));
  v_debt_surcharge_pct := GREATEST(0, LEAST(100, COALESCE((v_cfg #>> '{novel_gate,debt_surcharge_pct}')::NUMERIC, 20)));
  v_debt_cost := CEIL(v_cost * (1.0 + v_debt_surcharge_pct / 100.0))::BIGINT;

  IF p_chapter_id IS NULL OR p_chapter_id < 1 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'chapter_id must be >= 1'));
  END IF;

  IF p_chapter_id <= v_grandfathered OR EXISTS (
    SELECT 1 FROM public.unlocked_chapters WHERE novel_slug = p_novel_slug AND chapter_id = p_chapter_id
  ) THEN
    v_body := jsonb_build_object(
      'unlocked', true,
      'alreadyUnlocked', true,
      'paymentMethod', NULL,
      'charged', 0,
      'stoneBalance', v_acct.stone_balance,
      'creditBalance', v_acct.credit_balance
    );
    PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
    RETURN jsonb_build_object('status', 200, 'body', v_body);
  END IF;

  -- Priority 1: Always allow spending an earned chapter credit/ticket (even while in debt, e.g., Debt Warmup Ticket!)
  IF v_acct.credit_balance >= 1 THEN
    v_payment := 'credit';
    v_charged := 1;
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
    )
    VALUES (
      'novel_gate',
      p_novel_slug || ':' || p_chapter_id::TEXT,
      'unlock_chapter',
      0,
      0,
      -1,
      p_effective_date,
      'فتح الفصل ' || p_chapter_id::TEXT,
      jsonb_build_object('novel_slug', p_novel_slug, 'chapter_id', p_chapter_id, 'payment_method', 'credit')
    )
    RETURNING id INTO v_ledger_id;

  -- Priority 2: Normal cash purchase when stone balance covers single chapter cost
  ELSIF v_acct.stone_balance >= v_cost THEN
    v_payment := 'stones';
    v_charged := v_cost;
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
    )
    VALUES (
      'novel_gate',
      p_novel_slug || ':' || p_chapter_id::TEXT,
      'unlock_chapter',
      0,
      -v_cost,
      0,
      p_effective_date,
      'فتح الفصل ' || p_chapter_id::TEXT,
      jsonb_build_object('novel_slug', p_novel_slug, 'chapter_id', p_chapter_id, 'payment_method', 'stones', 'cost_stones', v_cost)
    )
    RETURNING id INTO v_ledger_id;

  -- Priority 3: Controlled Emergency Borrowing (single chapters only, with surcharge + total/daily caps)
  ELSIF v_debt_enabled AND v_debt_max_total > 0 AND v_debt_daily_limit > 0 THEN
    SELECT COALESCE(SUM(
      COALESCE(NULLIF(metadata_json ->> 'borrowed_amount', '')::BIGINT, ABS(stone_delta))
    ), 0)
    INTO v_borrowed_today
    FROM public.ledger_entries
    WHERE source = 'novel_gate'
      AND kind = 'unlock_chapter'
      AND effective_date = p_effective_date
      AND (metadata_json ->> 'payment_method') = 'debt';

    v_newly_borrowed := GREATEST(0, LEAST(v_debt_cost, v_debt_cost - GREATEST(v_acct.stone_balance, 0)));

    IF (v_acct.stone_balance - v_debt_cost) < -v_debt_max_total THEN
      RETURN jsonb_build_object(
        'status', 402,
        'body', jsonb_build_object(
          'error', 'DEBT_LIMIT_REACHED',
          'stoneBalance', v_acct.stone_balance,
          'creditBalance', v_acct.credit_balance,
          'requiredStones', v_debt_cost,
          'debtCost', v_debt_cost,
          'maxDebt', v_debt_max_total,
          'dailyBorrowed', v_borrowed_today,
          'dailyLimit', v_debt_daily_limit
        )
      );
    END IF;

    IF (v_borrowed_today + v_newly_borrowed) > v_debt_daily_limit THEN
      RETURN jsonb_build_object(
        'status', 402,
        'body', jsonb_build_object(
          'error', 'DEBT_DAILY_LIMIT_REACHED',
          'stoneBalance', v_acct.stone_balance,
          'creditBalance', v_acct.credit_balance,
          'requiredStones', v_debt_cost,
          'debtCost', v_debt_cost,
          'maxDebt', v_debt_max_total,
          'dailyBorrowed', v_borrowed_today,
          'dailyLimit', v_debt_daily_limit
        )
      );
    END IF;

    v_payment := 'debt';
    v_charged := v_debt_cost;
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
    )
    VALUES (
      'novel_gate',
      p_novel_slug || ':' || p_chapter_id::TEXT,
      'unlock_chapter',
      0,
      -v_debt_cost,
      0,
      p_effective_date,
      'فتح الفصل ' || p_chapter_id::TEXT || ' (استدانة طارئة)',
      jsonb_build_object(
        'novel_slug', p_novel_slug,
        'chapter_id', p_chapter_id,
        'payment_method', 'debt',
        'cost_stones', v_debt_cost,
        'base_cost', v_cost,
        'surcharge_pct', v_debt_surcharge_pct,
        'borrowed_amount', v_newly_borrowed
      )
    )
    RETURNING id INTO v_ledger_id;

  -- Priority 4: Borrowing disabled -> preserve legacy error semantics
  ELSIF v_acct.stone_balance < 0 THEN
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'RECONCILIATION_DEBT', 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  ELSE
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'INSUFFICIENT_FUNDS', 'requiredStones', v_cost, 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  END IF;

  INSERT INTO public.unlocked_chapters (novel_slug, chapter_id, payment_method, ledger_entry_id)
  VALUES (p_novel_slug, p_chapter_id, v_payment, v_ledger_id);

  SELECT stone_balance, credit_balance INTO v_acct FROM public.account_state WHERE id = 1;

  v_body := jsonb_build_object(
    'unlocked', true,
    'alreadyUnlocked', false,
    'paymentMethod', v_payment,
    'charged', v_charged,
    'stoneBalance', v_acct.stone_balance,
    'creditBalance', v_acct.credit_balance
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

-- 6. Upgraded internal.reconcile_toggl_blocks (adds Ice-Breaker Bonus + Debt Warmup Ticket)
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
  v_pre_stone_balance BIGINT := 0;
  v_account_bonus NUMERIC(5, 2);
  v_cfg_elixir_cap INTEGER := 250;
  v_elixir_charges INTEGER := 0;
  v_elixir_armed_at TIMESTAMPTZ;
  v_elixir_consumed BOOLEAN := false;
  v_snap_elixir_count INTEGER := 0;
  v_retained_elixir_count INTEGER := 0;
  v_refund_elixir INTEGER := 0;
  v_claimed_elixir_keys TEXT[] := ARRAY[]::TEXT[];
  v_heavy_block_keys TEXT[] := ARRAY[]::TEXT[];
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
  -- Behavioral bonus vars
  v_ib_enabled BOOLEAN := true;
  v_ib_min_sec INTEGER := 1500;
  v_ib_stones INTEGER := 15;
  v_heavy_weight NUMERIC := 2.0;
  v_has_ice_breaker_block BOOLEAN := false;
  v_debt_enabled BOOLEAN := true;
  v_warmup_min_sec INTEGER := 1800;
  v_today_active_sec BIGINT := 0;
BEGIN
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw_row FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  v_pre_stone_balance := COALESCE(v_acct.stone_balance, 0);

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

  UPDATE public.seclusion_blocks
  SET is_frozen = true,
      updated_at = now()
  WHERE is_active = true
    AND is_frozen = false
    AND end_at < p_freeze_before;

  DROP TABLE IF EXISTS pg_temp.tmp_mutable_seclusion_snap;
  CREATE TEMP TABLE tmp_mutable_seclusion_snap ON COMMIT DROP AS
  SELECT block_key, start_at, active_seconds, constituent_entry_ids, dao_heart_bonus_pct, qi_multiplier,
         inner_world_qi_bonus_pct, inner_world_stone_bonus_pct, elixir_qi_cap
  FROM public.seclusion_blocks
  WHERE is_active = true AND is_frozen = false;

  SELECT COUNT(*)::INTEGER INTO v_snap_elixir_count
  FROM pg_temp.tmp_mutable_seclusion_snap
  WHERE qi_multiplier > 1.000;

  FOR v_blk IN
    SELECT value
    FROM jsonb_array_elements(COALESCE(p_candidate_blocks, '[]'::jsonb))
    ORDER BY (value ->> 'start_at')::TIMESTAMPTZ ASC, (value ->> 'block_key') ASC
  LOOP
    v_block_key := v_blk ->> 'block_key';
    v_entry_ids := ARRAY(SELECT jsonb_array_elements_text(v_blk -> 'constituent_entry_ids')::BIGINT);
    v_seen_keys := array_append(v_seen_keys, v_block_key);

    IF COALESCE((v_blk ->> 'has_heavy_project')::BOOLEAN, false) THEN
      v_heavy_block_keys := array_append(v_heavy_block_keys, v_block_key);
    END IF;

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
      v_block_key, 'toggl', (v_blk ->> 'settings_version_id')::BIGINT,
      (v_blk ->> 'start_at')::TIMESTAMPTZ, (v_blk ->> 'end_at')::TIMESTAMPTZ, (v_blk ->> 'effective_date')::DATE,
      (v_blk ->> 'active_seconds')::INTEGER, COALESCE((v_blk ->> 'excluded_gap_seconds')::INTEGER, 0),
      v_entry_ids, v_bonus, v_qi_mult, v_iw_qi_bonus, v_iw_stone_bonus, v_applied_elixir_cap,
      v_target_qi, v_target_stones, false, true, now()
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
        p_ledger_source, 'block:' || v_block_key::TEXT,
        CASE WHEN v_prev_qi = 0 AND v_prev_stones = 0 THEN 'earn' ELSE 'reconcile_delta' END,
        v_d_qi, v_d_stones, 0, (v_blk ->> 'effective_date')::DATE,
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
        p_ledger_source, 'block:' || v_vanished.block_key::TEXT, 'reconcile_reversal',
        -v_vanished.net_qi, -v_vanished.net_stones, 0, v_vanished.effective_date,
        'تسوية عكسية لكتلة خلوة', jsonb_build_object('block_key', v_vanished.block_key)
      );
      v_total_qi := v_total_qi - v_vanished.net_qi;
      v_total_stones := v_total_stones - v_vanished.net_stones;
    END IF;

    UPDATE public.seclusion_blocks
    SET is_active = false, net_qi = 0, net_stones = 0, updated_at = now()
    WHERE block_key = v_vanished.block_key;
  END LOOP;

  -- Behavioral Bonus A: Ice-Breaker Bonus (First >= 25m continuous heavy-project block today -> +15 stones once/day)
  v_ib_enabled := COALESCE((v_cfg #>> '{toggl,ice_breaker_enabled}')::BOOLEAN, true);
  v_ib_min_sec := GREATEST(300, COALESCE((v_cfg #>> '{toggl,ice_breaker_min_minutes}')::INTEGER, 25) * 60);
  v_ib_stones := GREATEST(0, COALESCE((v_cfg #>> '{toggl,ice_breaker_stones}')::INTEGER, 15));
  v_heavy_weight := GREATEST(0.5, COALESCE((v_cfg #>> '{sect,heavy_project_min_weight}')::NUMERIC, 2.0));

  IF v_ib_enabled AND v_ib_stones > 0 AND NOT EXISTS (
    SELECT 1 FROM public.ledger_entries
    WHERE kind = 'ice_breaker_bonus' AND effective_date = p_today_iso
  ) THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.seclusion_blocks sb
      WHERE sb.is_active = true
        AND sb.effective_date = p_today_iso
        AND sb.active_seconds >= v_ib_min_sec
        AND (
          sb.block_key = ANY(v_heavy_block_keys)
          OR EXISTS (
            SELECT 1
            FROM unnest(sb.constituent_entry_ids) eid
            JOIN public.toggl_raw_entries_cache c ON c.toggl_entry_id = eid
            WHERE c.project_id IS NOT NULL
              AND COALESCE((v_cfg #>> ARRAY['toggl', 'project_weights', c.project_id::TEXT])::NUMERIC, 1.0) >= v_heavy_weight
          )
        )
    ) INTO v_has_ice_breaker_block;

    IF v_has_ice_breaker_block THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta,
        effective_date, title, metadata_json
      )
      VALUES (
        'toggl',
        'ice_breaker:' || p_today_iso::TEXT,
        'ice_breaker_bonus',
        0,
        v_ib_stones,
        0,
        p_today_iso,
        'بونص كسر الجليد (القعدة الأولى)',
        jsonb_build_object('min_minutes', v_ib_min_sec / 60, 'stones', v_ib_stones, 'heavy_weight_min', v_heavy_weight)
      );
      v_total_stones := v_total_stones + v_ib_stones;
    END IF;
  END IF;

  -- Behavioral Bonus B: Debt Warmup Ticket (When starting in debt, first 30m of study today -> +1 free chapter credit once/day)
  v_debt_enabled := COALESCE((v_cfg #>> '{novel_gate,debt_enabled}')::BOOLEAN, true);
  v_warmup_min_sec := GREATEST(300, COALESCE((v_cfg #>> '{novel_gate,debt_warmup_minutes}')::INTEGER, 30) * 60);

  IF v_debt_enabled AND v_pre_stone_balance < 0 AND NOT EXISTS (
    SELECT 1 FROM public.ledger_entries
    WHERE kind = 'debt_warmup_ticket' AND effective_date = p_today_iso
  ) THEN
    SELECT COALESCE(SUM(sb.active_seconds), 0)
    INTO v_today_active_sec
    FROM public.seclusion_blocks sb
    WHERE sb.is_active = true AND sb.effective_date = p_today_iso;

    IF v_today_active_sec >= v_warmup_min_sec THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta,
        effective_date, title, metadata_json
      )
      VALUES (
        'toggl',
        'debt_warmup:' || p_today_iso::TEXT,
        'debt_warmup_ticket',
        0,
        0,
        1,
        p_today_iso,
        'تذكرة إحماء فورية (فك شلل الدين)',
        jsonb_build_object('pre_stone_balance', v_pre_stone_balance, 'today_active_seconds', v_today_active_sec, 'min_minutes', v_warmup_min_sec / 60)
      );
    END IF;
  END IF;

  RETURN QUERY SELECT v_total_qi, v_total_stones;
END;
$$;

-- 7. Upgraded public.rpc_claim_sect_mission (awards +1 weekly bonus Grace Pass up to max_bank)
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
  v_grace_max_bank INTEGER := 2;
  v_grace_awarded BOOLEAN := false;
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
    v_acct.current_realm_rank, COALESCE(v_eff_dh.effective_score, 0), v_trib_active, COALESCE(v_iw.landmarks_json, '{}'::jsonb)
  );

  v_final_essence := ROUND(GREATEST(0, p_essence_awarded) * (1.0 + COALESCE(v_iw_passives.total_essence_bonus_pct, 0) / 100.0))::INTEGER;
  v_final_contrib := ROUND(GREATEST(0, p_contribution_awarded) * (1.0 + COALESCE(v_iw_passives.sect_contribution_bonus_pct, 0) / 100.0))::INTEGER;
  v_grace_max_bank := GREATEST(1, LEAST(5, COALESCE((v_cfg #>> '{tribulation,grace_pass_max_bank}')::INTEGER, 2)));

  IF p_qi_awarded > 0 OR p_stones_awarded > 0 THEN
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
    )
    VALUES (
      'sect', p_claim_key, 'sect_mission', p_qi_awarded, p_stones_awarded, 0, p_effective_date,
      'مهمة طائفة: ' || p_title,
      jsonb_build_object(
        'mission_id', p_mission_id, 'period_type', p_period_type, 'period_key', p_period_key,
        'essence_awarded', v_final_essence, 'contribution_awarded', v_final_contrib
      )
    )
    RETURNING id INTO v_ledger_id;
  END IF;

  UPDATE public.account_state
  SET world_essence = world_essence + v_final_essence,
      sect_contribution = sect_contribution + v_final_contrib,
      updated_at = now()
  WHERE id = 1;

  -- Weekly sect missions grant +1 bonus Grace Day pass (once per ISO week, capped at grace_pass_max_bank)
  IF p_period_type = 'weekly' THEN
    PERFORM internal.ensure_weekly_grace_refill(p_period_key, v_grace_max_bank);
    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    IF v_acct.grace_pass_weekly_bonus_week IS DISTINCT FROM p_period_key
       AND COALESCE(v_acct.grace_passes_available, 0) < v_grace_max_bank THEN
      UPDATE public.account_state
      SET grace_passes_available = LEAST(v_grace_max_bank, COALESCE(grace_passes_available, 0) + 1),
          grace_pass_weekly_bonus_week = p_period_key,
          updated_at = now()
      WHERE id = 1;
      v_grace_awarded := true;
    END IF;
  END IF;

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
      'claim_key', p_claim_key, 'mission_id', p_mission_id, 'qi', p_qi_awarded, 'stones', p_stones_awarded,
      'essence', v_final_essence, 'contribution', v_final_contrib, 'grace_pass_awarded', v_grace_awarded
    )
  );

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'claimed', true, 'claimKey', p_claim_key, 'essenceAwarded', v_final_essence,
      'contributionAwarded', v_final_contrib, 'worldEssence', v_acct.world_essence,
      'sectContribution', v_acct.sect_contribution, 'cumulativeQi', v_acct.cumulative_qi,
      'stoneBalance', v_acct.stone_balance, 'gracePassAwarded', v_grace_awarded,
      'gracePassesAvailable', v_acct.grace_passes_available
    )
  );
END;
$$;

-- 8. Upgraded public.rpc_record_tribulation (honors grace_day_activations -> exempt_grace_day)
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
    SELECT 1 FROM public.grace_day_activations WHERE eval_date = p_eval_date
  ) THEN
    v_final_status := 'exempt_grace_day';
  END IF;

  IF v_final_status = 'penalized' AND EXISTS (
    SELECT 1 FROM public.pavilion_purchases WHERE item_id = 'seclusion_leave_talisman' AND effective_date = p_eval_date
  ) THEN
    v_final_status := 'exempt_talisman';
  END IF;

  IF v_final_status = 'penalized' THEN
    SELECT * INTO v_iw_passives
    FROM internal.compute_inner_world_passives(
      v_acct.current_realm_rank, COALESCE(v_acct.dao_heart_score, 0), false, COALESCE(v_iw.landmarks_json, '{}'::jsonb)
    );
    v_relief_mult := 1.0 - (LEAST(15.0, GREATEST(0.0, COALESCE(v_iw_passives.tribulation_relief_pct, 0))) / 100.0);

    v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
    SELECT ROUND(base_qi_threshold * v_scale)::BIGINT INTO v_realm_floor_qi FROM public.realm_definitions WHERE rank = v_acct.current_realm_rank;
    v_ward_applied := p_use_ward AND COALESCE((v_acct.active_effects_json ->> 'inner_demon_ward_active')::BOOLEAN, false);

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
        'tribulation', 'tribulation:' || p_eval_date::TEXT, 'tribulation_penalty',
        -v_qi_pen, -v_stone_pen, 0, p_today_iso, 'محنة التقصير عن ورد يوم ' || p_eval_date::TEXT,
        jsonb_build_object(
          'eval_date', p_eval_date, 'required_minutes', p_required_minutes, 'actual_minutes', p_actual_minutes,
          'shortfall_ratio', p_shortfall_ratio, 'ward_applied', v_ward_applied,
          'inner_world_relief_pct', COALESCE(v_iw_passives.tribulation_relief_pct, 0), 'dao_heart_debuff', v_dh_debuff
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
    UPDATE public.account_state SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, 0), updated_at = now() WHERE id = 1;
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
  VALUES ('tribulation_evaluated', jsonb_build_object('eval_date', p_eval_date, 'status', v_final_status, 'qi_penalty', v_qi_pen, 'stone_penalty', v_stone_pen, 'dao_heart_debuff', v_dh_debuff, 'ward_applied', v_ward_applied));

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'alreadyEvaluated', false, 'evalDate', p_eval_date, 'status', v_final_status,
      'qiPenalty', v_qi_pen, 'stonePenalty', v_stone_pen, 'daoHeartDebuff', v_dh_debuff, 'wardApplied', v_ward_applied
    )
  );
END;
$$;

-- 9. New RPC: public.rpc_activate_grace_day (activate weekly Grace Day Pass for today)
CREATE OR REPLACE FUNCTION public.rpc_activate_grace_day(
  p_effective_date DATE,
  p_week_key TEXT,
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
  v_cfg JSONB;
  v_max_bank INTEGER := 2;
  v_available INTEGER := 0;
  v_dow INTEGER;
  v_is_rest_day BOOLEAN := false;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  v_max_bank := GREATEST(1, LEAST(5, COALESCE((v_cfg #>> '{tribulation,grace_pass_max_bank}')::INTEGER, 2)));
  v_available := internal.ensure_weekly_grace_refill(p_week_key, v_max_bank);

  IF EXISTS (SELECT 1 FROM public.grace_day_activations WHERE eval_date = p_effective_date) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_ACTIVE_TODAY'));
  END IF;

  -- Guardrail: Never waste a Grace Pass on an already-configured rest day (e.g., Friday)
  -- JS getIsoDayOfWeek uses 0=Sun..6=Sat; Postgres EXTRACT(DOW) also returns 0=Sun..6=Sat!
  v_dow := EXTRACT(DOW FROM p_effective_date)::INTEGER;
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(COALESCE(v_cfg #> '{tribulation,rest_days}', '[5]'::jsonb)) elem
    WHERE elem::INTEGER = v_dow
  ) INTO v_is_rest_day;

  IF v_is_rest_day THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'ALREADY_REST_DAY', 'detail', 'اليوم مُدرج بالفعل كـ يوم راحة أسبوعي معفي من المحنة'));
  END IF;

  IF v_available < 1 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'LIMIT_REACHED', 'gracePassesAvailable', 0));
  END IF;

  UPDATE public.account_state
  SET grace_passes_available = grace_passes_available - 1,
      updated_at = now()
  WHERE id = 1;

  INSERT INTO public.grace_day_activations (eval_date, week_key)
  VALUES (p_effective_date, p_week_key);

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('grace_day_activated', jsonb_build_object('eval_date', p_effective_date, 'week_key', p_week_key, 'remaining', v_available - 1));

  v_body := jsonb_build_object(
    'activated', true,
    'evalDate', p_effective_date,
    'gracePassesAvailable', v_available - 1
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

-- 10. Strict Function Execution Grants
REVOKE ALL ON FUNCTION internal.ensure_weekly_grace_refill(TEXT, INTEGER) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.reconcile_toggl_blocks(TIMESTAMPTZ, JSONB, TEXT, DATE) FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_unlock_chapter(TEXT, INTEGER, DATE, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_unlock_chapter(TEXT, INTEGER, DATE, TEXT, TEXT, TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_claim_sect_mission(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_claim_sect_mission(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_record_tribulation(DATE, DATE, TEXT, INTEGER, INTEGER, NUMERIC, INTEGER, INTEGER, NUMERIC, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_tribulation(DATE, DATE, TEXT, INTEGER, INTEGER, NUMERIC, INTEGER, INTEGER, NUMERIC, BOOLEAN) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_activate_grace_day(DATE, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_activate_grace_day(DATE, TEXT, TEXT, TEXT, TEXT) TO service_role;
