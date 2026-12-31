-- Migration 0013: Vault Realm-Percentage Scaling, 5 Backdated Calibrated Seals & Day-by-Day Rich Private History
-- Invariants:
-- - Zero DROP statements and zero DELETE statements (non-destructive, backward-compatible).
-- - Zero RPC function overloads; explicit WHERE clauses on every UPDATE.
-- - Single SQL Authority under pg_advisory_xact_lock(hashtext('cultivation_ledger_write')).
-- - SECURITY DEFINER SET search_path = pg_catalog, pg_temp; service_role-only public RPC ACLs.
-- - Full Backup v2 import verification compatibility (legacy fixed + scaled bp/essence).

-- 1. Nullable pricing_json snapshot on buckets (NULL for legacy pre-0013 rows / imports).
ALTER TABLE internal.inner_demon_buckets
  ADD COLUMN IF NOT EXISTS pricing_json jsonb;

-- 2. Historical scaling resolver at an exact instant (realm rank, realm gap, next gap, Inner World levels).
CREATE OR REPLACE FUNCTION internal.inner_demon_scaling_at(p_instant timestamptz)
RETURNS TABLE(
  realm_rank int,
  realm_gap bigint,
  next_realm_gap bigint,
  iw_levels int,
  realm_name_ar text
)
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_rank int;
  v_scale numeric;
  v_gap bigint;
  v_next_gap bigint;
  v_iw int := 0;
  v_name text;
BEGIN
  SELECT COALESCE(
    (SELECT to_rank FROM public.breakthrough_chronicle WHERE reached_at <= p_instant ORDER BY reached_at DESC, id DESC LIMIT 1),
    (SELECT from_rank FROM public.breakthrough_chronicle WHERE reached_at > p_instant ORDER BY reached_at ASC, id ASC LIMIT 1),
    (SELECT current_realm_rank FROM public.account_state WHERE id = 1),
    1
  ) INTO v_rank;
  v_rank := LEAST(39, GREATEST(1, COALESCE(v_rank, 1)));

  SELECT COALESCE(
    (SELECT (config_json#>>'{progression,realm_pacing_scale}')::numeric
       FROM public.settings_versions
       WHERE effective_from <= p_instant
       ORDER BY effective_from DESC, version_num DESC
       LIMIT 1),
    (SELECT (config_json#>>'{progression,realm_pacing_scale}')::numeric
       FROM public.settings_versions
       ORDER BY effective_from ASC, version_num ASC
       LIMIT 1),
    1
  ) INTO v_scale;

  SELECT gap_qi INTO v_gap FROM internal.wave3_gap(LEAST(38, GREATEST(1, v_rank)), v_scale);
  SELECT gap_qi INTO v_next_gap FROM internal.wave3_gap(LEAST(38, GREATEST(1, v_rank + 1)), v_scale);

  SELECT COALESCE(SUM(latest_lv), 0)::int INTO v_iw
  FROM (
    SELECT DISTINCT ON (target_key) GREATEST(0, COALESCE(to_level, 0)) AS latest_lv
    FROM public.inner_world_upgrades
    WHERE action_kind = 'upgrade_landmark' AND created_at <= p_instant
    ORDER BY target_key, created_at DESC, id DESC
  ) sub;

  SELECT name_ar INTO v_name FROM public.realm_definitions WHERE rank = v_rank;
  RETURN QUERY SELECT v_rank, v_gap, v_next_gap, COALESCE(v_iw, 0), COALESCE(v_name, '');
END $$;

-- 3. Single-source pure payout calculator shared by accrual, crisis, and backup import verification.
CREATE OR REPLACE FUNCTION internal.inner_demon_compute_payout(
  p_vec jsonb,
  p_qi_unit text,
  p_essence_scaled boolean,
  p_mult numeric,
  p_gap bigint,
  p_iw_levels int
)
RETURNS TABLE(qi bigint, stones bigint, essence bigint, contribution bigint)
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH raw AS (
    SELECT
      COALESCE((p_vec->>'qi')::numeric, 0) AS r_qi,
      COALESCE((p_vec->>'stones')::numeric, 0) AS r_st,
      COALESCE((p_vec->>'essence')::numeric, 0) AS r_es,
      COALESCE((p_vec->>'contribution')::numeric, 0) AS r_co,
      COALESCE(p_mult, 1)::numeric AS m,
      GREATEST(1, COALESCE(p_gap, 2500))::numeric AS g,
      GREATEST(0, COALESCE(p_iw_levels, 0))::numeric AS lv
  )
  SELECT
    CASE
      WHEN r_qi <= 0 THEN 0::bigint
      WHEN COALESCE(p_qi_unit, 'fixed') = 'bp' THEN GREATEST(1::bigint, ROUND(r_qi * g * m / 10000)::bigint)
      ELSE ROUND(r_qi * m)::bigint
    END AS qi,
    ROUND(r_st * m)::bigint AS stones,
    CASE
      WHEN r_es <= 0 THEN 0::bigint
      WHEN COALESCE(p_essence_scaled, false) THEN GREATEST(1::bigint, ROUND(r_es * (30 + lv) * m / 30)::bigint)
      ELSE ROUND(r_es * m)::bigint
    END AS essence,
    ROUND(r_co * m)::bigint AS contribution
  FROM raw
$$;

-- 4. Unit-aware reward vector validator (distinct name, zero overloads).
CREATE OR REPLACE FUNCTION internal.inner_demon_reward_v2(v jsonb, p_qi_unit text) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT v - ARRAY['qi', 'stones', 'essence', 'contribution'] = '{}'
    AND internal.shop_number(v->'qi', 0, CASE WHEN COALESCE(p_qi_unit, 'fixed') = 'bp' THEN 10000 ELSE 5000 END)
    AND internal.shop_number(v->'stones', 0, 500)
    AND internal.shop_number(v->'essence', 0, 1000)
    AND internal.shop_number(v->'contribution', 0, 500)
$$;

-- 5. Updated rules validator supporting optional qi_unit ('fixed'|'bp') and essence_scaled (boolean).
CREATE OR REPLACE FUNCTION internal.inner_demon_validate(p_config jsonb) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v jsonb := p_config;
  m jsonb;
  last_day int := 0;
  money jsonb := v->'savings';
  qi_unit text := COALESCE(v->>'qi_unit', 'fixed');
  loss_max int := CASE WHEN COALESCE(v->>'qi_unit', 'fixed') = 'bp' THEN 10000 ELSE 50000 END;
BEGIN
  IF NOT COALESCE(
    v - ARRAY[
      'severity', 'daily', 'growth_rate', 'cap_mult', 'milestones', 'near_wound', 'crisis', 'savings',
      'record_bp', 'loss_qi', 'loss_stones', 'wound_points', 'wound_hours', 'quest_minutes', 'quest_hours',
      'near_default', 'timer_minutes', 'crisis_limit', 'crisis_heart', 'qi_unit', 'essence_scaled'
    ] = '{}'
    AND (NOT (v ? 'qi_unit') OR (jsonb_typeof(v->'qi_unit') = 'string' AND v->>'qi_unit' IN ('fixed', 'bp')))
    AND (NOT (v ? 'essence_scaled') OR jsonb_typeof(v->'essence_scaled') = 'boolean')
    AND v->>'severity' IN ('light', 'medium', 'heavy')
    AND internal.inner_demon_reward_v2(v->'daily', qi_unit)
    AND internal.inner_demon_reward_v2(v->'crisis', qi_unit)
    AND jsonb_typeof(v->'growth_rate') = 'number' AND (v->>'growth_rate')::numeric BETWEEN 1 AND 1.2
    AND mod((v->>'growth_rate')::numeric, 0.0001) = 0
    AND jsonb_typeof(v->'cap_mult') = 'number' AND (v->>'cap_mult')::numeric BETWEEN 1 AND 20
    AND mod((v->>'cap_mult')::numeric, 0.01) = 0
    AND jsonb_typeof(v->'near_wound') = 'boolean'
    AND jsonb_typeof(v->'milestones') = 'array' AND jsonb_array_length(v->'milestones') <= 64
    AND internal.shop_number(v->'record_bp', 0, 10000)
    AND internal.shop_number(v->'loss_qi', 1, loss_max)
    AND internal.shop_number(v->'loss_stones', 1, 5000)
    AND internal.shop_number(v->'wound_points', 8, 25)
    AND internal.shop_number(v->'wound_hours', 1, 168)
    AND internal.shop_number(v->'quest_minutes', 30, 240)
    AND internal.shop_number(v->'quest_hours', 1, 48)
    AND internal.shop_number(v->'near_default', 1, 100)
    AND internal.shop_number(v->'timer_minutes', 3, 30)
    AND internal.shop_number(v->'crisis_limit', 1, 14)
    AND internal.shop_number(v->'crisis_heart', 0, 20)
    AND (v->>'quest_hours')::int <= (v->>'wound_hours')::int
    AND (
      money = 'null'
      OR (
        money - ARRAY['currency', 'minorUnitsPerDay', 'minutesPerDay'] = '{}'
        AND money->>'currency' = ANY(string_to_array('AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XDR XOF XPF XSU YER ZAR ZMW ZWL', ' '))
        AND internal.shop_number(money->'minorUnitsPerDay', 0, 10000000)
        AND internal.shop_number(money->'minutesPerDay', 0, 1440)
      )
    ),
    false
  ) THEN
    RAISE EXCEPTION 'INVALID_RULES';
  END IF;

  FOR m IN SELECT value FROM jsonb_array_elements(v->'milestones') LOOP
    IF NOT COALESCE(
      m - ARRAY['day', 'tier', 'reward'] = '{}'
      AND internal.shop_number(m->'day', last_day + 1, 36500)
      AND m->>'tier' IN ('minor', 'major')
      AND internal.inner_demon_reward_v2(m->'reward', qi_unit)
      AND m->'reward' <> internal.inner_demon_vector(0, 0, 0, 0)
      AND (m->>'tier' = 'major' OR (m#>>'{reward,contribution}')::int = 0),
      false
    ) THEN
      RAISE EXCEPTION 'INVALID_MILESTONE';
    END IF;
    last_day := (m->>'day')::int;
  END LOOP;
END $$;

-- 6. Immutable Covenant helpers: any unit/scaling mode change is queued in full for 24h.
CREATE OR REPLACE FUNCTION internal.inner_demon_looser(p_before jsonb, p_after jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  a jsonb := p_before;
  b jsonb := p_after;
  m jsonb;
  old jsonb;
  used int[] := '{}';
BEGIN
  IF COALESCE(a->>'qi_unit', 'fixed') IS DISTINCT FROM COALESCE(b->>'qi_unit', 'fixed')
     OR COALESCE((a->>'essence_scaled')::boolean, false) IS DISTINCT FROM COALESCE((b->>'essence_scaled')::boolean, false)
  THEN
    RETURN true;
  END IF;

  IF internal.inner_demon_raised(a->'daily', b->'daily')
     OR internal.inner_demon_raised(a->'crisis', b->'crisis')
     OR EXISTS (
       SELECT FROM unnest(ARRAY['growth_rate', 'cap_mult', 'record_bp', 'crisis_limit', 'crisis_heart', 'quest_hours']) k
       WHERE b->k > a->k
     )
     OR EXISTS (
       SELECT FROM unnest(ARRAY['quest_minutes', 'timer_minutes', 'loss_qi', 'loss_stones', 'wound_points', 'wound_hours', 'near_default', 'near_wound']) k
       WHERE b->k < a->k
     )
  THEN
    RETURN true;
  END IF;

  FOR m IN SELECT value FROM jsonb_array_elements(b->'milestones') LOOP
    SELECT value INTO old FROM jsonb_array_elements(a->'milestones') WHERE value->'day' = m->'day';
    IF NOT FOUND THEN
      SELECT value INTO old FROM jsonb_array_elements(a->'milestones') prev
      WHERE value->'day' < m->'day'
        AND NOT (value->>'day')::int = ANY(used)
        AND NOT EXISTS(SELECT FROM jsonb_array_elements(b->'milestones') n WHERE n.value->'day' = prev.value->'day')
        AND NOT internal.inner_demon_raised(value->'reward', m->'reward')
      ORDER BY value->'day'
      LIMIT 1;
    END IF;
    IF old IS NULL OR internal.inner_demon_raised(old->'reward', m->'reward') THEN
      RETURN true;
    END IF;
    used := array_append(used, (old->>'day')::int);
  END LOOP;
  RETURN false;
END $$;

CREATE OR REPLACE FUNCTION internal.inner_demon_tighten(p_before jsonb, p_after jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT CASE
    WHEN COALESCE(p_before->>'qi_unit', 'fixed') IS DISTINCT FROM COALESCE(p_after->>'qi_unit', 'fixed')
      OR COALESCE((p_before->>'essence_scaled')::boolean, false) IS DISTINCT FROM COALESCE((p_after->>'essence_scaled')::boolean, false)
    THEN jsonb_set(p_before, '{savings}', p_after->'savings')
    ELSE (
      jsonb_build_object(
        'severity', p_before->'severity',
        'daily', internal.inner_demon_vector(
          least((p_before->'daily'->>'qi')::int, (p_after->'daily'->>'qi')::int),
          least((p_before->'daily'->>'stones')::int, (p_after->'daily'->>'stones')::int),
          least((p_before->'daily'->>'essence')::int, (p_after->'daily'->>'essence')::int),
          least((p_before->'daily'->>'contribution')::int, (p_after->'daily'->>'contribution')::int)
        ),
        'crisis', internal.inner_demon_vector(
          least((p_before->'crisis'->>'qi')::int, (p_after->'crisis'->>'qi')::int),
          least((p_before->'crisis'->>'stones')::int, (p_after->'crisis'->>'stones')::int),
          least((p_before->'crisis'->>'essence')::int, (p_after->'crisis'->>'essence')::int),
          least((p_before->'crisis'->>'contribution')::int, (p_after->'crisis'->>'contribution')::int)
        ),
        'growth_rate', least((p_before->>'growth_rate')::numeric, (p_after->>'growth_rate')::numeric),
        'cap_mult', least((p_before->>'cap_mult')::numeric, (p_after->>'cap_mult')::numeric),
        'record_bp', least((p_before->>'record_bp')::int, (p_after->>'record_bp')::int),
        'crisis_limit', least((p_before->>'crisis_limit')::int, (p_after->>'crisis_limit')::int),
        'crisis_heart', least((p_before->>'crisis_heart')::int, (p_after->>'crisis_heart')::int),
        'quest_hours', least((p_before->>'quest_hours')::int, (p_after->>'quest_hours')::int),
        'quest_minutes', greatest((p_before->>'quest_minutes')::int, (p_after->>'quest_minutes')::int),
        'timer_minutes', greatest((p_before->>'timer_minutes')::int, (p_after->>'timer_minutes')::int),
        'loss_qi', greatest((p_before->>'loss_qi')::int, (p_after->>'loss_qi')::int),
        'loss_stones', greatest((p_before->>'loss_stones')::int, (p_after->>'loss_stones')::int),
        'wound_points', greatest((p_before->>'wound_points')::int, (p_after->>'wound_points')::int),
        'wound_hours', greatest((p_before->>'wound_hours')::int, (p_after->>'wound_hours')::int),
        'near_default', greatest((p_before->>'near_default')::int, (p_after->>'near_default')::int),
        'near_wound', ((p_before->>'near_wound')::boolean OR (p_after->>'near_wound')::boolean),
        'savings', p_after->'savings',
        'milestones', CASE
          WHEN internal.inner_demon_looser(p_before, jsonb_set(p_before, '{milestones}', p_after->'milestones'))
          THEN p_before->'milestones'
          ELSE p_after->'milestones'
        END
      )
      || CASE WHEN p_before ? 'qi_unit' THEN jsonb_build_object('qi_unit', p_before->'qi_unit') ELSE '{}'::jsonb END
      || CASE WHEN p_before ? 'essence_scaled' THEN jsonb_build_object('essence_scaled', p_before->'essence_scaled') ELSE '{}'::jsonb END
    )
  END
$$;

-- 7. Accrual: price every day & milestone at its exact historical due_at instant and record pricing_json.
CREATE OR REPLACE FUNCTION internal.inner_demon_accrue(p_habit_id uuid, p_at timestamptz) RETURNS int
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  s internal.inner_demon_streaks;
  first_day int;
  last_day int;
  n int := 0;
  added int;
BEGIN
  FOR s IN SELECT * FROM internal.inner_demon_streaks WHERE habit_id = p_habit_id AND streak_started_at < p_at
      ORDER BY streak_started_at LOOP
    last_day := floor(extract(epoch FROM (least(p_at, s.ended_at) - s.streak_started_at)) / 86400);
    SELECT coalesce(max(day_no), 0) + 1 INTO first_day
      FROM internal.inner_demon_buckets
      WHERE streak_id = s.id AND kind = 'daily';

    WHILE first_day <= last_day LOOP
      WITH days AS MATERIALIZED (
        SELECT d, tm.instant, r.rev, r.config,
          sc.realm_rank, sc.realm_gap, sc.iw_levels, sc.realm_name_ar,
          COALESCE(r.config->>'qi_unit', 'fixed') AS qi_unit,
          COALESCE((r.config->>'essence_scaled')::boolean, false) AS ess_scaled
        FROM generate_series(first_day, least(first_day + 999, last_day)) d
        CROSS JOIN LATERAL (SELECT s.streak_started_at + d * interval '24 hours' AS instant) tm
        CROSS JOIN LATERAL (
          SELECT rev, config FROM internal.inner_demon_rules
          WHERE habit_id = p_habit_id AND starts_at <= tm.instant
          ORDER BY starts_at DESC LIMIT 1
        ) r
        CROSS JOIN LATERAL internal.inner_demon_scaling_at(tm.instant) sc
      ), awards AS MATERIALIZED (
        SELECT d, instant, rev, 'daily'::text AS tier, config->'daily' AS reward, false AS bonus,
          internal.inner_demon_mult(d, (config->>'growth_rate')::numeric, (config->>'cap_mult')::numeric) AS mult,
          realm_rank, realm_gap, iw_levels, realm_name_ar, qi_unit, ess_scaled, 0 AS rec_bp
        FROM days
        UNION ALL
        SELECT r.d, r.instant, r.rev, m.tier, m.reward, f.fresh AS bonus,
          1 + CASE WHEN f.fresh THEN (r.config->>'record_bp')::numeric / 10000 ELSE 0 END AS mult,
          r.realm_rank, r.realm_gap, r.iw_levels, r.realm_name_ar, r.qi_unit, r.ess_scaled,
          CASE WHEN f.fresh THEN (r.config->>'record_bp')::int ELSE 0 END AS rec_bp
        FROM days r
        JOIN internal.inner_demon_milestones m
          ON m.habit_id = p_habit_id AND m.rev = r.rev AND m.day_no = r.d
        CROSS JOIN LATERAL (
          SELECT NOT EXISTS (
            SELECT FROM internal.inner_demon_buckets b
            WHERE b.habit_id = p_habit_id AND b.day_no = r.d AND b.kind <> 'daily'
              AND b.record_bonus AND b.voided_at IS NULL
          ) AS fresh
        ) f
      )
      INSERT INTO internal.inner_demon_buckets(
        habit_id, streak_id, day_no, kind, rule_rev, due_at,
        qi, stones, essence, contribution, record_bonus, pricing_json
      )
      SELECT
        p_habit_id, s.id, a.d, a.tier, a.rev, a.instant,
        p.qi, p.stones, p.essence, p.contribution, a.bonus,
        jsonb_build_object(
          'rank', a.realm_rank,
          'realmNameAr', a.realm_name_ar,
          'realmGap', a.realm_gap,
          'iwLevels', a.iw_levels,
          'qiUnit', a.qi_unit,
          'qiRaw', COALESCE((a.reward->>'qi')::int, 0),
          'essenceScaled', a.ess_scaled,
          'essenceBase', COALESCE((a.reward->>'essence')::int, 0),
          'mult', round(a.mult, 4),
          'recordBp', a.rec_bp
        )
      FROM awards a
      CROSS JOIN LATERAL internal.inner_demon_compute_payout(
        a.reward, a.qi_unit, a.ess_scaled, a.mult, a.realm_gap, a.iw_levels
      ) p
      ORDER BY a.d, a.tier
      ON CONFLICT (streak_id, day_no, kind) DO NOTHING;

      GET DIAGNOSTICS added = ROW_COUNT;
      n := n + added;
      first_day := first_day + 1000;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;

-- 8. Penalty: resolve loss_qi as % of current realm gap when qi_unit = 'bp'.
CREATE OR REPLACE FUNCTION internal.inner_demon_penalty(p_command jsonb, p_at timestamptz, p_apply boolean) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v jsonb := p_command->'value';
  reset_run boolean := v->>'kind' = 'relapse';
  h internal.inner_demon_habits;
  run internal.inner_demon_streaks;
  r internal.inner_demon_rules;
  a public.account_state;
  cfg jsonb;
  c record;
  dh record;
  sc record;
  t timestamptz;
  factor numeric;
  floor_q bigint;
  available bigint;
  qi_unit text;
  base_loss_q bigint;
  scaled_loss_q bigint;
  loss_q bigint;
  loss_s bigint;
  points numeric;
  deadline timestamptz;
  expiry timestamptz;
  minted record;
  actual record;
  dq bigint;
  de bigint;
  gross jsonb;
  reopened jsonb;
  carry jsonb;
  affected jsonb;
  offsets jsonb;
  preview jsonb;
  digest text;
  eid uuid;
  lid bigint;
  next_run uuid;
  invalid_ids uuid[];
  reversed_ids uuid[];
  neutral jsonb := '{"credits":0,"committed":0}';
  rev1 int;
BEGIN
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = (v->>'habitId')::uuid AND archived_at IS NULL;
  SELECT * INTO STRICT run FROM internal.inner_demon_streaks WHERE habit_id = h.id AND ended_at IS NULL;
  t := internal.inner_demon_instant(v->>'occurredAt', h.zone, (v->>'offsetMinutes')::int);
  IF t > p_at OR t < run.streak_started_at OR (t = run.streak_started_at AND (reset_run OR t > h.tracked_at))
    OR v->>'kind' NOT IN ('near', 'relapse') OR (NOT reset_run AND NOT internal.shop_number(v->'percent', 1, 100))
  THEN
    RAISE EXCEPTION 'INVALID_TIME';
  END IF;
  SELECT * INTO STRICT r FROM internal.inner_demon_rules WHERE habit_id = h.id AND starts_at <= t ORDER BY starts_at DESC LIMIT 1;
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  SELECT * INTO c FROM internal.wave3_clock(p_at);
  SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO dh FROM internal.compute_effective_dao_heart(a, cfg, c.today);
  SELECT * INTO sc FROM internal.inner_demon_scaling_at(p_at);
  SELECT floor_qi INTO floor_q FROM internal.wave3_gap(a.current_realm_rank, coalesce((cfg#>>'{progression,realm_pacing_scale}')::numeric, 1));
  available := greatest(0, a.cumulative_qi - floor_q);
  factor := CASE WHEN reset_run THEN 1 ELSE (v->>'percent')::numeric / 100 END;
  qi_unit := COALESCE(r.config->>'qi_unit', 'fixed');
  IF qi_unit = 'bp' THEN
    base_loss_q := GREATEST(1::bigint, ROUND((r.config->>'loss_qi')::numeric * sc.realm_gap / 10000)::bigint);
    scaled_loss_q := GREATEST(1::bigint, ROUND((r.config->>'loss_qi')::numeric * sc.realm_gap * factor / 10000)::bigint);
  ELSE
    base_loss_q := (r.config->>'loss_qi')::bigint;
    scaled_loss_q := ROUND((r.config->>'loss_qi')::numeric * factor)::bigint;
  END IF;
  loss_q := least(available, scaled_loss_q);
  loss_s := ROUND((r.config->>'loss_stones')::numeric * factor)::bigint;
  points := CASE WHEN reset_run OR (v->>'wound')::boolean THEN (r.config->>'wound_points')::numeric * factor ELSE 0 END;
  IF points > 0 THEN expiry := t + make_interval(hours => (r.config->>'wound_hours')::int); END IF;
  IF reset_run THEN deadline := t + make_interval(hours => (r.config->>'quest_hours')::int); END IF;

  SELECT internal.inner_demon_vector(sum(b.qi), sum(b.stones), sum(b.essence), sum(b.contribution)),
    jsonb_agg(jsonb_build_array(b, s, (SELECT jsonb_agg(x ORDER BY x.offset_event_id)
      FROM internal.inner_demon_offset_apps x WHERE x.bucket_id = b.id)) ORDER BY b.id)
  INTO gross, affected
  FROM internal.inner_demon_buckets b
  LEFT JOIN internal.inner_demon_bucket_settlements s ON s.bucket_id = b.id
  WHERE reset_run AND b.streak_id = run.id AND b.due_at > t AND b.voided_at IS NULL;

  SELECT coalesce(sum(s.minted_qi), 0) q, coalesce(sum(s.minted_stones), 0) st,
    coalesce(sum(s.minted_essence), 0) e, coalesce(sum(s.minted_contribution), 0) con
  INTO minted
  FROM internal.inner_demon_buckets b
  JOIN internal.inner_demon_bucket_settlements s ON s.bucket_id = b.id
  WHERE reset_run AND b.streak_id = run.id AND b.due_at > t AND b.voided_at IS NULL AND s.reversed_by_event_id IS NULL;

  SELECT internal.inner_demon_vector(sum(x.qi), 0, sum(x.essence), sum(x.contribution)) INTO reopened
  FROM internal.inner_demon_buckets b
  JOIN internal.inner_demon_offset_apps x ON x.bucket_id = b.id
  WHERE reset_run AND b.streak_id = run.id AND b.due_at > t AND b.voided_at IS NULL AND x.reopened_by_event_id IS NULL;

  SELECT jsonb_agg(o ORDER BY event_id) INTO offsets FROM internal.inner_demon_offsets o WHERE qi + essence + contribution > 0;
  dq := least(minted.q, available - loss_q);
  de := least(minted.e, a.world_essence);
  carry := internal.inner_demon_vector(minted.q - dq, 0, minted.e - de, minted.con);

  preview := jsonb_build_object(
    'configured', internal.inner_demon_vector(base_loss_q, (r.config->>'loss_stones')::int, 0, 0),
    'scaled', internal.inner_demon_vector(scaled_loss_q, loss_s, 0, 0),
    'floorQi', floor_q,
    'loss', neutral || internal.inner_demon_vector(-loss_q, -loss_s, 0, 0),
    'reversal', neutral || internal.inner_demon_vector(-dq, -minted.st, -de, 0),
    'carry', carry,
    'reopened', reopened,
    'voided', gross,
    'afterQi', a.cumulative_qi - loss_q - dq,
    'afterStones', a.stone_balance - loss_s - minted.st,
    'wound', points,
    'expiresAt', expiry,
    'questUntil', deadline,
    'newStart', CASE WHEN reset_run THEN t ELSE run.streak_started_at END
  );

  digest := internal.wave3_digest(jsonb_build_array(
    v - 'expectedRev', h.revision, run.id, r.rev, r.config, a.current_realm_rank,
    sc.realm_gap, a.cumulative_qi, a.stone_balance, a.world_essence, a.sect_contribution,
    a.sect_committed, a.credit_balance, a.effects_revision, affected, offsets, dh,
    internal.inner_demon_wound(p_at), internal.inner_demon_heart_bonus(c.today), c.today, preview
  ));
  preview := preview || jsonb_build_object('digest', digest);

  IF (p_apply AND digest IS DISTINCT FROM p_command->>'digest') OR h.revision IS DISTINCT FROM (v->>'expectedRev')::int THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = jsonb_build_object('error', 'PREVIEW_CHANGED', 'preview', preview, 'revision', h.revision)::text;
  END IF;
  IF NOT p_apply THEN RETURN preview; END IF;

  IF reset_run THEN PERFORM internal.inner_demon_accrue(h.id, t); END IF;
  INSERT INTO internal.inner_demon_events(
    habit_id, streak_id, rule_rev, kind, occurred_at, logged_at,
    trigger_tag, mood, note, percent, payload, effective_date
  )
  VALUES(
    h.id, run.id, r.rev, v->>'kind', t, p_at, v->>'trigger', v->>'mood', v->>'note',
    (v->>'percent')::int,
    preview || jsonb_build_object('pricing', jsonb_build_object(
      'rank', sc.realm_rank, 'realmNameAr', sc.realm_name_ar, 'realmGap', sc.realm_gap,
      'qiUnit', qi_unit, 'qiRaw', (r.config->>'loss_qi')::int, 'percent', CASE WHEN reset_run THEN 100 ELSE (v->>'percent')::int END
    )),
    c.today
  )
  RETURNING id INTO eid;

  IF reset_run THEN
    WITH invalid AS (
      UPDATE internal.inner_demon_buckets SET voided_at = p_at
      WHERE streak_id = run.id AND due_at > t AND voided_at IS NULL
      RETURNING id, claimed_at
    )
    SELECT array_agg(id) INTO invalid_ids FROM invalid WHERE claimed_at IS NOT NULL;

    WITH reversed AS (
      UPDATE internal.inner_demon_bucket_settlements SET reversed_by_event_id = eid
      WHERE bucket_id = ANY(invalid_ids) AND reversed_by_event_id IS NULL
      RETURNING *
    )
    SELECT array_agg(bucket_id) ids, coalesce(sum(minted_qi), 0) q, coalesce(sum(minted_stones), 0) st,
      coalesce(sum(minted_essence), 0) e, coalesce(sum(minted_contribution), 0) con
    INTO actual FROM reversed;

    reversed_ids := actual.ids;
    IF cardinality(reversed_ids) IS DISTINCT FROM cardinality(invalid_ids)
      OR (actual.q, actual.st, actual.e, actual.con) IS DISTINCT FROM (minted.q, minted.st, minted.e, minted.con)
    THEN
      RAISE EXCEPTION 'CORRECTION_MISMATCH';
    END IF;

    WITH restored AS (
      UPDATE internal.inner_demon_offset_apps SET reopened_by_event_id = eid
      WHERE bucket_id = ANY(reversed_ids) AND reopened_by_event_id IS NULL
      RETURNING offset_event_id, qi, essence, contribution
    ), totals AS (
      SELECT offset_event_id, sum(qi) q, sum(essence) e, sum(contribution) con FROM restored GROUP BY offset_event_id
    )
    UPDATE internal.inner_demon_offsets o
      SET qi = o.qi + x.q, essence = o.essence + x.e, contribution = o.contribution + x.con
      FROM totals x
      WHERE o.event_id = x.offset_event_id;

    IF actual.q > dq OR actual.e > de OR actual.con > 0 THEN
      INSERT INTO internal.inner_demon_offsets
        VALUES(eid, actual.q - dq, actual.e - de, actual.con, actual.q - dq, actual.e - de, actual.con);
    END IF;
    PERFORM internal.inner_demon_check_carry();
    UPDATE internal.inner_demon_streaks SET ended_at = t, end_kind = 'relapse' WHERE id = run.id AND ended_at IS NULL;
    INSERT INTO internal.inner_demon_streaks(habit_id, streak_started_at) VALUES(h.id, t) RETURNING id INTO next_run;
    UPDATE internal.inner_demon_events SET streak_id = next_run
      WHERE streak_id = run.id AND occurred_at >= t
        AND kind IN ('near', 'resist', 'offline_resist', 'salve', 'redemption');
    UPDATE internal.inner_demon_crises SET state = 'cancelled' WHERE habit_id = h.id AND state = 'running' AND started_at <= t;
    PERFORM internal.inner_demon_accrue(h.id, p_at);
  END IF;

  lid := internal.inner_demon_post(
    p_at,
    CASE WHEN reset_run THEN 'تصدّع ختم داخلي' ELSE 'إنذار انزلاق ختم' END,
    -loss_q - dq, (-loss_s - minted.st)::bigint, -de, 0
  );
  UPDATE internal.inner_demon_events SET ledger_id = lid WHERE id = eid;

  IF points > 0 THEN
    INSERT INTO internal.inner_demon_wounds(event_id, points, remaining, starts_at, expires_at, quest_until, quest_seconds, heavy_min)
    VALUES(
      eid, points, points, t, expiry, deadline,
      CASE WHEN reset_run THEN (r.config->>'quest_minutes')::int * 60 END,
      coalesce((cfg#>>'{sect,heavy_project_min_weight}')::numeric, 2)
    );
  END IF;
  IF reset_run THEN PERFORM internal.inner_demon_redeem(p_at); END IF;
  UPDATE internal.inner_demon_habits SET revision = revision + 1 WHERE id = h.id RETURNING revision INTO rev1;
  UPDATE internal.inner_demon_pending SET base_rev = rev1 WHERE target = h.id::text AND base_rev = h.revision;
  RETURN jsonb_build_object('applied', preview, 'revision', rev1);
END $$;

-- 9. Crisis resistance: resolve crisis vector at p_at scaling and store pricing snapshot in payload.
CREATE OR REPLACE FUNCTION internal.inner_demon_crisis(p_command jsonb, p_at timestamptz) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  op text := p_command->>'op';
  hid uuid := (p_command->>'habitId')::uuid;
  timer internal.inner_demon_crises;
  h internal.inner_demon_habits;
  run internal.inner_demon_streaks;
  r internal.inner_demon_rules;
  active_cfg jsonb;
  t timestamptz := p_at;
  duration interval;
  occurred_week date;
  posted_week date;
  slots int;
  posted int;
  occurred int;
  paid jsonb := internal.inner_demon_vector(0, 0, 0, 0);
  pricing jsonb := NULL;
  sc record;
  cp record;
  qi_unit text;
  ess_scaled boolean;
  heart int := 0;
  lid bigint;
  eid uuid;
  result_state text := 'completed';
  granted boolean := false;
BEGIN
  IF op IN ('finish', 'cancelTimer') THEN
    SELECT * INTO timer FROM internal.inner_demon_crises WHERE id = (p_command->>'crisisId')::uuid AND state = 'running' FOR UPDATE;
    IF NOT FOUND OR (op = 'finish' AND p_at < timer.due_at) THEN RAISE SQLSTATE 'PT410'; END IF;
    hid := timer.habit_id;
  ELSIF op = 'resisted' THEN
    t := (p_command->>'occurredAt')::timestamptz;
    IF p_command->'attest' IS DISTINCT FROM 'true'::jsonb OR t IS NULL OR t > p_at OR t < p_at - interval '168 hours'
      OR p_command->>'occurredAt' !~ 'T.*(Z|[+-][0-9]{2}:[0-9]{2})$'
    THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;
  ELSIF op <> 'start' THEN
    RAISE EXCEPTION 'INVALID_OP';
  END IF;

  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = hid AND archived_at IS NULL;
  SELECT * INTO STRICT run FROM internal.inner_demon_streaks WHERE habit_id = hid AND ended_at IS NULL AND streak_started_at <= t;
  SELECT config INTO active_cfg FROM internal.inner_demon_rules WHERE habit_id = hid AND starts_at <= p_at ORDER BY starts_at DESC LIMIT 1;
  SELECT * INTO STRICT r FROM internal.inner_demon_rules WHERE habit_id = hid AND starts_at <= coalesce(timer.started_at, t)
    ORDER BY starts_at DESC LIMIT 1;
  duration := make_interval(mins => (r.config->>'timer_minutes')::int);

  IF op = 'start' THEN
    INSERT INTO internal.inner_demon_crises(habit_id, rule_rev, started_at, due_at, state)
      VALUES(hid, r.rev, p_at, p_at + duration, 'running') RETURNING * INTO timer;
    RETURN jsonb_build_object('id', timer.id, 'startedAt', p_at, 'dueAt', timer.due_at, 'serverNow', p_at, 'state', 'running');
  END IF;

  IF op = 'resisted' AND ((p_command->>'occurredAt' !~ 'Z$' AND (p_command->>'occurredAt')::timestamp <> t AT TIME ZONE h.zone)
    OR EXISTS(SELECT FROM internal.inner_demon_crises WHERE habit_id = hid AND state = 'running' AND t >= started_at AND t - duration < due_at))
  THEN RAISE SQLSTATE 'PT410'; END IF;

  IF op <> 'cancelTimer' AND EXISTS(SELECT FROM internal.inner_demon_events WHERE habit_id = hid
    AND kind IN ('resist', 'offline_resist') AND occurred_at > t - duration AND occurred_at < t + duration AND (credited OR occurred_at = t))
  THEN RAISE SQLSTATE 'PT410'; END IF;

  occurred_week := date_trunc('week', t AT TIME ZONE h.zone)::date;
  posted_week := date_trunc('week', p_at AT TIME ZONE h.zone)::date;
  slots := least((r.config->>'crisis_limit')::int, (active_cfg->>'crisis_limit')::int);
  SELECT count(*) INTO occurred FROM internal.inner_demon_events WHERE habit_id = hid AND credited
    AND occurred_at >= occurred_week::timestamp AT TIME ZONE h.zone
    AND occurred_at < (occurred_week + 7)::timestamp AT TIME ZONE h.zone;
  SELECT count(*) INTO posted FROM internal.inner_demon_events WHERE habit_id = hid AND credited
    AND logged_at >= posted_week::timestamp AT TIME ZONE h.zone
    AND logged_at < (posted_week + 7)::timestamp AT TIME ZONE h.zone;

  IF op = 'cancelTimer' THEN
    result_state := 'cancelled';
  ELSE
    IF greatest(occurred, posted) < slots THEN
      SELECT * INTO sc FROM internal.inner_demon_scaling_at(p_at);
      qi_unit := COALESCE(r.config->>'qi_unit', 'fixed');
      ess_scaled := COALESCE((r.config->>'essence_scaled')::boolean, false);
      SELECT * INTO cp FROM internal.inner_demon_compute_payout(
        r.config->'crisis', qi_unit, ess_scaled, 1, sc.realm_gap, sc.iw_levels
      );
      paid := internal.inner_demon_vector(cp.qi, cp.stones, cp.essence, cp.contribution);
      pricing := jsonb_build_object(
        'rank', sc.realm_rank, 'realmNameAr', sc.realm_name_ar, 'realmGap', sc.realm_gap,
        'iwLevels', sc.iw_levels, 'qiUnit', qi_unit,
        'qiRaw', COALESCE((r.config->'crisis'->>'qi')::int, 0),
        'essenceScaled', ess_scaled,
        'essenceBase', COALESCE((r.config->'crisis'->>'essence')::int, 0),
        'mult', 1
      );
      heart := (r.config->>'crisis_heart')::int;
      IF paid <> internal.inner_demon_vector(0, 0, 0, 0) THEN
        lid := internal.inner_demon_post(p_at, 'صدّ هجمة داخلية', cp.qi, cp.stones, cp.essence, cp.contribution);
      END IF;
      granted := lid IS NOT NULL OR heart > 0;
    END IF;

    INSERT INTO internal.inner_demon_events(
      habit_id, streak_id, rule_rev, kind, occurred_at, logged_at,
      credited, heart_points, ledger_id, effective_date, payload
    )
    SELECT hid, run.id, r.rev, CASE WHEN op = 'resisted' THEN 'offline_resist' ELSE 'resist' END, t, p_at,
      granted, heart, lid, today, jsonb_build_object('paid', paid, 'pricing', pricing)
    FROM internal.wave3_clock(p_at)
    RETURNING id INTO eid;
  END IF;

  IF timer.id IS NOT NULL THEN
    UPDATE internal.inner_demon_crises SET state = result_state, event_id = eid WHERE id = timer.id AND state = 'running';
  END IF;
  RETURN jsonb_build_object(
    'state', result_state, 'credited', granted, 'paid', paid, 'heart', heart,
    'remainingThisWeek', greatest(0, slots - posted - granted::int)
  );
END $$;

-- 10. Rich multi-filter Private History supporting ALL seals, settled/offset separation, pricing & breakthroughs.
CREATE OR REPLACE FUNCTION internal.inner_demon_history(q jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH params AS (
    SELECT
      NULLIF(q->>'habitId', '')::uuid AS habit_id,
      NULLIF(q->>'day', '')::date AS single_day,
      NULLIF(q->>'dateFrom', '')::date AS date_from,
      NULLIF(q->>'dateTo', '')::date AS date_to,
      COALESCE(NULLIF(q->>'status', ''), 'all') AS status_filter,
      NULLIF(btrim(COALESCE(q->>'search', '')), '') AS search_q,
      COALESCE((q->>'includeBuckets')::boolean, true) AS include_buckets,
      CASE
        WHEN jsonb_typeof(q->'kinds') = 'array' AND jsonb_array_length(q->'kinds') > 0
        THEN ARRAY(SELECT jsonb_array_elements_text(q->'kinds'))
        ELSE NULL::text[]
      END AS kinds_filter,
      least(100, greatest(1, coalesce((q->>'limit')::int, 50))) AS page_limit
  ), habits_scope AS (
    SELECT h.id, h.title, h.zone
    FROM internal.inner_demon_habits h, params p
    WHERE p.habit_id IS NULL OR h.id = p.habit_id
  ), bucket_offsets AS (
    SELECT oa.bucket_id,
      internal.inner_demon_vector(sum(oa.qi), 0, sum(oa.essence), sum(oa.contribution)) AS applied
    FROM internal.inner_demon_offset_apps oa
    WHERE oa.reopened_by_event_id IS NULL
    GROUP BY oa.bucket_id
  ), feed AS (
    SELECT e.occurred_at AS t, e.id, 'events'::text AS section,
      (e.occurred_at AT TIME ZONE h.zone)::date AS local_day,
      jsonb_build_object(
        'id', e.id,
        'habitId', e.habit_id,
        'habitTitle', h.title,
        'kind', e.kind,
        'occurredAt', e.occurred_at,
        'trigger', e.trigger_tag,
        'mood', e.mood,
        'note', e.note,
        'delta', coalesce(e.payload->'paid', e.payload->'loss'),
        'reversal', e.payload->'reversal',
        'pricing', e.payload->'pricing'
      ) AS item
    FROM internal.inner_demon_events e
    JOIN habits_scope h ON h.id = e.habit_id
    CROSS JOIN params p
    WHERE (p.single_day IS NULL OR (e.occurred_at AT TIME ZONE h.zone)::date = p.single_day)
      AND (p.date_from IS NULL OR (e.occurred_at AT TIME ZONE h.zone)::date >= p.date_from)
      AND (p.date_to IS NULL OR (e.occurred_at AT TIME ZONE h.zone)::date <= p.date_to)
      AND (p.kinds_filter IS NULL OR e.kind = ANY(p.kinds_filter))
      AND (p.status_filter = 'all')
      AND (
        p.search_q IS NULL
        OR h.title ILIKE '%' || p.search_q || '%'
        OR COALESCE(e.note, '') ILIKE '%' || p.search_q || '%'
        OR COALESCE(e.trigger_tag, '') ILIKE '%' || p.search_q || '%'
        OR COALESCE(e.mood, '') ILIKE '%' || p.search_q || '%'
      )

    UNION ALL

    SELECT s.streak_started_at AS t, s.id, 'runs'::text AS section,
      (s.streak_started_at AT TIME ZONE h.zone)::date AS local_day,
      jsonb_build_object(
        'id', s.id, 'habitId', s.habit_id, 'habitTitle', h.title,
        'start', s.streak_started_at, 'end', s.ended_at
      ) AS item
    FROM internal.inner_demon_streaks s
    JOIN habits_scope h ON h.id = s.habit_id
    CROSS JOIN params p
    WHERE p.single_day IS NULL AND p.date_from IS NULL AND p.date_to IS NULL
      AND p.kinds_filter IS NULL AND p.status_filter = 'all' AND p.search_q IS NULL

    UNION ALL

    SELECT b.due_at AS t, b.id, 'buckets'::text AS section,
      (b.due_at AT TIME ZONE h.zone)::date AS local_day,
      jsonb_build_object(
        'id', b.id,
        'habitId', b.habit_id,
        'habitTitle', h.title,
        'runId', b.streak_id,
        'day', b.day_no,
        'dueAt', b.due_at,
        'kind', b.kind,
        'payout', internal.inner_demon_vector(b.qi, b.stones, b.essence, b.contribution),
        'record', b.record_bonus,
        'ruleRev', b.rule_rev,
        'claimedAt', b.claimed_at,
        'voidedAt', b.voided_at,
        'pricing', b.pricing_json,
        'settled', CASE WHEN bs.bucket_id IS NOT NULL THEN jsonb_build_object(
          'minted', internal.inner_demon_vector(bs.minted_qi, bs.minted_stones, bs.minted_essence, bs.minted_contribution),
          'reversedByEventId', bs.reversed_by_event_id
        ) ELSE NULL END,
        'offsetApplied', COALESCE(bo.applied, internal.inner_demon_vector(0, 0, 0, 0))
      ) AS item
    FROM internal.inner_demon_buckets b
    JOIN habits_scope h ON h.id = b.habit_id
    LEFT JOIN internal.inner_demon_bucket_settlements bs ON bs.bucket_id = b.id
    LEFT JOIN bucket_offsets bo ON bo.bucket_id = b.id
    CROSS JOIN params p
    WHERE p.include_buckets
      AND (p.single_day IS NULL OR (b.due_at AT TIME ZONE h.zone)::date = p.single_day)
      AND (p.date_from IS NULL OR (b.due_at AT TIME ZONE h.zone)::date >= p.date_from)
      AND (p.date_to IS NULL OR (b.due_at AT TIME ZONE h.zone)::date <= p.date_to)
      AND (p.kinds_filter IS NULL OR b.kind = ANY(p.kinds_filter))
      AND (
        p.status_filter = 'all'
        OR (p.status_filter = 'claimed' AND b.claimed_at IS NOT NULL AND b.voided_at IS NULL)
        OR (p.status_filter = 'pending' AND b.claimed_at IS NULL AND b.voided_at IS NULL)
        OR (p.status_filter = 'voided' AND b.voided_at IS NOT NULL)
      )
      AND (
        p.search_q IS NULL
        OR h.title ILIKE '%' || p.search_q || '%'
        OR ('اليوم ' || b.day_no::text) ILIKE '%' || p.search_q || '%'
        OR COALESCE(b.pricing_json->>'realmNameAr', '') ILIKE '%' || p.search_q || '%'
      )
  ), page AS (
    SELECT f.* FROM feed f, params p
    WHERE q->>'cursor' IS NULL
      OR (f.t, f.id) < (split_part(q->>'cursor', '|', 1)::timestamptz, split_part(q->>'cursor', '|', 2)::uuid)
    ORDER BY f.t DESC, f.id DESC
    LIMIT (SELECT page_limit FROM params) + 1
  ), shown AS (
    SELECT * FROM page
    ORDER BY t DESC, id DESC
    LIMIT (SELECT page_limit FROM params)
  ), span AS (
    SELECT min(local_day) AS min_day, max(local_day) AS max_day FROM shown WHERE section <> 'runs'
  ), tz_ref AS (
    SELECT COALESCE((SELECT zone FROM habits_scope LIMIT 1), 'Africa/Cairo') AS tz
  ), bts AS (
    SELECT jsonb_agg(jsonb_build_object(
      'id', bc.id,
      'fromRank', bc.from_rank,
      'toRank', bc.to_rank,
      'realmNameAr', bc.realm_name_ar,
      'reachedAt', bc.reached_at,
      'localDay', (bc.reached_at AT TIME ZONE tz_ref.tz)::date,
      'fromGap', fg.gap_qi,
      'toGap', tg.gap_qi
    ) ORDER BY bc.reached_at DESC) AS rows
    FROM public.breakthrough_chronicle bc
    CROSS JOIN span
    CROSS JOIN tz_ref
    CROSS JOIN LATERAL (
      SELECT COALESCE(
        (SELECT (config_json#>>'{progression,realm_pacing_scale}')::numeric FROM public.settings_versions WHERE effective_from <= bc.reached_at ORDER BY effective_from DESC, version_num DESC LIMIT 1),
        1
      ) AS scale
    ) sc
    CROSS JOIN LATERAL internal.wave3_gap(LEAST(38, GREATEST(1, bc.from_rank)), sc.scale) fg
    CROSS JOIN LATERAL internal.wave3_gap(LEAST(38, GREATEST(1, bc.to_rank)), sc.scale) tg
    WHERE span.min_day IS NOT NULL
      AND (bc.reached_at AT TIME ZONE tz_ref.tz)::date BETWEEN span.min_day - 1 AND span.max_day
  )
  SELECT jsonb_build_object(
    'events', coalesce((SELECT jsonb_agg(item ORDER BY t DESC, id DESC) FROM shown WHERE section = 'events'), '[]'::jsonb),
    'runs', coalesce((SELECT jsonb_agg(item ORDER BY t DESC, id DESC) FROM shown WHERE section = 'runs'), '[]'::jsonb),
    'buckets', coalesce((SELECT jsonb_agg(item ORDER BY t DESC, id DESC) FROM shown WHERE section = 'buckets'), '[]'::jsonb),
    'breakthroughs', coalesce((SELECT rows FROM bts), '[]'::jsonb),
    'nextCursor', CASE WHEN (SELECT count(*) FROM page) > (SELECT count(*) FROM shown) THEN
      (SELECT (to_jsonb(t)#>>'{}') || '|' || id FROM shown ORDER BY t, id LIMIT 1) END
  )
$$;

-- 11. Updated rpc_vault_read: include current scaling context in snapshot response.
CREATE OR REPLACE FUNCTION public.rpc_vault_read(p_session_hash text, p_lease_hash text, p_query jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_at timestamptz;
  result jsonb;
  op text := p_query->>'op';
  sc record;
BEGIN
  IF op = 'snapshot' THEN
    PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  END IF;
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.inner_demon_require(p_session_hash, p_lease_hash, op = 'touch');

  IF op = 'touch' THEN
    SELECT jsonb_build_object('expiresAt', expires_at)
      INTO result
      FROM internal.inner_demon_leases
      WHERE lease_hash = p_lease_hash;
  ELSIF op = 'history' THEN
    result := internal.inner_demon_history(p_query);
  ELSIF op = 'month' THEN
    result := internal.inner_demon_stats((p_query->>'habitId')::uuid, ((p_query->>'month') || '-01')::date, v_at);
  ELSIF op = 'preview' THEN
    BEGIN
      PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
      PERFORM internal.inner_demon_promote(v_at);
      result := internal.inner_demon_penalty(p_query, v_at, false);
      RAISE SQLSTATE 'PT200';
    EXCEPTION
      WHEN SQLSTATE 'PT200' THEN NULL;
    END;
  ELSIF op = 'snapshot' THEN
    PERFORM internal.inner_demon_promote(v_at);
    PERFORM internal.inner_demon_accrue(id, v_at) FROM internal.inner_demon_habits ORDER BY id;
    SELECT * INTO sc FROM internal.inner_demon_scaling_at(v_at);
    SELECT jsonb_build_object(
      'serverNow', v_at,
      'todayIso', today,
      'revision', revision,
      'whisper', whisper,
      'covenant', covenant,
      'wound', internal.inner_demon_wound(v_at),
      'scaling', jsonb_build_object(
        'rank', sc.realm_rank,
        'realmNameAr', sc.realm_name_ar,
        'realmGap', sc.realm_gap,
        'nextRealmGap', sc.next_realm_gap,
        'iwLevels', sc.iw_levels
      ),
      'pending', coalesce((
        SELECT jsonb_agg(jsonb_build_object('target', target, 'dueAt', due_at) ORDER BY due_at, target)
        FROM internal.inner_demon_pending
      ), '[]'),
      'habits', coalesce((
        SELECT jsonb_agg(internal.inner_demon_stats(h.id, NULL, v_at)->'stats' ORDER BY h.tracked_at, h.id)
        FROM internal.inner_demon_habits h
      ), '[]')
    )
    INTO result
    FROM internal.inner_demon_preferences
    CROSS JOIN internal.wave3_clock(v_at)
    WHERE id = 1;
  ELSE
    RAISE EXCEPTION 'UNKNOWN_OP';
  END IF;

  RETURN jsonb_build_object('status', 200, 'body', result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403, 'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status', 409, 'body', SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409, 'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404, 'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400, 'VALIDATION_ERROR');
END $$;

-- 12. Backup v2 Import Verifier: shares inner_demon_compute_payout for both legacy fixed & scaled bp/essence imports.
CREATE OR REPLACE FUNCTION internal.inner_demon_verify_import() RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM internal.inner_demon_check_carry();
  PERFORM internal.inner_demon_validate(config) FROM internal.inner_demon_rules;
  PERFORM internal.inner_demon_validate(candidate) FROM internal.inner_demon_pending WHERE target <> 'covenant';

  IF EXISTS(SELECT FROM internal.inner_demon_habits h WHERE NOT internal.inner_demon_text(title, 100)
    OR NOT EXISTS(SELECT FROM pg_timezone_names WHERE name = h.zone)
    OR EXISTS(SELECT FROM jsonb_array_elements(reasons) x WHERE jsonb_typeof(x) <> 'string' OR NOT internal.inner_demon_text(x#>>'{}', 200))
    OR NOT EXISTS(SELECT FROM internal.inner_demon_streaks WHERE habit_id = h.id AND streak_started_at = h.tracked_at)
    OR NOT EXISTS(SELECT FROM internal.inner_demon_rules WHERE habit_id = h.id AND starts_at = h.tracked_at)
    OR (SELECT count(DISTINCT config#>>'{savings,currency}') FROM internal.inner_demon_rules WHERE habit_id = h.id) > 1)
  OR EXISTS(SELECT FROM internal.inner_demon_rules r WHERE config->'milestones' IS DISTINCT FROM
    (SELECT coalesce(jsonb_agg(jsonb_build_object('day', day_no, 'tier', tier, 'reward', reward) ORDER BY day_no), '[]')
      FROM internal.inner_demon_milestones m WHERE m.habit_id = r.habit_id AND m.rev = r.rev))
  OR EXISTS(SELECT FROM internal.inner_demon_pending d WHERE CASE WHEN target = 'covenant'
    THEN candidate <> '{"covenant":false}' OR base_rev <> (SELECT covenant_revision FROM internal.inner_demon_preferences)
    ELSE NOT EXISTS(SELECT FROM internal.inner_demon_habits WHERE id::text = d.target AND revision = d.base_rev AND archived_at IS NULL) END)
  OR EXISTS(SELECT FROM (
    SELECT s.*, h.archived_at, h.tracked_at, lead(streak_started_at) OVER(PARTITION BY habit_id ORDER BY streak_started_at) nxt
    FROM internal.inner_demon_streaks s JOIN internal.inner_demon_habits h ON h.id = s.habit_id
  ) r WHERE streak_started_at < tracked_at OR ended_at IS DISTINCT FROM coalesce(nxt, archived_at)
    OR (nxt IS NOT NULL AND (end_kind <> 'relapse' OR NOT EXISTS(SELECT FROM internal.inner_demon_events
       WHERE streak_id = r.id AND kind = 'relapse' AND occurred_at = r.ended_at)))
    OR (nxt IS NULL AND end_kind = 'relapse'))
  THEN RAISE EXCEPTION 'INVALID_SCHEDULE'; END IF;

  IF EXISTS(SELECT FROM internal.inner_demon_events e
    JOIN internal.inner_demon_habits h ON h.id = e.habit_id
    LEFT JOIN internal.inner_demon_streaks s ON s.id = e.streak_id
    LEFT JOIN internal.inner_demon_events src ON src.id = e.wound_event_id
    LEFT JOIN public.ledger_entries l ON l.id = e.ledger_id
    JOIN internal.inner_demon_rules r ON r.habit_id = e.habit_id AND r.rev = e.rule_rev
    CROSS JOIN LATERAL internal.inner_demon_scaling_at(e.logged_at) sc
    CROSS JOIN LATERAL internal.inner_demon_compute_payout(
      r.config->'crisis', COALESCE(r.config->>'qi_unit', 'fixed'),
      COALESCE((r.config->>'essence_scaled')::boolean, false), 1, sc.realm_gap, sc.iw_levels
    ) cp
    WHERE e.occurred_at < s.streak_started_at OR e.occurred_at > s.ended_at
    OR (e.occurred_at = s.ended_at AND e.kind <> 'relapse' AND s.end_kind = 'relapse')
    OR (e.kind = 'relapse' AND e.occurred_at IS DISTINCT FROM s.ended_at)
    OR (e.streak_id IS NULL AND (h.archived_at IS NULL OR e.occurred_at < h.archived_at))
    OR (e.wound_event_id IS NOT NULL AND (e.habit_id <> src.habit_id OR e.occurred_at < src.occurred_at
      OR NOT EXISTS(SELECT FROM internal.inner_demon_wounds WHERE event_id = src.id)))
    OR (e.kind = 'redemption' AND l.id IS NOT NULL)
    OR (e.kind = 'salve' AND NOT EXISTS(SELECT FROM internal.shop_orders o WHERE o.ledger_id = e.ledger_id
      AND o.resolved->'resolved' @> '[{"kind":"heal_heart_strain"}]'))
    OR (e.kind IN ('relapse', 'near') AND (l.id IS NULL OR l.title <> CASE WHEN e.kind = 'relapse' THEN 'تصدّع ختم داخلي' ELSE 'إنذار انزلاق ختم' END))
    OR (e.kind IN ('resist', 'offline_resist') AND e.credited AND (e.heart_points <> (r.config->>'crisis_heart')::int
      OR internal.inner_demon_vector(cp.qi, cp.stones, cp.essence, cp.contribution) <> internal.inner_demon_vector(l.qi_delta, l.stone_delta, l.essence_delta, l.contribution_delta)
      OR (l.id IS NOT NULL AND l.title <> 'صدّ هجمة داخلية')))
    OR (l.id IS NOT NULL AND e.kind <> 'salve' AND (l.kind <> 'inner_balance' OR l.effective_date <> e.effective_date)))
  OR EXISTS(SELECT FROM internal.inner_demon_wounds w JOIN internal.inner_demon_events e ON e.id = w.event_id
    WHERE e.kind NOT IN ('relapse', 'near') OR e.occurred_at <> w.starts_at OR (e.kind = 'near' AND w.quest_until IS NOT NULL))
  OR EXISTS(SELECT FROM internal.inner_demon_crises c JOIN internal.inner_demon_events e ON e.id = c.event_id
    WHERE e.kind <> 'resist' OR e.habit_id <> c.habit_id OR e.occurred_at < c.due_at OR e.rule_rev <> c.rule_rev)
  OR EXISTS(SELECT FROM internal.inner_demon_offsets o JOIN internal.inner_demon_events e ON e.id = o.event_id
    WHERE e.kind <> 'relapse' OR e.payload->'carry' IS DISTINCT FROM internal.inner_demon_vector(o.initial_qi, 0, o.initial_essence, o.initial_contribution))
  OR EXISTS(SELECT FROM internal.inner_demon_events e LEFT JOIN internal.inner_demon_offsets o ON o.event_id = e.id
    JOIN public.ledger_entries l ON l.id = e.ledger_id
    WHERE e.kind IN ('near', 'relapse') AND (
      e.payload->'carry' IS DISTINCT FROM internal.inner_demon_vector(o.initial_qi, 0, o.initial_essence, o.initial_contribution)
      OR l.qi_delta IS DISTINCT FROM (e.payload#>>'{loss,qi}')::bigint + (e.payload#>>'{reversal,qi}')::bigint
      OR l.stone_delta IS DISTINCT FROM (e.payload#>>'{loss,stones}')::bigint + (e.payload#>>'{reversal,stones}')::bigint
      OR l.essence_delta IS DISTINCT FROM (e.payload#>>'{reversal,essence}')::bigint
      OR l.contribution_delta <> 0))
  THEN RAISE EXCEPTION 'INVALID_EVENT'; END IF;

  -- Recompute gross amounts via single shared helper using exact due_at scaling.
  IF EXISTS(
    SELECT FROM internal.inner_demon_buckets b
    JOIN internal.inner_demon_rules r ON r.habit_id = b.habit_id AND r.rev = b.rule_rev
    LEFT JOIN internal.inner_demon_milestones m ON m.habit_id = b.habit_id AND m.rev = b.rule_rev AND m.day_no = b.day_no
    CROSS JOIN LATERAL internal.inner_demon_scaling_at(b.due_at) sc
    CROSS JOIN LATERAL (
      SELECT
        CASE WHEN b.kind = 'daily' THEN r.config->'daily' ELSE m.reward END AS reward,
        CASE
          WHEN b.kind = 'daily' THEN internal.inner_demon_mult(b.day_no, (r.config->>'growth_rate')::numeric, (r.config->>'cap_mult')::numeric)
          WHEN b.record_bonus THEN 1 + (r.config->>'record_bp')::numeric / 10000
          ELSE 1
        END AS factor
    ) calc
    CROSS JOIN LATERAL internal.inner_demon_compute_payout(
      calc.reward, COALESCE(r.config->>'qi_unit', 'fixed'),
      COALESCE((r.config->>'essence_scaled')::boolean, false), calc.factor, sc.realm_gap, sc.iw_levels
    ) exp
    WHERE (b.kind = 'daily' AND b.record_bonus)
      OR (b.kind <> 'daily' AND b.kind IS DISTINCT FROM m.tier)
      OR (b.qi, b.stones, b.essence, b.contribution) IS DISTINCT FROM (exp.qi, exp.stones, exp.essence, exp.contribution)
      OR (b.kind <> 'daily' AND b.voided_at IS NULL AND b.record_bonus = EXISTS(
        SELECT FROM internal.inner_demon_buckets prior
        WHERE prior.habit_id = b.habit_id AND prior.day_no = b.day_no
          AND prior.record_bonus AND prior.kind <> 'daily' AND prior.voided_at IS NULL AND prior.due_at < b.due_at
      ))
  ) THEN RAISE EXCEPTION 'INVALID_REWARD'; END IF;

  IF EXISTS(SELECT FROM internal.inner_demon_buckets b JOIN internal.inner_demon_streaks s ON s.id = b.streak_id
    LEFT JOIN internal.inner_demon_bucket_settlements x ON x.bucket_id = b.id
    LEFT JOIN internal.inner_demon_events e ON e.id = x.reversed_by_event_id
    WHERE b.due_at <> s.streak_started_at + b.day_no * interval '24 hours'
      OR (b.voided_at IS NOT NULL) <> coalesce(b.due_at > s.ended_at, false)
      OR (e.id IS NOT NULL AND (e.kind <> 'relapse' OR e.streak_id <> s.id OR e.occurred_at >= b.due_at OR e.logged_at <> b.voided_at))
      OR b.rule_rev IS DISTINCT FROM (SELECT rev FROM internal.inner_demon_rules WHERE habit_id = b.habit_id AND starts_at <= b.due_at
        ORDER BY starts_at DESC LIMIT 1))
  OR EXISTS(SELECT FROM internal.inner_demon_buckets b JOIN internal.inner_demon_bucket_settlements x ON x.bucket_id = b.id
    JOIN public.ledger_entries l ON l.id = b.ledger_id GROUP BY l.id
    HAVING l.kind <> 'inner_balance' OR l.title <> 'ثبات ختم داخلي'
      OR (l.qi_delta, l.stone_delta, l.essence_delta, l.contribution_delta) IS DISTINCT FROM
      (sum(x.minted_qi), sum(x.minted_stones), sum(x.minted_essence), sum(x.minted_contribution)))
  THEN RAISE EXCEPTION 'INVALID_BUCKET'; END IF;
END $$;

-- 13. Lock down ACLs on all new/updated functions.
REVOKE ALL ON FUNCTION internal.inner_demon_scaling_at(timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_compute_payout(jsonb, text, boolean, numeric, bigint, int) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_reward_v2(jsonb, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_validate(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_looser(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_tighten(jsonb, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_accrue(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_penalty(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_crisis(jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_history(jsonb) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION internal.inner_demon_verify_import() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rpc_vault_read(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_vault_read(text, text, jsonb) TO service_role;

-- 14. Deterministic, idempotent 5-seal setup starting Sunday 2026-12-27 10:00 AM Africa/Cairo (08:00:00Z).
DO $$
DECLARE
  v_now timestamptz := clock_timestamp();
  v_start timestamptz := LEAST('2026-12-27T08:00:00Z'::timestamptz, v_now);
  v_heavy jsonb := '{
    "severity": "heavy",
    "qi_unit": "bp",
    "essence_scaled": true,
    "daily": {"qi": 50, "stones": 2, "essence": 2, "contribution": 0},
    "growth_rate": 1.028,
    "cap_mult": 5,
    "record_bp": 2500,
    "milestones": [
      {"day": 3, "tier": "minor", "reward": {"qi": 150, "stones": 4, "essence": 6, "contribution": 0}},
      {"day": 7, "tier": "major", "reward": {"qi": 400, "stones": 12, "essence": 20, "contribution": 20}},
      {"day": 10, "tier": "minor", "reward": {"qi": 250, "stones": 6, "essence": 10, "contribution": 0}},
      {"day": 14, "tier": "minor", "reward": {"qi": 350, "stones": 8, "essence": 14, "contribution": 0}},
      {"day": 21, "tier": "minor", "reward": {"qi": 450, "stones": 10, "essence": 18, "contribution": 0}},
      {"day": 30, "tier": "major", "reward": {"qi": 800, "stones": 25, "essence": 40, "contribution": 40}},
      {"day": 45, "tier": "minor", "reward": {"qi": 600, "stones": 15, "essence": 24, "contribution": 0}},
      {"day": 60, "tier": "major", "reward": {"qi": 1400, "stones": 45, "essence": 70, "contribution": 75}},
      {"day": 90, "tier": "major", "reward": {"qi": 2000, "stones": 60, "essence": 100, "contribution": 100}},
      {"day": 180, "tier": "major", "reward": {"qi": 3000, "stones": 100, "essence": 160, "contribution": 160}}
    ],
    "loss_qi": 3000,
    "loss_stones": 180,
    "wound_points": 25,
    "wound_hours": 48,
    "quest_minutes": 60,
    "quest_hours": 24,
    "near_default": 25,
    "near_wound": true,
    "timer_minutes": 10,
    "crisis_limit": 2,
    "crisis": {"qi": 600, "stones": 20, "essence": 30, "contribution": 0},
    "crisis_heart": 3,
    "savings": null
  }'::jsonb;
  v_medium jsonb := '{
    "severity": "medium",
    "qi_unit": "bp",
    "essence_scaled": true,
    "daily": {"qi": 30, "stones": 1, "essence": 1, "contribution": 0},
    "growth_rate": 1.028,
    "cap_mult": 5,
    "record_bp": 2500,
    "milestones": [
      {"day": 3, "tier": "minor", "reward": {"qi": 90, "stones": 2, "essence": 4, "contribution": 0}},
      {"day": 7, "tier": "major", "reward": {"qi": 240, "stones": 7, "essence": 12, "contribution": 12}},
      {"day": 10, "tier": "minor", "reward": {"qi": 150, "stones": 4, "essence": 6, "contribution": 0}},
      {"day": 14, "tier": "minor", "reward": {"qi": 210, "stones": 5, "essence": 8, "contribution": 0}},
      {"day": 21, "tier": "minor", "reward": {"qi": 270, "stones": 6, "essence": 11, "contribution": 0}},
      {"day": 30, "tier": "major", "reward": {"qi": 480, "stones": 15, "essence": 24, "contribution": 24}},
      {"day": 45, "tier": "minor", "reward": {"qi": 360, "stones": 9, "essence": 14, "contribution": 0}},
      {"day": 60, "tier": "major", "reward": {"qi": 840, "stones": 27, "essence": 42, "contribution": 45}},
      {"day": 90, "tier": "major", "reward": {"qi": 1200, "stones": 36, "essence": 60, "contribution": 60}},
      {"day": 180, "tier": "major", "reward": {"qi": 1800, "stones": 60, "essence": 96, "contribution": 96}}
    ],
    "loss_qi": 1800,
    "loss_stones": 110,
    "wound_points": 15,
    "wound_hours": 36,
    "quest_minutes": 45,
    "quest_hours": 24,
    "near_default": 25,
    "near_wound": false,
    "timer_minutes": 10,
    "crisis_limit": 2,
    "crisis": {"qi": 350, "stones": 12, "essence": 18, "contribution": 0},
    "crisis_heart": 2,
    "savings": null
  }'::jsonb;
  v_seal record;
  v_hid uuid;
  v_cfg jsonb;
  v_m jsonb;
  v_target_ids uuid[] := '{}';
  v_bucket_cnt int;
  v_rev_cnt int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.inner_demon_validate(v_heavy);
  PERFORM internal.inner_demon_validate(v_medium);

  FOR v_seal IN
    SELECT * FROM (VALUES
      ('one alpha', 'heavy'),
      ('6', 'heavy'),
      ('overthinking', 'heavy'),
      ('anime and manga', 'medium'),
      ('music', 'medium')
    ) AS t(title, tier)
  LOOP
    v_cfg := CASE WHEN v_seal.tier = 'heavy' THEN v_heavy ELSE v_medium END;

    SELECT id INTO v_hid
    FROM internal.inner_demon_habits
    WHERE title = v_seal.title AND archived_at IS NULL
    ORDER BY tracked_at ASC, id ASC
    LIMIT 1;

    IF v_hid IS NULL THEN
      INSERT INTO internal.inner_demon_habits(title, reasons, tracked_at, zone)
      VALUES (v_seal.title, '[]'::jsonb, v_start, 'Africa/Cairo')
      RETURNING id INTO v_hid;

      PERFORM internal.inner_demon_append(v_hid, v_start, v_cfg);
      INSERT INTO internal.inner_demon_streaks(habit_id, streak_started_at)
      VALUES (v_hid, v_start);
    ELSE
      SELECT count(*) INTO v_bucket_cnt FROM internal.inner_demon_buckets WHERE habit_id = v_hid;
      SELECT count(*) INTO v_rev_cnt FROM internal.inner_demon_rules WHERE habit_id = v_hid;
      IF v_bucket_cnt = 0 AND v_rev_cnt = 1 THEN
        UPDATE internal.inner_demon_habits
          SET tracked_at = v_start, zone = 'Africa/Cairo'
          WHERE id = v_hid;
        UPDATE internal.inner_demon_streaks
          SET streak_started_at = v_start
          WHERE habit_id = v_hid AND ended_at IS NULL;
        UPDATE internal.inner_demon_rules
          SET starts_at = v_start, config = v_cfg
          WHERE habit_id = v_hid AND rev = 1;
        FOR v_m IN SELECT value FROM jsonb_array_elements(v_cfg->'milestones') LOOP
          UPDATE internal.inner_demon_milestones
            SET tier = v_m->>'tier', reward = v_m->'reward'
            WHERE habit_id = v_hid AND rev = 1 AND day_no = (v_m->>'day')::int;
        END LOOP;
      END IF;
    END IF;

    v_target_ids := array_append(v_target_ids, v_hid);
    PERFORM internal.inner_demon_accrue(v_hid, v_now);
  END LOOP;

  -- Postcondition: all 5 target seals exist and full import verification passes cleanly.
  IF (SELECT count(DISTINCT id) FROM internal.inner_demon_habits WHERE id = ANY(v_target_ids) AND archived_at IS NULL) <> 5 THEN
    RAISE EXCEPTION 'SEED_POSTCONDITION_FAILED';
  END IF;
  PERFORM internal.inner_demon_verify_import();
END $$;
