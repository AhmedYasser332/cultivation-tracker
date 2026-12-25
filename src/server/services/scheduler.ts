import type { ConnectorSource } from '@/domain/types';
import { getEnv } from '@/server/config/env';
import { dbRpc } from '@/server/db/rpc';
import { getSupabaseAdmin } from '@/server/db/supabase';

export type ScheduledPollHandler = (trigger: 'cron' | 'manual') => Promise<unknown>;

const pollRegistry = new Map<ConnectorSource, ScheduledPollHandler>();

export function registerPollHandler(source: ConnectorSource, handler: ScheduledPollHandler): void {
  pollRegistry.set(source, handler);
}

const TEN_MINUTES_MS = 10 * 60_000;
const FIFTEEN_MINUTES_MS = 15 * 60_000;
const TWENTY_FOUR_HOURS_MS = 24 * 3_600_000;

declare global {
  var __cultivationSchedulerStarted: boolean | undefined;
  var __cultivationLastTogglTickMs: number | undefined;
  var __cultivationLastPruneMs: number | undefined;
  var __cultivationLastNovelPingMs: number | undefined;
}

/**
 * Marks orphaned `sync_runs` rows stuck in `running` whose corresponding `sync_locks` lease expired.
 */
export async function sweepOrphanedSyncRuns(): Promise<void> {
  const db = getSupabaseAdmin();
  const { data: running } = await db
    .from('sync_runs')
    .select('id, source')
    .eq('status', 'running');

  if (!running || running.length === 0) return;

  const { data: locks } = await db
    .from('sync_locks')
    .select('lock_key, expires_at')
    .gt('expires_at', new Date().toISOString());

  const activeLockKeys = new Set((locks ?? []).map((l) => l.lock_key as string));

  for (const run of running) {
    if (!activeLockKeys.has(`sync:${run.source}`)) {
      await db
        .from('sync_runs')
        .update({
          status: 'error',
          error_code: 'ORPHANED_RUN',
          error_message: 'Sync process terminated before lock renewal',
          finished_at: new Date().toISOString(),
        })
        .eq('id', run.id);
    }
  }
}

/**
 * Daily keep-alive ping to `novel.medolingo.me/api/health` (trusted operator env URL — not SSRF-blocked).
 * Keeps `Novel` Supabase awake without storing any `Novel` DB keys on the Cultivation VPS.
 */
export async function pingNovelHealthKeepAlive(): Promise<{ ok: boolean; skipped?: boolean; status?: number }> {
  const env = getEnv();
  if (!env.NOVEL_HEALTH_URL || !env.NOVEL_HEALTH_SECRET) {
    return { ok: true, skipped: true };
  }

  try {
    const res = await fetch(env.NOVEL_HEALTH_URL, {
      method: 'GET',
      headers: { Authorization: `Bearer ${env.NOVEL_HEALTH_SECRET}` },
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    return { ok: res.ok, status: res.status };
  } catch {
    return { ok: false };
  }
}

export async function runSchedulerTick(options: { forceAll?: boolean } = {}): Promise<Record<string, unknown>> {
  const nowMs = Date.now();
  const summary: Record<string, unknown> = { tickedAt: new Date(nowMs).toISOString() };

  // 1. Cultivation Supabase keep-alive + due 24h cooling-off promotion
  summary.promotedCoolingOff = await dbRpc.promoteDueSettings();

  // 2. Run registered Timestripe & Mohasba poll handlers (10-min cadence)
  for (const source of ['timestripe', 'mohasba'] as const) {
    const handler = pollRegistry.get(source);
    if (handler) {
      try {
        summary[source] = await handler('cron');
      } catch (err) {
        summary[source] = { error: err instanceof Error ? err.message : 'poll_error' };
      }
    }
  }

  // 3. Toggl poll on 15-min cadence (respects soft 8/12 cron budget inside handler)
  const lastToggl = globalThis.__cultivationLastTogglTickMs ?? 0;
  if (options.forceAll || nowMs - lastToggl >= FIFTEEN_MINUTES_MS) {
    const togglHandler = pollRegistry.get('toggl');
    if (togglHandler) {
      globalThis.__cultivationLastTogglTickMs = nowMs;
      try {
        summary.toggl = await togglHandler('cron');
      } catch (err) {
        summary.toggl = { error: err instanceof Error ? err.message : 'poll_error' };
      }
    }
  }

  // 4. Daily ephemeral table pruning + Novel Supabase keep-alive ping (isolated so transient failure retries next tick)
  const lastPrune = globalThis.__cultivationLastPruneMs ?? 0;
  if (options.forceAll || nowMs - lastPrune >= TWENTY_FOUR_HOURS_MS) {
    try {
      summary.pruned = await dbRpc.pruneEphemeralTables();
      globalThis.__cultivationLastPruneMs = nowMs;
    } catch (err) {
      summary.pruned = { error: err instanceof Error ? err.message : 'prune_failed' };
    }
  }

  const lastNovelPing = globalThis.__cultivationLastNovelPingMs ?? 0;
  if (options.forceAll || nowMs - lastNovelPing >= TWENTY_FOUR_HOURS_MS) {
    const ping = await pingNovelHealthKeepAlive();
    summary.novelKeepAlive = ping;
    if (ping.ok) {
      globalThis.__cultivationLastNovelPingMs = nowMs;
    }
  }

  return summary;
}

export async function startInProcessSchedulerOnce(): Promise<void> {
  if (globalThis.__cultivationSchedulerStarted) return;

  // Boot-time default OWNER_PASSWORD_HASH seed when password auth is enabled.
  // Preserves passwords updated in-app unless FORCE_RESET_OWNER_PASSWORD=true.
  const env = getEnv();
  if (env.AUTH_REQUIRED && env.OWNER_PASSWORD_HASH) {
    if (env.FORCE_RESET_OWNER_PASSWORD) {
      await dbRpc.syncOwnerPassword(env.OWNER_PASSWORD_HASH);
    } else {
      const db = getSupabaseAdmin();
      const { data: existingOwner } = await db
        .from('owner_auth')
        .select('id')
        .eq('id', 1)
        .maybeSingle();
      if (!existingOwner) {
        await dbRpc.syncOwnerPassword(env.OWNER_PASSWORD_HASH);
      }
    }
  }
  await sweepOrphanedSyncRuns();

  globalThis.__cultivationSchedulerStarted = true;

  const timer = setInterval(() => {
    void runSchedulerTick().catch((err) => {
      console.error('[cultivation-scheduler] tick failed:', err);
    });
  }, TEN_MINUTES_MS);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
}
