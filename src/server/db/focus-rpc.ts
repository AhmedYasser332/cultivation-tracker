import {callRpc, type RpcStatusBody} from './caller'
export const focusRpc = {
  reserveTogglBudget: (params: {
    caller: 'cron' | 'manual_sync' | 'test_connection' | 'refresh_projects';
    endpoint: string;
    limit: number;
  }) =>
    callRpc<{ allowed: boolean; log_id?: number; used: number; limit: number; retry_after_seconds: number }>(
      'rpc_reserve_toggl_budget',
      { p_caller: params.caller, p_endpoint: params.endpoint, p_limit: params.limit }
    ),

  acquireSyncLock: (lockKey: string, ownerId: string, ttlSeconds = 300) =>
    callRpc<boolean>('rpc_acquire_sync_lock', {
      p_lock_key: lockKey,
      p_owner_id: ownerId,
      p_ttl_seconds: ttlSeconds,
    }),

  renewSyncLock: (lockKey: string, ownerId: string, ttlSeconds = 300) =>
    callRpc<boolean>('rpc_renew_sync_lock', {
      p_lock_key: lockKey,
      p_owner_id: ownerId,
      p_ttl_seconds: ttlSeconds,
    }),

  releaseSyncLock: (lockKey: string, ownerId: string) =>
    callRpc<void>('rpc_release_sync_lock', { p_lock_key: lockKey, p_owner_id: ownerId }),

  applyTogglSync: (params: {
    lockOwnerId: string;
    freezeBefore: string;
    quarantineUpserts: unknown[];
    currentOverThresholdIds: number[];
    reconcileFrom: string;
    rawEntriesCache: unknown[];
    activeEntryJson: unknown;
    candidateBlocks: unknown[];
    todayIso?: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_apply_toggl_sync', {
      p_lock_owner_id: params.lockOwnerId,
      p_freeze_before: params.freezeBefore,
      p_quarantine_upserts: params.quarantineUpserts,
      p_current_over_threshold_ids: params.currentOverThresholdIds,
      p_reconcile_from: params.reconcileFrom,
      p_raw_entries_cache: params.rawEntriesCache,
      p_active_entry_json: params.activeEntryJson,
      p_candidate_blocks: params.candidateBlocks,
      ...(params.todayIso ? { p_today_iso: params.todayIso } : {}),
    }),

  resolveQuarantine: (params: {
    entryId: number;
    action: 'approve' | 'cap' | 'dismiss';
    expectedStatus: string;
    cappedDurationSec: number | null;
    isLate: boolean;
    lockOwnerId: string | null;
    expectedCacheSyncedAt: string | null;
    freezeBefore: string | null;
    candidateBlocks: unknown[] | null;
    lateBlock: unknown | null;
    idemKey: string;
    route: string;
    paramsHash: string;
    todayIso?: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_resolve_quarantine', {
      p_entry_id: params.entryId,
      p_action: params.action,
      p_expected_status: params.expectedStatus,
      p_capped_duration_sec: params.cappedDurationSec,
      p_is_late: params.isLate,
      p_lock_owner_id: params.lockOwnerId,
      p_expected_cache_synced_at: params.expectedCacheSyncedAt,
      p_freeze_before: params.freezeBefore,
      p_candidate_blocks: params.candidateBlocks,
      p_late_block: params.lateBlock,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
      ...(params.todayIso ? { p_today_iso: params.todayIso } : {}),
    }),

  applyTimestripeSync: (params: {
    lockOwnerId: string;
    newSpaceBaselines: Record<string, string>;
    goalOps: unknown[];
  }) =>
    callRpc<RpcStatusBody>('rpc_apply_timestripe_sync', {
      p_lock_owner_id: params.lockOwnerId,
      p_new_space_baselines: params.newSpaceBaselines,
      p_goal_ops: params.goalOps,
    }),

  applyMohasbaSync: (params: {
    lockOwnerId: string;
    daoHeartScore: number;
    daoHeartBonusPct: number;
    catalogPeriods: unknown;
    catalogActions: unknown;
    catalogSettings: unknown;
    stateOps: unknown[];
    todayIso?: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_apply_mohasba_sync', {
      p_lock_owner_id: params.lockOwnerId,
      p_dao_heart_score: params.daoHeartScore,
      p_dao_heart_bonus_pct: params.daoHeartBonusPct,
      p_catalog_periods: params.catalogPeriods,
      p_catalog_actions: params.catalogActions,
      p_catalog_settings: params.catalogSettings,
      p_state_ops: params.stateOps,
      ...(params.todayIso ? { p_today_iso: params.todayIso } : {}),
    }),

};
