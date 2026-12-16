-- Project A: Cultivation Supabase (eu-west-1)
-- Migration 0001: Private internal schema, 24 public tables, RLS default-deny,
-- immutability & balance-sync triggers, canonical seeds, and private internal helpers.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================================
-- 1. Private internal schema (never exposed to PostgREST, zero client grants)
-- ============================================================================
CREATE SCHEMA IF NOT EXISTS internal;
REVOKE ALL ON SCHEMA internal FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================
-- 2. Core Ledger, Account State & Realm Tables (4 tables)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.account_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  current_realm_rank INTEGER NOT NULL DEFAULT 1 CHECK (current_realm_rank BETWEEN 1 AND 39),
  cumulative_qi BIGINT NOT NULL DEFAULT 0,
  stone_balance BIGINT NOT NULL DEFAULT 0,
  credit_balance BIGINT NOT NULL DEFAULT 0,
  gate_initialized BOOLEAN NOT NULL DEFAULT false,
  settings_version INTEGER NOT NULL DEFAULT 1,
  dao_heart_score NUMERIC(5, 2) NOT NULL DEFAULT 0,
  dao_heart_bonus_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  dao_heart_computed_at TIMESTAMPTZ,
  toggl_baseline_connected_at TIMESTAMPTZ,
  toggl_cache_synced_at TIMESTAMPTZ,
  toggl_active_entry_json JSONB,
  timestripe_space_baselines JSONB NOT NULL DEFAULT '{}'::jsonb,
  mohasba_baseline_date DATE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.ledger_entries (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('toggl', 'timestripe', 'mohasba', 'manual', 'shop', 'novel_gate', 'quarantine')),
  external_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('earn', 'reconcile_delta', 'reconcile_reversal', 'manual_void', 'spend_stones', 'buy_bundle', 'unlock_chapter', 'redeem_custom')),
  qi_delta BIGINT NOT NULL DEFAULT 0,
  stone_delta BIGINT NOT NULL DEFAULT 0,
  credit_delta BIGINT NOT NULL DEFAULT 0,
  effective_date DATE NOT NULL,
  title TEXT NOT NULL,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ledger_entries_created_id ON public.ledger_entries (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_source_created ON public.ledger_entries (source, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_entries_date_source ON public.ledger_entries (effective_date, source);

CREATE TABLE IF NOT EXISTS public.voided_manual_entries (
  original_ledger_id BIGINT PRIMARY KEY REFERENCES public.ledger_entries(id),
  reversal_ledger_id BIGINT NOT NULL UNIQUE REFERENCES public.ledger_entries(id),
  voided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.realm_definitions (
  rank INTEGER PRIMARY KEY CHECK (rank BETWEEN 1 AND 39),
  tier TEXT NOT NULL,
  name_en TEXT NOT NULL,
  name_ar TEXT NOT NULL,
  base_qi_threshold BIGINT NOT NULL CHECK (base_qi_threshold >= 0),
  lore_summary TEXT NOT NULL,
  breakthrough_sign TEXT NOT NULL
);

-- ============================================================================
-- 3. Effective-Dated Settings & 24-Hour Cooling-Off Tables (3 tables)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.settings_versions (
  id BIGSERIAL PRIMARY KEY,
  version_num INTEGER NOT NULL UNIQUE,
  effective_from TIMESTAMPTZ NOT NULL,
  config_json JSONB NOT NULL,
  change_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_settings_versions_effective_from ON public.settings_versions (effective_from DESC);

CREATE TABLE IF NOT EXISTS public.pending_settings_changes (
  setting_key TEXT PRIMARY KEY,
  proposed_value JSONB NOT NULL,
  previous_value JSONB NOT NULL,
  reason TEXT NOT NULL,
  queued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  effective_at TIMESTAMPTZ NOT NULL CHECK (effective_at > queued_at)
);

CREATE INDEX IF NOT EXISTS idx_pending_settings_effective_at ON public.pending_settings_changes (effective_at ASC);

CREATE TABLE IF NOT EXISTS public.audit_log (
  id BIGSERIAL PRIMARY KEY,
  event_type TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_log_created_id ON public.audit_log (created_at DESC, id DESC);

-- ============================================================================
-- 4. Connector State, Seclusion Blocks & Quarantine Tables (7 tables)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.seclusion_blocks (
  block_key TEXT PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('toggl', 'quarantine_late')),
  settings_version_id BIGINT NOT NULL REFERENCES public.settings_versions(id),
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ NOT NULL CHECK (end_at >= start_at),
  effective_date DATE NOT NULL,
  active_seconds INTEGER NOT NULL CHECK (active_seconds > 0),
  excluded_gap_seconds INTEGER NOT NULL DEFAULT 0,
  constituent_entry_ids BIGINT[] NOT NULL,
  dao_heart_bonus_pct NUMERIC(5, 2) NOT NULL,
  net_qi BIGINT NOT NULL,
  net_stones BIGINT NOT NULL,
  is_frozen BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_seclusion_blocks_mutable_end ON public.seclusion_blocks (end_at) WHERE is_active = true AND is_frozen = false;
CREATE INDEX IF NOT EXISTS idx_seclusion_blocks_active_date ON public.seclusion_blocks (effective_date DESC) WHERE is_active = true;
CREATE INDEX IF NOT EXISTS idx_seclusion_blocks_frozen_ids ON public.seclusion_blocks USING GIN (constituent_entry_ids) WHERE is_frozen = true;

CREATE TABLE IF NOT EXISTS public.toggl_quarantine (
  toggl_entry_id BIGINT PRIMARY KEY,
  workspace_id BIGINT NOT NULL,
  project_id BIGINT,
  description TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  raw_stop_at TIMESTAMPTZ NOT NULL,
  raw_duration_sec INTEGER NOT NULL CHECK (raw_duration_sec > 0),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'capped', 'dismissed')),
  capped_duration_sec INTEGER CHECK (capped_duration_sec IS NULL OR (capped_duration_sec >= 60 AND capped_duration_sec <= raw_duration_sec)),
  effective_stop_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_toggl_quarantine_pending ON public.toggl_quarantine (created_at DESC) WHERE status = 'pending';

CREATE TABLE IF NOT EXISTS public.toggl_raw_entries_cache (
  toggl_entry_id BIGINT PRIMARY KEY,
  workspace_id BIGINT NOT NULL,
  project_id BIGINT,
  description TEXT,
  start_at TIMESTAMPTZ NOT NULL,
  stop_at TIMESTAMPTZ NOT NULL,
  duration_sec INTEGER NOT NULL CHECK (duration_sec > 0),
  synced_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.toggl_projects (
  project_id BIGINT PRIMARY KEY,
  workspace_id BIGINT NOT NULL,
  name TEXT NOT NULL,
  color TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.timestripe_goals_state (
  goal_id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL,
  title TEXT NOT NULL,
  horizon TEXT,
  status TEXT NOT NULL CHECK (status IN ('baseline_ignored', 'credited', 'reversed')),
  first_credited_at TIMESTAMPTZ,
  settings_version_id BIGINT REFERENCES public.settings_versions(id),
  dao_heart_bonus_pct NUMERIC(5, 2) NOT NULL DEFAULT 0,
  credited_qi BIGINT NOT NULL DEFAULT 0,
  credited_stones BIGINT NOT NULL DEFAULT 0,
  net_qi BIGINT NOT NULL DEFAULT 0,
  net_stones BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_timestripe_goals_credited ON public.timestripe_goals_state (first_credited_at DESC) WHERE status = 'credited';

CREATE TABLE IF NOT EXISTS public.mohasba_sync_state (
  external_key TEXT PRIMARY KEY,
  action_id TEXT NOT NULL,
  log_date DATE NOT NULL,
  settings_version_id BIGINT NOT NULL REFERENCES public.settings_versions(id),
  status TEXT NOT NULL CHECK (status IN ('credited', 'reversed')),
  net_qi BIGINT NOT NULL DEFAULT 0,
  net_stones BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mohasba_sync_state_date ON public.mohasba_sync_state (log_date DESC);

CREATE TABLE IF NOT EXISTS public.mohasba_catalog_cache (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  periods_json JSONB NOT NULL,
  actions_json JSONB NOT NULL,
  mohasba_settings_json JSONB NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ============================================================================
-- 5. Shop & Novel Gate Unlock Ownership (2 tables — IDs only, zero prose)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.custom_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  description TEXT,
  cost_stones INTEGER NOT NULL CHECK (cost_stones > 0),
  cooldown_minutes INTEGER NOT NULL DEFAULT 0 CHECK (cooldown_minutes >= 0),
  last_redeemed_at TIMESTAMPTZ,
  is_archived BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.unlocked_chapters (
  novel_slug TEXT NOT NULL,
  chapter_id INTEGER NOT NULL CHECK (chapter_id >= 1),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('credit', 'stones')),
  ledger_entry_id BIGINT NOT NULL REFERENCES public.ledger_entries(id),
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (novel_slug, chapter_id)
);

-- ============================================================================
-- 6. Auth, Secrets, Idempotency, Quota & Observability Tables (8 tables)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.owner_auth (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  password_hash TEXT NOT NULL,
  session_epoch INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.auth_rate_limits (
  ip_hash TEXT PRIMARY KEY,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.sessions (
  token_hash TEXT PRIMARY KEY,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON public.sessions (expires_at);

CREATE TABLE IF NOT EXISTS public.connector_secrets (
  source TEXT PRIMARY KEY CHECK (source IN ('toggl', 'timestripe', 'mohasba')),
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  masked_hint TEXT NOT NULL,
  key_version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected', 'needs_reconnect', 'disabled')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.idempotency_keys (
  key TEXT PRIMARY KEY,
  route TEXT NOT NULL,
  request_params_hash TEXT NOT NULL,
  response_status INTEGER NOT NULL,
  response_body JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours')
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires_at ON public.idempotency_keys (expires_at);

CREATE TABLE IF NOT EXISTS public.toggl_http_budget_log (
  id BIGSERIAL PRIMARY KEY,
  endpoint TEXT NOT NULL,
  caller TEXT NOT NULL CHECK (caller IN ('cron', 'manual_sync', 'test_connection', 'refresh_projects')),
  status_code INTEGER,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_toggl_budget_requested_at ON public.toggl_http_budget_log (requested_at DESC);

CREATE TABLE IF NOT EXISTS public.sync_locks (
  lock_key TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  acquired_at TIMESTAMPTZ NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS public.sync_runs (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL CHECK (source IN ('toggl', 'timestripe', 'mohasba')),
  trigger TEXT NOT NULL CHECK (trigger IN ('cron', 'manual')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at TIMESTAMPTZ,
  status TEXT NOT NULL CHECK (status IN ('running', 'ok', 'partial', 'error', 'skipped_budget', 'needs_reconnect')),
  fetched_count INTEGER NOT NULL DEFAULT 0,
  qi_delta BIGINT NOT NULL DEFAULT 0,
  stone_delta BIGINT NOT NULL DEFAULT 0,
  error_code TEXT,
  error_message TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_runs_source_started ON public.sync_runs (source, started_at DESC);

-- ============================================================================
-- 7. Immutability & Balance Synchronization Triggers
-- ============================================================================
CREATE OR REPLACE FUNCTION internal.trg_prevent_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'Table %.% is append-only; % is prohibited', TG_TABLE_SCHEMA, TG_TABLE_NAME, TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE OR REPLACE FUNCTION internal.trg_settings_versions_guard()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND current_setting('app.restore_empty_workspace', true) = 'true'
     AND NOT EXISTS (SELECT 1 FROM public.ledger_entries) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'settings_versions is append-only; % is prohibited', TG_OP
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE OR REPLACE FUNCTION internal.trg_sync_account_balances()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.account_state
  SET cumulative_qi = cumulative_qi + NEW.qi_delta,
      stone_balance = stone_balance + NEW.stone_delta,
      credit_balance = credit_balance + NEW.credit_delta,
      updated_at = now()
  WHERE id = 1;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS ledger_entries_no_mutate ON public.ledger_entries;
CREATE TRIGGER ledger_entries_no_mutate
  BEFORE UPDATE OR DELETE ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION internal.trg_prevent_mutation();

DROP TRIGGER IF EXISTS ledger_entries_sync_balances ON public.ledger_entries;
CREATE TRIGGER ledger_entries_sync_balances
  AFTER INSERT ON public.ledger_entries
  FOR EACH ROW EXECUTE FUNCTION internal.trg_sync_account_balances();

DROP TRIGGER IF EXISTS audit_log_no_mutate ON public.audit_log;
CREATE TRIGGER audit_log_no_mutate
  BEFORE UPDATE OR DELETE ON public.audit_log
  FOR EACH ROW EXECUTE FUNCTION internal.trg_prevent_mutation();

DROP TRIGGER IF EXISTS settings_versions_no_mutate ON public.settings_versions;
CREATE TRIGGER settings_versions_no_mutate
  BEFORE UPDATE OR DELETE ON public.settings_versions
  FOR EACH ROW EXECUTE FUNCTION internal.trg_settings_versions_guard();

-- ============================================================================
-- 8. Private internal.* Helpers (Non-PostgREST, Called Inside Public RPCs)
-- ============================================================================
CREATE OR REPLACE FUNCTION internal.jsonb_set_deep(p_doc JSONB, p_path TEXT[], p_val JSONB)
RETURNS JSONB
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_head TEXT;
  v_rest TEXT[];
  v_base JSONB;
  v_child JSONB;
BEGIN
  IF p_path IS NULL OR array_length(p_path, 1) IS NULL THEN
    RETURN p_val;
  END IF;

  v_base := CASE
    WHEN p_doc IS NOT NULL AND jsonb_typeof(p_doc) = 'object' THEN p_doc
    ELSE '{}'::jsonb
  END;

  v_head := p_path[1];
  IF array_length(p_path, 1) = 1 THEN
    RETURN jsonb_set(v_base, ARRAY[v_head], p_val, true);
  END IF;

  v_rest := p_path[2:array_length(p_path, 1)];
  v_child := v_base -> v_head;
  v_child := internal.jsonb_set_deep(v_child, v_rest, p_val);
  RETURN jsonb_set(v_base, ARRAY[v_head], v_child, true);
END;
$$;

CREATE OR REPLACE FUNCTION internal.promote_due_pending_settings()
RETURNS INTEGER
LANGUAGE plpgsql
SET search_path = public, internal, pg_temp
AS $$
DECLARE
  v_promoted_groups INTEGER := 0;
  v_grp RECORD;
  v_row RECORD;
  v_latest RECORD;
  v_cfg JSONB;
  v_parts TEXT[];
  v_map_key TEXT;
  v_existing JSONB;
  v_merged JSONB;
  v_keys TEXT[];
  v_next_version INTEGER;
  v_next_effective TIMESTAMPTZ;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.pending_settings_changes WHERE effective_at <= now()) THEN
    RETURN 0;
  END IF;

  FOR v_grp IN
    SELECT DISTINCT effective_at
    FROM public.pending_settings_changes
    WHERE effective_at <= now()
    ORDER BY effective_at ASC
  LOOP
    SELECT id, version_num, effective_from, config_json
    INTO v_latest
    FROM public.settings_versions
    ORDER BY version_num DESC
    LIMIT 1;

    v_cfg := v_latest.config_json;
    v_keys := ARRAY[]::TEXT[];

    FOR v_row IN
      SELECT setting_key, proposed_value, previous_value, reason
      FROM public.pending_settings_changes
      WHERE effective_at = v_grp.effective_at
      ORDER BY setting_key ASC
    LOOP
      IF v_row.setting_key LIKE 'mohasba.action_rules.%.mode_and_stones' THEN
        v_map_key := substring(v_row.setting_key FROM '^mohasba\.action_rules\.(.+)\.mode_and_stones$');
        v_existing := v_cfg #> ARRAY['mohasba', 'action_rules', v_map_key];
        v_merged := '{"mode":"OFF","base_qi":0,"base_stones":0,"dao_heart_enabled":false}'::jsonb
          || (CASE WHEN v_existing IS NOT NULL AND jsonb_typeof(v_existing) = 'object' THEN v_existing ELSE '{}'::jsonb END)
          || v_row.proposed_value;
        v_cfg := internal.jsonb_set_deep(v_cfg, ARRAY['mohasba', 'action_rules', v_map_key], v_merged);
      ELSIF v_row.setting_key LIKE 'toggl.project_weights.%' THEN
        v_map_key := substring(v_row.setting_key FROM '^toggl\.project_weights\.(.+)$');
        v_cfg := internal.jsonb_set_deep(v_cfg, ARRAY['toggl', 'project_weights', v_map_key], v_row.proposed_value);
      ELSE
        v_parts := string_to_array(v_row.setting_key, '.');
        v_cfg := internal.jsonb_set_deep(v_cfg, v_parts, v_row.proposed_value);
      END IF;

      v_keys := array_append(v_keys, v_row.setting_key);
    END LOOP;

    v_next_version := v_latest.version_num + 1;
    v_next_effective := GREATEST(v_grp.effective_at, v_latest.effective_from + interval '1 millisecond');

    INSERT INTO public.settings_versions (version_num, effective_from, config_json, change_summary)
    VALUES (v_next_version, v_next_effective, v_cfg, 'cooling_off_activated: ' || array_to_string(v_keys, ', '));

    UPDATE public.account_state
    SET settings_version = v_next_version,
        updated_at = now()
    WHERE id = 1;

    DELETE FROM public.pending_settings_changes
    WHERE effective_at = v_grp.effective_at;

    INSERT INTO public.audit_log (event_type, payload_json)
    VALUES (
      'cooling_off_activated',
      jsonb_build_object(
        'version_num', v_next_version,
        'effective_at', v_grp.effective_at,
        'keys', to_jsonb(v_keys)
      )
    );

    v_promoted_groups := v_promoted_groups + 1;
  END LOOP;

  RETURN v_promoted_groups;
END;
$$;

CREATE OR REPLACE FUNCTION internal.check_idempotency(
  p_key TEXT,
  p_route TEXT,
  p_params_hash TEXT
)
RETURNS TABLE(found BOOLEAN, status_code INTEGER, body JSONB)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rec RECORD;
BEGIN
  DELETE FROM public.idempotency_keys WHERE key = p_key AND expires_at <= now();

  SELECT route, request_params_hash, response_status, response_body
  INTO v_rec
  FROM public.idempotency_keys
  WHERE key = p_key;

  IF NOT FOUND THEN
    RETURN QUERY SELECT false, NULL::INTEGER, NULL::JSONB;
    RETURN;
  END IF;

  IF v_rec.route <> p_route OR v_rec.request_params_hash <> p_params_hash THEN
    RETURN QUERY SELECT true, 422, jsonb_build_object('error', 'IDEMPOTENCY_KEY_REUSE_MISMATCH');
    RETURN;
  END IF;

  RETURN QUERY SELECT true, v_rec.response_status, v_rec.response_body;
END;
$$;

CREATE OR REPLACE FUNCTION internal.store_idempotency(
  p_key TEXT,
  p_route TEXT,
  p_params_hash TEXT,
  p_status INTEGER,
  p_body JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.idempotency_keys (key, route, request_params_hash, response_status, response_body, expires_at)
  VALUES (p_key, p_route, p_params_hash, p_status, p_body, now() + interval '24 hours')
  ON CONFLICT (key) DO UPDATE
  SET route = EXCLUDED.route,
      request_params_hash = EXCLUDED.request_params_hash,
      response_status = EXCLUDED.response_status,
      response_body = EXCLUDED.response_body,
      created_at = now(),
      expires_at = EXCLUDED.expires_at;
END;
$$;

CREATE OR REPLACE FUNCTION internal.reconcile_toggl_blocks(
  p_freeze_before TIMESTAMPTZ,
  p_candidate_blocks JSONB,
  p_ledger_source TEXT DEFAULT 'toggl'
)
RETURNS TABLE(qi_delta BIGINT, stone_delta BIGINT)
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_account_bonus NUMERIC(5, 2);
  v_total_qi BIGINT := 0;
  v_total_stones BIGINT := 0;
  v_seen_keys TEXT[] := ARRAY[]::TEXT[];
  v_blk JSONB;
  v_block_key TEXT;
  v_entry_ids BIGINT[];
  v_pred_bonus NUMERIC(5, 2);
  v_bonus NUMERIC(5, 2);
  v_base_qi NUMERIC;
  v_target_qi BIGINT;
  v_target_stones BIGINT;
  v_existing RECORD;
  v_prev_qi BIGINT;
  v_prev_stones BIGINT;
  v_d_qi BIGINT;
  v_d_stones BIGINT;
  v_vanished RECORD;
BEGIN
  SELECT dao_heart_bonus_pct INTO v_account_bonus FROM public.account_state WHERE id = 1;

  -- Step 1: Age-only freeze strictly before mutable set-diff
  UPDATE public.seclusion_blocks
  SET is_frozen = true,
      updated_at = now()
  WHERE is_active = true
    AND is_frozen = false
    AND end_at < p_freeze_before;

  -- Snapshot remaining active mutable blocks BEFORE Step 2 mutates constituent_entry_ids
  -- so splitting a multi-entry block preserves its pinned dao_heart_bonus_pct on all fragments
  DROP TABLE IF EXISTS pg_temp.tmp_mutable_seclusion_snap;
  CREATE TEMP TABLE tmp_mutable_seclusion_snap ON COMMIT DROP AS
  SELECT block_key, constituent_entry_ids, dao_heart_bonus_pct
  FROM public.seclusion_blocks
  WHERE is_active = true AND is_frozen = false;

  -- Step 2: Upsert each candidate mutable block (never unfreezing or mutating frozen blocks)
  FOR v_blk IN SELECT value FROM jsonb_array_elements(COALESCE(p_candidate_blocks, '[]'::jsonb))
  LOOP
    v_block_key := v_blk ->> 'block_key';
    v_entry_ids := ARRAY(SELECT jsonb_array_elements_text(v_blk -> 'constituent_entry_ids')::BIGINT);
    v_seen_keys := array_append(v_seen_keys, v_block_key);

    SELECT is_active, is_frozen, net_qi, net_stones
    INTO v_existing
    FROM public.seclusion_blocks
    WHERE block_key = v_block_key;

    IF FOUND AND v_existing.is_frozen THEN
      CONTINUE;
    END IF;

    SELECT MAX(snap.dao_heart_bonus_pct)
    INTO v_pred_bonus
    FROM pg_temp.tmp_mutable_seclusion_snap snap
    WHERE snap.block_key = v_block_key OR snap.constituent_entry_ids && v_entry_ids;

    v_bonus := COALESCE(v_pred_bonus, v_account_bonus, 0);
    v_base_qi := (v_blk ->> 'base_qi')::NUMERIC;
    v_target_qi := ROUND(v_base_qi * (1.0 + v_bonus / 100.0))::BIGINT;
    v_target_stones := (v_blk ->> 'target_stones')::BIGINT;

    IF FOUND AND v_existing.is_active THEN
      v_prev_qi := v_existing.net_qi;
      v_prev_stones := v_existing.net_stones;
    ELSE
      v_prev_qi := 0;
      v_prev_stones := 0;
    END IF;

    INSERT INTO public.seclusion_blocks (
      block_key, source, settings_version_id, start_at, end_at, effective_date,
      active_seconds, excluded_gap_seconds, constituent_entry_ids, dao_heart_bonus_pct,
      net_qi, net_stones, is_frozen, is_active, updated_at
    )
    VALUES (
      v_block_key,
      'toggl',
      (v_blk ->> 'settings_version_id')::BIGINT,
      (v_blk ->> 'start_at')::TIMESTAMPTZ,
      (v_blk ->> 'end_at')::TIMESTAMPTZ,
      (v_blk ->> 'effective_date')::DATE,
      (v_blk ->> 'active_seconds')::INTEGER,
      COALESCE((v_blk ->> 'excluded_gap_seconds')::INTEGER, 0),
      v_entry_ids,
      v_bonus,
      v_target_qi,
      v_target_stones,
      false,
      true,
      now()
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
        p_ledger_source,
        'block:' || v_block_key::TEXT,
        CASE WHEN v_prev_qi = 0 AND v_prev_stones = 0 THEN 'earn' ELSE 'reconcile_delta' END,
        v_d_qi,
        v_d_stones,
        0,
        (v_blk ->> 'effective_date')::DATE,
        COALESCE(v_blk ->> 'title', 'خلوة تركيز'),
        jsonb_build_object(
          'block_key', v_block_key,
          'active_seconds', (v_blk ->> 'active_seconds')::INTEGER,
          'excluded_gap_seconds', COALESCE((v_blk ->> 'excluded_gap_seconds')::INTEGER, 0),
          'dao_heart_bonus_pct', v_bonus
        )
      );

      v_total_qi := v_total_qi + v_d_qi;
      v_total_stones := v_total_stones + v_d_stones;
    END IF;
  END LOOP;

  -- Step 3: Reverse any vanished active non-frozen blocks in the exact same transaction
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
        p_ledger_source,
        'block:' || v_vanished.block_key::TEXT,
        'reconcile_reversal',
        -v_vanished.net_qi,
        -v_vanished.net_stones,
        0,
        v_vanished.effective_date,
        'تسوية عكسية لكتلة خلوة',
        jsonb_build_object('block_key', v_vanished.block_key)
      );

      v_total_qi := v_total_qi - v_vanished.net_qi;
      v_total_stones := v_total_stones - v_vanished.net_stones;
    END IF;

    UPDATE public.seclusion_blocks
    SET is_active = false,
        net_qi = 0,
        net_stones = 0,
        updated_at = now()
    WHERE block_key = v_vanished.block_key;
  END LOOP;

  RETURN QUERY SELECT v_total_qi, v_total_stones;
END;
$$;

REVOKE ALL ON FUNCTION internal.trg_prevent_mutation() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.trg_settings_versions_guard() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.trg_sync_account_balances() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.jsonb_set_deep(JSONB, TEXT[], JSONB) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.promote_due_pending_settings() FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.check_idempotency(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.store_idempotency(TEXT, TEXT, TEXT, INTEGER, JSONB) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION internal.reconcile_toggl_blocks(TIMESTAMPTZ, JSONB, TEXT) FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================================
-- 9. Strict Default-Deny RLS & Role Grants (All 24 public tables)
-- ============================================================================
DO $$
DECLARE
  v_tbl TEXT;
BEGIN
  FOR v_tbl IN
    SELECT unnest(ARRAY[
      'account_state', 'ledger_entries', 'voided_manual_entries', 'realm_definitions',
      'settings_versions', 'pending_settings_changes', 'audit_log',
      'seclusion_blocks', 'toggl_quarantine', 'toggl_raw_entries_cache', 'toggl_projects',
      'timestripe_goals_state', 'mohasba_sync_state', 'mohasba_catalog_cache',
      'custom_rewards', 'unlocked_chapters',
      'owner_auth', 'auth_rate_limits', 'sessions', 'connector_secrets',
      'idempotency_keys', 'toggl_http_budget_log', 'sync_locks', 'sync_runs'
    ])
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', v_tbl);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated;', v_tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', v_tbl);
  END LOOP;
END $$;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, anon, authenticated;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- ============================================================================
-- 10. Canonical Initial Seeds (Singleton account_state, Settings v1, 39 Realms)
-- ============================================================================
INSERT INTO public.account_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

INSERT INTO public.settings_versions (version_num, effective_from, config_json, change_summary)
VALUES (
  1,
  '-infinity'::timestamptz,
  '{
    "account": {
      "iana_timezone": "Africa/Cairo",
      "theme": "starlight-paper",
      "sound_enabled": false,
      "sound_id": "water_drop",
      "sound_volume": 0.7,
      "show_hijri_date": true
    },
    "toggl": {
      "enabled": false,
      "workspace_id": null,
      "poll_interval_minutes": 15,
      "micro_break_grace_minutes": 7,
      "context_rule": "same_project",
      "quarantine_threshold_minutes": 360,
      "stone_project_weight_cap": 1.25,
      "project_weights": {},
      "qi_brackets": [
        { "start_min": 0, "end_min": 30, "mult": 0.7 },
        { "start_min": 30, "end_min": 60, "mult": 1.3 },
        { "start_min": 60, "end_min": 120, "mult": 1.9 },
        { "start_min": 120, "end_min": 180, "mult": 2.5 },
        { "start_min": 180, "end_min": 240, "mult": 3.2 },
        { "start_min": 240, "end_min": null, "mult": 1.0 }
      ],
      "stone_brackets": [
        { "start_min": 0, "end_min": 30, "mult": 0.5 },
        { "start_min": 30, "end_min": 60, "mult": 1.2 },
        { "start_min": 60, "end_min": 120, "mult": 1.35 },
        { "start_min": 120, "end_min": 180, "mult": 1.5 },
        { "start_min": 180, "end_min": 240, "mult": 1.65 },
        { "start_min": 240, "end_min": null, "mult": 0.8 }
      ]
    },
    "timestripe": {
      "enabled": false,
      "space_ids": [],
      "parse_timestripe_durations": false,
      "fallback_qi_per_min": 1.5,
      "fallback_stones_per_min": 1.0,
      "horizon_bonuses": {
        "day": { "qi": 25, "stones": 6 },
        "week": { "qi": 120, "stones": 30 },
        "month": { "qi": 400, "stones": 100 },
        "quarter": { "qi": 900, "stones": 200 },
        "year": { "qi": 2000, "stones": 400 },
        "none": { "qi": 20, "stones": 5 }
      }
    },
    "mohasba": {
      "enabled": false,
      "base_url": "https://mohasba.medolingo.me",
      "dao_heart_floor": 50,
      "max_dao_heart_bonus_pct": 20,
      "action_rules": {}
    },
    "manual": {
      "daily_stone_cap": 24
    },
    "novel_gate": {
      "novel_slug": "fantasy-simulator",
      "grandfathered_until_chapter": 0,
      "single_chapter_cost": 12,
      "bundle_5_cost": 55,
      "bundle_10_cost": 100
    },
    "progression": {
      "realm_pacing_scale": 1.0,
      "require_dao_heart_for_breakthrough": false,
      "min_breakthrough_dao_heart": 60
    }
  }'::jsonb,
  'initial_v1_seed'
)
ON CONFLICT (version_num) DO NOTHING;

INSERT INTO public.realm_definitions (rank, tier, name_en, name_ar, base_qi_threshold, lore_summary, breakthrough_sign)
VALUES
  (1, 'Mortal Realms', 'Condensing Pulse', 'تكثيف النبض', 0, 'بداية الانضباط وتنظيم النَّفَس والجلوس الأول على مسار الصقل الهادئ.', 'استقرار النبض الأول وبدء السجل بصفحة نقية.'),
  (2, 'Mortal Realms', 'Houtian', 'هوتيان', 300, 'تجاوز التشتت البدائي وتأسيس عادة الجلوس المتصل لفترات متزايدة.', 'تحول الجهد المتفرق إلى خطوات واضحة ومتسقة.'),
  (3, 'Mortal Realms', 'Xiantian', 'زيانتيان', 800, 'صفاء الذهن وسلاسة الدخول في العمل العميق دون مقاومة داخلية طويلة.', 'انحسار التردد الأولي عند بدء الجلسة.'),
  (4, 'Mortal Realms', 'Revolving Core', 'الجوهر الدوار', 1500, 'انتظام دورة التركيز اليومية كمحور ثابت يحفظ الزخم عبر الأسبوع.', 'تكوين نواة انضباط متماسكة تدور بهدوء.'),
  (5, 'Mortal Realms', 'Life Destruction', 'تدمير الحياة', 2400, 'كسر العادات القديمة المشتِّتة وتنقية الروتين اليومي من الهدر.', 'سقوط التسويف السريع وبزوغ جلدٍ جديد.'),
  (6, 'Mortal Realms', 'Royal Sea', 'البحر الملكي', 3500, 'اتساع سعة التحمل الذهني لاستيعاب ساعات عمل أعمق وأكثر ثباتًا.', 'اتساع بحر الطاقة الداخلية مع هدوء السطح.'),
  (7, 'Mortal Realms', 'Royal Transformation', 'التحول الملكي', 4800, 'ارتقاء نوعي في جودة الإنجاز وتحويل التركيز العابر إلى خلوات ممتدة.', 'ثبات الإيقاع دون هبوط حاد بين الأيام.'),
  (8, 'Mortal Realms', 'Royal Lord', 'اللورد الملكي', 6300, 'إحكام السيطرة على الوقت والمهام الثقيلة وتوجيه الجهد بوعي كامل.', 'حضور هادئ وقدرة على قيادة اليوم بأكمله.'),
  (9, 'Mortal Realms', 'World King', 'سيد العالم', 8000, 'استقرار النظام الشخصي بحيث تتآلف المشاريع والأهداف في مسار واحد.', 'اتزان تام بين العمل العميق والراحة المنضبطة.'),
  (10, 'Mortal Realms', 'Empyrean', 'امبريان', 9900, 'سمو الهمة وتجاوز حدود الكسل المعتادة نحو آفاق أطول من الصبر.', 'صفاء الرؤية ووضوح الأولويات عند كل صباح.'),
  (11, 'Mortal Realms', 'True Sovereign', 'عاهل حقيقي', 12000, 'استقلال الإرادة وثبات العزيمة حتى في الأيام الشاقة قليلة الحافز.', 'مواصلة السير بالانضباط لا بالمزاج.'),
  (12, 'Mortal Realms', 'Absolute Mortal Peak', 'الذروة الفانية المطلقة', 14300, 'اكتمال صقل المراتب الفانية والتهيؤ لبناء الأساس الصلب للمرحلة الكبرى.', 'امتلاء الوعاء الفاني واستعداده لبناء الأساس.'),
  (13, 'Foundation', 'Foundation Building', 'بناء الأساس', 16800, 'إرساء قاعدة صلبة للجلوس المتصل الطويل وعبور بوابة التحمل الحقيقي.', 'تثبيت أعمدة الأساس الهادئة قبل الكوارث التسع.'),
  (14, 'Great Calamities', '1st Great Calamity — World Seed', 'الكارثة 1 — بذرة العالم', 19500, 'أول اختبارات الصمود الكبرى؛ زرع بذرة الصبر في وجه طول الجلسات.', 'اجتياز الاختبار الأول وثبات البذرة في التربة.'),
  (15, 'Great Calamities', '2nd Great Calamity — Solar System', 'الكارثة 2 — المنظومة', 22300, 'انتظام المهام المتعددة في مدارات منضبطة دون تصادم أو فوضى.', 'انتظام المدار اليومي وتماسك الخلوات.'),
  (16, 'Great Calamities', '3rd Great Calamity — Sea of Systems', 'الكارثة 3 — بحر المنظومات', 25200, 'الإبحار الواثق وسط المشاريع الكبيرة مع الحفاظ على عمق التركيز.', 'اتساع الأفق دون فقدان دقة التفاصيل.'),
  (17, 'Great Calamities', '4th Great Calamity — Galaxy', 'الكارثة 4 — المجرة', 28200, 'تجمع الجهود المتراكمة في مسار متلألئ من الإنجازات المتصلة.', 'وضوح أثر التراكم في قوة التحمل الذهني.'),
  (18, 'Great Calamities', '5th Great Calamity — Galactic Clusters', 'الكارثة 5 — العناقيد', 31300, 'ترابط أسابيع كاملة من الانضباط في كتلة واحدة عصية على التراجع.', 'صمود العزيمة عبر أسابيع متتالية.'),
  (19, 'Great Calamities', '6th Great Calamity — Universe', 'الكارثة 6 — الكون', 34500, 'انفتاح سعة الصبر حتى تغدو الساعتان المتصلتان عادة طبيعية هادئة.', 'سكون العقل وسط الضغط وكثافة المهام.'),
  (20, 'Great Calamities', '7th Great Calamity — Multiverse', 'الكارثة 7 — المالتي-فيرس', 37800, 'تجاوز التشعبات الذهنية والبقاء في خط واحد مستقيم حتى تمام العمل.', 'إغلاق أبواب التشتت وحفظ مسار الإنجاز.'),
  (21, 'Great Calamities', '8th Great Calamity — Hyperverse', 'الكارثة 8 — الهايبر-فيرس', 41200, 'اقتراب تمام التمحيص واستحكام الصبر في الخلوات الثلاثية الممتدة.', 'صلابة الإرادة وهدوء النفس عند ذروة التعب.'),
  (22, 'Great Calamities', '9th Great Calamity — Omniverse', 'الكارثة 9 — الأومني-فيرس', 44700, 'آخر الكوارث الكبرى قبل ولوج طيف المراتب شبه الخالدة.', 'اكتمال الكوارث التسع وتفتح بوابة الطيف.'),
  (23, 'Pseudo-Immortal', 'Fledgling', 'الناشئ (طيف الألوان)', 48300, 'مرتبة الطيف الثماني الشهيرة: تدرج الصفاء من الأحمر حتى الأحمر الدموي الكامل.', 'توهج ألوان الطيف الثمانية بالتتابع حتى اكتمال الأحمر الدموي.'),
  (24, 'Pseudo-Immortal', 'Beginner', 'المبتدئ', 52000, 'الخطوة الأولى الثابتة بعد اكتمال طيف الناشئ في آفاق الصقل العالي.', 'رسوخ القدم على عتبة المراتب العليا.'),
  (25, 'Pseudo-Immortal', 'True', 'الحقيقي', 55800, 'صدق الممارسة وتجرد العمل من المظاهر نحو الجوهر الخالص.', 'ثبات الجوهر وصفاء النية في السعي.'),
  (26, 'Pseudo-Immortal', 'Soul', 'الروح', 59700, 'عمق الحضور الذهني وهدوء الباطن أثناء ساعات العمل الطويلة.', 'سكينة الروح واسترسال الفهم بلا كلفة.'),
  (27, 'Pseudo-Immortal', 'Earth', 'الأرض', 63700, 'رسوخ الجبال وثبات القاعدة اليومية مهما تغيرت الظروف حولها.', 'ثقل الاتزان واستقرار المسار كالجبل الراسخ.'),
  (28, 'Pseudo-Immortal', 'Heaven', 'السماء', 67800, 'اتساع الرؤية وعلو الهمة مع تواضع الساعي واستمرار الصقل.', 'انقشاع الغيوم وصفاء الأفق العالي.'),
  (29, 'Pseudo-Immortal', 'Emperor', 'الإمبراطور', 72000, 'هيبة الانضباط وإتقان قيادة الخلوات الطويلة نحو نتائج ملموسة.', 'سيادة هادئة على الوقت والطاقة.'),
  (30, 'Pseudo-Immortal', 'Tyrant', 'الطاغية', 76300, 'قوة كاسحة في قهر التسويف والمهام المعقدة بلا تراجع.', 'تحطيم أعند الحواجز الذهنية بجلسة واحدة.'),
  (31, 'Pseudo-Immortal', 'Sovereign', 'السيادة', 80700, 'اكتمال التمكن الذاتي وتكامل العادات والتركيز في إيقاع متزن.', 'تمام التمكن وهدوء القيادة الداخلية.'),
  (32, 'Pseudo-Immortal', 'Half-Immortal', 'نصف خالد', 85200, 'الوقوف على أعتاب المراتب السبع الخالدة بعد صقلٍ مديد ومخلص.', 'نضج المسار واقتراب العبور الكبير.'),
  (33, 'Immortal Realms', 'Immortal', 'خالد', 89800, 'دخول المراتب العليا حيث تصبح خلوات الثلاث والأربع ساعات سجيةً راسخة.', 'استدامة العمق دون استنزاف أو اضطراب.'),
  (34, 'Immortal Realms', 'Celestial Immortal', 'خالد سماوي', 94500, 'صفاء متجدد وخفة في إنجاز أثقل المشاريع بأعلى درجات الإتقان.', 'انسيابية العمل العميق كجدول جبلي صافٍ.'),
  (35, 'Immortal Realms', 'Immortal King', 'خالد ملكي', 99300, 'تتويج الشهور المتصلة من الصبر وتراكم المنجزات عالية الأثر.', 'ثبات القمة ووضوح الثمرة في الواقع.'),
  (36, 'Immortal Realms', 'Immortal Monarch', 'خالد مونارك', 104200, 'توازن رفيع بين عمق الجلسة، صحة الجسد، واستقامة القلب.', 'انسجام كامل بين الهمة والسكينة.'),
  (37, 'Immortal Realms', 'Immortal Emperor', 'خالد إمبراطور', 109200, 'ذروة الانضباط الطويل وقدرة فائقة على الاستمرار في المهام الصعبة.', 'رسوخ الإتقان وهدوء العزم في كل يوم.'),
  (38, 'Immortal Realms', 'Immortal Supreme', 'خالد سوبريم', 114400, 'الخطوة الأخيرة قبل القمة الأسطورية للمسار الكامل.', 'اكتمال الاستعداد للبلوغ النهائي.'),
  (39, 'Immortal Realms', 'OPM — One Perfect Man', 'المرتبة الأسطورية (OPM)', 120000, 'الذروة القصوى لمسار الصقل في هذا الفصل؛ تمام الانضباط وإتقان التحمل العميق.', 'بلوغ قمة المسار واكتمال المراتب التسع والثلاثين.')
ON CONFLICT (rank) DO NOTHING;
