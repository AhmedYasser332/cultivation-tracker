import { getSupabaseAdmin } from '@/server/db/supabase';

export interface RpcStatusBody<T = Record<string, unknown>> {
  status: number;
  body: T;
}

async function callRpc<T>(fnName: string, args: Record<string, unknown> = {}): Promise<T> {
  const db = getSupabaseAdmin();
  const { data, error } = await db.rpc(fnName, args);
  if (error) {
    throw new Error(`RPC ${fnName} failed: ${error.message}`);
  }
  return data as T;
}

export const dbRpc = {
  syncOwnerPassword: (passwordHash: string) =>
    callRpc<{ changed: boolean; inserted: boolean; session_epoch: number }>('rpc_sync_owner_password', {
      p_password_hash: passwordHash,
    }),

  revokeAllSessions: () =>
    callRpc<{ session_epoch: number }>('rpc_revoke_all_sessions'),

  recordAuthFailure: (ipHash: string) =>
    callRpc<{ failed_attempts: number; locked_until: string | null; retry_after_seconds: number }>(
      'rpc_record_auth_failure',
      { p_ip_hash: ipHash }
    ),

  clearAuthFailures: (ipHash: string) =>
    callRpc<void>('rpc_clear_auth_failures', { p_ip_hash: ipHash }),

  saveConnectorSecretAndBaseline: (params: {
    source: 'toggl' | 'timestripe' | 'mohasba';
    ciphertext: string;
    iv: string;
    authTag: string;
    maskedHint: string;
    initialBaseline?: string | null;
  }) =>
    callRpc<{ ok: boolean; source: string }>('rpc_save_connector_secret_and_baseline', {
      p_source: params.source,
      p_ciphertext: params.ciphertext,
      p_iv: params.iv,
      p_auth_tag: params.authTag,
      p_masked_hint: params.maskedHint,
      p_initial_baseline: params.initialBaseline ?? null,
    }),

  promoteDueSettings: () => callRpc<number>('rpc_promote_due_settings'),

  saveSettings: (params: {
    expectedVersion: number;
    immediateConfig: unknown;
    queuedChanges: unknown[];
    cancelledKeys: string[];
    finalizeGate?: boolean;
    changeSummary?: string | null;
    isSettingsImport?: boolean;
  }) =>
    callRpc<RpcStatusBody>('rpc_save_settings', {
      p_expected_version: params.expectedVersion,
      p_immediate_config: params.immediateConfig,
      p_queued_changes: params.queuedChanges,
      p_cancelled_keys: params.cancelledKeys,
      p_finalize_gate: params.finalizeGate ?? false,
      p_change_summary: params.changeSummary ?? null,
      p_is_settings_import: params.isSettingsImport ?? false,
    }),

  cancelPendingSetting: (settingKey: string) =>
    callRpc<RpcStatusBody>('rpc_cancel_pending_setting', { p_setting_key: settingKey }),

  replaceRealms: (realms: unknown[]) =>
    callRpc<RpcStatusBody>('rpc_replace_realms', { p_realms_json: realms }),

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

  breakthrough: (expectedRank: number, claimAll = false, todayIso?: string) =>
    callRpc<RpcStatusBody>('rpc_breakthrough', {
      p_expected_rank: expectedRank,
      p_claim_all: claimAll,
      ...(todayIso ? { p_today_iso: todayIso } : {}),
    }),

  upgradeInnerWorldLandmark: (params: {
    landmarkId: string;
    todayIso: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_upgrade_inner_world_landmark', {
      p_landmark_id: params.landmarkId,
      p_today_iso: params.todayIso,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  refineFoundation: (params: {
    gate: 'fledgling' | 'immortal';
    targetLevel: number;
    todayIso: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_refine_foundation', {
      p_gate: params.gate,
      p_target_level: params.targetLevel,
      p_today_iso: params.todayIso,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  claimSectMission: (params: {
    claimKey: string;
    periodType: 'daily' | 'weekly';
    periodKey: string;
    missionId: string;
    title: string;
    effectiveDate: string;
    qiAwarded: number;
    stonesAwarded: number;
    essenceAwarded: number;
    contributionAwarded: number;
  }) =>
    callRpc<RpcStatusBody>('rpc_claim_sect_mission', {
      p_claim_key: params.claimKey,
      p_period_type: params.periodType,
      p_period_key: params.periodKey,
      p_mission_id: params.missionId,
      p_title: params.title,
      p_effective_date: params.effectiveDate,
      p_qi_awarded: params.qiAwarded,
      p_stones_awarded: params.stonesAwarded,
      p_essence_awarded: params.essenceAwarded,
      p_contribution_awarded: params.contributionAwarded,
    }),

  recordTribulation: (params: {
    evalDate: string;
    todayIso: string;
    status: string;
    requiredMinutes: number;
    actualMinutes: number;
    shortfallRatio: number;
    requestedQiPenalty: number;
    requestedStonePenalty: number;
    daoHeartDebuff: number;
    useWard: boolean;
  }) =>
    callRpc<RpcStatusBody>('rpc_record_tribulation', {
      p_eval_date: params.evalDate,
      p_today_iso: params.todayIso,
      p_status: params.status,
      p_required_minutes: params.requiredMinutes,
      p_actual_minutes: params.actualMinutes,
      p_shortfall_ratio: params.shortfallRatio,
      p_requested_qi_penalty: params.requestedQiPenalty,
      p_requested_stone_penalty: params.requestedStonePenalty,
      p_dao_heart_debuff: params.daoHeartDebuff,
      p_use_ward: params.useWard,
    }),

  activateGraceDay: (params: {
    effectiveDate: string;
    weekKey: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_activate_grace_day', {
      p_effective_date: params.effectiveDate,
      p_week_key: params.weekKey,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  buyPavilionItem: (params: {
    itemId: string;
    title: string;
    effectiveDate: string;
    periodWeek: string;
    defaultCost: number;
    minContribution: number;
    dailyLimit: number | null;
    weeklyLimit: number | null;
    maxHeld: number | null;
    sameDayUnique: boolean;
    oneTimeUnlock: boolean;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_buy_pavilion_item', {
      p_item_id: params.itemId,
      p_title: params.title,
      p_effective_date: params.effectiveDate,
      p_period_week: params.periodWeek,
      p_default_cost: params.defaultCost,
      p_min_contribution: params.minContribution,
      p_daily_limit: params.dailyLimit,
      p_weekly_limit: params.weeklyLimit,
      p_max_held: params.maxHeld,
      p_same_day_unique: params.sameDayUnique,
      p_one_time_unlock: params.oneTimeUnlock,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  recordManualEntry: (params: {
    effectiveDate: string;
    title: string;
    qiDelta: number;
    requestedStones: number;
    stoneEligible: boolean;
    metadata: Record<string, unknown>;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_record_manual_entry', {
      p_effective_date: params.effectiveDate,
      p_title: params.title,
      p_qi_delta: params.qiDelta,
      p_requested_stones: params.requestedStones,
      p_stone_eligible: params.stoneEligible,
      p_metadata: params.metadata,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  voidManualEntry: (params: {
    originalLedgerId: number;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_void_manual_entry', {
      p_original_ledger_id: params.originalLedgerId,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  buyBundle: (params: {
    bundleId: 'pack_1' | 'pack_5' | 'pack_10';
    effectiveDate: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_buy_bundle', {
      p_bundle_id: params.bundleId,
      p_effective_date: params.effectiveDate,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  unlockChapter: (params: {
    novelSlug: string;
    chapterId: number;
    effectiveDate: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_unlock_chapter', {
      p_novel_slug: params.novelSlug,
      p_chapter_id: params.chapterId,
      p_effective_date: params.effectiveDate,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  redeemCustomReward: (params: {
    itemId: string;
    effectiveDate: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_redeem_custom_reward', {
      p_item_id: params.itemId,
      p_effective_date: params.effectiveDate,
      p_idem_key: params.idemKey,
      p_route: params.route,
      p_params_hash: params.paramsHash,
    }),

  setDaoTitle: (title: string | null) =>
    callRpc<RpcStatusBody>('rpc_set_dao_title', { p_title: title }),

  exportBackup: () => callRpc<Record<string, unknown>>('rpc_export_backup'),

  restoreBackup: (backup: Record<string, unknown>) =>
    callRpc<RpcStatusBody>('rpc_restore_backup', { p_backup: backup }),

  pruneEphemeralTables: () => callRpc<Record<string, number>>('rpc_prune_ephemeral_tables'),
};
