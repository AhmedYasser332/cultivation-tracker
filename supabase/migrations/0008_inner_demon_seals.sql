-- Run in one transaction as postgres. Only the six checked wrappers expose private state.
DO $$ BEGIN PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write')); END $$;

CREATE TABLE internal.inner_demon_preferences (
  id smallint PRIMARY KEY CHECK(id=1), revision bigint NOT NULL DEFAULT 1,
  covenant_revision bigint NOT NULL DEFAULT 1,
  covenant boolean NOT NULL DEFAULT false, whisper boolean NOT NULL DEFAULT false
);
INSERT INTO internal.inner_demon_preferences(id) VALUES(1);
CREATE TABLE internal.inner_demon_leases (
  lease_hash text PRIMARY KEY, session_hash text NOT NULL REFERENCES public.sessions(token_hash) ON DELETE CASCADE,
  issued_at timestamptz NOT NULL, touched_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  CHECK(touched_at>=issued_at AND expires_at>touched_at
        AND expires_at<=touched_at+interval '3 minutes')
);
CREATE INDEX leases_expiry ON internal.inner_demon_leases(expires_at);
CREATE TABLE internal.inner_demon_habits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 1 AND 100),
  reasons jsonb NOT NULL DEFAULT '[]' CHECK(jsonb_typeof(reasons)='array' AND jsonb_array_length(reasons)<=20),
  tracked_at timestamptz NOT NULL, zone text NOT NULL,
  revision int NOT NULL DEFAULT 1 CHECK(revision>0),
  archived_at timestamptz CHECK(archived_at>=tracked_at)
);
CREATE TABLE internal.inner_demon_rules (
  habit_id uuid NOT NULL REFERENCES internal.inner_demon_habits, rev int NOT NULL CHECK(rev>0),
  starts_at timestamptz NOT NULL, config jsonb NOT NULL CHECK(jsonb_typeof(config)='object'),
  PRIMARY KEY(habit_id,rev), UNIQUE(habit_id,starts_at)
);
CREATE TABLE internal.inner_demon_milestones (
  habit_id uuid NOT NULL, rev int NOT NULL, day_no int NOT NULL CHECK(day_no BETWEEN 1 AND 36500),
  tier text NOT NULL CHECK(tier IN ('minor','major')),
  reward jsonb NOT NULL CHECK(jsonb_typeof(reward)='object'),
  PRIMARY KEY(habit_id,rev,day_no),
  FOREIGN KEY(habit_id,rev) REFERENCES internal.inner_demon_rules
);
CREATE TABLE internal.inner_demon_pending (
  target text PRIMARY KEY, base_rev bigint NOT NULL CHECK(base_rev>=0),
  candidate jsonb NOT NULL CHECK(jsonb_typeof(candidate)='object'),
  queued_at timestamptz NOT NULL, due_at timestamptz NOT NULL,
  CHECK(due_at=queued_at+interval '24 hours')
);
CREATE INDEX private_due ON internal.inner_demon_pending(due_at);
CREATE TABLE internal.inner_demon_streaks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), habit_id uuid NOT NULL REFERENCES internal.inner_demon_habits,
  streak_started_at timestamptz NOT NULL, ended_at timestamptz,
  end_kind text CHECK(end_kind IN ('relapse','archive')),
  CHECK((ended_at IS NULL)=(end_kind IS NULL)),
  CHECK(ended_at IS NULL OR ended_at>=streak_started_at),
  UNIQUE(habit_id,streak_started_at), UNIQUE(habit_id,id)
);
CREATE UNIQUE INDEX one_live_run ON internal.inner_demon_streaks(habit_id) WHERE ended_at IS NULL;
CREATE TABLE internal.inner_demon_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), habit_id uuid NOT NULL,
  streak_id uuid, rule_rev int NOT NULL,
  kind text NOT NULL CHECK(kind IN ('relapse','near','resist','offline_resist','salve','redemption')),
  occurred_at timestamptz NOT NULL, logged_at timestamptz NOT NULL,
  trigger_tag text CHECK(trigger_tag IN ('late','bored','stress','alone','scroll','study','other')),
  mood text CHECK(mood IN ('calm','tired','anxious','sad','angry','other')),
  note text CHECK(char_length(note)<=2000), percent smallint CHECK(percent BETWEEN 1 AND 100),
  payload jsonb NOT NULL DEFAULT '{}' CHECK(jsonb_typeof(payload)='object'),
  ledger_id bigint REFERENCES public.ledger_entries,
  wound_event_id uuid REFERENCES internal.inner_demon_events(id),
  CHECK ((kind IN ('salve','redemption'))=(wound_event_id IS NOT NULL)),
  CHECK (streak_id IS NOT NULL OR kind IN ('salve','redemption')),
  credited boolean NOT NULL DEFAULT false,
  heart_points smallint NOT NULL DEFAULT 0 CHECK(heart_points BETWEEN 0 AND 20),
  effective_date date NOT NULL,
  CHECK (CASE WHEN kind IN ('resist','offline_resist')
              THEN credited = (ledger_id IS NOT NULL OR heart_points>0)
              ELSE NOT credited AND heart_points=0 END),
  CHECK (kind<>'salve' OR ledger_id IS NOT NULL),
  CHECK(occurred_at<=logged_at),
  FOREIGN KEY(habit_id,streak_id) REFERENCES internal.inner_demon_streaks(habit_id,id),
  FOREIGN KEY(habit_id,rule_rev) REFERENCES internal.inner_demon_rules
);
CREATE INDEX events_calendar ON internal.inner_demon_events(habit_id,occurred_at DESC,id);
CREATE UNIQUE INDEX one_relapse ON internal.inner_demon_events(streak_id) WHERE kind='relapse';
CREATE UNIQUE INDEX event_financial_post ON internal.inner_demon_events(ledger_id)
  WHERE kind IN ('relapse','near','resist','offline_resist');
CREATE INDEX events_remap ON internal.inner_demon_events(streak_id,occurred_at);
CREATE INDEX heart_today ON internal.inner_demon_events(effective_date) INCLUDE (heart_points)
  WHERE credited AND kind IN ('resist','offline_resist');
CREATE INDEX crisis_occurred ON internal.inner_demon_events(habit_id,occurred_at) WHERE credited;
CREATE INDEX crisis_posted ON internal.inner_demon_events(habit_id,logged_at) WHERE credited;
CREATE TABLE internal.inner_demon_buckets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), habit_id uuid NOT NULL, streak_id uuid NOT NULL,
  day_no int NOT NULL CHECK(day_no>0), kind text NOT NULL CHECK(kind IN ('daily','minor','major')),
  rule_rev int NOT NULL, due_at timestamptz NOT NULL,
  qi int NOT NULL CHECK(qi>=0), stones int NOT NULL CHECK(stones>=0),
  essence int NOT NULL CHECK(essence>=0), contribution int NOT NULL CHECK(contribution>=0),
  record_bonus boolean NOT NULL DEFAULT false,
  claimed_at timestamptz, voided_at timestamptz, ledger_id bigint REFERENCES public.ledger_entries,
  CHECK (ledger_id IS NULL OR claimed_at IS NOT NULL),
  CHECK(claimed_at IS NULL OR claimed_at>=due_at),
  FOREIGN KEY(habit_id,streak_id) REFERENCES internal.inner_demon_streaks(habit_id,id),
  FOREIGN KEY(habit_id,rule_rev) REFERENCES internal.inner_demon_rules,
  UNIQUE(streak_id,day_no,kind)
);
CREATE INDEX pending_buckets ON internal.inner_demon_buckets(habit_id,due_at)
  WHERE claimed_at IS NULL AND voided_at IS NULL;
CREATE UNIQUE INDEX record_once ON internal.inner_demon_buckets(habit_id,day_no)
  WHERE record_bonus AND kind<>'daily' AND voided_at IS NULL;
CREATE TABLE internal.inner_demon_offsets (
  event_id uuid PRIMARY KEY REFERENCES internal.inner_demon_events,
  initial_qi bigint NOT NULL CHECK (initial_qi >= 0),
  initial_essence bigint NOT NULL CHECK (initial_essence >= 0),
  initial_contribution bigint NOT NULL CHECK (initial_contribution >= 0),
  qi bigint NOT NULL CHECK(qi>=0), essence bigint NOT NULL CHECK(essence>=0),
  contribution bigint NOT NULL CHECK(contribution>=0),
  CHECK (qi <= initial_qi AND essence <= initial_essence AND contribution <= initial_contribution)
);
CREATE INDEX buckets_correction ON internal.inner_demon_buckets(streak_id,due_at,id)
  WHERE voided_at IS NULL;
CREATE TABLE internal.inner_demon_bucket_settlements (
  bucket_id uuid PRIMARY KEY REFERENCES internal.inner_demon_buckets(id),
  minted_qi bigint NOT NULL CHECK(minted_qi>=0),
  minted_stones bigint NOT NULL CHECK(minted_stones>=0),
  minted_essence bigint NOT NULL CHECK(minted_essence>=0),
  minted_contribution bigint NOT NULL CHECK(minted_contribution>=0),
  reversed_by_event_id uuid REFERENCES internal.inner_demon_events(id)
);
CREATE TABLE internal.inner_demon_offset_apps (
  bucket_id uuid NOT NULL REFERENCES internal.inner_demon_bucket_settlements(bucket_id),
  offset_event_id uuid NOT NULL REFERENCES internal.inner_demon_offsets(event_id),
  qi bigint NOT NULL CHECK(qi>=0), essence bigint NOT NULL CHECK(essence>=0),
  contribution bigint NOT NULL CHECK(contribution>=0),
  reopened_by_event_id uuid REFERENCES internal.inner_demon_events(id),
  PRIMARY KEY(bucket_id,offset_event_id),
  CHECK(qi>0 OR essence>0 OR contribution>0)
);
CREATE INDEX apps_by_offset ON internal.inner_demon_offset_apps(offset_event_id,bucket_id);
CREATE TABLE internal.inner_demon_wounds (
  event_id uuid PRIMARY KEY REFERENCES internal.inner_demon_events,
  points numeric(5,2) NOT NULL CHECK(points>0 AND points<=25),
  remaining numeric(5,2) NOT NULL CHECK(remaining>=0 AND remaining<=points),
  starts_at timestamptz NOT NULL, expires_at timestamptz NOT NULL,
  quest_until timestamptz, quest_seconds int CHECK(quest_seconds BETWEEN 1800 AND 14400),
  heavy_min numeric NOT NULL CHECK(heavy_min>0),
  healed_at timestamptz, block_key text,
  CHECK(expires_at>starts_at AND (quest_until IS NULL OR quest_until>starts_at))
);
CREATE INDEX live_wounds ON internal.inner_demon_wounds(expires_at,quest_until) WHERE remaining>0;
CREATE TABLE internal.inner_demon_crises (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), habit_id uuid NOT NULL REFERENCES internal.inner_demon_habits,
  rule_rev int NOT NULL, started_at timestamptz NOT NULL, due_at timestamptz NOT NULL,
  state text NOT NULL CHECK(state IN ('running','completed','cancelled')),
  event_id uuid UNIQUE REFERENCES internal.inner_demon_events,
  CHECK(due_at-started_at BETWEEN interval '3 minutes' AND interval '30 minutes'),
  CHECK((state='completed')=(event_id IS NOT NULL)),
  FOREIGN KEY(habit_id,rule_rev) REFERENCES internal.inner_demon_rules
);
CREATE UNIQUE INDEX crisis_open ON internal.inner_demon_crises(habit_id) WHERE state='running';
CREATE UNIQUE INDEX salve_once_per_wound ON internal.inner_demon_events(ledger_id,wound_event_id)
  WHERE kind='salve';
CREATE TABLE internal.inner_demon_receipts (
  key text PRIMARY KEY CHECK(char_length(key) BETWEEN 8 AND 128),
  route text NOT NULL, params_hash text NOT NULL, status int NOT NULL CHECK(status BETWEEN 200 AND 299),
  receipt jsonb NOT NULL CHECK(jsonb_typeof(receipt)='object'),
  applied_at timestamptz NOT NULL DEFAULT now()
);


ALTER TABLE internal.inner_demon_events ADD CONSTRAINT event_shape CHECK (
  (kind='near')=(percent IS NOT NULL)
  AND (kind NOT IN ('near','relapse') OR (trigger_tag IS NOT NULL AND mood IS NOT NULL))
);
CREATE INDEX private_order_links ON internal.inner_demon_buckets(ledger_id)
  WHERE ledger_id IS NOT NULL;
CREATE INDEX private_rules_time ON internal.inner_demon_rules(habit_id,starts_at DESC);
CREATE INDEX private_running_deadline ON internal.inner_demon_crises(due_at)
  WHERE state='running';

CREATE INDEX leases_session ON internal.inner_demon_leases(session_hash);
CREATE INDEX unspent_offsets ON internal.inner_demon_offsets(event_id) WHERE qi+essence+contribution>0;
CREATE UNIQUE INDEX redemption_once ON internal.inner_demon_events(wound_event_id) WHERE kind='redemption';
CREATE INDEX bucket_progress ON internal.inner_demon_buckets(streak_id,day_no DESC) WHERE kind='daily';

CREATE FUNCTION internal.inner_demon_initial_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF (OLD.initial_qi,OLD.initial_essence,OLD.initial_contribution)
    IS DISTINCT FROM (NEW.initial_qi,NEW.initial_essence,NEW.initial_contribution) THEN
    RAISE EXCEPTION 'IMMUTABLE_OFFSET';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER immutable_initial BEFORE UPDATE ON internal.inner_demon_offsets
FOR EACH ROW EXECUTE FUNCTION internal.inner_demon_initial_guard();

CREATE FUNCTION internal.inner_demon_allocation_guard() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  k uuid; col text:=TG_ARGV[0]; b internal.inner_demon_buckets;
  s internal.inner_demon_bucket_settlements; a record;
BEGIN
  FOR k IN SELECT DISTINCT x FROM unnest(ARRAY[(to_jsonb(OLD)->>col)::uuid,(to_jsonb(NEW)->>col)::uuid]) x
    WHERE x IS NOT NULL LOOP
    SELECT * INTO b FROM internal.inner_demon_buckets WHERE id=k;
    IF NOT FOUND THEN CONTINUE; END IF;
    SELECT * INTO s FROM internal.inner_demon_bucket_settlements WHERE bucket_id=k;
    IF FOUND <> (b.claimed_at IS NOT NULL) THEN RAISE EXCEPTION 'SETTLEMENT_REQUIRED'; END IF;
    IF b.claimed_at IS NULL THEN CONTINUE; END IF;
    SELECT coalesce(sum(qi),0) q, coalesce(sum(essence),0) e, coalesce(sum(contribution),0) c,
      bool_or(reopened_by_event_id IS DISTINCT FROM s.reversed_by_event_id) invalid
    INTO a FROM internal.inner_demon_offset_apps WHERE bucket_id=k;
    IF a.invalid OR (b.voided_at IS NULL) <> (s.reversed_by_event_id IS NULL)
      OR (b.ledger_id IS NOT NULL) <> (s.minted_qi+s.minted_stones+s.minted_essence+s.minted_contribution>0)
      OR (b.qi,b.stones,b.essence,b.contribution) IS DISTINCT FROM
         (s.minted_qi+a.q,s.minted_stones,s.minted_essence+a.e,s.minted_contribution+a.c)
    THEN RAISE EXCEPTION 'INVALID_ALLOCATION'; END IF;
  END LOOP;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER check_buckets AFTER INSERT OR UPDATE OR DELETE ON internal.inner_demon_buckets
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION internal.inner_demon_allocation_guard('id');
CREATE CONSTRAINT TRIGGER check_bucket_settlements AFTER INSERT OR UPDATE OR DELETE ON internal.inner_demon_bucket_settlements
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION internal.inner_demon_allocation_guard('bucket_id');
CREATE CONSTRAINT TRIGGER check_offset_apps AFTER INSERT OR UPDATE OR DELETE ON internal.inner_demon_offset_apps
DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION internal.inner_demon_allocation_guard('bucket_id');

CREATE FUNCTION internal.inner_demon_check_carry() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM internal.inner_demon_offsets o
    LEFT JOIN internal.inner_demon_offset_apps a ON a.offset_event_id=o.event_id
    GROUP BY o.event_id
    HAVING o.initial_qi<>o.qi+coalesce(sum(a.qi) FILTER (WHERE a.reopened_by_event_id IS NULL),0)
      OR o.initial_essence<>o.essence+coalesce(sum(a.essence) FILTER (WHERE a.reopened_by_event_id IS NULL),0)
      OR o.initial_contribution<>o.contribution+coalesce(sum(a.contribution) FILTER (WHERE a.reopened_by_event_id IS NULL),0)
  ) THEN RAISE EXCEPTION 'INVALID_CARRY'; END IF;
END $$;

CREATE FUNCTION internal.inner_demon_require(p_session_hash text,p_lease_hash text,p_touch boolean) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz:=coalesce(nullif(current_setting('app.wave3_at',true),'')::timestamptz,clock_timestamp());
BEGIN
  PERFORM 1 FROM public.sessions s JOIN internal.inner_demon_leases l ON l.session_hash=s.token_hash
  WHERE s.token_hash=p_session_hash AND l.lease_hash=p_lease_hash AND s.expires_at>v_at AND l.expires_at>v_at
    AND l.touched_at>v_at-interval '3 minutes' AND l.issued_at>v_at-interval '1 hour' AND l.issued_at<=v_at
  FOR UPDATE OF s,l;
  IF NOT FOUND THEN RAISE insufficient_privilege; END IF;
  IF p_touch THEN
    UPDATE internal.inner_demon_leases SET touched_at=v_at,
      expires_at=least(v_at+interval '3 minutes',issued_at+interval '1 hour')
    WHERE session_hash=p_session_hash AND lease_hash=p_lease_hash;
  END IF;
END $$;

CREATE FUNCTION internal.inner_demon_vector(q numeric,s numeric,e numeric,c numeric) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT jsonb_build_object('qi',coalesce(q,0),'stones',coalesce(s,0),'essence',coalesce(e,0),'contribution',coalesce(c,0))
$$;

CREATE FUNCTION internal.inner_demon_reward(v jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT v-ARRAY['qi','stones','essence','contribution']='{}'
    AND internal.shop_number(v->'qi',0,5000) AND internal.shop_number(v->'stones',0,500)
    AND internal.shop_number(v->'essence',0,1000) AND internal.shop_number(v->'contribution',0,500)
$$;

CREATE FUNCTION internal.inner_demon_text(t text, lim int) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT char_length(btrim(t)) BETWEEN 1 AND lim AND t !~ '[[:cntrl:]]'
    AND t !~ U&'\062E\0644\0642|\0645\062E\0644\0648\0642|\062E\0627\0644\0642'
$$;

CREATE FUNCTION internal.inner_demon_validate(p_config jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE v jsonb:=p_config; m jsonb; last_day int:=0; money jsonb:=v->'savings';
BEGIN
  IF NOT coalesce(
    v-ARRAY['severity','daily','growth_rate','cap_mult','milestones','near_wound','crisis','savings',
      'record_bp','loss_qi','loss_stones','wound_points','wound_hours','quest_minutes','quest_hours','near_default','timer_minutes','crisis_limit','crisis_heart']='{}'
    AND v->>'severity' IN ('light','medium','heavy')
    AND internal.inner_demon_reward(v->'daily') AND internal.inner_demon_reward(v->'crisis')
    AND jsonb_typeof(v->'growth_rate')='number' AND (v->>'growth_rate')::numeric BETWEEN 1 AND 1.2
    AND mod((v->>'growth_rate')::numeric,0.0001)=0
    AND jsonb_typeof(v->'cap_mult')='number' AND (v->>'cap_mult')::numeric BETWEEN 1 AND 20
    AND mod((v->>'cap_mult')::numeric,0.01)=0
    AND jsonb_typeof(v->'near_wound')='boolean'
    AND jsonb_typeof(v->'milestones')='array' AND jsonb_array_length(v->'milestones')<=64
    AND internal.shop_number(v->'record_bp',0,10000)
    AND internal.shop_number(v->'loss_qi',1,50000)
    AND internal.shop_number(v->'loss_stones',1,5000)
    AND internal.shop_number(v->'wound_points',8,25)
    AND internal.shop_number(v->'wound_hours',1,168)
    AND internal.shop_number(v->'quest_minutes',30,240)
    AND internal.shop_number(v->'quest_hours',1,48)
    AND internal.shop_number(v->'near_default',1,100)
    AND internal.shop_number(v->'timer_minutes',3,30)
    AND internal.shop_number(v->'crisis_limit',1,14)
    AND internal.shop_number(v->'crisis_heart',0,20)
    AND (v->>'quest_hours')::int<=(v->>'wound_hours')::int
    AND (money='null' OR (money-ARRAY['currency','minorUnitsPerDay','minutesPerDay']='{}'
      AND money->>'currency'=ANY(string_to_array('AED AFN ALL AMD ANG AOA ARS AUD AWG AZN BAM BBD BDT BGN BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUC CUP CVE CZK DJF DKK DOP DZD EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HRK HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLL SOS SRD SSP STN SVC SYP SZL THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XDR XOF XPF XSU YER ZAR ZMW ZWL',' '))
      AND internal.shop_number(money->'minorUnitsPerDay',0,10000000)
      AND internal.shop_number(money->'minutesPerDay',0,1440))),false)
  THEN RAISE EXCEPTION 'INVALID_RULES'; END IF;
  FOR m IN SELECT value FROM jsonb_array_elements(v->'milestones') LOOP
    IF NOT coalesce(m-ARRAY['day','tier','reward']='{}' AND internal.shop_number(m->'day',last_day+1,36500)
      AND m->>'tier' IN ('minor','major') AND internal.inner_demon_reward(m->'reward')
      AND m->'reward'<>internal.inner_demon_vector(0,0,0,0)
      AND (m->>'tier'='major' OR (m#>>'{reward,contribution}')::int=0),false)
    THEN RAISE EXCEPTION 'INVALID_MILESTONE'; END IF;
    last_day:=(m->>'day')::int;
  END LOOP;
END $$;

CREATE FUNCTION internal.inner_demon_raised(a jsonb,b jsonb) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT EXISTS(SELECT FROM jsonb_each(b) WHERE value>a->key)
$$;

CREATE FUNCTION internal.inner_demon_looser(p_before jsonb,p_after jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE a jsonb:=p_before; b jsonb:=p_after; m jsonb; old jsonb; used int[]:='{}';
BEGIN
  IF internal.inner_demon_raised(a->'daily',b->'daily') OR internal.inner_demon_raised(a->'crisis',b->'crisis')
     OR EXISTS (SELECT FROM unnest(ARRAY['growth_rate','cap_mult','record_bp','crisis_limit','crisis_heart','quest_hours']) k
                WHERE b->k>a->k)
     OR EXISTS (SELECT FROM unnest(ARRAY['quest_minutes','timer_minutes','loss_qi','loss_stones','wound_points',
       'wound_hours','near_default','near_wound']) k WHERE b->k<a->k)
  THEN RETURN true; END IF;
  FOR m IN SELECT value FROM jsonb_array_elements(b->'milestones') LOOP
    SELECT value INTO old FROM jsonb_array_elements(a->'milestones') WHERE value->'day'=m->'day';
    IF NOT FOUND THEN
      SELECT value INTO old FROM jsonb_array_elements(a->'milestones') prev
      WHERE value->'day'<m->'day' AND NOT (value->>'day')::int=ANY(used)
        AND NOT EXISTS(SELECT FROM jsonb_array_elements(b->'milestones') n WHERE n.value->'day'=prev.value->'day')
        AND NOT internal.inner_demon_raised(value->'reward',m->'reward') ORDER BY value->'day' LIMIT 1;
    END IF;
    IF old IS NULL OR internal.inner_demon_raised(old->'reward',m->'reward') THEN RETURN true; END IF;
    used:=array_append(used,(old->>'day')::int);
  END LOOP;
  RETURN false;
END $$;

CREATE FUNCTION internal.inner_demon_append(h uuid,t timestamptz,v jsonb) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE r int;
BEGIN
  PERFORM internal.inner_demon_validate(v);
  IF EXISTS(SELECT FROM internal.inner_demon_rules WHERE habit_id=h
    AND config#>>'{savings,currency}'<>v#>>'{savings,currency}') THEN RAISE EXCEPTION 'CURRENCY'; END IF;
  SELECT coalesce(max(rev),0)+1 INTO r FROM internal.inner_demon_rules WHERE habit_id=h;
  INSERT INTO internal.inner_demon_rules VALUES(h,r,t,v);
  INSERT INTO internal.inner_demon_milestones
    SELECT h,r,(m->>'day')::int,m->>'tier',m->'reward' FROM jsonb_array_elements(v->'milestones') m;
END $$;

CREATE FUNCTION internal.inner_demon_promote(p_at timestamptz) RETURNS int
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE d internal.inner_demon_pending; n int:=0;
BEGIN
  FOR d IN SELECT * FROM internal.inner_demon_pending WHERE due_at<=p_at ORDER BY due_at,target FOR UPDATE LOOP
    IF d.target='covenant' THEN
      UPDATE internal.inner_demon_preferences SET covenant=false,covenant_revision=covenant_revision+1,revision=revision+1
      WHERE id=1 AND covenant AND covenant_revision=d.base_rev;
    ELSE
      UPDATE internal.inner_demon_habits SET revision=revision+1
      WHERE id=d.target::uuid AND archived_at IS NULL AND revision=d.base_rev;
      IF FOUND THEN PERFORM internal.inner_demon_append(d.target::uuid,d.due_at,d.candidate); END IF;
    END IF;
    IF FOUND THEN n:=n+1; END IF;
    DELETE FROM internal.inner_demon_pending WHERE target=d.target;
  END LOOP;
  RETURN n;
END $$;

CREATE FUNCTION internal.inner_demon_mult(d int,rate numeric,cap numeric) RETURNS numeric
LANGUAGE plpgsql IMMUTABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE cutoff int;
BEGIN
  IF rate=1 OR cap=1 THEN RETURN 1; END IF;
  cutoff:=ceil(ln(cap)/ln(rate))::int;
  IF d-1>cutoff THEN RETURN cap; END IF;
  RETURN least(cap,power(rate::numeric(40,32),d-1));
END $$;

CREATE FUNCTION internal.inner_demon_accrue(p_habit_id uuid,p_at timestamptz) RETURNS int
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE s internal.inner_demon_streaks; first_day int; last_day int; n int:=0; added int;
BEGIN
  FOR s IN SELECT * FROM internal.inner_demon_streaks WHERE habit_id=p_habit_id AND streak_started_at<p_at
      ORDER BY streak_started_at LOOP
    last_day:=floor(extract(epoch FROM (least(p_at,s.ended_at)-s.streak_started_at))/86400);
    SELECT coalesce(max(day_no),0)+1 INTO first_day FROM internal.inner_demon_buckets WHERE streak_id=s.id AND kind='daily';
    WHILE first_day<=last_day LOOP
      WITH days AS MATERIALIZED (
        SELECT d,instant,r.rev,r.config FROM generate_series(first_day,least(first_day+999,last_day)) d
        CROSS JOIN LATERAL (SELECT s.streak_started_at+d*interval '24 hours' instant) tm
        CROSS JOIN LATERAL (SELECT rev,config FROM internal.inner_demon_rules WHERE habit_id=p_habit_id
          AND starts_at<=instant ORDER BY starts_at DESC LIMIT 1) r
      ), awards AS MATERIALIZED (
        SELECT d,instant,rev,'daily' tier,config->'daily' reward,false bonus,
          internal.inner_demon_mult(d,(config->>'growth_rate')::numeric,(config->>'cap_mult')::numeric) mult
        FROM days
        UNION ALL
        SELECT d,instant,r.rev,m.tier,m.reward,fresh,
          1+CASE WHEN fresh THEN (config->>'record_bp')::numeric/10000 ELSE 0 END
        FROM days r JOIN internal.inner_demon_milestones m ON m.habit_id=p_habit_id AND m.rev=r.rev AND m.day_no=d
        CROSS JOIN LATERAL (SELECT NOT EXISTS (SELECT FROM internal.inner_demon_buckets b
          WHERE b.habit_id=p_habit_id AND b.day_no=d AND b.kind<>'daily' AND b.record_bonus AND b.voided_at IS NULL) fresh) f
      )
      INSERT INTO internal.inner_demon_buckets(habit_id,streak_id,day_no,kind,rule_rev,due_at,qi,stones,essence,contribution,record_bonus)
      SELECT p_habit_id,s.id,d,tier,rev,instant,round((reward->>'qi')::numeric*mult),round((reward->>'stones')::numeric*mult),
        round((reward->>'essence')::numeric*mult),round((reward->>'contribution')::numeric*mult),bonus
      FROM awards ORDER BY d,tier ON CONFLICT(streak_id,day_no,kind) DO NOTHING;
      GET DIAGNOSTICS added=ROW_COUNT;
      n:=n+added;
      first_day:=first_day+1000;
    END LOOP;
  END LOOP;
  RETURN n;
END $$;

-- Evaluate rule intervals including a due draft without materializing days or writing on public reads.
CREATE FUNCTION internal.inner_demon_summary(p_at timestamptz) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH policies AS (
    SELECT habit_id,starts_at,config FROM internal.inner_demon_rules
    UNION ALL
    SELECT h.id,p.due_at,p.candidate FROM internal.inner_demon_pending p
      JOIN internal.inner_demon_habits h ON h.id::text=p.target AND h.revision=p.base_rev WHERE p.due_at<=p_at
  ), windows AS (
    SELECT *,lead(starts_at) OVER(PARTITION BY habit_id ORDER BY starts_at) until_at FROM policies
  ), next_days AS (
    SELECT s.*,coalesce((SELECT max(day_no) FROM internal.inner_demon_buckets b
      WHERE b.streak_id=s.id AND kind='daily'),0)+1 next_day
    FROM internal.inner_demon_streaks s
  ), times AS (
    SELECT min(due_at) due FROM internal.inner_demon_buckets
      WHERE claimed_at IS NULL AND voided_at IS NULL AND qi+stones+essence+contribution>0
    UNION ALL
    SELECT s.streak_started_at+candidate*interval '24 hours' FROM next_days s JOIN windows w USING(habit_id)
    CROSS JOIN LATERAL (SELECT greatest(s.next_day,ceil(extract(epoch FROM (w.starts_at-s.streak_started_at))/86400)::int) d) lo
    CROSS JOIN LATERAL (
      SELECT d candidate WHERE config->'daily'<>internal.inner_demon_vector(0,0,0,0)
      UNION ALL
      SELECT (m->>'day')::int FROM jsonb_array_elements(config->'milestones') m
        WHERE (m->>'day')::int>=d AND config->'daily'=internal.inner_demon_vector(0,0,0,0)
    ) x
    WHERE s.streak_started_at+candidate*interval '24 hours'<=least(p_at,s.ended_at)
      AND (w.until_at IS NULL OR s.streak_started_at+candidate*interval '24 hours'<w.until_at)
  )
  SELECT jsonb_build_object('sealPendingHint',min(due) IS NOT NULL,'sealWhisperDue',
    coalesce((SELECT whisper FROM internal.inner_demon_preferences WHERE id=1) AND min(due)<p_at-interval '24 hours',false))
  FROM times
$$;

CREATE FUNCTION internal.inner_demon_post(t timestamptz,label text,q bigint,s bigint,e bigint,c bigint) RETURNS bigint
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE lid bigint;
BEGIN
  INSERT INTO public.ledger_entries(source,kind,effective_date,title,qi_delta,stone_delta,credit_delta,
    essence_delta,contribution_delta,metadata_json,created_at)
  SELECT 'tribulation','inner_balance',today,label,q,s,0,e,c,'{}',t FROM internal.wave3_clock(t)
  RETURNING id INTO lid;
  RETURN lid;
END $$;

CREATE FUNCTION internal.inner_demon_claim(p_selection jsonb,p_at timestamptz) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  h uuid:=(p_selection->>'habitId')::uuid; cutoff timestamptz:=least(p_at,(p_selection->>'through')::timestamptz);
  b internal.inner_demon_buckets; debt internal.inner_demon_offsets; lid bigint; n int:=0;
  q bigint:=0; st bigint:=0; e bigint:=0; c bigint:=0; aq bigint:=0; ae bigint:=0; ac bigint:=0;
  dq bigint; de bigint; dc bigint;
BEGIN
  IF p_selection->'attest' IS DISTINCT FROM 'true'::jsonb OR NOT p_selection?'habitId'
     OR p_selection->>'through' IS NULL THEN RAISE EXCEPTION 'INVALID_SELECTION'; END IF;
  PERFORM internal.inner_demon_accrue(id,cutoff) FROM internal.inner_demon_habits WHERE h IS NULL OR id=h ORDER BY id;
  FOR b IN SELECT x.* FROM internal.inner_demon_buckets x JOIN internal.inner_demon_streaks r ON x.streak_id=r.id
    WHERE (h IS NULL OR x.habit_id=h) AND x.due_at<=cutoff AND x.voided_at IS NULL AND x.claimed_at IS NULL
    ORDER BY x.habit_id,r.streak_started_at,x.day_no,x.kind,x.id FOR UPDATE OF x LOOP
    n:=n+1;
    UPDATE internal.inner_demon_buckets SET claimed_at=p_at WHERE id=b.id AND claimed_at IS NULL;
    INSERT INTO internal.inner_demon_bucket_settlements VALUES(b.id,b.qi,b.stones,b.essence,b.contribution,NULL);
    FOR debt IN SELECT o.* FROM internal.inner_demon_offsets o JOIN internal.inner_demon_events ev ON ev.id=o.event_id
      WHERE o.qi+o.essence+o.contribution>0 ORDER BY ev.logged_at,o.event_id FOR UPDATE OF o LOOP
      EXIT WHEN b.qi+b.essence+b.contribution=0;
      dq:=least(b.qi,debt.qi); de:=least(b.essence,debt.essence); dc:=least(b.contribution,debt.contribution);
      CONTINUE WHEN dq+de+dc=0;
      INSERT INTO internal.inner_demon_offset_apps VALUES(b.id,debt.event_id,dq,de,dc,NULL);
      UPDATE internal.inner_demon_offsets SET qi=qi-dq,essence=essence-de,contribution=contribution-dc WHERE event_id=debt.event_id;
      aq:=aq+dq; ae:=ae+de; ac:=ac+dc;
      b.qi:=b.qi-dq; b.essence:=b.essence-de; b.contribution:=b.contribution-dc;
    END LOOP;
    UPDATE internal.inner_demon_bucket_settlements SET minted_qi=b.qi,minted_essence=b.essence,
      minted_contribution=b.contribution WHERE bucket_id=b.id
      AND (minted_qi,minted_essence,minted_contribution)<>(b.qi,b.essence,b.contribution);
    q:=q+b.qi; st:=st+b.stones; e:=e+b.essence; c:=c+b.contribution;
  END LOOP;
  IF q+st+e+c>0 THEN
    lid:=internal.inner_demon_post(p_at,'ثبات ختم داخلي',q,st,e,c);
    UPDATE internal.inner_demon_buckets x SET ledger_id=lid FROM internal.inner_demon_bucket_settlements s
    WHERE x.id=s.bucket_id AND x.claimed_at=p_at AND x.ledger_id IS NULL AND x.voided_at IS NULL
      AND s.minted_qi+s.minted_stones+s.minted_essence+s.minted_contribution>0;
    IF NOT EXISTS(SELECT FROM internal.inner_demon_bucket_settlements s JOIN internal.inner_demon_buckets x ON x.id=s.bucket_id
      WHERE x.ledger_id=lid HAVING (q,st,e,c)=(sum(s.minted_qi),sum(s.minted_stones),sum(s.minted_essence),sum(s.minted_contribution)))
    THEN RAISE EXCEPTION 'CLAIM_POSTING_MISMATCH'; END IF;
  END IF;
  PERFORM internal.inner_demon_check_carry();
  RETURN jsonb_build_object('paid',internal.inner_demon_vector(q,st,e,c),'bucketCount',n,
    'appliedOffsets',internal.inner_demon_vector(aq,0,ae,ac));
END $$;

CREATE OR REPLACE FUNCTION internal.inner_demon_wound(p_at timestamptz) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT least(25,coalesce(sum(remaining),0)) FROM internal.inner_demon_wounds
    WHERE starts_at<=p_at AND expires_at>p_at AND remaining>0
$$;
CREATE FUNCTION internal.inner_demon_heart_bonus(p_today date) RETURNS numeric
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  SELECT least(20,coalesce(sum(heart_points),0)) FROM internal.inner_demon_events
    WHERE effective_date=p_today AND credited AND kind IN ('resist','offline_resist')
$$;

CREATE FUNCTION internal.inner_demon_healing_event(wid uuid,t timestamptz,k text,lid bigint) RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  INSERT INTO internal.inner_demon_events(habit_id,streak_id,rule_rev,kind,occurred_at,logged_at,wound_event_id,ledger_id,effective_date)
  SELECT e.habit_id,s.id,r.rev,k,t,t,wid,lid,c.today FROM internal.inner_demon_events e
    CROSS JOIN internal.wave3_clock(t) c
    CROSS JOIN LATERAL (SELECT rev FROM internal.inner_demon_rules WHERE habit_id=e.habit_id AND starts_at<=t
      ORDER BY starts_at DESC LIMIT 1) r
    LEFT JOIN internal.inner_demon_streaks s ON s.habit_id=e.habit_id AND s.ended_at IS NULL
  WHERE e.id=wid;
  IF NOT FOUND THEN RAISE EXCEPTION 'WOUND_SOURCE'; END IF;
END $$;

CREATE OR REPLACE FUNCTION internal.inner_demon_redeem(p_at timestamptz) RETURNS int
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE hit record; n int:=0;
BEGIN
  FOR hit IN SELECT w.event_id,proof.block_key FROM internal.inner_demon_wounds w
    CROSS JOIN LATERAL (
      SELECT p.block_key FROM internal.wave3_focus_proof p JOIN public.seclusion_blocks sb
        ON sb.block_key=p.block_key AND sb.is_active
      WHERE p.start_at>=w.starts_at AND p.end_at<=w.quest_until AND p.end_at<=p_at
        AND p.min_weight>=w.heavy_min AND p.heavy_contiguous_seconds>=w.quest_seconds
        AND NOT EXISTS(SELECT FROM public.toggl_quarantine q WHERE q.status='pending'
          AND q.toggl_entry_id=ANY(sb.constituent_entry_ids))
      ORDER BY p.heavy_contiguous_seconds DESC,p.end_at,p.block_key LIMIT 1
    ) proof WHERE w.remaining>0 AND w.quest_until IS NOT NULL ORDER BY w.event_id LOOP
    UPDATE internal.inner_demon_wounds SET remaining=0,healed_at=p_at,block_key=hit.block_key
      WHERE event_id=hit.event_id AND remaining>0;
    IF FOUND THEN
      PERFORM internal.inner_demon_healing_event(hit.event_id,p_at,'redemption',NULL);
      n:=n+1;
    END IF;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION internal.inner_demon_heal(p_points numeric,p_at timestamptz,p_ledger_id bigint) RETURNS int
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE wid uuid; n int:=0;
BEGIN
  IF NOT EXISTS(SELECT FROM internal.shop_orders o CROSS JOIN LATERAL jsonb_array_elements(o.resolved->'resolved') x
    WHERE o.ledger_id=p_ledger_id AND o.purchased_at=p_at AND x->>'kind'='heal_heart_strain'
      AND (x->>'points')::numeric=p_points) THEN RAISE EXCEPTION 'INVALID_SALVE'; END IF;
  FOR wid IN UPDATE internal.inner_demon_wounds w SET remaining=greatest(0,remaining-p_points),
      healed_at=CASE WHEN remaining<=p_points THEN p_at END
    WHERE starts_at<=p_at AND expires_at>p_at AND remaining>0 AND NOT EXISTS(
      SELECT FROM internal.inner_demon_events e WHERE e.kind='salve' AND e.ledger_id=p_ledger_id AND e.wound_event_id=w.event_id)
    RETURNING event_id LOOP
    PERFORM internal.inner_demon_healing_event(wid,p_at,'salve',p_ledger_id);
    n:=n+1;
  END LOOP;
  RETURN n;
END $$;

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
  v_eff := LEAST(100, GREATEST(0, COALESCE(p_acct.dao_heart_score, 0) - v_debuff + v_incense + internal.inner_demon_heart_bonus(p_today_iso)));
  effective_score := ROUND(v_eff, 2);

  IF v_eff <= v_floor OR v_floor >= 100 OR v_max_bonus <= 0 THEN
    effective_bonus_pct := 0;
  ELSE
    effective_bonus_pct := ROUND(((v_eff - v_floor) / (100 - v_floor)) * v_max_bonus, 2);
  END IF;

  RETURN NEXT;
END;
$$;

CREATE FUNCTION internal.inner_demon_instant(raw_time text,zone_name text,offset_minutes int) RETURNS timestamptz
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE t timestamptz:=raw_time::timestamptz;
BEGIN
  IF t IS NULL OR offset_minutes IS NULL OR raw_time !~ 'T.*(Z|[+-][0-9]{2}:[0-9]{2})$'
     OR offset_minutes NOT BETWEEN -840 AND 840
     OR (t AT TIME ZONE zone_name) IS DISTINCT FROM
        ((t AT TIME ZONE 'UTC')+make_interval(mins=>offset_minutes))
     OR (raw_time !~ 'Z$' AND raw_time::timestamp<>(t AT TIME ZONE zone_name))
  THEN RAISE EXCEPTION 'OFFSET'; END IF;
  RETURN t;
END $$;

CREATE FUNCTION internal.inner_demon_penalty(p_command jsonb,p_at timestamptz,p_apply boolean) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  v jsonb:=p_command->'value'; reset_run boolean:=v->>'kind'='relapse';
  h internal.inner_demon_habits; run internal.inner_demon_streaks; r internal.inner_demon_rules;
  a public.account_state; cfg jsonb; c record; dh record; t timestamptz; factor numeric; floor_q bigint; available bigint;
  loss_q bigint; loss_s bigint; points numeric; deadline timestamptz; expiry timestamptz;
  minted record; actual record; dq bigint; de bigint; gross jsonb; reopened jsonb; carry jsonb; affected jsonb;
  offsets jsonb; preview jsonb; digest text; eid uuid; lid bigint; next_run uuid; invalid_ids uuid[]; reversed_ids uuid[];
  neutral jsonb:='{"credits":0,"committed":0}'; rev1 int;
BEGIN
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id=(v->>'habitId')::uuid AND archived_at IS NULL;
  SELECT * INTO STRICT run FROM internal.inner_demon_streaks WHERE habit_id=h.id AND ended_at IS NULL;
  t:=internal.inner_demon_instant(v->>'occurredAt',h.zone,(v->>'offsetMinutes')::int);
  IF t>p_at OR t<run.streak_started_at OR (t=run.streak_started_at AND (reset_run OR t>h.tracked_at))
    OR v->>'kind' NOT IN ('near','relapse') OR (NOT reset_run AND NOT internal.shop_number(v->'percent',1,100))
  THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;
  SELECT * INTO STRICT r FROM internal.inner_demon_rules WHERE habit_id=h.id AND starts_at<=t ORDER BY starts_at DESC LIMIT 1;
  SELECT * INTO a FROM public.account_state WHERE id=1;
  SELECT * INTO c FROM internal.wave3_clock(p_at);
  SELECT config_json INTO cfg FROM public.settings_versions ORDER BY version_num DESC LIMIT 1;
  SELECT * INTO dh FROM internal.compute_effective_dao_heart(a,cfg,c.today);
  SELECT floor_qi INTO floor_q FROM internal.wave3_gap(a.current_realm_rank,coalesce((cfg#>>'{progression,realm_pacing_scale}')::numeric,1));
  available:=greatest(0,a.cumulative_qi-floor_q);
  factor:=CASE WHEN reset_run THEN 1 ELSE (v->>'percent')::numeric/100 END;
  loss_q:=least(available,round((r.config->>'loss_qi')::numeric*factor));
  loss_s:=round((r.config->>'loss_stones')::numeric*factor);
  points:=CASE WHEN reset_run OR (v->>'wound')::boolean THEN (r.config->>'wound_points')::numeric*factor ELSE 0 END;
  IF points>0 THEN expiry:=t+make_interval(hours=>(r.config->>'wound_hours')::int); END IF;
  IF reset_run THEN deadline:=t+make_interval(hours=>(r.config->>'quest_hours')::int); END IF;

  SELECT internal.inner_demon_vector(sum(b.qi),sum(b.stones),sum(b.essence),sum(b.contribution)),
    jsonb_agg(jsonb_build_array(b,s,(SELECT jsonb_agg(x ORDER BY x.offset_event_id)
      FROM internal.inner_demon_offset_apps x WHERE x.bucket_id=b.id)) ORDER BY b.id)
  INTO gross,affected FROM internal.inner_demon_buckets b
    LEFT JOIN internal.inner_demon_bucket_settlements s ON s.bucket_id=b.id
    WHERE reset_run AND b.streak_id=run.id AND b.due_at>t AND b.voided_at IS NULL;
  SELECT coalesce(sum(s.minted_qi),0) q,coalesce(sum(s.minted_stones),0) st,
    coalesce(sum(s.minted_essence),0) e,coalesce(sum(s.minted_contribution),0) con
  INTO minted FROM internal.inner_demon_buckets b JOIN internal.inner_demon_bucket_settlements s ON s.bucket_id=b.id
    WHERE reset_run AND b.streak_id=run.id AND b.due_at>t AND b.voided_at IS NULL AND s.reversed_by_event_id IS NULL;
  SELECT internal.inner_demon_vector(sum(x.qi),0,sum(x.essence),sum(x.contribution)) INTO reopened
    FROM internal.inner_demon_buckets b JOIN internal.inner_demon_offset_apps x ON x.bucket_id=b.id
    WHERE reset_run AND b.streak_id=run.id AND b.due_at>t AND b.voided_at IS NULL AND x.reopened_by_event_id IS NULL;
  SELECT jsonb_agg(o ORDER BY event_id) INTO offsets FROM internal.inner_demon_offsets o WHERE qi+essence+contribution>0;
  dq:=least(minted.q,available-loss_q); de:=least(minted.e,a.world_essence);
  carry:=internal.inner_demon_vector(minted.q-dq,0,minted.e-de,minted.con);
  preview:=jsonb_build_object(
    'configured',internal.inner_demon_vector((r.config->>'loss_qi')::int,(r.config->>'loss_stones')::int,0,0),
    'scaled',internal.inner_demon_vector(round((r.config->>'loss_qi')::numeric*factor),loss_s,0,0),
    'floorQi',floor_q,'loss',neutral||internal.inner_demon_vector(-loss_q,-loss_s,0,0),
    'reversal',neutral||internal.inner_demon_vector(-dq,-minted.st,-de,0),'carry',carry,'reopened',reopened,
    'voided',gross,'afterQi',a.cumulative_qi-loss_q-dq,'afterStones',a.stone_balance-loss_s-minted.st,
    'wound',points,'expiresAt',expiry,'questUntil',deadline,'newStart',CASE WHEN reset_run THEN t ELSE run.streak_started_at END);
  digest:=internal.wave3_digest(jsonb_build_array(v-'expectedRev',h.revision,run.id,r.rev,r.config,a.current_realm_rank,
    a.cumulative_qi,a.stone_balance,a.world_essence,a.sect_contribution,a.sect_committed,a.credit_balance,
    a.effects_revision,affected,offsets,dh,internal.inner_demon_wound(p_at),internal.inner_demon_heart_bonus(c.today),c.today,preview));
  preview:=preview||jsonb_build_object('digest',digest);
  IF (p_apply AND digest IS DISTINCT FROM p_command->>'digest') OR h.revision IS DISTINCT FROM (v->>'expectedRev')::int THEN
    RAISE SQLSTATE 'PT409' USING MESSAGE=jsonb_build_object('error','PREVIEW_CHANGED','preview',preview,'revision',h.revision)::text;
  END IF;
  IF NOT p_apply THEN RETURN preview; END IF;

  IF reset_run THEN PERFORM internal.inner_demon_accrue(h.id,t); END IF;
  INSERT INTO internal.inner_demon_events(habit_id,streak_id,rule_rev,kind,occurred_at,logged_at,
    trigger_tag,mood,note,percent,payload,effective_date)
  VALUES(h.id,run.id,r.rev,v->>'kind',t,p_at,v->>'trigger',v->>'mood',v->>'note',(v->>'percent')::int,preview,c.today)
  RETURNING id INTO eid;
  IF reset_run THEN
    WITH invalid AS (
      UPDATE internal.inner_demon_buckets SET voided_at=p_at WHERE streak_id=run.id AND due_at>t AND voided_at IS NULL
      RETURNING id,claimed_at
    ) SELECT array_agg(id) INTO invalid_ids FROM invalid WHERE claimed_at IS NOT NULL;
    WITH reversed AS (
      UPDATE internal.inner_demon_bucket_settlements SET reversed_by_event_id=eid
      WHERE bucket_id=ANY(invalid_ids) AND reversed_by_event_id IS NULL RETURNING *
    ) SELECT array_agg(bucket_id) ids,coalesce(sum(minted_qi),0) q,coalesce(sum(minted_stones),0) st,
      coalesce(sum(minted_essence),0) e,coalesce(sum(minted_contribution),0) con INTO actual FROM reversed;
    reversed_ids:=actual.ids;
    IF cardinality(reversed_ids) IS DISTINCT FROM cardinality(invalid_ids)
      OR (actual.q,actual.st,actual.e,actual.con) IS DISTINCT FROM (minted.q,minted.st,minted.e,minted.con)
    THEN RAISE EXCEPTION 'CORRECTION_MISMATCH'; END IF;
    WITH restored AS (
      UPDATE internal.inner_demon_offset_apps SET reopened_by_event_id=eid
      WHERE bucket_id=ANY(reversed_ids) AND reopened_by_event_id IS NULL RETURNING offset_event_id,qi,essence,contribution
    ), totals AS (SELECT offset_event_id,sum(qi) q,sum(essence) e,sum(contribution) con FROM restored GROUP BY offset_event_id)
    UPDATE internal.inner_demon_offsets o SET qi=o.qi+x.q,essence=o.essence+x.e,contribution=o.contribution+x.con
      FROM totals x WHERE o.event_id=x.offset_event_id;
    IF actual.q>dq OR actual.e>de OR actual.con>0 THEN
      INSERT INTO internal.inner_demon_offsets VALUES(eid,actual.q-dq,actual.e-de,actual.con,actual.q-dq,actual.e-de,actual.con);
    END IF;
    PERFORM internal.inner_demon_check_carry();
    UPDATE internal.inner_demon_streaks SET ended_at=t,end_kind='relapse' WHERE id=run.id AND ended_at IS NULL;
    INSERT INTO internal.inner_demon_streaks(habit_id,streak_started_at) VALUES(h.id,t) RETURNING id INTO next_run;
    UPDATE internal.inner_demon_events SET streak_id=next_run WHERE streak_id=run.id AND occurred_at>=t
      AND kind IN ('near','resist','offline_resist','salve','redemption');
    UPDATE internal.inner_demon_crises SET state='cancelled' WHERE habit_id=h.id AND state='running' AND started_at<=t;
    PERFORM internal.inner_demon_accrue(h.id,p_at);
  END IF;
  lid:=internal.inner_demon_post(p_at,CASE WHEN reset_run THEN 'تصدّع ختم داخلي' ELSE 'إنذار انزلاق ختم' END,
    -loss_q-dq,(-loss_s-minted.st)::bigint,-de,0);
  UPDATE internal.inner_demon_events SET ledger_id=lid WHERE id=eid;
  IF points>0 THEN
    INSERT INTO internal.inner_demon_wounds(event_id,points,remaining,starts_at,expires_at,quest_until,quest_seconds,heavy_min)
    VALUES(eid,points,points,t,expiry,deadline,CASE WHEN reset_run THEN (r.config->>'quest_minutes')::int*60 END,
      coalesce((cfg#>>'{sect,heavy_project_min_weight}')::numeric,2));
  END IF;
  IF reset_run THEN PERFORM internal.inner_demon_redeem(p_at); END IF;
  UPDATE internal.inner_demon_habits SET revision=revision+1 WHERE id=h.id RETURNING revision INTO rev1;
  UPDATE internal.inner_demon_pending SET base_rev=rev1 WHERE target=h.id::text AND base_rev=h.revision;
  RETURN jsonb_build_object('applied',preview,'revision',rev1);
END $$;

CREATE FUNCTION internal.inner_demon_crisis(p_command jsonb,p_at timestamptz) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  op text:=p_command->>'op'; hid uuid:=(p_command->>'habitId')::uuid; timer internal.inner_demon_crises;
  h internal.inner_demon_habits; run internal.inner_demon_streaks; r internal.inner_demon_rules;
  active_cfg jsonb; t timestamptz:=p_at; duration interval; occurred_week date; posted_week date;
  slots int; posted int; occurred int; paid jsonb:=internal.inner_demon_vector(0,0,0,0);
  heart int:=0; lid bigint; eid uuid; result_state text:='completed'; granted boolean:=false;
BEGIN
  IF op IN ('finish','cancelTimer') THEN
    SELECT * INTO timer FROM internal.inner_demon_crises WHERE id=(p_command->>'crisisId')::uuid AND state='running' FOR UPDATE;
    IF NOT FOUND OR (op='finish' AND p_at<timer.due_at) THEN RAISE SQLSTATE 'PT410'; END IF;
    hid:=timer.habit_id;
  ELSIF op='resisted' THEN
    t:=(p_command->>'occurredAt')::timestamptz;
    IF p_command->'attest' IS DISTINCT FROM 'true'::jsonb OR t IS NULL OR t>p_at OR t<p_at-interval '168 hours'
      OR p_command->>'occurredAt' !~ 'T.*(Z|[+-][0-9]{2}:[0-9]{2})$'
    THEN RAISE EXCEPTION 'INVALID_TIME'; END IF;
  ELSIF op<>'start' THEN RAISE EXCEPTION 'INVALID_OP'; END IF;
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id=hid AND archived_at IS NULL;
  SELECT * INTO STRICT run FROM internal.inner_demon_streaks WHERE habit_id=hid AND ended_at IS NULL AND streak_started_at<=t;
  SELECT config INTO active_cfg FROM internal.inner_demon_rules WHERE habit_id=hid AND starts_at<=p_at ORDER BY starts_at DESC LIMIT 1;
  SELECT * INTO STRICT r FROM internal.inner_demon_rules WHERE habit_id=hid AND starts_at<=coalesce(timer.started_at,t)
    ORDER BY starts_at DESC LIMIT 1;
  duration:=make_interval(mins=>(r.config->>'timer_minutes')::int);
  IF op='start' THEN
    INSERT INTO internal.inner_demon_crises(habit_id,rule_rev,started_at,due_at,state)
      VALUES(hid,r.rev,p_at,p_at+duration,'running') RETURNING * INTO timer;
    RETURN jsonb_build_object('id',timer.id,'startedAt',p_at,'dueAt',timer.due_at,'serverNow',p_at,'state','running');
  END IF;
  IF op='resisted' AND ((p_command->>'occurredAt' !~ 'Z$' AND
      (p_command->>'occurredAt')::timestamp<>t AT TIME ZONE h.zone)
    OR EXISTS(SELECT FROM internal.inner_demon_crises WHERE habit_id=hid AND state='running'
      AND t>=started_at AND t-duration<due_at)) THEN RAISE SQLSTATE 'PT410'; END IF;
  IF op<>'cancelTimer' AND EXISTS(SELECT FROM internal.inner_demon_events WHERE habit_id=hid
    AND kind IN ('resist','offline_resist') AND occurred_at>t-duration AND occurred_at<t+duration AND (credited OR occurred_at=t))
  THEN RAISE SQLSTATE 'PT410'; END IF;

  occurred_week:=date_trunc('week',t AT TIME ZONE h.zone)::date;
  posted_week:=date_trunc('week',p_at AT TIME ZONE h.zone)::date;
  slots:=least((r.config->>'crisis_limit')::int,(active_cfg->>'crisis_limit')::int);
  SELECT count(*) INTO occurred FROM internal.inner_demon_events WHERE habit_id=hid AND credited
    AND occurred_at>=occurred_week::timestamp AT TIME ZONE h.zone
    AND occurred_at<(occurred_week+7)::timestamp AT TIME ZONE h.zone;
  SELECT count(*) INTO posted FROM internal.inner_demon_events WHERE habit_id=hid AND credited
    AND logged_at>=posted_week::timestamp AT TIME ZONE h.zone
    AND logged_at<(posted_week+7)::timestamp AT TIME ZONE h.zone;
  IF op='cancelTimer' THEN result_state:='cancelled';
  ELSE
    IF greatest(occurred,posted)<slots THEN
      paid:=r.config->'crisis'; heart:=(r.config->>'crisis_heart')::int;
      IF paid<>internal.inner_demon_vector(0,0,0,0) THEN
        lid:=internal.inner_demon_post(p_at,'صدّ هجمة داخلية',(paid->>'qi')::int,(paid->>'stones')::int,
          (paid->>'essence')::int,(paid->>'contribution')::int);
      END IF;
      granted:=lid IS NOT NULL OR heart>0;
    END IF;
    INSERT INTO internal.inner_demon_events(habit_id,streak_id,rule_rev,kind,occurred_at,logged_at,
      credited,heart_points,ledger_id,effective_date,payload)
    SELECT hid,run.id,r.rev,CASE WHEN op='resisted' THEN 'offline_resist' ELSE 'resist' END,t,p_at,
      granted,heart,lid,today,jsonb_build_object('paid',paid) FROM internal.wave3_clock(p_at) RETURNING id INTO eid;
  END IF;
  IF timer.id IS NOT NULL THEN
    UPDATE internal.inner_demon_crises SET state=result_state,event_id=eid WHERE id=timer.id AND state='running';
  END IF;
  RETURN jsonb_build_object('state',result_state,'credited',granted,'paid',paid,'heart',heart,
    'remainingThisWeek',greatest(0,slots-posted-granted::int));
END $$;

CREATE FUNCTION internal.inner_demon_stats(p_habit_id uuid,p_month date,p_at timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  h internal.inner_demon_habits; t timestamptz; today date; first_day date; grid date; first_tracked date; last_tracked date;
  calendar jsonb; metrics jsonb; summary jsonb; pending jsonb; oldest timestamptz; timer jsonb; rules jsonb;
BEGIN
  SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id=p_habit_id;
  t:=coalesce(h.archived_at,p_at); today:=(p_at AT TIME ZONE h.zone)::date;
  first_day:=date_trunc('month',coalesce(p_month,today)::timestamp)::date;
  grid:=first_day-extract(dow FROM first_day)::int;
  first_tracked:=(h.tracked_at AT TIME ZONE h.zone)::date;
  last_tracked:=(t AT TIME ZONE h.zone)::date;
  WITH counts AS (
    SELECT (occurred_at AT TIME ZONE h.zone)::date d,count(*) FILTER(WHERE kind='relapse') relapse,
      count(*) FILTER(WHERE kind='near') near_count,count(*) FILTER(WHERE kind IN ('resist','offline_resist')) resisted
    FROM internal.inner_demon_events WHERE habit_id=h.id GROUP BY 1
  ), dates AS (
    SELECT d,greatest(h.tracked_at,l) a,least(t,u) b,extract(epoch FROM (u-l)) duration
    FROM generate_series(0,last_tracked-first_tracked) i CROSS JOIN LATERAL (SELECT first_tracked+i d) day1
    CROSS JOIN LATERAL (SELECT d::timestamp AT TIME ZONE h.zone l,(d+1)::timestamp AT TIME ZONE h.zone u) bounds
    WHERE NOT EXISTS(SELECT FROM counts WHERE counts.d=day1.d AND relapse>0)
  ), schedule AS (
    SELECT starts_at,lead(starts_at,1,t) OVER(ORDER BY starts_at) ends_at,config->'savings' money
    FROM internal.inner_demon_rules WHERE habit_id=h.id
  ), savings AS (
    SELECT round(sum((money->>'minorUnitsPerDay')::numeric*f)) minor,round(sum((money->>'minutesPerDay')::numeric*f)) minutes
    FROM dates JOIN schedule ON starts_at<b AND ends_at>a
    CROSS JOIN LATERAL (SELECT extract(epoch FROM (least(b,ends_at)-greatest(a,starts_at)))/nullif(duration,0) f) x
  ), clean AS (
    SELECT coalesce(sum(extract(epoch FROM (b-a))),0) seconds,
      coalesce(sum(extract(epoch FROM (b-a))) FILTER(WHERE d>=first_day AND d<first_day+interval '1 month'),0) month_seconds FROM dates
  )
  SELECT (SELECT jsonb_agg(jsonb_build_object('date',d,'provisional',d=today AND h.archived_at IS NULL,
    'state',CASE WHEN d<first_day OR d>=first_day+interval '1 month' THEN 'blank' WHEN d>today THEN 'future'
      WHEN d<first_tracked OR d>last_tracked THEN 'blank' WHEN relapse>0 THEN 'relapse' WHEN near_count>0 THEN 'near'
      WHEN resisted>0 THEN 'resisted' ELSE 'clean' END,
    'counts',jsonb_build_object('relapse',coalesce(relapse,0),'near',coalesce(near_count,0),'resisted',coalesce(resisted,0))) ORDER BY d)
    FROM (SELECT grid+i d FROM generate_series(0,41) i) g LEFT JOIN counts USING(d)),
    jsonb_build_object('cleanSeconds',seconds,'cleanRate',100*seconds/nullif(extract(epoch FROM (t-h.tracked_at)),0),
      'monthCleanSeconds',month_seconds,'savedMinor',minor,'savedMinutes',minutes)
    INTO calendar,metrics FROM clean,savings;
  SELECT jsonb_build_object('streakStartedAt',max(streak_started_at),
    'bestSeconds',max(extract(epoch FROM (coalesce(ended_at,t)-streak_started_at))),
    'liveSeconds',extract(epoch FROM (t-max(streak_started_at) FILTER(WHERE ended_at IS NULL))),
    'averageSeconds',avg(extract(epoch FROM (ended_at-streak_started_at))) FILTER(WHERE end_kind='relapse'))
  INTO summary FROM internal.inner_demon_streaks WHERE habit_id=h.id;
  SELECT internal.inner_demon_vector(sum(qi),sum(stones),sum(essence),sum(contribution)),min(due_at)
    INTO pending,oldest FROM internal.inner_demon_buckets WHERE habit_id=h.id AND claimed_at IS NULL AND voided_at IS NULL
      AND qi+stones+essence+contribution>0;
  SELECT jsonb_build_object('id',id,'startedAt',started_at,'dueAt',due_at,'state',state)
    INTO timer FROM internal.inner_demon_crises WHERE habit_id=h.id AND state='running';
  SELECT config INTO rules FROM internal.inner_demon_rules WHERE habit_id=h.id ORDER BY starts_at DESC LIMIT 1;
  RETURN jsonb_build_object('days',calendar,'stats',metrics||summary||jsonb_build_object(
    'id',h.id,'revision',h.revision,'title',h.title,'reasons',h.reasons,'zone',h.zone,'archivedAt',h.archived_at,
    'rules',rules,'pending',pending,'oldestDueAt',oldest,'crisis',timer));
END $$;

CREATE FUNCTION internal.inner_demon_edit(p jsonb,t timestamptz) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  pref internal.inner_demon_preferences; h internal.inner_demon_habits;
  op text:=p->>'op'; draft jsonb:=p->'value'; rules jsonb:=draft->'rules'; old jsonb;
  expected bigint:=(p->>'expectedRev')::bigint; target1 text:=coalesce(p->>'target',p->>'habitId');
  revision1 bigint; state1 text:='applied'; due timestamptz; desired boolean:=(p->>'covenant')::boolean;
BEGIN
  SELECT * INTO pref FROM internal.inner_demon_preferences WHERE id=1 FOR UPDATE;
  IF op IN ('create','edit') THEN
    IF NOT coalesce(jsonb_typeof(draft->'title')='string' AND internal.inner_demon_text(draft->>'title',100)
      AND jsonb_typeof(draft->'reasons')='array' AND NOT EXISTS(
        SELECT FROM jsonb_array_elements(draft->'reasons') x WHERE jsonb_typeof(x)<>'string'
        OR NOT internal.inner_demon_text(x#>>'{}',200)),false) THEN RAISE EXCEPTION 'INVALID_DRAFT'; END IF;
    PERFORM internal.inner_demon_validate(rules);
  END IF;
  IF op='preferences' THEN target1:='covenant'; END IF;
  IF op='create' THEN
    INSERT INTO internal.inner_demon_habits(title,reasons,tracked_at,zone)
      SELECT draft->>'title',draft->'reasons',t,zone FROM internal.wave3_clock(t) RETURNING * INTO h;
    target1:=h.id::text; revision1:=h.revision;
    PERFORM internal.inner_demon_append(h.id,t,rules);
    INSERT INTO internal.inner_demon_streaks(habit_id,streak_started_at) VALUES(h.id,t);
  ELSIF target1='covenant' AND op IN ('preferences','cancel') THEN
    IF expected IS DISTINCT FROM pref.revision THEN RAISE SQLSTATE 'PT410'; END IF;
    IF op='cancel' THEN
      DELETE FROM internal.inner_demon_pending WHERE target='covenant';
      IF NOT FOUND THEN RAISE SQLSTATE 'PT410'; END IF;
    ELSE
      IF pref.covenant AND NOT desired THEN
        due:=t+interval '24 hours';
        INSERT INTO internal.inner_demon_pending VALUES('covenant',pref.covenant_revision,'{"covenant":false}',t,due)
          ON CONFLICT(target) DO NOTHING;
        SELECT due_at INTO due FROM internal.inner_demon_pending WHERE target='covenant';
        state1:=CASE WHEN pref.whisper<>(p->>'whisper')::boolean THEN 'mixed' ELSE 'pending' END;
      END IF;
      UPDATE internal.inner_demon_preferences SET whisper=(p->>'whisper')::boolean,covenant=covenant OR desired,
        covenant_revision=covenant_revision+(NOT covenant AND desired)::int WHERE id=1;
    END IF;
    UPDATE internal.inner_demon_preferences SET revision=revision+1 WHERE id=1 RETURNING revision INTO revision1;
  ELSE
    SELECT * INTO STRICT h FROM internal.inner_demon_habits WHERE id=target1::uuid AND archived_at IS NULL FOR UPDATE;
    IF expected IS DISTINCT FROM h.revision THEN RAISE SQLSTATE 'PT410'; END IF;
    PERFORM internal.inner_demon_accrue(h.id,t);
    DELETE FROM internal.inner_demon_pending WHERE target=target1;
    IF op='cancel' AND NOT FOUND THEN RAISE SQLSTATE 'PT410'; END IF;
    UPDATE internal.inner_demon_habits SET revision=revision+1 WHERE id=h.id RETURNING revision INTO revision1;
    IF op='archive' THEN
      UPDATE internal.inner_demon_habits SET archived_at=t WHERE id=h.id;
      UPDATE internal.inner_demon_streaks SET ended_at=t,end_kind='archive' WHERE habit_id=h.id AND ended_at IS NULL;
      UPDATE internal.inner_demon_crises SET state='cancelled' WHERE habit_id=h.id AND state='running';
    ELSIF op='edit' THEN
      SELECT config INTO old FROM internal.inner_demon_rules WHERE habit_id=h.id ORDER BY starts_at DESC LIMIT 1;
      UPDATE internal.inner_demon_habits SET title=draft->>'title',reasons=draft->'reasons' WHERE id=h.id;
      IF pref.covenant AND internal.inner_demon_looser(old,rules) THEN
        due:=t+interval '24 hours';
        INSERT INTO internal.inner_demon_pending VALUES(target1,revision1,rules,t,due);
        state1:=CASE WHEN (h.title,h.reasons,old->'savings') IS DISTINCT FROM
          (draft->>'title',draft->'reasons',rules->'savings') THEN 'mixed' ELSE 'pending' END;
        rules:=jsonb_set(old,'{savings}',rules->'savings');
      END IF;
      IF rules<>old THEN PERFORM internal.inner_demon_append(h.id,t,rules); END IF;
    ELSIF op<>'cancel' THEN RAISE EXCEPTION 'UNKNOWN_OP'; END IF;
  END IF;
  RETURN jsonb_build_object('rev',revision1,'target',target1,'state',state1,'dueAt',due);
END $$;

CREATE FUNCTION internal.inner_demon_history(q jsonb) RETURNS jsonb
LANGUAGE sql STABLE SET search_path=pg_catalog,pg_temp AS $$
  WITH feed AS (
    SELECT occurred_at t,id,'events' section,jsonb_build_object('id',id,'kind',kind,'occurredAt',occurred_at,
      'trigger',trigger_tag,'mood',mood,'note',note,'delta',coalesce(payload->'paid',payload->'loss')) item
    FROM internal.inner_demon_events WHERE habit_id=(q->>'habitId')::uuid
    UNION ALL
    SELECT streak_started_at,id,'runs',jsonb_build_object('id',id,'start',streak_started_at,'end',ended_at)
    FROM internal.inner_demon_streaks WHERE habit_id=(q->>'habitId')::uuid
    UNION ALL
    SELECT due_at,id,'buckets',jsonb_build_object('id',id,'habitId',habit_id,'runId',streak_id,'day',day_no,
      'dueAt',due_at,'kind',kind,'payout',internal.inner_demon_vector(qi,stones,essence,contribution),
      'record',record_bonus,'ruleRev',rule_rev,'claimedAt',claimed_at,'voidedAt',voided_at)
    FROM internal.inner_demon_buckets WHERE habit_id=(q->>'habitId')::uuid
  ), page AS (
    SELECT * FROM feed WHERE q->>'cursor' IS NULL OR (t,id)<(split_part(q->>'cursor','|',1)::timestamptz,
      split_part(q->>'cursor','|',2)::uuid) ORDER BY t DESC,id DESC LIMIT least(50,coalesce((q->>'limit')::int,30))+1
  ), shown AS (
    SELECT * FROM page ORDER BY t DESC,id DESC LIMIT least(50,coalesce((q->>'limit')::int,30))
  )
  SELECT jsonb_build_object('events',coalesce(jsonb_agg(item ORDER BY t DESC,id DESC) FILTER(WHERE section='events'),'[]'),
    'runs',coalesce(jsonb_agg(item ORDER BY t DESC,id DESC) FILTER(WHERE section='runs'),'[]'),
    'buckets',coalesce(jsonb_agg(item ORDER BY t DESC,id DESC) FILTER(WHERE section='buckets'),'[]'),
    'nextCursor',CASE WHEN (SELECT count(*) FROM page)>count(*) THEN
      (SELECT (to_jsonb(t)#>>'{}')||'|'||id FROM shown ORDER BY t,id LIMIT 1) END)
  FROM shown
$$;

CREATE FUNCTION internal.inner_demon_replay(k text,path text,digest text) RETURNS jsonb
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE saved internal.inner_demon_receipts;
BEGIN
  IF k IS NULL OR length(k) NOT BETWEEN 8 AND 128 OR digest IS NULL OR digest !~ '^[a-f0-9]{64}$'
  THEN RAISE EXCEPTION 'INVALID_KEY'; END IF;
  SELECT * INTO saved FROM internal.inner_demon_receipts WHERE key=k;
  IF NOT FOUND THEN RETURN NULL; END IF;
  IF saved.params_hash<>digest OR saved.route<>path THEN RETURN internal.wave3_error(422,'IDEMPOTENCY_MISMATCH'); END IF;
  RETURN jsonb_build_object('status',saved.status,'body',saved.receipt);
END $$;

CREATE FUNCTION public.rpc_vault_open(p_session_hash text,p_lease_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);

  PERFORM 1 FROM public.sessions WHERE token_hash=p_session_hash AND expires_at>v_at FOR UPDATE;
  IF NOT FOUND OR p_lease_hash IS NULL OR p_lease_hash !~ '^[0-9a-f]{64}$' THEN RAISE insufficient_privilege; END IF;
  DELETE FROM internal.inner_demon_leases WHERE expires_at<=v_at;
  INSERT INTO internal.inner_demon_leases VALUES(p_lease_hash,p_session_hash,v_at,v_at,v_at+interval '3 minutes');
  result:=jsonb_build_object('expiresAt',v_at+interval '3 minutes','serverNow',v_at);
  RETURN jsonb_build_object('status',200,'body',result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403,'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status',409,'body',SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404,'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400,'VALIDATION_ERROR');
END $$;

CREATE FUNCTION public.rpc_vault_close(p_session_hash text,p_lease_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);

  IF EXISTS(SELECT FROM internal.inner_demon_leases WHERE lease_hash=p_lease_hash) THEN
    PERFORM internal.inner_demon_require(p_session_hash,p_lease_hash,false);
    DELETE FROM internal.inner_demon_leases WHERE session_hash=p_session_hash AND lease_hash=p_lease_hash;
  END IF;
  result:='{"closed":true}';
  RETURN jsonb_build_object('status',200,'body',result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403,'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status',409,'body',SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404,'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400,'VALIDATION_ERROR');
END $$;

CREATE FUNCTION public.rpc_vault_read(p_session_hash text,p_lease_hash text,p_query jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; result jsonb; op text:=p_query->>'op';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.inner_demon_require(p_session_hash,p_lease_hash,p_query->>'op'='touch');
  IF op='touch' THEN
    SELECT jsonb_build_object('expiresAt',expires_at) INTO result FROM internal.inner_demon_leases WHERE lease_hash=p_lease_hash;
  ELSIF op='history' THEN
    result:=internal.inner_demon_history(p_query);
  ELSIF op='month' THEN
    result:=internal.inner_demon_stats((p_query->>'habitId')::uuid,((p_query->>'month')||'-01')::date,v_at);
  ELSIF op IN ('preview','snapshot') THEN
    PERFORM internal.inner_demon_promote(v_at);
    IF op='preview' THEN
      result:=internal.inner_demon_penalty(p_query,v_at,false);
    ELSE
      PERFORM internal.inner_demon_accrue(id,v_at) FROM internal.inner_demon_habits ORDER BY id;
      SELECT jsonb_build_object('serverNow',v_at,'todayIso',today,'revision',revision,'whisper',whisper,'covenant',covenant,
        'wound',internal.inner_demon_wound(v_at),
        'pending',coalesce((SELECT jsonb_agg(jsonb_build_object('target',target,'dueAt',due_at) ORDER BY due_at,target)
          FROM internal.inner_demon_pending),'[]'),
        'habits',coalesce((SELECT jsonb_agg(internal.inner_demon_stats(h.id,NULL,v_at)->'stats' ORDER BY h.tracked_at,h.id)
          FROM internal.inner_demon_habits h),'[]'))
      INTO result FROM internal.inner_demon_preferences CROSS JOIN internal.wave3_clock(v_at) WHERE id=1;
    END IF;
  ELSE RAISE EXCEPTION 'UNKNOWN_OP'; END IF;
  RETURN jsonb_build_object('status',200,'body',result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403,'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status',409,'body',SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404,'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400,'VALIDATION_ERROR');
END $$;

CREATE FUNCTION public.rpc_vault_write(p_session_hash text,p_lease_hash text,p_command jsonb,p_idem_key text,p_params_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; result jsonb; op text:=p_command->>'op';
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.inner_demon_require(p_session_hash,p_lease_hash,false);
  result:=internal.inner_demon_replay(p_idem_key,'/api/vault/write',p_params_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  PERFORM internal.promote_due_pending_settings();
  PERFORM internal.shop_promote(v_at);
  PERFORM internal.inner_demon_promote(v_at);
  IF op IN ('create','edit','archive','cancel','preferences') THEN result:=internal.inner_demon_edit(p_command,v_at);
  ELSIF op='claim' THEN result:=internal.inner_demon_claim(p_command,v_at);
  ELSIF op='penalty' THEN result:=internal.inner_demon_penalty(p_command,v_at,true);
  ELSIF op IN ('start','finish','cancelTimer','resisted') THEN result:=internal.inner_demon_crisis(p_command,v_at);
  ELSE RAISE EXCEPTION 'UNKNOWN_OP'; END IF;
  INSERT INTO internal.inner_demon_receipts VALUES(p_idem_key,'/api/vault/write',p_params_hash,200,result,v_at);
  RETURN jsonb_build_object('status',200,'body',result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403,'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status',409,'body',SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404,'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400,'VALIDATION_ERROR');
END $$;

CREATE OR REPLACE FUNCTION public.rpc_wave3_public_state() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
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
  'heartStrainPoints',internal.inner_demon_wound(v_at),
  'densityBonusBp',internal.shop_density_bp(),'effectiveScore',dh.effective_score,'effectiveBonusPct',dh.effective_bonus_pct,
  'weeklyAcceleratorMinutes',coalesce((mods#>>'{accelerate_weekly,minutes}')::int,0),
  'incensePoints',coalesce((mods#>>'{boost_dao_heart_today,points}')::int,0),
  'leaveToday',coalesce(mods?'grant_tribulation_leave',false),'bountyToday',coalesce(mods?'grant_extra_daily_mission',false),
  'steadfastWardActive',coalesce(mods?'arm_tribulation_ward',false),'waiverActive',coalesce(mods?'arm_debt_surcharge_waiver',false),
  'titleUnlocked',EXISTS(SELECT FROM internal.shop_unlocks WHERE kind='title' AND code='dao_title_seal'),
  'landmarkDiscountBp',coalesce((mods#>>'{arm_landmark_discount,bp}')::int,0),
  'foundationDiscountBp',coalesce((mods#>>'{arm_foundation_discount,bp}')::int,0)));

 RETURN jsonb_set(ret,'{body}',(ret->'body')||internal.inner_demon_summary(v_at));
END $$;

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
        PERFORM internal.inner_demon_redeem(v_at);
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
      PERFORM internal.inner_demon_redeem(v_at);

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

CREATE FUNCTION public.rpc_vault_export(p_session_hash text,p_lease_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; result jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.inner_demon_require(p_session_hash,p_lease_hash,false);
  result:=jsonb_build_object('format',2,'public',public.rpc_export_backup(),'private',jsonb_build_object(
    'preferences',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_preferences x),'[]'),
    'habits',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_habits x),'[]'),
    'rules',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_rules x),'[]'),
    'milestones',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_milestones x),'[]'),
    'pending',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_pending x),'[]'),
    'streaks',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_streaks x),'[]'),
    'events',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_events x),'[]'),
    'crises',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_crises x),'[]'),
    'wounds',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_wounds x),'[]'),
    'buckets',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_buckets x),'[]'),
    'offsets',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_offsets x),'[]'),
    'bucket_settlements',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_bucket_settlements x),'[]'),
    'offset_apps',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_offset_apps x),'[]'),
    'receipts',coalesce((SELECT jsonb_agg(x ORDER BY to_jsonb(x)::text) FROM internal.inner_demon_receipts x),'[]')
  ));
  RETURN jsonb_build_object('status',200,'body',result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403,'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status',409,'body',SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404,'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400,'VALIDATION_ERROR');
END $$;

CREATE FUNCTION internal.inner_demon_verify_import() RETURNS void
LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
BEGIN
  PERFORM internal.inner_demon_check_carry();
  PERFORM internal.inner_demon_validate(config) FROM internal.inner_demon_rules;
  PERFORM internal.inner_demon_validate(candidate) FROM internal.inner_demon_pending WHERE target<>'covenant';
  IF EXISTS(SELECT FROM internal.inner_demon_habits h WHERE NOT internal.inner_demon_text(title,100)
    OR NOT EXISTS(SELECT FROM pg_timezone_names WHERE name=h.zone)
    OR EXISTS(SELECT FROM jsonb_array_elements(reasons) x WHERE jsonb_typeof(x)<>'string' OR NOT internal.inner_demon_text(x#>>'{}',200))
    OR NOT EXISTS(SELECT FROM internal.inner_demon_streaks WHERE habit_id=h.id AND streak_started_at=h.tracked_at)
    OR NOT EXISTS(SELECT FROM internal.inner_demon_rules WHERE habit_id=h.id AND starts_at=h.tracked_at)
    OR (SELECT count(DISTINCT config#>>'{savings,currency}') FROM internal.inner_demon_rules WHERE habit_id=h.id)>1)
  OR EXISTS(SELECT FROM internal.inner_demon_rules r WHERE config->'milestones' IS DISTINCT FROM
    (SELECT coalesce(jsonb_agg(jsonb_build_object('day',day_no,'tier',tier,'reward',reward) ORDER BY day_no),'[]')
      FROM internal.inner_demon_milestones m WHERE m.habit_id=r.habit_id AND m.rev=r.rev))
  OR EXISTS(SELECT FROM internal.inner_demon_pending d WHERE CASE WHEN target='covenant'
    THEN candidate<>'{"covenant":false}' OR base_rev<>(SELECT covenant_revision FROM internal.inner_demon_preferences)
    ELSE NOT EXISTS(SELECT FROM internal.inner_demon_habits WHERE id::text=d.target AND revision=d.base_rev AND archived_at IS NULL) END)
  OR EXISTS(SELECT FROM (
    SELECT s.*,h.archived_at,h.tracked_at,lead(streak_started_at) OVER(PARTITION BY habit_id ORDER BY streak_started_at) nxt
    FROM internal.inner_demon_streaks s JOIN internal.inner_demon_habits h ON h.id=s.habit_id
  ) r WHERE streak_started_at<tracked_at OR ended_at IS DISTINCT FROM coalesce(nxt,archived_at)
    OR (nxt IS NOT NULL AND (end_kind<>'relapse' OR NOT EXISTS(SELECT FROM internal.inner_demon_events
       WHERE streak_id=r.id AND kind='relapse' AND occurred_at=r.ended_at)))
    OR (nxt IS NULL AND end_kind='relapse'))
  THEN RAISE EXCEPTION 'INVALID_SCHEDULE'; END IF;

  IF EXISTS(SELECT FROM internal.inner_demon_events e
    JOIN internal.inner_demon_habits h ON h.id=e.habit_id
    LEFT JOIN internal.inner_demon_streaks s ON s.id=e.streak_id
    LEFT JOIN internal.inner_demon_events src ON src.id=e.wound_event_id
    LEFT JOIN public.ledger_entries l ON l.id=e.ledger_id
    JOIN internal.inner_demon_rules r ON r.habit_id=e.habit_id AND r.rev=e.rule_rev
    WHERE e.occurred_at<s.streak_started_at OR e.occurred_at>s.ended_at
    OR (e.occurred_at=s.ended_at AND e.kind<>'relapse' AND s.end_kind='relapse')
    OR (e.kind='relapse' AND e.occurred_at IS DISTINCT FROM s.ended_at)
    OR (e.streak_id IS NULL AND (h.archived_at IS NULL OR e.occurred_at<h.archived_at))
    OR (e.wound_event_id IS NOT NULL AND (e.habit_id<>src.habit_id OR e.occurred_at<src.occurred_at
      OR NOT EXISTS(SELECT FROM internal.inner_demon_wounds WHERE event_id=src.id)))
    OR (e.kind='redemption' AND l.id IS NOT NULL)
    OR (e.kind='salve' AND NOT EXISTS(SELECT FROM internal.shop_orders o WHERE o.ledger_id=e.ledger_id
      AND o.resolved->'resolved' @> '[{"kind":"heal_heart_strain"}]'))
    OR (e.kind IN ('relapse','near') AND (l.id IS NULL OR l.title<>CASE WHEN e.kind='relapse' THEN 'تصدّع ختم داخلي' ELSE 'إنذار انزلاق ختم' END))
    OR (e.kind IN ('resist','offline_resist') AND e.credited AND (e.heart_points<>(r.config->>'crisis_heart')::int
      OR r.config->'crisis'<>internal.inner_demon_vector(l.qi_delta,l.stone_delta,l.essence_delta,l.contribution_delta)
      OR (l.id IS NOT NULL AND l.title<>'صدّ هجمة داخلية')))
    OR (l.id IS NOT NULL AND e.kind<>'salve' AND (l.kind<>'inner_balance' OR l.effective_date<>e.effective_date)))
  OR EXISTS(SELECT FROM internal.inner_demon_wounds w JOIN internal.inner_demon_events e ON e.id=w.event_id
    WHERE e.kind NOT IN ('relapse','near') OR e.occurred_at<>w.starts_at OR (e.kind='near' AND w.quest_until IS NOT NULL))
  OR EXISTS(SELECT FROM internal.inner_demon_crises c JOIN internal.inner_demon_events e ON e.id=c.event_id
    WHERE e.kind<>'resist' OR e.habit_id<>c.habit_id OR e.occurred_at<c.due_at OR e.rule_rev<>c.rule_rev)
  OR EXISTS(SELECT FROM internal.inner_demon_offsets o JOIN internal.inner_demon_events e ON e.id=o.event_id
    WHERE e.kind<>'relapse' OR e.payload->'carry' IS DISTINCT FROM internal.inner_demon_vector(o.initial_qi,0,o.initial_essence,o.initial_contribution))
  OR EXISTS(SELECT FROM internal.inner_demon_events e LEFT JOIN internal.inner_demon_offsets o ON o.event_id=e.id
    JOIN public.ledger_entries l ON l.id=e.ledger_id
    WHERE e.kind IN ('near','relapse') AND (
      e.payload->'carry' IS DISTINCT FROM internal.inner_demon_vector(o.initial_qi,0,o.initial_essence,o.initial_contribution)
      OR l.qi_delta IS DISTINCT FROM (e.payload#>>'{loss,qi}')::bigint+(e.payload#>>'{reversal,qi}')::bigint
      OR l.stone_delta IS DISTINCT FROM (e.payload#>>'{loss,stones}')::bigint+(e.payload#>>'{reversal,stones}')::bigint
      OR l.essence_delta IS DISTINCT FROM (e.payload#>>'{reversal,essence}')::bigint
      OR l.contribution_delta<>0))
  THEN RAISE EXCEPTION 'INVALID_EVENT'; END IF;

  -- Recompute gross amounts from immutable schedules, including historical voids.
  IF EXISTS(
    SELECT FROM internal.inner_demon_buckets b
    JOIN internal.inner_demon_rules r ON r.habit_id=b.habit_id AND r.rev=b.rule_rev
    LEFT JOIN internal.inner_demon_milestones m ON m.habit_id=b.habit_id AND m.rev=b.rule_rev AND m.day_no=b.day_no
    CROSS JOIN LATERAL (SELECT CASE WHEN b.kind='daily' THEN r.config->'daily' ELSE m.reward END reward,
      CASE WHEN b.kind='daily' THEN internal.inner_demon_mult(b.day_no,(r.config->>'growth_rate')::numeric,
        (r.config->>'cap_mult')::numeric) WHEN b.record_bonus THEN 1+(r.config->>'record_bp')::numeric/10000 ELSE 1 END factor) calc
    WHERE (b.kind='daily' AND b.record_bonus) OR (b.kind<>'daily' AND b.kind IS DISTINCT FROM m.tier)
      OR (b.qi,b.stones,b.essence,b.contribution) IS DISTINCT FROM
        (round((calc.reward->>'qi')::numeric*factor),round((calc.reward->>'stones')::numeric*factor),
         round((calc.reward->>'essence')::numeric*factor),round((calc.reward->>'contribution')::numeric*factor))
      OR (b.kind<>'daily' AND b.voided_at IS NULL AND b.record_bonus=EXISTS(
        SELECT FROM internal.inner_demon_buckets prior WHERE prior.habit_id=b.habit_id AND prior.day_no=b.day_no
          AND prior.record_bonus AND prior.kind<>'daily' AND prior.voided_at IS NULL AND prior.due_at<b.due_at)))
  THEN RAISE EXCEPTION 'INVALID_REWARD'; END IF;

  IF EXISTS(SELECT FROM internal.inner_demon_buckets b JOIN internal.inner_demon_streaks s ON s.id=b.streak_id
    LEFT JOIN internal.inner_demon_bucket_settlements x ON x.bucket_id=b.id
    LEFT JOIN internal.inner_demon_events e ON e.id=x.reversed_by_event_id
    WHERE b.due_at<>s.streak_started_at+b.day_no*interval '24 hours'
      OR (b.voided_at IS NOT NULL)<>coalesce(b.due_at>s.ended_at,false)
      OR (e.id IS NOT NULL AND (e.kind<>'relapse' OR e.streak_id<>s.id OR e.occurred_at>=b.due_at OR e.logged_at<>b.voided_at))
      OR b.rule_rev IS DISTINCT FROM (SELECT rev FROM internal.inner_demon_rules WHERE habit_id=b.habit_id AND starts_at<=b.due_at
        ORDER BY starts_at DESC LIMIT 1))
  OR EXISTS(SELECT FROM internal.inner_demon_buckets b JOIN internal.inner_demon_bucket_settlements x ON x.bucket_id=b.id
    JOIN public.ledger_entries l ON l.id=b.ledger_id GROUP BY l.id
    HAVING l.kind<>'inner_balance' OR l.title<>'ثبات ختم داخلي'
      OR (l.qi_delta,l.stone_delta,l.essence_delta,l.contribution_delta) IS DISTINCT FROM
      (sum(x.minted_qi),sum(x.minted_stones),sum(x.minted_essence),sum(x.minted_contribution)))
  THEN RAISE EXCEPTION 'INVALID_BUCKET'; END IF;
END $$;

CREATE FUNCTION public.rpc_vault_restore(p_session_hash text,p_lease_hash text,p_document jsonb,p_idem_key text,p_params_hash text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE v_at timestamptz; result jsonb; d jsonb:=p_document->'private'; headers text:=current_setting('request.headers',true);
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
  v_at:=clock_timestamp();
  PERFORM set_config('app.wave3_at', v_at::text, true);
  PERFORM internal.inner_demon_require(p_session_hash,p_lease_hash,false);
  result:=internal.inner_demon_replay(p_idem_key,'/api/vault/restore',p_params_hash);
  IF result IS NOT NULL THEN RETURN result; END IF;
  IF p_document->'format' IS DISTINCT FROM '2'::jsonb OR p_document#>'{public,format_version}' IS DISTINCT FROM '2'::jsonb
    OR d IS NULL OR d-ARRAY['preferences','habits','rules','milestones','pending','streaks','events','crises','wounds','buckets','offsets','bucket_settlements','offset_apps','receipts']<>'{}'
    OR EXISTS(SELECT FROM unnest(ARRAY['preferences','habits','rules','milestones','pending','streaks','events','crises','wounds','buckets','offsets','bucket_settlements','offset_apps','receipts']) k WHERE jsonb_typeof(d->k) IS DISTINCT FROM 'array')
    OR jsonb_array_length(d->'preferences')<>1 THEN RAISE EXCEPTION 'INVALID_DOCUMENT'; END IF;

  -- Do not forward the private request key into the public replay table.
  PERFORM set_config('request.headers','{}',true);
  result:=public.rpc_restore_backup(p_document->'public');
  PERFORM set_config('request.headers',coalesce(headers,''),true);
  IF (result->>'status')::int<>200 THEN RETURN result; END IF;
  PERFORM set_config('app.wave3_at',v_at::text,true);
  DELETE FROM internal.inner_demon_preferences WHERE id=1;
  INSERT INTO internal.inner_demon_preferences
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_preferences,d->'preferences');
  INSERT INTO internal.inner_demon_habits
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_habits,d->'habits');
  INSERT INTO internal.inner_demon_rules
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_rules,d->'rules');
  INSERT INTO internal.inner_demon_milestones
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_milestones,d->'milestones');
  INSERT INTO internal.inner_demon_pending
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_pending,d->'pending');
  INSERT INTO internal.inner_demon_streaks
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_streaks,d->'streaks');
  INSERT INTO internal.inner_demon_events
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_events,d->'events') ORDER BY wound_event_id IS NOT NULL;
  INSERT INTO internal.inner_demon_crises
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_crises,d->'crises');
  INSERT INTO internal.inner_demon_wounds
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_wounds,d->'wounds');
  INSERT INTO internal.inner_demon_buckets
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_buckets,d->'buckets');
  INSERT INTO internal.inner_demon_offsets
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_offsets,d->'offsets');
  INSERT INTO internal.inner_demon_bucket_settlements
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_bucket_settlements,d->'bucket_settlements');
  INSERT INTO internal.inner_demon_offset_apps
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_offset_apps,d->'offset_apps');
  INSERT INTO internal.inner_demon_receipts
    SELECT * FROM jsonb_populate_recordset(NULL::internal.inner_demon_receipts,d->'receipts');
  SET CONSTRAINTS internal.check_buckets,internal.check_bucket_settlements,internal.check_offset_apps IMMEDIATE;
  PERFORM internal.inner_demon_verify_import();
  result:='{"restored":true}';
  INSERT INTO internal.inner_demon_receipts VALUES(p_idem_key,'/api/vault/restore',p_params_hash,200,result,v_at);
  DELETE FROM internal.inner_demon_leases WHERE true;
  RETURN jsonb_build_object('status',200,'body',result);
EXCEPTION
  WHEN insufficient_privilege THEN RETURN internal.wave3_error(403,'LOCKED');
  WHEN SQLSTATE 'PT409' THEN RETURN jsonb_build_object('status',409,'body',SQLERRM::jsonb);
  WHEN SQLSTATE 'PT410' OR unique_violation THEN RETURN internal.wave3_error(409,'REFRESH_REQUIRED');
  WHEN no_data_found THEN RETURN internal.wave3_error(404,'NOT_FOUND');
  WHEN data_exception OR integrity_constraint_violation OR raise_exception THEN RETURN internal.wave3_error(400,'VALIDATION_ERROR');
END $$;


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

DO $$
DECLARE sig text; ident regprocedure;
BEGIN
 FOREACH sig IN ARRAY ARRAY[
  'public.rpc_wave3_public_state()',
  'public.rpc_resolve_quarantine(BIGINT,TEXT,TEXT,INTEGER,BOOLEAN,TEXT,TIMESTAMPTZ,TIMESTAMPTZ,JSONB,JSONB,TEXT,TEXT,TEXT,DATE)',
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
