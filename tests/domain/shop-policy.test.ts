import { describe, expect, it } from 'vitest';
import { CANONICAL_REALMS } from '@/domain/realms-data';
import { SHOP_CATALOG } from '@/domain/shop/catalog';
import { Edit, ItemVersion } from '@/domain/shop/effects';
import { isLooseningChange, lockOffDelayed, splitChange } from '@/domain/shop/policy';
import { realmGap, weeklyReservation } from '@/domain/shop/quote';

const REALM_BASES = CANONICAL_REALMS.map((r) => r.base_qi_threshold);

describe('Wave 3 Grand Pavilion — Covenant Policy & Weekly Qi Reservations', () => {
  it('classifies tightening vs loosening and splits mixed edits cleanly', () => {
    const base = SHOP_CATALOG.find((i) => i.itemId === 'qi_gathering_pill')!.version;

    // Raising price + lowering daily limit is strict tightening (immediate even when locked)
    const tightened = ItemVersion.parse({ ...base, price: 60, daily_limit: 1, weekly_limit: 1 });
    expect(isLooseningChange(base, tightened)).toBe(false);
    const tSplit = splitChange(base, tightened, true);
    expect(Object.keys(tSplit.pending)).toHaveLength(0);
    expect(tSplit.immediate.price).toBe(60);

    // Lowering price is loosening (delayed 24h when locked)
    const cheaper = ItemVersion.parse({ ...base, price: 30 });
    expect(isLooseningChange(base, cheaper)).toBe(true);
    const cSplit = splitChange(base, cheaper, true);
    expect(cSplit.pending.price).toBe(30);
    expect(cSplit.immediate.price).toBeUndefined();

    // Mixed edit: tightening description/daily_limit immediate, loosening price delayed
    const mixed = ItemVersion.parse({ ...base, title: 'حبة جمع مطوّرة', price: 35, weekly_limit: 1 });
    const mSplit = splitChange(base, mixed, true);
    expect(mSplit.immediate.title).toBe('حبة جمع مطوّرة');
    expect(mSplit.immediate.weekly_limit).toBe(1);
    expect(mSplit.pending.price).toBe(35);

    // Currency change keeps currency + price together in pending
    const swapped = ItemVersion.parse({
      ...base,
      currency: 'sect_contribution',
      price: 100,
      effect_spec: { effects: [{ kind: 'arm_landmark_discount', bp: 1500 }] },
    });
    const sSplit = splitChange(base, swapped, true);
    expect(sSplit.pending.currency).toBe('sect_contribution');
    expect(sSplit.pending.price).toBe(100);
  });

  it('rejects coupled guarded pack edits and delays unlocking covenant', () => {
    const pack5 = SHOP_CATALOG.find((i) => i.itemId === 'pack_5')!.version;
    const loosenedPack = ItemVersion.parse({
      ...pack5,
      effect_spec: {
        real_world_treat: 'فصل إضافي',
        effects: [{ kind: 'grant_chapter_credits', count: 5 }],
      },
    });
    expect(() => splitChange(pack5, loosenedPack, true, true)).toThrow(
      /COUPLED_PENDING_SPLIT_REQUIRED/
    );

    expect(lockOffDelayed(true, false)).toBe(true);
    expect(lockOffDelayed(false, true)).toBe(false);
    expect(lockOffDelayed(true, true)).toBe(false);

    // Valid lock op schema + cancel with base_rev=0 (pending custom create)
    expect(Edit.safeParse({ op: 'lock', enabled: true, expectedRev: 1 }).success).toBe(true);
    expect(Edit.safeParse({ op: 'cancel', itemId: 'custom_abc', expectedRev: 0 }).success).toBe(true);
  });

  it('computes §3.6 Qi reservation estimates with weekly cap removed (migration 0013)', () => {
    const { gap } = realmGap(REALM_BASES, 1, 0.5);
    expect(gap).toBe(150);

    const surge = SHOP_CATALOG.find((i) => i.itemId === 'weekly_surge')!.version.effect_spec.effects;
    const pure = SHOP_CATALOG.find((i) => i.itemId === 'pure_condensation')!.version.effect_spec.effects;
    const dual = SHOP_CATALOG.find((i) => i.itemId === 'dual_seclusion')!.version.effect_spec.effects;

    const rSurge = weeklyReservation(surge, gap, 0.5);
    expect(rSurge.reserved_bp).toBe(2500);
    expect(rSurge.reserved_qi).toBe(60);
    expect(rSurge.eligible).toBe(true);

    const rPure = weeklyReservation(pure, gap, 0.5);
    expect(rPure.reserved_bp).toBe(1500);
    expect(rPure.reserved_qi).toBe(40);
    expect(rPure.eligible).toBe(true);

    const rDualAfterPure = weeklyReservation(dual, gap, 0.5, {
      reserved_bp: rPure.reserved_bp,
      reserved_qi: rPure.reserved_qi,
    });
    expect(rDualAfterPure.reserved_bp).toBe(1000);
    expect(rDualAfterPure.reserved_qi).toBe(40);
    expect(rDualAfterPure.eligible).toBe(true);

    // Fixed 40 Qi at gap=150 reserves ceil(10000*40/150) = 2667 bp; still eligible after migration 0013
    const rFixed40 = weeklyReservation([{ kind: 'grant_qi_fixed', amount: 40 }], gap, 0.5);
    expect(rFixed40.reserved_bp).toBe(2667);
    expect(rFixed40.eligible).toBe(true);

    // Sole-dose metadata remains computed accurately
    const rank35Gap = realmGap(REALM_BASES, 35, 1).gap!;
    const rHighSurge = weeklyReservation(surge, rank35Gap, 0.5);
    expect(rHighSurge.soleDose).toBe(true);
    expect(rHighSurge.eligible).toBe(true);

    // At rank 39 (gap=null), Qi grants remain disabled
    const rRank39 = weeklyReservation(surge, null, 1);
    expect(rRank39.eligible).toBe(false);
  });
});
