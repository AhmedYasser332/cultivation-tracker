import type { BundleOffer, SettingsConfig } from '../types';

const AR_DIACRITICS_RE = /[\u064B-\u065F\u0670\u0640]/g;

/**
 * Arabic orthographic normalization (Mohasba ADR-003 pattern):
 * Unifies أ/إ/آ -> ا, ة -> ه, ى -> ي, strips tashkeel/tatweel, lowercases Latin.
 */
export function normalizeArabicSearch(input: string): string {
  return input
    .normalize('NFKC')
    .replace(AR_DIACRITICS_RE, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function matchesArabicQuery(haystack: string, query: string): boolean {
  const q = normalizeArabicSearch(query);
  if (!q) return true;
  return normalizeArabicSearch(haystack).includes(q);
}

const numberFormatter = new Intl.NumberFormat('ar-EG-u-nu-latn');

export function formatNumber(value: number): string {
  return Number.isFinite(value) ? numberFormatter.format(value) : '0';
}

export function formatSignedDelta(value: number, suffix = ''): string {
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  const abs = formatNumber(Math.abs(value));
  return suffix ? `${sign}${abs} ${suffix}` : `${sign}${abs}`;
}

export function formatDurationAr(totalSeconds: number): string {
  const mins = Math.max(0, Math.round(totalSeconds / 60));
  if (mins < 60) return `${mins} د`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem === 0 ? `${hrs} س` : `${hrs} س ${rem} د`;
}

export function formatHmsDuration(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.round(totalSeconds)) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return [hrs, mins, secs].map((n) => String(n).padStart(2, '0')).join(':');
}

export function formatRelativeSinceAr(isoTimestamp: string | null, nowMs = Date.now()): string {
  if (!isoTimestamp) return 'لم تتم المزامنة بعد';
  const ts = Date.parse(isoTimestamp);
  if (!Number.isFinite(ts)) return 'لم تتم المزامنة بعد';

  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 45) return 'آخر مزامنة منذ لحظات';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `آخر مزامنة منذ ${diffMin} دقيقة`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `آخر مزامنة منذ ${diffHr} ساعة`;
  const diffDay = Math.floor(diffHr / 24);
  return `آخر مزامنة منذ ${diffDay} يوم`;
}

export function formatHijriDateAr(date: Date, ianaTimezone: string): string {
  try {
    return new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
      timeZone: ianaTimezone,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return '';
  }
}

export function formatGregorianDateAr(date: Date, ianaTimezone: string): string {
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: ianaTimezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export interface DebtGateStatus {
  debtEnabled: boolean;
  debtCost: number;
  debtSurchargePct: number;
  debtMaxTotal: number;
  debtDailyLimit: number;
  debtWarmupMinutes: number;
  dailyBorrowed: number;
  remainingDailyBorrow: number;
  remainingTotalDebtCapacity: number;
  canBorrowNextChapter: boolean;
  isInDebt: boolean;
}

export function computeDebtGateStatus(
  gate: SettingsConfig['novel_gate'],
  stoneBalance: number,
  dailyBorrowed: number
): DebtGateStatus {
  const debtEnabled = gate.debt_enabled ?? true;
  const debtMaxTotal = Math.max(0, Number(gate.debt_max_total ?? 240));
  const debtDailyLimit = Math.max(0, Number(gate.debt_daily_limit ?? 80));
  const debtSurchargePct = Math.max(0, Math.min(100, Number(gate.debt_surcharge_pct ?? 20)));
  const debtWarmupMinutes = Math.max(5, Number(gate.debt_warmup_minutes ?? 30));
  const debtCost = Math.ceil(gate.single_chapter_cost * (1 + debtSurchargePct / 100));
  const safeDailyBorrowed = Math.max(0, Math.floor(dailyBorrowed));
  const newlyBorrowed = Math.max(0, Math.min(debtCost, debtCost - Math.max(stoneBalance, 0)));
  const remainingTotalDebtCapacity = Math.max(0, debtMaxTotal + Math.min(0, stoneBalance));
  const remainingDailyBorrow = Math.max(0, debtDailyLimit - safeDailyBorrowed);
  const canBorrowNextChapter =
    debtEnabled &&
    debtMaxTotal > 0 &&
    debtDailyLimit > 0 &&
    stoneBalance - debtCost >= -debtMaxTotal &&
    safeDailyBorrowed + newlyBorrowed <= debtDailyLimit;

  return {
    debtEnabled,
    debtCost,
    debtSurchargePct,
    debtMaxTotal,
    debtDailyLimit,
    debtWarmupMinutes,
    dailyBorrowed: safeDailyBorrowed,
    remainingDailyBorrow,
    remainingTotalDebtCapacity,
    canBorrowNextChapter,
    isInDebt: stoneBalance < 0,
  };
}

export function computeBundleOffers(gate: SettingsConfig['novel_gate']): BundleOffer[] {
  const single = gate.single_chapter_cost;
  const calcSavings = (credits: number, cost: number) => {
    const baseline = single * credits;
    if (baseline <= 0 || cost >= baseline) return 0;
    return Math.round(((baseline - cost) / baseline) * 100);
  };

  return [
    {
      id: 'pack_1',
      credits: 1,
      cost_stones: single,
      per_chapter_cost: single,
      savings_pct: 0,
    },
    {
      id: 'pack_5',
      credits: 5,
      cost_stones: gate.bundle_5_cost,
      per_chapter_cost: Math.round((gate.bundle_5_cost / 5) * 10) / 10,
      savings_pct: calcSavings(5, gate.bundle_5_cost),
    },
    {
      id: 'pack_10',
      credits: 10,
      cost_stones: gate.bundle_10_cost,
      per_chapter_cost: Math.round((gate.bundle_10_cost / 10) * 10) / 10,
      savings_pct: calcSavings(10, gate.bundle_10_cost),
    },
  ];
}
