import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { getSyncDiagnostics } from '@/server/services/sync-orchestrator';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const diagnostics = await getSyncDiagnostics();
  return jsonNoStore(diagnostics, 200);
}
