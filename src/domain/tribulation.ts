import { addDaysIso, formatIsoDateInTimezone, getIsoDayOfWeek } from './dao-heart';
import { DEFAULT_TRIBULATION_CONFIG } from './defaults';
import type { TribulationConfig, TribulationEvalStatus } from './types';

export interface TribulationCalculationInput {
  evalDate: string;
  config: TribulationConfig | undefined;
  actualSeconds: number;
  hasLeaveTalisman: boolean;
  hasGraceDay?: boolean;
  innerDemonWardActive: boolean;
  currentStoneBalance: number;
  currentCumulativeQi: number;
  currentRealmFloorQi: number;
}

export interface TribulationCalculationResult {
  evalDate: string;
  status: TribulationEvalStatus;
  requiredMinutes: number;
  actualMinutes: number;
  shortfallRatio: number;
  wardApplied: boolean;
  qiPenalty: number;
  stonePenalty: number;
  rawQiPenalty?: number;
  rawStonePenalty?: number;
  daoHeartDebuff: number;
}

/**
 * Computes exact UTC timestamp (ms) for 23:59:59 of `isoDate` in `ianaTimezone`.
 */
export function computeEndOfDayUtcMs(isoDate: string, ianaTimezone: string): number {
  const nextIso = addDaysIso(isoDate, 1);
  const approxMidnight = Date.parse(`${nextIso}T00:00:00Z`);
  let lo = approxMidnight - 18 * 3_600_000;
  let hi = approxMidnight + 18 * 3_600_000;
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    const localDate = formatIsoDateInTimezone(mid, ianaTimezone);
    if (localDate < nextIso) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return hi - 1000;
}

/**
 * Pure Daily Focus Tribulation calculator.
 * - Never demotes Realm Rank (`qiPenalty <= max(0, cumulativeQi - realmFloorQi)`).
 * - Never drives Stone balance negative (`stonePenalty <= max(0, stoneBalance)`).
 * - Graduated linearly with shortfall (0..1), halved automatically if `innerDemonWardActive`.
 */
export function evaluateTribulationDay(input: TribulationCalculationInput): TribulationCalculationResult {
  const cfg = input.config ?? DEFAULT_TRIBULATION_CONFIG;
  const requiredMinutes = Math.max(15, cfg.daily_min_minutes);
  const actualMinutes = Math.max(0, Math.floor(input.actualSeconds / 60));

  if (!cfg.enabled) {
    return {
      evalDate: input.evalDate,
      status: 'exempt_disabled',
      requiredMinutes,
      actualMinutes,
      shortfallRatio: 0,
      wardApplied: false,
      qiPenalty: 0,
      stonePenalty: 0,
      daoHeartDebuff: 0,
    };
  }

  const dow = getIsoDayOfWeek(input.evalDate);
  if (cfg.rest_days.includes(dow)) {
    return {
      evalDate: input.evalDate,
      status: 'exempt_rest_day',
      requiredMinutes,
      actualMinutes,
      shortfallRatio: 0,
      wardApplied: false,
      qiPenalty: 0,
      stonePenalty: 0,
      daoHeartDebuff: 0,
    };
  }

  if (input.hasGraceDay) {
    return {
      evalDate: input.evalDate,
      status: 'exempt_grace_day',
      requiredMinutes,
      actualMinutes,
      shortfallRatio: 0,
      wardApplied: false,
      qiPenalty: 0,
      stonePenalty: 0,
      daoHeartDebuff: 0,
    };
  }

  if (input.hasLeaveTalisman) {
    return {
      evalDate: input.evalDate,
      status: 'exempt_talisman',
      requiredMinutes,
      actualMinutes,
      shortfallRatio: 0,
      wardApplied: false,
      qiPenalty: 0,
      stonePenalty: 0,
      daoHeartDebuff: 0,
    };
  }

  if (actualMinutes >= requiredMinutes) {
    return {
      evalDate: input.evalDate,
      status: 'passed',
      requiredMinutes,
      actualMinutes,
      shortfallRatio: 0,
      wardApplied: false,
      qiPenalty: 0,
      stonePenalty: 0,
      daoHeartDebuff: 0,
    };
  }

  const rawShortfall = Math.max(0, Math.min(1, (requiredMinutes - actualMinutes) / requiredMinutes));
  const shortfallRatio = Math.round(rawShortfall * 10000) / 10000;
  const wardApplied = input.innerDemonWardActive;
  const effectiveRatio = wardApplied ? rawShortfall * 0.5 : rawShortfall;

  const rawStonePenalty = Math.round(cfg.max_stone_penalty * effectiveRatio);
  const rawQiPenalty = Math.round(cfg.max_qi_penalty * effectiveRatio);
  const daoHeartDebuff = Math.round(cfg.max_dao_heart_debuff * effectiveRatio * 100) / 100;

  const safeStoneBalance = Math.max(0, Math.floor(input.currentStoneBalance));
  const maxRemovableQi = Math.max(0, Math.floor(input.currentCumulativeQi - input.currentRealmFloorQi));

  const stonePenalty = Math.min(safeStoneBalance, Math.max(0, rawStonePenalty));
  const qiPenalty = Math.min(maxRemovableQi, Math.max(0, rawQiPenalty));

  return {
    evalDate: input.evalDate,
    status: 'penalized',
    requiredMinutes,
    actualMinutes,
    shortfallRatio,
    wardApplied,
    qiPenalty,
    stonePenalty,
    rawQiPenalty: Math.max(0, rawQiPenalty),
    rawStonePenalty: Math.max(0, rawStonePenalty),
    daoHeartDebuff,
  };
}
