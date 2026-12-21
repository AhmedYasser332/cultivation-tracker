import {
  jsonNoStore,
  requireIdempotencyKey,
  requireOwnerMutation,
  requireOwnerSession,
} from '@/server/security/auth';
import { recordManualEntry } from '@/server/services/manual-service';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const idem = requireIdempotencyKey(req);
  if (!idem.ok) return idem.response;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  const res = await recordManualEntry({
    rawBody: body,
    idemKey: idem.key,
    route: '/api/manual',
  });
  return jsonNoStore(res.body, res.status);
}
