import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { listPendingQuarantine } from '@/server/services/quarantine-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const items = await listPendingQuarantine();
  return jsonNoStore({ items }, 200);
}
