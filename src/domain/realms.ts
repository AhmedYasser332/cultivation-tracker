import { CANONICAL_REALMS } from './realms-data';
import type { RealmDefinition } from './types';

export interface FledglingSpectrumColor {
  id: 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'indigo' | 'violet' | 'blood-red';
  name_en: string;
  name_ar: string;
  hex: string;
}

export const FLEDGLING_SPECTRUM: readonly FledglingSpectrumColor[] = [
  { id: 'red', name_en: 'Red', name_ar: 'أحمر', hex: '#D94336' },
  { id: 'orange', name_en: 'Orange', name_ar: 'برتقالي', hex: '#E67E22' },
  { id: 'yellow', name_en: 'Yellow', name_ar: 'أصفر', hex: '#E1B12C' },
  { id: 'green', name_en: 'Green', name_ar: 'أخضر', hex: '#27AE60' },
  { id: 'blue', name_en: 'Blue', name_ar: 'أزرق', hex: '#2980B9' },
  { id: 'indigo', name_en: 'Indigo', name_ar: 'نيلي', hex: '#4B4DB8' },
  { id: 'violet', name_en: 'Violet', name_ar: 'بنفسجي', hex: '#8E44AD' },
  { id: 'blood-red', name_en: 'Blood-Red', name_ar: 'أحمر دموي', hex: '#8B0000' },
] as const;

export interface ScaledRealm extends RealmDefinition {
  scaled_qi_threshold: number;
}

export interface RealmProgressSnapshot {
  currentRealm: ScaledRealm;
  nextRealm: ScaledRealm | null;
  isApex: boolean;
  currentThreshold: number;
  nextThreshold: number | null;
  stepDelta: number | null;
  currentInRealm: number;
  qiDeficit: number;
  qiRemainingToNext: number;
  progressPct: number;
  canBreakthrough: boolean;
  readyBreakthroughCount: number;
  targetRankIfClaimAll: number;
  fledglingSpectrum: {
    litCount: number;
    activeIndex: number;
    activeColor: FledglingSpectrumColor;
  } | null;
}

const FORBIDDEN_LORE_PATTERNS: readonly RegExp[] = [
  /\bgodhood\b/i,
  /\bdeity\b/i,
  /\bomnipotent\b/i,
  /\bdemi-?god\b/i,
  /\bgod\b/i,
  /\bgoddess\b/i,
  /\bwine\b/i,
  /\balcohol\b/i,
  /\bcasino\b/i,
  /\bgambl(?:e|ing)\b/i,
  /إلهي|ألوهية|خمر|قمار|رهان|مقامرة/u,
];

export function scaleQiThreshold(baseThreshold: number, pacingScale: number): number {
  return Math.max(0, Math.round(baseThreshold * pacingScale));
}

export function getScaledRealms(
  realms: readonly RealmDefinition[] = CANONICAL_REALMS,
  pacingScale = 1.0
): ScaledRealm[] {
  return realms
    .slice()
    .sort((a, b) => a.rank - b.rank)
    .map((r) => ({
      ...r,
      scaled_qi_threshold: scaleQiThreshold(r.base_qi_threshold, pacingScale),
    }));
}

export function computeRealmProgress(
  cumulativeQi: number,
  currentRank: number,
  realms: readonly RealmDefinition[] = CANONICAL_REALMS,
  pacingScale = 1.0
): RealmProgressSnapshot {
  const scaled = getScaledRealms(realms, pacingScale);
  const clampedRank = Math.max(1, Math.min(scaled.length, Math.trunc(currentRank)));
  const currentIndex = clampedRank - 1;
  const currentRealm = scaled[currentIndex]!;
  const nextRealm = scaled[currentIndex + 1] ?? null;
  const isApex = nextRealm === null;

  const currentThreshold = currentRealm.scaled_qi_threshold;
  const qiDeficit = Math.max(0, currentThreshold - cumulativeQi);

  if (isApex) {
    return {
      currentRealm,
      nextRealm: null,
      isApex: true,
      currentThreshold,
      nextThreshold: null,
      stepDelta: null,
      currentInRealm: Math.max(0, cumulativeQi - currentThreshold),
      qiDeficit,
      qiRemainingToNext: 0,
      progressPct: qiDeficit > 0 ? 0 : 100,
      canBreakthrough: false,
      readyBreakthroughCount: 0,
      targetRankIfClaimAll: currentRealm.rank,
      fledglingSpectrum: null,
    };
  }

  const nextThreshold = nextRealm.scaled_qi_threshold;
  const stepDelta = Math.max(1, nextThreshold - currentThreshold);
  const currentInRealm = Math.max(0, cumulativeQi - currentThreshold);
  const qiRemainingToNext = Math.max(0, nextThreshold - cumulativeQi);

  const rawPct = qiDeficit > 0 ? 0 : (currentInRealm / stepDelta) * 100;
  const progressPct = Math.max(0, Math.min(100, Math.round(rawPct * 10) / 10));

  let targetRank = currentRealm.rank;
  for (let i = currentIndex + 1; i < scaled.length; i += 1) {
    const candidate = scaled[i]!;
    if (cumulativeQi >= candidate.scaled_qi_threshold) {
      targetRank = candidate.rank;
    } else {
      break;
    }
  }

  const readyBreakthroughCount = targetRank - currentRealm.rank;

  let fledglingSpectrum: RealmProgressSnapshot['fledglingSpectrum'] = null;
  if (currentRealm.rank === 23) {
    const ratio = qiDeficit > 0 ? 0 : Math.max(0, Math.min(1, currentInRealm / stepDelta));
    const litCount = ratio === 0 ? 0 : ratio >= 1 ? 8 : Math.min(8, Math.floor(ratio * 8) + 1);
    const activeIndex = Math.min(7, Math.floor(ratio * 8));
    fledglingSpectrum = {
      litCount,
      activeIndex,
      activeColor: FLEDGLING_SPECTRUM[activeIndex]!,
    };
  }

  return {
    currentRealm,
    nextRealm,
    isApex: false,
    currentThreshold,
    nextThreshold,
    stepDelta,
    currentInRealm,
    qiDeficit,
    qiRemainingToNext,
    progressPct,
    canBreakthrough: readyBreakthroughCount > 0,
    readyBreakthroughCount,
    targetRankIfClaimAll: targetRank,
    fledglingSpectrum,
  };
}

export function isHalalLoreText(text: string): boolean {
  return !FORBIDDEN_LORE_PATTERNS.some((pattern) => pattern.test(text));
}

export function validateRealmsList(realms: readonly RealmDefinition[]): { ok: true } | { ok: false; error: string } {
  if (realms.length !== 39) {
    return { ok: false, error: 'يجب أن يحتوي المسار على 39 مرتبة بالضبط.' };
  }

  const sorted = realms.slice().sort((a, b) => a.rank - b.rank);
  let prevThreshold = -1;

  for (let i = 0; i < sorted.length; i += 1) {
    const r = sorted[i]!;
    if (r.rank !== i + 1) {
      return { ok: false, error: `ترتيب المراتب غير متسلسل عند المرتبة ${i + 1}.` };
    }
    if (!Number.isInteger(r.base_qi_threshold) || r.base_qi_threshold < 0) {
      return { ok: false, error: `عتبة الطاقة غير صالحة في المرتبة ${r.rank}.` };
    }
    if (r.base_qi_threshold <= prevThreshold) {
      return { ok: false, error: `عتبة الطاقة يجب أن تكون تصاعدية تمامًا عند المرتبة ${r.rank}.` };
    }
    if (
      !isHalalLoreText(r.name_en) ||
      !isHalalLoreText(r.name_ar) ||
      !isHalalLoreText(r.lore_summary) ||
      !isHalalLoreText(r.breakthrough_sign)
    ) {
      return { ok: false, error: `نص المرتبة ${r.rank} يحتوي على مصطلح غير متوافق مع الضوابط الشرعية.` };
    }
    prevThreshold = r.base_qi_threshold;
  }

  return { ok: true };
}
