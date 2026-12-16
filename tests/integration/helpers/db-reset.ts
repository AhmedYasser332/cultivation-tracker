import { Client } from 'pg';
import { DEFAULT_SETTINGS_CONFIG } from '@/domain/defaults';
import { CANONICAL_REALMS } from '@/domain/realms-data';

export interface ResetCultivationDbOptions {
  emptyOwnerAuth?: boolean;
  ownerPasswordHash?: string;
}

/**
 * Dev-only live DB reset harness for sequential integration tests and Pre-Launch Clean Reset.
 * Strictly guarded by LIVE_DB_TEST=1 and TEST_DATABASE_URL (never shipped to VPS/prod).
 */
export async function resetCultivationTestDb(
  options: ResetCultivationDbOptions = {}
): Promise<void> {
  if (process.env.LIVE_DB_TEST !== '1') {
    throw new Error('Refusing to reset DB: LIVE_DB_TEST=1 is required.');
  }

  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    throw new Error('TEST_DATABASE_URL is not configured in .env.test.local.');
  }

  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false },
  });

  await client.connect();
  try {
    await client.query('BEGIN');
    await client.query(`
      TRUNCATE TABLE
        public.voided_manual_entries,
        public.unlocked_chapters,
        public.seclusion_blocks,
        public.toggl_quarantine,
        public.toggl_raw_entries_cache,
        public.toggl_projects,
        public.timestripe_goals_state,
        public.mohasba_sync_state,
        public.mohasba_catalog_cache,
        public.custom_rewards,
        public.pending_settings_changes,
        public.audit_log,
        public.ledger_entries,
        public.settings_versions,
        public.account_state,
        public.realm_definitions,
        public.owner_auth,
        public.auth_rate_limits,
        public.sessions,
        public.connector_secrets,
        public.idempotency_keys,
        public.toggl_http_budget_log,
        public.sync_locks,
        public.sync_runs
      RESTART IDENTITY CASCADE
    `);

    await client.query(`INSERT INTO public.account_state (id) VALUES (1)`);

    await client.query(
      `INSERT INTO public.settings_versions (version_num, effective_from, config_json, change_summary)
       VALUES (1, '-infinity'::timestamptz, $1::jsonb, 'initial_v1_seed')`,
      [JSON.stringify(DEFAULT_SETTINGS_CONFIG)]
    );

    for (const r of CANONICAL_REALMS) {
      await client.query(
        `INSERT INTO public.realm_definitions
           (rank, tier, name_en, name_ar, base_qi_threshold, lore_summary, breakthrough_sign)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          r.rank,
          r.tier,
          r.name_en,
          r.name_ar,
          r.base_qi_threshold,
          r.lore_summary,
          r.breakthrough_sign,
        ]
      );
    }

    if (!options.emptyOwnerAuth) {
      const hash = options.ownerPasswordHash ?? process.env.OWNER_PASSWORD_HASH;
      if (!hash) {
        throw new Error('OWNER_PASSWORD_HASH is required unless emptyOwnerAuth is true.');
      }
      await client.query(`SELECT public.rpc_sync_owner_password($1)`, [hash]);
    }

    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}
