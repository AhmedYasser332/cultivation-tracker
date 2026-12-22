import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from '@/server/security/auth';
import { updateEquippedDaoTitle } from '@/server/services/pavilion-service';

export const dynamic = 'force-dynamic';

export async function PATCH(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  const res = await updateEquippedDaoTitle(body);
  return jsonNoStore(res.body, res.status);
}
