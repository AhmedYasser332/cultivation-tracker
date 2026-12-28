import {
  CalculationMethod,
  CalculationParameters,
  Coordinates,
  Madhab,
  PrayerTimes,
} from 'adhan';
import type { MohasbaActionRule } from './types';

export interface MohasbaSettingsLike {
  rollover_mode?: 'FAJR' | 'MIDNIGHT' | string;
  iana_timezone?: string;
  latitude?: number | null;
  longitude?: number | null;
  calc_method?: string;
  asr_madhhab?: string;
  prayer_offsets?: {
    fajr?: number;
    sunrise?: number;
    dhuhr?: number;
    asr?: number;
    maghrib?: number;
    isha?: number;
  };
}

export interface MohasbaDisabledDaysEntry {
  effective_from: string;
  disabled_days: number[];
}

export interface MohasbaActionLike {
  id: string;
  title?: string;
  label_ar?: string;
  name?: string;
  period_id?: string | null;
  sort_order?: number;
  active_from: string;
  archived_at: string | null;
  supports_percentage?: boolean;
  analytics_role?: string;
  default_disabled_days?: number[];
  disabled_days_schedule?: MohasbaDisabledDaysEntry[];
}

export interface MohasbaPeriodLike {
  id?: string | unknown;
  title?: string | unknown;
  name?: string | unknown;
}

export function resolveMohasbaActionTitle(
  action: Pick<MohasbaActionLike, 'id' | 'title' | 'label_ar' | 'name'>
): string {
  const candidates = [action.title, action.label_ar, action.name];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0) {
      return c.trim();
    }
  }
  return action.id;
}

export function buildMohasbaActionNameMap(
  actions: readonly MohasbaActionLike[],
  periods: readonly MohasbaPeriodLike[] = []
): Map<string, string> {
  const periodTitleById = new Map<string, string>();
  for (const p of periods) {
    if (typeof p.id !== 'string' || !p.id) continue;
    const label =
      typeof p.title === 'string' && p.title.trim()
        ? p.title.trim()
        : typeof p.name === 'string' && p.name.trim()
          ? p.name.trim()
          : '';
    if (label) periodTitleById.set(p.id, label);
  }

  const baseTitles = new Map<string, string>();
  const titleCounts = new Map<string, number>();
  for (const a of actions) {
    const base = resolveMohasbaActionTitle(a);
    baseTitles.set(a.id, base);
    titleCounts.set(base, (titleCounts.get(base) ?? 0) + 1);
  }

  const result = new Map<string, string>();
  for (const a of actions) {
    const base = baseTitles.get(a.id) ?? a.id;
    const isDuplicate = (titleCounts.get(base) ?? 0) > 1;
    const periodTitle = a.period_id ? periodTitleById.get(a.period_id) : undefined;
    result.set(a.id, isDuplicate && periodTitle ? `${base} (${periodTitle})` : base);
  }
  return result;
}

export interface MohasbaDailyLogLike {
  action_id: string;
  log_date: string;
  status: 'DONE' | 'QADAA_DONE' | 'PERCENT' | 'MISSED' | 'DISABLED' | string;
  percent_value?: number | null;
  updated_at?: string | null;
}

export interface DaoHeartComputationResult {
  currentLogicalDate: string;
  windowDates: string[];
  scorePct: number;
  bonusPct: number;
  earnedWeight: number;
  denominator: number;
}

const MS_PER_DAY = 86_400_000;

export function formatIsoDateInTimezone(timestampMs: number, ianaTimezone: string): string {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: ianaTimezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date(timestampMs));
}

export function addDaysIso(isoDate: string, deltaDays: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new Error(`Invalid ISO date: ${isoDate}`);
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const y = String(d.getUTCFullYear()).padStart(4, '0');
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const da = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${da}`;
}

export function getIsoDayOfWeek(isoDate: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) throw new Error(`Invalid ISO date: ${isoDate}`);
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).getUTCDay();
}

export function diffDaysIso(fromIso: string, toIso: string): number {
  const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(fromIso);
  const b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(toIso);
  if (!a || !b) throw new Error(`Invalid ISO date diff: ${fromIso}..${toIso}`);
  const msA = Date.UTC(Number(a[1]), Number(a[2]) - 1, Number(a[3]));
  const msB = Date.UTC(Number(b[1]), Number(b[2]) - 1, Number(b[3]));
  return Math.round((msB - msA) / MS_PER_DAY);
}

function buildAdhanParams(settings: MohasbaSettingsLike): CalculationParameters {
  let params: CalculationParameters;
  switch (settings.calc_method) {
    case 'UmmAlQura':
      params = CalculationMethod.UmmAlQura();
      break;
    case 'MWL':
      params = CalculationMethod.MuslimWorldLeague();
      break;
    case 'ISNA':
      params = CalculationMethod.NorthAmerica();
      break;
    case 'Karachi':
      params = CalculationMethod.Karachi();
      break;
    case 'Dubai':
      params = CalculationMethod.Dubai();
      break;
    case 'Kuwait':
      params = CalculationMethod.Kuwait();
      break;
    case 'Qatar':
      params = CalculationMethod.Qatar();
      break;
    case 'Turkey':
      params = CalculationMethod.Turkey();
      break;
    case 'Singapore':
      params = CalculationMethod.Singapore();
      break;
    case 'MoonsightingCommittee':
      params = CalculationMethod.MoonsightingCommittee();
      break;
    case 'Egyptian':
    default:
      params = CalculationMethod.Egyptian();
      break;
  }

  params.madhab = settings.asr_madhhab === 'Hanafi' ? Madhab.Hanafi : Madhab.Shafi;
  params.adjustments.fajr = settings.prayer_offsets?.fajr ?? 0;
  params.adjustments.sunrise = settings.prayer_offsets?.sunrise ?? 0;
  params.adjustments.dhuhr = settings.prayer_offsets?.dhuhr ?? 0;
  params.adjustments.asr = settings.prayer_offsets?.asr ?? 0;
  params.adjustments.maghrib = settings.prayer_offsets?.maghrib ?? 0;
  params.adjustments.isha = settings.prayer_offsets?.isha ?? 0;
  return params;
}

function safeTimezone(candidate: string | undefined, fallback: string): string {
  if (candidate) {
    try {
      new Intl.DateTimeFormat('en-CA', { timeZone: candidate });
      return candidate;
    } catch {
      // Invalid external timezone string — fall back cleanly
    }
  }
  return fallback;
}

/**
 * Resolves Mohasba's current logical date from `serverNowMs` + Mohasba `settings`.
 * Honors Fajr rollover via `adhan` when rollover_mode === 'FAJR' and coordinates are valid;
 * falls back cleanly to civil midnight otherwise.
 */
export function resolveMohasbaLogicalDate(
  serverNowMs: number,
  settings: MohasbaSettingsLike,
  fallbackTimezone = 'Africa/Cairo'
): string {
  const tz = safeTimezone(settings.iana_timezone, fallbackTimezone);
  const civilDate = formatIsoDateInTimezone(serverNowMs, tz);

  if (
    settings.rollover_mode === 'MIDNIGHT' ||
    typeof settings.latitude !== 'number' ||
    typeof settings.longitude !== 'number' ||
    !Number.isFinite(settings.latitude) ||
    !Number.isFinite(settings.longitude)
  ) {
    return civilDate;
  }

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(civilDate)!;
  const noonDate = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0);
  const params = buildAdhanParams(settings);

  const computeFajrMs = (lat: number): number => {
    const pt = new PrayerTimes(new Coordinates(lat, settings.longitude!), noonDate, params);
    return pt.fajr.getTime();
  };

  let fajrMs = computeFajrMs(settings.latitude);
  if (!Number.isFinite(fajrMs)) {
    const clampedLat = (settings.latitude < 0 ? -1 : 1) * Math.min(Math.abs(settings.latitude), 65);
    fajrMs = computeFajrMs(clampedLat);
  }

  if (!Number.isFinite(fajrMs)) {
    return civilDate;
  }

  return serverNowMs < fajrMs ? addDaysIso(civilDate, -1) : civilDate;
}

export function resolveDisabledDaysForDate(
  action: Pick<MohasbaActionLike, 'default_disabled_days' | 'disabled_days_schedule'>,
  logDate: string
): number[] {
  const schedule = action.disabled_days_schedule;
  if (!schedule || schedule.length === 0) {
    return action.default_disabled_days ?? [];
  }

  let best: MohasbaDisabledDaysEntry | null = null;
  for (const entry of schedule) {
    if (entry.effective_from <= logDate) {
      if (!best || entry.effective_from > best.effective_from) {
        best = entry;
      }
    }
  }
  return best ? best.disabled_days : [];
}

export function isActionScheduledOnDate(action: MohasbaActionLike, logDate: string): boolean {
  if (logDate < action.active_from) return false;
  if (action.archived_at !== null && logDate > action.archived_at) return false;
  const disabledDays = resolveDisabledDaysForDate(action, logDate);
  const dow = getIsoDayOfWeek(logDate);
  return !disabledDays.includes(dow);
}

export function scoreMohasbaCell(log: MohasbaDailyLogLike | undefined): number | null {
  if (!log) return 0.0;
  switch (log.status) {
    case 'DONE':
      return 1.0;
    case 'QADAA_DONE':
      return 0.85;
    case 'PERCENT': {
      const pct = typeof log.percent_value === 'number' ? log.percent_value : 0;
      return Math.max(0, Math.min(1, pct / 100));
    }
    case 'DISABLED':
      return null;
    case 'MISSED':
    default:
      return 0.0;
  }
}

export function isDaoHeartParticipatingRule(rule: MohasbaActionRule | undefined): boolean {
  if (!rule) return false;
  if (rule.mode === 'DAO_HEART_ONLY') return true;
  if (rule.mode === 'QI_ONLY' && rule.dao_heart_enabled) return true;
  if (rule.mode === 'QI_AND_STONES' && rule.dao_heart_enabled) return true;
  return false;
}

export function computeDaoHeartBonusPct(
  scorePct: number,
  floorPct: number,
  maxBonusPct: number
): number {
  const clampedScore = Math.max(0, Math.min(100, scorePct));
  const safeFloor = Math.max(0, Math.min(99, floorPct));
  const safeMax = Math.max(0, Math.min(50, maxBonusPct));

  if (clampedScore <= safeFloor) return 0;
  const raw = ((clampedScore - safeFloor) / (100 - safeFloor)) * safeMax;
  return Math.round(raw * 100) / 100;
}

export interface EffectiveDaoHeartSnapshot {
  rawScorePct: number;
  activeDebuff: number;
  activeIncense: number;
  effectiveScorePct: number;
  effectiveBonusPct: number;
}

/**
 * Pure non-destructive Dao Heart modifier overlay:
 * Applies temporary 1-day Tribulation debuff and Heart-Calming Incense bonus strictly for `todayIso`.
 */
export function applyDaoHeartModifiers(params: {
  rawScorePct: number;
  todayIso: string;
  tribulationDebuff: number;
  tribulationDate: string | null;
  incenseBonus: number;
  incenseDate: string | null;
  crisisHeartBonus?: number;
  heartStrainPoints?: number;
  floorPct: number;
  maxBonusPct: number;
}): EffectiveDaoHeartSnapshot {
  const rawScorePct = Number.isFinite(params.rawScorePct) ? Math.max(0, Math.min(100, params.rawScorePct)) : 0;
  const activeDebuff =
    params.tribulationDate === params.todayIso && Number.isFinite(params.tribulationDebuff)
      ? Math.max(0, Math.min(30, params.tribulationDebuff))
      : 0;
  const activeIncense =
    params.incenseDate === params.todayIso && Number.isFinite(params.incenseBonus)
      ? Math.max(0, Math.min(20, params.incenseBonus))
      : 0;
  const bonus = Math.max(0, Math.min(20, params.crisisHeartBonus || 0));
  const strain = Math.max(0, Math.min(25, params.heartStrainPoints || 0));
  const score = rawScorePct - activeDebuff + activeIncense + bonus - strain;
  const effectiveScorePct = Math.round(Math.max(0, Math.min(100, score)) * 100) / 100;
  const effectiveBonusPct = params.floorPct >= 100 ? 0 :
    computeDaoHeartBonusPct(effectiveScorePct, params.floorPct, Math.min(25, params.maxBonusPct));
  return {
    rawScorePct,
    activeDebuff,
    activeIncense,
    effectiveScorePct,
    effectiveBonusPct,
  };
}

/**
 * Computes Dao Heart score strictly over the 7 completed Mohasba logical days
 * immediately prior to Mohasba's current logical date (never grading the active day).
 */
export function computeDaoHeart(params: {
  serverNowMs: number;
  mohasbaSettings: MohasbaSettingsLike;
  actions: readonly MohasbaActionLike[];
  dailyLogs: readonly MohasbaDailyLogLike[];
  actionRules: Readonly<Record<string, MohasbaActionRule>>;
  floorPct: number;
  maxBonusPct: number;
  fallbackTimezone?: string;
}): DaoHeartComputationResult {
  const currentLogicalDate = resolveMohasbaLogicalDate(
    params.serverNowMs,
    params.mohasbaSettings,
    params.fallbackTimezone
  );

  // Strictly the 7 completed logical days before currentLogicalDate
  const windowDates: string[] = [];
  for (let offset = 7; offset >= 1; offset -= 1) {
    windowDates.push(addDaysIso(currentLogicalDate, -offset));
  }

  const logIndex = new Map<string, MohasbaDailyLogLike>();
  for (const log of params.dailyLogs) {
    logIndex.set(`${log.action_id}:${log.log_date}`, log);
  }

  let earnedWeight = 0;
  let denominator = 0;

  for (const action of params.actions) {
    const rule = params.actionRules[action.id];
    if (!isDaoHeartParticipatingRule(rule)) continue;

    for (const day of windowDates) {
      if (!isActionScheduledOnDate(action, day)) continue;

      const log = logIndex.get(`${action.id}:${day}`);
      const cellScore = scoreMohasbaCell(log);
      if (cellScore === null) {
        // Explicit DISABLED cell excluded from denominator
        continue;
      }

      denominator += 1;
      earnedWeight += cellScore;
    }
  }

  const scorePct = denominator === 0 ? 0 : Math.round((earnedWeight / denominator) * 10000) / 100;
  const bonusPct = computeDaoHeartBonusPct(scorePct, params.floorPct, params.maxBonusPct);

  return {
    currentLogicalDate,
    windowDates,
    scorePct,
    bonusPct,
    earnedWeight: Math.round(earnedWeight * 1000) / 1000,
    denominator,
  };
}
