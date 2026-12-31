import { z } from 'zod'

const int = (min: number, max: number) => z.int().min(min).max(max)

export const QiUnitSchema = z.enum(['fixed', 'bp']).default('fixed')
export type QiUnit = z.infer<typeof QiUnitSchema>

export const RewardSchema = z.strictObject({
  qi: int(0, 10000).default(0),
  stones: int(0, 500).default(0),
  essence: int(0, 1000).default(0),
  contribution: int(0, 500).default(0),
})

export const MilestoneSchema = z.strictObject({
  day: int(1, 36500),
  tier: z.enum(['minor', 'major']),
  reward: RewardSchema,
}).refine(
  (m) => Object.values(m.reward).some((x) => x > 0) && (m.tier === 'major' || m.reward.contribution === 0)
)

const currencies = new Set<string>(Intl.supportedValuesOf('currency'))
export const MoneySchema = z.strictObject({
  currency: z.string().regex(/^[A-Z]{3}$/).refine((code) => currencies.has(code)).default('EGP'),
  minorUnitsPerDay: int(0, 10000000).default(0),
  minutesPerDay: int(0, 1440).default(0),
})

export const DEFAULT_MILESTONES: MilestoneRule[] = [
  [3, 15, 3, 5, 0], [7, 60, 10, 30, 20], [10, 25, 5, 10, 0], [14, 35, 6, 15, 0],
  [21, 45, 8, 20, 0], [30, 120, 25, 60, 40], [45, 60, 10, 25, 0],
  [60, 220, 45, 100, 75], [90, 300, 60, 140, 100], [180, 500, 100, 240, 160],
].map(([day, qi, stones, essence, contribution]) =>
  MilestoneSchema.parse({
    day,
    tier: contribution ? 'major' : 'minor',
    reward: { qi, stones, essence, contribution },
  })
)

const SCALED_HEAVY_MILESTONES: MilestoneRule[] = [
  [3, 150, 4, 6, 0], [7, 400, 12, 20, 20], [10, 250, 6, 10, 0], [14, 350, 8, 14, 0],
  [21, 450, 10, 18, 0], [30, 800, 25, 40, 40], [45, 600, 15, 24, 0],
  [60, 1400, 45, 70, 75], [90, 2000, 60, 100, 100], [180, 3000, 100, 160, 160],
].map(([day, qi, stones, essence, contribution]) =>
  MilestoneSchema.parse({
    day,
    tier: contribution ? 'major' : 'minor',
    reward: { qi, stones, essence, contribution },
  })
)

const SCALED_MEDIUM_MILESTONES: MilestoneRule[] = [
  [3, 90, 2, 4, 0], [7, 240, 7, 12, 12], [10, 150, 4, 6, 0], [14, 210, 5, 8, 0],
  [21, 270, 6, 11, 0], [30, 480, 15, 24, 24], [45, 360, 9, 14, 0],
  [60, 840, 27, 42, 45], [90, 1200, 36, 60, 60], [180, 1800, 60, 96, 96],
].map(([day, qi, stones, essence, contribution]) =>
  MilestoneSchema.parse({
    day,
    tier: contribution ? 'major' : 'minor',
    reward: { qi, stones, essence, contribution },
  })
)

const SCALED_LIGHT_MILESTONES: MilestoneRule[] = [
  [3, 50, 1, 2, 0], [7, 140, 4, 7, 8], [10, 90, 2, 4, 0], [14, 120, 3, 5, 0],
  [21, 160, 4, 6, 0], [30, 280, 9, 14, 14], [45, 210, 5, 8, 0],
  [60, 490, 16, 25, 25], [90, 700, 21, 35, 35], [180, 1050, 35, 56, 56],
].map(([day, qi, stones, essence, contribution]) =>
  MilestoneSchema.parse({
    day,
    tier: contribution ? 'major' : 'minor',
    reward: { qi, stones, essence, contribution },
  })
)

export const HabitRulesSchema = z.strictObject({
  severity: z.enum(['light', 'medium', 'heavy']).default('heavy'),
  qi_unit: QiUnitSchema,
  essence_scaled: z.boolean().default(false),
  daily: RewardSchema.default({ qi: 2, stones: 1, essence: 1, contribution: 0 }),
  growth_rate: z.number().min(1).max(1.2).multipleOf(0.0001).default(1.04),
  cap_mult: z.number().min(1).max(20).multipleOf(0.01).default(10),
  record_bp: int(0, 10000).default(2500),
  milestones: z.array(MilestoneSchema).max(64).default(() => structuredClone(DEFAULT_MILESTONES)),
  loss_qi: int(1, 50000).default(900),
  loss_stones: int(1, 5000).default(250),
  wound_points: int(8, 25).default(25),
  wound_hours: int(1, 168).default(48),
  quest_minutes: int(30, 240).default(60),
  quest_hours: int(1, 48).default(24),
  near_default: int(1, 100).default(25),
  near_wound: z.boolean().default(false),
  timer_minutes: int(3, 30).default(10),
  crisis_limit: int(1, 14).default(2),
  crisis: RewardSchema.default({ qi: 100, stones: 35, essence: 0, contribution: 0 }),
  crisis_heart: int(0, 20).default(3),
  savings: MoneySchema.nullable().default(null),
}).superRefine((r, ctx) => {
  if (r.quest_hours > r.wound_hours) {
    ctx.addIssue({ code: 'custom', message: 'quest_hours must be <= wound_hours' })
  }
  if (!r.milestones.every((m, i, list) => !i || m.day > list[i - 1]!.day)) {
    ctx.addIssue({ code: 'custom', message: 'milestones must have strictly increasing days' })
  }
  const maxQi = r.qi_unit === 'bp' ? 10000 : 5000
  const maxLossQi = r.qi_unit === 'bp' ? 10000 : 50000
  if (r.daily.qi > maxQi || r.crisis.qi > maxQi || r.milestones.some((m) => m.reward.qi > maxQi)) {
    ctx.addIssue({ code: 'custom', message: `qi exceeds limit ${maxQi}` })
  }
  if (r.loss_qi > maxLossQi) {
    ctx.addIssue({ code: 'custom', message: `loss_qi exceeds limit ${maxLossQi}` })
  }
})

export const privateText = (max: number) => z.string()
  .refine((s) => !/[\p{Cc}\p{Cf}]|\u062e\u0644\u0642|\u0645\u062e\u0644\u0648\u0642|\u062e\u0627\u0644\u0642/u.test(s))
  .pipe(z.string().trim().min(1).max(max))

export const HabitDraftSchema = z.strictObject({
  title: privateText(100),
  reasons: z.array(privateText(200)).max(20).default([]),
  rules: HabitRulesSchema.default(() => HabitRulesSchema.parse({})),
})

export type HabitRules = z.infer<typeof HabitRulesSchema>
export type RewardVector = z.infer<typeof RewardSchema>
export type MilestoneRule = z.infer<typeof MilestoneSchema>
export type Bucket = {
  id: string; habitId: string; runId: string; day: number; dueAt: string
  kind: 'daily' | 'minor' | 'major'; payout: RewardVector; record: boolean; ruleRev: number
}

export type HabitDraft = z.infer<typeof HabitDraftSchema>
export const resources = ['qi', 'stones', 'essence', 'contribution'] as const

export function mapReward(v: RewardVector, fn: (value: number) => number): RewardVector {
  return { qi: fn(v.qi), stones: fn(v.stones), essence: fn(v.essence), contribution: fn(v.contribution) }
}

/**
 * Calibrated Realm-Percentage presets (qi_unit = 'bp', essence_scaled = true, cap_mult = 5 at ~Day 60).
 */
export function severityPreset(severity: HabitRules['severity']): HabitRules {
  if (severity === 'heavy') {
    return HabitRulesSchema.parse({
      severity: 'heavy',
      qi_unit: 'bp',
      essence_scaled: true,
      daily: { qi: 50, stones: 2, essence: 2, contribution: 0 },
      growth_rate: 1.028,
      cap_mult: 5,
      record_bp: 2500,
      milestones: structuredClone(SCALED_HEAVY_MILESTONES),
      loss_qi: 3000,
      loss_stones: 180,
      wound_points: 25,
      wound_hours: 48,
      quest_minutes: 60,
      quest_hours: 24,
      near_default: 25,
      near_wound: true,
      timer_minutes: 10,
      crisis_limit: 2,
      crisis: { qi: 600, stones: 20, essence: 30, contribution: 0 },
      crisis_heart: 3,
      savings: null,
    })
  }
  if (severity === 'medium') {
    return HabitRulesSchema.parse({
      severity: 'medium',
      qi_unit: 'bp',
      essence_scaled: true,
      daily: { qi: 30, stones: 1, essence: 1, contribution: 0 },
      growth_rate: 1.028,
      cap_mult: 5,
      record_bp: 2500,
      milestones: structuredClone(SCALED_MEDIUM_MILESTONES),
      loss_qi: 1800,
      loss_stones: 110,
      wound_points: 15,
      wound_hours: 36,
      quest_minutes: 45,
      quest_hours: 24,
      near_default: 25,
      near_wound: false,
      timer_minutes: 10,
      crisis_limit: 2,
      crisis: { qi: 350, stones: 12, essence: 18, contribution: 0 },
      crisis_heart: 2,
      savings: null,
    })
  }
  return HabitRulesSchema.parse({
    severity: 'light',
    qi_unit: 'bp',
    essence_scaled: true,
    daily: { qi: 15, stones: 1, essence: 1, contribution: 0 },
    growth_rate: 1.028,
    cap_mult: 5,
    record_bp: 2500,
    milestones: structuredClone(SCALED_LIGHT_MILESTONES),
    loss_qi: 1000,
    loss_stones: 65,
    wound_points: 10,
    wound_hours: 24,
    quest_minutes: 30,
    quest_hours: 24,
    near_default: 25,
    near_wound: false,
    timer_minutes: 10,
    crisis_limit: 2,
    crisis: { qi: 200, stones: 7, essence: 10, contribution: 0 },
    crisis_heart: 1,
    savings: null,
  })
}

export function isVaultChangeLoosening(before: HabitRules, after: HabitRules): boolean {
  if ((before.qi_unit ?? 'fixed') !== (after.qi_unit ?? 'fixed') ||
      (before.essence_scaled ?? false) !== (after.essence_scaled ?? false)) {
    return true
  }
  const raised = (a: RewardVector, b: RewardVector) => resources.some((k) => b[k] > a[k])
  if (
    raised(before.daily, after.daily) ||
    raised(before.crisis, after.crisis) ||
    after.growth_rate > before.growth_rate ||
    after.cap_mult > before.cap_mult ||
    after.record_bp > before.record_bp ||
    after.crisis_limit > before.crisis_limit ||
    after.crisis_heart > before.crisis_heart ||
    after.quest_hours > before.quest_hours ||
    after.quest_minutes < before.quest_minutes ||
    after.timer_minutes < before.timer_minutes ||
    after.loss_qi < before.loss_qi ||
    after.loss_stones < before.loss_stones ||
    after.wound_points < before.wound_points ||
    after.wound_hours < before.wound_hours ||
    after.near_default < before.near_default ||
    (!after.near_wound && before.near_wound)
  ) {
    return true
  }

  // Match each new reward to a distinct earlier or equal reward, preserving day identity.
  const old = new Map(before.milestones.map((m) => [m.day, m.reward]))
  for (const m of after.milestones) {
    const prev = old.get(m.day)
    if (prev && raised(prev, m.reward)) return true
    old.delete(m.day)
  }
  for (const m of after.milestones) {
    if (before.milestones.some((b) => b.day === m.day)) continue
    const prior = [...old].find(([day, v]) => day < m.day && !raised(v, m.reward))
    if (!prior) return true
    old.delete(prior[0])
  }
  return false
}
