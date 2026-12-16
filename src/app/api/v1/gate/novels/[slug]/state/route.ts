import { jsonNoStore, requireGateSecret } from '@/server/security/auth';
import { getNovelGateState, verifyNovelSessionEpoch } from '@/server/services/gate-service';

export const dynamic = 'force-dynamic';

export async function GET(
  req: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const secretErr = requireGateSecret(req);
  if (secretErr) return secretErr;

  const epoch = await verifyNovelSessionEpoch(req);
  if (!epoch.ok) return jsonNoStore({ error: epoch.error }, epoch.status);

  const { slug } = await context.params;
  const state = await getNovelGateState(slug);
  return jsonNoStore(state, 200);
}
