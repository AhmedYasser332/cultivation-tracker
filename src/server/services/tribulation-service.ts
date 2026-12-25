import { addDaysIso, formatIsoDateInTimezone } from '@/domain/dao-heart';
import { normalizeActiveEffects } from '@/domain/pavilion';
import { getIsoWeekBounds } from '@/domain/sect';
import { computeEndOfDayUtcMs, evaluateTribulationDay } from '@/domain/tribulation';
import type { AccountStateRow } from '@/domain/types';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { sha256Hex } from '@/server/security/crypto';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';

export interface TribulationRunOutcome {
  evaluated: boolean;
  reason?: string;
  evalDate?: string;
  status?: string;
}

/**
 * Evaluates ONLY the just-closed logical day (`yesterday`), strictly after:
 * 1. `evalDate >= tribulation_baseline_date` (never punishes pre-Wave-1 days),
 * 2. `toggl_cache_synced_at >= endOfEvalDayUtc`,
 * 3. No currently running Toggl entry started on or before `evalDate`,
 * 4. Zero `pending` quarantine entries belong to `evalDate`.
 */
export async function evaluateYesterdayTribulation(): Promise<TribulationRunOutcome> {
  const db = getSupabaseAdmin();
  const [acctRes, latest] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    getLatestSettingsVersion(),
  ]);
  if (acctRes.error || !acctRes.data) {
    return { evaluated: false, reason: 'missing_account_state' };
  }

  const acct = acctRes.data as AccountStateRow;
  const settings = latest.config_json;
  const tz = settings.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const evalDate = addDaysIso(todayIso, -1);

  // Lazy baseline initialization if not yet stamped
  if (!acct.tribulation_baseline_date) {
    const { error: baseErr } = await db
      .from('account_state')
      .update({ tribulation_baseline_date: todayIso, updated_at: new Date().toISOString() })
      .eq('id', 1);
    if (baseErr) throw new Error(`Failed to initialize tribulation baseline: ${baseErr.message}`);
    return { evaluated: false, reason: 'baseline_initialized_today', evalDate };
  }

  if (evalDate < acct.tribulation_baseline_date) {
    return { evaluated: false, reason: 'before_baseline', evalDate };
  }

  // Must have fresh Toggl sync strictly past end of evalDate
  const endOfEvalDayMs = computeEndOfDayUtcMs(evalDate, tz);
  const syncedMs = acct.toggl_cache_synced_at ? Date.parse(acct.toggl_cache_synced_at) : Number.NaN;
  if (!Number.isFinite(syncedMs) || syncedMs < endOfEvalDayMs) {
    return { evaluated: false, reason: 'toggl_sync_not_past_midnight', evalDate };
  }

  // Defer if an active Toggl timer started on or before evalDate (midnight-spanning session)
  if (acct.toggl_active_entry_json?.start_at) {
    const activeStartMs = Date.parse(acct.toggl_active_entry_json.start_at);
    if (Number.isFinite(activeStartMs)) {
      const activeStartDate = formatIsoDateInTimezone(activeStartMs, tz);
      if (activeStartDate <= evalDate) {
        return { evaluated: false, reason: 'active_session_spanning_eval_date', evalDate };
      }
    }
  }

  // Already evaluated?
  const { data: existingEval, error: existingErr } = await db
    .from('tribulation_evaluations')
    .select('eval_date, status')
    .eq('eval_date', evalDate)
    .maybeSingle();
  if (existingErr) throw new Error(`Failed to read tribulation_evaluations: ${existingErr.message}`);
  if (existingEval) {
    return { evaluated: false, reason: 'already_evaluated', evalDate, status: String(existingEval.status) };
  }

  // Defer if any pending quarantine entry belongs to evalDate
  const { data: pendingQ, error: pendingQErr } = await db
    .from('toggl_quarantine')
    .select('toggl_entry_id, start_at')
    .eq('status', 'pending');
  if (pendingQErr) throw new Error(`Failed to read pending quarantine: ${pendingQErr.message}`);
  const hasPendingOnEvalDate = (pendingQ ?? []).some((q) => {
    const ms = Date.parse(String(q.start_at));
    return Number.isFinite(ms) && formatIsoDateInTimezone(ms, tz) === evalDate;
  });
  if (hasPendingOnEvalDate) {
    return { evaluated: false, reason: 'paused_pending_quarantine', evalDate };
  }

  const [blocksRes, talismanRes, graceRes, realmRes] = await Promise.all([
    db
      .from('seclusion_blocks')
      .select('active_seconds')
      .eq('is_active', true)
      .eq('effective_date', evalDate),
    db
      .from('pavilion_purchases')
      .select('id')
      .eq('item_id', 'seclusion_leave_talisman')
      .eq('effective_date', evalDate)
      .limit(1),
    db
      .from('grace_day_activations')
      .select('eval_date')
      .eq('eval_date', evalDate)
      .limit(1),
    db
      .from('realm_definitions')
      .select('base_qi_threshold')
      .eq('rank', acct.current_realm_rank)
      .single(),
  ]);

  if (blocksRes.error) throw new Error(`Failed to read seclusion_blocks for tribulation: ${blocksRes.error.message}`);
  if (talismanRes.error) throw new Error(`Failed to read pavilion_purchases for tribulation: ${talismanRes.error.message}`);
  if (graceRes.error) throw new Error(`Failed to read grace_day_activations for tribulation: ${graceRes.error.message}`);
  if (realmRes.error || !realmRes.data) {
    throw new Error(`Failed to read realm_definitions for tribulation: ${realmRes.error?.message}`);
  }

  const actualSeconds = (blocksRes.data ?? []).reduce((sum, b) => sum + Number(b.active_seconds ?? 0), 0);
  const hasLeaveTalisman = (talismanRes.data?.length ?? 0) > 0;
  const hasGraceDay = (graceRes.data?.length ?? 0) > 0;
  const effects = normalizeActiveEffects(acct.active_effects_json);
  const realmFloorQi = Math.round(
    Number(realmRes.data?.base_qi_threshold ?? 0) * settings.progression.realm_pacing_scale
  );

  const calc = evaluateTribulationDay({
    evalDate,
    config: settings.tribulation,
    actualSeconds,
    hasLeaveTalisman,
    hasGraceDay,
    innerDemonWardActive: effects.inner_demon_ward_active,
    currentStoneBalance: Number(acct.stone_balance ?? 0),
    currentCumulativeQi: Number(acct.cumulative_qi ?? 0),
    currentRealmFloorQi: realmFloorQi,
  });

  const rpcRes = await dbRpc.recordTribulation({
    evalDate: calc.evalDate,
    todayIso,
    status: calc.status,
    requiredMinutes: calc.requiredMinutes,
    actualMinutes: calc.actualMinutes,
    shortfallRatio: calc.shortfallRatio,
    requestedQiPenalty: calc.rawQiPenalty ?? calc.qiPenalty,
    requestedStonePenalty: calc.rawStonePenalty ?? calc.stonePenalty,
    daoHeartDebuff: calc.daoHeartDebuff,
    useWard: calc.wardApplied,
  });

  return {
    evaluated: rpcRes.status === 200,
    evalDate,
    status: String(rpcRes.body.status ?? calc.status),
  };
}

export async function activateTodayGraceDay(params: {
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  await promoteDuePendingIfNeeded();
  const latest = await getLatestSettingsVersion();
  const tz = latest.config_json.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const { weekKey } = getIsoWeekBounds(todayIso);
  const paramsHash = sha256Hex(JSON.stringify({ effectiveDate: todayIso, weekKey }));

  return dbRpc.activateGraceDay({
    effectiveDate: todayIso,
    weekKey,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}
