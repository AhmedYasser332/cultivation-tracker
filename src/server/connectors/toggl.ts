import {withFocusRevision} from '@/server/services/wave3-state-service'
import { addDaysIso, formatIsoDateInTimezone } from '@/domain/dao-heart';
import { TOGGL_CRON_SOFT_BUDGET, TOGGL_HARD_HOURLY_BUDGET } from '@/domain/defaults';
import { filterLookbackCandidateBlocks } from '@/domain/reconciliation';
import {
  getProjectWeight,
  resolveSettingsVersionAt,
  stitchAndScoreSeclusion,
  type EligibleTogglEntry,
} from '@/domain/seclusion';
import type { ActiveSeclusionSnapshot, SettingsVersionRow } from '@/domain/types';
import { loadDecryptedConnectorSecret, saveEncryptedConnectorSecret } from '@/server/connectors/secrets-vault';
import { dbRpc } from '@/server/db/rpc';
import { fetchAllTableRows, getSupabaseAdmin } from '@/server/db/supabase';
import { safeConnectorFetch } from '@/server/security/crypto';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';

const TOGGL_API_BASE = 'https://api.track.toggl.com/api/v9';

interface RawTogglTimeEntry {
  id: number;
  workspace_id: number;
  project_id: number | null;
  description?: string | null;
  start: string;
  stop: string | null;
  duration: number;
}

interface RawTogglProject {
  id: number;
  workspace_id: number;
  name: string;
  color?: string | null;
  active?: boolean;
}

function togglBasicAuthHeader(apiToken: string): string {
  return `Basic ${Buffer.from(`${apiToken}:api_token`, 'utf8').toString('base64')}`;
}

async function updateBudgetLogStatus(logId: number | undefined, statusCode: number): Promise<void> {
  if (!logId) return;
  const db = getSupabaseAdmin();
  await db.from('toggl_http_budget_log').update({ status_code: statusCode }).eq('id', logId);
}

export function computeLocalStartOfDayIso(isoDate: string, ianaTimezone: string): string {
  const approxUtc = Date.parse(`${isoDate}T00:00:00Z`);
  let lo = approxUtc - 18 * 3_600_000;
  let hi = approxUtc + 18 * 3_600_000;
  while (hi - lo > 1000) {
    const mid = Math.floor((lo + hi) / 2);
    const localDate = formatIsoDateInTimezone(mid, ianaTimezone);
    if (localDate < isoDate) lo = mid;
    else hi = mid;
  }
  return new Date(hi).toISOString();
}

export function computeTogglReconcileFromMs(
  nowMs: number,
  ianaTimezone: string,
  baselineConnectedAt: string | null
): number {
  const todayIso = formatIsoDateInTimezone(nowMs, ianaTimezone);
  const sevenDaysAgoIso = addDaysIso(todayIso, -7);
  const windowStartMs = Date.parse(computeLocalStartOfDayIso(sevenDaysAgoIso, ianaTimezone));
  const baselineMs = baselineConnectedAt ? Date.parse(baselineConnectedAt) : Number.NEGATIVE_INFINITY;
  return Math.max(windowStartMs, Number.isFinite(baselineMs) ? baselineMs : Number.NEGATIVE_INFINITY);
}

export async function testAndSaveTogglConnection(params: {
  apiToken: string;
  baselineMode?: 'now' | 'start_of_today';
  ianaTimezone: string;
}): Promise<
  | {
      ok: true;
      maskedHint: string;
      workspaces: Array<{ id: number; name: string }>;
      projects: Array<{ project_id: number; workspace_id: number; name: string; color: string | null; active: boolean }>;
    }
  | { ok: false; status: number; error: string; retryAfterSeconds?: number; detail?: string }
> {
  const budget = await dbRpc.reserveTogglBudget({
    caller: 'test_connection',
    endpoint: '/api/v9/me?with_related_data=true',
    limit: TOGGL_HARD_HOURLY_BUDGET,
  });

  if (!budget.allowed) {
    return {
      ok: false,
      status: 429,
      error: 'TOGGL_BUDGET_EXHAUSTED',
      retryAfterSeconds: budget.retry_after_seconds,
    };
  }

  let res: Response;
  try {
    res = await safeConnectorFetch(`${TOGGL_API_BASE}/me?with_related_data=true`, {
      method: 'GET',
      headers: { Authorization: togglBasicAuthHeader(params.apiToken) },
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: 'INTERNAL_ERROR',
      detail: err instanceof Error ? err.message : 'Toggl connection failed',
    };
  }

  await updateBudgetLogStatus(budget.log_id, res.status);

  if (res.status === 401 || res.status === 403) {
    return { ok: false, status: 400, error: 'VALIDATION_ERROR', detail: 'مفتاح Toggl غير صالح' };
  }
  if (!res.ok) {
    return { ok: false, status: 502, error: 'INTERNAL_ERROR', detail: `Toggl HTTP ${res.status}` };
  }

  const me = (await res.json()) as {
    default_workspace_id?: number | null;
    workspaces?: Array<{ id: number; name: string }>;
    projects?: RawTogglProject[];
  };

  const todayIso = formatIsoDateInTimezone(Date.now(), params.ianaTimezone);
  const initialBaseline =
    params.baselineMode === 'start_of_today'
      ? computeLocalStartOfDayIso(todayIso, params.ianaTimezone)
      : new Date().toISOString();

  const { maskedHint } = await saveEncryptedConnectorSecret({
    source: 'toggl',
    plaintext: params.apiToken.trim(),
    initialBaseline,
  });

  // Auto-select default workspace into settings_versions if workspace_id is not set yet
  const resolvedWorkspaceId =
    me.default_workspace_id ??
    me.workspaces?.[0]?.id ??
    (me.projects ?? []).find((p) => p.active !== false)?.workspace_id ??
    null;

  if (resolvedWorkspaceId) {
    try {
      const latest = await getLatestSettingsVersion();
      if (latest.config_json.toggl.workspace_id === null) {
        const nextCfg = structuredClone(latest.config_json);
        nextCfg.toggl.workspace_id = Number(resolvedWorkspaceId);
        await dbRpc.saveSettings({
          expectedVersion: latest.version_num,
          immediateConfig: nextCfg,
          queuedChanges: [],
          cancelledKeys: [],
          finalizeGate: false,
          changeSummary: 'toggl_workspace_auto_selected',
          isSettingsImport: false,
        });
      }
    } catch {
      // Non-fatal; user can still select/save workspace via settings
    }
  }

  // Keep active (non-archived) projects only, scoped to the active workspace when known
  const activeProjects = (me.projects ?? [])
    .filter((p) => p.active !== false && (!resolvedWorkspaceId || p.workspace_id === resolvedWorkspaceId))
    .map((p) => ({
      project_id: p.id,
      workspace_id: p.workspace_id,
      name: p.name,
      color: p.color ?? null,
      active: true,
      fetched_at: new Date().toISOString(),
    }));

  const db = getSupabaseAdmin();
  if (activeProjects.length > 0) {
    await db.from('toggl_projects').upsert(activeProjects, { onConflict: 'project_id' });
  }
  const activeIds = new Set(activeProjects.map((p) => p.project_id));
  const { data: existingProjects } = await db.from('toggl_projects').select('project_id');
  const staleIds = (existingProjects ?? [])
    .map((r) => Number(r.project_id))
    .filter((id) => !activeIds.has(id));
  if (staleIds.length > 0) {
    await db.from('toggl_projects').delete().in('project_id', staleIds);
  }

  return {
    ok: true,
    maskedHint,
    workspaces: (me.workspaces ?? []).map((w) => ({ id: w.id, name: w.name })),
    projects: activeProjects,
  };
}

export async function refreshTogglProjects(
  workspaceId: number
): Promise<{ ok: true; count: number } | { ok: false; status: number; error: string; retryAfterSeconds?: number }> {
  const stored = await loadDecryptedConnectorSecret('toggl');
  if (!stored) return { ok: false, status: 400, error: 'VALIDATION_ERROR' };

  const budget = await dbRpc.reserveTogglBudget({
    caller: 'refresh_projects',
    endpoint: `/api/v9/workspaces/${workspaceId}/projects`,
    limit: TOGGL_HARD_HOURLY_BUDGET,
  });

  if (!budget.allowed) {
    return {
      ok: false,
      status: 429,
      error: 'TOGGL_BUDGET_EXHAUSTED',
      retryAfterSeconds: budget.retry_after_seconds,
    };
  }

  let res: Response;
  try {
    res = await safeConnectorFetch(`${TOGGL_API_BASE}/workspaces/${workspaceId}/projects?active=true`, {
      method: 'GET',
      headers: { Authorization: togglBasicAuthHeader(stored.secret) },
    });
  } catch {
    return { ok: false, status: 502, error: 'INTERNAL_ERROR' };
  }
  await updateBudgetLogStatus(budget.log_id, res.status);

  if (!res.ok) {
    return { ok: false, status: 502, error: 'INTERNAL_ERROR' };
  }

  let raw: RawTogglProject[];
  try {
    raw = (await res.json()) as RawTogglProject[];
  } catch {
    return { ok: false, status: 502, error: 'INTERNAL_ERROR' };
  }
  const rows = (Array.isArray(raw) ? raw : [])
    .filter((p) => p.active !== false)
    .map((p) => ({
      project_id: p.id,
      workspace_id: p.workspace_id,
      name: p.name,
      color: p.color ?? null,
      active: true,
      fetched_at: new Date().toISOString(),
    }));

  const db = getSupabaseAdmin();
  if (rows.length > 0) {
    const { error: upsertErr } = await db.from('toggl_projects').upsert(rows, { onConflict: 'project_id' });
    if (upsertErr) {
      return { ok: false, status: 500, error: 'INTERNAL_ERROR' };
    }
  }
  const activeIds = new Set(rows.map((r) => r.project_id));
  const { data: existingRows } = await db.from('toggl_projects').select('project_id');
  const staleIds = (existingRows ?? [])
    .map((r) => Number(r.project_id))
    .filter((id) => !activeIds.has(id));
  if (staleIds.length > 0) {
    await db.from('toggl_projects').delete().in('project_id', staleIds);
  }

  return { ok: true, count: rows.length };
}

function retryAfterSeconds(header: string | null): number | undefined {
  const seconds = header && /^\d+$/.test(header) ? Number(header) : Math.ceil((Date.parse(header ?? '') - Date.now()) / 1000);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
}

export interface TogglSyncResult {
  status: 'ok' | 'skipped_budget' | 'error';
  fetchedCount: number;
  qiDelta: number;
  stoneDelta: number;
  retryAfterSeconds?: number;
  errorCode?: string;
  errorMessage?: string;
}

export async function executeTogglSync(
  trigger: 'cron' | 'manual',
  lockOwnerId: string
): Promise<TogglSyncResult> {
  await promoteDuePendingIfNeeded();

  const stored = await loadDecryptedConnectorSecret('toggl');
  if (!stored) {
    return { status: 'ok', fetchedCount: 0, qiDelta: 0, stoneDelta: 0 };
  }

  const db = getSupabaseAdmin();
  const [acctRes, versionsAsc, projectsRes] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    fetchAllTableRows<SettingsVersionRow & Record<string, unknown>>({
      table: 'settings_versions',
      select: '*',
      orderColumn: 'version_num',
    }),
    db.from('toggl_projects').select('project_id, workspace_id, name'),
  ]);

  if (acctRes.error || !acctRes.data) {
    throw new Error(`Missing account_state: ${acctRes.error?.message}`);
  }
  if (projectsRes.error) {
    throw new Error(`Failed to fetch toggl_projects: ${projectsRes.error.message}`);
  }

  const versions = versionsAsc.slice().reverse();
  const latestConfig = versions[0]!.config_json;
  const fallbackWsId = projectsRes.data?.[0]?.workspace_id ? Number(projectsRes.data[0].workspace_id) : null;
  const targetWorkspaceId = latestConfig.toggl.workspace_id ?? fallbackWsId;
  if (!latestConfig.toggl.enabled || targetWorkspaceId === null) {
    return { status: 'ok', fetchedCount: 0, qiDelta: 0, stoneDelta: 0 };
  }
  const tz = latestConfig.account.iana_timezone || 'Africa/Cairo';
  const nowMs = Date.now();
  const reconcileFromMs = computeTogglReconcileFromMs(
    nowMs,
    tz,
    acctRes.data.toggl_baseline_connected_at
  );

  const baselineMs = acctRes.data.toggl_baseline_connected_at
    ? Date.parse(acctRes.data.toggl_baseline_connected_at)
    : Number.NEGATIVE_INFINITY;
  const fetchStartMs = Math.max(
    reconcileFromMs - 24 * 3_600_000,
    Number.isFinite(baselineMs) ? baselineMs : reconcileFromMs - 24 * 3_600_000
  );

  const limit = trigger === 'cron' ? TOGGL_CRON_SOFT_BUDGET : TOGGL_HARD_HOURLY_BUDGET;
  const budget = await dbRpc.reserveTogglBudget({
    caller: trigger === 'cron' ? 'cron' : 'manual_sync',
    endpoint: '/api/v9/me/time_entries',
    limit,
  });

  if (!budget.allowed) {
    return {
      status: 'skipped_budget',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      retryAfterSeconds: budget.retry_after_seconds,
      errorCode: 'TOGGL_BUDGET_EXHAUSTED',
      errorMessage: `Retry after ${budget.retry_after_seconds}s`,
    };
  }

  const url = `${TOGGL_API_BASE}/me/time_entries?start_date=${encodeURIComponent(
    new Date(fetchStartMs).toISOString()
  )}&end_date=${encodeURIComponent(new Date(nowMs + 60_000).toISOString())}`;

  const res = await safeConnectorFetch(url, {
    method: 'GET',
    headers: { Authorization: togglBasicAuthHeader(stored.secret) },
  });
  await updateBudgetLogStatus(budget.log_id, res.status);

  if (!res.ok) {
    return {
      status: 'error',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      retryAfterSeconds: res.status === 429 ? retryAfterSeconds(res.headers.get('Retry-After')) : undefined,
      errorCode: `TOGGL_HTTP_${res.status}`,
      errorMessage: `Toggl returned HTTP ${res.status}`,
    };
  }

  const allEntries = ((await res.json()) as RawTogglTimeEntry[]) ?? [];
  // Filter strictly to activeConfig.toggl.workspace_id
  const wsEntries = allEntries.filter((e) => e.workspace_id === targetWorkspaceId);

  const projectNames = new Map<number, string>();
  for (const p of projectsRes.data ?? []) {
    projectNames.set(Number(p.project_id), String(p.name));
  }

  // Detect currently running timer (read-only indicator, 0 credit)
  const runningEntry = wsEntries.find((e) => e.duration < 0 || e.stop === null) ?? null;
  const activeEntryJson: ActiveSeclusionSnapshot | null = runningEntry
    ? {
        toggl_entry_id: runningEntry.id,
        workspace_id: runningEntry.workspace_id,
        project_id: runningEntry.project_id,
        project_name: runningEntry.project_id ? projectNames.get(runningEntry.project_id) ?? null : null,
        description: runningEntry.description?.trim() ?? '',
        start_at: runningEntry.start,
      }
    : null;

  const completed = wsEntries.filter((e) => e.duration > 0 && e.stop !== null);

  // Load frozen & mutable blocks + quarantine rows for pure TS domain calculation
  const [blocksRows, quarantineRows] = await Promise.all([
    fetchAllTableRows<{
      block_key: string;
      end_at: string;
      constituent_entry_ids: number[];
      is_frozen: boolean;
      is_active: boolean;
    }>({
      table: 'seclusion_blocks',
      select: 'block_key, end_at, constituent_entry_ids, is_frozen, is_active',
      orderColumn: 'block_key',
      filters: { is_active: true },
    }),
    fetchAllTableRows<{
      toggl_entry_id: number;
      status: 'pending' | 'approved' | 'capped' | 'dismissed';
      capped_duration_sec: number | null;
      effective_stop_at: string | null;
    }>({
      table: 'toggl_quarantine',
      select: 'toggl_entry_id, status, capped_duration_sec, effective_stop_at',
      orderColumn: 'toggl_entry_id',
    }),
  ]);

  const frozenEntryIds = new Set<number>();
  const existingMutableBlocks: Array<{ blockKey: string; constituentEntryIds: number[] }> = [];

  for (const b of blocksRows) {
    const willFreeze = b.is_frozen || Date.parse(b.end_at) < reconcileFromMs;
    if (willFreeze) {
      for (const id of b.constituent_entry_ids ?? []) frozenEntryIds.add(Number(id));
    } else {
      existingMutableBlocks.push({
        blockKey: b.block_key,
        constituentEntryIds: (b.constituent_entry_ids ?? []).map(Number),
      });
    }
  }

  const quarantineById = new Map(quarantineRows.map((q) => [Number(q.toggl_entry_id), q]));

  const quarantineUpserts: Array<Record<string, unknown>> = [];
  const currentOverThresholdIds: number[] = [];
  const eligibleEntries: EligibleTogglEntry[] = [];

  for (const e of completed) {
    if (frozenEntryIds.has(e.id)) continue;

    const existingQ = quarantineById.get(e.id);
    // User-confirmed dismissals stay permanently excluded regardless of threshold edits
    if (existingQ?.status === 'dismissed') continue;

    const startAtMs = Date.parse(e.start);
    const rawStopMs = Date.parse(e.stop!);
    const verAtStart = resolveSettingsVersionAt(startAtMs, versions);
    const weight = getProjectWeight(e.project_id, verAtStart.config_json.toggl.project_weights);
    if (weight <= 0) continue;

    const thresholdSec = verAtStart.config_json.toggl.quarantine_threshold_minutes * 60;
    const isOverThreshold = e.duration > thresholdSec;

    if (isOverThreshold) {
      currentOverThresholdIds.push(e.id);
      quarantineUpserts.push({
        toggl_entry_id: e.id,
        workspace_id: e.workspace_id,
        project_id: e.project_id,
        description: e.description ?? '',
        start_at: e.start,
        raw_stop_at: e.stop,
        raw_duration_sec: e.duration,
      });

      if (!existingQ || existingQ.status === 'pending') {
        continue;
      }

      if (existingQ.status === 'capped' && existingQ.capped_duration_sec) {
        const clampedSec = Math.min(existingQ.capped_duration_sec, e.duration);
        eligibleEntries.push({
          entryId: e.id,
          projectId: e.project_id,
          description: e.description ?? '',
          startAtMs,
          stopAtMs: startAtMs + clampedSec * 1000,
          weight,
        });
        continue;
      }
      // approved -> include with raw stop
    }
    // Note: if user trimmed a previously runaway timer directly in Toggl below threshold,
    // ignore stale 'capped' override so the real trimmed Toggl duration scores cleanly!

    eligibleEntries.push({
      entryId: e.id,
      projectId: e.project_id,
      description: e.description ?? '',
      startAtMs,
      stopAtMs: rawStopMs,
      weight,
    });
  }

  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const rpcRes = await withFocusRevision(({effectsRevision,graceByDate})=>{
  const scored = stitchAndScoreSeclusion(eligibleEntries, versions, {
    graceByDate,
    ianaTimezone: tz,
  });
  const filtered = filterLookbackCandidateBlocks(scored, reconcileFromMs, existingMutableBlocks);

  const candidateBlocksPayload = filtered.map((b) => {
    let resolvedTitle = b.title;
    if (resolvedTitle === 'خلوة تركيز') {
      const resolvedProjectNames = Array.from(
        new Set(
          b.projectIds
            .filter((pid): pid is number => pid !== null)
            .map((pid) => projectNames.get(pid))
            .filter((name): name is string => Boolean(name && name.trim().length > 0))
        )
      );
      if (resolvedProjectNames.length > 0) {
        resolvedTitle = resolvedProjectNames.join(' · ');
      }
    }

    const heavyMinWeight = latestConfig.sect?.heavy_project_min_weight ?? 2.0;
    const hasHeavyProject = b.projectIds.some(
      (pid) => getProjectWeight(pid, latestConfig.toggl.project_weights) >= heavyMinWeight
    );

    return {
      block_key: b.blockKey, effects_revision:effectsRevision,heavy_runs:b.heavyRuns,
      settings_version_id: b.settingsVersionId,
      start_at: new Date(b.startAtMs).toISOString(),
      end_at: new Date(b.endAtMs).toISOString(),
      effective_date: formatIsoDateInTimezone(b.startAtMs, tz),
      active_seconds: b.activeSeconds,
      excluded_gap_seconds: b.excludedGapSeconds,
      constituent_entry_ids: b.constituentEntryIds,
      base_qi: b.baseQi,
      target_stones: b.targetStones,
      title: resolvedTitle,
      has_heavy_project: hasHeavyProject,
    };
  });

  const rawCachePayload = completed.map((e) => ({
    toggl_entry_id: e.id,
    workspace_id: e.workspace_id,
    project_id: e.project_id,
    description: e.description ?? '',
    start_at: e.start,
    stop_at: e.stop,
    duration_sec: e.duration,
  }));

  return dbRpc.applyTogglSync({
    lockOwnerId,
    freezeBefore: new Date(reconcileFromMs).toISOString(),
    quarantineUpserts,
    currentOverThresholdIds,
    reconcileFrom: new Date(reconcileFromMs).toISOString(),
    rawEntriesCache: rawCachePayload,
    activeEntryJson,
    candidateBlocks: candidateBlocksPayload,
    todayIso,
  });
  });

  if (rpcRes.status !== 200) {
    return {
      status: 'error',
      fetchedCount: wsEntries.length,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: String(rpcRes.body.error ?? 'SYNC_ERROR'),
      errorMessage: String(rpcRes.body.detail ?? 'Failed to commit Toggl sync'),
    };
  }

  return {
    status: 'ok',
    fetchedCount: wsEntries.length,
    qiDelta: Number(rpcRes.body.qiDelta ?? 0),
    stoneDelta: Number(rpcRes.body.stoneDelta ?? 0),
  };
}
