import { jsonNoStore, requireCronSecret } from '@/server/security/auth';
import { runSchedulerTick } from '@/server/services/scheduler';
import { registerAllSyncPollHandlers } from '@/server/services/sync-orchestrator';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const secretErr = requireCronSecret(req);
  if (secretErr) return secretErr;

  registerAllSyncPollHandlers();
  const result = await runSchedulerTick({ forceAll: false });
  return jsonNoStore({ ok: true, result }, 200);
}
