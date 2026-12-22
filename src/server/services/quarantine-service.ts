import { addDaysIso, formatIsoDateInTimezone } from '@/domain/dao-heart';
import { filterLookbackCandidateBlocks } from '@/domain/reconciliation';
import {
  getProjectWeight,
  resolveSettingsVersionAt,
  scoreManualFocusSession,
  stitchAndScoreSeclusion,
  subtractIntervals,
  type EligibleTogglEntry,
} from '@/domain/seclusion';
import type { SettingsVersionRow } from '@/domain/types';
import { QuarantineResolveRequestSchema } from '@/domain/validation';
import { computeTogglReconcileFromMs } from '@/server/connectors/toggl';
import { dbRpc } from '@/server/db/rpc';
import { fetchAllTableRows, getSupabaseAdmin } from '@/server/db/supabase';
import { randomTokenHex, sha256Hex } from '@/server/security/crypto';
import { promoteDuePendingIfNeeded } from '@/server/services/settings-service';

export async function listPendingQuarantine() {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('toggl_quarantine')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch quarantine items: ${error.message}`);
  }
  return data ?? [];
}

export async function resolveQuarantineItem(params: {
  entryId: number;
  rawBody: unknown;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = QuarantineResolveRequestSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const { action, expectedStatus, cappedDurationMinutes } = parsed.data;
  const paramsHash = sha256Hex(JSON.stringify({ entryId: params.entryId, ...parsed.data }));

  await promoteDuePendingIfNeeded();

  const db = getSupabaseAdmin();
  const [qRes, acctRes, versionsAsc] = await Promise.all([
    db.from('toggl_quarantine').select('*').eq('toggl_entry_id', params.entryId).maybeSingle(),
    db.from('account_state').select('*').eq('id', 1).single(),
    fetchAllTableRows<SettingsVersionRow & Record<string, unknown>>({
      table: 'settings_versions',
      select: '*',
      orderColumn: 'version_num',
    }),
  ]);
  if (qRes.error) throw new Error(`Failed to fetch quarantine row: ${qRes.error.message}`);
  if (acctRes.error || !acctRes.data) throw new Error(`Failed to fetch account_state: ${acctRes.error?.message}`);
  const versions = versionsAsc.slice().reverse();

  if (!qRes.data) {
    return { status: 404, body: { error: 'NOT_FOUND' } };
  }
  const qItem = qRes.data;

  const latestCfg = versions[0]!.config_json;
  const tz = latestCfg.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);

  // Dismiss requires no block reconciliation or Toggl lock
  if (action === 'dismiss') {
    return dbRpc.resolveQuarantine({
      entryId: params.entryId,
      action: 'dismiss',
      expectedStatus,
      cappedDurationSec: null,
      isLate: false,
      lockOwnerId: null,
      expectedCacheSyncedAt: null,
      freezeBefore: null,
      candidateBlocks: null,
      lateBlock: null,
      idemKey: params.idemKey,
      route: params.route,
      paramsHash,
      todayIso,
    });
  }

  const cappedSec =
    action === 'cap'
      ? (cappedDurationMinutes ?? 0) * 60
      : null;

  if (action === 'cap' && (!cappedSec || cappedSec < 60 || cappedSec > qItem.raw_duration_sec)) {
    return {
      status: 400,
      body: { error: 'VALIDATION_ERROR', detail: 'cappedDurationMinutes must be between 1 min and raw duration' },
    };
  }

  const startAtMs = Date.parse(qItem.start_at);
  const effStopMs =
    action === 'cap' ? startAtMs + cappedSec! * 1000 : Date.parse(qItem.raw_stop_at);

  const computeLateResolution = async (activeVersions: SettingsVersionRow[], activeTz: string) => {
    // Subtract ALL active seclusion_blocks (frozen OR mutable) and include block_key in select for keyset pagination
    const activeBlocks = await fetchAllTableRows<{ block_key: string; start_at: string; end_at: string }>({
      table: 'seclusion_blocks',
      select: 'block_key, start_at, end_at',
      orderColumn: 'block_key',
      filters: { is_active: true },
    });

    const remaining = subtractIntervals(
      { startAtMs, endAtMs: effStopMs },
      activeBlocks.map((b) => ({
        startAtMs: Date.parse(b.start_at),
        endAtMs: Date.parse(b.end_at),
      }))
    );

    const remainingSec = remaining.reduce(
      (sum, r) => sum + Math.max(0, Math.round((r.endAtMs - r.startAtMs) / 1000)),
      0
    );

    let lateBlock: Record<string, unknown> | null = null;
    if (remainingSec > 0) {
      const ver = resolveSettingsVersionAt(startAtMs, activeVersions);
      const weight = getProjectWeight(qItem.project_id ?? null, ver.config_json.toggl.project_weights);
      if (weight > 0) {
        const scored = scoreManualFocusSession(remainingSec / 60, weight, ver.config_json, 0);
        lateBlock = {
          settings_version_id: ver.id,
          start_at: new Date(remaining[0]!.startAtMs).toISOString(),
          end_at: new Date(remaining[remaining.length - 1]!.endAtMs).toISOString(),
          effective_date: formatIsoDateInTimezone(startAtMs, activeTz),
          active_seconds: remainingSec,
          base_qi: scored.baseQi,
          target_stones: scored.rawStones,
          title: qItem.description || 'خلوة معتمدة من الحجر الصحي',
        };
      }
    }

    return dbRpc.resolveQuarantine({
      entryId: params.entryId,
      action,
      expectedStatus,
      cappedDurationSec: cappedSec,
      isLate: true,
      lockOwnerId: null,
      expectedCacheSyncedAt: null,
      freezeBefore: null,
      candidateBlocks: null,
      lateBlock,
      idemKey: params.idemKey,
      route: params.route,
      paramsHash,
      todayIso: formatIsoDateInTimezone(Date.now(), activeTz),
    });
  };

  const reconcileFromMs = computeTogglReconcileFromMs(
    Date.now(),
    tz,
    acctRes.data.toggl_baseline_connected_at ?? null
  );

  if (effStopMs < reconcileFromMs) {
    return computeLateResolution(versions, tz);
  }

  // Non-late resolution: acquire sync:toggl lock, reconcile strictly over toggl_raw_entries_cache (0 Toggl HTTP calls)
  const lockOwnerId = `quarantine:${randomTokenHex(8)}`;
  const acquired = await dbRpc.acquireSyncLock('sync:toggl', lockOwnerId, 120);
  if (!acquired) {
    return { status: 409, body: { error: 'SYNC_IN_PROGRESS' } };
  }

  try {
    await promoteDuePendingIfNeeded();

    const [freshAcctRes, freshVersionsAsc, rawCache, allBlocks, allQuarantine] = await Promise.all([
      db.from('account_state').select('*').eq('id', 1).single(),
      fetchAllTableRows<SettingsVersionRow & Record<string, unknown>>({
        table: 'settings_versions',
        select: '*',
        orderColumn: 'version_num',
      }),
      fetchAllTableRows<{
        toggl_entry_id: number;
        workspace_id: number;
        project_id: number | null;
        description: string | null;
        start_at: string;
        stop_at: string;
        duration_sec: number;
      }>({ table: 'toggl_raw_entries_cache', select: '*', orderColumn: 'toggl_entry_id' }),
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
      }>({
        table: 'toggl_quarantine',
        select: 'toggl_entry_id, status, capped_duration_sec',
        orderColumn: 'toggl_entry_id',
      }),
    ]);

    if (freshAcctRes.error || !freshAcctRes.data) {
      throw new Error(`Failed to reload account_state: ${freshAcctRes.error?.message}`);
    }

    const freshVersions = freshVersionsAsc.slice().reverse();
    const freshTz = freshVersions[0]!.config_json.account.iana_timezone || 'Africa/Cairo';
    const freshReconcileFromMs = computeTogglReconcileFromMs(
      Date.now(),
      freshTz,
      freshAcctRes.data.toggl_baseline_connected_at ?? null
    );

    // Re-check lateness under lock after cooling-off promotion / midnight rollover
    if (effStopMs < freshReconcileFromMs) {
      return await computeLateResolution(freshVersions, freshTz);
    }

    const hasMutableBlocks = allBlocks.some((b) => !b.is_frozen && Date.parse(b.end_at) >= freshReconcileFromMs);
    if (rawCache.length === 0 && hasMutableBlocks) {
      return { status: 409, body: { error: 'TOGGL_SYNC_REQUIRED' } };
    }

    const frozenEntryIds = new Set<number>();
    const existingMutableBlocks: Array<{ blockKey: string; constituentEntryIds: number[] }> = [];
    for (const b of allBlocks) {
      if (b.is_frozen || Date.parse(b.end_at) < freshReconcileFromMs) {
        for (const id of b.constituent_entry_ids ?? []) frozenEntryIds.add(Number(id));
      } else {
        existingMutableBlocks.push({
          blockKey: b.block_key,
          constituentEntryIds: (b.constituent_entry_ids ?? []).map(Number),
        });
      }
    }

    const qMap = new Map(allQuarantine.map((q) => [Number(q.toggl_entry_id), q]));
    // Apply the newly resolved quarantine state in-memory for stitching
    qMap.set(params.entryId, {
      toggl_entry_id: params.entryId,
      status: action === 'cap' ? 'capped' : 'approved',
      capped_duration_sec: cappedSec,
    });

    const eligibleEntries: EligibleTogglEntry[] = [];
    const seenIds = new Set<number>();

    const entriesPool = [...rawCache];
    if (!entriesPool.some((e) => Number(e.toggl_entry_id) === params.entryId)) {
      entriesPool.push({
        toggl_entry_id: qItem.toggl_entry_id,
        workspace_id: qItem.workspace_id,
        project_id: qItem.project_id,
        description: qItem.description,
        start_at: qItem.start_at,
        stop_at: qItem.raw_stop_at,
        duration_sec: qItem.raw_duration_sec,
      });
    }

    for (const e of entriesPool) {
      const id = Number(e.toggl_entry_id);
      if (seenIds.has(id) || frozenEntryIds.has(id)) continue;
      seenIds.add(id);

      const qState = qMap.get(id);
      if (qState?.status === 'dismissed') continue;

      const sMs = Date.parse(e.start_at);
      const stopMs = Date.parse(e.stop_at);
      const ver = resolveSettingsVersionAt(sMs, freshVersions);
      const weight = getProjectWeight(e.project_id ?? null, ver.config_json.toggl.project_weights);
      if (weight <= 0) continue;

      const overThreshold = e.duration_sec > ver.config_json.toggl.quarantine_threshold_minutes * 60;
      if (overThreshold) {
        if (!qState || qState.status === 'pending') continue;
        if (qState.status === 'capped' && qState.capped_duration_sec) {
          const clamped = Math.min(qState.capped_duration_sec, e.duration_sec);
          eligibleEntries.push({
            entryId: id,
            projectId: e.project_id ?? null,
            description: e.description ?? '',
            startAtMs: sMs,
            stopAtMs: sMs + clamped * 1000,
            weight,
          });
          continue;
        }
      }

      eligibleEntries.push({
        entryId: id,
        projectId: e.project_id ?? null,
        description: e.description ?? '',
        startAtMs: sMs,
        stopAtMs: stopMs,
        weight,
      });
    }

    const freshTodayIso = formatIsoDateInTimezone(Date.now(), freshTz);
    const freshReconcileFromDate = formatIsoDateInTimezone(freshReconcileFromMs, freshTz);
    const { data: sandglassRows } = await db
      .from('pavilion_purchases')
      .select('effective_date')
      .eq('item_id', 'extended_sandglass')
      .gte('effective_date', addDaysIso(freshReconcileFromDate, -1));
    const extendedGraceDates = new Set<string>(
      (sandglassRows ?? []).map((r) => String(r.effective_date))
    );

    const scored = stitchAndScoreSeclusion(eligibleEntries, freshVersions, {
      extendedGraceDates,
      ianaTimezone: freshTz,
    });
    const filtered = filterLookbackCandidateBlocks(scored, freshReconcileFromMs, existingMutableBlocks);

    const candidateBlocks = filtered.map((b) => ({
      block_key: b.blockKey,
      settings_version_id: b.settingsVersionId,
      start_at: new Date(b.startAtMs).toISOString(),
      end_at: new Date(b.endAtMs).toISOString(),
      effective_date: formatIsoDateInTimezone(b.startAtMs, freshTz),
      active_seconds: b.activeSeconds,
      excluded_gap_seconds: b.excludedGapSeconds,
      constituent_entry_ids: b.constituentEntryIds,
      base_qi: b.baseQi,
      target_stones: b.targetStones,
      title: b.title,
    }));

    return await dbRpc.resolveQuarantine({
      entryId: params.entryId,
      action,
      expectedStatus,
      cappedDurationSec: cappedSec,
      isLate: false,
      lockOwnerId,
      expectedCacheSyncedAt: freshAcctRes.data?.toggl_cache_synced_at ?? null,
      freezeBefore: new Date(freshReconcileFromMs).toISOString(),
      candidateBlocks,
      lateBlock: null,
      idemKey: params.idemKey,
      route: params.route,
      paramsHash,
      todayIso: freshTodayIso,
    });
  } finally {
    await dbRpc.releaseSyncLock('sync:toggl', lockOwnerId).catch(() => undefined);
  }
}
