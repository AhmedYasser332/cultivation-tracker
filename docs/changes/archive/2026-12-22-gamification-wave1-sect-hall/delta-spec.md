# Delta Spec: Gamification Wave 1 — 30-Min Curve, Sect Hall, Tribulation & Cultivation Pavilion

## 1. 9-Bracket 30-Minute Seclusion Curve
- **Default `qi_brackets`** (exact 4h weighted-minute sum = `516.0`, identical to baseline):
  `[0,30): 0.70`, `[30,60): 1.30`, `[60,90): 1.75`, `[90,120): 2.05`, `[120,150): 2.35`, `[150,180): 2.65`, `[180,210): 3.00`, `[210,240): 3.40`, `[240, null): 1.00`.
- **Default `stone_brackets`** (exact 4h weighted-minute sum = `321.0`, identical to baseline):
  `[0,30): 0.50`, `[30,60): 1.20`, `[60,90): 1.30`, `[90,120): 1.40`, `[120,150): 1.45`, `[150,180): 1.55`, `[180,210): 1.60`, `[210,240): 1.70`, `[240, null): 0.80`.
- `SettingsSeclusionSection.tsx` displays human-readable Arabic stage labels for all 9 half-hour ranges.
- `SkyHero.tsx` mini-ladder renders all 8 escalating checkpoints (`30د` through `4س`) + taper badge.

## 2. Live Seclusion Card & Toggl Track Chrome Extension HUD (`extensions/toggl-seclusion-hud/`)
- **Web Companion (`LiveSeclusionCard.tsx`):** When `activeSeclusion` is present, renders a live 1-second `HH:MM:SS` (`<bdi dir="ltr" className="tabular">`) card with project pill, 8 half-hour checkpoints, current multipliers, and next-jump countdown (plus active buff badges such as Meridian Elixir or Extended Sandglass).
- **Chrome Extension (Manifest V3 — `extensions/toggl-seclusion-hud/`):**
  - Reads live timer & project from `https://track.toggl.com/*` DOM (**0 Toggl API calls**).
  - Mounts a collapsible Arabic RTL Shadow-DOM HUD showing 8 half-hour checkpoints (`30د .. 4س`), current multiplier, live estimated Qi/Stones (parity-tested against `src/domain/seclusion.ts`), and warm-gold highlight when `<= 10m` remain to the next 30-min jump.
  - Micro-break stitching carryover in `chrome.storage.local` respecting live `effective_micro_break_grace_minutes` (automatically expanding to `15m` when `Extended Sandglass` is active today!).
  - Cross-tab toolbar badge, popup (`popup/popup.html`), optional pre-milestone/milestone notifications, real `16/48/128` PNG icons, stateless SW + `chrome.alarms`, strict MV3 CSP.
- **HUD Config API (`GET /api/hud/config`):** Read-only endpoint returning active brackets, `micro_break_grace_minutes` (with `Extended Sandglass` override when active today), `context_rule`, `stone_project_weight_cap`, `dao_heart_bonus_pct`, `project_weights`, `toggl_projects`, and active `meridian_elixir_charges`. Fetched exclusively from `background/service-worker.js` (via MV3 `host_permissions` — zero `track.toggl.com` CORS exposure) and pushed to `content/toggl-hud.js` via `chrome.runtime.sendMessage`, with bundled 9-bracket offline fallback.

## 3. Sect Mission Hall (`الطائفة` Dedicated Tab)
- **Navigation (`PrimaryNav.tsx`, `AppShell.tsx`):** 5 primary tabs (`المحراب`, `الطائفة`, `المتجر`, `السجل`, `الإعدادات`), zero horizontal overflow at `360px`, `>= 44px` tap targets, claimable count badge on `الطائفة`.
- **6 Sect Ranks (cumulative `account_state.sect_contribution`, never spent):**
  1. `تلميذ خارجي` (`0`)
  2. `تلميذ داخلي` (`250`) — unlocks Bottleneck Pill
  3. `تلميذ أساسي` (`750`) — unlocks Dao Title Seal
  4. `حارس الجناح` (`1,800`)
  5. `شيخ الطائفة` (`3,600`)
  6. `الشيخ الأعظم` (`6,500`)
- **Auto-Tracked Missions (3 Daily + 2 Weekly + 1 Optional Bounty Scroll Daily):**
  - `daily_deep_block`: 1 block `>= 60m` (`90m` if verified PB `>= 90m`).
  - `daily_heavy_project`: `>= 45m` today on priority projects (`weight >= 1.5`, fallback any eligible Toggl project).
  - `daily_dao_harmony`: effective `dao_heart_score >= 70%` and `>= 30m` focus today.
  - `daily_bounty_sprint` *(only visible/claimable on `todayIso` when `Sect Bounty Scroll` was purchased today)*: `>= 45m` verified focus today → `+40` World Essence, `+35` Sect Contribution, `+30` Qi, `0` Stones.
  - `weekly_triple_deep`: `3` blocks `>= 60m` (`>= 90m` if PB `>= 120m`) in current ISO week.
  - `weekly_hours_pillar`: `>= 10h` (`36,000s`) verified focus in current ISO week.
- **Claim API (`POST /api/sect/missions/claim`):** Server re-verifies mission state and calls atomic `rpc_claim_sect_mission` (idempotent by `claim_key`, `source = 'sect'`, `kind = 'sect_mission'`).

## 4. Daily Focus Tribulation (`محنة التقصير` — Sloth Penalty)
- **Settings (`settings.tribulation` with `.default(DEFAULT_TRIBULATION_CONFIG)`):**
  - `enabled: boolean` (default `true`)
  - `daily_min_minutes: number` (default `120`, range `15..480`)
  - `rest_days: number[]` (JS weekday `0=Sun..6=Sat`, default `[5]` = Friday)
  - `max_stone_penalty: number` (default `15`, range `0..100`)
  - `max_qi_penalty: number` (default `120`, range `0..500`)
  - `max_dao_heart_debuff: number` (default `10`, range `0..30`)
- **Fair Timing & Baseline Guard:**
  - Evaluates **only the just-closed logical day** (`evalDate = addDaysIso(todayIso, -1)`), and ONLY after:
    1. `evalDate >= tribulation_baseline_date` (initialized on first rollout to `todayIso` so past days prior to enabling Tribulation are never retroactively punished),
    2. Current `executeTogglSync` succeeded (`status === 'ok'`) with `toggl_cache_synced_at` strictly past the end of `evalDate` in owner's timezone,
    3. No currently running Toggl entry (`account_state.toggl_active_entry_json`) started on or before `evalDate` (prevents penalizing an active midnight-spanning session), AND
    4. No `pending` row in `toggl_quarantine` belongs to `evalDate` (pauses evaluation and surfaces a UI notice until quarantine is resolved).
  - Never penalizes active `todayIso`.
- **Graduated Penalty & Safe Floors:**
  - If `evalDate` is in `rest_days`, or covered by an active `Seclusion Leave Talisman`, or `tribulation.enabled === false`, or `actualMinutes >= daily_min_minutes`: record `status` as `'exempt_rest_day' | 'exempt_talisman' | 'exempt_disabled' | 'passed'` (`0` penalty).
  - Otherwise `shortfallRatio = clamp((daily_min_minutes - actualMinutes) / daily_min_minutes, 0, 1)`.
  - If `Inner Demon Ward` is armed in `active_effects_json.inner_demon_ward_active`, automatically halve `effectiveRatio = shortfallRatio * 0.5` and consume the ward atomically.
  - **Stones:** `stonePenalty = Math.min(account.stone_balance, Math.round(max_stone_penalty * effectiveRatio))` (clamped at `0`, zero negative debt).
  - **Qi:** `realmFloorQi = Math.round(currentRealm.base_qi_threshold * realm_pacing_scale)`; `qiPenalty = Math.min(Math.max(0, account.cumulative_qi - realmFloorQi), Math.round(max_qi_penalty * effectiveRatio))` (**never demotes Realm Rank**).
  - **Dao Heart Debuff:** `daoHeartDebuff = Math.round(max_dao_heart_debuff * effectiveRatio)` persisted on `account_state.dao_heart_tribulation_debuff` for `dao_heart_tribulation_date = todayIso`.
  - **Effective Dao Heart Formula (Pure & Non-Destructive to Mohasba):**
    - `effectiveDaoHeart = clamp(rawMohasbaScore - activeTribulationDebuff(todayIso) + activeIncenseBonus(todayIso), 0, 100)`.
    - Recomputes `dao_heart_bonus_pct` from `effectiveDaoHeart` (`computeDaoHeartBonusPct`) without altering any Mohasba sync rows.
- **UI Visibility:**
  - `SanctumView` shows a clear, motivating **Daily Tribulation Guard Bar** (`تقدم حد الخلوة اليومي: X / 120 د` or `يوم راحة معفى` / `محمي بتعويذة الإجازة`), plus an alert card if yesterday incurred a tribulation penalty (with a quick link to clear the Dao Heart debuff using `Heart-Calming Incense` in Shop).

## 5. Cultivation Pavilion Shop (`خزانة حبوب وكنوز الطائفة` — 10-Item RPG Catalog)
Purchased strictly with **Spirit Stones** via `POST /api/shop/pavilion/buy` → atomic `rpc_buy_pavilion_item` (idempotency-key protected, server-authoritative cost, rank check, daily/weekly/held caps). All 10 items have real mechanical effects and configurable `enabled`/`cost_stones` in `settings.pavilion`:

| # | Item ID | Arabic Name | Default Cost | Min Sect Rank | Cap | Mechanical Effect |
|---|---|---|---:|---|---|---|
| 1 | `qi_gathering_pill` | حبة جمع التشي | `25` | 1 (`تلميذ خارجي`) | `2/day` | Immediate `+120 Qi` |
| 2 | `meridian_elixir` | إكسير صفاء الميريديان | `35` | 1 | `1/day`, max `1` held | `+25%` Qi multiplier on next newly finalized Toggl block (`>= 15m` & ended after purchase) |
| 3 | `bottleneck_pill` | حبة كسر العنق الزجاجي | `60` | 2 (`تلميذ داخلي`) | `1/week`, max `1` held | Next `rpc_breakthrough` lowers min Dao Heart req by `-10` (floor `0`) & grants `+200` bonus Qi (logged in ledger) |
| 4 | `heart_calming_incense` | بخور صفاء القلب | `20` | 1 | `1/day` | Immediately clears `dao_heart_tribulation_debuff` to `0` AND grants `+8` Dao Heart score points (clamped `0..100`) for `todayIso` |
| 5 | `seclusion_leave_talisman` | تعويذة الإجازة المشروعة | `30` | 1 | `2/week` | Exempts `todayIso` from end-of-day tribulation penalty (cannot apply retroactively to yesterday) |
| 6 | `inner_demon_ward` | درع الشيطان الداخلي | `20` | 1 | max `1` held | Auto-consumes on next tribulation shortfall to halve (`50%`) all penalties |
| 7 | `extended_sandglass` | ساعة الرمل الممدودة | `25` | 1 | `1/day` | Expands `micro_break_grace_minutes` to `max(configured, 15)` for `todayIso` (server stitching + Chrome Extension HUD) |
| 8 | `sect_bounty_scroll` | لفيفة المهمة الإضافية | `20` | 1 | `1/day` | Unlocks `daily_bounty_sprint` (`45m` today → `+40` Essence, `+35` Contribution, `+30` Qi) for `todayIso` |
| 9 | `world_essence_crystal` | بلورة جوهر العالم | `30` | 1 | `3/day` | One-way conversion: `30` Stones → `+60 World Essence` (never reversible) |
| 10 | `dao_title_seal` | ختم اللقب المخصص | `80` | 3 (`تلميذ أساسي`) | One-time unlock | Unlocks equipping preset or custom Dao Title (max 40 chars) displayed on `SkyHero` & `BreakthroughModal` via `PATCH /api/account/title` |

- `ShopView.tsx` organizes into 3 clean sections: **1. خزانة حبوب وكنوز الطائفة (Cultivation Pavilion — 4 filterable category tabs + active buffs strip)**, **2. بوابة الرواية وباقات الفصول**, and **3. المكافآت المخصصة**.

## 6. Ceremonial Breakthrough, Dao Chronicle, 120-Day Heatmap & Stamina Badges
- `rpc_breakthrough`: records `breakthrough_chronicle`, awards `+50` World Essence & `+40` Sect Contribution per rank advanced, and consumes active `bottleneck_pill` (`-10` min Dao Heart + `+200` bonus Qi).
- `BreakthroughModal.tsx`: CSS/SVG meridian pulse (`prefers-reduced-motion` respected), seal stamp, active title display, and Essence/Contribution summary.
- `JourneyHeatmap.tsx`: 120-day grid (4 CSS theme token levels + breakthrough gold markers + tribulation indicator + interactive day summary).
- `StaminaBadgesGrid.tsx`: 12 auto-evaluated badges (`30m..4h`, Realm 13, Dao Heart >= 75%, 5 & 20 Sect missions claimed).
- `DaoChronicleSection.tsx`: chronological breakthrough archive.

## 7. Bundled Production Bug Fixes
- **Fix `ليس رقمًا` (`NaN`) in `SanctumView` Today's Blocks:** Use `net_qi` and `net_stones` from `seclusion_blocks` in `SeclusionBlockRow` and `SanctumView.tsx`, and harden `formatNumber` in `src/domain/i18n/ar.ts`.
- **Fix Past-Day Mohasba `QADAA_DONE` (`0.85` Multiplier) Reconciliation:** Verify `mohasba.medolingo.me/api/bootstrap` daily-log window (and pass/support 30-day lookback if parameterized) and update `planMohasbaReconciliation` (`src/domain/reconciliation.ts`) so `QADAA_DONE` rows within `30` days whose `updated_at` local date is `>= baselineDate` are reconciled (newly discovered `QADAA_DONE` rows resolve `settings_version` at `updated_at`; already-credited `QADAA_DONE` rows stay pinned to their stored `mohasba_sync_state.settings_version_id`), while normal `DONE` rows remain strictly bounded to the 7-day mutable window `>= effectiveFrom` so older normal rows are never double-credited or falsely reversed.

## 8. Acceptance Criteria
- Unit tests cover 9-bracket integral conservation (`516` Qi / `321` Stone), extension math parity, 30-day `QADAA_DONE` (`0.85` at `updated_at`), Tribulation graduated calculation + rest days + leave talisman + ward halving + realm-floor & zero-stone clamping + effective Dao Heart modifier, Pavilion 10-item validation/rank/limit logic, Sect missions & ranks, Cooling-Off on `sect.*_stones_reward`, 120-day heatmap, and 12 stamina badges.
- Chrome extension (`extensions/toggl-seclusion-hud/`) passes MV3 checks (real PNG icons, zero inline scripts/eval, stateless SW + `chrome.alarms`, live `Extended Sandglass` grace sync).
- Migration `0004_gamification_wave1.sql` applies cleanly to live Supabase without violating ADR-001 (`pg_safeupdate`) or breaking historical `settings_versions` parsing.
- `npm run typecheck`, `npm run test:unit`, targeted `eslint`, and `verify-theme-contrast.mjs` (`210/210`) all pass.
- Live VPS deployment verified over HTTPS (`/api/bootstrap`, `/api/hud/config`, `/api/sect/missions/claim`, `/api/shop/pavilion/buy`, `/api/account/title`, desktop & `360px` mobile parity).
