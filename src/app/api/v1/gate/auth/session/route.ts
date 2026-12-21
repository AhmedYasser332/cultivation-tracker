import { jsonNoStore, requireGateSecret } from '@/server/security/auth';
import { verifyNovelSessionEpoch } from '@/server/services/gate-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const secretErr = requireGateSecret(req);
  if (secretErr) return secretErr;

  const epoch = await verifyNovelSessionEpoch(req);
  if (!epoch.ok) {
    return jsonNoStore({ error: epoch.error }, epoch.status);
  }

  return jsonNoStore({ ok: true, sessionEpoch: epoch.sessionEpoch }, 200);
}
