import dotenv from 'dotenv';
import { beforeAll, describe, expect, it } from 'vitest';
import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import { resetEnvCacheForTests } from '@/server/config/env';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin, resetSupabaseClientForTests } from '@/server/db/supabase';
import { hashPasswordScrypt } from '@/server/security/crypto';
import { recordManualEntry, voidManualEntry } from '@/server/services/manual-service';
import { resolveQuarantineItem } from '@/server/services/quarantine-service';
import { resetCultivationTestDb } from './helpers/db-reset';

dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env.test.local' });

const isLive = process.env.LIVE_DB_TEST === '1';

describe.skipIf(!isLive)('Live Supabase Integration — Slice 3 Toggl Budget, Sync Fencing, Quarantine & Manual Cap', () => {
  const testHash = hashPasswordScrypt('SyncTestPass!2026');

  beforeAll(async () => {
    resetEnvCacheForTests();
    resetSupabaseClientForTests();
    await resetCultivationTestDb({ ownerPasswordHash: testHash });
  });

  it('enforces Toggl 12/12 rolling budget, sync_locks fencing, and midnight-rollover quarantine freeze without clawback', async () => {
    // 1. Toggl budget soft limit 8 for cron, hard limit 12 for manual
    for (let i = 0; i < 8; i += 1) {
      const r = await dbRpc.reserveTogglBudget({ caller: 'cron', endpoint: '/me/time_entries', limit: 8 });
      expect(r.allowed).toBe(true);
    }
    const cron9 = await dbRpc.reserveTogglBudget({ caller: 'cron', endpoint: '/me/time_entries', limit: 8 });
    expect(cron9.allowed).toBe(false);

    for (let i = 0; i < 4; i += 1) {
      const r = await dbRpc.reserveTogglBudget({ caller: 'manual_sync', endpoint: '/me/time_entries', limit: 12 });
      expect(r.allowed).toBe(true);
    }
    const hard13 = await dbRpc.reserveTogglBudget({ caller: 'manual_sync', endpoint: '/me/time_entries', limit: 12 });
    expect(hard13.allowed).toBe(false);
    expect(hard13.retry_after_seconds).toBeGreaterThan(0);

    // 2. Stale lock owner rejected by fencing check inside rpc_apply_toggl_sync
    const staleCommit = await dbRpc.applyTogglSync({
      lockOwnerId: 'stale-owner',
      freezeBefore: new Date().toISOString(),
      quarantineUpserts: [],
      currentOverThresholdIds: [],
      reconcileFrom: new Date().toISOString(),
      rawEntriesCache: [],
      activeEntryJson: null,
      candidateBlocks: [],
    });
    expect(staleCommit.status).toBe(409);

    // 3. Midnight-rollover quarantine resolution freezes 8-day-old block instead of reversing it!
    const lockOwner = 'test-toggl-owner';
    expect(await dbRpc.acquireSyncLock('sync:toggl', lockOwner, 120)).toBe(true);

    const eightDaysAgoStart = new Date(Date.now() - 8 * 86_400_000).toISOString();
    const eightDaysAgoStop = new Date(Date.now() - 8 * 86_400_000 + 3600_000).toISOString();
    const todayStart = new Date(Date.now() - 7 * 3_600_000).toISOString();
    const todayStop = new Date(Date.now() - 10_000).toISOString();

    const syncRes = await dbRpc.applyTogglSync({
      lockOwnerId: lockOwner,
      freezeBefore: new Date(Date.now() - 9 * 86_400_000).toISOString(),
      quarantineUpserts: [
        {
          toggl_entry_id: 9001,
          workspace_id: 1,
          project_id: 1,
          description: 'Runaway timer',
          start_at: todayStart,
          raw_stop_at: todayStop,
          raw_duration_sec: 25200,
        },
      ],
      currentOverThresholdIds: [9001],
      reconcileFrom: new Date(Date.now() - 9 * 86_400_000).toISOString(),
      rawEntriesCache: [],
      activeEntryJson: null,
      candidateBlocks: [
        {
          block_key: '8001',
          settings_version_id: 1,
          start_at: eightDaysAgoStart,
          end_at: eightDaysAgoStop,
          effective_date: formatIsoDateInTimezone(Date.parse(eightDaysAgoStart), 'Africa/Cairo'),
          active_seconds: 3600,
          excluded_gap_seconds: 0,
          constituent_entry_ids: [8001],
          base_qi: 90,
          target_stones: 51,
          title: 'Old 8d block',
        },
      ],
    });
    expect(syncRes.status).toBe(200);
    await dbRpc.releaseSyncLock('sync:toggl', lockOwner);

    // Resolve today's quarantine item after midnight rollover (8001 is now < reconcileFrom and omitted from cache)
    const resolveRes = await resolveQuarantineItem({
      entryId: 9001,
      rawBody: { action: 'cap', expectedStatus: 'pending', cappedDurationMinutes: 60 },
      idemKey: 'quarantine-midnight-test-001',
      route: '/api/quarantine/9001/resolve',
    });
    expect(resolveRes.status).toBe(200);

    const db = getSupabaseAdmin();
    const { data: oldBlk } = await db
      .from('seclusion_blocks')
      .select('is_frozen, is_active, net_qi, net_stones')
      .eq('block_key', '8001')
      .single();

    // 8001 MUST be frozen with its original 90 Qi / 51 Stones intact (zero clawback!)
    expect(oldBlk).toMatchObject({ is_frozen: true, is_active: true, net_qi: 90, net_stones: 51 });
  });

  it('enforces Manual daily stone cap (24/day), single-use Void (409 on 2nd), and append-only ledger trigger', async () => {
    await resetCultivationTestDb({ ownerPasswordHash: testHash });
    const todayIso = formatIsoDateInTimezone(Date.now(), 'Africa/Cairo');

    const m1 = await recordManualEntry({
      rawBody: { mode: 'milestone', effective_date: todayIso, title: 'Offline study', qi: 100, stones: 30, note: '' },
      idemKey: 'manual-entry-cap-001',
      route: '/api/manual',
    });
    expect(m1.status).toBe(201);
    // Capped strictly at 24 Stones while full 100 Qi credits
    expect(m1.body.stoneDelta).toBe(24);
    expect(m1.body.qiDelta).toBe(100);

    const ledgerId = Number(m1.body.ledgerId);
    const v1 = await voidManualEntry({
      ledgerId,
      idemKey: 'manual-void-001',
      route: `/api/manual/${ledgerId}/void`,
    });
    expect(v1.status).toBe(200);
    expect(v1.body.stoneBalance).toBe(0);

    // Second void with different key returns 409 ALREADY_VOIDED
    const v2 = await voidManualEntry({
      ledgerId,
      idemKey: 'manual-void-002',
      route: `/api/manual/${ledgerId}/void`,
    });
    expect(v2.status).toBe(409);

    // Direct UPDATE/DELETE on ledger_entries fails with restrict_violation
    const db = getSupabaseAdmin();
    const { error: delErr } = await db.from('ledger_entries').delete().eq('id', ledgerId);
    expect(delErr).toBeTruthy();
  });
});
