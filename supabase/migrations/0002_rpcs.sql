-- Project A: Cultivation Supabase (eu-west-1)
-- Migration 0002: Atomic SECURITY DEFINER RPCs (granted strictly to service_role)

-- ============================================================================
-- 1. Auth, Rate Limits & Connector Secret/Baseline RPCs
-- ============================================================================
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

CREATE OR REPLACE FUNCTION public.rpc_record_auth_failure(p_ip_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_rec RECORD;
  v_attempts INTEGER;
  v_locked_until TIMESTAMPTZ;
  v_retry_sec INTEGER := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('auth_rate_limit:' || p_ip_hash));

  SELECT failed_attempts, locked_until INTO v_rec
  FROM public.auth_rate_limits
  WHERE ip_hash = p_ip_hash;

  IF FOUND AND v_rec.locked_until IS NOT NULL AND v_rec.locked_until > now() THEN
    v_retry_sec := GREATEST(1, CEIL(EXTRACT(EPOCH FROM (v_rec.locked_until - now())))::INTEGER);
    RETURN jsonb_build_object(
      'failed_attempts', v_rec.failed_attempts,
      'locked_until', v_rec.locked_until,
      'retry_after_seconds', v_retry_sec
    );
  END IF;

  IF NOT FOUND OR (v_rec.locked_until IS NOT NULL AND v_rec.locked_until <= now()) THEN
    v_attempts := 1;
  ELSE
    v_attempts := v_rec.failed_attempts + 1;
  END IF;

  IF v_attempts >= 5 THEN
    v_locked_until := now() + interval '15 minutes';
    v_retry_sec := 900;
  ELSE
    v_locked_until := NULL;
  END IF;

  INSERT INTO public.auth_rate_limits (ip_hash, failed_attempts, locked_until, updated_at)
  VALUES (p_ip_hash, v_attempts, v_locked_until, now())
  ON CONFLICT (ip_hash) DO UPDATE
  SET failed_attempts = EXCLUDED.failed_attempts,
      locked_until = EXCLUDED.locked_until,
      updated_at = now();

  RETURN jsonb_build_object(
    'failed_attempts', v_attempts,
    'locked_until', v_locked_until,
    'retry_after_seconds', v_retry_sec
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_clear_auth_failures(p_ip_hash TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
BEGIN
  DELETE FROM public.auth_rate_limits WHERE ip_hash = p_ip_hash;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_save_connector_secret_and_baseline(
  p_source TEXT,
  p_ciphertext TEXT,
  p_iv TEXT,
  p_auth_tag TEXT,
  p_masked_hint TEXT,
  p_initial_baseline TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  INSERT INTO public.connector_secrets (source, ciphertext, iv, auth_tag, masked_hint, status, updated_at)
  VALUES (p_source, p_ciphertext, p_iv, p_auth_tag, p_masked_hint, 'connected', now())
  ON CONFLICT (source) DO UPDATE
  SET ciphertext = EXCLUDED.ciphertext,
      iv = EXCLUDED.iv,
      auth_tag = EXCLUDED.auth_tag,
      masked_hint = EXCLUDED.masked_hint,
      status = 'connected',
      updated_at = now();

  -- Strictly write-once baselines via COALESCE so reconnecting never backdates/resets history
  IF p_source = 'toggl' AND p_initial_baseline IS NOT NULL THEN
    UPDATE public.account_state
    SET toggl_baseline_connected_at = COALESCE(toggl_baseline_connected_at, p_initial_baseline::TIMESTAMPTZ),
        updated_at = now()
    WHERE id = 1;
  ELSIF p_source = 'mohasba' AND p_initial_baseline IS NOT NULL THEN
    UPDATE public.account_state
    SET mohasba_baseline_date = COALESCE(mohasba_baseline_date, p_initial_baseline::DATE),
        updated_at = now()
    WHERE id = 1;
  END IF;

  RETURN jsonb_build_object('ok', true, 'source', p_source);
END;
$$;

-- ============================================================================
-- 2. Settings, 24h Cooling-Off & 39-Realm RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_promote_due_settings()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  RETURN internal.promote_due_pending_settings();
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_save_settings(
  p_expected_version INTEGER,
  p_immediate_config JSONB,
  p_queued_changes JSONB DEFAULT '[]'::jsonb,
  p_cancelled_keys TEXT[] DEFAULT ARRAY[]::TEXT[],
  p_finalize_gate BOOLEAN DEFAULT false,
  p_change_summary TEXT DEFAULT NULL,
  p_is_settings_import BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct RECORD;
  v_latest RECORD;
  v_new_version INTEGER;
  v_q JSONB;
  v_key TEXT;
  v_existed BOOLEAN;
  v_effective_at TIMESTAMPTZ;
  v_queued_out JSONB := '[]'::jsonb;
  v_cancelled_out TEXT[] := ARRAY[]::TEXT[];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;

  IF v_acct.settings_version <> p_expected_version THEN
    RETURN jsonb_build_object(
      'status', 409,
      'body', jsonb_build_object('error', 'SETTINGS_VERSION_CONFLICT', 'currentSettingsVersion', v_acct.settings_version)
    );
  END IF;

  IF p_is_settings_import THEN
    IF v_acct.stone_balance < 0 THEN
      RETURN jsonb_build_object(
        'status', 409,
        'body', jsonb_build_object('error', 'RECONCILIATION_DEBT', 'stoneBalance', v_acct.stone_balance)
      );
    END IF;
    IF EXISTS (SELECT 1 FROM public.pending_settings_changes) THEN
      RETURN jsonb_build_object(
        'status', 409,
        'body', jsonb_build_object('error', 'IMPORT_BLOCKED', 'reason', 'PENDING_COOLING_OFF_EXISTS')
      );
    END IF;
  END IF;

  -- Cancel pending keys superseded by immediate tightening edits
  FOREACH v_key IN ARRAY COALESCE(p_cancelled_keys, ARRAY[]::TEXT[])
  LOOP
    DELETE FROM public.pending_settings_changes WHERE setting_key = v_key;
    IF FOUND THEN
      v_cancelled_out := array_append(v_cancelled_out, v_key);
      INSERT INTO public.audit_log (event_type, payload_json)
      VALUES ('cooling_off_cancelled', jsonb_build_object('setting_key', v_key, 'reason', 'superseded_by_tightening'));
    END IF;
  END LOOP;

  -- Queue or replace loosening edits with 24-hour cooling-off
  v_effective_at := now() + interval '24 hours';
  FOR v_q IN SELECT value FROM jsonb_array_elements(COALESCE(p_queued_changes, '[]'::jsonb))
  LOOP
    v_key := v_q ->> 'setting_key';
    SELECT EXISTS(SELECT 1 FROM public.pending_settings_changes WHERE setting_key = v_key) INTO v_existed;

    INSERT INTO public.pending_settings_changes (setting_key, proposed_value, previous_value, reason, queued_at, effective_at)
    VALUES (v_key, v_q -> 'proposed_value', v_q -> 'previous_value', COALESCE(v_q ->> 'reason', 'economy_loosening'), now(), v_effective_at)
    ON CONFLICT (setting_key) DO UPDATE
    SET proposed_value = EXCLUDED.proposed_value,
        previous_value = EXCLUDED.previous_value,
        reason = EXCLUDED.reason,
        queued_at = now(),
        effective_at = v_effective_at;

    INSERT INTO public.audit_log (event_type, payload_json)
    VALUES (
      CASE WHEN v_existed THEN 'cooling_off_replaced' ELSE 'cooling_off_queued' END,
      jsonb_build_object('setting_key', v_key, 'proposed_value', v_q -> 'proposed_value', 'effective_at', v_effective_at)
    );

    v_queued_out := v_queued_out || jsonb_build_array(jsonb_build_object('key', v_key, 'effectiveAt', v_effective_at));
  END LOOP;

  SELECT id, version_num, effective_from INTO v_latest
  FROM public.settings_versions
  ORDER BY version_num DESC
  LIMIT 1;

  v_new_version := v_latest.version_num + 1;

  INSERT INTO public.settings_versions (version_num, effective_from, config_json, change_summary)
  VALUES (
    v_new_version,
    GREATEST(now(), v_latest.effective_from + interval '1 millisecond'),
    p_immediate_config,
    COALESCE(p_change_summary, CASE WHEN p_is_settings_import THEN 'settings_imported' ELSE 'settings_saved' END)
  );

  UPDATE public.account_state
  SET settings_version = v_new_version,
      gate_initialized = CASE WHEN p_finalize_gate THEN true ELSE gate_initialized END,
      updated_at = now()
  WHERE id = 1;

  IF p_finalize_gate AND NOT v_acct.gate_initialized THEN
    INSERT INTO public.audit_log (event_type, payload_json)
    VALUES ('gate_initialized', jsonb_build_object('version_num', v_new_version));
  END IF;

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    CASE WHEN p_is_settings_import THEN 'settings_imported' ELSE 'settings_saved' END,
    jsonb_build_object(
      'version_num', v_new_version,
      'queued_count', jsonb_array_length(v_queued_out),
      'cancelled_keys', to_jsonb(v_cancelled_out)
    )
  );

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'newSettingsVersion', v_new_version,
      'queuedCoolingOff', v_queued_out,
      'cancelledPending', to_jsonb(v_cancelled_out),
      'gateInitialized', (v_acct.gate_initialized OR p_finalize_gate)
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_cancel_pending_setting(p_setting_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  DELETE FROM public.pending_settings_changes WHERE setting_key = p_setting_key;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 404, 'body', jsonb_build_object('error', 'NOT_FOUND'));
  END IF;

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('cooling_off_cancelled', jsonb_build_object('setting_key', p_setting_key, 'reason', 'user_cancelled'));

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('cancelled', true, 'key', p_setting_key));
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_replace_realms(p_realms_json JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_count INTEGER;
  v_rec RECORD;
  v_prev_threshold BIGINT := -1;
  v_expected_rank INTEGER := 1;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));

  IF p_realms_json IS NULL OR jsonb_typeof(p_realms_json) <> 'array' THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Expected array of 39 realms'));
  END IF;

  v_count := jsonb_array_length(p_realms_json);
  IF v_count <> 39 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Must supply exactly 39 realms'));
  END IF;

  FOR v_rec IN
    SELECT
      (r ->> 'rank')::INTEGER AS rank,
      r ->> 'tier' AS tier,
      r ->> 'name_en' AS name_en,
      r ->> 'name_ar' AS name_ar,
      (r ->> 'base_qi_threshold')::BIGINT AS base_qi_threshold,
      r ->> 'lore_summary' AS lore_summary,
      r ->> 'breakthrough_sign' AS breakthrough_sign
    FROM jsonb_array_elements(p_realms_json) r
    ORDER BY (r ->> 'rank')::INTEGER ASC
  LOOP
    IF v_rec.rank IS NULL
       OR v_rec.rank IS DISTINCT FROM v_expected_rank
       OR v_rec.base_qi_threshold IS NULL
       OR v_rec.base_qi_threshold < 0
       OR v_rec.base_qi_threshold <= v_prev_threshold THEN
      RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Realms must be ranks 1..39 with strictly monotonic thresholds'));
    END IF;
    v_prev_threshold := v_rec.base_qi_threshold;
    v_expected_rank := v_expected_rank + 1;
  END LOOP;

  FOR v_rec IN
    SELECT
      (r ->> 'rank')::INTEGER AS rank,
      r ->> 'tier' AS tier,
      r ->> 'name_en' AS name_en,
      r ->> 'name_ar' AS name_ar,
      (r ->> 'base_qi_threshold')::BIGINT AS base_qi_threshold,
      r ->> 'lore_summary' AS lore_summary,
      r ->> 'breakthrough_sign' AS breakthrough_sign
    FROM jsonb_array_elements(p_realms_json) r
  LOOP
    INSERT INTO public.realm_definitions (rank, tier, name_en, name_ar, base_qi_threshold, lore_summary, breakthrough_sign)
    VALUES (v_rec.rank, v_rec.tier, v_rec.name_en, v_rec.name_ar, v_rec.base_qi_threshold, v_rec.lore_summary, v_rec.breakthrough_sign)
    ON CONFLICT (rank) DO UPDATE
    SET tier = EXCLUDED.tier,
        name_en = EXCLUDED.name_en,
        name_ar = EXCLUDED.name_ar,
        base_qi_threshold = EXCLUDED.base_qi_threshold,
        lore_summary = EXCLUDED.lore_summary,
        breakthrough_sign = EXCLUDED.breakthrough_sign;
  END LOOP;

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('realms_updated', jsonb_build_object('count', 39));

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('ok', true, 'count', 39));
END;
$$;

-- ============================================================================
-- 3. Toggl Budget, Sync Locks & Sync Application RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_reserve_toggl_budget(
  p_caller TEXT,
  p_endpoint TEXT,
  p_limit INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_count INTEGER;
  v_oldest TIMESTAMPTZ;
  v_retry INTEGER;
  v_log_id BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('toggl_budget'));

  SELECT COUNT(*)::INTEGER, MIN(requested_at)
  INTO v_count, v_oldest
  FROM public.toggl_http_budget_log
  WHERE requested_at > now() - interval '60 minutes';

  IF v_count >= p_limit THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_oldest + interval '60 minutes') - now())))::INTEGER);
    RETURN jsonb_build_object(
      'allowed', false,
      'used', v_count,
      'limit', p_limit,
      'retry_after_seconds', v_retry
    );
  END IF;

  INSERT INTO public.toggl_http_budget_log (endpoint, caller)
  VALUES (p_endpoint, p_caller)
  RETURNING id INTO v_log_id;

  RETURN jsonb_build_object(
    'allowed', true,
    'log_id', v_log_id,
    'used', v_count + 1,
    'limit', p_limit,
    'retry_after_seconds', 0
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_acquire_sync_lock(
  p_lock_key TEXT,
  p_owner_id TEXT,
  p_ttl_seconds INTEGER DEFAULT 300
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_existing RECORD;
  v_source TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('sync_lock:' || p_lock_key));

  SELECT owner_id, expires_at INTO v_existing
  FROM public.sync_locks
  WHERE lock_key = p_lock_key;

  IF FOUND AND v_existing.expires_at > now() AND v_existing.owner_id <> p_owner_id THEN
    RETURN false;
  END IF;

  -- Sweep orphaned running sync_runs for this source if taking over an expired lease
  IF p_lock_key LIKE 'sync:%' THEN
    v_source := substring(p_lock_key FROM 6);
    IF v_source IN ('toggl', 'timestripe', 'mohasba') THEN
      UPDATE public.sync_runs
      SET status = 'error',
          error_code = 'ORPHANED_RUN',
          error_message = 'Sync lock expired before completion',
          finished_at = now()
      WHERE source = v_source
        AND status = 'running';
    END IF;
  END IF;

  INSERT INTO public.sync_locks (lock_key, owner_id, acquired_at, expires_at)
  VALUES (p_lock_key, p_owner_id, now(), now() + make_interval(secs => p_ttl_seconds))
  ON CONFLICT (lock_key) DO UPDATE
  SET owner_id = EXCLUDED.owner_id,
      acquired_at = now(),
      expires_at = EXCLUDED.expires_at;

  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_renew_sync_lock(
  p_lock_key TEXT,
  p_owner_id TEXT,
  p_ttl_seconds INTEGER DEFAULT 300
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
BEGIN
  UPDATE public.sync_locks
  SET expires_at = now() + make_interval(secs => p_ttl_seconds)
  WHERE lock_key = p_lock_key
    AND owner_id = p_owner_id
    AND expires_at > now();

  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_release_sync_lock(
  p_lock_key TEXT,
  p_owner_id TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
BEGIN
  DELETE FROM public.sync_locks
  WHERE lock_key = p_lock_key
    AND owner_id = p_owner_id;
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
  p_params_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_idem RECORD;
  v_q RECORD;
  v_acct RECORD;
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
      -- Check conflict STRICTLY BEFORE mutating toggl_quarantine so 409 commits zero partial state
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
        v_late_qi := ROUND(((p_late_block ->> 'base_qi')::NUMERIC) * (1.0 + COALESCE(v_acct.dao_heart_bonus_pct, 0) / 100.0))::BIGINT;
        v_late_stones := (p_late_block ->> 'target_stones')::BIGINT;

        INSERT INTO public.seclusion_blocks (
          block_key, source, settings_version_id, start_at, end_at, effective_date,
          active_seconds, excluded_gap_seconds, constituent_entry_ids, dao_heart_bonus_pct,
          net_qi, net_stones, is_frozen, is_active, updated_at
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
          COALESCE(v_acct.dao_heart_bonus_pct, 0),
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
      -- Non-late resolution requires Toggl lock fencing and cache freshness check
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
      FROM internal.reconcile_toggl_blocks(p_freeze_before, p_candidate_blocks, 'quarantine');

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
    v_d_qi := COALESCE((v_op ->> 'qi_delta')::BIGINT, 0);
    v_d_stones := COALESCE((v_op ->> 'stone_delta')::BIGINT, 0);

    INSERT INTO public.timestripe_goals_state (
      goal_id, space_id, title, horizon, status, first_credited_at,
      settings_version_id, dao_heart_bonus_pct, credited_qi, credited_stones, net_qi, net_stones, updated_at
    )
    VALUES (
      v_op ->> 'goal_id',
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
        v_op ->> 'goal_id',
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

CREATE OR REPLACE FUNCTION public.rpc_apply_mohasba_sync(
  p_lock_owner_id TEXT,
  p_dao_heart_score NUMERIC,
  p_dao_heart_bonus_pct NUMERIC,
  p_catalog_periods JSONB,
  p_catalog_actions JSONB,
  p_catalog_settings JSONB,
  p_state_ops JSONB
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
      dao_heart_bonus_pct = p_dao_heart_bonus_pct,
      dao_heart_computed_at = now(),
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

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('qiDelta', v_total_qi, 'stoneDelta', v_total_stones));
END;
$$;

-- ============================================================================
-- 4. Breakthrough, Manual Entry, Shop, Unlock & Backup RPCs
-- ============================================================================
CREATE OR REPLACE FUNCTION public.rpc_breakthrough(
  p_expected_rank INTEGER,
  p_claim_all BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_acct RECORD;
  v_cfg JSONB;
  v_scale NUMERIC;
  v_req_dh BOOLEAN;
  v_min_dh NUMERIC;
  v_target_rank INTEGER;
  v_next_threshold BIGINT;
  v_from_rank INTEGER;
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
  v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
  v_req_dh := COALESCE((v_cfg #>> '{progression,require_dao_heart_for_breakthrough}')::BOOLEAN, false);
  v_min_dh := COALESCE((v_cfg #>> '{progression,min_breakthrough_dao_heart}')::NUMERIC, 60);

  IF v_req_dh AND v_acct.dao_heart_score < v_min_dh THEN
    RETURN jsonb_build_object(
      'status', 403,
      'body', jsonb_build_object('error', 'DAO_HEART_TOO_LOW', 'required', v_min_dh, 'current', v_acct.dao_heart_score)
    );
  END IF;

  v_from_rank := v_acct.current_realm_rank;
  v_target_rank := v_from_rank;

  LOOP
    EXIT WHEN v_target_rank >= 39;
    SELECT ROUND(base_qi_threshold * v_scale)::BIGINT INTO v_next_threshold
    FROM public.realm_definitions
    WHERE rank = v_target_rank + 1;

    IF v_acct.cumulative_qi < v_next_threshold THEN
      EXIT;
    END IF;

    v_target_rank := v_target_rank + 1;
    EXIT WHEN NOT p_claim_all;
  END LOOP;

  IF v_target_rank = v_from_rank THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'INSUFFICIENT_QI', 'requiredQi', v_next_threshold, 'cumulativeQi', v_acct.cumulative_qi));
  END IF;

  UPDATE public.account_state
  SET current_realm_rank = v_target_rank,
      updated_at = now()
  WHERE id = 1;

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('breakthrough', jsonb_build_object('from_rank', v_from_rank, 'to_rank', v_target_rank, 'cumulative_qi', v_acct.cumulative_qi));

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object('fromRank', v_from_rank, 'toRank', v_target_rank, 'advancedCount', v_target_rank - v_from_rank)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_record_manual_entry(
  p_effective_date DATE,
  p_title TEXT,
  p_qi_delta BIGINT,
  p_requested_stones BIGINT,
  p_stone_eligible BOOLEAN,
  p_metadata JSONB,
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
  v_cap BIGINT;
  v_used BIGINT;
  v_remaining BIGINT;
  v_granted_stones BIGINT := 0;
  v_ledger_id BIGINT;
  v_acct RECORD;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  v_cap := COALESCE((v_cfg #>> '{manual,daily_stone_cap}')::BIGINT, 24);

  IF p_stone_eligible AND p_requested_stones > 0 THEN
    SELECT COALESCE(SUM(stone_delta), 0)::BIGINT INTO v_used
    FROM public.ledger_entries
    WHERE source = 'manual'
      AND effective_date = p_effective_date;

    v_remaining := GREATEST(0, v_cap - GREATEST(0, v_used));
    v_granted_stones := LEAST(p_requested_stones, v_remaining);
  END IF;

  INSERT INTO public.ledger_entries (
    source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
  )
  VALUES (
    'manual',
    NULL,
    'earn',
    p_qi_delta,
    v_granted_stones,
    0,
    p_effective_date,
    p_title,
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('requested_stones', p_requested_stones, 'granted_stones', v_granted_stones)
  )
  RETURNING id INTO v_ledger_id;

  SELECT cumulative_qi, stone_balance, credit_balance INTO v_acct FROM public.account_state WHERE id = 1;

  v_body := jsonb_build_object(
    'ledgerId', v_ledger_id,
    'qiDelta', p_qi_delta,
    'stoneDelta', v_granted_stones,
    'requestedStones', p_requested_stones,
    'dailyCap', v_cap,
    'cumulativeQi', v_acct.cumulative_qi,
    'stoneBalance', v_acct.stone_balance,
    'creditBalance', v_acct.credit_balance
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 201, v_body);
  RETURN jsonb_build_object('status', 201, 'body', v_body);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_void_manual_entry(
  p_original_ledger_id BIGINT,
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
  v_orig RECORD;
  v_rev_id BIGINT;
  v_acct RECORD;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT * INTO v_orig FROM public.ledger_entries WHERE id = p_original_ledger_id;
  IF NOT FOUND OR v_orig.source <> 'manual' OR v_orig.kind <> 'earn' THEN
    RETURN jsonb_build_object('status', 404, 'body', jsonb_build_object('error', 'NOT_FOUND'));
  END IF;

  IF EXISTS (SELECT 1 FROM public.voided_manual_entries WHERE original_ledger_id = p_original_ledger_id) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_VOIDED'));
  END IF;

  -- Reversal strictly uses original effective_date to prevent cross-day daily cap inflation
  INSERT INTO public.ledger_entries (
    source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
  )
  VALUES (
    'manual',
    'void:' || p_original_ledger_id::TEXT,
    'manual_void',
    -v_orig.qi_delta,
    -v_orig.stone_delta,
    0,
    v_orig.effective_date,
    'إلغاء قيد يدوي: ' || v_orig.title,
    jsonb_build_object('original_ledger_id', p_original_ledger_id)
  )
  RETURNING id INTO v_rev_id;

  INSERT INTO public.voided_manual_entries (original_ledger_id, reversal_ledger_id)
  VALUES (p_original_ledger_id, v_rev_id);

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('manual_voided', jsonb_build_object('original_ledger_id', p_original_ledger_id, 'reversal_ledger_id', v_rev_id));

  SELECT cumulative_qi, stone_balance, credit_balance INTO v_acct FROM public.account_state WHERE id = 1;

  v_body := jsonb_build_object(
    'voided', true,
    'originalLedgerId', p_original_ledger_id,
    'reversalLedgerId', v_rev_id,
    'cumulativeQi', v_acct.cumulative_qi,
    'stoneBalance', v_acct.stone_balance,
    'creditBalance', v_acct.credit_balance
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

CREATE OR REPLACE FUNCTION public.rpc_buy_bundle(
  p_bundle_id TEXT,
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
  v_cost BIGINT;
  v_credits BIGINT;
  v_label TEXT;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  IF p_bundle_id = 'pack_1' THEN
    v_cost := (v_cfg #>> '{novel_gate,single_chapter_cost}')::BIGINT;
    v_credits := 1;
    v_label := 'شراء تذكرة فصل واحد';
  ELSIF p_bundle_id = 'pack_5' THEN
    v_cost := (v_cfg #>> '{novel_gate,bundle_5_cost}')::BIGINT;
    v_credits := 5;
    v_label := 'شراء باقة 5 فصول';
  ELSIF p_bundle_id = 'pack_10' THEN
    v_cost := (v_cfg #>> '{novel_gate,bundle_10_cost}')::BIGINT;
    v_credits := 10;
    v_label := 'شراء باقة 10 فصول';
  ELSE
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Unknown bundleId'));
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;

  IF v_acct.stone_balance < 0 THEN
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'RECONCILIATION_DEBT', 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  END IF;

  IF v_acct.stone_balance < v_cost THEN
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'INSUFFICIENT_FUNDS', 'requiredStones', v_cost, 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  END IF;

  INSERT INTO public.ledger_entries (
    source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
  )
  VALUES (
    'shop',
    p_bundle_id,
    'buy_bundle',
    0,
    -v_cost,
    v_credits,
    p_effective_date,
    v_label,
    jsonb_build_object('bundle_id', p_bundle_id, 'cost_stones', v_cost, 'credits_added', v_credits)
  );

  SELECT stone_balance, credit_balance INTO v_acct FROM public.account_state WHERE id = 1;

  v_body := jsonb_build_object(
    'bundleId', p_bundle_id,
    'creditsAdded', v_credits,
    'costStones', v_cost,
    'stoneBalance', v_acct.stone_balance,
    'creditBalance', v_acct.credit_balance
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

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
  v_cost := COALESCE((v_cfg #>> '{novel_gate,single_chapter_cost}')::BIGINT, 12);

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

  IF v_acct.stone_balance < 0 THEN
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'RECONCILIATION_DEBT', 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  END IF;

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
  ELSE
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'INSUFFICIENT_FUNDS', 'requiredStones', v_cost, 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  END IF;

  -- Plain INSERT (no ON CONFLICT DO NOTHING) so any unexpected duplicate aborts & rolls back debit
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

CREATE OR REPLACE FUNCTION public.rpc_redeem_custom_reward(
  p_item_id UUID,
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
  v_item RECORD;
  v_acct RECORD;
  v_retry INTEGER;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  PERFORM internal.promote_due_pending_settings();

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT * INTO v_item FROM public.custom_rewards WHERE id = p_item_id AND is_archived = false;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('status', 404, 'body', jsonb_build_object('error', 'NOT_FOUND'));
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;

  IF v_acct.stone_balance < 0 THEN
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'RECONCILIATION_DEBT', 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  END IF;

  IF v_acct.stone_balance < v_item.cost_stones THEN
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'INSUFFICIENT_FUNDS', 'requiredStones', v_item.cost_stones, 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  END IF;

  IF v_item.cooldown_minutes > 0 AND v_item.last_redeemed_at IS NOT NULL
     AND v_item.last_redeemed_at + make_interval(mins => v_item.cooldown_minutes) > now() THEN
    v_retry := GREATEST(1, CEIL(EXTRACT(EPOCH FROM ((v_item.last_redeemed_at + make_interval(mins => v_item.cooldown_minutes)) - now())))::INTEGER);
    RETURN jsonb_build_object('status', 429, 'body', jsonb_build_object('error', 'COOLDOWN_ACTIVE', 'retryAfterSeconds', v_retry));
  END IF;

  INSERT INTO public.ledger_entries (
    source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
  )
  VALUES (
    'shop',
    p_item_id::TEXT,
    'redeem_custom',
    0,
    -v_item.cost_stones,
    0,
    p_effective_date,
    'استبدال مكافأة: ' || v_item.title,
    jsonb_build_object('custom_reward_id', p_item_id, 'cost_stones', v_item.cost_stones)
  );

  UPDATE public.custom_rewards SET last_redeemed_at = now() WHERE id = p_item_id;
  SELECT stone_balance, credit_balance INTO v_acct FROM public.account_state WHERE id = 1;

  v_body := jsonb_build_object(
    'redeemed', true,
    'itemId', p_item_id,
    'costStones', v_item.cost_stones,
    'stoneBalance', v_acct.stone_balance,
    'creditBalance', v_acct.credit_balance
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;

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

  -- Strictly omits connector_secrets, sessions, owner_auth, auth_rate_limits, and all Novel DB data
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
    'audit_log', COALESCE((SELECT jsonb_agg(to_jsonb(al) ORDER BY al.id ASC) FROM public.audit_log al), '[]'::jsonb)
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

CREATE OR REPLACE FUNCTION public.rpc_prune_ephemeral_tables()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_idem INTEGER;
  v_sess INTEGER;
  v_budget INTEGER;
  v_rate INTEGER;
BEGIN
  DELETE FROM public.idempotency_keys WHERE expires_at <= now();
  GET DIAGNOSTICS v_idem = ROW_COUNT;

  DELETE FROM public.sessions WHERE expires_at <= now();
  GET DIAGNOSTICS v_sess = ROW_COUNT;

  DELETE FROM public.toggl_http_budget_log WHERE requested_at < now() - interval '24 hours';
  GET DIAGNOSTICS v_budget = ROW_COUNT;

  DELETE FROM public.auth_rate_limits WHERE updated_at < now() - interval '24 hours';
  GET DIAGNOSTICS v_rate = ROW_COUNT;

  RETURN jsonb_build_object('idempotency', v_idem, 'sessions', v_sess, 'toggl_budget', v_budget, 'rate_limits', v_rate);
END;
$$;

-- ============================================================================
-- 5. Strict Role Grants on All Public RPCs (service_role ONLY)
-- ============================================================================
DO $$
DECLARE
  v_fn TEXT;
BEGIN
  FOR v_fn IN
    SELECT p.oid::regprocedure::TEXT
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname LIKE 'rpc_%'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated;', v_fn);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role;', v_fn);
  END LOOP;
END $$;
