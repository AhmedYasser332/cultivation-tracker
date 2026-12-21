import {
  jsonNoStore,
  requireIdempotencyKey,
  requireOwnerMutation,
  requireOwnerSession,
} from '@/server/security/auth';
import { redeemCustomReward } from '@/server/services/shop-service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ itemId: string }> }
) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const idem = requireIdempotencyKey(req);
  if (!idem.ok) return idem.response;

  const { itemId } = await context.params;
  const res = await redeemCustomReward({
    itemId,
    idemKey: idem.key,
    route: `/api/shop/custom/${itemId}/redeem`,
  });
  return jsonNoStore(res.body, res.status);
}
