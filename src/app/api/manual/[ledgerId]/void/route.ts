import {
  jsonNoStore,
  requireIdempotencyKey,
  requireOwnerMutation,
  requireOwnerSession,
} from '@/server/security/auth';
import { voidManualEntry } from '@/server/services/manual-service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ ledgerId: string }> }
) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const idem = requireIdempotencyKey(req);
  if (!idem.ok) return idem.response;

  const { ledgerId } = await context.params;
  const parsedId = Number(ledgerId);
  const res = await voidManualEntry({
    ledgerId: parsedId,
    idemKey: idem.key,
    route: `/api/manual/${parsedId}/void`,
  });
  return jsonNoStore(res.body, res.status);
}
