-- Shop Inventory (المخزن), Live Active Buffs Projection, Archive/Restore Any Non-Pack Item,
-- and Backup v2 Parity (pre-0012 & post-0012 compatible).
DO $$ BEGIN PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write')); END $$;

-- 1. Schema extensions
ALTER TABLE internal.shop_orders
  ADD COLUMN IF NOT EXISTS delivery_mode text NOT NULL DEFAULT 'immediate'
    CHECK (delivery_mode IN ('immediate','inventory')),
  ADD COLUMN IF NOT EXISTS direct_qi_bp int NOT NULL DEFAULT 0
    CHECK (direct_qi_bp BETWEEN 0 AND 2500),
  ADD COLUMN IF NOT EXISTS direct_qi bigint NOT NULL DEFAULT 0
    CHECK (direct_qi >= 0);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'shop_orders_inventory_no_direct_qi'
      AND conrelid = 'internal.shop_orders'::regclass
  ) THEN
    ALTER TABLE internal.shop_orders
      ADD CONSTRAINT shop_orders_inventory_no_direct_qi
      CHECK (delivery_mode <> 'inventory' OR (direct_qi_bp = 0 AND direct_qi = 0));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS internal.shop_inventory (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL UNIQUE REFERENCES internal.shop_orders(id),
  item_id text NOT NULL,
  rev int NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  currency text NOT NULL CHECK (currency IN ('stones','sect_contribution','world_essence')),
  effect_spec jsonb NOT NULL CHECK (jsonb_typeof(effect_spec) = 'object'),
  acquired_at timestamptz NOT NULL,
  used_at timestamptz,
  used_week_start date,
  used_direct_qi_bp int NOT NULL DEFAULT 0 CHECK (used_direct_qi_bp BETWEEN 0 AND 2500),
  used_direct_qi bigint NOT NULL DEFAULT 0 CHECK (used_direct_qi >= 0),
  use_ledger_id bigint UNIQUE REFERENCES public.ledger_entries(id),
  FOREIGN KEY (item_id, rev) REFERENCES internal.shop_versions(item_id, rev),
  CHECK (used_at IS NULL OR used_at >= acquired_at),
  CHECK ((used_at IS NULL) = (used_week_start IS NULL)),
  CHECK (used_at IS NOT NULL OR (used_direct_qi_bp = 0 AND used_direct_qi = 0)),
  CHECK (use_ledger_id IS NULL OR used_at IS NOT NULL),
  CHECK (used_week_start IS NULL OR used_week_start = date_trunc('week', used_week_start::timestamp)::date)
);

CREATE INDEX IF NOT EXISTS shop_inventory_available
  ON internal.shop_inventory(item_id, acquired_at)
  WHERE used_at IS NULL;

CREATE INDEX IF NOT EXISTS shop_inventory_used_week
  ON internal.shop_inventory(used_week_start)
  INCLUDE (used_direct_qi_bp, used_direct_qi)
  WHERE used_week_start IS NOT NULL;

-- Idempotent backfill of direct_qi / direct_qi_bp for existing immediate shop orders
UPDATE internal.shop_orders o
SET direct_qi = GREATEST(0, l.qi_delta),
    direct_qi_bp = LEAST(2500, COALESCE((
      SELECT SUM(
        CASE
          WHEN eff->>'kind' = 'grant_qi_realm_gap_pct' THEN COALESCE((eff->>'bp')::int, 0)
          WHEN eff->>'kind' = 'grant_qi_fixed' THEN
            CASE
              WHEN NULLIF(o.resolved#>>'{_pins,thresholds,gap_qi}', '')::bigint > 0
                THEN ceil(10000.0 * COALESCE((eff->>'amount')::numeric, 0) / (o.resolved#>>'{_pins,thresholds,gap_qi}')::numeric)::int
              ELSE o.reserved_bp
            END
          ELSE 0
        END
      )
      FROM jsonb_array_elements(COALESCE(o.resolved->'resolved', '[]'::jsonb)) eff
    ), 0))
FROM public.ledger_entries l
WHERE o.ledger_id = l.id
  AND o.delivery_mode = 'immediate'
  AND l.qi_delta > 0
  AND o.direct_qi = 0;

-- 2. Storability & Shared Effect Evaluator
CREATE OR REPLACE FUNCTION internal.shop_is_storable(p_item_id text, p_effect_spec jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT p_item_id NOT IN ('pack_1','pack_5','pack_10')
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(COALESCE(p_effect_spec->'effects', '[]'::jsonb)) e
      WHERE e->>'kind' IN ('grant_chapter_credits','unlock_3d_aura','unlock_dao_title','grant_grace_day_pass')
    )
$$;

CREATE OR REPLACE FUNCTION internal.shop_eval_effects(
  p_item_id text,
  p_effect_spec jsonb,
  p_at timestamptz,
  p_clamp_for_use boolean DEFAULT false,
  p_check_direct_qi_week boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  a public.account_state;
  c record;
  cfg jsonb;
  g record;
  scale numeric;
  lv int;
  cap_bank int;
  e jsonb;
  k text;
  idx int := 0;
  amount bigint;
  b int;
  charges int;
  amounts bigint[] := '{}';
  qi_flags boolean[] := '{}';
  qi_direct_flags boolean[] := '{}';
  qi_charges int[] := '{}';
  qi_kinds text[] := '{}';
  qi_bps int[] := '{}';
  qi bigint := 0;
  es bigint := 0;
  con int := 0;
  credits int := 0;
  bp bigint := 0;
  rq bigint := 0;
  direct_bp bigint := 0;
  direct_qi bigint := 0;
  doses int := 0;
  held int := 0;
  owned boolean := false;
  occupied int;
  runtime_reasons text[] := '{}';
  structural_reasons text[] := '{}';
  sole_direct boolean := false;
  week_imm_direct_bp bigint := 0;
  week_imm_direct_qi bigint := 0;
  week_inv_direct_bp bigint := 0;
  week_inv_direct_qi bigint := 0;
  week_direct_bp bigint := 0;
  week_direct_qi bigint := 0;
  item_cap bigint;
  orig_rq bigint;
  scaled_amt bigint;
  i int;
BEGIN
  SELECT * INTO c FROM internal.wave3_clock(p_at);
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  scale := COALESCE((cfg#>>'{progression,realm_pacing_scale}')::numeric, 1);
  SELECT * INTO g FROM internal.wave3_gap(a.current_realm_rank, scale);
  SELECT COALESCE(SUM(LEAST(5, GREATEST(0, value::int))), 0) INTO lv
  FROM public.inner_world_state w, jsonb_each_text(w.landmarks_json)
  WHERE w.id = 1 AND key IN (
    'sanctuary_gardens','spirit_vein_nexus','astral_law_observatory',
    'soul_anchor_pavilion','cellular_star_net','law_equilibrium_dome'
  );

  FOR e IN SELECT value FROM jsonb_array_elements(COALESCE(p_effect_spec->'effects', '[]'::jsonb)) LOOP
    idx := idx + 1;
    k := e->>'kind';
    amount := COALESCE((e->>'amount')::int, (e->>'count')::int, (e->>'minutes')::int, (e->>'points')::int, (e->>'bp')::int, 0);
    charges := COALESCE((e->>'charges')::int, 1);
    b := 0;

    IF k IN ('grant_qi_fixed','grant_qi_realm_gap_pct','arm_bottleneck_discount','arm_session_qi_multiplier','arm_qadaa','arm_timed_qi_boost') THEN
      doses := doses + charges;
      IF g.gap_qi IS NULL THEN
        structural_reasons := array_append(structural_reasons, 'MAX_REALM_REACHED');
        amount := 0;
      ELSE
        IF k = 'grant_qi_fixed' THEN
          b := ceil(10000.0 * amount / g.gap_qi)::int;
        ELSE
          b := COALESCE(e->>'cap_bp', e->>'bp')::int;
          amount := GREATEST((e->>'floor')::int, round(g.gap_qi::numeric * b / 10000)::bigint);
        END IF;
        bp := bp + b * charges;
        rq := rq + amount * charges;
        IF amount = 0 THEN
          runtime_reasons := array_append(runtime_reasons, 'ZERO_BENEFIT');
        END IF;
        IF k IN ('grant_qi_fixed','grant_qi_realm_gap_pct') THEN
          qi := qi + amount;
          direct_bp := direct_bp + b;
          direct_qi := direct_qi + amount;
        END IF;
      END IF;
      qi_flags := array_append(qi_flags, true);
      qi_direct_flags := array_append(qi_direct_flags, k IN ('grant_qi_fixed','grant_qi_realm_gap_pct'));
      qi_charges := array_append(qi_charges, charges);
      qi_kinds := array_append(qi_kinds, k);
      qi_bps := array_append(qi_bps, CASE WHEN k = 'grant_qi_realm_gap_pct' THEN COALESCE((e->>'bp')::int, 0) ELSE b END);
    ELSE
      IF k = 'grant_world_essence_scaled' THEN
        amount := round((e->>'base')::numeric * (30 + lv) / 30)::bigint;
        es := es + amount;
      ELSIF k = 'grant_world_essence_fixed' THEN
        es := es + amount;
      ELSIF k = 'grant_sect_contribution' THEN
        con := con + amount::int;
      ELSIF k = 'grant_chapter_credits' THEN
        credits := credits + amount::int;
      ELSIF k = 'heal_heart_strain' AND internal.inner_demon_wound(p_at) <= 0 THEN
        runtime_reasons := array_append(runtime_reasons, 'NO_STRAIN');
      ELSIF k = 'grant_grace_day_pass' THEN
        cap_bank := COALESCE((cfg#>>'{tribulation,grace_pass_max_bank}')::int, 2);
        IF a.grace_passes_available + (a.grace_pass_last_refill_week IS DISTINCT FROM c.week_key)::int >= cap_bank THEN
          runtime_reasons := array_append(runtime_reasons, 'BANK_FULL');
        END IF;
      ELSIF k = 'grant_tribulation_leave' AND (
        EXISTS(SELECT FROM public.grace_day_activations WHERE eval_date = c.today)
        OR COALESCE(cfg#>'{tribulation,rest_days}', '[5]') @> jsonb_build_array(extract(dow FROM c.today))
      ) THEN
        runtime_reasons := array_append(runtime_reasons, 'EXEMPT_DAY');
      ELSIF k = 'boost_density_today' AND a.current_realm_rank < 7 THEN
        structural_reasons := array_append(structural_reasons, 'RANK_LOCKED');
      ELSIF k = 'accelerate_weekly' AND (
        SELECT COALESCE(SUM(active_seconds), 0)
        FROM public.seclusion_blocks
        WHERE is_active AND effective_date BETWEEN c.week_start AND c.today
      ) >= 36000 THEN
        runtime_reasons := array_append(runtime_reasons, 'ALREADY_MET');
      ELSIF k IN ('unlock_dao_title','unlock_3d_aura') THEN
        owned := owned OR EXISTS(
          SELECT FROM internal.shop_unlocks WHERE code = COALESCE(e->>'code', 'dao_title_seal')
        );
      END IF;
      qi_flags := array_append(qi_flags, false);
      qi_direct_flags := array_append(qi_direct_flags, false);
      qi_charges := array_append(qi_charges, 1);
      qi_kinds := array_append(qi_kinds, k);
      qi_bps := array_append(qi_bps, 0);
    END IF;

    IF e->>'window' = 'dawn' AND (p_at AT TIME ZONE c.zone)::time >= time '08:00' THEN
      runtime_reasons := array_append(runtime_reasons, 'WINDOW_CLOSED');
    END IF;

    SELECT COALESCE(SUM(COALESCE(h.remaining, 1)), 0) INTO occupied
    FROM internal.shop_effects h
    WHERE h.kind = k AND (
      (k = 'arm_emergency_relief' AND h.starts_at >= c.week_start::timestamp AT TIME ZONE c.zone)
      OR ((h.ends_at IS NULL OR h.ends_at > p_at) AND COALESCE(h.remaining, 1) > 0)
    );
    held := held + occupied;

    IF k = 'extend_micro_break_today' THEN
      IF amount <= GREATEST(
        (cfg#>>'{toggl,micro_break_grace_minutes}')::int,
        COALESCE((internal.shop_day_effects(c.today, c.today)->>c.today::text)::int, 0)
      ) THEN
        runtime_reasons := array_append(runtime_reasons, 'GRACE_NOT_INCREASED');
      END IF;
    ELSIF occupied > 0 OR (
      k = 'arm_emergency_relief' AND EXISTS(
        SELECT FROM internal.shop_effects WHERE kind = k AND starts_at >= c.week_start::timestamp AT TIME ZONE c.zone
      )
    ) THEN
      runtime_reasons := array_append(runtime_reasons, 'ALREADY_HELD');
    END IF;

    amounts := array_append(amounts, amount);
  END LOOP;

  IF p_check_direct_qi_week THEN
    SELECT COALESCE(SUM(o.direct_qi_bp), 0), COALESCE(SUM(o.direct_qi), 0)
    INTO week_imm_direct_bp, week_imm_direct_qi
    FROM internal.shop_orders o
    WHERE o.week_start = c.week_start AND o.delivery_mode = 'immediate';

    SELECT COALESCE(SUM(inv.used_direct_qi_bp), 0), COALESCE(SUM(inv.used_direct_qi), 0)
    INTO week_inv_direct_bp, week_inv_direct_qi
    FROM internal.shop_inventory inv
    WHERE inv.used_week_start = c.week_start;

    week_direct_bp := week_imm_direct_bp + week_inv_direct_bp;
    week_direct_qi := week_imm_direct_qi + week_inv_direct_qi;
  END IF;

  sole_direct := doses = 1 AND direct_bp = 2500 AND week_direct_bp = 0 AND week_direct_qi = 0
    AND g.gap_qi IS NOT NULL
    AND COALESCE(p_effect_spec->'effects', '[]'::jsonb) @> '[{"kind":"grant_qi_realm_gap_pct","bp":2500}]';

  -- Proportional item-wide cap ONLY during inventory activation/preview (never in shop_quote)
  IF p_clamp_for_use AND doses > 0 AND g.gap_qi IS NOT NULL AND rq > 0 THEN
    item_cap := CASE
      WHEN sole_direct THEN GREATEST(60::bigint, round(g.gap_qi::numeric / 4)::bigint)
      ELSE GREATEST(1::bigint, round(1250 * scale)::bigint)
    END;
    IF rq > item_cap THEN
      orig_rq := rq;
      qi := 0;
      direct_qi := 0;
      direct_bp := 0;
      rq := 0;
      FOR i IN 1..cardinality(amounts) LOOP
        IF qi_flags[i] THEN
          scaled_amt := GREATEST(1::bigint, floor(amounts[i]::numeric * item_cap / GREATEST(1::bigint, orig_rq))::bigint);
          -- Ensure remaining budget isn't exceeded by rounding/floor-1 across multiple effects
          scaled_amt := LEAST(scaled_amt, GREATEST(1::bigint, floor((item_cap - rq)::numeric / qi_charges[i])::bigint));
          amounts[i] := scaled_amt;
          rq := rq + scaled_amt * qi_charges[i];
          IF qi_direct_flags[i] THEN
            qi := qi + scaled_amt;
            direct_qi := direct_qi + scaled_amt;
            IF qi_kinds[i] = 'grant_qi_fixed' THEN
              direct_bp := direct_bp + ceil(10000.0 * scaled_amt / g.gap_qi)::int;
            ELSE
              direct_bp := direct_bp + LEAST(qi_bps[i], ceil(10000.0 * scaled_amt / g.gap_qi)::int);
            END IF;
          END IF;
        END IF;
      END LOOP;
    END IF;
  END IF;

  IF p_check_direct_qi_week AND direct_bp > 0 THEN
    IF direct_bp + week_direct_bp > 2500
       OR (direct_qi + week_direct_qi > round(1250 * scale)::bigint AND NOT sole_direct) THEN
      runtime_reasons := array_append(runtime_reasons, 'WEEKLY_QI_LIMIT');
    END IF;
  END IF;

  IF owned THEN
    runtime_reasons := array_append(runtime_reasons, 'ALREADY_OWNED');
  END IF;

  RETURN jsonb_build_object(
    'amounts', to_jsonb(amounts),
    'qi', qi,
    'es', es,
    'con', con,
    'credits', credits,
    'bp', bp,
    'rq', rq,
    'directBp', LEAST(2500, direct_bp),
    'directQi', direct_qi,
    'soleDirect', sole_direct,
    'doses', doses,
    'held', held,
    'owned', owned,
    'runtimeReasons', to_jsonb(runtime_reasons),
    'structuralReasons', to_jsonb(structural_reasons),
    'scale', scale,
    'thresholds', to_jsonb(g),
    'levels', lv,
    'rank', a.current_realm_rank
  );
END;
$$;

-- 3. Shared Active Effects Projection (single source of truth for wave3_public_state & shop_snapshot)
CREATE OR REPLACE FUNCTION internal.shop_active_effects(p_at timestamptz)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', e.id,
      'itemId', COALESCE(o.item_id, CASE e.kind
        WHEN 'arm_session_qi_multiplier' THEN 'meridian_elixir_v2'
        WHEN 'arm_timed_qi_boost' THEN 'deep_focus'
        WHEN 'arm_bottleneck_discount' THEN 'bottleneck_pill'
        WHEN 'arm_tribulation_ward' THEN 'inner_demon_ward'
        WHEN 'extend_micro_break_today' THEN 'extended_sandglass'
        WHEN 'grant_tribulation_leave' THEN 'seclusion_leave_talisman'
        WHEN 'grant_extra_daily_mission' THEN 'sect_bounty_scroll'
        WHEN 'boost_dao_heart_today' THEN 'heart_calming_incense'
        ELSE e.kind
      END),
      'title', COALESCE(o.resolved#>>'{version,title}', CASE e.kind
        WHEN 'arm_session_qi_multiplier' THEN 'إكسير صفاء المسارات'
        WHEN 'arm_timed_qi_boost' THEN 'كبسولة التركيز العميق'
        WHEN 'arm_bottleneck_discount' THEN 'حبة كسر عنق الزجاجة'
        WHEN 'arm_tribulation_ward' THEN 'درع الثبات'
        WHEN 'extend_micro_break_today' THEN 'ساعة الرمل الممدودة'
        WHEN 'grant_tribulation_leave' THEN 'تعويذة الإجازة المشروعة'
        WHEN 'grant_extra_daily_mission' THEN 'لفيفة المهمة الإضافية'
        WHEN 'boost_dao_heart_today' THEN 'بخور صفاء القلب'
        ELSE e.kind
      END),
      'kind', e.kind,
      'remaining', e.remaining,
      'originalCharges', e.original_charges,
      'startsAt', e.starts_at,
      'endsAt', e.ends_at,
      'localDay', e.local_day,
      'spec', e.spec,
      'remainingQi', CASE WHEN e.kind = 'arm_timed_qi_boost' THEN internal.shop_timed_left(e) ELSE NULL END
    ) ORDER BY e.starts_at ASC, e.id ASC
  ), '[]'::jsonb)
  FROM internal.shop_effects e
  LEFT JOIN internal.shop_orders o ON o.id = e.order_id
  WHERE COALESCE(e.remaining, 1) > 0
    AND (e.ends_at IS NULL OR e.ends_at > p_at)
$$;

-- 4. Shared Effect Applier (with strict positive cap assertion; legacy shop_apply kept as delegating wrapper, zero DROP)
CREATE OR REPLACE FUNCTION internal.shop_apply_effects(
  p_order_id uuid,
  p_ledger_id bigint,
  p_currency text,
  p_effects jsonb,
  p_amounts jsonb,
  p_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  c record;
  e jsonb;
  k text;
  n int := 0;
  ch int;
  deadline timestamptz;
  begin_at timestamptz;
  day1 date;
  bank int;
  v_cap bigint;
BEGIN
  SELECT * INTO c FROM internal.wave3_clock(p_at);
  FOR e IN SELECT value FROM jsonb_array_elements(COALESCE(p_effects, '[]'::jsonb)) LOOP
    k := e->>'kind';
    deadline := NULL;
    day1 := NULL;
    begin_at := p_at;
    ch := COALESCE((e->>'charges')::int, 1);

    IF k = 'grant_grace_day_pass' THEN
      SELECT COALESCE((config_json#>>'{tribulation,grace_pass_max_bank}')::int, 2)
      INTO bank FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
      PERFORM internal.ensure_weekly_grace_refill(c.week_key, bank);
      UPDATE public.account_state
      SET grace_passes_available = grace_passes_available + 1
      WHERE id = 1 AND grace_passes_available < bank;
      IF NOT FOUND THEN RAISE EXCEPTION 'FULL_BANK'; END IF;
    ELSIF k = 'heal_heart_strain' THEN
      IF internal.inner_demon_heal((e->>'points')::numeric, p_at, p_ledger_id) <= 0 THEN
        RAISE EXCEPTION 'NO_STRAIN';
      END IF;
    ELSIF k IN ('unlock_dao_title','unlock_3d_aura') THEN
      INSERT INTO internal.shop_unlocks(kind, code, order_id, acquired_at)
      VALUES (
        CASE WHEN k = 'unlock_dao_title' THEN 'title' ELSE 'aura' END,
        COALESCE(e->>'code', 'dao_title_seal'),
        p_order_id,
        p_at
      );
    ELSIF k NOT IN (
      'grant_qi_fixed','grant_qi_realm_gap_pct','grant_world_essence_fixed',
      'grant_world_essence_scaled','grant_chapter_credits','grant_sect_contribution'
    ) THEN
      IF k IN ('arm_session_qi_multiplier','arm_timed_qi_boost','arm_bottleneck_discount','arm_qadaa') THEN
        v_cap := NULLIF(p_amounts->>n, '')::bigint;
        IF v_cap IS NULL OR v_cap <= 0 THEN
          RAISE EXCEPTION 'INVALID_CAP';
        END IF;
      ELSE
        v_cap := NULLIF(p_amounts->>n, '')::bigint;
      END IF;

      IF k IN ('boost_dao_heart_today','grant_tribulation_leave','extend_micro_break_today','grant_extra_daily_mission','boost_density_today') THEN
        day1 := c.today;
        deadline := (c.today + 1)::timestamp AT TIME ZONE c.zone;
      ELSIF e->>'window' = 'dawn' THEN
        begin_at := GREATEST(p_at, (c.today + time '04:00') AT TIME ZONE c.zone);
        deadline := (c.today + time '08:00') AT TIME ZONE c.zone;
      ELSIF k = 'accelerate_weekly' THEN
        deadline := (c.week_start + 7)::timestamp AT TIME ZONE c.zone;
      ELSIF k = 'arm_timed_qi_boost' THEN
        deadline := p_at + make_interval(hours => (e->>'hours')::int);
        ch := NULL;
      ELSIF k = 'arm_qadaa' THEN
        deadline := p_at + interval '24 hours';
      END IF;

      IF k = 'boost_dao_heart_today' AND (e->>'clear')::boolean THEN
        UPDATE public.account_state
        SET dao_heart_tribulation_debuff = 0
        WHERE id = 1 AND dao_heart_tribulation_date = c.today;
      END IF;

      INSERT INTO internal.shop_effects(
        order_id, ordinal, kind, spec, starts_at, ends_at, local_day, remaining, original_charges
      )
      VALUES (
        p_order_id,
        n,
        k,
        e || jsonb_build_object(
          'cap', COALESCE(v_cap, 0),
          'currency', p_currency,
          'deadline', deadline,
          'match_by', 'start_at'
        ),
        begin_at,
        deadline,
        day1,
        ch,
        ch
      );
    END IF;
    n := n + 1;
  END LOOP;
END;
$$;

-- Delegate legacy internal.shop_apply to strict internal.shop_apply_effects (zero DROP FUNCTION)
CREATE OR REPLACE FUNCTION internal.shop_apply(p_order_id uuid, p_resolved jsonb, p_at timestamptz)
RETURNS void
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  ord internal.shop_orders;
BEGIN
  SELECT * INTO STRICT ord FROM internal.shop_orders WHERE id = p_order_id AND resolved = p_resolved;
  PERFORM internal.shop_validate(ord.item_id, p_resolved->'version');
  PERFORM internal.shop_apply_effects(
    p_order_id, ord.ledger_id, ord.currency, p_resolved->'resolved', p_resolved->'amounts', p_at
  );
END;
$$;

-- 5. Update inner_demon_heal to accept inventory activation strictly by delivery_mode
CREATE OR REPLACE FUNCTION internal.inner_demon_heal(p_points numeric, p_at timestamptz, p_ledger_id bigint)
RETURNS int
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  wid uuid;
  n int := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM internal.shop_orders o
    CROSS JOIN LATERAL jsonb_array_elements(o.resolved->'resolved') x
    WHERE o.ledger_id = p_ledger_id
      AND (
        (o.delivery_mode = 'immediate' AND o.purchased_at = p_at)
        OR (o.delivery_mode = 'inventory' AND EXISTS (
          SELECT 1 FROM internal.shop_inventory inv
          WHERE inv.order_id = o.id AND inv.used_at = p_at
        ))
      )
      AND x->>'kind' = 'heal_heart_strain'
      AND (x->>'points')::numeric = p_points
  ) THEN
    RAISE EXCEPTION 'INVALID_SALVE';
  END IF;

  FOR wid IN
    UPDATE internal.inner_demon_wounds w
    SET remaining = GREATEST(0, remaining - p_points),
        healed_at = CASE WHEN remaining <= p_points THEN p_at END
    WHERE starts_at <= p_at AND expires_at > p_at AND remaining > 0
      AND NOT EXISTS (
        SELECT 1 FROM internal.inner_demon_events e
        WHERE e.kind = 'salve' AND e.ledger_id = p_ledger_id AND e.wound_event_id = w.event_id
      )
    RETURNING event_id
  LOOP
    PERFORM internal.inner_demon_healing_event(wid, p_at, 'salve', p_ledger_id);
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

-- 6. Updated shop_quote with partitioned storeReasons + cross-week direct-Qi symmetry
CREATE OR REPLACE FUNCTION internal.shop_quote(p_item_id text, p_at timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  a public.account_state;
  i internal.shop_items;
  v internal.shop_versions;
  c record;
  cfg jsonb;
  sv int;
  eval jsonb;
  scale numeric;
  gap_qi bigint;
  price1 int;
  n_day int;
  n_week int;
  last_at timestamptz;
  next_at timestamptz;
  purchase_reasons text[] := '{}';
  runtime_reasons text[] := '{}';
  structural_reasons text[] := '{}';
  immediate_reasons text[] := '{}';
  store_reasons text[] := '{}';
  storable boolean;
  inv_item_count int := 0;
  inv_total_count int := 0;
  bp bigint;
  rq bigint;
  direct_bp bigint;
  direct_qi bigint;
  doses int;
  used_bp bigint;
  used_qi bigint;
  cross_direct_bp bigint := 0;
  cross_direct_qi bigint := 0;
  sole boolean := false;
  gate text := internal.shop_gate_key(p_item_id);
  purchase_delta jsonb;
  immediate_delta jsonb;
  result jsonb;
BEGIN
  SELECT * INTO i FROM internal.shop_items WHERE item_id = p_item_id AND archived_at IS NULL;
  IF NOT FOUND THEN RETURN NULL; END IF;
  SELECT * INTO STRICT v FROM internal.shop_versions WHERE item_id = p_item_id AND rev = i.current_rev;
  SELECT * INTO c FROM internal.wave3_clock(p_at);
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  SELECT config_json, version_num INTO cfg, sv FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  price1 := COALESCE(v.price, (cfg#>>ARRAY['novel_gate', gate])::int);

  SELECT count(*) FILTER(WHERE d = c.today), count(*) FILTER(WHERE d BETWEEN c.week_start AND c.week_start + 6), max(t)
  INTO n_day, n_week, last_at
  FROM (
    SELECT effective_date d, purchased_at t FROM internal.shop_orders WHERE item_id = p_item_id
    UNION ALL
    SELECT effective_date, purchased_at FROM public.pavilion_purchases p
    WHERE p.item_id = CASE WHEN p_item_id = 'meridian_elixir_v2' THEN 'meridian_elixir' ELSE p_item_id END
      AND NOT EXISTS(SELECT FROM internal.shop_orders o WHERE o.ledger_id = p.ledger_id)
    UNION ALL
    SELECT effective_date, created_at FROM public.ledger_entries l
    WHERE (
      (kind = 'buy_bundle' AND metadata_json->>'bundle_id' = p_item_id)
      OR (kind = 'redeem_custom' AND i.legacy_custom_id IS NOT NULL AND (
        metadata_json->>'custom_reward_id' = i.legacy_custom_id::text OR external_id = i.legacy_custom_id::text
      ))
    ) AND NOT EXISTS(SELECT FROM internal.shop_orders o WHERE o.ledger_id = l.id)
  ) history;

  last_at := GREATEST(last_at, (SELECT last_redeemed_at FROM public.custom_rewards WHERE id = i.legacy_custom_id));
  next_at := last_at + make_interval(mins => v.cooldown_minutes);
  IF next_at > p_at THEN purchase_reasons := array_append(purchase_reasons, 'COOLDOWN'); ELSE next_at := NULL; END IF;
  IF n_day >= v.daily_limit OR n_week >= v.weekly_limit THEN purchase_reasons := array_append(purchase_reasons, 'LIMIT_REACHED'); END IF;
  IF NOT v.enabled OR (gate IS NULL AND i.category <> 6 AND NOT COALESCE((cfg#>>'{pavilion,enabled}')::boolean, true)) THEN
    purchase_reasons := array_append(purchase_reasons, 'DISABLED');
  END IF;
  IF a.sect_contribution < v.min_contribution THEN
    purchase_reasons := array_append(purchase_reasons, 'CONTRIBUTION_REQUIRED');
  END IF;
  IF v.currency = 'stones' AND a.stone_balance < 0 THEN
    purchase_reasons := array_append(purchase_reasons, 'RECONCILIATION_DEBT');
  ELSIF price1 IS NULL OR price1 > (
    CASE v.currency
      WHEN 'stones' THEN a.stone_balance
      WHEN 'sect_contribution' THEN a.sect_contribution - a.sect_committed
      ELSE a.world_essence
    END
  ) THEN
    purchase_reasons := array_append(purchase_reasons, 'INSUFFICIENT_FUNDS');
  END IF;

  eval := internal.shop_eval_effects(p_item_id, v.effect_spec, p_at, false, false);
  scale := (eval->>'scale')::numeric;
  gap_qi := NULLIF(eval#>>'{thresholds,gap_qi}', '')::bigint;
  bp := (eval->>'bp')::bigint;
  rq := (eval->>'rq')::bigint;
  direct_bp := (eval->>'directBp')::bigint;
  direct_qi := (eval->>'directQi')::bigint;
  doses := (eval->>'doses')::int;

  SELECT ARRAY(SELECT jsonb_array_elements_text(eval->'structuralReasons')) INTO structural_reasons;
  SELECT ARRAY(SELECT jsonb_array_elements_text(eval->'runtimeReasons')) INTO runtime_reasons;

  SELECT COALESCE(SUM(reserved_bp), 0), COALESCE(SUM(reserved_qi), 0)
  INTO used_bp, used_qi
  FROM internal.shop_orders
  WHERE week_start = c.week_start;

  SELECT COALESCE(SUM(inv.used_direct_qi_bp), 0), COALESCE(SUM(inv.used_direct_qi), 0)
  INTO cross_direct_bp, cross_direct_qi
  FROM internal.shop_inventory inv
  JOIN internal.shop_orders o ON o.id = inv.order_id
  WHERE inv.used_week_start = c.week_start AND o.week_start <> c.week_start;

  sole := doses = 1 AND bp = 2500 AND used_bp = 0 AND used_qi = 0 AND gap_qi IS NOT NULL
    AND rq > round(1250 * scale)
    AND rq <= GREATEST(60, round(gap_qi::numeric / 4))
    AND v.effect_spec->'effects' @> '[{"kind":"grant_qi_realm_gap_pct","bp":2500}]';

  -- Purchase-time reasons shared by store & immediate
  purchase_reasons := purchase_reasons || structural_reasons;
  IF doses > 0 AND (bp + used_bp > 2500 OR (rq + used_qi > round(1250 * scale) AND NOT sole)) THEN
    purchase_reasons := array_append(purchase_reasons, 'WEEKLY_QI_LIMIT');
  END IF;

  -- Immediate purchase reasons (includes runtime gates + cross-week direct-Qi symmetry)
  immediate_reasons := purchase_reasons || runtime_reasons;
  IF direct_bp > 0 AND NOT ('WEEKLY_QI_LIMIT' = ANY(immediate_reasons)) THEN
    IF direct_bp + used_bp + cross_direct_bp > 2500
       OR (direct_qi + used_qi + cross_direct_qi > round(1250 * scale)
           AND NOT (sole AND cross_direct_bp = 0 AND cross_direct_qi = 0)) THEN
      immediate_reasons := array_append(immediate_reasons, 'WEEKLY_QI_LIMIT');
    END IF;
  END IF;

  -- Inventory storage eligibility (strictly excludes runtime gates like ALREADY_HELD/WINDOW_CLOSED/NO_STRAIN/EXEMPT_DAY)
  storable := internal.shop_is_storable(p_item_id, v.effect_spec);
  SELECT COUNT(*) FILTER (WHERE item_id = p_item_id), COUNT(*)
  INTO inv_item_count, inv_total_count
  FROM internal.shop_inventory
  WHERE used_at IS NULL;

  store_reasons := purchase_reasons;
  IF NOT storable THEN
    store_reasons := array_append(store_reasons, 'NOT_STORABLE');
  ELSE
    IF inv_item_count >= 10 THEN
      store_reasons := array_append(store_reasons, 'INVENTORY_STACK_FULL');
    END IF;
    IF inv_total_count >= 100 THEN
      store_reasons := array_append(store_reasons, 'INVENTORY_FULL');
    END IF;
  END IF;

  purchase_delta := jsonb_build_object(
    'qi', 0,
    'stones', CASE WHEN v.currency = 'stones' THEN -price1 ELSE 0 END,
    'credits', 0,
    'essence', CASE WHEN v.currency = 'world_essence' THEN -price1 ELSE 0 END,
    'contribution', 0,
    'committed', CASE WHEN v.currency = 'sect_contribution' THEN price1 ELSE 0 END
  );

  immediate_delta := jsonb_build_object(
    'qi', (eval->>'qi')::bigint,
    'stones', CASE WHEN v.currency = 'stones' THEN -price1 ELSE 0 END,
    'credits', (eval->>'credits')::int,
    'essence', CASE WHEN v.currency = 'world_essence' THEN -price1 ELSE (eval->>'es')::bigint END,
    'contribution', (eval->>'con')::int,
    'committed', CASE WHEN v.currency = 'sect_contribution' THEN price1 ELSE 0 END
  );

  result := jsonb_build_object(
    'itemId', p_item_id,
    'rev', v.rev,
    'category', i.category,
    'version', internal.shop_version(p_item_id),
    'price', price1,
    'settingsVersion', sv,
    'resolved', v.effect_spec->'effects',
    'amounts', eval->'amounts',
    'reservedBp', bp,
    'reservedQi', rq,
    'directBp', direct_bp,
    'directQi', direct_qi,
    'soleDose', sole,
    'purchasedToday', n_day,
    'purchasedWeek', n_week,
    'eligible', cardinality(immediate_reasons) = 0,
    'reasons', immediate_reasons,
    'storable', storable,
    'storeEligible', cardinality(store_reasons) = 0,
    'storeReasons', store_reasons,
    'inventoryCount', inv_item_count,
    'nextAt', next_at,
    'held', (eval->>'held')::int,
    'owned', (eval->>'owned')::boolean,
    'delta', immediate_delta,
    'purchaseDelta', purchase_delta
  );

  RETURN result || jsonb_build_object(
    'fingerprint', internal.wave3_digest(jsonb_build_array(
      result, sv, c.today, c.zone, a.current_realm_rank,
      eval#>>'{thresholds,floor_qi}', eval#>>'{thresholds,next_qi}',
      eval->'levels', a.shop_revision, a.effects_revision,
      used_bp, used_qi, cross_direct_bp, cross_direct_qi, inv_item_count, inv_total_count
    )),
    '_pins', jsonb_build_object(
      'day', c.today, 'week', c.week_start, 'zone', c.zone,
      'rank', a.current_realm_rank, 'thresholds', eval->'thresholds',
      'levels', eval->'levels', 'scale', scale
    )
  );
END;
$$;

-- 7. shop_settle_v2 + rpc_shop_buy_v2 (zero overloads, zero DROP FUNCTION, explicit p_mode validation)
CREATE OR REPLACE FUNCTION internal.shop_settle_v2(
  p_item_id text,
  p_rev int,
  p_quote text,
  p_at timestamptz,
  p_mode text DEFAULT 'use'
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  q jsonb;
  d jsonb;
  c record;
  lid bigint;
  oid uuid;
  inv_id uuid := NULL;
  a public.account_state;
  cur text;
  k text;
  failure text;
  order_resolved jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  IF p_mode IS DISTINCT FROM 'use' AND p_mode IS DISTINCT FROM 'store' THEN
    RETURN internal.wave3_error(400, 'INVALID_MODE');
  END IF;

  SELECT * INTO c FROM internal.wave3_clock(p_at);
  q := internal.shop_quote(p_item_id, p_at);
  IF q IS NULL THEN RETURN internal.wave3_error(409, 'REFRESH_REQUIRED'); END IF;
  IF p_rev IS DISTINCT FROM (q->>'rev')::int OR p_quote IS DISTINCT FROM q->>'fingerprint' THEN
    RETURN internal.wave3_error(409, 'STALE_QUOTE');
  END IF;

  IF p_mode = 'store' THEN
    IF NOT COALESCE((q->>'storeEligible')::boolean, false) THEN
      failure := q#>>'{storeReasons,0}';
      RETURN internal.wave3_error(CASE WHEN failure IN ('RECONCILIATION_DEBT','INSUFFICIENT_FUNDS') THEN 402 ELSE 409 END, COALESCE(failure, 'NOT_STORABLE'));
    END IF;
    d := q->'purchaseDelta';
    order_resolved := jsonb_set(q, '{delta}', d);
  ELSE
    IF NOT COALESCE((q->>'eligible')::boolean, false) THEN
      failure := q#>>'{reasons,0}';
      RETURN internal.wave3_error(CASE WHEN failure IN ('RECONCILIATION_DEBT','INSUFFICIENT_FUNDS') THEN 402 ELSE 409 END, COALESCE(failure, 'SETTLEMENT_CONFLICT'));
    END IF;
    d := q->'delta';
    order_resolved := q;
  END IF;

  cur := q#>>'{version,currency}';
  k := CASE
    WHEN cur <> 'stones' THEN 'shop_exchange'
    WHEN internal.shop_gate_key(p_item_id) IS NOT NULL THEN 'buy_bundle'
    WHEN q->>'category' = '6' THEN 'redeem_custom'
    ELSE 'buy_pavilion_item'
  END;

  BEGIN
    INSERT INTO public.ledger_entries(
      source, external_id, kind, qi_delta, stone_delta, credit_delta,
      essence_delta, contribution_delta, committed_delta, effective_date, title, metadata_json, created_at
    )
    VALUES (
      'shop', p_item_id, k,
      (d->>'qi')::bigint, (d->>'stones')::int, (d->>'credits')::int,
      (d->>'essence')::int, (d->>'contribution')::int, (d->>'committed')::int,
      c.today, q#>>'{version,title}',
      jsonb_build_object(
        'item_id', p_item_id, 'rev', q->'rev', 'price', q->'price', 'currency', cur,
        'delivery_mode', CASE WHEN p_mode = 'store' THEN 'inventory' ELSE 'immediate' END
      ),
      p_at
    )
    RETURNING id INTO lid;

    INSERT INTO internal.shop_orders(
      item_id, rev, currency, paid, effective_date, week_start,
      reserved_bp, reserved_qi, direct_qi_bp, direct_qi, delivery_mode,
      purchased_at, ledger_id, resolved
    )
    VALUES (
      p_item_id, p_rev, cur, (q->>'price')::int, c.today, c.week_start,
      (q->>'reservedBp')::int, (q->>'reservedQi')::bigint,
      CASE WHEN p_mode = 'store' THEN 0 ELSE (q->>'directBp')::int END,
      CASE WHEN p_mode = 'store' THEN 0 ELSE (q->>'directQi')::bigint END,
      CASE WHEN p_mode = 'store' THEN 'inventory' ELSE 'immediate' END,
      p_at, lid, order_resolved
    )
    RETURNING id INTO oid;

    IF p_mode = 'store' THEN
      INSERT INTO internal.shop_inventory(
        order_id, item_id, rev, title, currency, effect_spec, acquired_at
      )
      VALUES (
        oid, p_item_id, p_rev, q#>>'{version,title}', cur, q#>'{version,effect_spec}', p_at
      )
      RETURNING id INTO inv_id;

      UPDATE public.account_state
      SET shop_revision = shop_revision + 1
      WHERE id = 1
      RETURNING * INTO a;
    ELSE
      PERFORM internal.shop_apply_effects(oid, lid, cur, q->'resolved', q->'amounts', p_at);
      UPDATE public.account_state
      SET effects_revision = effects_revision + 1
      WHERE id = 1
      RETURNING * INTO a;
    END IF;

    RETURN jsonb_build_object(
      'status', 200,
      'body', jsonb_build_object(
        'orderId', oid,
        'ledgerId', lid::text,
        'itemId', p_item_id,
        'deliveryMode', CASE WHEN p_mode = 'store' THEN 'inventory' ELSE 'immediate' END,
        'inventoryId', inv_id,
        'delta', d,
        'stoneBalance', a.stone_balance,
        'creditBalance', a.credit_balance,
        'worldEssence', a.world_essence,
        'sectContribution', a.sect_contribution,
        'availableContribution', a.sect_contribution - a.sect_committed,
        'cumulativeQi', a.cumulative_qi
      )
    );
  EXCEPTION WHEN unique_violation OR check_violation OR raise_exception THEN
    RETURN internal.wave3_error(409, 'SETTLEMENT_CONFLICT');
  END;
END;
$$;

CREATE OR REPLACE FUNCTION internal.shop_settle(
  p_item_id text,
  p_rev int,
  p_quote text,
  p_at timestamptz
)
RETURNS jsonb
LANGUAGE sql
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT internal.shop_settle_v2(p_item_id, p_rev, p_quote, p_at, 'use')
$$;

CREATE OR REPLACE FUNCTION public.rpc_shop_buy_v2(
  p_item_id text,
  p_expected_rev int,
  p_quote text,
  p_mode text,
  p_idem_key text,
  p_params_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz;
  ret jsonb;
  prev record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key, '/api/shop/buy', p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status', prev.status_code, 'body', prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);
  ret := internal.shop_settle_v2(p_item_id, p_expected_rev, p_quote, v_at, p_mode);
  IF ret->>'status' = '200' THEN
    PERFORM internal.store_idempotency(p_idem_key, '/api/shop/buy', p_params_hash, 200, ret->'body');
  END IF;
  RETURN ret;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_shop_buy(
  p_item_id text,
  p_expected_rev int,
  p_quote text,
  p_idem_key text,
  p_params_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  RETURN public.rpc_shop_buy_v2(p_item_id, p_expected_rev, p_quote, 'use', p_idem_key, p_params_hash);
END;
$$;

-- 8. rpc_shop_use (Activate / consume stored inventory item atomically)
CREATE OR REPLACE FUNCTION public.rpc_shop_use(
  p_inventory_id uuid,
  p_idem_key text,
  p_params_hash text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz;
  prev record;
  c record;
  inv internal.shop_inventory;
  ord internal.shop_orders;
  eval jsonb;
  blockers text[];
  v_qi bigint;
  v_es bigint;
  v_con int;
  v_direct_bp int;
  v_direct_qi bigint;
  v_use_lid bigint := NULL;
  a public.account_state;
  v_delta jsonb;
  ret jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key, '/api/shop/use', p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status', prev.status_code, 'body', prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO inv FROM internal.shop_inventory WHERE id = p_inventory_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN internal.wave3_error(409, 'INVENTORY_NOT_FOUND');
  END IF;
  IF inv.used_at IS NOT NULL THEN
    RETURN internal.wave3_error(409, 'ALREADY_USED');
  END IF;

  SELECT * INTO STRICT ord FROM internal.shop_orders WHERE id = inv.order_id;
  SELECT * INTO c FROM internal.wave3_clock(v_at);

  eval := internal.shop_eval_effects(inv.item_id, inv.effect_spec, v_at, true, true);
  SELECT ARRAY(
    SELECT jsonb_array_elements_text(eval->'structuralReasons')
    UNION ALL
    SELECT jsonb_array_elements_text(eval->'runtimeReasons')
  ) INTO blockers;

  IF cardinality(blockers) > 0 THEN
    RETURN internal.wave3_error(409, blockers[1]);
  END IF;

  v_qi := (eval->>'qi')::bigint;
  v_es := (eval->>'es')::bigint;
  v_con := (eval->>'con')::int;
  v_direct_bp := CASE WHEN v_qi > 0 THEN (eval->>'directBp')::int ELSE 0 END;
  v_direct_qi := CASE WHEN v_qi > 0 THEN v_qi ELSE 0 END;

  v_delta := jsonb_build_object(
    'qi', v_qi,
    'stones', 0,
    'credits', 0,
    'essence', v_es,
    'contribution', v_con,
    'committed', 0
  );

  BEGIN
    IF v_qi > 0 OR v_es > 0 OR v_con > 0 THEN
      INSERT INTO public.ledger_entries(
        source, external_id, kind, qi_delta, stone_delta, credit_delta,
        essence_delta, contribution_delta, committed_delta, effective_date, title, metadata_json, created_at
      )
      VALUES (
        'shop', inv.item_id, 'shop_exchange',
        v_qi, 0, 0, v_es, v_con, 0,
        c.today, 'استخدام من المخزن: ' || inv.title,
        jsonb_build_object('inventory_use', true, 'inventory_id', inv.id, 'order_id', inv.order_id, 'item_id', inv.item_id, 'rev', inv.rev),
        v_at
      )
      RETURNING id INTO v_use_lid;
    END IF;

    UPDATE internal.shop_inventory
    SET used_at = v_at,
        used_week_start = c.week_start,
        used_direct_qi_bp = v_direct_bp,
        used_direct_qi = v_direct_qi,
        use_ledger_id = v_use_lid
    WHERE id = p_inventory_id AND used_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'ALREADY_USED';
    END IF;

    -- Pass originating order ledger_id so heal_heart_strain verifies cleanly!
    PERFORM internal.shop_apply_effects(
      inv.order_id, ord.ledger_id, inv.currency,
      inv.effect_spec->'effects', eval->'amounts', v_at
    );

    UPDATE public.account_state
    SET effects_revision = effects_revision + 1,
        shop_revision = shop_revision + 1
    WHERE id = 1
    RETURNING * INTO a;

    ret := jsonb_build_object(
      'status', 200,
      'body', jsonb_build_object(
        'inventoryId', inv.id,
        'orderId', inv.order_id,
        'ledgerId', CASE WHEN v_use_lid IS NOT NULL THEN v_use_lid::text ELSE NULL END,
        'itemId', inv.item_id,
        'title', inv.title,
        'delta', v_delta,
        'stoneBalance', a.stone_balance,
        'creditBalance', a.credit_balance,
        'worldEssence', a.world_essence,
        'sectContribution', a.sect_contribution,
        'availableContribution', a.sect_contribution - a.sect_committed,
        'cumulativeQi', a.cumulative_qi
      )
    );
  EXCEPTION WHEN unique_violation OR check_violation OR raise_exception THEN
    RETURN internal.wave3_error(409, 'SETTLEMENT_CONFLICT');
  END;

  PERFORM internal.store_idempotency(p_idem_key, '/api/shop/use', p_params_hash, 200, ret->'body');
  RETURN ret;
END;
$$;

-- 9. Archive / Restore / Cancel Restore support in shop_promote & rpc_shop_edit
CREATE OR REPLACE FUNCTION internal.shop_promote(p_at timestamptz)
RETURNS int
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  p internal.shop_pending;
  n int := 0;
BEGIN
  FOR p IN SELECT * FROM internal.shop_pending WHERE due_at <= p_at ORDER BY due_at, target FOR UPDATE LOOP
    IF p.target = 'lock' THEN
      UPDATE public.account_state
      SET shop_locked = false, shop_lock_revision = shop_lock_revision + 1
      WHERE id = 1 AND shop_locked AND shop_lock_revision = p.base_rev AND p.candidate = '{"enabled":false}'::jsonb;
      IF NOT FOUND THEN RAISE EXCEPTION 'STALE_LOCK'; END IF;
    ELSIF p.base_rev = 0 THEN
      INSERT INTO internal.shop_items(item_id, category) VALUES (p.target, 6);
      PERFORM internal.shop_append(p.target, 1, p.candidate, p.due_at);
    ELSIF p.candidate = '{"restore":true}'::jsonb THEN
      UPDATE internal.shop_items
      SET archived_at = NULL
      WHERE item_id = p.target AND current_rev = p.base_rev AND archived_at IS NOT NULL;
      IF NOT FOUND THEN RAISE EXCEPTION 'STALE_ITEM'; END IF;
    ELSE
      IF NOT EXISTS(SELECT FROM internal.shop_items WHERE item_id = p.target AND current_rev = p.base_rev AND archived_at IS NULL) THEN
        RAISE EXCEPTION 'STALE_ITEM';
      END IF;
      PERFORM internal.shop_append(p.target, p.base_rev::int + 1, internal.shop_version(p.target) || p.candidate, p.due_at);
    END IF;
    DELETE FROM internal.shop_pending WHERE target = p.target AND base_rev = p.base_rev;
    n := n + 1;
  END LOOP;
  IF n > 0 THEN
    UPDATE public.account_state SET shop_revision = shop_revision + n WHERE id = 1;
  END IF;
  RETURN n;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_shop_edit(p_command jsonb, p_idem_key text, p_params_hash text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz;
  ret jsonb;
  prev record;
  cmd jsonb := p_command;
  op text := cmd->>'op';
  id1 text := cmd->>'itemId';
  r int := (cmd->>'expectedRev')::int;
  a public.account_state;
  i internal.shop_items;
  i_found boolean := false;
  old jsonb;
  v jsonb;
  now_patch jsonb := '{}';
  later jsonb := '{}';
  f record;
  part jsonb;
  gate text;
  cfg jsonb;
  cost int;
  price1 int;
  gate_wait boolean := false;
  due timestamptz;
  mixed boolean := false;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key, '/api/shop/catalog', p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status', prev.status_code, 'body', prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO a FROM public.account_state WHERE id = 1;
  IF op = 'lock' OR (op = 'cancel' AND id1 = 'lock') THEN
    id1 := 'lock';
    IF r IS DISTINCT FROM a.shop_lock_revision THEN RETURN internal.wave3_error(409, 'STALE_LOCK'); END IF;
    IF op = 'lock' AND jsonb_typeof(cmd->'enabled') IS DISTINCT FROM 'boolean' THEN RETURN internal.wave3_error(400, 'INVALID_COMMAND'); END IF;
    IF op = 'lock' AND a.shop_locked AND NOT (cmd->>'enabled')::boolean THEN
      later := '{"enabled":false}';
    ELSIF op = 'lock' AND NOT a.shop_locked AND (cmd->>'enabled')::boolean THEN
      UPDATE public.account_state SET shop_locked = true, shop_lock_revision = shop_lock_revision + 1
      WHERE id = 1 RETURNING shop_lock_revision INTO r;
    END IF;
  ELSIF op = 'create' THEN
    id1 := gen_random_uuid()::text;
    r := 0;
    v := cmd->'value';
    PERFORM internal.shop_validate(id1, v);
    IF a.shop_locked THEN
      later := v;
    ELSE
      INSERT INTO internal.shop_items(item_id, category) VALUES (id1, 6);
      r := 1;
      PERFORM internal.shop_append(id1, r, v, v_at);
    END IF;
  ELSE
    SELECT * INTO i FROM internal.shop_items WHERE item_id = id1;
    i_found := FOUND;

    IF op = 'restore' THEN
      IF NOT i_found OR i.archived_at IS NULL OR r IS DISTINCT FROM i.current_rev THEN
        RETURN internal.wave3_error(409, 'STALE_ITEM');
      END IF;
      IF a.shop_locked THEN
        later := '{"restore":true}'::jsonb;
      ELSE
        UPDATE internal.shop_items SET archived_at = NULL WHERE item_id = id1 AND archived_at IS NOT NULL;
      END IF;
    ELSIF op = 'cancel' THEN
      IF NOT i_found AND EXISTS(SELECT FROM internal.shop_pending WHERE target = id1 AND base_rev = 0) THEN
        r := 0;
      ELSIF i_found AND i.archived_at IS NULL AND r = i.current_rev THEN
        NULL;
      ELSIF i_found AND i.archived_at IS NOT NULL AND r = i.current_rev
        AND EXISTS(SELECT FROM internal.shop_pending WHERE target = id1 AND base_rev = i.current_rev AND candidate = '{"restore":true}'::jsonb) THEN
        NULL;
      ELSE
        RETURN internal.wave3_error(409, 'STALE_ITEM');
      END IF;
    ELSE
      IF NOT i_found OR i.archived_at IS NOT NULL OR r IS DISTINCT FROM i.current_rev THEN
        RETURN internal.wave3_error(409, 'STALE_ITEM');
      END IF;

      IF op = 'archive' THEN
        IF internal.shop_gate_key(id1) IS NOT NULL THEN
          RETURN internal.wave3_error(400, 'INVALID_COMMAND');
        END IF;
        UPDATE internal.shop_items SET archived_at = v_at WHERE item_id = id1 AND archived_at IS NULL;
      ELSIF op = 'edit' OR (op = 'reset' AND i.category <> 6) THEN
        old := internal.shop_version(id1);
        v := CASE WHEN op = 'reset' THEN i.factory ELSE cmd->'value' END;
        PERFORM internal.shop_validate(id1, v);
        FOR f IN SELECT * FROM jsonb_each(v) LOOP
          IF old->f.key IS NOT DISTINCT FROM f.value THEN CONTINUE; END IF;
          part := jsonb_build_object(f.key, f.value);
          IF a.shop_locked AND (internal.shop_looser(old, old || part) OR (f.key = 'price' AND old->'currency' <> v->'currency')) THEN
            later := later || part;
          ELSE
            now_patch := now_patch || part;
          END IF;
        END LOOP;
        IF cmd?'gateChange' THEN
          gate := internal.shop_gate_key(id1);
          IF gate IS NULL OR op <> 'edit' OR NOT internal.shop_number(cmd#>'{gateChange,cost}', 1, substring(id1 FROM 6)::int * 1000) THEN
            RETURN internal.wave3_error(400, 'INVALID_GATE');
          END IF;
          IF (cmd#>>'{gateChange,expectedSettingsVersion}')::int IS DISTINCT FROM a.settings_version THEN
            RETURN internal.wave3_error(409, 'STALE_GATE');
          END IF;
          SELECT config_json INTO cfg FROM public.settings_versions WHERE version_num = a.settings_version;
          cost := (cmd#>>'{gateChange,cost}')::int;
          price1 := (cfg#>>ARRAY['novel_gate', gate])::int;
          gate_wait := cost < price1 AND (a.gate_initialized OR a.shop_locked);
          IF gate_wait AND later <> '{}' THEN
            RETURN internal.wave3_error(400, 'COUPLED_PENDING_SPLIT_REQUIRED');
          END IF;
          IF cost <> price1 THEN
            IF gate_wait THEN
              due := v_at + interval '24 hours';
              INSERT INTO public.pending_settings_changes
              VALUES ('novel_gate.' || gate, to_jsonb(cost), to_jsonb(price1), 'lower_gate_cost', v_at, due)
              ON CONFLICT(setting_key) DO UPDATE SET
                proposed_value = excluded.proposed_value,
                previous_value = excluded.previous_value,
                queued_at = excluded.queued_at,
                effective_at = excluded.effective_at
              WHERE public.pending_settings_changes.setting_key = excluded.setting_key;
            ELSE
              DELETE FROM public.pending_settings_changes WHERE setting_key = 'novel_gate.' || gate;
              INSERT INTO public.settings_versions(version_num, effective_from, config_json, change_summary)
              VALUES (a.settings_version + 1, v_at, jsonb_set(cfg, ARRAY['novel_gate', gate], to_jsonb(cost)), 'gate_price');
              UPDATE public.account_state SET settings_version = settings_version + 1 WHERE id = 1;
              mixed := true;
            END IF;
          END IF;
        END IF;
        IF now_patch <> '{}' THEN
          r := r + 1;
          PERFORM internal.shop_append(id1, r, old || now_patch, v_at);
          mixed := true;
        END IF;
      ELSE
        RETURN internal.wave3_error(400, 'INVALID_COMMAND');
      END IF;
    END IF;
  END IF;

  IF op <> 'edit' OR later <> '{}' OR now_patch <> '{}' THEN
    DELETE FROM internal.shop_pending WHERE target = id1;
  END IF;
  IF later <> '{}' THEN
    due := v_at + interval '24 hours';
    INSERT INTO internal.shop_pending VALUES (id1, r, later, v_at, due);
  END IF;

  UPDATE public.account_state SET shop_revision = shop_revision + 1 WHERE id = 1;
  ret := jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'rev', r, 'target', id1,
      'state', CASE WHEN due IS NULL THEN 'applied' WHEN mixed THEN 'mixed' ELSE 'pending' END,
      'dueAt', due
    )
  );
  IF ret->>'status' = '200' THEN
    PERFORM internal.store_idempotency(p_idem_key, '/api/shop/catalog', p_params_hash, 200, ret->'body');
  END IF;
  RETURN ret;
END;
$$;

-- 10. Enriched rpc_wave3_public_state & rpc_shop_snapshot
CREATE OR REPLACE FUNCTION public.rpc_wave3_public_state()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz;
  v_active_start timestamptz;
  v_match_at timestamptz;
  ret jsonb;
  c record;
  a public.account_state;
  cfg jsonb;
  grace int;
  days jsonb;
  session1 jsonb;
  timer jsonb;
  pill jsonb;
  mods jsonb;
  dh record;
  inv_count int;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);

  SELECT * INTO c FROM internal.wave3_clock(v_at);
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  v_active_start := NULLIF(a.toggl_active_entry_json->>'start', '')::timestamptz;
  v_match_at := COALESCE(LEAST(v_at, v_active_start), v_at);
  SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO dh FROM internal.compute_effective_dao_heart(a, cfg, c.today);
  grace := (cfg#>>'{toggl,micro_break_grace_minutes}')::int;
  days := internal.shop_day_effects(c.today - 32, c.today + 1);

  SELECT jsonb_build_object(
    'itemId', COALESCE(o.item_id, 'meridian_elixir_v2'),
    'title', COALESCE(o.resolved#>>'{version,title}', 'إكسير صفاء المسارات'),
    'mult_milli', e.spec->'mult_milli',
    'cap', e.spec->'cap',
    'charges', e.remaining,
    'originalCharges', e.original_charges,
    'window', COALESCE(e.spec->>'window', 'any'),
    'starts_at', e.starts_at,
    'ends_at', e.ends_at,
    'match_by', e.spec->>'match_by'
  ) INTO session1
  FROM internal.shop_effects e
  LEFT JOIN internal.shop_orders o ON o.id = e.order_id
  WHERE e.kind = 'arm_session_qi_multiplier'
    AND e.remaining > 0
    AND (e.ends_at IS NULL OR e.ends_at > v_match_at)
  ORDER BY e.legacy_key IS NULL, e.starts_at, e.id
  LIMIT 1;

  SELECT jsonb_build_object(
    'itemId', COALESCE(o.item_id, 'deep_focus'),
    'title', COALESCE(o.resolved#>>'{version,title}', 'كبسولة التركيز العميق'),
    'bp', e.spec->'bp',
    'cap', (e.spec->>'cap')::bigint,
    'remainingQi', internal.shop_timed_left(e),
    'starts_at', e.starts_at,
    'ends_at', e.ends_at
  ) INTO timer
  FROM internal.shop_effects e
  LEFT JOIN internal.shop_orders o ON o.id = e.order_id
  WHERE e.kind = 'arm_timed_qi_boost'
    AND e.starts_at <= v_at
    AND e.ends_at > v_match_at
    AND internal.shop_timed_left(e) > 0
  ORDER BY e.starts_at, e.id
  LIMIT 1;

  SELECT jsonb_object_agg(kind, spec) INTO mods
  FROM internal.shop_effects
  WHERE remaining > 0 AND (ends_at IS NULL OR ends_at > v_at);

  SELECT COUNT(*)::int INTO inv_count FROM internal.shop_inventory WHERE used_at IS NULL;
  pill := mods->'arm_bottleneck_discount';

  ret := jsonb_build_object('status', 200, 'body', jsonb_build_object(
    'serverNow', v_at,
    'todayIso', c.today,
    'availableContribution', a.sect_contribution - a.sect_committed,
    'equippedAura', (SELECT code FROM internal.shop_unlocks WHERE kind = 'aura' AND equipped),
    'effectsRevision', a.effects_revision,
    'shopRevision', a.shop_revision,
    'sessionOffer', session1,
    'timedOffer', timer,
    'inventoryCount', inv_count,
    'activeShopEffects', internal.shop_active_effects(v_at),
    'bottleneckBonusQi', COALESCE((pill->>'cap')::bigint, 0),
    'bottleneckHeartReduction', COALESCE((pill->>'heart')::int, 0),
    'baseMicroBreakGraceMinutes', grace,
    'graceByDate', days,
    'graceMinutes', GREATEST(grace, COALESCE((days->>c.today::text)::int, 0)),
    'heartStrainPoints', internal.inner_demon_wound(v_at),
    'densityBonusBp', internal.shop_density_bp(),
    'effectiveScore', dh.effective_score,
    'effectiveBonusPct', dh.effective_bonus_pct,
    'weeklyAcceleratorMinutes', COALESCE((mods#>>'{accelerate_weekly,minutes}')::int, 0),
    'incensePoints', COALESCE((mods#>>'{boost_dao_heart_today,points}')::int, 0),
    'leaveToday', COALESCE(mods?'grant_tribulation_leave', false),
    'bountyToday', COALESCE(mods?'grant_extra_daily_mission', false),
    'steadfastWardActive', COALESCE(mods?'arm_tribulation_ward', false),
    'waiverActive', COALESCE(mods?'arm_debt_surcharge_waiver', false),
    'titleUnlocked', EXISTS(SELECT FROM internal.shop_unlocks WHERE kind = 'title' AND code = 'dao_title_seal'),
    'landmarkDiscountBp', COALESCE((mods#>>'{arm_landmark_discount,bp}')::int, 0),
    'foundationDiscountBp', COALESCE((mods#>>'{arm_foundation_discount,bp}')::int, 0)
  ));

  RETURN jsonb_set(ret, '{body}', (ret->'body') || internal.inner_demon_summary(v_at));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_shop_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz;
  ret jsonb;
  c record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);

  -- Project due changes using the actual promotion logic, then roll them back.
  BEGIN
    PERFORM internal.promote_due_pending_settings();
    PERFORM internal.shop_promote(v_at);
    SELECT * INTO c FROM internal.wave3_clock(v_at);

    SELECT jsonb_build_object('status', 200, 'body', jsonb_build_object(
      'serverNow', v_at,
      'todayIso', c.today,
      'revision', shop_revision,
      'lockRevision', shop_lock_revision,
      'locked', shop_locked,
      'items', COALESCE((
        SELECT jsonb_agg(internal.shop_quote(item_id, v_at) - '_pins' ORDER BY category, item_id)
        FROM internal.shop_items
        WHERE archived_at IS NULL
      ), '[]'::jsonb),
      'inventory', COALESCE((
        WITH unique_specs AS (
          SELECT DISTINCT inv.item_id, inv.rev, inv.effect_spec
          FROM internal.shop_inventory inv
          WHERE inv.used_at IS NULL
        ),
        evaluated_specs AS (
          SELECT
            u.item_id,
            u.rev,
            u.effect_spec,
            internal.shop_eval_effects(u.item_id, u.effect_spec, v_at, true, true) AS ev
          FROM unique_specs u
        )
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', inv.id,
            'orderId', inv.order_id,
            'itemId', inv.item_id,
            'rev', inv.rev,
            'title', inv.title,
            'description', COALESCE(v.description, ''),
            'category', i.category,
            'currency', inv.currency,
            'effectSpec', inv.effect_spec,
            'acquiredAt', inv.acquired_at,
            'amounts', calc.ev->'amounts',
            'delta', jsonb_build_object(
              'qi', (calc.ev->>'qi')::bigint,
              'stones', 0,
              'credits', 0,
              'essence', (calc.ev->>'es')::bigint,
              'contribution', (calc.ev->>'con')::int,
              'committed', 0
            ),
            'useEligible', (jsonb_array_length(calc.ev->'structuralReasons') + jsonb_array_length(calc.ev->'runtimeReasons')) = 0,
            'useReasons', (calc.ev->'structuralReasons') || (calc.ev->'runtimeReasons')
          )
          ORDER BY inv.acquired_at ASC, inv.id ASC
        )
        FROM internal.shop_inventory inv
        JOIN internal.shop_items i ON i.item_id = inv.item_id
        JOIN internal.shop_versions v ON v.item_id = inv.item_id AND v.rev = inv.rev
        JOIN evaluated_specs calc
          ON calc.item_id = inv.item_id
         AND calc.rev = inv.rev
         AND calc.effect_spec = inv.effect_spec
        WHERE inv.used_at IS NULL
      ), '[]'::jsonb),
      'activeEffects', internal.shop_active_effects(v_at),
      'archivedItems', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'itemId', i.item_id,
            'rev', i.current_rev,
            'category', i.category,
            'title', v.title,
            'currency', v.currency,
            'price', v.price,
            'archivedAt', i.archived_at
          )
          ORDER BY i.archived_at DESC, i.item_id ASC
        )
        FROM internal.shop_items i
        JOIN internal.shop_versions v ON v.item_id = i.item_id AND v.rev = i.current_rev
        WHERE i.archived_at IS NOT NULL
      ), '[]'::jsonb),
      'pending', COALESCE((
        SELECT jsonb_agg(jsonb_build_object('target', target, 'dueAt', due_at, 'baseRev', base_rev) ORDER BY due_at, target)
        FROM internal.shop_pending
      ), '[]'::jsonb),
      'auras', COALESCE((SELECT jsonb_agg(code ORDER BY code) FROM internal.shop_unlocks WHERE kind = 'aura'), '[]'::jsonb),
      'equipped', (SELECT code FROM internal.shop_unlocks WHERE kind = 'aura' AND equipped)
    )) INTO ret
    FROM public.account_state WHERE id = 1;

    RAISE SQLSTATE 'W0001';
  EXCEPTION WHEN SQLSTATE 'W0001' THEN NULL;
  END;

  RETURN ret;
END;
$$;

-- 11. Durable Idempotency & Backup v2 (pre-0012 & post-0012 compatible)
CREATE OR REPLACE FUNCTION internal.store_idempotency(
  p_key TEXT,
  p_route TEXT,
  p_params_hash TEXT,
  p_status INTEGER,
  p_body JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
BEGIN
  INSERT INTO public.idempotency_keys (key, route, request_params_hash, response_status, response_body, expires_at)
  VALUES (p_key, p_route, p_params_hash, p_status, p_body, CASE WHEN p_status BETWEEN 200 AND 299 AND p_route IN (
    '/api/shop/buy','/api/shop/use','/api/shop/catalog','/api/shop/aura','/api/sect/missions/claim','/api/breakthrough','/api/backup/restore',
    '/api/shop/purchase','/api/shop/pavilion/buy','/api/shop/custom','/api/shop/custom/edit','/api/shop/custom/redeem','/api/shop/custom/archive'
  ) THEN 'infinity'::timestamptz ELSE now() + interval '24 hours' END)
  ON CONFLICT (key) DO UPDATE
  SET route = EXCLUDED.route,
      request_params_hash = EXCLUDED.request_params_hash,
      response_status = EXCLUDED.response_status,
      response_body = EXCLUDED.response_body,
      created_at = now(),
      expires_at = EXCLUDED.expires_at
  WHERE public.idempotency_keys.expires_at <= now();
END;
$$;

CREATE OR REPLACE FUNCTION internal.wave3_durable(k public.idempotency_keys)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = pg_catalog, pg_temp
AS $$
  SELECT k.expires_at = 'infinity' AND k.response_status BETWEEN 200 AND 299 AND k.route IN (
    '/api/shop/buy','/api/shop/use','/api/shop/catalog','/api/shop/aura','/api/sect/missions/claim','/api/breakthrough','/api/backup/restore',
    '/api/shop/purchase','/api/shop/pavilion/buy','/api/shop/custom','/api/shop/custom/edit','/api/shop/custom/redeem','/api/shop/custom/archive'
  )
$$;

CREATE OR REPLACE FUNCTION public.rpc_export_backup()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_acct JSONB;
  v_iw JSONB;
  doc JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  SELECT to_jsonb(a) INTO v_acct FROM public.account_state a WHERE a.id = 1;
  SELECT to_jsonb(w) INTO v_iw FROM public.inner_world_state w WHERE w.id = 1;

  doc := jsonb_build_object(
    'format_version', 2, 'factory_release', 'wave3-r1',
    'high_water', jsonb_build_object(
      'settings_versions', (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.settings_versions_id_seq),
      'ledger_entries', (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.ledger_entries_id_seq),
      'audit_log', (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.audit_log_id_seq),
      'breakthrough_chronicle', (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.breakthrough_chronicle_id_seq),
      'pavilion_purchases', (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.pavilion_purchases_id_seq),
      'inner_world_upgrades', (SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.inner_world_upgrades_id_seq)
    ),
    'grace_day_activations', COALESCE((SELECT jsonb_agg(g ORDER BY eval_date) FROM public.grace_day_activations g), '[]'),
    'idempotency_keys', COALESCE((SELECT jsonb_agg(k ORDER BY key) FROM public.idempotency_keys k WHERE internal.wave3_durable(k)), '[]'),
    'shop_items', COALESCE((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_items x), '[]'),
    'shop_versions', COALESCE((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_versions x), '[]'),
    'shop_pending', COALESCE((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_pending x), '[]'),
    'shop_orders', COALESCE((SELECT jsonb_agg(to_jsonb(x)#-'{resolved,reasons}'#-'{resolved,storeReasons}' ORDER BY to_jsonb(x)::text) FROM internal.shop_orders x), '[]'),
    'shop_inventory', COALESCE((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_inventory x), '[]'),
    'shop_effects', COALESCE((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_effects x), '[]'),
    'shop_unlocks', COALESCE((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_unlocks x), '[]'),
    'shop_qadaa', COALESCE((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_qadaa x), '[]'),
    'wave3_focus_proof', COALESCE((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.wave3_focus_proof x), '[]'),
    'schema_version', 1,
    'exported_at', clock_timestamp(),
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
  IF NOT internal.wave3_public_document(doc) THEN RAISE EXCEPTION 'INVALID_PUBLIC_DOCUMENT'; END IF;
  RETURN doc;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_restore_backup(p_backup JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz;
  version1 int := COALESCE((p_backup->>'format_version')::int, 1);
  v_high bigint;
  req_key text; req_digest text; replay record; answer jsonb;
  v_acct RECORD;
  v_iw_cur public.inner_world_state%ROWTYPE;
  v_iw_mutated BOOLEAN := false;
  v_exp_acct JSONB;
  v_exp_iw JSONB;
  v_rec JSONB;
  v_max_id BIGINT;
  v_inv_json JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  req_key := nullif(current_setting('request.headers', true), '')::jsonb->>'idempotency-key';
  IF req_key IS NOT NULL THEN
    req_digest := internal.wave3_digest(p_backup);
    SELECT * INTO replay FROM internal.check_idempotency(req_key, '/api/backup/restore', req_digest);
    IF replay.found THEN RETURN jsonb_build_object('status', replay.status_code, 'body', replay.body); END IF;
  END IF;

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

  IF EXISTS(SELECT FROM internal.inner_demon_habits)
     OR EXISTS(SELECT FROM internal.inner_demon_receipts)
     OR EXISTS(SELECT FROM internal.inner_demon_pending)
     OR EXISTS(SELECT FROM internal.inner_demon_preferences WHERE revision <> 1 OR covenant OR whisper)
     OR EXISTS(SELECT FROM internal.shop_orders)
     OR EXISTS(SELECT FROM internal.shop_inventory)
     OR EXISTS(SELECT FROM internal.shop_effects)
     OR EXISTS(SELECT FROM internal.shop_unlocks)
     OR EXISTS(SELECT FROM internal.shop_qadaa)
     OR EXISTS(SELECT FROM internal.wave3_focus_proof)
     OR EXISTS(SELECT FROM internal.shop_items WHERE category = 6 OR current_rev <> 1 OR archived_at IS NOT NULL)
     OR EXISTS(SELECT FROM internal.shop_versions WHERE rev <> 1)
     OR EXISTS(SELECT FROM public.grace_day_activations)
     OR EXISTS(SELECT FROM public.idempotency_keys k WHERE internal.wave3_durable(k))
     OR v_acct.shop_locked OR v_acct.effects_revision <> 1 OR v_acct.shop_lock_revision <> 1
     OR v_acct.shop_revision <> 1 OR EXISTS(SELECT FROM internal.shop_pending) OR v_acct.gate_initialized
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

  IF p_backup ? 'shop_inventory' AND jsonb_typeof(p_backup->'shop_inventory') IS DISTINCT FROM 'array' THEN
    RETURN internal.wave3_error(400, 'VALIDATION_ERROR');
  END IF;
  v_inv_json := COALESCE(p_backup->'shop_inventory', '[]'::jsonb);

  IF version1 NOT IN (1, 2) OR NOT internal.wave3_public_document(CASE WHEN version1 = 1 THEN
       p_backup#-'{account_state,active_effects_json,inner_demon_ward_active}' ELSE p_backup END)
     OR jsonb_array_length(p_backup->'realm_definitions') IS DISTINCT FROM 39
     OR (SELECT count(DISTINCT value->>'rank') FROM jsonb_array_elements(p_backup->'realm_definitions')) <> 39
     OR (version1 = 2 AND (p_backup->>'factory_release' IS DISTINCT FROM 'wave3-r1'
       OR NOT COALESCE((p_backup->'high_water') ?& ARRAY['settings_versions','ledger_entries','audit_log','breakthrough_chronicle','pavilion_purchases','inner_world_upgrades'], false)
       OR NOT COALESCE((p_backup->'account_state') ?& ARRAY['world_essence','sect_contribution','sect_committed',
         'shop_locked','shop_lock_revision','shop_revision','effects_revision','grace_passes_available',
         'grace_pass_last_refill_week','grace_pass_weekly_bonus_week'], false)
       OR EXISTS(SELECT FROM unnest(ARRAY['pending_settings_changes','ledger_entries','voided_manual_entries',
         'seclusion_blocks','toggl_quarantine','toggl_raw_entries_cache','timestripe_goals_state','mohasba_sync_state',
         'custom_rewards','unlocked_chapters','audit_log','sect_mission_claims','breakthrough_chronicle',
         'tribulation_evaluations','pavilion_purchases','inner_world_upgrades',
         'shop_items','shop_versions','shop_pending','shop_orders','shop_effects','shop_unlocks','shop_qadaa',
         'wave3_focus_proof','grace_day_activations','idempotency_keys']) n
         WHERE jsonb_typeof(p_backup->n) IS DISTINCT FROM 'array')
       OR EXISTS(SELECT FROM jsonb_array_elements(p_backup->'pending_settings_changes') x
         WHERE x->>'setting_key' LIKE 'pavilion.items.%')
       OR EXISTS(SELECT FROM jsonb_populate_recordset(NULL::public.idempotency_keys, p_backup->'idempotency_keys') k
         WHERE internal.wave3_durable(k) IS NOT TRUE OR k.key = req_key)))
  THEN RETURN internal.wave3_error(400, 'VALIDATION_ERROR'); END IF;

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
        breakthrough_sign = EXCLUDED.breakthrough_sign WHERE public.realm_definitions.rank = excluded.rank;
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'settings_versions', '[]'::jsonb))
  LOOP
    INSERT INTO public.settings_versions (id, version_num, effective_from, config_json, change_summary, created_at)
    VALUES (
      (v_rec ->> 'id')::BIGINT, (v_rec ->> 'version_num')::INTEGER, (v_rec ->> 'effective_from')::TIMESTAMPTZ,
      v_rec -> 'config_json', v_rec ->> 'change_summary', COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, v_at)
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

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'custom_rewards', '[]'::jsonb))
  LOOP
    INSERT INTO public.custom_rewards (id, title, description, cost_stones, cooldown_minutes, last_redeemed_at, is_archived, created_at)
    VALUES (
      (v_rec ->> 'id')::UUID, v_rec ->> 'title', v_rec ->> 'description', (v_rec ->> 'cost_stones')::INTEGER,
      COALESCE((v_rec ->> 'cooldown_minutes')::INTEGER, 0), NULLIF(v_rec ->> 'last_redeemed_at', '')::TIMESTAMPTZ,
      COALESCE((v_rec ->> 'is_archived')::BOOLEAN, false), COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, v_at)
    );
  END LOOP;

  IF version1 = 2 THEN
    IF EXISTS(SELECT FROM internal.shop_items seed FULL JOIN
        jsonb_populate_recordset(NULL::internal.shop_items, p_backup->'shop_items') incoming USING(item_id)
      WHERE seed.factory IS DISTINCT FROM incoming.factory OR (seed.item_id IS NOT NULL AND
        (seed.category <> incoming.category OR incoming.legacy_custom_id IS NOT NULL)))
    THEN RAISE EXCEPTION 'FACTORY_MISMATCH'; END IF;
    SET CONSTRAINTS internal.shop_current_fk DEFERRED;
    DELETE FROM internal.shop_versions WHERE rev = 1;
    DELETE FROM internal.shop_items WHERE factory IS NOT NULL;
    INSERT INTO internal.shop_items SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_items, p_backup->'shop_items');
    INSERT INTO internal.shop_versions SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_versions, p_backup->'shop_versions');
    INSERT INTO internal.shop_pending SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_pending, p_backup->'shop_pending');
    PERFORM internal.shop_validate(item_id, to_jsonb(v) - ARRAY['item_id','rev','effective_at']) FROM internal.shop_versions v;
    SET CONSTRAINTS internal.shop_current_fk IMMEDIATE;
  END IF;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'ledger_entries', '[]'::jsonb)) ORDER BY (value->>'id')::bigint
  LOOP
    INSERT INTO public.ledger_entries (
      id, source, external_id, kind, qi_delta, stone_delta, credit_delta, essence_delta, contribution_delta, committed_delta, effective_date, title, metadata_json, created_at
    )
    VALUES (
      (v_rec ->> 'id')::BIGINT, v_rec ->> 'source', v_rec ->> 'external_id', v_rec ->> 'kind',
      (v_rec ->> 'qi_delta')::BIGINT, (v_rec ->> 'stone_delta')::BIGINT, (v_rec ->> 'credit_delta')::BIGINT,
      COALESCE((v_rec->>'essence_delta')::bigint, 0), COALESCE((v_rec->>'contribution_delta')::bigint, 0), COALESCE((v_rec->>'committed_delta')::bigint, 0),
      (v_rec ->> 'effective_date')::DATE, v_rec ->> 'title', COALESCE(v_rec -> 'metadata_json', '{}'::jsonb),
      COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, v_at)
    );
  END LOOP;

  SELECT max(id) INTO v_max_id FROM public.ledger_entries;
  PERFORM setval(pg_get_serial_sequence('public.ledger_entries', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);
  v_exp_acct := p_backup->'account_state';
  IF version1 = 1
   AND (COALESCE((v_exp_acct->>'world_essence')::bigint, 0) <> 0 OR COALESCE((v_exp_acct->>'sect_contribution')::bigint, 0) <> 0) THEN
    INSERT INTO public.ledger_entries(source, kind, effective_date, title, essence_delta, contribution_delta)
    SELECT 'sect', 'progression_opening', today, 'رصيد التقدّم الافتتاحي', COALESCE((v_exp_acct->>'world_essence')::bigint, 0),
      COALESCE((v_exp_acct->>'sect_contribution')::bigint, 0) FROM internal.wave3_clock(v_at);
  END IF;

  IF version1 = 2 THEN
    -- Explicit column projection with COALESCE defaults so pre-0012 v2 backups restore cleanly!
    INSERT INTO internal.shop_orders (
      id, item_id, rev, currency, paid, effective_date, week_start,
      reserved_bp, reserved_qi, purchased_at, ledger_id, resolved,
      delivery_mode, direct_qi_bp, direct_qi
    )
    SELECT
      r.id, r.item_id, r.rev, r.currency, r.paid, r.effective_date, r.week_start,
      r.reserved_bp, r.reserved_qi, r.purchased_at, r.ledger_id, r.resolved,
      COALESCE(r.delivery_mode, 'immediate'),
      COALESCE(r.direct_qi_bp, 0),
      COALESCE(r.direct_qi, 0)
    FROM jsonb_populate_recordset(NULL::internal.shop_orders, p_backup->'shop_orders') r;

    -- Backfill direct_qi / direct_qi_bp for pre-0012 v2 immediate orders so weekly direct-Qi caps remain intact
    UPDATE internal.shop_orders o
    SET direct_qi = GREATEST(0, l.qi_delta),
        direct_qi_bp = LEAST(2500, COALESCE((
          SELECT SUM(
            CASE
              WHEN eff->>'kind' = 'grant_qi_realm_gap_pct' THEN COALESCE((eff->>'bp')::int, 0)
              WHEN eff->>'kind' = 'grant_qi_fixed' THEN
                CASE
                  WHEN NULLIF(o.resolved#>>'{_pins,thresholds,gap_qi}', '')::bigint > 0
                    THEN ceil(10000.0 * COALESCE((eff->>'amount')::numeric, 0) / (o.resolved#>>'{_pins,thresholds,gap_qi}')::numeric)::int
                  ELSE o.reserved_bp
                END
              ELSE 0
            END
          )
          FROM jsonb_array_elements(COALESCE(o.resolved->'resolved', '[]'::jsonb)) eff
        ), 0))
    FROM public.ledger_entries l
    WHERE o.ledger_id = l.id
      AND o.delivery_mode = 'immediate'
      AND l.qi_delta > 0
      AND o.direct_qi = 0;

    INSERT INTO internal.shop_inventory (
      id, order_id, item_id, rev, title, currency, effect_spec, acquired_at,
      used_at, used_week_start, used_direct_qi_bp, used_direct_qi, use_ledger_id
    )
    SELECT
      r.id, r.order_id, r.item_id, r.rev, r.title, r.currency, r.effect_spec, r.acquired_at,
      r.used_at, r.used_week_start,
      COALESCE(r.used_direct_qi_bp, 0),
      COALESCE(r.used_direct_qi, 0),
      r.use_ledger_id
    FROM jsonb_populate_recordset(NULL::internal.shop_inventory, v_inv_json) r;

    INSERT INTO internal.shop_effects SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_effects, p_backup->'shop_effects');
    INSERT INTO internal.shop_unlocks SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_unlocks, p_backup->'shop_unlocks');
    UPDATE internal.shop_orders SET resolved = resolved || '{"reasons":[]}'::jsonb WHERE NOT resolved ? 'reasons';
    INSERT INTO public.seclusion_blocks SELECT * FROM jsonb_populate_recordset(NULL::public.seclusion_blocks, p_backup->'seclusion_blocks');
    INSERT INTO public.mohasba_sync_state SELECT * FROM jsonb_populate_recordset(NULL::public.mohasba_sync_state, p_backup->'mohasba_sync_state');
    INSERT INTO internal.shop_qadaa SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_qadaa, p_backup->'shop_qadaa');
    INSERT INTO internal.wave3_focus_proof SELECT * FROM jsonb_populate_recordset(NULL::internal.wave3_focus_proof, p_backup->'wave3_focus_proof');
    INSERT INTO public.grace_day_activations SELECT * FROM jsonb_populate_recordset(NULL::public.grace_day_activations, p_backup->'grace_day_activations');
  ELSE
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
        (v_rec ->> 'is_frozen')::BOOLEAN, (v_rec ->> 'is_active')::BOOLEAN, COALESCE((v_rec ->> 'updated_at')::TIMESTAMPTZ, v_at)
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
        COALESCE((v_rec ->> 'updated_at')::TIMESTAMPTZ, v_at)
      );
    END LOOP;
  END IF;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'voided_manual_entries', '[]'::jsonb))
  LOOP
    INSERT INTO public.voided_manual_entries (original_ledger_id, reversal_ledger_id, voided_at)
    VALUES ((v_rec ->> 'original_ledger_id')::BIGINT, (v_rec ->> 'reversal_ledger_id')::BIGINT, COALESCE((v_rec ->> 'voided_at')::TIMESTAMPTZ, v_at));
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
      COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, v_at)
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
      (v_rec ->> 'duration_sec')::INTEGER, COALESCE((v_rec ->> 'synced_at')::TIMESTAMPTZ, v_at)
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
      COALESCE((v_rec ->> 'net_stones')::BIGINT, 0), COALESCE((v_rec ->> 'updated_at')::TIMESTAMPTZ, v_at)
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'unlocked_chapters', '[]'::jsonb))
  LOOP
    INSERT INTO public.unlocked_chapters (novel_slug, chapter_id, payment_method, ledger_entry_id, unlocked_at)
    VALUES (
      v_rec ->> 'novel_slug', (v_rec ->> 'chapter_id')::INTEGER, v_rec ->> 'payment_method',
      (v_rec ->> 'ledger_entry_id')::BIGINT, COALESCE((v_rec ->> 'unlocked_at')::TIMESTAMPTZ, v_at)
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
      NULLIF(v_rec ->> 'ledger_id', '')::BIGINT, COALESCE((v_rec ->> 'claimed_at')::TIMESTAMPTZ, v_at)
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
      COALESCE(v_rec -> 'metadata_json', '{}'::jsonb), COALESCE((v_rec ->> 'reached_at')::TIMESTAMPTZ, v_at)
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
      NULLIF(v_rec ->> 'ledger_id', '')::BIGINT, COALESCE((v_rec ->> 'evaluated_at')::TIMESTAMPTZ, v_at)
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
      COALESCE(v_rec -> 'metadata_json', '{}'::jsonb), COALESCE((v_rec ->> 'purchased_at')::TIMESTAMPTZ, v_at)
    );
  END LOOP;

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
      COALESCE((v_exp_iw ->> 'updated_at')::TIMESTAMPTZ, v_at)
    )
    ON CONFLICT (id) DO UPDATE
    SET landmarks_json = EXCLUDED.landmarks_json,
        fledgling_color_level = EXCLUDED.fledgling_color_level,
        immortal_potential_tier = EXCLUDED.immortal_potential_tier,
        preferred_unit_mode = EXCLUDED.preferred_unit_mode,
        updated_at = EXCLUDED.updated_at
    WHERE public.inner_world_state.id = 1;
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
      COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, v_at)
    );
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'audit_log', '[]'::jsonb))
  LOOP
    INSERT INTO public.audit_log (id, event_type, payload_json, created_at)
    VALUES ((v_rec ->> 'id')::BIGINT, v_rec ->> 'event_type', v_rec -> 'payload_json', COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, v_at));
  END LOOP;

  v_exp_acct := p_backup -> 'account_state';
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  IF version1 = 2 THEN
    INSERT INTO public.idempotency_keys SELECT * FROM jsonb_populate_recordset(NULL::public.idempotency_keys, p_backup->'idempotency_keys');
    IF (SELECT count(*) FROM public.ledger_entries) <> jsonb_array_length(p_backup->'ledger_entries')
      OR (SELECT count(*) FROM internal.shop_orders) <> jsonb_array_length(p_backup->'shop_orders')
      OR (SELECT count(*) FROM internal.shop_inventory) <> jsonb_array_length(v_inv_json)
      OR (SELECT count(*) FROM internal.shop_effects) <> jsonb_array_length(p_backup->'shop_effects')
      OR (SELECT count(*) FROM public.seclusion_blocks) <> jsonb_array_length(p_backup->'seclusion_blocks')
    THEN RAISE EXCEPTION 'INVALID_COUNTS'; END IF;
  END IF;

  IF EXISTS(SELECT FROM (
    SELECT COALESCE(sum(qi_delta), 0) q, COALESCE(sum(stone_delta), 0) s, COALESCE(sum(credit_delta), 0) cr,
      COALESCE(sum(essence_delta), 0) e, COALESCE(sum(contribution_delta), 0) c, COALESCE(sum(committed_delta), 0) spent
    FROM public.ledger_entries
  ) totals WHERE (q, s, cr, e, c, spent) IS DISTINCT FROM (v_acct.cumulative_qi, v_acct.stone_balance, v_acct.credit_balance,
    v_acct.world_essence, v_acct.sect_contribution, v_acct.sect_committed))
     OR v_acct.world_essence <> COALESCE((v_exp_acct->>'world_essence')::bigint, 0)
     OR v_acct.sect_contribution <> COALESCE((v_exp_acct->>'sect_contribution')::bigint, 0)
     OR v_acct.sect_committed <> COALESCE((v_exp_acct->>'sect_committed')::bigint, 0)
     OR v_exp_acct IS NULL
     OR (v_exp_acct ->> 'cumulative_qi') IS NULL
     OR (v_exp_acct ->> 'stone_balance') IS NULL
     OR (v_exp_acct ->> 'credit_balance') IS NULL
     OR v_acct.cumulative_qi IS DISTINCT FROM (v_exp_acct ->> 'cumulative_qi')::BIGINT
     OR v_acct.stone_balance IS DISTINCT FROM (v_exp_acct ->> 'stone_balance')::BIGINT
     OR v_acct.credit_balance IS DISTINCT FROM (v_exp_acct ->> 'credit_balance')::BIGINT THEN
    RAISE EXCEPTION 'Backup balance parity mismatch: ledger sum does not match exported account_state';
  END IF;

  UPDATE public.account_state
  SET shop_locked = COALESCE((v_exp_acct->>'shop_locked')::boolean, false),
      shop_lock_revision = COALESCE((v_exp_acct->>'shop_lock_revision')::bigint, 1),
      shop_revision = COALESCE((v_exp_acct->>'shop_revision')::bigint, 1),
      effects_revision = COALESCE((v_exp_acct->>'effects_revision')::bigint, 1),
      grace_passes_available = COALESCE((v_exp_acct->>'grace_passes_available')::int, 1),
      grace_pass_last_refill_week = CASE WHEN version1 = 1 THEN (SELECT week_key FROM internal.wave3_clock(v_at))
        ELSE v_exp_acct->>'grace_pass_last_refill_week' END,
      grace_pass_weekly_bonus_week = v_exp_acct->>'grace_pass_weekly_bonus_week',
      current_realm_rank = (v_exp_acct ->> 'current_realm_rank')::INTEGER,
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
      tribulation_baseline_date = NULLIF(v_exp_acct ->> 'tribulation_baseline_date', '')::DATE,
      dao_heart_tribulation_debuff = COALESCE((v_exp_acct ->> 'dao_heart_tribulation_debuff')::NUMERIC, 0),
      dao_heart_tribulation_date = NULLIF(v_exp_acct ->> 'dao_heart_tribulation_date', '')::DATE,
      dao_heart_incense_bonus = COALESCE((v_exp_acct ->> 'dao_heart_incense_bonus')::NUMERIC, 0),
      dao_heart_incense_date = NULLIF(v_exp_acct ->> 'dao_heart_incense_date', '')::DATE,
      active_effects_json = COALESCE(v_exp_acct -> 'active_effects_json', '{}'::jsonb),
      updated_at = v_at
  WHERE id = 1;

  SELECT max(id) INTO v_max_id FROM public.settings_versions;
  v_high := GREATEST(v_max_id, COALESCE((p_backup#>>'{high_water,settings_versions}')::bigint, 0));
  PERFORM setval(pg_get_serial_sequence('public.settings_versions', 'id'), GREATEST(1, v_high), v_high > 0);
  SELECT max(id) INTO v_max_id FROM public.ledger_entries;
  v_high := GREATEST(v_max_id, COALESCE((p_backup#>>'{high_water,ledger_entries}')::bigint, 0));
  PERFORM setval(pg_get_serial_sequence('public.ledger_entries', 'id'), GREATEST(1, v_high), v_high > 0);
  SELECT max(id) INTO v_max_id FROM public.audit_log;
  v_high := GREATEST(v_max_id, COALESCE((p_backup#>>'{high_water,audit_log}')::bigint, 0));
  PERFORM setval(pg_get_serial_sequence('public.audit_log', 'id'), GREATEST(1, v_high), v_high > 0);
  SELECT max(id) INTO v_max_id FROM public.breakthrough_chronicle;
  v_high := GREATEST(v_max_id, COALESCE((p_backup#>>'{high_water,breakthrough_chronicle}')::bigint, 0));
  PERFORM setval(pg_get_serial_sequence('public.breakthrough_chronicle', 'id'), GREATEST(1, v_high), v_high > 0);
  SELECT max(id) INTO v_max_id FROM public.pavilion_purchases;
  v_high := GREATEST(v_max_id, COALESCE((p_backup#>>'{high_water,pavilion_purchases}')::bigint, 0));
  PERFORM setval(pg_get_serial_sequence('public.pavilion_purchases', 'id'), GREATEST(1, v_high), v_high > 0);
  SELECT max(id) INTO v_max_id FROM public.inner_world_upgrades;
  v_high := GREATEST(v_max_id, COALESCE((p_backup#>>'{high_water,inner_world_upgrades}')::bigint, 0));
  PERFORM setval(pg_get_serial_sequence('public.inner_world_upgrades', 'id'), GREATEST(1, v_high), v_high > 0);
  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('backup_restored', jsonb_build_object('restored_at', v_at, 'exported_at', p_backup ->> 'exported_at'));

  IF version1 = 1 THEN PERFORM internal.shop_cutover(v_at); END IF;
  IF EXISTS(SELECT FROM internal.shop_pending p LEFT JOIN internal.shop_items i ON p.target = i.item_id
    WHERE p.base_rev <> CASE WHEN p.target = 'lock' THEN (SELECT shop_lock_revision FROM public.account_state WHERE id = 1)
      ELSE COALESCE(i.current_rev, 0) END
      OR (p.candidate = '{"restore":true}'::jsonb AND (i.item_id IS NULL OR i.archived_at IS NULL))
      OR (p.target <> 'lock' AND p.base_rev > 0 AND p.candidate <> '{"restore":true}'::jsonb AND (i.item_id IS NULL OR i.archived_at IS NOT NULL)))
  OR EXISTS(SELECT FROM internal.shop_orders o JOIN public.ledger_entries l ON l.id = o.ledger_id
    JOIN internal.shop_versions v ON v.item_id = o.item_id AND v.rev = o.rev
    WHERE l.source <> 'shop' OR o.currency <> v.currency OR o.paid IS DISTINCT FROM (o.resolved->>'price')::int
      OR l.external_id IS DISTINCT FROM o.item_id OR o.effective_date <> l.effective_date
      OR o.paid IS DISTINCT FROM CASE o.currency WHEN 'stones' THEN -l.stone_delta
        WHEN 'sect_contribution' THEN l.committed_delta ELSE -l.essence_delta END
      OR o.resolved->'version' IS DISTINCT FROM to_jsonb(v) - ARRAY['item_id','rev','effective_at']
      OR o.resolved->'delta' IS DISTINCT FROM jsonb_build_object('qi', l.qi_delta, 'stones', l.stone_delta, 'credits', l.credit_delta,
        'essence', l.essence_delta, 'contribution', l.contribution_delta, 'committed', l.committed_delta)
      OR o.reserved_bp IS DISTINCT FROM (o.resolved->>'reservedBp')::int
      OR o.reserved_qi IS DISTINCT FROM (o.resolved->>'reservedQi')::bigint
      OR (o.delivery_mode = 'inventory' AND (
        l.qi_delta <> 0 OR l.credit_delta <> 0 OR l.contribution_delta <> 0
        OR (CASE o.currency WHEN 'world_essence' THEN l.essence_delta <> -o.paid ELSE l.essence_delta <> 0 END)
        OR NOT EXISTS(SELECT 1 FROM internal.shop_inventory inv WHERE inv.order_id = o.id)
      ))
      OR (o.delivery_mode = 'immediate' AND (
        o.direct_qi IS DISTINCT FROM GREATEST(0, l.qi_delta)
        OR EXISTS(SELECT 1 FROM internal.shop_inventory inv WHERE inv.order_id = o.id)
      )))
  OR EXISTS(SELECT FROM internal.shop_inventory inv
    JOIN internal.shop_orders o ON o.id = inv.order_id
    LEFT JOIN public.ledger_entries l ON l.id = inv.use_ledger_id
    WHERE o.delivery_mode <> 'inventory'
      OR inv.item_id <> o.item_id OR inv.rev <> o.rev OR inv.currency <> o.currency
      OR inv.effect_spec IS DISTINCT FROM o.resolved#>'{version,effect_spec}'
      OR NOT internal.shop_is_storable(inv.item_id, inv.effect_spec)
      OR inv.acquired_at <> o.purchased_at
      OR (inv.used_at IS NULL AND (
        EXISTS(SELECT 1 FROM internal.shop_effects e WHERE e.order_id = o.id)
        OR EXISTS(SELECT 1 FROM internal.shop_unlocks u WHERE u.order_id = o.id)
      ))
      OR (inv.use_ledger_id IS NOT NULL AND (
        l.id IS NULL OR l.kind <> 'shop_exchange' OR l.source <> 'shop'
        OR l.metadata_json->>'inventory_use' IS DISTINCT FROM 'true'
        OR l.external_id IS DISTINCT FROM inv.item_id
        OR l.stone_delta <> 0 OR l.committed_delta <> 0 OR l.credit_delta <> 0
        OR l.qi_delta < 0 OR l.essence_delta < 0 OR l.contribution_delta < 0
        OR inv.used_direct_qi IS DISTINCT FROM l.qi_delta
      ))
      OR (inv.use_ledger_id IS NULL AND inv.used_direct_qi <> 0))
  OR EXISTS(SELECT FROM public.ledger_entries l
    WHERE l.source = 'shop' AND l.kind = 'shop_exchange' AND l.metadata_json->>'inventory_use' = 'true'
      AND NOT EXISTS(SELECT 1 FROM internal.shop_inventory inv WHERE inv.use_ledger_id = l.id))
  OR EXISTS(SELECT FROM internal.shop_qadaa q JOIN internal.shop_effects e ON e.id = q.effect_id WHERE e.kind <> 'arm_qadaa')
  OR EXISTS(SELECT FROM internal.shop_effects e LEFT JOIN internal.shop_orders o ON o.id = e.order_id
    WHERE (o.id IS NOT NULL AND e.kind IS DISTINCT FROM o.resolved->'resolved'->(e.ordinal::int)->>'kind')
      OR (e.kind = 'arm_session_qi_multiplier' AND e.remaining + (SELECT count(*) FROM public.seclusion_blocks b
        WHERE b.boost_effect_id = e.id AND b.is_active) <> e.original_charges
        AND NOT (e.remaining = 0 AND e.original_charges = 1 AND EXISTS(
          SELECT FROM public.seclusion_blocks b WHERE b.boost_effect_id = e.id AND NOT b.is_active
            AND e.legacy_key = 'spent:' || b.block_key))))
  OR EXISTS(SELECT FROM public.seclusion_blocks b LEFT JOIN internal.shop_effects e ON e.id = b.boost_effect_id
    LEFT JOIN internal.shop_effects tt ON tt.id = b.timed_effect_id WHERE e.kind <> 'arm_session_qi_multiplier'
      OR b.boost_slot > e.original_charges OR tt.kind <> 'arm_timed_qi_boost')
  OR EXISTS(SELECT FROM internal.wave3_focus_proof p JOIN public.seclusion_blocks b USING(block_key)
    WHERE p.start_at < b.start_at OR p.end_at > b.end_at OR p.heavy_contiguous_seconds <> floor(extract(epoch FROM p.end_at - p.start_at))
      OR p.min_weight < 2 OR EXISTS(SELECT FROM internal.wave3_focus_proof other WHERE other.block_key = p.block_key
        AND other.start_at < p.end_at AND other.end_at > p.start_at AND (other.start_at, other.end_at) <> (p.start_at, p.end_at)))
  THEN RAISE EXCEPTION 'INVALID_LINKS'; END IF;

  PERFORM internal.shop_timed_left(e) FROM internal.shop_effects e WHERE e.kind = 'arm_timed_qi_boost';
  PERFORM set_config('app.restore_empty_workspace', 'false', true);
  answer := jsonb_build_object('status', 200, 'body', jsonb_build_object('restored', true));
  IF req_key IS NOT NULL THEN PERFORM internal.store_idempotency(req_key, '/api/backup/restore', req_digest, 200, answer->'body'); END IF;
  RETURN answer;
END;
$$;

-- 12. Strict RLS & Function ACLs (zero PUBLIC/anon/authenticated exposure)
ALTER TABLE internal.shop_inventory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE internal.shop_inventory FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION internal.shop_is_storable(text, jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.shop_eval_effects(text, jsonb, timestamptz, boolean, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.shop_active_effects(timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.shop_apply_effects(uuid, bigint, text, jsonb, jsonb, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.shop_apply(uuid, jsonb, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_heal(numeric, timestamptz, bigint) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.shop_quote(text, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.shop_settle_v2(text, int, text, timestamptz, text) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.shop_settle(text, int, text, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.shop_promote(timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.store_idempotency(TEXT, TEXT, TEXT, INTEGER, JSONB) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.wave3_durable(public.idempotency_keys) FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.rpc_shop_buy(text,int,text,text,text)',
    'public.rpc_shop_buy_v2(text,int,text,text,text,text)',
    'public.rpc_shop_use(uuid,text,text)',
    'public.rpc_shop_edit(jsonb,text,text)',
    'public.rpc_shop_snapshot()',
    'public.rpc_wave3_public_state()',
    'public.rpc_export_backup()',
    'public.rpc_restore_backup(jsonb)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', sig);
  END LOOP;
END $$;
