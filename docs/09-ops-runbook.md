# Stage 9: Operations, Deployment & Day-2 Runbook — Cultivation Tracker & Novel Gate

- **Project:** Cultivation Tracker (`cult.medolingo.me`) & Companion Novel Gate (`novel.medolingo.me`, optional)
- **Lifecycle Track:** `post_mvp` (Baseline `v1.0.0` + Wave 1–3 through Migration `0014`)
- **Last Updated:** 2026-12-31

---

## 1. Production Topology & Live Infrastructure Map

| Component | Host / Platform | Live Identifier / Target | Storage / Runtime |
| :--- | :--- | :--- | :--- |
| **Cultivation Tracker** | Oracle ARM64 Linux VPS (`ssh vps`, `/srv/cultivation`) | `https://cult.medolingo.me` | Next.js 16 `output: 'standalone'` (`node:22-alpine`, non-root `nextjs`, container port `3001`, host `127.0.0.1:3002:3001`) behind Caddy (`n8n-docker-caddy_default`) |
| **Cultivation DB (Project A)** | Supabase Postgres 17 (`eu-west-1`) | Project ref `dlsxczjbtzykzhsiewec` | Migrations `0001`–`0014` (`public` + RLS-locked `internal.inner_demon_*` & `internal.shop_inventory`), strict default-deny RLS (`service_role` only), zero RPC overloads, 39 Halal realms, **zero novel prose** |
| **Chrome Extension HUD** | Local Chrome (Unpacked MV3) | `extensions/toggl-seclusion-hud/` (`v1.6.0`) | Runs locally on `https://track.toggl.com/*` (`0` Toggl API calls); syncs config & active buffs from `https://cult.medolingo.me/api/hud/config` |
| **Novel Reader (Optional)** | Companion Reader / Gate API | `https://novel.medolingo.me` (if active) | Authorized via `cult.medolingo.me/api/v1/gate/*` (`CULTIVATION_GATE_SECRET`); daily keep-alive runs only when `NOVEL_HEALTH_URL` + `NOVEL_HEALTH_SECRET` are configured |
| **DNS Zone** | Cloudflare | `medolingo.me` | `cult.medolingo.me` routed to VPS Caddy (automatic Let's Encrypt HTTPS) |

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

## 3. Authentication & Security Gate (Active Production Mode)

Production currently runs with **`AUTH_REQUIRED=true`** and `OWNER_PASSWORD_HASH` (180-day `HttpOnly` session cookie via `SESSION_TTL_DAYS = 180` in `src/server/security/auth.ts`, plus per-IP brute-force lockout in `auth_rate_limits`). Machine-to-machine endpoints (`/api/v1/gate/*`, `/api/cron/tick`) authenticate via dedicated `Authorization: Bearer <SECRET>` headers.

*(If you ever switch to `AUTH_REQUIRED=false` behind Cloudflare Zero Trust Access instead, create Self-Hosted Access apps for `cult.medolingo.me` and `novel.medolingo.me` and add the 3 mandatory `Bypass` rules for `cult.medolingo.me/api/v1/gate/*`, `cult.medolingo.me/api/cron/tick`, and `novel.medolingo.me/api/health`.)*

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
- Standard release deployment from local workspace (`d:\Ahmed\Projects\cultivation`):
  ```powershell
  git archive --format=tar.gz -o /tmp/cultivation-release.tar.gz HEAD
  scp /tmp/cultivation-release.tar.gz vps:/tmp/cultivation-release.tar.gz
  ssh vps "tar -xzf /tmp/cultivation-release.tar.gz -C /srv/cultivation && rm -f /tmp/cultivation-release.tar.gz && cd /srv/cultivation && docker compose up -d --build"
  curl.exe -fsS https://cult.medolingo.me/api/health
  ```
  *(Preserves server-only `/srv/cultivation/.env.local` and `/srv/cultivation/docker-compose.override.yml`, which are not tracked in Git.)*
- **SQL Migrations Note:** Apply new `supabase/migrations/00XX_*.sql` files against `dlsxczjbtzykzhsiewec` before deploying app code that depends on them. Note that `0012_part2_sql_editor.sql` packages the 3 `DELETE`-containing functions from `0012` for Supabase SQL Editor execution where `apply_migration` blocks `DELETE` statements.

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
- **App-Level Backup v2 (`GET /api/backup/export` & Vault `POST /api/vault/export`):**
  - Public JSON export (`النسخة الاحتياطية` in Settings) exports ledger, settings versions, realms, shop inventory/catalog, unlocked chapter IDs, and custom rewards (strictly zero Vault metadata and zero `connector_secrets`/`owner_auth`).
  - Paired encrypted Vault archive (`archive-v2.bin`, AES-256-GCM) exports all `internal.inner_demon_*` seals, historical `pricing_json` buckets, milestones, and crisis logs; restore is verified atomically in SQL via `internal.inner_demon_verify_import()`.
- **Database-Level Backup:** Use Supabase Dashboard → Database → Backups or periodic `pg_dump` for `dlsxczjbtzykzhsiewec` (and `xygibtrjzfennycqlfua` if novel DB is active).

### 9.3 Common Troubleshooting
| Symptom | Root Cause | Fix |
| :--- | :--- | :--- |
| Novel reader returns `503 Gate unavailable` | `cult.medolingo.me` VPS container is stopped, unreachable, or `CULTIVATION_GATE_SECRET` mismatched | Check `docker ps` & `docker logs cultivation-app`; verify `CULTIVATION_GATE_SECRET` matches on both VPS `.env.local` and Cloudflare Pages |
| Gate or Cron returns `302` / HTML login page | Missing Cloudflare Access `Bypass` rule | Add the 3 Bypass rules in Section 3 for `/api/v1/gate/*`, `/api/cron/tick`, and `/api/health` |
| `404` on `fantasy-simulator-novel.pages.dev` | Expected by design (`functions/_middleware.ts` host lock) | Always browse via `https://novel.medolingo.me` |
| `403 CSRF_ORIGIN_MISMATCH` on mutations | `APP_ORIGIN` env var doesn't match actual HTTPS origin | Set `APP_ORIGIN=https://cult.medolingo.me` (VPS) and `APP_ORIGIN=https://novel.medolingo.me` (Pages) with no trailing slash |
| Toggl sync shows `skipped_budget` | Hit `8/12` hourly cron budget (free plan allows ~30/hr, app enforces conservative 12/hr ceiling) | Wait for next hourly window, or click manual Sync (uses reserved `4/12` manual budget) |
| Enabling `AUTH_REQUIRED=true` rejects valid password | Unescaped `$` inside `.env.local` expanded by `@next/env` | Escape every `$` in `OWNER_PASSWORD_HASH` as `\$` in `.env.local`, or pass via Docker `environment:` |
