import type {
  AccountStateRow,
  ActiveSeclusionSnapshot,
  BundleOffer,
  ConnectorSource,
  LedgerKind,
  LedgerSource,
  PendingSettingChangeRow,
  QuarantineStatus,
  RealmDefinition,
  SettingsConfig,
  SyncRunStatus,
} from '@/domain/types';
import type { RealmProgressSnapshot } from '@/domain/realms';

export type AppTab = 'sanctum' | 'shop' | 'ledger' | 'settings';
export type AtlasState = 'expanded' | 'collapsed' | 'hidden';
export type NavPosition = 'bottom' | 'top';

export interface SeclusionBlockRow {
  block_key: string;
  source: 'toggl' | 'quarantine_late';
  settings_version_id: number;
  start_at: string;
  end_at: string;
  effective_date: string;
  active_seconds: number;
  excluded_gap_seconds: number;
  constituent_entry_ids: number[];
  base_qi: number;
  target_stones: number;
  is_frozen: boolean;
  is_active: boolean;
  updated_at: string;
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
  serverNow: string;
  authRequired?: boolean;
  todayIso: string;
  accountState: AccountStateRow;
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
  novelGateQuickState: {
    novelSlug: string;
    grandfatheredUntil: number;
    singleChapterCost: number;
    nextLockedChapter: number;
    unlockedCount: number;
    unlockedChapters: number[];
    bundles: BundleOffer[];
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
