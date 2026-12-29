import { describe, expect, it } from 'vitest';
import { CANONICAL_REALMS } from '@/domain/realms-data';
import { SHOP_CATALOG, SHOP_CATEGORIES } from '@/domain/shop/catalog';
import {
  Effect,
  ItemVersion,
  isSafeShopText,
  normalizeWard,
  validVersion,
  versionFor,
} from '@/domain/shop/effects';
import { discountedCost, portion, realmGap, scaledEssence } from '@/domain/shop/quote';

const REALM_BASES = CANONICAL_REALMS.map((r) => r.base_qi_threshold);

describe('Wave 3 Grand Pavilion — Effect Composer & Numerical Contracts', () => {
  it('seeds exactly 38 built-in items across 5 built-in categories + 6 category descriptors', () => {
    expect(SHOP_CATALOG).toHaveLength(38);
    expect(SHOP_CATEGORIES).toHaveLength(6);
    const ids = new Set(SHOP_CATALOG.map((i) => i.itemId));
    expect(ids.size).toBe(38);
    for (const item of SHOP_CATALOG) {
      expect(validVersion(item.itemId, item.version)).toBe(true);
      expect(item.category).toBeGreaterThanOrEqual(1);
      expect(item.category).toBeLessThanOrEqual(5);
      expect(item.version.description.length).toBeGreaterThanOrEqual(25);
      expect(item.version.description.length).toBeLessThanOrEqual(400);
      expect(isSafeShopText(item.version.description)).toBe(true);
    }
  });

  it('enforces exact master-plan §3.1 numerical table for ranks 1, 8, 20, 35 and rank 39 terminal', () => {
    const cases = [
      { rank: 1, gap: 300, g8: 24, p15: 45, s25: 75, c6: 25, c5: 20, b10: 30 },
      { rank: 8, gap: 1700, g8: 136, p15: 255, s25: 425, c6: 102, c5: 85, b10: 170 },
      { rank: 20, gap: 3400, g8: 272, p15: 510, s25: 850, c6: 204, c5: 170, b10: 340 },
      { rank: 35, gap: 4900, g8: 392, p15: 735, s25: 1225, c6: 294, c5: 245, b10: 490 },
    ];
    for (const c of cases) {
      const g = realmGap(REALM_BASES, c.rank, 1);
      expect(g.gap).toBe(c.gap);
      expect(portion(g.gap!, 800, 20)).toBe(c.g8);
      expect(portion(g.gap!, 1500, 40)).toBe(c.p15);
      expect(portion(g.gap!, 2500, 60)).toBe(c.s25);
      expect(portion(g.gap!, 600, 25)).toBe(c.c6);
      expect(portion(g.gap!, 500, 20)).toBe(c.c5);
      expect(portion(g.gap!, 1000, 30)).toBe(c.b10);
    }

    const rank8Scaled = realmGap(REALM_BASES, 8, 1.5);
    expect(rank8Scaled.gap).toBe(2550);
    expect(portion(rank8Scaled.gap!, 800, 20)).toBe(204);

    const rank39 = realmGap(REALM_BASES, 39, 1);
    expect(rank39.nextQi).toBeNull();
    expect(rank39.gap).toBeNull();

    // Rounding collision rejection
    expect(() => realmGap(REALM_BASES, 1, 0.0001)).toThrow(/INVALID_REALMS/);
  });

  it('computes landmark-scaled world essence and discounts accurately', () => {
    expect(scaledEssence(60, [0, 0, 0, 0, 0, 0])).toBe(60);
    expect(scaledEssence(60, [3, 3, 3, 2, 2, 2])).toBe(90);
    expect(scaledEssence(60, [5, 5, 5, 5, 5, 5])).toBe(120);
    expect(discountedCost(100, 3000)).toBe(70);
    expect(discountedCost(1, 5000)).toBe(1);
  });

  it('validates effect bounds, defaults, duplicate families, and S/C/E currency safety', () => {
    // Defaults populate on valid discriminators
    const parsed = Effect.parse({ kind: 'grant_qi_realm_gap_pct', bp: 800 });
    expect(parsed).toEqual({ kind: 'grant_qi_realm_gap_pct', bp: 800, floor: 20 });

    // Out-of-bounds rejected
    expect(Effect.safeParse({ kind: 'grant_qi_fixed', amount: 0 }).success).toBe(false);
    expect(Effect.safeParse({ kind: 'grant_qi_fixed', amount: 1001 }).success).toBe(false);
    expect(Effect.safeParse({ kind: 'arm_timed_qi_boost', bp: 99, hours: 3 }).success).toBe(false);
    expect(Effect.safeParse({ kind: 'arm_timed_qi_boost', bp: 500, hours: 25 }).success).toBe(false);
    expect(Effect.safeParse({ kind: 'grant_qi_fixed', amount: 10, extra: 1 }).success).toBe(false);

    // Duplicate family (fixed + scaled Qi) rejected
    const dupQi = ItemVersion.parse({
      title: 'تجربة',
      price: 50,
      currency: 'stones',
      effect_spec: {
        effects: [
          { kind: 'grant_qi_fixed', amount: 20 },
          { kind: 'grant_qi_realm_gap_pct', bp: 500, floor: 10 },
        ],
      },
    });
    expect(validVersion('custom_dup', dupQi)).toBe(false);

    // Non-stone currency cannot grant Qi, credits, or stones-only buffs
    const badCurrency = ItemVersion.parse({
      title: 'ثغرة',
      price: 50,
      currency: 'sect_contribution',
      effect_spec: { effects: [{ kind: 'grant_qi_fixed', amount: 50 }] },
    });
    expect(validVersion('custom_bad', badCurrency)).toBe(false);

    // Non-stone currency allows real-world treats & world discounts/auras
    const goodC = ItemVersion.parse({
      title: 'خصم معلم',
      price: 80,
      currency: 'sect_contribution',
      effect_spec: {
        real_world_treat: 'استراحة شاي هادئة',
        effects: [{ kind: 'arm_landmark_discount', bp: 2000 }],
      },
    });
    expect(validVersion('custom_good', goodC)).toBe(true);

    // Empty treat + empty effects rejected
    expect(
      ItemVersion.safeParse({
        title: 'فارغ',
        price: 10,
        currency: 'stones',
        effect_spec: { real_world_treat: null, effects: [] },
      }).success
    ).toBe(false);

    // Pack rules: price must be null and must include exact chapter credits
    expect(
      versionFor('pack_5').safeParse({
        title: 'خمسة فصول',
        price: 80,
        currency: 'stones',
        effect_spec: { effects: [{ kind: 'grant_chapter_credits', count: 5 }] },
      }).success
    ).toBe(false);
  });

  it('enforces Halal lore text guard and symmetric ward alias normalizer', () => {
    expect(isSafeShopText('إعادة تشكيل العالم الداخلي')).toBe(true);
    expect(isSafeShopText('خلق عالم جديد')).toBe(false);
    expect(isSafeShopText('مَخْلُوق')).toBe(false);

    const out = normalizeWard(
      { itemId: 'inner_demon_ward', innerDemonWardActive: true, title: 'درع الثبات' },
      'out'
    );
    expect(out).toEqual({
      itemId: 'steadfast_ward',
      steadfastWardActive: true,
      title: 'درع الثبات',
    });

    const roundTrip = normalizeWard(out, 'in');
    expect(roundTrip).toEqual({
      itemId: 'inner_demon_ward',
      innerDemonWardActive: true,
      title: 'درع الثبات',
    });

    expect(() =>
      normalizeWard({ inner_demon_ward: 1, steadfast_ward: 2 }, 'in')
    ).toThrow(/WARD_ALIAS_COLLISION/);
  });
});
