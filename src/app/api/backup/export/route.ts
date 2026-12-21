import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { exportWorkspaceBackup } from '@/server/services/backup-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const backup = await exportWorkspaceBackup();
  const stamp = new Date().toISOString().slice(0, 10);
  return jsonNoStore(backup, 200, {
    'Content-Disposition': `attachment; filename="cultivation-backup-${stamp}.json"`,
  });
}
