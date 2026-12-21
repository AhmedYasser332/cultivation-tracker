-- Project A: Cultivation Supabase (eu-west-1)
-- Migration 0003: Add explicit WHERE true to 4 RPC DELETE statements for Supabase pg_safeupdate compatibility

CREATE OR REPLACE FUNCTION public.rpc_sync_owner_password(p_password_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_existing RECORD;
  v_epoch INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  SELECT password_hash, session_epoch INTO v_existing FROM public.owner_auth WHERE id = 1;

  IF NOT FOUND THEN
    INSERT INTO public.owner_auth (id, password_hash, session_epoch, updated_at)
    VALUES (1, p_password_hash, 1, now());
    RETURN jsonb_build_object('changed', true, 'inserted', true, 'session_epoch', 1);
  END IF;

  IF v_existing.password_hash IS DISTINCT FROM p_password_hash THEN
    v_epoch := v_existing.session_epoch + 1;
    UPDATE public.owner_auth
    SET password_hash = p_password_hash,
        session_epoch = v_epoch,
        updated_at = now()
    WHERE id = 1;

    DELETE FROM public.sessions WHERE true;

    RETURN jsonb_build_object('changed', true, 'inserted', false, 'session_epoch', v_epoch);
  END IF;

  RETURN jsonb_build_object('changed', false, 'inserted', false, 'session_epoch', v_existing.session_epoch);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_revoke_all_sessions()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_epoch INTEGER;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  UPDATE public.owner_auth
  SET session_epoch = session_epoch + 1,
      updated_at = now()
  WHERE id = 1
  RETURNING session_epoch INTO v_epoch;

  DELETE FROM public.sessions WHERE true;

  RETURN jsonb_build_object('session_epoch', COALESCE(v_epoch, 1));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_apply_toggl_sync(
  p_lock_owner_id TEXT,
  p_freeze_before TIMESTAMPTZ,
  p_quarantine_upserts JSONB,
  p_current_over_threshold_ids BIGINT[],
  p_reconcile_from TIMESTAMPTZ,
  p_raw_entries_cache JSONB,
  p_active_entry_json JSONB,
  p_candidate_blocks JSONB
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

  -- Lock fencing check
  IF NOT EXISTS (
    SELECT 1 FROM public.sync_locks
    WHERE lock_key = 'sync:toggl'
      AND owner_id = p_lock_owner_id
      AND expires_at > now()
  ) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'SYNC_IN_PROGRESS', 'detail', 'Toggl sync lock lost or expired'));
  END IF;

  -- Replace raw entries cache atomically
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
      updated_at = now()
  WHERE id = 1;

  -- Upsert over-threshold entries (clamping capped_duration_sec cleanly if raw shrank)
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

  -- Delete stale pending rows >= reconcile_from (never altering dismissed or late pending rows)
  DELETE FROM public.toggl_quarantine
  WHERE status = 'pending'
    AND raw_stop_at >= p_reconcile_from
    AND NOT (toggl_entry_id = ANY(COALESCE(p_current_over_threshold_ids, ARRAY[]::BIGINT[])));

  SELECT qi_delta, stone_delta INTO v_res
  FROM internal.reconcile_toggl_blocks(p_freeze_before, p_candidate_blocks, 'toggl');

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object('qiDelta', COALESCE(v_res.qi_delta, 0), 'stoneDelta', COALESCE(v_res.stone_delta, 0))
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

  -- Strictly empty workspace guard (zero rows across operational tables & fresh v1 state)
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
     OR EXISTS (SELECT 1 FROM public.audit_log) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'WORKSPACE_NOT_EMPTY'));
  END IF;

  IF p_backup -> 'settings_versions' IS NULL
     OR jsonb_typeof(p_backup -> 'settings_versions') <> 'array'
     OR jsonb_array_length(p_backup -> 'settings_versions') < 1 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Backup must contain at least 1 settings_versions row'));
  END IF;

  -- Allow deleting seeded settings_versions v1 strictly inside empty-workspace restore
  PERFORM set_config('app.restore_empty_workspace', 'true', true);
  DELETE FROM public.settings_versions WHERE true;

  -- 1. Realms (upsert)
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

  -- 2. Settings versions (preserving original IDs for FK references)
  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'settings_versions', '[]'::jsonb))
  LOOP
    INSERT INTO public.settings_versions (id, version_num, effective_from, config_json, change_summary, created_at)
    VALUES (
      (v_rec ->> 'id')::BIGINT, (v_rec ->> 'version_num')::INTEGER, (v_rec ->> 'effective_from')::TIMESTAMPTZ,
      v_rec -> 'config_json', v_rec ->> 'change_summary', COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, now())
    );
  END LOOP;

  -- 3. Pending settings
  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'pending_settings_changes', '[]'::jsonb))
  LOOP
    INSERT INTO public.pending_settings_changes (setting_key, proposed_value, previous_value, reason, queued_at, effective_at)
    VALUES (
      v_rec ->> 'setting_key', v_rec -> 'proposed_value', v_rec -> 'previous_value',
      v_rec ->> 'reason', (v_rec ->> 'queued_at')::TIMESTAMPTZ, (v_rec ->> 'effective_at')::TIMESTAMPTZ
    );
  END LOOP;

  -- 4. Ledger entries (AFTER INSERT trigger materializes account_state balances from 0!)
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

  -- 5. Dependent tables
  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'voided_manual_entries', '[]'::jsonb))
  LOOP
    INSERT INTO public.voided_manual_entries (original_ledger_id, reversal_ledger_id, voided_at)
    VALUES ((v_rec ->> 'original_ledger_id')::BIGINT, (v_rec ->> 'reversal_ledger_id')::BIGINT, COALESCE((v_rec ->> 'voided_at')::TIMESTAMPTZ, now()));
  END LOOP;

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'seclusion_blocks', '[]'::jsonb))
  LOOP
    INSERT INTO public.seclusion_blocks (
      block_key, source, settings_version_id, start_at, end_at, effective_date, active_seconds, excluded_gap_seconds,
      constituent_entry_ids, dao_heart_bonus_pct, net_qi, net_stones, is_frozen, is_active, updated_at
    )
    VALUES (
      v_rec ->> 'block_key', v_rec ->> 'source', (v_rec ->> 'settings_version_id')::BIGINT,
      (v_rec ->> 'start_at')::TIMESTAMPTZ, (v_rec ->> 'end_at')::TIMESTAMPTZ, (v_rec ->> 'effective_date')::DATE,
      (v_rec ->> 'active_seconds')::INTEGER, COALESCE((v_rec ->> 'excluded_gap_seconds')::INTEGER, 0),
      ARRAY(SELECT jsonb_array_elements_text(v_rec -> 'constituent_entry_ids')::BIGINT),
      (v_rec ->> 'dao_heart_bonus_pct')::NUMERIC, (v_rec ->> 'net_qi')::BIGINT, (v_rec ->> 'net_stones')::BIGINT,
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

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'audit_log', '[]'::jsonb))
  LOOP
    INSERT INTO public.audit_log (id, event_type, payload_json, created_at)
    VALUES ((v_rec ->> 'id')::BIGINT, v_rec ->> 'event_type', v_rec -> 'payload_json', COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, now()));
  END LOOP;

  -- Assert exact ledger-trigger balance parity with exported account_state (NULL-safe via IS DISTINCT FROM)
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

  -- Restore non-derived account_state columns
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
      updated_at = now()
  WHERE id = 1;

  -- Reset BIGSERIAL sequences cleanly
  SELECT MAX(id) INTO v_max_id FROM public.ledger_entries;
  PERFORM setval(pg_get_serial_sequence('public.ledger_entries', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.settings_versions;
  PERFORM setval(pg_get_serial_sequence('public.settings_versions', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.audit_log;
  PERFORM setval(pg_get_serial_sequence('public.audit_log', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('backup_restored', jsonb_build_object('restored_at', now(), 'exported_at', p_backup ->> 'exported_at'));

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('restored', true));
END;
$$;

DO $$
DECLARE
  v_fn TEXT;
BEGIN
  FOR v_fn IN
    SELECT p.oid::regprocedure::TEXT
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('rpc_sync_owner_password', 'rpc_revoke_all_sessions', 'rpc_apply_toggl_sync', 'rpc_restore_backup')
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', v_fn);
  END LOOP;
END $$;
