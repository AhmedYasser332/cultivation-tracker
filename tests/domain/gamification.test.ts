import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS_CONFIG } from '@/domain/defaults';
import {
  buildJourneyHeatmap,
  computeLiveSeclusionProgress,
  evaluateStaminaBadges,
} from '@/domain/gamification';
import { evaluateBracketIntegral } from '@/domain/seclusion';

const require = createRequire(import.meta.url);
const extMath = require('../../extensions/toggl-seclusion-hud/shared/seclusion-math.js') as {
  DEFAULT_QI_BRACKETS: typeof DEFAULT_SETTINGS_CONFIG.toggl.qi_brackets;
  DEFAULT_STONE_BRACKETS: typeof DEFAULT_SETTINGS_CONFIG.toggl.stone_brackets;
  evaluateBracketIntegral: typeof evaluateBracketIntegral;
  computeHudProgress: (params: Record<string, unknown>) => {
    currentQiMult: number;
    currentStoneMult: number;
    nextMilestoneMin: number | null;
    secondsToNextMilestone: number | null;
    isUrgentPush: boolean;
    estimatedQi: number;
    estimatedStones: number;
  };
  computeStitchedCarryover: (
    lastStopped: { stoppedAtMs: number; totalSeconds: number; projectName: string } | null,
    newProjectName: string,
    nowMs: number,
    graceMinutes: number,
    contextRule: string
  ) => number;
};

describe('Wave 1 Gamification & MV3 Extension Math Parity', () => {
  it('conserves exact 4h Qi (516.0) and Stone (321.0) integrals on 9 half-hour brackets', () => {
    const qi4h = evaluateBracketIntegral(240, DEFAULT_SETTINGS_CONFIG.toggl.qi_brackets);
    const st4h = evaluateBracketIntegral(240, DEFAULT_SETTINGS_CONFIG.toggl.stone_brackets);
    expect(qi4h).toBeCloseTo(516.0, 6);
    expect(st4h).toBeCloseTo(321.0, 6);
  });

  it('matches extension shared/seclusion-math.js exactly with domain math across all durations', () => {
    const sampleSeconds = [600, 1800, 3100, 3600, 5400, 7200, 10800, 14400, 16200];
    for (const sec of sampleSeconds) {
      const domainProg = computeLiveSeclusionProgress({
        elapsedSeconds: sec,
        qiBrackets: DEFAULT_SETTINGS_CONFIG.toggl.qi_brackets,
        stoneBrackets: DEFAULT_SETTINGS_CONFIG.toggl.stone_brackets,
        projectWeight: 1.5,
        stoneWeightCap: 1.25,
        daoHeartBonusPct: 10,
        qiMultiplier: 1.25,
      });
      const extProg = extMath.computeHudProgress({
        elapsedSeconds: sec,
        qiBrackets: extMath.DEFAULT_QI_BRACKETS,
        stoneBrackets: extMath.DEFAULT_STONE_BRACKETS,
        projectWeight: 1.5,
        stoneWeightCap: 1.25,
        daoHeartBonusPct: 10,
        qiMultiplier: 1.25,
      });

      expect(extProg.currentQiMult).toBe(domainProg.currentQiMult);
      expect(extProg.currentStoneMult).toBe(domainProg.currentStoneMult);
      expect(extProg.nextMilestoneMin).toBe(domainProg.nextMilestoneMin);
      expect(extProg.secondsToNextMilestone).toBe(domainProg.secondsToNextMilestone);
      expect(extProg.isUrgentPush).toBe(domainProg.isUrgentPush);
      expect(extProg.estimatedQi).toBe(domainProg.estimatedQi);
      expect(extProg.estimatedStones).toBe(domainProg.estimatedStones);
    }

    // Stitching carryover honors Extended Sandglass (15m) vs standard grace (7m)
    const stopped = { stoppedAtMs: 1_000_000, totalSeconds: 3000, projectName: 'College' };
    expect(extMath.computeStitchedCarryover(stopped, 'College', 1_000_000 + 10 * 60_000, 7, 'same_project')).toBe(0);
    expect(extMath.computeStitchedCarryover(stopped, 'College', 1_000_000 + 10 * 60_000, 15, 'same_project')).toBe(3000);
  });

  it('builds 120-day heatmap and evaluates all 12 stamina badges', () => {
    const days = buildJourneyHeatmap({
      todayIso: '2026-12-22',
      daysCount: 120,
      blocks: [
        { effective_date: '2026-12-22', active_seconds: 15000 },
        { effective_date: '2026-12-21', active_seconds: 4000 },
      ],
      breakthroughDates: new Set(['2026-12-22']),
      penalizedDates: new Set(['2026-12-20']),
    });
    expect(days).toHaveLength(120);
    expect(days[days.length - 1]!.level).toBe(4);
    expect(days[days.length - 1]!.hasBreakthrough).toBe(true);
    expect(days[days.length - 3]!.wasPenalized).toBe(true);

    const badges = evaluateStaminaBadges({
      verifiedPbSeconds: 9000, // 2.5h => unlocks 30m, 1h, 1.5h, 2h, 2.5h (5 stamina badges)
      currentRealmRank: 13,
      effectiveDaoHeartScore: 76,
      totalSectClaims: 5,
    });
    expect(badges).toHaveLength(12);
    expect(badges.filter((b) => b.unlocked)).toHaveLength(8);
  });
});
