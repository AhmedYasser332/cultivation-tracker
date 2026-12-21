import {
  jsonNoStore,
  requireIdempotencyKey,
  requireOwnerMutation,
  requireOwnerSession,
} from '@/server/security/auth';
import { resolveQuarantineItem } from '@/server/services/quarantine-service';

export const dynamic = 'force-dynamic';

export async function POST(
  req: Request,
  context: { params: Promise<{ entryId: string }> }
) {
  const csrfErr = requireOwnerMutation(req);
  if (csrfErr) return csrfErr;

  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const idem = requireIdempotencyKey(req);
  if (!idem.ok) return idem.response;

  const { entryId } = await context.params;
  const parsedId = Number(entryId);
  if (!Number.isInteger(parsedId) || parsedId <= 0) {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonNoStore({ error: 'VALIDATION_ERROR' }, 400);
  }

  const res = await resolveQuarantineItem({
    entryId: parsedId,
    rawBody: body,
    idemKey: idem.key,
    route: `/api/quarantine/${parsedId}/resolve`,
  });
  return jsonNoStore(res.body, res.status);
}
