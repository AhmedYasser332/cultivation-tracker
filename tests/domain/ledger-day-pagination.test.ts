import { describe, expect, it } from 'vitest';
import { parseCompositeCursor, sliceByWholeDays } from '@/server/services/ledger-service';
import type { LedgerFeedItem } from '@/domain/ledger-types';

function makeItemsForDays(dayCount: number, perDay = 3): LedgerFeedItem[] {
  const items: LedgerFeedItem[] = [];
  let id = dayCount * perDay + 100;
  for (let d = 0; d < dayCount; d++) {
    const dt = new Date(Date.UTC(2026, 11, 31 - d));
    const iso = dt.toISOString().slice(0, 10);
    for (let j = 0; j < perDay; j++) {
      items.push({
        id: id--,
        entry_type: 'ledger',
        source: 'toggl',
        kind: 'earn',
        effective_date: iso,
        created_at: `${iso}T12:00:00Z`,
        qi_delta: 50,
        stone_delta: 5,
      });
    }
  }
  return items;
}

describe('public ledger 15-day whole-day pagination', () => {
  it('parses day cursors and legacy row cursors cleanly', () => {
    expect(parseCompositeCursor('day:2026-12-17')).toEqual({ kind: 'day', date: '2026-12-17' });
    expect(parseCompositeCursor('2026-12-17|42')).toEqual({ kind: 'row', date: '2026-12-17', id: 42 });
    expect(parseCompositeCursor('99')).toEqual({ kind: 'row', date: null, id: 99 });
    expect(parseCompositeCursor('day:bad-date')).toBeNull();
  });

  it('returns exactly 15 full days without splitting the 15th day, then returns the remaining 5 days', () => {
    const all = makeItemsForDays(20, 4); // 80 rows across 20 days
    const first = sliceByWholeDays(all, 15, false);
    const firstDates = new Set(first.page.map((x) => x.effective_date));
    expect(firstDates.size).toBe(15);
    expect(first.page).toHaveLength(60); // 15 * 4 — zero split days
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).toBe(`day:${first.page[first.page.length - 1]!.effective_date}`);

    const cutoff = first.nextCursor!.slice(4);
    const remaining = all.filter((x) => (x.effective_date ?? '') < cutoff);
    const second = sliceByWholeDays(remaining, 15, false);
    expect(new Set(second.page.map((x) => x.effective_date)).size).toBe(5);
    expect(second.page).toHaveLength(20);
    expect(second.hasMore).toBe(false);
    expect(second.nextCursor).toBeNull();
  });

  it('drops the potentially truncated oldest day when SQL fetch cap hits mid-window', () => {
    const tenDays = makeItemsForDays(10, 2);
    const sliced = sliceByWholeDays(tenDays, 15, true);
    expect(new Set(sliced.page.map((x) => x.effective_date)).size).toBe(9);
    expect(sliced.hasMore).toBe(true);
    expect(sliced.nextCursor).toBe(`day:${sliced.page[sliced.page.length - 1]!.effective_date}`);
  });

  it('falls back to a row cursor if a single day alone exceeds maxItems', () => {
    const hugeDay = makeItemsForDays(1, 20);
    const sliced = sliceByWholeDays(hugeDay, 15, false, 10);
    expect(sliced.page).toHaveLength(10);
    expect(sliced.hasMore).toBe(true);
    expect(sliced.nextCursor).toMatch(/^\d{4}-\d{2}-\d{2}\|\d+$/);
  });
});
