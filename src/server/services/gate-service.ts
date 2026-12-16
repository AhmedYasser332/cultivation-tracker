import { computeBundleOffers } from '@/domain/i18n/ar';
import { getEnv } from '@/server/config/env';
import { fetchAllTableRows, getSupabaseAdmin } from '@/server/db/supabase';
import { getLatestSettingsVersion, promoteDuePendingIfNeeded } from '@/server/services/settings-service';
import { purchaseBundle, unlockNovelChapter } from '@/server/services/shop-service';

export async function verifyNovelSessionEpoch(
  req: Request
): Promise<{ ok: true; sessionEpoch: number } | { ok: false; status: 401; error: 'SESSION_REVOKED' }> {
  if (!getEnv().AUTH_REQUIRED) {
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
  return {
    novelSlug,
    grandfatheredUntil: gate.grandfathered_until_chapter,
    unlockedChapters: unlockedRows.map((r) => r.chapter_id),
    singleChapterCost: gate.single_chapter_cost,
    stoneBalance: Number(acctRes.data.stone_balance),
    creditBalance: Number(acctRes.data.credit_balance),
    bundles: computeBundleOffers(gate),
    stateVersion: `${acctRes.data.settings_version}:${acctRes.data.stone_balance}:${acctRes.data.credit_balance}:${unlockedRows.length}`,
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

  return {
    status: 403,
    body: {
      locked: true,
      chapterId,
      singleChapterCost: gate.single_chapter_cost,
      stoneBalance: Number(acctRes.data.stone_balance),
      creditBalance: Number(acctRes.data.credit_balance),
      bundles: computeBundleOffers(gate),
    },
  };
}

export async function gateUnlockChapter(params: {
  novelSlug: string;
  chapterId: number;
  idemKey: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  return unlockNovelChapter({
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
