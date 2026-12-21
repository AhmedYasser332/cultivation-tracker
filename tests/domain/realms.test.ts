import { describe, expect, it } from 'vitest';
import { CANONICAL_REALMS } from '@/domain/realms-data';
import { computeRealmProgress, FLEDGLING_SPECTRUM, validateRealmsList } from '@/domain/realms';

describe('39 canonical realms, Realm 23 spectrum & OPM apex (FR-07 / US-07)', () => {
  it('validates all 39 canonical Halal realms (0 -> 120,000 Qi, strictly monotonic)', () => {
    expect(CANONICAL_REALMS).toHaveLength(39);
    expect(CANONICAL_REALMS[0]!.base_qi_threshold).toBe(0);
    expect(CANONICAL_REALMS[38]!.base_qi_threshold).toBe(120_000);
    expect(validateRealmsList(CANONICAL_REALMS)).toEqual({ ok: true });
  });

  it('rejects non-monotonic thresholds and non-Halal terms', () => {
    const badMonotonic = CANONICAL_REALMS.map((r) =>
      r.rank === 5 ? { ...r, base_qi_threshold: 1000 } : r
    );
    expect(validateRealmsList(badMonotonic).ok).toBe(false);

    const badLore = CANONICAL_REALMS.map((r) =>
      r.rank === 10 ? { ...r, name_en: 'Empyrean Godhood' } : r
    );
    expect(validateRealmsList(badLore).ok).toBe(false);
  });

  it('floors cleanly at 0% with Qi Deficit on reversal or scale increase (Non-Demotion Invariant)', () => {
    const snap = computeRealmProgress(15_000, 13, CANONICAL_REALMS, 1.0); // Rank 13 threshold = 16,800
    expect(snap.currentRealm.rank).toBe(13);
    expect(snap.qiDeficit).toBe(1800);
    expect(snap.progressPct).toBe(0);
    expect(snap.canBreakthrough).toBe(false);
  });

  it('tracks multi-realm overflow and Realm 23 8-color Fledgling Spectrum (Red -> Blood-Red)', () => {
    const multi = computeRealmProgress(2_500, 1, CANONICAL_REALMS, 1.0);
    // 2500 crosses rank 2(300), 3(800), 4(1500), 5(2400) -> 4 ready breakthroughs
    expect(multi.canBreakthrough).toBe(true);
    expect(multi.readyBreakthroughCount).toBe(4);
    expect(multi.targetRankIfClaimAll).toBe(5);

    // Realm 23 (48,300 -> 52,000, delta 3,700)
    const start23 = computeRealmProgress(48_300, 23, CANONICAL_REALMS, 1.0);
    expect(start23.fledglingSpectrum?.activeColor.id).toBe('red');
    expect(start23.fledglingSpectrum?.litCount).toBe(0);

    const mid23 = computeRealmProgress(48_300 + 1850, 23, CANONICAL_REALMS, 1.0); // exact 0.5 boundary -> litCount 5, activeIndex 4 (Blue)
    expect(mid23.fledglingSpectrum?.litCount).toBe(5);
    expect(mid23.fledglingSpectrum?.activeIndex).toBe(4);
    expect(mid23.fledglingSpectrum?.activeColor.id).toBe('blue');

    const end23 = computeRealmProgress(52_000, 23, CANONICAL_REALMS, 1.0);
    expect(end23.fledglingSpectrum?.activeColor.id).toBe('blood-red');
    expect(end23.fledglingSpectrum?.litCount).toBe(8);
    expect(FLEDGLING_SPECTRUM[7]!.id).toBe('blood-red');
  });

  it('handles Realm 39 (OPM) terminal apex with zero NaN and respects scale-induced Qi Deficit', () => {
    const apex = computeRealmProgress(125_000, 39, CANONICAL_REALMS, 1.0);
    expect(apex.isApex).toBe(true);
    expect(apex.nextRealm).toBeNull();
    expect(apex.progressPct).toBe(100);
    expect(apex.canBreakthrough).toBe(false);

    const apexDeficit = computeRealmProgress(125_000, 39, CANONICAL_REALMS, 1.5); // 180,000 required
    expect(apexDeficit.qiDeficit).toBe(55_000);
    expect(apexDeficit.progressPct).toBe(0);
  });
});
