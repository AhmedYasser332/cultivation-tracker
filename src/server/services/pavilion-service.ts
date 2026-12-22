import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import { getPavilionItemById } from '@/domain/pavilion';
import { getIsoWeekBounds } from '@/domain/sect';
import { DaoTitleUpdateSchema, PavilionBuyRequestSchema } from '@/domain/validation';
import { dbRpc } from '@/server/db/rpc';
import { sha256Hex } from '@/server/security/crypto';
import { getLatestSettingsVersion } from '@/server/services/settings-service';

export async function buyPavilionItem(params: {
  rawBody: unknown;
  idemKey: string;
  route: string;
}): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = PavilionBuyRequestSchema.safeParse(params.rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const item = getPavilionItemById(parsed.data.itemId);
  const latest = await getLatestSettingsVersion();
  const tz = latest.config_json.account.iana_timezone || 'Africa/Cairo';
  const effectiveDate = formatIsoDateInTimezone(Date.now(), tz);
  const { weekKey } = getIsoWeekBounds(effectiveDate);
  const paramsHash = sha256Hex(JSON.stringify({ itemId: item.id, effectiveDate }));

  return dbRpc.buyPavilionItem({
    itemId: item.id,
    title: item.nameAr,
    effectiveDate,
    periodWeek: weekKey,
    defaultCost: item.defaultCostStones,
    minContribution: item.minContribution,
    dailyLimit: item.dailyLimit,
    weeklyLimit: item.weeklyLimit,
    maxHeld: item.maxHeld,
    sameDayUnique: item.sameDayUnique,
    oneTimeUnlock: item.oneTimeUnlock,
    idemKey: params.idemKey,
    route: params.route,
    paramsHash,
  });
}

export async function updateEquippedDaoTitle(
  rawBody: unknown
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = DaoTitleUpdateSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const nextTitle =
    parsed.data.title && parsed.data.title.trim().length > 0 ? parsed.data.title.trim() : null;
  return dbRpc.setDaoTitle(nextTitle);
}
