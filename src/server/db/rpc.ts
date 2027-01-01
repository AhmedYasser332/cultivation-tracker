import {callRpc, type RpcStatusBody} from './caller'
import {shopRpc} from './shop-rpc'
import {focusRpc} from './focus-rpc'
import {vaultRpc} from './vault-rpc'
export type {RpcStatusBody} from './caller'
export const dbRpc = {
  syncOwnerPassword: (passwordHash: string) =>
    callRpc<{ changed: boolean; inserted: boolean; session_epoch: number }>('rpc_sync_owner_password', {
      p_password_hash: passwordHash,
    }),

  seedOwnerPasswordIfMissing: (passwordHash: string) =>
    callRpc<{ changed: boolean; inserted: boolean; session_epoch: number }>(
      'rpc_seed_owner_password_if_missing',
      { p_password_hash: passwordHash }
    ),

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

  ...shopRpc,
  ...focusRpc,
  ...vaultRpc,
  breakthrough: (expectedRank: number, claimAll = false, todayIso?: string, idemKey?: string) =>
    callRpc<RpcStatusBody>('rpc_breakthrough', {
      p_expected_rank: expectedRank,
      p_claim_all: claimAll,
      ...(todayIso ? { p_today_iso: todayIso } : {}),
    }, idemKey),

  upgradeInnerWorldLandmark: (params: {
    landmarkId: string;
    expectedLevel: number;
    expectedCost: number;
    todayIso: string;
    idemKey: string;
    route: string;
    paramsHash: string;
  }) =>
    callRpc<RpcStatusBody>('rpc_upgrade_inner_world_landmark', {
      p_expected_level: params.expectedLevel,
      p_expected_cost: params.expectedCost,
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
    idemKey?: string;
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
    }, params.idemKey),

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

  exportBackup: () => callRpc<Record<string, unknown>>('rpc_export_backup'),

  restoreBackup: (backup: Record<string, unknown>, idemKey?: string) =>
    callRpc<RpcStatusBody>('rpc_restore_backup', { p_backup: backup }, idemKey),

  pruneEphemeralTables: () => callRpc<Record<string, number>>('rpc_prune_ephemeral_tables'),
};
