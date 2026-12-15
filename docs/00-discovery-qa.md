# Phase 0 & Stage 1–2 — Curated Discovery Q&A & Knowledge Map

**Status:** Draft (Pending Stage 1–2 Gate Approval)  
**Project:** Cultivation Tracker (Personal Productivity Meta-Layer + Novel Chapter Gate)  
**Lifecycle Mode:** Greenfield (`0 → MVP`)  
**Rigor / Governance:** `focused` / `balanced` (`hooks: block`, `chat_force_ask`)  
**Risk Overlays:** `external_dependencies`, `concurrency_inventory`  
**Last Updated:** 2026-12-15

---

## 1. Three-Dimensional Classification (Confirmed in Phase 0)

| Dimension | Confirmed Selection | Rationale |
| :--- | :--- | :--- |
| **Delivery Intent** | **Production Application / MVP** (Single-User Personal Daily System) | Deployed on the user's Linux VPS (Docker) and paired with the user's live Cloudflare Pages novel reader (`temp-novel`) for daily personal use over a 4-month+ horizon. |
| **Engineering Rigor** | **`focused`** | Personal single-user scope with 4 external/sibling integrations; combines Discovery+Requirements (`stage_1_2`) and Architecture+Security (`stage_4_5`) to move fast without skipping domain integrity or gate reviews. |
| **Risk Overlays** | **`external_dependencies`**, **`concurrency_inventory`** | **External dependencies:** Relies on Toggl Track API v9 (30 req/hr quota), Timestripe API v3 (polling only, uncheck event gap), Mohasba REST API, and cross-origin Cloudflare Pages (`temp-novel`) gating. **Concurrency / state integrity:** Requires strictly idempotent ledger ingestion across rolling syncs/retroactive session stitching and atomic Spirit Stone / Chapter Credit debits across desktop & mobile devices. *(Excluded: `multi_tenant_isolation` — strictly single-user personal app; `sensitive_data` — no regulated PII/minors/medical data, standard credential secret hygiene applies.)* |

---

## 2. Curated Discovery Decisions & Rationale

### Q1. Core Purpose & Avoiding Tool Sprawl
- **Context:** From prior conversation (`bdee2835-768d-41a5-ad9a-1a017a60686c`), the user runs three specialized tools: **Mohasba** (`mohasba.medolingo.me`) for worship/habits, **Timestripe** for month → week → day goal hierarchy, and **Toggl Track** for focus time. The user missed the Xianxia cultivation progression and shop motivation from an older legacy app (`D:\Ahmed\Projects\other\Cultivation-To-do-list-main`) without polluting Mohasba or re-introducing manual double-entry.
- **Decision (`[CONFIRMED]`):** Build a **separate Cultivation Meta-Layer Web App** that ingests effort and completion data automatically from **Toggl Track**, **Timestripe**, and **Mohasba** (each independently toggleable in Settings), plus an optional **Manual Quick Entry** fallback.

### Q2. Toggl Track API Viability & Double-Counting Prevention
- **Context:** User initially hesitated on Toggl due to Free Plan API rate limits and asked for empirical verification.
- **Empirical Finding:** Toggl Track API v9 enforces a **30 requests/hour sliding-window limit** on `GET /api/v9/me/time_entries` (HTTP `402` when exceeded), but a single call returns up to **1,000 entries** over a date range (`start_date`..`end_date`). For a single user with 10–15 minute scheduled polling, 2-minute manual sync cooldown, and daily project-list caching, usage stays at ~6–10 req/hr (<33% of quota).
- **Decision (`[CONFIRMED]`):**
  - Include **all three sources** (`Toggl` + `Timestripe` + `Mohasba`) in MVP, each individually toggleable.
  - **Clean Separation of Concerns (Zero Double-Counting):**
    - **Toggl Track** = Continuous work effort & endurance (`Qi` + `Spirit Stones`), with per-project multipliers (e.g., Deep Work `×1.5`, Admin `×0.8`, Break `×0.0`).
    - **Timestripe** = Milestone / goal **Completion Bonus** by horizon (`day`, `week`, `month`, `quarter`, `year`), plus optional duration parsing fallback (`"1.5 hours"`, `"20 mins"`) *only* when Toggl is disabled or unlinked for a goal.
    - **Mohasba** = Per-action customizable rules configured inside Cultivation.

### Q3. Religious Sincerity (الإخلاص), Halal Xianxia Pillar & Mohasba Flexibility
- **Context:** User wants to avoid *riyaa* (showing off) and protect sincerity (*ikhlas*) in worship while still allowing personal effort rewards. Legacy project + `D:\Ahmed\Projects\Novel\plot.md` (§0) enforce strict Islamic guardrails.
- **Decision (`[CONFIRMED]`):**
  - **Hard Halal / Aqeedah Invariant:** Zero divine terminology (`God`, `Deity`, `Ascension to Godhood`, `Omnipotent`), zero shirk/worship mechanics, zero gambling/betting, zero alcohol (*Spirit Tea / Elixirs* only), zero claiming knowledge of the Unseen (*Ghayb*) or "creating souls/worlds from nothing" (use *simulating / reshaping / hosting*).
  - **Hard Audio Invariant:** Zero music or melodic chimes anywhere in UI; natural non-musical sounds (e.g., water drop) only.
  - **Per-Action Mohasba Mapping:** Cultivation fetches all `periods` and `actions` from Mohasba and lets the user assign every action to one of: `Off`, `Dao Heart Only`, `Qi Only`, or `Qi + Spirit Stones` (with custom weight).
  - **Dao Heart Rule:** Represents balanced daily consistency; provides a **positive-only Qi multiplier bonus** (e.g., `+5%` to `+20%`) and optional breakthrough stability check — never deducts Spirit Stones or punishes missed prayers with coin penalties.

### Q4. Real-World Reward Sink: Novel Chapter Gate (`temp-novel` + `no game` UX)
- **Context:** User initially thought of buying general rest time with a timer, then realized his #1 actual time-sink is reading his translated novel site (`D:\Ahmed\Projects\other\temp-novel`, Cloudflare Pages, 853 chapters of *Fantasy Simulator*).
- **Decision (`[CONFIRMED]`):**
  - **Drop Rest Session Timer from MVP.**
  - **Primary MVP Reward Sink = Server-Side Novel Chapter Unlock Gate on `temp-novel`:**
    - Upgrade `temp-novel` as part of MVP so unread chapters are **truly locked server-side** (evict chapter bodies and `summaries.json` from static `out/`, store chapter payloads + dynamic chapter index manifest **privately on the Cultivation VPS** inside Docker storage — guaranteeing **zero Cloudflare KV writes** so the user's shared-quota `medolingo.me` production landing page `MEDO_KV` is 100% isolated, requiring **zero R2 payment card**, and serving gate verification + chapter text in **one single authenticated hop** from `temp-novel`'s Pages Function over SPA shell routing `/read?ch=[id]` with HTTP **`302` redirect** from `/chapter/:id`).
    - Grandfather already-read chapters (`1..grandfathered_until_chapter`, configurable in Settings); unlocks are **permanent** and keyed by `(novel_slug, chapter_id)` for future multi-novel extensibility.
    - Allow purchasing unlocks both **inline inside `temp-novel`** (stopping continuous-scroll preloading cleanly at the first locked chapter — never auto-spending!) and inside Cultivation's **Spirit Pavilion Shop** (which also supports arbitrary custom user-defined reward items for future time-sinks).
  - **Port `no game` Reader Improvements (`D:\Ahmed\Projects\other\no game`) into `temp-novel`:**
    - 3-mode view switcher (`الفصل` / `ملخص ~25%` / `Juice ~12%`) with theme-aware `tk` styling and separated `summary`/`juice` fields.
    - Dynamic non-empty chapter range filters + Unlocked/Locked visual badges.
    - **Top AND Bottom Previous/Next chapter navigation buttons** (explicit user request).
    - Portable relative paths, multi-delimiter title parsing, and debounced `watch.js` publish workflow (pushing newly translated chapters directly to the Cultivation VPS upload API with zero Cloudflare deploys or KV writes).
    - Preserve all `temp-novel` RTL/Mobile (`44px` tap targets, `<bdi>`, React 19 fixes) and KV prefix isolation (`fs:`).

### Q5. Balanced Chapter Economics & Super-Linear Deep-Focus Training Curve
- **Context:** Each novel chapter takes **~4 minutes** to read. User also explicitly wants to train his continuous focus stamina from `<1 hour` up to **3–4 hours one-shot** (allowing ~5-minute physical stretch micro-breaks without breaking the session, while NOT counting break minutes as work).
- **Decision (`[CONFIRMED]`):**
  - **Chapter Pricing & Bundles (fully configurable defaults):**
    - Single Chapter: **`12 Spirit Stones`** (~4 min reading; at base `60 Stones/hr`, 1h base work = 5 chapters ≈ 20 min reading = healthy ~3:1 ratio).
    - 5-Chapter Bundle: **`55 Spirit Stones`** (`11/ch`, ~8% discount) → credits `+5 Chapter Unlock Credits`.
    - 10-Chapter Bundle: **`100 Spirit Stones`** (`10/ch`, ~17% discount) → credits `+10 Chapter Unlock Credits`.
    - Unlock consumption order: uses `Chapter Unlock Credits` first if `> 0`, otherwise debits `12 Spirit Stones` directly.
  - **Super-Linear Seclusion Block Curve + Micro-Break Stitching:**
    - Consecutive Toggl entries separated by `<= micro_break_grace_minutes` (default `7 min`, covering 5-min stretch + buffer, configurable `0–15 min`) stitch into one **Seclusion Block** (gap minutes excluded from work time).
    - Contiguous half-open piecewise marginal brackets (`[0, 30)`, `[30, 60)`, `[60, 120)`, `[120, 180)`, `[180, 240)`, `[240, ∞)`) ensure `reward(60m) > 2 × reward(30m)` and strongly incentivize progressing toward 2h, 3h, and 4h one-shot blocks, while keeping a steeper Qi ramp (`×0.70 → ×3.20`) and a calibrated Stone ramp (`×0.50 → ×1.65`, with configurable `stone_project_weight_cap = 1.25`) so even 4h Deep Work stays near a healthy `~2:1–2.5:1` work-to-reading ratio.
  - **Self-Bypass Friction Guard (`[CONFIRMED]`):**
    - Manual Quick Entry awards full Qi, with a **hard daily Spirit Stone cap of `24 Stones/day`** (= max 2 emergency chapters/day across all manual entries on a logical day).
    - After initial first-time configuration, any gate-loosening Settings edit (raising `grandfathered_until_chapter`, lowering single-chapter or bundle prices, or raising the manual Stone cap) is logged to the immutable Audit Log and queued with a **24-hour Cooling-Off delay** (`effective_at = now + 24h`, cancellable anytime before activation) to prevent 2 AM impulsive self-bypassing.

### Q6. Canonical 39 Realms (`plot.md`), 4-Month Pacing & Deferred Scope
- **Decision (`[CONFIRMED]`):**
  - Use all **39 canonical realms** from `D:\Ahmed\Projects\Novel\plot.md` (12 Mortal + Foundation Building + 9 Great Calamities + 10 Pseudo-Immortal with 8-color Fledgling Spectrum including Blood-Red + 7 Immortal ending at **OPM — One Perfect Man**), removing old joke placeholders (`True Eggplant` → `True Sovereign`, `Immortal Amogus` → `Immortal Supreme`).
  - Calibrate cumulative Qi curve to **`120,000 Qi`** over **~4 months (120 days)** of serious work (~`1,000 Qi/day`), strictly monotonic step deltas, starting clean at Realm 1 (`Condensing Pulse`), with manual **Attempt Breakthrough** ritual + optional Dao Heart stability gate.
  - **Inner World / 12 Dao Laws / Cosmetics / Chaos Cycle Reincarnation** are explicitly **deferred to v2** to ship MVP fast (and when added in v2, any passive Inner World currency MUST remain strictly decoupled from real-world Spirit Stones).
  - **Deployment & Future Native Portability:** Single-user Web/PWA hosted on the user's VPS (Docker behind Caddy), designed with clean `src/domain/` + REST API boundaries so Tauri Desktop / Capacitor Mobile can be layered on later without rewriting business logic. GitHub remote linking deferred until user chooses.

---

## 3. Knowledge Map

### `[CONFIRMED]`
- Single-user personal web app (`Cultivation Tracker`) hosted on user's Docker VPS + paired with `temp-novel` upgrade on Cloudflare Pages.
- Integrations in MVP: **Toggl Track API v9**, **Timestripe API v3**, **Mohasba REST API**, **Manual Quick Entry**, and **Server-Side Novel Gate (`temp-novel`)**.
- Strict Halal / Aqeedah guardrails (`plot.md` §0) and non-musical natural UI audio only.
- Super-linear piecewise marginal Seclusion Block curve with micro-break stitching (default 7-min grace, break time excluded, 240-min peak cap).
- Chapter unlock pricing defaults (`12` single / `55` for 5 / `100` for 10) via `Chapter Unlock Credits` + direct fallback, permanent `(novel_slug, chapter_id)` unlocks, configurable `grandfathered_until_chapter`.
- 39 canonical realms (`plot.md`), 4-month (~120-day / `120,000 Qi`) monotonic curve, manual Breakthrough trigger, full Settings customizability.
- `temp-novel` upgrades: Server-side chapter locking (no static chapter/summary leaks), `no game` 3-mode switcher (`الفصل`/`ملخص`/`Juice`), dynamic range buckets, top+bottom Prev/Next buttons, continuous-scroll lock gate.

### `[ASSUMED]`
- Stamina-ramped 4-month pacing assumes Month 1 starts at current `<60 min` blocks (`~500–650 Qi/day`), ramping through 90–120m blocks in Month 2 (`~850–1,000 Qi/day`) to 2–4h deep blocks in Months 3–4 (`~1,100–1,400 Qi/day`) totaling `~120,000 Qi` across 120 active days (tunable via `realm_pacing_scale` in Settings if actual daily hours differ).
- The user's Linux VPS has `~20 MB` free disk/volume capacity to host the 853 chapter payloads and dynamic manifest privately inside Cultivation Tracker (eliminating all Cloudflare KV shared-quota contention with `medolingo.me` and all Cloudflare R2 card prerequisites).
- Mohasba integration starts using its existing Native Bearer Device Token (`POST /api/auth/native/login` → `GET /api/bootstrap?since=...`) so zero breaking changes are needed in Mohasba for MVP (upgradable later to a dedicated read-only scoped key).

### `[DEFERRED]`
- Inner World (`Dantian → Inner World → Main World & 10 Cells`), 12 Dao Laws, and Cosmetics (`v2`).
- Post-`OPM` Reincarnation / `Chaos Cycle` prestige loop (`v2`).
- Rest Session Timer & browser-extension site blockers for additional future time-sinks (`v2`, enabled by the generic Gate API built in MVP).
- Tauri Desktop & Capacitor Mobile wrappers (`v2+`, prepared via pure `src/domain/` + REST API).
- GitHub remote repository creation & push (user will connect later).

### `[REJECTED]`
- Embedding gamification, tasks, or shop inside `mohasba` (violates Mohasba's `<3s` street-mode simplicity and sincerity boundaries; see `d:\Ahmed\Projects\mohasba\docs\00-discovery-qa.md:49-50`).
- Client-side-only locking in `temp-novel` (trivially bypassed via static HTML/JSON/summaries).
- Legacy passive Inner World generating spendable real-world Spirit Stones (causes hyperinflation and breaks behavioral discipline).
- Unbounded exponential curve or step-function cliff multipliers (causes forgotten-timer exploits and boundary anxiety).

---

## 4. Empirical Research Citations
- Legacy Cultivation conceptual extraction: `D:\Ahmed\Projects\other\Cultivation-To-do-list-main` (extracted via read-only research subagent — 40-realm history, broken passive economy, double-counted streak XP bug, Halal rules).
- Canonical Realm Lore & Aqeedah Rules: `D:\Ahmed\Projects\Novel\plot.md` (§0, §6–§12).
- Mohasba Integration Surface: `d:\Ahmed\Projects\mohasba\src\server\access\guard.ts`, `src\server\services\auth\device-token-service.ts`, `src\domain\analytics.ts`, `docs\00-discovery-qa.md`.
- Timestripe Integration Surface: `d:\Ahmed\Projects\timestripe extension\src\shared\api.ts`, `timestripe_extension_mvp_prd.md` (§41.5–41.7), Timestripe Public REST API v3 (`https://timestripe.com/api/v3/`).
- Toggl Track API v9 Rate Limits: Official Toggl Track API v9 documentation (`GET /api/v9/me/time_entries`, 30 req/hr sliding window per user on Free tier, HTTP `402` throttling, max 1,000 entries/request).
- Novel Reader & Cloudflare Quota Audit: `D:\Ahmed\Projects\other\temp-novel\site` (`next.config.ts`, `wrangler.json`, `functions/api/sync.ts`, `src/components/ReaderUI.tsx`, `src/components/ChaptersList.tsx`), `D:\Ahmed\Projects\other\no game\site` (`ReaderUI.tsx`, `ChaptersList.tsx`, `scripts/watch.js`, `scripts/prepare_chapters.js`), and `D:\Ahmed\Projects\Medo Samy\Landing\app` (`wrangler.jsonc`, `src/worker-wrapper.ts` — confirmed `MEDO_KV` production leads/stats crons sharing account-wide Cloudflare Free KV quota).
