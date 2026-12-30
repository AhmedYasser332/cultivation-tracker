# Wave 3 master architecture and execution plan

**Cultivation Tracker · design for human review · evidence at Git `221f3b1` · 28 December 2026**

This is a planning artifact. All DDL, API additions, file splits, prototypes and commands below describe future work. Nothing here records approval, a benchmark, a migration, or a deployment. The verified external project state still names `lane3-inner-world-ux-settings-3d-sync` at `design_review`. Review Wave 3 as a Lane 3 architectural change in Workspace Hub → Start from Scratch before implementation. Keep the earlier track and its approvals intact. Have the owner review the applicable design, security, execution, evidence and release gates there. Never infer approval from this file.

| Read first | Engineering detail | Delivery |
|---|---|---|
| [Decisions](#1-decisions--user-input) | [Schema and RPCs](#2-database-and-migration-contract) · [Shop](#3-domain-engine-and-grand-pavilion) · [Private economy](#4-inner-demon-seals) | [Prototypes](#8-phase-0-interactive-prototypes) |
| [Repository evidence](#repository-evidence) | [HTTP and privacy](#5-http-security-and-privacy) · [IA](#6-information-architecture-and-interaction) · [Rendering](#7-cultivator-rendering-and-lore) | [Batches](#9-execution-and-verification) · [Risks](#10-risks--edge-cases) |

## 1. Decisions & User Input

### Executive summary

Give today one short screen. Open the world only on demand. Move longitudinal feedback into the Sect journey. Let the shop show the cost, actual benefit and limiting rule before purchase. Keep personal recovery in an ephemeral overlay with its own permission boundary. These four changes share a server clock, ledger, effective Dao Heart calculation and a single authoritative commit point. A reward can change the next eligible session, improve a foundation or reveal a visual without putting any habit text in the public product.

The supplied four-workstream decisions fix the six-tab order, all twelve themes, seven-tap entrance, all 39 signatures, active catalog and editor, voluntary covenants, two-tier rewards, relapse controls, crisis timer and a prototype-first release. The prices beyond specified constants, animation budgets, charge precedence, caps, stats definitions, new contracts and migration sequencing below are proposed engineering defaults. Keep those choices visible during review.

### Constraints that change the design

1. **Preserve cumulative rank.** `docs/baseline/invariants.md` and ADR-002 require cumulative Sect Contribution, Stone-only Pavilion sales and no route from progression currencies to Stones **or credits**. Implement one Grand Shop UI over three settlement methods. Pavilion sales are Stone purchases. A Sect exchange reserves earned Contribution units once, using `availableC = sect_contribution − sect_committed`. It never decrements the rank counter. An Inner World requisition consumes available Essence through the existing progression sink model. Keep gross earned Essence separately derivable. Label both balances explicitly. The serialized selector remains `stones | sect_contribution | world_essence`. Never imply a rank reduction or a second free payout. Literal debiting of cumulative Contribution would contradict the baseline. If the owner requires that interpretation, resolve it by an explicit baseline decision before enabling that path.
2. **Version the multiplier.** Existing `meridian_elixir` is exactly ×1.25 with the legacy cap and ≥900 seconds. Preserve its outstanding charges, block snapshots and refunds. Offer the requested ×1.30 as a distinct new formula `meridian_elixir_v2`. Disable new legacy sales at cutover, preserve historic receipts and map old overrides and purchase counts. Never edit the original ×1.25 contract in place.
3. **Protect the Gate.** Covenant off means immediate composer edits within the existing economic perimeter. Existing gate-loosening settings after initialization retain mandatory cooling-off. Editing chapter price has one write path shared with settings. No effect grants arbitrary Stones, cancels unearned debt, suppresses the daily debt limit or trades progression for reading.
4. **Protect the private boundary.** A gesture reveals an already authenticated owner's private surface. It cannot authenticate a person on a shared unlocked device. A short-lived server lease, opaque identifiers, masked financial rows and an independent volatile client store contain exposure. A valid owner who knows the gesture, browser tooling during unlock, trusted DB operators and device compromise are outside shoulder-surfing protection.
5. **Budget progression.** Target approximately 120 days to 120,000 Qi on the calibrated reference workload. Preserve ordinary earning, the 30-minute integrals and explicit breakthrough. Cap additive default opportunities, simulate the combined economy, and show an impact warning on edits. No fixed pacing guarantee is possible for arbitrary user-chosen rewards or effort.

### Repository evidence

Paths without “new” in this inventory exist at the inspection revision. Paths later identified as proposed are deliverables. Migration numbers refer to the latest definition of each function across the full ordered chain.

| Evidence | Consequence |
|---|---|
| `AGENTS.md`, `docs/baseline/invariants.md`, `docs/baseline/system-map.md`, `docs/baseline/adrs/ADR-001-pg-safeupdate-rpc-where.md` through ADR-004 | Keep scoped writes, owner isolation, no ambiguous RPC signatures, manual sync soft warnings, HUD parity, capped passives and foundation gates. The map describes a separate world tab. Current code embeds it. |
| `supabase/migrations/0001_initial.sql:16–51,340–365` | Singleton `account_state.id=1`. Ledger has `title`, `metadata_json`, `external_id` and three deltas. There is no `description`. Trigger `ledger_entries_sync_balances` calls `internal.trg_sync_account_balances()`. The no-mutate trigger protects old rows. |
| `0002_rpcs.sql:1302,1522`, `0003_fix_safeupdate_delete_where.sql`, `0004_gamification_wave1.sql:29–126,429,741,1280–1475` | Bundles, UUID custom rewards, explicit deletion predicates, active Toggl and Mohasba wrappers, source constraint, old purchases and direct crystal Essence increment. `pavilion_purchases.cost_stones >= 1` cannot represent a non-Stone exchange. |
| `0005_inner_world_wave2.sql:66,195,570,792,903,1015,1143,1695,1738` | Passives, effective score, quarantine, two direct Essence sinks, foundation eligibility, direct breakthrough grants and v1 export/restore. Restore writes Essence/Contribution directly. |
| `0006_debt_icebreaker_grace_day.sql:33,100,314,704,824,960` | Latest kind constraint, credit-first debt unlock, block pins/refunds, Ice-Breaker, Debt Warmup Ticket, direct Sect grants, grace and tribulation. Backup functions still date to 0005. |
| `src/domain/{types,validation,defaults,cooling-off,realms,realms-data,pavilion,sect,tribulation,dao-heart,inner-world,seclusion,reconciliation,gamification,themes,shortcuts}.ts` and `src/domain/i18n/ar.ts` | DTOs, Zod 4, economy, clocks, previews, formatting and keyboard entry points. `0001:860–862` seeds 12/55/100 while `defaults.ts:154–156` sets 18/80/145. Read the active settings version. |
| `src/server/db/rpc.ts:17–423`, `src/server/services/settings-service.ts:142–578`, `src/client/types/bootstrap.ts:32,276` | `dbRpc` and `RpcStatusBody` wrap Supabase. Bootstrap joins account, settings, catalog, behavior, sessions, journey and world. Avoid accidental wildcard DTO expansion. |
| `src/client/components/shell/AppShell.tsx:129–206`, `sanctum/SanctumView.tsx:515`, `sect/SectHallView.tsx:15–34,124,225–232` under that components root | Five tabs, global Hero, permanent desktop Atlas, world at end of today, shared claim mutex and per-click bootstrap. |
| `src/client/components/inner-world/InnerWorld3DStage.tsx:47–128,229–230,498–506` and `inner-world-stage-fx.ts:515` | SVG figure and portal between two projected Canvas2D layers. Portal is unconditional even at rank 1. Existing action, scope, previous-rank and cinematic entry points should survive. |
| `src/client/store/cultivation-provider.tsx:289–389`, `src/client/api/client.ts:39–130`, `src/server/security/auth.ts:154–200,224–235` | Duplicate localStorage snapshot writes, sessionStorage mutation intents, auth-disabled sentinel, CSRF and idempotency helpers. None of these storage paths may receive private DTOs. |
| `docs/00-discovery-qa.md:78` → `D:/Ahmed/Projects/Novel/plot.md` lines 8–61, 84–129, 135–369 | Original lore inspected read-only. Use ordinal rank for visual identity, active realm rows for names and pacing. Distinguish artistic interpretation from narrative facts. |

## 2. Database and migration contract

### Cutover sequence

All following SQL files are **new** under `supabase/migrations/`. Never rewrite 0001–0006. Run against an isolated replay first. Deploy the financial cutover with scheduler, app, Gate writers and external cron quiesced. Keep traffic closed until the entire compatible set passes smoke checks. Each file owns a single responsibility and transaction. For an all-or-nothing release run the ordered files in one enclosing transaction instead of nesting transaction control.

| File | Contents and ordering |
|---|---|
| `0007_ledger_and_shop_foundation.sql` | Install ledger columns, opening, trigger and financial writer rewrites. Add order reservations, catalog, effects, Qadaa, pins, policy fields, density helper, sync revision and shared public idempotency. Seed 38 factory definitions and map legacy history, effects and pending Pavilion edits once (§2.1). |
| `0008_inner_demon_seals.sql` | Install isolated private tables, leases, schedules, corrections, crisis, healing and focus proof. Wire effective Heart, settlement, covenant, neutral projections, Gate, Sect, World, discipline, reconciliation and compatibility adapters after their dependencies exist. |
| `0009_backup_v2_and_grants.sql` | Replace export/restore, verify the factory and callable manifests, finalize grants, check parity and refresh the schema cache. |

Use these three migrations as one release. Define callees before use, apply restrictive ACLs in each creation transaction and keep individual routines below 600 lines. Keep writers offline through 0009, including restore. SQL below specifies the target schema and callable interfaces.

### 2.1 Ledger expansion and compatibility

```sql
SELECT pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
LOCK TABLE public.account_state, public.ledger_entries IN SHARE ROW EXCLUSIVE MODE;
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
SELECT 'sect','progression_opening',current_date,'رصيد التقدّم الافتتاحي',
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
```

Keep `ledger_entries_source_check` unchanged. Its values are `toggl, timestripe, mohasba, manual, shop, novel_gate, quarantine, sect, tribulation`. The opening date should be the account-local cutover date in the migration session. Assert original three balances equal ledger sums before taking the opening. Abort on negative progression, missing singleton, mismatched history or an unexpected prior opening. No entry on a fresh zero instance. Never update historic rows or disable triggers. The opening represents a point-in-time net balance. Do not also sum historic Essence metadata. Gross Essence since cutover is opening plus positive deltas. Available Essence follows the existing upgrade/refine sink.

**Writer inventory to fix in the same locked cutover**

- In `rpc_claim_sect_mission` (0006:747–755, passives then guard), replace the two-delta guard with `IF p_qi_awarded > 0 OR p_stones_awarded > 0 OR v_final_essence > 0 OR v_final_contrib > 0 THEN`. Include `essence_delta=v_final_essence` and `contribution_delta=v_final_contrib` in that same `sect_mission` insert. Link the returned ledger ID even for E-only or C-only missions. Remove the direct progression update. Preserve weekly pass logic and re-read the account before responding.
- `rpc_buy_pavilion_item` adds crystal gain to the existing `buy_pavilion_item` row. `rpc_breakthrough` books `round(50 × ranksAdvanced × (1 + EssencePassive/100))` and `40 × ranksAdvanced` once via `breakthrough_bonus` even without a pill. Use one row with any consumed pill Qi. Preserve chronicle and rank updates with `WHERE id=1`.
- `rpc_upgrade_inner_world_landmark` and `rpc_refine_foundation` insert `source='shop', kind='world_action', essence_delta=-actualCost`. Keep `inner_world_upgrades` and public audit writes for gameplay history. Costs cannot be negative. Preserve the six level arrays and unlock ranks at 0005:828–833 and per-step refinement settings.
- `rpc_restore_backup` must replay the extended ledger before parity checks. For v1, replay legacy three-delta rows with explicit IDs, immediately reseed `ledger_entries_id_seq` as in §2.5, then insert any synthetic `progression_opening` for the exported net progression on the empty target **after** the new trigger is installed. Never separately assign balances. Do not replay a v2 opening twice.
- Revoke direct account balance DML from service clients. Inventory existing direct updates first, revoke table-level UPDATE then grant only the needed nonfinancial columns or route writes through definer functions. Revoke direct service-role INSERT/UPDATE/DELETE on the ledger. Keep trusted definer ownership for writes. Test actual role access. Constrain every SQL UPDATE and DELETE, including cancellation, cleanup, correction and restore, with explicit WHERE. Keep the cache replacement `DELETE FROM public.toggl_raw_entries_cache WHERE true`. Use guarded `ON CONFLICT ... DO UPDATE ... WHERE ...`.

**One-time Pavilion cutover (0007).** After seeding items and applying active overrides, lock all outstanding `public.pending_settings_changes` rows `WHERE setting_key LIKE 'pavilion.items.%'`, including due but unpromoted rows. Map each `pavilion.items.<id>.cost_stones` proposal to a validated flat `price` patch in `internal.shop_pending` against the seeded item's `current_rev`. Map `meridian_elixir` → `meridian_elixir_v2`. Preserve `queued_at` and use `effective_at` as `due_at` without restarting cooling. Verify one target per source and matching values and deadlines. Abort on an unknown leaf, collision or mismatch. In the same transaction run `DELETE FROM public.pending_settings_changes WHERE setting_key LIKE 'pavilion.items.%'` and verify the count. Leave Gate prices and unrelated settings intact. `internal.promote_due_pending_settings()` handles settings only, with no runtime translation.

### 2.2 Catalog, settlement, access and limits

Use the existing private `internal` schema (0001:10–11). Keep factory definitions immutable, effective edits append-only and one active revision pointer. All new identifiers below are proposed. Monetary fields use integer units. All instants are `timestamptz`. No user-supplied expressions, SQL snippets or executable item JSON.

```sql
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
```

Use the existing account singleton for public policy and revision counters. `internal.shop_pending` holds flat item patches keyed by item ID or the switch target `lock`. Private policy and drafts stay in `internal`. Restrict writes to the new account fields to trusted routines and explicitly project public fields.

**Pack edits.** For `pack_1`, `pack_5` and `pack_10`, queue Gate prices only in `public.pending_settings_changes` and non-price edits only in `internal.shop_pending`. If one `Edit` would queue both a guarded `gateChange` and a guarded item mutation, reject the entire request with HTTP 400 `COUPLED_PENDING_SPLIT_REQUIRED` before applying any part. Require separate submissions even if the deadlines would coincide.

Validate `effect_spec` and resolved specs in SQL with the exact allowlist in section 3 before inserting any version or instance. Catalog totals are computed from orders plus a read-only historical projection. Do **not** duplicate migrated purchases. Union old `pavilion_purchases` mapped to logical item IDs, `buy_bundle` via `metadata_json.bundle_id` and custom redemptions via verified legacy identifiers with new orders. Exclude legacy rows linked to a new order by ledger ID. Preserve `last_redeemed_at` as a cooldown lower bound. Retain disabled/tombstoned IDs. New custom IDs are UUID text. For migrated rewards preserve UUID, title, description, enabled/archive status, cooldown and positive Stone price. Write new orders to the new tables only. Keep old tables for history and v1 import.

**Effect lifetime and provenance.** In 0007 constrain durable instances separately from instant grants. The `spec` snapshot contains the catalog discriminator, validated parameters, original deadline, resolved integer cap where applicable and cost family. Resolve each type once. Permanent unlocks live in `shop_unlocks`. Daily effects retain `local_day` for historical settlement even after the current day expires. A session H1 slot is occupied while any unexpired charge remains in that family. A timed H1 slot is occupied exactly while `kind='arm_timed_qi_boost' AND ends_at > now()`. Implement the strict comparison as `ends_at > p_at` with one post-lock clock sample to avoid transaction-start skew. Start immediately at purchase. Timers have null charge counters and retain their slot even at zero available Qi. `boost_effect_id` plus slot and `timed_effect_id` may coexist on one block. Compute timed allowance per effect as `cap - COALESCE(SUM(timed_extra), 0)` over `WHERE is_active AND timed_effect_id = effect.id`. Fail on a negative result. Never decrement a stored timer balance. Never delete an ended effect that is referenced by a block, proof, receipt or mutable reconciliation.

```sql
ALTER TABLE internal.shop_effects ADD CONSTRAINT shop_effect_kind CHECK (kind IN (
  'boost_dao_heart_today','arm_session_qi_multiplier','arm_timed_qi_boost',
  'grant_tribulation_leave','arm_tribulation_ward','extend_micro_break_today',
  'arm_bottleneck_discount','arm_debt_surcharge_waiver','arm_foundation_discount',
  'arm_sect_double_contribution','grant_extra_daily_mission','arm_emergency_relief',
  'arm_qadaa','boost_density_today','arm_landmark_discount','accelerate_weekly'
) AND spec ? 'kind' AND spec->>'kind' IS NOT DISTINCT FROM kind);
CREATE INDEX effects_orders ON internal.shop_effects(order_id) WHERE order_id IS NOT NULL;
```

For immediately fulfilled `grant_grace_day_pass` use the guarded account bank, for the salve use the private healing helper, for price/instant resource grants use the order ledger and for a real-life treat retain only the versioned order. No separate spendable inventory is necessary for those results.

### 2.3 Private storage

```sql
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
```

Use the immutable rules row with greatest `(starts_at,rev)` at or before each event. Use day number as milestone identity across tier changes. A first valid due milestone reserves its first-record bonus even if claimed later. Invalidated claims remain auditable with both timestamps. Habit revision is an optimistic write version and may diverge from the rule version. Assert no overlapping streak intervals inside the serialized transition and on import. For an instant relapse at creation reject a zero-length duplicate start. Never recycle a habit UUID. The private singleton holds the covenant, whisper and preference revision. The multi-target private queue holds delayed habit and preference edits and is excluded from public exports. Archive closes the streak, cancels a running timer, preserves earned claims, offsets and live wounds.

**Private financial allocation.** In 0008 enforce the following across buckets and settlements with deferred constraint triggers on both tables, including on restore. Each claimed bucket has exactly one settlement, each unclaimed bucket has none. Require `ledger_id IS NOT NULL` if and only if any of that bucket's four `minted_*` values is positive. All-zero settlements require `claimed_at IS NOT NULL AND ledger_id IS NULL`, even in a mixed claim. Only positive buckets share the aggregate posting. Verify its deltas against their sums. Each applied offset has one row per bucket and source debt event, including all paid components. For every resource assert `gross = minted + sum(applied)`, with no Stone offsets. Reject changes to any `initial_*` column in a `BEFORE UPDATE` trigger on `internal.inner_demon_offsets` and retain exhausted offsets at zero for possible reopening. Correction uses the streak/due index and bucket keys in §4.2. Set each null reversal or reopening FK once to the correcting relapse event, with guarded `UPDATE ... WHERE ... IS NULL RETURNING`. Only returned rows affect balances or carry. Require the same correcting event on each affected pair and validate all links on restore.

`internal.inner_demon_receipts` is exclusively for exact HTTP status and DTO replay. The claim body is exactly `{paid, bucketCount, appliedOffsets}`. Never embed accounting arrays or scan JSONB for reconciliation. Calendar queries follow private FKs. Healing rows identify their source wound by event FK and must match its habit. `effective_date` pins the account-local posting day. Index credited resistance by that day and by both cap clocks.

```sql
ALTER TABLE internal.inner_demon_events ADD CONSTRAINT event_shape CHECK (
  (kind='near')=(percent IS NOT NULL)
  AND (kind NOT IN ('near','relapse') OR (trigger_tag IS NOT NULL AND mood IS NOT NULL))
);
CREATE INDEX private_order_links ON internal.inner_demon_buckets(ledger_id)
  WHERE ledger_id IS NOT NULL;
CREATE INDEX private_rules_time ON internal.inner_demon_rules(habit_id,starts_at DESC);
CREATE INDEX private_running_deadline ON internal.inner_demon_crises(due_at)
  WHERE state='running';
```

### 2.4 Access control and callable manifest

Enable RLS on **each** new internal table, no client policies, with the following exact migration loop after table creation. Run as the existing hosted Supabase migration owner `postgres`, matching 0001–0006. Retain `postgres` ownership of legacy and new definers so `CREATE OR REPLACE FUNCTION` and restore `setval` work without transferring ownership or granting sequences to clients. Keep `internal` outside exposed schemas. Table owners can bypass RLS, so explicitly test privileges including service-role access. Follow [PostgreSQL row security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html) and [definer search-path guidance](https://www.postgresql.org/docs/current/sql-createfunction.html).

```sql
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
```

All new helpers are invoker functions called inside trusted wrappers. New public functions are `SECURITY DEFINER SET search_path=pg_catalog,pg_temp` with schema-qualified application objects, explicitly qualified temp tables, no user-driven dynamic SQL. Apply equivalent hardening to each replaced wrapper after qualifying existing names. For new or replaced signatures revoke execution from PUBLIC, anon, authenticated and service_role in the creation transaction, then restore authorized `service_role` execution in that transaction per the ACL rules below. Reserve private backup functions for the authenticated server through the same role **and** active lease checks. No grant for internal helpers or retired compatibility paths that lack a checked wrapper. New UUID PKs need no sequence grants.

**Retained signatures affected by Wave 3.** The RPC lists in §2.4 and §3.5 cover only modified and new Wave 3 entries. Internal dependencies are shown for context. Generate the complete retained `public.rpc_*` manifest directly from `pg_proc` in Batch 1A on the effective 0001–0006 database (§9.3), including untouched RPCs and their grants. Preserve parameter names, types, defaults and result contracts. Never reintroduce overloads removed in 0004. Keep `internal.compute_inner_world_passives(integer,numeric,boolean,jsonb)` and its four-argument calls unchanged. Read ephemeral density via `internal.shop_density_bp()`.

```sql
-- 0001:340
internal.trg_sync_account_balances() RETURNS TRIGGER
-- 0005:195
internal.compute_effective_dao_heart( p_acct public.account_state, p_cfg JSONB, p_today_iso DATE ) RETURNS TABLE (effective_score NUMERIC(5, 2), effective_bonus_pct NUMERIC(5, 2))
-- 0005:66
internal.compute_inner_world_passives( p_rank INTEGER, p_dao_heart NUMERIC, p_tribulation_active BOOLEAN, p_landmarks JSONB ) RETURNS TABLE ( total_qi_bonus_pct NUMERIC(5, 2), total_stones_bonus_pct NUMERIC(5, 2), total_essence_bonus_pct NUMERIC(5, 2), tribulation_relief_pct NUMERIC(5, 2), sect_contribution_bonus_pct NUMERIC(5, 2), dao_cap_bonus_pct NUMERIC(5, 2) )
-- 0005:903
internal.compute_foundation_eligibility( p_today_iso DATE DEFAULT CURRENT_DATE ) RETURNS TABLE ( eligible_fledgling SMALLINT, eligible_immortal SMALLINT )
-- 0006:72
internal.ensure_weekly_grace_refill( p_week_key TEXT, p_max_bank INTEGER DEFAULT 2 ) RETURNS INTEGER
-- 0006:314
internal.reconcile_toggl_blocks( p_freeze_before TIMESTAMPTZ, p_candidate_blocks JSONB, p_ledger_source TEXT DEFAULT 'toggl', p_today_iso DATE DEFAULT CURRENT_DATE ) RETURNS TABLE (qi_delta BIGINT, stone_delta BIGINT)
-- 0001:505
internal.check_idempotency( p_key TEXT, p_route TEXT, p_params_hash TEXT ) RETURNS TABLE(found BOOLEAN, status_code INTEGER, body JSONB)
-- 0001:538
internal.store_idempotency( p_key TEXT, p_route TEXT, p_params_hash TEXT, p_status INTEGER, p_body JSONB ) RETURNS VOID
-- 0001:412
internal.promote_due_pending_settings() RETURNS INTEGER
-- 0002:191
public.rpc_save_settings( p_expected_version INTEGER, p_immediate_config JSONB, p_queued_changes JSONB DEFAULT '[]'::jsonb, p_cancelled_keys TEXT[] DEFAULT ARRAY[]::TEXT[], p_finalize_gate BOOLEAN DEFAULT false, p_change_summary TEXT DEFAULT NULL, p_is_settings_import BOOLEAN DEFAULT false ) RETURNS JSONB
-- 0002:179
public.rpc_promote_due_settings() RETURNS INTEGER
-- 0002:349
public.rpc_replace_realms(p_realms_json JSONB) RETURNS JSONB
-- 0006:704
public.rpc_claim_sect_mission( p_claim_key TEXT, p_period_type TEXT, p_period_key TEXT, p_mission_id TEXT, p_title TEXT, p_effective_date DATE, p_qi_awarded INTEGER, p_stones_awarded INTEGER, p_essence_awarded INTEGER, p_contribution_awarded INTEGER ) RETURNS JSONB
-- 0006:824
public.rpc_record_tribulation( p_eval_date DATE, p_today_iso DATE, p_status TEXT, p_required_minutes INTEGER, p_actual_minutes INTEGER, p_shortfall_ratio NUMERIC, p_requested_qi_penalty INTEGER, p_requested_stone_penalty INTEGER, p_dao_heart_debuff NUMERIC, p_use_ward BOOLEAN DEFAULT false ) RETURNS JSONB
-- 0006:960
public.rpc_activate_grace_day( p_effective_date DATE, p_week_key TEXT, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT ) RETURNS JSONB
-- 0002:1302
public.rpc_buy_bundle( p_bundle_id TEXT, p_effective_date DATE, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT ) RETURNS JSONB
-- 0004:1280
public.rpc_buy_pavilion_item( p_item_id TEXT, p_title TEXT, p_effective_date DATE, p_period_week TEXT, p_default_cost INTEGER, p_min_contribution INTEGER, p_daily_limit INTEGER, p_weekly_limit INTEGER, p_max_held INTEGER, p_same_day_unique BOOLEAN, p_one_time_unlock BOOLEAN, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT ) RETURNS JSONB
-- 0002:1522
public.rpc_redeem_custom_reward( p_item_id UUID, p_effective_date DATE, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT ) RETURNS JSONB
-- 0004:1476
public.rpc_set_dao_title( p_title TEXT ) RETURNS JSONB
-- 0006:100
public.rpc_unlock_chapter( p_novel_slug TEXT, p_chapter_id INTEGER, p_effective_date DATE, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT ) RETURNS JSONB
-- 0005:792
public.rpc_upgrade_inner_world_landmark( p_landmark_id TEXT, p_today_iso DATE, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT ) RETURNS JSONB
-- 0005:1015
public.rpc_refine_foundation( p_gate TEXT, p_target_level SMALLINT, p_today_iso DATE, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT ) RETURNS JSONB
-- 0005:1143
public.rpc_breakthrough( p_expected_rank INTEGER, p_claim_all BOOLEAN DEFAULT false, p_today_iso DATE DEFAULT CURRENT_DATE ) RETURNS JSONB
-- 0004:429
public.rpc_apply_toggl_sync( p_lock_owner_id TEXT, p_freeze_before TIMESTAMPTZ, p_quarantine_upserts JSONB, p_current_over_threshold_ids BIGINT[], p_reconcile_from TIMESTAMPTZ, p_raw_entries_cache JSONB, p_active_entry_json JSONB, p_candidate_blocks JSONB, p_today_iso DATE DEFAULT CURRENT_DATE ) RETURNS JSONB
-- 0005:570
public.rpc_resolve_quarantine( p_entry_id BIGINT, p_action TEXT, p_expected_status TEXT, p_capped_duration_sec INTEGER, p_is_late BOOLEAN, p_lock_owner_id TEXT, p_expected_cache_synced_at TIMESTAMPTZ, p_freeze_before TIMESTAMPTZ, p_candidate_blocks JSONB, p_late_block JSONB, p_idem_key TEXT, p_route TEXT, p_params_hash TEXT, p_today_iso DATE DEFAULT CURRENT_DATE ) RETURNS JSONB
-- 0004:741
public.rpc_apply_mohasba_sync( p_lock_owner_id TEXT, p_dao_heart_score NUMERIC, p_dao_heart_bonus_pct NUMERIC, p_catalog_periods JSONB, p_catalog_actions JSONB, p_catalog_settings JSONB, p_state_ops JSONB, p_today_iso DATE DEFAULT CURRENT_DATE ) RETURNS JSONB
-- 0005:1695
public.rpc_export_backup() RETURNS JSONB
-- 0005:1738
public.rpc_restore_backup(p_backup JSONB) RETURNS JSONB
```

**New RPC and helper signatures.** `jsonb` public results use `{status,body}` except where the existing manifest returns raw documents or scalar counts. Business errors are typed envelopes. Internal JSON arguments are validated domain records described below. The private command and query functions accept closed discriminants only. No string-to-function dispatch.

```sql
public.rpc_shop_snapshot() RETURNS jsonb
public.rpc_shop_edit(p_command jsonb,p_idem_key text,p_params_hash text) RETURNS jsonb
public.rpc_shop_buy(p_item_id text,p_expected_rev int,p_quote text,p_idem_key text,p_params_hash text) RETURNS jsonb
public.rpc_shop_equip(p_aura text,p_idem_key text,p_params_hash text) RETURNS jsonb
public.rpc_wave3_public_state() RETURNS jsonb
public.rpc_vault_open(p_session_hash text,p_lease_hash text) RETURNS jsonb
public.rpc_vault_close(p_session_hash text,p_lease_hash text) RETURNS jsonb
public.rpc_vault_read(p_session_hash text,p_lease_hash text,p_query jsonb) RETURNS jsonb
public.rpc_vault_write(p_session_hash text,p_lease_hash text,p_command jsonb,p_idem_key text,p_params_hash text) RETURNS jsonb
public.rpc_vault_export(p_session_hash text,p_lease_hash text) RETURNS jsonb
public.rpc_vault_restore(p_session_hash text,p_lease_hash text,p_document jsonb,p_idem_key text,p_params_hash text) RETURNS jsonb

internal.wave3_clock(p_at timestamptz) RETURNS TABLE(today date,week_start date,week_key text,zone text)
internal.wave3_gap(p_rank int,p_scale numeric) RETURNS TABLE(floor_qi bigint,next_qi bigint,gap_qi bigint)
internal.shop_density_bp() RETURNS int
internal.shop_validate(p_id text,p_version jsonb) RETURNS void
internal.shop_looser(p_before jsonb,p_after jsonb) RETURNS boolean
internal.shop_promote(p_at timestamptz) RETURNS int
internal.shop_quote(p_item_id text,p_at timestamptz) RETURNS jsonb
internal.shop_settle(p_item_id text,p_rev int,p_quote text,p_at timestamptz) RETURNS jsonb
internal.shop_apply(p_order_id uuid,p_resolved jsonb,p_at timestamptz) RETURNS void
internal.shop_day_effects(p_from date,p_to date) RETURNS jsonb
internal.shop_charge(p_kind text,p_at timestamptz,p_context jsonb) RETURNS jsonb
internal.shop_reconcile_boosts(p_blocks jsonb,p_at timestamptz) RETURNS jsonb
internal.sect_claim_plan(p_key text,p_at timestamptz) RETURNS jsonb
internal.inner_demon_require(p_session_hash text,p_lease_hash text,p_touch boolean) RETURNS void
internal.inner_demon_validate(p_config jsonb) RETURNS void
internal.inner_demon_looser(p_before jsonb,p_after jsonb) RETURNS boolean
internal.inner_demon_promote(p_at timestamptz) RETURNS int
internal.inner_demon_accrue(p_habit_id uuid,p_at timestamptz) RETURNS int
internal.inner_demon_claim(p_selection jsonb,p_at timestamptz) RETURNS jsonb
internal.inner_demon_penalty(p_command jsonb,p_at timestamptz,p_apply boolean) RETURNS jsonb
internal.inner_demon_crisis(p_command jsonb,p_at timestamptz) RETURNS jsonb
internal.inner_demon_stats(p_habit_id uuid,p_month date,p_at timestamptz) RETURNS jsonb
internal.inner_demon_summary(p_at timestamptz) RETURNS jsonb
internal.inner_demon_wound(p_at timestamptz) RETURNS numeric
internal.inner_demon_redeem(p_at timestamptz) RETURNS int
internal.inner_demon_heal(p_points numeric,p_at timestamptz,p_ledger_id bigint) RETURNS int
```

**Exact ACL application.** Repeat table ACLs after each schema addition. Use full identities from the Batch 1A inventory to retain grants on upgraded RPCs, including direct `service_role` execution of `rpc_claim_sect_mission` and `rpc_breakthrough`. In 0009 preserve existing `service_role` grants for every untouched legacy RPC. Never revoke by omission from these lists. Assert one matching identity per name and verify the full signatures before applying the following new-entry allowlist. A matching prefix alone never grants access.

```sql
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS ident,n.nspname AS ns
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
    WHERE (n.nspname='internal' AND p.proname ~ '^(wave3_|shop_|inner_demon_|sect_claim_plan$)')
       OR (n.nspname='public' AND p.proname IN (
         'rpc_shop_snapshot','rpc_shop_edit','rpc_shop_buy','rpc_shop_equip',
         'rpc_wave3_public_state',
         'rpc_vault_open','rpc_vault_close','rpc_vault_read','rpc_vault_write',
         'rpc_vault_export','rpc_vault_restore'))
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.ident);
    IF f.ns='public' THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',f.ident);
    END IF;
  END LOOP;
END;
$$;
```

**Invocation protocol**

1. For all economic writes take `PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))` first, including existing settings and realm changes influencing quotes. Use the same order for all wrappers. No external API calls while locked. Capture one `clock_timestamp()` as `v_at` (`captured_at`) after acquiring the lock. Set `logged_at` and `purchased_at` explicitly from that instant for new events and orders. Preserve original timestamps on import. Derive the effective local date with `(captured_at AT TIME ZONE zone)::date` and `to_char(today,'IYYY-"W"IW')`. Reject stale owner dates instead of trusting the browser. Validate sync lease and any required private lease again inside the transaction. Lock session/lease then singleton and affected rows in stable ID order. Every entry that can reach passives, including a preview, takes the same lock and samples the clock once. Never take this value from a request.
   - In 0008 every rewritten caller must execute `PERFORM set_config('app.wave3_at', v_at::text, true);` immediately after sampling and before any nested reads. This covers `rpc_apply_toggl_sync`, `rpc_resolve_quarantine` (both paths), `rpc_record_tribulation`, `rpc_claim_sect_mission`, `rpc_breakthrough`, `rpc_wave3_public_state` and `rpc_shop_snapshot`. In `internal.shop_density_bp()` use `COALESCE(NULLIF(current_setting('app.wave3_at', true), '')::timestamptz, now())` so a missing or reset setting is safe for legacy calls.
2. After authorization and before quote, revision or eligibility checks, use `public.idempotency_keys` and `internal.check_idempotency` / `internal.store_idempotency` (0001:505–557) for public shop and other keyed mutations, including the two retained entries in step 5. Preserve legacy 24h expiry. For new durable economic successes use the same table with `expires_at='infinity'` via a server-only route allowlist in the retained store helper. Scope its conflict update with an explicit expired-key predicate. One outer writer checks the global key, route and SHA-256 of canonical validated parameters including IDs and revisions. Return the exact status/body on match or 422 on reuse with changed route or digest. Keep private keys, digests and DTOs solely in `internal.inner_demon_receipts` and require a live lease on every replay. Never cache failed previews.
3. On writes promote existing due settings, shop changes and relevant private changes under lock before resolving state. Process by due time then target. Use original due time for effective schedules; Wave 3 SQL mutation routines enforce `due_at := v_at + interval '24 hours'` on newly queued `shop_pending` rows while the table constraint `CHECK (due_at > queued_at)` permits migrated legacy rows. Reject stale base revisions: compare `target='lock'` strictly against `account_state.shop_lock_revision` (incremented only on `shop_locked` transitions) and `target='covenant'` strictly against `inner_demon_preferences.covenant_revision` (incremented only on `covenant` transitions), so unrelated catalog edits or immediate `whisper` toggles never abort a due 24h unlock. Public GETs project effective due changes without persisting them. A GET for public summary performs no private accrual, reads only numeric/hint projections and evaluates overdue rules without exposing drafts. A private snapshot can materialize missing buckets under lock. No ledger mint on reads.
4. Recompute quote, limits, availability, prices, bonuses, date and floor. Execute one transaction including prerequisites, spends, grants, inventory, activity, immutable financial rows and receipt. Use an exception subtransaction for all writes after validation. PostgreSQL returning a 409 after debiting would commit the debit. Raise to roll back then map the error. Re-read trigger-updated values before responding.
5. Upgrade `public.rpc_claim_sect_mission`, `public.rpc_breakthrough` and `public.rpc_restore_backup` directly with `CREATE OR REPLACE FUNCTION` at the exact signatures above. Keep their `service_role` grants and call them directly. Recompute mission eligibility and rewards with `internal.sect_claim_plan` under lock and recheck rank and advancement in the breakthrough body. Keep the unique claim key and expected-rank guard for direct callers. For keyed HTTP calls, forward the validated K in a request-scoped `Idempotency-Key` header to PostgREST, never in shared client defaults. Each body reads it from the request headers, uses its fixed route and hashes the normalized intent (§5.2; canonical `p_backup` for `rpc_restore_backup`) for step 2. In `rpc_restore_backup`, run `internal.check_idempotency` under the ledger lock **before** the empty-target guard and invoke `internal.store_idempotency` with the durable allowlisted route at the end of the restore transaction (after replaying backup rows). Existing direct calls without a header retain their original guards. Add no parameters, overloads or wrapper RPCs. Legacy purchase functions remain thin adapters with server resolution, no trust in old cost or limit parameters. Every API path, including Gate and custom aliases, uses the same relevant settlement and counting logic.
   - Both the Toggl and quarantine RPCs require validated `heavy_runs: [{ start_at, end_at, min_weight }]` on every `p_candidate_blocks` element and on any non-null `p_late_block`. Use `[]` for no runs. The JSONB signatures stay unchanged. Apply §3.5 steps 4–5 and §4.3 to persistence and event-time redemption, including late approvals.
6. `rpc_wave3_public_state` returns the three hint fields plus neutral effective modifiers, session matching mode, base grace and date map (§3.5), equipment and revision. `rpc_shop_snapshot` returns current sanitized shop rows, quotes, policy and due times. Apply §5.1 admission limits before expensive reads, entirely outside PostgreSQL.
7. `rpc_vault_read` dispatches snapshot, month, page, preview or touch. `rpc_vault_write` dispatches habit, rules, archive, covenant, claim, penalty or crisis. Open stores a session-bound hash only, close deletes only that lease. Expiry and revocation win over writes. The private lease is never an argument to the general shop or bootstrap.

### 2.5 Backup and recovery

- Extend `BackupDocumentSchema` into explicit v1/v2 branches. Require v2 arrays for orders (including reservations), items, versions, effects, unlocks, pending edits, allowlisted durable public `idempotency_keys` successes and `grace_day_activations`. Include the public account policy and revision fields, three grace account fields, extended deltas, charge pins/slots, dated entitlements, all 0005 sections and high-water IDs. Include `shop_qadaa` and `wave3_focus_proof` after their referenced effects, Mohasba state and blocks. Public backups exclude private tables, credentials, sessions, leases, unrelated raw HTTP payloads and private counters. Pin the factory release. Raw `rpc_export_backup()` preserves Wave 1 `inner_demon_ward` identifiers and `innerDemonWardActive` verbatim for lossless DB round-tripping. Apply the §3.3 ward normalizer before restore validation, accepting canonical SQL names unchanged. Public backups must contain zero `vault*` or `relapse*` keys at any depth (case-insensitive) and zero private tables or payloads. Enforce the allowlist on export and restore, including nested replay bodies. The ward exception covers only these compatibility names.
- Private full backup runs only through the Vault on explicit request. Use one locked export including the public document and all durable private tables except leases, nested under `{format:2,public,private}`. Encrypt server-side with authenticated encryption using a dedicated backed-up server secret, random nonce per export, authenticated version and key ID, generic filename. No decrypted temporary files or unredacted error messages. Verify ownership, key availability and integrity before parsing a restore. Keep keys out of backups and Git. Public exports alone cannot restore private history. Surface that limitation only inside the Vault. A public restore into an empty installation preserves masked financial totals without granting a second private payout.
- Validate PK/FK ownership, ISO dates, streak bounds, reward vectors, schedules, ledger links, masked titles and metadata, order/effect conservation, queue bases and unique replay keys. Preserve the empty-target checks in `backup-service.ts` and 0005 for both formats, covering new durable state except untouched singleton and factory seeds. Under lock, resolve keyed replay before the empty-target guard, then replace only known seeds. Use ISO-local grace defaults on older documents. Restore in this order inside one transaction.

1. Import realms, settings and pending settings, then `public.custom_rewards` **before** `internal.shop_items` so `legacy_custom_id` always resolves. Load item versions and queue data with only the circular current-revision FK deferred. For v1 build factory and migrated custom mappings from restored data and convert outstanding `pavilion.items.%` leaves at import using §2.1. Reject those leaves in v2 pending settings. Never defer conversion to promotion.
2. Replay `public.ledger_entries` in ascending explicit ID order through the installed trigger. Immediately reseed `public.ledger_entries_id_seq` before any generated ID, especially the v1 synthetic opening. Use the following PL/pgSQL even for an empty replay.

```sql
SELECT max(id) INTO v_max_id FROM public.ledger_entries;
PERFORM setval(pg_get_serial_sequence('public.ledger_entries','id'),
               COALESCE(v_max_id,1), v_max_id IS NOT NULL);
```

3. Only v1 with nonzero exported net progression inserts `progression_opening` now. A populated replay gets max ID + 1, an empty replay starts at 1. V2 replays its own opening. Preserve exported high-water marks at final reseed. Restore orders before effects and unlocks, then pinned blocks, Mohasba state, Qadaa links, focus proof, remaining gameplay and public replay keys. Validate the explicit `infinity` sentinel only for approved durable replay rows. For v1 derive legacy holdings and pins from the restored history.
4. For paired restore load private preferences, habits, rules, milestones, drafts and streaks, then source events before healing events, followed by crises, wounds, buckets, offsets, bucket settlements, offset applications and HTTP receipts. In `rpc_vault_restore` verify credited Heart, shared salve links, event times, reversal markers and §2.3 settlement and ledger rules, including fully offset buckets. For each original offset event and each of Qi, Essence and Contribution require exact equality `initial_* = remaining_* + COALESCE(SUM(applied_*) FILTER (WHERE reopened_by_event_id IS NULL), 0)`. Start from every offset and left join applications by `offset_event_id`, including offsets with no applications. `remaining_*` and `applied_*` denote the respective `qi`, `essence` or `contribution` columns on offsets and applications. Abort the paired restore on any mismatch. Revoke leases on success.
5. Reseed remaining sequences before generated writes, check counts and compare **six** ledger balances including committed units. Abort both halves on any mismatch. Sequence changes can survive rollback, so recheck and reseed on retry. Never restore over a populated workspace.

- Snapshot the database with restricted access before deployment. Test restore in isolation. Never use the runbook's initial clean reset on a populated workspace. Before first Wave 3 write a release can be rolled back transactionally or restored from the preflight snapshot under maintenance. After real writes keep forward-compatible readers and ledger trigger, disable new entry points, preserve sealed data and receipts, and forward-fix. Never down-migrate by dropping deltas, reverting to direct writers or silently discarding post-cutover claims.

## 3. Domain engine and Grand Pavilion

### 3.1 Numerical contracts

- `T(r) = round(realm_definitions[r].base_qi_threshold × progression.realm_pacing_scale)`. Use the **stored current rank**. `G=T(r+1)−T(r)`. Validate all 39 ordered thresholds and strictly positive scaled gaps (reject rounding collisions). At 39 return null next/gap and disable gap-only products and bottleneck. Keep surplus and explicit breakthrough. Existing pinned boosts finish at their original cap. A deficit does not depress G.
- `P(bp,f)=max(f, floor((G×bp+5000)/10000))`. Use exact nonnegative SQL numeric, basis points and integer arithmetic in previews. Scale thresholds separately. Round deductions before subtraction. Reject unsafe JS integers on DTO boundaries or transmit large IDs as decimal strings. Price does not scale with realm. Display both percentage and settled amount.
- `L=Σ clamp(level,0,5)` over `sanctuary_gardens, spirit_vein_nexus, astral_law_observatory, soul_anchor_pavilion, cellular_star_net, law_equilibrium_dome`. `E(base)=round(base×(30+L)/30)`. At L=0/15/30 a crystal yields 60/90/120. Shop grants do not recursively trigger passives. Discounts cost `max(1,ceil(original×(10000−bp)/10000))` after ordinary calculation and before any deduction.
- Pin order revision, settings version, rank, thresholds, L, formula, resolved integers, UTC purchase instant, local day and ISO week. Short-lived quote fingerprint covers these determinants (day instead of exact purchase instant), eligibility, price, effects, next-use cap and policy revision. Recompute on settlement, return 409 on mismatch. Resolve daily/weekly counts under lock independently of the bootstrap's limited historical query.

| Rank | T → next | G | Gathering 8%, min 20 | Pure 15%, min 40 | Surge 25%, min 60 | ×1.30 cap 6%, min 25 | Dual cap 5%, min 20 | Breaker 10%, min 30 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 0 → 300 | 300 | 24 | 45 | 75 | 25 | 20 | 30 |
| 8 | 6,300 → 8,000 | 1,700 | 136 | 255 | 425 | 102 | 85 | 170 |
| 20 | 37,800 → 41,200 | 3,400 | 272 | 510 | 850 | 204 | 170 | 340 |
| 35 | 99,300 → 104,200 | 4,900 | 392 | 735 | 1,225 | 294 | 245 | 490 |

For 400 post-bonus normal Qi at rank 8 the new Meridian gives `min(102,120)=102` extra. A legacy ×1.25 capped at 250 gives 100. With scale 1.5 at rank 8, G=2,550 and 8% gives 204.

### 3.2 Catalog release 1

Exactly 38 built-ins in the first five filters. The table uses internal IDs with the public ward alias defined in §5.4. Category 6 contains only owner-authored items. S = `stones`, C = `sect_contribution` exchange rights, E = `world_essence` requisition. D/W counts local day/ISO week, dash means null. Unless shown, cooldown is 0 minutes, minimum Contribution 0, enabled true. H1 means one unresolved effect per family, U means lifetime unique. `today` ends at next local midnight. Listed item effects map directly to section 3.3. Gate prices below are live settings references. Other defaults are seeds. Carry the owner's existing prices, enabled flags and any pending guarded edits at migration.

| # | Category | Stable ID | Arabic name | Price | D/W | Resolved behavior and gate |
|---:|---:|---|---|---:|---|---|
| 1 | 1 | `pack_1` | فصل واحد | `single_chapter_cost` S | –/– | +1 chapter credit. Direct single unlock remains separate. |
| 2 | 1 | `pack_5` | حزمة خمسة فصول | `bundle_5_cost` S | –/– | +5 credits |
| 3 | 1 | `pack_10` | حزمة عشرة فصول | `bundle_10_cost` S | –/– | +10 credits |
| 4 | 1 | `debt_waiver` | إذن إعفاء الزيادة | 2 S | 1/2 | H1, waive surcharge on next valid borrowed chapter |
| 5 | 1 | `debt_relief` | قسيمة سداد طارئ | 12 S | 1/1 | H1, prepay `arm_emergency_relief` while solvent. Require a continuous heavy run ≥60m starting at or after arming. After `ice_breaker_bonus` and `debt_warmup_ticket`, re-read Stones. Consume only if still negative, paying `min(20, -stone_balance)` |
| 6 | 2 | `qi_gathering_pill` | حبة جمع التشي | 45 S | 1/2 | P(800,20) |
| 7 | 2 | `pure_condensation` | حبة التكثيف النقي | 90 S | 1/1 | P(1500,40), ≥250 C lifetime |
| 8 | 2 | `weekly_surge` | حبة الدفعة الأسبوعية | 160 S | 1/1 | P(2500,60), ≥750 C lifetime |
| 9 | 2 | `meridian_elixir_v2` | إكسير صفاء المسارات | 75 S | 1/2 | H1, ×1.30 next block, P(600,25) |
| 10 | 2 | `dual_seclusion` | شراب الخلوتين | 100 S | 1/1 | H1, ×1.25 next two, each P(500,20) |
| 11 | 2 | `dawn_awakening` | إكسير يقظة الفجر | 35 S | 1/2 | H1, ×1.20 first qualifying start in local [04:00,08:00) today, P(400,15), unavailable after window |
| 12 | 2 | `bottleneck_pill` | حبة كسر عنق الزجاجة | 75 S | 1/1 | H1, P(1000,30) once on success and −10 required Heart points, ≥250 C lifetime |
| 13 | 2 | `deep_focus` | كبسولة التركيز العميق | 80 S | 1/1 | H1, +20% for 3 elapsed hours, total P(700,30) |
| 14 | 2 | `qadaa_harmonizer` | إكسير اتساق القضاء | 30 S | 1/2 | H1, +15% of next qualifying Qadaa Qi, P(300,10), 24h |
| 15 | 3 | `heart_calming_incense` | بخور صفاء القلب | 20 S | 1/3 | +8 Heart today and clear today's tribulation debuff |
| 16 | 3 | `supreme_clarity` | بخور الصفاء الأسمى | 45 S | 1/1 | +15 Heart today and clear today's tribulation debuff |
| 17 | 3 | `seclusion_leave_talisman` | تعويذة الإجازة المشروعة | 35 S | 1/2 | Exempt today only |
| 18 | 3 | `inner_demon_ward` | درع الثبات | 25 S | 1/2 | H1, halve next applicable tribulation |
| 19 | 3 | `extra_grace` | تصريح سماح إضافي | 60 S | 1/1 | +1 pass within bank cap |
| 20 | 3 | `heart_salve` | بلسم سكينة القلب | 60 S | 1/2 | Clear active Heart strain, neutral wording only |
| 21 | 3 | `extended_sandglass` | ساعة الرمل الممدودة | 25 S | 1/3 | Raise today's grace to 15m |
| 22 | 3 | `grand_sandglass` | ساعة الرمل الكبرى | 50 S | 1/1 | Raise today's grace to 20m |
| 23 | 4 | `world_essence_crystal` | بلورة جوهر العالم | 30 S | 2/5 | E(60) |
| 24 | 4 | `starlight_geode` | صخرة ضوء النجوم الكثيف | 85 S | 1/2 | E(180) |
| 25 | 4 | `foundation_voucher` | إذن إعادة صقل الأساس | 110 C | 1/1 | H1, −30% next eligible refinement |
| 26 | 4 | `vitality_dew` | ندى الحيوية السماوية | 90 E | 1/2 | +15% hosted density today, rank ≥7 |
| 27 | 4 | `landmark_permit` | تصريح ترقية معلم | 80 C | 1/2 | H1, −20% next landmark |
| 28 | 4 | `dao_convergence` | نواة التقاء المسارات | 120 E | 1/1 | H1, −15% next refinement, shares voucher slot |
| 29 | 4 | `horizon_expansion` | حجر اتساع الأفق | 140 C | 1/1 | H1, −35% next landmark, shares permit slot |
| 30 | 5 | `sect_bounty_scroll` | لفيفة المهمة الإضافية | 20 S | 1/3 | Activate today's `daily_bounty_sprint` |
| 31 | 5 | `double_contribution` | مرسوم مضاعفة المساهمة | 45 S | 1/2 | H1, ×2 base Contribution on next claim |
| 32 | 5 | `weekly_accelerator` | مسرّع المهمة الأسبوعية | 70 S | 1/1 | This ISO week only, 9h instead of 10h for `weekly_hours_pillar` |
| 33 | 5 | `dao_title_seal` | ختم لقب الداو | 80 S | 1/1 | U, enable editable title, ≥750 C lifetime |
| 34 | 5 | `aura_jade` | وشاح اليشم | 300 C | 1/1 | U, jade wind |
| 35 | 5 | `aura_ember` | شفق الجمر | 240 E | 1/1 | U, ember arc |
| 36 | 5 | `aura_rain` | مطر الفضة | 150 S | 1/1 | U, silver rain |
| 37 | 5 | `aura_filament` | خيوط الأفق | 750 C | 1/1 | U, horizon filaments |
| 38 | 5 | `aura_lotus` | ضياء اللوتس | 450 E | 1/1 | U, lotus caustics |

### 3.3 Effect Composer schema

Proposed `src/domain/shop/{effects,model,catalog,quote,policy}.ts`. Use Zod 4 strict objects at every untrusted boundary. The following is the normative wire grammar. Derive the TypeScript union from it. All fields introduced into persisted settings have explicit defaults. Keep item definitions and private configuration outside `settings_versions`. Gate pack prices remain settings fields. Do not extend `PAVILION_ITEM_IDS` blindly because the old settings validator and cooling-off classifier depend on the ten legacy keys.

**One symmetric ward normalizer.** Map `inner_demon_ward` ↔ `steadfast_ward` and `innerDemonWardActive` ↔ `steadfastWardActive` at schema-defined ID, map-key, flag and path positions, including nested settings, pending targets, receipts and ledger metadata. Inbound uses the left-hand SQL identities before Zod, classification, hashing or lookup. Outbound uses the right-hand public aliases after SQL reads and before public DTO validation. Accept already canonical names, reject alias collisions and leave free text untouched. Apply the same function at the mutation, restore and read boundaries specified in §5.2. Preserve canonical names in raw SQL backups (§2.5).

```ts
import { z } from 'zod'
const int = (lo: number, hi: number) => z.number().int().min(lo).max(hi)
const Currency = z.enum(['stones','sect_contribution','world_essence'])
const Aura = z.enum(['jade','ember','rain','filament','lotus'])
const cap = { cap_bp: int(1,2500).default(500), floor: int(0,100).default(20) }
const Effect = z.discriminatedUnion('kind', [
  z.strictObject({kind:z.literal('grant_qi_fixed'), amount:int(1,1000)}),
  z.strictObject({kind:z.literal('grant_qi_realm_gap_pct'), bp:int(1,2500), floor:int(0,100).default(20)}),
  z.strictObject({kind:z.literal('grant_world_essence_fixed'), amount:int(1,1000)}),
  z.strictObject({kind:z.literal('grant_world_essence_scaled'), base:int(1,500)}),
  z.strictObject({kind:z.literal('grant_sect_contribution'), amount:int(1,500)}),
  z.strictObject({kind:z.literal('boost_dao_heart_today'), points:int(1,20), clear:z.boolean().default(true)}),
  z.strictObject({kind:z.literal('arm_session_qi_multiplier'), mult_milli:int(1100,2000),
    charges:int(1,3).default(1), window:z.enum(['any','dawn']).default('any'), ...cap}),
  z.strictObject({kind:z.literal('arm_timed_qi_boost'), bp:int(100,5000), hours:int(1,24), ...cap}),
  z.strictObject({kind:z.literal('grant_tribulation_leave')}),
  z.strictObject({kind:z.literal('arm_tribulation_ward'), bp:int(1,5000).default(5000)}),
  z.strictObject({kind:z.literal('grant_grace_day_pass')}),
  z.strictObject({kind:z.literal('extend_micro_break_today'), minutes:int(1,30)}),
  z.strictObject({kind:z.literal('heal_heart_strain'), points:int(1,25).default(25)}),
  z.strictObject({kind:z.literal('arm_bottleneck_discount'), bp:int(1,1500),
    floor:int(0,100).default(30), heart:int(0,10).default(10)}),
  z.strictObject({kind:z.literal('arm_debt_surcharge_waiver')}),
  z.strictObject({kind:z.literal('arm_foundation_discount'), bp:int(1,5000)}),
  z.strictObject({kind:z.literal('arm_sect_double_contribution')}),
  z.strictObject({kind:z.literal('grant_extra_daily_mission')}),
  z.strictObject({kind:z.literal('unlock_3d_aura'), code:Aura}),
  z.strictObject({kind:z.literal('unlock_dao_title')}),
  z.strictObject({kind:z.literal('grant_chapter_credits'), count:z.union([z.literal(1),z.literal(5),z.literal(10)])}),
  z.strictObject({kind:z.literal('arm_emergency_relief'), amount:int(1,20).default(20)}),
  z.strictObject({kind:z.literal('arm_qadaa'), bp:int(1,1500).default(1500), ...cap}),
  z.strictObject({kind:z.literal('boost_density_today'), bp:int(1,1500).default(1500)}),
  z.strictObject({kind:z.literal('arm_landmark_discount'), bp:int(1,3500)}),
  z.strictObject({kind:z.literal('accelerate_weekly'), minutes:int(1,60).default(60)})
])
const EffectSpec = z.strictObject({
  v:z.literal(1).default(1),
  real_world_treat:z.string().trim().min(1).max(240).nullable().default(null),
  effects:z.array(Effect).max(8).default([])
}).refine(s => s.real_world_treat !== null || s.effects.length > 0)
const ItemVersion = z.strictObject({
  title:z.string().trim().min(1).max(120), description:z.string().trim().max(400).default(''),
  currency:Currency.default('stones'), price:int(1,100000).nullable(),
  daily_limit:int(1,100).nullable().default(null), weekly_limit:int(1,700).nullable().default(null),
  cooldown_minutes:int(0,43200).default(0), min_contribution:int(0,100000).default(0),
  enabled:z.boolean().default(true), effect_spec:EffectSpec
})
type EffectSpecV1 = z.infer<typeof EffectSpec>
type ShopVersion = z.infer<typeof ItemVersion>
type GameEffect = z.infer<typeof Effect>
type ShopCurrency = z.infer<typeof Currency>
type Delta = { qi:number; stones:number; credits:number; essence:number; contribution:number; committed:number }
interface ItemQuote {
  itemId:string; rev:number; category:1|2|3|4|5|6; version:ShopVersion
  price:number; settingsVersion:number; fingerprint:string; delta:Delta; resolved:GameEffect[]; amounts:number[]
  purchasedToday:number; purchasedWeek:number; eligible:boolean
  reasons:string[]; nextAt:string|null; held:number; owned:boolean
}
```

**Cross-field validator, identical on both sides.** Reject unknown types/keys, nonfinite or fractional integers, duplicate effect family, duplicate grants from fixed and scaled variants of one resource, invalid Unicode controls, missing or nonpositive non-pack prices, non-null stored pack prices, shorter weekly than daily limits when both given, repeated unlocks and economically empty results. A treat and effects may coexist. Use `isHalalLoreText` plus strengthened normalized Arabic guards for shared labels. Render user text as text nodes. Treat text is owner-facing and never ledger metadata. A bought treat is immediately recorded as fulfilled, with no second redeem button or repeat grant.

| Rule | Server decision |
|---|---|
| Currency safety | S accepts the general list. C and E accept only real-life treats, cosmetics, `boost_density_today` and the two World discounts. Keep their catalog out of `pavilion_purchases`. Reject every other combination including mixed bundles, waiver, relief, paid mission, grace, sandglass or immediate currency grant. Never allow a C↔E loop, rebate to the payment unit or credit generation from C/E. |
| Gate compatibility | Only `pack_N` can grant exactly N credits as a required effect. Fixed S settlement. Pack versions and factory definitions use `price:null`. Omit price entirely from pending pack patches. Display the resolved `ItemQuote.price` and edit through settings only. Only `debt_relief` can arm emergency relief. Waiver S-only, H1, applied once. Additional safe effects on packs must work on both purchase APIs. Edit any built-in's labels, price, effects, limits, enabled state and compatible currency. Explain forbidden combinations inline. Pack reset restores factory non-price fields and keeps the live Gate price. Classify a requested Gate price change separately under §3.4. |
| Families | One held session effect across single/dual/dawn and one independent timed effect. Permit either purchase order and both extras on the same eligible block. Block a second timer until expiry even at exhausted cap. Legacy pins take priority within the session family. Keep other H1 families separately exclusive. Incense uses strongest same-day value, clears only qualifying tribulation, cannot heal a wound. Grace refill before grant, reject full bank. Reject duplicate leave, leave on rest/grace day, unused offers at terminal rank, lower/equal sandglass, already-met threshold accelerators, already unlocked title/aura and salve with no active wound. If any part fails, reject entire order. |
| Acquisition caps | Enforce item counts, weekly counts, cooldown, enabled/global switches, debt, unlocks, holdings, then shared account limits. New effect combinations cannot bypass limits via clone, delete, reset, rename or second tab. Charge only after preview shows usable effect. |
| History | Disable purchase of old `meridian_elixir`, seed `meridian_elixir_v2` from its price/config, retain old count identity. Import historic sandglass, leave and scroll dates needed for mutable lookback. Read `metadata_json.custom_reward_id` or UUID `external_id` for old custom redemptions. Convert each held legacy charge and active ward/pill into one tagged instance, including armed instant and legacy cap. Backfill each already-consumed boosted block with a distinct spent legacy instance and slot. Avoid double counting in `active_effects_json` by projecting compatible neutral DTO fields from the new inventory. |

### 3.4 Settlement and consumers

**Order.** Resolve `shop_items.current_rev` or factory under lock. Check `G`, effects revision, rank, balances and count predicates again. Reject new Stone-currency (`S`) shop purchases while in Stone debt; allow `sect_contribution` (`C`) and `world_essence` (`E`) orders while in Stone debt since they never spend Stones (users who want `heart_salve` purchasable while in Stone debt can customize its currency to `C` or `E` in the Effect Composer, or clear the wound via the 60m Redemption Quest). Existing paid credits remain usable. Compute the complete vector before insertion. S uses negative `stone_delta`, E uses negative `essence_delta`, C uses positive `committed_delta`. Combine any instant grants into the same ledger row. Compute and validate both weekly reservations (§3.6) under the same lock before spending. Store them on the immutable order. Use `buy_bundle` for packs, `redeem_custom` for custom Stone purchases, `buy_pavilion_item` for other S items and `shop_exchange` for C/E. Order references that row, effects reference the order. Immediate effects use the resolved payload and never a fresh catalog lookup. Emit equipment changes only after success. For a stale quote, clear busy state, refresh the item and require a fresh confirmation.

**No bypass through settings.** Keep `SettingsConfigSchema` and `SaveSettingsRequestSchema` as the existing general editing path. `settings.pavilion.enabled` remains a master switch for cultivation merchandise. Maintain old `pavilion.items` and cap for legacy parsing and existing armed charges. At cutover import existing overrides and fence direct future edits to migrated leaves in `settings-service.ts`, import and `rpc_save_settings`. Move outstanding `pavilion.items.%` rows once in 0007 (§2.1), mapping `meridian_elixir` to `meridian_elixir_v2`. `internal.promote_due_pending_settings()` never reads or writes `internal.shop_pending` or translates legacy paths. Move UI links to the composer. At quote and again at settlement using §2.4 due-state rules, resolve `pack_1/pack_5/pack_10` exclusively from active `settings_versions.config_json.novel_gate` (`single_chapter_cost/bundle_5_cost/bundle_10_cost` respectively, 0002:1331–1345). Include version number and live price in the fingerprint, reject stale quotes with 409 and pin the actual payment and settings version in order history. Apply this to the Gate, shop and legacy adapters.

**Pack edit admission.** Under lock, classify `gateChange` via `classifySettingsDiff` with mandatory Gate cooling and any applicable shop guard. Classify the non-price diff independently against the current item revision. If both need queuing, reject the whole `Edit` with HTTP 400 `COUPLED_PENDING_SPLIT_REQUIRED` before applying immediate fields, cancelling pending work or writing either queue. Otherwise commit the allowed immediate work and at most one queued part atomically. Only `public.pending_settings_changes` may queue a Gate price, only `internal.shop_pending` may queue non-price pack fields. Promote, replace or cancel each separately by its own target and deadline. Recompute the projection directly from settings. No numeric pack price enters `shop_versions`, factory JSON or `shop_pending`. Never update an immutable settings version.

**Covenant comparison.** Shop and Vault switches are independent, default off on `account_state` and `inner_demon_preferences` respectively. Enabling is immediate. Disabling while locked is itself delayed for 24 elapsed hours. Compare canonicalized values including defaults, sorted effects by family and milestones by day. Null limit is infinity. Price, minimum contribution or cooldown down, limit up, re-enable, added value, larger amount/multiplier/charges/cap/duration, earlier eligibility, broader trigger, new beneficial item, incomparable currency change and any uncertain comparison are loosening. Removal or weakening of a penalty or shortening its duration also loosens. Compare a reset exactly like an edit. Lowered rewards, raised prices and tighter limits apply immediately. For mixed changes apply independent tightening first and base the delayed remainder on the resulting revision. Keep interdependent non-pack fields such as item currency and price together within a single shop patch. Apply pack admission above before either phase. Preview both phases. One pending candidate per target. Compare pack prices using the effective and proposed Gate settings, independent of the null version price. A replacement restarts 24h. A conflicting immediate edit cancels the old pending candidate visibly. Cancel never applies it. Validate again at promotion, reject stale versions, log only neutral public outcomes. Scope private targets entirely to private storage. Do not let clock, timezone, settings import, archival, clone or multiple tabs silently bypass a pending lock. New habits start with standard selected defaults while a locked custom increase cools. Existing earned buckets and purchased specs never change.

**Gate and debt.** Preserve `rpc_unlock_chapter` ordering, already unlocked → credit → fully funded Stones → controlled single-chapter borrowing. For borrowed chapters set `rate=0` only for an armed waiver and otherwise use configured surcharge. `charge=ceil(base×(100+rate)/100)`. Check `postBalance>=−debt_max_total` and `borrowedToday + max(0,charge−max(0,balance)) <= debt_daily_limit`. Sum only actual debt unlock metadata. Example at defaults and balance 5, cost 18 rounds to 22, newly borrowed 17 or 13 with waiver. Consume only on successful debt with a real saving. No waiver on credit, duplicate or declined requests. A relapse debit can exceed −240. Preserve debt display, earning, credit-first redemption and the existing daily warmup. Block further borrowing until both limits permit. After reconciliation process `ice_breaker_bonus`, then `debt_warmup_ticket` using the original pre-sync `v_pre_stone_balance < 0`. Only then re-read `account_state.stone_balance` under lock. For `arm_emergency_relief` require `stone_balance < 0` and a run from `internal.wave3_focus_proof p JOIN public.seclusion_blocks sb ON sb.block_key = p.block_key AND sb.is_active` with `p.start_at >= armed_at AND p.heavy_contiguous_seconds >= 3600`, scoped to `sb.effective_date = v_today` in `rpc_apply_toggl_sync` (and `p.block_key = v_late_block_key` in late `rpc_resolve_quarantine`) so historical frozen solvent blocks can never trigger relief on a later day (§4.3). Consume once and post `min(amount, -stone_balance)` via `focus_adjustment` in the same transaction. If debt has cleared, retain the voucher and post nothing. No cash-out or relief on the purchase call. Treat this earned relief and waiver as protected Gate benefits under existing cooling-off once initialized.

**World, Sect and discipline.**

- Discount one qualifying cost only on a successful action. Keep all SQL prerequisites and level gates. A failed action or stale expected rank consumes nothing. Pin bottleneck P at purchase, reduce required Heart by the configured points down to zero, add the bonus once on actual advancement, and run the existing multi-rank foundation loop. The legacy pill stays +200/−10. Remove `+200` literals from `SkyHero.tsx:51` and `BreakthroughModal.tsx:83,303,384`. Never include an unused bonus in the raw 7-day foundation score.
- Default Dew increases displayed and effective hosted beings to `round(originalBeings×1.15)` for both domains today. Feed the increased log only to living Qi and Essence terms, use original beings for Stones. Keep `internal.compute_inner_world_passives` STABLE with its four original arguments. Internally call the single STABLE `internal.shop_density_bp()` helper. Require `PERFORM set_config('app.wave3_at', v_at::text, true);` in every 0008 caller listed in §2.4 step 1. Read `COALESCE(NULLIF(current_setting('app.wave3_at', true), '')::timestamptz, now())`, derive the local day with `wave3_clock` and return the strongest active `boost_density_today` bp or zero. Apply `round(originalBeings × (10000 + bp) / 10000)` per domain for active Dew. Mirror the aggregate in `computeInnerWorldDomains`. Keep all callers and the return tuple unchanged. Never persist fabricated landmark levels. Preserve +8% Qi, +5% Stones, +30% Essence, −15% tribulation, +10% Contribution, +5 points to Heart bonus cap with absolute max 25%. No parallel TypeScript payout.
- `internal.sect_claim_plan` reconstructs keys `daily:YYYY-MM-DD:id` and `weekly:YYYY-Www:id` using server dates. Match `sect.ts:133–274`. Use active blocks only, PB across all active history. `daily_deep_block` requires one 60m block, 90m when PB≥5400s. `daily_heavy_project` needs 45m of blocks with any configured heavy constituent or total minutes if no heavy project configured. `daily_dao_harmony` needs 30m and effective Heart≥70. Scroll adds `daily_bounty_sprint` at 45m, giving 30 Qi, 0 S, 40 E, 35 C once. `weekly_triple_deep` requires three ≥60m blocks, ≥90m if PB≥7200s. `weekly_hours_pillar` requires 36,000 active seconds less the valid accelerator minutes ×60, no fabricated focus time. Compare raw seconds before display rounding. Recheck even if TS snapshot previously showed ready.
- Standard daily/weekly defaults from `defaults.ts:28–39` are (25,0,30,35)/(120,10,120,150) in Qi/S/E/C order. Double only base C before the capped passive. Preserve ISO-week bonus grace once, bank max and `internal.ensure_weekly_grace_refill`. Rest, today leave, grace, ward and yesterday-only deferral stay consistent across `tribulation-service.ts`, `evaluateTribulationDay` and SQL. Compute shortfall from minutes under lock, apply ward factor once to the raw ratio, round, then SQL relief once and clamp against nonnegative available Stones and above-floor Qi. Never worsen prior debt with tribulation. Do not halve an already halved request. Consume ward only on a covered penalty. Maintain `tribulation_baseline_date`, successful Toggl sync beyond midnight, no spanning timer and zero pending quarantine for that date.
- Qadaa elixir applies to the next verified positive newly credited `QADAA_DONE` updated during its interval. Preserve 0.85 factor, mutable and extended windows and pinned settings. Current `planMohasbaReconciliation` emits deltas without that identity. Add validated `was_qadaa, completed_at` to `MohasbaSyncOp` and the connector mapping. In `rpc_apply_mohasba_sync` keep base `mohasba_sync_state.net_qi` unchanged by the item. Record the unique `external_key` and current bonus in the consumed effect spec's separate application record (see below). Target `min(cap,round(baseNetQi×bp/10000))` while the same credit qualifies, zero on reversal. Post only differences as `source='mohasba',kind='focus_adjustment'`. Re-credit reuses that assignment. Include classification-only changes in the planner even when base deltas are zero. Never affect Stones, worship-only rules or raw score.

Add the Qadaa assignment in 0007 under the same ACL loop. Preserve account-wide weekly reservations on orders across edits, resets and archival.

```sql
CREATE TABLE internal.shop_qadaa (
  external_key text PRIMARY KEY REFERENCES public.mohasba_sync_state(external_key),
  effect_id uuid NOT NULL UNIQUE REFERENCES internal.shop_effects,
  extra_qi int NOT NULL CHECK(extra_qi>=0)
);
```

**Date-scoped effects.** For day-bound items derive end from next local midnight in the account zone, never by adding 24 hours. For the weekly accelerator use next ISO Monday local midnight. For timed elixirs and covenants use elapsed UTC hours. A timer expires exclusively by its end instant. Its cap comes from the spec and active block sums, independent of session charges. Indefinite single-use rights have a null end and are consumed by decrementing `remaining` with `WHERE id=chosen_id AND remaining>0` and checking the affected row. Granting an aura inserts the unique ownership row. Equipping clears only the currently equipped aura and sets only an owned target, with rollback if absent. Check the title entitlement in `rpc_set_dao_title` even when the inherited public JSON projection is stale.

### 3.5 Session math and extension parity

1. Replace `extendedGraceDates?: ReadonlySet<string>` in `stitchAndScoreSeclusion` with `graceByDate?: ReadonlyMap<string,number>`. For each gap use the maximum of `base_micro_break_grace_minutes` and `grace_by_date` for exactly the previous stop and next start dates in the account zone. A cross-midnight gap can use yesterday's purchase. A gap wholly today cannot. Use base for a date without an entitlement. Preserve context rule, lookback, overlap, frozen subtraction and weighted project cap. Keep base settings validator at 0–15 minutes. Purchased 20m is a separate bounded override. Update `src/server/connectors/toggl.ts:509–519`, `src/server/services/quarantine-service.ts:328–338`, bootstrap, HUD config and extension. Load the full reconciliation date range plus adjacent dates server-side. For `GET /api/hud/config` include yesterday, today and tomorrow keyed by local ISO date. Refresh on local day or effects revision change. If effects revision changes between candidate generation and locked execution, reject stale candidates and rebuild from fetched cache without an extra Toggl call. Include the revision in each candidate, and check empty sets by comparing a snapshot recorded on the acquired sync lock before fetch.
2. Keep the existing server curve and tiered integrals (516 Qi-weighted and 321 Stone-weighted minutes at 4h). `normal=round(base_qi×(1+(pinnedDaoPct+pinnedIwQiPct)/100))`. `base_qi=1.5×weightedProject×QiIntegral`. `stones=round(round(stoneWeight×StoneIntegral)×(1+iwStonePct/100))`. Stone project weight is capped per segment before averaging. Fix the one-round live previews to match the two-stage Stone rounding. Session extra `min(pinnedCap,round(normal×(mult_milli−1000)/1000))`. Timed extra `min(remainingCap,round(normal×bp/10000))`. No extra on extra.
3. In `internal.reconcile_toggl_blocks` use original active mutable snapshots and sort candidates by `start_at,block_key`. Choose **one** predecessor by same key or intersecting constituent IDs, `active_seconds DESC,start_at ASC,block_key ASC`. Inherit its Dao and passive snapshots and eligible session multiplier, cap and charge data. Recompute timed attribution separately. Snapshot first and clear old mutable assignments with a scoped predicate before reassigning unique slots. Never clear frozen pins. Preserve `v_claimed_elixir_keys`. A split transfers one slot to at most one qualifying child. A merge retains one predecessor, refund each displaced slot to its original instance exactly once. Shrink below 900s or disappearance refunds, even after charge count hit zero. Derive session remaining from original minus distinct assigned active slots, including frozen. Repeated reconciliation must be a no-op. Unused expired effects cannot attach to a later session.
4. Allocate fresh charges FIFO `starts_at,id,slot` to completed eligible blocks ≥900s whose starts are on/after purchase and within any window. Preserve legacy `end_at >= armed_at` semantics for legacy inventory. Dawn checks local start. A timed boost covers starts in `[starts_at,ends_at)`, for ≥900s, with a single aggregate cap across all blocks. Retain historical windows for eligible starts even after expiry. Exclude old mutable rows being rebuilt, reserve all other active extras (including frozen), then allocate mutable blocks in start/key order. Deduct each new `timed_extra` from the working remainder once. After persistence recompute `cap - COALESCE(SUM(timed_extra), 0)` by effect over active blocks. Shrink, deletion and reopening change this sum automatically. Neither exhaustion nor a refund changes H1 expiry. Apply `normal + sessionExtra + timedExtra` with both extras independently based on normal, including eligible legacy sessions. Late frozen quarantine follows the existing independent late path with no retroactive boost. Use actual stops, never open timers. Write target-minus-previous adjustments, including vanished blocks, once.
   - The trusted connector and quarantine builder must populate `heavy_runs: [{ start_at, end_at, min_weight }]` in each `p_candidate_blocks` element and in `p_late_block` when present. Validate the array in the builder and SQL against resolved, completed segments (§4.3).
   - In `internal.reconcile_toggl_blocks`, after freezing and before reinserting active candidates, delete `internal.wave3_focus_proof` rows for **all** existing `is_frozen = false` blocks in the sync window. Use `DELETE FROM internal.wave3_focus_proof p USING public.seclusion_blocks sb WHERE p.block_key = sb.block_key AND sb.is_frozen = false AND sb.end_at >= p_freeze_before`. Never restrict cleanup to incoming keys or active rows. Run it even for an empty candidate list. Preserve frozen evidence, deactivate vanished blocks and insert validated runs only for persisted active candidates in the same transaction.
5. Capture `v_pre_stone_balance` before any sync deltas. After canonical blocks, proof and ordinary deltas settle under the same lock, run `internal.inner_demon_redeem(v_at)` against event time. Evaluate `ice_breaker_bonus` first and `debt_warmup_ticket` second, once per eligible day, using pre-sync `v_pre_stone_balance < 0` for warmup. Then re-read `account_state.stone_balance`. Only if `stone_balance < 0` and §4.3's active proof qualifies may `arm_emergency_relief` consume the charge and credit `min(amount, -stone_balance)`. Otherwise keep the charge. Relief can at most reach zero.
   - In `rpc_resolve_quarantine` with `p_is_late = true`, persist the approved or capped active frozen block and its `p_late_block.heavy_runs` in `internal.wave3_focus_proof`, then invoke `internal.inner_demon_redeem(v_at)` in the same transaction using the run's event-time window. A dismissal supplies no proof. Preserve the independent late path and no retroactive boosts. Any relief evaluation follows the same proof, ordering and balance rules.
   - Detect stale grace via `public.sync_locks.effects_revision bigint` populated at acquire for `sync:toggl`, before candidate computation and never on renewal. Both mutable callers validate `effects_revision` against `public.account_state.effects_revision` **before** any sync writes (checking both `sync_locks.effects_revision` and every non-empty candidate's embedded `effects_revision`). On mismatch, advance `UPDATE public.sync_locks SET effects_revision = v_current_rev WHERE lock_key = 'sync:toggl' AND owner_id = p_lock_owner_id` and return `409 STALE_EFFECTS_REVISION` carrying the fresh `effects_revision` and `grace_by_date` so the caller rebuilds from cached entries and succeeds on bounded retry without deadlocking against the acquisition snapshot. The modified acquisition RPC below is part of the complete Batch 1A `pg_proc` manifest (§2.4). Preserve its exact signature and `service_role` grant in 0009.

```sql
ALTER TABLE public.sync_locks ADD COLUMN effects_revision bigint;
public.rpc_acquire_sync_lock(p_lock_key text,p_owner_id text,p_ttl_seconds integer DEFAULT 300) RETURNS boolean
```

6. Update `computeLiveSeclusionProgress`, `LiveSeclusionCard.tsx:50–59`, `GET /api/hud/config` and `extensions/toggl-seclusion-hud/{shared/seclusion-math.js,content/toggl-hud.js,background/service-worker.js,popup/popup.js}` with active eligible window, milli multiplier, charges, cap, derived remaining timed Qi and both additive extras, server clock, `base_micro_break_grace_minutes` and `grace_by_date` for yesterday, today and tomorrow. Use step 1 for each break. Include `match_by: 'start_at' | 'end_at'` in `session_offer`. For legacy `meridian_elixir` test `end_at >= armed_at` using the block end. For `meridian_elixir_v2`, dual and `dawn_awakening` require the block start in `[starts_at, ends_at)` with no upper bound for null end and the local dawn restriction where applicable. Resolve dawn bounds on the server. Keep the old scalar only as a compatibility projection for older HUDs. Updated clients always use the base and map. Feed only effective aggregate percentages, no cause or private hints. Respect same-timer debounce, overlap/reload suppression, inline host UI, local project matching and zero Toggl API calls. Render an estimate while project composition or pending sync is uncertain. Share golden JSON fixtures across TS, SQL and JS.

**ADR-004 sync gate.** In `src/server/services/sync-orchestrator.ts:57–195` keep the full `sync_runs` insert and connector call inside the `try ... finally` that releases `sync:<source>`. The 120s repetition window emits nonblocking `cooldownWarning` only for executed sources. Preserve 12 requests/hour hard and 8/hour cron soft limits in `defaults.ts`. Nonempty invalid sync input is 400. Test lock loss during the extra revision check and connector exceptions. Never spend a second API call to retry a purely local settlement.

### 3.6 Pacing gate

**Weekly Qi reservations.** Under the ledger lock aggregate `SUM(reserved_bp)` and `SUM(reserved_qi)` from `internal.shop_orders` for the current ISO `week_start` across all items, including custom combinations and pack add-ons. Coalesce empty sums to zero. Include the entire proposed order before charging. Reserve the maximum promise even if it is never consumed.

- For a percentage effect use `reserved_bp = bp × charges` directly and `reserved_qi = P(bp,floor) × charges`. Here `bp` is the gap percentage or `cap_bp` for a session, timer or Qadaa, independent of the extra rate on normal Qi. Use one charge for a timed aggregate, immediate dose, bottleneck or Qadaa. Floors and rounding affect only Qi. For fixed Qi alone use `reserved_qi = amount` and `reserved_bp = ceil(10000 × reserved_qi / G)`. Sum per effect. Other effects reserve zero.
- Require combined weekly totals ≤2,500 bp and ≤`round(1250 × realm_pacing_scale)` Qi. Preserve the sole-dose exception for one 2,500 bp percentage dose when its resolved value exceeds that scaled ceiling, at most `P(2500,60)` with no other Qi reservation that week. Show the exception before confirmation. Reject excess before spend. At rank 39 disable new Qi offers. Expiry and reconciliation never refund purchase budget. Existing obligations survive rollover. _(Superseded 2026-12-30 by `supabase/migrations/0013_remove_weekly_shop_qi_cap.sql`: shared `WEEKLY_QI_LIMIT` enforcement removed per user decision; per-item limits and rank-39 guard remain active.)_
- Rank 1 at scale 0.5 gives G=150 and ceiling 625 Qi. In separate fresh weeks `weekly_surge` reserves 2,500 bp / 60 Qi, `pure_condensation` 1,500 / 40 and `dual_seclusion` 1,000 / 40 (two × 500 / 20). Pure plus Dual fits exactly at 2,500 / 80. A fixed 40 Qi reserves 2,667 bp and fails before insertion.

Limit other shared benefits to one additional daily mission/day, one weekly accelerator/week, one active incense/day, one relief/week and one level discount per successful action. Keep the default store viable at 100–180 Stones/day without increasing ordinary Stone grants.

Model conservative, reference, intensive, debt, and multi-habit users for 120 days with deterministic daily block and mission inputs. Compare the same baseline trace with no items, typical spending, optimal legal spending, all default milestones, two crises/week and repeated relapse. Include starts at ranks 1/8/20/35 and custom scales 0.5/1/3. Report days to 23/33/39, floor hits, bonus share, debt days, unused charges, gate costs and passive compounding. A 1,000 Qi/day reference yields 120 days without bonuses. An extra 80/day yields about 112 days. Target reference 108–132 days, default net added Qi ≤10% over that trace and no infinite positive exchange cycle. A miss blocks economy sign-off. Adjust proposed costs/limits/default reward amounts and rerun, preserving required percentages and 60-day shape. Treat unlimited simultaneous habits and edits as explicit user-controlled pacing risks. Show combined projection inside the Vault, never disclose the cause publicly.

## 4. Inner Demon Seals

### 4.1 Rule schema and default reward vectors

Use `src/domain/vault/{rules,curve,calendar,penalty}.ts` (new). Do not store these fields under general `SettingsConfig`. A preset is an editable starting point. Select severity once, display resulting numbers, then save concrete amounts. Never multiply edited numbers by severity again. Only the preset action regenerates numbers. Require a diff before overwriting local edits.

```ts
const Reward = z.strictObject({
  qi:int(0,5000).default(0), stones:int(0,500).default(0),
  essence:int(0,1000).default(0), contribution:int(0,500).default(0)
})
const Milestone = z.strictObject({
  day:int(1,36500), tier:z.enum(['minor','major']), reward:Reward
})
const Money = z.strictObject({
  currency:z.string().regex(/^[A-Z]{3}$/).default('EGP'),
  minorUnitsPerDay:int(0,10000000).default(0),
  minutesPerDay:int(0,1440).default(0)
})
const Rules = z.strictObject({
  severity:z.enum(['light','medium','heavy']).default('heavy'),
  daily:Reward.default({qi:2,stones:1,essence:1,contribution:0}),
  growth_rate:z.number().min(1).max(1.2).multipleOf(0.0001).default(1.04),
  cap_mult:z.number().min(1).max(20).multipleOf(0.01).default(10),
  record_bp:int(0,10000).default(2500),
  milestones:z.array(Milestone).max(64).default(defaultMilestones),
  loss_qi:int(1,50000).default(900), loss_stones:int(1,5000).default(250),
  wound_points:int(8,25).default(25), wound_hours:int(1,168).default(48),
  quest_minutes:int(30,240).default(60), quest_hours:int(1,48).default(24),
  near_default:int(1,100).default(25), near_wound:z.boolean().default(false),
  timer_minutes:int(3,30).default(10), crisis_limit:int(1,14).default(2),
  crisis:Reward.default({qi:100,stones:35,essence:0,contribution:0}),
  crisis_heart:int(0,20).default(3), savings:Money.nullable().default(null)
})
const HabitDraft = z.strictObject({
  title:z.string().trim().min(1).max(100),
  reasons:z.array(z.string().trim().min(1).max(200)).max(20).default([]),
  rules:Rules.default(() => Rules.parse({}))
})
type HabitRules = z.infer<typeof Rules>
type RewardVector = z.infer<typeof Reward>
type MilestoneRule = z.infer<typeof Milestone>
type Bucket = {id:string; habitId:string; runId:string; day:number; dueAt:string;
  kind:'daily'|'minor'|'major'; payout:RewardVector; record:boolean; ruleRev:number}
```

Define `defaultMilestones` as the ten rows below mapped to Milestone objects **before** constructing Rules. Validate unique day, at least one nonzero resource per milestone, minor C=0, chronological sorting, quest window ≤ wound duration and one supported ISO currency per savings history. Retain optional zero resource values. No double application of passive bonuses. All award vectors are integers, ordered Qi / Stones / Essence / Contribution.

| Day | Tier | Heavy base | First valid record with 25% |
|---:|---|---|---|
| 3 | صغيرة | 15 / 3 / 5 / 0 | 19 / 4 / 6 / 0 |
| 7 | كبيرة | 60 / 10 / 30 / 20 | 75 / 13 / 38 / 25 |
| 10 | صغيرة | 25 / 5 / 10 / 0 | 31 / 6 / 13 / 0 |
| 14 | صغيرة | 35 / 6 / 15 / 0 | 44 / 8 / 19 / 0 |
| 21 | صغيرة | 45 / 8 / 20 / 0 | 56 / 10 / 25 / 0 |
| 30 | كبيرة | 120 / 25 / 60 / 40 | 150 / 31 / 75 / 50 |
| 45 | صغيرة | 60 / 10 / 25 / 0 | 75 / 13 / 31 / 0 |
| 60 | كبيرة | 220 / 45 / 100 / 75 | 275 / 56 / 125 / 94 |
| 90 | كبيرة | 300 / 60 / 140 / 100 | 375 / 75 / 175 / 125 |
| 180 | كبيرة | 500 / 100 / 240 / 160 | 625 / 125 / 300 / 200 |

- Presets `خفيفة` 0.4, `متوسطة` 0.7 and `شديدة الخطورة` 1.0. Round half up for reward and loss vectors, preserve any nonzero daily base with minimum 1. Wounds 10/18/25 points, penalties 360/630/900 Qi and 100/175/250 Stones. Crisis 40/70/100 Qi, 14/25/35 Stones and 1/2/3 points. Preserve time and growth defaults. Always editable within validated bounds. In locked mode any reward component increase, record rate increase, earlier/additional milestone, higher weekly cap, quicker redemption, easier resistance, lower loss, wound or duration is a delayed change. Raising difficulty or reducing reward is instant. Reasons, notes and savings are immediate.
- `d=floor((serverNow−streak_started_at)/86400s)` completed days. No day zero reward. `due(d)=start+d×86400s` in UTC. `mult(d)=min(cap_mult,growth_rate^(d−1))`. Use numeric power clamped before large exponents. For rate 1 use 1, for cap 1 use 1, otherwise first capped day `1+ceil(log(cap)/log(rate))`, verify adjacent powers to avoid floating-point boundary mistakes. Calculate each component as `round(base×mult)`, milestone separately as `round(base×(1+record_bp/10000))` on its first valid occurrence. Never round the multiplier for settlement.
- Defaults give Day 1 ×1, 7 ×1.265319, 30 ×3.118651, 45 ×5.616515, 59 ×9.725987, 60 ×10 from raw 10.115026 and ≥61 ×10. Heavy daily vectors at 1/30/59/60 are 2/1/1/0, 6/3/3/0, 19/10/10/0 and 20/10/10/0. The 60th day can therefore pay 295/66/135/94 including its first major. Cap the exponent calculation after the first capped day, not the streak length. The interactive Vault curve draws linear day ticks, reward and multiplier switches, keyboard/touch crosshair, capped plateau, record markers and current vs draft, with a numeric table alternative.

**Worked exposure check.** The first seven heavy dailies sum to 15 Qi and 7 Stones. Add first-record days 3 and 7 for 109 Qi and 24 Stones before crisis awards. Even with both default resistance grants this is 309 Qi and 94 Stones against the 900/250 configured loss. The Qi floor can limit the actual deduction. On repeat recovery runs no first bonus applies. Over 120 uninterrupted days, heavy dailies total 1,676 Qi and 837 Stones. The nine reached first milestones add 1,100 Qi and 216 Stones. Count an additional 100/35 for each credited resistance, subject to the two-weekly cap. Use these as simulation assertions, excluding any corrections or custom edits.

### 4.2 Accrual, claims and backdating

1. Anchor a new habit at server creation time, zone from validated account settings. Keep the zone stable for history. Page rendering interpolates from a server-clock snapshot using monotonic elapsed time. Resync after wake. A 1s local tick displays `أيام : ساعات : دقائق : ثواني` in an isolated numeric run. No per-second fetch and no live-region announcements each second.
2. Reconcile missing buckets at snapshot, rule edit, claim, archive or relapse. Generate completed day ordinals set-wise, selecting the rule revision effective at each due instant. Materialize only through the run end, skip existing keys and resolve first record in chronological order. Never retroactively apply an edit, including one made after a missed claim. Changing the day creates a new milestone for future boundaries only. Cap query page size, use indexed latest day plus next boundary for ordinary visits and chunk long gaps in bounded SQL batches within the transaction. No arbitrary cap on earned days.
3. Bootstrap finds pending eligibility via indexed unclaimed rows or a newly due unmaterialized positive bucket. Consider old runs and custom zero daily rewards. For zero daily vectors check the next scheduled positive milestone under the effective revision. Use the oldest actual valid due time. `sealPendingHint` is true on any pending amount. `sealWhisperDue` requires enabled whisper and age strictly >24h. No count or per-habit timestamp leaves SQL. Neither toast nor notification announces a reward.
4. `أشهد بالصمود — استلام` submits a selected habit or all with `through` pinned to the displayed server time. Re-accrue through the lesser of that instant and server now. Select eligible unvoided, unclaimed buckets in stable habit/run/day order. Apply outstanding private carry FIFO by posting time and event ID per resource. Stamp `claimed_at` on every selected bucket. Insert one `inner_demon_bucket_settlements` row per claimed bucket and one `inner_demon_offset_apps` row per applied bucket/debt pair. Reduce those exact offsets and assert gross conservation. If any minted component is positive, insert one aggregate `ثبات ختم داخلي` ledger row and link only buckets with positive mint. A fully offset bucket keeps `ledger_id IS NULL`. If the aggregate is zero, write no public `ledger_entries` row. Keep the private settlements, applications and claim timestamps. Store only the HTTP result `{paid, bucketCount, appliedOffsets}` in the receipt. Commit all together. Empty claim returns zero without a ledger row. Another tab and double tap see either the original receipt or an empty selection. Crisis is a separate explicit honesty confirmation.
5. Backdating accepts explicit UTC offset and a valid local timestamp. Default the picker to calibrated now. Reject nonexistent DST instants, require explicit offset for duplicates, reject future, earlier than tracking, at/before previous relapse or outside current active run. Use `[start,t)` for run membership. A completed day at exactly `t` is earned because the preceding full interval has ended. A due instant **after** `t` is invalid. Enforce this on both materialized and virtual rows.
6. Preview and apply use the same SQL calculation and a digest of habit revision, chosen instant, applied rule, rank/floor, account balances, old affected buckets, settlement and application amounts and markers, outstanding correction carry, active modifiers and outcome. Display all numbers including possible negative Stones and the separate cost of reversing invalid claims. Confirm rechecks under lock. On any change return 409 `PREVIEW_CHANGED` and the replacement preview with zero writes. The preview is private. Successful apply increments habit revision and returns a new projection.
7. On full relapse accrue through `t` and insert the correcting event on the ending streak at `t` in the locked transaction. Void only its `due_at > t AND voided_at IS NULL` buckets with `UPDATE ... RETURNING id, claimed_at`. Release invalid first records. Pending buckets need no financial correction. For the returned claimed IDs set `inner_demon_bucket_settlements.reversed_by_event_id` to the new event only `WHERE bucket_id = ANY(invalid_ids) AND reversed_by_event_id IS NULL RETURNING ...`. Sum minted columns from those returned settlements once, independently of any one-to-many join. Link the correcting event to the new ledger ID before commit. Debit minted Stones, `min(mintedQi, available − lossQi)` and `min(mintedEssence, world_essence)` alongside the configured penalty on the same new masked posting. For any new carry create one `inner_demon_offsets` row keyed by that event. Initialize immutable `initial_qi`, `initial_essence`, `initial_contribution` and their corresponding remaining balances to the unrecovered Qi remainder, unrecovered Essence remainder (`mintedEssence − debitedEssence`) and reversed minted Contribution (Contribution stays carry-only because cumulative C never decrements). Include fully offset claimed buckets by `claimed_at` even without a ledger link so their applications can reopen. Never edit old ledger rows, reduce rank or cumulative C, or overdraw Essence.
   - For only the newly reversed bucket IDs, set `inner_demon_offset_apps.reopened_by_event_id` to the correcting event `WHERE bucket_id = ANY(reversed_ids) AND reopened_by_event_id IS NULL RETURNING offset_event_id, qi, essence, contribution`. Group returned amounts by original `offset_event_id` and add them back once to matching offsets, including zero balances. Only remaining balances change. Check §2.5 step 4 conservation after application and reopening, leaving `initial_*` untouched. Roll back on missing links or inconsistent markers. Preview uses the same indexed joins without updates and distinguishes penalty, minted reversal, reopened debt and fresh carry. No receipt scans.
8. Close the old run at `t` and open the recovery run at `t`. Remap only `WHERE streak_id = old_id AND occurred_at >= t AND kind IN ('near','resist','offline_resist','salve','redemption')`. The closing relapse alone stays at the old endpoint. Keep all original times, rule, wound, proof, credit and ledger links. Assert no event remains after its streak's `ended_at`, including on import. Cancel any running crisis spanning the reset. Accrue recovery through server now, show time since `t` and re-evaluate eligible completed focus for redemption. Retain valid records, tags, losses, savings and archived runs.
9. Example with start 1 May 12:00 UTC and report 12 May 18:00, relapse backdated to 8 May 12:00. Keep days 1–7 and the day-7 major. Void days 8–11 and day-10 minor. New run already has 4 days and a new day-3 minor with no second first-record bonus. With 9 days already paid, account for the two invalid paid dailies explicitly, then void pending 10–11. A second identical request has no additional effect.

### 4.3 Loss, wounds and redemption

- Event inputs include trigger `سهر / ملل / توتر / وحدة / تصفح عشوائي / ضغط دراسة / أخرى` in DDL enum order, mood `هادئ / مرهق / قلق / حزين / غاضب / أخرى`, optional note, relapse timestamp or near percentage. Use effective policy at occurrence for penalty sizes. Use today's real account, current realm and active scale for the debit. Ledger effective date is posting day. Private calendar uses occurrence day. Exact preview lists configured, scaled and applied amounts.
- `f=1` for complete relapse and `pct/100` for near. `available=max(0,cumulative_qi−T(rank))`, `lossQi=min(available,round(loss_qi×f))`, `lossStones=round(loss_stones×f)`. No ordinary tribulation clamps or passives apply. Stone balance may go negative. A pre-existing Qi deficit is never increased by this loss. Never demote, refund or change rank. Near choices 15/25/50/75 or custom 1–100%, independent wound checkbox. Even 100% near never closes the run, voids buckets or resets the timer.
- Example rank 8, 6,480 Qi, 50 Stones, default heavy. Full loss 180 Qi, 250 Stones → 6,300 and −200, 25-point wound. At 25% near lose 180 Qi, 63 Stones → 6,300 and −13, with optional 6.25 points. Deficit 6,250 Qi at rank 8 loses zero Qi. Preview explicitly explains floor protection.
- A wound is a percentage-point subtraction on the 0–100 score. Each has `[occurredAt,occurredAt+woundHours)`, independent duration and remaining amount. Backdates never silently restart the clock. `W=min(25,Σ activeRemaining)`, `B=min(20,Σ heart_points)` from indexed `inner_demon_events WHERE effective_date=today AND credited AND kind IN ('resist','offline_resist')`. `effective=clamp(raw−todayTribulation+todayIncense+B−W,0,100)`. Effective bonus `round(max(0,effective−floor)/(100−floor)×min(25,configuredMax+domeLevel),2)` with zero for floor≥100. Preserve raw Mohasba score and foundation 7-day scoring. Mirror in `applyDaoHeartModifiers`, `settings-service`, `sect-service`, `inner-world-service` and HUD. Never use stale persisted `dao_heart_bonus_pct` after clock expiry. An already pinned block stays pinned.
- The public `heal_heart_strain` effect calls `internal.inner_demon_heal(p_points,p_at,p_ledger_id)` with the purchase ledger ID. Under lock verify the order and record one private `salve` event per affected wound on its habit's current streak, sharing the ledger ID. Apply each order/wound pair only once. For healing after archival, keep the event on the habit with its wound FK and a null streak. Allow this only for salve or redemption after the last run ended, checked on write and import. A partial salve subtracts its points from each active wound down to zero. Default 25 clears all, no effect on raw score or ordinary tribulation. Keep shop labels generic. A full relapse opens a quest for `[t,t+24h]` by default. A near wound expires or heals via salve, no new quest. An expired or already healed row never reactivates.
- `internal.inner_demon_redeem` runs after canonical proof persistence in `rpc_apply_toggl_sync`, both mutable and late `rpc_resolve_quarantine` paths, and on a backdated full log. Qualify **one contiguous completed** heavy interval, start ≥ relapse, stop ≤ quest deadline, duration ≥3,600 actual seconds by default. Require active Toggl block, no pending quarantine, all contributing project weights ≥ the stored threshold (default 2.0), and no positive gaps. Reject mixing light segments, summing separate efforts, warmup, running or manual time. Derive from resolved segments and trusted project data, fail closed on missing evidence. Freeze a neutral `heavy_contiguous_seconds` proof for blocks whose raw cache can age out. If a block contains multiple runs use the longest qualifying uninterrupted heavy run within the quest window, never count grace as work. Use the event-time window even if sync arrives late. One run can heal all full wounds whose bounds it satisfies. Mark healed and record private proof and a `redemption` event linked to the wound once. Use the streak at the healing event instant, following the archive rule above. No extra Qi, Stones or restored streak. A later Toggl correction affects its own ledger deltas, never reapplies a healed wound.

**Shared proof in 0008 and v2 backup.** Require `heavy_runs: [{ start_at, end_at, min_weight }]` on each `p_candidate_blocks` element and the non-null `p_late_block`. Verify offset-aware endpoints within the block, ordered disjoint runs, positive duration and finite positive minimum weight against the trusted, overlap-resolved segment stream, project IDs, weights and stops. Split at gaps and ineligible segments. Reject malformed or unverified runs. Derive duration from endpoints. Replace all mutable window proof before inserting active candidates (§3.5), preserving frozen proof. Late approval stores the validated frozen runs before testing the quest window, even after its deadline.

Both `internal.inner_demon_redeem` and `arm_emergency_relief` must read `FROM internal.wave3_focus_proof p JOIN public.seclusion_blocks sb ON sb.block_key = p.block_key AND sb.is_active`. Never use stitched `has_heavy_project` or total block duration as proof. For redemption test `p.start_at >= w.starts_at AND p.end_at <= w.quest_until AND p.min_weight >= w.heavy_min AND p.heavy_contiguous_seconds >= w.quest_seconds` against each eligible wound `w`. For relief require a qualifying heavy run with `p.start_at >= armed_at AND p.heavy_contiguous_seconds >= 3600`, scoped to `sb.effective_date = v_today` in `rpc_apply_toggl_sync` (or `p.block_key = v_late_block_key` in late `rpc_resolve_quarantine`), using the effect's `starts_at` as `armed_at`. Apply §3.5 step 5 before consuming it.

```sql
CREATE TABLE internal.wave3_focus_proof (
  block_key text NOT NULL REFERENCES public.seclusion_blocks,
  start_at timestamptz NOT NULL, end_at timestamptz NOT NULL,
  min_weight numeric NOT NULL CHECK(min_weight>0),
  heavy_contiguous_seconds int GENERATED ALWAYS AS
    (floor(extract(epoch FROM (end_at-start_at)))::int) STORED,
  PRIMARY KEY(block_key,start_at), CHECK(end_at>start_at)
);
CREATE INDEX proof_window ON internal.wave3_focus_proof(start_at,end_at);
```

### 4.4 Crisis and statistics

1. `حالة ضعف حرجة — صدّ الهجمة` starts one running row per habit. Freeze the configured duration (default 10, range 3–30 minutes). Return server time and due time. Show reasons, a calm optional breathing cue and an exit without penalty. Closing the overlay never deletes the timer. On return calculate remaining from server time. Client time manipulation cannot finish it. While a server-confirmed running crisis is actively visible on screen, the crisis view sends one bounded lease heartbeat `touch` every ≤30 seconds until `due_at + 2 minutes` so a 10-minute calm breathing session with zero user clicks stays open to completion (keeping the 1h absolute cap, 3-minute TTL CHECK, and immediate panic-hide / `pagehide` / `visibilitychange: hidden` locks unchanged; covered by a dedicated regression test).
2. On due, enable explicit completion. Atomically transition the running row to completed and insert one event. For either completion path set `credited=true` only for an eligible award with a positive resource or Heart component. Post a masked ledger row only for a nonzero vector. A Heart-only grant (`0/0/0/0` and `crisis_heart>0`) has `ledger_id IS NULL`, positive `heart_points` and consumes one slot. Supportive and wholly zero outcomes remain `credited=false`, zero points, null ledger. `تثبيت هجمة عدّت بالفعل` is an explicit retrospective confirmation after reconnect, no local sensitive draft storage. Require an actual occurrence within the current habit run, ≤now and within seven elapsed days. Deduplicate by event intent, reject overlapping live crisis intervals or another credited report within the configured duration. Under lock count `credited` online/offline rows together per habit against both occurrence and posting ISO weeks in the stored habit zone, using indexed time ranges for `occurred_at` and `logged_at`. Enforce `crisis_limit` on both independently of ledger presence. Use the stricter of pinned and currently active caps. Default two per habit/week. Beyond cap, allow a supportive uncredited event and show next availability, never grant duplicate Heart. Cancellation ends a running timer, no penalty or reward. Never auto-award solely for leaving a tab open.
3. Calendar is a seven-column monthly grid with accessible labels, shapes and text fallback. Compute date boundaries in habit zone. Mark days outside tracking blank and future days unavailable. Priority relapse > near > resisted > clean. Keep all same-day events in the drill-down. Today is provisional. Support previous/next month, private pagination and per-trigger aggregates.
4. Measure exact live duration from start, maximum over completed and current runs, average over completed relapse-ended runs (empty = dash), and show the live sample separately. A point relapse has no measurable duration. To avoid misleading 100% statistics define clean time as **time on relapse-free local dates** within tracked bounds. Sum each eligible day's intersection with tracking, including partial days and 23/25h DST. Lifetime clean rate = 100 × clean seconds / tracked seconds, dash at zero. Label this convention in Arabic. Near and resisted days remain clean. Compute optional savings per clean date as configured minor units and minutes × tracked fraction of actual date under the corresponding schedule. Round aggregate once, show currency and switch off without erasing the streak.
5. Avoid abstinence violation effect (AVE) framing. Show preserved record, time clean this month and the next recovery step beside the loss. Use neutral copy such as `سُجّلت اللحظة وبقي تقدّمك السابق محفوظًا`. No humiliation, public streak, loss fanfare or artificial countdown pressure. Show exact consequences before confirmation and keep crisis help usable at the reward limit.

## 5. HTTP, security and privacy

### 5.1 Shared contracts

All paths in this section map to `src/app/api/<suffix>/route.ts` with App Router dynamic segments in brackets. New paths are labeled. Split `src/server/db/rpc.ts` into a shared typed caller and `src/server/db/{shop-rpc,vault-rpc,focus-rpc}.ts`, retaining `dbRpc` as compatibility facade. Extend `src/domain/types.ts` ledger union, `src/client/types/bootstrap.ts`, and strict request validation beside domain schemas. Add `src/server/services/{shop-catalog-service,shop-settlement-service,wave3-state-service,vault-access-service,vault-query-service,vault-command-service,vault-backup-service}.ts`. Each service owns one boundary under 400 lines.

- New routes always use `requireOwnerSession(req)`, mutations also `requireOwnerMutation(req)`. Validate cookie and same-origin CSRF before work, including lease open/close. Use `jsonNoStore`, `Cache-Control: private, no-store`, same-origin fetch credentials, no wildcard CORS and no prefetch. Reject cross-origin private reads. Fail closed when `AUTH_REQUIRED=false` yields `open-access-mode` for Vault and sensitive exports. Existing machine-only endpoints retain `requireGateSecret` plus session epoch or `requireCronSecret`. Never duplicate their authentication on a new bypass route.
- Strict `z.strictObject` for JSON, params and query. Reject unknown fields, duplicate query keys, malformed JSON, wrong content type, invalid timestamps and control characters. Limit ordinary bodies to 32 KiB, settings 512 KiB, paired backup 32 MiB with streaming byte limit. Reject arbitrary money, member identity, computed rank, streak, caps or bonus in action payloads. Validate outputs against explicit DTO schemas before serialization. Cap ledger/history pages at 50.
- `K` below means `requireIdempotencyKey` (existing 8–128, issue UUIDv4 for new intents). Hash normalized validated body + path parameters, stable sorted keys, preserving array order. Retain the same key on transport uncertainty. On successful replay return identical status/body. Reject changed content with 422. Existing claim key, chapter uniqueness, rank guard and ledger IDs remain secondary defenses. Use memory-only keys in Vault. After lock, re-read committed state before offering retry.
- Share one bounded in-memory token-bucket rate limiter across handlers in the single-container Next.js process. Key separately by endpoint group and trusted client IP hash, then by group and authenticated session hash. Require both budgets. Use monotonic elapsed refill, capacity equal to the per-minute rate, atomic consumption, idle eviction and a hard entry cap. Apply Caddy body, connection and request limits at ingress and trust only proxy-supplied addresses. Never perform PostgreSQL calls, writes or prunes for admission, including GETs. Per-minute defaults follow. Reads 120, shop/claims 40, settings and composer 15, Vault open 5, Vault reads 60, Vault writes 30, backup 2. Panic close remains available. Return 429 and Retry-After. Keep separate Toggl 12/hour hard budget. Error envelope `{error:Code,retryAfterSeconds?:number}`, 400 invalid, 401 expired, 403 CSRF/lease/locked, 404 missing, 402 insufficient, 409 business conflict, 413 too large, 422 key mismatch, 429 limit, 503 unavailable. Only a valid lease may see a replacement private preview. Never forward DB exceptions, Zod input or traces. Keep routine comparator and rate operations constant in public response shape.

```ts
type Clock = { serverNow:string; todayIso:string }
type Receipt = { orderId:string; ledgerId:string; itemId:string; delta:Delta;
  stoneBalance:number; creditBalance:number; worldEssence:number;
  sectContribution:number; availableContribution:number; cumulativeQi:number }
type Hints = { sealPendingHint:boolean; sealWhisperDue:boolean;
  heartStrainPoints:number }
type ShopSnapshot = Clock & { revision:number; items:ItemQuote[]; locked:boolean;
  pending:{target:string;dueAt:string}[]; auras:string[]; equipped:string|null }
type Edit = {op:'create'; value:ShopVersion}
  | {op:'edit';itemId:string;expectedRev:number;value:ShopVersion; gateChange?:{expectedSettingsVersion:number;cost:number}}
  | {op:'reset'|'archive'|'cancel';itemId:string;expectedRev:number}
  | {op:'lock';enabled:boolean;expectedRev:number}
type EditResult = {rev:number;target:string;state:'applied'|'pending'|'mixed';dueAt:string|null}
type HabitCard = {id:string;revision:number;title:string;reasons:string[];zone:string;
  rules:HabitRules;streakStartedAt:string;pending:RewardVector;oldestDueAt:string|null;
  bestSeconds:number;averageSeconds:number|null;cleanSeconds:number;cleanRate:number|null;
  savedMinor:number|null;savedMinutes:number|null;crisis:Crisis|null}
type Crisis = {id:string;startedAt:string;dueAt:string;state:'running'|'completed'|'cancelled'}
type VaultSnapshot = Clock & {habits:HabitCard[];covenant:boolean;whisper:boolean;
  revision:number;pending:{target:string;dueAt:string}[];wound:number}
type Penalty = {habitId:string;expectedRev:number;occurredAt:string;offsetMinutes:number;
  trigger:'late'|'bored'|'stress'|'alone'|'scroll'|'study'|'other';
  mood:'calm'|'tired'|'anxious'|'sad'|'angry'|'other';note?:string}
  & ({kind:'relapse'}|{kind:'near';percent:number;wound:boolean})
type Preview = {digest:string;loss:Delta;reversal:Delta;carry:RewardVector;
  voided:RewardVector;afterQi:number;afterStones:number;wound:number;
  expiresAt:string|null;questUntil:string|null;newStart:string}
```

**Contract implementation.** Use strict schema factories for the tagged Edit and private op unions. Require all mandatory economic arguments rather than defaulting missing prices or loss authorizations. Wrap versioned settings fields with `.default(...)` including nested defaults and the containing object just as in `validation.ts:181–265`. The proposed three always-present neutral hints are response fields, never editable settings. Reuse the account schema's validated timezone. Enforce a schema-specific response whitelist at every endpoint. Catalog cards consume the resolved quote price. A pack edit sends a null version price and any price proposal in `gateChange`. Apply §3.4 before mutation. A mixed result can include at most one pending target and deadline. A toast is never a transaction receipt.

### 5.2 Public application API

Use the single §3.3 symmetric ward normalizer **before Zod validation** on `PUT /api/settings`, `POST /api/shop/buy`, `POST /api/shop/catalog`, `POST /api/shop/pavilion/buy`, `POST /api/backup/restore` and settings import. Apply it **after SQL reads** on `GET /api/bootstrap`, `GET /api/shop/catalog` and `GET /api/ledger`, including audit, and on public mutation responses. The raw backup exception is defined in §2.5.

| Verb and path | Request → response and implementation |
|---|---|
| GET `/api/bootstrap` | Existing `BootstrapSnapshot` + `Hints` at root, `availableContribution`, `equippedAura`, `effectsRevision`, `bottleneckBonusQi`, `bottleneckHeartReduction`, `sessionOffer` with `match_by`, `baseMicroBreakGraceMinutes`, `graceByDate` and legacy display-only `graceMinutes`. Preserve compatible public fields through the neutral projection in §5.4. No detailed catalog editor data or private schedule. |
| GET `/api/ledger` | `{filter?,cursor?,limit?}` using `all,toggl,timestripe,mohasba,manual,sect,tribulation,spend,audit`. Cursor positive decimal ID. Return `{items:LedgerFeedItem[],nextCursor:string\|null}` with extended deltas. Include new expenditures in spend. Sanitize audit separately. |
| GET `/api/shop/catalog` **new** | Empty query → `ShopSnapshot`. Private no-store, server-evaluated eligibility, live pack prices and neutral `heal_heart_strain` only for the salve. |
| POST `/api/shop/catalog` **new**, K | `Edit` → `EditResult`. Allow `gateChange` only for the three packs. Validate with that pack's settings schema. If both `gateChange` and a non-price item mutation need queuing, return HTTP 400 `COUPLED_PENDING_SPLIT_REQUIRED` with no changes. Submit separate edits. Queue pack prices exclusively in `public.pending_settings_changes` and non-price edits in `internal.shop_pending`. Create defaults to category 6. Archive custom only. Reset built-ins only. Cancel shop targets here, including `lock`. Cancel pending Gate prices through settings. |
| POST `/api/shop/buy` **new**, K | `{itemId,expectedRev,quote}` → `Receipt`. Match ID regex, positive revision and 64 lowercase hex digest. |
| PATCH `/api/shop/aura` **new**, K | `{code:Aura\|null}` → `{equippedAura:string\|null}`. Enforce ownership, clear existing equipment then equip in one transaction. |
| POST `/api/shop/purchase`, `/api/shop/pavilion/buy`, K | `PurchaseBundleRequestSchema {bundleId}` or `PavilionBuyRequestSchema {itemId}` → shared settlement plus legacy response projection. Preserve `creditsAdded,costStones,stoneBalance,creditBalance` on bundles. Retired item requests return 409 refresh, never substitute a higher charge. |
| GET/POST `/api/shop/custom`, PATCH/DELETE `/api/shop/custom/[itemId]`, POST `/api/shop/custom/[itemId]/redeem` | Preserve `{items}`, `CustomRewardCreateSchema` and `CustomRewardPatchSchema` for legacy Stone-only forms. Add K to mutations. UUID path, empty body on delete/redeem. Normalize to Edit or buy. Legacy forms may never drop a composite effect through partial replacement. Project compatible `{item}`, `{archived:true,id}` or receipt, return refresh-required on incompatible version. |
| POST `/api/shop/chapters/[novelSlug]/[chapterId]/unlock`, K | Slug, positive integer, empty body → existing unlock contract with `paymentMethod,charged,stoneBalance,creditBalance` on new purchases. Return existing duplicate result unchanged. |
| GET `/api/v1/gate/novels/[slug]/state` and `.../chapters/[id]/authorize` | Existing machine authentication. Keep offers, authorization, grandfathered access and debt preview. Include waiver eligibility in debt quote and catalog revision in stateVersion. Never expose the reason for a balance change. |
| POST `/api/v1/gate/novels/[slug]/chapters/[id]/unlock` and `/api/v1/gate/bundles/[bundleId]/purchase`, K | Existing Gate checks and response shape. Enforce same settled price, enabled state and shared limits as owner. No private application RPC exposed. |
| POST `/api/sect/missions/claim`, K | Extend `SectClaimMissionRequestSchema` to `{missionId,periodType:'daily'\|'weekly',expectedClaimKey}`. Call `rpc_claim_sect_mission` directly at its retained signature. Bind K to the validated mission, period type and expected claim key. Reject stale day/week on new claims. Return `{claimed:true,claimKey,essenceAwarded,contributionAwarded,worldEssence,sectContribution,cumulativeQi,stoneBalance,gracePassAwarded,gracePassesAvailable}`. Definitive duplicate 409 `ALREADY_CLAIMED`. |
| POST `/api/breakthrough`, K | Call `rpc_breakthrough` directly at its retained signature. Bind K to the normalized `BreakthroughRequestSchema {expectedRank,claimAll=false}` request. Return `{fromRank,toRank,advancedCount,essenceGained,contributionGained,bottleneckPillUsed,fledglingColorLevel,immortalPotentialTier,blockedReason}` plus actual bonus Qi. |
| POST `/api/inner-world/upgrade` and `/api/inner-world/refine-foundation`, K | Existing `InnerWorldUpgradeRequestSchema {landmarkId}` and `InnerWorldRefineFoundationRequestSchema {gate,targetLevel}`. Return `fromLevel,toLevel,essenceCost,worldEssence` plus `upgraded,landmarkId,landmarks` or `refined,gate`. Preview discount and charge actual eligible target. |
| PATCH `/api/inner-world/preferences`, PATCH `/api/account/title` | Preserve `InnerWorldPreferencesRequestSchema {preferredUnitMode:'cosmic'\|'scientific'}` and `DaoTitleUpdateSchema {title:string\|null}`, title ≤40 and unlocked. Return `{preferredUnitMode}` or `{equippedDaoTitle}` via the existing service. |
| POST `/api/tribulation/grace-day`, K | Empty → `{activated,evalDate,gracePassesAvailable}`. Preserve weekly refill, no duplicate day or rest day. |
| GET `/api/hud/config` | Return `session_offer: {mult_milli,cap,charges,starts_at,ends_at,match_by: 'start_at' \| 'end_at'} \| null`, `timed_offer: {bp,remainingQi,starts_at,ends_at} \| null`, `effects_revision`, `base_micro_break_grace_minutes` and `grace_by_date` (account-local ISO date → effective minutes for yesterday, today and tomorrow). Legacy `meridian_elixir` matches `end_at >= armed_at` (`starts_at` carries arming time). `meridian_elixir_v2`, dual and `dawn_awakening` match starts inside the resolved window. Derive `remainingQi` from active blocks. Send both offers when applicable. Preserve project fields and today's `micro_break_grace_minutes` for older HUDs only. Use §3.5 for all new calculations. |
| PUT `/api/settings`, POST `/api/backup/import-settings` | `{expectedSettingsVersion,config,finalizeGate?}` (omit finalizeGate for import) → existing save result and guarded keys. Prevent direct bypass of the composer and the independent pending guards. Preserve `PUT`. |
| GET `/api/backup/export` and POST `/api/backup/restore`, K for restore | Return raw public v2 with canonical legacy ward identifiers or ingest normalized, validated v1/v2 on an empty workspace. Enforce §2.5 exclusions in both directions. Persist successful restore in `public.idempotency_keys` or use matching import digest before empty check to acknowledge lost responses. |
| POST `/api/sync/now`, POST `/api/quarantine/[entryId]/resolve` | Preserve `SyncNowSchema {sources?:('toggl'\|'timestripe'\|'mohasba')[]}` (also allow empty body) and `QuarantineResolveRequestSchema {action:'approve'\|'cap'\|'dismiss',expectedStatus:'pending',cappedDurationMinutes?:1..1440}` and K on resolution. Return normal sync summaries and warnings only. Redemption is invisible to connectors, diagnostics and public outcome. No new background poll. |

**Adapter audit.** Keep `src/server/services/{shop-service,pavilion-service,gate-service,sect-service,tribulation-service,inner-world-service,breakthrough-service,settings-service,ledger-service,backup-service}.ts` as composition points. Replace `shop-service.ts` direct custom writes, `pavilion-service.ts` catalog-derived trusted arguments and `sect-service.ts` pre-lock reward decisions. Keep `getNovelGateState` and `authorizeNovelChapter` in sync with `computeDebtGateStatus` and `computeBundleOffers` in `src/domain/i18n/ar.ts`. Require `expectedClaimKey` after staged client cutover, using the old request contract only while the prior build is served. Existing idempotent HTTP intents keep their original route and hash across the change. A reused key must never buy the same item through two different adapters.

### 5.3 Dedicated private routes

Use **new** `src/app/api/vault/{open,close,read,write,export,restore}/route.ts`. All six POST to keep IDs, notes, search terms and filters out of URLs. All require owner + mutation checks, JSON except encrypted restore. Except open, additionally require `X-Vault-Lease`, a random 32-byte base64url token generated by the server, held only in the unlocking tab's volatile closure. Persist only its SHA-256, bound to `sessions.token_hash`, rolling three-minute TTL, maximum absolute lifetime one hour. Other tabs cannot use a cookie alone for private reads. A new verified gesture may obtain its own lease. Reject issued tokens if owner session is revoked or expired. Apply logout and session-revocation cleanup. No public password prompt or global shortcut legend.

| Path | Closed input → output |
|---|---|
| `open` | `{}` → `{lease,expiresAt,serverNow}`. No habit data until subsequent read. |
| `close` | `{}` → `{closed:true}`. Idempotent. No failure may block local panic hide. |
| `read` | `{op:'snapshot'}` → `VaultSnapshot`. `{op:'touch'}` → `{expiresAt}` only on actual interaction. `{op:'preview',value:Penalty}` → `Preview`. |
| `read` history | `{op:'month',habitId,month:'YYYY-MM'}` → `{days:{date,state,counts}[],stats:HabitCard}`. `{op:'history',habitId,cursor?,limit?}` → `{events:{id,kind,occurredAt,trigger,mood,note,delta}[],runs:{id,start,end}[],buckets:Bucket[],nextCursor}`, stable composite cursor over occurrence and UUID. |
| `write`, K | `{op:'create',value:HabitDraft}`, `{op:'edit',habitId,expectedRev,value:HabitDraft}`, `{op:'archive',habitId,expectedRev}`, `{op:'preferences',expectedRev,covenant,whisper}` or `{op:'cancel',target,expectedRev}` → `EditResult` with private target. |
| `write`, K | `{op:'claim',habitId:uuid\|null,through:instant,attest:true}` → `{paid:RewardVector,bucketCount,appliedOffsets:RewardVector}`. Null explicitly selects all. |
| `write`, K | `{op:'penalty',value:Penalty,digest}` → `{applied:Preview,revision}`. Never trust client calculations. |
| `write`, K | `{op:'start',habitId}` → `Crisis`. `{op:'finish'\|'cancelTimer',crisisId}` or `{op:'resisted',habitId,occurredAt,attest:true}` → `{state,credited,paid:RewardVector,heart,remainingThisWeek}`. |
| `export` / `restore` | `{}` → authenticated encrypted octet stream. K on encrypted restore → `{restored:true}`. No ordinary `/api/backup` route accepts that private document. |

All UUIDs strict, timestamps ISO with offset, offset minutes −840…840, revisions positive integers, percent 1…100, note ≤2,000, enums as in DDL, digest hex64, unknown discriminants rejected. Ordinary reads never renew expiry through passive animation or polling. While active, send a touch at most once per 30 seconds on real input, with a trailing touch before imminent server expiry — **except** while a server-confirmed running crisis countdown is actively visible on screen, which sends one bounded touch every ≤30 seconds until `due_at + 2 minutes` (still subject to the 1h absolute cap and immediate lock on panic-hide, `pagehide`, or `visibilitychange: hidden`). Backstop local lock after exactly 180 seconds idle when no visible running crisis is active. A 401/403 immediately triggers local lock.

**Lease threat model.** Opening is deliberate UI concealment for the owner. No server can confirm that a browser actually received seven physical taps. Do not send or log tap sequences. Generate the token inside a server-only handler using the platform random byte generator, never a predictor or a public configuration value. Treat `X-Vault-Lease` like a credential in middleware, reverse proxy and error redaction. For each operation require the supplied hash and current owner hash on the **same** live row, both session and lease unexpired, last activity within 180 seconds and absolute age under one hour. Cap renewals at the earlier deadline. Compare using the server's post-lock time. Keep privacy middleware in `src/server/security/vault.ts` (new). Store the exact successful response for authorized keyed mutations only. On a session race, local hide always wins even if a network close cannot complete.

### 5.4 Privacy proof obligations

- Sensitive data resides only in `internal.inner_demon_*`. Public RPCs may call bounded aggregate SQL projections and healing logic. Never select private rows into a public server DTO. `sealPendingHint`, `sealWhisperDue` and numeric `heartStrainPoints` are the only seal hints on bootstrap, default false/false/0. Existing effective game values reflect aggregate modifiers without their cause. Do not attach private arrays to `accountState.active_effects_json`, settings, store context, navigation or service worker.
- Treat the locked DevTools Network view as public. Recursively allowlist nested DTOs, keys, effect kinds, labels, reason codes, metadata and errors at every public boundary, including `/api/bootstrap` and `/api/shop/catalog`. Outside authenticated unlocked private endpoints forbid case-insensitive keys matching `vault*`, `relapse*`, `inner_demon*`, `innerDemon*`, `habit*`, `streak*`, `crisis*`, `covenant`, `whisper`, `wound` (except `heartStrainPoints`), or `reasons` at any depth — retaining ONLY the explicit allowlisted compatibility exceptions (`inner_demon_ward` / `innerDemonWardActive` in raw `rpc_export_backup()`) and the three neutral hints (`sealPendingHint`, `sealWhisperDue`, `heartStrainPoints`). Expose `heal_heart_strain` and neutral eligibility codes only. Use §3.3's single symmetric normalizer for `inner_demon_ward` ↔ `steadfast_ward` and `innerDemonWardActive` ↔ `steadfastWardActive` at all §5.2 boundaries. Normalize inbound before Zod and outbound after SQL reads, including nested settings and pending keys. Only raw `rpc_export_backup()` retains canonical Wave 1 identifiers for lossless restore. The forbidden key prefixes and private-table ban still apply at every depth. Keep restricted fields out of locked traffic and never prefetch private endpoints.
- Fully offset claims produce no public ledger entry. Public postings for private financial events use `kind='inner_balance'`, `source='tribulation'`, null external ID, empty metadata and exactly one allowed title. Map claim/relapse/resist/near to `ثبات ختم داخلي` / `تصدّع ختم داخلي` / `صدّ هجمة داخلية` / `إنذار انزلاق ختم`. Corrections combine with relapse. The only join lives on the private side. No private `audit_log` entries. Strip causes, payloads and joins in `ledger-service.ts`, including `filter=audit`, before applying display enrichment. Fail closed on a future unknown masked row. No hidden action labels, asset names containing a habit, private timeline or ID in public HTML. Public shop uses `بلسم سكينة القلب` and `درع الثبات`, neutral help and unavailable reasons only.
- Extract `src/client/store/offline-snapshot.ts`. Replace both `ct_offline_snapshot_v1` write/read paths with a strict versioned public allowlist, remove old snapshot on upgrade/logout, omit hints and wound detail, clear stale reminders offline. A server-rendered page never embeds Vault state. Do not serialize private data to IndexedDB, Cache Storage, service worker, URL, browser history, title, autofill, clipboard, notifications, generic toast, shared modal, React dev logging or analytics. Avoid generic `apiFetchJson` for private calls because of sessionStorage intents. Disable HTTP body/header logging and production session replay on private routes. Use only coarse endpoint status/timing.
- On hide cover synchronously, invalidate the request generation, abort pending fetches, remove portal, drop drafts, object URLs, timers, lease, arrays and error state. Keep an opaque cover through page suspension. Restore focus to rank badge once public content is safe. Fire best-effort same-origin keepalive close with captured token. Broadcast only a generic lock signal. Late success must never remount or toast. A request may already have committed. Refetch after reopening. Handle pagehide, visibility hidden, pageshow persisted, freeze, logout, timeout and refresh. Use [visibilitychange](https://developer.mozilla.org/en-US/docs/Web/API/Document/visibilitychange_event) as the immediate tab-switch signal.
- Test a unique synthetic title, reason, trigger note and UUID in normal, error, locked, offline, restore and bfcache scenarios. Assert absence across serialized public responses including audit/Gate/HUD, errors, DOM text and attributes, accessibility tree, storage, server/browser console, screenshots after panic, request URLs and backups. No screenshots, traces, video or retained network logs from private tests. Verify expiry and cross-session denial at SQL and HTTP layers. Masking protects titles and detail. Financial totals, approved neutral strings, the dot and optional whisper intentionally remain observable. Never claim OS screenshot suppression, browser memory zeroization or protection against a compromised device.

## 6. Information architecture and interaction

### 6.1 Shell and component ownership

Paths below are relative to `src/client/components/`. The tree is the target render order. `+` means proposed new file, `~` existing file to refactor or reuse. A view mounts only when active. Split before 600 lines, never exceed 900. Keep orchestration in views (≤250 lines), individual sections ≤350 and pure math out of JSX. A plus sign next to a folder applies to its children.

```text
~ shell/AppShell.tsx
  ~ shell/PrimaryNav.tsx                     one DOM nav, six ordered buttons
  ~ shell/SkyHero.tsx                        sanctum only
    + shell/RankBadge.tsx                    shared trigger and pending dot
    + shell/RealmProgressRing.tsx
    + shell/HeroBalances.tsx
  + shell/CompactHeader.tsx                  tabs 2–6, same RankBadge
  + shell/AtlasDrawer.tsx
    ~ shell/RealmAtlasPanel.tsx
  ~ sanctum/SanctumView.tsx                  1  المحراب
    ~ sanctum/LiveSeclusionCard.tsx
    + sanctum/TodayDisciplineStrip.tsx
      + sanctum/DisciplineDetails.tsx
    + sanctum/QuickNovelGate.tsx
    + sanctum/TodaySessions.tsx
    + sanctum/WorldShortcut.tsx
  ~ inner-world/InnerWorldView.tsx           2  العالم
    ~ inner-world/InnerWorld3DStage.tsx
    + inner-world/PreviousRealmInspector.tsx
    + inner-world/BreakthroughRitual.tsx
    ~ inner-world/InnerWorldCosmicLedger.tsx
    ~ inner-world/InnerWorldLandmarksGrid.tsx
    ~ inner-world/InnerWorldBalancePanel.tsx
      ~ inner-world/FoundationGuideDialog.tsx
      + inner-world/FoundationRefinement.tsx
  ~ sect/SectHallView.tsx                    3  الطائفة
    + sect/MissionsAndRank.tsx
      + sect/MissionRow.tsx
      + sect/ClaimAllButton.tsx
    + sect/JourneyAnalytics.tsx
      ~ sect/JourneyHeatmap.tsx
      + sect/FocusCurveChart.tsx
      ~ sect/StaminaBadgesGrid.tsx
      ~ sect/DaoChronicleSection.tsx
  ~ shop/ShopView.tsx                        4  المتجر
    + shop/ShopBalancesHeader.tsx
    + shop/CatalogFilters.tsx
    ~ shop/PavilionShopSection.tsx
      + shop/ShopItemCard.tsx
      + shop/PurchaseSheet.tsx
      + shop/AuraWardrobe.tsx
    + shop/EffectComposerDialog.tsx
      + shop/EffectRowEditor.tsx
      + shop/ItemLimitsForm.tsx
      + shop/CovenantDiff.tsx
  ~ ledger/LedgerView.tsx                    5  السجل
    + ledger/BalanceDeltaRow.tsx
  ~ settings/SettingsView.tsx                6  الإعدادات
    ~ settings/SettingsDesktopRail.tsx
    ~ settings/SettingsMobileHome.tsx
  ~ overlays/BreakthroughModal.tsx           shared dialog, World owns cinematic
  + vault/VaultBoundary.tsx                  closed renders null
```

**Shell behavior.** Change `AppTab` in `src/client/types/bootstrap.ts` to `'sanctum'|'world'|'sect'|'shop'|'ledger'|'settings'`. Define one ordered, typed descriptor list consumed by `PrimaryNav`, `src/domain/shortcuts.ts`, `src/client/hooks/use-keyboard-shortcuts.ts`, `AppShell` and `overlays/ShortcutsHelpModal.tsx`. Bind physical Digit1–Digit6 and Numpad1–Numpad6. Retain M/S/T/[/help/Esc. Ignore repeat, composition, editable fields and modal contexts. Handle the private chord separately before the existing modifier guard. Keep physical RTL order starting at the right, roving focus with arrows/Home/End, active indicator plus `aria-current`. Preserve unsaved settings protection and modal focus restoration.

- Desktop ≥1024px uses one sticky top row. On non-Sanctum screens integrate the nav and `محراب الصقل`, rank, compact balances and immediate sync into the same ~56px bar. Use the title as the Atlas handle. At intermediate widths collapse balances into a labeled numerical summary opening a 44px detail target. Never render the heavy Hero and hide it with CSS. Mobile uses the compact top utility row and a single bottom dock with safe-area padding. At 360px, 12px inset each side leaves 336px, six 56px cells × ≥56px. Font enlargement may wrap short labels onto two lines without clipping or hiding names. Reserve scroll padding matching dock height. Keep top chrome near 10% and prioritize readable controls at larger font scales.
- Eliminate alternate nav copies, retire `ct_nav_position` and appearance nav-position selection in `SettingsAppearanceSection.tsx`. Replace the three-state Atlas rail preference with a closed-by-default drawer on desktop/mobile. Migrate legacy expanded to closed first visit. Open by button or `[`, trap focus, highlight current rank, Escape/backdrop closes and returns focus. No blank sidebar width. Retain theme, font scale and motion preferences. Extract `src/client/store/{shell-preferences,bootstrap-refresh,claim-queue,stage-events}.ts` from `cultivation-provider.tsx` (557 lines before change).
- Preserve all `THEME_CATALOG` IDs and existing tokens in `src/app/globals.css`. Test starlight-paper, jade-horizon, crimson-ink, amber-dusk, celadon-mist, obsidian-jade, midnight-astrum, crimson-forge, pine-monastery, monochrome-scroll, warm-parchment and frost-lotus. Use semantic sky/surface/ink/jade/crimson tokens. Preserve light surfaces and explicit danger states. No theme rebranding. Preserve `src/client/audio/natural-audio.ts`, sound-off default, no music or melodic feedback, silent Vault and rank 39 reveal.

### 6.2 Screen acceptance

1. **Today.** Above fold answer “where am I, what is running, what is next?” Hero shows realm, progress ring, current target or deficit, cumulative Qi, Stones, Essence and Contribution with quick sync, manual and theme controls. One readiness link goes to the world ritual. No chart, world renderer, analytics or permanently expanded diagnostics. Show live card only for active timer. Replace `TribulationBanner.tsx` and `BehavioralBoostersPanel.tsx` large shells with one strip using their actual state and actions. Show minutes/target progress, one highest-priority yesterday/debt warning, Ice-Breaker state, Grace count and a disclosure with warmup, yesterday deferral reason, ward, leave, debt limits and today's grace activation. Prioritize stale/offline → debt → unresolved yesterday → today's target → completed. Grace disabled on rest, already activated or zero bank. A 360px layout uses two compact rows and one detail sheet. Preserve connector/quarantine alerts as conditional links. Put quick Gate input, credits, computed price/borrow confirmation and today's sessions with duration/projects below. A small world jump closes the page. Optional overdue phrase `طاقة كامنة تنتظر التثبيت` only when authorized by the server flag.
2. **World.** Full-width quiet stage first. Leave room for the figure in portrait without overlays across the torso. Scope total/primary/cells and cosmic/scientific remain. Inspector arrows and range 1…current with `العودة للحاضر` change visual rank only. Clearly mark inspection. Return to live before performing an upgrade, refinement or breakthrough. Never let history change prices, active rank, gates or actual scores. Ritual shows eligibility, surplus, Heart, deficits, precise pill amount, single vs all and any blocking reason. Below it show census, six landmarks, three-path balance, guide and refinement. Preserve refinement at 33+ for an earlier Fledgling gate. Keep the single shared modal.
3. **Sect.** Two accessible tabs `المهام والرتبة` and `رحلة الصقل والتحليلات`. Default missions. Rank bar uses lifetime C thresholds 0/250/750/2400/5500/10000. Group daily then weekly. Place `استلام الكل` adjacent to count. Journey contains 120-day heatmap, the Hero's Qi/Stone bracket visualization with 30-minute milestones, taper and exact cumulative sample tooltip, twelve badges and chronicle. Represent the configured piecewise curve faithfully even though the design calls it exponential. The exponential streak chart belongs only in Vault. On small screens use week paging and selectable day detail, no horizontal page scroll.
4. **Shop.** Very first content is the four large, tabular values `الأحجار الروحية`, `مساهمة الطائفة` (available and lifetime), `جوهر العالم` and `رصيد الفصول`. Show negative Stones in full with warning and debt headroom. Four columns desktop, 2×2 mobile, 24–32px amounts, wrap long numbers deliberately and expose exact values. Then six count pills `بوابة الرواية والفصول`, `حبوب وإكسير الصقل`, `حماية قلب الداو والمحن والأختام`, `آثار ومسرّعات العالم الداخلي`, `مخطوطات الطائفة والهيبة ومظاهر الـ 3D`, `مكافآتي المخصصة`. Wrap pills, never hide categories behind horizontal overflow. Search with `normalizeArabicSearch` / `matchesArabicQuery` across names and descriptions. `متاح للشراء الآن` requires server eligibility, not queued, online and fresh quote. Include reset filters and empty/custom-create state. Show one selected category, scannable 3/2/1 column cards with cost, effect, limit and one primary button. Surface held, equipped, locked, stale, insufficient and pending states. Avoid gray disabled buttons without reasons.
5. **Editor.** Every item has edit. Custom has add, archive and treat-only mode. Built-ins have one-click `استعادة الافتراضي` with immediate result or pending-diff receipt, no second save. Desktop dialog and mobile full-height sheet with sticky save, compact adjustable rows, add/reorder/remove, currency safety hints, daily/weekly/cooldown, enable, level gate, exact preview, remaining budget and before/after covenant decision. Use neutral label `تخفيف أثر القلب` for generic salve effect. No private data or links from the catalog. `قفل العهد (24 ساعة تهدئة)` shows due time and cancel control. For a pack with two guarded changes, keep the draft, explain `COUPLED_PENDING_SPLIT_REQUIRED` and offer separate price and item submissions. Preserve focus on invalid field and discard confirmation for unsaved edits.
6. **Ledger and Settings.** Keep ledger filters, cursor, project badges, HH:MM:SS, manual void and audit. Show only nonzero deltas with units and sign, compact date grouping and neutral masked rows. A fully offset claim creates no public row, placeholder or `ثبات ختم داخلي` entry. Confirm its private settlement only inside the Vault. Keep `settings/settings-nav-config.ts`, rail/mobile home, `SettingsGateEconomySection.tsx`, `SettingsWave1Section.tsx`, `SettingsInnerWorldSection.tsx`, `SettingsConnectorsSection.tsx`, `SettingsSeclusionSection.tsx` and `SettingsRealmsBackupSection.tsx`. Remove duplicate price editors in favor of linked actions and visible pending guard state. Preserve validation, immediate draft ref, current PUT flow, Mohasba grouping and sync diagnostics. No private tab, tooltip or shortcut listing.

### 6.3 Sequential claim queue

`src/client/store/claim-queue.ts` owns a provider-lifetime FIFO with a synchronous keyed map and one worker promise. New `src/client/hooks/use-sect-claims.ts` subscribes by key. No financial optimism. Only the row's visual status is optimistic.

```ts
type ClaimPhase = 'queued'|'sending'|'retrying'|'acknowledged'|'uncertain'|'failed'
type ClaimIntent = {
  key:string; missionId:string; periodType:'daily'|'weekly'; intent:string
  phase:ClaimPhase; attempts:number; error?:string
}
```

- Enqueue on completed, unclaimed, online, current-period snapshot only. Deduplicate synchronously using `claimKey` before scheduling a React update. Mark just that key `في الانتظار` immediately. Claim All appears with ≥2 currently eligible distinct rows. Freeze display-order keys once, call the same enqueue path, skip anything already pending. Five rapid clicks must show five pending states before the first response.
- Worker drains one request at a time. Send `expectedClaimKey` and stable K. `sending` → `acknowledged` on 200 or 409 ALREADY_CLAIMED matching that key. Exclude acknowledgments from stale bootstrap snapshots. On expired period, eligibility loss or validation failure roll back that row only and continue. On 408/429/network/5xx use at most two retries with same key (0.5s and 1.5s jittered, respect Retry-After). Exhaustion → uncertain, reconcile before retry. On auth failure stop, invalidate pending UI, require sign-in. Offline pauses sends and reconciles before resuming. Never issue a new UUID automatically for an ambiguous write.
- Keep worker across navigation. A full reload uses authoritative claimed keys and any existing safe public intent key. No automatic offline replay. Suppress background polling while the queue is nonempty. Tag bootstrap calls by generation, ignore older completions, merge acknowledged tombstones. In `finally` release worker ownership and synchronously recheck arrivals to avoid a lost wakeup. On empty queue issue one shared `refreshBootstrap(true)` per drain, hold acknowledged until reflected, show one compact summary and retry only failed eligible rows. Enqueue during refresh starts another generation. Do not let a stale refresh undo a newer claim or overwrite a settings draft. Cross-tab invalidate by neutral message, SQL unique key remains final arbiter. No batch RPC and no five concurrent claims.

### 6.4 Stealth overlay

- Shared `RankBadge` is a button with innocent accessible rank/progress name and `<bdi dir="ltr">#7/39</bdi>`. Hide the decorative gold dot from accessibility APIs. Count trusted click activations once, avoid counting both touchend and synthesized click. Keep a monotonic queue, discard timestamps where `now−oldest>3500`, open at seven, clear immediately, ignore further input until resolved. Reset on blur, overlay conflict, navigation and hide. Pointer drag/cancel does not count. Support keyboard activation and discreet `Alt+Shift+KeyH`, suppress repeats, IME and editable targets. No route change, help item or public cue. No native double-tap zoom on that button only. Preserve page pinch zoom.
- `vault/VaultBoundary.tsx` dynamically mounts `VaultOverlay.tsx` only after a valid open. Use separate `src/client/vault/{transport,lease,volatile-store}.ts` with an independent AbortController generation and no shared context payload. Make shell inert for keyboard and assistive tech. Full-screen focus trap and visible 44px `إخفاء` always available. Capture Escape before `AppDialog`, even within input or nested preview, and panic-hide immediately without saving. Reopening defaults to safe list view. Discard private drafts on lock even if a form is dirty.
- **الأختام الحية** uses new `vault/{LiveSeals,HabitTimer,ClaimTray,CrisisScreen,PenaltySheet}.tsx`. Keep private reasons, large honest claim CTA, near selector, exact date/time and penalty preview, timer resume and optional muted breathing guidance. Include add-first, no-pending, disconnected, stale-preview and capped states.
- **السجل والتحليلات** uses `vault/{PrivateHistory,AbstinenceStats,MonthCalendar,RewardCurve}.tsx` with isolated state per habit and accessible chart alternative. **إعدادات الأختام** uses `vault/{SealSettings,RuleEditor,MilestoneRows,ReasonsEditor,PrivateBackup}.tsx` for presets, two editable milestone groups, reminders, savings and lock. Never put habit names into document title, shared form state or search. Use generic error messages outside unlocked content.
- For every screen set Arabic `letter-spacing:0` and `font-style:normal`, `font-variant-numeric:tabular-nums`, `dir="rtl"` with `<bdi dir="ltr">×1.30</bdi>`, `<bdi dir="ltr">+71 Qi</bdi>` and isolated timers/ratios. Minimum 44×44 CSS pixels on all interactive targets including icons and calendar dates. At 360px, seven 44px dates fit in 308px with 2px gaps inside 16px gutters. Use `min-inline-size:0`, logical padding, safe-area insets, visible keyboard focus, normal text wrapping and real grid reflow. Never mask document overflow with clipping. Respect 90/100/115/130% text scale and 200% browser zoom.

## 7. Cultivator rendering and lore

### 7.1 Rendering decision

Use lazy-loaded, tree-shaken `three` for the World stage. Keep the existing SVG and projected Canvas2D layers as the accessible fallback. Share one typed rank recipe across both renderers. Sculpt a stylized seated cultivator from layered low-poly robe, head, hands and silhouette forms with depth-separated meridian paths and named anchors. Three.js owns geometry, transforms, lighting, cameras and GPU resources.

**Load boundary.** Use `next/dynamic` for the client stage in `InnerWorldView`. Render a stable aspect-ratio shell, Arabic note and static pose first. Only after World is selected, visible, motion is allowed and WebGL2 is available, dynamically import `./stage/scene`. That lazy module and its GPU-only dependencies use named ESM imports from `three` for tree shaking. Keep renderer imports out of shared barrels, shell, provider, Today, wardrobe and shared `BreakthroughModal`. Keep one persistent `<InnerWorld3DStage>` at a stable React position and key inside `InnerWorldView` for the lifetime of the World view. Only `BreakthroughModal` chrome may use a portal. Never move or unmount the stage for the dialog, or reparent the React-owned `<canvas>` with `appendChild`. Promote its existing container with fixed fullscreen CSS (§7.3). Route Today readiness to World before opening the ritual. No eager import, preload or prefetch from other tabs. Recheck visibility and mount generation after loading.

**Budget.** Require **0 bytes** of additional renderer or Three.js code on Today/Sanctum, including transitive shared chunks and speculative requests. Compare production chunk graphs and cold/warm network transfers against the same baseline. Report the full incremental World gzip size including `three`, shaders and post-processing separately. Target ≤35 KiB gzip for the independent fallback and ≤450 KiB compressed for authored local assets. No remote assets or CDN. If `motionMode === 'reduced'`, system motion is reduced, WebGL2 is missing or a chunk fails, use the existing SVG/Canvas2D path. Keep a static pose and note in the World shell for offline failure and skip GPU imports on known fallback paths.

**Modules.** Keep `InnerWorld3DStage.tsx` as the host and reuse `inner-world-stage-fx.ts` for projected fallback. Add only these five modules under `src/client/components/inner-world/stage/`. Every module, including host and fallback, stays under 600 LOC.

| Module | Responsibility |
|---|---|
| `recipes.ts` | Immutable 39-rank descriptors, Arabic notes, countable geometry, equipment masks and motion anchors shared by both paths. No renderer imports. |
| `scene.ts` | World-only Three.js scene, perspective camera, damped input, lights, renderer, resizing, adaptive quality and disposal. |
| `cultivator.ts` | Sculpted clothed silhouette, layered folds, breathing pose and surface-following energy paths. |
| `cosmos.ts` | Instanced cosmic particles, orbital galaxy and cellular-universe rings, law lattices, pooled cinematic breakthrough bursts and action timing. |
| `shaders.ts` | Custom GLSL aura and energy materials, depth-faded volumetric light shafts, rim light and downsampled post-processing glow with a low-cost edge-light tier. |

```ts
type Scope = 'total'|'primary'|'cells'
type StageAction = 'upgrade'|'refine'|'scope'|'breakthrough'|'claim'|'pill'|'equip'|'tap'
interface StageEvent { key:number; kind:StageAction; accentHex?:string; atMs:number }
interface Recipe {
  rank:number; signature:string; noteAr:string
  abdomen:'absent'|'basin'|'vortex'|'solid'|'resonance'|'sea'|'world'
  cellMode:'none'|'sparks'|'network'|'cosmic'; palette:'theme'|'spectrum'|'gold'|'whiteGold'
  objects:readonly {mesh:string;count:number;anchor:'body'|'head'|'abdomen'|'back'|'base'}[]
}
interface StageDriver {
  resize(width:number,height:number,dpr:number):void
  render(recipe:Recipe,time:number,delta:number):void
  react(event:StageEvent):void
  pause(value:boolean):void
  dispose():void
}
```

Build an indexed, immutable 39-entry registry. Assert rank index continuity and unique signatures and notes. The rank table supplies the exact note strings. Extend `InnerWorldActionEvent` and `InnerWorld3DStageProps` with equipment, event timestamp and runtime choice. `rank` may be historical, `currentRank` is authoritative. Progress drives intensity, never invents an earned tier. Extract note text for `aria-label` and live description from the same `notes[displayRank−1]`. Keep notes legible outside the GPU surface. The cell inspector before 13 shows a dormant explanation. At rank 1 `abdomen='absent'` disables portal, core glow, inflow sink, circular bloom, aura centered in abdomen and fallback equivalents. Test combined layers, not just SVG.

### 7.2 Exactly 39 signatures and final Arabic stage notes

Source anchors refer to the inspected `plot.md`. The chosen colors, lotus, shot composition and action cues are art direction. The plot establishes the progression, three paths, 50 trillion cell standard, law vocabulary and constraints. In particular rank 13 **begins** conversion, 19 visualizes the 1+9 architecture in a representative cell and 39 remains intentionally mysterious. Display a representative network across the body while truthful awakening metrics come from the actual account. The world models hosted life via `استضافة`, `محاكاة القوانين`, `إعادة تشكيل` and `تكاثر طبيعي`. No absolute power, divine imagery, religious symbols, worship animation or forbidden generation terminology.

| Rank and visual name | Plot lines | Signature, depth and motion | `notes[rank−1]` |
|---|---|---|---|
| 1 تكثيف النبض | 139–142 | Translucent torso, branching veins from sternum to arms, palms, neck and brow. Traveling pulses open junctions. Zero abdominal object in every mode. | تنفتح المسارات في الجذع والذراعين والرأس، وتسري نبضات التشي فيها قبل ظهور الدانتيان. |
| 2 هوتيان | 140–143 | Lower abdomen reveals a translucent concave basin, horizontal mist meniscus rises and settles without rotation. | يظهر حوض الدانتيان أسفل البطن ويمتلئ بضباب التشي الساكن. |
| 3 زيانتيان | 141–144 | Laminar curved streams start rotating inside that basin, still hollow at center. | ينتظم التشي في الدانتيان ويدور بإرادة واعية في تيارات متّصلة. |
| 4 الجوهر الدوار | 142–145 | Inward spiral compresses to small solid radiant spinning core with clear specular edge. | ينضغط التشي في نواة صلبة عالية الكثافة تدور داخل الدانتيان. |
| 5 تدمير الحياة | 143–146 | Nine concentric rebirth rings in three triads. Simultaneous skin, basin and brow resonance with molten embers. | تتجاوب تسع حلقات للصقل معًا، ثلاث للجسد وثلاث للدانتيان وثلاث للروح. |
| 6 البحر الملكي | 144–147 | Core dissolves outward into layered surging waves clipped inside Dantian, highlights crest on breath. | يتّسع الجوهر الدوار إلى بحر من التشي تتعاقب أمواجه داخل الدانتيان. |
| 7 التحول الملكي | 145–148 | Jade shoreline rises inside the internal sky, sea remains visible below the first stable landmass. | تستقر أول قارّة يشمية في العالم الداخلي فوق بحر التشي. |
| 8 اللورد الملكي | 146–149 | Parallax mountain ridges, cloud decks, rain and slow sheet lightning strictly inside landscape. | تنتظم الجبال والسحب والمطر والبرق تحت سلطة الصاقل داخل عالمه فقط. |
| 9 سيد العالم | 147–150 | Gold threads leave inner horizon and attach to higher ambient law nodes beyond shoulders. | تمتد خيوط ذهبية من العالم الداخلي لتتصل بقوانين خارجية أعلى. |
| 10 امبريان | 148–151 | Translucent geodesic shell encloses whole seated figure, tap travels across facets and dissipates. | تحيط بالصاقل قبة قانونية ثابتة تصدّ الاضطراب عن الجسد. |
| 11 عاهل حقيقي | 149–152 | Royal angular seal floats behind and above crown, rotating abstract inscriptions on separate depth planes. | يعلو ختم السيادة خلف الصاقل وتدور نقوشه مع انتظام القانون. |
| 12 الذروة الفانية المطلقة | 150–154 | Three paths align into a complete mortal array, only faint scattered sparks beneath skin. | تتناغم قوانين الجسد والتشي والروح وتلمع شرارات أولى في الخلايا. |
| 13 بناء الأساس | 156–175 | Pockets of primitive void open throughout limbs, head and torso. Full-body pinpoints connect as a glittering cellular star network. | تظهر شبكة نجوم دقيقة في الجسد مع بدء اتّساع الفراغ البدائي في خلاياه الخمسين تريليونًا. |
| 14 الكارثة 1 — بذرة العالم | 181–186 | Earth-toned nuclei settle into cell pockets, paired material and vitality pulses braid around them. | يتآلف قانون المادة وقانون الحيوية فتستقر نواة أرضية في الفراغ الخلوي. |
| 15 الكارثة 2 — المنظومة | 187–192 | Miniature suns and planets in portal and magnified star-cells, tilted ellipses cross in depth. | تنتظم شمس وكواكب في مدارات مائلة داخل الخلية الحاملة للفضاء. |
| 16 الكارثة 3 — بحر المنظومات | 193–198 | 36 visibly distinct system centers, resonant orbital wave progresses across groups. | يضبط قانون التوافق عشرات المنظومات في بحر واحد متّزن. |
| 17 الكارثة 4 — المجرة | 199–204 | Luminous logarithmic spiral galaxy winds around a body-anchored nucleus. | ترتبط نواة المجرة بمرساة جسدية وتلتف حولها أذرع النجوم. |
| 18 الكارثة 5 — العناقيد | 205–210 | Nested galaxy clusters connected by flexing cosmic filaments, clearly separated voids. | تتصل العناقيد المجرّية بخيوط كونية ويستقر الفراغ بينها. |
| 19 الكارثة 6 — الكون | 84–90, 211–216 | One bright fixed central universe plus **exactly nine** orbiting satellite universes, outermost dimmest. Pause to count them. | تتّسع الخلية لكون مركزي تحيط به تسعة أكوان تابعة تضبطها ثوابت محلية. |
| 20 الكارثة 7 — المالتي-فيرس | 217–222 | Several interlacing universe systems enclosed by golden Governance rings correcting orbital drift. | يجمع قانون الحوكمة أكوانًا متداخلة داخل الخلية ويمنع اضطرابها. |
| 21 الكارثة 8 — الهايبر-فيرس | 223–228 | Nested multiverse planes fold around a luminous cognitive anchor axis rising from brow. | يمتد محور إدراك من الرأس فيحفظ التماسك بين طبقات المالتي-فيرس. |
| 22 الكارثة 9 — الأومني-فيرس | 229–235 | Body anchor, soul consciousness and law constant axes align, wave lights every sampled cellular node together. | تتّحد مرساة الجسد ووعي الروح وثابت القانون عبر شبكة الخمسين تريليون خلية. |
| 23 الناشئ | 103–129, 241–246 | Eight sweeping spectral tails behind shoulders in exact order below, compression wave to tip. Show unearned tracks as quiet outlines. | يتبلور التشي في طيف الناشئ من الأحمر حتى البنفسجي، وثامنه الأحمر الدموي المرتبط بقانون الالتهام. |
| 24 المبتدئ | 247–252 | Stabilized spectrum threads lock into a harmonious meridian lattice following limbs. | تثبت ألوان الطيف في شبكة متوافقة داخل المسارات. |
| 25 الحقيقي | 253–258 | Lattice folds into one radiant internal seal seated at center, separate from rank 11's external insignia. | يتوحّد الطيف مع القانون الشخصي في ختم داخلي مضيء. |
| 26 الروح | 259–264 | Refractive crystalline soul halo becomes a multi-facet vessel above head bearing nested law bands. | تتّسع الروح كوعاء بلّوري يحمل قوانين أثقل ويقاوم ضغط الدورات. |
| 27 الأرض | 265–270 | Deep existence roots link body, cellular worlds and cosmic lotus pedestal below. | تربط مرساة الوجود الروح بالجسد وخلاياه وتمتد إلى قاعدة اللوتس. |
| 28 السماء | 271–276 | Vast high heavenly law dome opens above, linked to surrounding field, distinct from close rank-10 defense. | ترتفع قبة قانونية سماوية وتتّسع صلتها بالقوانين الخارجية. |
| 29 الإمبراطور | 277–287 | Gold/crimson law inscriptions illuminate bone lines, blood vessels, brow and flowing Qi in one organic sweep. | يسري القانون الشخصي في الدم والعظم والوعي والتشي حتى يستقر في الجسد كله. |
| 30 الطاغية | 288–293 | Command gesture sends outward sovereign shock rings that briefly align ambient particles. | تنتشر موجات سلطان القانون من الصاقل وتنتظم في نطاق واسع. |
| 31 السيادة | 294–299 | Autonomous sovereign law core sustains its own visible rhythm while surrounding wisps fade. | تستقر نواة سيادة مستقلة وتحافظ على انتظامها مع تغيّر المحيط. |
| 32 نصف خالد | 300–310 | A **single** fine golden strand winds through the still mixed core, sharp against residual spectral Qi. | تلمع أول شعرة من التشي الخالد داخل النواة، وبقية التشي ما زالت في طور الصقل. |
| 33 خالد | 314–319, 357–367 | All Qi changes to pure immortal gold, luminous segmented potential crown 1–9 above head. | يتحوّل التشي كله إلى تشي خالد ذهبي ويُظهر التاج درجة الإمكانية من واحدة إلى تسع. |
| 34 خالد سماوي | 320–325 | Golden channels rise to elevated layered immortal sky vault, slow coordinated arc. | يتصل التشي الخالد بسماء قانونية أعلى ويتكيّف مع تغيّرها. |
| 35 خالد ملكي | 326–331 | Geometric royal immortal seal visibly fused inside the golden core, no independent floating crown replacement. | ينصهر القانون الشخصي في قلب التشي الخالد ويظهر الختم الملكي. |
| 36 خالد مونارك | 332–337 | Floating geometric internal law throne aligns stepped planes of law rings behind the figure. | ينسّق عرش قانوني داخلي طبقات القوانين ويمنع تشتّتها. |
| 37 خالد إمبراطور | 338–343 | Legion of harmonized laws moves as one array, synchronized orbital phase and coordinated stop. | تعمل صفوف القوانين المتناغمة كوحدة واحدة بلا تعارض. |
| 38 خالد سوبريم | 344–349 | Still, gently radiant eternal law heart in chest while Dao cycles drift counterwise around it. | يظل القلب القانوني ثابتًا هادئًا وسط تبدّل دورات الداو. |
| 39 OPM — One Perfect Man | 350–355 | Silent white-gold outline, one almost invisible geometric plane and negative space. Fade all celebratory clutter. | يسكن الضوء الأبيض والذهبي حول الصاقل، وتبقى حقيقة المرتبة الأسطورية مستورة. |

**Spectrum and gates.** Use `src/domain/inner-world.ts:48–76`. Order red #D94343 → orange #E07A38 → yellow #DDB945 → green #38A86C → blue #3B8CD9 → indigo #4F5BD5 → violet #8A5AD8 → blood-red #C41E2A. Import the existing ordered hex constants and include a regression test for all eight. Distinguish projected silhouette from earned `fledgling_color_level`. First seven cap at 25…31 respectively, eighth enables the path onward subject to the later gate. Require blood-red for 33 with gates enabled. `immortal_potential_tier` 1–3 cap at 33, 4…8 at 34…38 and 9 at 39. With gates disabled or missing historical tier, outline unknown segments, never award nine by default. Blood-red belongs to Devouring, spiritual filtering and balance. No automatic breakthrough. Use `current_realm_rank`, never camera inspection, for gameplay.

### 7.3 Motion, reactions and equipment

- Pose is grounded through folded legs and hips, hands resting in lap, neutral head and shoulders. Move rib cage ±1.5% on 5.6s breathing cycle, slight elbow compensation, root levitation ≤1.2% height over 7s and anchored robe inertia. Avoid stretching a photo or warping a flat sprite. Use three depth planes and actual front/back mesh occlusion. Map head, brow, sternum, lower abdomen and palms as named anchors on the layered sculpture.
- Use perspective camera ease `x += (target−x)×(1−exp(−9dt))` with frame delta in seconds clamped at 1/30. Pointer or single-touch maps to ±8° yaw, ±4° pitch. Recenter on leave. `touch-action:pan-y`, tap <8px travel and ≤300ms, never trap vertical scroll. Keyboard Enter/Space emits same meditation ripple. Ripple front expands over 650ms with quadratic fade. Limit to three overlapping waves. Flow pulses follow arc length along veins, no fixed-frame physics. Seed deterministic particles from rank and stable ordinal. Reuse particle buffers between frames.
- Emit typed action only on successful response, after target data is known. Upgrade 950ms vein-to-landmark arc, refine 1,250ms converging facets, scope 400ms scan, claim 700ms converging ground motes, pill 850ms palm-to-relevant-path pulse, equip 600ms reveal. Keep last nonprivate unseen event for up to 20s in memory when another tab owns the screen. Play once when world mounts. No stealth-specific action anywhere. Debounce duplicate receipt keys. Equipment and feedback must never synthesize a rank-1 core.
- While World is active, toggle a class on the same stage container (`position: fixed`, `inset: 0`) above the page and beneath the modal chrome. Keep ancestors free of clipping and trapping stacking contexts. Make background controls inert and leave focus and Skip with `BreakthroughModal`. Resize the existing renderer and camera to the new bounds. Keep the same canvas, WebGL2 context and frame loop running. On close, skip or failure restore inline CSS and size without changing the React tree. Outside World use the static dialog only. Start after confirmed `fromRank,toRank`. 0–650ms inhale, compress old signature along actual paths. 650–1,550ms release a pooled burst of instanced particles between corresponding anchors and reveal the target silhouette via depth mask. 1,550–2,800ms resolve, stabilize and expose chronicle. Add ≤500ms hold for pivotal gates. For multiple ranks animate first→last with crossed ranks listed, never fake intermediate awards. Skip always visible. Failure leaves old stage and charges unchanged. Reduced motion jumps directly with text and a ≤150ms opacity change. No full-screen flash or audio loop.
- Auras are optional, one at a time, no stats. Jade wind curls outside elbows. Ember arc rises from pedestal edge. Silver rain falls in the far plane. Filaments trace the outer frame without mimicking rank-9 tethers. Lotus caustics move across ground. Mask signature and face zones, cap aura alpha at 0.22 and particles at 15% of budget. At 39 reduce to a still edge tint ≤0.05. During cinematic fade out, then blend back. Never recolor immortal Qi or the eight hues.

### 7.4 Performance acceptance

Use a single visible Three.js context. Cancel RAF, release observers, listeners and media queries, and dispose geometries, materials, textures, glow targets and renderer on unmount. Cancel in-flight mounts on tab changes. Pool arrays, instance repeated geometry and use depth-faded light cones for volumetric lighting with bounded shader cost. Rebuild on context restoration once, fall back immediately on loss, shader failure, memory pressure or missing capability. No dependency on floating point render targets. Pause when hidden, offscreen, obscured by another overlay or locked. The promoted breakthrough stage remains visible under its own dialog controls. Reduced/system-reduced motion selects static mode with no idle RAF, parallax, timed lightning or particles. Static notes, gates, inspector, effects and countable geometry remain.

| Tier | DPR and render ceiling | Geometry and draw budget | Fine effects |
|---|---|---|---|
| Desktop | ≤1.75, 2M pixels | 45k triangles, 4,096 particles, 48 draws | two half-res glow passes, rim fog |
| Mobile 360 | ≤1.25, 0.65M pixels | 16k triangles, 1,024 particles, 26 draws | one quarter-res glow, no heavy fog |
| Constrained | 1, 0.35M pixels | 8k triangles, 256 particles, 16 draws | edge light only, preserve signature counts |
| Fallback | SVG + Canvas2D or static | ≤128 motes, low-rate idle or zero RAF | all notes and silhouettes |

Target stable 60fps at both primary tiers (16.67ms frame, active JS ≤4ms). Profile representative hardware as well as Playwright. Degrade particles, glow, DPR then geometry on two consecutive 2s samples with p95 >18ms. Restore after 10s below 14ms. If p95 stays >33ms, select low-rate fallback or static. Never remove a counted satellite, ring, crown segment or signature path. Record p50/p95/p99, peak texture allocation and frame misses for a 60s idle plus 10 interactions and a 20-cycle navigation/leak test. No promise of 60fps on a device that cannot sustain the minimal scene.

## 8. Phase 0 interactive prototypes

**After plan approval only.** Produce three self-contained RTL HTML files in a new `prototypes/wave3/` folder. Never overwrite the existing p01–p29 explorations. Use static synthetic fixtures, in-memory state, local CSS/JS and no external calls, persistent tracking, actual credentials or real personal details. Compare only layout, information architecture, navigation and density. Make navigation and disclosures functional. Label illustrative content as a placeholder and omit unsupported actions.

| Future file | Desktop composition | 360px behavior | Hypothesis and measurable failure |
|---|---|---|---|
| `a-command-row.html` | Linear-inspired narrow utility row, shallow horizontal Hero, compact inline discipline, chronological sessions and two-column catalog rows. Drawer for details. | Full-width compact ring next to title, two-line strip, one-line prices, bottom sheet actions. | Fastest scanning. Fail if the three-second glance misses active timer, today's gap or next action. |
| `b-sanctuary.html` | Centered hero and breathing space, illustrated world jump, dominant stage placeholder with one supporting summary and a restrained inventory grid. | Stage first, thumb-reachable navigation, vertical resource tiles and compact progress summaries. | Strongest realm identity. Fail if illustration hides price, pushes today's live work below first viewport or slows category selection. |
| `c-guided-path.html` | Three-tier goal → action → history hierarchy, next-action rail and compact destination links. One expanded section at a time, inline price comparison. | Progressive disclosure with sticky contextual CTA above dock, detail pane becomes full-screen sheet. | Lowest cognitive load. Fail if ordinary action needs >2 disclosures, or space is wasted on duplicated guidance. |

Use one palette, the same Arabic labels, data and viewport tasks in all three files. Each needs only a six-tab shell with keyboard navigation, a Today Command Center (rank, next target, sample timer, discipline strip and sessions), a World Stage placeholder, and a Shop with four large top balances above six selectable category pills and sample cards. Use simple destination stubs for Sect, Ledger and Settings. Seven taps on the badge reveal a synthetic Stealth Vault teaser drawer. Escape or Hide closes it immediately. No sensitive fixtures. Leave the backend, settlement, claim queue, Effect Composer, timers, private workflows, 3D rendering and twelve-theme matrix to production implementation and tests.

Compare 1440×900 at DPR 1 and 1.25 and 360×800 touch, large Arabic text, keyboard-only, long labels and negative balances. Record time to identify today's target, navigation steps to World and Shop, first-scan balance accuracy, scroll distance to the first session, category selection errors and time to hide. Reject clipped actions, duplicate navigation, unreachable controls, teaser residue after hide, horizontal overflow or sub-44px controls. Score passing layouts 30% Today comprehension, 20% shop clarity, 15% stage presence, 15% mobile access, 10% navigation and 10% information density. Submit side-by-side public fixture evidence. The owner selects the layout or combination in Workspace Hub before production UI changes.

## 9. Execution and verification

### 9.1 Ordered delivery

| Batch and owner | Depends on | Implementation slice | Exit evidence |
|---|---|---|---|
| 0 · design | Human plan review | Compare the three layout-only HTML prototypes using identical navigation and density tasks | Owner-reviewed composition, decision log, baseline screenshots and budgets |
| 1A · database | 0 | Generate the complete retained `public.rpc_*` manifest from `pg_proc` before 0007 (§9.3). Inventory balances, overrides, pending Pavilion leaves, extension and backup. Implement 0007 ledger and shop foundation, existing replay store, density, reservations, seeds and one-time legacy mappings including pending edits. | Fresh and populated upgrades, six-counter parity, 38 factory definitions, retained four-argument passives |
| 1B · frontend | 0 | Split shell, shortcuts, Atlas, Hero, Today strip, world routing, Sect journey and Settings preference migration | Six reachable tabs, one chrome instance, 12 themes, 360px and keyboard matrix |
| 1C · full stack | 1A/1B | Provider queue, claim-key contract, typed errors and refresh generation. Keep the per-claim natural key when 0008 upgrades `rpc_claim_sect_mission` in place. | Five rapid claims, single worker and one drain refresh, timeout and navigation test |
| 2A · domain/data | 1A | Implement 0008 private relations, lease checks, indexed settlements, offset corrections, crisis, healing and proofs. | Exact HTTP replay, no duplicate reversal, Heart-only cap, RLS denial |
| 2B · backend | 2A | Complete 0008 settlement, covenants, neutral projections and all SQL consumers. Integrate existing public idempotency, in-memory token buckets and Caddy limits. | Mixed-order rollback, live Gate pricing, no limiter DB calls, locked response scans |
| 2C · integrations | 2B | Synchronize HUD, quarantine, Gate, Mohasba, Sect, World and provider estimates with the SQL consumers and sync revision. | Three-engine parity, additive extras, timed cap rebuild, zero extra connector calls |
| 2D · release engineering | 2C | Implement 0009 backup v2, grants and assertions. Rehearse ordered migration and restore on isolated data. | v1 collision and v2 FK fixtures, ownership, grant and overload checks, no direct balance DML, pacing simulation |
| 2E · client | 1B/2D | Implement shop filters, balances, composer, limits, wardrobe and masked ledger. Enable the client claim queue and server quote previews everywhere. | Each item changes actual state, legacy route parity, edit/reset/covenant browser flows |
| 3A · graphics | 1B/2E | Build World-only lazy Three.js, layered silhouette, common recipes and SVG/Canvas2D fallback. Benchmark 1/13/19/23/33/39 then complete all ranks, physics, events, auras and cinematic. | 39×2 render matrix, device timings, offline/reduced-motion, 0 renderer bytes on Today, measured World transfer, every module <600 LOC |
| 3B · private UX | 2D/2E | Implement private transport, lock lifecycle, live/recovery/analytics/settings and encrypted paired backup | Private security test report, no real data or captured unlocked sessions |
| 3C · acceptance | All | Run joint QA, load tests, rehearsal, human security and release review, production checklist | Evidence linked to reviewed build and database revision, rollback owner, post-deploy parity |

Keep incomplete features unavailable to production. Do not ship the database alone while old code writes balances or bypasses the new catalog. During future implementation respect repository commit/push workflow after verified changes, secret scanning and user-approved gates. This planning run creates no prototype, source change, migration, test, Git staging or commit.

### 9.2 Automated test matrix

Extend existing suites in `tests/domain/` including `realms.test.ts`, `inner-world.test.ts`, `sect.test.ts`, `pavilion.test.ts`, `behavioral-economy.test.ts`, `economy-calibration.test.ts`, `gamification.test.ts`, `seclusion.test.ts`, `dao-heart.test.ts`, `cooling-off.test.ts`, `tribulation.test.ts` and `reconciliation-validation.test.ts`. Keep new suites small. The following file names are proposed.

| Suite | Inputs | Required assertions |
|---|---|---|
| `tests/domain/shop-effects.test.ts` | Every discriminator at min/max and one beyond, omitted defaults, empty treat, unknown keys, repeated family, S/C/E combinations, 38 built-ins, rank 39, rounded scale collisions | Exact integers, all active handlers, no currency-to-credit or indirect refund route, no legacy settings regression |
| `tests/domain/shop-policy.test.ts` | Raising price, lower cost, new custom, reset, archive, currency swap, delayed lock-off, one-time `pavilion.items.%` conversion, old pending edits, 23:59:59 and 24:00:00 | Canonical decision parity, new deadline on replacement, cancellation never grants |
| `tests/domain/seals.test.ts` | Day 0/1/59/60/61/180, growth 1, custom caps, tier moves, presets, DST, offset and future input, equality on due instant | Correct first record once, per-run recovery, no retroactivity, exact streak and calendar metrics |
| `tests/domain/stage-recipes.test.ts` | 1–39 with all scopes, absent tiers, equipped aura and preview ranks | No early core or cell world, 9 rings, 1+9, ordered eight colors, single strand, crown bounds, gold conversion, 39 calm and 39 distinct valid Arabic notes |
| `tests/server/wave3-security.test.ts` | Missing/expired cookie, open access, foreign origin, missing lease, token issued to different session, inactivity, replay, oversize query, invalid UUID, secret sentinel, burst/refill, eviction, proxy limits, process restart | No unauthorized read/write or exception leak. Verify 401/403/413/422/429 and sanitized headers. Assert zero SQL calls or writes from admission, including GETs |
| `tests/integration/wave3-ledger.test.ts` | Apply to empty and populated 0006, legacy crystal, pill, rank advancement with and without pill, E-only, C-only and zero Sect grants, Dew on/off at midnight, absent and reset `app.wave3_at`, all seven 0008 callers, upgrade, refinement, v1/v2 restore, duplicate replay | Opening exactly once, unchanged original balances, post-action sums equal all counters, one row per positive award, unchanged Stone passive, exact passives signature, strict WHERE |
| `tests/integration/wave3-shop.test.ts` | Two sessions contend for last unit, repeated K, stale rank, cooldown around local midnight, third effect raises, exhausted bank, inherited weekly cap, cloned custom item, live pack settings edited, delayed, cancelled or promoted across Gate and shop, dual guarded pack edit, pending legacy Meridian price at cutover | HTTP 400 `COUPLED_PENDING_SPLIT_REQUIRED` leaves both queues and revisions unchanged, only v2 target retains original deadline after migration, no partial spend, no lost slot, no wrong rank, all 38 bought and consumed with legitimate setup, revision unchanged on failure, one price source, stale quote 409, exact cross-adapter replay or 422 |
| `tests/integration/wave3-focus.test.ts` | 899/900/901s, 7/15/20m grace ±1s, rollover, 1.25 vs 1.30, 2/3 charges, merge/split/shrink/vanish/freeze, empty sync, late quarantine, inactive proof, heavy runs at arming, Ice-Breaker clears or reduces debt, Qadaa reversal, delayed sync, both boost purchase orders, cap exhaustion and expiry boundary | One pin per slot, correct refund and replay, two-stage rounding, frozen totals preserved, both extras from normal, no second timer before expiry, active sum recovers on shrink/reopen, frozen cap respected, vanished proof deleted, late event heals once, warmup uses pre-sync debt, relief never pays past zero or consumes on cleared debt |
| `tests/integration/wave3-vault.test.ts` | Two concurrent claims, relapse races claim/expiry, first record deleted and re-added, backdate before paid and pending days, floor deficit, debt below cap, one salve across two habits, later and equal-time salve/redemption, one paid bucket covering two prior offsets, fully offset and mixed claims | No public row at zero, only positive buckets linked, all private settlements retained, invalid days void once, no demotion, one shared salve ledger ID, no event beyond streak end, exact minted reversal, each offset restored once on retry, no recovery farming or accounting fields in HTTP replay |
| `tests/integration/wave3-crisis.test.ts` | 179s on 3m, exact completion, two tabs, duplicate offline confirmation, Heart-only and supportive outcomes across Sunday/Monday, expired rule, active timer survives hide, 59:59/60:00 redemption, gaps and wrong project | Server timing, credited count even with null ledger, indexed daily Heart, exact cap, no credit duplication, heavy proof only, no returned resources |
| `tests/e2e/wave3-shell.spec.ts` | All navigation keys, dirty settings, claims #3 failure, abort, switch tab, multiple tabs, stale bootstrap, muted/collapsed UI, offline | One active nav, no shared claim disable, stable counts and focus, no mounted world on Today |
| `tests/e2e/wave3-private.spec.ts` | Six taps, seven within/over window, touch duplicates, keyboard, Escape in nested editor, visibility, pagehide, bfcache, late responses, logout and idle | Inspect locked bootstrap, catalog and all public responses recursively for forbidden key prefixes and revealing kinds or reasons. Round-trip both ward aliases through §5.2, test collisions and raw backup exclusions. Assert neutral defaults and active fixtures, private sentinel absent, no persistent artifact. Disable trace/screenshots/video for this spec even on failure. |
| `tests/e2e/wave3-stage.spec.ts` | Golden fixed seed/time all ranks, GPU unavailable/context loss, offline chunks, pointer, touch, 20 navigation remounts, repeated breakthrough open/skip/close, reduced motion | Cold Today and shared dialog fetch zero renderer bytes. World loads once when eligible. Same canvas and WebGL2 context, one RAF across each modal cycle. No hidden RAF, stable resource footprint, silhouette comparison and legible notes |
| `tests/integration/wave3-restore.test.ts` | v1 IDs starting at 1, empty ledger, nonzero progression, custom UUID links, v2 paired correction and replay, zero-mint links, tampered initial or remaining balances, reopened applications, bad FK | Reseed before opening, no PK collision, custom rewards first, six balances, per-offset equations and settlement links verified, postgres ownership and grants, atomic rejection |
| `tests/integration/wave3-budget.test.ts` | Rank 1 scale 0.5, eligible balances, each built-in in §3.6, Pure + Dual, fixed 40, race for last bp, rollover | Exact order reservations, no CHECK failure on eligible built-ins, both ceilings enforced before spend, one winner, no resync refund |
| Retained RPC compatibility | Existing integration callers plus keyed HTTP retries, duplicate claim and stale expected rank | Call `rpc_claim_sect_mission` and `rpc_breakthrough` directly as `service_role` with unchanged named signatures and defaults. Verify original result fields, keyed replay, no duplicate awards and unchanged integration tests. No additional claim or advance RPC. |
| HUD parity fixtures | Block spanning arming time, dawn endpoints, 15m yesterday, 20m today, base tomorrow, account midnight and DST | SQL, TypeScript and HUD agree on `match_by`, both gap endpoint dates and base fallback. Only legacy end matching allows a pre-arming start. |

Keep `tests/server/sync-orchestrator.test.ts` and `tests/integration/{auth-settings,economy-gate-backup,sync-pipeline}.test.ts` passing. Ensure the new tables are reset **only** in the isolated test helper. Verify actual executed test counts because scripts include `--passWithNoTests`. Test deterministic fixtures via SQL, TS, and extension JS loaded without the browser, then verify the real HUD on a controlled timer. Compare amount, cap, active duration, grade and behavior of +1 second past each bracket.

**Acceptance fixture for ledger conservation.** On the isolated upgraded database start with 6,480 Qi at rank 8, 200 S, 2 credits, 90 E, 800 lifetime C, zero committed C, no passive or wound, and fresh limits. Buy `aura_jade` for 300 C, then an 8% Gathering for 45 S. Assert 6,616 Qi, 155 S, 2 credits, 90 E, 800 lifetime C, 300 committed C and 500 available C. Replay both original keys and expect no additional rows. Apply a default heavy full relapse at server now. Assert 6,300 Qi, −95 S, 2 credits, unchanged E/C, rank 8 and 25-point wound. Spend a chapter credit while in debt. Assert −95 S and one credit. Complete a qualifying recovery block, compare the ordinary focus award to the same control block and confirm no separate refund for redemption. Replay sync, export, restore into a second empty target and compare all six balances plus unlocked equipment, chapter and private streak evidence.

### 9.3 Commands and evidence gates

Future verification from repository root in PowerShell. Include `npm run build` and package lock review. `node --check extensions/toggl-seclusion-hud/**/*.js` expresses the required scope. Expand explicitly because a literal glob or a single multi-file invocation may skip scripts.

```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run verify:contrast
$hudFiles = Get-ChildItem -LiteralPath extensions/toggl-seclusion-hud -Recurse -File -Filter *.js
if ($hudFiles.Count -lt 4) { throw 'Missing extension scripts' }
foreach ($scriptFile in $hudFiles) {
  node --check $scriptFile.FullName
  if ($LASTEXITCODE -ne 0) { throw $scriptFile.Name }
}
npm run build
git diff --check
```

Each command must exit zero. Before integration, prove `TEST_DATABASE_URL` and every Supabase URL and service credential in the test process point to **one disposable test project**. `tests/integration/helpers/db-reset.ts:17–35` checks `LIVE_DB_TEST` and uses TRUNCATE. Do not point tests at the live instance. Set the opt-in only after independent target verification. Do not log secrets. Apply the entire migration chain in filename order to the test database, then run the populated upgrade path independently.

```powershell
$env:LIVE_DB_TEST = '1'
try { npm run test:integration } finally { Remove-Item Env:LIVE_DB_TEST }
# Run the isolated local app in a second terminal. No webServer is configured.
npm run dev
# With that test app listening at 127.0.0.1:3001, run these in the test terminal.
npm run test:e2e -- --project=desktop-100 --project=desktop-125 --project=mobile-360
```

Use `playwright.config.ts` projects desktop-100 and desktop-125 (1440×900 DPR 1 and 1.25), mobile-360 (360×800 touch). Add 390, 768, 1024, keyboard-only, RTL mixed numbers, large fonts and actual Android/iOS hardware. For every page, sheet and portal verify `document.documentElement.scrollWidth <= document.documentElement.clientWidth`, bounding boxes inside viewport, interactive bounds ≥44px, no hidden active element, focused fields clear of dock/keyboard, controls reachable without a pointer, motion override, sound default off. Measure LCP/interaction and raster workload under representative throttling. Compare public screen captures by deterministic seed and approved design. Never attach private traces.

**Batch 1A inventory.** Before 0007 run this read-only query on the 0001–0006 baseline. Save every result as the retained `public.rpc_*` manifest, including untouched functions. Record identity, named arguments, defaults, return type, owner, ACL and effective `service_role` execution independently of the selected entries in §2.4.

```sql
SELECT p.proname, pg_get_function_identity_arguments(p.oid) AS identity_args,
       pg_get_function_arguments(p.oid) AS args_with_defaults,
       pg_get_function_result(p.oid) AS result_type,
       pg_get_userbyid(p.proowner) AS owner_name, p.proacl,
       has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname ~ '^rpc_'
ORDER BY p.proname, identity_args;
```

Repeat after 0009 and compare both ways against that baseline plus the explicit new signatures in §2.4. Fail on missing, extra or changed identities, lost grants, altered untouched ACLs or missing direct `service_role` execution for `rpc_claim_sect_mission` and `rpc_breakthrough`. Run the following checks on the isolated DB after migration and again read-only on the intended Supabase deployment.

```sql
SELECT n.nspname,p.proname,count(*) AS signatures
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('internal','public')
  AND (p.proname ~ '^rpc_' OR n.nspname='internal')
GROUP BY n.nspname,p.proname HAVING count(*) <> 1;
SELECT 'missing or incorrect passives signature' AS failure
WHERE to_regprocedure('internal.compute_inner_world_passives(integer,numeric,boolean,jsonb)') IS NULL;

SELECT n.nspname,p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname IN ('internal','public') AND p.prosecdef
  AND (n.nspname='internal' OR p.proname ~ '^rpc_')
  AND pg_get_userbyid(p.proowner)<>'postgres';

WITH sums AS (
  SELECT coalesce(sum(qi_delta),0) q,coalesce(sum(stone_delta),0) s,
         coalesce(sum(credit_delta),0) c,coalesce(sum(essence_delta),0) e,
         coalesce(sum(contribution_delta),0) t,coalesce(sum(committed_delta),0) h
  FROM public.ledger_entries
)
SELECT a.id FROM public.account_state a CROSS JOIN sums
WHERE a.id=1 AND (a.cumulative_qi,a.stone_balance,a.credit_balance,
  a.world_essence,a.sect_contribution,a.sect_committed)
  IS DISTINCT FROM (q,s,c,e,t,h);

SELECT count(*) AS invalid_private_rows FROM public.ledger_entries
WHERE kind='inner_balance' AND (external_id IS NOT NULL OR metadata_json<>'{}'::jsonb
  OR (title='ثبات ختم داخلي' AND qi_delta=0 AND stone_delta=0 AND essence_delta=0 AND contribution_delta=0)
  OR title NOT IN ('ثبات ختم داخلي','تصدّع ختم داخلي','صدّ هجمة داخلية','إنذار انزلاق ختم'));

SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='internal' AND c.relkind='r' AND c.relname ~ '^(shop_|wave3_|inner_demon_)'
  AND (NOT c.relrowsecurity OR has_table_privilege('anon',c.oid,'SELECT')
       OR has_table_privilege('authenticated',c.oid,'SELECT')
       OR has_table_privilege('service_role',c.oid,'SELECT'));
```

Expect zero rows for overload, missing signature, owner, parity and ACL checks and zero invalid rows. Also assert exactly one account, exactly 39 ranks and exactly 38 built-ins, check named argument identities via `pg_get_function_identity_arguments` against the manifest, compare expected names to installed names (a missing function does not show up as an overload), inspect `pg_get_functiondef` and parse SQL for unscoped writes and direct balance assignments outside the trigger. Verify unauthorized function invocation fails, duplicate operations cannot mint twice, no pending promotion stale and all restore counts match.

### 9.4 Live Supabase and VPS release checklist

1. Review evidence with the owner in Workspace Hub. Identify the precise Supabase project and VPS app checkout, active Git revision, app image digest, reverse proxy, extension version and configured cron. Compare the installed function bodies and migration history to 0001–0006. Stop on drift, unrelated pending changes, missing backup keys, auth-disabled production or evidence of an active writer.
2. Rehearse against restored isolated data, measure lock time, statement timeout and downtime. Capture encrypted database snapshot, latest public export and (on later upgrades) paired private backup. Test restore into a clean target and separately verify the original image starts on the pre-cutover schema. Restrict logs and never put secrets in a migration, shell history or change report.
3. Schedule maintenance. Make the external Novel Gate fail closed, pause external cron, drain manual operations, stop in-process scheduler with `docker compose stop cultivation-app` and wait for active sync writers to finish. Run preflight financial parity. Use the approved migration runner or Supabase SQL workflow against the reverified target in exact manifest order (0007 → 0008 → 0009) as `postgres`. Apply transactional ACLs, check affected counts, seed defaults once, `NOTIFY pgrst, 'reload schema'` after all definitions. No database reset.
4. Run the SQL checks, public/privacy projection smoke, legacy adapter and v2 restore evidence. Use a restricted canary against synthetic accounts in staging for mutations. Do not inject fake balances, timer data or personal habits into the production singleton. Keep writes closed until compatible image and secrets are installed.
5. Follow `docs/09-ops-runbook.md` and `docker-compose.yml` for the active VPS deployment. Verify approved build revision, `docker compose config --quiet`, `docker compose up -d --build cultivation-app`, `docker compose ps` and `curl -fsS http://127.0.0.1:3001/api/health`. Verify Caddy limits and trusted IP handling against the single app process. Check front-door TLS, proxy and owner redirects, unauthorized rejection and Gate locked-chapter denial with no payload leak. Confirm no request/response body capture. Schedule controlled reopening of scheduler, Gate and UI. Verify no duplicate scheduler.
6. Publish matching extension build through normal project workflow after backward-compatible config is live. Check old and new HUD, project weights, paid grace, rolling budget and manual soft warning. Recheck balances, queue duplicates, sync lock expiry, error counts, render fallback ratio and private access failures at 15 minutes, 24h and first ISO-week rollover using aggregated metrics only. If parity, authorization or masking fails, close affected writes immediately and follow section 2.5. Promote baseline and record review evidence only after human release review.

## 10. Risks & Edge Cases

| Risk | Failure signature | Prevention and release owner |
|---|---|---|
| ADR conflict | Rank drops on exchange or legacy elixir becomes stronger after sync | Database owner proves cumulative counter, committed rights and distinct formula identities. Keep conflicting path disabled pending human architectural resolution. |
| Balance drift | A two-delta guard loses E-only or C-only claims | Database owner tests the four-delta guard and reconciles all six counters after replay. No historical edits. |
| Restore order | Legacy custom FK fails or opening collides with ledger ID 1 | Restore custom rewards first, reseed immediately after legacy replay, verify six sums and paired links on a clean target. |
| Callable drift | Extra passives signature, definer replacement failure or denied sequence reset | Keep four arguments, use the internal density helper and compare signatures and grants with Batch 1A `pg_proc` inventory, verify `postgres` ownership and internal revokes. |
| Weekly caps and Gate prices | A floor rejects a valid low-rank item or shop and Gate disagree | Sum order reservations, use configured gap bp and a separate scaled Qi ceiling. Test scale 0.5 and reprice from active settings at settlement. |
| Arbitrage and inflation | Free chapter via custom currency effect, repeated short-run milestones, duplicated cap by cloning | Economy owner uses effect allowlist, shared reservations, sealed correction offsets and 120-day scenarios. Show default day-7 total against 900/250 loss. Floor-limited Qi and unlimited custom edits mean loss alone cannot prove absence of farming. |
| Habit proliferation | Many valid daily payouts overwhelm ordinary progress | Show private aggregate forecast before adding habits. Benchmark one, three and ten concurrent defaults. Flag pacing deviation to the owner rather than secretly truncating attested payouts. |
| AVE and coercion | A lapse erases useful history or drives shame after debt | Preserve all runs, no demotion, precise preview, optional near toggle, recovery guidance, no public labels. |
| Backdating and DST | Wrong day void, duplicate reversal, debt reopened twice or healing left on a closed run | Use elapsed boundaries and explicit offsets. Recheck preview, guard settlement and application markers, remap all subsequent events including healing. |
| Healing and crisis credit | A shared salve fails uniqueness or Heart-only repeats bypass the cap | Restrict financial uniqueness by kind, key each wound application and count credited events on both clocks. |
| Stale eligibility | Rapid claims overlap, weekly rollover or frozen page updates a new period | FIFO, server key equality, stale-response generation, unique claim and final bootstrap. |
| Stale reconciliation | Two children inherit same boost, refund duplication, timed cap restarts | One predecessor, one indexed slot, snapshot before mutation, independent timed expiry, additive extras and chronological active-sum rebuild, SQL/TS/HUD vectors. |
| Guard bypass | Lock disabled immediately or delayed value imported via settings | Classify loosening at every adapter, guard unlock, pin base revisions and reject dual guarded pack edits before either queue changes. |
| Private leakage | Title in ledger, component still in DOM, URL, snapshot, shortcut help, debug log or backup | Security owner verifies SQL mask plus output allowlists, in-memory lease, panic lifecycle and recursive locked wire checks and sentinel scans. Block release on any occurrence. |
| False recovery | Light project joined by grace or reused session heals a wound | Require active-block proof, mutable cleanup and event-time checks on ordinary and late sync. Reject incomplete evidence. |
| Resource contention | Today fetches Three.js, modal starts second RAF, mobile loses context | Verify zero renderer bytes outside World, promote one persistent stage via CSS and test SVG/Canvas2D fallback and static signatures. |
| Admission and replay | Process restart resets tokens or a retried intent crosses adapters | Keep Caddy limits, bound in-memory keys, rely on SQL uniqueness and separate public/private replay. Revisit rate sharing before adding workers or replicas. |
| Prototype scope | Throwaway workflows obscure differences in hierarchy | Compare identical fixtures in three HTML layouts. Test the complete queue, private flows and all themes in production components. |
| Narrative drift | Core at 1, phantom earned blood-red, invented OPM abilities or melodic audio | Domain owner reviews 39 paired captures against source lines, palette and Arabic copy guard. |
| Misleading green checks | No tests selected, live-reset helper targets production, missing function absent from group query | Release owner verifies test counts, disposable project identity, complete explicit signature set and before/after evidence. |

**Definition of done.** All four workstreams are demonstrated together on isolated realistic data. One ledger explains every balance, every listed purchase has an executable consumer, every private title stays inside the unlocked surface, every rank has its signature in both renderers, and both viewport classes pass the same core tasks. Release requires reviewed evidence, a tested recovery path and human gate decisions.
