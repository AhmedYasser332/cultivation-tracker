import { MANUAL_SYNC_COOLDOWN_SECONDS } from '@/domain/defaults';
import type { ConnectorSource, SyncRunStatus } from '@/domain/types';
import { executeMohasbaSync } from '@/server/connectors/mohasba';
import { executeTimestripeSync } from '@/server/connectors/timestripe';
import { executeTogglSync } from '@/server/connectors/toggl';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';
import { randomTokenHex } from '@/server/security/crypto';
import { registerPollHandler } from '@/server/services/scheduler';
import { evaluateYesterdayTribulation } from '@/server/services/tribulation-service';

export interface SourceSyncOutcome {
  source: ConnectorSource;
  status: SyncRunStatus | 'locked';
  fetchedCount: number;
  qiDelta: number;
  stoneDelta: number;
  retryAfterSeconds?: number;
  recentSyncWarning?: boolean;
  secondsSinceLastManualSync?: number;
  errorCode?: string;
  errorMessage?: string;
}

export interface ManualSyncCooldownWarning {
  secondsAgo: number;
  windowSeconds: number;
}

const ALL_SOURCES: readonly ConnectorSource[] = ['toggl', 'timestripe', 'mohasba'];

async function getRecentManualSyncSecondsAgo(source: ConnectorSource): Promise<number | null> {
  const db = getSupabaseAdmin();
  const cutoffIso = new Date(Date.now() - MANUAL_SYNC_COOLDOWN_SECONDS * 1000).toISOString();

  // Strictly checks completed/partial manual runs so cron runs, errors, or orphaned 'running' rows never trigger false warnings
  const { data, error } = await db
    .from('sync_runs')
    .select('started_at')
    .eq('source', source)
    .eq('trigger', 'manual')
    .in('status', ['ok', 'partial'])
    .gt('started_at', cutoffIso)
    .order('started_at', { ascending: false })
    .limit(1);

  if (error) {
    console.warn(`[sync-orchestrator] recent manual check failed for ${source}:`, error.message);
    return null;
  }
  if (!data || data.length === 0) return null;
  const startedMs = Date.parse(data[0]!.started_at);
  if (!Number.isFinite(startedMs)) return null;
  return Math.max(0, Math.floor((Date.now() - startedMs) / 1000));
}

export async function runSourceSync(
  source: ConnectorSource,
  trigger: 'cron' | 'manual'
): Promise<SourceSyncOutcome> {
  const recentSecondsAgo = trigger === 'manual' ? await getRecentManualSyncSecondsAgo(source) : null;

  const lockKey = `sync:${source}`;
  const ownerId = `${source}:${randomTokenHex(8)}`;
  const acquired = await dbRpc.acquireSyncLock(lockKey, ownerId, 300);
  if (!acquired) {
    return {
      source,
      status: 'locked',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: 'SYNC_IN_PROGRESS',
    };
  }

  const db = getSupabaseAdmin();
  let runId: number | undefined;
  let renewer: ReturnType<typeof setInterval> | null = null;
  let outcome: SourceSyncOutcome;

  try {
    const { data: runRow, error: insertErr } = await db
      .from('sync_runs')
      .insert({ source, trigger, status: 'running' })
      .select('id')
      .single();
    if (insertErr) {
      console.warn(`[sync-orchestrator] sync_runs insert failed for ${source}:`, insertErr.message);
    }
    runId = runRow?.id as number | undefined;

    // Periodic 60s lease renewal while connector executes
    renewer = setInterval(() => {
      void dbRpc.renewSyncLock(lockKey, ownerId, 300).catch(() => undefined);
    }, 60_000);

    if (source === 'toggl') {
      const res = await executeTogglSync(trigger, ownerId);
      outcome = { source, ...res };
    } else if (source === 'timestripe') {
      const res = await executeTimestripeSync(ownerId, async () => {
        await dbRpc.renewSyncLock(lockKey, ownerId, 300);
      });
      outcome = { source, ...res };
    } else {
      const res = await executeMohasbaSync(ownerId);
      outcome = { source, ...res };
    }
  } catch (err) {
    outcome = {
      source,
      status: 'error',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: 'UNHANDLED_SYNC_ERROR',
      errorMessage: err instanceof Error ? err.message.slice(0, 300) : 'Unknown sync error',
    };
  } finally {
    if (renewer !== null) clearInterval(renewer);
    await dbRpc.releaseSyncLock(lockKey, ownerId).catch(() => undefined);
  }

  if (runId !== undefined) {
    const dbStatus: SyncRunStatus = outcome.status === 'locked' ? 'error' : outcome.status;
    await db
      .from('sync_runs')
      .update({
        finished_at: new Date().toISOString(),
        status: dbStatus,
        fetched_count: outcome.fetchedCount,
        qi_delta: outcome.qiDelta,
        stone_delta: outcome.stoneDelta,
        error_code: outcome.errorCode ?? null,
        error_message: outcome.errorMessage ?? null,
      })
      .eq('id', runId);
  }

  if (source === 'toggl' && outcome.status === 'ok') {
    await evaluateYesterdayTribulation().catch(() => undefined);
  }

  // Attach non-blocking warning ONLY if the connector actually ran (never on locked or skipped_budget)
  if (
    recentSecondsAgo !== null &&
    outcome.status !== 'locked' &&
    outcome.status !== 'skipped_budget'
  ) {
    outcome.recentSyncWarning = true;
    outcome.secondsSinceLastManualSync = recentSecondsAgo;
  }

  return outcome;
}

export async function runManualSyncAll(
  requestedSources?: readonly ConnectorSource[]
): Promise<{
  results: SourceSyncOutcome[];
  lastSyncedAt: string | null;
  cooldownWarning: ManualSyncCooldownWarning | null;
}> {
  const sources =
    requestedSources && requestedSources.length > 0 ? requestedSources : ALL_SOURCES;

  // Isolate each connector cleanly so failure in one never blocks the others
  const results = await Promise.all(sources.map((src) => runSourceSync(src, 'manual')));

  const warnedSeconds = results
    .filter((r) => r.recentSyncWarning && typeof r.secondsSinceLastManualSync === 'number')
    .map((r) => r.secondsSinceLastManualSync as number);

  const cooldownWarning: ManualSyncCooldownWarning | null =
    warnedSeconds.length > 0
      ? {
          secondsAgo: Math.max(0, Math.min(...warnedSeconds)),
          windowSeconds: MANUAL_SYNC_COOLDOWN_SECONDS,
        }
      : null;

  const db = getSupabaseAdmin();
  const { data: latestOk } = await db
    .from('sync_runs')
    .select('finished_at, started_at')
    .in('status', ['ok', 'partial'])
    .order('started_at', { ascending: false })
    .limit(1);

  const lastSyncedAt = latestOk?.[0]
    ? ((latestOk[0].finished_at ?? latestOk[0].started_at) as string)
    : null;

  return { results, lastSyncedAt, cooldownWarning };
}

export async function getSyncDiagnostics(): Promise<Record<string, unknown>> {
  const db = getSupabaseAdmin();
  const oneHourAgoIso = new Date(Date.now() - 3_600_000).toISOString();

  const [runsRes, budgetRes, connectorsRes] = await Promise.all([
    db.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(30),
    db
      .from('toggl_http_budget_log')
      .select('requested_at, caller, endpoint, status_code')
      .gt('requested_at', oneHourAgoIso)
      .order('requested_at', { ascending: true }),
    db.from('connector_secrets').select('source, masked_hint, status, updated_at'),
  ]);

  if (runsRes.error) {
    throw new Error(`Sync diagnostics runs query failed: ${runsRes.error.message}`);
  }
  if (budgetRes.error) {
    throw new Error(`Sync diagnostics budget query failed: ${budgetRes.error.message}`);
  }
  if (connectorsRes.error) {
    throw new Error(`Sync diagnostics connectors query failed: ${connectorsRes.error.message}`);
  }

  const budgetRows = budgetRes.data ?? [];
  const used = budgetRows.length;
  const resetAt =
    used > 0 && budgetRows[0]?.requested_at
      ? new Date(Date.parse(budgetRows[0].requested_at) + 3_600_000).toISOString()
      : null;

  return {
    runs: runsRes.data ?? [],
    togglBudget: {
      used,
      limit: 12,
      cronSoftLimit: 8,
      resetAt,
    },
    connectors: connectorsRes.data ?? [],
  };
}

let handlersRegistered = false;
export function registerAllSyncPollHandlers(): void {
  if (handlersRegistered) return;
  handlersRegistered = true;
  registerPollHandler('toggl', (trigger) => runSourceSync('toggl', trigger));
  registerPollHandler('timestripe', (trigger) => runSourceSync('timestripe', trigger));
  registerPollHandler('mohasba', (trigger) => runSourceSync('mohasba', trigger));
}
