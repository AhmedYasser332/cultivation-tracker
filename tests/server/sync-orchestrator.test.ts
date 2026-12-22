import { beforeEach, describe, expect, it, vi } from 'vitest';

const acquireSyncLockMock = vi.fn();
const renewSyncLockMock = vi.fn();
const releaseSyncLockMock = vi.fn();
const executeTogglSyncMock = vi.fn();
const executeTimestripeSyncMock = vi.fn();
const executeMohasbaSyncMock = vi.fn();
const evaluateYesterdayTribulationMock = vi.fn();

let recentManualRows: Array<{ started_at: string }> = [];
let recentManualError: { message: string } | null = null;

function makeSelectBuilder() {
  const builder = {
    eq: () => builder,
    in: () => builder,
    gt: () => builder,
    order: () => builder,
    limit: async () => ({ data: recentManualRows, error: recentManualError }),
  };
  return builder;
}

const fakeDb = {
  from: (table: string) => {
    if (table === 'sync_runs') {
      return {
        select: () => makeSelectBuilder(),
        insert: () => ({
          select: () => ({
            single: async () => ({ data: { id: 99 }, error: null }),
          }),
        }),
        update: () => ({
          eq: async () => ({ error: null }),
        }),
      };
    }
    return {};
  },
};

vi.mock('@/server/db/supabase', () => ({
  getSupabaseAdmin: () => fakeDb,
}));

vi.mock('@/server/db/rpc', () => ({
  dbRpc: {
    acquireSyncLock: (...args: unknown[]) => acquireSyncLockMock(...args),
    renewSyncLock: (...args: unknown[]) => renewSyncLockMock(...args),
    releaseSyncLock: (...args: unknown[]) => releaseSyncLockMock(...args),
  },
}));

vi.mock('@/server/connectors/toggl', () => ({
  executeTogglSync: (...args: unknown[]) => executeTogglSyncMock(...args),
}));

vi.mock('@/server/connectors/timestripe', () => ({
  executeTimestripeSync: (...args: unknown[]) => executeTimestripeSyncMock(...args),
}));

vi.mock('@/server/connectors/mohasba', () => ({
  executeMohasbaSync: (...args: unknown[]) => executeMohasbaSyncMock(...args),
}));

vi.mock('@/server/services/tribulation-service', () => ({
  evaluateYesterdayTribulation: (...args: unknown[]) => evaluateYesterdayTribulationMock(...args),
}));

import { runManualSyncAll } from '@/server/services/sync-orchestrator';

describe('Sync Orchestrator — Soft-Warning Manual Sync (No 120s Hard Block)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recentManualRows = [];
    recentManualError = null;
    acquireSyncLockMock.mockResolvedValue(true);
    renewSyncLockMock.mockResolvedValue(true);
    releaseSyncLockMock.mockResolvedValue(undefined);
    evaluateYesterdayTribulationMock.mockResolvedValue(undefined);
    executeTogglSyncMock.mockResolvedValue({ status: 'ok', fetchedCount: 2, qiDelta: 45, stoneDelta: 12 });
    executeTimestripeSyncMock.mockResolvedValue({ status: 'ok', fetchedCount: 1, qiDelta: 20, stoneDelta: 5 });
    executeMohasbaSyncMock.mockResolvedValue({ status: 'ok', fetchedCount: 5, qiDelta: 15, stoneDelta: 0 });
  });

  it('executes manual sync immediately within 120s and emits non-blocking cooldownWarning', async () => {
    recentManualRows = [{ started_at: new Date(Date.now() - 35_000).toISOString() }];

    const out = await runManualSyncAll(['toggl']);

    expect(executeTogglSyncMock).toHaveBeenCalledTimes(1);
    expect(out.results[0]?.status).toBe('ok');
    expect(out.results[0]?.recentSyncWarning).toBe(true);
    expect(out.cooldownWarning).not.toBeNull();
    expect(out.cooldownWarning!.secondsAgo).toBeGreaterThanOrEqual(34);
    expect(out.cooldownWarning!.secondsAgo).toBeLessThanOrEqual(37);
    expect(out.cooldownWarning!.windowSeconds).toBe(120);
  });

  it('clamps negative clock skew to 0 secondsAgo cleanly', async () => {
    recentManualRows = [{ started_at: new Date(Date.now() + 5_000).toISOString() }];

    const out = await runManualSyncAll(['mohasba']);

    expect(out.results[0]?.status).toBe('ok');
    expect(out.cooldownWarning?.secondsAgo).toBe(0);
  });

  it('omits cooldownWarning when source is locked or skipped_budget', async () => {
    recentManualRows = [{ started_at: new Date(Date.now() - 10_000).toISOString() }];
    acquireSyncLockMock.mockResolvedValue(false);

    const lockedOut = await runManualSyncAll(['toggl']);
    expect(lockedOut.results[0]?.status).toBe('locked');
    expect(lockedOut.cooldownWarning).toBeNull();

    acquireSyncLockMock.mockResolvedValue(true);
    executeTogglSyncMock.mockResolvedValue({
      status: 'skipped_budget',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      retryAfterSeconds: 600,
    });
    const budgetOut = await runManualSyncAll(['toggl']);
    expect(budgetOut.results[0]?.status).toBe('skipped_budget');
    expect(budgetOut.cooldownWarning).toBeNull();
  });
});
