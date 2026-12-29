-- Wave 3 Vault Polish (post Anti-Inbitah audit):
-- 1. Preserve pending 24h covenant countdown on title/reasons/savings-only edits
--    and immediately apply tighter rule components on mixed edits via internal.inner_demon_tighten.
-- 2. Drop global write advisory lock and session row locks on read-only rpc_vault_read ops
--    (touch/month/history), and roll back internal.inner_demon_promote inside a subtransaction on op='preview'.
-- 3. Allow internal.inner_demon_history to exclude daily buckets (includeBuckets=false)
--    and filter directly by local calendar day (day='YYYY-MM-DD') for instant calendar inspection.
-- Zero RPC function overloads; explicit WHERE clauses on every UPDATE/DELETE (ADR-001).

CREATE OR REPLACE FUNCTION internal.inner_demon_tighten(p_before jsonb, p_after jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT jsonb_build_object(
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
$$;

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
      SELECT draft->>'title', draft->'reasons', t, zone FROM internal.wave3_clock(t)
      RETURNING * INTO h;
    target1 := h.id::text;
    revision1 := h.revision;
    PERFORM internal.inner_demon_append(h.id, t, rules);
    INSERT INTO internal.inner_demon_streaks(habit_id, streak_started_at) VALUES (h.id, t);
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

CREATE OR REPLACE FUNCTION internal.inner_demon_history(q jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  WITH habit AS (
    SELECT id, zone FROM internal.inner_demon_habits WHERE id = (q->>'habitId')::uuid
  ), feed AS (
    SELECT e.occurred_at t, e.id, 'events' section,
      jsonb_build_object(
        'id', e.id, 'kind', e.kind, 'occurredAt', e.occurred_at,
        'trigger', e.trigger_tag, 'mood', e.mood, 'note', e.note,
        'delta', coalesce(e.payload->'paid', e.payload->'loss')
      ) item
    FROM internal.inner_demon_events e
    JOIN habit h ON h.id = e.habit_id
    WHERE q->>'day' IS NULL OR (e.occurred_at AT TIME ZONE h.zone)::date = (q->>'day')::date
    UNION ALL
    SELECT s.streak_started_at, s.id, 'runs',
      jsonb_build_object('id', s.id, 'start', s.streak_started_at, 'end', s.ended_at)
    FROM internal.inner_demon_streaks s
    JOIN habit h ON h.id = s.habit_id
    WHERE q->>'day' IS NULL
    UNION ALL
    SELECT b.due_at, b.id, 'buckets',
      jsonb_build_object(
        'id', b.id, 'habitId', b.habit_id, 'runId', b.streak_id, 'day', b.day_no,
        'dueAt', b.due_at, 'kind', b.kind,
        'payout', internal.inner_demon_vector(b.qi, b.stones, b.essence, b.contribution),
        'record', b.record_bonus, 'ruleRev', b.rule_rev,
        'claimedAt', b.claimed_at, 'voidedAt', b.voided_at
      )
    FROM internal.inner_demon_buckets b
    JOIN habit h ON h.id = b.habit_id
    WHERE q->>'day' IS NULL AND coalesce((q->>'includeBuckets')::boolean, true)
  ), page AS (
    SELECT * FROM feed
    WHERE q->>'cursor' IS NULL
      OR (t, id) < (split_part(q->>'cursor', '|', 1)::timestamptz, split_part(q->>'cursor', '|', 2)::uuid)
    ORDER BY t DESC, id DESC
    LIMIT least(50, coalesce((q->>'limit')::int, 30)) + 1
  ), shown AS (
    SELECT * FROM page
    ORDER BY t DESC, id DESC
    LIMIT least(50, coalesce((q->>'limit')::int, 30))
  )
  SELECT jsonb_build_object(
    'events', coalesce(jsonb_agg(item ORDER BY t DESC, id DESC) FILTER (WHERE section = 'events'), '[]'),
    'runs', coalesce(jsonb_agg(item ORDER BY t DESC, id DESC) FILTER (WHERE section = 'runs'), '[]'),
    'buckets', coalesce(jsonb_agg(item ORDER BY t DESC, id DESC) FILTER (WHERE section = 'buckets'), '[]'),
    'nextCursor', CASE WHEN (SELECT count(*) FROM page) > count(*) THEN
      (SELECT (to_jsonb(t)#>>'{}') || '|' || id FROM shown ORDER BY t, id LIMIT 1) END
  )
  FROM shown
$$;

CREATE OR REPLACE FUNCTION internal.inner_demon_require(p_session_hash text, p_lease_hash text, p_touch boolean) RETURNS void
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
DECLARE v_at timestamptz := coalesce(nullif(current_setting('app.wave3_at', true), '')::timestamptz, clock_timestamp());
BEGIN
  IF p_touch THEN
    PERFORM 1 FROM public.sessions s
    JOIN internal.inner_demon_leases l ON l.session_hash = s.token_hash
    WHERE s.token_hash = p_session_hash AND l.lease_hash = p_lease_hash
      AND s.expires_at > v_at AND l.expires_at > v_at
      AND l.touched_at > v_at - interval '3 minutes'
      AND l.issued_at > v_at - interval '1 hour' AND l.issued_at <= v_at
    FOR UPDATE OF l;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
    UPDATE internal.inner_demon_leases
      SET touched_at = v_at,
          expires_at = least(v_at + interval '3 minutes', issued_at + interval '1 hour')
      WHERE session_hash = p_session_hash AND lease_hash = p_lease_hash;
  ELSE
    PERFORM 1 FROM public.sessions s
    JOIN internal.inner_demon_leases l ON l.session_hash = s.token_hash
    WHERE s.token_hash = p_session_hash AND l.lease_hash = p_lease_hash
      AND s.expires_at > v_at AND l.expires_at > v_at
      AND l.touched_at > v_at - interval '3 minutes'
      AND l.issued_at > v_at - interval '1 hour' AND l.issued_at <= v_at;
    IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.rpc_vault_read(p_session_hash text, p_lease_hash text, p_query jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  v_at timestamptz;
  result jsonb;
  op text := p_query->>'op';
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
    SELECT jsonb_build_object(
      'serverNow', v_at,
      'todayIso', today,
      'revision', revision,
      'whisper', whisper,
      'covenant', covenant,
      'wound', internal.inner_demon_wound(v_at),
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
