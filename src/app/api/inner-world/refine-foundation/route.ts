import {
  jsonNoStore,
  requireIdempotencyKey,
  requireOwnerMutation,
  requireOwnerSession,
} from '@/server/security/auth';
import { refineInnerWorldFoundation } from '@/server/services/inner-world-service';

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

  const res = await refineInnerWorldFoundation({
    rawBody: body,
    idemKey: idem.key,
    route: '/api/inner-world/refine-foundation',
  });
  return jsonNoStore(res.body, res.status);
}
