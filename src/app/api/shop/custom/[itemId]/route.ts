import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from '@/server/security/auth';
import { archiveCustomReward, updateCustomReward } from '@/server/services/shop-service';

export const dynamic = 'force-dynamic';

export async function PATCH(
  req: Request,
  context: { params: Promise<{ itemId: string }> }
) {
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

  const { itemId } = await context.params;
  const res = await updateCustomReward(itemId, body);
  return jsonNoStore(res.body, res.status);
}

export async function DELETE(
  req: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const { itemId } = await context.params;
  const res = await archiveCustomReward(itemId);
  return jsonNoStore(res.body, res.status);
}
