# Cultivation Tracker

Turn focused work into RPG progression. A session can earn Qi toward the next realm and stones to spend on rewards. A ledger lets you trace a balance change back to the activity that earned it.

**Next.js · React · TypeScript · Supabase/PostgreSQL · Vitest · Playwright**

## How it works

- Log time manually or connect Toggl Track, Timestripe or Mohasba. Integrations start disabled.
- Tune reward rates, review imported activity and reconcile overlapping time before counting it.
- Track progression in Arabic or English. An optional reading integration lets a separate service exchange stones for chapter access.

## Explore the code

| Area | Start here |
| --- | --- |
| Reward rules and time reconciliation | [Domain](src/domain) |
| External integrations | [Connectors](src/server/connectors) |
| Balance updates and database functions | [Migrations](supabase/migrations) |
| Test cases | [Tests](tests) |

## Local development

Use Node.js 22 or newer. Run the unit suite without connecting a database.

~~~sh
npm ci
npm run test:unit
npm run typecheck
~~~

For the full application, create a fresh Supabase project and run the SQL migrations in filename order. Copy `.env.example` to `.env.local` and fill in the database credentials. Generate each required secret separately.

~~~sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm run dev -- --hostname 127.0.0.1
~~~

Open http://127.0.0.1:3001. The sample configuration is for a single user on loopback. Keep the service role key server-side. Before exposing the app over a network, configure authentication and a password hash. Use a disposable database for integration tests.
