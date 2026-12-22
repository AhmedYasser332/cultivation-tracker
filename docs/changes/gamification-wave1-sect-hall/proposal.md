# Proposal: Gamification Wave 1 — 30-Min Curve, Sect Hall, Tribulation Penalty & Cultivation Pavilion

## Problem & Motivation
While `cult.medolingo.me` accurately syncs Toggl, Timestripe, and Mohasba and gates novel chapters, the day-to-day interface still feels like a quiet analytics dashboard rather than a motivating cultivation journey with real stakes and RPG depth:
1. Seclusion brackets jump in 1-hour steps after the first hour (`1h -> 2h -> 3h -> 4h`), leaving long gaps without milestone feedback while training toward 3–4h continuous focus.
2. Active Toggl sessions are monitored on `track.toggl.com`, not `cult.medolingo.me`, so the user lacks live 30-minute jump prompts where they actually work.
3. Breakthroughs lack ceremonial presence and leave no persistent historical timeline (`Dao Chronicle`), and there is no daily/weekly mission loop, 120-day heatmap, or stamina badges.
4. There is no daily accountability penalty ("Sloth Tribulation") when verified Toggl focus falls below a daily minimum target.
5. The Shop (`المتجر`) only offers Novel chapter bundles and user-defined custom rewards — it lacks in-game Cultivation pills, talismans, shields, and relics to create strategic Spirit Stone trade-offs.

## Confirmed User Decisions
- **30-Minute Seclusion Curve:** Upgrade both calculation brackets and UI to 9 half-hour steps (`0.5h..4h + >4h taper`) conserving the exact 4h Qi (`516.0`) & Stone (`321.0`) integrals.
- **Toggl Track Chrome Extension (`extensions/toggl-seclusion-hud/`, MV3):** Shadow-DOM HUD inside `track.toggl.com` + cross-tab toolbar badge/popup + optional 10-min pre-milestone & milestone notifications, reading live DOM timer with **0 Toggl API calls**.
- **Sect Mission Hall (`قاعة الطائفة`) — Dedicated 5th Tab (`الطائفة`):** `طائفة الجبل الهادئ` (editable), 6 Sect Ranks (cumulative `Sect Contribution`), auto-tracked 3 Daily + 2 Weekly missions (+ optional Bounty Scroll bonus mission) rewarding `World Essence`, `Sect Contribution`, light `Qi`, and configurable `Spirit Stones` (`0` daily / `+10` weekly, protected by 24h Cooling-Off).
- **Daily Focus Tribulation (`محنة التقصير` — Sloth Penalty):**
  - Default daily Toggl minimum **`120` minutes** (configurable), evaluated **automatically on the just-closed yesterday only** (never active today, never days before baseline), with configurable weekly rest days (**Friday** default).
  - **Graduated shortfall scaling (`0%..100%`)** hitting all three meters with safe floors:
    - Stones up to **`-15`** (clamped at `0`, zero negative debt).
    - Qi up to **`-120`** (clamped at current realm floor — **never demotes Realm Rank**).
    - Dao Heart temporary **`-10` Inner Demon debuff** for the next logical day (clears automatically next day or immediately via Heart-Calming Incense, without corrupting Mohasba calculations).
- **Cultivation Pavilion Shop (`خزانة الطائفة` — 10-Item RPG Catalog):**
  - Purchased strictly with **Spirit Stones** (single clear currency creating a strategic Novel vs. Cultivation trade-off); rarer items unlock automatically via cumulative **Sect Rank** (Sect Contribution is never spent).
  - 10 functional items across 4 categories (Pills, Dao Heart & Penalty Shields, Seclusion/Sect Relics, Inner World/Prestige) with daily/weekly limits and configurable prices/toggles in Settings.
- **Bundled Production Bug Fixes:**
  - Fix `+ليس رقمًا Qi` / `+ليس رقمًا حجر` (`NaN`) in `SanctumView` Today's Blocks (`net_qi`/`net_stones`).
  - Fix past-day Mohasba `QADAA_DONE` (`0.85`) reconciliation: 30-day lookback gated by `updated_at >= baselineDate` and resolving `settings_version` at `updated_at`.

## Non-Goals
- Interactive Inner World canvas/buildings (deferred to Wave 2 after visual prototype selection).
- Any conversion from `World Essence` or `Sect Contribution` into real-world `Spirit Stones` (strictly forbidden invariant; Stone → Essence is strictly one-way).
- Musical/melodic audio (natural non-musical WAV sounds only, strictly opt-in).
