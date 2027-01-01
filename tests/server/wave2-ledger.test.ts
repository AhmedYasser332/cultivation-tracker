import { expect, it, vi } from 'vitest';
import { queryLedgerFeed } from '@/server/services/ledger-service';

const today = '2026-12-01';
const entry = (id: number, kind: string, qi_delta: number, metadata_json = {}, source = 'toggl') => ({
  id, effective_date: today, created_at: today + 'T10:00:00Z', kind, source, qi_delta, metadata_json,
});
const focus = { mode: 'focus', duration_minutes: 10 };
const tables: Record<string, unknown[]> = {
  voided_manual_entries: [{ original_ledger_id: 5 }],
  seclusion_blocks: [
    { block_key: 'active', active_seconds: 1800, effective_date: today, is_active: true },
    { block_key: 'gone', active_seconds: 900, effective_date: today, is_active: false },
  ],
  ledger_entries: [
    { ...entry(10, 'unlock_chapter', 0, {}, 'novel_gate'), credit_delta: -1 },
    { ...entry(9, 'earn', 0, {}, 'shop'), credit_delta: 2 },
    entry(8, 'reconcile_delta', 3, { block_key: 'active', active_seconds: 1200 }),
    entry(7, 'reconcile_reversal', -7, { block_key: 'gone' }),
    entry(6, 'manual_void', -5, focus, 'manual'),
    entry(5, 'earn', 5, focus, 'manual'),
    entry(4, 'earn', 5, focus, 'manual'),
    entry(3, 'earn', 7, { block_key: 'gone' }),
    entry(2, 'earn', 10, { block_key: 'active', active_seconds: 1500 }),
    { ...entry(1, 'earn', 2), effective_date: '2026-11-30' },
  ],
};
vi.mock('@/server/db/supabase', () => ({
  getSupabaseAdmin: () => ({
    from: (table: string) => ({
      data: tables[table] ?? [],
      select() { return this; }, in() { return this; }, order() { return this; },
      limit() { return this; }, lte() { return this; }, gte() { return this; },
    }),
  }),
}));

it('counts canonical active and non-voided focus once, preserving every financial delta', async () => {
  const first = await queryLedgerFeed({ dayLimit: 1 });
  expect(first.periodTotals).toMatchObject({ qi_net: 20, focus_seconds: 2400, credits_net: 1, entry_count: 10 });
  expect(first.daySummaries[0]).toMatchObject({ qi_net: 18, focus_seconds: 2400, credits_net: 1 });
  expect(first.nextCursor).toBe('day:' + today);
  const second = await queryLedgerFeed({ dayLimit: 1, cursor: first.nextCursor });
  expect(second.items.map(i => i.id)).toEqual([1]);
  expect(second.periodTotals).toEqual(first.periodTotals);
  const byRow = await queryLedgerFeed({ limit: 1, cursor: today + '|5' });
  expect(byRow.items.map(i => i.id)).toEqual([4]);
  expect(byRow.periodTotals).toEqual(first.periodTotals);
});

it('includes credit-only earnings and spending with signed direction filters', async () => {
  const earn = await queryLedgerFeed({ direction: 'earn' });
  const spend = await queryLedgerFeed({ direction: 'spend' });
  expect(earn.periodTotals.credits_net).toBe(2);
  expect(spend.periodTotals.credits_net).toBe(-1);
  expect(spend.periodTotals.focus_seconds).toBe(0);
});
