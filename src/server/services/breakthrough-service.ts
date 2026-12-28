import { formatIsoDateInTimezone } from '@/domain/dao-heart';
import { BreakthroughRequestSchema } from '@/domain/validation';
import { dbRpc } from '@/server/db/rpc';
import { getLatestSettingsVersion } from '@/server/services/settings-service';

export async function attemptBreakthrough(
  rawBody: unknown, idemKey?:string
): Promise<{ status: number; body: Record<string, unknown> }> {
  const parsed = BreakthroughRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { status: 400, body: { error: 'VALIDATION_ERROR', issues: parsed.error.issues } };
  }

  const latest = await getLatestSettingsVersion();
  const tz = latest.config_json.account.iana_timezone || 'Africa/Cairo';
  const todayIso = formatIsoDateInTimezone(Date.now(), tz);

  // Foundation eligibility & Rank 23/33 gates are computed atomically inside SQL rpc_breakthrough under advisory lock
  return dbRpc.breakthrough(parsed.data.expectedRank, parsed.data.claimAll, todayIso,idemKey);
}
