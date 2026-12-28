export type ThemeId =
  | 'starlight-paper'
  | 'jade-horizon'
  | 'crimson-ink'
  | 'amber-dusk'
  | 'celadon-mist'
  | 'obsidian-jade'
  | 'midnight-astrum'
  | 'crimson-forge'
  | 'pine-monastery'
  | 'monochrome-scroll'
  | 'warm-parchment'
  | 'frost-lotus';

export type NaturalSoundId =
  | 'water_drop'
  | 'cave_drops'
  | 'pebble_tap'
  | 'soft_wood'
  | 'paper_rustle'
  | 'mountain_stream'
  | 'rain_leaves';

export type SeclusionContextRule = 'same_project' | 'any_eligible_project';

export type TimestripeHorizon = 'day' | 'week' | 'month' | 'quarter' | 'year' | 'none';

export type MohasbaActionMode = 'OFF' | 'DAO_HEART_ONLY' | 'QI_ONLY' | 'QI_AND_STONES';

export type ConnectorSource = 'toggl' | 'timestripe' | 'mohasba';

export type LedgerSource =
  | 'toggl'
  | 'timestripe'
  | 'mohasba'
  | 'manual'
  | 'shop'
  | 'novel_gate'
  | 'quarantine'
  | 'sect'
  | 'tribulation';

export type LedgerKind =
  | 'earn'
  | 'reconcile_delta'
  | 'reconcile_reversal'
  | 'manual_void'
  | 'spend_stones'
  | 'buy_bundle'
  | 'unlock_chapter'
  | 'redeem_custom'
  | 'sect_mission'
  | 'buy_pavilion_item'
  | 'tribulation_penalty'
  | 'breakthrough_bonus'
  | 'ice_breaker_bonus'
  | 'debt_warmup_ticket'
  | 'progression_opening' | 'world_action' | 'shop_exchange' | 'inner_balance' | 'focus_adjustment';

export interface ProgressionDeltas {
  essence_delta: number;
  contribution_delta: number;
  committed_delta: number;
}

export type PavilionItemId =
  | 'qi_gathering_pill'
  | 'meridian_elixir'
  | 'bottleneck_pill'
  | 'heart_calming_incense'
  | 'seclusion_leave_talisman'
  | 'inner_demon_ward'
  | 'extended_sandglass'
  | 'sect_bounty_scroll'
  | 'world_essence_crystal'
  | 'dao_title_seal';

export type PavilionCategory = 'pills' | 'dao_protection' | 'relics' | 'inner_world';

export type TribulationEvalStatus =
  | 'passed'
  | 'exempt_rest_day'
  | 'exempt_talisman'
  | 'exempt_grace_day'
  | 'exempt_disabled'
  | 'penalized';

export type BundleId = 'pack_1' | 'pack_5' | 'pack_10';

export type QuarantineStatus = 'pending' | 'approved' | 'capped' | 'dismissed';

export type SyncRunStatus =
  | 'running'
  | 'ok'
  | 'partial'
  | 'error'
  | 'skipped_budget'
  | 'needs_reconnect';

export type ApiErrorCode =
  | 'UNAUTHORIZED'
  | 'SESSION_REVOKED'
  | 'CSRF_FORBIDDEN'
  | 'RATE_LIMITED'
  | 'VALIDATION_ERROR'
  | 'RECONCILIATION_DEBT'
  | 'DEBT_LIMIT_REACHED'
  | 'DEBT_DAILY_LIMIT_REACHED'
  | 'ALREADY_REST_DAY'
  | 'INSUFFICIENT_FUNDS'
  | 'INSUFFICIENT_QI'
  | 'IDEMPOTENCY_KEY_REQUIRED'
  | 'IDEMPOTENCY_KEY_REUSE_MISMATCH'
  | 'SETTINGS_VERSION_CONFLICT'
  | 'IMMUTABLE_GATE_FLAG'
  | 'TOGGL_BUDGET_EXHAUSTED'
  | 'COOLDOWN_ACTIVE'
  | 'RANK_CONFLICT'
  | 'DAO_HEART_TOO_LOW'
  | 'MAX_REALM_REACHED'
  | 'WORKSPACE_NOT_EMPTY'
  | 'IMPORT_BLOCKED'
  | 'ALREADY_VOIDED'
  | 'QUARANTINE_CONFLICT'
  | 'SYNC_IN_PROGRESS'
  | 'TOGGL_SYNC_REQUIRED'
  | 'GATE_UNAVAILABLE'
  | 'ALREADY_CLAIMED'
  | 'MISSION_NOT_COMPLETED'
  | 'RANK_LOCKED'
  | 'LIMIT_REACHED'
  | 'ALREADY_ACTIVE_TODAY'
  | 'ALREADY_UNLOCKED'
  | 'ITEM_DISABLED'
  | 'TITLE_LOCKED'
  | 'INSUFFICIENT_ESSENCE'
  | 'HORIZON_LOCKED'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

export interface SeclusionBracket {
  start_min: number;
  end_min: number | null;
  mult: number;
}

export interface HorizonBonus {
  qi: number;
  stones: number;
}

export interface MohasbaActionRule {
  mode: MohasbaActionMode;
  base_qi: number;
  base_stones: number;
  dao_heart_enabled: boolean;
}

export type InnerWorldLandmarkId =
  | 'sanctuary_gardens'
  | 'spirit_vein_nexus'
  | 'astral_law_observatory'
  | 'soul_anchor_pavilion'
  | 'cellular_star_net'
  | 'law_equilibrium_dome';

export type InnerWorldUnitMode = 'cosmic' | 'scientific';

export type InnerWorldLandmarksMap = Record<InnerWorldLandmarkId, number>;

export interface InnerWorldFoundationThresholds {
  fledgling_pb_minutes_for_max: number;
  fledgling_two_hour_blocks_for_max: number;
  fledgling_dao_heart_avg_for_max: number;
  fledgling_landmark_levels_for_max: number;
  fledgling_surplus_qi_bonus: number;
  immortal_pb_minutes_for_max: number;
  immortal_dao_heart_avg_for_max: number;
  immortal_landmark_levels_for_max: number;
}

export interface InnerWorldConfig {
  foundation_gates_enabled: boolean;
  refine_cost_per_delta_fledgling: number;
  refine_cost_per_delta_immortal: number;
  foundation: InnerWorldFoundationThresholds;
}

export interface SectConfig {
  name: string;
  heavy_project_min_weight: number;
  daily_qi_bonus: number;
  daily_stones_reward: number;
  daily_essence_reward: number;
  daily_contribution_reward: number;
  weekly_qi_bonus: number;
  weekly_stones_reward: number;
  weekly_essence_reward: number;
  weekly_contribution_reward: number;
}

export interface TribulationConfig {
  enabled: boolean;
  daily_min_minutes: number;
  rest_days: number[];
  max_stone_penalty: number;
  max_qi_penalty: number;
  max_dao_heart_debuff: number;
  grace_pass_max_bank: number;
}

export interface PavilionItemOverride {
  enabled: boolean;
  cost_stones: number;
}

export interface PavilionConfig {
  enabled: boolean;
  meridian_elixir_qi_cap: number;
  items: Partial<Record<PavilionItemId, PavilionItemOverride>>;
}

export interface ActiveEffectsState {
  meridian_elixir_charges: number;
  meridian_elixir_armed_at: string | null;
  bottleneck_pill_active: boolean;
  inner_demon_ward_active: boolean;
  dao_title_unlocked: boolean;
  equipped_dao_title: string | null;
}

export interface SettingsConfig {
  account: {
    iana_timezone: string;
    theme: ThemeId;
    sound_enabled: boolean;
    sound_id: NaturalSoundId;
    sound_volume: number;
    show_hijri_date: boolean;
  };
  toggl: {
    enabled: boolean;
    workspace_id: number | null;
    poll_interval_minutes: number;
    micro_break_grace_minutes: number;
    context_rule: SeclusionContextRule;
    quarantine_threshold_minutes: number;
    stone_project_weight_cap: number;
    project_weights: Record<string, number>;
    qi_brackets: SeclusionBracket[];
    stone_brackets: SeclusionBracket[];
    ice_breaker_enabled: boolean;
    ice_breaker_min_minutes: number;
    ice_breaker_stones: number;
  };
  timestripe: {
    enabled: boolean;
    space_ids: string[];
    parse_timestripe_durations: boolean;
    fallback_qi_per_min: number;
    fallback_stones_per_min: number;
    horizon_bonuses: Record<TimestripeHorizon, HorizonBonus>;
  };
  mohasba: {
    enabled: boolean;
    base_url: string;
    dao_heart_floor: number;
    max_dao_heart_bonus_pct: number;
    action_rules: Record<string, MohasbaActionRule>;
  };
  manual: {
    daily_stone_cap: number;
  };
  novel_gate: {
    novel_slug: string;
    grandfathered_until_chapter: number;
    single_chapter_cost: number;
    bundle_5_cost: number;
    bundle_10_cost: number;
    debt_enabled: boolean;
    debt_max_total: number;
    debt_daily_limit: number;
    debt_surcharge_pct: number;
    debt_warmup_minutes: number;
  };
  progression: {
    realm_pacing_scale: number;
    require_dao_heart_for_breakthrough: boolean;
    min_breakthrough_dao_heart: number;
  };
  sect: SectConfig;
  tribulation: TribulationConfig;
  pavilion: PavilionConfig;
  inner_world: InnerWorldConfig;
}

export interface RealmDefinition {
  rank: number;
  tier: string;
  name_en: string;
  name_ar: string;
  base_qi_threshold: number;
  lore_summary: string;
  breakthrough_sign: string;
}

export interface ActiveSeclusionSnapshot {
  toggl_entry_id: number;
  workspace_id: number;
  project_id: number | null;
  project_name: string | null;
  description: string;
  start_at: string;
}

export interface AccountStateRow {
  id: 1;
  current_realm_rank: number;
  cumulative_qi: number;
  stone_balance: number;
  credit_balance: number;
  gate_initialized: boolean;
  settings_version: number;
  dao_heart_score: number;
  dao_heart_bonus_pct: number;
  dao_heart_computed_at: string | null;
  toggl_baseline_connected_at: string | null;
  toggl_cache_synced_at: string | null;
  toggl_active_entry_json: ActiveSeclusionSnapshot | null;
  timestripe_space_baselines: Record<string, string>;
  mohasba_baseline_date: string | null;
  world_essence: number;
  sect_contribution: number;
  sect_committed: number;
  shop_locked: boolean;
  shop_revision: number;
  shop_lock_revision: number;
  effects_revision: number;
  tribulation_baseline_date: string | null;
  dao_heart_tribulation_debuff: number;
  dao_heart_tribulation_date: string | null;
  dao_heart_incense_bonus: number;
  dao_heart_incense_date: string | null;
  active_effects_json: Partial<ActiveEffectsState>;
  grace_passes_available?: number;
  grace_pass_last_refill_week?: string | null;
  grace_pass_weekly_bonus_week?: string | null;
  updated_at: string;
}

export interface PendingSettingChangeRow {
  setting_key: string;
  proposed_value: unknown;
  previous_value: unknown;
  reason: string;
  queued_at: string;
  effective_at: string;
}

export interface SettingsVersionRow {
  id: number;
  version_num: number;
  effective_from: string;
  config_json: SettingsConfig;
  change_summary: string | null;
  created_at: string;
}

export interface BundleOffer {
  id: BundleId;
  credits: number;
  cost_stones: number;
  per_chapter_cost: number;
  savings_pct: number;
}
