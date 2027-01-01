import { z } from 'zod';
import { addDaysIso, formatIsoDateInTimezone } from './dao-heart';
import {
  DEFAULT_INNER_WORLD_CONFIG,
  DEFAULT_PAVILION_CONFIG,
  DEFAULT_SECT_CONFIG,
  DEFAULT_TRIBULATION_CONFIG,
} from './defaults';
import type { SeclusionBracket } from './types';

export const SETTINGS_BOUNDS = {
  poll_interval_minutes: { min: 10, max: 60 },
  stone_project_weight_cap: { min: 0.1, max: 5 },
  project_weights: { min: 0, max: 5 },
  micro_break_grace_minutes: { min: 0, max: 15 },
  quarantine_threshold_minutes: { min: 60, max: 1440 },
} as const;

export const MANUAL_ENTRY_BOUNDS = {
  duration_minutes: { min: 5, max: 1440 },
  project_weight: { min: 0.1, max: 5 },
  qi: { min: 0, max: 50_000 },
  stones: { min: 0, max: 500 },
} as const;

export const INNER_WORLD_LANDMARK_IDS = [
  'sanctuary_gardens',
  'spirit_vein_nexus',
  'astral_law_observatory',
  'soul_anchor_pavilion',
  'cellular_star_net',
  'law_equilibrium_dome',
] as const;

export const PAVILION_ITEM_IDS = [
  'qi_gathering_pill',
  'meridian_elixir',
  'bottleneck_pill',
  'heart_calming_incense',
  'seclusion_leave_talisman',
  'inner_demon_ward',
  'extended_sandglass',
  'sect_bounty_scroll',
  'world_essence_crystal',
  'dao_title_seal',
] as const;

export const THEME_IDS = [
  'starlight-paper',
  'jade-horizon',
  'crimson-ink',
  'amber-dusk',
  'celadon-mist',
  'obsidian-jade',
  'midnight-astrum',
  'crimson-forge',
  'pine-monastery',
  'monochrome-scroll',
  'warm-parchment',
  'frost-lotus',
] as const;

export const NATURAL_SOUND_IDS = [
  'water_drop',
  'cave_drops',
  'pebble_tap',
  'soft_wood',
  'paper_rustle',
  'mountain_stream',
  'rain_leaves',
] as const;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const FORBIDDEN_MAP_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function isValidCalendarIsoDate(value: string): boolean {
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const probe = new Date(Date.UTC(y, mo - 1, d));
  return (
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() + 1 === mo &&
    probe.getUTCDate() === d
  );
}

export function isHttpsUrl(value: string): boolean {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

export function isValidIanaTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function validateContiguousBrackets(brackets: readonly SeclusionBracket[]): boolean {
  if (brackets.length === 0) return false;
  if (brackets[0]!.start_min !== 0) return false;

  for (let i = 0; i < brackets.length; i += 1) {
    const b = brackets[i]!;
    if (b.mult < 0 || b.mult > 20) return false;
    if (i < brackets.length - 1) {
      if (b.end_min === null || b.end_min <= b.start_min) return false;
      if (brackets[i + 1]!.start_min !== b.end_min) return false;
    } else if (b.end_min !== null) {
      return false;
    }
  }
  return true;
}

const SeclusionBracketSchema = z.object({
  start_min: z.number().int().min(0),
  end_min: z.number().int().positive().nullable(),
  mult: z.number().min(0).max(20),
});

const HorizonBonusSchema = z.object({
  qi: z.number().int().min(0).max(50_000),
  stones: z.number().int().min(0).max(5_000),
});

const MohasbaActionRuleSchema = z.object({
  mode: z.enum(['OFF', 'DAO_HEART_ONLY', 'QI_ONLY', 'QI_AND_STONES']),
  base_qi: z.number().int().min(0).max(10_000),
  base_stones: z.number().int().min(0).max(1_000),
  dao_heart_enabled: z.boolean(),
});

const SectConfigSchema = z
  .object({
    name: z.string().trim().min(1).max(80).default(DEFAULT_SECT_CONFIG.name),
    heavy_project_min_weight: z
      .number()
      .min(0.5)
      .max(5)
      .default(DEFAULT_SECT_CONFIG.heavy_project_min_weight),
    daily_qi_bonus: z.number().int().min(0).max(500).default(DEFAULT_SECT_CONFIG.daily_qi_bonus),
    daily_stones_reward: z.number().int().min(0).max(50).default(DEFAULT_SECT_CONFIG.daily_stones_reward),
    daily_essence_reward: z.number().int().min(0).max(500).default(DEFAULT_SECT_CONFIG.daily_essence_reward),
    daily_contribution_reward: z
      .number()
      .int()
      .min(0)
      .max(500)
      .default(DEFAULT_SECT_CONFIG.daily_contribution_reward),
    weekly_qi_bonus: z.number().int().min(0).max(2000).default(DEFAULT_SECT_CONFIG.weekly_qi_bonus),
    weekly_stones_reward: z.number().int().min(0).max(200).default(DEFAULT_SECT_CONFIG.weekly_stones_reward),
    weekly_essence_reward: z.number().int().min(0).max(2000).default(DEFAULT_SECT_CONFIG.weekly_essence_reward),
    weekly_contribution_reward: z
      .number()
      .int()
      .min(0)
      .max(2000)
      .default(DEFAULT_SECT_CONFIG.weekly_contribution_reward),
  })
  .default(DEFAULT_SECT_CONFIG);

const TribulationConfigSchema = z
  .object({
    enabled: z.boolean().default(DEFAULT_TRIBULATION_CONFIG.enabled),
    daily_min_minutes: z.number().int().min(15).max(480).default(DEFAULT_TRIBULATION_CONFIG.daily_min_minutes),
    rest_days: z
      .array(z.number().int().min(0).max(6))
      .max(6)
      .transform((arr) => Array.from(new Set(arr)).sort((a, b) => a - b))
      .default(DEFAULT_TRIBULATION_CONFIG.rest_days),
    max_stone_penalty: z.number().int().min(0).max(200).default(DEFAULT_TRIBULATION_CONFIG.max_stone_penalty),
    max_qi_penalty: z.number().int().min(0).max(1500).default(DEFAULT_TRIBULATION_CONFIG.max_qi_penalty),
    max_dao_heart_debuff: z.number().int().min(0).max(30).default(DEFAULT_TRIBULATION_CONFIG.max_dao_heart_debuff),
    grace_pass_max_bank: z.number().int().min(1).max(5).default(DEFAULT_TRIBULATION_CONFIG.grace_pass_max_bank),
  })
  .default(DEFAULT_TRIBULATION_CONFIG);

const PavilionItemOverrideSchema = z.object({
  enabled: z.boolean().default(true),
  cost_stones: z.number().int().min(1).max(10_000),
});

const PAVILION_ITEM_ID_SET = new Set<string>(PAVILION_ITEM_IDS);

const PavilionConfigSchema = z
  .object({
    enabled: z.boolean().default(DEFAULT_PAVILION_CONFIG.enabled),
    meridian_elixir_qi_cap: z
      .number()
      .int()
      .min(50)
      .max(2000)
      .default(DEFAULT_PAVILION_CONFIG.meridian_elixir_qi_cap),
    items: z
      .record(
        z.string().refine((k) => PAVILION_ITEM_ID_SET.has(k), 'Unknown pavilion item id'),
        PavilionItemOverrideSchema
      )
      .default({}),
  })
  .default(DEFAULT_PAVILION_CONFIG);

const InnerWorldFoundationThresholdsSchema = z
  .object({
    fledgling_pb_minutes_for_max: z
      .number()
      .int()
      .min(60)
      .max(480)
      .default(DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_pb_minutes_for_max),
    fledgling_two_hour_blocks_for_max: z
      .number()
      .int()
      .min(2)
      .max(100)
      .default(DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_two_hour_blocks_for_max),
    fledgling_dao_heart_avg_for_max: z
      .number()
      .min(50)
      .max(100)
      .default(DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_dao_heart_avg_for_max),
    fledgling_landmark_levels_for_max: z
      .number()
      .int()
      .min(1)
      .max(30)
      .default(DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_landmark_levels_for_max),
    fledgling_surplus_qi_bonus: z
      .number()
      .int()
      .min(0)
      .max(50_000)
      .default(DEFAULT_INNER_WORLD_CONFIG.foundation.fledgling_surplus_qi_bonus),
    immortal_pb_minutes_for_max: z
      .number()
      .int()
      .min(60)
      .max(480)
      .default(DEFAULT_INNER_WORLD_CONFIG.foundation.immortal_pb_minutes_for_max),
    immortal_dao_heart_avg_for_max: z
      .number()
      .min(50)
      .max(100)
      .default(DEFAULT_INNER_WORLD_CONFIG.foundation.immortal_dao_heart_avg_for_max),
    immortal_landmark_levels_for_max: z
      .number()
      .int()
      .min(1)
      .max(30)
      .default(DEFAULT_INNER_WORLD_CONFIG.foundation.immortal_landmark_levels_for_max),
  })
  .default(DEFAULT_INNER_WORLD_CONFIG.foundation);

const InnerWorldConfigSchema = z
  .object({
    foundation_gates_enabled: z.boolean().default(DEFAULT_INNER_WORLD_CONFIG.foundation_gates_enabled),
    refine_cost_per_delta_fledgling: z
      .number()
      .int()
      .min(10)
      .max(5000)
      .default(DEFAULT_INNER_WORLD_CONFIG.refine_cost_per_delta_fledgling),
    refine_cost_per_delta_immortal: z
      .number()
      .int()
      .min(10)
      .max(10_000)
      .default(DEFAULT_INNER_WORLD_CONFIG.refine_cost_per_delta_immortal),
    foundation: InnerWorldFoundationThresholdsSchema,
  })
  .default(DEFAULT_INNER_WORLD_CONFIG);

export const SettingsConfigSchema = z.object({
  account: z.object({
    iana_timezone: z.string().min(1).refine(isValidIanaTimezone, 'Invalid IANA timezone'),
    theme: z.enum(THEME_IDS),
    sound_enabled: z.boolean(),
    sound_id: z.enum(NATURAL_SOUND_IDS),
    sound_volume: z.number().min(0).max(1),
    show_hijri_date: z.boolean(),
  }),
  toggl: z.object({
    enabled: z.boolean(),
    workspace_id: z.number().int().positive().nullable(),
    poll_interval_minutes: z.number().int().min(SETTINGS_BOUNDS.poll_interval_minutes.min).max(SETTINGS_BOUNDS.poll_interval_minutes.max),
    micro_break_grace_minutes: z.number().int().min(SETTINGS_BOUNDS.micro_break_grace_minutes.min).max(SETTINGS_BOUNDS.micro_break_grace_minutes.max),
    context_rule: z.enum(['same_project', 'any_eligible_project']),
    quarantine_threshold_minutes: z.number().int().min(SETTINGS_BOUNDS.quarantine_threshold_minutes.min).max(SETTINGS_BOUNDS.quarantine_threshold_minutes.max),
    stone_project_weight_cap: z.number().min(SETTINGS_BOUNDS.stone_project_weight_cap.min).max(SETTINGS_BOUNDS.stone_project_weight_cap.max),
    project_weights: z
      .record(z.string().regex(/^\d+$/, 'Toggl project_id must be numeric'),
        z.number().min(SETTINGS_BOUNDS.project_weights.min).max(SETTINGS_BOUNDS.project_weights.max)),
    qi_brackets: z
      .array(SeclusionBracketSchema)
      .min(1)
      .max(12)
      .refine(validateContiguousBrackets, 'qi_brackets must be contiguous [0, ..., null)'),
    stone_brackets: z
      .array(SeclusionBracketSchema)
      .min(1)
      .max(12)
      .refine(validateContiguousBrackets, 'stone_brackets must be contiguous [0, ..., null)'),
    ice_breaker_enabled: z.boolean().default(true),
    ice_breaker_min_minutes: z.number().int().min(5).max(90).default(25),
    ice_breaker_stones: z.number().int().min(0).max(100).default(15),
  }),
  timestripe: z.object({
    enabled: z.boolean(),
    space_ids: z
      .array(z.string().trim().min(1))
      .max(25)
      .transform((ids) => Array.from(new Set(ids))),
    parse_timestripe_durations: z.boolean(),
    fallback_qi_per_min: z.number().min(0).max(20),
    fallback_stones_per_min: z.number().min(0).max(10),
    horizon_bonuses: z.object({
      day: HorizonBonusSchema,
      week: HorizonBonusSchema,
      month: HorizonBonusSchema,
      quarter: HorizonBonusSchema,
      year: HorizonBonusSchema,
      none: HorizonBonusSchema,
    }),
  }),
  mohasba: z.object({
    enabled: z.boolean(),
    base_url: z.string().url().refine(isHttpsUrl, 'mohasba.base_url must use https:'),
    dao_heart_floor: z.number().min(0).max(99),
    max_dao_heart_bonus_pct: z.number().min(0).max(20),
    action_rules: z
      .record(
        z.string().min(1).refine((k) => !FORBIDDEN_MAP_KEYS.has(k), 'Forbidden action key'),
        MohasbaActionRuleSchema
      ),
  }),
  manual: z.object({
    daily_stone_cap: z.number().int().min(0).max(500),
  }),
  novel_gate: z.object({
    novel_slug: z.string().min(1).max(64),
    grandfathered_until_chapter: z.number().int().min(0).max(100_000),
    single_chapter_cost: z.number().int().min(1).max(1000),
    bundle_5_cost: z.number().int().min(1).max(5000),
    bundle_10_cost: z.number().int().min(1).max(10000),
    debt_enabled: z.boolean().default(true),
    debt_max_total: z.number().int().min(0).max(2000).default(240),
    debt_daily_limit: z.number().int().min(0).max(500).default(80),
    debt_surcharge_pct: z.number().int().min(0).max(100).default(20),
    debt_warmup_minutes: z.number().int().min(5).max(180).default(30),
  }),
  progression: z.object({
    realm_pacing_scale: z.number().min(0.5).max(3.0),
    require_dao_heart_for_breakthrough: z.boolean(),
    min_breakthrough_dao_heart: z.number().min(1).max(100),
  }),
  sect: SectConfigSchema,
  tribulation: TribulationConfigSchema,
  pavilion: PavilionConfigSchema,
  inner_world: InnerWorldConfigSchema,
});

const versionNumber = z.number().int().min(1);
export const SaveSettingsRequestSchema = z.object({
  expectedVersion: versionNumber.optional(),
  // Existing theme picker and backup imports use the longer field name.
  expectedSettingsVersion: versionNumber.optional(),
  finalizeGate: z.boolean().optional(),
  config: SettingsConfigSchema,
}).refine(v => (v.expectedVersion === undefined) !== (v.expectedSettingsVersion === undefined))
  .transform(({ expectedVersion, expectedSettingsVersion, ...rest }) => ({
    ...rest, expectedVersion: expectedVersion ?? expectedSettingsVersion!,
  }));

export const ManualFocusEntrySchema = z.object({
  mode: z.literal('focus'),
  effective_date: z.string().refine(isValidCalendarIsoDate, 'Expected valid calendar YYYY-MM-DD'),
  duration_minutes: z.number().int().min(MANUAL_ENTRY_BOUNDS.duration_minutes.min).max(MANUAL_ENTRY_BOUNDS.duration_minutes.max),
  project_weight: z.number().min(MANUAL_ENTRY_BOUNDS.project_weight.min).max(MANUAL_ENTRY_BOUNDS.project_weight.max).default(1.0),
  title: z.string().trim().min(1).max(160),
  note: z.string().trim().max(500).optional().default(''),
});

export const ManualMilestoneEntrySchema = z.object({
  mode: z.literal('milestone'),
  effective_date: z.string().refine(isValidCalendarIsoDate, 'Expected valid calendar YYYY-MM-DD'),
  title: z.string().trim().min(1).max(160),
  qi: z.number().int().min(MANUAL_ENTRY_BOUNDS.qi.min).max(MANUAL_ENTRY_BOUNDS.qi.max),
  stones: z.number().int().min(MANUAL_ENTRY_BOUNDS.stones.min).max(MANUAL_ENTRY_BOUNDS.stones.max),
  note: z.string().trim().max(500).optional().default(''),
});

export const ManualEntryRequestSchema = z.discriminatedUnion('mode', [
  ManualFocusEntrySchema,
  ManualMilestoneEntrySchema,
]);

export function evaluateManualDatePolicy(
  effectiveDate: string,
  nowMs: number,
  ianaTimezone: string
): { valid: boolean; stoneEligible: boolean; todayIso: string; yesterdayIso: string } {
  const todayIso = formatIsoDateInTimezone(nowMs, ianaTimezone);
  const yesterdayIso = addDaysIso(todayIso, -1);

  if (!isValidCalendarIsoDate(effectiveDate) || effectiveDate > todayIso) {
    return { valid: false, stoneEligible: false, todayIso, yesterdayIso };
  }

  const stoneEligible = effectiveDate === todayIso || effectiveDate === yesterdayIso;
  return { valid: true, stoneEligible, todayIso, yesterdayIso };
}

export const QuarantineResolveRequestSchema = z.object({
  action: z.enum(['approve', 'cap', 'dismiss']),
  expectedStatus: z.literal('pending'),
  cappedDurationMinutes: z.number().int().min(1).max(1440).optional(),
});

export const CustomRewardCreateSchema = z.object({
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(400).optional().default(''),
  cost_stones: z.number().int().min(1).max(100_000),
  cooldown_minutes: z.number().int().min(0).max(43_200).optional().default(0),
});

export const CustomRewardPatchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().max(400).optional(),
  cost_stones: z.number().int().min(1).max(100_000).optional(),
  cooldown_minutes: z.number().int().min(0).max(43_200).optional(),
  is_archived: z.boolean().optional(),
});

export const BreakthroughRequestSchema = z.strictObject({
  expectedRank: z.number().int().min(1).max(39),
  claimAll: z.boolean().optional().default(false),
});

export const PurchaseBundleRequestSchema = z.strictObject({
  bundleId: z.enum(['pack_1', 'pack_5', 'pack_10']),
});

export const ChapterAgreementSchema = z.strictObject({
  expectedPaymentMethod: z.enum(['credit', 'stones', 'debt']),
  maxStoneCharge: z.number().int().nonnegative(),
  allowDebt: z.boolean(),
});
export type ChapterAgreement = z.infer<typeof ChapterAgreementSchema>;

export const SectClaimMissionRequestSchema = z.strictObject({
  expectedClaimKey: z.string().regex(/^(daily:\d{4}-\d{2}-\d{2}|weekly:\d{4}-W\d{2}):[a-z_]{1,64}$/),
  missionId: z.string().trim().min(1).max(64),
  periodType: z.enum(['daily', 'weekly']),
});

export const PavilionBuyRequestSchema = z.strictObject({
  itemId: z.enum(PAVILION_ITEM_IDS),
});

export const DaoTitleUpdateSchema = z.object({
  title: z.string().trim().max(40).nullable(),
});

export const InnerWorldUpgradeRequestSchema = z.object({
  landmarkId: z.enum(INNER_WORLD_LANDMARK_IDS),
  expectedLevel: z.number().int().min(0).max(5),
  expectedCost: z.number().int().positive().max(2147483647),
});

export const InnerWorldRefineFoundationRequestSchema = z.object({
  gate: z.enum(['fledgling', 'immortal']),
  targetLevel: z.number().int().min(2).max(9),
});

export const InnerWorldPreferencesRequestSchema = z.object({
  preferredUnitMode: z.enum(['cosmic', 'scientific']),
});

export const RealmDefinitionSchema = z.object({
  rank: z.number().int().min(1).max(39),
  tier: z.string().trim().min(1).max(60),
  name_en: z.string().trim().min(1).max(100),
  name_ar: z.string().trim().min(1).max(100),
  base_qi_threshold: z.number().int().min(0),
  lore_summary: z.string().trim().min(1).max(400),
  breakthrough_sign: z.string().trim().min(1).max(300),
});

const BackupBase = z.strictObject({
  schema_version: z.literal(1).default(1),
  exported_at: z.string().min(1),
  account_state: z
    .object({
      current_realm_rank: z.number().int().min(1).max(39),
      cumulative_qi: z.number().int(),
      stone_balance: z.number().int(),
      credit_balance: z.number().int(),
      gate_initialized: z.boolean(),
      settings_version: z.number().int().min(1),
    })
    .passthrough(),
  realm_definitions: z.array(RealmDefinitionSchema).length(39),
  settings_versions: z.array(z.record(z.string(), z.unknown())).min(1),
  pending_settings_changes: z.array(z.record(z.string(), z.unknown())),
  ledger_entries: z.array(z.record(z.string(), z.unknown())),
  voided_manual_entries: z.array(z.record(z.string(), z.unknown())),
  seclusion_blocks: z.array(z.record(z.string(), z.unknown())),
  toggl_quarantine: z.array(z.record(z.string(), z.unknown())),
  toggl_raw_entries_cache: z.array(z.record(z.string(), z.unknown())),
  timestripe_goals_state: z.array(z.record(z.string(), z.unknown())),
  mohasba_sync_state: z.array(z.record(z.string(), z.unknown())),
  custom_rewards: z.array(z.record(z.string(), z.unknown())),
  unlocked_chapters: z.array(z.record(z.string(), z.unknown())),
  audit_log: z.array(z.record(z.string(), z.unknown())),
  sect_mission_claims: z.array(z.record(z.string(), z.unknown())).optional().default([]),
  breakthrough_chronicle: z.array(z.record(z.string(), z.unknown())).optional().default([]),
  tribulation_evaluations: z.array(z.record(z.string(), z.unknown())).optional().default([]),
  pavilion_purchases: z.array(z.record(z.string(), z.unknown())).optional().default([]),
  inner_world_state: z.record(z.string(), z.unknown()).nullable().optional().default(null),
  inner_world_upgrades: z.array(z.record(z.string(), z.unknown())).optional().default([]),
});

const rows = z.array(z.record(z.string(), z.unknown()));
const mark = z.int().nonnegative();
export const BackupV1Schema = BackupBase.extend({ format_version: z.literal(1).optional() });
export const BackupV2Schema = BackupBase.extend({
  format_version: z.literal(2),
  factory_release: z.literal('wave3-r1'),
  account_state: BackupBase.shape.account_state.extend({
    world_essence: mark, sect_contribution: mark, sect_committed: mark, shop_locked: z.boolean(),
    shop_lock_revision: mark.positive(), shop_revision: mark.positive(), effects_revision: mark.positive(),
    grace_passes_available: mark, grace_pass_last_refill_week: z.string().nullable(),
    grace_pass_weekly_bonus_week: z.string().nullable(),
  }),
  ledger_entries: z.array(z.looseObject({
    id: z.int().positive(), essence_delta: z.int(), contribution_delta: mark, committed_delta: mark,
  })),
  pending_settings_changes: rows.refine(list => list.every(x => !String(x.setting_key).startsWith('pavilion.items.'))),
  grace_day_activations: rows, shop_items: rows, shop_versions: rows, shop_orders: rows,
  shop_inventory: rows.optional().default([]),
  shop_effects: rows, shop_unlocks: rows, shop_pending: rows, shop_qadaa: rows, wave3_focus_proof: rows,
  sect_mission_claims: rows, breakthrough_chronicle: rows, tribulation_evaluations: rows,
  pavilion_purchases: rows, inner_world_state: z.record(z.string(), z.unknown()).nullable(), inner_world_upgrades: rows,
  idempotency_keys: z.array(z.strictObject({
    key: z.string().min(8).max(128), request_params_hash: z.string().min(1),
    response_status: z.int().min(200).max(299), response_body: z.record(z.string(), z.unknown()),
    created_at: z.iso.datetime({ offset: true }), expires_at: z.literal('infinity'),
    route: z.enum(['/api/shop/buy','/api/shop/use','/api/shop/catalog','/api/shop/aura','/api/sect/missions/claim',
      '/api/breakthrough','/api/backup/restore','/api/shop/purchase','/api/shop/pavilion/buy',
      '/api/shop/custom','/api/shop/custom/edit','/api/shop/custom/redeem','/api/shop/custom/archive']),
  })),
  high_water: z.strictObject({
    settings_versions: mark, ledger_entries: mark, audit_log: mark, breakthrough_chronicle: mark,
    pavilion_purchases: mark, inner_world_upgrades: mark,
  }),
});
export const BackupDocumentSchema = z.union([BackupV1Schema, BackupV2Schema]);
