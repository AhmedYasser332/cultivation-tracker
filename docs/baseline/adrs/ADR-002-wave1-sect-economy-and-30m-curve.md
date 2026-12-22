# ADR-002: Wave 1 Sect Economy, 30-Minute Curve, Daily Focus Tribulation & Cultivation Pavilion

- **Status:** Proposed (Active in `lane3-gamification-wave1-sect-hall`)
- **Date:** 2026-12-22
- **Context:** Wave 1 introduces four tightly coupled gamification pillars plus a companion browser extension: (1) splitting hourly seclusion brackets into 9 half-hour increments (`0.5h..4h + taper`), (2) Calm Mountain Sect Mission Hall (`الطائفة` tab) with 6 cumulative Sect Ranks, (3) Daily Focus Tribulation (`محنة التقصير`) penalizing days below a configurable Toggl focus minimum, and (4) a 10-item Cultivation Pavilion RPG shop (`خزانة الطائفة`) purchased with Spirit Stones.

## Decision
1. **Strict Integral Conservation on 30-Minute Brackets:**
   - Replace the 6 hourly brackets with 9 half-hour brackets preserving exact 1h, 2h, 3h, and 4h totals (`516.0` Qi and `321.0` Stone weighted-minutes at 4h).
2. **Hard One-Way Economic Boundaries:**
   - `account_state.world_essence` and `account_state.sect_contribution` NEVER convert into spendable `stone_balance` or `credit_balance`.
   - Spirit Stones may convert **one-way** into `World Essence` (`world_essence_crystal`: `30` Stones → `+60` Essence) and purchase the 10 Pavilion items, creating an intentional strategic trade-off between Novel chapters and Cultivation progression.
   - `sect_contribution` is cumulative and never spent; it unlocks higher Sect Ranks and rarer Pavilion items.
3. **Cooling-Off Guard on Sect Spirit Stone Generation:**
   - `settings.sect.daily_stones_reward` (default `0`) and `settings.sect.weekly_stones_reward` (default `10`) are guarded by 24h Cooling-Off when `gate_initialized === true`.
4. **Safe, Fair, Atomic Daily Focus Tribulation:**
   - Evaluates **only the just-closed yesterday** (`evalDate >= tribulation_baseline_date`) strictly after `executeTogglSync` succeeds (`status === 'ok'`), `toggl_cache_synced_at` crosses `endOfYesterdayUtc`, no active Toggl session started `<= evalDate`, and zero `pending` quarantine entries belong to `evalDate`.
   - Scales linearly with shortfall (`0%..100%`), respects weekly rest days (Friday default) and `Seclusion Leave Talisman` (active day only, never retroactive), and halves via `Inner Demon Ward`.
   - Clamps Stone penalty at `0` (no negative debt) and Qi penalty at current realm floor (never demotes Realm Rank) inside `rpc_record_tribulation` under `pg_advisory_xact_lock`, mutating balances exclusively via `INSERT INTO ledger_entries` (`trg_sync_account_balances` trigger).
   - Applies Dao Heart penalty as a temporary 1-day `dao_heart_tribulation_debuff` modifier evaluated atomically via `internal.compute_effective_dao_heart(..., p_today_iso)` across all RPCs without mutating Mohasba sync data.
5. **Server-Authoritative Idempotent Claims, Purchases & Resync-Safe Buffs:**
   - `rpc_claim_sect_mission` (keyed by `claim_key`), `rpc_buy_pavilion_item` (keyed by `Idempotency-Key` with server-enforced rank, debt & daily/weekly/held/same-day caps), `rpc_record_tribulation` (keyed by `eval_date`), and `rpc_breakthrough` (Bottleneck Pill `+200` Qi via `ledger_entries` preserving `SUM(ledger_entries) == account_state`) all serialize under `pg_advisory_xact_lock`, mutate ledger balances exclusively via `ledger_entries`, obey ADR-001 (`WHERE` on every SQL `UPDATE`/`DELETE`), and preserve full `rpc_export_backup`/`rpc_restore_backup` parity.
   - `Meridian Elixir` persists via `seclusion_blocks.qi_multiplier` inside `internal.reconcile_toggl_blocks`; `Extended Sandglass` persists across the 7-day mutable window via `pavilion_purchases` date lookup in both Toggl sync and quarantine resolution.
6. **Zero-API-Cost Toggl Browser Extension HUD (MV3):**
   - `extensions/toggl-seclusion-hud/` reads Toggl's live DOM timer locally (0 Toggl API calls), fetches curve/project/grace config exclusively from `background/service-worker.js` via MV3 `host_permissions` (zero `track.toggl.com` CORS exposure), caches in `chrome.storage.local`, pushes to the Arabic RTL Shadow-DOM HUD via `chrome.runtime.sendMessage`, and provides cross-tab badge/popup/notifications.

## Consequences
- Delivers full RPG motivation (stakes via Tribulation + tactical spending via 10 Pavilion treasures + 30-min momentum via Toggl HUD + Sect progression) without breaking the 4-month (`120,000 Qi`) pacing, Mohasba purity, or Novel Gate integrity.
- Prepares `world_essence` accumulation cleanly ahead of Wave 2 (Interactive Inner World).
