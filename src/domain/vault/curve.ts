import { resources, type HabitRules, type MilestoneRule, type QiUnit, type RewardVector } from './rules'

const DAY = 86_400_000
type Instant = string | number | Date
const ms = (t: Instant) => new Date(t).getTime()
export const completedDays = (start: Instant, now: Instant) => Math.max(0, Math.floor((ms(now) - ms(start)) / DAY))
export const dueAtUtc = (start: Instant, day: number) => new Date(ms(start) + day * DAY).toISOString()

export interface VaultScalingContext {
  rank: number
  realmNameAr: string
  realmGap: number
  nextRealmGap: number
  iwLevels: number
}

export type VaultScalingNums = Pick<VaultScalingContext, 'realmGap' | 'iwLevels'>

export const DEFAULT_VAULT_SCALING: VaultScalingNums = { realmGap: 2500, iwLevels: 0 }

/** Exact half-away-from-zero integer division matching Postgres ROUND(numeric) for non-negative values. */
export function roundDivBigInt(num: bigint, den: bigint): number {
  if (num <= BigInt(0)) return 0
  return Number((num + den / BigInt(2)) / den)
}

export function dayMultiplier(day: number, growthRate = 1.04, capMult = 10): number {
  if (day < 1) return 0
  if (growthRate === 1 || capMult === 1) return 1
  let exponent = Math.ceil(Math.log(capMult) / Math.log(growthRate))
  if (growthRate ** (exponent - 1) >= capMult) exponent--
  if (growthRate ** exponent < capMult) exponent++
  return day > exponent ? capMult : Math.min(capMult, growthRate ** (day - 1))
}

function roundWithExactRate(
  numeratorScale: number,
  denomScale: number,
  day: number,
  growthRate: number,
  mult: number,
  capMult: number
): number {
  if (numeratorScale <= 0) return 0
  if (mult === capMult) {
    const num = BigInt(numeratorScale) * BigInt(Math.round(capMult * 100))
    const den = BigInt(denomScale) * BigInt(100)
    return roundDivBigInt(num, den)
  }
  const raw = (numeratorScale * mult) / denomScale
  if (Math.abs((raw % 1) - 0.5) > 1e-6) return Math.round(raw)
  const n = BigInt(Math.max(0, day - 1))
  const den = BigInt(denomScale) * (BigInt(10000) ** n)
  const num = BigInt(numeratorScale) * (BigInt(Math.round(growthRate * 10000)) ** n)
  return roundDivBigInt(num, den)
}

export function resolveVaultQi(rawQi: number, qiUnit: QiUnit, realmGap: number, factorBp = 10000): number {
  if (rawQi <= 0 || factorBp <= 0) return 0
  if (qiUnit === 'bp') {
    const g = BigInt(Math.max(1, Math.round(realmGap)))
    return Math.max(1, roundDivBigInt(BigInt(Math.round(rawQi)) * g * BigInt(factorBp), BigInt(100_000_000)))
  }
  return roundDivBigInt(BigInt(Math.round(rawQi)) * BigInt(factorBp), BigInt(10000))
}

export function resolveVaultEssence(rawEssence: number, essenceScaled: boolean, iwLevels: number, factorBp = 10000): number {
  if (rawEssence <= 0 || factorBp <= 0) return 0
  if (essenceScaled) {
    const lv = BigInt(Math.max(0, Math.round(iwLevels)))
    return Math.max(1, roundDivBigInt(BigInt(Math.round(rawEssence)) * (BigInt(30) + lv) * BigInt(factorBp), BigInt(300_000)))
  }
  return roundDivBigInt(BigInt(Math.round(rawEssence)) * BigInt(factorBp), BigInt(10000))
}

export function resolveVaultReward(
  vec: RewardVector,
  rules: Pick<HabitRules, 'qi_unit' | 'essence_scaled'>,
  scaling: VaultScalingNums = DEFAULT_VAULT_SCALING,
  factorBp = 10000
): RewardVector {
  if (factorBp <= 0) return { qi: 0, stones: 0, essence: 0, contribution: 0 }
  return {
    qi: resolveVaultQi(vec.qi, rules.qi_unit ?? 'fixed', scaling.realmGap, factorBp),
    stones: roundDivBigInt(BigInt(Math.round(vec.stones)) * BigInt(factorBp), BigInt(10000)),
    essence: resolveVaultEssence(vec.essence, rules.essence_scaled ?? false, scaling.iwLevels, factorBp),
    contribution: roundDivBigInt(BigInt(Math.round(vec.contribution)) * BigInt(factorBp), BigInt(10000)),
  }
}

export function dailyRewardAtDay(
  day: number,
  rules: HabitRules,
  scaling: VaultScalingNums = DEFAULT_VAULT_SCALING
): RewardVector {
  const mult = dayMultiplier(day, rules.growth_rate, rules.cap_mult)
  if (mult <= 0) return { qi: 0, stones: 0, essence: 0, contribution: 0 }

  const qiUnit = rules.qi_unit ?? 'fixed'
  const essScaled = rules.essence_scaled ?? false
  const g = Math.max(1, Math.round(scaling.realmGap))
  const lv = Math.max(0, Math.round(scaling.iwLevels))

  const qi = rules.daily.qi <= 0
    ? 0
    : qiUnit === 'bp'
      ? Math.max(1, roundWithExactRate(rules.daily.qi * g, 10000, day, rules.growth_rate, mult, rules.cap_mult))
      : roundWithExactRate(rules.daily.qi, 1, day, rules.growth_rate, mult, rules.cap_mult)

  const stones = roundWithExactRate(rules.daily.stones, 1, day, rules.growth_rate, mult, rules.cap_mult)

  const essence = rules.daily.essence <= 0
    ? 0
    : essScaled
      ? Math.max(1, roundWithExactRate(rules.daily.essence * (30 + lv), 30, day, rules.growth_rate, mult, rules.cap_mult))
      : roundWithExactRate(rules.daily.essence, 1, day, rules.growth_rate, mult, rules.cap_mult)

  const contribution = roundWithExactRate(rules.daily.contribution, 1, day, rules.growth_rate, mult, rules.cap_mult)

  return { qi, stones, essence, contribution }
}

export function milestoneReward(
  m: MilestoneRule,
  first: boolean,
  recordBp = 2500,
  rules: Pick<HabitRules, 'qi_unit' | 'essence_scaled'> = { qi_unit: 'fixed', essence_scaled: false },
  scaling: VaultScalingNums = DEFAULT_VAULT_SCALING
): RewardVector {
  const factorBp = 10000 + (first ? Math.round(recordBp) : 0)
  return resolveVaultReward(m.reward, rules, scaling, factorBp)
}

export function simulateRunExposure(
  days: number,
  rules: HabitRules,
  previousRecords: ReadonlySet<number> = new Set(),
  scaling: VaultScalingNums = DEFAULT_VAULT_SCALING
) {
  const zero = () => ({ qi: 0, stones: 0, essence: 0, contribution: 0 })
  const daily = zero(), milestones = zero(), total = zero()
  function add(target: RewardVector, reward: RewardVector) {
    for (const k of resources) {
      target[k] += reward[k]
      total[k] += reward[k]
    }
  }
  for (let d = 1; d <= days; d++) add(daily, dailyRewardAtDay(d, rules, scaling))
  for (const m of rules.milestones) {
    if (m.day <= days) add(milestones, milestoneReward(m, !previousRecords.has(m.day), rules.record_bp, rules, scaling))
  }
  return { daily, milestones, total }
}
