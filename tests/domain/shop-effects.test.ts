import { describe, expect, it } from 'vitest';
import { CANONICAL_REALMS } from '@/domain/realms-data';
import { SHOP_CATALOG, SHOP_CATEGORIES } from '@/domain/shop/catalog';
import {
  Edit,
  Effect,
  ItemVersion,
  isSafeShopText,
  normalizeWard,
  validVersion,
  versionFor,
} from '@/domain/shop/effects';
import { groupInventoryStacks, isItemStorable } from '@/domain/shop/inventory';
import { assertPublicZeroLeak } from '@/domain/public-privacy';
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

  it('classifies storable items, groups FIFO inventory stacks, validates restore op, and stays zero-leak', () => {
    const byId = new Map(SHOP_CATALOG.map((item) => [item.itemId, item.version]));
    expect(isItemStorable('pack_1', byId.get('pack_1')!.effect_spec)).toBe(false);
    expect(isItemStorable('aura_jade', byId.get('aura_jade')!.effect_spec)).toBe(false);
    expect(isItemStorable('dao_title_seal', byId.get('dao_title_seal')!.effect_spec)).toBe(false);
    expect(isItemStorable('extra_grace', byId.get('extra_grace')!.effect_spec)).toBe(false);

    expect(isItemStorable('meridian_elixir_v2', byId.get('meridian_elixir_v2')!.effect_spec)).toBe(true);
    expect(isItemStorable('deep_focus', byId.get('deep_focus')!.effect_spec)).toBe(true);
    expect(isItemStorable('qi_gathering_pill', byId.get('qi_gathering_pill')!.effect_spec)).toBe(true);
    expect(isItemStorable('heart_salve', byId.get('heart_salve')!.effect_spec)).toBe(true);

    // Edit schema accepts archive & restore for factory items
    expect(Edit.safeParse({ op: 'archive', itemId: 'meridian_elixir_v2', expectedRev: 1 }).success).toBe(true);
    expect(Edit.safeParse({ op: 'restore', itemId: 'meridian_elixir_v2', expectedRev: 1 }).success).toBe(true);

    const stacks = groupInventoryStacks([
      {
        id: '11111111-1111-4111-8111-111111111111',
        orderId: '22222222-2222-4222-8222-222222222222',
        itemId: 'meridian_elixir_v2',
        rev: 1,
        title: 'إكسير صفاء المسارات',
        description: 'وصف',
        category: 2,
        currency: 'stones',
        effectSpec: byId.get('meridian_elixir_v2')!.effect_spec,
        acquiredAt: '2026-12-28T10:00:00Z',
        amounts: [180],
        delta: { qi: 0, stones: 0, credits: 0, essence: 0, contribution: 0, committed: 0 },
        useEligible: true,
        useEligibilityCodes: [],
      },
      {
        id: '33333333-3333-4333-8333-333333333333',
        orderId: '44444444-4444-4444-8444-444444444444',
        itemId: 'meridian_elixir_v2',
        rev: 1,
        title: 'إكسير صفاء المسارات',
        description: 'وصف',
        category: 2,
        currency: 'stones',
        effectSpec: byId.get('meridian_elixir_v2')!.effect_spec,
        acquiredAt: '2026-12-29T10:00:00Z',
        amounts: [180],
        delta: { qi: 0, stones: 0, credits: 0, essence: 0, contribution: 0, committed: 0 },
        useEligible: true,
        useEligibilityCodes: [],
      },
    ]);
    expect(stacks).toHaveLength(1);
    expect(stacks[0]!.count).toBe(2);
    expect(stacks[0]!.nextItem.id).toBe('11111111-1111-4111-8111-111111111111');

    // Normalized activeEffects + inventory pass assertPublicZeroLeak
    const publicPayload = normalizeWard(
      {
        inventoryCount: 2,
        activeEffects: [
          {
            id: '55555555-5555-4555-8555-555555555555',
            itemId: 'inner_demon_ward',
            title: 'درع الثبات',
            kind: 'arm_tribulation_ward',
            remaining: 1,
            originalCharges: 1,
            startsAt: '2026-12-29T10:00:00Z',
            endsAt: null,
            localDay: null,
            spec: { kind: 'arm_tribulation_ward', bp: 5000 },
            remainingQi: null,
          },
        ],
        inventory: stacks.map((s) => s.nextItem),
      },
      'out'
    );
    expect(() => assertPublicZeroLeak(publicPayload)).not.toThrow();
    expect(publicPayload.activeEffects[0]!.itemId).toBe('steadfast_ward');
  });
});
