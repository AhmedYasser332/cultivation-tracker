import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import { purchasePavilion } from './shop-settlement-service';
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

  const itemId = parsed.data.itemId;
  const latest = await getLatestSettingsVersion();
  const tz = latest.config_json.account.iana_timezone || 'Africa/Cairo';
  const effectiveDate = formatIsoDateInTimezone(Date.now(), tz);
  const { weekKey } = getIsoWeekBounds(effectiveDate);
  const paramsHash = sha256Hex(JSON.stringify({ itemId, effectiveDate }));

  return purchasePavilion({
    itemId,
    title: '',
    effectiveDate,
    periodWeek: weekKey,
    // Signature compatibility only. SQL resolves all economic arguments.
    defaultCost: 0,minContribution: 0,dailyLimit: null,weeklyLimit: null,maxHeld: null,
    sameDayUnique:false,oneTimeUnlock:false,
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
