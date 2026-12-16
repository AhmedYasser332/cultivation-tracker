import { jsonNoStore, requireOwnerMutation, requireOwnerSession } from '@/server/security/auth';
import { createCustomReward, listCustomRewards } from '@/server/services/shop-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const items = await listCustomRewards();
  return jsonNoStore({ items }, 200);
}

export async function POST(req: Request) {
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

  const res = await createCustomReward(body);
  return jsonNoStore(res.body, res.status);
}
