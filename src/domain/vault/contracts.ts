import { z } from 'zod'
import { BackupV2Schema } from '../validation'
import { HabitDraftSchema, HabitRulesSchema, privateText } from './rules'

const id = z.uuid()
const instant = z.iso.datetime({ offset: true }).refine((s) => {
  const m = /([+-])([0-9]{2}):([0-9]{2})$/.exec(s)
  return Number.isFinite(Date.parse(s)) && (s.endsWith('Z') || (!!m && Number(m[3]) < 60 && Number(m[2]) * 60 + Number(m[3]) <= 840))
})
const rev = z.int().positive()
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const target = z.union([id, z.literal('covenant')])
const trigger = z.enum(['late', 'bored', 'stress', 'alone', 'scroll', 'study', 'other'])
const mood = z.enum(['calm', 'tired', 'anxious', 'sad', 'angry', 'other'])
const base = { habitId: id, expectedRev: rev }
const event = {
  ...base,
  occurredAt: instant,
  offsetMinutes: z.int().min(-840).max(840),
  trigger,
  mood,
  note: z.string().max(2000).regex(/^[^\p{Cc}\p{Cf}]*$/u).optional(),
}
export const PenaltySchema = z.discriminatedUnion('kind', [
  z.strictObject({ ...event, kind: z.literal('relapse') }),
  z.strictObject({ ...event, kind: z.literal('near'), percent: z.int().min(1).max(100), wound: z.boolean() }),
])
export const PenaltyBatchItemsSchema = z
  .array(PenaltySchema)
  .min(1)
  .max(20)
  .refine((items) => new Set(items.map((i) => i.habitId)).size === items.length, {
    message: 'DUPLICATE_HABIT_IN_BATCH',
  })

export const EventDeleteInputSchema = z.strictObject({
  eventId: id,
  expectedRev: rev,
})

const editEventBase = {
  eventId: id,
  expectedRev: rev,
  occurredAt: instant,
  offsetMinutes: z.int().min(-840).max(840),
}
export const EventEditInputSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...editEventBase,
    kind: z.literal('relapse'),
    trigger,
    mood,
    note: z.string().max(2000).regex(/^[^\p{Cc}\p{Cf}]*$/u).optional(),
  }),
  z.strictObject({
    ...editEventBase,
    kind: z.literal('near'),
    percent: z.int().min(1).max(100),
    wound: z.boolean(),
    trigger,
    mood,
    note: z.string().max(2000).regex(/^[^\p{Cc}\p{Cf}]*$/u).optional(),
  }),
  z.strictObject({
    ...editEventBase,
    kind: z.literal('offline_resist'),
  }),
])

export const TrackedAtInputSchema = z.strictObject({
  habitId: id,
  expectedRev: rev,
  trackedAt: instant,
  offsetMinutes: z.int().min(-840).max(840),
})
const cursor = z.string().max(100).refine((s) => z.tuple([instant, id]).safeParse(s.split('|')).success)

const historyKind = z.enum([
  'daily', 'minor', 'major', 'near', 'relapse', 'resist', 'offline_resist', 'redemption', 'salve',
])

export const VaultViewModeSchema = z.enum(['cards', 'grid', 'compact', 'minimal'])
export type VaultViewMode = z.infer<typeof VaultViewModeSchema>

export const VaultQuerySchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.enum(['snapshot', 'touch']) }),
  z.strictObject({ op: z.literal('preview'), value: PenaltySchema }),
  z.strictObject({ op: z.literal('previewBatch'), items: PenaltyBatchItemsSchema }),
  z.strictObject({ op: z.literal('previewEventDelete'), eventId: id, expectedRev: rev }),
  z.strictObject({ op: z.literal('previewEventEdit'), value: EventEditInputSchema }),
  z.strictObject({ op: z.literal('previewTrackedAt'), value: TrackedAtInputSchema }),
  z.strictObject({ op: z.literal('month'), habitId: id, month: z.string().regex(/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/) }),
  z.strictObject({
    op: z.literal('history'),
    habitId: id.nullable().optional(),
    cursor: cursor.optional(),
    limit: z.int().min(1).max(100).optional(),
    dayLimit: z.int().min(1).max(60).optional(),
    dayCursor: z.iso.date().optional(),
    includeBuckets: z.boolean().optional(),
    day: z.iso.date().optional(),
    dateFrom: z.iso.date().optional(),
    dateTo: z.iso.date().optional(),
    kinds: z.array(historyKind).max(12).optional(),
    status: z.enum(['all', 'claimed', 'pending', 'voided']).optional(),
    search: z.string().max(120).optional(),
  }),
])

export const VaultCommandSchema = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('create'), value: HabitDraftSchema }),
  z.strictObject({ op: z.literal('edit'), ...base, value: HabitDraftSchema }),
  z.strictObject({ op: z.literal('archive'), ...base }),
  z.strictObject({ op: z.literal('preferences'), expectedRev: rev, covenant: z.boolean(), whisper: z.boolean() }),
  z.strictObject({
    op: z.literal('layout'),
    viewMode: VaultViewModeSchema.optional(),
    habitOrder: z.array(id).max(200).optional(),
  }).refine((v) => v.viewMode !== undefined || v.habitOrder !== undefined, { message: 'EMPTY_LAYOUT' }),
  z.strictObject({ op: z.literal('cancel'), target, expectedRev: rev }),
  z.strictObject({ op: z.literal('claim'), habitId: id.nullable(), through: instant, attest: z.literal(true) }),
  z.strictObject({ op: z.literal('penalty'), value: PenaltySchema, digest }),
  z.strictObject({ op: z.literal('penaltyBatch'), items: PenaltyBatchItemsSchema, digest }),
  z.strictObject({ op: z.literal('deleteEvent'), eventId: id, expectedRev: rev, digest }),
  z.strictObject({ op: z.literal('editEvent'), value: EventEditInputSchema, digest }),
  z.strictObject({ op: z.literal('setTrackedAt'), value: TrackedAtInputSchema, digest }),
  z.strictObject({ op: z.literal('start'), habitId: id }),
  z.strictObject({ op: z.enum(['finish', 'cancelTimer']), crisisId: id }),
  z.strictObject({ op: z.literal('resisted'), habitId: id, occurredAt: instant, attest: z.literal(true) }),
])

const rows = z.array(z.record(z.string(), z.unknown()))
export const PairedArchiveSchema = z.strictObject({
  format: z.literal(2),
  public: BackupV2Schema,
  private: z.strictObject({
    preferences: rows.length(1),
    habits: z.array(z.looseObject({ id, title: privateText(100), reasons: z.array(privateText(200)).max(20) })),
    rules: z.array(z.looseObject({ habit_id: id, config: HabitRulesSchema })),
    milestones: rows,
    pending: rows,
    streaks: rows,
    events: rows,
    crises: rows,
    wounds: rows,
    buckets: rows,
    offsets: rows,
    bucket_settlements: rows,
    offset_apps: rows,
    adjustments: rows.optional().default([]),
    receipts: rows,
  }),
})

const n = z.int().nonnegative()
const vector = z.strictObject({ qi: n, stones: n, essence: n, contribution: n })
const signed = z.int()
const signedVector = z.strictObject({ qi: signed, stones: signed, essence: signed, contribution: signed })
const delta = z.strictObject({ qi: signed, stones: signed, credits: signed, essence: signed, contribution: signed, committed: signed })
const time = instant.nullable()
const metric = z.number().nonnegative()
const crisis = z.strictObject({ id, startedAt: instant, dueAt: instant, state: z.literal('running') })
const card = HabitDraftSchema.safeExtend({
  id,
  revision: rev,
  zone: z.string(),
  trackedAt: instant.optional(),
  archivedAt: time,
  streakStartedAt: instant,
  pending: vector,
  oldestDueAt: time,
  bestSeconds: metric,
  liveSeconds: metric.nullable(),
  averageSeconds: metric.nullable(),
  cleanSeconds: metric,
  monthCleanSeconds: metric,
  cleanRate: metric.nullable(),
  savedMinor: n.nullable(),
  savedMinutes: n.nullable(),
  crisis: crisis.nullable(),
})

const lastRelapse = z.strictObject({
  eventId: id,
  habitId: id,
  habitTitle: z.string(),
  kind: z.enum(['relapse', 'near']),
  occurredAt: instant,
  zone: z.string(),
  trigger: trigger.nullable(),
  mood: mood.nullable(),
  note: z.string().nullable(),
})

const scaling = z.strictObject({
  rank: z.int().min(1).max(39),
  realmNameAr: z.string(),
  realmGap: z.int().positive(),
  nextRealmGap: z.int().positive(),
  iwLevels: n,
})

const snapshot = z.strictObject({
  serverNow: instant,
  todayIso: z.iso.date(),
  habits: z.array(card),
  covenant: z.boolean(),
  whisper: z.boolean(),
  viewMode: VaultViewModeSchema.optional().default('cards'),
  habitOrder: z.array(id).optional().default([]),
  revision: rev,
  pending: z.array(z.strictObject({ target, dueAt: instant })),
  wound: metric,
  lastRelapse: lastRelapse.nullable().optional().default(null),
  scaling: scaling.optional().default({ rank: 1, realmNameAr: '', realmGap: 2500, nextRealmGap: 2700, iwLevels: 0 }),
})

const preview = z.strictObject({
  digest,
  loss: delta,
  reversal: delta,
  configured: vector,
  scaled: vector,
  floorQi: n,
  carry: vector,
  reopened: vector,
  voided: vector,
  afterQi: signed,
  afterStones: signed,
  wound: metric,
  expiresAt: time,
  questUntil: time,
  newStart: instant,
})

const batchPreview = z.strictObject({
  digest,
  items: z.array(z.strictObject({
    habitId: id,
    revision: rev,
    preview,
  })),
  combined: z.strictObject({
    totalLossQi: signed,
    totalLossStones: signed,
    totalReversalQi: signed,
    totalReversalStones: signed,
    totalReversalEssence: signed,
    totalWound: metric,
    afterQi: signed,
    afterStones: signed,
    floorQi: n,
  }),
})

const eventDeletePreview = z.strictObject({
  eventId: id,
  habitId: id,
  kind: z.enum(['relapse', 'near', 'resist', 'offline_resist']),
  refund: vector,
  clawback: vector,
  netDelta: signedVector,
  afterQi: signed,
  afterStones: signed,
  woundRemoved: metric,
  mergedStreak: z.boolean(),
  digest,
})

const eventEditPreview = z.strictObject({
  eventId: id,
  habitId: id,
  metadataOnly: z.boolean(),
  netDelta: signedVector,
  afterQi: signed,
  afterStones: signed,
  wound: metric,
  expiresAt: time,
  questUntil: time,
  salvesPreserved: n,
  digest,
})

const trackedAtPreview = z.strictObject({
  habitId: id,
  oldTrackedAt: instant,
  newTrackedAt: instant,
  netDelta: signedVector,
  pendingDelta: signedVector,
  afterQi: signed,
  afterStones: signed,
  digest,
})

const edit = z.strictObject({ rev, target, state: z.enum(['applied', 'pending', 'mixed']), dueAt: time })
const completion = z.strictObject({
  state: z.enum(['completed', 'cancelled']),
  credited: z.boolean(),
  paid: vector,
  heart: n,
  remainingThisWeek: n,
})
export const changedPreview = z.union([
  z.strictObject({ error: z.literal('PREVIEW_CHANGED'), preview, revision: rev }),
  z.strictObject({ error: z.literal('PREVIEW_CHANGED'), preview: batchPreview, revisions: z.record(id, rev) }),
  z.strictObject({ error: z.literal('PREVIEW_CHANGED'), preview: eventDeletePreview, revision: rev }),
  z.strictObject({ error: z.literal('PREVIEW_CHANGED'), preview: eventEditPreview, revision: rev }),
  z.strictObject({ error: z.literal('PREVIEW_CHANGED'), preview: trackedAtPreview, revision: rev }),
])

const pricingInfo = z.looseObject({
  rank: z.number().optional(),
  realmNameAr: z.string().optional(),
  realmGap: z.number().optional(),
  iwLevels: z.number().optional(),
  qiUnit: z.string().optional(),
  qiRaw: z.number().optional(),
  essenceScaled: z.boolean().optional(),
  essenceBase: z.number().optional(),
  mult: z.number().optional(),
  recordBp: z.number().optional(),
  percent: z.number().optional(),
}).nullable().optional()

const vaultBreakthrough = z.strictObject({
  id: z.int(),
  fromRank: z.int(),
  toRank: z.int(),
  realmNameAr: z.string(),
  reachedAt: instant,
  localDay: z.iso.date(),
  fromGap: z.int().nullable(),
  toGap: z.int().nullable(),
})

export const VaultResults = {
  open: z.strictObject({ expiresAt: instant, serverNow: instant }),
  close: z.strictObject({ closed: z.literal(true) }),
  touch: z.strictObject({ expiresAt: instant }),
  snapshot,
  preview,
  previewBatch: batchPreview,
  previewEventDelete: eventDeletePreview,
  previewEventEdit: eventEditPreview,
  previewTrackedAt: trackedAtPreview,
  month: z.strictObject({
    stats: card,
    days: z.array(z.strictObject({
      date: z.iso.date(),
      state: z.enum(['blank', 'future', 'relapse', 'near', 'resisted', 'clean']),
      provisional: z.boolean(),
      counts: z.strictObject({ relapse: n, near: n, resisted: n }),
    })).length(42),
  }),
  history: z.strictObject({
    events: z.array(z.strictObject({
      id,
      habitId: id.optional(),
      habitTitle: z.string().optional(),
      kind: z.enum(['near', 'relapse', 'resist', 'offline_resist', 'redemption', 'salve']),
      occurredAt: instant,
      trigger: trigger.nullable(),
      mood: mood.nullable(),
      note: z.string().nullable(),
      percent: z.int().min(1).max(100).nullable().optional(),
      woundPoints: metric.optional(),
      woundEnabled: z.boolean().optional(),
      delta: z.union([delta, vector]).nullable(),
      reversal: z.union([delta, vector]).nullable().optional(),
      pricing: pricingInfo,
    })),
    runs: z.array(z.strictObject({
      id,
      habitId: id.optional(),
      habitTitle: z.string().optional(),
      start: instant,
      end: time,
    })),
    buckets: z.array(z.strictObject({
      id,
      habitId: id,
      habitTitle: z.string().optional(),
      runId: id,
      day: rev,
      dueAt: instant,
      kind: z.enum(['daily', 'minor', 'major']),
      payout: vector,
      record: z.boolean(),
      ruleRev: rev,
      claimedAt: time,
      voidedAt: time,
      pricing: pricingInfo,
      settled: z.strictObject({
        minted: vector,
        reversedByEventId: id.nullable(),
      }).nullable().optional(),
      offsetApplied: vector.optional(),
    })),
    breakthroughs: z.array(vaultBreakthrough).optional().default([]),
    nextCursor: cursor.nullable(),
    nextDayCursor: z.iso.date().nullable().optional().default(null),
  }),
  create: edit,
  edit,
  archive: edit,
  preferences: edit,
  layout: z.strictObject({ viewMode: VaultViewModeSchema, habitOrder: z.array(id) }),
  cancel: edit,
  claim: z.strictObject({ paid: vector, bucketCount: n, appliedOffsets: vector }),
  penalty: z.strictObject({ applied: preview, revision: rev }),
  penaltyBatch: z.strictObject({ applied: batchPreview, revisions: z.record(id, rev) }),
  deleteEvent: z.strictObject({ applied: eventDeletePreview, revision: rev }),
  editEvent: z.strictObject({ applied: eventEditPreview, revision: rev, eventId: id }),
  setTrackedAt: z.strictObject({ applied: trackedAtPreview, revision: rev }),
  start: crisis.extend({ serverNow: instant }),
  finish: completion,
  cancelTimer: completion,
  resisted: completion,
  restore: z.strictObject({ restored: z.literal(true) }),
}

export type VaultQuery = z.infer<typeof VaultQuerySchema>
export type VaultCommand = z.infer<typeof VaultCommandSchema>
export type VaultSnapshot = z.infer<typeof snapshot>
export type HabitCard = z.infer<typeof card>
export type LastRelapse = z.infer<typeof lastRelapse>
export type Penalty = z.infer<typeof PenaltySchema>
export type Preview = z.infer<typeof preview>
export type BatchPreview = z.infer<typeof batchPreview>
export type EventDeletePreview = z.infer<typeof eventDeletePreview>
export type EventEditPreview = z.infer<typeof eventEditPreview>
export type TrackedAtPreview = z.infer<typeof trackedAtPreview>
export type EventEditInput = z.infer<typeof EventEditInputSchema>
export type PairedArchive = z.infer<typeof PairedArchiveSchema>
export type VaultHistoryResult = z.infer<typeof VaultResults.history>
export type VaultBreakthrough = z.infer<typeof vaultBreakthrough>
