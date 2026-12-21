import { jsonNoStore, requireGateSecret, requireIdempotencyKey } from '@/server/security/auth';
import { gatePurchaseBundle, verifyNovelSessionEpoch } from '@/server/services/gate-service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ bundleId: string }> }
) {
  const secretErr = requireGateSecret(req);
  if (secretErr) return secretErr;

  const epoch = await verifyNovelSessionEpoch(req);
  if (!epoch.ok) return jsonNoStore({ error: epoch.error }, epoch.status);

  const idem = requireIdempotencyKey(req);
  if (!idem.ok) return idem.response;

  const { bundleId } = await context.params;
  const res = await gatePurchaseBundle({
    bundleId,
    idemKey: idem.key,
  });
  return jsonNoStore(res.body, res.status);
}
