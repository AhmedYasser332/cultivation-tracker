import { describe, expect, it } from 'vitest'
import { describeBreakthroughImpact, describeLedgerEntryBreakdown, groupLedgerByDay } from '@/domain/ledger-breakdown'
import type { LedgerBreakthroughBanner, LedgerDaySummary, LedgerFeedItem } from '@/client/types/bootstrap'

describe('ledger breakdown & day grouping', () => {
  it('never leaks metadata_json on masked inner_balance rows', () => {
    const masked: LedgerFeedItem = {
      id: 99,
      entry_type: 'ledger',
      source: 'tribulation',
      kind: 'inner_balance',
      effective_date: '2026-12-31',
      title: 'توازن داخلي',
      qi_delta: 47,
      stone_delta: 5,
      essence_delta: 11,
      contribution_delta: 0,
      metadata_json: { secret_habit: 'overthinking' },
      created_at: '2026-12-31T08:00:00Z',
    }
    const lines = describeLedgerEntryBreakdown(masked)
    const serialized = JSON.stringify(lines)
    expect(serialized).not.toContain('overthinking')
    expect(serialized).toContain('توازن داخلي')
  })

  it('extracts human-readable Toggl breakdown lines', () => {
    const item: LedgerFeedItem = {
      id: 10,
      entry_type: 'ledger',
      source: 'toggl',
      kind: 'earn',
      effective_date: '2026-12-30',
      title: 'خلوة تركيز',
      qi_delta: 210,
      stone_delta: 22,
      duration_seconds: 5400,
      metadata_json: {
        project_weight: 2,
        qi_multiplier: 1.5,
        dao_heart_bonus_pct: 7.5,
        inner_world_qi_bonus_pct: 4.0,
      },
      created_at: '2026-12-30T14:00:00Z',
    }
    const lines = describeLedgerEntryBreakdown(item)
    expect(lines.some((l) => l.value === '01:30:00')).toBe(true)
    expect(lines.some((l) => l.value === '×2.00')).toBe(true)
    expect(lines.some((l) => l.value === '+7.50%')).toBe(true)
  })

  it('merges cross-page items for the same date without duplicating day groups or rows', () => {
    const items: LedgerFeedItem[] = [
      { id: 3, entry_type: 'ledger', source: 'toggl', kind: 'earn', effective_date: '2026-12-30', qi_delta: 100, stone_delta: 10, created_at: '2026-12-30T15:00:00Z' },
      { id: 2, entry_type: 'ledger', source: 'mohasba', kind: 'earn', effective_date: '2026-12-30', qi_delta: 20, stone_delta: 4, created_at: '2026-12-30T09:00:00Z' },
      // duplicate id from pagination overlap
      { id: 2, entry_type: 'ledger', source: 'mohasba', kind: 'earn', effective_date: '2026-12-30', qi_delta: 20, stone_delta: 4, created_at: '2026-12-30T09:00:00Z' },
      { id: 1, entry_type: 'ledger', source: 'toggl', kind: 'earn', effective_date: '2026-12-29', qi_delta: 80, stone_delta: 8, created_at: '2026-12-29T18:00:00Z' },
    ]
    const bts: LedgerBreakthroughBanner[] = [
      {
        id: 5, from_rank: 11, to_rank: 12, realm_name_ar: 'الذروة الفانية المطلقة', realm_name_en: 'Absolute Mortal Peak',
        tier: 'Mortal Realms', reached_at: '2026-12-29T20:15:27Z', local_date: '2026-12-29',
        from_gap: 2300, to_gap: 2500, gap_change_pct: 8.7, cumulative_qi_at: 14319,
      },
    ]
    const summaries: LedgerDaySummary[] = []
    const grouped = groupLedgerByDay(items, bts, summaries)
    expect(grouped).toHaveLength(2)
    expect(grouped[0]!.date).toBe('2026-12-30')
    expect(grouped[0]!.items).toHaveLength(2)
    expect(grouped[0]!.summary.qi_net).toBe(120)
    expect(grouped[1]!.date).toBe('2026-12-29')
    expect(grouped[1]!.breakthroughs).toHaveLength(1)
    expect(describeBreakthroughImpact(bts[0]!)).toContain('2,300')
    expect(describeBreakthroughImpact(bts[0]!)).toContain('2,500')
  })
})
