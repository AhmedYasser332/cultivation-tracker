# Stage 8: Integrated Quality & Release Verification — Cultivation Tracker & Novel Gate

- **Project:** Cultivation Tracker (`d:\Ahmed\Projects\cultivation`, `cult.medolingo.me`) & Fantasy Simulator Companion Reader (`D:\Ahmed\Projects\other\temp-novel\site`, `novel.medolingo.me`)
- **Lifecycle Track:** `mvp` (`greenfield`, `focused` rigor, `balanced` governance, risk overlays: `external_dependencies`, `concurrency_inventory`)
- **Verification Date:** 2026-12-15

---

## 1. Architecture & Runtime Topology Verified

1. **Two Isolated Subdomains & Two Dedicated Supabase Postgres 17 Projects:**
   - **Project A — `Cultivation` (`dlsxczjbtzykzhsiewec`, `eu-west-1`):**
     - 24 `public` tables + private `internal` schema, strict default-deny RLS (`REVOKE ALL` from `PUBLIC, anon, authenticated`; `GRANT` strictly to `service_role`), append-only triggers on `ledger_entries`, `audit_log`, and `settings_versions`, automatic balance-sync trigger on `account_state`.
     - 26 `SECURITY DEFINER` RPCs (`public.rpc_*`) granted strictly to `service_role`.
     - Canonical seeds live-verified: `39` Halal realms (`0 -> 120,000 Qi`), `settings_versions` v1, singleton `account_state`.
     - Zero novel prose stored anywhere in Cultivation DB (`unlocked_chapters` stores `(novel_slug, chapter_id)` IDs only).
     - Background scheduling: `src/instrumentation.ts` registers `startInProcessSchedulerOnce()`, running every 10 minutes inside the long-lived Node Docker container (promoting due 24h cooling-off edits, polling enabled connectors within the `8/12` Toggl soft cron budget, pruning ephemeral tables daily, and pinging `NOVEL_HEALTH_URL` daily to keep `Novel` Supabase awake). An optional external crontab/trigger may also hit `POST /api/cron/tick` with `Authorization: Bearer <CRON_SECRET>` as belt-and-suspenders redundancy.
   - **Project B — `Novel` (`xygibtrjzfennycqlfua`, `eu-central-1`):**
     - `novel_chapters` & `novel_reading_progress` migrated with strict default-deny RLS (`service_role` only).
     - **0 Cloudflare KV namespaces** (`wrangler.json` stripped of `kv_namespaces`; `functions/api/sync.ts` deleted).
     - All **853 translated Arabic chapters** (with `summary` & `juice` fields where present) pushed live via `npm run chapters:push` using keyset-paginated canonical SHA-256 diffing (`0` `CULTIVATION_GATE_SECRET` on local PC/CLI).
     - Zero static leaks verified at build time (`scripts/check-static-leak.mjs` fails closed if neither local chapter files nor `PROSE_LEAK_CANARIES` / `PROSE_LEAK_CANARY` build env vars are configured, blocks forbidden directories/files, and scans `out/**/*.{js,mjs,txt,html,json,rsc}` for raw UTF-8 and lowercase/uppercase `\uXXXX` hex Unicode-escaped variants across **multi-chapter + summary/juice canaries** — first, middle, and last chapter plus summary/juice). Note: Cloudflare Pages Git builds must set `PROSE_LEAK_CANARIES` (newline/`||`-separated snippets from Ch 1, mid, last, and summary) in Pages build env vars.
     - Host-lock middleware (`functions/_middleware.ts`): rejects all requests whose `Host` header does not match `APP_ORIGIN` (`novel.medolingo.me`) with HTTP `404`, closing the `<project>.pages.dev` and `<hash>.<project>.pages.dev` edge bypass.

2. **User-Confirmed Access Mode (`AUTH_REQUIRED=false` Default) & Day-0 Edge Protection:**
   - Per explicit owner instruction during Stage 7, both `cultivation` and `temp-novel` default to **`AUTH_REQUIRED=false`** (zero password login screen on personal devices).
   - **Preserved Security Boundaries Even in Open Mode:**
     - Same-origin CSRF (`APP_ORIGIN`) verification on all browser state-changing mutations (`POST/PUT/PATCH/DELETE`).
     - Server-to-server `Authorization: Bearer <CULTIVATION_GATE_SECRET>` required on all `/api/v1/gate/*` endpoints.
     - `CRON_SECRET` required on `/api/cron/tick`; `NOVEL_HEALTH_SECRET` required on `novel.medolingo.me/api/health`.
     - Least-privilege tunnel container: `cloudflared` in `docker-compose.yml` is pinned (`cloudflare/cloudflared:2025.11.1`) and receives **ONLY `TUNNEL_TOKEN`** from root `.env` (`chmod 600`), never mounting `.env.local` app/DB secrets.
     - Connector credentials (`Toggl`, `Timestripe`, `Mohasba`) encrypted at rest with `AES-256-GCM` + AAD (`APP_ENCRYPTION_KEY`) and never returned in API responses or JSON backups.
   - **Public Certificate Transparency (CT) Risk & Mandatory Stage 9 Go-Live Edge Gate:** TLS issuance for `cult.medolingo.me` and `novel.medolingo.me` publishes both hostnames to public CT logs; in open-access mode (`AUTH_REQUIRED=false`), non-browser clients could forge `Origin` headers unless edge access control is active. **Mandatory Stage 9 Go-Live Pre-Condition (must be configured BEFORE routing Cloudflare Tunnel / custom domains to live traffic):**
     - Enable Cloudflare Access (Zero Trust Email OTP — zero password to remember, 30-day session cookie) on BOTH `cult.medolingo.me` AND `novel.medolingo.me` (and optionally `*.pages.dev`, in addition to `functions/_middleware.ts` returning `404` for non-`APP_ORIGIN` hosts).
     - Configure the **3 Mandatory Cloudflare Access `Bypass` policies** on the Bearer-authenticated machine-to-machine paths so server-to-server calls are never intercepted by a `302` login redirect:
       1. `cult.medolingo.me/api/v1/gate/*` (protected by `CULTIVATION_GATE_SECRET`)
       2. `cult.medolingo.me/api/cron/tick` (protected by `CRON_SECRET`)
       3. `novel.medolingo.me/api/health` (protected by `NOVEL_HEALTH_SECRET`)
     - *(Alternative if Cloudflare Access is deliberately skipped: toggle `AUTH_REQUIRED=true` + `OWNER_PASSWORD_HASH` atomically on both apps before go-live.)*

---

## 2. Empirical Verification Matrix (Live vs Unit vs Mocked UI)

| Verification Layer | Mode | Exact Command / Evidence | Result |
| :--- | :--- | :--- | :--- |
| **Theme WCAG 2.1 AA Contrast** | Deterministic Script | `node scripts/verify-theme-contrast.mjs` | **PASS** (`210/210` color pairs across 12 Cultivation + 3 Novel themes) |
| **Cultivation Static Checks** | Static Analysis | `npm run typecheck && npm run lint` | **PASS** (`0` TS errors, `0` ESLint errors) |
| **Cultivation Domain & Security Unit Tests** | Unit (Vitest) | `npm run test:unit` | **PASS** (`6` suites, `30/30` tests: seclusion stitching, Dao Heart `adhan` parity, 39 realms + Fledgling spectrum, 24h cooling-off, SSRF/AES-GCM/scrypt) |
| **Cultivation Secret-Free Clean-Env Build** | Build (Docker Parity) | `npm run build` with `.env.local` removed (`output: 'standalone'`) | **PASS** (35 routes compiled cleanly with zero runtime secrets present) |
| **Novel Static Checks + Leak Guard** | Static + Build | `npm run typecheck && npm run lint && npm run build` | **PASS** (`0` TS errors, `0` ESLint errors, `[check-static-leak] PASSED` with fail-closed prose canary + `\uXXXX` hex-escape variants) |
| **Novel Direct DB Push (853 Chapters)** | **LIVE Novel Supabase** | `npm run chapters:push` + `--dry-run` | **PASS** (`853/853` chapters live in `xygibtrjzfennycqlfua`; re-run diff `0` changed) |
| **Cultivation Live DB Migration** | **LIVE Cultivation Supabase** | `0001_initial.sql` + `0002_rpcs.sql` applied & verified | **PASS** (`realms_count=39`, `rpcs_count=26`, `settings_v_count=1`) |
| **Dual-App Live Integration Smoke (853 ch)** | **LIVE Standalone + Wrangler + Both Supabase DBs** | `SMOKE_MIN_CHAPTERS=853 node scripts/smoke-live-integration.mjs` | **PASS** (`8/8` checks: `/api/health`, `/api/bootstrap` 39 realms, `/api/chapters` returning all `853` metadata rows with `0` prose, ch `#853` `402` zero prose, manual entry in DB, unlock ch `#853` via Gate returning prose, progress round-trip in Novel DB) |
| **Non-Existent Chapter Debit Guard** | **LIVE Wrangler + Both Supabase DBs** | `GET /api/chapter/999999` + `POST /api/unlock { chapterId: 999999 }` | **PASS** (`404` on both; zero Spirit Stones/Credits debited) |
| **Playwright E2E & Visual QA** | Local Standalone (`E2E_MOCK_API=1` UI fixture) | `npx playwright test` (`desktop-100`, `desktop-125`, `mobile-360`) | **PASS** (`6/6` tests, zero horizontal overflow on 360px/1440px, `>=44px` tap targets, zero console/page errors; subagent screenshot audit findings fixed) |

---

## 3. Adversarial Audit & Defect Closure Log (Stage 7 Checkpoints + Stage 8 Passes 1–3)

- **Checkpoint 1 (`neon-s7-c1`, `anti-inbitah` — SQL & Domain):** Fixed 9 critical SQL/domain traps (`seclusion_blocks.block_key TEXT`, `pg_temp` mutable block snapshot before split, `internal.promote_due_pending_settings` regex-safe dotted action keys, `adhan` Fajr parity).
- **Checkpoint 2 (`neon-s7-c2`, `anti-inbitah` — Backend Services & Routes):** Verified 26/26 RPC signatures match `0002_rpcs.sql` verbatim; fixed 8 surgical backend bugs + 3 blind spots.
- **Checkpoint 3 (`neon-s7-c3`, `anti-inbitah` — Slices 5–7):** Fixed all 7 critical traps (pre-debit `novelChapterExists()` 404 guard, `viewMode` decoupled from continuous-scroll chapter fetch, inline `loadMoreError`, `ipLoginQueues` memory-leak fix, Timestripe comma input + onBlur clamping, `inFlightRefreshRef` dedupe, pinned `cloudflared` + prose canary).
- **Stage 8 Pass 1 (`neon-s8-1`, Neutral):** Re-verified live smoke across all 853 chapters (`SMOKE_MIN_CHAPTERS=853`, ch `#853`), stripped `.env.local` from `cloudflared`, verified clean-env secret-free `next build`, added Unicode-escape scanning, and formalized transactional clean-reset SQL.
- **Stage 8 Pass 2 (`neon-s8-2`, `anti-inbitah`):** Fixed all 3 high findings + 1 blind spot:
  1. Mandated Cloudflare Access `Bypass` policies for the 3 Bearer-protected machine endpoints (`cult.medolingo.me/api/v1/gate/*`, `cult.medolingo.me/api/cron/tick`, `novel.medolingo.me/api/health`).
  2. Made `check-static-leak.mjs` genuinely fail closed (removed filename fallback) and fixed `toUnicodeEscaped(str, upperHex)` so only `\uXXXX` hex digits are uppercased.
  3. Expanded Pre-Launch Clean Reset SQL to truncate all reconciliation/connector state tables and reset `dao_heart_*` / `toggl_*` columns so no stale state can trigger negative reversals on Day 1.
  4. Aligned `docker-compose.yml` `TUNNEL_TOKEN` with root `.env` (`${TUNNEL_TOKEN:-}`) so Day-2 non-prod/monitoring Compose commands never break at parse time while maintaining least privilege.
- **Stage 8 Pass 3 (`neon-s8-3`, Standard Cap — Saturated):** Caught 1 final high finding in Pre-Launch Clean Reset SQL (missing reset of `timestripe_space_baselines`, `toggl_baseline_connected_at`, `mohasba_baseline_date`, and `custom_rewards.last_redeemed_at` when preserving `connector_secrets`), fixed below along with explicit truncation of `voided_manual_entries`, `toggl_http_budget_log`, `sync_locks`, and `auth_rate_limits`. Adaptive Neon loop reached saturation (`< 2` net-new findings, zero unresolved critical flaws).
- **Stage 8 Final-Review Gate (`opus-s8`, `claude-opus-5-5-high` — One-Shot):** Returned `NEEDS_CHANGES` (3 defects + 2 blind spots), all fixed and re-verified:
  1. Added `D:\Ahmed\Projects\other\temp-novel\site\functions\_middleware.ts` host-lock middleware returning `404` for any non-`APP_ORIGIN` host (`*.pages.dev` / preview alias bypass closed).
  2. Added loopback write-guard to `scripts/smoke-live-integration.mjs` (refuses non-loopback targets unless `SMOKE_ALLOW_PROD_WRITES=1`) and codified strict Stage 9 sequence (`smoke -> stop app -> clean reset -> boot -> read-only checks only`).
  3. Added explicit `docker compose stop cultivation-app` quiesce step (or pre-first-boot execution) around Pre-Launch Clean Reset SQL so the in-process 10-min scheduler or live traffic cannot commit stale pre-reset rows.
  4. Upgraded `scripts/check-static-leak.mjs` to scan multi-chapter + summary/juice canaries (first, middle, last chapter + summary/juice, plus `PROSE_LEAK_CANARIES` CI list).
  5. Promoted Cloudflare Access Email OTP + 3 mandatory Bypass policies to a **Stage 9 Go-Live Gate Pre-Condition** before routing live custom domains.

---

## 4. Known Residual Risks & Pre-Launch Clean Reset Procedure

1. **Docker Daemon Verification Deferred to Linux VPS:** Local Windows workstation did not have Docker Desktop running; `Dockerfile` (`node:22-alpine`, `PORT=3001`, `HOSTNAME=0.0.0.0`, non-root `nextjs`) and `docker-compose.yml` were verified against a secret-free clean-env `next build` and live `.next/standalone/server.js` boot, and will execute `docker compose --profile prod up -d --build` during Stage 9 VPS deployment (with root `.env` containing ONLY `TUNNEL_TOKEN=<token>` and Cloudflare Tunnel ingress pointed to `http://cultivation-app:3001`).
2. **Destructive Vitest DB-Reset Integration Suites (`LIVE_DB_TEST=1`):** The 3 destructive Vitest suites (`tests/integration/*.test.ts`) require `TEST_DATABASE_URL` (direct Postgres password URI) and were not run destructively against the live production `Cultivation` DB; live non-destructive dual-app smoke + 404 guard verified real production RPCs & triggers end-to-end.
3. **Pre-Launch Clean Reset & Strict Stage 9 Go-Live Sequence (Run Once Before Day-1 Real Usage):**
   - **Mandatory Execution Order:**
     1. Run destructive/write-side live smoke (`smoke-live-integration.mjs`) ONLY on loopback / pre-launch environments **BEFORE** the Clean Reset (the script now refuses non-loopback hosts unless `SMOKE_ALLOW_PROD_WRITES=1`).
     2. **Quiesce writers BEFORE executing SQL:** Run the Clean Reset BEFORE first VPS boot, OR stop the container first (`docker compose stop cultivation-app`) so neither the 10-min in-process scheduler nor Novel unlock traffic can hold stale pre-reset snapshots across `TRUNCATE ... COMMIT`.
     3. Configure **Cloudflare Access (Email OTP)** on `cult.medolingo.me` & `novel.medolingo.me` + the **3 mandatory Bypass rules** (`/api/v1/gate/*`, `/api/cron/tick`, `/api/health`) BEFORE routing public custom-domain traffic.
     4. Execute both atomic SQL blocks below on Project A (`Cultivation`) and Project B (`Novel`).
     5. Boot the production stack (`docker compose --profile prod up -d`) and run **read-only** post-deploy verification ONLY (`GET /api/health`, `GET /api/bootstrap`, `GET /api/chapters`).
   - **Project A (`Cultivation` Supabase — atomic transaction preserving `realm_definitions`, `settings_versions`, `connector_secrets`, `owner_auth`, `custom_rewards`):**
     ```sql
     BEGIN;
     TRUNCATE
       public.ledger_entries,
       public.voided_manual_entries,
       public.unlocked_chapters,
       public.idempotency_keys,
       public.audit_log,
       public.seclusion_blocks,
       public.toggl_quarantine,
       public.toggl_raw_entries_cache,
       public.toggl_http_budget_log,
       public.timestripe_goals_state,
       public.mohasba_sync_state,
       public.pending_settings_changes,
       public.sync_locks,
       public.sync_runs,
       public.auth_rate_limits
       RESTART IDENTITY CASCADE;
     UPDATE public.account_state
     SET cumulative_qi = 0,
         stone_balance = 0,
         credit_balance = 0,
         current_realm_rank = 1,
         gate_initialized = false,
         dao_heart_score = 0,
         dao_heart_bonus_pct = 0,
         dao_heart_computed_at = NULL,
         toggl_baseline_connected_at = CASE WHEN toggl_baseline_connected_at IS NOT NULL THEN now() ELSE NULL END,
         toggl_cache_synced_at = NULL,
         toggl_active_entry_json = NULL,
         timestripe_space_baselines = '{}'::jsonb,
         mohasba_baseline_date = CASE WHEN mohasba_baseline_date IS NOT NULL THEN (now() AT TIME ZONE 'Africa/Cairo')::date ELSE NULL END,
         updated_at = now()
     WHERE id = 1;
     UPDATE public.custom_rewards
     SET last_redeemed_at = NULL;
     COMMIT;
     ```
   - **Project B (`Novel` Supabase — preserves all 853 chapters!):**
     ```sql
     BEGIN;
     TRUNCATE public.novel_reading_progress;
     -- DO NOT touch public.novel_chapters (853 translated chapters remain intact).
     COMMIT;
     ```
   - On Day 1 in `cult.medolingo.me` Settings → **تهيئة بوابة الرواية**, set `grandfathered_until_chapter` to the owner's actual last-read chapter and click **"اعتماد وإغلاق التهيئة الأولى للبوابة"** (`finalizeGate: true`).
