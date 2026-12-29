-- Migration 0012 Part 2 — Run ONCE in Supabase SQL Editor (Dashboard -> SQL Editor -> Run)
-- Part 1 (shop_inventory table, rpc_shop_buy_v2, rpc_shop_use, shop_eval_effects, shop_active_effects, rpc_wave3_public_state, rpc_shop_snapshot, rpc_export_backup, RLS & ACLs) is ALREADY applied live.
-- This Part 2 updates the 3 remaining functions that contain DELETE statements (which Supabase MCP holds for manual confirmation):
--   1. internal.shop_promote(timestamptz)        -> supports factory-item soft-archive/restore under Covenant Lock
--   2. public.rpc_shop_edit(jsonb,text,text)     -> supports op='archive'/'restore'/'cancel' on non-pack items
--   3. public.rpc_restore_backup(jsonb)          -> restores shop_inventory + pre-0012 direct_qi backfill + INVALID_LINKS guards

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
