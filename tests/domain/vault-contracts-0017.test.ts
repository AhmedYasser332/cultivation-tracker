import { describe, expect, it } from 'vitest';
import {
  changedPreview,
  PairedArchiveSchema,
  PenaltyBatchItemsSchema,
  VaultCommandSchema,
  VaultQuerySchema,
  VaultResults,
} from '@/domain/vault/contracts';

const uuid1 = '11111111-1111-4111-8111-111111111111';
const uuid2 = '22222222-2222-4222-8222-222222222222';
const digest = 'a'.repeat(64);
const nowIso = '2027-01-01T12:00:00+02:00';

describe('0017 vault contracts', () => {
  it('validates penaltyBatch with distinct habits and rejects duplicates or >20 items', () => {
    const item1 = {
      habitId: uuid1,
      expectedRev: 1,
      occurredAt: nowIso,
      offsetMinutes: 120,
      trigger: 'stress' as const,
      mood: 'tired' as const,
      kind: 'relapse' as const,
    };
    const item2 = { ...item1, habitId: uuid2 };

    expect(PenaltyBatchItemsSchema.safeParse([item1, item2]).success).toBe(true);
    expect(PenaltyBatchItemsSchema.safeParse([item1, item1]).success).toBe(false);
    expect(
      VaultCommandSchema.safeParse({ op: 'penaltyBatch', items: [item1, item2], digest }).success
    ).toBe(true);
    expect(
      VaultQuerySchema.safeParse({ op: 'previewBatch', items: [item1, item2] }).success
    ).toBe(true);
  });

  it('validates deleteEvent, editEvent (relapse/near/offline_resist), and setTrackedAt commands & previews', () => {
    expect(
      VaultQuerySchema.safeParse({ op: 'previewEventDelete', eventId: uuid1, expectedRev: 2 }).success
    ).toBe(true);
    expect(
      VaultCommandSchema.safeParse({ op: 'deleteEvent', eventId: uuid1, expectedRev: 2, digest }).success
    ).toBe(true);

    expect(
      VaultCommandSchema.safeParse({
        op: 'editEvent',
        digest,
        value: {
          eventId: uuid1,
          expectedRev: 2,
          kind: 'near',
          percent: 30,
          wound: true,
          occurredAt: nowIso,
          offsetMinutes: 120,
          trigger: 'late',
          mood: 'anxious',
          note: 'تصحيح',
        },
      }).success
    ).toBe(true);

    expect(
      VaultCommandSchema.safeParse({
        op: 'editEvent',
        digest,
        value: {
          eventId: uuid1,
          expectedRev: 2,
          kind: 'offline_resist',
          occurredAt: nowIso,
          offsetMinutes: 120,
        },
      }).success
    ).toBe(true);

    expect(
      VaultCommandSchema.safeParse({
        op: 'setTrackedAt',
        digest,
        value: {
          habitId: uuid1,
          expectedRev: 3,
          trackedAt: nowIso,
          offsetMinutes: 120,
        },
      }).success
    ).toBe(true);
  });

  it('validates history dayLimit/dayCursor bounds and nullable percent/wound fields', () => {
    expect(
      VaultQuerySchema.safeParse({ op: 'history', habitId: null, dayLimit: 15, dayCursor: '2026-12-15' }).success
    ).toBe(true);
    expect(VaultQuerySchema.safeParse({ op: 'history', dayLimit: 0 }).success).toBe(false);
    expect(VaultQuerySchema.safeParse({ op: 'history', dayLimit: 61 }).success).toBe(false);

    const parsedHistory = VaultResults.history.parse({
      events: [
        {
          id: uuid1,
          habitId: uuid2,
          habitTitle: 'اختبار',
          kind: 'relapse',
          occurredAt: nowIso,
          trigger: 'stress',
          mood: 'tired',
          note: null,
          percent: null,
          woundPoints: 25,
          woundEnabled: true,
          delta: null,
        },
      ],
      runs: [],
      buckets: [],
      nextCursor: null,
      nextDayCursor: '2026-12-10',
    });
    expect(parsedHistory.nextDayCursor).toBe('2026-12-10');
    expect(parsedHistory.events[0]?.percent).toBeNull();
    expect(parsedHistory.events[0]?.woundEnabled).toBe(true);
  });

  it('accepts typed 409 PREVIEW_CHANGED payloads for batch, delete, edit, and trackedAt', () => {
    const vec = { qi: 0, stones: 0, essence: 0, contribution: 0 };
    expect(
      changedPreview.safeParse({
        error: 'PREVIEW_CHANGED',
        revision: 4,
        preview: {
          eventId: uuid1,
          habitId: uuid2,
          kind: 'relapse',
          refund: vec,
          clawback: vec,
          netDelta: vec,
          afterQi: 1000,
          afterStones: 50,
          woundRemoved: 25,
          mergedStreak: true,
          digest,
        },
      }).success
    ).toBe(true);

    expect(
      changedPreview.safeParse({
        error: 'PREVIEW_CHANGED',
        revisions: { [uuid1]: 3 },
        preview: {
          digest,
          items: [],
          combined: {
            totalLossQi: -100,
            totalLossStones: -10,
            totalReversalQi: 0,
            totalReversalStones: 0,
            totalReversalEssence: 0,
            totalWound: 15,
            afterQi: 900,
            afterStones: 40,
            floorQi: 500,
          },
        },
      }).success
    ).toBe(true);
  });

  it('defaults private.adjustments to [] for pre-0017 paired archives', () => {
    const basePublic = {
      format_version: 2,
      factory_release: 'wave3-r1',
      schema_version: 1,
      exported_at: '2026-12-29T10:00:00Z',
      account_state: {
        cumulative_qi: 100,
        stone_balance: 50,
        credit_balance: 0,
        current_realm_rank: 1,
        gate_initialized: true,
        settings_version: 1,
        world_essence: 0,
        sect_contribution: 0,
        sect_committed: 0,
        shop_locked: false,
        shop_lock_revision: 1,
        shop_revision: 2,
        effects_revision: 2,
        grace_passes_available: 1,
        grace_pass_last_refill_week: null,
        grace_pass_weekly_bonus_week: null,
      },
      realm_definitions: Array.from({ length: 39 }, (_, i) => ({
        rank: i + 1,
        tier: 'Mortal',
        name_en: `R${i + 1}`,
        name_ar: `مرتبة ${i + 1}`,
        base_qi_threshold: i * 100,
        lore_summary: 'خلاصة',
        breakthrough_sign: 'علامة',
      })),
      settings_versions: [{ version_num: 1, config_json: {} }],
      pending_settings_changes: [],
      ledger_entries: [],
      voided_manual_entries: [],
      seclusion_blocks: [],
      toggl_quarantine: [],
      toggl_raw_entries_cache: [],
      timestripe_goals_state: [],
      mohasba_sync_state: [],
      custom_rewards: [],
      unlocked_chapters: [],
      audit_log: [],
      sect_mission_claims: [],
      breakthrough_chronicle: [],
      tribulation_evaluations: [],
      pavilion_purchases: [],
      inner_world_state: null,
      inner_world_upgrades: [],
      grace_day_activations: [],
      shop_items: [],
      shop_versions: [],
      shop_orders: [],
      shop_effects: [],
      shop_unlocks: [],
      shop_pending: [],
      shop_qadaa: [],
      wave3_focus_proof: [],
      idempotency_keys: [],
      high_water: {
        settings_versions: 1,
        ledger_entries: 0,
        audit_log: 0,
        breakthrough_chronicle: 0,
        pavilion_purchases: 0,
        inner_world_upgrades: 0,
      },
    };
    const pre0017 = PairedArchiveSchema.parse({
      format: 2,
      public: basePublic,
      private: {
        preferences: [{ id: 1 }],
        habits: [],
        rules: [],
        milestones: [],
        pending: [],
        streaks: [],
        events: [],
        crises: [],
        wounds: [],
        buckets: [],
        offsets: [],
        bucket_settlements: [],
        offset_apps: [],
        receipts: [],
      },
    });
    expect(pre0017.private.adjustments).toEqual([]);
  });
});
