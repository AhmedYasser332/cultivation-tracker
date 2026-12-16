# Stage 9: Operations, Deployment & Day-2 Runbook — Cultivation Tracker & Novel Gate

- **Project:** Cultivation Tracker (`cult.medolingo.me`) & Fantasy Simulator Companion Reader (`novel.medolingo.me`)
- **Lifecycle Track:** `mvp` (`greenfield`, `focused` rigor, `balanced` governance)
- **Date:** 2026-12-15

---

## 1. Production Topology & Live Infrastructure Map

| Component | Host / Platform | Live Identifier / Target | Storage / Runtime |
| :--- | :--- | :--- | :--- |
| **Cultivation Tracker** | Linux VPS (`Docker Compose`) | `https://cult.medolingo.me` | Next.js 16 `output: 'standalone'` (`node:22-alpine`, non-root `nextjs`, `127.0.0.1:3001`) behind pinned `cloudflare/cloudflared:2025.11.1` (or VPS reverse proxy) |
| **Cultivation DB (Project A)** | Supabase Postgres 17 (`eu-west-1`) | Project ref `dlsxczjbtzykzhsiewec` | 24 `public` tables + private `internal` schema, strict default-deny RLS (`service_role` only), 26 `SECURITY DEFINER` RPCs, 39 Halal realms, **zero novel prose** |
| **Novel Reader** | Cloudflare Pages + Pages Functions | `https://novel.medolingo.me` (Pages project `fantasy-simulator-novel`) | Static Next.js export (`out/`) + pure Web-Standard Pages Functions (`functions/`), **0 Cloudflare KV namespaces**, host-locked via `functions/_middleware.ts` |
| **Novel DB (Project B)** | Supabase Postgres 17 (`eu-central-1`) | Project ref `xygibtrjzfennycqlfua` | `novel_chapters` (853 Arabic chapters + summaries/juice) & `novel_reading_progress`, strict default-deny RLS (`service_role` only) |
| **DNS Zone** | Cloudflare | `medolingo.me` | `novel.medolingo.me` CNAME → `fantasy-simulator-novel.pages.dev` (proxied); `cult.medolingo.me` routed via Cloudflare Tunnel CNAME (or VPS A record) |

---

## 2. Pre-Launch Clean Reset (Executed & Quiesced Procedure)

Both live Supabase databases were reset atomically via `supabase_mcp` **prior to first production boot** and verified:
- **Cultivation (`dlsxczjbtzykzhsiewec`):** `cumulative_qi = 0`, `stone_balance = 0`, `credit_balance = 0`, `current_realm_rank = 1`, `gate_initialized = false`, `realms_count = 39`, `ledger_count = 0`, `unlocked_count = 0`.
- **Novel (`xygibtrjzfennycqlfua`):** `chapters_count = 853` (100% preserved), `progress_count = 0`.

### If You Ever Need to Re-Run a Full Clean Reset Later
1. **Quiesce writers first** (never `TRUNCATE` while the 10-min in-process scheduler or Novel unlock traffic is live):
   ```bash
   docker compose stop cultivation-app
   ```
2. Run the atomic SQL blocks in [`docs/08-release-verification.md`](08-release-verification.md) Section 4 against Project A (`Cultivation`) and Project B (`Novel`). **NEVER** truncate `public.novel_chapters`, `public.realm_definitions`, or `public.settings_versions`.
3. Restart the stack:
   ```bash
   docker compose --profile prod up -d
   ```

---

## 3. Mandatory Go-Live Security Gate: Cloudflare Access + 3 Bypass Rules

Per owner decision, both apps run with **`AUTH_REQUIRED=false`** by default (zero password wall on personal devices). Because TLS issuance publishes `cult.medolingo.me` and `novel.medolingo.me` in public Certificate Transparency logs, complete these steps in **Cloudflare Zero Trust Dashboard** before sending real daily traffic:

1. **Enable Cloudflare Zero Trust (Free Plan):** Visit `https://one.dash.cloudflare.com/` for account `medolingo.me` and activate Zero Trust (`teams_free`).
2. **Create Self-Hosted Access Applications (Email OTP — 30-day session cookie):**
   - App 1: `cult.medolingo.me` → Policy: **Allow** where Email is the owner's email.
   - App 2: `novel.medolingo.me` → Policy: **Allow** where Email is the owner's email.
   - *(Note: `fantasy-simulator-novel.pages.dev` and preview `*.fantasy-simulator-novel.pages.dev` are already hard-blocked at the Worker edge with HTTP `404` by `functions/_middleware.ts`.)*
3. **Create the 3 Mandatory `Bypass` Applications/Policies (CRITICAL):**
   Machine-to-machine endpoints authenticate with dedicated `Authorization: Bearer <SECRET>` headers and **must never** be intercepted by a Cloudflare Access `302` login redirect:
   1. `cult.medolingo.me/api/v1/gate/*` → Action: **Bypass** (Everyone) — protected by `CULTIVATION_GATE_SECRET`.
   2. `cult.medolingo.me/api/cron/tick` → Action: **Bypass** (Everyone) — protected by `CRON_SECRET`.
   3. `novel.medolingo.me/api/health` → Action: **Bypass** (Everyone) — protected by `NOVEL_HEALTH_SECRET`.
4. **Alternative (Without Cloudflare Access):** Toggle `AUTH_REQUIRED=true` + `OWNER_PASSWORD_HASH` atomically on both `cult.medolingo.me` and `novel.medolingo.me` (remember to escape `$` as `\$` if putting `scrypt$...` inside `.env.local`, or pass via Docker `environment:`).

---

## 4. Deploying `cult.medolingo.me` on Linux VPS

### 4.1 Prepare Directory & Secrets (Least Privilege)
On the Linux VPS (e.g., `/opt/cultivation`):

1. Clone or sync `d:\Ahmed\Projects\cultivation` (never copy local `.env.local` with `127.0.0.1` URLs verbatim; generate production values below).
2. Create **root `.env`** (`chmod 600 .env`) — consumed **ONLY** by `cloudflared` (never contains DB/app secrets):
   ```dotenv
   TUNNEL_TOKEN=<cloudflare-tunnel-token-for-cult-medolingo-me>
   ```
3. Create **`.env.local`** (`chmod 600 .env.local`) — consumed **ONLY** by `cultivation-app`:
   ```dotenv
   NODE_ENV=production
   PORT=3001
   HOSTNAME=0.0.0.0

   # Public canonical origin (enforces same-origin CSRF)
   APP_ORIGIN=https://cult.medolingo.me
   AUTH_REQUIRED=false

   # Project A: Cultivation Supabase (eu-west-1)
   SUPABASE_URL=https://dlsxczjbtzykzhsiewec.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<cultivation-service-role-key>

   # AES-256-GCM connector vault key (32-byte base64 or 64-char hex)
   APP_ENCRYPTION_KEY=<same-or-fresh-32-byte-secret>

   # Shared server-to-server secrets (MUST match novel.medolingo.me Cloudflare Pages secrets)
   CULTIVATION_GATE_SECRET=<shared-gate-secret>
   NOVEL_HEALTH_SECRET=<shared-novel-health-secret>
   NOVEL_HEALTH_URL=https://novel.medolingo.me/api/health

   # Internal cron secret (for optional external crontab redundancy)
   CRON_SECRET=<strong-random-cron-secret>
   ```
   > **Secret Hygiene Rule:** Never commit `.env` or `.env.local` to Git. Keep `chmod 600 .env .env.local`.

### 4.2 Reverse Proxy (Live VPS Caddy Setup — Active) or Optional Cloudflare Tunnel
**Active Live Setup on Oracle ARM64 VPS (`132.145.235.121`):**
- Working directory: `/srv/cultivation` (alongside `/srv/mohasba` and `/srv/mohasba-test`).
- `/srv/cultivation/docker-compose.override.yml` binds host `127.0.0.1:3002:3001` (avoiding `mohasba-test-app` on `3001`) and joins external Docker network `n8n-docker-caddy_default`.
- `/opt/n8n-docker-caddy/caddy_config/Caddyfile` proxies `cult.medolingo.me` → `cultivation-app:3001` with automatic Let's Encrypt HTTPS and forwarded headers (`X-Forwarded-For`, `X-Forwarded-Proto`, stripping untrusted `CF-Connecting-IP` while DNS is `DNS Only`).
- Build & start:
  ```bash
  cd /srv/cultivation
  docker compose up -d --build
  docker compose ps
  docker logs -f cultivation-tracker --tail 50
  ```

*(Optional Alternative — Cloudflare Tunnel:* In Cloudflare Zero Trust → **Networks → Tunnels**, create tunnel `cultivation-vps`, store ONLY `TUNNEL_TOKEN=<token>` in `/srv/cultivation/.env` (`chmod 600`), route `cult.medolingo.me -> http://cultivation-app:3001`, and run `docker compose --profile prod up -d --build`.)*

---

## 5. Deploying `novel.medolingo.me` on Cloudflare Pages

### 5.1 Production Environment Variables & Secrets
On Cloudflare Pages project **`fantasy-simulator-novel`** (`Production` environment):
- **Plaintext variables (authoritative in `wrangler.json` `"vars"` so `wrangler pages deploy` never clears them; overridden locally by `.dev.vars`):**
  - `APP_ORIGIN` = `https://novel.medolingo.me`
  - `CULTIVATION_API_URL` = `https://cult.medolingo.me`
  - `AUTH_REQUIRED` = `false`
  - `NOVEL_SLUG` = `fantasy-simulator`
- **Encrypted Secrets:**
  - `NOVEL_SUPABASE_URL` = `https://xygibtrjzfennycqlfua.supabase.co`
  - `NOVEL_SUPABASE_SERVICE_ROLE_KEY` = `<novel-service-role-key>`
  - `CULTIVATION_GATE_SECRET` = `<exact-same-secret-as-cultivation>`
  - `NOVEL_SESSION_SECRET` = `<strong-random-session-secret>`
  - `NOVEL_HEALTH_SECRET` = `<exact-same-secret-as-cultivation>`
- **If using Git CI builds (optional):** set `PROSE_LEAK_CANARIES` (`||`-separated snippets from Ch 1, mid, last, and summary) in Pages Build Env Vars so `check-static-leak.mjs` never fails closed in a clean CI checkout.
- **KV Cleanup:** Confirm **zero** KV namespace bindings remain attached to `fantasy-simulator-novel` (legacy `NOVEL_SYNC` removed).

### 5.2 Build & Direct Deploy Command
From `D:\Ahmed\Projects\other\temp-novel\site`:
```powershell
npm run deploy
```
This runs `next build && node scripts/check-static-leak.mjs` (4-canary / 12-variant leak check) and deploys `out/` + `functions/` to `fantasy-simulator-novel` (`production` branch → `https://novel.medolingo.me`).

---

## 6. Publishing New Translated Chapters (`npm run chapters:push`)

When new translated chapters are ready locally in `D:\Ahmed\Projects\other\temp-novel\translated_chapters\`:

1. Ensure `D:\Ahmed\Projects\other\temp-novel\site\.env.push.local` contains **ONLY** `NOVEL_SUPABASE_URL`, `NOVEL_SUPABASE_SERVICE_ROLE_KEY`, and `NOVEL_SLUG=fantasy-simulator` (**never** put `CULTIVATION_GATE_SECRET` on local CLI).
2. Preview the SHA-256 diff first (read-only):
   ```powershell
   Set-Location "D:\Ahmed\Projects\other\temp-novel\site"
   npm run chapters:push -- --dry-run
   ```
3. Push only new/modified chapters directly to `Novel` Supabase:
   ```powershell
   npm run chapters:push
   ```
No Cloudflare Pages redeploy is needed when adding chapters — the reader queries `Novel` Supabase live!

---

## 7. Post-Deploy Read-Only Verification Checklist

> **WARNING:** Never run `scripts/smoke-live-integration.mjs` against production after Clean Reset (it writes permanent append-only ledger entries and is now guarded to refuse non-loopback URLs). Run **read-only** checks only:

1. **Cultivation Health:** `GET https://cult.medolingo.me/api/health` → `200 { "ok": true, "db": "ok", ... }`
2. **Cultivation Clean State:** `GET https://cult.medolingo.me/api/bootstrap` → `200`, `realms.length === 39`, `account.cumulative_qi === 0`, `account.gate_initialized === false`
3. **Novel Metadata Index (0 Prose):** `GET https://novel.medolingo.me/api/chapters` → `200`, `chapters.length === 853`, zero `content` / `summary` fields
4. **Host-Lock Check (`*.pages.dev` Blocked):** `GET https://fantasy-simulator-novel.pages.dev/api/chapters` → `404 Not Found`
5. **Novel Health Keep-Alive Auth:**
   - Without token: `GET https://novel.medolingo.me/api/health` → `401`
   - With `Authorization: Bearer <NOVEL_HEALTH_SECRET>`: → `200 { "ok": true }`
6. **Locked Chapter Fail-Closed Check:** `GET https://novel.medolingo.me/api/chapter/853` → `402` with zero prose/summary (or `503` if VPS is not booted yet — still zero prose).

---

## 8. Day-1 First-Run Owner Setup

1. Open `https://cult.medolingo.me` → **الإعدادات → تهيئة بوابة الرواية**.
2. Set `grandfathered_until_chapter` to the last chapter you have already read in *Fantasy Simulator* and click **"اعتماد وإغلاق التهيئة الأولى للبوابة"** (`finalizeGate: true`).
3. Open **الإعدادات → التكاملات**:
   - Connect **Mohasba** (`baseUrl` + token) → Test & Sync.
   - Connect **Timestripe** (token + space IDs) → Test & Sync.
   - Optionally connect **Toggl Track** (API token + workspace + eligible project IDs) → Test & Sync.
4. Pick your preferred theme (12 WCAG-AA themes) and desktop navigation layout (Top bar vs Bottom dock) in **الإعدادات → المظهر**.

---

## 9. Day-2 Operations, Scheduling, Backups & Troubleshooting

### 9.1 Background Scheduler & Dual Keep-Alive
- `src/instrumentation.ts` runs `startInProcessSchedulerOnce()` inside the long-lived `cultivation-app` Docker container every **10 minutes**:
  - Promotes any 24h cooling-off `pending_settings_changes` whose `effective_at <= now()`.
  - Syncs enabled connectors (respecting Toggl's `8/12` soft cron HTTP budget per hour).
  - Prunes expired `sessions`, `idempotency_keys`, and old `toggl_http_budget_log` daily.
  - Pings `NOVEL_HEALTH_URL` (`https://novel.medolingo.me/api/health`) every 24 hours with `NOVEL_HEALTH_SECRET` so Supabase Free-tier (`xygibtrjzfennycqlfua`) never auto-pauses after 7 days of inactivity.
- **Optional Belt-and-Suspenders VPS Crontab** (in case container restarts align awkwardly):
  ```cron
  */15 * * * * curl -fsS -X POST http://127.0.0.1:3001/api/cron/tick -H "Authorization: Bearer <CRON_SECRET>" >/dev/null
  ```

### 9.2 Backups & Restore Drill
- **App-Level JSON Backup:** Download anytime from `https://cult.medolingo.me` → الإعدادات → **نسخة احتياطية (JSON)** (`GET /api/backup/export` — exports full ledger, settings versions, realms, unlocked chapter IDs, and custom rewards; intentionally excludes `connector_secrets` and `owner_auth`).
- **Database-Level Backup:** Use Supabase Dashboard → Database → Backups or periodic `pg_dump` for both `dlsxczjbtzykzhsiewec` and `xygibtrjzfennycqlfua`. (Novel prose is also permanently backed up in local `D:\Ahmed\Projects\other\temp-novel\translated_chapters\` and re-syncable anytime via `npm run chapters:push`.)

### 9.3 Common Troubleshooting
| Symptom | Root Cause | Fix |
| :--- | :--- | :--- |
| Novel reader returns `503 Gate unavailable` | `cult.medolingo.me` VPS container is stopped, unreachable, or `CULTIVATION_GATE_SECRET` mismatched | Check `docker ps` & `docker logs cultivation-app`; verify `CULTIVATION_GATE_SECRET` matches on both VPS `.env.local` and Cloudflare Pages |
| Gate or Cron returns `302` / HTML login page | Missing Cloudflare Access `Bypass` rule | Add the 3 Bypass rules in Section 3 for `/api/v1/gate/*`, `/api/cron/tick`, and `/api/health` |
| `404` on `fantasy-simulator-novel.pages.dev` | Expected by design (`functions/_middleware.ts` host lock) | Always browse via `https://novel.medolingo.me` |
| `403 CSRF_ORIGIN_MISMATCH` on mutations | `APP_ORIGIN` env var doesn't match actual HTTPS origin | Set `APP_ORIGIN=https://cult.medolingo.me` (VPS) and `APP_ORIGIN=https://novel.medolingo.me` (Pages) with no trailing slash |
| Toggl sync shows `skipped_budget` | Hit `8/12` hourly cron budget (free plan allows ~30/hr, app enforces conservative 12/hr ceiling) | Wait for next hourly window, or click manual Sync (uses reserved `4/12` manual budget) |
| Enabling `AUTH_REQUIRED=true` rejects valid password | Unescaped `$` inside `.env.local` expanded by `@next/env` | Escape every `$` in `OWNER_PASSWORD_HASH` as `\$` in `.env.local`, or pass via Docker `environment:` |
