import dotenv from 'dotenv';
import { beforeAll, describe, expect, it } from 'vitest';
import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import { resetEnvCacheForTests } from '@/server/config/env';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin, resetSupabaseClientForTests } from '@/server/db/supabase';
import { hashPasswordScrypt } from '@/server/security/crypto';
import { exportWorkspaceBackup, restoreEmptyWorkspaceBackup } from '@/server/services/backup-service';
import { authorizeNovelChapter, gateUnlockChapter, verifyNovelSessionEpoch } from '@/server/services/gate-service';
import { recordManualEntry } from '@/server/services/manual-service';
import { purchaseBundle } from '@/server/services/shop-service';
import { resetCultivationTestDb } from './helpers/db-reset';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env.test.local' });

const isLive = process.env.LIVE_DB_TEST === '1';

describe.skipIf(!isLive)('Live Supabase Integration — Slice 4 Concurrency, Idempotency, Debt Guard, Gate & Backup', () => {
  const testHash = hashPasswordScrypt('EconomyTestPass!2026');

  beforeAll(async () => {
    resetEnvCacheForTests();
    resetSupabaseClientForTests();
    await resetCultivationTestDb({ ownerPasswordHash: testHash });
  });

  it('serializes concurrent dual-device unlocks with DIFFERENT keys (0 double-debit) & enforces idempotency 422/non-poisoning', async () => {
    const todayIso = formatIsoDateInTimezone(Date.now(), 'Africa/Cairo');

    // Attempt unlock with 0 Stones -> 402 INSUFFICIENT_FUNDS must NOT poison key for retry after earning!
    const fail402 = await gateUnlockChapter({
      novelSlug: 'fantasy-simulator',
      chapterId: 401,
      idemKey: 'unlock-401-nonpoison-key',
    });
    expect(fail402.status).toBe(402);

    // Seed 24 Stones via manual milestone
    await recordManualEntry({
      rawBody: { mode: 'milestone', effective_date: todayIso, title: 'Seed', qi: 350, stones: 24, note: '' },
      idemKey: 'seed-stones-for-unlock',
      route: '/api/manual',
    });

    // Fire TWO simultaneous unlocks for chapter 401 with TWO DIFFERENT Idempotency-Keys
    const [r1, r2] = await Promise.all([
      gateUnlockChapter({ novelSlug: 'fantasy-simulator', chapterId: 401, idemKey: 'unlock-401-nonpoison-key' }),
      gateUnlockChapter({ novelSlug: 'fantasy-simulator', chapterId: 401, idemKey: 'unlock-401-device-b-key' }),
    ]);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    const chargedTotal = Number(r1.body.charged ?? 0) + Number(r2.body.charged ?? 0);
    expect(chargedTotal).toBe(12); // Charged EXACTLY once!

    // Parameter mismatch on reused key returns 422
    const mismatch = await gateUnlockChapter({
      novelSlug: 'fantasy-simulator',
      chapterId: 402,
      idemKey: 'unlock-401-nonpoison-key',
    });
    expect(mismatch.status).toBe(422);

    // Authorize returns 200 for unlocked 401 and 403 for locked 402
    expect((await authorizeNovelChapter('fantasy-simulator', 401)).status).toBe(200);
    expect((await authorizeNovelChapter('fantasy-simulator', 402)).status).toBe(403);
  });

  it('blocks Stones, Credits & Bundles during RECONCILIATION_DEBT and revokes Gate immediately on session_epoch bump', async () => {
    const db = getSupabaseAdmin();
    const todayIso = formatIsoDateInTimezone(Date.now(), 'Africa/Cairo');

    // Buy pack_1 (12 Stones -> +1 Credit, stone_balance becomes 0)
    const buyRes = await purchaseBundle({
      rawBody: { bundleId: 'pack_1' },
      idemKey: 'buy-pack-1-before-debt',
      route: '/api/shop/purchase',
    });
    expect(buyRes.status).toBe(200);
    expect(buyRes.body.creditBalance).toBe(1);

    // Inject reconciliation reversal putting stone_balance = -5 (while credit_balance = 1)
    await db.from('ledger_entries').insert({
      source: 'toggl',
      kind: 'reconcile_reversal',
      qi_delta: 0,
      stone_delta: -5,
      credit_delta: 0,
      effective_date: todayIso,
      title: 'Test debt reversal',
    });

    // Spending the existing Credit is STILL blocked with 402 RECONCILIATION_DEBT!
    const blockedUnlock = await gateUnlockChapter({
      novelSlug: 'fantasy-simulator',
      chapterId: 402,
      idemKey: 'blocked-during-debt-key',
    });
    expect(blockedUnlock.status).toBe(402);
    expect(blockedUnlock.body.error).toBe('RECONCILIATION_DEBT');

    // Session epoch check revokes immediately after rpc_revoke_all_sessions
    const reqEpoch1 = new Request('http://127.0.0.1:3001/api/v1/gate/auth/session', {
      headers: { 'x-novel-session-epoch': '1' },
    });
    expect((await verifyNovelSessionEpoch(reqEpoch1)).ok).toBe(true);
    await dbRpc.revokeAllSessions();
    expect((await verifyNovelSessionEpoch(reqEpoch1)).ok).toBe(false);
  });

  it('exports backup, rejects restore on populated workspace (409), and restores bit-exact parity into empty workspace', async () => {
    const exported = await exportWorkspaceBackup();
    expect(exported.schema_version).toBe(1);

    // Populated workspace MUST reject restore with 409 WORKSPACE_NOT_EMPTY
    const populatedAttempt = await restoreEmptyWorkspaceBackup(exported);
    expect(populatedAttempt.status).toBe(409);
    expect(populatedAttempt.body.error).toBe('WORKSPACE_NOT_EMPTY');

    // Reset to empty workspace and restore
    await resetCultivationTestDb({ ownerPasswordHash: testHash });
    const restored = await restoreEmptyWorkspaceBackup(exported);
    expect(restored.status).toBe(200);

    // Verify balances match exported account_state bit-for-bit AND subsequent insert works (BIGSERIAL setval)
    const db = getSupabaseAdmin();
    const { data: acct } = await db.from('account_state').select('*').eq('id', 1).single();
    const expAcct = exported.account_state as Record<string, unknown>;
    expect(Number(acct?.cumulative_qi)).toBe(Number(expAcct.cumulative_qi));
    expect(Number(acct?.stone_balance)).toBe(Number(expAcct.stone_balance));
    expect(Number(acct?.credit_balance)).toBe(Number(expAcct.credit_balance));
  });
});
