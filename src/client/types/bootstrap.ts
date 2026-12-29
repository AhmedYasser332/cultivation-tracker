import type {ActiveShopEffect,SessionOffer,TimedOffer} from '@/domain/shop/model'
import type {
  AccountStateRow,
  ActiveEffectsState,
  ActiveSeclusionSnapshot,
  BundleOffer,
  ConnectorSource,
  InnerWorldLandmarksMap,
  InnerWorldUnitMode,
  LedgerKind,
  LedgerSource,
  PendingSettingChangeRow,
  QuarantineStatus,
  RealmDefinition,
  SettingsConfig,
  SyncRunStatus,
  TribulationEvalStatus,
} from '@/domain/types';
import type { EffectiveDaoHeartSnapshot } from '@/domain/dao-heart';
import type { JourneyHeatmapDay, StaminaBadgeStatus } from '@/domain/gamification';
import type { DebtGateStatus } from '@/domain/i18n/ar';
import type {
  CosmicMetricsBucket,
  CultivatorCensusRow,
  FoundationEligibilityResult,
  InnerWorldPassives,
  ThreePathEquilibrium,
} from '@/domain/inner-world';
import type { PavilionItemStatus } from '@/domain/pavilion';
import type { RealmProgressSnapshot } from '@/domain/realms';
import type { SectMissionEvaluation, SectRankProgress } from '@/domain/sect';

export type AppTab = (typeof import('@/domain/shortcuts').APP_TABS)[number]['id'];
export type MotionMode = 'full' | 'system' | 'reduced';

export interface SeclusionBlockRow {
  projectName?: string|null;
  block_key: string;
  source: 'toggl' | 'quarantine_late';
  settings_version_id: number;
  start_at: string;
  end_at: string;
  effective_date: string;
  active_seconds: number;
  excluded_gap_seconds: number;
  constituent_entry_ids: number[];
  dao_heart_bonus_pct?: number;
  qi_multiplier?: number;
  inner_world_qi_bonus_pct?: number;
  inner_world_stone_bonus_pct?: number;
  elixir_qi_cap?: number | null;
  net_qi: number;
  net_stones: number;
  is_frozen: boolean;
  is_active: boolean;
  updated_at: string;
}

export interface BreakthroughChronicleRow {
  id: number;
  from_rank: number;
  to_rank: number;
  realm_name_ar: string;
  realm_name_en: string;
  tier: string;
  cumulative_qi_at: number;
  dao_heart_at: number;
  longest_block_sec_at: number;
  days_since_prev: number | null;
  metadata_json?: Record<string, unknown>;
  reached_at: string;
}

export interface InnerWorldUpgradeRow {
  id: number;
  action_kind: string;
  target_key: string;
  from_level: number;
  to_level: number;
  essence_cost: number;
  created_at: string;
}

export interface InnerWorldSnapshot {
  landmarks: InnerWorldLandmarksMap;
  fledglingColorLevel: number | null;
  immortalPotentialTier: number | null;
  preferredUnitMode: InnerWorldUnitMode;
  fledglingCeilingRank: number;
  immortalCeilingRank: number;
  foundationGatesEnabled: boolean;
  refineCostPerDeltaFledgling: number;
  refineCostPerDeltaImmortal: number;
  primary: CosmicMetricsBucket;
  cells: CosmicMetricsBucket & { awakened: number; ratioPct: number };
  total: CosmicMetricsBucket;
  passives: InnerWorldPassives;
  equilibrium: ThreePathEquilibrium;
  weather: {
    id: 'tribulation' | 'radiant' | 'calm' | 'turbulent';
    labelAr: string;
    tone: 'jade' | 'gold' | 'danger';
    descAr: string;
  };
  census: CultivatorCensusRow[];
  totalCultivators: number;
  eligibility: FoundationEligibilityResult;
  recentUpgrades: InnerWorldUpgradeRow[];
}

export interface TribulationEvaluationRow {
  eval_date: string;
  status: TribulationEvalStatus;
  required_minutes: number;
  actual_minutes: number;
  shortfall_ratio: number;
  ward_applied: boolean;
  qi_penalty: number;
  stone_penalty: number;
  dao_heart_debuff: number;
  evaluated_at: string;
}

export interface SectSnapshot {
  sectName: string;
  rank: SectRankProgress;
  missions: SectMissionEvaluation[];
  claimableCount: number;
  totalClaims: number;
}

export interface TribulationBootstrapStatus {
  enabled: boolean;
  dailyMinMinutes: number;
  todayActiveSeconds: number;
  isRestDayToday: boolean;
  hasLeaveTalismanToday: boolean;
  hasGraceDayToday?: boolean;
  gracePassesAvailable?: number;
  gracePassMaxBank?: number;
  innerDemonWardActive: boolean;
  steadfastWardActive?: boolean;
  pausedYesterdayByQuarantine: boolean;
  yesterdayEvaluation: TribulationEvaluationRow | null;
  recentEvaluations: TribulationEvaluationRow[];
}

export interface BehavioralBootstrapStatus {
  iceBreakerEnabled: boolean;
  iceBreakerMinMinutes: number;
  iceBreakerStones: number;
  heavyProjectMinWeight: number;
  iceBreakerEarnedToday: boolean;
  debtWarmupClaimedToday: boolean;
  todayActiveSeconds: number;
  gracePassesAvailable: number;
  gracePassMaxBank: number;
  hasGraceDayToday: boolean;
  isRestDayToday: boolean;
  debtStatus: DebtGateStatus;
}

export interface SyncRunRow {
  id: number;
  source: ConnectorSource;
  trigger: 'cron' | 'manual';
  status: SyncRunStatus;
  started_at: string;
  finished_at: string | null;
  items_processed: number;
  qi_delta: number;
  stone_delta: number;
  error_code: string | null;
  error_message?: string | null;
  error_detail?: string | null;
}

export interface CustomRewardRow {
  id: string;
  title: string;
  description: string;
  cost_stones: number;
  cooldown_minutes: number;
  last_redeemed_at: string | null;
  is_archived: boolean;
  created_at: string;
}

export interface ConnectorSummaryRow {
  source: ConnectorSource;
  masked_hint: string | null;
  status: 'connected' | 'needs_reconnect' | 'disabled';
  updated_at: string;
}

export interface TogglProjectRow {
  toggl_project_id: number;
  workspace_id: number;
  name: string;
  color: string | null;
  active: boolean;
  synced_at: string;
}

export interface MohasbaCatalogPeriod {
  id: string;
  title?: string;
  name?: string;
  side?: 'TIME_BOUND' | 'DAILY_GROUP' | string;
  sort_order?: number;
  archived_at?: string | null;
}

export interface MohasbaCatalogAction {
  id: string;
  title?: string;
  label_ar?: string;
  name?: string;
  period_id?: string | null;
  sort_order?: number;
  archived_at?: string | null;
  supports_percentage?: boolean;
  analytics_role?: string;
  category?: string;
  default_category?: string;
}

export interface MohasbaCatalogRow {
  id: 1;
  periods_json?: MohasbaCatalogPeriod[];
  actions_json: MohasbaCatalogAction[];
  fetched_at: string;
}

export interface QuarantineRow {
  toggl_entry_id: number;
  workspace_id: number;
  project_id: number | null;
  description: string;
  start_at: string;
  raw_stop_at: string;
  raw_duration_sec: number;
  status: QuarantineStatus;
  capped_duration_sec: number | null;
  resolved_at: string | null;
  created_at: string;
}

export interface LedgerProjectRef {
  project_id: number;
  name: string;
  color: string | null;
}

export interface LedgerFeedItem {
  id: number;
  entry_type: 'ledger' | 'audit';
  // Ledger fields
  source?: LedgerSource;
  kind?: LedgerKind;
  effective_date?: string;
  title?: string;
  qi_delta?: number;
  stone_delta?: number;
  credit_delta?: number;
  essence_delta?: number; contribution_delta?: number; committed_delta?: number;
  metadata_json?: Record<string, unknown>;
  is_voided?: boolean;
  duration_seconds?: number | null;
  projects?: LedgerProjectRef[];
  // Audit fields
  event_type?: string;
  summary?: string;
  details_json?: Record<string, unknown>;
  created_at: string;
}

export interface BootstrapSnapshot {
  wave3?: Partial<import('@/domain/shop/model').Hints>;
  effectiveScore?:number; effectiveBonusPct?:number;
  availableContribution?:number; equippedAura?:string|null; effectsRevision?:number; shopRevision?:number;
  bottleneckBonusQi?:number; bottleneckHeartReduction?:number; sessionOffer?:SessionOffer|null; timedOffer?:TimedOffer|null;
  inventoryCount?:number; activeShopEffects?:ActiveShopEffect[];
  graceMinutes?:number; baseMicroBreakGraceMinutes?:number; graceByDate?:Record<string,number>;
  sealPendingHint?:boolean; sealWhisperDue?:boolean; heartStrainPoints?:number;
  densityBonusBp?:number; landmarkDiscountBp?:number; foundationDiscountBp?:number; weeklyAcceleratorMinutes?:number;
  serverNow: string;
  authRequired?: boolean;
  todayIso: string;
  accountState: AccountStateRow;
  effectiveDaoHeart?: EffectiveDaoHeartSnapshot;
  activeEffects?: ActiveEffectsState;
  todayPavilionFlags?: {
    hasLeaveTalismanToday: boolean;
    hasExtendedSandglassToday: boolean;
    hasBountyScrollToday: boolean;
  };
  realmProgress: RealmProgressSnapshot;
  settings: SettingsConfig;
  settingsVersion: number;
  pendingCoolingOff: PendingSettingChangeRow[];
  realms: RealmDefinition[];
  todayBlocks: SeclusionBlockRow[];
  last7dBlocks: SeclusionBlockRow[];
  manualStonesUsedToday: number;
  personalBests: {
    verifiedTogglSeconds: number;
    overallSeconds: number;
  };
  activeSeclusion: ActiveSeclusionSnapshot | null;
  pendingQuarantineCount: number;
  sectSnapshot?: SectSnapshot;
  pavilionCatalog?: PavilionItemStatus[];
  journeyHeatmap?: JourneyHeatmapDay[];
  staminaBadges?: StaminaBadgeStatus[];
  breakthroughChronicle?: BreakthroughChronicleRow[];
  tribulationStatus?: TribulationBootstrapStatus;
  behavioralStatus?: BehavioralBootstrapStatus;
  innerWorld?: InnerWorldSnapshot;
  novelGateQuickState: {
    novelSlug: string;
    grandfatheredUntil: number;
    singleChapterCost: number;
    nextLockedChapter: number;
    unlockedCount: number;
    unlockedChapters: number[];
    bundles: BundleOffer[];
    debtStatus?: DebtGateStatus;
  };
  syncStatus: {
    lastSyncedAt: string | null;
    bySource: Record<ConnectorSource, string | null>;
    togglBudgetUsed: number;
    togglBudgetLimit: number;
    togglNextAvailableAt: string | null;
    recentRuns: SyncRunRow[];
  };
  customRewards: CustomRewardRow[];
  connectorsSummary: ConnectorSummaryRow[];
  togglProjects: TogglProjectRow[];
  mohasbaCatalog: MohasbaCatalogRow | null;
}
