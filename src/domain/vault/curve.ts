import { mapReward, resources, type HabitRules, type MilestoneRule, type RewardVector } from './rules'

const DAY = 86_400_000
type Instant = string | number | Date
const ms = (t:Instant) => new Date(t).getTime()
export const completedDays = (start:Instant, now:Instant) => Math.max(0, Math.floor((ms(now)-ms(start))/DAY))
export const dueAtUtc = (start:Instant, day:number) => new Date(ms(start)+day*DAY).toISOString()

export function dayMultiplier(day:number, growthRate=1.04, capMult=10): number {
  if (day < 1) return 0
  if (growthRate === 1 || capMult === 1) return 1
  let exponent = Math.ceil(Math.log(capMult)/Math.log(growthRate))
  if (growthRate ** (exponent-1) >= capMult) exponent--
  if (growthRate ** exponent < capMult) exponent++
  return day > exponent ? capMult : Math.min(capMult, growthRate ** (day-1))
}

export function dailyRewardAtDay(day:number, rules:HabitRules) {
  const mult = dayMultiplier(day,rules.growth_rate,rules.cap_mult)
  return mapReward(rules.daily, base => {
    if (mult === rules.cap_mult) return Math.round(base*Math.round(mult*100)/100)
    const raw = base*mult
    // Resolve half-unit boundaries using the exact four-decimal rate.
    if (Math.abs(raw % 1 - 0.5) > 1e-6) return Math.round(raw)
    const n = BigInt(day-1)
    const divisor = BigInt(10000) ** n
    const units = BigInt(base) * BigInt(Math.round(rules.growth_rate*10000)) ** n
    return Number((units + divisor/BigInt(2))/divisor)
  })
}

export function milestoneReward(m:MilestoneRule, first:boolean, recordBp=2500) {
  return mapReward(m.reward, v => Math.round(v*(10000+(first ? recordBp : 0))/10000))
}

export function simulateRunExposure(days:number, rules:HabitRules, previousRecords:ReadonlySet<number>=new Set()) {
  const zero = () => ({ qi:0, stones:0, essence:0, contribution:0 })
  const daily = zero(), milestones = zero(), total = zero()
  function add(target:RewardVector, reward:RewardVector) {
    for (const k of resources) {
      target[k] += reward[k]
      total[k] += reward[k]
    }
  }
  for (let d=1; d<=days; d++) add(daily,dailyRewardAtDay(d,rules))
  for (const m of rules.milestones) {
    if (m.day <= days) add(milestones,milestoneReward(m,!previousRecords.has(m.day),rules.record_bp))
  }
  return { daily, milestones, total }
}
