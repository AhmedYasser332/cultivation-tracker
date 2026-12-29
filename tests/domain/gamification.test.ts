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
    normalQi: number;
    sessionExtra: number;
    timedExtra: number;
    projectedSessionExtra: number;
    projectedTimedExtra: number;
    sessionStatus: string;
    timedStatus: string;
    secondsUntilMin15: number;
    estimatedQi: number;
    estimatedStones: number;
  };
  shouldPinOfferForSession: (offer: Record<string, unknown> | null, blockStartMs: number, kind: 'session' | 'timed') => boolean;
  resolveSessionBuffOffers: (
    cfg: Record<string, unknown>,
    activeTimer: Record<string, unknown> | null,
    running: boolean
  ) => { sessionOffer: Record<string, unknown> | null; timedOffer: Record<string, unknown> | null };
  summarizeHudBuffs: (params: Record<string, unknown>) => {
    hasPill: boolean;
    hasCards: boolean;
    pillSegments: Array<Record<string, string>>;
    compactSegments: Array<Record<string, string>>;
    tooltip: string;
    tone: string;
    qiTooltip: string;
    cards: Array<{ title: string; badge: string; detail: string; tone: string }>;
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

  it('maintains exact domain <-> extension parity on sessionOffer/timedOffer buff states, pinning, and HUD summaries', () => {
    const baseStart = Date.parse('2026-12-29T05:00:00Z');
    const sessionOffer = {
      itemId: 'meridian_elixir_v2',
      title: 'إكسير صفاء المسارات',
      mult_milli: 1300,
      cap: 180,
      charges: 1,
      originalCharges: 1,
      window: 'any' as const,
      starts_at: '2026-12-29T04:00:00Z',
      ends_at: null,
      match_by: 'start_at' as const,
    };
    const timedOffer = {
      itemId: 'deep_focus',
      title: 'كبسولة التركيز العميق',
      bp: 2000,
      cap: 200,
      remainingQi: 150,
      starts_at: '2026-12-29T04:30:00Z',
      ends_at: '2026-12-29T07:30:00Z',
    };

    // 1. Running < 15m -> waiting_15m (extra = 0, projected > 0)
    const dWait = computeLiveSeclusionProgress({
      elapsedSeconds: 600,
      qiBrackets: DEFAULT_SETTINGS_CONFIG.toggl.qi_brackets,
      stoneBrackets: DEFAULT_SETTINGS_CONFIG.toggl.stone_brackets,
      projectWeight: 1.5,
      stoneWeightCap: 1.25,
      daoHeartBonusPct: 10,
      sessionOffer,
      timedOffer,
      startAtMs: baseStart,
      endAtMs: baseStart + 600_000,
    });
    const eWait = extMath.computeHudProgress({
      elapsedSeconds: 600,
      qiBrackets: extMath.DEFAULT_QI_BRACKETS,
      stoneBrackets: extMath.DEFAULT_STONE_BRACKETS,
      projectWeight: 1.5,
      stoneWeightCap: 1.25,
      daoHeartBonusPct: 10,
      sessionOffer,
      timedOffer,
      startAtMs: baseStart,
      endAtMs: baseStart + 600_000,
    });
    expect(eWait.sessionStatus).toBe('waiting_15m');
    expect(eWait.timedStatus).toBe('waiting_15m');
    expect(eWait.sessionExtra).toBe(0);
    expect(eWait.timedExtra).toBe(0);
    expect(eWait.secondsUntilMin15).toBe(300);
    expect(eWait.normalQi).toBe(dWait.normalQi);
    expect(eWait.estimatedQi).toBe(dWait.estimatedQi);
    expect(dWait.sessionStatus).toBe('waiting_15m');

    // 2. Running >= 15m (3600s) -> active, exact parity on normalQi + sessionExtra + timedExtra
    const dActive = computeLiveSeclusionProgress({
      elapsedSeconds: 3600,
      qiBrackets: DEFAULT_SETTINGS_CONFIG.toggl.qi_brackets,
      stoneBrackets: DEFAULT_SETTINGS_CONFIG.toggl.stone_brackets,
      projectWeight: 1.5,
      stoneWeightCap: 1.25,
      daoHeartBonusPct: 10,
      sessionOffer,
      timedOffer,
      startAtMs: baseStart,
      endAtMs: baseStart + 3_600_000,
    });
    const eActive = extMath.computeHudProgress({
      elapsedSeconds: 3600,
      qiBrackets: extMath.DEFAULT_QI_BRACKETS,
      stoneBrackets: extMath.DEFAULT_STONE_BRACKETS,
      projectWeight: 1.5,
      stoneWeightCap: 1.25,
      daoHeartBonusPct: 10,
      sessionOffer,
      timedOffer,
      startAtMs: baseStart,
      endAtMs: baseStart + 3_600_000,
    });
    expect(eActive.sessionStatus).toBe('active');
    expect(eActive.timedStatus).toBe('active');
    expect(eActive.normalQi).toBe(dActive.normalQi);
    expect(eActive.sessionExtra).toBe(dActive.sessionExtra);
    expect(eActive.timedExtra).toBe(dActive.timedExtra);
    expect(eActive.estimatedQi).toBe(dActive.estimatedQi);
    expect(eActive.sessionExtra).toBeGreaterThan(0);
    expect(eActive.timedExtra).toBeGreaterThan(0);

    const activeSummary = extMath.summarizeHudBuffs({
      cfg: { session_offer: sessionOffer, timed_offer: timedOffer },
      prog: eActive,
      running: true,
      nowMs: baseStart + 3_600_000,
      sessionOffer,
      timedOffer,
    });
    expect(activeSummary.hasPill).toBe(true);
    expect(activeSummary.tone).toBe('active');
    expect(activeSummary.cards).toHaveLength(2);
    expect(activeSummary.qiTooltip).toContain(String(eActive.normalQi));

    // 3. Armed mid-session (starts_at > session start) -> armed_for_next
    const lateOffer = { ...sessionOffer, starts_at: '2026-12-29T05:10:00Z' };
    const eLate = extMath.computeHudProgress({
      elapsedSeconds: 1800,
      sessionOffer: lateOffer,
      startAtMs: baseStart,
      endAtMs: baseStart + 1_800_000,
    });
    expect(eLate.sessionStatus).toBe('armed_for_next');
    expect(eLate.sessionExtra).toBe(0);
    expect(extMath.shouldPinOfferForSession(lateOffer, baseStart, 'session')).toBe(false);
    // Legacy match_by = 'end_at' CAN pin even when starts_at > baseStart
    expect(
      extMath.shouldPinOfferForSession({ ...lateOffer, match_by: 'end_at' }, baseStart, 'session')
    ).toBe(true);

    // 4. Idle dawn offer before 04:00 -> scheduled; after 08:00 -> expired
    const dawnOffer = {
      ...sessionOffer,
      title: 'إكسير يقظة الفجر',
      window: 'dawn' as const,
      starts_at: '2026-12-29T04:00:00Z',
      ends_at: '2026-12-29T08:00:00Z',
    };
    const eScheduled = extMath.computeHudProgress({
      elapsedSeconds: 0,
      sessionOffer: dawnOffer,
      endAtMs: Date.parse('2026-12-29T03:15:00Z'),
    });
    expect(eScheduled.sessionStatus).toBe('scheduled');
    const eExpired = extMath.computeHudProgress({
      elapsedSeconds: 0,
      sessionOffer: dawnOffer,
      endAtMs: Date.parse('2026-12-29T08:05:00Z'),
    });
    expect(eExpired.sessionStatus).toBe('expired');
    const expiredSummary = extMath.summarizeHudBuffs({
      cfg: { session_offer: dawnOffer },
      prog: eExpired,
      running: false,
      nowMs: Date.parse('2026-12-29T08:05:00Z'),
      sessionOffer: dawnOffer,
    });
    expect(expiredSummary.hasPill).toBe(false);

    // 5. Session started at 07:50 retains pinned 08:00 dawn offer past 08:00
    const start0750 = Date.parse('2026-12-29T07:50:00Z');
    expect(extMath.shouldPinOfferForSession(dawnOffer, start0750, 'session')).toBe(true);
    const resolved = extMath.resolveSessionBuffOffers(
      { session_offer: null, timed_offer: null },
      { pinnedSessionOffer: dawnOffer, pinnedTimedOffer: null },
      true
    );
    expect(resolved.sessionOffer).toEqual(dawnOffer);
  });
});
