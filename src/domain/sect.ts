import { DEFAULT_SECT_CONFIG } from './defaults';
import type { SectConfig } from './types';

export interface SectRankDefinition {
  rank: number;
  name_ar: string;
  name_en: string;
  min_contribution: number;
}

export const SECT_RANKS: readonly SectRankDefinition[] = [
  { rank: 1, name_ar: 'تلميذ خارجي', name_en: 'Outer Disciple', min_contribution: 0 },
  { rank: 2, name_ar: 'تلميذ داخلي', name_en: 'Inner Disciple', min_contribution: 250 },
  { rank: 3, name_ar: 'تلميذ أساسي', name_en: 'Core Disciple', min_contribution: 750 },
  { rank: 4, name_ar: 'حارس الجناح', name_en: 'Pavilion Guardian', min_contribution: 2400 },
  { rank: 5, name_ar: 'شيخ الطائفة', name_en: 'Sect Elder', min_contribution: 5500 },
  { rank: 6, name_ar: 'الشيخ الأعظم', name_en: 'Grand Elder', min_contribution: 10000 },
] as const;

export interface SectRankProgress {
  current: SectRankDefinition;
  next: SectRankDefinition | null;
  contribution: number;
  progressPct: number;
  contributionToNext: number;
}

export function resolveSectRank(sectContribution: number): SectRankProgress {
  const safe = Math.max(0, Math.floor(Number.isFinite(sectContribution) ? sectContribution : 0));
  let current = SECT_RANKS[0]!;
  let next: SectRankDefinition | null = SECT_RANKS[1] ?? null;

  for (let i = 0; i < SECT_RANKS.length; i += 1) {
    if (safe >= SECT_RANKS[i]!.min_contribution) {
      current = SECT_RANKS[i]!;
      next = SECT_RANKS[i + 1] ?? null;
    }
  }

  if (!next) {
    return {
      current,
      next: null,
      contribution: safe,
      progressPct: 100,
      contributionToNext: 0,
    };
  }

  const span = Math.max(1, next.min_contribution - current.min_contribution);
  const gained = Math.max(0, safe - current.min_contribution);
  const progressPct = Math.min(100, Math.round((gained / span) * 1000) / 10);

  return {
    current,
    next,
    contribution: safe,
    progressPct,
    contributionToNext: Math.max(0, next.min_contribution - safe),
  };
}

/**
 * Returns ISO-8601 week key (`YYYY-Www`) and Monday start ISO date (`YYYY-MM-DD`) for a YYYY-MM-DD date.
 */
export function getIsoWeekBounds(isoDate: string): { weekKey: string; weekStartIso: string; weekEndIso: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new Error(`Invalid ISO date: ${isoDate}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const dayNum = d.getUTCDay() || 7; // Mon=1 .. Sun=7

  const monday = new Date(d);
  monday.setUTCDate(d.getUTCDate() - (dayNum - 1));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  // Thursday in current week decides ISO week-year
  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const weekYear = thursday.getUTCFullYear();
  const jan1 = new Date(Date.UTC(weekYear, 0, 1));
  const weekNo = Math.ceil(((thursday.getTime() - jan1.getTime()) / 86_400_000 + 1) / 7);

  const fmt = (dt: Date) =>
    `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;

  return {
    weekKey: `${weekYear}-W${String(weekNo).padStart(2, '0')}`,
    weekStartIso: fmt(monday),
    weekEndIso: fmt(sunday),
  };
}

export interface SectMissionEvaluation {
  id: string;
  claimKey: string;
  periodType: 'daily' | 'weekly';
  periodKey: string;
  titleAr: string;
  descriptionAr: string;
  currentValue: number;
  targetValue: number;
  unitAr: string;
  completed: boolean;
  claimed: boolean;
  isBonusScroll?: boolean;
  rewards: {
    qi: number;
    stones: number;
    essence: number;
    contribution: number;
  };
}

export interface SectBlockLite {
  effective_date: string;
  active_seconds: number;
  constituent_entry_ids: number[];
}

export function evaluateSectMissions(params: {
  todayIso: string;
  sectConfig: SectConfig | undefined;
  blocks: readonly SectBlockLite[];
  todayHeavyProjectSeconds: number;
  hasPriorityProjectsConfigured: boolean;
  effectiveDaoHeartScore: number;
  verifiedPbSeconds: number;
  claimedKeys: ReadonlySet<string>;
  bountyScrollActiveToday: boolean;
  weeklyAcceleratorMinutes?: number;
}): SectMissionEvaluation[] {
  const cfg = params.sectConfig ?? DEFAULT_SECT_CONFIG;
  const { weekKey, weekStartIso, weekEndIso } = getIsoWeekBounds(params.todayIso);

  const todayBlocks = params.blocks.filter((b) => b.effective_date === params.todayIso);
  const weekBlocks = params.blocks.filter(
    (b) => b.effective_date >= weekStartIso && b.effective_date <= weekEndIso
  );

  const todayMaxBlockSec = todayBlocks.reduce((m, b) => Math.max(m, b.active_seconds), 0);
  const todayTotalSec = todayBlocks.reduce((sum, b) => sum + b.active_seconds, 0);
  const weekTotalSec = weekBlocks.reduce((sum, b) => sum + b.active_seconds, 0);

  const dailyDeepTargetMin = params.verifiedPbSeconds >= 5400 ? 90 : 60;
  const weeklyDeepTargetMin = params.verifiedPbSeconds >= 7200 ? 90 : 60;
  const weeklyDeepCount = weekBlocks.filter((b) => b.active_seconds >= weeklyDeepTargetMin * 60).length;

  const heavyFocusMin = Math.floor(
    (params.hasPriorityProjectsConfigured ? params.todayHeavyProjectSeconds : todayTotalSec) / 60
  );
  const todayTotalMin = Math.floor(todayTotalSec / 60);
  const todayMaxMin = Math.floor(todayMaxBlockSec / 60);
  const weeklySeconds = 36_000 - Math.max(0, Math.min(60, params.weeklyAcceleratorMinutes ?? 0)) * 60;
  const weeklyHours = weeklySeconds / 3600;
  const weekTotalHours = Math.round((weekTotalSec / 3600) * 10) / 10;

  const dailyRewards = {
    qi: cfg.daily_qi_bonus,
    stones: cfg.daily_stones_reward,
    essence: cfg.daily_essence_reward,
    contribution: cfg.daily_contribution_reward,
  };

  const weeklyRewards = {
    qi: cfg.weekly_qi_bonus,
    stones: cfg.weekly_stones_reward,
    essence: cfg.weekly_essence_reward,
    contribution: cfg.weekly_contribution_reward,
  };

  const mkDailyKey = (id: string) => `daily:${params.todayIso}:${id}`;
  const mkWeeklyKey = (id: string) => `weekly:${weekKey}:${id}`;

  const missions: SectMissionEvaluation[] = [
    {
      id: 'daily_deep_block',
      claimKey: mkDailyKey('daily_deep_block'),
      periodType: 'daily',
      periodKey: params.todayIso,
      titleAr: `خلوة متواصلة ${dailyDeepTargetMin} دقيقة`,
      descriptionAr: `أتمّ جلسة تركيز واحدة متواصلة لا تقل عن ${dailyDeepTargetMin} دقيقة اليوم.`,
      currentValue: Math.min(todayMaxMin, dailyDeepTargetMin),
      targetValue: dailyDeepTargetMin,
      unitAr: 'د',
      completed: todayMaxBlockSec >= dailyDeepTargetMin * 60,
      claimed: params.claimedKeys.has(mkDailyKey('daily_deep_block')),
      rewards: dailyRewards,
    },
    {
      id: 'daily_heavy_project',
      claimKey: mkDailyKey('daily_heavy_project'),
      periodType: 'daily',
      periodKey: params.todayIso,
      titleAr: params.hasPriorityProjectsConfigured
        ? 'تكليف المشاريع ذات الأولوية (45د)'
        : 'مواظبة التركيز اليومي (45د)',
      descriptionAr: params.hasPriorityProjectsConfigured
        ? `سجّل 45 دقيقة على الأقل اليوم في مشاريعك ذات الوزن العالي (وزن ${(cfg.heavy_project_min_weight ?? 2.0).toFixed(1)} فأكثر).`
        : 'سجّل 45 دقيقة تركيز موثق اليوم في أي مشروع.',
      currentValue: Math.min(heavyFocusMin, 45),
      targetValue: 45,
      unitAr: 'د',
      completed: heavyFocusMin >= 45,
      claimed: params.claimedKeys.has(mkDailyKey('daily_heavy_project')),
      rewards: dailyRewards,
    },
    {
      id: 'daily_dao_harmony',
      claimKey: mkDailyKey('daily_dao_harmony'),
      periodType: 'daily',
      periodKey: params.todayIso,
      titleAr: 'صفاء قلب الداو والخلوة',
      descriptionAr: 'حافظ على قلب داو 70% فأكثر وأكمل 30 دقيقة تركيز على الأقل اليوم.',
      currentValue: params.effectiveDaoHeartScore >= 70 ? Math.min(todayTotalMin, 30) : 0,
      targetValue: 30,
      unitAr: 'د',
      completed: params.effectiveDaoHeartScore >= 70 && todayTotalSec >= 1800,
      claimed: params.claimedKeys.has(mkDailyKey('daily_dao_harmony')),
      rewards: dailyRewards,
    },
  ];

  if (params.bountyScrollActiveToday) {
    missions.push({
      id: 'daily_bounty_sprint',
      claimKey: mkDailyKey('daily_bounty_sprint'),
      periodType: 'daily',
      periodKey: params.todayIso,
      titleAr: 'مهمة اللفيفة الإضافية (45د)',
      descriptionAr: 'مهمة إضافية فُتحت بلفيفة الطائفة: أتمّ 45 دقيقة تركيز موثق اليوم.',
      currentValue: Math.min(todayTotalMin, 45),
      targetValue: 45,
      unitAr: 'د',
      completed: todayTotalSec >= 2700,
      claimed: params.claimedKeys.has(mkDailyKey('daily_bounty_sprint')),
      isBonusScroll: true,
      rewards: {
        qi: 30,
        stones: 0,
        essence: 40,
        contribution: 35,
      },
    });
  }

  missions.push(
    {
      id: 'weekly_triple_deep',
      claimKey: mkWeeklyKey('weekly_triple_deep'),
      periodType: 'weekly',
      periodKey: weekKey,
      titleAr: `3 خلوات عميقة (${weeklyDeepTargetMin}د+) هذا الأسبوع`,
      descriptionAr: `أكمل 3 خلوات متواصلة مدة كل منها ${weeklyDeepTargetMin} دقيقة أو أكثر خلال الأسبوع الحالي.`,
      currentValue: Math.min(weeklyDeepCount, 3),
      targetValue: 3,
      unitAr: 'خلوات',
      completed: weeklyDeepCount >= 3,
      claimed: params.claimedKeys.has(mkWeeklyKey('weekly_triple_deep')),
      rewards: weeklyRewards,
    },
    {
      id: 'weekly_hours_pillar',
      claimKey: mkWeeklyKey('weekly_hours_pillar'),
      periodType: 'weekly',
      periodKey: weekKey,
      titleAr: `ركيزة الـ ${Number(weeklyHours.toFixed(2))} ساعات الأسبوعية`,
      descriptionAr: `اجمع ${Number(weeklyHours.toFixed(2))} ساعات تركيز موثق خلال الأسبوع الحالي (من الإثنين إلى الأحد).`,
      currentValue: Math.min(weekTotalHours, weeklyHours),
      targetValue: weeklyHours,
      unitAr: 'س',
      completed: weekTotalSec >= weeklySeconds,
      claimed: params.claimedKeys.has(mkWeeklyKey('weekly_hours_pillar')),
      rewards: weeklyRewards,
    }
  );

  return missions;
}
