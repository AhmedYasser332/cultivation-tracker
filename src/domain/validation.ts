import { z } from 'zod';
import { addDaysIso, formatIsoDateInTimezone } from './dao-heart';
import type { SeclusionBracket } from './types';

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
    poll_interval_minutes: z.number().int().min(10).max(60),
    micro_break_grace_minutes: z.number().int().min(0).max(15),
    context_rule: z.enum(['same_project', 'any_eligible_project']),
    quarantine_threshold_minutes: z.number().int().min(60).max(1440),
    stone_project_weight_cap: z.number().min(0.1).max(5),
    project_weights: z
      .record(z.string().regex(/^\d+$/, 'Toggl project_id must be numeric'), z.number().min(0).max(5)),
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
  }),
  timestripe: z.object({
    enabled: z.boolean(),
    space_ids: z.array(z.string().min(1)).max(25),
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
    max_dao_heart_bonus_pct: z.number().min(0).max(50),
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
  }),
  progression: z.object({
    realm_pacing_scale: z.number().min(0.5).max(3.0),
    require_dao_heart_for_breakthrough: z.boolean(),
    min_breakthrough_dao_heart: z.number().min(1).max(100),
  }),
});

export const SaveSettingsRequestSchema = z.object({
  expectedSettingsVersion: z.number().int().min(1),
  finalizeGate: z.boolean().optional(),
  config: SettingsConfigSchema,
});

export const ManualFocusEntrySchema = z.object({
  mode: z.literal('focus'),
  effective_date: z.string().refine(isValidCalendarIsoDate, 'Expected valid calendar YYYY-MM-DD'),
  duration_minutes: z.number().int().min(5).max(1440),
  project_weight: z.number().min(0.1).max(5).default(1.0),
  title: z.string().trim().min(1).max(160),
  note: z.string().trim().max(500).optional().default(''),
});

export const ManualMilestoneEntrySchema = z.object({
  mode: z.literal('milestone'),
  effective_date: z.string().refine(isValidCalendarIsoDate, 'Expected valid calendar YYYY-MM-DD'),
  title: z.string().trim().min(1).max(160),
  qi: z.number().int().min(0).max(50_000),
  stones: z.number().int().min(0).max(500),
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

export const BreakthroughRequestSchema = z.object({
  expectedRank: z.number().int().min(1).max(39),
  claimAll: z.boolean().optional().default(false),
});

export const PurchaseBundleRequestSchema = z.object({
  bundleId: z.enum(['pack_1', 'pack_5', 'pack_10']),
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

export const BackupDocumentSchema = z.object({
  schema_version: z.literal(1),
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
});
