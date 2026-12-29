# Stage 4–5 — System Architecture, Data Model, API Contracts & Security Specification

**Status:** Draft (Combined Gate `stage_4_5` — Architecture & Security)  
**Project:** Cultivation Tracker (`cult.medolingo.me`) + `temp-novel` Companion Reader (`novel.medolingo.me`)  
**Rigor / Risk Overlays:** `focused` · `external_dependencies`, `concurrency_inventory`  
**Last Updated:** 2026-12-15  
**Upstream Approved Baselines:**
- [docs/00-discovery-qa.md](file:///d:/Ahmed/Projects/cultivation/docs/00-discovery-qa.md) *(Gate `stage_1_2` Approved)*
- [docs/01-discovery.md](file:///d:/Ahmed/Projects/cultivation/docs/01-discovery.md) *(Gate `stage_1_2` Approved)*
- [docs/02-requirements.md](file:///d:/Ahmed/Projects/cultivation/docs/02-requirements.md) *(Gate `stage_1_2` Approved)*
- [docs/03-ux-flows.md](file:///d:/Ahmed/Projects/cultivation/docs/03-ux-flows.md) *(Gate `stage_3` Approved)*

---

## 1. Architecture / Stack / Trade-offs

### 1.1 Architectural Style & Guiding Principles
Cultivation Tracker is a **single-owner, stateless VPS modular monolith** (`cult.medolingo.me`) backed by its own dedicated **Supabase PostgreSQL** project (`Cultivation`, `eu-west-1`), cleanly decoupled from the upgraded **Cloudflare Pages** companion reader (`novel.medolingo.me`, separate repository `D:\Ahmed\Projects\other\temp-novel\site`) backed by its own independent **Supabase PostgreSQL** project (`Novel`, `eu-central-1`).

1. **Strict Product & Database Separation Across Two Subdomains:**
   - **`cult.medolingo.me` + `Cultivation` Supabase (`eu-west-1`):** Owns the Cultivation UI (Sanctum, Shop, Ledger, Settings), background polling scheduler, encrypted external connector vault, financial ledger, `unlocked_chapters` (IDs only), and the authoritative server-to-server Gate Authorization & Spend REST API (`/api/v1/gate/*`). It **never** stores, reads, or renders novel chapter prose and **never** holds `Novel` Supabase credentials.
   - **`novel.medolingo.me` + `Novel` Supabase (`eu-central-1`):** Owns the Arabic novel reading UI (Chapters List, 3-mode Reader, Top+Bottom Nav, Continuous Scroll), private chapter payloads (`novel_chapters`, ~853+ chapters, ~15–20 MB), and reading progress (`novel_reading_progress`). It stores **zero** static chapter/summary files and **zero** Cloudflare KV data; Cloudflare Pages Functions authorize access/unlocks against `cult.medolingo.me/api/v1/gate/*` (fail-closed `503`) and fetch unlocked prose & reading progress directly from `Novel` Supabase.
2. **Stateless Docker Runtime + ACID Postgres Core:**
   - All durable state lives across the two cleanly isolated Supabase PostgreSQL projects. The Linux VPS Docker container (`node:22-alpine`, Next.js `output: 'standalone'`) is **100% stateless**: losing or replacing the VPS loses zero data and requires zero local volume backups.
3. **Pure Portable Domain Core (`NFR-07`):**
   - `src/domain/*` contains 100% framework-agnostic pure TypeScript (zero `next/*`, `react`, `@supabase/*`, DOM, or Node `fs`/`crypto` imports) covering Seclusion overlap resolution & stitching, super-linear bracket math, Dao Heart scoring, 39-realm progression, 24h cooling-off diff classification, and reconciliation math. Future Tauri Desktop or Capacitor Mobile wrappers reuse 100% of business logic unchanged.
4. **Proportional, Practical Security (`NFR-02`):**
   - Protects real third-party credentials (`Toggl`, `Timestripe`, `Mohasba mhs_dt_*`), prevents casual novel-gate bypasses, and guarantees financial atomicity without unnecessary enterprise security theater (no KMS, no OAuth/RBAC/multi-tenant machinery, no rotating refresh-token chains).

### 1.2 System Context & Deployment Topology

```mermaid
flowchart LR
  subgraph UserDevices["Owner Devices (Desktop & Mobile >=360px)"]
    CultUI["cult.medolingo.me<br/>Online-First PWA + Read-Only Offline Shell"]
    NovelUI["novel.medolingo.me<br/>Upgraded temp-novel Reader (SPA /read?ch=N)"]
    UploadCLI["Local PC / Agent CLI<br/>npm run chapters:push (SHA-256 Incremental)"]
  end

  subgraph Cloudflare["Cloudflare Edge"]
    CFPages["Cloudflare Pages (fantasy-simulator-novel)<br/>Static SPA Shell (0 chapter/summary files)<br/>+ Pages Functions (/api/*, /chapter/:id 302)"]
    Tunnel["Cloudflare Tunnel (cloudflared)<br/>HTTPS Edge -> 127.0.0.1:3001 (0 open VPS ports)"]
  end

  subgraph VPS["Linux VPS (Docker Compose — 100% Stateless)"]
    NextApp["cultivation-app (Node 22 Alpine, Next.js 16 Standalone)<br/>src/app/* -> src/server/* -> src/domain/*<br/>+ In-Process Scheduler (10m/15m + Dual Keep-Alive)"]
  end

  subgraph Databases["Two Isolated Supabase Projects (RLS Default-Deny)"]
    CultPG[("Cultivation Postgres (eu-west-1)<br/>Ledger · Settings · Sync · unlocked_chapters (IDs only)")]
    NovelPG[("Novel Postgres (eu-central-1)<br/>novel_chapters (Prose/Summary/Juice) · novel_reading_progress")]
  end

  subgraph ExternalAPIs["External Connectors (Server-Side Only, 10s Timeout)"]
    Toggl["Toggl Track API v9<br/>(Hard <=12 req/60m Budget)"]
    Timestripe["Timestripe API v3<br/>(Paginated GET /goals/)"]
    Mohasba["mohasba.medolingo.me<br/>(mhs_dt_* + Full GET /api/bootstrap)"]
  end

  CultUI -- "HTTPS + Host-Only HttpOnly Cookie" --> Tunnel
  Tunnel --> NextApp
  NovelUI -- "HTTPS + Host-Only HttpOnly Cookie (Same-Origin)" --> CFPages
  CFPages -- "HTTPS + Bearer CULTIVATION_GATE_SECRET<br/>(Auth / Authorize / Unlock / Bundles)" --> Tunnel
  CFPages -- "NOVEL_SUPABASE_SERVICE_ROLE_KEY<br/>(Chapters & Progress ONLY after Gate OK)" --> NovelPG
  UploadCLI -- "NOVEL_SUPABASE_SERVICE_ROLE_KEY<br/>(Direct Incremental Upsert — 0 Gate Secret)" --> NovelPG
  NextApp -- "Daily GET /api/health Keep-Alive" --> CFPages
  NextApp -- "SUPABASE_SERVICE_ROLE_KEY (HTTPS)" --> CultPG
  NextApp -- "Decrypted API Tokens (AES-256-GCM)" --> Toggl
  NextApp --> Timestripe
  NextApp --> Mohasba
```

### 1.3 Technology Stack & Key Trade-Offs (ADRs)

| Decision Area | Chosen Option | Rejected Alternatives | Engineering Rationale & Trade-Offs |
| :--- | :--- | :--- | :--- |
| **App Framework & Runtime** | **Next.js 16 App Router (`output: 'standalone'`), React 19, TypeScript 5, Tailwind CSS v4, Zod 4** on **Docker `node:22-alpine`** (`127.0.0.1:3001`, `mem_limit: 1024m`) | Separate Express/Fastify API + Vite SPA; Cloudflare Workers | Matches Mohasba's proven VPS Docker stack; zero Workers 50-subrequest/CPU caps; allows native Node `crypto` (`scrypt`, `aes-256-gcm`) and an in-process background scheduler. |
| **Database & Access Layer** | **Dedicated Supabase PostgreSQL + `@supabase/supabase-js` (server-only `service_role`) + Raw Versioned SQL Migrations (`supabase/migrations/*.sql`) + Atomic Postgres RPCs** | Embedded SQLite on VPS volume; Local Postgres container; Prisma/Drizzle ORM | User-preferred parity with Mohasba; keeps VPS 100% stateless; Postgres `pg_advisory_xact_lock` + `INSERT ... ON CONFLICT DO NOTHING` + `AFTER INSERT` balance trigger give airtight ACID financial invariants without ORM bloat fighting raw RPCs. Trade-off: requires 7-day Free Tier keep-alive (solved automatically by the 10-min scheduler). |
| **Ingress / Reverse Proxy** | **Cloudflare Tunnel (`cloudflared` sidecar in `docker-compose.yml`)** exposing `cult.medolingo.me` | Public Caddy/Nginx on ports `80/443` | Identical to Mohasba's `docker-compose.yml`; zero exposed inbound ports on VPS, automatic TLS, and low-latency Cloudflare-backbone hops from `novel.medolingo.me` Pages Functions to `cult.medolingo.me`. |
| **Private Chapter Payloads (~853 ch, ~15–20 MB)** | **Independent `Novel` Supabase Postgres (`eu-central-1`, table `novel_chapters`)** (`content`, `summary`, `juice`, generated `has_summary`/`has_juice`, `content_hash`) | Co-located inside `Cultivation` DB; VPS Docker disk volume; Private Supabase Storage bucket; Cloudflare KV | Clean domain isolation (`Novel` DB holds zero Cultivation state; `Cultivation` DB stays ~2 MB forever); ~15–20 MB is `< 4%` of Supabase's 500 MB DB quota; zero Cloudflare KV contention with `medolingo.me`; stateless VPS. Trade-off: adds one ~50 ms authorize-then-fetch hop in `novel.medolingo.me` Pages Function and requires a lightweight daily keep-alive ping to `novel.medolingo.me/api/health`. |
| **Novel Reading Progress Sync** | **`Novel` Supabase table `novel_reading_progress`** accessed directly by `novel.medolingo.me` Pages Function `/api/progress` | Legacy `NOVEL_SYNC` Cloudflare KV (`functions/api/sync.ts`) | Eliminates **100%** of Cloudflare KV writes from `novel.medolingo.me` (protecting `medolingo.me`'s shared 1,000 KV writes/day quota), removes legacy `Access-Control-Allow-Origin: *`, and keeps reading progress cleanly inside the `Novel` domain decoupled from Cultivation's permanent `unlocked_chapters`. |
| **Background Sync & Dual Keep-Alive** | **In-process Node scheduler** (`instrumentation.ts` / singleton timer loop) + Postgres `sync_locks` single-flight mutex (60s lease renewal + fencing) + `POST /api/cron/tick` (`CRON_SECRET`) fallback + daily `GET https://novel.medolingo.me/api/health` ping | Host VPS `crontab` only | Self-contained inside Docker (zero host crontab drift), shares the DB sliding-window Toggl quota (`<= 12 req/60m`) seamlessly with manual `Sync Now`, and keeps **both** `Cultivation` Supabase (every 10 min) and `Novel` Supabase (daily via `/api/health`, zero `Novel` DB keys on VPS) permanently active. |
| **Offline Strategy (`cult.medolingo.me`)** | **Online-First PWA + Read-Only Offline Snapshot** (precached App Shell/fonts/icons + `NetworkOnly` for `/api/*` + `localStorage` read-only last snapshot) | Full IndexedDB Outbox + CRDT sync engine (Mohasba model) | Cultivation's 3 connectors are online APIs and Spirit Stone spending / novel unlocks require server-side ACID consensus; read-only offline viewing avoids complex offline balance-conflict machinery in MVP while keeping `src/domain/*` ready for future native wrappers. |
| **Chapter Upload Pipeline** | **Incremental SHA-256 CLI (`npm run chapters:push` in `temp-novel`)** writing directly to **`Novel` Supabase** (25 ch/batch, canonical hash over `{title, fullTitle, content, summary, juice}`) + **Static Leak Build Guard** | Proxying uploads through `cult.medolingo.me` with `CULTIVATION_GATE_SECRET`; Manual ZIP upload UI | Keeps `CULTIVATION_GATE_SECRET` completely out of local PC / agent CLI environments (zero spend/gate blast radius!), lets agents push new/edited chapters or summaries in seconds with 1 idempotent command, and blocks static chapter/summary leaks at build time. |

### 1.4 Modularity Blueprint & Dependency Boundaries (`NFR-07`)

Strict one-way dependency graph enforced via ESLint `no-restricted-imports` and **600-LOC soft / 900-LOC hard** per-module caps:

```text
src/app/*  ──►  src/client/* (React UI / PWA / Theme Engine)  ──►  src/domain/* (100% Pure TS)
           ──►  src/server/* (API / Scheduler / Connectors)   ──►  src/domain/* (100% Pure TS)
```

| Layer | Modules & Responsibilities |
| :--- | :--- |
| **`src/domain/*`** *(100% Pure TS — zero framework/Node/DOM imports)* | • `types.ts` — Canonical enums, ledger kinds, connector modes, error codes, DTO types.<br>• `seclusion.ts` — Pre-stitch filtering, deterministic higher-`w_p` overlap resolution, micro-break stitching (`same_project` / `any_eligible_project`), effective-dated contiguous half-open `[a, b)` piecewise marginal Qi/Stone curve (`stone_project_weight_cap` applied per segment before duration-weighted average; independent `qi_brackets` and `stone_brackets`).<br>• `dao-heart.ts` — Strict 7-completed-Mohasba-logical-days evaluator using pure `adhan` deterministic Fajr resolution from Mohasba's `GET /api/bootstrap` (`server_now` + `settings`: `rollover_mode`, `iana_timezone`, `latitude`, `longitude`, `calc_method`, `asr_madhhab`, `prayer_offsets.fajr`, falling back to midnight if `MIDNIGHT` or coordinates absent), respecting `active_from`/`archived_at`/`disabled_days_schedule`, absent-row `0.0` scoring, and positive-only linear Qi bonus (`0%..+max_dao_heart_bonus_pct`).<br>• `realms.ts` — 39 canonical Halal realms (`plot.md`, `0 -> 120,000 Qi`), `realm_pacing_scale` scaling, Realm 23 8-color Fledgling Spectrum (`Red → Orange → Yellow → Green → Blue → Indigo → Violet → Blood-Red`), Non-Demotion `Qi Deficit` floor, Realm 39 `OPM` terminal apex guard, multi-realm overflow counter.<br>• `reconciliation.ts` — Pure set-diff calculators for Toggl mutable blocks (`block_key = min(entry_id)`, age-only freeze `end_at < reconcile_from`, constituent-overlap lookback drop rule, predecessor `max(dao_heart_bonus_pct)` inheritance), Timestripe 7-day uncheck/404 diffs, and Mohasba full-window `(action_id, log_date)` diffs.<br>• `cooling-off.ts` — Authoritative Full-Economy 24h Cooling-Off classifier (tightening vs loosening diff over `union(keys(old), keys(new))` for dynamic maps, single-pending-per-key on orthogonal leaves, `gate_initialized` monotonicity, `quarantine_threshold` raise=loosening / lower=tightening, Settings-Only Import diff).<br>• `validation.ts` — Shared Zod schemas (settings bounds, monotonic brackets/realms, manual `effective_date <= today` & `[yesterday, today]` Stone window, `1 <= capped_duration <= raw_duration`).<br>• `i18n/ar.ts` + `shortcuts.ts` + `themes.ts` — Arabic normalization (`أ/إ/آ`, `ة/ه`, `ى/ي`), 12-theme metadata, physical `e.code` shortcut map, Halal terminology guard. |
| **`src/server/*`** *(Node 22 Server-Only)* | • `config/env.ts` — Validated startup environment config (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_ENCRYPTION_KEY`, `CULTIVATION_GATE_SECRET`, `CRON_SECRET`, `OWNER_PASSWORD_HASH`).<br>• `db/supabase.ts` + `db/rpc.ts` — Server-only `service_role` Supabase client + typed wrappers for all Postgres RPCs.<br>• `security/crypto.ts` — `scrypt` password hashing/verification, `AES-256-GCM` encrypt/decrypt with random 12-byte IV & AAD (`source:key_version`), constant-time `timingSafeEqual` bearer comparison, safe HTTPS/non-private-IP SSRF validator for `mohasba_base_url`.<br>• `security/auth.ts` — Session cookie signing/lookup, DB brute-force lockout, same-origin CSRF guard (`Origin`/`Referer` + `Sec-Fetch-Site`).<br>• `connectors/toggl.ts` — Toggl Track v9 client with DB-backed rolling 60-min budget guard (`<= 12 req/60m`, background soft ceiling `8/12`), 10s `AbortSignal.timeout`, project cache (24h TTL).<br>• `connectors/timestripe.ts` — Timestripe v3 paginated `GET /goals/` + explicit `GET /goals/{id}` `404` confirmation client (10s timeout).<br>• `connectors/mohasba.ts` — One-time `POST /api/auth/native/login` token exchange + full-window `GET /api/bootstrap` fetcher + `401` `needs_reconnect` state transition (10s timeout).<br>• `services/sync-orchestrator.ts` — Single-flight locked coordinator (`sync_locks`), 2-min manual cooldown check, isolated per-connector execution, `sync_runs` logging.<br>• `services/scheduler.ts` — In-process timer started once via `src/instrumentation.ts` (10-min tick: Supabase keep-alive + due cooling-off promotion + Timestripe/Mohasba poll; every 15 min: Toggl poll if budget `< 8/12`; daily: prune expired `idempotency_keys` & `sessions` & `> 24h` `toggl_http_budget_log`).<br>• `services/backup-service.ts` — JSON export (excluding secrets & `novel_chapters`), empty-workspace full restore validator, populated-workspace Settings-Only Import routing through `domain/cooling-off.ts`. |
| **`src/client/*`** *(Browser PWA)* | • `api/client.ts` — Fetch wrapper with `sessionStorage`-persisted `Idempotency-Key` manager (§4.3), `401` redirect handler, `focus`/`visibilitychange` refresh hooks.<br>• `store/cultivation-provider.tsx` — Hydrates from `/api/bootstrap`, caches read-only snapshot in `localStorage` for offline display, manages per-device preferences (`ct_atlas_state`, `ct_nav_position`, `ct_font_scale`).<br>• `components/shell/*`, `sanctum/*`, `shop/*`, `ledger/*`, `settings/*`, `overlays/*` — Modular `p26` UI components (`<= 450 LOC` each), `<AppDialog>`, `<CelebrationLayer>`, `<SettingsAdvancedDrawer>`, Mohasba natural sound engine (`public/sounds/natural/*.wav`). |
| **`src/app/*`** *(Thin Next.js App Router)* | • `layout.tsx`, `page.tsx`, `login/page.tsx` — RTL shell, anti-FOUC inline theme/nav/atlas script, self-hosted `Amiri` + `IBM Plex Sans Arabic`.<br>• `api/**` — Thin `force-dynamic` Route Handlers delegating immediately to `src/server/*`. |

---

## 2. Data Model / Security / Contracts

### 2.1 PostgreSQL Schemas & Invariants (Two Isolated Supabase Projects)

In **both** Supabase projects (`Cultivation` `eu-west-1` and `Novel` `eu-central-1`), every table resides in `public` with **Row-Level Security ENABLED** and **zero permissive policies for `anon`/`authenticated`** (`REVOKE ALL ON ALL TABLES/SEQUENCES/FUNCTIONS IN SCHEMA public FROM anon, authenticated; GRANT ALL TO service_role;`). All public RPCs declare `SECURITY DEFINER SET search_path = public, pg_temp` and `REVOKE EXECUTE ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO service_role;`. Internal plpgsql helpers live in a private `internal` schema (never exposed to PostgREST and with zero `EXECUTE` grant to `service_role`).

#### Project A — `Cultivation` Supabase (`supabase/migrations/0001_initial.sql`)

##### Core Ledger, Account State & Realm Tables

| Table | Primary Key / Unique Constraints | Key Columns & DB-Enforced Invariants |
| :--- | :--- | :--- |
| **`account_state`** | `id INTEGER PRIMARY KEY CHECK (id = 1)` *(singleton)* | `current_realm_rank INTEGER NOT NULL DEFAULT 1 CHECK (BETWEEN 1 AND 39)`, `cumulative_qi BIGINT NOT NULL DEFAULT 0`, `stone_balance BIGINT NOT NULL DEFAULT 0`, `credit_balance BIGINT NOT NULL DEFAULT 0`, `gate_initialized BOOLEAN NOT NULL DEFAULT false`, `settings_version INTEGER NOT NULL DEFAULT 1`, `dao_heart_score NUMERIC(5,2) NOT NULL DEFAULT 0`, `dao_heart_bonus_pct NUMERIC(5,2) NOT NULL DEFAULT 0`, `dao_heart_computed_at TIMESTAMPTZ`, `toggl_baseline_connected_at TIMESTAMPTZ`, `toggl_cache_synced_at TIMESTAMPTZ`, `timestripe_space_baselines JSONB NOT NULL DEFAULT '{}'` *(write-once `Record<space_id, iso_timestamp>` per connected space)*, `mohasba_baseline_date DATE`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. |
| **`ledger_entries`** | `id BIGSERIAL PRIMARY KEY` | `source TEXT NOT NULL CHECK (source IN ('toggl','timestripe','mohasba','manual','shop','novel_gate','quarantine'))`, `external_id TEXT`, `kind TEXT NOT NULL CHECK (kind IN ('earn','reconcile_delta','reconcile_reversal','manual_void','spend_stones','buy_bundle','unlock_chapter','redeem_custom'))`, `qi_delta BIGINT NOT NULL DEFAULT 0`, `stone_delta BIGINT NOT NULL DEFAULT 0`, `credit_delta BIGINT NOT NULL DEFAULT 0`, `effective_date DATE NOT NULL`, `title TEXT NOT NULL`, `metadata_json JSONB NOT NULL DEFAULT '{}'`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`.<br>**DB Immutability Trigger:** `BEFORE UPDATE OR DELETE` raises `ERRCODE 'restrict_violation'`.<br>**DB Balance Sync Trigger:** `AFTER INSERT` atomically adds `(qi_delta, stone_delta, credit_delta)` into `account_state` so balances can NEVER drift from `SUM(ledger_entries)`.<br>**Indexes:** `(created_at DESC, id DESC)` (keyset pagination), `(source, created_at DESC)`, `(effective_date, source)` (fast daily manual stone cap query). |
| **`voided_manual_entries`** | `original_ledger_id BIGINT PRIMARY KEY REFERENCES ledger_entries(id)` | `reversal_ledger_id BIGINT NOT NULL UNIQUE REFERENCES ledger_entries(id)`, `voided_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Prevents double-voiding at DB level without mutating `ledger_entries`. |
| **`realm_definitions`** | `rank INTEGER PRIMARY KEY CHECK (BETWEEN 1 AND 39)` | `tier TEXT NOT NULL`, `name_en TEXT NOT NULL`, `name_ar TEXT NOT NULL`, `base_qi_threshold BIGINT NOT NULL CHECK (base_qi_threshold >= 0)`, `lore_summary TEXT NOT NULL`, `breakthrough_sign TEXT NOT NULL`. Seeded with the 39 canonical realms (`0 -> 120,000 Qi`); app + RPC validate strict monotonicity (`rank_k > rank_{k-1}`). |

#### Effective-Dated Settings & 24-Hour Cooling-Off Tables

| Table | Primary Key / Unique Constraints | Key Columns & DB-Enforced Invariants |
| :--- | :--- | :--- |
| **`settings_versions`** | `id BIGSERIAL PRIMARY KEY`, `UNIQUE (version_num)` | `version_num INTEGER NOT NULL`, `effective_from TIMESTAMPTZ NOT NULL`, `config_json JSONB NOT NULL`, `change_summary TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Seeded with `version_num = 1, effective_from = '-infinity'::timestamptz` so Day-1 "import today's sessions" entries always resolve cleanly (with fallback to `version_num = 1`). Append-only (`BEFORE UPDATE OR DELETE` trigger blocked, except `DELETE` of seeded v1 strictly inside `rpc_restore_backup` when `current_setting('app.restore_empty_workspace', true) = 'true'` AND `NOT EXISTS (SELECT 1 FROM ledger_entries)`). **Index:** `(effective_from DESC)` for fast `block.start` point-in-time lookup. |
| **`pending_settings_changes`** | `setting_key TEXT PRIMARY KEY` *(enforces single-pending-per-key)* | `proposed_value JSONB NOT NULL`, `previous_value JSONB NOT NULL`, `reason TEXT NOT NULL`, `queued_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `effective_at TIMESTAMPTZ NOT NULL CHECK (effective_at > queued_at)`. **Index:** `(effective_at ASC)`. |
| **`audit_log`** | `id BIGSERIAL PRIMARY KEY` | `event_type TEXT NOT NULL` (`settings_saved`, `cooling_off_queued`, `cooling_off_replaced`, `cooling_off_cancelled`, `cooling_off_activated`, `gate_initialized`, `breakthrough`, `backup_restored`, `settings_imported`, `manual_voided`, `quarantine_resolved`), `payload_json JSONB NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Append-only trigger. **Index:** `(created_at DESC, id DESC)`. |

#### Connector State, Seclusion Blocks & Quarantine Tables

| Table | Primary Key / Unique Constraints | Key Columns & DB-Enforced Invariants |
| :--- | :--- | :--- |
| **`seclusion_blocks`** | `block_key BIGINT PRIMARY KEY` *(equals `min(constituent_entry_ids)`)* | `source TEXT NOT NULL CHECK (source IN ('toggl','quarantine_late'))`, `settings_version_id BIGINT NOT NULL REFERENCES settings_versions(id)`, `start_at TIMESTAMPTZ NOT NULL`, `end_at TIMESTAMPTZ NOT NULL CHECK (end_at >= start_at)`, `effective_date DATE NOT NULL`, `active_seconds INTEGER NOT NULL CHECK (active_seconds > 0)`, `excluded_gap_seconds INTEGER NOT NULL DEFAULT 0`, `constituent_entry_ids BIGINT[] NOT NULL`, `dao_heart_bonus_pct NUMERIC(5,2) NOT NULL`, `net_qi BIGINT NOT NULL`, `net_stones BIGINT NOT NULL`, `is_frozen BOOLEAN NOT NULL DEFAULT false`, `is_active BOOLEAN NOT NULL DEFAULT true`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.<br>**Indexes:** Partial index `(end_at)` `WHERE is_active = true AND is_frozen = false` (fast mutable reconciliation set), `(effective_date DESC)` `WHERE is_active = true`, GIN `(constituent_entry_ids)` `WHERE is_frozen = true`. |
| **`toggl_quarantine`** | `toggl_entry_id BIGINT PRIMARY KEY` | `workspace_id BIGINT NOT NULL`, `project_id BIGINT`, `description TEXT`, `start_at TIMESTAMPTZ NOT NULL`, `raw_stop_at TIMESTAMPTZ NOT NULL`, `raw_duration_sec INTEGER NOT NULL CHECK (raw_duration_sec > 0)`, `status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','capped','dismissed'))`, `capped_duration_sec INTEGER CHECK (capped_duration_sec IS NULL OR (capped_duration_sec >= 60 AND capped_duration_sec <= raw_duration_sec))`, `effective_stop_at TIMESTAMPTZ`, `resolved_at TIMESTAMPTZ`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`. **Partial Index:** `(created_at DESC) WHERE status = 'pending'`. |
| **`toggl_raw_entries_cache`** | `toggl_entry_id BIGINT PRIMARY KEY` | `workspace_id BIGINT NOT NULL`, `project_id BIGINT`, `description TEXT`, `start_at TIMESTAMPTZ NOT NULL`, `stop_at TIMESTAMPTZ NOT NULL`, `duration_sec INTEGER NOT NULL CHECK (duration_sec > 0)`, `synced_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Replaced atomically (`DELETE` + bulk-insert of current workspace-filtered completed entries + `account_state.toggl_cache_synced_at = now()`) inside `rpc_apply_toggl_sync` so deleted/moved Toggl entries can never linger as ghost rows. Enables non-late `rpc_resolve_quarantine` to reconcile mutable blocks atomically without live Toggl HTTP calls. |
| **`toggl_projects`** | `project_id BIGINT PRIMARY KEY` | `workspace_id BIGINT NOT NULL`, `name TEXT NOT NULL`, `color TEXT`, `active BOOLEAN NOT NULL DEFAULT true`, `fetched_at TIMESTAMPTZ NOT NULL`. |
| **`timestripe_goals_state`** | `goal_id TEXT PRIMARY KEY` | `space_id TEXT NOT NULL`, `title TEXT NOT NULL`, `horizon TEXT`, `status TEXT NOT NULL CHECK (status IN ('baseline_ignored','credited','reversed'))`, `first_credited_at TIMESTAMPTZ`, `settings_version_id BIGINT REFERENCES settings_versions(id)`, `dao_heart_bonus_pct NUMERIC(5,2) NOT NULL DEFAULT 0`, `credited_qi BIGINT NOT NULL DEFAULT 0`, `credited_stones BIGINT NOT NULL DEFAULT 0`, `net_qi BIGINT NOT NULL DEFAULT 0`, `net_stones BIGINT NOT NULL DEFAULT 0`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Preserving immutable `credited_qi`/`credited_stones` and `first_credited_at` guarantees uncheck→re-check restores the exact original reward (`0` farming drift). **Partial Index:** `(first_credited_at DESC) WHERE status = 'credited'`. |
| **`mohasba_sync_state`** | `external_key TEXT PRIMARY KEY` (`"{action_id}:{log_date}"`) | `action_id TEXT NOT NULL`, `log_date DATE NOT NULL`, `settings_version_id BIGINT NOT NULL REFERENCES settings_versions(id)`, `status TEXT NOT NULL CHECK (status IN ('credited','reversed'))`, `net_qi BIGINT NOT NULL DEFAULT 0`, `net_stones BIGINT NOT NULL DEFAULT 0`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Pinning `settings_version_id` keeps action-rule edits strictly prospective without 7-day retroactive clawbacks or floods. **Index:** `(log_date DESC)`. |
| **`mohasba_catalog_cache`** | `id INTEGER PRIMARY KEY CHECK (id = 1)` | `periods_json JSONB NOT NULL`, `actions_json JSONB NOT NULL`, `mohasba_settings_json JSONB NOT NULL`, `fetched_at TIMESTAMPTZ NOT NULL`. |

#### Shop & Novel Gate Unlock Ownership (in `Cultivation` Supabase)

| Table | Primary Key / Unique Constraints | Key Columns & DB-Enforced Invariants |
| :--- | :--- | :--- |
| **`custom_rewards`** | `id UUID PRIMARY KEY DEFAULT gen_random_uuid()` | `title TEXT NOT NULL`, `description TEXT`, `cost_stones INTEGER NOT NULL CHECK (cost_stones > 0)`, `cooldown_minutes INTEGER NOT NULL DEFAULT 0 CHECK (cooldown_minutes >= 0)`, `last_redeemed_at TIMESTAMPTZ`, `is_archived BOOLEAN NOT NULL DEFAULT false`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`. |
| **`unlocked_chapters`** | `PRIMARY KEY (novel_slug, chapter_id)` | `payment_method TEXT NOT NULL CHECK (payment_method IN ('credit','stones'))`, `ledger_entry_id BIGINT NOT NULL REFERENCES ledger_entries(id)`, `unlocked_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Stores **unlock ownership IDs only** (zero chapter prose!). Never deleted during normal operation. |

#### Auth, Secrets, Idempotency, Quota & Observability Tables (in `Cultivation` Supabase)

| Table | Primary Key / Unique Constraints | Key Columns & DB-Enforced Invariants |
| :--- | :--- | :--- |
| **`owner_auth`** | `id INTEGER PRIMARY KEY CHECK (id = 1)` | `password_hash TEXT NOT NULL` (`scrypt$N$r$p$saltHex$hashHex`), `session_epoch INTEGER NOT NULL DEFAULT 1`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. **Startup Precedence (`NEXT_RUNTIME === 'nodejs'`):** On server boot inside `src/instrumentation.ts`, if `OWNER_PASSWORD_HASH` env is set and differs from `owner_auth.password_hash`, atomically update `password_hash`, increment `session_epoch`, and truncate `sessions` so `.env` password rotation immediately revokes all sessions across both `cult.medolingo.me` and `novel.medolingo.me`. If this boot-time sync fails (e.g., transient Supabase outage), **fail fast** (throw/exit non-zero so Docker restarts cleanly, never serving auth with a stale hash). |
| **`auth_rate_limits`** | `ip_hash TEXT PRIMARY KEY` *(SHA-256 of client IP)* | `failed_attempts INTEGER NOT NULL DEFAULT 0`, `locked_until TIMESTAMPTZ`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Keyed per client IP (`CF-Connecting-IP` from Tunnel or forwarded `X-Client-IP` from `novel.medolingo.me` Pages Function): 5 failures → **15-minute capped lockout** for THAT IP only (pruned after 24h), preventing an internet script from globally locking the owner out of both apps! |
| **`sessions`** | `token_hash TEXT PRIMARY KEY` *(SHA-256 of opaque 32-byte random cookie token)* | `user_agent TEXT`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `expires_at TIMESTAMPTZ NOT NULL`. **Index:** `(expires_at)`. Deleting all rows AND incrementing `owner_auth.session_epoch` implements instant "Logout All Devices" across both apps. |
| **`connector_secrets`** | `source TEXT PRIMARY KEY CHECK (source IN ('toggl','timestripe','mohasba'))` | `ciphertext TEXT NOT NULL`, `iv TEXT NOT NULL`, `auth_tag TEXT NOT NULL`, `masked_hint TEXT NOT NULL`, `key_version INTEGER NOT NULL DEFAULT 1`, `status TEXT NOT NULL DEFAULT 'connected' CHECK (status IN ('connected','needs_reconnect','disabled'))`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Never returned in full or included in JSON exports. |
| **`idempotency_keys`** | `key TEXT PRIMARY KEY` | `route TEXT NOT NULL`, `request_params_hash TEXT NOT NULL`, `response_status INTEGER NOT NULL`, `response_body JSONB NOT NULL`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '24 hours'`. **Index:** `(expires_at)`. |
| **`toggl_http_budget_log`** | `id BIGSERIAL PRIMARY KEY` | `endpoint TEXT NOT NULL`, `caller TEXT NOT NULL CHECK (caller IN ('cron','manual_sync','test_connection','refresh_projects'))`, `status_code INTEGER`, `requested_at TIMESTAMPTZ NOT NULL DEFAULT now()`. **Index:** `(requested_at DESC)`. Checked and pre-reserved atomically via `rpc_reserve_toggl_budget` under `pg_advisory_xact_lock(hashtext('toggl_budget'))` BEFORE every outbound Toggl HTTP request. |
| **`sync_locks`** | `lock_key TEXT PRIMARY KEY` (`'sync:toggl'`, `'sync:timestripe'`, `'sync:mohasba'`) | `owner_id TEXT NOT NULL`, `acquired_at TIMESTAMPTZ NOT NULL`, `expires_at TIMESTAMPTZ NOT NULL`. Per-source atomic lease acquire/renew/release (`DELETE ... WHERE lock_key = $1 AND owner_id = $2`). Active syncs renew `expires_at = now() + interval '5 minutes'` every **60 seconds**, and every `rpc_apply_*_sync` performs a **fencing check** (`EXISTS (SELECT 1 FROM sync_locks WHERE lock_key = p_lock_key AND owner_id = p_owner_id AND expires_at > now())`) before committing! |
| **`sync_runs`** | `id BIGSERIAL PRIMARY KEY` | `source TEXT NOT NULL CHECK (source IN ('toggl','timestripe','mohasba'))`, `trigger TEXT NOT NULL CHECK (trigger IN ('cron','manual'))`, `started_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `finished_at TIMESTAMPTZ`, `status TEXT NOT NULL CHECK (status IN ('running','ok','partial','error','skipped_budget','needs_reconnect'))`, `fetched_count INTEGER NOT NULL DEFAULT 0`, `qi_delta BIGINT NOT NULL DEFAULT 0`, `stone_delta BIGINT NOT NULL DEFAULT 0`, `error_code TEXT`, `error_message TEXT`. Always records one row per executed connector (never `'all'`). On boot or `sync_locks` stale-lease takeover, any orphaned `status = 'running'` rows whose corresponding `sync_locks` lease expired are marked `status = 'error', error_code = 'ORPHANED_RUN'`. **Index:** `(source, started_at DESC)` — powers per-source 2-min manual cooldown (`WHERE source = $1 AND trigger = 'manual' AND status IN ('running','ok','partial')`), Sync Diagnostics, and the `"آخر مزامنة منذ ..."` UI indicator directly below `Sync Now`. |

#### Project B — `Novel` Supabase (`D:\Ahmed\Projects\other\temp-novel\supabase\migrations\0001_novel.sql`)

| Table | Primary Key / Unique Constraints | Key Columns & DB-Enforced Invariants |
| :--- | :--- | :--- |
| **`novel_chapters`** | `PRIMARY KEY (novel_slug, chapter_id)` | `novel_slug TEXT NOT NULL`, `chapter_id INTEGER NOT NULL CHECK (chapter_id >= 1)`, `title TEXT NOT NULL`, `full_title TEXT NOT NULL`, `content TEXT NOT NULL`, `summary TEXT`, `juice TEXT`, `has_summary BOOLEAN GENERATED ALWAYS AS (summary IS NOT NULL AND length(btrim(summary)) > 0) STORED`, `has_juice BOOLEAN GENERATED ALWAYS AS (juice IS NOT NULL AND length(btrim(juice)) > 0) STORED`, `content_hash TEXT NOT NULL` *(SHA-256 of canonical JSON `{ title, fullTitle, content, summary, juice }` so edits to summaries/juice/titles always trigger incremental re-upload)*, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.<br>*Note:* Manifest queries select ONLY `(chapter_id, title, full_title, has_summary, has_juice)` — Postgres keeps large `content`/`summary`/`juice` out-of-line in TOAST so manifest queries never touch chapter text bytes. |
| **`novel_reading_progress`** | `novel_slug TEXT PRIMARY KEY` | `chapter_id INTEGER NOT NULL CHECK (chapter_id >= 1)`, `chapter_title TEXT NOT NULL`, `scroll_progress NUMERIC(5,4) NOT NULL DEFAULT 0 CHECK (scroll_progress BETWEEN 0 AND 1)`, `reading_mode TEXT NOT NULL DEFAULT 'full' CHECK (reading_mode IN ('full','summary','juice'))`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`. Completely replaces legacy Cloudflare KV `NOVEL_SYNC` (`0` KV writes) while remaining cleanly isolated inside the `Novel` domain. |

---

### 2.2 Concurrency, Atomic RPCs & Reconciliation Algorithms (`NFR-03`)

#### Single-Owner Financial Serialization (Zero Deadlocks, Zero Double-Spend)
Every mutating RPC starts by acquiring ONE transaction-scoped Postgres advisory lock:
```sql
PERFORM pg_advisory_xact_lock(hashtext('cultivation_ledger_write'));
```
Because this is a single-owner system, serializing all writes through one deterministic lock key costs `< 2 ms` per transaction, eliminates deadlock cycles by construction, and guarantees linearizability across simultaneous Desktop + Mobile + `novel.medolingo.me` + Scheduler writes.

#### Lazy + Scheduled 24-Hour Cooling-Off Promotion (`internal.promote_due_pending_settings()`)
Implemented as a private `internal` schema plpgsql helper (called at the start of every write RPC inside `cultivation_ledger_write`, by the 10-min scheduler via `rpc_promote_due_settings`, AND lazily via a fast lock-free `IF EXISTS (SELECT 1 FROM pending_settings_changes WHERE effective_at <= now())` guard on `/api/bootstrap`, `/api/v1/gate/novels/[slug]/state`, and `/api/v1/gate/novels/[slug]/chapters/[id]/authorize`):
1. Select all rows from `pending_settings_changes WHERE effective_at <= now()` grouped by distinct `effective_at` in `effective_at ASC` order.
2. For each distinct `effective_at` timestamp group in chronological order:
   - Merge ONLY the orthogonal leaf values for that group into the latest `settings_versions.config_json` (`toggl.qi_brackets` and `toggl.stone_brackets` are stored as **two independent arrays** `Array<{ startMin, endMin, mult }>` so `toggl.stone_brackets` promotion atomically replaces stone brackets with zero merge ambiguity while `toggl.qi_brackets` remains strictly immediate; similarly for Mohasba actions, `.mode_and_stones` is stored cleanly orthogonal to `.base_qi`/`.dao_heart_enabled`).
   - Insert a dedicated `settings_versions` row with `version_num = latest.version_num + 1` and `effective_from = GREATEST(group.effective_at, latest.effective_from + interval '1 millisecond')` so earlier-matured settings take effect at their exact `effective_at` without being delayed by later due rows.
   - Increment `account_state.settings_version`, delete the promoted rows from `pending_settings_changes`, and insert `audit_log(event_type = 'cooling_off_activated', ...)`.

#### Scoped `Idempotency-Key` Contract (Internal plpgsql Helpers — NEVER Separate PostgREST Calls)
Implemented strictly as private `internal.check_idempotency(...)` and `internal.store_idempotency(...)` plpgsql helpers (never exposed to PostgREST, never called from Node as separate HTTP RPCs!), executed **inside the exact same business RPC transaction holding `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))`** on ALL spend, unlock, manual entry, manual void, and quarantine resolution RPCs:
1. Purge expired match: `DELETE FROM idempotency_keys WHERE key = p_key AND expires_at <= now();`.
2. Look up `SELECT route, request_params_hash, response_status, response_body FROM idempotency_keys WHERE key = p_key;`.
3. If found:
   - If `route <> p_route OR request_params_hash <> p_params_hash` → immediately return `422 { error: 'IDEMPOTENCY_KEY_REUSE_MISMATCH' }` with zero ledger changes.
   - Else → immediately replay stored `(response_status, response_body)`.
4. If not found → execute the business logic inside the same transaction. Call `internal.store_idempotency(...)` **only when the mutation succeeds (`200`/`201`)** so transient/business rejections (`402`, `409`, `422`) roll back cleanly without poisoning future retries after the user earns Stones or refreshes state.

#### Atomic Chapter Unlock Sequence (`rpc_unlock_chapter` + `Novel` DB Fetch)

```mermaid
sequenceDiagram
  actor User
  participant Novel as novel.medolingo.me (CF Pages Fn)
  participant NovelPG as Novel Supabase (eu-central-1)
  participant Cult as cult.medolingo.me (/api/v1/gate)
  participant CultPG as Cultivation Supabase (rpc_unlock_chapter)

  User->>Novel: Tap "فتح الفصل 401" (sessionStorage Idempotency-Key)
  Novel->>Novel: Verify Host-Only Cookie + Same-Origin CSRF
  Novel->>NovelPG: Confirm chapter 401 exists (else 404 — zero phantom spends)
  Novel->>Cult: POST /api/v1/gate/novels/fantasy-simulator/chapters/401/unlock
  Cult->>CultPG: CALL rpc_unlock_chapter(slug, 401, key, params_hash)
  activate CultPG
  CultPG->>CultPG: pg_advisory_xact_lock('cultivation_ledger_write')
  CultPG->>CultPG: internal.promote_due_pending_settings() + internal.check_idempotency()
  alt chapterId <= grandfatheredUntil
    CultPG-->>Cult: 200 { unlocked: true, alreadyUnlocked: true, charged: 0 }
  else Needs Unlock Check
    CultPG->>CultPG: IF EXISTS (SELECT 1 FROM unlocked_chapters WHERE slug & 401)
    alt Already Unlocked (including concurrent Device B with DIFFERENT key!)
      CultPG-->>Cult: 200 { unlocked: true, alreadyUnlocked: true, charged: 0 }
    else Locked -> Check Debt & Funds BEFORE Debit + Plain INSERT
      alt stone_balance < 0
        CultPG-->>Cult: 402 { error: 'RECONCILIATION_DEBT', stoneBalance, creditBalance }
      else credit_balance >= 1
        CultPG->>CultPG: INSERT ledger_entries (credit_delta = -1) -> trigger updates account_state
        CultPG->>CultPG: Plain INSERT unlocked_chapters (slug, 401, 'credit', ledger_id)
        CultPG->>CultPG: internal.store_idempotency(200 replay)
        CultPG-->>Cult: 200 { unlocked: true, alreadyUnlocked: false, paymentMethod: 'credit', charged: 1 }
      else stone_balance >= singleChapterCost
        CultPG->>CultPG: INSERT ledger_entries (stone_delta = -singleChapterCost) -> trigger updates account_state
        CultPG->>CultPG: Plain INSERT unlocked_chapters (slug, 401, 'stones', ledger_id)
        CultPG->>CultPG: internal.store_idempotency(200 replay)
        CultPG-->>Cult: 200 { unlocked: true, alreadyUnlocked: false, paymentMethod: 'stones', charged: singleChapterCost }
      else Insufficient Funds
        CultPG-->>Cult: 402 { error: 'INSUFFICIENT_FUNDS', requiredStones, stoneBalance, creditBalance }
      end
    end
  end
  deactivate CultPG
  Cult-->>Novel: 200 Unlock Confirmed + Fresh Balances
  Novel->>NovelPG: SELECT content, summary, juice FROM novel_chapters WHERE slug & 401
  Novel-->>User: 200 { unlocked: true, ..., chapter } (Cache-Control: private, no-store)
```

*(Atomicity Guarantee: Because `rpc_unlock_chapter` holds `pg_advisory_xact_lock('cultivation_ledger_write')`, the locked `IF EXISTS` check serializes all concurrent devices — even with different `Idempotency-Key`s — and the subsequent **plain `INSERT INTO unlocked_chapters`** (strictly NO `ON CONFLICT DO NOTHING` after debit) ensures any unexpected unique violation immediately aborts and rolls back the ledger debit cleanly.)*

#### Exact Full-Economy 24-Hour Cooling-Off Classification (`FR-12` + Stage 3 Option A)
When `account_state.gate_initialized = false`, all validated settings changes apply immediately (and finalizing `gate_initialized: false -> true` is recorded in `audit_log`). Once `gate_initialized = true`:
1. **`gate_initialized: true -> false`** is strictly rejected (`400 IMMUTABLE_GATE_FLAG`).
2. **Optimistic Concurrency Guard:** Every Settings Save requires `expected_settings_version === account_state.settings_version` (else `409 SETTINGS_VERSION_CONFLICT` with current state for merge/reload).
3. **Key-by-Key Classification (`src/domain/cooling-off.ts` — dynamic maps `toggl.project_weights`, `mohasba.action_rules`, and `timestripe.horizon_bonuses` MUST be diffed over `union(keys(old), keys(new))`, evaluating any omitted key at its effective default so dropping an excluded `w_p = 0.0` project cannot bypass the 24h queue!):**
   - **Queued for 24h Cooling-Off (`effective_at = now() + interval '24 hours'`, single-pending-per-key on orthogonal leaf keys so immediate Qi-only edits are never reverted by a pending Stone change; newer loosening replaces existing pending row & resets `now + 24h`):**
     - `novel_gate.grandfathered_until_chapter`: `new > old`
     - `novel_gate.single_chapter_cost`: `new < old` *(also strictly binds `pack_1` cost === `single_chapter_cost`; base rates `1.5 Qi/min` and `1.0 Stones/min` are immutable system constants)*
     - `novel_gate.bundle_5_cost`: `new < old` (lower per-chapter price)
     - `novel_gate.bundle_10_cost`: `new < old` (lower per-chapter price)
     - `manual.daily_stone_cap`: `new > old`
     - `toggl.quarantine_threshold_minutes`: **`new > old`** *(authoritative clarification of `docs/02-requirements.md` `FR-12` L234 wording: raising the threshold weakens forgotten-timer protection and is the loosening direction; lowering it is tightening)*
     - `account.iana_timezone`: `new !== old`
     - `toggl.stone_project_weight_cap`: `new > old`
     - `toggl.micro_break_grace_minutes`: `new > old`
     - `toggl.context_rule`: `'same_project' -> 'any_eligible_project'`
     - `toggl.project_weights.${pid}`: `new > effective_old` (diffed over `union(keys(old), keys(new))`, where missing key = default `1.0` — so omitting a previously `0.0` project raises `0.0 -> 1.0` and queues 24h, while assigning a brand-new unconfigured project `<= 1.0` applies immediately and `> 1.0` queues 24h)
     - `toggl.stone_brackets`: stored independently from `toggl.qi_brackets` as `Array<{ startMin, endMin, mult }>`; queued whenever any edit raises Stone yield at any point in `union(old_breakpoints, new_breakpoints) ∪ {max_breakpoint + 1}` OR raises the terminal `[last, ∞)` slope (`new_last_mult > old_last_mult`). `toggl.qi_brackets` remains strictly immediate.
     - `timestripe.horizon_bonuses.${h}.stones`: `new > old` (leaf-isolated from `.qi`)
     - `timestripe.parse_timestripe_durations`: `false -> true`, and `timestripe.fallback_stones_per_min`: `new > old`
     - `mohasba.action_rules.${aid}.mode_and_stones`: changing mode into `QI_AND_STONES`, OR raising `base_stones` when mode is `QI_AND_STONES` (leaf-isolated from `.base_qi` and `.dao_heart_enabled`)
   - **Applied Immediately (Tightening or Non-Stone-Economy):**
     - Tightening direction on any key above (and automatically **deletes** any pending row in `pending_settings_changes` for that `setting_key`, logging `cooling_off_cancelled`).
     - Pure appearance (`theme`, `sound`, `show_hijri_date`), connector toggles/spaces/polling interval, pure Qi-only multipliers (`qi_mult`, `base_qi`, `dao_heart_floor`, `max_dao_heart_bonus_pct`, `realm_pacing_scale`, `require_dao_heart_for_breakthrough`, `min_breakthrough_dao_heart`).
4. **Split-Outcome Response:** Returns `{ appliedImmediately: string[], queuedCoolingOff: Array<{ key, effectiveAt }>, cancelledPending: string[], newSettingsVersion: number }`.

#### Connector Reconciliation Exact Pipelines

1. **Toggl Track v9 (`FR-02`) — Rolling Budget + Waterline + Effective-Dated Stitching:**
   - **Budget Allocation (`toggl_http_budget_log` + Atomic Pre-Reservation):**
     - Hard app-wide sliding-60-min ceiling: **`12 req / 60 min`** across ALL endpoints (`cron`, `manual_sync`, `test_connection`, `refresh_projects`).
     - Every caller MUST first invoke `rpc_reserve_toggl_budget(caller, endpoint, limit)` under `pg_advisory_xact_lock(hashtext('toggl_budget'))`, which atomically counts rows in the last 60 minutes, rejects with `retryAfterSeconds` if `count >= limit`, and **inserts the reservation row BEFORE the outbound HTTP call** (updating `status_code` after response) so concurrent callers (`cron` + `test_connection` / `refresh_projects`) can never race past `12/12`.
     - **Background Scheduler Cadence:** Polls Toggl every **`15 min`** (`<= 4 req/hr`) with `limit = 8`, reserving **`4 req/hr`** strictly for user-triggered `Sync Now`, `Test Connection` (which calls `GET /api/v9/me?with_related_data=true` to fetch workspaces + projects in **1 request** instead of 2–3), and `Refresh Projects`.
     - At `count_60m >= 12`, all Toggl HTTP calls return `429 TOGGL_BUDGET_EXHAUSTED` with exact `retryAfterSeconds` computed from the oldest log entry inside the 60-min window.
   - **Sync Steps (under `sync_locks('sync:toggl')`):**
     1. Run `promote_due_pending_settings()` **BEFORE** reading `settings_versions` into Node (zero 1-cycle cooling-off lag!), then compute `reconcile_from = GREATEST(start_of_day(now - 7 days, iana_timezone), toggl_baseline_connected_at)`.
     2. Pre-reserve budget via `rpc_reserve_toggl_budget` and fetch `GET https://api.track.toggl.com/api/v9/me/time_entries?start_date=<reconcile_from - 24h clamped at baseline>&end_date=<now + 1m>` (`1` HTTP request, `10s` timeout, `redirect: 'error'`). **Immediately filter fetched entries strictly to `entry.workspace_id === activeConfig.toggl.workspace_id`** (Toggl v9 returns entries across all account workspaces!).
     3. Detect currently running entry (`duration < 0` or `stop === null`, already workspace-filtered) → return read-only `activeSeclusion` indicator without crediting.
     4. Age-only freeze in DB: mark any existing active `seclusion_blocks` with `end_at < reconcile_from` as `is_frozen = true`. Collect `frozen_entry_ids` across all frozen blocks.
     5. For each completed workspace-filtered raw entry (`duration > 0`, `stop !== null`):
        - Exclude if `entry.id` in `frozen_entry_ids` OR if `entry.id` has `toggl_quarantine.status = 'dismissed'` (user-confirmed dismissals are **permanently excluded regardless of any future threshold change**!).
        - Look up `settings_version` effective at `entry.start` (guaranteed non-null via v1 `'-infinity'` seed). If `w_p(entry.project_id) === 0`, exclude.
        - Compare `entry.duration > version_at_start.toggl.quarantine_threshold_minutes * 60` (strictly using the `settings_version` in force at `entry.start` so lowering `quarantine_threshold_minutes` stays 100% prospective and never retroactively quarantines 7 days of credited blocks!):
          - Upsert into `toggl_quarantine` (if new, `status = 'pending'`; on conflict update, clamp `capped_duration_sec = LEAST(toggl_quarantine.capped_duration_sec, EXCLUDED.raw_duration_sec)` and recompute `effective_stop_at = EXCLUDED.start_at + make_interval(secs => LEAST(toggl_quarantine.capped_duration_sec, EXCLUDED.raw_duration_sec))` when `status = 'capped'` so trimming a previously capped entry in Toggl never trips the `capped_duration_sec <= raw_duration_sec` CHECK constraint!).
          - If `status === 'pending'`, exclude.
          - If `status === 'capped'`, replace `stop` with the clamped `effective_stop_at`.
          - If `status === 'approved'`, include with raw `stop`.
     6. Run pure TS `src/domain/seclusion.ts`: Step 1 overlap resolution (higher `w_p` wins, tie-break earlier `start`, smaller `entry.id`) → Step 2 chronological stitching (`gap <= micro_break_grace_minutes` under the `settings_version` at candidate `block.start`, checking `context_rule`) → compute pre-bonus `(base_qi, target_stones, settings_version_id)` per candidate block.
     7. **Lookback Drop Rule (Constituent-Overlap Safe):** Drop a candidate block whose `end_at < reconcile_from` **ONLY IF** it shares zero `constituent_entry_ids` with any previously persisted active non-frozen `seclusion_blocks` row (`NOT (candidate.constituent_entry_ids && existing.constituent_entry_ids)`).
     8. Inside atomic `rpc_apply_toggl_sync` (holding `pg_advisory_xact_lock('cultivation_ledger_write')` AND verifying `sync_locks` fencing `owner_id` + `expires_at > now()`):
        - Atomically replace `toggl_raw_entries_cache` (`DELETE FROM toggl_raw_entries_cache` + bulk-insert current workspace-filtered completed entries) and stamp `account_state.toggl_cache_synced_at = now()` so deleted/moved Toggl entries can never resurface as ghosts during quarantine resolution.
        - **`DELETE` stale pending quarantine rows** (`DELETE FROM toggl_quarantine WHERE status = 'pending' AND raw_stop_at >= reconcile_from AND toggl_entry_id <> ALL(current_over_threshold_ids)`) — deliberately deleting rather than setting `'dismissed'` so if an edited entry later re-exceeds threshold it cleanly returns as `'pending'`, while preserving `raw_stop_at < reconcile_from` rows for Late Quarantine Resolution and preserving user-confirmed `'dismissed'` rows forever!
        - Compute `block_key = min(constituent_entry_ids)` for each candidate mutable block.
        - Match predecessors among active non-frozen `seclusion_blocks` whose `constituent_entry_ids` intersect the candidate's `constituent_entry_ids` (or share `block_key`). Inherit `dao_heart_bonus_pct = COALESCE(MAX(predecessor.dao_heart_bonus_pct), account_state.dao_heart_bonus_pct)`.
        - Compute `target_qi = ROUND(candidate.base_qi * (1 + dao_heart_bonus_pct / 100.0))` in SQL using the pure-TS `base_qi` and `target_stones` passed in from Step 6 (preserving `NFR-07` single-source-of-truth domain math!).
        - For each candidate `block_key`: `INSERT ... ON CONFLICT (block_key) DO UPDATE`, computing exact delta against `CASE WHEN existing.is_active THEN existing.net_qi ELSE 0 END` (and same for `net_stones`), setting `is_active = true, net_qi = target_qi, net_stones = target_stones`.
        - For each vanished active non-frozen `block_key`: post exact `reconcile_reversal` ledger row (`-net_qi`, `-net_stones`) and set **`is_active = false, net_qi = 0, net_stones = 0`** in ONE transaction.
   - **Quarantine Resolution (`rpc_resolve_quarantine`):** Requires `expected_status = 'pending'` (else `409`) and `Idempotency-Key`.
     - **`dismiss`:** Needs no block reconciliation; updates `toggl_quarantine.status = 'dismissed', resolved_at = now()` directly under `cultivation_ledger_write` (permanently excluding that `toggl_entry_id` regardless of future threshold changes).
     - **Late `approve`/`cap` (`effective_stop_at < reconcile_from`):** Before computing `(base_qi, target_stones)` in pure TS `src/domain/seclusion.ts`, **subtract any time intervals overlapping existing frozen `seclusion_blocks [start_at, end_at)`** so a manually added overlapping Toggl entry can never double-credit the same minutes (if remaining non-overlapping duration is `0`, mark resolved with `0` credit). Otherwise credit as a standalone frozen block (`source = 'quarantine_late', is_frozen = true`) using `INSERT ... ON CONFLICT (block_key) DO UPDATE` (asserting existing row has `is_active = false AND is_frozen = false`).
     - **Non-late `approve`/`cap` (`effective_stop_at >= reconcile_from`):** Acquires **`sync_locks('sync:toggl')`** (returning `409 SYNC_IN_PROGRESS` on contention), runs `promote_due_pending_settings()`, guards with **`409 TOGGL_SYNC_REQUIRED`** if `toggl_raw_entries_cache` is empty while active non-frozen `seclusion_blocks` exist, runs pure TS `src/domain/seclusion.ts` strictly over `toggl_raw_entries_cache` + the newly resolved quarantine item (**zero live Toggl HTTP calls**), and commits both the quarantine status update and the reconciled candidate blocks inside ONE atomic `rpc_resolve_quarantine` transaction verifying `expected_toggl_cache_synced_at` and lock fencing under `cultivation_ledger_write`.

2. **Timestripe API v3 (`FR-03`) — Paginated Completion + Per-Space Baseline + Safe `404` Uncheck Guard:**
   - Polls every **`10 min`** (when enabled) + `Sync Now` under `sync_locks('sync:timestripe')` (renewing lease every 60s during multi-page fetches, with fencing check inside `rpc_apply_timestripe_sync`).
   - Exhausts pagination (`next` cursor) of `GET https://api.timestripe.com/v3/goals/?space_id=<id>` for every selected space (`10s` timeout per page, `redirect: 'error'`, hard cap 20 pages safety guard).
   - **Per-Space Write-Once Baseline (`account_state.timestripe_space_baselines`):** Whenever any `space_id` appears for the first time (on initial setup OR when the user selects an additional space later!), its first sync atomically records `timestripe_space_baselines[space_id] = now()` (write-once) and marks all already-checked goals in that space as `status = 'baseline_ignored'` (`0` reward, unless the user explicitly selected "import today's completed goals" during initial connection) — guaranteeing adding a second space never floods historical Stones!
   - For every previously credited goal with `first_credited_at >= now() - interval '7 days'`:
     - If returned with `checked === false` → post exact `reconcile_reversal` (`-net_qi`, `-net_stones`) and set `status = 'reversed'`.
     - If absent from the paginated list → perform an explicit follow-up `GET /v3/goals/{goal_id}`; reverse **ONLY** if HTTP `404` or returned JSON has `checked === false` (never reverse on `5xx`, timeout, or partial list!).
   - Re-checking a previously `'reversed'` goal restores its exact pinned original `(credited_qi, credited_stones)` without resetting `first_credited_at` (`status = 'credited'`, `0` net farming or Dao-Heart drift).

3. **Mohasba REST API (`FR-04`) — Full-Window Set-Diff + Positive-Only Dao Heart:**
   - Polls every **`10 min`** (when enabled) + `Sync Now`.
   - Authenticates using decrypted `Authorization: Bearer mhs_dt_*`. On HTTP `401`, sets `connector_secrets.status = 'needs_reconnect'`, logs `sync_runs(status = 'needs_reconnect')`, and isolates cleanly without affecting Toggl/Timestripe/Novel Gate.
   - Fetches **full** `GET {mohasba_base_url}/api/bootstrap` (NO `?since=` parameter during reconciliation so hard-deleted rows are always detected via set-diff!). Caches `periods`, `actions`, and Mohasba `settings` (`rollover_mode`, `iana_timezone`, `latitude`, `longitude`, `calc_method`, `asr_madhhab`, `prayer_offsets`) into `mohasba_catalog_cache`.
   - Computes Mohasba's current logical date deterministically from `bootstrap.server_now` + cached `settings` via pure `adhan` Fajr calculation (falling back to midnight when `rollover_mode === 'MIDNIGHT'` or coordinates are absent), then computes `dao_heart_score` (`0–100%`) strictly over the **7 completed Mohasba logical days prior to that current logical day** (respecting `active_from`/`archived_at`/`disabled_days_schedule`, scoring absent cells `0.0`, `DISABLED` excluded from denominator, `0%` if denominator is `0`) and updates `account_state.dao_heart_score` & `dao_heart_bonus_pct` (positive-only `0%..+max_dao_heart_bonus_pct`, never retroactively altering existing snapshots).
   - For `log_date >= GREATEST(current_mohasba_logical_day - 7, mohasba_baseline_date)`, runs full-window set-diff across `(action_id, log_date)` inside atomic `rpc_apply_mohasba_sync`:
     - **Existing `mohasba_sync_state` rows** are reconciled strictly under their pinned `settings_version_id` (so changing an action's mode or weight NEVER retroactively reverses or floods the prior 7 days).
     - **Newly discovered `(action_id, log_date)` rows** are evaluated under the `settings_version` in force at the end of `log_date` (or `log.updated_at` clamped to `log_date`), pinning that `settings_version_id` on insert so rule changes remain 100% prospective.

---

### 2.3 REST API Contracts

#### A. Cultivation Internal API (`cult.medolingo.me/api/*` — Host-Only Session Cookie + Same-Origin CSRF)

| Endpoint | Method | Preconditions / Headers | Purpose & Key Status Codes |
| :--- | :---: | :--- | :--- |
| `/api/auth/login` | `POST` | Same-Origin CSRF | Verifies master password (`scrypt`), enforces **per-IP** DB lockout (`auth_rate_limits` keyed by SHA-256 of `CF-Connecting-IP`, 5 fails → 15m cap, `429` with `retryAfterSeconds`), creates `sessions` row, sets `HttpOnly; Secure; SameSite=Lax` Host-Only cookie. |
| `/api/auth/logout` | `POST` | Auth Cookie + CSRF | Deletes current session (or all `sessions` rows AND increments `owner_auth.session_epoch` if `{ allDevices: true }`, instantly revoking `novel.medolingo.me` sessions too), clears cookie. |
| `/api/bootstrap` | `GET` | Auth Cookie | Returns full initial app snapshot: `accountState`, active `settings` + `pendingCoolingOff[]`, `realms[39]`, `todayBlocks`, `last7dBlocks`, `personalBests` (Verified Toggl PB vs Overall PB), `activeSeclusion`, `pendingQuarantineCount`, `novelGateQuickState`, `syncStatus` (**including per-source & global `lastSyncedAt` for the UI indicator beneath `Sync Now`** + Toggl `budgetUsed/12` + `nextAvailableAt`), `customRewards`, and `connectorsSummary` (masked hints only). |
| `/api/sync/now` | `POST` | Auth Cookie + CSRF | Manual Sync button trigger (`{ sources?: ('toggl'|'timestripe'|'mohasba')[] }`). Enforces per-source 2-min manual cooldown checking ONLY `WHERE source = $1 AND trigger = 'manual' AND status IN ('running','ok','partial')` (`429 COOLDOWN_ACTIVE` — so background `cron` ticks or `skipped_budget`/`error` runs never lock out manual clicks) and Toggl `12/12` budget (`429 TOGGL_BUDGET_EXHAUSTED` with `retryAfterSeconds`). Returns per-source `sync_runs` deltas + fresh `lastSyncedAt`. |
| `/api/sync/diagnostics` | `GET` | Auth Cookie | Returns last 30 `sync_runs`, rolling 60-min Toggl budget count & reset countdown, and connector statuses. |
| `/api/cron/tick` | `POST` | `Authorization: Bearer CRON_SECRET` | Optional external trigger running the same locked scheduler tick (keep-alive + cooling-off promotion + due polls). |
| `/api/breakthrough` | `POST` | Auth Cookie + CSRF + `{ expectedRank, claimAll?: boolean }` | Atomic `rpc_breakthrough`: verifies `current_realm_rank === expectedRank` (`409 RANK_CONFLICT`), checks `rank < 39`, checks optional Dao Heart gate (`403 DAO_HEART_TOO_LOW`), checks `cumulative_qi >= nextThreshold` (`400 INSUFFICIENT_QI`), advances rank(s) while preserving overflow Qi, logs `audit_log`. |
| `/api/manual` | `POST` | Auth Cookie + CSRF + `Idempotency-Key` | Atomic `rpc_record_manual_entry`: validates `effective_date <= today` (`iana_timezone`), duration `5..quarantine_threshold` for Focus Session, enforces Stone eligibility `[yesterday, today]` and remaining daily cap `GREATEST(0, cap - GREATEST(0, SUM(stone_delta)))`, snapshots `dao_heart_bonus_pct` on Focus Qi. |
| `/api/manual/[ledgerId]/void` | `POST` | Auth Cookie + CSRF + `Idempotency-Key` | Atomic `rpc_void_manual_entry`: verifies original row is `source='manual'` and not in `voided_manual_entries` (`409 ALREADY_VOIDED`), inserts negative reversal row with **`effective_date = original.effective_date`** (preventing cross-day cap inflation!) + `voided_manual_entries` record. |
| `/api/quarantine` | `GET` | Auth Cookie | Lists pending `toggl_quarantine` items with raw duration and default cap preview. |
| `/api/quarantine/[entryId]/resolve` | `POST` | Auth Cookie + CSRF + `Idempotency-Key` + `{ action: 'approve'|'cap'|'dismiss', cappedDurationMinutes?, expectedStatus: 'pending' }` | Atomic `rpc_resolve_quarantine`: verifies `status === 'pending'` (`409`), bounds `1 <= capped <= raw`, sets `effective_stop_at`, handles late (`< reconcile_from`) frozen credit cleanly. |
| `/api/shop/purchase` | `POST` | Auth Cookie + CSRF + `Idempotency-Key` + `{ bundleId: 'pack_1'|'pack_5'|'pack_10' }` | Atomic `rpc_buy_bundle` (`pack_1` strictly bound to `single_chapter_cost`): rejects `stone_balance < 0` (`402 RECONCILIATION_DEBT`) or `stone_balance < cost` (`402 INSUFFICIENT_FUNDS`), debits Stones & credits Chapter Unlock Credits in 1 transaction. |
| `/api/shop/chapters/[novelSlug]/[chapterId]/unlock` | `POST` | Auth Cookie + CSRF + `Idempotency-Key` | Internal cookie-authenticated direct chapter unlock for `المحراب` Quick Panel & `السوق`. Calls `rpc_unlock_chapter` and returns `{ unlocked, alreadyUnlocked, paymentMethod, charged, stoneBalance, creditBalance }` (omitting chapter text payload so `cult.medolingo.me` never serves chapter prose). |
| `/api/shop/custom` | `GET`/`POST` | Auth Cookie (+ CSRF on POST) | Lists or creates Custom Personal Rewards (`cost_stones > 0`, `cooldown_minutes >= 0`). |
| `/api/shop/custom/[itemId]` | `PATCH`/`DELETE` | Auth Cookie + CSRF | Edits or archives (`is_archived = true`) a Custom Personal Reward. |
| `/api/shop/custom/[itemId]/redeem` | `POST` | Auth Cookie + CSRF + `Idempotency-Key` | Atomic `rpc_redeem_custom_reward`: enforces `stone_balance >= 0` (`402 RECONCILIATION_DEBT`), `stone_balance >= cost` (`402 INSUFFICIENT_FUNDS`), and optional item cooldown (`429 COOLDOWN_ACTIVE`). |
| `/api/ledger` | `GET` | Auth Cookie | Keyset-paginated (`?filter=&cursor=&limit=50`) immutable ledger + audit feed (zero unbounded DOM dumps). |
| `/api/settings` | `PUT` | Auth Cookie + CSRF + `{ expectedSettingsVersion, config }` | Atomic `rpc_save_settings`: runs `domain/cooling-off.ts`, enforces `409 SETTINGS_VERSION_CONFLICT`, blocks `gate_initialized: true -> false`, applies tightening/non-economic immediately, queues loosening for `now + 24h`, logs `audit_log`. |
| `/api/settings/cooling-off/[key]` | `DELETE` | Auth Cookie + CSRF | Cancels a pending 24h cooling-off change before `effective_at` and logs `cooling_off_cancelled`. |
| `/api/settings/connectors/[source]/test` | `POST` | Auth Cookie + CSRF | Non-destructive credential test + AES-256-GCM save on success (`toggl` calls `GET /api/v9/me?with_related_data=true` in 1 request via `rpc_reserve_toggl_budget`; `mohasba` exchanges credentials once for `mhs_dt_*` and never stores password). **Write-Once Baselines:** SQL enforces `COALESCE(account_state.<source>_baseline, initial_baseline)` so reconnecting or rotating keys can NEVER overwrite or backdate an established baseline. |
| `/api/settings/connectors/toggl/projects/refresh` | `POST` | Auth Cookie + CSRF | Refreshes `toggl_projects` cache (`1` request against shared `12/12` Toggl budget). |
| `/api/settings/realms` | `GET`/`PUT` | Auth Cookie (+ CSRF on PUT) | Exports/imports 39 canonical realms JSON with strict rank `1..39`, Halal text check, and monotonic `base_qi_threshold` validation. |
| `/api/backup/export` | `GET` | Auth Cookie | Downloads versioned JSON backup of `Cultivation` DB (`account_state` non-derived fields, `ledger_entries`, `voided_manual_entries`, `unlocked_chapters`, `settings_versions`, `pending_settings_changes`, `seclusion_blocks`, `toggl_quarantine`, `toggl_raw_entries_cache`, `timestripe_goals_state`, `mohasba_sync_state`, `custom_rewards`, `realm_definitions`, `audit_log`). **Strictly omits `connector_secrets`, `sessions`, `owner_auth`, `auth_rate_limits`, and all `Novel` DB data.** |
| `/api/backup/restore` | `POST` | Auth Cookie + CSRF | **Empty Workspace Only (`rpc_restore_backup` under `cultivation_ledger_write`):** Verifies zero rows across `ledger_entries`, `unlocked_chapters`, `seclusion_blocks`, `toggl_quarantine`, `toggl_raw_entries_cache`, `timestripe_goals_state`, `mohasba_sync_state`, `custom_rewards`, `pending_settings_changes`, and `audit_log` PLUS `account_state.gate_initialized = false` and `settings_version = 1` (else **`409 WORKSPACE_NOT_EMPTY`**). Sets `SET LOCAL app.restore_empty_workspace = 'true'` to clear seeded `settings_versions` v1 cleanly, inserts all exported tables in FK order (using `ON CONFLICT (rank) DO UPDATE` for `realm_definitions`), lets `ledger_entries` `AFTER INSERT` trigger materialize balances from `0` and asserts exact parity with exported balances, restores non-derived `account_state` columns, and executes `setval(pg_get_serial_sequence(...), COALESCE(MAX(id), 1), MAX(id) IS NOT NULL)` on every `BIGSERIAL` table. |
| `/api/backup/import-settings` | `POST` | Auth Cookie + CSRF | **Populated Workspace Settings-Only Import:** hard-blocked (`409`) if `stone_balance < 0` or `pending_settings_changes` is non-empty; routes settings diff through the exact 24h cooling-off pipeline while preserving `gate_initialized = true`, encrypted secrets, ledger, and unlocked chapters. |

#### B. Scoped Gate Authorization & Spend REST API (`cult.medolingo.me/api/v1/gate/*`)
Protected strictly by `Authorization: Bearer ${CULTIVATION_GATE_SECRET}` (constant-time `timingSafeEqual`; never accepts browser cookies; **never stored on local PC / CLI** — lives strictly on `cult.medolingo.me` VPS env and `novel.medolingo.me` Cloudflare Pages secrets; returns `Cache-Control: private, no-store` on every response):

| Endpoint | Method | Headers / Body | Contract & Guarantees |
| :--- | :---: | :--- | :--- |
| `/api/v1/gate/auth/verify` | `POST` | `X-Client-IP`, `{ password }` | Verifies master password against `owner_auth` (`scrypt`) with **per-IP** DB lockout (`auth_rate_limits` keyed by SHA-256 of `X-Client-IP`, 5 fails → 15m cap) and returns `{ ok: true, sessionEpoch }` so `novel.medolingo.me` embeds `ep` in its signed cookie for instant cross-app revocation without duplicating password hashes. |
| `/api/v1/gate/novels/[slug]/state` | `GET` | `X-Novel-Session-Epoch` | Verifies `X-Novel-Session-Epoch === owner_auth.session_epoch` (else `401 SESSION_REVOKED`), runs lock-free due cooling-off promotion check if needed, and returns `{ grandfatheredUntil, unlockedChapters: number[], singleChapterCost, stoneBalance, creditBalance, bundles, stateVersion }` (fast indexed query). |
| `/api/v1/gate/novels/[slug]/chapters/[id]/authorize` | `GET` | `X-Novel-Session-Epoch` | **Gate Decision Only (Zero Chapter Prose on `cult`):** Verifies `session_epoch`, runs due cooling-off check if needed, checks `id <= grandfatheredUntil` or `(slug, id) IN unlocked_chapters`. If unlocked → `200 { authorized: true, chapterId }`; if locked → **`403 { locked: true, chapterId, singleChapterCost, stoneBalance, creditBalance, bundles }`**. |
| `/api/v1/gate/novels/[slug]/chapters/[id]/unlock` | `POST` | `Idempotency-Key`, `X-Novel-Session-Epoch` | Verifies `session_epoch` and calls `rpc_unlock_chapter` (§2.2). Returns `200 { unlocked: true, alreadyUnlocked, paymentMethod, charged, stoneBalance, creditBalance }` OR `402 RECONCILIATION_DEBT` / `402 INSUFFICIENT_FUNDS` / `422 IDEMPOTENCY_KEY_REUSE_MISMATCH`. |
| `/api/v1/gate/bundles/[bundleId]/purchase` | `POST` | `Idempotency-Key`, `X-Novel-Session-Epoch` | Verifies `session_epoch` and calls `rpc_buy_bundle` (same atomic RPC as internal Shop). Returns `200 { stoneBalance, creditBalance, creditsAdded }` or `402` / `422`. |

#### C. `temp-novel` Companion Reader (`novel.medolingo.me` — Cloudflare Pages Functions + `Novel` Supabase)
All static files under `public/chapters/`, `public/summaries.json`, and `src/app/chapter/[id]/` are removed permanently (enforced by a build-time leak guard script that fails `npm run build` if any leaked `.json`/`.html`/`.txt` chapter payload exists in `out/`).
- **Direct Incremental Upload CLI (`npm run chapters:push` in `temp-novel`):** Connects directly to **`Novel` Supabase** (`NOVEL_SUPABASE_URL` + `NOVEL_SUPABASE_SERVICE_ROLE_KEY` in `temp-novel/.env.local`, **zero `CULTIVATION_GATE_SECRET`**), reads existing `(chapter_id, content_hash)` rows, computes canonical `sha256({ title, fullTitle, content, summary, juice })` for every local chapter, and upserts only new/changed chapters in batches of 25!
- **Routing:** SPA reader lives at `/read?ch=[id]`. Cloudflare Pages `_redirects` (or `functions/chapter/[id].ts`) issues an explicit **HTTP `302` redirect** from `/chapter/:id` → `/read?ch=:id` (preserving legacy bookmarks without Next.js static export hydration 404s).
- **Pages Functions (`functions/api/*`):**
  - **Zero wildcard CORS** (remove legacy `Access-Control-Allow-Origin: *` completely).
  - **Strict Same-Origin CSRF** on all `POST`/`PUT` routes (verify `Origin` or `Referer` matches `https://novel.medolingo.me` / local dev origin; **explicitly reject `403` when both `Origin` and `Referer` are absent**).
  - **`GET /api/health`:** Protected by `Authorization: Bearer ${NOVEL_HEALTH_SECRET}` (constant-time compare); runs `SELECT 1` on `Novel` Supabase so `cult.medolingo.me`'s daily scheduler ping keeps `Novel` Supabase permanently awake without `cult` ever holding `Novel` DB keys!
  - **`POST /api/auth/login`:** Forwards password + `CF-Connecting-IP` (`X-Client-IP`) to `cult.medolingo.me/api/v1/gate/auth/verify`; on `200 { ok: true, sessionEpoch }`, issues Host-Only `HttpOnly; Secure; SameSite=Lax` HMAC-SHA256 signed cookie embedding `{ ep: sessionEpoch, exp }` using Cloudflare Pages secret `NOVEL_SESSION_SECRET` (30-day TTL).
  - **`POST /api/auth/logout`:** Clears the `novel.medolingo.me` session cookie.
  - **`GET /api/gate-state`:** Verifies cookie → proxies `cult.medolingo.me/api/v1/gate/novels/fantasy-simulator/state` with `X-Novel-Session-Epoch`.
  - **`GET /api/chapters`:** Verifies cookie + `session_epoch` via `cult` state check (fail-closed `503`) → selects lightweight manifest `(chapter_id, title, full_title, has_summary, has_juice)` directly from **`Novel` Supabase** (excluding TOAST prose columns) and attaches `prevId`/`nextId`.
  - **`GET /api/chapter/[id]`:** Verifies cookie → calls `cult.medolingo.me/api/v1/gate/novels/fantasy-simulator/chapters/[id]/authorize` (with `X-Novel-Session-Epoch`, `10s` timeout; clears cookie on `401 SESSION_REVOKED`, returns `403` with zero prose if locked, fails closed `503 GATE_UNAVAILABLE` if `cult` is unreachable/5xx). **ONLY on `200 { authorized: true }`** fetches `{ id, title, full_title, content, summary, juice, prevId, nextId }` directly from **`Novel` Supabase** with `Cache-Control: private, no-store`!
  - **`POST /api/unlock`:** Verifies cookie + CSRF → confirms `chapterId` exists in **`Novel` Supabase** (else `404`, preventing phantom chapter spends!) → forwards `Idempotency-Key` + `X-Novel-Session-Epoch` to `cult.medolingo.me/api/v1/gate/novels/fantasy-simulator/chapters/[id]/unlock` → on `200`, fetches chapter payload directly from **`Novel` Supabase** and returns `{ unlocked: true, ..., chapter }` in one browser response.
  - **`POST /api/buy-bundle`:** Verifies cookie + CSRF → forwards `Idempotency-Key` + `X-Novel-Session-Epoch` to `cult.medolingo.me/api/v1/gate/bundles/[bundleId]/purchase`.
  - **`GET`/`PUT /api/progress`:** Verifies cookie (+ CSRF on `PUT`) → reads/upserts `novel_reading_progress` directly in **`Novel` Supabase** (`0` Cloudflare KV writes!).

---

### 2.4 Security Controls & Proportional Threat Model (`NFR-02`)

| Threat / Attack Surface | Concrete Control (Proportional — Zero Bloat) |
| :--- | :--- |
| **Casual Gate Bypass on `novel.medolingo.me` (View Source / Static JSON / `summaries.json`)** | Zero static chapter or summary files in `out/` (automated build guard fails CI/deploy on any leak); all chapter payloads served exclusively via authenticated `GET /api/chapter/[id]` returning `403` with zero text when locked; `Cache-Control: private, no-store`; fail-closed `503` on VPS outage. |
| **Third-Party Credential Exposure (`Toggl`, `Timestripe`, `Mohasba mhs_dt_*`)** | Encrypted at rest in `connector_secrets` via `AES-256-GCM` (random 12-byte IV, AAD = `source:key_version`, 32-byte `APP_ENCRYPTION_KEY` env var on VPS only). Never echoed in API responses (masked suffix only) and never written into JSON backups. Mohasba password is used once during token exchange and discarded immediately. |
| **Unauthorized Supabase `anon` API Access** | RLS enabled on every table with zero `anon`/`authenticated` policies + `REVOKE ALL` from `anon, authenticated`. Browser never receives `SUPABASE_*` keys; all DB access runs server-side with `SUPABASE_SERVICE_ROLE_KEY`. |
| **Cross-Site Request Forgery (CSRF) & Cross-Subdomain Cookie Blast Radius** | Host-Only `HttpOnly; Secure; SameSite=Lax` cookies (explicitly **no** `Domain=.medolingo.me` shared cookie) + strict `Origin`/`Referer` check (rejecting `403` when both headers are absent!) on all state-changing cookie routes in both `cult.medolingo.me` and `novel.medolingo.me` + zero wildcard CORS + `owner_auth.session_epoch` instant cross-app revocation. |
| **Password Brute-Force, Internet Lockout DoS & Gate Secret Isolation** | Single master password hashed with Node `crypto.scrypt` (`N=16384, r=8, p=1`, random 16-byte salt) + **per-IP** DB lockout (`auth_rate_limits` keyed by SHA-256 of `CF-Connecting-IP` / forwarded `X-Client-IP`, 5 failures → 15-min cap per IP, never global!) so internet scripts cannot lock out the owner. `/api/v1/gate/*` validates `CULTIVATION_GATE_SECRET` (32+ random bytes) using `crypto.timingSafeEqual`, and `CULTIVATION_GATE_SECRET` **never exists on local PC / CLI** (since `chapters:push` writes directly to `Novel` Supabase). |
| **SSRF via Configurable `mohasba_base_url`** | Defaults to `https://mohasba.medolingo.me`; validates `https:` scheme and resolved DNS IPs **both at save time and at request time**, blocking loopback, link-local, CGNAT, unspecified, IPv4-mapped IPv6, and private ranges (`0.0.0.0/8`, `127.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`, `::ffff:0:0/96`), plus **`redirect: 'error'`** on all outbound connector `fetch()` calls. |
| **Self-Bypass of Discipline Rules & Free Chapter Refunds** | Full-Economy 24h Cooling-Off queue (`pending_settings_changes`); immutable `gate_initialized` flag; DB-trigger-enforced append-only `ledger_entries`; Full Workspace Restore restricted strictly to empty DB (`ledger_rows === 0`, `409` otherwise); Settings-Only Import hard-blocked on debt or pending cooling-off. |

---

## 3. Risks & Edge Cases (Architecture & Security Level)

| Risk / Edge Case | Concrete Failure Scenario | Architectural Mitigation |
| :--- | :--- | :--- |
| **Supabase Free Tier 7-Day Inactivity Pause (Both Projects)** | User stops opening Cultivation or Novel for a week during travel and Supabase pauses either DB, breaking `novel.medolingo.me` (`503`). | The in-process VPS scheduler executes a lightweight `Cultivation` Postgres keep-alive + cooling-off check every **10 minutes** AND pings `GET https://novel.medolingo.me/api/health` (`NOVEL_HEALTH_SECRET`) once every **24 hours**, keeping **both** `Cultivation` and `Novel` Supabase projects permanently active without storing `Novel` DB keys on the VPS or touching Toggl's quota. |
| **Concurrent Multi-Device Unlock or Bundle Spend Race** | User taps "Unlock Chapter 401" on Phone and Desktop at the exact same millisecond (two *different* `Idempotency-Key`s) or double-taps Buy 10-Pack. | All financial RPCs acquire `pg_advisory_xact_lock(hashtext('cultivation_ledger_write'))`; `unlocked_chapters` has `PRIMARY KEY (novel_slug, chapter_id)`; second device hits already-unlocked path and returns `200 { unlocked: true, alreadyUnlocked: true, charged: 0 }` with zero double-debit. |
| **Toggl 30 req/hr Free Quota Exhaustion (`402/429`)** | Background polling collides with repeated manual `Sync Now` / `Test Connection` / `Refresh Projects` clicks. | Shared DB-backed `toggl_http_budget_log` enforces a hard `12 req/60m` ceiling across all callers; background scheduler runs every 15 min (`<= 4 req/hr`) and auto-skips at `>= 8/12`, guaranteeing `4 req/hr` headroom for manual actions, plus 2-min manual cooldown. |
| **Next.js `instrumentation.ts` Duplicate Scheduler Timers (HMR / Restart)** | Dev hot-reload, Edge runtime import, or double module load spawns multiple in-process interval loops or silently skips boot-time `OWNER_PASSWORD_HASH` sync. | Guard `src/instrumentation.ts` strictly with `if (process.env.NEXT_RUNTIME !== 'nodejs') return;` + `globalThis.__cultivationSchedulerStarted`, **fail fast** (exit non-zero for Docker restart) if boot-time `OWNER_PASSWORD_HASH` sync fails, mark orphaned `running` `sync_runs` rows older than lease TTL as `error`, and enforce per-source DB `sync_locks`. |
| **Client Retries After Timeout / `401` Expiry During Spend or Manual Entry** | Mobile connection drops after VPS commits `rpc_unlock_chapter` or `rpc_record_manual_entry`, before response reaches browser. | Client persists `{ intent, key, ts }` in `sessionStorage` (< 24h TTL), reuses the exact `Idempotency-Key` on network error/`408`/`429`/`5xx`/`401`, and server replays the cached `200` response (including chapter payload) with zero double charge; mismatches return `422 IDEMPOTENCY_KEY_REUSE_MISMATCH`. |
| **Cooling-Off Activation Missed Across VPS Container Restart** | VPS reboots 1 minute before `effective_at`, delaying the 10-min cron tick. | `promote_due_pending_settings()` runs lazily at the start of every write RPC and bootstrap/sync read in addition to the 10-min tick, so pending changes activate deterministically on the very first operation at or after `effective_at`. |
| **Large Chapter Upload Payload Timing Out or Partially Failing** | Uploading 853 chapters (~15–20 MB) in one HTTP request hits Cloudflare/body size limits. | `npm run chapters:push` first fetches `GET /chapters/hashes`, uploads only changed/new chapters in idempotent batches of **25 chapters/request** (~400 KB/req), and retries transient failures cleanly. |
| **Novel Reader Stale Negative-Cache / Cross-Tab Unlock Drift** | User unlocks chapter `401` on `cult.medolingo.me` while `novel.medolingo.me` is open on mobile in continuous-scroll mode. | Zero negative-caching (`Cache-Control: private, no-store`); continuous scroll always sends one live `GET /api/chapter/401` probe at any suspected-locked boundary, and both apps refresh state on `visibilitychange`/`focus`. |
| **Mohasba `mhs_dt_*` Expiry or Hard-Deleted Rows** | User changes Mohasba password (`401`) or deletes an old action/log without tombstones. | `401` isolates Mohasba as `needs_reconnect` with 1-click re-exchange modal without halting Toggl/Timestripe/Novel Gate; full-window `GET /api/bootstrap` (no `?since=`) set-diff detects hard deletes accurately and scores absent Dao Heart slots as `0.0`. |

---

## 4. Decisions & User Input

Every architectural choice in this specification traces directly to interactive user consultation across 3 Stage 4–5 `/grilling` rounds (2026-12-15):

1. **Two Cleanly Isolated Supabase PostgreSQL Projects (`Cultivation` + `Novel`) & Raw SQL RPCs:** User explicitly created and confirmed two completely separate Supabase projects for clean domain isolation — **`Cultivation`** (`eu-west-1`, RLS auto-enabled, Data API enabled, auto-grant disabled) holding strictly Cultivation ledger/settings/sync/unlock-IDs using `@supabase/supabase-js` (`service_role`), `supabase/migrations/*.sql`, and atomic Postgres RPCs; and **`Novel`** (`eu-central-1`) holding strictly `novel_chapters` (~853+ chapters, ~15–20 MB) and `novel_reading_progress` (`0` Cloudflare KV writes!).
2. **Exact Subdomain & Product Boundary (`cult.medolingo.me` vs `novel.medolingo.me`):** Confirmed strict separation — `cult.medolingo.me` runs on VPS Docker behind `cloudflared` (bounded refinement of `NFR-08`'s earlier Caddy mention to match Mohasba's actual `docker-compose.yml` `cloudflared` pattern) and never touches novel chapter prose; `novel.medolingo.me` stays a standalone Cloudflare Pages repo checking `cult.medolingo.me/api/v1/gate/*` (fail-closed `503`) before fetching unlocked prose from `Novel` Supabase (bounded improvement over `FR-09`/`FR-10` eliminating KV writes and keeping `CULTIVATION_GATE_SECRET` completely off local PC/CLI).
3. **Agent-Friendly Incremental Chapter Upload CLI:** Confirmed `npm run chapters:push` in `temp-novel` (canonical SHA-256 over `{ title, fullTitle, content, summary, juice }`, 25-ch direct upserts to `Novel` Supabase) + static leak build guard.
5. **In-Process Scheduler + Toggl Budget Split + Manual `Sync Now` Timestamp:** Confirmed in-process Docker scheduler (10-min Timestripe/Mohasba/Keep-Alive; 15-min Toggl auto-skipping at `>= 8/12` to reserve 4 req/hr for manual actions) plus explicit manual `Sync Now` button displaying `"آخر مزامنة منذ ..."` directly underneath.
6. **Proportional Security & Online-First PWA:** Confirmed single master password (`scrypt`), isolated Host-Only `HttpOnly` cookies, `AES-256-GCM` for external API tokens, lightweight HTTPS/private-IP SSRF guard on `mohasba_base_url`, Online-First PWA with Read-Only offline snapshot, and lightweight JSON backups excluding API secrets and chapter text payloads.
7. **Formal `FR-12` Cooling-Off Direction Clarification:** Confirmed that **raising `quarantine_threshold_minutes`** is the loosening direction (24h cooling-off) and **lowering** it is tightening (immediate).

---

## 5. Wave 3 Post-MVP Architecture Addendum (Live — 2026-12-29)

Full authoritative design lives in [docs/changes/wave3-ux-shop-3d-inner-demon-seals/master-plan.md](file:///d:/Ahmed/Projects/cultivation/docs/changes/wave3-ux-shop-3d-inner-demon-seals/master-plan.md). Key live extensions over the MVP baseline:

1. **6-Counter Ledger Conservation (`0007_ledger_and_shop_foundation.sql`):**
   - `public.ledger_entries` + `AFTER INSERT` balance trigger atomically maintain all 6 `public.account_state` counters (`cumulative_qi`, `stone_balance`, `credit_balance`, `world_essence`, `sect_contribution`, `sect_committed`). `world_essence` and `sect_contribution` remain strictly non-convertible to `spirit_stones`.
2. **Grand Pavilion & Universal Effect Composer (`0007` + `/api/shop/*`):**
   - 38 factory items across 5 categories plus Category 6 custom items (`internal.shop_items`, `internal.shop_versions`, `internal.shop_orders`, `internal.shop_pending`), Realm-Gap `%` scaling, live server quotes with stale-quote `409` protection, 24h Covenant lock on loosening edits, and 3D Aura Wardrobe (`jade`, `ember`, `rain`, `filament`, `lotus`).
3. **Stealth Inner Demon Seals Vault (`0008_inner_demon_seals.sql` + `0010_wave3_vault_polish.sql` + `/api/vault/{open,close,read,write,export,restore}`):**
   - 15 RLS-enabled `internal.inner_demon_*` tables with `REVOKE ALL` from `anon`/`authenticated`/`service_role` (callable exclusively via 6 `SECURITY DEFINER` `public.rpc_vault_*` functions).
   - `0010_wave3_vault_polish.sql` preserves pending 24h covenant countdowns on title/reasons/savings-only edits, applies tighter rule components immediately on mixed edits via `internal.inner_demon_tighten`, removes global write advisory locking from read-only `touch`/`month`/`history` ops, rolls back `internal.inner_demon_promote` inside a subtransaction on `op='preview'`, and supports bucket-excluded/direct-day queries in `internal.inner_demon_history`.
   - Volatile client architecture (`src/client/vault/*`, lazy `VaultOverlay`): zero `localStorage`/`sessionStorage`/URL persistence, 3-minute rolling `X-Vault-Lease` (`1h` absolute cap), hidden entry via 7-tap `RankBadge` or `Ctrl+Alt+H`/`Alt+Shift+H`, immediate `flushSync` panic-hide on `Escape`/tab-hide/`pagehide`/logout/`BroadcastChannel`.
   - Public privacy enforcement: neutral `kind='inner_balance'` ledger rows (`ثبات ختم داخلي`, `تصدّع ختم داخلي`, `صدّ هجمة داخلية`, `إنذار انزلاق ختم`), `assertPublicZeroLeak` on `/api/bootstrap` and `/api/backup/export`, `ct_offline_snapshot_v2` stripping private hints, and AES-256-GCM paired archive (`archive-v2.bin` via `VAULT_BACKUP_KEY` or HKDF from `APP_ENCRYPTION_KEY`).
4. **Backup v2 & Lossless v1 Restore (`0009_backup_v2_and_grants.sql`):**
   - `public.rpc_export_backup()` exports `format_version: 2` (`factory_release: 'wave3-r1'`) excluding all private vault and auth tables; `public.rpc_restore_backup(JSONB)` supports lossless v1 + v2 restore with 6-counter parity verification and zero-overload/RLS/ACL verification.
5. **Command-Row 6-Tab Shell & Lazy 3D Stage (`src/client/components/inner-world/stage/*`):**
   - Single-chrome 6-tab shell with keyboard shortcuts (`1–6`), non-blocking FIFO Sect Mission Claim Queue, lazy-loaded Three.js WebGL2 39-realm faceless (`مطموس الوجه`) Cultivator with unobstructed fullscreen breakthrough cinematic, global `ActionFxOverlay`, and Chrome Extension HUD `v1.5.0` grace-period parity (`extensions/toggl-seclusion-hud`).
