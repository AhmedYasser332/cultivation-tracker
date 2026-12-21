import { classifySettingsDiff } from '@/domain/cooling-off';
import { addDaysIso, formatIsoDateInTimezone } from '@/domain/dao-heart';
import { computeBundleOffers } from '@/domain/i18n/ar';
import { computeRealmProgress, validateRealmsList } from '@/domain/realms';
import type {
  AccountStateRow,
  PendingSettingChangeRow,
  RealmDefinition,
  SettingsConfig,
  SettingsVersionRow,
} from '@/domain/types';
import { SaveSettingsRequestSchema } from '@/domain/validation';
import { getEnv } from '@/server/config/env';
import { dbRpc } from '@/server/db/rpc';
import { fetchAllTableRows, getSupabaseAdmin } from '@/server/db/supabase';
import { validateSafeExternalUrl } from '@/server/security/crypto';

export async function promoteDuePendingIfNeeded(): Promise<void> {
  const db = getSupabaseAdmin();
  const { data } = await db
    .from('pending_settings_changes')
    .select('setting_key')
    .lte('effective_at', new Date().toISOString())
    .limit(1);

  if (data && data.length > 0) {
    await dbRpc.promoteDueSettings();
  }
}

export async function getLatestSettingsVersion(): Promise<SettingsVersionRow> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('settings_versions')
    .select('*')
    .order('version_num', { ascending: false })
    .limit(1)
    .single();

  if (error || !data) {
    throw new Error(`Failed to load latest settings_versions: ${error?.message ?? 'missing'}`);
  }
  return data as SettingsVersionRow;
}

export async function saveSettingsWithCoolingOff(
  rawBody: unknown,
  options: { isSettingsImport?: boolean } = {}
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = SaveSettingsRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      status: 400,
      body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues },
    };
  }

  const { expectedSettingsVersion, finalizeGate, config } = parsed.data;

  try {
    await validateSafeExternalUrl(config.mohasba.base_url);
  } catch (err) {
    return {
      status: 400,
      body: { error: 'VALIDATION_ERROR', detail: err instanceof Error ? err.message : 'Invalid Mohasba URL' },
    };
  }

  await promoteDuePendingIfNeeded();

  const db = getSupabaseAdmin();
  const { data: acct, error: acctErr } = await db
    .from('account_state')
    .select('*')
    .eq('id', 1)
    .single();

  if (acctErr || !acct) {
    throw new Error(`Failed to load account_state: ${acctErr?.message}`);
  }

  if (acct.gate_initialized && finalizeGate === false) {
    return {
      status: 400,
      body: { error: 'IMMUTABLE_GATE_FLAG' },
    };
  }

  const latest = await getLatestSettingsVersion();
  const classification = classifySettingsDiff(
    latest.config_json,
    config as SettingsConfig,
    Boolean(acct.gate_initialized)
  );

  const rpcRes = await dbRpc.saveSettings({
    expectedVersion: expectedSettingsVersion,
    immediateConfig: classification.immediateConfig,
    queuedChanges: classification.queuedCoolingOff,
    cancelledKeys: classification.cancelledPendingKeys,
    finalizeGate: Boolean(finalizeGate),
    changeSummary: options.isSettingsImport ? 'settings_imported' : 'settings_saved',
    isSettingsImport: Boolean(options.isSettingsImport),
  });

  if (rpcRes.status !== 200) {
    return rpcRes;
  }

  return {
    status: 200,
    body: {
      ...rpcRes.body,
      appliedImmediately: classification.appliedImmediately,
    },
  };
}

export async function replaceRealmsValidated(
  realms: RealmDefinition[]
): Promise<{ status: number; body: Record<string, unknown> }> {
  const check = validateRealmsList(realms);
  if (!check.ok) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', detail: check.error } };
  }
  return dbRpc.replaceRealms(realms);
}

export async function buildBootstrapSnapshot(): Promise<Record<string, unknown>> {
  await promoteDuePendingIfNeeded();

  const db = getSupabaseAdmin();
  const oneHourAgoIso = new Date(Date.now() - 3_600_000).toISOString();

  const [
    acctRes,
    latestSettings,
    pendingRes,
    realmsRes,
    quarantineCountRes,
    connectorsRes,
    budgetRes,
    recentRunsRes,
    customRewardsRes,
    togglProjectsRes,
    mohasbaCatalogRes,
  ] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    getLatestSettingsVersion(),
    db.from('pending_settings_changes').select('*').order('effective_at', { ascending: true }),
    db.from('realm_definitions').select('*').order('rank', { ascending: true }),
    db.from('toggl_quarantine').select('toggl_entry_id', { count: 'exact', head: true }).eq('status', 'pending'),
    db.from('connector_secrets').select('source, masked_hint, status, updated_at'),
    db.from('toggl_http_budget_log').select('requested_at').gt('requested_at', oneHourAgoIso).order('requested_at', { ascending: true }),
    db.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(30),
    db.from('custom_rewards').select('*').eq('is_archived', false).order('created_at', { ascending: true }),
    db.from('toggl_projects').select('*').eq('active', true).order('name', { ascending: true }),
    db.from('mohasba_catalog_cache').select('*').eq('id', 1).maybeSingle(),
  ]);

  if (acctRes.error || !acctRes.data) {
    throw new Error(`Failed to load account_state: ${acctRes.error?.message}`);
  }
  for (const [name, res] of [
    ['pending_settings_changes', pendingRes],
    ['realm_definitions', realmsRes],
    ['toggl_quarantine', quarantineCountRes],
    ['connector_secrets', connectorsRes],
    ['toggl_http_budget_log', budgetRes],
    ['sync_runs', recentRunsRes],
    ['custom_rewards', customRewardsRes],
    ['toggl_projects', togglProjectsRes],
    ['mohasba_catalog_cache', mohasbaCatalogRes],
  ] as const) {
    if (res.error) throw new Error(`Bootstrap query ${name} failed: ${res.error.message}`);
  }

  const accountState = acctRes.data as AccountStateRow;
  const settings = latestSettings.config_json;
  const realms = (realmsRes.data ?? []) as RealmDefinition[];
  const tz = settings.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const sevenDaysAgoIso = addDaysIso(todayIso, -6);

  const [blocksRes, manualTodayRes, allActiveBlocksRes, unlockedRows] = await Promise.all([
    db
      .from('seclusion_blocks')
      .select('*')
      .eq('is_active', true)
      .gte('effective_date', sevenDaysAgoIso)
      .order('start_at', { ascending: false }),
    db
      .from('ledger_entries')
      .select('stone_delta')
      .eq('source', 'manual')
      .eq('effective_date', todayIso),
    db
      .from('seclusion_blocks')
      .select('active_seconds, source')
      .eq('is_active', true)
      .order('active_seconds', { ascending: false })
      .limit(1),
    fetchAllTableRows<{ chapter_id: number }>({
      table: 'unlocked_chapters',
      select: 'chapter_id',
      orderColumn: 'chapter_id',
      filters: { novel_slug: settings.novel_gate.novel_slug },
    }),
  ]);

  const last7dBlocks = blocksRes.data ?? [];
  const todayBlocks = last7dBlocks.filter((b) => b.effective_date === todayIso);

  const verifiedTogglPbSec = allActiveBlocksRes.data?.[0]?.active_seconds ?? 0;
  const [{ data: manualFocusRows, error: mfErr }, { data: voidedManualRows, error: vmErr }] =
    await Promise.all([
      db
        .from('ledger_entries')
        .select('id, metadata_json')
        .eq('source', 'manual')
        .eq('kind', 'earn')
        .order('created_at', { ascending: false })
        .limit(200),
      db.from('voided_manual_entries').select('original_ledger_id'),
    ]);
  if (mfErr) throw new Error(`Bootstrap manual focus query failed: ${mfErr.message}`);
  if (vmErr) throw new Error(`Bootstrap voided manual query failed: ${vmErr.message}`);

  const voidedIds = new Set((voidedManualRows ?? []).map((v) => Number(v.original_ledger_id)));

  let maxManualSec = 0;
  for (const row of manualFocusRows ?? []) {
    if (voidedIds.has(Number(row.id))) continue;
    const meta = row.metadata_json as Record<string, unknown> | null;
    if (meta && meta.mode === 'focus' && typeof meta.duration_minutes === 'number') {
      maxManualSec = Math.max(maxManualSec, meta.duration_minutes * 60);
    }
  }

  const manualStonesUsedToday = Math.max(
    0,
    (manualTodayRes.data ?? []).reduce((sum, r) => sum + Number(r.stone_delta ?? 0), 0)
  );

  const runs = recentRunsRes.data ?? [];
  const lastSyncedBySource: Record<'toggl' | 'timestripe' | 'mohasba', string | null> = {
    toggl: null,
    timestripe: null,
    mohasba: null,
  };
  let globalLastSyncedAt: string | null = null;
  for (const r of runs) {
    const src = r.source as 'toggl' | 'timestripe' | 'mohasba';
    const ts = (r.finished_at ?? r.started_at) as string | null;
    if (ts && (r.status === 'ok' || r.status === 'partial')) {
      if (!lastSyncedBySource[src]) lastSyncedBySource[src] = ts;
      if (!globalLastSyncedAt) globalLastSyncedAt = ts;
    }
  }

  const budgetRows = budgetRes.data ?? [];
  const budgetUsed = budgetRows.length;
  const nextAvailableAt =
    budgetUsed >= 12 && budgetRows[0]?.requested_at
      ? new Date(Date.parse(budgetRows[0].requested_at) + 3_600_000).toISOString()
      : null;

  const unlockedSet = new Set(unlockedRows.map((r) => r.chapter_id));
  let nextLockedChapter = settings.novel_gate.grandfathered_until_chapter + 1;
  while (unlockedSet.has(nextLockedChapter)) {
    nextLockedChapter += 1;
  }

  const realmProgress = computeRealmProgress(
    Number(accountState.cumulative_qi),
    accountState.current_realm_rank,
    realms,
    settings.progression.realm_pacing_scale
  );

  return {
    serverNow: new Date().toISOString(),
    authRequired: getEnv().AUTH_REQUIRED,
    todayIso,
    accountState,
    realmProgress,
    settings,
    settingsVersion: latestSettings.version_num,
    pendingCoolingOff: (pendingRes.data ?? []) as PendingSettingChangeRow[],
    realms,
    todayBlocks,
    last7dBlocks,
    manualStonesUsedToday,
    personalBests: {
      verifiedTogglSeconds: verifiedTogglPbSec,
      overallSeconds: Math.max(verifiedTogglPbSec, maxManualSec),
    },
    activeSeclusion: accountState.toggl_active_entry_json,
    pendingQuarantineCount: quarantineCountRes.count ?? 0,
    novelGateQuickState: {
      novelSlug: settings.novel_gate.novel_slug,
      grandfatheredUntil: settings.novel_gate.grandfathered_until_chapter,
      singleChapterCost: settings.novel_gate.single_chapter_cost,
      nextLockedChapter,
      unlockedCount: unlockedRows.length,
      unlockedChapters: Array.from(unlockedSet).sort((a, b) => a - b),
      bundles: computeBundleOffers(settings.novel_gate),
    },
    syncStatus: {
      lastSyncedAt: globalLastSyncedAt,
      bySource: lastSyncedBySource,
      togglBudgetUsed: budgetUsed,
      togglBudgetLimit: 12,
      togglNextAvailableAt: nextAvailableAt,
      recentRuns: runs.slice(0, 10),
    },
    customRewards: customRewardsRes.data ?? [],
    connectorsSummary: connectorsRes.data ?? [],
    togglProjects: (togglProjectsRes.data ?? []).map((p) => ({
      toggl_project_id: Number(p.project_id),
      workspace_id: Number(p.workspace_id),
      name: String(p.name),
      color: (p.color as string | null) ?? null,
      active: Boolean(p.active),
      synced_at: String(p.fetched_at),
    })),
    mohasbaCatalog: mohasbaCatalogRes.data ?? null,
  };
}
