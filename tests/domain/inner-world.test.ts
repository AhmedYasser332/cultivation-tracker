import { describe, expect, it } from 'vitest';
import { DEFAULT_INNER_WORLD_CONFIG } from '@/domain/defaults';
import {
  computeCultivatorCensus,
  computeInnerWorldDomains,
  computeInnerWorldPassives,
  computeInnerWorldWeather,
  computeThreePathEquilibrium,
  COSMIC_UNITS,
  DEFAULT_INNER_WORLD_LANDMARKS,
  evaluateFoundationEligibility,
  FLEDGLING_SPECTRUM,
  formatCosmicScale,
  formatScientificExact,
  getFledglingCeiling,
  getImmortalCeiling,
  IMMORTAL_POTENTIALS,
  INNER_WORLD_LANDMARKS,
  TOTAL_CELLS_STANDARD,
} from '@/domain/inner-world';

describe('Wave 2 Inner World Cosmology, Passives, and Foundation Gates', () => {
  it('formats custom cultivation cosmic units and scientific notation deterministically', () => {
    expect(formatCosmicScale(0, 'cosmic')).toBe('0');
    expect(formatCosmicScale(850, 'cosmic')).toBe('850');
    expect(formatCosmicScale(15_000, 'cosmic')).toContain('ألف');
    expect(formatCosmicScale(50e12, 'cosmic')).toBe('50 تريليون');
    expect(formatCosmicScale(3.5e15, 'cosmic')).toContain('مَجرّ');
    expect(formatCosmicScale(2.4e21, 'cosmic')).toContain('فَلَك');
    expect(formatCosmicScale(7.2e48, 'cosmic')).toContain('مُطلَق');
    expect(formatCosmicScale(2.5e18, 'scientific')).toBe('2.5 × 10^18');
    expect(formatScientificExact(50e12)).toBe('5 × 10^13');
    expect(COSMIC_UNITS).toHaveLength(16);
  });

  it('awakens 50T cellular worlds strictly at Rank >= 13 and caps all passives even at Rank 39 Lv5', () => {
    const r12 = computeInnerWorldDomains({
      rank: 12,
      daoHeartScore: 80,
      tribulationActive: false,
      landmarks: DEFAULT_INNER_WORLD_LANDMARKS,
    });
    expect(r12.cells.awakened).toBe(0);
    expect(r12.primary.galaxies).toBeGreaterThan(0);

    const r13 = computeInnerWorldDomains({
      rank: 13,
      daoHeartScore: 80,
      tribulationActive: false,
      landmarks: DEFAULT_INNER_WORLD_LANDMARKS,
    });
    expect(r13.cells.awakened).toBeGreaterThan(0);

    const maxLandmarks = {
      sanctuary_gardens: 5,
      spirit_vein_nexus: 5,
      astral_law_observatory: 5,
      soul_anchor_pavilion: 5,
      cellular_star_net: 5,
      law_equilibrium_dome: 5,
    };
    const r39Max = computeInnerWorldDomains({
      rank: 39,
      daoHeartScore: 100,
      tribulationActive: false,
      landmarks: maxLandmarks,
    });
    expect(r39Max.cells.awakened).toBe(TOTAL_CELLS_STANDARD);
    expect(r39Max.passives.totalQiBonusPct).toBeLessThanOrEqual(8.0);
    expect(r39Max.passives.totalStonesBonusPct).toBeLessThanOrEqual(5.0);
    expect(r39Max.passives.totalEssenceBonusPct).toBeLessThanOrEqual(30.0);
    expect(r39Max.passives.tribulationReliefPct).toBe(15);
    expect(r39Max.passives.sectContributionBonusPct).toBe(10);
    expect(r39Max.passives.daoCapBonusPct).toBe(5);

    // Upgrading sanctuary_gardens strictly increases hosted beings & passive yields
    const r14Base = computeInnerWorldPassives({
      rank: 14,
      daoHeartScore: 80,
      tribulationActive: false,
      landmarks: DEFAULT_INNER_WORLD_LANDMARKS,
    });
    const r14Upgraded = computeInnerWorldPassives({
      rank: 14,
      daoHeartScore: 80,
      tribulationActive: false,
      landmarks: { ...DEFAULT_INNER_WORLD_LANDMARKS, sanctuary_gardens: 3 },
    });
    expect(r14Upgraded.hostingMult).toBeGreaterThan(r14Base.hostingMult);
    expect(r14Upgraded.livingQiPct).toBeGreaterThan(r14Base.livingQiPct);
  });

  it('enforces a realistic 3-rank law-pressure ceiling, rare apex, and bounded cultivator ratio', () => {
    for (const rank of [1, 5, 6, 7, 10, 11, 14, 23, 33, 39]) {
      const dom = computeInnerWorldDomains({
        rank,
        daoHeartScore: 85,
        tribulationActive: false,
        landmarks: DEFAULT_INNER_WORLD_LANDMARKS,
      });
      const census = computeCultivatorCensus({
        rank,
        primaryBeings: dom.primary.beings,
        cellsBeings: dom.cells.beings,
        spiritVeinLevel: 2,
      });
      if (rank < 7) {
        expect(census).toHaveLength(0);
        continue;
      }
      expect(census.length).toBeGreaterThan(0);
      const totalCult = census.reduce((sum, r) => sum + r.totalCount, 0);
      expect(totalCult).toBeLessThanOrEqual(dom.total.beings * 0.02);
      for (const row of census) {
        expect(row.rank).toBeLessThanOrEqual(rank - 3);
        expect(row.totalCount).toBeGreaterThan(0);
        expect(Number.isFinite(row.totalCount)).toBe(true);
      }
      if (rank === 11) {
        const apex = census[0]!;
        expect(apex.rank).toBeLessThanOrEqual(8);
        expect(apex.totalCount).toBeLessThanOrEqual(20);
      }
    }
  });

  it('computes Fledgling 8-Color and Immortal 9-Potential eligibility & ceilings deterministically', () => {
    expect(getFledglingCeiling(1)).toBe(25);
    expect(getFledglingCeiling(8)).toBe(39);
    expect(getImmortalCeiling(1)).toBe(33);
    expect(getImmortalCeiling(9)).toBe(39);

    const low = evaluateFoundationEligibility(
      {
        longestBlockMinutes: 45,
        deepTwoHourBlocksCount: 0,
        daoHeart7dAvg: 55,
        totalLandmarkLevels: 0,
        surplusQiAboveRank23: 0,
        cleanTribulation7d: false,
        fledglingColorLevel: null,
      },
      DEFAULT_INNER_WORLD_CONFIG
    );
    expect(low.eligibleFledglingColor).toBe(1);
    expect(low.eligibleImmortalPotential).toBe(1);

    const peak = evaluateFoundationEligibility(
      {
        longestBlockMinutes: 240,
        deepTwoHourBlocksCount: 15,
        daoHeart7dAvg: 90,
        totalLandmarkLevels: 22,
        surplusQiAboveRank23: 6000,
        cleanTribulation7d: true,
        fledglingColorLevel: 8,
      },
      DEFAULT_INNER_WORLD_CONFIG
    );
    expect(peak.eligibleFledglingColor).toBe(8);
    expect(peak.eligibleImmortalPotential).toBe(9);
    expect(peak.metrics.longestBlockMinutes).toBe(240);
    expect(peak.fledglingPillars).toHaveLength(4);
    expect(peak.fledglingPillars.every((p) => p.met)).toBe(true);
    expect(peak.fledglingPillars.find((p) => p.id === 'fledgling_surplus')?.isCushion).toBe(true);
    expect(peak.immortalPillars).toHaveLength(5);
    expect(peak.immortalPillars.every((p) => p.met)).toBe(true);
    expect(low.fledglingPillars.reduce((s, p) => s + p.points, 0)).toBe(0);
  });

  it('enforces Halal lore wording (zero creation-from-nothing verbs) and 6-landmark catalog integrity', () => {
    expect(INNER_WORLD_LANDMARKS).toHaveLength(6);
    const forbidden = /(خلق|يخلق|مخلوق)/;
    for (const lm of INNER_WORLD_LANDMARKS) {
      expect(lm.costs).toHaveLength(5);
      expect(lm.nameAr).not.toMatch(forbidden);
      expect(lm.effectDescAr).not.toMatch(forbidden);
      expect(lm.bonusPerLevelAr).not.toMatch(forbidden);
    }
    for (const spec of FLEDGLING_SPECTRUM) {
      expect(spec.horizonDescAr).not.toMatch(forbidden);
    }
    for (const pot of IMMORTAL_POTENTIALS) {
      expect(pot.noteAr).not.toMatch(forbidden);
    }
    for (const [dh, trib] of [
      [90, false],
      [70, false],
      [40, false],
      [85, true],
    ] as const) {
      const w = computeInnerWorldWeather(dh, trib);
      expect(w.labelAr).not.toMatch(forbidden);
      expect(w.descAr).not.toMatch(forbidden);
    }
    const eq = computeThreePathEquilibrium({
      rank: 15,
      daoHeartScore: 82,
      tribulationActive: false,
      landmarks: DEFAULT_INNER_WORLD_LANDMARKS,
    });
    expect(eq.equilibriumPct).toBeGreaterThanOrEqual(40);
    expect(eq.equilibriumPct).toBeLessThanOrEqual(100);
  });
});
