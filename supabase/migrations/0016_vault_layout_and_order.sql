-- Cultivation Tracker — Migration 0016
-- Persist Stealth Vault display mode ('cards' | 'grid' | 'compact' | 'minimal')
-- and custom habit order inside RLS-locked internal.inner_demon_preferences
-- (zero localStorage privacy leaks, automatic cross-device sync, lossless Backup v2 compatibility).

ALTER TABLE internal.inner_demon_preferences
  ADD COLUMN IF NOT EXISTS view_mode text DEFAULT 'cards',
  ADD COLUMN IF NOT EXISTS habit_order jsonb DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inner_demon_preferences_view_mode_check'
  ) THEN
    ALTER TABLE internal.inner_demon_preferences
      ADD CONSTRAINT inner_demon_preferences_view_mode_check
      CHECK (view_mode IS NULL OR view_mode IN ('cards', 'grid', 'compact', 'minimal'));
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'inner_demon_preferences_habit_order_check'
  ) THEN
    ALTER TABLE internal.inner_demon_preferences
      ADD CONSTRAINT inner_demon_preferences_habit_order_check
      CHECK (habit_order IS NULL OR jsonb_typeof(habit_order) = 'array');
  END IF;
END $$;

UPDATE internal.inner_demon_preferences
SET view_mode = COALESCE(view_mode, 'cards'),
    habit_order = COALESCE(habit_order, '[]'::jsonb)
WHERE id = 1;

CREATE OR REPLACE FUNCTION internal.inner_demon_layout(p_command jsonb) RETURNS jsonb
LANGUAGE plpgsql
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_mode text;
  v_order jsonb;
  v_clean_order jsonb;
  pref internal.inner_demon_preferences;
BEGIN
  SELECT * INTO pref FROM internal.inner_demon_preferences WHERE id = 1 FOR UPDATE;
  v_mode := COALESCE(pref.view_mode, 'cards');
  v_order := COALESCE(pref.habit_order, '[]'::jsonb);

  IF NOT (p_command ? 'viewMode' OR p_command ? 'habitOrder') THEN
    RAISE EXCEPTION 'INVALID_LAYOUT';
  END IF;

  IF p_command ? 'viewMode' AND p_command->>'viewMode' IS NOT NULL THEN
    v_mode := p_command->>'viewMode';
    IF v_mode NOT IN ('cards', 'grid', 'compact', 'minimal') THEN
      RAISE EXCEPTION 'INVALID_VIEW_MODE';
    END IF;
  END IF;

  IF p_command ? 'habitOrder' AND p_command->'habitOrder' IS NOT NULL THEN
    IF jsonb_typeof(p_command->'habitOrder') <> 'array'
       OR jsonb_array_length(p_command->'habitOrder') > 200 THEN
      RAISE EXCEPTION 'INVALID_HABIT_ORDER';
    END IF;
    -- Keep only existing habit UUIDs, deduplicated in caller order
    SELECT COALESCE(jsonb_agg(to_jsonb(dedup.hid) ORDER BY dedup.first_ord), '[]'::jsonb)
      INTO v_clean_order
    FROM (
      SELECT (e.val)::uuid AS hid, min(e.ord) AS first_ord
      FROM jsonb_array_elements_text(p_command->'habitOrder') WITH ORDINALITY AS e(val, ord)
      JOIN internal.inner_demon_habits h ON h.id = (e.val)::uuid
      GROUP BY (e.val)::uuid
    ) dedup;
    v_order := v_clean_order;
  END IF;

  UPDATE internal.inner_demon_preferences
  SET view_mode = v_mode,
      habit_order = v_order
  WHERE id = 1;

  RETURN jsonb_build_object('viewMode', v_mode, 'habitOrder', v_order);
END $$;

REVOKE ALL ON FUNCTION internal.inner_demon_layout(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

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
      'viewMode', COALESCE(view_mode, 'cards'),
      'habitOrder', COALESCE(habit_order, '[]'::jsonb),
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

REVOKE ALL ON FUNCTION public.rpc_vault_read(text, text, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_vault_read(text, text, jsonb) TO service_role;
REVOKE ALL ON FUNCTION public.rpc_vault_write(text, text, jsonb, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_vault_write(text, text, jsonb, text, text) TO service_role;
