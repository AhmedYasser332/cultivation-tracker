import { applyDaoHeartModifiers, formatIsoDateInTimezone } from '@/domain/dao-heart';
import {
  normalizeTimestripeHorizon,
  planTimestripeReconciliation,
  type TimestripePersistedGoal,
  type TimestripeRemoteGoal,
} from '@/domain/reconciliation';
import { loadDecryptedConnectorSecret, saveEncryptedConnectorSecret } from '@/server/connectors/secrets-vault';
import { dbRpc } from '@/server/db/rpc';
import { fetchAllTableRows, getSupabaseAdmin } from '@/server/db/supabase';
import { safeConnectorFetch } from '@/server/security/crypto';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';

const TIMESTRIPE_API_BASE = 'https://timestripe.com/api/v3';
const MAX_PAGES_PER_SPACE = 20;

interface RawTimestripeSpace {
  id: string;
  name?: string;
  title?: string;
}

interface RawTimestripeGoal {
  id: string;
  space_id?: string;
  title?: string;
  name?: string;
  horizon?: string | null;
  checked?: boolean;
  completed?: boolean;
}

export async function testAndSaveTimestripeConnection(
  apiKey: string
): Promise<
  | { ok: true; maskedHint: string; spaces: Array<{ id: string; name: string }> }
  | { ok: false; status: number; error: string; detail?: string }
> {
  let res: Response;
  try {
    res = await safeConnectorFetch(`${TIMESTRIPE_API_BASE}/spaces/`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${apiKey.trim()}` },
    });
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: 'INTERNAL_ERROR',
      detail: err instanceof Error ? err.message : 'Timestripe request failed',
    };
  }

  if (res.status === 401 || res.status === 403) {
    return { ok: false, status: 400, error: 'VALIDATION_ERROR', detail: 'مفتاح Timestripe غير صالح' };
  }
  if (!res.ok) {
    return { ok: false, status: 502, error: 'INTERNAL_ERROR', detail: `Timestripe HTTP ${res.status}` };
  }

  const payload = (await res.json()) as { results?: RawTimestripeSpace[] } | RawTimestripeSpace[];
  const list = Array.isArray(payload) ? payload : payload.results ?? [];
  const spaces = list.map((s) => ({ id: String(s.id), name: s.name ?? s.title ?? String(s.id) }));

  const { maskedHint } = await saveEncryptedConnectorSecret({
    source: 'timestripe',
    plaintext: apiKey.trim(),
  });

  return { ok: true, maskedHint, spaces };
}

export interface TimestripeSyncResult {
  status: 'ok' | 'error';
  fetchedCount: number;
  qiDelta: number;
  stoneDelta: number;
  errorCode?: string;
  errorMessage?: string;
}

export async function executeTimestripeSync(
  lockOwnerId: string,
  renewLease: () => Promise<void>
): Promise<TimestripeSyncResult> {
  await promoteDuePendingIfNeeded();

  const stored = await loadDecryptedConnectorSecret('timestripe');
  if (!stored) return { status: 'ok', fetchedCount: 0, qiDelta: 0, stoneDelta: 0 };

  const db = getSupabaseAdmin();
  const [acctRes, activeVersion] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    getLatestSettingsVersion(),
  ]);

  if (acctRes.error || !acctRes.data) {
    throw new Error(`Missing account_state: ${acctRes.error?.message}`);
  }

  const cfg = activeVersion.config_json;
  if (!cfg.timestripe.enabled) {
    return { status: 'ok', fetchedCount: 0, qiDelta: 0, stoneDelta: 0 };
  }

  let targetSpaceIds = cfg.timestripe.space_ids.filter((s) => s.trim().length > 0);
  if (targetSpaceIds.length === 0) {
    const spacesRes = await safeConnectorFetch(`${TIMESTRIPE_API_BASE}/spaces/`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${stored.secret}` },
    });
    if (!spacesRes.ok) {
      return {
        status: 'error',
        fetchedCount: 0,
        qiDelta: 0,
        stoneDelta: 0,
        errorCode: `TIMESTRIPE_HTTP_${spacesRes.status}`,
        errorMessage: `Timestripe /spaces/ returned HTTP ${spacesRes.status}`,
      };
    }
    const payload = (await spacesRes.json()) as { results?: RawTimestripeSpace[] } | RawTimestripeSpace[];
    const list = Array.isArray(payload) ? payload : payload.results ?? [];
    targetSpaceIds = list.map((s) => String(s.id)).filter(Boolean);
    if (targetSpaceIds.length === 0) {
      return { status: 'ok', fetchedCount: 0, qiDelta: 0, stoneDelta: 0 };
    }
  }

  const remoteGoals: TimestripeRemoteGoal[] = [];
  let lastRenewMs = Date.now();

  for (const spaceId of targetSpaceIds) {
    let nextUrl: string | null = `${TIMESTRIPE_API_BASE}/goals/?space_id=${encodeURIComponent(spaceId)}`;
    let pages = 0;

    while (nextUrl && pages < MAX_PAGES_PER_SPACE) {
      if (Date.now() - lastRenewMs >= 60_000) {
        await renewLease();
        lastRenewMs = Date.now();
      }

      const res = await safeConnectorFetch(nextUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${stored.secret}` },
      });

      if (!res.ok) {
        return {
          status: 'error',
          fetchedCount: remoteGoals.length,
          qiDelta: 0,
          stoneDelta: 0,
          errorCode: `TIMESTRIPE_HTTP_${res.status}`,
          errorMessage: `Timestripe returned HTTP ${res.status}`,
        };
      }

      const data = (await res.json()) as { next?: string | null; results?: RawTimestripeGoal[] } | RawTimestripeGoal[];
      const items = Array.isArray(data) ? data : data.results ?? [];

      for (const g of items) {
        remoteGoals.push({
          id: String(g.id),
          space_id: String(g.space_id ?? spaceId),
          title: (g.title ?? g.name ?? 'هدف Timestripe').trim(),
          horizon: normalizeTimestripeHorizon(g.horizon),
          checked: Boolean(g.checked ?? g.completed ?? false),
        });
      }

      nextUrl = !Array.isArray(data) && typeof data.next === 'string' && data.next.startsWith(TIMESTRIPE_API_BASE)
        ? data.next
        : null;
      pages += 1;
    }
  }

  // Load ALL persisted goals via deterministic keyset pagination (zero 1,000-row truncation)
  const persistedGoals = await fetchAllTableRows<TimestripePersistedGoal & Record<string, unknown>>({
    table: 'timestripe_goals_state',
    select: '*',
    orderColumn: 'goal_id',
  });

  const remoteIds = new Set(remoteGoals.map((g) => g.id));
  const selectedSpaces = new Set(targetSpaceIds);
  const sevenDaysAgoMs = Date.now() - 7 * 86_400_000;
  const confirmedAbsentReversals = new Set<string>();

  // Safe Reversal Rule: explicitly verify absent goals in selected spaces via GET /v3/goals/{id}/ (trailing slash!)
  for (const prev of persistedGoals) {
    if (prev.status !== 'credited' || !prev.first_credited_at) continue;
    if (!selectedSpaces.has(prev.space_id)) continue;
    if (remoteIds.has(prev.goal_id)) continue;
    if (Date.parse(prev.first_credited_at) < sevenDaysAgoMs) continue;

    if (Date.now() - lastRenewMs >= 60_000) {
      await renewLease();
      lastRenewMs = Date.now();
    }

    try {
      const checkRes = await safeConnectorFetch(
        `${TIMESTRIPE_API_BASE}/goals/${encodeURIComponent(prev.goal_id)}/`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${stored.secret}` },
        }
      );

      if (checkRes.status === 404) {
        confirmedAbsentReversals.add(prev.goal_id);
      } else if (checkRes.ok) {
        const single = (await checkRes.json()) as RawTimestripeGoal;
        if (!Boolean(single.checked ?? single.completed ?? false)) {
          confirmedAbsentReversals.add(prev.goal_id);
        }
      }
    } catch {
      // Network/5xx -> never falsely claw back!
    }
  }

  const nowMs = Date.now();
  const tz = cfg.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(nowMs, tz);
  const effDh = applyDaoHeartModifiers({
    rawScorePct: Number(acctRes.data.dao_heart_score ?? 0),
    todayIso,
    tribulationDebuff: Number(acctRes.data.dao_heart_tribulation_debuff ?? 0),
    tribulationDate: acctRes.data.dao_heart_tribulation_date ?? null,
    incenseBonus: Number(acctRes.data.dao_heart_incense_bonus ?? 0),
    incenseDate: acctRes.data.dao_heart_incense_date ?? null,
    floorPct: cfg.mohasba.dao_heart_floor,
    maxBonusPct: cfg.mohasba.max_dao_heart_bonus_pct,
  });

  const plan = planTimestripeReconciliation({
    nowMs,
    ianaTimezone: tz,
    activeVersion,
    daoHeartBonusPct: effDh.effectiveBonusPct,
    existingSpaceBaselines: (acctRes.data.timestripe_space_baselines ?? {}) as Record<string, string>,
    selectedSpaceIds: targetSpaceIds,
    remoteGoals,
    persistedGoals,
    confirmedAbsentReversals,
  });

  const rpcRes = await dbRpc.applyTimestripeSync({
    lockOwnerId,
    newSpaceBaselines: plan.newSpaceBaselines,
    goalOps: plan.ops,
  });

  if (rpcRes.status !== 200) {
    return {
      status: 'error',
      fetchedCount: remoteGoals.length,
      qiDelta: 0,
      stoneDelta: 0,
      errorCode: String(rpcRes.body.error ?? 'SYNC_ERROR'),
      errorMessage: 'Failed to commit Timestripe sync',
    };
  }

  return {
    status: 'ok',
    fetchedCount: remoteGoals.length,
    qiDelta: Number(rpcRes.body.qiDelta ?? 0),
    stoneDelta: Number(rpcRes.body.stoneDelta ?? 0),
  };
}
