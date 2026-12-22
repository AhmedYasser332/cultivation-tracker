# Delta Specification: Gamification Wave 2

- **Track ID:** `lane3-gamification-wave2-inner-world`
- **Baseline Reference:** `docs/baseline/system-map.md`, `docs/baseline/invariants.md`, `docs/baseline/adrs/ADR-002-wave1-sect-economy-and-30m-curve.md`

---

## 1. Capability: Interactive Inner World (`inner-world`)

### FR-W2-01 — 6th Primary Navigation Tab (`العالم`)
- Add `'inner-world'` (`العالم`) to `SectionTab` in `AppShell` (desktop top nav + mobile bottom bar), positioned between `الطائفة` (`sect`) and `السجل` (`ledger`).
- Must preserve Desktop and `360px` mobile parity (`>= 44px` tap targets, zero horizontal overflow) and pass `scripts/verify-theme-contrast.mjs` (`210/210` WCAG AA across all 12 themes).

### FR-W2-02 — Halal Dual-Domain Cosmic Simulation (`src/domain/inner-world.ts`)
- Pure, deterministic domain module computing:
  1. **Primary Inner World (Qi Path):** Embryonic Dantian seed (`Ranks 1–6`), stabilized first continent/planet (`Rank 7 — التحول الملكي`), expanding through star systems (`Rank 9`), galaxies (`Rank 11`), and higher cosmic layers in harmony with Body Path (`plot.md §2.1`).
  2. **50 Trillion Cellular Worlds (Body Path):** Dormant before `Rank 13`; awakens at `Rank 13 (بناء الأساس)` and scales smoothly across `Calamity 1–9` (`Ranks 14–22`) until all `50 × 10^12` cells are awakened (`1 Central Universe + 9 Satellite Universes` per cell at `Rank 19`, up to `Omniverse` per cell at `Rank 22+`).
  3. **Cosmic Scale Readout:** Sentient Living Beings (`الكائنات الحية الواعية`), Awakened Cells (`X / 50 تريليون`), Inhabited Planets, Star Systems, Galaxies, Universes, Multiverses, Hyperverses, and Omniverses — filterable by Scope (`total` | `primary` | `cells`).
  4. **Custom Cultivation Cosmic Units:** `ألف` (`10^3`), `مليون` (`10^6`), `مليار` (`10^9`), `تريليون` (`10^12`), `مَجرّ` (`10^15`), `سَديم` (`10^18`), `فَلَك` (`10^21`), `مَدار` (`10^24`), `قُبّة` (`10^27`), `سَماء` (`10^30`), `نِطاق` (`10^33`), `عَرش` (`10^36`), `داو` (`10^39`), `أزَل` (`10^42`), `سَرمَد` (`10^45`), `مُطلَق` (`10^48`). Toggleable to scientific mode (`10^n`) and accompanied by an inline unit glossary drawer.
  5. **Cultivator Census Pyramid (`تعداد الصاقلين في عوالمك`):** Geometric pyramid of hosted cultivators strictly below the owner's current realm rank (`maxHostedRank = min(rank - 1, 38)`), showing Rank, Realm Name, Tier, Primary World Count, 50T Cells Count, and Total Count, highlighting the Apex Patriarch row.
  6. **Three-Path Equilibrium (`مثلث التوازن الثلاثي`):** Live scores (`0–100%`) for `Qi Path`, `Body Path (50T)`, and `Soul Path (Dao Heart)` plus harmonic balance `%`.
  7. **Strict Halal Lore Invariant (`plot.md §0`):** Zero occurrences of `خلق عوالم` / `خلق أرواح` / `خلق من عدم`. All copy uses `استضافة`, `محاكاة القوانين`, `إعادة تشكيل`, `تكاثر طبيعي`. Zero music/melodic audio.

### FR-W2-03 — 6 Upgradeable Landmarks, Hosting Capacity & Living Beings Yield (`فيض الأحياء`)
| Landmark ID | Arabic Name | Unlock Rank | Levels & Essence Costs | Capacity Mult / Lv | Direct Passive / Lv (Max) |
|---|---|---|---|---|---|
| `sanctuary_gardens` | جنائن الاستضافة والإسكان | 7 | `40, 85, 140, 220, 340` | `+0.45×` | `+2%` Sect Contribution (`+10%`) |
| `spirit_vein_nexus` | عروق التشي وشجرة الروح | 1 | `45, 90, 150, 240, 360` | `+0.25×` | `+0.5%` Toggl Qi (`+2.5%`) |
| `astral_law_observatory` | مرصد الأفلاك والقوانين | 1 | `55, 110, 180, 280, 420` | `+0.20×` | `+0.5%` Toggl Stones (`+2.5%`) |
| `soul_anchor_pavilion` | مرساة الروح (الصندوق الساكن) | 1 | `50, 100, 165, 250, 380` | `+0.15×` | `-3%` Tribulation Penalty (`-15%`) |
| `cellular_star_net` | شبكة النجوم الخلوية (50T) | 13 | `75, 140, 230, 350, 500` | `+0.40×` | `+4%` World Essence (`+20%`) |
| `law_equilibrium_dome` | قبة التوازن القانوني | 9 | `65, 130, 210, 320, 460` | `+0.20×` | `+1%` Dao Heart Cap (`+5%`, total `<= 25%`) |

- **Living Beings Yield (`فيض الأحياء`):** Scales logarithmically with total hosted sentient beings and `hostingMult`, strictly bounded so total combined passives NEVER exceed:
  - `total_qi_bonus_pct <= 8.0%` (`living <= 5.5%` + `struct <= 2.5%`)
  - `total_stones_bonus_pct <= 5.0%` (`living <= 2.5%` + `struct <= 2.5%`)
  - `total_essence_bonus_pct <= 30.0%` (`living <= 10.0%` + `struct <= 20.0%`)
  - `tribulation_relief_pct <= 15.0%`
  - `sect_contribution_bonus_pct <= 10.0%`
  - `dao_cap_bonus_pct <= 5.0%` (hard ceiling `max_dao_heart_bonus_pct + dao_cap_bonus_pct <= 25.0%`)
- **Upgrade Endpoint (`POST /api/inner-world/upgrade`):** Owner session + CSRF + `Idempotency-Key` → calls `rpc_upgrade_inner_world_landmark`.

### FR-W2-04 — Exclusive Breakthrough Foundation Gates & Re-Refinement
- **Rank 23 Gate — Fledgling 8-Color Spectrum (`طيف الناشئ 1–8`):**
  - Visually hidden (shown only as upcoming milestone info) below Rank 23.
  - Eligible color (`1..8`) is computed deterministically from 4 real productivity pillars (thresholds configurable in `settings.inner_world.foundation`):
    1. **Seclusion Depth (Toggl):** Longest verified block (`min`) + count of `>= 2h` blocks (target for Color 8: `>= 180m` PB OR `>= 10` blocks `>= 120m`).
    2. **Soul Clarity (Mohasba):** 7-day effective Dao Heart average (target for Color 8: `>= 82%`).
    3. **Inner World Foundation:** Total landmark levels across all 6 landmarks (target for Color 8: `>= 12 / 30`).
    4. **Patience & Condensation:** Surplus Qi above Rank 23 threshold (`>= 1,500 Qi` gives bonus tier credit).
  - Horizon Ceilings: `1 Red → 25`, `2 Orange → 26`, `3 Yellow → 27`, `4 Green → 28`, `5 Blue → 29`, `6 Indigo → 30`, `7 Violet → 31`, `8 Blood-Red → 39 (Full Horizon)`.
- **Rank 33 Gate — Immortal Potential (`إمكانية الخالد 1–9`, `plot.md §11`):**
  - Visually hidden below Rank 33. Breaking into Rank 33 requires `fledgling_color_level === 8` (when `foundation_gates_enabled = true`).
  - Eligible tier (`1..9`) computed from Three-Path maturity: longest block (`>= 210m` for Tier 9), 7-day Dao Heart avg (`>= 85%`), total landmark levels (`>= 22 / 30`), and zero penalized Tribulation days in last 7 days.
  - Horizon Ceilings: `1–3 → 33`, `4 → 34`, `5 → 35`, `6 → 36`, `7 → 37`, `8 → 38`, `9 → 39 (OPM)`.
- **Foundation Re-Refinement (`POST /api/inner-world/refine-foundation`):**
  - Allows raising an already-recorded `fledgling_color_level` (at Rank `>= 23`) or `immortal_potential_tier` (at Rank `>= 33`) up to the currently eligible level by spending `World Essence` (`150 × delta` for Fledgling, `250 × delta` for Immortal; configurable). Prevents permanent account lock while preserving prestige for clean first-try breakthroughs.
- **Per-Rank Visual Evolution & 3D Stage (`InnerWorld3DStage.tsx`):**
  - Every rank `1..39` produces a distinct visual change in the 3D sculpted meditating cultivator stage (aura rings, Dantian interior world/planets/galaxies/1+9 cosmos, meridian glow, 50T cellular constellation at Rank 13+, 8-color spectral tails at Rank 23+, 9-star crown arc at Rank 33+, breakthrough burst animations, weather/tribulation lightning).

---

## 2. Capability: Native Toggl Track Inline Header HUD (`toggl-hud-extension`)

### FR-W2-05 — Native Inline Header Docking & Auto Light/Dark Theme
- Replace the floating bottom-left dark card with an inline horizontal Shadow-DOM strip inserted directly below Toggl Track's subheader (`Today · <Day>` / `WEEK TOTAL` row) and above the project progress bar (with a slim top-dock fallback on non-Timer views).
- Auto-detect Toggl's Light vs Dark theme from computed background luminance (`L > 0.5 → Light`, else `Dark`) and apply native-matching surfaces, borders, and typography (`tabular-nums`, RTL Arabic).
- Show in one clean horizontal scannable row (wrapping gracefully on narrow viewports):
  - Resolved project pill + weight (`College Studying · ×2.4`)
  - Accurate stitched timer (`HH:MM:SS`) + 8 compact 30m checkpoint pills (`30د..4س`)
  - Current Qi multiplier (`×1.75`) + server-matched estimated `+Qi` & `+Stones`
  - Countdown to next jump (gold urgency highlight when `<= 10m`)
  - Daily Tribulation progress pill (`81 / 120د` or `مكتمل ✓` / `يوم راحة`)
  - Collapse/Expand & Reset Stitch controls.

### FR-W2-06 — Project Detection & Anti-Flicker Stitch Integrity
- **Project Resolution:** Inspect the active timer bar container only, strip leading bullet glyphs (`•`, `●`, `·`) and whitespace, and require an **exact case-insensitive normalized match** (never substring matching) against `hudConfig.toggl_projects` first, falling back to generic `aria-label`/`data-testid` project selectors.
- **Anti-Flicker Debounce:** Require `3` consecutive matching `running` ticks (`3s`) after page mount before emitting a state transition to the service worker, while keeping the displayed timer synced immediately to `rawStartMs`.
- **Overlap-Safe Stitching:** In `background/service-worker.js`, ignore `lastStopped` / `switchedInPlace` carryover whenever:
  - Previous recorded segment duration `< 10s`, OR
  - Same-timer DOM reload flicker is detected (`Math.abs(incomingRawStartMs - lastStopped.rawStartMs) < 5_000 || incomingRawStartMs < lastStopped.stoppedAtMs - 2_000`), tolerating `1–2s` local clock skew on genuine fast stop+restart micro-breaks while eliminating phantom carryover.

### FR-W2-07 — Extended `/api/hud/config` Contract
- Add read-only fields to `GET /api/hud/config` (`Cache-Control: private, no-store`):
  - `today_focus_minutes: number`
  - `tribulation_enabled: boolean`
  - `tribulation_daily_min_minutes: number`
  - `tribulation_is_rest_day: boolean`
  - `tribulation_leave_active: boolean`
  - `meridian_elixir_qi_cap: number`
  - `inner_world_qi_bonus_pct: number`
  - `inner_world_stones_bonus_pct: number`

---

## 3. Capability: Timestripe API v3 Sync Fix (`timestripe-sync`)

### FR-W2-08 — Done-Goals Filtering, Safe Pagination & Missing-Secret Diagnostics
- Load `activeVersion.config_json` and check `if (!cfg.timestripe.enabled) return ok` **FIRST** (before inspecting `!stored`) so an intentionally disabled Timestripe connector never emits false `needs_reconnect` errors.
- Only when `cfg.timestripe.enabled === true` and no encrypted secret exists in `connector_secrets`, `executeTimestripeSync` MUST return `{ status: 'needs_reconnect', fetchedCount: 0, qiDelta: 0, stoneDelta: 0, errorCode: 'TIMESTRIPE_SECRET_MISSING', errorMessage: '...' }` instead of silent `status: 'ok'` (`sync_runs.status` already permits `'needs_reconnect'`).
- Settings UI and Sync Diagnostics MUST surface a clear amber reconnect banner when `timestripe.enabled === true && !secrets.timestripe.connected`.
- Query `GET https://timestripe.com/api/v3/goals/?space_id=<id>&checked=true&limit=100&sort=-modified_datetime`.
- Normalize `data.next` safely using `resolveTimestripeNextUrl(rawNext, currentRequestUrl)`:
  - Resolve relative AND query-relative (`"?page=2"`) paths against the **current request URL** (`currentRequestUrl`, preserving `/api/v3/goals/`).
  - Strictly validate `url.hostname === 'timestripe.com'`, `url.port === ''`, `url.username === ''`, `url.password === ''`, `url.pathname.startsWith('/api/v3/')`, and `url.protocol === 'https:' || url.protocol === 'http:'` (upgrading `http:` → `https:` ONLY after host/port/userinfo validation; rejecting protocol-relative external hosts).
- Preserve existing 7-day Safe Reversal verification (`GET /api/v3/goals/{id}/`) for credited goals absent from `remoteIds`.

---

## 4. Capability: Empirical Economy & Logic Calibration (`economy-balance`)

### FR-W2-09 — Calibrated Defaults & Server Enforcement
- **Meridian Elixir (`meridian_elixir`):** Default cost `75` Stones (was `35`); bonus `×1.25` Qi strictly post-bonus capped at `+250 Qi` per block (`LEAST(cap, ROUND(normalQi * 0.25))`, configurable via `pavilion.meridian_elixir_qi_cap`, default `250`), enforced inside `internal.reconcile_toggl_blocks` (with per-block `elixir_qi_cap` pinning) AND mirrored identically in HUD / live companion estimates.
- **Daily Focus Tribulation (`tribulation`):** Default `max_stone_penalty = 50` (was `15`), `max_qi_penalty = 300` (was `120`), `max_dao_heart_debuff = 15` (was `10`), with Inner World `soul_anchor_pavilion` relief (`-3%/Lv`, max `-15%`) applied once inside `rpc_record_tribulation` before safe clamps (`stone_balance >= 0`, `cumulative_qi >= current_realm_floor`).
- **Pavilion Protection Prices:** `seclusion_leave_talisman` default cost `35` Stones (was `30`); `inner_demon_ward` remains `20` Stones.
- **Sect Ranks (`SECT_RANKS`):** `[0, 250, 750, 2400, 5500, 10000]` (was `[0, 250, 750, 1800, 3600, 6500]`).
- **Priority Project Mission (`daily_heavy_project`):** Configurable `sect.heavy_project_min_weight` defaulting to `2.0` (was hardcoded `1.5`).
- **Cooling-Off Parity:** Any loosening settings change — lowering any `pavilion.items.<id>.cost_stones`, raising `pavilion.meridian_elixir_qi_cap`, weakening `tribulation.*` (including adding any new `rest_days` element via set-difference so `[5] → [6]` day-swaps cannot bypass cooling-off), lowering `sect.heavy_project_min_weight`, disabling `inner_world.foundation_gates_enabled`, lowering `inner_world.foundation.*` eligibility thresholds, or lowering `inner_world.refine_cost_per_delta_*` — MUST route through the existing 24-hour cooling-off queue (`src/domain/cooling-off.ts`, supported natively by `internal.promote_due_pending_settings()`).
