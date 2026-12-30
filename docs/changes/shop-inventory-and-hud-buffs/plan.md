# Plan: Shop Inventory (المخزن), Live Active Buffs HUD, Shop Item Delete/Restore & Dialog Focus Fix (v3 — Post-Pass-2 Hardened)

## 1. Goals & User Requirements
1. **Personal Inventory (المخزن):** Buy storable shop items into a personal inventory (`mode: 'store'` default in `PurchaseSheet`, with 1-tap switch to `mode: 'use'`) and activate/use them anytime.
2. **Active Buffs Visibility (Web + Chrome Extension `v1.6.0`):** Unmistakable armed/active buff badges in Web App (Sanctum + Shop Inventory) and Toggl Track Chrome Extension (`content/toggl-hud.js` + `popup/popup.js`), showing Arabic title, multiplier/bonus %, remaining charges/countdown, exact window status (`scheduled` / `ready` / `waiting_15m` / `active` / `armed_for_next` / `expired`), and exact live Qi breakdown (`normalQi + sessionExtra + timedExtra = estimatedQi`), with race-free start-pinning and fast refresh (`3s` cooldown on focus, `1.5s` on timer start).
3. **Shop Item Delete / Restore:** Soft-archive (`archived_at`) any non-pack shop item (Categories 1–6 except `pack_1`/`pack_5`/`pack_10`) from `EffectComposerDialog`, plus an «العناصر المحذوفة» drawer supporting restore (immediate if unlocked, 24h Covenant Lock queued if locked, with working `op = 'cancel'`!).
4. **Fix Shop Editor Focus-Stealing Bug:** Store `onClose` in `onCloseRef` in `AppDialog.tsx` so `useEffect` depends ONLY on `[open]`, plus smooth multi-digit numeric editing in `ItemLimitsForm.tsx` and `EffectRowEditor.tsx`.

## 2. Locked Invariants
- Single SQL Authority (`ADR-001/002/003`), explicit `WHERE` on every `UPDATE`/`DELETE`, balances mutate ONLY via `ledger_entries` triggers, `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))`, zero RPC function overloads, `SECURITY DEFINER SET search_path = pg_catalog, pg_temp`, explicit `REVOKE ALL` on every new/recreated `internal.*` function (from `PUBLIC, anon, authenticated, service_role`) and `public.rpc_*` (`REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role`).
- Zero private-key leaks (`assertPublicZeroLeak` & `wave3_public_document`), `normalizeWard` on all public projections.
- Full Backup v2 backward compatibility (pre-0012 and post-0012).
- Exact SQL ↔ TS (`gamification.ts`) ↔ Extension (`seclusion-math.js`) math parity.
- Arabic RTL, `>=44px` tap targets, `0px` overflow at `360px`, Halal lore/audio/visuals, `< 600` LOC soft cap per module.

---

## 3. Database Migration (`supabase/migrations/0012_shop_inventory_and_active_buffs.sql`)

### 3.1 Schema Changes
1. **`internal.shop_inventory`** (RLS enabled, `REVOKE ALL ON TABLE internal.shop_inventory FROM PUBLIC, anon, authenticated, service_role`):
   - `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
   - `order_id uuid NOT NULL UNIQUE REFERENCES internal.shop_orders(id)`
   - `item_id text NOT NULL`, `rev int NOT NULL`, `FOREIGN KEY (item_id, rev) REFERENCES internal.shop_versions(item_id, rev)`
   - `title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 120)`
   - `currency text NOT NULL CHECK (currency IN ('stones','sect_contribution','world_essence'))`
   - `effect_spec jsonb NOT NULL CHECK (jsonb_typeof(effect_spec) = 'object')`
   - `acquired_at timestamptz NOT NULL`
   - `used_at timestamptz`
   - `used_week_start date`
   - `used_direct_qi_bp int NOT NULL DEFAULT 0 CHECK (used_direct_qi_bp BETWEEN 0 AND 2500)`
   - `used_direct_qi bigint NOT NULL DEFAULT 0 CHECK (used_direct_qi >= 0)`
   - `use_ledger_id bigint UNIQUE REFERENCES public.ledger_entries(id)`
   - `CHECK (used_at IS NULL OR used_at >= acquired_at)`
   - `CHECK ((used_at IS NULL) = (used_week_start IS NULL))`
   - `CHECK (used_at IS NOT NULL OR (used_direct_qi_bp = 0 AND used_direct_qi = 0))`
   - `CHECK (use_ledger_id IS NULL OR used_at IS NOT NULL)`
   - `CHECK (used_week_start IS NULL OR used_week_start = date_trunc('week', used_week_start::timestamp)::date)`
   - Partial indexes:
     - `CREATE INDEX shop_inventory_available ON internal.shop_inventory(item_id, acquired_at) WHERE used_at IS NULL;`
     - `CREATE INDEX shop_inventory_used_week ON internal.shop_inventory(used_week_start) INCLUDE (used_direct_qi_bp, used_direct_qi) WHERE used_week_start IS NOT NULL;`
2. **`internal.shop_orders`:**
   - `ADD COLUMN IF NOT EXISTS delivery_mode text NOT NULL DEFAULT 'immediate' CHECK (delivery_mode IN ('immediate','inventory'))`
   - `ADD COLUMN IF NOT EXISTS direct_qi_bp int NOT NULL DEFAULT 0 CHECK (direct_qi_bp BETWEEN 0 AND 2500)`
   - `ADD COLUMN IF NOT EXISTS direct_qi bigint NOT NULL DEFAULT 0 CHECK (direct_qi >= 0)`
   - `CHECK (delivery_mode <> 'inventory' OR (direct_qi_bp = 0 AND direct_qi = 0))`
   - One-time idempotent backfill for pre-0012 `immediate` orders with `ledger_entries.qi_delta > 0` (`direct_qi = l.qi_delta`, `direct_qi_bp = LEAST(2500, o.reserved_bp)` when all Qi effects in `resolved` are direct grants, or exact sum of direct-grant `bp`/`ceil(10000*amount/gap)` from `o.resolved`).
3. **`public.ledger_entries`:**
   - Update `ledger_entries_kind_check` to add `'shop_inventory_use'`.

### 3.2 Anti-Arbitrage & Weekly Qi Budget Invariants
- **`internal.shop_is_storable(p_item_id text, p_effect_spec jsonb) RETURNS boolean`:** `false` for `pack_1`/`pack_5`/`pack_10` or any effect in `('grant_chapter_credits','unlock_3d_aura','unlock_dao_title','grant_grace_day_pass')`; `true` otherwise.
- **Inventory Caps:** Max `10` unconsumed per `item_id` (`INVENTORY_STACK_FULL`), max `100` total unconsumed (`INVENTORY_FULL`).
- **Two-Way Direct-Qi Weekly Cap (Blocks Both `use→buy` and `buy→use` 50% Bypasses) — _Superseded by `0013_remove_weekly_shop_qi_cap.sql` (2026-12-30)_:**
  > **Note:** By explicit user decision (`0013_remove_weekly_shop_qi_cap.sql`), `WEEKLY_QI_LIMIT` appends were removed from `internal.shop_eval_effects` and `internal.shop_quote`, and the weekly cap gate was removed from `src/domain/shop/quote.ts`. Accounting columns, per-item daily/weekly limits, cooldowns, inventory stack caps (`10`/`100`), and the rank-39 guard remain in place.
  - Let `week_orders_bp`, `week_orders_qi` = `SUM(reserved_bp), SUM(reserved_qi)` from `internal.shop_orders WHERE week_start = c.week_start`.
  - Let `week_imm_direct_bp`, `week_imm_direct_qi` = `SUM(direct_qi_bp), SUM(direct_qi)` from `internal.shop_orders WHERE week_start = c.week_start AND delivery_mode = 'immediate'`.
  - Let `week_inv_direct_bp`, `week_inv_direct_qi` = `SUM(used_direct_qi_bp), SUM(used_direct_qi)` from `internal.shop_inventory WHERE used_week_start = c.week_start`.
  - Let `cross_week_inv_direct_bp`, `cross_week_inv_direct_qi` = `SUM(inv.used_direct_qi_bp), SUM(inv.used_direct_qi)` from `internal.shop_inventory inv JOIN internal.shop_orders o ON o.id = inv.order_id WHERE inv.used_week_start = c.week_start AND o.week_start <> c.week_start`.
  - **In `internal.shop_quote`:**
    - `storeEligible` checks purchase-week budget (`bp + week_orders_bp <= 2500` and `rq + week_orders_qi <= round(1250*scale)` unless `sole`).
    - Immediate `eligible` (`mode = 'use'`) ALSO enforces direct-Qi symmetry: when `direct_bp > 0`, `(direct_bp + week_orders_bp + cross_week_inv_direct_bp <= 2500)` AND `(direct_qi + week_orders_qi + cross_week_inv_direct_qi <= round(1250*scale) OR (sole AND cross_week_inv_direct_bp = 0 AND cross_week_inv_direct_qi = 0))` — completely closing the 60-second `5000 bp` bypass!
  - **In `rpc_shop_use`:**
    - When `direct_bp > 0`: enforces `direct_bp + week_imm_direct_bp + week_inv_direct_bp <= 2500` AND `(direct_qi + week_imm_direct_qi + week_inv_direct_qi <= round(1250*scale) OR (sole_direct AND week_imm_direct_bp = 0 AND week_inv_direct_bp = 0 AND week_imm_direct_qi = 0 AND week_inv_direct_qi = 0))`.
- **Item-Wide Proportional Cap on Activation (`p_clamp_for_use = true` ONLY):**
  - `internal.shop_eval_effects(p_item_id text, p_effect_spec jsonb, p_at timestamptz, p_clamp_for_use boolean DEFAULT false, p_check_direct_qi_week boolean DEFAULT false)`:
    - When `p_clamp_for_use = false` (`shop_quote`): computes raw `amounts` identically to `0007` (zero corruption of `WEEKLY_QI_LIMIT` or `sole`!).
    - When `p_clamp_for_use = true` (`rpc_shop_use` & inventory preview): computes raw `amounts`, then if `rq > item_cap` (where `item_cap = greatest(60, round(gap_qi / 4))` for qualifying `sole_direct` with zero prior direct Qi this week, else `round(1250 * scale)`), proportionally scales down every Qi effect's `amount` across ALL charges/effects (`floor(amount * item_cap / rq)`, min 1) so `SUM(amount * charges) <= item_cap` strictly holds even for multi-charge (`charges=2..3`) and multi-effect custom items!

### 3.3 SQL Functions, Shared Helpers, Delete/Restore & Backup v2
1. **`internal.shop_active_effects(p_at timestamptz) RETURNS jsonb`:**
   - Single shared helper called by BOTH `rpc_wave3_public_state()` and `rpc_shop_snapshot()`.
   - Uses `LEFT JOIN internal.shop_orders o ON o.id = e.order_id` with clean Arabic fallback titles for legacy (`order_id IS NULL`) rows.
   - Filters `COALESCE(e.remaining, 1) > 0 AND (e.ends_at IS NULL OR e.ends_at > p_at)`.
   - Keeps exhausted timed boosts (`kind = 'arm_timed_qi_boost'` with `remainingQi = 0` while `ends_at > p_at`) visible in `activeEffects` with `remainingQi: 0` (so Web UI explains why `ALREADY_HELD` applies!), while `timedOffer` in `rpc_wave3_public_state()` strictly filters `internal.shop_timed_left(e) > 0 ORDER BY e.starts_at, e.id LIMIT 1` so Toggl HUD only displays boosts with Qi remaining!
2. **`internal.shop_apply_effects(p_order_id uuid, p_ledger_id bigint, p_currency text, p_effects jsonb, p_amounts jsonb, p_at timestamptz)`:**
   - Asserts `v_cap IS NOT NULL AND v_cap > 0` for all capped kinds (`arm_session_qi_multiplier`, `arm_timed_qi_boost`, `arm_bottleneck_discount`, `arm_qadaa`), eliminating the `LEAST(NULL, x) = x` trap.
   - For `heal_heart_strain`, calls `internal.inner_demon_heal((e->>'points')::numeric, p_at, p_ledger_id)` with the originating `ord.ledger_id`.
3. **`internal.inner_demon_heal(p_points numeric, p_at timestamptz, p_ledger_id bigint)`:**
   - Qualifies existence strictly by `delivery_mode` (`immediate` → `o.purchased_at = p_at`; `inventory` → `EXISTS (SELECT 1 FROM internal.shop_inventory inv WHERE inv.order_id = o.id AND inv.used_at = p_at)`).
4. **`internal.shop_settle` & `public.rpc_shop_buy`:**
   - Drop old 4-arg `shop_settle` and 5-arg `rpc_shop_buy`; recreate with `p_mode text DEFAULT 'use'` (zero overloads!).
   - Reject `p_mode IS DISTINCT FROM 'use' AND p_mode IS DISTINCT FROM 'store'` with `400 INVALID_MODE`.
   - `p_mode = 'store'`: records spend-only `ledger_entries`, `shop_orders` (`delivery_mode = 'inventory'`, `direct_qi_bp = 0`, `direct_qi = 0`, `resolved = jsonb_set(q, '{delta}', q->'purchaseDelta')`), `shop_inventory`, bumps `shop_revision`, returns `deliveryMode: 'inventory'`, `inventoryId`.
   - `p_mode = 'use'`: records `direct_qi_bp`, `direct_qi` on `shop_orders`, returns `deliveryMode: 'immediate'`, `inventoryId: null`.
5. **`public.rpc_shop_use(p_inventory_id uuid, p_idem_key text, p_params_hash text)`:**
   - Acquires `cultivation_ledger_write`, checks idempotency on `'/api/shop/use'`, promotes due pending settings & shop changes.
   - `SELECT * INTO inv FROM internal.shop_inventory WHERE id = p_inventory_id FOR UPDATE;`
   - Guards: `NOT FOUND` → `409 INVENTORY_NOT_FOUND`; `inv.used_at IS NOT NULL` → `409 ALREADY_USED`.
   - Evaluates via `internal.shop_eval_effects(inv.item_id, inv.effect_spec, v_at, true, true)`. Rejects blockers with `409 <REASON>` without consuming.
   - Inside `BEGIN ... EXCEPTION WHEN unique_violation OR check_violation OR raise_exception THEN RETURN internal.wave3_error(409, 'SETTLEMENT_CONFLICT'); END;`:
     1. Inserts `ledger_entries` (`kind = 'shop_inventory_use'`, positive deltas only) if `qi > 0 OR es > 0 OR con > 0` → `v_use_lid`.
     2. Executes `UPDATE internal.shop_inventory SET used_at = v_at, used_week_start = c.week_start, used_direct_qi_bp = v_direct_bp, used_direct_qi = v_direct_qi, use_ledger_id = v_use_lid WHERE id = p_inventory_id AND used_at IS NULL;` (asserts `FOUND`) **BEFORE** calling `shop_apply_effects`.
     3. Calls `PERFORM internal.shop_apply_effects(inv.order_id, ord.ledger_id, inv.currency, inv.effect_spec->'effects', v_eval->'amounts', v_at);`.
     4. Bumps `effects_revision` & `shop_revision`, stores durable idempotency on `'/api/shop/use'`, returns `200` receipt.
6. **`public.rpc_shop_edit` & `internal.shop_promote` (Archive / Restore / Cancel Restore):**
   - Load `SELECT * INTO i FROM internal.shop_items WHERE item_id = id1;` (without `archived_at IS NULL`).
   - Branch explicitly:
     - `op = 'restore'`: requires `FOUND AND i.archived_at IS NOT NULL AND r = i.current_rev`. If `a.shop_locked`, queues `candidate = '{"restore":true}'::jsonb` for 24h in `shop_pending`; else sets `archived_at = NULL` immediately.
     - `op = 'cancel'`: allows (a) `NOT FOUND` with `shop_pending(base_rev = 0)`, (b) `FOUND AND i.archived_at IS NULL AND r = i.current_rev`, OR (c) `FOUND AND i.archived_at IS NOT NULL AND r = i.current_rev AND EXISTS(SELECT FROM internal.shop_pending WHERE target = id1 AND base_rev = i.current_rev AND candidate = '{"restore":true}'::jsonb)`. Deletes pending row cleanly!
     - `op = 'archive'`: requires `FOUND AND i.archived_at IS NULL AND r = i.current_rev AND internal.shop_gate_key(id1) IS NULL` (any non-pack item!). Sets `archived_at = v_at` immediately and clears any pending row.
     - `op IN ('edit','reset')`: requires `FOUND AND i.archived_at IS NULL AND r = i.current_rev` (unchanged).
   - `internal.shop_promote(p_at)`: handles `p.candidate = '{"restore":true}'::jsonb` by validating `i.current_rev = p.base_rev AND i.archived_at IS NOT NULL` and setting `archived_at = NULL`.
7. **`public.rpc_wave3_public_state()` & `public.rpc_shop_snapshot()`:**
   - `rpc_wave3_public_state()`: calls `internal.shop_active_effects(v_at)`, enriches `sessionOffer` (`title`, `itemId`, `originalCharges`, `window`) and `timedOffer` (`title`, `itemId`, `cap`, filtered by `shop_timed_left(e) > 0 ORDER BY starts_at, id LIMIT 1`), and returns `inventoryCount` + `activeEffects`.
   - `rpc_shop_snapshot()`: inside the `BEGIN ... RAISE SQLSTATE 'W0001'` projection subtransaction, returns `items`, `inventory` (evaluated with `p_clamp_for_use = true, p_check_direct_qi_week = true`), `activeEffects` (via `internal.shop_active_effects(v_at)`), `archivedItems` (with pending restore `dueAt` via `pending`), `pending`, `auras`, `equipped`.
8. **Backup v2 & Explicit ACLs:**
   - Add `'/api/shop/use'` to `internal.store_idempotency` and `internal.wave3_durable`.
   - `rpc_export_backup()`: includes `'shop_inventory'` and strips `reasons` + `storeReasons` from `shop_orders.resolved`.
   - `rpc_restore_backup()`:
     - Checks `OR EXISTS(SELECT FROM internal.shop_inventory)` in empty-workspace guard.
     - Rejects non-array `p_backup->'shop_inventory'` when key exists.
     - Projects `shop_orders` columns explicitly with `COALESCE(delivery_mode, 'immediate')`, `COALESCE(direct_qi_bp, 0)`, `COALESCE(direct_qi, 0)` so pre-0012 v2 backups restore cleanly!
     - Inserts `shop_inventory` AFTER `shop_versions`, `ledger_entries`, `shop_orders` and verifies count parity.
     - `INVALID_LINKS` checks:
       - `delivery_mode = 'inventory'` has exactly 1 matching `shop_inventory` row (`item_id, rev, currency`, `acquired_at = purchased_at`), 0 `shop_effects`/`shop_unlocks` while `used_at IS NULL`, and if `use_ledger_id IS NOT NULL` it points to a `ledger_entries` row (`kind = 'shop_inventory_use'`, `source = 'shop'`, `external_id = item_id`, `stone_delta = 0, committed_delta = 0, credit_delta = 0, qi_delta >= 0, essence_delta >= 0, contribution_delta >= 0`) with `inv.used_direct_qi = l.qi_delta` (and `inv.used_direct_qi = 0` when `use_ledger_id IS NULL`).
       - `delivery_mode = 'immediate'` has 0 `shop_inventory` rows.
       - `shop_pending` rows with `candidate = '{"restore":true}'` point ONLY to `archived_at IS NOT NULL` items (`base_rev = current_rev`), while non-restore non-lock rows with `base_rev > 0` point ONLY to `archived_at IS NULL` items.
   - Explicit `REVOKE ALL` on `internal.shop_inventory` and EVERY new/recreated `internal.*` function (from `PUBLIC, anon, authenticated, service_role`), plus `REVOKE ALL FROM PUBLIC, anon, authenticated; GRANT EXECUTE TO service_role;` on EVERY new/recreated `public.rpc_*` function.

---

## 4. Server, API & Domain Layer
- `src/domain/shop/effects.ts`: add `'restore'` to `Edit` op enum (no `category === 6` guard blocking archive/restore).
- `src/domain/shop/model.ts`: add `DeliveryMode`, `InventoryItem`, `ActiveShopEffect`, `ArchivedShopItem`, `UseReceipt`; enrich `ItemQuote`, `Receipt`, `ShopSnapshot`, `SessionOffer`, `TimedOffer`.
- `src/domain/shop/inventory.ts`: pure helpers `isItemStorable`, `groupInventoryStacks`, `describeActiveEffectRow`.
- `src/domain/gamification.ts`: extend `LiveSeclusionProgress` with `normalQi`, `sessionExtra`, `timedExtra`, `projectedSessionExtra`, `projectedTimedExtra`, `sessionStatus`, `timedStatus`, `secondsUntilMin15`.
- `src/domain/validation.ts`: update `BackupV2Schema` (`shop_inventory: rows.optional().default([])`, `'/api/shop/use'` route).
- `src/server/db/shop-rpc.ts`: pass `p_mode` in `shopBuy`; add `shopUse`.
- `src/server/services/shop-catalog-service.ts`: parse `storable`, `storeEligible`, `storeReasons` → `storeEligibilityCodes`, `inventoryCount`, `purchaseDelta`, `inventory` (`useReasons` → `useEligibilityCodes`), `activeEffects`, `archivedItems`; run `normalizeWard(..., 'out')` + `assertPublicZeroLeak`.
- `src/server/services/shop-settlement-service.ts`: support `mode: z.enum(['store','use']).default('use')` in `buyItem` (included in `intentHash`); add `useInventoryItem`.
- `src/app/api/shop/use/route.ts`: `POST` route via `ownerAction(req, 'shop', useInventoryItem, 'json')`.
- `src/server/services/wave3-state-service.ts`, `settings-service.ts`, `bootstrap.ts`, `offline-snapshot.ts`: expose enriched `sessionOffer`, `timedOffer`, `inventoryCount`, `activeShopEffects` with safe optional/default offline IDB hydration for pre-deploy snapshots.
- `src/app/api/hud/config/route.ts`: return enriched `session_offer`, `timed_offer`, `inventory_count`.

---

## 5. Web App UI (Arabic RTL, Mobile 360px Parity)
- `src/client/components/overlays/AppDialog.tsx`: `onCloseRef` so `useEffect` depends ONLY on `[open]`.
- `src/client/components/shop/ItemLimitsForm.tsx` & `EffectRowEditor.tsx`: smooth numeric inputs (draft string state or blur-commit clamping so typing multi-digit values never snaps mid-keystroke).
- `src/client/components/shop/EffectComposerDialog.tsx`: «حذف من المتجر» (`archive`) with inline confirmation for ALL non-pack items (`packSize(itemId) === 0`).
- `src/client/store/cultivation-provider.tsx`: `shopSubTab: 'catalog' | 'inventory'` + `openShopInventory()`.
- `src/client/components/shop/ShopInventoryView.tsx` (new):
  - **«التأثيرات المفعّلة حالياً»** (active buffs with Arabic title, effect summary, remaining charges or countdown, Toggl HUD badge, and clear «اكتمل السقف» label when `remainingQi === 0` on timed boosts).
  - **«مقتنيات المخزن»** rendered purely from `inv` fields (zero lookup in `snapshot.items`, so archived shop items stored in the bag never crash!), grouped by `(itemId, rev)`, with 44px+ «تفعيل الآن» / «صرف المكافأة» button + clear blocker reason if blocked.
- `src/client/components/shop/ShopView.tsx`: segmented bar (`كتالوج المتجر` | `المخزن (N)`) + «العناصر المحذوفة (N)» dialog supporting «استعادة» and «إلغاء الاستعادة المجدولة» (when 24h Covenant Lock queued a restore!).
- `src/client/components/shop/ShopItemCard.tsx`: show `في المخزن (×N)` pill; enable «شراء» whenever `quote.eligible || quote.storeEligible`.
- `src/client/components/shop/PurchaseSheet.tsx`: for storable items, 2-option selector defaulting to **«شراء وتخزين في المخزن»** (`mode: 'store'`) alongside **«شراء وتفعيل فوري»** (`mode: 'use'`).
- `src/client/components/sanctum/ActiveBuffsBar.tsx` (new) + `SanctumView.tsx` + `LiveSeclusionCard.tsx`: compact active buffs + `المخزن (N)` shortcut on Sanctum; enriched `LiveSeclusionCard`.
- `src/client/components/shop/shop-labels.ts`: Arabic labels for `NOT_STORABLE`, `INVENTORY_STACK_FULL`, `INVENTORY_FULL`, `ALREADY_USED`, `INVENTORY_NOT_FOUND`, `INVALID_MODE`.

---

## 6. Chrome Extension (`extensions/toggl-seclusion-hud` → `v1.6.0`)
- `shared/seclusion-math.js`:
  - Extend `computeHudProgress` with `normalQi`, `sessionExtra`, `timedExtra`, `projectedSessionExtra`, `projectedTimedExtra`, `sessionStatus` (`none|scheduled|ready|waiting_15m|active|armed_for_next|expired`), `timedStatus` (`none|ready|waiting_15m|active|armed_for_next|expired`), `secondsUntilMin15`.
  - Add pure `summarizeHudBuffs(cfg, prog, running, nowMs)` shared by `toggl-hud.js` and `popup.js`.
- `background/service-worker.js` & `content/toggl-hud.js`:
  - Tie `pinnedSessionOffer` & `pinnedTimedOffer` strictly to `activeTimer` identity (`sessionKey` / `blockStartMs`), clearing immediately on stop or `blockStartMs` shift.
  - **Race-free late backfill:** Whenever fresh `hudConfig` arrives while `activeTimer.running` is true, check if incoming `session_offer` / `timed_offer` satisfies `offer.starts_at <= blockStartMs && (!offer.ends_at || blockStartMs < offer.ends_at)` and backfill the pin immediately (if `offer.starts_at > blockStartMs`, do NOT pin — show `armed_for_next`).
  - Handle `REFRESH_CONFIG_IF_STALE` with `3_000ms` cooldown (`1_500ms` on timer start), triggered on tab focus and timer start; lower backup alarm to `2` min.
  - Add dedicated `buffPill` in `startGroup` (light & dark themes, compact form when collapsed).
- `popup/popup.html`, `popup/popup.css`, `popup/popup.js`: add `#buffs-section` card with live/projected Qi breakdown.
- `manifest.json`: bump to `1.6.0`.

---

## 7. Verification & Rollout
1. Run Neon Pass 3 saturation check on this v3 plan.
2. Implement SQL `0012`, domain/server/API, Web UI, Chrome Extension `v1.6.0`, and unit tests.
3. Run `npm run typecheck`, `npm run test:unit`, `eslint`, and `node --check` on all 4 extension JS files.
4. Apply migration `0012` live to Supabase via `supabase_mcp` `apply_migration` and verify via `execute_sql` (0 overloads, RLS/REVOKE/grants, live `rpc_shop_snapshot`, `rpc_wave3_public_state`, `rpc_export_backup`, plus rolled-back `rpc_restore_backup` tests on pre-0012 and post-0012 v2 backups).
5. Run 2 sequential `gemini-4-neon-high` post-implementation review passes (Pass 1 Neutral → fix → Pass 2 Mazen `anti-inbitah` → fix) and re-verify all checks.
6. Update docs (`docs/project-state.md`, `docs/04-architecture.md`, `extensions/toggl-seclusion-hud/README.md`), commit, push to `origin/main`, and deploy live to VPS (`https://cult.medolingo.me/api/health`).
