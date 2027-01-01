-- Cultivation Tracker — Migration 0018: Wave 1 Recovery, Auth Safety & Integrity Fixes
-- 1. B-01: Unblock public & paired private Backup v2 restore on fresh migrated DBs by distinguishing
--          untouched Migration 0014 seed-only habits from real user Vault data (preserving strict
--          WORKSPACE_NOT_EMPTY protection for any populated workspace).
-- 2. B-03: Add atomic insert-only public.rpc_seed_owner_password_if_missing(text) so transient boot
--          read errors can never overwrite an existing owner password or wipe active sessions.
-- 3. B-04: Update internal.inner_demon_verify_import() (preserving 0017 adjustments parity) to honour
--          persisted bucket pricing_json / crisis payload.pricing realmGap & iwLevels snapshots so
--          later realm threshold customization never breaks historical Vault import verification.
-- 4. B-05: Guard public.rpc_apply_timestripe_sync() against duplicate goal_id operations in a single
--          sync batch under the advisory ledger lock.
-- Invariants: zero DROP statements, zero RPC overloads, explicit WHERE on every UPDATE/DELETE,
-- SECURITY DEFINER SET search_path = pg_catalog, pg_temp (or public, internal, pg_temp), service_role ACLs.

-- ============================================================================
-- 1. Atomic Insert-Only Owner Password Seeder (B-03)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_seed_owner_password_if_missing(p_password_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_inserted BOOLEAN := false;
  v_epoch INTEGER := 1;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  INSERT INTO public.owner_auth (id, password_hash, session_epoch, updated_at)
  VALUES (1, p_password_hash, 1, now())
  ON CONFLICT (id) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  SELECT session_epoch INTO v_epoch
  FROM public.owner_auth
  WHERE id = 1;

  RETURN jsonb_build_object(
    'changed', v_inserted,
    'inserted', v_inserted,
    'session_epoch', COALESCE(v_epoch, 1)
  );
END;
$$;

-- ============================================================================
-- 2. Deduplicated Timestripe Sync RPC (B-05)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_apply_timestripe_sync(
  p_lock_owner_id TEXT,
  p_new_space_baselines JSONB,
  p_goal_ops JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_op JSONB;
  v_goal_id TEXT;
  v_seen_ids TEXT[] := '{}';
  v_total_qi BIGINT := 0;
  v_total_stones BIGINT := 0;
  v_d_qi BIGINT;
  v_d_stones BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  IF NOT EXISTS (
    SELECT 1 FROM public.sync_locks
    WHERE lock_key = 'sync:timestripe'
      AND owner_id = p_lock_owner_id
      AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'SYNC_IN_PROGRESS'));
  END IF;

  -- Write-once merge: existing keys in timestripe_space_baselines ALWAYS win
  IF p_new_space_baselines IS NOT NULL AND jsonb_typeof(p_new_space_baselines) = 'object' THEN
    UPDATE public.account_state
    SET timestripe_space_baselines = p_new_space_baselines || timestripe_space_baselines,
        updated_at = now()
    WHERE id = 1;
  END IF;

  FOR v_op IN SELECT value FROM jsonb_array_elements(COALESCE(p_goal_ops, '[]'::jsonb))
  LOOP
    v_goal_id := NULLIF(btrim(COALESCE(v_op ->> 'goal_id', '')), '');
    IF v_goal_id IS NULL OR v_goal_id = ANY(v_seen_ids) THEN
      CONTINUE;
    END IF;
    v_seen_ids := array_append(v_seen_ids, v_goal_id);

    v_d_qi := COALESCE((v_op ->> 'qi_delta')::BIGINT, 0);
    v_d_stones := COALESCE((v_op ->> 'stone_delta')::BIGINT, 0);

    INSERT INTO public.timestripe_goals_state (
      goal_id, space_id, title, horizon, status, first_credited_at,
      settings_version_id, dao_heart_bonus_pct, credited_qi, credited_stones, net_qi, net_stones, updated_at
    )
    VALUES (
      v_goal_id,
      v_op ->> 'space_id',
      v_op ->> 'title',
      v_op ->> 'horizon',
      v_op ->> 'status',
      NULLIF(v_op ->> 'first_credited_at', '')::TIMESTAMPTZ,
      NULLIF(v_op ->> 'settings_version_id', '')::BIGINT,
      COALESCE((v_op ->> 'dao_heart_bonus_pct')::NUMERIC, 0),
      COALESCE((v_op ->> 'credited_qi')::BIGINT, 0),
      COALESCE((v_op ->> 'credited_stones')::BIGINT, 0),
      COALESCE((v_op ->> 'net_qi')::BIGINT, 0),
      COALESCE((v_op ->> 'net_stones')::BIGINT, 0),
      now()
    )
    ON CONFLICT (goal_id) DO UPDATE
    SET title = EXCLUDED.title,
        horizon = EXCLUDED.horizon,
        status = EXCLUDED.status,
        first_credited_at = COALESCE(public.timestripe_goals_state.first_credited_at, EXCLUDED.first_credited_at),
        settings_version_id = COALESCE(public.timestripe_goals_state.settings_version_id, EXCLUDED.settings_version_id),
        dao_heart_bonus_pct = COALESCE(public.timestripe_goals_state.dao_heart_bonus_pct, EXCLUDED.dao_heart_bonus_pct),
        credited_qi = CASE WHEN public.timestripe_goals_state.first_credited_at IS NOT NULL THEN public.timestripe_goals_state.credited_qi ELSE EXCLUDED.credited_qi END,
        credited_stones = CASE WHEN public.timestripe_goals_state.first_credited_at IS NOT NULL THEN public.timestripe_goals_state.credited_stones ELSE EXCLUDED.credited_stones END,
        net_qi = EXCLUDED.net_qi,
        net_stones = EXCLUDED.net_stones,
        updated_at = now();

    IF v_d_qi <> 0 OR v_d_stones <> 0 THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
      )
      VALUES (
        'timestripe',
        v_goal_id,
        v_op ->> 'ledger_kind',
        v_d_qi,
        v_d_stones,
        0,
        (v_op ->> 'effective_date')::DATE,
        v_op ->> 'title',
        jsonb_build_object('space_id', v_op ->> 'space_id', 'horizon', v_op ->> 'horizon')
      );
      v_total_qi := v_total_qi + v_d_qi;
      v_total_stones := v_total_stones + v_d_stones;
    END IF;
  END LOOP;

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('qiDelta', v_total_qi, 'stoneDelta', v_total_stones));
END;
$$;

-- ============================================================================
-- 3. Historical Vault Reward Verification Resilient to Realm Customization (B-04)
--    Preserves Migration 0017 adjustments ledger parity verbatim.
-- ============================================================================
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
    CROSS JOIN LATERAL (
      SELECT
        COALESCE(
          CASE
            WHEN (e.payload#>>'{pricing,realmGap}') ~ '^[1-9][0-9]{0,14}$'
              AND (NOT (e.payload->'pricing' ? 'rank') OR (e.payload#>>'{pricing,rank}') = sc.realm_rank::text)
            THEN (e.payload#>>'{pricing,realmGap}')::bigint
          END,
          sc.realm_gap
        ) AS eff_gap,
        COALESCE(
          CASE
            WHEN (e.payload#>>'{pricing,iwLevels}') ~ '^[0-9]{1,2}$'
            THEN LEAST(30, (e.payload#>>'{pricing,iwLevels}')::int)
          END,
          sc.iw_levels
        ) AS eff_iw
    ) snap
    CROSS JOIN LATERAL internal.inner_demon_compute_payout(
      r.config->'crisis', COALESCE(r.config->>'qi_unit', 'fixed'),
      COALESCE((r.config->>'essence_scaled')::boolean, false), 1, snap.eff_gap, snap.eff_iw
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

  IF EXISTS(
    SELECT FROM internal.inner_demon_buckets b
    JOIN internal.inner_demon_rules r ON r.habit_id = b.habit_id AND r.rev = b.rule_rev
    LEFT JOIN internal.inner_demon_milestones m ON m.habit_id = b.habit_id AND m.rev = b.rule_rev AND m.day_no = b.day_no
    CROSS JOIN LATERAL internal.inner_demon_scaling_at(b.due_at) sc
    CROSS JOIN LATERAL (
      SELECT
        COALESCE(
          CASE
            WHEN (b.pricing_json->>'realmGap') ~ '^[1-9][0-9]{0,14}$'
              AND (NOT (b.pricing_json ? 'rank') OR (b.pricing_json->>'rank') = sc.realm_rank::text)
            THEN (b.pricing_json->>'realmGap')::bigint
          END,
          sc.realm_gap
        ) AS eff_gap,
        COALESCE(
          CASE
            WHEN (b.pricing_json->>'iwLevels') ~ '^[0-9]{1,2}$'
            THEN LEAST(30, (b.pricing_json->>'iwLevels')::int)
          END,
          sc.iw_levels
        ) AS eff_iw
    ) snap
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
      COALESCE((r.config->>'essence_scaled')::boolean, false), calc.factor, snap.eff_gap, snap.eff_iw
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
  OR EXISTS(
    WITH bucket_sums AS (
      SELECT b.ledger_id,
        sum(x.minted_qi) AS q,
        sum(x.minted_stones) AS s,
        sum(x.minted_essence) AS e,
        sum(x.minted_contribution) AS c
      FROM internal.inner_demon_buckets b
      JOIN internal.inner_demon_bucket_settlements x ON x.bucket_id = b.id
      WHERE b.ledger_id IS NOT NULL
      GROUP BY b.ledger_id
    ), adj_sums AS (
      SELECT a.ledger_id,
        sum(a.qi_delta) AS q,
        sum(a.stone_delta) AS s,
        sum(a.essence_delta) AS e,
        sum(a.contribution_delta) AS c
      FROM internal.inner_demon_adjustments a
      GROUP BY a.ledger_id
    ), all_lids AS (
      SELECT ledger_id FROM bucket_sums
      UNION
      SELECT ledger_id FROM adj_sums
    )
    SELECT 1
    FROM all_lids al
    JOIN public.ledger_entries l ON l.id = al.ledger_id
    LEFT JOIN bucket_sums bs ON bs.ledger_id = al.ledger_id
    LEFT JOIN adj_sums ad ON ad.ledger_id = al.ledger_id
    WHERE l.kind <> 'inner_balance' OR l.title <> 'ثبات ختم داخلي'
      OR (l.qi_delta, l.stone_delta, l.essence_delta, l.contribution_delta) IS DISTINCT FROM (
        coalesce(bs.q, 0) + coalesce(ad.q, 0),
        coalesce(bs.s, 0) + coalesce(ad.s, 0),
        coalesce(bs.e, 0) + coalesce(ad.e, 0),
        coalesce(bs.c, 0) + coalesce(ad.c, 0)
      )
  )
  THEN RAISE EXCEPTION 'INVALID_BUCKET'; END IF;
END $$;

-- ============================================================================
-- 4. Fresh-DB Restore Fix on public.rpc_restore_backup (B-01)
--    Allows restoring over a completely untouched Migration 0014 seed baseline
--    while strictly rejecting any workspace with real user data.
-- ============================================================================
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
  v_vault_has_user_data BOOLEAN := false;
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

  -- Distinguish untouched Migration 0014 seed-only habits from real user Vault activity.
  v_vault_has_user_data :=
    EXISTS(SELECT 1 FROM internal.inner_demon_events)
    OR EXISTS(SELECT 1 FROM internal.inner_demon_crises)
    OR EXISTS(SELECT 1 FROM internal.inner_demon_wounds)
    OR EXISTS(SELECT 1 FROM internal.inner_demon_offsets)
    OR EXISTS(SELECT 1 FROM internal.inner_demon_bucket_settlements)
    OR EXISTS(SELECT 1 FROM internal.inner_demon_offset_apps)
    OR EXISTS(SELECT 1 FROM internal.inner_demon_adjustments)
    OR EXISTS(SELECT 1 FROM internal.inner_demon_buckets WHERE claimed_at IS NOT NULL OR voided_at IS NOT NULL)
    OR EXISTS(
      SELECT 1 FROM internal.inner_demon_habits
      WHERE revision <> 1
         OR archived_at IS NOT NULL
         OR reasons <> '[]'::jsonb
         OR title NOT IN ('one alpha', '6', 'overthinking', 'anime and manga', 'music')
    )
    OR EXISTS(SELECT 1 FROM internal.inner_demon_rules WHERE rev <> 1)
    OR (SELECT count(*) FROM internal.inner_demon_habits) > 5;

  IF v_vault_has_user_data
     OR EXISTS(SELECT FROM internal.inner_demon_receipts)
     OR EXISTS(SELECT FROM internal.inner_demon_pending)
     OR EXISTS(
       SELECT FROM internal.inner_demon_preferences
       WHERE revision <> 1 OR covenant OR whisper
          OR COALESCE(view_mode, 'cards') <> 'cards'
          OR COALESCE(habit_order, '[]'::jsonb) <> '[]'::jsonb
     )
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

  -- Cleanly clear untouched Migration 0014 starter seed rows on fresh DB before restore.
  IF EXISTS(SELECT 1 FROM internal.inner_demon_habits) THEN
    DELETE FROM internal.inner_demon_buckets WHERE true;
    DELETE FROM internal.inner_demon_streaks WHERE true;
    DELETE FROM internal.inner_demon_milestones WHERE true;
    DELETE FROM internal.inner_demon_rules WHERE true;
    DELETE FROM internal.inner_demon_habits WHERE true;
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

-- ============================================================================
-- 5. Strict ACLs & Zero-Overload Assertion
-- ============================================================================
REVOKE ALL ON FUNCTION public.rpc_seed_owner_password_if_missing(TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_seed_owner_password_if_missing(TEXT) TO service_role;

REVOKE ALL ON FUNCTION public.rpc_apply_timestripe_sync(TEXT, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_apply_timestripe_sync(TEXT, JSONB, JSONB) TO service_role;

REVOKE ALL ON FUNCTION internal.inner_demon_verify_import() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_restore_backup(JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_restore_backup(JSONB) TO service_role;

DO $$
BEGIN
  IF EXISTS (
    SELECT pronamespace, proname
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE (n.nspname = 'internal') OR (n.nspname = 'public' AND p.proname LIKE 'rpc_%')
    GROUP BY pronamespace, proname
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'RPC_OR_INTERNAL_OVERLOAD_DETECTED';
  END IF;
END $$;
