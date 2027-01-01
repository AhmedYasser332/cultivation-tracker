import {getWave3State} from '@/server/services/wave3-state-service'
import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import { computeBundleOffers, computeDebtGateStatus } from '@/domain/i18n/ar';
import { getEnv } from '@/server/config/env';
import { fetchAllTableRows, getSupabaseAdmin } from '@/server/db/supabase';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';
import { purchaseBundle, unlockNovelChapter } from '@/server/services/shop-service';

async function getDailyBorrowedStones(todayIso: string): Promise<number> {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('ledger_entries')
    .select('stone_delta, metadata_json')
    .eq('source', 'novel_gate')
    .eq('kind', 'unlock_chapter')
    .eq('effective_date', todayIso);
  if (error || !data) return 0;
  let total = 0;
  for (const row of data) {
    const meta = (row.metadata_json ?? {}) as Record<string, unknown>;
    if (meta.payment_method === 'debt') {
      const borrowed = Number(meta.borrowed_amount);
      total += Number.isFinite(borrowed) ? borrowed : Math.abs(Number(row.stone_delta ?? 0));
    }
  }
  return total;
}

export async function verifyNovelSessionEpoch(
  req: Request
): Promise<{ ok: true; sessionEpoch: number } | { ok: false; status: 401; error: 'SESSION_REVOKED' }> {
  const env = getEnv();
  const requireEpoch = env.NOVEL_GATE_AUTH_REQUIRED ?? env.AUTH_REQUIRED;
  if (!requireEpoch) {
    return { ok: true, sessionEpoch: 1 };
  }

  const headerVal = req.headers.get('x-novel-session-epoch');
  const provided = headerVal ? Number(headerVal) : Number.NaN;
  if (!Number.isInteger(provided) || provided < 1) {
    return { ok: false, status: 401, error: 'SESSION_REVOKED' };
  }

  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from('owner_auth')
    .select('session_epoch')
    .eq('id', 1)
    .maybeSingle();

  if (error || !data || data.session_epoch !== provided) {
    return { ok: false, status: 401, error: 'SESSION_REVOKED' };
  }

  return { ok: true, sessionEpoch: data.session_epoch };
}

export async function getNovelGateState(novelSlug: string): Promise<Record<string, unknown>> {
  await promoteDuePendingIfNeeded();

  const db = getSupabaseAdmin();
  const [acctRes, latestSettings, unlockedRows] = await Promise.all([
    db.from('account_state').select('*').eq('id', 1).single(),
    getLatestSettingsVersion(),
    fetchAllTableRows<{ chapter_id: number }>({
      table: 'unlocked_chapters',
      select: 'chapter_id',
      orderColumn: 'chapter_id',
      filters: { novel_slug: novelSlug },
    }),
  ]);

  if (acctRes.error || !acctRes.data) {
    throw new Error(`Failed to load account_state: ${acctRes.error?.message}`);
  }

  const gate = latestSettings.config_json.novel_gate;
  const tz = latestSettings.config_json.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const dailyBorrowed = await getDailyBorrowedStones(todayIso);
  const stoneBalance = Number(acctRes.data.stone_balance);
  const wave=await getWave3State()
  const debtStatus = computeDebtGateStatus(wave.waiverActive?{...gate,debt_surcharge_pct:0}:gate, stoneBalance, dailyBorrowed);

  return {
    novelSlug,
    grandfatheredUntil: gate.grandfathered_until_chapter,
    unlockedChapters: unlockedRows.map((r) => r.chapter_id),
    singleChapterCost: gate.single_chapter_cost,
    stoneBalance,
    creditBalance: Number(acctRes.data.credit_balance),
    debtStatus, waiverActive: wave.waiverActive,
    bundles: computeBundleOffers(gate),
    stateVersion: `${acctRes.data.settings_version}:${acctRes.data.stone_balance}:${acctRes.data.credit_balance}:${unlockedRows.length}:${dailyBorrowed}:${wave.shopRevision}:${wave.effectsRevision}`,
  };
}

export async function authorizeNovelChapter(
  novelSlug: string,
  chapterId: number
): Promise<{ status: number; body: Record<string, unknown> }> {
  if (!novelSlug || !Number.isInteger(chapterId) || chapterId < 1) {
    return { status: 400, body: { error: 'VALIDATION_ERROR' } };
  }

  await promoteDuePendingIfNeeded();

  const db = getSupabaseAdmin();
  const [acctRes, latestSettings, unlockedRes] = await Promise.all([
    db.from('account_state').select('stone_balance, credit_balance').eq('id', 1).single(),
    getLatestSettingsVersion(),
    db
      .from('unlocked_chapters')
      .select('chapter_id')
      .eq('novel_slug', novelSlug)
      .eq('chapter_id', chapterId)
      .maybeSingle(),
  ]);

  if (acctRes.error || !acctRes.data) {
    throw new Error(`Failed to load account_state: ${acctRes.error?.message}`);
  }
  if (unlockedRes.error) {
    throw new Error(`Failed to query unlocked_chapters: ${unlockedRes.error.message}`);
  }

  const gate = latestSettings.config_json.novel_gate;
  const isAuthorized = chapterId <= gate.grandfathered_until_chapter || Boolean(unlockedRes.data);

  if (isAuthorized) {
    return {
      status: 200,
      body: { authorized: true, chapterId },
    };
  }

  const tz = latestSettings.config_json.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);
  const dailyBorrowed = await getDailyBorrowedStones(todayIso);
  const stoneBalance = Number(acctRes.data.stone_balance);
  const wave=await getWave3State()
  const debtStatus = computeDebtGateStatus(wave.waiverActive?{...gate,debt_surcharge_pct:0}:gate, stoneBalance, dailyBorrowed);

  return {
    status: 403,
    body: {
      locked: true,
      chapterId,
      singleChapterCost: gate.single_chapter_cost,
      stoneBalance,
      creditBalance: Number(acctRes.data.credit_balance),
      debtStatus, waiverActive: wave.waiverActive,
      bundles: computeBundleOffers(gate),
    },
  };
}

export async function gateUnlockChapter(params: {
  rawBody?: unknown;
  novelSlug: string;
  chapterId: number;
  idemKey: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  return unlockNovelChapter({
    rawBody: params.rawBody,
    novelSlug: params.novelSlug,
    chapterId: params.chapterId,
    idemKey: params.idemKey,
    route: `/api/v1/gate/novels/${params.novelSlug}/chapters/${params.chapterId}/unlock`,
  });
}

export async function gatePurchaseBundle(params: {
  bundleId: string;
  idemKey: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  return purchaseBundle({
    rawBody: { bundleId: params.bundleId },
    idemKey: params.idemKey,
    route: `/api/v1/gate/bundles/${params.bundleId}/purchase`,
  });
}
