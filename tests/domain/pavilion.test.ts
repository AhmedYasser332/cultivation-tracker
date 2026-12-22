import { describe, expect, it } from 'vitest';
import { DEFAULT_ACTIVE_EFFECTS, DEFAULT_PAVILION_CONFIG } from '@/domain/defaults';
import { evaluatePavilionCatalog, PAVILION_CATALOG } from '@/domain/pavilion';

describe('Cultivation Pavilion 10-item catalog', () => {
  it('defines exactly 10 unique items across all 4 categories', () => {
    expect(PAVILION_CATALOG).toHaveLength(10);
    const ids = new Set(PAVILION_CATALOG.map((i) => i.id));
    expect(ids.size).toBe(10);
  });

  it('enforces Sect Rank locks, daily/weekly/held limits, and incense 100% warning', () => {
    const items = evaluatePavilionCatalog({
      todayIso: '2026-12-22',
      pavilionConfig: DEFAULT_PAVILION_CONFIG,
      sectContribution: 100, // Rank 1 (< 250 for Rank 2, < 750 for Rank 3)
      stoneBalance: 200,
      activeEffects: { ...DEFAULT_ACTIVE_EFFECTS, inner_demon_ward_active: true },
      recentPurchases: [
        { item_id: 'qi_gathering_pill', effective_date: '2026-12-22', period_week: '2026-W52' },
        { item_id: 'qi_gathering_pill', effective_date: '2026-12-22', period_week: '2026-W52' },
        { item_id: 'seclusion_leave_talisman', effective_date: '2026-12-22', period_week: '2026-W52' },
      ],
      effectiveDaoHeartScore: 100,
      activeTribulationDebuff: 0,
    });

    const pill = items.find((i) => i.item.id === 'qi_gathering_pill')!;
    expect(pill.canBuy).toBe(false); // daily limit 2 reached

    const bottleneck = items.find((i) => i.item.id === 'bottleneck_pill')!;
    expect(bottleneck.rankLocked).toBe(true);
    expect(bottleneck.canBuy).toBe(false);

    const titleSeal = items.find((i) => i.item.id === 'dao_title_seal')!;
    expect(titleSeal.rankLocked).toBe(true);

    const ward = items.find((i) => i.item.id === 'inner_demon_ward')!;
    expect(ward.isActiveOrHeld).toBe(true);
    expect(ward.canBuy).toBe(false);

    const talisman = items.find((i) => i.item.id === 'seclusion_leave_talisman')!;
    expect(talisman.canBuy).toBe(false); // same-day active

    const incense = items.find((i) => i.item.id === 'heart_calming_incense')!;
    expect(incense.canBuy).toBe(true);
    expect(incense.warningAr).toBeTruthy();
  });
});
