import {
  addDaysIso,
  buildMohasbaActionNameMap,
  computeDaoHeart,
  formatIsoDateInTimezone,
  resolveMohasbaLogicalDate,
  type MohasbaActionLike,
  type MohasbaDailyLogLike,
  type MohasbaSettingsLike,
} from '@/domain/dao-heart';
import { planMohasbaReconciliation, type MohasbaPersistedState } from '@/domain/reconciliation';
import type { SettingsVersionRow } from '@/domain/types';
import {
  loadDecryptedConnectorSecret,
  markConnectorNeedsReconnect,
  saveEncryptedConnectorSecret,
} from '@/server/connectors/secrets-vault';
import { dbRpc } from '@/server/db/rpc';
import { fetchAllTableRows, getSupabaseAdmin } from '@/server/db/supabase';
import { safeConnectorFetch, validateSafeExternalUrl } from '@/server/security/crypto';
import {
  loadInnerWorldStateRow,
  resolveEffectiveMaxDaoHeartBonus,
} from '@/server/services/inner-world-service';
import { promoteDuePendingIfNeeded } from '@/server/services/settings-service';

interface MohasbaBootstrapPayload {
  server_now?: string;
  settings?: MohasbaSettingsLike;
  periods?: Array<Record<string, unknown>>;
  actions?: MohasbaActionLike[];
  daily_logs?: MohasbaDailyLogLike[];
}

export async function connectMohasbaWithNativeLogin(params: {
  baseUrl: string;
  username: string;
  password: string;
  baselineMode?: 'today' | 'tomorrow';
  ianaTimezone: string;
}): Promise<
  | { ok: true; maskedHint: string; logicalDate: string }
  | { ok: false; status: number; error: string; detail?: string }
> {
  let validUrl: URL;
  try {
    validUrl = await validateSafeExternalUrl(params.baseUrl);
  } catch (err) {
    return {
      ok: false,
      status: 400,
      error: 'VALIDATION_ERROR',
      detail: err instanceof Error ? err.message : 'Invalid Mohasba URL',
    };
  }

  const origin = validUrl.origin;
  let loginRes: Response;
  try {
    loginRes = await safeConnectorFetch(`${origin}/api/auth/native/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: params.username,
        password: params.password,
        device_label: 'Cultivation Tracker',
        platform: 'desktop_linux',
        client_version: '1.0.0',
      }),
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: 'INTERNAL_ERROR',
      detail: err instanceof Error ? err.message : 'Mohasba login request failed',
    };
  }

  if (loginRes.status === 401 || loginRes.status === 403) {
    return { ok: false, status: 400, error: 'VALIDATION_ERROR', detail: 'بيانات دخول المحاسبة غير صحيحة' };
  }
  if (!loginRes.ok) {
    return { ok: false, status: 502, error: 'INTERNAL_ERROR', detail: `Mohasba HTTP ${loginRes.status}` };
  }

  const loginBody = (await loginRes.json()) as { token?: string; access_token?: string; device_token?: string };
  const deviceToken = loginBody.token ?? loginBody.access_token ?? loginBody.device_token;
  if (!deviceToken || typeof deviceToken !== 'string') {
    return { ok: false, status: 502, error: 'INTERNAL_ERROR', detail: 'Mohasba returned no device token' };
  }

  // Fetch initial bootstrap to resolve Mohasba logical date AND immediately cache actions catalog
  let logicalDate = resolveMohasbaLogicalDate(Date.now(), { iana_timezone: params.ianaTimezone }, params.ianaTimezone);
  let initialBoot: MohasbaBootstrapPayload | null = null;
  try {
    const bootRes = await safeConnectorFetch(`${origin}/api/bootstrap`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${deviceToken}` },
    });
    if (bootRes.ok) {
      const boot = (await bootRes.json()) as MohasbaBootstrapPayload;
      initialBoot = boot;
      const serverNowMs = boot.server_now ? Date.parse(boot.server_now) : Date.now();
      logicalDate = resolveMohasbaLogicalDate(
        Number.isFinite(serverNowMs) ? serverNowMs : Date.now(),
        boot.settings ?? {},
        params.ianaTimezone
      );
    }
  } catch {
    // Non-fatal fallback to civil logicalDate
  }

  const baselineDate = params.baselineMode === 'tomorrow' ? addDaysIso(logicalDate, 1) : logicalDate;

  // Password is NEVER persisted — only encrypted mhs_dt_* device token
  const { maskedHint } = await saveEncryptedConnectorSecret({
    source: 'mohasba',
    plaintext: deviceToken,
    initialBaseline: baselineDate,
  });

  if (initialBoot && Array.isArray(initialBoot.actions)) {
    const db = getSupabaseAdmin();
    await db.from('mohasba_catalog_cache').upsert(
      {
        id: 1,
        periods_json: Array.isArray(initialBoot.periods) ? initialBoot.periods : [],
        actions_json: initialBoot.actions,
        mohasba_settings_json: initialBoot.settings ?? {},
        fetched_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
  }

  return { ok: true, maskedHint, logicalDate };
}

export interface MohasbaSyncResult {
  status: 'ok' | 'needs_reconnect' | 'error';
  fetchedCount: number;
  qiDelta: number;
  stoneDelta: number;
  daoHeartScore?: number;
  daoHeartBonusPct?: number;
  errorCode?: string;
  errorMessage?: string;
}

export async function executeMohasbaSync(lockOwnerId: string): Promise<MohasbaSyncResult> {
  await promoteDuePendingIfNeeded();

  const stored = await loadDecryptedConnectorSecret('mohasba');
  if (!stored) {
    return { status: 'ok', fetchedCount: 0, qiDelta: 0, stoneDelta: 0 };
  }
  if (stored.status === 'needs_reconnect') {
    return {
      status: 'needs_reconnect',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: 'MOHASBA_NEEDS_RECONNECT',
      errorMessage: 'Mohasba requires re-authentication',
    };
  }

  const db = getSupabaseAdmin();
  const [acctRes, versionsAsc, iwRow] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    fetchAllTableRows<SettingsVersionRow & Record<string, unknown>>({
      table: 'settings_versions',
      select: '*',
      orderColumn: 'version_num',
    }),
    loadInnerWorldStateRow(),
  ]);

  if (acctRes.error || !acctRes.data) {
    throw new Error(`Missing account_state: ${acctRes.error?.message}`);
  }

  const versions = versionsAsc.slice().reverse();
  const cfg = versions[0]!.config_json;
  if (!cfg.mohasba.enabled) {
    return { status: 'ok', fetchedCount: 0, qiDelta: 0, stoneDelta: 0 };
  }

  // Request-time DNS/IP SSRF validation
  let validUrl: URL;
  try {
    validUrl = await validateSafeExternalUrl(cfg.mohasba.base_url);
  } catch (err) {
    return {
      status: 'error',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: 'SSRF_BLOCKED',
      errorMessage: err instanceof Error ? err.message : 'Blocked Mohasba URL',
    };
  }

  // Full-window GET /api/bootstrap (NO ?since= parameter so hard-deleted rows are always detected)
  const res = await safeConnectorFetch(`${validUrl.origin}/api/bootstrap`, {
    method: 'GET',
    headers: { Authorization: `Bearer ${stored.secret}` },
  });

  if (res.status === 401) {
    await markConnectorNeedsReconnect('mohasba');
    return {
      status: 'needs_reconnect',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: 'MOHASBA_TOKEN_EXPIRED',
      errorMessage: 'Mohasba device token expired (401)',
    };
  }

  if (!res.ok) {
    return {
      status: 'error',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: `MOHASBA_HTTP_${res.status}`,
      errorMessage: `Mohasba returned HTTP ${res.status}`,
    };
  }

  const boot = (await res.json()) as MohasbaBootstrapPayload;
  if (!boot || !Array.isArray(boot.actions) || !Array.isArray(boot.daily_logs)) {
    return {
      status: 'error',
      fetchedCount: 0,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: 'MOHASBA_MALFORMED_PAYLOAD',
      errorMessage: 'Mohasba /api/bootstrap payload missing actions or daily_logs arrays',
    };
  }
  const serverNowMs = boot.server_now ? Date.parse(boot.server_now) : Date.now();
  const safeNowMs = Number.isFinite(serverNowMs) ? serverNowMs : Date.now();
  const mohasbaSettings = boot.settings ?? {};
  const actions = boot.actions;
  const dailyLogs = boot.daily_logs;
  const periods = Array.isArray(boot.periods) ? boot.periods : [];
  const tz = cfg.account.iana_timezone || 'Africa/Cairo';

  const dh = computeDaoHeart({
    serverNowMs: safeNowMs,
    mohasbaSettings,
    actions,
    dailyLogs,
    actionRules: cfg.mohasba.action_rules,
    floorPct: cfg.mohasba.dao_heart_floor,
    maxBonusPct: resolveEffectiveMaxDaoHeartBonus(
      cfg.mohasba.max_dao_heart_bonus_pct,
      iwRow.landmarks_json
    ),
    fallbackTimezone: tz,
  });

  const persistedStates = await fetchAllTableRows<MohasbaPersistedState & Record<string, unknown>>({
    table: 'mohasba_sync_state',
    select: '*',
    orderColumn: 'external_key',
  });

  const actionNames = buildMohasbaActionNameMap(actions, periods);

  const ops = planMohasbaReconciliation({
    currentLogicalDate: dh.currentLogicalDate,
    baselineDate: acctRes.data.mohasba_baseline_date,
    ianaTimezone: mohasbaSettings.iana_timezone || tz,
    dailyLogs,
    actionNames,
    persistedStates,
    settingsVersions: versions,
  });

  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const rpcRes = await dbRpc.applyMohasbaSync({
    lockOwnerId,
    daoHeartScore: dh.scorePct,
    daoHeartBonusPct: dh.bonusPct,
    catalogPeriods: periods,
    catalogActions: actions,
    catalogSettings: mohasbaSettings,
    stateOps: ops.map(({ was_qadaa, completed_at, ...base }) => ({ ...base, was_qadaa, completed_at })),
    todayIso,
  });

  if (rpcRes.status !== 200) {
    return {
      status: 'error',
      fetchedCount: dailyLogs.length,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: String(rpcRes.body.error ?? 'SYNC_ERROR'),
      errorMessage: 'Failed to commit Mohasba sync',
    };
  }

  return {
    status: 'ok',
    fetchedCount: dailyLogs.length,
    qiDelta: Number(rpcRes.body.qiDelta ?? 0),
    stoneDelta: Number(rpcRes.body.stoneDelta ?? 0),
    daoHeartScore: Number(rpcRes.body.effectiveDaoHeartScore ?? dh.scorePct),
    daoHeartBonusPct: Number(rpcRes.body.effectiveDaoHeartBonusPct ?? dh.bonusPct),
  };
}
