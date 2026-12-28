import type { InnerWorldConfig } from './types';
export interface FoundationMetricsInput {
  longestBlockMinutes: number;
  deepTwoHourBlocksCount: number;
  daoHeart7dAvg: number;
  totalLandmarkLevels: number;
  surplusQiAboveRank23: number;
  cleanTribulation7d: boolean;
  fledglingColorLevel: number | null;
}

export interface FoundationPillarBreakdown {
  id: string;
  labelAr: string;
  currentLabelAr: string;
  targetLabelAr: string;
  points: number;
  maxPoints: number;
  met: boolean;
  isCushion?: boolean;
}

export interface FoundationEligibilityResult {
  eligibleFledglingColor: number; // 1..8
  eligibleImmortalPotential: number; // 1..9
  fledglingProgressAr: string[];
  immortalProgressAr: string[];
  metrics: FoundationMetricsInput;
  fledglingPillars: FoundationPillarBreakdown[];
  immortalPillars: FoundationPillarBreakdown[];
}

/**
 * Deterministic server-authoritative Foundation eligibility calculator.
 * Computes Fledgling Color (1..8) and Immortal Potential (1..9) strictly from real productivity metrics.
 */
export function evaluateFoundationEligibility(
  metrics: FoundationMetricsInput,
  cfg: InnerWorldConfig
): FoundationEligibilityResult {
  const f = cfg.foundation;

  // Fledgling 8-Color Spectrum (starts at 1 Red; each pillar unlocks up to +7 steps -> max 8 Blood-Red)
  let fledglingPoints = 1;
  // Pillar 1: Seclusion Depth (0..3 points)
  const depthRatio = Math.max(
    metrics.longestBlockMinutes / Math.max(60, f.fledgling_pb_minutes_for_max),
    metrics.deepTwoHourBlocksCount / Math.max(2, f.fledgling_two_hour_blocks_for_max)
  );
  const depthPts = depthRatio >= 1.0 ? 3 : depthRatio >= 0.72 ? 2 : depthRatio >= 0.45 ? 1 : 0;
  fledglingPoints += depthPts;

  // Pillar 2: Soul Clarity / Dao Heart (0..2 points)
  const dhPts =
    metrics.daoHeart7dAvg >= f.fledgling_dao_heart_avg_for_max
      ? 2
      : metrics.daoHeart7dAvg >= f.fledgling_dao_heart_avg_for_max - 12
        ? 1
        : 0;
  fledglingPoints += dhPts;

  // Pillar 3: Inner World Landmarks (0..2 points)
  const landmarkHalf = Math.ceil(f.fledgling_landmark_levels_for_max / 2);
  const lmPts =
    metrics.totalLandmarkLevels >= f.fledgling_landmark_levels_for_max
      ? 2
      : metrics.totalLandmarkLevels >= landmarkHalf
        ? 1
        : 0;
  fledglingPoints += lmPts;

  // Pillar 4: Patience Surplus bonus (+1 optional cushion up to cap 8 if holding extra Qi)
  const surplusPts = metrics.surplusQiAboveRank23 >= f.fledgling_surplus_qi_bonus ? 1 : 0;
  fledglingPoints += surplusPts;

  const eligibleFledglingColor = Math.max(1, Math.min(8, fledglingPoints));

  const fledglingPillars: FoundationPillarBreakdown[] = [
    {
      id: 'fledgling_depth',
      labelAr: 'عمق الخلوة (أطول جلسة أو جلسات ساعتين فأكثر)',
      currentLabelAr: `${metrics.longestBlockMinutes}د · ${metrics.deepTwoHourBlocksCount} جلسة`,
      targetLabelAr: `${f.fledgling_pb_minutes_for_max}د أو ${f.fledgling_two_hour_blocks_for_max} جلسات`,
      points: depthPts,
      maxPoints: 3,
      met: depthPts >= 3,
    },
    {
      id: 'fledgling_dao_heart',
      labelAr: 'صفاء قلب الداو (متوسط 7 أيام)',
      currentLabelAr: `\u2066${metrics.daoHeart7dAvg.toFixed(1)}%\u2069`,
      targetLabelAr: `\u2066${f.fledgling_dao_heart_avg_for_max}%\u2069 فأكثر (نقطة عند \u2066${Math.max(0, f.fledgling_dao_heart_avg_for_max - 12)}%\u2069)`,
      points: dhPts,
      maxPoints: 2,
      met: dhPts >= 2,
    },
    {
      id: 'fledgling_landmarks',
      labelAr: 'مجموع مستويات معالم العالم الداخلي',
      currentLabelAr: `${metrics.totalLandmarkLevels} مستوى`,
      targetLabelAr:
        landmarkHalf < f.fledgling_landmark_levels_for_max
          ? `${f.fledgling_landmark_levels_for_max} مستوى (نقطة عند ${landmarkHalf})`
          : `${f.fledgling_landmark_levels_for_max} مستوى`,
      points: lmPts,
      maxPoints: 2,
      met: lmPts >= 2,
    },
    {
      id: 'fledgling_surplus',
      labelAr: 'صبر الفائض قبل رتبة 23 (تعويض اختياري حتى سقف 8)',
      currentLabelAr: `\u2066${Math.round(metrics.surplusQiAboveRank23).toLocaleString('en-US')} Qi\u2069`,
      targetLabelAr: `على الأقل \u2066${f.fledgling_surplus_qi_bonus.toLocaleString('en-US')} Qi\u2069`,
      points: surplusPts,
      maxPoints: 1,
      met: surplusPts >= 1,
      isCushion: true,
    },
  ];

  const fledglingProgressAr: string[] = [];
  if (depthRatio < 1.0) {
    fledglingProgressAr.push(
      `عمق الخلوة: وصلت ${metrics.longestBlockMinutes}د (أو ${metrics.deepTwoHourBlocksCount} خلوة ساعتين فأكثر) — المطلوب ${f.fledgling_pb_minutes_for_max}د أو ${f.fledgling_two_hour_blocks_for_max} خلوات`
    );
  }
  if (metrics.daoHeart7dAvg < f.fledgling_dao_heart_avg_for_max) {
    fledglingProgressAr.push(
      `صفاء قلب الداو (7 أيام): ${metrics.daoHeart7dAvg.toFixed(1)}% — المطلوب ${f.fledgling_dao_heart_avg_for_max}% على الأقل`
    );
  }
  if (metrics.totalLandmarkLevels < f.fledgling_landmark_levels_for_max) {
    fledglingProgressAr.push(
      `معالم العالم الداخلي: ${metrics.totalLandmarkLevels} / ${f.fledgling_landmark_levels_for_max} مستوى`
    );
  }

  // Immortal Potential (1..9, plot.md §11)
  let pot = 1;
  // Blood-Red foundation unlocks upper potential ceiling (+2)
  const hasBloodRed = (metrics.fledglingColorLevel ?? eligibleFledglingColor) >= 8;
  const bloodRedPts = hasBloodRed ? 2 : 0;
  pot += bloodRedPts;

  // Body stamina (0..2)
  const immPb75 = Math.round(f.immortal_pb_minutes_for_max * 0.75);
  const immPbPts =
    metrics.longestBlockMinutes >= f.immortal_pb_minutes_for_max
      ? 2
      : metrics.longestBlockMinutes >= immPb75
        ? 1
        : 0;
  pot += immPbPts;

  // Soul Dao Heart (0..2)
  const immDhPts =
    metrics.daoHeart7dAvg >= f.immortal_dao_heart_avg_for_max
      ? 2
      : metrics.daoHeart7dAvg >= f.immortal_dao_heart_avg_for_max - 10
        ? 1
        : 0;
  pot += immDhPts;

  // Inner World Landmarks (0..1) + Clean 7d Tribulation streak (0..1)
  const immLmPts = metrics.totalLandmarkLevels >= f.immortal_landmark_levels_for_max ? 1 : 0;
  const immCleanPts = metrics.cleanTribulation7d ? 1 : 0;
  pot += immLmPts + immCleanPts;

  const eligibleImmortalPotential = Math.max(1, Math.min(9, pot));

  const immortalPillars: FoundationPillarBreakdown[] = [
    {
      id: 'immortal_blood_red',
      labelAr: 'إتمام طيف الناشئ «أحمر دموي (8/8)»',
      currentLabelAr: hasBloodRed
        ? 'مكتمل (8/8)'
        : `${metrics.fledglingColorLevel ?? eligibleFledglingColor}/8`,
      targetLabelAr: '8/8 أحمر دموي',
      points: bloodRedPts,
      maxPoints: 2,
      met: hasBloodRed,
    },
    {
      id: 'immortal_stamina',
      labelAr: 'تحمل الجسد (أطول خلوة متصلة)',
      currentLabelAr: `${metrics.longestBlockMinutes}د`,
      targetLabelAr: `${f.immortal_pb_minutes_for_max}د فأكثر (نقطة عند ${immPb75}د)`,
      points: immPbPts,
      maxPoints: 2,
      met: immPbPts >= 2,
    },
    {
      id: 'immortal_dao_heart',
      labelAr: 'صفاء الروح وقلب الداو (متوسط 7 أيام)',
      currentLabelAr: `\u2066${metrics.daoHeart7dAvg.toFixed(1)}%\u2069`,
      targetLabelAr: `\u2066${f.immortal_dao_heart_avg_for_max}%\u2069 فأكثر (نقطة عند \u2066${Math.max(0, f.immortal_dao_heart_avg_for_max - 10)}%\u2069)`,
      points: immDhPts,
      maxPoints: 2,
      met: immDhPts >= 2,
    },
    {
      id: 'immortal_landmarks',
      labelAr: 'اتساع معالم العالم الداخلي',
      currentLabelAr: `${metrics.totalLandmarkLevels} مستوى`,
      targetLabelAr: `${f.immortal_landmark_levels_for_max} مستوى فأكثر`,
      points: immLmPts,
      maxPoints: 1,
      met: immLmPts >= 1,
    },
    {
      id: 'immortal_clean_7d',
      labelAr: '7 أيام متتالية بلا عقوبة محنة',
      currentLabelAr: metrics.cleanTribulation7d ? 'سجل نقي ✓' : 'توجد عقوبة خلال 7 أيام',
      targetLabelAr: '0 عقوبات / 7 أيام',
      points: immCleanPts,
      maxPoints: 1,
      met: immCleanPts >= 1,
    },
  ];

  const immortalProgressAr: string[] = [];
  if (!hasBloodRed) immortalProgressAr.push('يلزم إتمام طيف الناشئ «أحمر دموي (8)» لفتح آفاق الخلود.');
  if (metrics.longestBlockMinutes < f.immortal_pb_minutes_for_max) {
    immortalProgressAr.push(`أطول خلوة: ${metrics.longestBlockMinutes}د — المطلوب ${f.immortal_pb_minutes_for_max}د على الأقل لإمكانية 9`);
  }
  if (metrics.daoHeart7dAvg < f.immortal_dao_heart_avg_for_max) {
    immortalProgressAr.push(`متوسط قلب الداو (7 أيام): ${metrics.daoHeart7dAvg.toFixed(1)}% — المطلوب ${f.immortal_dao_heart_avg_for_max}% على الأقل`);
  }
  if (metrics.totalLandmarkLevels < f.immortal_landmark_levels_for_max) {
    immortalProgressAr.push(`مجموع مستويات المعالم: ${metrics.totalLandmarkLevels} / ${f.immortal_landmark_levels_for_max}`);
  }
  if (!metrics.cleanTribulation7d) {
    immortalProgressAr.push('أتمّ 7 أيام متتالية بلا عقوبة محنة لتثبيت الإمكانية الأسطورية (9).');
  }

  return {
    eligibleFledglingColor,
    eligibleImmortalPotential,
    fledglingProgressAr,
    immortalProgressAr,
    metrics,
    fledglingPillars,
    immortalPillars,
  };
}

export function computeInnerWorldWeather(daoHeartScore: number, tribulationActive: boolean): {
  id: 'tribulation' | 'radiant' | 'calm' | 'turbulent';
  labelAr: string;
  tone: 'jade' | 'gold' | 'danger';
  descAr: string;
} {
  if (tribulationActive) {
    return {
      id: 'tribulation',
      labelAr: 'عاصفة المحنة اليومية',
      tone: 'danger',
      descAr: 'اضطراب قانوني عابر يضغط على استقرار الاستضافة؛ خلوة واحدة تهدّئ الأفق.',
    };
  }
  if (daoHeartScore >= 80) {
    return {
      id: 'radiant',
      labelAr: 'صفاء فلكي ونسيم يشمي',
      tone: 'jade',
      descAr: 'قلب الداو مستقر؛ القوانين الداخلية متناغمة والكائنات الواعية تزدهر في أبهى حال.',
    };
  }
  if (daoHeartScore >= 60) {
    return {
      id: 'calm',
      labelAr: 'سكون غائم خفيف',
      tone: 'gold',
      descAr: 'استقرار جيد مع ضباب خفيف عند أطراف العالم؛ قليل من الانضباط يرفع الصفاء.',
    };
  }
  return {
    id: 'turbulent',
    labelAr: 'رياح قلق وضغط قانوني',
    tone: 'danger',
    descAr: 'انخفاض قلب الداو يبطئ ازدهار الأحياء؛ التزم بورد المحاسبة لتهدئة الأجواء.',
  };
}
