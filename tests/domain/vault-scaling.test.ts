import { describe, expect, it } from 'vitest'
import { HabitRulesSchema, isVaultChangeLoosening, severityPreset } from '@/domain/vault/rules'
import { dailyRewardAtDay, milestoneReward, resolveVaultReward } from '@/domain/vault/curve'
import { calculatePenalty } from '@/domain/vault/penalty'
import { VaultQuerySchema } from '@/domain/vault/contracts'

describe('vault realm-percentage & essence scaling (SQL parity)', () => {
  const heavy = severityPreset('heavy')
  const medium = severityPreset('medium')

  it('matches live SQL historical progression across Ranks 10 -> 11 -> 12', () => {
    // Day 1 at Rank 10 (gap 2100, iw 6)
    expect(dailyRewardAtDay(1, heavy, { realmGap: 2100, iwLevels: 6 })).toEqual({ qi: 11, stones: 2, essence: 2, contribution: 0 })
    expect(dailyRewardAtDay(1, medium, { realmGap: 2100, iwLevels: 6 })).toEqual({ qi: 6, stones: 1, essence: 1, contribution: 0 })

    // Day 2 at Rank 11 (gap 2300, iw 10)
    expect(dailyRewardAtDay(2, heavy, { realmGap: 2300, iwLevels: 10 })).toEqual({ qi: 12, stones: 2, essence: 3, contribution: 0 })
    expect(dailyRewardAtDay(2, medium, { realmGap: 2300, iwLevels: 10 })).toEqual({ qi: 7, stones: 1, essence: 1, contribution: 0 })

    // Day 3 at Rank 12 (gap 2500, iw 14) + Day 3 minor milestone with +25% first record
    expect(dailyRewardAtDay(3, heavy, { realmGap: 2500, iwLevels: 14 })).toEqual({ qi: 13, stones: 2, essence: 3, contribution: 0 })
    expect(milestoneReward(heavy.milestones[0]!, true, heavy.record_bp, heavy, { realmGap: 2500, iwLevels: 14 }))
      .toEqual({ qi: 47, stones: 5, essence: 11, contribution: 0 })
    expect(dailyRewardAtDay(3, medium, { realmGap: 2500, iwLevels: 14 })).toEqual({ qi: 8, stones: 1, essence: 2, contribution: 0 })
    expect(milestoneReward(medium.milestones[0]!, true, medium.record_bp, medium, { realmGap: 2500, iwLevels: 14 }))
      .toEqual({ qi: 28, stones: 3, essence: 7, contribution: 0 })

    // Day 4 at Rank 12 (gap 2500, iw 14)
    expect(dailyRewardAtDay(4, heavy, { realmGap: 2500, iwLevels: 14 })).toEqual({ qi: 14, stones: 2, essence: 3, contribution: 0 })
    expect(dailyRewardAtDay(4, medium, { realmGap: 2500, iwLevels: 14 })).toEqual({ qi: 8, stones: 1, essence: 2, contribution: 0 })
  })

  it('produces exact 265 Qi combined daily across 5 seals (3 Heavy + 2 Medium) at Day 60 (Rank 12)', () => {
    const r12 = { realmGap: 2500, iwLevels: 14 }
    const h60 = dailyRewardAtDay(60, heavy, r12)
    const m60 = dailyRewardAtDay(60, medium, r12)
    expect(h60).toEqual({ qi: 63, stones: 10, essence: 15, contribution: 0 })
    expect(m60).toEqual({ qi: 38, stones: 5, essence: 7, contribution: 0 })
    expect(3 * h60.qi + 2 * m60.qi).toBe(265)
    expect(3 * h60.stones + 2 * m60.stones).toBe(40)
  })

  it('scales cleanly up to Apex Rank 39 (gap 5600) without dropping to 0', () => {
    const apex = { realmGap: 5600, iwLevels: 30 }
    expect(dailyRewardAtDay(1, heavy, apex)).toEqual({ qi: 28, stones: 2, essence: 4, contribution: 0 })
    expect(dailyRewardAtDay(60, heavy, apex)).toEqual({ qi: 140, stones: 10, essence: 20, contribution: 0 })
    expect(resolveVaultReward(heavy.crisis, heavy, apex)).toEqual({ qi: 336, stones: 20, essence: 60, contribution: 0 })
  })

  it('scales relapse & near-slip loss_qi as percentage of current realm gap', () => {
    // 30% of 2500 = 750 Qi; 25% near-slip = 188 Qi
    expect(calculatePenalty(heavy, 15858, 100, 14300, { kind: 'relapse' }, { realmGap: 2500 }))
      .toMatchObject({ lossQi: 750, lossStones: 180, afterQi: 15108, afterStones: -80 })
    expect(calculatePenalty(heavy, 15858, 100, 14300, { kind: 'near', percent: 25, wound: true }, { realmGap: 2500 }))
      .toMatchObject({ lossQi: 188, lossStones: 45, wound: 6.25 })
    // At Rank 39 (gap 5600): 30% = 1680 Qi
    expect(calculatePenalty(heavy, 120000, 500, 114400, { kind: 'relapse' }, { realmGap: 5600 }).lossQi).toBe(1680)
  })

  it('treats any qi_unit or essence_scaled mode switch as loosening under Covenant Lock', () => {
    const fixed = HabitRulesSchema.parse({})
    expect(isVaultChangeLoosening(fixed, { ...fixed, qi_unit: 'bp' })).toBe(true)
    expect(isVaultChangeLoosening(heavy, { ...heavy, qi_unit: 'fixed' })).toBe(true)
    expect(isVaultChangeLoosening(heavy, { ...heavy, essence_scaled: false })).toBe(true)
    // Tightening within the same unit mode is still allowed immediately
    expect(isVaultChangeLoosening(heavy, { ...heavy, daily: { ...heavy.daily, qi: 40 } })).toBe(false)
  })

  it('accepts unit-aware qi limits (up to 10000 bp) and rejects fixed qi > 5000', () => {
    expect(HabitRulesSchema.safeParse({ ...heavy, crisis: { ...heavy.crisis, qi: 6000 } }).success).toBe(true)
    expect(HabitRulesSchema.safeParse({ ...heavy, loss_qi: 10001 }).success).toBe(false)
    expect(HabitRulesSchema.safeParse({ qi_unit: 'fixed', crisis: { qi: 5001, stones: 0, essence: 0, contribution: 0 } }).success).toBe(false)
  })

  it('matches Postgres exact half-away-from-zero rounding on IEEE-754 .5 boundaries', () => {
    // 200 bp * 1250 gap * 1.14 / 10000 = 28.5 -> 29 (float Math.round gives 28!)
    // 25 stones * 1.14 = 28.5 -> 29
    const edgeMilestone = { day: 3, tier: 'minor' as const, reward: { qi: 200, stones: 25, essence: 0, contribution: 0 } }
    expect(milestoneReward(edgeMilestone, true, 1400, heavy, { realmGap: 1250, iwLevels: 0 })).toEqual({
      qi: 29, stones: 29, essence: 0, contribution: 0,
    })
  })

  it('validates multi-filter vault history queries including all-seals (habitId: null)', () => {
    expect(VaultQuerySchema.safeParse({
      op: 'history',
      habitId: null,
      kinds: ['daily', 'minor', 'major', 'resist'],
      status: 'pending',
      dateFrom: '2026-12-27',
      dateTo: '2026-12-31',
      search: 'alpha',
      limit: 100,
    }).success).toBe(true)
  })
})
