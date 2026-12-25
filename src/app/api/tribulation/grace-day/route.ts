import {
  jsonNoStore,
  requireIdempotencyKey,
  requireOwnerMutation,
  requireOwnerSession,
} from '@/server/security/auth';
import { activateTodayGraceDay } from '@/server/services/tribulation-service';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const idem = requireIdempotencyKey(req);
  if (!idem.ok) return idem.response;

  const res = await activateTodayGraceDay({
    idemKey: idem.key,
    route: '/api/tribulation/grace-day',
  });
  return jsonNoStore(res.body, res.status);
}
