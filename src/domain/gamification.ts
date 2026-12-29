import type { SessionOffer, TimedOffer } from './shop/model';
import { addDaysIso } from './dao-heart';
import { BASE_QI_PER_MIN, BASE_STONES_PER_MIN } from './defaults';
import { applyDaoHeartBonus, evaluateBracketIntegral } from './seclusion';
import type { SeclusionBracket } from './types';

export interface JourneyHeatmapDay {
  date: string;
  activeSeconds: number;
  level: 0 | 1 | 2 | 3 | 4;
  hasBreakthrough: boolean;
  wasPenalized: boolean;
}

export function buildJourneyHeatmap(params: {
  todayIso: string;
  daysCount?: number;
  blocks: ReadonlyArray<{ effective_date: string; active_seconds: number }>;
  breakthroughDates: ReadonlySet<string>;
  penalizedDates: ReadonlySet<string>;
}): JourneyHeatmapDay[] {
  const daysCount = Math.max(7, Math.min(180, params.daysCount ?? 120));
  const secondsByDate = new Map<string, number>();

  for (const b of params.blocks) {
    secondsByDate.set(b.effective_date, (secondsByDate.get(b.effective_date) ?? 0) + b.active_seconds);
  }

  const startDate = addDaysIso(params.todayIso, -(daysCount - 1));
  const days: JourneyHeatmapDay[] = [];

  for (let i = 0; i < daysCount; i += 1) {
    const date = addDaysIso(startDate, i);
    const activeSeconds = secondsByDate.get(date) ?? 0;
    const mins = activeSeconds / 60;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (mins >= 240) level = 4;
    else if (mins >= 120) level = 3;
    else if (mins >= 60) level = 2;
    else if (mins > 0) level = 1;

    days.push({
      date,
      activeSeconds,
      level,
      hasBreakthrough: params.breakthroughDates.has(date),
      wasPenalized: params.penalizedDates.has(date),
    });
  }

  return days;
}

export interface StaminaBadgeStatus {
  id: string;
  titleAr: string;
  descriptionAr: string;
  unlocked: boolean;
  category: 'stamina' | 'realm' | 'discipline';
}

export function evaluateStaminaBadges(params: {
  verifiedPbSeconds: number;
  currentRealmRank: number;
  effectiveDaoHeartScore: number;
  totalSectClaims: number;
}): StaminaBadgeStatus[] {
  const pb = params.verifiedPbSeconds;
  return [
    {
      id: 'stamina_30m',
      titleAr: 'شرارة الخلوة (30د)',
      descriptionAr: 'أكمل خلوة متواصلة لمدة 30 دقيقة موثقة.',
      unlocked: pb >= 1800,
      category: 'stamina',
    },
    {
      id: 'stamina_60m',
      titleAr: 'ثبات الساعة (1س)',
      descriptionAr: 'أكمل خلوة متواصلة لمدة ساعة كاملة.',
      unlocked: pb >= 3600,
      category: 'stamina',
    },
    {
      id: 'stamina_90m',
      titleAr: 'تجاوز الحاجز (1.5س)',
      descriptionAr: 'أكمل خلوة متواصلة لمدة ساعة ونصف.',
      unlocked: pb >= 5400,
      category: 'stamina',
    },
    {
      id: 'stamina_120m',
      titleAr: 'قلب الجبل (2س)',
      descriptionAr: 'أكمل خلوة متواصلة لمدة ساعتين.',
      unlocked: pb >= 7200,
      category: 'stamina',
    },
    {
      id: 'stamina_150m',
      titleAr: 'نَفَس الميريديان (2.5س)',
      descriptionAr: 'أكمل خلوة متواصلة لمدة ساعتين ونصف.',
      unlocked: pb >= 9000,
      category: 'stamina',
    },
    {
      id: 'stamina_180m',
      titleAr: 'إرادة الحديد (3س)',
      descriptionAr: 'أكمل خلوة متواصلة لمدة 3 ساعات كاملة.',
      unlocked: pb >= 10_800,
      category: 'stamina',
    },
    {
      id: 'stamina_210m',
      titleAr: 'تأمل القمة (3.5س)',
      descriptionAr: 'أكمل خلوة متواصلة لمدة 3 ساعات ونصف.',
      unlocked: pb >= 12_600,
      category: 'stamina',
    },
    {
      id: 'stamina_240m',
      titleAr: 'ذروة الخلوة (4س)',
      descriptionAr: 'أكمل خلوة متواصلة لمدة 4 ساعات متواصلة.',
      unlocked: pb >= 14_400,
      category: 'stamina',
    },
    {
      id: 'realm_foundation',
      titleAr: 'بناء الأساس',
      descriptionAr: 'بلوغ مستوى تأسيس الأساس (الرتبة 13).',
      unlocked: params.currentRealmRank >= 13,
      category: 'realm',
    },
    {
      id: 'dao_heart_75',
      titleAr: 'صفاء الداو (75%+)',
      descriptionAr: 'الحفاظ على قلب داو 75% أو أعلى.',
      unlocked: params.effectiveDaoHeartScore >= 75,
      category: 'discipline',
    },
    {
      id: 'sect_5_claims',
      titleAr: 'خادم الطائفة (5 مهام)',
      descriptionAr: 'أكمل واستلم 5 مهام من قاعة الطائفة.',
      unlocked: params.totalSectClaims >= 5,
      category: 'discipline',
    },
    {
      id: 'sect_20_claims',
      titleAr: 'سند الطائفة (20 مهمة)',
      descriptionAr: 'أكمل واستلم 20 مهمة من قاعة الطائفة.',
      unlocked: params.totalSectClaims >= 20,
      category: 'discipline',
    },
  ];
}

export const SECLUSION_CHECKPOINTS_MIN = [30, 60, 90, 120, 150, 180, 210, 240] as const;

export type BuffRuntimeStatus =
  | 'none'
  | 'scheduled'
  | 'ready'
  | 'waiting_15m'
  | 'active'
  | 'armed_for_next'
  | 'expired';

export interface LiveSeclusionProgress {
  elapsedSeconds: number;
  elapsedMinutes: number;
  currentQiMult: number;
  currentStoneMult: number;
  nextMilestoneMin: number | null;
  nextQiMult: number | null;
  secondsToNextMilestone: number | null;
  isUrgentPush: boolean;
  isPastFourHours: boolean;
  normalQi: number;
  sessionExtra: number;
  timedExtra: number;
  projectedSessionExtra: number;
  projectedTimedExtra: number;
  sessionStatus: BuffRuntimeStatus;
  timedStatus: BuffRuntimeStatus;
  secondsUntilMin15: number;
  estimatedQi: number;
  estimatedStones: number;
  completedCheckpoints: number;
}

export function findBracketAtMinute(
  minute: number,
  brackets: readonly SeclusionBracket[]
): SeclusionBracket | null {
  for (const b of brackets) {
    if (minute >= b.start_min && (b.end_min === null || minute < b.end_min)) {
      return b;
    }
  }
  return brackets[brackets.length - 1] ?? null;
}

export function computeLiveSeclusionProgress(params: {
  elapsedSeconds: number;
  qiBrackets: readonly SeclusionBracket[];
  stoneBrackets: readonly SeclusionBracket[];
  projectWeight: number;
  stoneWeightCap: number;
  daoHeartBonusPct: number;
  sessionOffer?: SessionOffer | null;
  timedOffer?: TimedOffer | null;
  startAtMs?: number;
  endAtMs?: number;
  qiMultiplier?: number;
  elixirQiCap?: number;
  innerWorldQiBonusPct?: number;
  innerWorldStoneBonusPct?: number;
}): LiveSeclusionProgress {
  const elapsedSeconds = Math.max(0, Math.floor(params.elapsedSeconds));
  const elapsedMinutes = elapsedSeconds / 60;
  const qiCur = findBracketAtMinute(elapsedMinutes, params.qiBrackets);
  const stCur = findBracketAtMinute(elapsedMinutes, params.stoneBrackets);

  const nextMilestoneMin = SECLUSION_CHECKPOINTS_MIN.find((cp) => elapsedSeconds < cp * 60) ?? null;
  const secondsToNextMilestone = nextMilestoneMin !== null ? nextMilestoneMin * 60 - elapsedSeconds : null;
  const nextQiBracket = nextMilestoneMin !== null ? findBracketAtMinute(nextMilestoneMin, params.qiBrackets) : null;

  const qiIntegral = evaluateBracketIntegral(elapsedMinutes, params.qiBrackets);
  const stIntegral = evaluateBracketIntegral(elapsedMinutes, params.stoneBrackets);
  const qiMult = params.qiMultiplier ?? 1;
  const iwQiPct = Math.max(0, Number(params.innerWorldQiBonusPct ?? 0) || 0);
  const iwStonePct = Math.max(0, Number(params.innerWorldStoneBonusPct ?? 0) || 0);
  const baseQi = params.projectWeight * BASE_QI_PER_MIN * qiIntegral;
  const normalQi = applyDaoHeartBonus(baseQi, params.daoHeartBonusPct + iwQiPct);
  const legacyBonus =
    qiMult > 1
      ? Math.min(Math.max(0, Math.round(params.elixirQiCap ?? 250)), Math.round(normalQi * (qiMult - 1)))
      : 0;
  const { sessionOffer: session, timedOffer: timed } = params;
  const start = params.startAtMs ?? (params.endAtMs ?? NaN) - elapsedSeconds * 1000;
  const end = params.endAtMs ?? start + elapsedSeconds * 1000;
  const nowRef = Number.isFinite(end) ? end : Date.now();
  const running = elapsedSeconds > 0 || (Number.isFinite(params.startAtMs) && Number.isFinite(params.endAtMs));
  const secondsUntilMin15 = Math.max(0, 900 - elapsedSeconds);

  let sessionStatus: BuffRuntimeStatus = 'none';
  let sessionExtra = 0;
  let projectedSessionExtra = 0;
  if (session && session.charges > 0) {
    const offerStart = Date.parse(session.starts_at);
    const offerEnd = session.ends_at === null ? null : Date.parse(session.ends_at);
    const rawProjected = Math.min(session.cap, Math.round(normalQi * (session.mult_milli - 1000) / 1000));
    if (!running) {
      if (offerEnd !== null && nowRef >= offerEnd) sessionStatus = 'expired';
      else if (nowRef < offerStart) sessionStatus = 'scheduled';
      else sessionStatus = 'ready';
    } else {
      const matchTs = session.match_by === 'start_at' ? start : end;
      if (offerEnd !== null && start >= offerEnd) {
        sessionStatus = 'expired';
      } else if (matchTs < offerStart) {
        sessionStatus = 'armed_for_next';
      } else if (elapsedSeconds < 900) {
        sessionStatus = 'waiting_15m';
        projectedSessionExtra = rawProjected;
      } else {
        sessionStatus = 'active';
        sessionExtra = rawProjected;
        projectedSessionExtra = rawProjected;
      }
    }
  } else if (session === undefined && legacyBonus > 0) {
    sessionStatus = elapsedSeconds >= 900 ? 'active' : 'waiting_15m';
    sessionExtra = elapsedSeconds >= 900 ? legacyBonus : 0;
    projectedSessionExtra = legacyBonus;
  }

  let timedStatus: BuffRuntimeStatus = 'none';
  let timedExtra = 0;
  let projectedTimedExtra = 0;
  if (timed && timed.remainingQi > 0) {
    const offerStart = Date.parse(timed.starts_at);
    const offerEnd = Date.parse(timed.ends_at);
    const rawProjected = Math.min(timed.remainingQi, Math.round(normalQi * timed.bp / 10000));
    if (!running) {
      if (nowRef >= offerEnd) timedStatus = 'expired';
      else if (nowRef < offerStart) timedStatus = 'scheduled';
      else timedStatus = 'ready';
    } else if (start >= offerEnd) {
      timedStatus = 'expired';
    } else if (start < offerStart) {
      timedStatus = 'armed_for_next';
    } else if (elapsedSeconds < 900) {
      timedStatus = 'waiting_15m';
      projectedTimedExtra = rawProjected;
    } else {
      timedStatus = 'active';
      timedExtra = rawProjected;
      projectedTimedExtra = rawProjected;
    }
  }

  const estimatedQi = normalQi + sessionExtra + timedExtra;
  const stoneWeight = Math.min(params.projectWeight, params.stoneWeightCap);
  const estimatedStones = Math.round(
    Math.round(stoneWeight * BASE_STONES_PER_MIN * stIntegral) * (100 + iwStonePct) / 100
  );

  const completedCheckpoints = SECLUSION_CHECKPOINTS_MIN.filter((cp) => elapsedSeconds >= cp * 60).length;

  return {
    elapsedSeconds,
    elapsedMinutes,
    currentQiMult: qiCur?.mult ?? 1,
    currentStoneMult: stCur?.mult ?? 1,
    nextMilestoneMin,
    nextQiMult: nextQiBracket?.mult ?? null,
    secondsToNextMilestone,
    isUrgentPush: secondsToNextMilestone !== null && secondsToNextMilestone <= 600 && secondsToNextMilestone > 0,
    isPastFourHours: elapsedSeconds >= 14_400,
    normalQi,
    sessionExtra,
    timedExtra,
    projectedSessionExtra,
    projectedTimedExtra,
    sessionStatus,
    timedStatus,
    secondsUntilMin15,
    estimatedQi,
    estimatedStones,
    completedCheckpoints,
  };
}
