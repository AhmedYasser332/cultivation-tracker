import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { buildBootstrapSnapshot } from '@/server/services/settings-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const snapshot = await buildBootstrapSnapshot();
  return jsonNoStore(snapshot, 200);
}
