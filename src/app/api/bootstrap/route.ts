import {normalizeWard} from '@/domain/shop/effects'
import {rateLimit} from '@/server/security/rate-limit'
import { jsonNoStore, requireOwnerSession } from '@/server/security/auth';
import { buildBootstrapSnapshot } from '@/server/services/settings-service';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const auth = await requireOwnerSession(req);
  if (!auth.ok) return auth.response;

  const limited=rateLimit(req,auth.tokenHash,'reads')
  if(limited)return limited
    const snapshot = await buildBootstrapSnapshot();
  return jsonNoStore(normalizeWard(snapshot,'out'), 200);
}
