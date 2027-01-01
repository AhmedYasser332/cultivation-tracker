import type { LedgerKind, LedgerSource } from './types';

export interface LedgerProjectRef {
  project_id: number;
  name: string;
  color: string | null;
}

export interface LedgerFeedItem {
  id: number;
  entry_type: 'ledger' | 'audit';
  source?: LedgerSource;
  kind?: LedgerKind;
  effective_date?: string;
  external_id?: string | null;
  title?: string;
  qi_delta?: number;
  stone_delta?: number;
  credit_delta?: number;
  essence_delta?: number;
  contribution_delta?: number;
  committed_delta?: number;
  metadata_json?: Record<string, unknown>;
  is_voided?: boolean;
  duration_seconds?: number | null;
  projects?: LedgerProjectRef[];
  event_type?: string;
  summary?: string;
  details_json?: Record<string, unknown>;
  created_at: string;
}

export interface LedgerBreakthroughBanner {
  id: number;
  from_rank: number;
  to_rank: number;
  realm_name_ar: string;
  realm_name_en: string;
  tier: string;
  reached_at: string;
  local_date: string;
  from_gap: number;
  to_gap: number;
  gap_change_pct: number;
  cumulative_qi_at: number;
}

export interface LedgerDaySummary {
  effective_date: string;
  qi_in: number;
  qi_out: number;
  qi_net: number;
  stones_in: number;
  stones_out: number;
  stones_net: number;
  credits_net: number;
  essence_net: number;
  contribution_net: number;
  focus_seconds: number;
  entry_count: number;
  prev_day_date: string | null;
  prev_day_qi_net: number | null;
  qi_delta_pct_vs_prev: number | null;
  has_breakthrough: boolean;
}

export interface LedgerPeriodTotals {
  qi_in: number;
  qi_out: number;
  qi_net: number;
  stones_in: number;
  stones_out: number;
  stones_net: number;
  credits_net: number;
  essence_net: number;
  contribution_net: number;
  focus_seconds: number;
  entry_count: number;
  day_count: number;
  breakthrough_count: number;
}

export interface LedgerFeedResponse {
  items: LedgerFeedItem[];
  breakthroughs: LedgerBreakthroughBanner[];
  daySummaries: LedgerDaySummary[];
  periodTotals: LedgerPeriodTotals;
  availableProjects: LedgerProjectRef[];
  nextCursor: string | null;
}
