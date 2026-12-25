import type {
  ActiveEffectsState,
  InnerWorldConfig,
  MohasbaActionRule,
  PavilionConfig,
  SectConfig,
  SettingsConfig,
  TribulationConfig,
} from './types';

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

export const DEFAULT_SECT_CONFIG: SectConfig = {
  name: 'طائفة الجبل الهادئ',
  heavy_project_min_weight: 2.0,
  daily_qi_bonus: 25,
  daily_stones_reward: 0,
  daily_essence_reward: 30,
  daily_contribution_reward: 35,
  weekly_qi_bonus: 120,
  weekly_stones_reward: 10,
  weekly_essence_reward: 120,
  weekly_contribution_reward: 150,
};

export const DEFAULT_TRIBULATION_CONFIG: TribulationConfig = {
  enabled: true,
  daily_min_minutes: 120,
  rest_days: [5], // Friday default
  max_stone_penalty: 50,
  max_qi_penalty: 300,
  max_dao_heart_debuff: 15,
  grace_pass_max_bank: 2,
};

export const DEFAULT_PAVILION_CONFIG: PavilionConfig = {
  enabled: true,
  meridian_elixir_qi_cap: 250,
  items: {},
};

export const DEFAULT_INNER_WORLD_CONFIG: InnerWorldConfig = {
  foundation_gates_enabled: true,
  refine_cost_per_delta_fledgling: 150,
  refine_cost_per_delta_immortal: 250,
  foundation: {
    fledgling_pb_minutes_for_max: 180,
    fledgling_two_hour_blocks_for_max: 10,
    fledgling_dao_heart_avg_for_max: 82,
    fledgling_landmark_levels_for_max: 12,
    fledgling_surplus_qi_bonus: 1500,
    immortal_pb_minutes_for_max: 210,
    immortal_dao_heart_avg_for_max: 85,
    immortal_landmark_levels_for_max: 22,
  },
};

export const DEFAULT_ACTIVE_EFFECTS: ActiveEffectsState = {
  meridian_elixir_charges: 0,
  meridian_elixir_armed_at: null,
  bottleneck_pill_active: false,
  inner_demon_ward_active: false,
  dao_title_unlocked: false,
  equipped_dao_title: null,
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
      { start_min: 60, end_min: 90, mult: 1.75 },
      { start_min: 90, end_min: 120, mult: 2.05 },
      { start_min: 120, end_min: 150, mult: 2.35 },
      { start_min: 150, end_min: 180, mult: 2.65 },
      { start_min: 180, end_min: 210, mult: 3.0 },
      { start_min: 210, end_min: 240, mult: 3.4 },
      { start_min: 240, end_min: null, mult: 1.0 },
    ],
    stone_brackets: [
      { start_min: 0, end_min: 30, mult: 0.5 },
      { start_min: 30, end_min: 60, mult: 1.2 },
      { start_min: 60, end_min: 90, mult: 1.3 },
      { start_min: 90, end_min: 120, mult: 1.4 },
      { start_min: 120, end_min: 150, mult: 1.45 },
      { start_min: 150, end_min: 180, mult: 1.55 },
      { start_min: 180, end_min: 210, mult: 1.6 },
      { start_min: 210, end_min: 240, mult: 1.7 },
      { start_min: 240, end_min: null, mult: 0.8 },
    ],
    ice_breaker_enabled: true,
    ice_breaker_min_minutes: 25,
    ice_breaker_stones: 15,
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
    single_chapter_cost: 18,
    bundle_5_cost: 80,
    bundle_10_cost: 145,
    debt_enabled: true,
    debt_max_total: 240,
    debt_daily_limit: 80,
    debt_surcharge_pct: 20,
    debt_warmup_minutes: 30,
  },
  progression: {
    realm_pacing_scale: 1.0,
    require_dao_heart_for_breakthrough: false,
    min_breakthrough_dao_heart: 60,
  },
  sect: DEFAULT_SECT_CONFIG,
  tribulation: DEFAULT_TRIBULATION_CONFIG,
  pavilion: DEFAULT_PAVILION_CONFIG,
  inner_world: DEFAULT_INNER_WORLD_CONFIG,
};

export function cloneDefaultSettings(): SettingsConfig {
  return structuredClone(DEFAULT_SETTINGS_CONFIG);
}
