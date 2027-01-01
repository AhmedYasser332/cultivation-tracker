import {getWave3State} from '@/server/services/wave3-state-service'
import {isDeepStrictEqual} from 'node:util'
import { classifySettingsDiff } from '@/domain/cooling-off';
import { addDaysIso, applyDaoHeartModifiers, formatIsoDateInTimezone, getIsoDayOfWeek } from '@/domain/dao-heart';
import { buildJourneyHeatmap, evaluateStaminaBadges } from '@/domain/gamification';
import { computeBundleOffers, computeDebtGateStatus } from '@/domain/i18n/ar';
import { evaluatePavilionCatalog, normalizeActiveEffects } from '@/domain/pavilion';
import { computeRealmProgress, validateRealmsList } from '@/domain/realms';
import { getIsoWeekBounds } from '@/domain/sect';
import type {
  AccountStateRow,
  PendingSettingChangeRow,
  RealmDefinition,
  SettingsConfig,
  SettingsVersionRow,
} from '@/domain/types';
import { SaveSettingsRequestSchema, SettingsConfigSchema } from '@/domain/validation';
import { getEnv } from '@/server/config/env';
import { dbRpc } from '@/server/db/rpc';
import { fetchAllTableRows, getSupabaseAdmin } from '@/server/db/supabase';
import { validateSafeExternalUrl } from '@/server/security/crypto';
import { evaluateSectSnapshotFromData } from '@/server/services/sect-service';
import {
  buildInnerWorldSnapshot,
  loadInnerWorldStateRow,
  resolveEffectiveMaxDaoHeartBonus,
} from '@/server/services/inner-world-service';

export async function promoteDuePendingIfNeeded(): Promise<void> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('pending_settings_changes')
    .select('setting_key')
    .lte('effective_at', new Date().toISOString())
    .limit(1);

  if (error) throw new Error(`Pending settings query failed: ${error.message}`);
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
  const row = data as SettingsVersionRow;
  const parsedCfg = SettingsConfigSchema.safeParse(row.config_json);
  return parsedCfg.success
    ? { ...row, config_json: parsedCfg.data as SettingsConfig }
    : row;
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

  const { expectedVersion, finalizeGate, config } = parsed.data;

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
  if (latest.version_num !== expectedVersion) {
    return { status: 409, body: { error: 'SETTINGS_VERSION_CONFLICT', currentSettingsVersion: latest.version_num } };
  }
  if (!isDeepStrictEqual(config.pavilion.items,latest.config_json.pavilion.items)) {
    return {status:400,body:{error:'USE_SHOP_CATALOG'}}
  }
  const classification = classifySettingsDiff(
    latest.config_json,
    config as SettingsConfig,
    Boolean(acct.gate_initialized)
  );

  const rpcRes = await dbRpc.saveSettings({
    expectedVersion,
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
    wave,
    togglProjectsRes,
    mohasbaCatalogRes,
    innerWorldRow,
  ] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    getLatestSettingsVersion(),
    db.from('pending_settings_changes').select('*').order('effective_at', { ascending: true }),
    db.from('realm_definitions').select('*').order('rank', { ascending: true }),
    db.from('toggl_quarantine').select('toggl_entry_id', { count: 'exact', head: true }).eq('status', 'pending'),
    db.from('connector_secrets').select('source, masked_hint, status, updated_at'),
    db.from('toggl_http_budget_log').select('requested_at').gt('requested_at', oneHourAgoIso).order('requested_at', { ascending: true }),
    db.from('sync_runs').select('*').order('started_at', { ascending: false }).limit(30),
    getWave3State(),
    db.from('toggl_projects').select('*').eq('active', true).order('name', { ascending: true }),
    db.from('mohasba_catalog_cache').select('*').eq('id', 1).maybeSingle(),
    loadInnerWorldStateRow(),
  ]);
  const customRewards: [] = [];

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
  const yesterdayIso = addDaysIso(todayIso, -1);
  const sevenDaysAgoIso = addDaysIso(todayIso, -6);
  const days120AgoIso = addDaysIso(todayIso, -119);
  const days14AgoIso = addDaysIso(todayIso, -14);

  const [
    blocks120Res,
    manualTodayRes,
    allActiveBlocksRes,
    unlockedRows,
    sectClaimsRes,
    chronicleRes,
    tribulationsRes,
    pavilionPurchasesRes,
    pendingQuarantineRowsRes,
    todayBehavioralLedgerRes,
    todayGraceActivationRes,
  ] = await Promise.all([
    db
      .from('seclusion_blocks')
      .select('*')
      .eq('is_active', true)
      .gte('effective_date', days120AgoIso)
      .order('start_at', { ascending: false })
      .limit(5000),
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
    db.from('sect_mission_claims').select('claim_key, claimed_at').order('claimed_at', { ascending: false }).limit(500),
    db.from('breakthrough_chronicle').select('*').order('reached_at', { ascending: false }).limit(50),
    db.from('tribulation_evaluations').select('*').gte('eval_date', days120AgoIso).order('eval_date', { ascending: false }),
    db.from('pavilion_purchases').select('item_id, effective_date, period_week, cost_stones, purchased_at').gte('effective_date', days14AgoIso).order('purchased_at', { ascending: false }),
    db.from('toggl_quarantine').select('toggl_entry_id, start_at').eq('status', 'pending'),
    db
      .from('ledger_entries')
      .select('kind, stone_delta, metadata_json')
      .eq('effective_date', todayIso)
      .in('kind', ['ice_breaker_bonus', 'debt_warmup_ticket', 'unlock_chapter']),
    db.from('grace_day_activations').select('eval_date').eq('eval_date', todayIso).maybeSingle(),
  ]);

  for (const [name, res] of [
    ['seclusion_blocks_120d', blocks120Res],
    ['manual_today', manualTodayRes],
    ['seclusion_blocks_pb', allActiveBlocksRes],
    ['sect_mission_claims', sectClaimsRes],
    ['breakthrough_chronicle', chronicleRes],
    ['tribulation_evaluations', tribulationsRes],
    ['pavilion_purchases', pavilionPurchasesRes],
    ['pending_quarantine_rows', pendingQuarantineRowsRes],
    ['behavioralLedger', todayBehavioralLedgerRes],
    ['graceActivation', todayGraceActivationRes],
  ] as const) {
    if (res.error) throw new Error(`Bootstrap query ${name} failed: ${res.error.message}`);
  }

  const blocks120d = blocks120Res.data ?? [];
  const last7dBlocks = blocks120d.filter((b) => String(b.effective_date) >= sevenDaysAgoIso);
  const todayBlocks = last7dBlocks.filter((b) => String(b.effective_date) === todayIso);

  const todayEntryIds = Array.from(
    new Set(
      todayBlocks.flatMap((b) =>
        Array.isArray(b.constituent_entry_ids) ? (b.constituent_entry_ids as unknown[]).map(Number) : []
      )
    )
  );
  const todayEntryProjectMap = new Map<number, number | null>();
  if (todayEntryIds.length > 0) {
    const { data: rawTodayRows, error: rawTodayErr } = await db
      .from('toggl_raw_entries_cache')
      .select('toggl_entry_id, project_id')
      .in('toggl_entry_id', todayEntryIds);
    if (rawTodayErr) throw new Error(`Bootstrap raw entries query failed: ${rawTodayErr.message}`);
    for (const r of rawTodayRows ?? []) {
      todayEntryProjectMap.set(Number(r.toggl_entry_id), r.project_id === null ? null : Number(r.project_id));
    }
  }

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

  accountState.dao_heart_incense_bonus=wave.incensePoints;
  accountState.dao_heart_incense_date=wave.incensePoints?todayIso:null;
  const effectiveDaoHeart = applyDaoHeartModifiers({
    rawScorePct: Number(accountState.dao_heart_score ?? 0),
    todayIso,
    tribulationDebuff: Number(accountState.dao_heart_tribulation_debuff ?? 0),
    tribulationDate: accountState.dao_heart_tribulation_date ?? null,
    incenseBonus: Number(accountState.dao_heart_incense_bonus ?? 0),
    incenseDate: accountState.dao_heart_incense_date ?? null,
    floorPct: settings.mohasba.dao_heart_floor,
    maxBonusPct: resolveEffectiveMaxDaoHeartBonus(
      settings.mohasba.max_dao_heart_bonus_pct,
      innerWorldRow.landmarks_json
    ),
  });

  effectiveDaoHeart.effectiveScorePct=wave.effectiveScore;
  effectiveDaoHeart.effectiveBonusPct=wave.effectiveBonusPct;
  const innerWorld = await buildInnerWorldSnapshot({
    densityBonusBp:wave.densityBonusBp,
    accountState,
    innerWorldRow,
    settings,
    todayIso,
    effectiveDaoHeartScore: effectiveDaoHeart.effectiveScorePct,
    tribulationActiveToday: effectiveDaoHeart.activeDebuff > 0,
  });

  const activeEffects = normalizeActiveEffects({...accountState.active_effects_json,
    inner_demon_ward_active:wave.steadfastWardActive, dao_title_unlocked:wave.titleUnlocked,
    bottleneck_pill_active:wave.bottleneckBonusQi>0, meridian_elixir_charges:wave.sessionOffer?.charges??0,
    meridian_elixir_armed_at:wave.sessionOffer?.starts_at??null});
  const recentPurchases = (pavilionPurchasesRes.data ?? []).map((p) => ({
    item_id: String(p.item_id),
    effective_date: String(p.effective_date),
    period_week: String(p.period_week),
  }));

  const hasLeaveTalismanToday=wave.leaveToday;
  const hasExtendedSandglassToday=wave.graceMinutes>wave.baseMicroBreakGraceMinutes;
  const hasBountyScrollToday=wave.bountyToday;

  const claimedKeys = new Set((sectClaimsRes.data ?? []).map((c) => String(c.claim_key)));
  const sectSnapshot = await evaluateSectSnapshotFromData({
    todayIso,
    accountState,
    settings,
    blocks: blocks120d.map((b) => ({
      effective_date: String(b.effective_date),
      active_seconds: Number(b.active_seconds ?? 0),
      constituent_entry_ids: Array.isArray(b.constituent_entry_ids)
        ? (b.constituent_entry_ids as unknown[]).map(Number)
        : [],
    })),
    todayEntryProjectMap,
    verifiedPbSeconds: verifiedTogglPbSec,
    claimedKeys,
    totalClaims: claimedKeys.size,
    weeklyAcceleratorMinutes:wave.weeklyAcceleratorMinutes,effectiveScore:wave.effectiveScore,
    bountyScrollActiveToday: hasBountyScrollToday,
    landmarks: innerWorldRow.landmarks_json,
  });

  const pavilionCatalog = evaluatePavilionCatalog({
    todayIso,
    pavilionConfig: settings.pavilion,
    sectContribution: Number(accountState.sect_contribution ?? 0),
    stoneBalance: Number(accountState.stone_balance ?? 0),
    activeEffects,
    recentPurchases,
    effectiveDaoHeartScore: effectiveDaoHeart.effectiveScorePct,
    activeTribulationDebuff: effectiveDaoHeart.activeDebuff,
  });

  const chronicleRows = chronicleRes.data ?? [];
  const tribulationRows = tribulationsRes.data ?? [];
  const breakthroughDates = new Set<string>(
    chronicleRows.map((c) => formatIsoDateInTimezone(Date.parse(String(c.reached_at)), tz))
  );
  const penalizedDates = new Set<string>(
    tribulationRows.filter((t) => t.status === 'penalized').map((t) => String(t.eval_date))
  );

  const journeyHeatmap = buildJourneyHeatmap({
    todayIso,
    daysCount: 120,
    blocks: blocks120d.map((b) => ({
      effective_date: String(b.effective_date),
      active_seconds: Number(b.active_seconds ?? 0),
    })),
    breakthroughDates,
    penalizedDates,
  });

  const staminaBadges = evaluateStaminaBadges({
    verifiedPbSeconds: verifiedTogglPbSec,
    currentRealmRank: accountState.current_realm_rank,
    effectiveDaoHeartScore: effectiveDaoHeart.effectiveScorePct,
    totalSectClaims: claimedKeys.size,
  });

  const todayActiveSeconds = todayBlocks.reduce((sum, b) => sum + Number(b.active_seconds ?? 0), 0);
  const isRestDayToday = settings.tribulation.rest_days.includes(getIsoDayOfWeek(todayIso));
  const hasGraceDayToday = Boolean(todayGraceActivationRes.data);
  const pausedYesterdayByQuarantine = (pendingQuarantineRowsRes.data ?? []).some((q) => {
    const ms = Date.parse(String(q.start_at));
    return Number.isFinite(ms) && formatIsoDateInTimezone(ms, tz) === yesterdayIso;
  });

  const behavioralLedger = todayBehavioralLedgerRes.data ?? [];
  const iceBreakerEarnedToday = behavioralLedger.some((r) => r.kind === 'ice_breaker_bonus');
  const debtWarmupClaimedToday = behavioralLedger.some((r) => r.kind === 'debt_warmup_ticket');
  let dailyBorrowedStones = 0;
  for (const r of behavioralLedger) {
    if (r.kind === 'unlock_chapter') {
      const meta = (r.metadata_json ?? {}) as Record<string, unknown>;
      if (meta.payment_method === 'debt') {
        const amt = Number(meta.borrowed_amount);
        dailyBorrowedStones += Number.isFinite(amt) ? amt : Math.abs(Number(r.stone_delta ?? 0));
      }
    }
  }
  const debtStatus = computeDebtGateStatus(
    wave.waiverActive?{...settings.novel_gate,debt_surcharge_pct:0}:settings.novel_gate,
    Number(accountState.stone_balance ?? 0),
    dailyBorrowedStones
  );
  const { weekKey: currentWeekKey } = getIsoWeekBounds(todayIso);
  const gracePassMaxBank = Math.max(1, settings.tribulation.grace_pass_max_bank ?? 2);
  const storedGracePasses = Math.max(0, Number(accountState.grace_passes_available ?? 1));
  const effectiveGracePassesAvailable =
    accountState.grace_pass_last_refill_week !== currentWeekKey
      ? Math.min(gracePassMaxBank, storedGracePasses + 1)
      : storedGracePasses;

  return {
    ...wave,
    authRequired: getEnv().AUTH_REQUIRED,
    todayIso,
    accountState,
    effectiveDaoHeart,
    activeEffects,
    todayPavilionFlags: {
      hasLeaveTalismanToday,
      hasExtendedSandglassToday,
      hasBountyScrollToday,
    },
    realmProgress,
    settings,
    settingsVersion: latestSettings.version_num,
    pendingCoolingOff: (pendingRes.data ?? []) as PendingSettingChangeRow[],
    realms,
    todayBlocks:todayBlocks.map(b=>({...b,projectName:[...new Set((b.constituent_entry_ids as number[]).map(id=>{
      const pid=todayEntryProjectMap.get(Number(id));
      return (togglProjectsRes.data??[]).find(p=>Number(p.project_id)===pid)?.name;
    }).filter(Boolean))].join(' · ')||null})),
    last7dBlocks,
    manualStonesUsedToday,
    personalBests: {
      verifiedTogglSeconds: verifiedTogglPbSec,
      overallSeconds: Math.max(verifiedTogglPbSec, maxManualSec),
    },
    activeSeclusion: accountState.toggl_active_entry_json,
    pendingQuarantineCount: quarantineCountRes.count ?? 0,
    innerWorld,
    sectSnapshot,
    pavilionCatalog,
    journeyHeatmap,
    staminaBadges,
    breakthroughChronicle: chronicleRows,
    tribulationStatus: {
      enabled: settings.tribulation.enabled,
      dailyMinMinutes: settings.tribulation.daily_min_minutes,
      todayActiveSeconds,
      isRestDayToday,
      hasLeaveTalismanToday,
      hasGraceDayToday,
      gracePassesAvailable: effectiveGracePassesAvailable,
      gracePassMaxBank,
      innerDemonWardActive: activeEffects.inner_demon_ward_active,
      pausedYesterdayByQuarantine,
      yesterdayEvaluation: tribulationRows.find((t) => String(t.eval_date) === yesterdayIso) ?? null,
      recentEvaluations: tribulationRows.slice(0, 7),
    },
    behavioralStatus: {
      iceBreakerEnabled: settings.toggl.ice_breaker_enabled ?? true,
      iceBreakerMinMinutes: settings.toggl.ice_breaker_min_minutes ?? 25,
      iceBreakerStones: settings.toggl.ice_breaker_stones ?? 15,
      heavyProjectMinWeight: settings.sect.heavy_project_min_weight ?? 2.0,
      iceBreakerEarnedToday,
      debtWarmupClaimedToday,
      todayActiveSeconds,
      gracePassesAvailable: effectiveGracePassesAvailable,
      gracePassMaxBank,
      hasGraceDayToday,
      isRestDayToday,
      debtStatus,
    },
    novelGateQuickState: {
      novelSlug: settings.novel_gate.novel_slug,
      grandfatheredUntil: settings.novel_gate.grandfathered_until_chapter,
      singleChapterCost: settings.novel_gate.single_chapter_cost,
      nextLockedChapter,
      unlockedCount: unlockedRows.length,
      unlockedChapters: Array.from(unlockedSet).sort((a, b) => a - b),
      bundles: computeBundleOffers(settings.novel_gate),
      debtStatus,
    },
    syncStatus: {
      lastSyncedAt: globalLastSyncedAt,
      bySource: lastSyncedBySource,
      togglBudgetUsed: budgetUsed,
      togglBudgetLimit: 12,
      togglNextAvailableAt: nextAvailableAt,
      recentRuns: runs.slice(0, 10),
    },
    customRewards,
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
