# Cultivation Tracker (`محراب الصقل`)

Turn focused work, daily discipline, and habit mastery into a Halal 39-realm cultivation RPG backed by an immutable append-only ledger.

**Next.js 16 · React 19 · TypeScript · Tailwind CSS v4 · Three.js · Supabase/PostgreSQL · Vitest · Playwright · Chrome MV3 Extension**

## Core Surfaces

- **Sanctum (`المحراب`):** Live seclusion momentum card, 9-bracket 30-minute super-linear Qi/Stone curve, active shop buffs bar, daily tribulation & weekly grace day pass status, quick manual logging, and 1-click connector sync.
- **Inner World (`العالم`):** Lazy-loaded 39-realm faceless (`مطموس الوجه`) Three.js 3D cultivator with unobstructed fullscreen breakthrough cinematics, dual-domain cosmic census (Primary Inner World + 50 Trillion Cellular Worlds), 6 Essence-upgradeable landmarks, and Rank 23/33 Foundation Gates.
- **Sect Hall (`الطائفة`):** Cumulative Sect Ranks, auto-tracked Daily & Weekly missions with a non-blocking sequential claim queue, Dao Chronicle, and 120-day seclusion heatmap.
- **Grand Pavilion Shop & Inventory (`المتجر`):** 38 built-in plain-Arabic items, custom Effect Composer, soft-archive/restore, Aura Wardrobe, controlled Spirit Stone borrowing (Debt Mode), and Personal Inventory (`المخزن والتأثيرات`) with buy-to-store and 1-tap activation.
- **Day-by-Day Rich Ledger (`السجل`):** Grouped daily timeline with multi-axis filters (sources, direction, resource, project, date presets/range, search, breakthrough-only), previous-day comparison deltas, golden breakthrough banners, and human-readable Arabic breakdowns.
- **Stealth «أختام الشياطين الداخلية» Vault:** Hidden abstinence tracker (7-tap Rank Badge / `Ctrl+Alt+H`) behind volatile `X-Vault-Lease`, realm-percentage (`bp`) Qi scaling & Inner World-scaled World Essence, Day-60 exponential curve, crisis resistance, day-by-day all-seals analytics, zero-leak public masking, and AES-256-GCM Backup v2.
- **Toggl Track Chrome HUD (`extensions/toggl-seclusion-hud/`, MV3 `v1.6.0`):** Inline Shadow-DOM Arabic RTL bar on `track.toggl.com` (`0` Toggl API calls) showing live brackets, rest-grace countdown timer, active/armed shop buffs, and exact Qi breakdowns.

## Explore the Code & Documentation

| Area | Start Here |
| --- | --- |
| Live Project State & Releases | [docs/project-state.md](docs/project-state.md) |
| System Map & Architecture Decisions | [docs/baseline/system-map.md](docs/baseline/system-map.md) · [docs/baseline/adrs/](docs/baseline/adrs) |
| Non-Negotiable Invariants | [docs/baseline/invariants.md](docs/baseline/invariants.md) · [AGENTS.md](AGENTS.md) |
| Design System & 12 Themes | [DESIGN.md](DESIGN.md) |
| Operations & VPS Deploy Runbook | [docs/09-ops-runbook.md](docs/09-ops-runbook.md) |
| Pure Domain Core | [src/domain](src/domain) |
| External Connectors & Services | [src/server](src/server) |
| SQL Migrations (`0001`–`0014`) | [supabase/migrations](supabase/migrations) |
| Toggl Chrome Extension (`v1.6.0`) | [extensions/toggl-seclusion-hud/README.md](extensions/toggl-seclusion-hud/README.md) |
| Automated Tests | [tests](tests) |

## Local Development

Use Node.js 22 or newer. The unit test suite runs without a database connection:

```sh
npm ci
npm run typecheck
npm run test:unit
```

For the full application, create a Supabase project and apply `supabase/migrations/0001_*.sql` through `0014_*.sql` in filename order. Copy `.env.example` to `.env.local`, fill in credentials, and generate each secret independently:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm run dev -- --hostname 127.0.0.1
```

Open `http://127.0.0.1:3001`. Keep `SUPABASE_SERVICE_ROLE_KEY` server-side and set `AUTH_REQUIRED=true` + `OWNER_PASSWORD_HASH` before exposing over a network.
