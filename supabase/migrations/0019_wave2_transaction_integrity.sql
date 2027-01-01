-- Wave 2. Replaces the three 0007 RPCs. All settlement stays under the ledger lock.

BEGIN;

DROP FUNCTION IF EXISTS public.rpc_unlock_chapter(TEXT, INTEGER, DATE, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.rpc_unlock_chapter(
  p_novel_slug TEXT,
  p_chapter_id INTEGER,
  p_effective_date DATE,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT,
  p_expected_payment_method TEXT DEFAULT NULL,
  p_max_stone_charge BIGINT DEFAULT NULL,
  p_allow_debt BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz; waiver boolean:=false;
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
  v_stone_charge BIGINT;
  v_ledger_id BIGINT;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  -- Roll back even due promotions on a rejected quote.
  BEGIN
    PERFORM internal.promote_due_pending_settings();
    PERFORM internal.shop_promote(v_at);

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
    waiver:=v_debt_surcharge_pct>0 AND internal.shop_charge('arm_debt_surcharge_waiver',v_at,'{"peek":true}') IS NOT NULL;
    IF waiver THEN v_debt_surcharge_pct:=0; END IF;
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

    SELECT today INTO p_effective_date FROM internal.wave3_clock(v_at);
    v_payment := CASE WHEN v_acct.credit_balance >= 1 THEN 'credit'
                      WHEN v_acct.stone_balance >= v_cost THEN 'stones'
                      ELSE 'debt' END;
    v_stone_charge := CASE v_payment WHEN 'credit' THEN 0 WHEN 'stones' THEN v_cost ELSE v_debt_cost END;
    IF NOT (v_payment = 'debt' AND NOT (v_debt_enabled AND v_debt_max_total > 0 AND v_debt_daily_limit > 0))
       AND ((v_payment = 'debt' AND p_allow_debt IS NOT TRUE)
            OR (p_expected_payment_method IS NOT NULL AND p_expected_payment_method <> v_payment)
            OR (p_max_stone_charge IS NOT NULL AND v_stone_charge > p_max_stone_charge)) THEN
      v_body := jsonb_build_object(
        'error', 'QUOTE_CHANGED', 'code', 'QUOTE_CHANGED',
        'actualPaymentMethod', v_payment, 'actualStoneCharge', v_stone_charge,
        'baseStoneCost', v_cost, 'surcharge', greatest(0, v_stone_charge - v_cost),
        'currentStones', v_acct.stone_balance, 'currentCredits', v_acct.credit_balance,
        'debtAfter', greatest(0, v_stone_charge - v_acct.stone_balance)
      );
      RAISE SQLSTATE 'P1901';
    END IF;
  EXCEPTION WHEN SQLSTATE 'P1901' THEN
    RETURN jsonb_build_object('status', 409, 'body', v_body);
  END;

  -- Priority 1: Always allow spending an earned chapter credit/ticket (even while in debt, e.g., Debt Warmup Ticket!)
  IF v_payment = 'credit' THEN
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
  ELSIF v_payment = 'stones' THEN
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

    IF waiver THEN PERFORM internal.shop_charge('arm_debt_surcharge_waiver',v_at,'{}'); END IF;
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

REVOKE ALL ON FUNCTION public.rpc_unlock_chapter(TEXT, INTEGER, DATE, TEXT, TEXT, TEXT, TEXT, BIGINT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_unlock_chapter(TEXT, INTEGER, DATE, TEXT, TEXT, TEXT, TEXT, BIGINT, BOOLEAN) TO service_role;

DROP FUNCTION IF EXISTS public.rpc_upgrade_inner_world_landmark(TEXT, DATE, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.rpc_upgrade_inner_world_landmark(
  p_landmark_id TEXT,
  p_today_iso DATE,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT,
  p_expected_level INTEGER DEFAULT NULL,
  p_expected_cost INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz; discount jsonb;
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
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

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
  IF v_cur_lv < 5 THEN
    v_next_lv := v_cur_lv + 1;
    v_cost := v_costs[v_next_lv];
    discount := internal.shop_charge('arm_landmark_discount', v_at, '{"peek":true}');
    IF discount IS NOT NULL THEN
      v_cost := greatest(1, ceil(v_cost * (10000 - (discount->>'bp')::int) / 10000.0));
    END IF;
  END IF;
  IF (p_expected_level IS NOT NULL AND p_expected_level <> v_cur_lv)
     OR (p_expected_cost IS NOT NULL AND p_expected_cost IS DISTINCT FROM v_cost) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object(
      'error', 'LANDMARK_QUOTE_CHANGED', 'code', 'LANDMARK_QUOTE_CHANGED',
      'currentLevel', v_cur_lv, 'nextLevel', v_next_lv, 'currentCost', v_cost,
      'baseCost', v_costs[v_next_lv], 'discountPercent', coalesce((discount->>'bp')::int, 0) / 100.0,
      'reason', CASE WHEN v_cur_lv >= 5 THEN 'LIMIT_REACHED'
                     WHEN p_expected_level <> v_cur_lv THEN 'LEVEL_CHANGED' ELSE 'COST_CHANGED' END
    ));
  END IF;
  IF v_cur_lv >= 5 THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'LIMIT_REACHED', 'currentLevel', v_cur_lv));
  END IF;
  IF v_acct.world_essence < v_cost THEN
    RETURN jsonb_build_object('status', 402, 'body', jsonb_build_object('error', 'INSUFFICIENT_ESSENCE', 'required', v_cost, 'worldEssence', v_acct.world_essence));
  END IF;

  v_new_landmarks := COALESCE(v_iw.landmarks_json, '{}'::jsonb) || jsonb_build_object(p_landmark_id, v_next_lv);

  IF discount IS NOT NULL THEN PERFORM internal.shop_charge('arm_landmark_discount',v_at,discount); END IF;
  INSERT INTO public.ledger_entries(source,kind,effective_date,title,essence_delta,created_at)
  VALUES('shop','world_action',p_today_iso,'تطوير العالم الداخلي',-v_cost,v_at);

  UPDATE public.inner_world_state
  SET landmarks_json = v_new_landmarks,
      updated_at = v_at
  WHERE id = 1;

  -- Recompute effective Dao Heart bonus cleanly via compute_effective_dao_heart (preserves active debuff/incense!)
  IF p_landmark_id = 'law_equilibrium_dome' THEN
    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
    UPDATE public.account_state
    SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, 0),
        updated_at = v_at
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

REVOKE ALL ON FUNCTION public.rpc_upgrade_inner_world_landmark(TEXT, DATE, TEXT, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_upgrade_inner_world_landmark(TEXT, DATE, TEXT, TEXT, TEXT, INTEGER, INTEGER) TO service_role;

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
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz; plan1 jsonb;
  req_key text; req_digest text; replay record; answer jsonb;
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
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  req_key:=nullif(current_setting('request.headers',true),'')::jsonb->>'idempotency-key';
  IF req_key IS NOT NULL THEN
    req_digest:=internal.wave3_digest(jsonb_build_array(p_claim_key,p_period_type,p_mission_id));
    SELECT * INTO replay FROM internal.check_idempotency(req_key,'/api/sect/missions/claim',req_digest);
    IF replay.found THEN RETURN jsonb_build_object('status',replay.status_code,'body',replay.body); END IF;
  END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  -- Recheck the rendered key after acquiring the lock, including a rollover while queued.
  IF p_period_key IS DISTINCT FROM (SELECT CASE p_period_type
      WHEN 'daily' THEN today::text WHEN 'weekly' THEN week_key END FROM internal.wave3_clock(v_at))
     OR p_claim_key IS DISTINCT FROM p_period_type || ':' || p_period_key || ':' || p_mission_id THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object(
      'error', 'CLAIM_EXPIRED', 'outcome', 'expired', 'claimKey', p_claim_key));
  END IF;

  IF EXISTS (SELECT 1 FROM public.sect_mission_claims WHERE claim_key = p_claim_key) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_CLAIMED', 'outcome', 'already_claimed', 'claimKey', p_claim_key));
  END IF;

  plan1:=internal.sect_claim_plan(p_claim_key,v_at);
  IF plan1 IS NULL THEN RETURN internal.wave3_error(409,'MISSION_NOT_READY'); END IF;
  SELECT today INTO p_effective_date FROM internal.wave3_clock(v_at);
  p_title:=plan1->>'title'; p_qi_awarded:=(plan1->>'qi')::int; p_stones_awarded:=(plan1->>'stones')::int;
  p_essence_awarded:=(plan1->>'essence')::int; p_contribution_awarded:=(plan1->>'contribution')::int;
  IF p_contribution_awarded>0 AND internal.shop_charge('arm_sect_double_contribution',v_at,'{}') IS NOT NULL THEN p_contribution_awarded:=p_contribution_awarded*2; END IF;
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

  IF p_qi_awarded > 0 OR p_stones_awarded > 0 OR v_final_essence>0 OR v_final_contrib>0 THEN
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, essence_delta, contribution_delta, effective_date, title, metadata_json
    )
    VALUES (
      'sect', p_claim_key, 'sect_mission', p_qi_awarded, p_stones_awarded, 0, v_final_essence, v_final_contrib, p_effective_date,
      'مهمة طائفة: ' || p_title,
      jsonb_build_object(
        'mission_id', p_mission_id, 'period_type', p_period_type, 'period_key', p_period_key,
        'essence_awarded', v_final_essence, 'contribution_awarded', v_final_contrib
      )
    )
    RETURNING id INTO v_ledger_id;
  END IF;



  -- Weekly sect missions grant +1 bonus Grace Day pass (once per ISO week, capped at grace_pass_max_bank)
  IF p_period_type = 'weekly' THEN
    PERFORM internal.ensure_weekly_grace_refill(p_period_key, v_grace_max_bank);
    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    IF v_acct.grace_pass_weekly_bonus_week IS DISTINCT FROM p_period_key
       AND COALESCE(v_acct.grace_passes_available, 0) < v_grace_max_bank THEN
      UPDATE public.account_state
      SET grace_passes_available = LEAST(v_grace_max_bank, COALESCE(grace_passes_available, 0) + 1),
          grace_pass_weekly_bonus_week = p_period_key,
          updated_at = v_at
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
  answer:=jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'claimed', true, 'outcome', 'awarded', 'qiAwarded', p_qi_awarded, 'stonesAwarded', p_stones_awarded,
      'claimKey', p_claim_key, 'essenceAwarded', v_final_essence,
      'contributionAwarded', v_final_contrib, 'worldEssence', v_acct.world_essence,
      'sectContribution', v_acct.sect_contribution, 'cumulativeQi', v_acct.cumulative_qi,
      'stoneBalance', v_acct.stone_balance, 'gracePassAwarded', v_grace_awarded,
      'gracePassesAvailable', v_acct.grace_passes_available
    )
  );
  IF req_key IS NOT NULL THEN PERFORM internal.store_idempotency(req_key,'/api/sect/missions/claim',req_digest,200,answer->'body'); END IF;
  RETURN answer;
END;
$$;

REVOKE ALL ON FUNCTION public.rpc_claim_sect_mission(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, INTEGER, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_claim_sect_mission(TEXT, TEXT, TEXT, TEXT, TEXT, DATE, INTEGER, INTEGER, INTEGER, INTEGER) TO service_role;

DO $$
BEGIN
  IF EXISTS (
    SELECT p.pronamespace, p.proname
    FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'internal') AND p.prokind = 'f'
      -- Supabase may install extensions with overloaded library functions in public.
      AND NOT EXISTS (SELECT FROM pg_catalog.pg_depend d WHERE d.classid = 'pg_proc'::regclass
                      AND d.objid = p.oid AND d.deptype = 'e')
    GROUP BY p.pronamespace, p.proname HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'RPC_OR_INTERNAL_OVERLOAD_DETECTED';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
