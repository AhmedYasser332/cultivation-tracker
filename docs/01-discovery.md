# Stage 1 — Product Discovery & Problem Framing

**Status:** Draft (Combined Gate `stage_1_2` — Pending Approval)  
**Project:** Cultivation Tracker (`d:\Ahmed\Projects\cultivation`)  
**Companion Upgrade in MVP:** `temp-novel` Server-Side Chapter Lock Gate (`D:\Ahmed\Projects\other\temp-novel\site`)  
**Last Updated:** 2026-12-15

---

## 1. Problem Statement & Root Cause

The user currently operates a fragmented productivity stack across three specialized tools:
1. **Mohasba** (`mohasba.medolingo.me`) — daily worship and core habits (the spiritual/habit foundation).
2. **Timestripe** — hierarchical goal planning (`month → week → day`).
3. **Toggl Track** — real-time focus timer measuring actual deep-work minutes.

While each tool excels at its specific job, three concrete behavioral bottlenecks remain unsolved:
1. **Focus Stamina Bottleneck:** The user struggles to sustain uninterrupted deep work past ~30–60 minutes and wants progressive, tangible conditioning toward **3–4 hour continuous work blocks** (with brief ~5-minute physical stretch pauses).
2. **Unchecked Dopamine Leak (Novel Reading):** The user's primary real-world procrastination sink is reading translated webnovels on his self-hosted Cloudflare Pages reader (`temp-novel`, currently 853 unlocked static chapters of *Fantasy Simulator*). Without an enforced cost, reading happens regardless of whether deep work was completed.
3. **Zero Tangible Progression Feedback Without Manual Overhead:** Previous gamification attempts (Notion point tables and a legacy manual app `Cultivation-To-do-list-main`) collapsed because manual double-entry created friction, formulas were mathematically broken, and fake in-game rewards lost novelty after weeks.

**Mission:** Build a **zero-double-entry Cultivation Meta-Layer** that automatically reads verified effort from Toggl, Timestripe, and Mohasba, converts sustained focus blocks into super-linear **Qi** (long-term realm ascension across 39 lore-accurate realms in ~4 months) and **Spirit Stones** (real-world spending currency), and enforces a **true server-side chapter lock gate** on `temp-novel` so every new novel chapter is genuinely earned through disciplined work.

---

## 2. Target User & Daily Workflow

- **Primary Persona:** Single-user developer/student (the project owner) using both **Desktop (PC)** during work/study sessions and **Mobile (Phone)** for quick check-ins and novel reading.
- **Core Daily Loop:**
  1. **Work Normally in Existing Tools (Zero Double-Entry):** Start Toggl Track for deep work (taking 5-min stretch pauses if needed), check off day/week/month milestones in Timestripe, and log daily worship/habits in Mohasba (`<3s` street mode untouched).
  2. **Automatic Ingestion & Seclusion Stitching:** Cultivation Tracker syncs periodically (and on-demand via `Sync Now`), stitches consecutive Toggl entries separated by `<= 7 min` into continuous **Seclusion Blocks**, reconciles Timestripe goal completions (handling unchecks safely), and applies user-configured Mohasba action rules + positive-only **Dao Heart** consistency bonus.
  3. **Progression & Breakthroughs:** Accumulated **Qi** fills the current Realm gauge. Upon reaching `100%`, the app enters **Bottleneck Reached**, and the user triggers an **Attempt Breakthrough** ritual to advance through the 39 canonical realms (`Condensing Pulse → ... → OPM`).
  4. **Earned Leisure (Server-Side Novel Gate):** When the user opens `temp-novel` on phone or PC to read past his grandfathered chapter, unread chapters are locked on the server. He taps **Unlock Chapter** (spending 1 `Chapter Unlock Credit` from a discounted bundle, or `12 Spirit Stones` directly) and reads guilt-free.

---

## 3. Empirical Landscape & Integration Audit

Before defining requirements, all four existing systems were inspected directly:

| System | Verified Surface & Constraints | MVP Role & Design Implication |
| :--- | :--- | :--- |
| **Toggl Track API v9** | Official REST `GET /api/v9/me/time_entries` (`start_date`..`end_date`, max 1,000 entries/call). **Free plan limit:** 30 req/hr sliding window (`HTTP 402` if exceeded). | Primary effort & stamina engine. Server caches project list (1/day), polls every 10–15 min (~4–6 req/hr), enforces 2-min manual sync cooldown → total ~6–10 req/hr (<33% of free quota). |
| **Timestripe API v3** | Official REST `https://timestripe.com/api/v3/` with space-scoped **Read-Only Personal API Keys** (`GET /goals/?space_id=...`, `GET /events/`). **No webhooks**; **unchecking emits NO event** (`timestripe_extension_mvp_prd.md` §41.5.1). | Milestone completion engine (`day/week/month/quarter/year` bonuses). Must reconcile live `GET /goals/` state rather than trusting `/events/` alone so unchecking cleanly reverses unearned credit. |
| **Mohasba** (`mohasba.medolingo.me`) | Self-hosted Next.js + Supabase; exposes Native Bearer Device Token (`mhs_dt_*`) on `GET /api/bootstrap` (90-day `daily_logs` window) and `GET /api/logs` (`src/server/services/auth/device-token-service.ts`). Note: `?since=` filters by `updated_at` and Mohasba hard-deletes rows on action delete/workspace reset (`bootstrap-service.ts:207-210`, migrations `0007/0008/0009`). | Reconciles via full-window `GET /api/bootstrap` (no `since` required for set-diff; `?since=` optional hint only) to catch deletions accurately. User maps every action individually (`Off` / `Dao Heart Only` / `Qi Only` / `Qi + Spirit Stones`). Zero changes required inside Mohasba for MVP. |
| **Novel Reader** (`temp-novel` + `no game`) & Shared Cloudflare Account | Both are Next.js `16.2.9` static exports (`output: 'export'`) on Cloudflare Pages with shared KV (`NOVEL_SYNC`). Static output leaks every chapter across 4 public paths (`out/chapter/*.html`, RSC `.txt`, `out/chapters/*.json`, `out/summaries.json`). **Critical account finding:** `D:\Ahmed\Projects\Medo Samy\Landing\app\wrangler.jsonc` runs a live `*/5` min leads cron on `MEDO_KV` sharing Cloudflare's account-wide 1,000 KV writes/day quota, while R2 requires a payment card. `no game` adds 3-mode `full/summary/juice` switcher, sparse range filters, and `watch.js`; `temp-novel` has superior RTL/Mobile/React 19 polish & `fs:` KV prefixing. | Upgraded in MVP to store chapter bodies, summaries, and the dynamic chapter index manifest **privately on the Cultivation VPS** (zero Cloudflare KV writes, zero R2 card, **1-hop** authenticated gate + content fetch via `temp-novel` Pages Functions over SPA shell `/read?ch=[id]` + HTTP **`302` redirect** from `/chapter/:id`), plus `no game` UX features & top+bottom Prev/Next nav buttons. |

---

## 4. MVP Scope & Explicit Non-Goals

### In Scope (MVP — Ship Fast, High Behavioral Impact)
1. **Cultivation Tracker Web App (PWA-ready, Desktop + Mobile Parity):**
   - Single-user authentication (password + `HttpOnly` session cookie) & encrypted server-side storage for external API credentials.
   - **3 Toggleable Auto-Sync Connectors:** Toggl Track v9 (with per-project multipliers + Seclusion Block micro-break stitching), Timestripe v3 (horizon bonuses + uncheck reconciliation + optional duration-name fallback when Toggl is off), Mohasba (per-action mapping + positive-only Dao Heart).
   - **Manual Quick Entry Fallback:** Log off-tracker focus sessions or milestones when offline/away from external tools.
   - **Canonical 39-Realm Progression Engine (`plot.md`):** Strictly monotonic 4-month (`120,000 Qi`) default curve, 8-color Fledgling Spectrum visual milestone, **Bottleneck Reached → Attempt Breakthrough** ritual (with optional Dao Heart stability toggle), Halal/Aqeedah-compliant lore & non-musical audio only.
   - **Spirit Pavilion Shop & External Gate API:** Chapter unlock bundles (`1` / `5` / `10` chapters via `Chapter Unlock Credits`), generic custom user-defined reward items (for future time-sinks), immutable ledger audit log, and scoped server-to-server Gate API (`/api/v1/gate/*`) for `temp-novel` (and future blockers).
   - **Full Customization Settings:** Edit all rates, marginal Seclusion brackets, micro-break grace window, Toggl project weights, Timestripe horizon weights, per-action Mohasba rules, chapter prices/bundles, grandfathered chapter watermark, and Realm thresholds.
2. **`temp-novel` Upgrade (Cloudflare Pages):**
   - True server-side chapter locking (evicting chapter bodies & `summaries.json` from static `out/` to private Cultivation VPS storage, gated via `temp-novel` Pages Functions calling Cultivation Gate API in a single hop — zero Cloudflare KV impact on `medolingo.me`).
   - Inline Lock Gate UI (in single-chapter view AND cleanly halting continuous-scroll preload at the first locked chapter — zero auto-spending) with 1-click unlock using Credits or Spirit Stones.
   - Port `no game` improvements: 3-mode view switcher (`الفصل` / `ملخص ~25%` / `Juice ~12%`) with theme-aware styling, non-empty chapter range filters + lock status badges, top & bottom Prev/Next navigation buttons, portable publish script (`watch.js` compatible).

### Explicit Non-Goals (Deferred to v2+)
- **Inner World (`Dantian → Main World & 10 Cells`), 12 Dao Laws, and Cosmetics:** Deferred to ship MVP faster. *(Future invariant: any v2 passive Inner World currency must NEVER convert to real-world Spirit Stones).*
- **Rest Session Countdown Timer:** Explicitly dropped by user — novel chapter unlocking replaces abstract rest timers.
- **Multi-User / Multi-Tenant SaaS:** Strictly single-user personal app.
- **Post-`OPM` Reincarnation / Chaos Cycle Prestige Loop:** Deferred to v2 once the 4-month run approaches completion.
- **Native Desktop (Tauri) / Mobile (Capacitor) Binaries:** Deferred to v2+, though MVP preserves clean `src/domain/` + REST API layering so native shells require zero domain rewrite.
- **Modifying Mohasba's Core Codebase:** Deferred; MVP reads Mohasba via its existing Native Bearer API.

---

## 5. Success Criteria (How We Measure MVP Effectiveness)

1. **Zero Double-Entry Friction:** `>= 90%` of earned Qi and Spirit Stones come automatically from Toggl/Timestripe/Mohasba syncs with zero manual transcription.
2. **Stamina Progression:** Measurable increase in average continuous Seclusion Block duration from `< 60 min` baseline toward `120–240 min` blocks over the first 4–8 weeks, visible in the Seclusion history/analytics view.
3. **Hard Gate Effectiveness:** `0` unread chapters above `grandfathered_until_chapter` are accessible via static URLs, HTML source, RSC payloads, or `summaries.json` on `temp-novel`; every newly read chapter corresponds to an atomic ledger debit.
4. **4-Month Stamina-Ramped Pacing Alignment:** As continuous focus stamina progresses from `<60m` baseline in Month 1 (`~500–650 Qi/day`) through 90–120m blocks in Month 2 (`~850–1,000 Qi/day`) to 2–4h blocks in Months 3–4 (`~1,100–1,400 Qi/day`), the user experiences rapid early breakthroughs (every `0.5–2 days` across early Mortal realms) settling into steady `3–5 day` breakthroughs through Great Calamities, Pseudo-Immortal, and Immortal realms, reaching `OPM` (`120,000 Qi`) in ~120 active days (and tunable anytime via `realm_pacing_scale`).
5. **Enforced Quota & Reliability Safety:** Toggl HTTP client enforces a hard rolling-60-minute budget (`<= 12 req/hr`, strictly `< 15 req/hr` and 60% below the 30 req/hr Free quota) across all manual, scheduled, and metadata calls; sync retries never duplicate ledger rewards.

---

## 6. Risks & Edge Cases (Discovery Level)

| Risk / Failure Scenario | Impact | Proportionate Mitigation |
| :--- | :--- | :--- |
| **Forgotten Toggl Timer Overnight (e.g., 14-hour single entry)** | Mints huge Qi & Spirit Stones fraudulently, inflating the novel economy before the user fixes it in Toggl. | Cap marginal escalation above `240 min` at `×1.0`, enforce a configurable **Suspicious Entry Quarantine** threshold (default `> 360 min` = 6h) that holds abnormal entries in a "Pending Confirmation" inbox instead of auto-crediting, AND reconcile shortened/deleted Toggl entries over a rolling 7-day window. |
| **Toggl Free Plan `HTTP 402` Rate Limit Hit** | Sync fails if user clicks `Sync Now` repeatedly, refreshes projects, or cron overlaps. | Hard rolling-60-minute budget (`<= 12 req/60 min`) enforced inside the Toggl HTTP client across ALL calls (`Sync Now`, cron, project refresh, `Test Connection`), plus single-flight sync lock, 2-min manual cooldown, 24h project cache, and graceful backoff banner showing `nextAvailableAt`. |
| **Timestripe Uncheck Exploit (`GOAL_DONE` logged, uncheck emits no event)** | Repeatedly checking and unchecking a monthly goal could farm infinite Spirit Stones. | Reconcile against live `GET /goals/` state on every sync; ledger keys completions by `(source='timestripe', external_id=goal.id)`. Unchecking posts a reversal entry; re-checking restores only the net delta (`0` net gain from toggling). |
| **Continuous-Scroll Auto-Drain in `temp-novel`** | `temp-novel` preloads 10 chapters ahead; if preload triggered unlock, scrolling could silently wipe out all Spirit Stones. | Strict separation: `GET /api/chapter/[id]` is **read-only** and NEVER debits credits/stones. Preload halts immediately on first `403 locked` and renders an explicit user-clicked Unlock CTA card. |
| **Static Asset Leak & Shared Cloudflare KV Quota (`medolingo.me`) in `temp-novel`** | Next.js `output: 'export'` leaks chapter text in `.html`, `.txt` RSC flight payloads, `/chapters/*.json`, and `/summaries.json`; Cloudflare KV Free Tier's 1,000 writes/day quota is shared account-wide with production `medolingo.me` (`MEDO_KV`), while R2 requires a payment card. | Remove `public/chapters/*.json` and `public/summaries.json` completely; store chapter payloads and dynamic manifest **privately on the Cultivation VPS** (zero Cloudflare KV writes, zero R2 card, 1-hop gate+content fetch) served via authenticated Pages Functions over SPA shell `/read?ch=[id]` + HTTP `302` redirect from `/chapter/:id`. |
| **Retroactive Stitching, Merges & Waterline Drift Across Syncs** | User works 30m → syncs → takes 5m stretch → works another 30m → syncs; or adds a gap-filling entry merging two blocks; or edits a project weight while a forgotten 5h timer still needs 7-day reconciliation. | Define an explicit reconciliation waterline `reconcile_from = max(start_of_day(now - 7d), toggl_baseline_connected_at)` (`iana_timezone`), freeze ONLY by age (`block.end < reconcile_from`, excluding frozen `entry.id`s), use **effective-dated settings versions** evaluated at `block.start` so edits stay 100% prospective without disabling 7-day reconciliation, anchor `block_key = min(entry.id)`, and inherit predecessors' most-favorable Dao Heart snapshot on merge/re-key. |
| **VPS Temporarily Unreachable When Reading `temp-novel`** | Cloudflare Pages Function cannot reach Cultivation VPS API to check unlock status. | Return a clear `503 Gate Temporarily Unavailable` screen with Retry button (fail-closed for locked chapters; grandfathered chapters or short-lived signed session unlock cache can optionally remain readable if already verified). |

---

## 7. Decisions & User Input

All key discovery decisions were explicitly confirmed by the user across Phase 0 and Stage 1–2 interactive consultation rounds (recorded in detail in [00-discovery-qa.md](file:///d:/Ahmed/Projects/cultivation/docs/00-discovery-qa.md)):
- Approved `focused` rigor, single-user personal VPS deployment, and PWA-first design prepared for future Desktop/Mobile wrappers.
- Approved connecting all 3 sources (`Toggl` + `Timestripe` + `Mohasba`) + Manual Quick Entry fallback, with per-source toggles and per-action Mohasba customization.
- Replaced Rest Session Timer with **Server-Side Novel Chapter Unlock Gate** on `temp-novel` + porting `no game` UX features + adding top & bottom Prev/Next navigation buttons.
- Approved balanced chapter pricing (`12` single / `55` for 5 / `100` for 10 via `Chapter Unlock Credits`), calibrated Stone ramp (`×0.50 → ×1.65`, `stone_project_weight_cap = 1.25`), **Self-Bypass Friction Guard** (`<= 24` manual Stones/day + 24h cooling-off delay on post-setup gate-loosening Settings edits), VPS-hosted chapter storage (zero Cloudflare KV contention with `medolingo.me`), super-linear deep-focus curve with ~5-min micro-break stitching to train toward 3–4h one-shot sessions, and canonical 39 realms (`plot.md`) paced over ~4 months (`120,000 Qi`), deferring Inner World/Cosmetics to v2.
