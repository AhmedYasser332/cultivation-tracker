import { dbRpc } from '@/server/db/rpc';
import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from '@/server/security/auth';

export const dynamic = 'force-dynamic';

export async function DELETE(
  req: Request,
  context: { params: Promise<{ key: string }> }
) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const { key } = await context.params;
  const decodedKey = decodeURIComponent(key);
  const res = await dbRpc.cancelPendingSetting(decodedKey);
  return jsonNoStore(res.body, res.status);
}
