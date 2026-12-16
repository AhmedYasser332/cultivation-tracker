import type { MohasbaActionRule, SettingsConfig } from './types';

export const BASE_QI_PER_MIN = 1.5;
export const BASE_STONES_PER_MIN = 1.0;

export const TOGGL_HARD_HOURLY_BUDGET = 12;
export const TOGGL_CRON_SOFT_BUDGET = 8;
export const MANUAL_SYNC_COOLDOWN_SECONDS = 120;
export const COOLING_OFF_HOURS = 24;

export const DEFAULT_TOGGL_PROJECT_WEIGHT = 1.0;

export const DEFAULT_MOHASBA_ACTION_RULE: MohasbaActionRule = {
  mode: 'OFF',
  base_qi: 0,
  base_stones: 0,
  dao_heart_enabled: false,
};

export const DEFAULT_SETTINGS_CONFIG: SettingsConfig = {
  account: {
    iana_timezone: 'Africa/Cairo',
    theme: 'starlight-paper',
    sound_enabled: false,
    sound_id: 'water_drop',
    sound_volume: 0.7,
    show_hijri_date: true,
  },
  toggl: {
    enabled: false,
    workspace_id: null,
    poll_interval_minutes: 15,
    micro_break_grace_minutes: 7,
    context_rule: 'same_project',
    quarantine_threshold_minutes: 360,
    stone_project_weight_cap: 1.25,
    project_weights: {},
    qi_brackets: [
      { start_min: 0, end_min: 30, mult: 0.7 },
      { start_min: 30, end_min: 60, mult: 1.3 },
      { start_min: 60, end_min: 120, mult: 1.9 },
      { start_min: 120, end_min: 180, mult: 2.5 },
      { start_min: 180, end_min: 240, mult: 3.2 },
      { start_min: 240, end_min: null, mult: 1.0 },
    ],
    stone_brackets: [
      { start_min: 0, end_min: 30, mult: 0.5 },
      { start_min: 30, end_min: 60, mult: 1.2 },
      { start_min: 60, end_min: 120, mult: 1.35 },
      { start_min: 120, end_min: 180, mult: 1.5 },
      { start_min: 180, end_min: 240, mult: 1.65 },
      { start_min: 240, end_min: null, mult: 0.8 },
    ],
  },
  timestripe: {
    enabled: false,
    space_ids: [],
    parse_timestripe_durations: false,
    fallback_qi_per_min: 1.5,
    fallback_stones_per_min: 1.0,
    horizon_bonuses: {
      day: { qi: 25, stones: 6 },
      week: { qi: 120, stones: 30 },
      month: { qi: 400, stones: 100 },
      quarter: { qi: 900, stones: 200 },
      year: { qi: 2000, stones: 400 },
      none: { qi: 20, stones: 5 },
    },
  },
  mohasba: {
    enabled: false,
    base_url: 'https://mohasba.medolingo.me',
    dao_heart_floor: 50,
    max_dao_heart_bonus_pct: 20,
    action_rules: {},
  },
  manual: {
    daily_stone_cap: 24,
  },
  novel_gate: {
    novel_slug: 'fantasy-simulator',
    grandfathered_until_chapter: 0,
    single_chapter_cost: 12,
    bundle_5_cost: 55,
    bundle_10_cost: 100,
  },
  progression: {
    realm_pacing_scale: 1.0,
    require_dao_heart_for_breakthrough: false,
    min_breakthrough_dao_heart: 60,
  },
};

export function cloneDefaultSettings(): SettingsConfig {
  return structuredClone(DEFAULT_SETTINGS_CONFIG);
}
