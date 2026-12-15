# Stage 2 — Requirements Specification (Functional, User Stories & NFRs)

**Status:** Draft (Combined Gate `stage_1_2` — Pending Approval)  
**Project:** Cultivation Tracker + `temp-novel` Server-Side Gate  
**Rigor / Risk Overlays:** `focused` · `external_dependencies`, `concurrency_inventory`  
**Last Updated:** 2026-12-15

---

## 1. Domain Model & Core Entities

- **Account (Single Owner):** Authenticated personal owner of the Cultivation Tracker instance.
- **LedgerEntry (Immutable Audit Record):** Every Qi, Spirit Stone, or Chapter Unlock Credit change is recorded as an append-only ledger entry with `(id, source, external_id, kind, qi_delta, stone_delta, credit_delta, effective_date, metadata_json, created_at)`. Current balances and cumulative Qi are derived from (or atomically materialized alongside) the ledger.
- **SeclusionBlock:** A deterministic logical focus session stitched from one or more consecutive Toggl Track time entries (or a Manual Quick Entry) separated by gaps `<= micro_break_grace_minutes`.
- **DaoHeartSnapshot:** Daily/rolling consistency index (`0–100%`) computed strictly from Mohasba actions configured with `Dao Heart` participation; produces a positive-only Qi bonus (`0%` to `+max_dao_heart_bonus_pct`).
- **RealmDefinition (39 Canonical Realms):** Ordered cultivation stages (`rank 1..39`, `tier`, `name_en`, `name_ar`, `qi_threshold`, `lore_summary`, `breakthrough_sign`, `fledgling_spectrum` metadata for Realm 23).
- **ShopItem & Redemption:** Built-in Chapter Unlock Bundles (`1`, `5`, `10` chapters) plus arbitrary user-defined personal rewards (`title`, `cost_stones`, `category`, `is_active`).
- **NovelGateConfig & ChapterUnlock:** Per-novel gate state keyed by `novel_slug` (default `"fantasy-simulator"`), storing `grandfathered_until_chapter`, `single_chapter_cost`, and permanent `unlocked_chapters(novel_slug, chapter_id, unlocked_at, payment_method)`.

---

## 2. Functional Requirements (`FR`)

### `FR-01` — Single-User Authentication & Credential Vault
- The Cultivation web app MUST require authentication (username/password login issuing a signed `HttpOnly`, `SameSite=Lax`, `Secure` session cookie) for all UI views and private API routes.
- All external integration secrets (**Toggl API token**, **Timestripe Read-Only API key**, **Mohasba Native Bearer token**, and **`CULTIVATION_GATE_SECRET`** shared with `temp-novel`) MUST be stored server-side encrypted at rest (authenticated encryption, e.g., AES-256-GCM with server env master key) and NEVER exposed back in full to browser responses (UI displays masked suffix + connection status + `Test Connection` button).

### `FR-02` — Toggl Track v9 Sync, Micro-Break Stitching & Super-Linear Seclusion Curve
- **Toggleable Connector & Hard Quota Budget:** User can enable/disable Toggl sync, enter API token, pick target Workspace, and trigger `Sync Now` (enforcing a 2-minute per-source cooldown) alongside scheduled background sync every `15` minutes (configurable `10–60` min). The Toggl HTTP client MUST enforce a **hard rolling-60-minute request budget (`max 12 requests / 60 min`)** shared across ALL Toggl endpoints (scheduled sync, `Sync Now`, project list refresh, and `Test Connection`). When `12/12` budget is spent, `Sync Now` / metadata refreshes are cleanly deferred/refused with a `nextAvailableAt` countdown in UI — mathematically guaranteeing `< 15 req/hr` headroom below Toggl's 30 req/hr Free quota.
- **Per-Project Multiplier Configuration:** Sync caches Toggl projects (24h TTL + manual refresh). User assigns each project a numeric weight $w_p \ge 0$ (default `1.0`; e.g., Deep Work `1.5`, Study `1.2`, Admin `0.8`, Break/Excluded `0.0`). Entries on projects with `w_p = 0.0` are excluded prior to overlap resolution and stitching. To prevent 4h Deep Work from collapsing the work-to-reading ratio, Spirit Stone calculations apply `effective_stone_weight_i = min(w_p_i, stone_project_weight_cap)` **per entry/segment BEFORE duration-weighted averaging** (default `stone_project_weight_cap = 1.25`, configurable in Settings), while Qi always uses full `w_p_i`.
- **Micro-Break Session Stitching (Stamina Training Engine):**
  - Only **completed** Toggl entries (`duration > 0` and non-null `stop`) are eligible; currently running timers are shown in a read-only "Active Seclusion" indicator without crediting until stopped.
  - **Pre-Stitch Filtering & Quarantine Handling:** Exclude `w_p = 0.0` entries, frozen constituent `entry.id`s, and any **Pending** or **Dismissed** quarantined entries (`> quarantine_threshold_minutes`). For **Cap & Approve** entries, set `effective_stop = start + capped_duration` (never raw `stop`) so a capped 10h entry cannot stitch to an evening entry hours later.
  - **Step 1 — Overlap Resolution (Non-Overlapping Timeline First):** Before stitching, resolve all chronologically overlapping intervals across eligible entries into a clean, non-overlapping sequence of `(start, stop, project_id, w_p, source_entry_id)` segments by attributing any overlapped second deterministically to the entry with the **higher `w_p`** (tie-break: earlier `start`, then smaller `entry.id`). *(This deterministically resolves nested different-project entries under `same_project`: an inner lower-weight `Admin` entry contained inside `Deep Work` is absorbed and does NOT split the block; an inner higher-weight entry wins its interval and cleanly splits `same_project`.)*
  - **Step 2 — Unified Stream Stitching:** Sort resolved non-overlapping segments chronologically by `(start ASC, source_entry_id ASC)`. Consecutive segments stitch into one **Seclusion Block** when:
    1. Gap `next.start - prev.stop <= micro_break_grace_minutes` (default **`7` minutes** — covers a 5-min stretch break + 2-min buffer; configurable `0–15` min).
    2. Context rule matches the effective settings version for that block: default **`same_project`** (an intervening eligible segment from a different project breaks the chain), configurable to **`any_eligible_project`**.
  - **Gap time is NEVER counted as work time.** Active block duration $D$ is computed in fractional minutes (`total_deduplicated_active_seconds / 60`) before final rounding.
- **Contiguous Half-Open Piecewise Marginal Super-Linear Curve (Configurable Defaults):**
  - Base rates before duration-weighted segment multiplier (`avg_qi_w` = duration-weighted average of `w_p_i`; `avg_stone_w` = duration-weighted average of `min(w_p_i, stone_project_weight_cap)`):
    - **Base Qi rate:** `1.5 Qi / min` (`90 Qi / hr` linear baseline)
    - **Base Spirit Stone rate:** `1.0 Spirit Stone / min` (`60 Stones / hr` linear baseline)
  - Contiguous half-open brackets $[a_k, b_k)$ applied to continuous active block duration $D$ (minutes), where minutes in bracket $k$ = $\max(0, \min(D, b_k) - a_k)$ and total = $\text{round}(\text{weight} \cdot \text{baseRate} \cdot \sum (\text{mins}_k \cdot m_k))$:

| Continuous Block Bracket $[a, b)$ | Qi Marginal Multiplier | Spirit Stone Marginal Multiplier | Cumulative Qi at End (`w_p = 1.0`) | Cumulative Stones at End (`w_p = 1.0`) | Approx. Reading Earned (`12 Stones/ch`, `w_p = 1.0`) |
| :--- | :---: | :---: | :---: | :---: | :--- |
| `[0, 30)` min (Warm-Up) | `×0.70` | `×0.50` | **32 Qi** | **15 Stones** | `1.25 ch` (~5 min) |
| `[30, 60)` min (Entering Flow) | `×1.30` | `×1.20` | **90 Qi** *(2.81× of 30m)* | **51 Stones** *(3.40× of 30m)* | `4.25 ch` (~17 min · `3.5:1`) |
| `[60, 120)` min (Deep Seclusion) | `×1.90` | `×1.35` | **261 Qi** *(2.90× of 60m)* | **132 Stones** *(2.59× of 60m)* | `11.0 ch` (~44 min · `2.7:1`) |
| `[120, 180)` min (Iron Focus) | `×2.50` | `×1.50` | **486 Qi** | **222 Stones** | `18.5 ch` (~74 min · `2.4:1`) |
| `[180, 240)` min (Apex 4h One-Shot) | `×3.20` | `×1.65` | **774 Qi** | **321 Stones** | `26.75 ch` (~107 min · `2.25:1`) |
| `[240, ∞)` min (Anti-Burnout Taper) | `×1.00` | `×0.80` | Linear above 4h | Tapered above 4h | Tapered above 4h |

  - *Economy check:* `60m` earns `2.81×` Qi and `3.40×` Stones vs `30m`; `120m` earns `2.90×` Qi and `2.59×` Stones vs `60m`; and even a 4h Deep Work block (`w_p = 1.5`, per-entry Stone cap `1.25`) earns `1,161 Qi` and `401 Stones` (~33–40 chapters = ~2.2–2.6h reading vs 4h peak focus), preserving behavioral discipline while massively rewarding stamina progression.
- **Effective-Dated Settings Versions & Deterministic Waterline Reconciliation (Zero Double-Credit / Zero Wipeout / Zero Prospective-vs-Reconcile Conflict):**
  - **Initial Sync Baseline:** On first-ever Toggl connection, record `toggl_baseline_connected_at` (defaults to `now`, with an optional setup toggle to set it to `start_of_day(now)` to import today's sessions) so historical entries from the prior 7 days do NOT flood Day-1 Qi/Stones and violate the clean Realm 1 start.
  - **Effective-Dated Settings Versions:** Persist economic & structural Toggl settings (`micro_break_grace_minutes`, `context_rule`, `quarantine_threshold_minutes`, project `w_p`, `stone_project_weight_cap`, and curve brackets) as append-only rows in `settings_versions(id, effective_from, config_json)`. Each candidate block is evaluated strictly under the `settings_version` in force at `block.start`. Consequently, editing a project weight or grace window stays **100% prospective** WITHOUT freezing recent blocks or disabling 7-day forgotten-timer reconciliation!
  - Define reconciliation waterline `reconcile_from = max(start_of_day(now - 7 days), toggl_baseline_connected_at)` in user's `iana_timezone`.
  - **Age-Only Freeze Rule (`block.end < reconcile_from`):** Previously persisted blocks with **`block.end < reconcile_from`** are **frozen** (never modified or reversed by aging out of the 7-day window). All constituent `entry.id`s belonging to frozen blocks are **excluded prior to overlap resolution and stitching** so a mutable block in `[reconcile_from, now]` can NEVER be retroactively swallowed by a frozen block.
  - Fetch Toggl entries starting from `reconcile_from - 24 hours` (clamped at `toggl_baseline_connected_at`) strictly to capture any mutable block that started slightly before `reconcile_from` while ending `>= reconcile_from`. **Explicit Lookback Drop Rule:** Any newly reconstructed block whose `block.end < reconcile_from` (purely from lookback entries and never previously persisted) MUST be dropped without crediting.
  - **Deterministic Block Key & Snapshot Inheritance:** Define `block_key = min(constituent_entry_id)` (since Toggl numeric IDs strictly increase, backfilling an earlier-timestamp entry never changes an existing block's `min(entry.id)`). If a `block_key` changes or multiple previously persisted blocks merge (e.g., the smallest-ID entry was deleted in Toggl, or a gap-filling entry merges two prior blocks), the successor block MUST **inherit its predecessor(s)' snapshotted `dao_heart_bonus_pct`** (taking `max(predecessor_bonuses)` when multiple blocks merge) so merges/re-keys NEVER claw back Qi bonus!
  - **Set-Diff Reconciliation on Mutable Blocks (`block.end >= reconcile_from`):** Compare the freshly computed set of active mutable blocks against all previously persisted non-frozen blocks:
    - Modified or newly stitched block: post exact delta (`new_reward - net_credited_for_block`).
    - Vanished `block_key` (e.g., entry deleted in Toggl, entry reassigned in Toggl to a `w_p = 0` project, or two prior mutable blocks merged into one under the smaller `block_key`): post an exact reversal entry bringing that vanished `block_key`'s net credit to `0` in the same ACID transaction as the merged/new block!
- **Suspicious Entry Quarantine (Forgotten Timer Guard):**
  - Any single raw Toggl entry exceeding `quarantine_threshold_minutes` (default **`360 min` = 6 hours**, configurable) MUST NOT be auto-credited; it enters a **Pending Review Inbox** where the user can either **Approve** (credit normally), **Cap & Approve** (credit with `effective_stop = start + capped_duration`), or **Dismiss** (exclude permanently).
  - **Late Quarantine Resolution Rule:** If the user Approves or Caps a quarantined entry whose `effective_stop < reconcile_from` (aged past 7 days while pending in Inbox), credit it as an explicit standalone **frozen** block exempt from rolling set-diff so it never deadlocks or gets immediately reversed.

### `FR-03` — Timestripe API v3 Sync & Milestone Completion Bonuses
- **Toggleable Connector:** User provides a Read-Only Personal API Key (`Authorization: Bearer <key>`) and selects target Space(s) (e.g., `"دنيا"`). Polls on the same 15-min schedule + `Sync Now`.
- **Clean Separation from Toggl (No Double-Counting):**
  - By default, completing a Timestripe goal awards a **Completion Bonus** based on its `horizon` (configurable defaults):
    - `day`: **`+25 Qi`, `+6 Spirit Stones`**
    - `week`: **`+120 Qi`, `+30 Spirit Stones`**
    - `month`: **`+400 Qi`, `+100 Spirit Stones`**
    - `quarter`: **`+900 Qi`, `+200 Spirit Stones`**
    - `year`: **`+2,000 Qi`, `+400 Spirit Stones`**
    - `null` / board-only goal: **`+20 Qi`, `+5 Spirit Stones`**
  - **Explicit Independent Duration-Name Parsing Fallback:** `parse_timestripe_durations` is an **explicit independent boolean toggle** (default **`false`**) — NEVER implicitly auto-enabled when Toggl is transiently paused/toggled off. When explicitly enabled by the user, the engine may parse duration suffixes in `goal.name` (`20 mins`, `1.5 hours`, `2 hours`) using a configurable fallback rate.
- **Mandatory Uncheck Reconciliation & Pagination Safety (No False Clawbacks):**
  - Because Timestripe's `GET /events/` emits `GOAL_DONE` on check but emits **no event on uncheck**, every sync MUST exhaust pagination (`next` cursor) across `GET /goals/?space_id=...` for selected spaces.
  - Ledger keys completions by `(source='timestripe', external_id=goal.id)` and anchors the 7-day reconciliation window strictly to **`first_credited_at >= now - 7 days`**.
  - **Safe Reversal Rule:** Within the 7-day window, reverse a previously credited goal ONLY when (a) the paginated list returns the goal with `checked === false`, OR (b) if the goal is absent from the paginated list, an explicit follow-up lookup `GET /goals/{id}` confirms `404 Not Found` (or `checked === false`). Never claw back credits solely due to partial pagination or list filtering!
  - Re-checking after reversal restores only the net delta (`0` net gain from check/uncheck cycling).
  - **Initial Sync Baseline (No Retroactive Flood):** On first-ever Timestripe connection, already-completed historical goals prior to `baseline_connected_at` are recorded as pre-existing baseline (`0` reward) unless the user explicitly imports today's completed goals.

### `FR-04` — Mohasba Sync, Per-Action Custom Rules & Positive-Only Dao Heart
- **Toggleable Connector & Full-Window Deletion-Safe Sync:** Connects server-to-server to the user's Mohasba instance (e.g., `https://mohasba.medolingo.me`) via Native Bearer Device Token (`POST /api/auth/native/login` during setup → stores only the resulting `mhs_dt_*` device token encrypted at rest, NEVER stores the user's Mohasba password!). Because Mohasba's `?since=` filters by `updated_at` and hard-deletes rows without tombstones (e.g., on action deletion or workspace reset), every reconciliation MUST fetch the **full active window** via `GET /api/bootstrap` (without `since`, returning the 90-day `daily_logs` window) and set-diff on `(action_id, log_date)` so deleted rows reverse credited points and score `0.0` (`MISSED`) in Dao Heart cleanly (`?since=` may be used strictly as a cheap change-hint only).
- **Per-Action Granular Configuration UI:**
  - Cultivation automatically pulls all active `periods` (`TIME_BOUND` and `DAILY_GROUP`) and `actions` from Mohasba.
  - For **every individual action**, the user configures its mode:
    - `OFF` — ignored completely.
    - `DAO_HEART_ONLY` — contributes to the rolling **Dao Heart** stability score only (default for `TIME_BOUND` worship actions to protect sincerity and avoid turning prayers into coins).
    - `QI_ONLY` — contributes to Dao Heart (optional) and awards configurable base `Qi` (default `0` Spirit Stones).
    - `QI_AND_STONES` — awards configurable base `Qi` and `Spirit Stones` (default suggestion for `DAILY_GROUP` personal habits, fully editable per action).
  - Respects Mohasba's exact cell scoring (`src/domain/analytics.ts`): `DONE = 1.0`, `QADAA_DONE = 0.85`, `PERCENT = percent_value / 100`, `MISSED = 0.0`, `DISABLED` = excluded from denominator.
- **Initial Sync Baseline (Clean Day-1 Start + Warm Dao Heart):**
  - On first-ever Mohasba connection, record `mohasba_baseline_date` (default = Mohasba's current logical date, with optional setup toggle to exclude today until tomorrow). **Qi and Spirit Stone ledger credits** from `QI_ONLY` / `QI_AND_STONES` actions are restricted strictly to `log_date >= mohasba_baseline_date` (zero retroactive 7-day flood), while the prior 7 completed Mohasba logical days are still read **read-only** to warm `dao_heart_score` immediately from Day 1.
- **Positive-Only Dao Heart Bonus (Zero Morning Bias, Zero Unlogged-Cell Exploit & Zero Retroactive Clawback):**
  - `dao_heart_score` (`0–100%`) is computed strictly over the **7 completed Mohasba logical days strictly prior to Mohasba's current logical day** (honoring Mohasba's own `rollover_mode` — Fajr or Midnight — and `iana_timezone` from `/api/bootstrap` settings, so neither morning periods nor `00:00–Fajr` active days are ever graded prematurely!).
  - **Strict Denominator & Unlogged-Cell Rule:** The denominator includes **every active, non-`DISABLED` `(action, logical_day)` slot** across all Dao-Heart-enabled actions during those 7 completed logical days (respecting each action's `active_from`, `archived_at`, and `disabled_days_schedule`). Any slot with an absent/unlogged row is scored as **`0.0` (`MISSED`)** so skipping 6 days cannot inflate Dao Heart to 100%. If `denominator === 0` (no Dao-Heart-enabled actions), `dao_heart_score = 0%` (never `NaN`).
  - Exact linear formula (with Settings validation enforcing `0 <= dao_heart_floor < 100` and `0 <= max_dao_heart_bonus_pct <= 50`):
    - If `dao_heart_score <= dao_heart_floor` (default `50%`): `dao_heart_bonus_pct = 0%`.
    - Else: `dao_heart_bonus_pct = ((dao_heart_score - dao_heart_floor) / (100 - dao_heart_floor)) * max_dao_heart_bonus_pct` (default `max_dao_heart_bonus_pct = 20%`).
  - **Immutable Bonus Snapshot:** `dao_heart_bonus_pct` is snapshotted onto each Seclusion Block, Timestripe completion, and Manual focus session at **first credit** and remains immutable across subsequent stitches or edits (guaranteeing a later dip in Dao Heart can NEVER retroactively claw back previously awarded Qi!).
  - **Hard Sincerity Invariant:** Dao Heart NEVER deducts Spirit Stones, NEVER applies negative Qi penalties, and NEVER locks/revokes already unlocked novel chapters.
- **Reconciliation:** Keyed by `(source='mohasba', external_id="{action_id}:{log_date}")` for `log_date >= max(current_logical_day - 7d, mohasba_baseline_date)`; full-window set-diff detects edits (`PERCENT 50% → DONE`, `DONE → MISSED`) AND hard deletions (absent `(action_id, log_date)` cells), posting exact delta or reversal adjustments.

### `FR-05` — Manual Quick Entry Fallback (With Self-Bypass Stone Cap)
- User can manually log an off-tracker **Focus Session** (duration minutes, label, optional project multiplier, date; passes through the same Seclusion curve & cap) or **Custom Milestone** (title, Qi, Spirit Stones, note).
- **Explicit Semantics & Anti-Self-Bypass Cap:**
  - Manual focus sessions are **standalone** (never stitched with Toggl entries).
  - Manual focus sessions receive the active `dao_heart_bonus_pct` snapshot on Qi (same as Toggl).
  - **Hard Daily Manual Spirit Stone Cap:** Across all `source='manual'` entries on a given `effective_date` (`iana_timezone`), total credited Spirit Stones MUST NOT exceed **`manual_daily_stone_cap`** (default **`24 Spirit Stones / day`** = 2 emergency chapters/day; excess Qi still credits normally!).
  - Every manual entry is tagged `source='manual'` in the ledger, can be voided (posting a transparent reversal entry), and Seclusion analytics distinguish **Verified Toggl Personal Best** from **Overall Personal Best**.

### `FR-06` — Ledger Integrity, Balance & Debt Transparency
- All Qi, Spirit Stones, and Chapter Unlock Credit changes MUST be persisted as append-only ledger rows inside ACID database transactions.
- **Atomic Spend Guard:** Purchasing a shop item, chapter bundle, or direct chapter unlock MUST execute in an atomic conditional transaction (`balance >= cost`) preventing double-spend across simultaneous desktop/mobile taps.
- **Reconciliation Debt Handling (No Credit-Bypass Loophole):** If a user spends Spirit Stones (including buying `Chapter Unlock Credits`) earned from a Toggl/Timestripe item and *later* deletes/unchecks that item during the 7-day reconciliation window, the reversal entry is still posted accurately; if `stone_balance < 0`, **ALL** spending — including spending previously purchased `Chapter Unlock Credits` and redeeming custom shop items — is blocked (`402 { error: 'RECONCILIATION_DEBT', stoneBalance, creditBalance }`) until `stone_balance >= 0` is earned back (displaying a clear "Reconciliation Debt" notice — zero silent balance corruption or debt-bypass exploits).

### `FR-07` — Canonical 39-Realm Progression (`plot.md`), 4-Month Curve & Breakthroughs
- **Hard Halal / Aqeedah Invariant (`plot.md` §0):** All realm names, descriptions, lore blurbs, and shop labels MUST be strictly Islamic-compliant (no divine claims, no shirk, no gambling, no alcohol, no "creating souls/worlds from nothing").
- **4-Month Stamina-Ramped Pacing Basis:** Realms 1–39 (`0 → 120,000 Qi`) are calibrated to a progressive focus ramp rather than flat Day-1 stamina:
  - *Month 1 (`~500–650 Qi/day`, 30–60m baseline blocks + Timestripe + Mohasba):* Rapid early breakthroughs (every `0.5–2 days` through early Mortal realms) reaching `Absolute Mortal Peak` / `Foundation Building` (`14,300–16,800 Qi`).
  - *Month 2 (`~850–1,000 Qi/day`, progressing to 90–120m blocks):* Conquering the `9 Great Calamities` (`19,500–44,700 Qi`, ~1 breakthrough every `3–4 days`).
  - *Months 3–4 (`~1,100–1,400 Qi/day`, sustaining 2–4h Seclusion blocks):* Ascending `Pseudo-Immortal` (`48,300–85,200 Qi`) and the `7 Immortal Realms` to **`OPM`** (`120,000 Qi`, ~1 breakthrough every `3–5 days`). *(All thresholds scale proportionally via `realm_pacing_scale` in Settings if the user prefers faster or slower pacing.)*

| # | Tier | English Name | Arabic Name | Cumulative Qi | Step Delta |
| :-: | :--- | :--- | :--- | --: | --: |
| 1 | Mortal Realms | Condensing Pulse | تكثيف النبض | `0` | — |
| 2 | Mortal Realms | Houtian | هوتيان | `300` | `+300` |
| 3 | Mortal Realms | Xiantian | زيانتيان | `800` | `+500` |
| 4 | Mortal Realms | Revolving Core | الجوهر الدوار | `1,500` | `+700` |
| 5 | Mortal Realms | Life Destruction | تدمير الحياة | `2,400` | `+900` |
| 6 | Mortal Realms | Royal Sea | البحر الملكي | `3,500` | `+1,100` |
| 7 | Mortal Realms | Royal Transformation | التحول الملكي | `4,800` | `+1,300` |
| 8 | Mortal Realms | Royal Lord | اللورد الملكي | `6,300` | `+1,500` |
| 9 | Mortal Realms | World King | سيد العالم | `8,000` | `+1,700` |
| 10 | Mortal Realms | Empyrean | امبريان | `9,900` | `+1,900` |
| 11 | Mortal Realms | True Sovereign | عاهل حقيقي | `12,000` | `+2,100` |
| 12 | Mortal Realms | Absolute Mortal Peak | الذروة الفانية المطلقة | `14,300` | `+2,300` |
| 13 | Foundation | Foundation Building | بناء الأساس | `16,800` | `+2,500` |
| 14 | Great Calamities | 1st Great Calamity — World Seed | الكارثة 1 — بذرة العالم | `19,500` | `+2,700` |
| 15 | Great Calamities | 2nd Great Calamity — Solar System | الكارثة 2 — المنظومة | `22,300` | `+2,800` |
| 16 | Great Calamities | 3rd Great Calamity — Sea of Systems | الكارثة 3 — بحر المنظومات | `25,200` | `+2,900` |
| 17 | Great Calamities | 4th Great Calamity — Galaxy | الكارثة 4 — المجرة | `28,200` | `+3,000` |
| 18 | Great Calamities | 5th Great Calamity — Galactic Clusters | الكارثة 5 — العناقيد | `31,300` | `+3,100` |
| 19 | Great Calamities | 6th Great Calamity — Universe | الكارثة 6 — الكون | `34,500` | `+3,200` |
| 20 | Great Calamities | 7th Great Calamity — Multiverse | الكارثة 7 — المالتي-فيرس | `37,800` | `+3,300` |
| 21 | Great Calamities | 8th Great Calamity — Hyperverse | الكارثة 8 — الهايبر-فيرس | `41,200` | `+3,400` |
| 22 | Great Calamities | 9th Great Calamity — Omniverse | الكارثة 9 — الأومني-فيرس | `44,700` | `+3,500` |
| 23 | Pseudo-Immortal | Fledgling *(8-Color Spectrum)* | الناشئ *(طيف الألوان)* | `48,300` | `+3,600` |
| 24 | Pseudo-Immortal | Beginner | المبتدئ | `52,000` | `+3,700` |
| 25 | Pseudo-Immortal | True | الحقيقي | `55,800` | `+3,800` |
| 26 | Pseudo-Immortal | Soul | الروح | `59,700` | `+3,900` |
| 27 | Pseudo-Immortal | Earth | الأرض | `63,700` | `+4,000` |
| 28 | Pseudo-Immortal | Heaven | السماء | `67,800` | `+4,100` |
| 29 | Pseudo-Immortal | Emperor | الإمبراطور | `72,000` | `+4,200` |
| 30 | Pseudo-Immortal | Tyrant | الطاغية | `76,300` | `+4,300` |
| 31 | Pseudo-Immortal | Sovereign | السيادة | `80,700` | `+4,400` |
| 32 | Pseudo-Immortal | Half-Immortal | نصف خالد | `85,200` | `+4,500` |
| 33 | Immortal Realms | Immortal | خالد | `89,800` | `+4,600` |
| 34 | Immortal Realms | Celestial Immortal | خالد سماوي | `94,500` | `+4,700` |
| 35 | Immortal Realms | Immortal King | خالد ملكي | `99,300` | `+4,800` |
| 36 | Immortal Realms | Immortal Monarch | خالد مونارك | `104,200` | `+4,900` |
| 37 | Immortal Realms | Immortal Emperor | خالد إمبراطور | `109,200` | `+5,000` |
| 38 | Immortal Realms | Immortal Supreme | خالد سوبريم | `114,400` | `+5,200` |
| 39 | Immortal Realms | OPM — One Perfect Man | المرتبة الأسطورية (OPM) | `120,000` | `+5,600` |

- **8-Color Fledgling Spectrum Visual Milestone (Realm 23 → 24):** While in Realm 23 (`Fledgling`), the progress bar visibly shifts through the 8 canonical spectrum stages from `plot.md` §6 (`Red → Orange → Yellow → Green → Blue → Indigo → Violet → Blood-Red`).
- **Breakthrough Ritual (`Bottleneck Reached`) & Non-Demotion Invariant:**
  - Excess Qi above the current realm's next threshold continues accumulating (never wasted!), while `current_realm_rank` stays at `Bottleneck Reached` until the user clicks **Attempt Breakthrough** (which plays a crisp visual breakthrough celebration + optional natural non-musical sound).
  - Optional toggle in Settings: `require_dao_heart_for_breakthrough` (default `false`; if enabled, requires `dao_heart_score >= min_breakthrough_dao_heart`, e.g., `60%`).
  - If excess Qi crosses multiple thresholds, clicking Breakthrough advances one realm at a time (or offers "Break Through All Pending Realms") so the user never misses a milestone.
  - **Non-Demotion Invariant:** `current_realm_rank` NEVER demotes if a 7-day reconciliation reversal or a `realm_pacing_scale` increase drops `cumulative_qi` below the current realm's threshold; instead, the realm progress bar floors cleanly at `0%` and displays a transparent `Qi Deficit` badge until earned back.

### `FR-08` — Spirit Pavilion Shop & Chapter Unlock Credits
- **Built-In Novel Chapter Bundles (Defaults, All Editable):**
  - **1 Chapter Unlock Credit** (or direct single-chapter unlock): **`12 Spirit Stones`**
  - **5-Chapter Bundle:** **`55 Spirit Stones`** (`+5 Chapter Unlock Credits`)
  - **10-Chapter Bundle:** **`100 Spirit Stones`** (`+10 Chapter Unlock Credits`)
- **Custom Personal Rewards CRUD:** User can create, edit, archive, and redeem arbitrary custom real-world reward items (name, description, cost in Spirit Stones, optional cooldown) so future time-sinks can be added without code changes.
- **Mandatory Scoped `Idempotency-Key` on ALL Spend Operations:** Every state-changing spend endpoint (`POST /api/shop/purchase`, `POST /api/shop/custom/{itemId}/redeem`, `POST /api/v1/gate/bundles/{bundleId}/purchase`, and `POST /api/v1/gate/novels/{novelSlug}/chapters/{chapterId}/unlock`) MUST require an `Idempotency-Key` header persisted with `(route, request_params_hash)` and response replay (24h TTL). Reusing an existing `Idempotency-Key` with a different route or payload MUST be rejected with `422 IDEMPOTENCY_KEY_REUSE_MISMATCH`.
- **Direct Unlock from Cultivation Shop:** User can also unlock a specific next locked chapter for `fantasy-simulator` directly from the Spirit Pavilion, or buy Credits to spend seamlessly inside `temp-novel`.

### `FR-09` — Scoped External Gate & Private Chapter Content REST API (`/api/v1/gate/*`)
- Exposes authenticated server-to-server endpoints (protected by `Authorization: Bearer <CULTIVATION_GATE_SECRET>` using constant-time comparison):
  - `GET /api/v1/gate/novels/{novelSlug}/state` — returns `{ grandfatheredUntil, unlockedChapters, singleChapterCost, stoneBalance, creditBalance, bundles, stateVersion }` (enables `ChaptersList` badges and client preload checks without bursting the VPS).
  - `GET /api/v1/gate/novels/{novelSlug}/chapters` — returns the dynamic chapter index manifest (`id, title, fullTitle, hasSummary, hasJuice, prevId, nextId`) stored privately on the Cultivation VPS.
  - `GET /api/v1/gate/novels/{novelSlug}/chapters/{chapterId}/content` — **1-Hop Combined Gate + Content Endpoint:** verifies unlock state (`grandfathered` or in `unlocked_chapters`); if unlocked, returns `200` with full `{ id, title, fullTitle, content, summary, juice, prevId, nextId }`; if locked, returns `403 { locked: true, chapterId, title, singleChapterCost, stoneBalance, creditBalance, bundles }` with **zero** content/summary/juice text!
  - `POST /api/v1/gate/novels/{novelSlug}/chapters/upload` — authenticated publisher endpoint used by `temp-novel`'s deploy / `watch.js` script to push chapter payloads & regenerate the manifest directly onto the Cultivation VPS with **zero Cloudflare KV writes**.
  - `POST /api/v1/gate/novels/{novelSlug}/chapters/{chapterId}/unlock` — race-safe, idempotent atomic unlock (requires scoped `Idempotency-Key` header):
    - Inside ONE ACID transaction:
      1. If `chapterId <= grandfatheredUntil`: return `200 { unlocked: true, alreadyUnlocked: true, charged: 0, ... }`.
      2. Execute `INSERT INTO unlocked_chapters (novel_slug, chapter_id, ...) VALUES (...) ON CONFLICT DO NOTHING` **FIRST**. If `rows_affected === 0` (already unlocked — including by a simultaneous request with a *different* `Idempotency-Key` from a second device!): commit/return `200 { unlocked: true, alreadyUnlocked: true, charged: 0, ... }` with **zero debit**!
      3. Only when `rows_affected === 1`: verify `stoneBalance >= 0` (else roll back & return `402 { error: 'RECONCILIATION_DEBT', stoneBalance, creditBalance }`); then atomically debit `1 Credit` if `creditBalance >= 1`, else debit `singleChapterCost` Spirit Stones if `stoneBalance >= singleChapterCost`, else roll back & return `402 { error: 'INSUFFICIENT_FUNDS', requiredStones, stoneBalance, creditBalance }`.
      4. Optionally return the unlocked chapter payload in the same response so `temp-novel` renders immediately with zero extra round-trip!
  - `POST /api/v1/gate/bundles/{bundleId}/purchase` — idempotent atomic bundle purchase (requires scoped `Idempotency-Key` header; requires `stoneBalance >= bundleCost`, implicitly enforcing `stoneBalance >= 0`) allowing buying a 5-chapter or 10-chapter bundle directly from `temp-novel`'s lock gate card!

### `FR-10` — `temp-novel` Server-Side Gate & `no game` UX Upgrade
- **Zero Static Content Leaks & Zero Cloudflare KV Quota Contention (VPS-Hosted Private Chapter Store):**
  - Build pipeline MUST NOT emit chapter text or summaries into `out/chapter/*.html`, RSC `.txt` files, `out/chapters/*.json`, or `out/summaries.json`.
  - Because Cloudflare KV Free Tier's 1,000 writes/day limit is **account-wide shared** with the user's live production landing page (`medolingo.me` / `MEDO_KV` running a `*/5` min leads cron), chapter payloads and the dynamic manifest MUST NOT be stored in Cloudflare KV. Instead, all chapter payloads (`{ id, title, fullTitle, content, summary, juice, hasSummary, hasJuice, prevId, nextId }`) and the chapter manifest are stored **privately on the Cultivation VPS** (`FR-09`) — zero KV writes, zero R2 payment card required, and a single authenticated hop! *(Reading-position sync stays on `temp-novel`'s existing `fs:`-prefixed `NOVEL_SYNC` KV with minimal user-triggered writes only).*
  - Use **SPA shell routing** (`/read?ch=[id]`) with an explicit **HTTP `302` redirect** (`/chapter/:id  /read?ch=:id  302` via Cloudflare Pages `_redirects` or Pages Function `Response.redirect` — NEVER an internal `200` rewrite, which would cause Next.js `output: 'export'` App Router hydration to 404 on `/chapter/:id`!) + dynamic `GET /api/chapters` (proxying Cultivation VPS manifest), so `watch.js` pushes newly translated chapters (`854+`) directly to the VPS with **zero static site rebuilds**!
- **Authenticated Server-Side Endpoints & Strict Same-Origin CSRF:**
  - `POST /api/auth/login` (with brute-force rate limiting) authenticates the user on `temp-novel` and issues an `HttpOnly; Secure; SameSite=Lax` session cookie (NEVER reusing the public 4-char `FS-XXXX` reading-position sync code as auth!).
  - All gated Pages Functions (`GET /api/gate-state`, `GET /api/chapters`, `GET /api/chapter/[id]`, `POST /api/unlock`, `POST /api/buy-bundle`) MUST enforce session authentication, **zero wildcard CORS** (never carrying over `Access-Control-Allow-Origin: *` from legacy `sync.ts`), and strict same-origin `Origin`/`Referer` CSRF checks on `POST` routes.
  - `GET /api/gate-state` proxies `GET /api/v1/gate/novels/fantasy-simulator/state` so `ChaptersList` renders Unlocked/Locked badges and `ReaderUI` knows which chapters are unlocked before preloading.
  - `GET /api/chapter/[id]` proxies `GET /api/v1/gate/novels/fantasy-simulator/chapters/[id]/content` in a **single authenticated VPS hop** (returning `200` with `Cache-Control: private, no-store` when unlocked, `403 locked` with zero text when locked, or fail-closed `503 { error: 'GATE_UNAVAILABLE' }` if VPS is unreachable — **NEVER negative-caching `locked` decisions or balances** so unlocks/bundles bought in Cultivation apply instantaneously!).
- **Inline Unlock & Continuous Scroll Safety:**
  - `POST /api/unlock` and `POST /api/buy-bundle` pass a client-generated `Idempotency-Key` through to Cultivation Gate API and immediately invalidate any cached gate state so the newly unlocked chapter loads instantly.
  - Continuous-scroll `preloadBatch` checks cached gate state first, caps ahead-preloading to `3–5` unlocked chapters, and MUST stop cleanly upon encountering its first locked chapter (`403 locked`), rendering an inline **Spirit Lock Gate Card** showing current Credits, Spirit Stones, **"Unlock Chapter (1 Credit / 12 Stones)"**, bundle quick-buy buttons, and a link to Cultivation Tracker. **Preloading MUST NEVER auto-spend.**
- **Ported `no game` UX Enhancements + Explicit User Navigation Request:**
  - **Top AND Bottom Previous/Next Chapter Buttons:** Render identical accessible `الفصل السابق` / `الفصل التالي` navigation buttons at the **top** of every chapter (right below the chapter header/controls) as well as at the **bottom**.
  - **3-Mode View Switcher (`الفصل` / `ملخص ~25%` / `Juice ~12%`):** Separated `summary` and `juice` fields with theme-aware `tk` styling (legible across Dark, Light, and Sepia themes) and `fontSize`-responsive Juice cards.
  - **Dynamic Non-Empty Chapter Range Filters + Lock Badges:** Emit only non-empty range pills (`countInRange > 0`) in `ChaptersList.tsx` and display clear Unlocked / Locked indicators on chapter cards.
  - **Preserve `temp-novel` Quality:** Maintain `>= 44px` tap targets, `<bdi>` RTL isolation, `fs:` KV prefixing for reading position sync, cover art, and React 19 clean state handling.

### `FR-11` — Stamina & Cultivation Analytics Dashboard
- Displays:
  - Current Realm badge, Arabic/English title, lore excerpt, Qi progress bar (with 8-color Fledgling Spectrum when in Realm 23; floors cleanly at `0%` with Qi Deficit badge if ever below threshold), and **Bottleneck Reached / Attempt Breakthrough** action when ready.
  - Current **Spirit Stones**, **Chapter Unlock Credits**, and **Dao Heart (7d completed days %)** + active Qi bonus `%`.
  - **Seclusion Stamina Tracker:** Today's & 7-day Seclusion Blocks, **Verified Toggl Personal Best** and **Overall Personal Best** continuous duration (tracking progression toward the 3–4h goal), and breakdown of Toggl / Timestripe / Mohasba / Manual earnings.
  - **Sync Status Bar:** Last synced timestamp per connector, active Toggl hourly quota counter (e.g., `6 / 30 req/hr`), Quarantine Inbox badge if any `>6h` Toggl entry awaits review, and `Sync Now` button.
  - **Filterable Ledger Audit Log:** Chronological feed of all earned, reconciled, and spent entries.

### `FR-12` — Maximum Customizability Settings Hub (Lean MVP Surface)
- Dedicated Settings area allowing live editing (with strict validation, e.g. `0 <= dao_heart_floor < 100`, non-negative costs, monotonic bracket boundaries, and live sample-session curve preview) of:
  - Connector credentials, enabled toggles, polling interval, and Toggl per-project weights + `stone_project_weight_cap`.
  - Micro-break stitching grace window (`0–15 min`), context rule (`same_project` / `any_eligible_project`), quarantine threshold, and Seclusion bracket multipliers (`[0,30)`, `[30,60)`, `[60,120)`, `[120,180)`, `[180,240)`, `[240,∞)`).
  - Timestripe horizon bonuses & independent `parse_timestripe_durations` toggle.
  - Mohasba per-action mode (`OFF` / `DAO_HEART_ONLY` / `QI_ONLY` / `QI_AND_STONES`), per-action weights, and Dao Heart floor/max Qi bonus `%`.
  - **Novel Gate Config & 24-Hour Cooling-Off Guard:** Edit `grandfathered_until_chapter`, single chapter price, 5-ch & 10-ch bundle prices, and Custom Shop items CRUD. **Anti-Self-Bypass Cooling-Off Rule:** After initial first-time gate setup is finalized (`gate_initialized = true`), any **gate-loosening** change — raising `grandfathered_until_chapter`, lowering `single_chapter_cost` or any bundle's per-chapter price, raising `manual_daily_stone_cap`, or lowering `quarantine_threshold` bypass protections — MUST be recorded in the immutable Audit Log and queued as a pending change activating after a **24-hour cooling-off delay** (`effective_at = now + 24h`, cancellable anytime before activation). Tightening changes (e.g., raising chapter price or lowering manual cap) apply immediately.
  - **Realm Pacing & Lore Controls:** Scalar `realm_pacing_scale` multiplier (e.g., `0.5×`–`3.0×` scaling all 39 thresholds cleanly while preserving monotonicity) + Breakthrough Dao Heart toggle + **JSON Import/Export** for advanced editing of individual 39-realm names/lore/thresholds (avoiding bloated 39-row inline form UI in MVP).

---

## 3. User Stories & Acceptance Criteria (`US`)

### `US-01` — Connect External Tools Without Double-Entry
**As** the user, **I want** to configure my Toggl Track, Timestripe, and Mohasba credentials once and toggle each source on/off, **so that** my real work automatically feeds Cultivation without manual re-entry.
- **Given** I am logged into Cultivation Settings, **When** I enter a valid Toggl API token and click `Test & Save`, **Then** the token is stored encrypted server-side, only its masked suffix is displayed, my Toggl projects load for multiplier assignment, and scheduled sync begins.
- **Given** I disable Timestripe sync in Settings, **When** a sync cycle runs, **Then** Timestripe API is not called and previously synced Timestripe ledger history remains intact.
- **Given** I enter an invalid API key, **When** I click `Test & Save`, **Then** the UI shows a clear non-destructive error and does not overwrite an existing working credential.

### `US-02` — Super-Linear Deep-Focus Conditioning with 5-Minute Micro-Breaks
**As** the user training to sustain 3–4 hour work blocks, **I want** consecutive Toggl entries separated by a ~5-minute stretch break to stitch into one Seclusion Block with escalating marginal rewards, **so that** pushing past 1h, 2h, and 3h yields dramatically higher rewards than fragmented 30-minute sessions.
- **Given** default brackets (`grace = 7 min`, project weight `1.0`), **When** I complete a 30-minute Toggl entry (`10:00–10:30`) and sync, **Then** the ledger credits `32 Qi` and `15 Spirit Stones` for that block.
- **Given** I then stretch for 5 minutes and complete a second 30-minute entry on the same project (`10:35–11:05`) and sync, **Then** the two entries stitch into one 60-minute Seclusion Block (excluding the 5-min gap), and the ledger posts only the incremental delta (`+58 Qi`, `+36 Spirit Stones`, bringing the block total to `90 Qi` and `51 Spirit Stones` — `2.81×` Qi and `3.40×` Stones vs a 30-min block).
- **Given** my gap between entries is `12 minutes` (`> 7 min` grace), **When** sync runs, **Then** the entries are scored as two separate 30-minute blocks (`2 × 32 = 64 Qi`, `2 × 15 = 30 Stones`).

### `US-03` — Forgotten Toggl Timer Quarantine & Edit Reconciliation
**As** the user, **I want** abnormally long Toggl timers quarantined and edited/deleted entries reconciled, **so that** accidentally leaving Toggl running overnight never corrupts my realm progress or novel economy.
- **Given** a quarantine threshold of `360 min` (6h), **When** sync fetches a completed 10-hour Toggl entry, **Then** it is placed in the Pending Quarantine Inbox with `0` Qi/Stones credited until I explicitly Approve, Cap (with `effective_stop = start + capped_duration`), or Dismiss it.
- **Given** a 120-minute entry from 2 days ago was credited `132 Stones` and `261 Qi`, **When** I trim it to 60 minutes in Toggl and sync runs, **Then** the ledger automatically posts a `-81 Stones` / `-171 Qi` reconciliation entry so totals match the corrected duration.

### `US-04` — Timestripe Horizon Completion Bonus & Anti-Uncheck Guard
**As** the user, **I want** checking off daily, weekly, and monthly goals in Timestripe to award completion bonuses without allowing check/uncheck farming, **so that** finishing real milestones accelerates progression honestly.
- **Given** Timestripe is connected to space `"دنيا"`, **When** I check off a `week` goal in Timestripe and sync runs, **Then** the ledger credits `+120 Qi` and `+30 Spirit Stones` once, keyed by `goal.id`.
- **Given** I subsequently uncheck that same goal in Timestripe, **When** sync reconciles live `GET /goals/`, **Then** the system detects `checked=false` (despite zero uncheck event in `/events/`) and posts an exact `-120 Qi` / `-30 Stones` reversal entry.
- **Given** I check it again later, **When** sync runs, **Then** only the single `+120 Qi` / `+30 Stones` bonus is restored (`0` net exploit gain).

### `US-05` — Sincere Per-Action Mohasba Mapping & Positive-Only Dao Heart
**As** the user protecting worship sincerity (*ikhlas*), **I want** to configure every Mohasba action individually as `Off`, `Dao Heart Only`, `Qi Only`, or `Qi + Spirit Stones`, **so that** prayers never become coin-grinding while balanced daily discipline still boosts my cultivation stability.
- **Given** Mohasba is connected, **When** I open Mohasba Rules in Settings, **Then** all active Mohasba `periods` and `actions` are listed, with `TIME_BOUND` actions defaulting to `DAO_HEART_ONLY` and `DAILY_GROUP` actions customizable individually.
- **Given** my 7-day Dao Heart score across enabled actions is `90%` (with floor `50%` and max bonus `+20%`), **When** I earn `100` base Qi from Toggl, **Then** a `+16%` Dao Heart bonus (`+16 Qi`) is applied to Qi while Spirit Stones remain strictly unaffected.
- **Given** my Dao Heart drops to `30%`, **When** sync runs, **Then** Dao Heart bonus is `0%` (no negative Qi penalty, no Spirit Stone deduction, no re-locked chapters).

### `US-06` — Manual Quick Entry Fallback (With Emergency Stone Cap)
**As** the user, **I want** a quick manual entry form for offline work or non-Toggl milestones that cannot be abused to bypass the novel gate, **so that** genuine effort isn't lost while my discipline stays protected.
- **Given** I log a 45-minute manual focus session with note "Paper textbook study", **When** I submit, **Then** it is scored through the same Seclusion curve (with Dao Heart Qi bonus), recorded with `source='manual'`, and can be voided later if entered in error.
- **Given** I already earned `24 Spirit Stones` from manual entries today, **When** I submit a manual milestone requesting `+100 Spirit Stones`, **Then** Qi is credited normally, Spirit Stones are capped at `+0` for the remainder of the day (enforcing the `24 Stones/day` cap), and the UI clearly displays the active daily cap.

### `US-07` — 39-Realm Progression & Attempt Breakthrough Ritual
**As** the user following my `plot.md` cultivation lore, **I want** to ascend cleanly through all 39 Halal realms over ~4 months with an explicit Breakthrough ritual, **so that** every milestone feels earned and rewarding.
- **Given** I am at Realm 1 (`Condensing Pulse`, `0 Qi`) and reach `350 Qi` (crossing `300 Qi` threshold for `Houtian`), **When** I view the Dashboard, **Then** my status displays **Bottleneck Reached**, all `350 Qi` is preserved, and the **Attempt Breakthrough** button is enabled.
- **Given** I click **Attempt Breakthrough**, **When** the ritual completes, **Then** my active realm updates to Realm 2 (`Houtian`), the breakthrough celebration plays (with optional natural non-musical sound only), and progress toward Realm 3 (`Xiantian`, `800 Qi`) displays `50 / 500 Qi (10%)`.
- **Given** I am at Realm 23 (`Fledgling`), **When** my progress moves from `0%` to `100%`, **Then** the UI visibly transitions across the 8 Fledgling Spectrum colors ending in **Blood-Red**.

### `US-08` — Buying Discounted Chapter Bundles & Custom Shop Rewards
**As** the user, **I want** to purchase 5-chapter or 10-chapter bundles (and custom personal rewards) in the Spirit Pavilion, **so that** saving up Spirit Stones feels rewarding and encourages sustained focus.
- **Given** I have `110 Spirit Stones` and `0 Credits`, **When** I buy the **10-Chapter Bundle (`100 Stones`)** (even if the request retries twice with the same `Idempotency-Key`), **Then** in one atomic transaction my balance updates once to `10 Stones` and `10 Chapter Unlock Credits` and a single ledger row is recorded.
- **Given** I have `50 Spirit Stones`, **When** I attempt to buy the `100 Stone` bundle (even via rapid double-click on two devices), **Then** the server rejects the purchase with `402 Insufficient Funds` and balance remains `50`.

### `US-09` — True Server-Side Locking on `temp-novel` (Anti-Bypass)
**As** the user trying to curb compulsive novel reading, **I want** unread chapters above my grandfathered chapter to be truly locked on the server, **so that** I cannot casually bypass the gate via page source, URL guessing, or `summaries.json`.
- **Given** `grandfathered_until_chapter = 400` and chapter `401` is not unlocked, **When** I request `GET /api/chapter/401` (or open `/chapter/401`), **Then** the server returns `403 locked` with zero chapter text, zero summary, and zero juice, and no static `/chapters/401.json` or `/summaries.json` exists in the deployed bundle.
- **Given** chapter `350 <= 400`, **When** an authenticated session requests `GET /api/chapter/350`, **Then** the server returns `200` with full content, summary, and juice.

### `US-10` — Frictionless 1-Click Chapter Unlock Inside `temp-novel`
**As** the user reading on my phone in `temp-novel`, **I want** to unlock the next locked chapter in one tap using my Credits or Spirit Stones (or buy a bundle inline), **so that** earned reading feels effortless.
- **Given** chapter `401` is locked and I have `3 Chapter Unlock Credits`, **When** I tap **Unlock Chapter (Uses 1 Credit)** on the Lock Gate card, **Then** Cultivation atomically deducts `1 Credit`, permanently records `(fantasy-simulator, 401)`, and chapter `401` renders immediately.
- **Given** I have `0 Credits` and `15 Spirit Stones`, **When** I tap **Unlock Chapter (12 Spirit Stones)**, **Then** `12 Stones` are deducted and chapter `401` unlocks permanently.
- **Given** I tap unlock twice simultaneously on flaky mobile data with the same `Idempotency-Key`, **Then** only **1** deduction occurs and chapter `401` unlocks once.
- **Given** I tap unlock on chapter `401` simultaneously from two different devices sending **two different `Idempotency-Key`s**, **Then** `INSERT ... ON CONFLICT DO NOTHING` ensures only **1** device debits Credits/Stones and the second receives `200 { unlocked: true, alreadyUnlocked: true, charged: 0 }`.
- **Given** an `Idempotency-Key` previously used for chapter `401` is reused for chapter `402` (or a bundle purchase), **Then** the server rejects the request with `422 IDEMPOTENCY_KEY_REUSE_MISMATCH`.

### `US-11` — Continuous-Scroll Safe Lock Halting in `temp-novel`
**As** the user reading in continuous-scroll mode, **I want** chapter preloading to stop cleanly at the first locked chapter without spending my Spirit Stones automatically, **so that** scrolling never drains my balance behind my back.
- **Given** chapters `399–400` are unlocked and `401` is locked, **When** I scroll through `399` in continuous-scroll mode and the preloader fetches ahead, **Then** `400` preloads normally, `401` returns `403 locked`, preloading stops at `401`, `0` Stones/Credits are spent, and an inline Lock Gate card appears below chapter `400`.

### `US-12` — Upgraded `temp-novel` Reading Ergonomics (`no game` Parity + Top/Bottom Nav)
**As** the user reading Arabic chapters on mobile and desktop, **I want** the 3-mode switcher (`الفصل` / `ملخص` / `Juice`), non-empty range filters, lock status badges, and **both top and bottom** Previous/Next buttons, **so that** `temp-novel` is cleaner and easier to navigate than before.
- **Given** I open an unlocked chapter on `temp-novel`, **When** the chapter loads, **Then** Previous/Next chapter navigation buttons (`>= 44px` tap targets) are visible at BOTH the top and bottom of the chapter, and I can switch cleanly between `الفصل`, `ملخص`, and `Juice` in Dark, Light, and Sepia themes with full text contrast.
- **Given** I open the chapter list homepage, **When** chapters load, **Then** range pills only appear for non-empty ranges and each chapter visibly shows whether it is Unlocked or Locked.

### `US-13` — Stamina Progression Visibility
**As** the user working toward 3–4 hour continuous sessions, **I want** to see my daily/weekly Seclusion Blocks and personal best continuous duration on the Dashboard, **so that** I can track my focus endurance growing week by week.
- **Given** I completed 3 stitched Seclusion Blocks today (`45m`, `95m`, `60m`), **When** I open the Dashboard, **Then** I see each block's active duration, stitch count (excluding micro-breaks), Qi/Stones earned, and my weekly/all-time longest block (`95m`).

### `US-14` — Full Settings Customization with Safe Validation
**As** the user, **I want** to tune every economic rule, bracket multiplier, chapter price, and realm threshold from the UI, **so that** I can rebalance the system anytime without editing code.
- **Given** I edit the 31–60 min Qi bracket or single chapter cost in Settings, **When** I view the live preview and click Save, **Then** invalid values (negative costs, overlapping/non-monotonic realm thresholds) are rejected with inline validation errors, and valid changes apply prospectively via effective-dated `settings_versions` without corrupting historical ledger rows.
- **Given** `gate_initialized = true` and `grandfathered_until_chapter = 400`, **When** I submit a Settings change raising `grandfathered_until_chapter` to `450` (or lowering single chapter cost from `12` to `5`), **Then** the change is logged to the Audit Log, scheduled as a pending change with `effective_at = now + 24h` (not immediately active), and displays a "Cancel Pending Change" button until activation.

---

## 4. Non-Functional Requirements (`NFR`)

| ID | Category | Concrete, Testable Requirement |
| :--- | :--- | :--- |
| **`NFR-01`** | **Performance & Latency** | Cultivation Dashboard initial load `< 1.5s` on warm VPS; `POST /api/v1/gate/.../unlock` end-to-end p95 `< 500ms` (Cloudflare Pages Function → VPS → private chapter storage fetch); `GET /api/chapter/[id]` for unlocked chapters `< 400ms` p95. |
| **`NFR-02`** | **Security & Anti-Bypass** | Single-owner auth with salted strong password hash (`scrypt`/`argon2`) + signed `HttpOnly; Secure; SameSite=Lax` cookies; CSRF protection on state-changing cookie routes; all 3rd-party API tokens encrypted at rest (`AES-256-GCM`); constant-time bearer secret check on `/api/v1/gate/*`; **zero** static chapter text or `summaries.json` in `temp-novel/site/out/`; `Cache-Control: private, no-store` on gated chapter responses; separate auth cookie on `temp-novel` (never 4-char sync code). |
| **`NFR-03`** | **Data Integrity & Idempotency** | Every sync ingestion and shop/unlock debit is ACID-transactional and idempotent (`UNIQUE` keys + scoped `(route, request_params_hash)` `Idempotency-Key` + `INSERT ... ON CONFLICT DO NOTHING` before debit); running sync 10 times in a row produces identical balances (`0` duplicate rows); concurrent unlock taps (even with *different* idempotency keys across two devices) never double-charge or produce unauthorized negative spends. |
| **`NFR-04`** | **External API Resilience & Quota** | Hard rolling-60-minute request budget (`<= 12 req/60 min`) enforced inside the Toggl HTTP client across ALL endpoints (`Sync Now`, cron, project refresh, `Test Connection`), plus single-flight sync lock and 2-min manual cooldown guaranteeing `< 15 req/hr` headroom below Toggl's 30 req/hr Free quota; 10-second HTTP timeouts on all upstream fetches; partial connector failure (e.g., Toggl `402` or Timestripe `5xx`) isolates cleanly without blocking other connectors; `temp-novel` fails closed (`503`) if Cultivation VPS is unreachable. |
| **`NFR-05`** | **Dual Desktop & Mobile Parity** | Both Cultivation Tracker and `temp-novel` MUST guarantee zero horizontal overflow at **`360px`** minimum mobile width (`box-sizing: border-box`, wrapped flex/grid), `>= 44px` tap targets on all interactive controls, safe-area insets (`env(safe-area-inset-*)`), crisp contrast in Dark/Light/Sepia and at 125% Windows DPI scaling, and proper Arabic RTL hygiene (`<bdi>` around Latin/numeric values, zero letter-spacing on Arabic script). |
| **`NFR-06`** | **Halal Lore & Audio Constraints** | Zero divine terms, shirk, gambling, alcohol, or "creating souls/worlds from nothing" anywhere in UI copy, seed data, or lore (`plot.md` §0). Zero music or melodic chimes in any UI sound effect; optional natural non-musical sounds (e.g., water drop) only, muted/toggleable. |
| **`NFR-07`** | **Modularity & Future Native Portability** | Pure TypeScript domain layer (`src/domain/` — Seclusion stitching, curve math, Dao Heart, Realm progression, reconciliation) strictly decoupled from Next.js/HTTP/DB adapters so future Tauri Desktop or Capacitor Mobile wrappers reuse 100% of business logic. Enforce 600-LOC soft / 900-LOC hard module caps. |
| **`NFR-08`** | **Reliability, Deployment & Backups** | Runs as a standalone Docker container on the user's Linux VPS behind Caddy HTTPS (matching Mohasba's ops pattern); full JSON **export AND validated restore/import** of settings, ledger, and unlocked chapters available from Settings (alongside documented Docker persistent DB volume backup & restore procedure) so disaster recovery is empirically verifiable. |
| **`NFR-09`** | **Observability & Auditability** | Every sync run logs `{ source, startedAt, finishedAt, status, fetchedCount, ledgerDeltas, errorCode }` visible in Sync Diagnostics; Toggl rolling 60-minute request counter displayed in UI so quota headroom is empirically observable. |

---

## 5. Risks & Edge Cases (Requirements Level)

| Failure Scenario | Affected Req(s) | Concrete Mitigation |
| :--- | :--- | :--- |
| **Editing Economic Settings Retroactively Rewriting History** | `FR-06`, `FR-12` | Historical ledger entries store their computed `qi_delta` / `stone_delta` immutably; changing rates or bracket multipliers applies **prospectively** to new sessions/reconciliations (never silently wiping past progress). |
| **Reconciliation Window Colliding with New Settings or Dao Heart Fluctuations** | `FR-02`, `FR-04`, `FR-12` | Structural & economic Toggl settings are stored in append-only effective-dated `settings_versions(effective_from)` evaluated at `block.start`, while `dao_heart_bonus_pct` is snapshotted at first credit and inherited (`max`) across any block re-key/merge — keeping Settings edits 100% prospective WITHOUT disabling 7-day forgotten-timer reconciliation and guaranteeing zero Dao Heart Qi clawbacks. |
| **Timezone / Midnight Rollover Mismatch Across 3 Tools** | `FR-02`, `FR-03`, `FR-04` | All three sources normalize `effective_date` using a single user-configured `iana_timezone` (default `Africa/Cairo`), while respecting Mohasba's own `log_date` (which already applies Mohasba's Fajr/Midnight rollover). |
| **Mohasba Native Device Token Expiry / Password Rotation** | `FR-04`, `NFR-04` | Mohasba's `mhs_dt_*` token has a 180-day sliding TTL and revokes if the user changes Mohasba password. On `401`, Cultivation flags Mohasba connector as `Needs Reconnect` with a 1-click re-login modal without affecting Toggl/Timestripe/Novel Gate. |
| **User Re-Reading Earlier Chapter in `temp-novel` Overwriting Reading Position** | `FR-10` | Keep `NOVEL_SYNC` (`fs:`) reading pointer completely independent from Cultivation's permanent `unlocked_chapters` + `grandfathered_until_chapter` table so re-reading chapter 50 never re-locks chapter 405. |
| **Multi-Realm Overflow on a Single Huge Sync** | `FR-07` | If user syncs after a 5-day offline gap and crosses 2 realm thresholds at once, Breakthrough UI shows "2 Breakthroughs Ready" and lets the user experience each realm breakthrough sequentially (or claim all) with zero lost overflow Qi. |
| **Accidental Self-Lockout on `temp-novel` During VPS Maintenance** | `FR-09`, `FR-10` | `temp-novel` shows a clear `503 Gate Temporarily Unavailable` state with Retry (fail-closed for security) and remembers authenticated cookie across retries; grandfathered watermark is still checked via VPS or cached signed snapshot (decided cleanly in Stage 4–5 Architecture). |

---

## 6. Decisions & User Input

Every requirement above traces directly to confirmed user choices recorded in [00-discovery-qa.md](file:///d:/Ahmed/Projects/cultivation/docs/00-discovery-qa.md):
- **3 Connectors + Manual Fallback** (`FR-02`–`FR-05`), with Toggl focused on effort/stamina and Timestripe on horizon completions to avoid double-counting.
- **Super-Linear Seclusion Curve + Micro-Break Stitching** (`FR-02`, `US-02`) specifically designed to train progression from `<1h` sessions toward `3–4h` one-shot blocks while excluding ~5-min physical breaks.
- **Balanced Chapter Pricing (`12 / 55 / 100`) & `Chapter Unlock Credits`** (`FR-08`, `FR-09`) calibrated for ~4-min chapters.
- **Canonical 39 Realms (`plot.md`) over ~4 Months (`120,000 Qi`)** (`FR-07`, `US-07`), with strict Halal & non-musical audio invariants (`NFR-06`).
- **True Server-Side `temp-novel` Lock Gate + `no game` 3-Mode Switcher + Top & Bottom Prev/Next Nav** (`FR-10`, `US-09`–`US-12`).
