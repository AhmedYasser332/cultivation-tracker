import { describe, expect, it } from 'vitest'
import { HabitDraftSchema, HabitRulesSchema, isVaultChangeLoosening, severityPreset } from '@/domain/vault/rules'
import { completedDays, dailyRewardAtDay, dayMultiplier, dueAtUtc, milestoneReward, simulateRunExposure } from '@/domain/vault/curve'
import { calculatePenalty, applyDaoHeartModifiers } from '@/domain/vault/penalty'
import { buildCalendar } from '@/domain/vault/calendar'
import { VaultCommandSchema } from '@/domain/vault/contracts'

const legacyHeavy = HabitRulesSchema.parse({})

describe('seal rewards (legacy fixed mode)', () => {
  it.each([
    [0,0,0,0],[1,1,2,1],[7,1.265319,3,1],[30,3.118651,6,3],[45,5.616515,11,6],
    [59,9.725987,19,10],[60,10,20,10],[61,10,20,10],[180,10,20,10]
  ] as const)('day %i', (day,mult,qi,stones) => {
    expect(dayMultiplier(day)).toBeCloseTo(mult,6)
    expect(dailyRewardAtDay(day,legacyHeavy)).toEqual({qi,stones,essence:stones,contribution:0})
  })

  it('caps before exponentiation and rounds decimal half-units once', () => {
    expect(dayMultiplier(1000000,1,15)).toBe(1)
    expect(dayMultiplier(1000000,1.1,1)).toBe(1)
    expect(dayMultiplier(1000000,1.0001,20)).toBe(20)
    expect(dayMultiplier(3,1.1,1.21)).toBe(1.21)
    expect(dailyRewardAtDay(2,{...legacyHeavy,growth_rate:1.15,daily:{...legacyHeavy.daily,qi:50}}).qi).toBe(58)
  })

  it('matches both heavy exposure examples and skips previously earned records', () => {
    expect(simulateRunExposure(7,legacyHeavy)).toMatchObject({daily:{qi:15,stones:7},total:{qi:109,stones:24}})
    expect(simulateRunExposure(120,legacyHeavy)).toMatchObject({
      daily:{qi:1676,stones:837},milestones:{qi:1100,stones:216}
    })
    expect(simulateRunExposure(7,legacyHeavy,new Set([3,7])).milestones.qi).toBe(75)
    expect(milestoneReward(legacyHeavy.milestones[7]!,true)).toEqual({qi:275,stones:56,essence:125,contribution:94})
  })

  it('scales calibrated realm-percentage presets and preserves fixed schema defaults', () => {
    expect(severityPreset('heavy')).toMatchObject({
      qi_unit:'bp',essence_scaled:true,growth_rate:1.028,cap_mult:5,
      daily:{qi:50,stones:2,essence:2,contribution:0},loss_qi:3000,loss_stones:180,wound_points:25,crisis_heart:3
    })
    expect(severityPreset('medium')).toMatchObject({
      qi_unit:'bp',essence_scaled:true,growth_rate:1.028,cap_mult:5,
      daily:{qi:30,stones:1,essence:1,contribution:0},crisis:{qi:350,stones:12},loss_qi:1800,loss_stones:110,wound_points:15,crisis_heart:2
    })
    expect(severityPreset('light')).toMatchObject({
      qi_unit:'bp',essence_scaled:true,daily:{qi:15,stones:1,essence:1,contribution:0},loss_qi:1000,loss_stones:65,wound_points:10,crisis_heart:1
    })
    expect(legacyHeavy.qi_unit).toBe('fixed')
    expect(HabitRulesSchema.parse({...legacyHeavy,severity:'light'}).loss_qi).toBe(900)
  })

  it('rejects invalid rewards, dates, text and unknown fields', () => {
    const first=legacyHeavy.milestones[0]!
    for (const patch of [
      {milestones:[first,first]}, {milestones:[legacyHeavy.milestones[1],first]},
      {milestones:[{...first,reward:{}}]}, {milestones:[{...first,reward:{contribution:1}}]},
      {wound_hours:10}, {growth_rate:1.00001}, {extra:5}, {savings:{currency:'ZZZ'}}
    ]) expect(HabitRulesSchema.safeParse(patch).success).toBe(false)
    expect(HabitDraftSchema.safeParse({title:'ok',reasons:['\u062e\u0644\u0642']}).success).toBe(false)
    expect(HabitDraftSchema.safeParse({title:'a\nb'}).success).toBe(false)
    expect(VaultCommandSchema.safeParse({op:'claim',habitId:null,through:'2026-02-30T00:00:00Z',attest:true}).success).toBe(false)
  })

  it('delays increases and easier recovery while allowing later milestones and savings', () => {
    for (const patch of [{growth_rate:1.05},{record_bp:3000},{loss_stones:200},{wound_hours:36},
      {timer_minutes:5},{quest_minutes:50},{crisis_limit:3},{crisis_heart:5},{qi_unit:'bp' as const},{essence_scaled:true}]) {
      expect(isVaultChangeLoosening(legacyHeavy,{...legacyHeavy,...patch})).toBe(true)
    }
    const moved = (day:number) => ({...legacyHeavy,milestones:[{...legacyHeavy.milestones[0]!,day},...legacyHeavy.milestones.slice(1)]})
    expect(isVaultChangeLoosening(legacyHeavy,moved(2))).toBe(true)
    expect(isVaultChangeLoosening(legacyHeavy,moved(4))).toBe(false)
    expect(isVaultChangeLoosening(legacyHeavy,{...legacyHeavy,savings:{currency:'EGP',minorUnitsPerDay:10,minutesPerDay:2}})).toBe(false)
  })
})

describe('elapsed time and local dates', () => {
  it('earns equality and excludes later boundaries across DST', () => {
    const start='2026-03-07T12:00:00-05:00'
    const due=dueAtUtc(start,1)
    expect(due).toBe('2026-03-08T17:00:00.000Z')
    expect(completedDays(start,Date.parse(due)-1)).toBe(0)
    expect(completedDays(start,due)).toBe(1)
    expect(completedDays(start,dueAtUtc(start,7))).toBe(7)
  })

  it('uses 23-hour local dates, priority, live and completed runs', () => {
    const occurredAt='2026-03-09T12:00:00-04:00'
    const cal=buildCalendar({zone:'America/New_York',month:'2026-03',trackedAt:'2026-03-08T00:00:00-05:00',
      now:'2026-03-10T00:00:00-04:00',events:[{kind:'near',occurredAt},{kind:'relapse',occurredAt}]})
    expect(cal.days).toHaveLength(42)
    expect(cal.days.find(d=>d.date==='2026-03-09')?.state).toBe('relapse')
    expect(cal.cleanSeconds).toBe(23*3600)
    expect(cal.cleanRate).toBeCloseTo(2300/47)
    expect(cal.averageSeconds).toBe(35*3600)
    expect(cal.bestSeconds).toBe(35*3600)
    expect(cal.liveSeconds).toBe(12*3600)
  })

  it('rounds fractional savings only after summing the clean portions', () => {
    const trackedAt='2026-10-31T12:00:00-04:00'
    const cal=buildCalendar({zone:'America/New_York',month:'2026-11',trackedAt,
      now:'2026-11-02T12:00:00-05:00',events:[],
      schedule:[{startsAt:trackedAt,savings:{currency:'EGP',minorUnitsPerDay:3,minutesPerDay:1}}]})
    expect(cal).toMatchObject({cleanSeconds:49*3600,cleanRate:100,savedMinor:6,savedMinutes:2,averageSeconds:null})
  })
})

it('protects the rank 8 floor without clamping stone debt', () => {
  expect(calculatePenalty(legacyHeavy,6480,50,6300,{kind:'relapse'})).toMatchObject({afterQi:6300,afterStones:-200,wound:25})
  expect(calculatePenalty(legacyHeavy,6480,50,6300,{kind:'near',percent:25,wound:true})).toMatchObject({lossQi:180,lossStones:63,wound:6.25})
  expect(calculatePenalty(legacyHeavy,6250,50,6300,{kind:'relapse'}).lossQi).toBe(0)
})
it('caps Heart grants and strain before clamping the score', () => {
  expect(applyDaoHeartModifiers({rawScorePct:95,todayIso:'2026-05-01',tribulationDebuff:10,
    tribulationDate:'2026-05-01',incenseBonus:5,incenseDate:'2026-05-01',floorPct:50,maxBonusPct:30,
    crisisHeartBonus:35,heartStrainPoints:50})).toMatchObject({effectiveScorePct:85,effectiveBonusPct:17.5})
})
