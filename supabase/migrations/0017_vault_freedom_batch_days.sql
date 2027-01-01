-- Cultivation Tracker — Migration 0017
-- Vault Seals Freedom (Edit/Delete Events & TrackedAt), Multi-Seal Batch Relapse,
-- Minute Precision, Last-Relapse Quick Reuse & 15-Day Lossless Vault History.
--
-- Invariants preserved:
-- - Zero DROP statements; explicit WHERE on every UPDATE/DELETE (ADR-001).
-- - Zero RPC/internal function overloads.
-- - Single SQL Authority under pg_advisory_xact_lock(hashtext('cultivation_ledger_write')).
-- - Append-only public.ledger_entries obeying wave3_mask, wave3_exchange, contribution_delta >= 0.
-- - Preserves Migration 0016 viewMode, habitOrder, custom habit_order sorting, and op='layout' verbatim.
-- - Full Backup v2 export/restore compatibility (both pre-0017 and post-0017 archives).

-- 1. Ledger adjustment ledger for deleted/reconciled claimed buckets so Backup v2 ledger sums remain exact.
CREATE TABLE IF NOT EXISTS internal.inner_demon_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id bigint NOT NULL REFERENCES public.ledger_entries(id),
  qi_delta bigint NOT NULL DEFAULT 0,
  stone_delta bigint NOT NULL DEFAULT 0,
  essence_delta bigint NOT NULL DEFAULT 0,
  contribution_delta bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inner_demon_adjustments_ledger
  ON internal.inner_demon_adjustments(ledger_id);

ALTER TABLE internal.inner_demon_adjustments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE internal.inner_demon_adjustments FROM PUBLIC, anon, authenticated, service_role;

-- 2. Net compensating ledger helper obeying wave3_mask, wave3_exchange, and contribution_delta >= 0.
-- Splits mixed-sign deltas into a purely positive ('ثبات ختم داخلي') row and a purely negative
-- ('تصدّع ختم داخلي') row so public ledger earn/spend filters and CHECK constraints stay 100% exact.
CREATE OR REPLACE FUNCTION internal.inner_demon_post_net(
  p_at timestamptz,
  p_qi bigint,
  p_stones bigint,
  p_essence bigint,
  p_contribution bigint DEFAULT 0
) RETURNS bigint
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  pos_q bigint := GREATEST(0::bigint, COALESCE(p_qi, 0));
  pos_s bigint := GREATEST(0::bigint, COALESCE(p_stones, 0));
  pos_e bigint := GREATEST(0::bigint, COALESCE(p_essence, 0));
  pos_c bigint := GREATEST(0::bigint, COALESCE(p_contribution, 0));
  neg_q bigint := LEAST(0::bigint, COALESCE(p_qi, 0));
  neg_s bigint := LEAST(0::bigint, COALESCE(p_stones, 0));
  neg_e bigint := LEAST(0::bigint, COALESCE(p_essence, 0));
  lid bigint := NULL;
BEGIN
  IF COALESCE(p_contribution, 0) < 0 THEN
    RAISE EXCEPTION 'NEGATIVE_CONTRIBUTION_FORBIDDEN';
  END IF;
  IF pos_q > 0 OR pos_s > 0 OR pos_e > 0 OR pos_c > 0 THEN
    lid := internal.inner_demon_post(p_at, 'ثبات ختم داخلي', pos_q, pos_s, pos_e, pos_c);
  END IF;
  IF neg_q < 0 OR neg_s < 0 OR neg_e < 0 THEN
    lid := internal.inner_demon_post(p_at, 'تصدّع ختم داخلي', neg_q, neg_s, neg_e, 0);
  END IF;
  RETURN lid;
END $$;

-- 3. Update inner_demon_stats to expose trackedAt alongside existing fields.
CREATE OR REPLACE FUNCTION internal.inner_demon_stats(p_habit_id uuid, p_month date, p_at timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  h internal.inner_demon_habits; t timestamptz; today date; first_day date; grid date; first_tracked date; last_tracked date;
  calendar jsonb; metrics jsonb; summary jsonb; pending jsonb; oldest timestamptz; timer jsonb; rules jsonb;
BEGIN
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = p_habit_id;
  t := coalesce(h.archived_at, p_at);
  today := (p_at AT TIME ZONE h.zone)::date;
  first_day := date_trunc('month', coalesce(p_month, today)::timestamp)::date;
  grid := first_day - extract(dow FROM first_day)::int;
  first_tracked := (h.tracked_at AT TIME ZONE h.zone)::date;
  last_tracked := (t AT TIME ZONE h.zone)::date;
  WITH counts AS (
    SELECT (occurred_at AT TIME ZONE h.zone)::date d,
      count(*) FILTER (WHERE kind = 'relapse') relapse,
      count(*) FILTER (WHERE kind = 'near') near_count,
      count(*) FILTER (WHERE kind IN ('resist', 'offline_resist')) resisted
    FROM internal.inner_demon_events WHERE habit_id = h.id GROUP BY 1
  ), dates AS (
    SELECT d, greatest(h.tracked_at, l) a, least(t, u) b, extract(epoch FROM (u - l)) duration
    FROM generate_series(0, greatest(0, last_tracked - first_tracked)) i
    CROSS JOIN LATERAL (SELECT first_tracked + i d) day1
    CROSS JOIN LATERAL (SELECT d::timestamp AT TIME ZONE h.zone l, (d + 1)::timestamp AT TIME ZONE h.zone u) bounds
    WHERE NOT EXISTS (SELECT FROM counts WHERE counts.d = day1.d AND relapse > 0)
  ), schedule AS (
    SELECT starts_at, lead(starts_at, 1, t) OVER (ORDER BY starts_at) ends_at, config->'savings' money
    FROM internal.inner_demon_rules WHERE habit_id = h.id
  ), savings AS (
    SELECT round(sum((money->>'minorUnitsPerDay')::numeric * f)) minor,
      round(sum((money->>'minutesPerDay')::numeric * f)) minutes
    FROM dates JOIN schedule ON starts_at < b AND ends_at > a
    CROSS JOIN LATERAL (SELECT extract(epoch FROM (least(b, ends_at) - greatest(a, starts_at))) / nullif(duration, 0) f) x
  ), clean AS (
    SELECT coalesce(sum(extract(epoch FROM (b - a))), 0) seconds,
      coalesce(sum(extract(epoch FROM (b - a))) FILTER (WHERE d >= first_day AND d < first_day + interval '1 month'), 0) month_seconds
    FROM dates
  )
  SELECT (SELECT jsonb_agg(jsonb_build_object(
    'date', d,
    'provisional', d = today AND h.archived_at IS NULL,
    'state', CASE
      WHEN d < first_day OR d >= first_day + interval '1 month' THEN 'blank'
      WHEN d > today THEN 'future'
      WHEN d < first_tracked OR d > last_tracked THEN 'blank'
      WHEN relapse > 0 THEN 'relapse'
      WHEN near_count > 0 THEN 'near'
      WHEN resisted > 0 THEN 'resisted'
      ELSE 'clean'
    END,
    'counts', jsonb_build_object('relapse', coalesce(relapse, 0), 'near', coalesce(near_count, 0), 'resisted', coalesce(resisted, 0))
  ) ORDER BY d) FROM (SELECT grid + i d FROM generate_series(0, 41) i) g LEFT JOIN counts USING (d)),
  jsonb_build_object(
    'cleanSeconds', seconds,
    'cleanRate', 100 * seconds / nullif(extract(epoch FROM (t - h.tracked_at)), 0),
    'monthCleanSeconds', month_seconds,
    'savedMinor', minor,
    'savedMinutes', minutes
  )
  INTO calendar, metrics FROM clean, savings;

  SELECT jsonb_build_object(
    'streakStartedAt', max(streak_started_at),
    'bestSeconds', max(extract(epoch FROM (coalesce(ended_at, t) - streak_started_at))),
    'liveSeconds', extract(epoch FROM (t - max(streak_started_at) FILTER (WHERE ended_at IS NULL))),
    'averageSeconds', avg(extract(epoch FROM (ended_at - streak_started_at))) FILTER (WHERE end_kind = 'relapse')
  )
  INTO summary FROM internal.inner_demon_streaks WHERE habit_id = h.id;

  SELECT internal.inner_demon_vector(sum(qi), sum(stones), sum(essence), sum(contribution)), min(due_at)
  INTO pending, oldest
  FROM internal.inner_demon_buckets
  WHERE habit_id = h.id AND claimed_at IS NULL AND voided_at IS NULL AND qi + stones + essence + contribution > 0;

  SELECT jsonb_build_object('id', id, 'startedAt', started_at, 'dueAt', due_at, 'state', state)
  INTO timer FROM internal.inner_demon_crises WHERE habit_id = h.id AND state = 'running';

  SELECT config INTO rules FROM internal.inner_demon_rules WHERE habit_id = h.id ORDER BY starts_at DESC LIMIT 1;

  RETURN jsonb_build_object('days', calendar, 'stats', metrics || summary || jsonb_build_object(
    'id', h.id, 'revision', h.revision, 'title', h.title, 'reasons', h.reasons, 'zone', h.zone,
    'trackedAt', h.tracked_at, 'archivedAt', h.archived_at,
    'rules', rules, 'pending', pending, 'oldestDueAt', oldest, 'crisis', timer
  ));
END $$;

-- 4. Update inner_demon_edit: create new seals at minute precision (date_trunc('minute', t)).
CREATE OR REPLACE FUNCTION internal.inner_demon_edit(p jsonb, t timestamptz) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  pref internal.inner_demon_preferences;
  h internal.inner_demon_habits;
  existing_pending internal.inner_demon_pending;
  op text := p->>'op';
  draft jsonb := p->'value';
  rules jsonb := draft->'rules';
  old jsonb;
  immediate jsonb;
  expected bigint := (p->>'expectedRev')::bigint;
  target1 text := coalesce(p->>'target', p->>'habitId');
  revision1 bigint;
  state1 text := 'applied';
  due timestamptz;
  desired boolean := (p->>'covenant')::boolean;
  t_min timestamptz := date_trunc('minute', t);
BEGIN
  SELECT * INTO pref FROM internal.inner_demon_preferences WHERE id = 1 FOR UPDATE;
  IF op IN ('create', 'edit') THEN
    IF NOT coalesce(
      jsonb_typeof(draft->'title') = 'string'
      AND internal.inner_demon_text(draft->>'title', 100)
      AND jsonb_typeof(draft->'reasons') = 'array'
      AND NOT EXISTS (
        SELECT FROM jsonb_array_elements(draft->'reasons') x
        WHERE jsonb_typeof(x) <> 'string' OR NOT internal.inner_demon_text(x#>>'{}', 200)
      ),
      false
    ) THEN
      RAISE EXCEPTION 'INVALID_DRAFT';
    END IF;
    PERFORM internal.inner_demon_validate(rules);
  END IF;
  IF op = 'preferences' THEN target1 := 'covenant'; END IF;

  IF op = 'create' THEN
    INSERT INTO internal.inner_demon_habits(title, reasons, tracked_at, zone)
      SELECT draft->>'title', draft->'reasons', t_min, zone FROM internal.wave3_clock(t)
      RETURNING * INTO h;
    target1 := h.id::text;
    revision1 := h.revision;
    PERFORM internal.inner_demon_append(h.id, t_min, rules);
    INSERT INTO internal.inner_demon_streaks(habit_id, streak_started_at) VALUES (h.id, t_min);
  ELSIF target1 = 'covenant' AND op IN ('preferences', 'cancel') THEN
    IF expected IS DISTINCT FROM pref.revision THEN RAISE SQLSTATE 'PT410'; END IF;
    IF op = 'cancel' THEN
      DELETE FROM internal.inner_demon_pending WHERE target = 'covenant';
      IF NOT FOUND THEN RAISE SQLSTATE 'PT410'; END IF;
    ELSE
      IF pref.covenant AND NOT desired THEN
        due := t + interval '24 hours';
        INSERT INTO internal.inner_demon_pending
          VALUES ('covenant', pref.covenant_revision, '{"covenant":false}', t, due)
          ON CONFLICT (target) DO NOTHING;
        SELECT due_at INTO due FROM internal.inner_demon_pending WHERE target = 'covenant';
        state1 := CASE WHEN pref.whisper <> (p->>'whisper')::boolean THEN 'mixed' ELSE 'pending' END;
      END IF;
      UPDATE internal.inner_demon_preferences
        SET whisper = (p->>'whisper')::boolean,
            covenant = covenant OR desired,
            covenant_revision = covenant_revision + (NOT covenant AND desired)::int
        WHERE id = 1;
    END IF;
    UPDATE internal.inner_demon_preferences
      SET revision = revision + 1
      WHERE id = 1
      RETURNING revision INTO revision1;
  ELSE
    SELECT * INTO STRICT h
      FROM internal.inner_demon_habits
      WHERE id = target1::uuid AND archived_at IS NULL
      FOR UPDATE;
    IF expected IS DISTINCT FROM h.revision THEN RAISE SQLSTATE 'PT410'; END IF;
    PERFORM internal.inner_demon_accrue(h.id, t);

    IF op = 'cancel' THEN
      DELETE FROM internal.inner_demon_pending WHERE target = target1;
      IF NOT FOUND THEN RAISE SQLSTATE 'PT410'; END IF;
      UPDATE internal.inner_demon_habits
        SET revision = revision + 1
        WHERE id = h.id
        RETURNING revision INTO revision1;
    ELSIF op = 'archive' THEN
      DELETE FROM internal.inner_demon_pending WHERE target = target1;
      UPDATE internal.inner_demon_habits
        SET revision = revision + 1, archived_at = t
        WHERE id = h.id
        RETURNING revision INTO revision1;
      UPDATE internal.inner_demon_streaks
        SET ended_at = t, end_kind = 'archive'
        WHERE habit_id = h.id AND ended_at IS NULL;
      UPDATE internal.inner_demon_crises
        SET state = 'cancelled'
        WHERE habit_id = h.id AND state = 'running';
    ELSIF op = 'edit' THEN
      SELECT config INTO old
        FROM internal.inner_demon_rules
        WHERE habit_id = h.id
        ORDER BY starts_at DESC
        LIMIT 1;
      UPDATE internal.inner_demon_habits
        SET revision = revision + 1, title = draft->>'title', reasons = draft->'reasons'
        WHERE id = h.id
        RETURNING revision INTO revision1;

      IF (rules - 'savings') = (old - 'savings') THEN
        UPDATE internal.inner_demon_pending
          SET base_rev = revision1,
              candidate = jsonb_set(candidate, '{savings}', rules->'savings')
          WHERE target = target1 AND base_rev = h.revision;
        IF rules <> old THEN
          PERFORM internal.inner_demon_append(h.id, t, rules);
        END IF;
      ELSIF pref.covenant AND internal.inner_demon_looser(old, rules) THEN
        immediate := internal.inner_demon_tighten(old, rules);
        SELECT * INTO existing_pending
          FROM internal.inner_demon_pending
          WHERE target = target1
          FOR UPDATE;
        IF FOUND
          AND existing_pending.base_rev = h.revision
          AND (existing_pending.candidate - 'savings') = (rules - 'savings')
        THEN
          due := existing_pending.due_at;
          UPDATE internal.inner_demon_pending
            SET base_rev = revision1, candidate = rules
            WHERE target = target1;
        ELSE
          due := t + interval '24 hours';
          INSERT INTO internal.inner_demon_pending(target, base_rev, candidate, queued_at, due_at)
            VALUES (target1, revision1, rules, t, due)
            ON CONFLICT (target) DO UPDATE
              SET base_rev = EXCLUDED.base_rev,
                  candidate = EXCLUDED.candidate,
                  queued_at = EXCLUDED.queued_at,
                  due_at = EXCLUDED.due_at;
        END IF;
        state1 := CASE
          WHEN (h.title, h.reasons) IS DISTINCT FROM (draft->>'title', draft->'reasons')
            OR immediate <> old
          THEN 'mixed'
          ELSE 'pending'
        END;
        IF immediate <> old THEN
          PERFORM internal.inner_demon_append(h.id, t, immediate);
        END IF;
      ELSE
        DELETE FROM internal.inner_demon_pending WHERE target = target1;
        IF rules <> old THEN
          PERFORM internal.inner_demon_append(h.id, t, rules);
        END IF;
      END IF;
    ELSE
      RAISE EXCEPTION 'UNKNOWN_OP';
    END IF;
  END IF;

  RETURN jsonb_build_object('rev', revision1, 'target', target1, 'state', state1, 'dueAt', due);
END $$;

-- 5. Single-step penalty helper (distinct name, zero overloads, zero GUCs).
-- Aligns near (>= streak_started_at with same-minute legacy snap) vs relapse (> streak_started_at).
-- Used by both inner_demon_penalty_batch and inner_demon_edit_event.
CREATE OR REPLACE FUNCTION internal.inner_demon_penalty_step(
  p_value jsonb,
  p_at timestamptz,
  p_apply boolean,
  p_check_rev boolean,
  p_allow_closed_near boolean DEFAULT false
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v jsonb := p_value;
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
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = (v->>'habitId')::uuid AND archived_at IS NULL FOR UPDATE;
  t := internal.inner_demon_instant(v->>'occurredAt', h.zone, (v->>'offsetMinutes')::int);

  IF v->>'kind' NOT IN ('near', 'relapse') OR (NOT reset_run AND NOT internal.shop_number(v->'percent', 1, 100)) THEN
    RAISE EXCEPTION 'INVALID_TIME';
  END IF;

  IF NOT reset_run AND p_allow_closed_near THEN
    -- Locate the matching streak containing t (live or historical closed streak)
    SELECT * INTO run
    FROM internal.inner_demon_streaks
    WHERE habit_id = h.id
      AND (streak_started_at <= t OR (date_trunc('minute', t) = date_trunc('minute', streak_started_at) AND streak_started_at <= p_at))
      AND (ended_at IS NULL OR t < ended_at)
    ORDER BY streak_started_at DESC
    LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;
  ELSE
    SELECT * INTO STRICT run FROM internal.inner_demon_streaks WHERE habit_id = h.id AND ended_at IS NULL;
  END IF;

  -- Legacy non-zero-second streak_started_at snap for same-minute 'near' slips
  IF NOT reset_run AND t < run.streak_started_at
     AND date_trunc('minute', t) = date_trunc('minute', run.streak_started_at)
     AND run.streak_started_at <= p_at THEN
    t := run.streak_started_at;
  END IF;

  IF t > p_at OR t < run.streak_started_at OR (reset_run AND t = run.streak_started_at)
     OR (run.ended_at IS NOT NULL AND t >= run.ended_at) THEN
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

  IF p_check_rev AND h.revision IS DISTINCT FROM (v->>'expectedRev')::int THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = jsonb_build_object('error', 'PREVIEW_CHANGED', 'preview', preview, 'revision', h.revision)::text;
  END IF;

  IF NOT p_apply THEN
    RETURN jsonb_build_object('preview', preview, 'revision', h.revision, 'eventId', NULL);
  END IF;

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
  RETURN jsonb_build_object('preview', preview, 'revision', rev1, 'eventId', eid);
END $$;

-- Keep single-seal inner_demon_penalty aligned with same-minute near snap & boundary check.
CREATE OR REPLACE FUNCTION internal.inner_demon_penalty(p_command jsonb, p_at timestamptz, p_apply boolean) RETURNS jsonb
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v jsonb := p_command->'value';
  sim jsonb;
  preview jsonb;
  res jsonb;
BEGIN
  sim := internal.inner_demon_penalty_step(v, p_at, false, true, false);
  preview := sim->'preview';
  IF p_apply AND (preview->>'digest') IS DISTINCT FROM (p_command->>'digest') THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = jsonb_build_object('error', 'PREVIEW_CHANGED', 'preview', preview, 'revision', (sim->>'revision')::int)::text;
  END IF;
  IF NOT p_apply THEN
    RETURN preview;
  END IF;
  res := internal.inner_demon_penalty_step(v, p_at, true, true, false);
  RETURN jsonb_build_object('applied', res->'preview', 'revision', (res->>'revision')::int);
END $$;

-- 6. Atomic multi-seal batch penalty (preview + apply) with deterministic digest (C7) & unified PT409 shape.
CREATE OR REPLACE FUNCTION internal.inner_demon_penalty_batch(
  p_command jsonb,
  p_at timestamptz,
  p_apply boolean
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  raw_items jsonb := p_command->'items';
  item jsonb;
  n_items int;
  seen_ids uuid[] := '{}';
  pre_state jsonb;
  pre_revs jsonb := '{}'::jsonb;
  rev_mismatch boolean := false;
  sim_items jsonb := '[]'::jsonb;
  econ_items jsonb := '[]'::jsonb;
  step_res jsonb;
  p jsonb;
  tot_loss_q bigint := 0;
  tot_loss_s bigint := 0;
  tot_rev_q bigint := 0;
  tot_rev_s bigint := 0;
  tot_rev_e bigint := 0;
  tot_wound numeric := 0;
  last_after_q bigint := 0;
  last_after_s bigint := 0;
  last_floor_q bigint := 0;
  combined jsonb;
  batch_digest text;
  batch_preview jsonb;
  applied_items jsonb := '[]'::jsonb;
  new_revs jsonb := '{}'::jsonb;
  h_rec record;
  a public.account_state;
  c record;
  offsets_snap jsonb;
  sc record;
BEGIN
  IF jsonb_typeof(raw_items) <> 'array' THEN RAISE EXCEPTION 'INVALID_BATCH'; END IF;
  n_items := jsonb_array_length(raw_items);
  IF n_items < 1 OR n_items > 20 THEN RAISE EXCEPTION 'INVALID_BATCH'; END IF;

  -- Capture deterministic pre-mutation state snapshot BEFORE any simulation (no simulation UUIDs in digest).
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  SELECT * INTO c FROM internal.wave3_clock(p_at);
  SELECT * INTO sc FROM internal.inner_demon_scaling_at(p_at);
  SELECT coalesce(jsonb_agg(jsonb_build_object('e', o.event_id, 'q', o.qi, 'es', o.essence, 'c', o.contribution) ORDER BY o.event_id), '[]'::jsonb)
    INTO offsets_snap
    FROM internal.inner_demon_offsets o
    WHERE o.qi + o.essence + o.contribution > 0;

  FOR item IN SELECT value FROM jsonb_array_elements(raw_items) LOOP
    IF (item->>'habitId')::uuid = ANY(seen_ids) THEN
      RAISE EXCEPTION 'DUPLICATE_HABIT_IN_BATCH';
    END IF;
    seen_ids := array_append(seen_ids, (item->>'habitId')::uuid);

    SELECT h.id, h.revision, s.id AS streak_id
      INTO STRICT h_rec
      FROM internal.inner_demon_habits h
      JOIN internal.inner_demon_streaks s ON s.habit_id = h.id AND s.ended_at IS NULL
      WHERE h.id = (item->>'habitId')::uuid AND h.archived_at IS NULL
      FOR UPDATE OF h;

    pre_revs := pre_revs || jsonb_build_object(h_rec.id::text, h_rec.revision);
    IF h_rec.revision IS DISTINCT FROM (item->>'expectedRev')::int THEN
      rev_mismatch := true;
    END IF;
  END LOOP;

  pre_state := jsonb_build_object(
    'rank', a.current_realm_rank, 'gap', sc.realm_gap, 'qi', a.cumulative_qi, 'stones', a.stone_balance,
    'essence', a.world_essence, 'contrib', a.sect_contribution, 'committed', a.sect_committed,
    'effectsRev', a.effects_revision, 'offsets', offsets_snap, 'revs', pre_revs,
    'wound', internal.inner_demon_wound(p_at), 'heartBonus', internal.inner_demon_heart_bonus(c.today),
    'today', c.today
  );

  -- Run full sequential simulation inside a rolled-back subtransaction so each seal sees prior deductions.
  BEGIN
    FOR item IN SELECT value FROM jsonb_array_elements(raw_items) LOOP
      step_res := internal.inner_demon_penalty_step(item, p_at, true, false, false);
      p := step_res->'preview';
      sim_items := sim_items || jsonb_build_array(jsonb_build_object(
        'habitId', item->>'habitId',
        'revision', (pre_revs->>(item->>'habitId'))::int,
        'preview', p
      ));
      econ_items := econ_items || jsonb_build_array(jsonb_build_object(
        'input', item - 'expectedRev',
        'loss', p->'loss',
        'reversal', p->'reversal',
        'carry', p->'carry',
        'reopened', p->'reopened',
        'voided', p->'voided',
        'afterQi', p->'afterQi',
        'afterStones', p->'afterStones',
        'wound', p->'wound',
        'newStart', p->'newStart'
      ));
      tot_loss_q := tot_loss_q + (p#>>'{loss,qi}')::bigint;
      tot_loss_s := tot_loss_s + (p#>>'{loss,stones}')::bigint;
      tot_rev_q := tot_rev_q + (p#>>'{reversal,qi}')::bigint;
      tot_rev_s := tot_rev_s + (p#>>'{reversal,stones}')::bigint;
      tot_rev_e := tot_rev_e + (p#>>'{reversal,essence}')::bigint;
      tot_wound := LEAST(25, tot_wound + COALESCE((p->>'wound')::numeric, 0));
      last_after_q := (p->>'afterQi')::bigint;
      last_after_s := (p->>'afterStones')::bigint;
      last_floor_q := (p->>'floorQi')::bigint;
    END LOOP;
    RAISE SQLSTATE 'PT200';
  EXCEPTION
    WHEN SQLSTATE 'PT200' THEN NULL;
  END;

  combined := jsonb_build_object(
    'totalLossQi', tot_loss_q,
    'totalLossStones', tot_loss_s,
    'totalReversalQi', tot_rev_q,
    'totalReversalStones', tot_rev_s,
    'totalReversalEssence', tot_rev_e,
    'totalWound', tot_wound,
    'afterQi', last_after_q,
    'afterStones', last_after_s,
    'floorQi', last_floor_q
  );

  batch_digest := internal.wave3_digest(jsonb_build_array(pre_state, econ_items, combined));
  batch_preview := jsonb_build_object(
    'items', sim_items,
    'combined', combined,
    'digest', batch_digest
  );

  IF rev_mismatch OR (p_apply AND batch_digest IS DISTINCT FROM (p_command->>'digest')) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = jsonb_build_object(
      'error', 'PREVIEW_CHANGED',
      'preview', batch_preview,
      'revisions', pre_revs
    )::text;
  END IF;

  IF NOT p_apply THEN
    RETURN batch_preview;
  END IF;

  -- Verified: apply sequentially atomically.
  FOR item IN SELECT value FROM jsonb_array_elements(raw_items) LOOP
    step_res := internal.inner_demon_penalty_step(item, p_at, true, false, false);
    applied_items := applied_items || jsonb_build_array(jsonb_build_object(
      'habitId', item->>'habitId',
      'revision', (step_res->>'revision')::int,
      'preview', step_res->'preview'
    ));
    new_revs := new_revs || jsonb_build_object(item->>'habitId', (step_res->>'revision')::int);
  END LOOP;

  RETURN jsonb_build_object(
    'applied', jsonb_build_object('items', applied_items, 'combined', combined, 'digest', batch_digest),
    'revisions', new_revs
  );
END $$;

-- 7. Full immediate event deletion (relapse / near / resist / offline_resist) — bypasses covenant.
-- Preserves C1 (DELETE S_next before reopening S_prev), C2 (DELETE S_next buckets before un-voiding S_prev),
-- C3 (partition B_rev by merged end), C4 (partition cross-habit offset_apps), C5 (grouped offset check),
-- C6 (skip zero-minted adjustments), and deterministic digest (B2).
CREATE OR REPLACE FUNCTION internal.inner_demon_delete_event_core(
  p_event_id uuid,
  p_at timestamptz,
  p_bump_rev boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  ev internal.inner_demon_events;
  h internal.inner_demon_habits;
  s_prev internal.inner_demon_streaks;
  s_next internal.inner_demon_streaks;
  l_ev public.ledger_entries;
  a public.account_state;
  cfg jsonb;
  floor_q bigint;
  available bigint;
  v_next_ended_at timestamptz;
  v_next_end_kind text;
  v_merged_end timestamptz;
  v_wound_removed numeric := 0;
  v_merged_streak boolean := false;
  v_net_q bigint := 0;
  v_net_s bigint := 0;
  v_net_e bigint := 0;
  v_net_c bigint := 0;
  v_ref_q bigint := 0;
  v_ref_s bigint := 0;
  v_ref_e bigint := 0;
  v_ref_c bigint := 0;
  v_claw_q bigint := 0;
  v_claw_s bigint := 0;
  v_claw_e bigint := 0;
  v_minted_next record;
  v_bn_q bigint := 0;
  v_bn_e bigint := 0;
  v_bn_c bigint := 0;
  v_be_q bigint := 0;
  v_be_e bigint := 0;
  v_be_c bigint := 0;
  v_bother_lid bigint;
  v_rev1 int;
  v_new_a public.account_state;
BEGIN
  SELECT * INTO STRICT ev FROM internal.inner_demon_events WHERE id = p_event_id FOR UPDATE;
  IF ev.kind NOT IN ('relapse', 'near', 'resist', 'offline_resist') THEN
    RAISE EXCEPTION 'EVENT_NOT_DELETABLE';
  END IF;
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = ev.habit_id AND archived_at IS NULL FOR UPDATE;
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT floor_qi INTO floor_q FROM internal.wave3_gap(a.current_realm_rank, coalesce((cfg#>>'{progression,realm_pacing_scale}')::numeric, 1));
  available := greatest(0, a.cumulative_qi - floor_q);

  SELECT coalesce(remaining, 0) INTO v_wound_removed FROM internal.inner_demon_wounds WHERE event_id = ev.id;
  v_wound_removed := coalesce(v_wound_removed, 0);

  IF ev.kind = 'near' THEN
    IF ev.ledger_id IS NOT NULL THEN
      SELECT * INTO STRICT l_ev FROM public.ledger_entries WHERE id = ev.ledger_id;
      v_ref_q := GREATEST(0::bigint, -l_ev.qi_delta);
      v_ref_s := GREATEST(0::bigint, -l_ev.stone_delta);
      v_ref_e := GREATEST(0::bigint, -l_ev.essence_delta);
      v_net_q := -l_ev.qi_delta;
      v_net_s := -l_ev.stone_delta;
      v_net_e := -l_ev.essence_delta;
      PERFORM internal.inner_demon_post_net(p_at, v_net_q, v_net_s, v_net_e, 0);
    END IF;
    DELETE FROM internal.inner_demon_events WHERE wound_event_id = ev.id;
    DELETE FROM internal.inner_demon_wounds WHERE event_id = ev.id;
    DELETE FROM internal.inner_demon_events WHERE id = ev.id;

  ELSIF ev.kind IN ('resist', 'offline_resist') THEN
    IF ev.ledger_id IS NOT NULL THEN
      SELECT * INTO STRICT l_ev FROM public.ledger_entries WHERE id = ev.ledger_id;
      IF l_ev.contribution_delta > 0 THEN
        RAISE SQLSTATE 'PT410';
      END IF;
      IF l_ev.qi_delta > available OR l_ev.essence_delta > a.world_essence THEN
        RAISE SQLSTATE 'PT410';
      END IF;
      v_claw_q := l_ev.qi_delta;
      v_claw_s := l_ev.stone_delta;
      v_claw_e := l_ev.essence_delta;
      v_net_q := -l_ev.qi_delta;
      v_net_s := -l_ev.stone_delta;
      v_net_e := -l_ev.essence_delta;
      PERFORM internal.inner_demon_post_net(p_at, v_net_q, v_net_s, v_net_e, 0);
    END IF;
    UPDATE internal.inner_demon_crises SET state = 'cancelled', event_id = NULL WHERE event_id = ev.id;
    DELETE FROM internal.inner_demon_events WHERE id = ev.id;

  ELSE
    -- ev.kind = 'relapse'
    v_merged_streak := true;
    SELECT * INTO STRICT s_prev FROM internal.inner_demon_streaks WHERE id = ev.streak_id FOR UPDATE;
    SELECT * INTO STRICT s_next
      FROM internal.inner_demon_streaks
      WHERE habit_id = h.id AND streak_started_at = ev.occurred_at
      FOR UPDATE;

    v_next_ended_at := s_next.ended_at;
    v_next_end_kind := s_next.end_kind;
    v_merged_end := COALESCE(v_next_ended_at, 'infinity'::timestamptz);

    -- Guard 1: block if a later relapse reversed claimed buckets on s_next
    IF EXISTS (
      SELECT 1 FROM internal.inner_demon_buckets b
      JOIN internal.inner_demon_bucket_settlements bs ON bs.bucket_id = b.id
      WHERE b.streak_id = s_next.id AND bs.reversed_by_event_id IS NOT NULL
    ) THEN
      RAISE SQLSTATE 'PT410';
    END IF;

    -- Guard 2 (C4): block if another habit consumed O_E and then reopened that app via its own backdated relapse
    IF EXISTS (
      SELECT 1 FROM internal.inner_demon_offset_apps oa
      JOIN internal.inner_demon_buckets b ON b.id = oa.bucket_id
      WHERE oa.offset_event_id = ev.id
        AND b.streak_id <> s_next.id
        AND oa.reopened_by_event_id IS NOT NULL
    ) THEN
      RAISE SQLSTATE 'PT410';
    END IF;

    -- Compute s_next claimed unreversed minted totals
    SELECT coalesce(sum(bs.minted_qi), 0)::bigint q, coalesce(sum(bs.minted_stones), 0)::bigint s,
      coalesce(sum(bs.minted_essence), 0)::bigint e, coalesce(sum(bs.minted_contribution), 0)::bigint c
    INTO v_minted_next
    FROM internal.inner_demon_buckets b
    JOIN internal.inner_demon_bucket_settlements bs ON bs.bucket_id = b.id
    WHERE b.streak_id = s_next.id AND b.voided_at IS NULL AND bs.reversed_by_event_id IS NULL;

    -- Guard 3: cannot post negative contribution_delta
    IF v_minted_next.c > 0 THEN
      RAISE SQLSTATE 'PT410';
    END IF;

    -- Guard 4 (C5): aggregate offset sufficiency check across released (s_next) + required (B_rev within v_merged_end)
    IF EXISTS (
      WITH released AS (
        SELECT oa.offset_event_id, sum(oa.qi) q, sum(oa.essence) e, sum(oa.contribution) c
        FROM internal.inner_demon_buckets b
        JOIN internal.inner_demon_offset_apps oa ON oa.bucket_id = b.id
        WHERE b.streak_id = s_next.id AND oa.reopened_by_event_id IS NULL AND oa.offset_event_id <> ev.id
        GROUP BY oa.offset_event_id
      ), required AS (
        SELECT oa.offset_event_id, sum(oa.qi) q, sum(oa.essence) e, sum(oa.contribution) c
        FROM internal.inner_demon_buckets b
        JOIN internal.inner_demon_offset_apps oa ON oa.bucket_id = b.id
        WHERE b.streak_id = s_prev.id AND b.due_at > ev.occurred_at AND b.due_at <= v_merged_end
          AND oa.reopened_by_event_id = ev.id
        GROUP BY oa.offset_event_id
      )
      SELECT 1
      FROM required rq
      JOIN internal.inner_demon_offsets o ON o.event_id = rq.offset_event_id
      LEFT JOIN released rl ON rl.offset_event_id = rq.offset_event_id
      WHERE o.qi + coalesce(rl.q, 0) < rq.q
         OR o.essence + coalesce(rl.e, 0) < rq.e
         OR o.contribution + coalesce(rl.c, 0) < rq.c
    ) THEN
      RAISE SQLSTATE 'PT410';
    END IF;

    -- Guard 5 (C3): if deleting a historical relapse where s_prev had claimed buckets AFTER v_merged_end,
    -- disallow if those out-of-bounds buckets would leave an offset mismatch (require deleting newer relapse first).
    IF v_next_ended_at IS NOT NULL AND EXISTS (
      SELECT 1 FROM internal.inner_demon_buckets b
      WHERE b.streak_id = s_prev.id AND b.due_at > v_merged_end AND b.claimed_at IS NOT NULL
    ) THEN
      RAISE SQLSTATE 'PT410';
    END IF;

    -- Calculate B_other (active cross-habit apps on O_E) partitioned by ledger_id NULL vs NOT NULL
    SELECT coalesce(sum(oa.qi), 0), coalesce(sum(oa.essence), 0), coalesce(sum(oa.contribution), 0)
    INTO v_bn_q, v_bn_e, v_bn_c
    FROM internal.inner_demon_offset_apps oa
    JOIN internal.inner_demon_buckets b ON b.id = oa.bucket_id
    WHERE oa.offset_event_id = ev.id AND b.streak_id <> s_next.id
      AND oa.reopened_by_event_id IS NULL AND b.ledger_id IS NULL;

    SELECT coalesce(sum(oa.qi), 0), coalesce(sum(oa.essence), 0), coalesce(sum(oa.contribution), 0)
    INTO v_be_q, v_be_e, v_be_c
    FROM internal.inner_demon_offset_apps oa
    JOIN internal.inner_demon_buckets b ON b.id = oa.bucket_id
    WHERE oa.offset_event_id = ev.id AND b.streak_id <> s_next.id
      AND oa.reopened_by_event_id IS NULL AND b.ledger_id IS NOT NULL;

    SELECT * INTO STRICT l_ev FROM public.ledger_entries WHERE id = ev.ledger_id;

    v_ref_q := GREATEST(0::bigint, -l_ev.qi_delta) + v_bn_q + v_be_q;
    v_ref_s := GREATEST(0::bigint, -l_ev.stone_delta);
    v_ref_e := GREATEST(0::bigint, -l_ev.essence_delta) + v_bn_e + v_be_e;
    v_ref_c := v_bn_c + v_be_c;

    v_claw_q := v_minted_next.q;
    v_claw_s := v_minted_next.s;
    v_claw_e := v_minted_next.e;

    -- Net delta excluding v_bother_null (which gets its own dedicated 'ثبات ختم داخلي' row below)
    v_net_q := -l_ev.qi_delta + v_be_q - v_minted_next.q;
    v_net_s := -l_ev.stone_delta - v_minted_next.s;
    v_net_e := -l_ev.essence_delta + v_be_e - v_minted_next.e;
    v_net_c := v_be_c;

    -- Guard 6: never breach rank floor or negative world_essence (post-bother_null credit included)
    IF (v_net_q + v_bn_q) < -available OR (v_net_e + v_bn_e) < -a.world_essence THEN
      RAISE SQLSTATE 'PT410';
    END IF;

    -- Step A (C2): Remove S_next buckets FIRST (reopening non-O_E offset_apps & logging adjustments for non-null ledger_ids)
    WITH rel AS (
      SELECT oa.offset_event_id, sum(oa.qi) q, sum(oa.essence) e, sum(oa.contribution) c
      FROM internal.inner_demon_buckets b
      JOIN internal.inner_demon_offset_apps oa ON oa.bucket_id = b.id
      WHERE b.streak_id = s_next.id AND oa.reopened_by_event_id IS NULL AND oa.offset_event_id <> ev.id
      GROUP BY oa.offset_event_id
    )
    UPDATE internal.inner_demon_offsets o
      SET qi = o.qi + rel.q, essence = o.essence + rel.e, contribution = o.contribution + rel.c
      FROM rel WHERE o.event_id = rel.offset_event_id;

    -- C6: Only record adjustments for claimed S_next buckets with non-null ledger_id and >0 minted
    INSERT INTO internal.inner_demon_adjustments(ledger_id, qi_delta, stone_delta, essence_delta, contribution_delta)
    SELECT b.ledger_id, bs.minted_qi, bs.minted_stones, bs.minted_essence, bs.minted_contribution
    FROM internal.inner_demon_buckets b
    JOIN internal.inner_demon_bucket_settlements bs ON bs.bucket_id = b.id
    WHERE b.streak_id = s_next.id
      AND b.ledger_id IS NOT NULL
      AND (bs.minted_qi + bs.minted_stones + bs.minted_essence + bs.minted_contribution) > 0;

    SET CONSTRAINTS internal.check_buckets, internal.check_bucket_settlements, internal.check_offset_apps DEFERRED;
    DELETE FROM internal.inner_demon_offset_apps
    WHERE bucket_id IN (SELECT id FROM internal.inner_demon_buckets WHERE streak_id = s_next.id);
    DELETE FROM internal.inner_demon_bucket_settlements
    WHERE bucket_id IN (SELECT id FROM internal.inner_demon_buckets WHERE streak_id = s_next.id);
    DELETE FROM internal.inner_demon_buckets WHERE streak_id = s_next.id;

    -- Step B: Reconcile B_other (cross-habit active offset_apps against O_E)
    IF (v_bn_q + v_bn_e + v_bn_c) > 0 THEN
      v_bother_lid := internal.inner_demon_post(
        p_at, 'ثبات ختم داخلي', v_bn_q, 0, v_bn_e, v_bn_c
      );
      WITH moved AS (
        DELETE FROM internal.inner_demon_offset_apps oa
        USING internal.inner_demon_buckets b
        WHERE oa.bucket_id = b.id AND oa.offset_event_id = ev.id
          AND oa.reopened_by_event_id IS NULL AND b.ledger_id IS NULL
        RETURNING oa.bucket_id, oa.qi, oa.essence, oa.contribution
      ), upd_s AS (
        UPDATE internal.inner_demon_bucket_settlements bs
          SET minted_qi = bs.minted_qi + m.qi,
              minted_essence = bs.minted_essence + m.essence,
              minted_contribution = bs.minted_contribution + m.contribution
          FROM moved m WHERE bs.bucket_id = m.bucket_id
        RETURNING bs.bucket_id
      )
      UPDATE internal.inner_demon_buckets b
        SET ledger_id = v_bother_lid
        FROM upd_s u WHERE b.id = u.bucket_id;
    END IF;

    IF (v_be_q + v_be_e + v_be_c) > 0 THEN
      WITH moved AS (
        DELETE FROM internal.inner_demon_offset_apps oa
        USING internal.inner_demon_buckets b
        WHERE oa.bucket_id = b.id AND oa.offset_event_id = ev.id
          AND oa.reopened_by_event_id IS NULL AND b.ledger_id IS NOT NULL
        RETURNING oa.bucket_id, b.ledger_id, oa.qi, oa.essence, oa.contribution
      ), upd_s AS (
        UPDATE internal.inner_demon_bucket_settlements bs
          SET minted_qi = bs.minted_qi + m.qi,
              minted_essence = bs.minted_essence + m.essence,
              minted_contribution = bs.minted_contribution + m.contribution
          FROM moved m WHERE bs.bucket_id = m.bucket_id
        RETURNING bs.bucket_id
      )
      INSERT INTO internal.inner_demon_adjustments(ledger_id, qi_delta, stone_delta, essence_delta, contribution_delta)
      SELECT m.ledger_id, -m.qi, 0, -m.essence, -m.contribution
      FROM moved m;
    END IF;

    -- Step C: Post exact net ledger compensation (after B_other_null credit is already posted!)
    PERFORM internal.inner_demon_post_net(p_at, v_net_q, v_net_s, v_net_e, v_net_c);

    -- Step D (C2/C3/C5): Un-void claimed B_rev on S_prev (within v_merged_end) in place, delete unclaimed voided buckets
    DELETE FROM internal.inner_demon_buckets
    WHERE streak_id = s_prev.id AND due_at > ev.occurred_at AND claimed_at IS NULL AND voided_at IS NOT NULL;

    WITH reapply AS (
      UPDATE internal.inner_demon_offset_apps oa
        SET reopened_by_event_id = NULL
        FROM internal.inner_demon_buckets b
        WHERE oa.bucket_id = b.id AND b.streak_id = s_prev.id
          AND b.due_at > ev.occurred_at AND b.due_at <= v_merged_end
          AND oa.reopened_by_event_id = ev.id
        RETURNING oa.offset_event_id, oa.qi, oa.essence, oa.contribution
    ), totals AS (
      SELECT offset_event_id, sum(qi) q, sum(essence) e, sum(contribution) c
      FROM reapply GROUP BY offset_event_id
    )
    UPDATE internal.inner_demon_offsets o
      SET qi = o.qi - t.q, essence = o.essence - t.e, contribution = o.contribution - t.c
      FROM totals t WHERE o.event_id = t.offset_event_id;

    UPDATE internal.inner_demon_bucket_settlements bs
      SET reversed_by_event_id = NULL
      FROM internal.inner_demon_buckets b
      WHERE bs.bucket_id = b.id AND b.streak_id = s_prev.id
        AND b.due_at > ev.occurred_at AND b.due_at <= v_merged_end
        AND bs.reversed_by_event_id = ev.id;

    UPDATE internal.inner_demon_buckets
      SET voided_at = NULL
      WHERE streak_id = s_prev.id AND due_at > ev.occurred_at AND due_at <= v_merged_end
        AND claimed_at IS NOT NULL AND voided_at IS NOT NULL;

    -- Step E: Clean up O_E, wounds, events, and streaks in strict FK & unique-index order (C1!)
    DELETE FROM internal.inner_demon_offsets WHERE event_id = ev.id;
    DELETE FROM internal.inner_demon_events WHERE wound_event_id = ev.id;
    DELETE FROM internal.inner_demon_wounds WHERE event_id = ev.id;

    -- Remap non-relapse events from S_next to S_prev
    UPDATE internal.inner_demon_events
      SET streak_id = s_prev.id
      WHERE streak_id = s_next.id AND kind <> 'relapse';

    -- Delete E FIRST (frees one_relapse unique slot on S_prev)
    DELETE FROM internal.inner_demon_events WHERE id = ev.id;

    -- Remap any later relapse E2 from S_next to S_prev
    UPDATE internal.inner_demon_events
      SET streak_id = s_prev.id
      WHERE streak_id = s_next.id AND kind = 'relapse';

    -- C1: Delete S_next BEFORE updating S_prev.ended_at so one_live_run is never violated!
    DELETE FROM internal.inner_demon_streaks WHERE id = s_next.id;

    UPDATE internal.inner_demon_streaks
      SET ended_at = v_next_ended_at, end_kind = v_next_end_kind
      WHERE id = s_prev.id;

    PERFORM internal.inner_demon_accrue(h.id, p_at);
    PERFORM internal.inner_demon_check_carry();
  END IF;

  IF p_bump_rev THEN
    UPDATE internal.inner_demon_habits SET revision = revision + 1 WHERE id = h.id RETURNING revision INTO v_rev1;
    UPDATE internal.inner_demon_pending SET base_rev = v_rev1 WHERE target = h.id::text AND base_rev = h.revision;
  ELSE
    v_rev1 := h.revision;
  END IF;

  SELECT * INTO v_new_a FROM public.account_state WHERE id = 1;

  RETURN jsonb_build_object(
    'eventId', ev.id,
    'habitId', h.id,
    'kind', ev.kind,
    'refund', internal.inner_demon_vector(v_ref_q, v_ref_s, v_ref_e, v_ref_c),
    'clawback', internal.inner_demon_vector(v_claw_q, v_claw_s, v_claw_e, 0),
    'netDelta', internal.inner_demon_vector(v_net_q + v_bn_q, v_net_s, v_net_e + v_bn_e, v_net_c + v_bn_c),
    'afterQi', v_new_a.cumulative_qi,
    'afterStones', v_new_a.stone_balance,
    'woundRemoved', v_wound_removed,
    'mergedStreak', v_merged_streak,
    'revision', v_rev1
  );
END $$;

CREATE OR REPLACE FUNCTION internal.inner_demon_delete_event(
  p_command jsonb,
  p_at timestamptz,
  p_apply boolean
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  eid uuid := (p_command->>'eventId')::uuid;
  expected_rev int := (p_command->>'expectedRev')::int;
  ev internal.inner_demon_events;
  h internal.inner_demon_habits;
  a public.account_state;
  offsets_snap jsonb;
  buckets_snap jsonb;
  sim jsonb;
  preview jsonb;
  digest text;
  res jsonb;
BEGIN
  SELECT * INTO STRICT ev FROM internal.inner_demon_events WHERE id = eid FOR UPDATE;
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = ev.habit_id AND archived_at IS NULL FOR UPDATE;
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  SELECT coalesce(jsonb_agg(jsonb_build_object('e', o.event_id, 'q', o.qi, 'es', o.essence, 'c', o.contribution) ORDER BY o.event_id), '[]'::jsonb)
    INTO offsets_snap FROM internal.inner_demon_offsets o WHERE o.qi + o.essence + o.contribution > 0;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'c', b.claimed_at IS NOT NULL, 'v', b.voided_at IS NOT NULL) ORDER BY b.id), '[]'::jsonb)
    INTO buckets_snap FROM internal.inner_demon_buckets b WHERE b.habit_id = h.id;

  BEGIN
    sim := internal.inner_demon_delete_event_core(eid, p_at, false);
    RAISE SQLSTATE 'PT200';
  EXCEPTION
    WHEN SQLSTATE 'PT200' THEN NULL;
  END;

  preview := sim - 'revision';
  digest := internal.wave3_digest(jsonb_build_array(
    'deleteEvent', eid, h.revision, a.cumulative_qi, a.stone_balance, a.world_essence, a.sect_contribution,
    offsets_snap, buckets_snap, preview
  ));
  preview := preview || jsonb_build_object('digest', digest);

  IF h.revision IS DISTINCT FROM expected_rev OR (p_apply AND digest IS DISTINCT FROM (p_command->>'digest')) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = jsonb_build_object(
      'error', 'PREVIEW_CHANGED', 'preview', preview, 'revision', h.revision
    )::text;
  END IF;

  IF NOT p_apply THEN
    RETURN preview;
  END IF;

  res := internal.inner_demon_delete_event_core(eid, p_at, true);
  RETURN jsonb_build_object('applied', (res - 'revision') || jsonb_build_object('digest', digest), 'revision', (res->>'revision')::int);
END $$;

-- 8. Full immediate event editing (relapse / near / offline_resist) — bypasses covenant.
-- Preserves C8 (offline_resist editing), C9 (purchased salve replay), and B2 (deterministic digest).
CREATE OR REPLACE FUNCTION internal.inner_demon_edit_event_core(
  p_value jsonb,
  p_at timestamptz,
  p_bump_rev boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  eid uuid := (p_value->>'eventId')::uuid;
  new_kind text := p_value->>'kind';
  ev internal.inner_demon_events;
  h internal.inner_demon_habits;
  a_before public.account_state;
  a_after public.account_state;
  s_next internal.inner_demon_streaks;
  s_target internal.inner_demon_streaks;
  new_t timestamptz;
  old_wound_enabled boolean;
  new_wound_enabled boolean;
  metadata_only boolean := false;
  saved_salves jsonb := '[]'::jsonb;
  salves_preserved int := 0;
  salve_rec jsonb;
  step_res jsonb;
  new_eid uuid := eid;
  new_rev int;
  new_wound numeric := 0;
  new_expires timestamptz := NULL;
  new_quest timestamptz := NULL;
  w_row internal.inner_demon_wounds;
  r internal.inner_demon_rules;
  duration interval;
  occ_week date;
  slots int;
  occ_cnt int;
  cfg jsonb;
BEGIN
  SELECT * INTO STRICT ev FROM internal.inner_demon_events WHERE id = eid FOR UPDATE;
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = ev.habit_id AND archived_at IS NULL FOR UPDATE;
  SELECT * INTO a_before FROM public.account_state WHERE id = 1;

  IF ev.kind = 'offline_resist' THEN
    IF new_kind <> 'offline_resist' THEN RAISE EXCEPTION 'INVALID_EDIT_KIND'; END IF;
    new_t := internal.inner_demon_instant(p_value->>'occurredAt', h.zone, (p_value->>'offsetMinutes')::int);
    IF new_t > p_at THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;

    SELECT * INTO s_target
    FROM internal.inner_demon_streaks
    WHERE habit_id = h.id AND streak_started_at <= new_t AND (ended_at IS NULL OR new_t < ended_at)
    ORDER BY streak_started_at DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;

    SELECT * INTO STRICT r FROM internal.inner_demon_rules WHERE habit_id = h.id AND starts_at <= new_t ORDER BY starts_at DESC LIMIT 1;
    duration := make_interval(mins => (r.config->>'timer_minutes')::int);

    IF EXISTS (
      SELECT 1 FROM internal.inner_demon_events other
      WHERE other.habit_id = h.id AND other.id <> ev.id
        AND other.kind IN ('resist', 'offline_resist')
        AND other.occurred_at > new_t - duration AND other.occurred_at < new_t + duration
        AND (other.credited OR other.occurred_at = new_t)
    ) THEN
      RAISE SQLSTATE 'PT410';
    END IF;

    IF ev.credited THEN
      IF r.rev <> ev.rule_rev THEN
        -- Prevent Backup v2 verify_import mismatch if crisis rule payout/heart changed across rule revisions
        IF EXISTS (
          SELECT 1 FROM internal.inner_demon_rules old_r
          WHERE old_r.habit_id = h.id AND old_r.rev = ev.rule_rev
            AND (old_r.config->'crisis' IS DISTINCT FROM r.config->'crisis'
              OR (old_r.config->>'crisis_heart') IS DISTINCT FROM (r.config->>'crisis_heart')
              OR COALESCE(old_r.config->>'qi_unit', 'fixed') IS DISTINCT FROM COALESCE(r.config->>'qi_unit', 'fixed')
              OR COALESCE((old_r.config->>'essence_scaled')::boolean, false) IS DISTINCT FROM COALESCE((r.config->>'essence_scaled')::boolean, false))
        ) THEN
          RAISE SQLSTATE 'PT410';
        END IF;
      END IF;
      occ_week := date_trunc('week', new_t AT TIME ZONE h.zone)::date;
      slots := (r.config->>'crisis_limit')::int;
      SELECT count(*) INTO occ_cnt FROM internal.inner_demon_events
      WHERE habit_id = h.id AND id <> ev.id AND credited
        AND occurred_at >= occ_week::timestamp AT TIME ZONE h.zone
        AND occurred_at < (occ_week + 7)::timestamp AT TIME ZONE h.zone;
      IF occ_cnt >= slots THEN RAISE SQLSTATE 'PT410'; END IF;
    END IF;

    UPDATE internal.inner_demon_events
      SET occurred_at = new_t,
          streak_id = s_target.id,
          rule_rev = r.rev
      WHERE id = ev.id;

    IF p_bump_rev THEN
      UPDATE internal.inner_demon_habits SET revision = revision + 1 WHERE id = h.id RETURNING revision INTO new_rev;
      UPDATE internal.inner_demon_pending SET base_rev = new_rev WHERE target = h.id::text AND base_rev = h.revision;
    ELSE
      new_rev := h.revision;
    END IF;

    RETURN jsonb_build_object(
      'eventId', ev.id,
      'habitId', h.id,
      'metadataOnly', true,
      'netDelta', internal.inner_demon_vector(0, 0, 0, 0),
      'afterQi', a_before.cumulative_qi,
      'afterStones', a_before.stone_balance,
      'wound', 0,
      'expiresAt', NULL,
      'questUntil', NULL,
      'salvesPreserved', 0,
      'revision', new_rev
    );
  END IF;

  IF ev.kind NOT IN ('relapse', 'near') OR new_kind NOT IN ('relapse', 'near') THEN
    RAISE EXCEPTION 'EVENT_NOT_EDITABLE';
  END IF;

  new_t := internal.inner_demon_instant(p_value->>'occurredAt', h.zone, (p_value->>'offsetMinutes')::int);
  old_wound_enabled := COALESCE((ev.payload->>'wound')::numeric, 0) > 0;
  new_wound_enabled := CASE WHEN new_kind = 'relapse' THEN true ELSE COALESCE((p_value->>'wound')::boolean, false) END;

  metadata_only := (
    ev.kind = new_kind
    AND ev.occurred_at = new_t
    AND (new_kind = 'relapse' OR (ev.percent = (p_value->>'percent')::int AND old_wound_enabled = new_wound_enabled))
  );

  IF metadata_only THEN
    UPDATE internal.inner_demon_events
      SET trigger_tag = p_value->>'trigger',
          mood = p_value->>'mood',
          note = p_value->>'note'
      WHERE id = ev.id;

    SELECT remaining, expires_at, quest_until INTO new_wound, new_expires, new_quest
      FROM internal.inner_demon_wounds WHERE event_id = ev.id;

    IF p_bump_rev THEN
      UPDATE internal.inner_demon_habits SET revision = revision + 1 WHERE id = h.id RETURNING revision INTO new_rev;
      UPDATE internal.inner_demon_pending SET base_rev = new_rev WHERE target = h.id::text AND base_rev = h.revision;
    ELSE
      new_rev := h.revision;
    END IF;

    RETURN jsonb_build_object(
      'eventId', ev.id,
      'habitId', h.id,
      'metadataOnly', true,
      'netDelta', internal.inner_demon_vector(0, 0, 0, 0),
      'afterQi', a_before.cumulative_qi,
      'afterStones', a_before.stone_balance,
      'wound', coalesce(new_wound, 0),
      'expiresAt', new_expires,
      'questUntil', new_quest,
      'salvesPreserved', 0,
      'revision', new_rev
    );
  END IF;

  -- Structural edit guards:
  -- 1. If old event is a non-latest relapse (S_next has a later relapse), reject structural edit cleanly.
  IF ev.kind = 'relapse' THEN
    SELECT * INTO s_next FROM internal.inner_demon_streaks WHERE habit_id = h.id AND streak_started_at = ev.occurred_at;
    IF s_next.ended_at IS NOT NULL THEN
      RAISE SQLSTATE 'PT410';
    END IF;
  END IF;

  -- C9: Snapshot purchased salves linked to this wound BEFORE deleting old event.
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'occurredAt', se.occurred_at,
    'ledgerId', se.ledger_id,
    'points', COALESCE((
      SELECT (x->>'points')::numeric
      FROM internal.shop_orders o
      CROSS JOIN LATERAL jsonb_array_elements(o.resolved->'resolved') x
      WHERE o.ledger_id = se.ledger_id AND x->>'kind' = 'heal_heart_strain'
      LIMIT 1
    ), 0)
  ) ORDER BY se.occurred_at, se.id), '[]'::jsonb)
  INTO saved_salves
  FROM internal.inner_demon_events se
  WHERE se.wound_event_id = ev.id AND se.kind = 'salve';

  -- Step 1: Delete old event atomically (without bumping rev yet).
  PERFORM internal.inner_demon_delete_event_core(ev.id, p_at, false);

  -- Step 2: Re-apply edited event (allow closed-streak target for 'near' edits; relapse always targets live streak).
  step_res := internal.inner_demon_penalty_step(
    jsonb_build_object(
      'habitId', h.id,
      'expectedRev', h.revision,
      'kind', new_kind,
      'occurredAt', p_value->>'occurredAt',
      'offsetMinutes', (p_value->>'offsetMinutes')::int,
      'trigger', p_value->>'trigger',
      'mood', p_value->>'mood',
      'note', p_value->>'note'
    ) || CASE WHEN new_kind = 'near' THEN jsonb_build_object('percent', (p_value->>'percent')::int, 'wound', new_wound_enabled) ELSE '{}'::jsonb END,
    p_at,
    true,
    false,
    (new_kind = 'near')
  );

  new_eid := (step_res->>'eventId')::uuid;
  new_rev := (step_res->>'revision')::int;
  IF NOT p_bump_rev THEN
    -- Undo the revision bump done by inner_demon_penalty_step during simulation
    UPDATE internal.inner_demon_habits SET revision = h.revision WHERE id = h.id;
    new_rev := h.revision;
  END IF;

  -- C9: Replay eligible purchased salves onto the newly created wound.
  SELECT * INTO w_row FROM internal.inner_demon_wounds WHERE event_id = new_eid;
  IF FOUND AND jsonb_array_length(saved_salves) > 0 THEN
    FOR salve_rec IN SELECT value FROM jsonb_array_elements(saved_salves) LOOP
      IF (salve_rec->>'occurredAt')::timestamptz >= w_row.starts_at
         AND (salve_rec->>'occurredAt')::timestamptz < w_row.expires_at
         AND (salve_rec->>'points')::numeric > 0
         AND w_row.remaining > 0 THEN
        UPDATE internal.inner_demon_wounds
          SET remaining = greatest(0, remaining - (salve_rec->>'points')::numeric),
              healed_at = CASE WHEN remaining <= (salve_rec->>'points')::numeric THEN (salve_rec->>'occurredAt')::timestamptz ELSE healed_at END
          WHERE event_id = new_eid
          RETURNING * INTO w_row;
        PERFORM internal.inner_demon_healing_event(
          new_eid,
          (salve_rec->>'occurredAt')::timestamptz,
          'salve',
          (salve_rec->>'ledgerId')::bigint
        );
        salves_preserved := salves_preserved + 1;
      END IF;
    END LOOP;
  END IF;

  SELECT * INTO a_after FROM public.account_state WHERE id = 1;
  SELECT remaining, expires_at, quest_until INTO new_wound, new_expires, new_quest
    FROM internal.inner_demon_wounds WHERE event_id = new_eid;

  RETURN jsonb_build_object(
    'eventId', new_eid,
    'habitId', h.id,
    'metadataOnly', false,
    'netDelta', internal.inner_demon_vector(
      a_after.cumulative_qi - a_before.cumulative_qi,
      a_after.stone_balance - a_before.stone_balance,
      a_after.world_essence - a_before.world_essence,
      a_after.sect_contribution - a_before.sect_contribution
    ),
    'afterQi', a_after.cumulative_qi,
    'afterStones', a_after.stone_balance,
    'wound', coalesce(new_wound, 0),
    'expiresAt', new_expires,
    'questUntil', new_quest,
    'salvesPreserved', salves_preserved,
    'revision', new_rev
  );
END $$;

CREATE OR REPLACE FUNCTION internal.inner_demon_edit_event(
  p_command jsonb,
  p_at timestamptz,
  p_apply boolean
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v jsonb := p_command->'value';
  eid uuid := (v->>'eventId')::uuid;
  expected_rev int := (v->>'expectedRev')::int;
  ev internal.inner_demon_events;
  h internal.inner_demon_habits;
  a public.account_state;
  offsets_snap jsonb;
  buckets_snap jsonb;
  sim jsonb;
  preview jsonb;
  digest text;
  res jsonb;
BEGIN
  SELECT * INTO STRICT ev FROM internal.inner_demon_events WHERE id = eid FOR UPDATE;
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = ev.habit_id AND archived_at IS NULL FOR UPDATE;
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  SELECT coalesce(jsonb_agg(jsonb_build_object('e', o.event_id, 'q', o.qi, 'es', o.essence, 'c', o.contribution) ORDER BY o.event_id), '[]'::jsonb)
    INTO offsets_snap FROM internal.inner_demon_offsets o WHERE o.qi + o.essence + o.contribution > 0;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'c', b.claimed_at IS NOT NULL, 'v', b.voided_at IS NOT NULL) ORDER BY b.id), '[]'::jsonb)
    INTO buckets_snap FROM internal.inner_demon_buckets b WHERE b.habit_id = h.id;

  BEGIN
    sim := internal.inner_demon_edit_event_core(v, p_at, false);
    RAISE SQLSTATE 'PT200';
  EXCEPTION
    WHEN SQLSTATE 'PT200' THEN NULL;
  END;

  -- Deterministic preview (use original eid for digest stability — never simulation-generated UUIDs!)
  preview := (sim - 'revision') || jsonb_build_object('eventId', eid);
  digest := internal.wave3_digest(jsonb_build_array(
    'editEvent', v - 'expectedRev', h.revision, a.cumulative_qi, a.stone_balance, a.world_essence, a.sect_contribution,
    offsets_snap, buckets_snap, preview - 'eventId'
  ));
  preview := preview || jsonb_build_object('digest', digest);

  IF h.revision IS DISTINCT FROM expected_rev OR (p_apply AND digest IS DISTINCT FROM (p_command->>'digest')) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = jsonb_build_object(
      'error', 'PREVIEW_CHANGED', 'preview', preview, 'revision', h.revision
    )::text;
  END IF;

  IF NOT p_apply THEN
    RETURN preview;
  END IF;

  res := internal.inner_demon_edit_event_core(v, p_at, true);
  RETURN jsonb_build_object(
    'applied', (res - 'revision') || jsonb_build_object('digest', digest),
    'revision', (res->>'revision')::int,
    'eventId', res->>'eventId'
  );
END $$;

-- 9. Immediate seal start time (tracked_at) editing with full boundary, C10 record-ownership & Backup v2 safety.
CREATE OR REPLACE FUNCTION internal.inner_demon_set_tracked_at_core(
  p_value jsonb,
  p_at timestamptz,
  p_bump_rev boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  hid uuid := (p_value->>'habitId')::uuid;
  h internal.inner_demon_habits;
  s1 internal.inner_demon_streaks;
  new_t timestamptz;
  min_ev timestamptz;
  min_relapse timestamptz;
  min_rule2 timestamptz;
  a_before public.account_state;
  a_after public.account_state;
  cfg jsonb;
  floor_q bigint;
  available bigint;
  old_pending jsonb;
  new_pending jsonb;
  minted_s1 record;
  old_days int;
  new_days int;
  v_rev1 int;
BEGIN
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = hid AND archived_at IS NULL FOR UPDATE;
  SELECT * INTO STRICT s1 FROM internal.inner_demon_streaks WHERE habit_id = h.id AND streak_started_at = h.tracked_at FOR UPDATE;
  new_t := internal.inner_demon_instant(p_value->>'trackedAt', h.zone, (p_value->>'offsetMinutes')::int);

  -- Upper/lower boundary guards
  IF new_t > p_at THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;
  IF s1.ended_at IS NOT NULL AND new_t >= s1.ended_at THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;

  SELECT min(occurred_at) INTO min_ev FROM internal.inner_demon_events WHERE streak_id = s1.id;
  IF min_ev IS NOT NULL AND new_t > min_ev THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;
  SELECT min(occurred_at) INTO min_relapse FROM internal.inner_demon_events WHERE streak_id = s1.id AND kind = 'relapse';
  IF min_relapse IS NOT NULL AND new_t >= min_relapse THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;

  SELECT min(starts_at) INTO min_rule2 FROM internal.inner_demon_rules WHERE habit_id = h.id AND rev > 1;
  IF min_rule2 IS NOT NULL AND new_t >= min_rule2 THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;

  -- Guard: cannot shift S_1 if S_1 has relapse-reversed buckets
  IF EXISTS (
    SELECT 1 FROM internal.inner_demon_buckets b
    JOIN internal.inner_demon_bucket_settlements bs ON bs.bucket_id = b.id
    WHERE b.streak_id = s1.id AND bs.reversed_by_event_id IS NOT NULL
  ) THEN
    RAISE SQLSTATE 'PT410';
  END IF;

  SELECT * INTO a_before FROM public.account_state WHERE id = 1;
  SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT floor_qi INTO floor_q FROM internal.wave3_gap(a_before.current_realm_rank, coalesce((cfg#>>'{progression,realm_pacing_scale}')::numeric, 1));
  available := greatest(0, a_before.cumulative_qi - floor_q);

  SELECT internal.inner_demon_vector(sum(qi), sum(stones), sum(essence), sum(contribution))
    INTO old_pending
    FROM internal.inner_demon_buckets
    WHERE habit_id = h.id AND claimed_at IS NULL AND voided_at IS NULL;

  SELECT coalesce(sum(bs.minted_qi), 0)::bigint q, coalesce(sum(bs.minted_stones), 0)::bigint s,
    coalesce(sum(bs.minted_essence), 0)::bigint e, coalesce(sum(bs.minted_contribution), 0)::bigint c
  INTO minted_s1
  FROM internal.inner_demon_buckets b
  JOIN internal.inner_demon_bucket_settlements bs ON bs.bucket_id = b.id
  WHERE b.streak_id = s1.id AND b.voided_at IS NULL AND bs.reversed_by_event_id IS NULL;

  IF minted_s1.c > 0 OR minted_s1.q > available OR minted_s1.e > a_before.world_essence THEN
    RAISE SQLSTATE 'PT410';
  END IF;

  -- C10: Check chronological record_bonus ownership across later streaks S_k on changed milestone days.
  old_days := floor(extract(epoch FROM (least(p_at, coalesce(s1.ended_at, p_at)) - s1.streak_started_at)) / 86400)::int;
  new_days := floor(extract(epoch FROM (least(p_at, coalesce(s1.ended_at, p_at)) - new_t)) / 86400)::int;

  IF old_days <> new_days THEN
    -- Block if any later streak has a CLAIMED milestone bucket in the changed day band whose record_bonus would flip.
    IF EXISTS (
      SELECT 1 FROM internal.inner_demon_buckets b
      WHERE b.habit_id = h.id AND b.streak_id <> s1.id AND b.kind <> 'daily' AND b.voided_at IS NULL
        AND b.claimed_at IS NOT NULL
        AND b.day_no > least(old_days, new_days) AND b.day_no <= greatest(old_days, new_days)
    ) THEN
      RAISE SQLSTATE 'PT410';
    END IF;
    -- Delete unclaimed later-streak milestone buckets in the changed day band so inner_demon_accrue re-prices record_bonus cleanly!
    DELETE FROM internal.inner_demon_buckets
    WHERE habit_id = h.id AND streak_id <> s1.id AND kind <> 'daily'
      AND claimed_at IS NULL AND voided_at IS NULL
      AND day_no > least(old_days, new_days) AND day_no <= greatest(old_days, new_days);
  END IF;

  -- Reopen offset_apps on S_1 claimed buckets & log adjustments for non-null ledger_ids
  WITH rel AS (
    SELECT oa.offset_event_id, sum(oa.qi) q, sum(oa.essence) e, sum(oa.contribution) c
    FROM internal.inner_demon_buckets b
    JOIN internal.inner_demon_offset_apps oa ON oa.bucket_id = b.id
    WHERE b.streak_id = s1.id AND oa.reopened_by_event_id IS NULL
    GROUP BY oa.offset_event_id
  )
  UPDATE internal.inner_demon_offsets o
    SET qi = o.qi + rel.q, essence = o.essence + rel.e, contribution = o.contribution + rel.c
    FROM rel WHERE o.event_id = rel.offset_event_id;

  INSERT INTO internal.inner_demon_adjustments(ledger_id, qi_delta, stone_delta, essence_delta, contribution_delta)
  SELECT b.ledger_id, bs.minted_qi, bs.minted_stones, bs.minted_essence, bs.minted_contribution
  FROM internal.inner_demon_buckets b
  JOIN internal.inner_demon_bucket_settlements bs ON bs.bucket_id = b.id
  WHERE b.streak_id = s1.id
    AND b.ledger_id IS NOT NULL
    AND (bs.minted_qi + bs.minted_stones + bs.minted_essence + bs.minted_contribution) > 0;

  SET CONSTRAINTS internal.check_buckets, internal.check_bucket_settlements, internal.check_offset_apps DEFERRED;
  DELETE FROM internal.inner_demon_offset_apps
  WHERE bucket_id IN (SELECT id FROM internal.inner_demon_buckets WHERE streak_id = s1.id);
  DELETE FROM internal.inner_demon_bucket_settlements
  WHERE bucket_id IN (SELECT id FROM internal.inner_demon_buckets WHERE streak_id = s1.id);
  DELETE FROM internal.inner_demon_buckets WHERE streak_id = s1.id;

  IF (minted_s1.q + minted_s1.s + minted_s1.e) > 0 THEN
    PERFORM internal.inner_demon_post_net(p_at, (-minted_s1.q)::bigint, (-minted_s1.s)::bigint, (-minted_s1.e)::bigint, 0::bigint);
  END IF;

  -- Update tracked_at, S_1.streak_started_at, and rev=1 rule starts_at
  UPDATE internal.inner_demon_habits SET tracked_at = new_t WHERE id = h.id;
  UPDATE internal.inner_demon_streaks SET streak_started_at = new_t WHERE id = s1.id;
  UPDATE internal.inner_demon_rules SET starts_at = new_t WHERE habit_id = h.id AND rev = 1;

  PERFORM internal.inner_demon_accrue(h.id, p_at);
  PERFORM internal.inner_demon_check_carry();

  IF p_bump_rev THEN
    UPDATE internal.inner_demon_habits SET revision = revision + 1 WHERE id = h.id RETURNING revision INTO v_rev1;
    UPDATE internal.inner_demon_pending SET base_rev = v_rev1 WHERE target = h.id::text AND base_rev = h.revision;
  ELSE
    v_rev1 := h.revision;
  END IF;

  SELECT * INTO a_after FROM public.account_state WHERE id = 1;
  SELECT internal.inner_demon_vector(sum(qi), sum(stones), sum(essence), sum(contribution))
    INTO new_pending
    FROM internal.inner_demon_buckets
    WHERE habit_id = h.id AND claimed_at IS NULL AND voided_at IS NULL;

  RETURN jsonb_build_object(
    'habitId', h.id,
    'oldTrackedAt', h.tracked_at,
    'newTrackedAt', new_t,
    'netDelta', internal.inner_demon_vector(
      a_after.cumulative_qi - a_before.cumulative_qi,
      a_after.stone_balance - a_before.stone_balance,
      a_after.world_essence - a_before.world_essence,
      0
    ),
    'pendingDelta', internal.inner_demon_vector(
      (new_pending->>'qi')::bigint - (old_pending->>'qi')::bigint,
      (new_pending->>'stones')::bigint - (old_pending->>'stones')::bigint,
      (new_pending->>'essence')::bigint - (old_pending->>'essence')::bigint,
      (new_pending->>'contribution')::bigint - (old_pending->>'contribution')::bigint
    ),
    'afterQi', a_after.cumulative_qi,
    'afterStones', a_after.stone_balance,
    'revision', v_rev1
  );
END $$;

CREATE OR REPLACE FUNCTION internal.inner_demon_set_tracked_at(
  p_command jsonb,
  p_at timestamptz,
  p_apply boolean
) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v jsonb := p_command->'value';
  hid uuid := (v->>'habitId')::uuid;
  expected_rev int := (v->>'expectedRev')::int;
  h internal.inner_demon_habits;
  a public.account_state;
  offsets_snap jsonb;
  buckets_snap jsonb;
  sim jsonb;
  preview jsonb;
  digest text;
  res jsonb;
BEGIN
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id = hid AND archived_at IS NULL FOR UPDATE;
  SELECT * INTO a FROM public.account_state WHERE id = 1;
  SELECT coalesce(jsonb_agg(jsonb_build_object('e', o.event_id, 'q', o.qi, 'es', o.essence, 'c', o.contribution) ORDER BY o.event_id), '[]'::jsonb)
    INTO offsets_snap FROM internal.inner_demon_offsets o WHERE o.qi + o.essence + o.contribution > 0;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'c', b.claimed_at IS NOT NULL, 'v', b.voided_at IS NOT NULL) ORDER BY b.id), '[]'::jsonb)
    INTO buckets_snap FROM internal.inner_demon_buckets b WHERE b.habit_id = h.id;

  BEGIN
    sim := internal.inner_demon_set_tracked_at_core(v, p_at, false);
    RAISE SQLSTATE 'PT200';
  EXCEPTION
    WHEN SQLSTATE 'PT200' THEN NULL;
  END;

  preview := sim - 'revision';
  digest := internal.wave3_digest(jsonb_build_array(
    'setTrackedAt', v - 'expectedRev', h.revision, a.cumulative_qi, a.stone_balance, a.world_essence, a.sect_contribution,
    offsets_snap, buckets_snap, preview
  ));
  preview := preview || jsonb_build_object('digest', digest);

  IF h.revision IS DISTINCT FROM expected_rev OR (p_apply AND digest IS DISTINCT FROM (p_command->>'digest')) THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE = jsonb_build_object(
      'error', 'PREVIEW_CHANGED', 'preview', preview, 'revision', h.revision
    )::text;
  END IF;

  IF NOT p_apply THEN
    RETURN preview;
  END IF;

  res := internal.inner_demon_set_tracked_at_core(v, p_at, true);
  RETURN jsonb_build_object(
    'applied', (res - 'revision') || jsonb_build_object('digest', digest),
    'revision', (res->>'revision')::int
  );
END $$;

-- 10. Rich multi-filter Private History with lossless dayLimit/dayCursor pagination (C12)
--     plus percent, woundPoints, and woundEnabled (C11).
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
      least(100, greatest(1, coalesce((q->>'limit')::int, 50))) AS page_limit,
      CASE
        WHEN NULLIF(q->>'dayLimit', '') IS NOT NULL
        THEN least(60, greatest(1, (q->>'dayLimit')::int))
        ELSE NULL::int
      END AS day_limit,
      NULLIF(q->>'dayCursor', '')::date AS day_cursor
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
        'percent', e.percent,
        'woundPoints', COALESCE((e.payload->>'wound')::numeric, 0),
        'woundEnabled', COALESCE((e.payload->>'wound')::numeric, 0) > 0,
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
    WHERE p.day_limit IS NULL
      AND p.single_day IS NULL AND p.date_from IS NULL AND p.date_to IS NULL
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
  ), day_window AS (
    SELECT DISTINCT f.local_day
    FROM feed f, params p
    WHERE p.day_limit IS NOT NULL
      AND f.section <> 'runs'
      AND (p.day_cursor IS NULL OR f.local_day < p.day_cursor)
    ORDER BY f.local_day DESC
    LIMIT COALESCE((SELECT day_limit + 1 FROM params), 0)
  ), chosen_days AS (
    SELECT local_day FROM day_window
    ORDER BY local_day DESC
    LIMIT COALESCE((SELECT day_limit FROM params), 0)
  ), row_page AS (
    SELECT f.* FROM feed f, params p
    WHERE p.day_limit IS NULL
      AND (q->>'cursor' IS NULL
        OR (f.t, f.id) < (split_part(q->>'cursor', '|', 1)::timestamptz, split_part(q->>'cursor', '|', 2)::uuid))
    ORDER BY f.t DESC, f.id DESC
    LIMIT (SELECT page_limit FROM params) + 1
  ), shown AS (
    SELECT f.* FROM feed f
    JOIN chosen_days cd ON cd.local_day = f.local_day
    WHERE (SELECT day_limit FROM params) IS NOT NULL AND f.section <> 'runs'
    UNION ALL
    SELECT * FROM (
      SELECT * FROM row_page
      ORDER BY t DESC, id DESC
      LIMIT (SELECT page_limit FROM params)
    ) rp
    WHERE (SELECT day_limit FROM params) IS NULL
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
    'nextCursor', CASE
      WHEN (SELECT day_limit FROM params) IS NULL AND (SELECT count(*) FROM row_page) > (SELECT count(*) FROM shown)
      THEN (SELECT (to_jsonb(t)#>>'{}') || '|' || id FROM shown ORDER BY t, id LIMIT 1)
      ELSE NULL
    END,
    'nextDayCursor', CASE
      WHEN (SELECT day_limit FROM params) IS NOT NULL AND (SELECT count(*) FROM day_window) > (SELECT count(*) FROM chosen_days)
      THEN (SELECT min(local_day)::text FROM chosen_days)
      ELSE NULL
    END
  )
$$;

-- 11. Backup v2 Import Verifier (C6): verify UNION of bucket ledger_ids and adjustment ledger_ids via separate CTE sums.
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

-- 12. Backup v2 Export & Restore updated for optional private.adjustments (pre-0017 backward compatible).
CREATE OR REPLACE FUNCTION public.rpc_vault_export(p_session_hash text, p_lease_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_at timestamptz; result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.inner_demon_require(p_session_hash, p_lease_hash, false);
  result := jsonb_build_object('format', 2, 'public', public.rpc_export_backup(), 'private', jsonb_build_object(
    'preferences', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_preferences x), '[]'),
    'habits', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_habits x), '[]'),
    'rules', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_rules x), '[]'),
    'milestones', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_milestones x), '[]'),
    'pending', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_pending x), '[]'),
    'streaks', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_streaks x), '[]'),
    'events', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_events x), '[]'),
    'crises', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_crises x), '[]'),
    'wounds', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_wounds x), '[]'),
    'buckets', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_buckets x), '[]'),
    'offsets', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_offsets x), '[]'),
    'bucket_settlements', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_bucket_settlements x), '[]'),
    'offset_apps', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_offset_apps x), '[]'),
    'adjustments', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_adjustments x), '[]'),
    'receipts', coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_receipts x), '[]')
  ));
  RETURN jsonb_build_object('status', 200, 'body', result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403, 'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status', 409, 'body', SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409, 'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404, 'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400, 'VALIDATION_ERROR');
END $$;

CREATE OR REPLACE FUNCTION public.rpc_vault_restore(
  p_session_hash text,
  p_lease_hash text,
  p_document jsonb,
  p_idem_key text,
  p_params_hash text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_at timestamptz;
  result jsonb;
  d jsonb := p_document->'private';
  headers text := current_setting('request.headers', true);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.inner_demon_require(p_session_hash, p_lease_hash, false);
  result := internal.inner_demon_replay(p_idem_key, '/api/vault/restore', p_params_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;

  IF d IS NOT NULL AND NOT (d ? 'adjustments') THEN
    d := d || '{"adjustments":[]}'::jsonb;
  END IF;

  IF p_document->'format' IS DISTINCT FROM '2'::jsonb
    OR p_document#>'{public,format_version}' IS DISTINCT FROM '2'::jsonb
    OR d IS NULL
    OR d - ARRAY['preferences','habits','rules','milestones','pending','streaks','events','crises','wounds','buckets','offsets','bucket_settlements','offset_apps','adjustments','receipts'] <> '{}'
    OR EXISTS(
      SELECT FROM unnest(ARRAY['preferences','habits','rules','milestones','pending','streaks','events','crises','wounds','buckets','offsets','bucket_settlements','offset_apps','adjustments','receipts']) k
      WHERE jsonb_typeof(d->k) IS DISTINCT FROM 'array'
    )
    OR jsonb_array_length(d->'preferences') <> 1
  THEN
    RAISE EXCEPTION 'INVALID_DOCUMENT';
  END IF;

  PERFORM set_config('request.headers', '{}', true);
  result := public.rpc_restore_backup(p_document->'public');
  PERFORM set_config('request.headers', coalesce(headers, ''), true);
  IF (result->>'status')::int <> 200 THEN RETURN result; END IF;
  PERFORM set_config('app.wave3_at', v_at::text, true);

  DELETE FROM internal.inner_demon_preferences WHERE id = 1;
  INSERT INTO internal.inner_demon_preferences
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_preferences, d->'preferences');
  INSERT INTO internal.inner_demon_habits
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_habits, d->'habits');
  INSERT INTO internal.inner_demon_rules
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_rules, d->'rules');
  INSERT INTO internal.inner_demon_milestones
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_milestones, d->'milestones');
  INSERT INTO internal.inner_demon_pending
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_pending, d->'pending');
  INSERT INTO internal.inner_demon_streaks
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_streaks, d->'streaks');
  INSERT INTO internal.inner_demon_events
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_events, d->'events') ORDER BY wound_event_id IS NOT NULL;
  INSERT INTO internal.inner_demon_crises
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_crises, d->'crises');
  INSERT INTO internal.inner_demon_wounds
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_wounds, d->'wounds');
  INSERT INTO internal.inner_demon_buckets
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_buckets, d->'buckets');
  INSERT INTO internal.inner_demon_offsets
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_offsets, d->'offsets');
  INSERT INTO internal.inner_demon_bucket_settlements
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_bucket_settlements, d->'bucket_settlements');
  INSERT INTO internal.inner_demon_offset_apps
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_offset_apps, d->'offset_apps');
  INSERT INTO internal.inner_demon_adjustments
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_adjustments, d->'adjustments');
  INSERT INTO internal.inner_demon_receipts
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_receipts, d->'receipts');

  SET CONSTRAINTS internal.check_buckets, internal.check_bucket_settlements, internal.check_offset_apps IMMEDIATE;
  PERFORM internal.inner_demon_verify_import();
  result := '{"restored":true}';
  INSERT INTO internal.inner_demon_receipts VALUES (p_idem_key, '/api/vault/restore', p_params_hash, 200, result, v_at);
  DELETE FROM internal.inner_demon_leases WHERE true;
  RETURN jsonb_build_object('status', 200, 'body', result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403, 'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status', 409, 'body', SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409, 'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404, 'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400, 'VALIDATION_ERROR');
END $$;

-- 13. Updated rpc_vault_read & rpc_vault_write based VERBATIM on Migration 0016 (preserving viewMode, habitOrder & layout).
CREATE OR REPLACE FUNCTION public.rpc_vault_read(p_session_hash text, p_lease_hash text, p_query jsonb) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz;
  result jsonb;
  op text := p_query->>'op';
  sc record;
BEGIN
  IF op IN ('snapshot', 'preview', 'previewBatch', 'previewEventDelete', 'previewEventEdit', 'previewTrackedAt') THEN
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
  ELSIF op IN ('preview', 'previewBatch', 'previewEventDelete', 'previewEventEdit', 'previewTrackedAt') THEN
    BEGIN
      PERFORM internal.promote_due_pending_settings();
      PERFORM internal.shop_promote(v_at);
      PERFORM internal.inner_demon_promote(v_at);
      IF op = 'preview' THEN
        result := internal.inner_demon_penalty(p_query, v_at, false);
      ELSIF op = 'previewBatch' THEN
        result := internal.inner_demon_penalty_batch(p_query, v_at, false);
      ELSIF op = 'previewEventDelete' THEN
        result := internal.inner_demon_delete_event(p_query, v_at, false);
      ELSIF op = 'previewEventEdit' THEN
        result := internal.inner_demon_edit_event(p_query, v_at, false);
      ELSIF op = 'previewTrackedAt' THEN
        result := internal.inner_demon_set_tracked_at(p_query, v_at, false);
      END IF;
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
      'viewMode', COALESCE(view_mode, 'cards'),
      'habitOrder', COALESCE(habit_order, '[]'::jsonb),
      'wound', internal.inner_demon_wound(v_at),
      'lastRelapse', (
        SELECT jsonb_build_object(
          'eventId', e.id,
          'habitId', e.habit_id,
          'habitTitle', h.title,
          'kind', e.kind,
          'occurredAt', e.occurred_at,
          'zone', h.zone,
          'trigger', e.trigger_tag,
          'mood', e.mood,
          'note', e.note
        )
        FROM internal.inner_demon_events e
        JOIN internal.inner_demon_habits h ON h.id = e.habit_id
        WHERE e.kind IN ('relapse', 'near')
        ORDER BY e.logged_at DESC, e.id DESC
        LIMIT 1
      ),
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
        SELECT jsonb_agg(
          internal.inner_demon_stats(h.id, NULL, v_at)->'stats'
          ORDER BY
            COALESCE(
              array_position(
                ARRAY(SELECT jsonb_array_elements_text(COALESCE(p.habit_order, '[]'::jsonb))),
                h.id::text
              ),
              999999
            ),
            h.tracked_at,
            h.id
        )
        FROM internal.inner_demon_habits h
      ), '[]')
    )
    INTO result
    FROM internal.inner_demon_preferences p
    CROSS JOIN internal.wave3_clock(v_at)
    WHERE p.id = 1;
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

CREATE OR REPLACE FUNCTION public.rpc_vault_write(
  p_session_hash text,
  p_lease_hash text,
  p_command jsonb,
  p_idem_key text,
  p_params_hash text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_at timestamptz;
  result jsonb;
  op text := p_command->>'op';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at := clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.inner_demon_require(p_session_hash, p_lease_hash, false);
  result := internal.inner_demon_replay(p_idem_key, '/api/vault/write', p_params_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);
  PERFORM internal.inner_demon_promote(v_at);
  IF op IN ('create', 'edit', 'archive', 'cancel', 'preferences') THEN
    result := internal.inner_demon_edit(p_command, v_at);
  ELSIF op = 'layout' THEN
    result := internal.inner_demon_layout(p_command);
  ELSIF op = 'claim' THEN
    result := internal.inner_demon_claim(p_command, v_at);
  ELSIF op = 'penalty' THEN
    result := internal.inner_demon_penalty(p_command, v_at, true);
  ELSIF op = 'penaltyBatch' THEN
    result := internal.inner_demon_penalty_batch(p_command, v_at, true);
  ELSIF op = 'deleteEvent' THEN
    result := internal.inner_demon_delete_event(p_command, v_at, true);
  ELSIF op = 'editEvent' THEN
    result := internal.inner_demon_edit_event(p_command, v_at, true);
  ELSIF op = 'setTrackedAt' THEN
    result := internal.inner_demon_set_tracked_at(p_command, v_at, true);
  ELSIF op IN ('start', 'finish', 'cancelTimer', 'resisted') THEN
    result := internal.inner_demon_crisis(p_command, v_at);
  ELSE
    RAISE EXCEPTION 'UNKNOWN_OP';
  END IF;
  INSERT INTO internal.inner_demon_receipts VALUES (p_idem_key, '/api/vault/write', p_params_hash, 200, result, v_at);
  RETURN jsonb_build_object('status', 200, 'body', result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403, 'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status', 409, 'body', SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409, 'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404, 'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400, 'VALIDATION_ERROR');
END $$;

-- 14. Lock down ACLs and verify zero overloads across internal.* and public.rpc_*.
REVOKE ALL ON FUNCTION internal.inner_demon_post_net(timestamptz, bigint, bigint, bigint, bigint) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_stats(uuid, date, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_edit(jsonb, timestamptz) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_penalty_step(jsonb, timestamptz, boolean, boolean, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_penalty(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_penalty_batch(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_delete_event_core(uuid, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_delete_event(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_edit_event_core(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_edit_event(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_set_tracked_at_core(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_set_tracked_at(jsonb, timestamptz, boolean) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_history(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.inner_demon_verify_import() FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.rpc_vault_read(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_vault_read(text, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.rpc_vault_write(text, text, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_vault_write(text, text, jsonb, text, text) TO service_role;
REVOKE ALL ON FUNCTION public.rpc_vault_export(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_vault_export(text, text) TO service_role;
REVOKE ALL ON FUNCTION public.rpc_vault_restore(text, text, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_vault_restore(text, text, jsonb, text, text) TO service_role;

DO $$
BEGIN
  IF EXISTS(
    SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'internal' OR (n.nspname = 'public' AND p.proname LIKE 'rpc_%')
    GROUP BY n.nspname, p.proname HAVING count(*) <> 1
  ) THEN
    RAISE EXCEPTION 'OVERLOAD';
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
