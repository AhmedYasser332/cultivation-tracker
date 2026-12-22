import { describe, expect, it } from 'vitest';
import { applyDaoHeartModifiers } from '@/domain/dao-heart';
import { DEFAULT_TRIBULATION_CONFIG } from '@/domain/defaults';
import { evaluateTribulationDay } from '@/domain/tribulation';

describe('Daily Focus Tribulation & Effective Dao Heart', () => {
  it('exempts configured rest days (Friday = 5) and Leave Talisman', () => {
    // 2026-12-25 is a Friday
    const fri = evaluateTribulationDay({
      evalDate: '2026-12-25',
      config: DEFAULT_TRIBULATION_CONFIG,
      actualSeconds: 0,
      hasLeaveTalisman: false,
      innerDemonWardActive: false,
      currentStoneBalance: 100,
      currentCumulativeQi: 5000,
      currentRealmFloorQi: 4000,
    });
    expect(fri.status).toBe('exempt_rest_day');
    expect(fri.stonePenalty).toBe(0);
    expect(fri.qiPenalty).toBe(0);

    const talisman = evaluateTribulationDay({
      evalDate: '2026-12-22',
      config: DEFAULT_TRIBULATION_CONFIG,
      actualSeconds: 0,
      hasLeaveTalisman: true,
      innerDemonWardActive: false,
      currentStoneBalance: 100,
      currentCumulativeQi: 5000,
      currentRealmFloorQi: 4000,
    });
    expect(talisman.status).toBe('exempt_talisman');
  });

  it('scales penalties linearly, halves with Inner Demon Ward, and clamps Stone >= 0 and Qi >= realm floor', () => {
    // 60m out of 120m => 50% shortfall
    const half = evaluateTribulationDay({
      evalDate: '2026-12-22',
      config: DEFAULT_TRIBULATION_CONFIG,
      actualSeconds: 3600,
      hasLeaveTalisman: false,
      innerDemonWardActive: false,
      currentStoneBalance: 100,
      currentCumulativeQi: 5000,
      currentRealmFloorQi: 4000,
    });
    expect(half.status).toBe('penalized');
    expect(half.shortfallRatio).toBe(0.5);
    expect(half.stonePenalty).toBe(25); // round(50 * 0.5)
    expect(half.qiPenalty).toBe(150); // round(300 * 0.5)
    expect(half.daoHeartDebuff).toBe(7.5); // 15 * 0.5

    // Ward halves again (0.5 * 0.5 = 0.25) AND low balances clamp cleanly
    const wardedClamped = evaluateTribulationDay({
      evalDate: '2026-12-22',
      config: DEFAULT_TRIBULATION_CONFIG,
      actualSeconds: 0,
      hasLeaveTalisman: false,
      innerDemonWardActive: true,
      currentStoneBalance: 3,
      currentCumulativeQi: 4020,
      currentRealmFloorQi: 4000,
    });
    expect(wardedClamped.wardApplied).toBe(true);
    expect(wardedClamped.stonePenalty).toBe(3); // clamped at stoneBalance=3
    expect(wardedClamped.qiPenalty).toBe(20); // clamped at 4020-4000=20 (never demotes rank!)
    expect(wardedClamped.daoHeartDebuff).toBe(7.5);
  });

  it('applies Dao Heart modifiers strictly on matching todayIso without leaking past midnight', () => {
    const withDebuff = applyDaoHeartModifiers({
      rawScorePct: 80,
      todayIso: '2026-12-22',
      tribulationDebuff: 10,
      tribulationDate: '2026-12-22',
      incenseBonus: 0,
      incenseDate: null,
      floorPct: 50,
      maxBonusPct: 20,
    });
    expect(withDebuff.effectiveScorePct).toBe(70);
    expect(withDebuff.activeDebuff).toBe(10);

    // Next day: yesterday debuff expires automatically
    const nextDay = applyDaoHeartModifiers({
      rawScorePct: 80,
      todayIso: '2026-12-23',
      tribulationDebuff: 10,
      tribulationDate: '2026-12-22',
      incenseBonus: 8,
      incenseDate: '2026-12-22',
      floorPct: 50,
      maxBonusPct: 20,
    });
    expect(nextDay.effectiveScorePct).toBe(80);
    expect(nextDay.activeDebuff).toBe(0);
    expect(nextDay.activeIncense).toBe(0);
  });
});
