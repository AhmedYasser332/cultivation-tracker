-- Public format v2. schema_version remains the legacy envelope identifier.
DO $$ BEGIN PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write')); END $$;

CREATE FUNCTION internal.wave3_durable(k public.idempotency_keys) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT k.expires_at='infinity' AND k.response_status BETWEEN 200 AND 299 AND k.route IN
    ('/api/shop/buy','/api/shop/catalog','/api/shop/aura','/api/sect/missions/claim','/api/breakthrough','/api/backup/restore',
    '/api/shop/purchase','/api/shop/pavilion/buy','/api/shop/custom','/api/shop/custom/edit','/api/shop/custom/redeem','/api/shop/custom/archive')
$$;

-- Include nested receipts and JSON columns in the same check as the top-level document.
CREATE FUNCTION internal.wave3_public_document(doc jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT NOT EXISTS (
    SELECT FROM jsonb_path_query(doc,'$.** ? (@.type() == "object").keyvalue()') field
    WHERE (field->>'key' ~* '^(vault|relapse|inner_demon|innerDemon|habit|streak|crisis|covenant$|whisper$|wound|reasons$|sessions$|connector_secrets$|auth_rate_limits$|leases$|lease_hash$|token_hash$|session_hash$)'
      AND field->>'key' NOT IN ('inner_demon_ward','innerDemonWardActive'))
      OR (field->>'key'='route' AND field->>'value' ~* '^/api/vault(/|$)')
  )
$$;

CREATE OR REPLACE FUNCTION public.rpc_export_backup()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_acct JSONB;
  v_iw JSONB;
  doc JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));


  SELECT to_jsonb(a) INTO v_acct FROM public.account_state a WHERE a.id = 1;
  SELECT to_jsonb(w) INTO v_iw FROM public.inner_world_state w WHERE w.id = 1;

  doc:=jsonb_build_object(
    'format_version',2,'factory_release','wave3-r1',
    'high_water',jsonb_build_object(
      'settings_versions',(SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.settings_versions_id_seq),
      'ledger_entries',(SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.ledger_entries_id_seq),
      'audit_log',(SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.audit_log_id_seq),
      'breakthrough_chronicle',(SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.breakthrough_chronicle_id_seq),
      'pavilion_purchases',(SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.pavilion_purchases_id_seq),
      'inner_world_upgrades',(SELECT CASE WHEN is_called THEN last_value ELSE 0 END FROM public.inner_world_upgrades_id_seq)),
    'grace_day_activations',coalesce((SELECT jsonb_agg(g ORDER BY eval_date) FROM public.grace_day_activations g),'[]'),
    'idempotency_keys',coalesce((SELECT jsonb_agg(k ORDER BY key) FROM public.idempotency_keys k
      WHERE internal.wave3_durable(k)),'[]'),
    'shop_items',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_items x),'[]'),
    'shop_versions',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_versions x),'[]'),
    'shop_pending',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_pending x),'[]'),
    'shop_orders',coalesce((SELECT jsonb_agg(to_jsonb(x)#-'{resolved,reasons}' ORDER BY to_jsonb(x)::text) FROM internal.shop_orders x),'[]'),
    'shop_effects',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_effects x),'[]'),
    'shop_unlocks',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_unlocks x),'[]'),
    'shop_qadaa',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.shop_qadaa x),'[]'),
    'wave3_focus_proof',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.wave3_focus_proof x),'[]'),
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
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz;
  version1 int:=coalesce((p_backup->>'format_version')::int,1);
  v_high bigint;
  req_key text; req_digest text; replay record; answer jsonb;
  v_acct RECORD;
  v_iw_cur public.inner_world_state%ROWTYPE;
  v_iw_mutated BOOLEAN := false;
  v_exp_acct JSONB;
  v_exp_iw JSONB;
  v_rec JSONB;
  v_max_id BIGINT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  req_key:=nullif(current_setting('request.headers',true),'')::jsonb->>'idempotency-key';
  IF req_key IS NOT NULL THEN
    req_digest:=internal.wave3_digest(p_backup);
    SELECT * INTO replay FROM internal.check_idempotency(req_key,'/api/backup/restore',req_digest);
    IF replay.found THEN RETURN jsonb_build_object('status',replay.status_code,'body',replay.body); END IF;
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
     OR EXISTS(SELECT FROM internal.inner_demon_preferences WHERE revision<>1 OR covenant OR whisper)
     OR EXISTS(SELECT FROM internal.shop_orders)
     OR EXISTS(SELECT FROM internal.shop_effects)
     OR EXISTS(SELECT FROM internal.shop_unlocks)
     OR EXISTS(SELECT FROM internal.shop_qadaa)
     OR EXISTS(SELECT FROM internal.wave3_focus_proof)
     OR EXISTS(SELECT FROM internal.shop_items WHERE category=6 OR current_rev<>1 OR archived_at IS NOT NULL)
     OR EXISTS(SELECT FROM internal.shop_versions WHERE rev<>1)
     OR EXISTS(SELECT FROM public.grace_day_activations)
     OR EXISTS(SELECT FROM public.idempotency_keys k WHERE internal.wave3_durable(k))
     OR v_acct.shop_locked OR v_acct.effects_revision<>1 OR v_acct.shop_lock_revision<>1
     OR v_acct.shop_revision<>1 OR EXISTS(SELECT FROM internal.shop_pending) OR v_acct.gate_initialized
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

  IF version1 NOT IN (1,2) OR NOT internal.wave3_public_document(CASE WHEN version1=1 THEN
       p_backup#-'{account_state,active_effects_json,inner_demon_ward_active}' ELSE p_backup END)
     OR jsonb_array_length(p_backup->'realm_definitions') IS DISTINCT FROM 39
     OR (SELECT count(DISTINCT value->>'rank') FROM jsonb_array_elements(p_backup->'realm_definitions'))<>39
     OR (version1=2 AND (p_backup->>'factory_release' IS DISTINCT FROM 'wave3-r1'
       OR NOT coalesce((p_backup->'high_water') ?& ARRAY['settings_versions','ledger_entries','audit_log','breakthrough_chronicle','pavilion_purchases','inner_world_upgrades'],false)
       OR NOT coalesce((p_backup->'account_state') ?& ARRAY['world_essence','sect_contribution','sect_committed',
         'shop_locked','shop_lock_revision','shop_revision','effects_revision','grace_passes_available',
         'grace_pass_last_refill_week','grace_pass_weekly_bonus_week'],false)
       OR EXISTS(SELECT FROM unnest(ARRAY['pending_settings_changes','ledger_entries','voided_manual_entries',
         'seclusion_blocks','toggl_quarantine','toggl_raw_entries_cache','timestripe_goals_state','mohasba_sync_state',
         'custom_rewards','unlocked_chapters','audit_log','sect_mission_claims','breakthrough_chronicle',
         'tribulation_evaluations','pavilion_purchases','inner_world_upgrades',
         'shop_items','shop_versions','shop_pending','shop_orders','shop_effects','shop_unlocks','shop_qadaa',
         'wave3_focus_proof','grace_day_activations','idempotency_keys']) n
         WHERE jsonb_typeof(p_backup->n) IS DISTINCT FROM 'array')
       OR EXISTS(SELECT FROM jsonb_array_elements(p_backup->'pending_settings_changes') x
         WHERE x->>'setting_key' LIKE 'pavilion.items.%')
       OR EXISTS(SELECT FROM jsonb_populate_recordset(NULL::public.idempotency_keys,p_backup->'idempotency_keys') k
         WHERE internal.wave3_durable(k) IS NOT TRUE OR k.key=req_key)))
  THEN RETURN internal.wave3_error(400,'VALIDATION_ERROR'); END IF;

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
        breakthrough_sign = EXCLUDED.breakthrough_sign WHERE public.realm_definitions.rank=excluded.rank;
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

  IF version1=2 THEN
    -- Factory definitions belong to the pinned release. Reject substituted or missing seeds.
    IF EXISTS(SELECT FROM internal.shop_items seed FULL JOIN
        jsonb_populate_recordset(NULL::internal.shop_items,p_backup->'shop_items') incoming USING(item_id)
      WHERE seed.factory IS DISTINCT FROM incoming.factory OR (seed.item_id IS NOT NULL AND
        (seed.category<>incoming.category OR incoming.legacy_custom_id IS NOT NULL)))
    THEN RAISE EXCEPTION 'FACTORY_MISMATCH'; END IF;
    SET CONSTRAINTS internal.shop_current_fk DEFERRED;
    DELETE FROM internal.shop_versions WHERE rev=1;
    DELETE FROM internal.shop_items WHERE factory IS NOT NULL;
    INSERT INTO internal.shop_items SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_items,p_backup->'shop_items');
    INSERT INTO internal.shop_versions SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_versions,p_backup->'shop_versions');
    INSERT INTO internal.shop_pending SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_pending,p_backup->'shop_pending');
    PERFORM internal.shop_validate(item_id,to_jsonb(v)-ARRAY['item_id','rev','effective_at']) FROM internal.shop_versions v;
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
      coalesce((v_rec->>'essence_delta')::bigint,0),coalesce((v_rec->>'contribution_delta')::bigint,0),coalesce((v_rec->>'committed_delta')::bigint,0),
      (v_rec ->> 'effective_date')::DATE, v_rec ->> 'title', COALESCE(v_rec -> 'metadata_json', '{}'::jsonb),
      COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, v_at)
    );
  END LOOP;

  SELECT max(id) INTO v_max_id FROM public.ledger_entries;
  PERFORM setval(pg_get_serial_sequence('public.ledger_entries','id'),COALESCE(v_max_id,1),v_max_id IS NOT NULL);
  v_exp_acct:=p_backup->'account_state';
  IF version1=1
   AND (coalesce((v_exp_acct->>'world_essence')::bigint,0)<>0 OR coalesce((v_exp_acct->>'sect_contribution')::bigint,0)<>0) THEN
    INSERT INTO public.ledger_entries(source,kind,effective_date,title,essence_delta,contribution_delta)
    SELECT 'sect','progression_opening',today,'رصيد التقدّم الافتتاحي',coalesce((v_exp_acct->>'world_essence')::bigint,0),
      coalesce((v_exp_acct->>'sect_contribution')::bigint,0) FROM internal.wave3_clock(v_at);
  END IF;
  IF version1=2 THEN
    INSERT INTO internal.shop_orders SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_orders,p_backup->'shop_orders');
    INSERT INTO internal.shop_effects SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_effects,p_backup->'shop_effects');
    INSERT INTO internal.shop_unlocks SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_unlocks,p_backup->'shop_unlocks');
    UPDATE internal.shop_orders SET resolved=resolved||'{"reasons":[]}'::jsonb WHERE NOT resolved?'reasons';
    INSERT INTO public.seclusion_blocks SELECT * FROM jsonb_populate_recordset(NULL::public.seclusion_blocks,p_backup->'seclusion_blocks');
    INSERT INTO public.mohasba_sync_state SELECT * FROM jsonb_populate_recordset(NULL::public.mohasba_sync_state,p_backup->'mohasba_sync_state');
    INSERT INTO internal.shop_qadaa SELECT * FROM jsonb_populate_recordset(NULL::internal.shop_qadaa,p_backup->'shop_qadaa');
    INSERT INTO internal.wave3_focus_proof SELECT * FROM jsonb_populate_recordset(NULL::internal.wave3_focus_proof,p_backup->'wave3_focus_proof');
    INSERT INTO public.grace_day_activations SELECT * FROM jsonb_populate_recordset(NULL::public.grace_day_activations,p_backup->'grace_day_activations');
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

  -- Wave 2 Inner World restore (singleton upsert + upgrade audit rows)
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
        updated_at = EXCLUDED.updated_at WHERE public.inner_world_state.id=1;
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
  IF version1=2 THEN
    INSERT INTO public.idempotency_keys SELECT * FROM jsonb_populate_recordset(NULL::public.idempotency_keys,p_backup->'idempotency_keys');
    IF (SELECT count(*) FROM public.ledger_entries)<>jsonb_array_length(p_backup->'ledger_entries')
      OR (SELECT count(*) FROM internal.shop_orders)<>jsonb_array_length(p_backup->'shop_orders')
      OR (SELECT count(*) FROM internal.shop_effects)<>jsonb_array_length(p_backup->'shop_effects')
      OR (SELECT count(*) FROM public.seclusion_blocks)<>jsonb_array_length(p_backup->'seclusion_blocks')
    THEN RAISE EXCEPTION 'INVALID_COUNTS'; END IF;
  END IF;
  IF EXISTS(SELECT FROM (
    SELECT coalesce(sum(qi_delta),0) q,coalesce(sum(stone_delta),0) s,coalesce(sum(credit_delta),0) cr,
      coalesce(sum(essence_delta),0) e,coalesce(sum(contribution_delta),0) c,coalesce(sum(committed_delta),0) spent
    FROM public.ledger_entries
  ) totals WHERE (q,s,cr,e,c,spent) IS DISTINCT FROM (v_acct.cumulative_qi,v_acct.stone_balance,v_acct.credit_balance,
    v_acct.world_essence,v_acct.sect_contribution,v_acct.sect_committed)) OR v_acct.world_essence<>coalesce((v_exp_acct->>'world_essence')::bigint,0)
     OR v_acct.sect_contribution<>coalesce((v_exp_acct->>'sect_contribution')::bigint,0)
     OR v_acct.sect_committed<>coalesce((v_exp_acct->>'sect_committed')::bigint,0)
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
  SET shop_locked=coalesce((v_exp_acct->>'shop_locked')::boolean,false),
      shop_lock_revision=coalesce((v_exp_acct->>'shop_lock_revision')::bigint,1),
      shop_revision=coalesce((v_exp_acct->>'shop_revision')::bigint,1),
      effects_revision=coalesce((v_exp_acct->>'effects_revision')::bigint,1),
      grace_passes_available=coalesce((v_exp_acct->>'grace_passes_available')::int,1),
      grace_pass_last_refill_week=CASE WHEN version1=1 THEN (SELECT week_key FROM internal.wave3_clock(v_at))
        ELSE v_exp_acct->>'grace_pass_last_refill_week' END,
      grace_pass_weekly_bonus_week=v_exp_acct->>'grace_pass_weekly_bonus_week',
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
  v_high:=greatest(v_max_id,coalesce((p_backup#>>'{high_water,settings_versions}')::bigint,0));
  PERFORM setval(pg_get_serial_sequence('public.settings_versions','id'),greatest(1,v_high),v_high>0);
  SELECT max(id) INTO v_max_id FROM public.ledger_entries;
  v_high:=greatest(v_max_id,coalesce((p_backup#>>'{high_water,ledger_entries}')::bigint,0));
  PERFORM setval(pg_get_serial_sequence('public.ledger_entries','id'),greatest(1,v_high),v_high>0);
  SELECT max(id) INTO v_max_id FROM public.audit_log;
  v_high:=greatest(v_max_id,coalesce((p_backup#>>'{high_water,audit_log}')::bigint,0));
  PERFORM setval(pg_get_serial_sequence('public.audit_log','id'),greatest(1,v_high),v_high>0);
  SELECT max(id) INTO v_max_id FROM public.breakthrough_chronicle;
  v_high:=greatest(v_max_id,coalesce((p_backup#>>'{high_water,breakthrough_chronicle}')::bigint,0));
  PERFORM setval(pg_get_serial_sequence('public.breakthrough_chronicle','id'),greatest(1,v_high),v_high>0);
  SELECT max(id) INTO v_max_id FROM public.pavilion_purchases;
  v_high:=greatest(v_max_id,coalesce((p_backup#>>'{high_water,pavilion_purchases}')::bigint,0));
  PERFORM setval(pg_get_serial_sequence('public.pavilion_purchases','id'),greatest(1,v_high),v_high>0);
  SELECT max(id) INTO v_max_id FROM public.inner_world_upgrades;
  v_high:=greatest(v_max_id,coalesce((p_backup#>>'{high_water,inner_world_upgrades}')::bigint,0));
  PERFORM setval(pg_get_serial_sequence('public.inner_world_upgrades','id'),greatest(1,v_high),v_high>0);
  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('backup_restored', jsonb_build_object('restored_at', v_at, 'exported_at', p_backup ->> 'exported_at'));

  IF version1=1 THEN PERFORM internal.shop_cutover(v_at); END IF;
  IF EXISTS(SELECT FROM internal.shop_pending p LEFT JOIN internal.shop_items i ON p.target=i.item_id
    WHERE p.base_rev<>CASE WHEN p.target='lock' THEN (SELECT shop_lock_revision FROM public.account_state WHERE id=1)
      ELSE coalesce(i.current_rev,0) END)
  OR EXISTS(SELECT FROM internal.shop_orders o JOIN public.ledger_entries l ON l.id=o.ledger_id
    JOIN internal.shop_versions v ON v.item_id=o.item_id AND v.rev=o.rev
    WHERE l.source<>'shop' OR o.currency<>v.currency OR o.paid IS DISTINCT FROM (o.resolved->>'price')::int
      OR l.external_id IS DISTINCT FROM o.item_id OR o.effective_date<>l.effective_date
      OR o.paid IS DISTINCT FROM CASE o.currency WHEN 'stones' THEN -l.stone_delta
        WHEN 'sect_contribution' THEN l.committed_delta ELSE -l.essence_delta END
      OR o.resolved->'version' IS DISTINCT FROM to_jsonb(v)-ARRAY['item_id','rev','effective_at']
      OR o.resolved->'delta' IS DISTINCT FROM jsonb_build_object('qi',l.qi_delta,'stones',l.stone_delta,'credits',l.credit_delta,
        'essence',l.essence_delta,'contribution',l.contribution_delta,'committed',l.committed_delta)
      OR o.reserved_bp IS DISTINCT FROM (o.resolved->>'reservedBp')::int
      OR o.reserved_qi IS DISTINCT FROM (o.resolved->>'reservedQi')::bigint)
  OR EXISTS(SELECT FROM internal.shop_qadaa q JOIN internal.shop_effects e ON e.id=q.effect_id WHERE e.kind<>'arm_qadaa')
  OR EXISTS(SELECT FROM internal.shop_effects e LEFT JOIN internal.shop_orders o ON o.id=e.order_id
    WHERE (o.id IS NOT NULL AND e.kind IS DISTINCT FROM o.resolved->'resolved'->(e.ordinal::int)->>'kind')
      OR (e.kind='arm_session_qi_multiplier' AND e.remaining+(SELECT count(*) FROM public.seclusion_blocks b
        WHERE b.boost_effect_id=e.id AND b.is_active)<>e.original_charges
        -- A pre-cutover spent charge may still be pinned to its retired historical block.
        AND NOT (e.remaining=0 AND e.original_charges=1 AND EXISTS(
          SELECT FROM public.seclusion_blocks b WHERE b.boost_effect_id=e.id AND NOT b.is_active
            AND e.legacy_key='spent:'||b.block_key))))
  OR EXISTS(SELECT FROM public.seclusion_blocks b LEFT JOIN internal.shop_effects e ON e.id=b.boost_effect_id
    LEFT JOIN internal.shop_effects tt ON tt.id=b.timed_effect_id WHERE e.kind<>'arm_session_qi_multiplier'
      OR b.boost_slot>e.original_charges OR tt.kind<>'arm_timed_qi_boost')
  OR EXISTS(SELECT FROM internal.wave3_focus_proof p JOIN public.seclusion_blocks b USING(block_key)
    WHERE p.start_at<b.start_at OR p.end_at>b.end_at OR p.heavy_contiguous_seconds<>floor(extract(epoch FROM p.end_at-p.start_at))
      OR p.min_weight<2 OR EXISTS(SELECT FROM internal.wave3_focus_proof other WHERE other.block_key=p.block_key
        AND other.start_at<p.end_at AND other.end_at>p.start_at AND (other.start_at,other.end_at)<>(p.start_at,p.end_at)))
  THEN RAISE EXCEPTION 'INVALID_LINKS'; END IF;
  PERFORM internal.shop_timed_left(e) FROM internal.shop_effects e WHERE e.kind='arm_timed_qi_boost';
  PERFORM set_config('app.restore_empty_workspace','false',true);
  answer:=jsonb_build_object('status', 200, 'body', jsonb_build_object('restored', true));
  IF req_key IS NOT NULL THEN PERFORM internal.store_idempotency(req_key,'/api/backup/restore',req_digest,200,answer->'body'); END IF;
  RETURN answer;
END;
$$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='internal' AND c.relkind='r'
  LOOP
    EXECUTE format('ALTER TABLE internal.%I ENABLE ROW LEVEL SECURITY',r.relname);
    EXECUTE format('REVOKE ALL ON TABLE internal.%I FROM PUBLIC,anon,authenticated,service_role',r.relname);
  END LOOP;
END;
$$;
REVOKE ALL ON SCHEMA internal FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA internal FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA internal FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA internal FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE sig text; ident regprocedure;
BEGIN
 FOREACH sig IN ARRAY ARRAY[
  'public.rpc_shop_snapshot()',
  'public.rpc_wave3_public_state()',
  'public.rpc_shop_buy(text,int,text,text,text)',
  'public.rpc_shop_equip(text,text,text)',
  'public.rpc_buy_bundle(TEXT,DATE,TEXT,TEXT,TEXT)',
  'public.rpc_buy_pavilion_item(TEXT,TEXT,DATE,TEXT,INTEGER,INTEGER,INTEGER,INTEGER,INTEGER,BOOLEAN,BOOLEAN,TEXT,TEXT,TEXT)',
  'public.rpc_redeem_custom_reward(UUID,DATE,TEXT,TEXT,TEXT)',
  'public.rpc_shop_edit(jsonb,text,text)',
  'public.rpc_claim_sect_mission(TEXT,TEXT,TEXT,TEXT,TEXT,DATE,INTEGER,INTEGER,INTEGER,INTEGER)',
  'public.rpc_breakthrough(INTEGER,BOOLEAN,DATE)',
  'public.rpc_upgrade_inner_world_landmark(TEXT,DATE,TEXT,TEXT,TEXT)',
  'public.rpc_refine_foundation(TEXT,SMALLINT,DATE,TEXT,TEXT,TEXT)',
  'public.rpc_unlock_chapter(TEXT,INTEGER,DATE,TEXT,TEXT,TEXT)',
  'public.rpc_set_dao_title(TEXT)',
  'public.rpc_save_settings(INTEGER,JSONB,JSONB,TEXT[],BOOLEAN,TEXT,BOOLEAN)',
  'public.rpc_record_tribulation(DATE,DATE,TEXT,INTEGER,INTEGER,NUMERIC,INTEGER,INTEGER,NUMERIC,BOOLEAN)',
  'public.rpc_activate_grace_day(DATE,TEXT,TEXT,TEXT,TEXT)',
  'public.rpc_replace_realms(JSONB)',
  'public.rpc_apply_mohasba_sync(TEXT,NUMERIC,NUMERIC,JSONB,JSONB,JSONB,JSONB,DATE)',
  'public.rpc_acquire_sync_lock(TEXT,TEXT,INTEGER)',
  'public.rpc_apply_toggl_sync(TEXT,TIMESTAMPTZ,JSONB,BIGINT[],TIMESTAMPTZ,JSONB,JSONB,JSONB,DATE)',
  'public.rpc_resolve_quarantine(BIGINT,TEXT,TEXT,INTEGER,BOOLEAN,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,JSONB,JSONB,TEXT,TEXT,TEXT,DATE)',
  'public.rpc_export_backup()',
  'public.rpc_restore_backup(JSONB)',
  'public.rpc_vault_open(text,text)',
  'public.rpc_vault_close(text,text)',
  'public.rpc_vault_read(text,text,jsonb)',
  'public.rpc_vault_write(text,text,jsonb,text,text)',
  'public.rpc_vault_export(text,text)',
  'public.rpc_vault_restore(text,text,jsonb,text,text)'
 ] LOOP
  ident:=sig::regprocedure;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=split_part(split_part(sig,'(',1),'.',2))<>1
   THEN RAISE EXCEPTION 'RPC_OVERLOAD: %',sig; END IF;
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',ident);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',ident);
  IF NOT has_function_privilege('service_role',ident,'EXECUTE')
    OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=ident AND pg_get_userbyid(proowner)='postgres' AND prosecdef)
    THEN RAISE EXCEPTION 'RPC_ACL: %',sig; END IF;
 END LOOP;
 IF EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='internal' OR (n.nspname='public' AND p.proname LIKE 'rpc_%')
   GROUP BY n.nspname,p.proname HAVING count(*)<>1)
 THEN RAISE EXCEPTION 'OVERLOAD'; END IF;
END $$;
NOTIFY pgrst, 'reload schema';
