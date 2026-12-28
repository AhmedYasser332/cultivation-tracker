import { z } from 'zod'

const int = (min:number, max:number) => z.int().min(min).max(max)
export const RewardSchema = z.strictObject({
  qi:int(0,5000).default(0), stones:int(0,500).default(0),
  essence:int(0,1000).default(0), contribution:int(0,500).default(0)
})
export const MilestoneSchema = z.strictObject({
  day:int(1,36500), tier:z.enum(['minor','major']), reward:RewardSchema
}).refine(m => Object.values(m.reward).some(x => x > 0) &&
  (m.tier === 'major' || m.reward.contribution === 0))

const currencies = new Set<string>(Intl.supportedValuesOf('currency'))
export const MoneySchema = z.strictObject({
  currency:z.string().regex(/^[A-Z]{3}$/).refine(code => currencies.has(code)).default('EGP'),
  minorUnitsPerDay:int(0,10000000).default(0),
  minutesPerDay:int(0,1440).default(0)
})
export const DEFAULT_MILESTONES: MilestoneRule[] = [
  [3,15,3,5,0], [7,60,10,30,20], [10,25,5,10,0], [14,35,6,15,0],
  [21,45,8,20,0], [30,120,25,60,40], [45,60,10,25,0],
  [60,220,45,100,75], [90,300,60,140,100], [180,500,100,240,160]
].map(([day,qi,stones,essence,contribution]) => MilestoneSchema.parse({
  day, tier: contribution ? 'major' : 'minor', reward:{qi,stones,essence,contribution}
}))

export const HabitRulesSchema = z.strictObject({
  severity:z.enum(['light','medium','heavy']).default('heavy'),
  daily:RewardSchema.default({qi:2,stones:1,essence:1,contribution:0}),
  growth_rate:z.number().min(1).max(1.2).multipleOf(0.0001).default(1.04),
  cap_mult:z.number().min(1).max(20).multipleOf(0.01).default(10),
  record_bp:int(0,10000).default(2500),
  milestones:z.array(MilestoneSchema).max(64).default(() => structuredClone(DEFAULT_MILESTONES)),
  loss_qi:int(1,50000).default(900), loss_stones:int(1,5000).default(250),
  wound_points:int(8,25).default(25), wound_hours:int(1,168).default(48),
  quest_minutes:int(30,240).default(60), quest_hours:int(1,48).default(24),
  near_default:int(1,100).default(25), near_wound:z.boolean().default(false),
  timer_minutes:int(3,30).default(10), crisis_limit:int(1,14).default(2),
  crisis:RewardSchema.default({qi:100,stones:35,essence:0,contribution:0}),
  crisis_heart:int(0,20).default(3), savings:MoneySchema.nullable().default(null)
}).refine(r => r.quest_hours <= r.wound_hours &&
  r.milestones.every((m,i,list) => !i || m.day > list[i-1]!.day))

export const privateText = (max: number) => z.string()
  .refine(s => !/[\p{Cc}\p{Cf}]|\u062e\u0644\u0642|\u0645\u062e\u0644\u0648\u0642|\u062e\u0627\u0644\u0642/u.test(s))
  .pipe(z.string().trim().min(1).max(max))

export const HabitDraftSchema = z.strictObject({
  title:privateText(100),
  reasons:z.array(privateText(200)).max(20).default([]),
  rules:HabitRulesSchema.default(() => HabitRulesSchema.parse({}))
})
export type HabitRules = z.infer<typeof HabitRulesSchema>
export type RewardVector = z.infer<typeof RewardSchema>
export type MilestoneRule = z.infer<typeof MilestoneSchema>
export type Bucket = {id:string; habitId:string; runId:string; day:number; dueAt:string;
  kind:'daily'|'minor'|'major'; payout:RewardVector; record:boolean; ruleRev:number}

export type HabitDraft = z.infer<typeof HabitDraftSchema>
export const resources = ['qi','stones','essence','contribution'] as const

export function mapReward(v: RewardVector, fn: (value:number) => number): RewardVector {
  return { qi:fn(v.qi), stones:fn(v.stones), essence:fn(v.essence), contribution:fn(v.contribution) }
}

export function severityPreset(severity: HabitRules['severity']): HabitRules {
  const factor = { light:4, medium:7, heavy:10 }[severity]
  const scale = (n:number) => Math.round(n * factor / 10)
  const base = HabitRulesSchema.parse({})
  return {
    ...base, severity,
    daily:mapReward(base.daily, n => n ? Math.max(1,scale(n)) : 0),
    milestones:base.milestones.map(m => ({ ...m, reward:mapReward(m.reward,scale) })),
    loss_qi:scale(base.loss_qi), loss_stones:scale(base.loss_stones),
    crisis:mapReward(base.crisis,scale), crisis_heart:scale(base.crisis_heart),
    wound_points:scale(base.wound_points)
  }
}

export function isVaultChangeLoosening(before:HabitRules, after:HabitRules):boolean {
  const raised = (a:RewardVector,b:RewardVector) => resources.some(k => b[k] > a[k])
  if (raised(before.daily,after.daily) || raised(before.crisis,after.crisis) ||
    after.growth_rate > before.growth_rate || after.cap_mult > before.cap_mult ||
    after.record_bp > before.record_bp || after.crisis_limit > before.crisis_limit ||
    after.crisis_heart > before.crisis_heart || after.quest_hours > before.quest_hours ||
    after.quest_minutes < before.quest_minutes || after.timer_minutes < before.timer_minutes ||
    after.loss_qi < before.loss_qi || after.loss_stones < before.loss_stones ||
    after.wound_points < before.wound_points || after.wound_hours < before.wound_hours ||
    after.near_default < before.near_default || (!after.near_wound && before.near_wound)) return true

  // Match each new reward to a distinct earlier or equal reward, preserving day identity.
  const old = new Map(before.milestones.map(m => [m.day,m.reward]))
  for (const m of after.milestones) {
    const prev = old.get(m.day)
    if (prev && raised(prev,m.reward)) return true
    old.delete(m.day)
  }
  for (const m of after.milestones) {
    if (before.milestones.some(b => b.day === m.day)) continue
    const prior = [...old].find(([day,v]) => day < m.day && !raised(v,m.reward))
    if (!prior) return true
    old.delete(prior[0])
  }
  return false
}
