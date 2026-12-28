-- Wave 3. Run as postgres in a single transaction, with writers quiesced.
DO $$ BEGIN PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write')); END $$;
LOCK TABLE public.account_state, public.ledger_entries IN SHARE ROW EXCLUSIVE MODE;
DO $$
BEGIN
 IF NOT EXISTS (
  SELECT 1 FROM public.account_state a CROSS JOIN
   (SELECT coalesce(sum(qi_delta),0) q,coalesce(sum(stone_delta),0) s,coalesce(sum(credit_delta),0) c FROM public.ledger_entries) l
  WHERE id=1 AND (a.cumulative_qi,a.stone_balance,a.credit_balance)=(l.q,l.s,l.c)
    AND a.world_essence>=0 AND a.sect_contribution>=0
 ) OR EXISTS(SELECT FROM public.ledger_entries WHERE kind='progression_opening') THEN
   RAISE EXCEPTION 'LEDGER_CUTOVER_PARITY';
 END IF;
END $$;
ALTER TABLE public.account_state
  ADD COLUMN sect_committed bigint NOT NULL DEFAULT 0,
  ADD CONSTRAINT wave3_progression_nonnegative CHECK
    (world_essence >= 0 AND sect_contribution >= sect_committed AND sect_committed >= 0);
ALTER TABLE public.ledger_entries
  ADD COLUMN essence_delta bigint NOT NULL DEFAULT 0,
  ADD COLUMN contribution_delta bigint NOT NULL DEFAULT 0 CHECK (contribution_delta >= 0),
  ADD COLUMN committed_delta bigint NOT NULL DEFAULT 0 CHECK (committed_delta >= 0);
ALTER TABLE public.ledger_entries DROP CONSTRAINT ledger_entries_kind_check,
  ADD CONSTRAINT ledger_entries_kind_check CHECK (kind IN (
    'earn','reconcile_delta','reconcile_reversal','manual_void','spend_stones',
    'buy_bundle','unlock_chapter','redeem_custom','sect_mission','buy_pavilion_item',
    'tribulation_penalty','breakthrough_bonus','ice_breaker_bonus','debt_warmup_ticket',
    'progression_opening','world_action','shop_exchange','inner_balance','focus_adjustment'
  )),
  ADD CONSTRAINT wave3_mask CHECK (kind <> 'inner_balance' OR (
    source='tribulation' AND external_id IS NULL AND metadata_json='{}'::jsonb
    AND credit_delta=0 AND committed_delta=0 AND title IN
    ('ثبات ختم داخلي','تصدّع ختم داخلي','صدّ هجمة داخلية','إنذار انزلاق ختم')
  )),
  ADD CONSTRAINT wave3_exchange CHECK (
    (essence_delta >= 0 AND committed_delta = 0) OR
    (stone_delta <= 0 AND credit_delta <= 0)
  );
CREATE UNIQUE INDEX ledger_one_opening ON public.ledger_entries(kind)
  WHERE kind='progression_opening';

-- On an existing installation, while the old trigger still applies ONLY the three zero deltas.
INSERT INTO public.ledger_entries
  (source,kind,effective_date,title,essence_delta,contribution_delta)
SELECT 'sect','progression_opening',(clock_timestamp() AT TIME ZONE (SELECT config_json#>>'{account,iana_timezone}' FROM public.settings_versions ORDER BY version_num DESC LIMIT 1))::date,'رصيد التقدّم الافتتاحي',
       world_essence,sect_contribution
FROM public.account_state
WHERE id=1 AND (world_essence<>0 OR sect_contribution<>0);

CREATE OR REPLACE FUNCTION internal.trg_sync_account_balances()
RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  UPDATE public.account_state
  SET cumulative_qi=cumulative_qi+NEW.qi_delta,
      stone_balance=stone_balance+NEW.stone_delta,
      credit_balance=credit_balance+NEW.credit_delta,
      world_essence=world_essence+NEW.essence_delta,
      sect_contribution=sect_contribution+NEW.contribution_delta,
      sect_committed=sect_committed+NEW.committed_delta,
      updated_at=now()
  WHERE id=1;
  IF NOT FOUND THEN RAISE EXCEPTION 'ACCOUNT_MISSING'; END IF;
  RETURN NEW;
END;
$$;

CREATE TABLE internal.shop_items (
  item_id text PRIMARY KEY CHECK (item_id ~ '^[a-z0-9_-]{1,80}$'),
  category smallint NOT NULL CHECK (category BETWEEN 1 AND 6),
  factory jsonb CHECK (jsonb_typeof(factory)='object'),
  current_rev int NOT NULL DEFAULT 1 CHECK (current_rev>0),
  legacy_custom_id uuid UNIQUE REFERENCES public.custom_rewards(id),
  archived_at timestamptz,
  CHECK ((category=6)=(factory IS NULL))
);
CREATE TABLE internal.shop_versions (
  item_id text NOT NULL REFERENCES internal.shop_items,
  rev int NOT NULL CHECK (rev>0),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120),
  description text NOT NULL DEFAULT '' CHECK (char_length(description)<=400),
  currency text NOT NULL CHECK (currency IN ('stones','sect_contribution','world_essence')),
  price int,
  CHECK (CASE WHEN item_id IN ('pack_1','pack_5','pack_10')
              THEN price IS NULL AND currency='stones'
              ELSE price IS NOT NULL AND price BETWEEN 1 AND 100000 END),
  daily_limit int CHECK (daily_limit BETWEEN 1 AND 100),
  weekly_limit int CHECK (weekly_limit BETWEEN 1 AND 700),
  cooldown_minutes int NOT NULL DEFAULT 0 CHECK (cooldown_minutes BETWEEN 0 AND 43200),
  min_contribution int NOT NULL DEFAULT 0 CHECK (min_contribution>=0),
  enabled boolean NOT NULL DEFAULT true,
  effect_spec jsonb NOT NULL CHECK (jsonb_typeof(effect_spec)='object'),
  effective_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(item_id,rev)
);
ALTER TABLE internal.shop_items ADD CONSTRAINT shop_current_fk
  FOREIGN KEY(item_id,current_rev) REFERENCES internal.shop_versions(item_id,rev)
  DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE internal.shop_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id text NOT NULL, rev int NOT NULL,
  currency text NOT NULL CHECK (currency IN ('stones','sect_contribution','world_essence')),
  paid int NOT NULL CHECK (paid>0),
  effective_date date NOT NULL, week_start date NOT NULL,
  reserved_bp int NOT NULL DEFAULT 0 CHECK (reserved_bp BETWEEN 0 AND 2500),
  reserved_qi bigint NOT NULL DEFAULT 0 CHECK (reserved_qi>=0),
  purchased_at timestamptz NOT NULL,
  ledger_id bigint NOT NULL UNIQUE REFERENCES public.ledger_entries,
  resolved jsonb NOT NULL CHECK (jsonb_typeof(resolved)='object'),
  FOREIGN KEY(item_id,rev) REFERENCES internal.shop_versions,
  CHECK (week_start=date_trunc('week',effective_date::timestamp)::date)
);
CREATE INDEX orders_daily ON internal.shop_orders(item_id,effective_date,purchased_at DESC);
CREATE INDEX orders_week ON internal.shop_orders(item_id,week_start);
CREATE INDEX orders_reservations ON internal.shop_orders(week_start) INCLUDE (reserved_bp,reserved_qi);
CREATE INDEX orders_time ON internal.shop_orders(purchased_at DESC);
CREATE TABLE internal.shop_effects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid REFERENCES internal.shop_orders,
  ordinal smallint NOT NULL CHECK (ordinal BETWEEN 0 AND 7),
  kind text NOT NULL, spec jsonb NOT NULL CHECK (jsonb_typeof(spec)='object'),
  starts_at timestamptz NOT NULL, ends_at timestamptz,
  local_day date, remaining smallint, original_charges smallint,
  CHECK (CASE WHEN kind='arm_timed_qi_boost'
              THEN ends_at IS NOT NULL AND remaining IS NULL AND original_charges IS NULL
              ELSE remaining IS NOT NULL AND original_charges IS NOT NULL
                   AND original_charges BETWEEN 1 AND 3 AND remaining BETWEEN 0 AND original_charges END),
  legacy_key text UNIQUE,
  CHECK ((order_id IS NULL)=(legacy_key IS NOT NULL)),
  CHECK (ends_at IS NULL OR ends_at>starts_at),
  UNIQUE(order_id,ordinal)
);
CREATE INDEX effects_available ON internal.shop_effects(kind,starts_at,id) WHERE remaining>0;
CREATE INDEX timed_windows ON internal.shop_effects(ends_at,starts_at) WHERE kind='arm_timed_qi_boost';
CREATE INDEX effects_day ON internal.shop_effects(local_day,kind);
CREATE TABLE internal.shop_unlocks (
  kind text NOT NULL CHECK (kind IN ('aura','title')),
  code text NOT NULL CHECK (char_length(code) BETWEEN 1 AND 40),
  order_id uuid REFERENCES internal.shop_orders,
  equipped boolean NOT NULL DEFAULT false, acquired_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(kind,code)
);
CREATE UNIQUE INDEX one_equipped ON internal.shop_unlocks(kind) WHERE equipped;
ALTER TABLE public.seclusion_blocks
  ADD COLUMN boost_effect_id uuid REFERENCES internal.shop_effects,
  ADD COLUMN boost_slot smallint CHECK (boost_slot BETWEEN 1 AND 3),
  ADD COLUMN timed_effect_id uuid REFERENCES internal.shop_effects,
  ADD COLUMN timed_extra bigint NOT NULL DEFAULT 0 CHECK (timed_extra>=0),
  ADD CONSTRAINT timed_link CHECK (timed_extra=0 OR timed_effect_id IS NOT NULL),
  ADD CONSTRAINT wave3_boost_pair CHECK ((boost_slot IS NULL)=(boost_effect_id IS NULL));
CREATE UNIQUE INDEX boost_single_use ON public.seclusion_blocks(boost_effect_id,boost_slot)
  WHERE is_active AND boost_effect_id IS NOT NULL;
CREATE INDEX timed_used ON public.seclusion_blocks(timed_effect_id) INCLUDE (timed_extra)
  WHERE is_active AND timed_effect_id IS NOT NULL;
ALTER TABLE public.account_state
  ADD COLUMN shop_locked boolean NOT NULL DEFAULT false,
  ADD COLUMN shop_lock_revision bigint NOT NULL DEFAULT 1,
  ADD COLUMN shop_revision bigint NOT NULL DEFAULT 1,
  ADD COLUMN effects_revision bigint NOT NULL DEFAULT 1;
CREATE TABLE internal.shop_pending (
  target text PRIMARY KEY, base_rev bigint NOT NULL CHECK(base_rev>=0),
  candidate jsonb NOT NULL CHECK(jsonb_typeof(candidate)='object'),
  CHECK (target NOT IN ('pack_1','pack_5','pack_10') OR NOT (candidate ?| ARRAY['price','gateChange'])),
  queued_at timestamptz NOT NULL, due_at timestamptz NOT NULL,
  CHECK(due_at>queued_at)
);
CREATE INDEX shop_pending_due ON internal.shop_pending(due_at);
ALTER TABLE internal.shop_effects ADD CONSTRAINT shop_effect_kind CHECK (kind IN (
  'boost_dao_heart_today','arm_session_qi_multiplier','arm_timed_qi_boost',
  'grant_tribulation_leave','arm_tribulation_ward','extend_micro_break_today',
  'arm_bottleneck_discount','arm_debt_surcharge_waiver','arm_foundation_discount',
  'arm_sect_double_contribution','grant_extra_daily_mission','arm_emergency_relief',
  'arm_qadaa','boost_density_today','arm_landmark_discount','accelerate_weekly'
) AND spec ? 'kind' AND spec->>'kind' IS NOT DISTINCT FROM kind);
CREATE INDEX effects_orders ON internal.shop_effects(order_id) WHERE order_id IS NOT NULL;
CREATE TABLE internal.shop_qadaa (
  external_key text PRIMARY KEY REFERENCES public.mohasba_sync_state(external_key),
  effect_id uuid NOT NULL UNIQUE REFERENCES internal.shop_effects,
  extra_qi int NOT NULL CHECK(extra_qi>=0)
);

ALTER TABLE public.sync_locks ADD COLUMN effects_revision bigint;
ALTER TABLE public.mohasba_sync_state ADD COLUMN was_qadaa boolean NOT NULL DEFAULT false, ADD COLUMN completed_at timestamptz;
CREATE TABLE internal.wave3_focus_proof (
 block_key text NOT NULL REFERENCES public.seclusion_blocks(block_key) ON DELETE CASCADE,
 start_at timestamptz NOT NULL, end_at timestamptz NOT NULL CHECK(end_at>start_at),
 heavy_contiguous_seconds int NOT NULL CHECK(heavy_contiguous_seconds>=0),
 min_weight numeric(6,3) NOT NULL CHECK(min_weight>0),
 PRIMARY KEY(block_key,start_at,end_at)
);
CREATE INDEX proof_window ON internal.wave3_focus_proof(start_at,end_at);

-- Batch 3 replaces these three functions in place.
CREATE FUNCTION internal.inner_demon_wound(p_at timestamptz) RETURNS numeric LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$ SELECT 0::numeric $$;
CREATE FUNCTION internal.inner_demon_redeem(p_at timestamptz) RETURNS int LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$ SELECT 0::int $$;
CREATE FUNCTION internal.inner_demon_heal(p_points numeric,p_at timestamptz,p_ledger_id bigint) RETURNS int LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$ SELECT 0::int $$;

CREATE FUNCTION internal.wave3_clock(p_at timestamptz)
RETURNS TABLE(today date,week_start date,week_key text,zone text)
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 WITH z AS (SELECT config_json#>>'{account,iana_timezone}' tz FROM public.settings_versions ORDER BY version_num DESC LIMIT 1)
 SELECT d::date,date_trunc('week',d)::date,to_char(d,'IYYY-"W"IW'),tz
 FROM z CROSS JOIN LATERAL (SELECT p_at AT TIME ZONE tz d) t
$$;

CREATE FUNCTION internal.wave3_gap(p_rank int,p_scale numeric)
RETURNS TABLE(floor_qi bigint,next_qi bigint,gap_qi bigint)
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE a bigint[]; i int;
BEGIN
 SELECT array_agg(round(base_qi_threshold*p_scale)::bigint ORDER BY rank) INTO a FROM public.realm_definitions;
 IF cardinality(a) IS DISTINCT FROM 39 OR p_rank NOT BETWEEN 1 AND 39 OR p_scale IS NULL THEN RAISE EXCEPTION 'INVALID_REALMS'; END IF;
 FOR i IN 2..39 LOOP
   IF a[i]<=a[i-1] THEN RAISE EXCEPTION 'INVALID_GAP'; END IF;
 END LOOP;
 RETURN QUERY SELECT a[p_rank],a[p_rank+1],a[p_rank+1]-a[p_rank];
END $$;

CREATE FUNCTION internal.shop_density_bp() RETURNS int LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(max((spec->>'bp')::int),0) FROM internal.shop_effects,
 internal.wave3_clock(COALESCE(NULLIF(current_setting('app.wave3_at', true), '')::timestamptz, now()))
 WHERE kind='boost_density_today' AND local_day=today AND remaining>0
$$;

CREATE FUNCTION internal.wave3_digest(x jsonb) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT encode(sha256(convert_to(x::text,'UTF8')),'hex')
$$;
CREATE FUNCTION internal.wave3_error(code int,msg text) RETURNS jsonb LANGUAGE sql SET search_path=pg_catalog,pg_temp AS $$
 SELECT jsonb_build_object('status',code,'body',jsonb_build_object('error',msg))
$$;
CREATE FUNCTION internal.shop_number(x jsonb,lo int,hi int) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(CASE WHEN jsonb_typeof(x)='number' THEN (x::text)::numeric BETWEEN lo AND hi AND (x::text)::numeric=trunc((x::text)::numeric) END,false)
$$;

-- Only canonical, default-expanded versions may reach inventory.
CREATE FUNCTION internal.shop_validate(p_id text,p_version jsonb) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb:=p_version; s jsonb:=v->'effect_spec'; e jsonb; k text; f text; seen text[]:='{}';
 pack boolean:=p_id IN ('pack_1','pack_5','pack_10'); t text;
BEGIN
 IF NOT coalesce(
 p_id ~ '^[a-z0-9_-]{1,80}$' AND v-ARRAY['title','description','price','currency','daily_limit','weekly_limit','cooldown_minutes','min_contribution','enabled','effect_spec']='{}'
 AND jsonb_typeof(v->'title')='string' AND length(btrim(v->>'title')) BETWEEN 1 AND 120
 AND jsonb_typeof(v->'description')='string' AND length(v->>'description')<=400
 AND jsonb_typeof(v->'enabled')='boolean' AND v->>'currency' IN ('stones','sect_contribution','world_essence')
 AND CASE WHEN pack THEN v->'price'='null' AND v->>'currency'='stones' ELSE internal.shop_number(v->'price',1,100000) END
 AND (v->'daily_limit'='null' OR internal.shop_number(v->'daily_limit',1,100))
 AND (v->'weekly_limit'='null' OR internal.shop_number(v->'weekly_limit',1,700))
 AND coalesce((v->>'daily_limit')::numeric,0)<=coalesce((v->>'weekly_limit')::numeric,700)
 AND internal.shop_number(v->'cooldown_minutes',0,43200) AND internal.shop_number(v->'min_contribution',0,100000)
 AND s-ARRAY['v','effects','real_world_treat']='{}' AND s->'v'='1' AND jsonb_typeof(s->'effects')='array'
 AND jsonb_array_length(s->'effects')<=8 AND (s->'real_world_treat'='null' AND jsonb_array_length(s->'effects')>0
 OR jsonb_typeof(s->'real_world_treat')='string' AND length(btrim(s->>'real_world_treat')) BETWEEN 1 AND 240),false)
 THEN RAISE EXCEPTION 'INVALID_VERSION'; END IF;
 FOREACH t IN ARRAY ARRAY[v->>'title',v->>'description',s->>'real_world_treat'] LOOP
  IF regexp_replace(normalize(t,NFKC),'[ـً-ٰٟ]','','g') ~ '[[:cntrl:]​-‏‪-‮⁠-⁯﻿]|خلق|مخلوق|خالق' THEN RAISE EXCEPTION 'UNSAFE_TEXT'; END IF;
 END LOOP;
 FOR e IN SELECT value FROM jsonb_array_elements(s->'effects') LOOP
  k:=e->>'kind';
  f:=CASE WHEN k IN ('grant_qi_fixed','grant_qi_realm_gap_pct') THEN 'qi'
     WHEN k IN ('grant_world_essence_fixed','grant_world_essence_scaled') THEN 'essence' ELSE k END;
  IF f=ANY(seen) OR (v->>'currency'<>'stones' AND k NOT IN ('boost_density_today','arm_landmark_discount','arm_foundation_discount','unlock_3d_aura','unlock_dao_title'))
   OR NOT coalesce(CASE k
   WHEN 'grant_qi_fixed' THEN e-ARRAY['kind','amount']='{}'::jsonb AND internal.shop_number(e->'amount',1,1000)
   WHEN 'grant_qi_realm_gap_pct' THEN e-ARRAY['kind','bp','floor']='{}'::jsonb AND internal.shop_number(e->'bp',1,2500) AND internal.shop_number(e->'floor',0,100)
   WHEN 'grant_world_essence_fixed' THEN e-ARRAY['kind','amount']='{}'::jsonb AND internal.shop_number(e->'amount',1,1000)
   WHEN 'grant_world_essence_scaled' THEN e-ARRAY['kind','base']='{}'::jsonb AND internal.shop_number(e->'base',1,500)
   WHEN 'grant_sect_contribution' THEN e-ARRAY['kind','amount']='{}'::jsonb AND internal.shop_number(e->'amount',1,500)
   WHEN 'boost_dao_heart_today' THEN e-ARRAY['kind','points','clear']='{}'::jsonb AND internal.shop_number(e->'points',1,20) AND jsonb_typeof(e->'clear')='boolean'
   WHEN 'arm_session_qi_multiplier' THEN e-ARRAY['kind','mult_milli','charges','cap_bp','floor','window']='{}'::jsonb AND internal.shop_number(e->'mult_milli',1100,2000) AND internal.shop_number(e->'charges',1,3) AND internal.shop_number(e->'cap_bp',1,2500) AND internal.shop_number(e->'floor',0,100) AND e->>'window' IN ('any','dawn')
   WHEN 'arm_timed_qi_boost' THEN e-ARRAY['kind','bp','hours','cap_bp','floor']='{}'::jsonb AND internal.shop_number(e->'bp',100,5000) AND internal.shop_number(e->'hours',1,24) AND internal.shop_number(e->'cap_bp',1,2500) AND internal.shop_number(e->'floor',0,100)
   WHEN 'grant_tribulation_leave' THEN e-ARRAY['kind']='{}'::jsonb
   WHEN 'arm_tribulation_ward' THEN e-ARRAY['kind','bp']='{}'::jsonb AND internal.shop_number(e->'bp',1,5000)
   WHEN 'grant_grace_day_pass' THEN e-ARRAY['kind']='{}'::jsonb
   WHEN 'extend_micro_break_today' THEN e-ARRAY['kind','minutes']='{}'::jsonb AND internal.shop_number(e->'minutes',1,30)
   WHEN 'heal_heart_strain' THEN e-ARRAY['kind','points']='{}'::jsonb AND internal.shop_number(e->'points',1,25)
   WHEN 'arm_bottleneck_discount' THEN e-ARRAY['kind','bp','floor','heart']='{}'::jsonb AND internal.shop_number(e->'bp',1,1500) AND internal.shop_number(e->'floor',0,100) AND internal.shop_number(e->'heart',0,10)
   WHEN 'arm_debt_surcharge_waiver' THEN e-ARRAY['kind']='{}'::jsonb
   WHEN 'arm_foundation_discount' THEN e-ARRAY['kind','bp']='{}'::jsonb AND internal.shop_number(e->'bp',1,5000)
   WHEN 'arm_sect_double_contribution' THEN e-ARRAY['kind']='{}'::jsonb
   WHEN 'grant_extra_daily_mission' THEN e-ARRAY['kind']='{}'::jsonb
   WHEN 'unlock_3d_aura' THEN e-ARRAY['kind','code']='{}'::jsonb AND e->>'code' IN ('jade','ember','rain','filament','lotus')
   WHEN 'unlock_dao_title' THEN e-ARRAY['kind']='{}'::jsonb
   WHEN 'grant_chapter_credits' THEN e-ARRAY['kind','count']='{}'::jsonb AND pack AND e->'count'=to_jsonb(substring(p_id from 6)::int)
   WHEN 'arm_emergency_relief' THEN e-ARRAY['kind','amount']='{}'::jsonb AND internal.shop_number(e->'amount',1,20) AND p_id='debt_relief'
   WHEN 'arm_qadaa' THEN e-ARRAY['kind','bp','cap_bp','floor']='{}'::jsonb AND internal.shop_number(e->'bp',1,1500) AND internal.shop_number(e->'cap_bp',1,2500) AND internal.shop_number(e->'floor',0,100)
   WHEN 'boost_density_today' THEN e-ARRAY['kind','bp']='{}'::jsonb AND internal.shop_number(e->'bp',1,1500)
   WHEN 'arm_landmark_discount' THEN e-ARRAY['kind','bp']='{}'::jsonb AND internal.shop_number(e->'bp',1,3500)
   WHEN 'accelerate_weekly' THEN e-ARRAY['kind','minutes']='{}'::jsonb AND internal.shop_number(e->'minutes',1,60)
   ELSE false END,false) THEN RAISE EXCEPTION 'INVALID_EFFECT'; END IF;
  seen:=array_append(seen,f);
 END LOOP;
 IF pack AND NOT 'grant_chapter_credits'=ANY(seen) THEN RAISE EXCEPTION 'PACK_CREDITS_REQUIRED'; END IF;
END $$;

CREATE FUNCTION internal.shop_version(p_id text) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT to_jsonb(v)-ARRAY['item_id','rev','effective_at'] FROM internal.shop_versions v JOIN internal.shop_items i USING(item_id)
 WHERE v.item_id=p_id AND v.rev=i.current_rev
$$;
CREATE FUNCTION internal.shop_append(p_id text,r int,v jsonb,t timestamptz) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 PERFORM internal.shop_validate(p_id,v);
 INSERT INTO internal.shop_versions SELECT * FROM jsonb_populate_record(NULL::internal.shop_versions,
   v||jsonb_build_object('item_id',p_id,'rev',r,'effective_at',t));
 UPDATE internal.shop_items SET current_rev=r WHERE item_id=p_id;
END $$;

CREATE FUNCTION internal.shop_looser(p_before jsonb,p_after jsonb) RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE a jsonb:=p_before; b jsonb:=p_after; e jsonb; old jsonb; field record;
BEGIN
 IF a IS NULL OR a->'currency'<>b->'currency' OR a->'price'>b->'price'
 OR a->'min_contribution'>b->'min_contribution' OR a->'cooldown_minutes'>b->'cooldown_minutes'
 OR coalesce((a->>'daily_limit')::int,101)<coalesce((b->>'daily_limit')::int,101)
 OR coalesce((a->>'weekly_limit')::int,701)<coalesce((b->>'weekly_limit')::int,701)
 OR a->'enabled'<b->'enabled'
 OR (b#>>'{effect_spec,real_world_treat}' IS NOT NULL AND a#>'{effect_spec,real_world_treat}'<>b#>'{effect_spec,real_world_treat}') THEN RETURN true; END IF;
 FOR e IN SELECT value FROM jsonb_array_elements(b#>'{effect_spec,effects}') LOOP
  SELECT value INTO old FROM jsonb_array_elements(a#>'{effect_spec,effects}') WHERE value->>'kind'=e->>'kind';
  IF NOT FOUND THEN RETURN true; END IF;
  FOR field IN SELECT * FROM jsonb_each(e) LOOP
   IF old->field.key IS DISTINCT FROM field.value AND (CASE field.key WHEN 'window' THEN e->>'window'='any'
       WHEN 'code' THEN true ELSE field.value>old->field.key END) THEN RETURN true; END IF;
  END LOOP;
 END LOOP;
 RETURN false;
END $$;

CREATE FUNCTION internal.shop_promote(p_at timestamptz) RETURNS int LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE p internal.shop_pending; n int:=0;
BEGIN
 FOR p IN SELECT * FROM internal.shop_pending WHERE due_at<=p_at ORDER BY due_at,target FOR UPDATE LOOP
  IF p.target='lock' THEN
   UPDATE public.account_state SET shop_locked=false,shop_lock_revision=shop_lock_revision+1
    WHERE id=1 AND shop_locked AND shop_lock_revision=p.base_rev AND p.candidate='{"enabled":false}';
   IF NOT FOUND THEN RAISE EXCEPTION 'STALE_LOCK'; END IF;
  ELSIF p.base_rev=0 THEN
   INSERT INTO internal.shop_items(item_id,category) VALUES(p.target,6);
   PERFORM internal.shop_append(p.target,1,p.candidate,p.due_at);
  ELSE
   IF NOT EXISTS(SELECT FROM internal.shop_items WHERE item_id=p.target AND current_rev=p.base_rev AND archived_at IS NULL)
    THEN RAISE EXCEPTION 'STALE_ITEM'; END IF;
   PERFORM internal.shop_append(p.target,p.base_rev::int+1,internal.shop_version(p.target)||p.candidate,p.due_at);
  END IF;
  DELETE FROM internal.shop_pending WHERE target=p.target AND base_rev=p.base_rev;
  n:=n+1;
 END LOOP;
 IF n>0 THEN UPDATE public.account_state SET shop_revision=shop_revision+n WHERE id=1; END IF;
 RETURN n;
END $$;

INSERT INTO internal.shop_items(item_id,category,factory) VALUES
 ('pack_1',1,'{"title":"فصل واحد","description":"","currency":"stones","price":null,"daily_limit":null,"weekly_limit":null,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_chapter_credits","count":1}]}}'),
 ('pack_5',1,'{"title":"حزمة خمسة فصول","description":"","currency":"stones","price":null,"daily_limit":null,"weekly_limit":null,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_chapter_credits","count":5}]}}'),
 ('pack_10',1,'{"title":"حزمة عشرة فصول","description":"","currency":"stones","price":null,"daily_limit":null,"weekly_limit":null,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_chapter_credits","count":10}]}}'),
 ('debt_waiver',1,'{"title":"إذن إعفاء الزيادة","description":"","currency":"stones","price":2,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_debt_surcharge_waiver"}]}}'),
 ('debt_relief',1,'{"title":"قسيمة سداد طارئ","description":"","currency":"stones","price":12,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_emergency_relief","amount":20}]}}'),
 ('qi_gathering_pill',2,'{"title":"حبة جمع التشي","description":"","currency":"stones","price":45,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_qi_realm_gap_pct","bp":800,"floor":20}]}}'),
 ('pure_condensation',2,'{"title":"حبة التكثيف النقي","description":"","currency":"stones","price":90,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":250,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_qi_realm_gap_pct","bp":1500,"floor":40}]}}'),
 ('weekly_surge',2,'{"title":"حبة الدفعة الأسبوعية","description":"","currency":"stones","price":160,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":750,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_qi_realm_gap_pct","bp":2500,"floor":60}]}}'),
 ('meridian_elixir_v2',2,'{"title":"إكسير صفاء المسارات","description":"","currency":"stones","price":75,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_session_qi_multiplier","mult_milli":1300,"charges":1,"window":"any","cap_bp":600,"floor":25}]}}'),
 ('dual_seclusion',2,'{"title":"شراب الخلوتين","description":"","currency":"stones","price":100,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_session_qi_multiplier","mult_milli":1250,"charges":2,"window":"any","cap_bp":500,"floor":20}]}}'),
 ('dawn_awakening',2,'{"title":"إكسير يقظة الفجر","description":"","currency":"stones","price":35,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_session_qi_multiplier","mult_milli":1200,"charges":1,"window":"dawn","cap_bp":400,"floor":15}]}}'),
 ('bottleneck_pill',2,'{"title":"حبة كسر عنق الزجاجة","description":"","currency":"stones","price":75,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":250,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_bottleneck_discount","bp":1000,"floor":30,"heart":10}]}}'),
 ('deep_focus',2,'{"title":"كبسولة التركيز العميق","description":"","currency":"stones","price":80,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_timed_qi_boost","bp":2000,"hours":3,"cap_bp":700,"floor":30}]}}'),
 ('qadaa_harmonizer',2,'{"title":"إكسير اتساق القضاء","description":"","currency":"stones","price":30,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_qadaa","bp":1500,"cap_bp":300,"floor":10}]}}'),
 ('heart_calming_incense',3,'{"title":"بخور صفاء القلب","description":"","currency":"stones","price":20,"daily_limit":1,"weekly_limit":3,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"boost_dao_heart_today","points":8,"clear":true}]}}'),
 ('supreme_clarity',3,'{"title":"بخور الصفاء الأسمى","description":"","currency":"stones","price":45,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"boost_dao_heart_today","points":15,"clear":true}]}}'),
 ('seclusion_leave_talisman',3,'{"title":"تعويذة الإجازة المشروعة","description":"","currency":"stones","price":35,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_tribulation_leave"}]}}'),
 ('inner_demon_ward',3,'{"title":"درع الثبات","description":"","currency":"stones","price":25,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_tribulation_ward","bp":5000}]}}'),
 ('extra_grace',3,'{"title":"تصريح سماح إضافي","description":"","currency":"stones","price":60,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_grace_day_pass"}]}}'),
 ('heart_salve',3,'{"title":"بلسم سكينة القلب","description":"","currency":"stones","price":60,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"heal_heart_strain","points":25}]}}'),
 ('extended_sandglass',3,'{"title":"ساعة الرمل الممدودة","description":"","currency":"stones","price":25,"daily_limit":1,"weekly_limit":3,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"extend_micro_break_today","minutes":15}]}}'),
 ('grand_sandglass',3,'{"title":"ساعة الرمل الكبرى","description":"","currency":"stones","price":50,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"extend_micro_break_today","minutes":20}]}}'),
 ('world_essence_crystal',4,'{"title":"بلورة جوهر العالم","description":"","currency":"stones","price":30,"daily_limit":2,"weekly_limit":5,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_world_essence_scaled","base":60}]}}'),
 ('starlight_geode',4,'{"title":"صخرة ضوء النجوم الكثيف","description":"","currency":"stones","price":85,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_world_essence_scaled","base":180}]}}'),
 ('foundation_voucher',4,'{"title":"إذن إعادة صقل الأساس","description":"","currency":"sect_contribution","price":110,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_foundation_discount","bp":3000}]}}'),
 ('vitality_dew',4,'{"title":"ندى الحيوية السماوية","description":"","currency":"world_essence","price":90,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"boost_density_today","bp":1500}]}}'),
 ('landmark_permit',4,'{"title":"تصريح ترقية معلم","description":"","currency":"sect_contribution","price":80,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_landmark_discount","bp":2000}]}}'),
 ('dao_convergence',4,'{"title":"نواة التقاء المسارات","description":"","currency":"world_essence","price":120,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_foundation_discount","bp":1500}]}}'),
 ('horizon_expansion',4,'{"title":"حجر اتساع الأفق","description":"","currency":"sect_contribution","price":140,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_landmark_discount","bp":3500}]}}'),
 ('sect_bounty_scroll',5,'{"title":"لفيفة المهمة الإضافية","description":"","currency":"stones","price":20,"daily_limit":1,"weekly_limit":3,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"grant_extra_daily_mission"}]}}'),
 ('double_contribution',5,'{"title":"مرسوم مضاعفة المساهمة","description":"","currency":"stones","price":45,"daily_limit":1,"weekly_limit":2,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"arm_sect_double_contribution"}]}}'),
 ('weekly_accelerator',5,'{"title":"مسرّع المهمة الأسبوعية","description":"","currency":"stones","price":70,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"accelerate_weekly","minutes":60}]}}'),
 ('dao_title_seal',5,'{"title":"ختم لقب الداو","description":"","currency":"stones","price":80,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":750,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"unlock_dao_title"}]}}'),
 ('aura_jade',5,'{"title":"وشاح اليشم","description":"","currency":"sect_contribution","price":300,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"unlock_3d_aura","code":"jade"}]}}'),
 ('aura_ember',5,'{"title":"شفق الجمر","description":"","currency":"world_essence","price":240,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"unlock_3d_aura","code":"ember"}]}}'),
 ('aura_rain',5,'{"title":"مطر الفضة","description":"","currency":"stones","price":150,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"unlock_3d_aura","code":"rain"}]}}'),
 ('aura_filament',5,'{"title":"خيوط الأفق","description":"","currency":"sect_contribution","price":750,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"unlock_3d_aura","code":"filament"}]}}'),
 ('aura_lotus',5,'{"title":"ضياء اللوتس","description":"","currency":"world_essence","price":450,"daily_limit":1,"weekly_limit":1,"cooldown_minutes":0,"min_contribution":0,"enabled":true,"effect_spec":{"v":1,"real_world_treat":null,"effects":[{"kind":"unlock_3d_aura","code":"lotus"}]}}');

-- Use the same conversion on a v1 restore into a clean target.
CREATE FUNCTION internal.shop_cutover(t timestamptz) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE cfg jsonb; overrides jsonb; ov jsonb; id1 text; v jsonb; r record; n int:=0; cnt int; a jsonb; cap int; z text; arm timestamptz; eid uuid;
BEGIN
 SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
 z:=cfg#>>'{account,iana_timezone}';
 overrides:=coalesce(cfg#>'{pavilion,items}','{}');
 FOR r IN SELECT * FROM internal.shop_items WHERE factory IS NOT NULL LOOP
  id1:=CASE WHEN r.item_id='meridian_elixir_v2' THEN 'meridian_elixir' ELSE r.item_id END;
  ov:=overrides->id1;
  overrides:=overrides-id1;
  v:=r.factory||jsonb_strip_nulls(jsonb_build_object('price',ov->'cost_stones','enabled',ov->'enabled'));
  IF internal.shop_version(r.item_id) IS DISTINCT FROM v THEN
   PERFORM internal.shop_append(r.item_id,CASE WHEN internal.shop_version(r.item_id) IS NULL THEN 1 ELSE r.current_rev+1 END,v,t);
  END IF;
 END LOOP;
 IF overrides<>'{}' THEN RAISE EXCEPTION 'UNKNOWN_OVERRIDE'; END IF;
 FOR r IN SELECT * FROM public.pending_settings_changes WHERE setting_key LIKE 'pavilion.items.%' FOR UPDATE LOOP
  id1:=substring(r.setting_key FROM '^pavilion[.]items[.]([a-z0-9_]+)[.](cost_stones|enabled)$');
  IF id1='meridian_elixir' THEN id1:='meridian_elixir_v2'; END IF;
  IF r.setting_key ~ '[.]cost_stones$' THEN
   v:=jsonb_build_object('price',r.proposed_value);
  ELSIF r.setting_key ~ '[.]enabled$' THEN
   v:=jsonb_build_object('enabled',r.proposed_value);
  ELSE
   RAISE EXCEPTION 'UNMAPPED_SETTING';
  END IF;
  PERFORM internal.shop_validate(id1,internal.shop_version(id1)||v);
  INSERT INTO internal.shop_pending SELECT id1,current_rev,v,r.queued_at,r.effective_at FROM internal.shop_items WHERE item_id=id1
   ON CONFLICT (target) DO UPDATE SET candidate=internal.shop_pending.candidate||EXCLUDED.candidate,
     queued_at=least(internal.shop_pending.queued_at,EXCLUDED.queued_at),
     due_at=greatest(internal.shop_pending.due_at,EXCLUDED.due_at)
   WHERE internal.shop_pending.target=EXCLUDED.target;
  IF NOT FOUND THEN RAISE EXCEPTION 'UNMAPPED_SETTING'; END IF;
  n:=n+1;
 END LOOP;
 DELETE FROM public.pending_settings_changes WHERE setting_key LIKE 'pavilion.items.%';
 GET DIAGNOSTICS cnt=ROW_COUNT;
 IF cnt<>n THEN RAISE EXCEPTION 'SETTING_COUNT_MISMATCH'; END IF;
 FOR r IN SELECT * FROM public.custom_rewards LOOP
  INSERT INTO internal.shop_items(item_id,category,legacy_custom_id,archived_at) VALUES(r.id::text,6,r.id,CASE WHEN r.is_archived THEN t END);
  PERFORM internal.shop_append(r.id::text,1,jsonb_build_object('title',r.title,'description',coalesce(r.description,''),
   'price',r.cost_stones,'currency','stones','cooldown_minutes',r.cooldown_minutes,'enabled',NOT r.is_archived,
   'daily_limit',null,'weekly_limit',null,'min_contribution',0,
   'effect_spec',jsonb_build_object('v',1,'effects','[]'::jsonb,'real_world_treat',r.title)),r.created_at);
 END LOOP;
 SELECT active_effects_json INTO a FROM public.account_state WHERE id=1;
 cap:=coalesce((cfg#>>'{pavilion,meridian_elixir_qi_cap}')::int,250);
 arm:=coalesce((a->>'meridian_elixir_armed_at')::timestamptz,t);
 INSERT INTO internal.shop_effects(ordinal,kind,spec,starts_at,remaining,original_charges,legacy_key)
 SELECT 0,'arm_session_qi_multiplier',jsonb_build_object('kind','arm_session_qi_multiplier','mult_milli',1250,'cap',cap,'match_by','end_at'),arm,1,1,'held:'||i
 FROM generate_series(1,coalesce((a->>'meridian_elixir_charges')::int,0)) i;
 FOR r IN SELECT * FROM public.seclusion_blocks WHERE qi_multiplier>1 AND boost_effect_id IS NULL LOOP
  INSERT INTO internal.shop_effects(ordinal,kind,spec,starts_at,remaining,original_charges,legacy_key)
  VALUES(0,'arm_session_qi_multiplier',jsonb_build_object('kind','arm_session_qi_multiplier','mult_milli',round(r.qi_multiplier*1000),
    'cap',coalesce(r.elixir_qi_cap,cap),'match_by','end_at'),r.start_at,0,1,'spent:'||r.block_key) RETURNING id INTO eid;
  UPDATE public.seclusion_blocks SET boost_effect_id=eid,boost_slot=1 WHERE block_key=r.block_key;
 END LOOP;
 IF (a->>'bottleneck_pill_active')::boolean THEN
  INSERT INTO internal.shop_effects(ordinal,kind,spec,starts_at,remaining,original_charges,legacy_key)
  VALUES(0,'arm_bottleneck_discount','{"kind":"arm_bottleneck_discount","cap":200,"heart":10}',t,1,1,'pill');
 END IF;
 IF (a->>'inner_demon_ward_active')::boolean THEN
  INSERT INTO internal.shop_effects(ordinal,kind,spec,starts_at,remaining,original_charges,legacy_key)
  VALUES(0,'arm_tribulation_ward','{"kind":"arm_tribulation_ward","bp":5000}',t,1,1,'ward');
 END IF;
 IF (a->>'dao_title_unlocked')::boolean THEN
  INSERT INTO internal.shop_unlocks(kind,code) VALUES('title','dao_title_seal');
 END IF;
 INSERT INTO internal.shop_effects(ordinal,kind,spec,starts_at,ends_at,local_day,remaining,original_charges,legacy_key)
 SELECT 0,e->>'kind',e,p.purchased_at,(p.effective_date+1)::timestamp AT TIME ZONE z,p.effective_date,1,1,'purchase:'||p.id
 FROM public.pavilion_purchases p JOIN internal.shop_items i USING(item_id)
 CROSS JOIN LATERAL (SELECT i.factory#>'{effect_spec,effects,0}' e) x
 WHERE p.item_id IN ('extended_sandglass','seclusion_leave_talisman','sect_bounty_scroll','heart_calming_incense');
 UPDATE public.account_state SET active_effects_json=a-ARRAY['meridian_elixir_charges','meridian_elixir_armed_at','bottleneck_pill_active','inner_demon_ward_active','dao_title_unlocked'] WHERE id=1;
END $$;
SELECT internal.shop_cutover(clock_timestamp());

CREATE FUNCTION internal.shop_day_effects(p_from date,p_to date) RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT coalesce(jsonb_object_agg(local_day,minutes),'{}') FROM (
  SELECT local_day,max((spec->>'minutes')::int) minutes FROM internal.shop_effects
  WHERE kind='extend_micro_break_today' AND local_day BETWEEN p_from AND p_to GROUP BY local_day
 ) d
$$;
CREATE FUNCTION internal.shop_charge(p_kind text,p_at timestamptz,p_context jsonb) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE e internal.shop_effects;
BEGIN
 SELECT * INTO e FROM internal.shop_effects WHERE kind=p_kind AND remaining>0 AND starts_at<=p_at AND (ends_at IS NULL OR ends_at>p_at)
  AND (NOT p_context?'id' OR id=(p_context->>'id')::uuid) ORDER BY starts_at,id LIMIT 1 FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF NOT coalesce((p_context->>'peek')::boolean,false) THEN
  UPDATE internal.shop_effects SET remaining=remaining-1 WHERE id=e.id AND remaining>0;
  IF NOT FOUND THEN RAISE EXCEPTION 'CHARGE_CONFLICT'; END IF;
  UPDATE public.account_state SET effects_revision=effects_revision+1 WHERE id=1;
 END IF;
 RETURN e.spec||jsonb_build_object('id',e.id);
END $$;

CREATE FUNCTION internal.shop_gate_key(id1 text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
 SELECT CASE id1 WHEN 'pack_1' THEN 'single_chapter_cost' WHEN 'pack_5' THEN 'bundle_5_cost' WHEN 'pack_10' THEN 'bundle_10_cost' END
$$;

CREATE FUNCTION internal.shop_timed_left(e internal.shop_effects) RETURNS bigint LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE available bigint;
BEGIN
 SELECT (e.spec->>'cap')::bigint-coalesce(sum(timed_extra),0) INTO available FROM public.seclusion_blocks WHERE is_active AND timed_effect_id=e.id;
 IF available<0 THEN RAISE EXCEPTION 'TIMED_CAP_EXCEEDED'; END IF;
 RETURN available;
END $$;

CREATE OR REPLACE FUNCTION internal.store_idempotency(
  p_key TEXT,
  p_route TEXT,
  p_params_hash TEXT,
  p_status INTEGER,
  p_body JSONB
)
RETURNS VOID
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
BEGIN
  INSERT INTO public.idempotency_keys (key, route, request_params_hash, response_status, response_body, expires_at)
  VALUES (p_key, p_route, p_params_hash, p_status, p_body, CASE WHEN p_status BETWEEN 200 AND 299 AND p_route IN
   ('/api/shop/buy','/api/shop/catalog','/api/shop/aura','/api/sect/missions/claim','/api/breakthrough','/api/backup/restore',
    '/api/shop/purchase','/api/shop/pavilion/buy','/api/shop/custom','/api/shop/custom/edit','/api/shop/custom/redeem','/api/shop/custom/archive')
    THEN 'infinity'::timestamptz ELSE now()+interval '24 hours' END)
  ON CONFLICT (key) DO UPDATE
  SET route = EXCLUDED.route,
      request_params_hash = EXCLUDED.request_params_hash,
      response_status = EXCLUDED.response_status,
      response_body = EXCLUDED.response_body,
      created_at = now(),
      expires_at = EXCLUDED.expires_at WHERE public.idempotency_keys.expires_at<=now();
END;
$$;

CREATE OR REPLACE FUNCTION internal.compute_inner_world_passives(
  p_rank INTEGER,
  p_dao_heart NUMERIC,
  p_tribulation_active BOOLEAN,
  p_landmarks JSONB
)
RETURNS TABLE (
  total_qi_bonus_pct NUMERIC(5, 2),
  total_stones_bonus_pct NUMERIC(5, 2),
  total_essence_bonus_pct NUMERIC(5, 2),
  tribulation_relief_pct NUMERIC(5, 2),
  sect_contribution_bonus_pct NUMERIC(5, 2),
  dao_cap_bonus_pct NUMERIC(5, 2)
)
LANGUAGE plpgsql
STABLE
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_rank INTEGER := LEAST(39, GREATEST(1, COALESCE(p_rank, 1)));
  v_dh DOUBLE PRECISION := LEAST(100.0, GREATEST(0.0, COALESCE(p_dao_heart, 0)::DOUBLE PRECISION));
  v_gardens INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'sanctuary_gardens')::INTEGER, 0)));
  v_vein INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'spirit_vein_nexus')::INTEGER, 0)));
  v_obs INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'astral_law_observatory')::INTEGER, 0)));
  v_anchor INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'soul_anchor_pavilion')::INTEGER, 0)));
  v_cellnet INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'cellular_star_net')::INTEGER, 0)));
  v_dome INTEGER := LEAST(5, GREATEST(0, COALESCE((p_landmarks ->> 'law_equilibrium_dome')::INTEGER, 0)));
  v_host_mult DOUBLE PRECISION;
  v_stab DOUBLE PRECISION;
  v_pop_factor DOUBLE PRECISION;
  v_cell_boost DOUBLE PRECISION;
  v_awakened DOUBLE PRECISION := 0;
  v_primary_planets DOUBLE PRECISION := 0;
  v_primary_beings DOUBLE PRECISION := 0;
  v_cells_beings DOUBLE PRECISION := 0;
  v_total_beings DOUBLE PRECISION := 0;
  v_density int:=internal.shop_density_bp();
  v_stone_log double precision:=0;
  v_beings_log DOUBLE PRECISION := 0;
  v_cap_factor DOUBLE PRECISION;
  v_living_qi NUMERIC(5, 2) := 0;
  v_living_stones NUMERIC(5, 2) := 0;
  v_living_essence NUMERIC(5, 2) := 0;
  v_struct_qi NUMERIC(5, 2);
  v_struct_stones NUMERIC(5, 2);
  v_struct_essence NUMERIC(5, 2);
BEGIN
  v_host_mult := 1.0 + v_gardens * 0.45 + v_vein * 0.25 + v_obs * 0.20 + v_anchor * 0.15 + v_cellnet * 0.40 + v_dome * 0.20;
  v_stab := (CASE WHEN COALESCE(p_tribulation_active, false) THEN 0.90 ELSE 1.0 END) * (0.82 + (v_dh / 100.0) * 0.28);
  v_pop_factor := v_host_mult * v_stab;
  v_cell_boost := LEAST(1.5, 1.0 + v_cellnet * 0.25);

  IF v_rank >= 13 THEN
    IF v_rank >= 22 THEN
      v_awakened := 50e12;
    ELSE
      v_awakened := LEAST(50e12, GREATEST(1e9, ROUND(50e12 * POWER(LEAST(1.0, (v_rank - 12)::DOUBLE PRECISION / 10.0), 1.85) * v_cell_boost)));
    END IF;
  END IF;

  -- Primary Inner World beings
  IF v_rank < 7 THEN
    IF v_rank >= 5 THEN
      v_primary_beings := ROUND(180.0 * POWER(4.5, v_rank - 5) * v_pop_factor);
    END IF;
  ELSIF v_rank = 7 THEN
    v_primary_beings := ROUND(52000.0 * v_pop_factor);
  ELSIF v_rank = 8 THEN
    v_primary_beings := ROUND(680000.0 * v_pop_factor);
  ELSIF v_rank = 9 THEN
    v_primary_beings := ROUND(22e6 * v_pop_factor);
  ELSIF v_rank = 10 THEN
    v_primary_beings := ROUND(480e6 * v_pop_factor);
  ELSIF v_rank = 11 THEN
    v_primary_beings := ROUND(1.6e10 * v_pop_factor);
  ELSIF v_rank = 12 THEN
    v_primary_beings := ROUND(5.4e11 * v_pop_factor);
  ELSE
    v_primary_planets := 1.2e4 * POWER(18.0, LEAST(v_rank - 12, 12)) * v_pop_factor;
    v_primary_beings := v_primary_planets * 2.6e8 * (1.0 + (v_rank - 13) * 0.15);
  END IF;

  -- 50T Cellular Worlds beings
  IF v_rank = 14 THEN
    v_cells_beings := v_awakened * 2.4e5 * v_pop_factor;
  ELSIF v_rank = 15 THEN
    v_cells_beings := (v_awakened * 4.5) * 1.2e7 * v_pop_factor;
  ELSIF v_rank = 16 THEN
    v_cells_beings := (v_awakened * 36.0 * 5.0) * 6e7 * v_pop_factor;
  ELSIF v_rank = 17 THEN
    v_cells_beings := (v_awakened * 1.2e7 * 3.5) * 1.8e8 * v_pop_factor;
  ELSIF v_rank = 18 THEN
    v_cells_beings := (v_awakened * 40.0 * 2e7 * 4.0) * 4e8 * v_pop_factor;
  ELSIF v_rank = 19 THEN
    v_cells_beings := (v_awakened * 10.0 * 2e5 * 5e7 * 4.0) * 1e9 * v_pop_factor;
  ELSIF v_rank = 20 THEN
    v_cells_beings := (v_awakened * 1000.0 * 5e5 * 5e7 * 4.0) * 2e9 * v_pop_factor;
  ELSIF v_rank = 21 THEN
    v_cells_beings := (v_awakened * 500.0 * 1000.0 * 1e6 * 5e7 * 4.0) * 3e9 * v_pop_factor;
  ELSIF v_rank >= 22 THEN
    v_cells_beings := (v_awakened * POWER(3.2, v_rank - 22) * 300.0 * 500.0 * 1000.0 * 1e6 * 5e7 * 4.0) * 5e9 * v_pop_factor;
  END IF;

  v_total_beings := v_primary_beings + v_cells_beings;
  IF v_total_beings>10 THEN v_stone_log:=log10(v_total_beings); END IF;
  IF v_density>0 THEN
    v_total_beings:=round(v_primary_beings*(10000+v_density)/10000)+round(v_cells_beings*(10000+v_density)/10000);
  END IF;
  IF v_total_beings > 10.0 THEN
    v_beings_log := LOG10(v_total_beings);
  END IF;

  v_cap_factor := LEAST(1.6, 0.85 + (v_host_mult - 1.0) * 0.14);

  IF v_total_beings > 0 THEN
    v_living_qi := LEAST(5.50, ROUND(((v_beings_log / 48.0) * 4.2 * v_cap_factor)::NUMERIC, 2));
    v_living_stones := LEAST(2.50, ROUND(((v_stone_log / 48.0) * 1.9 * v_cap_factor)::NUMERIC, 2));
    v_living_essence := LEAST(10.00, ROUND(((v_beings_log / 48.0) * 7.5 * v_cap_factor)::NUMERIC, 1));
  END IF;

  v_struct_qi := LEAST(2.50, ROUND((v_vein * 0.5)::NUMERIC, 2));
  v_struct_stones := LEAST(2.50, ROUND((v_obs * 0.5)::NUMERIC, 2));
  v_struct_essence := LEAST(20.00, (v_cellnet * 4)::NUMERIC);

  total_qi_bonus_pct := LEAST(8.00, ROUND(v_living_qi + v_struct_qi, 2));
  total_stones_bonus_pct := LEAST(5.00, ROUND(v_living_stones + v_struct_stones, 2));
  total_essence_bonus_pct := LEAST(30.00, ROUND(v_struct_essence + v_living_essence, 1));
  tribulation_relief_pct := LEAST(15.00, (v_anchor * 3)::NUMERIC);
  sect_contribution_bonus_pct := LEAST(10.00, (v_gardens * 2)::NUMERIC);
  dao_cap_bonus_pct := LEAST(5.00, (v_dome * 1)::NUMERIC);
  RETURN NEXT;
END;
$$;
CREATE OR REPLACE FUNCTION internal.compute_effective_dao_heart(
  p_acct public.account_state,
  p_cfg JSONB,
  p_today_iso DATE
)
RETURNS TABLE (effective_score NUMERIC(5, 2), effective_bonus_pct NUMERIC(5, 2))
LANGUAGE plpgsql
STABLE
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_debuff NUMERIC := 0;
  v_incense NUMERIC := 0;
  v_floor NUMERIC := COALESCE((p_cfg #>> '{mohasba,dao_heart_floor}')::NUMERIC, 50);
  v_base_max_bonus NUMERIC := COALESCE((p_cfg #>> '{mohasba,max_dao_heart_bonus_pct}')::NUMERIC, 20);
  v_dome_lv INTEGER := 0;
  v_max_bonus NUMERIC;
  v_eff NUMERIC;
BEGIN
  IF p_acct.dao_heart_tribulation_date = p_today_iso THEN
    v_debuff := GREATEST(0, COALESCE(p_acct.dao_heart_tribulation_debuff, 0));
  END IF;

  IF p_acct.dao_heart_incense_date = p_today_iso THEN
    v_incense := GREATEST(0, COALESCE(p_acct.dao_heart_incense_bonus, 0));
  END IF;

  SELECT LEAST(5, GREATEST(0, COALESCE((landmarks_json ->> 'law_equilibrium_dome')::INTEGER, 0)))
  INTO v_dome_lv
  FROM public.inner_world_state
  WHERE id = 1;

  v_max_bonus := LEAST(25, v_base_max_bonus + COALESCE(v_dome_lv, 0));
  SELECT greatest(v_incense,coalesce(max((spec->>'points')::int),0)) INTO v_incense
  FROM internal.shop_effects WHERE kind='boost_dao_heart_today' AND local_day=p_today_iso;
  v_debuff:=v_debuff+internal.inner_demon_wound(coalesce(nullif(current_setting('app.wave3_at',true),'')::timestamptz,now()));
  v_eff := LEAST(100, GREATEST(0, COALESCE(p_acct.dao_heart_score, 0) - v_debuff + v_incense));
  effective_score := ROUND(v_eff, 2);

  IF v_eff <= v_floor OR v_floor >= 100 OR v_max_bonus <= 0 THEN
    effective_bonus_pct := 0;
  ELSE
    effective_bonus_pct := ROUND(((v_eff - v_floor) / (100 - v_floor)) * v_max_bonus, 2);
  END IF;

  RETURN NEXT;
END;
$$;

CREATE FUNCTION internal.shop_quote(p_item_id text,p_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
 a public.account_state; i internal.shop_items; v internal.shop_versions; c record; cfg jsonb; sv int; g record; scale numeric; lv int;
 price1 int; n_day int; n_week int; last_at timestamptz; next_at timestamptz;
 reasons text[]:='{}'; e jsonb; k text; amount bigint; amounts bigint[]:='{}'; held int:=0; owned boolean:=false; occupied int;
 qi bigint:=0; es bigint:=0; con int:=0; credits int:=0; b int; charges int; bp bigint:=0; rq bigint:=0; used_bp bigint; used_qi bigint;
 doses int:=0; sole boolean:=false; result jsonb; cap_bank int; gate text:=internal.shop_gate_key(p_item_id);
BEGIN
 SELECT * INTO i FROM internal.shop_items WHERE item_id=p_item_id AND archived_at IS NULL;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT * INTO STRICT v FROM internal.shop_versions WHERE item_id=p_item_id AND rev=i.current_rev;
 SELECT * INTO c FROM internal.wave3_clock(p_at);
 SELECT * INTO a FROM public.account_state WHERE id=1;
 SELECT config_json,version_num INTO cfg,sv FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
 scale:=coalesce((cfg#>>'{progression,realm_pacing_scale}')::numeric,1);
 SELECT * INTO g FROM internal.wave3_gap(a.current_realm_rank,scale);
 SELECT coalesce(sum(least(5,greatest(0,value::int))),0) INTO lv FROM public.inner_world_state w,jsonb_each_text(w.landmarks_json)
 WHERE w.id=1 AND key IN ('sanctuary_gardens','spirit_vein_nexus','astral_law_observatory','soul_anchor_pavilion','cellular_star_net','law_equilibrium_dome');
 price1:=coalesce(v.price,(cfg#>>ARRAY['novel_gate',gate])::int);
 SELECT count(*) FILTER(WHERE d=c.today),count(*) FILTER(WHERE d BETWEEN c.week_start AND c.week_start+6),max(t)
 INTO n_day,n_week,last_at FROM (
  SELECT effective_date d,purchased_at t FROM internal.shop_orders WHERE item_id=p_item_id
  UNION ALL SELECT effective_date,purchased_at FROM public.pavilion_purchases p
   WHERE p.item_id=CASE WHEN p_item_id='meridian_elixir_v2' THEN 'meridian_elixir' ELSE p_item_id END
    AND NOT EXISTS(SELECT FROM internal.shop_orders o WHERE o.ledger_id=p.ledger_id)
  UNION ALL SELECT effective_date,created_at FROM public.ledger_entries l WHERE
   ((kind='buy_bundle' AND metadata_json->>'bundle_id'=p_item_id)
    OR (kind='redeem_custom' AND i.legacy_custom_id IS NOT NULL AND
       (metadata_json->>'custom_reward_id'=i.legacy_custom_id::text OR external_id=i.legacy_custom_id::text)))
    AND NOT EXISTS(SELECT FROM internal.shop_orders o WHERE o.ledger_id=l.id)
 ) history;
 last_at:=greatest(last_at,(SELECT last_redeemed_at FROM public.custom_rewards WHERE id=i.legacy_custom_id));
 next_at:=last_at+make_interval(mins=>v.cooldown_minutes);
 IF next_at>p_at THEN reasons:=array_append(reasons,'COOLDOWN'); ELSE next_at:=null; END IF;
 IF n_day>=v.daily_limit OR n_week>=v.weekly_limit THEN reasons:=array_append(reasons,'LIMIT_REACHED'); END IF;
 IF NOT v.enabled OR (gate IS NULL AND i.category<>6 AND NOT coalesce((cfg#>>'{pavilion,enabled}')::boolean,true)) THEN reasons:=array_append(reasons,'DISABLED'); END IF;
 IF a.sect_contribution<v.min_contribution THEN reasons:=array_append(reasons,'CONTRIBUTION_REQUIRED'); END IF;
 IF v.currency='stones' AND a.stone_balance<0 THEN reasons:=array_append(reasons,'RECONCILIATION_DEBT');
 ELSIF price1 IS NULL OR price1>(CASE v.currency WHEN 'stones' THEN a.stone_balance WHEN 'sect_contribution' THEN a.sect_contribution-a.sect_committed ELSE a.world_essence END)
 THEN reasons:=array_append(reasons,'INSUFFICIENT_FUNDS'); END IF;
 SELECT coalesce(sum(reserved_bp),0),coalesce(sum(reserved_qi),0) INTO used_bp,used_qi FROM internal.shop_orders WHERE week_start=c.week_start;
 FOR e IN SELECT value FROM jsonb_array_elements(v.effect_spec->'effects') LOOP
  k:=e->>'kind'; amount:=coalesce((e->>'amount')::int,(e->>'count')::int,(e->>'minutes')::int,(e->>'points')::int,(e->>'bp')::int,0);
  IF k IN ('grant_qi_fixed','grant_qi_realm_gap_pct','arm_bottleneck_discount','arm_session_qi_multiplier','arm_qadaa','arm_timed_qi_boost') THEN
   charges:=coalesce((e->>'charges')::int,1); doses:=doses+charges;
   IF g.gap_qi IS NULL THEN reasons:=array_append(reasons,'MAX_REALM_REACHED'); amount:=0;
   ELSE
    IF k='grant_qi_fixed' THEN b:=ceil(10000.0*amount/g.gap_qi);
    ELSE
     b:=coalesce(e->>'cap_bp',e->>'bp')::int;
     amount:=greatest((e->>'floor')::int,round(g.gap_qi::numeric*b/10000));
    END IF;
    bp:=bp+b*charges; rq:=rq+amount*charges;
    IF amount=0 THEN reasons:=array_append(reasons,'ZERO_BENEFIT'); END IF;
    IF k IN ('grant_qi_fixed','grant_qi_realm_gap_pct') THEN qi:=amount; END IF;
   END IF;
  ELSIF k='grant_world_essence_scaled' THEN amount:=round((e->>'base')::numeric*(30+lv)/30); es:=amount;
  ELSIF k='grant_world_essence_fixed' THEN es:=amount;
  ELSIF k='grant_sect_contribution' THEN con:=amount;
  ELSIF k='grant_chapter_credits' THEN credits:=amount;
  ELSIF k='heal_heart_strain' AND internal.inner_demon_wound(p_at)<=0 THEN reasons:=array_append(reasons,'NO_STRAIN');
  ELSIF k='grant_grace_day_pass' THEN
   cap_bank:=coalesce((cfg#>>'{tribulation,grace_pass_max_bank}')::int,2);
   IF a.grace_passes_available+(a.grace_pass_last_refill_week IS DISTINCT FROM c.week_key)::int>=cap_bank THEN reasons:=array_append(reasons,'BANK_FULL'); END IF;
  ELSIF k='grant_tribulation_leave' AND (EXISTS(SELECT FROM public.grace_day_activations WHERE eval_date=c.today)
    OR coalesce(cfg#>'{tribulation,rest_days}','[5]') @> jsonb_build_array(extract(dow FROM c.today))) THEN reasons:=array_append(reasons,'EXEMPT_DAY');
  ELSIF k='boost_density_today' AND a.current_realm_rank<7 THEN reasons:=array_append(reasons,'RANK_LOCKED');
  ELSIF k='accelerate_weekly' AND (SELECT coalesce(sum(active_seconds),0) FROM public.seclusion_blocks WHERE is_active AND effective_date BETWEEN c.week_start AND c.today)>=36000 THEN reasons:=array_append(reasons,'ALREADY_MET');
  ELSIF k IN ('unlock_dao_title','unlock_3d_aura') THEN
   owned:=owned OR EXISTS(SELECT FROM internal.shop_unlocks WHERE code=coalesce(e->>'code','dao_title_seal'));
  END IF;
  IF e->>'window'='dawn' AND (p_at AT TIME ZONE c.zone)::time>=time '08:00' THEN reasons:=array_append(reasons,'WINDOW_CLOSED'); END IF;
  SELECT coalesce(sum(coalesce(h.remaining,1)),0) INTO occupied FROM internal.shop_effects h WHERE h.kind=k AND
    ((k='arm_emergency_relief' AND h.starts_at>=c.week_start::timestamp AT TIME ZONE c.zone)
     OR ((h.ends_at IS NULL OR h.ends_at>p_at) AND coalesce(h.remaining,1)>0));
  held:=held+occupied;
  IF k='extend_micro_break_today' THEN
   IF amount<=greatest((cfg#>>'{toggl,micro_break_grace_minutes}')::int,(internal.shop_day_effects(c.today,c.today)->>c.today::text)::int)
    THEN reasons:=array_append(reasons,'GRACE_NOT_INCREASED'); END IF;
  ELSIF occupied>0 OR (k='arm_emergency_relief' AND EXISTS(SELECT FROM internal.shop_effects WHERE kind=k AND starts_at>=c.week_start::timestamp AT TIME ZONE c.zone))
    THEN reasons:=array_append(reasons,'ALREADY_HELD'); END IF;
  amounts:=array_append(amounts,amount);
 END LOOP;
 IF owned THEN reasons:=array_append(reasons,'ALREADY_OWNED'); END IF;
 sole:=doses=1 AND bp=2500 AND used_bp=0 AND used_qi=0 AND rq>round(1250*scale)
   AND rq<=greatest(60,round(g.gap_qi::numeric/4)) AND v.effect_spec->'effects' @> '[{"kind":"grant_qi_realm_gap_pct","bp":2500}]';
 IF doses>0 AND (bp+used_bp>2500 OR (rq+used_qi>round(1250*scale) AND NOT sole)) THEN reasons:=array_append(reasons,'WEEKLY_QI_LIMIT'); END IF;
 result:=jsonb_build_object('itemId',p_item_id,'rev',v.rev,'category',i.category,'version',internal.shop_version(p_item_id),
  'price',price1,'settingsVersion',sv,'resolved',v.effect_spec->'effects','amounts',amounts,'reservedBp',bp,'reservedQi',rq,'soleDose',sole,
  'purchasedToday',n_day,'purchasedWeek',n_week,'eligible',cardinality(reasons)=0,'reasons',reasons,'nextAt',next_at,'held',held,'owned',owned,
  'delta',jsonb_build_object('qi',qi,'stones',CASE WHEN v.currency='stones' THEN -price1 ELSE 0 END,'credits',credits,
   'essence',CASE WHEN v.currency='world_essence' THEN -price1 ELSE es END,'contribution',con,'committed',CASE WHEN v.currency='sect_contribution' THEN price1 ELSE 0 END));
 RETURN result||jsonb_build_object('fingerprint',internal.wave3_digest(jsonb_build_array(result,sv,c.today,c.zone,a.current_realm_rank,g.floor_qi,g.next_qi,lv,a.shop_revision,a.effects_revision,used_bp,used_qi)),
  '_pins',jsonb_build_object('day',c.today,'week',c.week_start,'zone',c.zone,'rank',a.current_realm_rank,'thresholds',to_jsonb(g),'levels',lv,'scale',scale));
END $$;

CREATE FUNCTION internal.shop_apply(p_order_id uuid,p_resolved jsonb,p_at timestamptz) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE c record; e jsonb; k text; n int:=0; ch int; deadline timestamptz; begin_at timestamptz; day1 date; bank int; ord internal.shop_orders;
BEGIN
 SELECT * INTO STRICT ord FROM internal.shop_orders WHERE id=p_order_id AND resolved=p_resolved;
 PERFORM internal.shop_validate(ord.item_id,p_resolved->'version');
 SELECT * INTO c FROM internal.wave3_clock(p_at);
 FOR e IN SELECT value FROM jsonb_array_elements(p_resolved->'resolved') LOOP
  k:=e->>'kind'; deadline:=null; day1:=null; begin_at:=p_at; ch:=coalesce((e->>'charges')::int,1);
  IF k='grant_grace_day_pass' THEN
   SELECT coalesce((config_json#>>'{tribulation,grace_pass_max_bank}')::int,2) INTO bank FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
   PERFORM internal.ensure_weekly_grace_refill(c.week_key,bank);
   UPDATE public.account_state SET grace_passes_available=grace_passes_available+1 WHERE id=1 AND grace_passes_available<bank;
   IF NOT FOUND THEN RAISE EXCEPTION 'FULL_BANK'; END IF;
  ELSIF k='heal_heart_strain' THEN
   IF internal.inner_demon_heal((e->>'points')::numeric,p_at,ord.ledger_id)<=0 THEN RAISE EXCEPTION 'NO_STRAIN'; END IF;
  ELSIF k IN ('unlock_dao_title','unlock_3d_aura') THEN
   INSERT INTO internal.shop_unlocks(kind,code,order_id,acquired_at)
    VALUES(CASE WHEN k='unlock_dao_title' THEN 'title' ELSE 'aura' END,coalesce(e->>'code','dao_title_seal'),p_order_id,p_at);
  ELSIF k NOT IN ('grant_qi_fixed','grant_qi_realm_gap_pct','grant_world_essence_fixed','grant_world_essence_scaled','grant_chapter_credits','grant_sect_contribution') THEN
   IF k IN ('boost_dao_heart_today','grant_tribulation_leave','extend_micro_break_today','grant_extra_daily_mission','boost_density_today') THEN
    day1:=c.today; deadline:=(c.today+1)::timestamp AT TIME ZONE c.zone;
   ELSIF e->>'window'='dawn' THEN
    begin_at:=greatest(p_at,(c.today+time '04:00') AT TIME ZONE c.zone);
    deadline:=(c.today+time '08:00') AT TIME ZONE c.zone;
   ELSIF k='accelerate_weekly' THEN deadline:=(c.week_start+7)::timestamp AT TIME ZONE c.zone;
   ELSIF k='arm_timed_qi_boost' THEN deadline:=p_at+make_interval(hours=>(e->>'hours')::int); ch:=null;
   ELSIF k='arm_qadaa' THEN deadline:=p_at+interval '24 hours';
   END IF;
   IF k='boost_dao_heart_today' AND (e->>'clear')::boolean THEN
    UPDATE public.account_state SET dao_heart_tribulation_debuff=0 WHERE id=1 AND dao_heart_tribulation_date=c.today;
   END IF;
   INSERT INTO internal.shop_effects(order_id,ordinal,kind,spec,starts_at,ends_at,local_day,remaining,original_charges)
   VALUES(p_order_id,n,k,e||jsonb_build_object('cap',p_resolved->'amounts'->n,'currency',ord.currency,'deadline',deadline,'match_by','start_at'),begin_at,deadline,day1,ch,ch);
  END IF;
  n:=n+1;
 END LOOP;
END $$;

CREATE FUNCTION internal.shop_settle(p_item_id text,p_rev int,p_quote text,p_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE q jsonb; d jsonb; c record; lid bigint; oid uuid; a public.account_state; cur text; k text; failure text;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
 SELECT * INTO c FROM internal.wave3_clock(p_at);
 q:=internal.shop_quote(p_item_id,p_at);
 IF q IS NULL THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED'); END IF;
 IF p_rev IS DISTINCT FROM (q->>'rev')::int OR p_quote IS DISTINCT FROM q->>'fingerprint' THEN RETURN internal.wave3_error(409,'STALE_QUOTE'); END IF;
 IF NOT (q->>'eligible')::boolean THEN
  failure:=q#>>'{reasons,0}';
  RETURN internal.wave3_error(CASE WHEN failure IN ('RECONCILIATION_DEBT','INSUFFICIENT_FUNDS') THEN 402 ELSE 409 END,failure);
 END IF;
 cur:=q#>>'{version,currency}'; d:=q->'delta';
 k:=CASE WHEN cur<>'stones' THEN 'shop_exchange' WHEN internal.shop_gate_key(p_item_id) IS NOT NULL THEN 'buy_bundle'
   WHEN q->>'category'='6' THEN 'redeem_custom' ELSE 'buy_pavilion_item' END;
 BEGIN
  INSERT INTO public.ledger_entries(source,external_id,kind,qi_delta,stone_delta,credit_delta,essence_delta,contribution_delta,committed_delta,effective_date,title,metadata_json,created_at)
  VALUES('shop',p_item_id,k,(d->>'qi')::bigint,(d->>'stones')::int,(d->>'credits')::int,(d->>'essence')::int,(d->>'contribution')::int,(d->>'committed')::int,
   c.today,q#>>'{version,title}',jsonb_build_object('item_id',p_item_id,'rev',q->'rev','price',q->'price','currency',cur),p_at)
  RETURNING id INTO lid;
  INSERT INTO internal.shop_orders(item_id,rev,currency,paid,effective_date,week_start,reserved_bp,reserved_qi,purchased_at,ledger_id,resolved)
  VALUES(p_item_id,p_rev,cur,(q->>'price')::int,c.today,c.week_start,(q->>'reservedBp')::int,(q->>'reservedQi')::bigint,p_at,lid,q) RETURNING id INTO oid;
  PERFORM internal.shop_apply(oid,q,p_at);
  UPDATE public.account_state SET effects_revision=effects_revision+1 WHERE id=1 RETURNING * INTO a;
  RETURN jsonb_build_object('status',200,'body',jsonb_build_object('orderId',oid,'ledgerId',lid::text,'itemId',p_item_id,'delta',d,
   'stoneBalance',a.stone_balance,'creditBalance',a.credit_balance,'worldEssence',a.world_essence,'sectContribution',a.sect_contribution,
   'availableContribution',a.sect_contribution-a.sect_committed,'cumulativeQi',a.cumulative_qi));
 EXCEPTION WHEN unique_violation OR check_violation OR raise_exception THEN RETURN internal.wave3_error(409,'SETTLEMENT_CONFLICT');
 END;
END $$;

CREATE FUNCTION public.rpc_shop_snapshot() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; ret jsonb; prev record; c record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);

 -- Project due changes using the actual promotion logic, then roll them back.
 BEGIN
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);
 SELECT * INTO c FROM internal.wave3_clock(v_at);
 SELECT jsonb_build_object('status',200,'body',jsonb_build_object(
  'serverNow',v_at,'todayIso',c.today,'revision',shop_revision,'lockRevision',shop_lock_revision,'locked',shop_locked,
  'items',(SELECT jsonb_agg(internal.shop_quote(item_id,v_at)-'_pins' ORDER BY category,item_id) FROM internal.shop_items WHERE archived_at IS NULL),
  'pending',coalesce((SELECT jsonb_agg(jsonb_build_object('target',target,'dueAt',due_at,'baseRev',base_rev) ORDER BY due_at,target) FROM internal.shop_pending),'[]'),
  'auras',coalesce((SELECT jsonb_agg(code ORDER BY code) FROM internal.shop_unlocks WHERE kind='aura'),'[]'),
  'equipped',(SELECT code FROM internal.shop_unlocks WHERE kind='aura' AND equipped))) INTO ret FROM public.account_state WHERE id=1;
 RAISE SQLSTATE 'W0001';
 EXCEPTION WHEN SQLSTATE 'W0001' THEN NULL;
 END;

 RETURN ret;
END $$;
CREATE FUNCTION public.rpc_wave3_public_state() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; ret jsonb; prev record; c record; a public.account_state; cfg jsonb; grace int; days jsonb; session1 jsonb; timer jsonb; pill jsonb; mods jsonb; dh record;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);


 SELECT * INTO c FROM internal.wave3_clock(v_at);
 SELECT * INTO a FROM public.account_state WHERE id=1;
 SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
 SELECT * INTO dh FROM internal.compute_effective_dao_heart(a,cfg,c.today);
 grace:=(cfg#>>'{toggl,micro_break_grace_minutes}')::int;
 days:=internal.shop_day_effects(c.today-32,c.today+1);
 SELECT jsonb_build_object('mult_milli',spec->'mult_milli','cap',spec->'cap','charges',remaining,'starts_at',starts_at,
  'ends_at',ends_at,'match_by',spec->>'match_by') INTO session1 FROM internal.shop_effects
 WHERE kind='arm_session_qi_multiplier' AND remaining>0 AND (ends_at IS NULL OR ends_at>v_at)
 ORDER BY legacy_key IS NULL,starts_at,id LIMIT 1;
 SELECT jsonb_build_object('bp',spec->'bp','remainingQi',internal.shop_timed_left(e),'starts_at',starts_at,'ends_at',ends_at)
 INTO timer FROM internal.shop_effects e WHERE kind='arm_timed_qi_boost' AND starts_at<=v_at AND ends_at>v_at;
 SELECT jsonb_object_agg(kind,spec) INTO mods FROM internal.shop_effects WHERE remaining>0 AND (ends_at IS NULL OR ends_at>v_at);
 pill:=mods->'arm_bottleneck_discount';
 ret:=jsonb_build_object('status',200,'body',jsonb_build_object(
  'serverNow',v_at,'todayIso',c.today,'availableContribution',a.sect_contribution-a.sect_committed,
  'equippedAura',(SELECT code FROM internal.shop_unlocks WHERE kind='aura' AND equipped),
  'effectsRevision',a.effects_revision,'shopRevision',a.shop_revision,'sessionOffer',session1,'timedOffer',timer,
  'bottleneckBonusQi',coalesce((pill->>'cap')::bigint,0),'bottleneckHeartReduction',coalesce((pill->>'heart')::int,0),
  'baseMicroBreakGraceMinutes',grace,'graceByDate',days,'graceMinutes',greatest(grace,(days->>c.today::text)::int),
  'sealPendingHint',false,'sealWhisperDue',false,'heartStrainPoints',internal.inner_demon_wound(v_at),
  'densityBonusBp',internal.shop_density_bp(),'effectiveScore',dh.effective_score,'effectiveBonusPct',dh.effective_bonus_pct,
  'weeklyAcceleratorMinutes',coalesce((mods#>>'{accelerate_weekly,minutes}')::int,0),
  'incensePoints',coalesce((mods#>>'{boost_dao_heart_today,points}')::int,0),
  'leaveToday',coalesce(mods?'grant_tribulation_leave',false),'bountyToday',coalesce(mods?'grant_extra_daily_mission',false),
  'steadfastWardActive',coalesce(mods?'arm_tribulation_ward',false),'waiverActive',coalesce(mods?'arm_debt_surcharge_waiver',false),
  'titleUnlocked',EXISTS(SELECT FROM internal.shop_unlocks WHERE kind='title' AND code='dao_title_seal'),
  'landmarkDiscountBp',coalesce((mods#>>'{arm_landmark_discount,bp}')::int,0),
  'foundationDiscountBp',coalesce((mods#>>'{arm_foundation_discount,bp}')::int,0)));

 RETURN ret;
END $$;
CREATE FUNCTION public.rpc_shop_buy(p_item_id text,p_expected_rev int,p_quote text,p_idem_key text,p_params_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; ret jsonb; prev record; 
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key,'/api/shop/buy',p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status',prev.status_code,'body',prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);
 ret:=internal.shop_settle(p_item_id,p_expected_rev,p_quote,v_at);
 IF ret->>'status'='200' THEN PERFORM internal.store_idempotency(p_idem_key,'/api/shop/buy',p_params_hash,200,ret->'body'); END IF;
 RETURN ret;
END $$;
CREATE FUNCTION public.rpc_shop_equip(p_aura text,p_idem_key text,p_params_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; ret jsonb; prev record; 
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key,'/api/shop/aura',p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status',prev.status_code,'body',prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

 IF p_aura IS NOT NULL AND NOT EXISTS(SELECT FROM internal.shop_unlocks WHERE kind='aura' AND code=p_aura) THEN RETURN internal.wave3_error(409,'NOT_OWNED'); END IF;
 UPDATE internal.shop_unlocks SET equipped=false WHERE kind='aura' AND equipped;
 UPDATE internal.shop_unlocks SET equipped=true WHERE kind='aura' AND code=p_aura;
 UPDATE public.account_state SET effects_revision=effects_revision+1 WHERE id=1;
 ret:=jsonb_build_object('status',200,'body',jsonb_build_object('equippedAura',p_aura));
 IF ret->>'status'='200' THEN PERFORM internal.store_idempotency(p_idem_key,'/api/shop/aura',p_params_hash,200,ret->'body'); END IF;
 RETURN ret;
END $$;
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
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE v_at timestamptz; ret jsonb; prev record; item text:=p_bundle_id; q jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key,p_route,p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status',prev.status_code,'body',prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

 q:=internal.shop_quote(item,v_at);
 IF q IS NULL OR q#>>'{version,currency}'<>'stones' OR internal.shop_gate_key(item) IS NULL THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED'); END IF;
 ret:=internal.shop_settle(item,(q->>'rev')::int,q->>'fingerprint',v_at);
 IF ret->>'status'='200' THEN ret:=jsonb_set(ret,'{body}',(ret->'body')||jsonb_build_object('costStones',q->'price','bundleId',item,'creditsAdded',q#>'{delta,credits}')); END IF;
 IF ret->>'status'='200' THEN PERFORM internal.store_idempotency(p_idem_key,p_route,p_params_hash,200,ret->'body'); END IF;
 RETURN ret;
END $$;
CREATE OR REPLACE FUNCTION public.rpc_buy_pavilion_item(
  p_item_id TEXT,
  p_title TEXT,
  p_effective_date DATE,
  p_period_week TEXT,
  p_default_cost INTEGER,
  p_min_contribution INTEGER,
  p_daily_limit INTEGER,
  p_weekly_limit INTEGER,
  p_max_held INTEGER,
  p_same_day_unique BOOLEAN,
  p_one_time_unlock BOOLEAN,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE v_at timestamptz; ret jsonb; prev record; item text:=p_item_id; q jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key,p_route,p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status',prev.status_code,'body',prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

 q:=internal.shop_quote(item,v_at);
 IF q IS NULL OR q#>>'{version,currency}'<>'stones' OR q->>'category'='6' OR internal.shop_gate_key(item) IS NOT NULL THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED'); END IF;
 ret:=internal.shop_settle(item,(q->>'rev')::int,q->>'fingerprint',v_at);
 IF ret->>'status'='200' THEN ret:=jsonb_set(ret,'{body}',(ret->'body')||jsonb_build_object('costStones',q->'price','purchased',true)); END IF;
 IF ret->>'status'='200' THEN PERFORM internal.store_idempotency(p_idem_key,p_route,p_params_hash,200,ret->'body'); END IF;
 RETURN ret;
END $$;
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
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE v_at timestamptz; ret jsonb; prev record; item text:=p_item_id::text; q jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key,p_route,p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status',prev.status_code,'body',prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

 q:=internal.shop_quote(item,v_at);
 IF q IS NULL OR q#>>'{version,currency}'<>'stones' OR q->>'category'<>'6' OR q#>'{version,effect_spec,effects}'<>'[]' THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED'); END IF;
 ret:=internal.shop_settle(item,(q->>'rev')::int,q->>'fingerprint',v_at);
 IF ret->>'status'='200' THEN ret:=jsonb_set(ret,'{body}',(ret->'body')||jsonb_build_object('costStones',q->'price','redeemed',true)); END IF;
 IF ret->>'status'='200' THEN PERFORM internal.store_idempotency(p_idem_key,p_route,p_params_hash,200,ret->'body'); END IF;
 RETURN ret;
END $$;

CREATE FUNCTION public.rpc_shop_edit(p_command jsonb,p_idem_key text,p_params_hash text) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; ret jsonb; prev record; cmd jsonb:=p_command; op text:=cmd->>'op'; id1 text:=cmd->>'itemId'; r int:=(cmd->>'expectedRev')::int;
 a public.account_state; i internal.shop_items; old jsonb; v jsonb; now_patch jsonb:='{}'; later jsonb:='{}'; f record; part jsonb;
 gate text; cfg jsonb; cost int; price1 int; gate_wait boolean:=false; due timestamptz; mixed boolean:=false;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  SELECT * INTO prev FROM internal.check_idempotency(p_idem_key,'/api/shop/catalog',p_params_hash);
  IF prev.found THEN RETURN jsonb_build_object('status',prev.status_code,'body',prev.body); END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

 SELECT * INTO a FROM public.account_state WHERE id=1;
 IF op='lock' OR (op='cancel' AND id1='lock') THEN
  id1:='lock';
  IF r IS DISTINCT FROM a.shop_lock_revision THEN RETURN internal.wave3_error(409,'STALE_LOCK'); END IF;
  IF op='lock' AND jsonb_typeof(cmd->'enabled') IS DISTINCT FROM 'boolean' THEN RETURN internal.wave3_error(400,'INVALID_COMMAND'); END IF;
  IF op='lock' AND a.shop_locked AND NOT (cmd->>'enabled')::boolean THEN later:='{"enabled":false}';
  ELSIF op='lock' AND NOT a.shop_locked AND (cmd->>'enabled')::boolean THEN
   UPDATE public.account_state SET shop_locked=true,shop_lock_revision=shop_lock_revision+1 WHERE id=1 RETURNING shop_lock_revision INTO r;
  END IF;
 ELSIF op='create' THEN
  id1:=gen_random_uuid()::text; r:=0; v:=cmd->'value';
  PERFORM internal.shop_validate(id1,v);
  IF a.shop_locked THEN later:=v;
  ELSE
   INSERT INTO internal.shop_items(item_id,category) VALUES(id1,6);
   r:=1; PERFORM internal.shop_append(id1,r,v,v_at);
  END IF;
 ELSE
  SELECT * INTO i FROM internal.shop_items WHERE item_id=id1 AND archived_at IS NULL;
  IF NOT FOUND AND op='cancel' AND EXISTS(SELECT FROM internal.shop_pending WHERE target=id1 AND base_rev=0) THEN r:=0;
  ELSIF NOT FOUND OR r IS DISTINCT FROM i.current_rev THEN RETURN internal.wave3_error(409,'STALE_ITEM'); END IF;
  IF op='archive' AND i.category=6 THEN
   UPDATE internal.shop_items SET archived_at=v_at WHERE item_id=id1;
  ELSIF op='edit' OR (op='reset' AND i.category<>6) THEN
   old:=internal.shop_version(id1); v:=CASE WHEN op='reset' THEN i.factory ELSE cmd->'value' END;
   PERFORM internal.shop_validate(id1,v);
   FOR f IN SELECT * FROM jsonb_each(v) LOOP
    IF old->f.key IS NOT DISTINCT FROM f.value THEN CONTINUE; END IF;
    part:=jsonb_build_object(f.key,f.value);
    IF a.shop_locked AND (internal.shop_looser(old,old||part) OR (f.key='price' AND old->'currency'<>v->'currency'))
     THEN later:=later||part; ELSE now_patch:=now_patch||part; END IF;
   END LOOP;
   IF cmd?'gateChange' THEN
    gate:=internal.shop_gate_key(id1);
    IF gate IS NULL OR op<>'edit' OR NOT internal.shop_number(cmd#>'{gateChange,cost}',1,substring(id1 FROM 6)::int*1000)
     THEN RETURN internal.wave3_error(400,'INVALID_GATE'); END IF;
    IF (cmd#>>'{gateChange,expectedSettingsVersion}')::int IS DISTINCT FROM a.settings_version THEN RETURN internal.wave3_error(409,'STALE_GATE'); END IF;
    SELECT config_json INTO cfg FROM public.settings_versions WHERE version_num=a.settings_version;
    cost:=(cmd#>>'{gateChange,cost}')::int; price1:=(cfg#>>ARRAY['novel_gate',gate])::int;
    gate_wait:=cost<price1 AND (a.gate_initialized OR a.shop_locked);
    IF gate_wait AND later<>'{}' THEN RETURN internal.wave3_error(400,'COUPLED_PENDING_SPLIT_REQUIRED'); END IF;
    IF cost<>price1 THEN
     IF gate_wait THEN
      due:=v_at+interval '24 hours';
      INSERT INTO public.pending_settings_changes VALUES('novel_gate.'||gate,to_jsonb(cost),to_jsonb(price1),'lower_gate_cost',v_at,due)
      ON CONFLICT(setting_key) DO UPDATE SET proposed_value=excluded.proposed_value,previous_value=excluded.previous_value,
       queued_at=excluded.queued_at,effective_at=excluded.effective_at WHERE public.pending_settings_changes.setting_key=excluded.setting_key;
     ELSE
      DELETE FROM public.pending_settings_changes WHERE setting_key='novel_gate.'||gate;
      INSERT INTO public.settings_versions(version_num,effective_from,config_json,change_summary)
       VALUES(a.settings_version+1,v_at,jsonb_set(cfg,ARRAY['novel_gate',gate],to_jsonb(cost)),'gate_price');
      UPDATE public.account_state SET settings_version=settings_version+1 WHERE id=1;
      mixed:=true;
     END IF;
    END IF;
   END IF;
   IF now_patch<>'{}' THEN r:=r+1; PERFORM internal.shop_append(id1,r,old||now_patch,v_at); mixed:=true; END IF;
  ELSIF op IS DISTINCT FROM 'cancel' THEN RETURN internal.wave3_error(400,'INVALID_COMMAND'); END IF;
 END IF;
 IF op<>'edit' OR later<>'{}' OR now_patch<>'{}' THEN DELETE FROM internal.shop_pending WHERE target=id1; END IF;
 IF later<>'{}' THEN
  due:=v_at+interval '24 hours';
  INSERT INTO internal.shop_pending VALUES(id1,r,later,v_at,due);
 END IF;
 UPDATE public.account_state SET shop_revision=shop_revision+1 WHERE id=1;
 ret:=jsonb_build_object('status',200,'body',jsonb_build_object('rev',r,'target',id1,'state',
  CASE WHEN due IS NULL THEN 'applied' WHEN mixed THEN 'mixed' ELSE 'pending' END,'dueAt',due));
 IF ret->>'status'='200' THEN PERFORM internal.store_idempotency(p_idem_key,'/api/shop/catalog',p_params_hash,200,ret->'body'); END IF;
 RETURN ret;
END $$;

CREATE FUNCTION internal.sect_claim_plan(p_key text,p_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE c record; cfg jsonb; sc jsonb; mission text:=split_part(p_key,':',3); weekly boolean:=mission LIKE 'weekly%'; per text;
 pb int; max1 int; daily int; wk int; deep int; heavy int; threshold1 numeric; accel int; ok boolean; heart numeric; label text;
BEGIN
 SELECT * INTO c FROM internal.wave3_clock(p_at);
 per:=CASE WHEN weekly THEN 'weekly' ELSE 'daily' END;
 IF p_key IS DISTINCT FROM per||':'||(CASE WHEN weekly THEN c.week_key ELSE c.today::text END)||':'||mission THEN RETURN NULL; END IF;
 SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
 sc:=cfg->'sect'; threshold1:=coalesce((sc->>'heavy_project_min_weight')::numeric,2);
 SELECT max(active_seconds) INTO pb FROM public.seclusion_blocks WHERE is_active;
 SELECT coalesce(max(active_seconds) FILTER(WHERE effective_date=c.today),0),
  coalesce(sum(active_seconds) FILTER(WHERE effective_date=c.today),0),coalesce(sum(active_seconds),0),
  count(*) FILTER(WHERE active_seconds>=CASE WHEN pb>=7200 THEN 5400 ELSE 3600 END),
  coalesce(sum(active_seconds) FILTER(WHERE effective_date=c.today AND EXISTS(
   SELECT FROM public.toggl_raw_entries_cache t WHERE t.toggl_entry_id=ANY(b.constituent_entry_ids)
   AND (cfg#>>ARRAY['toggl','project_weights',t.project_id::text])::numeric>=threshold1)),0)
 INTO max1,daily,wk,deep,heavy FROM public.seclusion_blocks b WHERE is_active AND effective_date BETWEEN c.week_start AND c.today;
 IF NOT EXISTS(SELECT FROM jsonb_each_text(cfg#>'{toggl,project_weights}') WHERE value::numeric>=threshold1) THEN heavy:=daily; END IF;
 SELECT max((spec->>'minutes')::int) INTO accel FROM internal.shop_effects WHERE kind='accelerate_weekly' AND ends_at>p_at;
 SELECT effective_score INTO heart FROM public.account_state a,internal.compute_effective_dao_heart(a,cfg,c.today) WHERE a.id=1;
 CASE mission
  WHEN 'daily_deep_block' THEN ok:=max1>=CASE WHEN pb>=5400 THEN 5400 ELSE 3600 END; label:='خلوة متواصلة';
  WHEN 'daily_heavy_project' THEN ok:=heavy>=2700; label:='تكليف المشاريع';
  WHEN 'daily_dao_harmony' THEN ok:=daily>=1800 AND heart>=70; label:='صفاء قلب الداو والخلوة';
  WHEN 'daily_bounty_sprint' THEN
   IF daily>=2700 AND EXISTS(SELECT FROM internal.shop_effects WHERE kind='grant_extra_daily_mission' AND local_day=c.today) THEN
    RETURN '{"qi":30,"stones":0,"essence":40,"contribution":35,"title":"مهمة اللفيفة الإضافية"}';
   END IF;
  WHEN 'weekly_triple_deep' THEN ok:=deep>=3; label:='ثلاث خلوات عميقة';
  WHEN 'weekly_hours_pillar' THEN ok:=wk>=36000-coalesce(accel,0)*60; label:='ركيزة التركيز الأسبوعية';
  ELSE RETURN NULL;
 END CASE;
 IF ok THEN RETURN jsonb_build_object('title',label,
  'qi',coalesce((sc->>(per||'_qi_bonus'))::int,CASE WHEN weekly THEN 120 ELSE 25 END),
  'stones',coalesce((sc->>(per||'_stones_reward'))::int,CASE WHEN weekly THEN 10 ELSE 0 END),
  'essence',coalesce((sc->>(per||'_essence_reward'))::int,CASE WHEN weekly THEN 120 ELSE 30 END),
  'contribution',coalesce((sc->>(per||'_contribution_reward'))::int,CASE WHEN weekly THEN 150 ELSE 35 END)); END IF;
 RETURN NULL;
END $$;
CREATE OR REPLACE FUNCTION public.rpc_claim_sect_mission(
  p_claim_key TEXT,
  p_period_type TEXT,
  p_period_key TEXT,
  p_mission_id TEXT,
  p_title TEXT,
  p_effective_date DATE,
  p_qi_awarded INTEGER,
  p_stones_awarded INTEGER,
  p_essence_awarded INTEGER,
  p_contribution_awarded INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; plan1 jsonb;
  req_key text; req_digest text; replay record; answer jsonb;
  v_ledger_id BIGINT := NULL;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_iw_passives RECORD;
  v_trib_active BOOLEAN := false;
  v_final_essence INTEGER;
  v_final_contrib INTEGER;
  v_grace_max_bank INTEGER := 2;
  v_grace_awarded BOOLEAN := false;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  req_key:=nullif(current_setting('request.headers',true),'')::jsonb->>'idempotency-key';
  IF req_key IS NOT NULL THEN
    req_digest:=internal.wave3_digest(jsonb_build_array(p_claim_key,p_period_type,p_mission_id));
    SELECT * INTO replay FROM internal.check_idempotency(req_key,'/api/sect/missions/claim',req_digest);
    IF replay.found THEN RETURN jsonb_build_object('status',replay.status_code,'body',replay.body); END IF;
  END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  IF EXISTS (SELECT 1 FROM public.sect_mission_claims WHERE claim_key = p_claim_key) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_CLAIMED'));
  END IF;

  plan1:=internal.sect_claim_plan(p_claim_key,v_at);
  IF plan1 IS NULL OR p_claim_key IS DISTINCT FROM p_period_type||':'||p_period_key||':'||p_mission_id THEN RETURN internal.wave3_error(409,'MISSION_NOT_READY'); END IF;
  SELECT today INTO p_effective_date FROM internal.wave3_clock(v_at);
  p_title:=plan1->>'title'; p_qi_awarded:=(plan1->>'qi')::int; p_stones_awarded:=(plan1->>'stones')::int;
  p_essence_awarded:=(plan1->>'essence')::int; p_contribution_awarded:=(plan1->>'contribution')::int;
  IF p_contribution_awarded>0 AND internal.shop_charge('arm_sect_double_contribution',v_at,'{}') IS NOT NULL THEN p_contribution_awarded:=p_contribution_awarded*2; END IF;
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_effective_date);
  v_trib_active := (v_acct.dao_heart_tribulation_date = p_effective_date AND COALESCE(v_acct.dao_heart_tribulation_debuff, 0) > 0);
  SELECT * INTO v_iw_passives
  FROM internal.compute_inner_world_passives(
    v_acct.current_realm_rank, COALESCE(v_eff_dh.effective_score, 0), v_trib_active, COALESCE(v_iw.landmarks_json, '{}'::jsonb)
  );

  v_final_essence := ROUND(GREATEST(0, p_essence_awarded) * (1.0 + COALESCE(v_iw_passives.total_essence_bonus_pct, 0) / 100.0))::INTEGER;
  v_final_contrib := ROUND(GREATEST(0, p_contribution_awarded) * (1.0 + COALESCE(v_iw_passives.sect_contribution_bonus_pct, 0) / 100.0))::INTEGER;
  v_grace_max_bank := GREATEST(1, LEAST(5, COALESCE((v_cfg #>> '{tribulation,grace_pass_max_bank}')::INTEGER, 2)));

  IF p_qi_awarded > 0 OR p_stones_awarded > 0 OR v_final_essence>0 OR v_final_contrib>0 THEN
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, essence_delta, contribution_delta, effective_date, title, metadata_json
    )
    VALUES (
      'sect', p_claim_key, 'sect_mission', p_qi_awarded, p_stones_awarded, 0, v_final_essence, v_final_contrib, p_effective_date,
      'مهمة طائفة: ' || p_title,
      jsonb_build_object(
        'mission_id', p_mission_id, 'period_type', p_period_type, 'period_key', p_period_key,
        'essence_awarded', v_final_essence, 'contribution_awarded', v_final_contrib
      )
    )
    RETURNING id INTO v_ledger_id;
  END IF;



  -- Weekly sect missions grant +1 bonus Grace Day pass (once per ISO week, capped at grace_pass_max_bank)
  IF p_period_type = 'weekly' THEN
    PERFORM internal.ensure_weekly_grace_refill(p_period_key, v_grace_max_bank);
    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    IF v_acct.grace_pass_weekly_bonus_week IS DISTINCT FROM p_period_key
       AND COALESCE(v_acct.grace_passes_available, 0) < v_grace_max_bank THEN
      UPDATE public.account_state
      SET grace_passes_available = LEAST(v_grace_max_bank, COALESCE(grace_passes_available, 0) + 1),
          grace_pass_weekly_bonus_week = p_period_key,
          updated_at = v_at
      WHERE id = 1;
      v_grace_awarded := true;
    END IF;
  END IF;

  INSERT INTO public.sect_mission_claims (
    claim_key, period_type, period_key, mission_id, title,
    qi_awarded, stones_awarded, essence_awarded, contribution_awarded, ledger_id
  )
  VALUES (
    p_claim_key, p_period_type, p_period_key, p_mission_id, p_title,
    p_qi_awarded, p_stones_awarded, v_final_essence, v_final_contrib, v_ledger_id
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    'sect_mission_claimed',
    jsonb_build_object(
      'claim_key', p_claim_key, 'mission_id', p_mission_id, 'qi', p_qi_awarded, 'stones', p_stones_awarded,
      'essence', v_final_essence, 'contribution', v_final_contrib, 'grace_pass_awarded', v_grace_awarded
    )
  );

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  answer:=jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'claimed', true, 'claimKey', p_claim_key, 'essenceAwarded', v_final_essence,
      'contributionAwarded', v_final_contrib, 'worldEssence', v_acct.world_essence,
      'sectContribution', v_acct.sect_contribution, 'cumulativeQi', v_acct.cumulative_qi,
      'stoneBalance', v_acct.stone_balance, 'gracePassAwarded', v_grace_awarded,
      'gracePassesAvailable', v_acct.grace_passes_available
    )
  );
  IF req_key IS NOT NULL THEN PERFORM internal.store_idempotency(req_key,'/api/sect/missions/claim',req_digest,200,answer->'body'); END IF;
  RETURN answer;
END;
$$;
CREATE OR REPLACE FUNCTION public.rpc_breakthrough(
  p_expected_rank INTEGER,
  p_claim_all BOOLEAN DEFAULT false,
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; pill jsonb; bonus int;
  req_key text; req_digest text; replay record; answer jsonb;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_iw_passives RECORD;
  v_elig RECORD;
  v_trib_active BOOLEAN := false;
  v_scale NUMERIC;
  v_req_dh BOOLEAN;
  v_min_dh NUMERIC;
  v_pill_active BOOLEAN := false;
  v_gates_enabled BOOLEAN := true;
  v_effective_qi BIGINT;
  v_from_rank INTEGER;
  v_target_rank INTEGER;
  v_next_rank INTEGER;
  v_next_threshold BIGINT;
  v_eff_fledgling SMALLINT;
  v_eff_immortal SMALLINT;
  v_fledgling_cap INTEGER;
  v_immortal_cap INTEGER;
  v_blocked_reason TEXT := NULL;
  v_advanced INTEGER;
  v_base_essence INTEGER;
  v_essence_gain INTEGER;
  v_contrib_gain INTEGER;
  v_longest_sec INTEGER;
  v_prev_reached TIMESTAMPTZ;
  v_days_since INTEGER;
  v_realm RECORD;
  v_new_effects JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  req_key:=nullif(current_setting('request.headers',true),'')::jsonb->>'idempotency-key';
  IF req_key IS NOT NULL THEN
    req_digest:=internal.wave3_digest(jsonb_build_array(p_expected_rank,p_claim_all));
    SELECT * INTO replay FROM internal.check_idempotency(req_key,'/api/breakthrough',req_digest);
    IF replay.found THEN RETURN jsonb_build_object('status',replay.status_code,'body',replay.body); END IF;
  END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;

  IF v_acct.current_realm_rank <> p_expected_rank THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'RANK_CONFLICT', 'currentRank', v_acct.current_realm_rank));
  END IF;

  IF v_acct.current_realm_rank >= 39 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'MAX_REALM_REACHED'));
  END IF;

  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
  SELECT * INTO v_elig FROM internal.compute_foundation_eligibility(p_today_iso);

  v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
  v_req_dh := COALESCE((v_cfg #>> '{progression,require_dao_heart_for_breakthrough}')::BOOLEAN, false);
  v_min_dh := COALESCE((v_cfg #>> '{progression,min_breakthrough_dao_heart}')::NUMERIC, 60);
  v_gates_enabled := COALESCE((v_cfg #>> '{inner_world,foundation_gates_enabled}')::BOOLEAN, true);
  pill:=internal.shop_charge('arm_bottleneck_discount',v_at,'{"peek":true}');
  v_pill_active:=pill IS NOT NULL;
  bonus:=coalesce((pill->>'cap')::int,0);

  IF v_pill_active THEN
    v_min_dh := GREATEST(0, v_min_dh - (pill->>'heart')::int);
  END IF;

  IF v_req_dh AND COALESCE(v_eff_dh.effective_score, 0) < v_min_dh THEN
    RETURN jsonb_build_object(
      'status', 403,
      'body', jsonb_build_object('error', 'DAO_HEART_TOO_LOW', 'required', v_min_dh, 'current', COALESCE(v_eff_dh.effective_score, 0))
    );
  END IF;

  v_effective_qi := v_acct.cumulative_qi + bonus;
  v_from_rank := v_acct.current_realm_rank;
  v_target_rank := v_from_rank;
  v_eff_fledgling := v_iw.fledgling_color_level;
  v_eff_immortal := v_iw.immortal_potential_tier;

  LOOP
    EXIT WHEN v_target_rank >= 39;
    v_next_rank := v_target_rank + 1;

    SELECT ROUND(base_qi_threshold * v_scale)::BIGINT INTO v_next_threshold
    FROM public.realm_definitions
    WHERE rank = v_next_rank;

    IF v_effective_qi < v_next_threshold THEN
      EXIT;
    END IF;

    -- In-loop Rank 23 Fledgling & Rank 33 Immortal Foundation Gates (computed atomically inside advisory lock)
    IF v_gates_enabled THEN
      IF v_next_rank = 23 THEN
        v_eff_fledgling := v_elig.eligible_fledgling;
      ELSIF v_next_rank BETWEEN 26 AND 32 THEN
        v_fledgling_cap := CASE v_eff_fledgling
          WHEN 1 THEN 25 WHEN 2 THEN 26 WHEN 3 THEN 27 WHEN 4 THEN 28
          WHEN 5 THEN 29 WHEN 6 THEN 30 WHEN 7 THEN 31 ELSE 39
        END;
        IF v_next_rank > v_fledgling_cap THEN
          v_blocked_reason := 'fledgling';
          EXIT;
        END IF;
      ELSIF v_next_rank = 33 THEN
        IF COALESCE(v_eff_fledgling, 8) < 8 THEN
          v_blocked_reason := 'fledgling_blood_red_required';
          EXIT;
        END IF;
        v_eff_immortal := v_elig.eligible_immortal;
      ELSIF v_next_rank BETWEEN 34 AND 39 THEN
        v_immortal_cap := CASE v_eff_immortal
          WHEN 1 THEN 33 WHEN 2 THEN 33 WHEN 3 THEN 33 WHEN 4 THEN 34
          WHEN 5 THEN 35 WHEN 6 THEN 36 WHEN 7 THEN 37 WHEN 8 THEN 38 ELSE 39
        END;
        IF v_next_rank > v_immortal_cap THEN
          v_blocked_reason := 'immortal';
          EXIT;
        END IF;
      END IF;
    END IF;

    v_target_rank := v_next_rank;
    EXIT WHEN NOT p_claim_all;
  END LOOP;

  IF v_target_rank = v_from_rank THEN
    IF v_blocked_reason IS NOT NULL THEN
      RETURN jsonb_build_object(
        'status', 403,
        'body', jsonb_build_object(
          'error', 'HORIZON_LOCKED',
          'reason', v_blocked_reason,
          'fledglingColorLevel', v_eff_fledgling,
          'immortalPotentialTier', v_eff_immortal
        )
      );
    END IF;
    RETURN jsonb_build_object(
      'status', 400,
      'body', jsonb_build_object('error', 'INSUFFICIENT_QI', 'requiredQi', v_next_threshold, 'cumulativeQi', v_effective_qi)
    );
  END IF;

  v_trib_active := (v_acct.dao_heart_tribulation_date = p_today_iso AND COALESCE(v_acct.dao_heart_tribulation_debuff, 0) > 0);
  SELECT * INTO v_iw_passives
  FROM internal.compute_inner_world_passives(
    v_target_rank,
    COALESCE(v_eff_dh.effective_score, 0),
    v_trib_active,
    COALESCE(v_iw.landmarks_json, '{}'::jsonb)
  );

  v_advanced := v_target_rank - v_from_rank;
  v_base_essence := v_advanced * 50;
  v_essence_gain := ROUND(v_base_essence * (1.0 + COALESCE(v_iw_passives.total_essence_bonus_pct, 0) / 100.0))::INTEGER;
  v_contrib_gain := v_advanced * 40;

  IF v_pill_active THEN PERFORM internal.shop_charge('arm_bottleneck_discount',v_at,pill); END IF;
  INSERT INTO public.ledger_entries(source,kind,effective_date,title,qi_delta,essence_delta,contribution_delta,created_at)
  VALUES('shop','breakthrough_bonus',p_today_iso,'مكافأة الاختراق',bonus,v_essence_gain,v_contrib_gain,v_at);
  UPDATE public.account_state SET current_realm_rank=v_target_rank,updated_at=v_at
  WHERE id = 1;

  IF (v_from_rank < 23 AND v_target_rank >= 23) OR (v_from_rank < 33 AND v_target_rank >= 33) THEN
    UPDATE public.inner_world_state
    SET fledgling_color_level = CASE WHEN v_from_rank < 23 AND v_target_rank >= 23 THEN v_eff_fledgling ELSE fledgling_color_level END,
        immortal_potential_tier = CASE WHEN v_from_rank < 33 AND v_target_rank >= 33 THEN v_eff_immortal ELSE immortal_potential_tier END,
        updated_at = v_at
    WHERE id = 1;
  END IF;

  SELECT COALESCE(MAX(active_seconds), 0) INTO v_longest_sec
  FROM public.seclusion_blocks
  WHERE is_active = true;

  SELECT MAX(reached_at) INTO v_prev_reached FROM public.breakthrough_chronicle;
  IF v_prev_reached IS NOT NULL THEN
    v_days_since := GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (v_at - v_prev_reached)) / 86400.0)::INTEGER);
  ELSE
    v_days_since := NULL;
  END IF;

  SELECT * INTO v_realm FROM public.realm_definitions WHERE rank = v_target_rank;

  INSERT INTO public.breakthrough_chronicle (
    from_rank, to_rank, realm_name_ar, realm_name_en, tier,
    cumulative_qi_at, dao_heart_at, longest_block_sec_at, days_since_prev, metadata_json, reached_at
  )
  VALUES (
    v_from_rank, v_target_rank, v_realm.name_ar, v_realm.name_en, v_realm.tier,
    v_effective_qi, COALESCE(v_eff_dh.effective_score, 0), v_longest_sec, v_days_since,
    jsonb_build_object(
      'fledgling_color_level', CASE WHEN v_from_rank < 23 AND v_target_rank >= 23 THEN v_eff_fledgling ELSE NULL END,
      'immortal_potential_tier', CASE WHEN v_from_rank < 33 AND v_target_rank >= 33 THEN v_eff_immortal ELSE NULL END,
      'blocked_reason', v_blocked_reason
    ),
    v_at
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES (
    'breakthrough',
    jsonb_build_object(
      'from_rank', v_from_rank,
      'to_rank', v_target_rank,
      'cumulative_qi', v_effective_qi,
      'essence_gained', v_essence_gain,
      'contribution_gained', v_contrib_gain,
      'bottleneck_pill_used', v_pill_active,
      'fledgling_color_level', v_eff_fledgling,
      'immortal_potential_tier', v_eff_immortal,
      'blocked_reason', v_blocked_reason
    )
  );

  answer:=jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'fromRank', v_from_rank,
      'toRank', v_target_rank,
      'advancedCount', v_advanced,
      'essenceGained', v_essence_gain,
      'contributionGained', v_contrib_gain,
      'bonusQi',bonus,'bottleneckPillUsed', v_pill_active,
      'fledglingColorLevel', v_eff_fledgling,
      'immortalPotentialTier', v_eff_immortal,
      'blockedReason', v_blocked_reason
    )
  );
  IF req_key IS NOT NULL THEN PERFORM internal.store_idempotency(req_key,'/api/breakthrough',req_digest,200,answer->'body'); END IF;
  RETURN answer;
END;
$$;
CREATE OR REPLACE FUNCTION public.rpc_upgrade_inner_world_landmark(
  p_landmark_id TEXT,
  p_today_iso DATE,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; discount jsonb;
  v_idem RECORD;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_unlock_rank INTEGER;
  v_costs INTEGER[];
  v_cur_lv INTEGER;
  v_next_lv INTEGER;
  v_cost INTEGER;
  v_new_landmarks JSONB;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  -- Server-authoritative 6-landmark unlock & cost schedule (matches src/domain/inner-world.ts)
  CASE p_landmark_id
    WHEN 'sanctuary_gardens'      THEN v_unlock_rank := 7;  v_costs := ARRAY[40, 85, 140, 220, 340];
    WHEN 'spirit_vein_nexus'      THEN v_unlock_rank := 1;  v_costs := ARRAY[45, 90, 150, 240, 360];
    WHEN 'astral_law_observatory' THEN v_unlock_rank := 1;  v_costs := ARRAY[55, 110, 180, 280, 420];
    WHEN 'soul_anchor_pavilion'   THEN v_unlock_rank := 1;  v_costs := ARRAY[50, 100, 165, 250, 380];
    WHEN 'cellular_star_net'      THEN v_unlock_rank := 13; v_costs := ARRAY[75, 140, 230, 350, 500];
    WHEN 'law_equilibrium_dome'   THEN v_unlock_rank := 9;  v_costs := ARRAY[65, 130, 210, 320, 460];
    ELSE
      RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Unknown landmark id'));
  END CASE;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  IF v_acct.current_realm_rank < v_unlock_rank THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'RANK_LOCKED', 'requiredRank', v_unlock_rank, 'currentRank', v_acct.current_realm_rank));
  END IF;

  v_cur_lv := LEAST(5, GREATEST(0, COALESCE((v_iw.landmarks_json ->> p_landmark_id)::INTEGER, 0)));
  IF v_cur_lv >= 5 THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'LIMIT_REACHED', 'currentLevel', v_cur_lv));
  END IF;

  v_next_lv := v_cur_lv + 1;
  v_cost := v_costs[v_next_lv];

  discount:=internal.shop_charge('arm_landmark_discount',v_at,'{"peek":true}');
  IF discount IS NOT NULL THEN v_cost:=greatest(1,ceil(v_cost*(10000-(discount->>'bp')::int)/10000.0)); END IF;
  IF v_acct.world_essence < v_cost THEN
    RETURN jsonb_build_object('status', 402, 'body', jsonb_build_object('error', 'INSUFFICIENT_ESSENCE', 'required', v_cost, 'worldEssence', v_acct.world_essence));
  END IF;

  v_new_landmarks := COALESCE(v_iw.landmarks_json, '{}'::jsonb) || jsonb_build_object(p_landmark_id, v_next_lv);

  IF discount IS NOT NULL THEN PERFORM internal.shop_charge('arm_landmark_discount',v_at,discount); END IF;
  INSERT INTO public.ledger_entries(source,kind,effective_date,title,essence_delta,created_at)
  VALUES('shop','world_action',p_today_iso,'تطوير العالم الداخلي',-v_cost,v_at);

  UPDATE public.inner_world_state
  SET landmarks_json = v_new_landmarks,
      updated_at = v_at
  WHERE id = 1;

  -- Recompute effective Dao Heart bonus cleanly via compute_effective_dao_heart (preserves active debuff/incense!)
  IF p_landmark_id = 'law_equilibrium_dome' THEN
    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
    UPDATE public.account_state
    SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, 0),
        updated_at = v_at
    WHERE id = 1;
  END IF;

  INSERT INTO public.inner_world_upgrades (action_kind, target_key, from_level, to_level, essence_cost, metadata_json)
  VALUES ('upgrade_landmark', p_landmark_id, v_cur_lv, v_next_lv, v_cost, jsonb_build_object('rank', v_acct.current_realm_rank));

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('inner_world_landmark_upgraded', jsonb_build_object('landmark_id', p_landmark_id, 'from_level', v_cur_lv, 'to_level', v_next_lv, 'essence_cost', v_cost));

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  v_body := jsonb_build_object(
    'upgraded', true,
    'landmarkId', p_landmark_id,
    'fromLevel', v_cur_lv,
    'toLevel', v_next_lv,
    'essenceCost', v_cost,
    'worldEssence', v_acct.world_essence,
    'landmarks', v_new_landmarks
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;
CREATE OR REPLACE FUNCTION public.rpc_refine_foundation(
  p_gate TEXT,
  p_target_level SMALLINT,
  p_today_iso DATE,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; discount jsonb;
  v_idem RECORD;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_elig RECORD;
  v_eligible_max SMALLINT;
  v_max_bound SMALLINT;
  v_req_rank INTEGER;
  v_cur_level SMALLINT;
  v_unit_cost INTEGER;
  v_cost INTEGER;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_elig FROM internal.compute_foundation_eligibility(COALESCE(p_today_iso, CURRENT_DATE));

  IF p_gate = 'fledgling' THEN
    v_max_bound := 8;
    v_req_rank := 23;
    v_cur_level := v_iw.fledgling_color_level;
    v_eligible_max := v_elig.eligible_fledgling;
    v_unit_cost := GREATEST(1, COALESCE((v_cfg #>> '{inner_world,refine_cost_per_delta_fledgling}')::INTEGER, 150));
  ELSIF p_gate = 'immortal' THEN
    v_max_bound := 9;
    v_req_rank := 33;
    v_cur_level := v_iw.immortal_potential_tier;
    v_eligible_max := v_elig.eligible_immortal;
    v_unit_cost := GREATEST(1, COALESCE((v_cfg #>> '{inner_world,refine_cost_per_delta_immortal}')::INTEGER, 250));
  ELSE
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Invalid foundation gate'));
  END IF;

  IF v_acct.current_realm_rank < v_req_rank THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'RANK_LOCKED', 'requiredRank', v_req_rank, 'currentRank', v_acct.current_realm_rank));
  END IF;

  -- Three-valued SQL NULL guard: legacy/restored NULL means fully unlocked!
  IF v_cur_level IS NULL THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_UNLOCKED'));
  END IF;

  IF p_target_level IS NULL OR p_target_level < 1 OR p_target_level > v_max_bound THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Invalid target level'));
  END IF;

  IF p_target_level <= v_cur_level THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_UNLOCKED', 'currentLevel', v_cur_level));
  END IF;

  IF p_target_level > v_eligible_max THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'HORIZON_LOCKED', 'eligibleMax', v_eligible_max, 'requested', p_target_level));
  END IF;

  v_cost := (p_target_level - v_cur_level) * v_unit_cost;
  discount:=internal.shop_charge('arm_foundation_discount',v_at,'{"peek":true}');
  IF discount IS NOT NULL THEN v_cost:=greatest(1,ceil(v_cost*(10000-(discount->>'bp')::int)/10000.0)); END IF;
  IF v_acct.world_essence < v_cost THEN
    RETURN jsonb_build_object('status', 402, 'body', jsonb_build_object('error', 'INSUFFICIENT_ESSENCE', 'required', v_cost, 'worldEssence', v_acct.world_essence));
  END IF;

  IF discount IS NOT NULL THEN PERFORM internal.shop_charge('arm_foundation_discount',v_at,discount); END IF;
  INSERT INTO public.ledger_entries(source,kind,effective_date,title,essence_delta,created_at)
  VALUES('shop','world_action',p_today_iso,'تطوير العالم الداخلي',-v_cost,v_at);

  IF p_gate = 'fledgling' THEN
    UPDATE public.inner_world_state
    SET fledgling_color_level = p_target_level,
        updated_at = v_at
    WHERE id = 1;
  ELSE
    UPDATE public.inner_world_state
    SET immortal_potential_tier = p_target_level,
        updated_at = v_at
    WHERE id = 1;
  END IF;

  INSERT INTO public.inner_world_upgrades (action_kind, target_key, from_level, to_level, essence_cost, metadata_json)
  VALUES (
    CASE WHEN p_gate = 'fledgling' THEN 'refine_fledgling' ELSE 'refine_immortal' END,
    p_gate,
    v_cur_level,
    p_target_level,
    v_cost,
    jsonb_build_object('eligible_max', v_eligible_max)
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('foundation_refined', jsonb_build_object('gate', p_gate, 'from_level', v_cur_level, 'to_level', p_target_level, 'essence_cost', v_cost));

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  v_body := jsonb_build_object(
    'refined', true,
    'gate', p_gate,
    'fromLevel', v_cur_level,
    'toLevel', p_target_level,
    'essenceCost', v_cost,
    'worldEssence', v_acct.world_essence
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
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; waiver boolean:=false;
  v_idem RECORD;
  v_acct RECORD;
  v_cfg JSONB;
  v_grandfathered INTEGER;
  v_cost BIGINT;
  v_debt_enabled BOOLEAN;
  v_debt_max_total BIGINT;
  v_debt_daily_limit BIGINT;
  v_debt_surcharge_pct NUMERIC;
  v_debt_cost BIGINT;
  v_borrowed_today BIGINT := 0;
  v_newly_borrowed BIGINT := 0;
  v_payment TEXT;
  v_charged BIGINT;
  v_ledger_id BIGINT;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  v_grandfathered := COALESCE((v_cfg #>> '{novel_gate,grandfathered_until_chapter}')::INTEGER, 0);
  v_cost := COALESCE((v_cfg #>> '{novel_gate,single_chapter_cost}')::BIGINT, 18);
  v_debt_enabled := COALESCE((v_cfg #>> '{novel_gate,debt_enabled}')::BOOLEAN, true);
  v_debt_max_total := GREATEST(0, COALESCE((v_cfg #>> '{novel_gate,debt_max_total}')::BIGINT, 240));
  v_debt_daily_limit := GREATEST(0, COALESCE((v_cfg #>> '{novel_gate,debt_daily_limit}')::BIGINT, 80));
  v_debt_surcharge_pct := GREATEST(0, LEAST(100, COALESCE((v_cfg #>> '{novel_gate,debt_surcharge_pct}')::NUMERIC, 20)));
  waiver:=v_debt_surcharge_pct>0 AND internal.shop_charge('arm_debt_surcharge_waiver',v_at,'{"peek":true}') IS NOT NULL;
  IF waiver THEN v_debt_surcharge_pct:=0; END IF;
  v_debt_cost := CEIL(v_cost * (1.0 + v_debt_surcharge_pct / 100.0))::BIGINT;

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

  -- Priority 1: Always allow spending an earned chapter credit/ticket (even while in debt, e.g., Debt Warmup Ticket!)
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

  -- Priority 2: Normal cash purchase when stone balance covers single chapter cost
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

  -- Priority 3: Controlled Emergency Borrowing (single chapters only, with surcharge + total/daily caps)
  ELSIF v_debt_enabled AND v_debt_max_total > 0 AND v_debt_daily_limit > 0 THEN
    SELECT COALESCE(SUM(
      COALESCE(NULLIF(metadata_json ->> 'borrowed_amount', '')::BIGINT, ABS(stone_delta))
    ), 0)
    INTO v_borrowed_today
    FROM public.ledger_entries
    WHERE source = 'novel_gate'
      AND kind = 'unlock_chapter'
      AND effective_date = p_effective_date
      AND (metadata_json ->> 'payment_method') = 'debt';

    v_newly_borrowed := GREATEST(0, LEAST(v_debt_cost, v_debt_cost - GREATEST(v_acct.stone_balance, 0)));

    IF (v_acct.stone_balance - v_debt_cost) < -v_debt_max_total THEN
      RETURN jsonb_build_object(
        'status', 402,
        'body', jsonb_build_object(
          'error', 'DEBT_LIMIT_REACHED',
          'stoneBalance', v_acct.stone_balance,
          'creditBalance', v_acct.credit_balance,
          'requiredStones', v_debt_cost,
          'debtCost', v_debt_cost,
          'maxDebt', v_debt_max_total,
          'dailyBorrowed', v_borrowed_today,
          'dailyLimit', v_debt_daily_limit
        )
      );
    END IF;

    IF (v_borrowed_today + v_newly_borrowed) > v_debt_daily_limit THEN
      RETURN jsonb_build_object(
        'status', 402,
        'body', jsonb_build_object(
          'error', 'DEBT_DAILY_LIMIT_REACHED',
          'stoneBalance', v_acct.stone_balance,
          'creditBalance', v_acct.credit_balance,
          'requiredStones', v_debt_cost,
          'debtCost', v_debt_cost,
          'maxDebt', v_debt_max_total,
          'dailyBorrowed', v_borrowed_today,
          'dailyLimit', v_debt_daily_limit
        )
      );
    END IF;

    v_payment := 'debt';
    IF waiver THEN PERFORM internal.shop_charge('arm_debt_surcharge_waiver',v_at,'{}'); END IF;
    v_charged := v_debt_cost;
    INSERT INTO public.ledger_entries (
      source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
    )
    VALUES (
      'novel_gate',
      p_novel_slug || ':' || p_chapter_id::TEXT,
      'unlock_chapter',
      0,
      -v_debt_cost,
      0,
      p_effective_date,
      'فتح الفصل ' || p_chapter_id::TEXT || ' (استدانة طارئة)',
      jsonb_build_object(
        'novel_slug', p_novel_slug,
        'chapter_id', p_chapter_id,
        'payment_method', 'debt',
        'cost_stones', v_debt_cost,
        'base_cost', v_cost,
        'surcharge_pct', v_debt_surcharge_pct,
        'borrowed_amount', v_newly_borrowed
      )
    )
    RETURNING id INTO v_ledger_id;

  -- Priority 4: Borrowing disabled -> preserve legacy error semantics
  ELSIF v_acct.stone_balance < 0 THEN
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'RECONCILIATION_DEBT', 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  ELSE
    RETURN jsonb_build_object(
      'status', 402,
      'body', jsonb_build_object('error', 'INSUFFICIENT_FUNDS', 'requiredStones', v_cost, 'stoneBalance', v_acct.stone_balance, 'creditBalance', v_acct.credit_balance)
    );
  END IF;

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
CREATE OR REPLACE FUNCTION public.rpc_set_dao_title(
  p_title TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; 
  v_acct public.account_state%ROWTYPE;
  v_clean TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  IF NOT EXISTS(SELECT FROM internal.shop_unlocks WHERE kind='title' AND code='dao_title_seal') THEN
    RETURN jsonb_build_object('status', 403, 'body', jsonb_build_object('error', 'TITLE_LOCKED'));
  END IF;

  v_clean := NULLIF(BTRIM(COALESCE(p_title, '')), '');

  UPDATE public.account_state
  SET active_effects_json = COALESCE(active_effects_json, '{}'::jsonb) || jsonb_build_object('equipped_dao_title', v_clean),
      updated_at = v_at
  WHERE id = 1;

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('equippedDaoTitle', v_clean));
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
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; 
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
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  IF coalesce(p_immediate_config#>'{pavilion,items}','{}') IS DISTINCT FROM
   (SELECT coalesce(config_json#>'{pavilion,items}','{}') FROM public.settings_versions ORDER BY version_num DESC LIMIT 1)
   OR EXISTS(SELECT FROM jsonb_array_elements(p_queued_changes) WHERE value->>'setting_key' LIKE 'pavilion.items.%')
   OR EXISTS(SELECT FROM unnest(p_cancelled_keys) k WHERE k LIKE 'pavilion.items.%')
   THEN RETURN internal.wave3_error(400,'USE_SHOP_CATALOG'); END IF;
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
  v_effective_at := v_at + interval '24 hours';
  FOR v_q IN SELECT value FROM jsonb_array_elements(COALESCE(p_queued_changes, '[]'::jsonb))
  LOOP
    v_key := v_q ->> 'setting_key';
    SELECT EXISTS(SELECT 1 FROM public.pending_settings_changes WHERE setting_key = v_key) INTO v_existed;

    INSERT INTO public.pending_settings_changes (setting_key, proposed_value, previous_value, reason, queued_at, effective_at)
    VALUES (v_key, v_q -> 'proposed_value', v_q -> 'previous_value', COALESCE(v_q ->> 'reason', 'economy_loosening'), v_at, v_effective_at)
    ON CONFLICT (setting_key) DO UPDATE
    SET proposed_value = EXCLUDED.proposed_value,
        previous_value = EXCLUDED.previous_value,
        reason = EXCLUDED.reason,
        queued_at = v_at,
        effective_at = v_effective_at WHERE public.pending_settings_changes.setting_key=v_key;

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
    GREATEST(v_at, v_latest.effective_from + interval '1 millisecond'),
    p_immediate_config,
    COALESCE(p_change_summary, CASE WHEN p_is_settings_import THEN 'settings_imported' ELSE 'settings_saved' END)
  );

  UPDATE public.account_state
  SET settings_version = v_new_version,
      gate_initialized = CASE WHEN p_finalize_gate THEN true ELSE gate_initialized END,
      updated_at = v_at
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
CREATE OR REPLACE FUNCTION public.rpc_record_tribulation(
  p_eval_date DATE,
  p_today_iso DATE,
  p_status TEXT,
  p_required_minutes INTEGER,
  p_actual_minutes INTEGER,
  p_shortfall_ratio NUMERIC,
  p_requested_qi_penalty INTEGER,
  p_requested_stone_penalty INTEGER,
  p_dao_heart_debuff NUMERIC,
  p_use_ward BOOLEAN DEFAULT false
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; c record; ward jsonb; ratio numeric;
  v_existing RECORD;
  v_acct public.account_state%ROWTYPE;
  v_iw public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_iw_passives RECORD;
  v_relief_mult NUMERIC := 1.0;
  v_scale NUMERIC;
  v_realm_floor_qi BIGINT;
  v_final_status TEXT := p_status;
  v_ward_applied BOOLEAN := false;
  v_relieved_stone INTEGER := 0;
  v_relieved_qi INTEGER := 0;
  v_qi_pen INTEGER := 0;
  v_stone_pen INTEGER := 0;
  v_dh_debuff NUMERIC(5, 2) := 0;
  v_ledger_id BIGINT := NULL;
  v_eff_dh RECORD;
  v_new_effects JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO v_existing FROM public.tribulation_evaluations WHERE eval_date = p_eval_date;
  IF FOUND THEN
    RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('alreadyEvaluated', true, 'evaluation', to_jsonb(v_existing)));
  END IF;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;

  SELECT * INTO c FROM internal.wave3_clock(v_at);
  IF p_today_iso IS DISTINCT FROM c.today OR p_eval_date IS DISTINCT FROM c.today-1
    OR v_acct.tribulation_baseline_date IS NULL OR p_eval_date<v_acct.tribulation_baseline_date
    OR v_acct.toggl_cache_synced_at IS NULL OR v_acct.toggl_cache_synced_at<c.today::timestamp AT TIME ZONE c.zone
    OR (v_acct.toggl_active_entry_json->>'start_at')::timestamptz<c.today::timestamp AT TIME ZONE c.zone
    OR EXISTS(SELECT FROM public.toggl_quarantine WHERE status='pending' AND (start_at AT TIME ZONE c.zone)::date=p_eval_date)
   THEN RETURN internal.wave3_error(409,'EVALUATION_DEFERRED'); END IF;
  p_required_minutes:=coalesce((v_cfg#>>'{tribulation,daily_min_minutes}')::int,120);
  SELECT floor(coalesce(sum(active_seconds),0)/60.0) INTO p_actual_minutes FROM public.seclusion_blocks WHERE is_active AND effective_date=p_eval_date;
  v_final_status:=CASE WHEN NOT coalesce((v_cfg#>>'{tribulation,enabled}')::boolean,true) THEN 'exempt_disabled'
   WHEN coalesce(v_cfg#>'{tribulation,rest_days}','[5]') @> jsonb_build_array(extract(dow FROM p_eval_date)) THEN 'exempt_rest_day'
   ELSE 'penalized' END;
  IF v_final_status = 'penalized' AND EXISTS (
    SELECT 1 FROM public.grace_day_activations WHERE eval_date = p_eval_date
  ) THEN
    v_final_status := 'exempt_grace_day';
  END IF;

  IF v_final_status = 'penalized' AND EXISTS (
    SELECT 1 FROM internal.shop_effects WHERE kind='grant_tribulation_leave' AND local_day = p_eval_date
  ) THEN
    v_final_status := 'exempt_talisman';
  END IF;

  IF v_final_status='penalized' AND p_actual_minutes>=p_required_minutes THEN v_final_status:='passed'; END IF;
  IF v_final_status = 'penalized' THEN
    SELECT * INTO v_iw_passives
    FROM internal.compute_inner_world_passives(
      v_acct.current_realm_rank, COALESCE(v_acct.dao_heart_score, 0), false, COALESCE(v_iw.landmarks_json, '{}'::jsonb)
    );
    v_relief_mult := 1.0 - (LEAST(15.0, GREATEST(0.0, COALESCE(v_iw_passives.tribulation_relief_pct, 0))) / 100.0);

    v_scale := COALESCE((v_cfg #>> '{progression,realm_pacing_scale}')::NUMERIC, 1.0);
    SELECT ROUND(base_qi_threshold * v_scale)::BIGINT INTO v_realm_floor_qi FROM public.realm_definitions WHERE rank = v_acct.current_realm_rank;
    ward:=internal.shop_charge('arm_tribulation_ward',v_at,'{"peek":true}');
    v_ward_applied:=ward IS NOT NULL;
    p_shortfall_ratio:=1-p_actual_minutes::numeric/p_required_minutes;
    ratio:=p_shortfall_ratio*(1-coalesce((ward->>'bp')::numeric,0)/10000);
    p_requested_qi_penalty:=round(coalesce((v_cfg#>>'{tribulation,max_qi_penalty}')::int,300)*ratio);
    p_requested_stone_penalty:=round(coalesce((v_cfg#>>'{tribulation,max_stone_penalty}')::int,50)*ratio);
    p_dao_heart_debuff:=round(coalesce((v_cfg#>>'{tribulation,max_dao_heart_debuff}')::int,15)*ratio,2);

    v_relieved_stone := ROUND(GREATEST(0, p_requested_stone_penalty) * v_relief_mult)::INTEGER;
    v_relieved_qi := ROUND(GREATEST(0, p_requested_qi_penalty) * v_relief_mult)::INTEGER;

    v_stone_pen := LEAST(GREATEST(0::BIGINT, v_acct.stone_balance), v_relieved_stone::BIGINT)::INTEGER;
    v_qi_pen := LEAST(GREATEST(0::BIGINT, v_acct.cumulative_qi - COALESCE(v_realm_floor_qi, 0)), v_relieved_qi::BIGINT)::INTEGER;
    v_dh_debuff := LEAST(30, GREATEST(0, ROUND(COALESCE(p_dao_heart_debuff, 0) * v_relief_mult, 2)));

    IF v_qi_pen > 0 OR v_stone_pen > 0 THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, title, metadata_json
      )
      VALUES (
        'tribulation', 'tribulation:' || p_eval_date::TEXT, 'tribulation_penalty',
        -v_qi_pen, -v_stone_pen, 0, p_today_iso, 'محنة التقصير عن ورد يوم ' || p_eval_date::TEXT,
        jsonb_build_object(
          'eval_date', p_eval_date, 'required_minutes', p_required_minutes, 'actual_minutes', p_actual_minutes,
          'shortfall_ratio', p_shortfall_ratio, 'ward_applied', v_ward_applied,
          'inner_world_relief_pct', COALESCE(v_iw_passives.tribulation_relief_pct, 0), 'dao_heart_debuff', v_dh_debuff
        )
      )
      RETURNING id INTO v_ledger_id;
    END IF;

    IF v_ward_applied AND (v_stone_pen>0 OR v_qi_pen>0 OR v_dh_debuff>0) THEN PERFORM internal.shop_charge('arm_tribulation_ward',v_at,ward); END IF;
    UPDATE public.account_state
    SET dao_heart_tribulation_debuff = v_dh_debuff,
        dao_heart_tribulation_date = CASE WHEN v_dh_debuff > 0 THEN p_today_iso ELSE dao_heart_tribulation_date END,
        updated_at = v_at
    WHERE id = 1;

    SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
    SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
    UPDATE public.account_state SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, 0), updated_at = v_at WHERE id = 1;
  END IF;

  INSERT INTO public.tribulation_evaluations (
    eval_date, status, required_minutes, actual_minutes, shortfall_ratio,
    ward_applied, qi_penalty, stone_penalty, dao_heart_debuff, ledger_id
  )
  VALUES (
    p_eval_date, v_final_status, p_required_minutes, p_actual_minutes,
    CASE WHEN v_final_status = 'penalized' THEN p_shortfall_ratio ELSE 0 END,
    v_ward_applied, v_qi_pen, v_stone_pen, v_dh_debuff, v_ledger_id
  );

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('tribulation_evaluated', jsonb_build_object('eval_date', p_eval_date, 'status', v_final_status, 'qi_penalty', v_qi_pen, 'stone_penalty', v_stone_pen, 'dao_heart_debuff', v_dh_debuff, 'ward_applied', v_ward_applied));

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'alreadyEvaluated', false, 'evalDate', p_eval_date, 'status', v_final_status,
      'qiPenalty', v_qi_pen, 'stonePenalty', v_stone_pen, 'daoHeartDebuff', v_dh_debuff, 'wardApplied', v_ward_applied
    )
  );
END;
$$;
CREATE OR REPLACE FUNCTION public.rpc_activate_grace_day(
  p_effective_date DATE,
  p_week_key TEXT,
  p_idem_key TEXT,
  p_route TEXT,
  p_params_hash TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; 
  v_idem RECORD;
  v_cfg JSONB;
  v_max_bank INTEGER := 2;
  v_available INTEGER := 0;
  v_dow INTEGER;
  v_is_rest_day BOOLEAN := false;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  SELECT * INTO v_idem FROM internal.check_idempotency(p_idem_key, p_route, p_params_hash);
  IF v_idem.found THEN
    RETURN jsonb_build_object('status', v_idem.status_code, 'body', v_idem.body);
  END IF;

  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  v_max_bank := GREATEST(1, LEAST(5, COALESCE((v_cfg #>> '{tribulation,grace_pass_max_bank}')::INTEGER, 2)));
  IF EXISTS(SELECT FROM internal.shop_effects WHERE kind='grant_tribulation_leave' AND local_day=p_effective_date)
   THEN RETURN internal.wave3_error(409,'EXEMPT_DAY'); END IF;
  v_available := internal.ensure_weekly_grace_refill(p_week_key, v_max_bank);

  IF EXISTS (SELECT 1 FROM public.grace_day_activations WHERE eval_date = p_effective_date) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'ALREADY_ACTIVE_TODAY'));
  END IF;

  -- Guardrail: Never waste a Grace Pass on an already-configured rest day (e.g., Friday)
  -- JS getIsoDayOfWeek uses 0=Sun..6=Sat; Postgres EXTRACT(DOW) also returns 0=Sun..6=Sat!
  v_dow := EXTRACT(DOW FROM p_effective_date)::INTEGER;
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(COALESCE(v_cfg #> '{tribulation,rest_days}', '[5]'::jsonb)) elem
    WHERE elem::INTEGER = v_dow
  ) INTO v_is_rest_day;

  IF v_is_rest_day THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'ALREADY_REST_DAY', 'detail', 'اليوم مُدرج بالفعل كـ يوم راحة أسبوعي معفي من المحنة'));
  END IF;

  IF v_available < 1 THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'LIMIT_REACHED', 'gracePassesAvailable', 0));
  END IF;

  UPDATE public.account_state
  SET grace_passes_available = grace_passes_available - 1,
      updated_at = v_at
  WHERE id = 1;

  INSERT INTO public.grace_day_activations (eval_date, week_key)
  VALUES (p_effective_date, p_week_key);

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('grace_day_activated', jsonb_build_object('eval_date', p_effective_date, 'week_key', p_week_key, 'remaining', v_available - 1));

  v_body := jsonb_build_object(
    'activated', true,
    'evalDate', p_effective_date,
    'gracePassesAvailable', v_available - 1
  );

  PERFORM internal.store_idempotency(p_idem_key, p_route, p_params_hash, 200, v_body);
  RETURN jsonb_build_object('status', 200, 'body', v_body);
END;
$$;
CREATE OR REPLACE FUNCTION public.rpc_replace_realms(p_realms_json JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; scale numeric;
  v_count INTEGER;
  v_rec RECORD;
  v_prev_threshold BIGINT := -1;
  v_expected_rank INTEGER := 1;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  IF p_realms_json IS NULL OR jsonb_typeof(p_realms_json) <> 'array' THEN
    RETURN jsonb_build_object('status', 400, 'body', jsonb_build_object('error', 'VALIDATION_ERROR', 'detail', 'Expected array of 39 realms'));
  END IF;

  SELECT coalesce((config_json#>>'{progression,realm_pacing_scale}')::numeric,1) INTO scale FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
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
       OR round(v_rec.base_qi_threshold*scale) <= round(v_prev_threshold*scale) THEN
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
        breakthrough_sign = EXCLUDED.breakthrough_sign WHERE public.realm_definitions.rank=excluded.rank;
  END LOOP;

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('realms_updated', jsonb_build_object('count', 39));

  RETURN jsonb_build_object('status', 200, 'body', jsonb_build_object('ok', true, 'count', 39));
END;
$$;
CREATE OR REPLACE FUNCTION public.rpc_apply_mohasba_sync(
  p_lock_owner_id TEXT,
  p_dao_heart_score NUMERIC,
  p_dao_heart_bonus_pct NUMERIC,
  p_catalog_periods JSONB,
  p_catalog_actions JSONB,
  p_catalog_settings JSONB,
  p_state_ops JSONB,
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; x text; done_at timestamptz; ok boolean; applied internal.shop_qadaa; effect internal.shop_effects; target int; diff int;
  v_op JSONB;
  v_total_qi BIGINT := 0;
  v_total_stones BIGINT := 0;
  v_d_qi BIGINT;
  v_d_stones BIGINT;
  v_acct public.account_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  IF NOT EXISTS (
    SELECT 1 FROM public.sync_locks
    WHERE lock_key = 'sync:mohasba'
      AND owner_id = p_lock_owner_id
      AND expires_at > v_at
  ) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'SYNC_IN_PROGRESS'));
  END IF;

  UPDATE public.account_state
  SET dao_heart_score = p_dao_heart_score,
      dao_heart_computed_at = v_at,
      updated_at = v_at
  WHERE id = 1;

  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);

  UPDATE public.account_state
  SET dao_heart_bonus_pct = COALESCE(v_eff_dh.effective_bonus_pct, p_dao_heart_bonus_pct, 0),
      updated_at = v_at
  WHERE id = 1;

  INSERT INTO public.mohasba_catalog_cache (id, periods_json, actions_json, mohasba_settings_json, fetched_at)
  VALUES (1, p_catalog_periods, p_catalog_actions, p_catalog_settings, v_at)
  ON CONFLICT (id) DO UPDATE
  SET periods_json = EXCLUDED.periods_json,
      actions_json = EXCLUDED.actions_json,
      mohasba_settings_json = EXCLUDED.mohasba_settings_json,
      fetched_at = v_at WHERE public.mohasba_catalog_cache.id=1;

  FOR v_op IN SELECT value FROM jsonb_array_elements(COALESCE(p_state_ops, '[]'::jsonb)) ORDER BY (value->>'completed_at')::timestamptz,value->>'external_key'
  LOOP
    v_d_qi := COALESCE((v_op ->> 'qi_delta')::BIGINT, 0);
    v_d_stones := COALESCE((v_op ->> 'stone_delta')::BIGINT, 0);

    x:=v_op->>'external_key'; done_at:=(v_op->>'completed_at')::timestamptz;
    ok:=coalesce((v_op->>'was_qadaa')::boolean,false) AND v_op->>'status'='credited' AND (v_op->>'net_qi')::int>0 AND done_at<=v_at;
    INSERT INTO public.mohasba_sync_state (
      external_key, action_id, log_date, settings_version_id, status, net_qi, net_stones, was_qadaa, completed_at, updated_at
    )
    VALUES (
      v_op ->> 'external_key',
      v_op ->> 'action_id',
      (v_op ->> 'log_date')::DATE,
      (v_op ->> 'settings_version_id')::BIGINT,
      v_op ->> 'status',
      COALESCE((v_op ->> 'net_qi')::BIGINT, 0),
      COALESCE((v_op ->> 'net_stones')::BIGINT, 0),
      coalesce((v_op->>'was_qadaa')::boolean,false),done_at,v_at
    )
    ON CONFLICT (external_key) DO UPDATE
    SET status = EXCLUDED.status,
        net_qi = EXCLUDED.net_qi,
        net_stones = EXCLUDED.net_stones,
        was_qadaa=excluded.was_qadaa,completed_at=excluded.completed_at,
        updated_at = v_at WHERE public.mohasba_sync_state.external_key=excluded.external_key;
    SELECT * INTO applied FROM internal.shop_qadaa WHERE external_key=x;
    IF NOT FOUND AND ok AND v_d_qi>0 THEN
      SELECT * INTO effect FROM internal.shop_effects WHERE kind='arm_qadaa' AND remaining>0 AND starts_at<=done_at AND ends_at>done_at ORDER BY starts_at,id LIMIT 1;
      IF FOUND THEN
       PERFORM internal.shop_charge('arm_qadaa',done_at,jsonb_build_object('id',effect.id));
       INSERT INTO internal.shop_qadaa VALUES(x,effect.id,0) RETURNING * INTO applied;
      END IF;
    END IF;
    IF applied.effect_id IS NOT NULL THEN
      SELECT * INTO effect FROM internal.shop_effects WHERE id=applied.effect_id;
      target:=CASE WHEN ok THEN least((effect.spec->>'cap')::int,round((v_op->>'net_qi')::numeric*(effect.spec->>'bp')::int/10000)) ELSE 0 END;
      diff:=target-applied.extra_qi;
      IF diff<>0 THEN
       UPDATE internal.shop_qadaa SET extra_qi=target WHERE external_key=x;
       INSERT INTO public.ledger_entries(source,external_id,kind,qi_delta,effective_date,title,created_at)
       VALUES('mohasba',x,'focus_adjustment',diff,(v_op->>'log_date')::date,'تسوية القضاء',v_at);
       v_total_qi:=v_total_qi+diff;
      END IF;
    END IF;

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

  RETURN jsonb_build_object(
    'status', 200,
    'body', jsonb_build_object(
      'qiDelta', v_total_qi,
      'stoneDelta', v_total_stones,
      'effectiveDaoHeartScore', COALESCE(v_eff_dh.effective_score, p_dao_heart_score),
      'effectiveDaoHeartBonusPct', COALESCE(v_eff_dh.effective_bonus_pct, p_dao_heart_bonus_pct)
    )
  );
END;
$$;
CREATE FUNCTION internal.wave3_proof(key1 text,blk jsonb,t timestamptz) RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE sb public.seclusion_blocks; r jsonb; lo timestamptz; hi timestamptz; last_stop timestamptz; w numeric; covered tstzmultirange; seconds numeric:=0;
BEGIN
 DELETE FROM internal.wave3_focus_proof WHERE block_key=key1;
 SELECT * INTO STRICT sb FROM public.seclusion_blocks WHERE block_key=key1 AND is_active;
 IF jsonb_typeof(blk->'heavy_runs') IS DISTINCT FROM 'array' OR sb.end_at>t+interval '2 minutes' THEN RAISE EXCEPTION 'INVALID_RUNS'; END IF;
 last_stop:=sb.start_at;
 FOR r IN SELECT value FROM jsonb_array_elements(blk->'heavy_runs') LOOP
  lo:=(r->>'start_at')::timestamptz; hi:=(r->>'end_at')::timestamptz; w:=(r->>'min_weight')::numeric;
  IF NOT coalesce(lo>=last_stop AND hi>lo AND hi<=sb.end_at AND w>=2 AND jsonb_typeof(r->'min_weight')='number'
   AND r->>'start_at' ~ '(Z|[+-][0-9]{2}:[0-9]{2})$' AND r->>'end_at' ~ '(Z|[+-][0-9]{2}:[0-9]{2})$',false)
  THEN RAISE EXCEPTION 'INVALID_PROOF'; END IF;
  -- A claimed continuous run must be covered by the union of its completed, weighted constituents.
  WITH sources AS (
   SELECT c.toggl_entry_id,c.start_at,least(c.stop_at,CASE WHEN q.status='capped' THEN q.effective_stop_at END) stop_at,c.project_id
   FROM public.toggl_raw_entries_cache c LEFT JOIN public.toggl_quarantine q USING(toggl_entry_id)
   WHERE sb.source='toggl' AND c.toggl_entry_id=ANY(sb.constituent_entry_ids) AND coalesce(q.status,'approved') NOT IN ('pending','dismissed')
   UNION ALL SELECT toggl_entry_id,start_at,effective_stop_at,project_id FROM public.toggl_quarantine
    WHERE sb.source='quarantine_late' AND toggl_entry_id=ANY(sb.constituent_entry_ids) AND status IN ('approved','capped')
  )
  SELECT range_agg(tstzrange(src.start_at,src.stop_at,'[)')) INTO covered FROM sources src
   CROSS JOIN LATERAL (SELECT config_json FROM public.settings_versions WHERE effective_from<=src.start_at ORDER BY effective_from DESC,version_num DESC LIMIT 1) conf
   WHERE src.project_id IS NOT NULL AND src.stop_at<=t+interval '2 minutes' AND (conf.config_json#>>ARRAY['toggl','project_weights',src.project_id::text])::numeric>=w;
  seconds:=seconds+extract(epoch FROM hi-lo);
  IF covered IS NULL OR NOT covered @> tstzrange(lo,hi,'[)') OR floor(seconds)>sb.active_seconds THEN RAISE EXCEPTION 'UNVERIFIED_RUN'; END IF;
  INSERT INTO internal.wave3_focus_proof VALUES(key1,lo,hi,floor(extract(epoch FROM hi-lo)),w);
  last_stop:=hi;
 END LOOP;
END $$;

CREATE FUNCTION internal.wave3_focus_rewards(p_today_iso date,v_pre_stone_balance bigint,v_heavy_block_keys text[],late_key text,v_at timestamptz)
RETURNS bigint LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_cfg jsonb; v_total_stones bigint:=0; balance bigint; voucher internal.shop_effects; grant1 int;
  v_ib_enabled BOOLEAN := true;
  v_ib_min_sec INTEGER := 1500;
  v_ib_stones INTEGER := 15;
  v_heavy_weight NUMERIC := 2.0;
  v_has_ice_breaker_block BOOLEAN := false;
  v_debt_enabled BOOLEAN := true;
  v_warmup_min_sec INTEGER := 1800;
  v_today_active_sec BIGINT := 0;
BEGIN
 SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
 PERFORM internal.inner_demon_redeem(v_at);
  -- Behavioral Bonus A: Ice-Breaker Bonus (First >= 25m continuous heavy-project block today -> +15 stones once/day)
  v_ib_enabled := COALESCE((v_cfg #>> '{toggl,ice_breaker_enabled}')::BOOLEAN, true);
  v_ib_min_sec := GREATEST(300, COALESCE((v_cfg #>> '{toggl,ice_breaker_min_minutes}')::INTEGER, 25) * 60);
  v_ib_stones := GREATEST(0, COALESCE((v_cfg #>> '{toggl,ice_breaker_stones}')::INTEGER, 15));
  v_heavy_weight := GREATEST(0.5, COALESCE((v_cfg #>> '{sect,heavy_project_min_weight}')::NUMERIC, 2.0));

  IF v_ib_enabled AND v_ib_stones > 0 AND NOT EXISTS (
    SELECT 1 FROM public.ledger_entries
    WHERE kind = 'ice_breaker_bonus' AND effective_date = p_today_iso
  ) THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.seclusion_blocks sb
      WHERE sb.is_active = true
        AND sb.effective_date = p_today_iso
        AND sb.active_seconds >= v_ib_min_sec
        AND (
          sb.block_key = ANY(v_heavy_block_keys)
          OR EXISTS (
            SELECT 1
            FROM unnest(sb.constituent_entry_ids) eid
            JOIN public.toggl_raw_entries_cache c ON c.toggl_entry_id = eid
            WHERE c.project_id IS NOT NULL
              AND COALESCE((v_cfg #>> ARRAY['toggl', 'project_weights', c.project_id::TEXT])::NUMERIC, 1.0) >= v_heavy_weight
          )
        )
    ) INTO v_has_ice_breaker_block;

    IF v_has_ice_breaker_block THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta,
        effective_date, title, metadata_json
      )
      VALUES (
        'toggl',
        'ice_breaker:' || p_today_iso::TEXT,
        'ice_breaker_bonus',
        0,
        v_ib_stones,
        0,
        p_today_iso,
        'بونص كسر الجليد (القعدة الأولى)',
        jsonb_build_object('min_minutes', v_ib_min_sec / 60, 'stones', v_ib_stones, 'heavy_weight_min', v_heavy_weight)
      );
      v_total_stones := v_total_stones + v_ib_stones;
    END IF;
  END IF;

  -- Behavioral Bonus B: Debt Warmup Ticket (When starting in debt, first 30m of study today -> +1 free chapter credit once/day)
  v_debt_enabled := COALESCE((v_cfg #>> '{novel_gate,debt_enabled}')::BOOLEAN, true);
  v_warmup_min_sec := GREATEST(300, COALESCE((v_cfg #>> '{novel_gate,debt_warmup_minutes}')::INTEGER, 30) * 60);

  IF v_debt_enabled AND v_pre_stone_balance < 0 AND NOT EXISTS (
    SELECT 1 FROM public.ledger_entries
    WHERE kind = 'debt_warmup_ticket' AND effective_date = p_today_iso
  ) THEN
    SELECT COALESCE(SUM(sb.active_seconds), 0)
    INTO v_today_active_sec
    FROM public.seclusion_blocks sb
    WHERE sb.is_active = true AND sb.effective_date = p_today_iso;

    IF v_today_active_sec >= v_warmup_min_sec THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta,
        effective_date, title, metadata_json
      )
      VALUES (
        'toggl',
        'debt_warmup:' || p_today_iso::TEXT,
        'debt_warmup_ticket',
        0,
        0,
        1,
        p_today_iso,
        'تذكرة إحماء فورية (فك شلل الدين)',
        jsonb_build_object('pre_stone_balance', v_pre_stone_balance, 'today_active_seconds', v_today_active_sec, 'min_minutes', v_warmup_min_sec / 60)
      );
    END IF;
  END IF;
 SELECT stone_balance INTO balance FROM public.account_state WHERE id=1;
 IF balance<0 THEN
  SELECT * INTO voucher FROM internal.shop_effects WHERE kind='arm_emergency_relief' AND remaining>0 ORDER BY starts_at,id LIMIT 1;
  IF FOUND AND EXISTS(SELECT FROM internal.wave3_focus_proof p JOIN public.seclusion_blocks sb ON sb.block_key=p.block_key AND sb.is_active
    WHERE p.start_at>=voucher.starts_at AND p.heavy_contiguous_seconds>=3600
    AND CASE WHEN late_key IS NULL THEN sb.effective_date=p_today_iso ELSE p.block_key=late_key END) THEN
   PERFORM internal.shop_charge(voucher.kind,v_at,jsonb_build_object('id',voucher.id));
   grant1:=least(-balance,(voucher.spec->>'amount')::int);
   INSERT INTO public.ledger_entries(source,kind,effective_date,title,stone_delta,created_at)
   VALUES('toggl','focus_adjustment',p_today_iso,'تسوية سداد طارئ',grant1,v_at);
   v_total_stones:=v_total_stones+grant1;
  END IF;
 END IF;
 RETURN v_total_stones;
END $$;

-- Reserve inherited slots before allocating unused inventory to earlier, unrelated blocks.
CREATE FUNCTION internal.shop_reconcile_boosts(p_blocks jsonb,p_at timestamptz) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE b jsonb; pred record; pins jsonb:='{}'; v_claimed_elixir_keys text[]:='{}'; e internal.shop_effects;
BEGIN
 FOR b IN SELECT value FROM jsonb_array_elements(p_blocks) ORDER BY (value->>'start_at')::timestamptz,value->>'block_key' LOOP
  IF (b->>'active_seconds')::int<900 OR (b->>'end_at')::timestamptz>p_at THEN CONTINUE; END IF;
  SELECT * INTO pred FROM pg_temp.tmp_mutable_seclusion_snap s
   WHERE s.block_key=b->>'block_key' OR s.constituent_entry_ids && ARRAY(SELECT jsonb_array_elements_text(b->'constituent_entry_ids')::bigint)
   ORDER BY active_seconds DESC,start_at,block_key LIMIT 1;
  IF pred.boost_effect_id IS NULL OR pred.block_key=ANY(v_claimed_elixir_keys) THEN CONTINUE; END IF;
  SELECT * INTO e FROM internal.shop_effects WHERE id=pred.boost_effect_id;
  IF (b->>(e.spec->>'match_by'))::timestamptz>=e.starts_at AND (e.ends_at IS NULL OR (b->>'start_at')::timestamptz<e.ends_at) THEN
   v_claimed_elixir_keys:=array_append(v_claimed_elixir_keys,pred.block_key);
   pins:=pins||jsonb_build_object(b->>'block_key',jsonb_build_object('id',e.id,'slot',pred.boost_slot));
  END IF;
 END LOOP;
 RETURN pins;
END $$;

CREATE OR REPLACE FUNCTION internal.reconcile_toggl_blocks(
  p_freeze_before TIMESTAMPTZ,
  p_candidate_blocks JSONB,
  p_ledger_source TEXT DEFAULT 'toggl',
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS TABLE (qi_delta BIGINT, stone_delta BIGINT)
LANGUAGE plpgsql
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_acct public.account_state%ROWTYPE;
  v_iw_row public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_iw_passives RECORD;
  v_trib_active BOOLEAN := false;
  v_pre_stone_balance BIGINT := 0;
  v_account_bonus NUMERIC(5, 2);
  v_at timestamptz:=coalesce(nullif(current_setting('app.wave3_at',true),'')::timestamptz,now());
  pins jsonb; pin jsonb; effect internal.shop_effects; timer internal.shop_effects; sid uuid; slot1 int; extra bigint; changed boolean;
  v_heavy_block_keys TEXT[] := ARRAY[]::TEXT[];
  v_total_qi BIGINT := 0;
  v_total_stones BIGINT := 0;
  v_seen_keys TEXT[] := ARRAY[]::TEXT[];
  v_blk JSONB;
  v_block_key TEXT;
  v_entry_ids BIGINT[];
  v_pred_key TEXT;
  v_pred_bonus NUMERIC(5, 2);
  v_pred_mult NUMERIC(5, 3);
  v_pred_iw_qi NUMERIC(5, 2);
  v_pred_iw_stones NUMERIC(5, 2);
  v_pred_elixir_cap INTEGER;
  v_bonus NUMERIC(5, 2);
  v_qi_mult NUMERIC(5, 3);
  v_iw_qi_bonus NUMERIC(5, 2);
  v_iw_stone_bonus NUMERIC(5, 2);
  v_applied_elixir_cap INTEGER;
  v_base_qi NUMERIC;
  v_normal_qi BIGINT;
  v_elixir_extra BIGINT;
  v_target_qi BIGINT;
  v_target_stones BIGINT;
  v_existing_is_active BOOLEAN := false;
  v_existing_is_frozen BOOLEAN := false;
  v_existing_net_qi BIGINT := 0;
  v_existing_net_stones BIGINT := 0;
  v_existing_found BOOLEAN := false;
  v_prev_qi BIGINT;
  v_prev_stones BIGINT;
  v_d_qi BIGINT;
  v_d_stones BIGINT;
  v_vanished RECORD;
  v_new_effects JSONB;
  -- Behavioral bonus vars
  v_ib_enabled BOOLEAN := true;
  v_ib_min_sec INTEGER := 1500;
  v_ib_stones INTEGER := 15;
  v_heavy_weight NUMERIC := 2.0;
  v_has_ice_breaker_block BOOLEAN := false;
  v_debt_enabled BOOLEAN := true;
  v_warmup_min_sec INTEGER := 1800;
  v_today_active_sec BIGINT := 0;
BEGIN
  SELECT * INTO v_acct FROM public.account_state WHERE id = 1;
  SELECT * INTO v_iw_row FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  v_pre_stone_balance := COALESCE(v_acct.stone_balance, 0);

  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
  v_account_bonus := COALESCE(v_eff_dh.effective_bonus_pct, 0);

  v_trib_active := (v_acct.dao_heart_tribulation_date = p_today_iso AND COALESCE(v_acct.dao_heart_tribulation_debuff, 0) > 0);
  SELECT * INTO v_iw_passives
  FROM internal.compute_inner_world_passives(
    v_acct.current_realm_rank,
    COALESCE(v_eff_dh.effective_score, 0),
    v_trib_active,
    COALESCE(v_iw_row.landmarks_json, '{}'::jsonb)
  );
  UPDATE public.seclusion_blocks
  SET is_frozen = true,
      updated_at = now()
  WHERE is_active = true
    AND is_frozen = false
    AND end_at < p_freeze_before;

  DROP TABLE IF EXISTS pg_temp.tmp_mutable_seclusion_snap;
  CREATE TEMP TABLE pg_temp.tmp_mutable_seclusion_snap ON COMMIT DROP AS
  SELECT block_key, start_at, active_seconds, constituent_entry_ids, dao_heart_bonus_pct, qi_multiplier,
         inner_world_qi_bonus_pct, inner_world_stone_bonus_pct, elixir_qi_cap,boost_effect_id,boost_slot,timed_effect_id,timed_extra
  FROM public.seclusion_blocks
  WHERE is_active = true AND is_frozen = false;

  DELETE FROM internal.wave3_focus_proof p USING public.seclusion_blocks sb
  WHERE p.block_key=sb.block_key AND sb.is_frozen=false AND sb.end_at>=p_freeze_before;
  pins:=internal.shop_reconcile_boosts(p_candidate_blocks,v_at);
  UPDATE public.seclusion_blocks SET boost_effect_id=null,boost_slot=null,timed_effect_id=null,timed_extra=0
   WHERE is_active AND NOT is_frozen AND (boost_effect_id IS NOT NULL OR timed_effect_id IS NOT NULL);
  FOR v_blk IN
    SELECT value
    FROM jsonb_array_elements(COALESCE(p_candidate_blocks, '[]'::jsonb))
    ORDER BY (value ->> 'start_at')::TIMESTAMPTZ ASC, (value ->> 'block_key') ASC
  LOOP
    v_block_key := v_blk ->> 'block_key';
    v_entry_ids := ARRAY(SELECT jsonb_array_elements_text(v_blk -> 'constituent_entry_ids')::BIGINT);
    v_seen_keys := array_append(v_seen_keys, v_block_key);

    IF COALESCE((v_blk ->> 'has_heavy_project')::BOOLEAN, false) THEN
      v_heavy_block_keys := array_append(v_heavy_block_keys, v_block_key);
    END IF;

    v_existing_is_active := false;
    v_existing_is_frozen := false;
    v_existing_net_qi := 0;
    v_existing_net_stones := 0;

    SELECT is_active, is_frozen, net_qi, net_stones
    INTO v_existing_is_active, v_existing_is_frozen, v_existing_net_qi, v_existing_net_stones
    FROM public.seclusion_blocks
    WHERE block_key = v_block_key;
    v_existing_found := FOUND;

    IF v_existing_found AND COALESCE(v_existing_is_frozen, false) THEN
      CONTINUE;
    END IF;

    v_pred_key := NULL;
    v_pred_bonus := NULL;
    v_pred_mult := NULL;
    v_pred_iw_qi := NULL;
    v_pred_iw_stones := NULL;
    v_pred_elixir_cap := NULL;

    SELECT snap.block_key,
           snap.dao_heart_bonus_pct,
           snap.qi_multiplier,
           snap.inner_world_qi_bonus_pct,
           snap.inner_world_stone_bonus_pct,
           snap.elixir_qi_cap
    INTO v_pred_key, v_pred_bonus, v_pred_mult, v_pred_iw_qi, v_pred_iw_stones, v_pred_elixir_cap
    FROM pg_temp.tmp_mutable_seclusion_snap snap
    WHERE snap.block_key = v_block_key OR snap.constituent_entry_ids && v_entry_ids
    ORDER BY snap.active_seconds DESC, snap.start_at ASC,snap.block_key ASC
    LIMIT 1;

    v_bonus := COALESCE(v_pred_bonus, v_account_bonus, 0);
    v_iw_qi_bonus := COALESCE(v_pred_iw_qi, v_iw_passives.total_qi_bonus_pct, 0);
    v_iw_stone_bonus := COALESCE(v_pred_iw_stones, v_iw_passives.total_stones_bonus_pct, 0);

    v_qi_mult:=1; v_applied_elixir_cap:=null; sid:=null; slot1:=null; timer:=null; extra:=0;
    IF (v_blk->>'active_seconds')::int>=900 THEN
     pin:=pins->v_block_key;
     IF pin IS NOT NULL THEN
      sid:=(pin->>'id')::uuid; slot1:=(pin->>'slot')::int;
     ELSE
      SELECT e.id,j INTO sid,slot1 FROM internal.shop_effects e,generate_series(1,e.original_charges) j
       WHERE e.kind='arm_session_qi_multiplier' AND (v_blk->>(e.spec->>'match_by'))::timestamptz>=e.starts_at
        AND (e.ends_at IS NULL OR (v_blk->>'start_at')::timestamptz<e.ends_at)
        AND NOT EXISTS(SELECT FROM public.seclusion_blocks WHERE is_active AND boost_effect_id=e.id AND boost_slot=j)
        AND NOT EXISTS(SELECT FROM jsonb_each(pins) WHERE value->>'id'=e.id::text AND (value->>'slot')::int=j)
       ORDER BY e.legacy_key IS NULL,e.starts_at,e.id,j LIMIT 1;
     END IF;
     IF sid IS NOT NULL THEN
      SELECT * INTO STRICT effect FROM internal.shop_effects WHERE id=sid;
      v_qi_mult:=(effect.spec->>'mult_milli')::numeric/1000;
      v_applied_elixir_cap:=(effect.spec->>'cap')::int;
     END IF;
     SELECT * INTO timer FROM internal.shop_effects WHERE kind='arm_timed_qi_boost'
       AND (v_blk->>'start_at')::timestamptz>=starts_at AND (v_blk->>'start_at')::timestamptz<ends_at ORDER BY starts_at,id LIMIT 1;
    END IF;
    v_base_qi := (v_blk ->> 'base_qi')::NUMERIC;
    v_normal_qi := ROUND(v_base_qi * (1.0 + (v_bonus + v_iw_qi_bonus) / 100.0))::BIGINT;
    v_elixir_extra := CASE
      WHEN v_qi_mult > 1.000 THEN LEAST(v_applied_elixir_cap::BIGINT, ROUND(v_normal_qi * (v_qi_mult - 1.000))::BIGINT)
      ELSE 0
    END;
    IF timer.id IS NOT NULL THEN extra:=least(internal.shop_timed_left(timer),round(v_normal_qi*(timer.spec->>'bp')::numeric/10000)); END IF;
    v_target_qi:=v_normal_qi+v_elixir_extra+extra;
    v_target_stones := ROUND((v_blk ->> 'target_stones')::NUMERIC * (1.0 + v_iw_stone_bonus / 100.0))::BIGINT;

    IF v_existing_found AND COALESCE(v_existing_is_active, false) THEN
      v_prev_qi := COALESCE(v_existing_net_qi, 0);
      v_prev_stones := COALESCE(v_existing_net_stones, 0);
    ELSE
      v_prev_qi := 0;
      v_prev_stones := 0;
    END IF;

    INSERT INTO public.seclusion_blocks (
      block_key, source, settings_version_id, start_at, end_at, effective_date,
      active_seconds, excluded_gap_seconds, constituent_entry_ids, dao_heart_bonus_pct,
      qi_multiplier, inner_world_qi_bonus_pct, inner_world_stone_bonus_pct, elixir_qi_cap,
      boost_effect_id,boost_slot,timed_effect_id,timed_extra,net_qi, net_stones, is_frozen, is_active, updated_at
    )
    VALUES (
      v_block_key, 'toggl', (v_blk ->> 'settings_version_id')::BIGINT,
      (v_blk ->> 'start_at')::TIMESTAMPTZ, (v_blk ->> 'end_at')::TIMESTAMPTZ, (v_blk ->> 'effective_date')::DATE,
      (v_blk ->> 'active_seconds')::INTEGER, COALESCE((v_blk ->> 'excluded_gap_seconds')::INTEGER, 0),
      v_entry_ids, v_bonus, v_qi_mult, v_iw_qi_bonus, v_iw_stone_bonus, v_applied_elixir_cap,
      sid,slot1,timer.id,extra,v_target_qi, v_target_stones, false, true, now()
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
        qi_multiplier = EXCLUDED.qi_multiplier,
        inner_world_qi_bonus_pct = EXCLUDED.inner_world_qi_bonus_pct,
        inner_world_stone_bonus_pct = EXCLUDED.inner_world_stone_bonus_pct,
        elixir_qi_cap = EXCLUDED.elixir_qi_cap,
        boost_effect_id=excluded.boost_effect_id,boost_slot=excluded.boost_slot,timed_effect_id=excluded.timed_effect_id,timed_extra=excluded.timed_extra,
        net_qi = EXCLUDED.net_qi,
        net_stones = EXCLUDED.net_stones,
        is_frozen = false,
        is_active = true,
        updated_at = now()
    WHERE public.seclusion_blocks.is_frozen = false;

    PERFORM internal.wave3_proof(v_block_key,v_blk,v_at);
    v_d_qi := v_target_qi - v_prev_qi;
    v_d_stones := v_target_stones - v_prev_stones;

    IF v_d_qi <> 0 OR v_d_stones <> 0 THEN
      INSERT INTO public.ledger_entries (
        source, external_id, kind, qi_delta, stone_delta, credit_delta,
        effective_date, title, metadata_json
      )
      VALUES (
        p_ledger_source, 'block:' || v_block_key::TEXT,
        CASE WHEN v_prev_qi = 0 AND v_prev_stones = 0 THEN 'earn' ELSE 'reconcile_delta' END,
        v_d_qi, v_d_stones, 0, (v_blk ->> 'effective_date')::DATE,
        COALESCE(v_blk ->> 'title', 'خلوة تركيز'),
        jsonb_build_object(
          'block_key', v_block_key,
          'active_seconds', (v_blk ->> 'active_seconds')::INTEGER,
          'excluded_gap_seconds', COALESCE((v_blk ->> 'excluded_gap_seconds')::INTEGER, 0),
          'dao_heart_bonus_pct', v_bonus,
          'qi_multiplier', v_qi_mult,
          'elixir_qi_cap', v_applied_elixir_cap,
          'inner_world_qi_bonus_pct', v_iw_qi_bonus,
          'inner_world_stone_bonus_pct', v_iw_stone_bonus
        )
      );
      v_total_qi := v_total_qi + v_d_qi;
      v_total_stones := v_total_stones + v_d_stones;
    END IF;
  END LOOP;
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
        p_ledger_source, 'block:' || v_vanished.block_key::TEXT, 'reconcile_reversal',
        -v_vanished.net_qi, -v_vanished.net_stones, 0, v_vanished.effective_date,
        'تسوية عكسية لكتلة خلوة', jsonb_build_object('block_key', v_vanished.block_key)
      );
      v_total_qi := v_total_qi - v_vanished.net_qi;
      v_total_stones := v_total_stones - v_vanished.net_stones;
    END IF;

    UPDATE public.seclusion_blocks
    SET is_active = false, net_qi = 0, net_stones = 0, updated_at = now()
    WHERE block_key = v_vanished.block_key;
  END LOOP;
  UPDATE internal.shop_effects e SET remaining=original_charges-(SELECT count(*) FROM public.seclusion_blocks b WHERE is_active AND b.boost_effect_id=e.id)
  WHERE e.kind='arm_session_qi_multiplier' AND remaining<>original_charges-(SELECT count(*) FROM public.seclusion_blocks b WHERE is_active AND b.boost_effect_id=e.id);
  changed:=FOUND;
  PERFORM internal.shop_timed_left(e) FROM internal.shop_effects e WHERE kind='arm_timed_qi_boost';
  IF changed OR EXISTS(
   SELECT FROM pg_temp.tmp_mutable_seclusion_snap s FULL JOIN (SELECT * FROM public.seclusion_blocks WHERE is_active AND NOT is_frozen) b USING(block_key)
   WHERE (s.timed_effect_id,s.timed_extra,s.boost_effect_id,s.boost_slot) IS DISTINCT FROM (b.timed_effect_id,b.timed_extra,b.boost_effect_id,b.boost_slot)
   AND coalesce(s.timed_effect_id,b.timed_effect_id,s.boost_effect_id,b.boost_effect_id) IS NOT NULL
  ) THEN UPDATE public.account_state SET effects_revision=effects_revision+1 WHERE id=1; END IF;
  v_total_stones:=v_total_stones+internal.wave3_focus_rewards(p_today_iso,v_pre_stone_balance,v_heavy_block_keys,null,v_at);
  RETURN QUERY SELECT v_total_qi,v_total_stones;
END $$;

CREATE FUNCTION internal.wave3_check_sync(owner1 text,blocks jsonb,t timestamptz) RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE current_rev bigint; stamped bigint; d date;
BEGIN
 SELECT effects_revision INTO stamped FROM public.sync_locks WHERE lock_key='sync:toggl' AND owner_id=owner1 AND expires_at>t FOR UPDATE;
 IF NOT FOUND THEN RETURN internal.wave3_error(409,'SYNC_IN_PROGRESS'); END IF;
 SELECT effects_revision INTO current_rev FROM public.account_state WHERE id=1;
 IF stamped IS DISTINCT FROM current_rev OR EXISTS(SELECT FROM jsonb_array_elements(blocks) WHERE (value->>'effects_revision')::bigint IS DISTINCT FROM current_rev) THEN
  UPDATE public.sync_locks SET effects_revision=current_rev WHERE lock_key='sync:toggl' AND owner_id=owner1;
  SELECT today INTO d FROM internal.wave3_clock(t);
  RETURN jsonb_build_object('status',409,'body',jsonb_build_object('error','STALE_EFFECTS_REVISION','effects_revision',current_rev,'grace_by_date',internal.shop_day_effects(d-32,d+1)));
 END IF;
 RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION public.rpc_acquire_sync_lock(
  p_lock_key TEXT,
  p_owner_id TEXT,
  p_ttl_seconds INTEGER DEFAULT 300
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; 
  v_existing RECORD;
  v_source TEXT;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);
  PERFORM pg_advisory_xact_lock(hashtext('sync_lock:' || p_lock_key));

  SELECT owner_id, expires_at INTO v_existing
  FROM public.sync_locks
  WHERE lock_key = p_lock_key;

  IF FOUND AND v_existing.expires_at > v_at AND v_existing.owner_id <> p_owner_id THEN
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
          finished_at = v_at
      WHERE source = v_source
        AND status = 'running';
    END IF;
  END IF;

  INSERT INTO public.sync_locks (lock_key, owner_id, acquired_at, expires_at,effects_revision)
  VALUES (p_lock_key, p_owner_id, v_at, v_at + make_interval(secs => p_ttl_seconds),CASE WHEN p_lock_key='sync:toggl' THEN (SELECT effects_revision FROM public.account_state WHERE id=1) END)
  ON CONFLICT (lock_key) DO UPDATE
  SET owner_id = EXCLUDED.owner_id,
      acquired_at = v_at,
      expires_at = EXCLUDED.expires_at,effects_revision=excluded.effects_revision WHERE public.sync_locks.lock_key=p_lock_key;

  RETURN true;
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
  p_candidate_blocks JSONB,
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; stale jsonb;
  v_q JSONB;
  v_r JSONB;
  v_res RECORD;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

  IF NOT EXISTS (
    SELECT 1 FROM public.sync_locks
    WHERE lock_key = 'sync:toggl'
      AND owner_id = p_lock_owner_id
      AND expires_at > v_at
  ) THEN
    RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'SYNC_IN_PROGRESS', 'detail', 'Toggl sync lock lost or expired'));
  END IF;

  stale:=internal.wave3_check_sync(p_lock_owner_id,p_candidate_blocks,v_at);
  IF stale IS NOT NULL THEN RETURN stale; END IF;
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
      v_at
    )
    ON CONFLICT (toggl_entry_id) DO UPDATE
    SET workspace_id = EXCLUDED.workspace_id,
        project_id = EXCLUDED.project_id,
        description = EXCLUDED.description,
        start_at = EXCLUDED.start_at,
        stop_at = EXCLUDED.stop_at,
        duration_sec = EXCLUDED.duration_sec,
        synced_at = v_at WHERE public.toggl_raw_entries_cache.toggl_entry_id=excluded.toggl_entry_id;
  END LOOP;

  UPDATE public.account_state
  SET toggl_cache_synced_at = v_at,
      toggl_active_entry_json = p_active_entry_json,
      tribulation_baseline_date = COALESCE(tribulation_baseline_date, p_today_iso),
      updated_at = v_at
  WHERE id = 1;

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
          ELSE public.toggl_quarantine.effective_stop_at END WHERE public.toggl_quarantine.toggl_entry_id=excluded.toggl_entry_id;
  END LOOP;

  DELETE FROM public.toggl_quarantine
  WHERE status = 'pending'
    AND raw_stop_at >= p_reconcile_from
    AND NOT (toggl_entry_id = ANY(COALESCE(p_current_over_threshold_ids, ARRAY[]::BIGINT[])));

  SELECT qi_delta, stone_delta INTO v_res
  FROM internal.reconcile_toggl_blocks(p_freeze_before, p_candidate_blocks, 'toggl', p_today_iso);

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
  p_params_hash TEXT,
  p_today_iso DATE DEFAULT CURRENT_DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; stale jsonb; late_key text;
  v_idem RECORD;
  v_q RECORD;
  v_acct public.account_state%ROWTYPE;
  v_iw_row public.inner_world_state%ROWTYPE;
  v_cfg JSONB;
  v_eff_dh RECORD;
  v_iw_passives RECORD;
  v_trib_active BOOLEAN := false;
  v_eff_stop TIMESTAMPTZ;
  v_res RECORD;
  v_qi_delta BIGINT := 0;
  v_stone_delta BIGINT := 0;
  v_late_qi BIGINT := 0;
  v_late_stones BIGINT := 0;
  v_body JSONB;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);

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
  SELECT * INTO v_iw_row FROM public.inner_world_state WHERE id = 1;
  SELECT config_json INTO v_cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO v_eff_dh FROM internal.compute_effective_dao_heart(v_acct, v_cfg, p_today_iso);
  v_trib_active := (v_acct.dao_heart_tribulation_date = p_today_iso AND COALESCE(v_acct.dao_heart_tribulation_debuff, 0) > 0);
  SELECT * INTO v_iw_passives
  FROM internal.compute_inner_world_passives(
    v_acct.current_realm_rank,
    COALESCE(v_eff_dh.effective_score, 0),
    v_trib_active,
    COALESCE(v_iw_row.landmarks_json, '{}'::jsonb)
  );

  IF p_action = 'dismiss' THEN
    UPDATE public.toggl_quarantine
    SET status = 'dismissed',
        resolved_at = v_at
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
          resolved_at = v_at
      WHERE toggl_entry_id = p_entry_id;

      IF p_late_block IS NOT NULL THEN
        v_late_qi := ROUND(((p_late_block ->> 'base_qi')::NUMERIC) * (1.0 + (COALESCE(v_eff_dh.effective_bonus_pct, 0) + COALESCE(v_iw_passives.total_qi_bonus_pct, 0)) / 100.0))::BIGINT;
        v_late_stones := ROUND(((p_late_block ->> 'target_stones')::NUMERIC) * (1.0 + COALESCE(v_iw_passives.total_stones_bonus_pct, 0) / 100.0))::BIGINT;

        INSERT INTO public.seclusion_blocks (
          block_key, source, settings_version_id, start_at, end_at, effective_date,
          active_seconds, excluded_gap_seconds, constituent_entry_ids, dao_heart_bonus_pct,
          qi_multiplier, inner_world_qi_bonus_pct, inner_world_stone_bonus_pct, elixir_qi_cap,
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
          COALESCE(v_eff_dh.effective_bonus_pct, 0),
          1.000,
          COALESCE(v_iw_passives.total_qi_bonus_pct, 0),
          COALESCE(v_iw_passives.total_stones_bonus_pct, 0),
          NULL,
          v_late_qi,
          v_late_stones,
          true,
          true,
          v_at
        )
        ON CONFLICT (block_key) DO UPDATE
        SET source = 'quarantine_late',
            settings_version_id = EXCLUDED.settings_version_id,
            start_at = EXCLUDED.start_at,
            end_at = EXCLUDED.end_at,
            effective_date = EXCLUDED.effective_date,
            active_seconds = EXCLUDED.active_seconds,
            dao_heart_bonus_pct = EXCLUDED.dao_heart_bonus_pct,
            qi_multiplier = EXCLUDED.qi_multiplier,
            inner_world_qi_bonus_pct = EXCLUDED.inner_world_qi_bonus_pct,
            inner_world_stone_bonus_pct = EXCLUDED.inner_world_stone_bonus_pct,
            elixir_qi_cap = EXCLUDED.elixir_qi_cap,
            net_qi = EXCLUDED.net_qi,
            net_stones = EXCLUDED.net_stones,
            is_frozen = true,
            is_active = true,
            updated_at = v_at WHERE NOT public.seclusion_blocks.is_frozen AND NOT public.seclusion_blocks.is_active;
        late_key:='quarantine:'||p_entry_id;
        PERFORM internal.wave3_proof(late_key,p_late_block,v_at);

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
            jsonb_build_object(
              'entry_id', p_entry_id,
              'action', p_action,
              'late', true,
              'inner_world_qi_bonus_pct', COALESCE(v_iw_passives.total_qi_bonus_pct, 0),
              'inner_world_stone_bonus_pct', COALESCE(v_iw_passives.total_stones_bonus_pct, 0)
            )
          );
          v_qi_delta := v_late_qi;
          v_stone_delta := v_late_stones;
        END IF;
        v_stone_delta:=v_stone_delta+internal.wave3_focus_rewards(p_today_iso,v_acct.stone_balance,'{}',late_key,v_at);
      END IF;
    ELSE
      IF NOT EXISTS (
        SELECT 1 FROM public.sync_locks
        WHERE lock_key = 'sync:toggl'
          AND owner_id = p_lock_owner_id
          AND expires_at > v_at
      ) THEN
        RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'SYNC_IN_PROGRESS'));
      END IF;

  stale:=internal.wave3_check_sync(p_lock_owner_id,p_candidate_blocks,v_at);
  IF stale IS NOT NULL THEN RETURN stale; END IF;
      IF p_expected_cache_synced_at IS DISTINCT FROM v_acct.toggl_cache_synced_at THEN
        RETURN jsonb_build_object('status', 409, 'body', jsonb_build_object('error', 'TOGGL_SYNC_REQUIRED'));
      END IF;

      UPDATE public.toggl_quarantine
      SET status = CASE WHEN p_action = 'cap' THEN 'capped' ELSE 'approved' END,
          capped_duration_sec = CASE WHEN p_action = 'cap' THEN p_capped_duration_sec ELSE NULL END,
          effective_stop_at = v_eff_stop,
          resolved_at = v_at
      WHERE toggl_entry_id = p_entry_id;

      SELECT qi_delta, stone_delta INTO v_res
      FROM internal.reconcile_toggl_blocks(p_freeze_before, p_candidate_blocks, 'quarantine', p_today_iso);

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

CREATE OR REPLACE FUNCTION public.rpc_restore_backup(p_backup JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path=pg_catalog,pg_temp
AS $$
DECLARE
  v_at timestamptz; 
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

  IF v_acct.shop_revision<>1 OR EXISTS(SELECT FROM internal.shop_pending) OR v_acct.gate_initialized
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
  PERFORM setval('public.ledger_entries_id_seq',coalesce(v_max_id,1),v_max_id IS NOT NULL);
  v_exp_acct:=p_backup->'account_state';
  IF NOT EXISTS(SELECT FROM jsonb_array_elements(p_backup->'ledger_entries') WHERE value?'essence_delta')
   AND (coalesce((v_exp_acct->>'world_essence')::bigint,0)<>0 OR coalesce((v_exp_acct->>'sect_contribution')::bigint,0)<>0) THEN
    INSERT INTO public.ledger_entries(source,kind,effective_date,title,essence_delta,contribution_delta)
    SELECT 'sect','progression_opening',today,'رصيد التقدّم الافتتاحي',coalesce((v_exp_acct->>'world_essence')::bigint,0),
      coalesce((v_exp_acct->>'sect_contribution')::bigint,0) FROM internal.wave3_clock(v_at);
  END IF;
  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'voided_manual_entries', '[]'::jsonb))
  LOOP
    INSERT INTO public.voided_manual_entries (original_ledger_id, reversal_ledger_id, voided_at)
    VALUES ((v_rec ->> 'original_ledger_id')::BIGINT, (v_rec ->> 'reversal_ledger_id')::BIGINT, COALESCE((v_rec ->> 'voided_at')::TIMESTAMPTZ, v_at));
  END LOOP;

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

  FOR v_rec IN SELECT value FROM jsonb_array_elements(COALESCE(p_backup -> 'custom_rewards', '[]'::jsonb))
  LOOP
    INSERT INTO public.custom_rewards (id, title, description, cost_stones, cooldown_minutes, last_redeemed_at, is_archived, created_at)
    VALUES (
      (v_rec ->> 'id')::UUID, v_rec ->> 'title', v_rec ->> 'description', (v_rec ->> 'cost_stones')::INTEGER,
      COALESCE((v_rec ->> 'cooldown_minutes')::INTEGER, 0), NULLIF(v_rec ->> 'last_redeemed_at', '')::TIMESTAMPTZ,
      COALESCE((v_rec ->> 'is_archived')::BOOLEAN, false), COALESCE((v_rec ->> 'created_at')::TIMESTAMPTZ, v_at)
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
  IF v_acct.world_essence<>coalesce((v_exp_acct->>'world_essence')::bigint,0)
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
      tribulation_baseline_date = NULLIF(v_exp_acct ->> 'tribulation_baseline_date', '')::DATE,
      dao_heart_tribulation_debuff = COALESCE((v_exp_acct ->> 'dao_heart_tribulation_debuff')::NUMERIC, 0),
      dao_heart_tribulation_date = NULLIF(v_exp_acct ->> 'dao_heart_tribulation_date', '')::DATE,
      dao_heart_incense_bonus = COALESCE((v_exp_acct ->> 'dao_heart_incense_bonus')::NUMERIC, 0),
      dao_heart_incense_date = NULLIF(v_exp_acct ->> 'dao_heart_incense_date', '')::DATE,
      active_effects_json = COALESCE(v_exp_acct -> 'active_effects_json', '{}'::jsonb),
      updated_at = v_at
  WHERE id = 1;

  SELECT MAX(id) INTO v_max_id FROM public.ledger_entries;
  PERFORM setval(pg_get_serial_sequence('public.ledger_entries', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.settings_versions;
  PERFORM setval(pg_get_serial_sequence('public.settings_versions', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.audit_log;
  PERFORM setval(pg_get_serial_sequence('public.audit_log', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.breakthrough_chronicle;
  PERFORM setval(pg_get_serial_sequence('public.breakthrough_chronicle', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.pavilion_purchases;
  PERFORM setval(pg_get_serial_sequence('public.pavilion_purchases', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  SELECT MAX(id) INTO v_max_id FROM public.inner_world_upgrades;
  PERFORM setval(pg_get_serial_sequence('public.inner_world_upgrades', 'id'), COALESCE(v_max_id, 1), v_max_id IS NOT NULL);

  INSERT INTO public.audit_log (event_type, payload_json)
  VALUES ('backup_restored', jsonb_build_object('restored_at', v_at, 'exported_at', p_backup ->> 'exported_at'));

  PERFORM internal.shop_cutover(v_at);
  answer:=jsonb_build_object('status', 200, 'body', jsonb_build_object('restored', true));
  IF req_key IS NOT NULL THEN PERFORM internal.store_idempotency(req_key,'/api/backup/restore',req_digest,200,answer->'body'); END IF;
  RETURN answer;
END;
$$;
SET CONSTRAINTS ALL IMMEDIATE;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='internal' AND c.relkind='r'
      AND c.relname ~ '^(shop_|wave3_|inner_demon_)'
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

REVOKE INSERT,UPDATE,DELETE,TRUNCATE ON public.ledger_entries FROM service_role;
REVOKE UPDATE ON public.account_state FROM service_role;
GRANT UPDATE(tribulation_baseline_date,updated_at) ON public.account_state TO service_role;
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
  'public.rpc_restore_backup(JSONB)'
 ] LOOP
  ident:=sig::regprocedure;
  IF (SELECT count(*) FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname=split_part(split_part(sig,'(',1),'.',2))<>1
   THEN RAISE EXCEPTION 'RPC_OVERLOAD: %',sig; END IF;
  EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',ident);
  EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',ident);
 END LOOP;
END $$;
NOTIFY pgrst,'reload schema';
